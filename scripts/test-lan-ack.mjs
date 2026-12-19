import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMatch} from '../server/match.mjs';
import {createLanRoom} from '../server/lan-room.mjs';
import {BUTTONS, LAN_INPUT_PROTOCOL, SUBSTEP, inputEdges, stepMovement} from '../src/lan-movement.js';
import {createLanPredictor} from '../src/lan-predict.js';
import {stepLanWeapon, unpackLanWeapons} from '../src/lan-weapon.js';
import {createLanShotPresentation} from '../src/weapon-presentation.js';
import {BODY_RADIUS, playerFits} from '../src/player-collision.js';
import {collisionWorld} from '../src/world-kit.js';

const buttons = Object.fromEntries(BUTTONS.map(button => [button, false]));
const frame = (seq, intent) => ({seq, ...buttons, active: true, yaw: 0, pitch: 0, weapon: 'rifle', heavy: false, ...intent});
const movement = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'crouch', 'grounded'];
const repeat = (count, intent) => Array(count).fill(intent);

function start(blocks = []) {
  const pose = {x: 0, z: 0, yaw: 0};
  const bounds = {minX: -20, maxX: 20, minZ: -20, maxZ: 20};
  const world = {bounds, blocks, spawnPoints: [pose], ...collisionWorld(blocks, bounds)};
  const match = createMatch(world, {players: [{id: 'a'}], botCount: 0, initialSpawns: [pose]});
  return {world, match, player: () => match.snapshot().players[0], send(seq, intent) {
    const control = frame(seq, intent);
    assert.equal(match.input('a', control), true);
    return control;
  }};
}

function replay({world, match, player, send}, intents, prev) {
  const self = player();
  const predicted = {...self, ...unpackLanWeapons(self.arms, self.ack)};
  const trace = [];
  let seq = self.ack;
  for (let i = 0; i < intents.length;) {
    const count = i % 3 === 0 && i+1 < intents.length ? 2 : 1;
    for (const intent of intents.slice(i, i+count)) {
      const control = send(++seq, intent);
      const edges = inputEdges(prev, control);
      const scope = stepMovement(world, predicted, SUBSTEP, control, edges);
      stepLanWeapon(predicted, SUBSTEP, control, edges, seq, scope);
      prev = control;
    }
    match.step(count*SUBSTEP);
    const actual = player();
    assert.equal(actual.ack, seq);
    for (const key of [...movement, 'yaw', 'pitch', 'weapon', 'primary', 'equipFor', 'reloadFor', 'aim', 'sprint']) {
      assert.equal(actual[key], predicted[key], `${key} at ack ${seq}`);
    }
    assert.equal(actual.rezoom, predicted.rezoom, `rezoom at ack ${seq}`);
    trace.push(actual);
    i += count;
  }
  return trace;
}

