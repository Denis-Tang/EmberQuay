import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import * as server from '../server/index.mjs';
import { createLanRoom } from '../server/lan-room.mjs';
import { createMatch } from '../server/match.mjs';
import { BUTTONS, LAN_INPUT_PROTOCOL, SUBSTEP } from '../src/lan-movement.js';
import { collisionWorld } from '../src/world-kit.js';

const tickMs = 1000 * SUBSTEP;

test('WebSocket input pumps the real room before any timer wake', { timeout: 10000 }, async t => {
  const lan = await server.startLanServer({ host: '127.0.0.1', port: 0, botCount: 0 });
  t.after(lan.close);
  const socket = new WebSocket(lan.url.replace('http:', 'ws:') + '/ws', { origin: lan.url });
  const states = [];
  const barrier = new Promise(resolve => socket.on('message', data => {
    const msg = JSON.parse(data);
    if (msg.type === 'room' && msg.phase === 'lobby' && !msg.players[0].ready) {
      send({ type: 'layout', map: msg.map, layoutVersion: msg.layoutVersion });
      send({ type: 'start' });
      send({ type: 'input', seq: 1, active: true, yaw: 0, pitch: 0, weapon: 'rifle',
        ...Object.fromEntries(BUTTONS.map(button => [button, false])) });
      // The reply is ordered after the input callback, even if that callback never pumps.
      send({ type: 'barrier' });
    }
    if (msg.type === 'state') states.push(msg);
    if (msg.type === 'error') resolve(msg);
  }));
  function send(msg) { socket.send(JSON.stringify(msg)); }
  await once(socket, 'open', { signal: AbortSignal.timeout(3000) });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  send({ type: 'join', name: 'Host', protocol: LAN_INPUT_PROTOCOL });
  const error = await barrier;
  assert.match(error.message, /不支持/);
  assert.equal(states.at(-1).players[0].ack, 1, 'no timer ran, so only the message pump can publish ACK 1');
});

test('message and timer wakes step each due room once at the first eligible event', () => {
  let now = 0, pump;
  const stepped = [];
  const rooms = new Map([['A', 10], ['B', 15]].map(([id, first]) => {
    let due = first;
    return [id, { nextDue: () => due, step(at) {
      assert.ok(at >= due);
      stepped.push([id, at]);
      // The deadline is still due during step, so this would recurse without a guard.
      pump();
      due += 10;
    } }];
  }));
  assert.equal(typeof server.createLanPump, 'function', 'timer and WebSocket messages need a common due-room pump');
  pump = server.createLanPump(rooms, () => now);
  for (const [source, at, next] of [
    ['timer', 8, 10], ['message', 10, 15], ['message', 10, 15], ['timer', 14, 15],
    ['message', 17, 20], ['timer', 20, 25], ['message', 25, 30],
  ]) {
    now = at;
    assert.equal(pump(), next, `${source} at ${at} ms`);
  }
  assert.deepEqual(stepped, [['A', 10], ['B', 17], ['A', 20], ['B', 25]]);
});

test('a stalled room caps catch-up at eight 60 Hz steps and publishes every step', () => {
  let now = 0;
  const steps = [], frames = [], reports = [];
  const room = createLanRoom({ id: '1', now: () => now,
    worlds: new Map([['cyber', { layoutVersion: 'test' }]]),
    makeMatch: () => ({
      step(dt) { steps.push(dt); },
      snapshot() { return { time: 10, clock: 0, over: false, players: [] }; },
      drainEvents() { return []; },
    }),
    unicast: (_socket, data) => {
      const message = JSON.parse(data);
      if (message.type === 'state') frames.push(message);
      if (message.type === 'room') reports.push(message);
    },
    send() {}, changed() {},
  });
  const player = room.join({}, { name: 'Host', protocol: LAN_INPUT_PROTOCOL });
  room.receive(player, { type: 'layout', map: 'cyber', layoutVersion: 'test' });
  room.receive(player, { type: 'start' });
  assert.equal(room.nextDue(), tickMs);
  now = tickMs - .001;
  room.step(now);
  assert.equal(steps.length, 0);
  now = tickMs;
  room.step(now);
  assert.deepEqual(steps, [1 / 60]);
  now = 500;
  room.step(now);
  room.step(now);
  assert.deepEqual(steps, Array(9).fill(1 / 60));
  assert.ok(room.nextDue() > now && room.nextDue() - now <= tickMs + 1e-9);
  assert.equal(reports.at(-1).tickRate, 60);
  assert.deepEqual(frames.map(f => [f.tick, f.tickRate]), Array.from({ length: 10 }, (_, tick) => [tick, 60]));
});

