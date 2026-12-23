//! Deterministic Visual Comfort, Anti-Flicker, Steering Surface Stability, and
//! Cyber-Art Readability Gates for the Rust + wgpu renderer.
//!
//! Direct mathematical port of `scripts/comfort-metrics.mjs`, `scripts/sample-comfort.mjs`,
//! `scripts/sample-surface.mjs`, and `scripts/cyber-art.mjs` with identical hard limits.
//! Never relaxes thresholds or skips any district or camera view.

#![cfg(not(target_arch = "wasm32"))]

use crate::{CameraView, HeadlessRenderer, RenderPreset, ViewmodelState};
use eq_assets::{load_embedded_map, BakedMap, DISTRICT_IDS};
use eq_core::collision::eye_height;
use eq_core::protocol::ActorSnapshot;
use eq_core::weapons::WeaponKind;
use glam::Vec3;
use serde::Serialize;
use std::f32::consts::PI;

// Uniform engineering budgets from verification/regression-gates.md (never relaxed per map!)
pub const LIMIT_REPEATED_FLASH: f64 = 0.01;
pub const LIMIT_FINE_LINE: f64 = 0.08;
pub const LIMIT_UNSTABLE_LUMA: f64 = 0.02;
pub const LIMIT_SCREEN_PULSE: f64 = 0.10;
pub const LIMIT_EXPOSURE_JUMP: f64 = 0.18;

const FLASH_STEP: f32 = 0.28;
const LINE_CONTRAST: f32 = 0.18;
const TURN_STEP: f32 = 0.075;
const LINE_RADIUS: usize = 2;

fn srgb_lut() -> [f32; 256] {
    let mut lut = [0.0f32; 256];
    for n in 0..256 {
        let s = n as f64 / 255.0;
        let lin = if s <= 0.04045 {
            s / 12.92
        } else {
            ((s + 0.055) / 1.055).powf(2.4)
        };
        lut[n] = lin as f32;
    }
    lut
}

fn linear_luminance(rgba: &[u8], size: usize, lut: &[f32; 256]) -> Vec<f32> {
    let mut y = vec![0.0f32; size];
    for i in 0..size {
        let p = i * 4;
        y[i] = 0.2126 * lut[rgba[p] as usize]
            + 0.7152 * lut[rgba[p + 1] as usize]
            + 0.0722 * lut[rgba[p + 2] as usize];
    }
    y
}

#[inline]
fn display_luma(rgba: &[u8], p: usize) -> f32 {
    0.2126 * rgba[p] as f32 + 0.7152 * rgba[p + 1] as f32 + 0.0722 * rgba[p + 2] as f32
}

#[inline]
fn has_ridge(v: f32, a: f32, b: f32) -> bool {
    v - a.max(b) >= LINE_CONTRAST || a.min(b) - v >= LINE_CONTRAST
}

fn fine_line_area(luma: &[f32], width: usize, height: usize) -> f64 {
    let mut count = 0usize;
    let r = LINE_RADIUS;
    for y in r..(height - r) {
        for x in r..(width - r) {
            let i = y * width + x;
            let v = luma[i];
            if has_ridge(v, luma[i - 1], luma[i + 1])
                || has_ridge(v, luma[i - width], luma[i + width])
                || has_ridge(v, luma[i - 2], luma[i + 2])
                || has_ridge(v, luma[i - 2 * width], luma[i + 2 * width])
            {
                count += 1;
            }
        }
    }
    count as f64 / ((width - 2 * r) * (height - 2 * r)) as f64
}

fn screen_changes(lumas: &[Vec<f32>], size: usize) -> (f64, f64) {
    let mut pulses = 0usize;
    let mut sums = vec![0.0f64; lumas.len()];
    for p in 0..size {
        let mut anchor = lumas[0][p];
        let mut direction = 0i32;
        let mut changes = 0u32;
        for (i, frame) in lumas.iter().enumerate() {
            let value = frame[p];
            sums[i] += value as f64;
            let delta = value - anchor;
            if (direction as f32) * delta > 0.0 {
                anchor = value;
            } else if delta.abs() >= FLASH_STEP {
                changes += 1;
                direction = if delta > 0.0 { 1 } else { -1 };
                anchor = value;
            }
        }
        if changes >= 4 {
            pulses += 1;
        }
    }
    let mut jump = 0.0f64;
    for i in 1..sums.len() {
        jump = jump.max((sums[i] - sums[i - 1]).abs());
    }
    (pulses as f64 / size as f64, jump / size as f64)
}

#[derive(Clone, Debug, Serialize)]
pub struct ComfortMetrics {
    pub repeated_flash_area: f64,
    pub fine_line_area: f64,
    pub unstable_luma_area: f64,
    pub screen_pulse_area: f64,
    pub exposure_jump: f64,
}

impl ComfortMetrics {
    pub fn failures(&self) -> Vec<String> {
        let mut out = Vec::new();
        let checks = [
            ("repeatedFlashArea", self.repeated_flash_area, LIMIT_REPEATED_FLASH),
            ("fineLineArea", self.fine_line_area, LIMIT_FINE_LINE),
            ("unstableLumaArea", self.unstable_luma_area, LIMIT_UNSTABLE_LUMA),
            ("screenPulseArea", self.screen_pulse_area, LIMIT_SCREEN_PULSE),
            ("exposureJump", self.exposure_jump, LIMIT_EXPOSURE_JUMP),
        ];
        for (name, val, limit) in checks {
            if !val.is_finite() || val < 0.0 || val > 1.0 {
                out.push(format!("{name}: invalid value {val}"));
            } else if val > limit {
                out.push(format!(
                    "{name}: {:.2}% > {:.2}%",
                    val * 100.0,
                    limit * 100.0
                ));
            }
        }
        out
    }
}

