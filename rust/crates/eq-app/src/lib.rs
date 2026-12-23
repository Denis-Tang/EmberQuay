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

    struct WebApp {
        window: Option<std::sync::Arc<Window>>,
        gpu: Rc<RefCell<Option<WebGpuState>>>,
        session: Rc<RefCell<GameSession>>,
        ws: Rc<RefCell<Option<web_sys::WebSocket>>>,
        last_time_ms: f64,
        canvas_id: String,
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
            if self.window.is_some() {
                return;
            }
            let web_win = web_sys::window().expect("web window");
            let doc = web_win.document().expect("document");
            let canvas = doc
                .get_element_by_id(&self.canvas_id)
                .and_then(|e| e.dyn_into::<web_sys::HtmlCanvasElement>().ok());

            let mut attrs = Window::default_attributes()
                .with_title("Ember Quay · Rust Web 2K")
                .with_inner_size(LogicalSize::new(1280, 720));
            if let Some(c) = canvas {
                attrs = attrs.with_canvas(Some(c));
            }
            let window = std::sync::Arc::new(event_loop.create_window(attrs).expect("create web window"));
            self.window = Some(window.clone());

            let gpu_slot = self.gpu.clone();
            let session_slot = self.session.clone();
            wasm_bindgen_futures::spawn_local(async move {
                let instance = wgpu::Instance::new(&wgpu::InstanceDescriptor {
                    backends: wgpu::Backends::BROWSER_WEBGPU | wgpu::Backends::GL,
                    ..Default::default()
                });
                let surface = instance.create_surface(window.clone()).expect("web surface");
                let adapter = instance
                    .request_adapter(&wgpu::RequestAdapterOptions {
                        power_preference: wgpu::PowerPreference::LowPower,
                        compatible_surface: Some(&surface),
                        force_fallback_adapter: false,
                    })
                    .await
                    .expect("webgpu/webgl2 adapter");
                let adapter_label = format!("{} ({:?})", adapter.get_info().name, adapter.get_info().backend);
                let (device, queue) = adapter
                    .request_device(
                        &wgpu::DeviceDescriptor {
                            label: Some("eq-web-device"),
                            required_features: wgpu::Features::empty(),
                            required_limits: wgpu::Limits::downlevel_webgl2_defaults()
                                .using_resolution(adapter.limits()),
                            memory_hints: wgpu::MemoryHints::MemoryUsage,
                        },
                        None,
                    )
                    .await
                    .expect("web device");

                let size = window.inner_size();
                let w = size.width.max(1);
                let h = size.height.max(1);
                let caps = surface.get_capabilities(&adapter);
                let format = caps
                    .formats
                    .iter()
                    .copied()
                    .find(|f| f.is_srgb())
                    .unwrap_or(caps.formats[0]);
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

                let msaa_samples = WorldRenderer::preferred_msaa_samples(&adapter, format);
                let renderer = {
                    let mut sess = session_slot.borrow_mut();
                    sess.adapter_label = adapter_label;
                    WorldRenderer::new_with_samples(&device, &queue, format, w, h, &sess.map, msaa_samples)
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
                self.session.borrow_mut().apply_mouse_delta(dx, dy);
            }
        }

        fn window_event(&mut self, _: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
            match event {
                WindowEvent::Resized(size) => {
                    if let Some(g) = self.gpu.borrow_mut().as_mut() {
                        g.config.width = size.width.max(1);
                        g.config.height = size.height.max(1);
                        g.surface.configure(&g.device, &g.config);
                        g.renderer.resize(&g.device, g.config.width, g.config.height);
                    }
                }
                WindowEvent::MouseInput { state, button, .. } => {
                    let pressed = state == ElementState::Pressed;
                    let mut s = self.session.borrow_mut();
                    if pressed && (!s.playing || s.paused) {
                        s.playing = true;
                        s.paused = false;
                        if let Some(w) = &self.window {
                            let _ = w.set_cursor_grab(CursorGrabMode::Locked);
                            w.set_cursor_visible(false);
                        }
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
                            }
                            if let Some(w) = &self.window {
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
                    if let Some(w) = &self.window {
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
        let app = WebApp {
            window: None,
            gpu: Rc::new(RefCell::new(None)),
            session: Rc::new(RefCell::new(GameSession::new(&initial_map, true))),
            ws: Rc::new(RefCell::new(None)),
            last_time_ms: 0.0,
            canvas_id,
        };
        if let Some(url) = auto_join_ws {
            if !url.is_empty() {
                app.connect_lan(&url);
            }
        }
        use winit::platform::web::EventLoopExtWebSys;
        event_loop.spawn_app(app);
    }
}
