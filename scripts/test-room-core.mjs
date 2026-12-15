import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createLanHost } from '../desktop/lan-host.mjs';
import * as desktop from '../desktop/paths.mjs';
import { createLanRoom } from '../server/lan-room.mjs';
import { loadLanWorld } from '../server/lan-world.mjs';
import { createMatch } from '../server/match.mjs';
import { BUTTONS, LAN_INPUT_PROTOCOL, SUBSTEP } from '../src/lan-movement.js';

const loopback = '127.0.0.1';
const join = (name, fields) => ({ type: 'join', protocol: LAN_INPUT_PROTOCOL, name, ...fields });
const layout = ({ map, layoutVersion, matchId }) => ({ type: 'layout', map, layoutVersion, matchId });
const input = (matchId, seq) => ({ type: 'input', matchId, seq, active: true, weapon: 'rifle', yaw: 0, pitch: 0,
  ...Object.fromEntries(BUTTONS.map(button => [button, false])) });

function desktopHost(t) {
  const lan = createLanHost({ webRoot: 'dist', log: { info() {} } });
  t.after(lan.close ?? lan.stop);
  return lan;
}

async function connect(url, origin = url) {
  const socket = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin, handshakeTimeout: 3000 });
  const inbox = [];
  socket.on('message', data => inbox.push(JSON.parse(data)));
  await once(socket, 'open');
  async function wait(type, accept = () => true) {
    const signal = AbortSignal.timeout(4000);
    for (;;) {
      while (inbox.length) {
        const msg = inbox.shift();
        if (msg.type === type && accept(msg)) return msg;
        if (msg.type === 'error') assert.fail(msg.message);
      }
      assert.equal(socket.readyState, WebSocket.OPEN, 'disconnected waiting for ' + type);
      await once(socket, 'message', { signal });
    }
  }
  return { socket, wait, send: message => socket.send(JSON.stringify(message)) };
}

async function owner(session) {
  const peer = await connect(session.url, desktop.APP_ORIGIN);
  peer.send(join('Owner', { hostToken: session.hostToken }));
  const { id, token } = await peer.wait('joined');
  assert.equal(token, undefined);
  assert.equal((await peer.wait('room')).hostId, id);
  return { ...peer, id };
}

test('legacy desktop host keeps the two-room lobby and counts remote players for exit', async t => {
  const lan = desktopHost(t);
  const { url } = await lan.start(loopback, 0);
  const host = await connect(url, desktop.APP_ORIGIN);
  assert.equal((await host.wait('rooms')).rooms.length, 2);
  host.send(join('Host'));
  await host.wait('joined');
  assert.deepEqual(lan.activity(), { inMatch: false, friends: 0 });
  const peer = await connect(url);
  peer.send(join('Guest', { roomId: '2' }));
  await peer.wait('joined');
  assert.deepEqual(lan.activity(), { inMatch: false, friends: 1 });
  await lan.disconnectFriends();
  assert.equal(lan.status().hosting, true);
  await lan.stop();
  await assert.rejects(connect(url), { code: 'ECONNREFUSED' });
});

test('shared match survives LAN close, guest resume, eviction and reopening on the same port', async t => {
  const lan = desktopHost(t);
  const host = await owner(await lan.session());
  const { url } = await lan.start(loopback, 0);
  const port = Number(new URL(url).port);
  const friend = await connect(url);
  friend.send(join('Guest'));
  const guest = await friend.wait('joined');
  host.send({ type: 'start', map: 'harbor' });
  const loading = await host.wait('room', r => r.phase === 'loading');
  assert.equal((await friend.wait('room', r => r.phase === 'loading')).matchId, loading.matchId);
  friend.send(layout(loading));
  host.send(layout(loading));
  const first = await friend.wait('state');
  assert.equal(first.matchId, (await host.wait('state')).matchId);
  assert.deepEqual(lan.activity(), { inMatch: true, friends: 1 });
  assert.equal((await lan.stop()).hosting, false);
  const denied = await connect(url);
  assert.equal((await denied.wait('rooms')).rooms[0].joinable, false);
  denied.send(join('New'));
  assert.equal((await denied.wait('error')).code, 'closed');
  await friend.wait('state', s => s.tick > first.tick);
  friend.socket.terminate();
  await host.wait('room', r => r.players.some(p => p.id === guest.id && !p.connected));
  assert.deepEqual(lan.activity(), { inMatch: true, friends: 0 });
  const back = await connect(url);
  back.send(join('Guest', { token: guest.token }));
  assert.equal((await back.wait('joined')).id, guest.id);
  back.send(layout(loading));
  assert.equal((await back.wait('state')).matchId, first.matchId);
  const closed = once(back.socket, 'close');
  await lan.disconnectFriends();
  await closed;
  const alone = await host.wait('room', r => r.players.length === 1);
  assert.equal(alone.players[0].id, host.id);
  assert.equal(alone.matchId, first.matchId);
  await assert.rejects(connect(url), { code: 'ECONNREFUSED' });
  assert.equal((await lan.start(loopback, port)).url, url);
  const evicted = await connect(url);
  assert.equal((await evicted.wait('rooms')).rooms[0].joinable, true);
  evicted.send(join('Guest', { token: guest.token }));
  assert.equal((await evicted.wait('error')).code, 'resume');
  await lan.stop();
  await assert.rejects(connect(url), { code: 'ECONNREFUSED' });
  assert.equal((await host.wait('state', s => s.tick > first.tick)).matchId, first.matchId);
});

