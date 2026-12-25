//! Ultra-lightweight native Rust 60 Hz LAN Server (`eq-server`).
//!
//! Serves BOTH on a single TCP port (default `4174`):
//! 1. WebSocket (`/ws`) speaking `eq-core::protocol` (`LAN_INPUT_PROTOCOL = 4`)
//!    for Native Rust clients AND Browser WASM clients simultaneously.
//! 2. HTTP static web server (`/`, `/healthz`, `/api/info`, `/pkg/...`) hosting
//!    the zero-install Rust WASM browser client so friends without the native exe
//!    can open `http://<host-ip>:4174/` and join the exact same LAN match!

use eq_assets::{load_embedded_map, BakedMap, DISTRICT_IDS};
use eq_core::bots::BotDifficulty;
use eq_core::match_sim::{MatchConfig, MatchSim};
use eq_core::protocol::{ClientMsg, RoomPlayerInfo, ServerMsg};
use eq_core::weapons::{WeaponKind, LAN_INPUT_PROTOCOL, SUBSTEP};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};
use tungstenite::{Message, WebSocket};

#[derive(Clone, Debug)]
pub struct ServerOptions {
    pub host: String,
    pub port: u16,
    pub initial_map: String,
    pub bot_count: usize,
    pub bot_difficulty: BotDifficulty,
    pub web_dir: Option<PathBuf>,
}

impl Default for ServerOptions {
    fn default() -> Self {
        Self {
            host: "0.0.0.0".into(),
            port: 4174,
            initial_map: "arcade".into(),
            bot_count: 6,
            bot_difficulty: BotDifficulty::Standard,
            web_dir: None,
        }
    }
}

pub struct RunningServer {
    pub addr: SocketAddr,
    pub lan_ip: String,
    stop: Arc<AtomicBool>,
    handle: Option<thread::JoinHandle<()>>,
}

impl RunningServer {
    pub fn browser_url(&self) -> String {
        format!("http://{}:{}/", self.lan_ip, self.addr.port())
    }

    pub fn ws_url(&self) -> String {
        format!("ws://{}:{}/ws", self.lan_ip, self.addr.port())
    }

    pub fn stop(mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(self.addr); // wake accept loop
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

impl Drop for RunningServer {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

/// Detect the best local LAN IPv4 address for sharing invite URLs (no external traffic sent).
pub fn detect_lan_ip() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("192.0.2.1:80").is_ok() {
            if let Ok(local) = sock.local_addr() {
                if !local.ip().is_loopback() {
                    return local.ip().to_string();
                }
            }
        }
    }
    "127.0.0.1".into()
}

struct ClientConn {
    id: String,
    name: String,
    appearance: u8,
    primary: WeaponKind,
    ready: bool,
    tx: Sender<String>,
}

enum RoomEvent {
    ClientMessage { conn_id: usize, msg: ClientMsg, tx: Sender<String> },
    ClientDisconnected { conn_id: usize },
}

pub fn start_server(opts: ServerOptions) -> Result<RunningServer, String> {
    let bind_addr = format!("{}:{}", opts.host, opts.port);
    let listener = TcpListener::bind(&bind_addr)
        .map_err(|e| format!("failed to bind {bind_addr}: {e}"))?;
    let addr = listener.local_addr().map_err(|e| format!("local_addr: {e}"))?;
    let lan_ip = if opts.host == "127.0.0.1" {
        "127.0.0.1".into()
    } else {
        detect_lan_ip()
    };

    let stop = Arc::new(AtomicBool::new(false));
    let stop_accept = stop.clone();
    let stop_room = stop.clone();

    let (ev_tx, ev_rx) = mpsc::channel::<RoomEvent>();
    let web_dir = opts.web_dir.clone().or_else(find_default_web_dir);

    // Room simulation thread (60 Hz authoritative loop)
    let room_opts = opts.clone();
    thread::Builder::new()
        .name("eq-lan-room".into())
        .spawn(move || run_room_loop(room_opts, ev_rx, stop_room))
        .map_err(|e| format!("spawn room thread: {e}"))?;

    // TCP accept thread (HTTP static + WebSocket upgrade on same port!)
    let handle = thread::Builder::new()
        .name("eq-lan-accept".into())
        .spawn(move || {
            let mut next_conn_id = 1usize;
            for incoming in listener.incoming() {
                if stop_accept.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(stream) = incoming else {
                    continue;
                };
                let conn_id = next_conn_id;
                next_conn_id += 1;
                let tx = ev_tx.clone();
                let web = web_dir.clone();
                let port = addr.port();
                thread::spawn(move || handle_connection(stream, conn_id, tx, web, port));
            }
        })
        .map_err(|e| format!("spawn accept thread: {e}"))?;

    Ok(RunningServer {
        addr,
        lan_ip,
        stop,
        handle: Some(handle),
    })
}

fn find_default_web_dir() -> Option<PathBuf> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let adjacent = dir.join("web");
            if adjacent.join("index.html").is_file() {
                return Some(adjacent);
            }
        }
    }
    let candidates = [
        PathBuf::from("rust/web"),
        PathBuf::from("web"),
        PathBuf::from("../web"),
    ];
    candidates.into_iter().find(|p| p.join("index.html").is_file())
}

