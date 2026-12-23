//! Exact scalar character hitboxes matching `src/lan-hitboxes.js`
//! (skull sphere + torso capsule + lower-body capsule).

use crate::collision::eye_height;
use glam::Vec3;

const HIT_EPS: f32 = 1e-6;

#[derive(Clone, Copy, Debug)]
pub struct HitboxPose<'a> {
    pub id: &'a str,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub crouch: f32,
    pub alive: bool,
    pub connected: bool,
    pub staged: bool,
}

#[derive(Clone, Debug)]
pub struct HitboxHit {
    pub victim_id: String,
    pub distance: f32,
    pub head: bool,
}

fn sphere_distance(x: f32, y: f32, z: f32, d: Vec3, r: f32) -> f32 {
    let outside = x * x + y * y + z * z - r * r;
    if outside <= 0.0 {
        return 0.0;
    }
    let proj = x * d.x + y * d.y + z * d.z;
    let disc = proj * proj - outside;
    if proj < 0.0 && disc >= 0.0 {
        -proj - disc.sqrt()
    } else {
        f32::INFINITY
    }
}

fn capsule_distance(x: f32, y: f32, z: f32, d: Vec3, low: f32, high: f32, r: f32) -> f32 {
    let radial = x * x + z * z - r * r;
    let offset = y - y.clamp(low, high);
    if radial + offset * offset <= 0.0 {
        return 0.0;
    }
    let a = d.x * d.x + d.z * d.z;
    let b = x * d.x + z * d.z;
    let disc = b * b - a * radial;
    if a > HIT_EPS && disc >= 0.0 {
        let t = (-b - disc.sqrt()) / a;
        let height = y + t * d.y;
        if t >= 0.0 && height >= low && height <= high {
            return t;
        }
    }
    sphere_distance(x, y - low, z, d, r).min(sphere_distance(x, y - high, z, d, r))
}

pub fn trace_hitboxes(
    peers: &[HitboxPose<'_>],
    self_id: &str,
    origin: Vec3,
    dir: Vec3,
    max_dist: f32,
) -> Option<HitboxHit> {
    let mut best_dist = max_dist;
    let mut victim: Option<&str> = None;
    let mut head = false;

    for other in peers {
        if other.id == self_id || !other.connected || !other.alive || other.staged {
            continue;
        }
        let x = origin.x - other.x;
        let y = origin.y - other.y;
        let z = origin.z - other.z;
        let c = other.crouch;
        let skull = sphere_distance(x, y - eye_height(c) + 0.006, z, dir, 0.139);
        let torso = capsule_distance(x, y, z, dir, 0.76 - 0.28 * c, 1.31 - 0.55 * c, 0.232);
        let lower = capsule_distance(x, y, z, dir, 0.18, 0.79 - 0.29 * c, 0.196);
        let hit = skull.min(torso).min(lower);
        if hit < best_dist - HIT_EPS {
            best_dist = hit;
            victim = Some(other.id);
            head = (skull - hit).abs() <= 1e-7;
        }
    }

    victim.map(|id| HitboxHit {
        victim_id: id.to_string(),
        distance: best_dist,
        head,
    })
}
