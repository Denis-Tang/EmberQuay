// Deterministic unit & contract tests for EmberQuay mobile high-refresh (120-165 Hz),
// 3K-to-Lite quality presets, Dynamic Resolution Scaling (DRS), 200+ Hz native gyro pull,
// pro-touch UX (fire-drag-aim, claw isolation, scalar getHold), and composite resize no-op guard.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PerspectiveCamera, Scene } from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import {
  checkMobilePerfContract,
  REQUIRED_DRS_LADDER,
  REQUIRED_FRAME_RATE_OPTIONS,
} from './gate-mobile-perf.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const HAS_CJK = /[\u4e00-\u9fff]/;

function assertApprox(actual, expected, eps = 1e-9, label = 'value') {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= eps,
    `${label}: expected ${expected} ± ${eps}, got ${actual}`,
  );
}

function assertExactZero(actual, label = 'value') {
  assert.ok(Number.isFinite(actual) && actual === 0, `${label}: expected exact 0, got ${actual}`);
}

let cachedRenderBudget = null;
async function loadRenderBudget(requiredExports = []) {
  if (!cachedRenderBudget) {
    try {
      cachedRenderBudget = await import('../src/render-budget.js');
    } catch (err) {
      assert.fail(`src/render-budget.js could not be loaded: ${err?.message ?? err}`);
    }
  }
  for (const name of requiredExports) {
    assert.ok(
      Object.hasOwn(cachedRenderBudget, name) && cachedRenderBudget[name] !== undefined,
      `src/render-budget.js must export "${name}"`,
    );
  }
  return cachedRenderBudget;
}

let cachedGyro = null;
async function loadGyro() {
  if (!cachedGyro) {
    try {
      cachedGyro = await import('../src/gyro-aim.js');
    } catch (err) {
      assert.fail(`src/gyro-aim.js could not be loaded: ${err?.message ?? err}`);
    }
  }
  return cachedGyro;
}

let cachedTouch = null;
async function loadTouch() {
  if (!cachedTouch) {
    try {
      cachedTouch = await import('../src/touch-controls.js');
    } catch (err) {
      assert.fail(`src/touch-controls.js could not be loaded: ${err?.message ?? err}`);
    }
  }
  return cachedTouch;
}

let cachedComposite = null;
async function loadComposite() {
  if (!cachedComposite) {
    try {
      cachedComposite = await import('../src/high-quality-composite.js');
    } catch (err) {
      assert.fail(`src/high-quality-composite.js could not be loaded: ${err?.message ?? err}`);
    }
  }
  return cachedComposite;
}

