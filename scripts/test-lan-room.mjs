import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { WebSocket } from 'ws';
import { deliver, listenRoom, startLanServer } from '../server/index.mjs';
import { createLanRoom } from '../server/lan-room.mjs';
import { createMatch } from '../server/match.mjs';
import { createRoomCore } from '../server/room-core.mjs';
import { openRoomStore } from '../server/room-store.mjs';
import { loadLanWorld } from '../server/lan-world.mjs';
import { loadLanLayout } from '../src/lan-layout.js';
import { GATE_MAPS } from './gate-maps.mjs';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { shotBloom, shotDirection } from '../src/lan-weapon.js';
import { eyeHeight, playerFits } from '../src/player-collision.js';

for (const protocol of [undefined, -1, 2, 3]) {
  test(`room rejects ${protocol === undefined ? 'f18772b' : 'mismatched'} input protocol before seating the client`, () => {
    const replies = [];
    const room = createLanRoom({ id: '1', worlds: new Map([['cyber', { layoutVersion: 'same' }]]),
      send(_socket, message) { replies.push(message); }, unicast() {}, changed() {} });
    const request = { type: 'join', roomId: '1', name: 'Guest', map: 'cyber' };
    if (protocol !== undefined) request.protocol = protocol;
    const player = room.join({}, request);
    assert.deepEqual(replies.map(m => [m.type, m.code]), [['error', 'protocol']]);
    assert.match(replies[0].message, /房主与本机版本不一致.*更新到相同版本/);
    assert.equal(player, undefined);
    assert.equal(room.summary().humans, 0);
  });
}

async function serve(t, options = {}) {
  const server = await startLanServer({ ...options, host: '127.0.0.1', port: 0 });
  t.after(server.close);
  assert.equal(server.address.address, '127.0.0.1');
  assert.ok(server.address.port > 0);
  return server;
}

function endpoint(url, path = '/ws') {
  return new URL(path, url.replace('http:', 'ws:'));
}

async function client(url) {
  const socket = new WebSocket(endpoint(url), { origin: url });
  const inbox = [];
  socket.on('message', data => inbox.push(JSON.parse(data.toString())));
  socket.on('error', () => {});
  await once(socket, 'open', { signal: AbortSignal.timeout(3000) });
  async function wait(type, predicate = () => true, timeout = 4000) {
    const signal = AbortSignal.timeout(timeout);
    for (;;) {
      const i = inbox.findIndex(msg => msg.type === type && predicate(msg));
      if (i >= 0) return inbox.splice(0, i + 1).at(-1);
      assert.equal(socket.readyState, WebSocket.OPEN, `closed while awaiting ${type}`);
      await once(socket, 'message', { signal }).catch(err => {
        throw new Error(`awaiting ${type}: ${err.message}`, { cause: err });
      });
    }
  }
  return {
    socket, wait, send: msg => socket.send(JSON.stringify(msg.type === 'join' ? { protocol: LAN_INPUT_PROTOCOL, ...msg } : msg)),
    stop: async () => {
      const closed = once(socket, 'close', { signal: AbortSignal.timeout(3000) });
      socket.terminate();
      await closed;
    },
  };
}

async function enter(peer, name, { token, roomId, map } = {}) {
  peer.send({ type: 'join', name, token, roomId, map });
  const joined = await peer.wait('joined');
  assert.ok(joined.id && joined.token);
  assert.equal(joined.roomId, roomId ?? '1');
  assert.ok(joined.name);
  return joined;
}

function recordMessages(peer) {
  const messages = [];
  peer.socket.on('message', data => messages.push(JSON.parse(data.toString())));
  return messages;
}

async function refuseUpgrade(url, path, options, status) {
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint(url, path), { ...options, handshakeTimeout: 3000 });
    socket.once('error', reject);
    socket.once('open', () => { socket.terminate(); reject(new Error('upgrade unexpectedly accepted')); });
    socket.once('unexpected-response', (_request, response) => {
      response.resume();
      socket.terminate();
      try { assert.equal(response.statusCode, status); resolve(); } catch (err) { reject(err); }
    });
  });
}

function http(url, pathname, options = {}) {
  return new Promise((resolve, reject) => {
    // One connection per probe: Node 19+ pools keep-alive sockets by default, and a
    // pooled socket closed by server.close() yields ECONNRESET instead of a fresh refusal.
    const req = request(new URL(url), { agent: false, ...options, path: pathname }, async res => {
      try {
        const chunks = [];
        for await (const chunk of res) chunks.push(chunk);
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() });
      } catch (err) { reject(err); }
    });
    req.on('error', reject);
    req.end();
  });
}

const input = (seq, overrides = {}) => ({ type: 'input', seq, active: true, forward: false, back: false,
  left: false, right: false, jump: false, crouch: false, sprint: false, fire: false, aim: false,
  yaw: 0, pitch: 0, reload: false, weapon: 'rifle', ...overrides });
const playerIn = (state, clientId) => state.players.find(({ id }) => id === clientId);
const online = (room, id) => playerIn(room, id)?.connected;
const everyoneReady = room => room.players.every(p => !p.connected || p.ready);
const listing = ({ rooms }, id) => rooms.find(room => room.id === id);
const botsIn = state => state.players.filter(p => p.kind === 'bot').map(p => p.id).sort();
const humansIn = state => state.players.filter(p => p.kind === 'human');

async function confirmLayouts(host, peers, map) {
  const { layoutVersion } = await loadLanLayout(map);
  for (const peer of peers) peer.send({ type: 'layout', map, layoutVersion });
  return host.wait('room', r => r.phase === 'lobby' && r.map === map && everyoneReady(r));
}

// Every socket is a real independent WS client; assertions are based on its own ordered messages.
for (const [i, map] of GATE_MAPS.entries()) {
  test(`LAN ${map} supports hosting, switching layouts and joining an active game`, { timeout: 15000 }, async t => {
    const { url } = await serve(t);
    const [host, guest] = await Promise.all([client(url), client(url)]);
    const previous = GATE_MAPS[(i + 1) % GATE_MAPS.length];
    const { layoutVersion } = await loadLanLayout(map);
    const owner = await enter(host, '房主', { map: previous });
    const original = await host.wait('room');
    assert.equal(original.map, previous);
    await confirmLayouts(host, [host], previous);
    host.send({ type: 'map', map });
    const changed = await host.wait('room');
    assert.equal(changed.map, map);
    assert.equal(changed.layoutVersion, layoutVersion);
    assert.notEqual(layoutVersion, original.layoutVersion);
    assert.equal(playerIn(changed, owner.id).ready, false);
    await confirmLayouts(host, [host], map);
    host.send({ type: 'start' });
    const first = await host.wait('state', s => s.tick === 0);
    assert.equal(botsIn(first).length, 6);
    const directory = await guest.wait('rooms', m => listing(m, '1').phase === 'playing');
    assert.equal(listing(directory, '1').map, map);
    const late = await enter(guest, '访客', { map: previous });
    const current = await guest.wait('room');
    assert.equal(current.map, map);
    assert.equal(current.layoutVersion, layoutVersion);
    guest.send({ type: 'layout', map, layoutVersion: original.layoutVersion });
    await guest.wait('error', e => e.code === 'layout-version');
    guest.send({ type: 'layout', map, layoutVersion });
    const joined = await guest.wait('state');
    assert.equal(joined.matchId, first.matchId);
    assert.deepEqual(botsIn(joined), botsIn(first));
    assert.deepEqual(humansIn(joined).map(p => p.id), [owner.id, late.id]);
    assert.equal((await host.wait('state', s => Boolean(playerIn(s, late.id)))).matchId, first.matchId);
  });
}

