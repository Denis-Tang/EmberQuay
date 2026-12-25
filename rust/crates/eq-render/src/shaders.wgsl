// Ultra-lightweight single-pass Forward WGSL shaders for Ember Quay (2K @ office iGPU).
// Zero runtime shadow maps, zero GTAO pass, zero planar reflection pass.
// Supports up to 12 real district PointLights, hue-preserving neon emissives,
// fwidth-antialiased micro-grain & skyscraper curtain-wall windows, actor
// readability rim lighting, and optional resolution-scaled scene blit.

struct FrameUniforms {
    view_proj: mat4x4<f32>,
    inv_view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,           // xyz = eye, w = time
    sun_dir: vec4<f32>,              // xyz = normalized sun dir, w = sun_intensity
    sun_color: vec4<f32>,            // rgb = sun color, w = is_cyber
    hemi_sky: vec4<f32>,             // rgb = sky fill, w = hemi_intensity
    hemi_ground: vec4<f32>,          // rgb = ground fill, w = detail_strength
    fog_color: vec4<f32>,            // rgb = fog color, w = fog_density
    fog_params: vec4<f32>,           // x = near, y = far, z = muzzle_intensity, w = exposure
    sky_zenith: vec4<f32>,           // rgb, w = viewport_width
    sky_horizon: vec4<f32>,          // rgb, w = viewport_height
    sky_ground: vec4<f32>,           // rgb, w = is_open_world
    accent_color: vec4<f32>,         // rgb = cyber reflection / bounce tint
    muzzle_pos: vec4<f32>,           // xyz = dynamic point light (muzzle flash), w = num_point_lights
    diag_params: vec4<f32>,          // x = diag_mode (0..4), y = festival_twilight (0..1), z = 0, w = 0
    light_pos_range: array<vec4<f32>, 12>, // xyz = world pos, w = range
    light_col_int: array<vec4<f32>, 12>,   // rgb = linear color, w = intensity
};

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
@group(0) @binding(1) var grain_tex: texture_2d<f32>;
@group(0) @binding(2) var grain_samp: sampler;

// -----------------------------------------------------------------------------
// Tone mapping, color & diagnostic lens helpers
// -----------------------------------------------------------------------------
fn aces_filmic(x: vec3<f32>) -> vec3<f32> {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn srgb_to_linear(c: vec3<f32>) -> vec3<f32> {
    return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);
}

fn linear_to_srgb(c: vec3<f32>) -> vec3<f32> {
    let x = clamp(c, vec3<f32>(0.0), vec3<f32>(1.0));
    let lo = x * 12.92;
    let hi = 1.055 * pow(max(x, vec3<f32>(1e-5)), vec3<f32>(1.0 / 2.4)) - 0.055;
    return select(hi, lo, x <= vec3<f32>(0.0031308));
}

fn encode_output(c: vec3<f32>) -> vec3<f32> {
    return select(c, linear_to_srgb(c), frame.diag_params.z > 0.5);
}

fn hash21(p: vec2<f32>) -> f32 {
    let q = fract(p * vec2<f32>(123.34, 456.21));
    let r = q + dot(q, q + 45.32);
    return fract(r.x * r.y);
}

