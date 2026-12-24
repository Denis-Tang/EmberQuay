// Host regression gate. Every stage runs even when an earlier one fails, so a
// single red test cannot hide the results of the others; exit is non-zero if any failed.
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { 'without-ffa': { type: 'boolean' } } });

const tests = [
  // poses
  'scripts/test-crouch-jump.mjs', 'scripts/test-player-collision.mjs', 'scripts/test-harbor-quay-barrel.mjs',
  'scripts/test-knife-pose.mjs', 'scripts/test-viewmodels.mjs',
  'scripts/test-hand-craft.mjs', 'scripts/test-rifle-craft.mjs', 'scripts/test-reload-kinetic.mjs', 'scripts/test-flash-aim.mjs',
  // replay
  'scripts/test-viewmodel-replay.mjs',
  // lan
  'scripts/test-room-core.mjs', 'scripts/test-room-client.mjs', 'scripts/test-friend-profiles.mjs', 'scripts/test-host-parity.mjs',
  'scripts/test-lan-world.mjs', 'scripts/test-lan-match.mjs', 'scripts/test-lan-room.mjs', 'scripts/test-lan-ack.mjs',
  'scripts/test-lan-predict.mjs', 'scripts/test-lan-fairness.mjs',
  'scripts/test-lan-schedule.mjs', 'scripts/test-lan-interp-replay.mjs', 'scripts/test-lan-actors.mjs',
  'scripts/test-bot-config.mjs', 'scripts/test-lan-smooth.mjs', 'scripts/test-lan-bots.mjs', 'scripts/test-lan-lifecycle.mjs',
  'scripts/test-lan-weapon.mjs', 'scripts/test-lan-backpressure.mjs', 'scripts/test-frame-hitch.mjs', 'scripts/test-world-batches.mjs',
  // art
  'scripts/test-art-catalog.mjs', 'scripts/test-art-space.mjs', 'scripts/test-ffa.mjs', 'scripts/test-art-character.mjs',
  'scripts/test-controls.mjs', 'scripts/test-solo-sidearm.mjs', 'scripts/test-i18n.mjs',
  'scripts/test-character-archetypes.mjs', 'scripts/test-map-demo.mjs', 'scripts/test-map-art.mjs',
  'scripts/test-equip-motion.mjs', 'scripts/test-art-score.mjs', 'scripts/test-character-detail.mjs',
  'scripts/test-map-surfaces.mjs', 'scripts/test-map-materials.mjs', 'scripts/test-hand-art.mjs', 'scripts/test-hand-motion.mjs', 'scripts/test-districts.mjs', 'scripts/test-gate-maps.mjs', 'scripts/test-host-gates.mjs', 'scripts/test-visual-staging.mjs', 'scripts/test-isolated-gates.mjs', 'scripts/test-style-rewarm.mjs', 'scripts/test-lan-protocol.mjs',
  // gameplay and rendering budgets
  'scripts/test-mode-contract.mjs', 'scripts/test-mode-deathmatch.mjs', 'scripts/test-lobby-home.mjs',
  'scripts/test-run-story.mjs', 'scripts/test-run-progress.mjs', 'scripts/test-mode-expedition.mjs',
  'scripts/test-expedition-e2e.mjs', 'scripts/test-mode-infection.mjs', 'scripts/test-mode-infection-match.mjs',
  'scripts/test-mode-arsenal.mjs', 'scripts/test-mode-arsenal-sim.mjs', 'scripts/test-mode-infection-pace.mjs',
  'scripts/test-mode-runtime.mjs', 'scripts/test-mode-entry.mjs',
  'scripts/test-turn-comfort.mjs',
  'scripts/test-kill-fx.mjs', 'scripts/test-combat-kill-fx.mjs', 'scripts/test-kill-feedback.mjs',
  'scripts/test-finisher-soak.mjs',
  'scripts/test-audio-levels.mjs', 'scripts/footstep-lab/test.mjs',
  'scripts/test-gameplay-audio.mjs', 'scripts/test-crosshair.mjs', 'scripts/test-sniper-scope.mjs', 'scripts/test-render-budget.mjs', 'scripts/test-high-quality-composite.mjs',
  'scripts/test-effects-pools.mjs', 'scripts/test-reflection-pass.mjs', 'scripts/test-2k-load.mjs', 'scripts/test-match-scene.mjs',
  // desktop shell
  'scripts/test-desktop.mjs', 'scripts/test-desktop-package-graph.mjs',
  'scripts/test-update-policy.mjs', 'scripts/test-release-notes.mjs',
];
// Paced by the wall clock against a live 60 Hz server: other test files competing for the
// CPU show up as prediction errors, so this one runs alone.
const realtime = ['scripts/test-lan-e2e.mjs'];
const stages = [
  ['live LAN timing', ['--test', ...realtime]],
  ['node --test', ['--test', ...tests]],
  ['map art', ['scripts/gate-map-art.mjs']],
  ['shot fixtures', ['scripts/verify-gameplay-feel.mjs', '--fixtures-only']],
];
if (!values['without-ffa']) stages.push(['FFA maps', ['scripts/gate-ffa.mjs']]);
const results = stages.map(([name, args]) => {
  console.log(`\n=== ${name} ===`);
  const { status, error } = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (error) console.error(error);
  return [name, status];
});
console.log('\n=== regression summary ===');
for (const [name, status] of results) console.log(`${status === 0 ? 'PASS' : 'FAIL'} ${name} (exit ${status})`);
process.exit(results.every(([, status]) => status === 0) ? 0 : 1);
