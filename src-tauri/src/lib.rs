mod livelink;
mod mcp;

use livelink::{LiveLinkState, LiveLinkStatus};
use mcp::{McpState, McpStatus};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, State};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceBackupInfo {
    path: String,
    file_name: String,
    size_bytes: u64,
    modified_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceOpenResult {
    folder_path: String,
    project_file_path: String,
    project_json: String,
    backups: Vec<WorkspaceBackupInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceSaveResult {
    folder_path: String,
    project_file_path: String,
    prefab_file_path: Option<String>,
    backup_file_path: Option<String>,
    backups: Vec<WorkspaceBackupInfo>,
}

fn collect_backups(folder: &Path) -> Vec<WorkspaceBackupInfo> {
    let backups_dir = folder.join("backups");
    let Ok(entries) = fs::read_dir(&backups_dir) else {
        return Vec::new();
    };
    let mut list: Vec<WorkspaceBackupInfo> = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let file_name = p
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        if !file_name.ends_with(".lubench.json") {
            continue;
        }
        let meta = entry.metadata().ok();
        let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified_ms = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        list.push(WorkspaceBackupInfo {
            path: p.to_string_lossy().to_string(),
            file_name,
            size_bytes,
            modified_ms,
        });
    }
    list.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    list
}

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
                "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Select LuBench Workspace / Save Directory'; if ($f.ShowDialog() -eq 'OK') { Write-Output $f.SelectedPath }",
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
fn pick_open_project_file() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let output = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = 'Open LuBench Project'; $d.Filter = 'LuBench Project (*.lubench.json;*.json)|*.lubench.json;*.json|All Files (*.*)|*.*'; if ($d.ShowDialog() -eq 'OK') { Write-Output $d.FileName }",
            ])
            .output()
            .map_err(|e| format!("Failed to open file dialog: {e}"))?;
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
fn pick_save_project_file(default_name: String) -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let safe = default_name.replace('\'', "");
        let cmd = format!(
            "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.SaveFileDialog; $d.Title = 'Save LuBench Project'; $d.FileName = '{safe}'; $d.Filter = 'LuBench Project (*.lubench.json)|*.lubench.json|JSON (*.json)|*.json'; if ($d.ShowDialog() -eq 'OK') {{ Write-Output $d.FileName }}"
        );
        let output = std::process::Command::new("powershell")
            .args(["-NoProfile", "-Command", &cmd])
            .output()
            .map_err(|e| format!("Failed to open save dialog: {e}"))?;
        let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if selected.is_empty() {
            return Ok(None);
        }
        return Ok(Some(selected));
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = default_name;
        Ok(None)
    }
}

#[tauri::command]
fn save_workspace_folder(
    folder_path: String,
    project_json: String,
    prefab_json: Option<String>,
    create_backup: bool,
    max_backups: usize,
) -> Result<WorkspaceSaveResult, String> {
    let dir = PathBuf::from(&folder_path);
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create workspace folder: {e}"))?;

    let project_file = dir.join("project.lubench.json");
    fs::write(&project_file, &project_json)
        .map_err(|e| format!("Failed to write project.lubench.json: {e}"))?;

    let prefab_file_path = if let Some(ref pjson) = prefab_json {
        let p_file = dir.join("prefab.luprefab.json");
        fs::write(&p_file, pjson)
            .map_err(|e| format!("Failed to write prefab.luprefab.json: {e}"))?;
        Some(p_file.to_string_lossy().to_string())
    } else {
        None
    };

    let mut backup_file_path: Option<String> = None;
    if create_backup {
        let backups_dir = dir.join("backups");
        fs::create_dir_all(&backups_dir)
            .map_err(|e| format!("Failed to create backups folder: {e}"))?;
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let backup_file = backups_dir.join(format!("backup_{ts}.lubench.json"));
        fs::write(&backup_file, &project_json)
            .map_err(|e| format!("Failed to write backup: {e}"))?;
        backup_file_path = Some(backup_file.to_string_lossy().to_string());

        // Enforce rolling backup retention
        let limit = max_backups.max(1);
        let all_backups = collect_backups(&dir);
        if all_backups.len() > limit {
            for old in &all_backups[limit..] {
                let _ = fs::remove_file(&old.path);
            }
        }
    }

    let backups = collect_backups(&dir);
    Ok(WorkspaceSaveResult {
        folder_path: dir.to_string_lossy().to_string(),
        project_file_path: project_file.to_string_lossy().to_string(),
        prefab_file_path,
        backup_file_path,
        backups,
    })
}

