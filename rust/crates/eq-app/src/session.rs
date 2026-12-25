//! Shared game session controller used identically by both the Native Desktop App
//! and the WASM Browser Client. Owns map loading, solo simulation, LAN state sync,
//! visual tracers/recoil/hitmarkers/damage vignette, audio cues, and HUD telemetry.

use eq_assets::{load_embedded_map, BakedMap, DISTRICT_IDS};
use eq_audio::{AudioEngine, SoundCue};
use eq_core::bots::BotDifficulty;
use eq_core::collision::eye_height;
use eq_core::match_sim::{MatchConfig, MatchSim};
use eq_core::protocol::{ActorSnapshot, MatchEvent, PlayerInput, ServerMsg};
use eq_core::weapons::{yaw_angle, WeaponKind, PITCH_LIMIT, SCOPE_VISIBLE_AT};
use eq_render::hud::HudState;
use eq_render::{CameraView, RenderPreset, RenderStats, TracerFx, ViewmodelState};
use glam::Vec3;

pub const MOUSE_SENSITIVITY_RAD: f32 = 0.00176; // Matches Ember Quay linear yaw spec

struct ActiveTracer {
    fx: TracerFx,
    ttl: f32,
}

pub struct GameSession {
    pub map_idx: usize,
    pub map: BakedMap,
    pub sim: MatchSim,
    pub bot_count: usize,
    pub bot_difficulty: BotDifficulty,
    pub preset: RenderPreset,

    pub playing: bool,
    pub paused: bool,
    pub self_id: String,
    pub lan_connected: bool,
    pub lan_status: String,
    pub remote_actors: Vec<ActorSnapshot>,
    pub remote_remaining: f32,

    pub primary_weapon: WeaponKind,
    pub weapon: WeaponKind,
    pub prev_weapon: WeaponKind,
    pub yaw: f32,
    pub pitch: f32,
    pub sensitivity: f32,
    pub scoped_now: bool,
    pub input_seq: u64,
    pub held: HeldKeys,
    pub fire_tap: bool,
    pub aim_tap: bool,

    pub time: f32,
    pub bob_phase: f32,
    pub recoil_kick: f32,
    pub muzzle_flash: f32,
    pub slash_anim: f32,
    pub hit_flash: f32,
    pub headshot_flash: bool,
    pub damage_flash: f32,
    pub last_hp: f32,
    pub streak: u32,
    pub streak_flash: f32,
    pub kill_feed: Vec<String>,
    tracers: Vec<ActiveTracer>,

    pub fps_smooth: f32,
    pub frame_ms_smooth: f32,
    pub last_stats: RenderStats,
    pub adapter_label: String,
    pub audio: AudioEngine,
    pub muted: bool,
    pub map_dirty_gpu: bool,

