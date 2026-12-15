// Headless GPU benchmark. Safe to run on the host desktop: Chromium runs without a window,
// the page never receives OS mouse/keyboard input, and any pointer-lock request fails the run.
//
//   node scripts/bench-gpu.mjs [--maps all] [--quality default|high|balanced|fast]
//     [--size 1920x1080] [--runs 3] [--menu 6] [--warm 3] [--play 15] [--pause 5] [--shot-delay 1] [--uncapped] [--out DIR]
//   --turn-ms 120 [--turn-motion sprint|walk|still] selects a separate 180° diagnostic (DIR/turn.json).
//
// Output: DIR/bench.json with raw per-frame CPU timings, per-section GPU timer samples,
// and a summary per map/phase. Compare two runs with scripts/compare-bench.mjs.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { entryFrameTiming, openingFrameTiming } from './lan-timing-metrics.mjs';
import { gateMaps } from './gate-maps.mjs';
import { entryGpuRatio, gpuRampGate, gpuSummary } from './host-gates.mjs';
import { turnMetrics } from './turn-metrics.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const { values: opt } = parseArgs({ options: {
  maps: { type: 'string' }, quality: { type: 'string', default: 'default' },
  size: { type: 'string', default: '1920x1080' }, runs: { type: 'string', default: '3' },
  menu: { type: 'string', default: '6' }, warm: { type: 'string', default: '3' },
  play: { type: 'string', default: '15' }, pause: { type: 'string', default: '5' }, out: { type: 'string' },
  // The first shot waits 1 s so entry and first shot are timed apart; a player's entry click does not fire.
  uncapped: { type: 'boolean', default: false }, 'shot-delay': { type: 'string', default: '1' },
  'turn-ms': { type: 'string' }, 'turn-motion': { type: 'string' },
} });
const turnMs = Number(opt['turn-ms']);
const motion = opt['turn-motion'] ?? 'sprint';
if (opt['turn-ms'] !== undefined && !(Number.isFinite(turnMs) && turnMs > 0 && turnMs <= 2000))
  throw Error('--turn-ms requires a duration in (0, 2000] ms');
if (opt['turn-motion'] !== undefined && (!turnMs || !['sprint', 'walk', 'still'].includes(motion)))
  throw Error('use --turn-ms <duration> with --turn-motion sprint|walk|still');
const [width, height] = opt.size.split('x').map(Number);
const maps = gateMaps(opt.maps);
const runs = Number(opt.runs);
const seconds = { menu: +opt.menu, warm: +opt.warm, play: +opt.play, pause: +opt.pause };
const out = opt.out ?? `.cache/bench-${new Date().toISOString().replace(/[:.]/g, '-')}`;
if (existsSync(out)) throw new Error(`refusing to overwrite existing evidence: ${out}`);
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!executablePath) throw new Error('Set BROWSER_PATH to a Chromium executable');

const pct = (values, q) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const round = v => v == null ? null : Math.round(v * 1000) / 1000;

function summarize(raw) {
  const summary = {};
  for (const phase of raw.phases) {
    if (phase.name === 'warm') continue;
    const wall = (phase.end - phase.start) / 1000;
    const frames = raw.frames.filter(f => f.phase === phase.name);
    const gpu = raw.gpu.samples.filter(s => s.phase === phase.name);
    const byFrame = new Map(), bySection = {};
    for (const s of gpu) {
      byFrame.set(s.frame, (byFrame.get(s.frame) ?? 0) + s.ms);
      (bySection[s.name] ??= []).push(s.ms);
    }
    const perFrame = [...byFrame.values()];
    // Shadow cost: three.js draws a due shadow map inside the main world pass (the mirror
    // pass disables shadow updates), so compare 'world' on frames with and without one.
    const lead = gpu.filter(s => s.name === 'world');
    const due = lead.filter(s => s.shadow).map(s => s.ms), idle = lead.filter(s => !s.shadow).map(s => s.ms);
    const shadowDelta = due.length && idle.length ? mean(due) - mean(idle) : null;
    const fps = frames.length / wall;
    summary[phase.name] = {
      wallSeconds: round(wall), renderedFrames: frames.length, fps: round(fps),
      cpuMsP50: round(pct(frames.map(f => f.cpuMs), .5)), cpuMsP95: round(pct(frames.map(f => f.cpuMs), .95)),
      gpuMsPerFrameMean: round(mean(perFrame)), gpuMsPerFrameP95: round(pct(perFrame, .95)),
      // GPU busy milliseconds per wall second: the load the player's machine actually carries.
      gpuMsPerSecond: perFrame.length ? round(mean(perFrame) * fps) : null, cpuMsPerSecond: round(mean(frames.map(f => f.cpuMs)) * fps),
      sections: Object.fromEntries(Object.entries(bySection).map(([k, v]) => [k, round(mean(v))])),
      shadowFrameShare: round(lead.filter(s => s.shadow).length / Math.max(1, lead.length)),
      shadowMsWhenDue: round(shadowDelta),
      drawCallsP50: pct(frames.map(f => f.calls), .5), trianglesP50: pct(frames.map(f => f.triangles), .5),
    };
  }
  return summary;
}

