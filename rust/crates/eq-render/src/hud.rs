//! Crisp zero-dependency 2D HUD, minimap radar, sniper scope, outlined dynamic crosshair,
//! diagonal hitmarker, reload bar, directional damage flash, streak badge, and bitmap text
//! rendered in a single GPU draw call at native 2K (or any resolution).

use bytemuck::{Pod, Zeroable};
use eq_assets::{CollisionBox, MapBounds};
use eq_core::protocol::ActorSnapshot;
use eq_core::weapons::WeaponKind;

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
pub struct HudVertex {
    pub pos: [f32; 2],
    pub color: [f32; 4],
}

#[derive(Default)]
pub struct HudBatch {
    pub vertices: Vec<HudVertex>,
    pub width: f32,
    pub height: f32,
}

impl HudBatch {
    pub fn begin(&mut self, width: u32, height: u32) {
        self.vertices.clear();
        self.width = (width.max(1)) as f32;
        self.height = (height.max(1)) as f32;
    }

    #[inline]
    fn to_ndc(&self, x: f32, y: f32) -> [f32; 2] {
        [(x / self.width) * 2.0 - 1.0, 1.0 - (y / self.height) * 2.0]
    }

    pub fn rect(&mut self, x: f32, y: f32, w: f32, h: f32, color: [f32; 4]) {
        if w <= 0.0 || h <= 0.0 || color[3] <= 0.001 {
            return;
        }
        let p0 = self.to_ndc(x, y);
        let p1 = self.to_ndc(x + w, y);
        let p2 = self.to_ndc(x + w, y + h);
        let p3 = self.to_ndc(x, y + h);
        self.vertices.extend_from_slice(&[
            HudVertex { pos: p0, color },
            HudVertex { pos: p1, color },
            HudVertex { pos: p2, color },
            HudVertex { pos: p0, color },
            HudVertex { pos: p2, color },
            HudVertex { pos: p3, color },
        ]);
    }

    pub fn quad(&mut self, a: [f32; 2], b: [f32; 2], c: [f32; 2], d: [f32; 2], color: [f32; 4]) {
        let p0 = self.to_ndc(a[0], a[1]);
        let p1 = self.to_ndc(b[0], b[1]);
        let p2 = self.to_ndc(c[0], c[1]);
        let p3 = self.to_ndc(d[0], d[1]);
        self.vertices.extend_from_slice(&[
            HudVertex { pos: p0, color },
            HudVertex { pos: p1, color },
            HudVertex { pos: p2, color },
            HudVertex { pos: p0, color },
            HudVertex { pos: p2, color },
            HudVertex { pos: p3, color },
        ]);
    }

    pub fn line(&mut self, x0: f32, y0: f32, x1: f32, y1: f32, thickness: f32, color: [f32; 4]) {
        let dx = x1 - x0;
        let dy = y1 - y0;
        let len = dx.hypot(dy);
        if len < 0.001 {
            return;
        }
        let nx = (-dy / len) * (thickness * 0.5);
        let ny = (dx / len) * (thickness * 0.5);
        self.quad(
            [x0 + nx, y0 + ny],
            [x1 + nx, y1 + ny],
            [x1 - nx, y1 - ny],
            [x0 - nx, y0 - ny],
            color,
        );
    }

    pub fn rect_outline(&mut self, x: f32, y: f32, w: f32, h: f32, t: f32, color: [f32; 4]) {
        self.rect(x, y, w, t, color);
        self.rect(x, y + h - t, w, t, color);
        self.rect(x, y + t, t, (h - 2.0 * t).max(0.0), color);
        self.rect(x + w - t, y + t, t, (h - 2.0 * t).max(0.0), color);
    }

    /// Outlined crisp rectangle (guaranteed contrast over bright snow/sky AND dark corridors).
    pub fn outlined_rect(&mut self, x: f32, y: f32, w: f32, h: f32, pad: f32, fill: [f32; 4]) {
        self.rect(x - pad, y - pad, w + pad * 2.0, h + pad * 2.0, [0.02, 0.03, 0.04, fill[3] * 0.82]);
        self.rect(x, y, w, h, fill);
    }

