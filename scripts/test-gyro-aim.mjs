// Deterministic unit and contract tests for EmberQuay gyroscope aiming (src/gyro-aim.js & scripts/gate-gyro.mjs).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkGyroContract } from './gate-gyro.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const RAD_TO_DEG = 180 / Math.PI;
const REQUIRED_EXPORTS = [
  'GYRO_MODES',
  'GYRO_DEFAULTS',
  'normalizeScreenAngle',
  'remapGyroAxes',
  'createGyroController',
];

let cachedGyroModule = null;

async function loadGyro() {
  if (cachedGyroModule) return cachedGyroModule;
  let mod;
  try {
    mod = await import('../src/gyro-aim.js');
  } catch (err) {
    const reason = err?.code === 'ERR_MODULE_NOT_FOUND'
      ? 'src/gyro-aim.js does not exist yet'
      : `failed to import src/gyro-aim.js: ${err?.message ?? err}`;
    throw new Error(`Gyro module unavailable (${reason})`);
  }
  for (const name of REQUIRED_EXPORTS) {
    assert.ok(
      Object.hasOwn(mod, name) && mod[name] !== undefined,
      `src/gyro-aim.js must export "${name}"`,
    );
  }
  cachedGyroModule = mod;
  return mod;
}

function assertApprox(actual, expected, eps = 1e-9, label = 'value') {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= eps,
    `${label}: expected ${expected} ± ${eps}, got ${actual}`,
  );
}

function assertExactZero(actual, label = 'value') {
  assert.ok(Number.isFinite(actual) && actual === 0, `${label}: expected exact 0, got ${actual}`);
}

