import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Raycaster, Scene, Texture} from 'three';
import {DISTRICT_IDS, districtInfo, isDistrict, loadDistrict} from '../src/districts.js';
import {BODY_RADIUS, playerFits} from '../src/player-collision.js';
import {createBots} from '../src/bots.js';
import {artSceneCatalogChecks} from '../src/art-catalog.js';
import {layoutVersion} from '../src/lan-world.js';
import {random} from '../src/world-kit.js';
import {loadLanWorld} from '../server/lan-world.mjs';
import {createMatch} from '../server/match.mjs';
import {planSpace} from './plan-art-space.mjs';

const layout = ({bounds, blocks, spawnPoints}) => ({bounds, blocks, spawnPoints});

test('each district loads its own geometry and collision layout without DOM globals', async () => {
  // Pin the shipped IDs as a removal check. All test cases follow GATE_MAPS.
  for (const id of ['cyber', 'harbor', 'ridge', 'ruins', 'garden']) assert.ok(DISTRICT_IDS.includes(id), id);
  for (const id of GATE_MAPS) {
    assert.ok(isDistrict(id));
    assert.equal(districtInfo(id).id, id);
  }
  const modules = await Promise.all(GATE_MAPS.map(loadDistrict));
  assert.equal(new Set(modules.map(m => m.createMap)).size, GATE_MAPS.length);
  const layouts = await Promise.all(GATE_MAPS.map(loadLanWorld));
  // Ignore spawn order and the menu label. A rebranded copy with new spawns
  // must still differ in its actual walkable space.
  const rect = b => [b.minX, b.maxX, b.minZ, b.maxZ];
  const shapes = layouts.map(w => JSON.stringify([rect(w.bounds), w.blocks.map(b => [...rect(b), b.bottom, b.top]).sort()]));
  assert.equal(new Set(shapes).size, layouts.length);
  for (const id of ['constructor', '../map.js', 'unknown']) {
    assert.equal(isDistrict(id), false);
    await assert.rejects(loadDistrict(id), RangeError);
    await assert.rejects(loadLanWorld(id), RangeError);
  }
});