test('LAN broadcasts validated hand styles without changing room dyes or requiring the field', { timeout: 15000 }, async t => {
  const { url } = await serve(t, { botCount: 0 });
  const [host, guest] = await Promise.all([client(url), client(url)]);
  const owner = await enter(host, '房主', { map: 'cyber' });
  const other = await enter(guest, '访客');
  const lobby = await confirmLayouts(host, [host, guest], 'cyber');
  const dyes = [playerIn(lobby, owner.id).appearance, playerIn(lobby, other.id).appearance];
  host.send({ type: 'start' });
  await Promise.all([host.wait('state'), guest.wait('state')]);
  host.send(input(0, { handStyle: { id: 'luminous' } }));
  guest.send(input(0));
  const initial = await guest.wait('state', s => s.players.every(p => p.ack === 0));
  assert.ok(initial.players.every(p => !Object.hasOwn(p, 'handStyle')));
  const updates = [
    [{ handStyle: 'luminous' }, 'luminous'],
    [{ handStyle: 'unknown' }, 'luminous'],
    [{}, 'luminous'],
    [{ handStyle: 'tactical' }, 'tactical'],
    [{ handStyle: 'shadow' }, 'shadow'],
  ];
  for (const [i, [fields, style]] of updates.entries()) {
    const seq = i + 1;
    if (seq === 3) host.send(input(1, { handStyle: 'shadow' }));
    host.send(input(seq, fields));
    const state = await guest.wait('state', s => playerIn(s, owner.id)?.ack === seq);
    const a = playerIn(state, owner.id), b = playerIn(state, other.id);
    assert.equal(a.handStyle, style);
    assert.ok(!Object.hasOwn(b, 'handStyle'));
    assert.deepEqual([a.appearance, b.appearance], dyes);
  }
});

test('start requires the current local layout from each online player after joining, switching maps or reconnecting', { timeout: 15000 }, async t => {
  const { url } = await serve(t, { botCount: 0 });
  const a = await client(url);
  let b = await client(url);
  const owner = await enter(a, '房主'), guest = await enter(b, '玩家');
  const cyberLayout = loadLanLayout('cyber');
  assert.equal(loadLanLayout('cyber'), cyberLayout, 'map preparation should reuse the in-flight promise');
  const [{ layoutVersion: cyber }, { layoutVersion: harbor }] = await Promise.all([cyberLayout, loadLanLayout('harbor')]);
  const ack = (peer, map, layoutVersion) => peer.send({ type: 'layout', map, layoutVersion });
  const refusedStart = async () => {
    a.send({ type: 'start' });
    assert.match((await a.wait('error')).message, /确认.*地图/);
  };
  await a.wait('room', r => r.players.length === 2);
  await refusedStart();
  ack(a, 'cyber', cyber);
  await a.wait('room', r => playerIn(r, owner.id).ready);
  ack(b, 'cyber', 'outdated-layout');
  assert.match((await b.wait('error')).message, /地图布局版本/);
  await refusedStart();
  ack(b, 'cyber', cyber);
  await b.wait('room', everyoneReady);
  let repeats = 0;
  const countRoom = data => { if (JSON.parse(data.toString()).type === 'room') repeats++; };
  b.socket.on('message', countRoom);
  ack(b, 'cyber', cyber);
  ack(b, 'cyber', cyber);
  b.send({ type: 'unexpected' });
  await b.wait('error', e => /不支持/.test(e.message)); // Same-socket ordering makes this a barrier for the acks.
  b.socket.off('message', countRoom);
  assert.equal(repeats, 0, 'identical confirmations must not broadcast again');

  a.send({ type: 'map', map: 'harbor' });
  const changed = await b.wait('room', r => r.map === 'harbor');
  assert.ok(changed.players.every(p => p.ready === false));
  ack(b, 'cyber', cyber);
  assert.match((await b.wait('error')).message, /地图已切换/);
  await refusedStart();
  await confirmLayouts(a, [a, b], 'harbor');
  await b.stop();
  const offline = await a.wait('room', r => online(r, guest.id) === false);
  assert.equal(playerIn(offline, guest.id).ready, false);
  b = await client(url);
  assert.deepEqual(await enter(b, '玩家', { token: guest.token }), guest);
  const rejoined = await a.wait('room', r => online(r, guest.id));
  assert.equal(playerIn(rejoined, guest.id).ready, false);
  await refusedStart();
  ack(b, 'harbor', harbor);
  await a.wait('room', everyoneReady);

  a.send({ type: 'map', map: 'cyber' });
  const back = await a.wait('room', r => r.map === 'cyber');
  assert.ok(back.players.every(p => p.ready === false), 'previous per-map confirmations must not be reused');
  await refusedStart();
  await confirmLayouts(a, [a, b], 'cyber');
  a.send({ type: 'start' });
  const playing = await b.wait('room', r => r.phase === 'playing');
  assert.ok(everyoneReady(playing));
  assert.equal((await b.wait('state')).matchId, playing.matchId);
});

