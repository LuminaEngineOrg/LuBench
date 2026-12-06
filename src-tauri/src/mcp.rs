use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpStatus {
    pub running: bool,
    pub port: u16,
    pub endpoint: String,
}

#[derive(Clone)]
pub struct McpState {
    pub running: Arc<AtomicBool>,
    pub port: Arc<Mutex<u16>>,
    pub scene_snapshot: Arc<Mutex<serde_json::Value>>,
}

impl Default for McpState {
    fn default() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            port: Arc::new(Mutex::new(47821)),
            scene_snapshot: Arc::new(Mutex::new(serde_json::json!({
                "projectName": "LuminaAsset_01",
                "objects": [],
                "textures": [],
                "shaders": []
            }))),
        }
    }
}

fn send_http_json(mut stream: TcpStream, status: &str, body: &serde_json::Value) {
    let payload = body.to_string();
    let response = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: application/json\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: POST, GET, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n\
         {payload}",
        payload.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

fn mcp_tools_list() -> serde_json::Value {
    serde_json::json!([
        {
            "name": "get_scene_info",
            "description": "Returns the current LuBench project metadata, 3D objects, triangle counts, textures, and shaders.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "clear_scene",
            "description": "Clears all objects from the active LuBench scene and optionally renames the project.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "projectName": { "type": "string" }
                }
            }
        },
        {
            "name": "create_mesh_object",
            "description": "Creates a custom 3D mesh object from raw non-indexed triangle positions and optional UVs, transforms, and PBR material.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string" },
                    "positions": { "type": "array", "items": { "type": "number" } },
                    "uvs": { "type": "array", "items": { "type": "number" } },
                    "position": { "type": "object" },
                    "rotation": { "type": "object" },
                    "scale": { "type": "object" },
                    "material": { "type": "object" },
                    "collider": { "type": "object" }
                },
                "required": ["name", "positions"]
            }
        },
        {
            "name": "add_primitive",
            "description": "Adds a 3D primitive (box, sphere, cylinder, cone, torus, icosahedron, plane) with optional transform & material.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string" },
                    "primitive": {
                        "type": "string",
                        "enum": ["box", "sphere", "cylinder", "cone", "torus", "icosahedron", "plane"]
                    },
                    "segments": { "type": "number" },
                    "position": { "type": "object" },
                    "rotation": { "type": "object" },
                    "scale": { "type": "object" },
                    "material": { "type": "object" }
                },
                "required": ["primitive"]
            }
        },
        {
            "name": "set_lighting",
            "description": "Switches the LuBench viewport lighting preset (studio, daylight, sunset, cyber, noir, flat).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "preset": {
                        "type": "string",
                        "enum": ["studio", "daylight", "sunset", "cyber", "noir", "flat"]
                    }
                },
                "required": ["preset"]
            }
        },
        {
            "name": "join_selected_objects",
            "description": "Joins currently selected 3D objects into a single editable mesh.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "save_project",
            "description": "Saves the current LuBench project to Saved Projects (and Save Folder if configured).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string" }
                }
            }
        },
        {
            "name": "open_workspace",
            "description": "Switches between Main Menu and the active 3D Modeler workspace.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "showMenu": { "type": "boolean" }
                }
            }
        }
    ])
}