function withTempRepo(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-gate-mobile-perf-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

function validSyntheticRepoFiles({ useUsesScannedFn = false } = {}) {
  const scannedExport = useUsesScannedFn
    ? "export function usesScannedMaterials(preset) { return preset === 'ultra' || preset === 'ultra3k'; }"
    : "export const SCANNED_MATERIAL_PRESETS = Object.freeze(new Set(['ultra', 'ultra3k']));";
  const scannedImport = useUsesScannedFn ? 'usesScannedMaterials' : 'SCANNED_MATERIAL_PRESETS';
  const scannedCheck = useUsesScannedFn
    ? 'usesScannedMaterials(value)'
    : 'SCANNED_MATERIAL_PRESETS.has(value)';

  return {
    'src/render-budget.js': [
      'export const HRR_MIN_HZ = 120;',
      'export const HRR_MAX_HZ = 165;',
      "export const FRAME_RATE_OPTIONS = Object.freeze(['full', '165', '144', '120', '90', '60', 'half']);",
      'export const DRS_SCALE_LADDER = Object.freeze([1.0, 0.9, 0.8, 0.72, 0.65, 0.55]);',
      'export const IDLE_FPS = 30;',
      'export const QUALITY_PRESETS = Object.freeze({',
      "  ultra3k: { label: '极致 3K 超清', enLabel: 'Ultra 3K', pixelLimit: 3072 * 1728, minDpr: 1.6, maxDpr: 3, shadow: 4096, tick: 3, anisotropy: 16, composite: true, ao: { scale: 0.75 }, reflection: { scale: 0.75, cap: 1920, samples: 2 } },",
      "  ultra: { label: '极清 2K 超采样', enLabel: 'Ultra 2K Supersampled', pixelLimit: 2560 * 1440, minDpr: 1.5, maxDpr: 2, shadow: 4096, tick: 3, anisotropy: 16, composite: true, ao: { scale: 0.78 }, reflection: { scale: 0.75, cap: 1920, samples: 2 } },",
      "  high: { label: '极清（原生分辨率）', enLabel: 'High (Native)', pixelLimit: 2560 * 1440, minDpr: 1, maxDpr: 2, shadow: 4096, tick: 3, anisotropy: 16, composite: true, ao: { scale: 0.6 }, reflection: { scale: 0.5, cap: 1920, samples: 2 } },",
      "  balanced: { label: '均衡', enLabel: 'Balanced', pixelLimit: 1708 * 960, minDpr: 1, maxDpr: 1.25, shadow: 2048, tick: 5, anisotropy: 8, composite: false, ao: null, reflection: { scale: 0.45, cap: 480, samples: 0 } },",
      "  fast: { label: '流畅', enLabel: 'Fast', pixelLimit: 1280 * 720, minDpr: 1, maxDpr: 1, shadow: 1024, tick: 8, anisotropy: 4, composite: false, ao: null, reflection: null },",
      "  lite: { label: '极速省电', enLabel: 'Lite (Battery)', pixelLimit: 960 * 540, minDpr: 0.5, maxDpr: 0.8, shadow: 0, tick: 0, anisotropy: 4, composite: false, ao: null, reflection: null },",
      '});',
      "export const QUALITY_IDS = Object.freeze(['auto', ...Object.keys(QUALITY_PRESETS)]);",
      scannedExport,
      'export function applyAnisotropy() {}',
      'export function createSceneWarmup() { return { request() {}, resume() {} }; }',
      'export function drawingScale() { return 1; }',
      'export function renderDue({ mode, sinceLastMs, frameDivisor = 1, refreshMs = 1000 / 60, targetFps = null }) {',
      "  if (mode !== 'playing') return sinceLastMs >= 1000 / IDLE_FPS - 1;",
      '  if (targetFps > 0) return refreshMs >= 1000 / targetFps - 0.35 || sinceLastMs >= 1000 / targetFps - 1;',
      '  return frameDivisor <= 1 || sinceLastMs >= refreshMs * frameDivisor - 1;',
      '}',
      "export function pickAutoQuality() { return 'high'; }",
      'export function estimateRefreshMs() { return 1000 / 60; }',
      'export function targetFpsForSetting(setting, hz = 60) { return setting === "full" ? hz : Number(setting) || hz; }',
      'export function resolveRefreshRateTarget() { return 120; }',
      'export function effectiveShadowTick(baseTick, refreshMs) { return baseTick <= 0 ? 0 : Math.max(baseTick, Math.round(baseTick * Math.max(1, (1000 / 60) / Math.max(4, refreshMs)))); }',
      "export function pickHardwareAutoQuality() { return { tier: 'mid', quality: 'balanced', maxQuality: 'high', targetHz: 120, drsFloor: 0.65 }; }",
      'export function createDrsController() {',
      '  return { sample() {}, setTargetFps() {}, setEnabled() {}, setMemoryPressure() {}, setThermalStatus() {}, reset() {}, getState() { return { scale: 1 }; } };',
      '}',
    ].join('\n'),

    'src/controls.js': [
      "import { FRAME_RATE_OPTIONS, QUALITY_IDS } from './render-budget.js';",
      'export function loadSettings(saved) {',
      '  return {',
      "    quality: QUALITY_IDS.includes(saved?.quality) ? saved.quality : 'auto',",
      "    frameRate: FRAME_RATE_OPTIONS.includes(saved?.frameRate) ? saved.frameRate : 'full',",
      '    dynamicResolution: saved?.dynamicResolution !== false,',
      '    fireDragAim: saved?.fireDragAim !== false,',
      '    floatingStick: saved?.floatingStick !== false,',
      '    haptics: saved?.haptics !== false,',
      '  };',
      '}',
    ].join('\n'),

    'src/gyro-aim.js': [
      "export const GYRO_MODES = Object.freeze(['off', 'ads', 'always']);",
      'export const GYRO_DEFAULTS = Object.freeze({ mode: "always" });',
      'export function createGyroController() {',
      "  let source = 'none', available = false;",
      '  function pushNativeDelta(dx, dy, dz, dtSec, count, screenAngle) {',
      "    source = 'native'; available = true;",
      '    return [dx, dy, dz, dtSec, count, screenAngle];',
      '  }',
      '  function consume() { return { yawDelta: 0, pitchDelta: 0, rollDelta: 0, active: available }; }',
      '  return { pushNativeDelta, consume, getStatus() { return { source, available }; } };',
      '}',
    ].join('\n'),

    'src/touch-controls.js': [
      'export const TOUCH_DEFAULTS = Object.freeze({ touchSensitivity: 1.0, crouchToggle: true, adsToggle: true, autoSprintThreshold: 0.78, stickDeadzone: 0.14, stickRadiusPx: 56 });',
      'export const TOUCH_PRO_DEFAULTS = Object.freeze({ fireDragAim: true, fireDragSlopPx: 3, floatingStick: true, haptics: true });',
      'export function createTouchController() {',
      '  function onActionDown() {}',
      '  function onActionMove() {}',
      '  function getHold() { return false; }',
      '  return { onActionDown, onActionMove, getHold };',
      '}',
      'export function mountTouchControls(doc) {',
      "  const moveZone = doc.createElement('div');",
      "  moveZone.className = 'eq-touch-move-zone';",
      '  return moveZone;',
      '}',
    ].join('\n'),

    'src/high-quality-composite.js': [
      'export function createHighQualityComposite(scene, camera, ao) {',
      '  let lastW = 0, lastH = 0, lastAoW = 0, lastAoH = 0;',
      '  const hdr = { setSize() {} };',
      '  return {',
      '    setSize(width, height, aoScale) {',
      '      const w = Math.max(1, Math.round(width));',
      '      const h = Math.max(1, Math.round(height));',
      '      const aoW = Math.max(1, Math.round(w * aoScale));',
      '      const aoH = Math.max(1, Math.round(h * aoScale));',
      '      if (w === lastW && h === lastH && aoW === lastAoW && aoH === lastAoH) return;',
      '      lastW = w; lastH = h; lastAoW = aoW; lastAoH = aoH;',
      '      hdr.setSize(w, h);',
      '      ao.setSize(aoW, aoH);',
      '    },',
      '  };',
      '}',
    ].join('\n'),

    'src/main.js': [
      `import { QUALITY_PRESETS, ${scannedImport}, createDrsController, effectiveShadowTick } from './render-budget.js';`,
      'const drs = createDrsController({ targetFps: 120 });',
      'const rafRing = new Float64Array(120);',
      'function triggerHaptic(kind) { window.emberAndroid?.hapticTap?.(kind); }',
      'function applyRenderScale(scale) { renderer.setDrawingBufferSize(w, h, baseScale * scale); }',
      'function applyQuality(value) {',
      '  const config = QUALITY_PRESETS[value];',
      '  if (config.shadow <= 0) {',
      '    renderer.shadowMap.enabled = false;',
      '    sun.castShadow = false;',
      '    sun.shadow.map?.dispose();',
      '    sun.shadow.map = null;',
      '  } else {',
      '    renderer.shadowMap.enabled = true;',
      '    sun.castShadow = true;',
      '    sun.shadow.mapSize.set(config.shadow, config.shadow);',
      '  }',
      `  if (pilot && ${scannedCheck}) pilot.load();`,
      '  applyRenderScale(1);',
      '}',
      'window.__emberAndroidThermal = (status) => drs.setThermalStatus(status);',
      'window.__emberAndroidMemoryPressure = (level) => drs.setMemoryPressure(level);',
      'function pumpFrame(now, refreshMs) {',
      '  rafRing[0] = now;',
      '  const raw = window.emberAndroid?.drainGyroDeltas?.();',
      '  if (raw) gyro.pushNativeDelta(0, 0, 0, 0.005, 1, 90);',
      '  const shadowStride = effectiveShadowTick(config.tick, refreshMs);',
      '  if (shadowStride > 0) sun.shadow.needsUpdate = true;',
      '  applyRenderScale(drs.getState().scale);',
      "  triggerHaptic('fire');",
      "  triggerHaptic('hit');",
      "  triggerHaptic('kill');",
      '}',
    ].join('\n'),

    'src/ui.js': [
      "import { FRAME_RATE_OPTIONS } from './render-budget.js';",
      'export function createUI(t, settings) {',
      '  const markup = `',
      '    <div class="eq-fps" aria-label="${t(\'hud.telemetry\')}"><span data-eq="fps">0</span><span class="eq-fps-meta"></span></div>',
      '    <select id="eq-quality"><option value="ultra3k">${t(\'settings.q.ultra3k\')}</option><option value="lite">${t(\'settings.q.lite\')}</option></select>',
      '    <select id="eq-frame-rate">${FRAME_RATE_OPTIONS.map((v) => v).join("")}</select>',
      '    <input id="eq-drs" type="checkbox"><input id="eq-fire-drag" type="checkbox"><input id="eq-float-stick" type="checkbox"><input id="eq-haptics" type="checkbox">',
      '  `;',
      '  function setPerfTelemetry({ fps, targetHz, drsScale, quality }) {',
      '    return [fps, targetHz, drsScale, quality, settings.dynamicResolution, settings.fireDragAim, settings.floatingStick, settings.haptics, markup];',
      '  }',
      '  return { setPerfTelemetry };',
      '}',
    ].join('\n'),

    'src/i18n.js': [
      'const MESSAGES = {',
      '  zh: {',
      "    'settings.q.ultra3k': '极致 3K 超清',",
      "    'settings.q.lite': '极速省电',",
      "    'settings.fps.165': '165 Hz',",
      "    'settings.fps.144': '144 Hz',",
      "    'settings.fps.120': '120 Hz',",
      "    'settings.fps.90': '90 Hz',",
      "    'settings.fps.60': '60 Hz',",
      "    'settings.dynamicResolution': '动态分辨率稳帧 (DRS)',",
      "    'settings.fireDragAim': '开火键拖动瞄准',",
      "    'settings.floatingStick': '左侧浮动摇杆',",
      "    'settings.haptics': '触觉震动反馈',",
      "    'hud.telemetry': '实时性能遥测',",
      '  },',
      '  en: {',
      "    'settings.q.ultra3k': 'Ultra 3K',",
      "    'settings.q.lite': 'Lite (Battery)',",
      "    'settings.fps.165': '165 Hz',",
      "    'settings.fps.144': '144 Hz',",
      "    'settings.fps.120': '120 Hz',",
      "    'settings.fps.90': '90 Hz',",
      "    'settings.fps.60': '60 Hz',",
      "    'settings.dynamicResolution': 'Dynamic Resolution (DRS)',",
      "    'settings.fireDragAim': 'Fire-Button Drag Aim',",
      "    'settings.floatingStick': 'Floating Left Joystick',",
      "    'settings.haptics': 'Haptic Feedback',",
      "    'hud.telemetry': 'Live Performance Telemetry',",
      '  },',
      '};',
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------
// 1. Quality presets (ultra3k..lite), HRR bounds, DRS ladder, scanned materials
// ---------------------------------------------------------------------------

test('render-budget: ultra3k & lite presets meet 3K-to-Lite budgets while preserving ultra/high/balanced/fast unchanged', async () => {
  const rb = await loadRenderBudget([
    'QUALITY_PRESETS',
    'QUALITY_IDS',
    'HRR_MIN_HZ',
    'HRR_MAX_HZ',
    'FRAME_RATE_OPTIONS',
    'DRS_SCALE_LADDER',
    'drawingScale',
  ]);

  // Existing 4 presets stay untouched for regression & art gate parity.
  const { ultra, high, balanced, fast, ultra3k, lite } = rb.QUALITY_PRESETS;
  assert.equal(ultra.pixelLimit, 2560 * 1440);
  assert.equal(ultra.minDpr, 1.5);
  assert.equal(ultra.maxDpr, 2);
  assert.equal(ultra.shadow, 4096);
  assert.equal(ultra.tick, 3);
  assert.equal(ultra.anisotropy, 16);
  assert.equal(ultra.composite, true);

  assert.equal(high.pixelLimit, 2560 * 1440);
  assert.equal(high.minDpr, 1);
  assert.equal(high.maxDpr, 2);
  assert.equal(high.shadow, 4096);
  assert.equal(high.tick, 3);
  assert.equal(high.anisotropy, 16);
  assert.equal(high.composite, true);

  assert.equal(balanced.pixelLimit, 1708 * 960);
  assert.equal(balanced.shadow, 2048);
  assert.equal(balanced.tick, 5);
  assert.equal(balanced.anisotropy, 8);
  assert.equal(balanced.composite, false);

  assert.equal(fast.pixelLimit, 1280 * 720);
  assert.equal(fast.shadow, 1024);
  assert.equal(fast.tick, 8);
  assert.equal(fast.anisotropy, 4);
  assert.equal(fast.composite, false);
  assert.equal(fast.reflection, null);

  // HRR & ladder constants
  assert.equal(rb.HRR_MIN_HZ, 120);
  assert.equal(rb.HRR_MAX_HZ, 165);
  assert.ok(Object.isFrozen(rb.FRAME_RATE_OPTIONS), 'FRAME_RATE_OPTIONS must be frozen');
  assert.deepEqual(rb.FRAME_RATE_OPTIONS, REQUIRED_FRAME_RATE_OPTIONS);
  assert.ok(Object.isFrozen(rb.DRS_SCALE_LADDER), 'DRS_SCALE_LADDER must be frozen');
  assert.deepEqual(rb.DRS_SCALE_LADDER, REQUIRED_DRS_LADDER);
  assert.ok(Object.isFrozen(rb.QUALITY_IDS), 'QUALITY_IDS must be frozen');
  for (const id of ['auto', 'ultra3k', 'ultra', 'high', 'balanced', 'fast', 'lite']) {
    assert.ok(rb.QUALITY_IDS.includes(id), `QUALITY_IDS must include "${id}"`);
  }

  // ultra3k contract
  assert.ok(ultra3k, 'QUALITY_PRESETS.ultra3k must exist');
  assert.equal(ultra3k.pixelLimit, 3072 * 1728, 'ultra3k pixelLimit must equal 3072 * 1728 (5,308,416 px)');
  assert.ok(ultra3k.minDpr >= 1.5, `ultra3k.minDpr (${ultra3k.minDpr}) must be >= 1.5`);
  assert.equal(ultra3k.maxDpr, 3, 'ultra3k.maxDpr must be 3');
  assert.equal(ultra3k.shadow, 4096, 'ultra3k.shadow must be 4096');
  assert.equal(ultra3k.anisotropy, 16, 'ultra3k.anisotropy must be 16');
  assert.equal(ultra3k.composite, true, 'ultra3k.composite must be true');
  assert.ok(ultra3k.ao && Number.isFinite(ultra3k.ao.scale) && ultra3k.ao.scale > 0 && ultra3k.ao.scale <= 1, 'ultra3k.ao must be defined');
  assert.ok(ultra3k.reflection, 'ultra3k.reflection must be defined');
  assert.ok(ultra3k.reflection.scale <= 0.75, 'ultra3k.reflection.scale must be <= 0.75');
  assert.ok(ultra3k.reflection.cap <= 1920, 'ultra3k.reflection.cap must be <= 1920');
  assert.ok(ultra3k.reflection.samples <= 2, 'ultra3k.reflection.samples must be <= 2');
  assert.ok(typeof ultra3k.label === 'string' && ultra3k.label.length > 0, 'ultra3k.label must be non-empty');
  assert.ok(typeof ultra3k.enLabel === 'string' && ultra3k.enLabel.length > 0 && !HAS_CJK.test(ultra3k.enLabel), 'ultra3k.enLabel must be CJK-free');

  // lite contract
  assert.ok(lite, 'QUALITY_PRESETS.lite must exist');
  assert.ok(lite.pixelLimit > 0 && lite.pixelLimit <= 960 * 540, `lite.pixelLimit (${lite.pixelLimit}) must be <= 960*540`);
  assert.ok(lite.minDpr > 0 && lite.minDpr <= 0.55, `lite.minDpr (${lite.minDpr}) must be <= 0.55`);
  assert.ok(lite.maxDpr >= lite.minDpr && lite.maxDpr <= 0.85, `lite.maxDpr (${lite.maxDpr}) must be <= 0.85`);
  assert.equal(lite.shadow, 0, 'lite.shadow must be 0');
  assert.equal(lite.tick, 0, 'lite.tick must be 0');
  assert.ok(lite.anisotropy >= 4, `lite.anisotropy (${lite.anisotropy}) must be >= 4 for gate-map-art.mjs`);
  assert.equal(lite.composite, false, 'lite.composite must be false');
  assert.equal(lite.ao, null, 'lite.ao must be null');
  assert.equal(lite.reflection, null, 'lite.reflection must be null');
  assert.ok(typeof lite.label === 'string' && lite.label.length > 0, 'lite.label must be non-empty');
  assert.ok(typeof lite.enLabel === 'string' && lite.enLabel.length > 0 && !HAS_CJK.test(lite.enLabel), 'lite.enLabel must be CJK-free');

  // drawingScale bounds for ultra3k & lite across mobile and desktop screens
  const u3kScale = rb.drawingScale({ dpr: 3, width: 915, height: 412, preset: 'ultra3k' });
  assert.ok(915 * 412 * u3kScale * u3kScale <= ultra3k.pixelLimit + 1, 'ultra3k phone pixels stay within 3K cap');
  assert.ok(u3kScale > 2, 'ultra3k unlocks >2x DPR on 3x flagship screens');

  const litePhoneScale = rb.drawingScale({ dpr: 2.625, width: 915, height: 412, preset: 'lite' });
  const fastPhoneScale = rb.drawingScale({ dpr: 2.625, width: 915, height: 412, preset: 'fast' });
  assert.ok(915 * 412 * litePhoneScale * litePhoneScale <= lite.pixelLimit + 1, 'lite phone pixels stay within 540p cap');
  assert.ok(litePhoneScale < fastPhoneScale, 'lite draws strictly fewer pixels than fast on phones');

  // Scanned material policy: ultra & ultra3k true; high/balanced/fast/lite false
  const hasFn = typeof rb.usesScannedMaterials === 'function';
  const hasCollection = rb.SCANNED_MATERIAL_PRESETS !== undefined;
  assert.ok(hasFn || hasCollection, 'src/render-budget.js must export SCANNED_MATERIAL_PRESETS or usesScannedMaterials(preset)');
  const checkScanned = (preset) => {
    if (hasFn) return rb.usesScannedMaterials(preset);
    if (rb.SCANNED_MATERIAL_PRESETS instanceof Set) return rb.SCANNED_MATERIAL_PRESETS.has(preset);
    if (Array.isArray(rb.SCANNED_MATERIAL_PRESETS)) return rb.SCANNED_MATERIAL_PRESETS.includes(preset);
    return Boolean(rb.SCANNED_MATERIAL_PRESETS?.[preset]);
  };
  assert.equal(checkScanned('ultra'), true, 'ultra must use scanned materials');
  assert.equal(checkScanned('ultra3k'), true, 'ultra3k must use scanned materials');
  for (const nonScanned of ['high', 'balanced', 'fast', 'lite']) {
    assert.equal(checkScanned(nonScanned), false, `${nonScanned} must NOT use scanned materials`);
  }
});

// ---------------------------------------------------------------------------
// 2. High-refresh pacing: targetFpsForSetting, resolveRefreshRateTarget, effectiveShadowTick, renderDue
// ---------------------------------------------------------------------------

test('render-budget: targetFpsForSetting, resolveRefreshRateTarget, effectiveShadowTick, and targetFps renderDue', async () => {
  const rb = await loadRenderBudget([
    'targetFpsForSetting',
    'resolveRefreshRateTarget',
    'effectiveShadowTick',
    'renderDue',
    'IDLE_FPS',
  ]);

  // targetFpsForSetting
  assert.equal(rb.targetFpsForSetting('165', 165), 165);
  assert.equal(rb.targetFpsForSetting('144', 165), 144);
  assert.equal(rb.targetFpsForSetting('120', 165), 120);
  assert.equal(rb.targetFpsForSetting('90', 120), 90);
  assert.equal(rb.targetFpsForSetting('60', 120), 60);
  assert.equal(rb.targetFpsForSetting('full', 165), 165);
  assert.equal(rb.targetFpsForSetting('full', 120), 120);
  assert.equal(rb.targetFpsForSetting('full', 60), 60);
  assert.equal(rb.targetFpsForSetting('half', 120), 60);
  assert.equal(rb.targetFpsForSetting('half', 144), 72);
  assert.equal(rb.targetFpsForSetting('half', 60), 30);
  const half165 = rb.targetFpsForSetting('half', 165);
  assert.ok(half165 >= 82 && half165 <= 83, `half of 165 Hz expected 82..83, got ${half165}`);
  const fallbackFps = rb.targetFpsForSetting('invalid', 120);
  assert.ok(Number.isFinite(fallbackFps) && fallbackFps > 0, 'invalid frameRate setting must fail closed to positive finite FPS');

  // resolveRefreshRateTarget: auto mode [119.5, 165.5] + non-HRR fallback + cap <= 165.5
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90, 120, 144, 165] }), 165);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 120] }), 120);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90, 120, 144] }), 144);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 120, 240] }), 120, '240 Hz must not exceed 165.5 Hz cap');
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 144, 165, 240] }), 165);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [59.94, 119.88] }), 119.88, '119.88 Hz panel accepted within [119.5, 165.5]');
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90] }), 90, '90 Hz non-HRR graceful fallback');
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60] }), 60, '60 Hz non-HRR graceful fallback');
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90, 120, 144], requestedHz: 0 }), 144);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90, 120, 144], requestedHz: -10 }), 144);

  // resolveRefreshRateTarget: explicit requestedHz clamped [30, 165] & nearest supported
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90, 120, 144, 165], requestedHz: 120 }), 120);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90, 120, 144, 165], requestedHz: 135 }), 144);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 90, 120, 144, 165], requestedHz: 130 }), 120);
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 120, 165, 240], requestedHz: 240 }), 165, 'explicit 240 Hz clamps to 165');
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [30, 60, 120], requestedHz: 10 }), 30, 'explicit <30 Hz clamps to 30');
  assert.equal(rb.resolveRefreshRateTarget({ supportedHz: [60, 120], requestedHz: 15 }), 60, 'clamped 30 picks nearest supported 60');

  // resolveRefreshRateTarget: adversarial empty/corrupt input fails closed
  for (const badModes of [[], null, [NaN, -60, 0, Infinity]]) {
    const res = rb.resolveRefreshRateTarget({ supportedHz: badModes });
    assert.ok(Number.isFinite(res) && res > 0 && res <= 165.5, `bad supportedHz ${JSON.stringify(badModes)} produced ${res}`);
  }

  // effectiveShadowTick: 0 when baseTick <= 0, else scales with display refresh while clamping refreshMs >= 4
  assert.equal(rb.effectiveShadowTick(0, 1000 / 165), 0);
  assert.equal(rb.effectiveShadowTick(-3, 1000 / 120), 0);
  assert.equal(rb.effectiveShadowTick(NaN, 1000 / 120), 0);
  assert.equal(rb.effectiveShadowTick(3, 1000 / 60), 3, '60 Hz keeps baseTick');
  assert.equal(rb.effectiveShadowTick(5, 1000 / 60), 5, '60 Hz keeps balanced baseTick');
  assert.equal(rb.effectiveShadowTick(3, 1000 / 120), 6, '120 Hz doubles baseTick');
  assert.equal(rb.effectiveShadowTick(5, 1000 / 120), 10, '120 Hz doubles balanced baseTick');
  assert.equal(rb.effectiveShadowTick(1, 1000 / 165), 3, '165 Hz scales baseTick=1 to 3');
  assert.equal(rb.effectiveShadowTick(2, 1000 / 165), 6, '165 Hz scales baseTick=2 to 6');
  assert.equal(
    rb.effectiveShadowTick(3, 1000 / 165),
    Math.max(3, Math.round(3 * ((1000 / 60) / (1000 / 165)))),
    '165 Hz scales baseTick=3 per canonical formula',
  );
  assert.equal(rb.effectiveShadowTick(3, 33.3), 3, 'sub-60 Hz never shrinks below baseTick');
  assert.equal(
    rb.effectiveShadowTick(3, 1),
    Math.max(3, Math.round(3 * ((1000 / 60) / 4))),
    'sub-4ms refreshMs clamps at 4ms',
  );

  // renderDue: backward compatibility when targetFps omitted + targetFps pacing
  assert.equal(rb.renderDue({ mode: 'start', sinceLastMs: 1000 / 144 }), false);
  assert.equal(rb.renderDue({ mode: 'start', sinceLastMs: 1000 / rb.IDLE_FPS }), true);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 1 }), true);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 1000 / 144, frameDivisor: 2, refreshMs: 1000 / 144 }), false);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 2000 / 144 - 0.2, frameDivisor: 2, refreshMs: 1000 / 144 }), true);

  // targetFps when display refresh <= target (refreshMs >= 1000/targetFps - 0.35) always renders
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 1, refreshMs: 1000 / 60, targetFps: 120 }), true);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 1, refreshMs: 1000 / 165, targetFps: 165 }), true);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 1, refreshMs: 1000 / 120 - 0.2, targetFps: 120 }), true);

  // targetFps when display refresh > target paces cleanly
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 8.33, refreshMs: 1000 / 120, targetFps: 60 }), false);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 15.7, refreshMs: 1000 / 120, targetFps: 60 }), true);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 6.1, refreshMs: 1000 / 165, targetFps: 90 }), false);
  assert.equal(rb.renderDue({ mode: 'playing', sinceLastMs: 10.2, refreshMs: 1000 / 165, targetFps: 90 }), true);

  // Non-playing menu stays idle-capped even with high targetFps
  assert.equal(rb.renderDue({ mode: 'pause', sinceLastMs: 8, refreshMs: 1000 / 165, targetFps: 165 }), false);
});

