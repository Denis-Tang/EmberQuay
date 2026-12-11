import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMatch} from '../server/match.mjs';
import {createLanRoom} from '../server/lan-room.mjs';
import {BUTTONS, SUBSTEP, inputEdges, stepMovement} from '../src/lan-movement.js';
import {BODY_RADIUS, playerFits} from '../src/player-collision.js';
import {collisionWorld} from '../src/world-kit.js';

const buttons = Object.fromEntries(BUTTONS.map(button => [button, false]));
const movement = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'crouch', 'grounded'];
const repeat = (count, intent) => Array(count).fill(intent);

function start(blocks = []) {
  const pose = {x: 0, z: 0, yaw: 0};
  const bounds = {minX: -20, maxX: 20, minZ: -20, maxZ: 20};
  const world = {bounds, blocks, spawnPoints: [pose], ...collisionWorld(blocks, bounds)};
  const match = createMatch(world, {players: [{id: 'a'}], botCount: 0, initialSpawns: [pose]});
  return {world, match, player: () => match.snapshot().players[0], send(seq, intent) {
    const control = {seq, ...buttons, active: true, yaw: 0, pitch: 0, weapon: 'rifle', heavy: false, ...intent};
    assert.equal(match.input('a', control), true);
    return control;
  }};
}

function replay({world, match, player, send}, intents) {
  const {ack, x, y, z, vx, vy, vz, crouch, grounded, yaw, pitch, weapon, primary, equipFor, reloadFor,
    aim, sprint, latch, ammo, reserve} = player();
  const predicted = {x, y, z, vx, vy, vz, crouch, grounded, yaw, pitch, weapon, primary, equipFor, reloadFor,
    aim, sprint, sniperUnscopeLatch: latch, loadout: {[weapon]: {ammo, reserve}}};
  const trace = [];
  let seq = ack, prev;
  for (let i = 0; i < intents.length;) {
    const count = i % 3 === 0 && i+1 < intents.length ? 2 : 1;
    for (const intent of intents.slice(i, i+count)) {
      const control = send(++seq, intent);
      stepMovement(world, predicted, SUBSTEP, control, inputEdges(prev, control));
      prev = control;
    }
    match.step(count*SUBSTEP);
    const actual = player();
    assert.equal(actual.ack, seq);
    for (const key of [...movement, 'yaw', 'pitch', 'weapon', 'primary', 'equipFor', 'reloadFor', 'aim', 'sprint']) {
      assert.equal(actual[key], predicted[key], `${key} at ack ${seq}`);
    }
    assert.equal(actual.latch, predicted.sniperUnscopeLatch, `latch at ack ${seq}`);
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
  send(1, {...sniper, aim: true, fire: true, forward: true, yaw: .2});
  match.step(SUBSTEP);
  const anchor = player();
  assert.deepEqual([anchor.ack, anchor.ammo, anchor.latch], [1, 4, true]);
  assert.ok(anchor.vx < 0 && anchor.vz < 0);

  const trace = replay(session, [
    ...Array.from({length: 10}, (_, i) => ({...sniper, forward: true, aim: true, yaw: .2+i*.025, pitch: .08})),
    ...repeat(36, {...sniper, forward: true, right: true}),
    {...sniper, jump: true}, ...repeat(41, sniper),
    ...repeat(100, {...sniper, crouch: true, forward: true}),
    ...repeat(20, {...sniper, forward: true, sprint: true}),
    ...repeat(126, {...sniper, forward: true, sprint: true, reload: true}),
    ...repeat(36, {weapon: 'knife', forward: true}),
  ]);

  assert.deepEqual([trace[0].latch, trace[0].aim], [true, false]);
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
  const player = room.join({}, {name: 'A'});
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
