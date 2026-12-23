//! Sculpted low-poly articulated character meshes, high-craft first-person weapon
//! viewmodels (with cylindrical barrels, scopes, tactical gloved hands & muzzle flash),
//! tracers, and soft ground contact shadows — batched into minimal draw calls.

use eq_assets::{BakedVertex, FLAG_ACTOR, FLAG_EMISSIVE, FLAG_METAL};
use eq_core::protocol::ActorSnapshot;
use eq_core::weapons::WeaponKind;
use glam::{Mat4, Vec3};
use std::f32::consts::TAU;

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

    #[inline]
    fn encode_normal(n: Vec3, flags: u8) -> [u8; 4] {
        [
            (n.x * 127.0).round().clamp(-127.0, 127.0) as i8 as u8,
            (n.y * 127.0).round().clamp(-127.0, 127.0) as i8 as u8,
            (n.z * 127.0).round().clamp(-127.0, 127.0) as i8 as u8,
            flags,
        ]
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
        self.add_box_mat(
            Mat4::from_translation(center) * rot,
            half,
            color,
            roughness,
            metalness,
            flags,
            ao,
        );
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
            let nf = Self::encode_normal(n, flags);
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

    /// Smooth-normal tapered cylinder along local +Y (`half_len` in `[-half_len, +half_len]`).
    #[allow(clippy::too_many_arguments)]
    pub fn add_cylinder_y(
        &mut self,
        xform: Mat4,
        r_bot: f32,
        r_top: f32,
        half_len: f32,
        sides: usize,
        color: [u8; 3],
        roughness: u8,
        metalness: u8,
        flags: u8,
        ao: u8,
    ) {
        let sides = sides.clamp(6, 16);
        let needed = sides * 4 + 2;
        if self.vertices.len() + needed > u16::MAX as usize {
            return;
        }
        let side_base = self.vertices.len() as u16;
        let slope_y = (r_bot - r_top) / (2.0 * half_len).max(0.001);
        for i in 0..sides {
            let a = (i as f32 / sides as f32) * TAU;
            let (sa, ca) = a.sin_cos();
            let rn = Vec3::new(ca, slope_y, sa).normalize();
            let n = xform.transform_vector3(rn).normalize_or_zero();
            let nf = Self::encode_normal(n, flags);
            let pb = xform.transform_point3(Vec3::new(ca * r_bot, -half_len, sa * r_bot));
            let pt = xform.transform_point3(Vec3::new(ca * r_top, half_len, sa * r_top));
            self.vertices.push(BakedVertex {
                pos: pb.to_array(),
                normal_flags: nf,
                color_rough: [color[0], color[1], color[2], roughness],
                light_meta: [230, (ao as f32 * 0.88) as u8, metalness, 225],
            });
            self.vertices.push(BakedVertex {
                pos: pt.to_array(),
                normal_flags: nf,
                color_rough: [color[0], color[1], color[2], roughness],
                light_meta: [230, ao, metalness, 225],
            });
        }
        for i in 0..sides {
            let j = (i + 1) % sides;
            let b0 = side_base + (i * 2) as u16;
            let t0 = b0 + 1;
            let b1 = side_base + (j * 2) as u16;
            let t1 = b1 + 1;
            self.indices.extend_from_slice(&[b0, b1, t1, b0, t1, t0]);
        }
        // Top & bottom caps
        for (is_top, r) in [(true, r_top), (false, r_bot)] {
            if r < 1e-4 {
                continue;
            }
            let y = if is_top { half_len } else { -half_len };
            let cap_n = xform
                .transform_vector3(if is_top { Vec3::Y } else { -Vec3::Y })
                .normalize_or_zero();
            let nf = Self::encode_normal(cap_n, flags);
            let center_idx = self.vertices.len() as u16;
            let cp = xform.transform_point3(Vec3::new(0.0, y, 0.0));
            self.vertices.push(BakedVertex {
                pos: cp.to_array(),
                normal_flags: nf,
                color_rough: [color[0], color[1], color[2], roughness],
                light_meta: [230, ao, metalness, 225],
            });
            let ring_start = self.vertices.len() as u16;
            for i in 0..sides {
                let a = (i as f32 / sides as f32) * TAU;
                let (sa, ca) = a.sin_cos();
                let p = xform.transform_point3(Vec3::new(ca * r, y, sa * r));
                self.vertices.push(BakedVertex {
                    pos: p.to_array(),
                    normal_flags: nf,
                    color_rough: [color[0], color[1], color[2], roughness],
                    light_meta: [230, ao, metalness, 225],
                });
            }
            for i in 0..sides {
                let j = (i + 1) % sides;
                if is_top {
                    self.indices.extend_from_slice(&[center_idx, ring_start + j as u16, ring_start + i as u16]);
                } else {
                    self.indices.extend_from_slice(&[center_idx, ring_start + i as u16, ring_start + j as u16]);
                }
            }
        }
    }

    /// Cylinder along local -Z/+Z axis (for gun barrels, suppressors, optics).
    #[allow(clippy::too_many_arguments)]
    pub fn add_cylinder_z(
        &mut self,
        center: Vec3,
        r_back: f32,
        r_front: f32,
        half_len: f32,
        sides: usize,
        color: [u8; 3],
        roughness: u8,
        metalness: u8,
        flags: u8,
        ao: u8,
    ) {
        let xform = Mat4::from_translation(center) * Mat4::from_rotation_x(-std::f32::consts::FRAC_PI_2);
        self.add_cylinder_y(xform, r_back, r_front, half_len, sides, color, roughness, metalness, flags, ao);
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

/// High-readability field kit palettes calibrated so every opponent contrasts clearly
/// against both dark cyberpunk corridors and sunlit plaster/snow districts.
fn actor_palette(appearance: u8, is_bot: bool) -> ([u8; 3], [u8; 3], [u8; 3], [u8; 3]) {
    // (uniform, vest/armor, visor/glow, high-contrast trim/collar)
    match appearance % 6 {
        0 => ([74, 88, 104], [44, 50, 58], [255, 134, 52], [232, 198, 138]),   // Tactical Ember
        1 => ([226, 234, 244], [64, 78, 96], [56, 232, 255], [244, 248, 252]), // Luminous Ceramic
        2 => ([188, 72, 62], [44, 38, 44], [255, 74, 112], [238, 186, 132]),   // Crimson Vanguard
        3 => ([68, 118, 162], [38, 54, 72], [96, 228, 255], [236, 204, 128]),  // Coastal Cobalt
        4 => ([168, 112, 74], [58, 46, 42], [255, 194, 78], [238, 210, 174]),  // Mesa Terracotta
        _ => {
            if is_bot {
                ([82, 118, 88], [44, 54, 48], [255, 108, 74], [220, 228, 184]) // Alpine Ranger
            } else {
                ([62, 116, 166], [38, 56, 74], [86, 242, 212], [234, 240, 246])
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
        let af = FLAG_ACTOR;
        let af_m = FLAG_ACTOR | FLAG_METAL;

        // Ground contact shadow disk (no dynamic shadow map pass needed!)
        builder.add_cylinder_y(
            Mat4::from_translation(Vec3::new(a.x, a.y + 0.012, a.z)),
            0.38,
            0.38,
            0.005,
            8,
            [18, 20, 24],
            250,
            0,
            0,
            90,
        );

        let hip_y = 0.84 - c * 0.34;
        let torso_y = 1.20 - c * 0.46;
        let head_y = 1.62 - c * 0.56;

        // Cylindrical legs + tactical boots
        for (side, s_ang) in [(-0.125_f32, swing), (0.125_f32, -swing)] {
            let leg_m = base
                * Mat4::from_translation(Vec3::new(side, hip_y * 0.52, 0.0))
                * Mat4::from_rotation_x(s_ang);
            builder.add_cylinder_y(leg_m, 0.088, 0.102, hip_y * 0.48, 8, uniform, 215, 10, af, 215);
            let knee_m = leg_m * Mat4::from_translation(Vec3::new(0.0, -0.02, -0.085));
            builder.add_box_mat(knee_m, Vec3::new(0.055, 0.065, 0.032), armor, 160, 45, af, 230);
            let boot_m = leg_m * Mat4::from_translation(Vec3::new(0.0, -hip_y * 0.43, -0.035));
            builder.add_box_mat(boot_m, Vec3::new(0.095, 0.095, 0.145), [34, 36, 42], 170, 20, af, 190);
        }

        // Pelvis belt + sculpted tactical torso + bright collar/shoulder trim
        builder.add_box_mat(
            base * Mat4::from_translation(Vec3::new(0.0, hip_y, 0.0)),
            Vec3::new(0.21, 0.11, 0.135),
            uniform,
            210,
            12,
            af,
            220,
        );
        builder.add_box_mat(
            base * Mat4::from_translation(Vec3::new(0.0, torso_y, 0.0)),
            Vec3::new(0.24, 0.26, 0.155),
            armor,
            185,
            35,
            af,
            240,
        );
        // High-contrast chest/back plate + tactical collar for 3.6–18m silhouette separation
        builder.add_box_mat(
            base * Mat4::from_translation(Vec3::new(0.0, torso_y + 0.06, -0.155)),
            Vec3::new(0.17, 0.13, 0.032),
            trim,
            145,
            55,
            af,
            250,
        );
        builder.add_box_mat(
            base * Mat4::from_translation(Vec3::new(0.0, torso_y + 0.06, 0.155)),
            Vec3::new(0.16, 0.14, 0.036),
            trim,
            150,
            50,
            af,
            245,
        );
        builder.add_cylinder_y(
            base * Mat4::from_translation(Vec3::new(0.0, torso_y + 0.25, 0.0)),
            0.145,
            0.125,
            0.055,
            8,
            trim,
            165,
            30,
            af,
            250,
        );
        for sx in [-0.26_f32, 0.26_f32] {
            builder.add_box_mat(
                base * Mat4::from_translation(Vec3::new(sx, torso_y + 0.15, 0.0)),
                Vec3::new(0.085, 0.095, 0.12),
                uniform,
                190,
                20,
                af,
                240,
            );
            // Upper arm
            builder.add_cylinder_y(
                base * Mat4::from_translation(Vec3::new(sx * 1.05, torso_y - 0.02, -0.06))
                    * Mat4::from_rotation_x(0.35),
                0.062,
                0.072,
                0.15,
                6,
                uniform,
                205,
                10,
                af,
                230,
            );
        }

        // Sculpted head + contoured tactical helmet + bright glowing visor + helmet rim trim
        let head_m = base
            * Mat4::from_translation(Vec3::new(0.0, head_y, 0.0))
            * Mat4::from_rotation_x(a.pitch * 0.55);
        builder.add_cylinder_y(head_m, 0.112, 0.118, 0.125, 8, [222, 186, 156], 200, 0, af, 245);
        builder.add_cylinder_y(
            head_m * Mat4::from_translation(Vec3::new(0.0, 0.065, 0.008)),
            0.142,
            0.128,
            0.088,
            10,
            trim,
            135,
            65,
            af_m,
            255,
        );
        // Helmet brow crown & glowing tactical visor
        builder.add_box_mat(
            head_m * Mat4::from_translation(Vec3::new(0.0, 0.095, -0.02)),
            Vec3::new(0.115, 0.045, 0.14),
            armor,
            130,
            75,
            af_m,
            255,
        );
        builder.add_box_mat(
            head_m * Mat4::from_translation(Vec3::new(0.0, 0.015, -0.125)),
            Vec3::new(0.112, 0.036, 0.022),
            visor,
            50,
            20,
            FLAG_EMISSIVE,
            255,
        );

        // Held carbine pointing along -Z
        let gun_m = base
            * Mat4::from_translation(Vec3::new(0.18, torso_y + 0.06, -0.28))
            * Mat4::from_rotation_x(a.pitch * 0.65);
        builder.add_box_mat(gun_m, Vec3::new(0.038, 0.048, 0.30), [46, 50, 58], 115, 160, af_m, 245);
        builder.add_box_mat(
            gun_m * Mat4::from_translation(Vec3::new(0.0, 0.045, -0.06)),
            Vec3::new(0.02, 0.018, 0.16),
            visor,
            60,
            20,
            FLAG_EMISSIVE,
            255,
        );

        if a.shield > 0.05 {
            builder.add_box_mat(
                base * Mat4::from_translation(Vec3::new(0.0, head_y + 0.24, 0.0)),
                Vec3::new(0.13, 0.018, 0.018),
                [90, 225, 255],
                40,
                0,
                FLAG_EMISSIVE,
                255,
            );
        }
    }
}

/// Add an articulated gloved hand + wrist guard + forearm sleeve to a viewmodel.
fn add_gloved_hand(
    b: &mut MeshBuilder,
    palm_pos: Vec3,
    forearm_dir: Vec3,
    is_left: bool,
) {
    let glove = [40, 44, 52];
    let knuckle = [70, 76, 88];
    let trim = [184, 152, 98];
    let sleeve = [58, 66, 78];
    let side = if is_left { -1.0_f32 } else { 1.0_f32 };

    // Sculpted palm + armored knuckle guard
    b.add_box(palm_pos, Vec3::new(0.032, 0.026, 0.044), side * -0.14, 0.08, glove, 195, 18, 0, 238);
    b.add_box(
        palm_pos + Vec3::new(side * 0.008, 0.022, -0.014),
        Vec3::new(0.028, 0.009, 0.020),
        side * -0.14,
        0.10,
        knuckle,
        130,
        95,
        FLAG_METAL,
        245,
    );
    // Articulated thumb + curled fingers
    b.add_box(
        palm_pos + Vec3::new(-side * 0.030, 0.012, -0.018),
        Vec3::new(0.011, 0.011, 0.026),
        side * 0.28,
        0.24,
        glove,
        195,
        12,
        0,
        240,
    );
    for fi in 0..3 {
        let z_off = -0.028 + fi as f32 * 0.016;
        b.add_box(
            palm_pos + Vec3::new(-side * 0.014, -0.018, z_off),
            Vec3::new(0.016, 0.010, 0.0065),
            0.0,
            0.18,
            glove,
            200,
            10,
            0,
            225,
        );
    }

    // Wrist cuff + smooth cylindrical tactical forearm sleeve
    let dir = forearm_dir.normalize_or_zero();
    let up = if dir.y.abs() < 0.92 { Vec3::Y } else { Vec3::X };
    let right = up.cross(dir).normalize();
    let ortho_up = dir.cross(right).normalize();
    let cuff_center = palm_pos + dir * 0.055;
    let cuff_mat = Mat4::from_cols(
        right.extend(0.0),
        dir.extend(0.0),
        ortho_up.extend(0.0),
        cuff_center.extend(1.0),
    );
    b.add_cylinder_y(cuff_mat, 0.034, 0.038, 0.024, 8, trim, 145, 70, FLAG_METAL, 240);

    let arm_center = palm_pos + dir * 0.165;
    let arm_mat = Mat4::from_cols(
        right.extend(0.0),
        dir.extend(0.0),
        ortho_up.extend(0.0),
        arm_center.extend(1.0),
    );
    b.add_cylinder_y(arm_mat, 0.038, 0.048, 0.095, 8, sleeve, 210, 12, 0, 232);
}

/// Build sculpted first-person viewmodel geometry for each of the 4 weapons (~1,200 tris each, 1 draw call).
pub fn build_viewmodel_mesh(weapon: WeaponKind) -> MeshBuilder {
    let mut b = MeshBuilder::default();
    let dark_metal = [44, 48, 56];
    let gunmetal = [78, 86, 98];
    let brushed_steel = [166, 176, 188];
    let carbon = [34, 38, 44];
    let ceramic = [224, 230, 238];
    let accent_slate = [58, 72, 86];
    let cyan = [56, 232, 255];
    let ember = [255, 134, 58];
    let crimson = [208, 62, 74];

    match weapon {
        WeaponKind::Rifle => {
            // Lower milled receiver + angled cheek chamfer
            b.add_box(Vec3::new(0.0, -0.004, -0.04), Vec3::new(0.027, 0.038, 0.175), 0.0, 0.0, dark_metal, 115, 165, FLAG_METAL, 245);
            // Upper white-ceramic tactical shroud + beveled top Picatinny rail
            b.add_box(Vec3::new(0.0, 0.034, -0.055), Vec3::new(0.030, 0.015, 0.185), 0.0, 0.0, ceramic, 95, 35, 0, 255);
            b.add_box(Vec3::new(0.0, 0.051, -0.10), Vec3::new(0.015, 0.005, 0.24), 0.0, 0.0, carbon, 110, 140, FLAG_METAL, 245);
            for slot in 0..8 {
                let z = 0.08 - slot as f32 * 0.044;
                b.add_box(Vec3::new(0.0, 0.057, z), Vec3::new(0.014, 0.0028, 0.009), 0.0, 0.0, gunmetal, 100, 170, FLAG_METAL, 250);
            }
            // Ejection port + charging handle on right side
            b.add_box(Vec3::new(0.028, 0.016, -0.02), Vec3::new(0.004, 0.011, 0.038), 0.0, 0.0, carbon, 140, 120, FLAG_METAL, 220);
            b.add_box(Vec3::new(0.038, 0.024, -0.11), Vec3::new(0.014, 0.006, 0.007), 0.0, 0.0, brushed_steel, 75, 220, FLAG_METAL, 250);

            // Sculpted octagonal handguard + ventilated slots + glowing cyan side conduits
            b.add_box(Vec3::new(0.0, 0.010, -0.305), Vec3::new(0.028, 0.030, 0.135), 0.0, 0.0, ceramic, 105, 40, 0, 250);
            b.add_box(Vec3::new(0.0, -0.018, -0.305), Vec3::new(0.022, 0.010, 0.125), 0.0, 0.0, carbon, 140, 110, FLAG_METAL, 230);
            for sx in [-0.0295_f32, 0.0295_f32] {
                b.add_box(Vec3::new(sx, 0.014, -0.305), Vec3::new(0.0035, 0.0055, 0.112), 0.0, 0.0, cyan, 40, 0, FLAG_EMISSIVE, 255);
                for v in 0..4 {
                    let vz = -0.22 - v as f32 * 0.052;
                    b.add_box(Vec3::new(sx, -0.002, vz), Vec3::new(0.004, 0.006, 0.014), 0.0, 0.0, carbon, 150, 120, FLAG_METAL, 210);
                }
            }
            // Angled tactical foregrip
            b.add_box(Vec3::new(0.0, -0.042, -0.295), Vec3::new(0.015, 0.022, 0.042), 0.0, 0.35, carbon, 165, 45, 0, 230);

            // Cylindrical fluted barrel + gas block + ported muzzle compensator
            b.add_cylinder_z(Vec3::new(0.0, 0.016, -0.495), 0.012, 0.0105, 0.095, 10, brushed_steel, 72, 225, FLAG_METAL, 250);
            b.add_cylinder_z(Vec3::new(0.0, 0.016, -0.595), 0.0165, 0.015, 0.036, 8, dark_metal, 95, 195, FLAG_METAL, 250);
            b.add_cylinder_z(Vec3::new(0.0, 0.016, -0.632), 0.011, 0.011, 0.004, 8, carbon, 160, 120, 0, 180);

            // Sleek chamfered holographic sight housing + glowing reticle dot & micro ticks
            b.add_box(Vec3::new(0.0, 0.063, -0.025), Vec3::new(0.023, 0.006, 0.052), 0.0, 0.0, dark_metal, 95, 175, FLAG_METAL, 250);
            for sx in [-0.022_f32, 0.022_f32] {
                b.add_box(Vec3::new(sx, 0.088, -0.025), Vec3::new(0.0042, 0.023, 0.034), 0.0, 0.0, gunmetal, 95, 175, FLAG_METAL, 252);
            }
            b.add_box(Vec3::new(0.0, 0.112, -0.025), Vec3::new(0.024, 0.0045, 0.034), 0.0, 0.0, dark_metal, 95, 175, FLAG_METAL, 255);
            // Glowing crisp center holo dot + horizontal wings
            b.add_box(Vec3::new(0.0, 0.088, -0.025), Vec3::new(0.0022, 0.0022, 0.002), 0.0, 0.0, cyan, 30, 0, FLAG_EMISSIVE, 255);
            for sx in [-0.009_f32, 0.009_f32] {
                b.add_box(Vec3::new(sx, 0.088, -0.025), Vec3::new(0.0032, 0.001, 0.0015), 0.0, 0.0, cyan, 30, 0, FLAG_EMISSIVE, 255);
            }

            // Curved 2-segment magazine with metal baseplate + ergonomic pistol grip + stock cheek
            b.add_box(Vec3::new(0.0, -0.068, -0.11), Vec3::new(0.017, 0.044, 0.034), 0.0, 0.14, carbon, 130, 120, FLAG_METAL, 232);
            b.add_box(Vec3::new(0.0, -0.125, -0.126), Vec3::new(0.0165, 0.042, 0.032), 0.0, 0.30, dark_metal, 125, 135, FLAG_METAL, 224);
            b.add_box(Vec3::new(0.0, -0.165, -0.138), Vec3::new(0.019, 0.007, 0.036), 0.0, 0.30, gunmetal, 100, 175, FLAG_METAL, 230);
            b.add_box(Vec3::new(0.0, -0.068, 0.042), Vec3::new(0.017, 0.056, 0.025), 0.0, -0.28, carbon, 185, 20, 0, 225);
            b.add_box(Vec3::new(0.0, 0.008, 0.185), Vec3::new(0.022, 0.030, 0.085), 0.0, 0.0, accent_slate, 135, 90, FLAG_METAL, 235);

            // Articulated left support hand + right trigger hand
            add_gloved_hand(&mut b, Vec3::new(-0.020, -0.038, -0.285), Vec3::new(-0.68, -0.45, 0.58), true);
            add_gloved_hand(&mut b, Vec3::new(0.012, -0.068, 0.048), Vec3::new(0.55, -0.42, 0.72), false);
        }
        WeaponKind::Sniper => {
            // Precision tactical sniper chassis + fluted heavy cylindrical barrel
            b.add_box(Vec3::new(0.0, -0.004, -0.09), Vec3::new(0.029, 0.038, 0.25), 0.0, 0.0, accent_slate, 120, 135, FLAG_METAL, 248);
            b.add_box(Vec3::new(0.0, 0.028, -0.12), Vec3::new(0.024, 0.012, 0.22), 0.0, 0.0, dark_metal, 100, 175, FLAG_METAL, 252);
            b.add_cylinder_z(Vec3::new(0.0, 0.014, -0.54), 0.016, 0.013, 0.25, 10, brushed_steel, 68, 230, FLAG_METAL, 252);
            b.add_cylinder_z(Vec3::new(0.0, 0.014, -0.81), 0.023, 0.021, 0.044, 8, dark_metal, 90, 200, FLAG_METAL, 252);
            // High-power cylindrical scope tube + front bell + elevation/windage turrets + amber optic ring
            b.add_cylinder_z(Vec3::new(0.0, 0.075, -0.09), 0.021, 0.021, 0.15, 12, dark_metal, 80, 190, FLAG_METAL, 255);
            b.add_cylinder_z(Vec3::new(0.0, 0.075, -0.265), 0.022, 0.029, 0.048, 12, gunmetal, 80, 195, FLAG_METAL, 255);
            b.add_cylinder_z(Vec3::new(0.0, 0.075, -0.318), 0.0295, 0.0295, 0.007, 12, ember, 40, 0, FLAG_EMISSIVE, 255);
            b.add_cylinder_z(Vec3::new(0.0, 0.075, 0.068), 0.025, 0.022, 0.024, 12, dark_metal, 85, 185, FLAG_METAL, 255);
            // Scope mount rings + turrets
            for mz in [-0.15_f32, -0.01_f32] {
                b.add_box(Vec3::new(0.0, 0.048, mz), Vec3::new(0.018, 0.014, 0.012), 0.0, 0.0, carbon, 100, 165, FLAG_METAL, 245);
            }
            b.add_cylinder_y(Mat4::from_translation(Vec3::new(0.0, 0.102, -0.09)), 0.010, 0.010, 0.012, 8, gunmetal, 85, 195, FLAG_METAL, 255);
            // Cylindrical bolt handle & oversized tactical knob + box magazine
            b.add_box(Vec3::new(0.038, 0.018, 0.025), Vec3::new(0.024, 0.006, 0.006), 0.0, 0.0, brushed_steel, 68, 230, FLAG_METAL, 250);
            b.add_cylinder_y(Mat4::from_translation(Vec3::new(0.062, 0.012, 0.025)), 0.011, 0.011, 0.012, 8, carbon, 130, 140, FLAG_METAL, 250);
            b.add_box(Vec3::new(0.0, -0.072, -0.095), Vec3::new(0.020, 0.052, 0.048), 0.0, 0.04, dark_metal, 125, 130, FLAG_METAL, 230);
            // Hands
            add_gloved_hand(&mut b, Vec3::new(-0.024, -0.036, -0.295), Vec3::new(-0.68, -0.45, 0.58), true);
            add_gloved_hand(&mut b, Vec3::new(0.014, -0.064, 0.062), Vec3::new(0.55, -0.42, 0.72), false);
        }
        WeaponKind::Pistol => {
            // Two-tone milled brushed-steel slide with ejection port & rear serrations
            b.add_box(Vec3::new(0.0, 0.022, -0.118), Vec3::new(0.0175, 0.021, 0.116), 0.0, 0.0, brushed_steel, 78, 210, FLAG_METAL, 252);
            b.add_box(Vec3::new(0.0, 0.039, -0.118), Vec3::new(0.014, 0.005, 0.112), 0.0, 0.0, gunmetal, 90, 195, FLAG_METAL, 255);
            b.add_cylinder_z(Vec3::new(0.0, 0.024, -0.238), 0.0085, 0.0085, 0.012, 8, dark_metal, 80, 215, FLAG_METAL, 245);
            // Matte polymer frame + underbarrel rail + trigger guard
            b.add_box(Vec3::new(0.0, -0.005, -0.112), Vec3::new(0.0165, 0.013, 0.106), 0.0, 0.0, carbon, 155, 55, 0, 240);
            b.add_box(Vec3::new(0.0, -0.028, -0.072), Vec3::new(0.005, 0.004, 0.032), 0.0, 0.0, carbon, 155, 55, 0, 225);
            b.add_box(Vec3::new(0.0, -0.058, -0.018), Vec3::new(0.016, 0.052, 0.026), 0.0, -0.24, carbon, 180, 25, 0, 232);
            // Glowing tritium 3-dot iron sights (ember front, dual cyan rear)
            b.add_box(Vec3::new(0.0, 0.046, -0.218), Vec3::new(0.0028, 0.0042, 0.004), 0.0, 0.0, ember, 30, 0, FLAG_EMISSIVE, 255);
            for sx in [-0.0095_f32, 0.0095_f32] {
                b.add_box(Vec3::new(sx, 0.046, -0.014), Vec3::new(0.0028, 0.004, 0.004), 0.0, 0.0, cyan, 30, 0, FLAG_EMISSIVE, 255);
            }
            // Two-hand combat pistol grip
            add_gloved_hand(&mut b, Vec3::new(0.010, -0.056, -0.012), Vec3::new(0.50, -0.45, 0.74), false);
            add_gloved_hand(&mut b, Vec3::new(-0.014, -0.058, -0.018), Vec3::new(-0.50, -0.45, 0.74), true);
        }
        WeaponKind::Knife => {
            // Sculpted twin butterfly knife handles (carbon safe handle + anodized crimson bite handle)
            b.add_box(Vec3::new(-0.004, -0.014, 0.022), Vec3::new(0.010, 0.014, 0.074), 0.0, 0.0, dark_metal, 100, 185, FLAG_METAL, 248);
            b.add_box(Vec3::new(0.018, -0.022, 0.032), Vec3::new(0.0085, 0.011, 0.070), -0.22, 0.0, crimson, 95, 165, FLAG_METAL, 248);
            // Pivot bolster pins
            for sx in [-0.004_f32, 0.010_f32] {
                b.add_cylinder_y(
                    Mat4::from_translation(Vec3::new(sx, -0.008, -0.048)) * Mat4::from_rotation_z(std::f32::consts::FRAC_PI_2),
                    0.006,
                    0.006,
                    0.014,
                    8,
                    brushed_steel,
                    65,
                    235,
                    FLAG_METAL,
                    255,
                );
            }
            // Curved multi-segment swept tanto blade + razor glowing edge
            b.add_box(Vec3::new(0.0, 0.002, -0.105), Vec3::new(0.0032, 0.018, 0.062), 0.0, 0.04, [214, 224, 236], 38, 245, FLAG_METAL, 255);
            b.add_box(Vec3::new(0.0, 0.010, -0.195), Vec3::new(0.0028, 0.015, 0.048), 0.0, 0.14, [224, 232, 242], 35, 250, FLAG_METAL, 255);
            b.add_box(Vec3::new(0.0, -0.014, -0.110), Vec3::new(0.0038, 0.003, 0.060), 0.0, 0.04, cyan, 30, 0, FLAG_EMISSIVE, 255);
            b.add_box(Vec3::new(0.0, -0.003, -0.196), Vec3::new(0.0035, 0.0028, 0.044), 0.0, 0.14, cyan, 30, 0, FLAG_EMISSIVE, 255);
            // Right gloved grip + forearm
            add_gloved_hand(&mut b, Vec3::new(0.004, -0.022, 0.042), Vec3::new(0.48, -0.44, 0.76), false);
        }
    }
    b
}
