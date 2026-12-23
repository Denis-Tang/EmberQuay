pub mod acoustics;
pub mod bots;
pub mod collision;
pub mod hitboxes;
pub mod match_sim;
pub mod protocol;
pub mod weapons;

#[cfg(test)]
mod tests {
    use crate::acoustics::compute_acoustic_solution;
    use crate::bots::BotDifficulty;
    use crate::collision::{eye_height, BodyState, CollisionWorld, JUMP_SPEED};
    use crate::match_sim::{MatchConfig, MatchSim};
    use crate::protocol::PlayerInput;
    use crate::weapons::WeaponKind;
    use eq_assets::{compute_layout_version, load_embedded_map, DISTRICT_IDS};
    use glam::Vec3;

    #[test]
    fn all_six_maps_pass_collision_spawns_and_60hz_bot_sim() {
        for id in DISTRICT_IDS {
            let map = load_embedded_map(id).expect("load map");
            assert!(map.layout_version.starts_with("eq-layout-v1-"));
            let recomputed = compute_layout_version(&map.bounds, &map.blocks, &map.spawns);
            assert!(recomputed.starts_with("eq-layout-v1-") && recomputed.len() == 29);
            assert_eq!(recomputed, compute_layout_version(&map.bounds, &map.blocks, &map.spawns));

            let world = CollisionWorld::new(map.bounds, map.blocks.clone());
            assert!(
                world.player_fits(map.default_spawn.x, map.default_spawn.y, map.default_spawn.z, 0.0),
                "{id} default spawn fits"
            );

            // Jump arc & landing test
            let mut body = BodyState {
                x: map.default_spawn.x,
                y: map.default_spawn.y,
                z: map.default_spawn.z,
                vy: JUMP_SPEED,
                grounded: false,
                ..Default::default()
            };
            let mut apex = 0.0_f32;
            let mut landed = false;
            for _ in 0..90 {
                let impact = world.step_player(&mut body, 1.0 / 60.0, false);
                apex = apex.max(body.y);
                if impact > 0.0 {
                    landed = true;
                    break;
                }
            }
            assert!(apex > 0.80, "{id} jump height should exceed 0.80m, got {apex}");
            assert!(landed && body.grounded, "{id} should land cleanly");

            // Full 10-second 6-bot + 1-human match soak at 60 Hz
            let mut sim = MatchSim::from_map(
                &map,
                MatchConfig {
                    bot_count: 6,
                    bot_difficulty: BotDifficulty::Standard,
                    ..Default::default()
                },
            );
            sim.add_human("player", "Tester", 0, WeaponKind::Rifle, true);
            let t0 = std::time::Instant::now();
            for step in 0..600 {
                sim.push_input(
                    "player",
                    PlayerInput {
                        seq: step + 1,
                        yaw: map.default_spawn.yaw + (step as f32) * 0.01,
                        pitch: 0.0,
                        weapon: WeaponKind::Rifle,
                        forward: step % 120 < 60,
                        fire: step % 30 == 5,
                        active: true,
                        ..Default::default()
                    },
                );
                let _ = sim.step(1.0 / 60.0);
            }
            let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
            let per_step_ms = elapsed_ms / 600.0;
            assert!(
                per_step_ms < 2.0,
                "{id} 60Hz sim step should be ultra-fast, got {per_step_ms:.3} ms/step"
            );
        }
    }

