import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { DISTRICT_IDS, districtInfo, localizedDistrict } from '../src/districts.js';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { displayActorName, onLocaleChange, t, translateServerMessage } from '../src/i18n.js';
import { RECONNECT_BACKOFF_MS, RECONNECT_WINDOW_MS, connectLanSession, openDesktopRoomSession, reconnectDelay, roomTransition } from '../src/room-state.js';

const menu = { phase: 'menu', map: 'cyber', matchId: null, hostId: 'h', players: [
  { id: 'h', connected: true }, { id: 'f', connected: true },
] };
const loading = { ...menu, phase: 'loading', matchId: 'first', tickRate: 60 };
const playing = { ...loading, phase: 'playing', players: menu.players.map(p => ({ ...p, ready: true })) };

test('desktop menu, warmup, live, pause and results follow the server for both roles', () => {
  for (const id of ['h', 'f']) {
    let state;
    const step = (room, screen) => {
      state = roomTransition(state, room, id);
      assert.equal(state.screen, screen);
      assert.equal(state.host, id === 'h');
    };
    step(menu, id === 'h' ? 'menu' : 'waiting');
    step(loading, 'loading');
    step({ ...loading, phase: 'playing' }, 'loading'); // slow join
    step(playing, 'playing');
    step({ ...playing, paused: true }, 'paused');
    step(playing, 'playing');
    step({ ...playing, phase: 'results' }, 'results');
    step(menu, id === 'h' ? 'menu' : 'waiting');
  }
});

test('online friends prevent pause, reserved seats do not', () => {
  assert.equal(roomTransition(null, playing, 'h').canPause, false);
  const alone = { ...playing, players: [playing.players[0], { id: 'f', connected: false }] };
  assert.equal(roomTransition(null, alone, 'h').canPause, true);
  assert.equal(roomTransition(null, alone, 'f').canPause, false);
  assert.equal(roomTransition(null, loading, 'h').canPause, false);
});

test('only the desktop owner shortens playout, including while friends are present', () => {
  const tickMs = 1000 / 60;
  for (const id of ['h', 'f']) {
    const { snapshots } = roomTransition(null, playing, id).cache;
    for (let tick = 0; tick <= 12; tick++) {
      snapshots.push({ matchId: 'first', tick, clock: tick / 60, players: [] }, tick * tickMs);
    }
    const initial = snapshots.sample(200);
    assert.ok(Math.abs(initial.tick - (id === 'h' ? 11.25 : 9)) < 1e-8);
    let previous = initial;
    for (const at of [207, 214, 221, 228, 235, 242, 249]) {
      const sample = snapshots.sample(at);
      assert.equal(sample.mode, 'interp');
      assert.ok(sample.tick > previous.tick && sample.tick <= 12);
      assert.ok(sample.tick - previous.tick <= 7 * 1.12 / tickMs + 1e-8);
      previous = sample;
    }
    assert.equal(snapshots.sample(257).mode, 'extrap');
    assert.equal(snapshots.sample(280).mode, 'starved');
  }
});

test('only the current match retains input, prediction, snapshots, interpolation and events', () => {
  const state = roomTransition(null, playing, 'f');
  const cache = state.cache;
  cache.latest = { matchId: 'first', tick: 99, players: [{ id: 'h' }] };
  cache.snapshots.push(cache.latest, 1000);
  cache.events.push({ tick: 99 });
  cache.predictor = {};
  cache.seq = 10;
  const results = roomTransition(state, { ...playing, phase: 'results' }, 'f');
  assert.equal(results.cache, cache);
  for (const next of [menu, { ...loading, matchId: 'second' }, { ...playing, map: 'ridge', matchId: 'third' }]) {
    const { cache: fresh } = roomTransition(results, next, 'f');
    assert.notEqual(fresh, cache);
    assert.equal(fresh.latest, null);
    assert.equal(fresh.predictor, null);
    assert.equal(fresh.seq, 0);
    assert.deepEqual(fresh.events, []);
    assert.deepEqual(fresh.snapshots.sample(1001).players, []);
  }
  assert.equal(cache.snapshots.sample(1001).players.length, 1);
});

