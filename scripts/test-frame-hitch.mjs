// Pure-logic check of the browser frame-hitch gates (bench:gpu entry, verify:lan-smooth first shot).
// Run: node --test scripts/test-frame-hitch.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';
import { MathUtils } from 'three';
import { createBenchTrigger, createBenchTurn, createProgramCounter, startBenchMatch } from '../src/perf-probe.js';
import { entryFrameTiming, frameHitchLimitMs, openingFrameTiming } from './lan-timing-metrics.mjs';
import { turnMetrics } from './turn-metrics.mjs';
import { loadLanLayout } from '../src/lan-layout.js';
import { JUMP_SPEED, stepPlayer } from '../src/player-collision.js';
import { DISTRICT_IDS, loadDistrict } from '../src/districts.js';

const hz144 = 1000 / 144;
// `stalls` maps a frame index to the number of refreshes that frame misses.
function frames(count, { period = hz144, stalls = {}, programs = {}, shotAt = -1 } = {}) {
  let t = 0;
  return Array.from({ length: count }, (_, i) => {
    const frame = { t, newPrograms: programs[i] ?? 0, shotTiming: i === shotAt ? { at: t } : undefined };
    t += period * (1 + (stalls[i] ?? 0));
    return frame;
  });
}

test('the hitch limit lies between two and three steady game intervals', () => {
  for (const period of [hz144, 1000 / 60, 1000 / 30]) {
    const limit = frameHitchLimitMs(period);
    assert.ok(limit > 2 * period && limit < 3 * period, `period ${period}`);
  }
  assert.equal(frameHitchLimitMs(null), null);
});

test('match entry passes a smooth start and tolerates one missed refresh, also at 60 Hz', () => {
  assert.equal(entryFrameTiming(frames(400)).passed, true);
  const one = entryFrameTiming(frames(400, { stalls: { 0: 1 } }));
  assert.ok(Math.abs(one.entryMs - 2 * hz144) < 1e-9);
  assert.equal(one.passed, true, 'a single missed refresh at entry is within budget');
  assert.equal(entryFrameTiming(frames(200, { period: 1000 / 60, stalls: { 0: 1 } })).passed, true);
});

test('match entry fails a long first frame, a two-frame stall, or in-match shader links', () => {
  assert.equal(entryFrameTiming(frames(400, { stalls: { 0: 26 } })).passed, false, 'the pre-fix 187 ms entry');
  const late = entryFrameTiming(frames(400, { stalls: { 30: 2 } }));
  assert.equal(late.passed, false);
  assert.equal(late.slowestAt, 30);
  assert.equal(entryFrameTiming(frames(400, { stalls: { 300: 2 } })).passed, true, 'after the first second only programs count');
  assert.equal(entryFrameTiming(frames(400, { programs: { 250: 2 } })).passed, false);
  assert.equal(entryFrameTiming(frames(1)).passed, false);
});

test('synchronous work before the first match frame counts toward the entry', () => {
  // The entry call blocked 200 ms (e.g. creating the audio device) before any frame was recorded.
  const blocked = entryFrameTiming(frames(400), { blockingMs: [200, 3] });
  assert.equal(blocked.passed, false);
  assert.equal(blocked.maxMs, 200);
  assert.equal(entryFrameTiming(frames(400), { blockingMs: [0.4, 3] }).passed, true);
});

test('a stall that starts inside the first second is caught even when it ends after it', () => {
  const sequence = frames(400);
  const boundary = sequence.findIndex(frame => frame.t > 990);
  for (const frame of sequence.slice(boundary)) frame.t += 110; // 110 ms gap from ~990 ms to ~1100 ms
  const straddle = entryFrameTiming(sequence);
  assert.ok(straddle.maxMs > 100);
  assert.equal(straddle.passed, false);
});

test('a baseline of fewer than 60 steady intervals fails instead of trusting a few samples', () => {
  assert.equal(entryFrameTiming(frames(150)).passed, false, '~1.03 s of frames leaves too few steady intervals');
  assert.equal(entryFrameTiming(frames(150)).limitMs, null);
});

test('first shot uses the same budget and needs a steady baseline after the shot', () => {
  assert.equal(openingFrameTiming(frames(300, { shotAt: 20, stalls: { 20: 1 } })).passed, true);
  assert.equal(openingFrameTiming(frames(300, { shotAt: 20, stalls: { 20: 2 } })).passed, false);
  assert.equal(openingFrameTiming(frames(300)).passed, false, 'no shot recorded');
  assert.equal(openingFrameTiming(frames(300, { shotAt: 280 })).passed, false, 'shot too late for a 400 ms + 60-interval baseline');
});

test('a first-shot stall belongs only to the shot, even before or exactly at one second', () => {
  for (const shotAt of [0, 97, 100]) {
    const match = frames(300, { period: 10, shotAt, stalls: { [shotAt]: 4 } });
    assert.equal(entryFrameTiming(match, { blockingMs: [3] }).passed, true, `shot at ${shotAt}`);
    assert.equal(openingFrameTiming(match).passed, false);
  }
  const before = frames(300, { period: 10, shotAt: 97, stalls: { 96: 4 } });
  assert.equal(entryFrameTiming(before).passed, false);
  assert.equal(openingFrameTiming(before).passed, true);
});

