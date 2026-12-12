import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { Vector3 } from 'three';
import { loadLanWorld } from '../server/lan-world.mjs';
import { BUTTONS, JUMP, SUBSTEP, inputEdges, stepMovement } from '../src/lan-movement.js';
import { createLanPredictor, lanInputDue } from '../src/lan-predict.js';
import { createSnapshotBuffer } from '../src/lan-interp.js';
import { createLanShotTimeline } from '../src/lan-shot-timeline.js';
import { createLanShotPresentation } from '../src/weapon-presentation.js';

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

// Run the game loop's LAN functions with a reference server and no renderer.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const lanLoop = new Script('"use strict";\n'+['inputsOff', 'cameraLook', 'decayRecoil', 'sendLanInput', 'syncLanWeapon', 'applyLanState', 'lanSimulation']
  .map(name => main.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'))[0]).join('\n'));

function lanGame(server, predictor) {
  const noop = () => {}, player = {}, keys = new Set(), domElement = {};
  let seq = 0;
  const session = {id: 'self', room: {matchId: 'test'}, latest: server.snapshot(0), connected: true,
    sampleRemote: () => ({players: []}), sendInput(control) { server.enqueue({...control, seq: ++seq}); return seq; }};
  const game = {session, predictor, player, keys, renderer: {domElement}, document: {pointerLockElement: domElement},
    lanShotTimeline: createLanShotTimeline(session.id, {own: assert.fail, hurt: assert.fail}),
    lanShots: createLanShotPresentation({predicted: assert.fail, fallback: assert.fail, hit: assert.fail, wall: assert.fail}),
    performance, SUBSTEP, lanInputDue, TAU: 2*Math.PI, maxAng: 1.5, clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
    damp: (a, b, rate, dt) => b+(a-b)*Math.exp(-rate*dt), held: key => keys.has(key), aimIntent: () => false, canAim: () => false,
    lanNames: new Map(), lanCorrection: new Vector3(), lanStepTime: 0, lanWeapon: 'rifle', weapon: 'rifle', mode: 'playing',
    ui: {setCrosshair: noop, settings: {sensitivity: 1}}, audio: {step: noop}, equipment: {reset: noop, update: noop},
    remote: {update: noop}, fx: {update: noop}, poseCamera: noop, lanEvents: noop, tickHud: noop, config: {tick: 2},
    seq: 1, confirmedUntil: 0, lanFrame: null, lanSelf: null, lanPeers: [], lanRenderedPeers: [], lanView: undefined, lanSampleMode: undefined, lanPoseStep: 0,
    primary: 'rifle', grounded: true, duration: 60, moveX: 0, moveZ: 0, aim: false, sprint: false, avatarClock: 0,
    killStreak: 0, ammo: 0, reserve: 0, reloadFor: 0, equipFor: 0, respawnFor: 0, hudClock: 0, elapsed: 0,
    xKick: 0, yKick: 0, aimWobble: 0, burst: 0, lanPendingShots: [],
    aiming: 0, eyeMotion: 0, stepDist: 0, sniperChargeUntil: 0, sniperAim: false, lanEquipFromScope: false,
    trigger: false, fireTap: false, aimMouse: false, heavyTap: false, jumpTap: false, emptyHeld: false, lanReload: false,
    mouseX: 0, mouseY: 0, lanProbe: null};
  lanLoop.runInNewContext(game);
  return game;
}

test('LAN render frames accumulate input at 60 Hz and cap a stalled frame at six substeps', async () => {
  const world = await loadLanWorld('cyber');
  const server = referenceServer(world, world.spawnPoints[3]), predictor = createLanPredictor(world);
  let alpha;
  const game = lanGame(server, {...predictor, sample(fraction) {
    alpha = fraction;
    return predictor.sample(fraction);
  }});
  game.lanSimulation(SUBSTEP, .75*SUBSTEP);
  assert.equal(server.depth, 0);
  near(alpha, .75);
  game.lanSimulation(SUBSTEP, .5*SUBSTEP);
  assert.equal(server.depth, 1);
  near(alpha, .25);
  server.step(0);
  game.lanSimulation(SUBSTEP, 10*SUBSTEP);
  assert.equal(server.depth, 6);
  assert.equal(server.overflows, 0);
  near(alpha, 0);
});

test('a sent neutral pause frame predicts and reconciles within 1 mm when movement resumes two slices later', async () => {
  const world = await loadLanWorld('cyber');
  const server = referenceServer(world, world.spawnPoints[3]), predictor = createLanPredictor(world);
  const corrections = [];
  const game = lanGame(server, {...predictor, reconcile(self) {
    const correction = predictor.reconcile(self);
    corrections.push(distance(correction));
    return correction;
  }});
  game.applyLanState(game.session.latest);
  game.keys.add('forward');
  // Start with a two-frame lead so the paused slice can drain the existing queue.
  game.sendLanInput(true);
  game.sendLanInput(true);
  for (let slice = 0; slice < 10; slice++) {
    if (slice === 4) { game.mode = 'pause'; game.inputsOff(); }
    if (slice === 6) { game.mode = 'playing'; game.keys.add('forward'); }
    if (game.mode === 'playing') game.sendLanInput(true);
    server.step(slice);
    game.applyLanState(server.snapshot(slice));
  }
  assert.equal(server.holds, 0);
  assert.equal(corrections.length, 10);
  assert.ok(corrections.every(error => error < .001), `corrections in meters: ${corrections}`);
});

test('old snapshots keep the local pose authoritative and extrapolate missing velocities as zero', () => {
  const sent = [], legacy = ({ack, vx, vy, vz, ...pose}) => pose;
  const peer = legacy(moving(4));
  const snapshot = (tick, x) => ({...state(tick, [
    legacy(moving(x, {id: 'self', grounded: true, weapon: 'rifle'})), peer,
  ], 'test'), time: 60});
  const fail = () => assert.fail('legacy snapshots must bypass prediction');
  const game = lanGame({snapshot: () => snapshot(0, 1), enqueue: input => sent.push(input)},
    {reset: fail, advance: fail, reconcile: fail, sample: fail});
  const buffer = createSnapshotBuffer({delayMs: 0});
  for (const [tick, x] of [1, 1.2, 1.5].entries()) {
    game.session.latest = snapshot(tick, x);
    buffer.push(game.session.latest, tick*tickMs);
    game.lanSimulation(SUBSTEP, 2*SUBSTEP);
    assert.deepEqual([game.player.x, game.player.y, game.player.z], [x, 0, 0]);
    assert.ok([game.player.crouch, game.moveX, game.moveZ].every(Number.isFinite));
  }
  assert.deepEqual(sent.map(control => control.seq), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(buffer.sample(5*tickMs).players.find(p => p.id === 'peer'), peer);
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

test('144 Hz playback recovers within half a second of a one-second host stall', () => {
  const buffer = createSnapshotBuffer(), arrival = tick => 100+tick*tickMs+(tick >= 30 ? 1000 : 0);
  let tick = 0, previous;
  for (let frame = 0; frame < 3.6*144; frame++) {
    const now = 500+frame*1000/144;
    while (arrival(tick) <= now) {
      buffer.push(state(tick, [moving(tick*tickMs*.005)]), arrival(tick));
      tick++;
    }
    const [{x}] = buffer.sample(now).players;
    if (now >= arrival(30)+500) assert.ok(x > previous, `held frame at ${now} ms`);
    previous = x;
  }
});

test('clock slews when the least-delayed arrival expires', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 100});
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

test('interpolation uses the short yaw arc and switches staged, life and warp transitions at the newer tick', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 0});
  const respawn = moving(1, {id: 'respawn', alive: false}), died = moving(1, {id: 'died'}),
    missedDeath = moving(1, {id: 'missed-death'}), warp = moving(1, {id: 'warp'}), joined = moving(5, {id: 'joined'}),
    staged = moving(1, {id: 'staged', staged: true});
  const changed = [{...respawn, x: 2, alive: true}, {...died, x: 2, alive: false},
    {...missedDeath, x: 2, deaths: 1}, {...warp, x: 30}, moving(2, {id: 'staged'})];
  buffer.push({...state(0, [moving(0, {yaw: Math.PI-.1, hp: 100}), moving(1, {id: 'left'}),
    respawn, died, missedDeath, warp, staged]), clock: 1}, 0);
  buffer.push({...state(1, [moving(2, {yaw: -Math.PI+.1, y: 1, z: 1, pitch: .4, crouch: .8, hp: 60}),
    joined, ...changed]), clock: 1.04}, 40);
  const [peer, ...rest] = buffer.sample(20).players;
  near(peer.yaw, Math.PI);
  assert.deepEqual([peer.x, peer.y, peer.z, peer.pitch, peer.crouch, peer.hp], [1, .5, .5, .2, .4, 60]);
  assert.deepEqual(rest, [joined, respawn, died, missedDeath, warp, staged]);
  const lastOld = buffer.sample(39.999), firstNew = buffer.sample(40);
  assert.ok(lastOld.clock < 1.04);
  assert.deepEqual(lastOld.players.slice(2), [respawn, died, missedDeath, warp, staged]);
  assert.equal(firstNew.clock, 1.04);
  assert.deepEqual(firstNew.players.slice(2), changed);
});

