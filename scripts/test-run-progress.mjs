import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRun, saveRun, loadProgress, saveProgress, dailySeed, PERK_PRICES, unlockPerk, settleRun } from '../src/run/progress.js';
import expedition from '../src/modes/expedition.js';
import { PERK_IDS } from '../src/run/story.js';

const RUN = 'ember-quay.run', PROGRESS = 'ember-quay.progress';
function memory() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
}

function create(seed, saved = null, unlocked = PERK_IDS) {
  return expedition.create({
    seed, district: 'ridge', primary: 'rifle', difficulty: 'standard',
    actors: Array.from({ length: 10 }, (_, i) => ({ id: i ? `bot-${i}` : 'player', name: `P${i}` })),
    run: { first: false, heat: 0, unlocked: [...unlocked], saved },
  });
}

// Record the host-visible suffix from any checkpoint, including the replayed decision.
// Saving only the map or current offer cannot reproduce subsequent drafts and spawns.
function play(initial, checkpoint = () => {}) {
  const log = [], live = new Set();
  let state = initial, event = { type: 'start' };
  for (let step = 0; step < 2000; step++) {
    const result = expedition.reduce(state, event);
    state = result.state;
    event = null;
    for (const c of result.commands) {
      if (c.type === 'loadMap' || c.type === 'offer') {
        checkpoint(c, state, log.length);
        event = c.type === 'loadMap' ? { type: 'mapReady' } : { type: 'choose', slot: c.slot, id: c.ids[0] };
      }
      log.push(c);
      if (c.type === 'spawn') {
        log.push(expedition.rules(state));
        for (const e of c.list) if (e.id !== 'player') live.add(e.id);
      }
      if (c.type === 'finish') return log;
    }
    if (!event && live.size) {
      const victim = live.values().next().value;
      live.delete(victim);
      event = { type: 'down', victim, killer: 'player', weapon: 'rifle', head: false };
    }
    event ??= { type: 'tick', dt: 0.5 };
  }
  assert.fail('checkpoint did not reach settlement');
}

function versioned(storage, key) {
  const data = JSON.parse(storage.getItem(key));
  assert.ok(Number.isInteger(data.version) && data.version >= 1, `${key} version`);
  return data;
}

test('every station and decision survives storage, JSON and repeated re-entry', () => {
  const checkpoints = [];
  const log = play(create(7123), (c, state, index) => {
    const storage = memory();
    saveRun(storage, state);
    versioned(storage, RUN);
    checkpoints.push({ storage, state, index, kind: c.slot ?? c.type });
  });
  for (const [kind, count] of [['loadMap', 6], ['perk', 6], ['route', 4]]) {
    assert.equal(checkpoints.filter(c => c.kind === kind).length, count);
  }
  for (const { storage, state, index, kind } of checkpoints) {
    for (const seed of [9, 101]) {
      const saved = loadRun(storage);
      assert.deepEqual(saved, state, 'loadRun must return the complete checkpoint');
      const resumed = play(create(seed, JSON.parse(JSON.stringify(saved))));
      // 第一站还没进图时由 mapReady 出场；其余进度续局要先把玩家和护盾摆好，之后逐条一致。
      if (kind !== 'loadMap' || state.station > 1) {
        const [spawn] = resumed.splice(0, 2);
        assert.equal(spawn.type, 'spawn');
        assert.deepEqual(spawn.list.map(p => [p.id, p.hp, p.shield, p.weapon]), [['player', 100, 50, state.primary]]);
      }
      assert.deepEqual(resumed, log.slice(index), `${kind} at command ${index} changed on re-entry`);
    }
  }
});

test('daily seed uses the supplied local calendar day, including year rollover', () => {
  const today = dailySeed('2026-12-31'), tomorrow = dailySeed('2027-01-01');
  assert.ok(Number.isSafeInteger(today) && Number.isSafeInteger(tomorrow));
  assert.notEqual(today, tomorrow);
  assert.notEqual(dailySeed('2026-12-30'), today);
  const schedule = seed => play(create(seed)).filter(c => c.type === 'offer' || c.type === 'loadMap');
  const original = schedule(today);
  assert.notDeepEqual(schedule(tomorrow), original);
  assert.equal(dailySeed('2026-12-31'), today);
  assert.deepEqual(schedule(dailySeed('2026-12-31')), original);
});

