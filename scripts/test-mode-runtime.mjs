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

function actor(id, team, extra = {}) {
  return { id, team, kind: 'soldier', hp: 100, shield: 0, weapon: 'rifle', place: 'here', ...extra };
}
const spawn = (...list) => ({ type: 'spawn', list });
const convert = (id, team, kind = 'soldier') => ({ type: 'convert', id, team, kind, hp: 80 });
const duel = spawn(actor('player', 'blue'), actor('bot-1', 'red'));
const script = (...steps) => (_, state) => steps[state.events.length - 1] ?? [];

function strike({ host, player, bots }, target, weapon = 'rifle', baseDamage = 100) {
  const shotMeta = host.beginPlayerShot(weapon, LAN_WEAPONS[weapon].capacity, 1);
  const amount = host.computeDamage({ attacker: player, victim: target, weapon, baseDamage, shotMeta });
  const hit = bots.hurt(target, amount, player, false, undefined, weapon);
  host.finishPlayerShot(weapon, hit);
}

test('convert changes both directions of friendly fire immediately and switches melee restrictions', t => {
  const switches = [convert('bot-1', 'blue', 'infected'), convert('player', 'red', 'melee'),
    convert('bot-1', 'red'), convert('player', 'blue')];
  const game = match(t, { commands: (e, state) => e.type === 'start' ? [duel]
    : e.type === 'tick' ? [switches[state.events.filter(event => event.type === 'tick').length - 1]] : [] });
  const { host, gun, player, actors: [bot] } = game;
  for (let step = 1; step <= switches.length; step++) {
    host.tick(dt);
    const { id, team, kind, hp } = switches[step - 1];
    const changed = id === 'player' ? player : bot;
    assert.deepEqual([changed.team, changed.kind, changed.hp], [team, kind, hp]);
    assert.equal(Boolean(bot.melee), step < 3);
    assert.equal(host.canEquip('rifle'), step === 1 || step === 4);
    if (step === 2) assert.equal(gun.weapon, 'knife');
    const loss = step % 2 === 0 ? 9 : 0;
    const expected = [player.hp - loss, bot.hp - loss];
    strike(game, bot, gun.weapon, 9);
    host.applyPlayerDamage({ amount: 9, attacker: bot, weapon: bot.weapon });
    assert.deepEqual([player.hp, bot.hp], expected);
  }
});

function attackUntilHit({ bots, player, host, actors: [attacker, target] }) {
  Object.assign(attacker, { x: 0, z: 0, yaw: 0, think: 0 });
  // Keep the second bot a stationary target, so it cannot win the draw.
  if (target) Object.assign(target, { x: 0, think: 5, shotIn: 5 });
  for (let i = 0; i < 180 && !host.state.events.some(e => e.type === 'hit'); i++) bots.update(dt, player);
}

for (const [from, to] of [['player', 'bot-1'], ['bot-1', 'bot-2'], ['bot-1', 'player']]) {
  for (const weapon of ['rifle', 'knife']) {
    for (const turn of [false, true]) {
      test(from + ' → ' + to + ' ' + weapon + (turn ? ' converts on hit' : ' hit before down'), t => {
        const kind = weapon === 'knife' ? 'melee' : 'soldier';
        const game = match(t, {
          count: to === 'bot-2' ? 2 : 1,
          rules: () => ({ profiles: { [kind]: { damage: 100 } } }),
          commands(e) {
            if (e.type === 'start') return [spawn(actor(from, 'red', { kind, weapon }), actor(to, 'blue'))];
            if (turn && e.type === 'hit') return [convert(e.victim, 'red', 'infected')];
            return [];
          },
        });
        const { host, player, actors } = game;
        const victim = [player, ...actors].find(a => a.id === to);
        victim.z = weapon === 'knife' ? 1.2 : 3;
        if (to === 'bot-2') player.alive = false;
        if (from === 'player') strike(game, victim, weapon);
        else attackUntilHit(game);
        const events = [{ type: 'hit', attacker: from, victim: to, weapon }];
        if (!turn) events.push({ type: 'down', killer: from, victim: to, weapon, head: false });
        assert.deepEqual(host.state.events.slice(1), events);
        assert.deepEqual([victim.team, victim.hp, victim.alive], turn ? ['red', 80, true] : ['blue', 0, false]);
      });
    }
  }
}

test('down can rescue the player in place during the same attack', t => {
  const { player, host, actors: [bot] } = match(t, { commands: e => e.type === 'start' ? [duel]
    : e.type === 'down' ? [{ type: 'respawn', id: e.victim, hp: 17, place: 'here' }] : [] });
  player.x = 7;
  const outcome = host.applyPlayerDamage({ amount: 200, attacker: bot, head: true });
  assert.deepEqual(host.hud().lines, ['start', 'hit', 'down']);
  assert.equal(host.state.events.at(-1).head, true);
  assert.deepEqual([outcome.rescued, outcome.downed, player.alive, player.hp, player.x], [true, false, true, 17, 7]);
});

for (const kind of ['soldier', 'infected']) {
  for (const target of ['player', 'bot-2']) {
    test(kind + ' profile and damageScale apply once against ' + target, t => {
      const game = match(t, {
        count: target === 'player' ? 1 : 2,
        commands: script([spawn(actor('bot-1', 'red', { kind }), actor(target, 'blue')),
          { type: 'damageScale', id: 'bot-1', scale: 2 }]),
        rules: () => ({ profiles: { [kind]: { damage: 13 } }, player: { damageTaken: .5 } }),
      });
      const { player, actors } = game;
      if (target !== 'player') player.alive = false;
      const victim = target === 'player' ? player : actors[1];
      victim.z = 1.5;
      attackUntilHit(game);
      assert.equal(victim.hp, target === 'player' ? 87 : 74);
    });
  }
}

test('player damageScale and mode.damage multiply actual outgoing and incoming damage', t => {
  const game = match(t, { commands: script([duel, { type: 'damageScale', id: 'player', scale: 3 }]),
    damage: (_, shot) => shot.attacker === 'player' ? .5 : 2 });
  const { player, host, actors: [bot] } = game;
  strike(game, bot, 'rifle', 10);
  host.applyPlayerDamage({ amount: 10, attacker: bot });
  assert.deepEqual([bot.hp, player.hp], [85, 80]);
});