// ---------------------------------------------------------------------------
// 3. Hardware auto quality classification
// ---------------------------------------------------------------------------

test('render-budget: pickHardwareAutoQuality classifies low/mid/flagship devices and preserves pickAutoQuality baseline', async () => {
  const rb = await loadRenderBudget(['pickHardwareAutoQuality', 'pickAutoQuality', 'QUALITY_PRESETS']);

  // Low-end Android (3 GB low-RAM Adreno 610)
  const low1 = rb.pickHardwareAutoQuality({
    totalRamMb: 3072,
    isLowRam: true,
    cpuCores: 4,
    renderer: 'Adreno (TM) 610',
    maxRefreshHz: 60,
  });
  assert.equal(low1.tier, 'low');
  assert.equal(low1.quality, 'lite');
  assert.ok(low1.drsFloor <= 0.60, `low tier drsFloor (${low1.drsFloor}) must be <= 0.60`);
  assert.ok(rb.QUALITY_PRESETS[low1.maxQuality], 'low tier maxQuality must be valid preset');

  // Low-end Mali-G52 budget GPU
  const low2 = rb.pickHardwareAutoQuality({
    totalRamMb: 4096,
    isLowRam: false,
    cpuCores: 8,
    renderer: 'Mali-G52 MC2',
    maxRefreshHz: 60,
  });
  assert.equal(low2.tier, 'low');
  assert.equal(low2.quality, 'lite');
  assert.ok(low2.drsFloor <= 0.60);

  // Power-save override drops to low/lite
  const powerSave = rb.pickHardwareAutoQuality({
    totalRamMb: 8192,
    isLowRam: false,
    cpuCores: 8,
    renderer: 'Adreno (TM) 740',
    maxRefreshHz: 120,
    powerSave: true,
  });
  assert.equal(powerSave.tier, 'low');
  assert.equal(powerSave.quality, 'lite');
  assert.ok(powerSave.drsFloor <= 0.60);

  // Mid-range 120 Hz Android (Adreno 650, 6 GB)
  const mid = rb.pickHardwareAutoQuality({
    totalRamMb: 6144,
    isLowRam: false,
    cpuCores: 8,
    renderer: 'Adreno (TM) 650',
    maxRefreshHz: 120,
  });
  assert.equal(mid.tier, 'mid');
  assert.equal(mid.quality, 'balanced');
  assert.equal(mid.targetHz, 120);
  assert.ok(rb.QUALITY_PRESETS[mid.maxQuality]);

  // Flagship 165 Hz Android (Adreno 830, 12 GB)
  const flagship = rb.pickHardwareAutoQuality({
    totalRamMb: 12288,
    isLowRam: false,
    cpuCores: 8,
    renderer: 'Adreno (TM) 830',
    maxRefreshHz: 165,
  });
  assert.equal(flagship.tier, 'flagship');
  assert.equal(flagship.maxQuality, 'ultra3k');
  assert.equal(flagship.targetHz, 165);
  assert.ok(flagship.targetHz >= 120 && flagship.targetHz <= 165);
  assert.ok(rb.QUALITY_PRESETS[flagship.quality]);

  // Flagship on 240 Hz display caps targetHz <= 165
  const flagship240 = rb.pickHardwareAutoQuality({
    totalRamMb: 16384,
    isLowRam: false,
    cpuCores: 8,
    renderer: 'Adreno (TM) 830',
    maxRefreshHz: 240,
  });
  assert.equal(flagship240.tier, 'flagship');
  assert.equal(flagship240.maxQuality, 'ultra3k');
  assert.ok(flagship240.targetHz >= 120 && flagship240.targetHz <= 165, `240 Hz targetHz (${flagship240.targetHz}) must stay in [120, 165]`);

  // Adversarial empty/null inputs fail closed
  for (const empty of [null, undefined, {}]) {
    const out = rb.pickHardwareAutoQuality(empty);
    assert.ok(['low', 'mid', 'flagship'].includes(out.tier));
    assert.ok(rb.QUALITY_PRESETS[out.quality]);
    assert.ok(rb.QUALITY_PRESETS[out.maxQuality]);
    assert.ok(Number.isFinite(out.targetHz) && out.targetHz > 0);
    assert.ok(Number.isFinite(out.drsFloor) && out.drsFloor > 0 && out.drsFloor <= 1);
  }

  // Existing pickAutoQuality regression check
  assert.equal(rb.pickAutoQuality({ highGpuMs: 30, refreshMs: 1000 / 60 }), 'fast');
  assert.equal(rb.pickAutoQuality({ highGpuMs: NaN, refreshMs: 16.7 }), 'high');
});