test('authoritative snapshots replay exact 60 Hz movement across queued bursts and held-state changes', () => {
  const wall = {minX: .85, maxX: 1.1, minZ: -6, maxZ: 4, bottom: 0, top: 3};
  const roof = {minX: -2, maxX: 2, minZ: -5.4, maxZ: -4, bottom: 1.25, top: 1.8};
  const session = start([wall, roof]);
  const {world, match, send, player} = session;
  const sniper = {weapon: 'sniper'};
  send(0, sniper);
  match.step(.6);
  const press = send(1, {...sniper, aim: true, fire: true, forward: true, yaw: .2});
  match.step(SUBSTEP);
  const anchor = player();
  assert.deepEqual([anchor.ack, anchor.ammo, anchor.rezoom], [1, 4, true]);
  assert.ok(anchor.vx < 0 && anchor.vz < 0);

  const trace = replay(session, [
    ...Array.from({length: 10}, (_, i) => ({...sniper, forward: true, aim: true, yaw: .2+i*.025, pitch: .08})),
    ...repeat(36, {...sniper, forward: true, right: true}),
    {...sniper, jump: true}, ...repeat(41, sniper),
    ...repeat(100, {...sniper, crouch: true, forward: true}),
    ...repeat(20, {...sniper, forward: true, sprint: true}),
    ...repeat(126, {...sniper, forward: true, sprint: true, reload: true}),
    ...repeat(36, {weapon: 'knife', forward: true}),
  ], press);

  assert.deepEqual([trace[0].rezoom, trace[0].aim], [true, false]);
  const sliding = trace.filter(p => p.x === wall.minX-BODY_RADIUS && p.vx === 0 && p.vz < 0);
  assert.ok(sliding.length > 1 && sliding.at(-1).z < sliding[0].z-.2, 'strafe must slide along the wall');
  assert.ok(trace.some(p => p.y > .3 && !p.grounded), 'jump must leave the ground');
  assert.ok(trace.some(p => p.z < roof.maxZ && p.z > roof.minZ && p.crouch === 1 &&
    !playerFits(world, p.x, p.y, p.z) && playerFits(world, p.x, p.y, p.z, p.crouch)), 'crouch must pass under the roof');
  assert.ok(trace.some(p => p.sprint));
  assert.ok(trace.some(p => p.reloadFor > 0 && !p.sprint));
  assert.ok(trace.some(p => p.weapon === 'sniper' && p.ammo === 5 && p.reserve === 19));
  assert.ok(trace.some(p => p.weapon === 'knife' && p.equipFor > 0));
  assert.equal(trace.at(-1).equipFor, 0);
});

test('sprint flick trims backward momentum identically in server and replay', () => {
  const session = start();
  const run = {forward: true, sprint: true};
  const before = replay(session, repeat(30, run)).at(-1);
  const flick = replay(session, [{...run, yaw: Math.PI}], frame(29, run))[0];
  assert.ok(before.vz < -7, 'build sprint momentum');
  assert.ok(flick.vz > 0, 'flick must immediately move forward in the new direction');
  assert.ok(flick.z > before.z);
});

test('sprint flick guard preserves other movement and wraps the old yaw', () => {
  const {world, player} = start();
  const base = player();
  function run(patch, intent, edges = 0) {
    const p = {...base, ...unpackLanWeapons(base.arms, base.ack), grounded: true, sprint: true,
      yaw: 0, vx: 1, vz: -7, ...patch};
    const control = frame(0, {forward: true, sprint: true, yaw: Math.PI, ...intent});
    const before = {...p};
    stepMovement(world, p, SUBSTEP, control, edges);
    return {p, before, control};
  }
  for (const [label, patch, intent, edges] of [
    ['starting sprint', {sprint: false}, {}, 0],
    ['walking', {}, {sprint: false}, 0],
    ['strafe', {}, {right: true}, 0],
    ['jump', {}, {}, 1],
    ['airborne', {grounded: false, y: 2}, {}, 0],
    ['slow turn', {yaw: Math.PI-.01}, {}, 0],
    ['angle wrap', {yaw: Math.PI-.01}, {yaw: -Math.PI+.01}, 0],
    ['normal acceleration suffices', {vz: -1}, {}, 0],
  ]) {
    const {p, before, control} = run(patch, intent, edges);
    let ahead = Number(control.forward)-Number(control.back), across = Number(control.right)-Number(control.left);
    const n = Math.hypot(ahead, across);
    if (n > 1) { ahead /= n; across /= n; }
    const speed = p.sprint ? 7.05 : 5.35;
    const blend = 1-Math.exp(-(before.grounded ? 17 : 4.4)*SUBSTEP);
    const s = Math.sin(control.yaw), c = Math.cos(control.yaw);
    assert.ok(Math.abs(p.vx-(before.vx+((across*c-ahead*s)*speed-before.vx)*blend)) < 1e-9, label);
    assert.ok(Math.abs(p.vz-(before.vz+((-across*s-ahead*c)*speed-before.vz)*blend)) < 1e-9, label);
  }
  const {p} = run({}, {});
  const blend = 1-Math.exp(-17*SUBSTEP);
  assert.ok(Math.abs(p.vx-1*(1-7/7.05)*(1-blend)) < 1e-9, 'sideways momentum is reduced proportionally');
  assert.ok(Math.abs(p.vz-7.05*blend) < 1e-9, 'backward momentum is removed before acceleration');
});

