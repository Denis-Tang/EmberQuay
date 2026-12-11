import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from 'three';
import {createMatch} from '../server/match.mjs';
import {traceLanHitboxes} from '../src/lan-hitboxes.js';
import {BUTTONS, SUBSTEP} from '../src/lan-movement.js';
import {eyeHeight} from '../src/player-collision.js';
import {collisionWorld, random} from '../src/world-kit.js';

const bounds = {minX: -20, maxX: 20, minZ: -20, maxZ: 20};
const origin = {x: 0, z: 0, yaw: 0};
const exposed = {x: 0, z: -8, yaw: Math.PI};
const world = (spawnPoints, blocks = []) => ({bounds, blocks, spawnPoints, ...collisionWorld(blocks, bounds)});
const buttons = Object.fromEntries(BUTTONS.map(k => [k, false]));
const frame = (seq, fields) => ({seq, ...buttons, yaw: 0, pitch: 0, weapon: 'rifle', active: true, ...fields});
const player = (match, id) => match.snapshot().players.find(p => p.id === id);
const near = (a, b) => assert.ok(Math.abs(a-b) < 1e-8, `${a} ≉ ${b}`);

function reference(rand, random, horizontal, planar, intended, a, hit, contact) {
  // f18772b src/bots.js:197, 294–295, 364, 473, 489–497, 504–507, 549.
  const style = { combatSpeed: 3.05 + rand()*.75, range: 8.3 + rand()*5, accuracy: .91 + rand()*.15 };
  const initialThink = .06+random()*.28;
  let shotIn = .68+random()*.43;
  const first = shotIn;
  shotIn -= .55;
  shotIn = Math.max(shotIn, .28 + random()*.32);
  const reaction = shotIn;
  a.aim += ((intended ? 1 : 0) - a.aim) * (1-Math.exp(-a.dt*12));
  const targetHeight = (actor, head) => head ? (actor.model ? 1.61 : eyeHeight(actor.crouch)-.006) : 1.31 - (actor.crouch ?? 0)*.55;
  const TAU = Math.PI * 2;
  const accuracy = THREE.MathUtils.clamp((.79-horizontal*.014) * a.style.accuracy, .25, .83);
  const precise = random() < accuracy;
  const tight = random() < .09;
  const error = precise ? random() * (.090 + horizontal*.002) : .36 + random()*(.72+horizontal*.014);
  const scatter = random()*TAU;
  const lateral = Math.cos(scatter)*error/planar;
  const vertical = Math.sin(scatter)*error + (precise && tight && !a.aimHead ? targetHeight(intended,true)-targetHeight(intended,false) : 0);
  const damage = hit ? (contact.head ? 41 : 19) + Math.floor(random()*7) : 0;
  if (a.burst <= 0) a.burst = 2 + Math.floor(random()*3);
  a.burst--;
  a.shotIn = a.burst ? .16 + random()*.09 : .46 + random()*.63;
  const think = .16 + random()*.15;
  return {style, initialThink, first, reaction, aim: a.aim, lateral, vertical, damage, burst: a.burst, shotIn: a.shotIn, think};
}

test('G1a single-player bot formulas and random draw order are unchanged', async () => {
  const {botStyle, botInitialThink, botFirstShot, botReaction, botThink, advanceBotAim, botShotError, botDamage, advanceBotBurst} =
    await import('../src/bot-gunner.js');
  for (const [values, aimHead, hit, head, burst, horizontal] of [
    [[.1, .8, .76, .42, .02, .15, .3, .045, .9, .2], false, true, true, 0, 8],
    [[.1, .8, .98, .51, .02, .15, .3, .45, .9, .2], false, false, false, 1, 36],
    [[.1, .8, .02, .7, .94, .04, .3, .045, .9, .2], true, true, false, 3, 1.2],
  ]) {
    const outputs = [], drawCounts = [];
    for (const old of [true, false]) {
      let draws = 0;
      const draw = () => values[draws++ % values.length];
      const planar = horizontal+.13, intended = {crouch: .3}, a = {aim: .38, dt: SUBSTEP, aimHead, style: {accuracy: 1.04}, burst};
      if (old) outputs.push(reference(draw, draw, horizontal, planar, intended, a, hit, {head}));
      else {
        const style = botStyle(draw), initialThink = botInitialThink(draw), first = botFirstShot(draw);
        const reaction = Math.max(first-.55, botReaction(draw));
        const aim = advanceBotAim(a.aim, true, a.dt);
        const lift = aimHead ? 0 : (eyeHeight(intended.crouch)-.006)-(1.31-intended.crouch*.55);
        const error = botShotError(horizontal, a.style.accuracy, planar, lift, draw);
        const damage = hit ? botDamage(head, draw) : 0;
        advanceBotBurst(a, draw);
        outputs.push({style, initialThink, first, reaction, aim, ...error, damage, burst: a.burst, shotIn: a.shotIn, think: botThink(draw)});
      }
      drawCounts.push(draws);
    }
    assert.deepEqual(outputs[1], outputs[0]);
    assert.equal(drawCounts[1], drawCounts[0]);
  }
});

