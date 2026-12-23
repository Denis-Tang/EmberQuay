//! Weapons, movement constants, sniper scope state machine, and deterministic spread.
//! Matches `src/lan-movement.js`, `src/lan-weapon.js`, and `src/sniper-scope.js`.

use glam::Vec3;
use serde::{Deserialize, Serialize};
use std::f32::consts::PI;

pub const LAN_INPUT_PROTOCOL: u32 = 4;
pub const SUBSTEP: f32 = 1.0 / 60.0;
pub const PITCH_LIMIT: f32 = 86.0 * PI / 180.0;
pub const SCOPE_VISIBLE_AT: f32 = 0.68;
pub const KNIFE_REACH: f32 = 1.85;
pub const KNIFE_CONTACT: f32 = 0.09;
pub const KNIFE_HEAVY_CONTACT: f32 = 0.23;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WeaponKind {
    #[default]
    Rifle,
    Sniper,
    Knife,
    Pistol,
}

impl WeaponKind {
    pub const ALL: [WeaponKind; 4] = [
        WeaponKind::Rifle,
        WeaponKind::Sniper,
        WeaponKind::Knife,
        WeaponKind::Pistol,
    ];

    pub fn index(self) -> usize {
        match self {
            WeaponKind::Rifle => 0,
            WeaponKind::Sniper => 1,
            WeaponKind::Knife => 2,
            WeaponKind::Pistol => 3,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            WeaponKind::Rifle => "rifle",
            WeaponKind::Sniper => "sniper",
            WeaponKind::Knife => "knife",
            WeaponKind::Pistol => "pistol",
        }
    }