test('bench enters synchronously while unlock is pending and measures the uninterrupted call', () => {
  let t = 0;
  const events = [];
  const audio = { unlock() { events.push('unlock'); t += 13; return new Promise(() => {}); } };
  const blockingMs = startBenchMatch(audio, kind => { events.push(kind); t += 14; }, () => t);
  assert.deepEqual(events, ['unlock', 'new']);
  assert.deepEqual(blockingMs, [27]);
  assert.equal(entryFrameTiming(frames(400), { blockingMs }).passed, false);
});

test('bench shot delay starts on the first match frame, independent of the last menu frame', () => {
  const trigger = createBenchTrigger(1);
  const times = Array.from({ length: 110 }, (_, i) => 30 + i * 10);
  assert.equal(times.find(trigger) - times[0], 1000);
  assert.equal(createBenchTrigger(0)(30), true);
});

test('program identity catches replacement, ignores releases and includes work between frames', async () => {
  const a = {}, b = {}, programs = [a, b];
  const count = createProgramCounter(programs);
  programs.splice(0, 1, {});
  assert.equal(count(programs), 1, 'one new program and one release');
  programs.pop();
  assert.equal(count(programs), 0, 'release only');
  await Promise.resolve().then(() => programs.push({}));
  assert.equal(count(programs), 1, 'async compile between frames');
  programs.push(a);
  assert.equal(count(programs), 0, 'already seen');
});

function turnRun(period, duration = 120, delay = () => 0) {
  const sequence = createBenchTurn(duration);
  const frames = [], samples = [];
  let yaw = 5.9;
  for (let t = 0; t < 30000;) {
    const turn = sequence(t), gpuFrame = frames.length + 42;
    yaw = (yaw + turn.delta) % (2 * Math.PI);
    frames.push({ phase: 'turn', t, gpuFrame, turn, yaw, playing: true, x: 0, z: 1, vx: 0, vz: 0, sprint: false, newPrograms: 0 });
    for (const [name, ms] of [['world', 3], ['ao', 2], ['viewmodel', 1]]) {
      samples.push({ phase: 'turn', frame: gpuFrame, name, ms });
    }
    if (turn.done) break;
    t += period + delay(t);
  }
  return { frames, gpu: { samples } };
}

test('stationary turn uses elapsed time across refresh rates and lands exactly on both sides', () => {
  for (const period of [1000 / 60, hz144, 1000 / 240, 10]) {
    const run = turnRun(period);
    const metrics = turnMetrics(run, 'still');
    assert.equal(metrics.motionOk, true);
    assert.equal(turnMetrics(run, 'sprint').motionOk, false);
    assert.deepEqual(metrics.perTurn.map(t => Math.round(t.degrees)), [180, 180, -180, -180, 180, 180, -180, -180]);
    assert.ok(Math.abs(metrics.limitMs - 2.5 * period) < 1e-6);
    assert.equal(metrics.turn.hitches, 0);
    assert.equal(metrics.turn.gpuMs.p95, 6);
    const first = run.frames.find(f => f.turn.index === 1 && f.turn.segment === 'turn');
    const progress = (1 - Math.cos(Math.PI * (first.t - 1800) / 120)) / 2;
    assert.ok(Math.abs(first.turn.delta - Math.PI * progress) < 1e-8);
  }
});

// Exercise solo movement and collisions without DOM input or a renderer.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const solo = new Script(`"use strict"; (${main.match(/^  function move\([^]*?^  }/m)[0]})`);
function soloMotion(map, spawn, held) {
  const state = {
    player: { ...spawn, y: 0, crouch: 0 }, map, held, JUMP_SPEED, stepPlayer, damp: MathUtils.damp, clamp: MathUtils.clamp, localStep() {},
    grounded: true, sprint: false, aim: false, reloadFor: 0, trigger: false, fireTap: false, aimMouse: false, heavyTap: false, jumpTap: false, parity: false,
    moveX: 0, moveZ: 0, dy: 0, stepDist: 0, weapon: 'rifle',
  };
  return { state, player: state.player, move: solo.runInNewContext(state) };
}

