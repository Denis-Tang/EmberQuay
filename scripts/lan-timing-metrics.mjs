export const intervals = times => times.slice(1).map((at, i) => at - times[i]);

export function timingDistribution(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const percentile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
  return { samples: sorted.length, p50: percentile(.5), p95: percentile(.95), max: sorted.at(-1) ?? null };
}

export function formatTiming({ samples, p50, p95, max }) {
  return `p50 ${p50?.toFixed(2) ?? 'n/a'}, p95 ${p95?.toFixed(2) ?? 'n/a'}, max ${max?.toFixed(2) ?? 'n/a'} ms (n=${samples})`;
}
