import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { DEFAULT_LAN_PORT, isLanAddress, isPrivateLanAddress, lanCandidates } from './paths.mjs';
import { openRoomStore } from '../server/room-store.mjs';

export const LAN_PORT = DEFAULT_LAN_PORT;

function bestPhysicalAddress(candidates) {
  return candidates.find(c => !c.virtual && isPrivateLanAddress(c.address))?.address
    ?? candidates.find(c => !c.virtual)?.address;
}

export function createLanHost({ webRoot, log, userData, onActivity, onStatus, getInterfaces = networkInterfaces, restorePort = LAN_PORT }) {
  let core, room, local, hostToken, current, store, lastStatusKey = '';
  function remember(address) {
    if (!store || (store.settings.allowFriends === Boolean(address) && store.settings.address === address)) return;
    Object.assign(store.settings, { allowFriends: Boolean(address), address });
    store.saveSettings();
  }
  const activity = () => core?.activity() ?? current?.activity() ?? { inMatch: false, friends: 0 };
  function status() {
    const { inMatch, friends } = activity();
    const base = { listenerActive: Boolean(current), friends, inMatch };
    if (!current || (room && !room.accepting)) return { hosting: false, ...base };
    return { hosting: true, address: current.address.address, url: current.url, invite: `${current.url}/?lan=1`, ...base };
  }
  function notifyStatus() {
    if (!onStatus) return;
    const next = status();
    const key = JSON.stringify(next);
    if (key === lastStatusKey) return;
    lastStatusKey = key;
    onStatus(next);
  }

  // IPC may issue a stop or quit while a bind is still in flight.
  let pending = Promise.resolve();
  function run(operation) {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  }

  function consumeHostToken(value) {
    if (!hostToken || value !== hostToken) return false;
    hostToken = undefined;
    return true;
  }

  function resolveSavedAddress(saved, candidates) {
    if (saved?.startsWith('127.')) return saved;
    const physical = candidates.filter(c => !c.virtual);
    if (saved && physical.some(c => c.address === saved)) return saved;
    return bestPhysicalAddress(candidates) ?? saved;
  }

  // Only the new desktop page asks for a session. The existing lobby uses start() directly.
  async function session() {
    if (!local) {
      if (current) throw new Error('请先关闭旧版大厅。');
      const { createRoomCore } = await import('../server/room-core.mjs');
      const { listenRoom, deliver } = await import('../server/index.mjs');
      store = openRoomStore(userData, log);
      const roomCore = await createRoomCore({ desktop: true, store, unicast: deliver });
      try {
        local = await listenRoom(roomCore, { port: 0, staticRoot: webRoot, consumeHostToken });
      } catch (err) {
        roomCore.close();
        throw err;
      }
      core = roomCore;
      room = core.rooms.get('1');
      room.setAccepting(false);
      if (store.settings.allowFriends) {
        const target = resolveSavedAddress(store.settings.address, lanCandidates(getInterfaces()));
        try { await start(target, restorePort); }
        catch { store.warning += ' 无法恢复邀请，请重新选择网卡并检查端口。'; }
      }
      core.onChange(() => {
        onActivity?.(roomCore.activity());
        notifyStatus();
        if (current && !room.accepting && !room.hasFriends()) {
          run(() => core === roomCore && closeIfEmpty()).catch(err => log.error('[lan] close failed', err));
        }
      });
    }
    hostToken = randomUUID();
    return { url: local.url, hostToken };
  }

  async function closeIfEmpty() {
    // Keep the original URL reachable for reserved seats until the last reconnect deadline.
    if (room?.accepting || room?.hasFriends()) return;
    const listener = current;
    current = undefined;
    await listener?.close();
    notifyStatus();
  }

  async function start(address, port = LAN_PORT) {
    const candidates = lanCandidates(getInterfaces());
    if (address == null || address === '') {
      address = resolveSavedAddress(store?.settings.address, candidates);
      if (!address) throw new Error('未检测到局域网连接，请先连上 Wi-Fi 或网线。');
    }
    if (!isLanAddress(address)) throw new Error('只能在局域网地址上开房。');
    const loopback = address.startsWith('127.');
    if (!loopback && !candidates.some(c => c.address === address)) {
      throw new Error('这块网卡已经不可用，请重新选择。');
    }
    if (current?.address.address === address && (port === 0 || current.address.port === port)) {
      room?.setAccepting(true);
      remember(address);
      notifyStatus();
      return status();
    }
    const { listenRoom, startLanServer } = await import('../server/index.mjs');
    const options = { host: address, port, staticRoot: webRoot };
    try {
      const previous = current;
      current = core ? await listenRoom(core, options) : await startLanServer(options);
      room?.setAccepting(true);
      remember(address);
      await previous?.close();
      log.info(`[lan] room open at ${current.url}`);
      notifyStatus();
      return status();
    } catch (err) {
      if (err.code === 'EADDRINUSE') throw new Error(`${address}:${port} 已被其他程序占用。请先关闭占用它的程序（例如另一个开着的房间）。`);
      if (err.code === 'EADDRNOTAVAIL') throw new Error(`${address} 不是这台电脑当前的地址，请重新选择网卡。`);
      throw err;
    }
  }

  async function stop() {
    room?.setAccepting(false);
    remember();
    await closeIfEmpty();
    notifyStatus();
    return status();
  }

  async function closeToSolo() {
    room?.setAccepting(false);
    room?.resetToMenu({ silent: true });
    room?.disconnectFriends('房主已关闭房间');
    remember();
    await closeIfEmpty();
    notifyStatus();
    return status();
  }

  async function close() {
    core?.close();
    await Promise.all([local?.close(), current?.close()]);
    core = room = local = current = hostToken = store = undefined;
    notifyStatus();
  }

  return {
    interfaces: () => lanCandidates(getInterfaces()),
    status, activity, session: () => run(session),
    start: (address, port) => run(() => start(address, port)),
    stop: () => run(stop), closeToSolo: () => run(closeToSolo), close: () => run(close),
    disconnectFriends: () => run(async () => {
      if (!room) return status();
      room.disconnectFriends();
      await closeIfEmpty();
      notifyStatus();
      return status();
    }),
  };
}
