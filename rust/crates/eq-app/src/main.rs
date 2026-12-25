//! Ember Quay Ultra-Light Rust Desktop Executable (`ember-quay-rs`).
//!
//! Runs natively on Windows (DX12/Vulkan/DX11), Linux (Vulkan/GL), and macOS (Metal)
//! targeting native 2K (2560×1440) @ 60–120+ FPS on thin-and-light office laptops.
//!
//! CLI Modes:
//!   ember-quay-rs                           — Launch interactive desktop game
//!   ember-quay-rs --map=harbor --join=ws://... — Join a LAN match directly
//!   ember-quay-rs --server --port=4174      — Run dedicated 60 Hz LAN + Web WASM host
//!   ember-quay-rs --smoke --out=DIR         — Silent offscreen 2K verification of all 6 maps
//!   ember-quay-rs --bench --map=harbor --size=2560x1440 --frames=60 — Headless 2K benchmark

#![cfg(not(target_arch = "wasm32"))]

use ember_quay_web::lan_client::NativeLanClient;
use ember_quay_web::session::GameSession;
use eq_assets::{load_embedded_map, DISTRICT_IDS};
use eq_core::bots::BotDifficulty;
use eq_core::collision::eye_height;
use eq_core::match_sim::{MatchConfig, MatchSim};
use eq_core::protocol::PlayerInput;
use eq_core::weapons::WeaponKind;
use eq_render::{CameraView, HeadlessRenderer, RenderPreset, ViewmodelState, WorldRenderer};
use eq_server::{start_server, RunningServer, ServerOptions};
use glam::Vec3;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;
use winit::application::ApplicationHandler;
use winit::dpi::PhysicalSize;
use winit::event::{DeviceEvent, ElementState, KeyEvent, MouseButton, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop};
use winit::keyboard::{KeyCode, PhysicalKey};
use winit::window::{CursorGrabMode, Fullscreen, Window, WindowId};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();

    if args.iter().any(|a| a == "--help" || a == "-h") {
        println!(
            "Ember Quay Rust Ultra-Light 2K Edition\n\
             Usage:\n\
               ember-quay-rs [--map=arcade|cyber|harbor|ridge|ruins|garden|solstice] [--join=ws://HOST:4174/ws]\n\
               ember-quay-rs --server [--host=0.0.0.0] [--port=4174] [--map=solstice] [--bots=6]\n\
               ember-quay-rs --smoke --out=DIR [--size=2560x1440]\n\
               ember-quay-rs --gate [--out=DIR]\n\
               ember-quay-rs --bench [--map=solstice] [--size=2560x1440] [--frames=60]"
        );
        return;
    }

    if args.iter().any(|a| a == "--server") {
        run_dedicated_server(&args);
        return;
    }

    if args.iter().any(|a| a == "--smoke") {
        if let Err(e) = run_headless_smoke(&args) {
            eprintln!("SMOKE FAILED: {e}");
            std::process::exit(1);
        }
        return;
    }

    if args.iter().any(|a| a == "--gate") {
        if let Err(e) = run_headless_gates(&args) {
            eprintln!("DETERMINISTIC GATE FAILED:\n{e}");
            std::process::exit(1);
        }
        return;
    }

    if args.iter().any(|a| a == "--bench") {
        if let Err(e) = run_headless_bench(&args) {
            eprintln!("BENCH FAILED: {e}");
            std::process::exit(1);
        }
        return;
    }

    run_desktop_window(&args);
}

fn arg_val<'a>(args: &'a [String], prefix: &str) -> Option<&'a str> {
    args.iter().find_map(|a| a.strip_prefix(prefix))
}

fn parse_size(s: Option<&str>, default: (u32, u32)) -> (u32, u32) {
    if let Some(raw) = s {
        let mut parts = raw.split('x');
        if let (Some(w), Some(h)) = (parts.next(), parts.next()) {
            if let (Ok(w), Ok(h)) = (w.parse::<u32>(), h.parse::<u32>()) {
                return (w.max(64), h.max(64));
            }
        }
    }
    default
}