test('HTTP serves static files and read-only health; upgrades require bound host, same origin and /ws', { timeout: 15000 }, async t => {
  const staticRoot = await mkdtemp(join(tmpdir(), 'ember-lan-test-'));
  t.after(() => rm(staticRoot, { recursive: true, force: true }));
  await writeFile(join(staticRoot, 'index.html'), '<main>EmberQuay LAN</main>');
  await writeFile(join(staticRoot, 'game.js'), 'export default "EmberQuay";');
  await writeFile(join(staticRoot, 'footfalls.wav'), 'RIFF');
  const server = await serve(t, { staticRoot, botCount: 0 });
  const { url } = server;
  assert.match((await http(url, '/?lan=1&map=harbor')).body, /EmberQuay LAN/);
  assert.match((await http(url, '/game.js')).headers['content-type'], /^text\/javascript/);
  assert.equal((await http(url, '/footfalls.wav')).headers['content-type'], 'audio/wav');
  assert.deepEqual(JSON.parse((await http(url, '/healthz')).body), { ok: true });
  assert.deepEqual(await http(url, '/healthz', { method: 'HEAD' }).then(r => [r.status, r.body]), [200, '']);
  assert.equal((await http(url, '/healthz', { method: 'POST' })).status, 405);
  assert.equal((await http(url, '/healthz', { headers: { Host: 'other.example' } })).status, 403);
  assert.equal((await http(url, '/%2e%2e/package.json')).status, 400);
  assert.equal((await http(url, '/%5c..%5cpackage.json')).status, 400);
  assert.equal((await http(url, '/missing')).status, 404);
  await assert.rejects(startLanServer({ host: '0.0.0.0', port: 0 }), /IPv4/);
  await assert.rejects(startLanServer({ host: '203.0.113.1', port: 0 }), /公网/);
  await assert.rejects(startLanServer({ host: '127.0.0.2' }), /端口/);
  await refuseUpgrade(url, '/', { origin: url }, 404);
  await refuseUpgrade(url, '/ws', { origin: 'http://other.example' }, 403);
  await refuseUpgrade(url, '/ws', {}, 403);
  await refuseUpgrade(url, '/ws', { origin: 'http://other.example', headers: { Host: 'other.example' } }, 403);
  // The desktop app's own origin may join; look-alike origins may not.
  await refuseUpgrade(url, '/ws', { origin: 'app://ember-quay.evil' }, 403);
  await refuseUpgrade(url, '/ws', { origin: 'http://ember-quay' }, 403);
  const desktop = new WebSocket(endpoint(url), { origin: 'app://ember-quay' });
  desktop.on('error', () => {});
  await once(desktop, 'open', { signal: AbortSignal.timeout(3000) });
  desktop.terminate();
  const guest = await client(url);
  const oversized = once(guest.socket, 'close');
  guest.socket.send('x'.repeat(4097));
  assert.equal((await oversized)[0], 1009);
  const observer = await client(url);
  const stopped = once(observer.socket, 'close');
  await server.close();
  await stopped;
  await server.close();
  await assert.rejects(http(url, '/healthz'), { code: 'ECONNREFUSED' });
});

test('four-player lifecycle, host authority, reconnection, expiry and reliable results', { timeout: 22000 }, async t => {
  const { url } = await serve(t, { seconds: 2, botCount: 0, reconnectMs: 1000 });
  let a = await client(url);
  const [b, c, d, spare] = await Promise.all(Array.from({ length: 4 }, () => client(url)));
  spare.socket.send('{bad json');
  assert.match((await spare.wait('error')).message, /JSON/);
  spare.socket.send(Buffer.from('{"type":"join","name":"二进制"}'));
  assert.match((await spare.wait('error')).message, /JSON/);
  spare.send({ type: 'start' });
  assert.match((await spare.wait('error')).message, /加入/);
  spare.send({ type: 'join', name: ' ' });
  assert.match((await spare.wait('error')).message, /昵称/);
  spare.send({ type: 'join', name: '房主', map: 'untrusted' });
  assert.match((await spare.wait('error')).message, /地图无效/);
  const owner = await enter(a, ' 房主 ');
  const lobby = await a.wait('room');
  assert.equal(owner.name, '房主');
  const members = lobby.players.map(({ id, name, connected, ready }) => ({ id, name, connected, ready }));
  assert.deepEqual({ ...lobby, players: members }, { type: 'room', roomId: '1', botCount: 0, botDifficulty: 'standard', tickRate: 60, phase: 'lobby', hostId: owner.id, map: 'cyber',
    players: [{ id: owner.id, name: '房主', connected: true, ready: false }], matchId: null, layoutVersion: lobby.layoutVersion });
  assert.ok(lobby.layoutVersion);
  a.send({ type: 'start' });
  assert.match((await a.wait('error')).message, /确认.*地图/);
  a.send({ type: 'lobby' });
  assert.match((await a.wait('error')).message, /结算/);
  const guest = await enter(b, '玩家乙');
  const leaving = await enter(c, '玩家丙');
  const reloading = await enter(d, '玩家丁');
  const full = await a.wait('room', r => r.players.length === 4);
  assert.ok(full.players.every(p => p.connected));
  spare.send({ type: 'join', name: '第五人' });
  assert.match((await spare.wait('error')).message, /已满/);
  spare.send({ type: 'join', name: '冒用', token: owner.token });
  assert.match((await spare.wait('error')).message, /仍在线/);
  for (const action of [{ type: 'map', map: 'harbor' }, { type: 'start' }, { type: 'lobby' }]) {
    b.send(action);
    assert.match((await b.wait('error')).message, /房主/);
  }
  a.send({ type: 'map', map: 'untrusted' });
  assert.match((await a.wait('error')).message, /地图无效/);
  a.send({ type: 'map', map: 'harbor' });
  const harbor = await b.wait('room', r => r.map === 'harbor');
  assert.notEqual(harbor.layoutVersion, lobby.layoutVersion);
  await a.stop();
  assert.equal((await b.wait('room', r => online(r, owner.id) === false)).hostId, owner.id);
  a = await client(url);
  assert.deepEqual(await enter(a, '房主', { token: owner.token }), owner);
  const updated = await b.wait('room', r => online(r, owner.id));
  assert.equal(updated.hostId, owner.id);
  assert.equal(updated.map, 'harbor');

  // A lobby reservation cannot create a simulated player before it resumes and confirms the layout.
  await d.stop();
  assert.equal(online(await a.wait('room', r => online(r, reloading.id) === false), reloading.id), false);
  await confirmLayouts(a, [a, b, c], 'harbor');
  a.send({ type: 'start' });
  const [hostRoom, guestRoom] = await Promise.all([a, b].map(p => p.wait('room', r => r.phase === 'playing')));
  assert.deepEqual(hostRoom, guestRoom);
  assert.equal(hostRoom.map, 'harbor');
  assert.equal(hostRoom.layoutVersion, harbor.layoutVersion);
  const activeIds = [owner.id, guest.id, leaving.id];
  assert.deepEqual(hostRoom.players.filter(p => p.connected).map(p => p.id), activeIds);
  assert.ok(hostRoom.matchId);
  const initial = await b.wait('state', s => s.tick === 0);
  assert.equal(initial.matchId, hostRoom.matchId);
  assert.deepEqual(initial.players.map(p => p.id), activeIds);
  assert.equal(initial.time, 2);
  assert.equal(initial.over, false);
  a.send({ type: 'map', map: 'cyber' });
  assert.match((await a.wait('error')).message, /大厅/);
  b.send(input(0, { forward: 'false' }));
  assert.match((await b.wait('error')).message, /无效/);
  c.send({ type: 'leave' });
  await b.wait('room', r => !playerIn(r, leaving.id));
  const fewer = await b.wait('state', s => !playerIn(s, leaving.id));
  assert.equal(fewer.players.length, 2);
  a.send({ type: 'leave' });
  assert.equal((await b.wait('room', r => r.phase === 'playing' && !playerIn(r, owner.id))).hostId, guest.id);
  const alone = await b.wait('state', s => s.players.length === 1 && !s.over);
  assert.ok(alone.time < initial.time);
  const final = await b.wait('state', s => s.over);
  assert.equal(final.time, 0);
  assert.ok(final.tick > alone.tick);
  assert.deepEqual(final.players.map(p => p.id), [guest.id]);
  assert.equal((await b.wait('room', r => r.phase === 'results')).matchId, final.matchId);
  const results = await spare.wait('rooms', m => listing(m, '1').phase === 'results');
  assert.equal(listing(results, '1').humans, 1);
  for (const gone of [owner, leaving, reloading]) {
    spare.send({ type: 'join', token: gone.token });
    assert.match((await spare.wait('error')).message, /失效/);
  }
  const replacement = await enter(spare, '结算游客');
  await spare.wait('room', r => r.phase === 'results');
  assert.deepEqual(await spare.wait('state'), final);
  await b.stop();
  assert.equal((await spare.wait('room', r => online(r, guest.id) === false)).hostId, guest.id);
  const guestReload = await client(url);
  assert.deepEqual(await enter(guestReload, '玩家乙', { token: guest.token }), guest);
  assert.equal((await guestReload.wait('room', r => r.phase === 'results')).hostId, guest.id);
  assert.deepEqual(await guestReload.wait('state'), final);
  guestReload.send({ type: 'lobby' });
  assert.equal((await spare.wait('room', r => r.phase === 'lobby')).matchId, null);
  guestReload.send({ type: 'leave' });
  assert.equal((await spare.wait('room', r => !playerIn(r, guest.id))).hostId, replacement.id);
});