    pub diag_mode: u32,
    pub festival_twilight: f32,
    pub tour_mode: bool,
    pub saved_combat_bots: usize,
    pub has_teleported: bool,
    pub web_shell_overlay: bool,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct HeldKeys {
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
    pub heavy: bool,
}

impl GameSession {
    pub fn new(initial_map: &str, muted_audio: bool) -> Self {
        let map_idx = DISTRICT_IDS
            .iter()
            .position(|&id| id == initial_map)
            .unwrap_or(0);
        let map = load_embedded_map(DISTRICT_IDS[map_idx]).expect("embedded map");
        let bot_count = 6;
        let bot_difficulty = BotDifficulty::Standard;
        let mut sim = MatchSim::from_map(
            &map,
            MatchConfig {
                bot_count,
                bot_difficulty,
                ..Default::default()
            },
        );
        sim.add_human("player", "Player", 0, WeaponKind::Rifle, true);
        let yaw = map.default_spawn.yaw;

        Self {
            map_idx,
            map,
            sim,
            bot_count,
            bot_difficulty,
            preset: RenderPreset::Native2K,
            playing: false,
            paused: false,
            self_id: "player".into(),
            lan_connected: false,
            lan_status: "OFFLINE (SOLO)".into(),
            remote_actors: Vec::new(),
            remote_remaining: 300.0,
            primary_weapon: WeaponKind::Rifle,
            weapon: WeaponKind::Rifle,
            prev_weapon: WeaponKind::Pistol,
            yaw,
            pitch: 0.0,
            sensitivity: 1.0,
            scoped_now: false,
            input_seq: 0,
            held: HeldKeys::default(),
            fire_tap: false,
            aim_tap: false,
            time: 0.0,
            bob_phase: 0.0,
            recoil_kick: 0.0,
            muzzle_flash: 0.0,
            slash_anim: 0.0,
            hit_flash: 0.0,
            headshot_flash: false,
            damage_flash: 0.0,
            last_hp: 100.0,
            streak: 0,
            streak_flash: 0.0,
            kill_feed: Vec::new(),
            tracers: Vec::new(),
            fps_smooth: 60.0,
            frame_ms_smooth: 16.6,
            last_stats: RenderStats {
                draw_calls: 0,
                visible_triangles: 0,
                visible_chunks: 0,
                total_chunks: 0,
            },
            adapter_label: "WGPU".into(),
            audio: AudioEngine::new(muted_audio),
            muted: muted_audio,
            map_dirty_gpu: false,
            diag_mode: 0,
            festival_twilight: 0.0,
            tour_mode: false,
            saved_combat_bots: bot_count,
            has_teleported: false,
            web_shell_overlay: cfg!(target_arch = "wasm32"),
        }
    }

    pub fn clear_held_keys(&mut self) {
        self.held = HeldKeys::default();
        self.fire_tap = false;
        self.aim_tap = false;
    }

    pub fn adjust_sensitivity(&mut self, delta: f32) {
        self.sensitivity = (self.sensitivity + delta).clamp(0.25, 3.0);
    }

    pub fn toggle_mute(&mut self) {
        self.muted = !self.muted;
        if let Ok(mut m) = self.audio.mixer.lock() {
            m.muted = self.muted;
        }
    }

    pub fn select_map_index(&mut self, idx: usize) {
        let next = idx % DISTRICT_IDS.len();
        if next == self.map_idx && !self.lan_connected {
            return;
        }
        self.map_idx = next;
        self.map = load_embedded_map(DISTRICT_IDS[self.map_idx]).expect("embedded map");
        self.map_dirty_gpu = true;
        self.has_teleported = false;
        self.restart_solo();
    }

    pub fn select_map_by_id(&mut self, id: &str) {
        if let Some(idx) = DISTRICT_IDS.iter().position(|&m| m == id) {
            if idx != self.map_idx {
                self.map_idx = idx;
                self.map = load_embedded_map(id).expect("embedded map");
                self.map_dirty_gpu = true;
                self.has_teleported = false;
            }
        }
    }

    pub fn select_map_by_id_solo(&mut self, id: &str) {
        if let Some(idx) = DISTRICT_IDS.iter().position(|&m| m == id) {
            self.map_idx = idx;
            self.map = load_embedded_map(id).expect("embedded map");
            self.map_dirty_gpu = true;
            self.has_teleported = false;
            if !self.lan_connected {
                self.restart_solo();
            }
        }
    }

    pub fn restart_solo(&mut self) {
        let active_bots = if self.tour_mode { 0 } else { self.bot_count };
        self.sim = MatchSim::from_map(
            &self.map,
            MatchConfig {
                bot_count: active_bots,
                bot_difficulty: self.bot_difficulty,
                ..Default::default()
            },
        );
        self.self_id = "player".into();
        self.sim
            .add_human(&self.self_id, "Player", 0, self.primary_weapon, true);
        self.yaw = self.map.default_spawn.yaw;
        self.pitch = 0.0;
        self.weapon = self.primary_weapon;
        self.last_hp = 100.0;
        self.damage_flash = 0.0;
        self.streak = 0;
        self.streak_flash = 0.0;
        self.kill_feed.clear();
        self.tracers.clear();
    }

