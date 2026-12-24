// Hidden self-test for the packaged app (or `electron . --smoke` in a checkout).
// Never shows or focuses a window, uses a throwaway profile, refuses pointer lock,
// and exits with 0 only if every check passed. Output: DIR/smoke.json + screenshots.
import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { APP_ORIGIN, parseConsoleMessage } from './paths.mjs';
import { DISTRICT_IDS, districtInfo } from '../src/districts.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(contents, expression, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await contents.executeJavaScript(expression).catch(() => null);
    if (value) return value;
    if (Date.now() > deadline) {
      const state = await contents.executeJavaScript(`new Promise(done => {
        const t = setTimeout(() => done({ raf: false }), 1500);
        requestAnimationFrame(() => { clearTimeout(t); done({ raf: true }); });
      }).then(r => ({ ...r, url: location.href, screen: document.querySelector('.eq-ui')?.dataset.screen ?? null,
        canvas: Boolean(document.querySelector('canvas')), hidden: document.hidden, visibility: document.visibilityState,
        scripts: [...document.scripts].map(s => s.src || 'inline'), html: document.documentElement.outerHTML.slice(0, 400) }))
        .then(async r => ({ ...r, fetched: await Promise.all(r.scripts.filter(s => s !== 'inline').map(src => fetch(src)
          .then(res => src + ' ' + res.status + ' ' + res.headers.get('content-type')).catch(e => src + ' ' + e.message))) }))`).catch(err => ({ error: err.message }));
      throw new Error(`timed out waiting for ${label}: ${JSON.stringify(state)}`);
    }
    await delay(250);
  }
}

/** Mean and spread of the captured pixels: a black or single-colour frame means nothing rendered. */
function imageStats(image) {
  const { width, height } = image.getSize();
  const bitmap = image.toBitmap();
  let sum = 0, sumSq = 0, n = 0;
  for (let i = 0; i < bitmap.length; i += 4 * 97) {
    const lum = (bitmap[i] + bitmap[i + 1] + bitmap[i + 2]) / 3;
    sum += lum; sumSq += lum * lum; n++;
  }
  const mean = sum / n;
  return { width, height, mean: Math.round(mean), spread: Math.round(Math.sqrt(sumSq / n - mean * mean)) };
}