test('only a fresh private session owns the one room, even when LAN joins first', async t => {
  const lan = desktopHost(t);
  const session = await lan.session();
  const { url } = await lan.start(loopback, 0);
  assert.notEqual(url, session.url);
  assert.ok(session.hostToken && !('hostToken' in lan.status()));
  await assert.rejects(connect(session.url), /403/);
  const friend = await connect(url, desktop.APP_ORIGIN);
  assert.equal((await friend.wait('rooms')).rooms.length, 1);
  friend.send(join('Guest', { roomId: '2' }));
  await friend.wait('error');
  for (const hostToken of ['fake', session.hostToken]) {
    friend.send(join('Guest', { hostToken }));
    assert.equal((await friend.wait('error')).code, 'host');
  }
  friend.send(join('Guest', { map: 'harbor' }));
  await friend.wait('joined');
  const room = await friend.wait('room');
  assert.equal(room.hostId, null);
  assert.equal(room.map, 'cyber');
  for (const type of ['map', 'start', 'lobby', 'pause', 'changeMap']) {
    friend.send({ type, map: 'harbor' });
    assert.match((await friend.wait('error')).message, /房主/);
  }
  const first = await owner(session);
  for (const address of [session.url, url]) {
    const replay = await connect(address, desktop.APP_ORIGIN);
    replay.send(join('Replay', { hostToken: session.hostToken }));
    assert.equal((await replay.wait('error')).code, 'host');
  }
  first.socket.terminate();
  await friend.wait('room', r => r.players.some(p => p.id === first.id && !p.connected));
  const next = await owner(await lan.session());
  assert.equal(next.id, first.id);
  next.send({ type: 'start' });
  const target = await friend.wait('room', r => r.phase === 'loading' && r.hostId === first.id);
  assert.deepEqual(lan.activity(), { inMatch: true, friends: 1 });
  const replaced = once(next.socket, 'close');
  const reload = await owner(await lan.session());
  await replaced;
  assert.equal(reload.id, first.id);
  reload.send(layout(target));
  assert.equal((await reload.wait('state')).matchId, target.matchId);
});

test('occupied invitation port reports an error and leaves the local session usable', async t => {
  const lan = desktopHost(t);
  const session = await lan.session();
  const port = Number(new URL(session.url).port);
  await assert.rejects(lan.start(loopback, port), new RegExp(port + '.*占用'));
  assert.equal(lan.status().hosting, false);
  await owner(session);
});

async function fixture(seconds = 5, botCount = 1) {
  let at = 0, match;
  const worlds = new Map();
  for (const id of ['cyber', 'harbor']) worlds.set(id, await loadLanWorld(id));
  const room = createLanRoom({ id: '1', desktop: true, worlds, seconds, botCount, reconnectMs: 8000,
    now: () => at, makeMatch: (world, options) => match = createMatch(world, options),
    send: (socket, msg) => socket.push(msg), unicast: (socket, data) => socket.push(JSON.parse(data)), changed() {} });
  function enter(name, owner = false, token) {
    const inbox = [];
    const player = room.join(inbox, join(name, { token }), { owner });
    const last = type => inbox.findLast(m => m.type === type);
    return { player, inbox, last, send: msg => room.receive(player, msg) };
  }
  return { room, enter, match: () => match, advance(ms) { at += ms; room.step(at); }, now: () => at };
}

