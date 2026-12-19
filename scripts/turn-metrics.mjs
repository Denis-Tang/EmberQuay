// The work done by frame i can delay frame i+1. Form intervals before splitting
// the windows, including the last moving frame and the first 200 ms at rest.
import { TURN_DIRECTIONS } from '../src/perf-probe.js';
import { frameHitchLimitMs, timingDistribution } from './lan-timing-metrics.mjs';

export function turnMetrics({ frames, gpu }, motion) {
  const last = frames.findIndex(f => f.phase === 'turn' && f.turn?.done);
  if (last < 0) throw Error('turn sequence incomplete');
  const match = frames.slice(0, last + 1).filter(f => f.phase === 'turn');
  const first = match[0];
  const sections = new Map();
  for (const s of gpu.samples) {
    if (s.phase !== 'turn') continue;
    if (!sections.has(s.frame)) sections.set(s.frame, {});
    sections.get(s.frame)[s.name] = s.ms;
  }
  const steps = TURN_DIRECTIONS.map(() => 0), approaches = [];
  const rows = [];
  let expected = first.yaw;
  for (const [i, f] of match.entries()) {
    const { index, delta, segment } = f.turn;
    expected += delta;
    const error = f.yaw - expected;
    if (!f.playing || (motion === 'still' && !(Math.hypot(f.x - first.x, f.z - first.z) < .001)) ||
        !(Math.abs(Math.atan2(Math.sin(error), Math.cos(error))) < 1e-5)) {
      throw Error(`camera did not follow turn at frame ${i}`);
    }
    if (segment === 'turn') {
      if (!steps[index - 1]) approaches.push(rows.at(-1)?.speed);
      steps[index - 1] += delta;
    }
    if (i === match.length - 1) break;
    const ms = match[i + 1].t - f.t;
    if (!(ms > 0)) throw Error('non-increasing turn timestamps');
    const passes = sections.get(f.gpuFrame);
    // The viewmodel closes this unscoped frame. Never count a partial query
    // tail as a cheap frame, or substitute zero when timings are unavailable.
    const gpuMs = passes?.world != null && passes?.viewmodel != null
      ? Object.values(passes).reduce((sum, v) => sum + v, 0) : null;
    // Position is the result of this tick. Project its actual displacement
    // onto the new heading, including any slide along a collision surface.
    const prev = match[i - 1] ?? f, dx = f.x - prev.x, dz = f.z - prev.z;
    const sin = Math.sin(f.yaw), cos = Math.cos(f.yaw);
    const speed = Math.hypot(f.vx, f.vz), forward = -f.vx * sin - f.vz * cos;
    const backward = Math.max(0, dx * sin + dz * cos), sideways = dx * cos - dz * sin;
    rows.push({ frame: f.gpuFrame, index, segment, speed, forward, backward, sideways,
      travel: Math.hypot(dx, dz), sprint: f.sprint,
      ms, cpuMs: f.cpuMs, tickMs: f.tickMs, renderMs: f.renderMs,
      gpuMs, passes, calls: f.calls, triangles: f.triangles, shadow: f.shadow, newPrograms: f.newPrograms, yaw: f.yaw });
  }
  if (!TURN_DIRECTIONS.every((d, i) => Math.abs(steps[i] - d * Math.PI) < 1e-5)) throw Error('missing 180° turn');

  const hold = rows.filter(r => r.segment === 'hold');
  const pace = { still: 0, walk: 5.35, sprint: 7.05 }[motion];
  // Don't mistake running into cover or a missing sprint binding for a successful approach.
  const slowApproaches = approaches.filter(speed => !(speed >= .9 * pace)).length;
  const blockedFrames = hold.filter(r => pace && !(r.speed >= .8 * pace && r.travel > 0)).length;
  const wrongGait = rows.filter(r => r.segment !== 'entry' && r.sprint !== (motion === 'sprint')).length;
  const motionOk = !slowApproaches && !blockedFrames && !wrongGait;
  const limitMs = frameHitchLimitMs(hold.length >= 60 ? timingDistribution(hold.map(r => r.ms)).p50 : null);
  function summarize(group) {
    const sorted = group.toSorted((a, b) => a.ms - b.ms);
    const dist = key => timingDistribution(group.map(r => r[key]).filter(Number.isFinite));
    return {
      intervalMs: { ...dist('ms'), p99: sorted[Math.ceil(.99 * sorted.length) - 1]?.ms ?? null },
      hitches: limitMs == null ? null : group.filter(r => r.ms > limitMs).length,
      overMs: Object.fromEntries([16.67, 33.33, 50, 100].map(ms => [ms, group.filter(r => r.ms > ms).length])),
      cpuMs: dist('cpuMs'), gpuMs: dist('gpuMs'), calls: dist('calls'), triangles: dist('triangles'),
      minSpeed: group.length ? Math.min(...group.map(r => r.speed)) : null,
      minForward: group.length ? Math.min(...group.map(r => r.forward)) : null,
      slowest: sorted.at(-1) ?? null,
    };
  }
  const moving = rows.filter(r => r.segment === 'turn');
  return {
    motion, motionOk, slowApproaches, blockedFrames, wrongGait, limitMs,
    newPrograms: match.reduce((n, f) => n + f.newPrograms, 0),
    hold: summarize(hold), turn: summarize(moving), after: summarize(rows.filter(r => r.segment === 'after')),
    perTurn: steps.map((step, i) => {
      const sweep = moving.filter(r => r.index === i + 1);
      const after = rows.filter(r => r.index === i + 1 && r.segment === 'after');
      return { index: i + 1, degrees: step * 180 / Math.PI, approachSpeed: approaches[i],
        backwardCm: 100 * sweep.reduce((sum, r) => sum + r.backward, 0),
        afterBackwardCm: 100 * after.reduce((sum, r) => sum + r.backward, 0),
        afterSideCm: 100 * after.reduce((sum, r) => sum + r.sideways, 0),
        ...summarize(sweep) };
    }),
  };
}