test('an offline lobby host reserves the room until the configured expiry and then transfers ownership', { timeout: 10000 }, async t => {
  const { url } = await serve(t, { botCount: 0, reconnectMs: 600 });
  const [a, b, late] = await Promise.all(Array.from({ length: 3 }, () => client(url)));
  const owner = await enter(a, '原房主');
  const guest = await enter(b, '新房主');
  await a.stop();
  assert.equal((await b.wait('room', r => online(r, owner.id) === false)).hostId, owner.id);
  const offlineAt = performance.now();
  assert.equal((await b.wait('room', r => !playerIn(r, owner.id), 10000)).hostId, guest.id);
  assert.ok(performance.now() - offlineAt >= 500);
  late.send({ type: 'join', name: '原房主', token: owner.token });
  assert.match((await late.wait('error')).message, /失效/);
});

test('discovery lists only two fixed rooms, with isolated maps, host commands and live clocks', { timeout: 15000 }, async t => {
  const { url } = await serve(t, { seconds: 20, botCount: 0 });
  const [observer, a, b] = await Promise.all(Array.from({ length: 3 }, () => client(url)));
  const empty = await observer.wait('rooms');
  assert.deepEqual(empty.rooms.map(r => r.id).sort(), ['1', '2']);
  for (const room of empty.rooms) {
    assert.ok(GATE_MAPS.includes(room.map));
    assert.deepEqual(room, { id: room.id, phase: 'empty', hostName: null, map: room.map,
      time: null, humans: 0, maxPlayers: 4, botCount: 0, botDifficulty: 'standard', joinable: true });
  }
  observer.send({ type: 'join', roomId: '3', name: '第三房' });
  assert.match((await observer.wait('error')).message, /房间|对局/);

  const hostA = await enter(a, '同房名', { roomId: '1', map: 'cyber' });
  const hostB = await enter(b, '同房名', { roomId: '2', map: 'harbor' });
  assert.equal(hostA.name, hostB.name, 'nickname uniqueness is scoped to one room');
  const [lobbyA, lobbyB] = await Promise.all([
    confirmLayouts(a, [a], 'cyber'), confirmLayouts(b, [b], 'harbor'),
  ]);
  assert.equal(lobbyA.roomId, '1');
  assert.equal(lobbyA.hostId, hostA.id);
  assert.equal(lobbyB.roomId, '2');
  assert.equal(lobbyB.hostId, hostB.id);
  assert.notEqual(lobbyA.layoutVersion, lobbyB.layoutVersion);
  const seenA = recordMessages(a), seenB = recordMessages(b);
  a.send({ type: 'start' });
  const playingA = await a.wait('room', r => r.phase === 'playing');
  const initialA = await a.wait('state', s => s.tick === 0);
  assert.deepEqual(initialA.players.map(p => p.id), [hostA.id]);
  const before = await observer.wait('rooms', m => listing(m, '1').phase === 'playing' && listing(m, '2').phase === 'lobby');
  assert.equal(listing(before, '1').map, 'cyber');
  assert.equal(listing(before, '1').hostName, hostA.name);
  assert.equal(listing(before, '1').humans, 1);
  assert.equal(listing(before, '1').joinable, true);
  assert.ok(listing(before, '1').time > 0);
  assert.equal(listing(before, '2').time, null);

  a.send({ type: 'join', roomId: '2', name: '跨房' });
  await a.wait('error');
  // Both commands would be valid if routed to room 2; the socket belongs to room 1.
  for (const action of [{ type: 'map', roomId: '2', map: 'cyber' }, { type: 'start', roomId: '2' }]) {
    a.send(action);
    await a.wait('error');
  }
  b.send({ type: 'unexpected' });
  await b.wait('error', e => /不支持/.test(e.message));
  assert.ok(seenB.every(m => m.type !== 'state' && (m.type !== 'room' || m.map === 'harbor')));

  b.send({ type: 'start' });
  const playingB = await b.wait('room', r => r.phase === 'playing');
  const initialB = await b.wait('state', s => s.tick === 0);
  assert.equal(playingB.map, 'harbor');
  assert.notEqual(playingB.matchId, playingA.matchId);
  assert.deepEqual(initialB.players.map(p => p.id), [hostB.id]);
  const both = await observer.wait('rooms', m => m.rooms.every(r => r.phase === 'playing'));
  assert.deepEqual(both.rooms.map(r => r.id).sort(), ['1', '2']);
  assert.ok(both.rooms.every(r => Number.isFinite(r.time) && r.time > 0));
  const later = await observer.wait('rooms', m => m.rooms.every(r => r.phase === 'playing' && r.time < listing(both, r.id).time));
  assert.deepEqual(later.rooms.map(r => [r.id, r.map, r.humans]).sort(), [['1', 'cyber', 1], ['2', 'harbor', 1]]);
  await Promise.all([[a, initialA], [b, initialB]].map(([peer, initial]) => peer.wait('state', s => s.tick > initial.tick)));
  for (const [messages, room] of [[seenA, playingA], [seenB, playingB]]) {
    assert.ok(messages.some(m => m.type === 'state'));
    assert.ok(messages.every(m => m.type !== 'room' || m.roomId === room.roomId), 'room broadcast crossed rooms');
    assert.ok(messages.every(m => m.type !== 'state' || m.matchId === room.matchId), 'state broadcast crossed rooms');
  }
});

