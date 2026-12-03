use crate::api::Result;
use anyhow::Context;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::plugin::TauriPlugin;
use tauri::{Manager, Runtime, UserAttentionType, WindowEvent};
use theseus::analytics::{self, AppEventType, MicrosoftSignInFailureReason};
use theseus::prelude::*;
use tokio::sync::oneshot;
use url::Url;

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::<R>::new("auth")
        .invoke_handler(tauri::generate_handler![
            check_reachable,
            login,
            remove_user,
            get_default_user,
            set_default_user,
            get_users,
        ])
        .build()
}

/// Checks if the authentication servers are reachable.
#[tauri::command]
pub async fn check_reachable() -> Result<()> {
    minecraft_auth::check_reachable().await?;
    Ok(())
}

/// Signs in with Microsoft and verifies the Minecraft profile in the launcher.
#[tauri::command]
pub async fn login<R: Runtime>(
    app: tauri::AppHandle<R>,
) -> Result<Option<Credentials>> {
    let started_at = Instant::now();
    let result = sign_in(&app).await;
    let duration_ms = analytics::elapsed_ms(started_at);

    let (event, credentials) = match result {
        Ok(SignInOutcome::SignedIn {
            credentials,
            nth_account,
            is_new_account,
        }) => (
            AppEventType::MicrosoftSignIn {
                nth_account,
                is_new_account,
                duration_ms,
            },
            Some(credentials),
        ),
        Ok(SignInOutcome::Cancelled) => (
            AppEventType::MicrosoftSignInFailed {
                reason: MicrosoftSignInFailureReason::Cancelled,
                duration_ms,
            },
            None,
        ),
        Ok(SignInOutcome::TimedOut) => (
            AppEventType::MicrosoftSignInFailed {
                reason: MicrosoftSignInFailureReason::TimedOut,
                duration_ms,
            },
            None,
        ),
        Err(error) => {
            analytics::add_event(
                "Generic",
                AppEventType::MicrosoftSignInFailed {
                    reason: minecraft_auth::sign_in_failure_reason(&error),
                    duration_ms,
                },
            );
            return Err(error.into());
        }
    };

    analytics::add_event("Generic", event);
    Ok(credentials)
}

enum SignInOutcome {
    SignedIn {
        credentials: Credentials,
        nth_account: u32,
        is_new_account: bool,
    },
    Cancelled,
    TimedOut,
}

enum SignInResponse {
    Code(String),
    Cancelled,
    Rejected,
}

fn microsoft_reply(url: &Url) -> Option<SignInResponse> {
    if url.scheme() != "https"
        || url.host_str() != Some("login.live.com")
        || url.port_or_known_default() != Some(443)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/oauth20_desktop.srf"
    {
        return None;
    }

    let mut code = None;
    for (name, value) in url.query_pairs() {
        match name.as_ref() {
            "error" if value == "access_denied" => {
                return Some(SignInResponse::Cancelled);
            }
            "error" => return Some(SignInResponse::Rejected),
            "code" if code.is_some() || value.is_empty() => {
                return Some(SignInResponse::Rejected);
            }
            "code" => code = Some(value.into_owned()),
            _ => {}
        }
    }
    code.map(SignInResponse::Code)
}