    pub fn teleport_player(&mut self, x: f32, y: f32, z: f32, yaw: f32, pitch: f32) {
        self.yaw = yaw_angle(yaw);
        self.pitch = pitch.clamp(-PITCH_LIMIT, PITCH_LIMIT);
        self.has_teleported = true;
        self.clear_held_keys();
        if !self.lan_connected {
            self.sim.teleport_actor(&self.self_id, x, y, z, self.yaw, self.pitch);
        }
    }

    pub fn set_diag_mode(&mut self, mode: u32) {
        self.diag_mode = mode.min(4);
    }

    pub fn set_festival_twilight(&mut self, amount: f32) {
        self.festival_twilight = amount.clamp(0.0, 1.0);
    }

    pub fn set_tour_mode(&mut self, paused_bots: bool) {
        if paused_bots == self.tour_mode {
            return;
        }
        self.tour_mode = paused_bots;
        if paused_bots {
            if self.bot_count > 0 {
                self.saved_combat_bots = self.bot_count;
            }
            self.bot_count = 0;
            self.scoped_now = false;
            self.clear_held_keys();
            if !self.lan_connected {
                self.sim.set_bot_count_live(0);
            }
        } else {
            let restore = self.saved_combat_bots.max(6).min(10);
            self.bot_count = restore;
            if !self.lan_connected {
                self.sim.set_bot_count_live(restore);
            }
        }
    }

    pub fn set_bot_count_live(&mut self, count: usize) {
        let clamped = count.min(10);
        self.bot_count = clamped;
        if clamped > 0 {
            self.saved_combat_bots = clamped;
            self.tour_mode = false;
        }
        if !self.lan_connected {
            self.sim.set_bot_count_live(clamped);
        }
    }

    pub fn adjust_bots(&mut self, delta: i32) {
        let next = (self.bot_count as i32 + delta).clamp(0, 10) as usize;
        if next != self.bot_count {
            self.bot_count = next;
            if next > 0 {
                self.saved_combat_bots = next;
            }
            if !self.lan_connected {
                self.restart_solo();
            }
        }
    }

    pub fn cycle_difficulty(&mut self) {
        self.bot_difficulty = match self.bot_difficulty {
            BotDifficulty::Easy => BotDifficulty::Standard,
            BotDifficulty::Standard => BotDifficulty::Hard,
            BotDifficulty::Hard => BotDifficulty::Easy,
        };
        if !self.lan_connected {
            self.restart_solo();
        }
    }

    pub fn cycle_preset(&mut self) {
        self.preset = match self.preset {
            RenderPreset::Native2K => RenderPreset::OfficeEco2K,
            RenderPreset::OfficeEco2K => RenderPreset::MaxFps1080p,
            RenderPreset::MaxFps1080p => RenderPreset::Native2K,
        };
    }

    pub fn set_preset_index(&mut self, idx: u32) {
        self.preset = match idx {
            1 => RenderPreset::OfficeEco2K,
            2 => RenderPreset::MaxFps1080p,
            _ => RenderPreset::Native2K,
        };
    }

    pub fn preset_index(&self) -> u32 {
        match self.preset {
            RenderPreset::Native2K => 0,
            RenderPreset::OfficeEco2K => 1,
            RenderPreset::MaxFps1080p => 2,
        }
    }

    pub fn switch_weapon(&mut self, next: WeaponKind) {
        if next != self.weapon {
            self.prev_weapon = self.weapon;
            self.weapon = next;
        }
    }

    pub fn set_weapon_index(&mut self, idx: u32) {
        let w = match idx {
            1 => WeaponKind::Sniper,
            2 => WeaponKind::Pistol,
            3 => WeaponKind::Knife,
            _ => WeaponKind::Rifle,
        };
        if matches!(w, WeaponKind::Rifle | WeaponKind::Sniper) {
            self.primary_weapon = w;
        }
        self.switch_weapon(w);
    }