fn eval_sky(dir: vec3<f32>) -> vec3<f32> {
    let v = dir.y;
    let is_cyber = frame.sun_color.w > 0.5;
    let tw = clamp(frame.diag_params.y, 0.0, 1.0);
    var zen = srgb_to_linear(frame.sky_zenith.rgb);
    var hor = srgb_to_linear(frame.sky_horizon.rgb);
    var grd = srgb_to_linear(frame.sky_ground.rgb);
    var sun_rgb = srgb_to_linear(frame.sun_color.rgb);
    if (tw > 0.001) {
        zen = mix(zen, srgb_to_linear(vec3<f32>(0.08, 0.10, 0.27)), tw * 0.88);
        hor = mix(hor, srgb_to_linear(vec3<f32>(0.94, 0.49, 0.23)), tw * 0.78);
        grd = mix(grd, srgb_to_linear(vec3<f32>(0.11, 0.09, 0.17)), tw * 0.78);
        sun_rgb = mix(sun_rgb, srgb_to_linear(vec3<f32>(1.0, 0.58, 0.22)), tw * 0.78);
    }
    let sun = normalize(frame.sun_dir.xyz);

    var col: vec3<f32>;
    if (v >= 0.0) {
        let k = select(2.6, 4.6, is_cyber);
        let t = 1.0 - exp(-k * v);
        col = mix(hor, zen, t);
        let az = atan2(dir.z, dir.x);
        let cloud = sin(az * 5.0 + v * 9.0 + frame.camera_pos.w * 0.02) * cos(v * 18.0 - az * 3.0);
        let band = exp(-pow((v - 0.24) / 0.18, 2.0));
        if (is_cyber) {
            col *= 1.0 - 0.18 * max(cloud, 0.0) * band;
            let glow = exp(-v * 5.2) * 0.28;
            col += srgb_to_linear(frame.accent_color.rgb) * glow * (0.5 + 0.5 * cos(az * 2.0 - 0.7));
            // Preserve authentic rose/magenta horizon wash on Arcade while keeping Tideworks magenta-free
            let is_arcade_sky = frame.sky_horizon.b > frame.sky_horizon.g;
            let warm_band = exp(-v * 3.8) * select(0.18, 0.68, is_arcade_sky) * (0.62 + 0.38 * cos(az + 1.57));
            let rose_col = select(hor, vec3<f32>(0.98, 0.08, 0.36), is_arcade_sky);
            col += rose_col * warm_band;
        } else {
            let cloud_tint = mix(vec3<f32>(0.96, 0.94, 0.90), vec3<f32>(0.96, 0.56, 0.34), tw * 0.72);
            col = mix(col, cloud_tint, max(cloud, 0.0) * band * 0.26);
            if (tw > 0.001) {
                let dusk_glow = exp(-v * 4.4) * tw * 0.24;
                col += srgb_to_linear(vec3<f32>(0.98, 0.44, 0.18)) * dusk_glow;
            }
        }
        let sdot = max(dot(dir, sun), 0.0);
        let aureole = pow(sdot, 12.0) * 0.25 + pow(sdot, 180.0) * 1.15;
        col += sun_rgb * aureole * select(1.0, 0.35, is_cyber);
    } else {
        let t = min(1.0, -v * 5.0);
        col = mix(hor, grd, t);
    }
    return col;
}

/// Real-Time Aesthetic Gate Diagnostic Lens (zero extra render passes!).
/// `y255` and `y_grad` are precomputed in uniform fragment control flow.
fn apply_diag_lens(
    mapped: vec3<f32>,
    clip_xy: vec2<f32>,
    dist: f32,
    is_sky: bool,
    y255: f32,
    y_grad: f32,
) -> vec3<f32> {
    let mode = u32(frame.diag_params.x + 0.5);
    if (mode == 0u) {
        return mapped;
    }
    let gray_srgb = clamp(y255 / 255.0, 0.0, 1.0);
    let gray_lin = srgb_to_linear(vec3<f32>(gray_srgb));
    if (mode == 1u) {
        // Mode 1: Grayscale Value & Wayfinding Mode (MAP-DESIGN.md §5 luminance-only check)
        return gray_lin;
    }
    if (mode == 2u) {
        // Mode 2: Luminance & Glare Heatmap (P10 cobalt shadows, calm emerald/amber midtones, Y>212 magenta glare)
        var heat: vec3<f32>;
        if (y255 < 42.0) {
            heat = mix(vec3<f32>(0.04, 0.12, 0.62), vec3<f32>(0.08, 0.34, 0.90), y255 / 42.0);
        } else if (y255 < 105.0) {
            heat = mix(vec3<f32>(0.08, 0.34, 0.90), vec3<f32>(0.12, 0.72, 0.50), (y255 - 42.0) / 63.0);
        } else if (y255 < 168.0) {
            heat = mix(vec3<f32>(0.12, 0.72, 0.50), vec3<f32>(0.92, 0.76, 0.22), (y255 - 105.0) / 63.0);
        } else if (y255 <= 212.0) {
            heat = mix(vec3<f32>(0.92, 0.76, 0.22), vec3<f32>(0.98, 0.48, 0.14), (y255 - 168.0) / 44.0);
        } else {
            heat = vec3<f32>(1.0, 0.06, 0.68);
        }
        return mix(srgb_to_linear(heat), gray_lin, 0.16);
    }
    if (mode == 3u) {
        // Mode 3: Combat-Band Quietness Overlay (central belt y∈[42%,66%], x∈[18%,82%] + luminance gradient edges)
        let vw = max(frame.sky_zenith.w, 1.0);
        let vh = max(frame.sky_horizon.w, 1.0);
        let su = clip_xy.x / vw;
        let sv = clip_xy.y / vh;
        let in_belt = su >= 0.18 && su <= 0.82 && sv >= 0.42 && sv <= 0.66;
        let border_x = (abs(su - 0.18) < 2.2 / vw || abs(su - 0.82) < 2.2 / vw) && sv >= 0.42 && sv <= 0.66;
        let border_y = (abs(sv - 0.42) < 2.2 / vh || abs(sv - 0.66) < 2.2 / vh) && su >= 0.18 && su <= 0.82;
        if (border_x || border_y) {
            return srgb_to_linear(vec3<f32>(0.18, 0.94, 0.98));
        }
        if (!in_belt) {
            let outside_edge = smoothstep(32.0, 68.0, y_grad);
            return mix(gray_lin * 0.36, srgb_to_linear(vec3<f32>(0.24, 0.44, 0.56)), outside_edge * 0.45);
        }
        var belt_col = mix(mapped, srgb_to_linear(vec3<f32>(0.12, 0.56, 0.48)), 0.24);
        if (y255 > 212.0) {
            belt_col = srgb_to_linear(vec3<f32>(1.0, 0.06, 0.66));
        } else if (y_grad > 42.0) {
            belt_col = srgb_to_linear(vec3<f32>(1.0, 0.54, 0.08));
        }
        return belt_col;
    }
    // Mode 4: Open-World Depth & Aerial Perspective Bands (Near <18m, Mid 18..55m, Far 55..125m, Vista >125m)
    if (is_sky) {
        return mix(mapped, srgb_to_linear(vec3<f32>(0.16, 0.18, 0.32)), 0.55);
    }
    var band_srgb: vec3<f32>;
    if (dist < 18.0) {
        band_srgb = vec3<f32>(0.96, 0.64, 0.24);
    } else if (dist < 55.0) {
        band_srgb = vec3<f32>(0.18, 0.78, 0.58);
    } else if (dist < 125.0) {
        band_srgb = vec3<f32>(0.22, 0.54, 0.94);
    } else {
        band_srgb = vec3<f32>(0.58, 0.36, 0.88);
    }
    let contour = select(
        0.0,
        1.0,
        abs(dist - 18.0) < 0.35 || abs(dist - 55.0) < 0.65 || abs(dist - 125.0) < 1.2,
    );
    let tinted = mix(mapped, srgb_to_linear(band_srgb) * (0.28 + 0.92 * gray_lin), 0.62);
    return mix(tinted, srgb_to_linear(vec3<f32>(0.98, 0.96, 0.90)), contour * 0.75);
}

