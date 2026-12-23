import assert from 'node:assert/strict';
import { test } from 'node:test';
import infection from '../src/modes/infection.js';

const ids = ['player', ...Array.from({ length: 9 }, (_, i) => `bot-${i + 1}`)];
const dt = 1 / 16;
const of = (list, type) => list.filter(c => c.type === type);
const forId = (list, type, id) => of(list, type).filter(c => c.id === id);
const isOutcome = c => c.type === 'notice' && ['infection.dawn', 'infection.overrun'].includes(c.key);
const outcomes = list => list.filter(isOutcome).map(c => c.key);
const hit = (attacker, victim, weapon = 'knife') => ({ type: 'hit', attacker, victim, weapon });
const down = (killer, victim, weapon = 'rifle', head = false) => ({ type: 'down', killer, victim, weapon, head });

function checkEffects(command) {
  // Include extra fields on otherwise ordinary commands and notice keys.
  assert.doesNotMatch(JSON.stringify(command), /flash|shake|fov|field[ _-]*of[ _-]*view|闪屏|闪红屏|抖镜|视场角/i);
  if (command.type === 'speed') assert.ok(command.scale <= 1.12, 'speed bonus exceeds 12%');
}

function game(seed, district = 'harbor') {
  let state = infection.create({
    seed, district, primary: 'rifle', difficulty: 'standard',
    actors: ids.map((id, i) => ({ id, name: `P${i}` })),
  });
  const log = [];
  function send(event) {
    const result = infection.reduce(state, event);
    state = result.state;
    for (const command of result.commands) {
      checkEffects(command);
      if (command.type === 'loadMap') assert.equal(command.district, district);
      log.push(command);
    }
    return result.commands;
  }
  function advance(seconds) {
    const from = log.length;
    for (let t = 0; t < seconds; t += dt) send({ type: 'tick', dt });
    return log.slice(from);
  }
  send({ type: 'start' });
  return { send, advance, log, spawns: 0, get state() { return state; }, get rules() { return infection.rules(state); } };
}

function checkInfected(list, id, team, hp) {
  // The last hit may also spawn the next round and reset weapons and speed.
  const reset = list.findIndex(c => c.type === 'spawn');
  if (reset >= 0) list = list.slice(0, reset);
  const changes = forId(list, 'convert', id);
  assert.equal(changes.length, 1, `immediate conversion of ${id}`);
  const change = changes[0];
  assert.equal(change.team, team);
  assert.equal(change.kind, 'infected');
  assert.equal(change.hp, hp);
  const speed = forId(list, 'speed', id).at(-1);
  assert.equal(speed?.scale, 1.1);
  assert.equal(speed.seconds, undefined);
  const loadout = forId(list, 'loadout', id).at(-1);
  if (id === 'player' || loadout) {
    assert.equal(loadout?.weapon, 'knife');
    if (id === 'player') assert.equal(loadout.lock, true);
  }
}

function prepare(g) {
  g.advance(12 - dt);
  const prep = g.log.slice(g.log.findLastIndex(isOutcome) + 1);
  assert.deepEqual(of(prep, 'convert'), [], 'infection during preparation');
  const spawns = of(g.log, 'spawn');
  const roster = spawns.slice(g.spawns).flatMap(c => c.list);
  g.spawns = spawns.length;
  assert.deepEqual(roster.map(a => a.id).sort(), [...ids].sort(), 'ten fresh survivors');
  const team = roster[0].team;
  assert.ok(team != null);
  for (const actor of roster) {
    assert.equal(actor.team, team);
    assert.equal(actor.hp, 100);
    assert.notEqual(actor.kind, 'infected');
    assert.equal(actor.weapon, 'rifle');
  }
  const start = g.advance(dt);
  const changes = of(start, 'convert');
  assert.equal(changes.length, 2, 'two initial infections at 12s');
  const mothers = changes.map(c => c.id);
  assert.notEqual(mothers[0], mothers[1]);
  const infected = changes[0].team;
  assert.ok(infected != null && infected !== team, 'distinct teams');
  for (const id of mothers) {
    assert.ok(ids.includes(id));
    checkInfected(start, id, infected, 800);
  }
  assert.equal(g.rules.rivalry, 'teams');
  assert.equal(g.rules.autoRespawn, false);
  return { mothers, humans: ids.filter(id => !mothers.includes(id)), infected };
}

