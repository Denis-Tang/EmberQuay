// Deterministic unit & contract tests for all 12 Phase 3 Mobile FPS Innovations:
// #1 Gyro Micro-Stabilizer & Sniper Breath-Hold Lock, #2a/2b Kinetic Wrist-Flick Gestures,
// #2c Comfort-Safe Gyro Peek-Lean, #3 360° Acoustic Combat Compass, #4 Tactical Momentum Slide,
// #5a Sniper Release-to-Fire Quick-Scope (+ #5b Fire/Cancel Rings), #6 Barrel-Heat & Kill-Streak,
// #7 Interactive HUD Layout Studio, #8 Live Gyro Visualizer, #9 Haptic Wiring,
// #10 Match Performance Passport, #11 Mobile Audio Mix Profile, #12a/b Quick-Ping & Battery Guard.
// Zero browser launches; lazy dynamic imports keep pre-implementation failures cleanly RED.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkMobileInnovationsContract,
  REQUIRED_AUDIO_PROFILES,
  REQUIRED_HUD_CONTROL_IDS,
  REQUIRED_HUD_PRESETS,
} from './gate-mobile-innovations.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

function assertApprox(actual, expected, eps = 1e-6, label = 'value') {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= eps,
    `${label}: expected ${expected} ± ${eps}, got ${actual}`,
  );
}

function assertExactPlusZero(actual, label = 'value') {
  assert.ok(Object.is(actual, 0), `${label}: expected exact +0, got ${Object.is(actual, -0) ? '-0' : actual}`);
}

const moduleCache = new Map();
async function loadModule(relPath, requiredExports = []) {
  if (!moduleCache.has(relPath)) {
    try {
      moduleCache.set(relPath, await import(relPath));
    } catch (err) {
      assert.fail(`${relPath} could not be loaded: ${err?.message ?? err}`);
    }
  }
  const mod = moduleCache.get(relPath);
  for (const name of requiredExports) {
    assert.ok(
      Object.hasOwn(mod, name) && mod[name] !== undefined,
      `${relPath} must export "${name}"`,
    );
  }
  return mod;
}