#[tauri::command]
fn open_workspace_folder(folder_path: String) -> Result<WorkspaceOpenResult, String> {
    let dir = PathBuf::from(&folder_path);
    if !dir.is_dir() {
        return Err(format!("Workspace directory does not exist: {folder_path}"));
    }

    let mut project_file = dir.join("project.lubench.json");
    if !project_file.is_file() {
        // Fallback: pick first *.lubench.json file inside folder
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file()
                    && p.file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n.ends_with(".lubench.json"))
                        .unwrap_or(false)
                {
                    project_file = p;
                    break;
                }
            }
        }
    }

    if !project_file.is_file() {
        return Err(format!(
            "No project.lubench.json or *.lubench.json found in {folder_path}"
        ));
    }

    let project_json = fs::read_to_string(&project_file)
        .map_err(|e| format!("Failed to read workspace project: {e}"))?;
    let backups = collect_backups(&dir);

    Ok(WorkspaceOpenResult {
        folder_path: dir.to_string_lossy().to_string(),
        project_file_path: project_file.to_string_lossy().to_string(),
        project_json,
        backups,
    })
}

#[tauri::command]
fn list_workspace_backups(folder_path: String) -> Vec<WorkspaceBackupInfo> {
    collect_backups(Path::new(&folder_path))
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

// --- Live Link WebSocket Server Commands ---

#[tauri::command]
fn get_livelink_status(state: State<'_, LiveLinkState>) -> LiveLinkStatus {
    livelink::get_status(state.inner())
}

#[tauri::command]
fn start_livelink_server(
    app: AppHandle,
    state: State<'_, LiveLinkState>,
    port: u16,
) -> Result<LiveLinkStatus, String> {
    livelink::start_server(state.inner().clone(), app, port)
}

#[tauri::command]
fn stop_livelink_server(app: AppHandle, state: State<'_, LiveLinkState>) -> LiveLinkStatus {
    livelink::stop_server(state.inner(), &app)
}

#[tauri::command]
fn broadcast_livelink_update(state: State<'_, LiveLinkState>, payload_json: String) -> usize {
    livelink::broadcast_json(state.inner(), payload_json)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mcp_state = McpState::default();
    let livelink_state = LiveLinkState::default();
    let setup_mcp = mcp_state.clone();
    let setup_livelink = livelink_state.clone();

    tauri::Builder::default()
        .manage(mcp_state)
        .manage(livelink_state)
        .setup(move |app| {
            // Auto-start local MCP server (47821) and LuminaEngine Live Link WebSocket (47822)
            let _ = mcp::start_server(setup_mcp, app.handle().clone(), 47821);
            let _ = livelink::start_server(setup_livelink, app.handle().clone(), 47822);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            write_text_asset,
            write_binary_asset,
            read_text_asset,
            list_directory_files,
            pick_save_folder,
            pick_open_project_file,
            pick_save_project_file,
            save_workspace_folder,
            open_workspace_folder,
            list_workspace_backups,
            get_mcp_status,
            start_mcp_server,
            stop_mcp_server,
            sync_mcp_scene_state,
            submit_mcp_capture,
            get_livelink_status,
            start_livelink_server,
            stop_livelink_server,
            broadcast_livelink_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running LuBench Tauri application");
}