async fn sign_in<R: Runtime>(
    app: &tauri::AppHandle<R>,
) -> theseus::Result<SignInOutcome> {
    static SIGN_IN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let Ok(_sign_in) = SIGN_IN.try_lock() else {
        if let Some(window) = app.get_webview_window("signin") {
            let _ = window.set_focus();
        }
        return Ok(SignInOutcome::Cancelled);
    };

    let flow = minecraft_auth::begin_login().await?;
    let (sender, receiver) = oneshot::channel();
    let sender = Arc::new(Mutex::new(Some(sender)));
    let complete = move |response| {
        if let Ok(mut sender) = sender.lock()
            && let Some(sender) = sender.take()
        {
            let _ = sender.send(response);
        }
    };
    let navigation_complete = complete.clone();

    let builder = tauri::WebviewWindowBuilder::new(
        app,
        "signin",
        tauri::WebviewUrl::External(
            flow.auth_request_uri
                .parse()
                .context("error parsing auth redirect URL")?,
        ),
    )
    .title("ВОЧ ДЕМО — вход в Microsoft")
    .always_on_top(true)
    .min_inner_size(500.0, 500.0)
    .inner_size(1000.0, 700.0)
    .focused(true)
    .center()
    .on_navigation(move |url| {
        if let Some(reply) = microsoft_reply(url) {
            navigation_complete(reply);
            return false;
        }
        true
    });

    #[cfg(windows)]
    let builder = match app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .and_then(|window| window.additional_browser_args.as_deref())
    {
        Some(args) => builder.additional_browser_args(args),
        None => builder,
    };

    let window = builder.build()?;
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            complete(SignInResponse::Cancelled);
        }
    });

    let _ = window.request_user_attention(Some(UserAttentionType::Critical));
    let response = tokio::time::timeout(Duration::from_secs(600), receiver).await;
    if app.get_webview_window("signin").is_some() {
        let _ = window.close();
    }
    let code = match response {
        Ok(Ok(SignInResponse::Code(code))) => code,
        Ok(Ok(SignInResponse::Rejected)) => {
            return Err(theseus::ErrorKind::InputError(
                "Microsoft could not authorize this sign-in.".to_owned(),
            )
            .into());
        }
        Ok(_) => return Ok(SignInOutcome::Cancelled),
        Err(_) => return Ok(SignInOutcome::TimedOut),
    };

    let previous_users = minecraft_auth::users().await?;
    let credentials = minecraft_auth::finish_login(&code, flow).await?;
    let is_new_account = !previous_users.iter().any(|user| {
        user.offline_profile.id == credentials.offline_profile.id
    });
    let nth_account = u32::try_from(previous_users.len())
        .unwrap_or(u32::MAX)
        .saturating_add(u32::from(is_new_account));

    Ok(SignInOutcome::SignedIn {
        credentials,
        nth_account,
        is_new_account,
    })
}

#[tauri::command]
pub async fn remove_user(user: uuid::Uuid) -> Result<()> {
    Ok(minecraft_auth::remove_user(user).await?)
}

#[tauri::command]
pub async fn get_default_user() -> Result<Option<uuid::Uuid>> {
    Ok(minecraft_auth::get_default_user().await?)
}

#[tauri::command]
pub async fn set_default_user(user: uuid::Uuid) -> Result<()> {
    Ok(minecraft_auth::set_default_user(user).await?)
}

/// Get a copy of the list of all user credentials
#[tauri::command]
pub async fn get_users() -> Result<Vec<Credentials>> {
    Ok(minecraft_auth::users().await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_accepts_the_exact_microsoft_callback() {
        let url = |value| Url::parse(value).unwrap();
        assert!(matches!(
            microsoft_reply(&url("https://login.live.com/oauth20_desktop.srf?code=a%2Bb")),
            Some(SignInResponse::Code(code)) if code == "a+b"
        ));
        assert!(matches!(
            microsoft_reply(&url("https://login.live.com/oauth20_desktop.srf?error=access_denied")),
            Some(SignInResponse::Cancelled)
        ));
        assert!(matches!(
            microsoft_reply(&url("https://login.live.com/oauth20_desktop.srf?code=a&code=b")),
            Some(SignInResponse::Rejected)
        ));
        for value in [
            "https://login.live.com.example.org/oauth20_desktop.srf?code=a",
            "https://login.live.com/oauth20_desktop.srf.extra?code=a",
            "https://login.live.com:8443/oauth20_desktop.srf?code=a",
            "http://login.live.com/oauth20_desktop.srf?code=a",
        ] {
            assert!(microsoft_reply(&url(value)).is_none());
        }
    }
}