function withTempRepo(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-gate-gyro-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

function validSyntheticRepoFiles() {
  return {
    'src/gyro-aim.js': [
      "export const GYRO_MODES = Object.freeze(['off', 'ads', 'always']);",
      'export const GYRO_DEFAULTS = Object.freeze({ mode: "always", sensitivity: 1.0, invertY: false, deadzoneRadPerSec: 0.015, maxRadPerSec: 12.0, maxDtSec: 0.05, maxStepRad: 0.45, calibrationSamples: 25 });',
      'export function normalizeScreenAngle(a) { return Number.isFinite(a) ? 0 : 90; }',
      'export function remapGyroAxes(wx, wy, wz) { return { yawRate: wy, pitchRate: wx, rollRate: wz }; }',
      'export function createGyroController() {',
      '  return {',
      '    setConfig() {}, setScreenAngle() {}, startCalibration() {}, getCalibration() { return { active: false, progress: 0, bias: { wx: 0, wy: 0, wz: 0 } }; },',
      '    pushNativeSample() {}, pushAngularVelocity() {}, pushDeviceMotion() {},',
      '    consume() { return { yawDelta: 0, pitchDelta: 0, rollDelta: 0, active: false }; },',
      '    flush() {}, reset() {}, getStatus() { return { available: false, source: "none", active: false, calibrating: false, mode: "always", screenAngle: 90, sampleCount: 0 }; },',
      '  };',
      '}',
    ].join('\n'),
    'src/controls.js': [
      "import { GYRO_MODES, GYRO_DEFAULTS } from './gyro-aim.js';",
      'const numberSetting = (v, fb, lo, hi) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fb;',
      'export function loadSettings(saved) {',
      '  return {',
      '    gyroMode: GYRO_MODES.includes(saved?.gyroMode) ? saved.gyroMode : GYRO_DEFAULTS.mode,',
      '    gyroSensitivity: numberSetting(saved?.gyroSensitivity, 1, 0.3, 2.5),',
      '    gyroInvertY: Boolean(saved?.gyroInvertY),',
      '  };',
      '}',
    ].join('\n'),
    'src/main.js': [
      "import { createGyroController } from './gyro-aim.js';",
      'const gyro = createGyroController();',
      'function inputsOff() { gyro?.flush?.(); }',
      'window.__emberGyroPush = (wx, wy, wz, ts, angle) => gyro.pushNativeSample(wx, wy, wz, ts, angle);',
      "window.addEventListener('devicemotion', (e) => gyro.pushDeviceMotion(e.rotationRate, 0.016));",
      'function stepLook(player, camera, ui) {',
      '  const { yawDelta, pitchDelta } = gyro.consume({ aiming: false, weapon: "rifle" });',
      '  player.yaw += yawDelta; player.pitch += pitchDelta;',
      '  ui.addScopeSway?.(yawDelta, pitchDelta);',
      '  camera.rotation.set(player.pitch, player.yaw, 0);',
      '}',
    ].join('\n'),
    'src/ui.js': [
      'export function createUi(t, settings) {',
      '  const html = `<select id="eq-gyro-mode" data-testid="gyro-mode"></select><input id="eq-gyro-sensitivity" data-testid="gyro-sensitivity"><select id="eq-gyro-invert-y" data-testid="gyro-invert-y"></select><button data-testid="gyro-calibrate">${t("settings.gyroCalibrate")}</button><span data-eq="gyro-status">${t("settings.gyroStatus")}</span>`;',
      '  const sync = () => [settings.gyroMode, settings.gyroSensitivity, settings.gyroInvertY, html];',
      '  const setGyroStatus = () => {};',
      '  const addScopeSway = () => {};',
      '  return { sync, setGyroStatus, addScopeSway };',
      '}',
    ].join('\n'),
    'src/i18n.js': [
      'const MESSAGES = {',
      '  zh: {',
      "    'settings.gyroMode': '陀螺仪瞄准',",
      "    'settings.gyroSensitivity': '陀螺仪灵敏度',",
      "    'settings.gyroInvertY': '陀螺仪 Y 轴反转',",
      "    'settings.gyroCalibrate': '校准陀螺仪',",
      "    'settings.gyroStatus': '陀螺仪状态',",
      '  },',
      '  en: {',
      "    'settings.gyroMode': 'Gyroscope Aim',",
      "    'settings.gyroSensitivity': 'Gyroscope Sensitivity',",
      "    'settings.gyroInvertY': 'Invert Gyro Y-Axis',",
      "    'settings.gyroCalibrate': 'Calibrate Gyroscope',",
      "    'settings.gyroStatus': 'Gyroscope Status',",
      '  },',
      '};',
    ].join('\n'),
    'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java': [
      'package io.github.denistang.emberquay;',
      'import android.hardware.Sensor;',
      'import android.hardware.SensorManager;',
      'public class GyroBridge {',
      '  private SensorManager sensorManager;',
      '  public void start() {',
      '    Sensor s = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);',
      '    if (s == null) s = sensorManager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR);',
      '    sensorManager.registerListener(null, s, SensorManager.SENSOR_DELAY_GAME);',
      '  }',
      '  public void stop() { sensorManager.unregisterListener(null); }',
      '  public String jsCall() { return "window.__emberGyroPush(0,0,0,0,90)"; }',
      '}',
    ].join('\n'),
  };
}

test('gyro constants and normalizeScreenAngle cover valid, negative, >360, near-cardinal, and non-finite angles', async () => {
  const { GYRO_MODES, GYRO_DEFAULTS, normalizeScreenAngle } = await loadGyro();

  assert.ok(Object.isFrozen(GYRO_MODES), 'GYRO_MODES must be frozen');
  assert.deepEqual(GYRO_MODES, ['off', 'ads', 'always']);

  assert.ok(Object.isFrozen(GYRO_DEFAULTS), 'GYRO_DEFAULTS must be frozen');
  assert.deepEqual(GYRO_DEFAULTS, {
    mode: 'always',
    sensitivity: 1.0,
    invertY: false,
    deadzoneRadPerSec: 0.015,
    maxRadPerSec: 12.0,
    maxDtSec: 0.05,
    maxStepRad: 0.45,
    calibrationSamples: 25,
  });

  // Exact cardinal angles
  assert.equal(normalizeScreenAngle(0), 0);
  assert.equal(normalizeScreenAngle(90), 90);
  assert.equal(normalizeScreenAngle(180), 180);
  assert.equal(normalizeScreenAngle(270), 270);

  // Negative and multi-turn angles
  assert.equal(normalizeScreenAngle(-90), 270);
  assert.equal(normalizeScreenAngle(-180), 180);
  assert.equal(normalizeScreenAngle(-270), 90);
  assert.equal(normalizeScreenAngle(-360), 0);
  assert.equal(normalizeScreenAngle(-450), 270);
  assert.equal(normalizeScreenAngle(360), 0);
  assert.equal(normalizeScreenAngle(450), 90);
  assert.equal(normalizeScreenAngle(540), 180);
  assert.equal(normalizeScreenAngle(630), 270);
  assert.equal(normalizeScreenAngle(720), 0);

  // Near-cardinal rounding
  assert.equal(normalizeScreenAngle(2), 0);
  assert.equal(normalizeScreenAngle(89), 90);
  assert.equal(normalizeScreenAngle(181), 180);
  assert.equal(normalizeScreenAngle(269), 270);
  assert.equal(normalizeScreenAngle(-89), 270);

  // Non-finite fail-closed default to 90 (landscape-primary)
  for (const bad of [NaN, Infinity, -Infinity, undefined, null, 'bad']) {
    assert.equal(normalizeScreenAngle(bad), 90, `non-finite ${String(bad)} must normalize to 90`);
  }
});

test('remapGyroAxes preserves right-handed physics across 0/90/180/270 and isolates pure roll', async () => {
  const { remapGyroAxes } = await loadGyro();

  // Exact mapping table across all 4 orientations (including aliased angles)
  const wx = 0.7;
  const wy = -1.3;
  const wz = 2.1;
  const exactCases = [
    [0, { yawRate: wy, pitchRate: wx, rollRate: wz }],
    [360, { yawRate: wy, pitchRate: wx, rollRate: wz }],
    [90, { yawRate: wx, pitchRate: -wy, rollRate: wz }],
    [-270, { yawRate: wx, pitchRate: -wy, rollRate: wz }],
    [180, { yawRate: -wy, pitchRate: -wx, rollRate: wz }],
    [-180, { yawRate: -wy, pitchRate: -wx, rollRate: wz }],
    [270, { yawRate: -wx, pitchRate: wy, rollRate: wz }],
    [-90, { yawRate: -wx, pitchRate: wy, rollRate: wz }],
  ];
  for (const [angle, expected] of exactCases) {
    const out = remapGyroAxes(wx, wy, wz, angle);
    assertApprox(out.yawRate, expected.yawRate, 1e-12, `angle ${angle} yawRate`);
    assertApprox(out.pitchRate, expected.pitchRate, 1e-12, `angle ${angle} pitchRate`);
    assertApprox(out.rollRate, expected.rollRate, 1e-12, `angle ${angle} rollRate`);
  }

  // Physical rigid-body verification across all 4 orientations:
  // Screen basis (S_right, S_up) expressed in right-handed device coordinates (X right-portrait, Y up-portrait, Z out-of-screen).
  const bases = [
    { angle: 0, right: [1, 0, 0], up: [0, 1, 0] },
    { angle: 90, right: [0, -1, 0], up: [1, 0, 0] },
    { angle: 180, right: [-1, 0, 0], up: [0, -1, 0] },
    { angle: 270, right: [0, 1, 0], up: [-1, 0, 0] },
  ];
  for (const { angle, right, up } of bases) {
    const omega = 1.5;
    // Turning phone right rotates about -S_up -> negative yawRate (matches Three.js YXZ right turn)
    const turnRight = remapGyroAxes(-omega * up[0], -omega * up[1], -omega * up[2], angle);
    assertApprox(turnRight.yawRate, -omega, 1e-12, `angle ${angle} turn right yawRate`);
    assertExactZero(turnRight.pitchRate, `angle ${angle} turn right pitchRate`);
    assertExactZero(turnRight.rollRate, `angle ${angle} turn right rollRate`);

    // Tilting phone up rotates about +S_right -> positive pitchRate (looking upward)
    const tiltUp = remapGyroAxes(omega * right[0], omega * right[1], omega * right[2], angle);
    assertExactZero(tiltUp.yawRate, `angle ${angle} tilt up yawRate`);
    assertApprox(tiltUp.pitchRate, omega, 1e-12, `angle ${angle} tilt up pitchRate`);
    assertExactZero(tiltUp.rollRate, `angle ${angle} tilt up rollRate`);

    // Pure roll about screen normal (wz only) must produce exact 0 yawRate and exact 0 pitchRate
    for (const roll of [3.25, -3.25]) {
      const pureRoll = remapGyroAxes(0, 0, roll, angle);
      assertExactZero(pureRoll.yawRate, `angle ${angle} pure roll yawRate`);
      assertExactZero(pureRoll.pitchRate, `angle ${angle} pure roll pitchRate`);
      assertApprox(pureRoll.rollRate, roll, 1e-12, `angle ${angle} pure roll rollRate`);
    }
  }

  // Non-finite inputs fail closed to zero
  for (const bad of [
    [NaN, 1, 2],
    [1, Infinity, 2],
    [1, 2, -Infinity],
    [undefined, 0, 0],
  ]) {
    assert.deepEqual(
      remapGyroAxes(bad[0], bad[1], bad[2], 90),
      { yawRate: 0, pitchRate: 0, rollRate: 0 },
      `non-finite input ${JSON.stringify(bad)} must fail closed`,
    );
  }

  // Controller setScreenAngle() normalizes angle and applies when sample omits screenAngle
  const { createGyroController } = await loadGyro();
  const angleCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 0 });
  angleCtrl.setScreenAngle(-90);
  assert.equal(angleCtrl.getStatus().screenAngle, 270);
  // At 270°: yawRate = -wx, pitchRate = wy
  angleCtrl.pushAngularVelocity(1.0, 0.5, 0, 0.02);
  const out270 = angleCtrl.consume({ aiming: false, weapon: 'rifle' });
  assertApprox(out270.yawDelta, -0.02, 1e-9, 'setScreenAngle(-90->270) yawDelta');
  assertApprox(out270.pitchDelta, 0.01, 1e-9, 'setScreenAngle(-90->270) pitchDelta');
  assert.ok(Object.is(out270.rollDelta, 0));
});