function secondInstanceExitCode(userData) {
  // A second launch against the same profile must lose the lock and exit with code 3.
  const argv = [...(app.isPackaged ? [] : [app.getAppPath()]), '--smoke-second', '--smoke-user-data', userData];
  return new Promise(resolve => {
    const child = spawn(process.execPath, argv, { stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => { child.kill(); resolve('timeout'); }, 20_000);
    child.on('exit', code => { clearTimeout(timer); resolve(code); });
  });
}

// Observe server acknowledgements inside our own offscreen documents. Never capture join credentials.
async function roomPage(win, url) {
  const wc = win.webContents;
  wc.debugger.attach();
  await wc.debugger.sendCommand('Page.enable');
  await wc.debugger.sendCommand('Emulation.setAutomationOverride', { enabled: true });
  await wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.trace = { boot: crypto.randomUUID(), loads: [], locks: 0, webgl: 0 };
    // Observe real starts on the muted graph, including the decoded 36 x 200 ms
    // bank. A successful HTTP request alone could still fall back to noise.
    const startBuffer = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      const result = startBuffer.apply(this, args);
      if (trace.audio && this.context.state === 'running') {
        const seconds = this.buffer?.duration;
        if (Math.abs(seconds - 7.2) < .001) trace.audio.contacts++;
        // Only the owner plays the stereo report (first four slots) and ejects brass.
        if (this.buffer?.numberOfChannels === 2 && Math.abs(seconds - 4.8) < .001 && args[1]<3) trace.audio.rifles++;
        if (Math.abs(seconds - 1.6) < .001 && Math.abs(args[1]-1.4)<.001) trace.audio.casings++;
      }
      return result;
    };
    const senders = new Set();
    window.RTCPeerConnection = class extends RTCPeerConnection {
      addTransceiver(...args) {
        const tx=super.addTransceiver(...args);
        senders.add(tx.sender);
        return tx;
      }
    };
    trace.videoRates = async () => {
      const rates=[];
      for(const sender of senders){
        if(sender.track?.readyState!=='live')continue;
        const stats=await sender.getStats();
        for(const r of stats.values())if(r.type==='outbound-rtp')rates.push({
          codec:stats.get(r.codecId)?.mimeType,encoder:r.encoderImplementation,
          width:r.frameWidth, height:r.frameHeight, mbps:sender.getParameters().encodings[0].maxBitrate/1e6,
          input:stats.get(r.mediaSourceId)?.framesPerSecond,output:r.framesPerSecond,
          ms:Math.round(1000*r.totalEncodeTime/r.framesEncoded),limit:r.qualityLimitationReason,
        });
      }
      return rates;
    };
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (/webgl/.test(type)) trace.webgl++;
      return getContext.call(this, type, ...args);
    };
    Element.prototype.requestPointerLock = () => { trace.locks++; throw Error('unexpected pointer lock'); };
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', event => {
          const m = JSON.parse(event.data);
          if (m.type === 'joined') trace.issued = Boolean(m.friendKey);
          if (m.type === 'video' && m.kind === 'look') trace.turnMatch = m.matchId;
          if (m.type === 'room') {
            trace.room = m;
            if (m.phase === 'loading') trace.loads.push(m.matchId);
          }
          if (m.type === 'state') {
            trace.tick = m.tick;
            trace.match = m.matchId;
            trace.guestActive = m.players.some(p => p.name === 'Guest' && !p.staged);
          }
        });
      }
    };
  ` });
  await win.loadURL(url);
  const run = expression => wc.executeJavaScript(expression, true);
  const wait = (expression, label) => waitFor(wc, expression, 45000, label);
  const click = id => run(`(() => {
    const b = [...document.querySelectorAll('[data-testid="${id}"]')].find(node => node.getClientRects().length);
    if (!b?.getClientRects().length || b.disabled || b.closest('[inert]')) throw Error('unavailable: ${id}');
    b.click();
  })()`);
  const playing = (map, count) => wait(`trace.room?.phase === 'playing' && trace.room.map === '${map}' &&
    trace.match === trace.room.matchId && trace.room.players.length === ${count} && trace.room.players.every(p => p.ready) &&
    document.documentElement.dataset.emberReady === '1' && document.querySelector('.eq-ui').dataset.district === '${map}' &&
    document.querySelector('[data-testid="ready-enter"]')?.getClientRects().length > 0 &&
    !document.querySelector('[data-testid="ready-enter"]').closest('[inert]') && trace.match`, map + ' playing');
  return { run, wait, click, playing, capture: () => wc.capturePage(), boot: await run('trace.boot') };
}

async function exerciseRoom(win, options, out, lan, report, check) {
  win.webContents.setFrameRate(60);
  const host = await roomPage(win, APP_ORIGIN + '/?map=cyber&lanprobe');
  await host.wait("document.documentElement.dataset.emberReady === '1'", 'desktop ready');

  // Solo -> LAN -> Solo round trip inside unified single-shell (.eq-ui) with 0 .eq-lan nodes and 0 leaked buttons.
  await host.click('lobby-friends');
  const owner = await host.wait("trace.room?.phase === 'menu' && trace.room.hostId", 'private host menu');
  check('desktop defaults to private with single-shell LAN card',
    !lan.status().hosting && lan.activity().friends === 0 &&
    await host.run("!document.querySelector('.eq-lan') && Boolean(document.querySelector('[data-testid=\"lan-open-invite\"]')?.getClientRects().length) && !document.querySelector('[data-testid=\"lan-start\"]')?.getClientRects().length"));
  writeFileSync(join(out, 'lobby-lan-off.png'), (await host.capture()).toPNG());

  await host.click('mode-solo');
  await host.wait("document.documentElement.dataset.emberReady === '1' && Boolean(document.querySelector('[data-testid=\"lobby-primary\"]')?.getClientRects().length)", 'local solo menu');
  check('Solo return leaves zero .eq-lan DOM nodes or leaked controls', await host.run(`!document.querySelector('.eq-lan') &&
    !document.querySelector('[data-testid="room-change"]') && !document.querySelector('.eq-ui').inert &&
    document.querySelectorAll('.game-canvas').length === 1`));

  await host.run('trace.room = null');
  await host.click('lobby-friends');
  const returned = await host.wait("trace.room?.phase === 'menu' && trace.room.hostId", 'existing host menu');
  check('solo menu round trip preserves owner and document', owner === returned && host.boot === await host.run('trace.boot'));

  // Open LAN hosting directly (no NIC popup modal!) on deterministic loopback for smoke test.
  const { invite } = await host.run("emberDesktop.lan.host('127.0.0.1')");
  await host.wait("Boolean(document.querySelector('[data-testid=\"lan-start\"]')?.getClientRects().length)", 'LAN host open');
  check('hosting opens without NIC popup modal and shows invite URL', await host.run(`!document.querySelector('.eq-desktop-dialog') &&
    document.querySelector('[data-testid="lan-invite"]').value === ${JSON.stringify(invite)}`));
  writeFileSync(join(out, 'lobby-lan-host.png'), (await host.capture()).toPNG());

  // Set password inside collapsible Layer-2 Room Settings panel.
  await host.click('lan-cfg-toggle');
  await host.run("document.querySelector('[data-testid=room-password]').value = 'smoke-only'");
  await host.click('room-set-password');
  await host.wait("trace.room.passwordRequired", 'password enabled');
  check('host sets password in collapsible room settings', await host.run("!document.querySelector('[data-testid=room-password]').value"));

  // One active sound source at a time. Otherwise a nearby bot can hide a
  // silent local player (and make a single shot appear to play twice).
  await host.run(`{
    const range = document.querySelector('[data-testid="lan-bot-range"]');
    range.value = '0';
    range.dispatchEvent(new Event('input', { bubbles:true }));
  }`);
  await host.wait("trace.room.botCount === 0", 'no bots during audio checks');
  await host.click('lan-cfg-toggle');

  // The lobby publishes the selected district before its scene finishes loading.
  await host.click('lan-map-harbor');
  await host.wait(`trace.room.map === 'harbor' && document.querySelector('.eq-ui').dataset.district === 'harbor' &&
    document.documentElement.dataset.emberReady === '1' &&
    document.querySelector('[data-testid="lan-start"]:enabled')?.getClientRects().length > 0 &&
    !document.querySelector('[data-testid="lan-start"]').closest('[inert]')`, 'host map ready to start');
  await host.click('lan-start');
  const first = await host.playing('harbor', 1);
  async function exerciseAudio(page, role) {
    // A straight walk hits cover after just 0.64 m at one harbor spawn.
    // The diagonal gives a full stride from every spawn.
    const before = await page.run(`
      trace.audio = { contacts:0, rifles:0, casings:0 };
      __emberLanProbe.hold(['forward','right']);
      __emberLanProbe.scope().ammo
    `);
    await delay(950);
    await page.run('__emberLanProbe.hold([])');
    await delay(300);
    await page.run("trace.audio.walk = trace.audio.contacts; __emberLanProbe.hold(['jump','fire'])");
    await delay(950);
    await page.run('__emberLanProbe.hold([])');
    await delay(350);
    const cues = await page.run('({...trace.audio, ammo:__emberLanProbe.scope().ammo})');
    const spent = before - cues.ammo;
    check(role + ' schedules sampled footfalls and rifle fire',
      cues.walk>0 && cues.contacts===cues.walk+2 && spent>0 && cues.rifles===spent && cues.casings>0, {...cues,spent});
  }
  check('private loading before layout and play', await host.run('trace.loads.includes(trace.match)'));
  const escape = () => host.run("window.dispatchEvent(new KeyboardEvent('keydown', {code:'Escape'}))");
  await host.run('window.__emberLanProbe.enter()');
  await host.wait("document.querySelector('.eq-ui').dataset.screen === 'playing'", 'host controls');
  await exerciseAudio(host, 'host');
  await escape();
  await host.wait("trace.room.paused && document.querySelector('.eq-ui').dataset.screen === 'pause'", 'solo pause');
  const stopped = await host.run('trace.tick');
  await delay(500);
  check('solo Esc freezes simulation with paused badge', stopped === await host.run('trace.tick') && lan.activity().friends === 0 &&
    await host.run("document.querySelector('[data-testid=\"pause-badge\"]').innerText.includes('已暂停')"), { tick: stopped });
  await host.click('resume');
  await host.wait(`!trace.room.paused && trace.tick > ${stopped}`, 'simulation resumed');
  check('solo resume advances simulation', await host.run('trace.tick') > stopped);

  const guests = [];
  async function guestPage(partition) {
    // The first guest must be able to play even when WebGL is unavailable.
    const guest = new BrowserWindow({ ...options, webPreferences: { ...options.webPreferences,
      ...(partition ? { partition } : { webgl: false }) } });
    if (partition) guest.webContents.session.setPermissionRequestHandler((_wc, _name, reply) => reply(false));
    guest.webContents.on('paint', event => event.texture?.release());
    guests.push(guest);
    guest.webContents.setFrameRate(60);
    guest.webContents.on('console-message', (event, ...rest) => {
      const d = parseConsoleMessage(event, ...rest);
      if (d.level === 'error' || d.level === 3) report.pageErrors.push('[friend] ' + d.message);
    });
    await guest.loadURL('about:blank');
    if (guests.length === 1) check('first guest has no WebGL 2', await guest.webContents.executeJavaScript(
      "!document.createElement('canvas').getContext('webgl2')"));
    const page = await roomPage(guest, invite + '&lanprobe');
    await page.wait("Boolean(document.querySelector('[data-testid=\"guest-join-card\"]')?.getClientRects().length)", 'guest join card');
    check('friend sees zero-WebGL Jackbox join card with no IPC or 2-room flash', await page.run(`!window.emberDesktop &&
      !document.querySelector('.eq-lan') && !document.body.innerText.includes('桌面房间') &&
      document.querySelectorAll('[data-guest-dye]').length === 4 && trace.webgl === 0`));
    return page;
  }

  try {
    const friend = await guestPage();
    writeFileSync(join(out, 'guest-join.png'), (await friend.capture()).toPNG());
    const password = "document.querySelector('[data-testid=lan-password]')";
    const fillGuest = (name, dye, pwd) => friend.run(`(() => {
      const n = document.querySelector('[data-testid="lan-name"]');
      n.value = ${JSON.stringify(name)}; n.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-guest-dye="${dye}"]')?.click();
      const p = ${password};
      if (p) { p.value = ${JSON.stringify(pwd)}; p.dispatchEvent(new Event('input', { bubbles: true })); }
    })()`);
    await fillGuest('Guest', 3, 'wrong');
    await friend.click('lan-join');
    await friend.wait("document.querySelector('.eq-lan-error').innerText.includes('密码错误')", 'bad password rejected');
    check('wrong password cannot occupy a seat', !lan.activity().friends && await friend.run('!trace.room'));
    for (let i = 0; i < 2; i++) {
      await friend.run(`(() => { const p = ${password}; p.value = 'wrong'; p.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await friend.click('lan-join');
      await friend.wait("document.querySelector('.eq-lan-error').innerText.includes('密码错误')", 'repeated failure');
    }
    check('backoff shows remaining wait and blocks submit', await friend.run(
      "document.querySelector('.eq-lan-error').innerText.includes('1 秒') && document.querySelector('[data-testid=lan-join]').disabled"));
    await friend.wait("!document.querySelector('[data-testid=lan-join]').disabled", 'backoff expired');
    await friend.run(`(() => { const p = ${password}; p.value = 'smoke-only'; p.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await friend.click('lan-join');
    check('mid-match friend layout accepted', await friend.playing('harbor', 2) === first);
    check('first admission issues profile and applies appearance', await friend.run(
      "trace.issued && trace.room.players.some(p => p.name === 'Guest' && p.appearance === 3)"));
    await host.wait("trace.room.players.length === 2", 'friend online');

    const streamEntry = `document.querySelector('video.game-canvas')?.readyState >= 2 &&
      !document.querySelector('[data-testid="ready-enter"]').closest('[inert]') &&
      document.querySelector('[data-testid="ready-enter"]').getClientRects().length > 0`;
    await friend.wait(streamEntry, 'visible video ready gate after first frame');
    await friend.run('window.__emberLanProbe.enter()');
    await host.wait('trace.guestActive', 'authoritative friend activation');
    await exerciseAudio(friend, 'streaming guest');
    const decoded = `document.querySelector('video.game-canvas')?.getVideoPlaybackQuality().totalVideoFrames`;
    await friend.wait(`(${decoded} > 12) || trace.webgl`, 'host video');
    const received = await friend.run(`({width:document.querySelector('video.game-canvas')?.videoWidth,
      frames:${decoded},webgl:trace.webgl})`);
    check('friend decodes live host video without WebGL', received.frames > 12 && received.width > 0 &&
      received.webgl === 0 && await friend.run('trace.boot') === friend.boot, received);
    writeFileSync(join(out, 'guest-arcade.png'), (await friend.capture()).toPNG());

    // Multiplayer Esc menu keeps simulation running and shows live badge.
    await escape();
    await host.wait("document.querySelector('.eq-ui').dataset.screen === 'pause'", 'personal menu');
    writeFileSync(join(out, 'pause-lan.png'), (await host.capture()).toPNG());
    const before = await host.run('trace.tick');
    await delay(500);
    const after = await host.run('trace.tick');
    check('multiplayer Esc keeps simulation running with live badge', after > before &&
      await host.run("!trace.room.paused && document.querySelector('[data-testid=\"pause-badge\"]').innerText.includes('联机进行中')"),
      { before, after });

    // Inline mid-match map change from Esc menu.
    await host.click('pause-map-toggle');
    await host.run("document.querySelector('[data-pause-map=\"ridge\"]').click()");
    await delay(250);
    check('map change waits for confirmation', await host.run('trace.room.map === "harbor" && trace.room.phase === "playing"'));
    await host.click('room-confirm');
    const [next, followed] = await Promise.all([host.playing('ridge', 2), friend.playing('ridge', 2)]);
    check('both layouts accepted for new match', next !== first && next === followed);
    await friend.wait(`${decoded} > 6 && document.querySelector('video.game-canvas').readyState >= 2`, 'video after map change');

    // Mid-match host returnToLobby keeps friend connected in GuestWaiting!
    await host.run('window.__emberLanProbe.enter()');
    await host.wait("document.querySelector('.eq-ui').dataset.screen === 'playing'", 'host active on ridge');
    await escape();
    await host.wait("document.querySelector('.eq-ui').dataset.screen === 'pause'", 'pause for returnToLobby');
    await host.click('pause-return-room');
    await host.wait("trace.room?.phase === 'menu' && document.querySelector('.eq-ui').dataset.screen === 'start'", 'host returned to LAN room');
    await friend.wait("trace.room?.phase === 'menu' && Boolean(document.querySelector('[data-testid=\"guest-waiting-card\"]')?.getClientRects().length)", 'friend entered GuestWaiting');
    writeFileSync(join(out, 'guest-waiting.png'), (await friend.capture()).toPNG());
    check('mid-match returnToLobby keeps friend in active GuestWaiting', lan.activity().friends === 1 && await friend.run('trace.webgl === 0'));

    // Host clears password and disconnects friend via Layer-2 room settings.
    await host.click('lan-cfg-toggle');
    await host.click('room-clear-password');
    await host.wait("trace.room.passwordRequired === false", 'password cleared');
    await host.click('room-disconnect');
    await friend.wait("document.querySelector('[data-testid=\"guest-join-card\"]')?.dataset.connection === 'closed'", 'friend disconnected');
    check('disconnect all friends returns friend cleanly', lan.activity().friends === 0 && friend.boot === await friend.run('trace.boot'));

    // Atomic closeToSolo from LAN (0 friends) shuts down port 4174 and returns to Solo with undo banner.
    await host.click('mode-solo');
    await host.wait("!document.querySelector('[data-testid=\"lan-panel\"]')?.getClientRects().length && Boolean(document.querySelector('[data-testid=\"lobby-primary\"]')?.getClientRects().length)", 'atomic closeToSolo');
    check('closeToSolo stops hosting and restores Solo cleanly', !lan.status().hosting && !lan.status().listenerActive &&
      await host.run("Boolean(document.querySelector('[data-testid=\"undo-banner\"]')) && !document.querySelector('.eq-lan')"));

    for (const p of [host, friend]) check('room page never attempted lock', await p.run('trace.locks === 0'));
  } finally {
    for (const guest of guests) guest.destroy();
  }
}

export async function runSmoke({ args, log, lan, updater, windowOptions, pointerLockRequests, registerMain }) {
  const out = args.out ?? join(app.getPath('userData'), 'smoke');
  mkdirSync(out, { recursive: true });
  const report = { version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
    packaged: app.isPackaged, userData: app.getPath('userData'), log: log.file, startedAt: new Date().toISOString(),
    checks: [], pageErrors: [] };
  const check = (name, ok, detail = {}) => {
    report.checks.push({ name, ok: Boolean(ok), ...detail });
    log.info(`[smoke] ${ok ? 'PASS' : 'FAIL'} ${name} ${JSON.stringify(detail)}`);
  };
  // Offscreen rendering: the page draws into memory and no on-screen window ever exists.
  // (A plain hidden window answered DOM queries correctly but captured stale frames.)
  const options = windowOptions({ width: 1280, height: 720, show: false, focusable: false, skipTaskbar: true });
  // Normal gameplay does not read back four entire windows on every paint.
  // Release the shared GPU surface immediately. Only capturePage takes a copy.
  options.webPreferences = { ...options.webPreferences, offscreen: {useSharedTexture:true} };
  const win = new BrowserWindow(options);
  win.webContents.on('paint',event=>event.texture?.release());
  registerMain(win);
  win.webContents.setFrameRate(30);
  win.webContents.on('console-message', (event, ...rest) => {
    const detail = parseConsoleMessage(event, ...rest);
    if (detail.level === 'error' || detail.level === 3) report.pageErrors.push(detail.message);
  });

  try {
    if (args.smokeUpdate) {
      // Update path: check the feed, wait for the download, then install silently without relaunching.
      await updater.check();
      if (updater.status().state === 'available') updater.download(); // Also test an opted-out profile.
      const deadline = Date.now() + 180_000;
      // Stop waiting as soon as the feed answers: an error, or "already the latest version".
      while (!updater.ready() && Date.now() < deadline && !['error', 'current'].includes(updater.status().state)) await delay(500);
      const status = updater.status();
      check('update downloaded', updater.ready(), status);
      report.finishedAt = new Date().toISOString();
      writeFileSync(join(out, 'smoke.json'), JSON.stringify(report, null, 2));
      if (!updater.ready()) return 1;
      updater.install({ relaunch: false });
      return 0;
    }

    // The packaged app includes src/ but not scripts/. Exercise each lazy scene
    // chunk from the web bundle, even if an earlier map failed to initialize.
    for (const map of DISTRICT_IDS) {
      const started = Date.now();
      const name = `${map} renders the menu scene`;
      try {
        await win.loadURL(`${APP_ORIGIN}/?map=${map}`);
        const ready = await waitFor(win.webContents, `document.documentElement.dataset.emberReady === '1' ||
          (document.querySelector('.eq-ui')?.dataset.screen === 'error' && 'error')`, 90_000, `${map} ready`);
        if (ready === 'error') throw new Error(`${map} scene initialization failed`);
      } catch (err) {
        check(name, false, { error: err.message, ms: Date.now() - started });
        continue;
      }
      await delay(1500);
      const image = await win.webContents.capturePage();
      writeFileSync(join(out, `menu-${map}.png`), image.toPNG());
      const stats = imageStats(image);
      const selected = await win.webContents.executeJavaScript(`document.querySelector('.eq-ui')?.dataset.district`);
      check(name, selected === map && stats.spread > 12 && stats.width > 0,
        { selected, ...stats, ms: Date.now() - started });
    }
    const gpu = await win.webContents.executeJavaScript(`(() => { const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info'); return gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : null; })()`);
    report.gpu = gpu;
    // The smoke profile never contacts a feed. Check the real lobby entry and disabled controls.
    const notes = await win.webContents.executeJavaScript(`(() => {
      const button = document.querySelector('[data-testid="open-release-notes"]');
      const dialog = document.querySelector('#eq-lobby-updates');
      if (!button || !dialog) return { missing: true };
      button.click();
      const result = { visible: button.getClientRects().length > 0 && dialog.open && dialog.offsetWidth > 0,
        version: dialog.querySelector('[data-update="version"]').textContent,
        items: dialog.querySelectorAll('li').length,
        disabled: dialog.querySelector('[data-update="check"]').disabled };
      dialog.querySelector('[data-update="close"]').click();
      return { ...result, closed: !dialog.open };
    })()`);
    check('lobby release notes open and close without checking the network',
      notes.visible && notes.items > 0 && notes.disabled && notes.closed, notes);
    check('hardware WebGL 2', gpu && !/SwiftShader|llvmpipe|Basic Render|WARP/i.test(gpu), { gpu });
    // 3D Armory popup: open via the real in-game anchor link (same path as exiting a match -> 3D showcase),
    // verify the child window opens, renders non-blank 3D pixels, reuses a single instance, and closes cleanly on "返回游戏".
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('.eq-desktop-dialog')?.close?.();
      const link = document.querySelector('a[href*="armory.html"]');
      if (!link) throw new Error('armory link missing');
      link.click();
    })()`);
    let armoryWin = null;
    for (let i = 0; i < 40; i++) {
      armoryWin = BrowserWindow.getAllWindows().find(w => w !== win && !w.isDestroyed());
      if (armoryWin) break;
      await delay(150);
    }
    if (!armoryWin) {
      check('3D armory popup opens and renders', false, { reason: 'child window did not open' });
    } else {
      armoryWin.webContents.on('console-message', (event, ...rest) => {
        const detail = parseConsoleMessage(event, ...rest);
        if (detail.level === 'error' || detail.level === 3) report.pageErrors.push(`[armory] ${detail.message}`);
      });
      // A hidden window.open child can start with a zero-size viewport.
      await waitFor(armoryWin.webContents, `document.documentElement.dataset.armoryReady === '1'`, 45_000, 'armory ready');
      armoryWin.webContents.enableDeviceEmulation({ screenPosition: 'desktop',
        screenSize: { width: 1280, height: 720 }, viewSize: { width: 1280, height: 720 },
        viewPosition: { x: 0, y: 0 }, deviceScaleFactor: 1, scale: 1 });
      await waitFor(armoryWin.webContents, `document.getElementById('armory-canvas').width >= 1280`, 5000, 'armory viewport');
      await delay(800);
      // An offscreen window.open child has no compositor surface to capture.
      // Read the actual WebGL canvas during its render frame, before presentation.
      const frame = await armoryWin.webContents.executeJavaScript(`new Promise(resolve =>
        requestAnimationFrame(() => resolve(document.getElementById('armory-canvas').toDataURL())))`);
      const armoryImg = nativeImage.createFromDataURL(frame);
      writeFileSync(join(out, 'armory.png'), armoryImg.toPNG());
      const armoryStats = imageStats(armoryImg);
      // Clicking the armory link a second time must reuse the single instance rather than spawning duplicates.
      await win.webContents.executeJavaScript(`document.querySelector('a[href*="armory.html"]')?.click()`);
      await delay(250);
      const winCountAfterSecondClick = BrowserWindow.getAllWindows().length;
      check('3D armory popup opens, renders, and stays single-instance',
        armoryStats.spread > 10 && armoryStats.width > 0 && winCountAfterSecondClick === 2,
        { ...armoryStats, windows: winCountAfterSecondClick });
      await armoryWin.webContents.executeJavaScript(`document.querySelector('.armory-back-link')?.click()`);
      let closedCleanly = false;
      for (let i = 0; i < 30; i++) {
        if (armoryWin.isDestroyed() || BrowserWindow.getAllWindows().length === 1) { closedCleanly = true; break; }
        await delay(100);
      }
      if (!armoryWin.isDestroyed()) armoryWin.destroy();
      check('3D armory back link closes popup cleanly', closedCleanly, { remainingWindows: BrowserWindow.getAllWindows().length });
    }

    // With a fixed --smoke-user-data profile, a run after an update reads the previous run's version:
    // that is the evidence that localStorage settings survive updates.
    const stored = await win.webContents.executeJavaScript(`(() => { const previous = localStorage.getItem('ember-quay.smoke-version');
      localStorage.setItem('ember-quay.smoke-version', ${JSON.stringify(app.getVersion())}); return { origin: location.origin, previous }; })()`);
    report.previousRunVersion = stored.previous;
    check('pages load from the stable app origin', stored.origin === APP_ORIGIN, stored);

    // Loopback is always "trustworthy", so also prove a private-IPv4 ws:// is not blocked as mixed
    // content. A blocked socket throws SecurityError synchronously; nothing listens at this address.
    const mixed = await win.webContents.executeJavaScript(`(() => { try { const s = new WebSocket('ws://10.255.255.1:9/ws'); s.close(); return 'allowed'; }
      catch (e) { return e.name; } })()`);
    check('private-network ws:// allowed from app://', mixed === 'allowed', { result: mixed });

    // Desktop ?server=... opens the unified single-shell Join Friend tab prefilled inside app://.
    const room = await lan.start('127.0.0.1', 0);
    const preferred = DISTRICT_IDS.at(-1);
    await win.loadURL(`${APP_ORIGIN}/?map=${preferred}&server=${encodeURIComponent(room.url)}`);
    const inviteField = await waitFor(win.webContents,
      `document.documentElement.dataset.emberReady === '1' ? document.querySelector('[data-testid="dg-invite"]')?.value || null : null`,
      30_000, 'Desktop Join Friend prefill').catch(err => { check('Desktop Join Friend prefill', false, { error: err.message }); return null; });
    if (inviteField) {
      writeFileSync(join(out, 'lan-lobby.png'), (await win.webContents.capturePage()).toPNG());
      check('Desktop Join Friend tab opens in app:// with prefilled server and map',
        inviteField === room.url &&
        await win.webContents.executeJavaScript(`document.querySelector('.eq-ui').dataset.district === ${JSON.stringify(preferred)}`),
        { inviteField, preferred });
    }
    const healthRes = await fetch(`${room.url}/healthz`).catch(err => ({ error: err.message }));
    const health = healthRes.json ? await healthRes.json().catch(() => null) : healthRes;
    const healthMode = healthRes.headers?.get('x-ember-room-mode') ?? null;
    check('hosted room answers /healthz with mode header', health?.ok === true && Boolean(healthMode), { health, healthMode });
    await lan.stop();
    let roomTimeoutId = null;
    const roomRun = exerciseRoom(win, options, out, lan, report, check);
    try {
      await Promise.race([
        roomRun,
        new Promise((_resolve, reject) => {
          roomTimeoutId = setTimeout(() => reject(Error('room smoke timed out')), 140_000);
        }),
      ]);
    } finally {
      clearTimeout(roomTimeoutId);
      roomRun.catch(() => {});
    }

    check('second launch defers to the running instance', (await secondInstanceExitCode(app.getPath('userData'))) === 3);
    check('audio output muted', app.commandLine.hasSwitch('mute-audio') && win.webContents.isAudioMuted());
    check('no pointer-lock request', pointerLockRequests.count === 0, { requests: pointerLockRequests.count });
    check('no page errors', report.pageErrors.length === 0, { errors: report.pageErrors.slice(0, 5) });
  } catch (err) {
    check('smoke run completed', false, { error: err.message });
  } finally {
    for (const page of BrowserWindow.getAllWindows()) page.destroy();
  }
  report.finishedAt = new Date().toISOString();
  report.ok = report.checks.every(c => c.ok);
  writeFileSync(join(out, 'smoke.json'), JSON.stringify(report, null, 2));
  return report.ok ? 0 : 1;
}