// Like test-lan-protocol, exercise the actual handlers with no browser or desktop IPC.
test('results let only the host replay, select the next map or return to the same room', () => {
  const source = readFileSync(new URL('../src/room-menu.js', import.meta.url), 'utf8');
  const nodes = new Map();
  const element = () => ({
    dataset: {}, previousElementSibling: {}, append() {}, after() {}, setAttribute() {},
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { ...element(), parentElement: element() });
      return nodes.get(selector);
    },
  });
  const create = runInNewContext(source.slice(source.indexOf('export function')).replace('export function', 'function') +
    '\ncreateRoomMenu', { DISTRICT_IDS, districtInfo, localizedDistrict, displayActorName, onLocaleChange, t, translateServerMessage,
    hostControls: () => ({ controls: element() }),
    document: { createElement: element, querySelector: () => null } });
  const sent = [];
  const room = { ...playing, phase: 'results' };
  const panel = element(), get = name => panel.querySelector(`[data-testid="lan-${name}"]`);
  const session = { room, id: 'h', view: roomTransition(null, room, 'h'), requestLobby: () => sent.push('lobby') };
  const actions = create(panel, session, { owner: {}, send: m => sent.push([m.type, m.map]) });
  actions.render({ connection: 'open' });
  assert.equal(get('start').textContent, '再来一局');
  actions.start();
  actions.select('garden');
  actions.render({ connection: 'open' }); // a roster update must not undo the choice
  actions.start();
  actions.back();
  assert.deepEqual(sent, [['start', 'cyber'], ['start', 'garden'], 'lobby']);
  assert.equal(get('back').textContent, '返回主菜单');
  const guest = create(panel, { room, id: 'f', view: roomTransition(null, room, 'f') }, {});
  guest.render({ connection: 'open' });
  assert.equal(get('start').hidden, true);
  assert.equal(get('back').hidden, true);
  assert.match(get('status').textContent, /等待房主/);
});

function createHarness() {
  const sockets = [];
  const sent = [];
  const storageMap = new Map();
  const localMap = new Map();
  const storage = map => ({
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  });
  let clock = 0, nextTimerId = 1;
  const timers = new Map();
  class MockSocket extends EventTarget {
    static OPEN = 1;
    readyState = 0;
    constructor(url) {
      super();
      this.url = url;
      sockets.push(this);
    }
    open() {
      this.readyState = MockSocket.OPEN;
      this.dispatchEvent(new Event('open'));
    }
    send(data) { sent.push(JSON.parse(data)); }
    receive(msg) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(msg) })); }
    drop(code = 1006, reason = '') {
      this.readyState = 3;
      const ev = new Event('close');
      ev.code = code;
      ev.reason = reason;
      this.dispatchEvent(ev);
    }
    close(code = 1000, reason = '') { this.drop(code, reason); }
  }
  return {
    sockets, sent, storageMap, localMap,
    now: () => clock,
    setTimer(fn, ms) {
      const id = nextTimerId++;
      timers.set(id, { fn, at: clock + ms, delay: ms });
      return id;
    },
    clearTimer(id) { timers.delete(id); },
    pendingDelays() { return [...timers.values()].map(t => t.delay); },
    advance(ms) {
      const target = clock + ms;
      for (;;) {
        let earliest = null;
        for (const [id, entry] of timers) {
          if (entry.at <= target && (!earliest || entry.at < earliest.entry.at)) earliest = { id, entry };
        }
        if (!earliest) break;
        timers.delete(earliest.id);
        clock = earliest.entry.at;
        earliest.entry.fn();
      }
      clock = target;
    },
    options(extra = {}) {
      return {
        WebSocketImpl: MockSocket,
        locationHref: 'http://192.168.1.23:4174/?lan=1',
        sessionStorageImpl: storage(storageMap),
        localStorageImpl: storage(localMap),
        now: () => clock,
        setTimer: (fn, ms) => {
          const id = nextTimerId++;
          timers.set(id, { fn, at: clock + ms, delay: ms });
          return id;
        },
        clearTimer: id => timers.delete(id),
        ...extra,
      };
    },
  };
}

