// Pure-logic check of the browser frame-hitch gates (bench:gpu entry, verify:lan-smooth first shot).
// Run: node --test scripts/test-frame-hitch.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { entryFrameTiming, frameHitchLimitMs, openingFrameTiming } from './lan-timing-metrics.mjs';

const period = 1000 / 144;
// `stalls` maps a frame index to the number of refreshes that frame misses.
function frames(count, { stalls = {}, programs = {}, shotAt = -1 } = {}) {
  let t = 0;
  return Array.from({ length: count }, (_, i) => {
    const frame = { t, newPrograms: programs[i] ?? 0, shotTiming: i === shotAt ? { at: t } : undefined };
    t += period * (1 + (stalls[i] ?? 0));
    return frame;
  });
}

test('the hitch limit sits between one and two missed refreshes, capped at 25 ms', () => {
  const limit = frameHitchLimitMs(period);
  assert.ok(limit > 2 * period && limit < 3 * period);
  assert.equal(frameHitchLimitMs(1000 / 30), 25);
  assert.equal(frameHitchLimitMs(null), null);
});

test('match entry passes a smooth start and tolerates one missed refresh', () => {
  assert.equal(entryFrameTiming(frames(400)).passed, true);
  const one = entryFrameTiming(frames(400, { stalls: { 0: 1 } }));
  assert.ok(Math.abs(one.entryMs - 2 * period) < 1e-9);
  assert.equal(one.passed, true, 'a single missed refresh at entry is within budget');
});

test('match entry fails a long first frame, a two-frame stall inside the first second, or in-match shader links', () => {
  assert.equal(entryFrameTiming(frames(400, { stalls: { 0: 26 } })).passed, false, 'the pre-fix 187 ms entry');
  const late = entryFrameTiming(frames(400, { stalls: { 30: 2 } }));
  assert.equal(late.passed, false);
  assert.equal(late.slowestAt, 30);
  assert.equal(entryFrameTiming(frames(400, { stalls: { 300: 2 } })).passed, true, 'after the first second only programs count');
  assert.equal(entryFrameTiming(frames(400, { programs: { 250: 2 } })).passed, false);
  assert.equal(entryFrameTiming(frames(1)).passed, false);
});

test('first shot uses the same budget', () => {
  assert.equal(openingFrameTiming(frames(300, { shotAt: 20, stalls: { 20: 1 } })).passed, true);
  assert.equal(openingFrameTiming(frames(300, { shotAt: 20, stalls: { 20: 2 } })).passed, false);
  assert.equal(openingFrameTiming(frames(300)).passed, false, 'no shot recorded');
});
