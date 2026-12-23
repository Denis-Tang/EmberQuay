//! Wall-occluded spatial acoustic path calculation ported from `src/acoustic-paths.js`.
//! Thick walls and solid buildings progressively muffle and seal footsteps & gunshots.

use eq_assets::{CollisionBox, MapBounds};
use glam::Vec3;

const EPS: f32 = 1e-6;
const EDGE: f32 = 0.015;
const MAX_DETOUR: f32 = 1.6;

#[derive(Clone, Copy, Debug)]
pub struct AcousticRoute {
    /// Linear gain multiplier `[0.0..1.0]` after wall attenuation.
    pub gain: f32,
    /// Low-pass cutoff frequency in Hz (`20000.0` = open air, lower = muffled).
    pub cutoff_hz: f32,
    /// Stereo pan `[-1.0 (left)..1.0 (right)]`.
    pub pan: f32,
    /// Behind-listener factor `[0.0..1.0]`.
    pub rear: f32,
    /// Propagation delay delta in seconds.
    pub delay_s: f32,
}

#[derive(Clone, Debug)]
pub struct AcousticSolution {
    pub distance: f32,
    pub occluded: bool,
    pub sealed: bool,
    pub routes: Vec<AcousticRoute>,
}

fn db_to_ratio(db: f32) -> f32 {
    10.0_f32.powf(-db / 20.0)
}

fn chord(origin: Vec3, delta: Vec3, length: f32, b: &CollisionBox, pad: f32) -> Option<(f32, f32)> {
    let mut lo = 0.0_f32;
    let mut hi = 1.0_f32;
    let mins = [b.min_x - pad, b.bottom - pad, b.min_z - pad];
    let maxs = [b.max_x + pad, b.top + pad, b.max_z + pad];
    let o = origin.to_array();
    let d = delta.to_array();
    for i in 0..3 {
        if d[i].abs() < EPS {
            if o[i] < mins[i] || o[i] > maxs[i] {
                return None;
            }
        } else {
            let inv = 1.0 / d[i];
            let a = (mins[i] - o[i]) * inv;
            let b = (maxs[i] - o[i]) * inv;
            lo = lo.max(a.min(b));
            hi = hi.min(a.max(b));
            if hi <= lo {
                return None;
            }
        }
    }
    if (hi - lo) * length > EPS {
        Some((lo, hi))
    } else {
        None
    }
}

fn segment_clear(a: Vec3, b: Vec3, blocks: &[CollisionBox], pad: f32) -> bool {
    let delta = b - a;
    let len = delta.length();
    if len <= EPS {
        return true;
    }
    !blocks.iter().any(|box_| chord(a, delta, len, box_, pad).is_some())
}

