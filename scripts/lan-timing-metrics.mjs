export const intervals = times => times.slice(1).map((at, i) => at - times[i]);

export function timingDistribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const percentile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
  return { samples: sorted.length, p50: percentile(.5), p95: percentile(.95), max: sorted.at(-1) ?? null };
}

export function formatTiming({ samples, p50, p95, max }) {
  return `p50 ${p50?.toFixed(2) ?? 'n/a'}, p95 ${p95?.toFixed(2) ?? 'n/a'}, max ${max?.toFixed(2) ?? 'n/a'} ms (n=${samples})`;
}

export function openingFrameTiming(frames) {
  const first = frames.findIndex(frame => frame.shotTiming);
  if (first < 0) return { passed: false, frames: [] };
  const openedAt = frames[first].t;
  const steady = frames.filter(frame => frame.t >= openedAt + 400);
  const steadyP50Ms = timingDistribution(intervals(steady.map(frame => frame.t))).p50;
  // A slow render in the firing callback delays the next rAF timestamp.
  const firstShotMs = frames[first + 1] ? frames[first + 1].t - openedAt : null;
  const limitMs = steadyP50Ms === null ? null : Math.min(2 * steadyP50Ms, 25);
  return { firstShotMs, steadyP50Ms, limitMs,
    passed: firstShotMs !== null && limitMs !== null && firstShotMs <= limitMs,
    frames: frames.slice(Math.max(0, first - 3), first + 4).map((frame, i) => ({
      frame: Math.max(0, first - 3) + i - first, atMs: frame.t - openedAt,
      tickMs: frame.tickMs, renderMs: frame.renderMs, newPrograms: frame.newPrograms, shot: frame.shotTiming,
    })),
  };
}