fn run_dedicated_server(args: &[String]) {
    let mut opts = ServerOptions::default();
    if let Some(h) = arg_val(args, "--host=") {
        opts.host = h.to_string();
    }
    if let Some(p) = arg_val(args, "--port=").and_then(|v| v.parse().ok()) {
        opts.port = p;
    }
    if let Some(m) = arg_val(args, "--map=") {
        opts.initial_map = m.to_string();
    }
    if let Some(b) = arg_val(args, "--bots=").and_then(|v| v.parse().ok()) {
        opts.bot_count = b;
    }
    if let Some(w) = arg_val(args, "--web=") {
        opts.web_dir = Some(PathBuf::from(w));
    }
    let srv = start_server(opts).expect("failed to start LAN server");
    println!("=== Ember Quay Rust Dev Server (60 Hz) ===");
    println!("Browser Join (Zero Install): {}", srv.browser_url());
    println!("Native Client WebSocket    : {}", srv.ws_url());
    loop {
        std::thread::sleep(std::time::Duration::from_secs(3600));
    }
}

/// Completely silent, windowless, zero-pointer-lock 2K verification across ALL embedded maps.
fn run_headless_smoke(args: &[String]) -> Result<(), String> {
    let out_dir = PathBuf::from(arg_val(args, "--out=").unwrap_or(".cache/rust-smoke"));
    let (width, height) = parse_size(arg_val(args, "--size="), (2560, 1440));
    std::fs::create_dir_all(&out_dir).map_err(|e| format!("create out dir: {e}"))?;

    let first_map = load_embedded_map(DISTRICT_IDS[0])?;
    let mut headless = HeadlessRenderer::new(width, height, &first_map)?;
    println!(
        "SMOKE: adapter={} size={}x{} maps={}",
        headless.adapter_name,
        width,
        height,
        DISTRICT_IDS.len()
    );

    let mut reports = Vec::new();
    for (idx, &id) in DISTRICT_IDS.iter().enumerate() {
        let t_load = Instant::now();
        let map = load_embedded_map(id)?;
        let load_ms = t_load.elapsed().as_secs_f64() * 1000.0;
        if idx > 0 {
            headless.renderer.load_map(&headless.device, &map);
        }

        // Run 2 seconds of live 6-bot combat simulation
        let mut sim = MatchSim::from_map(
            &map,
            MatchConfig {
                bot_count: 6,
                bot_difficulty: BotDifficulty::Standard,
                ..Default::default()
            },
        );
        sim.add_human("player", "SmokeBot", 0, WeaponKind::Rifle, true);
        let t_sim = Instant::now();
        for step in 0..120 {
            sim.push_input(
                "player",
                PlayerInput {
                    seq: step + 1,
                    yaw: map.default_spawn.yaw,
                    pitch: 0.0,
                    weapon: WeaponKind::Rifle,
                    forward: step < 45,
                    fire: step == 60,
                    active: true,
                    ..Default::default()
                },
            );
            let _ = sim.step(1.0 / 60.0);
        }
        let sim_step_ms = (t_sim.elapsed().as_secs_f64() * 1000.0) / 120.0;

        let actors = sim.snapshot();
        let me = actors.iter().find(|a| a.id == "player").unwrap();
        let cam = CameraView {
            pos: Vec3::new(me.x, me.y + eye_height(me.crouch), me.z),
            yaw: me.yaw,
            pitch: 0.04,
            fov_deg: 65.0,
        };
        let vm = ViewmodelState {
            visible: true,
            weapon: WeaponKind::Rifle,
            ads_blend: 0.0,
            bob_phase: 0.0,
            move_speed: 2.0,
            recoil_kick: 0.0,
            reload_progress: 0.0,
            equip_progress: 1.0,
            slash_progress: 0.0,
            muzzle_flash: 0.0,
        };
        let (_, warm_stats) = headless.render_to_rgba(
            &cam,
            &actors,
            Some("player"),
            &[],
            &vm,
            None,
            RenderPreset::Native2K,
            2.0,
        );
        let adapter_label = headless.adapter_name.clone();
        let hud = eq_render::hud::HudState {
            playing: true,
            paused: false,
            menu_title: "EMBER QUAY",
            map_id: &map.id,
            map_name: &map.name_en,
            hp: me.hp,
            shield: me.shield,
            weapon: me.weapon,
            ammo: me.ammo,
            reserve: me.reserve,
            reloading: false,
            reload_frac: 0.0,
            scoped: false,
            crosshair_enemy: false,
            crosshair_spread: 0.0,
            hit_flash: 0.0,
            headshot_flash: false,
            damage_flash: 0.0,
            remaining_s: sim.remaining_seconds(),
            kills: me.kills,
            deaths: me.deaths,
            streak: 0,
            streak_flash: 0.0,
            kill_feed: &[],
            bounds: &map.bounds,
            blocks: &map.blocks,
            actors: &actors,
            self_id: "player",
            fps: 120.0,
            frame_ms: 8.3,
            draw_calls: warm_stats.draw_calls + 1,
            triangles: warm_stats.visible_triangles,
            adapter_label: &adapter_label,
            bot_count: 6,
            bot_diff: "STANDARD",
            lan_status: "SMOKE",
            quality_label: RenderPreset::Native2K.label(),
            sensitivity: 1.0,
            muted: true,
            web_shell_overlay: false,
            tour_mode: false,
        };

        let t_render = Instant::now();
        let (rgba, stats) = headless.render_to_rgba(
            &cam,
            &actors,
            Some("player"),
            &[],
            &vm,
            Some(&hud),
            RenderPreset::Native2K,
            2.0,
        );
        let render_ms = t_render.elapsed().as_secs_f64() * 1000.0;

        // Verify frame is non-blank with genuine visual contrast
        let mut luma_sum = 0.0_f64;
        let mut luma_sq = 0.0_f64;
        let samples = (width * height) as usize;
        for px in rgba.chunks_exact(4) {
            let y = 0.2126 * px[0] as f64 + 0.7152 * px[1] as f64 + 0.0722 * px[2] as f64;
            luma_sum += y;
            luma_sq += y * y;
        }
        let mean_luma = luma_sum / samples as f64;
        let std_luma = (luma_sq / samples as f64 - mean_luma * mean_luma).max(0.0).sqrt();
        if std_luma < 8.0 {
            return Err(format!("{id}: rendered image appears flat/blank (std_luma={std_luma:.2})"));
        }

        let png_path = out_dir.join(format!("{id}-{width}x{height}.png"));
        headless.save_png(&png_path, &rgba)?;

        println!(
            "  PASS {:8} | load {:5.1}ms | sim {:5.3}ms/tick | render {:6.1}ms | {:2} DC | {:5} vis tris ({}/{}) | GPU {:.2} MB | luma {:.1}±{:.1}",
            id,
            load_ms,
            sim_step_ms,
            render_ms,
            stats.draw_calls,
            stats.visible_triangles,
            stats.visible_chunks,
            stats.total_chunks,
            map.gpu_geometry_bytes() as f64 / 1_048_576.0,
            mean_luma,
            std_luma
        );
        reports.push(serde_json::json!({
            "map": id,
            "layoutVersion": map.layout_version,
            "loadMs": (load_ms * 10.0).round() / 10.0,
            "simStepMs": (sim_step_ms * 1000.0).round() / 1000.0,
            "renderReadbackMs": (render_ms * 10.0).round() / 10.0,
            "drawCalls": stats.draw_calls,
            "visibleTriangles": stats.visible_triangles,
            "totalMapTriangles": map.total_triangles(),
            "visibleChunks": stats.visible_chunks,
            "totalChunks": stats.total_chunks,
            "gpuGeometryMB": (map.gpu_geometry_bytes() as f64 / 1_048_576.0 * 100.0).round() / 100.0,
            "meanLuma": (mean_luma * 10.0).round() / 10.0,
            "stdLuma": (std_luma * 10.0).round() / 10.0,
            "screenshot": png_path.to_string_lossy(),
        }));
    }

    let summary = serde_json::json!({
        "engine": "ember-quay-rust",
        "adapter": headless.adapter_name,
        "resolution": [width, height],
        "maps": reports,
    });
    std::fs::write(
        out_dir.join("smoke-report.json"),
        serde_json::to_string_pretty(&summary).unwrap(),
    )
    .map_err(|e| format!("write smoke-report.json: {e}"))?;
    println!("SMOKE ALL {} MAPS PASSED -> {}", DISTRICT_IDS.len(), out_dir.display());
    Ok(())
}

