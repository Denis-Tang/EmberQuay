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
import { LAN_INTERPOLATION_DELAY_MS as remoteDelayMs } from '../src/lan-interp.js';
import { random } from '../src/world-kit.js';
import { formatTiming, intervals as timingIntervals, openingFrameTiming, timingDistribution } from './lan-timing-metrics.mjs';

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
const botCount = 6;
const randomSeed = 42;
const initialSpawns = [{ x: 14, z: 24.8, yaw: -Math.PI / 2 }, { x: 12, z: 24.8, yaw: -Math.PI / 2 }];
// At 144 Hz the 60 Hz input accumulator sends every 2 or 3 frames. The room can
// wait up to 3 / 144 s (20.83 ms) for the other seat, leaving ~4.17 ms for processing.
const ackP95LimitMs = 25;
const stepEpsilonMeters = 1e-5;
const stallShareLimit = .01;
const warmupMs = 2000;
const openingFire = { ms: 400, actions: ['fire'], turn: 0 };
const phases = [
  { ms: 1500, actions: ['forward'], turn: 0 },
  { ms: 2500, actions: ['forward', 'right'], turn: -1.65 },
  { ms: 1000, actions: ['forward', 'left', 'jump'], turn: -1 },
  { ms: 2000, actions: ['forward', 'sprint'], turn: -1.15 },
  { ms: 1000, actions: [], turn: 0 },
];