/// Measure visual comfort metrics on top-down sRGB RGBA8 frames rendered by `wgpu`.
/// Matches `scripts/comfort-metrics.mjs` (`measureComfort`) identically, adjusted for
/// top-down (`y = 0` at top) wgpu framebuffer orientation.
pub fn measure_comfort(
    frames: &[Vec<u8>],
    width: usize,
    height: usize,
    fov_deg: f64,
    yaws: &[f64],
    pitch: f64,
) -> Result<ComfortMetrics, String> {
    if width < 5 || height < 5 || frames.is_empty() || frames.len() != yaws.len() {
        return Err("invalid comfort capture dimensions or frame count".into());
    }
    let size = width * height;
    let lut = srgb_lut();
    let mut lumas = Vec::with_capacity(frames.len());
    for (i, f) in frames.iter().enumerate() {
        if f.len() != size * 4 || !yaws[i].is_finite() {
            return Err(format!("invalid comfort frame at index {i}"));
        }
        lumas.push(linear_luminance(f, size, &lut));
    }

    let lines = lumas
        .iter()
        .map(|l| fine_line_area(l, width, height))
        .fold(0.0f64, f64::max);

    let n = frames.len();
    let reference = yaws[n >> 1];
    let turned: Vec<bool> = (0..n)
        .map(|i| i > 0 && (yaws[i] - yaws[i - 1]).abs() > 1e-12)
        .collect();
    let rotating = turned.iter().any(|&b| b);
    let margin: usize = if rotating { 1 } else { 0 };
    let cx = (width as f64 - 1.0) * 0.5;
    let cy = (height as f64 - 1.0) * 0.5;
    let focal = height as f64 / (2.0 * (fov_deg * std::f64::consts::PI / 360.0).tan());
    let cp = pitch.cos();
    let sp = pitch.sin();
    let warps: Vec<(f64, f64)> = yaws
        .iter()
        .map(|&y| {
            let d = reference - y;
            (d.cos(), d.sin())
        })
        .collect();

    let mut indices = vec![0usize; n];
    let mut unstable = vec![0u64; n];
    let mut common_area = 0u64;
    let mut flash_area = 0u64;

    for y in margin..(height - margin) {
        // Top-down wgpu screen space: y=0 is top (+Y camera up)
        let ry = (cy - y as f64) / focal;
        let up = cp * ry + sp;
        let forward = cp - sp * ry;

        'rays: for x in margin..(width - margin) {
            let rx = (x as f64 - cx) / focal;
            for i in 0..n {
                let (cos_d, sin_d) = warps[i];
                let fwd2 = cos_d * forward + sin_d * rx;
                let depth = cp * fwd2 + sp * up;
                if depth <= 0.0 {
                    continue 'rays;
                }
                let x2 = cos_d * rx - sin_d * forward;
                let y3 = cp * up - sp * fwd2;
                let tx = (cx + focal * (x2 / depth)).round() as isize;
                let ty = (cy - focal * (y3 / depth)).round() as isize;
                if tx < margin as isize
                    || tx >= (width - margin) as isize
                    || ty < margin as isize
                    || ty >= (height - margin) as isize
                {
                    continue 'rays;
                }
                indices[i] = (ty as usize) * width + (tx as usize);
            }
            common_area += 1;
            let mut prev_lo = 0.0f32;
            let mut prev_hi = 0.0f32;
            let mut peak = f32::NEG_INFINITY;
            let mut trough = f32::INFINITY;
            let mut direction = 0i32;
            let mut steps = 0u32;

            for i in 0..n {
                let luma = &lumas[i];
                let p = indices[i];
                let mut lo = luma[p];
                let mut hi = lo;
                if rotating {
                    let a = p - width;
                    let b = p + width;
                    for &v in &[
                        luma[p - 1],
                        luma[p + 1],
                        luma[a - 1],
                        luma[a],
                        luma[a + 1],
                        luma[b - 1],
                        luma[b],
                        luma[b + 1],
                    ] {
                        lo = lo.min(v);
                        hi = hi.max(v);
                    }
                }
                if turned[i] && (lo - prev_hi).max(prev_lo - hi) >= TURN_STEP {
                    unstable[i] += 1;
                }
                prev_lo = lo;
                prev_hi = hi;

                if direction <= 0 && lo - trough >= FLASH_STEP {
                    direction = 1;
                    steps += 1;
                    peak = lo;
                } else if direction >= 0 && peak - hi >= FLASH_STEP {
                    direction = -1;
                    steps += 1;
                    trough = hi;
                } else {
                    if direction >= 0 {
                        peak = peak.max(lo);
                    }
                    if direction <= 0 {
                        trough = trough.min(hi);
                    }
                }
            }
            if steps >= 3 {
                flash_area += 1;
            }
        }
    }

    if common_area == 0 {
        return Err("comfort frames have no common view".into());
    }
    let (screen_pulse_area, exposure_jump) = screen_changes(&lumas, size);
    let max_unstable = unstable.into_iter().max().unwrap_or(0);

    Ok(ComfortMetrics {
        repeated_flash_area: flash_area as f64 / common_area as f64,
        fine_line_area: lines,
        unstable_luma_area: max_unstable as f64 / common_area as f64,
        screen_pulse_area,
        exposure_jump,
    })
}