    pub fn weapon_index(&self) -> u32 {
        match self.weapon {
            WeaponKind::Rifle => 0,
            WeaponKind::Sniper => 1,
            WeaponKind::Pistol => 2,
            WeaponKind::Knife => 3,
        }
    }

    pub fn swap_primary(&mut self) {
        self.primary_weapon = match self.primary_weapon {
            WeaponKind::Rifle => WeaponKind::Sniper,
            _ => WeaponKind::Rifle,
        };
        if matches!(self.weapon, WeaponKind::Rifle | WeaponKind::Sniper) {
            self.weapon = self.primary_weapon;
        }
    }

    /// Strict linear mouse turn: Δyaw = -dx * 0.00176 * sensitivity (zero accel, zero smoothing).
    pub fn apply_mouse_delta(&mut self, dx: f64, dy: f64) {
        if !self.playing || self.paused {
            return;
        }
        let scope_scale = if self.scoped_now { 0.42 } else { 1.0 };
        let k = MOUSE_SENSITIVITY_RAD * self.sensitivity * scope_scale;
        self.yaw = yaw_angle(self.yaw - (dx as f32) * k);
        self.pitch = (self.pitch - (dy as f32) * k).clamp(-PITCH_LIMIT, PITCH_LIMIT);
    }

    pub fn build_input(&mut self) -> PlayerInput {
        self.input_seq += 1;
        let allow_combat = !self.tour_mode;
        let inp = PlayerInput {
            seq: self.input_seq,
            yaw: self.yaw,
            pitch: self.pitch,
            weapon: self.weapon,
            forward: self.held.forward,
            back: self.held.back,
            left: self.held.left,
            right: self.held.right,
            jump: self.held.jump,
            crouch: self.held.crouch,
            sprint: self.held.sprint,
            fire: allow_combat && self.held.fire,
            aim: allow_combat && self.held.aim,
            reload: allow_combat && self.held.reload,
            heavy: allow_combat && self.held.heavy,
            active: true,
            fire_tap: allow_combat && self.fire_tap,
            aim_tap: allow_combat && self.aim_tap,
            auto_rezoom: true,
        };
        self.fire_tap = false;
        self.aim_tap = false;
        inp
    }

    pub fn apply_server_msg(&mut self, msg: ServerMsg) {
        match msg {
            ServerMsg::Joined { player_id, map, .. } => {
                self.self_id = player_id;
                self.lan_connected = true;
                self.select_map_by_id(&map);
                self.lan_status = format!("CONNECTED ({})", map.to_uppercase());
            }
            ServerMsg::Room { map, players, .. } => {
                self.select_map_by_id(&map);
                self.lan_status = format!("LAN ROOM: {} PLAYERS", players.len());
            }
            ServerMsg::State {
                remaining,
                map,
                actors,
                events,
                ..
            } => {
                self.select_map_by_id(&map);
                self.remote_remaining = remaining;
                self.remote_actors = actors;
                self.process_events(&events);
            }
            ServerMsg::Error { message, .. } => {
                self.lan_status = format!("LAN ERR: {message}");
            }
        }
    }

