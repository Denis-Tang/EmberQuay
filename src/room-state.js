import { createSnapshotBuffer, lanInterpolationOptions } from './lan-interp.js';
import { LAN_INPUT_PROTOCOL } from './lan-movement.js';
import { desktopServer } from './lan-endpoint.js';
import { isDistrict } from './districts.js';
import { isBotCount, isBotDifficulty } from './bot-gunner.js';

export const RECONNECT_BACKOFF_MS = [300, 800, 1600, 2800];
export const RECONNECT_WINDOW_MS = 8_000;

const SESSION_KEY = 'emberquay.lan.session';
const ROOM_IDS = ['1', '2'];
const NAME_LIMIT = 24;
const PRIMARIES = ['rifle', 'sniper'];
const DISCONNECTED = '联机连接已断开。请确认房主的服务器仍在运行。';
const validName = name => Boolean(name && [...name].length <= NAME_LIMIT && !/[\p{Cc}\p{Bidi_Control}]/u.test(name));
const validPrimary = value => PRIMARIES.includes(value);

export function reconnectDelay(attempt, remainingMs) {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return null;
  const step = RECONNECT_BACKOFF_MS[Math.min(Math.max(0, attempt), RECONNECT_BACKOFF_MS.length - 1)];
  return Math.min(step, remainingMs);
}

// A roster or pause update keeps the same cache. Even a replay on the same map gets a new one.
export function roomTransition(previous, room, id) {
  const host = room.hostId === id;
  const canPause = host && room.phase === 'playing' && !room.players.some(p => p.connected && p.id !== id);
  let screen = room.phase;
  if (screen === 'menu' && !host) screen = 'waiting';
  if (screen === 'playing') {
    if (room.paused) screen = 'paused';
    else if (!room.players.some(p => p.id === id && p.ready)) screen = 'loading';
  }
  const cache = previous?.matchId === room.matchId ? previous.cache : {
    latest: null, events: [], seq: 0, predictor: null,
    // Only the desktop single room calls this transition. Its owner must have
    // joined through the private loopback listener, even when friends are online.
    snapshots: createSnapshotBuffer(lanInterpolationOptions(room.tickRate), host && room.tickRate === 60),
  };
  return { matchId: room.matchId, host, canPause, screen, cache };
}

/**
 * Headless, zero-DOM / zero-WebGL LAN session driver for unified single-shell UIs
 * (Desktop Host, Desktop Guest via `serverUrl`, and Browser Guest).
 */
