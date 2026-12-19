// Headless WebGL character showcase & locomotion diagnostic capture script.
// Strictly follows AGENTS.md host browser safety rules (identical to capture-quality-shots.mjs):
//   1. Headless Chromium only (no visible window, no focus steal).
//   2. Zero OS mouse/keyboard input; drives page purely via deterministic JS APIs.
//   3. Replaces Element.prototype.requestPointerLock before load; any lock attempt fails the run.
//
// Usage:
//   node scripts/capture-character-showcase.mjs --out <dir>
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { values: opt } = parseArgs({
  options: {
    out: { type: 'string' },
  },
});

if (!opt.out) throw new Error('--out <dir> is required');
const outDir = resolve(opt.out);

const executablePath = [
  process.env.BROWSER_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(p => p && existsSync(p));
if (!executablePath) throw new Error('No Chromium executable found (set BROWSER_PATH or install google-chrome)');

const server = await createServer({
  cacheDir: 'node_modules/.vite-char-showcase',
  mode: 'development',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
});
await server.listen();
const origin = new URL(server.resolvedUrls.local[0]).origin;

let browser;
try {
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });

  await mkdir(outDir, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });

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
  });

  await context.route('**/*', r => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });

  await page.goto(`${origin}/scripts/char-showcase/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__studio?.ready === true, undefined, { timeout: 60000 });

  const sheetNames = await page.evaluate(() => window.__studio.sheetNames);
  const files = [];
  for (const name of sheetNames) {
    const dataUrl = await page.evaluate(n => window.__studio.captureSheet(n), name);
    const base64 = dataUrl.split(',')[1];
    const buf = Buffer.from(base64, 'base64');
    const filePath = join(outDir, `${name}.png`);
    await writeFile(filePath, buf);
    files.push(`${name}.png`);
    console.log(`captured ${name}.png (${(buf.length / 1024).toFixed(1)} KB)`);
  }

  const metrics = await page.evaluate(() => window.__studio.getMetrics());
  const pointerLocks = await page.evaluate(() => window.__pointerLockAttempts);
  if (pointerLocks > 0) throw new Error(`pointer lock requested (${pointerLocks} times)`);
  if (errors.length > 0) throw new Error(errors.join(' | '));

  const report = {
    createdAt: new Date().toISOString(),
    browser: browser.version(),
    files,
    ...metrics,
  };
  await writeFile(join(outDir, 'metrics.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`wrote metrics.json -> ${join(outDir, 'metrics.json')}`);
  await context.close();
} finally {
  await browser?.close();
  await server.close();
}
