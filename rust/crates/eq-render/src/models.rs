//! Procedural low-poly articulated character meshes, 4 first-person weapon viewmodels,
//! tracers, impact sparks, and soft ground contact shadows.
//! Zero heavy textures or bone skinning overhead — batched into minimal dynamic draw calls.

use eq_assets::{BakedVertex, FLAG_EMISSIVE, FLAG_METAL};
use eq_core::protocol::ActorSnapshot;
use eq_core::weapons::WeaponKind;
use glam::{Mat4, Vec3};

#[derive(Default)]
pub struct MeshBuilder {
    pub vertices: Vec<BakedVertex>,
    pub indices: Vec<u16>,
}

impl MeshBuilder {
    pub fn clear(&mut self) {
        self.vertices.clear();
        self.indices.clear();
    }

    pub fn add_box(
        &mut self,
        center: Vec3,
        half: Vec3,
        yaw: f32,
        pitch: f32,
        color: [u8; 3],
        roughness: u8,
        metalness: u8,
        flags: u8,
        ao: u8,
    ) {
        let rot = Mat4::from_rotation_y(yaw) * Mat4::from_rotation_x(pitch);
        self.add_box_mat(Mat4::from_translation(center) * rot, half, color, roughness, metalness, flags, ao);
    }

    pub fn add_box_mat(
        &mut self,
        xform: Mat4,
        half: Vec3,
        color: [u8; 3],
        roughness: u8,
        metalness: u8,
        flags: u8,
        ao: u8,
    ) {
        let faces: [([f32; 3], [[f32; 3]; 4]); 6] = [
            ([0.0, 0.0, 1.0], [[-1.0, -1.0, 1.0], [1.0, -1.0, 1.0], [1.0, 1.0, 1.0], [-1.0, 1.0, 1.0]]),
            ([0.0, 0.0, -1.0], [[1.0, -1.0, -1.0], [-1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [1.0, 1.0, -1.0]]),
            ([1.0, 0.0, 0.0], [[1.0, -1.0, 1.0], [1.0, -1.0, -1.0], [1.0, 1.0, -1.0], [1.0, 1.0, 1.0]]),
            ([-1.0, 0.0, 0.0], [[-1.0, -1.0, -1.0], [-1.0, -1.0, 1.0], [-1.0, 1.0, 1.0], [-1.0, 1.0, -1.0]]),
            ([0.0, 1.0, 0.0], [[-1.0, 1.0, 1.0], [1.0, 1.0, 1.0], [1.0, 1.0, -1.0], [-1.0, 1.0, -1.0]]),
            ([0.0, -1.0, 0.0], [[-1.0, -1.0, -1.0], [1.0, -1.0, -1.0], [1.0, -1.0, 1.0], [-1.0, -1.0, 1.0]]),
        ];
        if self.vertices.len() + 24 > u16::MAX as usize {
            return;
        }
        for (n_raw, corners) in faces {
            let base = self.vertices.len() as u16;
            let n = xform.transform_vector3(Vec3::from_array(n_raw)).normalize_or_zero();
            let nf = [
                (n.x * 127.0).round().clamp(-127.0, 127.0) as i8 as u8,
                (n.y * 127.0).round().clamp(-127.0, 127.0) as i8 as u8,
                (n.z * 127.0).round().clamp(-127.0, 127.0) as i8 as u8,
                flags,
            ];
            let face_ao = if n_raw[1] < -0.5 { (ao as f32 * 0.72) as u8 } else { ao };
            for c in corners {
                let p = xform.transform_point3(Vec3::new(c[0] * half.x, c[1] * half.y, c[2] * half.z));
                self.vertices.push(BakedVertex {
                    pos: p.to_array(),
                    normal_flags: nf,
                    color_rough: [color[0], color[1], color[2], roughness],
                    light_meta: [230, face_ao, metalness, 225],
                });
            }
            self.indices
                .extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
        }
    }

    pub fn add_tracer(&mut self, a: Vec3, b: Vec3, radius: f32, color: [u8; 3]) {
        let dir = b - a;
        let len = dir.length();
        if len < 0.05 {
            return;
        }
        let fwd = dir / len;
        let up = if fwd.y.abs() < 0.95 { Vec3::Y } else { Vec3::X };
        let right = fwd.cross(up).normalize();
        let u = right.cross(fwd).normalize();
        let mid = (a + b) * 0.5;
        let xform = Mat4::from_cols(
            right.extend(0.0),
            u.extend(0.0),
            fwd.extend(0.0),
            mid.extend(1.0),
        );
        self.add_box_mat(
            xform,
            Vec3::new(radius, radius, len * 0.5),
            color,
            60,
            0,
            FLAG_EMISSIVE,
            255,
        );
    }
}

/// Archetype palettes matching Ember Quay's Tactical, Luminous, Shadow, and Cobalt field kits.
fn actor_palette(appearance: u8, is_bot: bool) -> ([u8; 3], [u8; 3], [u8; 3], [u8; 3]) {
    // (uniform, vest/armor, visor/glow, trim)
    match appearance % 6 {
        0 => ([54, 66, 78], [42, 46, 52], [255, 130, 56], [198, 174, 132]),    // Tactical Ember
        1 => ([224, 232, 240], [66, 78, 94], [52, 230, 255], [238, 244, 248]), // Luminous Ceramic
        2 => ([34, 36, 42], [48, 34, 38], [255, 58, 96], [186, 84, 62]),       // Shadow Obsidian
        3 => ([46, 78, 108], [38, 52, 68], [96, 224, 255], [218, 186, 114]),   // Coastal Cobalt
        4 => ([108, 76, 58], [62, 48, 42], [255, 186, 78], [210, 178, 144]),   // Mesa Terracotta
        _ => {
            if is_bot {
                ([62, 82, 66], [42, 52, 46], [255, 102, 74], [176, 188, 152])  // Alpine Ranger
            } else {
                ([52, 92, 132], [38, 54, 72], [86, 240, 210], [220, 226, 234])
            }
        }
    }
}

/// Append all visible bots & remote players (plus cheap ground contact shadows) into a single dynamic mesh.
pub fn append_actors_mesh(
    builder: &mut MeshBuilder,
    actors: &[ActorSnapshot],
    self_id: Option<&str>,
    time: f32,
) {
    for a in actors {
        if !a.alive || a.staged || self_id == Some(a.id.as_str()) {
            continue;
        }
        let (uniform, armor, visor, trim) = actor_palette(a.appearance, a.is_bot);
        let c = a.crouch;
        let speed = a.vx.hypot(a.vz);
        let phase = time * (6.5 + speed * 0.7) + (a.appearance as f32 * 1.7);
        let swing = (speed / 5.5).min(1.0) * phase.sin() * 0.42;

        let base = Mat4::from_translation(Vec3::new(a.x, a.y, a.z)) * Mat4::from_rotation_y(a.yaw);

        // Ultra-cheap soft ground contact shadow quad (eliminates dynamic shadow map pass!)
        builder.add_box_mat(
            Mat4::from_translation(Vec3::new(a.x, a.y + 0.015, a.z)),
            Vec3::new(0.36, 0.005, 0.36),
            [18, 20, 24],
            250,
            0,
            0,
            90,
        );

        let hip_y = 0.84 - c * 0.34;
        let torso_y = 1.18 - c * 0.48;
        let head_y = 1.60 - c * 0.58;

        // Left & right legs + boots
        for (side, s_ang) in [(-0.12_f32, swing), (0.12_f32, -swing)] {
            let leg_m = base
                * Mat4::from_translation(Vec3::new(side, hip_y * 0.5, 0.0))
                * Mat4::from_rotation_x(s_ang);
            builder.add_box_mat(leg_m, Vec3::new(0.095, hip_y * 0.48, 0.105), uniform, 220, 8, 0, 200);
            let boot_m = leg_m * Mat4::from_translation(Vec3::new(0.0, -hip_y * 0.42, -0.03));
            builder.add_box_mat(boot_m, Vec3::new(0.10, 0.10, 0.14), [34, 34, 38], 180, 15, 0, 175);
        }

        // Pelvis & tactical torso vest
        builder.add_box_mat(
            base * Mat4::from_translation(Vec3::new(0.0, hip_y, 0.0)),
            Vec3::new(0.20, 0.11, 0.13),
            uniform,
            220,
            8,
            0,
            210,
        );
        builder.add_box_mat(
            base * Mat4::from_translation(Vec3::new(0.0, torso_y, 0.0)),
            Vec3::new(0.23, 0.25, 0.15),
            armor,
            195,
            25,
            0,
            235,
        );
        // High-contrast chest/shoulder accents for 2K silhouette clarity
        builder.add_box_mat(
            base * Mat4::from_translation(Vec3::new(0.0, torso_y + 0.08, -0.155)),
            Vec3::new(0.15, 0.09, 0.03),
            trim,
            165,
            40,
            0,
            245,
        );
        for sx in [-0.25_f32, 0.25_f32] {
            builder.add_box_mat(
                base * Mat4::from_translation(Vec3::new(sx, torso_y + 0.16, 0.0)),
                Vec3::new(0.075, 0.08, 0.11),
                uniform,
                200,
                15,
                0,
                235,
            );
        }

        // Head + helmet + glowing visor strip (instant headshot readability!)
        let head_m = base
            * Mat4::from_translation(Vec3::new(0.0, head_y, 0.0))
            * Mat4::from_rotation_x(a.pitch * 0.55);
        builder.add_box_mat(head_m, Vec3::new(0.115, 0.13, 0.125), [212, 176, 148], 210, 0, 0, 240);
        builder.add_box_mat(
            head_m * Mat4::from_translation(Vec3::new(0.0, 0.055, 0.01)),
            Vec3::new(0.132, 0.095, 0.145),
            armor,
            145,
            60,
            FLAG_METAL,
            250,
        );
        builder.add_box_mat(
            head_m * Mat4::from_translation(Vec3::new(0.0, 0.018, -0.128)),
            Vec3::new(0.105, 0.032, 0.018),
            visor,
            60,
            20,
            FLAG_EMISSIVE,
            255,
        );

        // Arms & held carbine pointing along -Z
        let gun_m = base
            * Mat4::from_translation(Vec3::new(0.18, torso_y + 0.06, -0.26))
            * Mat4::from_rotation_x(a.pitch * 0.65);
        builder.add_box_mat(gun_m, Vec3::new(0.04, 0.05, 0.32), [44, 48, 54], 120, 150, FLAG_METAL, 240);
        builder.add_box_mat(
            gun_m * Mat4::from_translation(Vec3::new(0.0, 0.045, -0.05)),
            Vec3::new(0.02, 0.02, 0.16),
            visor,
            70,
            20,
            FLAG_EMISSIVE,
            255,
        );
        // Spawn shield indicator halo when protected
        if a.shield > 0.05 {
            builder.add_box_mat(
                base * Mat4::from_translation(Vec3::new(0.0, head_y + 0.22, 0.0)),
                Vec3::new(0.12, 0.018, 0.018),
                [90, 225, 255],
                40,
                0,
                FLAG_EMISSIVE,
                255,
            );
        }
    }
}

/// Build crisp static first-person viewmodel geometry for each of the 4 weapons.
pub fn build_viewmodel_mesh(weapon: WeaponKind) -> MeshBuilder {
    let mut b = MeshBuilder::default();
    let glove = [42, 46, 54];
    let cuff = [74, 82, 96];
    let dark_metal = [48, 52, 60];
    let light_metal = [164, 174, 186];
    let ceramic = [226, 232, 240];
    let cyan = [62, 232, 255];
    let ember = [255, 138, 66];

    match weapon {
        WeaponKind::Rifle => {
            // Receiver & ceramic top shroud
            b.add_box(Vec3::new(0.0, 0.0, -0.05), Vec3::new(0.032, 0.044, 0.18), 0.0, 0.0, dark_metal, 120, 145, FLAG_METAL, 245);
            b.add_box(Vec3::new(0.0, 0.034, -0.06), Vec3::new(0.034, 0.018, 0.19), 0.0, 0.0, ceramic, 100, 35, 0, 255);
            // Handguard + glowing side rails
            b.add_box(Vec3::new(0.0, 0.008, -0.31), Vec3::new(0.030, 0.034, 0.13), 0.0, 0.0, ceramic, 110, 40, 0, 250);
            for sx in [-0.032_f32, 0.032_f32] {
                b.add_box(Vec3::new(sx, 0.012, -0.31), Vec3::new(0.004, 0.006, 0.115), 0.0, 0.0, cyan, 40, 0, FLAG_EMISSIVE, 255);
            }
            // Barrel & muzzle brake
            b.add_box(Vec3::new(0.0, 0.015, -0.49), Vec3::new(0.012, 0.012, 0.09), 0.0, 0.0, light_metal, 80, 210, FLAG_METAL, 250);
            b.add_box(Vec3::new(0.0, 0.015, -0.58), Vec3::new(0.018, 0.018, 0.032), 0.0, 0.0, dark_metal, 100, 180, FLAG_METAL, 250);
            // Holographic sight housing + crisp glowing reticle dot
            b.add_box(Vec3::new(0.0, 0.064, -0.02), Vec3::new(0.026, 0.006, 0.050), 0.0, 0.0, dark_metal, 100, 160, FLAG_METAL, 250);
            for sx in [-0.024_f32, 0.024_f32] {
                b.add_box(Vec3::new(sx, 0.088, -0.02), Vec3::new(0.004, 0.024, 0.038), 0.0, 0.0, dark_metal, 100, 160, FLAG_METAL, 250);
            }
            b.add_box(Vec3::new(0.0, 0.112, -0.02), Vec3::new(0.026, 0.004, 0.038), 0.0, 0.0, dark_metal, 100, 160, FLAG_METAL, 250);
            b.add_box(Vec3::new(0.0, 0.088, -0.02), Vec3::new(0.0025, 0.0025, 0.002), 0.0, 0.0, cyan, 30, 0, FLAG_EMISSIVE, 255);
            // Magazine & grips
            b.add_box(Vec3::new(0.0, -0.095, -0.11), Vec3::new(0.020, 0.085, 0.036), 0.0, 0.22, dark_metal, 130, 110, FLAG_METAL, 225);
            b.add_box(Vec3::new(0.0, -0.072, 0.04), Vec3::new(0.018, 0.058, 0.026), 0.0, -0.28, glove, 190, 10, 0, 220);
            // Left & right gloved hands + forearms
            b.add_box(Vec3::new(-0.025, -0.035, -0.27), Vec3::new(0.036, 0.032, 0.055), 0.18, 0.12, glove, 195, 15, 0, 235);
            b.add_box(Vec3::new(-0.11, -0.10, -0.14), Vec3::new(0.038, 0.036, 0.14), 0.45, 0.35, cuff, 210, 10, 0, 230);
            b.add_box(Vec3::new(0.015, -0.068, 0.045), Vec3::new(0.034, 0.042, 0.046), -0.12, -0.22, glove, 195, 15, 0, 235);
            b.add_box(Vec3::new(0.09, -0.13, 0.18), Vec3::new(0.040, 0.038, 0.13), -0.35, 0.22, cuff, 210, 10, 0, 230);
        }
        WeaponKind::Sniper => {
            // Long precision chassis
            b.add_box(Vec3::new(0.0, 0.0, -0.10), Vec3::new(0.032, 0.042, 0.24), 0.0, 0.0, [44, 54, 62], 125, 130, FLAG_METAL, 245);
            b.add_box(Vec3::new(0.0, 0.014, -0.52), Vec3::new(0.015, 0.015, 0.24), 0.0, 0.0, light_metal, 70, 220, FLAG_METAL, 250);
            b.add_box(Vec3::new(0.0, 0.014, -0.77), Vec3::new(0.022, 0.022, 0.042), 0.0, 0.0, dark_metal, 90, 190, FLAG_METAL, 250);
            // High-power optic tube + amber lens trim
            b.add_box(Vec3::new(0.0, 0.072, -0.12), Vec3::new(0.024, 0.024, 0.18), 0.0, 0.0, dark_metal, 85, 180, FLAG_METAL, 255);
            b.add_box(Vec3::new(0.0, 0.072, -0.305), Vec3::new(0.029, 0.029, 0.012), 0.0, 0.0, ember, 40, 0, FLAG_EMISSIVE, 255);
            // Bolt handle & mag
            b.add_box(Vec3::new(0.045, 0.018, 0.02), Vec3::new(0.026, 0.008, 0.008), 0.0, 0.0, light_metal, 70, 220, FLAG_METAL, 250);
            b.add_box(Vec3::new(0.0, -0.075, -0.09), Vec3::new(0.022, 0.055, 0.048), 0.0, 0.05, dark_metal, 130, 120, FLAG_METAL, 225);
            // Hands
            b.add_box(Vec3::new(-0.028, -0.032, -0.30), Vec3::new(0.036, 0.032, 0.056), 0.16, 0.1, glove, 195, 15, 0, 235);
            b.add_box(Vec3::new(0.016, -0.062, 0.06), Vec3::new(0.034, 0.042, 0.046), -0.1, -0.2, glove, 195, 15, 0, 235);
        }
        WeaponKind::Pistol => {
            // Compact tactical slide & frame
            b.add_box(Vec3::new(0.0, 0.022, -0.12), Vec3::new(0.020, 0.024, 0.115), 0.0, 0.0, light_metal, 85, 195, FLAG_METAL, 250);
            b.add_box(Vec3::new(0.0, -0.006, -0.11), Vec3::new(0.019, 0.014, 0.105), 0.0, 0.0, dark_metal, 145, 95, FLAG_METAL, 240);
            b.add_box(Vec3::new(0.0, -0.058, -0.02), Vec3::new(0.018, 0.055, 0.028), 0.0, -0.25, glove, 190, 10, 0, 230);
            // Glowing tritium iron sights
            b.add_box(Vec3::new(0.0, 0.048, -0.22), Vec3::new(0.003, 0.004, 0.004), 0.0, 0.0, ember, 30, 0, FLAG_EMISSIVE, 255);
            for sx in [-0.010_f32, 0.010_f32] {
                b.add_box(Vec3::new(sx, 0.048, -0.018), Vec3::new(0.003, 0.004, 0.004), 0.0, 0.0, cyan, 30, 0, FLAG_EMISSIVE, 255);
            }
            // Two-hand pistol grip
            b.add_box(Vec3::new(0.0, -0.058, -0.015), Vec3::new(0.038, 0.040, 0.046), 0.0, -0.22, glove, 195, 15, 0, 235);
            b.add_box(Vec3::new(0.075, -0.12, 0.12), Vec3::new(0.038, 0.036, 0.12), -0.32, 0.25, cuff, 210, 10, 0, 230);
            b.add_box(Vec3::new(-0.075, -0.12, 0.12), Vec3::new(0.038, 0.036, 0.12), 0.32, 0.25, cuff, 210, 10, 0, 230);
        }
        WeaponKind::Knife => {
            // Butterfly knife handles + swept glowing-edge blade
            b.add_box(Vec3::new(0.0, -0.015, 0.02), Vec3::new(0.012, 0.016, 0.072), 0.0, 0.0, dark_metal, 110, 175, FLAG_METAL, 245);
            b.add_box(Vec3::new(0.018, -0.022, 0.03), Vec3::new(0.009, 0.012, 0.068), -0.22, 0.0, [188, 68, 76], 110, 150, FLAG_METAL, 245);
            // Swept blade
            b.add_box(Vec3::new(0.0, 0.005, -0.135), Vec3::new(0.0035, 0.022, 0.115), 0.0, 0.06, [215, 224, 235], 45, 240, FLAG_METAL, 255);
            b.add_box(Vec3::new(0.0, -0.016, -0.140), Vec3::new(0.004, 0.0035, 0.110), 0.0, 0.06, cyan, 30, 0, FLAG_EMISSIVE, 255);
            // Grip hand + forearm
            b.add_box(Vec3::new(0.0, -0.020, 0.045), Vec3::new(0.034, 0.038, 0.050), 0.0, 0.0, glove, 195, 15, 0, 235);
            b.add_box(Vec3::new(0.08, -0.10, 0.18), Vec3::new(0.038, 0.036, 0.13), -0.35, 0.25, cuff, 210, 10, 0, 230);
        }
    }
    b
}
