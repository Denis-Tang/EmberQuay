import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sample, unknownCommand, violations } from './fixtures/mode-sample.mjs';

const events = ['start', 'tick', 'down', 'hit', 'choose', 'mapReady'];
const commands = ['spawn', 'respawn', 'convert', 'loadout', 'refill', 'heal', 'speed',
  'damageScale', 'offer', 'loadMap', 'notice', 'finish'];
const options = {
  seed: 42, district: 'harbor', primary: 'rifle', difficulty: 'standard',
  actors: Array.from({ length: 10 }, (_, i) => ({ id: i ? `bot-${i}` : 'player', name: `P${i}` })),
};
const tick = { type: 'tick', dt: 1 / 16 }; // Exact binary fraction, below the simulation dt cap.
const unknown = { type: 'unlisted', data: { value: 0 } };
const down = victim => ({ type: 'down', victim, killer: 'player', weapon: 'rifle', head: false });

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function pure(fn) {
  const random = Math.random, now = Date.now;
  const descriptor = Object.getOwnPropertyDescriptor(performance, 'now');
  try {
    Math.random = () => assert.fail('Math.random');
    Date.now = () => assert.fail('Date.now');
    performance.now = () => assert.fail('performance.now');
    return fn();
  } finally {
    Math.random = random;
    Date.now = now;
    if (descriptor) Object.defineProperty(performance, 'now', descriptor);
    else delete performance.now;
  }
}

function roundTrip(state) {
  const restored = JSON.parse(JSON.stringify(state));
  assert.deepEqual(restored, state, 'JSON changed state');
  return restored;
}

function replay(mode, checkCommands) {
  const create = () => mode.create(structuredClone(options));
  let state = create(), peer = create(), restored = roundTrip(state);
  assert.deepEqual(peer, state, 'create determinism');
  const { rivalry, autoRespawn, maxShooters } = mode.rules(freeze(state));
  assert.ok(['teams', 'ffa'].includes(rivalry));
  assert.equal(typeof autoRespawn, 'boolean');
  assert.ok(Number.isFinite(maxShooters));
  const hud = roundTrip(mode.hud(state));
  assert.ok('title' in hud && 'clock' in hud && Array.isArray(hud.lines) && Array.isArray(hud.ranks));

  let finished = false;
  function step(event) {
    freeze(event);
    const reduce = input => mode.reduce(freeze(input), event);
    const result = reduce(state), other = reduce(peer), resumed = reduce(restored);
    assert.deepEqual(other, result, 'reduce determinism');
    assert.deepEqual(resumed, result, 'JSON continuation');
    const list = result.commands;
    assert.ok(Array.isArray(list), 'commands must be an array');
    for (const command of list) assert.ok(commands.includes(command.type), `unknown command ${command.type}`);
    if (checkCommands) assert.notEqual(checkCommands(list), false, 'checkCommands rejected list');
    if (finished) assert.deepEqual(list, [], 'commands after finish');
    if (event.type === unknown.type) {
      assert.equal(result.state, state, 'unknown event must preserve state identity');
      assert.deepEqual(list, [], 'unknown event emitted commands');
    }
    state = result.state;
    peer = other.state;
    restored = roundTrip(state);
    const end = list.findIndex(command => command.type === 'finish');
    if (end !== -1) {
      assert.equal(end, list.length - 1, 'commands after finish');
      finished = true;
    }
    return list;
  }
  return { step, get finished() { return finished; } };
}

function silent(game) {
  for (const event of [tick, down('bot-1'), { type: 'hit', victim: 'player', attacker: 'bot-1', weapon: 'knife' },
    { type: 'choose', slot: 0, id: 'unused' }, { type: 'mapReady' }, { type: 'start' }, unknown, tick]) {
    game.step(event);
  }
}

function replies(list) {
  const queue = [];
  for (const command of list) {
    if (command.type === 'offer') {
      const [choice] = command.ids ?? command.options ?? [];
      const id = choice?.id ?? choice;
      assert.ok(id != null, 'empty offer');
      queue.push({ type: 'choose', slot: command.slot ?? 0, id });
    }
    if (command.type === 'loadMap') queue.push({ type: 'mapReady' });
    if (command.type === 'spawn') {
      for (const actor of command.list ?? [command]) {
        const id = actor.id ?? actor;
        assert.ok(['string', 'number'].includes(typeof id), 'spawn missing actor id');
        if (id !== 'player') queue.push(down(id));
      }
    }
  }
  return queue;
}