test('two inputs arriving before a tick apply in order, with one ack per slice', () => {
  const {match, player, send} = start();
  send(0, {yaw: .2, forward: true});
  send(1, {yaw: -.4, back: true});
  assert.equal(player().ack, -1);
  match.step(SUBSTEP);
  assert.deepEqual([player().ack, player().yaw], [0, .2]);
  const {z} = player();
  assert.ok(z < 0);
  match.step(SUBSTEP);
  assert.deepEqual([player().ack, player().yaw], [1, -.4]);
  assert.ok(player().z > z);
  match.step(SUBSTEP);
  assert.equal(player().ack, 1);
});

test('LAN serializes the match clock and sanitizes view and active input', () => {
  const {world} = start();
  world.layoutVersion = 'fixture';
  const states = [], inputs = [];
  const room = createLanRoom({id: 'test', worlds: new Map([['cyber', world]]), seconds: 10, botCount: 0,
    send() {}, changed() {}, unicast(_socket, data) {
      const state = JSON.parse(data);
      if (state.type === 'state') states.push(state);
    }, makeMatch(world, options) {
      const match = createMatch(world, options);
      return {...match, input(id, msg) { inputs.push(msg); return match.input(id, msg); }};
    }});
  const player = room.join({}, {name: 'A', protocol: LAN_INPUT_PROTOCOL});
  room.receive(player, {type: 'layout', map: 'cyber', layoutVersion: world.layoutVersion});
  room.receive(player, {type: 'start'});
  const input = {type: 'input', ...buttons, weapon: 'rifle', yaw: 0, pitch: 0};
  room.receive(player, {...input, seq: 100, active: 'true'});
  for (const [seq, view] of [0, .125, '0.125', null, NaN, Infinity, undefined].entries()) {
    room.receive(player, {...input, seq, view, ...(seq === 0 ? {} : {active: seq > 1})});
  }
  assert.deepEqual(inputs.map(p => [p.seq, Object.hasOwn(p, 'view'), p.view, p.active]), [
    [0, true, 0, false], [1, true, .125, false], ...Array.from({length: 5}, (_, i) => [i+2, false, undefined, true]),
  ]);
  room.step(room.nextDue());
  assert.deepEqual(states.map(p => [p.clock, p.tickRate]), [[0, 60], [SUBSTEP, 60]]);
  assert.deepEqual(states.map(s => Boolean(s.players[0].staged)), [true, false]);
  const scoped = {...input, seq: 101, weapon: 'sniper', autoRezoom: false, aimTap: true, fireTap: true};
  for (const key of ['autoRezoom', 'aimTap', 'fireTap']) room.receive(player, {...scoped, [key]: 'false'});
  assert.equal(inputs.length, 7);
  room.receive(player, scoped);
  assert.deepEqual([inputs.at(-1).autoRezoom, inputs.at(-1).aimTap, inputs.at(-1).fireTap], [false, true, true]);
});

test('queue overflow carries jump across weapons but cannot turn a sniper tap into rifle fire', () => {
  const {match, player, send} = start();
  send(0, {weapon: 'sniper', fire: true, jump: true});
  for (let seq = 1; seq < 8; seq++) send(seq);
  match.step(SUBSTEP);
  assert.equal(player().ack, 2);
  assert.ok(player().vy > 0 && !player().grounded);
  match.step(5*SUBSTEP);
  assert.equal(player().ack, 7);
  assert.equal(player().ammo, 30);
  assert.ok(!match.drainEvents().some(event => event.type === 'shot'));
});

