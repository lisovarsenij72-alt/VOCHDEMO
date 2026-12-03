use std::collections::{BTreeSet, HashMap};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri_plugin_http::reqwest::Client;
use tokio::sync::watch;

const ENDPOINT: &str = "https://vochdemo-download.driedlion64.chatgpt.site/api/presence";
const BATCH_SIZE: usize = 32;

#[derive(Default)]
pub struct OfflinePresence(std::sync::Mutex<Option<watch::Sender<BTreeSet<String>>>>);

#[derive(Clone, Serialize, Deserialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum Status {
    Launcher,
    Playing { instance: String },
}

fn valid_key(key: &str) -> bool {
    key.len() == 64 && key.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

fn client() -> Client {
    Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(tauri_plugin_http::reqwest::redirect::Policy::none())
        .build()
        .expect("static presence client configuration")
}

#[tauri::command]
pub fn offline_presence_configure(
    state: tauri::State<'_, OfflinePresence>,
    keys: Vec<String>,
) -> Result<(), String> {
    if keys.iter().any(|key| !valid_key(key)) {
        return Err("Invalid presence key".into());
    }
    let mut slot = state.0.lock().map_err(|error| error.to_string())?;
    if let Some(sender) = slot.as_ref() {
        sender.send_replace(keys.into_iter().collect());
    } else if !keys.is_empty() {
        let (sender, receiver) = watch::channel(keys.into_iter().collect());
        *slot = Some(sender);
        tauri::async_runtime::spawn(publish(receiver));
    }
    Ok(())
}

async fn publish(mut receiver: watch::Receiver<BTreeSet<String>>) {
    let client = client();
    let mut previously_active = BTreeSet::new();
    loop {
        let active = receiver.borrow_and_update().clone();
        let revoked: Vec<_> = previously_active.difference(&active).collect();
        for keys in revoked.chunks(BATCH_SIZE) {
            send_status(&client, keys, None).await;
        }
        let keys: Vec<_> = active.iter().collect();
        if !keys.is_empty() {
            let status = current_status().await;
            for batch in keys.chunks(BATCH_SIZE) {
                send_status(&client, batch, Some(&status)).await;
            }
        }
        previously_active = active;
        if previously_active.is_empty() {
            if receiver.changed().await.is_err() {
                break;
            }
        } else {
            tokio::select! {
                result = receiver.changed() => if result.is_err() { break; },
                _ = tokio::time::sleep(Duration::from_secs(30)) => {}
            }
        }
    }
}

async fn current_status() -> Status {
    if let Ok(processes) = crate::api::process::process_get_all().await {
        if let Some(process) = processes.first() {
            if let Ok(Some(instance)) = crate::api::instance::instance_get(&process.instance_id).await {
                let name: String = instance.name.chars().take(80).collect();
                if !name.trim().is_empty() {
                    return Status::Playing { instance: name };
                }
            }
        }
    }
    Status::Launcher
}


async fn send_status(client: &Client, keys: &[&String], status: Option<&Status>) {
    if let Err(error) = post(client, Route::Publish, serde_json::json!({ "keys": keys, "status": status })).await {
        tracing::warn!(%error, "Could not publish offline friend status");
    }
}

#[derive(Clone, Copy)]
enum Route {
    Publish,
    Read,
}

impl Route {
    fn path(self) -> &'static str {
        match self {
            Self::Publish => "publish",
            Self::Read => "read",
        }
    }
}

async fn post(client: &Client, route: Route, payload: serde_json::Value) -> Result<Vec<u8>, String> {
    let url = format!("{ENDPOINT}/{}", route.path());
    let json = payload.to_string();
    let direct = async {
        let response = client
            .post(&url)
            .header("accept", "application/json")
            .header("content-type", "application/json")
            .body(json.clone())
            .send()
            .await?
            .error_for_status()?;
        response.bytes().await.map(|bytes| bytes.to_vec())
    }.await;
    match direct {
        Ok(bytes) if serde_json::from_slice::<serde_json::Value>(&bytes).is_ok() => Ok(bytes),
        result => {
            let error = match result {
                Ok(_) => "Status service returned an unexpected response".to_string(),
                Err(error) => {
                    if error.status().is_some_and(|status| status.as_u16() == 400 || status.as_u16() == 429) {
                        return Err(error.to_string());
                    }
                    error.to_string()
                }
            };
            #[cfg(target_os = "windows")]
            {
                let fallback = tauri::async_runtime::spawn_blocking(move || windows_post(route, &json))
                    .await
                    .map_err(|join_error| join_error.to_string())?;
                fallback.map_err(|fallback_error| format!("{error}; {fallback_error}"))
            }
            #[cfg(not(target_os = "windows"))]
            Err(error)
        }
    }
}

#[cfg(target_os = "windows")]
fn windows_post(route: Route, json: &str) -> Result<Vec<u8>, String> {
    use std::io::Write;
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    let powershell = std::env::var_os("SystemRoot")
        .map(std::path::PathBuf::from)
        .ok_or("Windows HTTP client unavailable")?
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = format!(
        r#"$ErrorActionPreference='Stop'; $body=New-Object IO.MemoryStream; [Console]::OpenStandardInput().CopyTo($body); $response=Invoke-WebRequest -UseBasicParsing -Uri '{ENDPOINT}/{}' -Method Post -ContentType 'application/json' -Body ($body.ToArray()) -TimeoutSec 7 -MaximumRedirection 0; $response.RawContentStream.CopyTo([Console]::OpenStandardOutput())"#,
        route.path()
    );
    let mut child = Command::new(powershell)
        .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", &script])
        .creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| error.to_string())?;
    let input = child.stdin.take().ok_or("Windows HTTP client input unavailable");
    let sent = input.and_then(|mut input| input.write_all(json.as_bytes()).map_err(|_| "Windows HTTP client input failed"));
    let output = child.wait_with_output().map_err(|error| error.to_string())?;
    sent?;
    if output.status.success() {
        Ok(output.stdout)
    } else {
        Err("Windows HTTP client could not reach the status service".into())
    }
}

#[tauri::command]
pub async fn offline_presence_read(keys: Vec<String>) -> Result<HashMap<String, Status>, String> {
    if keys.is_empty() {
        return Ok(HashMap::new());
    }
    if keys.iter().any(|key| !valid_key(key)) {
        return Err("Invalid presence key".into());
    }
    let client = client();
    let mut statuses = HashMap::new();
    for batch in keys.chunks(BATCH_SIZE) {
        let bytes = post(&client, Route::Read, serde_json::json!({ "keys": batch })).await?;
        let results: HashMap<String, Status> =
            serde_json::from_slice(&bytes).map_err(|error| error.to_string())?;
        statuses.extend(results);
    }
    Ok(statuses)
}
