import { SUBSTEP } from '../src/lan-movement.js';
import { intervals as timingIntervals, openingFrameTiming, timingDistribution } from './lan-timing-metrics.mjs';

export const viewport = { width: 800, height: 450 };
// At 144 Hz the 60 Hz input accumulator sends every 2 or 3 frames. The room can
// wait up to 3 / 144 s (20.83 ms) for the other seat, leaving ~4.17 ms for processing.
export const ackP95LimitMs = 25;
// Missing ACKs must consume substantially less than the 5% tail outside p95.
export const ackCoverageLimit = .99;
export const stepEpsilonMeters = 1e-5;
export const stallShareLimit = .01;
// Motion is due only when it would be visible: 0.072 m/s (0.5 mm per 144 Hz frame, 1.3% of a walk).
export const perceptibleSpeed = .072;

// A stall is a frame pair where motion was due but the view did not move. `due` must come from the
// simulation itself, not velocity: a blocked actor keeps its velocity while collision pins it in place.
// Simulated displacement counts only at a perceptible rate, so the last sub-millimetre of a stop
// that a correction absorbs is not a stall, while any visible freeze at walking speed still is.
function stalls(frames, life, stalled, due = () => true) {
  let expectedMovingFrames = 0, stalledFrames = 0, run = 0, longestStallFrames = 0;
  let longestStall = null;
  for (let i = 1; i < frames.length; i++) {
    const previous = frames[i - 1], current = frames[i];
    const lifeNow = life(current);
    if (lifeNow == null || life(previous) !== lifeNow || !due(current, previous)) {
      run = 0;
      continue;
    }
    expectedMovingFrames++;
    if (!stalled(previous, current)) {
      run = 0;
      continue;
    }
    stalledFrames++;
    if (++run > longestStallFrames) {
      longestStallFrames = run;
      longestStall = { from: frames[i - run].t, through: current.t };
    }
  }
  return { expectedMovingFrames, stalledFrames, longestStallFrames, longestStall,
    stallShare: expectedMovingFrames ? stalledFrames / expectedMovingFrames : null };
}
const heldStill = position => (previous, current) => {
  const before = position(previous), after = position(current);
  return !before || !after || Math.hypot(after[0] - before[0], after[2] - before[2]) <= stepEpsilonMeters;
};
const starved = (previous, current) => current.remoteMode === 'starved' || current.remoteMode === 'oldest';

// A sees the latest server step. B samples a fractional clock inside a server step.
// Both clocks are in simulation seconds, independent of FPS, arrival jitter and playout delay.
function moving(states, clock, life) {
  let i = 1;
  return frame => {
    const at = clock(frame);
    while (i < states.length && states[i].clock < at) i++;
    const a = states[i - 1], b = states[i];
    return b && at > a.clock && a.life === life(frame) && b.life === a.life &&
      Math.hypot(b.x - a.x, b.z - a.z) >= perceptibleSpeed * (b.clock - a.clock);
  };
}

export function motionMetrics(aFrames, bFrames, states, id) {
  const local = f => f.life, remote = f => f.remoteLife[id];
  const cameraHeld = heldStill(f => f.cam);
  // predictedStep is the displacement of the latest 60 Hz prediction step, not of the frame.
  const visible = f => f.predictedStep >= perceptibleSpeed * SUBSTEP;
  const A = stalls(aFrames, local, cameraHeld, visible);
  const B = stalls(bFrames, remote, starved);
  A.motion = stalls(aFrames, local, (prev, f) => !visible(f) || cameraHeld(prev, f),
    moving(states, f => f.serverClock, local));
  B.motion = stalls(bFrames, remote, heldStill(f => f.remote[id]), moving(states, f => f.remoteClock, remote));
  // Keep the original denominators; idle frames must not dilute a motion stall or vice versa.
  for (const m of [A, B]) {
    m.passed = [m, m.motion].every(s => s.stallShare !== null && s.stallShare <= stallShareLimit);
  }
  return { A, B };
}

// The server drops a dead player's inputs without advancing its ACK (server/match.mjs input()),
// so an input sent while dead is first covered by the ACK after respawn, seconds later. Such
// inputs, and those sent within DEATH_MARGIN_MS of a death, are excluded from latency and coverage
// but still retire in sequence. `frames` carry `t` and `life` (null while dead or staged).
const DEATH_MARGIN_MS = 50;
export function liveInputFilter(frames) {
  if (!frames?.length) return () => true;
  const lifeAt = at => {
    let lo = 0, hi = frames.length - 1;
    if (at < frames[0].t) return undefined;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= at) lo = mid; else hi = mid - 1; }
    return frames[lo].life;
  };
  return at => { const life = lifeAt(at); return life != null && lifeAt(at + DEATH_MARGIN_MS) === life; };
}

