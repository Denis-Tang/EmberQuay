import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLanWorld } from '../server/lan-world.mjs';
import { BUTTONS, JUMP, SUBSTEP, inputEdges, stepMovement } from '../src/lan-movement.js';
import { createLanPredictor } from '../src/lan-predict.js';
import { createSnapshotBuffer } from '../src/lan-interp.js';

const tickMs = 1000/30, frames = 10/SUBSTEP, inputDelay = 4, lostSeq = 24;
const idle = Object.fromEntries(BUTTONS.map(key => [key, false]));
const distance = ({dx, dy, dz}) => Math.hypot(dx, dy, dz);
function near(actual, expected, label) {
  assert.ok(Math.abs(actual-expected) < 1e-9, `${label ?? 'value'}: ${actual} vs ${expected}`);
}

function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525)+1013904223) >>> 0)/2**32;
}

function referenceServer(world, spawn) {
  const actor = {id: 'self', y: 0, ...spawn, vx: 0, vy: 0, vz: 0, pitch: 0, crouch: 0,
    grounded: true, sprint: false, aim: false, sniperUnscopeLatch: false, weapon: 'rifle', primary: 'rifle',
    loadout: {rifle: {ammo: 21, reserve: 60}, sniper: {ammo: 2, reserve: 10}, knife: {ammo: 0, reserve: 0}},
    reloadFor: 0, equipFor: 0, respawnFor: 0, hp: 100, alive: true, kills: 0, deaths: 0,
    kind: 'human', appearance: 0, connected: true};
  const queue = [];
  let prev, control, ack = -1, lastConsumed = -Infinity, edges = 0, overflows = 0, holds = 0;

  function enqueue(next) {
    queue.push({control: next, edges: inputEdges(prev, next)});
    prev = next;
    if (queue.length > 6) {
      const dropped = queue.shift();
      queue[0].edges |= dropped.edges;
      overflows++;
    }
  }

  function step(slice) {
    if (queue.length) {
      const entry = queue.shift();
      if (control?.weapon !== entry.control.weapon) edges &= JUMP;
      edges |= entry.edges;
      control = entry.control;
      ack = control.seq;
      lastConsumed = slice;
    } else if (slice-lastConsumed >= .3/SUBSTEP) control = undefined;
    else holds++;
    stepMovement(world, actor, SUBSTEP, control, edges);
    edges = 0;
  }

  function snapshot(tick) {
    const {loadout, sniperUnscopeLatch: latch, slashFor, slashHeavy, ...self} = actor;
    return {type: 'state', matchId: 'test', tick, time: 60-tick/30, over: false,
      players: [{...self, ...loadout[self.weapon], latch, ack}], events: []};
  }

  return {enqueue, step, snapshot, get depth() { return queue.length; },
    get overflows() { return overflows; }, get holds() { return holds; }};
}

function input(seq) {
  return {...idle, seq, forward: seq < 136 || seq >= 360, right: seq === lostSeq || (seq >= 136 && seq < 350),
    yaw: seq < 136 ? Math.sin(seq/42)*.65 : 0, pitch: Math.sin(seq/70)*.1,
    jump: seq >= 45 && seq < 100, crouch: seq >= 310 && seq < 360,
    sprint: seq >= 85, aim: seq >= 550, weapon: seq < 360 ? 'rifle' : 'sniper',
    reload: seq === 130 || seq === 420, heavy: false};
}

