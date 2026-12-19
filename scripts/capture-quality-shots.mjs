// Headless, fixed-step screenshots of authored camera shots for before/after image comparison.
// Same safety contract as bench-gpu.mjs: no window, no OS input, pointer lock fails the run.
//
//   node scripts/capture-quality-shots.mjs --out DIR [--quality high] [--size 1920x1080] [--maps all] [--cover]
// Then: python scripts/compare-shots.py BASE_DIR CANDIDATE_DIR
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { launchSilent } from './silent-browser.mjs';
import { createServer } from 'vite';
import { gateMaps } from './gate-maps.mjs';
import { planShards, renderer, revision, sizes } from './gate-shards.mjs';
import { coverViews } from './cover-views.mjs';
import { surfaceFailures, surfaceRuns } from './sample-surface.mjs';
import { reportFailures } from './comfort-report.mjs';
import { cyberStages, checkCyberArt } from './cyber-art.mjs';


const { values: opt } = parseArgs({ options: {
  out: { type: 'string' }, quality: { type: 'string' }, rifles: { type: 'boolean' },
  size: { type: 'string' }, maps: { type: 'string' },
  shard: { type: 'string' }, evidence: { type: 'string' },
  viewmodel: { type: 'boolean' }, surface: { type: 'boolean' }, cover: { type: 'boolean' }, comfort: { type: 'boolean' }, 'cyber-art': { type: 'boolean' },
} });
let shard;
if (opt.shard !== undefined || opt.evidence !== undefined) {
  shard = planShards().find(s => s.id === opt.shard);
  if (!shard || !opt.evidence || Object.keys(opt).length !== 2)
    throw Error('Use only --shard <planned id> --evidence <new file>');
  if (existsSync(opt.evidence)) throw Error('Refusing to overwrite ' + opt.evidence);
}
opt.quality ??= 'high';
opt.size ??= '1920x1080';
const gate = ['viewmodel','surface','cyber-art','comfort'].find(key => opt[key]);
if (opt.rifles && (gate || shard || opt.maps || opt.cover || !opt.out)) throw Error('Use --rifles --out DIR');
const fixedRenderer = Boolean(gate || shard || opt.rifles);
if (opt.viewmodel) {
  if (process.argv.length !== 3) throw Error('viewmodel requires fixed settings');
} else if (opt.surface) {
  if (opt.maps || opt.comfort || opt['cyber-art'] || opt.cover || opt.out || opt.quality !== 'high') throw Error('surface requires fixed views and preset');
} else if (opt['cyber-art']) {
  if (opt.maps || opt.comfort || opt.cover || opt.quality !== 'high') throw Error('cyber-art has fixed maps, views and preset');
} else if (opt.comfort) {
  if (opt.maps || opt.cover || opt.out || opt.quality !== 'high') throw Error('comfort requires all maps and the standard preset');
} else if (!opt.out && !shard) throw new Error('--out is required');
if (gate) opt.size = sizes[gate];
const selectedMaps = gateMaps(opt['cyber-art'] ? Object.keys(cyberStages).join(',') : opt.maps);
if (opt.out && existsSync(opt.out)) throw new Error(`refusing to overwrite existing evidence: ${opt.out}`);
const [width, height] = opt.size.split('x').map(Number);
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
// [shot, show first-person weapon]
const views = [['vista', false], ['facade', false], ['quay', false], ['lane', true]];