pub fn compute_acoustic_solution(
    ear: Vec3,
    source: Vec3,
    listener_yaw: f32,
    bounds: &MapBounds,
    blocks: &[CollisionBox],
    max_range: f32,
) -> AcousticSolution {
    let delta = source - ear;
    let distance = delta.length();
    if distance <= EPS || distance >= max_range {
        return AcousticSolution {
            distance,
            occluded: false,
            sealed: distance >= max_range,
            routes: if distance <= EPS {
                vec![AcousticRoute {
                    gain: 1.0,
                    cutoff_hz: 20_000.0,
                    pan: 0.0,
                    rear: 0.0,
                    delay_s: 0.0,
                }]
            } else {
                Vec::new()
            },
        };
    }

    let (sy, cy) = listener_yaw.sin_cos();
    let horiz = distance.max(1.0);
    let direct_pan = ((delta.x * cy - delta.z * sy) / horiz).clamp(-1.0, 1.0);
    let direct_rear = ((delta.x * sy + delta.z * cy) / horiz).clamp(0.0, 1.0);

    let mut hits: Vec<(usize, f32, f32, f32)> = Vec::new();
    for (idx, b) in blocks.iter().enumerate() {
        let Some((lo, hi)) = chord(ear, delta, distance, b, 0.0) else {
            continue;
        };
        let mid = 0.5 * (lo + hi);
        let mut cover = 1.0_f32;
        let mins = [b.min_x, b.bottom, b.min_z];
        let maxs = [b.max_x, b.top, b.max_z];
        let o = ear.to_array();
        let d = delta.to_array();
        for i in 0..3 {
            let p = o[i] + d[i] * mid;
            let feather = 0.12 * (1.0 - d[i].abs() / distance);
            if feather > EPS {
                let margin = (p - mins[i]).min(maxs[i] - p);
                cover = cover.min((margin / feather).clamp(0.0, 1.0));
            }
        }
        hits.push((idx, lo * distance, hi * distance, cover));
    }

    let occluded = !hits.is_empty();
    let (depth, cost_db) = if hits.is_empty() {
        (0.0_f32, 0.0_f32)
    } else {
        // Union overlapping wall chords into continuous material layers
        let mut intervals: Vec<(f32, f32, f32)> = hits
            .iter()
            .filter(|h| h.3 > 0.0)
            .map(|h| (h.1, h.2, h.3))
            .collect();
        intervals.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut total_depth = 0.0_f32;
        let mut total_cost = 0.0_f32;
        let mut cur_lo = 0.0_f32;
        let mut cur_hi = -1.0_f32;
        let mut cur_cov = 0.0_f32;
        let layer_cost = |d: f32| 5.5 * d + 2.0 * (d / 0.3).min(1.0);
        for (lo, hi, cov) in intervals {
            if cur_hi < 0.0 {
                cur_lo = lo;
                cur_hi = hi;
                cur_cov = cov;
            } else if lo <= cur_hi + EPS {
                cur_hi = cur_hi.max(hi);
                cur_cov = cur_cov.max(cov);
            } else {
                let d = (cur_hi - cur_lo) * cur_cov;
                total_depth += d;
                total_cost += layer_cost(d);
                cur_lo = lo;
                cur_hi = hi;
                cur_cov = cov;
            }
        }
        if cur_hi >= cur_lo {
            let d = (cur_hi - cur_lo) * cur_cov;
            total_depth += d;
            total_cost += layer_cost(d);
        }
        (total_depth, total_cost)
    };

    let mut routes = Vec::new();
    let dist_rolloff = (1.0 / (1.0 + (distance / 7.5).powf(1.35))).clamp(0.0, 1.0);
    if cost_db < 24.0 {
        let coverage = (depth / 0.3).min(1.0);
        let cutoff = 20_000.0 * ((1250.0 / (1.0 + 0.85 * depth)) / 20_000.0).powf(coverage);
        routes.push(AcousticRoute {
            gain: db_to_ratio(cost_db) * dist_rolloff,
            cutoff_hz: cutoff,
            pan: direct_pan,
            rear: direct_rear,
            delay_s: 0.0,
        });
    }

    // Single-wall corner edge diffraction
    let budget = max_range - distance;
    if depth > 0.0 && hits.len() == 1 && budget > 0.0 {
        let b = &blocks[hits[0].0];
        let flat = delta.x.hypot(delta.z);
        if flat > EPS {
            let corners = [
                (b.min_x - EDGE, b.min_z - EDGE),
                (b.max_x + EDGE, b.min_z - EDGE),
                (b.min_x - EDGE, b.max_z + EDGE),
                (b.max_x + EDGE, b.max_z + EDGE),
            ];
            let mut best: Option<(Vec3, f32, f32, f32)> = None;
            for &(cx, cz) in &corners {
                if cx < bounds.min_x || cx > bounds.max_x || cz < bounds.min_z || cz > bounds.max_z {
                    continue;
                }
                let offset = (delta.x * (cz - ear.z) - delta.z * (cx - ear.x)).abs() / flat;
                let edge_w = ((MAX_DETOUR - offset) / 1.05).clamp(0.0, 1.0);
                if edge_w <= 0.0 {
                    continue;
                }
                let first = (cx - ear.x).hypot(cz - ear.z);
                let last = (source.x - cx).hypot(source.z - cz);
                if first < EPS || last < EPS {
                    continue;
                }
                let line = first + last;
                let extra = (line.hypot(source.y - ear.y) - distance).max(0.0);
                if extra > budget || extra >= MAX_DETOUR {
                    continue;
                }
                if let Some((_, best_extra, _, _)) = best {
                    if extra >= best_extra {
                        continue;
                    }
                }
                let cos_bend = (((cx - ear.x) * (source.x - cx) + (cz - ear.z) * (source.z - cz))
                    / (first * last))
                    .clamp(-1.0, 1.0);
                let bend = cos_bend.acos();
                if bend > std::f32::consts::FRAC_PI_2 {
                    continue;
                }
                let gain = 0.76
                    * (-0.5 * bend).exp()
                    * (1.0 - extra / MAX_DETOUR)
                    * (depth / 0.65).min(1.0)
                    * edge_w;
                if gain <= 0.06 {
                    continue;
                }
                let p = Vec3::new(cx, ear.y + (source.y - ear.y) * (first / line), cz);
                if segment_clear(ear, p, blocks, 0.01) && segment_clear(p, source, blocks, 0.01) {
                    best = Some((p, extra, gain * dist_rolloff, 4200.0 / (1.0 + 1.3 * bend)));
                }
            }
            if let Some((p, extra, gain, cutoff_hz)) = best {
                let d_vec = p - ear;
                let d = d_vec.length().max(1.0);
                routes.push(AcousticRoute {
                    gain,
                    cutoff_hz,
                    pan: ((d_vec.x * cy - d_vec.z * sy) / d).clamp(-1.0, 1.0),
                    rear: ((d_vec.x * sy + d_vec.z * cy) / d).clamp(0.0, 1.0),
                    delay_s: extra / 343.0,
                });
            }
        }
    }

    let sealed = routes.is_empty();
    AcousticSolution {
        distance,
        occluded,
        sealed,
        routes,
    }
}
