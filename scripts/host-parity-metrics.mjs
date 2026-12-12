import { createSnapshotBuffer, lanInterpolationOptions } from '../src/lan-interp.js';
import { entryFrameTiming, openingFrameTiming, intervals, timingDistribution } from './lan-timing-metrics.mjs';
import { ackP95LimitMs, motionMetrics, perceptibleSpeed, stallShareLimit, stepEpsilonMeters } from './lan-smooth-metrics.mjs';

// Replay the same socket deliveries and render instants with the friend buffer.
// This keeps the non-increase check paired even when the host misses a timer.
function referenceModes({ arrivals, samples }) {
  const buffer = createSnapshotBuffer(lanInterpolationOptions(60));
  let next = 0;
  return samples.map(({ at, received }) => {
    while (next < received) {
      const { tick, clock, at } = arrivals[next++];
      buffer.push({ tick, clock, at, players: [] }, at);
    }
    return buffer.sample(at).mode;
  });
}

function share(rows) {
  const count = rows.reduce((n, row) => n + row.expectedMovingFrames, 0);
  return count ? rows.reduce((n, row) => n + row.stalledFrames, 0) / count : null;
}

function remoteMetrics(frames, states, ids) {
  const stats = ids.map(id => motionMetrics([], frames, states.map(s => s[id]), id).B);
  return { starvation: share(stats), modelStalls: share(stats.map(b => b.motion)),
    extrapolation: frames.filter(f => f.remoteMode === 'extrap').length / frames.length };
}

// Check actual model roots against authoritative movement. For a moving segment,
// recover the fraction displayed by projecting the model onto the simulation path.
// Use the server's wall timestamps, including early input-driven steps.
export function botAge(frames, states, ids) {
  const ages = [];
  let next = 1, mismatches = 0;
  for (const f of frames) {
    while (next < states.length && states[next].clock < f.remoteClock) next++;
    if (!states[next] || !Number.isFinite(f.remoteClock) || f.remoteMode === 'extrap' || f.remoteMode === 'starved') continue;
    for (const id of ids) {
      const a = states[next - 1][id], b = states[next][id], pos = f.remote[id];
      if (b.life == null || a.life !== b.life || b.life !== f.remoteLife[id]) continue;
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
      if (length < perceptibleSpeed * (b.clock - a.clock)) continue;
      const u = (f.remoteClock - a.clock) / (b.clock - a.clock);
      if (!pos || Math.hypot(pos[0] - a.x - u * dx, pos[2] - a.z - u * dz) > stepEpsilonMeters) {
        mismatches++;
        continue;
      }
      const shown = ((pos[0] - a.x) * dx + (pos[2] - a.z) * dz) / (length * length);
      ages.push(f.renderStarted - (a.at + Math.min(1, Math.max(0, shown)) * (b.at - a.at)));
    }
  }
  return { ...timingDistribution(ages), mismatches };
}

export function summarize(raw, server) {
  const { frames, move, hit, blockingMs, arrivals, origin } = raw;
  const steady = frames.filter(f => f.t >= frames[0].t + 2000);
  const ids = Object.keys(steady[0].remoteLife);
  if (ids.length !== 6 || steady.some(f => Object.keys(f.remoteLife).length !== 6)) throw Error('Expected six bots');
  const states = server ? server.map(({ clock, at, players }) => {
    const row = { clock };
    for (const p of players) row[p.kind === 'bot' ? p.id : 'self'] =
      { clock, at: at - origin, x: p.x, z: p.z, life: p.alive && !p.staged ? p.deaths : null };
    return row;
  }) : frames.map(f => {
    const pose = ([x, z], life) => ({ clock: f.serverClock, at: f.renderStarted, x, z, life });
    return { clock: f.serverClock, self: pose(f.position, f.life),
      ...Object.fromEntries(ids.map(id => [id, pose(f.local[id], f.remoteLife[id])])) };
  });
  const { A } = motionMetrics(steady, [], states.map(s => s.self), 'self');
  const modes = server && referenceModes(raw);
  const reference = modes && remoteMetrics(steady.map(f => ({ ...f, remoteMode: modes[f.sample] })), states, ids);
  const start = frames[move?.index];
  function response(changed) {
    const response = start && frames.slice(move.index + 1).find(f => f.life === start.life && changed(f));
    return response && response.done - move.at < 200 ? response.done - move.at : null;
  }
  const fire = frames.find(f => f.shotTiming);
  return {
    entry: entryFrameTiming(frames, { blockingMs }), firstShot: openingFrameTiming(frames),
    steady: timingDistribution(intervals(steady.map(f => f.t))),
    moveMs: response(f => Math.hypot(f.cam[0] - start.cam[0], f.cam[2] - start.cam[2]) > stepEpsilonMeters),
    turnMs: response(f => Math.abs(f.yaw - start.yaw) > 1e-5),
    shotOnPress: Boolean(fire && frames.find(f => f.fire) === fire && fire.modelFires === 1 &&
      (!server || (fire.predictedShots === 1 && !frames.some(f => f.rounds.some(([phase]) => phase === 'fallback'))))),
    hitMs: hit != null && fire ? hit - fire.done : null,
    botMs: botAge(steady, states, ids), cameraStalls: A.stallShare, motionStalls: A.motion.stallShare,
    ...remoteMetrics(steady, states, ids), reference,
    arrivalMs: server && timingDistribution(intervals(arrivals.map(a => a.at))),
  };
}

export function compareParity(local, host) {
  const failures = [];
  const check = (label, ok) => { if (!ok) failures.push(label); };
  const within = (value, limit) => Number.isFinite(value) && value >= 0 && value <= limit;
  for (const [path, m] of Object.entries({ local, host })) {
    check(path + '.entry', m.entry.passed && m.entry.newPrograms === 0);
    check(path + '.firstShot', m.firstShot.passed && m.shotOnPress);
    check(path + '.steady', m.steady.samples >= 60 && m.steady.p50 > 0 && m.steady.p95 >= m.steady.p50);
    check(path + '.botMs', m.botMs.samples >= 60 && !m.botMs.mismatches && within(m.botMs.p95, path === 'local' ? .001 : 25));
    for (const key of ['cameraStalls', 'motionStalls', 'modelStalls', 'starvation', 'extrapolation']) {
      check(path + '.' + key, within(m[key], stallShareLimit));
    }
  }
  const frame = local.steady.p50;
  for (const key of ['entryMs', 'maxMs']) check(key, within(host.entry[key], local.entry[key] + frame));
  check('firstShotMs', within(host.firstShot.firstShotMs, local.firstShot.firstShotMs + frame));
  for (const key of ['moveMs', 'turnMs', 'hitMs']) {
    // A hit waits for authority, then the next render opportunity.
    const extra = frame + (key === 'hitMs' ? ackP95LimitMs : 0);
    check(key, within(local[key], Infinity) && within(host[key], local[key] + extra));
  }
  for (const key of ['p50', 'p95']) check(key, host.steady[key] <= local.steady[key] * 1.10);
  for (const key of ['starvation', 'extrapolation']) {
    check(key + ' vs 50ms', Number.isFinite(host.reference?.[key]) && host[key] <= host.reference[key]);
  }
  return { passed: failures.length === 0, failures };
}