fn run_headless_gates(args: &[String]) -> Result<(), String> {
    let out_dir = arg_val(args, "--out=").map(PathBuf::from);
    let t0 = Instant::now();
    let summary = eq_render::gates::run_all_visual_gates(out_dir.as_deref())?;
    let elapsed_s = t0.elapsed().as_secs_f64();

    println!(
        "DETERMINISTIC VISUAL GATES on {} ({:.1}s):",
        summary.adapter, elapsed_s
    );
    println!(
        "  Comfort ({} segments): flash={:.2}% (<=1%) | fineLine={:.2}% (<=8%) | unstable={:.2}% (<=2%) | pulse={:.2}% (<=10%) | expJump={:.4} (<=0.18)",
        summary.comfort_segments,
        summary.worst_comfort.repeated_flash_area * 100.0,
        summary.worst_comfort.fine_line_area * 100.0,
        summary.worst_comfort.unstable_luma_area * 100.0,
        summary.worst_comfort.screen_pulse_area * 100.0,
        summary.worst_comfort.exposure_jump
    );
    println!(
        "  Surface ({} views): worst P95={:.2}",
        summary.surface_sequences, summary.worst_surface_peak
    );
    for st in &summary.cyber_streets {
        if st.map == "arcade" {
            println!(
                "  Cyber-Art arcade/arrival: pink={:.1}% blue={:.1}% shadow={:.1}% glow={:.1}% glare={:.2}% edges={:.2}%",
                st.pink.unwrap_or(0.0) * 100.0,
                st.blue.unwrap_or(0.0) * 100.0,
                st.shadow * 100.0,
                st.glow * 100.0,
                st.glare * 100.0,
                st.edges * 100.0
            );
        } else {
            println!(
                "  Cyber-Art cyber/arrival : amber={:.1}% teal={:.1}% magenta={:.1}% shadow={:.1}% glow={:.1}% glare={:.2}% edges={:.2}%",
                st.amber.unwrap_or(0.0) * 100.0,
                st.teal.unwrap_or(0.0) * 100.0,
                st.magenta.unwrap_or(0.0) * 100.0,
                st.shadow * 100.0,
                st.glow * 100.0,
                st.glare * 100.0,
                st.edges * 100.0
            );
        }
    }
    for ac in &summary.cyber_actors {
        println!(
            "  Cyber-Art {}/{} ({:.1}m): area={:.2}m2 head={:.3}m2 bodyC={:.1}% headC={:.1}%",
            ac.map,
            ac.view,
            ac.distance,
            ac.area,
            ac.head_area,
            ac.body_contrast * 100.0,
            ac.head_contrast * 100.0
        );
    }
    println!(
        "  Viewmodel ({} poses): worst spike ratio={:.2}% (<=1.50%) | Scaling presets ({} checks): OK",
        summary.viewmodel_checks,
        summary.worst_viewmodel_spike_ratio * 100.0,
        summary.preset_checks
    );
    if let Some(ow) = &summary.cinematic_open_world {
        println!(
            "  Cinematic Open-World ({}): {:.0}x{:.0}m ({:.0} m2 = {:.2}x area) | {} tris ({:.2} MB) | {} chunks | {} lights",
            ow.map,
            ow.scale.width_m,
            ow.scale.depth_m,
            ow.scale.area_m2,
            ow.scale.area_ratio_vs_max_legacy,
            ow.scale.triangles,
            ow.scale.gpu_geometry_mb,
            ow.scale.chunks,
            ow.scale.point_lights
        );
        for lv in &ow.landmark_visibility {
            println!(
                "    [1 Landmark] {:14}: upperArch={:.1}% skylineΔY={:.1} hSpan={:.1}% [{}]",
                lv.view,
                lv.upper_non_sky_ratio * 100.0,
                lv.skyline_contrast,
                lv.silhouette_height_frac * 100.0,
                if lv.passed { "PASS" } else { "FAIL" }
            );
        }
        for vh in &ow.value_hierarchy {
            println!(
                "    [2 Value]    {:14}: P10={:.1} P50={:.1} P95={:.1} DR={:.1} clipW={:.2}% crushB={:.2}% [{}]",
                vh.view,
                vh.p10,
                vh.p50,
                vh.p95,
                vh.dynamic_range,
                vh.clipped_white_ratio * 100.0,
                vh.crushed_black_ratio * 100.0,
                if vh.passed { "PASS" } else { "FAIL" }
            );
        }
        for cb in &ow.combat_band {
            println!(
                "    [3 Belt]     {:14}: glare={:.2}% edges={:.2}% [{}]",
                cb.view,
                cb.glare_ratio * 100.0,
                cb.edge_clutter_ratio * 100.0,
                if cb.passed { "PASS" } else { "FAIL" }
            );
        }
        for ac in &ow.open_world_actors {
            println!(
                "    [3 Actor]    {:14} ({:.1}m): area={:.2}m2 head={:.3}m2 bodyC={:.1}% headC={:.1}%",
                ac.view,
                ac.distance,
                ac.area,
                ac.head_area,
                ac.body_contrast * 100.0,
                ac.head_contrast * 100.0
            );
        }
        println!(
            "    [4 Grayscale] min pairwise dissimilarity across {} pairs = {:.3} (>=0.220)",
            ow.grayscale_wayfinding.len(),
            ow.min_grayscale_dissimilarity
        );
        for ad in &ow.atmospheric_depth {
            println!(
                "    [5 Depth]    {:14}: nearC={:.2} farC={:.2} attenC={:.1}% nearS={:.3} farS={:.3} [{}]",
                ad.view,
                ad.near_contrast,
                ad.far_contrast,
                ad.contrast_attenuation * 100.0,
                ad.near_chroma,
                ad.far_chroma,
                if ad.passed { "PASS" } else { "FAIL" }
            );
        }
        for pd in &ow.palette_discipline {
            println!(
                "    [6 Palette]  {:14}: neutral={:.1}% mid={:.1}% accent={:.1}% [{}]",
                pd.view,
                pd.neutral_ratio * 100.0,
                pd.mid_chroma_ratio * 100.0,
                pd.high_accent_ratio * 100.0,
                if pd.passed { "PASS" } else { "FAIL" }
            );
        }
    }

    if !summary.failures.is_empty() {
        return Err(summary.failures.join("\n"));
    }
    println!(
        "ALL DETERMINISTIC VISUAL GATES PASSED ({} comfort + {} surface + {} cyber-art + {} viewmodel + {} preset{})",
        summary.comfort_segments,
        summary.surface_sequences,
        summary.cyber_art_checks,
        summary.viewmodel_checks,
        summary.preset_checks,
        if summary.cinematic_open_world.is_some() { " + 6-pillar solstice open-world" } else { "" }
    );
    Ok(())
}