function playToEnd(mode, checkCommands, limit = 1800) {
  const game = replay(mode, checkCommands);
  game.step(unknown);
  const queue = [{ type: 'start' }];
  const infectionRounds = new Set();
  let elapsed = 0;
  const timed = mode.id === 'deathmatch' || mode.id === 'arsenal';
  if (timed) limit = 300;
  if (mode.id === 'infection') limit = 3 * (150 + 12);
  // Bound both simulated time and chains of immediate expedition replies.
  for (let step = 0; step < 50000 && elapsed <= limit; step++) {
    const event = queue.shift() ?? tick;
    if (event === tick) elapsed += tick.dt;
    const list = game.step(event);
    // Without hits, each round's initial infections are its only conversions.
    if (mode.id === 'infection' && list.some(c => c.type === 'convert')) {
      infectionRounds.add(Math.floor(elapsed / 150));
    }
    if (game.finished) {
      if (timed) assert.equal(elapsed, 300, `${mode.id} duration`);
      if (mode.id === 'infection') {
        assert.deepEqual([...infectionRounds], [0, 1, 2], 'expected three rounds of initial infections');
        // Allow preparation inside or before each 150-second round.
        assert.ok(elapsed >= 450 && elapsed <= 486, `three rounds: ${elapsed}s`);
      }
      silent(game);
      return;
    }
    if (mode.id === 'expedition') queue.push(...replies(list));
  }
  assert.fail(`${mode.id}: no finish after ${elapsed}s`);
}

function fuzz(mode, checkCommands) {
  let seed = 12345;
  function pick(n) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * n);
  }
  let game;
  for (let i = 0; i < 10000; i++) {
    if (!game || game.finished) {
      game = replay(mode, checkCommands);
      game.step({ type: 'start' });
    }
    const victim = pick(10), attacker = (victim + 1 + pick(9)) % 10;
    const hit = { victim: options.actors[victim].id, weapon: ['rifle', 'sniper', 'pistol', 'knife'][pick(4)] };
    const killer = options.actors[attacker].id;
    const event = [
      { type: 'tick', dt: (1 + pick(6)) / 60 }, { type: 'down', ...hit, killer, head: !!pick(2) },
      { type: 'hit', ...hit, attacker: killer }, { type: 'choose', slot: pick(3), id: 'unused' },
      { type: 'mapReady' }, unknown, tick,
    ][pick(7)];
    game.step(event);
    if (game.finished) silent(game);
  }
}

test('sample survives replay, finish and 10000 seeded events', () => pure(() => {
  playToEnd(sample, undefined, 2);
  fuzz(sample);
}));

for (const [name, defect, expected] of violations) {
  test(`gate rejects ${name}`, () => {
    assert.throws(() => pure(() => playToEnd({ ...sample, ...defect }, undefined, 2)), expected);
  });
}

test('expedition replies choose an offered id, acknowledge loading and down each enemy', () => {
  assert.deepEqual(replies([
    { type: 'offer', slot: 'perk', ids: ['ammo', 'armor'] },
    { type: 'loadMap', district: 'harbor' },
    { type: 'spawn', list: [{ id: 'player' }, { id: 'bot-1' }, { id: 'bot-2' }] },
  ]), [
    { type: 'choose', slot: 'perk', id: 'ammo' }, { type: 'mapReady' }, down('bot-1'), down('bot-2'),
  ]);
});

test('contract declares the protocol and rejects malformed modes and unknown commands', async () => {
  const { EVENTS, COMMANDS, checkMode, checkCommands } = await import('../src/modes/contract.js');
  const names = values => new Set(values instanceof Set ? values : Object.values(values));
  assert.deepEqual(names(EVENTS), new Set(events));
  assert.deepEqual(names(COMMANDS), new Set(commands));
  assert.notEqual(checkMode(sample), false);
  assert.notEqual(checkCommands([]), false);
  function rejects(check, value) {
    try { return check(value) === false; } catch { return true; }
  }
  assert.ok(rejects(checkMode, { ...sample, reduce: null }), 'accepted a mode without reduce');
  assert.ok(rejects(checkCommands, [{ type: 'unlisted' }]), 'accepted unknown command');
});

test('every registered mode satisfies the contract', async t => {
  const { MODE_IDS, loadMode } = await import('../src/modes/registry.js');
  const { checkMode, checkCommands } = await import('../src/modes/contract.js');
  const ids = [...MODE_IDS];
  assert.ok(ids.length, 'empty registry');
  assert.ok(ids.includes('deathmatch'), 'missing deathmatch');
  for (const id of ids) await t.test(id, async t => {
    const mode = await loadMode(id);
    assert.equal(mode.id, id);
    assert.notEqual(checkMode(mode), false);
    await t.test('deterministic replay through finish', () => pure(() => playToEnd(mode, checkCommands)));
    await t.test('10000 seeded events', () => pure(() => fuzz(mode, checkCommands)));
  });
});

test('runtime dispatches the sample and throws on unknown commands', async () => {
  const { createRuntime } = await import('../src/modes/runtime.js');
  const host = () => {};
  const runtime = createRuntime({ mode: sample, options, host });
  runtime.dispatch({ type: 'start' });
  assert.equal(runtime.finished, false);
  assert.deepEqual(runtime.hud(), sample.hud(runtime.state));
  assert.deepEqual(runtime.rules(), sample.rules(runtime.state));
  runtime.dispatch({ type: 'tick', dt: 1 });
  assert.equal(runtime.finished, true);
  const bad = createRuntime({ mode: unknownCommand, options, host });
  assert.throws(() => bad.dispatch({ type: 'start' }));
});
