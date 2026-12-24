// Pure DOM/WebGL-free Interactive HUD Layout Studio model, presets, safe-area clamping,
// sanitization, EQHUD1: share-code codec, and resilient storage helpers (#7).

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const cleanZero = (value) => (value === 0 ? 0 : value);

const HUD_STORAGE_KEY = 'ember-quay.hud-layout';
const HUD_CODE_PREFIX = 'EQHUD1:';
const MAX_CODE_LENGTH = 2048;

const MIN_OFFSET = -0.75;
const MAX_OFFSET = 0.75;
const MIN_SCALE = 0.8;
const MAX_SCALE = 1.4;
const MIN_OPACITY = 0.35;
const MAX_OPACITY = 1.0;

export const HUD_CONTROL_IDS = Object.freeze([
  'stick',
  'fire',
  'aim',
  'jump',
  'crouch',
  'reload',
  'heavy',
  'weapons',
  'pause',
]);

function makePresetControls(overrides = {}) {
  const controls = {};
  for (const id of HUD_CONTROL_IDS) {
    const o = Object.hasOwn(overrides, id) ? overrides[id] : null;
    controls[id] = Object.freeze({
      dx: o?.dx ?? 0,
      dy: o?.dy ?? 0,
      scale: o?.scale ?? 1.0,
      opacity: o?.opacity ?? 1.0,
    });
  }
  return Object.freeze(controls);
}

export const HUD_LAYOUT_PRESETS = Object.freeze({
  '2-finger': Object.freeze({
    version: 1,
    preset: '2-finger',
    controls: makePresetControls(),
  }),
  '3-finger-claw': Object.freeze({
    version: 1,
    preset: '3-finger-claw',
    controls: makePresetControls({
      fire: { dx: -0.04, dy: -0.18, scale: 1.12, opacity: 0.92 },
      aim: { dx: 0.02, dy: -0.06, scale: 1.05, opacity: 0.90 },
      jump: { dx: 0, dy: -0.05, scale: 1.0, opacity: 0.88 },
      crouch: { dx: -0.02, dy: 0.02, scale: 1.0, opacity: 0.88 },
      reload: { dx: 0, dy: -0.02, scale: 0.96, opacity: 0.86 },
    }),
  }),
  '4-finger-pro': Object.freeze({
    version: 1,
    preset: '4-finger-pro',
    controls: makePresetControls({
      fire: { dx: -0.36, dy: -0.28, scale: 1.15, opacity: 0.92 },
      aim: { dx: -0.02, dy: -0.24, scale: 1.10, opacity: 0.92 },
      jump: { dx: -0.03, dy: -0.08, scale: 1.05, opacity: 0.90 },
      crouch: { dx: -0.04, dy: 0.03, scale: 1.05, opacity: 0.90 },
      reload: { dx: -0.02, dy: -0.04, scale: 0.95, opacity: 0.85 },
      heavy: { dx: -0.02, dy: -0.04, scale: 0.98, opacity: 0.88 },
    }),
  }),
});

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Clamp a control box strictly inside [safeLeft, w - safeRight] x [safeTop, h - safeBottom].
 */
export function clampControlBox(box, viewport, safeInsets) {
  const vw = Math.max(1, finiteOr(viewport?.width, 915));
  const vh = Math.max(1, finiteOr(viewport?.height, 412));
  const safeTop = Math.max(0, finiteOr(safeInsets?.top, 0));
  const safeRight = Math.max(0, finiteOr(safeInsets?.right, 0));
  const safeBottom = Math.max(0, finiteOr(safeInsets?.bottom, 0));
  const safeLeft = Math.max(0, finiteOr(safeInsets?.left, 0));

  const availW = Math.max(1, vw - safeLeft - safeRight);
  const availH = Math.max(1, vh - safeTop - safeBottom);

  const width = clamp(Math.max(1, finiteOr(box?.width, 48)), 1, availW);
  const height = clamp(Math.max(1, finiteOr(box?.height, 48)), 1, availH);

  const minLeft = safeLeft;
  const maxLeft = Math.max(minLeft, vw - safeRight - width);
  const minTop = safeTop;
  const maxTop = Math.max(minTop, vh - safeBottom - height);

  const left = clamp(finiteOr(box?.left, minLeft), minLeft, maxLeft);
  const top = clamp(finiteOr(box?.top, minTop), minTop, maxTop);

  return { left, top, width, height };
}