    #[test]
    fn acoustics_muffles_behind_thick_walls() {
        let map = load_embedded_map("harbor").unwrap();
        let ear = Vec3::new(map.default_spawn.x, eye_height(0.0), map.default_spawn.z);
        let open = compute_acoustic_solution(
            ear,
            ear + Vec3::new(0.0, 0.0, -3.0),
            0.0,
            &map.bounds,
            &map.blocks,
            30.0,
        );
        assert!(!open.occluded && !open.routes.is_empty());
        assert!(open.routes[0].cutoff_hz > 19_000.0);

        // Place source behind a thick building block
        let thick = map
            .blocks
            .iter()
            .find(|b| b.top > 3.5 && (b.max_x - b.min_x) > 4.0 && (b.max_z - b.min_z) > 4.0)
            .expect("thick building in harbor");
        let a = Vec3::new(thick.min_x - 1.0, 1.5, 0.5 * (thick.min_z + thick.max_z));
        let b = Vec3::new(thick.max_x + 1.0, 1.5, 0.5 * (thick.min_z + thick.max_z));
        let blocked = compute_acoustic_solution(a, b, 0.0, &map.bounds, &map.blocks, 30.0);
        assert!(blocked.occluded);
        assert!(blocked.sealed || blocked.routes.iter().all(|r| r.gain < 0.08));
    }

    #[test]
    fn comfort_camera_fov_eye_height_and_turn_linearity_gate() {
        use crate::weapons::{gameplay_fov, yaw_angle};

        // 1. Non-aimed gameplay FOV is strictly fixed at 65° across all weapons (no sprint FOV warp!)
        for w in WeaponKind::ALL {
            assert_eq!(gameplay_fov(w, 0.0), 65.0, "{w:?} base FOV must be 65 deg");
        }
        // Sniper scopes smoothly down to 18°
        assert!((gameplay_fov(WeaponKind::Sniper, 1.0) - 18.0).abs() < 1e-4);

        // 2. Across all 6 maps, walking & sprinting on flat ground never alters eye height except via crouch/elevation
        for id in DISTRICT_IDS {
            let map = load_embedded_map(id).unwrap();
            let mut sim = MatchSim::from_map(&map, MatchConfig { bot_count: 0, ..Default::default() });
            sim.add_human("p", "Comfort", 0, WeaponKind::Rifle, true);
            for step in 0..90 {
                let sprinting = step >= 30 && step < 60;
                sim.push_input(
                    "p",
                    PlayerInput {
                        seq: step + 1,
                        yaw: map.default_spawn.yaw,
                        pitch: 0.0,
                        weapon: WeaponKind::Rifle,
                        forward: true,
                        sprint: sprinting,
                        active: true,
                        ..Default::default()
                    },
                );
                let _ = sim.step(1.0 / 60.0);
                let me = sim.snapshot().into_iter().find(|a| a.id == "p").unwrap();
                assert_eq!(me.crouch, 0.0);
                assert_eq!(eye_height(me.crouch), 1.626);
                assert_eq!(gameplay_fov(me.weapon, me.ads_blend), 65.0);
            }
        }

        // 3. Linear yaw turn parity: Δyaw = -Σdx * 0.00176 * sens regardless of batching or speed
        let k = 0.00176_f32;
        for &sens in &[0.5_f32, 1.0, 1.85] {
            let deltas = [1.0_f32, 12.0, -7.0, 145.0, -33.0, 0.5, 420.0];
            let mut incremental = 0.25_f32;
            for &dx in &deltas {
                incremental = yaw_angle(incremental - dx * k * sens);
            }
            let total_dx: f32 = deltas.iter().sum();
            let batched = yaw_angle(0.25_f32 - total_dx * k * sens);
            let err = (incremental - batched).sin().atan2((incremental - batched).cos()).abs();
            assert!(err < 1e-5, "turn linearity error {err} at sens={sens}");
        }
    }

