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
    let _ = client
        .post(format!("{ENDPOINT}/publish"))
        .header("content-type", "application/json")
        .body(serde_json::json!({ "keys": keys, "status": status }).to_string())
        .send()
        .await;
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
        let response = client
            .post(format!("{ENDPOINT}/read"))
            .header("content-type", "application/json")
            .body(serde_json::json!({ "keys": batch }).to_string())
            .send()
            .await
            .and_then(|response| response.error_for_status())
            .map_err(|error| error.to_string())?;
        let bytes = response.bytes().await.map_err(|error| error.to_string())?;
        let results: HashMap<String, Status> =
            serde_json::from_slice(&bytes).map_err(|error| error.to_string())?;
        statuses.extend(results);
    }
    Ok(statuses)
}
