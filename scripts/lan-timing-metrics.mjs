export const intervals = times => times.slice(1).map((at, i) => at - times[i]);

// A hitch budget of one missed display refresh. Under vsync a frame that misses once lands at two
// refresh periods (13.9 ms at 144 Hz, 33.3 ms at 60 Hz), so a bound of exactly 2x the median sits
// on that value and timing jitter decides the verdict. 2.5x lies between one and two missed
// refreshes at any refresh rate: it still fails any stall of two or more frames (the original
// first-shot and entry hitches were 8-27 frames at 144 Hz).
export const frameHitchLimitMs = steadyP50Ms => steadyP50Ms === null ? null : 2.5 * steadyP50Ms;
// Fewer steady intervals than this give no trustworthy median, and the gate fails instead.
const MIN_STEADY_INTERVALS = 60;

export function timingDistribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const percentile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
  return { samples: sorted.length, p50: percentile(.5), p95: percentile(.95), max: sorted.at(-1) ?? null };
}

export function formatTiming({ samples, p50, p95, max }) {
  return `p50 ${p50?.toFixed(2) ?? 'n/a'}, p95 ${p95?.toFixed(2) ?? 'n/a'}, max ${max?.toFixed(2) ?? 'n/a'} ms (n=${samples})`;
}

// Frame intervals tagged with their start time, computed over the whole sequence first so a stall
// that straddles a window boundary is never split away.
const spans = frames => frames.slice(1).map((frame, i) => ({ from: frames[i].t, ms: frame.t - frames[i].t }));
const steadyMedian = values => values.length >= MIN_STEADY_INTERVALS ? timingDistribution(values).p50 : null;

// Match entry: the first frame interval after the menu gives way, the slowest interval that starts
// in the first second, and `blockingMs` (synchronous work the entry call ran before its first frame,
// which no frame interval shows), against the one-missed-refresh budget shared with the first shot.
// `newPrograms` counts shader programs linked from entry on; the load-time warmup leaves none.
export function entryFrameTiming(frames, { windowMs = 1000, blockingMs = [] } = {}) {
  if (frames.length < 2) return { passed: false };
  const openedAt = frames[0].t, all = spans(frames);
  const opening = all.filter(span => span.from <= openedAt + windowMs).map(span => span.ms);
  const steadyP50Ms = steadyMedian(all.filter(span => span.from > openedAt + windowMs).map(span => span.ms));
  const blocking = (blockingMs ?? []).filter(Number.isFinite);
  const entryMs = opening[0], maxMs = Math.max(...opening, ...blocking);
  const newPrograms = frames.reduce((sum, frame) => sum + (frame.newPrograms ?? 0), 0);
  const limitMs = frameHitchLimitMs(steadyP50Ms);
  return { entryMs, maxMs, slowestAt: opening.indexOf(maxMs), blockingMs: blocking, steadyP50Ms, limitMs, newPrograms,
    passed: limitMs !== null && entryMs <= limitMs && maxMs <= limitMs && newPrograms === 0 };
}

export function openingFrameTiming(frames) {
  const first = frames.findIndex(frame => frame.shotTiming);
  if (first < 0) return { passed: false, frames: [] };
  const openedAt = frames[first].t;
  const steadyP50Ms = steadyMedian(spans(frames).filter(span => span.from >= openedAt + 400).map(span => span.ms));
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