test('zero-bias calibration completes after 25 stationary drift samples and zeroes subsequent stationary output', async () => {
  const { createGyroController, GYRO_DEFAULTS } = await loadGyro();
  const drift = { wx: 0.03, wy: -0.025, wz: 0.01 };

  const ctrl = createGyroController({ mode: 'always', screenAngle: 90 });
  ctrl.startCalibration();

  let cal = ctrl.getCalibration();
  assert.equal(cal.active, true);
  assert.equal(cal.progress, 0);
  assert.equal(ctrl.getStatus().calibrating, true);

  for (let i = 1; i <= GYRO_DEFAULTS.calibrationSamples; i += 1) {
    ctrl.pushAngularVelocity(drift.wx, drift.wy, drift.wz, 0.016, 90);
    cal = ctrl.getCalibration();
    if (i < GYRO_DEFAULTS.calibrationSamples) {
      assert.equal(cal.active, true, `calibration should stay active at sample ${i}`);
      assertApprox(cal.progress, i / GYRO_DEFAULTS.calibrationSamples, 1e-9, `progress at sample ${i}`);
      const during = ctrl.consume({ aiming: false, weapon: 'rifle' });
      assertExactZero(during.yawDelta, `yawDelta during calibration sample ${i}`);
      assertExactZero(during.pitchDelta, `pitchDelta during calibration sample ${i}`);
      assert.ok(Object.is(during.rollDelta, 0), 'rollDelta must be +0 during calibration');
    }
  }

  assert.equal(cal.active, false);
  assert.equal(cal.progress, 1);
  assertApprox(cal.bias.wx, drift.wx, 1e-9, 'calibrated bias.wx');
  assertApprox(cal.bias.wy, drift.wy, 1e-9, 'calibrated bias.wy');
  assertApprox(cal.bias.wz, drift.wz, 1e-9, 'calibrated bias.wz');
  assert.equal(ctrl.getStatus().calibrating, false);

  // Even with zero deadzone, subsequent stationary drift samples produce exact 0 yaw & pitch
  ctrl.setConfig({ deadzoneRadPerSec: 0 });
  for (let i = 0; i < 5; i += 1) {
    ctrl.pushAngularVelocity(drift.wx, drift.wy, drift.wz, 0.016, 90);
    const stationary = ctrl.consume({ aiming: false, weapon: 'rifle' });
    assertExactZero(stationary.yawDelta, `post-calibration stationary yawDelta #${i}`);
    assertExactZero(stationary.pitchDelta, `post-calibration stationary pitchDelta #${i}`);
    assert.ok(Object.is(stationary.rollDelta, 0), 'post-calibration rollDelta must be +0');
  }

  // Real physical motion above bias still tracks accurately (calibration did not freeze output)
  ctrl.pushAngularVelocity(drift.wx - 0.8, drift.wy - 0.5, drift.wz + 1.0, 0.02, 90);
  const activeMove = ctrl.consume({ aiming: false, weapon: 'rifle' });
  assertApprox(activeMove.yawDelta, -0.8 * 0.02, 1e-9, 'post-calibration real yawDelta');
  assertApprox(activeMove.pitchDelta, 0.5 * 0.02, 1e-9, 'post-calibration real pitchDelta');
  assert.ok(Object.is(activeMove.rollDelta, 0));

  // Custom sample count support
  ctrl.startCalibration(10);
  for (let i = 0; i < 5; i += 1) ctrl.pushAngularVelocity(0.02, 0.01, -0.01, 0.016, 90);
  assert.equal(ctrl.getCalibration().active, true);
  assertApprox(ctrl.getCalibration().progress, 0.5, 1e-9, 'custom sampleCount midpoint progress');
  for (let i = 0; i < 5; i += 1) ctrl.pushAngularVelocity(0.02, 0.01, -0.01, 0.016, 90);
  assert.equal(ctrl.getCalibration().active, false);
  assert.equal(ctrl.getCalibration().progress, 1);
});