    pub fn update(&mut self, dt: f32) -> Option<PlayerInput> {
        let clamped_dt = dt.clamp(0.0001, 0.1);
        self.time += clamped_dt;
        let inst_ms = clamped_dt * 1000.0;
        self.frame_ms_smooth = self.frame_ms_smooth * 0.92 + inst_ms * 0.08;
        self.fps_smooth = 1000.0 / self.frame_ms_smooth.max(0.1);

        // Decay visual feedback
        self.recoil_kick = (self.recoil_kick - clamped_dt * 9.0).max(0.0);
        self.muzzle_flash = (self.muzzle_flash - clamped_dt * 18.0).max(0.0);
        self.slash_anim = (self.slash_anim - clamped_dt * 5.0).max(0.0);
        self.hit_flash = (self.hit_flash - clamped_dt * 4.5).max(0.0);
        self.damage_flash = (self.damage_flash - clamped_dt * 2.8).max(0.0);
        self.streak_flash = (self.streak_flash - clamped_dt * 0.65).max(0.0);
        for t in &mut self.tracers {
            t.ttl -= clamped_dt;
        }
        self.tracers.retain(|t| t.ttl > 0.0);

        if !self.playing || self.paused {
            self.scoped_now = false;
            return None;
        }

        let input = self.build_input();
        if self.lan_connected {
            self.sync_local_actor_feedback(clamped_dt);
            return Some(input);
        }

        self.sim.push_input(&self.self_id, input);
        let events = self.sim.step(clamped_dt);
        self.process_events(&events);
        self.sync_local_actor_feedback(clamped_dt);
        None
    }

    fn sync_local_actor_feedback(&mut self, dt: f32) {
        let actors = self.current_actors();
        if let Some(me) = actors.iter().find(|a| a.id == self.self_id) {
            if me.alive && me.hp < self.last_hp - 0.5 {
                self.damage_flash = 1.0;
            }
            if !me.alive {
                self.streak = 0;
            }
            self.last_hp = me.hp;
            self.scoped_now = me.alive && me.weapon == WeaponKind::Sniper && me.ads_blend > SCOPE_VISIBLE_AT;
            let spd = me.vx.hypot(me.vz);
            if me.grounded && spd > 0.4 {
                self.bob_phase += dt * (7.5 + spd * 0.65);
            }
        }
    }

    fn process_events(&mut self, events: &[MatchEvent]) {
        let actors = self.current_actors();
        let ear = actors
            .iter()
            .find(|a| a.id == self.self_id)
            .map(|a| Vec3::new(a.x, a.y + eye_height(a.crouch), a.z))
            .unwrap_or(Vec3::new(self.map.vista.x, self.map.vista.y, self.map.vista.z));
        let yaw = self.yaw;

        for ev in events {
            match ev {
                MatchEvent::Shot {
                    shooter,
                    weapon,
                    origin,
                    end,
                    hit_actor,
                    head,
                    heavy,
                    ..
                } => {
                    let is_self = shooter == &self.self_id;
                    if is_self {
                        if *weapon == WeaponKind::Knife {
                            self.slash_anim = 1.0;
                        } else {
                            self.recoil_kick = if *weapon == WeaponKind::Sniper { 1.0 } else { 0.48 };
                            self.muzzle_flash = 1.0;
                        }
                        if hit_actor.is_some() {
                            self.hit_flash = 1.0;
                            self.headshot_flash = *head;
                            if let Ok(mut m) = self.audio.mixer.lock() {
                                m.play_local(SoundCue::HitMarker { head: *head }, 0.85);
                            }
                        }
                        if let Ok(mut m) = self.audio.mixer.lock() {
                            m.play_weapon_local(*weapon, *heavy);
                        }
                    } else if let Ok(mut m) = self.audio.mixer.lock() {
                        let cue = match weapon {
                            WeaponKind::Sniper => SoundCue::SniperShot,
                            WeaponKind::Pistol => SoundCue::PistolShot,
                            WeaponKind::Knife => SoundCue::KnifeSlash { heavy: *heavy },
                            WeaponKind::Rifle => SoundCue::RifleShot,
                        };
                        m.play_spatial(
                            cue,
                            ear,
                            yaw,
                            Vec3::from_array(*origin),
                            &self.map.bounds,
                            &self.map.blocks,
                            46.0,
                            0.72,
                        );
                    }
                    if *weapon != WeaponKind::Knife {
                        let col = if *weapon == WeaponKind::Sniper {
                            [96, 238, 255]
                        } else if is_self {
                            [255, 218, 128]
                        } else {
                            [255, 134, 88]
                        };
                        let r = if *weapon == WeaponKind::Sniper { 0.022 } else { 0.011 };
                        self.tracers.push(ActiveTracer {
                            fx: TracerFx {
                                start: Vec3::from_array(*origin),
                                end: Vec3::from_array(*end),
                                color: col,
                                radius: r,
                            },
                            ttl: if *weapon == WeaponKind::Sniper { 0.22 } else { 0.075 },
                        });
                    }
                }
                MatchEvent::Kill {
                    killer,
                    killer_name,
                    victim_name,
                    weapon,
                    head,
                    streak,
                    ..
                } => {
                    let tag = if *head { "HS" } else { weapon.name() };
                    self.kill_feed.push(format!(
                        "{} [{}] {}",
                        killer_name.to_uppercase(),
                        tag.to_uppercase(),
                        victim_name.to_uppercase()
                    ));
                    if self.kill_feed.len() > 8 {
                        self.kill_feed.remove(0);
                    }
                    if killer == &self.self_id {
                        self.streak = *streak;
                        if *streak >= 2 {
                            self.streak_flash = 1.6;
                        }
                        if let Ok(mut m) = self.audio.mixer.lock() {
                            m.play_local(SoundCue::KillChime { streak: *streak }, 0.78);
                        }
                    }
                }
                MatchEvent::Footstep { actor, pos, landing } => {
                    if actor != &self.self_id {
                        if let Ok(mut m) = self.audio.mixer.lock() {
                            m.play_spatial(
                                SoundCue::Footstep { landing: *landing },
                                ear,
                                yaw,
                                Vec3::from_array(*pos),
                                &self.map.bounds,
                                &self.map.blocks,
                                28.0,
                                if *landing { 0.65 } else { 0.48 },
                            );
                        }
                    }
                }
                MatchEvent::Spawn { .. } => {}
            }
        }
    }