fn handle_connection(
    stream: TcpStream,
    conn_id: usize,
    ev_tx: Sender<RoomEvent>,
    web_dir: Option<PathBuf>,
    port: u16,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut peek_buf = [0u8; 2048];
    let Ok(n) = stream.peek(&mut peek_buf) else {
        return;
    };
    let head = String::from_utf8_lossy(&peek_buf[..n]);
    let is_ws = head.to_ascii_lowercase().contains("upgrade: websocket");

    if is_ws {
        let _ = stream.set_read_timeout(None);
        let Ok(ws) = tungstenite::accept(stream) else {
            return;
        };
        run_ws_client(ws, conn_id, ev_tx);
    } else {
        handle_http(stream, &head, web_dir.as_deref(), port);
    }
}

fn run_ws_client(mut ws: WebSocket<TcpStream>, conn_id: usize, ev_tx: Sender<RoomEvent>) {
    let _ = ws.get_ref().set_nonblocking(true);
    let (out_tx, out_rx) = mpsc::channel::<String>();

    loop {
        // Drain outbound snapshots/messages
        while let Ok(payload) = out_rx.try_recv() {
            if ws.send(Message::Text(payload.into())).is_err() {
                let _ = ev_tx.send(RoomEvent::ClientDisconnected { conn_id });
                return;
            }
        }

        // Poll inbound messages
        match ws.read() {
            Ok(Message::Text(txt)) => {
                if let Ok(msg) = serde_json::from_str::<ClientMsg>(&txt) {
                    let _ = ev_tx.send(RoomEvent::ClientMessage {
                        conn_id,
                        msg,
                        tx: out_tx.clone(),
                    });
                }
            }
            Ok(Message::Ping(p)) => {
                let _ = ws.send(Message::Pong(p));
            }
            Ok(Message::Close(_)) => {
                let _ = ev_tx.send(RoomEvent::ClientDisconnected { conn_id });
                return;
            }
            Ok(_) => {}
            Err(tungstenite::Error::Io(ref e))
                if e.kind() == std::io::ErrorKind::WouldBlock =>
            {
                thread::sleep(Duration::from_millis(2));
            }
            Err(_) => {
                let _ = ev_tx.send(RoomEvent::ClientDisconnected { conn_id });
                return;
            }
        }
    }
}

