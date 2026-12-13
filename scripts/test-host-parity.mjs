import assert from 'node:assert/strict';
import test from 'node:test';
import { alignClocks, botAge, cadence, cadencePass, compareParity, coverPass, feedbackTiming, observeShots } from './host-parity-metrics.mjs';

test('clock offset is bounded by causal traffic in both directions and leaves raw timestamps intact', () => {
  const host = { events: [{ kind: 'send', at: 10, seq: 1 }], arrivals: [{ clock: 1, at: 15 }] };
  const inputs = [{ seq: 1, at: 9 }], states = [{ clock: 1, begin: 11, at: 12 }];
  const result = alignClocks(host, inputs, states);
  assert.deepEqual(result.alignment, { low: 1, high: 3, shift: 2 });
  assert.equal(result.inputs[0].at, 11);
  assert.equal(result.states[0].begin, 13);
  assert.equal(states[0].at, 12);
  assert.throws(() => alignClocks(host, [], states));
});

test('first hit splits the exact ACK and discounts time already spent rendering the first shot', () => {
  const run = {events: [{kind: 'send', seq: 3, at: 10}], frames: [{shotTiming: {}, done: 13}],
    arrivals: [{clock: 7, at: 23}], hit: 29};
  const inputs = [{seq: 3, fire: true, at: 1011}];
  const states = [{clock: 7, players: [{ack: 3}], begin: 1018, at: 1020}];
  assert.deepEqual(feedbackTiming(run, inputs, states),
    {seq: 3, sendToFrame: 3, queue: 7, step: 2, transport: 4, arrivalToDisplay: 6});
  states[0].players[0].ack++;
  assert.equal(feedbackTiming(run, inputs, states), null);
});

test('cadence counts intervals, preserves missed presses and rejects a wider tail at equal mean', () => {
  const result = cadence([5, 85, 185], [0, 80, 130, 180]);
  assert.deepEqual(result, { count: 3, samples: 2, mean: 90, p5: 80, p50: 80, p95: 100, max: 100,
    rate: 1000 / 90, first: [5, 5, null, 5] });
  const full = { ...result, count: 30 };
  assert.ok(cadencePass(full, full));
  for (const change of [{ mean: 91 }, { p5: 79 }, { p95: 101 }, { count: 29 }]) {
    assert.ok(!cadencePass(full, { ...full, ...change }));
  }
  // One frame of slack: the magazine may end one frame late, never more.
  assert.ok(cadencePass(full, { ...full, mean: 90 + 6.8 / 29, p95: 106.8 }, 6.9));
  for (const change of [{ mean: 90 + 7 / 29 }, { p95: 107 }, { p5: 72 }]) {
    assert.ok(!cadencePass(full, { ...full, ...change }, 6.9));
  }
  assert.equal(cadence([], [1]).rate, null);
});

test('observer releases a shot once, after transport and the render buffer', () => {
  const states = Array.from({ length: 12 }, (_, i) => ({
    at: i * 1000 / 60, clock: i / 60, shots: i === 3 ? [{ shooter: 'owner' }] : [],
  }));
  const frames = Array.from({ length: 160 }, (_, renderStarted) => ({ renderStarted }));
  const shots = observeShots(states, frames, 25);
  assert.equal(shots.length, 1);
  assert.ok(shots[0].at >= 125 && shots[0].at <= 126);
});

test('cover needs a crossing and a positive control, and gates count and latest decision separately', () => {
  const baseline = { crossings: 32, hits: 15, late: 1, latest: 10 };
  assert.ok(coverPass(baseline, baseline));
  for (const change of [{ hits: 0 }, { crossings: 0 }, { late: 2 }, { latest: 11 }]) {
    assert.ok(!coverPass(baseline, { ...baseline, ...change }));
  }
});

const local = {
  entry: { passed: true, entryMs: 10, maxMs: 15, newPrograms: 0 }, firstShot: { passed: true, firstShotMs: 10 }, shotOnPress: true,
  steady: { samples: 100, p50: 10, p95: 20 }, moveMs: 9, turnMs: 8, hitMs: 0,
  botMs: { samples: 100, p95: 0, mismatches: 0 },
  cameraStalls: 0, motionStalls: 0, modelStalls: 0, starvation: 0, extrapolation: 0,
};
const host = { ...local, moveMs: 15.9, turnMs: 18, hitMs: 25, botMs: { ...local.botMs, p95: 25 },
  steady: { samples: 60, p50: 11, p95: 22 }, reference: { starvation: 0, extrapolation: 0 } };

test('host parity includes the boundary and rejects a missing or slower measurement on either path', () => {
  assert.deepEqual(compareParity(local, host), { passed: true, failures: [] });
  for (const change of [
    { entry: { passed: false } }, { entry: { passed: true, newPrograms: 1 } },
    { firstShot: { passed: false } }, { shotOnPress: false },
    { moveMs: null }, { moveMs: 15.91 }, { turnMs: 18.01 }, { hitMs: 25.01 }, { hitMs: null },
    { steady: { ...host.steady, p50: 11.01 } }, { steady: { ...host.steady, p95: 22.01 } },
    { botMs: { ...host.botMs, p95: 25.01 } }, { botMs: { ...host.botMs, samples: 59 } },
    { botMs: { ...host.botMs, mismatches: 1 } }, { modelStalls: null }, { cameraStalls: .011 },
    { motionStalls: .011 }, { starvation: .001 }, { extrapolation: .001 }, { reference: null },
  ]) assert.equal(compareParity(local, { ...host, ...change }).passed, false, JSON.stringify(change));
  assert.equal(compareParity({ ...local, hitMs: null }, host).passed, false);
  assert.equal(compareParity({ ...local, firstShot: { passed: false } }, host).passed, false);
});

test('model delay uses the rendered position and the actual server interval, excludes respawns and detects a frozen rig', () => {
  const states = [0, 1, 2].map(i => ({ clock: i / 60,
    bot: { clock: i / 60, at: 30 + 12 * i, x: i, z: 0, life: i === 2 ? 1 : 0 } }));
  const frame = { renderStarted: 56, remoteClock: .5 / 60, remote: { bot: [.5, 0, 0] }, remoteLife: { bot: 0 } };
  const result = botAge([frame, { ...frame, remoteClock: 1 / 60 }, { ...frame, remoteClock: 2 / 60 }], states, ['bot']);
  assert.equal(result.samples, 1);
  assert.equal(result.p95, 20);
  assert.equal(result.mismatches, 1);
});
