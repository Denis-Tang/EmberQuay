import { randomUUID } from 'node:crypto';
import { createFriends } from './friends.mjs';
import { normalizeStyles, STYLE_IDS } from '../src/viewmodel-styles.js';
import { BUTTONS, LAN_INPUT_PROTOCOL, LAN_WEAPONS, PITCH_LIMIT, SUBSTEP, validInputButtons, yawAngle } from '../src/lan-movement.js';
import { DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, isBotCount, isBotDifficulty, normalizeBotCount, normalizeBotDifficulty } from '../src/bot-gunner.js';

const MAX_PLAYERS = 4;
const MAX_NAME = 24;
export const TICK_RATE = 1 / SUBSTEP;
const TICK_MS = 1000 / TICK_RATE;
const MAX_CATCH_UP_STEPS = 8; // About 133 ms of simulation, as at 30 Hz.
const INPUT_ACTIVE_MS = 100;
const INVALID_MAP = '地图无效，请从大厅的地图列表中选择。';
const PRIMARIES = ['rifle', 'sniper'];
const APPEARANCES = [0, 1, 2, 3];
const validPrimary = value => PRIMARIES.includes(value);
const parseName = value => {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && [...name].length <= MAX_NAME && !/[\p{Cc}\p{Bidi_Control}]/u.test(name) ? name : null;
};

function readInput(message) {
  const { seq, yaw, pitch, weapon, heavy, view, active = false, aimTap, fireTap, autoRezoom, handStyle, weaponStyle } = message;
  if (!Number.isSafeInteger(seq) || seq < 0 || !Number.isFinite(yaw) || !Number.isFinite(pitch) ||
      Math.abs(pitch) > Math.PI / 2 || typeof weapon !== 'string' || !Object.hasOwn(LAN_WEAPONS, weapon) ||
      !validInputButtons(message)) return null;
  return { seq, yaw: yaw % (2 * Math.PI), pitch, weapon, heavy, active, aimTap, fireTap, autoRezoom,
    ...(handStyle !== undefined ? { handStyle } : {}),
    ...(STYLE_IDS.includes(weaponStyle) ? { weaponStyle } : {}),
    ...(Number.isFinite(view) ? { view } : {}),
    ...Object.fromEntries(BUTTONS.map(button => [button, message[button]])) };
}

