import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { createLanRoom } from '../server/lan-room.mjs';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { createSnapshotBuffer, lanInterpolationOptions } from '../src/lan-interp.js';
import { DISTRICT_IDS, districtInfo, isDistrict, localizedDistrict } from '../src/districts.js';
import { desktopServer } from '../src/lan-endpoint.js';
import {
  BOT_COUNT_MAX, BOT_COUNT_MIN, BOT_DIFFICULTY_IDS, BOT_DIFFICULTY_META,
  DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, botDifficultyLabel, isBotCount, isBotDifficulty,
} from '../src/bot-gunner.js';
import {
  displayActorName, displayRole, getLocale, isEnglish, onLocaleChange, setLocale, t, translateServerMessage,
} from '../src/i18n.js';

// Run the real lobby (minus its CSS import) with an in-memory socket and just the DOM it uses.
const source = readFileSync(new URL('../src/lan-client.js', import.meta.url), 'utf8');
function lobby() {
  const nodes = new Map(), sent = [];
  function element() {
    return {
      dataset: {}, parentElement: {}, setAttribute() {}, append() {}, replaceChildren() {}, remove() {},
      addEventListener(type, listener) { this[type] = listener; },
      querySelector(key) {
        if (!nodes.has(key)) nodes.set(key, element());
        return nodes.get(key);
      },
      querySelectorAll: () => ['phase', 'host', 'map', 'humans', 'bots', 'time', 'availability']
        .map(room => ({ dataset: { room } })),
    };
  }
  let socket;
  class Socket extends EventTarget {
    static OPEN = 1;
    readyState = Socket.OPEN;
    constructor() { super(); socket = this; }
    send(data) { sent.push(JSON.parse(data)); }
    close() { this.readyState = 3; this.dispatchEvent(new Event('close')); }
    receive(data) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) })); }
  }
  const open = runInNewContext(source.slice(source.indexOf('const SESSION_KEY')).replace('export function', 'function')
    + '\nopenLanLobby', {
    document: { createElement: element }, window: new EventTarget(), WebSocket: Socket, URL, performance,
    location: { href: 'http://localhost/?lan=1' }, desktopServer, DISTRICT_IDS, districtInfo, isDistrict, localizedDistrict,
    BOT_COUNT_MAX, BOT_COUNT_MIN, BOT_DIFFICULTY_IDS, BOT_DIFFICULTY_META,
    DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, botDifficultyLabel, isBotCount, isBotDifficulty,
    displayActorName, displayRole, getLocale, isEnglish, onLocaleChange, setLocale, t, translateServerMessage,
    LAN_INPUT_PROTOCOL, createSnapshotBuffer, lanInterpolationOptions, loadLanLayout: async () => ({ layoutVersion: 'v' }),
  });
  const ready = open(element());
  socket.dispatchEvent(new Event('open'));
  socket.receive({ type: 'rooms', rooms: [{ id: '1', phase: 'empty', map: 'cyber', joinable: true }] });
  nodes.get('[data-testid="lan-name"]').value = 'Guest';
  nodes.get('form').submit({ preventDefault() {} });
  assert.equal(sent[0].protocol, LAN_INPUT_PROTOCOL);
  return { ready, socket, sent, error: nodes.get('.eq-lan-error') };
}

for (const protocol of [undefined, 2, LAN_INPUT_PROTOCOL + 1]) {
  test(`reject ${protocol === undefined ? 'v1.2.1' : 'mismatched'} host before layout confirmation`, async () => {
    const { socket, sent, error } = lobby();
    // git show v1.2.1:server/lan-room.mjs — join() sends joined, then roomChanged() broadcasts room.
    const joined = { type: 'joined', id: 'guest', token: 'fixture', name: 'Guest', roomId: '1' };
    if (protocol !== undefined) joined.protocol = protocol;
    socket.receive(joined);
    socket.receive({ type: 'room', roomId: '1', phase: 'lobby', hostId: 'guest', map: 'cyber', matchId: null,
      botCount: 6, layoutVersion: 'v', players: [{ id: 'guest', name: 'Guest', appearance: 0,
        connected: true, ready: false, kind: 'human' }] });
    await Promise.resolve();
    assert.match(error.textContent, /房主.*版本.*更新.*相同版本/);
    assert.equal(error.hidden, false);
    assert.deepEqual(sent.map(m => m.type), ['join', 'leave']);
  });
}

test('matching server and client complete join, layout and match handoff', { timeout: 2000 }, async () => {
  const { ready, socket, sent } = lobby();
  const room = createLanRoom({
    id: '1', worlds: new Map([['cyber', { layoutVersion: 'v' }]]), botCount: 0, changed() {},
    send: (ws, message) => ws.receive(message), unicast: (ws, data) => ws.receive(JSON.parse(data)),
    makeMatch: (_, { players }) => ({ snapshot: () => ({ players, time: 60, over: false }), drainEvents: () => [] }),
  });
  const player = room.join(socket, sent[0]);
  await Promise.resolve();
  assert.deepEqual(sent[1], { type: 'layout', map: 'cyber', layoutVersion: 'v' });
  room.receive(player, sent[1]);
  room.receive(player, { type: 'start' });
  const session = await ready;
  assert.equal(session.id, player.id);
  assert.equal(session.room.phase, 'playing');
});
