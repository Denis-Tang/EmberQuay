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
    const control = {seq, ...buttons, yaw: 0, pitch: 0, weapon: 'rifle', heavy: false, ...intent};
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

test('LAN state serializes the match clock and input forwards only finite numeric views', () => {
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
  for (const [seq, view] of [0, .125, '0.125', null, NaN, Infinity, undefined].entries()) {
    room.receive(player, {type: 'input', seq, ...buttons, weapon: 'rifle', yaw: 0, pitch: 0, view});
  }
  assert.deepEqual(inputs.map(p => [p.seq, Object.hasOwn(p, 'view'), p.view]), [
    [0, true, 0], [1, true, .125], ...Array.from({length: 5}, (_, i) => [i+2, false, undefined]),
  ]);
  room.step(room.nextDue());
  assert.deepEqual(states.map(p => p.clock), [0, 2*SUBSTEP]);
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