test('deadzone rejects micro-noise below 0.015 rad/s and scales linearly across sensitivity, ADS multipliers, and invertY', async () => {
  const { createGyroController } = await loadGyro();

  // 1. Deadzone rejection (< 0.015 rad/s outputs exact 0)
  const dzCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, screenAngle: 90 });
  const microNoise = [
    [0.004, 0, 0],
    [-0.014, 0, 0],
    [0, 0.014, 0],
    [0.008, -0.008, 0.01], // radial magnitude ~0.0113 < 0.015
    [0, 0, 4.0], // large roll only
  ];
  for (const [wx, wy, wz] of microNoise) {
    dzCtrl.pushAngularVelocity(wx, wy, wz, 0.02, 90);
    const out = dzCtrl.consume({ aiming: false, weapon: 'rifle' });
    assertExactZero(out.yawDelta, `deadzone yawDelta for [${wx},${wy},${wz}]`);
    assertExactZero(out.pitchDelta, `deadzone pitchDelta for [${wx},${wy},${wz}]`);
    assert.ok(Object.is(out.rollDelta, 0));
  }

  // 2. Unit-exact integration when deadzone is 0 (rad/s * s = rad)
  const unitCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 90 });
  unitCtrl.pushAngularVelocity(-1.0, -0.5, 2.0, 0.02, 90);
  const unitOut = unitCtrl.consume({ aiming: false, weapon: 'rifle' });
  assertApprox(unitOut.yawDelta, -0.02, 1e-9, 'unit yawDelta');
  assertApprox(unitOut.pitchDelta, 0.01, 1e-9, 'unit pitchDelta');
  assert.ok(Object.is(unitOut.rollDelta, 0));
  assert.equal(unitOut.active, true);

  // 3. Linearity across sensitivities [0.3, 1.0, 2.5] above default deadzone
  const bySens = new Map();
  for (const sensitivity of [0.3, 1.0, 2.5]) {
    const ctrl = createGyroController({ mode: 'always', sensitivity, screenAngle: 90 });
    ctrl.pushAngularVelocity(-1.0, -0.6, 0.9, 0.016, 90);
    const out = ctrl.consume({ aiming: false, weapon: 'rifle' });
    assert.ok(out.yawDelta < 0, `sensitivity ${sensitivity}: turning right must yield negative yawDelta`);
    assert.ok(out.pitchDelta > 0, `sensitivity ${sensitivity}: tilting up must yield positive pitchDelta`);
    assert.ok(Object.is(out.rollDelta, 0));
    bySens.set(sensitivity, out);
  }
  const base = bySens.get(1.0);
  assertApprox(bySens.get(0.3).yawDelta, base.yawDelta * 0.3, 1e-9, '0.3x sensitivity yawDelta');
  assertApprox(bySens.get(0.3).pitchDelta, base.pitchDelta * 0.3, 1e-9, '0.3x sensitivity pitchDelta');
  assertApprox(bySens.get(2.5).yawDelta, base.yawDelta * 2.5, 1e-9, '2.5x sensitivity yawDelta');
  assertApprox(bySens.get(2.5).pitchDelta, base.pitchDelta * 2.5, 1e-9, '2.5x sensitivity pitchDelta');

  // 4. ADS multipliers (hip 1.0, rifle 0.72, pistol 0.72, sniper 0.30)
  const measureAds = (aiming, weapon) => {
    const ctrl = createGyroController({ mode: 'always', sensitivity: 1.0, screenAngle: 90 });
    ctrl.pushAngularVelocity(-1.2, -0.8, 0.5, 0.016, 90);
    return ctrl.consume({ aiming, weapon });
  };
  const hip = measureAds(false, 'rifle');
  const rifleAds = measureAds(true, 'rifle');
  const pistolAds = measureAds(true, 'pistol');
  const sniperAds = measureAds(true, 'sniper');
  assertApprox(rifleAds.yawDelta, hip.yawDelta * 0.72, 1e-9, 'rifle ADS yawDelta (0.72x)');
  assertApprox(rifleAds.pitchDelta, hip.pitchDelta * 0.72, 1e-9, 'rifle ADS pitchDelta (0.72x)');
  assertApprox(pistolAds.yawDelta, hip.yawDelta * 0.72, 1e-9, 'pistol ADS yawDelta (0.72x)');
  assertApprox(pistolAds.pitchDelta, hip.pitchDelta * 0.72, 1e-9, 'pistol ADS pitchDelta (0.72x)');
  assertApprox(sniperAds.yawDelta, hip.yawDelta * 0.30, 1e-9, 'sniper ADS yawDelta (0.30x)');
  assertApprox(sniperAds.pitchDelta, hip.pitchDelta * 0.30, 1e-9, 'sniper ADS pitchDelta (0.30x)');

  // 5. invertY flips pitchDelta ONLY, leaving yawDelta unchanged
  const invCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, invertY: true, screenAngle: 90 });
  invCtrl.pushAngularVelocity(-1.2, -0.8, 0.5, 0.016, 90);
  const inverted = invCtrl.consume({ aiming: false, weapon: 'rifle' });
  assertApprox(inverted.yawDelta, hip.yawDelta, 1e-12, 'invertY must not alter yawDelta');
  assertApprox(inverted.pitchDelta, -hip.pitchDelta, 1e-12, 'invertY must negate pitchDelta');
  assert.ok(Object.is(inverted.rollDelta, 0));
});