function scheduleFixture(names) {
  let now = 0, match;
  const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
  const spawnPoints = [{ x: 0, z: 0, yaw: 0 }, { x: 0, z: -8, yaw: Math.PI }, { x: 8, z: 8, yaw: 0 }];
  const world = { layoutVersion: 'test', bounds, blocks: [], spawnPoints, ...collisionWorld([], bounds) };
  const idle = Object.fromEntries(BUTTONS.map(button => [button, false]));
  const frames = [];
  const host = {};
  const room = createLanRoom({ id: '1', now: () => now, worlds: new Map([['cyber', world]]),
    seconds: 180, botCount: 0, random: () => 0, reconnectMs: 8000,
    makeMatch: (world, options) => match = createMatch(world, { ...options, initialSpawns: spawnPoints.slice(0, names.length) }),
    unicast(socket, data) {
      const frame = JSON.parse(data);
      if (socket === host && frame.type === 'state') frames.push(frame);
    },
    send() {}, changed() {},
  });
  const players = names.map((name, index) => room.join(index === 0 ? host : {}, { name, protocol: LAN_INPUT_PROTOCOL }));
  const seqs = players.map(() => 0);
  for (const player of players) room.receive(player, { type: 'layout', map: 'cyber', layoutVersion: 'test' });
  room.receive(players[0], { type: 'start' });
  const pump = server.createLanPump(new Map([['1', room]]), () => now);
  return { players, match, last: () => frames.at(-1),
    pump(at) { now = at; return pump(); },
    input(at, seat, intent) {
      now = at;
      room.receive(players[seat], { type: 'input', ...idle, active: true, yaw: 0, pitch: 0, weapon: 'rifle', seq: ++seqs[seat], ...intent });
    },
  };
}

test('queued inputs step as soon as all recent players are ready, up to one tick early', () => {
  const f = scheduleFixture(['A', 'B']);
  f.input(2, 0);
  f.input(2, 1);
  f.pump(2);
  assert.equal(f.last().tick, 1, 'both inputs at 2 ms → step 1 before the 16.67 ms deadline');
  f.input(3, 0);
  f.input(3, 1);
  f.pump(3);
  f.pump(tickMs - .001);
  assert.equal(f.last().tick, 1, 'even two queued inputs cannot advance a second tick before its window');
  f.pump(tickMs + .001);
  assert.equal(f.last().tick, 2);
  f.input(2 * tickMs + 1, 0);
  f.pump(2 * tickMs + 1);
  assert.equal(f.last().tick, 2, 'B is recent and has no queued input');
  f.input(2 * tickMs + 2, 1);
  f.pump(2 * tickMs + 2);
  assert.equal(f.last().tick, 3);
  f.pump(2 * tickMs + 2);
  assert.equal(f.last().tick, 3);
});

test('a staged or 100 ms silent player does not block a queued input', () => {
  const f = scheduleFixture(['A', 'B', 'Staged']);
  f.input(2, 0);
  f.input(2, 1);
  f.input(2, 2, { active: false });
  f.pump(2);
  assert.equal(f.last().tick, 1, 'staged third player does not block the first early step');
  assert.ok(f.last().players[2].staged);
  for (let n = 2; n <= 6; n++) f.pump(n * tickMs + .001);
  f.input(101.999, 0);
  f.pump(101.999);
  assert.equal(f.last().tick, 6, 'B still blocks after 99.999 ms');
  f.pump(102);
  assert.equal(f.last().tick, 7, 'B stops blocking after 100 ms');
});

test('a player killed with recent input does not block an early step', () => {
  const f = scheduleFixture(['A', 'B']);
  f.input(2, 0);
  f.input(2, 1);
  f.pump(2);
  for (let n = 2; n <= 77; n++) f.pump(n * tickMs + .001);
  f.input(1285, 0, { fire: true });
  f.input(1285, 1);
  f.pump(1285);
  assert.equal(f.last().tick, 78);
  assert.equal(f.last().players[1].alive, false);
  f.input(1301, 0);
  f.pump(1301);
  assert.equal(f.last().tick, 79, 'B died 16 ms ago and has an empty queue');
});

for (const inputRate of [60, 60.6, 61]) {
  test(`${inputRate} Hz input keeps a 120 s simulation within one tick of wall time`, t => {
    const f = scheduleFixture(['A']);
    let maxLead = 0, maxDepth = 0;
    for (let n = 0; n < inputRate * 120; n++) {
      const at = .001 + n * 1000 / inputRate;
      const before = f.last().tick;
      f.input(at, 0);
      maxDepth = Math.max(maxDepth, f.match.inputQueueStats(f.players[0].id).depth);
      f.pump(at);
      const expected = at / tickMs;
      const { tick, clock } = f.last();
      maxLead = Math.max(maxLead, tick - expected);
      assert.ok(tick - before <= 1);
      assert.ok(Math.abs(tick - expected) <= 1 + 1e-8, `${at} ms: tick ${tick}, expected ${expected}`);
      assert.ok(Math.abs(clock / SUBSTEP - tick) < 1e-7);
    }
    f.pump(120000);
    const queue = f.match.inputQueueStats(f.players[0].id);
    t.diagnostic(`${f.last().tick}/7200 ticks, max lead ${maxLead.toFixed(6)} tick, max queue ${maxDepth}, ${queue.merges} merges, ${queue.overflowDrops} overflow drops`);
    assert.ok(Math.abs(f.last().tick - 7200) <= 1);
    assert.ok(maxDepth <= 2 && !queue.overflowDrops);
    assert.ok(maxLead > 0, 'the run must exercise early steps');
    if (inputRate > 60) assert.ok(queue.merges > 0);
  });
}
