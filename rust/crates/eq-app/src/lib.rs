pub mod session;

#[cfg(not(target_arch = "wasm32"))]
pub mod lan_client;

#[cfg(target_arch = "wasm32")]
mod wasm_entry {
    use crate::session::GameSession;
    use eq_core::protocol::{ClientMsg, ServerMsg};
    use eq_core::weapons::{WeaponKind, LAN_INPUT_PROTOCOL};
    use eq_render::WorldRenderer;
    use std::cell::RefCell;
    use std::rc::Rc;
    use wasm_bindgen::prelude::*;
    use winit::application::ApplicationHandler;
    use winit::dpi::LogicalSize;
    use winit::event::{DeviceEvent, ElementState, KeyEvent, MouseButton, WindowEvent};
    use winit::event_loop::{ActiveEventLoop, EventLoop};
    use winit::keyboard::{KeyCode, PhysicalKey};
    use winit::platform::web::WindowAttributesExtWebSys;
    use winit::window::{CursorGrabMode, Window, WindowId};

    struct WebGpuState {
        surface: wgpu::Surface<'static>,
        device: wgpu::Device,
        queue: wgpu::Queue,
        config: wgpu::SurfaceConfiguration,
        renderer: WorldRenderer,
    }

    struct WebBridge {
        session: Rc<RefCell<GameSession>>,
        gpu: Rc<RefCell<Option<WebGpuState>>>,
        window: Rc<RefCell<Option<std::sync::Arc<Window>>>>,
    }

    thread_local! {
        static WEB_BRIDGE: RefCell<Option<WebBridge>> = const { RefCell::new(None) };
    }

    fn is_pointer_locked() -> bool {
        web_sys::window()
            .and_then(|w| w.document())
            .and_then(|d| d.pointer_lock_element())
            .is_some()
    }

    struct WebApp {
        window: Rc<RefCell<Option<std::sync::Arc<Window>>>>,
        gpu: Rc<RefCell<Option<WebGpuState>>>,
        session: Rc<RefCell<GameSession>>,
        ws: Rc<RefCell<Option<web_sys::WebSocket>>>,
        last_time_ms: f64,
        canvas_id: String,
        drag_active: bool,
        last_cursor: Option<(f64, f64)>,
    }

    impl WebApp {
        fn connect_lan(&self, ws_url: &str) {
            let Ok(sock) = web_sys::WebSocket::new(ws_url) else {
                return;
            };
            let sess = self.session.clone();
            let onmsg = Closure::<dyn FnMut(web_sys::MessageEvent)>::new(move |e: web_sys::MessageEvent| {
                if let Some(txt) = e.data().as_string() {
                    if let Ok(msg) = serde_json::from_str::<ServerMsg>(&txt) {
                        sess.borrow_mut().apply_server_msg(msg);
                    }
                }
            });
            sock.set_onmessage(Some(onmsg.as_ref().unchecked_ref()));
            onmsg.forget();

            let sock_open = sock.clone();
            let onopen = Closure::<dyn FnMut()>::new(move || {
                let join = serde_json::to_string(&ClientMsg::Join {
                    protocol: LAN_INPUT_PROTOCOL,
                    name: "BrowserFriend".into(),
                    appearance: 1,
                    primary: Some(WeaponKind::Rifle),
                    map: None,
                    bot_count: None,
                    bot_difficulty: None,
                })
                .unwrap();
                let _ = sock_open.send_with_str(&join);
            });
            sock.set_onopen(Some(onopen.as_ref().unchecked_ref()));
            onopen.forget();
            *self.ws.borrow_mut() = Some(sock);
        }
    }