export function connectLanSession({
  serverUrl = null,
  owner = null,
  map,
  district = 'cyber',
  primary = 'rifle',
  botCount: initialBotCount,
  botDifficulty: initialBotDifficulty,
  video: videoPref = 'auto',
  single: initialSingle = Boolean(owner),
  onRoomChange,
  onStatus,
  onDisconnect,
  onError,
  WebSocketImpl = globalThis.WebSocket,
  locationHref = globalThis.location?.href ?? 'http://127.0.0.1:4174/?lan=1',
  sessionStorageImpl = globalThis.sessionStorage,
  localStorageImpl = globalThis.localStorage,
  now = () => performance.now(),
  setTimer = (...args) => setTimeout(...args),
  clearTimer = id => clearTimeout(id),
  canCaptureVideo,
  canPlaybackVideo,
} = {}) {
  const here = new URL(locationHref);
  const resolvedServer = serverUrl ? new URL(String(serverUrl)) : desktopServer(here);
  const origin = resolvedServer ?? here;
  const endpoint = new URL('/ws', origin);
  endpoint.protocol = origin.protocol === 'https:' ? 'wss:' : 'ws:';
  const initialMap = isDistrict(map) ? map : isDistrict(district) ? district : 'cyber';
  const friendProfileKey = 'emberquay.friend.' + origin.origin;

  function readSavedSession() {
    if (owner || !sessionStorageImpl) return null;
    try {
      const saved = JSON.parse(sessionStorageImpl.getItem(SESSION_KEY));
      if (ROOM_IDS.includes(saved?.roomId) && typeof saved.token === 'string' && saved.token) return saved;
    } catch { /* Storage may be disabled. */ }
    return null;
  }
  function writeSavedSession(saved) {
    if (owner || !sessionStorageImpl) return;
    try {
      if (saved) sessionStorageImpl.setItem(SESSION_KEY, JSON.stringify(saved));
      else sessionStorageImpl.removeItem(SESSION_KEY);
    } catch { /* The current connection does not depend on storage. */ }
  }
  let cachedProfile = null;
  function readFriendProfile() {
    if (owner) return null;
    try {
      const raw = localStorageImpl?.getItem(friendProfileKey);
      if (raw) cachedProfile = JSON.parse(raw);
    } catch { /* Storage may be disabled. */ }
    return cachedProfile;
  }
  function writeFriendProfile(next) {
    if (owner) return;
    cachedProfile = next;
    try { localStorageImpl?.setItem(friendProfileKey, JSON.stringify(next)); }
    catch { /* Keep in memory for this page. */ }
  }
  readFriendProfile();

  let socket = null, connection = 'idle', joining = null, problem = '', warning = '', retryUntil = 0;
  let resume = readSavedSession(), id = null, roomId = null, room = null;
  let single = Boolean(initialSingle), view = null, rooms = null, selected = resume?.roomId ?? '1';
  let left = false, chosenPrimary = validPrimary(primary) ? primary : 'rifle';
  let reconnecting = null, reconnectTimer = null, reconnectDeadlineTimer = null;
  let fellBackToLocal = false, video = false, receiveVideo = null;
  let canVideo;
  if (videoPref === false) {
    canVideo = false;
  } else if (owner) {
    canVideo = canCaptureVideo ?? (typeof RTCPeerConnection === 'function' &&
      typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function');
  } else {
    canVideo = canPlaybackVideo ?? (typeof RTCPeerConnection === 'function' &&
      typeof HTMLVideoElement !== 'undefined' && typeof HTMLVideoElement.prototype.getVideoPlaybackQuality === 'function' &&
      here.searchParams.get('render') !== 'local');
  }

  const emptyCache = () => ({ latest: null, events: [], seq: 0, snapshots: createSnapshotBuffer() });
  let cache = emptyCache();
  const roomListeners = new Set(), statusListeners = new Set(), disconnectListeners = new Set(), errorListeners = new Set();
  if (onRoomChange) roomListeners.add(onRoomChange);
  if (onStatus) statusListeners.add(onStatus);
  if (onDisconnect) disconnectListeners.add(onDisconnect);
  if (onError) errorListeners.add(onError);

  let readySettled = false, resolveReady;
  const ready = new Promise(done => { resolveReady = done; });
  function settleReady() {
    if (readySettled) return;
    readySettled = true;
    resolveReady(session);
  }

  const WS_OPEN = WebSocketImpl?.OPEN ?? 1;
  const socketOpen = () => Boolean(socket && socket.readyState === WS_OPEN);
  const selectedRoom = () => rooms?.get(selected) ?? null;
  const ownLayoutReady = () => Boolean(room?.players.some(player => player.id === id && player.ready === true && player.connected !== false));
  const closeForNavigation = () => { try { socket?.close(); } catch {} };

  function clearReconnectTimers() {
    if (reconnectTimer != null) { clearTimer(reconnectTimer); reconnectTimer = null; }
    if (reconnectDeadlineTimer != null) { clearTimer(reconnectDeadlineTimer); reconnectDeadlineTimer = null; }
  }

  function snapshotStatus() {
    return {
      connection,
      single,
      id,
      room,
      summary: selectedRoom(),
      joining: joining ? { ...joining } : null,
      reconnecting: reconnecting ? { ...reconnecting } : null,
      problem,
      retryUntil,
      warning,
      primary: chosenPrimary,
      video: video && !owner,
      broadcast: video && Boolean(owner),
      localVideoFallback: fellBackToLocal,
      hasResume: Boolean(resume?.token),
    };
  }

  function emitStatus() {
    if (left) return;
    const snap = snapshotStatus();
    for (const listener of statusListeners) listener(snap);
  }

  function emitRoom(nextRoom) {
    for (const listener of roomListeners) listener(nextRoom);
  }

  function send(message) {
    if (!socketOpen()) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  function returnToJoin(reason, shouldReconnect) {
    clearReconnectTimers();
    reconnecting = null;
    connection = 'closed';
    problem = reason ?? '';
    id = roomId = room = view = joining = resume = null;
    video = false;
    if (!owner) writeSavedSession(null);
    cache = emptyCache();
    emitRoom(null);
    emitStatus();
    if (shouldReconnect && !left) connect();
  }

  function scheduleGuestReconnect(reason) {
    const at = now();
    if (!reconnecting) {
      reconnecting = {
        attempt: 0,
        maxAttempts: RECONNECT_BACKOFF_MS.length,
        startedAt: at,
        deadline: at + RECONNECT_WINDOW_MS,
        nextRetryAt: 0,
        reason: reason || DISCONNECTED,
      };
      // Reset active room pointers while keeping resume token & sessionStorage intact.
      id = roomId = room = view = null;
      video = false;
      cache = emptyCache();
      emitRoom(null);
    }
    const remaining = reconnecting.deadline - at;
    const delay = reconnectDelay(reconnecting.attempt, remaining);
    if (delay === null) {
      returnToJoin('重连超时，请重新加入房间。', false);
      return;
    }
    reconnecting.attempt += 1;
    reconnecting.nextRetryAt = at + delay;
    clearReconnectTimers();
    reconnectDeadlineTimer = setTimer(() => {
      if (left || !reconnecting) return;
      const stale = socket;
      socket = null;
      try { stale?.close(); } catch {}
      returnToJoin('重连超时，请重新加入房间。', false);
    }, Math.max(0, reconnecting.deadline - at));
    reconnectTimer = setTimer(() => {
      reconnectTimer = null;
      if (!left && reconnecting) connect({ keepReconnect: true });
    }, delay);
    emitStatus();
  }

  function requestJoin(request) {
    if (!socketOpen() || joining || id != null) return false;
    problem = '';
    const payload = {
      type: 'join',
      protocol: LAN_INPUT_PROTOCOL,
      ...(single && canVideo && { video: true }),
      primary: chosenPrimary,
      ...request,
    };
    if (send(payload)) {
      joining = { roomId: payload.roomId, name: payload.name, token: payload.token };
      emitStatus();
      return true;
    }
    problem = '无法发送加入请求，请重试。';
    emitStatus();
    return false;
  }

  function tryResume() {
    if (resume?.token) requestJoin({ roomId: resume.roomId, token: resume.token });
  }

  function receiveRoom(message) {
    if (id == null || roomId !== message.roomId || !Array.isArray(message.players)) return;
    if (single) {
      if (!isDistrict(message.map) || !['menu', 'loading', 'playing', 'results'].includes(message.phase)) return;
      if (room?.matchId !== message.matchId) problem = '';
      room = message;
      view = roomTransition(view, room, id);
      cache = view.cache;
      if (!owner) {
        const self = room.players.find(p => p.id === id);
        if (self) {
          if (resume && resume.name !== self.name) {
            resume = { ...resume, name: self.name };
            writeSavedSession(resume);
          }
          const prev = readFriendProfile();
          if (prev && (prev.name !== self.name || prev.appearance !== self.appearance)) {
            writeFriendProfile({ ...prev, name: self.name, appearance: self.appearance });
          }
        }
      }
      settleReady();
      emitStatus();
      emitRoom(room);
      return;
    }
    if (!['lobby', 'playing', 'results'].includes(message.phase)) return;
    room = message;
    if (room.phase === 'lobby') {
      if (!cache.latest?.over) cache.latest = null;
      cache.events = [];
    } else if (cache.latest?.matchId !== room.matchId) {
      cache.latest = null;
      cache.events = [];
    }
    settleReady();
    emitStatus();
    emitRoom(room);
  }

  function receiveState(message) {
    if (id == null || (message.roomId != null && message.roomId !== roomId) || message.matchId == null ||
      !Number.isFinite(message.tick) || !Array.isArray(message.players)) return;
    if (single && message.matchId !== room?.matchId) return;
    const batch = Array.isArray(message.events) ? message.events.map((event, eventIndex) => ({
      ...event, tick: event.tick ?? message.tick, eventIndex,
    })) : [];
    const receivedAt = now();
    if (!room || room.phase === 'lobby' || room.matchId !== message.matchId) return;
    if (cache.latest?.matchId === message.matchId && message.tick <= cache.latest.tick) return;
    const first = cache.latest?.matchId !== message.matchId;
    if (first && !single) {
      cache.snapshots = createSnapshotBuffer(lanInterpolationOptions(message.tickRate ?? room.tickRate));
    }
    cache.latest = message;
    cache.snapshots.push(message, receivedAt);
    cache.events.push(...batch);
    if (single && (message.over || first)) {
      emitStatus();
      emitRoom(room);
    }
  }

  async function connect({ keepReconnect = false } = {}) {
    if (left) return;
    if (!keepReconnect) {
      clearReconnectTimers();
      reconnecting = null;
    }
    connection = 'connecting';
    joining = null;
    problem = '';
    id = roomId = room = view = rooms = null;
    cache = emptyCache();
    let ws, ticket;
    emitStatus();
    try {
      if (owner) ticket = await owner.session();
      if (left) return;
      const url = ticket ? new URL('/ws', ticket.url) : endpoint;
      if (ticket) url.protocol = 'ws:';
      ws = new WebSocketImpl(url.href);
    } catch (err) {
      problem = err?.message ?? String(err);
      connection = 'closed';
      for (const listener of errorListeners) listener({ code: 'connect', message: problem });
      emitStatus();
      return;
    }
    socket = ws;
    ws.addEventListener('open', () => {
      if (socket !== ws || left) return;
      connection = 'open';
      if (ticket) {
        requestJoin({
          roomId: '1', name: '房主', map: initialMap, primary: chosenPrimary, hostToken: ticket.hostToken,
          ...(isBotCount(initialBotCount) && { botCount: initialBotCount }),
          ...(isBotDifficulty(initialBotDifficulty) && { botDifficulty: initialBotDifficulty }),
        });
        ticket = null;
      } else tryResume();
      emitStatus();
    });
    ws.addEventListener('message', event => {
      if (socket !== ws || left) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message?.type === 'rooms' && Array.isArray(message.rooms)) {
        const firstList = !rooms;
        if (firstList && message.rooms.length === 1 && message.rooms[0]?.id === '1' &&
          ['menu', 'loading', 'playing', 'results'].includes(message.rooms[0].phase)) {
          single = true;
          selected = '1';
        }
        rooms = new Map(message.rooms.filter(entry => ROOM_IDS.includes(entry?.id)).map(entry => [entry.id, entry]));
        if (firstList && id == null && !resume && !joining && !selectedRoom()?.joinable) {
          selected = ROOM_IDS.find(key => rooms.get(key)?.joinable) ?? selected;
        }
        emitStatus();
      } else if (message?.type === 'joined' && joining && message.roomId === joining.roomId && message.id != null) {
        if (message.protocol !== LAN_INPUT_PROTOCOL) {
          joining = null;
          problem = '房主与本机版本不一致，请双方更新到相同版本后重新加入。';
          send({ type: 'leave' });
          ws.close();
          emitStatus();
          return;
        }
        clearReconnectTimers();
        reconnecting = null;
        id = message.id;
        video = single && canVideo && message.video === true;
        roomId = selected = message.roomId;
        const acceptedName = typeof message.name === 'string' ? message.name : joining.name ?? resume?.name ?? '';
        if (owner) warning = message.warning ?? '';
        if (!owner && single) {
          const prev = readFriendProfile();
          writeFriendProfile({
            name: acceptedName,
            appearance: message.appearance ?? prev?.appearance ?? 0,
            friendKey: message.friendKey ?? prev?.friendKey,
          });
        }
        joining = null;
        problem = '';
        if (typeof message.token === 'string' && message.token) {
          resume = { roomId, name: acceptedName, token: message.token };
          writeSavedSession(resume);
        }
        emitStatus();
      } else if (message?.type === 'room') {
        receiveRoom(message);
      } else if (message?.type === 'state') {
        receiveState(message);
      } else if (message?.type === 'video' && video && room?.phase === 'playing' && message.matchId === room.matchId) {
        receiveVideo?.(message);
      } else if (message?.type === 'error') {
        if (message.code === 'layout-map' || (message.code === 'layout-version' && message.map != null && message.map !== room?.map)) return;
        if (id == null && joining?.token && (message.code === 'resume' || message.code === 'online' || message.code === 'closed')) {
          resume = null;
          writeSavedSession(null);
          clearReconnectTimers();
          reconnecting = null;
        }
        joining = null;
        if (single && message.retryMs > 0) retryUntil = now() + message.retryMs;
        problem = typeof message.message === 'string' ? message.message : '服务器拒绝了这项操作。';
        for (const listener of errorListeners) listener(message);
        emitStatus();
      }
    });
    ws.addEventListener('close', event => {
      if (socket !== ws || left) return;
      const wasSeated = id != null;
      socket = null;
      connection = 'closed';
      joining = null;
      if (single) {
        if (event.code === 1000) {
          returnToJoin(event.reason || problem || DISCONNECTED, false);
        } else if (owner && (wasSeated || reconnecting)) {
          emitRoom(null);
          connect();
        } else if (!owner && resume?.token && (wasSeated || reconnecting)) {
          scheduleGuestReconnect(event.reason || problem || DISCONNECTED);
        } else {
          returnToJoin(event.reason || problem || DISCONNECTED, false);
        }
      } else {
        for (const listener of disconnectListeners) listener(DISCONNECTED);
        id = roomId = room = rooms = null;
        cache = emptyCache();
        emitStatus();
      }
    });
  }

  const session = {
    ready,
    get id() { return id; },
    get room() { return room; },
    get latest() { return cache.latest; },
    get single() { return single; },
    get view() { return view; },
    get menu() { return null; },
    get connected() { return socketOpen(); },
    get connection() { return connection; },
    get summary() { return selectedRoom(); },
    get rooms() { return rooms; },
    get joining() { return joining ? { ...joining } : null; },
    get reconnecting() { return reconnecting ? { ...reconnecting } : null; },
    get problem() { return problem; },
    get retryUntil() { return retryUntil; },
    get warning() { return warning; },
    get primary() { return chosenPrimary; },
    get hasResume() { return Boolean(resume?.token); },
    get savedFriendProfile() { return readFriendProfile(); },
    get video() { return video && !owner; },
    get broadcast() { return video && Boolean(owner); },
    get localVideoFallback() { return fellBackToLocal; },
    status: snapshotStatus,
    onVideo(listener) { receiveVideo = listener; },
    disableVideo() {
      if (!video || owner) return;
      session.signal(room?.hostId, 'stop');
      canVideo = video = false;
      fellBackToLocal = true;
      emitStatus();
    },
    signal(to, kind, data) {
      if (!video || room?.phase !== 'playing') return false;
      const message = {
        type: 'video', matchId: room.matchId, to, kind,
        ...(kind === 'styles' || kind === 'playback' || kind === 'look' ? { [kind]: data } : { sdp: data }),
      };
      return new TextEncoder().encode(JSON.stringify(message)).length <= 4096 && send(message);
    },
    join({ name: rawName, appearance, password, friendKey, primary: joinPrimary, map: joinMap, roomId: targetRoomId = selected } = {}) {
      const trimmed = typeof rawName === 'string' ? rawName.trim() : '';
      if (!validName(trimmed)) {
        problem = `请输入 1–${NAME_LIMIT} 个字符的昵称，不可包含控制字符或文字方向控制符。`;
        emitStatus();
        return false;
      }
      if (joinPrimary !== undefined && validPrimary(joinPrimary)) chosenPrimary = joinPrimary;
      const saved = readFriendProfile();
      const effectiveKey = friendKey !== undefined ? friendKey : saved?.friendKey;
      return requestJoin({
        roomId: targetRoomId,
        name: trimmed,
        primary: chosenPrimary,
        ...(appearance !== undefined && { appearance }),
        ...(effectiveKey && { friendKey: effectiveKey }),
        ...(password !== undefined && { password }),
        ...(joinMap !== undefined && { map: joinMap }),
      });
    },
    retryConnect() {
      if (left || connection === 'connecting' || connection === 'open') return false;
      connect();
      return true;
    },
    startMatch(targetMap) {
      if (id == null) return false;
      return send({ type: 'start', ...(single && targetMap !== undefined ? { map: targetMap } : {}) });
    },
    selectMap(targetMap) {
      if (id == null || !isDistrict(targetMap)) return false;
      return send({ type: 'map', map: targetMap });
    },
    changeMap(targetMap) {
      if (id == null || !room || !isDistrict(targetMap)) return false;
      if (single && room.phase === 'playing') return send({ type: 'changeMap', map: targetMap, matchId: room.matchId });
      if (room.phase === 'menu' || room.phase === 'lobby') return send({ type: 'map', map: targetMap });
      return false;
    },
    returnToLobby() {
      if (id == null || !room) return false;
      if (single && (room.phase === 'playing' || room.phase === 'loading')) {
        return send({ type: 'lobby', matchId: room.matchId });
      }
      if (room.phase === 'results') return send({ type: 'lobby' });
      return false;
    },
    requestLobby() { return session.returnToLobby(); },
    pause() { return Boolean(room?.phase === 'playing' && send({ type: 'pause', matchId: room.matchId })); },
    resume() { return Boolean(room?.phase === 'playing' && send({ type: 'resume', matchId: room.matchId })); },
    setPassword(password) { return id != null && send({ type: 'password', password }); },
    setBotConfig({ botCount, botDifficulty } = {}) {
      if (id == null) return false;
      const payload = { type: 'botConfig' };
      if (botCount !== undefined) {
        if (!isBotCount(botCount)) return false;
        payload.botCount = botCount;
      }
      if (botDifficulty !== undefined) {
        if (!isBotDifficulty(botDifficulty)) return false;
        payload.botDifficulty = botDifficulty;
      }
      if (payload.botCount === undefined && payload.botDifficulty === undefined) return false;
      return send(payload);
    },
    kick(playerId) { return id != null && send({ type: 'kick', id: playerId }); },
    setPrimary(next) {
      if (!validPrimary(next)) return false;
      chosenPrimary = next;
      emitStatus();
      if (id != null && (room?.phase === 'menu' || room?.phase === 'lobby')) {
        return send({ type: 'profile', primary: chosenPrimary });
      }
      return true;
    },
    updateProfile({ name: nextName, appearance, primary: nextPrimary } = {}) {
      if (nextPrimary !== undefined) {
        if (!validPrimary(nextPrimary)) return false;
        chosenPrimary = nextPrimary;
      }
      if (id == null || !room || (room.phase !== 'menu' && room.phase !== 'lobby')) {
        emitStatus();
        return false;
      }
      const payload = { type: 'profile' };
      if (nextName !== undefined) payload.name = nextName;
      if (appearance !== undefined) payload.appearance = appearance;
      if (nextPrimary !== undefined) payload.primary = nextPrimary;
      emitStatus();
      return send(payload);
    },
    command(type, targetMap) { return send({ type, map: targetMap, matchId: room?.matchId }); },
    confirmLayout(layoutVersion, overridePrimary) {
      if (!room) return false;
      const p = validPrimary(overridePrimary) ? overridePrimary : chosenPrimary;
      return send({ type: 'layout', map: room.map, matchId: room.matchId, layoutVersion, primary: p });
    },
    sampleRemote(at) { return cache.snapshots.sample(at); },
    takeEvents() {
      const batch = cache.events;
      cache.events = [];
      return batch;
    },
    sendInput(fields) {
      if (id == null || room?.phase !== 'playing' || room.paused || (single && !ownLayoutReady())) return false;
      if (!send({ ...fields, type: 'input', seq: cache.seq + 1, ...(single && { matchId: room.matchId }) })) return false;
      return ++cache.seq;
    },
    cancelReconnect() {
      clearReconnectTimers();
      reconnecting = null;
      const stale = socket;
      socket = null;
      try { stale?.close(1000, '已取消重连'); } catch {}
      returnToJoin('', false);
    },
    leave({ reconnect = false } = {}) {
      if (left) return;
      clearReconnectTimers();
      reconnecting = null;
      if (!owner) {
        resume = null;
        writeSavedSession(null);
      }
      if (id != null) send({ type: 'leave' });
      const active = socket;
      socket = null;
      try { active?.close(1000, '已离开房间'); } catch {}
      if (!owner && single && reconnect) {
        returnToJoin('', true);
        return;
      }
      left = true;
      id = roomId = room = view = joining = null;
      video = false;
      cache = emptyCache();
      if (typeof window !== 'undefined' && window.removeEventListener) {
        window.removeEventListener('pagehide', closeForNavigation);
      }
      emitRoom(null);
      roomListeners.clear();
      statusListeners.clear();
      disconnectListeners.clear();
      errorListeners.clear();
    },
    dispose() { session.leave({ reconnect: false }); },
    onRoomChange(listener) {
      roomListeners.add(listener);
      return () => roomListeners.delete(listener);
    },
    onStatus(listener) {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    onDisconnect(listener) {
      disconnectListeners.add(listener);
      return () => disconnectListeners.delete(listener);
    },
    onError(listener) {
      errorListeners.add(listener);
      return () => errorListeners.delete(listener);
    },
  };

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', closeForNavigation);
  }
  connect();
  return session;
}

/**
 * Convenience wrapper for Desktop Room sessions (resolves once initial `room` state arrives,
 * or rejects cleanly if acquiring the owner session fails before ready).
 */
export function openDesktopRoomSession(options = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let session;
    const fail = message => {
      if (settled) return;
      settled = true;
      session?.dispose();
      reject(new Error(message || '无法连接桌面房间。'));
    };
    session = connectLanSession({
      ...options,
      single: true,
      onError(err) {
        options.onError?.(err);
        if (!settled && (err?.code === 'connect' || err?.code === 'host' || err?.code === 'protocol')) {
          fail(err.message);
        }
      },
      onStatus(st) {
        options.onStatus?.(st);
        if (!settled && st.connection === 'closed' && !st.reconnecting) {
          fail(st.problem);
        }
      },
    });
    if (settled) {
      session.dispose();
      return;
    }
    session.ready.then(readySession => {
      if (settled) return;
      settled = true;
      resolve(readySession);
    });
  });
}
