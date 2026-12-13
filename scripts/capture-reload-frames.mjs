// Headless reload (or --fire) contact sheet of the production first-person rig, for reviewing reload framing.
// Same host safety contract as capture-quality-shots.mjs: headless Chromium, no OS input,
// pointer lock is replaced before load and any request fails the run. The page never enters a match.
//
//   node scripts/capture-reload-frames.mjs --out DIR [--size 1280x720] [--styles tactical,luminous,shadow]
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { values: opt } = parseArgs({ options: {
  out: { type: 'string' }, size: { type: 'string', default: '1280x720' },
  styles: { type: 'string', default: 'tactical' },
  marks: { type: 'string' },
  fire: { type: 'boolean' },
} });
if (!opt.out) throw new Error('--out is required');
if (existsSync(opt.out)) throw new Error(`refusing to overwrite existing evidence: ${opt.out}`);
const [width, height] = opt.size.split('x').map(Number);
// --fire: one shot from a settled hip pose; marks are seconds after the trigger (frame -1 is before it).
const marks = (opt.marks ?? (opt.fire ? '.008,.025,.05,.08,.15,.3,.5' : '0,.14,.25,.36,.49,.59,.71,.8,.97')).split(',').map(Number);
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
const reloads = { rifle: 1.2, sniper: 2.0 };

const server = await createServer({ cacheDir: 'node_modules/.vite-reload-frames', mode: 'development', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
await server.listen();
const url = new URL(server.resolvedUrls.local[0]).origin;
let browser;
const index = { width, height, marks, frames: [] };
try {
  browser = await chromium.launch({ executablePath, headless: true });
  await mkdir(opt.out, { recursive: true });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    window.__pointerLockAttempts = 0;
    Element.prototype.requestPointerLock = function () { window.__pointerLockAttempts++; return Promise.reject(new Error('forbidden')); };
  });
  await context.route('**/*', r => new URL(r.request().url()).origin === url ? r.continue() : r.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${url}/scripts/reload-frames-page.js`, { waitUntil: 'domcontentloaded' });
  for (const kind of Object.keys(reloads)) for (const style of opt.styles.split(',')) {
    const frames = await page.evaluate(async spec => {
      const page = await import('/scripts/reload-frames-page.js');
      return spec.fire ? page.playFire(spec) : page.playReload(spec);
    }, { kind, hand: style, weapon: style, duration: reloads[kind], marks, width, height, fire: Boolean(opt.fire) });
    for (const f of frames) {
      const tag = opt.fire ? (f.mark < 0 ? 'before' : `${String(Math.round(f.mark * 1000)).padStart(3, '0')}ms`) : String(Math.round(f.mark * 100)).padStart(3, '0');
      const file = `${kind}-${style}-${tag}.png`;
      await writeFile(`${opt.out}/${file}`, Buffer.from(f.png.split(',')[1], 'base64'));
      index.frames.push({ kind, style, mark: f.mark, progress: f.progress, file });
    }
    console.log(`${kind} ${style}: ${frames.length} frames`);
  }
  if (await page.evaluate(() => window.__pointerLockAttempts)) throw new Error('pointer lock requested');
  if (errors.length) throw new Error(errors.join(' | '));
  await writeFile(`${opt.out}/frames.json`, JSON.stringify(index, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
