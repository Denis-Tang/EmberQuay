use eq_core::bots::BotDifficulty;
use eq_server::{start_server, ServerOptions};
use std::path::PathBuf;

fn main() {
    let mut opts = ServerOptions::default();
    for arg in std::env::args().skip(1) {
        if let Some(v) = arg.strip_prefix("--host=") {
            opts.host = v.to_string();
        } else if let Some(v) = arg.strip_prefix("--port=") {
            if let Ok(p) = v.parse() {
                opts.port = p;
            }
        } else if let Some(v) = arg.strip_prefix("--map=") {
            opts.initial_map = v.to_string();
        } else if let Some(v) = arg.strip_prefix("--bots=") {
            if let Ok(n) = v.parse() {
                opts.bot_count = n;
            }
        } else if let Some(v) = arg.strip_prefix("--difficulty=") {
            opts.bot_difficulty = match v {
                "easy" => BotDifficulty::Easy,
                "hard" => BotDifficulty::Hard,
                _ => BotDifficulty::Standard,
            };
        } else if let Some(v) = arg.strip_prefix("--web=") {
            opts.web_dir = Some(PathBuf::from(v));
        }
    }

    let srv = start_server(opts).expect("failed to start Ember Quay Rust LAN server");
    println!("=== Ember Quay Rust LAN Server (60 Hz) ===");
    println!("Browser Join (Zero Install): {}", srv.browser_url());
    println!("Native Client WebSocket    : {}", srv.ws_url());
    println!("Press Ctrl+C to stop.");
    loop {
        std::thread::sleep(std::time::Duration::from_secs(3600));
    }
}
