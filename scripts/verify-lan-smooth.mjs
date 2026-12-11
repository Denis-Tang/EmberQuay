// Two real render loops over loopback. Same host-safe Chromium launch as capture-quality-shots.mjs.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { startLanServer } from '../server/index.mjs';
import { createMatch } from '../server/match.mjs';

const { values } = parseArgs({ options: { out: { type: 'string' }, seconds: { type: 'string', default: '8' } } });
const { out } = values;
const seconds = Number(values.seconds);
if (!out) throw new Error('--out is required');
if (!Number.isSafeInteger(seconds) || seconds < 1) throw new Error('--seconds must be a positive integer');
if (existsSync(out)) throw new Error(`Refusing to overwrite existing evidence: ${out}`);
const staticRoot = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(join(staticRoot, 'index.html'))) throw new Error('Run npm run build first to create dist/.');

const { chromium } = createRequire(import.meta.url)('playwright-core');
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!executablePath) throw new Error('No Chromium executable found');

const viewport = { width: 800, height: 450 };
const quality = 'fast';
const botCount = 0;
const noHoldThreshold = { A: .97, B: .95 };
const stepEpsilonMeters = 1e-5;
const remoteDelayMs = 2 * 1000 / 30; // The LAN client's two-tick interpolation delay.
const warmupMs = 2000;
const phases = [
  { ms: 1500, actions: ['forward'], turn: 0 },
  { ms: 2500, actions: ['forward', 'right'], turn: -1.65 },
  { ms: 1000, actions: ['forward', 'left', 'jump'], turn: -1 },
  { ms: 2000, actions: ['forward', 'sprint'], turn: -1.15 },
  { ms: 1000, actions: [], turn: 0 },
];

function movement(windows, position) {
  const steps = [];
  let longestHoldFrames = 0, movedFrames = 0, missingPairs = 0, maxStepMeters = 0;
  for (const frames of windows) {
    let holdRun = 0;
    for (let i = 1; i < frames.length; i++) {
      const before = position(frames[i - 1]), after = position(frames[i]);
      if (!before || !after) missingPairs++;
      const step = before && after
        ? Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]) : 0;
      steps.push(step);
      maxStepMeters = Math.max(maxStepMeters, step);
      if (step > stepEpsilonMeters) {
        movedFrames++;
        holdRun = 0;
      } else {
        longestHoldFrames = Math.max(longestHoldFrames, ++holdRun);
      }
    }
  }
  const mean = steps.length ? steps.reduce((sum, step) => sum + step, 0) / steps.length : 0;
  const variance = steps.length ? steps.reduce((sum, step) => sum + (step - mean) ** 2, 0) / steps.length : 0;
  return {
    framePairs: steps.length, missingPairs, movedFrames, longestHoldFrames,
    noHoldShare: steps.length ? movedFrames / steps.length : 0,
    meanStepMeters: mean, maxStepMeters,
    stepCV: mean ? Math.sqrt(variance) / mean : null,
  };
}

const framesBetween = (frames, start, end) => frames.filter(f => f.t >= start && f.t < end);
const fps = frames => frames.length > 1 ? 1000 * (frames.length - 1) / (frames.at(-1).t - frames[0].t) : 0;
const percent = value => `${(value * 100).toFixed(2)}%`;
const startupDeadline = performance.now() + 38000;
const pointerLockAttempts = { A: 0, B: 0 };
const errors = [];
const queueDepths = [];
let queuePlayerId, readQueue;
// Use the first authored spawn when the host's spawn candidates tie.
const server = await startLanServer({ host: '127.0.0.1', port: 0, staticRoot, botCount, random: () => 0,
  seconds: seconds + 60, makeMatch(world, options) {
    const match = createMatch(world, options);
    readQueue = match.inputQueueStats;
    return { ...match, step(dt) {
      if (queuePlayerId) queueDepths.push(match.inputQueueStats(queuePlayerId).depth);
      match.step(dt);
    } };
  },
});
const { url } = server;
const socketUrl = new URL('/ws', url.replace('http:', 'ws:')).href;
let browser;

