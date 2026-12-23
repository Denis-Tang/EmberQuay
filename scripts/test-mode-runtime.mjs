import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { Group, Object3D, Scene } from 'three';
import { createBots } from '../src/bots.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { createModeHost, resolveModeSeed } from '../src/modes/host.js';
import { collisionWorld } from '../src/world-kit.js';

const bounds = { minX: -22, maxX: 22, minZ: -12, maxZ: 12 };
const spawnPoints = [-18, 0, 18].map(x => ({ x, z: 0, yaw: 0 }));
const map = { bounds, spawnPoints, ...collisionWorld([], bounds) };
const home = { x: -8, z: 3, yaw: 1 };
const dt = 1 / 60;

// Geometry only. Navigation, targeting, ray intersections, attacks and damage are real.
function squad(t, count, handlers = {}) {
  const group = new Group();
  const rigs = Array.from({ length: count }, () => {
    const root = new Group(), skull = new Object3D(), muzzle = new Object3D();
    skull.position.y = 1.61;
    muzzle.position.set(0, 1.42, .4);
    root.add(skull, muzzle);
    group.add(root);
    return { root, skull, muzzle, frame: 1, tall: 1, pose() {}, collapse() {} };
  });
  const bots = createBots({ scene: new Scene(), map, seed: 42, pool: { group, rigs }, ...handlers });
  t.after(() => bots.dispose());
  return bots;
}

function match(t, {
  count = 1, query = new URLSearchParams('seed=42'), persist, storage = null,
  commands = () => [], rules = () => ({}), damage, ...hooks
} = {}) {
  const player = { id: 'player', alive: true, hp: 100, x: 0, y: 0, z: 0, yaw: 0, crouch: 0 };
  const gun = { weapon: 'rifle', primary: 'rifle', ammo: 0, reserve: 0, sniperCooldown: 0,
    stored: { rifle: { ammo: 0, reserve: 0 }, sniper: { ammo: 0, reserve: 0 }, pistol: { ammo: 0, reserve: 0 } } };
  const mode = {
    id: 'scenario', persist, damage,
    create: ({ seed, run }) => ({ seed, run: run ?? null, events: [] }),
    reduce(state, event) {
      const next = { ...state, events: [...state.events, event] };
      return { state: next, commands: commands(event, next) };
    },
    rules: state => ({ rivalry: 'teams', autoRespawn: false, maxShooters: count, ...rules(state) }),
    hud: state => ({ lines: state.events.map(e => e.type) }),
  };
  function incoming(attacker, amount, weapon, head, distance) {
    const result = host.applyPlayerDamage({ attacker, amount, weapon, head, distance });
    if (result.downed && !result.finished) player.alive = false;
  }
  const bots = squad(t, count, {
    onKill: event => host.reportDown(event),
    onShot({ hit, target, actor, damage, head, from, to }) {
      if (hit && target === player) incoming(actor, damage, 'rifle', head, from.distanceTo(to));
    },
    onMeleeHit({ attacker, victim, damage, weapon, distance }) {
      if (victim === player) incoming(attacker, damage, weapon, false, distance);
    },
  });
  const host = createModeHost({
    mode, query, storage, options: { seed: resolveModeSeed(query) },
    getPlayer: () => player, getBots: () => bots, getDefaultSpawn: () => home,
    onPlayerSpawn: pos => Object.assign(player, pos),
    getWeaponState: () => gun, applyWeaponState: patch => Object.assign(gun, patch),
    ...hooks,
  });
  t.after(() => host.dispose());
  host.start();
  return { player, bots, host, gun, actors: bots.actors };
}

test('seed reaches create: independent games by default, repeatable including zero when specified', t => {
  const play = search => match(t, { query: new URLSearchParams(search) }).host.state;
  assert.notEqual(play('').seed, play('').seed);
  assert.equal(play('seed=0').seed, 0);
  assert.equal(play('seed=345').seed, 345);
  assert.deepEqual(play('seed=345'), play('seed=345'));
});

const perk = { type: 'offer', slot: 'perk', ids: ['shield', 'speed'] };
const route = { type: 'offer', slot: 'route', ids: ['east', 'west'], rewards: { east: 'core', west: 'marks' } };
const load = { type: 'loadMap', district: 'west' };
const result = { winner: 'bot-1', ranks: [{ id: 'bot-1', score: 5 }, { id: 'player', score: 3 }], marks: 7 };
const finish = { type: 'finish', result };

function journey(event) {
  if (event.type === 'start') return [perk];
  if (event.type === 'choose' && event.id === 'shield') return [route];
  if (event.type === 'choose' && event.id === 'west') return [load];
  if (event.type === 'mapReady') return [{ type: 'notice', key: 'reward.marks' }];
  if (event.type === 'tick') return [finish];
  return [];
}