// -----------------------------------------------------------------------------
// 1. Procedural Sky Dome (1 draw call, 3 vertices, full-screen triangle at z=1)
// -----------------------------------------------------------------------------
struct SkyOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) ndc: vec2<f32>,
};

@vertex
fn vs_sky(@builtin(vertex_index) vid: u32) -> SkyOut {
    var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0),
    );
    let p = pos[vid];
    var out: SkyOut;
    out.clip_pos = vec4<f32>(p, 0.99999, 1.0);
    out.ndc = p;
    return out;
}

@fragment
fn fs_sky(in: SkyOut) -> @location(0) vec4<f32> {
    let world_far = frame.inv_view_proj * vec4<f32>(in.ndc, 1.0, 1.0);
    let dir = normalize(world_far.xyz / world_far.w - frame.camera_pos.xyz);
    let mapped = aces_filmic(eval_sky(dir) * frame.fog_params.w);
    let y255 = dot(linear_to_srgb(mapped), vec3<f32>(0.2126, 0.7152, 0.0722)) * 255.0;
    let y_grad = max(abs(dpdx(y255)), abs(dpdy(y255)));
    let col = apply_diag_lens(mapped, in.clip_pos.xy, 999.0, true, y255, y_grad);
    return vec4<f32>(encode_output(col), 1.0);
}

// -----------------------------------------------------------------------------
// 2. Ultra-Light Baked World & Dynamic Actor Forward Pass
// -----------------------------------------------------------------------------
struct WorldIn {
    @location(0) pos: vec3<f32>,
    @location(1) normal_flags: vec4<u32>, // signed-biased normal + material flags
    @location(2) color_rough: vec4<f32>,  // unorm8x4: sRGB albedo + roughness
    @location(3) light_meta: vec4<f32>,   // unorm8x4: sun_vis/em_boost, ao, metalness, sky_vis
};

struct WorldOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) color: vec3<f32>,
    @location(3) light_data: vec4<f32>,   // sun_vis/em_boost, ao, roughness, metalness
    @location(4) sky_flags: vec2<f32>,    // x = sky_vis, y = flags as float
};

fn decode_snorm_u8(v: u32) -> f32 {
    let s = select(i32(v), i32(v) - 256, v >= 128u);
    return clamp(f32(s) / 127.0, -1.0, 1.0);
}

