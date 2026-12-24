// Deterministic multi-device adaptive viewport, FOV, viewmodel framing, planar reflection,
// safe-area, source-contract, and DOM layout geometry unit tests (Node 22 built-in node:test).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { QUALITY_PRESETS, drawingScale } from '../src/render-budget.js';
import { checkViewportContract, REQUIRED_VIEWPORT_EXPORTS } from './gate-adaptive-viewport.mjs';
import { evaluateLayoutSnapshot, parseTransformScales } from './gate-mobile-layout.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const EXPECTED_PROFILES = Object.freeze([
  { id: 'desktop-16x9', width: 1280, height: 720, dpr: 1, touch: false, safeInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
  { id: 'phone-21x9-notch', width: 915, height: 412, dpr: 2.625, touch: true, safeInsets: { top: 0, right: 16, bottom: 20, left: 44 } },
  { id: 'phone-20x9-cutout', width: 844, height: 390, dpr: 3, touch: true, safeInsets: { top: 0, right: 47, bottom: 21, left: 47 } },
  { id: 'phone-16x9-compact', width: 640, height: 360, dpr: 2, touch: true, safeInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
  { id: 'tablet-4x3', width: 1024, height: 768, dpr: 2, touch: true, safeInsets: { top: 24, right: 0, bottom: 16, left: 0 } },
  { id: 'foldable-inner', width: 717, height: 841, dpr: 2.5, touch: true, safeInsets: { top: 28, right: 0, bottom: 20, left: 0 } },
  { id: 'phone-portrait', width: 390, height: 844, dpr: 3, touch: true, safeInsets: { top: 47, right: 0, bottom: 34, left: 0 } },
  { id: 'split-screen-narrow', width: 420, height: 412, dpr: 2.5, touch: true, safeInsets: { top: 0, right: 0, bottom: 16, left: 0 } },
  { id: 'ultrawide-32x9', width: 1280, height: 360, dpr: 2, touch: true, safeInsets: { top: 0, right: 32, bottom: 16, left: 32 } },
]);

const WEAPON_ANCHORS = Object.freeze({
  rifle: { fov: 51, desktopHipX: 0.315 * 1.06, baseDepth: 0.785 },
  sniper: { fov: 51, desktopHipX: 0.365 * 1.06, baseDepth: 0.845 },
  pistol: { fov: 52, desktopHipX: 0.103, baseDepth: 0.326 },
  knife: { fov: 64, desktopHipX: 0.164, baseDepth: 0.407 },
});

let cachedViewport = null;
async function loadViewport() {
  if (cachedViewport) return cachedViewport;
  try {
    cachedViewport = await import('../src/adaptive-viewport.js');
    return cachedViewport;
  } catch (error) {
    assert.fail(`src/adaptive-viewport.js could not be loaded: ${error.message}`);
  }
}

async function loadSniperScope() {
  try {
    return await import('../src/sniper-scope.js');
  } catch (error) {
    assert.fail(`src/sniper-scope.js could not be loaded: ${error.message}`);
  }
}