fn run_headless_bench(args: &[String]) -> Result<(), String> {
    let map_id = arg_val(args, "--map=").unwrap_or("harbor");
    let (width, height) = parse_size(arg_val(args, "--size="), (2560, 1440));
    let frames: usize = arg_val(args, "--frames=")
        .and_then(|v| v.parse().ok())
        .unwrap_or(30);

    let map = load_embedded_map(map_id)?;
    let mut headless = HeadlessRenderer::new(width, height, &map)?;
    let mut sim = MatchSim::from_map(&map, MatchConfig::default());
    sim.add_human("player", "Bench", 0, WeaponKind::Rifle, true);

    let bench_tex = headless.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("bench-target"),
        size: wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8UnormSrgb,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
    });
    let bench_view = bench_tex.create_view(&Default::default());

    let mut times = Vec::with_capacity(frames);
    let mut last_dc = 0;
    let mut last_tris = 0;
    for i in 0..frames {
        sim.push_input(
            "player",
            PlayerInput {
                seq: i as u64 + 1,
                yaw: map.default_spawn.yaw + i as f32 * 0.04,
                weapon: WeaponKind::Rifle,
                forward: true,
                active: true,
                ..Default::default()
            },
        );
        let _ = sim.step(1.0 / 60.0);
        let actors = sim.snapshot();
        let me = actors.iter().find(|a| a.id == "player").unwrap();
        let cam = CameraView {
            pos: Vec3::new(me.x, me.y + eye_height(me.crouch), me.z),
            yaw: me.yaw,
            pitch: 0.0,
            fov_deg: 65.0,
        };
        let vm = ViewmodelState {
            visible: true,
            weapon: WeaponKind::Rifle,
            ads_blend: 0.0,
            bob_phase: i as f32 * 0.2,
            move_speed: 5.0,
            recoil_kick: 0.0,
            reload_progress: 0.0,
            equip_progress: 1.0,
            slash_progress: 0.0,
            muzzle_flash: 0.0,
        };
        let t0 = Instant::now();
        let stats = headless.renderer.render_frame(
            &headless.device,
            &headless.queue,
            &bench_view,
            &cam,
            &actors,
            Some("player"),
            &[],
            &vm,
            None,
            RenderPreset::Native2K,
            i as f32 / 60.0,
        );
        headless.device.poll(wgpu::Maintain::Wait);
        times.push(t0.elapsed().as_secs_f64() * 1000.0);
        last_dc = stats.draw_calls;
        last_tris = stats.visible_triangles;
    }
    times.sort_by(|a, b| a.total_cmp(b));
    let p50 = times[times.len() / 2];
    let p95 = times[((times.len() as f64 * 0.95) as usize).min(times.len() - 1)];
    println!(
        "BENCH {} {}x{} on {} ({} frames): p50={:.2}ms ({:.1} FPS) p95={:.2}ms | drawCalls={} visTris={}",
        map_id,
        width,
        height,
        headless.adapter_name,
        frames,
        p50,
        1000.0 / p50.max(0.01),
        p95,
        last_dc,
        last_tris
    );
    Ok(())
}