// Resolve roles from the public commands. No dependency on a particular PRNG or state layout.
const seeds = Array.from({ length: 32 }, (_, i) => (42 + Math.imul(i, 0x9e3779b9)) >>> 0);
function opening(playerMother = false) {
  for (const seed of seeds) {
    const g = game(seed);
    const round = prepare(g);
    if (round.mothers.includes('player') === playerMother) return { g, ...round };
  }
  assert.fail(`no seeded opening with playerMother=${playerMother}`);
}

function turn(g, attacker, victim, team) {
  const list = g.send(hit(attacker, victim));
  assert.equal(of(list, 'convert').length, 1, 'one victim per hit');
  checkInfected(list, victim, team, 200);
  assert.equal(g.rules.rivalry, 'teams');
}

function sweep(g, round, attacker = round.mothers[0]) {
  for (const id of round.humans) turn(g, attacker, id, round.infected);
}

test('initial pair varies by seed and player can be a mother only once per match', () => {
  const pairs = new Set();
  let playerStarts = 0;
  for (const seed of seeds) {
    const g = game(seed);
    let count = 0;
    for (let i = 0; i < 3; i++) {
      const round = prepare(g);
      if (!i) pairs.add([...round.mothers].sort().join(','));
      if (round.mothers.includes('player')) count++;
      sweep(g, round);
      assert.deepEqual(outcomes(g.log), Array(i + 1).fill('infection.overrun'));
      assert.equal(of(g.log, 'finish').length, i === 2 ? 1 : 0);
    }
    assert.ok(count <= 1, `seed ${seed}: repeated player mother`);
    playerStarts += count;
  }
  assert.ok(playerStarts > 0, 'player never selected');
  assert.ok(pairs.size > 1, 'fixed starting pair');
});

test('only enemy melee converts; converted player can immediately infect another actor', () => {
  const { g, mothers: [a, b], humans, infected } = opening();
  const target = humans.find(id => id !== 'player');
  for (const event of [hit(a, b), hit(target, 'player'), hit(a, 'player', 'rifle')]) {
    assert.deepEqual(of(g.send(event), 'convert'), []);
  }
  turn(g, a, 'player', infected);
  assert.deepEqual(of(g.send(hit(a, 'player')), 'convert'), []);
  turn(g, 'player', target, infected);
  assert.deepEqual(of(g.send(hit('player', target)), 'convert'), []);
  assert.deepEqual(of(g.send(hit(target, 'player')), 'convert'), []);
  assert.deepEqual(outcomes(g.log), []);
  assert.deepEqual(of(g.log, 'finish'), []);
  dawn(g);
  const second = prepare(g);
  dawn(g);
  const third = prepare(g);
  dawn(g);
  const { ranks } = result(g);
  const mother = [...second.mothers, ...third.mothers].includes('player');
  assert.equal(ranks.find(r => r.id === 'player').score, mother ? 5 : 8,
    'one conversion after turning, then one or two survivals');
});

// The contract gate permits 150s including preparation or 150s of combat.
// Probe the two exact boundaries, then require the same duration in later rounds.
function dawn(g, elapsed = 0) {
  const before = g.log.length;
  g.advance(138 - elapsed - dt);
  assert.deepEqual(outcomes(g.log.slice(before)), [], 'early round end');
  let duration = 138;
  if (!outcomes(g.advance(dt)).length) {
    g.advance(12 - dt);
    assert.deepEqual(outcomes(g.log.slice(before)), [], 'unexpected round duration');
    g.advance(dt);
    duration = 150;
  }
  assert.deepEqual(outcomes(g.log.slice(before)), ['infection.dawn']);
  assert.deepEqual(of(g.log.slice(before), 'convert'), [], 'extra infection without a hit');
  g.duration ??= duration;
  assert.equal(duration, g.duration);
}

test('body shots respawn mother and ordinary infected far away at 5s; head and knife stay down', () => {
  const { g, mothers: [a, b], humans, infected } = opening();
  const [c, d] = humans.filter(id => id !== 'player');
  turn(g, a, c, infected);
  turn(g, b, d, infected);
  const from = g.log.length;
  g.send(down('player', a));
  g.send(down('player', b, 'rifle', true));
  g.send(down('player', c, 'pistol'));
  g.send(down('player', d, 'knife'));
  assert.deepEqual(of(g.send(hit(b, 'player')), 'convert'), [], 'downed attacker');
  g.advance(5 - dt);
  assert.deepEqual(of(g.log.slice(from), 'respawn'), [], 'early respawn');
  const revivals = of(g.advance(dt), 'respawn');
  assert.equal(revivals.length, 2);
  for (const [id, hp] of [[a, 800], [c, 200]]) {
    const revival = revivals.find(r => r.id === id);
    assert.equal(revival?.place, 'far');
    assert.equal(revival.hp, hp);
  }
  turn(g, c, 'player', infected);
  dawn(g, 5);
  assert.deepEqual(of(g.log.slice(from), 'respawn'), revivals, 'extra revival in this round');
  prepare(g); // Both permanently downed actors must be back in the next roster.
});

