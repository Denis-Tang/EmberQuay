//! Tactical 3-difficulty Bot AI matching `src/bot-gunner.js` and `server/lan-bots.mjs`.

use crate::collision::{eye_height, CollisionWorld};
use crate::weapons::{angle_diff, FastRng};
use eq_assets::SpawnPoint;
use glam::Vec3;
use serde::{Deserialize, Serialize};
use std::f32::consts::TAU;

pub const VIEW_RANGE: f32 = 37.0;
pub const SHOT_RANGE: f32 = 44.0;
pub const BOT_SPAWN_SHIELD: f32 = 0.88;
pub const BOT_NAMES: [&str; 10] = [
    "Kestrel", "Anchor", "Thrush", "Finch", "Pebble", "Skiff", "Gull", "Harrier", "Falcon", "Tern",
];
pub const BOT_NAMES_ZH: [&str; 10] = [
    "岬鸦", "铁锚", "渡鸫", "砂雀", "白砾", "烟舟", "盐雁", "山鹞", "潮隼", "礁鸥",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BotDifficulty {
    Easy,
    #[default]
    Standard,
    Hard,
}

impl BotDifficulty {
    pub fn profile(self) -> BotProfile {
        match self {
            BotDifficulty::Easy => BotProfile {
                combat_speed_base: 2.55,
                combat_speed_span: 0.60,
                style_acc_base: 0.76,
                style_acc_span: 0.14,
                first_shot_base: 1.05,
                first_shot_span: 0.55,
                reaction_base: 0.62,
                reaction_span: 0.48,
                initial_think_base: 0.12,
                initial_think_span: 0.34,
                think_base: 0.26,
                think_span: 0.20,
                acc_min: 0.16,
                acc_max: 0.56,
                acc_base: 0.54,
                acc_drop: 0.013,
                head_chance: 0.02,
                precise_base: 0.135,
                precise_slope: 0.0035,
                miss_base: 0.44,
                miss_span: 0.84,
                miss_slope: 0.017,
                head_damage: 24.0,
                body_damage: 12.0,
                damage_spread: 5.0,
                burst_min: 2,
                burst_span: 2,
                shot_interval_base: 0.25,
                shot_interval_span: 0.12,
                burst_pause_base: 0.86,
                burst_pause_span: 0.78,
            },
            BotDifficulty::Standard => BotProfile {
                combat_speed_base: 3.05,
                combat_speed_span: 0.75,
                style_acc_base: 0.91,
                style_acc_span: 0.15,
                first_shot_base: 0.68,
                first_shot_span: 0.43,
                reaction_base: 0.28,
                reaction_span: 0.32,
                initial_think_base: 0.06,
                initial_think_span: 0.28,
                think_base: 0.16,
                think_span: 0.15,
                acc_min: 0.25,
                acc_max: 0.83,
                acc_base: 0.79,
                acc_drop: 0.014,
                head_chance: 0.09,
                precise_base: 0.090,
                precise_slope: 0.002,
                miss_base: 0.36,
                miss_span: 0.72,
                miss_slope: 0.014,
                head_damage: 41.0,
                body_damage: 19.0,
                damage_spread: 7.0,
                burst_min: 2,
                burst_span: 3,
                shot_interval_base: 0.16,
                shot_interval_span: 0.09,
                burst_pause_base: 0.46,
                burst_pause_span: 0.63,
            },
            BotDifficulty::Hard => BotProfile {
                combat_speed_base: 3.35,
                combat_speed_span: 0.80,
                style_acc_base: 0.98,
                style_acc_span: 0.16,
                first_shot_base: 0.42,
                first_shot_span: 0.28,
                reaction_base: 0.16,
                reaction_span: 0.17,
                initial_think_base: 0.04,
                initial_think_span: 0.18,
                think_base: 0.11,
                think_span: 0.10,
                acc_min: 0.36,
                acc_max: 0.92,
                acc_base: 0.88,
                acc_drop: 0.011,
                head_chance: 0.17,
                precise_base: 0.070,
                precise_slope: 0.0016,
                miss_base: 0.28,
                miss_span: 0.56,
                miss_slope: 0.011,
                head_damage: 49.0,
                body_damage: 23.0,
                damage_spread: 7.0,
                burst_min: 3,
                burst_span: 3,
                shot_interval_base: 0.12,
                shot_interval_span: 0.06,
                burst_pause_base: 0.28,
                burst_pause_span: 0.36,
            },
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct BotProfile {
    pub combat_speed_base: f32,
    pub combat_speed_span: f32,
    pub style_acc_base: f32,
    pub style_acc_span: f32,
    pub first_shot_base: f32,
    pub first_shot_span: f32,
    pub reaction_base: f32,
    pub reaction_span: f32,
    pub initial_think_base: f32,
    pub initial_think_span: f32,
    pub think_base: f32,
    pub think_span: f32,
    pub acc_min: f32,
    pub acc_max: f32,
    pub acc_base: f32,
    pub acc_drop: f32,
    pub head_chance: f32,
    pub precise_base: f32,
    pub precise_slope: f32,
    pub miss_base: f32,
    pub miss_span: f32,
    pub miss_slope: f32,
    pub head_damage: f32,
    pub body_damage: f32,
    pub damage_spread: f32,
    pub burst_min: i32,
    pub burst_span: i32,
    pub shot_interval_base: f32,
    pub shot_interval_span: f32,
    pub burst_pause_base: f32,
    pub burst_pause_span: f32,
}

#[derive(Clone, Debug)]
pub struct BotBrain {
    pub style_accuracy: f32,
    pub next_think: f32,
    pub last_think: f32,
    pub last_x: f32,
    pub last_z: f32,
    pub focus_id: Option<String>,
    pub goal: Option<(f32, f32)>,
    pub memory: Option<(f32, f32, f32)>,
    pub stuck_for: f32,
    pub side: f32,
    pub next_strafe: f32,
    pub mx: f32,
    pub mz: f32,
    pub shot_in: f32,
    pub burst: i32,
    pub aim: f32,
    pub aim_head: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct BotCandidate<'a> {
    pub id: &'a str,
    pub is_human: bool,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub crouch: f32,
    pub alive: bool,
    pub connected: bool,
    pub staged: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct BotIntent {
    pub yaw: f32,
    pub pitch: f32,
    pub forward: f32,
    pub right: f32,
    pub aim: bool,
}

impl BotBrain {
    pub fn new(x: f32, z: f32, now: f32, diff: BotDifficulty, rng: &mut FastRng) -> Self {
        let p = diff.profile();
        Self {
            style_accuracy: p.style_acc_base + rng.next_f32() * p.style_acc_span,
            next_think: now + p.initial_think_base + rng.next_f32() * p.initial_think_span,
            last_think: now,
            last_x: x,
            last_z: z,
            focus_id: None,
            goal: None,
            memory: None,
            stuck_for: 0.0,
            side: if rng.next_f32() < 0.5 { -1.0 } else { 1.0 },
            next_strafe: now + 1.0 + rng.next_f32(),
            mx: 0.0,
            mz: 0.0,
            shot_in: p.first_shot_base + rng.next_f32() * p.first_shot_span,
            burst: 0,
            aim: 0.0,
            aim_head: false,
        }
    }

    pub fn reset_spawn(&mut self, x: f32, z: f32, now: f32, diff: BotDifficulty, rng: &mut FastRng) {
        let p = diff.profile();
        self.next_think = now + p.initial_think_base + rng.next_f32() * p.initial_think_span;
        self.last_think = now;
        self.last_x = x;
        self.last_z = z;
        self.focus_id = None;
        self.goal = None;
        self.memory = None;
        self.stuck_for = 0.0;
        self.mx = 0.0;
        self.mz = 0.0;
        self.shot_in = p.first_shot_base + rng.next_f32() * p.first_shot_span;
        self.burst = 0;
        self.aim = 0.0;
        self.aim_head = false;
    }

    fn is_open_world(world: &CollisionWorld) -> bool {
        let span_x = world.bounds.max_x - world.bounds.min_x;
        let span_z = world.bounds.max_z - world.bounds.min_z;
        span_x >= 100.0 || span_z >= 100.0
    }

    fn effective_view_range(world: &CollisionWorld) -> f32 {
        if Self::is_open_world(world) {
            52.0
        } else {
            VIEW_RANGE
        }
    }

    fn patrol_goal(
        x: f32,
        z: f32,
        spawns: &[SpawnPoint],
        open_world: bool,
        rng: &mut FastRng,
    ) -> (f32, f32) {
        let mut best: Option<(f32, f32)> = None;
        let mut best_score = f32::NEG_INFINITY;
        let tries = spawns.len().min(if open_world { 10 } else { 6 });
        let target_dist = if open_world { 26.0 } else { 15.0 };
        let jitter = if open_world { 10.0 } else { 6.0 };
        for _ in 0..tries {
            let idx = (rng.next_f32() * spawns.len() as f32) as usize % spawns.len();
            let s = spawns[idx];
            let d2 = (x - s.x).powi(2) + (z - s.z).powi(2);
            if d2 < 4.0 {
                continue;
            }
            let val = -(d2.sqrt() - target_dist).abs() + rng.next_f32() * jitter;
            if val > best_score {
                best_score = val;
                best = Some((s.x, s.z));
            }
        }
        best.unwrap_or_else(|| {
            let a = rng.next_f32() * TAU;
            (x + a.cos() * 9.0, z + a.sin() * 9.0)
        })
    }

    fn steer(&mut self, world: &CollisionWorld, px: f32, py: f32, pz: f32, crouch: f32, tx: f32, tz: f32) {
        let len = tx.hypot(tz);
        if len < 0.04 {
            self.mx = 0.0;
            self.mz = 0.0;
            return;
        }
        let open_world = Self::is_open_world(world);
        let fits_step = |x: f32, z: f32| -> bool {
            world.player_fits(x, py, z, crouch)
                || (open_world && world.player_fits(x, py + CollisionWorld::STEP_UP_HEIGHT, z, crouch))
        };
        let angle = tz.atan2(tx);
        let speed = len.min(1.0);
        let mut score = f32::NEG_INFINITY;
        let mut mx = 0.0_f32;
        let mut mz = 0.0_f32;
        for i in 0..8 {
            let step_idx = ((i + 1) / 2) as f32;
            let dir_sign = if i % 2 != 0 { self.side } else { -self.side };
            let a = angle + step_idx * dir_sign * std::f32::consts::FRAC_PI_4;
            let dx = a.cos();
            let dz = a.sin();
            if !fits_step(px + dx * 0.42, pz + dz * 0.42) {
                continue;
            }
            let far = fits_step(px + dx * 1.35, pz + dz * 1.35);
            if i == 0 && far {
                mx = dx;
                mz = dz;
                break;
            }
            let val = (if far { 0.9 } else { 0.0 })
                + (dx * tx + dz * tz) / len
                + 0.24 * (dx * self.mx + dz * self.mz);
            if val > score {
                score = val;
                mx = dx;
                mz = dz;
            }
        }
        self.mx = mx * speed;
        self.mz = mz * speed;
    }

    #[allow(clippy::too_many_arguments)]
    pub fn think_and_control(
        &mut self,
        self_id: &str,
        px: f32,
        py: f32,
        pz: f32,
        pyaw: f32,
        ppitch: f32,
        pcrouch: f32,
        world: &CollisionWorld,
        spawns: &[SpawnPoint],
        candidates: &[BotCandidate<'_>],
        now: f32,
        dt: f32,
        diff: BotDifficulty,
        rng: &mut FastRng,
    ) -> BotIntent {
        self.shot_in -= dt;
        let p = diff.profile();
        let focus_lost = self.focus_id.as_deref().is_some_and(|fid| {
            !candidates
                .iter()
                .any(|c| c.id == fid && c.alive && c.connected && !c.staged)
        });
        if now >= self.next_think || focus_lost {
            let open_world = Self::is_open_world(world);
            let view_range = Self::effective_view_range(world);
            let mut best_target: Option<BotCandidate<'_>> = None;
            let mut best_score = f32::INFINITY;
            let mut aim_head = false;
            let eye = Vec3::new(px, py + 1.55, pz);
            for &other in candidates {
                if other.id == self_id || !other.alive || !other.connected || other.staged {
                    continue;
                }
                let d2 = (px - other.x).powi(2) + (pz - other.z).powi(2);
                let is_focus = self.focus_id.as_deref() == Some(other.id);
                if d2 > view_range * view_range {
                    continue;
                }
                if d2 > 64.0
                    && !is_focus
                    && angle_diff(pyaw, (px - other.x).atan2(pz - other.z)).abs() > 1.63
                {
                    continue;
                }
                let score =
                    d2 * (if is_focus { 0.73 } else { 1.0 }) - if other.is_human { 5.0 } else { 0.0 };
                if score >= best_score {
                    continue;
                }
                let chest_y = other.y + (1.31 - other.crouch * 0.55);
                let head_y = other.y + (eye_height(other.crouch) - 0.006);
                let blocked_body = !world.can_see(eye, Vec3::new(other.x, chest_y, other.z));
                if blocked_body && !world.can_see(eye, Vec3::new(other.x, head_y, other.z)) {
                    continue;
                }
                best_target = Some(other);
                best_score = score;
                aim_head = blocked_body;
            }
            if let Some(t) = best_target {
                if self.focus_id.as_deref() != Some(t.id) {
                    self.shot_in = self
                        .shot_in
                        .max(p.reaction_base + rng.next_f32() * p.reaction_span);
                    self.burst = 0;
                }
                self.focus_id = Some(t.id.to_string());
                self.aim_head = aim_head;
            } else {
                self.focus_id = None;
                self.aim_head = false;
            }
            if now >= self.next_strafe {
                self.side = -self.side;
                self.next_strafe = now + 0.8 + rng.next_f32();
            }
            let moved = (px - self.last_x).powi(2) + (pz - self.last_z).powi(2);
            self.stuck_for = if moved < 0.18 * 0.18 {
                self.stuck_for + (now - self.last_think).max(0.0)
            } else {
                0.0
            };
            self.last_x = px;
            self.last_z = pz;
            self.last_think = now;

            if let Some(t) = best_target {
                self.memory = Some((t.x, t.z, now + 1.6));
                self.goal = None;
                let dx = t.x - px;
                let dz = t.z - pz;
                let d = dx.hypot(dz).max(1.0);
                let advance = ((d - 8.0) * 0.19).clamp(-0.65, 0.95);
                let strafe = if self.stuck_for > 0.45 { 0.86 } else { 0.56 } * self.side;
                self.steer(
                    world,
                    px,
                    py,
                    pz,
                    pcrouch,
                    (dx * advance - dz * strafe) / d,
                    (dz * advance + dx * strafe) / d,
                );
            } else {
                if let Some((mx, mz, until)) = self.memory {
                    if now >= until || (px - mx).powi(2) + (pz - mz).powi(2) < 1.0 || self.stuck_for > 0.65 {
                        self.memory = None;
                    }
                }
                let need_goal = match self.goal {
                    None => true,
                    Some((gx, gz)) => (px - gx).powi(2) + (pz - gz).powi(2) < 1.0 || self.stuck_for > 0.65,
                };
                if need_goal {
                    self.goal = Some(Self::patrol_goal(px, pz, spawns, open_world, rng));
                    self.stuck_for = 0.0;
                }
                let (gx, gz) = self
                    .memory
                    .map(|(x, z, _)| (x, z))
                    .or(self.goal)
                    .unwrap_or((px, pz));
                self.steer(world, px, py, pz, pcrouch, gx - px, gz - pz);
            }
            self.next_think = now + p.think_base + rng.next_f32() * p.think_span;
        }

        let target = self
            .focus_id
            .as_deref()
            .and_then(|fid| candidates.iter().find(|c| c.id == fid && c.alive && c.connected && !c.staged));

        let mut want_yaw = pyaw;
        let mut want_pitch = 0.0_f32;
        if let Some(t) = target {
            let dx = t.x - px;
            let dz = t.z - pz;
            let d = dx.hypot(dz).max(0.01);
            want_yaw = (-dx).atan2(-dz);
            let ty = if self.aim_head {
                t.y + eye_height(t.crouch) - 0.006
            } else {
                t.y + (1.31 - t.crouch * 0.55)
            };
            want_pitch = (ty - (py + eye_height(pcrouch))).atan2(d);
        } else if self.mx.abs() > 1e-4 || self.mz.abs() > 1e-4 {
            want_yaw = (-self.mx).atan2(-self.mz);
        }

        let turn_rate = if target.is_some() { 14.0 } else { 10.0 };
        let yaw = crate::weapons::yaw_angle(pyaw + angle_diff(pyaw, want_yaw) * (1.0 - (-dt * turn_rate).exp()));
        let pitch = ppitch + (want_pitch - ppitch) * (1.0 - (-15.0 * dt).exp());
        self.aim += ((if target.is_some() { 1.0 } else { 0.0 }) - self.aim) * (1.0 - (-dt * 12.0).exp());
        let (sy, cy) = yaw.sin_cos();
        BotIntent {
            yaw,
            pitch,
            forward: -self.mx * sy - self.mz * cy,
            right: self.mx * cy - self.mz * sy,
            aim: target.is_some(),
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn try_fire(
        &mut self,
        px: f32,
        py: f32,
        pz: f32,
        pyaw: f32,
        shield_left: f32,
        world: &CollisionWorld,
        target: BotCandidate<'_>,
        now: f32,
        diff: BotDifficulty,
        rng: &mut FastRng,
    ) -> Option<(Vec3, Vec3)> {
        if self.shot_in > 0.0 || shield_left > 0.0 || self.aim < 0.65 {
            return None;
        }
        let dx = target.x - px;
        let dz = target.z - pz;
        let horiz = dx.hypot(dz);
        let view_range = Self::effective_view_range(world);
        if horiz > view_range || angle_diff(pyaw, (-dx).atan2(-dz)).abs() > 0.195 {
            return None;
        }
        let chest_y = target.y + (1.31 - target.crouch * 0.55);
        let head_y = target.y + (eye_height(target.crouch) - 0.006);
        let ty = if self.aim_head { head_y } else { chest_y };
        if !world.can_see(Vec3::new(px, py + 1.53, pz), Vec3::new(target.x, ty, target.z)) {
            self.next_think = now;
            self.shot_in = 0.12;
            return None;
        }

        let p = diff.profile();
        let origin = Vec3::new(px, py + 1.42, pz);
        let lift = if self.aim_head { 0.0 } else { head_y - chest_y };
        let accuracy = ((p.acc_base - horiz * p.acc_drop) * self.style_accuracy).clamp(p.acc_min, p.acc_max);
        let precise = rng.next_f32() < accuracy;
        let tight = rng.next_f32() < p.head_chance;
        let err = if precise {
            rng.next_f32() * (p.precise_base + horiz * p.precise_slope)
        } else {
            p.miss_base + rng.next_f32() * (p.miss_span + horiz * p.miss_slope)
        };
        let scatter = rng.next_f32() * TAU;
        let planar = horiz.max(1.0);
        let lateral = scatter.cos() * err / planar;
        let vertical = scatter.sin() * err + if precise && tight { lift } else { 0.0 };

        let dir = Vec3::new(dx + dz * lateral, ty + vertical - origin.y, dz - dx * lateral)
            .normalize_or_zero();

        if self.burst <= 0 {
            self.burst = p.burst_min + (rng.next_f32() * p.burst_span as f32) as i32;
        }
        self.burst -= 1;
        self.shot_in = if self.burst > 0 {
            p.shot_interval_base + rng.next_f32() * p.shot_interval_span
        } else {
            p.burst_pause_base + rng.next_f32() * p.burst_pause_span
        };

        Some((origin, dir))
    }

    pub fn damage(head: bool, diff: BotDifficulty, rng: &mut FastRng) -> f32 {
        let p = diff.profile();
        let base = if head { p.head_damage } else { p.body_damage };
        base + (rng.next_f32() * p.damage_spread).floor()
    }
}