    impl ApplicationHandler for WebApp {
        fn resumed(&mut self, event_loop: &ActiveEventLoop) {
            if self.window.borrow().is_some() {
                return;
            }
            let web_win = web_sys::window().expect("web window");
            let doc = web_win.document().expect("document");
            let canvas = doc
                .get_element_by_id(&self.canvas_id)
                .and_then(|e| e.dyn_into::<web_sys::HtmlCanvasElement>().ok());

            let css_w = web_win.inner_width().ok().and_then(|v| v.as_f64()).unwrap_or(1280.0).max(320.0);
            let css_h = web_win.inner_height().ok().and_then(|v| v.as_f64()).unwrap_or(720.0).max(180.0);
            let dpr = web_win.device_pixel_ratio().clamp(1.0, 2.0);
            let init_w = ((css_w * dpr).round() as u32).clamp(320, 2048);
            let init_h = ((css_h * dpr).round() as u32).clamp(180, 1440);

            let mut attrs = Window::default_attributes()
                .with_title("Ember Quay · Rust Web 2K")
                .with_inner_size(LogicalSize::new(css_w, css_h));
            if let Some(c) = canvas {
                c.set_width(init_w);
                c.set_height(init_h);
                attrs = attrs.with_canvas(Some(c));
            }
            let window = std::sync::Arc::new(event_loop.create_window(attrs).expect("create web window"));
            *self.window.borrow_mut() = Some(window.clone());

            let gpu_slot = self.gpu.clone();
            let session_slot = self.session.clone();
            wasm_bindgen_futures::spawn_local(async move {
                // CRITICAL HTML5 <canvas> rule: calling canvas.getContext('webgpu') permanently locks
                // the canvas so subsequent getContext('webgl2') returns null! Always probe WebGPU
                // with `compatible_surface: None` FIRST so the canvas stays virgin for WebGL2 fallback.
                async fn try_webgpu(
                    window: &std::sync::Arc<Window>,
                ) -> Result<(wgpu::Surface<'static>, wgpu::Adapter, wgpu::Device, wgpu::Queue), &'static str> {
                    let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
                        backends: wgpu::Backends::BROWSER_WEBGPU,
                        ..Default::default()
                    });
                    let adapter = instance
                        .request_adapter(&wgpu::RequestAdapterOptions {
                            power_preference: wgpu::PowerPreference::HighPerformance,
                            compatible_surface: None,
                            force_fallback_adapter: false,
                        })
                        .await
                        .ok_or("no-webgpu-adapter")?;
                    let surface = instance.create_surface(window.clone()).map_err(|_| "webgpu-surf")?;
                    if !adapter.is_surface_supported(&surface) {
                        return Err("webgpu-surf-unsupported");
                    }
                    let limits = wgpu::Limits::downlevel_webgl2_defaults()
                        .using_resolution(adapter.limits());
                    let (device, queue) = adapter
                        .request_device(
                            &wgpu::DeviceDescriptor {
                                label: Some("eq-webgpu-device"),
                                required_features: wgpu::Features::empty(),
                                required_limits: limits,
                                memory_hints: wgpu::MemoryHints::MemoryUsage,
                            },
                            None,
                        )
                        .await
                        .map_err(|_| "webgpu-dev")?;
                    Ok((surface, adapter, device, queue))
                }

                async fn try_webgl2(
                    window: &std::sync::Arc<Window>,
                ) -> Result<(wgpu::Surface<'static>, wgpu::Adapter, wgpu::Device, wgpu::Queue), &'static str> {
                    let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
                        backends: wgpu::Backends::GL,
                        ..Default::default()
                    });
                    let surface = instance.create_surface(window.clone()).map_err(|_| "gl-surf")?;
                    let adapter = match instance
                        .request_adapter(&wgpu::RequestAdapterOptions {
                            power_preference: wgpu::PowerPreference::HighPerformance,
                            compatible_surface: Some(&surface),
                            force_fallback_adapter: false,
                        })
                        .await
                    {
                        Some(a) => a,
                        None => instance
                            .request_adapter(&wgpu::RequestAdapterOptions {
                                power_preference: wgpu::PowerPreference::LowPower,
                                compatible_surface: Some(&surface),
                                force_fallback_adapter: true,
                            })
                            .await
                            .ok_or("gl-adapter")?,
                    };
                    let limits = wgpu::Limits::downlevel_webgl2_defaults()
                        .using_resolution(adapter.limits());
                    let (device, queue) = adapter
                        .request_device(
                            &wgpu::DeviceDescriptor {
                                label: Some("eq-webgl2-device"),
                                required_features: wgpu::Features::empty(),
                                required_limits: limits,
                                memory_hints: wgpu::MemoryHints::MemoryUsage,
                            },
                            None,
                        )
                        .await
                        .map_err(|_| "gl-dev")?;
                    Ok((surface, adapter, device, queue))
                }

                let acquired = match try_webgpu(&window).await {
                    Ok(v) => Ok(v),
                    Err(wgpu_err) => match try_webgl2(&window).await {
                        Ok(v) => Ok(v),
                        Err(gl_err) => Err(format!("NO GPU ({wgpu_err}/{gl_err})")),
                    },
                };

                let (surface, adapter, device, queue) = match acquired {
                    Ok(v) => v,
                    Err(msg) => {
                        web_sys::console::error_1(&JsValue::from_str(&format!("[EmberQuay] {msg}")));
                        session_slot.borrow_mut().adapter_label = msg;
                        return;
                    }
                };

                let info = adapter.get_info();
                let is_gl = info.backend == wgpu::Backend::Gl;
                let adapter_label = format!(
                    "{} ({})",
                    if info.name.is_empty() { "Browser GPU" } else { &info.name },
                    if is_gl { "WebGL2" } else { "WebGPU" }
                );
                web_sys::console::log_1(&JsValue::from_str(&format!(
                    "[EmberQuay] GPU initialized: {adapter_label}"
                )));

                let max_dim = device.limits().max_texture_dimension_2d.min(2048);
                let size = window.inner_size();
                let w = if size.width > 0 { size.width } else { init_w }.clamp(64, max_dim);
                let h = if size.height > 0 { size.height } else { init_h }.clamp(64, max_dim);
                let caps = surface.get_capabilities(&adapter);
                let format = if is_gl {
                    caps.formats
                        .iter()
                        .copied()
                        .find(|f| !f.is_srgb())
                        .unwrap_or(caps.formats[0])
                } else {
                    caps.formats
                        .iter()
                        .copied()
                        .find(|f| f.is_srgb())
                        .unwrap_or(caps.formats[0])
                };
                let config = wgpu::SurfaceConfiguration {
                    usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
                    format,
                    width: w,
                    height: h,
                    present_mode: wgpu::PresentMode::Fifo,
                    alpha_mode: caps.alpha_modes[0],
                    view_formats: vec![],
                    desired_maximum_frame_latency: 2,
                };
                surface.configure(&device, &config);

                // WebGL2 default canvas framebuffer resolve has cross-driver quirks with 4x MSAA;
                // use clean 1x on WebGL2 and full hardware 4x MSAA on WebGPU!
                let msaa_samples = if is_gl {
                    1
                } else {
                    WorldRenderer::preferred_msaa_samples(&adapter, format)
                };
                let renderer = {
                    let mut sess = session_slot.borrow_mut();
                    sess.adapter_label = adapter_label;
                    let mut r = WorldRenderer::new_with_samples(&device, &queue, format, w, h, &sess.map, msaa_samples);
                    r.set_diag_mode(sess.diag_mode);
                    r.set_festival_twilight(sess.festival_twilight);
                    r
                };
                *gpu_slot.borrow_mut() = Some(WebGpuState {
                    surface,
                    device,
                    queue,
                    config,
                    renderer,
                });
                window.request_redraw();
            });
        }

        fn device_event(&mut self, _: &ActiveEventLoop, _: winit::event::DeviceId, event: DeviceEvent) {
            if let DeviceEvent::MouseMotion { delta: (dx, dy) } = event {
                // Only consume raw DeviceEvent deltas while pointer lock is active so
                // hovering over HTML UI controls never spins the camera; unlocked look uses click-drag below.
                if is_pointer_locked() {
                    self.session.borrow_mut().apply_mouse_delta(dx, dy);
                }
            }
        }

        fn window_event(&mut self, _: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
            match event {
                WindowEvent::Resized(size) => {
                    if let Some(g) = self.gpu.borrow_mut().as_mut() {
                        let max_dim = g.device.limits().max_texture_dimension_2d.min(2048);
                        g.config.width = size.width.clamp(1, max_dim);
                        g.config.height = size.height.clamp(1, max_dim);
                        g.surface.configure(&g.device, &g.config);
                        g.renderer.resize(&g.device, g.config.width, g.config.height);
                    }
                }
                WindowEvent::CursorMoved { position, .. } => {
                    let pos = (position.x, position.y);
                    if !is_pointer_locked() && self.drag_active {
                        if let Some((lx, ly)) = self.last_cursor {
                            let dx = pos.0 - lx;
                            let dy = pos.1 - ly;
                            if dx.abs() > 0.0 || dy.abs() > 0.0 {
                                self.session.borrow_mut().apply_mouse_delta(dx * 1.35, dy * 1.35);
                            }
                        }
                    }
                    self.last_cursor = Some(pos);
                }
                WindowEvent::CursorLeft { .. } => {
                    self.drag_active = false;
                    self.last_cursor = None;
                }
                WindowEvent::MouseInput { state, button, .. } => {
                    let pressed = state == ElementState::Pressed;
                    let mut s = self.session.borrow_mut();
                    if !pressed {
                        self.drag_active = false;
                        self.last_cursor = None;
                    }
                    if pressed && (!s.playing || s.paused) {
                        s.playing = true;
                        s.paused = false;
                        if !s.tour_mode {
                            if let Some(w) = self.window.borrow().as_ref() {
                                let _ = w.set_cursor_grab(CursorGrabMode::Locked);
                                w.set_cursor_visible(false);
                            }
                        }
                        self.drag_active = true;
                        return;
                    }
                    if pressed {
                        self.drag_active = true;
                        if !s.tour_mode && !is_pointer_locked() && button == MouseButton::Left {
                            if let Some(w) = self.window.borrow().as_ref() {
                                let _ = w.set_cursor_grab(CursorGrabMode::Locked);
                            }
                        }
                    }
                    if s.tour_mode {
                        return;
                    }
                    match button {
                        MouseButton::Left => {
                            if pressed && !s.held.fire {
                                s.fire_tap = true;
                            }
                            s.held.fire = pressed;
                        }
                        MouseButton::Right => {
                            if pressed && !s.held.aim {
                                s.aim_tap = true;
                            }
                            s.held.aim = pressed;
                            s.held.heavy = pressed;
                        }
                        _ => {}
                    }
                }
                WindowEvent::KeyboardInput {
                    event: KeyEvent { physical_key: PhysicalKey::Code(code), state, repeat: false, .. },
                    ..
                } => {
                    let down = state == ElementState::Pressed;
                    let mut s = self.session.borrow_mut();
                    match code {
                        KeyCode::KeyW => s.held.forward = down,
                        KeyCode::KeyS => s.held.back = down,
                        KeyCode::KeyA => s.held.left = down,
                        KeyCode::KeyD => s.held.right = down,
                        KeyCode::Space => s.held.jump = down,
                        KeyCode::KeyC | KeyCode::ControlLeft => s.held.crouch = down,
                        KeyCode::ShiftLeft => s.held.sprint = down,
                        KeyCode::KeyR => s.held.reload = down,
                        KeyCode::Escape if down && s.playing => {
                            s.paused = !s.paused;
                            if s.paused {
                                s.clear_held_keys();
                                self.drag_active = false;
                            }
                            if let Some(w) = self.window.borrow().as_ref() {
                                let _ = w.set_cursor_grab(if s.paused { CursorGrabMode::None } else { CursorGrabMode::Locked });
                                w.set_cursor_visible(s.paused);
                            }
                        }
                        KeyCode::Enter if down && (!s.playing || s.paused) => {
                            s.playing = true;
                            s.paused = false;
                        }
                        KeyCode::Digit1 if down => {
                            if !s.playing || s.paused { s.select_map_index(0); } else { let p = s.primary_weapon; s.switch_weapon(p); }
                        }
                        KeyCode::Digit2 if down => {
                            if !s.playing || s.paused { s.select_map_index(1); } else { s.switch_weapon(WeaponKind::Pistol); }
                        }
                        KeyCode::Digit3 if down => {
                            if !s.playing || s.paused { s.select_map_index(2); } else { s.switch_weapon(WeaponKind::Knife); }
                        }
                        KeyCode::Digit4 if down && (!s.playing || s.paused) => s.select_map_index(3),
                        KeyCode::Digit5 if down && (!s.playing || s.paused) => s.select_map_index(4),
                        KeyCode::Digit6 if down && (!s.playing || s.paused) => s.select_map_index(5),
                        KeyCode::Digit7 if down && (!s.playing || s.paused) => s.select_map_index(6),
                        KeyCode::Equal | KeyCode::NumpadAdd if down && (!s.playing || s.paused) => s.adjust_bots(1),
                        KeyCode::Minus | KeyCode::NumpadSubtract if down && (!s.playing || s.paused) => s.adjust_bots(-1),
                        KeyCode::KeyB if down && (!s.playing || s.paused) => s.cycle_difficulty(),
                        KeyCode::BracketLeft if down => s.adjust_sensitivity(-0.1),
                        KeyCode::BracketRight if down => s.adjust_sensitivity(0.1),
                        KeyCode::KeyM if down => s.toggle_mute(),
                        KeyCode::KeyE if down => s.swap_primary(),
                        KeyCode::KeyQ if down => {
                            if !s.playing || s.paused { s.cycle_preset(); } else { let p = s.prev_weapon; s.switch_weapon(p); }
                        }
                        KeyCode::KeyJ if down && (!s.playing || s.paused) => {
                            drop(s);
                            if let Some(win) = web_sys::window() {
                                if let Ok(host) = win.location().host() {
                                    let proto = if win.location().protocol().unwrap_or_default() == "https:" { "wss" } else { "ws" };
                                    self.connect_lan(&format!("{proto}://{host}/ws"));
                                }
                            }
                        }
                        _ => {}
                    }
                }
                WindowEvent::RedrawRequested => {
                    let now = web_sys::window()
                        .and_then(|w| w.performance())
                        .map(|p| p.now())
                        .unwrap_or(self.last_time_ms + 16.6);
                    let dt = ((now - self.last_time_ms) / 1000.0).clamp(0.001, 0.1) as f32;
                    self.last_time_ms = now;

                    let maybe_inp = self.session.borrow_mut().update(dt);
                    if let Some(inp) = maybe_inp {
                        if let Some(sock) = self.ws.borrow().as_ref() {
                            if sock.ready_state() == web_sys::WebSocket::OPEN {
                                if let Ok(txt) = serde_json::to_string(&ClientMsg::Input(inp)) {
                                    let _ = sock.send_with_str(&txt);
                                }
                            }
                        }
                    }

                    if let Some(g) = self.gpu.borrow_mut().as_mut() {
                        let mut sess = self.session.borrow_mut();
                        if sess.map_dirty_gpu {
                            g.renderer.load_map(&g.device, &sess.map);
                            sess.map_dirty_gpu = false;
                        }
                        g.renderer.set_diag_mode(sess.diag_mode);
                        g.renderer.set_festival_twilight(sess.festival_twilight);
                        if let Ok(output) = g.surface.get_current_texture() {
                            let view = output.texture.create_view(&Default::default());
                            let actors = sess.current_actors();
                            let tracers = sess.active_tracers();
                            let (cam, vm) = sess.camera_and_viewmodel(&actors);
                            let hud = sess.build_hud_state(&actors);
                            let stats = g.renderer.render_frame(
                                &g.device,
                                &g.queue,
                                &view,
                                &cam,
                                &actors,
                                Some(&sess.self_id),
                                &tracers,
                                &vm,
                                Some(&hud),
                                sess.preset,
                                sess.time,
                            );
                            sess.last_stats = stats;
                            output.present();
                        }
                    }
                    if let Some(w) = self.window.borrow().as_ref() {
                        w.request_redraw();
                    }
                }
                _ => {}
            }
        }
    }

    #[wasm_bindgen]
    pub fn start_web_game(canvas_id: String, initial_map: String, auto_join_ws: Option<String>) {
        console_error_panic_hook::set_once();
        let event_loop = EventLoop::new().expect("wasm event loop");
        let window = Rc::new(RefCell::new(None));
        let gpu = Rc::new(RefCell::new(None));
        let session = Rc::new(RefCell::new(GameSession::new(&initial_map, true)));

        WEB_BRIDGE.with(|slot| {
            *slot.borrow_mut() = Some(WebBridge {
                session: session.clone(),
                gpu: gpu.clone(),
                window: window.clone(),
            });
        });

        let app = WebApp {
            window,
            gpu,
            session,
            ws: Rc::new(RefCell::new(None)),
            last_time_ms: 0.0,
            canvas_id,
            drag_active: false,
            last_cursor: None,
        };
        if let Some(url) = auto_join_ws {
            if !url.is_empty() {
                app.connect_lan(&url);
            }
        }
        use winit::platform::web::EventLoopExtWebSys;
        event_loop.spawn_app(app);
    }

    #[wasm_bindgen]
    pub fn set_web_map(map_id: String) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().select_map_by_id_solo(&map_id);
            }
        });
    }

    #[wasm_bindgen]
    pub fn teleport_player(x: f32, y: f32, z: f32, yaw: f32, pitch: f32) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().teleport_player(x, y, z, yaw, pitch);
            }
        });
    }

    #[wasm_bindgen]
    pub fn set_diag_mode(mode: u32) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().set_diag_mode(mode);
                if let Some(g) = b.gpu.borrow_mut().as_mut() {
                    g.renderer.set_diag_mode(mode);
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn set_festival_twilight(amount: f32) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().set_festival_twilight(amount);
                if let Some(g) = b.gpu.borrow_mut().as_mut() {
                    g.renderer.set_festival_twilight(amount);
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn set_tour_mode(paused_bots: bool) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().set_tour_mode(paused_bots);
            }
        });
    }

    #[wasm_bindgen]
    pub fn set_bot_count(count: usize) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().set_bot_count_live(count);
            }
        });
    }

    #[wasm_bindgen]
    pub fn set_weapon(idx: u32) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().set_weapon_index(idx);
            }
        });
    }

    #[wasm_bindgen]
    pub fn set_render_preset(idx: u32) {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                b.session.borrow_mut().set_preset_index(idx);
            }
        });
    }

    #[wasm_bindgen]
    pub fn resume_play() {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                let mut s = b.session.borrow_mut();
                s.playing = true;
                s.paused = false;
                s.clear_held_keys();
            }
        });
    }

    #[wasm_bindgen]
    pub fn pause_play() {
        WEB_BRIDGE.with(|slot| {
            if let Some(b) = slot.borrow().as_ref() {
                let mut s = b.session.borrow_mut();
                s.paused = true;
                s.clear_held_keys();
                if let Some(w) = b.window.borrow().as_ref() {
                    let _ = w.set_cursor_grab(CursorGrabMode::None);
                    w.set_cursor_visible(true);
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn get_web_telemetry_json() -> String {
        WEB_BRIDGE.with(|slot| {
            let borrow = slot.borrow();
            let Some(b) = borrow.as_ref() else {
                return "{}".into();
            };
            let s = b.session.borrow();
            let actors = s.current_actors();
            let me = actors.iter().find(|a| a.id == s.self_id);
            let (x, y, z, hp, ammo, reserve, kills, deaths) = if let Some(a) = me {
                (a.x, a.y, a.z, a.hp, a.ammo, a.reserve, a.kills, a.deaths)
            } else {
                let sp = s.map.default_spawn;
                (sp.x, sp.y, sp.z, 100.0, 30, 120, 0, 0)
            };
            serde_json::json!({
                "mapId": s.map.id,
                "playing": s.playing,
                "paused": s.paused,
                "tourMode": s.tour_mode,
                "x": x,
                "y": y,
                "z": z,
                "yaw": s.yaw,
                "pitch": s.pitch,
                "hp": hp,
                "ammo": ammo,
                "reserve": reserve,
                "kills": kills,
                "deaths": deaths,
                "weaponIdx": s.weapon_index(),
                "presetIdx": s.preset_index(),
                "fps": (s.fps_smooth * 10.0).round() / 10.0,
                "frameMs": (s.frame_ms_smooth * 100.0).round() / 100.0,
                "drawCalls": s.last_stats.draw_calls,
                "visibleTris": s.last_stats.visible_triangles,
                "visibleChunks": s.last_stats.visible_chunks,
                "totalChunks": s.last_stats.total_chunks,
                "diagMode": s.diag_mode,
                "twilight": s.festival_twilight,
                "botCount": s.bot_count,
                "pointerLocked": is_pointer_locked(),
                "adapter": s.adapter_label,
            })
            .to_string()
        })
    }
}
