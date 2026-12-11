import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createSnapshotBuffer, lanInterpolationOptions } from '../src/lan-interp.js';
import { intervals, formatTiming, timingDistribution } from './lan-timing-metrics.mjs';

const { source, tickRate, arrivals } = JSON.parse(readFileSync(new URL('./fixtures/lan-t2b-browser-arrivals.json', import.meta.url)));

function replay(options) {
  const buffer = createSnapshotBuffer(options);
  let next = 0, lastClock, previousX, pairs = 0, moved = 0, samples = 0, extrapolated = 0;
  for (let frame = 0; frame * 1000 / 144 <= arrivals.at(-1)[1]; frame++) {
    const now = frame * 1000 / 144;
    while (next < arrivals.length && arrivals[next][1] <= now) {
      const [tick] = arrivals[next];
      lastClock = (tick - arrivals[0][0]) / tickRate;
      buffer.push({ matchId: 'replay', tick, clock: lastClock,
        players: [{ id: 'remote', x: 5 * lastClock, y: 0, z: 0, vx: 5, yaw: 0, pitch: 0, crouch: 0 }],
      }, arrivals[next++][1]);
    }
    if (now < 500) continue;
    const { players: [player], clock } = buffer.sample(now);
    samples++;
    if (clock > lastClock + 1e-8) extrapolated++;
    if (previousX !== undefined) {
      pairs++;
      if (Math.abs(player.x - previousX) > 1e-5) moved++;
    }
    previousX = player.x;
  }
  return { moving: moved / pairs, extrapolation: extrapolated / samples };
}

const passes = ({ moving, extrapolation }) => moving >= .99 && extrapolation <= .01;
const format = result => `${(100 * result.moving).toFixed(2)}% moving, ${(100 * result.extrapolation).toFixed(2)}% extrapolated`;

test('144 Hz playback picks the shortest supported delay on measured Chromium arrivals', t => {
  assert.match(source, /^verify:lan-smooth, Chromium client /);
  assert.ok(arrivals.length >= 60 * 29, 'use the full 30-second browser capture');
  const options = lanInterpolationOptions(tickRate);
  const actual = replay(options);
  const candidates = [33, 50, 67].map(delayMs => {
    const result = replay({ tickMs: 1000 / tickRate, delayMs });
    t.diagnostic(`${delayMs} ms: ${format(result)}`);
    return { delayMs, ...result };
  });
  t.diagnostic(`Client: ${format(actual)}; trace ${tickRate} Hz, ${formatTiming(timingDistribution(intervals(arrivals.map(([, at]) => at))))}`);
  assert.equal(tickRate, 60, 'the trace must be captured with the new room cadence');
  assert.equal(options.tickMs, 1000 / tickRate);
  assert.ok(passes(actual), format(actual));
  assert.equal(options.delayMs, candidates.find(passes)?.delayMs);
});

test('servers without a tick rate use 30 Hz snapshot timestamps', () => {
  assert.deepEqual(lanInterpolationOptions(), { tickMs: 1000 / 30, delayMs: 67 });
});
