// Desktop shell rules that do not need Electron: path safety, CLI parsing, LAN address rules,
// invite parsing, and the app:// lobby endpoint. The packaged app is checked by `--smoke`.
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { guardSmokeAudio } from '../desktop/smoke-audio.mjs';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { createLanHost } from '../desktop/lan-host.mjs';
import { createLogger } from '../desktop/log.mjs';
import { APP_ORIGIN, createExitCoordinator, isArmoryUrl, isLanAddress, isMainIndexUrl, isPrivateLanAddress, lanCandidates, parseConsoleMessage, parseDesktopArgs, parseInvite, resolveWebPath, sanitizeAppNavigation, sanitizeUpdateFeed, sanitizeWindowBounds, updateChannelForVersion } from '../desktop/paths.mjs';
import { isLanHost } from '../server/index.mjs';
import { desktopServer } from '../src/lan-endpoint.js';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';

test('host checks require verified mute before page creation; normal play stays audible', () => {
  guardSmokeAudio({}, parseDesktopArgs([]));
  for (const mode of ['--smoke', '--smoke-update', '--smoke-second']) {
    const app = new EventEmitter();
    const switches = new Set();
    app.commandLine = { appendSwitch: s => switches.add(s), hasSwitch: s => switches.has(s) };
    app.exit = code => { app.failure = code; };
    guardSmokeAudio(app, parseDesktopArgs([mode]));
    assert.ok(switches.has('mute-audio'));
    for (const page of [new EventEmitter(), new EventEmitter()]) {
      page.setAudioMuted = value => { page.muted = value; };
      page.isAudioMuted = () => page.muted;
      app.emit('web-contents-created', {}, page);
      assert.equal(page.muted, true);
    }
    assert.equal(app.failure, undefined);
    app.emit('web-contents-created', {}, Object.assign(new EventEmitter(), {
      setAudioMuted() {}, isAudioMuted: () => false,
    }));
    assert.equal(app.failure, 1);
  }
  const source = file => readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.match(source('../desktop/main.mjs'), /guardSmokeAudio\(app, args\);[^]*?app\.requestSingleInstanceLock/);
  for (const name of ['bench-gpu', 'capture-quality-shots', 'verify-visual', 'verify-lan-smooth', 'verify-audio-levels']) {
    const script = source(`./${name}.mjs`);
    assert.match(script, /await launchSilent\(/);
    assert.doesNotMatch(script, /chromium\.launch\(/);
  }
});

const repoRoot = resolve(fileURLToPath(import.meta.url), '../..');
const root = join('C:', 'Program Files', 'Ember Quay', 'resources', 'web');

test('app:// paths stay inside the web root', () => {
  assert.equal(resolveWebPath(root, '/'), join(root, 'index.html'));
  assert.equal(resolveWebPath(root, '/armory.html'), join(root, 'armory.html'));
  assert.equal(resolveWebPath(root, '/assets/main-abc.js'), join(root, 'assets', 'main-abc.js'));
  assert.equal(resolveWebPath(root, '/art/%E6%B5%B7.jpg'), join(root, 'art', '海.jpg'));
  for (const evil of ['/../secret.txt', '/assets/../../x', '/%2e%2e/x', '/%2e%2e%2fx', '/..%5cx', '/C:/Windows/win.ini',
    '/%00', '/%E0%A4%A']) {
    assert.equal(resolveWebPath(root, evil), null, evil);
  }
  assert.ok(!resolveWebPath(root, '/a/b').endsWith(sep));
});

test('desktop command line', () => {
  assert.deepEqual(parseDesktopArgs(['electron.exe', '.']),
    { smoke: false, smokeSecond: false, smokeUpdate: false, out: null, userData: null, updateFeed: null, hidden: false });
  const smoke = parseDesktopArgs(['EmberQuay.exe', '--smoke', '--out', 'D:/out']);
  assert.equal(smoke.smoke, true); assert.equal(smoke.out, 'D:/out'); assert.equal(smoke.hidden, true);
  const second = parseDesktopArgs(['x', '--smoke-second', '--smoke-user-data', 'C:/tmp/p']);
  assert.equal(second.userData, 'C:/tmp/p'); assert.equal(second.hidden, true);
  assert.equal(parseDesktopArgs(['x', '--smoke-update', '--update-feed', 'http://127.0.0.1:5000/']).updateFeed, 'http://127.0.0.1:5000/');
  const inline = parseDesktopArgs(['x', '--smoke-update', '--update-feed=http://127.0.0.1:5000/?a=b', '--out=C:/o']);
  assert.equal(inline.updateFeed, 'http://127.0.0.1:5000/?a=b'); assert.equal(inline.out, 'C:/o');
});

test('desktop LAN address rule matches the server rule', () => {
  const samples = ['127.0.0.1', '10.0.0.5', '172.16.0.1', '172.31.255.255', '172.32.0.1', '192.168.1.23', '192.169.0.1',
    '169.254.3.4', '8.8.8.8', '0.0.0.0', '255.255.255.255', '256.1.1.1', '1.2.3', 'localhost', '', '::1', '192.168.01.1'];
  for (const address of samples) assert.equal(isLanAddress(address), isLanHost(address), address);
});

test('only reachable IPv4 adapters are offered for hosting with RFC1918 > link-local > virtual priority', () => {
  const nics = lanCandidates({
    'vEthernet (Default Switch)': [{ family: 'IPv4', internal: false, address: '172.28.240.1' }],
    'USB Ethernet': [{ family: 'IPv4', internal: false, address: '169.254.12.34' }],
    'Wi-Fi': [{ family: 'IPv4', internal: false, address: '192.168.1.23' }, { family: 'IPv6', internal: false, address: 'fe80::1' }],
    Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
    VPN: [{ family: 'IPv4', internal: false, address: '100.64.0.2' }],
    Ethernet: [{ family: 4, internal: false, address: '10.0.0.9' }],
    'Docker0': [{ family: 'IPv4', internal: false, address: '169.254.9.9' }],
  });
  assert.deepEqual(nics, [
    { name: 'Wi-Fi', address: '192.168.1.23', virtual: false },
    { name: 'Ethernet', address: '10.0.0.9', virtual: false },
    { name: 'USB Ethernet', address: '169.254.12.34', virtual: false },
    { name: 'vEthernet (Default Switch)', address: '172.28.240.1', virtual: true },
    { name: 'Docker0', address: '169.254.9.9', virtual: true },
  ], 'physical RFC1918 first, then physical link-local, then virtual');
  assert.equal(isPrivateLanAddress('192.168.1.23'), true);
  assert.equal(isPrivateLanAddress('10.0.0.9'), true);
  assert.equal(isPrivateLanAddress('172.16.0.1'), true);
  assert.equal(isPrivateLanAddress('169.254.12.34'), false);
  assert.equal(isPrivateLanAddress('127.0.0.1'), false);
});

test('invite links accept http URLs, IPv4:port, and bare private IPv4 while rejecting invalid inputs', () => {
  assert.equal(parseInvite(' http://192.168.1.23:4174/?lan=1 '), 'http://192.168.1.23:4174');
  assert.equal(parseInvite('http://10.0.0.9:4174'), 'http://10.0.0.9:4174');
  assert.equal(parseInvite('192.168.1.88'), 'http://192.168.1.88:4174');
  assert.equal(parseInvite('10.0.0.5/?lan=1'), 'http://10.0.0.5:4174');
  assert.equal(parseInvite('172.16.5.9:5123'), 'http://172.16.5.9:5123');
  assert.equal(parseInvite('127.0.0.1'), 'http://127.0.0.1:4174');
  assert.equal(parseInvite('192.168.1.88:80'), 'http://192.168.1.88');
  for (const bad of [
    'https://192.168.1.23:4174/', 'http://example.com:4174/', 'http://8.8.8.8/',
    'http://u:p@192.168.1.2/', 'javascript:alert(1)', '', '8.8.8.8', '192.168.1.88:',
    '192.168.1.88:0', '192.168.1.88:99999', '192.168.1.88:abc', '192.168.1.88 extra',
    '192.168.01.1', '2130706433', 'not-an-ip', 'http://192.168.1.88:0/',
  ]) {
    assert.equal(parseInvite(bad), null, bad);
  }
});

test('sanitizeAppNavigation strips stray ?lan=1 on main app page while preserving ?server= and rejecting external URLs', () => {
  assert.deepEqual(sanitizeAppNavigation(`${APP_ORIGIN}/?lan=1&map=arcade`),
    { allowed: true, redirect: `${APP_ORIGIN}/?map=arcade` });
  assert.deepEqual(sanitizeAppNavigation(`${APP_ORIGIN}/index.html?lan=1`),
    { allowed: true, redirect: `${APP_ORIGIN}/index.html` });
  assert.deepEqual(sanitizeAppNavigation(`${APP_ORIGIN}/?lan=1&map=garden&server=http%3A%2F%2F127.0.0.1%3A4174`),
    { allowed: true, redirect: null });
  assert.deepEqual(sanitizeAppNavigation(`${APP_ORIGIN}/?map=cyber`),
    { allowed: true, redirect: null });
  assert.deepEqual(sanitizeAppNavigation(`${APP_ORIGIN}/armory.html`),
    { allowed: true, redirect: null });
  assert.equal(sanitizeAppNavigation('https://example.com/'), null);
  assert.equal(sanitizeAppNavigation('app://evil.example/?lan=1'), null);
});

test('the lobby endpoint override applies only to the app:// origin', () => {
  const app = new URL('app://ember-quay/?lan=1&server=http%3A%2F%2F192.168.1.23%3A4174');
  assert.equal(desktopServer(app)?.href, 'http://192.168.1.23:4174/');
  assert.equal(desktopServer(new URL('http://192.168.1.23:4174/?lan=1&server=http://10.0.0.1:4174')), null, 'browsers ignore it');
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1&server=https://x:1')), null);
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1')), null);
});

test('desktop lan-host status(), DHCP stale-IP fallback, and atomic closeToSolo()', { timeout: 15000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ember-desktop-host-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const log = { info() {}, warn() {}, error() {} };

  // Seed a stale saved DHCP IP that is no longer present in current physical candidates.
  const liveNics = lanCandidates(networkInterfaces());
  const bindable = liveNics.find(c => !c.virtual && isPrivateLanAddress(c.address))?.address ?? '127.0.0.1';
  writeFileSync(join(dir, 'room-settings.json'), JSON.stringify({ allowFriends: true, address: '192.168.250.99', password: null }));
  const lan = createLanHost({
    webRoot: 'dist', userData: dir, log,
    restorePort: 0, // A running desktop room may already own the default LAN port.
    getInterfaces: () => ({
      'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.29.0.1' }],
      'Wi-Fi': [{ family: 'IPv4', internal: false, address: bindable }],
    }),
  });
  t.after(lan.close);

  const ticket = await lan.session();
  const restored = lan.status();
  assert.equal(restored.hosting, true);
  assert.equal(restored.address, bindable, 'stale saved DHCP IP silently falls back to top physical candidate');
  assert.equal(restored.listenerActive, true);
  assert.equal(restored.friends, 0);
  assert.equal(restored.inMatch, false);

  // Connect owner and a friend, start a match, and verify closeToSolo() atomically settles, disconnects, and closes listener.
  async function wsClient(url, origin = url) {
    const ws = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin, handshakeTimeout: 3000 });
    const inbox = [];
    ws.on('message', d => inbox.push(JSON.parse(d)));
    await once(ws, 'open');
    async function wait(type, pred = () => true) {
      const signal = AbortSignal.timeout(4000);
      for (;;) {
        const idx = inbox.findIndex(m => m.type === type && pred(m));
        if (idx >= 0) return inbox.splice(0, idx + 1).at(-1);
        await once(ws, 'message', { signal });
      }
    }
    return { ws, wait, send: m => ws.send(JSON.stringify(m)) };
  }

  const host = await wsClient(ticket.url, APP_ORIGIN);
  host.send({ type: 'join', protocol: LAN_INPUT_PROTOCOL, name: '房主', hostToken: ticket.hostToken });
  const joinedHost = await host.wait('joined');
  assert.ok(!joinedHost.warning, 'silent DHCP fallback must not emit a restore warning');
  await host.wait('room');

  const friend = await wsClient(restored.url);
  friend.send({ type: 'join', protocol: LAN_INPUT_PROTOCOL, name: '朋友' });
  await friend.wait('joined');
  await host.wait('room', r => r.players.length === 2);

  host.send({ type: 'start', map: 'cyber' });
  const loading = await host.wait('room', r => r.phase === 'loading');
  assert.equal(lan.status().inMatch, true);
  assert.equal(lan.status().friends, 1);
  assert.equal(lan.status().listenerActive, true);
  const layout = { type: 'layout', map: loading.map, matchId: loading.matchId, layoutVersion: loading.layoutVersion };
  friend.send(layout);
  host.send(layout);
  await friend.wait('state');

  const friendClosed = once(friend.ws, 'close');
  const afterClose = await lan.closeToSolo();
  const [closeCode, closeReason] = await friendClosed;
  assert.equal(closeCode, 1000);
  assert.equal(closeReason.toString(), '房主已关闭房间');
  assert.deepEqual(afterClose, { hosting: false, listenerActive: false, friends: 0, inMatch: false });
  // Port must already be closed before closeToSolo() resolved.
  await assert.rejects(wsClient(restored.url), { code: 'ECONNREFUSED' });
  const savedAfter = JSON.parse(readFileSync(join(dir, 'room-settings.json'), 'utf8'));
  assert.equal(savedAfter.allowFriends, false);
  const backMenu = await host.wait('room', r => r.phase === 'menu');
  assert.equal(backMenu.matchId, null);
  assert.equal(backMenu.players.length, 1);
});