function botMatch(draw, blocks) {
  return createMatch(world([origin], blocks), {players: [{id: 'human'}], initialSpawns: [exposed], botCount: 1, random: draw});
}

function duel(seed) {
  const match = botMatch(random(seed));
  assert.equal(match.input('human', frame(0, {yaw: Math.PI})), true);
  const samples = [];
  let firstHit, kill;
  for (let i = 0; i < 15/SUBSTEP && kill === undefined; i++) {
    const before = player(match, 'human').hp;
    match.step(SUBSTEP);
    const {clock: at} = match.snapshot();
    const target = player(match, 'human');
    for (const e of match.drainEvents()) {
      if (e.type === 'shot' && e.shooter === 'bot:1') {
        const [x, y, z] = e.to.map((v, j) => v-e.from[j]);
        const tx = target.x-e.from[0], tz = target.z-e.from[2], planar = Math.hypot(tx, tz);
        const scale = planar**2/(tx*x+tz*z);
        const error = [(tz*x-tx*z)*scale/planar, e.from[1]+y*scale-(target.y+1.31)];
        samples.push({...e, at, error, hpLoss: before-target.hp, hpBefore: before});
        if (e.hit === target.id && !e.protected) firstHit ??= at;
      }
      if (e.type === 'kill' && e.killer === 'bot:1') kill = at;
    }
  }
  assert.ok(kill !== undefined && firstHit !== undefined, `seed ${seed} must finish the duel`);
  return {samples, ttk: kill-firstHit, bot: player(match, 'bot:1')};
}

const seeds = Array.from({length: 30}, (_, i) => i+1);
const median = samples => {
  const sorted = [...samples].sort((a, b) => a-b), mid = sorted.length/2;
  return (sorted[mid-1]+sorted[mid])/2;
};

test('G1b LAN bot shield, per-shot damage, independent spread and burst cadence', () => {
  const hitTypes = new Set();
  let complete = 0, protectedHits = 0;
  for (const seed of seeds) {
    const {samples, bot} = duel(seed);
    assert.equal(bot.weapon, 'rifle');
    assert.ok(samples[0].at >= .88, `seed ${seed} fired at ${samples[0].at}s during spawn shield`);
    let burst = [samples[0]];
    for (const [i, s] of samples.entries()) {
      if (s.protected) {
        assert.deepEqual([s.damage, s.hpLoss], [undefined, 0]);
        protectedHits++;
      } else if (s.hit) {
        const low = s.head ? 41 : 19;
        assert.ok(s.damage >= low && s.damage <= low+6, `${s.head ? 'head' : 'body'} damage ${s.damage}`);
        assert.equal(s.hpLoss, Math.min(s.hpBefore, s.damage));
        hitTypes.add(s.head);
      }
      if (!i) continue;
      const gap = s.at-samples[i-1].at;
      if (gap < .46-SUBSTEP) {
        assert.ok(gap >= .16-SUBSTEP && gap <= .25+SUBSTEP, `intra-burst gap ${gap}`);
        burst.push(s);
      } else {
        assert.ok(gap <= 1.09+SUBSTEP, `inter-burst gap ${gap}`);
        assert.ok(burst.length >= 2 && burst.length <= 4, `burst length ${burst.length}`);
        assert.ok(burst.slice(1).some(shot => shot.error.some((v, axis) => Math.abs(v-burst[0].error[axis]) > 1e-6)));
        burst = [s];
        complete++;
      }
    }
    assert.ok(burst.length <= 4);
    assert.deepEqual([bot.ammo, bot.reserve, bot.reloadFor], [30, 120, 0]);
  }
  assert.deepEqual(hitTypes, new Set([true, false]));
  assert.ok(complete >= seeds.length);
  assert.ok(protectedHits > 0, 'BOT shots exercise human spawn protection');

  const shielded = botMatch(() => 0);
  near(player(shielded, 'bot:1').shield, .88);
  assert.equal(shielded.input('human', frame(0, {yaw: Math.PI, fire: true})), true);
  shielded.step(SUBSTEP);
  const shot = shielded.drainEvents().find(e => e.type === 'shot');
  assert.deepEqual([shot.hit, shot.protected, player(shielded, 'bot:1').hp], ['bot:1', true, 100]);

  const cover = {minX: -20, maxX: 20, minZ: -7.3, maxZ: -7.2, bottom: 0, top: 1.48};
  const headOnly = botMatch(() => 0, [cover]);
  assert.equal(headOnly.input('human', frame(0, {yaw: Math.PI})), true);
  headOnly.step(1.3);
  const headShot = headOnly.drainEvents().find(e => e.type === 'shot' && e.shooter === 'bot:1');
  assert.deepEqual([headShot.hit, headShot.head], ['human', true]);
});

