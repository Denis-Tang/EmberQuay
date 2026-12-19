// Headless visual check: armory poses, sniper trail, characters and kill badges.
// Strictly follows AGENTS.md host browser safety rules (identical to capture-quality-shots.mjs):
//   1. Headless Chromium only (no visible window, no focus steal).
//   2. Zero OS mouse/keyboard input; drives pages strictly via deterministic DOM/JS APIs.
//   3. Replaces Element.prototype.requestPointerLock before load; any lock attempt fails the run.
//
// Usage:
//   npm run verify:visual -- --out .cache/visual-check [--mode base|full] [--maps all]
//   npm run verify:visual -- --mode tour --maps arcade,cyber --out .cache/tour-review
//   npm run verify:visual -- --stage --out .cache/knife/background --size 1600x1000
//   npm run verify:visual -- --knife preview.html --out .cache/knife/review [--frames]
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { launchSilent } from './silent-browser.mjs';
import { createServer } from 'vite';
import { districtInfo, loadDistrict } from '../src/districts.js';
import { gateMaps } from './gate-maps.mjs';
import { visualStaging } from './visual-staging.mjs';


const { values: opt } = parseArgs({
  options: {
    out: { type: 'string' },
    maps: { type: 'string' },
    knife: { type: 'string' },
    stage: { type: 'boolean' },
    frames: { type: 'boolean' },
    mode: { type: 'string', default: 'full' },
    size: { type: 'string', default: '1280x720' },
  },
});
if (opt.frames && !opt.knife) throw new Error('--frames requires --knife file.html');
if (opt.stage && opt.knife) throw new Error('Choose --stage or --knife file.html');
const maps = gateMaps(opt.maps);
if (!opt.out) throw new Error('--out is required');
if (existsSync(opt.out)) throw new Error(`refusing to overwrite existing evidence: ${opt.out}`);
const [width, height] = opt.size.split('x').map(Number);
const executablePath = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p));
if (!executablePath) throw new Error('No Chromium executable found');

const server = await createServer({
  // A fulfilled navigation has no loopback address space in recent Chromium.
  // Serve the fixture from Vite so imports have the same origin as the game.
  plugins: [{ name: 'hud-motion-fixture', configureServer(dev) {
    dev.middlewares.use('/hud-check', (_req, response) => {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end('<!doctype html><html lang="zh"><meta charset="utf-8">' +
        '<link rel="stylesheet" href="/src/style.css"><div id="app"></div></html>');
    });
  } }],
  cacheDir: 'node_modules/.vite-visual',
  mode: 'development',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
});
await server.listen();
const url = new URL(server.resolvedUrls.local[0]).origin;
let browser;
const mode = opt.stage ? 'stage' : opt.frames ? 'frames' : opt.knife ? 'knife' : opt.mode;
const report = { createdAt: new Date().toISOString(), mode, size: [width, height], shots: [], metrics: {} };

