import { DISTRICT_IDS } from '../src/districts.js';
import { DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, isBotCount, isBotDifficulty } from '../src/bot-gunner.js';
import { createLanRoom } from './lan-room.mjs';

// Wake early on Windows, where even a short timeout can take a 15.6 ms timer quantum.
const TIMER_LEAD_MS = process.platform === 'win32' ? 10 : 0;
const MIN_TIMER_MS = 2;
const RECONNECT_MS = 8_000;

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

// One clock and one set of seats, independent of how many listeners are attached.
// After a message or disconnect, call pump() to apply any earlier deadline.
export async function createRoomCore({
  desktop = true, store, unicast = (socket, data) => socket.send(data),
  seconds = 300, winScore = 30, random = Math.random, loadWorld, makeMatch, matchOptions,
  botCount = DEFAULT_BOT_COUNT, botDifficulty = DEFAULT_BOT_DIFFICULTY, reconnectMs = RECONNECT_MS,
} = {}) {
  if (!isBotCount(botCount) || !isBotDifficulty(botDifficulty) || !Number.isFinite(reconnectMs) || reconnectMs < 0) {
    throw new RangeError('Invalid room options');
  }
  loadWorld ??= (await import('./lan-world.mjs')).loadLanWorld;
  makeMatch ??= (await import('./match.mjs')).createMatch;
  const worlds = new Map(await Promise.all(DISTRICT_IDS.map(async id => [id, await loadWorld(id)])));
  for (const [id, world] of worlds) {
    if (typeof world?.layoutVersion !== 'string' || !world.layoutVersion) throw new Error(`地图 ${id} 缺少布局版本。`);
  }

  const observers = new Set();
  const changed = () => { for (const observer of observers) observer(); };
  const send = (socket, message) => unicast(socket, JSON.stringify(message));
  const ids = desktop ? ['1'] : ['1', '2'];
  const rooms = new Map(ids.map(id => [id, createLanRoom({ id, worlds, seconds, winScore, random,
    makeMatch, matchOptions, botCount, botDifficulty, reconnectMs, unicast, send, changed, desktop, store })]));
  const pumpRooms = createLanPump(rooms);
  let closed, timer, timerWakeAt;
  function pump() {
    if (closed) return;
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

  function activity() {
    const all = [...rooms.values()].map(room => room.activity());
    return { inMatch: all.some(r => r.inMatch), friends: all.reduce((sum, r) => sum + r.friends, 0) };
  }
  function onChange(observer) {
    observers.add(observer);
    return () => observers.delete(observer);
  }
  function close() {
    closed = true;
    clearTimeout(timer);
    observers.clear();
    if (desktop) rooms.get('1').disconnectFriends();
  }
  return { rooms, desktop, activity, onChange, pump, close };
}
