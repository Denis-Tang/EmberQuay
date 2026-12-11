const OFFSET_WINDOW_MS = 2000;
const mix = (a, b, t) => a + (b-a)*t;

export function createSnapshotBuffer({tickMs = 1000/30, delayTicks = 2.5, capacity = 16} = {}) {
  if (!Number.isFinite(tickMs) || tickMs <= 0 || !Number.isFinite(delayTicks) || delayTicks < 0 ||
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
    if (offset === undefined || Math.abs(arrivalOffset-offset) > 3*tickMs) {
      offsets.length = 0;
      offset = arrivalOffset;
    }
    // A newer minimum expires later, so older estimates above it can be dropped.
    while (offsets.length && offsets[0].receivedAt < receivedAt-OFFSET_WINDOW_MS) offsets.shift();
    while (offsets.length && offsets.at(-1).value >= arrivalOffset) offsets.pop();
    offsets.push({receivedAt, value: arrivalOffset});
  }

  function sample(now) {
    if (!snapshots.length) return {players: [], clock: undefined};
    // Limit slew by frame time as well as call count to keep render time advancing.
    const slew = Math.min(1, Math.max(0, now-(lastSampleAt ?? now))*.12);
    offset += Math.max(-slew, Math.min(slew, offsets[0].value-offset));
    lastSampleAt = now;
    const tick = (now-offset)/tickMs-delayTicks;
    const oldest = snapshots[0];
    if (tick <= oldest.tick) return {players: oldest.players, clock: oldest.clock};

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
      return {players, clock};
    }

    const newest = snapshots.at(-1), dt = Math.min(tick-newest.tick, 1)*tickMs/1000;
    return {players: newest.players.map(p => ({...p, x: p.x+(p.vx??0)*dt, y: p.y+(p.vy??0)*dt, z: p.z+(p.vz??0)*dt})),
      clock: newest.clock === undefined ? undefined : newest.clock+dt};
  }

  return {push, sample};
}
