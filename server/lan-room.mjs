import { randomUUID } from 'node:crypto';
import { LAN_INPUT_PROTOCOL, SUBSTEP } from '../src/lan-movement.js';

const MAX_PLAYERS = 4;
const MAX_NAME = 24;
export const TICK_RATE = 1 / SUBSTEP;
const TICK_MS = 1000 / TICK_RATE;
const MAX_CATCH_UP_STEPS = 8; // About 133 ms of simulation, as at 30 Hz.
const INPUT_ACTIVE_MS = 100;
const INVALID_MAP = '地图无效，请从大厅的地图列表中选择。';
const WEAPONS = ['rifle', 'sniper', 'knife'];
const BUTTONS = ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'sprint', 'fire', 'aim', 'reload'];

function readInput(message) {
  const { seq, yaw, pitch, weapon, heavy, view, active = false } = message;
  if (!Number.isSafeInteger(seq) || seq < 0 || !Number.isFinite(yaw) || !Number.isFinite(pitch) ||
      Math.abs(pitch) > Math.PI / 2 || !WEAPONS.includes(weapon) ||
      BUTTONS.some(button => typeof message[button] !== 'boolean') ||
      (heavy !== undefined && typeof heavy !== 'boolean') || typeof active !== 'boolean') return null;
  return { seq, yaw: yaw % (2 * Math.PI), pitch, weapon, heavy, active,
    ...(Number.isFinite(view) ? { view } : {}),
    ...Object.fromEntries(BUTTONS.map(button => [button, message[button]])) };
}

