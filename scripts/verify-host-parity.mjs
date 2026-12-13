import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { createRoomCore } from '../server/room-core.mjs';
import { deliver, DESKTOP_ORIGIN, listenRoom } from '../server/index.mjs';
import { createMatch } from '../server/match.mjs';
import { random } from '../src/world-kit.js';
import { gateMaps } from './gate-maps.mjs';
import { lane } from './isolated-sites.mjs';
import { viewport } from './lan-smooth-metrics.mjs';
import { installParity } from './host-parity-page.mjs';
import { summarize, compareParity, measureFeel, feedbackTiming } from './host-parity-metrics.mjs';

const { values } = parseArgs({ options: { maps: { type: 'string' }, out: { type: 'string' } } });
const maps = gateMaps(values.maps), quality = 'fast';
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!executablePath) throw Error('Set BROWSER_PATH to a Chromium executable');
const out = values.out ?? '.cache/host-parity-' + new Date().toISOString().replace(/[:.]/g, '-');
if (existsSync(out)) throw Error('Refusing to overwrite ' + out);
await mkdir(out, { recursive: true });

async function run(browser, origin, map, spawns, ticket, feel) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const errors = [];
  let locks = 0;
  try {
    await context.exposeFunction('__countLock', () => locks++);
    await context.exposeFunction('__external', () => errors.push('external WebSocket'));
    await context.addInitScript(installParity, { origin, spawns, quality, ticket, feel });
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      errors.push('external request');
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const mode = ticket ? 'lan=1' : 'verify';
    await page.goto(origin + '/?hostparity&lanprobe&map=' + map + '&' + mode, { waitUntil: 'domcontentloaded' });
    if (ticket) {
      await page.waitForFunction(() => window.__emberLanProbe && document.querySelector('[data-testid="lan-start"]:enabled'));
      await page.evaluate(() => document.querySelector('[data-testid="lan-start"]').click());
    }
    await page.waitForFunction(() => window.__emberLanProbe?.ready());
    const setup = await page.evaluate(() => window.__emberLanProbe.begin());
    assert.equal(setup.district, map);
    assert.equal(setup.quality, quality);
    assert.doesNotMatch(setup.gpu, /SwiftShader|llvmpipe|WARP|Basic Render/i);
    await page.waitForFunction(() => window.__hostParity.complete());
    const raw = await page.evaluate(() => window.__hostParity.collect());
    return { ...setup, ...raw };
  } finally {
    await context.close();
    assert.equal(locks, 0, 'pointer lock attempted');
    assert.deepEqual(errors, []);
  }
}

// Mirror the input edges into a second match seat facing away, 25 ms later.
// This exercises the real remote presentation on the one active browser.
function instrument(world, options, states, inputs) {
  const match = createMatch(world, { ...options, players: [...options.players, { id: 'mirror', name: 'Mirror' }] });
  const now = () => performance.timeOrigin + performance.now();
  let next = 0, step;
  return { ...match,
    input(id, msg) {
      inputs.push({ at: now(), ...msg });
      return match.input(id, msg);
    },
    step(dt) {
      const begin = now();
      while (next < inputs.length && inputs[next].at + 25 <= begin) {
        match.input('mirror', { ...inputs[next++], yaw: 0, pitch: .3, left: false });
      }
      const queue = match.inputQueueStats(options.players[0].id);
      match.step(dt);
      step = { begin, at: now(), queue };
    },
    snapshot() {
      const state = match.snapshot();
      if (step) {
        const [p] = state.players;
        states.push({ ...step, clock: state.clock, ack: p.ack, x: p.x, z: p.z, arms: p.arms, shots: [] });
        step = null;
      }
      return state;
    },
    drainEvents() {
      const events = match.drainEvents();
      if (states.length) states.at(-1).shots = events.filter(e => e.type === 'shot');
      return events;
    },
  };
}