test('production starts with one human and six bots; late joins check layout and only humans fill slots', { timeout: 15000 }, async t => {
  const { url } = await serve(t, { seconds: 30, winScore: 100 }); // Deliberately use the production bot count and match factory.
  const [host, late, third, fourth] = await Promise.all(Array.from({ length: 4 }, () => client(url)));
  assert.deepEqual((await host.wait('rooms')).rooms.map(r => r.botCount), [6, 6]);
  const owner = await enter(host, ' 同名 ', { roomId: '2', map: 'harbor' });
  assert.equal(owner.name, '同名');
  const lobby = await confirmLayouts(host, [host], 'harbor');
  assert.equal(lobby.botCount, 6);
  host.send({ type: 'start' });
  const room = await host.wait('room', r => r.phase === 'playing');
  const initial = await host.wait('state', s => s.tick === 0);
  const botIds = botsIn(initial);
  assert.equal(initial.matchId, room.matchId);
  assert.equal(new Set(botIds).size, 6);
  assert.deepEqual(humansIn(initial).map(p => p.id), [owner.id]);
  assert.equal(initial.players.length, 7);
  assert.ok(initial.players.every(p => Number.isFinite(p.appearance)));
  const before = await host.wait('state', s => s.tick >= 3);

  const frames = recordMessages(late);
  const newcomer = await enter(late, '同名', { roomId: '2', map: 'cyber' });
  assert.equal(newcomer.name, '同名#2');
  const awaiting = await late.wait('room', r => r.phase === 'playing');
  assert.equal(awaiting.matchId, room.matchId);
  assert.equal(awaiting.map, 'harbor');
  const { layoutVersion } = await loadLanLayout('harbor');
  late.send({ type: 'layout', map: 'cyber', layoutVersion });
  await late.wait('error', e => e.code === 'layout-map');
  late.send({ type: 'layout', map: 'harbor', layoutVersion: 'outdated-layout' });
  await late.wait('error', e => e.code === 'layout-version');
  const pending = await host.wait('state', s => s.tick >= before.tick + 4);
  assert.deepEqual(humansIn(pending).map(p => p.id), [owner.id], 'layout-pending join was injected into the match');
  assert.deepEqual(botsIn(pending), botIds);
  assert.ok(pending.time < before.time);
  late.send({ type: 'unexpected' });
  await late.wait('error'); // Barrier on the pending socket before testing its first allowed snapshot.
  assert.ok(frames.every(m => m.type !== 'state'), 'layout-pending socket received game state');

  const layout = { type: 'layout', map: 'harbor', layoutVersion };
  late.send(layout);
  const admitted = await late.wait('state');
  assert.equal(admitted.matchId, room.matchId);
  assert.ok(admitted.tick >= pending.tick && admitted.time <= pending.time && !admitted.over);
  assert.deepEqual(botsIn(admitted), botIds);
  assert.deepEqual(new Set(humansIn(admitted).map(p => p.id)), new Set([owner.id, newcomer.id]));
  assert.equal(playerIn(admitted, newcomer.id).name, newcomer.name);
  const hostView = await host.wait('state', s => Boolean(playerIn(s, newcomer.id)));
  assert.equal(hostView.matchId, admitted.matchId);
  assert.ok(hostView.tick >= pending.tick);
  assert.deepEqual(botsIn(hostView), botIds);

  const member3 = await enter(third, '同名', { roomId: '2' });
  const member4 = await enter(fourth, '第四人', { roomId: '2' });
  assert.equal(member3.name, '同名#3');
  third.send(layout);
  fourth.send(layout);
  const full = await host.wait('state', s => humansIn(s).length === 4);
  assert.deepEqual(new Set(humansIn(full).map(p => p.id)), new Set([owner.id, newcomer.id, member3.id, member4.id]));
  assert.equal(full.players.length, 10);
  assert.deepEqual(botsIn(full), botIds);
  assert.equal(full.matchId, initial.matchId);
  assert.ok(full.tick >= admitted.tick && full.time <= admitted.time);
  const spare = await client(url);
  const directory = listing(await spare.wait('rooms'), '2');
  assert.equal(directory.humans, 4);
  assert.equal(directory.botCount, 6);
  assert.equal(directory.maxPlayers, 4);
  assert.equal(directory.joinable, false);
  spare.send({ type: 'join', roomId: '2', name: '第五人' });
  assert.match((await spare.wait('error')).message, /已满/);
});

// Independent loopback servers can share the eight-second wait.
describe('airborne reconnect', { concurrency: true }, () => {
  for (const map of GATE_MAPS) {
    test(`${map}: active disconnect freezes an airborne player, permits room-bound resume and expires after eight seconds`,
      { timeout: 20000 }, t => airborneReconnect(t, map));
  }
});

