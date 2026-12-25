//! Authoritative 60 Hz match simulation shared by Solo mode and the LAN room server.

use crate::bots::{BotBrain, BotCandidate, BotDifficulty, BOT_NAMES, BOT_SPAWN_SHIELD, SHOT_RANGE};
use crate::collision::{body_height, eye_height, BodyState, CollisionWorld, BODY_RADIUS, JUMP_SPEED};
use crate::hitboxes::{trace_hitboxes, HitboxPose};
use crate::protocol::{ActorSnapshot, MatchEvent, PlayerInput};
use crate::weapons::{
    shot_bloom, shot_direction, yaw_angle, FastRng, Loadout, WeaponKind, KNIFE_CONTACT,
    KNIFE_HEAVY_CONTACT, KNIFE_REACH, PITCH_LIMIT, SCOPE_VISIBLE_AT, SUBSTEP,
};
use eq_assets::{BakedMap, SpawnPoint};
use glam::Vec3;
use std::collections::VecDeque;

const RESPAWN_SECONDS: f32 = 2.18;
const FIRST_SPAWN_SHIELD: f32 = 1.25;
const RESPAWN_SHIELD: f32 = 1.55;
const MAX_INPUT_QUEUE: usize = 8;

#[derive(Clone, Debug)]
pub struct MatchConfig {
    pub bot_count: usize,
    pub bot_difficulty: BotDifficulty,
    pub round_seconds: f32,
    pub win_score: u32,
    pub seed: u32,
}

impl Default for MatchConfig {
    fn default() -> Self {
        Self {
            bot_count: 6,
            bot_difficulty: BotDifficulty::Standard,
            round_seconds: 300.0,
            win_score: 30,
            seed: 20261223,
        }
    }
}

#[derive(Clone, Debug)]
struct PendingSlash {
    remaining: f32,
    heavy: bool,
}

#[derive(Clone, Debug)]
struct Actor {
    id: String,
    name: String,
    is_bot: bool,
    appearance: u8,
    connected: bool,
    staged: bool,
    body: BodyState,
    yaw: f32,
    pitch: f32,
    hp: f32,
    alive: bool,
    shield_until: f32,
    respawn_for: f32,
    primary: WeaponKind,
    weapon: WeaponKind,
    loadout: Loadout,
    equip_for: f32,
    reload_for: f32,
    aim: bool,
    rezoom: bool,
    ads_blend: f32,
    sprint: bool,
    burst: u32,
    step_dist: f32,
    kills: u32,
    deaths: u32,
    streak: u32,
    ack: u64,
    shot_index: u32,
    prev_input: PlayerInput,
    inputs: VecDeque<PlayerInput>,
    slash: Option<PendingSlash>,
    brain: Option<BotBrain>,
}

pub struct MatchSim {
    pub map_id: String,
    pub layout_version: String,
    pub world: CollisionWorld,
    pub spawns: Vec<SpawnPoint>,
    pub default_spawn: SpawnPoint,
    pub config: MatchConfig,
    pub tick: u64,
    pub clock: f32,
    pub over: bool,
    actors: Vec<Actor>,
    rng: FastRng,
    step_events: Vec<MatchEvent>,
}

impl MatchSim {
    pub fn from_map(map: &BakedMap, config: MatchConfig) -> Self {
        let world = CollisionWorld::new(map.bounds, map.blocks.clone());
        let spawns: Vec<SpawnPoint> = map
            .spawns
            .iter()
            .copied()
            .filter(|s| world.player_fits(s.x, s.y, s.z, 0.0))
            .collect();
        let mut sim = Self {
            map_id: map.id.clone(),
            layout_version: map.layout_version.clone(),
            world,
            spawns: if spawns.is_empty() {
                vec![map.default_spawn]
            } else {
                spawns
            },
            default_spawn: map.default_spawn,
            config: config.clone(),
            tick: 0,
            clock: 0.0,
            over: false,
            actors: Vec::new(),
            rng: FastRng::from_seed(config.seed),
            step_events: Vec::new(),
        };
        let bot_count = config.bot_count.min(BOT_NAMES.len());
        for i in 0..bot_count {
            sim.add_bot(i);
        }
        sim
    }

