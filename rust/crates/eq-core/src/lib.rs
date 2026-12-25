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

    #[test]
    fn grounded_stair_step_up_walks_smoothly_without_breaking_high_obstacles() {
        use eq_assets::{CollisionBox, MapBounds};

        // 10-step staircase climbing from y=0.0m to y=3.2m (rise 0.32m, tread 0.65m)
        // plus an adjacent 0.78m crate that MUST still block horizontal walking (requires jump).
        let mut blocks = Vec::new();
        for i in 0..10 {
            let z_front = 10.0 - (i as f32) * 0.65;
            blocks.push(CollisionBox {
                min_x: -2.0,
                max_x: 2.0,
                min_z: z_front - 0.65,
                max_z: z_front,
                bottom: 0.0,
                top: (i + 1) as f32 * 0.32,
            });
        }
        // Top landing at y=3.2m
        blocks.push(CollisionBox {
            min_x: -2.0,
            max_x: 2.0,
            min_z: 0.0,
            max_z: 3.5,
            bottom: 0.0,
            top: 3.2,
        });
        // High obstacle (0.78m) on the side that must NOT be auto-stepped
        blocks.push(CollisionBox {
            min_x: 5.0,
            max_x: 7.0,
            min_z: 5.0,
            max_z: 7.0,
            bottom: 0.0,
            top: 0.78,
        });
        let world = CollisionWorld::new(
            MapBounds { min_x: -20.0, max_x: 20.0, min_z: -20.0, max_z: 20.0 },
            blocks,
        );

        // Walk smoothly up all 10 steps without jumping
        let mut body = BodyState {
            x: 0.0,
            y: 0.0,
            z: 11.5,
            vz: -4.5,
            grounded: true,
            ..Default::default()
        };
        for _ in 0..150 {
            body.vz = -4.5;
            world.step_player(&mut body, 1.0 / 60.0, false);
        }
        assert!(
            body.y >= 3.19 && body.z < 3.4 && body.grounded,
            "player should walk smoothly up 0.32m stairs to y=3.2m, got ({:.2}, {:.2}, {:.2})",
            body.x,
            body.y,
            body.z
        );

        // Walk into 0.78m obstacle: must stay blocked at y=0 (never auto-steps onto barrels/terraces)
        let mut blocked = BodyState {
            x: 6.0,
            y: 0.0,
            z: 8.0,
            vz: -4.5,
            grounded: true,
            ..Default::default()
        };
        for _ in 0..60 {
            blocked.vz = -4.5;
            world.step_player(&mut blocked, 1.0 / 60.0, false);
        }
        assert!(
            blocked.y < 0.05 && blocked.z >= 7.0 + crate::collision::BODY_RADIUS - 0.02,
            "0.78m obstacle must block walking (require jump), got y={:.2} z={:.2}",
            blocked.y,
            blocked.z
        );
    }

    #[test]
    fn solstice_open_world_scale_gate() {
        assert!(DISTRICT_IDS.contains(&"solstice"), "solstice must be registered in DISTRICT_IDS");
        let legacy_ids = ["arcade", "cyber", "harbor", "ridge", "ruins", "garden"];
        let mut max_w = 0.0_f32;
        let mut max_d = 0.0_f32;
        let mut max_area = 0.0_f32;
        for id in legacy_ids {
            let m = load_embedded_map(id).expect("load legacy map");
            let w = m.bounds.max_x - m.bounds.min_x;
            let d = m.bounds.max_z - m.bounds.min_z;
            max_w = max_w.max(w);
            max_d = max_d.max(d);
            max_area = max_area.max(w * d);
        }
        let sol = load_embedded_map("solstice").expect("load solstice map");
        let sol_w = sol.bounds.max_x - sol.bounds.min_x;
        let sol_d = sol.bounds.max_z - sol.bounds.min_z;
        let sol_area = sol_w * sol_d;
        assert!(
            sol_w >= 2.0 * max_w,
            "solstice width {sol_w:.1}m must be >= 2.0x max legacy {max_w:.1}m"
        );
        assert!(
            sol_d >= 2.0 * max_d,
            "solstice depth {sol_d:.1}m must be >= 2.0x max legacy {max_d:.1}m"
        );
        assert!(
            sol_area >= 4.0 * max_area,
            "solstice area {sol_area:.1}m^2 must be >= 4.0x max legacy {max_area:.1}m^2"
        );
    }

    #[test]
    fn solstice_spawns_and_multi_tier_connectivity_gate() {
        use std::collections::{HashMap, HashSet, VecDeque};

        assert!(DISTRICT_IDS.contains(&"solstice"), "solstice must be registered in DISTRICT_IDS");
        let map = load_embedded_map("solstice").expect("load solstice map");
        let world = CollisionWorld::new(map.bounds, map.blocks.clone());

        assert!(
            map.spawns.len() >= 16,
            "solstice should have >= 16 spawns, got {}",
            map.spawns.len()
        );
        assert!(
            world.player_fits(map.default_spawn.x, map.default_spawn.y, map.default_spawn.z, 0.0)
                && world.has_support_at(map.default_spawn.x, map.default_spawn.y, map.default_spawn.z),
            "solstice default_spawn ({:.2}, {:.2}, {:.2}) must fit and have solid support",
            map.default_spawn.x,
            map.default_spawn.y,
            map.default_spawn.z
        );
        for (i, s) in map.spawns.iter().enumerate() {
            assert!(
                world.player_fits(s.x, s.y, s.z, 0.0),
                "solstice spawn[{i}] ({:.2}, {:.2}, {:.2}) does not fit",
                s.x,
                s.y,
                s.z
            );
            assert!(
                world.has_support_at(s.x, s.y, s.z),
                "solstice spawn[{i}] ({:.2}, {:.2}, {:.2}) lacks solid support",
                s.x,
                s.y,
                s.z
            );
        }

        // 3D grid BFS / step-up walkability flood-fill from default_spawn across all 5 districts and tiers
        let cell = 1.0_f32;
        let nx = ((map.bounds.max_x - map.bounds.min_x) / cell).floor() as i32;
        let nz = ((map.bounds.max_z - map.bounds.min_z) / cell).floor() as i32;
        let to_world = |ix: i32, iz: i32| -> (f32, f32) {
            (
                map.bounds.min_x + (ix as f32 + 0.5) * cell,
                map.bounds.min_z + (iz as f32 + 0.5) * cell,
            )
        };
        let to_cell = |x: f32, z: f32| -> (i32, i32) {
            (
                ((x - map.bounds.min_x) / cell).floor().clamp(0.0, (nx - 1) as f32) as i32,
                ((z - map.bounds.min_z) / cell).floor().clamp(0.0, (nz - 1) as f32) as i32,
            )
        };
        let y_key = |y: f32| -> i32 { (y * 10.0).round() as i32 };

        let mut tiers_cache: HashMap<(i32, i32), Vec<f32>> = HashMap::new();
        let valid_tiers = |ix: i32, iz: i32, cache: &mut HashMap<(i32, i32), Vec<f32>>| -> Vec<f32> {
            if let Some(v) = cache.get(&(ix, iz)) {
                return v.clone();
            }
            let (wx, wz) = to_world(ix, iz);
            let mut ys = vec![0.0_f32];
            for b in &world.blocks {
                if CollisionWorld::overlaps_footprint(wx, wz, b) && b.top > 0.05 && b.top < 14.0 {
                    ys.push(b.top);
                }
            }
            ys.sort_by(|a, b| a.total_cmp(b));
            let mut dedup: Vec<f32> = Vec::new();
            for y in ys {
                if dedup.last().is_none_or(|&prev| (y - prev).abs() > 0.06)
                    && world.player_fits(wx, y, wz, 0.0)
                {
                    dedup.push(y);
                }
            }
            cache.insert((ix, iz), dedup.clone());
            dedup
        };

        let (sx, sz) = to_cell(map.default_spawn.x, map.default_spawn.z);
        let start_tiers = valid_tiers(sx, sz, &mut tiers_cache);
        let start_y = start_tiers
            .iter()
            .copied()
            .min_by(|a, b| (a - map.default_spawn.y).abs().total_cmp(&(b - map.default_spawn.y).abs()))
            .expect("default spawn grid cell has valid tier");

        let mut visited: HashSet<(i32, i32, i32)> = HashSet::new();
        let mut queue: VecDeque<(i32, i32, f32)> = VecDeque::new();
        visited.insert((sx, sz, y_key(start_y)));
        queue.push_back((sx, sz, start_y));

        let mut max_reached_y = start_y;
        let mut reached_districts = [false; 5]; // [north_bastion, salt_alleys, drydock_foundry, tidal_quay, astrolabe_plaza]

        while let Some((cx, cz, cy)) = queue.pop_front() {
            let (wx, wz) = to_world(cx, cz);
            max_reached_y = max_reached_y.max(cy);
            if wz < -24.0 {
                reached_districts[0] = true;
            } else if wx < -28.0 {
                reached_districts[1] = true;
            } else if wx > 28.0 {
                reached_districts[2] = true;
            } else if wz > 18.0 {
                reached_districts[3] = true;
            } else {
                reached_districts[4] = true;
            }

            for (dx, dz) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let (nx_i, nz_i) = (cx + dx, cz + dz);
                if nx_i < 0 || nx_i >= nx || nz_i < 0 || nz_i >= nz {
                    continue;
                }
                let (nwx, nwz) = to_world(nx_i, nz_i);
                let mx = 0.5 * (wx + nwx);
                let mz = 0.5 * (wz + nwz);
                let n_tiers = valid_tiers(nx_i, nz_i, &mut tiers_cache);
                for ny in n_tiers {
                    // Allow walking up 1-2 stair risers across a 1.0m cell (<= 0.72m) or dropping cleanly
                    if ny - cy > 0.72 {
                        continue;
                    }
                    let yk = y_key(ny);
                    if visited.contains(&(nx_i, nz_i, yk)) {
                        continue;
                    }
                    let pass_y = cy.max(ny);
                    if world.player_fits(mx, pass_y, mz, 0.0) {
                        visited.insert((nx_i, nz_i, yk));
                        queue.push_back((nx_i, nz_i, ny));
                    }
                }
            }
        }

        let names = ["north_bastion", "salt_alleys", "drydock_foundry", "tidal_quay", "astrolabe_plaza"];
        for (i, ok) in reached_districts.iter().enumerate() {
            assert!(*ok, "solstice BFS failed to reach district {}", names[i]);
        }
        assert!(
            max_reached_y >= 6.0,
            "solstice BFS must reach elevated viaduct/bastion tiers (y >= 6.0m), max reached = {max_reached_y:.2}m"
        );
        // Verify every spawn is reachable from default_spawn
        for (i, s) in map.spawns.iter().enumerate() {
            let (gx, gz) = to_cell(s.x, s.z);
            let mut found = false;
            for ox in -2..=2 {
                for oz in -2..=2 {
                    for dy in -5..=5 {
                        if visited.contains(&(gx + ox, gz + oz, y_key(s.y) + dy)) {
                            found = true;
                            break;
                        }
                    }
                }
            }
            assert!(
                found,
                "solstice spawn[{i}] ({:.2}, {:.2}, {:.2}) is not connected by walkable route from default_spawn",
                s.x,
                s.y,
                s.z
            );
        }
    }
}
