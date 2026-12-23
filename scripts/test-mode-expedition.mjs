import assert from 'node:assert/strict';
import { test } from 'node:test';
import expedition from '../src/modes/expedition.js';
import { PERK_IDS, STATION_IDS } from '../src/run/story.js';

const player = 'player';
const actors = Array.from({ length: 10 }, (_, i) => ({ id: i ? `bot-${i}` : player, name: `P${i}` }));
const neutral = ['extended-mag', 'quick-hands', 'quick-draw', 'spray-control', 'rapid-fire', 'light-step'];
const rifleOnly = ['rapid-fire', 'spray-control'];
const sniperOnly = ['steady-breath', 'one-line'];
const smallPool = [...PERK_IDS.slice(0, 5), ...PERK_IDS.slice(6, 12), 'thick-shield', 'fast-charge', 'last-breath'];
const tick = dt => ({ type: 'tick', dt });
const forPlayer = (list, type) => list.filter(c => c.type === type && c.id === player);
const near = (actual, expected, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${label} expected ${expected}, got ${actual}`);

// Only remember what a host can see. Drain a wave before advancing the clock.
// Kill summons first so phase three cannot silently inherit phase two's escort.
class Game {
  live = new Map();
  maps = [];
  picks = [];
  log = [];
  speed = 1;
  damageScale = 1;
  steps = 0;

  constructor({ seed = 42, primary = 'rifle', difficulty = 'standard', first = false,
    heat = 0, unlocked = PERK_IDS } = {}) {
    this.primary = primary;
    this.state = expedition.create({ seed, district: 'ridge', actors, primary, difficulty,
      run: { first, heat, unlocked: [...unlocked], saved: null } });
    this.send({ type: 'start' });
  }

  get rules() { return expedition.rules(this.state); }
  get mods() { return this.rules.player ?? {}; }
  get target() { return this.live.keys().next().value; }

  damage(fields = {}) {
    return expedition.damage(this.state, {
      attacker: player, victim: this.target, weapon: this.primary, head: false, distance: 12,
      round: 2, left: this.primary === 'sniper' ? 3 : 28, burst: 2, streak: 0, pierced: 0,
      brokenFor: null, relay: null, braced: false, ...fields,
    });
  }

  send(event) {
    assert.ok(++this.steps < 2000, 'stalled expedition');
    const { state, commands } = expedition.reduce(this.state, event);
    this.state = state;
    for (const c of commands) {
      this.log.push(c);
      if (c.type === 'spawn') {
        for (const enemy of c.list) {
          if (enemy.id === player) continue;
          assert.ok(!this.live.has(enemy.id), 'respawned a living enemy');
          this.live.set(enemy.id, enemy);
          assert.ok(this.live.size <= 6, 'more than six enemies alive');
        }
      }
      if (c.type === 'speed' && c.id === player) {
        assert.ok(c.scale > 0 && c.scale <= 1.12, 'movement cap');
        this.speed = c.scale;
      }
      if (c.type === 'damageScale' && c.id === player) {
        assert.ok(c.scale > 0 && c.scale <= 3, 'damage scale cap');
        this.damageScale = c.scale;
      }
      if (c.type === 'offer' || c.type === 'loadMap' || c.type === 'finish') {
        assert.ok(!this.pending, 'overlapping decisions');
        this.pending = c;
      }
    }
    return commands;
  }

  wait() {
    while (!this.pending && !this.live.size) this.send(tick(0.5));
  }

  enter() {
    this.wait();
    assert.equal(this.pending?.type, 'loadMap');
    this.maps.push(this.pending.district);
    this.pending = null;
    this.log = [];
    this.send({ type: 'mapReady' });
    this.wait();
    assert.ok(this.live.size, 'empty station');
  }

  kill(fields = {}) {
    this.wait();
    const victim = [...this.live.values()].find(e => e.kind !== 'boss')?.id ?? this.target;
    assert.ok(this.live.delete(victim), 'no live target');
    return this.send({ type: 'down', victim, killer: player, weapon: this.primary, head: false, ...fields });
  }

  die() {
    return this.send({ type: 'down', victim: player, killer: this.target, weapon: 'rifle', head: false });
  }

  clear() {
    while (!this.pending) {
      this.wait();
      if (this.live.size) this.kill();
    }
    assert.equal(this.live.size, 0, 'advanced with live enemies');
  }

  choose(id) {
    const { slot, ids } = this.pending;
    assert.ok(ids.includes(id));
    if (slot === 'perk') this.picks.push(id);
    this.pending = null;
    this.send({ type: 'choose', slot, id });
    this.wait();
  }

  next() {
    this.clear();
    while (this.pending.type === 'offer') this.choose(this.pending.ids[0]);
    this.enter();
  }
}

// Reach a build by choosing offered cards only. Never inject levels into a save.
function build(cards, primary = 'rifle') {
  const unlocked = [...new Set([...cards, ...neutral])];
  for (let seed = 1; seed <= 256; seed++) {
    const g = new Game({ seed, primary, unlocked });
    const wanted = [...cards];
    g.enter();
    while (wanted.length) {
      g.clear();
      if (g.pending.slot !== 'perk') break;
      const index = wanted.findIndex(id => g.pending.ids.includes(id));
      if (index < 0) break;
      g.choose(wanted.splice(index, 1)[0]);
      // Do not let the elite's extra pick silently change the requested build.
      if (!wanted.length && g.pending.slot === 'perk' && !g.pending.ids.some(id => neutral.includes(id))) break;
      while (g.pending.type === 'offer' && (!wanted.length || g.pending.slot === 'route')) {
        g.choose(g.pending.ids.find(id => neutral.includes(id)) ?? g.pending.ids[0]);
      }
      if (g.pending.type === 'loadMap') g.enter();
    }
    if (!wanted.length && g.live.size) return g;
  }
  assert.fail(`unreachable build: ${cards.join(', ')}`);
}

function perk(id, check) {
  const primary = sniperOnly.includes(id) ? 'sniper' : 'rifle';
  for (const level of [1, 2]) test(`${id} ${'I'.repeat(level)}`, () => {
    const g = build(Array(level).fill(id), primary);
    check(g, level - 1);
  });
}

for (const [id, key, base, first, second] of [
  ['extended-mag', 'magazine', 1, 1.25, 1.5],
  ['quick-hands', 'reload', 1, 0.85, 0.72],
  ['spray-control', 'spread', 1, 0.75, 0.55],
  ['rapid-fire', 'fireRate', 1, 1.08, 1.15],
  ['thick-shield', 'shieldMax', 0, 20, 40],
  ['fast-charge', 'shieldDelay', 0, -1, -2],
  ['quick-draw', 'drawTime', 1, 0.75, 0.6],
]) perk(id, (g, tier) => {
  near(g.mods[key], [first, second][tier], key);
  const fresh = new Game();
  fresh.enter();
  near(fresh.mods[key] ?? base, base, 'unowned');
  near(g.damage({ burst: 10 }), 1);
  near(g.damage({ burst: 11 }), 1);
});

perk('light-step', (g, tier) => {
  near(g.speed, [1.05, 1.09][tier]);
  const fresh = new Game();
  fresh.enter();
  near(fresh.speed, 1);
});

perk('weakpoint', (g, tier) => {
  near(g.damage({ head: true }), [1.2, 1.35][tier]);
  near(g.damage(), 1);
});
perk('first-round', (g, tier) => {
  near(g.damage({ round: 1, left: 29 }), [1.6, 2][tier]);
  near(g.damage(), 1);
});
perk('last-rounds', (g, tier) => {
  near(g.damage({ left: 4, round: 26 }), [1.4, 1.7][tier]);
  near(g.damage({ left: 0, round: 30 }), [1.4, 1.7][tier]);
  near(g.damage({ left: 5, round: 25 }), 1);
});
perk('steady-breath', (g, tier) => {
  near(g.damage({ streak: 1 }), [1.15, 1.25][tier]);
  for (const streak of [3, 4]) near(g.damage({ streak }), [1.45, 1.75][tier]);
  near(g.damage({ streak: 0 }), 1);
  near(g.damage({ weapon: 'pistol', streak: 2 }), 1);
});
perk('pierce', (g, tier) => {
  assert.equal(g.mods.pierce, [1, 2][tier]);
  near(g.damage(), 1);
  near(g.damage({ pierced: 1 }), 0.7);
  if (tier) near(g.damage({ pierced: 2 }), 0.49);
});
perk('shield-break', (g, tier) => {
  for (const brokenFor of [0, 2.99]) near(g.damage({ brokenFor }), [1.25, 1.4][tier]);
  for (const brokenFor of [null, 3.01]) near(g.damage({ brokenFor }), 1);
});
perk('close-quarters', (g, tier) => {
  near(g.damage({ distance: 4.99 }), [1.15, 1.25][tier]);
  near(g.damage({ distance: 5.01 }), 1);
});
perk('sidearm-relay', (g, tier) => {
  const shot = relay => g.damage({ weapon: 'pistol', relay });
  near(shot(null), 1);
  near(shot(1), 1.5);
  near(shot([4, 8][tier]), 1.5);
  near(shot([5, 9][tier]), 1);
  near(g.damage({ relay: 1 }), 1);
});
perk('hold-ground', (g, tier) => {
  const incoming = { attacker: g.target, victim: player };
  near(g.damage({ ...incoming, braced: true }), [0.9, 0.82][tier]);
  near(g.damage(incoming), 1);
  near(g.damage({ braced: true }), 1);
});

perk('shell-return', (g, tier) => {
  assert.equal(forPlayer(g.kill(), 'refill').filter(c => c.rounds != null).length, 0);
  const refunds = forPlayer(g.kill({ head: true }), 'refill').filter(c => c.rounds != null);
  assert.deepEqual(refunds.map(c => c.rounds), [[4, 7][tier]]);
});
perk('blade-guard', (g, tier) => {
  const shield = weapon => forPlayer(g.kill({ weapon }), 'heal').map(c => c.shield).filter(Boolean);
  assert.deepEqual(shield('rifle'), []);
  assert.deepEqual(shield('knife'), [[20, 35][tier]]);
});
perk('first-aid', (g, tier) => {
  for (let n = 1; n <= 6; n++) {
    const hp = forPlayer(g.kill(), 'heal').map(c => c.hp).filter(Boolean);
    assert.deepEqual(hp, n === 5 ? [[10, 18][tier]] : [], `kill ${n}`);
  }
});

// The four core cards specify one trigger and duration, with no increase at II.
perk('no-ceasefire', g => {
  g.send(tick(2.01)); // Allow a kill just before upgrading to expire.
  assert.ok(!g.mods.freeAmmo);
  g.kill();
  g.send(tick(1.99));
  assert.equal(g.mods.freeAmmo, true);
  g.send(tick(0.02));
  assert.ok(!g.mods.freeAmmo);
});
perk('shadow-step', g => {
  g.kill();
  near(g.mods.detectRange ?? 1, 1);
  g.kill({ weapon: 'knife' });
  g.send(tick(2.99));
  near(g.mods.detectRange, 0.5);
  g.send(tick(0.02));
  near(g.mods.detectRange ?? 1, 1);
});
perk('one-line', g => {
  g.kill({ head: true });
  assert.ok(g.live.size, 'need a second target for the follow-up shot');
  g.send(tick(1.49));
  assert.equal(g.mods.noCooldown, true);
  g.send({ type: 'hit', victim: g.target, attacker: player, weapon: 'sniper' });
  assert.ok(!g.mods.noCooldown);
  g.kill({ head: true });
  assert.equal(g.mods.noCooldown, true);
  g.send(tick(1.51));
  assert.ok(!g.mods.noCooldown);
  g.kill();
  assert.ok(!g.mods.noCooldown);
  g.kill({ weapon: 'pistol', head: true });
  assert.ok(!g.mods.noCooldown);
});
const revives = list => forPlayer(list, 'respawn').map(c => [c.hp, c.place]);
perk('last-breath', g => {
  for (const station of [1, 2]) {
    if (station === 2) g.next();
    const rescue = g.die();
    assert.deepEqual(revives(rescue), [[1, 'here']]);
    assert.deepEqual(forPlayer(rescue, 'heal').map(c => c.shield), [50]);
    assert.deepEqual(revives(g.die()), station === 1 ? [[40, 'here']] : []);
  }
  assert.equal(g.pending?.type, 'finish');
});

test('additive bonuses, two strongest conditions and the final 3x ceiling', () => {
  const add = build(['weakpoint', 'steady-breath', 'first-round'], 'sniper');
  near(add.damage({ head: true, streak: 2, round: 1, left: 4 }), 2.4);
  const three = build(['weakpoint', 'first-round', 'shield-break', 'close-quarters']);
  const shot = { head: true, round: 1, distance: 2, brokenFor: 1 };
  near(three.damage(shot), 2.4);
  near(three.damage({ ...shot, brokenFor: null }), 2.208);
  // A five-round sniper magazine can trigger both first-round and last-rounds.
  const sniper = build(['first-round', 'last-rounds', 'close-quarters', 'shield-break'], 'sniper');
  near(sniper.damage({ round: 1, left: 4, distance: 1, brokenFor: 0 }), 2.24);
  near(sniper.damage({ round: 2, left: 3, distance: 1, brokenFor: 0 }), 1.75);
  const capped = build(['weakpoint', 'weakpoint', 'first-round', 'first-round', 'shield-break']);
  near(capped.damage(shot), 3);
  near(capped.damage({ ...shot, brokenFor: null }), 2.7);
});

const enemies = g => g.log.filter(c => c.type === 'spawn').flatMap(c => c.list).filter(e => e.id !== player);
const notices = (g, prefix) => g.log.filter(c => c.type === 'notice' && c.key.startsWith(prefix)).map(c => c.key);

test('10,000 seeded expeditions finish all six districts with six usable drafts', () => {
  const starts = new Set(), seen = new Set();
  for (let seed = 1; seed <= 10000; seed++) {
    try {
      const primary = seed % 2 ? 'rifle' : 'sniper';
      const first = seed % 5 === 0;
      const unlocked = seed % 3 ? PERK_IDS : smallPool;
      const g = new Game({ seed, primary, first, unlocked });
      const forbidden = primary === 'rifle' ? sniperOnly : rifleOnly;
      let destination;
      for (let station = 1; station <= 6; station++) {
        g.enter();
        const map = g.maps.at(-1);
        assert.ok(STATION_IDS.includes(map) && g.maps.indexOf(map) === station - 1, 'invalid or repeated map');
        if (destination) assert.equal(map, destination, 'ignored route');
        if (station === 1) {
          if (first) assert.equal(map, 'harbor');
          else starts.add(map);
        }
        const rules = g.rules;
        assert.equal(rules.maxShooters, 2);
        assert.ok((rules.player?.fireRate ?? 1) <= 1.35, 'fire rate cap');
        const scale = g.damage({ round: 1, head: true, streak: 3, distance: 1, brokenFor: 0 });
        assert.ok(scale > 0 && scale <= 3 && scale * g.damageScale <= 3, 'damage cap');
        g.clear();
        const kinds = enemies(g).map(e => e.kind);
        assert.equal(kinds.includes('elite'), station === 3);
        assert.equal(kinds.includes('boss'), station === 6);
        if (station === 6) break;
        for (let draft = 0; draft < (station === 3 ? 2 : 1); draft++) {
          const { slot, ids } = g.pending;
          assert.equal(slot, 'perk');
          assert.equal(ids.length, 3);
          assert.equal(new Set(ids).size, 3);
          for (const id of ids) {
            assert.ok(unlocked.includes(id) && !forbidden.includes(id), `unusable ${id}`);
            assert.ok(g.picks.filter(p => p === id).length < 2, `maxed ${id}`);
            seen.add(id);
          }
          g.choose(ids[(seed + station + draft) % 3]);
        }
        destination = null;
        if (station < 5) {
          const { slot, ids } = g.pending;
          assert.equal(slot, 'route');
          assert.equal(ids.length, 2);
          assert.notEqual(ids[0], ids[1]);
          for (const id of ids) assert.ok(STATION_IDS.includes(id) && !g.maps.includes(id));
          destination = ids[(seed + station) % 2];
          g.choose(destination);
        }
        assert.equal(g.pending.type, 'loadMap');
      }
      assert.equal(g.pending.type, 'finish');
      assert.equal(g.pending.result.winner, player);
    } catch (error) {
      error.message = `seed ${seed}: ${error.message}`;
      throw error;
    }
  }
  assert.ok(starts.size > 1, 'repeat runs always start on the same map');
  assert.deepEqual(seen, new Set(PERK_IDS));
});

test('wave schedule, reinforcements and ammunition', () => {
  const g = new Game({ unlocked: neutral });
  for (const [waves, debut] of [[2, 'soldier'], [3, 'melee'], [2, 'elite'], [3, 'sniper'], [3, 'heavy']]) {
    g.enter();
    assert.ok(forPlayer(g.log, 'refill').some(c => c.what === 'all' && c.rounds == null));
    for (let wave = 1; wave < waves; wave++) {
      while (g.live.size) g.kill();
      g.send(tick(3.99));
      assert.equal(g.live.size, 0, 'next wave too early');
      g.send(tick(0.02));
      assert.ok(g.live.size, 'missing next wave');
    }
    while (g.live.size) g.kill();
    g.send(tick(4.01));
    assert.equal(g.live.size, 0, 'extra wave');
    assert.equal(g.pending?.slot, 'perk');
    assert.equal(forPlayer(g.log, 'refill').filter(c => c.what === 'mag').length, waves - 1);
    const kinds = enemies(g).map(e => e.kind);
    assert.ok(kinds.includes(debut), `missing ${debut}`);
    if (g.maps.length === 1) assert.deepEqual([...new Set(kinds)], ['soldier']);
    if (g.maps.length < 4) assert.ok(!kinds.includes('sniper'));
    if (g.maps.length < 5) assert.ok(!kinds.includes('heavy'));
    while (g.pending.type === 'offer') g.choose(g.pending.ids[0]);
  }
});

const CORE = ['one-line', 'no-ceasefire', 'last-breath', 'shadow-step'];
const reach = (g, reward) => {
  g.clear();
  while (g.pending.slot === 'perk') g.choose(g.pending.ids[0]);
  if (g.pending.slot !== 'route') return null;
  const { ids, rewards } = g.pending;
  assert.deepEqual(Object.keys(rewards).sort(), [...ids].sort(), 'every destination names its reward');
  assert.deepEqual(Object.values(rewards).sort(), ['core', 'marks'], 'one of each reward');
  g.choose(ids.find(id => rewards[id] === reward));
  return reward;
};

test('a core route guarantees a core card and a marks route pays 15 at settlement', () => {
  let guaranteed = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const primary = seed % 2 ? 'rifle' : 'sniper';
    const g = new Game({ seed, primary });
    g.enter();
    let marks = 125; // Six stations, one elite and the win.
    for (let station = 1; station < 6; station++) {
      const reward = reach(g, (seed >> station) % 2 ? 'core' : 'marks');
      if (reward === 'marks') marks += 15;
      g.enter();
      if (reward !== 'core') continue;
      g.clear();
      const usable = CORE.filter(id => (primary === 'sniper' || id !== 'one-line') &&
        g.picks.filter(p => p === id).length < 2);
      if (!usable.length) continue;
      guaranteed++;
      assert.ok(g.pending.ids.some(id => CORE.includes(id)), `seed ${seed} station ${station + 1}: no core card`);
    }
    g.clear();
    assert.equal(g.pending.type, 'finish');
    assert.equal(g.pending.result.marks, marks, `seed ${seed} marks`);
  }
  assert.ok(guaranteed > 100, 'core routes were hardly exercised');
});

for (const [i, marks] of [0, 10, 20, 45, 55, 65].entries()) {
  test(`defeat at station ${i + 1} still pays the ${marks} marks already earned`, () => {
    const g = new Game({ difficulty: 'hard', unlocked: neutral });
    g.enter();
    for (let n = 0; n < i; n++) { reach(g, 'core'); g.enter(); }
    g.die();
    assert.equal(g.pending?.type, 'finish');
    assert.equal(g.pending.result.marks, marks);
  });
}

test('a pending choice pauses the run even after a long wait', () => {
  const g = new Game();
  g.enter();
  g.clear();
  for (const slot of ['perk', 'route']) {
    assert.equal(g.pending.slot, slot);
    const id = g.pending.ids[1];
    assert.deepEqual(g.send(tick(300)), []);
    g.choose(id);
    if (slot === 'route') assert.equal(g.pending.district, id);
  }
  g.enter();
  assert.equal(g.maps.length, 2);
});

test('boss has three distinct lives, two ammo drops and one escort', () => {
  const g = new Game({ unlocked: neutral });
  g.enter();
  for (let n = 1; n < 6; n++) g.next();
  for (let phase = 1; phase <= 3; phase++) {
    const boss = [...g.live.values()].find(e => e.kind === 'boss');
    assert.equal(boss?.hp, 2600);
    assert.equal(notices(g, 'boss.').at(-1), `boss.${phase}`);
    assert.equal(g.live.size, phase === 2 ? 4 : 1);
    assert.equal(forPlayer(g.log, 'refill').length, phase);
    near(g.damage({ victim: boss.id, head: true }) * 112, 55.5, 'boss rifle headshot');
    near(g.damage({ victim: boss.id }), 1);
    while (g.live.size > 1) g.kill();
    g.kill();
    g.wait();
  }
  assert.deepEqual(notices(g, 'boss.'), ['boss.1', 'boss.2', 'boss.3']);
  assert.deepEqual(enemies(g).filter(e => e.kind !== 'boss').map(e => e.kind), ['soldier', 'soldier', 'soldier']);
  assert.equal(forPlayer(g.log, 'refill').length, 3);
  assert.equal(g.pending?.type, 'finish');
  assert.equal(g.pending.result.winner, player);
});

for (const [difficulty, hp, damage, shooters] of [
  ['easy', 68, 6.3, 2], ['standard', 80, 9, 2], ['hard', 92, 11.25, 3],
]) test(`${difficulty}: enemy stats, fire limit and run-wide revival budget`, () => {
  const g = new Game({ difficulty, unlocked: neutral });
  g.enter();
  assert.equal(g.rules.rivalry, 'teams');
  assert.equal(g.rules.autoRespawn, false);
  assert.equal(g.rules.maxShooters, shooters);
  near(g.live.get(g.target).hp, hp);
  near(g.rules.profiles.soldier.damage, damage);
  if (difficulty !== 'hard') {
    const revived = revives(g.die());
    assert.equal(revived.length, 1);
    assert.equal(revived[0][1], 'here');
    if (difficulty === 'standard') assert.equal(revived[0][0], 40);
    assert.ok(!g.pending);
    g.next();
  }
  assert.deepEqual(revives(g.die()), []);
  assert.equal(g.pending?.type, 'finish');
  assert.notEqual(g.pending.result.winner, player);
});

// Compare independent snapshots so replacing an earlier restriction also fails.
// heat, reaction time scale, shield wait delta, shooters, HP, heal, sniper, elites, damage
for (const [heat, reaction, delay, shooters, hp, heal, sniper, elites, damage] of [
  [0, 1,   0, 2, 80, 40, false, 1, 9],
  [1, 0.9, 0, 2, 80, 40, false, 1, 9],
  [2, 0.9, 2, 2, 80, 40, false, 1, 9],
  [3, 0.9, 2, 3, 80, 40, false, 1, 9],
  [4, 0.9, 2, 3, 92, 40, false, 1, 9],
  [5, 0.9, 2, 3, 92, 20, false, 1, 9],
  [6, 0.9, 2, 3, 92, 20, true,  1, 9],
  [7, 0.9, 2, 3, 92, 20, true,  2, 9],
  [8, 0.9, 2, 3, 92, 20, true,  2, 10.35],
]) test(`heat ${heat} retains every earlier restriction`, () => {
  const g = new Game({ heat, unlocked: neutral });
  g.enter();
  for (let station = 1; station <= 3; station++) {
    const rules = g.rules;
    near(rules.reactionTime ?? 1, reaction);
    near(g.mods.shieldDelay ?? 0, delay);
    assert.equal(rules.maxShooters, shooters);
    near(rules.profiles.soldier.damage, damage);
    g.clear();
    const list = enemies(g);
    if (station === 1) assert.ok(list.some(e => e.kind === 'soldier'));
    for (const e of list) if (e.kind === 'soldier') near(e.hp, hp);
    assert.equal(list.filter(e => e.kind === 'elite').length, station === 3 ? elites : 0);
    if (station <= 2) {
      assert.equal(list.some(e => e.kind === 'sniper'), station === 2 && sniper);
      assert.equal(list.some(e => e.kind === 'melee'), station === 2);
    }
    assert.deepEqual(forPlayer(g.log, 'heal').map(c => c.hp).filter(Boolean), [heal]);
    if (station < 3) g.next();
  }
});

for (const [i, group] of ['early', 'early', 'early', 'middle', 'middle', 'late'].entries()) {
  test(`station ${i + 1} defeat selects down.${group}`, () => {
    const g = new Game({ difficulty: 'hard', unlocked: neutral });
    g.enter();
    for (let n = 0; n < i; n++) g.next();
    assert.deepEqual(notices(g, 'down.'), []);
    g.die();
    assert.deepEqual(notices(g, 'down.'), [`down.${group}`]);
    assert.equal(g.pending?.type, 'finish');
    assert.notEqual(g.pending.result.winner, player);
  });
}