function withTempRepo(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-gate-mobile-innovations-'));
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
    'src/mobile-innovations.js': [
      'export function createGyroStabilizer() {',
      '  return { process() { return { yawDelta: 0, pitchDelta: 0, rollDelta: 0, breathFocus: 0 }; }, getState() { return { breathFocus: 0 }; }, reset() {} };',
      '}',
      'export function createKineticGestureRecognizer() {',
      '  return { sample() { return { gesture: null }; }, reset() {}, getState() { return { cooldownMs: 0 }; } };',
      '}',
      'export function createGyroPeekController() {',
      '  return { update() { return { lateralOffset: 0, cameraRoll: 0 }; }, reset() {}, getState() { return { lateralOffset: 0, cameraRoll: 0 }; } };',
      '}',
      'export function createTacticalSlideController() {',
      '  return { tryStart() { return false; }, step() { return { active: false, speed: 0, crouchWeight: 0, cameraRoll: 0, slideHopBoost: 1 }; }, cancel() {}, reset() {}, getState() { return { active: false, cameraRoll: 0 }; } };',
      '}',
      'export function createQuickScopeController() {',
      '  return { onFireDown() { return { scoping: false, wantAim: false, fireTap: false, passthrough: true }; }, onFireMove() { return { inCancelZone: false }; }, onFireUp() { return { fireTap: false, cancelled: false }; }, reset() {}, getState() { return { scoping: false, inCancelZone: false }; } };',
      '}',
      'export function createBarrelHeatTracker() {',
      "  return { onShot() {}, onKill() {}, step() {}, reset() {}, getState() { return { heat: 0, tapReady: true, streak: 0, streakTier: 'none' }; } };",
      '}',
      'export function createTacticalPingTracker() {',
      '  return { placePing() {}, getActivePings() { return []; }, clear() {} };',
      '}',
    ].join('\n'),

    'src/acoustic-compass.js': [
      "const KINDS = ['footstep', 'gunshot', 'reload'];",
      'export function createAcousticCompass() {',
      '  const arcs = [];',
      '  function pushEvent(ev) {',
      '    if (!KINDS.includes(ev?.kind)) return;',
      '    const bearingRad = Math.atan2(ev.sourceX - ev.listenerX, -(ev.sourceZ - ev.listenerZ));',
      '    arcs.push({ bearingRad, kind: ev.kind, opacity: 1, width: 0.4 });',
      '  }',
      '  function getArcs() { return arcs.slice(0, 6); }',
      '  function clear() { arcs.length = 0; }',
      '  return { pushEvent, getArcs, clear };',
      '}',
    ].join('\n'),

    'src/hud-customizer.js': [
      "export const HUD_CONTROL_IDS = Object.freeze(['stick', 'fire', 'aim', 'jump', 'crouch', 'reload', 'heavy', 'weapons', 'pause']);",
      'export const HUD_LAYOUT_PRESETS = Object.freeze({',
      "  '2-finger': { preset: '2-finger', controls: {} },",
      "  '3-finger-claw': { preset: '3-finger-claw', controls: {} },",
      "  '4-finger-pro': { preset: '4-finger-pro', controls: {} },",
      '});',
      'export function clampControlBox(box) { return box; }',
      "export function sanitizeHudLayout(raw) { return raw ?? HUD_LAYOUT_PRESETS['2-finger']; }",
      "export function encodeHudLayoutCode() { return 'EQHUD1:e30='; }",
      "export function decodeHudLayoutCode(code) { return typeof code === 'string' && code.startsWith('EQHUD1:') ? HUD_LAYOUT_PRESETS['2-finger'] : null; }",
      "export function loadHudLayout() { return HUD_LAYOUT_PRESETS['2-finger']; }",
      'export function saveHudLayout() {}',
    ].join('\n'),

    'src/perf-passport.js': [
      'export function createPerfPassport() {',
      '  const buckets = new Uint32Array(256);',
      '  function recordFrame() { buckets[0] += 1; }',
      "  function summarize() { const grades = ['S+', 'S', 'A', 'B', 'C']; return { frames: buckets[0], grade: grades[0], adviceKey: 'passport.optimal' }; }",
      '  function reset() { buckets.fill(0); }',
      '  return { recordFrame, summarize, reset };',
      '}',
    ].join('\n'),

    'src/audio.js': [
      "export const AUDIO_PROFILES = Object.freeze(['studio', 'speaker', 'earbuds']);",
      'export function getAudioProfileConfig(profile) {',
      "  if (profile === 'speaker') return { presenceGainDb: 3.5, lowCutHz: 150, highShelfDb: 0, compressorRatio: 6, stereoWidth: 0.85 };",
      "  if (profile === 'earbuds') return { presenceGainDb: 0.5, lowCutHz: 45, highShelfDb: -3, compressorRatio: 5, stereoWidth: 1.0 };",
      '  return { presenceGainDb: 0, lowCutHz: 20, highShelfDb: 0, compressorRatio: 5, stereoWidth: 1.0 };',
      '}',
      'export function createAudio() {',
      "  let activeProfile = 'studio';",
      '  function setProfile(p) { activeProfile = AUDIO_PROFILES.includes(p) ? p : "studio"; }',
      '  return { setProfile, getProfile: () => activeProfile };',
      '}',
    ].join('\n'),

    'src/controls.js': [
      "import { AUDIO_PROFILES } from './audio.js';",
      "import { HUD_LAYOUT_PRESETS } from './hud-customizer.js';",
      'export function loadSettings(saved) {',
      '  return {',
      '    gyroBreathFocus: saved?.gyroBreathFocus !== false,',
      '    kineticGestures: saved?.kineticGestures === true,',
      '    gyroPeekLean: saved?.gyroPeekLean === true,',
      '    tacticalSlide: saved?.tacticalSlide !== false,',
      '    sniperReleaseFire: saved?.sniperReleaseFire === true,',
      '    acousticCompass: saved?.acousticCompass !== false,',
      "    audioProfile: AUDIO_PROFILES.includes(saved?.audioProfile) ? saved.audioProfile : 'studio',",
      "    hudPreset: Object.hasOwn(HUD_LAYOUT_PRESETS, saved?.hudPreset) ? saved.hudPreset : '2-finger',",
      '  };',
      '}',
    ].join('\n'),

    'src/touch-controls.js': [
      "import { sanitizeHudLayout, clampControlBox } from './hud-customizer.js';",
      'export function mountTouchControls() {',
      "  const fireRingCls = 'eq-touch-fire-ring';",
      "  const cancelRingCls = 'eq-touch-cancel-ring';",
      '  function setFireTelemetry({ barrelHeat, ammoRatio, tapReady, inCancelZone }) { return [fireRingCls, cancelRingCls, barrelHeat, ammoRatio, tapReady, inCancelZone]; }',
      '  function applyHudLayout(layout, viewport, safeInsets) { return clampControlBox({ left: 0, top: 0, width: 64, height: 64 }, viewport, safeInsets) && sanitizeHudLayout(layout); }',
      '  return { setFireTelemetry, applyHudLayout };',
      '}',
    ].join('\n'),

    'src/ui.js': [
      "import { encodeHudLayoutCode, decodeHudLayoutCode } from './hud-customizer.js';",
      'export function createUI(settings) {',
      '  const html = `',
      '    <div class="eq-acoustic-compass" data-eq="acoustic-compass"></div>',
      '    <div class="eq-battery-banner" data-eq="battery-banner" hidden></div>',
      '    <div class="eq-hud-studio" data-eq="hud-studio" hidden><input data-eq="hud-layout-code"></div>',
      '    <canvas class="eq-gyro-vis" data-eq="gyro-vis" width="160" height="80"></canvas>',
      '    <section class="eq-perf-passport" data-eq="perf-passport"></section>',
      '  `;',
      '  function setAcousticCompass(arcs) { return arcs; }',
      '  function setPerfPassport(summary) { return summary; }',
      '  function setBatteryStatus(info) { return info; }',
      '  function sync() {',
      '    return [html, encodeHudLayoutCode, decodeHudLayoutCode, settings.gyroBreathFocus, settings.kineticGestures, settings.gyroPeekLean, settings.tacticalSlide, settings.sniperReleaseFire, settings.acousticCompass, settings.audioProfile, settings.hudPreset];',
      '  }',
      '  return { setAcousticCompass, setPerfPassport, setBatteryStatus, sync };',
      '}',
    ].join('\n'),

    'src/i18n.js': [
      'const MESSAGES = {',
      '  zh: {',
      "    'settings.gyroBreathFocus': '陀螺仪微抖稳瞄与屏息锁稳',",
      "    'settings.kineticGestures': '甩腕换弹与快切手枪手势',",
      "    'settings.gyroPeekLean': '开镜陀螺仪侧身探头',",
      "    'settings.tacticalSlide': '冲刺战术滑铲',",
      "    'settings.sniperReleaseFire': '狙击松手即射瞬镜',",
      "    'settings.acousticCompass': '360° 声源方向罗盘',",
      "    'settings.hudStudio': '自定义触控布局工坊',",
      "    'settings.hudPreset': '触控布局方案',",
      "    'settings.gyroVis': '实时陀螺仪曲线校准器',",
      "    'passport.title': '本局性能护照',",
      "    'settings.audioProfile': '移动端音频混音模式',",
      "    'hud.lowBattery': '电量偏低，已建议开启省电稳帧',",
      "    'hud.tacticalPing': '战术快捷标记',",
      '  },',
      '  en: {',
      "    'settings.gyroBreathFocus': 'Gyro Micro-Stabilizer & Breath-Hold',",
      "    'settings.kineticGestures': 'Kinetic Wrist-Flick Gestures',",
      "    'settings.gyroPeekLean': 'ADS Gyro Peek-Lean',",
      "    'settings.tacticalSlide': 'Tactical Momentum Slide',",
      "    'settings.sniperReleaseFire': 'Sniper Release-to-Fire Quick-Scope',",
      "    'settings.acousticCompass': '360° Acoustic Combat Compass',",
      "    'settings.hudStudio': 'Interactive HUD Layout Studio',",
      "    'settings.hudPreset': 'HUD Layout Preset',",
      "    'settings.gyroVis': 'Live Gyro Aim Visualizer',",
      "    'passport.title': 'Match Performance Passport',",
      "    'settings.audioProfile': 'Mobile Audio Mix Profile',",
      "    'hud.lowBattery': 'Low battery detected — power-save suggested',",
      "    'hud.tacticalPing': 'Tactical Quick-Ping',",
      '  },',
      '};',
    ].join('\n'),

    'src/style.css': [
      '.eq-acoustic-compass { position: absolute; pointer-events: none; }',
      '.eq-hud-studio { position: fixed; inset: 0; }',
      '.eq-gyro-vis { width: 160px; height: 80px; }',
      '.eq-touch-fire-ring { position: absolute; inset: 0; }',
      '.eq-touch-cancel-ring { position: absolute; inset: -12px; }',
      '.eq-perf-passport { display: grid; gap: 8px; }',
      '.eq-battery-banner { position: absolute; top: 8px; }',
    ].join('\n'),

    'src/main.js': [
      'import {',
      '  createGyroStabilizer,',
      '  createKineticGestureRecognizer,',
      '  createGyroPeekController,',
      '  createTacticalSlideController,',
      '  createQuickScopeController,',
      '  createBarrelHeatTracker,',
      '  createTacticalPingTracker,',
      "} from './mobile-innovations.js';",
      "import { createAcousticCompass } from './acoustic-compass.js';",
      "import { loadHudLayout, saveHudLayout } from './hud-customizer.js';",
      "import { createPerfPassport } from './perf-passport.js';",
      'const gyroStabilizer = createGyroStabilizer();',
      'const kineticGestures = createKineticGestureRecognizer();',
      'const gyroPeek = createGyroPeekController();',
      'const tacticalSlide = createTacticalSlideController();',
      'const quickScope = createQuickScopeController();',
      'const barrelHeat = createBarrelHeatTracker();',
      'const tacticalPing = createTacticalPingTracker();',
      'const acousticCompass = createAcousticCompass();',
      'const perfPassport = createPerfPassport();',
      'const activeHudLayout = loadHudLayout();',
      'saveHudLayout(activeHudLayout);',
      'audio.setProfile(settings.audioProfile);',
      'window.__emberAndroidBattery = (pct, charging) => ui.setBatteryStatus({ pct, charging });',
      'function poseCamera(camera, player) { camera.rotation.set(player.pitch, player.yaw, 0); }',
      "function fireHaptic() { window.emberAndroid?.hapticTap?.('slide'); }",
      'export { gyroStabilizer, kineticGestures, gyroPeek, tacticalSlide, quickScope, barrelHeat, tacticalPing, acousticCompass, perfPassport, poseCamera, fireHaptic };',
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------
// 1. Innovation #1: Gyro Micro-Stabilizer & Sniper Breath-Hold Lock
// ---------------------------------------------------------------------------

test('#1 Gyro Micro-Stabilizer & Sniper Breath-Hold Lock: damps ADS hand tremor >= 50%, passes fast flicks >= 95% 1:1, enforces +0 rollDelta & NaN fail-closed', async () => {
  const { createGyroStabilizer } = await loadModule('../src/mobile-innovations.js', ['createGyroStabilizer']);
  const stab = createGyroStabilizer();

  // Disabled passes 1:1 linearly with exact +0 rollDelta
  const disabledOut = stab.process({
    yawDelta: 0.0005,
    pitchDelta: -0.0004,
    dtSec: 0.01,
    aiming: true,
    weapon: 'sniper',
    focusHeld: false,
    enabled: false,
  });
  assertApprox(disabledOut.yawDelta, 0.0005, 1e-9, 'disabled yaw passthrough');
  assertApprox(disabledOut.pitchDelta, -0.0004, 1e-9, 'disabled pitch passthrough');
  assertExactPlusZero(disabledOut.rollDelta, 'disabled rollDelta');
  assert.equal(stab.getState().breathFocus, 0, 'breathFocus stays 0 when disabled');

  // Low-velocity hand tremor while scoped (|rate| = 0.05 rad/s) sustained >= 180 ms (400 ms)
  let lastOut = null;
  for (let i = 0; i < 40; i += 1) {
    lastOut = stab.process({
      yawDelta: 0.0004,
      pitchDelta: -0.0003,
      dtSec: 0.01,
      aiming: true,
      weapon: 'sniper',
      focusHeld: false,
      enabled: true,
    });
    assertExactPlusZero(lastOut.rollDelta, `scoped tremor frame ${i} rollDelta`);
  }
  const engagedState = stab.getState();
  assert.ok(
    engagedState.breathFocus > 0.3 && engagedState.breathFocus <= 1.0,
    `sustained ADS tremor must engage breathFocus in (0.3, 1], got ${engagedState.breathFocus}`,
  );
  assert.ok(
    Math.abs(lastOut.yawDelta) <= 0.0004 * 0.5 + 1e-9,
    `micro-jitter yaw must be damped >= 50% (<= 0.0002), got ${lastOut.yawDelta}`,
  );
  assert.ok(
    Math.abs(lastOut.pitchDelta) <= 0.0003 * 0.5 + 1e-9,
    `micro-jitter pitch must be damped >= 50% (<= 0.00015), got ${lastOut.pitchDelta}`,
  );

  // Deliberate flick (|rate| = ~1.44 rad/s > 0.45 rad/s) immediately passes >= 95% 1:1 linear
  const flick = stab.process({
    yawDelta: 0.012,
    pitchDelta: -0.008,
    dtSec: 0.01,
    aiming: true,
    weapon: 'sniper',
    focusHeld: false,
    enabled: true,
  });
  assert.ok(
    flick.yawDelta > 0 && flick.yawDelta >= 0.012 * 0.95 && flick.yawDelta <= 0.012 * 1.01,
    `deliberate yaw flick must pass >= 95% 1:1 without lag, got ${flick.yawDelta}`,
  );
  assert.ok(
    flick.pitchDelta < 0 && Math.abs(flick.pitchDelta) >= 0.008 * 0.95 && Math.abs(flick.pitchDelta) <= 0.008 * 1.01,
    `deliberate pitch flick must pass >= 95% 1:1 without lag, got ${flick.pitchDelta}`,
  );
  assertExactPlusZero(flick.rollDelta, 'flick rollDelta');

  // Explicit focusHeld engages damping rapidly even before 180 ms
  stab.reset();
  assert.equal(stab.getState().breathFocus, 0, 'reset clears breathFocus');
  let focusOut = null;
  for (let i = 0; i < 12; i += 1) {
    focusOut = stab.process({
      yawDelta: 0.0004,
      pitchDelta: 0.0003,
      dtSec: 0.01,
      aiming: true,
      weapon: 'sniper',
      focusHeld: true,
      enabled: true,
    });
    assertExactPlusZero(focusOut.rollDelta, 'focusHeld rollDelta');
  }
  assert.ok(stab.getState().breathFocus > 0, 'focusHeld must engage breathFocus');
  assert.ok(Math.abs(focusOut.yawDelta) <= 0.0004 * 0.5 + 1e-9, 'focusHeld must damp micro-jitter >= 50%');

  // Non-finite inputs fail closed with exact 0
  for (const bad of [
    { yawDelta: NaN, pitchDelta: 0.01, dtSec: 0.01, aiming: true, weapon: 'sniper', focusHeld: false, enabled: true },
    { yawDelta: 0.01, pitchDelta: Infinity, dtSec: 0.01, aiming: true, weapon: 'sniper', focusHeld: false, enabled: true },
    { yawDelta: 0.01, pitchDelta: 0.01, dtSec: 0, aiming: true, weapon: 'sniper', focusHeld: false, enabled: true },
    { yawDelta: 0.01, pitchDelta: 0.01, dtSec: -0.02, aiming: true, weapon: 'sniper', focusHeld: false, enabled: true },
  ]) {
    const out = stab.process(bad);
    assert.equal(out.yawDelta, 0, 'non-finite input yawDelta must fail closed to 0');
    assert.equal(out.pitchDelta, 0, 'non-finite input pitchDelta must fail closed to 0');
    assertExactPlusZero(out.rollDelta, 'non-finite input rollDelta');
  }
});

// ---------------------------------------------------------------------------
// 2. Innovation #2a/2b: Kinetic Wrist-Flick Gesture Recognizer
// ---------------------------------------------------------------------------

test('#2a/2b Kinetic Wrist-Flick Gesture Recognizer: emits reload & quickSidearm on sharp impulses while blocking gentle tilts, 1 ms glitches, cooldown & dead/disabled states', async () => {
  const { createKineticGestureRecognizer } = await loadModule('../src/mobile-innovations.js', [
    'createKineticGestureRecognizer',
  ]);
  const rec = createKineticGestureRecognizer();

  const feedImpulse = ({ rollRate, frames, dtSec, startMs, enabled = true, magFull = false, magEmpty = false, alive = true, weapon = 'rifle' }) => {
    const emitted = [];
    let now = startMs;
    for (let i = 0; i < frames; i += 1) {
      const res = rec.sample({ rollRate, dtSec, enabled, magFull, magEmpty, alive, weapon, nowMs: now });
      if (res?.gesture) emitted.push(res.gesture);
      now += dtSec * 1000;
    }
    // Two settling frames at 0 rad/s
    for (let i = 0; i < 2; i += 1) {
      const res = rec.sample({ rollRate: 0, dtSec, enabled, magFull, magEmpty, alive, weapon, nowMs: now });
      if (res?.gesture) emitted.push(res.gesture);
      now += dtSec * 1000;
    }
    return { emitted, endMs: now };
  };

  // Sharp flick (4.2 rad/s for 75 ms >= 45 ms) with partial mag -> 'reload'
  const r1 = feedImpulse({ rollRate: 4.2, frames: 5, dtSec: 0.015, startMs: 1000, magFull: false, magEmpty: false });
  assert.deepEqual(r1.emitted, ['reload'], `sharp flick with partial mag must emit reload once, got ${JSON.stringify(r1.emitted)}`);

  // Inside 650 ms refractory cooldown -> strictly { gesture: null }
  const cooldownTry = feedImpulse({ rollRate: 4.8, frames: 5, dtSec: 0.015, startMs: 1250, magFull: false, magEmpty: false });
  assert.deepEqual(cooldownTry.emitted, [], 'event inside 650 ms cooldown must emit no gesture');

  // After > 650 ms cooldown with empty rifle mag and negative roll flick -> 'quickSidearm'
  const r2 = feedImpulse({ rollRate: -4.2, frames: 5, dtSec: 0.015, startMs: 2100, magFull: false, magEmpty: true, weapon: 'rifle' });
  assert.deepEqual(r2.emitted, ['quickSidearm'], `sharp flick on empty rifle must emit quickSidearm, got ${JSON.stringify(r2.emitted)}`);

  // Pistol empty must NOT emit quickSidearm
  rec.reset();
  const pistolEmpty = feedImpulse({ rollRate: 4.5, frames: 5, dtSec: 0.015, startMs: 3000, magFull: false, magEmpty: true, weapon: 'pistol' });
  assert.ok(!pistolEmpty.emitted.includes('quickSidearm'), 'pistol empty must never emit quickSidearm');

  // Strict anti-false-trigger: gentle aiming/tilting (1.8 rad/s sustained 300 ms)
  rec.reset();
  const gentle = feedImpulse({ rollRate: 1.8, frames: 20, dtSec: 0.015, startMs: 4000, magFull: false, magEmpty: false });
  assert.deepEqual(gentle.emitted, [], 'gentle aiming tilt (<= 1.8 rad/s) must never trigger gesture');

  // Strict anti-false-trigger: single-frame 1 ms sensor glitch
  rec.reset();
  const glitch1 = rec.sample({ rollRate: 15.0, dtSec: 0.001, enabled: true, magFull: false, magEmpty: false, alive: true, weapon: 'rifle', nowMs: 5000 });
  const glitch2 = rec.sample({ rollRate: 0, dtSec: 0.016, enabled: true, magFull: false, magEmpty: false, alive: true, weapon: 'rifle', nowMs: 5016 });
  assert.equal(glitch1.gesture, null, '1 ms sensor glitch must return gesture: null');
  assert.equal(glitch2.gesture, null, 'post-glitch settle must return gesture: null');

  // Disabled or dead state must never trigger
  rec.reset();
  assert.deepEqual(feedImpulse({ rollRate: 5.0, frames: 5, dtSec: 0.015, startMs: 6000, enabled: false }).emitted, []);
  rec.reset();
  assert.deepEqual(feedImpulse({ rollRate: 5.0, frames: 5, dtSec: 0.015, startMs: 7000, alive: false }).emitted, []);

  // NaN / Infinity inputs fail closed
  const bad = rec.sample({ rollRate: NaN, dtSec: 0.015, enabled: true, magFull: false, magEmpty: false, alive: true, weapon: 'rifle', nowMs: 8000 });
  assert.equal(bad.gesture, null, 'NaN rollRate must emit gesture: null');
  assert.ok(rec.getState() && typeof rec.getState() === 'object', 'getState() returns state object');
});

// ---------------------------------------------------------------------------
// 3. Innovation #2c: Comfort-Safe Gyro Peek-Lean
// ---------------------------------------------------------------------------

test('#2c Comfort-Safe Gyro Peek-Lean: smoothly peeks within [-0.26, 0.26] m, clamps via canOccupyOffset, returns to 0 on hipfire/dead/disabled, and enforces cameraRoll === +0', async () => {
  const { createGyroPeekController } = await loadModule('../src/mobile-innovations.js', ['createGyroPeekController']);
  const peek = createGyroPeekController();

  // Deadzone (|rollRad| <= 0.14 rad) stays at 0
  for (let i = 0; i < 20; i += 1) {
    const out = peek.update({ rollRad: 0.10, aiming: true, alive: true, enabled: true, dtSec: 0.016, canOccupyOffset: () => true });
    assert.equal(out.lateralOffset, 0, 'roll inside 0.14 rad deadzone must stay at 0');
    assertExactPlusZero(out.cameraRoll, 'deadzone cameraRoll');
  }

  // Sustained positive roll while ADS smoothly peeks within [-0.26, 0.26]
  let posOut = null;
  for (let i = 0; i < 60; i += 1) {
    posOut = peek.update({ rollRad: 0.45, aiming: true, alive: true, enabled: true, dtSec: 0.016, canOccupyOffset: () => true });
    assert.ok(Math.abs(posOut.lateralOffset) <= 0.26 + 1e-9, `lateralOffset exceeded 0.26 m: ${posOut.lateralOffset}`);
    assertExactPlusZero(posOut.cameraRoll, `pos peek frame ${i} cameraRoll`);
  }
  assert.ok(Math.abs(posOut.lateralOffset) > 0.08, `sustained ADS roll should produce noticeable peek, got ${posOut.lateralOffset}`);

  // Extreme roll clamps strictly to [-0.26, 0.26]
  for (let i = 0; i < 60; i += 1) {
    posOut = peek.update({ rollRad: 2.5, aiming: true, alive: true, enabled: true, dtSec: 0.016, canOccupyOffset: () => true });
    assert.ok(Math.abs(posOut.lateralOffset) <= 0.26 + 1e-9, `extreme roll must clamp within 0.26 m, got ${posOut.lateralOffset}`);
    assertExactPlusZero(posOut.cameraRoll, 'extreme roll cameraRoll');
  }

  // Opposite roll yields opposite sign
  peek.reset();
  let negOut = null;
  for (let i = 0; i < 60; i += 1) {
    negOut = peek.update({ rollRad: -0.45, aiming: true, alive: true, enabled: true, dtSec: 0.016, canOccupyOffset: () => true });
    assertExactPlusZero(negOut.cameraRoll, 'neg peek cameraRoll');
  }
  assert.equal(Math.sign(negOut.lateralOffset), -Math.sign(posOut.lateralOffset), 'opposite roll must peek in opposite direction');

  // Collision guard: canOccupyOffset clamps strictly so player NEVER peeks inside solid walls
  peek.reset();
  let wallOut = null;
  for (let i = 0; i < 60; i += 1) {
    wallOut = peek.update({
      rollRad: 0.9,
      aiming: true,
      alive: true,
      enabled: true,
      dtSec: 0.016,
      canOccupyOffset: (off) => Math.abs(off) <= 0.10,
    });
    assert.ok(Math.abs(wallOut.lateralOffset) <= 0.10 + 1e-5, `canOccupyOffset wall limit breached: ${wallOut.lateralOffset}`);
    assertExactPlusZero(wallOut.cameraRoll, 'wall-clamped cameraRoll');
  }
  assert.ok(Math.abs(wallOut.lateralOffset) > 0.04, 'partial unobstructed peek up to wall clearance should still work');

  // Solid wall immediately beside player (canOccupyOffset always false) keeps offset at 0
  peek.reset();
  const blocked = peek.update({ rollRad: 0.9, aiming: true, alive: true, enabled: true, dtSec: 0.05, canOccupyOffset: () => false });
  assert.equal(blocked.lateralOffset, 0, 'fully blocked wall must keep lateralOffset at 0');
  assertExactPlusZero(blocked.cameraRoll, 'blocked cameraRoll');

  // Smooth return to 0 on hipfire
  peek.reset();
  for (let i = 0; i < 40; i += 1) {
    peek.update({ rollRad: 0.6, aiming: true, alive: true, enabled: true, dtSec: 0.016, canOccupyOffset: () => true });
  }
  const beforeHipfire = Math.abs(peek.getState().lateralOffset);
  assert.ok(beforeHipfire > 0.1);
  let hipOut = null;
  for (let i = 0; i < 80; i += 1) {
    hipOut = peek.update({ rollRad: 0.6, aiming: false, alive: true, enabled: true, dtSec: 0.016, canOccupyOffset: () => true });
    assertExactPlusZero(hipOut.cameraRoll, 'hipfire decay cameraRoll');
  }
  assert.ok(Math.abs(hipOut.lateralOffset) < 0.01, `hipfire must return lateralOffset smoothly to 0, got ${hipOut.lateralOffset}`);

  // Dead / disabled return cleanly to 0; NaN fails closed with +0 cameraRoll
  const nanOut = peek.update({ rollRad: NaN, aiming: true, alive: true, enabled: true, dtSec: 0.016, canOccupyOffset: () => true });
  assert.ok(Number.isFinite(nanOut.lateralOffset), 'NaN rollRad must not poison lateralOffset');
  assertExactPlusZero(nanOut.cameraRoll, 'NaN cameraRoll');
  assertExactPlusZero(peek.getState().cameraRoll, 'getState().cameraRoll');
});

// ---------------------------------------------------------------------------
// 4. Innovation #3: 360° Acoustic Combat Compass
// ---------------------------------------------------------------------------

test('#3 360° Acoustic Combat Compass: computes exact Three.js yaw-relative bearings in (-PI, PI], attenuates distance/occlusion, decays over TTL, caps <= 6 arcs', async () => {
  const { createAcousticCompass } = await loadModule('../src/acoustic-compass.js', ['createAcousticCompass']);
  const compass = createAcousticCompass();

  // Yaw = 0: forward = (0, -1), right = (1, 0), left = (-1, 0), behind = (0, 1)
  const casesYaw0 = [
    { label: 'yaw=0 ahead', sx: 0, sz: -10, expected: 0 },
    { label: 'yaw=0 right', sx: 10, sz: 0, expected: Math.PI / 2 },
    { label: 'yaw=0 left', sx: -10, sz: 0, expected: -Math.PI / 2 },
    { label: 'yaw=0 behind', sx: 0, sz: 10, expected: Math.PI },
  ];
  for (const c of casesYaw0) {
    compass.clear();
    compass.pushEvent({
      sourceX: c.sx,
      sourceZ: c.sz,
      listenerX: 0,
      listenerZ: 0,
      listenerYaw: 0,
      kind: 'gunshot',
      occluded: false,
      distance: 10,
      nowMs: 1000,
    });
    const arcs = compass.getArcs(1000);
    assert.equal(arcs.length, 1, `${c.label}: expected 1 arc`);
    assert.ok(arcs[0].bearingRad > -Math.PI && arcs[0].bearingRad <= Math.PI, `${c.label}: bearingRad must be in (-PI, PI]`);
    assertApprox(arcs[0].bearingRad, c.expected, 1e-5, c.label);
  }

  // Yaw = +PI/2: forward = (-sin(PI/2), -cos(PI/2)) = (-1, 0), right = (cos(PI/2), -sin(PI/2)) = (0, -1)
  const casesYaw90 = [
    { label: 'yaw=PI/2 ahead (-X)', sx: -10, sz: 0, expected: 0 },
    { label: 'yaw=PI/2 right (-Z)', sx: 0, sz: -10, expected: Math.PI / 2 },
    { label: 'yaw=PI/2 left (+Z)', sx: 0, sz: 10, expected: -Math.PI / 2 },
    { label: 'yaw=PI/2 behind (+X)', sx: 10, sz: 0, expected: Math.PI },
  ];
  for (const c of casesYaw90) {
    compass.clear();
    compass.pushEvent({
      sourceX: c.sx,
      sourceZ: c.sz,
      listenerX: 0,
      listenerZ: 0,
      listenerYaw: Math.PI / 2,
      kind: 'footstep',
      occluded: false,
      distance: 10,
      nowMs: 2000,
    });
    const arcs = compass.getArcs(2000);
    assert.equal(arcs.length, 1, `${c.label}: expected 1 arc`);
    assertApprox(arcs[0].bearingRad, c.expected, 1e-5, c.label);
  }

  // Supports footstep, gunshot, reload kinds + distance & occlusion attenuation
  compass.clear();
  compass.pushEvent({ sourceX: 0, sourceZ: -4, listenerX: 0, listenerZ: 0, listenerYaw: 0, kind: 'footstep', occluded: false, distance: 4, nowMs: 3000 });
  const closeOpacity = compass.getArcs(3000)[0].opacity;

  compass.clear();
  compass.pushEvent({ sourceX: 0, sourceZ: -28, listenerX: 0, listenerZ: 0, listenerYaw: 0, kind: 'footstep', occluded: false, distance: 28, nowMs: 3000 });
  const farOpacity = compass.getArcs(3000)[0].opacity;
  assert.ok(closeOpacity > farOpacity && farOpacity > 0, `closer sound (${closeOpacity}) must have higher opacity than distant sound (${farOpacity})`);

  compass.clear();
  compass.pushEvent({ sourceX: 8, sourceZ: 0, listenerX: 0, listenerZ: 0, listenerYaw: 0, kind: 'reload', occluded: false, distance: 8, nowMs: 3000 });
  const openArc = compass.getArcs(3000)[0];
  assert.equal(openArc.kind, 'reload');

  compass.clear();
  compass.pushEvent({ sourceX: 8, sourceZ: 0, listenerX: 0, listenerZ: 0, listenerYaw: 0, kind: 'reload', occluded: true, distance: 8, nowMs: 3000 });
  const occludedArc = compass.getArcs(3000)[0];
  assert.ok(openArc.opacity > occludedArc.opacity, `unoccluded (${openArc.opacity}) must exceed occluded (${occludedArc.opacity})`);

  // Smooth decay over TTL (~900-1400 ms) and expiry after 1600 ms
  const midArc = compass.getArcs(3450)[0];
  assert.ok(midArc && midArc.opacity < occludedArc.opacity && midArc.opacity > 0, 'arc opacity must decay smoothly mid-TTL');
  assert.equal(compass.getArcs(4600).length, 0, 'arc must expire cleanly after TTL');

  // Caps concurrent arcs <= 6 under burst spam
  compass.clear();
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    compass.pushEvent({
      sourceX: Math.sin(a) * 10,
      sourceZ: -Math.cos(a) * 10,
      listenerX: 0,
      listenerZ: 0,
      listenerYaw: 0,
      kind: i % 3 === 0 ? 'gunshot' : i % 3 === 1 ? 'footstep' : 'reload',
      occluded: false,
      distance: 10,
      nowMs: 5000 + i,
    });
  }
  const capped = compass.getArcs(5020);
  assert.ok(capped.length >= 1 && capped.length <= 6, `concurrent arcs must be capped <= 6, got ${capped.length}`);

  // Non-finite inputs fail closed
  compass.clear();
  compass.pushEvent({ sourceX: NaN, sourceZ: 0, listenerX: 0, listenerZ: 0, listenerYaw: 0, kind: 'gunshot', occluded: false, distance: 5, nowMs: 6000 });
  compass.pushEvent({ sourceX: 5, sourceZ: Infinity, listenerX: 0, listenerZ: 0, listenerYaw: 0, kind: 'gunshot', occluded: false, distance: 5, nowMs: 6000 });
  compass.pushEvent({ sourceX: 5, sourceZ: 5, listenerX: 0, listenerZ: 0, listenerYaw: NaN, kind: 'gunshot', occluded: false, distance: 5, nowMs: 6000 });
  assert.equal(compass.getArcs(6000).length, 0, 'non-finite compass inputs must be rejected');
});

// ---------------------------------------------------------------------------
// 5. Innovation #4: Tactical Momentum Slide
// ---------------------------------------------------------------------------

test('#4 Tactical Momentum Slide: enforces entry guards & 900 ms cooldown, decays 8.4 -> 3.4 m/s over ~0.52 s with crouchWeight=1 & cameraRoll=+0, supports safe slide-hop <= 1.18', async () => {
  const { createTacticalSlideController } = await loadModule('../src/mobile-innovations.js', [
    'createTacticalSlideController',
  ]);
  const slide = createTacticalSlideController();

  // Rejection guards: each precondition missing must fail to start
  const baseStart = { sprinting: true, speed: 6.2, grounded: true, crouchPressed: true, alive: true, enabled: true, nowMs: 1000 };
  for (const override of [
    { enabled: false },
    { alive: false },
    { grounded: false },
    { sprinting: false },
    { speed: 4.5 },
    { crouchPressed: false },
  ]) {
    slide.tryStart({ ...baseStart, ...override });
    assert.equal(slide.getState().active, false, `slide must not start with override ${JSON.stringify(override)}`);
  }

  // Valid start
  slide.tryStart(baseStart);
  assert.equal(slide.getState().active, true, 'valid sprint + crouch at speed >= 5.2 must start slide');

  const first = slide.step({ dtSec: 0.05, grounded: true, jumpPressed: false, alive: true, moveDirX: 0, moveDirZ: -1 });
  assert.equal(first.active, true);
  assert.ok(first.speed >= 7.0 && first.speed <= 8.6, `initial slide speed should be near 8.4 m/s, got ${first.speed}`);
  assert.equal(first.crouchWeight, 1, 'active slide must force crouchWeight === 1');
  assertExactPlusZero(first.cameraRoll, 'slide start cameraRoll');

  let prevSpeed = first.speed;
  let midStep = first;
  for (let i = 0; i < 8; i += 1) {
    midStep = slide.step({ dtSec: 0.05, grounded: true, jumpPressed: false, alive: true, moveDirX: 0, moveDirZ: -1 });
    assertExactPlusZero(midStep.cameraRoll, `slide frame ${i} cameraRoll`);
    if (midStep.active) {
      assert.ok(midStep.speed <= prevSpeed + 1e-6, `slide speed must decay monotonically (${midStep.speed} > ${prevSpeed})`);
      assert.equal(midStep.crouchWeight, 1);
      prevSpeed = midStep.speed;
    }
  }
  assert.ok(prevSpeed < first.speed - 1.5 && prevSpeed >= 3.0, `late slide speed should decay toward ~3.4 m/s, got ${prevSpeed}`);

  // Expiry past ~0.52 s (total stepped ~0.70 s)
  let endStep = midStep;
  for (let i = 0; i < 6; i += 1) {
    endStep = slide.step({ dtSec: 0.05, grounded: true, jumpPressed: false, alive: true, moveDirX: 0, moveDirZ: -1 });
    assertExactPlusZero(endStep.cameraRoll, 'post-expiry cameraRoll');
  }
  assert.equal(endStep.active, false, 'slide must release cleanly after ~0.52 s expiry');

  // Cooldown (>= 900 ms) blocks immediate re-trigger, allows re-trigger past cooldown
  slide.tryStart({ ...baseStart, nowMs: 1700 });
  assert.equal(slide.getState().active, false, 'slide inside 900 ms cooldown must be rejected');
  slide.tryStart({ ...baseStart, nowMs: 2600 });
  assert.equal(slide.getState().active, true, 'slide past cooldown must start cleanly');

  // Slide-hop jump cancel mid-slide returns capped slideHopBoost in (1.0, 1.18]
  slide.step({ dtSec: 0.12, grounded: true, jumpPressed: false, alive: true, moveDirX: 0, moveDirZ: -1 });
  const hop = slide.step({ dtSec: 0.016, grounded: true, jumpPressed: true, alive: true, moveDirX: 0, moveDirZ: -1 });
  assert.equal(hop.active, false, 'jumpPressed mid-slide must cleanly end slide');
  assert.ok(
    hop.slideHopBoost > 1.0 && hop.slideHopBoost <= 1.18 + 1e-9,
    `slideHopBoost must be in (1.0, 1.18], got ${hop.slideHopBoost}`,
  );
  assertExactPlusZero(hop.cameraRoll, 'slide-hop cameraRoll');

  // Airborne loss, death, cancel, and reset all release cleanly
  slide.reset();
  slide.tryStart({ ...baseStart, nowMs: 5000 });
  assert.equal(slide.getState().active, true);
  const airOut = slide.step({ dtSec: 0.05, grounded: false, jumpPressed: false, alive: true, moveDirX: 0, moveDirZ: -1 });
  assert.equal(airOut.active, false, 'losing ground contact must end slide');
  assertExactPlusZero(airOut.cameraRoll, 'airborne cancel cameraRoll');

  slide.reset();
  slide.tryStart({ ...baseStart, nowMs: 8000 });
  const deadOut = slide.step({ dtSec: 0.05, grounded: true, jumpPressed: false, alive: false, moveDirX: 0, moveDirZ: -1 });
  assert.equal(deadOut.active, false, 'death must end slide');
  assertExactPlusZero(deadOut.cameraRoll, 'death cancel cameraRoll');

  slide.reset();
  slide.tryStart({ ...baseStart, nowMs: 11000 });
  slide.cancel();
  assert.equal(slide.getState().active, false, 'cancel() must end slide');
});

// ---------------------------------------------------------------------------
// 6. Innovation #5a: Sniper Release-to-Fire Quick-Scope
// ---------------------------------------------------------------------------

test('#5a Sniper Release-to-Fire Quick-Scope: scopes on press, fires on normal release, aborts safely in cancel zone (>= 72 px), passes through non-sniper/disabled', async () => {
  const { createQuickScopeController } = await loadModule('../src/mobile-innovations.js', [
    'createQuickScopeController',
  ]);
  const qs = createQuickScopeController();

  // Sniper enabled + alive -> press enters scoping, release inside normal zone fires!
  const down = qs.onFireDown({ weapon: 'sniper', enabled: true, alive: true, x: 700, y: 300 });
  assert.equal(down.scoping, true);
  assert.equal(down.wantAim, true);
  assert.equal(down.fireTap, false);
  assert.equal(Boolean(down.passthrough), false);

  const smallMove = qs.onFireMove({ x: 718, y: 310, cancelZoneRadius: 72 });
  assert.equal(smallMove.inCancelZone, false, 'small drag inside cancelZoneRadius must not cancel');

  const releaseFire = qs.onFireUp();
  assert.equal(releaseFire.fireTap, true, 'release inside normal zone must emit fireTap: true');
  assert.equal(releaseFire.cancelled, false);
  assert.equal(qs.getState().scoping, false);

  // Drag >= 72 px into cancel zone -> safe shot abort without firing!
  qs.onFireDown({ weapon: 'sniper', enabled: true, alive: true, x: 700, y: 300 });
  const cancelMove = qs.onFireMove({ x: 700, y: 220, cancelZoneRadius: 72 });
  assert.equal(cancelMove.inCancelZone, true, 'drag >= 72 px must enter cancel zone');
  assert.equal(qs.getState().inCancelZone, true);

  const releaseAbort = qs.onFireUp();
  assert.equal(releaseAbort.fireTap, false, 'release inside cancel zone must NOT fire');
  assert.equal(releaseAbort.cancelled, true, 'release inside cancel zone must report cancelled: true');
  assert.equal(qs.getState().scoping, false);

  // Non-sniper weapons pass through immediately
  for (const weapon of ['rifle', 'pistol', 'knife']) {
    const pt = qs.onFireDown({ weapon, enabled: true, alive: true, x: 700, y: 300 });
    assert.equal(pt.passthrough, true, `${weapon} must pass through immediately`);
    assert.equal(pt.scoping, false);
    qs.onFireUp();
  }

  // Disabled mode passes through immediately
  const disabledPt = qs.onFireDown({ weapon: 'sniper', enabled: false, alive: true, x: 700, y: 300 });
  assert.equal(disabledPt.passthrough, true, 'disabled sniperReleaseFire must pass through');
  assert.equal(disabledPt.scoping, false);
  qs.onFireUp();

  // Dead player does not scope or fire
  const deadDown = qs.onFireDown({ weapon: 'sniper', enabled: true, alive: false, x: 700, y: 300 });
  assert.equal(deadDown.scoping, false);
  assert.equal(deadDown.fireTap, false);
  qs.reset();
  assert.equal(qs.getState().scoping, false);
});

// ---------------------------------------------------------------------------
// 7. Innovation #6: Barrel-Heat & Kill-Streak Overdrive Telemetry
// ---------------------------------------------------------------------------

test('#6 Barrel-Heat & Kill-Streak Overdrive: clamps heat in [0, 1], tracks tapReady reset beat, decays smoothly, progresses streak tiers none..unstoppable', async () => {
  const { createBarrelHeatTracker } = await loadModule('../src/mobile-innovations.js', [
    'createBarrelHeatTracker',
  ]);
  const tracker = createBarrelHeatTracker();

  const init = tracker.getState();
  assert.equal(init.heat, 0);
  assert.equal(init.streak, 0);
  assert.equal(init.streakTier, 'none');
  assert.equal(init.tapReady, true);

  // Rapid shots increase heat smoothly, clamp <= 1, clear tapReady
  let now = 1000;
  for (let i = 0; i < 40; i += 1) {
    tracker.onShot({ weapon: 'rifle', nowMs: now });
    now += 85;
  }
  const hot = tracker.getState();
  assert.ok(hot.heat > 0.3 && hot.heat <= 1.0, `sustained fire heat must be in (0.3, 1], got ${hot.heat}`);
  assert.equal(hot.tapReady, false, 'immediately after rapid fire tapReady must be false');

  // Stepping forward decays heat smoothly without NaN or negative values and restores tapReady
  let prevHeat = hot.heat;
  for (let i = 0; i < 40; i += 1) {
    now += 50;
    tracker.step(0.05, now);
    const st = tracker.getState();
    assert.ok(Number.isFinite(st.heat) && st.heat >= 0 && st.heat <= prevHeat + 1e-9, `heat must decay smoothly (${st.heat} vs ${prevHeat})`);
    prevHeat = st.heat;
  }
  const cooled = tracker.getState();
  assert.ok(cooled.heat < hot.heat * 0.5, `heat should cool substantially over 2 s, got ${cooled.heat} from ${hot.heat}`);
  assert.equal(cooled.tapReady, true, 'tapReady must return to true after recoil/bloom reset beat');

  // Kill-streak tier progression
  tracker.onKill({ nowMs: now + 100, headshot: false });
  assert.equal(tracker.getState().streak, 1);
  assert.equal(tracker.getState().streakTier, 'none');

  tracker.onKill({ nowMs: now + 500, headshot: true });
  assert.equal(tracker.getState().streak, 2);
  assert.equal(tracker.getState().streakTier, 'double');

  tracker.onKill({ nowMs: now + 900, headshot: false });
  assert.equal(tracker.getState().streak, 3);
  assert.equal(tracker.getState().streakTier, 'triple');

  tracker.onKill({ nowMs: now + 1300, headshot: true });
  assert.equal(tracker.getState().streak, 4);
  assert.equal(tracker.getState().streakTier, 'quad');

  tracker.onKill({ nowMs: now + 1700, headshot: true });
  assert.equal(tracker.getState().streak, 5);
  assert.equal(tracker.getState().streakTier, 'unstoppable');

  // Non-finite step fails closed; reset restores initial state
  tracker.step(NaN, NaN);
  assert.ok(Number.isFinite(tracker.getState().heat));
  tracker.reset();
  assert.equal(tracker.getState().heat, 0);
  assert.equal(tracker.getState().streak, 0);
  assert.equal(tracker.getState().streakTier, 'none');
  assert.equal(tracker.getState().tapReady, true);
});

// ---------------------------------------------------------------------------
// 8. Innovation #7: Interactive HUD Layout Studio (src/hud-customizer.js)
// ---------------------------------------------------------------------------

test('#7 Interactive HUD Layout Studio: enforces control IDs, 3 presets, safe-area box clamping, sanitization, EQHUD1: codec round-trip & corruption rejection, storage safety', async () => {
  const hud = await loadModule('../src/hud-customizer.js', [
    'HUD_CONTROL_IDS',
    'HUD_LAYOUT_PRESETS',
    'clampControlBox',
    'sanitizeHudLayout',
    'encodeHudLayoutCode',
    'decodeHudLayoutCode',
    'loadHudLayout',
    'saveHudLayout',
  ]);

  assert.ok(Object.isFrozen(hud.HUD_CONTROL_IDS), 'HUD_CONTROL_IDS must be frozen');
  assert.deepEqual(hud.HUD_CONTROL_IDS, REQUIRED_HUD_CONTROL_IDS);

  for (const presetId of REQUIRED_HUD_PRESETS) {
    assert.ok(Object.hasOwn(hud.HUD_LAYOUT_PRESETS, presetId), `HUD_LAYOUT_PRESETS must define "${presetId}"`);
  }

  // clampControlBox strictly inside [safeLeft, w - safeRight] x [safeTop, h - safeBottom]
  const viewport = { width: 915, height: 412 };
  const safeInsets = { top: 24, right: 16, bottom: 20, left: 44 };
  for (const box of [
    { left: -80, top: -50, width: 64, height: 64 },
    { left: 950, top: 450, width: 72, height: 72 },
    { left: 200, top: 150, width: 60, height: 60 },
  ]) {
    const clamped = hud.clampControlBox(box, viewport, safeInsets);
    assert.ok(clamped.left >= safeInsets.left - 1e-6, `left ${clamped.left} < safeLeft ${safeInsets.left}`);
    assert.ok(clamped.top >= safeInsets.top - 1e-6, `top ${clamped.top} < safeTop ${safeInsets.top}`);
    assert.ok(clamped.left + clamped.width <= viewport.width - safeInsets.right + 1e-6, 'right edge exceeds safeRight');
    assert.ok(clamped.top + clamped.height <= viewport.height - safeInsets.bottom + 1e-6, 'bottom edge exceeds safeBottom');
  }

  // sanitizeHudLayout clamps scale in [0.8, 1.4], opacity in [0.35, 1.0], validates preset & offsets
  const sanitized = hud.sanitizeHudLayout({
    preset: 'invalid-preset',
    controls: {
      fire: { dx: 0.08, dy: -0.06, scale: 9.9, opacity: 0.02 },
      stick: { dx: -99, dy: Infinity, scale: 0.1, opacity: 4.5 },
      aim: { dx: NaN, dy: 0.03, scale: 1.15, opacity: 0.85 },
      __proto__: { polluted: true },
      rogueControl: { dx: 1, dy: 1, scale: 2, opacity: 1 },
    },
  });
  assert.ok(REQUIRED_HUD_PRESETS.includes(sanitized.preset), `invalid preset must fall back to valid preset, got ${sanitized.preset}`);
  const ctrls = sanitized.controls ?? sanitized;
  assert.ok(ctrls.fire.scale <= 1.4 + 1e-6 && ctrls.fire.scale >= 0.8 - 1e-6, `fire scale must clamp to [0.8, 1.4], got ${ctrls.fire.scale}`);
  assert.ok(ctrls.fire.opacity >= 0.35 - 1e-6 && ctrls.fire.opacity <= 1.0 + 1e-6, `fire opacity must clamp to [0.35, 1.0], got ${ctrls.fire.opacity}`);
  assert.ok(ctrls.stick.scale >= 0.8 - 1e-6 && ctrls.stick.scale <= 1.4 + 1e-6);
  assert.ok(ctrls.stick.opacity >= 0.35 - 1e-6 && ctrls.stick.opacity <= 1.0 + 1e-6);
  assert.ok(Number.isFinite(ctrls.stick.dx) && Number.isFinite(ctrls.stick.dy));
  assert.ok(Number.isFinite(ctrls.aim.dx) && Number.isFinite(ctrls.aim.dy));
  assert.equal(Object.hasOwn(ctrls, 'rogueControl'), false, 'unknown controls must be stripped');
  assert.equal(({}).polluted, undefined, 'prototype must never be polluted');

  // encodeHudLayoutCode & decodeHudLayoutCode round-trip and adversarial rejection
  const customLayout = hud.sanitizeHudLayout({
    preset: '4-finger-pro',
    controls: {
      fire: { dx: 0.06, dy: -0.05, scale: 1.25, opacity: 0.9 },
      aim: { dx: -0.04, dy: 0.02, scale: 0.9, opacity: 0.7 },
    },
  });
  const code = hud.encodeHudLayoutCode(customLayout);
  assert.ok(typeof code === 'string' && code.startsWith('EQHUD1:'), `encoded layout must start with EQHUD1:, got ${code}`);
  const decoded = hud.decodeHudLayoutCode(code);
  assert.ok(decoded && typeof decoded === 'object', 'valid EQHUD1 code must decode');
  assert.equal(decoded.preset, '4-finger-pro');
  const dCtrls = decoded.controls ?? decoded;
  assertApprox(dCtrls.fire.scale, 1.25, 0.02, 'decoded fire.scale');
  assertApprox(dCtrls.fire.opacity, 0.9, 0.02, 'decoded fire.opacity');
  assertApprox(dCtrls.fire.dx, 0.06, 0.02, 'decoded fire.dx');
  assertApprox(dCtrls.fire.dy, -0.05, 0.02, 'decoded fire.dy');

  for (const badCode of [
    null,
    undefined,
    12345,
    '',
    'WRONG:abc',
    'EQHUD1:',
    'EQHUD1:!!!not-valid-base64!!!',
    `EQHUD1:${'A'.repeat(5000)}`,
  ]) {
    assert.equal(hud.decodeHudLayoutCode(badCode), null, `corrupted/oversized code must return null: ${String(badCode).slice(0, 32)}`);
  }

  // Storage safety in Node (no localStorage) and with mock/throwing storage
  const defaultLoaded = hud.loadHudLayout();
  assert.ok(REQUIRED_HUD_PRESETS.includes(defaultLoaded.preset), 'loadHudLayout() without storage must return valid default');
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  hud.saveHudLayout(customLayout, mockStorage);
  const reloaded = hud.loadHudLayout(mockStorage);
  assert.equal(reloaded.preset, '4-finger-pro');
  const throwingStorage = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
  };
  assert.doesNotThrow(() => hud.saveHudLayout(customLayout, throwingStorage));
  assert.ok(REQUIRED_HUD_PRESETS.includes(hud.loadHudLayout(throwingStorage).preset));
});

