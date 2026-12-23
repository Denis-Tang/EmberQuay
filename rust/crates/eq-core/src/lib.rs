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
}
