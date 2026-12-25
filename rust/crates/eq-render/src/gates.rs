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
pub struct LandmarkVistaMetric {
    pub view: String,
    pub upper_non_sky_ratio: f64,
    pub skyline_contrast: f64,
    pub silhouette_height_frac: f64,
    pub passed: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct ValueHierarchyMetric {
    pub view: String,
    pub p10: f64,
    pub p50: f64,
    pub p95: f64,
    pub dynamic_range: f64,
    pub clipped_white_ratio: f64,
    pub crushed_black_ratio: f64,
    pub passed: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct CombatBandMetric {
    pub view: String,
    pub glare_ratio: f64,
    pub edge_clutter_ratio: f64,
    pub passed: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct GrayscalePairMetric {
    pub view_a: String,
    pub view_b: String,
    pub dissimilarity: f64,
    pub passed: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct AtmosphericDepthMetric {
    pub view: String,
    pub near_contrast: f64,
    pub far_contrast: f64,
    pub near_chroma: f64,
    pub far_chroma: f64,
    pub contrast_attenuation: f64,
    pub chroma_attenuation: f64,
    pub separation_score: f64,
    pub passed: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct PaletteDisciplineMetric {
    pub view: String,
    pub neutral_ratio: f64,
    pub mid_chroma_ratio: f64,
    pub high_accent_ratio: f64,
    pub passed: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct OpenWorldScaleReport {
    pub map: String,
    pub width_m: f64,
    pub depth_m: f64,
    pub area_m2: f64,
    pub width_ratio_vs_max_legacy: f64,
    pub depth_ratio_vs_max_legacy: f64,
    pub area_ratio_vs_max_legacy: f64,
    pub triangles: usize,
    pub gpu_geometry_mb: f64,
    pub chunks: usize,
    pub point_lights: usize,
    pub spawns: usize,
    pub passed: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct CinematicOpenWorldReport {
    pub map: String,
    pub scale: OpenWorldScaleReport,
    pub landmark_visibility: Vec<LandmarkVistaMetric>,
    pub value_hierarchy: Vec<ValueHierarchyMetric>,
    pub combat_band: Vec<CombatBandMetric>,
    pub open_world_actors: Vec<ActorContrastRow>,
    pub grayscale_districts: Vec<String>,
    pub grayscale_wayfinding: Vec<GrayscalePairMetric>,
    pub min_grayscale_dissimilarity: f64,
    pub atmospheric_depth: Vec<AtmosphericDepthMetric>,
    pub palette_discipline: Vec<PaletteDisciplineMetric>,
    pub all_passed: bool,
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
    pub cinematic_open_world: Option<CinematicOpenWorldReport>,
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

#[inline]
fn rgb_saturation_value(r: u8, g: u8, b: u8) -> (f64, f64) {
    let rf = r as f64 / 255.0;
    let gf = g as f64 / 255.0;
    let bf = b as f64 / 255.0;
    let mx = rf.max(gf).max(bf);
    let mn = rf.min(gf).min(bf);
    let sat = if mx > 0.04 { (mx - mn) / mx } else { 0.0 };
    (sat, mx)
}

/// Pillar 1: Landmark Visibility & Triangulation Gate.
/// Compares upper-frame `y ∈ [5%, 45%]` against ground-truth sky plate to measure
/// architectural skyline dominance and silhouette luminance contrast (`ΔY >= 20`).
pub fn measure_landmark_visibility(
    view: &str,
    rgba: &[u8],
    sky_plate: &[u8],
    width: usize,
    height: usize,
) -> LandmarkVistaMetric {
    let y0 = (height as f64 * 0.05) as usize;
    let y1 = ((height as f64 * 0.45) as usize).max(y0 + 1).min(height);
    let x_cen0 = (width as f64 * 0.15) as usize;
    let x_cen1 = (width as f64 * 0.85) as usize;

    let mut upper_total = 0u64;
    let mut non_sky = 0u64;
    let mut contrast_sum = 0.0f64;
    let mut min_arch_y = y1;
    let mut max_arch_y = y0;
    let mut has_central_arch = false;

    for y in y0..y1 {
        for x in 0..width {
            let i = (y * width + x) * 4;
            upper_total += 1;
            let diff = (rgba[i] as i32 - sky_plate[i] as i32).abs()
                + (rgba[i + 1] as i32 - sky_plate[i + 1] as i32).abs()
                + (rgba[i + 2] as i32 - sky_plate[i + 2] as i32).abs();
            if diff >= 12 {
                non_sky += 1;
                contrast_sum += (display_luma(rgba, i) - display_luma(sky_plate, i)).abs() as f64;
                if x >= x_cen0 && x < x_cen1 {
                    has_central_arch = true;
                    min_arch_y = min_arch_y.min(y);
                    max_arch_y = max_arch_y.max(y);
                }
            }
        }
    }

    let upper_non_sky_ratio = non_sky as f64 / upper_total.max(1) as f64;
    let skyline_contrast = if non_sky > 0 { contrast_sum / non_sky as f64 } else { 0.0 };
    let silhouette_height_frac = if has_central_arch && max_arch_y >= min_arch_y {
        (max_arch_y - min_arch_y + 1) as f64 / (y1 - y0).max(1) as f64
    } else {
        0.0
    };
    let passed = upper_non_sky_ratio >= 0.08
        && upper_non_sky_ratio <= 0.90
        && skyline_contrast >= 20.0
        && silhouette_height_frac >= 0.35;

    LandmarkVistaMetric {
        view: view.into(),
        upper_non_sky_ratio,
        skyline_contrast,
        silhouette_height_frac,
        passed,
    }
}

/// Pillar 2: Chiaroscuro Value Hierarchy Gate.
pub fn measure_value_hierarchy(view: &str, rgba: &[u8], width: usize, height: usize) -> ValueHierarchyMetric {
    let n = width * height;
    let mut lumas = Vec::with_capacity(n);
    let mut clipped = 0u64;
    let mut crushed = 0u64;
    for i in 0..n {
        let y = display_luma(rgba, i * 4);
        if y >= 250.0 {
            clipped += 1;
        }
        if y <= 6.0 {
            crushed += 1;
        }
        lumas.push(y);
    }
    lumas.sort_by(|a, b| a.total_cmp(b));
    let pct = |q: f64| -> f64 {
        let idx = ((q * (n.saturating_sub(1)) as f64).round() as usize).min(n.saturating_sub(1));
        lumas[idx] as f64
    };
    let p10 = pct(0.10);
    let p50 = pct(0.50);
    let p95 = pct(0.95);
    let dynamic_range = p95 - p10;
    let clipped_white_ratio = clipped as f64 / n.max(1) as f64;
    let crushed_black_ratio = crushed as f64 / n.max(1) as f64;
    let passed = (12.0..=68.0).contains(&p10)
        && (62.0..=165.0).contains(&p50)
        && (165.0..=248.0).contains(&p95)
        && dynamic_range >= 105.0
        && clipped_white_ratio <= 0.045
        && crushed_black_ratio <= 0.050;

    ValueHierarchyMetric {
        view: view.into(),
        p10,
        p50,
        p95,
        dynamic_range,
        clipped_white_ratio,
        crushed_black_ratio,
        passed,
    }
}

/// Pillar 3a: Combat-Band Quietness Gate (`y ∈ [42%, 66%]`, `x ∈ [18%, 82%]`).
pub fn measure_combat_band(view: &str, rgba: &[u8], width: usize, height: usize) -> CombatBandMetric {
    let y0 = ((height as f64 * 0.42) as usize).max(1);
    let y1 = ((height as f64 * 0.66) as usize).min(height);
    let x0 = ((width as f64 * 0.18) as usize).max(1);
    let x1 = ((width as f64 * 0.82) as usize).min(width);
    let mut belt = 0u64;
    let mut glare = 0u64;
    let mut edges = 0u64;
    for y in y0..y1 {
        for x in x0..x1 {
            let i = (y * width + x) * 4;
            let l = display_luma(rgba, i);
            belt += 1;
            if l > 212.0 {
                glare += 1;
            }
            let gx = (l - display_luma(rgba, i - 4)).abs();
            let gy = (l - display_luma(rgba, i - width * 4)).abs();
            if gx.max(gy) > 42.0 {
                edges += 1;
            }
        }
    }
    let glare_ratio = glare as f64 / belt.max(1) as f64;
    let edge_clutter_ratio = edges as f64 / belt.max(1) as f64;
    let passed = glare_ratio <= 0.035 && edge_clutter_ratio <= 0.12;
    CombatBandMetric {
        view: view.into(),
        glare_ratio,
        edge_clutter_ratio,
        passed,
    }
}

/// Pillar 4: Grayscale Wayfinding Distinctiveness Gate (`MAP-DESIGN.md` §5).
/// Crops out upper sky (`y ∈ [35%, 95%]`), extracts a Z-normalized `24×16` structural
/// luminance block grid + 8-bin edge orientation histogram, and scores pairwise dissimilarity.
#[derive(Clone, Debug)]
pub struct GrayscaleSignature {
    pub grid: [f64; 24 * 16],
    pub edge_hist: [f64; 8],
}

pub fn extract_grayscale_signature(rgba: &[u8], width: usize, height: usize) -> GrayscaleSignature {
    let y0 = (height as f64 * 0.35) as usize;
    let y1 = ((height as f64 * 0.95) as usize).max(y0 + 2).min(height);
    let band_h = (y1 - y0).max(1);

    let mut raw_grid = [0.0f64; 24 * 16];
    let mut counts = [0u64; 24 * 16];
    let mut edge_hist = [0.0f64; 8];
    let mut edge_total = 0.0f64;

    for y in y0..y1 {
        let gy = (((y - y0) * 16) / band_h).min(15);
        for x in 0..width {
            let gx = ((x * 24) / width.max(1)).min(23);
            let i = (y * width + x) * 4;
            let lum = display_luma(rgba, i) as f64 / 255.0;
            let cell = gy * 24 + gx;
            raw_grid[cell] += lum;
            counts[cell] += 1;

            if x > 0 && x + 1 < width && y > y0 && y + 1 < y1 {
                let gx_d = display_luma(rgba, i + 4) as f64 - display_luma(rgba, i - 4) as f64;
                let gy_d = display_luma(rgba, i + width * 4) as f64 - display_luma(rgba, i - width * 4) as f64;
                let mag = gx_d.hypot(gy_d);
                if mag > 4.0 {
                    let mut ang = gy_d.atan2(gx_d);
                    if ang < 0.0 {
                        ang += std::f64::consts::PI;
                    }
                    let bin = ((ang / std::f64::consts::PI) * 8.0).floor() as usize % 8;
                    edge_hist[bin] += mag;
                    edge_total += mag;
                }
            }
        }
    }

    let mut mean = 0.0f64;
    for k in 0..(24 * 16) {
        if counts[k] > 0 {
            raw_grid[k] /= counts[k] as f64;
        }
        mean += raw_grid[k];
    }
    mean /= (24 * 16) as f64;
    let var = raw_grid.iter().map(|&v| (v - mean) * (v - mean)).sum::<f64>() / (24 * 16) as f64;
    let std = var.sqrt().max(0.06);
    let mut grid = [0.0f64; 24 * 16];
    for k in 0..(24 * 16) {
        grid[k] = ((raw_grid[k] - mean) / std).clamp(-3.0, 3.0);
    }

    if edge_total > 1e-6 {
        for b in &mut edge_hist {
            *b /= edge_total;
        }
    }
    GrayscaleSignature { grid, edge_hist }
}

pub fn grayscale_dissimilarity(a: &GrayscaleSignature, b: &GrayscaleSignature) -> f64 {
    let grid_l1 = a
        .grid
        .iter()
        .zip(&b.grid)
        .map(|(&u, &v)| (u - v).abs())
        .sum::<f64>()
        / (24 * 16) as f64;
    let grid_norm = (grid_l1 * 0.5).clamp(0.0, 1.0);
    let hist_tv = 0.5
        * a.edge_hist
            .iter()
            .zip(&b.edge_hist)
            .map(|(&u, &v)| (u - v).abs())
            .sum::<f64>();
    (0.70 * grid_norm + 0.30 * hist_tv).clamp(0.0, 1.0)
}

pub fn measure_grayscale_wayfinding(
    named_frames: &[(&str, &[u8])],
    width: usize,
    height: usize,
) -> (Vec<GrayscalePairMetric>, f64) {
    let sigs: Vec<(&str, GrayscaleSignature)> = named_frames
        .iter()
        .map(|&(name, px)| (name, extract_grayscale_signature(px, width, height)))
        .collect();
    let mut pairs = Vec::new();
    let mut min_d = 1.0f64;
    for i in 0..sigs.len() {
        for j in (i + 1)..sigs.len() {
            let d = grayscale_dissimilarity(&sigs[i].1, &sigs[j].1);
            min_d = min_d.min(d);
            pairs.push(GrayscalePairMetric {
                view_a: sigs[i].0.into(),
                view_b: sigs[j].0.into(),
                dissimilarity: d,
                passed: d >= 0.22,
            });
        }
    }
    (pairs, min_d)
}

/// Pillar 5: Atmospheric Depth Separation Gate.
/// Compares local architectural micro-contrast & chroma between lower-frame foreground
/// (`y ∈ [68%, 95%]`) and upper-mid horizon vista (`y ∈ [28%, 48%]`).
pub fn measure_atmospheric_depth(
    view: &str,
    rgba: &[u8],
    width: usize,
    height: usize,
) -> AtmosphericDepthMetric {
    let band_stats = |y_lo_frac: f64, y_hi_frac: f64| -> (f64, f64) {
        let y0 = ((height as f64 * y_lo_frac) as usize).max(2);
        let y1 = ((height as f64 * y_hi_frac) as usize).min(height.saturating_sub(2));
        let mut grad_sum = 0.0f64;
        let mut sat_sum = 0.0f64;
        let mut count = 0u64;
        for y in y0..y1 {
            for x in 2..(width.saturating_sub(2)) {
                let i = (y * width + x) * 4;
                let l = display_luma(rgba, i) as f64;
                let gx = (l - display_luma(rgba, i - 8) as f64).abs();
                let gy = (l - display_luma(rgba, i - 2 * width * 4) as f64).abs();
                grad_sum += 0.5 * (gx + gy);
                let (s, _) = rgb_saturation_value(rgba[i], rgba[i + 1], rgba[i + 2]);
                sat_sum += s;
                count += 1;
            }
        }
        let n = count.max(1) as f64;
        (grad_sum / n, sat_sum / n)
    };

    let (near_contrast, near_chroma) = band_stats(0.68, 0.95);
    let (far_contrast, far_chroma) = band_stats(0.28, 0.48);
    let contrast_attenuation = (near_contrast - far_contrast) / near_contrast.max(1.0);
    let chroma_attenuation = (near_chroma - far_chroma) / near_chroma.max(0.05);
    let separation_score = contrast_attenuation.max(0.5 * (contrast_attenuation + chroma_attenuation));
    let passed = near_contrast >= 2.0
        && (contrast_attenuation >= 0.08 || (contrast_attenuation > 0.0 && chroma_attenuation >= 0.08));

    AtmosphericDepthMetric {
        view: view.into(),
        near_contrast,
        far_contrast,
        near_chroma,
        far_chroma,
        contrast_attenuation,
        chroma_attenuation,
        separation_score,
        passed,
    }
}

/// Pillar 6: 60-30-10 Chromatic Palette Discipline Gate.
pub fn measure_palette_discipline(
    view: &str,
    rgba: &[u8],
    width: usize,
    height: usize,
) -> PaletteDisciplineMetric {
    let n = width * height;
    let mut neutral = 0u64;
    let mut mid = 0u64;
    let mut high = 0u64;
    for i in 0..n {
        let p = i * 4;
        let (s, _) = rgb_saturation_value(rgba[p], rgba[p + 1], rgba[p + 2]);
        if s < 0.35 {
            neutral += 1;
        } else if s <= 0.72 {
            mid += 1;
        } else {
            high += 1;
        }
    }
    let nf = n.max(1) as f64;
    let neutral_ratio = neutral as f64 / nf;
    let mid_chroma_ratio = mid as f64 / nf;
    let high_accent_ratio = high as f64 / nf;
    let passed = (0.40..=0.90).contains(&neutral_ratio)
        && (0.08..=0.52).contains(&mid_chroma_ratio)
        && high_accent_ratio <= 0.12;
    PaletteDisciplineMetric {
        view: view.into(),
        neutral_ratio,
        mid_chroma_ratio,
        high_accent_ratio,
        passed,
    }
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
        "solstice" => &[
            ("plaza_west", -22.5, 0.0, half),
            ("plaza_east", 22.5, 0.0, -half),
            ("bastion_retaining", -10.0, -26.5, 0.0),
            ("quay_west", -22.5, 42.0, half),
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
    measure_actor_contrast_with_thresh(pixels, plate, width, height, distance, 24.0)
}

fn measure_actor_contrast_with_thresh(
    pixels: &[u8],
    plate: &[u8],
    width: usize,
    height: usize,
    distance: f32,
    luma_thresh: f32,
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
            if delta >= luma_thresh {
                distinct += 1;
            }
            if y < head_y_limit {
                head += 1;
                if delta >= luma_thresh {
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

    // -------------------------------------------------------------------------
    // 6. 6-Pillar Deterministic Cinematic Open-World Aesthetic Gate Suite (solstice @ 960×540)
    // -------------------------------------------------------------------------
    let cinematic_open_world = if DISTRICT_IDS.contains(&"solstice") {
        let legacy_ids = ["arcade", "cyber", "harbor", "ridge", "ruins", "garden"];
        let mut max_w = 0.0f64;
        let mut max_d = 0.0f64;
        let mut max_area = 0.0f64;
        for lid in legacy_ids {
            let lm = load_embedded_map(lid)?;
            let lw = (lm.bounds.max_x - lm.bounds.min_x) as f64;
            let ld = (lm.bounds.max_z - lm.bounds.min_z) as f64;
            max_w = max_w.max(lw);
            max_d = max_d.max(ld);
            max_area = max_area.max(lw * ld);
        }

        let sol = load_embedded_map("solstice")?;
        hi_gpu.renderer.load_map(&hi_gpu.device, &sol);
        hi_gpu.renderer.set_diag_mode(0);
        hi_gpu.renderer.set_festival_twilight(0.0);
        hi_gpu.renderer.set_sky_only(false);

        let w_m = (sol.bounds.max_x - sol.bounds.min_x) as f64;
        let d_m = (sol.bounds.max_z - sol.bounds.min_z) as f64;
        let area_m2 = w_m * d_m;
        let w_ratio = w_m / max_w.max(1.0);
        let d_ratio = d_m / max_d.max(1.0);
        let area_ratio = area_m2 / max_area.max(1.0);
        let tris = sol.total_triangles();
        let gpu_mb = sol.gpu_geometry_bytes() as f64 / 1_048_576.0;
        let scale_passed = w_ratio >= 2.0
            && d_ratio >= 2.0
            && area_ratio >= 4.0
            && tris <= 235_000
            && gpu_mb < 10.0;
        if !scale_passed {
            failures.push(format!(
                "solstice scale/budget gate failed: {w_m:.1}x{d_m:.1}m ({area_ratio:.2}x area), {tris} tris, {gpu_mb:.2} MB"
            ));
        }
        let scale_report = OpenWorldScaleReport {
            map: "solstice".into(),
            width_m: w_m,
            depth_m: d_m,
            area_m2,
            width_ratio_vs_max_legacy: w_ratio,
            depth_ratio_vs_max_legacy: d_ratio,
            area_ratio_vs_max_legacy: area_ratio,
            triangles: tris,
            gpu_geometry_mb: (gpu_mb * 100.0).round() / 100.0,
            chunks: sol.chunks.len(),
            point_lights: sol.point_lights.len(),
            spawns: sol.spawns.len(),
            passed: scale_passed,
        };

        let render_shot = |gpu: &mut HeadlessRenderer, cam: &CameraView| -> Vec<u8> {
            let (rgba, _) = gpu.render_to_rgba(cam, &[], None, &[], &vm, None, RenderPreset::Native2K, 1.0);
            rgba
        };

        // Hero Vista & Elevated Viaduct Overlook
        let hero_cam = CameraView {
            pos: Vec3::new(sol.vista.x, sol.vista.y, sol.vista.z),
            yaw: sol.vista.yaw,
            pitch: sol.vista.pitch,
            fov_deg: 65.0,
        };
        let hero_rgba = render_shot(&mut hi_gpu, &hero_cam);
        let viaduct_cam = CameraView {
            pos: Vec3::new(18.0, 8.55, 9.75),
            yaw: 0.42,
            pitch: -0.06,
            fov_deg: 65.0,
        };
        let viaduct_rgba = render_shot(&mut hi_gpu, &viaduct_cam);
        let lane_cam = CameraView {
            pos: Vec3::new(sol.lane.x, sol.lane.y, sol.lane.z),
            yaw: sol.lane.yaw,
            pitch: 0.0,
            fov_deg: 65.0,
        };
        let lane_rgba = render_shot(&mut hi_gpu, &lane_cam);

        // Save hero + twilight + live shader diagnostic lens proofs if out_dir is set
        if let Some(dir) = out_dir {
            let _ = std::fs::create_dir_all(dir);
            let _ = hi_gpu.save_png(&dir.join("solstice-hero-vista.png"), &hero_rgba);
            let _ = hi_gpu.save_png(&dir.join("solstice-viaduct-overlook.png"), &viaduct_rgba);
            hi_gpu.renderer.set_festival_twilight(1.0);
            let tw_rgba = render_shot(&mut hi_gpu, &hero_cam);
            let _ = hi_gpu.save_png(&dir.join("solstice-twilight-festival.png"), &tw_rgba);
            hi_gpu.renderer.set_festival_twilight(0.0);
            for mode in 1..=4u32 {
                hi_gpu.renderer.set_diag_mode(mode);
                let diag_rgba = render_shot(&mut hi_gpu, &hero_cam);
                let _ = hi_gpu.save_png(&dir.join(format!("solstice-diag-lens-{mode}.png")), &diag_rgba);
            }
            hi_gpu.renderer.set_diag_mode(0);
        }

        // Pillar 1: Landmark Visibility & Triangulation Gate (4 perimeter arrival vistas looking at Astrolabe Tower)
        let perimeter_views: [(&str, CameraView); 4] = [
            ("south_quay", CameraView { pos: Vec3::new(0.0, 2.3, 57.5), yaw: 0.0, pitch: 0.14, fov_deg: 65.0 }),
            ("west_salt", CameraView { pos: Vec3::new(-53.0, 4.826, -2.0), yaw: -1.27, pitch: 0.16, fov_deg: 65.0 }),
            ("east_drydock", CameraView { pos: Vec3::new(53.0, 4.826, 14.0), yaw: 1.028, pitch: 0.16, fov_deg: 65.0 }),
            ("north_bastion", CameraView { pos: Vec3::new(0.0, 4.826, -53.5), yaw: PI, pitch: 0.28, fov_deg: 65.0 }),
        ];
        let mut landmark_visibility = Vec::with_capacity(4);
        let mut perim_frames: Vec<(&str, Vec<u8>)> = Vec::with_capacity(4);
        for (name, cam) in &perimeter_views {
            hi_gpu.renderer.set_sky_only(false);
            let full_rgba = render_shot(&mut hi_gpu, cam);
            hi_gpu.renderer.set_sky_only(true);
            let sky_rgba = render_shot(&mut hi_gpu, cam);
            hi_gpu.renderer.set_sky_only(false);
            let m = measure_landmark_visibility(name, &full_rgba, &sky_rgba, 960, 540);
            if !m.passed {
                failures.push(format!(
                    "solstice landmark {name}: upperArch={:.1}% (8..90%), skylineΔY={:.1} (>=20), hSpan={:.1}% (>=35%)",
                    m.upper_non_sky_ratio * 100.0,
                    m.skyline_contrast,
                    m.silhouette_height_frac * 100.0
                ));
            }
            landmark_visibility.push(m);
            perim_frames.push((name, full_rgba));
        }

        // Pillar 4: Grayscale Wayfinding Distinctiveness Gate (4 district interiors)
        let district_views: [(&str, CameraView); 4] = [
            ("tidal_quay", CameraView { pos: Vec3::new(13.5, 1.626, 42.0), yaw: 0.62, pitch: -0.06, fov_deg: 65.0 }),
            ("salt_alleys", CameraView { pos: Vec3::new(-41.5, 1.626, 18.0), yaw: 0.18, pitch: -0.02, fov_deg: 65.0 }),
            ("drydock_foundry", CameraView { pos: Vec3::new(32.5, 1.626, 22.0), yaw: -0.52, pitch: 0.02, fov_deg: 65.0 }),
            ("north_bastion", CameraView { pos: Vec3::new(-16.0, 4.826, -42.0), yaw: -0.82, pitch: -0.04, fov_deg: 65.0 }),
        ];
        let mut district_frames: Vec<(&str, Vec<u8>)> = Vec::with_capacity(4);
        for (name, cam) in &district_views {
            let rgba = render_shot(&mut hi_gpu, cam);
            if let Some(dir) = out_dir {
                let _ = hi_gpu.save_png(&dir.join(format!("solstice-district-{name}.png")), &rgba);
            }
            district_frames.push((name, rgba));
        }
        let named_refs: Vec<(&str, &[u8])> = district_frames.iter().map(|(n, b)| (*n, b.as_slice())).collect();
        let (grayscale_wayfinding, min_grayscale_dissimilarity) =
            measure_grayscale_wayfinding(&named_refs, 960, 540);
        for pair in &grayscale_wayfinding {
            if !pair.passed {
                failures.push(format!(
                    "solstice grayscale wayfinding {}/{}: dissimilarity={:.3} < 0.220",
                    pair.view_a, pair.view_b, pair.dissimilarity
                ));
            }
        }

        // Pillar 2: Chiaroscuro Value Hierarchy Gate (Hero Vista + Open District Vistas)
        let mut value_hierarchy = Vec::new();
        for &(name, px) in &[
            ("hero_vista", hero_rgba.as_slice()),
            ("south_quay", perim_frames[0].1.as_slice()),
            ("drydock_foundry", district_frames[2].1.as_slice()),
            ("north_bastion", district_frames[3].1.as_slice()),
        ] {
            let m = measure_value_hierarchy(name, px, 960, 540);
            if !m.passed {
                failures.push(format!(
                    "solstice value hierarchy {name}: P10={:.1} [12..68], P50={:.1} [62..165], P95={:.1} [165..248], DR={:.1} (>=105), clipW={:.2}% (<=4.5%), crushB={:.2}% (<=5.0%)",
                    m.p10,
                    m.p50,
                    m.p95,
                    m.dynamic_range,
                    m.clipped_white_ratio * 100.0,
                    m.crushed_black_ratio * 100.0
                ));
            }
            value_hierarchy.push(m);
        }

        // Pillar 3a: Combat-Band Quietness Gate (Main Lane, Hero Vista, Tidal Quay)
        let mut combat_band = Vec::new();
        for &(name, px) in &[
            ("main_lane", lane_rgba.as_slice()),
            ("hero_vista", hero_rgba.as_slice()),
            ("tidal_quay", district_frames[0].1.as_slice()),
        ] {
            let m = measure_combat_band(name, px, 960, 540);
            if !m.passed {
                failures.push(format!(
                    "solstice combat-band {name}: glare={:.2}% (<=3.5%), edges={:.2}% (<=12.0%)",
                    m.glare_ratio * 100.0,
                    m.edge_clutter_ratio * 100.0
                ));
            }
            combat_band.push(m);
        }

        // Pillar 3b: Open-World Actor Readability Gate (Near 5.0m, Mid 16.0m, Long 30.0m)
        let actor_cam = CameraView {
            pos: Vec3::new(-16.5, 1.626, 26.0),
            yaw: 0.0,
            pitch: 0.0,
            fov_deg: 65.0,
        };
        let actor_plate = render_shot(&mut hi_gpu, &actor_cam);
        let mut open_world_actors = Vec::with_capacity(3);
        for &(view_name, dist, appearance) in &[
            ("near", 5.0f32, 0u8),
            ("mid", 16.0f32, 1u8),
            ("long_open_world", 30.0f32, 2u8),
        ] {
            let target = ActorSnapshot {
                id: "solstice-gate-bot".into(),
                name: "GateBot".into(),
                is_bot: true,
                alive: true,
                staged: false,
                appearance,
                x: -16.5,
                y: 0.0,
                z: 26.0 - dist,
                vx: 0.0,
                vz: 0.0,
                yaw: PI,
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
                &actor_cam,
                &[target],
                None,
                &[],
                &vm,
                None,
                RenderPreset::Native2K,
                1.0,
            );
            let (area, head_area, body_contrast, head_contrast) =
                measure_actor_contrast_with_thresh(&pixels, &actor_plate, 960, 540, dist, 22.0);
            if !(0.28..=1.35).contains(&area)
                || !(0.030..=0.32).contains(&head_area)
                || body_contrast < 0.50
                || head_contrast < 0.50
            {
                failures.push(format!(
                    "solstice actor {view_name} ({dist}m): area={area:.3}, headArea={head_area:.3}, bodyC={:.1}% (>=50%), headC={:.1}% (>=50%)",
                    body_contrast * 100.0,
                    head_contrast * 100.0
                ));
            }
            open_world_actors.push(ActorContrastRow {
                map: "solstice".into(),
                view: view_name.into(),
                distance: dist,
                area,
                head_area,
                body_contrast,
                head_contrast,
            });
        }

        // Pillar 5: Atmospheric Depth Separation Gate (Hero Vista + Elevated Viaduct Overlook)
        let mut atmospheric_depth = Vec::new();
        for &(name, px) in &[
            ("hero_vista", hero_rgba.as_slice()),
            ("viaduct_overlook", viaduct_rgba.as_slice()),
        ] {
            let m = measure_atmospheric_depth(name, px, 960, 540);
            if !m.passed {
                failures.push(format!(
                    "solstice atmospheric depth {name}: nearC={:.2}, farC={:.2}, attenC={:.1}%, nearS={:.3}, farS={:.3}, attenS={:.1}%",
                    m.near_contrast,
                    m.far_contrast,
                    m.contrast_attenuation * 100.0,
                    m.near_chroma,
                    m.far_chroma,
                    m.chroma_attenuation * 100.0
                ));
            }
            atmospheric_depth.push(m);
        }

        // Pillar 6: 60-30-10 Chromatic Palette Discipline Gate
        let mut palette_discipline = Vec::new();
        for &(name, px) in &[
            ("hero_vista", hero_rgba.as_slice()),
            ("tidal_quay", district_frames[0].1.as_slice()),
            ("salt_alleys", district_frames[1].1.as_slice()),
            ("drydock_foundry", district_frames[2].1.as_slice()),
            ("north_bastion", district_frames[3].1.as_slice()),
        ] {
            let m = measure_palette_discipline(name, px, 960, 540);
            if !m.passed {
                failures.push(format!(
                    "solstice palette discipline {name}: neutral={:.1}% [40..90%], mid={:.1}% [8..52%], accent={:.1}% (<=12%)",
                    m.neutral_ratio * 100.0,
                    m.mid_chroma_ratio * 100.0,
                    m.high_accent_ratio * 100.0
                ));
            }
            palette_discipline.push(m);
        }

        let all_passed = scale_report.passed
            && landmark_visibility.iter().all(|v| v.passed)
            && value_hierarchy.iter().all(|v| v.passed)
            && combat_band.iter().all(|v| v.passed)
            && open_world_actors.iter().all(|a| a.body_contrast >= 0.50 && a.head_contrast >= 0.50)
            && grayscale_wayfinding.iter().all(|p| p.passed)
            && atmospheric_depth.iter().all(|a| a.passed)
            && palette_discipline.iter().all(|p| p.passed);

        Some(CinematicOpenWorldReport {
            map: "solstice".into(),
            scale: scale_report,
            landmark_visibility,
            value_hierarchy,
            combat_band,
            open_world_actors,
            grayscale_districts: district_views.iter().map(|(n, _)| (*n).to_string()).collect(),
            grayscale_wayfinding,
            min_grayscale_dissimilarity,
            atmospheric_depth,
            palette_discipline,
            all_passed,
        })
    } else {
        None
    };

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
        cinematic_open_world,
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

    #[test]
    fn cinematic_open_world_gates_catch_anti_gaming_counterexamples() {
        let (w, h) = (96, 54);

        // 1. Washed-out flat gray frame MUST FAIL Value Hierarchy, Palette Discipline, and Atmospheric Depth
        let flat_gray = solid_frame(w, h, 128, 128, 128);
        let vh_flat = measure_value_hierarchy("flat", &flat_gray, w, h);
        assert!(!vh_flat.passed && vh_flat.dynamic_range < 1.0, "flat gray must fail Value Hierarchy");
        let pd_flat = measure_palette_discipline("flat", &flat_gray, w, h);
        assert!(!pd_flat.passed, "monochrome gray must fail 60-30-10 Palette Discipline");
        let ad_flat = measure_atmospheric_depth("flat", &flat_gray, w, h);
        assert!(!ad_flat.passed, "flat gray must fail Atmospheric Depth");

        // 2. Neon RGB soup MUST FAIL 60-30-10 Palette Discipline
        let neon = solid_frame(w, h, 255, 0, 220);
        let pd_neon = measure_palette_discipline("neon", &neon, w, h);
        assert!(!pd_neon.passed && pd_neon.high_accent_ratio > 0.99, "neon RGB soup must fail Palette Discipline");

        // 3. Disciplined 60-30-10 Mediterranean synthetic frame PASSES Palette Discipline & Value Hierarchy
        let mut cinema = vec![0u8; w * h * 4];
        for y in 0..h {
            for x in 0..w {
                let p = (y * w + x) * 4;
                let (r, g, b) = if y < h / 5 {
                    (205, 196, 175) // sunlit limestone highlight (neutral S~0.15, Y~197)
                } else if y < (h * 55) / 100 {
                    (145, 132, 114) // warm travertine midtone (neutral S~0.21, Y~134)
                } else if y < (h * 80) / 100 {
                    (178, 118, 78)  // terracotta / ochre district chroma (S~0.56)
                } else if x < w / 16 {
                    (242, 112, 22)  // small amber beacon accent (S~0.91, <5%)
                } else {
                    (46, 42, 38)    // grounded shadow (P10 ~ 42)
                };
                cinema[p] = r;
                cinema[p + 1] = g;
                cinema[p + 2] = b;
                cinema[p + 3] = 255;
            }
        }
        let vh_ok = measure_value_hierarchy("cinema", &cinema, w, h);
        assert!(vh_ok.passed, "well-balanced chiaroscuro frame should pass: {vh_ok:?}");
        let pd_ok = measure_palette_discipline("cinema", &cinema, w, h);
        assert!(pd_ok.passed, "60-30-10 Mediterranean frame should pass: {pd_ok:?}");

        // 4. Landmark visibility: empty sky fails; contrasting tower silhouette in upper frame passes
        let sky = solid_frame(w, h, 140, 175, 220);
        let lv_empty = measure_landmark_visibility("empty", &sky, &sky, w, h);
        assert!(!lv_empty.passed, "empty sky must fail Landmark Visibility");
        let mut with_tower = sky.clone();
        for y in (h / 10)..(h / 2) {
            for x in (w * 35 / 100)..(w * 65 / 100) {
                let p = (y * w + x) * 4;
                with_tower[p] = 72;
                with_tower[p + 1] = 58;
                with_tower[p + 2] = 44;
            }
        }
        let lv_ok = measure_landmark_visibility("tower", &with_tower, &sky, w, h);
        assert!(lv_ok.passed, "contrasting landmark tower should pass: {lv_ok:?}");

        // 5. Combat-band quietness: blinding white glare & noisy checkerboard fail; calm midtone passes
        let glare_frame = solid_frame(w, h, 245, 245, 245);
        assert!(!measure_combat_band("glare", &glare_frame, w, h).passed);
        let calm_belt = solid_frame(w, h, 115, 110, 102);
        assert!(measure_combat_band("calm", &calm_belt, w, h).passed);

        // 6. Grayscale wayfinding: identical frames & exposure-scaled copies MUST FAIL; distinct layouts PASS
        let mut d1 = solid_frame(w, h, 120, 120, 120);
        let mut d2 = solid_frame(w, h, 120, 120, 120);
        let mut d1_darker = solid_frame(w, h, 80, 80, 80);
        for y in 0..h {
            for x in 0..w {
                let p = (y * w + x) * 4;
                // d1: strong vertical piers on left half
                let v1 = if x < w / 2 && (x / 6) % 2 == 0 { 200u8 } else { 65u8 };
                d1[p] = v1; d1[p + 1] = v1; d1[p + 2] = v1;
                let v1d = (v1 as f32 * 0.7) as u8;
                d1_darker[p] = v1d; d1_darker[p + 1] = v1d; d1_darker[p + 2] = v1d;
                // d2: strong horizontal stepped terraces on right half
                let v2 = if y > h / 2 && (y / 4) % 2 == 0 { 210u8 } else { 55u8 };
                d2[p] = v2; d2[p + 1] = v2; d2[p + 2] = v2;
            }
        }
        let (_, min_dup) = measure_grayscale_wayfinding(&[("a", &d1), ("b", &d1)], w, h);
        assert!(min_dup < 0.01, "identical frames must fail grayscale wayfinding");
        let (_, min_scaled) = measure_grayscale_wayfinding(&[("a", &d1), ("b", &d1_darker)], w, h);
        assert!(min_scaled < 0.05, "exposure-scaled duplicate must fail grayscale wayfinding, got {min_scaled}");
        let (_, min_distinct) = measure_grayscale_wayfinding(&[("a", &d1), ("b", &d2)], w, h);
        assert!(min_distinct >= 0.22, "distinct district layouts should pass grayscale wayfinding, got {min_distinct}");

        // 7. Atmospheric depth: textured foreground + hazy soft far band passes; inverted fails
        let mut depth_ok = solid_frame(w, h, 150, 155, 165);
        for y in (h * 68 / 100)..h {
            for x in 0..w {
                let p = (y * w + x) * 4;
                let v = if ((x / 3) + (y / 3)) % 2 == 0 { 190u8 } else { 90u8 };
                depth_ok[p] = v;
                depth_ok[p + 1] = (v as f32 * 0.85) as u8;
                depth_ok[p + 2] = (v as f32 * 0.65) as u8;
            }
        }
        assert!(measure_atmospheric_depth("ok", &depth_ok, w, h).passed);
        let mut depth_inv = solid_frame(w, h, 130, 130, 130);
        for y in (h * 28 / 100)..(h * 48 / 100) {
            for x in 0..w {
                let p = (y * w + x) * 4;
                let v = if ((x / 3) + (y / 3)) % 2 == 0 { 220u8 } else { 40u8 };
                depth_inv[p] = v; depth_inv[p + 1] = v; depth_inv[p + 2] = v;
            }
        }
        assert!(!measure_atmospheric_depth("inverted", &depth_inv, w, h).passed);
    }
}
