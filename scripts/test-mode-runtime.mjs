import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Group, MathUtils, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { createBots } from '../src/bots.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { gunDamage, rifleCooldown, shotBloom } from '../src/lan-weapon.js';
import { DEFAULT_FOV, gameplayFov, stepSniperScope } from '../src/sniper-scope.js';
import { createModeHost, resolveModeSeed } from '../src/modes/host.js';
import deathmatch from '../src/modes/deathmatch.js';
import { collisionWorld } from '../src/world-kit.js';

const bounds = { minX: -22, maxX: 22, minZ: -12, maxZ: 12 };
const spawnPoints = [-18, 0, 18].map(x => ({ x, z: 0, yaw: 0 }));
const map = { bounds, spawnPoints, ...collisionWorld([], bounds) };
const home = { x: -8, z: 3, yaw: 1 };
const dt = 1 / 60;

// Geometry only. Navigation, targeting, ray intersections, attacks and damage are real.
function squad(t, count, handlers = {}, spare = 0) {
  const group = new Group();
  const rigs = Array.from({ length: count + spare }, () => {
    const root = new Group(), skull = new Object3D(), muzzle = new Object3D();
    skull.position.y = 1.61;
    muzzle.position.set(0, 1.42, .4);
    root.add(skull, muzzle);
    group.add(root);
    return { root, skull, muzzle, frame: 1, tall: 1, pose() {}, collapse() {} };
  });
  const bots = createBots({ scene: new Scene(), map, seed: 42, count, pool: { group, rigs }, ...handlers });
  t.after(() => bots.dispose());
  return bots;
}

function match(t, {
  count = 1, spare = 0, query = new URLSearchParams('seed=42'), persist, storage = null,
  commands = () => [], rules = () => ({}), damage, difficulty, ...hooks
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
    difficulty,
    onKill: event => host.reportDown(event),
    onShot({ hit, target, actor, damage, head, from, to }) {
      if (hit && target === player) incoming(actor, damage, 'rifle', head, from.distanceTo(to));
    },
    onMeleeHit({ attacker, victim, damage, weapon, distance }) {
      if (victim === player) incoming(attacker, damage, weapon, false, distance);
    },
  }, spare);
  const host = createModeHost({
    mode, query, storage, options: { seed: resolveModeSeed(query) },
    getPlayer: () => player, getBots: () => bots, getDefaultSpawn: () => home,
    ensureBots: needed => { bots.grow(needed); return bots; },
    onPlayerSpawn: pos => Object.assign(player, pos),
    getWeaponState: () => gun, applyWeaponState: patch => Object.assign(gun, patch),
    ...hooks,
  });
  t.after(() => host.dispose());
  host.start();
  return { player, bots, host, gun, actors: bots.actors };
}