async function airborneReconnect(t, map) {
  // Fix the spawn draw to use the district's default starting lane.
  const { url } = await serve(t, { seconds: 30, botCount: 0, random: () => 0 });
  let a = await client(url);
  const b = await client(url);
  const owner = await enter(a, '断线房主', { roomId: '2', map });
  const guest = await enter(b, '留在对局', { roomId: '2' });
  const ready = await confirmLayouts(a, [a, b], map);
  a.send({ type: 'start' });
  const playing = await b.wait('room', r => r.phase === 'playing');
  await b.wait('state', s => s.tick === 0);
  a.send(input(100, { jump: true, forward: true }));
  await b.wait('state', s => playerIn(s, owner.id).y > .08);
  await a.stop();
  await b.wait('room', r => online(r, owner.id) === false);
  const suspended = await b.wait('state');
  const parked = playerIn(suspended, owner.id);
  assert.ok(parked && parked.y > 0, 'the dropped actor should still be present and airborne');
  if (parked.connected !== undefined) assert.equal(parked.connected, false);
  const pose = ({ x, y, z, yaw, pitch }) => [x, y, z, yaw, pitch];
  const later = await b.wait('state', s => s.tick >= suspended.tick + 9);
  assert.deepEqual(pose(playerIn(later, owner.id)), pose(parked), 'held inputs and airborne momentum must stop on disconnect');
  assert.equal(later.matchId, playing.matchId);
  assert.ok(later.time < suspended.time && !later.over);

  a = await client(url);
  const frames = recordMessages(a);
  a.send({ type: 'join', roomId: '1', token: owner.token });
  assert.match((await a.wait('error')).message, /失效|无效|房间/);
  assert.deepEqual(await enter(a, undefined, { roomId: '2', token: owner.token }), owner);
  assert.equal((await a.wait('room', r => r.phase === 'playing')).matchId, playing.matchId);
  a.send({ type: 'layout', map: map === 'cyber' ? 'harbor' : 'cyber', layoutVersion: ready.layoutVersion });
  await a.wait('error', e => e.code === 'layout-map');
  assert.ok(frames.every(m => m.type !== 'state'), 'resume must also confirm the current local layout');
  a.send({ type: 'layout', map, layoutVersion: ready.layoutVersion });
  const resumed = await a.wait('state');
  const restored = playerIn(resumed, owner.id);
  assert.equal(resumed.matchId, playing.matchId);
  assert.ok(resumed.tick >= later.tick && resumed.time <= later.time);
  assert.equal(restored.name, parked.name);
  assert.equal(restored.appearance, parked.appearance);
  assert.equal(restored.ammo, parked.ammo);
  assert.equal(restored.staged, true);
  if (restored.connected !== undefined) assert.equal(restored.connected, true);
  a.send(input(1, { yaw: 1.25 })); // A new connection restarts input sequence numbers.
  await b.wait('state', s => playerIn(s, owner.id)?.yaw === 1.25);

  const offlineAt = performance.now();
  await a.stop();
  await b.wait('room', r => online(r, owner.id) === false);
  const expired = await b.wait('room', r => !playerIn(r, owner.id), 10000);
  assert.ok(performance.now() - offlineAt >= 7900);
  assert.equal(expired.hostId, guest.id);
  assert.equal(expired.matchId, playing.matchId);
  const remaining = await b.wait('state', s => !playerIn(s, owner.id));
  assert.deepEqual(humansIn(remaining).map(p => p.id), [guest.id]);
  assert.ok(remaining.tick > resumed.tick && !remaining.over);
  const retry = await client(url);
  retry.send({ type: 'join', roomId: '2', token: owner.token });
  assert.match((await retry.wait('error')).message, /失效/);
}

test('an unconfirmed reconnect receives the final scoreboard but not live gameplay frames', { timeout: 10000 }, async t => {
  const { url } = await serve(t, { seconds: 1, botCount: 0 });
  const host = await client(url);
  const guest = await client(url);
  await enter(host, '结算房主');
  const identity = await enter(guest, '结算前重连');
  await confirmLayouts(host, [host, guest], 'cyber');
  host.send({ type: 'start' });
  const opening = await guest.wait('state', frame => !frame.over);
  await guest.stop();
  await host.wait('room', room => !online(room, identity.id));
  const returning = await client(url);
  const frames = recordMessages(returning);
  await enter(returning, undefined, { token: identity.token });
  const pending = await returning.wait('room', room => room.phase === 'playing');
  assert.equal(playerIn(pending, identity.id).ready, false);
  const result = await host.wait('state', frame => frame.over);
  await returning.wait('room', room => room.phase === 'results');
  assert.deepEqual(frames.filter(frame => frame.type === 'state'), [result]);
  assert.equal(result.matchId, opening.matchId);
  assert.ok(playerIn(result, identity.id));
});

test('a stalled pump catches up with 60 Hz steps and publishes all intermediate states', { timeout: 10000 }, async t => {
  const stall = new Int32Array(new SharedArrayBuffer(4));
  let calls = 0;
  const { url } = await serve(t, { seconds: 0.4, botCount: 0, makeMatch(world, options) {
    const match = createMatch(world, options);
    return { ...match, step(dt) {
      assert.equal(dt, 1 / 60);
      if (++calls === 1) Atomics.wait(stall, 0, 0, 190);
      match.step(dt);
    } };
  } });
  const [a, b] = await Promise.all(Array.from({ length: 2 }, () => client(url)));
  await enter(a, '主机');
  await enter(b, '访客');
  await confirmLayouts(a, [a, b], 'cyber');
  a.send({ type: 'start' });
  let state = await b.wait('state');
  assert.equal(state.tick, 0);
  const gaps = [];
  while (!state.over) {
    const next = await b.wait('state');
    gaps.push(next.tick - state.tick);
    state = next;
  }
  assert.equal(state.tick, 24);
  assert.equal(calls, 24);
  assert.deepEqual(gaps, Array(24).fill(1));
});

test('a WebSocket knife stab produces a heavy shot and rejects non-boolean heavy input', { timeout: 5000 }, async t => {
  const { url } = await serve(t, { botCount: 0 });
  const peer = await client(url);
  const { id } = await enter(peer, '刀具测试');
  await confirmLayouts(peer, [peer], 'cyber');
  peer.send({ type: 'start' });
  assert.equal(playerIn(await peer.wait('state'), id).ack, -1);
  peer.send(input(0, { weapon: 'knife' }));
  await peer.wait('state', s => {
    const p = playerIn(s, id);
    return p.ack === 0 && p.weapon === 'knife' && p.equipFor === 0;
  });

  peer.send(input(1, { weapon: 'knife', heavy: 'true' }));
  assert.match((await peer.wait('error')).message, /无效的游戏输入/);
  peer.send(input(1, { weapon: 'knife', heavy: true }));
  peer.send(input(2, { weapon: 'knife', heavy: false }));
  const state = await peer.wait('state', s => s.events.some(e => e.type === 'shot'));
  const shot = state.events.find(e => e.type === 'shot');
  assert.deepEqual([shot.shooter, shot.weapon, shot.heavy, playerIn(state, id).ack], [id, 'knife', true, 2]);
});

function twoPoses(world, blocked) {
  const sites = world.spawnPoints.filter(p => playerFits(world, p.x, 0, p.z));
  // Player IDs seed spread independently of room.random. Avoid grazing a wall
  // edge by checking the first shot's center and extremes, not just its axis.
  const spread = shotBloom({ precision: false, aim: false, moving: 0, burst: 1, grounded: true });
  const offsets = [0, -spread, spread];
  for (const a of sites) for (const b of sites) {
    const x = b.x-a.x, z = b.z-a.z, distance = Math.hypot(x, z);
    if (distance < 4 || distance > 24) continue;
    const origin = { x: a.x, y: eyeHeight(), z: a.z }, yaw = Math.atan2(-x, -z);
    if (offsets.every(dx => offsets.every(dy =>
      Boolean(world.impact(origin, shotDirection(yaw, 0, dx, dy), distance)) === blocked))) {
      return [{ ...a, yaw }, b];
    }
  }
  assert.fail(`No ${blocked ? 'blocked' : 'clear'} real spawn pair in ${world.layoutVersion}`);
}

