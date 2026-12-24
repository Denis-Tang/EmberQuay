// Isolated VM only. Capture the production first-person rig at known ticks,
// using real in-game transitions and recording the pose and resulting frame together.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { chromium } from './isolated-browser.mjs';
import { gateMaps } from './gate-maps.mjs';

const { values } = parseArgs({ options: {
  inspect: { type: 'boolean' }, out: { type: 'string' }, root: { type: 'string', default: '.' },
  map: { type: 'string', default: 'cyber' },
} });
const maps = gateMaps(values.map);
assert.ok(values.out && maps.length === 1, 'Use --out <new-dir> [--map <one district>] [--root <checkout>] [--inspect]');
values.map = maps[0];
const out = resolve(values.out);
await mkdir(out);
const executablePath = [process.env.BROWSER_PATH, '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
const server = await createServer({ root: resolve(values.root), mode: 'development', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
const frames = [], errors = [];
const viewport = { width: 1280, height: 720 };
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  await page.addInitScript(() => {
    let seed = 191;
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    localStorage.setItem('ember-quay.settings', JSON.stringify({ quality: 'high', volume: 0 }));
  });
  await page.goto(origin + '/?verify&stepped&map=' + values.map);
  await page.waitForFunction(() => window.__ember?.snapshot().ready, null, { timeout: 60000 });
  assert.equal(await page.evaluate(()=>__ember.snapshot().district),values.map);
  const playing = () => page.waitForFunction(() => __ember.snapshot().mode === 'playing' && document.pointerLockElement);
  await page.locator('[data-eq-mode="deathmatch"]').click();
  await page.getByTestId('mode-start').click();
  await playing();
  await page.evaluate(() => __ember.freeze(true));

  async function capture(kind, phase, ticks) {
    const { png, ...sample } = await page.evaluate(ticks => {
      __ember.step(ticks);
      const { seq, weapon, ammo, reloadFor, quality, viewport, mode } = __ember.snapshot();
      return { seq, weapon, ammo, reloadFor, quality, viewport, mode, rig: __ember.artEquipment(),
        png: document.querySelector('.game-canvas').toDataURL().split(',')[1] };
    }, ticks);
    const file = kind + '-' + phase + '.png';
    await writeFile(join(out, file), Buffer.from(png, 'base64'), { flag: 'wx' });
    frames.push({ file, ...sample });
    assert.deepEqual([sample.weapon, sample.rig.kind, sample.mode, sample.rig.composited, sample.quality, ...sample.viewport],
      [kind, kind, 'playing', true, 'high', viewport.width, viewport.height]);
    return sample;
  }

  for (const [kind, duration] of [['rifle', 144], ['sniper', 240]]) {
    if (kind === 'sniper') {
      await page.keyboard.press('KeyB');
      await page.getByTestId('backpack-sniper').click();
      await playing();
    }
    const idle = await capture(kind, 'idle', 80);
    await page.mouse.down();
    await page.evaluate(() => __ember.step(1));
    await page.mouse.up();
    await page.keyboard.press('KeyR');
    let prior = 0;
    for (const phase of [20, 50, 74, 100]) {
      const tick = Math.ceil(phase * duration / 100) + (phase === 100 ? 1 : 0);
      const frame = await capture(kind, phase, tick - prior);
      assert.equal(frame.seq, idle.seq + 1 + tick);
      assert.equal(frame.ammo, idle.ammo - (phase === 100 ? 0 : 1));
      assert.equal(frame.reloadFor > 0, phase !== 100);
      if (phase !== 100) {
        const { palm, cell, reloadGrip } = frame.rig.pose;
        assert.ok(reloadGrip > .999 && Math.hypot(...palm.map((n, i) => n - cell[i])) < .0001,
          'Contact markers must coincide. Check the PNG separately for visibility and clipping.');
      }
      prior = tick;
    }
    if (values.inspect) {
      await page.keyboard.press('KeyF');
      const mid = await capture(kind, 'inspect', 156);
      await page.keyboard.press('KeyF');
      const end = await capture(kind, 'restored', 64);
      const offset = frame => Math.hypot(...frame.rig.pose.leftWrist.map((x, i) => x - idle.rig.pose.leftWrist[i]));
      assert.ok(offset(mid) > .10 && offset(end) < .005, kind + ' inspection or recovery missing');
      assert.equal(end.ammo, idle.ammo);
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(join(out, 'poses.json'), JSON.stringify({ map: values.map, browser: browser.version(),
    renderer: await page.evaluate(() => __ember.gpu()), hz: 120, seed: 191, frames }, null, 2) + '\n');
  console.log('PASS', values.map, frames.length, 'hand poses and game frames');
} finally {
  await browser?.close();
  await server.close();
}
