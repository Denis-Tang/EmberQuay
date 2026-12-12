import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDistrict } from '../src/districts.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { playerFits } from '../src/player-collision.js';
import { GATE_MAPS } from './gate-maps.mjs';
import { visualStaging } from './visual-staging.mjs';

test('original character framing stays fixed, including the legacy harbor mid shot', () => {
  const poses = id => {
    const { camClose, botClose, camMid, botMid, sideClose, sideMid } = visualStaging(id);
    return [camClose, botClose, camMid, botMid, sideClose, sideMid].map(p => [p.x, p.z, p.yaw, p.y, p.pitch]);
  };
  const h = Math.PI / 2;
  assert.deepEqual(poses('cyber'), [
    [.9, 19.6, 0, 1.52, -.05], [.9, 16, 0, undefined, undefined],
    [.9, 22.8, 0, 1.58, -.02], [.9, 11.2, 0, undefined, undefined],
    [.9 + 1.05, 16, .75, undefined, undefined], [.9 + 1.4, 11.2, -.5, undefined, undefined],
  ]);
  assert.deepEqual(poses('harbor'), [
    [-1.75, 25.05, h, 1.52, -.05], [-5.4, 25.05, h, undefined, undefined],
    [-1.75, 25.05, h, 1.58, -.02], [-12.5, 25.05, h, undefined, undefined],
    [-5.4, 25.05 + 1.05, h + .75, undefined, undefined], [-12.5, 25.05 + 1.4, h - .5, undefined, undefined],
  ]);
});

for (const id of GATE_MAPS.filter(id => id !== 'cyber' && id !== 'harbor')) {
  test(`${id} has clear close and mid views of both actors against a building`, async () => {
    const world = await loadLanLayout(id);
    const stage = visualStaging(id, (await loadDistrict(id)).shots);
    for (const view of ['Close', 'Mid']) {
      const cam = stage['cam' + view], bot = stage['bot' + view];
      assert.equal(world.blocked(cam.x, cam.z, .1, cam.y - .1, cam.y + .1), false);
      const dir = { x: -Math.sin(cam.yaw), y: 0, z: -Math.cos(cam.yaw) };
      const distance = Math.hypot(bot.x - cam.x, bot.z - cam.z);
      assert.ok(Math.abs(distance - (view === 'Close' ? 3.6 : 11.6)) < 1e-6);
      assert.ok(Math.hypot(cam.x + distance * dir.x - bot.x, cam.z + distance * dir.z - bot.z) < 1e-6);
      for (const actor of [bot, stage['side' + view]]) {
        assert.ok(playerFits(world, actor.x, 0, actor.z));
        assert.equal(world.blocked(actor.x, actor.z, .32), false);
        for (const y of [.15, 1, 1.65]) {
          const toActor = { x: actor.x - cam.x, y: y - cam.y, z: actor.z - cam.z };
          assert.equal(world.impact(cam, toActor, 1), null);
        }
      }
      const [px, pz] = stage.parkSpots[0];
      assert.ok(!world.blocked(px, pz, .32) && (px - cam.x) * dir.x + (pz - cam.z) * dir.z < 0);
      // A continuous tall facade behind the actors, not ground, a tree trunk or a low crate.
      const wall = world.impact(cam, dir);
      assert.ok(wall && wall.distance > distance);
      assert.equal(world.impact({ ...cam, y: 3.3 }, dir)?.distance, wall.distance);
      const x = cam.x + dir.x * (wall.distance + .01), z = cam.z + dir.z * (wall.distance + .01);
      assert.ok(world.blocks.some(b => b.minX < x && x < b.maxX && b.minZ < z && z < b.maxZ &&
        b.bottom === 0 && b.top > 3.3 && b.maxX - b.minX > 1.5 && b.maxZ - b.minZ > 1.5));
    }
  });
}