// ---------------------------------------------------------------------------
// 4. Dynamic Resolution Scaling (DRS) controller
// ---------------------------------------------------------------------------

test('render-budget: createDrsController locks steady 120/165 Hz, steps down deterministically, recovers with hysteresis, rejects spikes, and enforces thermal/memory caps', async () => {
  const rb = await loadRenderBudget(['createDrsController', 'DRS_SCALE_LADDER']);

  // 4a. Steady on-budget frames at 120 Hz (8.0 ms) and 165 Hz (5.8 ms) stay locked at scale === 1.0
  for (const [fps, frameMs] of [[120, 8.0], [165, 5.8]]) {
    const drs = rb.createDrsController({ targetFps: fps });
    let now = 1000;
    for (let i = 0; i < 360; i += 1) {
      now += 1000 / fps;
      drs.sample(frameMs, now);
      assert.equal(drs.getState().scale, 1.0, `${fps} Hz steady frame #${i} must keep scale === 1.0`);
    }
  }

  // 4b. Sustained GPU overload steps down deterministically along DRS_SCALE_LADDER with cooldown & minScale
  for (const [fps, overloadMs, minScale] of [[120, 11.5, 0.65], [165, 8.5, 0.55]]) {
    const downHoldMs = 500;
    const downCooldownMs = 1200;
    const drs = rb.createDrsController({
      targetFps: fps,
      minScale,
      downHoldMs,
      downCooldownMs,
    });
    let now = 1000;
    let prevScale = drs.getState().scale;
    let lastDropAt = -Infinity;
    const seenDrops = [];

    for (let i = 0; i < 1800; i += 1) {
      now += overloadMs;
      drs.sample(overloadMs, now);
      const cur = drs.getState().scale;
      assert.ok(rb.DRS_SCALE_LADDER.includes(cur), `scale ${cur} must be on DRS_SCALE_LADDER`);
      assert.ok(cur >= minScale - 1e-9, `scale ${cur} must never go below minScale ${minScale}`);
      if (cur !== prevScale) {
        const prevIdx = rb.DRS_SCALE_LADDER.indexOf(prevScale);
        const curIdx = rb.DRS_SCALE_LADDER.indexOf(cur);
        assert.equal(curIdx, prevIdx + 1, `${fps} Hz overload must step down 1 rung at a time (${prevScale} -> ${cur})`);
        if (lastDropAt > -Infinity) {
          assert.ok(
            now - lastDropAt >= downCooldownMs - 1,
            `${fps} Hz step-down violated downCooldownMs: ${now - lastDropAt}ms < ${downCooldownMs}ms`,
          );
        }
        lastDropAt = now;
        seenDrops.push(cur);
        prevScale = cur;
      }
    }
    assert.ok(seenDrops.length >= 3, `${fps} Hz sustained overload must step down multiple rungs`);
    assert.equal(drs.getState().scale, minScale, `${fps} Hz sustained overload should reach minScale ${minScale}`);
  }

  // 4c. Hysteresis recovery: brief 500 ms headroom does NOT oscillate back up; >=3000 ms headroom steps up 1 rung per upCooldownMs
  {
    const upHoldMs = 3000;
    const upCooldownMs = 3000;
    const drs = rb.createDrsController({
      targetFps: 120,
      minScale: 0.72,
      downHoldMs: 500,
      downCooldownMs: 1200,
      upHoldMs,
      upCooldownMs,
    });
    let now = 1000;
    // Drive down to 0.72 (3 rungs down)
    for (let i = 0; i < 1200 && drs.getState().scale > 0.72; i += 1) {
      now += 11.5;
      drs.sample(11.5, now);
    }
    assert.equal(drs.getState().scale, 0.72, 'precondition: stepped down to 0.72');

    // Brief 500 ms headroom (< 0.78 * 8.333 = 6.5 ms) must NOT oscillate upward
    const briefStart = now;
    while (now - briefStart < 500) {
      now += 8.333;
      drs.sample(5.0, now);
      assert.equal(drs.getState().scale, 0.72, '500 ms headroom must not oscillate back up');
    }

    // Sustained headroom recovers cleanly 1 rung per upCooldownMs back to 1.0
    let prevScale = drs.getState().scale;
    let lastUpAt = -Infinity;
    const upEvents = [];
    for (let i = 0; i < 3600 && drs.getState().scale < 1.0; i += 1) {
      now += 8.333;
      drs.sample(5.0, now);
      const cur = drs.getState().scale;
      assert.ok(rb.DRS_SCALE_LADDER.includes(cur), `recovered scale ${cur} must stay on ladder`);
      if (cur !== prevScale) {
        const prevIdx = rb.DRS_SCALE_LADDER.indexOf(prevScale);
        const curIdx = rb.DRS_SCALE_LADDER.indexOf(cur);
        assert.equal(curIdx, prevIdx - 1, `recovery must step up 1 rung at a time (${prevScale} -> ${cur})`);
        if (lastUpAt > -Infinity) {
          assert.ok(
            now - lastUpAt >= upCooldownMs - 1,
            `step-up violated upCooldownMs: ${now - lastUpAt}ms < ${upCooldownMs}ms`,
          );
        } else {
          assert.ok(
            now - briefStart >= upHoldMs - 1,
            `first step-up violated upHoldMs: ${now - briefStart}ms < ${upHoldMs}ms`,
          );
        }
        lastUpAt = now;
        upEvents.push(cur);
        prevScale = cur;
      }
    }
    assert.deepEqual(upEvents, [0.8, 0.9, 1.0], 'sustained headroom must recover rung-by-rung to 1.0');
    assert.equal(drs.getState().scale, 1.0);
  }

  // 4d. Spike rejection (single 400 ms pause/resume hitch) & fail-closed NaN/negative inputs
  {
    const drs = rb.createDrsController({ targetFps: 120, downHoldMs: 500, downCooldownMs: 1200 });
    let now = 1000;
    for (let i = 0; i < 30; i += 1) {
      now += 8.333;
      drs.sample(7.5, now);
    }
    // Single 400 ms hitch
    now += 400;
    drs.sample(400, now);
    // Corrupt inputs
    drs.sample(NaN, now + 8);
    drs.sample(-12, now + 16);
    drs.sample(Infinity, now + 24);
    drs.sample(0, now + 32);
    drs.sample(7.5, NaN);
    // Continue normal frames
    for (let i = 0; i < 120; i += 1) {
      now += 8.333;
      drs.sample(7.5, now);
      assert.equal(drs.getState().scale, 1.0, 'single 400 ms hitch and NaN/negative samples must never trigger false DRS drop');
    }
  }

  // 4e. setEnabled(false), setTargetFps(), reset()
  {
    const drs = rb.createDrsController({ targetFps: 120, downHoldMs: 500, downCooldownMs: 1200 });
    drs.setEnabled(false);
    let now = 1000;
    for (let i = 0; i < 200; i += 1) {
      now += 14;
      drs.sample(14, now);
    }
    assert.equal(drs.getState().scale, 1.0, 'disabled DRS stays at 1.0');

    drs.setEnabled(true);
    drs.setTargetFps(165);
    // 7.8 ms exceeds 165 Hz budget (6.06 ms * 1.12 = 6.79 ms)
    for (let i = 0; i < 200; i += 1) {
      now += 7.8;
      drs.sample(7.8, now);
    }
    assert.ok(drs.getState().scale < 1.0, 'setTargetFps(165) must step down under sustained 7.8 ms frames');

    drs.reset();
    assert.equal(drs.getState().scale, 1.0, 'reset() restores scale === 1.0');
  }

  // 4f. Thermal status & Memory pressure immediate clamps and clean recovery when returning to 0
  {
    const drs = rb.createDrsController({ targetFps: 165 });
    assert.equal(drs.getState().scale, 1.0);

    // Thermal MODERATE (status = 2): immediate cap <= 0.80 & recommendedMaxHz <= 120
    drs.setThermalStatus(2);
    const modState = drs.getState();
    assert.ok(modState.scale <= 0.80 + 1e-9, `thermal=2 scale (${modState.scale}) must be <= 0.80`);
    assert.ok(
      Number.isFinite(modState.recommendedMaxHz) && modState.recommendedMaxHz <= 120,
      `thermal=2 recommendedMaxHz (${modState.recommendedMaxHz}) must be <= 120`,
    );

    // Thermal SEVERE (status = 3): immediate cap <= 0.65, shedHeavyPasses: true, recommendedMaxHz <= 90
    drs.setThermalStatus(3);
    const sevState = drs.getState();
    assert.ok(sevState.scale <= 0.65 + 1e-9, `thermal=3 scale (${sevState.scale}) must be <= 0.65`);
    assert.equal(sevState.shedHeavyPasses, true, 'thermal=3 must set shedHeavyPasses: true');
    assert.ok(
      Number.isFinite(sevState.recommendedMaxHz) && sevState.recommendedMaxHz <= 90,
      `thermal=3 recommendedMaxHz (${sevState.recommendedMaxHz}) must be <= 90`,
    );

    // Memory CRITICAL (level = 15): immediate cap <= 0.55 & shedHeavyPasses: true
    drs.setMemoryPressure(15);
    const memCrit = drs.getState();
    assert.ok(memCrit.scale <= 0.55 + 1e-9, `memory=15 scale (${memCrit.scale}) must be <= 0.55`);
    assert.equal(memCrit.shedHeavyPasses, true, 'memory=15 must set shedHeavyPasses: true');

    // Clearing thermal alone while memory=15 remains active must keep memory clamp active
    drs.setThermalStatus(0);
    const memStillCrit = drs.getState();
    assert.ok(memStillCrit.scale <= 0.55 + 1e-9, 'clearing thermal while memory=15 must retain <= 0.55 clamp');
    assert.equal(memStillCrit.shedHeavyPasses, true, 'clearing thermal while memory=15 must keep shedHeavyPasses: true');

    // Clearing memory pressure to 0 clears both clamps cleanly
    drs.setMemoryPressure(0);
    const cleared = drs.getState();
    assert.equal(cleared.shedHeavyPasses, false, 'clearing thermal & memory pressure to 0 must clear shedHeavyPasses');
    assert.ok(
      cleared.recommendedMaxHz == null || cleared.recommendedMaxHz >= 165,
      `clearing thermal pressure must remove <=90/120 Hz cap (got ${cleared.recommendedMaxHz})`,
    );
    assert.equal(cleared.scale, 1.0, 'clearing thermal & memory pressure when un-overloaded restores scale === 1.0');
  }
});