// ---------------------------------------------------------------------------
// 9. Innovation #10: Match Performance Passport (src/perf-passport.js)
// ---------------------------------------------------------------------------

test('#10 Match Performance Passport: computes accurate avg/1%/0.1% low FPS, p95, DRS, Hz hold, thermal, grade & actionable adviceKey while rejecting pause-gap/NaN outliers', async () => {
  const { createPerfPassport } = await loadModule('../src/perf-passport.js', ['createPerfPassport']);
  const passport = createPerfPassport();

  // Stable 120 Hz run (500 frames @ 8.333 ms)
  for (let i = 0; i < 500; i += 1) {
    passport.recordFrame({ frameMs: 8.333, drsScale: 1.0, targetHz: 120, gyroRateHz: 200, thermalStatus: 0 });
  }
  // Inject invalid/pause-gap outliers that MUST be ignored
  for (const badMs of [NaN, -5, 0, Infinity, 650, 4200]) {
    passport.recordFrame({ frameMs: badMs, drsScale: 1.0, targetHz: 120, gyroRateHz: 200, thermalStatus: 0 });
  }

  const optimal = passport.summarize({ quality: 'high', deviceTier: 'flagship', mapId: 'cyber' });
  assert.equal(optimal.frames, 500, 'invalid/pause-gap frames must not increment frame count');
  assert.ok(optimal.avgFps >= 115 && optimal.avgFps <= 125, `optimal avgFps expected ~120, got ${optimal.avgFps}`);
  assert.ok(optimal.low1Fps >= 110 && optimal.low1Fps <= 125, `optimal low1Fps expected ~120, got ${optimal.low1Fps}`);
  assert.ok(optimal.low01Fps >= 105 && optimal.low01Fps <= 125, `optimal low01Fps expected ~120, got ${optimal.low01Fps}`);
  assert.ok(optimal.p95Ms >= 7.5 && optimal.p95Ms <= 9.5, `optimal p95Ms expected ~8.33, got ${optimal.p95Ms}`);
  assert.ok(optimal.avgDrsPct >= 99 && optimal.avgDrsPct <= 100, `optimal avgDrsPct expected 100, got ${optimal.avgDrsPct}`);
  assert.ok(optimal.hzHoldPct >= 95 && optimal.hzHoldPct <= 100, `optimal hzHoldPct expected ~100, got ${optimal.hzHoldPct}`);
  assert.ok(optimal.gyroHz >= 190 && optimal.gyroHz <= 210, `optimal gyroHz expected ~200, got ${optimal.gyroHz}`);
  assert.equal(optimal.peakThermal, 0);
  assert.ok(['S+', 'S'].includes(optimal.grade), `optimal 120 Hz run must earn S+ or S, got ${optimal.grade}`);
  assert.ok(typeof optimal.adviceKey === 'string' && optimal.adviceKey.length > 0, 'adviceKey must be non-empty string');

  // Reset & simulate stuttering + thermally throttled 1000-frame match
  passport.reset();
  assert.equal(passport.summarize({ quality: 'ultra3k', deviceTier: 'mid', mapId: 'cyber' }).frames, 0, 'reset() must clear frames');

  for (let i = 0; i < 985; i += 1) {
    passport.recordFrame({ frameMs: 8.0, drsScale: 0.8, targetHz: 120, gyroRateHz: 200, thermalStatus: 1 });
  }
  for (let i = 0; i < 12; i += 1) {
    passport.recordFrame({ frameMs: 20.0, drsScale: 0.8, targetHz: 120, gyroRateHz: 200, thermalStatus: 2 });
  }
  for (let i = 0; i < 3; i += 1) {
    passport.recordFrame({ frameMs: 40.0, drsScale: 0.8, targetHz: 120, gyroRateHz: 200, thermalStatus: 2 });
  }
  const stressed = passport.summarize({ quality: 'ultra3k', deviceTier: 'mid', mapId: 'cyber' });
  assert.equal(stressed.frames, 1000);
  assert.ok(stressed.low01Fps <= stressed.low1Fps + 1e-6 && stressed.low1Fps <= stressed.avgFps + 1e-6, 'tail FPS must satisfy low01 <= low1 <= avg');
  assert.ok(stressed.low1Fps <= 60, `stuttered 1% low FPS should reflect 20 ms frames (~50 FPS), got ${stressed.low1Fps}`);
  assert.ok(stressed.low01Fps <= 35, `stuttered 0.1% low FPS should reflect 40 ms frames (~25 FPS), got ${stressed.low01Fps}`);
  assert.ok(stressed.avgDrsPct >= 78 && stressed.avgDrsPct <= 82, `avgDrsPct expected ~80, got ${stressed.avgDrsPct}`);
  assert.equal(stressed.peakThermal, 2);
  assert.ok(['S', 'A', 'B', 'C'].includes(stressed.grade) && stressed.grade !== 'S+', `stressed run must not receive S+, got ${stressed.grade}`);
  assert.ok(
    typeof stressed.adviceKey === 'string' && stressed.adviceKey.length > 0 && stressed.adviceKey !== optimal.adviceKey,
    `stressed run adviceKey ("${stressed.adviceKey}") must recommend adjustment distinct from optimal ("${optimal.adviceKey}")`,
  );

  // High-volume stress test (5000 frames) completes cleanly
  passport.reset();
  for (let i = 0; i < 5000; i += 1) {
    passport.recordFrame({ frameMs: 6.06, drsScale: 1.0, targetHz: 165, gyroRateHz: 200, thermalStatus: 0 });
  }
  const bulk = passport.summarize({ quality: 'high', deviceTier: 'flagship', mapId: 'quay' });
  assert.equal(bulk.frames, 5000);
  assert.ok(bulk.avgFps >= 158 && bulk.avgFps <= 170);
});