test('preview versions activate the isolated preview update channel; stable and rc versions stay default', () => {
  assert.equal(updateChannelForVersion('1.4.0-preview.1'), 'preview');
  assert.equal(updateChannelForVersion('1.4.0-preview.12'), 'preview');
  assert.equal(updateChannelForVersion('2.0.0-preview'), 'preview');
  for (const other of ['1.3.0', '1.4.0', '1.1.0-rc.1', '1.4.0-beta.1', '1.4.0-alpha.1', '', null, undefined]) {
    assert.equal(updateChannelForVersion(other), null, String(other));
  }
});

test('preview builder config stays isolated from stable installs and seals updates to the preview channel', () => {
  const pkg = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8'));
  const stable = pkg.build;
  const preview = JSON.parse(readFileSync(resolve(repoRoot, 'desktop/preview-builder.json'), 'utf8'));

  assert.notEqual(preview.appId, stable.appId, 'preview must use a separate Windows appId');
  assert.notEqual(preview.productName, stable.productName, 'preview must use a separate userData productName');
  assert.notEqual(preview.executableName, stable.executableName, 'preview must use a separate exe name');
  assert.notEqual(preview.extraMetadata?.name, pkg.name, 'preview must install to a separate Programs folder');
  assert.equal(preview.extraMetadata?.productName, preview.productName);
  assert.equal(updateChannelForVersion(preview.extraMetadata?.version), 'preview');
  assert.notEqual(preview.nsis?.shortcutName, stable.nsis?.shortcutName);
  assert.notEqual(preview.nsis?.uninstallDisplayName, stable.nsis?.uninstallDisplayName);
  assert.equal(preview.publish?.[0]?.provider, 'github');
  assert.equal(preview.publish?.[0]?.releaseType, 'prerelease');
  assert.equal(preview.publish?.[0]?.channel, 'preview');
  assert.equal(preview.electronVersion, pkg.devDependencies.electron, 'preview Electron version matches package.json');
});