test('fixed owner survives expiry, fourth seat reserved, guest recovery ends at eight seconds', async () => {
  const { enter, room, advance } = await fixture();
  const guest = enter('A');
  assert.equal(guest.last('room').hostId, null);
  enter('B'); enter('C');
  assert.equal(enter('D').player, undefined);
  const host = enter('Host', true);
  room.disconnect(host.player, false);
  room.disconnect(guest.player, false);
  advance(7999);
  const back = enter('A', false, guest.player.token);
  assert.equal(back.player.id, guest.player.id);
  room.disconnect(back.player, false);
  advance(8000);
  assert.equal(enter('A', false, guest.player.token).last('error').code, 'resume');
  assert.equal(enter('Host', true).player.id, host.player.id);
});

test('host readiness starts the clock, late join, early switch, stale packets and results rematch', async () => {
  const f = await fixture(.1);
  const host = f.enter('Host', true), guest = f.enter('Guest');
  host.send({ type: 'start', map: 'harbor' });
  const first = host.last('room');
  assert.equal(first.phase, 'loading');
  assert.ok(first.matchId);
  assert.equal(first.map, 'harbor');
  f.advance(30_000);
  assert.equal(f.match(), undefined);
  assert.equal(host.last('state'), undefined);
  assert.equal(f.room.nextDue(), Infinity);
  host.send(layout(first));
  assert.equal(host.last('room').phase, 'playing');
  assert.equal(host.last('state').time, .1);
  assert.equal(guest.last('state'), undefined);
  guest.send(layout(first));
  assert.equal(guest.last('state').players.length, 3);
  const obsolete = host.last('state');
  host.send({ type: 'changeMap', map: 'cyber', matchId: first.matchId });
  const second = guest.last('room');
  assert.equal(second.phase, 'loading');
  assert.equal(second.map, 'cyber');
  assert.notEqual(first.matchId, second.matchId);
  for (const matchId of [first.matchId, undefined]) {
    host.send({ ...layout(second), matchId });
    assert.equal(host.inbox.at(-1).code, 'match');
  }
  guest.send(layout(second));
  assert.equal(host.last('room').phase, 'loading');
  host.send(layout(second));
  assert.equal(guest.last('state').matchId, second.matchId);
  assert.equal(guest.last('state').tick, 0);
  host.send(obsolete);
  assert.equal(host.inbox.at(-1).type, 'error');
  assert.equal(guest.last('state').matchId, second.matchId);
  for (const id of [first.matchId, undefined]) host.send(input(id, 99));
  assert.equal(f.match().inputQueueStats(host.player.id).depth, 0);
  host.send(input(second.matchId, 1));
  f.advance(17);
  assert.equal(host.last('state').players.find(p => p.id === host.player.id).ack, 1);
  f.advance(100);
  assert.equal(host.last('room').phase, 'results');
  assert.deepEqual(f.room.activity(), { inMatch: false, friends: 1 });
  host.send({ type: 'start', map: 'cyber' });
  const third = host.last('room');
  assert.equal(third.phase, 'loading');
  assert.notEqual(third.matchId, second.matchId);
  guest.send(layout(second));
  assert.equal(guest.inbox.at(-1).code, 'match');
  host.send(layout(third));
  assert.equal(host.last('state').matchId, third.matchId);
  assert.equal(host.last('state').over, false);
  f.advance(110);
  host.send({ type: 'lobby' });
  assert.equal(host.last('room').phase, 'menu');
  assert.equal(host.last('room').matchId, null);
});