test('survivors win at once when no infected can return, but not while one waits to respawn', () => {
  const { g, mothers: [a, b] } = opening();
  g.send(down('player', a));
  assert.deepEqual(outcomes(g.send(down('player', b, 'knife'))), [], 'a still respawns');
  assert.ok(of(g.advance(5), 'respawn').some(c => c.id === a));
  assert.deepEqual(outcomes(g.log), []);
  assert.deepEqual(outcomes(g.send(down('player', a, 'rifle', true))), ['infection.dawn']);
  assert.deepEqual(of(g.log, 'finish'), []);
  prepare(g); // The next round starts from a full roster.
});

test('survivors alone receive reserve ammo at 30-second intervals', () => {
  const { g, mothers: [a], humans, infected } = opening();
  const target = humans.find(id => id !== 'player');
  turn(g, a, target, infected);
  const expected = humans.filter(id => id !== target).sort();
  const times = [];
  for (let t = dt; t <= 120; t += dt) {
    const refill = of(g.advance(dt), 'refill');
    if (!refill.length) continue;
    times.push(t);
    assert.deepEqual(refill.map(c => c.id).sort(), expected);
    for (const c of refill) assert.equal(c.what, 'reserve');
  }
  assert.deepEqual(times, times[0] === 18 ? [18, 48, 78, 108] : [30, 60, 90, 120]);
});

test('bullets slow infected by 25% for 0.3s without stacking or slowing survivors', () => {
  const { g, mothers: [a], humans, infected } = opening();
  const target = humans.find(id => id !== 'player');
  turn(g, a, target, infected);
  for (const event of [hit('player', a), hit('player', humans.at(-1), 'rifle')]) {
    assert.deepEqual(of(g.send(event), 'speed'), []);
  }
  for (const victim of [a, target]) {
    const bullet = hit('player', victim, 'rifle');
    const slow = forId(g.send(bullet), 'speed', victim).at(-1);
    assert.ok(Math.abs(slow?.scale - 0.825) < 1e-8, 'expected 25% off infected speed');
    if (slow.seconds != null) assert.equal(slow.seconds, 0.3);
    assert.deepEqual(forId(g.advance(0.25), 'speed', victim), []);
    const restore = forId(g.advance(dt), 'speed', victim);
    if (slow.seconds == null || restore.length) assert.equal(restore.at(-1)?.scale, 1.1);

    assert.equal(forId(g.send(bullet), 'speed', victim).at(-1)?.scale, slow.scale, 'slow can reapply');
    g.advance(0.125);
    const repeat = forId(g.send(bullet), 'speed', victim);
    for (const c of repeat) {
      assert.equal(c.scale, slow.scale, 'second bullet stacked slow');
      if (c.seconds != null) assert.equal(c.seconds, 0.3);
    }
    const after = forId(g.advance(0.5), 'speed', victim);
    for (const c of after) assert.equal(c.scale, 1.1);
    if (slow.seconds == null) assert.ok(after.length, 'stacked slow duration');
  }
});

function checkBonus(g, id, victim, expected) {
  const scale = forId(g.log, 'damageScale', id).at(-1)?.scale ?? 1;
  const shot = { attacker: id, victim, weapon: 'rifle', head: false, distance: 5, round: 1, left: 29 };
  assert.equal(scale * (infection.damage?.(g.state, shot) ?? 1), expected, `damage for ${id}`);
  if (id === 'player') assert.equal(g.rules.player?.infiniteReserve ?? false, expected === 1.3);
}

test('last player gains damage and infinite reserve immediately and loses both on conversion', () => {
  const { g, mothers: [a], humans, infected } = opening();
  checkBonus(g, 'player', a, 1);
  const others = humans.filter(id => id !== 'player');
  for (const id of others.slice(0, -1)) turn(g, a, id, infected);
  checkBonus(g, 'player', a, 1);
  turn(g, a, others.at(-1), infected);
  checkBonus(g, 'player', a, 1.3);
  assert.deepEqual(outcomes(g.log), []);
  turn(g, a, 'player', infected);
  checkBonus(g, 'player', a, 1);
  assert.deepEqual(outcomes(g.log), ['infection.overrun']);
  prepare(g);
  checkBonus(g, 'player', a, 1);
});