/**
 * Sanitize an arbitrary HUD layout payload: validates preset, clamps per-control dx/dy,
 * scale in [0.8, 1.4], opacity in [0.35, 1.0], strips unknown keys, and never mutates prototypes.
 */
export function sanitizeHudLayout(raw) {
  const preset = raw && typeof raw === 'object' && typeof raw.preset === 'string' && Object.hasOwn(HUD_LAYOUT_PRESETS, raw.preset)
    ? raw.preset
    : '2-finger';
  const baseControls = HUD_LAYOUT_PRESETS[preset].controls;
  const rawControls = raw && typeof raw === 'object' && raw.controls && typeof raw.controls === 'object'
    ? raw.controls
    : null;

  const controls = {};
  for (const id of HUD_CONTROL_IDS) {
    const base = baseControls[id];
    const src = rawControls && Object.hasOwn(rawControls, id) && rawControls[id] && typeof rawControls[id] === 'object'
      ? rawControls[id]
      : null;
    controls[id] = {
      dx: cleanZero(clamp(finiteOr(src?.dx, base.dx), MIN_OFFSET, MAX_OFFSET)),
      dy: cleanZero(clamp(finiteOr(src?.dy, base.dy), MIN_OFFSET, MAX_OFFSET)),
      scale: clamp(finiteOr(src?.scale, base.scale), MIN_SCALE, MAX_SCALE),
      opacity: clamp(finiteOr(src?.opacity, base.opacity), MIN_OPACITY, MAX_OPACITY),
    };
  }

  return { version: 1, preset, controls };
}

// Pure-JS ASCII Base64URL codec (works identically in browsers and Node without globals).
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_ALPHABET.length; i += 1) {
  B64_LOOKUP[B64_ALPHABET.charCodeAt(i)] = i;
}
B64_LOOKUP['+'.charCodeAt(0)] = 62;
B64_LOOKUP['/'.charCodeAt(0)] = 63;

function encodeBase64UrlAscii(str) {
  let out = '';
  const len = str.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = str.charCodeAt(i) & 0xff;
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? (str.charCodeAt(i + 1) & 0xff) : 0;
    const b2 = has2 ? (str.charCodeAt(i + 2) & 0xff) : 0;

    out += B64_ALPHABET[b0 >> 2];
    out += B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    if (has1) out += B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)];
    if (has2) out += B64_ALPHABET[b2 & 63];
  }
  return out;
}

function decodeBase64UrlAscii(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  let s = raw;
  while (s.endsWith('=')) s = s.slice(0, -1);
  if (s.length < 2 || s.length % 4 === 1) return null;

  let out = '';
  for (let i = 0; i < s.length; i += 4) {
    const c0 = s.charCodeAt(i);
    const c1 = s.charCodeAt(i + 1);
    const c2 = i + 2 < s.length ? s.charCodeAt(i + 2) : -1;
    const c3 = i + 3 < s.length ? s.charCodeAt(i + 3) : -1;
    if (c0 >= 128 || c1 >= 128 || (c2 >= 128) || (c3 >= 128)) return null;
    const v0 = B64_LOOKUP[c0];
    const v1 = B64_LOOKUP[c1];
    const v2 = c2 >= 0 ? B64_LOOKUP[c2] : -1;
    const v3 = c3 >= 0 ? B64_LOOKUP[c3] : -1;
    if (v0 < 0 || v1 < 0 || (c2 >= 0 && v2 < 0) || (c3 >= 0 && v3 < 0)) return null;

    out += String.fromCharCode((v0 << 2) | (v1 >> 4));
    if (c2 >= 0) out += String.fromCharCode(((v1 & 15) << 4) | (v2 >> 2));
    if (c3 >= 0) out += String.fromCharCode(((v2 & 3) << 6) | v3);
  }
  return out;
}