test('LAN keeps magazines across weapon switches and reconnect, but refills on rematch and map change', async () => {
  const f = await fixture(5, 0);
  const host = f.enter('Host', true);
  let guest = f.enter('Guest'), seq = 0, matchId;
  const player = () => guest.last('state').players.find(p => p.id === guest.player.id);
  const magazines = () => player().arms.mags.slice(0, 2).map(([ammo, reserve]) => [ammo, reserve]);
  const full = [[30, 120], [5, 20]];
  function start(message) {
    const oldId = matchId;
    host.send(message);
    const room = host.last('room');
    assert.equal(room.phase, 'loading');
    matchId = room.matchId;
    assert.notEqual(matchId, oldId);
    guest.send(layout(room));
    host.send(layout(room));
    seq = 0;
    assert.equal(guest.last('state').matchId, matchId);
    assert.equal(guest.last('state').tick, 0);
    assert.deepEqual(magazines(), full);
  }
  function act(fields) {
    guest.send({ ...input(matchId, ++seq), ...fields });
    f.advance(17);
  }
  function wait(ticks) {
    for (let i = 0; i < ticks; i++) f.advance(17);
  }

  start({ type: 'start', map: 'cyber' });
  act({ fire: true });
  act({ reload: true });
  wait(73);
  act({ fire: true });
  act({ weapon: 'sniper' });
  wait(35);
  act({ weapon: 'sniper', fire: true });
  act({ weapon: 'rifle' });
  const spent = [[29, 119], [4, 20]];
  assert.equal(player().weapon, 'rifle');
  assert.deepEqual(magazines(), spent);

  f.room.disconnect(guest.player, false);
  guest = f.enter('Guest', false, guest.player.token);
  guest.send(layout(host.last('room')));
  assert.equal(guest.last('state').matchId, matchId);
  assert.ok(player().staged);
  assert.deepEqual(magazines(), spent);
  seq = 0;
  act({});
  assert.equal(player().staged, undefined);
  assert.deepEqual(magazines(), spent);

  wait(300);
  assert.equal(host.last('room').phase, 'results');
  assert.deepEqual(magazines(), spent);
  start({ type: 'start', map: 'cyber' });
  act({ fire: true });
  assert.equal(magazines()[0][0], 29);
  start({ type: 'changeMap', map: 'harbor', matchId });
});

test('solo pause freezes simulation, waiting guest joins on resume without catch-up, multiplayer keeps ticking', async () => {
  const f = await fixture();
  const host = f.enter('Host', true);
  host.send({ type: 'start' });
  const target = host.last('room');
  host.send(layout(target));
  f.advance(20);
  const pause = { type: 'pause', matchId: target.matchId };
  host.send(pause);
  assert.equal(host.last('room').paused, true);
  assert.equal(f.room.nextDue(), Infinity);
  const before = f.match().snapshot();
  host.send(input(target.matchId, 9));
  f.advance(60_000);
  const guest = f.enter('Guest');
  guest.send(layout(target));
  assert.equal(guest.last('room').paused, true);
  assert.equal(guest.last('state'), undefined);
  f.advance(10_000);
  assert.deepEqual(f.match().snapshot(), before);
  assert.equal(host.last('state').tick, 1);
  host.send({ type: 'resume', matchId: target.matchId });
  assert.equal(guest.last('room').paused, false);
  assert.equal(guest.last('state').players.length, 3);
  assert.equal(f.room.nextDue(), f.now() + 1000 * SUBSTEP);
  f.advance(17);
  assert.equal(guest.last('state').tick, 2);
  host.send(pause);
  f.advance(17);
  assert.equal(guest.last('state').tick, 3);
  assert.equal(guest.last('room').paused, false);
});

test('returning players who confirm during pause resume their existing avatars', async () => {
  const f = await fixture();
  const host = f.enter('Host', true), guest = f.enter('Guest');
  host.send({ type: 'start' });
  const target = host.last('room');
  guest.send(layout(target));
  host.send(layout(target));
  f.room.disconnect(guest.player, false);
  host.send({ type: 'pause', matchId: target.matchId });
  f.room.disconnect(host.player, false);
  const frozen = f.match().snapshot();
  const friend = f.enter('Guest', false, guest.player.token);
  const owner = f.enter('Host', true);
  for (const peer of [owner, friend]) peer.send(layout(target));
  f.advance(500);
  assert.deepEqual(f.match().snapshot(), frozen);
  owner.send({ type: 'resume', matchId: target.matchId });
  for (const peer of [owner, friend]) peer.send(input(target.matchId, 1));
  f.advance(17);
  for (const id of [guest.player.id, host.player.id]) {
    const p = friend.last('state').players.find(p => p.id === id);
    assert.equal(p.connected, true);
    assert.equal(p.ack, 1);
  }
});

test('install and exit decisions use active match and online friends', () => {
  for (const [inMatch, friends, install, confirmExit] of [
    [false, 0, 'allow', false], [false, 1, 'confirm', true],
    [true, 0, 'defer', true], [true, 2, 'defer', true],
  ]) assert.deepEqual(desktop.roomPolicy({ inMatch, friends }), { install, confirmExit });
});