// ---------------------------------------------------------------------------
// 5. 200+ Hz Native Gyro Pull (src/gyro-aim.js pushNativeDelta)
// ---------------------------------------------------------------------------

test('gyro-aim: 200+ Hz pushNativeDelta matches pushNativeSample across all 4 angles, supports calibration/deadzone/clamping, and enforces +0 rollDelta', async () => {
  const { createGyroController, GYRO_DEFAULTS } = await loadGyro();

  const probe = createGyroController({ mode: 'always', screenAngle: 90 });
  assert.equal(typeof probe.pushNativeDelta, 'function', 'createGyroController() must expose pushNativeDelta()');

  // Anchor-only frame (count > 0, dtSec === 0) marks native sensor available with zero delta
  probe.pushNativeDelta(0, 0, 0, 0, 1, 90);
  const anchorStatus = probe.getStatus();
  assert.equal(anchorStatus.source, 'native', 'pushNativeDelta must set source: "native"');
  assert.equal(anchorStatus.available, true, 'pushNativeDelta must set available: true');
  const anchorOut = probe.consume({ aiming: false, weapon: 'rifle' });
  assertExactZero(anchorOut.yawDelta, 'anchor-only yawDelta');
  assertExactZero(anchorOut.pitchDelta, 'anchor-only pitchDelta');
  assert.ok(Object.is(anchorOut.rollDelta, 0), 'anchor-only rollDelta must be +0');

  // Exact <1e-9 parity vs 4x 200 Hz pushNativeSample across all 4 screen angles, hip/ADS/sniper, and invertY
  const wx = -0.85;
  const wy = 0.62;
  const wz = -1.15;
  const sampleDtSec = 0.005; // 200 Hz
  const batchCount = 4;
  const batchDtSec = sampleDtSec * batchCount; // 20 ms
  const sampleDtNs = Math.round(sampleDtSec * 1e9);

  for (const angle of [0, 90, 180, 270]) {
    for (const invertY of [false, true]) {
      for (const [aiming, weapon] of [[false, 'rifle'], [true, 'rifle'], [true, 'sniper']]) {
        const sampleCtrl = createGyroController({ mode: 'always', sensitivity: 1.25, invertY, screenAngle: angle });
        const deltaCtrl = createGyroController({ mode: 'always', sensitivity: 1.25, invertY, screenAngle: angle });

        let tsNs = 1_000_000_000;
        sampleCtrl.pushNativeSample(wx, wy, wz, tsNs, angle); // anchor
        for (let i = 0; i < batchCount; i += 1) {
          tsNs += sampleDtNs;
          sampleCtrl.pushNativeSample(wx, wy, wz, tsNs, angle);
        }
        const expected = sampleCtrl.consume({ aiming, weapon });

        deltaCtrl.pushNativeDelta(
          wx * batchDtSec,
          wy * batchDtSec,
          wz * batchDtSec,
          batchDtSec,
          batchCount,
          angle,
        );
        const actual = deltaCtrl.consume({ aiming, weapon });

        assert.equal(deltaCtrl.getStatus().source, 'native');
        assert.equal(deltaCtrl.getStatus().available, true);
        assert.equal(deltaCtrl.getStatus().screenAngle, angle);
        assertApprox(actual.yawDelta, expected.yawDelta, 1e-9, `angle=${angle} invertY=${invertY} ${weapon} yawDelta`);
        assertApprox(actual.pitchDelta, expected.pitchDelta, 1e-9, `angle=${angle} invertY=${invertY} ${weapon} pitchDelta`);
        assert.ok(Object.is(actual.rollDelta, 0), `angle=${angle} rollDelta must be exact +0`);
      }
    }
  }

  // Zero-bias calibration via pushNativeDelta
  {
    const drift = { wx: 0.03, wy: -0.025, wz: 0.01 };
    const calCtrl = createGyroController({ mode: 'always', screenAngle: 90 });
    calCtrl.startCalibration(GYRO_DEFAULTS.calibrationSamples);
    for (let i = 0; i < GYRO_DEFAULTS.calibrationSamples; i += 1) {
      calCtrl.pushNativeDelta(drift.wx * 0.005, drift.wy * 0.005, drift.wz * 0.005, 0.005, 1, 90);
    }
    const cal = calCtrl.getCalibration();
    assert.equal(cal.active, false, 'calibration via pushNativeDelta must finish');
    assert.equal(cal.progress, 1);
    assertApprox(cal.bias.wx, drift.wx, 1e-9, 'calibrated bias.wx');
    assertApprox(cal.bias.wy, drift.wy, 1e-9, 'calibrated bias.wy');
    assertApprox(cal.bias.wz, drift.wz, 1e-9, 'calibrated bias.wz');

    calCtrl.setConfig({ deadzoneRadPerSec: 0 });
    calCtrl.pushNativeDelta(drift.wx * 0.02, drift.wy * 0.02, drift.wz * 0.02, 0.02, 4, 90);
    const stationary = calCtrl.consume({ aiming: false, weapon: 'rifle' });
    assertExactZero(stationary.yawDelta, 'post-calibration stationary pushNativeDelta yawDelta');
    assertExactZero(stationary.pitchDelta, 'post-calibration stationary pushNativeDelta pitchDelta');
    assert.ok(Object.is(stationary.rollDelta, 0));
  }

  // Deadzone, pure roll rejection, dt hitch clamp, rate/step clamp, and NaN/Infinity fail-closed
  {
    const ctrl = createGyroController({ mode: 'always', sensitivity: 1.0, screenAngle: 90 });
    // Micro-noise below 0.015 rad/s deadzone
    ctrl.pushNativeDelta(0.01 * 0.02, -0.005 * 0.02, 4.0 * 0.02, 0.02, 4, 90);
    const micro = ctrl.consume();
    assertExactZero(micro.yawDelta, 'deadzone must suppress micro-noise');
    assertExactZero(micro.pitchDelta, 'deadzone must suppress micro-noise');
    assert.ok(Object.is(micro.rollDelta, 0));

    // Extreme angular velocity spike clamped by maxRadPerSec (12.0 rad/s)
    const clampCtrl = createGyroController({ mode: 'always', sensitivity: 1.0, deadzoneRadPerSec: 0, screenAngle: 90 });
    clampCtrl.pushNativeDelta(500 * 0.01, -500 * 0.01, 999 * 0.01, 0.01, 2, 90);
    const spikeOut = clampCtrl.consume();
    assert.ok(Math.abs(spikeOut.yawDelta) <= GYRO_DEFAULTS.maxRadPerSec * 0.01 + 1e-9, 'pushNativeDelta must clamp rate to maxRadPerSec');
    assert.ok(Math.abs(spikeOut.pitchDelta) <= GYRO_DEFAULTS.maxRadPerSec * 0.01 + 1e-9, 'pushNativeDelta must clamp pitch rate to maxRadPerSec');
    assert.ok(Object.is(spikeOut.rollDelta, 0));

    // 5s hitch dt clamped to maxDtSec (0.05s)
    clampCtrl.pushNativeDelta(1.0 * 5.0, -1.0 * 5.0, 0, 5.0, 10, 90);
    const hitchOut = clampCtrl.consume();
    assertApprox(hitchOut.yawDelta, GYRO_DEFAULTS.maxDtSec, 1e-9, 'pushNativeDelta 5s hitch must clamp dt to maxDtSec');
    assertApprox(hitchOut.pitchDelta, GYRO_DEFAULTS.maxDtSec, 1e-9, 'pushNativeDelta 5s hitch pitch clamp');
    assert.ok(Object.is(hitchOut.rollDelta, 0));

    // Adversarial NaN / Infinity / negative dt fail closed
    clampCtrl.pushNativeDelta(NaN, 0, 0, 0.01, 2, 90);
    clampCtrl.pushNativeDelta(1, Infinity, 0, 0.01, 2, 90);
    clampCtrl.pushNativeDelta(1, 0, 0, -0.01, 2, 90);
    clampCtrl.pushNativeDelta(1, 0, 0, NaN, 2, 90);
    const afterBad = clampCtrl.consume();
    assertExactZero(afterBad.yawDelta, 'bad pushNativeDelta yawDelta');
    assertExactZero(afterBad.pitchDelta, 'bad pushNativeDelta pitchDelta');
    assert.ok(Object.is(afterBad.rollDelta, 0));
  }
});

