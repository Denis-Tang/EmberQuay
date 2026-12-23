//! Native background WebSocket LAN client speaking `eq-core::protocol`.

#![cfg(not(target_arch = "wasm32"))]

use eq_core::protocol::{ClientMsg, PlayerInput, ServerMsg};
use eq_core::weapons::{WeaponKind, LAN_INPUT_PROTOCOL};
use std::sync::mpsc::{self, Receiver, Sender};
use std::thread;
use std::time::Duration;
use tungstenite::Message;

pub struct NativeLanClient {
    out_tx: Sender<String>,
    in_rx: Receiver<ServerMsg>,
}

impl NativeLanClient {
    pub fn connect(url: &str, player_name: &str, primary: WeaponKind) -> Result<Self, String> {
        let (mut ws, _) =
            tungstenite::connect(url).map_err(|e| format!("WebSocket connect {url}: {e}"))?;
        let join = serde_json::to_string(&ClientMsg::Join {
            protocol: LAN_INPUT_PROTOCOL,
            name: player_name.into(),
            appearance: 0,
            primary: Some(primary),
            map: None,
            bot_count: None,
            bot_difficulty: None,
        })
        .unwrap();
        ws.send(Message::Text(join.into()))
            .map_err(|e| format!("send join: {e}"))?;

        if let tungstenite::stream::MaybeTlsStream::Plain(tcp) = ws.get_ref() {
            let _ = tcp.set_nonblocking(true);
        }

        let (out_tx, out_rx) = mpsc::channel::<String>();
        let (in_tx, in_rx) = mpsc::channel::<ServerMsg>();

        thread::Builder::new()
            .name("eq-lan-client".into())
            .spawn(move || loop {
                while let Ok(txt) = out_rx.try_recv() {
                    if ws.send(Message::Text(txt.into())).is_err() {
                        return;
                    }
                }
                match ws.read() {
                    Ok(Message::Text(txt)) => {
                        if let Ok(msg) = serde_json::from_str::<ServerMsg>(&txt) {
                            if in_tx.send(msg).is_err() {
                                return;
                            }
                        }
                    }
                    Ok(Message::Ping(p)) => {
                        let _ = ws.send(Message::Pong(p));
                    }
                    Ok(Message::Close(_)) => return,
                    Ok(_) => {}
                    Err(tungstenite::Error::Io(ref e))
                        if e.kind() == std::io::ErrorKind::WouldBlock =>
                    {
                        thread::sleep(Duration::from_millis(2));
                    }
                    Err(_) => return,
                }
            })
            .map_err(|e| format!("spawn lan client: {e}"))?;

        Ok(Self { out_tx, in_rx })
    }

    pub fn send_input(&self, input: PlayerInput) {
        if let Ok(txt) = serde_json::to_string(&ClientMsg::Input(input)) {
            let _ = self.out_tx.send(txt);
        }
    }

    pub fn poll(&self) -> Vec<ServerMsg> {
        let mut out = Vec::new();
        while let Ok(m) = self.in_rx.try_recv() {
            out.push(m);
        }
        out
    }
}