test('mode gating (off, ads, always) discards accumulated motion when inactive so scoping in never snaps', async () => {
  const { createGyroController } = await loadGyro();

  // 1. mode === 'off' discards all motion and returns inactive
  const offCtrl = createGyroController({ mode: 'off', screenAngle: 90 });
  offCtrl.pushAngularVelocity(-1.5, -1.0, 0.3, 0.02, 90);
  const offHip = offCtrl.consume({ aiming: false, weapon: 'rifle' });
  assert.deepEqual(offHip, { yawDelta: 0, pitchDelta: 0, rollDelta: 0, active: false });

  offCtrl.pushAngularVelocity(-1.5, -1.0, 0.3, 0.02, 90);
  const offAds = offCtrl.consume({ aiming: true, weapon: 'sniper' });
  assert.deepEqual(offAds, { yawDelta: 0, pitchDelta: 0, rollDelta: 0, active: false });

  // Switching to 'always' without fresh samples must not snap from discarded motion
  offCtrl.setConfig({ mode: 'always' });
  const afterEnable = offCtrl.consume({ aiming: false, weapon: 'rifle' });
  assertExactZero(afterEnable.yawDelta, 'switching off -> always must not snap yawDelta');
  assertExactZero(afterEnable.pitchDelta, 'switching off -> always must not snap pitchDelta');
  assert.ok(Object.is(afterEnable.rollDelta, 0));

  // 2. mode === 'ads' discards motion accumulated while hip-firing so scoping in never snaps
  const adsCtrl = createGyroController({ mode: 'ads', sensitivity: 1.0, screenAngle: 90 });
  for (let i = 0; i < 5; i += 1) {
    adsCtrl.pushAngularVelocity(-1.8, -1.1, 0.6, 0.016, 90);
  }
  const hipWhileAdsMode = adsCtrl.consume({ aiming: false, weapon: 'rifle' });
  assert.deepEqual(hipWhileAdsMode, { yawDelta: 0, pitchDelta: 0, rollDelta: 0, active: false });

  // Player now scopes in with NO new sensor sample -> zero camera snap!
  const onScopeIn = adsCtrl.consume({ aiming: true, weapon: 'rifle' });
  assertExactZero(onScopeIn.yawDelta, 'ADS scope-in must not snap yawDelta');
  assertExactZero(onScopeIn.pitchDelta, 'ADS scope-in must not snap pitchDelta');
  assert.ok(Object.is(onScopeIn.rollDelta, 0));

  // New motion while aiming works and clears pending deltas after consume
  adsCtrl.pushAngularVelocity(-1.0, -0.5, 0.2, 0.016, 90);
  const whileAiming = adsCtrl.consume({ aiming: true, weapon: 'rifle' });
  assert.equal(whileAiming.active, true);
  assert.ok(whileAiming.yawDelta < 0);
  assert.ok(whileAiming.pitchDelta > 0);
  assert.ok(Object.is(whileAiming.rollDelta, 0));

  const cleared = adsCtrl.consume({ aiming: true, weapon: 'rifle' });
  assertExactZero(cleared.yawDelta, 'second consume without motion must be 0');
  assertExactZero(cleared.pitchDelta, 'second consume without motion must be 0');
});