test('parseConsoleMessage handles Electron 35+/45 single-object events, legacy positional args, and malformed inputs', () => {
  assert.deepEqual(
    parseConsoleMessage({ level: 'error', message: 'WebGL failed', lineNumber: 42, sourceId: 'app://ember-quay/main.js' }),
    { level: 'error', message: 'WebGL failed', line: 42, source: 'app://ember-quay/main.js' },
  );
  assert.deepEqual(
    parseConsoleMessage({}, 3, 'legacy error', 17, 'app://ember-quay/old.js'),
    { level: 3, message: 'legacy error', line: 17, source: 'app://ember-quay/old.js' },
  );
  assert.deepEqual(
    parseConsoleMessage({}, { level: 'warning', message: 'sw warn', lineNumber: 8, sourceId: 'sw.js' }),
    { level: 'warning', message: 'sw warn', line: 8, source: 'sw.js' },
  );
  assert.deepEqual(parseConsoleMessage(null, null), { level: null, message: '', line: 0, source: '' });
});

test('createLogger never throws on circular objects, BigInt values, or broken stdio pipes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ember-desktop-log-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const broken = { writable: true, destroyed: false, write() { throw Object.assign(new Error('EPIPE'), { code: 'EPIPE' }); } };
  const logger = createLogger(dir, { stdout: broken, stderr: broken });
  const cyclic = { name: 'cycle' };
  cyclic.self = cyclic;
  assert.doesNotThrow(() => {
    logger.info('ok', cyclic, 42n);
    logger.error(new Error('sample failure'));
  });
  const text = readFileSync(logger.file, 'utf8');
  assert.match(text, /INFO ok/);
  assert.match(text, /42n/);
  assert.match(text, /ERROR Error: sample failure/);
});