    pub fn add_human(&mut self, id: &str, name: &str, appearance: u8, primary: WeaponKind, immediate: bool) {
        if self.actors.iter().any(|a| a.id == id) {
            return;
        }
        let start_primary = match primary {
            WeaponKind::Sniper => WeaponKind::Sniper,
            _ => WeaponKind::Rifle,
        };
        let sp = if immediate {
            self.default_spawn
        } else {
            self.choose_spawn(id)
        };
        let actor = Actor {
            id: id.to_string(),
            name: name.to_string(),
            is_bot: false,
            appearance: appearance % 4,
            connected: true,
            staged: !immediate,
            body: BodyState {
                x: sp.x,
                y: sp.y,
                z: sp.z,
                grounded: sp.y <= 0.001,
                ..Default::default()
            },
            yaw: yaw_angle(sp.yaw),
            pitch: 0.0,
            hp: 100.0,
            alive: true,
            shield_until: self.clock + FIRST_SPAWN_SHIELD,
            respawn_for: 0.0,
            primary: start_primary,
            weapon: start_primary,
            loadout: Loadout::new(),
            equip_for: 0.0,
            reload_for: 0.0,
            aim: false,
            rezoom: false,
            ads_blend: 0.0,
            sprint: false,
            burst: 0,
            step_dist: 0.0,
            kills: 0,
            deaths: 0,
            streak: 0,
            ack: 0,
            shot_index: 0,
            prev_input: PlayerInput {
                weapon: start_primary,
                auto_rezoom: true,
                ..Default::default()
            },
            inputs: VecDeque::new(),
            slash: None,
            brain: None,
        };
        self.actors.push(actor);
    }

    pub fn remove_actor(&mut self, id: &str) {
        self.actors.retain(|a| a.id != id);
    }

    /// Teleport an actor directly to a landmark / POI coordinate (foot height `y`)
    /// while zeroing velocity and keeping the player alive & responsive.
    pub fn teleport_actor(
        &mut self,
        id: &str,
        x: f32,
        y: f32,
        z: f32,
        yaw: f32,
        pitch: f32,
    ) -> bool {
        let Some(a) = self.actors.iter_mut().find(|a| a.id == id) else {
            return false;
        };
        let clamped_x = x.clamp(
            self.world.bounds.min_x + BODY_RADIUS,
            self.world.bounds.max_x - BODY_RADIUS,
        );
        let clamped_z = z.clamp(
            self.world.bounds.min_z + BODY_RADIUS,
            self.world.bounds.max_z - BODY_RADIUS,
        );
        let clamped_y = y.max(0.0);
        a.body = BodyState {
            x: clamped_x,
            y: clamped_y,
            z: clamped_z,
            vx: 0.0,
            vy: 0.0,
            vz: 0.0,
            crouch: 0.0,
            grounded: true,
        };
        a.yaw = yaw_angle(yaw);
        a.pitch = pitch.clamp(-PITCH_LIMIT, PITCH_LIMIT);
        a.alive = true;
        a.hp = 100.0;
        a.respawn_for = 0.0;
        a.staged = false;
        a.inputs.clear();
        a.prev_input.yaw = a.yaw;
        a.prev_input.pitch = a.pitch;
        true
    }

    /// Live-adjust bot count (e.g. toggling Tour Mode 0 bots <-> Combat Mode 6 bots)
    /// without resetting the human player's position or orientation.
    pub fn set_bot_count_live(&mut self, target_count: usize) {
        let target = target_count.min(BOT_NAMES.len());
        self.config.bot_count = target;
        let mut kept_bots = 0usize;
        self.actors.retain(|a| {
            if !a.is_bot {
                return true;
            }
            if kept_bots < target {
                kept_bots += 1;
                true
            } else {
                false
            }
        });
        let mut next_idx = kept_bots;
        while next_idx < target {
            let mut candidate = next_idx;
            while self.actors.iter().any(|a| a.id == format!("bot:{}", candidate + 1)) {
                candidate += 1;
            }
            self.add_bot(candidate);
            next_idx += 1;
        }
    }