// ---------------------------------------------------------------------------
// 6. Pro Touch UX (src/touch-controls.js)
// ---------------------------------------------------------------------------

test('touch-controls: TOUCH_PRO_DEFAULTS preserves TOUCH_DEFAULTS, supports fire-drag-aim (3 px slop), claw isolation, and zero-alloc getHold(action)', async () => {
  const mod = await loadTouch();

  // TOUCH_DEFAULTS must remain exact and unmutated
  assert.ok(Object.isFrozen(mod.TOUCH_DEFAULTS), 'TOUCH_DEFAULTS must stay frozen');
  assert.deepEqual(mod.TOUCH_DEFAULTS, {
    touchSensitivity: 1.0,
    crouchToggle: true,
    adsToggle: true,
    autoSprintThreshold: 0.78,
    stickDeadzone: 0.14,
    stickRadiusPx: 56,
  });

  // TOUCH_PRO_DEFAULTS exported and frozen
  assert.ok(mod.TOUCH_PRO_DEFAULTS && typeof mod.TOUCH_PRO_DEFAULTS === 'object', 'src/touch-controls.js must export TOUCH_PRO_DEFAULTS');
  assert.ok(Object.isFrozen(mod.TOUCH_PRO_DEFAULTS), 'TOUCH_PRO_DEFAULTS must be frozen');
  assert.equal(mod.TOUCH_PRO_DEFAULTS.fireDragAim, true, 'TOUCH_PRO_DEFAULTS.fireDragAim must default to true');
  assert.equal(mod.TOUCH_PRO_DEFAULTS.floatingStick, true, 'TOUCH_PRO_DEFAULTS.floatingStick must default to true');

  const ctrl = mod.createTouchController();
  assert.equal(typeof ctrl.onActionMove, 'function', 'createTouchController() must expose onActionMove()');
  assert.equal(typeof ctrl.getHold, 'function', 'createTouchController() must expose getHold(action)');

  // 6a. Fire-thumb drag-to-aim with 3 px slop
  ctrl.onActionDown('fire', 10, 700, 300);
  assert.equal(ctrl.getHolds().fire, true);
  assert.equal(ctrl.getHold('fire'), true);
  assert.equal(ctrl.consumeEdges().fireTap, true);

  // Tiny 2 px tap jitter produces exact 0 look delta while preserving fire hold
  ctrl.onActionMove('fire', 10, 702, 300);
  ctrl.onActionMove('fire', 10, 701, 301.5);
  assert.deepEqual(ctrl.consumeLook({ aiming: false, weapon: 'rifle' }), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 });
  assert.equal(ctrl.getHolds().fire, true);

  // Real 25 px drag rightward & downward tracks target smoothly while keeping holds.fire === true
  ctrl.onActionMove('fire', 10, 725, 310);
  const fireDrag = ctrl.consumeLook({ aiming: false, weapon: 'rifle' });
  assert.ok(fireDrag.yawDelta < 0, `25 px rightward fire-drag must yield negative yawDelta, got ${fireDrag.yawDelta}`);
  assert.ok(fireDrag.pitchDelta < 0, `downward fire-drag must yield negative pitchDelta, got ${fireDrag.pitchDelta}`);
  assert.ok(Object.is(fireDrag.rollDelta, 0), 'fire-drag rollDelta must be +0');
  assert.equal(ctrl.getHolds().fire, true, 'fire hold must remain active during drag');
  assert.equal(ctrl.getHold('fire'), true);

  // Subsequent move tracks smoothly without dropping fire
  ctrl.onActionMove('fire', 10, 745, 310);
  const fireDrag2 = ctrl.consumeLook({ aiming: false, weapon: 'rifle' });
  assert.ok(fireDrag2.yawDelta < 0, 'continued fire-drag tracks rightward');
  assert.ok(Object.is(fireDrag2.rollDelta, 0));
  assert.equal(ctrl.getHolds().fire, true);

  // Release fire stops drag-aim cleanly
  ctrl.onActionUp('fire', 10);
  assert.equal(ctrl.getHolds().fire, false);
  assert.equal(ctrl.getHold('fire'), false);
  ctrl.onActionMove('fire', 10, 780, 310);
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 });

  // Disabling fireDragAim suppresses fire drag look while keeping fire hold working
  ctrl.setConfig({ fireDragAim: false });
  ctrl.onActionDown('fire', 11, 700, 300);
  ctrl.onActionMove('fire', 11, 740, 320);
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 });
  assert.equal(ctrl.getHolds().fire, true);
  ctrl.onActionUp('fire', 11);
  ctrl.setConfig({ fireDragAim: true });

  // 6b. Strict claw isolation
  // Case 1: Active lookZone pointer already owns look -> fire-drag MUST NOT steal look
  ctrl.onLookDown(2, 600, 200);
  ctrl.onActionDown('fire', 3, 720, 300);
  assert.equal(ctrl.getHolds().fire, true);
  ctrl.onActionMove('fire', 3, 760, 320);
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 }, 'fire-drag must never steal look from active lookZone pointer');
  ctrl.onLookMove(2, 630, 200);
  const clawLook1 = ctrl.consumeLook();
  assert.ok(clawLook1.yawDelta < 0, 'active lookZone pointer still owns look');
  assert.equal(ctrl.getHolds().fire, true);
  ctrl.onLookUp(2);
  ctrl.onActionUp('fire', 3);

  // Case 2: New lookZone pointer lands while fire-drag is active -> smoothly takes look WITHOUT dropping holds.fire
  ctrl.onActionDown('fire', 3, 720, 300);
  ctrl.onActionMove('fire', 3, 750, 300);
  assert.ok(ctrl.consumeLook().yawDelta < 0, 'fire-drag active before claw handoff');
  assert.equal(ctrl.getHolds().fire, true);

  ctrl.onLookDown(4, 600, 200);
  assert.equal(ctrl.getHolds().fire, true, 'new lookZone pointer must not drop holds.fire');
  assert.equal(ctrl.getHold('fire'), true);

  ctrl.onActionMove('fire', 3, 790, 300);
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 }, 'after lookZone handoff, fire pointer stops driving look');
  ctrl.onLookMove(4, 625, 200);
  const clawLook2 = ctrl.consumeLook();
  assert.ok(clawLook2.yawDelta < 0, 'new lookZone pointer drives look smoothly');
  assert.equal(ctrl.getHolds().fire, true, 'holds.fire stays true throughout lookZone drag');

  ctrl.onLookUp(4);
  assert.equal(ctrl.getHolds().fire, true, 'releasing lookZone pointer leaves holds.fire intact');
  ctrl.onActionUp('fire', 3);

  // Non-finite coords fail closed
  ctrl.onActionDown('fire', 12, NaN, Infinity);
  ctrl.onActionMove('fire', 12, Infinity, NaN);
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 });
  ctrl.onActionUp('fire', 12);

  // 6c. Zero-alloc scalar getHold(action) matches getHolds()[action] across all 9 hold keys
  const HOLD_KEYS = ['forward', 'back', 'left', 'right', 'sprint', 'crouch', 'fire', 'aim', 'scores'];
  const assertHoldParity = (label) => {
    const holds = ctrl.getHolds();
    for (const key of HOLD_KEYS) {
      const scalar = ctrl.getHold(key);
      assert.equal(typeof scalar, 'boolean', `${label}: getHold("${key}") must return strict boolean`);
      assert.equal(scalar, holds[key], `${label}: getHold("${key}") must match getHolds().${key}`);
    }
    assert.equal(ctrl.getHold('nonexistent'), false, `${label}: unknown action must return false`);
    assert.equal(ctrl.getHold(null), false, `${label}: null action must return false`);
  };

  ctrl.reset();
  assertHoldParity('idle');

  ctrl.onStickDown(1, 100, 240, 100, 300, 56); // forward + sprint
  ctrl.onActionDown('fire', 3, 720, 300);
  ctrl.onActionDown('crouch', 5);
  ctrl.onActionDown('aim', 6);
  ctrl.onActionDown('scores', 7);
  assertHoldParity('active multi-hold');

  ctrl.reset();
  assertHoldParity('post-reset');
});