test('isArmoryUrl and isMainIndexUrl strictly match exact app://ember-quay paths', () => {
  assert.equal(isArmoryUrl(`${APP_ORIGIN}/armory.html`), true);
  assert.equal(isArmoryUrl(`${APP_ORIGIN}/armory.html?category=pistol&view=orbit&pistol=shadow`), true);
  assert.equal(isArmoryUrl(`${APP_ORIGIN}/armory.html.evil`), false);
  assert.equal(isArmoryUrl(`${APP_ORIGIN}/armory.html/extra`), false);
  assert.equal(isArmoryUrl('https://ember-quay/armory.html'), false);
  assert.equal(isArmoryUrl('app://other/armory.html'), false);

  assert.equal(isMainIndexUrl(`${APP_ORIGIN}/`), true);
  assert.equal(isMainIndexUrl(`${APP_ORIGIN}/index.html?map=cyber`), true);
  assert.equal(isMainIndexUrl(`${APP_ORIGIN}/index.html.evil`), false);
  assert.equal(isMainIndexUrl(`${APP_ORIGIN}/armory.html`), false);
});

test('sanitizeWindowBounds drops off-screen monitor coordinates and clamps malformed dimensions', () => {
  const primary = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  const secondary = { workArea: { x: 1920, y: 0, width: 2560, height: 1400 } };

  // Valid position on a connected secondary monitor is preserved.
  assert.deepEqual(
    sanitizeWindowBounds({ x: 2100, y: 120, width: 1600, height: 900 }, [primary, secondary]),
    { width: 1600, height: 900, x: 2100, y: 120 },
  );
  // Disconnected secondary monitor drops x/y so Electron centers on the primary monitor.
  assert.deepEqual(
    sanitizeWindowBounds({ x: 2100, y: 120, width: 1600, height: 900 }, [primary]),
    { width: 1600, height: 900 },
  );
  // Titlebar far above top of screen drops x/y.
  assert.deepEqual(
    sanitizeWindowBounds({ x: 100, y: -400, width: 1600, height: 900 }, [primary]),
    { width: 1600, height: 900 },
  );
  // Invalid/negative or tiny dimensions fall back or clamp cleanly.
  assert.deepEqual(sanitizeWindowBounds({ x: 10, y: 10, width: -100, height: 900 }, [primary]), { width: 1600, height: 900 });
  assert.deepEqual(sanitizeWindowBounds({ x: 50, y: 50, width: 400, height: 300 }, [primary]), { width: 1024, height: 600, x: 50, y: 50 });
  assert.deepEqual(sanitizeWindowBounds({ x: 5000, y: 5000, width: 5000, height: 4000 }, [primary]), { width: 1920, height: 1040 });
});