struct DesktopGpu {
    surface: wgpu::Surface<'static>,
    device: wgpu::Device,
    queue: wgpu::Queue,
    config: wgpu::SurfaceConfiguration,
    renderer: WorldRenderer,
}

struct DesktopApp {
    window: Option<Arc<Window>>,
    gpu: Option<DesktopGpu>,
    session: GameSession,
    lan_server: Option<RunningServer>,
    lan_client: Option<NativeLanClient>,
    auto_join: Option<String>,
    last_frame: Instant,
    fullscreen: bool,
}

impl DesktopApp {
    fn set_grab(&self, grab: bool) {
        if let Some(w) = &self.window {
            if grab {
                let _ = w
                    .set_cursor_grab(CursorGrabMode::Locked)
                    .or_else(|_| w.set_cursor_grab(CursorGrabMode::Confined));
                w.set_cursor_visible(false);
            } else {
                let _ = w.set_cursor_grab(CursorGrabMode::None);
                w.set_cursor_visible(true);
            }
        }
    }

    fn toggle_lan_host(&mut self) {
        if let Some(srv) = self.lan_server.take() {
            srv.stop();
            self.lan_client = None;
            self.session.lan_connected = false;
            self.session.lan_status = "OFFLINE (SOLO)".into();
            return;
        }
        let opts = ServerOptions {
            host: "0.0.0.0".into(),
            port: 4174,
            initial_map: self.session.map.id.clone(),
            bot_count: self.session.bot_count,
            bot_difficulty: self.session.bot_difficulty,
            web_dir: None,
        };
        match start_server(opts) {
            Ok(srv) => {
                let ws_local = format!("ws://127.0.0.1:{}/ws", srv.addr.port());
                let invite = srv.browser_url();
                println!("[LAN HOST] Browser URL: {invite} | Native WS: {}", srv.ws_url());
                if let Ok(cli) = NativeLanClient::connect(&ws_local, "Host", self.session.primary_weapon) {
                    self.lan_client = Some(cli);
                    self.session.lan_connected = true;
                }
                self.session.lan_status = format!("HOSTING {}", invite.to_uppercase());
                self.lan_server = Some(srv);
            }
            Err(e) => {
                self.session.lan_status = format!("HOST ERR: {e}");
            }
        }
    }

