export const intervals = times => times.slice(1).map((at, i) => at - times[i]);

// Allow one extra steady game interval with jitter margin. This corresponds to one missed
// display refresh only when the game runs in sync with the display at its full refresh rate.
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

// Stop before the first shot's interval. A zero-delay shot can leave only the entry call.
// Each blockingMs sample covers a whole uninterrupted call. Compare separate stalls by
// maximum, since summing across presentation opportunities would invent a longer stall.
// The shader gate still covers the entire match.
export function entryFrameTiming(frames, { windowMs = 1000, blockingMs = [] } = {}) {
  if (frames.length < 2) return { passed: false };
  const openedAt = frames[0].t, all = spans(frames);
  const shot = frames.findIndex(frame => frame.shotTiming);
  const opening = all.filter((span, i) => span.from <= openedAt + windowMs && (shot < 0 || i < shot)).map(span => span.ms);
  const steadyP50Ms = steadyMedian(all.filter((span, i) => span.from > openedAt + windowMs && i !== shot).map(span => span.ms));
  const blocking = (blockingMs ?? []).filter(Number.isFinite);
  const entryMs = opening[0] ?? null;
  const maxMs = opening.length || blocking.length ? Math.max(...opening, ...blocking) : null;
  const newPrograms = frames.reduce((sum, frame) => sum + (frame.newPrograms ?? 0), 0);
  const limitMs = frameHitchLimitMs(steadyP50Ms);
  return { entryMs, maxMs, slowestAt: opening.indexOf(maxMs), blockingMs: blocking, steadyP50Ms, limitMs, newPrograms,
    passed: limitMs !== null && Number.isFinite(maxMs) && maxMs <= limitMs && newPrograms === 0 };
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
