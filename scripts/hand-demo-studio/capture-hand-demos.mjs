// Headless visual capture + pixel-level enclosed-hole & connectivity gate for Hand & Wrist Demos.
// Strictly follows AGENTS.md host browser safety rules:
//   1. Headless Chromium only (no visible window, no focus steal).
//   2. Zero OS mouse/keyboard input; drives the page solely via deterministic JS APIs.
//   3. Replaces Element.prototype.requestPointerLock before load; any lock attempt fails the run.
//
// Usage:
//   node scripts/hand-demo-studio/capture-hand-demos.mjs --bundle .cache/hand-demo-studio.html --out .cache/hand-demo-shots
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');

const { values: opt } = parseArgs({
  options: {
    bundle: { type: 'string', default: '.cache/hand-demo-studio.html' },
    out: { type: 'string', default: '.cache/hand-demo-shots' },
    mode: { type: 'string', default: 'all' },
  },
});

const bundlePath = resolve(opt.bundle);
const outDir = resolve(opt.out);
assert.ok(existsSync(bundlePath), `Bundle not found: ${bundlePath}. Run build.mjs first.`);

const executablePath = [
  process.env.BROWSER_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p));
assert.ok(executablePath, 'No Chromium/Chrome executable found');

const htmlContent = await readFile(bundlePath, 'utf8');
const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url?.startsWith('/?')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(htmlContent);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise((res) => server.listen(0, '127.0.0.1', res));
const { port } = server.address();
const origin = `http://127.0.0.1:${port}`;

await mkdir(outDir, { recursive: true });

let browser;
const report = { createdAt: new Date().toISOString(), shots: [], pixelGate: [] };