@vertex
fn vs_world(in: WorldIn) -> WorldOut {
    let n = normalize(vec3<f32>(
        decode_snorm_u8(in.normal_flags.x),
        decode_snorm_u8(in.normal_flags.y),
        decode_snorm_u8(in.normal_flags.z),
    ));
    var out: WorldOut;
    out.clip_pos = frame.view_proj * vec4<f32>(in.pos, 1.0);
    out.world_pos = in.pos;
    out.normal = n;
    out.color = srgb_to_linear(in.color_rough.rgb);
    out.light_data = vec4<f32>(
        in.light_meta.x,
        in.light_meta.y,
        in.color_rough.w,
        in.light_meta.z,
    );
    out.sky_flags = vec2<f32>(in.light_meta.w, f32(in.normal_flags.w));
    return out;
}

@fragment
fn fs_world(in: WorldOut) -> @location(0) vec4<f32> {
    let flags = u32(in.sky_flags.y + 0.5);
    let is_emissive = (flags & 1u) != 0u;
    let is_wet = (flags & 2u) != 0u;
    let is_metal = (flags & 4u) != 0u;
    let is_water = (flags & 8u) != 0u;
    let is_glass = (flags & 16u) != 0u;
    let is_foliage = (flags & 32u) != 0u;
    let is_curtain = (flags & 64u) != 0u;
    let is_actor = (flags & 128u) != 0u;

    let is_cyber = frame.sun_color.w > 0.5;
    let is_open_world = frame.sky_ground.w > 0.5;
    let tw = clamp(frame.diag_params.y, 0.0, 1.0);

    let to_eye = frame.camera_pos.xyz - in.world_pos;
    let dist = length(to_eye);
    let view_dir = to_eye / max(dist, 0.0001);
    let n = normalize(in.normal);

    // Analytic UV projection + screen-space derivative AA (prevents shimmer on turning!)
    let an = abs(n);
    let world_uv = select(
        select(in.world_pos.xy, in.world_pos.zy, an.x > an.z),
        in.world_pos.xz,
        an.y > 0.65,
    );
    let uv_rate = max(length(dpdx(world_uv)), length(dpdy(world_uv)));
    let aa_fade = 1.0 - smoothstep(0.14, 0.45, uv_rate);

    var lit: vec3<f32>;
    if (is_emissive) {
        // Hue-preserving vivid emissive neon/lamps (never clips colorful neon into bland white!)
        let em_boost = clamp(in.light_data.x * 4.0, 0.55, 2.15);
        let luma_em = dot(in.color, vec3<f32>(0.2126, 0.7152, 0.0722));
        let sat_guard = mix(1.30, 0.80, smoothstep(0.45, 0.92, luma_em));
        let tw_em = mix(1.0, 1.38, tw);
        lit = in.color * (0.64 + em_boost * 0.50) * sat_guard * tw_em;
    } else if (is_curtain) {
        // Occupied cyberpunk skyscraper curtain walls (zero extra textures, fwidth-antialiased!)
        let cw_uv = vec2<f32>(
            select(in.world_pos.x, in.world_pos.z, an.x > an.z) * 0.45,
            in.world_pos.y * 0.34,
        );
        let cw_rate = max(length(dpdx(cw_uv)), length(dpdy(cw_uv)));
        let win_aa = (1.0 - smoothstep(0.16, 0.44, cw_rate)) * smoothstep(0.4, 0.9, 1.0 - abs(n.y));
        let cell = floor(cw_uv);
        let local = fract(cw_uv);
        let h = hash21(cell);
        let h2 = hash21(cell + vec2<f32>(17.3, 9.1));
        let pane = smoothstep(0.08, 0.16, local.x) * (1.0 - smoothstep(0.84, 0.92, local.x))
                 * smoothstep(0.14, 0.24, local.y) * (1.0 - smoothstep(0.82, 0.90, local.y));
        let occupied = step(0.68, h);
        let win_tint = select(
            select(vec3<f32>(0.36, 0.78, 0.96), vec3<f32>(0.96, 0.20, 0.58), h2 > 0.46),
            vec3<f32>(0.95, 0.68, 0.42),
            h2 > 0.78,
        );
        let fres = pow(1.0 - max(dot(view_dir, n), 0.0), 2.5);
        let sky_refl = eval_sky(reflect(-view_dir, n)) * (0.28 + 0.46 * fres);
        lit = in.color * (1.42 + 0.48 * fres)
            + sky_refl
            + win_tint * (pane * occupied * 0.85 * win_aa);
    } else {
        // Distance & derivative-antialiased single micro-grain lookup for crisp 2K tactility
        let grain = textureSample(grain_tex, grain_samp, world_uv * 0.75).rg;
        let detail_fade = (1.0 - smoothstep(10.0, 34.0, dist)) * aa_fade * frame.hemi_ground.w;
        let near_grain_boost = select(1.0, 1.0 + 0.58 * (1.0 - smoothstep(5.0, 20.0, dist)), is_open_world && !is_actor);
        let micro_scale = select(0.22 * near_grain_boost, 0.06, is_actor);
        let micro_mod = 1.0 + (grain.x - 0.5) * micro_scale * detail_fade
                            + (grain.y - 0.5) * (micro_scale * 0.70) * detail_fade;

        let albedo = in.color * micro_mod;
        let sun_vis = in.light_data.x;
        let ao = in.light_data.y;
        let rough = clamp(in.light_data.z + (0.5 - grain.x) * 0.06 * detail_fade, 0.22, 0.98);
        let metal = in.light_data.w;
        let sky_vis = in.sky_flags.x;

        let sun_dir = normalize(frame.sun_dir.xyz);
        let raw_ndl = dot(n, sun_dir);
        let ndl = max(raw_ndl, 0.0);
        var sun_rgb_lin = srgb_to_linear(frame.sun_color.rgb);
        var sun_int = frame.sun_dir.w;
        var hemi_sky_lin = srgb_to_linear(frame.hemi_sky.rgb);
        var hemi_grd_lin = srgb_to_linear(frame.hemi_ground.rgb);
        var hemi_int = frame.hemi_sky.w;
        if (tw > 0.001) {
            sun_rgb_lin = mix(sun_rgb_lin, srgb_to_linear(vec3<f32>(1.0, 0.56, 0.22)), tw * 0.78);
            sun_int *= 1.0 - tw * 0.44;
            hemi_sky_lin = mix(hemi_sky_lin, srgb_to_linear(vec3<f32>(0.22, 0.26, 0.52)), tw * 0.76);
            hemi_grd_lin = mix(hemi_grd_lin, srgb_to_linear(vec3<f32>(0.20, 0.16, 0.22)), tw * 0.65);
            hemi_int *= 1.0 - tw * 0.34;
        }
        let sun_col = sun_rgb_lin * (sun_int * 0.33);

        // Hemisphere ambient weighted by offline-baked crevice AO + sky visibility
        let hemi_mix = n.y * 0.5 + 0.5;
        let hemi = mix(
            hemi_grd_lin,
            hemi_sky_lin * sky_vis,
            hemi_mix,
        ) * (hemi_int * 0.38);

        // Authentic district bounce light (cityLight.arcade.bounce = 0xfa70be pink; others use accent)
        let is_arcade_bounce = is_cyber && frame.sky_horizon.b > frame.sky_horizon.g;
        let bounce_tint = select(
            srgb_to_linear(frame.accent_color.rgb),
            vec3<f32>(0.95, 0.16, 0.52),
            is_arcade_bounce,
        );
        let bounce_dir = normalize(vec3<f32>(-sun_dir.x, 0.32, -sun_dir.z));
        let bounce = max(dot(n, bounce_dir), 0.0) * select(0.18, 0.26, is_arcade_bounce) * bounce_tint;

        // Specular AA: clamp effective gloss with surface derivative so turning never sparkles
        let rough_aa = clamp(rough + uv_rate * 0.35, 0.24, 0.98);
        let half_v = normalize(sun_dir + view_dir);
        let ndh = max(dot(n, half_v), 0.0);
        let spec_pow = mix(72.0, 6.0, rough_aa * rough_aa);
        let base_spec_strength = mix(0.05, 0.58, metal) * (1.0 - rough_aa * 0.72);
        let spec_strength = select(base_spec_strength, 0.016, is_foliage && is_open_world);
        let spec = pow(ndh, spec_pow) * spec_strength * sun_vis * ndl;

        let diff_color = albedo * (1.0 - metal * 0.62);
        let spec_color = mix(vec3<f32>(1.0), albedo, metal);

        // Soft wrap diffuse for open-world painterly foliage (keeps legacy maps 100% baseline!)
        let eff_ndl = select(ndl, clamp((raw_ndl + 0.34) / 1.34, 0.0, 1.0), is_foliage && is_open_world);

        lit = diff_color * (hemi * ao + sun_col * eff_ndl * sun_vis + bounce * ao)
            + spec_color * sun_col * spec;

        // Subtle sunlit subsurface warmth on foliage canopies (olive/cypress painterly backlight)
        if (is_foliage && is_open_world) {
            let sss_dir = normalize(sun_dir + n * 0.35);
            let sss = pow(clamp(dot(view_dir, -sss_dir), 0.0, 1.0), 3.0) * (0.28 + 0.52 * sun_vis) * ao;
            lit += (albedo * vec3<f32>(0.88, 0.96, 0.42)) * sun_col * (sss * 0.48);
        }

        // Real static district PointLights (neon magenta/cyan in arcade, amber/teal turbine in cyber,
        // warm lanterns in harbor, Ritual Beacons & Drydock Forges in solstice; 0 overhead when 0!)
        let num_lights = min(u32(frame.muzzle_pos.w + 0.5), 12u);
        let tw_light_boost = mix(1.0, 1.9, tw);
        var point_spill = vec3<f32>(0.0);
        for (var li = 0u; li < num_lights; li = li + 1u) {
            let lpr = frame.light_pos_range[li];
            let lci = frame.light_col_int[li];
            let lv = lpr.xyz - in.world_pos;
            let d2 = dot(lv, lv);
            let r2 = lpr.w * lpr.w;
            if (d2 < r2) {
                let inv_d = inverseSqrt(max(d2, 0.04));
                let ldir = lv * inv_d;
                let ndl_p = max(dot(n, ldir), 0.0);
                // Smooth window falloff matching Three.js physically-based PointLight
                let ratio = d2 / r2;
                let win = max(0.0, 1.0 - ratio * ratio);
                let att = (win * win) / (d2 + 1.15);
                let l_col = select(lci.rgb, lci.rgb * vec3<f32>(1.16, 0.96, 0.72), tw > 0.001);
                let l_energy = l_col * (lci.w * tw_light_boost * 0.058 * att);
                let wrap = max((dot(n, ldir) + 0.28) / 1.28, 0.0);
                point_spill += l_energy * (wrap * 0.85 + ndl_p * 0.25);
                if (is_wet || is_metal || is_actor) {
                    let ph = normalize(ldir + view_dir);
                    let pspec = pow(max(dot(n, ph), 0.0), mix(36.0, 8.0, rough_aa)) * (1.0 - rough_aa * 0.65);
                    lit += spec_color * l_energy * (pspec * select(0.32, 0.55, is_wet));
                }
            }
        }
        lit += diff_color * point_spill * (0.45 + 0.55 * ao);

        // Dynamic muzzle flash illumination
        if (frame.fog_params.z > 0.01) {
            let md = frame.muzzle_pos.xyz - in.world_pos;
            let mdist2 = dot(md, md) + 0.35;
            let mndl = max(dot(n, normalize(md)), 0.0);
            lit += diff_color * vec3<f32>(1.0, 0.76, 0.42) * (frame.fog_params.z * mndl / mdist2);
        }

        // Fast analytical puddle / water / glass / metallic environment reflection
        if (is_wet || is_water || is_glass || is_metal) {
            let refl = reflect(-view_dir, n);
            let fresnel = pow(1.0 - max(dot(view_dir, n), 0.0), 3.0);
            let env = eval_sky(refl);
            if (is_wet) {
                let basin = textureSample(grain_tex, grain_samp, in.world_pos.xz * 0.032 + vec2<f32>(0.17, 0.31)).g;
                let ripple = textureSample(grain_tex, grain_samp, in.world_pos.xz * 0.085).r;
                let puddle = smoothstep(0.44, 0.70, basin * 0.80 + ripple * 0.20) * smoothstep(0.65, 0.95, n.y);
                let wet_amt = puddle * (0.10 + 0.34 * fresnel);
                let sheen = env * 0.40 + srgb_to_linear(frame.accent_color.rgb) * (0.06 + 0.14 * fresnel) + point_spill * 0.32;
                lit = mix(lit * (1.0 - puddle * 0.26), sheen, wet_amt);
            } else if (is_water && is_open_world) {
                // Fwidth-antialiased multi-frequency wind-ripple normal perturbation + sky Fresnel + golden sun glint
                let wt = frame.camera_pos.w;
                let wp = in.world_pos.xz;
                let water_aa = (1.0 - smoothstep(0.06, 0.24, uv_rate)) * (1.0 - smoothstep(24.0, 125.0, dist));
                let p1 = wp.x * 0.50 + wp.y * 0.32 + wt * 0.38;
                let p2 = wp.x * 0.94 - wp.y * 0.72 - wt * 0.46;
                let dh_dx = (cos(p1) * 0.018 + cos(p2) * 0.013) * water_aa;
                let dh_dz = (cos(p1) * 0.012 - cos(p2) * 0.010) * water_aa;
                let wn = normalize(n + vec3<f32>(-dh_dx, 0.0, -dh_dz) * smoothstep(0.6, 0.95, n.y));
                let w_refl = reflect(-view_dir, wn);
                let w_fres = pow(1.0 - max(dot(view_dir, wn), 0.0), 3.0);
                let w_env = eval_sky(vec3<f32>(w_refl.x, max(w_refl.y, 0.02), w_refl.z));
                let w_half = normalize(sun_dir + view_dir);
                let glint = pow(max(dot(wn, w_half), 0.0), 26.0) * (0.20 + 0.28 * w_fres) * sun_vis * (1.0 - smoothstep(0.18, 0.48, uv_rate));
                let deep_water = lit * mix(0.84, 1.0, w_fres);
                lit = mix(deep_water, w_env, 0.20 + 0.56 * w_fres) + sun_col * (glint * 0.72);
            } else if (is_water || is_glass) {
                lit = mix(lit, env, 0.16 + 0.54 * fresnel);
            } else if (is_metal) {
                lit += env * albedo * (0.07 + 0.20 * fresnel) * (1.0 - rough_aa);
            }
        }

        // Crisp tactical character readability boost & subtle Fresnel rim (ensures clean silhouette contrast!)
        if (is_actor) {
            let rim = pow(1.0 - max(dot(view_dir, n), 0.0), 2.4);
            let rim_col = select(vec3<f32>(0.42, 0.52, 0.64), vec3<f32>(0.78, 0.86, 0.96), is_cyber);
            let key_lift = select(0.10, 0.28, is_cyber);
            lit = lit * (1.0 + key_lift) + albedo * (key_lift * 0.55) + rim_col * (rim * select(0.18, 0.34, is_cyber));
        }
    }

    // Distance fog matching district atmosphere (linear or Exp2; slightly reduced on actors for mid/far readability)
    var fog_col = srgb_to_linear(frame.fog_color.rgb);
    if (tw > 0.001) {
        fog_col = mix(fog_col, srgb_to_linear(vec3<f32>(0.34, 0.24, 0.35)), tw * 0.74);
    }
    var fog_f = 0.0;
    if (frame.fog_params.y > frame.fog_params.x && frame.fog_params.y > 0.1) {
        fog_f = clamp((dist - frame.fog_params.x) / (frame.fog_params.y - frame.fog_params.x), 0.0, 1.0);
    } else if (frame.fog_color.w > 0.0) {
        let fd = dist * frame.fog_color.w;
        fog_f = 1.0 - exp(-(fd * fd));
    }
    // Open-world atmospheric aerial perspective: warm sun-aligned Mie horizon haze for dist > 28m
    if (is_open_world && !is_cyber && dist > 28.0) {
        let ray_dir = -view_dir;
        let sun_align = max(dot(ray_dir, normalize(frame.sun_dir.xyz)), 0.0);
        let mie = pow(sun_align, 5.0) * 0.42 + pow(sun_align, 2.0) * 0.14;
        let horizon_band = exp(-max(ray_dir.y, 0.0) * 4.2);
        let far_t = smoothstep(28.0, 165.0, dist);
        let warm_horizon = srgb_to_linear(frame.sky_horizon.rgb) * 0.58 + srgb_to_linear(frame.sun_color.rgb) * 0.36;
        fog_col = mix(fog_col, warm_horizon, clamp(mie * horizon_band * far_t, 0.0, 0.65));
        let aerial_min = smoothstep(30.0, 185.0, dist) * 0.42;
        fog_f = max(fog_f, aerial_min);
    }
    let actor_fog = select(0.58, 0.26, is_open_world);
    let fog_scale = select(
        select(select(1.0, actor_fog, is_actor), 0.56, is_curtain),
        0.35,
        is_emissive,
    );
    lit = mix(lit, fog_col, clamp(fog_f * fog_scale, 0.0, 0.90));

    let mapped = aces_filmic(lit * frame.fog_params.w);
    let y255 = dot(linear_to_srgb(mapped), vec3<f32>(0.2126, 0.7152, 0.0722)) * 255.0;
    let y_grad = max(abs(dpdx(y255)), abs(dpdy(y255)));
    let final_col = apply_diag_lens(mapped, in.clip_pos.xy, dist, false, y255, y_grad);
    return vec4<f32>(encode_output(final_col), 1.0);
}