    fn add_bot(&mut self, index: usize) {
        let id = format!("bot:{}", index + 1);
        let sp = self.choose_spawn(&id);
        let brain = BotBrain::new(sp.x, sp.z, self.clock, self.config.bot_difficulty, &mut self.rng);
        self.actors.push(Actor {
            id,
            name: BOT_NAMES[index % BOT_NAMES.len()].to_string(),
            is_bot: true,
            appearance: (index % 6) as u8,
            connected: true,
            staged: false,
            body: BodyState {
                x: sp.x,
                y: sp.y,
                z: sp.z,
                grounded: sp.y <= 0.001,
                ..Default::default()
            },
            yaw: yaw_angle(sp.yaw),
            pitch: 0.0,
            hp: 100.0,
            alive: true,
            shield_until: self.clock + BOT_SPAWN_SHIELD,
            respawn_for: 0.0,
            primary: WeaponKind::Rifle,
            weapon: WeaponKind::Rifle,
            loadout: Loadout::new(),
            equip_for: 0.0,
            reload_for: 0.0,
            aim: false,
            rezoom: false,
            ads_blend: 0.0,
            sprint: false,
            burst: 0,
            step_dist: 0.0,
            kills: 0,
            deaths: 0,
            streak: 0,
            ack: 0,
            shot_index: 0,
            prev_input: PlayerInput::default(),
            inputs: VecDeque::new(),
            slash: None,
            brain: Some(brain),
        });
    }

    pub fn push_input(&mut self, id: &str, input: PlayerInput) {
        if let Some(a) = self.actors.iter_mut().find(|a| a.id == id && !a.is_bot) {
            if a.staged && input.active {
                a.staged = false;
                a.shield_until = self.clock + FIRST_SPAWN_SHIELD;
                self.step_events.push(MatchEvent::Spawn { id: a.id.clone() });
            }
            if !a.alive && (input.weapon == WeaponKind::Rifle || input.weapon == WeaponKind::Sniper) {
                a.primary = input.weapon;
            }
            a.inputs.push_back(input);
            while a.inputs.len() > MAX_INPUT_QUEUE {
                a.inputs.pop_front();
            }
        }
    }

    pub fn remaining_seconds(&self) -> f32 {
        (self.config.round_seconds - self.clock).max(0.0)
    }

    fn choose_spawn(&mut self, exclude_id: &str) -> SpawnPoint {
        let mut best = self.spawns[0];
        let mut best_score = f32::NEG_INFINITY;
        for &s in &self.spawns {
            let mut occupied = false;
            let mut nearest = f32::INFINITY;
            let mut second = f32::INFINITY;
            let mut threat: Option<Vec3> = None;
            for other in &self.actors {
                if other.id == exclude_id || !other.alive || !other.connected || other.staged {
                    continue;
                }
                let d2 = (s.x - other.body.x).powi(2) + (s.z - other.body.z).powi(2);
                if s.y < other.body.y + body_height(other.body.crouch)
                    && other.body.y < s.y + body_height(0.0)
                    && d2 < (2.0 * BODY_RADIUS).powi(2)
                {
                    occupied = true;
                    break;
                }
                if d2 < nearest {
                    second = nearest;
                    nearest = d2;
                    threat = Some(Vec3::new(
                        other.body.x,
                        other.body.y + 1.40 - other.body.crouch * 0.55,
                        other.body.z,
                    ));
                } else if d2 < second {
                    second = d2;
                }
            }
            if occupied {
                continue;
            }
            let mut score = nearest.sqrt().min(28.0)
                + 0.24 * second.sqrt().min(24.0)
                + self.rng.next_f32() * 2.1;
            if nearest < 2.25 {
                score -= 100.0;
            }
            if let Some(t) = threat {
                if nearest < 28.0 * 28.0
                    && self
                        .world
                        .can_see(Vec3::new(s.x, s.y + 1.47, s.z), t)
                {
                    score -= 4.5;
                }
            }
            if score > best_score {
                best_score = score;
                best = s;
            }
        }
        best
    }

    fn respawn_actor(&mut self, idx: usize) {
        let id = self.actors[idx].id.clone();
        let sp = self.choose_spawn(&id);
        let clock = self.clock;
        let diff = self.config.bot_difficulty;
        let a = &mut self.actors[idx];
        a.body = BodyState {
            x: sp.x,
            y: sp.y,
            z: sp.z,
            grounded: sp.y <= 0.001,
            ..Default::default()
        };
        a.yaw = yaw_angle(sp.yaw);
        a.pitch = 0.0;
        a.hp = 100.0;
        a.alive = true;
        a.respawn_for = 0.0;
        a.shield_until = clock + if a.is_bot { BOT_SPAWN_SHIELD } else { RESPAWN_SHIELD };
        a.weapon = a.primary;
        a.loadout = Loadout::new();
        a.equip_for = 0.0;
        a.reload_for = 0.0;
        a.aim = false;
        a.rezoom = false;
        a.ads_blend = 0.0;
        a.sprint = false;
        a.burst = 0;
        a.slash = None;
        if let Some(brain) = &mut a.brain {
            brain.reset_spawn(sp.x, sp.z, clock, diff, &mut self.rng);
        }
        self.step_events.push(MatchEvent::Spawn { id });
    }

