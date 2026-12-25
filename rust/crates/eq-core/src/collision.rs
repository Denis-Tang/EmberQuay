//! Exact port of `src/player-collision.js` and `src/world-kit.js` (`collisionWorld`).
//! Vertical cylinder hull (`BODY_RADIUS = 0.31`) swept against authored AABB boxes.

use eq_assets::{CollisionBox, MapBounds};
use glam::Vec3;

pub const JUMP_SPEED: f32 = 5.51;
pub const BODY_RADIUS: f32 = 0.31;
pub const GRAVITY: f32 = 17.1;
pub const FOOT_LIFT: f32 = 0.45;
const EPS: f32 = 1e-6;
const MAX_STEP: f32 = 1.0 / 120.0;
const RADIUS_SQ: f32 = BODY_RADIUS * BODY_RADIUS;

#[inline]
pub fn body_height(crouch: f32) -> f32 {
    1.76 - crouch * 0.60
}

#[inline]
pub fn eye_height(crouch: f32) -> f32 {
    1.626 - crouch * 0.60
}

#[derive(Clone, Debug)]
pub struct CollisionWorld {
    pub bounds: MapBounds,
    pub blocks: Vec<CollisionBox>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct BodyState {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub vx: f32,
    pub vy: f32,
    pub vz: f32,
    pub crouch: f32,
    pub grounded: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct RayHit {
    pub distance: f32,
    pub normal: Vec3,
}

#[derive(Clone, Copy, Default)]
struct SweepHit {
    t: f32,
    nx: f32,
    ny: f32,
    nz: f32,
    plane_y: f32,
}

impl CollisionWorld {
    pub fn new(bounds: MapBounds, blocks: Vec<CollisionBox>) -> Self {
        Self { bounds, blocks }
    }

    #[inline]
    pub fn overlaps_footprint(x: f32, z: f32, b: &CollisionBox) -> bool {
        let dx = (b.min_x - x).max(x - b.max_x).max(0.0);
        let dz = (b.min_z - z).max(z - b.max_z).max(0.0);
        dx * dx + dz * dz < RADIUS_SQ - EPS
    }

    #[inline]
    fn overlaps_body(x: f32, y: f32, z: f32, height: f32, b: &CollisionBox) -> bool {
        y < b.top - EPS && y + height > b.bottom + EPS && Self::overlaps_footprint(x, z, b)
    }

    pub fn player_fits(&self, x: f32, y: f32, z: f32, crouch: f32) -> bool {
        if y < -EPS
            || x < self.bounds.min_x + BODY_RADIUS - EPS
            || x > self.bounds.max_x - BODY_RADIUS + EPS
            || z < self.bounds.min_z + BODY_RADIUS - EPS
            || z > self.bounds.max_z - BODY_RADIUS + EPS
        {
            return false;
        }
        let h = body_height(crouch);
        !self
            .blocks
            .iter()
            .any(|b| Self::overlaps_body(x, y, z, h, b))
    }

    pub fn has_support_at(&self, x: f32, y: f32, z: f32) -> bool {
        y <= 1e-3
            || self
                .blocks
                .iter()
                .any(|b| (y - b.top).abs() <= 1e-3 && Self::overlaps_footprint(x, z, b))
    }

    fn has_support(&self, s: &BodyState) -> bool {
        s.y <= EPS
            || self
                .blocks
                .iter()
                .any(|b| (s.y - b.top).abs() <= EPS && Self::overlaps_footprint(s.x, s.z, b))
    }

    fn enters_footprint(x: f32, z: f32, dx: f32, dz: f32, b: &CollisionBox) -> bool {
        let cx = x - x.clamp(b.min_x, b.max_x);
        let cz = z - z.clamp(b.min_z, b.max_z);
        let dist_sq = cx * cx + cz * cz;
        dist_sq < RADIUS_SQ - EPS || (dist_sq <= RADIUS_SQ + EPS && cx * dx + cz * dz < 0.0)
    }

    fn enters_height(y: f32, height: f32, dy: f32, b: &CollisionBox) -> bool {
        let above = y - b.top;
        let below = b.bottom - y - height;
        (above < -EPS || (above <= EPS && dy < 0.0)) && (below < -EPS || (below <= EPS && dy > 0.0))
    }

    fn sweep(&self, s: &BodyState, height: f32, dx: f32, dy: f32, dz: f32) -> SweepHit {
        let mut hit = SweepHit {
            t: 1.0 + EPS,
            ..Default::default()
        };
        let top = s.y + height;
        let r = BODY_RADIUS;
        let horiz = dx * dx + dz * dz;

        let report = |hit: &mut SweepHit, t: f32, nx: f32, ny: f32, nz: f32, plane_y: f32| {
            if t <= 1.0 && t < hit.t {
                hit.t = t;
                hit.nx = nx;
                hit.ny = ny;
                hit.nz = nz;
                hit.plane_y = plane_y;
            }
        };

        if dy < 0.0 {
            report(&mut hit, (-s.y / dy).max(0.0), 0.0, 1.0, 0.0, 0.0);
        }
        if dx > 0.0 {
            report(
                &mut hit,
                ((self.bounds.max_x - r - s.x) / dx).max(0.0),
                -1.0,
                0.0,
                0.0,
                0.0,
            );
        }
        if dx < 0.0 {
            report(
                &mut hit,
                ((self.bounds.min_x + r - s.x) / dx).max(0.0),
                1.0,
                0.0,
                0.0,
                0.0,
            );
        }
        if dz > 0.0 {
            report(
                &mut hit,
                ((self.bounds.max_z - r - s.z) / dz).max(0.0),
                0.0,
                0.0,
                -1.0,
                0.0,
            );
        }
        if dz < 0.0 {
            report(
                &mut hit,
                ((self.bounds.min_z + r - s.z) / dz).max(0.0),
                0.0,
                0.0,
                1.0,
                0.0,
            );
        }

        let min_x = s.x.min(s.x + dx) - r;
        let max_x = s.x.max(s.x + dx) + r;
        let min_z = s.z.min(s.z + dz) - r;
        let max_z = s.z.max(s.z + dz) + r;
        let min_y = s.y.min(s.y + dy);
        let max_y = top.max(top + dy);

        for b in &self.blocks {
            if min_x >= b.max_x
                || max_x <= b.min_x
                || min_z >= b.max_z
                || max_z <= b.min_z
                || min_y > b.top + EPS
                || max_y < b.bottom - EPS
            {
                continue;
            }
            if dy < 0.0 && s.y >= b.top - EPS {
                let t = ((b.top - s.y) / dy).max(0.0);
                if t <= 1.0
                    && t < hit.t
                    && Self::enters_footprint(s.x + dx * t, s.z + dz * t, dx, dz, b)
                {
                    report(&mut hit, t, 0.0, 1.0, 0.0, b.top);
                }
            } else if dy > 0.0 && top <= b.bottom + EPS {
                let t = ((b.bottom - top) / dy).max(0.0);
                if t <= 1.0
                    && t < hit.t
                    && Self::enters_footprint(s.x + dx * t, s.z + dz * t, dx, dz, b)
                {
                    report(&mut hit, t, 0.0, -1.0, 0.0, b.bottom - height);
                }
            }
            if horiz <= 0.0 {
                continue;
            }
            if dx != 0.0 {
                let sign = if dx > 0.0 { -1.0 } else { 1.0 };
                let edge = if dx > 0.0 { b.min_x } else { b.max_x };
                let gap = s.x - (edge + sign * r);
                let t = (-gap / dx).max(0.0);
                let tz = s.z + dz * t;
                let ty = s.y + dy * t;
                if gap * sign >= -EPS
                    && tz >= b.min_z
                    && tz <= b.max_z
                    && Self::enters_height(ty, height, dy, b)
                {
                    report(&mut hit, t, sign, 0.0, 0.0, 0.0);
                }
            }
            if dz != 0.0 {
                let sign = if dz > 0.0 { -1.0 } else { 1.0 };
                let edge = if dz > 0.0 { b.min_z } else { b.max_z };
                let gap = s.z - (edge + sign * r);
                let t = (-gap / dz).max(0.0);
                let tx = s.x + dx * t;
                let ty = s.y + dy * t;
                if gap * sign >= -EPS
                    && tx >= b.min_x
                    && tx <= b.max_x
                    && Self::enters_height(ty, height, dy, b)
                {
                    report(&mut hit, t, 0.0, 0.0, sign, 0.0);
                }
            }
            let tangent_tol = horiz.sqrt() * 1e-7;
            for corner in 0..4 {
                let sx = if corner & 1 != 0 { 1.0 } else { -1.0 };
                let sz = if corner & 2 != 0 { 1.0 } else { -1.0 };
                let ox = s.x - if sx < 0.0 { b.min_x } else { b.max_x };
                let oz = s.z - if sz < 0.0 { b.min_z } else { b.max_z };
                let approach = ox * dx + oz * dz;
                let gap_sq = ox * ox + oz * oz - RADIUS_SQ;
                let disc = approach * approach - horiz * gap_sq;
                if approach >= -tangent_tol || disc <= 0.0 || gap_sq < -EPS {
                    continue;
                }
                let t = if gap_sq <= 0.0 {
                    0.0
                } else {
                    gap_sq / (-approach + disc.sqrt())
                };
                if t > 1.0 || t >= hit.t {
                    continue;
                }
                let cx = ox + dx * t;
                let cz = oz + dz * t;
                let ty = s.y + dy * t;
                if sx * cx >= 0.0 && sz * cz >= 0.0 && Self::enters_height(ty, height, dy, b) {
                    let len = cx.hypot(cz).max(1e-6);
                    report(&mut hit, t, cx / len, 0.0, cz / len, 0.0);
                }
            }
        }
        hit
    }

    fn separate(&self, state: &mut BodyState) -> bool {
        let r = BODY_RADIUS;
        state.x = state
            .x
            .clamp(self.bounds.min_x + r, self.bounds.max_x - r);
        state.y = state.y.max(0.0);
        state.z = state
            .z
            .clamp(self.bounds.min_z + r, self.bounds.max_z - r);
        let h = body_height(state.crouch);
        let inside: Vec<usize> = self
            .blocks
            .iter()
            .enumerate()
            .filter(|(_, b)| Self::overlaps_body(state.x, state.y, state.z, h, b))
            .map(|(i, _)| i)
            .collect();
        if inside.is_empty() {
            return true;
        }
        if state.crouch < 1.0 && self.player_fits(state.x, state.y, state.z, 1.0) {
            let clearance = inside
                .iter()
                .map(|&i| self.blocks[i].bottom - state.y)
                .fold(f32::INFINITY, f32::min);
            state.crouch = ((body_height(0.0) - clearance) / 0.60).clamp(0.0, 1.0);
            return true;
        }
        let clear_world = CollisionWorld {
            bounds: self.bounds,
            blocks: self
                .blocks
                .iter()
                .enumerate()
                .filter(|(i, _)| !inside.contains(i))
                .map(|(_, b)| *b)
                .collect(),
        };
        let (x, y, z, crouch) = (state.x, state.y, state.z, state.crouch);
        let mut best = f32::INFINITY;
        let mut exit: Option<(f32, f32, f32)> = None;
        let mut xs = Vec::new();
        let mut zs = Vec::new();

        let mut offer = |tx: f32, ty: f32, tz: f32| {
            let (dx, dy, dz) = (tx - x, ty - y, tz - z);
            let dist = dx * dx + dy * dy + dz * dz;
            if dist >= best || !self.player_fits(tx, ty, tz, crouch) {
                return;
            }
            let hit = clear_world.sweep(state, h, dx, dy, dz);
            if hit.t < 1.0 - EPS {
                return;
            }
            best = dist;
            exit = Some((tx, ty, tz));
        };

        for &idx in &inside {
            let b = &self.blocks[idx];
            let cx = x.clamp(b.min_x, b.max_x);
            let cz = z.clamp(b.min_z, b.max_z);
            let dist = (x - cx).hypot(z - cz);
            if dist > EPS {
                offer(cx + (x - cx) * r / dist, y, cz + (z - cz) * r / dist);
            }
            for edge in [b.min_x - r, b.max_x + r] {
                offer(edge, y, z);
                xs.push(edge);
            }
            for edge in [b.min_z - r, b.max_z + r] {
                offer(x, y, edge);
                zs.push(edge);
            }
            offer(x, b.top, z);
            offer(x, b.bottom - h, z);
        }
        for &tx in &xs {
            for &tz in &zs {
                offer(tx, y, tz);
            }
        }
        let Some((tx, ty, tz)) = exit else {
            return false;
        };
        let radial = (tx - x).powi(2) + (tz - z).powi(2);
        let inward = state.vx * (tx - x) + state.vz * (tz - z);
        if radial > 0.0 && inward < 0.0 {
            state.vx -= (tx - x) * inward / radial;
            state.vz -= (tz - z) * inward / radial;
        }
        if state.vy * (ty - y) < 0.0 {
            state.vy = 0.0;
        }
        state.x = tx;
        state.y = ty;
        state.z = tz;
        state.grounded = self.has_support(state) && state.vy <= 0.0;
        true
    }

    fn adjust_crouch(&self, state: &mut BodyState, step: f32, want_crouch: bool) {
        let old = state.crouch;
        let lower = want_crouch
            || (state.grounded && old > 0.0 && !self.player_fits(state.x, state.y, state.z, 0.0));
        let mut next = if lower {
            (old + step * 10.0).min(1.0)
        } else {
            (old - step * 10.0).max(0.0)
        };
        if (old - next).abs() <= 1e-7 {
            return;
        }
        if !state.grounded {
            let h = body_height(old);
            let shift = FOOT_LIFT * (next - old);
            if shift < 0.0 {
                let hit = self.sweep(state, h, 0.0, shift, 0.0);
                if hit.t <= 1.0 {
                    next = old + (next - old) * hit.t;
                }
            }
            let y = state.y + FOOT_LIFT * (next - old);
            if next < old && !self.player_fits(state.x, y, state.z, next) {
                return;
            }
            state.y = y;
        }
        state.crouch = next;
    }

pub const STEP_UP_HEIGHT: f32 = 0.36;

    /// Advance player cylinder physics by `dt` seconds. Returns landing impact speed (`> 0` on landing).
    pub fn step_player(&self, state: &mut BodyState, dt: f32, want_crouch: bool) -> f32 {
        if dt <= 0.0 {
            return 0.0;
        }
        let steps = ((dt / MAX_STEP).ceil() as u32).max(1);
        let step = dt / steps as f32;
        if !self.player_fits(state.x, state.y, state.z, state.crouch) && !self.separate(state) {
            return 0.0;
        }
        let mut landing = 0.0_f32;
        for _ in 0..steps {
            self.adjust_crouch(state, step, want_crouch);
            let h = body_height(state.crouch);
            let mut dx = state.vx * step;
            let mut dy = (state.vy - GRAVITY * step * 0.5) * step;
            let mut dz = state.vz * step;
            state.vy -= GRAVITY * step;
            for _ in 0..5 {
                let hit = self.sweep(state, h, dx, dy, dz);
                let t = hit.t.min(1.0);
                // Grounded auto step-up for low stair risers (<= 0.36m) while preserving
                // standing-jump gameplay on 0.72m+ terraces and 0.80m harbor barrels.
                if hit.t <= 1.0 && hit.ny == 0.0 && state.grounded && (dx * dx + dz * dz) > 1e-10 {
                    let up_hit = self.sweep(state, h, 0.0, Self::STEP_UP_HEIGHT, 0.0);
                    let lift = Self::STEP_UP_HEIGHT * up_hit.t.min(1.0);
                    if lift > 0.02 {
                        let mut lifted = *state;
                        lifted.y += lift;
                        let horiz_hit = self.sweep(&lifted, h, dx, 0.0, dz);
                        let ht = horiz_hit.t.min(1.0);
                        if ht > t + 0.005 {
                            lifted.x += dx * ht;
                            lifted.z += dz * ht;
                            let down_hit = self.sweep(&lifted, h, 0.0, -lift - 0.02, 0.0);
                            if down_hit.t <= 1.0
                                && down_hit.ny > 0.0
                                && down_hit.plane_y > state.y + EPS
                                && down_hit.plane_y <= state.y + Self::STEP_UP_HEIGHT + EPS
                                && self.player_fits(lifted.x, down_hit.plane_y, lifted.z, state.crouch)
                            {
                                state.x = lifted.x;
                                state.y = down_hit.plane_y;
                                state.z = lifted.z;
                                state.vy = 0.0;
                                dy = 0.0;
                                let rem = 1.0 - ht;
                                dx *= rem;
                                dz *= rem;
                                if horiz_hit.t > 1.0 || rem <= EPS {
                                    break;
                                }
                                continue;
                            }
                        }
                    }
                }
                state.x += dx * t;
                state.y += dy * t;
                state.z += dz * t;
                if hit.t > 1.0 {
                    break;
                }
                if hit.ny != 0.0 {
                    if hit.ny > 0.0 && !state.grounded {
                        landing = landing.max(-state.vy);
                    }
                    state.y = hit.plane_y;
                    state.vy = 0.0;
                    dy = 0.0;
                } else {
                    let inward = dx * hit.nx + dz * hit.nz;
                    dx -= hit.nx * inward;
                    dz -= hit.nz * inward;
                    let speed = state.vx * hit.nx + state.vz * hit.nz;
                    if speed < 0.0 {
                        state.vx -= hit.nx * speed;
                        state.vz -= hit.nz * speed;
                    }
                }
                let rem = 1.0 - t;
                dx *= rem;
                dy *= rem;
                dz *= rem;
            }
            state.grounded = self.has_support(state) && state.vy <= 0.0;
        }
        landing
    }

    /// Raycast against floor (`y = 0`) and all authored AABB blocks.
    pub fn raycast(&self, origin: Vec3, dir: Vec3, max_dist: f32) -> Option<RayHit> {
        let mut best = max_dist;
        let mut hit_normal = Vec3::Y;
        let mut hit = false;

        if dir.y < -1e-4 {
            let t = -origin.y / dir.y;
            if t >= 0.0 && t < best {
                best = t;
                hit_normal = Vec3::Y;
                hit = true;
            }
        }

        let inv_x = if dir.x.abs() >= 1e-8 { 1.0 / dir.x } else { f32::INFINITY };
        let inv_y = if dir.y.abs() >= 1e-8 { 1.0 / dir.y } else { f32::INFINITY };
        let inv_z = if dir.z.abs() >= 1e-8 { 1.0 / dir.z } else { f32::INFINITY };

        for b in &self.blocks {
            let mut lo = 0.0_f32;
            let mut hi = best;
            let mut axis = -1_i32;
            let mut sign = 0.0_f32;

            if inv_x.is_infinite() {
                if origin.x < b.min_x || origin.x > b.max_x {
                    continue;
                }
            } else {
                let l = (b.min_x - origin.x) * inv_x;
                let h = (b.max_x - origin.x) * inv_x;
                let mn = l.min(h);
                if mn > lo {
                    lo = mn;
                    axis = 0;
                    sign = if dir.x > 0.0 { -1.0 } else { 1.0 };
                }
                hi = hi.min(l.max(h));
                if hi < lo {
                    continue;
                }
            }

            if inv_y.is_infinite() {
                if origin.y < b.bottom || origin.y > b.top {
                    continue;
                }
            } else {
                let l = (b.bottom - origin.y) * inv_y;
                let h = (b.top - origin.y) * inv_y;
                let mn = l.min(h);
                if mn > lo {
                    lo = mn;
                    axis = 1;
                    sign = if dir.y > 0.0 { -1.0 } else { 1.0 };
                }
                hi = hi.min(l.max(h));
                if hi < lo {
                    continue;
                }
            }

            if inv_z.is_infinite() {
                if origin.z < b.min_z || origin.z > b.max_z {
                    continue;
                }
            } else {
                let l = (b.min_z - origin.z) * inv_z;
                let h = (b.max_z - origin.z) * inv_z;
                let mn = l.min(h);
                if mn > lo {
                    lo = mn;
                    axis = 2;
                    sign = if dir.z > 0.0 { -1.0 } else { 1.0 };
                }
                hi = hi.min(l.max(h));
                if hi < lo {
                    continue;
                }
            }

            if lo < best {
                best = lo;
                hit_normal = match axis {
                    0 => Vec3::new(sign, 0.0, 0.0),
                    1 => Vec3::new(0.0, sign, 0.0),
                    2 => Vec3::new(0.0, 0.0, sign),
                    _ => Vec3::Y,
                };
                hit = true;
            }
        }

        hit.then_some(RayHit {
            distance: best,
            normal: hit_normal,
        })
    }

    pub fn can_see(&self, a: Vec3, b: Vec3) -> bool {
        let delta = b - a;
        let len = delta.length();
        if len <= 0.01 {
            return true;
        }
        match self.raycast(a, delta / len, len) {
            Some(hit) => hit.distance >= len - 0.008,
            None => true,
        }
    }
}