// -----------------------------------------------------------------------------
// 3. First-Person Viewmodel Shader (clean rim + key studio lighting)
// -----------------------------------------------------------------------------
struct VmUniforms {
    view_proj: mat4x4<f32>,
    model: mat4x4<f32>,
    rim_color: vec4<f32>, // rgb + muzzle_glow
};
@group(1) @binding(0) var<uniform> vm: VmUniforms;

@vertex
fn vs_viewmodel(in: WorldIn) -> WorldOut {
    let world_p = vm.model * vec4<f32>(in.pos, 1.0);
    let raw_n = vec3<f32>(
        decode_snorm_u8(in.normal_flags.x),
        decode_snorm_u8(in.normal_flags.y),
        decode_snorm_u8(in.normal_flags.z),
    );
    let n = normalize((vm.model * vec4<f32>(raw_n, 0.0)).xyz);
    var out: WorldOut;
    out.clip_pos = vm.view_proj * world_p;
    out.world_pos = world_p.xyz;
    out.normal = n;
    out.color = srgb_to_linear(in.color_rough.rgb);
    out.light_data = vec4<f32>(1.0, in.light_meta.y, in.color_rough.w, in.light_meta.z);
    out.sky_flags = vec2<f32>(1.0, f32(in.normal_flags.w));
    return out;
}

