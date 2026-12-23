//! Wire-compatible LAN WebSocket protocol (`LAN_INPUT_PROTOCOL = 4`)
//! shared by native Rust desktop clients, WASM browser clients, and the Rust LAN server.

use crate::bots::BotDifficulty;
use crate::weapons::{WeaponKind, LAN_INPUT_PROTOCOL};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct PlayerInput {
    pub seq: u64,
    pub yaw: f32,
    pub pitch: f32,
    pub weapon: WeaponKind,
    pub forward: bool,
    pub back: bool,
    pub left: bool,
    pub right: bool,
    pub jump: bool,
    pub crouch: bool,
    pub sprint: bool,
    pub fire: bool,
    pub aim: bool,
    pub reload: bool,
    #[serde(default)]
    pub heavy: bool,
    #[serde(default)]
    pub active: bool,
    #[serde(default)]
    pub fire_tap: bool,
    #[serde(default)]
    pub aim_tap: bool,
    #[serde(default = "default_true")]
    pub auto_rezoom: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ClientMsg {
    Join {
        #[serde(default = "default_proto")]
        protocol: u32,
        name: String,
        #[serde(default)]
        appearance: u8,
        #[serde(default)]
        primary: Option<WeaponKind>,
        #[serde(default)]
        map: Option<String>,
        #[serde(default)]
        bot_count: Option<usize>,
        #[serde(default)]
        bot_difficulty: Option<BotDifficulty>,
    },
    Configure {
        map: String,
        bot_count: usize,
        bot_difficulty: BotDifficulty,
    },
    Start,
    Ready,
    Input(PlayerInput),
    Leave,
}

fn default_proto() -> u32 {
    LAN_INPUT_PROTOCOL
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RoomPlayerInfo {
    pub id: String,
    pub name: String,
    pub appearance: u8,
    pub connected: bool,
    pub ready: bool,
    pub kind: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ActorSnapshot {
    pub id: String,
    pub name: String,
    pub is_bot: bool,
    pub appearance: u8,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub vx: f32,
    pub vz: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub crouch: f32,
    pub hp: f32,
    pub alive: bool,
    pub staged: bool,
    pub shield: f32,
    pub weapon: WeaponKind,
    pub ammo: i32,
    pub reserve: i32,
    pub reload_for: f32,
    pub equip_for: f32,
    pub aim: bool,
    pub ads_blend: f32,
    pub sprint: bool,
    pub grounded: bool,
    pub kills: u32,
    pub deaths: u32,
    pub ack: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum MatchEvent {
    Shot {
        shooter: String,
        weapon: WeaponKind,
        origin: [f32; 3],
        end: [f32; 3],
        hit_actor: Option<String>,
        head: bool,
        wall_normal: Option<[f32; 3]>,
        heavy: bool,
    },
    Kill {
        killer: String,
        killer_name: String,
        victim: String,
        victim_name: String,
        weapon: WeaponKind,
        head: bool,
        streak: u32,
    },
    Footstep {
        actor: String,
        pos: [f32; 3],
        landing: bool,
    },
    Spawn {
        id: String,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ServerMsg {
    Joined {
        protocol: u32,
        player_id: String,
        host_id: String,
        map: String,
        layout_version: String,
    },
    Room {
        phase: String,
        host_id: String,
        map: String,
        layout_version: String,
        bot_count: usize,
        bot_difficulty: BotDifficulty,
        players: Vec<RoomPlayerInfo>,
    },
    State {
        tick: u64,
        clock: f32,
        remaining: f32,
        over: bool,
        map: String,
        actors: Vec<ActorSnapshot>,
        events: Vec<MatchEvent>,
    },
    Error {
        message: String,
        code: Option<String>,
    },
}