test('createExitCoordinator never deadlocks on lan.close failure and surfaces update install failures', async () => {
  const logs = [];
  const log = { warn: (...a) => logs.push(a), error: (...a) => logs.push(a) };

  // 1) Plain exit survives lan.close() rejection and still invokes quit().
  let quitCalls = 0;
  const exitOnCloseErr = createExitCoordinator({
    lan: { activity: () => ({ inMatch: false, friends: 0 }), close: async () => { throw new Error('EPIPE'); } },
    updater: { ready: () => false, install: () => false, installOnQuit: () => false, status: () => ({}) },
    confirm: async () => true,
    flushStorage: () => { throw new Error('flush failed'); },
    quit: () => { quitCalls++; },
    log,
  });
  assert.deepEqual(await exitOnCloseErr.requestExit(false), { ok: true });
  assert.equal(exitOnCloseErr.isQuitting(), true);
  assert.equal(quitCalls, 1);

  // 2) Update install surfaces failure reason when updater.install() returns false, while user cancel omits reason.
  let installResult = false;
  let confirmReply = false;
  const exitUpdate = createExitCoordinator({
    lan: { activity: () => ({ inMatch: false, friends: 1 }), close: async () => {} },
    updater: {
      ready: () => true,
      install: () => installResult,
      installOnQuit: () => false,
      status: () => ({ state: 'error', message: 'installer spawn failed' }),
    },
    confirm: async () => confirmReply,
    flushStorage: () => {},
    quit: () => {},
    log,
  });
  assert.deepEqual(await exitUpdate.requestExit(true), { ok: false });
  assert.equal(exitUpdate.isQuitting(), false);

  confirmReply = true;
  assert.deepEqual(await exitUpdate.requestExit(true), { ok: false, reason: 'installer spawn failed' });
  assert.equal(exitUpdate.isQuitting(), false, 'failed installer launch must not stick quitting=true');

  installResult = true;
  assert.deepEqual(await exitUpdate.requestExit(true), { ok: true });
  assert.equal(exitUpdate.isQuitting(), true);
});