function simulate(world, spawn, {jitter = false, loss = false} = {}) {
  const server = referenceServer(world, spawn), predictor = createLanPredictor(world);
  predictor.reset(server.snapshot(0).players[0]);
  const sendRandom = random(108), receiveRandom = random(207), burstSizes = new Set();
  const inputs = [], arrivals = [], corrections = [];
  let next = 0, lastDelivery = 0, hitWall = false, jumped = false, crouched = false, sprinted = false;
  const reloaded = new Set();

  const end = frames+inputDelay;
  for (let slice = 0; slice < end+5; slice++) {
    if (slice < frames) {
      const control = input(slice);
      inputs.push(control);
      predictor.advance(control, slice);
    }
    if (slice >= inputDelay && slice < end) {
      const desired = !jitter ? 1 : slice === inputDelay ? 3 : Math.max(server.depth ? 0 : 1, Math.floor(sendRandom()*4));
      const count = Math.min(inputs.length-next, desired);
      burstSizes.add(count);
      for (let i = 0; i < count; i++, next++) {
        if (!loss || next !== lostSeq) server.enqueue(inputs[next]);
      }
    }
    if (slice < end) {
      server.step(slice);
      if (slice % 2 === 1) {
        const state = server.snapshot((slice+1)/2), [self] = state.players, seq = self.ack;
        jumped ||= self.y > 0 && !self.grounded;
        crouched ||= self.crouch === 1;
        sprinted ||= self.sprint;
        hitWall ||= seq >= 170 && seq < 310 && Math.abs(self.vx) < 1e-9;
        if (self.reloadFor > 0) reloaded.add(self.weapon);
        // Snapshots share an ordered connection, even when their delays vary.
        lastDelivery = Math.max(lastDelivery, slice+(jitter ? 1+Math.floor(receiveRandom()*5) : 3));
        arrivals.push({slice: lastDelivery, self});
      }
    }
    while (arrivals.length && arrivals[0].slice === slice) {
      const {self} = arrivals.shift();
      const correction = predictor.reconcile(self);
      corrections.push({seq: self.ack, error: distance(correction), snap: correction.snap});
    }
  }

  assert.equal(next, frames);
  assert.equal(corrections.at(-1).seq, frames-1);
  assert.equal(server.overflows, 0);
  assert.equal(server.holds, loss ? 1 : 0);
  if (jitter) assert.deepEqual([...burstSizes].sort(), [0, 1, 2, 3]);
  assert.ok(jumped && crouched && sprinted && hitWall, `fixture coverage: ${JSON.stringify({jumped, crouched, sprinted, hitWall})}`);
  assert.deepEqual([...reloaded], ['rifle', 'sniper']);
  assert.ok(corrections.every(c => !c.snap));
  return corrections;
}

for (const [id, spawnIndex] of [['cyber', 3], ['harbor', 2]]) {
  const world = await loadLanWorld(id), spawn = world.spawnPoints[spawnIndex];

  test(`${id}: predictions reconcile exactly with fixed latency and burst jitter`, () => {
    for (const jitter of [false, true]) {
      for (const {seq, error} of simulate(world, spawn, {jitter})) near(error, 0, `${jitter ? 'jitter' : 'fixed'} ack ${seq}`);
    }
  });

  test(`${id}: a dropped input corrects by less than half a meter and replay recovers`, () => {
    const corrections = simulate(world, spawn, {loss: true});
    const changed = corrections.filter(c => c.error >= 1e-9);
    assert.ok(changed.length > 0);
    assert.ok(changed.every(c => c.seq >= lostSeq-1 && c.seq <= lostSeq+3 && c.error < .5));
    assert.equal(corrections.at(-1).error, 0);
  });

  test(`${id}: local sampling, death, distant respawn and bounded history`, () => {
    const server = referenceServer(world, spawn), [self] = server.snapshot(0).players;
    const predictor = createLanPredictor(world);
    const control = {...input(0), crouch: true};
    predictor.reset(self);
    predictor.advance(control, 0);
    server.enqueue(control);
    server.step(0);
    const [stepped] = server.snapshot(1).players, mid = predictor.sample(.5);
    for (const key of ['x', 'y', 'z', 'crouch']) near(mid[key], (self[key]+stepped[key])/2, key);
    for (const key of ['vx', 'vy', 'vz']) near(mid[key], stepped[key], key);
    assert.equal(mid.grounded, stepped.grounded);
    near(distance(predictor.reconcile(stepped)), 0);
    assert.deepEqual(predictor.sample(.5), mid, 'ack preserves the partially rendered step');

    const dead = {...self, alive: false, hp: 0, deaths: 1};
    predictor.reconcile(dead);
    const stopped = predictor.sample(.5);
    predictor.advance(input(1), 1);
    assert.deepEqual(predictor.sample(.5), stopped);
    const respawn = {...self, ...world.spawnPoints.at(-1), deaths: 1};
    const correction = predictor.reconcile(respawn);
    assert.deepEqual(correction, {dx: respawn.x-self.x, dy: 0, dz: respawn.z-self.z, snap: true});
    assert.equal(predictor.sample(.5).x, respawn.x);
    predictor.advance(input(2), 2);
    assert.notDeepEqual(predictor.sample(.5), predictor.sample(0));

    predictor.reset(self);
    for (let seq = 0; seq <= 2/SUBSTEP; seq++) predictor.advance(input(seq), seq);
    assert.deepEqual(predictor.sample(.5), stopped);
    near(distance(predictor.reconcile(self)), 0);
  });
}