    /// Crisp 5×7 pixel-art ASCII font with subtle 1px drop shadow for razor readability at 2K.
    pub fn text(&mut self, x: f32, y: f32, scale: f32, color: [f32; 4], s: &str) {
        let shadow = [0.01, 0.015, 0.02, color[3] * 0.72];
        let sh = (scale * 0.45).max(1.0);
        let mut cx = x;
        for ch in s.chars() {
            let bits = glyph_5x7(ch.to_ascii_uppercase());
            for (row, &row_bits) in bits.iter().enumerate() {
                for col in 0..5 {
                    if (row_bits & (1 << (4 - col))) != 0 {
                        let px = cx + col as f32 * scale;
                        let py = y + row as f32 * scale;
                        self.rect(px + sh, py + sh, scale, scale, shadow);
                        self.rect(px, py, scale, scale, color);
                    }
                }
            }
            cx += 6.0 * scale;
        }
    }

    pub fn text_centered(&mut self, cx: f32, y: f32, scale: f32, color: [f32; 4], s: &str) {
        let w = (s.chars().count() as f32) * 6.0 * scale;
        self.text(cx - w * 0.5, y, scale, color, s);
    }
}

pub struct HudState<'a> {
    pub playing: bool,
    pub paused: bool,
    pub menu_title: &'a str,
    pub map_id: &'a str,
    pub map_name: &'a str,
    pub hp: f32,
    pub shield: f32,
    pub weapon: WeaponKind,
    pub ammo: i32,
    pub reserve: i32,
    pub reloading: bool,
    pub reload_frac: f32,
    pub scoped: bool,
    pub crosshair_enemy: bool,
    pub crosshair_spread: f32,
    pub hit_flash: f32,
    pub headshot_flash: bool,
    pub damage_flash: f32,
    pub remaining_s: f32,
    pub kills: u32,
    pub deaths: u32,
    pub streak: u32,
    pub streak_flash: f32,
    pub kill_feed: &'a [String],
    pub bounds: &'a MapBounds,
    pub blocks: &'a [CollisionBox],
    pub actors: &'a [ActorSnapshot],
    pub self_id: &'a str,
    pub fps: f32,
    pub frame_ms: f32,
    pub draw_calls: u32,
    pub triangles: u32,
    pub adapter_label: &'a str,
    pub bot_count: usize,
    pub bot_diff: &'a str,
    pub lan_status: &'a str,
    pub quality_label: &'a str,
    pub sensitivity: f32,
    pub muted: bool,
    pub web_shell_overlay: bool,
    pub tour_mode: bool,
}