async function runOnce(browser, url, map) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await context.addInitScript(quality => {
    if (quality !== 'default') localStorage.setItem('ember-quay.settings', JSON.stringify({ quality }));
    window.__pointerLockAttempts = 0;
    Element.prototype.requestPointerLock = function () {
      window.__pointerLockAttempts++;
      return Promise.reject(new Error('bench: pointer lock is forbidden'));
    };
  }, opt.quality);
  const external = [], errors = [];
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === url) return route.continue();
    external.push(route.request().url()); return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await page.goto(`${url}/?map=${map}&bench`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__emberBench?.ready(), undefined, { timeout: 60000 });
    // Never label one map's timings with another map's name.
    const loaded = await page.evaluate(() => window.__emberBench.district);
    if (loaded !== map) throw new Error(`requested ${map}, page loaded ${loaded}`);
    const hold = s => page.waitForTimeout(s * 1000);
    for (const phase of turnMs ? ['menu'] : ['menu', 'warm', 'play', 'pause']) {
      if (!seconds[phase]) continue;
      await page.evaluate(([name, shotDelay]) => window.__emberBench.start(name, shotDelay), [phase, +opt['shot-delay']]);
      await hold(seconds[phase]);
    }
    if (turnMs) {
      await page.evaluate(options => window.__emberBench.start('turn', 0, options), { durationMs: turnMs, motion });
      await page.waitForFunction(() => window.__emberBench.turnDone, undefined, { polling: 100, timeout: 60000 });
    }
    await hold(.3); // let in-flight timer queries resolve
    const raw = await page.evaluate(() => window.__emberBench.collect());
    const attempts = await page.evaluate(() => window.__pointerLockAttempts);
    if (attempts) throw new Error(`page requested pointer lock ${attempts} time(s)`);
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
    if (external.length) throw new Error(`external requests: ${external.join(', ')}`);
    return raw;
  } finally { await context.close(); }
}