test('seed reaches create: independent games by default, repeatable including zero when specified', t => {
  function play(search) {
    const g = {
      createModeHost, resolveModeSeed, activeMode: deathmatch, session: null, guestMode: false,
      player: { id: 'player', name: 'Player' }, bots: squad(t, 1), query: new URLSearchParams(search),
      district: 'harbor', primary: 'rifle', ui: { settings: { botDifficulty: 'standard' } },
      modeHud: null, syncModeHud() {}, cueTelegraph() {},
    };
    runInNewContext(section('function createSoloModeHost(', 'function resetRound('), g);
    const host = g.createSoloModeHost();
    host.start();
    t.after(() => host.dispose());
    // Normalize the VM's Array prototype before comparing the two states.
    return structuredClone(host.state);
  }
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
    function record(key) {
      log.push(key);
      if (fault === key) throw new Error('persist.' + key);
    }
    const storage = {
      write(key, value) {
        if (fault === 'storage') throw new Error('unavailable');
        if (key === 'save') saves.push(structuredClone(value));
        if (key === 'settle') settled.push(structuredClone(value));
      },
    };
    const persist = {
      options(store, query) { record('options'); store.write('options'); return { heat: Number(query.get('heat')) }; },
      save(store, state) { record('save'); store.write('save', state); },
      settle(store, state, result) { record('settle'); store.write('settle', { state, result }); },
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

test('exiting before the queued load starts leaves the current district intact', async t => {
  let district = 'home';
  const { host } = match(t, { commands: loadFirst, onLoadMap: next => { district = next; } });
  host.dispose();
  await setImmediate();
  assert.equal(district, 'home');
  assert.deepEqual(host.hud().lines, ['start']);
});

test('a superseded load in the same host cannot signal readiness for its replacement', async t => {
  const west = Promise.withResolvers(), east = Promise.withResolvers();
  const { host } = match(t, {
    commands: script([load], [{ type: 'loadMap', district: 'east' }]),
    onLoadMap: district => district === 'west' ? west.promise : east.promise,
  });
  await setImmediate();
  host.dispatch({ type: 'down', victim: 'bot-1', killer: 'player', weapon: 'rifle', head: false });
  west.resolve();
  await setImmediate();
  assert.equal(host.loadingMap, true);
  assert.deepEqual(host.hud().lines, ['start', 'down']);
  east.resolve();
  await setImmediate();
  assert.equal(host.pausedByMode, false);
  assert.deepEqual(host.hud().lines, ['start', 'down', 'mapReady']);
});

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
  for (const weapon of ['rifle', 'knife', 'sniper']) {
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

const both = fields => ['player', 'bot-1'].map(id => ({ ...fields, id }));

test('spawn and respawn: start points, here preserves coordinates, far avoids enemies', t => {
  const pair = (type, place, hp) => both({ type, hp, place });
  const { host, player, gun, actors: [bot] } = match(t, {
    commands: script(
      [spawn(actor('player', 'blue', { hp: 120, shield: 30, weapon: 'pistol', place: 'start' }),
        actor('bot-1', 'red', { kind: 'heavy', hp: 150, shield: 40, weapon: 'sniper', place: 'start' }))],
      pair('respawn', 'here', 50), pair('respawn', 'far', 70), pair('respawn', 'start', 90)),
  });
  assert.deepEqual([player.x, player.z, player.yaw, player.hp, player.shieldHp, gun.weapon],
    [home.x, home.z, home.yaw, 120, 30, 'pistol']);
  assert.ok(!map.blocked(bot.x, bot.z, .34));
  assert.deepEqual([bot.hp, bot.shieldHp, bot.weapon], [150, 40, 'sniper']);
  Object.assign(player, { alive: false, x: 6, z: 4 });
  Object.assign(bot, { alive: false, x: -16, z: 5 });
  host.tick(dt);
  assert.deepEqual([player.x, player.z, bot.x, bot.z], [6, 4, -16, 5]);
  assert.deepEqual([player.alive, player.hp, bot.alive, bot.hp], [true, 50, true, 50]);
  host.tick(dt);
  assert.ok(Math.hypot(player.x - bot.x, player.z - bot.z) > 20, `${player.x},${player.z} vs ${bot.x},${bot.z}`);
  assert.deepEqual([player.hp, bot.hp], [70, 70]);
  host.tick(dt);
  assert.deepEqual([player.x, player.z, player.hp, bot.hp], [-8, 3, 90, 90]);
  assert.ok(!map.blocked(bot.x, bot.z, .34));
  assert.deepEqual([player.team, player.kind, bot.team, bot.kind], ['blue', 'soldier', 'red', 'heavy']);
});

for (const id of ['player', 'bot-1']) {
  test('far prioritizes enemies over teammates for ' + id, t => {
    const { host, player, actors: [bot, enemy] } = match(t, { count: 2,
      commands: script([spawn(actor('player', 'blue'), actor('bot-1', 'blue'), actor('bot-2', 'red'))],
        [{ type: 'respawn', id, place: 'far', hp: 60 }]) });
    const [self, ally] = id === 'player' ? [player, bot] : [bot, player];
    Object.assign(self, { alive: false, x: -5, z: 0 });
    Object.assign(ally, { x: 14, z: 0 });
    Object.assign(enemy, { x: -18, z: 0 });
    host.tick(dt);
    assert.ok(self.x > 16);
  });
}

test('heal applies deltas independently, capped at spawn health and shield for either actor', t => {
  const { host, player, actors: [bot] } = match(t, { commands: script(
    [spawn(actor('player', 'blue', { hp: 80, shield: 20 }), actor('bot-1', 'red', { hp: 80, shield: 20 }))],
    both({ type: 'heal', hp: 5 }), both({ type: 'heal', shield: 6 }), both({ type: 'heal', hp: 100, shield: 100 })) });
  for (const a of [player, bot]) Object.assign(a, { hp: 40, shieldHp: 2, shieldDelayLeft: 3 });
  for (const expected of [[45, 2], [45, 8], [80, 20]]) {
    host.tick(dt);
    for (const a of [player, bot]) assert.deepEqual([a.hp, a.shieldHp], expected);
  }
});

test('speed overrides instead of stacking, expires back to the persistent multiplier', t => {
  const { host, bots, player, actors: [bot] } = match(t, { commands: script(
    [duel, ...both({ type: 'speed', scale: 1.2 })],
    [...both({ type: 'speed', scale: .8, seconds: 1 }), ...both({ type: 'speed', scale: .5, seconds: .125 })]) });
  assert.deepEqual([player.speedScale, bot.speedScale], [1.2, 1.2]);
  host.tick(dt);
  for (const scale of [.5, 1.2, 1.2]) {
    host.tick(.0625);
    bots.update(.0625, player);
    assert.deepEqual([player.speedScale, bot.speedScale], [scale, scale]);
  }
});

const loadout = (weapon, lock) => both({ type: 'loadout', weapon, lock });
test('loadout immediately fills the selected weapon, locks primary, permits knife and unlocks', t => {
  const { host, gun, actors: [bot] } = match(t, { commands: script([duel],
    loadout('sniper', true), loadout('knife', true), loadout('pistol', false)) });
  for (const [weapon, lock] of [['sniper', true], ['knife', true], ['pistol', false]]) {
    host.tick(dt);
    const { capacity, spare } = LAN_WEAPONS[weapon];
    assert.equal(host.canEquip('rifle'), !lock);
    assert.ok(host.canEquip(weapon) && host.canEquip('knife'));
    if (weapon === 'sniper') assert.equal(gun.primary, 'sniper');
    assert.deepEqual([gun.weapon, gun.ammo, gun.reserve], [weapon, capacity, spare]);
    assert.equal(bot.weapon, weapon);
    assert.equal(Boolean(bot.melee), weapon === 'knife');
  }
});

for (const what of ['mag', 'reserve', 'all']) {
  for (const rounds of [3, undefined]) {
    test('refill ' + what + ' ' + (rounds ?? 'full') + ' for the player', t => {
      const { host, gun } = match(t, { commands: script([duel],
        both({ type: 'refill', what, ...(rounds ? { rounds } : {}) })) });
      Object.assign(gun, { ammo: 2, reserve: 7 });
      host.tick(dt);
      const ammo = what === 'reserve' ? 2 : rounds ? 5 : 30;
      const reserve = what === 'mag' ? 7 : rounds ? 10 : 120;
      assert.deepEqual([gun.ammo, gun.reserve], [ammo, reserve]);
      assert.deepEqual(gun.stored.rifle, { ammo, reserve });
    });
  }
}

test('player spawning far uses the incoming team, including on a new round', t => {
  const { host, player, actors: [ally, enemy] } = match(t, { count: 2,
    commands: script([spawn(actor('bot-1', 'blue'), actor('bot-2', 'red'))],
      [spawn(actor('player', 'blue', { place: 'far' }))]) });
  Object.assign(ally, { x: 14, z: 0 });
  Object.assign(enemy, { x: -18, z: 0 });
  host.tick(dt);
  assert.equal(player.x, 18);
});

// Same headless approach as test-solo-sidearm: execute the production solo loop
// with a fixed aim sample and inert audiovisual outputs, sharing the host's gun.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
function section(from, to) {
  const start = main.indexOf(from), end = main.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return main.slice(start, end);
}
function solo({ gun, player, bots, host }) {
  const noop = () => {};
  Object.assign(gun, {
    player, bots, modeHost: host, map, LAN_WEAPONS, gunDamage, shotBloom, rifleCooldown, stepSniperScope,
    SNIPER_CADENCE: LAN_WEAPONS.sniper.cadence, camera: new PerspectiveCamera(),
    dir: new Vector3(), side: new Vector3(), impactPoint: new Vector3(),
    session: null, previousSlot: 'knife', scoped: () => false, view: noop, freezeBots: true,
    equipment: { select: noop, update: noop }, audio: { stopReload: noop, equip: noop, reload: noop, hit: noop, impact: noop },
    ui: { completeOnboardingStep: noop, impact: noop, settings: { sensitivity: 1.5, adsSensitivity: 1, fov: DEFAULT_FOV } },
    aiming: 0, zoomWeapon: 'rifle', lastTurnRate: 0, damp: MathUtils.damp, DEFAULT_FOV, gameplayFov, fx: { update: noop, impact: noop },
    move: noop, applyMouseLook: () => ({}), mouseScale: noop, poseCamera: noop, decayRecoil: noop,
    fireModel: noop, localGunEffects: noop, kickCamera: noop, confirmCrosshairHit: noop, impactSpatial: noop,
    syncHud: noop, tickHud: noop, clamp: x => x, parity: false, lanProbe: null, frameOnFire: false,
    aim: false, rezoom: false, aimMouse: false, aimTap: false, trigger: false, fireTap: false, heavyTap: false,
    grounded: true, sprint: false, emptyHeld: false, mouseX: 0, mouseY: 0, moveX: 0, moveZ: 0, shield: 0,
    equipFor: 0, reloadFor: 0, shotCool: 0, slashContact: 0, burst: 0, confirmedUntil: 0, lastHitWeapon: null,
  });
  gun.camera.position.y = 1;
  runInNewContext([
    "'use strict'; Math.random = () => .75;",
    section('const rifleAim=', 'const keys='),
    section('  function baseFov(', '  function mouseScale('),
    section('function weaponSlot(', 'function swap('),
    section('function beginReload(', 'function currentCrosshair('),
    section('function discharge(', 'function meleeContact('),
    section('function simulation(', 'function animateSlash('),
  ].join('\n'), gun);
  return gun;
}

test('solo: draw, reload with zero reserve, magazine, fire interval, free ammo, spread and pierce', t => {
  const game = match(t, {
    count: 3,
    commands: script([spawn(actor('player', 'blue'), ...[1, 2, 3].map(n => actor('bot-' + n, 'red')))]),
    rules: () => ({ player: { magazine: 1.5, reload: .5, drawTime: .5, fireRate: 2,
      spread: .25, freeAmmo: true, infiniteReserve: true, pierce: 1 } }),
  });
  const g = solo(game);
  game.actors.forEach((a, i) => Object.assign(a, { x: 0, z: -3 - i * 2 }));
  assert.equal(g.ammo, 45);
  g.equip('pistol');
  assert.deepEqual([g.weapon, g.equipFor], ['pistol', .13]);
  g.simulation(.15, .15);
  assert.equal(g.reserve, 0);
  assert.ok(g.beginReload());
  assert.equal(g.reloadFor, .55);
  for (let i = 0; i < 6; i++) g.simulation(.1, .1);
  assert.deepEqual([g.ammo, g.reserve], [18, 0]);
  g.fireTap = true;
  g.simulation(dt, dt);
  assert.deepEqual([g.ammo, g.shotCool], [18, .09]);
  // 小于 1 的散布倍率只从连射第 11 发开始生效。
  const bloom = shotBloom({ precision: false, scoped: false, aim: false, moving: 0, burst: 1, grounded: true });
  assert.ok(Math.abs(g.dir.x / -g.dir.z - .5 * bloom) < 1e-10);
  assert.equal(game.host.effectiveSpread(bloom, 10), bloom);
  assert.equal(game.host.effectiveSpread(bloom, 11), bloom * .25);
  assert.deepEqual(game.actors.map(a => a.hp), [68, 68, 100]);
});

test('shieldMax and shieldDelay change absorption, regeneration time and ceiling', t => {
  const { host, player, actors: [bot] } = match(t, {
    commands: script([spawn(actor('player', 'blue', { shield: 20 }), actor('bot-1', 'red')),
      { type: 'heal', id: 'player', shield: 50 }]),
    rules: () => ({ player: { shieldMax: 10, shieldDelay: -2 } }),
  });
  assert.equal(player.shieldHp, 30);
  host.applyPlayerDamage({ attacker: bot, amount: 35 });
  assert.deepEqual([player.hp, player.shieldHp, player.shieldDelayLeft], [95, 0, 3]);
  host.tick(3);
  assert.equal(player.shieldHp, 0);
  host.tick(1);
  assert.equal(player.shieldHp, 15);
  host.tick(2);
  assert.equal(player.shieldHp, 30);
});

for (const outcome of ['miss', 'body kill']) {
  test('noCooldown clears current delay for just one shot: ' + outcome, t => {
    const game = match(t, {
      commands: script([duel, ...loadout('sniper', true)]),
      rules: state => ({ player: { noCooldown: state.events.some(e => e.type === 'down' && e.head) } }),
    });
    const g = solo(game);
    g.equip('rifle');
    assert.equal(g.weapon, 'sniper');
    g.sniperCooldown = .9;
    game.host.reportDown({ killer: g.player, victim: 'previous', weapon: 'sniper', head: true });
    assert.equal(g.sniperCooldown, 0);
    assert.equal(game.host.isNoCooldown(), true);
    const [bot] = game.actors;
    Object.assign(bot, { x: outcome === 'miss' ? 5 : 0, z: -4, hp: 1 });
    g.fireTap = true;
    g.simulation(dt, dt);
    assert.equal(bot.alive, outcome === 'miss');
    assert.equal(g.ammo, 4);
    assert.equal(game.host.isNoCooldown(), false);
    assert.equal(g.sniperCooldown, LAN_WEAPONS.sniper.cadence);
    g.fireTap = true;
    g.simulation(dt, dt);
    assert.equal(g.ammo, 4);
  });
}

for (const kind of ['soldier', 'infected']) {
  test(kind + ' detectRange changes acquisition at the scaled player distance', t => {
    function acquired(range, distance) {
      const { bots, player, actors: [bot] } = match(t, {
        commands: script([spawn(actor('player', 'blue'), actor('bot-1', 'red', { kind }))]),
        rules: () => ({ player: { detectRange: range } }),
      });
      Object.assign(bot, { x: -distance / 2, z: 0, yaw: Math.PI / 2, think: 0 });
      player.x = distance / 2;
      bots.update(dt, player);
      return bot.focus?.id;
    }
    assert.equal(acquired(1, 20), 'player');
    assert.equal(acquired(.5, 20), undefined);
    assert.equal(acquired(.5, 18), 'player');
  });
}

test('reactionTime scales acquisition delay and postpones the first shot', t => {
  function engage(reactionTime) {
    const { bots, player, actors: [bot] } = match(t, {
      commands: script([duel]), rules: () => ({ reactionTime }),
    });
    const initial = bot.shotIn;
    Object.assign(bot, { x: 0, z: -4, yaw: 0, aim: 1, think: 0, shotIn: 0 });
    bots.update(dt, player);
    const delay = bot.shotIn;
    let frames = 0;
    while (!bot.flash && frames < 180) {
      bots.update(dt, player);
      frames++;
    }
    assert.ok(bot.flash > 0);
    return { initial, delay, frames };
  }
  const normal = engage(1), slow = engage(2);
  assert.equal(slow.initial, normal.initial * 2);
  assert.equal(slow.delay, normal.delay * 2);
  assert.ok(slow.frames > normal.frames);
});

test('maxShooters limits simultaneous live rounds at zero, one and full budget', t => {
  for (const maxShooters of [0, 1, 3]) {
    const { bots, player, actors } = match(t, { count: 3,
      commands: script([spawn(actor('player', 'blue'), ...[1, 2, 3].map(n => actor('bot-' + n, 'red')))]),
      rules: () => ({ maxShooters }),
    });
    actors.forEach((a, i) => {
      const x = (i - 1) * 3;
      Object.assign(a, { x, z: -5, yaw: Math.atan2(-x, 5), shotIn: 0, focus: player, think: 1, aim: 1 });
    });
    bots.update(dt, player);
    assert.equal(actors.filter(a => a.flash > 0).length, maxShooters);
  }
});

test('infected speed changes travel distance and profile cooldown delays the next hit', t => {
  function chase(speed, cooldown) {
    const game = match(t, {
      commands: script([spawn(actor('player', 'blue'), actor('bot-1', 'red', { kind: 'infected' }))]),
      rules: () => ({ profiles: { infected: { speed, cooldown, damage: 10 } } }),
    });
    const { bots, player, actors: [bot] } = game;
    Object.assign(bot, { x: 0, z: -6 });
    bots.update(.1, player);
    const travel = 6 + bot.z;
    player.z = 1;
    attackUntilHit(game);
    assert.equal(player.hp, 90);
    for (let i = 0; i < 80; i++) bots.update(dt, player);
    return { travel, hp: player.hp };
  }
  const fast = chase(4, .8), slow = chase(2, 1.8);
  assert.ok(fast.travel > 0 && Math.abs(fast.travel - 2 * slow.travel) < 1e-10);
  assert.deepEqual([fast.hp, slow.hp], [80, 90]);
});

function previousRound(t) {
  const game = match(t, {
    count: 3, rules: () => ({ maxShooters: 0, player: { magazine: 3, noCooldown: true } }),
    commands: script([
      spawn(actor('player', 'red', { shield: 60 }), actor('bot-1', 'red', { kind: 'heavy', shield: 80 }),
        actor('bot-2', 'blue', { kind: 'infected', weapon: 'knife' }), actor('bot-3', 'blue')),
      ...both({ type: 'speed', scale: .2 }), ...both({ type: 'damageScale', scale: 4 }),
      { type: 'loadout', id: 'player', weapon: 'sniper', lock: true },
    ]),
  });
  game.bots.update(dt, game.player);
  game.host.dispose();
  return game;
}

test('dispose releases player rules, lock, primary and modifiers before the next round', t => {
  const { player, host, gun, bots } = previousRound(t);
  assert.equal(bots.getRules(), null);
  assert.deepEqual([player.speedScale, player.damageScale, player.shieldHp, player.team], [1, 1, 0, null]);
  assert.equal(host.canEquip('rifle'), true);
  assert.equal(gun.primary, 'rifle');
  assert.equal(host.effectiveCapacity('rifle'), 30);
  assert.equal(host.isNoCooldown(), false);
});

function frameState(bots) {
  return bots.actors.map(a => ({
    id: a.id, x: a.x, z: a.z, vx: a.vx, vz: a.vz, yaw: a.yaw, hp: a.hp, alive: a.alive,
    focus: a.focus?.id, shield: a.shield, shieldHp: a.shieldHp, weapon: a.weapon, scale: a.model.root.scale.x,
    shotIn: a.shotIn, flash: a.flash, burst: a.burst, respawnIn: a.respawnIn,
  }));
}

for (const hosted of [false, true]) {
  test('dispose → deathmatch matches a clean squad every frame, hosted=' + hosted, t => {
    const reused = previousRound(t).bots, clean = squad(t, 3);
    for (const bots of [reused, clean]) {
      bots.reset();
      if (hosted) {
        const host = createModeHost({ mode: deathmatch, storage: null, getBots: () => bots,
          options: { seed: 42, actors: bots.actors.map(({ id, name }) => ({ id, name })) } });
        host.start();
        t.after(() => host.dispose());
      }
    }
    let damage = false;
    for (let i = 0; i < 1800; i++) {
      reused.update(dt);
      clean.update(dt);
      assert.deepEqual(frameState(reused), frameState(clean), 'frame ' + i);
      if (clean.actors.some(a => a.hp < 100)) damage = true;
    }
    assert.ok(damage, 'deathmatch must include actual damage');
  });
}

test('a mode that manages respawns starts with an empty field', t => {
  const { bots } = match(t, { count: 3, commands: script([spawn(actor('bot-1', 'red'))]) });
  assert.deepEqual(bots.actors.map(a => a.alive), [true, false, false]);
  assert.deepEqual(bots.actors.map(a => a.model.root.visible), [true, false, false]);
  const engine = match(t, { count: 3, commands: script([]), rules: () => ({ autoRespawn: true }) });
  assert.deepEqual(engine.actors.map(a => a.alive), [true, true, true]);
});

test('mapReady clears actors placed by the engine on the new map', async t => {
  const { host, bots, player } = match(t, {
    count: 3,
    commands: event => event.type === 'start' ? [{ type: 'loadMap', district: 'ridge' }]
      : event.type === 'mapReady' ? [spawn(actor('bot-1', 'red'))] : [],
    onLoadMap: async () => bots.reset(player),
  });
  await setImmediate();
  assert.ok(host.state.events.some(e => e.type === 'mapReady'));
  assert.deepEqual(bots.actors.map(a => a.alive), [true, false, false]);
});

test('spawning more actors than the squad keeps everyone already on the field', t => {
  const list = [1, 2, 3, 4, 5, 6].map(n => actor('bot-' + n, n < 4 ? 'blue' : 'red', { hp: 100 + n }));
  const { bots } = match(t, { count: 3, spare: 3, commands: script([spawn(...list)]) });
  assert.deepEqual(bots.actors.map(a => [a.id, a.team, a.hp, a.alive]),
    list.map(a => [a.id, a.team, a.hp, true]));
  assert.equal(bots.count, 6);
});

test('dispose restores names and drops every special enemy trait', t => {
  const { host, bots } = match(t, { count: 5, commands: script([spawn(
    ...['boss', 'heavy', 'sniper', 'elite', 'infected'].map(kind => actor(kind + '-1', 'red', { kind })))]) });
  const infected = [];
  for (const a of bots.actors) a.model.setInfected = on => infected.push(on);
  host.dispose();
  bots.reset();
  assert.deepEqual(bots.actors.map(a => a.id), [1, 2, 3, 4, 5].map(n => 'bot-' + n));
  for (const a of bots.actors) {
    for (const key of ['boss', 'heavy', 'sniper', 'elite', 'melee', 'kind', 'team']) assert.equal(a[key], undefined, key);
    assert.deepEqual([a.hp, a.model.root.scale.x], [100, 1]);
  }
  assert.deepEqual(infected, Array(5).fill(false));
});

test('respawning keeps the weapon locked by the mode; a new round releases it', t => {
  // 与主程序一致：正常出生会换回自选主武器。
  let game;
  game = match(t, {
    onPlayerSpawn: (pos, { keepWeapon } = {}) => {
      if (!keepWeapon && game) Object.assign(game.gun, { weapon: 'rifle' });
    },
    commands: script([duel], [{ type: 'loadout', id: 'player', weapon: 'pistol', lock: true }],
      [{ type: 'respawn', id: 'player', hp: 100, place: 'far' }],
      [{ type: 'convert', id: 'player', team: 'red', kind: 'infected', hp: 200 }],
      [{ type: 'respawn', id: 'player', hp: 200, place: 'far' }],
      [spawn(actor('player', 'blue'))]),
  });
  const { host, gun } = game;
  const seen = [];
  for (let i = 0; i < 5; i++) { host.tick(dt); seen.push(gun.weapon); }
  assert.deepEqual(seen, ['pistol', 'pistol', 'knife', 'knife', 'rifle']);
  assert.ok(host.canEquip('rifle') && host.canEquip('sniper'));
});

test('rules.aim fixes enemy marksmanship regardless of the lobby difficulty', t => {
  const list = [spawn(actor('player', 'blue'), actor('bot-1', 'red'))];
  const styles = ['easy', 'hard'].map(difficulty => {
    const { host, actors: [bot] } = match(t, { commands: script(list), rules: () => ({ aim: 'easy' }), difficulty });
    const inMode = { accuracy: bot.style.accuracy, shotIn: bot.shotIn };
    host.dispose();
    return { inMode, own: bot.style.accuracy };
  });
  assert.deepEqual(styles[0].inMode, styles[1].inMode);
  assert.ok(styles[1].own > styles[0].own, 'lobby difficulty returns after the mode ends');
});

test('reveal marks the last foes only after fifteen quiet seconds', t => {
  const { host, bots, player, actors } = match(t, { count: 3, rules: () => ({ reveal: true }),
    commands: script([spawn(actor('player', 'blue'), ...[1, 2, 3].map(n => actor('bot-' + n, 'red')))]) });
  const wait = seconds => { for (let i = 0; i < seconds; i++) host.tick(1); };
  wait(20);
  assert.equal(host.revealsFoes(), false, 'three foes left');
  bots.hurt(actors[0], 999, player);
  wait(14);
  assert.equal(host.revealsFoes(), false);
  wait(1);
  assert.equal(host.revealsFoes(), true);
  bots.hurt(actors[1], 1, player);
  assert.equal(host.revealsFoes(), false, 'contact resets the wait');
});

test('late recruits carry the names announced before the match', t => {
  const { bots } = match(t, { count: 2, spare: 3, commands: script([
    spawn(actor('player', 'blue'), ...[1, 2, 3, 4, 5].map(n => actor('bot-' + n, 'red')))]) });
  const recruit = bots.actors[4];
  assert.equal(recruit.id, 'bot-5');
  assert.equal(recruit.name, bots.identity(4).name);
  assert.notEqual(recruit.name, recruit.id);
});