pub fn build_hud(batch: &mut HudBatch, width: u32, height: u32, st: &HudState<'_>) {
    batch.begin(width, height);
    let w = width as f32;
    let h = height as f32;
    let ui = (h / 1080.0).clamp(0.7, 2.2);

    // 0. Subtle crimson damage edge vignette when player takes damage
    if st.playing && !st.paused && !st.tour_mode && st.damage_flash > 0.01 {
        let a = (st.damage_flash * 0.42).min(0.45);
        let edge = 36.0 * ui;
        let col = [0.95, 0.14, 0.14, a];
        batch.rect(0.0, 0.0, w, edge, col);
        batch.rect(0.0, h - edge, w, edge, col);
        batch.rect(0.0, edge, edge, (h - edge * 2.0).max(0.0), col);
        batch.rect(w - edge, edge, edge, (h - edge * 2.0).max(0.0), col);
    }

    // 1. Sniper Scope Overlay (with crisp circular mil-dot crosshairs & range ticks)
    if st.playing && !st.paused && !st.tour_mode && st.scoped {
        let r = h * 0.42;
        let cx = w * 0.5;
        let cy = h * 0.5;
        let dark = [0.01, 0.015, 0.02, 0.97];
        batch.rect(0.0, 0.0, (cx - r).max(0.0), h, dark);
        batch.rect(cx + r, 0.0, (w - (cx + r)).max(0.0), h, dark);
        batch.rect(cx - r, 0.0, r * 2.0, (cy - r).max(0.0), dark);
        batch.rect(cx - r, cy + r, r * 2.0, (h - (cy + r)).max(0.0), dark);
        // Scope bezel border
        batch.rect_outline(cx - r, cy - r, r * 2.0, r * 2.0, 4.0 * ui, [0.08, 0.12, 0.16, 0.95]);
        // Fine reticle lines + mil-dot stadia ticks
        let line = (1.8 * ui).max(1.5);
        let dark_line = [0.03, 0.03, 0.04, 0.92];
        batch.rect(cx - r, cy - line * 0.5, r * 2.0, line, dark_line);
        batch.rect(cx - line * 0.5, cy - r, line, r * 2.0, dark_line);
        for tick in 1..=4 {
            let d = tick as f32 * 44.0 * ui;
            let th = (6.0 - tick as f32 * 0.7) * ui;
            batch.rect(cx - d - line * 0.5, cy - th, line, th * 2.0, dark_line);
            batch.rect(cx + d - line * 0.5, cy - th, line, th * 2.0, dark_line);
            batch.rect(cx - th, cy + d - line * 0.5, th * 2.0, line, dark_line);
        }
        let dot_col = if st.crosshair_enemy {
            [1.0, 0.22, 0.18, 0.98]
        } else {
            [1.0, 0.36, 0.24, 0.95]
        };
        batch.outlined_rect(cx - 2.5 * ui, cy - 2.5 * ui, 5.0 * ui, 5.0 * ui, 1.0 * ui, dot_col);
    } else if st.playing && !st.paused && !st.tour_mode {
        // 2. Outlined Dynamic Crosshair + Crisp Diagonal X Hitmarker + Reload Bar
        let cx = w * 0.5;
        let cy = h * 0.5;
        let col = if st.crosshair_enemy {
            [1.0, 0.28, 0.24, 0.98]
        } else {
            [0.24, 1.0, 0.78, 0.96]
        };
        let gap = (5.0 + st.crosshair_spread.clamp(0.0, 1.0) * 10.0) * ui;
        let len = 9.0 * ui;
        let th = (2.2 * ui).max(2.0);
        let ol = (1.2 * ui).max(1.0);
        batch.outlined_rect(cx - gap - len, cy - th * 0.5, len, th, ol, col);
        batch.outlined_rect(cx + gap, cy - th * 0.5, len, th, ol, col);
        batch.outlined_rect(cx - th * 0.5, cy - gap - len, th, len, ol, col);
        batch.outlined_rect(cx - th * 0.5, cy + gap, th, len, ol, col);
        batch.outlined_rect(cx - th * 0.5, cy - th * 0.5, th, th, ol, col);

        if st.hit_flash > 0.01 {
            let alpha = st.hit_flash.min(1.0);
            let hc = if st.headshot_flash {
                [1.0, 0.22, 0.18, alpha]
            } else {
                [1.0, 0.92, 0.52, alpha]
            };
            let d0 = 7.0 * ui;
            let d1 = (16.0 + if st.headshot_flash { 4.0 } else { 0.0 }) * ui;
            let hth = (2.6 * ui).max(2.0);
            for (sx, sy) in [(-1.0_f32, -1.0_f32), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)] {
                batch.line(cx + sx * d0, cy + sy * d0, cx + sx * d1, cy + sy * d1, hth + 2.0, [0.02, 0.02, 0.03, alpha * 0.75]);
                batch.line(cx + sx * d0, cy + sy * d0, cx + sx * d1, cy + sy * d1, hth, hc);
            }
        }

        if st.reloading {
            let rw = 96.0 * ui;
            let rh = 6.0 * ui;
            let rx = cx - rw * 0.5;
            let ry = cy + 28.0 * ui;
            batch.rect(rx - 2.0, ry - 2.0, rw + 4.0, rh + 4.0, [0.03, 0.05, 0.08, 0.82]);
            batch.rect(rx, ry, rw * st.reload_frac.clamp(0.0, 1.0), rh, [0.35, 0.88, 1.0, 0.95]);
        }

        if st.streak >= 2 && st.streak_flash > 0.01 {
            let badge = match st.streak {
                2 => "DOUBLE KILL",
                3 => "TRIPLE KILL",
                4 => "QUAD KILL",
                _ => "UNSTOPPABLE",
            };
            let alpha = st.streak_flash.min(1.0);
            batch.text_centered(cx, cy - 66.0 * ui, 2.3 * ui, [1.0, 0.82, 0.34, alpha], badge);
        }
    }

    // 3. Top-Left Minimap Radar (aspect-preserving for open-world maps, shifted cleanly below web header on wasm32)
    if st.playing {
        let pad_x = 20.0 * ui;
        let pad_y = if st.web_shell_overlay { 76.0 * ui } else { 20.0 * ui };
        let size = 180.0 * ui;
        batch.rect(pad_x, pad_y, size, size, [0.04, 0.06, 0.09, 0.78]);
        batch.rect_outline(pad_x, pad_y, size, size, 1.8 * ui, [0.32, 0.78, 0.92, 0.62]);
        batch.rect(pad_x, pad_y, size, 3.0 * ui, [0.28, 0.88, 0.98, 0.88]);
        let span_x = (st.bounds.max_x - st.bounds.min_x).max(1.0);
        let span_z = (st.bounds.max_z - st.bounds.min_z).max(1.0);
        let max_span = span_x.max(span_z);
        let inner = size - 16.0 * ui;
        let ox = pad_x + 8.0 * ui + (max_span - span_x) * 0.5 / max_span * inner;
        let oy = pad_y + 8.0 * ui + (max_span - span_z) * 0.5 / max_span * inner;
        for b in st.blocks {
            if b.top <= 1.2 {
                continue;
            }
            let x0 = ox + ((b.min_x - st.bounds.min_x) / max_span) * inner;
            let z0 = oy + ((b.min_z - st.bounds.min_z) / max_span) * inner;
            let bw = (((b.max_x - b.min_x) / max_span) * inner).max(1.6);
            let bh = (((b.max_z - b.min_z) / max_span) * inner).max(1.6);
            let col = if b.top >= 6.0 {
                [0.64, 0.74, 0.82, 0.64]
            } else {
                [0.46, 0.58, 0.68, 0.52]
            };
            batch.rect(x0, z0, bw, bh, col);
        }
        for a in st.actors {
            if !a.alive || a.staged {
                continue;
            }
            let px = ox + ((a.x - st.bounds.min_x) / max_span) * inner;
            let pz = oy + ((a.z - st.bounds.min_z) / max_span) * inner;
            let is_me = a.id == st.self_id;
            let dot = (if is_me { 7.0 } else { 5.2 }) * ui;
            if is_me {
                let (sy, cy) = a.yaw.sin_cos();
                let fx = px - sy * 12.0 * ui;
                let fz = pz - cy * 12.0 * ui;
                batch.line(px, pz, fx, fz, 2.2 * ui, [0.28, 1.0, 0.76, 0.9]);
            }
            let col = if is_me {
                [0.25, 1.0, 0.76, 1.0]
            } else {
                [1.0, 0.34, 0.28, 0.94]
            };
            batch.rect(px - dot * 0.5, pz - dot * 0.5, dot, dot, col);
        }
    }

    // 4. Top-Center Match Bar (native desktop / smoke; web shell renders its own header on wasm32)
    if !st.web_shell_overlay {
        let mins = (st.remaining_s as u32) / 60;
        let secs = (st.remaining_s as u32) % 60;
        let header = format!("{}  {:02}:{:02}  K:{} D:{}", st.map_name, mins, secs, st.kills, st.deaths);
        let bar_w = ((header.len() as f32) * 6.0 * (2.3 * ui) + 48.0 * ui).max(340.0 * ui);
        let bar_h = 48.0 * ui;
        let bx = (w - bar_w) * 0.5;
        let by = 16.0 * ui;
        batch.rect(bx, by, bar_w, bar_h, [0.04, 0.06, 0.10, 0.80]);
        batch.rect_outline(bx, by, bar_w, bar_h, 1.5 * ui, [0.35, 0.78, 0.95, 0.50]);
        batch.rect(bx, by, bar_w, 3.0 * ui, [0.28, 0.88, 0.98, 0.85]);
        batch.text_centered(w * 0.5, by + 16.0 * ui, 2.3 * ui, [0.94, 0.97, 1.0, 0.98], &header);
    }

    // 5. Top-Right Performance Telemetry (suppressed when web shell owns top bar) & Kill Feed
    if !st.web_shell_overlay {
        let perf_str = format!(
            "{}X{}  {:.0} FPS ({:.2}MS)  {} DC  {}K TRI",
            width,
            height,
            st.fps,
            st.frame_ms,
            st.draw_calls,
            st.triangles / 1000
        );
        let pw = (perf_str.len() as f32) * 6.0 * (1.75 * ui) + 22.0 * ui;
        batch.rect(w - pw - 16.0 * ui, 16.0 * ui, pw, 28.0 * ui, [0.04, 0.06, 0.09, 0.76]);
        batch.text(
            w - pw - 5.0 * ui,
            24.0 * ui,
            1.75 * ui,
            [0.42, 0.98, 0.80, 0.96],
            &perf_str,
        );
    }
    if !st.tour_mode {
        let kf_top = if st.web_shell_overlay { 76.0 * ui } else { 54.0 * ui };
        for (i, line) in st.kill_feed.iter().rev().take(4).enumerate() {
            let ky = kf_top + i as f32 * 26.0 * ui;
            let kw = (line.len() as f32) * 6.0 * (1.7 * ui) + 20.0 * ui;
            batch.rect(w - kw - 16.0 * ui, ky, kw, 22.0 * ui, [0.07, 0.05, 0.07, 0.78]);
            batch.rect(w - 19.0 * ui, ky, 3.0 * ui, 22.0 * ui, [1.0, 0.52, 0.28, 0.9]);
            batch.text(w - kw - 7.0 * ui, ky + 5.0 * ui, 1.7 * ui, [1.0, 0.88, 0.76, 0.96], line);
        }
    }

    // 6. Bottom-Left Health Bar & Bottom-Right Ammo / Weapon Bar (hidden in peaceful Tour Mode)
    if st.playing && !st.tour_mode {
        let pad = 22.0 * ui;
        let hp_w = 248.0 * ui;
        let hp_h = 58.0 * ui;
        batch.rect(pad, h - hp_h - pad, hp_w, hp_h, [0.04, 0.06, 0.10, 0.82]);
        batch.rect_outline(pad, h - hp_h - pad, hp_w, hp_h, 1.5 * ui, [0.30, 0.72, 0.86, 0.45]);
        let frac = (st.hp / 100.0).clamp(0.0, 1.0);
        let hp_col = if st.hp > 50.0 {
            [0.24, 0.90, 0.66, 0.96]
        } else if st.hp > 25.0 {
            [0.98, 0.74, 0.24, 0.96]
        } else {
            [0.98, 0.26, 0.22, 0.98]
        };
        batch.rect(pad + 12.0 * ui, h - pad - 18.0 * ui, hp_w - 24.0 * ui, 10.0 * ui, [0.14, 0.18, 0.22, 0.75]);
        batch.rect(pad + 12.0 * ui, h - pad - 18.0 * ui, (hp_w - 24.0 * ui) * frac, 10.0 * ui, hp_col);
        let hp_lbl = if st.shield > 0.05 {
            format!("HP {:3.0}  SHIELD", st.hp)
        } else {
            format!("HP {:3.0}", st.hp)
        };
        batch.text(pad + 12.0 * ui, h - hp_h - pad + 11.0 * ui, 2.5 * ui, [0.95, 0.98, 1.0, 0.98], &hp_lbl);

        // Weapon & Ammo card
        let am_w = 288.0 * ui;
        let am_h = 64.0 * ui;
        let ax = w - am_w - pad;
        let ay = h - am_h - pad;
        batch.rect(ax, ay, am_w, am_h, [0.04, 0.06, 0.10, 0.82]);
        batch.rect_outline(ax, ay, am_w, am_h, 1.5 * ui, [0.30, 0.72, 0.86, 0.45]);
        batch.rect(ax, ay, am_w, 3.0 * ui, [0.28, 0.86, 0.98, 0.85]);
        batch.text(ax + 14.0 * ui, ay + 11.0 * ui, 1.85 * ui, [0.60, 0.88, 1.0, 0.94], st.weapon.label_en());
        let ammo_str = if st.weapon == WeaponKind::Knife {
            "MELEE  LMB/RMB".to_string()
        } else if st.reloading {
            "RELOADING...".to_string()
        } else {
            format!("{:02} / {:03}", st.ammo, st.reserve)
        };
        let low_ammo = st.weapon != WeaponKind::Knife && !st.reloading && st.ammo <= 5;
        let ammo_col = if low_ammo { [1.0, 0.42, 0.30, 0.98] } else { [0.98, 0.98, 1.0, 0.98] };
        batch.text(ax + 14.0 * ui, ay + 34.0 * ui, 2.65 * ui, ammo_col, &ammo_str);
    }

    // 7. Start / Pause Overlay Panel (suppressed on wasm32 where the HTML Studio Drawer floats over the live 3D world)
    if (!st.playing || st.paused) && !st.web_shell_overlay {
        batch.rect(0.0, 0.0, w, h, [0.02, 0.03, 0.05, 0.56]);
        let cw = 690.0 * ui;
        let ch = 480.0 * ui;
        let cx = (w - cw) * 0.5;
        let cy = (h - ch) * 0.5;
        batch.rect(cx, cy, cw, ch, [0.04, 0.06, 0.10, 0.92]);
        batch.rect_outline(cx, cy, cw, ch, 2.0 * ui, [0.28, 0.84, 0.98, 0.76]);
        batch.rect(cx, cy, cw, 4.0 * ui, [0.28, 0.90, 1.0, 0.95]);

        batch.text_centered(w * 0.5, cy + 26.0 * ui, 3.6 * ui, [0.98, 0.98, 1.0, 1.0], st.menu_title);
        batch.text_centered(
            w * 0.5,
            cy + 66.0 * ui,
            1.85 * ui,
            [0.45, 0.94, 0.84, 0.96],
            &format!("RUST ULTRA-LIGHT 2K EDITION  |  {}", st.quality_label),
        );

        let mute_txt = if st.muted { "MUTED" } else { "ON" };
        let map_key_hi = eq_assets::DISTRICT_IDS.len();
        let lines = [
            format!("MAP [1-{map_key_hi}]: {} ({})", st.map_name, st.map_id.to_uppercase()),
            format!("BOTS [+/-]: {}   DIFFICULTY [B]: {}   QUALITY [Q]", st.bot_count, st.bot_diff),
            format!("SENS [[/]]: {:.2}X   AUDIO [M]: {}", st.sensitivity, mute_txt),
            format!("LAN [H=HOST / J=JOIN]: {}", st.lan_status),
            format!("GPU: {}", st.adapter_label),
            "MOVE: WASD | SHIFT SPRINT | C CROUCH | SPACE JUMP | R RELOAD".to_string(),
            "WEAPONS: [1] PRIMARY [2] PISTOL [3] KNIFE [E] RIFLE/SNIPER".to_string(),
            "PRESS [ENTER] OR CLICK TO PLAY   |   [F11] FULLSCREEN".to_string(),
        ];
        for (i, line) in lines.iter().enumerate() {
            let color = if i == lines.len() - 1 {
                [0.25, 1.0, 0.74, 1.0]
            } else if i <= 3 {
                [0.96, 0.92, 0.72, 0.96]
            } else {
                [0.78, 0.85, 0.94, 0.94]
            };
            batch.text(cx + 30.0 * ui, cy + 112.0 * ui + i as f32 * 40.0 * ui, 1.78 * ui, color, line);
        }
    }
}

