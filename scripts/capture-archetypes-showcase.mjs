// Headless visual capture for the 3 full-body character archetypes in armory.html.
// Strictly follows AGENTS.md host browser safety rules (identical to scripts/verify-visual.mjs):
//   1. Headless windowless Chromium only (no visible window, no focus steal).
//   2. Zero OS mouse/keyboard input; drives pages strictly via deterministic DOM/JS APIs.
//   3. Replaces Element.prototype.requestPointerLock before page load; any lock attempt fails the run.
//
// Usage:
//   node scripts/capture-character-showcase.mjs [--out .cache/character-showcase] [--size 840x900]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { values: opt } = parseArgs({
  options: {
    out: { type: 'string', default: '.cache/character-showcase' },
    size: { type: 'string', default: '840x900' },
  },
});

const outDir = resolve(opt.out);
const [width, height] = opt.size.split('x').map(Number);
if (!Number.isFinite(width) || !Number.isFinite(height) || width < 320 || height < 320) {
  throw new Error(`Invalid --size value: ${opt.size}`);
}

const executablePath = [
  process.env.BROWSER_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p));
if (!executablePath) throw new Error('No Chromium executable found (checked /usr/bin/google-chrome and standard paths)');

const ARCHETYPES = [
  { id: 'tactical', title: 'TACTICAL  |  Spec-Ops' },
  { id: 'luminous', title: 'LUMINOUS  |  Exo-Vanguard' },
  { id: 'shadow', title: 'SHADOW  |  Tech-Assassin' },
];

const SHOTS = [
  { key: 'front', label: 'Front 3/4  (Harbor)', lighting: 'harbor', yaw: 0.42, pitch: 0.12, dist: 2.70 },
  { key: 'rear', label: 'Rear 3/4  (Harbor)', lighting: 'harbor', yaw: 2.55, pitch: 0.16, dist: 2.72 },
  { key: 'closeup', label: 'Upper Body Close-Up  (Cyber)', lighting: 'cyber', yaw: 0.32, pitch: 0.08, dist: 1.35 },
];

const server = await createServer({
  cacheDir: 'node_modules/.vite-char-showcase',
  mode: 'development',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
});
await server.listen();
const url = new URL(server.resolvedUrls.local[0]).origin;

let browser;
const capturedPaths = [];