fn handle_http(mut stream: TcpStream, head: &str, web_dir: Option<&Path>, port: u16) {
    // Consume request headers
    let mut drain = [0u8; 4096];
    let _ = stream.read(&mut drain);

    let req_line = head.lines().next().unwrap_or("GET / HTTP/1.1");
    let raw_path = req_line.split_whitespace().nth(1).unwrap_or("/");
    let clean_path = raw_path.split('?').next().unwrap_or("/");

    if clean_path == "/healthz" {
        let body = b"{\"ok\":true,\"engine\":\"ember-quay-rust\",\"protocol\":4}";
        write_http(&mut stream, "200 OK", "application/json", body);
        return;
    }

    if clean_path == "/api/info" {
        let body = format!(
            "{{\"engine\":\"ember-quay-rust\",\"protocol\":{},\"port\":{},\"maps\":{:?}}}",
            LAN_INPUT_PROTOCOL, port, DISTRICT_IDS
        );
        write_http(&mut stream, "200 OK", "application/json", body.as_bytes());
        return;
    }

    // Serve baked static WASM browser client files (zero-install browser join!)
    if let Some(root) = web_dir {
        let rel = if clean_path == "/" { "index.html" } else { clean_path.trim_start_matches('/') };
        if !rel.contains("..") && !rel.starts_with('/') {
            let full = root.join(rel);
            if full.is_file() {
                if let Ok(bytes) = std::fs::read(&full) {
                    let mime = mime_for(&full);
                    write_http(&mut stream, "200 OK", mime, &bytes);
                    return;
                }
            }
            if clean_path != "/" {
                write_http(&mut stream, "404 Not Found", "text/plain; charset=utf-8", b"Not Found");
                return;
            }
        }
    }

    // Fallback landing page when web_dir is absent
    let fallback = format!(
        "<!doctype html><html><body style='background:#0b1018;color:#e4eef8;font-family:sans-serif;padding:32px'>\
        <h1>Ember Quay Rust LAN Host</h1>\
        <p>WebSocket endpoint: <code>ws://HOST:{port}/ws</code> (Protocol {LAN_INPUT_PROTOCOL})</p>\
        <p>Place the WASM web bundle in <code>rust/web/</code> to enable zero-install browser play.</p>\
        </body></html>"
    );
    write_http(&mut stream, "200 OK", "text/html; charset=utf-8", fallback.as_bytes());
}

fn write_http(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let cache = if content_type.starts_with("application/wasm") || content_type.starts_with("image/") {
        "public, max-age=300"
    } else {
        "no-cache"
    };
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: {cache}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn mime_for(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "wasm" => "application/wasm",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "txt" => "text/plain; charset=utf-8",
        "gz" => "application/gzip",
        _ => "application/octet-stream",
    }
}

