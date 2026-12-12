import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { WebSocket, WebSocketServer } from 'ws';
import { DISTRICT_IDS } from '../src/districts.js';
import { serveLanHttp } from './lan-http.mjs';
import { createLanRoom } from './lan-room.mjs';

// The Windows desktop build serves its pages from this origin and connects to a host's /ws
// directly, so its settings stay in one place. Ordinary browsers cannot send this origin.
export const DESKTOP_ORIGIN = 'app://ember-quay';
const ROOM_IDS = ['1', '2'];
// Wake early on Windows, where even a short timeout can take a 15.6 ms timer quantum.
const TIMER_LEAD_MS = process.platform === 'win32' ? 10 : 0;
const MIN_TIMER_MS = 2;
const RECONNECT_MS = 8_000;
const HEARTBEAT_MS = 5_000;
// A browser stops reading while it builds the match scene (or while a tab is stalled), but the
// room keeps publishing 60 Hz snapshots of ~5 KB. Each live snapshot supersedes the previous one,
// so while a reader is behind by STATE_BACKLOG its snapshots are skipped; reliable messages (room,
// results, errors) still queue, and only a backlog past MAX_BUFFERED drops the connection.
// Measured: a 1 MiB hard limit alone disconnected both verify:lan-smooth clients during load.
export const STATE_BACKLOG = 256 * 1024;
export const MAX_BUFFERED = 4 * 1024 * 1024;

/** Send one encoded message; returns whether it was queued. `droppable` marks a live snapshot. */
export function deliver(socket, data, droppable = false) {
  if (socket.readyState !== WebSocket.OPEN) return false;
  if (socket.bufferedAmount > MAX_BUFFERED) {
    socket.terminate();
    return false;
  }
  if (droppable && socket.bufferedAmount > STATE_BACKLOG) return false;
  socket.send(data);
  return true;
}
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;

export function isLanHost(host) {
  if (!isIPv4(host)) return false;
  const [a, b] = host.split('.').map(Number);
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 169 && b === 254);
}

export function createLanPump(rooms, now = () => performance.now()) {
  let running = false;
  return () => {
    if (running) return;
    running = true;
    try {
      const at = now();
      let due = Infinity;
      for (const room of rooms.values()) {
        if (at >= room.nextDue(at)) room.step(at);
        due = Math.min(due, room.nextDue(at));
      }
      return due;
    } finally {
      running = false;
    }
  };
}

