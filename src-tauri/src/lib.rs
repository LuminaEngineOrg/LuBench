mod mcp;

use mcp::{McpState, McpStatus};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, State};

#[tauri::command]
fn get_app_info() -> serde_json::Value {
    serde_json::json!({
        "name": "LuBench",
        "version": env!("CARGO_PKG_VERSION"),
        "engine_target": "LuminaEngine v1.5+",
        "platform": std::env::consts::OS
    })
}

#[tauri::command]
fn write_text_asset(path: String, contents: String) -> Result<String, String> {
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {e}"))?;
    }
    fs::write(&target, contents).map_err(|e| format!("Failed to write file: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn write_binary_asset(path: String, bytes: Vec<u8>) -> Result<String, String> {
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {e}"))?;
    }
    fs::write(&target, bytes).map_err(|e| format!("Failed to write binary file: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn read_text_asset(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {e}"))
}

#[tauri::command]
fn list_directory_files(dir: String, extension: Option<String>) -> Result<Vec<String>, String> {
    let entries = fs::read_dir(&dir).map_err(|e| format!("Failed to read directory: {e}"))?;
    let mut result = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() {
            if let Some(ref ext) = extension {
                let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if !name.ends_with(ext) {
                    continue;
                }
            }
            result.push(p.to_string_lossy().to_string());
        }
    }
    Ok(result)
}

#[tauri::command]
fn pick_save_folder() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let output = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Select LuBench Save Directory'; if ($f.ShowDialog() -eq 'OK') { Write-Output $f.SelectedPath }",
            ])
            .output()
            .map_err(|e| format!("Failed to open folder picker: {e}"))?;
        let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if selected.is_empty() {
            return Ok(None);
        }
        return Ok(Some(selected));
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(None)
    }
}

#[tauri::command]
fn get_mcp_status(state: State<'_, McpState>) -> McpStatus {
    let port = *state.port.lock().unwrap();
    let running = state.running.load(std::sync::atomic::Ordering::SeqCst);
    McpStatus {
        running,
        port,
        endpoint: format!("http://127.0.0.1:{port}/mcp"),
    }
}

#[tauri::command]
fn start_mcp_server(
    app: AppHandle,
    state: State<'_, McpState>,
    port: u16,
) -> Result<McpStatus, String> {
    mcp::start_server(state.inner().clone(), app, port)
}

#[tauri::command]
fn stop_mcp_server(state: State<'_, McpState>) -> McpStatus {
    mcp::stop_server(state.inner())
}

#[tauri::command]
fn sync_mcp_scene_state(state: State<'_, McpState>, snapshot: serde_json::Value) {
    *state.scene_snapshot.lock().unwrap() = snapshot;
}

#[tauri::command]
fn submit_mcp_capture(state: State<'_, McpState>, request_id: u64, data_url: String) {
    let mut map = state.pending_captures.lock().unwrap();
    if let Some(slot) = map.get_mut(&request_id) {
        *slot = Some(data_url);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mcp_state = McpState::default();
    let setup_state = mcp_state.clone();
    tauri::Builder::default()
        .manage(mcp_state)
        .setup(move |app| {
            // Auto-start local MCP server on default port 47821 so agents can connect immediately
            let _ = mcp::start_server(setup_state, app.handle().clone(), 47821);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            write_text_asset,
            write_binary_asset,
            read_text_asset,
            list_directory_files,
            pick_save_folder,
            get_mcp_status,
            start_mcp_server,
            stop_mcp_server,
            sync_mcp_scene_state,
            submit_mcp_capture
        ])
        .run(tauri::generate_context!())
        .expect("error while running LuBench Tauri application");
}