    pub fn current_actors(&self) -> Vec<ActorSnapshot> {
        if self.lan_connected {
            self.remote_actors.clone()
        } else {
            self.sim.snapshot()
        }
    }

    pub fn active_tracers(&self) -> Vec<TracerFx> {
        self.tracers.iter().map(|t| t.fx).collect()
    }

    pub fn camera_and_viewmodel(&self, actors: &[ActorSnapshot]) -> (CameraView, ViewmodelState) {
        if !self.playing && !self.has_teleported {
            let v = self.map.vista;
            let orbit = (self.time * 0.14).sin() * 0.06;
            return (
                CameraView {
                    pos: Vec3::new(v.x, v.y, v.z),
                    yaw: v.yaw + orbit,
                    pitch: v.pitch,
                    fov_deg: v.fov,
                },
                ViewmodelState {
                    visible: false,
                    weapon: self.weapon,
                    ads_blend: 0.0,
                    bob_phase: 0.0,
                    move_speed: 0.0,
                    recoil_kick: 0.0,
                    reload_progress: 0.0,
                    equip_progress: 1.0,
                    slash_progress: 0.0,
                    muzzle_flash: 0.0,
                },
            );
        }

        let me = actors.iter().find(|a| a.id == self.self_id);
        let (pos, weapon, ads, spd, reload_p, equip_p, alive) = if let Some(a) = me {
            let reload_p = if a.reload_for > 0.0 {
                let d = a.weapon.spec().reload.max(0.1);
                ((1.0 - a.reload_for / d) * std::f32::consts::PI).sin()
            } else {
                0.0
            };
            let equip_p = if a.equip_for > 0.0 {
                1.0 - (a.equip_for / a.weapon.spec().draw.max(0.1)).clamp(0.0, 1.0)
            } else {
                1.0
            };
            (
                Vec3::new(a.x, a.y + eye_height(a.crouch), a.z),
                a.weapon,
                a.ads_blend,
                a.vx.hypot(a.vz),
                reload_p,
                equip_p,
                a.alive,
            )
        } else {
            let s = self.map.default_spawn;
            (Vec3::new(s.x, s.y + eye_height(0.0), s.z), self.weapon, 0.0, 0.0, 0.0, 1.0, true)
        };

        let scoped = !self.tour_mode && weapon == WeaponKind::Sniper && ads > SCOPE_VISIBLE_AT && alive;
        let cam = CameraView::from_actor(pos, self.yaw, self.pitch, weapon, if self.tour_mode { 0.0 } else { ads });
        let vm = ViewmodelState {
            visible: self.playing && !self.tour_mode && alive && !scoped,
            weapon,
            ads_blend: ads,
            bob_phase: self.bob_phase,
            move_speed: spd,
            recoil_kick: self.recoil_kick,
            reload_progress: reload_p,
            equip_progress: equip_p,
            slash_progress: self.slash_anim,
            muzzle_flash: self.muzzle_flash,
        };
        (cam, vm)
    }

