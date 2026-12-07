use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveLinkStatus {
    pub running: bool,
    pub port: u16,
    pub endpoint: String,
    pub client_count: usize,
    pub last_broadcast_ms: u64,
    pub broadcast_count: u64,
}

#[derive(Clone)]
pub struct LiveLinkState {
    pub running: Arc<AtomicBool>,
    pub port: Arc<Mutex<u16>>,
    pub clients: Arc<Mutex<Vec<Arc<Mutex<TcpStream>>>>>,
    pub last_payload: Arc<Mutex<Option<String>>>,
    pub last_broadcast_ms: Arc<AtomicU64>,
    pub broadcast_count: Arc<AtomicU64>,
}

impl Default for LiveLinkState {
    fn default() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            port: Arc::new(Mutex::new(47822)),
            clients: Arc::new(Mutex::new(Vec::new())),
            last_payload: Arc::new(Mutex::new(None)),
            last_broadcast_ms: Arc::new(AtomicU64::new(0)),
            broadcast_count: Arc::new(AtomicU64::new(0)),
        }
    }
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

// --- Pure-Rust SHA-1 (RFC 3174) & Base64 for RFC 6455 WebSocket Handshake (zero extra crates) ---

fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x67452301;
    let mut h1: u32 = 0xEFCDAB89;
    let mut h2: u32 = 0x98BADCFE;
    let mut h3: u32 = 0x10325476;
    let mut h4: u32 = 0xC3D2E1F0;

    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }

        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDCu32),
                _ => (b ^ c ^ d, 0xCA62C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }

        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    let mut digest = [0u8; 20];
    digest[0..4].copy_from_slice(&h0.to_be_bytes());
    digest[4..8].copy_from_slice(&h1.to_be_bytes());
    digest[8..12].copy_from_slice(&h2.to_be_bytes());
    digest[12..16].copy_from_slice(&h3.to_be_bytes());
    digest[16..20].copy_from_slice(&h4.to_be_bytes());
    digest
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn build_ws_frame(opcode: u8, payload: &[u8]) -> Vec<u8> {
    let mut frame = Vec::with_capacity(payload.len() + 10);
    frame.push(0x80 | (opcode & 0x0F)); // FIN = 1
    let len = payload.len();
    if len <= 125 {
        frame.push(len as u8);
    } else if len <= 65535 {
        frame.push(126);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(127);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(payload);
    frame
}

fn send_ws_text(stream: &Arc<Mutex<TcpStream>>, text: &str) -> bool {
    let frame = build_ws_frame(0x1, text.as_bytes());
    if let Ok(mut s) = stream.lock() {
        s.write_all(&frame).is_ok() && s.flush().is_ok()
    } else {
        false
    }
}

pub fn get_status(state: &LiveLinkState) -> LiveLinkStatus {
    let port = *state.port.lock().unwrap();
    let running = state.running.load(Ordering::SeqCst);
    let client_count = state.clients.lock().unwrap().len();
    LiveLinkStatus {
        running,
        port,
        endpoint: format!("ws://127.0.0.1:{port}"),
        client_count,
        last_broadcast_ms: state.last_broadcast_ms.load(Ordering::SeqCst),
        broadcast_count: state.broadcast_count.load(Ordering::SeqCst),
    }
}

pub fn broadcast_json(state: &LiveLinkState, payload: String) -> usize {
    *state.last_payload.lock().unwrap() = Some(payload.clone());
    let mut clients = state.clients.lock().unwrap();
    clients.retain(|c| send_ws_text(c, &payload));
    let delivered = clients.len();
    state.last_broadcast_ms.store(now_epoch_ms(), Ordering::SeqCst);
    state.broadcast_count.fetch_add(1, Ordering::SeqCst);
    delivered
}

fn emit_status_event(app: &AppHandle, state: &LiveLinkState) {
    let _ = app.emit("livelink-status", get_status(state));
}

fn handle_ws_client(stream: TcpStream, state: LiveLinkState, app: AppHandle) {
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    // Read HTTP Upgrade request headers
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() || request_line.is_empty() {
        return;
    }

    let mut ws_key: Option<String> = None;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => return,
            Ok(_) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    break;
                }
                if let Some((k, v)) = trimmed.split_once(':') {
                    if k.trim().eq_ignore_ascii_case("sec-websocket-key") {
                        ws_key = Some(v.trim().to_string());
                    }
                }
            }
        }
    }

    let Some(key) = ws_key else {
        // Plain HTTP health check endpoint
        let mut s = stream;
        let body = serde_json::to_string(&get_status(&state)).unwrap_or_default();
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = s.write_all(resp.as_bytes());
        return;
    };

    // RFC 6455 Sec-WebSocket-Accept = Base64(SHA1(key + GUID))
    let accept_src = format!("{key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
    let accept_val = base64_encode(&sha1(accept_src.as_bytes()));

    let handshake = format!(
        "HTTP/1.1 101 Switching Protocols\r\n\
         Upgrade: websocket\r\n\
         Connection: Upgrade\r\n\
         Sec-WebSocket-Accept: {accept_val}\r\n\r\n"
    );

    let shared_stream = Arc::new(Mutex::new(stream));
    {
        let Ok(mut s) = shared_stream.lock() else {
            return;
        };
        if s.write_all(handshake.as_bytes()).is_err() || s.flush().is_err() {
            return;
        }
    }

    // Register client
    {
        let mut clients = state.clients.lock().unwrap();
        clients.push(shared_stream.clone());
    }
    emit_status_event(&app, &state);

    // Send immediate welcome + latest cached asset snapshot so LuminaEngine syncs right away
    let welcome = serde_json::json!({
        "type": "welcome",
        "server": "LuBench Live Link",
        "version": env!("CARGO_PKG_VERSION"),
        "timestamp": now_epoch_ms()
    })
    .to_string();
    let _ = send_ws_text(&shared_stream, &welcome);

    if let Some(latest) = state.last_payload.lock().unwrap().clone() {
        let _ = send_ws_text(&shared_stream, &latest);
    }

    // Keep reading frames from client to handle ping/pong/close & detect disconnect
    let mut read_stream = reader.into_inner();
    let _ = read_stream.set_read_timeout(Some(std::time::Duration::from_secs(30)));
    let mut header = [0u8; 2];

    while state.running.load(Ordering::SeqCst) {
        match read_stream.read_exact(&mut header) {
            Ok(()) => {
                let opcode = header[0] & 0x0F;
                let masked = (header[1] & 0x80) != 0;
                let mut payload_len = (header[1] & 0x7F) as u64;

                if payload_len == 126 {
                    let mut ext = [0u8; 2];
                    if read_stream.read_exact(&mut ext).is_err() {
                        break;
                    }
                    payload_len = u16::from_be_bytes(ext) as u64;
                } else if payload_len == 127 {
                    let mut ext = [0u8; 8];
                    if read_stream.read_exact(&mut ext).is_err() {
                        break;
                    }
                    payload_len = u64::from_be_bytes(ext);
                }

                // Cap incoming client control/request message at 1MB
                if payload_len > 1024 * 1024 {
                    break;
                }

                let mut mask_key = [0u8; 4];
                if masked && read_stream.read_exact(&mut mask_key).is_err() {
                    break;
                }

                let mut payload = vec![0u8; payload_len as usize];
                if payload_len > 0 && read_stream.read_exact(&mut payload).is_err() {
                    break;
                }
                if masked {
                    for (i, byte) in payload.iter_mut().enumerate() {
                        *byte ^= mask_key[i % 4];
                    }
                }

                match opcode {
                    0x8 => {
                        // Close frame
                        let close_frame = build_ws_frame(0x8, &[]);
                        if let Ok(mut s) = shared_stream.lock() {
                            let _ = s.write_all(&close_frame);
                        }
                        break;
                    }
                    0x9 => {
                        // Ping -> Pong
                        let pong = build_ws_frame(0xA, &payload);
                        if let Ok(mut s) = shared_stream.lock() {
                            let _ = s.write_all(&pong);
                            let _ = s.flush();
                        }
                    }
                    0x1 => {
                        // Text command from LuminaEngine client (e.g. {"type":"request_sync"})
                        if let Ok(txt) = String::from_utf8(payload) {
                            if txt.contains("request_sync") {
                                if let Some(latest) = state.last_payload.lock().unwrap().clone() {
                                    let _ = send_ws_text(&shared_stream, &latest);
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            Err(ref e)
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut =>
            {
                // Periodic keepalive ping
                let ping = build_ws_frame(0x9, b"lb");
                if let Ok(mut s) = shared_stream.lock() {
                    if s.write_all(&ping).is_err() {
                        break;
                    }
                }
            }
            Err(_) => break,
        }
    }

    // Remove disconnected client
    {
        let mut clients = state.clients.lock().unwrap();
        clients.retain(|c| !Arc::ptr_eq(c, &shared_stream));
    }
    emit_status_event(&app, &state);
}

pub fn start_server(
    state: LiveLinkState,
    app: AppHandle,
    port: u16,
) -> Result<LiveLinkStatus, String> {
    if state.running.load(Ordering::SeqCst) {
        return Ok(get_status(&state));
    }

    let listener = TcpListener::bind(("127.0.0.1", port))
        .map_err(|e| format!("Failed to bind Live Link WebSocket on 127.0.0.1:{port}: {e}"))?;
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Failed to configure Live Link socket: {e}"))?;

    *state.port.lock().unwrap() = port;
    state.running.store(true, Ordering::SeqCst);

    let loop_state = state.clone();
    let loop_app = app.clone();
    thread::spawn(move || {
        while loop_state.running.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((stream, _addr)) => {
                    let _ = stream.set_nonblocking(false);
                    let c_state = loop_state.clone();
                    let c_app = loop_app.clone();
                    thread::spawn(move || handle_ws_client(stream, c_state, c_app));
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(std::time::Duration::from_millis(25));
                }
                Err(_) => {
                    thread::sleep(std::time::Duration::from_millis(60));
                }
            }
        }
        // Disconnect all clients when stopped
        loop_state.clients.lock().unwrap().clear();
        emit_status_event(&loop_app, &loop_state);
    });

    let status = get_status(&state);
    emit_status_event(&app, &state);
    Ok(status)
}

pub fn stop_server(state: &LiveLinkState, app: &AppHandle) -> LiveLinkStatus {
    state.running.store(false, Ordering::SeqCst);
    state.clients.lock().unwrap().clear();
    let status = get_status(state);
    emit_status_event(app, state);
    status
}