function movement(windows, position, life) {
  const steps = [];
  let longestHoldFrames = 0, movedFrames = 0, missingPairs = 0, excludedDeathPairs = 0, maxStepMeters = 0;
  for (const frames of windows) {
    let holdRun = 0;
    for (let i = 1; i < frames.length; i++) {
      const firstLife = life(frames[i - 1]), nextLife = life(frames[i]);
      if (firstLife === null || nextLife === null || (firstLife != null && nextLife != null && firstLife !== nextLife)) {
        excludedDeathPairs++;
        holdRun = 0;
        continue;
      }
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
    framePairs: steps.length, missingPairs, excludedDeathPairs, movedFrames, longestHoldFrames,
    noHoldShare: steps.length ? movedFrames / steps.length : 0,
    meanStepMeters: mean, maxStepMeters,
    stepCV: mean ? Math.sqrt(variance) / mean : null,
  };
}

// A stall is a frame pair where motion was due but the view did not move. `due` must come from the
// simulation itself, not velocity: a blocked actor keeps its velocity while collision pins it in place.
function stalls(frames, life, stalled, due = () => true) {
  let expectedMovingFrames = 0, stalledFrames = 0, run = 0, longestStallFrames = 0;
  let longestStall = null;
  for (let i = 1; i < frames.length; i++) {
    const previous = frames[i - 1], current = frames[i];
    const lifeNow = life(current);
    if (lifeNow == null || life(previous) !== lifeNow || !due(current)) {
      run = 0;
      continue;
    }
    expectedMovingFrames++;
    if (!stalled(previous, current)) {
      run = 0;
      continue;
    }
    stalledFrames++;
    if (++run > longestStallFrames) {
      longestStallFrames = run;
      longestStall = { from: frames[i - run].t, through: current.t };
    }
  }
  return { expectedMovingFrames, stalledFrames, longestStallFrames, longestStall,
    stallShare: expectedMovingFrames ? stalledFrames / expectedMovingFrames : null };
}
const heldStill = position => (previous, current) => {
  const before = position(previous), after = position(current);
  return !before || !after || Math.hypot(after[0] - before[0], after[2] - before[2]) <= stepEpsilonMeters;
};
// Remote actors stop only when the interpolation buffer runs dry; that is the network failure mode.
const starved = (previous, current) => current.remoteMode === 'starved' || current.remoteMode === 'oldest';

const framesBetween = (frames, start, end) => frames.filter(f => f.t >= start && f.t < end);
const fps = frames => frames.length > 1 ? 1000 * (frames.length - 1) / (frames.at(-1).t - frames[0].t) : 0;
const percent = value => `${(value * 100).toFixed(2)}%`;
const startupDeadline = performance.now() + 38000;
const pointerLockAttempts = { A: 0, B: 0 };
const errors = [];
const queueDepths = [], stepTimes = [];
let queuePlayerId, readQueue, queueAfter;
const server = await startLanServer({ host: '127.0.0.1', port: 0, staticRoot, botCount, random: random(randomSeed),
  matchOptions: () => ({ initialSpawns }),
  seconds: seconds + 60, makeMatch(world, options) {
    const match = createMatch(world, options);
    readQueue = match.inputQueueStats;
    return { ...match, step(dt) {
      let queue;
      if (queuePlayerId) {
        stepTimes.push(performance.now());
        queue = match.inputQueueStats(queuePlayerId);
        if (queue) queueDepths.push(queue.depth);
      }
      match.step(dt);
      if (queue) queueAfter = match.inputQueueStats(queuePlayerId);
    } };
  },
});
const { url } = server;
const socketUrl = new URL('/ws', url.replace('http:', 'ws:')).href;
let browser;

async function openClient(label) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await context.exposeFunction('__countLanProbePointerLock', () => { pointerLockAttempts[label]++; });
  await context.addInitScript(({ quality, socketUrl }) => {
    Element.prototype.requestPointerLock = function () {
      void window.__countLanProbePointerLock();
      return Promise.reject(new Error('Pointer lock is forbidden in host verification'));
    };
    if (location.hostname === '127.0.0.1') {
      localStorage.setItem('ember-quay.settings', JSON.stringify({ quality }));
    }
    const timing = window.__emberLanTiming = { id: null, sent: [], incoming: [], close: null };
    const now = () => performance.timeOrigin + performance.now();
    const utf8 = new TextEncoder();
    window.WebSocket = class extends WebSocket {
      constructor(endpoint, ...args) {
        if (new URL(endpoint, location.href).href !== socketUrl) throw new Error('Only the loopback LAN socket is allowed');
        super(endpoint, ...args);
        this.addEventListener('close', ({ code, reason }) => { timing.close = { code, reason }; });
        this.addEventListener('message', ({ data }) => {
          if (timing.id === null) return;
          const at = now(), bytes = utf8.encode(data).length;
          const state = data.startsWith('{"type":"state"') ? JSON.parse(data) : null;
          const ack = state?.players.find(p => p.id === timing.id)?.ack;
          timing.incoming.push({ at, bytes, tick: state?.tick, tickRate: state?.tickRate, ack });
        });
      }
      send(data) {
        if (timing.id !== null && data.includes('"type":"input"')) {
          timing.sent.push([JSON.parse(data).seq, now()]);
        }
        super.send(data);
      }
    };
  }, { quality, socketUrl });
  await context.route('**/*', r => new URL(r.request().url()).origin === url ? r.continue() : r.abort());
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
  return page.evaluate(async ({ openingFire, phases, durationMs }) => {
    const intervals = [];
    const start = performance.now();
    for (let i = 0, elapsed = 0; elapsed < durationMs; i++) {
      const { actions, turn, ms } = i === 0 ? openingFire : phases[(i - 1) % phases.length];
      const length = Math.min(ms, durationMs - elapsed);
      window.__emberLanProbe.turn(turn);
      window.__emberLanProbe.hold(actions);
      intervals.push({ actions, turn, ms: length, from: performance.timeOrigin + performance.now() });
      elapsed += length;
      await new Promise(resolve => setTimeout(resolve, Math.max(0, start + elapsed - performance.now())));
    }
    return { intervals, end: performance.timeOrigin + performance.now() };
  }, { openingFire, phases, durationMs: seconds * 1000 });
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
    if (!phase.actions.some(action => action !== 'fire')) continue;
    const next = intervals[i + 1]?.from ?? end;
    const last = windows.at(-1);
    if (last?.end === phase.from) last.end = next;
    else windows.push({ start: phase.from, end: next });
  }
  return windows;
}