function fresh(storage = memory()) {
  const progress = loadProgress(storage);
  assert.equal(progress.marks, 0);
  assert.equal(progress.unlocked.length, 14);
  assert.equal(new Set(progress.unlocked).size, 14);
  for (const id of progress.unlocked) assert.ok(PERK_IDS.includes(id));
  for (const id of ['no-ceasefire', 'last-breath']) assert.ok(progress.unlocked.includes(id));
  for (const id of ['one-line', 'shadow-step']) assert.ok(!progress.unlocked.includes(id));
  return progress;
}

test('a saved unlock changes which cards can actually be drawn', () => {
  const storage = memory(), base = fresh(storage);
  const seen = () => {
    const { unlocked } = loadProgress(storage);
    const cards = new Set();
    for (let seed = 31; seed <= 94; seed++) {
      play(create(seed, null, unlocked), c => {
        if (c.slot === 'perk') for (const id of c.ids) {
          assert.ok(unlocked.includes(id), `locked card ${id}`);
          cards.add(id);
        }
      });
    }
    return cards;
  };
  const before = seen();
  assert.ok(before.has('no-ceasefire') && !before.has('shadow-step'));
  saveProgress(storage, { ...base, unlocked: [...base.unlocked, 'shadow-step'] });
  const after = seen();
  assert.ok(after.has('no-ceasefire') && after.has('shadow-step'));
});

test('unlocks expand the pool without permanent damage, health or shield bonuses', () => {
  const storage = memory(), empty = memory();
  assert.equal(loadRun(storage), null);
  const base = fresh(storage);
  const expanded = { ...base, marks: 73, unlocked: [...PERK_IDS] };
  saveProgress(storage, expanded);
  versioned(storage, PROGRESS);
  const loaded = loadProgress(storage);
  assert.equal(loaded.marks, 73);
  assert.deepEqual(new Set(loaded.unlocked), new Set(PERK_IDS));
  fresh(empty);
  saveProgress(storage, { ...loaded, hp: 500, maxHp: 500, attack: 5, damage: 3, damageScale: 3,
    shieldMax: 20, bonuses: { health: 500, attack: 5 } });
  assert.deepEqual(loadProgress(storage), loaded, 'persisted permanent stats');
  const opening = unlocked => {
    const start = expedition.reduce(create(23, null, unlocked), { type: 'start' });
    const ready = expedition.reduce(start.state, { type: 'mapReady' });
    const commands = [...start.commands, ...ready.commands];
    const spawns = commands.flatMap(c => c.list ?? []);
    const target = spawns.find(e => e.id !== 'player');
    const damage = expedition.damage(ready.state, {
      attacker: 'player', victim: target?.id, weapon: 'rifle', head: false, round: 2, burst: 2,
      left: 28, distance: 12, streak: 0, pierced: 0, brokenFor: null, relay: null, braced: false,
    });
    return { damage, player: expedition.rules(ready.state).player,
      stats: commands.filter(c => c.id === 'player'), spawn: spawns.find(e => e.id === 'player') };
  };
  const initial = opening(base.unlocked);
  assert.equal(initial.damage, 1);
  if (initial.spawn) {
    assert.equal(initial.spawn.hp, 100);
    assert.equal(initial.spawn.shield, 50);
  }
  assert.deepEqual(opening(loaded.unlocked), initial);
});

test('marks buy exactly the ten locked cards, at their price and only once', () => {
  const base = Object.freeze({ ...fresh(), marks: 200 });
  Object.freeze(base.unlocked);
  const locked = PERK_IDS.filter(id => !base.unlocked.includes(id));
  assert.deepEqual(Object.keys(PERK_PRICES).sort(), [...locked].sort());
  for (const id of locked) {
    const price = PERK_PRICES[id];
    assert.ok(Number.isInteger(price) && price >= 60 && price <= 120, `${id} costs ${price}`);
    const poor = { ...base, marks: price - 1 };
    assert.deepEqual(unlockPerk(poor, id), poor, `${id} sold below its price`);
    const bought = unlockPerk({ ...base, marks: price }, id);
    assert.equal(bought.marks, 0);
    assert.deepEqual([...bought.unlocked].sort(), [...base.unlocked, id].sort());
    const rich = { ...bought, marks: 500 };
    assert.deepEqual(unlockPerk(rich, id), rich, `${id} charged twice`);
  }
  for (const id of [base.unlocked[0], 'missing-perk', '__proto__', undefined]) {
    assert.deepEqual(unlockPerk(base, id), base, `${id} changed progress`);
  }
});