    /// Advance the entire match by `dt` seconds (internally sliced to `SUBSTEP = 1/60s`).
    pub fn step(&mut self, dt: f32) -> Vec<MatchEvent> {
        self.step_events.clear();
        if self.over {
            return Vec::new();
        }
        let mut remaining = dt.clamp(0.0, 0.15);
        while remaining > 1e-6 && !self.over {
            let slice = remaining.min(SUBSTEP);
            self.step_slice(slice);
            remaining -= slice;
        }
        std::mem::take(&mut self.step_events)
    }

    fn step_slice(&mut self, dt: f32) {
        self.tick += 1;
        self.clock += dt;
        if self.clock >= self.config.round_seconds {
            self.over = true;
            return;
        }

        // 1. Respawns
        for i in 0..self.actors.len() {
            if !self.actors[i].alive {
                self.actors[i].respawn_for -= dt;
                if self.actors[i].respawn_for <= 0.0 {
                    self.respawn_actor(i);
                }
            }
        }

        // 2. Snapshot candidates for bot perception
        let candidates: Vec<(String, bool, f32, f32, f32, f32, bool, bool, bool)> = self
            .actors
            .iter()
            .map(|a| {
                (
                    a.id.clone(),
                    !a.is_bot,
                    a.body.x,
                    a.body.y,
                    a.body.z,
                    a.body.crouch,
                    a.alive,
                    a.connected,
                    a.staged,
                )
            })
            .collect();
        let cand_refs: Vec<BotCandidate<'_>> = candidates
            .iter()
            .map(|c| BotCandidate {
                id: &c.0,
                is_human: c.1,
                x: c.2,
                y: c.3,
                z: c.4,
                crouch: c.5,
                alive: c.6,
                connected: c.7,
                staged: c.8,
            })
            .collect();

        // 3. Collect pending attacks for resolution after movement
        struct Attack {
            shooter_idx: usize,
            weapon: WeaponKind,
            origin: Vec3,
            dir: Vec3,
            max_dist: f32,
            heavy: bool,
            is_bot: bool,
        }
        let mut attacks: Vec<Attack> = Vec::new();

        for i in 0..self.actors.len() {
            if !self.actors[i].alive || !self.actors[i].connected || self.actors[i].staged {
                continue;
            }

            if self.actors[i].is_bot {
                let id = self.actors[i].id.clone();
                let (px, py, pz, pyaw, ppitch, pcrouch, shield_until) = {
                    let a = &self.actors[i];
                    (a.body.x, a.body.y, a.body.z, a.yaw, a.pitch, a.body.crouch, a.shield_until)
                };
                let intent = {
                    let a = &mut self.actors[i];
                    a.brain.as_mut().unwrap().think_and_control(
                        &id,
                        px,
                        py,
                        pz,
                        pyaw,
                        ppitch,
                        pcrouch,
                        &self.world,
                        &self.spawns,
                        &cand_refs,
                        self.clock,
                        dt,
                        self.config.bot_difficulty,
                        &mut self.rng,
                    )
                };
                let a = &mut self.actors[i];
                a.yaw = intent.yaw;
                a.pitch = intent.pitch.clamp(-PITCH_LIMIT, PITCH_LIMIT);
                a.aim = intent.aim;
                a.ads_blend += ((if a.aim { 1.0 } else { 0.0 }) - a.ads_blend) * (1.0 - (-15.0 * dt).exp());
                let speed = 3.45_f32;
                let (sy, cy) = a.yaw.sin_cos();
                let blend = 1.0 - (-17.0 * dt).exp();
                let tvx = (intent.right * cy - intent.forward * sy) * speed;
                let tvz = (-intent.right * sy - intent.forward * cy) * speed;
                a.body.vx += (tvx - a.body.vx) * blend;
                a.body.vz += (tvz - a.body.vz) * blend;
                let old_x = a.body.x;
                let old_z = a.body.z;
                let landing = self.world.step_player(&mut a.body, dt, false);
                if landing > 2.2 {
                    self.step_events.push(MatchEvent::Footstep {
                        actor: a.id.clone(),
                        pos: [a.body.x, a.body.y, a.body.z],
                        landing: true,
                    });
                } else if a.body.grounded {
                    a.step_dist += (a.body.x - old_x).hypot(a.body.z - old_z);
                    if a.step_dist >= 1.95 {
                        a.step_dist = 0.0;
                        self.step_events.push(MatchEvent::Footstep {
                            actor: a.id.clone(),
                            pos: [a.body.x, a.body.y, a.body.z],
                            landing: false,
                        });
                    }
                }
                let focus_cand = a
                    .brain
                    .as_ref()
                    .and_then(|b| b.focus_id.as_deref())
                    .and_then(|fid| cand_refs.iter().find(|c| c.id == fid).copied());
                if let Some(target) = focus_cand {
                    let (ax, ay, az, ayaw) = (a.body.x, a.body.y, a.body.z, a.yaw);
                    if let Some((origin, dir)) = a.brain.as_mut().unwrap().try_fire(
                        ax,
                        ay,
                        az,
                        ayaw,
                        shield_until - self.clock,
                        &self.world,
                        target,
                        self.clock,
                        self.config.bot_difficulty,
                        &mut self.rng,
                    ) {
                        let bot_shot_range = if (self.world.bounds.max_x - self.world.bounds.min_x) >= 100.0
                            || (self.world.bounds.max_z - self.world.bounds.min_z) >= 100.0
                        {
                            58.0
                        } else {
                            SHOT_RANGE
                        };
                        attacks.push(Attack {
                            shooter_idx: i,
                            weapon: WeaponKind::Rifle,
                            origin,
                            dir,
                            max_dist: bot_shot_range,
                            heavy: false,
                            is_bot: true,
                        });
                    }
                }
            } else {
                // Human actor step
                let a = &mut self.actors[i];
                let input = if let Some(next) = a.inputs.pop_front() {
                    a.ack = next.seq;
                    next
                } else {
                    let mut held = a.prev_input.clone();
                    held.fire_tap = false;
                    held.aim_tap = false;
                    held
                };
                let prev = a.prev_input.clone();

                let jump_edge = input.jump && !prev.jump;
                let reload_edge = input.reload && !prev.reload;
                let heavy_edge = input.heavy && !prev.heavy;
                let fire_edge = match input.weapon {
                    WeaponKind::Sniper | WeaponKind::Pistol => input.fire_tap || (input.fire && !prev.fire),
                    _ => input.fire && !prev.fire,
                };
                let aim_tap = input.aim_tap || (input.aim && !prev.aim);

                let old_yaw = a.yaw;
                a.yaw = yaw_angle(input.yaw);
                a.pitch = input.pitch.clamp(-PITCH_LIMIT, PITCH_LIMIT);

                // Equip timer & weapon switch
                a.equip_for = (a.equip_for - dt).max(0.0);
                if a.weapon != input.weapon {
                    a.weapon = input.weapon;
                    if a.weapon == WeaponKind::Rifle || a.weapon == WeaponKind::Sniper {
                        a.primary = a.weapon;
                    }
                    a.equip_for = a.weapon.spec().draw;
                    a.reload_for = 0.0;
                    a.slash = None;
                    a.burst = 0;
                    a.rezoom = false;
                }

                // Reload timer
                let spec = a.weapon.spec();
                if a.reload_for > 0.0 {
                    a.reload_for = (a.reload_for - dt).max(0.0);
                    if a.reload_for == 0.0 {
                        let mag = a.loadout.get_mut(a.weapon);
                        let amount = (spec.capacity - mag.ammo).min(mag.reserve);
                        mag.ammo += amount;
                        mag.reserve -= amount;
                    }
                }
                if reload_edge && a.equip_for == 0.0 && a.reload_for == 0.0 {
                    let mag = a.loadout.get(a.weapon);
                    if mag.ammo < spec.capacity && mag.reserve > 0 {
                        a.reload_for = spec.reload;
                        a.burst = 0;
                    }
                }

                // Weapon cooldowns
                for w in WeaponKind::ALL {
                    let m = a.loadout.get_mut(w);
                    m.cooldown = if m.cooldown - dt > -dt { m.cooldown - dt } else { -1.0 };
                }

                // Sniper scope vs Rifle/Pistol ADS
                if a.weapon == WeaponKind::Sniper {
                    let blocked = a.equip_for > 0.0 || a.reload_for > 0.0;
                    let cd = a.loadout.get(WeaponKind::Sniper).cooldown;
                    if blocked || cd > 0.0 {
                        a.aim = false;
                        if blocked {
                            a.rezoom = false;
                        }
                    } else if aim_tap {
                        a.aim = !a.aim;
                        a.rezoom = false;
                    } else if a.rezoom && input.auto_rezoom {
                        a.aim = true;
                        a.rezoom = false;
                    }
                } else {
                    a.aim = input.aim
                        && matches!(a.weapon, WeaponKind::Rifle | WeaponKind::Pistol)
                        && a.equip_for == 0.0
                        && a.reload_for == 0.0;
                }
                a.ads_blend += ((if a.aim { 1.0 } else { 0.0 }) - a.ads_blend) * (1.0 - (-15.0 * dt).exp());
                if a.ads_blend < 1e-5 {
                    a.ads_blend = 0.0;
                }

                // Movement
                let mut ahead = (input.forward as i32 - input.back as i32) as f32;
                let mut across = (input.right as i32 - input.left as i32) as f32;
                let mag_in = ahead.hypot(across);
                if mag_in > 1.0 {
                    ahead /= mag_in;
                    across /= mag_in;
                }
                let low = input.crouch || a.body.crouch > 0.0;
                let was_sprinting = a.sprint;
                a.sprint = input.sprint
                    && ahead > 0.0
                    && !low
                    && !a.aim
                    && a.reload_for == 0.0
                    && !input.fire
                    && !input.heavy
                    && !fire_edge
                    && !heavy_edge;
                let mut speed = if low {
                    if a.aim { 1.76 } else { 2.32 }
                } else if a.sprint {
                    7.05
                } else if a.aim {
                    3.0
                } else {
                    5.35
                };
                if a.weapon == WeaponKind::Knife {
                    speed *= 1.12;
                }
                let (sy, cy) = a.yaw.sin_cos();
                let resp = if mag_in > 0.0 {
                    if a.body.grounded {
                        if input.crouch { 22.0 } else { 17.0 }
                    } else {
                        4.4
                    }
                } else {
                    22.0
                };
                let blend = 1.0 - (-resp * dt).exp();
                let yaw_delta = yaw_angle(a.yaw - old_yaw);
                if was_sprinting && a.sprint && a.body.grounded && !jump_edge && across == 0.0 && yaw_delta.abs() > std::f32::consts::PI * dt {
                    let back = a.body.vx * sy + a.body.vz * cy;
                    if back > 0.0 && back + (-speed - back) * blend > 0.0 {
                        let side = (a.body.vx * cy - a.body.vz * sy) * (1.0 - back / speed).max(0.0);
                        a.body.vx = side * cy;
                        a.body.vz = -side * sy;
                    }
                }
                a.body.vx += ((across * cy - ahead * sy) * speed - a.body.vx) * blend;
                a.body.vz += ((-across * sy - ahead * cy) * speed - a.body.vz) * blend;
                if jump_edge && a.body.grounded {
                    a.body.vy = JUMP_SPEED;
                    a.body.grounded = false;
                }
                let old_x = a.body.x;
                let old_z = a.body.z;
                let landing = self.world.step_player(&mut a.body, dt, input.crouch);
                if landing > 2.2 {
                    self.step_events.push(MatchEvent::Footstep {
                        actor: a.id.clone(),
                        pos: [a.body.x, a.body.y, a.body.z],
                        landing: true,
                    });
                } else if a.body.grounded && !low {
                    a.step_dist += (a.body.x - old_x).hypot(a.body.z - old_z);
                    let stride = if a.sprint { 2.35 } else { 1.85 };
                    if a.step_dist >= stride {
                        a.step_dist = 0.0;
                        self.step_events.push(MatchEvent::Footstep {
                            actor: a.id.clone(),
                            pos: [a.body.x, a.body.y, a.body.z],
                            landing: false,
                        });
                    }
                }

                // Knife delayed contact
                if let Some(mut sl) = a.slash.take() {
                    sl.remaining -= dt;
                    if sl.remaining <= 0.0 {
                        let eye = Vec3::new(a.body.x, a.body.y + eye_height(a.body.crouch), a.body.z);
                        attacks.push(Attack {
                            shooter_idx: i,
                            weapon: WeaponKind::Knife,
                            origin: eye,
                            dir: shot_direction(a.yaw, a.pitch, 0.0, -0.12),
                            max_dist: KNIFE_REACH,
                            heavy: sl.heavy,
                            is_bot: false,
                        });
                    } else {
                        a.slash = Some(sl);
                    }
                }

                // Firing / Slashing
                let wants_heavy = a.weapon == WeaponKind::Knife && heavy_edge;
                let wants_fire = fire_edge || (a.weapon == WeaponKind::Rifle && input.fire) || wants_heavy;
                if !input.fire && !fire_edge && a.loadout.get(a.weapon).cooldown <= 0.0 {
                    a.burst = 0;
                }
                if wants_fire && a.equip_for == 0.0 && a.reload_for == 0.0 && !a.sprint && a.loadout.get(a.weapon).cooldown <= 0.0 {
                    if a.weapon == WeaponKind::Knife {
                        let heavy = wants_heavy && !fire_edge;
                        a.loadout.get_mut(WeaponKind::Knife).cooldown =
                            if heavy { spec.heavy_cadence } else { spec.cadence };
                        a.slash = Some(PendingSlash {
                            remaining: if heavy { KNIFE_HEAVY_CONTACT } else { KNIFE_CONTACT },
                            heavy,
                        });
                        a.shield_until = a.shield_until.min(self.clock);
                    } else if a.loadout.get(a.weapon).ammo <= 0 {
                        if a.loadout.get(a.weapon).reserve > 0 {
                            a.reload_for = spec.reload;
                            a.burst = 0;
                        }
                    } else {
                        a.shield_until = a.shield_until.min(self.clock);
                        let mag = a.loadout.get_mut(a.weapon);
                        mag.ammo -= 1;
                        mag.cooldown = spec.cadence;
                        a.burst = (a.burst + 1).min(18);
                        let precision = a.weapon == WeaponKind::Sniper;
                        let scoped = precision && a.aim && a.ads_blend > SCOPE_VISIBLE_AT;
                        if precision && a.aim {
                            a.aim = false;
                            a.rezoom = input.auto_rezoom;
                        }
                        let moving = a.body.vx.hypot(a.body.vz);
                        let bloom = shot_bloom(precision, scoped, a.aim, moving, a.burst, a.body.grounded);
                        let mut srng = FastRng::for_shot(&a.id, input.seq, a.shot_index);
                        a.shot_index = a.shot_index.wrapping_add(1);
                        let sx = (srng.next_f32() + srng.next_f32() - 1.0) * bloom;
                        let sy = (srng.next_f32() + srng.next_f32() - 1.0) * bloom;
                        let eye = Vec3::new(a.body.x, a.body.y + eye_height(a.body.crouch), a.body.z);
                        attacks.push(Attack {
                            shooter_idx: i,
                            weapon: a.weapon,
                            origin: eye,
                            dir: shot_direction(a.yaw, a.pitch, sx, sy),
                            max_dist: 120.0,
                            heavy: false,
                            is_bot: false,
                        });
                    }
                }

                a.prev_input = input;
            }
        }

        // 4. Resolve hitscan & melee attacks against walls + scalar hitboxes
        for atk in attacks {
            if !self.actors[atk.shooter_idx].alive {
                continue;
            }
            let shooter_id = self.actors[atk.shooter_idx].id.clone();
            let shooter_name = self.actors[atk.shooter_idx].name.clone();

            let wall_hit = self.world.raycast(atk.origin, atk.dir, atk.max_dist);
            let max_d = wall_hit.map_or(atk.max_dist, |h| h.distance);

            let poses: Vec<(String, f32, f32, f32, f32, bool, bool, bool)> = self
                .actors
                .iter()
                .map(|a| (a.id.clone(), a.body.x, a.body.y, a.body.z, a.body.crouch, a.alive, a.connected, a.staged))
                .collect();
            let pose_refs: Vec<HitboxPose<'_>> = poses
                .iter()
                .map(|p| HitboxPose {
                    id: &p.0,
                    x: p.1,
                    y: p.2,
                    z: p.3,
                    crouch: p.4,
                    alive: p.5,
                    connected: p.6,
                    staged: p.7,
                })
                .collect();

            let actor_hit = trace_hitboxes(&pose_refs, &shooter_id, atk.origin, atk.dir, max_d);
            if let Some(hit) = actor_hit {
                let end = atk.origin + atk.dir * hit.distance;
                let mut killed: Option<(String, String, u32)> = None;
                if let Some(v_idx) = self.actors.iter().position(|a| a.id == hit.victim_id && a.alive) {
                    if self.clock >= self.actors[v_idx].shield_until {
                        let dmg = if atk.is_bot {
                            BotBrain::damage(hit.head, self.config.bot_difficulty, &mut self.rng)
                        } else if atk.weapon == WeaponKind::Knife {
                            if atk.heavy { 100.0 } else { 55.0 }
                        } else {
                            atk.weapon.gun_damage(hit.head, hit.distance)
                        };
                        self.actors[v_idx].hp -= dmg;
                        if self.actors[v_idx].hp <= 0.0 {
                            self.actors[v_idx].hp = 0.0;
                            self.actors[v_idx].alive = false;
                            self.actors[v_idx].deaths += 1;
                            self.actors[v_idx].streak = 0;
                            self.actors[v_idx].respawn_for = RESPAWN_SECONDS;
                            let v_id = self.actors[v_idx].id.clone();
                            let v_name = self.actors[v_idx].name.clone();
                            self.actors[atk.shooter_idx].kills += 1;
                            self.actors[atk.shooter_idx].streak += 1;
                            let streak = self.actors[atk.shooter_idx].streak;
                            if self.actors[atk.shooter_idx].kills >= self.config.win_score {
                                self.over = true;
                            }
                            killed = Some((v_id, v_name, streak));
                        }
                    }
                }
                self.step_events.push(MatchEvent::Shot {
                    shooter: shooter_id.clone(),
                    weapon: atk.weapon,
                    origin: atk.origin.to_array(),
                    end: end.to_array(),
                    hit_actor: Some(hit.victim_id),
                    head: hit.head,
                    wall_normal: None,
                    heavy: atk.heavy,
                });
                if let Some((victim, victim_name, streak)) = killed {
                    self.step_events.push(MatchEvent::Kill {
                        killer: shooter_id,
                        killer_name: shooter_name,
                        victim,
                        victim_name,
                        weapon: atk.weapon,
                        head: hit.head,
                        streak,
                    });
                }
            } else {
                let end = atk.origin + atk.dir * max_d;
                self.step_events.push(MatchEvent::Shot {
                    shooter: shooter_id,
                    weapon: atk.weapon,
                    origin: atk.origin.to_array(),
                    end: end.to_array(),
                    hit_actor: None,
                    head: false,
                    wall_normal: wall_hit.map(|h| h.normal.to_array()),
                    heavy: atk.heavy,
                });
            }
        }
    }

