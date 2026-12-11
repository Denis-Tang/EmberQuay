import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadLanLayout} from '../src/lan-layout.js';
import {BODY_RADIUS, playerFits} from '../src/player-collision.js';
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