test('settlement banks marks and opens challenge levels one at a time, never on easy', () => {
  const base = Object.freeze(fresh());
  assert.equal(base.heat, 0);
  const settle = (progress, won, marks, difficulty = 'standard', heat = 0) =>
    settleRun(progress, { won, marks, difficulty, heat });
  const lost = settle(base, false, 45);
  assert.deepEqual([lost.marks, lost.heat], [45, 0]);
  assert.deepEqual(lost.unlocked, base.unlocked);
  assert.equal(settle(base, true, 125, 'easy').heat, 0);
  let progress = settle(lost, true, 125);
  assert.deepEqual([progress.marks, progress.heat], [170, 1]);
  assert.equal(settle(progress, true, 125).heat, 1, 'replaying a lower level opened another');
  for (let heat = 1; heat <= 8; heat++) progress = settle(progress, true, 0, 'standard', heat);
  assert.equal(progress.heat, 8);
  const storage = memory();
  saveProgress(storage, progress);
  assert.deepEqual(loadProgress(storage), progress);
  for (const marks of [-5, NaN, Infinity, '9', undefined]) {
    assert.equal(settle(progress, false, marks).marks, progress.marks, `invalid marks ${marks}`);
  }
});

function populated() {
  const storage = memory(), base = fresh(storage);
  const extra = PERK_IDS.find(id => !base.unlocked.includes(id));
  const unlocked = [...base.unlocked, extra];
  saveProgress(storage, { ...base, marks: 75, unlocked });
  let offer;
  play(create(148, null, unlocked), (c, state) => {
    if (!offer && c.slot === 'perk') {
      offer = c;
      saveRun(storage, state);
    }
  });
  assert.ok(offer && loadRun(storage));
  assert.ok(loadProgress(storage).unlocked.includes(extra));
  return { storage, extra, offer };
}

// Corrupt actual persisted data, independent of the storage envelope around the run.
function corrupt(storage, key, kind, id) {
  const data = versioned(storage, key);
  let raw;
  if (kind === 'broken JSON') raw = '{"version":';
  if (kind === 'old version') data.version--;
  if (kind === 'future version') data.version++;
  if (kind === 'unknown perk') raw = storage.getItem(key).replaceAll(JSON.stringify(id), '"missing-perk"');
  if (kind === 'out of range' || kind === 'heat above 8') {
    const field = key === RUN ? 'heat' : 'marks';
    const invalid = kind === 'heat above 8' ? 9 : -1;
    raw = JSON.stringify(data, (k, v) => k === field ? invalid : v);
  }
  raw ??= JSON.stringify(data);
  assert.notEqual(raw, storage.getItem(key), `fixture did not corrupt ${kind}`);
  storage.setItem(key, raw);
  return raw;
}

const corruptions = ['broken JSON', 'out of range', 'unknown perk', 'old version', 'future version'];
for (const kind of [...corruptions, 'heat above 8']) {
  test(`run: ${kind} cannot resume or erase unlocks`, () => {
    const { storage, extra, offer } = populated();
    const raw = corrupt(storage, RUN, kind, offer.ids[0]);
    assert.equal(loadRun(storage), null);
    assert.equal(storage.getItem(RUN + '.bad'), raw);
    assert.ok(loadProgress(storage).unlocked.includes(extra));
  });
}
for (const kind of corruptions) {
  test(`progress: ${kind} preserves recoverable choices`, () => {
    const { storage, extra } = populated();
    const raw = corrupt(storage, PROGRESS, kind, 'no-ceasefire');
    const repaired = loadProgress(storage);
    if (kind === 'broken JSON') assert.deepEqual(repaired, fresh());
    else {
      assert.ok(repaired.unlocked.includes(extra));
      assert.ok(repaired.unlocked.every(id => PERK_IDS.includes(id)));
      assert.equal(repaired.marks, kind === 'out of range' ? 0 : 75);
    }
    if (kind !== 'old version') assert.equal(storage.getItem(PROGRESS + '.bad'), raw);
    assert.ok(loadRun(storage));
  });
}

test('blocked reads, writes and backup writes leave the game playable', () => {
  const fail = () => { throw new Error('storage unavailable'); };
  const blocked = { getItem: fail, setItem: fail, removeItem: fail };
  assert.doesNotThrow(() => loadRun(blocked));
  assert.equal(loadRun(blocked), null);
  const defaults = fresh(blocked);
  assert.doesNotThrow(() => saveProgress(blocked, defaults));
  const log = play(create(123, null, defaults.unlocked), (_, state) => saveRun(blocked, state));
  assert.equal(log.at(-1).result.winner, 'player');
  const full = { ...blocked, getItem: () => '{' };
  assert.equal(loadRun(full), null);
  assert.deepEqual(loadProgress(full), defaults);
});