test('snapshot buffer discards stale ticks, caps extrapolation and resets for a new match', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 0, capacity: 2});
  assert.deepEqual(buffer.sample(0), {players: [], clock: undefined, tick: -Infinity, mode: 'starved'});
  buffer.push(state(4, [moving(10)]), 160);
  buffer.push(state(5, [moving(11)]), 200);
  buffer.push(state(6, [moving(12, {vy: 2, vz: -3})]), 240);
  buffer.push(state(5, [moving(99)]), 250);
  buffer.push(state(6, [moving(99)]), 260);
  assert.equal(buffer.sample(160).players[0].x, 11);
  assert.equal(buffer.sample(160).tick, 5);
  near(buffer.sample(260).players[0].x, 12.1);
  assert.equal(buffer.sample(260).mode, 'extrap');
  const [held] = buffer.sample(280).players;
  near(held.x, 12.2);
  near(held.y, .08);
  near(held.z, -.12);
  assert.deepEqual(buffer.sample(1000).players, [held]);
  assert.equal(buffer.sample(1000).mode, 'starved');
  assert.equal(buffer.sample(1000).tick, 7);
  buffer.push(state(0, [moving(-10)], 'b'), 1001);
  assert.equal(buffer.sample(1001).players[0].x, -10);
  near(buffer.sample(1021).players[0].x, -9.9);
});

test('view clock follows the delayed pose, including clamping and bounded extrapolation', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 80});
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