// ---------------------------------------------------------------------------
// 10. Innovation #11: Mobile Audio Mix Profile (src/audio.js)
// ---------------------------------------------------------------------------

test('#11 Mobile Audio Mix Profile: exports frozen AUDIO_PROFILES, pure deterministic getAudioProfileConfig() EQ/dynamics, and audio.setProfile()', async () => {
  const audioMod = await loadModule('../src/audio.js', [
    'AUDIO_PROFILES',
    'getAudioProfileConfig',
    'createAudio',
  ]);

  assert.ok(Object.isFrozen(audioMod.AUDIO_PROFILES), 'AUDIO_PROFILES must be frozen');
  assert.deepEqual(audioMod.AUDIO_PROFILES, REQUIRED_AUDIO_PROFILES);

  const studio = audioMod.getAudioProfileConfig('studio');
  const speaker = audioMod.getAudioProfileConfig('speaker');
  const earbuds = audioMod.getAudioProfileConfig('earbuds');

  for (const [name, cfg] of [['studio', studio], ['speaker', speaker], ['earbuds', earbuds]]) {
    for (const key of ['presenceGainDb', 'lowCutHz', 'highShelfDb', 'compressorRatio', 'stereoWidth']) {
      assert.ok(Number.isFinite(cfg?.[key]), `${name}.${key} must be finite number, got ${cfg?.[key]}`);
    }
    assert.ok(cfg.compressorRatio >= 1 && cfg.stereoWidth > 0 && cfg.stereoWidth <= 1.5, `${name} dynamics/width out of sensible range`);
  }

  // Directional profile invariants
  assert.equal(studio.presenceGainDb, 0, 'studio profile must be neutral 0 dB presence');
  assert.equal(studio.highShelfDb, 0, 'studio profile must be neutral 0 dB highShelf');
  assert.ok(speaker.presenceGainDb > 0, `speaker profile must boost footstep clarity (presenceGainDb > 0), got ${speaker.presenceGainDb}`);
  assert.ok(speaker.lowCutHz >= 120, `speaker profile must roll off sub-bass (lowCutHz >= 120), got ${speaker.lowCutHz}`);
  assert.ok(earbuds.highShelfDb < 0, `earbuds profile must tame harsh highs (highShelfDb < 0), got ${earbuds.highShelfDb}`);

  // Fallback on invalid profile -> studio neutral baseline
  assert.deepEqual(audioMod.getAudioProfileConfig('unknown-profile'), studio);
  assert.deepEqual(audioMod.getAudioProfileConfig(null), studio);

  // Controller exposes setProfile safely in Node without WebAudio
  const ctrl = audioMod.createAudio();
  assert.equal(typeof ctrl.setProfile, 'function', 'createAudio() must expose setProfile(profile)');
  for (const p of ['studio', 'speaker', 'earbuds', 'invalid']) {
    assert.doesNotThrow(() => ctrl.setProfile(p));
  }
});