async function newSafePage(browserInstance) {
  const context = await browserInstance.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    let a = 0x7151de;
    Math.random = () => {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
    window.__pointerLockAttempts = 0;
    Element.prototype.requestPointerLock = function () {
      window.__pointerLockAttempts++;
      return Promise.reject(new Error('forbidden in host verification'));
    };
    try {
      localStorage.setItem('ember-quay.settings', JSON.stringify({ quality: 'high' }));
    } catch {}
  });
  await context.route('**/*', (r) => (new URL(r.request().url()).origin === url ? r.continue() : r.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return { context, page, errors };
}

// Inspect actual UI keyframes independently of GPU speed. In particular the
// badge must survive a second event, then hide even with reduced motion.
async function checkHudMotion(browserInstance) {
  const { context, page, errors } = await newSafePage(browserInstance);
  try {
    await page.goto(url + '/hud-check');
    await page.evaluate(async () => {
      const { createUI } = await import('/src/ui.js');
      window.ui = createUI(document.querySelector('#app'));
      ui.screen('playing');
    });
    const samples = [];
    for (const reduced of [false, true]) {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      for (const head of [false, true]) {
        const sample = await page.evaluate(head => {
          ui.impact(!head);
          ui.impact(head);
          const hit = document.querySelector('.eq-hit');
          const pulses = hit.getAnimations();
          const pulse = pulses[0];
          pulse.pause();
          pulse.currentTime = 60;
          const split = [...hit.children].map(arm => getComputedStyle(arm, '::after').content !== 'none');
          const style = getComputedStyle(hit);
          const marker = { count: pulses.length, duration: pulse.effect.getTiming().duration,
            split, opaque: style.opacity === '1', scales: style.transform !== 'none' };
          pulse.finish();
          return { ...marker, cleared: style.opacity === '0' };
        }, head);
        assert.deepEqual(sample, { count: 1, duration: reduced ? 120 : head ? 240 : 190,
          split: Array(4).fill(head), opaque: true, scales: !reduced, cleared: true });
        samples.push({ reduced, head, ...sample });
      }
      const badge = page.getByTestId('kill-badge');
      for (const streak of [1, 2]) {
        await page.evaluate(streak => ui.showKillBadge({ streak, head: streak === 2 }), streak);
        await page.waitForFunction(() => document.querySelector('.eq-kill-badge').classList.contains('is-holding'));
        const state = await badge.evaluate(el => ({
          streak: Number(el.dataset.streak), opacity: getComputedStyle(el).opacity,
          delay: el.getAnimations()[0]?.effect.getTiming().delay,
        }));
        assert.deepEqual(state, { streak, opacity: '1', delay: 1100 });
      }
      await badge.waitFor({ state: 'hidden', timeout: 5000 });
      assert.equal(await badge.getAttribute('data-active'), 'false');
    }
    assert.equal(await page.evaluate(() => window.__pointerLockAttempts), 0);
    assert.deepEqual(errors, []);
    return samples;
  } finally {
    await context.close();
  }
}

try {
  browser = await launchSilent({ executablePath });
  await mkdir(opt.out, { recursive: true });
  if (mode === 'tour') {
    await captureTour();
  } else if (opt.knife || opt.stage) {
    const { captureKnifeReview } = await import('./knife-review/verify.mjs');
    await captureKnifeReview(await newSafePage(browser), url, opt, report);
  } else {
    await captureStandard();
  }
  await writeFile(`${opt.out}/report.json`, JSON.stringify(report, null, 2) + '\n');
  console.log(`Captured ${report.shots.length} shots into ${opt.out}`);
} finally {
  await browser?.close();
  await server.close();
}

// Use the self-contained file and its documented hash links. Check that a
// failed WebGL load didn't quietly fall back to the still photograph.
async function captureTour() {
  const tour = pathToFileURL('.cache/EmberQuay-Maps.html').href;
  for (const map of maps) {
    const {context, page, errors} = await newSafePage(browser);
    try {
      await page.route(tour, route => route.continue());
      for (const view of ['view', 'compare', 'walk']) {
        await page.goto(tour + '#' + map + '/vista/' + view);
        await page.waitForFunction(([name, view]) => {
          const {ready, mode} = document.querySelector('#app').dataset;
          const hd = id => document.querySelector(id).naturalWidth > 384;
          return ready === 'true' && mode === view && document.querySelector('#name').textContent === name &&
            (view === 'walk' ? document.querySelector('#world').width > 300 :
              hd('#after') && (view !== 'compare' || hd('#before')));
        }, [districtInfo(map).name, view]);
        const file = map + '-' + view + '.png';
        await page.screenshot({path: opt.out + '/' + file, animations:'disabled'});
        assert.equal(await page.evaluate(() => window.__pointerLockAttempts), 0);
        assert.deepEqual(errors, []);
        report.shots.push(file);
      }
    } finally { await context.close(); }
  }
}

async function captureStandard() {
  if (opt.mode === 'full') report.metrics.hudMotion = await checkHudMotion(browser);

  // -------------------------------------------------------------------------
  // 1. Armory 3D Showcase: knife poses, weapon luminous styles (multi-phase)
  // -------------------------------------------------------------------------
  {
    const { context, page, errors } = await newSafePage(browser);
    // Sample the actual armory at fixed times. Its renderer caps dt at 50 ms
    // and GPU readback can outlast the entire action on a software renderer.
    const start = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({ time: start });
    await page.clock.pauseAt(new Date(start.getTime() + 1000));
    const advanceArmory = async ms => {
      for (; ms > 0; ms -= 50) await page.clock.fastForward(Math.min(50, ms));
    };
    await page.goto(`${url}/armory.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__ARMORY__), undefined, { timeout: 60000 });
    await advanceArmory(650);

    const shotArmory = async (name, hideUi = true) => {
      await page.evaluate((hide) => {
        const ui = document.querySelector('.armory-ui');
        if (ui) ui.style.visibility = hide ? 'hidden' : 'visible';
      }, hideUi);
      await page.waitForTimeout(80);
      const file = `armory-${name}.png`;
      await page.screenshot({ path: `${opt.out}/${file}` });
      report.shots.push(file);
    };

    // Armory with UI visible (proves full studio layout renders cleanly)
    await shotArmory('ui-knife', false);

    // Knife FPS idle (luminous + shadow hands)
    await page.evaluate(() => {
      window.__ARMORY__.setCategory('knife');
      window.__ARMORY__.setViewMode('fps');
      window.__ARMORY__.setStyles({ hand: 'shadow', knife: 'luminous' });
    });
    await advanceArmory(650);
    await shotArmory('knife-idle-fps');

    const inspect = page.locator('.armory-action-btn[data-action="inspect"]');
    await page.evaluate(() => window.__ARMORY__.triggerAction('inspect'));
    await advanceArmory(1750);
    assert.ok(await inspect.evaluate(btn => btn.classList.contains('is-active')));
    await shotArmory('knife-inspect-fps');

    // Confirm a heavy action also cancels the held inspection in the live UI.
    await page.evaluate(() => window.__ARMORY__.triggerAction('heavy'));
    assert.equal(await inspect.evaluate(btn => btn.classList.contains('is-active')), false);
    await advanceArmory(130);
    await shotArmory('knife-heavy-high');
    await advanceArmory(100);
    await shotArmory('knife-heavy-peak');
    await advanceArmory(500);
    await page.evaluate(() => window.__ARMORY__.triggerAction('slash'));
    await advanceArmory(122);
    await shotArmory('knife-light-reach');
    await page.clock.resume();

    // Rifle luminous multi-phase (t0 and t1 for flow check) + shadow + tactical
    await page.evaluate(() => {
      window.__ARMORY__.setCategory('rifle');
      window.__ARMORY__.setViewMode('fps');
      window.__ARMORY__.setStyles({ hand: 'luminous', rifle: 'luminous' });
    });
    await page.waitForTimeout(200);
    await shotArmory('rifle-luminous-t0');
    await page.waitForTimeout(420);
    await shotArmory('rifle-luminous-t1');

    await page.evaluate(() => {
      window.__ARMORY__.setViewMode('orbit');
    });
    await page.waitForTimeout(350);
    await shotArmory('rifle-luminous-orbit');

    // Sniper luminous + shadow
    await page.evaluate(() => {
      window.__ARMORY__.setCategory('sniper');
      window.__ARMORY__.setViewMode('fps');
      window.__ARMORY__.setStyles({ hand: 'luminous', sniper: 'luminous' });
    });
    await page.waitForTimeout(260);
    await shotArmory('sniper-luminous-fps');

    await page.evaluate(() => {
      window.__ARMORY__.setStyles({ hand: 'shadow', sniper: 'shadow' });
    });
    await page.waitForTimeout(260);
    await shotArmory('sniper-shadow-fps');

    if (await page.evaluate(() => window.__pointerLockAttempts)) throw new Error('armory requested pointer lock');
    if (errors.length) throw new Error(`armory errors: ${errors.join(' | ')}`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 2. In-game Character Proportions, Backdrop Visibility, Sniper Trail & Kill Badges
  // -------------------------------------------------------------------------
  for (const map of maps) {
    const { context, page, errors } = await newSafePage(browser);
    await page.goto(`${url}/?map=${map}&verify&stepped`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ember?.snapshot().ready, undefined, { timeout: 60000 });
    await page.addStyleTag({ content: '#app > :not(canvas){visibility:hidden!important}' });

    assert.equal(await page.evaluate(() => __ember.snapshot().district), map);
    const staging = visualStaging(map, (await loadDistrict(map)).shots);
    for (const view of ['Close', 'Mid']) {
      await page.evaluate(({ cam, bot, side, parkSpots, close }) => {
        if (close) __ember.freeze(true);
        const count = __ember.snapshot().actors.length;
        for (let i = 0; i < count; i++) {
          for (const [px, pz] of parkSpots) {
            if (__ember.target(px, pz, 0, i, 0)) break;
          }
        }
        __ember.target(bot.x, bot.z, bot.yaw, close ? 0 : 2, close ? 0 : 0.8);
        __ember.target(side.x, side.z, side.yaw, close ? 1 : 3, close ? 1.6 : 2.2);
        if (typeof __ember.lookAt === 'function') __ember.lookAt(cam);
        else __ember.inspect(close ? 'lane' : 'facade', false);
        __ember.step(4);
      }, { cam: staging['cam' + view], bot: staging['bot' + view], side: staging['side' + view],
        parkSpots: staging.parkSpots, close: view === 'Close' });
      const file = `${map}-char-${view.toLowerCase()}.png`;
      await page.locator('canvas.game-canvas').screenshot({ path: `${opt.out}/${file}`, animations: 'disabled' });
      report.shots.push(file);
    }

    // Optional post-change hooks: sniper trail & kill badge previews (when available in verify mode)
    const extras = await page.evaluate(() => ({
      hasDemoTrail: typeof window.__ember?.demoSniperTrail === 'function',
      hasDemoBadge: typeof window.__ember?.demoKillBadge === 'function',
    }));
    if (extras.hasDemoTrail && map === 'cyber') {
      await page.evaluate(() => {
        __ember.demoSniperTrail('luminous');
        __ember.step(6);
      });
      const file = `${map}-sniper-trail.png`;
      await page.locator('canvas.game-canvas').screenshot({ path: `${opt.out}/${file}`, animations: 'disabled' });
      report.shots.push(file);
    }
    if (extras.hasDemoBadge && map === 'cyber') {
      await page.evaluate(() => {
        const menu = document.querySelector('.eq-menu');
        const hud = document.querySelector('.eq-hud');
        if (menu) menu.hidden = true;
        if (hud) hud.hidden = false;
      });
      await page.addStyleTag({ content: '#app > :not(canvas){visibility:visible!important}' });
      for (const spec of [
        { name: 'kill-1', streak: 1, head: false, weapon: 'rifle' },
        { name: 'kill-head', streak: 2, head: true, weapon: 'sniper' },
        { name: 'kill-knife', streak: 3, head: false, weapon: 'knife' },
        { name: 'kill-5', streak: 5, head: true, weapon: 'rifle' },
      ]) {
        await page.evaluate((s) => {
          __ember.demoKillBadge(s);
        }, spec);
        await page.waitForTimeout(190);
        const file = `hud-badge-${spec.name}.png`;
        await page.screenshot({ path: `${opt.out}/${file}` });
        report.shots.push(file);
      }
    }

    if (await page.evaluate(() => window.__pointerLockAttempts)) throw new Error(`${map} requested pointer lock`);
    if (errors.length) throw new Error(`${map} errors: ${errors.join(' | ')}`);
    await context.close();
  }
}
