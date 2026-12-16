import { RECONNECT_BACKOFF_MS, RECONNECT_WINDOW_MS, connectLanSession, openDesktopRoomSession, reconnectDelay, roomTransition } from './room-state.js';
import { createRoomMenu } from './room-menu.js';
import { loadLanLayout } from './lan-layout.js';
import { LAN_INPUT_PROTOCOL } from './lan-movement.js';
import { createSnapshotBuffer, lanInterpolationOptions } from './lan-interp.js';
import { desktopServer } from './lan-endpoint.js';
import { DISTRICT_IDS, districtInfo, isDistrict, localizedDistrict } from './districts.js';
import {
  BOT_COUNT_MAX, BOT_COUNT_MIN, BOT_DIFFICULTY_IDS, BOT_DIFFICULTY_META,
  DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY, botDifficultyLabel, isBotCount, isBotDifficulty,
} from './bot-gunner.js';
import {
  displayActorName, displayRole, getLocale, isEnglish, onLocaleChange, setLocale, t, translateServerMessage,
} from './i18n.js';
import './lan.css';

export { connectLanSession, openDesktopRoomSession };

const SESSION_KEY = 'emberquay.lan.session';
const NAME_KEY = 'emberquay.lan.name';
const NAME_LIMIT = 24;
const ROOM_IDS = ['1', '2'];
const PRIMARIES = ['rifle', 'sniper'];
const DISCONNECTED = '联机连接已断开。请确认房主的服务器仍在运行。';
const validName = name => Boolean(name && [...name].length <= NAME_LIMIT && !/[\p{Cc}\p{Bidi_Control}]/u.test(name));
const validPrimary = value => PRIMARIES.includes(value);
const clock = seconds => {
  const time = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
};
const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };

function savedSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    if (ROOM_IDS.includes(saved?.roomId) && typeof saved.token === 'string' && saved.token) return saved;
  } catch { /* Storage may be disabled. */ }
  return null;
}

function saveSession(saved) {
  try {
    if (saved) sessionStorage.setItem(SESSION_KEY, JSON.stringify(saved));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* The current connection does not depend on storage. */ }
}

function savedName() {
  try { return localStorage.getItem(NAME_KEY); }
  catch { return null; }
}

function saveName(name) {
  try { localStorage.setItem(NAME_KEY, name); }
  catch { /* The current connection does not depend on storage. */ }
}

function friendForm(form, name, origin) {
  const key = 'emberquay.friend.' + origin;
  const fields = document.createElement('div');
  fields.className = 'eq-lan-fields';
  fields.innerHTML = `
    <label><span data-lan-i18n="appearance">${t('legacy.appearanceLabel')}</span> <select data-testid="lan-appearance">
      <option value="0">${t('dye.0')}</option><option value="1">${t('dye.1')}</option>
      <option value="2">${t('dye.2')}</option><option value="3">${t('dye.3')}</option>
    </select></label>
    <input type="password" data-testid="lan-password" placeholder="${t('legacy.pwdPlaceholder')}" aria-label="${t('legacy.pwdPlaceholder')}"
      maxlength="128" autocomplete="off" required disabled hidden>`;
  form.querySelector('.eq-lan-fields').before(fields);
  const appearance = fields.querySelector('select'), password = fields.querySelector('input');
  const appearanceLabel = fields.querySelector('[data-lan-i18n="appearance"]');
  let profile;
  function read() {
    try { return JSON.parse(localStorage.getItem(key)) ?? profile; }
    catch { return profile; }
  }
  function prefill() {
    profile = read();
    name.value = profile?.name ?? '';
    appearance.value = String(profile?.appearance ?? 0);
    password.value = '';
  }
  function applyLocale() {
    setText(appearanceLabel, t('legacy.appearanceLabel'));
    if (appearance?.options) {
      for (let i = 0; i < appearance.options.length; i++) {
        appearance.options[i].textContent = t(`dye.${i}`);
      }
    }
    if (password) {
      password.placeholder = t('legacy.pwdPlaceholder');
      password.setAttribute?.('aria-label', t('legacy.pwdPlaceholder'));
    }
  }
  prefill();
  return {
    prefill,
    applyLocale,
    requirePassword(required) {
      password.hidden = password.disabled = !required;
      if (!required) password.value = '';
    },
    request() {
      const fields = { appearance: Number(appearance.value), friendKey: read()?.friendKey };
      if (!password.disabled) fields.password = password.value;
      password.value = '';
      return fields;
    },
    accepted(message) {
      profile = { name: message.name, appearance: message.appearance, friendKey: message.friendKey ?? read()?.friendKey };
      try { localStorage.setItem(key, JSON.stringify(profile)); } catch { /* Keep in this page. */ }
      prefill();
    },
  };
}

