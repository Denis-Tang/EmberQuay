import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isLanHost, startLanServer } from '../server/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const defaultPort = 4174;

async function chooseHost(explicitHost, signal, interrupt) {
  if (explicitHost !== undefined) {
    if (!isLanHost(explicitHost)) throw new Error('--host 必须是回环、私网或链路本地 IPv4 地址。');
    return explicitHost;
  }
  const candidates = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
    addresses.filter(({ internal, address }) => !internal && isLanHost(address))
      .map(({ address }) => ({ name, address })));
  if (!candidates.length) throw new Error('未找到私网或链路本地 IPv4，请先连接朋友所在的 Wi-Fi 或有线网络。');
  if (candidates.length === 1) return candidates[0].address;

  console.log('请选择与朋友相连的 Wi-Fi 或有线网卡；不要选虚拟网卡或 VPN。');
  candidates.forEach(({ name, address }, i) => console.log(`  ${i + 1}. ${name} — ${address}`));
  if (!stdin.isTTY) throw new Error('无法在非交互终端选择网卡，请用 --host 指定上面列出的 IPv4。');

  const prompt = createInterface({ input: stdin, output: stdout, signal, prompt: '网卡编号: ' });
  prompt.on('SIGINT', interrupt);
  try {
    prompt.prompt();
    for await (const line of prompt) {
      const number = line.trim();
      if (/^[1-9]\d*$/.test(number) && Number(number) <= candidates.length) {
        return candidates[Number(number) - 1].address;
      }
      console.log(`请输入 1 到 ${candidates.length} 之间的编号。`);
      prompt.prompt();
    }
    signal.throwIfAborted();
    throw new Error('未选择网卡。');
  } finally {
    prompt.close();
  }
}

function openLobby(url) {
  if (process.platform !== 'win32') return;
  // Pass just the server-generated URL to Windows, without interpreting it as a cmd command.
  const handler = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe');
  execFile(handler, ['url.dll,FileProtocolHandler', url], { windowsHide: true }, err => {
    if (err) console.warn(`无法自动打开浏览器，请手动访问：${url}`);
  });
}

async function main() {
  const { values } = parseArgs({ options: {
    host: { type: 'string' }, port: { type: 'string' }, open: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('用法：node scripts/start-lan.mjs [--host IPv4] [--port 4174] [--open]');
    console.log('默认选择局域网网卡，Windows 下只有 --open 才打开大厅。回环地址或端口 0 不打开浏览器。');
    return;
  }
  const port = values.port === undefined ? defaultPort : Number(values.port);
  if (values.port !== undefined && (!/^\d+$/.test(values.port) || port > 65535)) {
    throw new Error('--port 必须是 0 到 65535 之间的整数。');
  }

  const stop = new AbortController();
  const { signal } = stop;
  function interrupt() { requestStop(130); }
  function terminate() { requestStop(143); }
  function requestStop(exitCode) {
    if (signal.aborted) return;
    process.exitCode = exitCode;
    console.log('\n正在停止并清理本次构建…');
    stop.abort();
  }
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  let sessionDir, lan;
  try {
    const host = await chooseHost(values.host, signal, interrupt);
    signal.throwIfAborted();
    console.log(`正在构建当前工作区，准备监听 ${host}:${port}…`);
    const { build } = await import('vite');
    signal.throwIfAborted();
    sessionDir = await mkdtemp(join(tmpdir(), 'ember-quay-lan-'));
    signal.throwIfAborted();
    const staticRoot = join(sessionDir, 'web');
    await build({ root, configLoader: 'runner', logLevel: 'warn', cacheDir: join(sessionDir, 'vite-cache'),
      build: { outDir: staticRoot, emptyOutDir: false } });
    signal.throwIfAborted();
    try {
      lan = await startLanServer({ host, port, staticRoot });
    } catch (err) {
      if (err.code === 'EADDRINUSE') throw new Error(`${host}:${port} 已被占用，请先关闭占用该端口的服务；不会自动换端口。`);
      throw err;
    }
    signal.throwIfAborted();

    const url = new URL('/?lan=1', lan.url).href;
    console.log(`Ember Quay 局域网大厅：${url}`);
    console.log('保持此窗口运行，同一地址可供下一局继续使用；按 Ctrl+C 停止。');
    if (values.open && !host.startsWith('127.') && port !== 0) openLobby(url);
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
  } catch (err) {
    if (!signal.aborted) throw err;
  } finally {
    try {
      try {
        await lan?.close();
      } finally {
        if (sessionDir) await rm(sessionDir, { recursive: true, force: true, maxRetries: 3 });
      }
    } finally {
      process.off('SIGINT', interrupt);
      process.off('SIGTERM', terminate);
    }
  }
}

try {
  await main();
} catch (err) {
  console.error(`无法开房：${err.message}`);
  process.exitCode = 1;
}
