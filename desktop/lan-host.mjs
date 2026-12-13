import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { isLanAddress, lanCandidates } from './paths.mjs';
import { openRoomStore } from '../server/room-store.mjs';

export const LAN_PORT = 4174;

export function createLanHost({ webRoot, log, userData, onActivity }) {
  let core, room, local, hostToken, current, store;
  function remember(address) {
    if (!store || (store.settings.allowFriends === Boolean(address) && store.settings.address === address)) return;
    Object.assign(store.settings, { allowFriends: Boolean(address), address });
    store.saveSettings();
  }
  function status() {
    if (!current || (room && !room.accepting)) return { hosting: false };
    return { hosting: true, address: current.address.address, url: current.url, invite: `${current.url}/?lan=1` };
  }
  const activity = () => core?.activity() ?? current?.activity() ?? { inMatch: false, friends: 0 };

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

  // Only the new desktop page asks for a session. The existing lobby uses start() directly.
  async function session() {
    if (!local) {
      if (current) throw new Error('请先关闭旧版大厅。');
      const { createRoomCore } = await import('../server/room-core.mjs');
      const { listenRoom, deliver } = await import('../server/index.mjs');
      store = openRoomStore(userData, log);
      const roomCore = await createRoomCore({ desktop: true, store, unicast: deliver });
      local = await listenRoom(roomCore, { port: 0, staticRoot: webRoot, consumeHostToken });
      core = roomCore;
      room = core.rooms.get('1');
      room.setAccepting(false);
      if (store.settings.allowFriends) {
        try { await start(store.settings.address); }
        catch { store.warning += ' 无法恢复邀请，请重新选择网卡并检查端口。'; }
      }
      core.onChange(() => {
        onActivity?.(roomCore.activity());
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
  }

  async function start(address, port = LAN_PORT) {
    if (!isLanAddress(address)) throw new Error('只能在局域网地址上开房。');
    const loopback = address.startsWith('127.');
    if (!loopback && !lanCandidates(networkInterfaces()).some(c => c.address === address)) {
      throw new Error('这块网卡已经不可用，请重新选择。');
    }
    if (current?.address.address === address && (port === 0 || current.address.port === port)) {
      room?.setAccepting(true);
      remember(address);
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
    return status();
  }

  async function close() {
    core?.close();
    await Promise.all([local?.close(), current?.close()]);
    core = room = local = current = hostToken = store = undefined;
  }

  return {
    interfaces: () => lanCandidates(networkInterfaces()),
    status, activity, session: () => run(session),
    start: (address, port) => run(() => start(address, port)),
    stop: () => run(stop), close: () => run(close),
    disconnectFriends: () => run(async () => {
      if (!room) return status();
      room.disconnectFriends();
      await closeIfEmpty();
      return status();
    }),
  };
}
