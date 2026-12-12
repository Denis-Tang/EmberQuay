import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Scene } from 'three';
import { GATE_MAPS } from './gate-maps.mjs';
import { loadLanWorld } from '../server/lan-world.mjs';
import { loadDistrict } from '../src/districts.js';
import { BODY_RADIUS } from '../src/player-collision.js';
import { collisionWorld } from '../src/world-kit.js';

// Both versions use the same map and model. Observe the two private seeded generators
// without replacing their numbers or moving any of the consumers out of createBots.
async function instrument(dir, name, source) {
  const file = `${dir}/${name}.mjs`;
  const code = source.replaceAll("from './", "from '../../src/").replace('function makeRandom(seed) {', `
    export const draws = [];
    function makeRandom(seed) {
      const next = generator(seed);
      return () => {
        const value = next();
        draws.push([seed, value]);
        return value;
      };
    }
    function generator(seed) {`);
  writeFileSync(file, code);
  return import(pathToFileURL(file));
}

function scenario({ createBots, draws }, world, start) {
  const bounds = { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
  const spawnPoints = [{ x: -6, z: 0, yaw: 0 }, { x: 6, z: 0, yaw: 0 }, { x: 0, z: -7, yaw: 0 }];
  const map = world ?? { bounds, spawnPoints, ...collisionWorld([], bounds) };
  const player = { id: 'player', alive: true, x: 0, y: 0, z: 7, crouch: 0, ...start };
  const events = [];
  const bots = createBots({ scene: new Scene(), map, count: world ? 6 : 3, seed: 42,
    onShot: e => events.push(['shot', e.actor.id, e.target?.id, e.hit, e.damage, e.from.toArray(), e.to.toArray()]),
    onKill: e => events.push(['kill', e.killer.id, e.victim.id, e.head]),
  });
  const sample = () => ({ draws: draws.splice(0), events: events.splice(0),
    actors: bots.actors.map(a => [a.id, a.style, a.x, a.z, a.yaw, a.pitch, a.phase, a.clock, a.think, a.strafe,
      a.shotIn, a.burst, a.aim, a.focus?.id, a.hp, a.alive, a.respawnIn]) });
  try {
    const trace = [sample()];
    bots.reset(player);
    trace.push(sample());
    for (let i = 0; i < 360; i++) {
      bots.update(1 / 60, player);
      trace.push(sample());
    }
    return trace;
  } finally { bots.dispose(); }
}

test('single-player bot mobility and f18772b comparisons where available', async t => {
  const dir = mkdtempSync('scripts/.bots-');
  t.after(() => rmSync(dir, { recursive: true }));
  const old = execFileSync('git', ['show', 'f18772b:src/bots.js'], { encoding: 'utf8' });
  const historic = await instrument(dir, 'baseline', old);
  const latest = await instrument(dir, 'current', readFileSync('src/bots.js', 'utf8'));
  const baseline = scenario(historic);
  const current = scenario(latest);
  const shots = baseline.flatMap(f => f.events).filter(e => e[0] === 'shot');
  assert.ok(shots.some(e => e[3]) && shots.some(e => !e[3]));
  t.diagnostic(`360 steps, ${baseline.flatMap(f => f.draws).length} draws, ${shots.length} shots`);
  compare(baseline, current);

  // f18772b shipped only Cyber and Harbor. Compare algorithms on the same
  // current layout and model, never pretend the newer districts had old traces.
  for (const id of GATE_MAPS) await t.test(`${id}: six bots leave spawn and stay clear of walls`, async t => {
    const world = await loadLanWorld(id), { defaultSpawn } = await loadDistrict(id);
    const trace = scenario(latest, world, defaultSpawn);
    if (id === 'cyber' || id === 'harbor') {
      compare(scenario(historic, world, defaultSpawn), trace, id);
      t.diagnostic(`${id}: 360 steps against f18772b bot logic`);
    } else {
      t.diagnostic(`${id}: f18772b 无基线，仅检查移动和碰撞`);
    }
    const moved = new Set(), starts = trace[1].actors;
    for (const frame of trace.slice(2)) {
      for (const [j, [bot, , x, z]] of frame.actors.entries()) {
        assert.ok(Number.isFinite(x) && Number.isFinite(z) && !world.blocked(x, z, .34), `${id} ${bot} at ${x},${z}`);
        if (Math.hypot(x - starts[j][2], z - starts[j][3]) > BODY_RADIUS) moved.add(bot);
      }
    }
    assert.equal(moved.size, 6, `${id}: stuck solo bot`);
  });
});

function compare(baseline, current, id = 'synthetic') {
  for (const [i, expected] of baseline.entries()) {
    assert.deepEqual(current[i].draws, expected.draws, `${id} draws at sample ${i}`);
    assert.deepEqual(current[i].actors, expected.actors, `${id} actors at sample ${i}`);
    assert.deepEqual(current[i].events, expected.events, `${id} events at sample ${i}`);
  }
}