test('a queue filled by a 200 ms stall drains to one input under steady 60 Hz input', () => {
  const {match, player, send} = start();
  const stalled = Math.round(.2 / SUBSTEP);
  for (let seq = 0; seq < stalled; seq++) send(seq);
  assert.deepEqual(match.inputQueueStats('a'), {depth: 6, overflowDrops: 6, merges: 0});

  for (let slice = 1; slice <= 36; slice++) {
    send(stalled + slice - 1);
    const before = player().ack;
    match.step(SUBSTEP);
    assert.equal(match.inputQueueStats('a').merges, Math.min(5, Math.floor(slice / 6)), `slice ${slice}`);
    if (slice > 1) assert.equal(player().ack - before, slice <= 30 && slice % 6 === 0 ? 2 : 1);
  }
  send(stalled + 36);
  assert.deepEqual(match.inputQueueStats('a'), {depth: 1, overflowDrops: 7, merges: 5});
});

test('a brief depth-two queue matches one-at-a-time input exactly', () => {
  const single = start(), queued = start();
  const intents = Array.from({length: 6}, (_, i) => ({yaw: i / 60, forward: true,
    crouch: i >= 3, jump: i === 0, fire: i === 2, reload: i === 4}));
  queued.send(0, intents[0]);
  for (let seq = 0; seq < intents.length - 1; seq++) {
    single.send(seq, intents[seq]);
    queued.send(seq + 1, intents[seq + 1]);
    single.match.step(SUBSTEP);
    queued.match.step(SUBSTEP);
    assert.deepEqual(queued.match.snapshot(), single.match.snapshot());
    assert.deepEqual(queued.match.drainEvents(), single.match.drainEvents());
  }
  assert.deepEqual(queued.match.inputQueueStats('a'), {depth: 1, overflowDrops: 0, merges: 0});
});

test('a shallow slice breaks the consecutive deep-queue count', () => {
  const {match, send} = start();
  send(0);
  for (let seq = 1; seq <= 5; seq++) {
    send(seq);
    match.step(SUBSTEP);
  }
  match.step(SUBSTEP); // Depth one before consuming.
  send(6);
  send(7);
  match.step(SUBSTEP);
  assert.deepEqual(match.inputQueueStats('a'), {depth: 1, overflowDrops: 0, merges: 0});
});

test('a latency merge applies the later control and carries jump and weapon-matched fire', () => {
  for (const weapon of ['rifle', 'sniper']) {
    const {match, player, send} = start();
    send(0);
    for (let seq = 1; seq <= 5; seq++) {
      send(seq, seq === 5 ? {weapon, jump: true, fire: true} : {yaw: 0});
      match.step(SUBSTEP);
    }
    assert.equal(player().ack, 4);
    send(6, {yaw: .4});
    match.step(SUBSTEP);
    assert.deepEqual(match.inputQueueStats('a'), {depth: 0, overflowDrops: 0, merges: 1});
    assert.deepEqual([player().ack, player().yaw, player().weapon, player().ammo],
      [6, .4, 'rifle', weapon === 'rifle' ? 29 : 30]);
    assert.ok(player().vy > 0 && !player().grounded);
    assert.equal(match.drainEvents().filter(event => event.type === 'shot').length, weapon === 'rifle' ? 1 : 0);
  }
});

function shootingSession() {
  const {world, match, player, send} = start();
  const predictor = createLanPredictor(world), shown = [], fallback = [];
  const presentation = createLanShotPresentation({
    predicted: shot => shown.push(shot), fallback: shot => fallback.push(shot), hit: assert.fail, wall: assert.fail,
  });
  predictor.reset(player());
  const identity = e => [e.pressSeq ?? e.seq, e.pressShot ?? e.shotIndex];
  return {match, player,
    input(seq, intent, deliver = true) {
      const control = deliver ? send(seq, intent) : frame(seq, intent);
      const action = predictor.advance(control, seq);
      if (action?.fired) presentation.predict(action.fired);
    },
    check(expected) {
      const shots = match.drainEvents().filter(e => e.type === 'shot');
      predictor.reconcile(player());
      presentation.acknowledge(player().ack);
      for (const event of shots) {
        presentation.confirm(event);
        presentation.confirm(event);
      }
      assert.deepEqual(fallback.map(identity), [], 'unexpected fallback');
      assert.deepEqual(shown.map(identity), expected);
      assert.deepEqual(shots.map(identity), expected);
      for (const [i, shot] of shots.entries()) {
        assert.deepEqual([shot.weapon, Boolean(shot.heavy)], [shown[i].weapon, shown[i].heavy]);
        const delta = shot.to.map((v, j) => v-shot.from[j]), length = Math.hypot(...delta);
        const {x, y, z} = shown[i].direction;
        const error = Math.hypot(...[x, y, z].map((v, j) => v-delta[j]/length));
        assert.ok(error < 1e-9, `round ${i} direction error ${error}`);
      }
    },
  };
}