test('Desktop Guest with video:false keeps localVideoFallback false; Browser Guest sets it only on disableVideo()', () => {
  // Desktop Guest (video: false) must NOT trigger forced 720p fast fallback.
  const h1 = createHarness();
  const desktopGuest = connectLanSession(h1.options({ serverUrl: 'http://192.168.1.23:4174', video: false }));
  const s1 = h1.sockets[0];
  s1.open();
  s1.receive({ type: 'rooms', rooms: [{ id: '1', phase: 'menu', map: 'cyber', joinable: true, accepting: true, passwordRequired: false }] });
  desktopGuest.join({ name: '桌面访客', appearance: 1, primary: 'sniper' });
  assert.equal(h1.sent.at(-1).video, undefined);
  assert.equal(h1.sent.at(-1).primary, 'sniper');
  s1.receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'g1', token: '00000000-0000-0000-0000-000000000001', name: '桌面访客', roomId: '1', appearance: 1 });
  s1.receive({ type: 'room', roomId: '1', ...playing, players: [{ id: 'h', connected: true, ready: true }, { id: 'g1', connected: true, ready: true }] });
  assert.equal(desktopGuest.video, false);
  assert.equal(desktopGuest.localVideoFallback, false, 'Desktop Guest with video:false must not set localVideoFallback');
  desktopGuest.dispose();

  // Browser Guest (video: true) starts with localVideoFallback false and sets it ONLY on disableVideo().
  const h2 = createHarness();
  const browserGuest = connectLanSession(h2.options({ video: true, canPlaybackVideo: true }));
  const s2 = h2.sockets[0];
  s2.open();
  s2.receive({ type: 'rooms', rooms: [{ id: '1', phase: 'menu', map: 'cyber', joinable: true, accepting: true, passwordRequired: false }] });
  browserGuest.join({ name: '网页访客', appearance: 2 });
  assert.equal(h2.sent.at(-1).video, true);
  s2.receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'g2', token: '00000000-0000-0000-0000-000000000002', name: '网页访客', roomId: '1', appearance: 2, video: true });
  s2.receive({ type: 'room', roomId: '1', ...playing, players: [{ id: 'h', connected: true, ready: true }, { id: 'g2', connected: true, ready: true }] });
  assert.equal(browserGuest.video, true);
  assert.equal(browserGuest.localVideoFallback, false);
  browserGuest.disableVideo();
  assert.equal(browserGuest.video, false);
  assert.equal(browserGuest.localVideoFallback, true);
  assert.equal(h2.sent.at(-1).type, 'video');
  assert.equal(h2.sent.at(-1).kind, 'stop');
  browserGuest.dispose();
});