export function openLanLobby(root, { district = 'cyber', owner = null, onSolo, primary = 'rifle', video: videoPref = 'auto', serverUrl = null } = {}) {
  const panel = document.createElement('section');
  panel.className = 'eq-lan';
  panel.setAttribute('aria-labelledby', 'eq-lan-title');
  const initLang = getLocale();
  panel.innerHTML = `
    <div class="eq-lan-shell">
      <header class="eq-lan-header">
        <div><p class="eq-lan-kicker">EMBER QUAY / LAN ARENAS</p><h1 id="eq-lan-title">${t('legacy.title')}</h1></div>
        <div class="eq-lan-head-actions">
          <div class="eq-lan-lang" role="group" aria-label="${t('lang.switchAria')}" data-testid="lan-lang-toggle">
            <button type="button" data-testid="lan-lang-zh" aria-pressed="${initLang === 'zh'}">中文</button>
            <button type="button" data-testid="lan-lang-en" aria-pressed="${initLang === 'en'}">EN</button>
          </div>
          <a class="eq-lan-back" data-testid="lan-back">${t('legacy.backSolo')}</a>
        </div>
      </header>
      <p class="eq-lan-status" role="status" data-testid="lan-status"></p>
      <p class="eq-lan-error" role="alert" hidden></p>
      <button class="eq-lan-retry" type="button" data-testid="lan-retry" hidden>${t('guest.retry')}</button>
      <div class="eq-lan-rooms" role="group" aria-label="${t('legacy.roomsAria')}" data-testid="lan-rooms">
        ${ROOM_IDS.map(id => `<button class="eq-lan-room" type="button" data-testid="lan-room-${id}" aria-pressed="false">
          <span class="eq-lan-room-title"><strong data-testid="lan-room-title-${id}">${t('legacy.roomTitle', { id })}</strong><b data-room="phase">${t('legacy.waitServer')}</b></span>
          <span data-room="host">${t('legacy.hostLine', { host: '—' })}</span><span data-room="map">${t('legacy.mapLine', { map: '—' })}</span>
          <span data-room="humans">${t('legacy.humansLine', { val: '—' })}</span><span data-room="bots">${t('legacy.botsLine', { val: '—' })}</span>
          <span data-room="time">${t('legacy.timeLine', { time: '—' })}</span><span data-room="availability"></span>
        </button>`).join('')}
      </div>
      <div class="eq-lan-grid">
        <section class="eq-lan-card">
          <h2 data-testid="lan-h-join">${t('legacy.joinTitle')}</h2>
          <form class="eq-lan-form">
            <label for="eq-lan-name" data-testid="lan-lbl-name">${t('legacy.nickLabel')}</label>
            <div class="eq-lan-fields">
              <input id="eq-lan-name" data-testid="lan-name" placeholder="${t('dg.nickPlaceholder')}" autocomplete="nickname" required>
              <button type="submit" data-testid="lan-join">${t('legacy.joinCreate')}</button>
            </div>
            <p data-testid="lan-form-hint">${t('legacy.formHint')}</p>
            <button class="eq-lan-retry" type="button" data-testid="lan-resume" hidden></button>
          </form>
          <div class="eq-lan-membership" hidden>
            <p class="eq-lan-joined"></p>
            <button type="button" data-testid="lan-leave">${t('dg.leaveRoom')}</button>
          </div>
          <label for="eq-lan-invite" data-testid="lan-lbl-invite">${t('legacy.inviteAddr')}</label>
          <div class="eq-lan-invite-row">
            <input id="eq-lan-invite" data-testid="lan-invite" readonly aria-describedby="eq-lan-invite-help">
            <button type="button" data-testid="lan-copy-invite">${t('topbar.copy')}</button>
          </div>
          <p id="eq-lan-invite-help"></p>
        </section>
        <section class="eq-lan-card">
          <h2><span data-testid="lan-h-members">${t('legacy.membersTitle')}</span> <span class="eq-lan-count"></span></h2>
          <p class="eq-lan-empty">${t('legacy.membersEmpty')}</p>
          <ul class="eq-lan-player-list" data-testid="lan-player-list"></ul>
          <section class="eq-lan-results" hidden>
            <h2 data-testid="lan-h-scores">${t('legacy.scoresTitle')}</h2>
            <ol class="eq-lan-player-list" data-testid="lan-results"></ol>
          </section>
          <h2 data-testid="lan-h-maps">${t('solo.pickMap')}</h2>
          <div class="eq-lan-maps" role="group" aria-label="${t('legacy.mapsAria')}" data-testid="lan-maps-group">
            ${DISTRICT_IDS.map(id => `<button type="button" data-testid="lan-map-${id}" aria-pressed="false">${localizedDistrict(id).name}</button>`).join('')}
          </div>
          <div class="eq-lan-bots" data-testid="lan-bot-config">
            <label><span data-testid="lan-lbl-bot-diff">${t('bot.difficulty')}</span>
              <select data-testid="lan-bot-difficulty">
                ${BOT_DIFFICULTY_IDS.map(id => `<option value="${id}">${botDifficultyLabel(id)}</option>`).join('')}
              </select>
            </label>
            <label><span data-testid="lan-lbl-bot-count">${t('bot.count')}</span>
              <select data-testid="lan-bot-count">
                ${Array.from({ length: BOT_COUNT_MAX - BOT_COUNT_MIN + 1 }, (_, i) => {
                  const n = BOT_COUNT_MIN + i;
                  return `<option value="${n}">${n === 0 ? t('legacy.noAiOpt') : t('bot.countVal', { count: n })}</option>`;
                }).join('')}
              </select>
            </label>
          </div>
          <button class="eq-lan-start" type="button" data-testid="lan-start">${t('solo.start')}</button>
        </section>
      </div>
    </div>`;
  const test = name => panel.querySelector(`[data-testid="lan-${name}"]`);
  const name = test('name'), join = test('join'), status = test('status'), retry = test('retry');
  const invite = test('invite'), back = test('back'), list = test('player-list'), start = test('start');
  const resumeButton = test('resume'), leave = test('leave');
  const botDifficultySelect = test('bot-difficulty'), botCountSelect = test('bot-count');
  const botConfigBox = test('bot-config');
  const langToggle = test('lang-toggle'), langZh = test('lang-zh'), langEn = test('lang-en');
  const roomCards = ROOM_IDS.map(id => {
    const button = test(`room-${id}`);
    const fields = Object.fromEntries([...button.querySelectorAll('[data-room]')].map(node => [node.dataset.room, node]));
    return { id, button, fields, title: test(`room-title-${id}`) };
  });
  const mapButtons = DISTRICT_IDS.map(id => [id, test(`map-${id}`)]);
  const form = panel.querySelector('form'), membership = panel.querySelector('.eq-lan-membership');
  const error = panel.querySelector('.eq-lan-error'), count = panel.querySelector('.eq-lan-count');
  const empty = panel.querySelector('.eq-lan-empty'), joined = panel.querySelector('.eq-lan-joined');
  const resultList = test('results'), resultSection = resultList.parentElement;
  const here = new URL(location.href);
  // The desktop app keeps its own app:// page and names the host with ?server=http://IPv4:port.
  const server = serverUrl ? new URL(String(serverUrl)) : desktopServer(here);
  const origin = server ?? here;
  const returnUrl = new URL(here);
  returnUrl.searchParams.delete('lan');
  returnUrl.searchParams.delete('server');
  if (!isDistrict(returnUrl.searchParams.get('map'))) returnUrl.searchParams.set('map', district);
  back.href = returnUrl.href;
  invite.value = new URL('/?lan=1', origin).href;
  const localOnly = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  const inviteHelp = panel.querySelector('#eq-lan-invite-help');
  inviteHelp.textContent = t(localOnly ? 'legacy.inviteLocalHelp' : 'legacy.inviteLanHelp');
  const endpoint = new URL('/ws', origin);
  endpoint.protocol = origin.protocol === 'https:' ? 'wss:' : 'ws:';

  let socket, connection = 'idle', joining = null, problem = '';
  let resume = owner ? null : savedSession(), id = null, roomId = null, room = null;
  let single = Boolean(owner), view, menu, friend, warning, retryTimer, retryUntil = 0;
  let reconnecting = null, reconnectTimer = null, reconnectDeadlineTimer = null;
  let chosenPrimary = validPrimary(primary) ? primary : 'rifle';
  const emptyCache = () => ({ latest: null, events: [], seq: 0, snapshots: createSnapshotBuffer() });
  let cache = emptyCache();
  let rooms = null, selected = resume?.roomId ?? ROOM_IDS[0], preselectedMap = district;
  let preselectedBotCount = null, preselectedBotDifficulty = null;
  let pending = null, handedOff = false, left = false;
  let layoutCheck = null, layoutProblem = '', rosterKey = '';
  // The DOM limit counts UTF-16 units; the server limit counts Unicode code points.
  name.maxLength = 2 * NAME_LIMIT;
  name.value = savedName() ?? resume?.name ?? '';
  const roomListeners = new Set(), disconnectListeners = new Set(), statusListeners = new Set();
  let canVideo = videoPref !== false && typeof RTCPeerConnection === 'function' && (owner
    ? typeof HTMLCanvasElement.prototype.captureStream === 'function'
    : typeof HTMLVideoElement.prototype.getVideoPlaybackQuality === 'function' && here.searchParams.get('render') !== 'local');
  let video = false, fellBackToLocal = false, receiveVideo;
  let resolve;
  const ready = new Promise(done => { resolve = done; });

  const socketOpen = () => Boolean(socket && socket.readyState === WebSocket.OPEN);
  const selectedRoom = () => rooms?.get(selected);
  function clearReconnectTimers() {
    if (reconnectTimer != null) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (reconnectDeadlineTimer != null) { clearTimeout(reconnectDeadlineTimer); reconnectDeadlineTimer = null; }
  }

  // Reloading the lobby is not an explicit leave: the saved token still applies.
  const closeForNavigation = () => socket?.close();

  function send(message) {
    if (!socketOpen()) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  const session = {
    get video() { return video && !owner; },
    get broadcast() { return video && Boolean(owner); },
    onVideo(listener) { receiveVideo = listener; },
    get localVideoFallback() { return fellBackToLocal; },
    disableVideo() {
      if (!video || owner) return;
      session.signal(room?.hostId, 'stop');
      canVideo = video = false;
      fellBackToLocal = true;
    },
    signal(to, kind, data) {
      if (!video || room?.phase !== 'playing') return false;
      const message = { type: 'video', matchId: room.matchId, to, kind,
        ...(kind === 'styles' || kind === 'playback' || kind === 'look' ? { [kind]: data } : { sdp: data }) };
      // Keep the regular socket's input limit even on multi-adapter hosts.
      return new TextEncoder().encode(JSON.stringify(message)).length <= 4096 && send(message);
    },
    get id() { return id; },
    get room() { return room; },
    get latest() { return cache.latest; },
    get single() { return single; },
    get view() { return view; },
    get menu() { return menu; },
    get primary() { return chosenPrimary; },
    get reconnecting() { return reconnecting ? { ...reconnecting } : null; },
    command(type, map) { return send({ type, map, matchId: room.matchId }); },
    pause() { return Boolean(room?.phase === 'playing' && send({ type: 'pause', matchId: room.matchId })); },
    resume() { return Boolean(room?.phase === 'playing' && send({ type: 'resume', matchId: room.matchId })); },
    startMatch(targetMap) {
      if (id == null) return false;
      return send({ type: 'start', ...(single && targetMap !== undefined ? { map: targetMap } : {}) });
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
    setPrimary(next) {
      if (!validPrimary(next)) return false;
      chosenPrimary = next;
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
      if (id == null || !room || (room.phase !== 'menu' && room.phase !== 'lobby')) return false;
      const payload = { type: 'profile' };
      if (nextName !== undefined) payload.name = nextName;
      if (appearance !== undefined) payload.appearance = appearance;
      if (nextPrimary !== undefined) payload.primary = nextPrimary;
      return send(payload);
    },
    confirmLayout(layoutVersion, overridePrimary) {
      const p = validPrimary(overridePrimary) ? overridePrimary : chosenPrimary;
      return send({ type: 'layout', map: room.map, matchId: room.matchId, layoutVersion, ...(p !== 'rifle' && { primary: p }) });
    },
    get connected() { return socketOpen(); },
    sampleRemote(now) { return cache.snapshots.sample(now); },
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
    requestLobby() {
      if (single && (room?.phase === 'playing' || room?.phase === 'loading')) {
        return id != null && send({ type: 'lobby', matchId: room.matchId });
      }
      return id != null && send({ type: 'lobby' });
    },
    cancelReconnect() {
      clearReconnectTimers();
      reconnecting = null;
      const stale = socket;
      socket = null;
      try { stale?.close(1000, '已取消重连'); } catch {}
      returnToJoin('', false);
    },
    leave() {
      if (left) return;
      clearReconnectTimers();
      reconnecting = null;
      if (single && !owner) {
        send({ type: 'leave' });
        closeForNavigation();
        socket = null;
        returnToJoin('', selectedRoom()?.joinable);
        return;
      }
      left = true;
      unsubLocale?.();
      if (!owner) saveSession(null);
      menu?.dispose();
      if (id != null) send({ type: 'leave' });
      window.removeEventListener('pagehide', closeForNavigation);
      closeForNavigation();
      socket = null;
      panel.remove();
      roomListeners.clear();
      disconnectListeners.clear();
      statusListeners.clear();
    },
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
  };

  const isHost = () => id != null && room?.hostId === id;
  const ownLayoutReady = () => room?.players.some(player => player.id === id && player.ready === true && player.connected !== false);
  const allLayoutsReady = () => room?.players.every(player => player.kind === 'bot' || player.connected === false || player.ready === true);
  const canStart = () => isHost() && room.phase === 'lobby' && ownLayoutReady() && allLayoutsReady();
  const role = player => displayRole(player.kind === 'bot' ? 'BOT' : player.id === room?.hostId ? '房主' : '玩家');

  function renderRoster(summary) {
    const { latest } = cache;
    const players = room?.players ?? [];
    const online = players.filter(player => player.kind !== 'bot' && player.connected !== false).length;
    const bots = room?.botCount ?? summary?.botCount ?? 0;
    const diff = room?.botDifficulty ?? summary?.botDifficulty ?? DEFAULT_BOT_DIFFICULTY;
    const diffSuffix = bots ? (isEnglish() ? ` (${botDifficultyLabel(diff)})` : `（${botDifficultyLabel(diff)}）`) : '';
    setText(count, room ? t('legacy.memberCount', { online, max: summary?.maxPlayers ?? 4, bots, diff: diffSuffix }) : '');
    empty.hidden = Boolean(room);
    const result = room?.phase === 'results' && latest?.over ? latest.players : null;
    const key = JSON.stringify([getLocale(), players, room?.hostId, room?.phase, bots, diff, result]);
    if (rosterKey === key) return;
    rosterKey = key;
    const row = (label, roleLabel, detail, connected = true) => {
      const li = document.createElement('li');
      const caption = document.createElement('span'), badge = document.createElement('span'), info = document.createElement('span');
      caption.textContent = label;
      badge.className = 'eq-lan-role';
      badge.textContent = roleLabel;
      info.className = 'eq-lan-member-status';
      info.textContent = detail;
      li.dataset.connected = String(connected);
      li.append(caption, badge, info);
      return li;
    };
    const rows = players.map(player => {
      if (player.kind === 'bot') return row(displayActorName(player.name), role(player), '');
      const connected = player.connected !== false;
      const item = row(displayActorName(player.name), role(player), [
        player.id === id && displayActorName('你'),
        t(connected ? 'legacy.online' : 'legacy.offline'),
        connected && room.phase !== 'results' && room.phase !== 'menu' && t(player.ready ? 'legacy.mapReady' : 'legacy.mapPending'),
        connected && owner && player.id !== room.hostId && t(player.video ? 'legacy.hostRender' : 'legacy.localRender'),
      ].filter(Boolean).join(' · '), connected);
      if (owner && player.stats) {
        const { games, kills, deaths, wins } = player.stats;
        const stats = document.createElement('span'), kick = document.createElement('button');
        stats.className = 'eq-friend-stats';
        stats.textContent = t('lan.statsTooltip', { games, kills, deaths, wins });
        kick.type = 'button';
        kick.textContent = t('lan.kick');
        kick.onclick = () => send({ type: 'kick', id: player.id });
        item.append(stats, kick);
      }
      return item;
    });
    if (room && bots && !players.some(player => player.kind === 'bot')) {
      rows.push(row(t('legacy.aiOpponents', { count: bots }), 'BOT', t('legacy.aiDiff', { diff: botDifficultyLabel(diff) })));
    }
    list.replaceChildren(...rows);
    resultSection.hidden = !result;
    resultList.replaceChildren(...[...(result ?? [])].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).map((player, index) =>
      row(`${index + 1}. ${displayActorName(player.name)}`, role(player), t('legacy.scoreLine', { kills: player.kills, deaths: player.deaths }), player.connected !== false)));
  }

  function render() {
    // Observable by external drivers (desktop smoke test): socket state and whether the room list arrived.
    panel.dataset.connection = connection;
    panel.dataset.rooms = rooms ? 'ready' : 'pending';
    if (left) return;
    if (single) {
      botConfigBox.hidden = true;
      menu ??= createRoomMenu(panel, session, { owner, onSolo, send });
      if (!owner) friend ??= friendForm(form, name, origin.origin);
      const summary = selectedRoom();
      friend?.requirePassword(summary?.passwordRequired);
      if (!summary?.passwordRequired) retryUntil = 0;
      const wait = Math.max(0, Math.ceil((retryUntil - performance.now()) / 1000));
      clearTimeout(retryTimer);
      if (wait) retryTimer = setTimeout(render, Math.min(1000, retryUntil - performance.now()));
      renderRoster(summary);
      const nextStatus = { connection, joining, summary, wait, warning, reconnecting: reconnecting ? { ...reconnecting } : null,
        problem: layoutProblem || problem };
      menu.render(nextStatus);
      for (const listener of statusListeners) listener(nextStatus);
      return;
    }
    if (handedOff) return;
    test('rooms').hidden = !rooms;
    const open = connection === 'open', busy = connection === 'connecting' || Boolean(joining);
    const summary = selectedRoom(), phase = room?.phase;
    let message;
    if (connection === 'closed') message = t('legacy.stClosed', { disc: translateServerMessage(DISCONNECTED) });
    else if (connection === 'connecting') message = t('legacy.stConnecting');
    else if (joining) message = t(joining.token ? 'legacy.stResuming' : 'legacy.stJoining', { id: joining.roomId });
    else if (id == null) message = t(rooms ? 'legacy.stPickRoom' : 'legacy.stFetching');
    else if (!room) message = t('legacy.stSyncing');
    else if (phase === 'results') message = t(isHost() ? 'legacy.stResultsHost' : 'legacy.stResultsGuest');
    else if (!ownLayoutReady()) message = t(layoutProblem ? 'legacy.stLayoutPending' : 'legacy.stLayoutCheck');
    else if (phase === 'playing') message = t('legacy.stPlayingSync');
    else if (!isHost()) message = t('legacy.stWaitHost');
    else if (!allLayoutsReady()) message = t('legacy.stWaitConfirm');
    else message = t('legacy.stReady');
    setText(status, message);

    const errMsg = translateServerMessage(layoutProblem || problem);
    setText(error, errMsg);
    error.hidden = !errMsg;
    retry.hidden = connection !== 'closed';
    for (const { id: key, button, fields, title } of roomCards) {
      const entry = rooms?.get(key);
      button.setAttribute('aria-pressed', String(selected === key));
      button.disabled = !entry || busy || id != null;
      button.dataset.phase = entry?.phase ?? '';
      setText(title, t('legacy.roomTitle', { id: key }));
      const phaseKey = entry?.phase ? `legacy.phase.${entry.phase}` : 'legacy.waitServer';
      setText(fields.phase, t(phaseKey));
      setText(fields.host, t('legacy.hostLine', { host: entry?.hostName ? displayActorName(entry.hostName) : '—' }));
      const map = entry?.phase === 'empty' && selected === key ? preselectedMap : entry?.map;
      setText(fields.map, t('legacy.mapLine', { map: isDistrict(map) ? localizedDistrict(map).name : '—' }));
      setText(fields.humans, t('legacy.humansLine', { val: entry ? `${entry.humans}/${entry.maxPlayers}` : '—' }));
      const cardBots = entry?.phase === 'empty' && selected === key && preselectedBotCount !== null ? preselectedBotCount : entry?.botCount;
      const cardDiff = entry?.phase === 'empty' && selected === key && preselectedBotDifficulty !== null ? preselectedBotDifficulty : entry?.botDifficulty;
      const botsVal = cardBots == null
        ? '—'
        : (cardBots > 0 ? (isEnglish() ? `${cardBots} (${botDifficultyLabel(cardDiff)})` : `${cardBots}（${botDifficultyLabel(cardDiff)}）`) : '0');
      setText(fields.bots, t('legacy.botsLine', { val: botsVal }));
      setText(fields.time, t('legacy.timeLine', { time: Number.isFinite(entry?.time) ? clock(entry.time) : '—' }));
      setText(fields.availability, entry && !entry.joinable ? t('legacy.unavailable') : '');
    }
    form.hidden = id != null;
    name.disabled = busy;
    join.disabled = busy || !open || !summary?.joinable;
    const joinKey = ({ empty: 'legacy.createRoom', lobby: 'legacy.joinTitle', playing: 'guest.joinInMatch', results: 'legacy.joinResults' })[summary?.phase] ?? 'legacy.joinCreate';
    setText(join, t(joinKey));
    resumeButton.hidden = !resume;
    resumeButton.disabled = !open || busy;
    setText(resumeButton, resume ? t('legacy.resumeRoom', { id: resume.roomId }) : '');
    membership.hidden = id == null;
    setText(joined, id == null ? '' : t('legacy.joinedSummary', {
      id: roomId,
      name: resume?.name ? ` · ${displayActorName(resume.name)}` : '',
      host: isHost() ? t('legacy.hostSuffix') : '',
    }));
    renderRoster(summary);
    const canConfigure = open && !busy && (id == null ? summary?.phase === 'empty' && summary.joinable : isHost() && (phase === 'lobby' || phase === 'results'));
    for (const [map, button] of mapButtons) {
      button.setAttribute('aria-pressed', String((room?.map ?? (summary?.phase === 'empty' ? preselectedMap : summary?.map)) === map));
      button.disabled = !open || busy || !(id == null ? summary?.phase === 'empty' && summary.joinable : isHost() && phase === 'lobby');
    }
    const shownBots = room?.botCount ?? (summary?.phase === 'empty' && preselectedBotCount !== null ? preselectedBotCount : summary?.botCount ?? DEFAULT_BOT_COUNT);
    const shownDiff = room?.botDifficulty ?? (summary?.phase === 'empty' && preselectedBotDifficulty !== null ? preselectedBotDifficulty : summary?.botDifficulty ?? DEFAULT_BOT_DIFFICULTY);
    botConfigBox.hidden = false;
    botCountSelect.value = String(shownBots);
    botDifficultySelect.value = shownDiff;
    botCountSelect.disabled = !canConfigure;
    botDifficultySelect.disabled = !canConfigure;
    setText(start, t(phase === 'results' ? 'legacy.backToWait' : 'solo.start'));
    start.disabled = !open || !(canStart() || (isHost() && phase === 'results'));
  }

  function handoff() {
    const { latest } = cache;
    if (handedOff || left || id == null || room?.phase !== 'playing' || !ownLayoutReady() || !latest || latest.over ||
      latest.matchId !== room.matchId || !latest.players.some(player => player?.id === id && player.connected !== false)) return;
    handedOff = true;
    unsubLocale?.();
    panel.remove();
    resolve(session);
  }

  function confirmLayout() {
    if (handedOff || left || id == null || !['lobby', 'playing'].includes(room?.phase) || ownLayoutReady() || layoutCheck) return;
    const { map, layoutVersion: version } = room;
    const check = layoutCheck = {};
    const current = () => layoutCheck === check && socketOpen() && !handedOff && !left;
    loadLanLayout(map).then(({ layoutVersion }) => {
      if (!current() || ownLayoutReady()) return;
      if (!send({ type: 'layout', map, layoutVersion })) layoutProblem = '无法发送地图确认。请刷新页面后重新加入。';
      else if (layoutVersion !== version) layoutProblem = '地图布局版本与房主不一致。请刷新页面后重新加入。';
      render();
    }, () => {
      if (!current()) return;
      layoutProblem = '无法加载当前地图布局。请刷新页面后重新加入。';
      render();
    });
  }

  function receiveRoom(message) {
    if (id == null || roomId !== message.roomId || !Array.isArray(message.players)) return;
    if (single) {
      if (!isDistrict(message.map) || !['menu', 'loading', 'playing', 'results'].includes(message.phase)) return;
      if (room?.matchId !== message.matchId) problem = layoutProblem = '';
      room = message;
      view = roomTransition(view, room, id);
      cache = view.cache;
      render();
      resolve(session);
      for (const listener of roomListeners) listener(room);
      return;
    }
    if (!['lobby', 'playing', 'results'].includes(message.phase)) return;
    if (room?.map !== message.map || room?.layoutVersion !== message.layoutVersion || room?.phase !== message.phase ||
      (ownLayoutReady() && message.players.some(player => player.id === id && !player.ready))) {
      layoutCheck = null;
      layoutProblem = '';
    }
    room = message;
    if (room.phase === 'lobby') {
      // Keep the finished snapshot available to room listeners on return to lobby.
      if (!cache.latest?.over) cache.latest = null;
      cache.events = [];
    } else {
      if (cache.latest?.matchId !== room.matchId) {
        cache.latest = null;
        cache.events = [];
      }
      if (pending?.state.matchId === room.matchId) {
        cache.latest = pending.state;
        cache.events = pending.events;
        cache.snapshots = pending.snapshots;
      }
      pending = null;
    }
    confirmLayout();
    handoff();
    for (const listener of roomListeners) listener(room);
    render();
  }

  function receiveState(message) {
    if (id == null || (message.roomId != null && message.roomId !== roomId) || message.matchId == null ||
      !Number.isFinite(message.tick) || !Array.isArray(message.players)) return;
    if (single && message.matchId !== room?.matchId) return;
    const batch = Array.isArray(message.events) ? message.events.map((event, eventIndex) => ({
      ...event, tick: event.tick ?? message.tick, eventIndex,
    })) : [];
    const receivedAt = performance.now();
    if (!room || room.phase === 'lobby' || room.matchId !== message.matchId) {
      if (handedOff) return;
      // A first state may precede the room notification at the round boundary.
      if (pending?.state.matchId !== message.matchId) {
        pending = { state: message, events: [...batch],
          snapshots: createSnapshotBuffer(lanInterpolationOptions(message.tickRate)) };
      } else {
        if (message.tick <= pending.state.tick) return;
        pending.state = message;
        pending.events.push(...batch);
      }
      pending.snapshots.push(message, receivedAt);
      return;
    }
    if (cache.latest?.matchId === message.matchId && message.tick <= cache.latest.tick) return;
    const first = cache.latest?.matchId !== message.matchId;
    if (first && !single) {
      cache.snapshots = createSnapshotBuffer(lanInterpolationOptions(message.tickRate ?? room.tickRate));
    }
    cache.latest = message;
    cache.snapshots.push(message, receivedAt);
    cache.events.push(...batch);
    if (single) {
      if (message.over || first) {
        render();
        for (const listener of roomListeners) listener(room);
      }
      return;
    }
    handoff();
    if (room.phase === 'results') render();
  }

  function requestJoin(request) {
    if (!socketOpen() || joining || id != null) return;
    problem = '';
    if (send({ type: 'join', protocol: LAN_INPUT_PROTOCOL, ...(single && canVideo && { video: true }),
      ...(chosenPrimary !== 'rifle' && { primary: chosenPrimary }), ...request })) {
      joining = { roomId: request.roomId, name: request.name, token: request.token };
    }
    else problem = '无法发送加入请求，请重试。';
    render();
  }

  function tryResume() {
    if (resume) requestJoin({ roomId: resume.roomId, token: resume.token });
  }

  function returnToJoin(reason, reconnect) {
    clearReconnectTimers();
    reconnecting = null;
    connection = 'closed';
    problem = reason;
    id = roomId = room = view = joining = resume = null;
    video = false;
    if (!owner) saveSession(null);
    friend?.prefill();
    cache = emptyCache();
    for (const listener of roomListeners) listener(null);
    render();
    if (reconnect) connect();
  }

  function scheduleGuestReconnect(reason) {
    const at = performance.now();
    if (!reconnecting) {
      reconnecting = {
        attempt: 0,
        maxAttempts: RECONNECT_BACKOFF_MS.length,
        startedAt: at,
        deadline: at + RECONNECT_WINDOW_MS,
        nextRetryAt: 0,
        reason: reason || DISCONNECTED,
      };
      id = roomId = room = view = null;
      video = false;
      cache = emptyCache();
      for (const listener of roomListeners) listener(null);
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
    reconnectDeadlineTimer = setTimeout(() => {
      if (left || !reconnecting) return;
      const stale = socket;
      socket = null;
      try { stale?.close(); } catch {}
      returnToJoin('重连超时，请重新加入房间。', false);
    }, Math.max(0, reconnecting.deadline - at));
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!left && reconnecting) connect({ keepReconnect: true });
    }, delay);
    render();
  }

  async function connect({ keepReconnect = false } = {}) {
    if (!keepReconnect) {
      clearReconnectTimers();
      reconnecting = null;
    }
    connection = 'connecting';
    joining = null;
    problem = '';
    id = roomId = room = view = pending = layoutCheck = rooms = null;
    layoutProblem = '';
    cache = emptyCache();
    let ws, ticket;
    render();
    try {
      if (owner) ticket = await owner.session();
      if (left) return;
      const url = ticket ? new URL('/ws', ticket.url) : endpoint;
      if (ticket) url.protocol = 'ws:';
      ws = new WebSocket(url.href);
    } catch (err) {
      problem = err.message;
      connection = 'closed';
      render();
      return;
    }
    socket = ws;
    ws.addEventListener('open', () => {
      if (socket !== ws || left) return;
      connection = 'open';
      if (ticket) {
        requestJoin({ roomId: '1', name: '房主', map: district, hostToken: ticket.hostToken });
        ticket = null;
      } else tryResume();
      render();
    });
    ws.addEventListener('message', event => {
      if (socket !== ws || left) return;
      let message;
      try { message = JSON.parse(event.data); }
      catch { return; }
      if (message?.type === 'rooms' && Array.isArray(message.rooms)) {
        const firstList = !rooms;
        if (firstList && message.rooms.length === 1 && message.rooms[0]?.id === '1' && ['menu', 'loading', 'playing', 'results'].includes(message.rooms[0].phase)) {
          single = true;
          selected = '1';
        }
        rooms = new Map(message.rooms.filter(entry => ROOM_IDS.includes(entry?.id)).map(entry => [entry.id, entry]));
        if (firstList && id == null && !resume && !joining && !selectedRoom()?.joinable) {
          selected = ROOM_IDS.find(key => rooms.get(key)?.joinable) ?? selected;
        }
        render();
      } else if (message?.type === 'joined' && joining && message.roomId === joining.roomId && message.id != null) {
        if (message.protocol !== LAN_INPUT_PROTOCOL) {
          // Older hosts already assigned a seat. Release it before accepting any room state.
          joining = null;
          problem = '房主与本机版本不一致，请双方更新到相同版本后重新加入。';
          send({ type: 'leave' });
          ws.close();
          render();
          return;
        }
        clearReconnectTimers();
        reconnecting = null;
        id = message.id;
        video = single && canVideo && message.video === true;
        roomId = selected = message.roomId;
        const acceptedName = typeof message.name === 'string' ? message.name : joining.name ?? resume?.name ?? name.value;
        if (owner) warning = message.warning;
        if (friend) friend.accepted(message);
        joining = null;
        problem = '';
        if (typeof message.token === 'string' && message.token) {
          resume = { roomId, name: acceptedName, token: message.token };
          saveSession(resume);
        }
        name.value = acceptedName;
        if (!single && validName(acceptedName)) saveName(acceptedName);
        render();
      } else if (message?.type === 'room') receiveRoom(message);
      else if (message?.type === 'state') receiveState(message);
      else if (message?.type === 'video' && video && room?.phase === 'playing' && message.matchId === room.matchId) {
        receiveVideo?.(message);
      }
      else if (message?.type === 'error') {
        // A map change can reach the server while the previous confirmation is in flight.
        if (message.code === 'layout-map' || (message.code === 'layout-version' && message.map != null && message.map !== room?.map)) return;
        if (message.code === 'layout-version') {
          layoutProblem = message.message;
          render();
          return;
        }
        if (id == null && joining?.token && (message.code === 'resume' || message.code === 'online' || message.code === 'closed')) {
          resume = null;
          saveSession(null);
          clearReconnectTimers();
          reconnecting = null;
        }
        joining = null;
        if (single && message.retryMs > 0) retryUntil = performance.now() + message.retryMs;
        problem = typeof message.message === 'string' ? message.message : '服务器拒绝了这项操作。';
        render();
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
        } else if (owner && wasSeated) {
          connect();
          for (const listener of roomListeners) listener(null);
        } else if (!owner && resume?.token && (wasSeated || reconnecting)) {
          scheduleGuestReconnect(event.reason || problem || DISCONNECTED);
        } else {
          returnToJoin(event.reason || problem || DISCONNECTED, false);
        }
      } else if (handedOff) {
        for (const listener of disconnectListeners) listener(DISCONNECTED);
      } else {
        id = roomId = room = pending = layoutCheck = rooms = null;
        layoutProblem = '';
        cache = emptyCache();
        render();
      }
    });
    render();
  }

  for (const { id: key, button } of roomCards) button.addEventListener('click', () => {
    selected = key;
    problem = '';
    render();
  });
  name.addEventListener('change', () => {
    const nickname = name.value.trim();
    if (!single && validName(nickname)) saveName(nickname);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const summary = selectedRoom();
    if (!summary?.joinable || join.disabled) return;
    const nickname = name.value.trim();
    if (!validName(nickname)) {
      problem = `请输入 1–${NAME_LIMIT} 个字符的昵称，不可包含控制字符或文字方向控制符。`;
      render();
      return;
    }
    requestJoin({
      roomId: summary.id, name: nickname, ...friend?.request(),
      ...(summary.phase === 'empty' ? {
        map: preselectedMap,
        ...(preselectedBotCount !== null && { botCount: preselectedBotCount }),
        ...(preselectedBotDifficulty !== null && { botDifficulty: preselectedBotDifficulty }),
      } : {}),
    });
  });
  for (const [map, button] of mapButtons) {
    button.addEventListener('click', () => {
      if (single) return menu.select(map);
      if (id == null && selectedRoom()?.phase === 'empty') {
        preselectedMap = map;
        render();
      } else if (isHost() && room.phase === 'lobby' && room.map !== map) send({ type: 'map', map });
    });
  }
  botDifficultySelect.addEventListener('change', () => {
    const next = botDifficultySelect.value;
    if (!isBotDifficulty(next)) return;
    if (id == null && selectedRoom()?.phase === 'empty') {
      preselectedBotDifficulty = next;
      render();
    } else if (isHost() && (room.phase === 'lobby' || room.phase === 'results') && room.botDifficulty !== next) {
      session.setBotConfig({ botDifficulty: next });
    }
  });
  botCountSelect.addEventListener('change', () => {
    const next = Number(botCountSelect.value);
    if (!isBotCount(next)) return;
    if (id == null && selectedRoom()?.phase === 'empty') {
      preselectedBotCount = next;
      render();
    } else if (isHost() && (room.phase === 'lobby' || room.phase === 'results') && room.botCount !== next) {
      session.setBotConfig({ botCount: next });
    }
  });
  start.addEventListener('click', () => {
    if (single) return menu.start();
    if (isHost() && room.phase === 'results') session.requestLobby();
    else if (canStart()) send({ type: 'start' });
  });
  retry.addEventListener('click', () => { if (connection === 'closed') connect(); });
  resumeButton.addEventListener('click', tryResume);
  leave.addEventListener('click', () => {
    session.leave();
    if (!single) location.reload();
  });
  invite.addEventListener('click', () => invite.select());
  const copyInvite = test('copy-invite');
  copyInvite.addEventListener('click', async () => {
    invite.select();
    let copied = false;
    try { await navigator.clipboard.writeText(invite.value); copied = true; } catch {}
    if (!copied) try { copied = document.execCommand('copy'); } catch {}
    copyInvite.textContent = copied ? t('topbar.copied') : t('legacy.copyCtrlC');
    setTimeout(() => { copyInvite.textContent = t('topbar.copy'); }, 1800);
  });
  back.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (single) return menu.back();
    session.leave();
    location.assign(back.href);
  });
  function applyStaticLocale() {
    const lang = getLocale();
    langToggle?.setAttribute?.('aria-label', t('lang.switchAria'));
    langZh?.setAttribute?.('aria-pressed', String(lang === 'zh'));
    langEn?.setAttribute?.('aria-pressed', String(lang === 'en'));
    if (!single) {
      setText(panel.querySelector('#eq-lan-title'), t('legacy.title'));
      setText(back, t('legacy.backSolo'));
      setText(test('h-join'), t('legacy.joinTitle'));
      setText(test('form-hint'), t('legacy.formHint'));
    }
    setText(retry, t('guest.retry'));
    test('rooms')?.setAttribute?.('aria-label', t('legacy.roomsAria'));
    setText(test('lbl-name'), t('legacy.nickLabel'));
    if (name) name.placeholder = t('dg.nickPlaceholder');
    setText(leave, t('dg.leaveRoom'));
    setText(test('lbl-invite'), t('legacy.inviteAddr'));
    setText(copyInvite, t('topbar.copy'));
    setText(inviteHelp, t(localOnly ? 'legacy.inviteLocalHelp' : 'legacy.inviteLanHelp'));
    setText(test('h-members'), t('legacy.membersTitle'));
    setText(empty, t('legacy.membersEmpty'));
    setText(test('h-scores'), t('legacy.scoresTitle'));
    setText(test('h-maps'), t('solo.pickMap'));
    test('maps-group')?.setAttribute?.('aria-label', t('legacy.mapsAria'));
    for (const [mapId, btn] of mapButtons) setText(btn, localizedDistrict(mapId).name);
    setText(test('lbl-bot-diff'), t('bot.difficulty'));
    setText(test('lbl-bot-count'), t('bot.count'));
    if (botDifficultySelect?.options) {
      for (let i = 0; i < botDifficultySelect.options.length; i++) {
        const opt = botDifficultySelect.options[i];
        opt.textContent = botDifficultyLabel(opt.value);
      }
    }
    if (botCountSelect?.options) {
      for (let i = 0; i < botCountSelect.options.length; i++) {
        const opt = botCountSelect.options[i];
        const n = Number(opt.value);
        opt.textContent = n === 0 ? t('legacy.noAiOpt') : t('bot.countVal', { count: n });
      }
    }
    friend?.applyLocale?.();
    rosterKey = '';
    render();
  }
  langZh?.addEventListener?.('click', () => setLocale('zh'));
  langEn?.addEventListener?.('click', () => setLocale('en'));
  const unsubLocale = onLocaleChange(applyStaticLocale);
  root.append(panel);
  window.addEventListener('pagehide', closeForNavigation);
  connect();
  return ready;
}