fn run_room_loop(opts: ServerOptions, rx: Receiver<RoomEvent>, stop: Arc<AtomicBool>) {
    let mut map_id = if DISTRICT_IDS.contains(&opts.initial_map.as_str()) {
        opts.initial_map.clone()
    } else {
        "arcade".into()
    };
    let mut current_map: BakedMap = load_embedded_map(&map_id).expect("embedded map");
    let mut bot_count = opts.bot_count.min(10);
    let mut bot_difficulty = opts.bot_difficulty;
    let mut clients: HashMap<usize, ClientConn> = HashMap::new();
    let mut host_id: Option<String> = None;
    let mut next_player_num = 1usize;

    let mut sim = MatchSim::from_map(
        &current_map,
        MatchConfig {
            bot_count,
            bot_difficulty,
            ..Default::default()
        },
    );
    let mut phase = "playing".to_string(); // Drop-in ready immediately for seamless LAN!

    let tick_dur = Duration::from_secs_f32(SUBSTEP);
    let mut next_tick = Instant::now() + tick_dur;

    while !stop.load(Ordering::SeqCst) {
        while let Ok(ev) = rx.try_recv() {
            match ev {
                RoomEvent::ClientDisconnected { conn_id } => {
                    if let Some(c) = clients.remove(&conn_id) {
                        sim.remove_actor(&c.id);
                        if host_id.as_deref() == Some(c.id.as_str()) {
                            host_id = clients.values().next().map(|v| v.id.clone());
                        }
                        broadcast_room(&clients, &phase, host_id.as_deref().unwrap_or(""), &current_map, bot_count, bot_difficulty);
                    }
                }
                RoomEvent::ClientMessage { conn_id, msg, tx } => match msg {
                    ClientMsg::Join {
                        protocol,
                        name,
                        appearance,
                        primary,
                        map,
                        bot_count: req_bots,
                        bot_difficulty: req_diff,
                    } => {
                        if protocol != LAN_INPUT_PROTOCOL {
                            let _ = tx.send(
                                serde_json::to_string(&ServerMsg::Error {
                                    message: format!("Protocol mismatch (expected {LAN_INPUT_PROTOCOL})"),
                                    code: Some("protocol".into()),
                                })
                                .unwrap(),
                            );
                            continue;
                        }
                        if clients.len() >= 4 && !clients.contains_key(&conn_id) {
                            let _ = tx.send(
                                serde_json::to_string(&ServerMsg::Error {
                                    message: "Room is full (max 4 human players)".into(),
                                    code: Some("full".into()),
                                })
                                .unwrap(),
                            );
                            continue;
                        }
                        let is_first = clients.is_empty();
                        if is_first {
                            if let Some(m) = map.as_deref() {
                                if DISTRICT_IDS.contains(&m) && m != map_id {
                                    map_id = m.to_string();
                                    current_map = load_embedded_map(&map_id).unwrap();
                                }
                            }
                            if let Some(bc) = req_bots {
                                bot_count = bc.min(10);
                            }
                            if let Some(bd) = req_diff {
                                bot_difficulty = bd;
                            }
                            sim = MatchSim::from_map(
                                &current_map,
                                MatchConfig {
                                    bot_count,
                                    bot_difficulty,
                                    ..Default::default()
                                },
                            );
                        }
                        let player_id = format!("p{next_player_num}");
                        next_player_num += 1;
                        let clean_name = if name.trim().is_empty() {
                            format!("Player {player_id}")
                        } else {
                            name.trim().chars().take(24).collect()
                        };
                        let prim = primary.unwrap_or(WeaponKind::Rifle);
                        if host_id.is_none() {
                            host_id = Some(player_id.clone());
                        }
                        sim.add_human(&player_id, &clean_name, appearance, prim, true);
                        clients.insert(
                            conn_id,
                            ClientConn {
                                id: player_id.clone(),
                                name: clean_name,
                                appearance,
                                primary: prim,
                                ready: true,
                                tx: tx.clone(),
                            },
                        );
                        let _ = tx.send(
                            serde_json::to_string(&ServerMsg::Joined {
                                protocol: LAN_INPUT_PROTOCOL,
                                player_id,
                                host_id: host_id.clone().unwrap_or_default(),
                                map: current_map.id.clone(),
                                layout_version: current_map.layout_version.clone(),
                            })
                            .unwrap(),
                        );
                        broadcast_room(&clients, &phase, host_id.as_deref().unwrap_or(""), &current_map, bot_count, bot_difficulty);
                    }
                    ClientMsg::Configure {
                        map,
                        bot_count: bc,
                        bot_difficulty: bd,
                    } => {
                        let is_host = clients
                            .get(&conn_id)
                            .is_some_and(|c| host_id.as_deref() == Some(c.id.as_str()));
                        if is_host && DISTRICT_IDS.contains(&map.as_str()) {
                            map_id = map;
                            current_map = load_embedded_map(&map_id).unwrap();
                            bot_count = bc.min(10);
                            bot_difficulty = bd;
                            sim = MatchSim::from_map(
                                &current_map,
                                MatchConfig {
                                    bot_count,
                                    bot_difficulty,
                                    ..Default::default()
                                },
                            );
                            for c in clients.values() {
                                sim.add_human(&c.id, &c.name, c.appearance, c.primary, true);
                            }
                            phase = "playing".into();
                            broadcast_room(&clients, &phase, host_id.as_deref().unwrap_or(""), &current_map, bot_count, bot_difficulty);
                        }
                    }
                    ClientMsg::Start => {
                        phase = "playing".into();
                        sim = MatchSim::from_map(
                            &current_map,
                            MatchConfig {
                                bot_count,
                                bot_difficulty,
                                ..Default::default()
                            },
                        );
                        for c in clients.values() {
                            sim.add_human(&c.id, &c.name, c.appearance, c.primary, true);
                        }
                        broadcast_room(&clients, &phase, host_id.as_deref().unwrap_or(""), &current_map, bot_count, bot_difficulty);
                    }
                    ClientMsg::Ready => {
                        if let Some(c) = clients.get_mut(&conn_id) {
                            c.ready = true;
                        }
                    }
                    ClientMsg::Input(inp) => {
                        if let Some(c) = clients.get(&conn_id) {
                            sim.push_input(&c.id, inp);
                        }
                    }
                    ClientMsg::Leave => {
                        if let Some(c) = clients.remove(&conn_id) {
                            sim.remove_actor(&c.id);
                            broadcast_room(&clients, &phase, host_id.as_deref().unwrap_or(""), &current_map, bot_count, bot_difficulty);
                        }
                    }
                },
            }
        }

        let now = Instant::now();
        if now >= next_tick {
            next_tick += tick_dur;
            if now > next_tick + Duration::from_millis(100) {
                next_tick = now + tick_dur;
            }
            if !clients.is_empty() && phase == "playing" {
                let events = sim.step(SUBSTEP);
                let state = ServerMsg::State {
                    tick: sim.tick,
                    clock: sim.clock,
                    remaining: sim.remaining_seconds(),
                    over: sim.over,
                    map: current_map.id.clone(),
                    actors: sim.snapshot(),
                    events,
                };
                if let Ok(json) = serde_json::to_string(&state) {
                    for c in clients.values() {
                        let _ = c.tx.send(json.clone());
                    }
                }
            }
        } else {
            thread::sleep(Duration::from_millis(1));
        }
    }
}