const server = await createServer({ cacheDir: 'node_modules/.vite-bench', logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
await server.listen();
const url = new URL(server.resolvedUrls.local[0]).origin;
let browser;
const report = { createdAt: new Date().toISOString(), options: { ...opt, maps: maps.join(','), width, height }, results: {} };
try {
  browser = await chromium.launch({ executablePath, headless: true,
    // --uncapped keeps the GPU saturated so it holds one clock state: per-frame GPU time is then
    // comparable between builds. Capped (vsync) runs show the real per-second load instead.
    args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling',
      ...(opt.uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
  for (const map of maps) {
    report.results[map] = [];
    for (let i = 0; i < runs; i++) {
      const raw = await runOnce(browser, url, map);
      const turns = turnMs ? turnMetrics(raw, motion) : null;
      if (turns) console.log(`${map} #${i + 1} verified ${turns.perTurn.length} × 180°, ${motion} ` +
        `${turns.motionOk ? 'verified' : 'INVALID'}, new programs ${turns.newPrograms}`);
      if (turns && !turns.motionOk) console.warn(`slow approaches: ${turns.slowApproaches}, ` +
        `slow or blocked straight frames: ${turns.blockedFrames}, incorrect sprint state: ${turns.wrongGait}`);
      if (/SwiftShader|llvmpipe|WARP|Basic Render/i.test(raw.gpuName)) throw new Error(`software renderer: ${raw.gpuName}`);
      if (turns) {
        report.results[map].push({ turns, raw });
        console.log(`${raw.quality} ${raw.viewport.join('x')} ${turnMs}ms/turn, ` +
          `hitch limit ${round(turns.limitMs) ?? 'n/a'}ms`);
        console.log('backward travel per turn (cm):', turns.perTurn.map(t => round(t.backwardCm)).join(', '));
        for (const name of ['hold', 'turn', 'after']) {
          const { intervalMs: d, hitches, gpuMs } = turns[name];
          console.log(`  ${name} rAF ms p50/p95/p99/max ${[d.p50, d.p95, d.p99, d.max].map(v => round(v) ?? 'n/a').join('/')}, ` +
            `hitches ${hitches ?? 'n/a'}/${d.samples}, GPU p95 ${round(gpuMs.p95) ?? 'n/a'}ms, ` +
            `min speed/forward ${round(turns[name].minSpeed) ?? 'n/a'}/${round(turns[name].minForward) ?? 'n/a'}`);
        }
        if (!turns.motionOk || turns.limitMs == null || turns.newPrograms) process.exitCode = 1;
        continue;
      }
      const summary = summarize(raw);
      // Entry and every later frame in the match: warm and play run back to back without leaving it.
      const match = raw.frames.filter(frame => frame.phase === 'warm' || frame.phase === 'play');
      const firstShot = openingFrameTiming(match);
      const gpuRatio = entryGpuRatio(raw);
      const entry = entryFrameTiming(match, { blockingMs: raw.phases.find(phase => phase.blockingMs?.length)?.blockingMs });
      report.results[map].push({ gpuName: raw.gpuName, quality: raw.quality, viewport: raw.viewport,
        disjointFrames: raw.gpu.disjointFrames, summary, firstShot, entry, gpuRatio, raw });
      console.log(`${map} #${i + 1} ${raw.quality} ${raw.viewport.join('x')} ` + Object.entries(summary).map(([k, s]) =>
        `${k}: ${s.fps}fps gpu ${s.gpuMsPerFrameMean ?? 'n/a'}ms/f ${s.gpuMsPerSecond ?? 'n/a'}ms/s cpu ${s.cpuMsP50}ms`).join(' | '));
      if (seconds.warm || seconds.play) {
        console.log(`entry GPU first 10 mean / steady median: ${gpuRatio?.toFixed(3) ?? 'n/a'}`);
        console.log(`first shot: ${firstShot.firstShotMs?.toFixed(2) ?? 'n/a'} ms, steady p50 ` +
          `${firstShot.steadyP50Ms?.toFixed(2) ?? 'n/a'} ms, scene boot ${raw.loadMs.toFixed(1)} ms ` +
          `(menu ${raw.menuMs.toFixed(1)} ms)`);
        console.log(`match entry: ${entry.entryMs?.toFixed(2) ?? 'n/a'} ms, max entry stall ${entry.maxMs?.toFixed(2) ?? 'n/a'} ms ` +
          `(entry call blocked ${entry.blockingMs?.map(ms => ms.toFixed(2)).join(', ') || 'n/a'} ms), ` +
          `limit ${entry.limitMs?.toFixed(2) ?? 'n/a'} ms, new programs in match ${entry.newPrograms} — ` +
          `${entry.passed && firstShot.passed ? 'PASS' : 'FAIL'} (entry and first shot within 2.5x steady intervals, no new programs)`);
        if (!entry.passed || !firstShot.passed) process.exitCode = 1;
      }
    }
  }
  report.gpuName = report.results[maps[0]][0].raw.gpuName;
  if (!turnMs) report.gpuRamp = gpuRampGate(report.results);
  await mkdir(out, { recursive: true });
  const path = `${out}/${turnMs ? 'turn' : 'bench'}.json`;
  await writeFile(path, JSON.stringify(report) + '\n');
  console.log(`evidence: ${path}`);
  if (!turnMs) console.log('entry frames, first shot and programs:', gpuSummary(report.results, seconds.warm || seconds.play));
  if (!turnMs && (seconds.warm || seconds.play)) {
    const { mean, limit, samples, passed } = report.gpuRamp;
    console.log(`entry GPU ratio mean: ${mean?.toFixed(3) ?? 'n/a'} (n=${samples}, limit ${limit}) — ${mean === null ? 'SKIP' : passed ? 'PASS' : 'FAIL'}`);
    if (!passed) process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
}
