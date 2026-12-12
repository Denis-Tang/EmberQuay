// A loading or stalled browser must not be disconnected for missing live snapshots.
// Run: node --test scripts/test-lan-backpressure.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { MAX_BUFFERED, STATE_BACKLOG, deliver } from '../server/index.mjs';
import { createLanRoom } from '../server/lan-room.mjs';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';

function socket(bufferedAmount) {
  return { readyState: WebSocket.OPEN, bufferedAmount, sent: 0, terminated: false,
    send() { this.sent++; }, terminate() { this.terminated = true; } };
}

test('live snapshots are skipped while a reader is behind; reliable messages still queue', () => {
  // The backlog measured when both verify:lan-smooth clients were dropped during scene load.
  const loading = socket(1052231);
  assert.equal(deliver(loading, '{}', true), false);
  assert.equal(loading.terminated, false, 'a reader that is merely behind keeps its connection');
  assert.equal(deliver(loading, '{}'), true, 'room, results and errors are not skipped');
  const fresh = socket(0);
  assert.equal(deliver(fresh, '{}', true), true);
  const edge = socket(STATE_BACKLOG);
  assert.equal(deliver(edge, '{}', true), true, 'skipping starts above the backlog limit');
  const gone = socket(MAX_BUFFERED + 1);
  assert.equal(deliver(gone, '{}'), false);
  assert.equal(gone.terminated, true, 'a reader that never drains is still dropped');
  assert.ok(STATE_BACKLOG < MAX_BUFFERED);
});

test('queuing a join error does not return a player', () => {
  const peer = socket(0);
  const room = createLanRoom({ id: '1', send: (socket, message) => deliver(socket, JSON.stringify(message)) });
  assert.equal(room.join(peer, { name: ' ', protocol: LAN_INPUT_PROTOCOL }), undefined);
  assert.equal(peer.sent, 1);
  assert.equal(room.summary().humans, 0);
});

test('the room marks live frames droppable and the final frame and room reports reliable', () => {
  let now = 0, over = false;
  const sent = [];
  const room = createLanRoom({ id: '1', now: () => now,
    worlds: new Map([['cyber', { layoutVersion: 'test' }]]),
    makeMatch: () => ({
      step() {},
      snapshot() { return { time: over ? 0 : 10, clock: 0, over, players: [] }; },
      drainEvents() { return []; },
    }),
    unicast: (_socket, data, droppable = false) => sent.push([JSON.parse(data).type, JSON.parse(data).over, droppable]),
    send() {}, changed() {},
  });
  const player = room.join({}, { name: 'Host', protocol: LAN_INPUT_PROTOCOL });
  room.receive(player, { type: 'layout', map: 'cyber', layoutVersion: 'test' });
  room.receive(player, { type: 'start' });
  now = 1000 / 60;
  room.step(now);
  over = true;
  now += 1000 / 60;
  room.step(now);
  const live = sent.filter(([type, end]) => type === 'state' && !end);
  const final = sent.filter(([type, end]) => type === 'state' && end);
  assert.ok(live.length > 0 && live.every(([, , droppable]) => droppable));
  assert.equal(final.length, 1);
  assert.equal(final[0][2], false);
  assert.ok(sent.filter(([type]) => type === 'room').every(([, , droppable]) => !droppable));
});
