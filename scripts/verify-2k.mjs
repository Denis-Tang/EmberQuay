// Headed, real-GPU runner: start only from an isolated high-refresh desktop/VM.
import { chromium } from './isolated-browser.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { readUnmaskedRenderer, requireHardwareRenderer, summarize2kWindow } from './2k-evidence.mjs';

const { values: { out } } = parseArgs({ options: { out: { type: 'string' } } });
assert.ok(out, 'Usage: npm run verify:2k -- --out <new-directory>');
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(v => v && existsSync(v));
assert.ok(executablePath, 'Set BROWSER_PATH to the isolated GPU host Chromium executable');
await mkdir(out);
const size = { width: 2560, height: 1440 };
const report = { viewport: size, node: process.version, frames: [], rejected: [], scope: 'live solo rAF; hardware busy time requires separate fixed-FPS capture' };
const server = await createServer({ mode: 'development', logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;

function installRecorder() {
  const canvas = document.querySelector('.game-canvas');
  const frames = [], interruptions = [], keys = new Set();
  let active = false;
  const moving = () => keys.size > 0;
  const interrupt = event => { if (active) interruptions.push({ event, t: performance.now() }); };
  for (const event of ['pointerlockchange', 'visibilitychange']) document.addEventListener(event, () => interrupt(event));
  window.addEventListener('blur', () => interrupt('blur'));
  window.addEventListener('keydown', e => { if (e.isTrusted && (e.code === 'KeyW' || e.code === 'KeyS')) keys.add(e.code); });
  window.addEventListener('keyup', e => {
    if (e.isTrusted && keys.delete(e.code) && !moving()) interrupt('movement released');
  });
  function read(t = performance.now()) {
    const { ready, district, mode, hp, respawnFor, deaths, photo, seq, quality, viewport, actors, renderReference,
      weapon, equipFor, reloadFor, reserve, ammo, x, z, yaw, stats } = __ember.snapshot();
    return { t, ready, district, mode, hp, respawnFor, deaths, photo, seq, quality, viewport, actors: actors.length,
      renderReference, weapon, equipFor, reloadFor, reserve, ammo, x, z, yaw, stats, moving: moving(),
      locked: document.pointerLockElement === canvas, visible: document.visibilityState === 'visible', focused: document.hasFocus() };
  }
  function frame(t) {
    if (!active) return;
    frames.push(read(t));
    requestAnimationFrame(frame);
  }
  window.__ember2k = {
    start() { active = true; requestAnimationFrame(frame); return read(); },
    read,
    stop() { active = false; return { timeOrigin: performance.timeOrigin, frames, interruptions }; },
  };
}

async function sample(origin, map, reference, trial) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  // Deliberately do not enable flags that emulate refresh or disable the frame scheduler.
  const failures = [];
  try {
    await context.addInitScript(() => {
      let seed = 0x7151de;
      Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
      // Pin the preset: the default 'auto' may settle on another preset from measured GPU time.
      try { localStorage.setItem('ember-quay.settings', JSON.stringify({ quality: 'high' })); } catch {}
    });
    const page = await context.newPage();
    page.on('pageerror', error => failures.push(error.message));
    page.on('console', message => { if (message.type() === 'error') failures.push(message.text()); });
    const url = `${origin}/?map=${map}&verify${reference ? '&render-reference' : ''}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ember?.snapshot().ready, undefined, { timeout: 60000 });
    const gpu = requireHardwareRenderer(await page.evaluate(readUnmaskedRenderer), map);
    await page.getByTestId('start').click();
    await page.waitForFunction(() => __ember.snapshot().mode === 'playing' && document.pointerLockElement?.matches('.game-canvas'));
    const camera = map === 'cyber' ? [.9, 22, 0, -.12] : [.1, 25.5, 0, -.10];
    const pointerX = size.width / 2, pointerY = size.height / 2;
    await page.mouse.move(pointerX, pointerY);
    await page.waitForTimeout(2400);
    await page.waitForFunction(() => __ember.snapshot().hp > 0);
    assert.ok(await page.evaluate(pose => __ember.place(...pose), camera));
    await page.evaluate(installRecorder);
    const read = () => page.evaluate(() => __ember2k.read());
    const reverse = async (down, up) => { await page.keyboard.down(down); await page.keyboard.up(up); };
    await page.keyboard.down('KeyW');
    let start = await page.evaluate(() => __ember2k.start());
    const actions = [];
    // Move throughout, turn once each leg out, and use two taps per phase (12 of 30 rounds).
    // Reverse over the same ground rather than running into a wall or burning a full magazine.
    for (let i = 0; i < 6; i++) {
      if (i) await reverse('KeyW', 'KeyS');
      await page.mouse.move(pointerX + (i % 2 ? 0 : 150), pointerY);
      await page.waitForTimeout(865);
      const preFire = await read();
      await page.mouse.click(pointerX + (i % 2 ? 0 : 150), pointerY);
      await page.waitForTimeout(165);
      await page.mouse.click(pointerX + (i % 2 ? 0 : 150), pointerY);
      await page.waitForTimeout(80);
      const postFire = await read();
      await reverse('KeyS', 'KeyW');
      await page.waitForTimeout(1120);
      const end = await read();
      actions.push({ start, preFire, postFire, end });
      start = end;
    }
    const captured = await page.evaluate(() => __ember2k.stop());
    await page.keyboard.up('KeyS');
    const identity = { map, reference, trial, gpu };
    let result;
    try {
      result = { ...identity, ...summarize2kWindow({ ...captured, actions }, { map, reference }) };
      assert.deepEqual(failures, [], `${map} console errors`);
    } catch (error) {
      report.rejected.push({ ...identity, ...captured, actions, failure: error.message });
      throw error;
    }
    report.frames.push(result);
    console.log(`${map} ${reference ? 'reference' : 'optimized'} #${trial}: ${result.fps.toFixed(2)} FPS, P95 ${result.p95Ms.toFixed(3)} ms`);
  } finally { await context.close(); }
}

try {
  await server.listen();
  browser = await chromium.launch({ executablePath, headless: false });
  report.browser = browser.version();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  for (let trial = 1; trial <= 3; trial++) for (const map of ['harbor', 'cyber']) {
    for (const reference of trial % 2 ? [true, false] : [false, true]) await sample(origin, map, reference, trial);
  }
  const misses = report.frames.filter(s => !s.reference && (s.fps < 120 || s.p95Ms > 1000 / 120));
  assert.equal(new Set(report.frames.map(s => s.gpu)).size, 1, 'baseline and candidate used different GPUs');
  assert.deepEqual(misses.map(({ map, trial, fps, p95Ms }) => ({ map, trial, fps, p95Ms })), [], '2K frame rate gate');
} catch (error) {
  report.failure = error.message;
  throw error;
} finally {
  try { await writeFile(join(out, 'frames.json'), JSON.stringify(report, null, 2) + '\n'); }
  finally { try { await browser?.close(); } finally { await server.close(); } }
}