test('pushNativeSample (ns) and pushDeviceMotion (deg/s) achieve <1e-9 radian parity across all orientations', async () => {
  const { createGyroController } = await loadGyro();
  const wx = -0.85;
  const wy = 0.62;
  const wz = -1.15;
  const dtSec = 0.016;
  const dtNs = Math.round(dtSec * 1e9);
  const rotationRate = {
    beta: wx * RAD_TO_DEG,
    gamma: wy * RAD_TO_DEG,
    alpha: wz * RAD_TO_DEG,
  };

  for (const angle of [0, 90, 180, 270]) {
    const nativeCtrl = createGyroController({ mode: 'always', sensitivity: 1.25, screenAngle: angle });
    const motionCtrl = createGyroController({ mode: 'always', sensitivity: 1.25, screenAngle: angle });

    // First native sample establishes monotonic timestamp anchor with zero delta
    nativeCtrl.pushNativeSample(wx, wy, wz, 1_000_000_000, angle);
    const anchorOut = nativeCtrl.consume({ aiming: false, weapon: 'rifle' });
    assertExactZero(anchorOut.yawDelta, `angle ${angle} native anchor yawDelta`);
    assertExactZero(anchorOut.pitchDelta, `angle ${angle} native anchor pitchDelta`);

    // Second native sample covers exact dtSec
    nativeCtrl.pushNativeSample(wx, wy, wz, 1_000_000_000 + dtNs, angle);
    const nativeOut = nativeCtrl.consume({ aiming: false, weapon: 'rifle' });

    motionCtrl.pushDeviceMotion(rotationRate, dtSec, angle);
    const motionOut = motionCtrl.consume({ aiming: false, weapon: 'rifle' });

    assert.ok(Math.abs(nativeOut.yawDelta) > 1e-4, `angle ${angle} expected non-trivial yawDelta`);
    assert.ok(Math.abs(nativeOut.pitchDelta) > 1e-4, `angle ${angle} expected non-trivial pitchDelta`);
    assertApprox(nativeOut.yawDelta, motionOut.yawDelta, 1e-9, `angle ${angle} native vs devicemotion yawDelta`);
    assertApprox(nativeOut.pitchDelta, motionOut.pitchDelta, 1e-9, `angle ${angle} native vs devicemotion pitchDelta`);
    assert.ok(Object.is(nativeOut.rollDelta, 0));
    assert.ok(Object.is(motionOut.rollDelta, 0));

    const nativeStatus = nativeCtrl.getStatus();
    const motionStatus = motionCtrl.getStatus();
    assert.equal(nativeStatus.available, true);
    assert.equal(motionStatus.available, true);
    assert.equal(nativeStatus.screenAngle, angle);
    assert.equal(motionStatus.screenAngle, angle);
    assert.equal(nativeStatus.mode, 'always');
    assert.ok(nativeStatus.sampleCount >= 1);
    assert.ok(motionStatus.sampleCount >= 1);
    assert.ok(typeof nativeStatus.source === 'string' && nativeStatus.source.length > 0);
    assert.ok(typeof motionStatus.source === 'string' && motionStatus.source.length > 0);
  }
});