async function openClient(label) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await context.exposeFunction('__countLanProbePointerLock', () => { pointerLockAttempts[label]++; });
  await context.addInitScript(quality => {
    Element.prototype.requestPointerLock = function () {
      void window.__countLanProbePointerLock();
      return Promise.reject(new Error('Pointer lock is forbidden in host verification'));
    };
    if (location.hostname === '127.0.0.1') {
      localStorage.setItem('ember-quay.settings', JSON.stringify({ quality }));
    }
  }, quality);
  await context.route('**/*', r => new URL(r.request().url()).origin === url ? r.continue() : r.abort());
  await context.routeWebSocket(websocket => websocket.href !== socketUrl, ws => ws.close());
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(`${label}: ${error.message}`));
  await page.goto(`${url}/?lan=1&map=cyber&lanprobe=1`, {
    waitUntil: 'domcontentloaded', timeout: Math.max(1, startupDeadline - performance.now()),
  });
  return page;
}

async function waitFor(page, predicate, arg) {
  await page.waitForFunction(predicate, arg, { polling: 75, timeout: Math.max(1, startupDeadline - performance.now()) });
}

async function joinRoom(page, label, phase) {
  await waitFor(page, phase => {
    const room = document.querySelector('[data-testid="lan-room-1"]');
    const join = document.querySelector('[data-testid="lan-join"]');
    return room?.dataset.phase === phase && !room.disabled && join && !join.disabled;
  }, phase);
  await page.evaluate(label => {
    const input = document.querySelector('[data-testid="lan-name"]');
    input.value = `LAN Probe ${label}`;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-testid="lan-room-1"]').click();
    document.querySelector('[data-testid="lan-join"]').click();
  }, label);
}

async function drive(page) {
  return page.evaluate(async ({ phases, durationMs }) => {
    const intervals = [];
    const start = performance.now();
    for (let i = 0, elapsed = 0; elapsed < durationMs; i++) {
      const { actions, turn, ms } = phases[i % phases.length];
      const length = Math.min(ms, durationMs - elapsed);
      window.__emberLanProbe.turn(turn);
      window.__emberLanProbe.hold(actions);
      intervals.push({ actions, turn, ms: length, from: performance.timeOrigin + performance.now() });
      elapsed += length;
      await new Promise(resolve => setTimeout(resolve, Math.max(0, start + elapsed - performance.now())));
    }
    return { intervals, end: performance.timeOrigin + performance.now() };
  }, { phases, durationMs: seconds * 1000 });
}

function startFrameCapture(page) {
  // Preserve the probe's rolling buffer in-page. Transfer frames only after the window closes.
  return page.evaluateHandle(() => {
    const frames = [];
    function collect() {
      const recent = window.__emberLanProbe.frames();
      const last = frames.at(-1)?.t ?? -Infinity;
      frames.push(...recent.slice(recent.findLastIndex(frame => frame.t <= last) + 1));
    }
    const timer = setInterval(collect, 5000);
    return () => { clearInterval(timer); collect(); return frames; };
  });
}

function movementWindows(intervals, end) {
  const windows = [];
  for (const [i, phase] of intervals.entries()) {
    if (!phase.actions.length) continue;
    const next = intervals[i + 1]?.from ?? end;
    const last = windows.at(-1);
    if (last?.end === phase.from) last.end = next;
    else windows.push({ start: phase.from, end: next });
  }
  return windows;
}