/**
 * Encode a HUD layout into a compact, shareable 'EQHUD1:' code string.
 */
export function encodeHudLayoutCode(layout) {
  const clean = sanitizeHudLayout(layout);
  const packedControls = {};
  for (const id of HUD_CONTROL_IDS) {
    const c = clean.controls[id];
    packedControls[id] = [
      Math.round(c.dx * 1000),
      Math.round(c.dy * 1000),
      Math.round(c.scale * 100),
      Math.round(c.opacity * 100),
    ];
  }
  const json = JSON.stringify({ v: 1, p: clean.preset, c: packedControls });
  return `${HUD_CODE_PREFIX}${encodeBase64UrlAscii(json)}`;
}

/**
 * Decode and strictly validate a shareable 'EQHUD1:' layout code.
 * Returns null on any corrupt, malformed, oversized, or untrusted payload.
 */
export function decodeHudLayoutCode(code) {
  if (typeof code !== 'string') return null;
  if (code.length <= HUD_CODE_PREFIX.length || code.length > MAX_CODE_LENGTH) return null;
  if (!code.startsWith(HUD_CODE_PREFIX)) return null;

  const encoded = code.slice(HUD_CODE_PREFIX.length);
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(encoded)) return null;

  const json = decodeBase64UrlAscii(encoded);
  if (!json) return null;

  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (parsed.v !== 1) return null;
  if (typeof parsed.p !== 'string' || !Object.hasOwn(HUD_LAYOUT_PRESETS, parsed.p)) return null;
  if (!parsed.c || typeof parsed.c !== 'object' || Array.isArray(parsed.c)) return null;

  const controls = {};
  for (const id of HUD_CONTROL_IDS) {
    if (!Object.hasOwn(parsed.c, id)) continue;
    const tuple = parsed.c[id];
    if (!Array.isArray(tuple) || tuple.length !== 4) return null;
    if (!tuple.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    controls[id] = {
      dx: tuple[0] / 1000,
      dy: tuple[1] / 1000,
      scale: tuple[2] / 100,
      opacity: tuple[3] / 100,
    };
  }

  return sanitizeHudLayout({ preset: parsed.p, controls });
}

function resolveStorage(storage) {
  if (storage && typeof storage === 'object') return storage;
  try {
    return typeof globalThis !== 'undefined' ? globalThis.localStorage ?? null : null;
  } catch {
    return null;
  }
}

/**
 * Load the persisted HUD layout safely in both browsers and headless Node environments.
 */
export function loadHudLayout(storage) {
  const store = resolveStorage(storage);
  try {
    const raw = store?.getItem?.(HUD_STORAGE_KEY);
    if (typeof raw === 'string' && raw.length > 0) {
      if (raw.startsWith(HUD_CODE_PREFIX)) {
        const decoded = decodeHudLayoutCode(raw);
        if (decoded) return decoded;
      }
      const parsed = JSON.parse(raw);
      return sanitizeHudLayout(parsed);
    }
  } catch {
    /* Storage may be unavailable or corrupted. */
  }
  return sanitizeHudLayout(HUD_LAYOUT_PRESETS['2-finger']);
}

/**
 * Persist a sanitized HUD layout safely without throwing on storage errors.
 */
export function saveHudLayout(layout, storage) {
  const clean = sanitizeHudLayout(layout);
  const store = resolveStorage(storage);
  try {
    store?.setItem?.(HUD_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* Ignore quota/security storage exceptions. */
  }
  return clean;
}