    pub fn label_en(self) -> &'static str {
        match self {
            WeaponKind::Rifle => "VANDAL-X RIFLE",
            WeaponKind::Sniper => "NT-90 SNIPER",
            WeaponKind::Knife => "BUTTERFLY KNIFE",
            WeaponKind::Pistol => "SIDEARM PISTOL",
        }
    }

    pub fn spec(self) -> WeaponSpec {
        match self {
            WeaponKind::Rifle => WeaponSpec {
                capacity: 30,
                spare: 120,
                reload: 1.2,
                draw: 0.34,
                cadence: 60.0 / 680.0,
                heavy_cadence: 0.0,
            },
            WeaponKind::Sniper => WeaponSpec {
                capacity: 5,
                spare: 20,
                reload: 2.0,
                draw: 0.56,
                cadence: 0.94,
                heavy_cadence: 0.0,
            },
            WeaponKind::Knife => WeaponSpec {
                capacity: 0,
                spare: 0,
                reload: 0.0,
                draw: 0.42,
                cadence: 0.42,
                heavy_cadence: 0.72,
            },
            WeaponKind::Pistol => WeaponSpec {
                capacity: 12,
                spare: 48,
                reload: 1.1,
                draw: 0.26,
                cadence: 0.18,
                heavy_cadence: 0.0,
            },
        }
    }

    pub fn gun_damage(self, head: bool, distance: f32) -> f32 {
        match self {
            WeaponKind::Pistol => {
                if head {
                    96.0
                } else {
                    32.0
                }
            }
            WeaponKind::Sniper => {
                if head {
                    180.0
                } else {
                    105.0
                }
            }
            WeaponKind::Rifle => {
                let base = if head { 112.0 } else { 37.0 };
                base * (1.0 - (distance - 26.0).max(0.0) * 0.0063).max(0.76)
            }
            WeaponKind::Knife => 55.0,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct WeaponSpec {
    pub capacity: i32,
    pub spare: i32,
    pub reload: f32,
    pub draw: f32,
    pub cadence: f32,
    pub heavy_cadence: f32,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct Magazine {
    pub ammo: i32,
    pub reserve: i32,
    pub cooldown: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct Loadout {
    pub mags: [Magazine; 4],
}

impl Default for Loadout {
    fn default() -> Self {
        Self::new()
    }
}

impl Loadout {
    pub fn new() -> Self {
        let mut mags = [Magazine::default(); 4];
        for w in WeaponKind::ALL {
            let s = w.spec();
            mags[w.index()] = Magazine {
                ammo: s.capacity,
                reserve: s.spare,
                cooldown: -1.0,
            };
        }
        Self { mags }
    }

    #[inline]
    pub fn get(&self, w: WeaponKind) -> &Magazine {
        &self.mags[w.index()]
    }

    #[inline]
    pub fn get_mut(&mut self, w: WeaponKind) -> &mut Magazine {
        &mut self.mags[w.index()]
    }
}

/// Normalize yaw into `[-PI, PI]`.
#[inline]
pub fn yaw_angle(yaw: f32) -> f32 {
    let tau = 2.0 * PI;
    let mut a = yaw % tau;
    if a > PI {
        a -= tau;
    } else if a < -PI {
        a += tau;
    }
    a
}

#[inline]
pub fn angle_diff(a: f32, b: f32) -> f32 {
    (b - a).sin().atan2((b - a).cos())
}

/// Vertical FOV in degrees matching `src/sniper-scope.js`.
#[inline]
pub fn gameplay_fov(weapon: WeaponKind, ads_blend: f32) -> f32 {
    let zoom = if weapon == WeaponKind::Sniper {
        47.0
    } else {
        17.0
    };
    65.0 - ads_blend.clamp(0.0, 1.0) * zoom
}

/// YXZ camera basis ray matching `src/lan-weapon.js` (`shotDirection`).
/// At `yaw = 0, pitch = 0`, the player looks along `-Z`.
#[inline]
pub fn shot_direction(yaw: f32, pitch: f32, spread_x: f32, spread_y: f32) -> Vec3 {
    let (sy, cy) = yaw.sin_cos();
    let (sp, cp) = pitch.sin_cos();
    let vertical = spread_y * cp + sp;
    let depth = spread_y * sp - cp;
    let inv_len = 1.0 / (spread_x * spread_x + spread_y * spread_y + 1.0).sqrt();
    Vec3::new(
        (spread_x * cy + depth * sy) * inv_len,
        vertical * inv_len,
        (depth * cy - spread_x * sy) * inv_len,
    )
}

#[inline]
pub fn shot_bloom(
    precision: bool,
    scoped: bool,
    aim: bool,
    moving_speed: f32,
    burst: u32,
    grounded: bool,
) -> f32 {
    let base = if precision {
        if scoped {
            0.00025
        } else {
            0.015
        }
    } else if aim {
        0.0013
    } else {
        0.0030
    };
    let move_pen = moving_speed * if aim { 0.00068 } else { 0.00100 };
    let burst_pen = if precision {
        0.0
    } else {
        burst as f32 * 0.00048
    };
    let air_pen = if grounded { 0.0 } else { 0.012 };
    base + move_pen + burst_pen + air_pen
}

/// Mulberry32-style deterministic RNG matching `shotRandom` in `src/lan-weapon.js`.
pub struct FastRng {
    state: u32,
}

impl FastRng {
    pub fn from_seed(seed: u32) -> Self {
        Self { state: seed }
    }

    pub fn for_shot(actor_id: &str, seq: u64, shot_index: u32) -> Self {
        let mut seed: u32 = 2_166_136_261;
        for b in actor_id.bytes() {
            seed = (seed ^ (b as u32)).wrapping_mul(16_777_619);
        }
        let lo = (seq & 0xffff_ffff) as u32;
        let hi = (seq >> 32) as u32;
        seed ^= lo.wrapping_mul(0x9e37_79b1)
            ^ hi.wrapping_mul(0x85eb_ca6b)
            ^ shot_index.wrapping_mul(0xc2b2_ae35);
        Self { state: seed }
    }

    pub fn next_f32(&mut self) -> f32 {
        self.state = self.state.wrapping_add(0x6d2b_79f5);
        let mut n = (self.state ^ (self.state >> 15)).wrapping_mul(self.state | 1);
        n ^= n.wrapping_add((n ^ (n >> 7)).wrapping_mul(n | 61));
        ((n ^ (n >> 14)) as f32) / 4_294_967_296.0
    }
}