test('an empty server queue can correct prediction even when all inputs eventually arrive', async () => {
  const world = await loadLanWorld('cyber');
  const server = referenceServer(world, world.spawnPoints[3]), predictor = createLanPredictor(world);
  predictor.reset(server.snapshot(0).players[0]);
  const walk = input(0), stop = {...walk, seq: 1, forward: false};
  predictor.advance(walk, 0);
  server.enqueue(walk);
  server.step(0);
  predictor.advance(stop, 1);
  server.step(1);
  assert.ok(distance(predictor.reconcile(server.snapshot(1).players[0])) > 0);
  server.enqueue(stop);
  server.step(2);
  assert.equal(server.overflows, 0);
  assert.equal(server.holds, 1);
  near(distance(predictor.reconcile(server.snapshot(2).players[0])), 0);
});

test('a successful neutral frame releases predicted input edges while paused', async () => {
  const world = await loadLanWorld('cyber');
  const server = referenceServer(world, world.spawnPoints[3]), predictor = createLanPredictor(world);
  const [self] = server.snapshot(0).players;
  predictor.reset(self);
  const heldJump = {...idle, weapon: 'rifle', yaw: self.yaw, pitch: 0, jump: true};
  predictor.advance(heldJump, 1);
  for (let seq = 2; seq <= 60; seq++) predictor.advance(heldJump, seq);
  assert.ok(predictor.sample(1).grounded);
  predictor.release();
  assert.ok(predictor.sample(1).grounded);
  predictor.advance(heldJump, 61);
  assert.ok(predictor.sample(1).vy > 0);
});

const moving = (x, fields) => ({id: 'peer', x, y: 0, z: 0, vx: 5, vy: 0, vz: 0, yaw: 0,
  pitch: 0, crouch: 0, alive: true, deaths: 0, ...fields});
const state = (tick, players, matchId = 'a') => ({tick, matchId, players});

test('144 Hz playback stays smooth for five seconds of jittered 30 Hz snapshots', () => {
  const buffer = createSnapshotBuffer(), rng = random(81), points = [];
  let tick = 0, receivedAt = 100+24*rng()-12;
  for (let frame = 0; frame <= 5*144; frame++) {
    const now = 500+frame*1000/144;
    while (receivedAt <= now) {
      buffer.push(state(tick, [moving(5*tick*tickMs/1000)]), receivedAt);
      receivedAt = 100+(++tick)*tickMs+24*rng()-12;
    }
    points.push(buffer.sample(now).players[0].x);
  }
  const mean = (points.at(-1)-points[0])/(points.length-1);
  for (let i = 1; i < points.length; i++) {
    const step = points[i]-points[i-1];
    assert.ok(step > 0 && Math.abs(step-mean) < .15*mean, `frame ${i}: ${step} vs ${mean}`);
  }
});