/// Bilinearly sample aligned display luminance (0..255) on the central 290×108 ray grid
/// for `sample-surface.mjs` steering texture stability checks (top-down wgpu buffer).
pub fn aligned_surface_luma(
    rgba: &[u8],
    width: usize,
    height: usize,
    fov_deg: f64,
    angle_rad: f64,
    pitch_rad: f64,
) -> Vec<f32> {
    let focal = height as f64 / (2.0 * (fov_deg * std::f64::consts::PI / 360.0).tan());
    // Camera turned by +angle_rad (left), so world rays shift right by +angle_rad.
    // Reusing the exact d = -angle_rad transformation:
    let c = (-angle_rad).cos();
    let s = (-angle_rad).sin();
    let cp = pitch_rad.cos();
    let sp = pitch_rad.sin();
    let cx = width as f64 * 0.5 - 0.5;
    let cy = height as f64 * 0.5 - 0.5;

    let sample = |x: usize, y: usize| -> f32 {
        let xx = x.min(width - 1);
        let yy = y.min(height - 1);
        display_luma(rgba, (yy * width + xx) * 4)
    };

    let mut values = Vec::with_capacity(290 * 108);
    for j in -54..54 {
        let ry = -(j as f64) / focal; // j<0 is top -> +Y up
        let up = cp * ry + sp;
        let forward = cp - sp * ry;
        for i in -145..145 {
            let rx = i as f64 / focal;
            let fwd2 = c * forward + s * rx;
            let depth = cp * fwd2 + sp * up;
            let x2 = c * rx - s * forward;
            let y3 = cp * up - sp * fwd2;
            let u = (cx + focal * (x2 / depth)).clamp(0.0, (width - 2) as f64);
            let v = (cy - focal * (y3 / depth)).clamp(0.0, (height - 2) as f64);
            let a = u.floor() as usize;
            let b = v.floor() as usize;
            let fu = (u - a as f64) as f32;
            let fv = (v - b as f64) as f32;
            let l0 = sample(a, b) * (1.0 - fu) + sample(a + 1, b) * fu;
            let l1 = sample(a, b + 1) * (1.0 - fu) + sample(a + 1, b + 1) * fu;
            values.push(l0 * (1.0 - fv) + l1 * fv);
        }
    }
    values
}

#[derive(Clone, Debug, Serialize)]
pub struct ComfortRow {
    pub map: String,
    pub view: String,
    pub motion: String,
    pub metrics: ComfortMetrics,
}