fn broadcast_room(
    clients: &HashMap<usize, ClientConn>,
    phase: &str,
    host_id: &str,
    map: &BakedMap,
    bot_count: usize,
    bot_difficulty: BotDifficulty,
) {
    let players: Vec<RoomPlayerInfo> = clients
        .values()
        .map(|c| RoomPlayerInfo {
            id: c.id.clone(),
            name: c.name.clone(),
            appearance: c.appearance,
            connected: true,
            ready: c.ready,
            kind: "human".into(),
        })
        .collect();
    let msg = ServerMsg::Room {
        phase: phase.into(),
        host_id: host_id.into(),
        map: map.id.clone(),
        layout_version: map.layout_version.clone(),
        bot_count,
        bot_difficulty,
        players,
    };
    if let Ok(json) = serde_json::to_string(&msg) {
        for c in clients.values() {
            let _ = c.tx.send(json.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use eq_core::protocol::PlayerInput;

    #[test]
    fn lan_server_accepts_http_health_and_websocket_multiplayer_loop() {
        let srv = start_server(ServerOptions {
            host: "127.0.0.1".into(),
            port: 0,
            initial_map: "arcade".into(),
            bot_count: 4,
            bot_difficulty: BotDifficulty::Standard,
            web_dir: None,
        })
        .expect("server starts");

        // 1. Verify HTTP /healthz
        let mut http = TcpStream::connect(srv.addr).expect("http connect");
        http.write_all(b"GET /healthz HTTP/1.1\r\nHost: localhost\r\n\r\n")
            .unwrap();
        let mut resp = String::new();
        http.read_to_string(&mut resp).unwrap();
        assert!(resp.contains("200 OK") && resp.contains("ember-quay-rust"));

        // 2. Verify two real WebSocket clients join & receive 60Hz snapshots
        let (mut ws1, _) = tungstenite::connect(srv.ws_url()).expect("ws1 connect");
        let (mut ws2, _) = tungstenite::connect(srv.ws_url()).expect("ws2 connect");

        for (ws, name) in [(&mut ws1, "HostA"), (&mut ws2, "FriendB")] {
            let join = serde_json::to_string(&ClientMsg::Join {
                protocol: LAN_INPUT_PROTOCOL,
                name: name.into(),
                appearance: 1,
                primary: Some(WeaponKind::Rifle),
                map: None,
                bot_count: None,
                bot_difficulty: None,
            })
            .unwrap();
            ws.send(Message::Text(join.into())).unwrap();
        }

        // Send movement input from ws1
        let inp = serde_json::to_string(&ClientMsg::Input(PlayerInput {
            seq: 1,
            forward: true,
            active: true,
            weapon: WeaponKind::Rifle,
            ..Default::default()
        }))
        .unwrap();
        ws1.send(Message::Text(inp.into())).unwrap();

        let mut got_joined = false;
        let mut got_state_with_both = false;
        for _ in 0..40 {
            if let Ok(Message::Text(txt)) = ws1.read() {
                if let Ok(m) = serde_json::from_str::<ServerMsg>(&txt) {
                    match m {
                        ServerMsg::Joined { protocol, .. } => {
                            assert_eq!(protocol, LAN_INPUT_PROTOCOL);
                            got_joined = true;
                        }
                        ServerMsg::State { actors, .. } => {
                            let humans = actors.iter().filter(|a| !a.is_bot).count();
                            let bots = actors.iter().filter(|a| a.is_bot).count();
                            if humans == 2 && bots == 4 {
                                got_state_with_both = true;
                                break;
                            }
                        }
                        _ => {}
                    }
                }
            }
        }
        assert!(got_joined, "client received Joined");
        assert!(got_state_with_both, "state snapshot contains 2 humans + 4 bots");
        srv.stop();
    }
}