export async function startLanServer({
  host = DEFAULT_HOST, port, staticRoot = fileURLToPath(new URL('../dist/', import.meta.url)),
  seconds = 300, winScore = 30, random = Math.random, loadWorld, makeMatch, matchOptions,
  botCount = 6, reconnectMs = RECONNECT_MS,
} = {}) {
  if (!isLanHost(host)) throw new Error('请指定回环、私网或链路本地 IPv4 地址，不允许监听全部地址或公网地址。');
  if (host !== DEFAULT_HOST && port === undefined) throw new Error('指定局域网地址时必须同时指定端口。');
  port ??= DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('端口必须是 0 到 65535 之间的整数。');
  if (!Number.isInteger(botCount) || botCount < 0 || botCount > 6 || !Number.isFinite(reconnectMs) || reconnectMs < 0) {
    throw new RangeError('Invalid room options');
  }
  loadWorld ??= (await import('./lan-world.mjs')).loadLanWorld;
  makeMatch ??= (await import('./match.mjs')).createMatch;
  const worlds = new Map(await Promise.all(DISTRICT_IDS.map(async id => [id, await loadWorld(id)])));
  for (const [id, world] of worlds) {
    if (typeof world?.layoutVersion !== 'string' || !world.layoutVersion) throw new Error(`地图 ${id} 缺少布局版本。`);
  }

  const peers = new Map();
  const authorities = new Set();
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 },
    serveLanHttp(resolve(staticRoot), authority => authorities.has(authority)));
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });

  const unicast = deliver;
  const send = (socket, message) => unicast(socket, JSON.stringify(message));
  const error = (socket, message) => send(socket, { type: 'error', message });
  const rooms = new Map(ROOM_IDS.map(id => [id, createLanRoom({ id, worlds, seconds, winScore, random,
    makeMatch, matchOptions, botCount, reconnectMs, unicast, send, changed: broadcastRooms })]));
  const pumpRooms = createLanPump(rooms);
  let closing, timer, timerWakeAt;
  function pump() {
    if (closing) return;
    const due = pumpRooms();
    if (due === undefined) return;
    if (due === Infinity) {
      clearTimeout(timer);
      timer = undefined;
      return;
    }
    const now = performance.now();
    const delay = Math.min(2 ** 31 - 1, Math.max(MIN_TIMER_MS, due - TIMER_LEAD_MS - now));
    const wakeAt = now + delay;
    // An input can advance the deadline while the earlier fallback is still pending.
    if (timer && timerWakeAt <= wakeAt) return;
    clearTimeout(timer);
    timerWakeAt = wakeAt;
    timer = setTimeout(() => {
      timer = undefined;
      pump();
    }, delay);
  }

  const directory = () => JSON.stringify({ type: 'rooms', rooms: [...rooms.values()].map(room => room.summary()) });
  let lastDirectory = directory();
  function broadcastRooms() {
    const data = directory();
    if (data === lastDirectory) return;
    lastDirectory = data;
    for (const socket of peers.keys()) unicast(socket, data);
  }

  function disconnect(peer, leave) {
    if (!peer.player) return;
    peer.room.disconnect(peer.player, leave);
    peer.room = peer.player = null;
  }
  function receive(socket, peer, data, binary) {
    const now = performance.now();
    if (now - peer.rateSince >= 1000) {
      peer.rateSince = now;
      peer.messages = 0;
    }
    if (++peer.messages > 240) return socket.close(1008, '消息过于频繁');
    let message;
    if (!binary) {
      try { message = JSON.parse(data.toString()); } catch { /* reported below */ }
    }
    if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.type !== 'string') {
      return error(socket, '消息必须是包含类型的 JSON 对象。');
    }
    if (message.type === 'join') {
      if (peer.player) return error(socket, '你已在房间中。');
      const room = rooms.get(message.roomId === undefined ? '1' : message.roomId);
      if (!room) return error(socket, '没有这个对局。局域网最多同时开两场。');
      const player = room.join(socket, message);
      if (player) { peer.room = room; peer.player = player; }
      return;
    }
    if (!peer.player) return error(socket, '请先加入房间。');
    if (message.roomId !== undefined && message.roomId !== peer.room.id) {
      return error(socket, '不能操作其他对局。');
    }
    if (message.type === 'leave') {
      disconnect(peer, true);
      return socket.close(1000, '已离开房间');
    }
    return peer.room.receive(peer.player, message);
  }

  wss.on('connection', socket => {
    const peer = { room: null, player: null, alive: true, messages: 0, rateSince: performance.now() };
    peers.set(socket, peer);
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { peer.alive = true; });
    socket.on('message', (data, binary) => {
      if (socket.readyState === WebSocket.OPEN) {
        receive(socket, peer, data, binary);
        pump();
      }
    });
    socket.on('close', () => {
      peers.delete(socket);
      disconnect(peer, false);
      pump();
    });
    unicast(socket, lastDirectory);
  });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const authority = req.headers.host;
    let rejection;
    if (req.url !== '/ws') rejection = '404 Not Found';
    else if (!authorities.has(authority) ||
      (req.headers.origin !== `http://${authority}` && req.headers.origin !== DESKTOP_ORIGIN)) rejection = '403 Forbidden';
    else if (peers.size >= 16) rejection = '503 Service Unavailable';
    if (rejection) return socket.end(`HTTP/1.1 ${rejection}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    wss.handleUpgrade(req, socket, head, client => wss.emit('connection', client));
  });

  await new Promise((accept, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      accept();
    });
  });
  const address = server.address();
  const url = new URL(`http://${host}:${address.port}`);
  authorities.add(url.host);
  if (host === DEFAULT_HOST) authorities.add(new URL(`http://localhost:${address.port}`).host);
  const heartbeat = setInterval(() => {
    for (const [socket, peer] of peers) {
      if (!peer.alive) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) {
        peer.alive = false;
        socket.ping();
      }
    }
  }, HEARTBEAT_MS);
  function close() {
    if (closing) return closing;
    closing = new Promise((accept, reject) => {
      server.close(err => err ? reject(err) : accept());
    });
    clearTimeout(timer);
    clearInterval(heartbeat);
    for (const socket of peers.keys()) socket.terminate();
    wss.close();
    server.closeAllConnections();
    return closing;
  }
  return { address, url: url.origin, close };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: { host: { type: 'string' }, port: { type: 'string' } } });
    if (values.port !== undefined && !/^\d+$/.test(values.port)) throw new Error('端口必须是整数。');
    const lan = await startLanServer({ host: values.host, port: values.port === undefined ? undefined : Number(values.port) });
    console.log(`EmberQuay 局域网大厅：${lan.url}/?lan=1`);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void lan.close(); });
  } catch (err) {
    console.error(`无法启动局域网服务：${err.message}`);
    process.exitCode = 1;
  }
}
