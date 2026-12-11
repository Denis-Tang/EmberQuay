// Headless visual check: armory poses, sniper trail, characters and kill badges.
// Strictly follows AGENTS.md host browser safety rules (identical to capture-quality-shots.mjs):
//   1. Headless Chromium only (no visible window, no focus steal).
//   2. Zero OS mouse/keyboard input; drives pages strictly via deterministic DOM/JS APIs.
//   3. Replaces Element.prototype.requestPointerLock before load; any lock attempt fails the run.
//
// Usage:
//   npm run verify:visual -- --out .cache/visual-check [--mode base|full]
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { values: opt } = parseArgs({
  options: {
    out: { type: 'string' },
    mode: { type: 'string', default: 'full' },
    size: { type: 'string', default: '1280x720' },
  },
});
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
  cacheDir: 'node_modules/.vite-visual',
  mode: 'development',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
});
await server.listen();
const url = new URL(server.resolvedUrls.local[0]).origin;
let browser;
const report = { createdAt: new Date().toISOString(), mode: opt.mode, size: [width, height], shots: [], metrics: {} };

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

try {
  browser = await chromium.launch({ executablePath, headless: true });
  await mkdir(opt.out, { recursive: true });

  // -------------------------------------------------------------------------
  // 1. Armory 3D Showcase: knife poses, weapon luminous styles (multi-phase)
  // -------------------------------------------------------------------------
  {
    const { context, page, errors } = await newSafePage(browser);
    await page.goto(`${url}/armory.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__ARMORY__), undefined, { timeout: 60000 });
    await page.waitForTimeout(450);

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
    await page.waitForTimeout(250);
    await shotArmory('knife-idle-fps');

    // Knife heavy stab peak frame (capture mid-thrust!)
    await page.evaluate(() => window.__ARMORY__.triggerAction('heavy'));
    await page.waitForTimeout(160);
    await shotArmory('knife-heavy-peak');
    await page.waitForTimeout(550);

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
  for (const map of ['cyber', 'harbor']) {
    const { context, page, errors } = await newSafePage(browser);
    await page.goto(`${url}/?map=${map}&verify&stepped`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ember?.snapshot().ready, undefined, { timeout: 60000 });
    await page.addStyleTag({ content: '#app > :not(canvas){visibility:hidden!important}' });

    // Character close-up & mid-range in front of real map buildings!
    const staging = map === 'cyber'
      ? {
          camClose: { x: 0.9, y: 1.52, z: 19.6, yaw: 0, pitch: -0.05 },
          botClose: { x: 0.9, z: 16.0, yaw: 0 },
          camMid: { x: 0.9, y: 1.58, z: 22.8, yaw: 0, pitch: -0.02 },
          botMid: { x: 0.9, z: 11.2, yaw: 0 },
        }
      : {
          camClose: { x: -1.75, y: 1.52, z: 25.05, yaw: Math.PI / 2, pitch: -0.05 },
          botClose: { x: -5.4, z: 25.05, yaw: Math.PI / 2 },
          camMid: { x: -1.75, y: 1.58, z: 25.05, yaw: Math.PI / 2, pitch: -0.02 },
          botMid: { x: -12.5, z: 25.05, yaw: Math.PI / 2 },
        };

    // Close front view (park unused bots behind/away from camera first)
    await page.evaluate(({ cam, bot }) => {
      __ember.freeze(true);
      const count = __ember.snapshot().actors.length;
      const parkSpots = [[-16, -16], [16, -16], [-16, 16], [16, 16], [0, -18], [-12, 0], [12, 0]];
      for (let i = 0; i < count; i++) {
        for (const [px, pz] of parkSpots) {
          if (__ember.target(px, pz, 0, i, 0)) break;
        }
      }
      __ember.target(bot.x, bot.z, bot.yaw, 0, 0);
      __ember.target(bot.x + (bot.yaw ? 0 : 1.05), bot.z + (bot.yaw ? 1.05 : 0), bot.yaw + 0.75, 1, 1.6);
      if (typeof __ember.lookAt === 'function') {
        __ember.lookAt(cam);
      } else {
        __ember.inspect('lane', false);
      }
      __ember.step(4);
    }, { cam: staging.camClose, bot: staging.botClose });
    {
      const file = `${map}-char-close.png`;
      await page.locator('canvas.game-canvas').screenshot({ path: `${opt.out}/${file}`, animations: 'disabled' });
      report.shots.push(file);
    }

    // Mid-range building backdrop visibility shot (park unused bots away, then stage 2 & 3 cleanly)
    await page.evaluate(({ cam, bot }) => {
      const count = __ember.snapshot().actors.length;
      const parkSpots = [[-16, -16], [16, -16], [-16, 16], [16, 16], [0, -18], [-12, 0], [12, 0]];
      for (let i = 0; i < count; i++) {
        for (const [px, pz] of parkSpots) {
          if (__ember.target(px, pz, 0, i, 0)) break;
        }
      }
      __ember.target(bot.x, bot.z, bot.yaw, 2, 0.8);
      __ember.target(bot.x + (bot.yaw ? 0 : 1.4), bot.z + (bot.yaw ? 1.4 : 0), bot.yaw - 0.5, 3, 2.2);
      if (typeof __ember.lookAt === 'function') __ember.lookAt(cam);
      else __ember.inspect('facade', false);
      __ember.step(4);
    }, { cam: staging.camMid, bot: staging.botMid });
    {
      const file = `${map}-char-mid.png`;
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

  await writeFile(`${opt.out}/report.json`, JSON.stringify(report, null, 2) + '\n');
  console.log(`Captured ${report.shots.length} shots into ${opt.out}`);
} finally {
  await browser?.close();
  await server.close();
}
