// Hosts the existing LAN server (server/index.mjs) inside the desktop process.
// Friends join from any browser at http://<address>:<port>/?lan=1; the host plays from app://.
import { networkInterfaces } from 'node:os';
import { isLanAddress, lanCandidates } from './paths.mjs';

export const LAN_PORT = 4174;

export function createLanHost({ webRoot, log }) {
  let current = null, starting = null;
  const status = () => current ? { hosting: true, address: current.address, url: current.url,
    invite: `${current.url}/?lan=1` } : { hosting: false };

  async function stop() {
    const server = current?.server;
    current = null;
    if (server) {
      await server.close();
      log.info('[lan] room closed');
    }
    return status();
  }

  async function start(address, port = LAN_PORT) {
    if (!isLanAddress(address)) throw new Error('只能在局域网地址上开房。');
    const loopback = address.startsWith('127.');
    if (!loopback && !lanCandidates(networkInterfaces()).some(c => c.address === address)) {
      throw new Error('这块网卡已经不可用，请重新选择。');
    }
    if (current?.address === address && (port === 0 || current.port === port)) return status();
    if (starting) await starting.catch(() => {});
    await stop();
    const { startLanServer } = await import('../server/index.mjs');
    starting = startLanServer({ host: address, port, staticRoot: webRoot });
    try {
      const server = await starting;
      const url = new URL(server.url);
      current = { server, address, port: Number(url.port), url: url.origin };
      log.info(`[lan] room open at ${current.url}`);
      return status();
    } catch (err) {
      if (err.code === 'EADDRINUSE') throw new Error(`${address}:${port} 已被其他程序占用。请先关闭占用它的程序（例如另一个开着的房间）。`);
      if (err.code === 'EADDRNOTAVAIL') throw new Error(`${address} 不是这台电脑当前的地址，请重新选择网卡。`);
      throw err;
    } finally { starting = null; }
  }

  return {
    interfaces: () => lanCandidates(networkInterfaces()),
    status, start, stop,
  };
}