test('only the desktop owner offers video, with seat-bound answers and match boundaries', async t => {
  const lan = desktopHost(t);
  const session = await lan.session();
  const { url } = await lan.start(loopback, 0);
  const host = await connect(session.url, desktop.APP_ORIGIN);
  host.send(join('Owner', {hostToken:session.hostToken,video:true}));
  const owner = await host.wait('joined');
  const a = await connect(url), b = await connect(url);
  a.send(join('A',{video:true}));
  b.send(join('B',{video:true}));
  const one = await a.wait('joined'), two = await b.wait('joined');
  assert.ok(one.video && two.video);
  host.send({type:'start',map:'arcade'});
  const loading = await host.wait('room',r=>r.phase==='loading');
  for (const peer of [a,b,host]) peer.send(layout(loading));
  await Promise.all([a,b,host].map(p=>p.wait('state',s=>s.players.length===9)));
  const signal = (to,kind,sdp,matchId=loading.matchId)=>({type:'video',to,kind,sdp,matchId});
  const collect = socket => {
    const events = [];
    socket.on('message',data=>{ const m=JSON.parse(data); if(m.type==='video')events.push(m); });
    return events;
  };
  const toB = collect(b.socket), toHost = collect(host.socket);
  a.send(signal(two.id,'offer','invalid'));
  a.send(signal(two.id,'answer','stale','old'));
  host.send(signal(one.id,'offer','offer-a'));
  const offer = await a.wait('video');
  assert.equal(offer.from,owner.id);
  assert.equal(offer.sdp,'offer-a');
  a.send({...signal(two.id,'answer','answer-a'),from:two.id});
  const answer = await host.wait('video');
  assert.equal(answer.from,one.id);
  assert.equal(answer.sdp,'answer-a');
  host.send(signal(two.id,'offer','offer-b'));
  assert.equal((await b.wait('video')).sdp,'offer-b');
  assert.equal(toB.length,1);
  assert.equal(toHost.length,1);
  a.send({...signal(two.id,'styles'),from:two.id,styles:{hand:'tactical',knife:'unknown',extra:true}});
  const style = await host.wait('video');
  assert.equal(style.from,one.id);
  assert.equal(style.styles.hand,'tactical');
  assert.notEqual(style.styles.knife,'unknown');
  assert.ok(!('extra' in style.styles));
  a.send(signal(two.id,'inspect'));
  assert.equal((await host.wait('video')).kind,'inspect');
  const feedback = {...signal(two.id, 'playback'), from:two.id, playback:{fps:58, qhd:true}};
  a.send({...feedback, playback:{fps:-1, qhd:true}});
  a.send({...feedback, playback:{fps:30, qhd:'yes'}});
  a.send({...feedback, matchId:'old'});
  host.send(feedback);
  a.send(feedback);
  assert.deepEqual(await host.wait('video'), {
    type:'video', matchId:loading.matchId, from:one.id, kind:'playback', fps:58, qhd:true,
  });
  // No preview from a staged or stale seat. Its sender cannot choose the
  // camera, the recipient or which authoritative input ends the preview.
  const turn = {...signal(two.id,'look'), from:two.id, afterSeq:999, look:{yaw:1, pitch:.2}};
  a.send(turn);
  a.send(input(loading.matchId,1));
  await host.wait('state',s=>s.players.some(p=>p.id===one.id&&p.ack===1));
  a.send({...turn,matchId:'old'});
  a.send({...turn,look:{yaw:'1',pitch:.2}});
  a.send({...turn,look:{yaw:1,pitch:2}});
  a.send(turn);
  assert.deepEqual(await host.wait('video'), {
    type:'video', matchId:loading.matchId, from:one.id, kind:'look', afterSeq:1, yaw:1, pitch:.2,
  });
  const unchanged = await host.wait('state',s=>s.players.some(p=>p.id===one.id&&p.ack===1));
  assert.equal(unchanged.players.find(p=>p.id===one.id).yaw,0);
  assert.equal(toB.length,1);
  a.send(signal(two.id,'stop'));
  const roster = await host.wait('room',r=>r.phase==='playing'&&r.players.some(p=>p.id===one.id&&!p.video));
  a.send(turn);
  a.send(input(loading.matchId,2));
  await host.wait('state',s=>s.players.some(p=>p.id===one.id&&p.ack===2));
  assert.equal(toHost.filter(m=>m.kind==='look').length,1);
  assert.equal(roster.players.find(p=>p.id===two.id).video,true);
  assert.equal(roster.players.find(p=>p.id===one.id).ready,true);
});
