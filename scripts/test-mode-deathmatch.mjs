import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Group, Object3D, Scene } from 'three';
import { createBots } from '../src/bots.js';
import { collisionWorld } from '../src/world-kit.js';

const bounds = { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
const spawnPoints = [[-6, 0], [6, 0], [0, -7], [0, 7], [-5, 5], [5, -5]]
  .map(([x, z]) => ({ x, z, yaw: 0 }));
const map = { bounds, spawnPoints, ...collisionWorld([], bounds) };
const dt = 1 / 60;

function arena(t, options = {}, create = createBots) {
  const group = new Group();
  const rigs = spawnPoints.map(() => {
    const root = new Group(), skull = new Object3D(), muzzle = new Object3D();
    skull.position.y = 1.61;
    muzzle.position.set(0, 1.42, .4);
    root.add(skull, muzzle);
    group.add(root);
    return { root, skull, muzzle, frame: 1, tall: 1, pose() {}, collapse() {} };
  });
  const bots = create({
    scene: new Scene(), map, pool: { group, rigs }, seed: 42,
    onKill({ victim, killer }) { victim.deaths++; killer.kills++; },
    ...options,
  });
  t.after(() => bots.dispose());
  return bots;
}

// Observe both private RNG streams as in test-lan-bots, in memory only.
async function observeDraws() {
  const file = new URL('../src/bots.js', import.meta.url);
  const source = readFileSync(file, 'utf8')
    .replace(/from '([^']+)'/g, (_, id) => `from '${id.startsWith('.') ? new URL(id, file) : import.meta.resolve(id)}'`)
    .replace('function makeRandom(seed) {', `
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
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

async function replay(t) {
  const { createBots, draws } = await observeDraws();
  const bots = arena(t, {}, createBots);
  const samples = [];
  // Include initialization and every intervening frame, even if the next snapshot matches.
  for (let frame = 0; frame < 1800;) {
    const trace = createHash('sha256');
    let actors;
    for (let i = 0; i < 30; i++) {
      bots.update(dt);
      frame++;
      actors = bots.actors.map(({ id, x, y, z, hp, alive, focus, kills }) =>
        ({ id, x, y, z, hp, alive, target: focus?.id ?? null, kills }));
      trace.update(JSON.stringify([actors, draws.splice(0)]));
    }
    samples.push({ frame, actors, trace: trace.digest('hex') });
  }
  return samples;
}

test('deathmatch without rules matches 1bfb95f9 at 60 Hz, including RNG order', async t => {
  const expected = JSON.parse(readFileSync(new URL('./fixtures/deathmatch-bots.json', import.meta.url)));
  const samples = await replay(t);
  assert.equal(expected.length, 60);
  assert.equal(samples.length, expected.length);
  samples.forEach((sample, i) => assert.deepEqual(sample, expected[i], `frame ${sample.frame}`));
});

const teams = { rivalry: 'teams', autoRespawn: true, maxShooters: 6 };

test('teams: acquire enemies but never teammates', t => {
  const bots = arena(t, { rules: teams });
  bots.actors.forEach((bot, i) => { bot.team = i % 2; });
  let acquired = false;
  for (let frame = 1; frame <= 600; frame++) {
    bots.update(dt);
    for (const bot of bots.actors) {
      if (!bot.focus) continue;
      assert.notEqual(bot.team, bot.focus.team, `frame ${frame}: ${bot.id} targets ally ${bot.focus.id}`);
      acquired = true;
    }
  }
  assert.ok(acquired, 'no enemy acquired');
});

test('teams: block friendly damage while retaining enemy damage', t => {
  const { actors: [victim, ally, enemy], hurt } = arena(t, { rules: teams });
  victim.team = ally.team = 'red';
  enemy.team = 'blue';
  victim.shield = 0;
  const hp = victim.hp;
  hurt(victim, 25, ally);
  assert.equal(victim.hp, hp, 'friendly damage');
  hurt(victim, 25, enemy);
  assert.equal(victim.hp, hp - 25, 'enemy damage');
});

test('autoRespawn false: a downed bot stays dead past the normal respawn delay', t => {
  const bots = arena(t, { count: 2, rules: { rivalry: 'ffa', autoRespawn: false, maxShooters: 2 } });
  const [victim, killer] = bots.actors;
  victim.shield = 0;
  bots.hurt(victim, victim.hp, killer);
  assert.equal(victim.alive, false);
  for (let frame = 1; frame <= 600; frame++) {
    bots.update(dt);
    assert.equal(victim.alive, false, `respawned at frame ${frame}`);
  }
});

for (const maxShooters of [1, 2]) {
  test(`maxShooters=${maxShooters}: simultaneous fire stays within budget`, t => {
    const firing = new Set();
    const bots = arena(t, {
      rules: { rivalry: 'ffa', autoRespawn: true, maxShooters },
      onShot({ actor }) { firing.add(actor.id); },
    });
    let shots = 0;
    for (let frame = 1; frame <= 1800; frame++) {
      firing.clear();
      bots.update(dt);
      shots += firing.size;
      // A burst spans multiple frames. Also count the flash of its final shot.
      for (const bot of bots.actors) {
        if (bot.alive && (bot.burst > 0 || bot.flash > 0)) firing.add(bot.id);
      }
      assert.ok(firing.size <= maxShooters, `frame ${frame}: ${[...firing]} firing`);
    }
    assert.ok(shots > 0, 'no shots fired');
  });
}
