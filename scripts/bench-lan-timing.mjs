import assert from 'node:assert/strict';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import WebSocket from 'ws';
import { startLanServer } from '../server/index.mjs';
import { createMatch } from '../server/match.mjs';
import { BUTTONS, LAN_INPUT_PROTOCOL, SUBSTEP } from '../src/lan-movement.js';
import { random as seededRandom } from '../src/world-kit.js';
import { formatTiming, intervals, timingDistribution } from './lan-timing-metrics.mjs';

const firePeriodSteps = Math.round(.7 / SUBSTEP);
const frameMs = 1000 / 144;
const tickMs = 1000 * SUBSTEP;
const botSeed = 42;

if (isMainThread) {
  const { values } = parseArgs({ options: { seconds: { type: 'string', default: '6' } } });
  const seconds = Number(values.seconds);
  assert.ok(Number.isFinite(seconds) && seconds >= 2 && seconds <= 8, '--seconds must be between 2 and 8');
  // Seed the random case so before/after runs use the same phase.
  const random = ((Math.imul(42, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (const [name, phases] of [
    ['in phase', [0, 0]], ['half tick apart', [0, tickMs / 2]],
    ['random phase', [0, random * tickMs]], ['solo', [0]],
  ]) await bench(seconds, name, phases);
} else {
  const { seconds, phases } = workerData;
  parentPort.postMessage('ready');
  const [start] = await once(parentPort, 'message');
  const frames = phases.map(phase => ({ phase, frame: 0, elapsed: 0, accumulator: 0, seq: 0 }));
  const elapsedAt = p => p.phase + p.frame * frameMs;
  while (true) {
    const elapsed = Math.min(...frames.map(elapsedAt));
    if (elapsed >= seconds * 1000) break;
    // Test-only frame clock. No spin on the server or client I/O thread.
    while (performance.now() < start + elapsed) {}
    const inputs = [];
    for (const [seat, p] of frames.entries()) {
      if (elapsedAt(p) !== elapsed) continue;
      const frameDt = p.frame === 0 ? 0 : (elapsed - p.elapsed) / 1000;
      p.accumulator = Math.min(p.accumulator + frameDt, 6 * SUBSTEP);
      p.frame++;
      p.elapsed = elapsed;
      while (p.accumulator + 1e-12 >= SUBSTEP) {
        p.accumulator -= SUBSTEP;
        inputs.push({ seat, seq: ++p.seq, fire: (p.seq - 1) % firePeriodSteps === 0 });
      }
    }
    if (inputs.length) parentPort.postMessage(inputs);
  }
}

async function bench(seconds, name, phases) {
  // Solo and aligned seats can step as soon as the current input batch arrives, with 3 ms for loopback processing.
  // Offset seats can wait a full 144 Hz send interval (3 frames, 20.83 ms, rounded to 21 ms).
  const latencyP95LimitMs = phases.every(phase => phase === 0) ? 3 : 21;
  const stepTimes = [], peers = [];
  const idle = Object.fromEntries(BUTTONS.map(button => [button, false]));
  let roomEpoch;
  const server = await startLanServer({ host: '127.0.0.1', port: 0, botCount: 6, random: seededRandom(botSeed),
    // Keep both stationary seats near the northwest perimeter so BOT combat does not interrupt the input clock.
    seconds: 60, winScore: 1000, makeMatch(world, options) {
      const first = world.spawnPoints[6];
      const match = createMatch(world, { ...options, initialSpawns: [first, { ...first, x: first.x + 1.5 }] });
      roomEpoch = performance.now(); // The room starts its tick cadence immediately after makeMatch returns.
      return { ...match, step(dt) { stepTimes.push(performance.now()); match.step(dt); } };
    },
  });
  const startup = AbortSignal.timeout(1100);
  let worker;
  try {
    async function connect(name) {
      const socket = new WebSocket(new URL('/ws', server.url.replace('http:', 'ws:')), { origin: server.url });
      const p = { socket, states: [], acks: [], shots: [], sent: new Map(), fire: new Map(), bytes: 0,
        lastAck: -1, eligibleShots: 0 };
      peers.push(p);
      socket.on('message', bytes => {
        const at = performance.now();
        const m = JSON.parse(bytes);
        if (m.type === 'joined') p.id = m.id;
        if (m.type === 'room') p.room = m;
        if (m.type === 'error') p.error = m.message;
        if (m.type !== 'state') return;
        p.states.push([m.tick, at]);
        p.bytes += bytes.length;
        p.self = m.players.find(player => player.id === p.id);
        const ack = p.self.ack;
        if (ack > p.lastAck) {
          if (p.sent.has(ack)) p.acks.push(at - p.sent.get(ack));
          if (m.events.some(e => e.type === 'shot' && e.shooter === p.id)) {
            const press = [...p.fire].find(([seq]) => seq > p.lastAck && seq <= ack);
            if (press) p.shots.push(at - press[1]);
          }
          p.lastAck = ack;
        }
        p.frame = m;
      });
      p.send = m => socket.send(JSON.stringify(m));
      await once(socket, 'open', { signal: startup });
      p.send({ type: 'join', protocol: LAN_INPUT_PROTOCOL, name, map: 'cyber' });
      while (!p.id || !p.room) await once(socket, 'message', { signal: startup });
      p.send({ type: 'layout', map: p.room.map, layoutVersion: p.room.layoutVersion });
      while (!p.room.players.find(player => player.id === p.id)?.ready) {
        await once(socket, 'message', { signal: startup });
      }
      return p;
    }

    for (const seat of phases.keys()) await connect(`Timing ${seat + 1}`);
    const [a] = peers;
    worker = new Worker(new URL(import.meta.url), { workerData: { seconds, phases } });
    await once(worker, 'message', { signal: AbortSignal.timeout(1000) });
    a.send({ type: 'start' });
    await Promise.all(peers.map(async p => {
      while (!p.frame) await once(p.socket, 'message', { signal: startup });
      assert.equal(p.frame.players.filter(player => player.kind === 'bot').length, 6);
    }));
    // Finish entering play before measuring regular inputs from the render loops.
    for (const p of peers) p.send({ ...idle, type: 'input', seq: 0, active: true, weapon: 'rifle', yaw: 0, pitch: 1 });
    await Promise.all(peers.map(async p => {
      while (p.lastAck < 0) await once(p.socket, 'message', { signal: AbortSignal.timeout(250) });
    }));
    // Start in the next room window while both neutral inputs are still recent (100 ms).
    // The 2 ms offset plus 144 Hz quantization puts unshifted inputs inside their early-step window.
    const startTick = Math.ceil((performance.now() - roomEpoch) / tickMs);
    const start = roomEpoch + startTick * tickMs + 2;
    const end = start + seconds * 1000;
    worker.on('message', inputs => {
      for (const { seat, seq, fire } of inputs) {
        const p = peers[seat];
        const input = { ...idle, type: 'input', seq, active: true, weapon: 'rifle', yaw: 0, pitch: 1, fire };
        const at = performance.now();
        p.sent.set(seq, at);
        if (fire && p.self.alive) { p.fire.set(seq, at); p.eligibleShots++; }
        p.send(input);
      }
    });
    worker.postMessage(start);
    const [exitCode] = await once(worker, 'exit', { signal: AbortSignal.timeout(Math.ceil(seconds * 1000 + 500)) });
    assert.equal(exitCode, 0);
    while (performance.now() < end + 75) await once(a.socket, 'message', { signal: AbortSignal.timeout(250) });

    const tickRate = a.frame.tickRate ?? a.room.tickRate ?? 30;
    const trace = a.states.filter(([, at]) => at >= start && at < end);
    const arrivals = intervals(trace.map(([, at]) => at));
    const windowSteps = stepTimes.filter(at => at >= start && at < end);
    const step = timingDistribution(intervals(windowSteps));
    const stepRate = windowSteps.length / seconds;
    console.log(`${seconds} s loopback, ${name} (${phases.map(phase => phase.toFixed(2)).join(', ')} ms), ${peers.length} clients + 6 BOT, server ${tickRate} Hz`);
    console.log(`Room step rate: ${stepRate.toFixed(2)} Hz (${windowSteps.length} steps)`);
    console.log(`Room step intervals: ${formatTiming(step)}`);
    console.log(`A state arrival intervals: ${formatTiming(timingDistribution(arrivals))}`);
    const failures = [];
    if (Math.abs(stepRate - 60) > .6) failures.push('room step rate outside 60 Hz ±1%');
    for (const [i, p] of peers.entries()) {
      const label = i === 0 ? 'A' : 'B';
      const ack = timingDistribution(p.acks), shot = timingDistribution(p.shots);
      console.log(`${label} input → ack: ${formatTiming(ack)}`);
      console.log(`${label} fire → own shot: ${formatTiming(shot)} (${p.shots.length}/${p.eligibleShots} alive presses)`);
      console.log(`${label} state payload: ${(p.bytes / ((p.states.at(-1)[1] - p.states[0][1]) / 1000) / 1024).toFixed(1)} KiB/s`);
      if (ack.samples < seconds * 30 || ack.p95 > latencyP95LimitMs) failures.push(`${label} ack sample count or p95 > ${latencyP95LimitMs} ms`);
      if (shot.samples < 2 || shot.samples !== p.eligibleShots || shot.p95 > latencyP95LimitMs) failures.push(`${label} shot coverage or p95 > ${latencyP95LimitMs} ms`);
      assert.ok(Math.abs(p.sent.size - seconds / SUBSTEP) <= 1, `${label} sent ${p.sent.size} inputs`);
      assert.ok(!p.error, p.error);
    }
    console.log(failures.length ? `FAIL: ${failures.join(', ')}` : `PASS (60 Hz ±1%, ack and shot p95 ≤ ${latencyP95LimitMs} ms)`);
    if (failures.length) process.exitCode = 1;
  } finally {
    await worker?.terminate();
    for (const { socket } of peers) socket.terminate();
    await server.close();
  }
}