// Keep the original Harbor -> Cyber switch. On every additional layout run both
// scenarios in the same room, including the final score-limited rematch.
describe('networked rounds', { concurrency: true }, () => {
  for (const clearMap of GATE_MAPS.filter(id => id !== 'harbor')) {
    const blockedMap = clearMap === 'cyber' ? 'harbor' : clearMap;
    const label = clearMap === 'cyber' ? 'Harbor and Cyber layouts' : `${clearMap} spawn pairs`;
    test(`real ${label} drive networked wall hits, damage, respawn and sequenced movement`, { timeout: 15000 },
      t => networkRounds(t, blockedMap, clearMap));
  }
});

async function networkRounds(t, blockedMap, clearMap) {
  const covered = await loadLanWorld(blockedMap), open = await loadLanWorld(clearMap);
  const blockedPoses = twoPoses(covered, true), clearPoses = twoPoses(open, false);
  let blocked = true, scoreEndsRound = false;
  // A wall stops the first shot even during protection. A clear round needs
  // 1.25 s of spawn protection, 2.18 s to respawn, then time to move.
  const { url } = await serve(t, { botCount: 0, random: () => 0, matchOptions: () => ({
    initialSpawns: blocked ? blockedPoses : clearPoses, seconds: blocked ? 1.4 : 4,
    winScore: scoreEndsRound ? 1 : undefined,
  }) });
  const [a, b] = await Promise.all(Array.from({ length: 2 }, () => client(url)));
  const shooter = await enter(a, '测试甲'), target = await enter(b, '测试乙');
  const rounds = [];
  for (const map of [blockedMap, clearMap]) {
    if (blocked || map !== blockedMap) {
      a.send({ type: 'map', map });
      const lobby = await b.wait('room', r => r.phase === 'lobby' && r.map === map);
      assert.equal(lobby.layoutVersion, (blocked ? covered : open).layoutVersion);
    }
    await confirmLayouts(a, [a, b], map);
    a.send({ type: 'start' });
    const playing = await b.wait('room', r => r.phase === 'playing');
    rounds.push(playing.matchId);
    const initial = await b.wait('state', s => s.tick === 0);
    const [origin, destination] = blocked ? blockedPoses : clearPoses;
    assert.equal(playerIn(initial, shooter.id).x, origin.x);
    assert.equal(playerIn(initial, target.id).z, destination.z);
    b.send(input(0, {yaw: destination.yaw}));
    await b.wait('state', s => {
      const p = playerIn(s, target.id);
      return !p.staged && (blocked || p.shield === 0);
    });
    a.send(input(100, { yaw: origin.yaw, fire: true, x: 9999, hp: 1, kills: 999, id: target.id }));
    a.send(input(101, { yaw: origin.yaw }));
    a.send(input(100, { yaw: origin.yaw, fire: true }));
    const fired = await b.wait('state', s => s.events.some(e => e.type === 'shot' && e.shooter === shooter.id));
    const shot = fired.events.find(e => e.type === 'shot');
    assert.ok(fired.events.every(event => event.tick === fired.tick), 'events use their simulation tick');
    assert.equal(playerIn(fired, shooter.id).ammo, 29);
    assert.equal(playerIn(fired, shooter.id).hp, 100);
    assert.equal(playerIn(fired, shooter.id).x, origin.x);
    if (blocked) {
      assert.ok(shot.wall?.length === 3);
      assert.equal(shot.hit, null);
      assert.equal(playerIn(fired, target.id).hp, 100);
    } else {
      assert.equal(shot.hit, target.id);
      assert.equal(shot.head, true);
      assert.equal(playerIn(fired, target.id).hp, 0);
      assert.equal(playerIn(fired, shooter.id).kills, 1);
      assert.equal(playerIn(fired, target.id).deaths, 1);
      assert.equal(fired.events.filter(e => e.type === 'kill').length, 1);
      const respawned = await b.wait('state', s => playerIn(s, target.id).alive);
      assert.equal(playerIn(respawned, target.id).hp, 100);
      assert.ok(respawned.events.some(e => e.type === 'spawn' && e.id === target.id));
      const before = playerIn(respawned, shooter.id);
      // Move toward the original open firing lane; stale messages cannot rotate or refire.
      a.send(input(102, { yaw: origin.yaw, forward: true }));
      a.send(input(101, { yaw: origin.yaw+1, fire: true }));
      const moved = await b.wait('state', s => {
        const p = playerIn(s, shooter.id);
        return Math.hypot(p.x-before.x, p.z-before.z) > .15;
      });
      const p = playerIn(moved, shooter.id);
      assert.ok(Math.abs(p.yaw-before.yaw) < 1e-8);
      assert.ok(playerFits(open, p.x, p.y, p.z, p.crouch));
    }
    const final = await b.wait('state', s => s.over);
    assert.equal(final.matchId, playing.matchId);
    assert.equal(playerIn(final, shooter.id).ammo, 29);
    assert.equal(playerIn(final, shooter.id).kills, Number(!blocked));
    assert.equal((await a.wait('room', r => r.phase === 'results')).map, map);
    a.send({ type: 'lobby' });
    const lobby = await b.wait('room', r => r.phase === 'lobby');
    assert.ok(lobby.players.every(p => p.ready === false), 'players in the previous results screen are not yet ready');
    blocked = false;
  }
  assert.notEqual(rounds[0], rounds[1]);

  // A score limit can end the round in the same tick as the shot. Catch-up must
  // replay that terminal snapshot with its events, not drain them a second time.
  scoreEndsRound = true;
  a.send({ type: 'start' });
  assert.match((await a.wait('error')).message, /确认.*地图/);
  await confirmLayouts(a, [a, b], clearMap);
  a.send({ type: 'start' });
  const scoreRound = await b.wait('room', r => r.phase === 'playing');
  await b.wait('state', s => s.tick === 0);
  const [aPose, bPose] = clearPoses;
  a.send(input(0, {yaw: aPose.yaw}));
  b.send(input(0, {yaw: bPose.yaw}));
  await b.wait('state', s => !playerIn(s, target.id).staged && playerIn(s, target.id).shield === 0);
  a.send(input(1, { yaw: aPose.yaw, fire: true }));
  a.send(input(2, { yaw: aPose.yaw }));
  const terminal = await b.wait('state', s => s.over);
  assert.equal(terminal.matchId, scoreRound.matchId);
  assert.ok(terminal.time > 0);
  assert.deepEqual(terminal.events.map(e => e.type), ['shot', 'kill']);
  assert.equal((await b.wait('room', r => r.phase === 'results')).matchId, terminal.matchId);
  const late = await client(url);
  await enter(late, '终局游客');
  await late.wait('room', r => r.phase === 'results');
  assert.deepEqual(await late.wait('state'), terminal);
}

