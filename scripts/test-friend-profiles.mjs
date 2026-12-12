import assert from 'node:assert/strict';
import { createHash, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLanHost } from '../desktop/lan-host.mjs';
import { createLanRoom } from '../server/lan-room.mjs';
import { openRoomStore } from '../server/room-store.mjs';
import { createMatch } from '../server/match.mjs';
import { BUTTONS, LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { collisionWorld } from '../src/world-kit.js';

const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
const spawns = [{ x: 0, z: 0, yaw: 0 }, { x: 0, z: -8, yaw: Math.PI }, { x: 6, z: 6, yaw: 0 }];
const world = { bounds, blocks: [], spawnPoints: spawns, ...collisionWorld([], bounds), layoutVersion: 'v' };
const pass = 'fixture-only-口令';
const digest = key => createHash('sha256').update(key).digest('hex');
const empty = { games: 0, kills: 0, deaths: 0, wins: 0 };

function temp(t) {
  fs.mkdirSync('.cache', { recursive: true });
  const dir = fs.mkdtempSync('.cache/friends-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const logs = [], log = { error: (...args) => logs.push(args), info: (...args) => logs.push(args) };
  const read = name => fs.readFileSync(join(dir, name + '.json'), 'utf8');
  return { dir, log, logs, read, friends: () => JSON.parse(read('friends')), settings: () => JSON.parse(read('room-settings')) };
}

function disk(files) {
  return openRoomStore(files.dir, files.log);
}

function fixture(store) {
  let now = 0;
  const room = createLanRoom({ id: '1', desktop: true, store, now: () => now, reconnectMs: 8000,
    worlds: new Map([['cyber', world], ['harbor', world]]), seconds: 2, botCount: 0,
    makeMatch: createMatch, matchOptions: () => ({ initialSpawns: spawns }), random: () => 0,
    send: (s, msg) => s.push(structuredClone(msg)), unicast: (s, data) => s.push(JSON.parse(data)), changed() {} });
  async function enter(fields = {}, address = '10.0.0.1', owner = false) {
    const inbox = [];
    inbox.close = () => { inbox.closed = true; };
    const player = await room.join(inbox, { protocol: LAN_INPUT_PROTOCOL, name: 'Friend', ...fields }, { owner, address });
    const last = type => inbox.findLast(m => m.type === type);
    return { player, inbox, last, joined: last('joined'), error: last('error'), send: msg => room.receive(player, msg) };
  }
  return { room, enter, host: () => enter({ name: 'Host' }, '127.0.0.1', true),
    advance(ms) { now += ms; room.step(now); } };
}

test('new desktop profile gets a private random key, duplicate tabs and guest administration are refused', async () => {
  const f = fixture(), host = await f.host();
  const a = await f.enter({ appearance: 3 });
  assert.match(a.joined.friendKey, /^[\w-]{43}$/);
  const b = await f.enter({ friendKey: a.joined.friendKey });
  assert.equal(b.error.code, 'online');
  assert.match(b.error.message, /已在线/);
  assert.equal(f.room.activity().friends, 1);
  assert.equal(a.player.socket, a.inbox);
  const other = await f.enter({ name: 'Other' });
  await other.send({ type: 'password', password: pass });
  other.send({ type: 'kick', id: a.player.id });
  assert.equal(f.room.summary().passwordRequired, false);
  assert.equal(f.room.activity().friends, 2);
  host.send({ type: 'kick', id: a.player.id });
  assert.equal(a.inbox.closed, true);
  assert.equal(f.room.activity().friends, 1);
  assert.equal((await f.enter({ token: a.joined.token })).error.code, 'resume');
  assert.ok((await f.enter({ friendKey: a.joined.friendKey })).joined);
});

test('digest-only disk profile survives restart and rename, no secrets in other replies, directory or logs', async t => {
  const files = temp(t);
  const f = fixture(disk(files)), host = await f.host();
  await host.send({ type: 'password', password: pass });
  const visitor = await f.enter({ password: pass, appearance: 2 });
  const { friendKey, token } = visitor.joined;
  const old = files.friends()[digest(friendKey)];
  assert.equal(old.appearance, 2);
  assert.deepEqual(old.stats, empty);
  assert.ok(Number.isFinite(Date.parse(old.firstJoined)));
  const { salt, hash } = files.settings().password;
  assert.equal(Buffer.from(salt, 'hex').length, 16);
  assert.ok(scryptSync(pass, Buffer.from(salt, 'hex'), 32, { N: 16384, r: 8, p: 1 }).equals(Buffer.from(hash, 'hex')));
  for (const secret of [pass, friendKey, token]) assert.ok(!(files.read('friends') + files.read('room-settings')).includes(secret));
  const other = await f.enter({ name: 'Other', password: pass });
  f.room.disconnect(visitor.player, true);
  const next = fixture(disk(files));
  const renamed = await next.enter({ friendKey, name: 'Renamed', password: pass, appearance: 1 });
  assert.ok(renamed.joined && !renamed.joined.friendKey);
  const updated = files.friends()[digest(friendKey)];
  assert.equal(Object.keys(files.friends()).length, 2);
  assert.equal(updated.firstJoined, old.firstJoined);
  assert.ok(updated.lastJoined > old.lastJoined);
  assert.equal(updated.name, 'Renamed');
  assert.equal(updated.appearance, 1);
  const messages = JSON.stringify([host.inbox, visitor.inbox.slice(1), other.inbox, renamed.inbox, f.room.summary(), files.logs]);
  for (const secret of [pass, hash, salt, token, friendKey, digest(friendKey)]) assert.ok(!messages.includes(secret));
});

test('current password required for new joins even with profile, only reserved seat resumes for 8 seconds', async () => {
  const f = fixture(), host = await f.host();
  await host.send({ type: 'password', password: pass });
  assert.equal(f.room.summary().passwordRequired, true);
  assert.equal((await f.enter({ password: 'bad' })).error.code, 'password');
  const a = await f.enter({ password: pass });
  const { friendKey, token } = a.joined;
  f.room.disconnect(a.player, false);
  await host.send({ type: 'password', password: 'changed' });
  f.advance(7999);
  const b = await f.enter({ token });
  assert.equal(b.player.id, a.player.id);
  f.room.disconnect(b.player, false);
  f.advance(8000);
  assert.equal((await f.enter({ token })).error.code, 'resume');
  assert.equal((await f.enter({ friendKey })).error.code, 'password');
  assert.equal((await f.enter({ friendKey, password: pass })).error.code, 'password');
  assert.ok((await f.enter({ friendKey, password: 'changed' })).joined);
  await host.send({ type: 'password', password: '' });
  assert.equal(f.room.summary().passwordRequired, false);
  assert.ok((await f.enter()).joined);
});

test('per-address backoff from third failure, remaining time, cap and reset', async () => {
  const f = fixture(), host = await f.host();
  await host.send({ type: 'password', password: pass });
  for (let i = 0; i < 2; i++) assert.equal((await f.enter()).error.code, 'password');
  for (const ms of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
    const bad = await f.enter({ password: 'wrong' });
    assert.equal(bad.error.retryMs, ms);
    f.advance(250);
    const blocked = await f.enter({ password: pass });
    assert.equal(blocked.error.code, 'rate');
    assert.equal(blocked.error.retryMs, ms - 250);
    if (ms === 1000) assert.ok((await f.enter({ password: pass }, '10.0.0.2')).joined);
    f.advance(ms - 250);
  }
  assert.ok((await f.enter({ password: pass })).joined);
  assert.equal((await f.enter()).error.retryMs, undefined);
});

test('pending password checks cannot claim disconnected seats, race another guess or outlive a password change', async () => {
  const f = fixture(), host = await f.host();
  await host.send({ type: 'password', password: pass });
  const closed = [], joining = f.room.join(closed, { protocol: LAN_INPUT_PROTOCOL, name: 'A', password: pass },
    { address: '10.0.0.1', connected: () => false });
  assert.equal((await f.enter({ password: pass })).error.code, 'rate');
  await joining;
  assert.deepEqual(closed, []);
  const stale = f.enter({ password: pass });
  await host.send({ type: 'password', password: '' });
  assert.equal((await stale).error.code, 'password');
  await host.send({ type: 'password', password: pass });
  const late = f.enter({ password: pass });
  f.room.setAccepting(false);
  assert.equal((await late).error.code, 'closed');
  assert.equal(f.room.activity().friends, 0);
});

test('corrupt files are backed up, owner warned once, empty profiles remain usable', async t => {
  const files = temp(t);
  for (const [name, text] of [['friends', '{'], ['room-settings', '{"password":42}']]) {
    fs.writeFileSync(join(files.dir, name + '.json'), text);
  }
  const f = fixture(disk(files)), host = await f.host();
  for (const name of ['friends', 'room-settings']) {
    const backup = fs.readdirSync(files.dir).find(file => file.startsWith(name + '.json.corrupt-'));
    assert.ok(backup);
    assert.equal(fs.readFileSync(join(files.dir, backup), 'utf8'), name === 'friends' ? '{' : '{"password":42}');
  }
  assert.match(host.joined.warning, /损坏/);
  f.room.disconnect(host.player, false);
  assert.ok(!(await f.host()).joined.warning);
  const a = await f.enter();
  assert.ok(!a.joined.warning && a.joined.friendKey);
  assert.equal(Object.keys(files.friends()).length, 1);
});

test('partial write leaves previous data intact, logs safely and play continues', async t => {
  const files = temp(t), f = fixture(disk(files));
  const a = await f.enter();
  const old = files.read('friends'), write = fs.writeFileSync;
  const mock = t.mock.method(fs, 'writeFileSync', (path, data) => {
    write(path, data.slice(0, 8));
    throw new Error(pass);
  });
  const b = await f.enter({ name: 'B' });
  mock.mock.restore();
  assert.ok(b.joined);
  assert.equal(files.read('friends'), old);
  assert.equal(f.room.activity().friends, 2);
  assert.ok(files.logs.length);
  for (const secret of [pass, a.joined.friendKey, b.joined.friendKey]) assert.ok(!JSON.stringify(files.logs).includes(secret));
  assert.deepEqual(fs.readdirSync(files.dir), ['friends.json']);
});

test('desktop remembers opening and closing invitations, private by default', async t => {
  const files = temp(t);
  const lan = createLanHost({ webRoot: 'dist', userData: files.dir, log: files.log });
  t.after(lan.close);
  await lan.session();
  assert.equal(lan.status().hosting, false);
  await lan.start('127.0.0.1', 0);
  assert.equal(files.settings().allowFriends, true);
  await lan.close();
  await lan.session();
  assert.equal(lan.status().hosting, true);
  await lan.stop();
  assert.equal(files.settings().allowFriends, false);
  await lan.close();
  await lan.session();
  assert.equal(lan.status().hosting, false);
});

for (const end of ['normal', 'resume', 'leave', 'return', 'changeMap']) {
  test('server activation, one elimination and profile settlement: ' + end, async t => {
    const files = temp(t), f = fixture(disk(files));
    const a = await f.enter({ name: 'A', kills: 999 }), b = await f.enter({ name: 'B' }), host = await f.host();
    const stats = peer => files.friends()[digest(peer.joined.friendKey)].stats;
    host.send({ type: 'start' });
    const { matchId } = host.last('room');
    const layout = { type: 'layout', matchId, map: 'cyber', layoutVersion: 'v' };
    for (const p of [a, b, host]) p.send(layout);
    const staged = await f.enter({ name: 'Not active' });
    staged.send(layout);
    const input = { type: 'input', matchId, active: true, seq: 1, yaw: 0, pitch: 0, weapon: 'rifle',
      ...Object.fromEntries(BUTTONS.map(k => [k, false])) };
    a.send(input);
    b.send({ ...input, yaw: Math.PI });
    const writing = t.mock.method(fs, 'writeFileSync');
    for (let i = 0; i < 80; i++) f.advance(17);
    a.send({ ...input, seq: 2, fire: true });
    f.advance(17);
    assert.equal(host.last('state').players.find(p => p.id === a.player.id).kills, 1);
    assert.equal(writing.mock.callCount(), 0);
    if (end === 'resume') {
      f.room.disconnect(a.player, false);
      const back = await f.enter({ token: a.joined.token });
      back.send(layout);
      back.send(input);
      assert.equal(writing.mock.callCount(), 0);
    }
    if (end === 'leave' || end === 'return') {
      f.room.disconnect(a.player, true);
      assert.equal(stats(a).kills, 1);
      if (end === 'return') {
        const back = await f.enter({ friendKey: a.joined.friendKey, name: 'Return' });
        back.send(layout);
        back.send(input);
        assert.equal(host.last('room').players.find(p => p.id === back.player.id).stats.kills, 1);
        assert.ok(!back.last('room').players.some(p => p.stats));
      }
    }
    if (end === 'changeMap') host.send({ type: 'changeMap', map: 'harbor', matchId });
    else {
      for (let i = 0; i < 45; i++) f.advance(17);
      assert.equal(host.last('room').phase, 'results');
      f.room.disconnect(b.player, true);
    }
    assert.deepEqual(stats(staged), empty);
    assert.deepEqual(stats(a), { ...empty, games: 1, kills: 1, wins: Number(['normal', 'resume', 'return'].includes(end)) });
    assert.deepEqual(stats(b), { ...empty, games: 1, deaths: 1, wins: Number(end === 'leave') });
  });
}