try {
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });

  await context.addInitScript(() => {
    window.__pointerLockAttempts = 0;
    Element.prototype.requestPointerLock = function () {
      window.__pointerLockAttempts += 1;
      return Promise.reject(new Error('forbidden in host verification'));
    };
  });

  await context.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });

  await page.goto(origin + '/?static', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true', undefined, { timeout: 30000 });

  async function captureFrame(filename, statePatch) {
    const telemetry = await page.evaluate((patch) => window.__handStudio.setState({ handsOnly: false, ...patch }), statePatch);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    const filePath = resolve(outDir, filename);
    await page.screenshot({ path: filePath, animations: 'disabled' });
    report.shots.push({ file: filename, state: statePatch, telemetry });
    console.log(`Captured ${filename} (bend L/R: ${telemetry.demoBendL.toFixed(1)}°/${telemetry.demoBendR.toFixed(1)}°)`);
    return filePath;
  }

  // Pixel-level enclosed magenta hole detector on the isolated hand+wrist+sleeve silhouette.
  // Isolating handsOnly prevents weapon bodies from masking real wrist gaps AND avoids knife handle cutouts!
  async function runMagentaPixelGate(label, statePatch) {
    const res = await page.evaluate((patch) => {
      window.__handStudio.setState({ ...patch, compare: false, hideUi: true, pass: 'magenta', handsOnly: true });
      const src = document.querySelector('#view');
      const w = 320;
      const h = 180;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(src, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);

      const isBg = new Uint8Array(w * h);
      let fgCount = 0;
      for (let i = 0; i < w * h; i++) {
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        if (r > 230 && g < 30 && b > 230) isBg[i] = 1;
        else fgCount += 1;
      }

      // BFS flood-fill exterior magenta background from all 4 borders.
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;
      const push = (idx) => {
        if (isBg[idx] && !visited[idx]) {
          visited[idx] = 1;
          queue[tail++] = idx;
        }
      };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { push(y * w); push(y * w + (w - 1)); }

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        if (cx > 0) push(cur - 1);
        if (cx + 1 < w) push(cur + 1);
        if (cy > 0) push(cur - w);
        if (cy + 1 < h) push(cur + w);
      }

      // Count enclosed magenta hole pixels inside the centered wrist ROI (focused directly on LeftWrist/RightWrist).
      let enclosedHoles = 0;
      const x0 = Math.floor(w * 0.36), x1 = Math.floor(w * 0.64);
      const y0 = Math.floor(h * 0.36), y1 = Math.floor(h * 0.64);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = y * w + x;
          if (isBg[idx] && !visited[idx]) {
            enclosedHoles += 1;
          }
        }
      }

      // Check foreground presence right at the wrist center (32x32 central box).
      let centerFg = 0;
      for (let y = Math.floor(h * 0.42); y < Math.floor(h * 0.58); y++) {
        for (let x = Math.floor(w * 0.42); x < Math.floor(w * 0.58); x++) {
          if (!isBg[y * w + x]) centerFg += 1;
        }
      }

      return { fgCount, enclosedHoles, centerFg };
    }, statePatch);
    report.pixelGate.push({ label, ...res });
    return res;
  }

  if (opt.mode === 'production') {
    const winners = [
      ['tactical', 't3'],
      ['luminous', 'l1'],
      ['shadow', 's3'],
    ];
    for (const [style, demo] of winners) {
      for (const [label, patch] of [
        [`prod-${demo}-rifle-reloadR`, { style, demo, weapon: 'rifle', pose: 'reload50', progress: 0.50, cam: 'wristR' }],
        [`prod-${demo}-rifle-reloadL`, { style, demo, weapon: 'rifle', pose: 'reload50', progress: 0.50, cam: 'wristL' }],
        [`prod-${demo}-rifle-slapL`, { style, demo, weapon: 'rifle', pose: 'slap74', progress: 0.74, cam: 'wristL' }],
        [`prod-${demo}-sniper-idleL`, { style, demo, weapon: 'sniper', pose: 'idle', progress: 0, cam: 'wristL' }],
        [`prod-${demo}-knife-idleR`, { style, demo, weapon: 'knife', pose: 'idle', progress: 0, cam: 'wristR' }],
        [`prod-${demo}-knife-idleL`, { style, demo, weapon: 'knife', pose: 'idle', progress: 0, cam: 'wristL' }],
      ]) {
        const r = await runMagentaPixelGate(label, patch);
        assert.equal(r.enclosedHoles, 0, `${label}: detected ${r.enclosedHoles} enclosed magenta hole pixels at wrist!`);
        assert.ok(r.centerFg > 120, `${label}: wrist center missing foreground coverage (centerFg=${r.centerFg})`);
      }
    }
    console.log(`PASS production pixel-level magenta hole gate: ${report.pixelGate.length}/${report.pixelGate.length} checks = 0 enclosed holes`);

    // 1. Standalone flexed wrist close-ups for all 3 integrated winners (T3, L1, S3).
    for (const [style, demo] of winners) {
      await captureFrame(`prod-${style}-${demo}-closeup.png`, {
        style, demo, weapon: 'hands', pose: 'reload50', progress: 0.72,
        cam: 'wristL', orbit: { yaw: 0.72, pitch: 0.34, dist: 0.24, fov: 36 },
        compare: false, lighting: 'cyber', pass: 'pbr', hideUi: true,
      });
    }

    // 2. Hero A/B splits (Legacy ORIG hollow wrist vs Integrated Production T3 / L1 / S3).
    await captureFrame('prod-ab-t3-rifle.png', {
      style: 'tactical', demo: 't3', weapon: 'rifle', pose: 'reload50', progress: 0.50,
      cam: 'wristR', orbit: { yaw: -0.78, pitch: 0.30, dist: 0.24, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('prod-ab-l1-knife.png', {
      style: 'luminous', demo: 'l1', weapon: 'knife', pose: 'idle', progress: 0,
      cam: 'wristR', orbit: { yaw: -0.68, pitch: 0.26, dist: 0.24, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('prod-ab-s3-magenta.png', {
      style: 'shadow', demo: 's3', weapon: 'rifle', pose: 'reload50', progress: 0.50,
      cam: 'wristR', orbit: { yaw: -0.78, pitch: 0.30, dist: 0.24, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'magenta', hideUi: true,
    });

    // 3. Real 16:9 FPS gameplay views (non-split clean production frames across rifle, sniper, knife).
    await captureFrame('prod-fps-t3-rifle.png', {
      style: 'tactical', demo: 't3', weapon: 'rifle', pose: 'reload50', progress: 0.50,
      cam: 'fps', compare: false, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('prod-fps-l1-sniper.png', {
      style: 'luminous', demo: 'l1', weapon: 'sniper', pose: 'idle', progress: 0,
      cam: 'fps', compare: false, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('prod-fps-s3-knife.png', {
      style: 'shadow', demo: 's3', weapon: 'knife', pose: 'idle', progress: 0,
      cam: 'fps', compare: false, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
  } else {
    // 1. Run pixel-level enclosed-hole & center-presence gate on ALL 9 Demos (grouped by style/weapon for minimal WebGL rebuilds)!
    const demosByStyle = {
      tactical: ['t1', 't2', 't3'],
      luminous: ['l1', 'l2', 'l3'],
      shadow: ['s1', 's2', 's3'],
    };
    for (const [style, ids] of Object.entries(demosByStyle)) {
      for (const demo of ids) {
        for (const [label, patch] of [
          [`${demo}-rifle-wristR`, { style, demo, weapon: 'rifle', pose: 'reload50', progress: 0.50, cam: 'wristR' }],
          [`${demo}-rifle-wristL`, { style, demo, weapon: 'rifle', pose: 'reload50', progress: 0.50, cam: 'wristL' }],
        ]) {
          const r = await runMagentaPixelGate(label, patch);
          assert.equal(r.enclosedHoles, 0, `${label}: detected ${r.enclosedHoles} enclosed magenta hole pixels at wrist!`);
          assert.ok(r.centerFg > 120, `${label}: wrist center missing foreground coverage (centerFg=${r.centerFg})`);
        }
      }
      for (const demo of ids) {
        const label = `${demo}-knife-wristL`;
        const r = await runMagentaPixelGate(label, { style, demo, weapon: 'knife', pose: 'idle', progress: 0, cam: 'wristL' });
        assert.equal(r.enclosedHoles, 0, `${label}: detected ${r.enclosedHoles} enclosed magenta hole pixels at wrist!`);
        assert.ok(r.centerFg > 120, `${label}: wrist center missing foreground coverage (centerFg=${r.centerFg})`);
      }
    }
    console.log(`PASS pixel-level magenta hole gate: ${report.pixelGate.length}/${report.pixelGate.length} checks = 0 enclosed holes`);

    // 2. Capture clean A/B comparison & studio showcase renders!
    await captureFrame('ab-tactical-t1-closeup.png', {
      style: 'tactical', demo: 't1', weapon: 'rifle', pose: 'reload50', progress: 0.50,
      cam: 'wristR', orbit: { yaw: -0.78, pitch: 0.30, dist: 0.24, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('ab-shadow-s1-magenta.png', {
      style: 'shadow', demo: 's1', weapon: 'rifle', pose: 'reload50', progress: 0.50,
      cam: 'wristR', orbit: { yaw: -0.78, pitch: 0.30, dist: 0.24, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'magenta', hideUi: true,
    });
    await captureFrame('ab-luminous-l1-knife.png', {
      style: 'luminous', demo: 'l1', weapon: 'knife', pose: 'idle', progress: 0,
      cam: 'wristR', orbit: { yaw: -0.68, pitch: 0.26, dist: 0.24, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });

    const stylePanels = {
      tactical: ['baseline', 't1', 't2', 't3'],
      luminous: ['baseline', 'l1', 'l2', 'l3'],
      shadow: ['baseline', 's1', 's2', 's3'],
    };
    for (const [style, ids] of Object.entries(stylePanels)) {
      for (const demo of ids) {
        await captureFrame(`grid-${style}-${demo}.png`, {
          style, demo, weapon: 'hands', pose: 'reload50', progress: 0.72,
          cam: 'wristL', orbit: { yaw: 0.72, pitch: 0.34, dist: 0.25, fov: 36 },
          compare: false, lighting: 'cyber', pass: 'pbr', hideUi: true,
        });
      }
    }

    await captureFrame('fps-rifle-t2-reload.png', {
      style: 'tactical', demo: 't2', weapon: 'rifle', pose: 'reload50', progress: 0.50,
      cam: 'fps', compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('fps-sniper-l2-idle.png', {
      style: 'luminous', demo: 'l2', weapon: 'sniper', pose: 'idle', progress: 0,
      cam: 'fps', compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('fps-knife-s2-idle.png', {
      style: 'shadow', demo: 's2', weapon: 'knife', pose: 'idle', progress: 0,
      cam: 'fps', compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('fps-rifle-l3-slap.png', {
      style: 'luminous', demo: 'l3', weapon: 'rifle', pose: 'slap74', progress: 0.74,
      cam: 'wristL', orbit: { yaw: 0.66, pitch: 0.24, dist: 0.25, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'pbr', hideUi: true,
    });
    await captureFrame('studio-full-ui.png', {
      style: 'tactical', demo: 't3', weapon: 'rifle', pose: 'reload50', progress: 0.50,
      cam: 'wristL', orbit: { yaw: 0.62, pitch: 0.30, dist: 0.26, fov: 36 },
      compare: true, lighting: 'cyber', pass: 'pbr', hideUi: false,
    });
  }

  // Verify AGENTS.md safety contract: zero pointer lock attempts & zero page/console errors!
  const lockAttempts = await page.evaluate(() => window.__pointerLockAttempts);
  assert.equal(lockAttempts, 0, `Forbidden pointer lock attempts detected: ${lockAttempts}`);
  assert.deepEqual(errors, [], `Browser errors during capture: ${errors.join(' | ')}`);

  await writeFile(resolve(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`PASS capture-hand-demos: ${report.shots.length} renders, 0 errors, 0 pointer-lock attempts`);
} finally {
  await browser?.close();
  server.close();
}