async function newSafeContext(browserInstance, viewport) {
  const context = await browserInstance.newContext({ viewport, deviceScaleFactor: 1 });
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

async function waitFrames(page, count = 8) {
  await page.evaluate(
    (n) =>
      new Promise((resolveFrames) => {
        let left = n;
        const tick = () => {
          if (--left <= 0) resolveFrames();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

function buildComparisonSheet(sheetPath, gridMeta) {
  const py = `
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

meta = json.loads(sys.argv[1])
sheet_path = sys.argv[2]
cols = meta["archetypes"]
rows = meta["shots"]
grid = meta["grid"]

sample = Image.open(grid[0][0])
tw, th = sample.size
pad = 16
header_h = 64
col_hdr_h = 40
row_hdr_w = 210

W = row_hdr_w + len(cols) * tw + (len(cols) + 1) * pad
H = header_h + col_hdr_h + len(rows) * th + (len(rows) + 1) * pad

canvas = Image.new("RGB", (W, H), (14, 19, 27))
draw = ImageDraw.Draw(canvas)

def load_font(size):
    for path in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()

title_font = load_font(26)
col_font = load_font(20)
row_font = load_font(18)

draw.rectangle([0, 0, W, header_h], fill=(20, 28, 40))
draw.line([0, header_h - 1, W, header_h - 1], fill=(54, 86, 114), width=2)
draw.text((24, 18), "Ember Quay  —  Character Archetypes Visual Verification Sheet", fill=(232, 242, 250), font=title_font)

col_accents = [(186, 168, 120), (88, 224, 255), (235, 86, 108)]

for c_idx, col in enumerate(cols):
    x0 = row_hdr_w + pad + c_idx * (tw + pad)
    y0 = header_h + 6
    draw.rectangle([x0, y0, x0 + tw, y0 + col_hdr_h - 8], fill=(24, 33, 46), outline=col_accents[c_idx % len(col_accents)], width=2)
    bbox = draw.textbbox((0, 0), col["title"], font=col_font)
    tx = x0 + (tw - (bbox[2] - bbox[0])) // 2
    ty = y0 + ((col_hdr_h - 8) - (bbox[3] - bbox[1])) // 2 - 1
    draw.text((tx, ty), col["title"], fill=(240, 246, 252), font=col_font)

for r_idx, row in enumerate(rows):
    y0 = header_h + col_hdr_h + pad + r_idx * (th + pad)
    draw.rectangle([pad, y0, row_hdr_w - 6, y0 + th], fill=(20, 27, 38), outline=(44, 58, 76), width=1)
    lines = row["label"].split("  ")
    cy = y0 + th // 2 - len(lines) * 14
    for li, line in enumerate(lines):
        bbox = draw.textbbox((0, 0), line, font=row_font)
        tx = pad + ((row_hdr_w - 6 - pad) - (bbox[2] - bbox[0])) // 2
        draw.text((tx, cy + li * 28), line, fill=(205, 220, 234), font=row_font)
    for c_idx in range(len(cols)):
        x0 = row_hdr_w + pad + c_idx * (tw + pad)
        img = Image.open(grid[r_idx][c_idx]).convert("RGB")
        if img.size != (tw, th):
            img = img.resize((tw, th), Image.Resampling.LANCZOS)
        canvas.paste(img, (x0, y0))
        draw.rectangle([x0, y0, x0 + tw - 1, y0 + th - 1], outline=(58, 74, 96), width=2)

canvas.save(sheet_path, "PNG", optimize=True)
print("Saved sheet:", sheet_path, f"{W}x{H}")
`;
  execFileSync('python3', ['-c', py, JSON.stringify(gridMeta), sheetPath], { stdio: 'inherit' });
}

try {
  const launchArgs =
    process.platform === 'linux'
      ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
      : [];
  browser = await chromium.launch({ executablePath, headless: true, args: launchArgs });
  await mkdir(outDir, { recursive: true });

  // 1. Capture 3x3 showcase grid (centered framing with UI hidden, grouped by lighting row).
  const { context, page, errors } = await newSafeContext(browser, { width, height });
  const grid = Array.from({ length: SHOTS.length }, () => []);
  try {
    await page.goto(`${url}/armory.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        Boolean(window.__emberArmory || window.__ARMORY__) &&
        document.documentElement.dataset.armoryReady === '1',
      undefined,
      { timeout: 60000 },
    );

    const hasCharacterTab = await page.evaluate(() => Boolean(document.querySelector('[data-category="character"]')));
    assert.ok(hasCharacterTab, 'armory.html is missing [data-category="character"] tab');

    await page.evaluate(() => {
      const api = window.__emberArmory || window.__ARMORY__;
      api.setCategory('character');
      api.setViewMode('orbit');
      if (typeof api.triggerAction === 'function') api.triggerAction('pose:ready');
      // Hide studio HUD panels so characters are captured cleanly against the turntable.
      const ui = document.querySelector('.armory-ui');
      if (ui) ui.style.visibility = 'hidden';
    });
    await waitFrames(page, 6);

    let activeLighting = null;
    for (let r = 0; r < SHOTS.length; r++) {
      const shot = SHOTS[r];
      const lightingChanged = shot.lighting !== activeLighting;
      activeLighting = shot.lighting;

      await page.evaluate((s) => {
        const api = window.__emberArmory || window.__ARMORY__;
        api.setLighting(s.lighting);
        if (typeof api.setOrbit === 'function') {
          api.setOrbit({ yaw: s.yaw, pitch: s.pitch, dist: s.dist, snap: true });
        }
      }, shot);
      // Let studio uHarbor backdrop transition fully settle when switching lighting modes.
      await waitFrames(page, lightingChanged ? 16 : 4);

      for (let c = 0; c < ARCHETYPES.length; c++) {
        const arch = ARCHETYPES[c];
        await page.evaluate((id) => {
          const api = window.__emberArmory || window.__ARMORY__;
          api.setStyles({ hand: id, knife: id, rifle: id, sniper: id });
        }, arch.id);
        await waitFrames(page, 3);

        const filePath = resolve(outDir, `${arch.id}-${shot.key}.png`);
        await page.screenshot({ path: filePath });
        capturedPaths.push(filePath);
        grid[r][c] = filePath;
        console.log(`Captured ${filePath}`);
      }
    }

    // 2. Reuse the same WebGL page at 1280x720 with UI visible for Armory Character Tab verification.
    const uiShotPath = resolve(outDir, 'armory-character-ui.png');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => {
      const api = window.__emberArmory || window.__ARMORY__;
      const ui = document.querySelector('.armory-ui');
      if (ui) ui.style.visibility = 'visible';
      api.setLighting('harbor');
      api.setStyles({ hand: 'luminous', knife: 'luminous', rifle: 'luminous', sniper: 'luminous' });
      if (typeof api.setOrbit === 'function') {
        api.setOrbit({ yaw: 0.42, pitch: 0.12, dist: 3.25, snap: true });
      }
    });
    await waitFrames(page, 16);
    await page.screenshot({ path: uiShotPath });
    capturedPaths.push(uiShotPath);
    console.log(`Captured ${uiShotPath}`);

    const finalState = await page.evaluate(() => {
      const api = window.__emberArmory || window.__ARMORY__;
      return typeof api.getState === 'function' ? api.getState() : null;
    });

    const lockAttempts = await page.evaluate(() => window.__pointerLockAttempts);
    assert.equal(lockAttempts, 0, `Forbidden pointer lock attempt detected (${lockAttempts})`);
    assert.deepEqual(errors, [], `Page/console errors during capture: ${errors.join(' | ')}`);

    // 3. Assemble 3x3 comparison sheet via Python PIL.
    const sheetPath = resolve(outDir, 'archetypes-sheet.png');
    buildComparisonSheet(sheetPath, { archetypes: ARCHETYPES, shots: SHOTS, grid });
    capturedPaths.push(sheetPath);

    const manifestPath = resolve(outDir, 'manifest.json');
    await writeFile(
      manifestPath,
      JSON.stringify(
        {
          createdAt: new Date().toISOString(),
          size: [width, height],
          sheet: sheetPath,
          uiShot: uiShotPath,
          shots: capturedPaths,
          finalState,
          pointerLockAttempts: lockAttempts,
        },
        null,
        2,
      ) + '\n',
    );
    console.log(`Manifest written: ${manifestPath}`);
  } finally {
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
