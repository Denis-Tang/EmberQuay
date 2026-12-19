import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { createLanRoom } from '../server/lan-room.mjs';
import { createMatch } from '../server/match.mjs';
import { BUTTONS, LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { collisionWorld } from '../src/world-kit.js';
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

const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
const world = { bounds, blocks: [], layoutVersion: 'v', spawnPoints: [{ x: 0, z: 0, yaw: 0 }], ...collisionWorld([], bounds) };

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

for (const protocol of [undefined, 2, 3, LAN_INPUT_PROTOCOL + 1]) {
  test(`reject ${protocol === undefined ? 'v1.2.1' : `protocol v${protocol}`} host before layout confirmation`, async () => {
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

test('matching server and client join and carry one pistol tap through the wire', { timeout: 2000 }, async () => {
  const { ready, socket, sent } = lobby();
  let now = 0;
  const room = createLanRoom({
    id: '1', worlds: new Map([['cyber', world]]), botCount: 0, seconds: 60, now: () => now, changed() {},
    send: (ws, message) => ws.receive(message), unicast: (ws, data) => ws.receive(JSON.parse(data)),
    makeMatch: createMatch,
  });
  const player = room.join(socket, sent[0]);
  await Promise.resolve();
  assert.deepEqual(sent[1], { type: 'layout', map: 'cyber', layoutVersion: 'v' });
  room.receive(player, sent[1]);
  room.receive(player, { type: 'start' });
  const session = await ready;
  assert.equal(session.id, player.id);
  assert.equal(session.room.phase, 'playing');

  function sendInput(flags) {
    const idle = Object.fromEntries(BUTTONS.map(key => [key, false]));
    const fields = { ...idle, active: true, weapon: 'pistol', yaw: 0, pitch: 0, ...flags };
    const seq = session.sendInput(fields);
    assert.deepEqual(sent.at(-1), { ...fields, type: 'input', seq });
    room.receive(player, sent.at(-1));
    return seq;
  }
  const tick = () => room.step(now = room.nextDue(Infinity)); // Use the scheduled tick, not its early-input deadline.
  sendInput();
  for (let i = 0; i < 17; i++) tick();
  const self = () => session.latest.players[0];
  assert.deepEqual([self().weapon, self().primary, self().ammo, self().reserve, self().equipFor], ['pistol', 'rifle', 12, 48, 0]);
  sendInput({ fireTap: 'true' });
  tick();
  assert.equal(self().ack, 1);
  assert.equal(self().ammo, 12);

  const tap = sendInput({ fireTap: true, handStyle: 'shadow' }); // Mouse released before the next input sample.
  tick();
  assert.deepEqual([self().ack, self().handStyle, self().ammo, ...self().arms.mags[3]], [tap, 'shadow', 11, 11, 48, .18]);
  room.receive(player, sent.at(-1)); // A duplicate seq cannot replay the tap.
  for (let i = 0; i < 15; i++) tick();
  assert.deepEqual([...session.takeEvents()].filter(e => e.type === 'shot').map(e => [e.weapon, e.seq]), [['pistol', tap]]);
  sendInput({ fire: true }); // Even a rising held flag is not a click for a pistol.
  for (let i = 0; i < 15; i++) tick();
  assert.equal(self().ammo, 11);
  assert.equal(session.takeEvents().length, 0);
});

test('desktop guest pistol styles reach the host through LAN video signalling', () => {
  const messages = [];
  const send = (socket, message) => messages.push({ socket, message });
  const room = createLanRoom({
    id: '1', desktop: true, worlds: new Map([['cyber', world]]), botCount: 0, seconds: 60,
    store: { settings: {}, friends: {}, saveFriends() {} }, now: () => 0, changed() {}, send,
    unicast: (socket, data) => send(socket, JSON.parse(data)), makeMatch: createMatch,
  });
  const host = room.join({}, { name: 'Host', protocol: LAN_INPUT_PROTOCOL, video: true }, { owner: true });
  const guest = room.join({}, { name: 'Guest', protocol: LAN_INPUT_PROTOCOL, video: true });
  room.receive(host, { type: 'start', map: 'cyber' });
  const { matchId } = messages.at(-1).message;
  const layout = { type: 'layout', map: 'cyber', matchId, layoutVersion: world.layoutVersion };
  room.receive(guest, layout);
  room.receive(host, layout);
  for (const [pistol, expected] of [['luminous', 'luminous'], ['shadow', 'shadow'], ['invalid', 'tactical']]) {
    room.receive(guest, { type: 'video', to: host.id, kind: 'styles', matchId, styles: { pistol } });
    const { socket, message } = messages.at(-1);
    assert.equal(socket, host.socket);
    assert.deepEqual([message.type, message.from, message.kind, message.styles.pistol], ['video', guest.id, 'styles', expected]);
  }
});