    #[test]
    fn harbor_ten_barrels_standing_jump_physics_gate() {
        use crate::collision::BODY_RADIUS;
        use std::f32::consts::FRAC_PI_2;
        use std::f32::consts::PI;

        let map = load_embedded_map("harbor").unwrap();
        let world = CollisionWorld::new(map.bounds, map.blocks.clone());
        let barrel_scale = 0.83_f32;
        let head_top = 0.949_f32 + 0.026_f32 * 0.5;
        let pairs: [(&str, f32, f32, f32, &str); 5] = [
            ("vico-west", -11.8, 6.8, FRAC_PI_2, "maxX"),
            ("vico-south", -6.8, 9.4, FRAC_PI_2, "maxX"),
            ("emporio", 5.2, 18.2, FRAC_PI_2, "minX"),
            ("chapel-east", 20.6, -12.4, 0.15, "minZ"),
            ("west-quay", -17.6, 23.6, 0.09, "minZ"),
        ];

        let mut tested = 0usize;
        for (id, cx, cz, yaw, approach) in pairs {
            let (c, s) = (yaw.cos(), yaw.sin());
            for (bi, (dx, dz, scalar)) in [(-0.458_f32, 0.095_f32, 1.0_f32), (0.486, -0.109, 0.92)]
                .into_iter()
                .enumerate()
            {
                let bx = cx + barrel_scale * (c * dx + s * dz);
                let bz = cz + barrel_scale * (-s * dx + c * dz);
                let top = head_top * barrel_scale * scalar;
                let matches: Vec<_> = map
                    .blocks
                    .iter()
                    .filter(|b| {
                        b.bottom == 0.0
                            && b.min_x <= bx
                            && bx <= b.max_x
                            && b.min_z <= bz
                            && bz <= b.max_z
                    })
                    .collect();
                assert_eq!(matches.len(), 1, "{id} barrel {bi} should have exactly 1 collider");
                let b = matches[0];
                assert!(
                    (b.top - top).abs() < 1e-3 && b.top <= 0.85,
                    "{id} barrel {bi} top mismatch: {} vs {top}",
                    b.top
                );
                let radius = 0.5 * (b.max_x - b.min_x);
                let gap = BODY_RADIUS + 0.08;
                let (sx, sz, syaw) = match approach {
                    "maxX" => (b.max_x + gap, bz, FRAC_PI_2),
                    "minX" => (b.min_x - gap, bz, -FRAC_PI_2),
                    _ => (bx, b.min_z - gap, PI),
                };

                // Simulate ordinary standing jump from flat ground onto barrel top using exact MatchSim physics
                let mut body = BodyState {
                    x: sx,
                    y: 0.0,
                    z: sz,
                    grounded: true,
                    ..Default::default()
                };
                assert!(world.player_fits(body.x, body.y, body.z, 0.0), "{id} barrel {bi} start fits");
                let fx = -syaw.sin();
                let fz = -syaw.cos();
                let dt = 1.0_f32 / 60.0;
                // Jump + walk forward toward barrel center, then release forward and settle for 60 ticks
                body.vy = JUMP_SPEED;
                body.grounded = false;
                for tick in 0..150 {
                    let dist_to_center = ((body.x - bx).powi(2) + (body.z - bz).powi(2)).sqrt();
                    let moving = tick < 90 && dist_to_center > 0.15;
                    let target_speed = if moving { 4.8_f32 } else { 0.0 };
                    let accel = if body.grounded { 34.0_f32 } else { 14.0 };
                    let blend = (accel * dt).min(1.0);
                    body.vx += (fx * target_speed - body.vx) * blend;
                    body.vz += (fz * target_speed - body.vz) * blend;
                    let _ = world.step_player(&mut body, dt, false);
                    assert!(
                        world.player_fits(body.x, body.y, body.z, body.crouch),
                        "{id} barrel {bi} tick {tick} invalid hull"
                    );
                }
                assert!(
                    body.grounded
                        && (body.y - b.top).abs() < 1e-3
                        && ((body.x - bx).powi(2) + (body.z - bz).powi(2)).sqrt() < radius,
                    "{id} barrel {bi} failed standing jump: landed at ({:.3}, {:.3}, {:.3}), expected top {:.3}",
                    body.x,
                    body.y,
                    body.z,
                    b.top
                );
                tested += 1;
            }
        }
        assert_eq!(tested, 10);
    }
}