    /// Check if local player crosshair is currently aiming directly at an enemy (not occluded by walls).
    pub fn crosshair_on_enemy(&self, self_id: &str) -> bool {
        let Some(me) = self.actors.iter().find(|a| a.id == self_id && a.alive) else {
            return false;
        };
        let eye = Vec3::new(me.body.x, me.body.y + eye_height(me.body.crouch), me.body.z);
        let dir = shot_direction(me.yaw, me.pitch, 0.0, 0.0);
        let max_d = self.world.raycast(eye, dir, 120.0).map_or(120.0, |h| h.distance);
        let poses: Vec<HitboxPose<'_>> = self
            .actors
            .iter()
            .map(|a| HitboxPose {
                id: &a.id,
                x: a.body.x,
                y: a.body.y,
                z: a.body.z,
                crouch: a.body.crouch,
                alive: a.alive,
                connected: a.connected,
                staged: a.staged,
            })
            .collect();
        trace_hitboxes(&poses, self_id, eye, dir, max_d).is_some()
    }

    pub fn snapshot(&self) -> Vec<ActorSnapshot> {
        self.actors
            .iter()
            .map(|a| {
                let mag = a.loadout.get(a.weapon);
                ActorSnapshot {
                    id: a.id.clone(),
                    name: a.name.clone(),
                    is_bot: a.is_bot,
                    appearance: a.appearance,
                    x: a.body.x,
                    y: a.body.y,
                    z: a.body.z,
                    vx: a.body.vx,
                    vz: a.body.vz,
                    yaw: a.yaw,
                    pitch: a.pitch,
                    crouch: a.body.crouch,
                    hp: a.hp,
                    alive: a.alive,
                    staged: a.staged,
                    shield: (a.shield_until - self.clock).max(0.0),
                    weapon: a.weapon,
                    ammo: mag.ammo,
                    reserve: mag.reserve,
                    reload_for: a.reload_for,
                    equip_for: a.equip_for,
                    aim: a.aim,
                    ads_blend: a.ads_blend,
                    sprint: a.sprint,
                    grounded: a.body.grounded,
                    kills: a.kills,
                    deaths: a.deaths,
                    ack: a.ack,
                }
            })
            .collect()
    }
}
