import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadLanLayout} from '../src/lan-layout.js';
import {BODY_RADIUS, playerFits} from '../src/player-collision.js';
import {wineBarrelLayout} from '../src/props.js';
import {createMatch} from '../server/match.mjs';
import {quayBarrelCenter as center, quayBarrelColliders} from './harbor-quay-fixture.mjs';

const {x, z} = center;
const world = await loadLanLayout('harbor');
const {side, surface} = quayBarrelColliders(world), dt = 1/60;
const buttons = {forward: false, back: false, left: false, right: false, jump: false, crouch: false,
  sprint: false, fire: false, aim: false, reload: false};
const near = (a, b, tol = 1e-6) => Math.abs(a-b) <= tol;
const overlaps = (p, box) => {
  const px = Math.max(box.minX-p.x, 0, p.x-box.maxX);
  const pz = Math.max(box.minZ-p.z, 0, p.z-box.maxZ);
  return px*px + pz*pz < BODY_RADIUS**2 - 1e-7;
};
function scenario(pose) {
  const match = createMatch(world, {players: [{id: 'p', name: 'p'}], initialSpawns: [pose]});
  let seq = 0;
  const state = () => match.snapshot().players[0];
  function tick(intent = {}) {
    assert.equal(match.input('p', {seq: seq++, ...buttons, active: true, weapon: 'rifle', yaw: pose.yaw, pitch: 0, ...intent}), true);
    match.step(dt);
    const p = state();
    assert.ok(playerFits(world, p.x, p.y, p.z, p.crouch), `invalid hull ${JSON.stringify(p)}`);
    return p;
  }
  return {state, tick};
}
function hold(s, n, intent = {}) {
  return Array.from({length: n}, () => s.tick(intent));
}
console.log(`fixture center=(${x.toFixed(6)},${z.toFixed(6)}) side=${JSON.stringify(side)} surface=${JSON.stringify(surface)} dt=${dt}`);

test('walk into the barrel side without penetrating it', () => {
  const s = scenario({x, y: 0, z: side.minZ-1.1, yaw: Math.PI});
  const path = hold(s, 120, {forward: true});
  for (const p of path) assert.ok(!overlaps(p, side), `barrel footprint penetrated: ${JSON.stringify(p)}`);
  const end = path.at(-1);
  assert.ok(near(end.z, side.minZ-BODY_RADIUS, 1e-5), `did not reach barrel side: z=${end.z}`);
  console.log(`side: end=(${end.x.toFixed(6)},${end.y.toFixed(6)},${end.z.toFixed(6)})`);
});

test('fall onto real barrel top and walk off without sticking', () => {
  const s = scenario({x, y: surface.top+1.5, z, yaw: 0});
  const fall = hold(s, 90), landed = fall.at(-1);
  assert.ok(landed.grounded && near(landed.y, surface.top) && overlaps(landed, surface), `not supported on barrel: ${JSON.stringify(landed)}`);
  const walk = hold(s, 90, {forward: true}), end = walk.at(-1);
  assert.ok(end.grounded && near(end.y, 0) && end.z < side.minZ-BODY_RADIUS-.5, `stuck or not on floor: ${JSON.stringify(end)}`);
  console.log(`drop: landed y=${landed.y.toFixed(6)}; walk-off end y=${end.y.toFixed(6)} z=${end.z.toFixed(6)}`);
});

test('ordinary ground jump onto barrel and stand stable', () => {
  const startZ = side.minZ-BODY_RADIUS-.08;
  const s = scenario({x, y: 0, z: startZ, yaw: Math.PI});
  const path = [s.tick({forward: true, jump: true})];
  // Release forward near the barrel center, leaving room for deceleration.
  for (let i = 0; i < 89 && path.at(-1).z < z-.15; i++) path.push(s.tick({forward: true}));
  path.push(...hold(s, 60));
  const peak = Math.max(...path.map(p => p.y));
  const landed = path.find(p => p.grounded && near(p.y, surface.top) && overlaps(p, surface));
  console.log(`jump: start z=${startZ.toFixed(6)} peak y=${peak.toFixed(6)} top=${surface.top.toFixed(6)} end=${JSON.stringify(path.at(-1))}`);
  assert.ok(landed, `jump never landed on barrel; peak=${peak}, top=${surface.top}`);
  const end = path.at(-1);
  assert.ok(end.grounded && near(end.y, surface.top) && overlaps(end, surface), `did not stand on barrel: ${JSON.stringify(end)}`);
});

// Approach the exposed side of each pair, clear of nearby houses and planters.
for (const [id, cx, cz, yaw, approach] of [
  ['vico-west', -13.97, 7.85, Math.PI/2, 'maxX'],
  ['vico-south', -8.36, 11.34, Math.PI/2, 'maxX'],
  ['emporio', 7.52, 20.8, Math.PI/2, 'minX'],
  ['chapel-east', 22.43, -7.81, .15, 'minZ'],
  ['west-quay', -23.15, 28.07, .09, 'minZ'],
]) {
  const barrels = wineBarrelLayout(cx, cz, yaw);
  assert.equal(barrels.length, 2, id);
  for (const [i, {x, z, radius, top}] of barrels.entries()) {
    const label = `${id} ${i ? 'small' : 'large'} barrel`;
    const boxes = world.blocks.filter(b => b.bottom === 0 && b.minX <= x && x <= b.maxX && b.minZ <= z && z <= b.maxZ);
    test(`${label} has a matching, reachable collision box`, () => {
      assert.equal(boxes.length, 1);
      const [b] = boxes;
      assert.equal(b.top, top);
      assert.ok(top <= .85);
      assert.ok(near(b.minX, x-radius) && near(b.maxX, x+radius) && near(b.minZ, z-radius) && near(b.maxZ, z+radius));
    });

    test(`${label} supports a standing jump from the side`, () => {
      assert.equal(boxes.length, 1);
      const [b] = boxes, gap = BODY_RADIUS + .08;
      const start = {
        maxX: {x: b.maxX + gap, z, yaw: Math.PI/2},
        minX: {x: b.minX - gap, z, yaw: -Math.PI/2},
        minZ: {x, z: b.minZ - gap, yaw: Math.PI},
      }[approach];
      const s = scenario({...start, y: 0});
      let p = s.tick({forward: true, jump: true});
      assert.ok(!p.grounded && p.y > 0);
      for (let n = 0; n < 89 && Math.hypot(p.x-x, p.z-z) > .15; n++) p = s.tick({forward: true});
      const settled = hold(s, 60).slice(-30);
      assert.ok(settled.every(p => p.grounded && near(p.y, top) && Math.hypot(p.x-x, p.z-z) < radius),
        `expected stable landing at ${top}, ended at ${settled.at(-1).y}`);
    });
  }
}