function makeTempRepo(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-viewport-gate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

function buildValidSyntheticRepoFiles() {
  return {
    'index.html': '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">',
    'armory.html': '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">',
    'src/style.css': [
      ':root {',
      '  --eq-safe-top: max(env(safe-area-inset-top, 0px), var(--eq-native-safe-top, 0px));',
      '  --eq-safe-right: max(env(safe-area-inset-right, 0px), var(--eq-native-safe-right, 0px));',
      '  --eq-safe-bottom: max(env(safe-area-inset-bottom, 0px), var(--eq-native-safe-bottom, 0px));',
      '  --eq-safe-left: max(env(safe-area-inset-left, 0px), var(--eq-native-safe-left, 0px));',
      '}',
      'html, body, #app { width: 100dvw; height: 100dvh; }',
      '.game-canvas { touch-action: none; }',
      '.eq-mcard-art svg { width: 100%; height: 100%; }',
    ].join('\n'),
    'src/adaptive-viewport.js': REQUIRED_VIEWPORT_EXPORTS.map(name => `export const ${name} = 1;`).join('\n'),
    'src/sniper-scope.js': [
      "import { computeAdaptiveFov } from './adaptive-viewport.js';",
      'export function gameplayFov(weapon, aiming, aspect) {',
      "  const base = 65 - aiming * (weapon === 'sniper' ? 47 : 17);",
      '  return computeAdaptiveFov(base, aspect);',
      '}',
    ].join('\n'),
    'src/main.js': [
      "import { classifyViewportLayout } from './adaptive-viewport.js';",
      'function resize() {',
      '  const layout = classifyViewportLayout({ width: 1280, height: 720, touch: false, safeInsets: {} });',
      '  root.dataset.layoutClass = layout.layoutClass;',
      '}',
      'const ro = new ResizeObserver(resize);',
      'window.visualViewport?.addEventListener("resize", resize);',
      'window.addEventListener("orientationchange", resize);',
      'const fov = gameplayFov(zoomWeapon, aiming, camera.aspect);',
      'if (guestMode) {} else if (session?.single) { await mountMatch(); resize(); }',
    ].join('\n'),
    'src/viewmodel.js': "import { computeViewmodelFraming } from './adaptive-viewport.js'; const f = computeViewmodelFraming('rifle', 1.77);",
    'src/knife-viewmodel.js': "import { computeViewmodelFraming } from './adaptive-viewport.js'; const f = computeViewmodelFraming('knife', 1.77);",
    'src/pistol-showcase.js': "import { computeViewmodelFraming } from './adaptive-viewport.js'; const f = computeViewmodelFraming('pistol', 1.77);",
    'src/cyber-reflections.js': "import { computeReflectionTargetSize } from './adaptive-viewport.js'; const s = computeReflectionTargetSize({});",
  };
}

test('adaptive-viewport: canonical constants, frozen 9 DEVICE_PROFILES, and exact desktop 16:9 FOV preservation', async () => {
  const vp = await loadViewport();
  const { gameplayFov } = await loadSniperScope();

  assert.equal(vp.REFERENCE_ASPECT, 16 / 9);
  assert.equal(vp.MIN_HIP_FOV, 65);
  assert.equal(vp.MAX_HIP_FOV, 94);
  assert.ok(Object.isFrozen(vp.DEVICE_PROFILES), 'DEVICE_PROFILES must be frozen');
  assert.equal(vp.DEVICE_PROFILES.length, 9, 'DEVICE_PROFILES must contain exactly 9 profiles');

  for (const expected of EXPECTED_PROFILES) {
    const actual = vp.DEVICE_PROFILES.find(p => p.id === expected.id);
    assert.ok(actual, `missing canonical profile "${expected.id}"`);
    assert.equal(actual.width, expected.width, `${expected.id} width`);
    assert.equal(actual.height, expected.height, `${expected.id} height`);
    assert.equal(actual.dpr, expected.dpr, `${expected.id} dpr`);
    assert.equal(actual.touch, expected.touch, `${expected.id} touch`);
    assert.deepEqual(actual.safeInsets, expected.safeInsets, `${expected.id} safeInsets`);
  }

  // Exact bit-for-bit desktop 16:9 & wider aspect preservation (zero comfort-gate drift).
  for (const base of [65, 48, 18]) {
    assert.equal(vp.computeAdaptiveFov(base), base);
    assert.equal(vp.computeAdaptiveFov(base, 16 / 9), base);
    assert.equal(vp.computeAdaptiveFov(base, 16 / 9 - 5e-7), base);
    assert.equal(vp.computeAdaptiveFov(base, 915 / 412), base);
    assert.equal(vp.computeAdaptiveFov(base, 1280 / 360), base);
  }

  // Zero regression on 2-argument gameplayFov(weapon, aiming) and 16:9 3-argument calls.
  assert.equal(gameplayFov('rifle', 0), 65);
  assert.equal(gameplayFov('rifle', 1), 48);
  assert.equal(gameplayFov('pistol', 0), 65);
  assert.equal(gameplayFov('pistol', 1), 48);
  assert.equal(gameplayFov('sniper', 0), 65);
  assert.equal(gameplayFov('sniper', 1), 18);
  assert.equal(gameplayFov('knife', 0), 65);

  assert.equal(gameplayFov('rifle', 0, 16 / 9), 65);
  assert.equal(gameplayFov('rifle', 1, 16 / 9), 48);
  assert.equal(gameplayFov('sniper', 1, 16 / 9), 18);

  // Portrait aspect expands gameplayFov consistently with computeAdaptiveFov.
  const portraitAspect = 390 / 844;
  assert.equal(gameplayFov('rifle', 0, portraitAspect), vp.computeAdaptiveFov(65, portraitAspect));
  assert.equal(gameplayFov('rifle', 1, portraitAspect), vp.computeAdaptiveFov(48, portraitAspect));
  assert.equal(gameplayFov('sniper', 1, portraitAspect), vp.computeAdaptiveFov(18, portraitAspect));
  assert.ok(gameplayFov('rifle', 0, portraitAspect) > 65);
  assert.ok(gameplayFov('sniper', 1, portraitAspect) > 18);
});

test('adaptive-viewport: FOV monotonicity, >=52° horizontal FOV, <=94° vertical comfort cap, and proportional ADS/scope across all 9 profiles', async () => {
  const vp = await loadViewport();

  // Verify horizontalFovFromVertical matches exact pinhole projection trigonometry.
  for (const profile of vp.DEVICE_PROFILES) {
    const aspect = profile.width / profile.height;
    const expectedH = 2 * Math.atan(Math.tan(65 * 0.5 * DEG_TO_RAD) * aspect) * RAD_TO_DEG;
    assert.ok(
      Math.abs(vp.horizontalFovFromVertical(65, aspect) - expectedH) < 1e-6,
      `${profile.id}: horizontalFovFromVertical mismatch`,
    );
  }

  // Monotonically non-increasing with aspect from narrow portrait to ultrawide.
  const sortedAspects = [
    0.4,
    ...vp.DEVICE_PROFILES.map(p => p.width / p.height),
    1.0,
    1.5,
    16 / 9,
    2.5,
    3.6,
  ].sort((a, b) => a - b);

  for (const base of [65, 48, 18]) {
    let prev = Infinity;
    for (const aspect of sortedAspects) {
      const fov = vp.computeAdaptiveFov(base, aspect);
      assert.ok(Number.isFinite(fov), `non-finite FOV for base=${base}, aspect=${aspect}`);
      assert.ok(fov <= prev + 1e-9, `FOV must be non-increasing: base=${base}, aspect=${aspect}, fov=${fov} > prev=${prev}`);
      prev = fov;
    }
  }

  // Per-profile comfort cap, minimum horizontal FOV, and proportional tanScale for ADS & sniper.
  for (const profile of vp.DEVICE_PROFILES) {
    const aspect = profile.width / profile.height;
    const hip = vp.computeAdaptiveFov(65, aspect);
    const ads = vp.computeAdaptiveFov(48, aspect);
    const scope = vp.computeAdaptiveFov(18, aspect);
    const hFov = vp.horizontalFovFromVertical(hip, aspect);

    assert.ok(hip >= vp.MIN_HIP_FOV - 1e-9, `${profile.id}: hip FOV ${hip} < ${vp.MIN_HIP_FOV}`);
    assert.ok(hip <= vp.MAX_HIP_FOV + 1e-9, `${profile.id}: hip FOV ${hip} exceeds comfort cap ${vp.MAX_HIP_FOV}`);
    assert.ok(hFov >= 52, `${profile.id}: horizontal FOV ${hFov.toFixed(2)}° < 52° minimum`);
    assert.ok(scope < ads && ads < hip, `${profile.id}: expected scope (${scope}) < ads (${ads}) < hip (${hip})`);

    const hipTanScale = Math.tan(hip * 0.5 * DEG_TO_RAD) / Math.tan(65 * 0.5 * DEG_TO_RAD);
    const adsTanScale = Math.tan(ads * 0.5 * DEG_TO_RAD) / Math.tan(48 * 0.5 * DEG_TO_RAD);
    const scopeTanScale = Math.tan(scope * 0.5 * DEG_TO_RAD) / Math.tan(18 * 0.5 * DEG_TO_RAD);
    assert.ok(
      Math.abs(adsTanScale - hipTanScale) <= 0.02,
      `${profile.id}: ADS tanScale (${adsTanScale.toFixed(4)}) must track hip tanScale (${hipTanScale.toFixed(4)})`,
    );
    assert.ok(
      Math.abs(scopeTanScale - hipTanScale) <= 0.02,
      `${profile.id}: sniper tanScale (${scopeTanScale.toFixed(4)}) must track hip tanScale (${hipTanScale.toFixed(4)})`,
    );
  }

  // Adversarial non-finite / non-positive aspects fail closed without NaN/Infinity.
  for (const badAspect of [0, -1, NaN, Infinity, -Infinity]) {
    const fov = vp.computeAdaptiveFov(65, badAspect);
    assert.ok(Number.isFinite(fov) && fov >= 65 && fov <= vp.MAX_HIP_FOV, `bad aspect ${badAspect} produced ${fov}`);
  }
});

test('adaptive-viewport: zero-stretch backing buffer & aspect ratio identity across all 9 profiles and all quality presets', async () => {
  const vp = await loadViewport();
  const presets = Object.keys(QUALITY_PRESETS);

  for (const profile of vp.DEVICE_PROFILES) {
    const cssAspect = profile.width / profile.height;
    for (const preset of presets) {
      const metrics = vp.computeViewportMetrics({
        width: profile.width,
        height: profile.height,
        dpr: profile.dpr,
        safeInsets: profile.safeInsets,
        preset,
        touch: profile.touch,
      });

      const expectedScale = drawingScale({
        dpr: profile.dpr,
        width: profile.width,
        height: profile.height,
        preset,
      });
      assert.ok(
        Math.abs(metrics.scale - expectedScale) < 1e-9,
        `${profile.id}/${preset}: scale ${metrics.scale} !== drawingScale ${expectedScale}`,
      );
      assert.ok(Number.isInteger(metrics.backingWidth) && metrics.backingWidth > 0, `${profile.id}/${preset}: invalid backingWidth`);
      assert.ok(Number.isInteger(metrics.backingHeight) && metrics.backingHeight > 0, `${profile.id}/${preset}: invalid backingHeight`);

      const backingAspect = metrics.backingWidth / metrics.backingHeight;
      const roundingTol = (cssAspect + 1) / metrics.backingHeight + 1e-4;
      assert.ok(
        Math.abs(backingAspect - cssAspect) <= roundingTol,
        `${profile.id}/${preset}: backing aspect ${backingAspect.toFixed(4)} deviates from CSS aspect ${cssAspect.toFixed(4)}`,
      );
      assert.ok(
        Math.abs(backingAspect / cssAspect - 1) <= 0.01,
        `${profile.id}/${preset}: relative aspect distortion exceeds 1%`,
      );

      const pixelCount = metrics.backingWidth * metrics.backingHeight;
      const limit = QUALITY_PRESETS[preset].pixelLimit * 1.03;
      assert.ok(
        pixelCount <= limit,
        `${profile.id}/${preset}: backing pixels ${pixelCount} exceed budget ${Math.round(limit)}`,
      );

      const layout = metrics.layout ?? metrics;
      assert.ok(layout.safeRect && layout.safeRect.width > 0 && layout.safeRect.height > 0, `${profile.id}/${preset}: missing safeRect`);
      const expectedHipFov = vp.computeAdaptiveFov(65, cssAspect);
      if (typeof metrics.fov === 'number') {
        assert.equal(metrics.fov, expectedHipFov, `${profile.id}/${preset}: fov mismatch`);
      } else {
        assert.ok(metrics.fov && typeof metrics.fov === 'object', `${profile.id}/${preset}: missing fov`);
        const hipVal = metrics.fov.hip ?? metrics.fov.base ?? metrics.fov.rifle;
        assert.equal(hipVal, expectedHipFov, `${profile.id}/${preset}: fov.hip mismatch`);
      }
    }
  }
});

test('adaptive-viewport: viewmodel framing stays strictly inside frustum bounds across 0.462..3.556 while preserving desktop 16:9 defaults', async () => {
  const vp = await loadViewport();

  for (const [kind, anchor] of Object.entries(WEAPON_ANCHORS)) {
    const defaultCall = vp.computeViewmodelFraming(kind);
    const desktop = vp.computeViewmodelFraming(kind, vp.REFERENCE_ASPECT);
    assert.deepEqual(defaultCall, desktop, `${kind}: omitted aspect must match REFERENCE_ASPECT`);
    assert.equal(desktop.fov, anchor.fov, `${kind}: desktop 16:9 fov must stay exact ${anchor.fov}`);
    assert.equal(Math.abs(desktop.zPullback), 0, `${kind}: desktop 16:9 zPullback must be 0`);
    assert.ok(Number.isFinite(desktop.hipXScale) && desktop.hipXScale > 0, `${kind}: invalid desktop hipXScale`);

    for (const profile of vp.DEVICE_PROFILES) {
      const aspect = profile.width / profile.height;
      const framing = vp.computeViewmodelFraming(kind, aspect);

      assert.ok(Number.isFinite(framing.fov) && framing.fov >= anchor.fov - 1e-6 && framing.fov <= 96,
        `${kind}/${profile.id}: out-of-range viewmodel fov ${framing.fov}`);
      assert.ok(Number.isFinite(framing.hipXScale) && framing.hipXScale > 0,
        `${kind}/${profile.id}: hipXScale must remain positive`);
      assert.ok(Number.isFinite(framing.zPullback) && Math.abs(framing.zPullback) <= 0.75,
        `${kind}/${profile.id}: zPullback out of sane bounds (${framing.zPullback})`);

      // Normalize by desktop hipXScale so both direct (1.06) and unit-normalized (1.0) conventions map to real anchor X.
      const anchorX = (anchor.desktopHipX / desktop.hipXScale) * framing.hipXScale;
      const anchorDepth = anchor.baseDepth + Math.abs(framing.zPullback);
      const halfFrustumWidth = anchorDepth * Math.tan(framing.fov * 0.5 * DEG_TO_RAD) * aspect;
      const maxAllowedX = 0.72 * halfFrustumWidth;

      assert.ok(
        anchorX < maxAllowedX,
        `${kind}/${profile.id} (aspect=${aspect.toFixed(3)}): anchorX=${anchorX.toFixed(4)} >= 0.72*halfFrustumWidth=${maxAllowedX.toFixed(4)} (clipping risk)`,
      );
    }
  }
});

test('adaptive-viewport: planar reflection target caps max(width, height) <= cap across all 9 profiles including portrait', async () => {
  const vp = await loadViewport();
  const reflectionPresets = Object.entries(QUALITY_PRESETS).filter(([, cfg]) => cfg.reflection);

  for (const profile of vp.DEVICE_PROFILES) {
    const aspect = profile.width / profile.height;
    for (const [presetName, cfg] of reflectionPresets) {
      const scale = drawingScale({ dpr: profile.dpr, width: profile.width, height: profile.height, preset: presetName });
      const domWidth = Math.max(1, Math.round(profile.width * scale));
      const domHeight = Math.max(1, Math.round(profile.height * scale));
      const { scale: rScale, cap } = cfg.reflection;

      const target = vp.computeReflectionTargetSize({
        domWidth,
        domHeight,
        aspect,
        scale: rScale,
        cap,
      });

      assert.ok(Number.isInteger(target.width) && target.width >= 1, `${profile.id}/${presetName}: invalid width`);
      assert.ok(Number.isInteger(target.height) && target.height >= 1, `${profile.id}/${presetName}: invalid height`);
      assert.ok(
        Math.max(target.width, target.height) <= cap,
        `${profile.id}/${presetName}: reflection target ${target.width}x${target.height} exceeds cap ${cap}`,
      );

      if (aspect >= 1) {
        const expectedW = Math.max(1, Math.min(cap, Math.round(domWidth * rScale)));
        const expectedH = Math.max(1, Math.round(expectedW / aspect));
        assert.equal(target.width, expectedW, `${profile.id}/${presetName}: landscape reflection width changed`);
        assert.equal(target.height, expectedH, `${profile.id}/${presetName}: landscape reflection height changed`);
      } else {
        const targetAspect = target.width / target.height;
        const tol = 1 / Math.min(target.width, target.height) + 0.02;
        assert.ok(
          Math.abs(targetAspect - aspect) <= tol,
          `${profile.id}/${presetName}: portrait reflection aspect ${targetAspect.toFixed(4)} !== ${aspect.toFixed(4)}`,
        );
      }
    }
  }

  // Explicit portrait height-blowup counterexample (old formula yielded 480x1039 > 480).
  const portraitTarget = vp.computeReflectionTargetSize({
    domWidth: 1170,
    domHeight: 2532,
    aspect: 390 / 844,
    scale: 0.45,
    cap: 480,
  });
  assert.ok(portraitTarget.height <= 480 && portraitTarget.width <= 480,
    `portrait reflection blew past cap: ${portraitTarget.width}x${portraitTarget.height}`);
});

test('adaptive-viewport: safe-area rect & classifyViewportLayout stay valid across all 9 profiles and fail closed on adversarial inputs', async () => {
  const vp = await loadViewport();

  for (const profile of vp.DEVICE_PROFILES) {
    const layout = vp.classifyViewportLayout({
      width: profile.width,
      height: profile.height,
      touch: profile.touch,
      safeInsets: profile.safeInsets,
    });

    assert.ok(Math.abs(layout.aspect - profile.width / profile.height) < 1e-6, `${profile.id}: aspect mismatch`);
    assert.equal(layout.portrait, profile.height > profile.width, `${profile.id}: portrait flag`);
    assert.equal(typeof layout.ultrawide, 'boolean', `${profile.id}: ultrawide must be boolean`);
    assert.equal(typeof layout.compactHud, 'boolean', `${profile.id}: compactHud must be boolean`);
    assert.ok(typeof layout.layoutClass === 'string' && layout.layoutClass.length > 0, `${profile.id}: layoutClass`);
    assert.ok(Number.isFinite(layout.hudScale) && layout.hudScale > 0.5 && layout.hudScale <= 1.5, `${profile.id}: hudScale`);
    assert.ok(Number.isFinite(layout.touchScale) && layout.touchScale > 0.5 && layout.touchScale <= 1.5, `${profile.id}: touchScale`);

    const sr = layout.safeRect;
    assert.equal(sr.left, profile.safeInsets.left, `${profile.id}: safeRect.left`);
    assert.equal(sr.top, profile.safeInsets.top, `${profile.id}: safeRect.top`);
    assert.equal(sr.right, profile.width - profile.safeInsets.right, `${profile.id}: safeRect.right`);
    assert.equal(sr.bottom, profile.height - profile.safeInsets.bottom, `${profile.id}: safeRect.bottom`);
    assert.equal(sr.width, sr.right - sr.left, `${profile.id}: safeRect.width`);
    assert.equal(sr.height, sr.bottom - sr.top, `${profile.id}: safeRect.height`);
    assert.ok(sr.width > 0 && sr.height > 0, `${profile.id}: safeRect must be strictly positive`);
    assert.ok(sr.left >= 0 && sr.top >= 0 && sr.right <= profile.width && sr.bottom <= profile.height);
  }

  // Spot-check profile classifications.
  const desktop = vp.classifyViewportLayout({ width: 1280, height: 720, touch: false, safeInsets: { top: 0, right: 0, bottom: 0, left: 0 } });
  assert.equal(desktop.portrait, false);
  assert.equal(desktop.ultrawide, false);
  assert.equal(desktop.compactHud, false);
  assert.equal(desktop.hudScale, 1);

  const ultrawide = vp.classifyViewportLayout({ width: 1280, height: 360, touch: true, safeInsets: { top: 0, right: 32, bottom: 16, left: 32 } });
  assert.equal(ultrawide.ultrawide, true);
  assert.equal(ultrawide.portrait, false);

  const portrait = vp.classifyViewportLayout({ width: 390, height: 844, touch: true, safeInsets: { top: 47, right: 0, bottom: 34, left: 0 } });
  assert.equal(portrait.portrait, true);
  assert.equal(portrait.compactHud, true);

  // Adversarial inputs: zero/negative/NaN dimensions and negative/NaN/huge safe insets must fail closed.
  const adversarialCases = [
    { label: 'zero dims', input: { width: 0, height: 0, touch: true, safeInsets: { top: 0, right: 0, bottom: 0, left: 0 } } },
    { label: 'negative dims', input: { width: -320, height: -200, touch: true, safeInsets: { top: 10, right: 10, bottom: 10, left: 10 } } },
    { label: 'NaN dims', input: { width: NaN, height: Infinity, touch: false, safeInsets: null } },
    { label: 'negative insets', input: { width: 390, height: 844, touch: true, safeInsets: { top: -40, right: -20, bottom: -30, left: -15 } } },
    { label: 'NaN/Infinity insets', input: { width: 844, height: 390, touch: true, safeInsets: { top: NaN, right: Infinity, bottom: -Infinity, left: 'bad' } } },
    { label: 'huge insets exceeding viewport', input: { width: 390, height: 844, touch: true, safeInsets: { top: 600, right: 300, bottom: 600, left: 300 } } },
  ];

  for (const { label, input } of adversarialCases) {
    const out = vp.classifyViewportLayout(input);
    const sr = out.safeRect;
    assert.ok(Number.isFinite(out.aspect) && out.aspect > 0, `${label}: aspect must be finite positive`);
    assert.ok(Number.isFinite(sr.left) && sr.left >= 0, `${label}: safeRect.left`);
    assert.ok(Number.isFinite(sr.top) && sr.top >= 0, `${label}: safeRect.top`);
    assert.ok(Number.isFinite(sr.width) && sr.width > 0, `${label}: safeRect.width must stay strictly positive`);
    assert.ok(Number.isFinite(sr.height) && sr.height > 0, `${label}: safeRect.height must stay strictly positive`);
    assert.ok(Number.isFinite(sr.right) && sr.right > sr.left, `${label}: safeRect.right > left`);
    assert.ok(Number.isFinite(sr.bottom) && sr.bottom > sr.top, `${label}: safeRect.bottom > top`);
    if (Number.isFinite(input.width) && input.width > 0) {
      assert.ok(sr.right <= input.width, `${label}: safeRect.right must not exceed viewport width`);
    }
    if (Number.isFinite(input.height) && input.height > 0) {
      assert.ok(sr.bottom <= input.height, `${label}: safeRect.bottom must not exceed viewport height`);
    }
  }
});

test('gate-adaptive-viewport: checkViewportContract catches missing contracts and passes on valid repo fixtures', t => {
  const validDir = makeTempRepo(t, buildValidSyntheticRepoFiles());
  const validResult = checkViewportContract(validDir);
  assert.equal(validResult.passed, true, validResult.errors.join('\n'));

  // Missing viewport-fit=cover
  const badHtml = buildValidSyntheticRepoFiles();
  badHtml['index.html'] = '<meta name="viewport" content="width=device-width, initial-scale=1.0">';
  const htmlRes = checkViewportContract(makeTempRepo(t, badHtml));
  assert.equal(htmlRes.passed, false);
  assert.ok(htmlRes.errors.some(e => e.includes('viewport-fit=cover')));

  // Legacy SVG squash bug re-introduced
  const badCss = buildValidSyntheticRepoFiles();
  badCss['src/style.css'] += '\n@media (max-height: 600px) { .eq-mcard-art svg { transform: scaleY(.69); } }\n';
  const cssRes = checkViewportContract(makeTempRepo(t, badCss));
  assert.equal(cssRes.passed, false);
  assert.ok(cssRes.errors.some(e => e.includes('squash') || e.includes('scale')));

  // Missing session?.single resize fix
  const badMain = buildValidSyntheticRepoFiles();
  badMain['src/main.js'] = badMain['src/main.js'].replace('await mountMatch(); resize();', 'await mountMatch();');
  const mainRes = checkViewportContract(makeTempRepo(t, badMain));
  assert.equal(mainRes.passed, false);
  assert.ok(mainRes.errors.some(e => e.includes('session?.single')));

  // Missing viewmodel framing integration
  const badVm = buildValidSyntheticRepoFiles();
  badVm['src/viewmodel.js'] = 'export function createViewmodel() {}';
  const vmRes = checkViewportContract(makeTempRepo(t, badVm));
  assert.equal(vmRes.passed, false);
  assert.ok(vmRes.errors.some(e => e.includes('src/viewmodel.js')));
});

test('gate-adaptive-viewport: real repository passes checkViewportContract', () => {
  const result = checkViewportContract(REPO_ROOT);
  assert.equal(result.passed, true, result.errors.join('\n'));
});

test('gate-mobile-layout: evaluateLayoutSnapshot passes clean multi-device snapshots and catches overflow, clipping, overlap, stretch, and tiny touch buttons', () => {
  // Pure transform parser sanity checks
  assert.equal(parseTransformScales('none').uniform, true);
  assert.equal(parseTransformScales('matrix(0.7071, 0.7071, -0.7071, 0.7071, 0, 0)').uniform, true);
  assert.equal(parseTransformScales('matrix(0.85, 0, 0, 0.85, 10, 5)').uniform, true);
  assert.equal(parseTransformScales('matrix(1, 0, 0, 0.834, 0, 0)').uniform, false);
  assert.equal(parseTransformScales('matrix(1, 0, 0, 0.69, 0, 0)').uniform, false);
  assert.equal(parseTransformScales('scaleY(.69)').uniform, false);

  const notchedPhone = EXPECTED_PROFILES.find(p => p.id === 'phone-20x9-cutout');
  const portraitPhone = EXPECTED_PROFILES.find(p => p.id === 'phone-portrait');
  const desktop = EXPECTED_PROFILES.find(p => p.id === 'desktop-16x9');

  // 1. Clean passing notched-landscape HUD + touch snapshot
  const cleanNotched = evaluateLayoutSnapshot(notchedPhone, 'hud', {
    innerWidth: 844,
    innerHeight: 390,
    scrollWidth: 844,
    canvas: {
      visible: true,
      rect: { left: 0, top: 0, width: 844, height: 390 },
      transform: 'none',
      backingWidth: 1688,
      backingHeight: 780,
    },
    widgets: [
      { id: 'radar', kind: 'hud', rect: { left: 52, top: 8, width: 76, height: 76 } },
      { id: 'clock', kind: 'hud', rect: { left: 362, top: 8, width: 120, height: 42 } },
      { id: 'feed', kind: 'hud', rect: { left: 610, top: 8, width: 180, height: 56 } },
      { id: 'status', kind: 'hud', rect: { left: 260, top: 312, width: 140, height: 48 } },
      { id: 'loadout', kind: 'hud', rect: { left: 420, top: 312, width: 140, height: 48 } },
      { id: 'stick', kind: 'touch', rect: { left: 56, top: 240, width: 112, height: 112 } },
      { id: 'fire', kind: 'touch', combatButton: true, rect: { left: 720, top: 250, width: 64, height: 64 } },
      { id: 'aim', kind: 'touch', combatButton: true, rect: { left: 648, top: 266, width: 52, height: 52 } },
      { id: 'jump', kind: 'touch', combatButton: true, rect: { left: 732, top: 184, width: 48, height: 48 } },
      { id: 'crouch', kind: 'touch', combatButton: true, rect: { left: 668, top: 196, width: 48, height: 48 } },
      { id: 'reload', kind: 'touch', combatButton: true, rect: { left: 604, top: 210, width: 44, height: 44 } },
      { id: 'pause', kind: 'touch', rect: { left: 52, top: 96, width: 38, height: 38 } },
    ],
  }, { requireWidgets: true });
  assert.equal(cleanNotched.passed, true, cleanNotched.errors.join('\n'));

  // 2. Clean passing lobby snapshot with uniform map cards
  const cleanLobby = evaluateLayoutSnapshot(desktop, 'lobby', {
    innerWidth: 1280,
    innerHeight: 720,
    scrollWidth: 1280,
    canvas: { visible: true, rect: { left: 0, top: 0, width: 1280, height: 720 }, transform: 'none' },
    mapCardSvgs: [
      { id: 'harbor', transform: 'none' },
      { id: 'cyber', transform: 'matrix(1, 0, 0, 1, 0, 0)' },
    ],
    widgets: [],
  });
  assert.equal(cleanLobby.passed, true, cleanLobby.errors.join('\n'));

  // 3. Nested parent/child widgets do not trigger false overlap
  const nestedOk = evaluateLayoutSnapshot(portraitPhone, 'hud', {
    innerWidth: 390,
    innerHeight: 844,
    scrollWidth: 390,
    widgets: [
      { id: 'weapons', kind: 'touch', rect: { left: 100, top: 740, width: 190, height: 56 } },
      { id: 'weapon-1', kind: 'touch', parentId: 'weapons', rect: { left: 104, top: 744, width: 56, height: 48 } },
    ],
  });
  assert.equal(nestedOk.passed, true, nestedOk.errors.join('\n'));

  // 4. Counterexample: horizontal overflow
  const overflow = evaluateLayoutSnapshot(portraitPhone, 'lobby', {
    innerWidth: 390,
    innerHeight: 844,
    scrollWidth: 428,
  });
  assert.equal(overflow.passed, false);
  assert.ok(overflow.violations.some(v => v.code === 'HORIZONTAL_OVERFLOW'));

  // 5. Counterexample: safe-area cutout clipping (left < 47 on notched phone & bottom > 810 on portrait)
  const clipped = evaluateLayoutSnapshot(notchedPhone, 'hud', {
    innerWidth: 844,
    innerHeight: 390,
    scrollWidth: 844,
    widgets: [
      { id: 'radar', kind: 'hud', rect: { left: 12, top: 10, width: 80, height: 80 } },
    ],
  });
  assert.equal(clipped.passed, false);
  assert.ok(clipped.violations.some(v => v.code === 'SAFE_AREA_CLIP'));

  // 6. Counterexample: pairwise overlap (status colliding with stick)
  const overlapped = evaluateLayoutSnapshot(notchedPhone, 'hud', {
    innerWidth: 844,
    innerHeight: 390,
    scrollWidth: 844,
    widgets: [
      { id: 'status', kind: 'hud', rect: { left: 56, top: 280, width: 120, height: 60 } },
      { id: 'stick', kind: 'touch', rect: { left: 60, top: 240, width: 112, height: 112 } },
    ],
  });
  assert.equal(overlapped.passed, false);
  assert.ok(overlapped.violations.some(v => v.code === 'WIDGET_OVERLAP'));

  // 7. Counterexample: non-uniform SVG squash bug on map card + canvas aspect distortion
  const stretched = evaluateLayoutSnapshot(notchedPhone, 'lobby', {
    innerWidth: 844,
    innerHeight: 390,
    scrollWidth: 844,
    canvas: {
      visible: true,
      rect: { left: 0, top: 0, width: 844, height: 320 },
      transform: 'matrix(1.15, 0, 0, 1, 0, 0)',
    },
    mapCardSvgs: [
      { id: 'cyber', transform: 'matrix(1, 0, 0, 0.69, 0, 0)' },
    ],
  });
  assert.equal(stretched.passed, false);
  assert.ok(stretched.violations.some(v => v.code === 'SVG_STRETCH'));
  assert.ok(stretched.violations.some(v => v.code === 'CANVAS_STRETCH'));
  assert.ok(stretched.violations.some(v => v.code === 'CANVAS_ASPECT_MISMATCH'));

  // 8. Counterexample: undersized touch combat button (< 40px)
  const smallTouch = evaluateLayoutSnapshot(notchedPhone, 'hud', {
    innerWidth: 844,
    innerHeight: 390,
    scrollWidth: 844,
    widgets: [
      { id: 'fire', kind: 'touch', combatButton: true, rect: { left: 700, top: 260, width: 34, height: 34 } },
    ],
  });
  assert.equal(smallTouch.passed, false);
  assert.ok(smallTouch.violations.some(v => v.code === 'TOUCH_TARGET_TOO_SMALL'));
});