test('G1c LAN first-hit-to-kill median matches the fixed 8 m reference', async t => {
  const actual = median(seeds.map(seed => duel(seed).ttk));
  assert.ok(actual >= 1, `LAN median ${actual.toFixed(3)} s (minimum 1.0 s)`);
  const {botStyle, botShotError, botDamage, advanceBotBurst, SHOT_RANGE} = await import('../src/bot-gunner.js');
  const target = {id: 'human', ...exposed, y: 0, crouch: 0, alive: true, connected: true};
  const o = {x: 0, y: 1.42, z: 0}, chest = 1.31;
  const expected = median(seeds.map(seed => {
    const draw = random(seed), style = botStyle(draw), gun = {burst: 0};
    let hp = 100, time = 0, firstHit;
    for (let i = 0; i < 1000; i++) {
      const {lateral, vertical} = botShotError(8, style.accuracy, 8, eyeHeight()-.006-chest, draw);
      const x = -8*lateral, y = chest+vertical-o.y, z = -8, len = Math.hypot(x, y, z);
      const hit = traceLanHitboxes([target], 'bot:1', o, {x: x/len, y: y/len, z: z/len}, SHOT_RANGE);
      if (hit) {
        firstHit ??= time;
        hp -= botDamage(hit.head, draw);
        if (hp <= 0) return time-firstHit;
      }
      advanceBotBurst(gun, draw);
      time += gun.shotIn;
    }
    assert.fail(`reference seed ${seed} did not finish`);
  }));
  t.diagnostic(`30 seeds: LAN median ${actual.toFixed(3)} s, fixed 8 m reference ${expected.toFixed(3)} s`);
  assert.ok(Math.abs(actual-expected) <= .2*expected, `LAN ${actual.toFixed(3)} s vs reference ${expected.toFixed(3)} s`);
});

function humanMatch(spawns = [origin, exposed]) {
  const match = createMatch(world(spawns), {players: [{id: 'a'}, {id: 'b'}], initialSpawns: spawns, random: () => 0});
  const seq = {a: 0, b: 0};
  const send = (id, fields) => assert.equal(match.input(id, frame(seq[id]++, fields)), true);
  const shot = (id, fields) => {
    send(id, {fire: true, ...fields});
    match.step(SUBSTEP);
    send(id, {fire: false, ...fields});
    const events = match.drainEvents();
    return {shot: events.find(e => e.type === 'shot'), kills: events.filter(e => e.type === 'kill')};
  };
  return {match, send, shot};
}

