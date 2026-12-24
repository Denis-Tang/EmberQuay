// Pure multi-device adaptive viewport, FOV, viewmodel framing, planar reflection sizing,
// and safe-area layout classification helpers. Kept DOM- and WebGL-free for deterministic Node tests.
import { QUALITY_PRESETS, drawingScale } from './render-budget.js';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export const REFERENCE_ASPECT = 16 / 9;
export const MIN_HIP_FOV = 65;
export const MAX_HIP_FOV = 94;

const MAX_FOV_TAN_SCALE =
  Math.tan(MAX_HIP_FOV * 0.5 * DEG_TO_RAD) / Math.tan(MIN_HIP_FOV * 0.5 * DEG_TO_RAD);

const freezeProfile = (profile) => Object.freeze({
  ...profile,
  safeInsets: Object.freeze({ ...profile.safeInsets }),
});

export const DEVICE_PROFILES = Object.freeze([
  freezeProfile({ id: 'desktop-16x9', width: 1280, height: 720, dpr: 1, touch: false, safeInsets: { top: 0, right: 0, bottom: 0, left: 0 } }),
  freezeProfile({ id: 'phone-21x9-notch', width: 915, height: 412, dpr: 2.625, touch: true, safeInsets: { top: 0, right: 16, bottom: 20, left: 44 } }),
  freezeProfile({ id: 'phone-20x9-cutout', width: 844, height: 390, dpr: 3, touch: true, safeInsets: { top: 0, right: 47, bottom: 21, left: 47 } }),
  freezeProfile({ id: 'phone-16x9-compact', width: 640, height: 360, dpr: 2, touch: true, safeInsets: { top: 0, right: 0, bottom: 0, left: 0 } }),
  freezeProfile({ id: 'tablet-4x3', width: 1024, height: 768, dpr: 2, touch: true, safeInsets: { top: 24, right: 0, bottom: 16, left: 0 } }),
  freezeProfile({ id: 'foldable-inner', width: 717, height: 841, dpr: 2.5, touch: true, safeInsets: { top: 28, right: 0, bottom: 20, left: 0 } }),
  freezeProfile({ id: 'phone-portrait', width: 390, height: 844, dpr: 3, touch: true, safeInsets: { top: 47, right: 0, bottom: 34, left: 0 } }),
  freezeProfile({ id: 'split-screen-narrow', width: 420, height: 412, dpr: 2.5, touch: true, safeInsets: { top: 0, right: 0, bottom: 16, left: 0 } }),
  freezeProfile({ id: 'ultrawide-32x9', width: 1280, height: 360, dpr: 2, touch: true, safeInsets: { top: 0, right: 32, bottom: 16, left: 32 } }),
]);

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function sanitizePositive(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Exact pinhole projection horizontal FOV (degrees) from vertical FOV (degrees) and aspect ratio.
 */
export function horizontalFovFromVertical(vFovDeg, aspect = REFERENCE_ASPECT) {
  const safeFov = Number.isFinite(vFovDeg) ? clamp(vFovDeg, 1e-4, 179.9) : MIN_HIP_FOV;
  const safeAspect = sanitizePositive(aspect, REFERENCE_ASPECT);
  return 2 * Math.atan(Math.tan(safeFov * 0.5 * DEG_TO_RAD) * safeAspect) * RAD_TO_DEG;
}

/**
 * Hybrid Hor+ / Vert+ world vertical FOV (degrees).
 * - At aspect >= 16:9 (within 1e-6) or invalid/omitted aspect: returns bit-exact `baseFovDeg`.
 * - Below 16:9: smoothly expands vFOV using geometric-mean area scaling (`sqrt(16/9 / aspect)`),
 *   capped at `MAX_HIP_FOV` (94 deg) for hip and scaled identically in tangent space for ADS/scope.
 */
export function computeAdaptiveFov(baseFovDeg, aspect = REFERENCE_ASPECT) {
  const safeBase = Number.isFinite(baseFovDeg) && baseFovDeg > 0 && baseFovDeg < 180
    ? baseFovDeg
    : MIN_HIP_FOV;
  if (aspect === undefined || aspect === null || !Number.isFinite(aspect) || aspect <= 0) {
    return safeBase;
  }
  if (aspect >= REFERENCE_ASPECT - 1e-6) {
    return safeBase;
  }
  const tanScale = Math.min(MAX_FOV_TAN_SCALE, Math.sqrt(REFERENCE_ASPECT / aspect));
  const halfTan = Math.tan(safeBase * 0.5 * DEG_TO_RAD) * tanScale;
  return 2 * Math.atan(halfTan) * RAD_TO_DEG;
}

/**
 * Adaptive first-person viewmodel camera FOV, horizontal hip anchor scale, and depth pullback.
 * Preserves exact existing framing for aspect >= 3/4 (including desktop 16:9, 16:10, 4:3, 21:9, 3:4)
 * while smoothly pulling narrow/portrait rigs inward and adding gentle FOV/Z headroom so weapons
 * never clip the viewport edge on portrait phones.
 */
export function computeViewmodelFraming(kind, aspect = REFERENCE_ASPECT) {
  const a = sanitizePositive(aspect, REFERENCE_ASPECT);
  // Threshold below 3:4 where narrow portrait layouts need extra inward pull and FOV headroom.
  const portraitThreshold = 0.75;
  const narrowT = a < portraitThreshold ? clamp((portraitThreshold - a) / portraitThreshold, 0, 1) : 0;

  if (kind === 'knife') {
    const hipXScale = a >= portraitThreshold
      ? clamp(a / 1.55, 0.48, 1.0)
      : Math.max(0.18, a / 1.55);
    const zPullback = hipXScale >= 1.0 ? 0 : 0.34 * (1 - hipXScale);
    const fov = narrowT > 0 ? 64 + 8 * narrowT : 64;
    return { fov, hipXScale, zPullback };
  }

  if (kind === 'pistol') {
    const hipXScale = a >= portraitThreshold
      ? Math.min(1, a / 1.2)
      : Math.max(0.18, a / 1.2);
    const zPullback = narrowT > 0 ? 0.08 * narrowT : 0;
    const fov = narrowT > 0 ? 52 + 12 * narrowT : 52;
    return { fov, hipXScale, zPullback };
  }

  // 'rifle' and 'sniper' (default fallback for unknown kind)
  const hipXScale = a >= portraitThreshold
    ? clamp(a / 1.45, 0.58, 1.06)
    : Math.max(0.18, 0.58 * (a / portraitThreshold));
  const zPullback = narrowT > 0 ? 0.22 * narrowT : 0;
  const fov = narrowT > 0 ? 51 + 14 * narrowT : 51;
  return { fov, hipXScale, zPullback };
}

/**
 * Size the planar street-reflection render target while enforcing `max(width, height) <= cap`
 * across both landscape (`aspect >= 1`, exact legacy formula) and portrait (`aspect < 1`).
 */
export function computeReflectionTargetSize({ domWidth, domHeight, aspect, scale = 1, cap = 512 } = {}) {
  const safeCap = Number.isFinite(cap) && cap >= 1 ? Math.floor(cap) : 1;
  const safeScale = sanitizePositive(scale, 1);
  const derivedAspect = Number.isFinite(domWidth) && domWidth > 0 && Number.isFinite(domHeight) && domHeight > 0
    ? domWidth / domHeight
    : REFERENCE_ASPECT;
  const safeAspect = sanitizePositive(aspect, derivedAspect);
  const safeDomW = Number.isFinite(domWidth) && domWidth > 0
    ? domWidth
    : (Number.isFinite(domHeight) && domHeight > 0 ? domHeight * safeAspect : safeCap);
  const safeDomH = Number.isFinite(domHeight) && domHeight > 0
    ? domHeight
    : safeDomW / safeAspect;

  if (safeAspect >= 1) {
    const width = Math.max(1, Math.min(safeCap, Math.round(safeDomW * safeScale)));
    const height = Math.max(1, Math.min(safeCap, Math.round(width / safeAspect)));
    return { width, height };
  }

  const height = Math.max(1, Math.min(safeCap, Math.round(safeDomH * safeScale)));
  const width = Math.max(1, Math.min(safeCap, Math.round(height * safeAspect)));
  return { width, height };
}

function sanitizeSafeInsets(width, height, safeInsets) {
  const raw = safeInsets && typeof safeInsets === 'object' ? safeInsets : {};
  const clean = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  let left = clean(raw.left);
  let right = clean(raw.right);
  let top = clean(raw.top);
  let bottom = clean(raw.bottom);

  // Preserve exact valid insets; scale down only when adversarial insets would collapse the safe rect.
  const minSpanX = Math.min(width, Math.max(1, width * 0.25));
  const maxTotalX = Math.max(0, width - minSpanX);
  if (left + right > maxTotalX) {
    const factor = left + right > 0 ? maxTotalX / (left + right) : 0;
    left *= factor;
    right *= factor;
  }

  const minSpanY = Math.min(height, Math.max(1, height * 0.25));
  const maxTotalY = Math.max(0, height - minSpanY);
  if (top + bottom > maxTotalY) {
    const factor = top + bottom > 0 ? maxTotalY / (top + bottom) : 0;
    top *= factor;
    bottom *= factor;
  }

  const safeRight = width - right;
  const safeBottom = height - bottom;
  return {
    left,
    top,
    right: safeRight,
    bottom: safeBottom,
    width: safeRight - left,
    height: safeBottom - top,
  };
}

/**
 * Classify viewport orientation, safe-area rectangle, HUD compactness, and responsive scale tokens.
 */
export function classifyViewportLayout({ width, height, touch = false, safeInsets } = {}) {
  const safeW = sanitizePositive(width, 1280);
  const safeH = sanitizePositive(height, 720);
  const isTouch = Boolean(touch);
  const aspect = safeW / safeH;
  const safeRect = sanitizeSafeInsets(safeW, safeH, safeInsets);

  const portrait = safeH > safeW;
  const ultrawide = !portrait && aspect >= 2.35;
  const compactHud = portrait || safeRect.height < 500 || safeRect.width < 740;

  let layoutClass;
  if (portrait) {
    layoutClass = safeRect.width < 560 ? 'phone-portrait' : 'tablet-portrait';
  } else if (ultrawide) {
    layoutClass = 'ultrawide';
  } else if (compactHud) {
    layoutClass = safeRect.width < 560 ? 'compact-square' : 'phone-landscape';
  } else if (isTouch) {
    layoutClass = 'tablet-landscape';
  } else {
    layoutClass = 'desktop';
  }

  const minSafe = Math.min(safeRect.width, safeRect.height);
  const hudScale = !compactHud && !isTouch ? 1 : clamp(minSafe / 460, 0.72, 1.08);
  const touchScale = clamp(minSafe / 440, 0.78, 1.15);

  return {
    aspect,
    safeRect,
    layoutClass,
    compactHud,
    portrait,
    ultrawide,
    hudScale,
    touchScale,
  };
}

/**
 * Compute unified viewport metrics combining render-budget backing buffer scale/dimensions,
 * layout classification, safe-area rect, and adaptive world FOV values.
 */
export function computeViewportMetrics({
  width,
  height,
  dpr = 1,
  safeInsets,
  preset = 'high',
  touch = false,
} = {}) {
  const safeW = sanitizePositive(width, 1280);
  const safeH = sanitizePositive(height, 720);
  const safeDpr = sanitizePositive(dpr, 1);
  const resolvedPreset = QUALITY_PRESETS[preset] ? preset : 'high';

  const scale = drawingScale({ dpr: safeDpr, width: safeW, height: safeH, preset: resolvedPreset });
  const backingWidth = Math.max(1, Math.round(safeW * scale));
  const backingHeight = Math.max(1, Math.round(safeH * scale));

  const layout = classifyViewportLayout({
    width: safeW,
    height: safeH,
    touch: Boolean(touch),
    safeInsets,
  });

  const hip = computeAdaptiveFov(MIN_HIP_FOV, layout.aspect);
  const ads = computeAdaptiveFov(48, layout.aspect);
  const sniper = computeAdaptiveFov(18, layout.aspect);
  const horizontal = horizontalFovFromVertical(hip, layout.aspect);

  return {
    width: safeW,
    height: safeH,
    dpr: safeDpr,
    preset: resolvedPreset,
    aspect: layout.aspect,
    scale,
    backingWidth,
    backingHeight,
    safeRect: layout.safeRect,
    layout,
    fov: {
      hip,
      ads,
      sniper,
      horizontal,
    },
  };
}
