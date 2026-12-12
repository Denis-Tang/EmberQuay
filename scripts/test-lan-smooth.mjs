import assert from 'node:assert/strict';
import { test } from 'node:test';
import { motionMetrics, networkMetrics, fireMetrics, liveInputFilter, perceptibleSpeed } from './lan-smooth-metrics.mjs';

function motion(change = () => {}) {
  const states = [], a = [], b = [];
  for (let i = 0; i < 100; i++) {
    const pos = [i, 0, 0];
    states.push({ clock: i, life: 0, x: i, z: 0 });
    a.push({ t: i, serverClock: i, life: 0, cam: pos, predictedStep: 1 });
    b.push({ t: i + 50, remoteClock: i, remoteLife: { A: 0 }, remote: { A: pos }, remoteMode: 'interp' });
  }
  change(a, b, states);
  return motionMetrics(a, b, states, 'A');
}

test('smooth: healthy interpolation cannot hide a frozen remote model', () => {
  const { B } = motion((a, b) => {
    for (const f of b) f.remote.A = [0, 0, 0];
  });
  assert.equal(B.passed, false);
  assert.equal(B.motion.stalledFrames, 99);
});

test('smooth: a stopped prediction cannot exclude its own stalled frames', () => {
  const { A } = motion(a => {
    for (const i of [10, 30, 50]) Object.assign(a[i], { predictedStep: 0, cam: a[i - 1].cam });
  });
  assert.equal(A.passed, false);
  assert.equal(A.motion.stalledFrames, 3);
});

test('smooth: normal movement passes and starvation still fails independently', () => {
  const { A, B } = motion();
  assert.ok(A.passed && B.passed);
  assert.equal(motion((a, b) => { b[5].remoteMode = 'starved'; }).B.passed, false);
  assert.equal(motion((a, b, states) => { states.length = 0; }).B.passed, false);
});

test('smooth: align fractional remote clocks, ignore wall stops and changes of life', () => {
  const { A, B } = motion((a, b, states) => {
    for (let i = 1; i < 100; i++) {
      b[i].remoteClock = i - .4;
      if (i < 20) {
        states[i].x = 0;
        Object.assign(a[i], { predictedStep: 0, cam: a[0].cam });
        b[i].remote.A = a[0].cam;
      }
      if (i >= 80) states[i].life = a[i].life = b[i].remoteLife.A = 1;
    }
  });
  assert.ok(A.passed && B.passed);
  assert.equal(B.motion.expectedMovingFrames, 79);
});

// 144 Hz frames over 60 Hz server steps, at walking speed (5.35 m/s) unless a test slows it down.
function walk(speedAt) {
  const states = [], a = [], b = [];
  let x = 0, sx = 0;
  for (let i = 0; i < 60; i++) {
    sx += speedAt(i / 60) / 60;
    states.push({ clock: i / 60, life: 0, x: sx, z: 0 });
  }
  for (let i = 0; i < 140; i++) {
    x += speedAt(i / 144) / 144;
    // The probe reports the displacement of the latest 60 Hz prediction step.
    a.push({ t: 1000 * i / 144, serverClock: Math.floor(i * 60 / 144) / 60, life: 0, cam: [x, 1.6, 0], predictedStep: speedAt(i / 144) / 60 });
    b.push({ t: 1000 * i / 144 + 50, remoteClock: i / 144, remoteLife: { A: 0 }, remote: { A: [x, 0, 0] }, remoteMode: 'interp' });
  }
  return { states, a, b };
}

test('smooth: a sub-millimetre stopping tail cancelled by correction is not a stall', () => {
  // Walk, then release the keys: the last 0.1 mm-per-frame of glide is eaten by a 1 mm correction.
  const { states, a, b } = walk(t => t < .5 ? 5.35 : t < .55 ? 1 : .014);
  for (let i = 80; i < 96; i++) a[i].cam = a[79].cam;
  const { A } = motionMetrics(a, b, states, 'A');
  assert.equal(A.stalledFrames, 0);
  assert.equal(A.motion.stalledFrames, 0);
  assert.ok(A.passed);
});

test('smooth: a short freeze at walking speed is still a stall', () => {
  const { states, a, b } = walk(() => 5.35);
  for (const i of [40, 41, 42]) a[i].cam = a[39].cam;
  const { A } = motionMetrics(a, b, states, 'A');
  assert.equal(A.stalledFrames, 3);
  assert.equal(A.longestStallFrames, 3);
  assert.equal(A.passed, false);
});

test('smooth: perceptible speed is the boundary for both prediction and server motion', () => {
  for (const [speed, due] of [[perceptibleSpeed * 1.05, true], [perceptibleSpeed * .95, false]]) {
    const { states, a, b } = walk(() => speed);
    for (let i = 1; i < a.length; i++) a[i].cam = a[0].cam;
    const { A } = motionMetrics(a, b, states, 'A');
    assert.equal(A.expectedMovingFrames > 0, due, `prediction at ${speed} m/s`);
    assert.equal(A.motion.expectedMovingFrames > 0, due, `server at ${speed} m/s`);
  }
});