test('adversarial fail-closed tests: NaN/Infinity, bad timestamps, 5s hitch clamp, spike clamp, flush/reset, and unconditional zero roll', async () => {
  const { createGyroController, GYRO_DEFAULTS } = await loadGyro();

  // 1. Non-finite inputs across all ingestion paths are ignored without poisoning state
  const ctrl = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 90 });
  ctrl.pushAngularVelocity(NaN, 1, 0, 0.016, 90);
  ctrl.pushAngularVelocity(1, Infinity, 0, 0.016, 90);
  ctrl.pushAngularVelocity(1, 0, -Infinity, 0.016, 90);
  ctrl.pushAngularVelocity(1, 0, 0, NaN, 90);
  ctrl.pushAngularVelocity(1, 0, 0, -0.016, 90);
  ctrl.pushAngularVelocity(1, 0, 0, 0, 90);
  ctrl.pushNativeSample(NaN, 0, 0, 1_000_000_000, 90);
  ctrl.pushNativeSample(1, 0, 0, NaN, 90);
  ctrl.pushNativeSample(1, 0, 0, Infinity, 90);
  ctrl.pushDeviceMotion(null, 0.016, 90);
  ctrl.pushDeviceMotion({}, 0.016, 90);
  ctrl.pushDeviceMotion({ alpha: 0, beta: NaN, gamma: 20 }, 0.016, 90);
  ctrl.pushDeviceMotion({ alpha: 0, beta: 20, gamma: Infinity }, 0.016, 90);
  const afterGarbage = ctrl.consume({ aiming: false, weapon: 'rifle' });
  assertExactZero(afterGarbage.yawDelta, 'non-finite inputs must yield 0 yawDelta');
  assertExactZero(afterGarbage.pitchDelta, 'non-finite inputs must yield 0 pitchDelta');
  assert.ok(Object.is(afterGarbage.rollDelta, 0));

  // Valid sample after garbage still works cleanly
  ctrl.pushAngularVelocity(-0.5, -0.25, 0, 0.02, 90);
  const recovered = ctrl.consume({ aiming: false, weapon: 'rifle' });
  assertApprox(recovered.yawDelta, -0.01, 1e-9, 'controller must recover after bad inputs');
  assertApprox(recovered.pitchDelta, 0.005, 1e-9, 'controller must recover pitch after bad inputs');

  // 2. Non-monotonic and negative timestamps are ignored
  const tsCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 90 });
  tsCtrl.pushNativeSample(-1.0, 0, 0, 5_000_000_000, 90); // anchor
  tsCtrl.pushNativeSample(-1.0, 0, 0, 5_016_000_000, 90); // valid 16ms
  assertApprox(tsCtrl.consume().yawDelta, -0.016, 1e-9, 'valid forward native sample');
  tsCtrl.pushNativeSample(-2.0, 0, 0, 5_016_000_000, 90); // dt === 0 -> ignored
  tsCtrl.pushNativeSample(-2.0, 0, 0, 4_900_000_000, 90); // dt < 0 -> ignored
  tsCtrl.pushNativeSample(-2.0, 0, 0, 5_015_999_999, 90); // 1ns backward -> ignored
  const ignoredTs = tsCtrl.consume();
  assertExactZero(ignoredTs.yawDelta, 'non-monotonic timestamps must be ignored');
  assertExactZero(ignoredTs.pitchDelta, 'non-monotonic timestamps must be ignored');
  tsCtrl.pushNativeSample(-1.0, 0, 0, 5_032_000_000, 90); // next valid 16ms after 5_016_000_000
  assertApprox(tsCtrl.consume().yawDelta, -0.016, 1e-9, 'monotonic tracking resumes cleanly');

  // 3. 5-second frame hitch clamps dt to maxDtSec (0.05s) — using rate=1.0 separates dt clamp (0.05) from step clamp (0.45)
  const hitchNative = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 90 });
  hitchNative.pushNativeSample(1.0, -1.0, 0, 10_000_000_000, 90);
  hitchNative.pushNativeSample(1.0, -1.0, 0, 15_000_000_000, 90); // +5.0s hitch
  const hitchOut = hitchNative.consume();
  assertApprox(hitchOut.yawDelta, GYRO_DEFAULTS.maxDtSec, 1e-9, '5s native hitch yawDelta clamped by maxDtSec');
  assertApprox(hitchOut.pitchDelta, GYRO_DEFAULTS.maxDtSec, 1e-9, '5s native hitch pitchDelta clamped by maxDtSec');
  assert.ok(Object.is(hitchOut.rollDelta, 0));

  const hitchDirect = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 90 });
  hitchDirect.pushAngularVelocity(-1.0, 1.0, 0, 5.0, 90);
  const hitchDirectOut = hitchDirect.consume();
  assertApprox(hitchDirectOut.yawDelta, -GYRO_DEFAULTS.maxDtSec, 1e-9, '5s pushAngularVelocity clamped by maxDtSec');
  assertApprox(hitchDirectOut.pitchDelta, -GYRO_DEFAULTS.maxDtSec, 1e-9, '5s pushAngularVelocity pitch clamped by maxDtSec');

  // 4. Extreme angular velocity spike clamped by maxRadPerSec (12.0) and maxStepRad (0.45)
  const rateSpikeCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 90 });
  rateSpikeCtrl.pushAngularVelocity(500, -500, 999, 0.01, 90);
  const rateSpikeOut = rateSpikeCtrl.consume();
  assert.ok(Math.abs(rateSpikeOut.yawDelta) <= GYRO_DEFAULTS.maxRadPerSec * 0.01 + 1e-9, 'single-frame angular velocity must clamp to maxRadPerSec');
  assert.ok(Math.abs(rateSpikeOut.pitchDelta) <= GYRO_DEFAULTS.maxRadPerSec * 0.01 + 1e-9, 'single-frame pitch velocity must clamp to maxRadPerSec');
  assert.ok(Object.is(rateSpikeOut.rollDelta, 0));

  const stepSpikeCtrl = createGyroController({ mode: 'always', sensitivity: 2.5, deadzoneRadPerSec: 0, screenAngle: 90 });
  for (let i = 0; i < 10; i += 1) {
    stepSpikeCtrl.pushAngularVelocity(12.0, -12.0, 12.0, 0.05, 90);
  }
  const stepSpikeOut = stepSpikeCtrl.consume();
  assertApprox(stepSpikeOut.yawDelta, GYRO_DEFAULTS.maxStepRad, 1e-9, 'accumulated yawDelta clamped to +maxStepRad');
  assertApprox(stepSpikeOut.pitchDelta, GYRO_DEFAULTS.maxStepRad, 1e-9, 'accumulated pitchDelta clamped to +maxStepRad');
  assert.ok(Object.is(stepSpikeOut.rollDelta, 0));

  for (let i = 0; i < 10; i += 1) {
    stepSpikeCtrl.pushAngularVelocity(-12.0, 12.0, -12.0, 0.05, 90);
  }
  const negStepOut = stepSpikeCtrl.consume();
  assertApprox(negStepOut.yawDelta, -GYRO_DEFAULTS.maxStepRad, 1e-9, 'accumulated negative yawDelta clamped to -maxStepRad');
  assertApprox(negStepOut.pitchDelta, -GYRO_DEFAULTS.maxStepRad, 1e-9, 'accumulated negative pitchDelta clamped to -maxStepRad');
  assert.ok(Object.is(negStepOut.rollDelta, 0));

  // 5. flush() and reset() clear pending deltas AND timestamp anchor (pause/resume never snaps)
  for (const method of ['flush', 'reset']) {
    const pauseCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, screenAngle: 90 });
    pauseCtrl.pushNativeSample(-1.0, -1.0, 0, 1_000_000_000, 90);
    pauseCtrl.pushNativeSample(-1.0, -1.0, 0, 1_020_000_000, 90);
    pauseCtrl[method]();
    const afterClear = pauseCtrl.consume();
    assertExactZero(afterClear.yawDelta, `${method}() must clear pending yawDelta`);
    assertExactZero(afterClear.pitchDelta, `${method}() must clear pending pitchDelta`);
    assert.ok(Object.is(afterClear.rollDelta, 0));

    // Resuming 8 seconds later must re-anchor with 0 delta rather than jumping
    pauseCtrl.pushNativeSample(-1.0, -1.0, 0, 9_020_000_000, 90);
    const onResume = pauseCtrl.consume();
    assertExactZero(onResume.yawDelta, `${method}() must clear timestamp anchor so resume does not snap`);
    assertExactZero(onResume.pitchDelta, `${method}() must clear timestamp anchor so resume does not snap`);
  }

  // 6. Unconditional rollDelta === 0 across all orientations, weapons, invertY, and extreme roll
  for (const angle of [0, 90, 180, 270]) {
    for (const invertY of [false, true]) {
      for (const weapon of ['rifle', 'sniper', 'pistol', 'knife']) {
        const rollCtrl = createGyroController({ mode: 'always', sensitivity: 2.5, invertY, screenAngle: angle });
        rollCtrl.pushAngularVelocity(1.5, -1.2, 10.0, 0.02, angle);
        const out = rollCtrl.consume({ aiming: true, weapon });
        assert.ok(
          Object.is(out.rollDelta, 0),
          `rollDelta must unconditionally be +0 (angle=${angle}, invertY=${invertY}, weapon=${weapon}, got ${out.rollDelta})`,
        );
      }
    }
  }
});