export function createLanRoom({ id, worlds, seconds, winScore, random, makeMatch, matchOptions,
  botCount: initialBotCount = DEFAULT_BOT_COUNT, botDifficulty: initialBotDifficulty = DEFAULT_BOT_DIFFICULTY,
  reconnectMs, desktop = false, store, unicast, send, changed, now = () => performance.now() }) {
  const players = new Map();
  const profiles = desktop && createFriends(store, now);
  const menu = desktop ? 'menu' : 'lobby';
  const defaultBotCount = normalizeBotCount(initialBotCount);
  const defaultBotDifficulty = normalizeBotDifficulty(initialBotDifficulty);
  let botCount = defaultBotCount, botDifficulty = defaultBotDifficulty;
  let paused = false, accepting = true;
  let phase = menu, map = 'cyber', hostId = null, matchId = null, match = null, finalState = null;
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
    const state = { type: 'room', roomId: id, phase, hostId, map, matchId,
      ...(desktop && { paused, passwordRequired: profiles.required }), botCount, botDifficulty, tickRate: TICK_RATE,
      layoutVersion: worlds.get(map).layoutVersion,
      players: [...players.values()].map(p => ({ id: p.id, name: p.name, appearance: p.appearance,
        primary: p.primary ?? 'rifle', connected: Boolean(p.socket), ready: p.ready, kind: 'human' })) };
    broadcast(state, p => !desktop || p.id !== hostId);
    const host = desktop && players.get(hostId)?.socket;
    if (host) send(host, { ...state, players: state.players.map(p => ({ ...p, stats: players.get(p.id).profile?.stats,
      ...(p.id !== hostId && players.get(p.id).video && { video: true }) })) });
    changed();
  }
  const friends = () => [...players.values()].filter(p => !p.local);
  function activity() {
    return { inMatch: phase === 'loading' || phase === 'playing', friends: friends().filter(p => p.socket).length };
  }
  function full() {
    return players.size >= MAX_PLAYERS - (desktop && !hostId ? 1 : 0);
  }
  function setAccepting(value) {
    accepting = value;
    changed();
  }
  function summary() {
    return { id, phase: desktop || players.size ? phase : 'empty', hostName: players.get(hostId)?.name ?? null,
      map, time: time === null ? null : Math.ceil(time), humans: players.size, maxPlayers: MAX_PLAYERS,
      botCount, botDifficulty, joinable: accepting && !full(), ...(desktop && { accepting, passwordRequired: profiles.required }) };
  }
  function resetMatch() {
    phase = menu;
    paused = false;
    matchId = match = finalState = time = null;
    tick = nextTickAt = 0;
    for (const p of players.values()) { p.ready = p.admitted = p.waiting = false; }
  }
  function resetToMenu({ silent = false } = {}) {
    if (desktop && phase === 'playing' && match) profiles.settle(match, players);
    if (phase !== menu) {
      resetMatch();
      if (!silent) roomChanged();
    }
  }
  function finishMembershipChange() {
    if (!desktop && !players.has(hostId)) hostId = [...players.values()].find(p => p.socket)?.id ?? players.keys().next().value ?? null;
    if (!players.size) {
      resetMatch();
      map = 'cyber';
      botCount = defaultBotCount;
      botDifficulty = defaultBotDifficulty;
    }
    roomChanged();
  }
  function drop(p) {
    if (p.profile && phase === 'playing' && p.admitted) profiles.settle(match, players, p);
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
    const owner = desktop && p.id === hostId;
    if (leave && !owner) drop(p);
    else {
      p.expiresAt = owner ? Infinity : now() + reconnectMs;
      if (phase === 'playing' && p.admitted) match.suspendPlayer(p.id);
    }
    finishMembershipChange();
  }
  function disconnectFriends(target, reason = '房主已断开朋友连接') {
    if (typeof target === 'string') {
      reason = target;
      target = undefined;
    }
    for (const p of friends()) {
      if (target && p !== target) continue;
      const socket = p.socket;
      p.socket = null;
      drop(p);
      socket?.close(1000, reason);
    }
    finishMembershipChange();
  }
  function uniqueName(name, excludeId = null) {
    const key = value => value.normalize('NFC').toLowerCase();
    const names = new Set([...players.values()].filter(p => p.id !== excludeId).map(p => key(p.name)));
    let candidate = name;
    for (let n = 2; names.has(key(candidate)); n++) {
      const suffix = `#${n}`;
      candidate = [...name].slice(0, MAX_NAME - suffix.length).join('') + suffix;
    }
    return candidate;
  }
  function join(socket, message, { owner = false, local = false, address, connected = () => true } = {}) {
    if (message.protocol !== LAN_INPUT_PROTOCOL) {
      return error(socket, '房主与本机版本不一致，请更新到相同版本后重新加入。', 'protocol');
    }
    if (desktop && !owner && message.token === undefined && accepting && profiles.required) {
      return profiles.verify(message.password, address).then(problem => {
        if (!connected()) return;
        if (problem) { send(socket, { type: 'error', ...problem }); return; }
        return admitSeat(socket, message, owner, local);
      });
    }
    return admitSeat(socket, message, owner, local);
  }
  function admitSeat(socket, message, owner, local) {
    expire(now());
    if (message.primary !== undefined && !validPrimary(message.primary)) {
      return error(socket, '请选择有效的主武器。');
    }
    let p, friendKey;
    if (owner && hostId) {
      if (phase === menu && message.map !== undefined && !worlds.has(message.map)) {
        return error(socket, INVALID_MAP);
      }
      if (phase === menu && message.botCount !== undefined && !isBotCount(message.botCount)) {
        return error(socket, 'BOT 数量须为 0 到 10 的整数。');
      }
      if (phase === menu && message.botDifficulty !== undefined && !isBotDifficulty(message.botDifficulty)) {
        return error(socket, '请选择有效的 BOT 难度。');
      }
      p = players.get(hostId);
      // Reload may beat the close event for the old page. Retire its connection first.
      if (p.socket) {
        p.socket.close(1000, '房主页面已重载');
        disconnect(p, false);
      }
      if (phase === menu && message.map !== undefined && worlds.has(message.map) && map !== message.map) {
        map = message.map;
        for (const player of players.values()) player.ready = false;
      }
      if (phase === menu && message.botCount !== undefined) botCount = message.botCount;
      if (phase === menu && message.botDifficulty !== undefined) botDifficulty = message.botDifficulty;
      if (message.primary !== undefined) p.primary = message.primary;
    } else if (!owner && message.token !== undefined) {
      if (typeof message.token === 'string' && message.token.length === 36) {
        p = [...players.values()].find(player => player.token === message.token);
      }
      if (!p) return error(socket, '恢复凭证已失效，请重新加入房间。', 'resume');
      if (p.socket) {
        if (desktop) return error(socket, '此玩家已在线，请关闭原页面后再试。', 'online');
        return error(socket, '此玩家仍在线，请关闭原页面后再试。');
      }
      if (message.primary !== undefined) p.primary = message.primary;
    } else {
      if (!owner && !accepting) return error(socket, '房主已关闭新加入。', 'closed');
      const profile = desktop && !owner && profiles.lookup(message.friendKey);
      if (profile && friends().some(other => other.profile === profile)) {
        return error(socket, '此档案已在线或正在等待重连。', 'online');
      }
      const name = parseName(message.name);
      if (!name) {
        return error(socket, '昵称须为 1–24 个字符，且不能包含控制字符。');
      }
      if (!owner && full()) return error(socket, '房间已满（最多 4 名真人）。');
      // A guest always inherits the active room's map, even when their local selection differs.
      const configuresRoom = owner || (!desktop && !players.size);
      if (configuresRoom && message.map !== undefined) {
        if (!worlds.has(message.map)) return error(socket, INVALID_MAP);
        map = message.map;
      }
      if (configuresRoom && message.botCount !== undefined) {
        if (!isBotCount(message.botCount)) return error(socket, 'BOT 数量须为 0 到 10 的整数。');
        botCount = message.botCount;
      }
      if (configuresRoom && message.botDifficulty !== undefined) {
        if (!isBotDifficulty(message.botDifficulty)) return error(socket, '请选择有效的 BOT 难度。');
        botDifficulty = message.botDifficulty;
      }
      const appearances = new Set([...players.values()].map(player => player.appearance));
      const requested = desktop && !owner ? message.appearance ?? profile?.appearance : undefined;
      if (requested !== undefined && !APPEARANCES.includes(requested)) return error(socket, '请选择有效外观。');
      const appearance = requested ?? APPEARANCES.find(index => !appearances.has(index));
      p = { id: randomUUID(), token: owner ? undefined : randomUUID(), name: uniqueName(name), appearance,
        primary: message.primary ?? 'rifle', admitted: false };
      if (desktop && !owner) friendKey = profiles.register(p, profile);
      players.set(p.id, p);
    }
    p.local = desktop ? owner : local;
    p.video = desktop && message.video === true && (owner || Boolean(players.get(hostId)?.video));
    p.socket = socket;
    p.ready = false;
    p.lastSeq = -1;
    p.lastInputAt = -Infinity;
    if (owner || !desktop) hostId ??= p.id;
    send(socket, { type: 'joined', protocol: LAN_INPUT_PROTOCOL, id: p.id, token: p.token, name: p.name, roomId: id,
      ...(desktop && { appearance: p.appearance }), ...(friendKey && { friendKey }),
      ...(p.video && { video: true }),
      ...(owner && store?.warning && { warning: store.warning }) });
    if (owner && store) store.warning = '';
    roomChanged();
    if (finalState) send(socket, finalState);
    return p;
  }
  const playerData = ({ id, name, appearance, primary }) => ({ id, name, appearance, primary });
  const frame = ({ time, clock, over, players }, events = []) => ({ type: 'state', roomId: id, matchId,
    tick, tickRate: TICK_RATE, time, clock, over, players, events: events.map(event => ({ ...event, tick })) });
  function admit(p) {
    const ok = p.admitted ? match.resumePlayer(p.id) : match.addPlayer(playerData(p));
    if (ok) p.admitted = true;
    else {
      p.ready = false;
      error(p.socket, '没有可用的出生点，请重新加入。', 'spawn');
    }
    return ok;
  }
  function updateProfile(p, message) {
    if (phase !== menu) return error(p.socket, '只能在等待区修改资料。');
    let nextName, nextAppearance, nextPrimary;
    if (message.name !== undefined) {
      const parsed = parseName(message.name);
      if (!parsed) return error(p.socket, '昵称须为 1–24 个字符，且不能包含控制字符。');
      nextName = uniqueName(parsed, p.id);
    }
    if (message.appearance !== undefined) {
      if (!APPEARANCES.includes(message.appearance)) return error(p.socket, '请选择有效外观。');
      nextAppearance = message.appearance;
    }
    if (message.primary !== undefined) {
      if (!validPrimary(message.primary)) return error(p.socket, '请选择有效的主武器。');
      nextPrimary = message.primary;
    }
    let dirty = false, profileDirty = false;
    if (nextName !== undefined && nextName !== p.name) { p.name = nextName; dirty = profileDirty = true; }
    if (nextAppearance !== undefined && nextAppearance !== p.appearance) { p.appearance = nextAppearance; dirty = profileDirty = true; }
    if (nextPrimary !== undefined && nextPrimary !== p.primary) { p.primary = nextPrimary; dirty = true; }
    if (desktop && p.profile && profileDirty) {
      p.profile.name = p.name;
      p.profile.appearance = p.appearance;
      store?.saveFriends();
    }
    if (dirty) roomChanged();
  }
  function confirmLayout(p, message) {
    if (desktop && (!matchId || message.matchId !== matchId)) return error(p.socket, '请确认当前对局。', 'match');
    if (phase === 'results') return;
    if (message.map !== map) return error(p.socket, '地图已切换，请确认当前地图。', 'layout-map');
    if (message.primary !== undefined && !validPrimary(message.primary)) {
      return error(p.socket, '请选择有效的主武器。');
    }
    if (message.layoutVersion !== worlds.get(map).layoutVersion) {
      // Ignore accidental re-confirmation of an already admitted live client.
      if (phase !== 'playing' && p.ready) { p.ready = false; roomChanged(); }
      return send(p.socket, { type: 'error', code: 'layout-version', map,
        message: '地图布局版本与房主不一致。请刷新页面后重新加入。' });
    }
    if (p.ready) {
      if (message.primary !== undefined && p.primary !== message.primary && phase !== 'playing') {
        p.primary = message.primary;
        roomChanged();
      }
      return;
    }
    if (message.primary !== undefined) p.primary = message.primary;
    const live = phase === 'playing' && !paused;
    if (live && !admit(p)) return;
    // A returning player already has an avatar but it stays suspended until resume.
    p.waiting = paused;
    p.ready = true;
    if (phase === 'loading' && p.id === hostId) return start(p.socket);
    roomChanged();
    if (live) send(p.socket, frame(match.snapshot()));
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
      if (desktop) profiles.settle(match, players);
      phase = 'results';
      roomChanged();
    } else if (timeChanged) changed();
  }
  function load(socket, target = map) {
    if (!worlds.has(target)) return error(socket, INVALID_MAP);
    if (desktop && phase === 'playing') profiles.settle(match, players);
    resetMatch();
    phase = 'loading';
    map = target;
    matchId = randomUUID();
    roomChanged();
  }
  function start(socket) {
    if (!desktop && phase !== menu) return error(socket, '只能在大厅开始对局。');
    const online = [...players.values()].filter(p => p.socket && (!desktop || p.ready));
    if (!online.every(p => p.ready)) return error(socket, '请等待所有在线玩家确认当前地图后再开始。');
    try {
      const options = matchOptions?.(map);
      match = makeMatch(worlds.get(map), {
        seconds: options?.seconds ?? seconds, winScore: options?.winScore ?? winScore,
        initialSpawns: options?.initialSpawns, random, botCount, botDifficulty,
        players: online.map(playerData),
      });
    } catch (err) {
      if (desktop) { resetMatch(); roomChanged(); }
      return error(socket, `无法开始对局：${err.message}`);
    }
    for (const p of players.values()) {
      p.admitted = Boolean(p.socket && p.ready);
      p.lastSeq = -1;
      p.lastInputAt = -Infinity;
    }
    phase = 'playing';
    matchId ??= randomUUID();
    nextTickAt = now() + TICK_MS;
    const snapshot = match.snapshot();
    time = snapshot.time;
    roomChanged();
    publishState(snapshot);
  }
  function setPaused(value) {
    if (paused === value || (value && activity().friends)) return;
    paused = value;
    if (!paused) {
      for (const p of players.values()) {
        if (p.socket && p.ready && p.waiting) admit(p);
        p.waiting = false;
        p.lastInputAt = -Infinity;
      }
      nextTickAt = now() + TICK_MS;
    }
    roomChanged();
    if (!paused) publishState(match.snapshot());
  }
  // Signalling follows authenticated room membership. Only the private desktop
  // owner offers a track. A reply is always attributed to the sending seat.
  function videoSignal(p, message) {
    if (!desktop || !p.video || !p.socket || phase !== 'playing' || message.matchId !== matchId) return;
    const owner = p.id === hostId;
    if (!owner && message.kind === 'stop') {
      p.video = false;
      roomChanged();
      return;
    }
    const other = players.get(owner ? message.to : hostId);
    if (!other?.socket || other === p || !other.video || !p.ready || !other.ready) return;
    const { kind, sdp } = message;
    if (!owner && kind === 'look') {
      const { yaw, pitch } = message.look ?? {};
      if (!Number.isFinite(yaw) || !Number.isFinite(pitch) || Math.abs(pitch) > PITCH_LIMIT ||
          paused || !p.admitted || match.liveInputDepth(p.id) === undefined) return;
      // The next input on this same ordered socket supersedes the preview.
      // Never queue a stale angle behind a backlog or add a simulation step.
      unicast(other.socket, JSON.stringify({ type: 'video', matchId, from: p.id, kind,
        afterSeq: p.lastSeq, yaw: yawAngle(yaw), pitch }), true);
      return;
    }
    if (!owner && kind === 'playback') {
      const { fps, qhd } = message.playback ?? {};
      if (Number.isInteger(fps) && fps >= 0 && fps <= 240 && typeof qhd === 'boolean') {
        send(other.socket, { type: 'video', matchId, from: p.id, kind, fps, qhd });
      }
      return;
    }
    if (!owner && (kind === 'styles' || kind === 'inspect')) {
      send(other.socket, { type: 'video', matchId, from: p.id, kind,
        ...(kind === 'styles' && { styles: normalizeStyles(message.styles) }) });
      return;
    }
    if (kind !== 'stop' && (kind !== (owner ? 'offer' : 'answer') || typeof sdp !== 'string' || !sdp)) return;
    send(other.socket, { type: 'video', matchId, from: p.id, kind, ...(kind !== 'stop' && { sdp }) });
  }
  function updateBotConfig(p, message) {
    if (phase !== menu && phase !== 'results') return error(p.socket, '只能在大厅调整 BOT 设置。');
    const hasCount = message.botCount !== undefined;
    const hasDiff = message.botDifficulty !== undefined;
    if (!hasCount && !hasDiff) return error(p.socket, '请指定要调整的 BOT 设置。');
    if (hasCount && !isBotCount(message.botCount)) return error(p.socket, 'BOT 数量须为 0 到 10 的整数。');
    if (hasDiff && !isBotDifficulty(message.botDifficulty)) return error(p.socket, '请选择有效的 BOT 难度。');
    let dirty = false;
    if (hasCount && botCount !== message.botCount) { botCount = message.botCount; dirty = true; }
    if (hasDiff && botDifficulty !== message.botDifficulty) { botDifficulty = message.botDifficulty; dirty = true; }
    if (dirty) roomChanged();
  }
  function receive(p, message) {
    const socket = p.socket;
    if (message.type === 'video') return videoSignal(p, message);
    if (message.type === 'layout') return confirmLayout(p, message);
    if (message.type === 'profile') return updateProfile(p, message);
    if (message.type === 'input') {
      if (!socket || phase !== 'playing' || paused || !p.ready || !p.admitted) return;
      if (desktop && message.matchId !== matchId) return;
      const input = readInput(message);
      if (!input) return error(socket, '无效的游戏输入。');
      if (input.seq > p.lastSeq) {
        p.lastSeq = input.seq;
        p.lastInputAt = now();
        match.input(p.id, input);
      }
      return;
    }
    if (desktop && (message.type === 'password' || message.type === 'kick')) {
      if (p.id !== hostId) return error(socket, '此操作仅限房主。');
      if (message.type === 'kick') {
        const target = players.get(message.id);
        if (target && !target.local) disconnectFriends(target);
        return;
      }
      return profiles.setPassword(message.password).then(problem => {
        if (problem) return error(socket, problem);
        roomChanged();
      });
    }
    const liveCommand = desktop && ['pause', 'resume', 'changeMap'].includes(message.type);
    if (!liveCommand && !['map', 'start', 'lobby', 'botConfig'].includes(message.type)) return error(socket, '不支持的消息类型。');
    if (p.id !== hostId) return error(socket, '此操作仅限房主。');
    if (message.type === 'botConfig') return updateBotConfig(p, message);
    if (liveCommand) {
      if (phase !== 'playing' || message.matchId !== matchId) return error(socket, '请确认当前对局。', 'match');
      if (message.type === 'changeMap') return load(socket, message.map);
      return setPaused(message.type === 'pause');
    }
    if (message.type === 'start') {
      if (!desktop) return start(socket);
      if (phase !== menu && phase !== 'results') return error(socket, '请在菜单或结算后开始对局。');
      return load(socket, message.map);
    }
    if (message.type === 'map') {
      if (phase !== menu) return error(socket, '只能在大厅选择地图。');
      if (!worlds.has(message.map)) return error(socket, INVALID_MAP);
      if (map === message.map) return;
      map = message.map;
      for (const p of players.values()) p.ready = false;
    } else {
      if (phase === 'results') {
        resetMatch();
      } else if (desktop && (phase === 'playing' || phase === 'loading')) {
        if (message.matchId !== matchId) return error(socket, '请确认当前对局。', 'match');
        if (phase === 'playing' && match) profiles.settle(match, players);
        resetMatch();
      } else {
        return error(socket, '只能在结算后返回大厅。');
      }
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
    if (phase !== 'playing' || paused) return;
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
    let due = phase === 'playing' && !paused ? nextTickAt : Infinity;
    if (due !== Infinity && at < due && inputsReady(at)) due -= TICK_MS;
    for (const p of players.values()) if (!p.socket) due = Math.min(due, p.expiresAt);
    return due;
  }
  return { id, join, disconnect, receive, summary, step, nextDue, activity, disconnectFriends, resetToMenu,
    setAccepting, get accepting() { return accepting; }, hasFriends: () => friends().length > 0 };
}