test('/healthz keeps exact {"ok":true} body and emits X-Ember-Room-Mode for legacy and desktop servers', { timeout: 10000 }, async t => {
  const legacy = await serve(t, { botCount: 0 });
  const legacyRes = await http(legacy.url, '/healthz');
  assert.equal(legacyRes.status, 200);
  assert.equal(legacyRes.body, '{"ok":true}');
  assert.equal(legacyRes.headers['x-ember-room-mode'], 'legacy');

  const core = await createRoomCore({ desktop: true, botCount: 0, unicast: deliver });
  t.after(core.close);
  const desktopListener = await listenRoom(core, { host: '127.0.0.1', port: 0 });
  t.after(desktopListener.close);
  const desktopRes = await http(desktopListener.url, '/healthz');
  assert.equal(desktopRes.status, 200);
  assert.equal(desktopRes.body, '{"ok":true}');
  assert.equal(desktopRes.headers['x-ember-room-mode'], 'desktop');
});

test('desktop room supports playing-phase lobby with matchId settlement, owner menu map sync, primary spawn weapon, and menu profile edits', { timeout: 10000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ember-phase1-room-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = openRoomStore(dir, { info() {}, warn() {}, error() {} });
  const worlds = new Map([
    ['cyber', await loadLanWorld('cyber')],
    ['harbor', await loadLanWorld('harbor')],
    ['garden', await loadLanWorld('garden')],
  ]);
  let at = 0;
  const room = createLanRoom({
    id: '1', desktop: true, store, worlds, seconds: 60, winScore: 30, botCount: 0, reconnectMs: 8000,
    now: () => at, makeMatch: createMatch, random: () => 0,
    send: (s, msg) => s.push(structuredClone(msg)),
    unicast: (s, data) => s.push(JSON.parse(data)),
    changed() {},
  });
  const joinSeat = (fields, owner = false) => {
    const inbox = [];
    inbox.close = () => { inbox.closed = true; };
    const player = room.join(inbox, { protocol: LAN_INPUT_PROTOCOL, ...fields }, { owner, address: '127.0.0.1' });
    const last = type => inbox.findLast(m => m.type === type);
    return { player, inbox, last, send: msg => room.receive(player, msg) };
  };

  // Invalid primary is rejected on join.
  const bad = joinSeat({ name: 'Bad', primary: 'rocket' }, false);
  assert.equal(bad.player, undefined);
  assert.match(bad.last('error').message, /主武器/);

  // Owner joins with harbor + sniper, disconnects, then reconnects in menu with garden -> map updates!
  const host1 = joinSeat({ name: '房主', map: 'harbor', primary: 'sniper' }, true);
  assert.equal(host1.last('room').map, 'harbor');
  assert.equal(host1.last('room').players[0].primary, 'sniper');
  room.disconnect(host1.player, false);
  const host = joinSeat({ name: '房主', map: 'garden' }, true);
  assert.equal(host.player.id, host1.player.id);
  assert.equal(host.last('room').map, 'garden', 'owner reconnect in menu must sync new map');
  assert.equal(host.last('room').players[0].primary, 'sniper');

  // Guest joins in menu, edits name/appearance/primary via profile message without reconnecting.
  const guest = joinSeat({ name: '朋友甲', appearance: 0 }, false);
  assert.equal(guest.last('room').players.find(p => p.id === guest.player.id).primary, 'rifle');
  guest.send({ type: 'profile', name: '狙击手', appearance: 2, primary: 'sniper' });
  const afterProfile = host.last('room');
  const guestEntry = afterProfile.players.find(p => p.id === guest.player.id);
  assert.equal(guestEntry.name, '狙击手');
  assert.equal(guestEntry.appearance, 2);
  assert.equal(guestEntry.primary, 'sniper');
  assert.equal(guest.player.profile.name, '狙击手');
  assert.equal(guest.player.profile.appearance, 2);

  // Start match; confirm layouts (host switches to rifle via layout, guest keeps sniper).
  host.send({ type: 'start', map: 'garden' });
  const loading = host.last('room');
  assert.equal(loading.phase, 'loading');
  guest.send({ type: 'layout', map: 'garden', matchId: loading.matchId, layoutVersion: loading.layoutVersion });
  host.send({ type: 'layout', map: 'garden', matchId: loading.matchId, layoutVersion: loading.layoutVersion, primary: 'rifle' });
  const firstState = guest.last('state');
  assert.equal(firstState.players.find(p => p.id === host.player.id).weapon, 'rifle');
  assert.equal(firstState.players.find(p => p.id === host.player.id).primary, 'rifle');
  assert.equal(firstState.players.find(p => p.id === guest.player.id).weapon, 'sniper');
  assert.equal(firstState.players.find(p => p.id === guest.player.id).primary, 'sniper');

  // Profile edit during playing is rejected.
  guest.send({ type: 'profile', name: '不可改' });
  assert.match(guest.last('error').message, /等待区/);

  // Owner reconnect during playing must NOT overwrite active match map.
  const hostRe = joinSeat({ name: '房主', map: 'cyber' }, true);
  assert.equal(hostRe.last('room').map, 'garden');
  assert.equal(hostRe.last('room').phase, 'playing');

  // Activate guest so non-winning settlement counts 1 game, 0 wins on playing -> lobby.
  guest.send(input(1, { matchId: loading.matchId, active: true, weapon: 'sniper' }));
  at += 20;
  room.step(at);

  // Stale or missing matchId for playing-phase lobby is rejected with code 'match'.
  for (const staleId of [undefined, 'stale-match-id']) {
    hostRe.send({ type: 'lobby', matchId: staleId });
    assert.equal(hostRe.last('error').code, 'match');
  }
  assert.equal(room.summary().phase, 'playing');

  // Valid matchId settles non-winning stats and resets to menu.
  hostRe.send({ type: 'lobby', matchId: loading.matchId });
  const backMenu = guest.last('room');
  assert.equal(backMenu.phase, 'menu');
  assert.equal(backMenu.matchId, null);
  assert.deepEqual(guest.player.profile.stats, { games: 1, kills: 0, deaths: 0, wins: 0 });
});