fn handle_client(stream: TcpStream, state: &McpState, app: &AppHandle) {
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() {
        return;
    }

    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];

    let mut content_length: usize = 0;
    loop {
        let mut header_line = String::new();
        if reader.read_line(&mut header_line).is_err() {
            return;
        }
        let trimmed = header_line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }

    if method == "OPTIONS" {
        send_http_json(stream, "200 OK", &serde_json::json!({ "ok": true }));
        return;
    }

    if method == "GET" {
        let port = *state.port.lock().unwrap();
        send_http_json(
            stream,
            "200 OK",
            &serde_json::json!({
                "name": "LuBench MCP Server",
                "version": env!("CARGO_PKG_VERSION"),
                "protocol": "jsonrpc-2.0",
                "endpoint": format!("http://127.0.0.1:{port}/mcp"),
                "tools": mcp_tools_list()
            }),
        );
        return;
    }

    // Allow up to 16 MB JSON payloads for high-detail sculpted 3D meshes
    let mut body_buf = vec![0u8; content_length.min(16 * 1024 * 1024)];
    if content_length > 0 && reader.read_exact(&mut body_buf).is_err() {
        send_http_json(
            stream,
            "400 Bad Request",
            &serde_json::json!({ "error": "Failed to read body" }),
        );
        return;
    }

    let req: serde_json::Value = match serde_json::from_slice(&body_buf) {
        Ok(v) => v,
        Err(_) => {
            send_http_json(
                stream,
                "400 Bad Request",
                &serde_json::json!({ "jsonrpc": "2.0", "error": { "code": -32700, "message": "Parse error" } }),
            );
            return;
        }
    };

    let id = req.get("id").cloned().unwrap_or(serde_json::Value::Null);
    let rpc_method = req.get("method").and_then(|m| m.as_str()).unwrap_or("");

    let response = match rpc_method {
        "initialize" => serde_json::json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": { "tools": {} },
                "serverInfo": { "name": "lubench-mcp", "version": env!("CARGO_PKG_VERSION") }
            }
        }),
        "tools/list" => serde_json::json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": { "tools": mcp_tools_list() }
        }),
        "tools/call" => {
            let params = req.get("params").cloned().unwrap_or(serde_json::json!({}));
            let tool_name = params.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let args = params.get("arguments").cloned().unwrap_or(serde_json::json!({}));

            match tool_name {
                "get_scene_info" => {
                    let snapshot = state.scene_snapshot.lock().unwrap().clone();
                    serde_json::json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "content": [{ "type": "text", "text": snapshot.to_string() }]
                        }
                    })
                }
                "clear_scene"
                | "create_mesh_object"
                | "add_primitive"
                | "set_lighting"
                | "join_selected_objects"
                | "save_project"
                | "open_workspace" => {
                    let _ = app.emit(
                        "mcp-command",
                        serde_json::json!({ "tool": tool_name, "arguments": args }),
                    );
                    serde_json::json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "result": {
                            "content": [{ "type": "text", "text": format!("Dispatched {tool_name} to LuBench") }]
                        }
                    })
                }
                _ => serde_json::json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32601, "message": format!("Unknown tool: {tool_name}") }
                }),
            }
        }
        _ => serde_json::json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": format!("Unknown method: {rpc_method}") }
        }),
    };

    send_http_json(stream, "200 OK", &response);
}

pub fn start_server(state: McpState, app: AppHandle, port: u16) -> Result<McpStatus, String> {
    if state.running.load(Ordering::SeqCst) {
        let cur_port = *state.port.lock().unwrap();
        return Ok(McpStatus {
            running: true,
            port: cur_port,
            endpoint: format!("http://127.0.0.1:{cur_port}/mcp"),
        });
    }

    let listener = TcpListener::bind(("127.0.0.1", port))
        .map_err(|e| format!("Failed to bind MCP server on 127.0.0.1:{port}: {e}"))?;
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Failed to configure listener: {e}"))?;

    *state.port.lock().unwrap() = port;
    state.running.store(true, Ordering::SeqCst);

    let thread_state = state.clone();
    thread::spawn(move || {
        while thread_state.running.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    handle_client(stream, &thread_state, &app);
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(std::time::Duration::from_millis(25));
                }
                Err(_) => break,
            }
        }
    });

    Ok(McpStatus {
        running: true,
        port,
        endpoint: format!("http://127.0.0.1:{port}/mcp"),
    })
}

pub fn stop_server(state: &McpState) -> McpStatus {
    state.running.store(false, Ordering::SeqCst);
    let port = *state.port.lock().unwrap();
    McpStatus {
        running: false,
        port,
        endpoint: format!("http://127.0.0.1:{port}/mcp"),
    }
}