@fragment
fn fs_viewmodel(in: WorldOut) -> @location(0) vec4<f32> {
    let flags = u32(in.sky_flags.y + 0.5);
    if ((flags & 1u) != 0u) {
        return vec4<f32>(encode_output(aces_filmic(in.color * 1.9)), 1.0);
    }
    let n = normalize(in.normal);
    let view_dir = normalize(-in.world_pos);
    let key_dir = normalize(vec3<f32>(-0.48, 0.80, 0.36));
    let rim_dir = normalize(vec3<f32>(0.68, 0.34, -0.64));
    let n_rate = max(length(dpdx(n)), length(dpdy(n)));
    let rough = clamp(in.light_data.z + n_rate * 0.42, 0.24, 0.96);
    let metal = in.light_data.w;
    let ao = in.light_data.y;

    let key_ndl = max(dot(n, key_dir), 0.0);
    let rim_ndl = max(dot(n, rim_dir), 0.0);
    let hemi = mix(vec3<f32>(0.20, 0.22, 0.26), vec3<f32>(0.56, 0.62, 0.72), n.y * 0.5 + 0.5);
    let half_v = normalize(key_dir + view_dir);
    let spec = pow(max(dot(n, half_v), 0.0), mix(88.0, 10.0, rough)) * mix(0.08, 0.88, metal);
    let fresnel = pow(1.0 - max(dot(view_dir, n), 0.0), 3.0);

    let diff_col = in.color * (1.0 - metal * 0.58);
    let spec_col = mix(vec3<f32>(1.0), in.color, metal);
    var lit = diff_col * (hemi * 0.60 * ao + vec3<f32>(1.0, 0.95, 0.88) * key_ndl * 0.95 * ao + srgb_to_linear(vm.rim_color.rgb) * rim_ndl * 0.42)
        + spec_col * (spec * 0.88 + fresnel * 0.26 * (vec3<f32>(0.55) + srgb_to_linear(vm.rim_color.rgb)));
    lit += in.color * vec3<f32>(1.0, 0.72, 0.35) * vm.rim_color.w * 0.72;
    return vec4<f32>(encode_output(aces_filmic(lit * 1.08)), 1.0);
}

