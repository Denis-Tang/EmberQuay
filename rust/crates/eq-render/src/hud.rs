//! Crisp zero-dependency 2D HUD, minimap radar, sniper scope, crosshair, and bitmap text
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

    pub fn rect_outline(&mut self, x: f32, y: f32, w: f32, h: f32, t: f32, color: [f32; 4]) {
        self.rect(x, y, w, t, color);
        self.rect(x, y + h - t, w, t, color);
        self.rect(x, y + t, t, (h - 2.0 * t).max(0.0), color);
        self.rect(x + w - t, y + t, t, (h - 2.0 * t).max(0.0), color);
    }

    /// Crisp 5×7 pixel-art ASCII font (zero external font files, razor sharp at 2K!).
    pub fn text(&mut self, x: f32, y: f32, scale: f32, color: [f32; 4], s: &str) {
        let mut cx = x;
        for ch in s.chars() {
            let bits = glyph_5x7(ch.to_ascii_uppercase());
            for (row, &row_bits) in bits.iter().enumerate() {
                for col in 0..5 {
                    if (row_bits & (1 << (4 - col))) != 0 {
                        self.rect(
                            cx + col as f32 * scale,
                            y + row as f32 * scale,
                            scale,
                            scale,
                            color,
                        );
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
    pub scoped: bool,
    pub crosshair_enemy: bool,
    pub hit_flash: f32,
    pub headshot_flash: bool,
    pub remaining_s: f32,
    pub kills: u32,
    pub deaths: u32,
    pub streak: u32,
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
}

pub fn build_hud(batch: &mut HudBatch, width: u32, height: u32, st: &HudState<'_>) {
    batch.begin(width, height);
    let w = width as f32;
    let h = height as f32;
    let ui = (h / 1080.0).clamp(0.7, 2.2); // scales cleanly for 720p, 1080p, 2K (1440p), 4K

    // 1. Sniper Scope Overlay
    if st.playing && !st.paused && st.scoped {
        let r = h * 0.41;
        let cx = w * 0.5;
        let cy = h * 0.5;
        let dark = [0.01, 0.015, 0.02, 0.96];
        // Mask outer bands
        batch.rect(0.0, 0.0, (cx - r).max(0.0), h, dark);
        batch.rect(cx + r, 0.0, (w - (cx + r)).max(0.0), h, dark);
        batch.rect(cx - r, 0.0, r * 2.0, (cy - r).max(0.0), dark);
        batch.rect(cx - r, cy + r, r * 2.0, (h - (cy + r)).max(0.0), dark);
        // Fine reticle lines
        let line = (2.0 * ui).max(1.5);
        batch.rect(cx - r, cy - line * 0.5, r * 2.0, line, [0.05, 0.05, 0.06, 0.9]);
        batch.rect(cx - line * 0.5, cy - r, line, r * 2.0, [0.05, 0.05, 0.06, 0.9]);
        batch.rect(cx - 3.0 * ui, cy - 3.0 * ui, 6.0 * ui, 6.0 * ui, [1.0, 0.25, 0.2, 0.95]);
    } else if st.playing && !st.paused {
        // 2. Dynamic Crosshair + Hitmarker
        let cx = w * 0.5;
        let cy = h * 0.5;
        let col = if st.crosshair_enemy {
            [1.0, 0.26, 0.22, 0.95]
        } else {
            [0.24, 1.0, 0.72, 0.92]
        };
        let gap = 5.0 * ui;
        let len = 9.0 * ui;
        let th = (2.2 * ui).max(2.0);
        batch.rect(cx - gap - len, cy - th * 0.5, len, th, col);
        batch.rect(cx + gap, cy - th * 0.5, len, th, col);
        batch.rect(cx - th * 0.5, cy - gap - len, th, len, col);
        batch.rect(cx - th * 0.5, cy + gap, th, len, col);
        batch.rect(cx - th * 0.5, cy - th * 0.5, th, th, col);

        if st.hit_flash > 0.01 {
            let hc = if st.headshot_flash {
                [1.0, 0.25, 0.18, st.hit_flash.min(1.0)]
            } else {
                [1.0, 0.92, 0.55, st.hit_flash.min(1.0)]
            };
            let d = 10.0 * ui;
            let s = 4.0 * ui;
            batch.rect(cx - d - s, cy - d - s, s, s, hc);
            batch.rect(cx + d, cy - d - s, s, s, hc);
            batch.rect(cx - d - s, cy + d, s, s, hc);
            batch.rect(cx + d, cy + d, s, s, hc);
        }
    }

    // 3. Top-Left Minimap Radar (during play)
    if st.playing {
        let pad = 20.0 * ui;
        let size = 176.0 * ui;
        batch.rect(pad, pad, size, size, [0.04, 0.06, 0.09, 0.74]);
        batch.rect_outline(pad, pad, size, size, 2.0 * ui, [0.32, 0.76, 0.88, 0.55]);
        let span_x = (st.bounds.max_x - st.bounds.min_x).max(1.0);
        let span_z = (st.bounds.max_z - st.bounds.min_z).max(1.0);
        let inner = size - 16.0 * ui;
        let ox = pad + 8.0 * ui;
        let oy = pad + 8.0 * ui;
        for b in st.blocks {
            if b.top <= 1.2 {
                continue;
            }
            let x0 = ox + ((b.min_x - st.bounds.min_x) / span_x) * inner;
            let z0 = oy + ((b.min_z - st.bounds.min_z) / span_z) * inner;
            let bw = (((b.max_x - b.min_x) / span_x) * inner).max(2.0);
            let bh = (((b.max_z - b.min_z) / span_z) * inner).max(2.0);
            batch.rect(x0, z0, bw, bh, [0.45, 0.56, 0.66, 0.52]);
        }
        for a in st.actors {
            if !a.alive || a.staged {
                continue;
            }
            let px = ox + ((a.x - st.bounds.min_x) / span_x) * inner;
            let pz = oy + ((a.z - st.bounds.min_z) / span_z) * inner;
            let is_me = a.id == st.self_id;
            let dot = (if is_me { 6.5 } else { 5.0 }) * ui;
            let col = if is_me {
                [0.25, 1.0, 0.72, 1.0]
            } else {
                [1.0, 0.34, 0.28, 0.92]
            };
            batch.rect(px - dot * 0.5, pz - dot * 0.5, dot, dot, col);
        }
    }

    // 4. Top-Center Match Bar (Timer / Score / District)
    let mins = (st.remaining_s as u32) / 60;
    let secs = (st.remaining_s as u32) % 60;
    let header = format!("{}  {:02}:{:02}  K:{} D:{}", st.map_name, mins, secs, st.kills, st.deaths);
    let bar_w = ((header.len() as f32) * 6.0 * (2.3 * ui) + 48.0 * ui).max(340.0 * ui);
    let bar_h = 48.0 * ui;
    let bx = (w - bar_w) * 0.5;
    let by = 16.0 * ui;
    batch.rect(bx, by, bar_w, bar_h, [0.05, 0.07, 0.11, 0.76]);
    batch.rect_outline(bx, by, bar_w, bar_h, 1.5 * ui, [0.35, 0.78, 0.95, 0.45]);
    batch.text_centered(w * 0.5, by + 15.0 * ui, 2.3 * ui, [0.92, 0.96, 1.0, 0.96], &header);

    // 5. Top-Right Performance Telemetry & Kill Feed
    let perf_str = format!(
        "{}X{}  {:.0} FPS ({:.2}MS)  {} DC  {}K TRI",
        width,
        height,
        st.fps,
        st.frame_ms,
        st.draw_calls,
        st.triangles / 1000
    );
    let pw = (perf_str.len() as f32) * 6.0 * (1.8 * ui) + 20.0 * ui;
    batch.rect(w - pw - 16.0 * ui, 16.0 * ui, pw, 28.0 * ui, [0.04, 0.06, 0.09, 0.72]);
    batch.text(
        w - pw - 6.0 * ui,
        24.0 * ui,
        1.8 * ui,
        [0.42, 0.96, 0.78, 0.95],
        &perf_str,
    );
    for (i, line) in st.kill_feed.iter().rev().take(4).enumerate() {
        let ky = 54.0 * ui + i as f32 * 26.0 * ui;
        let kw = (line.len() as f32) * 6.0 * (1.7 * ui) + 18.0 * ui;
        batch.rect(w - kw - 16.0 * ui, ky, kw, 22.0 * ui, [0.08, 0.05, 0.07, 0.72]);
        batch.text(w - kw - 7.0 * ui, ky + 5.0 * ui, 1.7 * ui, [1.0, 0.86, 0.74, 0.95], line);
    }

    // 6. Bottom-Left Health Bar & Bottom-Right Ammo / Weapon Bar
    if st.playing {
        let pad = 22.0 * ui;
        let hp_w = 240.0 * ui;
        let hp_h = 54.0 * ui;
        batch.rect(pad, h - hp_h - pad, hp_w, hp_h, [0.05, 0.07, 0.10, 0.78]);
        let frac = (st.hp / 100.0).clamp(0.0, 1.0);
        let hp_col = if st.hp > 40.0 {
            [0.24, 0.88, 0.62, 0.95]
        } else {
            [0.98, 0.30, 0.25, 0.95]
        };
        batch.rect(pad + 10.0 * ui, h - pad - 18.0 * ui, (hp_w - 20.0 * ui) * frac, 10.0 * ui, hp_col);
        let hp_lbl = if st.shield > 0.05 {
            format!("HP {:3.0}  SHIELD", st.hp)
        } else {
            format!("HP {:3.0}", st.hp)
        };
        batch.text(pad + 12.0 * ui, h - hp_h - pad + 11.0 * ui, 2.5 * ui, [0.95, 0.98, 1.0, 0.96], &hp_lbl);

        // Weapon & Ammo card
        let am_w = 280.0 * ui;
        let am_h = 62.0 * ui;
        let ax = w - am_w - pad;
        let ay = h - am_h - pad;
        batch.rect(ax, ay, am_w, am_h, [0.05, 0.07, 0.10, 0.78]);
        batch.text(ax + 14.0 * ui, ay + 10.0 * ui, 1.9 * ui, [0.58, 0.86, 1.0, 0.92], st.weapon.label_en());
        let ammo_str = if st.weapon == WeaponKind::Knife {
            "MELEE  LMB/RMB".to_string()
        } else if st.reloading {
            "RELOADING...".to_string()
        } else {
            format!("{:02} / {:03}", st.ammo, st.reserve)
        };
        batch.text(ax + 14.0 * ui, ay + 32.0 * ui, 2.7 * ui, [0.98, 0.98, 1.0, 0.98], &ammo_str);
    }

    // 7. Start / Pause Overlay Panel
    if !st.playing || st.paused {
        batch.rect(0.0, 0.0, w, h, [0.02, 0.03, 0.05, 0.52]);
        let cw = 640.0 * ui;
        let ch = 430.0 * ui;
        let cx = (w - cw) * 0.5;
        let cy = (h - ch) * 0.5;
        batch.rect(cx, cy, cw, ch, [0.05, 0.07, 0.11, 0.90]);
        batch.rect_outline(cx, cy, cw, ch, 2.0 * ui, [0.28, 0.84, 0.98, 0.72]);

        batch.text_centered(w * 0.5, cy + 26.0 * ui, 3.6 * ui, [0.98, 0.98, 1.0, 1.0], st.menu_title);
        batch.text_centered(
            w * 0.5,
            cy + 66.0 * ui,
            1.9 * ui,
            [0.45, 0.92, 0.82, 0.95],
            &format!("RUST ULTRA-LIGHT 2K EDITION  |  {}", st.quality_label),
        );

        let lines = [
            format!("MAP [1-6]: {} ({})", st.map_name, st.map_id.to_uppercase()),
            format!("BOTS [+/-]: {}   DIFFICULTY [B]: {}", st.bot_count, st.bot_diff),
            format!("LAN [H=HOST / J=JOIN]: {}", st.lan_status),
            format!("GPU: {}", st.adapter_label),
            "CONTROLS: WASD MOVE | SHIFT SPRINT | C CROUCH | SPACE JUMP".to_string(),
            "WEAPONS: [1] RIFLE/SNIPER [2] PISTOL [3] KNIFE [E] SWAP PRIMARY".to_string(),
            "PRESS [ENTER] OR CLICK TO PLAY   |   [F11] FULLSCREEN".to_string(),
        ];
        for (i, line) in lines.iter().enumerate() {
            let color = if i == lines.len() - 1 {
                [0.25, 1.0, 0.72, 1.0]
            } else if i <= 2 {
                [0.95, 0.92, 0.72, 0.96]
            } else {
                [0.78, 0.84, 0.92, 0.92]
            };
            batch.text(cx + 34.0 * ui, cy + 118.0 * ui + i as f32 * 40.0 * ui, 1.85 * ui, color, line);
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
