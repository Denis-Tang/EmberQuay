// Hidden self-test for the packaged app (or `electron . --smoke` in a checkout).
// Never shows or focuses a window, uses a throwaway profile, refuses pointer lock,
// and exits with 0 only if every check passed. Output: DIR/smoke.json + screenshots.
import { app, BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_ORIGIN } from './paths.mjs';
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

export async function runSmoke({ args, log, lan, updater, windowOptions, pointerLockRequests }) {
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
  options.webPreferences = { ...options.webPreferences, offscreen: true };
  const win = new BrowserWindow(options);
  win.webContents.setFrameRate(30);
  win.webContents.on('console-message', (_e, ...rest) => {
    const detail = typeof rest[0] === 'object' ? rest[0] : { level: rest[0], message: rest[1] };
    if (detail.level === 'error' || detail.level === 3) report.pageErrors.push(detail.message);
  });

  try {
    if (args.smokeUpdate) {
      // Update path: check the feed, wait for the download, then install silently without relaunching.
      await updater.check();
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
    check('hardware WebGL 2', gpu && !/SwiftShader|llvmpipe|Basic Render|WARP/i.test(gpu), { gpu });
    // The desktop LAN dialog replaces the browser's /?lan=1 link on the start screen.
    await win.loadURL(`${APP_ORIGIN}/?map=cyber`);
    await waitFor(win.webContents, `document.documentElement.dataset.emberReady === '1' && Boolean(document.querySelector('[data-testid="lan-entry"]'))`, 90_000, 'menu for LAN dialog');
    await win.webContents.executeJavaScript(`document.querySelector('[data-testid="lan-entry"]').click()`);
    const dialogOpen = await waitFor(win.webContents, `document.querySelector('.eq-desktop-dialog')?.open ? document.querySelectorAll('.eq-desktop-nics label, .eq-desktop-nics p').length : 0`,
      10_000, 'LAN dialog').catch(() => 0);
    await delay(300);
    writeFileSync(join(out, 'lan-dialog.png'), (await win.webContents.capturePage()).toPNG());
    const dialogBox = await win.webContents.executeJavaScript(`(() => { const d = document.querySelector('.eq-desktop-dialog');
      const r = d.getBoundingClientRect(), cs = getComputedStyle(d), hit = document.elementFromPoint(r.x + r.width / 2, r.y + 40);
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), display: cs.display,
        visibility: cs.visibility, opacity: cs.opacity, hitInside: Boolean(hit && d.contains(hit)), hit: hit && (hit.tagName + '.' + hit.className),
        modal: d.matches(':modal'), pointerEvents: cs.pointerEvents, position: cs.position, zIndex: cs.zIndex,
        parent: (() => { const p = getComputedStyle(d.parentElement); return { pe: p.pointerEvents, transform: p.transform, filter: p.filter, contain: p.contain, opacity: p.opacity, visibility: p.visibility }; })() }; })()`);
    check('desktop LAN dialog opens from the start screen', dialogOpen > 0 && dialogBox.hitInside && dialogBox.w > 200, { rows: dialogOpen, ...dialogBox });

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
      armoryWin.webContents.on('console-message', (_e, ...rest) => {
        const detail = typeof rest[0] === 'object' ? rest[0] : { level: rest[0], message: rest[1] };
        if (detail.level === 'error' || detail.level === 3) report.pageErrors.push(`[armory] ${detail.message}`);
      });
      await waitFor(armoryWin.webContents, `document.documentElement.dataset.armoryReady === '1'`, 45_000, 'armory ready');
      await delay(800);
      const armoryImg = await armoryWin.webContents.capturePage();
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

    // One guest connection checks app:// transport and selection across all lobby buttons.
    const room = await lan.start('127.0.0.1', 0);
    const preferred = DISTRICT_IDS.at(-1);
    await win.loadURL(`${APP_ORIGIN}/?lan=1&map=${preferred}&server=${encodeURIComponent(room.url)}`);
    const lobby = await waitFor(win.webContents,
      `(() => { const p = document.querySelector('[data-testid="lan-rooms"]')?.closest('section');
        return p && p.dataset.connection === 'open' && p.dataset.rooms === 'ready' ? document.querySelector('[data-testid="lan-invite"]').value : null; })()`,
      30_000, 'LAN lobby connected').catch(err => { check('LAN lobby connects', false, { error: err.message }); return null; });
    if (lobby) {
      writeFileSync(join(out, 'lan-lobby.png'), (await win.webContents.capturePage()).toPNG());
      check('LAN lobby connects from app:// to the hosted room', lobby === `${room.url}/?lan=1`, { invite: lobby });
      const maps = await win.webContents.executeJavaScript(`[...document.querySelectorAll('.eq-lan-maps button')].map(b =>
        ({ id: b.dataset.testid, name: b.textContent.trim(), selected: b.getAttribute('aria-pressed') === 'true', disabled: b.disabled }))`);
      check('LAN lobby offers all maps and preserves the menu choice', maps.length === DISTRICT_IDS.length &&
        DISTRICT_IDS.every((id, i) => maps[i].id === `lan-map-${id}` && maps[i].name === districtInfo(id).name &&
          !maps[i].disabled && maps[i].selected === (id === preferred)), { maps });
    }
    const health = await fetch(`${room.url}/healthz`).then(r => r.json()).catch(err => ({ error: err.message }));
    check('hosted room answers /healthz', health?.ok === true, health);
    await lan.stop();

    check('second launch defers to the running instance', (await secondInstanceExitCode(app.getPath('userData'))) === 3);
    check('no pointer-lock request', pointerLockRequests.count === 0, { requests: pointerLockRequests.count });
    check('no page errors', report.pageErrors.length === 0, { errors: report.pageErrors.slice(0, 5) });
  } catch (err) {
    check('smoke run completed', false, { error: err.message });
  } finally {
    win.destroy();
  }
  report.finishedAt = new Date().toISOString();
  report.ok = report.checks.every(c => c.ok);
  writeFileSync(join(out, 'smoke.json'), JSON.stringify(report, null, 2));
  return report.ok ? 0 : 1;
}
