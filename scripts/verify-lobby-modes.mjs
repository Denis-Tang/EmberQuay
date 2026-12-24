// Real lobby path for every solo mode: click the card, take the (virtual) mouse lock, ride the
// entry ramp, load whatever map the mode asks for, then prove the mouse still turns the view.
// `?mode=` launches skip the click, the lock and the ramp, so they cannot stand in for this.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { launchSilent } from './silent-browser.mjs';

const { values } = parseArgs({ options: {
  out: { type: 'string' }, quality: { type: 'string', default: 'fast' }, only: { type: 'string' },
} });
if (values.out) mkdirSync(values.out, { recursive: true });
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find(p => p && existsSync(p));
if (!executablePath) throw new Error('Set BROWSER_PATH to a Chromium executable');

const server = await createServer({ configFile: false, cacheDir: '.cache/vite-lobby-modes', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const url = new URL(server.resolvedUrls.local[0]).origin;
  browser = await launchSilent({ executablePath, virtualPointerLock: true,
    args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });

  async function open(map, storage = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await context.addInitScript(([quality, storage]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('ember-quay.settings', JSON.stringify({ quality }));
      for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
    }, [values.quality, storage]);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${url}/?verify&map=${map}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.dataset.emberReady === '1' && window.__ember?.snapshot().ready, null, { timeout: 90000 });
    return { page, errors, close: () => context.close() };
  }
  const state = page => page.evaluate(() => {
    const { mode, ready, district, yaw, scannedMaterials, quality, actors, cameraAngles, hp } = window.__ember.snapshot();
    return { mode, ready, district, yaw, cameraYaw: cameraAngles?.[1], scannedMaterials, quality, hp,
      alive: actors?.filter(a => a.alive).length, screen: document.querySelector('.eq-ui').dataset.screen,
      locked: document.pointerLockElement === document.querySelector('canvas.game-canvas') };
  });
  async function turn(page) {
    const before = await state(page);
    await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 400, movementY: 0 })));
    await page.waitForTimeout(250);
    const after = await state(page);
    return { before, after, turned: Math.abs(after.cameraYaw - before.cameraYaw) > .1 && Math.abs(after.yaw - before.yaw) > .1 };
  }
  const shot = (page, name) => values.out && page.screenshot({ path: `${values.out}/${name}.png` });
  async function settled(page, district) {
    await page.waitForFunction(d => {
      const s = window.__ember.snapshot();
      return s.ready && s.map && (!d || s.district === d) && !document.querySelector('.eq-ui').dataset.loading;
    }, district, { timeout: 60000 });
    await page.waitForTimeout(700);
  }

  const cases = [
    // A first run always opens on harbor, so these cover both "same map" and "map switch".
    { name: 'expedition-same-map', mode: 'expedition', map: 'harbor', expect: 'harbor' },
    { name: 'expedition-other-map', mode: 'expedition', map: 'arcade', expect: 'harbor' },
    { name: 'infection', mode: 'infection', map: 'arcade', expect: 'arcade', setup: true },
    { name: 'arsenal', mode: 'arsenal', map: 'arcade', expect: 'arcade', setup: true },
    { name: 'deathmatch', mode: 'deathmatch', map: 'arcade', expect: 'arcade', setup: true },
  ].filter(c => !values.only || values.only.split(',').includes(c.name));

  // 局中状态：视角、鼠标、画面三者都得在位才算能玩。
  async function playable(page, label) {
    const { before, after, turned } = await turn(page);
    const mode = await page.evaluate(() => window.__ember.modeState());
    console.log(' ', label, after.district, JSON.stringify({ ...mode, turned, alive: before.alive, scanned: after.scannedMaterials }));
    assert.deepEqual([after.mode, after.screen, after.locked, turned], ['playing', 'playing', true, true], label);
    if (values.quality === 'ultra') assert.equal(after.scannedMaterials, true, `${label}: ultra surfaces`);
    return mode;
  }
  // 刚进新站就原地转一整圈：没预热好的画面会在这里卡一下。
  const sweep = page => page.evaluate(async () => {
    const gaps = [];
    let last = await new Promise(requestAnimationFrame);
    const end = last + 1500;
    while (last < end) {
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: 9 }));
      const now = await new Promise(requestAnimationFrame);
      gaps.push(now - last);
      last = now;
    }
    gaps.sort((a, b) => a - b);
    return { frames: gaps.length, medianMs: +gaps[gaps.length >> 1].toFixed(1), worstMs: +gaps.at(-1).toFixed(1) };
  });
  // Aim with mouse movement and fire with the mouse button, like a player would.
  async function shootOne(page) {
    return page.evaluate(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const alive = () => window.__ember.snapshot().actors.filter(a => a.alive);
      const start = alive().length;
      const button = type => document.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true, cancelable: true }));
      for (let angle = 0; angle < 24; angle++) {
        const foe = alive()[0];
        if (!foe) return true;
        const at = angle * 2.4, r = 3 + angle % 4;
        const x = foe.x + Math.sin(at) * r, z = foe.z + Math.cos(at) * r;
        if (!window.__ember.place(x, z, Math.atan2(x - foe.x, z - foe.z), -.05)) continue;
        await wait(40);
        button('mousedown');
        for (let i = 0; i < 12 && alive().length === start; i++) {
          const target = window.__ember.snapshot().actors.find(a => a.id === foe.id), me = window.__ember.snapshot();
          let turn = Math.atan2(me.x - target.x, me.z - target.z) - me.yaw;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          document.dispatchEvent(new MouseEvent('mousemove', { movementX: -turn / window.turnPerCount }));
          await wait(50);
        }
        button('mouseup');
        if (alive().length < start) return true;
      }
      return false;
    });
  }
  async function fullRun() {
    const { page, errors, close } = await open('arcade');
    try {
      await page.click('[data-eq-mode="expedition"]');
      const seen = [];
      for (let station = 1; station <= 6; station++) {
        await page.waitForFunction(n => { const s = window.__ember.modeState?.(); return s?.station === n && !s.loading && window.__ember.snapshot().ready; }, station, { timeout: 45000 });
        await page.waitForTimeout(400);
        const mode = await playable(page, `station ${station}`);
        assert.equal(mode.shieldMax >= 50, true, 'shield must survive the map change');
        const { district } = await state(page);
        assert.ok(!seen.includes(district), `repeated map ${district}`);
        seen.push(district);
        console.log('   ', JSON.stringify(await sweep(page)));
        await shot(page, `run-${station}-${district}`);
        if (station === 1) {
          const { before, after } = await turn(page);
          await page.evaluate(v => { window.turnPerCount = v; }, Math.abs(after.yaw - before.yaw) / 400);
          assert.equal(await shootOne(page), true, 'mouse aim and fire must down an enemy');
        }
        const deadline = Date.now() + 40000;
        while (Date.now() < deadline) {
          const s = await page.evaluate(() => { const s = window.__ember.modeState(); if (!s.offer && !s.finished) window.__ember.downFoe(); return s; });
          if (s.finished) break;
          if (s.offer) {
            await page.waitForFunction(() => !document.pointerLockElement);
            if (s.offer === 'perk') await shot(page, `run-${station}-offer`);
            // 点卡片和按数字键各走一半。
            if (station % 2) await page.click('.eq-mh-card'); else await page.keyboard.press('Digit1');
            const next = await page.evaluate(() => window.__ember.modeState());
            if (next.loading || next.station > station) break;
            continue;
          }
          await page.waitForTimeout(60);
        }
      }
      await page.waitForFunction(() => document.querySelector('.eq-ui').dataset.screen === 'results', null, { timeout: 5000 });
      await shot(page, 'run-results');
      assert.equal(new Set(seen).size, 6);
      assert.deepEqual(errors, []);
      console.log('PASS run', seen.join(' → '));
    } catch (error) {
      failures.push('run');
      console.error('FAIL run', error.message.split('\n').slice(0, 6).join(' | '), errors, JSON.stringify(await state(page).catch(() => null)));
      await shot(page, 'run-fail');
    } finally { await close(); }
  }

  // 暂停、退回大厅、续局，以及载入地图时松开鼠标。
  async function interruptions() {
    const { page, errors, close } = await open('arcade');
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('ember-quay.run'))?.state);
    const until = fn => page.waitForFunction(fn, null, { timeout: 45000 });
    const clear = async () => {
      for (let i = 0; i < 400; i++) {
        if (await page.evaluate(() => { const s = window.__ember.modeState(); if (!s.offer) window.__ember.downFoe(); return Boolean(s.offer); })) return;
        await page.waitForTimeout(50);
      }
      throw Error('station did not clear');
    };
    const menu = async () => {
      await page.evaluate(() => document.exitPointerLock());
      await until(() => document.querySelector('.eq-ui').dataset.screen === 'pause');
      await page.click('[data-eq-panel="pause"] [data-eq-action="menu"]');
      await until(() => document.querySelector('.eq-ui').dataset.screen === 'start' && window.__ember.snapshot().ready);
    };
    try {
      // 刚点进去就松开鼠标，随即继续。
      await page.click('[data-eq-mode="expedition"]');
      await until(() => document.querySelector('.eq-ui').dataset.screen === 'loading');
      await until(() => window.__ember.snapshot().mode === 'playing');
      await page.evaluate(() => document.exitPointerLock());
      await until(() => document.querySelector('.eq-ui').dataset.screen === 'pause');
      await page.click('[data-testid="resume"]');
      await until(() => window.__ember.snapshot().ready && window.__ember.snapshot().mode === 'playing');
      await page.waitForTimeout(300);
      await playable(page, 'pause during load');
      await shot(page, 'interrupt-resumed');
      // 停在选强化处，暂停不了就退不出去：先选到第二站再退回大厅。
      await clear();
      for (;;) {
        await page.click('.eq-mh-card');
        if (await page.evaluate(() => window.__ember.modeState().loading)) break;
      }
      // 载入第二站时退回大厅，存档必须还停在第二站。
      await menu();
      const kept = await saved();
      assert.equal(kept.station, 2, 'returning to the lobby must keep the saved station');
      await page.waitForTimeout(1500);
      assert.deepEqual(await saved(), kept, 'the lobby must not start another run');
      await shot(page, 'interrupt-lobby');
      await page.click('[data-eq-mode="expedition"]');
      await until(() => { const s = window.__ember.modeState(); return s?.station === 2 && !s.loading && window.__ember.snapshot().ready && window.__ember.snapshot().mode === 'playing'; });
      await page.waitForTimeout(400);
      const mode = await playable(page, 'resumed run');
      assert.equal(mode.shieldMax >= 50, true, 'a resumed run keeps its shield');
      // 停在选强化处关掉游戏，再从大厅续局：选项要还在，选完要能动。
      await clear();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await until(() => window.__ember?.snapshot?.().ready);
      await page.click('[data-eq-mode="expedition"]');
      await until(() => window.__ember.modeState()?.offer && window.__ember.snapshot().mode === 'playing' && !document.pointerLockElement);
      await page.waitForTimeout(300);
      await shot(page, 'interrupt-offer');
      for (;;) {
        await page.click('.eq-mh-card');
        if (await page.evaluate(() => window.__ember.modeState().loading)) break;
      }
      await until(() => window.__ember.modeState().station === 3 && !window.__ember.modeState().loading && window.__ember.snapshot().ready);
      await page.waitForTimeout(400);
      await playable(page, 'resumed at an offer');
      assert.deepEqual(errors, []);
      console.log('PASS interruptions');
    } catch (error) {
      failures.push('interruptions');
      console.error('FAIL interruptions', error.message.split('\n').slice(0, 6).join(' | '), errors, JSON.stringify(await state(page).catch(() => null)));
      await shot(page, 'interrupt-fail');
    } finally { await close(); }
  }

  const failures = [];
  async function entries() {
    for (const c of cases) {
      const { page, errors, close } = await open(c.map);
      try {
        await page.click(`[data-eq-mode="${c.mode}"]`);
        if (c.setup) await page.click('[data-testid="mode-start"]');
        await page.waitForFunction(() => document.pointerLockElement, null, { timeout: 10000 });
        await settled(page, c.expect);
        const result = await turn(page);
        await shot(page, c.name);
        console.log(c.name, JSON.stringify(result));
        assert.equal(result.after.mode, 'playing', 'mode');
        assert.equal(result.after.locked, true, 'mouse lock');
        assert.equal(result.turned, true, 'mouse must turn the view');
        if (values.quality === 'ultra') assert.equal(result.after.scannedMaterials, true, 'ultra surfaces');
        assert.deepEqual(errors, []);
        console.log('PASS', c.name);
      } catch (error) {
        failures.push(c.name);
        console.error('FAIL', c.name, error.message.split('\n')[0], errors);
        await shot(page, `${c.name}-fail`);
      } finally { await close(); }
    }
  }
  const wanted = name => !values.only || values.only.split(',').includes(name);
  // Separate contexts and saves, so the two long walks can share the browser.
  await Promise.all([wanted('run') && fullRun(), entries().then(() => wanted('interruptions') && interruptions())]);
  if (failures.length) { console.error('failed:', failures.join(', ')); process.exitCode = 1; }
} finally {
  await browser?.close();
  await server.close();
}