// ---------------------------------------------------------------------------
// 7. HighQualityComposite no-op same-size guard
// ---------------------------------------------------------------------------

test('high-quality-composite: setSize() short-circuits identical dimensions/aoScale without reallocating FBOs', async () => {
  const { createHighQualityComposite } = await loadComposite();
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const ao = new GTAOPass(scene, camera, 1, 1);

  let aoSetSizeCalls = 0;
  const origAoSetSize = ao.setSize.bind(ao);
  ao.setSize = (w, h) => {
    aoSetSizeCalls += 1;
    return origAoSetSize(w, h);
  };

  const composite = createHighQualityComposite(scene, camera, ao);
  try {
    composite.setSize(1920, 1080, 0.6);
    assert.equal(aoSetSizeCalls, 1, 'initial setSize allocates once');

    composite.setSize(1920, 1080, 0.6);
    assert.equal(aoSetSizeCalls, 1, 'identical setSize(1920, 1080, 0.6) must be a no-op');

    composite.setSize(1536, 864, 0.6);
    assert.equal(aoSetSizeCalls, 2, 'DRS step-down resizes render targets');

    composite.setSize(1536, 864, 0.6);
    assert.equal(aoSetSizeCalls, 2, 'repeated DRS size is a no-op');

    composite.setSize(1536, 864, 0.78);
    assert.equal(aoSetSizeCalls, 3, 'changing aoScale updates AO target');
  } finally {
    composite.dispose();
  }
});