for (const id of GATE_MAPS) {
  test(`${id}: LAN and rendered scenes agree, with legal camera positions and ground under every spawn`, async t => {
    const world = await loadLanWorld(id);
    const {createMap, defaultSpawn, shots} = await loadDistrict(id);
    const scene = new Scene();
    const prior = Object.getOwnPropertyDescriptor(globalThis, 'location');
    Object.defineProperty(globalThis, 'location', {configurable: true, value: {search: '?verify&art'}});
    t.after(() => prior ? Object.defineProperty(globalThis, 'location', prior) : Reflect.deleteProperty(globalThis, 'location'));
    const map = createMap(scene, {paintTexture: (width, height) => new Texture({width, height})});
    assert.deepEqual(layout(map), layout(world));
    assert.equal(layoutVersion(map), world.layoutVersion);
    const checks = artSceneCatalogChecks(scene);
    assert.ok(checks.length);
    for (const check of checks) assert.deepEqual(check.errors, []);
    // Compare with the existing Harbor scene. Track actual geometry, including
    // non-indexed scenery, instead of trusting self-reported triangle counts.
    let triangles = 0, artwork = 0;
    scene.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      const count = (g.index?.count ?? g.attributes.position.count) / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
      // Harbor's stat comes from worldKit.flush(); painted planes are submitted separately.
      if (id === 'harbor' && /^(Harbor sign|Ember Quay \/ framed artwork)/.test(mesh.name)) artwork += count;
      else triangles += count;
    });
    if (id === 'harbor') assert.equal(artwork, 18 * 2, 'independent sign and artwork planes');
    assert.equal(triangles, map.stat.triangles);
    assert.ok(triangles > 0 && triangles <= 1_933_536);
    t.diagnostic(`${map.stat.batches} batches, ${triangles} triangles, ${world.spawnPoints.length} spawns, ${world.layoutVersion}`);
    for (const name of ['vista', 'facade', 'quay', 'lane']) {
      const {x, y, z, yaw, pitch} = shots[name];
      assert.ok([x, y, z, yaw, pitch].every(Number.isFinite), name);
      assert.ok(!world.blocked(x, z, .05, y - .05, y + .05), `${name} camera inside geometry`);
    }
    assert.ok(playerFits(world, shots.lane.x, 0, shots.lane.z), 'lane must support recordShot()');
    assert.ok(new Set(world.spawnPoints.map(s => [s.x, s.z].join(','))).size >= 12);
    scene.updateMatrixWorld();
    const down = new Raycaster();
    down.ray.direction.set(0, -1, 0);
    down.far = BODY_RADIUS;
    for (const {x, z} of [defaultSpawn, ...world.spawnPoints]) {
      assert.ok(playerFits(world, x, 0, z) && !world.blocked(x, z, BODY_RADIUS), `blocked spawn: ${x}, ${z}`);
      // The collision solver always has a floor at y=0. Test the actual
      // submitted surfaces separately to catch missing tiles or floating starts.
      down.ray.origin.set(x, BODY_RADIUS / 2, z);
      assert.ok(down.intersectObjects(scene.children).length, `no rendered ground at ${x}, ${z}`);
    }
  });

  test(`${id}: all spawns share a standing route with the single-player start`, async t => {
    const world = await loadLanWorld(id);
    const {defaultSpawn} = await loadDistrict(id);
    // Using all spawns as flood-fill seeds alone would hide disconnected islands.
    const main = planSpace({...world, spawns: [defaultSpawn]});
    const all = planSpace({...world, spawns: [defaultSpawn, ...world.spawnPoints]});
    assert.ok(main.routes.standing.spawnLinks[0]);
    assert.ok(all.routes.standing.spawnLinks.every(Boolean));
    assert.equal(all.routes.standing.connected, main.routes.standing.connected);
    t.diagnostic(`${main.routes.standing.connected}/${main.counts.standingFits} standing samples reached from default spawn (step ${main.grid.step})`);
  });

  test(`${id}: solo navigation and a full 4+6 LAN round advance from authored spawns`, async t => {
    const world = await loadLanWorld(id);
    const {defaultSpawn} = await loadDistrict(id);
    const bots = createBots({scene: new Scene(), map: world});
    t.after(() => bots.dispose());
    const player = {...defaultSpawn, alive: true, y: 0, crouch: 0, shield: 1};
    bots.reset(player);
    const starts = bots.actors.map(a => ({x: a.x, z: a.z}));
    const moved = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) > BODY_RADIUS;
    const mobile = new Set();
    for (let i = 0; i < 60; i++) {
      bots.update(1 / 60, player);
      bots.actors.forEach((a, j) => {
        if (moved(a, starts[j])) mobile.add(a.id);
      });
    }
    assert.equal(mobile.size, 6, 'every solo bot should be able to leave its spawn');
    mobile.clear();
    const players = Array.from({length: 4}, (_, id) => ({id, name: String(id)}));
    const match = createMatch(world, {players, botCount: 6, random: random(191), seconds: 2});
    // Humans stay staged until their client's first active input, as in a real LAN entry.
    const idle = Object.fromEntries(['forward', 'back', 'left', 'right', 'jump', 'crouch', 'sprint', 'fire', 'aim', 'reload'].map(k => [k, false]));
    for (const {id} of players) assert.equal(match.input(id, {seq: 0, ...idle, active: true, weapon: 'rifle', yaw: 0, pitch: 0}), true);
    const initial = match.snapshot().players;
    assert.ok(initial.every(p => !p.staged), 'every human should have entered');
    assert.equal(initial.length, 10);
    assert.equal(new Set(initial.map(p => [p.x, p.z].join(','))).size, 10);
    for (const p of initial) assert.ok(world.spawnPoints.some(s => s.x === p.x && s.z === p.z));
    for (let i = 0; i < 120; i++) {
      match.step(1 / 60);
      for (const [j, p] of match.snapshot().players.entries()) {
        assert.ok([p.x, p.y, p.z].every(Number.isFinite) && playerFits(world, p.x, p.y, p.z, p.crouch), p.id);
        if (p.kind === 'bot' && moved(p, initial[j])) mobile.add(p.id);
      }
    }
    const end = match.snapshot();
    assert.ok(end.over && end.time === 0);
    assert.equal(mobile.size, 6, 'every LAN bot should be able to leave its spawn');
  });
}