test('guest non-1000 disconnect enters exponential backoff reconnect preserving resume token until recovery, rejection, cancel or 8s timeout', () => {
  assert.deepEqual(RECONNECT_BACKOFF_MS, [300, 800, 1600, 2800]);
  assert.equal(reconnectDelay(0, 8000), 300);
  assert.equal(reconnectDelay(1, 7700), 800);
  assert.equal(reconnectDelay(2, 6900), 1600);
  assert.equal(reconnectDelay(3, 5300), 2800);
  assert.equal(reconnectDelay(3, 500), 500);
  assert.equal(reconnectDelay(0, 0), null);

  // 1. Transient outage across 3 instant failures -> recovers on 4th attempt keeping resume token!
  const h = createHarness();
  const statuses = [];
  const guest = connectLanSession(h.options({ video: false, onStatus: s => statuses.push(s) }));
  const token = '11111111-1111-1111-1111-111111111111';
  h.sockets[0].open();
  h.sockets[0].receive({ type: 'rooms', rooms: [{ id: '1', phase: 'menu', map: 'cyber', joinable: true }] });
  guest.join({ name: '断线重连' });
  h.sockets[0].receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'g1', token, name: '断线重连', roomId: '1', appearance: 0 });
  h.sockets[0].receive({ type: 'room', roomId: '1', ...menu, players: [{ id: 'h', connected: true }, { id: 'g1', name: '断线重连', appearance: 0, connected: true }] });
  assert.equal(guest.hasResume, true);
  assert.ok(h.storageMap.get('emberquay.lan.session')?.includes(token));

  // Drop 1 -> schedules 300ms backoff without clearing resume.
  h.sockets[0].drop(1006);
  assert.equal(guest.reconnecting?.attempt, 1);
  assert.equal(guest.hasResume, true);
  assert.ok(h.storageMap.get('emberquay.lan.session')?.includes(token));

  h.advance(299);
  assert.equal(h.sockets.length, 1);
  h.advance(1);
  assert.equal(h.sockets.length, 2, 'attempt 1 fires at 300ms');
  // Instant failure on attempt 1 -> schedules 800ms backoff and STILL preserves resume!
  h.sockets[1].drop(1006);
  assert.equal(guest.reconnecting?.attempt, 2);
  assert.equal(guest.hasResume, true);

  h.advance(799);
  assert.equal(h.sockets.length, 2);
  h.advance(1);
  assert.equal(h.sockets.length, 3, 'attempt 2 fires at +800ms');
  h.sockets[2].drop(1006);
  assert.equal(guest.reconnecting?.attempt, 3);
  assert.equal(guest.hasResume, true);

  h.advance(1600);
  assert.equal(h.sockets.length, 4, 'attempt 3 fires at +1600ms');
  // Attempt 3 succeeds!
  h.sockets[3].open();
  assert.deepEqual(h.sent.at(-1).token, token);
  h.sockets[3].receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'g1', token, name: '断线重连', roomId: '1', appearance: 0 });
  assert.equal(guest.reconnecting, null);
  assert.equal(guest.id, 'g1');

  // 2. Explicit server rejection ('resume') clears resume token and stops reconnecting.
  h.sockets[3].drop(1006);
  h.advance(300);
  h.sockets[4].open();
  h.sockets[4].receive({ type: 'error', code: 'resume', message: '恢复凭证已失效' });
  assert.equal(guest.reconnecting, null);
  assert.equal(guest.hasResume, false);
  assert.equal(h.storageMap.get('emberquay.lan.session'), undefined);
  guest.dispose();

  // 3. cancelReconnect() aborts backoff and clears resume token.
  const h2 = createHarness();
  const g2 = connectLanSession(h2.options({ video: false }));
  h2.sockets[0].open();
  h2.sockets[0].receive({ type: 'rooms', rooms: [{ id: '1', phase: 'menu', map: 'cyber', joinable: true }] });
  g2.join({ name: '取消重连' });
  h2.sockets[0].receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'g2', token, name: '取消重连', roomId: '1', appearance: 0 });
  h2.sockets[0].drop(1006);
  assert.ok(g2.reconnecting);
  g2.cancelReconnect();
  assert.equal(g2.reconnecting, null);
  assert.equal(g2.hasResume, false);
  assert.equal(h2.storageMap.get('emberquay.lan.session'), undefined);
  h2.advance(5000);
  assert.equal(h2.sockets.length, 1, 'no more sockets opened after cancelReconnect()');
  g2.dispose();

  // 4. Exceeding 8s window times out and clears resume token.
  const h3 = createHarness();
  const g3 = connectLanSession(h3.options({ video: false }));
  h3.sockets[0].open();
  h3.sockets[0].receive({ type: 'rooms', rooms: [{ id: '1', phase: 'menu', map: 'cyber', joinable: true }] });
  g3.join({ name: '超时测试' });
  h3.sockets[0].receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'g3', token, name: '超时测试', roomId: '1', appearance: 0 });
  h3.sockets[0].drop(1006);
  // Keep dropping every retry until the 8s window elapses.
  for (const step of [300, 800, 1600, 2800]) {
    h3.advance(step);
    h3.sockets.at(-1).drop(1006);
  }
  assert.ok(g3.reconnecting, 'still within 8s window at 5500ms');
  h3.advance(RECONNECT_WINDOW_MS);
  assert.equal(g3.reconnecting, null);
  assert.equal(g3.hasResume, false);
  assert.equal(h3.storageMap.get('emberquay.lan.session'), undefined);
  g3.dispose();

  // 5. Code 1000 close clears resume immediately without entering reconnecting.
  const h4 = createHarness();
  const g4 = connectLanSession(h4.options({ video: false }));
  h4.sockets[0].open();
  h4.sockets[0].receive({ type: 'rooms', rooms: [{ id: '1', phase: 'menu', map: 'cyber', joinable: true }] });
  g4.join({ name: '主关房' });
  h4.sockets[0].receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'g4', token, name: '主关房', roomId: '1', appearance: 0 });
  h4.sockets[0].drop(1000, '房主已关闭房间');
  assert.equal(g4.reconnecting, null);
  assert.equal(g4.hasResume, false);
  assert.equal(g4.problem, '房主已关闭房间');
  g4.dispose();
});