test('last bot gets damage instead of the infected player', () => {
  const { g, mothers: [a], humans, infected } = opening(true);
  const last = humans.at(-1);
  for (const id of humans) checkBonus(g, id, a, 2.5); // AI survivors alone would be wiped out within seconds.
  for (const id of humans.slice(0, -1)) turn(g, a, id, infected);
  checkBonus(g, last, a, 3.25);
  checkBonus(g, 'player', last, 1);
  dawn(g);
  assert.deepEqual(outcomes(g.log), ['infection.dawn']);
});

function result(g) {
  const finishes = of(g.log, 'finish');
  assert.equal(finishes.length, 1, 'one match result');
  const { winner, ranks } = finishes[0].result;
  assert.deepEqual(ranks.map(r => r.id).sort(), [...ids].sort());
  for (let i = 1; i < ranks.length; i++) assert.ok(ranks[i - 1].score >= ranks[i].score, 'descending scores');
  if (winner != null) assert.equal(ranks.find(r => r.id === winner)?.score, ranks[0].score);
  return { winner, ranks };
}

test('three rounds carry conversion, down and survival points into one ranking', () => {
  const round = opening(true);
  const { g } = round;
  assert.deepEqual(of(g.send(hit('player', round.humans[0], 'rifle')), 'convert'), []);
  sweep(g, round, 'player');
  const second = prepare(g);
  g.send(down('player', second.mothers[0], 'rifle', true));
  g.send(down('player', second.mothers[0], 'rifle', true)); // No second point for a downed victim.
  dawn(g);
  assert.deepEqual(of(g.log, 'finish'), []);
  prepare(g);
  dawn(g);
  assert.deepEqual(outcomes(g.log), ['infection.overrun', 'infection.dawn', 'infection.dawn']);
  const { winner, ranks } = result(g);
  assert.equal(winner, 'player');
  assert.equal(ranks[0].id, 'player');
  assert.equal(ranks[0].score, 23, 'eight conversions, one down, two survivals');
  for (const row of ranks.slice(1)) assert.ok([0, 3, 6].includes(row.score), 'no points for being converted');
});

test('every undefeated survivor shares first place, with no survival points for mothers', () => {
  const g = game(42, 'ridge');
  const mothers = [];
  for (let i = 0; i < 3; i++) {
    mothers.push(...prepare(g).mothers);
    dawn(g);
  }
  const { ranks } = result(g);
  const leaders = ids.filter(id => !mothers.includes(id));
  assert.deepEqual(ranks.filter(r => r.score === 9).map(r => r.id).sort(), leaders.sort());
  for (const row of ranks) {
    const starts = mothers.filter(id => id === row.id).length;
    assert.equal(row.score, [9, 6, 3, 0][starts], row.id);
  }
});

test('AI infected chase and strike slower than a player can react', () => {
  const { g } = opening();
  const { speed, cooldown } = g.rules.profiles?.infected ?? {};
  assert.equal(speed, 4.2); // The 1.1 speed command still applies on top.
  assert.equal(cooldown, 1.8);
});

test('last hit and expiry on the same frame resolve once in dispatch order', () => {
  const { g } = opening(true); // Player must be a survivor in both remaining rounds.
  dawn(g);
  for (const hitFirst of [false, true]) {
    const { mothers: [a], humans, infected } = prepare(g);
    for (const id of humans) if (id !== 'player') turn(g, a, id, infected);
    g.advance(g.duration - dt);
    checkBonus(g, 'player', a, 1.3);
    const from = g.log.length;
    if (hitFirst) turn(g, a, 'player', infected);
    g.advance(dt);
    if (!hitFirst) assert.deepEqual(of(g.send(hit(a, 'player')), 'convert'), [], 'late infection');
    checkBonus(g, 'player', a, 1);
    const frame = g.log.slice(from);
    assert.deepEqual(outcomes(frame), [hitFirst ? 'infection.overrun' : 'infection.dawn']);
    assert.equal(of(frame, 'finish').length, hitFirst ? 1 : 0);
  }
  assert.deepEqual(outcomes(g.log), ['infection.dawn', 'infection.dawn', 'infection.overrun']);
  const { ranks } = result(g);
  assert.equal(ranks.find(r => r.id === 'player').score, 3, 'only one survival bonus');
});