// -----------------------------------------------------------------------------
// 4. Optional Linear Scene Blit (used ONLY for Eco/1080p scaling; Native 2K skips!)
// -----------------------------------------------------------------------------
@group(0) @binding(0) var blit_tex: texture_2d<f32>;
@group(0) @binding(1) var blit_samp: sampler;

struct BlitOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_blit(@builtin(vertex_index) vid: u32) -> BlitOut {
    var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0),
    );
    let p = pos[vid];
    var out: BlitOut;
    out.clip_pos = vec4<f32>(p, 0.0, 1.0);
    out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    return out;
}

@fragment
fn fs_blit(in: BlitOut) -> @location(0) vec4<f32> {
    return textureSample(blit_tex, blit_samp, in.uv);
}

// -----------------------------------------------------------------------------
// 5. Crisp 2D HUD & UI Overlay Batch Shader (1 draw call at native 2K!)
// -----------------------------------------------------------------------------
struct HudIn {
    @location(0) pos: vec2<f32>,   // NDC [-1, 1]
    @location(1) color: vec4<f32>, // RGBA linear/srgb UI tint
};

struct HudOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) color: vec4<f32>,
};

@vertex
fn vs_hud(in: HudIn) -> HudOut {
    var out: HudOut;
    out.clip_pos = vec4<f32>(in.pos, 0.0, 1.0);
    out.color = in.color;
    return out;
}

@fragment
fn fs_hud(in: HudOut) -> @location(0) vec4<f32> {
    return in.color;
}