test('G1d human first and repeat spawn shields stop shots and expire; firing cancels protection', () => {
  const {match, send, shot} = humanMatch();
  send('a'); send('b');
  match.step(SUBSTEP);
  const protectedHit = ({shot, kills}) => {
    assert.deepEqual([shot.hit, shot.protected, player(match, 'b').hp, kills.length], ['b', true, 100, 0]);
    assert.ok(shot.to[2] > -8, 'the protected hit stops at the target');
  };
  const first = shot('a');
  protectedHit(first);
  near(player(match, 'a').shield, 0);
  near(player(match, 'b').shield, 1.25-2*SUBSTEP);
  match.step(1.25-4*SUBSTEP);
  protectedHit(shot('a'));
  match.step(.12);
  assert.equal(shot('a').kills.length, 1);
  const down = player(match, 'b').respawnFor;
  match.step(down-SUBSTEP);
  assert.equal(player(match, 'b').alive, false);
  match.step(SUBSTEP);
  near(player(match, 'b').shield, 1.55);
  protectedHit(shot('a'));
  match.step(1.55-3*SUBSTEP);
  protectedHit(shot('a'));
  match.step(.12);
  assert.equal(shot('a').kills.length, 1);
});

test('G1d knife windup cancels the attacker shield and contact stops at a protected victim', () => {
  const {match, send} = humanMatch([origin, {...exposed, z: -1.45}]);
  const knife = {weapon: 'knife', pitch: -.16};
  send('a', knife); send('b');
  match.step(.45);
  assert.ok(player(match, 'a').shield > 0);
  send('a', {...knife, fire: true});
  match.step(SUBSTEP);
  near(player(match, 'a').shield, 0);
  assert.equal(match.drainEvents().some(e => e.type === 'shot'), false);
  match.step(.1);
  const events = match.drainEvents();
  const slash = events.find(e => e.type === 'shot');
  assert.deepEqual([slash.weapon, slash.hit, slash.protected, player(match, 'b').hp], ['knife', 'b', true, 100]);
  assert.equal(events.some(e => e.type === 'kill'), false);
});

test('G1e staged target is absent from direct and rewound hitboxes; activation and reconnect respect shield rules', () => {
  const {match, send, shot} = humanMatch();
  send('a');
  send('b', {active: undefined, forward: true});
  assert.equal(match.input('b', frame(100, {active: 1})), false);
  match.step(.2);
  const before = player(match, 'b');
  assert.deepEqual([before.x, before.z, before.connected, before.staged, before.shield], [0, -8, true, true, 0]);
  assert.equal(shot('a').shot.hit, null);
  const stagedAt = match.snapshot().clock;
  send('b');
  near(player(match, 'b').shield, 1.25);
  assert.equal(Boolean(player(match, 'b').staged), false);
  match.step(.1);
  assert.equal(shot('a', {view: stagedAt}).shot.hit, null);
  match.step(1.25);
  assert.equal(match.suspendPlayer('b'), true);
  assert.equal(match.resumePlayer('b'), true);
  assert.equal(player(match, 'b').staged, true);
  assert.equal(shot('a').shot.hit, null);
  assert.equal(match.input('b', frame(0)), true);
  const resumed = player(match, 'b');
  assert.deepEqual([resumed.x, resumed.z, resumed.shield, Boolean(resumed.staged)], [0, -8, 0, false]);
});

test('G1e a staged or late-joining human cannot attract or be attacked by the bot', () => {
  const match = createMatch(world([origin]), {players: [{id: 'human'}], initialSpawns: [exposed], botCount: 1, random: random(1)});
  match.step(3);
  assert.equal(match.drainEvents().some(e => e.type === 'shot'), false);
  assert.equal(player(match, 'human').hp, 100);
  assert.equal(match.addPlayer({id: 'late'}), true);
  assert.equal(player(match, 'late').staged, true);
  match.step(2);
  assert.equal(match.drainEvents().some(e => e.type === 'shot'), false);
});

test('G1f activation picks the covered one of two equidistant spawns', () => {
  const uncovered = {x: 8, z: 0, yaw: 0}, covered = {x: -8, z: 0, yaw: 0};
  const wall = {minX: -4.1, maxX: -4, minZ: -1, maxZ: 1, bottom: 0, top: 3};
  const match = createMatch(world([uncovered, covered], [wall]), {players: [{id: 'a'}, {id: 'b'}], initialSpawns: [origin], random: () => 0});
  assert.equal(match.input('a', frame(0)), true);
  assert.equal(match.input('b', frame(0)), true);
  assert.deepEqual([player(match, 'b').x, player(match, 'b').z], [covered.x, covered.z]);
});
