import assert from 'node:assert/strict';
import test from 'node:test';
import { botAge, compareParity } from './host-parity-metrics.mjs';

const local = {
  entry: { passed: true, entryMs: 10, maxMs: 15, newPrograms: 0 }, firstShot: { passed: true, firstShotMs: 10 }, shotOnPress: true,
  steady: { samples: 100, p50: 10, p95: 20 }, moveMs: 9, turnMs: 8, hitMs: 0,
  botMs: { samples: 100, p95: 0, mismatches: 0 },
  cameraStalls: 0, motionStalls: 0, modelStalls: 0, starvation: 0, extrapolation: 0,
};
const host = { ...local, moveMs: 19, turnMs: 18, hitMs: 35, botMs: { ...local.botMs, p95: 25 },
  steady: { samples: 60, p50: 11, p95: 22 }, reference: { starvation: 0, extrapolation: 0 } };

test('host parity includes the boundary and rejects a missing or slower measurement on either path', () => {
  assert.deepEqual(compareParity(local, host), { passed: true, failures: [] });
  for (const change of [
    { entry: { passed: false } }, { entry: { passed: true, newPrograms: 1 } },
    { firstShot: { passed: false } }, { shotOnPress: false },
    { moveMs: null }, { moveMs: 19.01 }, { turnMs: 18.01 }, { hitMs: 35.01 }, { hitMs: null },
    { steady: { ...host.steady, p50: 11.01 } }, { steady: { ...host.steady, p95: 22.01 } },
    { botMs: { ...host.botMs, p95: 25.01 } }, { botMs: { ...host.botMs, samples: 59 } },
    { botMs: { ...host.botMs, mismatches: 1 } }, { modelStalls: null }, { cameraStalls: .011 },
    { motionStalls: .011 }, { starvation: .001 }, { extrapolation: .001 }, { reference: null },
  ]) assert.equal(compareParity(local, { ...host, ...change }).passed, false, JSON.stringify(change));
  assert.equal(compareParity({ ...local, hitMs: null }, host).passed, false);
  assert.equal(compareParity({ ...local, firstShot: { passed: false } }, host).passed, false);
});

test('model delay uses the rendered position and the actual server interval, excludes respawns and detects a frozen rig', () => {
  const states = [0, 1, 2].map(i => ({ clock: i / 60,
    bot: { clock: i / 60, at: 30 + 12 * i, x: i, z: 0, life: i === 2 ? 1 : 0 } }));
  const frame = { renderStarted: 56, remoteClock: .5 / 60, remote: { bot: [.5, 0, 0] }, remoteLife: { bot: 0 } };
  const result = botAge([frame, { ...frame, remoteClock: 1 / 60 }, { ...frame, remoteClock: 2 / 60 }], states, ['bot']);
  assert.equal(result.samples, 1);
  assert.equal(result.p95, 20);
  assert.equal(result.mismatches, 1);
});