// ---------------------------------------------------------------------------
// 11. Innovation #12a: Tactical Quick-Ping
// ---------------------------------------------------------------------------

test('#12a Tactical Quick-Ping: rounds distance, decays lifeRatio 1 -> 0 over 6000 ms, caps max 3 active pings, rejects non-finite coordinates', async () => {
  const { createTacticalPingTracker } = await loadModule('../src/mobile-innovations.js', [
    'createTacticalPingTracker',
  ]);
  const pings = createTacticalPingTracker();

  pings.placePing({ x: 12.2, y: 1.5, z: -8.4, distance: 14.7, kind: 'enemy', nowMs: 1000 });
  const initial = pings.getActivePings(1000);
  assert.equal(initial.length, 1);
  assert.equal(initial[0].distance, 15, 'distance must be rounded to whole meters');
  assertApprox(initial[0].lifeRatio, 1.0, 0.02, 'initial lifeRatio');

  const mid = pings.getActivePings(4000);
  assert.equal(mid.length, 1);
  assertApprox(mid[0].lifeRatio, 0.5, 0.05, 'mid-TTL lifeRatio at 3000/6000 ms');

  assert.equal(pings.getActivePings(7100).length, 0, 'ping must auto-expire after 6000 ms TTL');

  // Max 3 active pings cap
  pings.clear();
  for (let i = 0; i < 5; i += 1) {
    pings.placePing({ x: i * 3, y: 1, z: -5, distance: 10 + i, kind: 'spot', nowMs: 2000 + i * 100 });
  }
  const active = pings.getActivePings(2600);
  assert.equal(active.length, 3, `max active tactical pings must be 3, got ${active.length}`);

  // Rejects non-finite coordinates without mutating active pings
  pings.placePing({ x: NaN, y: 1, z: 0, distance: 10, kind: 'enemy', nowMs: 2700 });
  pings.placePing({ x: 1, y: Infinity, z: 0, distance: 10, kind: 'enemy', nowMs: 2700 });
  pings.placePing({ x: 1, y: 1, z: -Infinity, distance: 10, kind: 'enemy', nowMs: 2700 });
  assert.equal(pings.getActivePings(2700).length, 3);

  pings.clear();
  assert.equal(pings.getActivePings(2700).length, 0);
});