export function createLanRoom({ id, worlds, seconds, winScore, random, makeMatch, matchOptions, botCount, reconnectMs,
  unicast, send, changed, now = () => performance.now() }) {
  const players = new Map();
  let phase = 'lobby', map = 'cyber', hostId = null, matchId = null, match = null, finalState = null;
  let tick = 0, nextTickAt = 0, time = null;

  // A rejected join must return no player even when send() queues the error successfully.
  function error(socket, message, code) {
    send(socket, { type: 'error', message, code });
  }
  function broadcast(message, filter = () => true, droppable = false) {
    const data = JSON.stringify(message);
    for (const p of players.values()) if (p.socket && filter(p)) unicast(p.socket, data, droppable);
  }
  function roomChanged() {
    broadcast({ type: 'room', roomId: id, phase, hostId, map, matchId, botCount, tickRate: TICK_RATE,
      layoutVersion: worlds.get(map).layoutVersion,
      players: [...players.values()].map(p => ({ id: p.id, name: p.name, appearance: p.appearance,
        connected: Boolean(p.socket), ready: p.ready, kind: 'human' })) });
    changed();
  }
  function summary() {
    return { id, phase: players.size ? phase : 'empty', hostName: players.get(hostId)?.name ?? null,
      map, time: time === null ? null : Math.ceil(time), humans: players.size, maxPlayers: MAX_PLAYERS,
      botCount, joinable: players.size < MAX_PLAYERS };
  }
  function resetMatch() {
    phase = 'lobby';
    matchId = match = finalState = time = null;
    tick = nextTickAt = 0;
    for (const p of players.values()) { p.ready = false; p.admitted = false; }
  }
  function finishMembershipChange() {
    if (!players.has(hostId)) hostId = [...players.values()].find(p => p.socket)?.id ?? players.keys().next().value ?? null;
    if (!players.size) {
      resetMatch();
      map = 'cyber';
    }
    roomChanged();
  }
  function drop(p) {
    players.delete(p.id);
    // In results the cached scoreboard is immutable; during play a true leave frees the slot immediately.
    if (phase === 'playing' && p.admitted) match.remove(p.id);
  }
  function expire(now) {
    let dirty = false;
    for (const p of players.values()) {
      if (!p.socket && p.expiresAt <= now) { drop(p); dirty = true; }
    }
    if (dirty) finishMembershipChange();
  }
  function disconnect(p, leave) {
    p.socket = null;
    p.ready = false;
    if (leave) drop(p);
    else {
      p.expiresAt = now() + reconnectMs;
      if (phase === 'playing' && p.admitted) match.suspendPlayer(p.id);
    }
    finishMembershipChange();
  }
  function uniqueName(name) {
    const key = value => value.normalize('NFC').toLowerCase();
    const names = new Set([...players.values()].map(p => key(p.name)));
    let candidate = name;
    for (let n = 2; names.has(key(candidate)); n++) {
      const suffix = `#${n}`;
      candidate = [...name].slice(0, MAX_NAME - suffix.length).join('') + suffix;
    }
    return candidate;
  }
  function join(socket, message) {
    if (message.protocol !== LAN_INPUT_PROTOCOL) {
      return error(socket, '房主与本机版本不一致，请更新到相同版本后重新加入。', 'protocol');
    }
    expire(now());
    let p;
    if (message.token !== undefined) {
      if (typeof message.token === 'string' && message.token.length === 36) {
        p = [...players.values()].find(player => player.token === message.token);
      }
      if (!p) return error(socket, '恢复凭证已失效，请重新加入房间。', 'resume');
      if (p.socket) return error(socket, '此玩家仍在线，请关闭原页面后再试。');
    } else {
      const name = typeof message.name === 'string' ? message.name.trim() : '';
      if (!name || [...name].length > MAX_NAME || /[\p{Cc}\p{Bidi_Control}]/u.test(name)) {
        return error(socket, '昵称须为 1–24 个字符，且不能包含控制字符。');
      }
      if (players.size >= MAX_PLAYERS) return error(socket, '房间已满（最多 4 名真人）。');
      // A guest always inherits the active room's map, even when their local selection differs.
      if (!players.size && message.map !== undefined) {
        if (!worlds.has(message.map)) return error(socket, INVALID_MAP);
        map = message.map;
      }
      const appearances = new Set([...players.values()].map(player => player.appearance));
      const appearance = [0, 1, 2, 3].find(index => !appearances.has(index));
      p = { id: randomUUID(), token: randomUUID(), name: uniqueName(name), appearance, admitted: false };
      players.set(p.id, p);
    }
    p.socket = socket;
    p.ready = false;
    p.lastSeq = -1;
    p.lastInputAt = -Infinity;
    hostId ??= p.id;
    send(socket, { type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: p.id, token: p.token, name: p.name, roomId: id });
    roomChanged();
    if (finalState) send(socket, finalState);
    return p;
  }
  const playerData = ({ id, name, appearance }) => ({ id, name, appearance });
  const frame = ({ time, clock, over, players }, events = []) => ({ type: 'state', roomId: id, matchId,
    tick, tickRate: TICK_RATE, time, clock, over, players, events: events.map(event => ({ ...event, tick })) });
  function confirmLayout(p, message) {
    if (phase === 'results') return;
    if (message.map !== map) return error(p.socket, '地图已切换，请确认当前地图。', 'layout-map');
    if (message.layoutVersion !== worlds.get(map).layoutVersion) {
      // Ignore accidental re-confirmation of an already admitted live client.
      if (phase === 'lobby' && p.ready) { p.ready = false; roomChanged(); }
      return send(p.socket, { type: 'error', code: 'layout-version', map,
        message: '地图布局版本与房主不一致。请刷新页面后重新加入。' });
    }
    if (p.ready) return;
    if (phase === 'playing') {
      const admitted = p.admitted ? match.resumePlayer(p.id) : match.addPlayer(playerData(p));
      if (!admitted) return error(p.socket, '没有可用的出生点，请重新加入。', 'spawn');
      p.admitted = true;
    }
    p.ready = true;
    roomChanged();
    if (phase === 'playing') send(p.socket, frame(match.snapshot()));
  }
  function publishState(snapshot) {
    const state = frame(snapshot, match.drainEvents());
    const timeChanged = time === null || Math.ceil(time) !== Math.ceil(snapshot.time);
    time = snapshot.time;
    if (state.over) finalState = state;
    // Everyone in this room can see settlement, but live frames require layout confirmation.
    // Live frames may be skipped for a reader that is behind; the final frame may not.
    broadcast(state, p => state.over || (p.ready && p.admitted), !state.over);
    if (state.over) {
      phase = 'results';
      roomChanged();
    } else if (timeChanged) changed();
  }
  function start(socket) {
    if (phase !== 'lobby') return error(socket, '只能在大厅开始对局。');
    const online = [...players.values()].filter(p => p.socket);
    if (!online.every(p => p.ready)) return error(socket, '请等待所有在线玩家确认当前地图后再开始。');
    try {
      const options = matchOptions?.(map);
      match = makeMatch(worlds.get(map), {
        seconds: options?.seconds ?? seconds, winScore: options?.winScore ?? winScore,
        initialSpawns: options?.initialSpawns, random, botCount,
        players: online.map(playerData),
      });
    } catch (err) {
      return error(socket, `无法开始对局：${err.message}`);
    }
    for (const p of players.values()) {
      p.admitted = Boolean(p.socket);
      p.lastSeq = -1;
      p.lastInputAt = -Infinity;
    }
    phase = 'playing';
    matchId = randomUUID();
    nextTickAt = now() + TICK_MS;
    const snapshot = match.snapshot();
    time = snapshot.time;
    roomChanged();
    publishState(snapshot);
  }
  function receive(p, message) {
    const socket = p.socket;
    if (message.type === 'layout') return confirmLayout(p, message);
    if (message.type === 'input') {
      if (!socket || phase !== 'playing' || !p.ready || !p.admitted) return;
      const input = readInput(message);
      if (!input) return error(socket, '无效的游戏输入。');
      if (input.seq > p.lastSeq) {
        p.lastSeq = input.seq;
        p.lastInputAt = now();
        match.input(p.id, input);
      }
      return;
    }
    if (!['map', 'start', 'lobby'].includes(message.type)) return error(socket, '不支持的消息类型。');
    if (p.id !== hostId) return error(socket, '此操作仅限房主。');
    if (message.type === 'start') return start(socket);
    if (message.type === 'map') {
      if (phase !== 'lobby') return error(socket, '只能在大厅选择地图。');
      if (!worlds.has(message.map)) return error(socket, INVALID_MAP);
      if (map === message.map) return;
      map = message.map;
      for (const p of players.values()) p.ready = false;
    } else {
      if (phase !== 'results') return error(socket, '只能在结算后返回大厅。');
      resetMatch();
    }
    roomChanged();
  }
  function inputsReady(at) {
    let hasQueuedInput = false;
    for (const p of players.values()) {
      if (!p.socket || !p.admitted || at - p.lastInputAt >= INPUT_ACTIVE_MS) continue;
      const depth = match.liveInputDepth(p.id);
      if (depth === undefined) continue;
      if (depth === 0) return false;
      hasQueuedInput = true;
    }
    return hasQueuedInput;
  }
  function step(at) {
    expire(at);
    if (phase !== 'playing') return;
    let due = 1;
    if (at < nextTickAt) {
      // An early step spends the next scheduled tick. The deadline stays on the same cadence.
      if (at < nextTickAt - TICK_MS || !inputsReady(at)) return;
    } else {
      due = Math.floor((at - nextTickAt) / TICK_MS) + 1;
      // Keep the next deadline strictly in the future at floating-point tick boundaries.
      if (nextTickAt + due * TICK_MS <= at) due++;
    }
    // Discard excess wall-clock debt after a stall, not simulation ticks.
    nextTickAt += due * TICK_MS;
    const count = Math.min(due, MAX_CATCH_UP_STEPS);
    for (let i = 0; i < count && phase === 'playing'; i++) {
      match.step(SUBSTEP);
      tick++;
      publishState(match.snapshot());
    }
  }
  function nextDue(at = now()) {
    let due = phase === 'playing' ? nextTickAt : Infinity;
    if (at < due && phase === 'playing' && inputsReady(at)) due -= TICK_MS;
    for (const p of players.values()) if (!p.socket) due = Math.min(due, p.expiresAt);
    return due;
  }
  return { id, join, disconnect, receive, summary, step, nextDue };
}