function networkMetrics({ sent, incoming }, start, end) {
  const included = incoming.filter(({ at }) => at >= start && at < end);
  const arrivals = included.filter(({ tick }) => tick !== undefined).map(({ at }) => at);
  const inputs = new Map(sent.filter(([, at]) => at >= start && at < end));
  const acknowledgements = [];
  for (const { at, ack } of incoming) {
    if (!inputs.has(ack)) continue;
    acknowledgements.push(at - inputs.get(ack));
    inputs.delete(ack);
  }
  return {
    stateArrivalMs: timingDistribution(timingIntervals(arrivals)),
    inputToAckMs: timingDistribution(acknowledgements),
    sentInputs: inputs.size + acknowledgements.length,
    downlinkBytesPerSecond: included.reduce((sum, packet) => sum + packet.bytes, 0) * 1000 / (end - start),
  };
}

function fireMetrics(frames) {
  const press = frames.findIndex(frame => frame.fire);
  const release = frames.findIndex((frame, i) => i > press && !frame.fire);
  const fromPress = press < 0 ? [] : frames.slice(press);
  const held = release < 0 ? fromPress : frames.slice(press, release);
  const predicted = fromPress.reduce((sum, frame) => sum + frame.predictedShots, 0);
  const modelFires = fromPress.reduce((sum, frame) => sum + frame.modelFires, 0);
  const first = held.findIndex(frame => frame.predictedShots > 0);
  const firstModelFire = held.findIndex(frame => frame.modelFires > 0);
  const muzzles = fromPress.flatMap(frame => frame.muzzles);
  const rounds = fromPress.flatMap((frame, index) => frame.rounds.map(round => [index, ...round]));
  const roundKey = ([, , seq, shotIndex, pressSeq, pressShot]) => pressSeq === undefined ?
    `${seq}:${shotIndex}` : `rifle:${pressSeq}:${pressShot}`;
  const confirmed = rounds.filter(([, phase]) => phase === 'confirmed');
  const fallback = rounds.filter(([, phase]) => phase === 'fallback').length;
  const shown = new Set(rounds.filter(([, phase]) => phase !== 'confirmed').map(roundKey));
  const oncePerRound = shown.size === predicted + fallback && modelFires === shown.size &&
    confirmed.length > 0 && confirmed.every(round => shown.has(roundKey(round)));
  const inMuzzleRegion = ([x, y]) => x > viewport.width / 2 && y > viewport.height / 2 &&
    x < viewport.width && y < viewport.height && Math.hypot(x - viewport.width / 2, y - viewport.height / 2) > 20;
  const timing = openingFrameTiming(frames);
  return { pressed: press >= 0, predicted, modelFires, fallback, confirmed: confirmed.length, oncePerRound, timing,
    first, firstModelFire, muzzles, rounds,
    passed: first === 0 && firstModelFire === 0 && oncePerRound && timing.passed && fallback === 0 &&
      muzzles.length > 0 && muzzles.every(inMuzzleRegion) };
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
  const ids = await Promise.all([a, b].map(page => page.evaluate(async () => {
    const id = await window.__emberLanProbe.enter();
    window.__emberLanTiming.id = id;
    return id;
  })));
  const [loadA, loadB] = await Promise.all([a, b].map(page => page.evaluate(() => window.__emberLanProbe.loading())));
  if (ids.some(id => !id) || ids[0] === ids[1]) throw new Error('Both clients must enter the playing LAN match');
  await delay(warmupMs);

  const captures = await Promise.all([a, b].map(startFrameCapture));
  const queueBefore = readQueue(ids[0]);
  queueAfter = queueBefore;
  queuePlayerId = ids[0];
  const { intervals, end } = await drive(a);
  queuePlayerId = null;
  await delay(remoteDelayMs + ackP95LimitMs);
  const [aFrames, bFrames] = await Promise.all(captures.map(capture => capture.evaluate(finish => finish())));
  const network = await Promise.all([a, b].map(page => page.evaluate(() => window.__emberLanTiming)));
  for (const [i, { close }] of network.entries()) {
    if (close) errors.push(`${i === 0 ? 'A' : 'B'} WebSocket closed with code ${close.code} ${close.reason}`.trim());
  }

  const screenshots = ['A.png', 'B.png'];
  const shots = await Promise.allSettled([a, b].map((page, i) =>
    page.screenshot({ path: join(out, screenshots[i]), timeout: 7000 })));
  for (const shot of shots) {
    if (shot.status === 'rejected') errors.push(shot.reason.message);
  }

  const start = intervals[0].from;
  const arrivalPackets = network[1].incoming.filter(({ tick, at }) => tick !== undefined && at >= start && at < end);
  const arrivalOrigin = arrivalPackets[0]?.at;
  const arrivalPairs = arrivalPackets.map(({ tick, at }) => JSON.stringify([tick, Number((at - arrivalOrigin).toFixed(3))]));
  const arrivalFile = 'state-arrivals.json';
  await writeFile(join(out, arrivalFile), '{\n  "source": "verify:lan-smooth, Chromium client B, 6 BOT",\n' +
    `  "tickRate": ${arrivalPackets[0]?.tickRate ?? 'null'},\n  "arrivals": [\n    ${arrivalPairs.join(',\n    ')}\n  ]\n}\n`);
  const timing = {
    roomStepMs: timingDistribution(timingIntervals(stepTimes)),
    A: networkMetrics(network[0], start, end),
    B: networkMetrics(network[1], start, end),
  };
  const windows = movementWindows(intervals, end);
  const aMove = windows.map(window => framesBetween(aFrames, window.start, window.end));
  const bMove = windows.map(window => framesBetween(bFrames, window.start + remoteDelayMs, window.end + remoteDelayMs));
  const aMeasured = framesBetween(aFrames, start, end);
  const bMeasured = framesBetween(bFrames, start + remoteDelayMs, end + remoteDelayMs);
  const fire = fireMetrics(aFrames);
  const remotePosition = f => f.remote[ids[0]], remoteLife = f => f.remoteLife[ids[0]];
  const corrections = aMove.flat().filter(f => f.life !== null).map(f => f.correction);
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
      fps: fps(aMeasured),
      newPrograms: aMeasured.reduce((sum, frame) => sum + frame.newPrograms, 0),
      ...movement(aMove, f => f.cam, f => f.life),
      // Due: the predicted 60 Hz step moved. A wall-pinned prediction has a zero step and is not a stall.
      ...stalls(aMeasured, f => f.life, heldStill(f => f.cam), f => f.predictedStep > stepEpsilonMeters),
      maxCorrectionMeters: corrections.reduce((max, correction) => Math.max(max, correction), 0),
      framesAbove5cm: corrections.filter(correction => correction > .05).length,
    },
    B: { fps: fps(bMeasured),
      ...movement(bMove, remotePosition, remoteLife),
      ...stalls(bMeasured, remoteLife, starved),
      extrapolatedShare: bMeasured.filter(f => f.remoteMode === 'extrap').length / Math.max(1, bMeasured.length) },
  };
  const passed = fire.passed && metrics.A.newPrograms === 0 && !errors.length && !pointerLockAttempts.A && !pointerLockAttempts.B &&
    Object.values(metrics).every(m => m.stallShare !== null && m.stallShare <= stallShareLimit) &&
    timing.A.inputToAckMs.samples > 0 && timing.A.inputToAckMs.p95 <= ackP95LimitMs;
  const report = {
    passed, viewport, quality, botCount, randomSeed, initialSpawns, warmupMs, intervals, durationMs: end - start, remoteDelayMs,
    stepEpsilonMeters, stallShareLimit, ackP95LimitMs, pointerLockAttempts, metrics, queue, timing, fire, arrivalFile, screenshots, errors,
    loadMs: { A: loadA.loadMs, B: loadB.loadMs }, menuMs: { A: loadA.menuMs, B: loadB.menuMs },
  };
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  for (const label of ['A', 'B']) {
    const m = metrics[label];
    console.log(`${label} ${label === 'A' ? 'camera' : 'remote A'}: ${m.fps.toFixed(2)} fps, ` +
      `${percent(m.noHoldShare)} no holds (${m.movedFrames}/${m.framePairs}), ` +
      `mean step ${(100 * m.meanStepMeters).toFixed(3)} cm, CV ${m.stepCV?.toFixed(3) ?? 'n/a'}, ` +
      `max step ${(100 * m.maxStepMeters).toFixed(2)} cm, longest hold ${m.longestHoldFrames} frames, ` +
      `${m.excludedDeathPairs} death/respawn pairs excluded`);
    console.log(`${label} ${label === 'A' ? 'stalls' : 'buffer starvation'}: ${m.stallShare === null ? 'n/a' : percent(m.stallShare)} ` +
      `(${m.stalledFrames}/${m.expectedMovingFrames} ${label === 'A' ? 'frames with a moving predicted step' : 'live frames'}), ` +
      `longest ${m.longestStallFrames} frames` +
      (label === 'B' ? `, extrapolated ${percent(m.extrapolatedShare)}` : ''));
  }
  console.log(`A newPrograms: ${metrics.A.newPrograms} across ${aMeasured.length} measured frames`);
  console.log(`A correction: max ${(100 * metrics.A.maxCorrectionMeters).toFixed(3)} cm, ` +
    `${metrics.A.framesAbove5cm} frames > 5 cm`);
  console.log(`A queue depth (${queue.samples} room steps): min ${queue.min}, median ${queue.median}, ` +
    `p95 ${queue.p95}, max ${queue.max}, ${queue.overflowDrops} overflow drops, ${queue.merges} merges`);
  console.log(`Room step intervals: ${formatTiming(timing.roomStepMs)}`);
  console.log(`A state arrival intervals: ${formatTiming(timing.A.stateArrivalMs)}`);
  console.log(`A input → ack: ${formatTiming(timing.A.inputToAckMs)} / ${timing.A.sentInputs} sent`);
  for (const label of ['A', 'B']) console.log(`${label} downlink payload: ${(timing[label].downlinkBytesPerSecond / 1024).toFixed(1)} KiB/s`);
  console.log(`A fire: ${fire.pressed ? 'press seen' : 'no press'}, ${fire.predicted} predicted, ${fire.fallback} fallback, ` +
    `${fire.confirmed} confirmed, ${fire.modelFires} model.fire calls (${fire.oncePerRound ? 'once per round' : 'round mismatch'}), ` +
    `first prediction / model.fire delay ${fire.first} / ${fire.firstModelFire} frames, ` +
    `muzzle pixels ${fire.muzzles.map(point => point.map(n => n.toFixed(1)).join(',')).join(' / ') || 'none'}`);
  console.log(`A first-shot frame: ${fire.timing.firstShotMs?.toFixed(2) ?? 'n/a'} ms, steady p50 ` +
    `${fire.timing.steadyP50Ms?.toFixed(2) ?? 'n/a'} ms, limit ${fire.timing.limitMs?.toFixed(2) ?? 'n/a'} ms`);
  console.log(`Scene boot to ready: A=${loadA.loadMs.toFixed(1)} ms, B=${loadB.loadMs.toFixed(1)} ms ` +
    `(menu A=${loadA.menuMs.toFixed(1)} ms, B=${loadB.menuMs.toFixed(1)} ms)`);
  console.log(`Pointer-lock attempts: A=${pointerLockAttempts.A}, B=${pointerLockAttempts.B}`);
  if (errors.length) console.error(errors.join('\n'));
  console.log(`${passed ? 'PASS' : 'FAIL'} (same-frame fire and muzzle projection, first-shot frame within limit, zero fallback, A newPrograms = 0, A/B stalls ≤ ${percent(stallShareLimit)}, A ack p95 ≤ ${ackP95LimitMs} ms) — ${join(out, 'report.json')}`);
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