test('latency merge preserves predicted press and ray through the release frame', () => {
  const {match, player, input, check} = shootingSession();
  input(0);
  for (let seq = 1; seq <= 5; seq++) {
    input(seq, seq === 5 ? {jump: true, fire: true} : {});
    match.step(SUBSTEP);
  }
  assert.equal(player().ack, 4);
  input(6, {yaw: .4});
  match.step(SUBSTEP);
  assert.equal(match.inputQueueStats('a').merges, 1);
  assert.deepEqual([player().ack, player().yaw, player().ammo], [6, .4, 29]);
  check([[5, 0]]);
});

test('empty queue reuses held fire with the predicted rounds and rays', () => {
  const {match, player, input, check} = shootingSession();
  for (let seq = 1; seq <= 14; seq++) {
    input(seq, {fire: true}, seq === 1);
    match.step(SUBSTEP);
  }
  assert.equal(player().ack, 1);
  assert.equal(match.liveInputDepth('a'), 0);
  check([[1, 0], [1, 1], [1, 2]]);
});

test('overflow keeps press angles for the first round only when the trigger stays down', () => {
  const {match, input, check} = shootingSession();
  for (let seq = 0; seq < 9; seq++) {
    input(seq, {fire: true, yaw: seq ? .3 : 0, pitch: seq ? 0 : .1});
  }
  assert.equal(match.inputQueueStats('a').overflowDrops, 3);
  match.step(9*SUBSTEP);
  check([[0, 0], [0, 1]]);
});

test('overflow keeps a second press distinct from the earlier tap during cooldown', () => {
  const {match, input, check} = shootingSession();
  for (let seq = 0; seq < 9; seq++) input(seq, {fire: seq !== 1});
  assert.equal(match.inputQueueStats('a').overflowDrops, 3);
  match.step(9*SUBSTEP);
  check([[0, 0], [2, 0]]);
});

for (const [weapon, button] of [['rifle', 'fire'], ['sniper', 'fire'], ['knife', 'fire'], ['knife', 'heavy'], ['pistol', 'fireTap']]) {
  test(`repeated overflow preserves predicted ${weapon} ${button} press and ray`, () => {
    const {match, player, input, check} = shootingSession();
    for (let seq = 0; seq < 36; seq++) {
      input(seq, {weapon});
      match.step(SUBSTEP);
    }
    for (let seq = 36; seq < 45; seq++) input(seq, {weapon, [button]: seq === 36});
    assert.equal(match.inputQueueStats('a').overflowDrops, 3);
    match.step(16*SUBSTEP);
    assert.equal(player().ack, 44);
    check([[36, 0]]);
  });
}

test('a 30 Hz client holds its frame through both slices without reapplying its edges', () => {
  const legacy = start(), doubled = start();
  for (let tick = 0; tick < 42; tick++) {
    const intent = tick < 28 ? {jump: true, forward: true, sprint: true, yaw: tick/20} : {crouch: true};
    legacy.send(tick, intent);
    doubled.send(tick*2, intent);
    doubled.send(tick*2+1, intent);
    legacy.match.step(2*SUBSTEP);
    doubled.match.step(2*SUBSTEP);
    assert.deepEqual({...legacy.player(), ack: tick*2+1}, doubled.player());
    assert.equal(legacy.player().ack, tick);
    if (tick === 27) assert.equal(legacy.player().grounded, true, 'holding jump does not bounce');
  }
});