// ---------------------------------------------------------------------------
// 12. Synthetic Positive Self-Test (#5b, #8, #9, #12b & Full 12-Innovation Gate)
// ---------------------------------------------------------------------------

test('gate-mobile-innovations: checkMobileInnovationsContract passes complete synthetic 12-innovation fixture (including #5b fire/cancel rings, #8 gyro visualizer canvas, #9 haptics & #12b battery banner)', (t) => {
  const validFiles = validSyntheticRepoFiles();
  const result = checkMobileInnovationsContract(withTempRepo(t, validFiles));
  assert.equal(result.passed, true, `valid synthetic fixture should pass: ${result.errors.join('; ')}`);
  assert.deepEqual(result.errors, []);
  assert.ok(result.checks.length >= 20, `expected >= 20 contract checks, got ${result.checks.length}`);
});

// ---------------------------------------------------------------------------
// 13. Adversarial Regressions, Zero-Roll Violations & Comment-Only Spoofs
// ---------------------------------------------------------------------------

test('gate-mobile-innovations: checkMobileInnovationsContract rejects missing symbols, zero-roll breaches, non-typed histograms, radar-only canvas, i18n CJK leaks & comment-only spoofs', (t) => {
  const validFiles = validSyntheticRepoFiles();

  // Adversarial 1: comment-only spoof & missing cameraRoll: 0 in src/mobile-innovations.js
  const badInnov = {
    ...validFiles,
    'src/mobile-innovations.js': [
      '// export function createGyroStabilizer() { return { rollDelta: 0 }; }',
      '// export function createGyroPeekController() { return { cameraRoll: 0 }; }',
      'export function createGyroStabilizer() { return { rollDelta: 0.1 }; }',
    ].join('\n'),
  };
  const res1 = checkMobileInnovationsContract(withTempRepo(t, badInnov));
  assert.equal(res1.passed, false);
  assert.ok(res1.errors.some((e) => e.includes('mobile-innovations:exports')));
  assert.ok(res1.errors.some((e) => e.includes('mobile-innovations:zero-roll-invariants')));

  // Adversarial 2: perf-passport replacing Uint32Array with dynamic array .push()
  const badPassport = {
    ...validFiles,
    'src/perf-passport.js': [
      'export function createPerfPassport() {',
      '  const samples = [];',
      '  function recordFrame(f) { samples.push(f.frameMs); }',
      "  function summarize() { return { grades: ['S+', 'S', 'A', 'B', 'C'] }; }",
      '  function reset() { samples.length = 0; }',
      '  return { recordFrame, summarize, reset };',
      '}',
    ].join('\n'),
  };
  const res2 = checkMobileInnovationsContract(withTempRepo(t, badPassport));
  assert.equal(res2.passed, false);
  assert.ok(res2.errors.some((e) => e.includes('Uint32Array')));

  // Adversarial 3: hud-customizer missing 4-finger-pro & EQHUD1:
  const badHud = {
    ...validFiles,
    'src/hud-customizer.js': validFiles['src/hud-customizer.js']
      .replace("'4-finger-pro': { preset: '4-finger-pro', controls: {} },", '')
      .replaceAll('EQHUD1:', 'LEGACY:'),
  };
  const res3 = checkMobileInnovationsContract(withTempRepo(t, badHud));
  assert.equal(res3.passed, false);
  assert.ok(res3.errors.some((e) => e.includes('4-finger-pro')));
  assert.ok(res3.errors.some((e) => e.includes('EQHUD1:')));

  // Adversarial 4: audio.js missing AUDIO_PROFILES / setProfile
  const badAudio = {
    ...validFiles,
    'src/audio.js': 'export function createAudio() { return { setVolume() {} }; }',
  };
  const res4 = checkMobileInnovationsContract(withTempRepo(t, badAudio));
  assert.equal(res4.passed, false);
  assert.ok(res4.errors.some((e) => e.includes('audio:mobile-profiles')));

  // Adversarial 5: controls.js missing audioProfile & hudPreset
  const badControls = {
    ...validFiles,
    'src/controls.js': 'export function loadSettings() { return { gyroBreathFocus: true }; }',
  };
  const res5 = checkMobileInnovationsContract(withTempRepo(t, badControls));
  assert.equal(res5.passed, false);
  assert.ok(res5.errors.some((e) => e.includes('controls:innovation-settings')));

  // Adversarial 6: touch-controls.js missing cancel ring & custom HUD layout
  const badTouch = {
    ...validFiles,
    'src/touch-controls.js': 'export function mountTouchControls() { return {}; }',
  };
  const res6 = checkMobileInnovationsContract(withTempRepo(t, badTouch));
  assert.equal(res6.passed, false);
  assert.ok(res6.errors.some((e) => e.includes('touch:fire-rings-and-custom-layout')));

  // Adversarial 7: ui.js with only radar <canvas> must NOT false-pass Gyro Visualizer <canvas>
  const badUi = {
    ...validFiles,
    'src/ui.js': 'export function createUI() { return `<canvas class="eq-radar" width="120" height="120"></canvas>`; }',
  };
  const res7 = checkMobileInnovationsContract(withTempRepo(t, badUi));
  assert.equal(res7.passed, false);
  assert.ok(res7.errors.some((e) => e.includes('Live Gyro Visualizer <canvas>')));
  assert.ok(res7.errors.some((e) => e.includes('HUD Layout Studio')));
  assert.ok(res7.errors.some((e) => e.includes('Match Performance Passport')));
  assert.ok(res7.errors.some((e) => e.includes('Low-Battery banner')));

  // Adversarial 8: i18n.js missing EN key + CJK leaked into EN
  const badI18n = {
    ...validFiles,
    'src/i18n.js': validFiles['src/i18n.js']
      .replace("    'hud.tacticalPing': 'Tactical Quick-Ping',\n", '')
      .replace("'Match Performance Passport'", "'本局性能 Passport'"),
  };
  const res8 = checkMobileInnovationsContract(withTempRepo(t, badI18n));
  assert.equal(res8.passed, false);
  assert.ok(res8.errors.some((e) => e.includes('en missing keys: hud.tacticalPing')));
  assert.ok(res8.errors.some((e) => e.includes('CJK-free English')));

  // Adversarial 9: comment-only CSS spoof in src/style.css
  const badCss = {
    ...validFiles,
    'src/style.css': '/* .eq-acoustic-compass .eq-hud-studio .eq-gyro-vis .eq-touch-fire-ring .eq-touch-cancel-ring .eq-perf-passport .eq-battery-banner {} */',
  };
  const res9 = checkMobileInnovationsContract(withTempRepo(t, badCss));
  assert.equal(res9.passed, false);
  assert.ok(res9.errors.some((e) => e.includes('style:innovations-css')));

  // Adversarial 10: non-zero camera roll breach in src/main.js (both rotation.set and rotation.z =)
  const badRollSet = {
    ...validFiles,
    'src/main.js': validFiles['src/main.js'].replace(
      'camera.rotation.set(player.pitch, player.yaw, 0);',
      'camera.rotation.set(player.pitch, player.yaw, peekRoll);',
    ),
  };
  const res10a = checkMobileInnovationsContract(withTempRepo(t, badRollSet));
  assert.equal(res10a.passed, false);
  assert.ok(res10a.errors.some((e) => e.includes('main:zero-camera-roll')));

  const badRollAssign = {
    ...validFiles,
    'src/main.js': `${validFiles['src/main.js']}\ncamera.rotation.z = 0.08;\n`,
  };
  const res10b = checkMobileInnovationsContract(withTempRepo(t, badRollAssign));
  assert.equal(res10b.passed, false);
  assert.ok(res10b.errors.some((e) => e.includes('main:zero-camera-roll')));

  // Adversarial 11: comment-only wiring spoof in src/main.js
  const commentMain = {
    ...validFiles,
    'src/main.js': [
      "// import { createGyroStabilizer, createKineticGestureRecognizer, createGyroPeekController, createTacticalSlideController, createQuickScopeController, createBarrelHeatTracker, createTacticalPingTracker } from './mobile-innovations.js';",
      "// import { createAcousticCompass } from './acoustic-compass.js';",
      "// import { loadHudLayout } from './hud-customizer.js';",
      "// import { createPerfPassport } from './perf-passport.js';",
      '// audio.setProfile("speaker"); window.__emberAndroidBattery = () => {}; window.emberAndroid?.hapticTap?.("slide");',
      'function poseCamera(camera, player) { camera.rotation.set(player.pitch, player.yaw, 0); }',
    ].join('\n'),
  };
  const res11 = checkMobileInnovationsContract(withTempRepo(t, commentMain));
  assert.equal(res11.passed, false);
  assert.ok(res11.errors.some((e) => e.includes('main:innovations-wiring')));
});

// ---------------------------------------------------------------------------
// 14. Live Repository Contract Gate
// ---------------------------------------------------------------------------

test('gate-mobile-innovations: repository passes checkMobileInnovationsContract with zero errors', () => {
  const result = checkMobileInnovationsContract(REPO_ROOT);
  assert.equal(
    result.passed,
    true,
    `Mobile innovations contract gate failed with ${result.errors.length} error(s):\n  - ${result.errors.join('\n  - ')}`,
  );
  assert.deepEqual(result.errors, []);
});
