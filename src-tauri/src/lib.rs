use std::fs;
use std::path::PathBuf;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            write_text_asset,
            write_binary_asset
        ])
        .run(tauri::generate_context!())
        .expect("error while running LuBench Tauri application");
}