#[derive(Clone, Debug, Serialize)]
pub struct SurfaceRow {
    pub map: String,
    pub view: String,
    pub worst_deg: f64,
    pub peak: f64,
    pub limit: f64,
    pub area: f64,
    pub back: f64,
    pub detail: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct CyberStreetMetrics {
    pub map: String,
    pub glare: f64,
    pub edges: f64,
    pub shadow: f64,
    pub glow: f64,
    pub pink: Option<f64>,
    pub blue: Option<f64>,
    pub amber: Option<f64>,
    pub teal: Option<f64>,
    pub magenta: Option<f64>,
}

#[derive(Clone, Debug, Serialize)]
pub struct ActorContrastRow {
    pub map: String,
    pub view: String,
    pub distance: f32,
    pub area: f64,
    pub head_area: f64,
    pub body_contrast: f64,
    pub head_contrast: f64,
}

#[derive(Clone, Debug, Serialize)]
pub struct ViewmodelRow {
    pub lighting: String,
    pub weapon: String,
    pub pose: String,
    pub samples: usize,
    pub spikes: usize,
    pub local: usize,
    pub peak: f32,
}

#[derive(Clone, Debug, Serialize)]
pub struct GateSummary {
    pub adapter: String,
    pub comfort_segments: usize,
    pub surface_sequences: usize,
    pub cyber_art_checks: usize,
    pub viewmodel_checks: usize,
    pub preset_checks: usize,
    pub worst_comfort: ComfortMetrics,
    pub worst_surface_peak: f64,
    pub worst_viewmodel_spike_ratio: f64,
    pub cyber_streets: Vec<CyberStreetMetrics>,
    pub cyber_actors: Vec<ActorContrastRow>,
    pub viewmodels: Vec<ViewmodelRow>,
    pub failures: Vec<String>,
}

fn hidden_vm() -> ViewmodelState {
    ViewmodelState {
        visible: false,
        weapon: WeaponKind::Rifle,
        ads_blend: 0.0,
        bob_phase: 0.0,
        move_speed: 0.0,
        recoil_kick: 0.0,
        reload_progress: 0.0,
        equip_progress: 1.0,
        slash_progress: 0.0,
        muzzle_flash: 0.0,
    }
}

fn is_blank_frame(rgba: &[u8]) -> bool {
    if rgba.len() < 8 {
        return true;
    }
    let (r0, g0, b0) = (rgba[0], rgba[1], rgba[2]);
    !rgba
        .chunks_exact(4)
        .any(|px| px[0] != r0 || px[1] != g0 || px[2] != b0)
}

fn comfort_views_for(map: &BakedMap) -> Vec<(&'static str, CameraView)> {
    let mut views = vec![
        (
            "spawn",
            CameraView {
                pos: Vec3::new(map.default_spawn.x, map.default_spawn.y + eye_height(0.0), map.default_spawn.z),
                yaw: map.default_spawn.yaw,
                pitch: 0.0,
                fov_deg: 65.0,
            },
        ),
        (
            "lane",
            CameraView {
                pos: Vec3::new(map.lane.x, map.lane.y, map.lane.z),
                yaw: map.lane.yaw,
                pitch: 0.0,
                fov_deg: 65.0,
            },
        ),
        (
            "facade",
            CameraView {
                pos: Vec3::new(map.facade.x, map.facade.y, map.facade.z),
                yaw: map.facade.yaw,
                pitch: 0.0,
                fov_deg: 65.0,
            },
        ),
    ];
    if map.id == "cyber" {
        views.push((
            "turbine",
            CameraView {
                pos: Vec3::new(4.5, 1.62, -10.0),
                yaw: PI,
                pitch: 0.91,
                fov_deg: 65.0,
            },
        ));
    }
    views
}

fn extra_surface_walls(map_id: &str) -> Vec<(&'static str, CameraView)> {
    let half = PI * 0.5;
    let raw: &[(&'static str, f32, f32, f32)] = match map_id {
        "arcade" => &[
            ("east", 20.0, 0.0, -half),
            ("west", -20.0, 1.0, half),
            ("north", -2.0, -18.0, 0.0),
            ("south", 1.0, 18.0, PI),
            ("tower", 2.0, 6.7, -half),
            ("cabinet", -1.0, -12.0, -half),
        ],
        "cyber" => &[
            ("pump", 2.0, 10.0, half),
            ("east", -1.0, 10.0, -half),
            ("north", 2.0, -12.0, -half),
            ("west", -1.0, -12.0, half),
            ("outer", -18.0, 21.0, PI),
        ],
        _ => &[],
    };
    raw.iter()
        .map(|&(name, x, z, yaw)| {
            (
                name,
                CameraView {
                    pos: Vec3::new(x, 1.75, z),
                    yaw,
                    pitch: 0.0,
                    fov_deg: 65.0,
                },
            )
        })
        .collect()
}

fn measure_streetscape(map_id: &str, pixels: &[u8], width: usize, height: usize) -> CyberStreetMetrics {
    let mut upper = 0u64;
    let mut pink = 0u64;
    let mut blue = 0u64;
    let mut shadow = 0u64;
    let mut glow = 0u64;
    let mut amber = 0u64;
    let mut teal = 0u64;
    let mut magenta = 0u64;
    let mut belt = 0u64;
    let mut glare = 0u64;
    let mut edges = 0u64;

    let y_mid = (height as f64 * 0.44) as usize;
    let y_bot = (height as f64 * 0.64) as usize;
    let x0 = (width as f64 * 0.20) as usize;
    let x1 = (width as f64 * 0.80) as usize;

    for y in 0..y_bot {
        for x in 0..width {
            let i = (y * width + x) * 4;
            let (r, g, b) = (pixels[i] as i32, pixels[i + 1] as i32, pixels[i + 2] as i32);
            if y < y_mid {
                upper += 1;
                if r > 99 && r - g > 38 && b - g > 12 {
                    pink += 1;
                }
                if b > 83 && b - r > 27 && g - r > 13 {
                    blue += 1;
                }
                let value = display_luma(pixels, i);
                if value < 65.0 {
                    shadow += 1;
                }
                if value > 164.0 {
                    glow += 1;
                }
                if r > 128 && r - g > 13 && g - b > 15 {
                    amber += 1;
                }
                if r > 110 && r - g > 28 && b - g > 10 {
                    magenta += 1;
                }
                if g - r > 12 && b - r > 12 && (g - b).abs() < 32 {
                    teal += 1;
                }
            } else if x >= x0 && x < x1 && x > 0 && y > 0 {
                belt += 1;
                let light = display_luma(pixels, i);
                if light > 202.0 {
                    glare += 1;
                }
                let dl = (light - display_luma(pixels, i - 4))
                    .abs()
                    .max((light - display_luma(pixels, i - width * 4)).abs());
                if dl > 40.0 {
                    edges += 1;
                }
            }
        }
    }
    let u = upper.max(1) as f64;
    let bl = belt.max(1) as f64;
    if map_id == "arcade" {
        CyberStreetMetrics {
            map: map_id.into(),
            glare: glare as f64 / bl,
            edges: edges as f64 / bl,
            shadow: shadow as f64 / u,
            glow: glow as f64 / u,
            pink: Some(pink as f64 / u),
            blue: Some(blue as f64 / u),
            amber: None,
            teal: None,
            magenta: None,
        }
    } else {
        CyberStreetMetrics {
            map: map_id.into(),
            glare: glare as f64 / bl,
            edges: edges as f64 / bl,
            shadow: shadow as f64 / u,
            glow: glow as f64 / u,
            pink: None,
            blue: None,
            amber: Some(amber as f64 / u),
            teal: Some(teal as f64 / u),
            magenta: Some(magenta as f64 / u),
        }
    }
}

fn measure_actor_contrast(
    pixels: &[u8],
    plate: &[u8],
    width: usize,
    height: usize,
    distance: f32,
) -> (f64, f64, f64, f64) {
    let scale = height as f64 / (2.0 * (65.0f64 * std::f64::consts::PI / 360.0).tan() * distance as f64);
    // Exclude ground contact shadow below feet (actor feet are at y=0, eye is at y=1.626 -> screen y = cy + 1.626*scale)
    let foot_y_limit = (height as f64 * 0.5 + 1.56 * scale).min(height as f64) as usize;
    let head_y_limit = (height as f64 * 0.5 + 0.18 * scale) as usize;
    let x_half = (0.75 * scale).max(16.0) as isize;
    let cx = (width / 2) as isize;
    let x_min = (cx - x_half).max(0) as usize;
    let x_max = (cx + x_half).min(width as isize) as usize;

    let mut visible = 0u64;
    let mut distinct = 0u64;
    let mut head = 0u64;
    let mut head_distinct = 0u64;

    for y in 0..foot_y_limit {
        for x in x_min..x_max {
            let i = (y * width + x) * 4;
            let dr = (pixels[i] as i32 - plate[i] as i32).abs();
            let dg = (pixels[i + 1] as i32 - plate[i + 1] as i32).abs();
            let db = (pixels[i + 2] as i32 - plate[i + 2] as i32).abs();
            if dr + dg + db < 4 {
                continue;
            }
            let delta = (display_luma(pixels, i) - display_luma(plate, i)).abs();
            visible += 1;
            if delta >= 24.0 {
                distinct += 1;
            }
            if y < head_y_limit {
                head += 1;
                if delta >= 24.0 {
                    head_distinct += 1;
                }
            }
        }
    }

    let area = visible as f64 / (scale * scale);
    let head_area = head as f64 / (scale * scale);
    let body_contrast = if visible > 0 { distinct as f64 / visible as f64 } else { 0.0 };
    let head_contrast = if head > 0 { head_distinct as f64 / head as f64 } else { 0.0 };
    (area, head_area, body_contrast, head_contrast)
}

/// Run the full deterministic visual gate suite on all 6 maps:
/// 1. 57-segment Visual Comfort & Anti-Flicker Gate (480×270)
/// 2. 29-view Steering Surface Stability Gate (960×540)
/// 3. Cyber-Art Composition & Enemy Readability Gate on `arcade` + `cyber` (960×540)
pub fn run_all_visual_gates(out_dir: Option<&std::path::Path>) -> Result<GateSummary, String> {
    let first_map = load_embedded_map(DISTRICT_IDS[0])?;
    let mut comfort_gpu = HeadlessRenderer::new(480, 270, &first_map)?;
    let adapter = comfort_gpu.adapter_name.clone();
    let mut failures = Vec::new();
    let vm = hidden_vm();

    let mut comfort_rows = Vec::new();
    let mut worst_comfort = ComfortMetrics {
        repeated_flash_area: 0.0,
        fine_line_area: 0.0,
        unstable_luma_area: 0.0,
        screen_pulse_area: 0.0,
        exposure_jump: 0.0,
    };

    // -------------------------------------------------------------------------
    // 1. Visual Comfort & Anti-Flicker Gate (all 6 maps, 57 segments)
    // -------------------------------------------------------------------------
    for (idx, &id) in DISTRICT_IDS.iter().enumerate() {
        let map = load_embedded_map(id)?;
        if idx > 0 {
            comfort_gpu.renderer.load_map(&comfort_gpu.device, &map);
        }
        for (view_name, base_cam) in comfort_views_for(&map) {
            for &(motion, degrees, ticks) in &[("still", 0.0f64, 10u32), ("pan", 0.25, 2), ("turn", 3.0, 2)] {
                let mut yaws = Vec::with_capacity(9);
                let mut frames = Vec::with_capacity(9);
                let mut sim_t = 0.0f32;
                for k in 0..9 {
                    let yaw = base_cam.yaw as f64 + (k as f64 - 4.0) * degrees * std::f64::consts::PI / 180.0;
                    sim_t += ticks as f32 / 120.0;
                    let cam = CameraView {
                        pos: base_cam.pos,
                        yaw: yaw as f32,
                        pitch: base_cam.pitch,
                        fov_deg: 65.0,
                    };
                    let (rgba, stats) = comfort_gpu.render_to_rgba(
                        &cam,
                        &[],
                        None,
                        &[],
                        &vm,
                        None,
                        RenderPreset::Native2K,
                        sim_t,
                    );
                    if stats.visible_triangles == 0 || is_blank_frame(&rgba) {
                        failures.push(format!("comfort {id}/{view_name}/{motion}: blank or empty frame"));
                    }
                    yaws.push(yaw);
                    frames.push(rgba);
                }
                if degrees > 0.0 && frames[0] == frames[8] {
                    failures.push(format!("comfort {id}/{view_name}/{motion}: frozen turn"));
                }
                let metrics = measure_comfort(&frames, 480, 270, 65.0, &yaws, base_cam.pitch as f64)?;
                for f in metrics.failures() {
                    failures.push(format!("comfort {id}/{view_name}/{motion}: {f}"));
                }
                worst_comfort.repeated_flash_area = worst_comfort.repeated_flash_area.max(metrics.repeated_flash_area);
                worst_comfort.fine_line_area = worst_comfort.fine_line_area.max(metrics.fine_line_area);
                worst_comfort.unstable_luma_area = worst_comfort.unstable_luma_area.max(metrics.unstable_luma_area);
                worst_comfort.screen_pulse_area = worst_comfort.screen_pulse_area.max(metrics.screen_pulse_area);
                worst_comfort.exposure_jump = worst_comfort.exposure_jump.max(metrics.exposure_jump);
                comfort_rows.push(ComfortRow {
                    map: id.into(),
                    view: view_name.into(),
                    motion: motion.into(),
                    metrics,
                });
            }
        }
    }

    // -------------------------------------------------------------------------
    // 2. Steering Surface Stability Gate (960×540, all 6 maps + industrial walls)
    // -------------------------------------------------------------------------
    let mut hi_gpu = HeadlessRenderer::new(960, 540, &first_map)?;
    let turns_deg = [0.0f64, 0.25, 1.0, 3.0, -3.0, -0.25, 0.0];
    let mut surface_rows = Vec::new();
    let mut worst_surface_peak = 0.0f64;

    for (idx, &id) in DISTRICT_IDS.iter().enumerate() {
        let map = load_embedded_map(id)?;
        if idx > 0 {
            hi_gpu.renderer.load_map(&hi_gpu.device, &map);
        }
        let mut views: Vec<(&'static str, CameraView)> = comfort_views_for(&map)
            .into_iter()
            .filter(|(n, _)| *n != "turbine")
            .collect();
        views.extend(extra_surface_walls(id));

        for (view_name, base_cam) in views {
            let mut base_vals = Vec::new();
            let mut first_rgba = Vec::new();
            let mut detail = 0.0f64;
            let mut peak = 0.0f64;
            let mut worst_deg = 0.0f64;
            let mut area = 0.0f64;
            let mut back = 0.0f64;
            let mut sim_t = 0.0f32;

            for (ti, &deg) in turns_deg.iter().enumerate() {
                let angle = deg * std::f64::consts::PI / 180.0;
                sim_t += 2.0 / 120.0;
                let cam = CameraView {
                    pos: base_cam.pos,
                    yaw: (base_cam.yaw as f64 + angle) as f32,
                    pitch: 0.0,
                    fov_deg: 65.0,
                };
                let (rgba, stats) = hi_gpu.render_to_rgba(
                    &cam,
                    &[],
                    None,
                    &[],
                    &vm,
                    None,
                    RenderPreset::Native2K,
                    sim_t,
                );
                if stats.visible_triangles == 0 || is_blank_frame(&rgba) {
                    failures.push(format!("surface {id}/{view_name}: blank frame at {deg} deg"));
                }
                if ti == 0 {
                    first_rgba = rgba.clone();
                } else if deg != 0.0 && rgba == first_rgba {
                    failures.push(format!("surface {id}/{view_name}: frozen turn at {deg} deg"));
                }
                let vals = aligned_surface_luma(&rgba, 960, 540, 65.0, angle, 0.0);
                if ti == 0 {
                    let mean = vals.iter().map(|&v| v as f64).sum::<f64>() / vals.len() as f64;
                    let var = vals
                        .iter()
                        .map(|&v| {
                            let d = v as f64 - mean;
                            d * d
                        })
                        .sum::<f64>()
                        / vals.len() as f64;
                    detail = var.sqrt();
                    base_vals = vals;
                    continue;
                }
                let mut diff: Vec<f32> = vals
                    .iter()
                    .zip(&base_vals)
                    .map(|(&v, &b)| (v - b).abs())
                    .collect();
                diff.sort_by(|a, b| a.total_cmp(b));
                let p95 = diff[(0.95 * diff.len() as f64) as usize] as f64;
                if p95 > peak {
                    peak = p95;
                    worst_deg = deg;
                }
                let changed = diff.iter().filter(|&&d| d > 12.0).count() as f64 / diff.len() as f64;
                area = area.max(changed);
                if deg == 0.0 {
                    back = p95;
                }
            }

            let limit = 5.0f64.max(0.6 * detail);
            if detail < 2.0 || peak > limit || area > 0.12 || back > 2.0 {
                failures.push(format!(
                    "surface {id}/{view_name}: P95={peak:.2} (limit {limit:.2}) at {worst_deg} deg, area={:.2}%, back={back:.2}, detail={detail:.2}",
                    area * 100.0
                ));
            }
            worst_surface_peak = worst_surface_peak.max(peak);
            surface_rows.push(SurfaceRow {
                map: id.into(),
                view: view_name.into(),
                worst_deg,
                peak,
                limit,
                area,
                back,
                detail,
            });
        }
    }

    // -------------------------------------------------------------------------
    // 3. Cyber-Art Composition & Actor Readability Gate (arcade + cyber @ 960×540)
    // -------------------------------------------------------------------------
    let mut cyber_streets = Vec::new();
    let mut cyber_actors = Vec::new();

    let stages = [
        ("arcade", (-0.6f32, 20.6f32, 0.0f32), (24.0f32, -15.0f32, PI)),
        ("cyber", (0.9f32, 22.8f32, 0.0f32), (-22.15f32, 17.45f32, 0.0f32)),
    ];
    for &(map_id, street, flank) in &stages {
        let map = load_embedded_map(map_id)?;
        hi_gpu.renderer.load_map(&hi_gpu.device, &map);

        let shots = [
            ("arrival", street, 0.0f32, 0u8),
            ("near", street, 3.6f32, 0u8),
            ("mid", street, 11.6f32, 1u8),
            ("far", flank, 18.0f32, 2u8),
        ];
        for (view_name, (cx, cz, cyaw), dist, appearance) in shots {
            let cam = CameraView {
                pos: Vec3::new(cx, 1.626, cz),
                yaw: cyaw,
                pitch: 0.0,
                fov_deg: 65.0,
            };
            let (plate, _) = hi_gpu.render_to_rgba(&cam, &[], None, &[], &vm, None, RenderPreset::Native2K, 1.0);
            if dist == 0.0 {
                let m = measure_streetscape(map_id, &plate, 960, 540);
                let mut check = |name: &str, v: f64, lo: f64, hi: f64| {
                    if !v.is_finite() || v < lo || v > hi {
                        failures.push(format!("cyber-art {map_id}/arrival {name}={v:.4} outside {lo}..{hi}"));
                    }
                };
                check("glare", m.glare, 0.0, 0.018);
                check("edges", m.edges, 0.0, 0.095);
                check("shadow", m.shadow, 0.16, 0.90);
                check("glow", m.glow, 0.012, 0.30);
                if map_id == "arcade" {
                    check("pink", m.pink.unwrap(), 0.03, 0.52);
                    check("blue", m.blue.unwrap(), 0.045, 0.78);
                } else {
                    check("amber", m.amber.unwrap(), 0.04, 0.60);
                    check("teal", m.teal.unwrap(), 0.05, 0.82);
                    check("magenta", m.magenta.unwrap(), 0.0, 0.04);
                }
                cyber_streets.push(m);
            } else {
                let dz = cyaw.cos();
                let target = ActorSnapshot {
                    id: "gate-bot".into(),
                    name: "GateBot".into(),
                    is_bot: true,
                    alive: true,
                    staged: false,
                    appearance,
                    x: cx,
                    y: 0.0,
                    z: cz - dist * dz,
                    vx: 0.0,
                    vz: 0.0,
                    yaw: cyaw + PI,
                    pitch: 0.0,
                    crouch: 0.0,
                    grounded: true,
                    hp: 100.0,
                    shield: 0.0,
                    weapon: WeaponKind::Rifle,
                    ammo: 30,
                    reserve: 120,
                    aim: false,
                    ads_blend: 0.0,
                    sprint: false,
                    reload_for: 0.0,
                    equip_for: 0.0,
                    kills: 0,
                    deaths: 0,
                    ack: 0,
                };
                let (pixels, _) = hi_gpu.render_to_rgba(
                    &cam,
                    &[target],
                    None,
                    &[],
                    &vm,
                    None,
                    RenderPreset::Native2K,
                    1.0,
                );
                let (area, head_area, body_contrast, head_contrast) =
                    measure_actor_contrast(&pixels, &plate, 960, 540, dist);
                let mut check = |name: &str, v: f64, lo: f64, hi: f64| {
                    if !v.is_finite() || v < lo || v > hi {
                        failures.push(format!(
                            "cyber-art {map_id}/{view_name} ({dist}m) {name}={v:.4} outside {lo}..{hi}"
                        ));
                    }
                };
                check("area", area, 0.32, 1.18);
                check("headArea", head_area, 0.045, 0.28);
                check("bodyContrast", body_contrast, 0.50, 1.0);
                check("headContrast", head_contrast, 0.50, 1.0);
                cyber_actors.push(ActorContrastRow {
                    map: map_id.into(),
                    view: view_name.into(),
                    distance: dist,
                    area,
                    head_area,
                    body_contrast,
                    head_contrast,
                });
            }
        }
    }

    // -------------------------------------------------------------------------
    // 4. First-Person Viewmodel Sub-Pixel Anti-Flicker Gate (384×216, 14 poses)
    //    Exact mathematical port of scripts/sample-viewmodels.mjs:
    //    samples >= 256, spikes <= 1.5% of samples, max 16×16 tile spikes <= 16.
    // -------------------------------------------------------------------------
    let vm_w = 384usize;
    let vm_h = 216usize;
    let mut vm_gpu = HeadlessRenderer::new(vm_w as u32, vm_h as u32, &first_map)?;
    let mut viewmodel_rows = Vec::new();
    let mut worst_vm_spike_ratio = 0.0f64;

    let vm_poses: [(&str, WeaponKind, f32, f32, f32); 7] = [
        ("rifle-hip", WeaponKind::Rifle, 0.0, 0.0, 0.0),
        ("rifle-ads", WeaponKind::Rifle, 0.85, 0.0, 0.0),
        ("rifle-reload", WeaponKind::Rifle, 0.0, 0.45, 0.0),
        ("sniper-hip", WeaponKind::Sniper, 0.0, 0.0, 0.0),
        ("pistol-hip", WeaponKind::Pistol, 0.0, 0.0, 0.0),
        ("knife-idle", WeaponKind::Knife, 0.0, 0.0, 0.0),
        ("knife-slash", WeaponKind::Knife, 0.0, 0.0, 0.45),
    ];

    for &light_map in &["arcade", "harbor"] {
        let map = load_embedded_map(light_map)?;
        vm_gpu.renderer.load_map(&vm_gpu.device, &map);
        let cam = CameraView {
            pos: Vec3::new(map.default_spawn.x, map.default_spawn.y + eye_height(0.0), map.default_spawn.z),
            yaw: map.default_spawn.yaw,
            pitch: 0.0,
            fov_deg: 65.0,
        };
        vm_gpu.renderer.set_viewmodel_subpixel_offset(0.0, 0.0);
        let (plate, _) = vm_gpu.render_to_rgba(&cam, &[], None, &[], &vm, None, RenderPreset::Native2K, 1.0);

        for &(pose_name, weapon, ads_blend, reload_progress, slash_progress) in &vm_poses {
            let pose_vm = ViewmodelState {
                visible: true,
                weapon,
                ads_blend,
                bob_phase: 0.0,
                move_speed: 0.0,
                recoil_kick: 0.0,
                reload_progress,
                equip_progress: 1.0,
                slash_progress,
                muzzle_flash: 0.0,
            };
            vm_gpu.renderer.set_viewmodel_subpixel_offset(0.0, 0.0);
            let (img_a, _) = vm_gpu.render_to_rgba(&cam, &[], None, &[], &pose_vm, None, RenderPreset::Native2K, 1.0);
            // Shifting projected screen coordinates by (-0.5, -0.5) matches Three.js setViewOffset(w, h, +0.5, -0.5):
            // pixel (x, y) in img_b samples (x + 0.5, y + 0.5) in img_a, inside the 2×2 cell [i, i+1, i+w, i+w+1].
            vm_gpu.renderer.set_viewmodel_subpixel_offset(-0.5, -0.5);
            let (img_b, _) = vm_gpu.render_to_rgba(&cam, &[], None, &[], &pose_vm, None, RenderPreset::Native2K, 1.0);
            vm_gpu.renderer.set_viewmodel_subpixel_offset(0.0, 0.0);

            // Build foreground luma masks (0 for untouched background pixels, matching sample-viewmodels.mjs)
            let mut luma_a = vec![0.0f32; vm_w * vm_h];
            let mut luma_b = vec![0.0f32; vm_w * vm_h];
            for idx_px in 0..(vm_w * vm_h) {
                let p = idx_px * 4;
                let da = (img_a[p] as i32 - plate[p] as i32).abs()
                    + (img_a[p + 1] as i32 - plate[p + 1] as i32).abs()
                    + (img_a[p + 2] as i32 - plate[p + 2] as i32).abs();
                if da >= 4 {
                    luma_a[idx_px] = display_luma(&img_a, p).max(1.0);
                }
                let db = (img_b[p] as i32 - plate[p] as i32).abs()
                    + (img_b[p + 1] as i32 - plate[p + 1] as i32).abs()
                    + (img_b[p + 2] as i32 - plate[p + 2] as i32).abs();
                if db >= 4 {
                    luma_b[idx_px] = display_luma(&img_b, p).max(1.0);
                }
            }

            let tile_cols = (vm_w + 15) / 16;
            let tile_rows = (vm_h + 15) / 16;
            let mut blocks = vec![0usize; tile_cols * tile_rows];
            let mut samples = 0usize;
            let mut spikes = 0usize;
            let mut peak = 0.0f32;

            for y in 2..(vm_h - 2) {
                for x in 2..(vm_w - 2) {
                    let i = y * vm_w + x;
                    // Check interior of the viewmodel silhouette (ignore 1px background transition edge)
                    if luma_a[i] == 0.0
                        || luma_a[i + 1] == 0.0
                        || luma_a[i + vm_w] == 0.0
                        || luma_a[i + vm_w + 1] == 0.0
                        || luma_b[i] == 0.0
                    {
                        continue;
                    }
                    let hi = luma_a[i]
                        .max(luma_a[i + 1])
                        .max(luma_a[i + vm_w])
                        .max(luma_a[i + vm_w + 1]);
                    let lo = luma_a[i]
                        .min(luma_a[i + 1])
                        .min(luma_a[i + vm_w])
                        .min(luma_a[i + vm_w + 1]);
                    let delta = (luma_b[i] - hi).max(lo - luma_b[i]).max(0.0);
                    samples += 1;
                    peak = peak.max(delta);
                    if delta > 64.0 {
                        spikes += 1;
                        blocks[(y >> 4) * tile_cols + (x >> 4)] += 1;
                    }
                }
            }
            let local = blocks.into_iter().max().unwrap_or(0);
            let ratio = if samples > 0 { spikes as f64 / samples as f64 } else { 1.0 };
            worst_vm_spike_ratio = worst_vm_spike_ratio.max(ratio);
            if samples < 256 || local > 16 || (spikes as f64) > 0.015 * (samples as f64) {
                failures.push(format!(
                    "viewmodel {light_map}/{pose_name}: samples={samples}, spikes={spikes} ({:.2}%), local={local}, peak={peak:.1}",
                    ratio * 100.0
                ));
            }
            viewmodel_rows.push(ViewmodelRow {
                lighting: light_map.into(),
                weapon: weapon.name().into(),
                pose: pose_name.into(),
                samples,
                spikes,
                local,
                peak,
            });
        }
    }

    // -------------------------------------------------------------------------
    // 5. Multi-Preset Resolution Scaling Integrity Gate (OfficeEco2K + MaxFps1080p)
    // -------------------------------------------------------------------------
    let mut preset_checks = 0usize;
    {
        let map = load_embedded_map("harbor")?;
        hi_gpu.renderer.load_map(&hi_gpu.device, &map);
        let cam = CameraView {
            pos: Vec3::new(map.default_spawn.x, map.default_spawn.y + eye_height(0.0), map.default_spawn.z),
            yaw: map.default_spawn.yaw,
            pitch: 0.0,
            fov_deg: 65.0,
        };
        let (native_rgba, _) = hi_gpu.render_to_rgba(&cam, &[], None, &[], &vm, None, RenderPreset::Native2K, 1.0);
        for preset in [RenderPreset::OfficeEco2K, RenderPreset::MaxFps1080p] {
            let (scaled_rgba, stats) = hi_gpu.render_to_rgba(&cam, &[], None, &[], &vm, None, preset, 1.0);
            if stats.visible_triangles == 0 || is_blank_frame(&scaled_rgba) {
                failures.push(format!("preset {:?}: blank or empty frame", preset));
            } else {
                // Verify scaled blit preserves global scene luminance closely (mean diff <= 8 levels)
                let mean_diff: f64 = scaled_rgba
                    .chunks_exact(4)
                    .zip(native_rgba.chunks_exact(4))
                    .map(|(a, b)| (display_luma(a, 0) - display_luma(b, 0)).abs() as f64)
                    .sum::<f64>()
                    / (960.0 * 540.0);
                if !mean_diff.is_finite() || mean_diff > 8.0 {
                    failures.push(format!("preset {:?}: scaled blit drifted from native (mean luma diff {mean_diff:.2} > 8.0)", preset));
                }
            }
            preset_checks += 1;
        }
    }

    let summary = GateSummary {
        adapter,
        comfort_segments: comfort_rows.len(),
        surface_sequences: surface_rows.len(),
        cyber_art_checks: cyber_streets.len() + cyber_actors.len(),
        viewmodel_checks: viewmodel_rows.len(),
        preset_checks,
        worst_comfort,
        worst_surface_peak,
        worst_viewmodel_spike_ratio: worst_vm_spike_ratio,
        cyber_streets,
        cyber_actors,
        viewmodels: viewmodel_rows,
        failures,
    };

    if let Some(dir) = out_dir {
        std::fs::create_dir_all(dir).map_err(|e| format!("create gate dir: {e}"))?;
        let report = serde_json::json!({
            "summary": &summary,
            "comfort": &comfort_rows,
            "surface": &surface_rows,
        });
        std::fs::write(
            dir.join("gate-report.json"),
            serde_json::to_string_pretty(&report).unwrap(),
        )
        .map_err(|e| format!("write gate-report.json: {e}"))?;
    }

    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solid_frame(w: usize, h: usize, r: u8, g: u8, b: u8) -> Vec<u8> {
        let mut out = vec![0u8; w * h * 4];
        for px in out.chunks_exact_mut(4) {
            px[0] = r;
            px[1] = g;
            px[2] = b;
            px[3] = 255;
        }
        out
    }

    #[test]
    fn comfort_metrics_catches_synthetic_strobe_and_fine_lines() {
        let (w, h) = (32, 32);
        // Alternating dark/bright frames must fail repeatedFlashArea & exposureJump
        let frames: Vec<Vec<u8>> = (0..9)
            .map(|i| if i % 2 == 0 { solid_frame(w, h, 20, 20, 20) } else { solid_frame(w, h, 240, 240, 240) })
            .collect();
        let yaws = vec![0.0; 9];
        let m = measure_comfort(&frames, w, h, 65.0, &yaws, 0.0).unwrap();
        assert!(m.repeated_flash_area > 0.9);
        assert!(m.exposure_jump > 0.5);
        assert!(!m.failures().is_empty());

        // 1px vertical high-contrast stripes must fail fineLineArea
        let mut stripe = solid_frame(w, h, 10, 10, 10);
        for y in 0..h {
            for x in (0..w).step_by(2) {
                let p = (y * w + x) * 4;
                stripe[p] = 240;
                stripe[p + 1] = 240;
                stripe[p + 2] = 240;
            }
        }
        let m2 = measure_comfort(&vec![stripe; 9], w, h, 65.0, &yaws, 0.0).unwrap();
        assert!(m2.fine_line_area > 0.8);
        assert!(!m2.failures().is_empty());

        // Calm steady mid-tone frame must pass all 5 metrics cleanly
        let calm = vec![solid_frame(w, h, 110, 120, 130); 9];
        let m3 = measure_comfort(&calm, w, h, 65.0, &yaws, 0.0).unwrap();
        assert!(m3.failures().is_empty(), "{:?}", m3.failures());
    }
}
