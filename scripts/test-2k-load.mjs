import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check2kLoad } from './check-2k-load.mjs';
import { readUnmaskedRenderer, requireHardwareRenderer, summarize2kWindow } from './2k-evidence.mjs';

const capture = () => {
  const pair = () => ({
    reference: { seconds: 12, fps: 120, cpuMsPerSecond: 400, gpuMsPerSecond: 740 },
    candidate: { seconds: 12, fps: 120, cpuMsPerSecond: 200, gpuMsPerSecond: 370 },
  });
  return { setup: { machine: 'fixture', gpu: 'fixture', driver: 'fixture', browser: 'fixture', sampler: 'fixture',
    preset: 'high', viewport: [2560, 1440], targetFps: 120 }, maps: Object.fromEntries(GATE_MAPS.map(map => [map, [pair(), pair(), pair()]])) };
};

test('2K load gate accepts half-work at matched cadence, not just a better reading on one processor', () => {
  const samples = capture();
  const report = check2kLoad(samples);
  for (const map of GATE_MAPS) {
    assert.deepEqual(report[map]?.[0], { cpuRatio: .5, gpuRatio: .5 }, map);
    const slow = capture();
    slow.maps[map][2].candidate.gpuMsPerSecond = 371;
    assert.throws(() => check2kLoad(slow), /must both be ≤0.5/, map);
    const missing = capture();
    delete missing.maps[map];
    assert.throws(() => check2kLoad(missing), /need at least three matched captures/, map);
  }
});

test('2K load gate rejects lower cadence or absent hardware evidence', () => {
  const slow = capture();
  slow.maps.cyber[0].candidate.fps = 60;
  assert.throws(() => check2kLoad(slow), /fixed cadence/);
  const missing = capture();
  delete missing.maps.harbor[0].candidate.gpuMsPerSecond;
  assert.throws(() => check2kLoad(missing), /missing real gpuMsPerSecond/);
  const comparable = capture();
  comparable.setup.targetFps = 60;
  for (const pairs of Object.values(comparable.maps)) for (const { reference, candidate } of pairs) {
    reference.fps = candidate.fps = 60;
  }
  assert.doesNotThrow(() => check2kLoad(comparable), 'load can be compared below the independent 120 FPS gate');
});

const liveCapture = (district = 'cyber') => {
  const state = (t, overrides) => ({ t, seq: t / 8, ready: true, district, mode: 'playing', hp: 100, respawnFor: 0,
    deaths: 0, photo: false, locked: true, visible: true, focused: true, moving: true, quality: 'high', viewport: [2560, 1440],
    actors: 6, renderReference: false, weapon: 'rifle', reloadFor: 0, equipFor: 0, reserve: 120,
    ammo: 30 - 2 * Math.floor(t / 2240), x: 0, z: 22, yaw: 0, ...overrides });
  const actions = Array.from({ length: 6 }, (_, i) => {
    const t = 2240 * i, yaw = i % 2 ? 0 : .26, ammo = 30 - i * 2;
    return { start: state(t, { yaw: i % 2 ? .26 : 0 }), preFire: state(t + 864, { yaw, z: 18, ammo }),
      postFire: state(t + 1120, { yaw, z: 16, ammo: ammo - 2 }), end: state(t + 2240, { yaw }) };
  });
  const frames = Array.from({ length: 1699 }, (_, i) => state((i - 9) * 8));
  return { timeOrigin: 1760000000000, actions, frames, interruptions: [] };
};
const summarize = evidence => summarize2kWindow(evidence, { map: 'cyber', reference: false });

for (const map of GATE_MAPS) test(`${map}: 2K live gate uses six proven phases and reports only in-window rAF with UTC endpoints`, () => {
  const evidence = liveCapture(map);
  evidence.frames[0].hp = 0; // Outside the input window.
  const report = summarize2kWindow(evidence, { map, reference: false });
  assert.equal(report.fps, 125);
  assert.equal(report.actions.length, 6);
  assert.ok(report.actions.every(({ shots }) => shots === 2));
  assert.equal(report.startEpochMs, evidence.timeOrigin);
  assert.equal(report.endEpochMs, evidence.timeOrigin + 13440);
});

test('2K live gate rejects independently fast rAF, late starts, and idle phases', () => {
  const late = liveCapture();
  late.frames = late.frames.map(frame => ({ ...frame, t: frame.t + 2000 }));
  assert.throws(() => summarize(late), /less than 12 s of rAF inside/);
  const gap = liveCapture();
  gap.frames = gap.frames.filter(frame => frame.t < 3104 || frame.t > 3360);
  assert.throws(() => summarize(gap), /missing or non-contiguous live frame coverage in phase 2/);
  const noTurn = liveCapture();
  noTurn.actions[3].preFire.yaw = noTurn.actions[3].start.yaw;
  assert.throws(() => summarize(noTurn), /missing verified movement, turn, or isolated rifle fire in phase 4/);
  const empty = liveCapture();
  empty.actions[4].postFire.ammo = empty.actions[4].preFire.ammo;
  assert.throws(() => summarize(empty), /missing verified movement, turn, or isolated rifle fire in phase 5/);
});

test('2K live gate rejects interruptions, deaths/respawns, and reloads even when phase endpoints look valid', () => {
  const betweenFrames = liveCapture();
  betweenFrames.interruptions.push({ event: 'pointerlockchange', t: 2004 });
  assert.throws(() => summarize(betweenFrames), /changed unexpectedly/);
  for (const changes of [{ locked: false }, { visible: false }, { moving: false }, { hp: 0, respawnFor: 2 }, { deaths: 1 }]) {
    const evidence = liveCapture();
    Object.assign(evidence.frames[300], changes);
    assert.throws(() => summarize(evidence), /not continuously alive, locked and in the expected live 2K game/);
  }
  const reload = liveCapture();
  reload.frames[300].reloadFor = .4;
  assert.throws(() => summarize(reload), /reload or weapon change/);
});

test('2K FPS and pixel gates require a recognized unmasked renderer from the game canvas', () => {
  const gpu = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11, D3D11)';
  const ext = { UNMASKED_RENDERER_WEBGL: 0x9246 };
  let debugRenderer = ext;
  const gl = { isContextLost: () => false, getExtension(name) { assert.equal(name, 'WEBGL_debug_renderer_info'); return debugRenderer; },
    getParameter(p) { assert.equal(p, ext.UNMASKED_RENDERER_WEBGL); return gpu; } };
  globalThis.document = { querySelector(selector) {
    assert.equal(selector, '.game-canvas');
    return { getContext(type) { assert.equal(type, 'webgl2'); return gl; } };
  } };
  try {
    assert.equal(requireHardwareRenderer(readUnmaskedRenderer(), 'fixture'), gpu);
    debugRenderer = null;
    assert.equal(readUnmaskedRenderer(), null);
  } finally { delete globalThis.document; }
  const iris = 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11, D3D11)';
  assert.equal(requireHardwareRenderer(iris, 'fixture'), iris);
  for (const renderer of [null, '', 'WebKit WebGL', 'ANGLE (NVIDIA, OpenGL, D3D11)', 'ANGLE (Google, SwiftShader Device, Vulkan)',
    'Intel(R) Iris(R) Xe Graphics', 'llvmpipe (LLVM 18.0)', 'Microsoft Basic Render Driver (WARP)',
    'ANGLE (NVIDIA GeForce RTX 4070, software rasterizer)']) {
    assert.throws(() => requireHardwareRenderer(renderer, 'fixture'), /recognizable hardware GPU/);
  }
});