    fn join_lan(&mut self, url: &str) {
        match NativeLanClient::connect(url, "Player", self.session.primary_weapon) {
            Ok(cli) => {
                self.lan_client = Some(cli);
                self.session.lan_connected = true;
                self.session.lan_status = format!("JOINING {url}");
            }
            Err(e) => {
                self.session.lan_status = format!("JOIN ERR: {e}");
            }
        }
    }
}

impl ApplicationHandler for DesktopApp {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        let attrs = Window::default_attributes()
            .with_title("Ember Quay Dev · Rust Ultra-Light 2K")
            .with_inner_size(PhysicalSize::new(1600, 900));
        let window = Arc::new(event_loop.create_window(attrs).expect("create window"));
        let instance = wgpu::Instance::default();
        let surface = instance.create_surface(window.clone()).expect("create surface");
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::LowPower,
            compatible_surface: Some(&surface),
            force_fallback_adapter: false,
        }))
        .or_else(|| {
            pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                compatible_surface: Some(&surface),
                force_fallback_adapter: false,
            }))
        })
        .or_else(|| {
            pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::LowPower,
                compatible_surface: Some(&surface),
                force_fallback_adapter: true,
            }))
        })
        .expect("No compatible DX12/Vulkan/GL GPU adapter found");
        self.session.adapter_label = format!("{} ({:?})", adapter.get_info().name, adapter.get_info().backend);
        let (device, queue) = pollster::block_on(adapter.request_device(
            &wgpu::DeviceDescriptor {
                label: Some("eq-desktop-device"),
                required_features: wgpu::Features::empty(),
                required_limits: wgpu::Limits::downlevel_webgl2_defaults()
                    .using_resolution(adapter.limits()),
                memory_hints: wgpu::MemoryHints::MemoryUsage,
            },
            None,
        ))
        .expect("GPU device");

        let size = window.inner_size();
        let caps = surface.get_capabilities(&adapter);
        let format = caps
            .formats
            .iter()
            .copied()
            .find(|f| f.is_srgb())
            .unwrap_or(caps.formats[0]);
        let present_mode = if caps.present_modes.contains(&wgpu::PresentMode::Mailbox) {
            wgpu::PresentMode::Mailbox
        } else {
            wgpu::PresentMode::Fifo
        };
        let config = wgpu::SurfaceConfiguration {
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            format,
            width: size.width.max(1),
            height: size.height.max(1),
            present_mode,
            alpha_mode: caps.alpha_modes[0],
            view_formats: vec![],
            desired_maximum_frame_latency: 2,
        };
        surface.configure(&device, &config);
        let msaa_samples = WorldRenderer::preferred_msaa_samples(&adapter, format);
        let renderer = WorldRenderer::new_with_samples(
            &device,
            &queue,
            format,
            config.width,
            config.height,
            &self.session.map,
            msaa_samples,
        );

        self.gpu = Some(DesktopGpu {
            surface,
            device,
            queue,
            config,
            renderer,
        });
        self.window = Some(window.clone());
        if let Some(url) = self.auto_join.take() {
            self.join_lan(&url);
        }
        window.request_redraw();
    }

    fn device_event(&mut self, _: &ActiveEventLoop, _: winit::event::DeviceId, event: DeviceEvent) {
        if let DeviceEvent::MouseMotion { delta: (dx, dy) } = event {
            self.session.apply_mouse_delta(dx, dy);
        }
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::Focused(false) => {
                if self.session.playing && !self.session.paused {
                    self.session.paused = true;
                    self.session.clear_held_keys();
                    self.set_grab(false);
                }
            }
            WindowEvent::Resized(size) => {
                if let Some(g) = &mut self.gpu {
                    g.config.width = size.width.max(1);
                    g.config.height = size.height.max(1);
                    g.surface.configure(&g.device, &g.config);
                    g.renderer.resize(&g.device, g.config.width, g.config.height);
                }
            }
            WindowEvent::MouseInput { state, button, .. } => {
                let down = state == ElementState::Pressed;
                if down && (!self.session.playing || self.session.paused) {
                    self.session.playing = true;
                    self.session.paused = false;
                    self.set_grab(true);
                    return;
                }
                match button {
                    MouseButton::Left => {
                        if down && !self.session.held.fire {
                            self.session.fire_tap = true;
                        }
                        self.session.held.fire = down;
                    }
                    MouseButton::Right => {
                        if down && !self.session.held.aim {
                            self.session.aim_tap = true;
                        }
                        self.session.held.aim = down;
                        self.session.held.heavy = down;
                    }
                    _ => {}
                }
            }
            WindowEvent::KeyboardInput {
                event: KeyEvent { physical_key: PhysicalKey::Code(code), state, repeat: false, .. },
                ..
            } => {
                let down = state == ElementState::Pressed;
                let in_menu = !self.session.playing || self.session.paused;
                match code {
                    KeyCode::KeyW => self.session.held.forward = down,
                    KeyCode::KeyS => self.session.held.back = down,
                    KeyCode::KeyA => self.session.held.left = down,
                    KeyCode::KeyD => self.session.held.right = down,
                    KeyCode::Space => self.session.held.jump = down,
                    KeyCode::KeyC | KeyCode::ControlLeft => self.session.held.crouch = down,
                    KeyCode::ShiftLeft => self.session.held.sprint = down,
                    KeyCode::KeyR => self.session.held.reload = down,
                    KeyCode::F11 if down => {
                        self.fullscreen = !self.fullscreen;
                        if let Some(w) = &self.window {
                            w.set_fullscreen(self.fullscreen.then_some(Fullscreen::Borderless(None)));
                        }
                    }
                    KeyCode::Escape if down => {
                        if self.session.playing {
                            self.session.paused = !self.session.paused;
                            if self.session.paused {
                                self.session.clear_held_keys();
                            }
                            self.set_grab(!self.session.paused);
                        }
                    }
                    KeyCode::Enter if down && in_menu => {
                        self.session.playing = true;
                        self.session.paused = false;
                        self.set_grab(true);
                    }
                    KeyCode::Digit1 if down => {
                        if in_menu { self.session.select_map_index(0); } else { let p = self.session.primary_weapon; self.session.switch_weapon(p); }
                    }
                    KeyCode::Digit2 if down => {
                        if in_menu { self.session.select_map_index(1); } else { self.session.switch_weapon(WeaponKind::Pistol); }
                    }
                    KeyCode::Digit3 if down => {
                        if in_menu { self.session.select_map_index(2); } else { self.session.switch_weapon(WeaponKind::Knife); }
                    }
                    KeyCode::Digit4 if down && in_menu => self.session.select_map_index(3),
                    KeyCode::Digit5 if down && in_menu => self.session.select_map_index(4),
                    KeyCode::Digit6 if down && in_menu => self.session.select_map_index(5),
                    KeyCode::Digit7 if down && in_menu => self.session.select_map_index(6),
                    KeyCode::F6 if down => {
                        let next = (self.session.diag_mode + 1) % 5;
                        self.session.set_diag_mode(next);
                    }
                    KeyCode::F7 if down => {
                        let next = if self.session.festival_twilight > 0.5 { 0.0 } else { 1.0 };
                        self.session.set_festival_twilight(next);
                    }
                    KeyCode::Equal | KeyCode::NumpadAdd if down && in_menu => self.session.adjust_bots(1),
                    KeyCode::Minus | KeyCode::NumpadSubtract if down && in_menu => self.session.adjust_bots(-1),
                    KeyCode::KeyB if down && in_menu => self.session.cycle_difficulty(),
                    KeyCode::BracketLeft if down => self.session.adjust_sensitivity(-0.1),
                    KeyCode::BracketRight if down => self.session.adjust_sensitivity(0.1),
                    KeyCode::KeyM if down => self.session.toggle_mute(),
                    KeyCode::KeyQ if down => {
                        if in_menu { self.session.cycle_preset(); } else { let p = self.session.prev_weapon; self.session.switch_weapon(p); }
                    }
                    KeyCode::KeyE if down => self.session.swap_primary(),
                    KeyCode::KeyH if down && in_menu => self.toggle_lan_host(),
                    KeyCode::KeyJ if down && in_menu => self.join_lan("ws://127.0.0.1:4174/ws"),
                    _ => {}
                }
            }
            WindowEvent::RedrawRequested => {
                let frame_start = Instant::now();
                let dt = (frame_start - self.last_frame).as_secs_f32().clamp(0.0005, 0.1);
                self.last_frame = frame_start;

                if let Some(cli) = &self.lan_client {
                    for msg in cli.poll() {
                        self.session.apply_server_msg(msg);
                    }
                }
                if let Some(inp) = self.session.update(dt) {
                    if let Some(cli) = &self.lan_client {
                        cli.send_input(inp);
                    }
                }

                if let Some(g) = &mut self.gpu {
                    if self.session.map_dirty_gpu {
                        g.renderer.load_map(&g.device, &self.session.map);
                        self.session.map_dirty_gpu = false;
                    }
                    g.renderer.set_diag_mode(self.session.diag_mode);
                    g.renderer.set_festival_twilight(self.session.festival_twilight);
                    match g.surface.get_current_texture() {
                        Ok(output) => {
                            let view = output.texture.create_view(&Default::default());
                            let actors = self.session.current_actors();
                            let tracers = self.session.active_tracers();
                            let (cam, vm) = self.session.camera_and_viewmodel(&actors);
                            let hud = self.session.build_hud_state(&actors);
                            let stats = g.renderer.render_frame(
                                &g.device,
                                &g.queue,
                                &view,
                                &cam,
                                &actors,
                                Some(&self.session.self_id),
                                &tracers,
                                &vm,
                                Some(&hud),
                                self.session.preset,
                                self.session.time,
                            );
                            self.session.last_stats = stats;
                            output.present();
                        }
                        Err(wgpu::SurfaceError::Lost | wgpu::SurfaceError::Outdated) => {
                            g.surface.configure(&g.device, &g.config);
                        }
                        Err(_) => {}
                    }
                }
                // Power-saving 30 FPS idle throttle in menus/pause (keeps thin-and-light laptops cool & quiet!)
                if !self.session.playing || self.session.paused {
                    let spent = frame_start.elapsed();
                    let target = std::time::Duration::from_micros(33_333);
                    if spent < target {
                        std::thread::sleep(target - spent);
                    }
                }
                if let Some(w) = &self.window {
                    w.request_redraw();
                }
            }
            _ => {}
        }
    }
}

fn run_desktop_window(args: &[String]) {
    let initial_map = arg_val(args, "--map=").unwrap_or("arcade");
    let auto_join = arg_val(args, "--join=").map(|s| s.to_string());
    let muted = args.iter().any(|a| a == "--mute");

    let event_loop = EventLoop::new().expect("event loop");
    let mut app = DesktopApp {
        window: None,
        gpu: None,
        session: GameSession::new(initial_map, muted),
        lan_server: None,
        lan_client: None,
        auto_join,
        last_frame: Instant::now(),
        fullscreen: false,
    };
    event_loop.run_app(&mut app).expect("run app");
}