test('clock slews when the least-delayed arrival expires', () => {
  const buffer = createSnapshotBuffer({tickMs: 40});
  let tick = 1, lastX;
  buffer.push(state(0, [moving(0)]), 0);
  for (let now = 100; now <= 2400; now += 10) {
    while (now >= tick*40+28) {
      buffer.push(state(tick, [moving(tick*.2)]), tick*40+28);
      tick++;
    }
    const [{x}] = buffer.sample(now).players;
    if (now === 1900 || now === 2400) near(x, (now-100-(now === 2400 ? 28 : 0))*.005);
    if (lastX !== undefined) assert.ok(Math.abs(x-lastX-.05) <= .005000001);
    lastX = x;
  }
});

test('interpolation uses the short yaw arc and newer roster without sweeping discontinuities', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayTicks: 0});
  buffer.push(state(0, [moving(0, {yaw: Math.PI-.1, hp: 100}), moving(1, {id: 'left'}),
    moving(1, {id: 'respawn', alive: false}), moving(1, {id: 'died'}), moving(1, {id: 'warp'})]), 0);
  buffer.push(state(1, [moving(2, {yaw: -Math.PI+.1, y: 1, z: 1, pitch: .4, crouch: .8, hp: 60}),
    moving(5, {id: 'joined'}), moving(2, {id: 'respawn', alive: true}),
    moving(2, {id: 'died', deaths: 1}), moving(30, {id: 'warp'})]), 40);
  const [peer, ...rest] = buffer.sample(20).players;
  near(peer.yaw, Math.PI);
  assert.deepEqual([peer.x, peer.y, peer.z, peer.pitch, peer.crouch, peer.hp], [1, .5, .5, .2, .4, 60]);
  assert.deepEqual(rest.map(p => [p.id, p.x]), [['joined', 5], ['respawn', 2], ['died', 2], ['warp', 30]]);
});

test('snapshot buffer discards stale ticks, caps extrapolation and resets for a new match', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayTicks: 0, capacity: 2});
  assert.deepEqual(buffer.sample(0), {players: [], clock: undefined});
  buffer.push(state(4, [moving(10)]), 160);
  buffer.push(state(5, [moving(11)]), 200);
  buffer.push(state(6, [moving(12, {vy: 2, vz: -3})]), 240);
  buffer.push(state(5, [moving(99)]), 250);
  buffer.push(state(6, [moving(99)]), 260);
  assert.equal(buffer.sample(160).players[0].x, 11);
  near(buffer.sample(260).players[0].x, 12.1);
  const [held] = buffer.sample(280).players;
  near(held.x, 12.2);
  near(held.y, .08);
  near(held.z, -.12);
  assert.deepEqual(buffer.sample(1000).players, [held]);
  buffer.push(state(0, [moving(-10)], 'b'), 1001);
  assert.equal(buffer.sample(1001).players[0].x, -10);
  near(buffer.sample(1021).players[0].x, -9.9);
});

test('view clock follows the delayed pose, including clamping and bounded extrapolation', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayTicks: 2});
  const push = (tick, clock) => buffer.push({...state(tick, [moving(tick*.2)]), clock}, 100+tick*40);
  push(0, 12);
  push(2, 12.08);
  near(buffer.sample(150).clock, 12);
  const middle = buffer.sample(220);
  near(middle.clock, 12.04);
  near(middle.players[0].x, .2);
  near(buffer.sample(280).clock, 12.1);
  near(buffer.sample(400).clock, 12.12);
  buffer.push(state(0, [moving(0)], 'b'), 500);
  assert.equal(buffer.sample(500).clock, undefined);
  buffer.push({...state(1, [moving(.2)], 'b'), clock: 1.04}, 540);
  assert.equal(buffer.sample(600).clock, undefined);
  near(buffer.sample(620).clock, 1.04);
});