// Concurrent shards must not replace each other's optimized dependencies.
const cacheDir = shard ? 'node_modules/.vite-shots-' + shard.id : 'node_modules/.vite-shots';
const server = await createServer({ cacheDir, mode: 'development', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
await server.listen();
const url = new URL(server.resolvedUrls.local[0]).origin;
let browser;
const index = { quality: opt.quality, width, height, shots: [] };
try {
  browser = await launchSilent({ executablePath,
    ...(fixedRenderer && { args: renderer.args }) });
  if (opt.comfort) console.log(`Visual comfort: Chromium ${browser.version()}, SwiftShader, ${width}x${height}, ${opt.quality}`);
  if (opt.out) await mkdir(opt.out, { recursive: true });
  const runs = shard?.runs ?? (opt.viewmodel || opt.rifles ? [{quality:opt.quality}] : opt.surface ? surfaceRuns(selectedMaps) : selectedMaps.map(map => ({map, quality:opt.quality})));
  const evidence = shard && {id:shard.id, ...revision(), chromium:browser.version(), renderer, runs:[]};
  for (const run of runs) {
    const {map, quality, gate:mode = gate, size = opt.size} = run;
    const [width, height] = size.split('x').map(Number);
    const shots = shard ? [] : index.shots;
    const context = await browser.newContext({ viewport: { width, height },
      deviceScaleFactor: renderer.deviceScaleFactor, reducedMotion: renderer.reducedMotion });
    await context.addInitScript(([quality, seed]) => {
      let a = seed; Math.random = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
      window.__pointerLockAttempts = 0;
      Element.prototype.requestPointerLock = function () { window.__pointerLockAttempts++; return Promise.reject(new Error('forbidden')); };
      try { localStorage.setItem('ember-quay.settings', JSON.stringify({ quality })); } catch {}
    }, [quality, renderer.seed]);
    await context.route('**/*', r => new URL(r.request().url()).origin === url ? r.continue() : r.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    if (fixedRenderer) page.on('console', message => {
      if (message.type() === 'error' && /WebGL|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
    });
    if (mode === 'viewmodel' || opt.rifles) {
      await page.route(url + '/', route => route.fulfill({contentType:'text/html', body:'<!doctype html>'}));
      await page.goto(url);
      if (opt.rifles) {
        const image = await page.evaluate(async () => (await import('/scripts/rifle-sheet.mjs')).rifleSheet());
        await writeFile(`${opt.out}/rifles.png`, Buffer.from(image.split(',')[1], 'base64'));
        shots.push({file:'rifles.png'});
      } else {
        const rows = await page.evaluate(async () => (await import('/scripts/sample-viewmodels.mjs')).sampleViewmodels());
        shots.push(...rows);
      }
    } else {
      await page.goto(`${url}/?map=${map}&verify&stepped${mode === 'cyber-art' ? '&art' : ''}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__ember?.snapshot().ready, undefined, { timeout: fixedRenderer ? 300000 : 120000 });
      await page.addStyleTag({ content: '#app > :not(canvas){visibility:hidden!important}' });
    }
    if (mode === 'surface') {
      const rows = await page.evaluate(async ([id, preset]) => {
        const { sampleSurface } = await import('/scripts/sample-surface.mjs');
        return sampleSurface(id, preset);
      }, [map, quality]);
      shots.push(...rows);
      console.table(rows.map(row => Object.fromEntries(Object.entries(row).map(([k,v]) =>
        [k, typeof v === 'number' ? +v.toFixed(4) : v]))));
    } else if (mode === 'cyber-art') {
      const rows = await page.evaluate(async id => {
        const { sampleCyberArt } = await import('/scripts/cyber-art.mjs');
        return sampleCyberArt(id);
      }, map);
      for (const {view, metrics, png} of rows) {
        console.log(map + '/' + view, JSON.stringify(metrics));
        shots.push({map, view, metrics});
        if (opt.out) await writeFile(`${opt.out}/${map}-${view}.png`, Buffer.from(png, 'base64'));
      }
    } else if (mode === 'comfort') {
      const rows = await page.evaluate(async id => {
        const { sampleMap } = await import('/scripts/sample-comfort.mjs');
        return sampleMap(id);
      }, map);
      shots.push(...rows);
      for (const row of rows) console.log(`${map}/${row.view}/${row.motion}`, JSON.stringify(row.metrics));
    } else if (mode !== 'viewmodel' && !opt.rifles) for (const [name, weapon, camera] of opt.cover ? coverViews(map) : views) {
      const snap = await page.evaluate(([n, w, cam]) => {
        if (cam) __ember.lookAt(cam);
        else __ember.inspect(n, w);
        __ember.step(24);
        return __ember.snapshot();
      }, [name, weapon, camera]);
      if (snap.district !== map) throw new Error(`Expected ${map}, loaded ${snap.district}`);
      const file = `${map}-${name}.png`;
      // A software renderer can take longer than Playwright's default 30 s
      // to finish a full-resolution frame. Keep the simulation step fixed.
      await page.locator('canvas.game-canvas').screenshot({ path: `${opt.out}/${file}`, animations: 'disabled', timeout: 180000 });
      index.shots.push({ map, name, camera, file, quality: snap.quality, viewport: snap.viewport, stats: snap.stats });
      console.log(`${file} ${snap.quality} ${snap.viewport.join('x')} calls ${snap.stats.calls} tris ${snap.stats.triangles}`);
    }
    if (await page.evaluate(() => window.__pointerLockAttempts)) throw new Error('pointer lock requested');
    if (errors.length) throw new Error(errors.join(' | '));
    await context.close();
    if (shard) evidence.runs.push({...run, rows:shots});
    if (opt.surface) {
      const failures = surfaceFailures(index.shots.filter(r => r.map === map && r.quality === quality), run);
      if (failures.length) throw Error('Surface stability failed:\n' + failures.join('\n'));
    }
  }
  if (shard) {
    await writeFile(opt.evidence, JSON.stringify(evidence) + '\n', {flag:'wx'});
    console.log(`Recorded ${shard.id} in ${opt.evidence}; full matrix verification required`);
  } else if (opt.viewmodel) {
    const poses = index.shots.filter(r => !r.flat);
    const patches = index.shots.filter(r => r.flat);
    const { unstable } = await import('./sample-viewmodels.mjs');
    const failures = index.shots.filter(unstable);
    if (!poses.length || !patches.length || failures.length) {
      console.table(failures.slice(0, 20));
      throw Error('First-person surface stability failed');
    }
    console.log(`Viewmodel PASS: ${new Set(poses.map(r => r.label)).size} loadouts, ${poses.length} poses, ${patches.length} swatches; no pointer lock`);
    console.log('Worst swatch delta', Math.max(...patches.map(r => r.peak)),
      'worst pose spikes per 16x16', Math.max(...poses.map(r => r.local)));
  } else if (opt.surface) {
    console.log(`Surface stability PASS: ${selectedMaps.length} maps, ${index.shots.length} sequences; no pointer lock`);
  } else if (opt['cyber-art']) {
    const failures = checkCyberArt(index.shots);
    if (failures.length) throw Error('Cyber art failed:\n' + failures.join('\n'));
    console.log('Cyber art PASS: arcade + cyber, landmarks and actor contrast; no pointer lock');
  } else if (opt.comfort) {
    const failures = reportFailures(index.shots);
    if (failures.length) throw Error(`Visual comfort failed:\n${failures.join('\n')}`);
    console.log(`Visual comfort PASS: ${selectedMaps.length} maps, ${index.shots.length} sequences; no pointer lock`);
  } else await writeFile(`${opt.out}/shots.json`, JSON.stringify(index, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