const sent = Array.from({ length: 100 }, (_, i) => [i + 1, i * 10]);
const packet = (ack, at) => ({ at, ack, tick: ack, bytes: 100 });
test('ack: one fast ACK out of 100 fails coverage', () => {
  const m = networkMetrics({ sent, incoming: [packet(1, 7)] }, 0, 1100);
  assert.equal(m.inputToAckMs.p95, 7);
  assert.equal(m.passed, false);
  assert.equal(m.unconfirmedInputs, 99);
  assert.equal(m.ackCoverage, .01);
});

test('ack: cumulative first arrival, repeated ACKs, cutoff and late packets', () => {
  const m = networkMetrics({ sent: sent.slice(0, 5),
    incoming: [packet(3, 23), packet(3, 26), packet(4, 33), packet(5, 60)] }, 0, 60);
  assert.deepEqual(m.inputToAckMs, { samples: 4, p50: 3, p95: 23, max: 23 });
  assert.equal(m.unconfirmedInputs, 1);
  assert.equal(m.coverageInputs, 4);
  assert.equal(m.ackCoverage, 1);
  assert.ok(m.passed);
});

test('ack: coverage needs mature inputs and cannot override the p95 gate', () => {
  for (const [at, end] of [[7, 10], [26, 50]]) {
    assert.equal(networkMetrics({ sent: [[1, 0]], incoming: [packet(1, at)] }, 0, end).passed, false);
  }
});

test('ack: exactly 99% coverage passes, 98% fails even with low p95', () => {
  for (const n of [98, 99]) {
    const incoming = sent.slice(0, n).map(([seq, at]) => packet(seq, at + 7));
    assert.equal(networkMetrics({ sent, incoming }, 0, 1100).passed, n === 99);
  }
});

function fire(extraAt, confirmed = false, change = () => {}) {
  const frames = Array.from({ length: 120 }, (_, i) => ({ t: i * 10, fire: i < 40,
    predictedShots: 0, modelFires: 0, muzzles: [], rounds: [] }));
  function show(i, shot) {
    Object.assign(frames[i], { predictedShots: 1, modelFires: 1, muzzles: [[500, 300]],
      rounds: [['predicted', i + 1, 0, 1, shot]] });
  }
  show(0, 0);
  frames[0].shotTiming = {};
  frames[1].rounds.push(['confirmed', 1, 0, 1, 0]);
  show(extraAt, 1);
  if (confirmed) frames[extraAt + 1].rounds.push(['confirmed', extraAt + 2, 0, 1, 1]);
  change(frames);
  return fireMetrics(frames, 1200);
}

test('fire: two local presentations with one server shot fail', () => {
  const m = fire(10);
  assert.ok(m.timing.passed);
  assert.equal(m.passed, false);
});

test('fire: matching identities pass, only the in-flight tail may lack confirmation', () => {
  assert.ok(fire(10, true).passed);
  assert.ok(fire(118).passed);
  assert.equal(fire(117).passed, false);
});

test('fire: extra playback before the press or a duplicate identity fails', () => {
  assert.equal(fire(10, true, frames => {
    frames.unshift({ ...frames[0], t: -10, fire: false, shotTiming: null, rounds: [['predicted', 0, 0]] });
  }).passed, false);
  assert.equal(fire(10, true, frames => { frames[10].rounds = frames[0].rounds; }).passed, false);
});

test('ack: inputs sent while dead are excluded, but a slow ACK while alive still fails', () => {
  // A dies at 300 ms and respawns at 2500 ms; the server ignores its inputs meanwhile.
  const frames = Array.from({ length: 300 }, (_, i) => ({ t: i * 10, life: i * 10 < 300 ? 0 : i * 10 < 2500 ? null : 1 }));
  const live = liveInputFilter(frames);
  const inputs = Array.from({ length: 180 }, (_, i) => [i + 1, i * 16]);
  const acks = inputs.map(([seq, at]) => at < 250 || at >= 2500 ? packet(seq, at + 8) : null).filter(Boolean);
  acks.push(packet(inputs.findLast(([, at]) => at < 2500)[0], 2508)); // first ACK after respawn covers the dead stretch
  acks.sort((a, b) => a.at - b.at);
  const blind = networkMetrics({ sent: inputs, incoming: acks }, 0, 2900);
  assert.ok(blind.inputToAckMs.max > 2000 && !blind.passed, 'without the filter the dead stretch reads as a 2 s delay');
  const m = networkMetrics({ sent: inputs, incoming: acks }, 0, 2900, live);
  assert.ok(m.deadInputs > 100);
  assert.ok(m.inputToAckMs.max <= 8 && m.passed);
  const slow = acks.map(p => ({ ...p, at: p.at + 40 }));
  assert.equal(networkMetrics({ sent: inputs, incoming: slow }, 0, 2900, live).passed, false, 'live inputs keep the 25 ms bound');
});