// ---------------------------------------------------------------------------
// 8. Synthetic positive & adversarial self-tests for checkMobilePerfContract
// ---------------------------------------------------------------------------

test('gate-mobile-perf: checkMobilePerfContract passes valid synthetic fixtures and rejects regressions & comment-only spoofs', (t) => {
  // Positive 1: SCANNED_MATERIAL_PRESETS variant
  const validFiles = validSyntheticRepoFiles({ useUsesScannedFn: false });
  const pass1 = checkMobilePerfContract(withTempRepo(t, validFiles));
  assert.equal(pass1.passed, true, `valid fixture #1 should pass: ${pass1.errors.join('; ')}`);
  assert.deepEqual(pass1.errors, []);

  // Positive 2: usesScannedMaterials() + explicit frameRate options variant
  const validFiles2 = validSyntheticRepoFiles({ useUsesScannedFn: true });
  const pass2 = checkMobilePerfContract(withTempRepo(t, validFiles2));
  assert.equal(pass2.passed, true, `valid fixture #2 should pass: ${pass2.errors.join('; ')}`);
  assert.deepEqual(pass2.errors, []);

  // Adversarial 1: missing ultra3k & createDrsController in src/render-budget.js
  const badBudget = {
    ...validFiles,
    'src/render-budget.js': validFiles['src/render-budget.js']
      .replace(/ultra3k:[^\n]+\n/, '')
      .replace('export function createDrsController()', 'function _unusedDrs()'),
  };
  const badBudgetRes = checkMobilePerfContract(withTempRepo(t, badBudget));
  assert.equal(badBudgetRes.passed, false);
  assert.ok(badBudgetRes.errors.some((e) => e.includes('createDrsController')));
  assert.ok(badBudgetRes.errors.some((e) => e.includes('ultra3k')));

  // Adversarial 2: comment-only spoof in src/render-budget.js
  const commentBudget = {
    ...validFiles,
    'src/render-budget.js': [
      '// export const HRR_MIN_HZ = 120; export const HRR_MAX_HZ = 165;',
      "// export const FRAME_RATE_OPTIONS = ['full','165','144','120','90','60','half'];",
      '// export const DRS_SCALE_LADDER = [1.0, 0.9, 0.8, 0.72, 0.65, 0.55];',
      '// export function createDrsController() {}',
      'export const QUALITY_PRESETS = {};',
    ].join('\n'),
  };
  const commentBudgetRes = checkMobilePerfContract(withTempRepo(t, commentBudget));
  assert.equal(commentBudgetRes.passed, false);
  assert.ok(commentBudgetRes.errors.length >= 2);

  // Adversarial 3: controls.js reverted to full/half only & missing haptics/dynamicResolution
  const badControls = {
    ...validFiles,
    'src/controls.js': "export function loadSettings(s) { return { frameRate: ['full', 'half'].includes(s?.frameRate) ? s.frameRate : 'full' }; }",
  };
  const badControlsRes = checkMobilePerfContract(withTempRepo(t, badControls));
  assert.equal(badControlsRes.passed, false);
  assert.ok(badControlsRes.errors.some((e) => e.includes('controls:frame-rate-options')));
  assert.ok(badControlsRes.errors.some((e) => e.includes('controls:mobile-perf-settings')));

  // Adversarial 4: gyro-aim.js missing pushNativeDelta
  const badGyro = {
    ...validFiles,
    'src/gyro-aim.js': 'export function createGyroController() { return { consume() { return { yawDelta: 0, pitchDelta: 0, rollDelta: 0 }; } }; }',
  };
  const badGyroRes = checkMobilePerfContract(withTempRepo(t, badGyro));
  assert.equal(badGyroRes.passed, false);
  assert.ok(badGyroRes.errors.some((e) => e.includes('pushNativeDelta')));

  // Adversarial 5: touch-controls.js missing TOUCH_PRO_DEFAULTS / onActionMove / getHold / eq-touch-move-zone
  const badTouch = {
    ...validFiles,
    'src/touch-controls.js': 'export const TOUCH_DEFAULTS = {}; export function createTouchController() { return { onActionDown() {} }; }',
  };
  const badTouchRes = checkMobilePerfContract(withTempRepo(t, badTouch));
  assert.equal(badTouchRes.passed, false);
  assert.ok(badTouchRes.errors.some((e) => e.includes('TOUCH_PRO_DEFAULTS')));
  assert.ok(badTouchRes.errors.some((e) => e.includes('onActionMove')));
  assert.ok(badTouchRes.errors.some((e) => e.includes('getHold')));
  assert.ok(badTouchRes.errors.some((e) => e.includes('eq-touch-move-zone')));

  // Adversarial 6: high-quality-composite.js missing same-size early-return guard
  const badComposite = {
    ...validFiles,
    'src/high-quality-composite.js': 'export function createHighQualityComposite(s, c, ao) { const hdr = { setSize() {} }; return { setSize(w, h, sc) { hdr.setSize(w, h); ao.setSize(w * sc, h * sc); } }; }',
  };
  const badCompositeRes = checkMobilePerfContract(withTempRepo(t, badComposite));
  assert.equal(badCompositeRes.passed, false);
  assert.ok(badCompositeRes.errors.some((e) => e.includes('composite:noop-set-size')));

  // Adversarial 7: main.js comment-only spoof + O(n) rafIntervals.shift() regression
  const badMain = {
    ...validFiles,
    'src/main.js': [
      "// import { createDrsController, effectiveShadowTick } from './render-budget.js';",
      '// window.__emberAndroidThermal = () => drs.setThermalStatus();',
      '// window.__emberAndroidMemoryPressure = () => drs.setMemoryPressure();',
      '// window.emberAndroid?.drainGyroDeltas?.(); gyro.pushNativeDelta();',
      '// applyRenderScale(); triggerHaptic("fire"); triggerHaptic("hit"); triggerHaptic("kill");',
      'const rafIntervals = []; rafIntervals.shift();',
      'function applyQuality(value) { sun.shadow.mapSize.set(config.shadow, config.shadow); }',
    ].join('\n'),
  };
  const badMainRes = checkMobilePerfContract(withTempRepo(t, badMain));
  assert.equal(badMainRes.passed, false);
  assert.ok(badMainRes.errors.some((e) => e.includes('main:shadow-zero-and-ultra3k')));
  assert.ok(badMainRes.errors.some((e) => e.includes('main:drs-and-render-scale')));
  assert.ok(badMainRes.errors.some((e) => e.includes('main:native-gyro-pull')));
  assert.ok(badMainRes.errors.some((e) => e.includes('main:hrr-shadow-tick-and-ring-buffer')));
  assert.ok(badMainRes.errors.some((e) => e.includes('main:thermal-and-memory-hooks')));
  assert.ok(badMainRes.errors.some((e) => e.includes('main:gameplay-haptics')));

  // Adversarial 8: ui.js aria-live="polite" must NOT false-pass lite quality option check
  const badUi = {
    ...validFiles,
    'src/ui.js': 'export function createUI() { return `<div aria-live="polite" class="eq-fps"></div>`; }',
  };
  const badUiRes = checkMobilePerfContract(withTempRepo(t, badUi));
  assert.equal(badUiRes.passed, false);
  assert.ok(badUiRes.errors.some((e) => e.includes('lite quality option')));
  assert.ok(badUiRes.errors.some((e) => e.includes('ultra3k quality option')));

  // Adversarial 9: i18n.js missing EN parity or CJK leaked into EN
  const badI18n = {
    ...validFiles,
    'src/i18n.js': validFiles['src/i18n.js']
      .replace("    'settings.haptics': 'Haptic Feedback',\n", '')
      .replace("'Ultra 3K'", "'极致 3K'"),
  };
  const badI18nRes = checkMobilePerfContract(withTempRepo(t, badI18n));
  assert.equal(badI18nRes.passed, false);
  assert.ok(badI18nRes.errors.some((e) => e.includes('en missing keys: settings.haptics')));
  assert.ok(badI18nRes.errors.some((e) => e.includes('CJK-free English')));
});

// ---------------------------------------------------------------------------
// 9. Live repository wiring gate
// ---------------------------------------------------------------------------

test('gate-mobile-perf: repository passes checkMobilePerfContract with zero errors', () => {
  const result = checkMobilePerfContract(REPO_ROOT);
  assert.equal(
    result.passed,
    true,
    `Mobile perf contract gate failed with ${result.errors.length} error(s):\n  - ${result.errors.join('\n  - ')}`,
  );
  assert.deepEqual(result.errors, []);
});