test('security boundaries: NTFS stream colons, missing-value CLI flags, loopback-only update feeds, and LAN-only desktopServer', () => {
  // NTFS alternate data stream paths are rejected.
  assert.equal(resolveWebPath(root, '/index.html::$DATA'), null);
  assert.equal(resolveWebPath(root, '/assets/file:stream.js'), null);

  // Missing value after --out must never swallow --smoke (which would disarm guardSmokeAudio).
  const missingOut = parseDesktopArgs(['EmberQuay.exe', '--out', '--smoke']);
  assert.equal(missingOut.out, null);
  assert.equal(missingOut.smoke, true);
  assert.equal(missingOut.hidden, true);
  assert.equal(parseDesktopArgs(['EmberQuay.exe', '--out=']).out, null);

  // --update-feed only accepts local loopback http:// feeds with no credentials.
  assert.equal(sanitizeUpdateFeed('http://127.0.0.1:47811/'), 'http://127.0.0.1:47811/');
  assert.equal(sanitizeUpdateFeed('http://localhost:5000/feed/'), 'http://localhost:5000/feed/');
  assert.equal(sanitizeUpdateFeed('http://[::1]:5000/'), 'http://[::1]:5000/');
  for (const badFeed of [
    'https://127.0.0.1:5000/',
    'http://192.168.1.10:5000/',
    'http://evil.example/updates/',
    'http://user:pass@127.0.0.1:5000/',
    'file:///C:/updates/',
    '',
    null,
  ]) {
    assert.equal(sanitizeUpdateFeed(badFeed), null, String(badFeed));
  }

  // desktopServer enforces app://ember-quay origin and private/loopback/link-local IPv4 only.
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1&server=http%3A%2F%2F127.0.0.1%3A4174'))?.href, 'http://127.0.0.1:4174/');
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1&server=http%3A%2F%2F10.0.0.5%3A4174'))?.href, 'http://10.0.0.5:4174/');
  assert.equal(desktopServer(new URL('app://other-app/?lan=1&server=http%3A%2F%2F192.168.1.23%3A4174')), null);
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1&server=http%3A%2F%2F8.8.8.8%3A4174')), null);
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1&server=http%3A%2F%2Fexample.com%3A4174')), null);
  assert.equal(desktopServer(new URL('app://ember-quay/?lan=1&server=http%3A%2F%2F192.168.1.23%3A0')), null);
});