test('openDesktopRoomSession and programmatic session methods drive host lifecycle cleanly', async () => {
  const h = createHarness();
  const owner = { session: async () => ({ url: 'http://127.0.0.1:54321', hostToken: 'secret-host-token' }) };
  const readyPromise = openDesktopRoomSession(h.options({ owner, map: 'harbor', primary: 'sniper' }));
  await Promise.resolve();
  const ws = h.sockets[0];
  ws.open();
  assert.deepEqual(h.sent[0], {
    type: 'join', protocol: LAN_INPUT_PROTOCOL, primary: 'sniper',
    roomId: '1', name: '房主', map: 'harbor', hostToken: 'secret-host-token',
  });
  ws.receive({ type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: 'h', name: '房主', roomId: '1', appearance: 0 });
  ws.receive({ type: 'room', roomId: '1', ...menu, map: 'harbor', players: [{ id: 'h', name: '房主', appearance: 0, primary: 'sniper', connected: true, ready: false }] });
  const session = await readyPromise;

  assert.equal(session.primary, 'sniper');
  session.changeMap('garden');
  assert.deepEqual(h.sent.at(-1), { type: 'map', map: 'garden' });
  session.updateProfile({ name: '大房主', appearance: 3, primary: 'rifle' });
  assert.deepEqual(h.sent.at(-1), { type: 'profile', name: '大房主', appearance: 3, primary: 'rifle' });
  assert.equal(session.primary, 'rifle');
  session.setPrimary('sniper');
  assert.deepEqual(h.sent.at(-1), { type: 'profile', primary: 'sniper' });
  session.startMatch('garden');
  assert.deepEqual(h.sent.at(-1), { type: 'start', map: 'garden' });

  ws.receive({ type: 'room', roomId: '1', ...loading, map: 'garden', matchId: 'm-1', layoutVersion: 'v-g' });
  session.confirmLayout('v-g');
  assert.deepEqual(h.sent.at(-1), { type: 'layout', map: 'garden', matchId: 'm-1', layoutVersion: 'v-g', primary: 'sniper' });

  ws.receive({ type: 'room', roomId: '1', ...playing, map: 'garden', matchId: 'm-1' });
  session.changeMap('arcade');
  assert.deepEqual(h.sent.at(-1), { type: 'changeMap', map: 'arcade', matchId: 'm-1' });
  session.returnToLobby();
  assert.deepEqual(h.sent.at(-1), { type: 'lobby', matchId: 'm-1' });

  ws.receive({ type: 'room', roomId: '1', ...playing, map: 'garden', matchId: 'm-1', phase: 'results' });
  session.returnToLobby();
  assert.deepEqual(h.sent.at(-1), { type: 'lobby' });
  session.leave();
  assert.equal(h.sent.at(-1).type, 'leave');
});

test('openDesktopRoomSession rejects cleanly on early close, fatal handshake error, or sync connect failure', async () => {
  // 1. Fatal host token rejection before room arrives must reject instead of hanging.
  const h1 = createHarness();
  const owner1 = { session: async () => ({ url: 'http://127.0.0.1:54321', hostToken: 'bad-token' }) };
  const p1 = openDesktopRoomSession(h1.options({ owner: owner1, map: 'harbor' }));
  await Promise.resolve();
  h1.sockets[0].open();
  h1.sockets[0].receive({ type: 'error', code: 'host', message: '房主会话无效，请从桌面重新连接。' });
  await assert.rejects(p1, /房主会话无效/);

  // 2. Socket closing before initial room state arrives must also reject cleanly.
  const h2 = createHarness();
  const owner2 = { session: async () => ({ url: 'http://127.0.0.1:54321', hostToken: 'tok-2' }) };
  const p2 = openDesktopRoomSession(h2.options({ owner: owner2, map: 'cyber' }));
  await Promise.resolve();
  h2.sockets[0].drop(1006, '');
  await assert.rejects(p2, /联机连接已断开/);

  // 3. Synchronous WebSocket constructor failure must reject cleanly without TDZ errors.
  const h3 = createHarness();
  const ThrowingWS = class { constructor() { throw new Error('boom-sync'); } };
  await assert.rejects(
    openDesktopRoomSession({ ...h3.options({}), WebSocketImpl: ThrowingWS }),
    /boom-sync/
  );
});