test('solo 180° drill reaches every turn at speed and distinguishes steering from frame stalls', async () => {
  for (const id of DISTRICT_IDS) {
    const world = await loadLanLayout(id);
    const { defaultSpawn } = await loadDistrict(id);
    for (const motion of ['walk', 'sprint']) {
      const run = turnRun(hz144, 80);
      let forward;
      const { state, player, move } = soloMotion(world, defaultSpawn,
        key => key === 'forward' ? forward : key === 'sprint' && motion === 'sprint');
      for (const f of run.frames) {
        forward = f.turn.forward;
        player.yaw = (player.yaw + f.turn.delta) % (2 * Math.PI);
        move(1 / 144, f.turn.delta);
        Object.assign(f, { x: player.x, z: player.z, vx: state.moveX, vz: state.moveZ, yaw: player.yaw, sprint: state.sprint });
      }
      const result = turnMetrics(run, motion);
      assert.ok(result.motionOk, id + ' ' + motion);
      assert.equal(result.turn.hitches, 0);
      assert.ok(result.turn.minSpeed < result.hold.minSpeed);
      assert.ok(result.turn.minForward < result.turn.minSpeed);
      if (motion === 'sprint') {
        assert.ok(result.turn.minForward > 0, `${id}: sprint reversed or stalled during a flick`);
        assert.ok(result.perTurn.every(t => t.backwardCm < 1e-6 && t.afterBackwardCm < 1e-6));
      }
      const blocked = run.frames.find(f => f.turn.segment === 'hold');
      blocked.vx = blocked.vz = 0;
      assert.equal(turnMetrics(run, motion).motionOk, false);
    }
  }
});

test('solo flick correction only affects sustained straight ground sprints that would step backwards', () => {
  const map = { blocks: [], bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 } };
  const dt = 1 / 144;
  function step(delta, overrides = {}, keys = ['forward', 'sprint']) {
    const { state, player, move } = soloMotion(map, { x: 0, z: 0, yaw: Math.PI }, k => keys.includes(k));
    Object.assign(state, { sprint: true, moveZ: -7.05 }, overrides);
    if (!state.grounded) player.y = 1;
    move(dt, delta);
    return [player.x, player.z, state.moveX, state.moveZ];
  }
  for (const delta of [Math.PI, -Math.PI]) {
    const [, distance, , speed] = step(delta);
    assert.ok(distance > 0 && Math.abs(speed - MathUtils.damp(0, 7.05, 17, dt)) < 1e-9);
    // Give both runs the same final yaw and velocity, varying only the mouse delta.
    for (const [state, keys] of [
      [{ sprint: false }], [{ grounded: false }], [{ jumpTap: true }],
      [{}, ['forward']], [{}, ['forward', 'sprint', 'right']],
      [{ moveX: 3, moveZ: -.2 }], // Normal acceleration already suffices.
    ]) assert.deepEqual(step(delta, state, keys), step(0, state, keys));
  }
});

test('turn distances use actual positions and split the endpoint from subsequent slide', () => {
  const run = turnRun(10);
  const end = run.frames.find(f => f.t === 1920);
  const s = Math.sin(end.yaw), c = Math.cos(end.yaw);
  for (const f of run.frames) {
    // Place the camera 2 cm back at the endpoint. On the next frame it
    // slides another 1 cm back and 3 cm left with zero reported velocity.
    const back = f.t < end.t ? 0 : f.t === end.t ? .02 : .03;
    const side = f.t > end.t ? -.03 : 0;
    f.x += s * back + c * side;
    f.z += c * back - s * side;
  }
  const m = turnMetrics(run, 'walk');
  assert.equal(m.motionOk, false);
  const [first, second] = m.perTurn;
  assert.ok(Math.abs(first.backwardCm - 2) < 1e-8);
  assert.ok(Math.abs(first.afterBackwardCm - 1) < 1e-8);
  assert.ok(Math.abs(first.afterSideCm + 3) < 1e-8);
  assert.equal(second.backwardCm, 0);
  assert.throws(() => turnMetrics(run, 'still'), /camera/);
});

test('the last turn frame owns its stall, and missing GPU passes are not counted as zero', () => {
  const run = turnRun(10, 120, t => t === 1920 ? 110 : 0);
  const end = run.frames.find(f => f.t === 1920);
  end.newPrograms = 2;
  run.gpu.samples = run.gpu.samples.filter(s => s.frame !== end.gpuFrame || s.name !== 'viewmodel');
  const m = turnMetrics(run, 'still');
  assert.equal(m.turn.intervalMs.max, 120);
  assert.equal(m.turn.hitches, 1);
  assert.equal(m.turn.overMs[100], 1);
  assert.equal(m.after.hitches, 0);
  assert.equal(m.hold.hitches, 0);
  assert.equal(m.turn.slowest.gpuMs, null);
  assert.equal(m.turn.gpuMs.samples, m.turn.intervalMs.samples - 1);
  assert.equal(m.newPrograms, 2);
  assert.equal(m.perTurn[0].intervalMs.max, 120);
  assert.equal(m.perTurn[1].intervalMs.max, 10);
});

test('a slow frame cannot skip an endpoint or validate a frozen camera', () => {
  const run = turnRun(10, 120, t => t === 1810 ? 1500 : 0);
  const m = turnMetrics(run, 'still');
  assert.equal(m.perTurn[0].intervalMs.samples, 2);
  assert.equal(m.perTurn[0].intervalMs.max, 1510);
  run.frames.find(f => f.t === 1810).yaw = run.frames[0].yaw;
  assert.throws(() => turnMetrics(run, 'still'), /camera/);
  assert.throws(() => turnMetrics({ ...run, frames: run.frames.slice(0, -1) }, 'still'), /incomplete/);
});