export function networkMetrics({ sent, incoming }, start, end, live = () => true) {
  const included = incoming.filter(({ at }) => at >= start && at < end);
  const arrivals = included.filter(({ tick }) => tick !== undefined).map(({ at }) => at);
  const inputs = sent.filter(([, at]) => at >= start && at < end).map(([seq, at]) => [seq, at, live(at)]);
  const counted = inputs.filter(([, , alive]) => alive);
  const coverageInputs = counted.filter(([, at]) => at <= end - ackP95LimitMs).length;
  const acknowledgements = [];
  // Sent sequences increase on this socket. A cumulative ACK retires a prefix exactly once.
  let next = 0, confirmed = 0, covered = 0;
  for (const { at, ack } of included) {
    if (!Number.isSafeInteger(ack)) continue;
    while (next < inputs.length && inputs[next][0] <= ack && inputs[next][1] <= at) {
      const [, sentAt, alive] = inputs[next++];
      if (!alive) continue;
      acknowledgements.push(at - sentAt);
      confirmed++;
      if (sentAt <= end - ackP95LimitMs) covered++;
    }
  }
  const inputToAckMs = timingDistribution(acknowledgements);
  const ackCoverage = coverageInputs ? covered / coverageInputs : null;
  return {
    stateArrivalMs: timingDistribution(timingIntervals(arrivals)),
    inputToAckMs, sentInputs: inputs.length, deadInputs: inputs.length - counted.length,
    unconfirmedInputs: counted.length - confirmed, coverageInputs, ackCoverage,
    passed: inputToAckMs.samples > 0 && inputToAckMs.p95 <= ackP95LimitMs &&
      ackCoverage !== null && ackCoverage >= ackCoverageLimit,
    downlinkBytesPerSecond: included.reduce((sum, packet) => sum + packet.bytes, 0) * 1000 / (end - start),
  };
}

export function fireMetrics(frames, end) {
  const press = frames.findIndex(frame => frame.fire);
  const release = frames.findIndex((frame, i) => i > press && !frame.fire);
  const fromPress = press < 0 ? [] : frames.slice(press);
  const held = release < 0 ? fromPress : frames.slice(press, release);
  const premature = frames.slice(0, press).some(f => f.modelFires || f.predictedShots || f.rounds.length);
  const predicted = fromPress.reduce((sum, frame) => sum + frame.predictedShots, 0);
  const modelFires = fromPress.reduce((sum, frame) => sum + frame.modelFires, 0);
  const first = held.findIndex(frame => frame.predictedShots > 0);
  const firstModelFire = held.findIndex(frame => frame.modelFires > 0);
  const muzzles = fromPress.flatMap(frame => frame.muzzles);
  const rounds = fromPress.flatMap((frame, index) => frame.rounds.map(round => [index, ...round]));
  const roundKey = ([, , seq, shotIndex, pressSeq, pressShot]) =>
    Number.isSafeInteger(pressSeq) && Number.isSafeInteger(pressShot) ?
      `rifle:${pressSeq}:${pressShot}` : `${seq}:${shotIndex}`;
  const confirmed = rounds.filter(([, phase]) => phase === 'confirmed');
  const fallback = rounds.filter(([, phase]) => phase === 'fallback').length;
  const presentations = rounds.filter(([, phase]) => phase !== 'confirmed');
  const shown = new Set(presentations.map(roundKey));
  const server = new Set(confirmed.map(roundKey));
  const unmatched = presentations.filter(r => !server.has(roundKey(r)) &&
    (fromPress[r[0]].t <= end - ackP95LimitMs || fromPress[r[0]].t >= end)).map(roundKey);
  const oncePerRound = !premature && shown.size === presentations.length && shown.size === predicted + fallback &&
    modelFires === shown.size && confirmed.length > 0 && confirmed.length === server.size &&
    confirmed.every(round => shown.has(roundKey(round))) && unmatched.length === 0;
  const inMuzzleRegion = ([x, y]) => x > viewport.width / 2 && y > viewport.height / 2 &&
    x < viewport.width && y < viewport.height && Math.hypot(x - viewport.width / 2, y - viewport.height / 2) > 20;
  const timing = openingFrameTiming(frames);
  return { pressed: press >= 0, predicted, modelFires, fallback, confirmed: confirmed.length, oncePerRound, timing,
    first, firstModelFire, muzzles, rounds, premature, unmatched,
    passed: first === 0 && firstModelFire === 0 && oncePerRound && timing.passed && fallback === 0 &&
      muzzles.length > 0 && muzzles.every(inMuzzleRegion) };
}
