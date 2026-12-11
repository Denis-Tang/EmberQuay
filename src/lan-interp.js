const OFFSET_WINDOW_MS = 2000;
const OFFSET_RESET_MS = 100;
// A 30 s Chromium trace with six BOT had 22.30 ms p95 arrival gaps.
// At 144 Hz, 50 ms was the shortest tested delay below 1% extrapolation with at least 99% moving samples.
export const LAN_INTERPOLATION_DELAY_MS = 50;
const LEGACY_TICK_RATE = 30;
const LEGACY_DELAY_MS = 67;
const mix = (a, b, t) => a + (b-a)*t;

export function lanInterpolationOptions(tickRate) {
  const rate = Number.isFinite(tickRate) && tickRate > 0 ? tickRate : LEGACY_TICK_RATE;
  return {tickMs: 1000/rate, delayMs: rate === LEGACY_TICK_RATE ? LEGACY_DELAY_MS : LAN_INTERPOLATION_DELAY_MS};
}

export function createSnapshotBuffer({tickMs = 1000/LEGACY_TICK_RATE, delayMs = LEGACY_DELAY_MS, capacity = 16} = {}) {
  if (!Number.isFinite(tickMs) || tickMs <= 0 || !Number.isFinite(delayMs) || delayMs < 0 ||
      !Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError('Invalid snapshot buffer options');

  const snapshots = [], offsets = [];
  let matchId, offset, lastSampleAt;

  function push(state, receivedAt) {
    const {matchId: id, tick, players, clock} = state;
    if (matchId !== id) {
      matchId = id;
      snapshots.length = offsets.length = 0;
      offset = lastSampleAt = undefined;
    }
    if (snapshots.length && tick <= snapshots.at(-1).tick) return;
    snapshots.push({tick, players, clock: Number.isFinite(clock) ? clock : undefined,
      byId: new Map(players.map(p => [p.id, p]))});
    if (snapshots.length > capacity) snapshots.shift();

    const arrivalOffset = receivedAt-tick*tickMs;
    // A host stall can shift the wall clock without advancing simulation ticks.
    if (offset === undefined || Math.abs(arrivalOffset-offset) > OFFSET_RESET_MS) {
      offsets.length = 0;
      offset = arrivalOffset;
    }
    // A newer minimum expires later, so older estimates above it can be dropped.
    while (offsets.length && offsets[0].receivedAt < receivedAt-OFFSET_WINDOW_MS) offsets.shift();
    while (offsets.length && offsets.at(-1).value >= arrivalOffset) offsets.pop();
    offsets.push({receivedAt, value: arrivalOffset});
  }

  function sample(now) {
    // `mode` reports buffer health: interp; oldest (render time precedes the buffer); extrap (at most one
    // tick past the newest snapshot); starved (extrapolation exhausted, remote actors hold still).
    if (!snapshots.length) return {players: [], clock: undefined, tick: -Infinity, mode: 'starved'};
    // Limit slew by frame time as well as call count to keep render time advancing.
    const slew = Math.min(1, Math.max(0, now-(lastSampleAt ?? now))*.12);
    offset += Math.max(-slew, Math.min(slew, offsets[0].value-offset));
    lastSampleAt = now;
    const tick = (now-offset-delayMs)/tickMs;
    const oldest = snapshots[0];
    if (tick <= oldest.tick) return {players: oldest.players, clock: oldest.clock, tick: oldest.tick, mode: 'oldest'};

    for (let i = 1; i < snapshots.length; i++) {
      const newer = snapshots[i];
      if (tick > newer.tick) continue;
      const older = snapshots[i-1], t = (tick-older.tick)/(newer.tick-older.tick);
      const clock = t === 1 ? newer.clock : older.clock === undefined || newer.clock === undefined
        ? undefined : mix(older.clock, newer.clock, t);
      const players = newer.players.map(p => {
        const q = older.byId.get(p.id);
        if (!q) return p;
        if (p.staged !== q.staged || p.alive !== q.alive || p.deaths !== q.deaths || Math.hypot(p.x-q.x, p.y-q.y, p.z-q.z) > 3) return t === 1 ? p : q;
        const turn = Math.atan2(Math.sin(p.yaw-q.yaw), Math.cos(p.yaw-q.yaw));
        return {...p, x: mix(q.x, p.x, t), y: mix(q.y, p.y, t), z: mix(q.z, p.z, t),
          pitch: mix(q.pitch, p.pitch, t), crouch: mix(q.crouch, p.crouch, t), yaw: q.yaw+turn*t};
      });
      return {players, clock, tick, mode: 'interp'};
    }

    const newest = snapshots.at(-1), dt = Math.min(tick-newest.tick, 1)*tickMs/1000;
    return {players: newest.players.map(p => ({...p, x: p.x+(p.vx??0)*dt, y: p.y+(p.vy??0)*dt, z: p.z+(p.vz??0)*dt})),
      clock: newest.clock === undefined ? undefined : newest.clock+dt, tick: Math.min(tick, newest.tick+1),
      mode: tick-newest.tick > 1 ? 'starved' : 'extrap'};
  }

  return {push, sample};
}