for (const fault of [null, 'options', 'save', 'settle', 'storage']) {
  test('journey: pause, resume, save each choice/map and settle once; fault=' + fault, async t => {
    const log = [], saves = [], settled = [], screen = {};
    const storage = {
      write(key, value) {
        log.push(key);
        if (fault === key || fault === 'storage') throw new Error('unavailable');
        if (key === 'save') saves.push(structuredClone(value));
        if (key === 'settle') settled.push(structuredClone(value));
      },
    };
    const persist = {
      options(store, query) { store.write('options'); return { heat: Number(query.get('heat')) }; },
      save(store, state) { store.write('save', state); },
      settle(store, state, result) { store.write('settle', { state, result }); },
    };
    const { host } = match(t, {
      commands: journey, storage, persist, query: new URLSearchParams('heat=6&seed=2'),
      onOffer: offer => { screen.offer = offer; }, onClearOffer: () => { screen.offer = null; },
      onLoadMap: district => { screen.map = district; }, onNotice: text => { screen.notice = text; },
      onFinish: value => { screen.result = value; },
    });
    assert.deepEqual(host.state.run, ['options', 'storage'].includes(fault) ? null : { heat: 6 });
    const checkpoints = [];
    for (const [offer, id] of [[perk, 'shield'], [route, 'west']]) {
      assert.deepEqual(screen.offer, offer);
      assert.equal(host.pausedByMode, true);
      checkpoints.push(structuredClone(host.state));
      host.tick(1);
      assert.deepEqual(host.state, checkpoints.at(-1));
      host.choose({ type: 'choose', slot: offer.slot, id });
    }
    assert.equal(screen.offer, null);
    assert.equal(host.loadingMap, true);
    checkpoints.push(structuredClone(host.state));
    host.tick(1);
    assert.deepEqual(host.state, checkpoints.at(-1));
    await setImmediate();
    assert.equal(screen.map, 'west');
    assert.equal(host.pausedByMode, false);
    assert.deepEqual(host.hud().lines, ['start', 'choose', 'choose', 'mapReady']);
    assert.equal(screen.notice, '印记补给');
    host.tick(1);
    host.tick(1);
    assert.equal(host.finished, true);
    assert.deepEqual(host.result, result);
    assert.deepEqual(screen.result, result);
    assert.deepEqual(log, ['options', 'save', 'save', 'save', 'settle']);
    assert.deepEqual(saves, ['save', 'storage'].includes(fault) ? [] : checkpoints);
    assert.deepEqual(settled, ['settle', 'storage'].includes(fault) ? [] : [{ state: host.state, result }]);
  });
}

const loadFirst = e => e.type === 'start' ? [load] : [];

test('loadMap rejection ends pause, exposes failed district and never emits mapReady', async t => {
  const failure = new Error('map unavailable');
  let failed;
  const { host } = match(t, { commands: loadFirst,
    onLoadMap: async () => { throw failure; },
    onLoadMapError: (error, district) => { failed = { error, district }; },
  });
  assert.equal(host.pausedByMode, true);
  await setImmediate();
  assert.deepEqual(failed, { error: failure, district: 'west' });
  assert.equal(host.pausedByMode, false);
  assert.deepEqual(host.hud().lines, ['start']);
});

for (const late of ['resolve', 'reject']) {
  test('exit during load: old ' + late + ' cannot alter the new game', async t => {
    const old = Promise.withResolvers(), current = Promise.withResolvers();
    const errors = [];
    const open = task => match(t, { commands: loadFirst, onLoadMap: () => task.promise,
      onLoadMapError: error => errors.push(error) }).host;
    const first = open(old);
    await setImmediate();
    first.dispose();
    assert.equal(first.pausedByMode, false);
    const next = open(current);
    await setImmediate();
    old[late](new Error('late'));
    await setImmediate();
    assert.deepEqual(first.hud().lines, ['start']);
    assert.deepEqual(next.hud().lines, ['start']);
    assert.equal(next.loadingMap, true);
    assert.deepEqual(errors, []);
    current.resolve();
    await setImmediate();
    assert.deepEqual(next.hud().lines, ['start', 'mapReady']);
  });
}

test('finish freezes state even for reentrant, late combat and restart events', t => {
  const results = [], settlements = [];
  const { host, player, actors: [bot] } = match(t, {
    commands: e => e.type === 'tick' ? [finish] : [],
    persist: { settle: (_, state, value) => settlements.push(value) },
    onFinish(value) { results.push(value); host.reportHit({ victim: bot, attacker: player, weapon: 'knife' }); },
  });
  player.hp = 63;
  host.tick(1);
  const before = structuredClone({ state: host.state, player });
  assert.deepEqual(host.hud().lines, ['start', 'tick']);
  host.reportDown({ victim: bot, killer: player, weapon: 'rifle' });
  host.choose({ type: 'choose', slot: 'route', id: 'west' });
  host.applyPlayerDamage({ attacker: bot, amount: 50 });
  host.runtime.dispatch({ type: 'mapReady' });
  host.start();
  host.dispatch({ type: 'tick', dt: 1 });
  assert.deepEqual({ state: host.state, player }, before);
  assert.deepEqual(host.result, result);
  assert.deepEqual(results, [result]);
  assert.deepEqual(settlements, [result]);
});

test('finish blocks late damage to both sides and late map failure', async t => {
  const errors = [], task = Promise.withResolvers();
  const { host, player, bots, actors: [bot] } = match(t, {
    commands: e => e.type === 'start' ? [load] : e.type === 'down' ? [finish] : [],
    onLoadMap: () => task.promise, onLoadMapError: error => errors.push(error),
  });
  await setImmediate();
  host.reportDown({ victim: bot, killer: player, weapon: 'rifle' });
  task.reject(new Error('late'));
  await setImmediate();
  bot.shield = 0;
  bots.hurt(bot, 25, player);
  host.applyPlayerDamage({ attacker: bot, amount: 25 });
  assert.deepEqual([errors.length, bot.hp, player.hp], [0, 100, 100]);
});
