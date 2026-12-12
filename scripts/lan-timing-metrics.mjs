export const intervals = times => times.slice(1).map((at, i) => at - times[i]);

// A hitch budget of one missed display refresh. Under vsync a frame that misses once lands at two
// refresh periods (13.9 ms at 144 Hz), so a bound of exactly 2x the median sits on that value and
// timing jitter decides the verdict. 2.5x lies between one and two missed refreshes: it still
// fails any stall of two or more frames (the original first-shot and entry hitches were 8-27
// frames), and is capped at 25 ms for slow displays.
export const frameHitchLimitMs = steadyP50Ms => steadyP50Ms === null ? null : Math.min(2.5 * steadyP50Ms, 25);

export function timingDistribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const percentile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
  return { samples: sorted.length, p50: percentile(.5), p95: percentile(.95), max: sorted.at(-1) ?? null };
}

export function formatTiming({ samples, p50, p95, max }) {
  return `p50 ${p50?.toFixed(2) ?? 'n/a'}, p95 ${p95?.toFixed(2) ?? 'n/a'}, max ${max?.toFixed(2) ?? 'n/a'} ms (n=${samples})`;
}

// Match entry: the first frame interval after the menu gives way, and the slowest interval in the
// first second, against the same one-missed-frame budget as the first shot (frameHitchLimitMs). `newPrograms` counts shader programs linked after entry; the load-time warmup
// is meant to leave none.
export function entryFrameTiming(frames, windowMs = 1000) {
  if (frames.length < 2) return { passed: false };
  const openedAt = frames[0].t;
  const steadyP50Ms = timingDistribution(intervals(frames.filter(frame => frame.t >= openedAt + windowMs).map(frame => frame.t))).p50;
  const opening = intervals(frames.filter(frame => frame.t <= openedAt + windowMs).map(frame => frame.t));
  const entryMs = opening[0] ?? null, maxMs = opening.length ? Math.max(...opening) : null;
  const newPrograms = frames.reduce((sum, frame) => sum + (frame.newPrograms ?? 0), 0);
  const limitMs = frameHitchLimitMs(steadyP50Ms);
  return { entryMs, maxMs, slowestAt: opening.indexOf(maxMs), steadyP50Ms, limitMs, newPrograms,
    passed: limitMs !== null && entryMs !== null && entryMs <= limitMs && maxMs <= limitMs && newPrograms === 0 };
}

export function openingFrameTiming(frames) {
  const first = frames.findIndex(frame => frame.shotTiming);
  if (first < 0) return { passed: false, frames: [] };
  const openedAt = frames[first].t;
  const steady = frames.filter(frame => frame.t >= openedAt + 400);
  const steadyP50Ms = timingDistribution(intervals(steady.map(frame => frame.t))).p50;
  // A slow render in the firing callback delays the next rAF timestamp.
  const firstShotMs = frames[first + 1] ? frames[first + 1].t - openedAt : null;
  const limitMs = frameHitchLimitMs(steadyP50Ms);
  return { firstShotMs, steadyP50Ms, limitMs,
    passed: firstShotMs !== null && limitMs !== null && firstShotMs <= limitMs,
    frames: frames.slice(Math.max(0, first - 3), first + 4).map((frame, i) => ({
      frame: Math.max(0, first - 3) + i - first, atMs: frame.t - openedAt,
      tickMs: frame.tickMs, renderMs: frame.renderMs, newPrograms: frame.newPrograms, shot: frame.shotTiming,
    })),
  };
}
