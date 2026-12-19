// Headless, fixed-step screenshots of authored camera shots for before/after image comparison.
// Same safety contract as bench-gpu.mjs: no window, no OS input, pointer lock fails the run.
//
//   node scripts/capture-quality-shots.mjs --out DIR [--quality high] [--size 1920x1080] [--maps all]
//   npm run shots -- --pistols --out DIR --size 1280x720  (armory, no map comparison)
//   npm run shots -- --sidearms --maps cyber --out DIR --size 1280x720  (solo, fixed 120 Hz)
// Then: python scripts/compare-shots.py BASE_DIR CANDIDATE_DIR
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { gateMaps } from './gate-maps.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { values: opt } = parseArgs({ options: {
  pistols: { type: 'boolean' }, sidearms: { type: 'boolean' }, out: { type: 'string' }, quality: { type: 'string', default: 'high' },
  size: { type: 'string', default: '1920x1080' }, maps: { type: 'string' },
} });
if (!opt.out) throw new Error('--out is required');
if (opt.pistols && opt.sidearms) throw new Error('Choose --pistols (armory) or --sidearms (combat)');
const selectedMaps = opt.pistols ? ['armory'] : gateMaps(opt.maps ?? (opt.sidearms ? 'cyber' : undefined));
if (existsSync(opt.out)) throw new Error(`refusing to overwrite existing evidence: ${opt.out}`);
const [width, height] = opt.size.split('x').map(Number);
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
// [shot, show first-person weapon]
const views = [['vista', false], ['facade', false], ['quay', false], ['lane', true]];

const server = await createServer({ cacheDir: 'node_modules/.vite-shots', mode: 'development', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
await server.listen();
const url = new URL(server.resolvedUrls.local[0]).origin;
let browser;
const index = { quality: opt.quality, width, height, shots: [] };
try {
  browser = await chromium.launch({ executablePath, headless: true, args: ['--mute-audio'] });
  await mkdir(opt.out, { recursive: true });
  for (const map of selectedMaps) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await context.addInitScript(quality => {
      let a = 0x7151de; Math.random = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
      window.__pointerLockAttempts = 0;
      Element.prototype.requestPointerLock = function () { window.__pointerLockAttempts++; return Promise.reject(new Error('forbidden')); };
      try { localStorage.setItem('ember-quay.settings', JSON.stringify({ quality })); } catch {}
    }, opt.quality);
    await context.route('**/*', r => new URL(r.request().url()).origin === url ? r.continue() : r.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error' && /WebGL|Shader Error/i.test(msg.text())) errors.push(msg.text());
    });
    if (opt.pistols) {
      await page.goto(`${url}/armory.html?category=pistol&view=orbit`);
      await page.waitForFunction(() => window.__ARMORY__?.getState().category === 'pistol');
      await page.addStyleTag({ content: '.armory-ui { display: none !important }' });
      for (const view of ['orbit', 'grip', 'fps']) {
        for (const style of ['tactical', 'luminous', 'shadow']) {
          await page.evaluate(async ([view, style]) => {
            __ARMORY__.setViewMode(view === 'grip' ? 'orbit' : view);
            __ARMORY__.setGrip(view === 'grip');
            __ARMORY__.setStyles({ pistol: style, hand: style });
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          }, [view, style]);
          // Fixed 120 Hz steps: ignition, FPS recoil peak and post-flame residue.
          const exposures = view === 'orbit' ? { '': 0, '-flow': 0, '-shot': 1 }
            : view === 'grip' ? { '': 0 } : { '': 0, '-shot': 1, '-50ms': 5, '-125ms': 9 };
          for (const [suffix, steps] of Object.entries(exposures)) {
            if (suffix === '-flow') await page.waitForTimeout(450);
            if (steps) await page.evaluate(async count => {
              for (let i = 0; i < count; i++) __ARMORY__.triggerAction('step');
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            }, steps);
            const file = `pistol-${style}-${view}${suffix}.png`;
            await page.screenshot({ path: `${opt.out}/${file}` });
            index.shots.push({ view, style, file });
            console.log(file);
          }
        }
      }
    } else {
      await page.goto(`${url}/?map=${map}&verify&stepped`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__ember?.snapshot().ready, undefined, { timeout: 60000 });
      await page.addStyleTag({ content: '#app > :not(canvas){visibility:hidden!important}' });
      if (opt.sidearms) {
        for (const style of ['tactical', 'luminous', 'shadow']) {
          const sequence = {
            hip: { style, frames: 90 }, shot: { fire: true, frames: 4 },
            ads: { aimed: true, frames: 70 }, aimedShot: { aimed: true, fire: true, frames: 4 },
            reload: { reload: true, frames: 66 }, run: { run: true, frames: 110 },
          };
          for (const [name, options] of Object.entries(sequence)) {
            const file = `${map}-${style}-${name}.png`;
            const {pose, png} = await page.evaluate(options => {
              const pose = __ember.sidearmFrame(options);
              return {pose, png: document.querySelector('canvas.game-canvas').toDataURL().split(',')[1]};
            }, options);
            const ammo = {hip:12, shot:11, ads:11, aimedShot:10, reload:10, run:12}[name];
            if (pose.phase !== 'ready' || pose.weapon !== 'pistol' || pose.weaponStyle !== style || pose.handStyle !== style || !pose.raised ||
                pose.ammo !== ammo || pose.aim !== !!options.aimed || pose.sprint !== !!options.run ||
                (name === 'reload' && pose.cellExtension < .1) || (name === 'run' && pose.reserve !== 46)) {
              throw new Error(`${file}: ${JSON.stringify(pose)}`);
            }
            await writeFile(`${opt.out}/${file}`, Buffer.from(png, 'base64'));
            index.shots.push({map, style, name, file, pose});
            console.log(file);
          }
        }
      } else for (const [name, weapon] of views) {
        const snap = await page.evaluate(([n, w]) => { __ember.inspect(n, w); __ember.step(24); return __ember.snapshot(); }, [name, weapon]);
        if (snap.district !== map) throw new Error(`Expected ${map}, loaded ${snap.district}`);
        const file = `${map}-${name}.png`;
        await page.locator('canvas.game-canvas').screenshot({ path: `${opt.out}/${file}`, animations: 'disabled' });
        index.shots.push({ map, name, file, quality: snap.quality, viewport: snap.viewport, stats: snap.stats });
        console.log(`${file} ${snap.quality} ${snap.viewport.join('x')} calls ${snap.stats.calls} tris ${snap.stats.triangles}`);
      }
    }
    if (await page.evaluate(() => window.__pointerLockAttempts)) throw new Error('pointer lock requested');
    if (errors.length) throw new Error(errors.join(' | '));
    await context.close();
  }
  await writeFile(`${opt.out}/shots.json`, JSON.stringify(index, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