    pub fn build_hud_state<'a>(&'a self, actors: &'a [ActorSnapshot]) -> HudState<'a> {
        let me = actors.iter().find(|a| a.id == self.self_id);
        let (hp, shield, weapon, ammo, reserve, reloading, reload_frac, scoped, kills, deaths, spread) =
            if let Some(a) = me {
                let dur = a.weapon.spec().reload.max(0.1);
                let rf = if a.reload_for > 0.0 {
                    (1.0 - a.reload_for / dur).clamp(0.0, 1.0)
                } else {
                    0.0
                };
                let spd = a.vx.hypot(a.vz);
                let air = if a.grounded { 0.0 } else { 0.45 };
                let spread = (spd / 10.0 + self.recoil_kick * 0.65 + air) * (1.0 - a.ads_blend * 0.65);
                (
                    a.hp,
                    a.shield,
                    a.weapon,
                    a.ammo,
                    a.reserve,
                    a.reload_for > 0.0,
                    rf,
                    a.weapon == WeaponKind::Sniper && a.ads_blend > SCOPE_VISIBLE_AT && a.alive,
                    a.kills,
                    a.deaths,
                    spread,
                )
            } else {
                (100.0, 0.0, self.weapon, 30, 120, false, 0.0, false, 0, 0, 0.0)
            };
        let diff_str = match self.bot_difficulty {
            BotDifficulty::Easy => "CASUAL",
            BotDifficulty::Standard => "STANDARD",
            BotDifficulty::Hard => "ELITE",
        };
        HudState {
            playing: self.playing,
            paused: self.paused,
            menu_title: if self.paused { "PAUSED" } else { "EMBER QUAY" },
            map_id: &self.map.id,
            map_name: &self.map.name_en,
            hp,
            shield,
            weapon,
            ammo,
            reserve,
            reloading,
            reload_frac,
            scoped,
            crosshair_enemy: !self.lan_connected && self.playing && !self.tour_mode && self.sim.crosshair_on_enemy(&self.self_id),
            crosshair_spread: spread,
            hit_flash: self.hit_flash,
            headshot_flash: self.headshot_flash,
            damage_flash: self.damage_flash,
            remaining_s: if self.lan_connected {
                self.remote_remaining
            } else {
                self.sim.remaining_seconds()
            },
            kills,
            deaths,
            streak: self.streak,
            streak_flash: self.streak_flash,
            kill_feed: &self.kill_feed,
            bounds: &self.map.bounds,
            blocks: &self.map.blocks,
            actors,
            self_id: &self.self_id,
            fps: self.fps_smooth,
            frame_ms: self.frame_ms_smooth,
            draw_calls: self.last_stats.draw_calls,
            triangles: self.last_stats.visible_triangles,
            adapter_label: &self.adapter_label,
            bot_count: self.bot_count,
            bot_diff: diff_str,
            lan_status: &self.lan_status,
            quality_label: self.preset.label(),
            sensitivity: self.sensitivity,
            muted: self.muted,
            web_shell_overlay: self.web_shell_overlay,
            tour_mode: self.tour_mode,
        }
    }
}
