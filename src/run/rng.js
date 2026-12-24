// Deterministic, JSON-serializable independent PRNG streams for Expedition.
// Never reads Math.random or system clocks.

function mixSeed(seed, salt) {
  let n = ((Math.trunc(Number(seed) || 0) ^ salt) >>> 0) || 1;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d) >>> 0;
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) || 1;
}

export function createRngState(seed = 42) {
  const base = Number.isFinite(seed) ? Math.trunc(seed) : 42;
  return {
    route: mixSeed(base, 0x9e3779b9),
    perk: mixSeed(base, 0x85ebca6b),
    enemy: mixSeed(base, 0xc2b2ae35),
    story: mixSeed(base, 0x27d4eb2f),
  };
}

export function nextFloat(rngState, stream) {
  let state = (rngState[stream] >>> 0);
  state = (state + 0x6d2b79f5) >>> 0;
  let n = Math.imul(state ^ (state >>> 15), state | 1);
  n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
  const value = ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  return {
    value,
    rng: { ...rngState, [stream]: state },
  };
}

export function nextInt(rngState, stream, maxExclusive) {
  const { value, rng } = nextFloat(rngState, stream);
  const index = maxExclusive > 0 ? Math.min(maxExclusive - 1, Math.floor(value * maxExclusive)) : 0;
  return { value: index, rng };
}

export function pickWeighted(rngState, stream, items) {
  if (!items.length) return { item: null, rng: rngState };
  let total = 0;
  for (const entry of items) total += Math.max(0, entry.weight);
  const { value, rng } = nextFloat(rngState, stream);
  if (!(total > 0)) {
    const idx = Math.min(items.length - 1, Math.floor(value * items.length));
    return { item: items[idx].item, rng };
  }
  let cursor = value * total;
  for (const entry of items) {
    cursor -= Math.max(0, entry.weight);
    if (cursor < 0) return { item: entry.item, rng };
  }
  return { item: items[items.length - 1].item, rng };
}