fn glyph_5x7(ch: char) -> [u8; 7] {
    match ch {
        'A' => [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'B' => [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E],
        'C' => [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E],
        'D' => [0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E],
        'E' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
        'F' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10],
        'G' => [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F],
        'H' => [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'I' => [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
        'J' => [0x07, 0x02, 0x02, 0x02, 0x12, 0x12, 0x0C],
        'K' => [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
        'L' => [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
        'M' => [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
        'N' => [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
        'O' => [0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'P' => [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
        'Q' => [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D],
        'R' => [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
        'S' => [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E],
        'T' => [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
        'U' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'V' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
        'W' => [0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11],
        'X' => [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11],
        'Y' => [0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04],
        'Z' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F],
        '0' => [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
        '1' => [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
        '2' => [0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F],
        '3' => [0x1E, 0x01, 0x01, 0x0E, 0x01, 0x01, 0x1E],
        '4' => [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
        '5' => [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
        '6' => [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
        '7' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
        '8' => [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
        '9' => [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
        ':' => [0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x00],
        '.' => [0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C],
        '-' => [0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00],
        '+' => [0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00],
        '/' => [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
        '|' => [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
        '[' => [0x0E, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0E],
        ']' => [0x0E, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0E],
        '(' => [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
        ')' => [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
        '=' => [0x00, 0x00, 0x1F, 0x00, 0x1F, 0x00, 0x00],
        '%' => [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
        _ => [0x00; 7],
    }
}