test('checkGyroContract enforces positive and adversarial repository invariants on synthetic fixtures', (t) => {
  const validFiles = validSyntheticRepoFiles();
  const validDir = withTempRepo(t, validFiles);
  const passResult = checkGyroContract(validDir);
  assert.equal(passResult.passed, true, `valid synthetic repo should pass: ${passResult.errors.join('; ')}`);
  assert.deepEqual(passResult.errors, []);

  // Plain-dot (non-optional) calls in src/main.js must also pass
  const plainDotMain = {
    ...validFiles,
    'src/main.js': validFiles['src/main.js']
      .replace('gyro?.flush?.()', 'gyro.flush()')
      .replace('ui.addScopeSway?.(', 'ui.addScopeSway('),
  };
  const plainDotRes = checkGyroContract(withTempRepo(t, plainDotMain));
  assert.equal(plainDotRes.passed, true, `plain-dot main.js should pass: ${plainDotRes.errors.join('; ')}`);

  // Missing src/gyro-aim.js fails
  const noGyro = { ...validFiles };
  delete noGyro['src/gyro-aim.js'];
  assert.equal(checkGyroContract(withTempRepo(t, noGyro)).passed, false);

  // Comment-only spoof in src/main.js fails
  const spoofedMain = {
    ...validFiles,
    'src/main.js': [
      "// import { createGyroController } from './gyro-aim.js';",
      '// window.__emberGyroPush = () => gyro.pushNativeSample();',
      "// window.addEventListener('devicemotion', () => gyro.pushDeviceMotion());",
      '// ui.addScopeSway(); function inputsOff() { gyro.flush(); }',
      'function inputsOff() {}',
    ].join('\n'),
  };
  const spoofedMainRes = checkGyroContract(withTempRepo(t, spoofedMain));
  assert.equal(spoofedMainRes.passed, false);
  assert.ok(spoofedMainRes.errors.length >= 4, 'comment-only main.js spoof must trigger multiple failures');

  // Missing fallback sensor or lifecycle unregister in GyroBridge.java fails
  const brokenJava = {
    ...validFiles,
    'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java': [
      'package io.github.denistang.emberquay;',
      'public class GyroBridge {',
      '  // Sensor.TYPE_GAME_ROTATION_VECTOR',
      '  public void start() { sensorManager.registerListener(null, sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE), 0); }',
      '  public void stop() { /* sensorManager.unregisterListener(null); */ }',
      '  public String jsCall() { return "__emberGyroPush"; }',
      '}',
    ].join('\n'),
  };
  const brokenJavaRes = checkGyroContract(withTempRepo(t, brokenJava));
  assert.equal(brokenJavaRes.passed, false);
  assert.ok(brokenJavaRes.errors.some((e) => e.includes('TYPE_GAME_ROTATION_VECTOR')));
  assert.ok(brokenJavaRes.errors.some((e) => e.includes('unregisterListener')));

  // Missing English translation key in src/i18n.js fails
  const brokenI18n = {
    ...validFiles,
    'src/i18n.js': validFiles['src/i18n.js'].replace("    'settings.gyroCalibrate': 'Calibrate Gyroscope',\n", ''),
  };
  const brokenI18nRes = checkGyroContract(withTempRepo(t, brokenI18n));
  assert.equal(brokenI18nRes.passed, false);
  assert.ok(brokenI18nRes.errors.some((e) => e.includes('en missing keys')));
});

test('repository passes checkGyroContract with zero errors', () => {
  const result = checkGyroContract(REPO_ROOT);
  assert.equal(
    result.passed,
    true,
    `Gyro contract gate failed with ${result.errors.length} error(s):\n  - ${result.errors.join('\n  - ')}`,
  );
  assert.deepEqual(result.errors, []);
});
