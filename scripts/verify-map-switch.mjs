import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { launchSilent } from './silent-browser.mjs';
import { createServer } from 'vite';
import { GATE_MAPS } from './gate-maps.mjs';
import { districtInfo } from '../src/districts.js';

// Both samples follow the same map, shaders, match and forced GC. Allow 2 MiB total
// for V8 tiering, DOM and probe bookkeeping across the entire second circuit.
// A three-circuit heap profile showed ~1.14 MB of additional code on circuit 2,
// with the same 4 scenes, 8 render targets and 775 meshes at each garden endpoint.
// GPU allocations have no tolerance.
const heapLimit = 2 * 1024 * 1024;
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!executablePath) throw new Error('Set BROWSER_PATH to a Chromium executable');

// Same host isolation as bench-gpu. Only the page's bench/verify APIs and DOM actions drive play.
const server = await createServer({ configFile: false, cacheDir: '.cache/vite-switch', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const url = new URL(server.resolvedUrls.local[0]).origin;
  browser = await launchSilent({ executablePath,
    args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--js-flags=--expose-gc'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    localStorage.setItem('ember-quay.settings', JSON.stringify({ quality: 'high', volume: .37, bindings: { forward: 'KeyT' } }));
    localStorage.setItem('ember-quay.viewmodel-styles', JSON.stringify({ hand: 'tactical' }));
    window.__pointerLockAttempts = 0;
    Element.prototype.requestPointerLock = function () {
      window.__pointerLockAttempts++;
      return Promise.reject(new Error('map switch: pointer lock forbidden'));
    };
    const boot = crypto.randomUUID(), add = EventTarget.prototype.addEventListener;
    const raf = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
    const pending = new Set();
    let inputs = 0;
    EventTarget.prototype.addEventListener = function (name, ...args) {
      if ((this === window || this === document || this instanceof HTMLCanvasElement) &&
          /^(key|mouse|pointer|wheel|blur|visibilitychange|contextmenu)/.test(name)) inputs++;
      return add.call(this, name, ...args);
    };
    window.requestAnimationFrame = callback => {
      const id = raf(now => { pending.delete(id); callback(now); });
      pending.add(id);
      return id;
    };
    window.cancelAnimationFrame = id => { pending.delete(id); cancel(id); };
    let canvas, shell;
    window.switchStats = () => {
      canvas ??= document.querySelector('.game-canvas');
      shell ??= document.querySelector('.eq-ui');
      return { boot, nav: performance.getEntriesByType('navigation').length,
        inputs, loops: pending.size, locks: window.__pointerLockAttempts,
        sameUI: shell.isConnected && canvas.isConnected && document.querySelectorAll('.game-canvas').length === 1 };
    };
  });
  const errors = [];
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === url) return route.continue();
    errors.push('external request');
    return route.abort();
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const stats = () => page.evaluate(() => window.switchStats());
  const screen = (map, mode) => page.waitForFunction(([map, mode]) =>
    document.documentElement.dataset.emberReady === '1' && window.__emberBench?.ready() &&
    window.__emberBench.district === map && window.__ember.snapshot().mode === mode &&
    document.querySelector('.eq-ui').dataset.screen === mode, [map, mode], { timeout: 45000 });
  async function click(selector) {
    const found = await page.evaluate(selector => {
      const button = document.querySelector(selector);
      if (!button || button.disabled || button.closest('[inert]') || !button.getClientRects().length) return false;
      button.click();
      return true;
    }, selector);
    assert.ok(found, 'missing or disabled: ' + selector);
  }
  await page.goto(url + '/?bench&verify&switchprobe&map=' + GATE_MAPS[0], { waitUntil: 'domcontentloaded' });
  await screen(GATE_MAPS[0], 'start');
  const baseline = await stats();
  console.log('boot', baseline);
  assert.equal(baseline.nav, 1);
  assert.ok(baseline.inputs > 0);
  assert.equal(baseline.loops, 1);
  assert.equal(baseline.locks, 0);
  assert.ok(baseline.sameUI);
  async function stable() {
    assert.deepEqual(errors, []);
    assert.deepEqual(await stats(), baseline, 'navigation, input registrations, rAF loops or pointer locks changed');
  }
  async function select(map, from) {
    if (from === 'start') {
      const setupOpen = await page.evaluate(() => Boolean(document.querySelector('[data-testid="mode-start"]')?.getClientRects().length));
      if (!setupOpen) await click('[data-eq-mode="deathmatch"]');
    }
    await click(`[data-eq-panel="${from}"] [data-map="${map}"]`);
    await screen(map, 'start');
    await stable();
    assert.equal(new URL(page.url()).searchParams.get('map'), map);
    const { name, radar } = districtInfo(map);
    assert.deepEqual(await page.evaluate(expectedMap => [
      document.querySelector(`[data-eq-panel="start"] [data-map="${expectedMap}"] .eq-mcard-name`)?.textContent,
      document.querySelector('.eq-radar-label span').textContent,
      Boolean(document.querySelector('[data-testid="lobby-friends"]')) && !document.querySelector('[data-testid="lan-entry"]')?.getAttribute('href'),
      window.__ember.snapshot().quality, document.querySelector('#eq-volume').value,
      document.querySelector('#eq-bind-key-forward').textContent,
      document.querySelector('[data-style-cat="hand"][aria-pressed="true"]').dataset.styleId,
    ], map), [name, radar, true, 'high', '0.37', 'T', 'tactical']);
    assert.equal(await page.evaluate(map => document.querySelector('.eq-ui').dataset.district === map &&
      document.querySelectorAll(`[data-map="${map}"][aria-pressed="true"]`).length === 2, map), true);
  }
  async function play(map, results = false) {
    await page.evaluate(() => window.__emberBench.start('play', .3));
    await screen(map, 'playing');
    await page.waitForTimeout(2500);
    await stable();
    await page.evaluate(results => {
      if (results) window.__ember.expire(0);
      else window.__emberBench.start('pause');
    }, results);
    await screen(map, results ? 'results' : 'pause');
    const sample = await page.evaluate(() => {
      const { frames } = window.__emberBench.collect();
      return { frames: frames.filter(f => f.phase === 'play').length, newPrograms: frames.reduce((sum, f) => sum + f.newPrograms, 0) };
    });
    console.log(map, sample);
    assert.ok(sample.frames > 1);
    assert.equal(sample.newPrograms, 0);
    if (!results) {
      await click('[data-eq-panel="pause"] [data-eq-action="menu"]');
      await screen(map, 'start');
      assert.deepEqual(await page.evaluate(() => {
        const { kills, deaths, time, actors } = window.__ember.snapshot();
        return [kills, deaths, time, actors.length];
      }), [0, 0, 300, 6]);
    }
    await stable();
  }
  const first = new Map(), heaps = [];
  for (let round = 1; round <= 2; round++) {
    for (const map of GATE_MAPS) {
      if (round > 1 || map !== GATE_MAPS[0]) await select(map, 'start');
      await play(map);
      const memory = await page.evaluate(() => window.__emberSwitch.memory());
      console.log(round, map, memory);
      assert.ok(memory.geometries > 0 && memory.textures > 0);
      if (round === 1) first.set(map, memory);
      else assert.deepEqual(memory, first.get(map), map);
    }
    await page.evaluate(() => window.gc());
    await cdp.send('HeapProfiler.collectGarbage');
    heaps.push((await cdp.send('Runtime.getHeapUsage')).usedSize);
    console.log('post-GC bytes', round, heaps.at(-1));
  }
  assert.ok(heaps[1] - heaps[0] <= heapLimit, 'heap growth ' + (heaps[1] - heaps[0]));
  await play(GATE_MAPS.at(-1), true);
  await select(GATE_MAPS[0], 'results');
  await play(GATE_MAPS[0]);
  console.log('PASS', await stats(), 'heap delta', heaps[1] - heaps[0], 'limit', heapLimit);
} finally {
  await browser?.close();
  await server.close();
}