async function pair(browser, map, feel = false) {
  const { x, z, enemyZ } = await lane(map);
  const spawns = feel ? [{ x: 1.25, z: -.8, yaw: 0, pitch: .007 }, { x: .22, z: -9.2, yaw: Math.PI }]
    : [{ x, z, yaw: 0, pitch: .007 }, { x, z: enemyZ, yaw: Math.PI }];
  const states = [], inputs = [];
  const core = await createRoomCore({ desktop: true, botCount: feel ? 0 : 6, unicast: deliver, random: random(42),
    matchOptions: () => ({ initialSpawns: spawns }),
    makeMatch(world, options) {
      assert.equal(options.players.length, 1);
      if (feel) return instrument(world, options, states, inputs);
      const match = createMatch(world, options);
      let begin;
      return { ...match,
        input(id, msg) {
          inputs.push({ at: performance.timeOrigin + performance.now(), seq: msg.seq, fire: msg.fire });
          return match.input(id, msg);
        },
        step(dt) {
          begin = performance.timeOrigin + performance.now();
          match.step(dt);
        },
        snapshot() {
          const state = match.snapshot();
          states.push({ begin, at: performance.timeOrigin + performance.now(), clock: state.clock, players: state.players });
          return state;
        },
      };
    },
  });
  let ticket = randomUUID(), listener, vite;
  try {
    listener = await listenRoom(core, { host: '127.0.0.1', port: 0, consumeHostToken(value) {
      if (!ticket || value !== ticket) return false;
      ticket = null;
      return true;
    } });
    // Only this ephemeral test origin proxies the private upgrade. Production
    // listenRoom still enforces both the desktop Origin and the one-use ticket.
    vite = await createServer({ configFile: false, cacheDir: '.cache/vite-parity', logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, watch: null, hmr: false,
        proxy: { '^/ws$': { target: listener.url, ws: true, changeOrigin: true, headers: { origin: DESKTOP_ORIGIN } } } },
    });
    await vite.listen();
    const origin = new URL(vite.resolvedUrls.local[0]).origin;
    const localRun = await run(browser, origin, map, spawns, undefined, feel);
    const hostRun = await run(browser, origin, map, spawns, ticket, feel);
    assert.equal(ticket, null);
    assert.equal(hostRun.gpu, localRun.gpu);
    assert.deepEqual(hostRun.viewport, localRun.viewport);
    if (feel) {
      for (const row of [...inputs, ...states]) {
        row.at -= hostRun.origin;
        if (row.begin) row.begin -= hostRun.origin;
      }
      const raw = { map, spawns, states, inputs, local: localRun, host: hostRun };
      await writeFile(out + '/feel.json', JSON.stringify(raw) + '\n');
      return measureFeel(raw);
    }
    const local = summarize(localRun), host = summarize(hostRun, states);
    const feedback = feedbackTiming(hostRun, inputs, states);
    const trace = { arrivals: hostRun.arrivals.map(a => [a.tick, a.at]),
      samples: hostRun.samples.map(s => [s.at, s.received]), steadyFrom: hostRun.frames[0].t + 2000 };
    return { gpu: hostRun.gpu, viewport: hostRun.viewport, local, host, ...compareParity(local, host), feedback, trace };
  } finally {
    await listener?.close();
    core.close();
    await vite?.close();
  }
}

const report = { quality, maps: {}, passed: true };
const browser = await chromium.launch({ executablePath, headless: true,
  args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
try {
  const deadline = performance.now() + 240000;
  for (const map of maps) {
    let result;
    try {
      if (performance.now() > deadline) throw Error('Run budget exhausted');
      result = await pair(browser, map);
    }
    catch (error) { result = { passed: false, failures: [error.message] }; console.error(error.stack); }
    report.maps[map] = result;
    report.passed &&= result.passed;
    console.log(map, result.passed ? 'PASS' : 'FAIL', result.failures, 'Bot p95', result.host?.botMs.p95);
  }
  if (maps.includes('cyber')) {
    try { report.feel = await pair(browser, 'cyber', true); }
    catch (error) { report.feel = { passed: false, failures: [error.message] }; console.error(error.stack); }
    report.passed &&= report.feel.passed;
    console.log('feel', report.feel.passed ? 'PASS' : 'FAIL', report.feel.failures);
  }
} finally { await browser.close(); }
await writeFile(out + '/report.json', JSON.stringify(report) + '\n');
console.log(out + '/report.json');
if (!report.passed) process.exitCode = 1;