try {
  await mkdir(out, { recursive: true });
  browser = await chromium.launch({ executablePath, headless: true });
  const [a, b] = await Promise.all([openClient('A'), openClient('B')]);
  await joinRoom(a, 'A', 'empty');
  await joinRoom(b, 'B', 'lobby');
  await waitFor(a, () => {
    const start = document.querySelector('[data-testid="lan-start"]');
    return start && !start.disabled &&
      document.querySelector('[data-testid="lan-player-list"]').textContent.includes('LAN Probe B');
  });
  await a.evaluate(() => document.querySelector('[data-testid="lan-start"]').click());
  await Promise.all([a, b].map(page => waitFor(page, () =>
    window.__emberLanProbe && document.documentElement.dataset.emberReady === '1')));
  const ids = await Promise.all([a, b].map(page => page.evaluate(() => window.__emberLanProbe.enter())));
  if (ids.some(id => !id) || ids[0] === ids[1]) throw new Error('Both clients must enter the playing LAN match');
  await delay(warmupMs);

  const captures = await Promise.all([a, b].map(startFrameCapture));
  const queueBefore = readQueue(ids[0]);
  queuePlayerId = ids[0];
  const { intervals, end } = await drive(a);
  queuePlayerId = null;
  const queueAfter = readQueue(ids[0]);
  await delay(remoteDelayMs);
  const [aFrames, bFrames] = await Promise.all(captures.map(capture => capture.evaluate(finish => finish())));

  const screenshots = ['A.png', 'B.png'];
  const shots = await Promise.allSettled([a, b].map((page, i) =>
    page.screenshot({ path: join(out, screenshots[i]), timeout: 7000 })));
  for (const shot of shots) {
    if (shot.status === 'rejected') errors.push(shot.reason.message);
  }

  const start = intervals[0].from;
  const windows = movementWindows(intervals, end);
  const aMove = windows.map(window => framesBetween(aFrames, window.start, window.end));
  const bMove = windows.map(window => framesBetween(bFrames, window.start + remoteDelayMs, window.end + remoteDelayMs));
  const corrections = aMove.flat().map(f => f.correction);
  const samples = queueDepths.length;
  if (!samples) throw new Error('No room steps sampled for A');
  queueDepths.sort((a, b) => a - b);
  const queue = {
    samples, min: queueDepths[0], max: queueDepths.at(-1),
    median: (queueDepths[Math.floor((samples - 1) / 2)] + queueDepths[Math.floor(samples / 2)]) / 2,
    p95: queueDepths[Math.ceil(samples * .95) - 1],
    overflowDrops: queueAfter.overflowDrops - queueBefore.overflowDrops,
    merges: queueAfter.merges - queueBefore.merges,
  };
  const metrics = {
    A: {
      fps: fps(framesBetween(aFrames, start, end)),
      ...movement(aMove, f => f.cam),
      maxCorrectionMeters: corrections.reduce((max, correction) => Math.max(max, correction), 0),
      framesAbove5cm: corrections.filter(correction => correction > .05).length,
    },
    B: { fps: fps(framesBetween(bFrames, start + remoteDelayMs, end + remoteDelayMs)), ...movement(bMove, f => f.remote[ids[0]]) },
  };
  const passed = !errors.length && !pointerLockAttempts.A && !pointerLockAttempts.B &&
    metrics.A.noHoldShare >= noHoldThreshold.A && metrics.B.noHoldShare >= noHoldThreshold.B;
  const report = {
    passed, viewport, quality, botCount, warmupMs, intervals, durationMs: end - start, remoteDelayMs,
    stepEpsilonMeters, noHoldThreshold, pointerLockAttempts, metrics, queue, screenshots, errors,
  };
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  for (const label of ['A', 'B']) {
    const m = metrics[label];
    console.log(`${label} ${label === 'A' ? 'camera' : 'remote A'}: ${m.fps.toFixed(2)} fps, ` +
      `${percent(m.noHoldShare)} no holds (${m.movedFrames}/${m.framePairs}), ` +
      `mean step ${(100 * m.meanStepMeters).toFixed(3)} cm, CV ${m.stepCV?.toFixed(3) ?? 'n/a'}, ` +
      `max step ${(100 * m.maxStepMeters).toFixed(2)} cm, longest hold ${m.longestHoldFrames} frames`);
  }
  console.log(`A correction: max ${(100 * metrics.A.maxCorrectionMeters).toFixed(3)} cm, ` +
    `${metrics.A.framesAbove5cm} frames > 5 cm`);
  console.log(`A queue depth (${queue.samples} room steps): min ${queue.min}, median ${queue.median}, ` +
    `p95 ${queue.p95}, max ${queue.max}, ${queue.overflowDrops} overflow drops, ${queue.merges} merges`);
  console.log(`Pointer-lock attempts: A=${pointerLockAttempts.A}, B=${pointerLockAttempts.B}`);
  if (errors.length) console.error(errors.join('\n'));
  console.log(`${passed ? 'PASS' : 'FAIL'} (A ≥ 97%, B ≥ 95%) — ${join(out, 'report.json')}`);
  if (!passed) process.exitCode = 1;
} catch (error) {
  console.error(`Pointer-lock attempts before failure: A=${pointerLockAttempts.A}, B=${pointerLockAttempts.B}`);
  if (errors.length) console.error(errors.join('\n'));
  throw error;
} finally {
  try {
    await browser?.close();
  } finally {
    await server.close();
  }
}
