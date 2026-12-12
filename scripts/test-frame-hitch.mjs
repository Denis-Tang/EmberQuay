// Pure-logic check of the browser frame-hitch gates (bench:gpu entry, verify:lan-smooth first shot).
// Run: node --test scripts/test-frame-hitch.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBenchTrigger, createProgramCounter, startBenchMatch } from '../src/perf-probe.js';
import { entryFrameTiming, frameHitchLimitMs, openingFrameTiming } from './lan-timing-metrics.mjs';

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
