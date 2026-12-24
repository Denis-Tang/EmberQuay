// Deterministic multi-device mobile/desktop DOM layout & anti-stretch gate.
// Host-safe: launches headless muted Chromium exclusively through scripts/silent-browser.mjs
// (never imports playwright-core directly, never calls chromium.launch, never locks pointer).
// Also exports pure geometry helper evaluateLayoutSnapshot() for fast Node unit testing.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { launchSilent } from './silent-browser.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

export const AUDIT_STATES = Object.freeze(['lobby', 'hud', 'scoped', 'settings']);
export const MIN_TOUCH_TARGET_PX = 40;
export const TOUCH_TARGET_TOLERANCE_PX = 0.1;
export const OVERLAP_TOLERANCE_PX = 1;
export const SAFE_EDGE_TOLERANCE_PX = 1;
export const CANVAS_ASPECT_TOLERANCE = 0.01;
export const SCALE_UNIFORMITY_TOLERANCE = 0.02;

export const HUD_WIDGET_SELECTORS = Object.freeze({
  radar: '.eq-radar',
  clock: '.eq-clock',
  feed: '.eq-feed',
  status: '.eq-status',
  loadout: '.eq-loadout',
  'kill-badge': '.eq-kill-badge, [data-testid="kill-badge"]',
  notice: '.eq-notice',
});

export const TOUCH_CONTROL_SELECTORS = Object.freeze({
  stick: '[data-touch-control="stick"], [data-touch="stick"], .eq-touch-stick',
  fire: '[data-touch-control="fire"], [data-touch="fire"], [data-touch-action="fire"], .eq-touch-fire',
  aim: '[data-touch-control="aim"], [data-touch="aim"], [data-touch-action="aim"], .eq-touch-aim',
  jump: '[data-touch-control="jump"], [data-touch="jump"], [data-touch-action="jump"], .eq-touch-jump',
  crouch: '[data-touch-control="crouch"], [data-touch="crouch"], [data-touch-action="crouch"], .eq-touch-crouch',
  reload: '[data-touch-control="reload"], [data-touch="reload"], [data-touch-action="reload"], .eq-touch-reload',
  weapons: '[data-touch-control="weapons"], [data-touch="weapons"], .eq-touch-weapons',
  pause: '[data-touch-control="pause"], [data-touch="pause"], [data-touch-action="pause"], .eq-touch-pause',
  heavy: '[data-touch-control="heavy"], [data-touch="heavy"], [data-touch-action="heavy"], .eq-touch-heavy',
});

export const TOUCH_COMBAT_BUTTON_IDS = Object.freeze(new Set([
  'fire',
  'aim',
  'jump',
  'crouch',
  'reload',
  'heavy',
]));

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
});

/**
 * Parse CSS computed or authored transform string into { scaleX, scaleY, uniform }.
 * Handles 'none', matrix(a,b,c,d,tx,ty), matrix3d(...), scale(x,y), scaleX(x), scaleY(y).
 */
export function parseTransformScales(transform) {
  if (!transform || transform === 'none') {
    return { scaleX: 1, scaleY: 1, uniform: true };
  }
  const text = String(transform).trim();
  const m2d = text.match(/^matrix\s*\(([^)]+)\)$/i);
  if (m2d) {
    const nums = m2d[1].split(',').map(v => Number(v.trim()));
    if (nums.length === 6 && nums.every(Number.isFinite)) {
      const scaleX = Math.hypot(nums[0], nums[1]);
      const scaleY = Math.hypot(nums[2], nums[3]);
      const maxS = Math.max(scaleX, scaleY);
      const minS = Math.min(scaleX, scaleY);
      const uniform = maxS > 0 && minS > 0 && (maxS - minS) / maxS <= SCALE_UNIFORMITY_TOLERANCE;
      return { scaleX, scaleY, uniform };
    }
  }
  const m3d = text.match(/^matrix3d\s*\(([^)]+)\)$/i);
  if (m3d) {
    const nums = m3d[1].split(',').map(v => Number(v.trim()));
    if (nums.length === 16 && nums.every(Number.isFinite)) {
      const scaleX = Math.hypot(nums[0], nums[1], nums[2]);
      const scaleY = Math.hypot(nums[4], nums[5], nums[6]);
      const maxS = Math.max(scaleX, scaleY);
      const minS = Math.min(scaleX, scaleY);
      const uniform = maxS > 0 && minS > 0 && (maxS - minS) / maxS <= SCALE_UNIFORMITY_TOLERANCE;
      return { scaleX, scaleY, uniform };
    }
  }
  // Support raw CSS transform shorthand strings (useful for deterministic unit tests).
  let scaleX = 1;
  let scaleY = 1;
  for (const m of text.matchAll(/\bscaleX\s*\(\s*([^)]+)\s*\)/gi)) {
    const v = Math.abs(Number(m[1]));
    if (Number.isFinite(v)) scaleX *= v;
  }
  for (const m of text.matchAll(/\bscaleY\s*\(\s*([^)]+)\s*\)/gi)) {
    const v = Math.abs(Number(m[1]));
    if (Number.isFinite(v)) scaleY *= v;
  }
  for (const m of text.matchAll(/\bscale\s*\(\s*([^)]+)\s*\)/gi)) {
    const parts = m[1].split(',').map(v => Math.abs(Number(v.trim())));
    if (parts.length === 1 && Number.isFinite(parts[0])) {
      scaleX *= parts[0];
      scaleY *= parts[0];
    } else if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      scaleX *= parts[0];
      scaleY *= parts[1];
    }
  }
  const maxS = Math.max(scaleX, scaleY);
  const minS = Math.min(scaleX, scaleY);
  const uniform = maxS > 0 && minS > 0 && (maxS - minS) / maxS <= SCALE_UNIFORMITY_TOLERANCE;
  return { scaleX, scaleY, uniform };
}

function normalizeRect(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const left = Number(raw.left ?? raw.x);
  const top = Number(raw.top ?? raw.y);
  const width = raw.width !== undefined ? Number(raw.width) : Number(raw.right) - left;
  const height = raw.height !== undefined ? Number(raw.height) : Number(raw.bottom) - top;
  const right = raw.right !== undefined ? Number(raw.right) : left + width;
  const bottom = raw.bottom !== undefined ? Number(raw.bottom) : top + height;
  if (![left, top, right, bottom, width, height].every(Number.isFinite)) return null;
  return { left, top, right, bottom, width, height };
}

function areNested(a, b) {
  if (!a || !b) return false;
  if (a.parentId && a.parentId === b.id) return true;
  if (b.parentId && b.parentId === a.id) return true;
  if (Array.isArray(a.nestedWith) && a.nestedWith.includes(b.id)) return true;
  if (Array.isArray(b.nestedWith) && b.nestedWith.includes(a.id)) return true;
  return false;
}

/**
 * Pure deterministic layout geometry evaluator.
 * Checks horizontal overflow, safe-area containment, pairwise non-overlap,
 * zero non-uniform aspect stretching (SVG + canvas), and >=40px touch combat targets.
 */
export function evaluateLayoutSnapshot(profile, state, snapshot, options = {}) {
  const { requireWidgets = false } = options;
  const violations = [];
  const profileId = profile?.id ?? 'unknown-profile';
  const prefix = `[${profileId}/${state}]`;

  const vw = Number.isFinite(snapshot?.innerWidth) && snapshot.innerWidth > 0
    ? snapshot.innerWidth
    : Number(profile?.width) || 0;
  const vh = Number.isFinite(snapshot?.innerHeight) && snapshot.innerHeight > 0
    ? snapshot.innerHeight
    : Number(profile?.height) || 0;

  if (vw <= 0 || vh <= 0) {
    violations.push({
      code: 'INVALID_VIEWPORT',
      message: `${prefix} invalid viewport dimensions (${vw}x${vh})`,
    });
    return {
      passed: false,
      profile: profileId,
      state,
      violations,
      errors: violations.map(v => v.message),
    };
  }

  // 1. Horizontal overflow check
  if (snapshot?.scrollWidth !== undefined && snapshot?.scrollWidth !== null) {
    const scrollWidth = Number(snapshot.scrollWidth);
    if (!Number.isFinite(scrollWidth) || scrollWidth > vw + 1) {
      violations.push({
        code: 'HORIZONTAL_OVERFLOW',
        message: `${prefix} horizontal overflow: scrollWidth=${scrollWidth} exceeds innerWidth+1=${vw + 1}`,
        detail: { scrollWidth, innerWidth: vw },
      });
    }
  }

  // Compute safe-area bounds
  const rawInsets = profile?.safeInsets ?? {};
  const safeLeft = Math.max(0, Number.isFinite(Number(rawInsets.left)) ? Number(rawInsets.left) : 0);
  const safeRight = Math.max(0, Number.isFinite(Number(rawInsets.right)) ? Number(rawInsets.right) : 0);
  const safeTop = Math.max(0, Number.isFinite(Number(rawInsets.top)) ? Number(rawInsets.top) : 0);
  const safeBottom = Math.max(0, Number.isFinite(Number(rawInsets.bottom)) ? Number(rawInsets.bottom) : 0);
  const minX = safeLeft - SAFE_EDGE_TOLERANCE_PX;
  const maxX = vw - safeRight + SAFE_EDGE_TOLERANCE_PX;
  const minY = safeTop - SAFE_EDGE_TOLERANCE_PX;
  const maxY = vh - safeBottom + SAFE_EDGE_TOLERANCE_PX;

  // Normalize visible widgets (HUD + touch controls)
  const visibleWidgets = [];
  for (const item of snapshot?.widgets ?? []) {
    if (!item || item.visible === false) continue;
    const rect = normalizeRect(item.rect ?? item);
    if (!rect || rect.width <= 0.5 || rect.height <= 0.5) continue;
    visibleWidgets.push({
      id: String(item.id ?? 'widget'),
      kind: item.kind ?? (TOUCH_COMBAT_BUTTON_IDS.has(item.id) || item.id === 'stick' || item.id === 'weapons' || item.id === 'pause' ? 'touch' : 'hud'),
      combatButton: item.combatButton === true || (item.kind !== 'hud' && TOUCH_COMBAT_BUTTON_IDS.has(item.id)),
      parentId: item.parentId ?? null,
      nestedWith: item.nestedWith ?? null,
      rect,
    });
  }

  if (requireWidgets && (state === 'hud' || state === 'scoped')) {
    if (!visibleWidgets.some(w => w.kind === 'hud')) {
      violations.push({
        code: 'MISSING_HUD_WIDGETS',
        message: `${prefix} expected at least one visible HUD widget in "${state}" state`,
      });
    }
    if (profile?.touch && !visibleWidgets.some(w => w.kind === 'touch')) {
      violations.push({
        code: 'MISSING_TOUCH_CONTROLS',
        message: `${prefix} expected visible touch controls on touch profile in "${state}" state`,
      });
    }
  }

  // 2. Safe-area clipping check on every visible HUD widget & touch control
  for (const w of visibleWidgets) {
    const r = w.rect;
    const clippedLeft = r.left < minX;
    const clippedRight = r.right > maxX;
    const clippedTop = r.top < minY;
    const clippedBottom = r.bottom > maxY;
    if (clippedLeft || clippedRight || clippedTop || clippedBottom) {
      violations.push({
        code: 'SAFE_AREA_CLIP',
        message: `${prefix} widget "${w.id}" [${r.left.toFixed(1)},${r.top.toFixed(1)}..${r.right.toFixed(1)},${r.bottom.toFixed(1)}] clips safe viewport [${minX.toFixed(1)},${minY.toFixed(1)}..${maxX.toFixed(1)},${maxY.toFixed(1)}]`,
        detail: { id: w.id, rect: r, safeBounds: { minX, minY, maxX, maxY } },
      });
    }
  }

  // 3. Pairwise overlap check among non-nested HUD widgets & touch controls
  for (let i = 0; i < visibleWidgets.length; i += 1) {
    for (let j = i + 1; j < visibleWidgets.length; j += 1) {
      const a = visibleWidgets[i];
      const b = visibleWidgets[j];
      if (areNested(a, b)) continue;
      const overlapW = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const overlapH = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (overlapW > OVERLAP_TOLERANCE_PX && overlapH > OVERLAP_TOLERANCE_PX) {
        violations.push({
          code: 'WIDGET_OVERLAP',
          message: `${prefix} widgets "${a.id}" and "${b.id}" overlap by ${overlapW.toFixed(1)}x${overlapH.toFixed(1)}px`,
          detail: { a: a.id, b: b.id, overlapW, overlapH, rectA: a.rect, rectB: b.rect },
        });
      }
    }
  }

  // 4. Zero non-uniform aspect-ratio stretching on .eq-mcard-art svg & .game-canvas
  for (let idx = 0; idx < (snapshot?.mapCardSvgs ?? []).length; idx += 1) {
    const svg = snapshot.mapCardSvgs[idx];
    if (!svg || svg.visible === false) continue;
    const label = svg.id ?? `mcard-svg-${idx}`;
    const scales = parseTransformScales(svg.transform);
    if (!scales.uniform) {
      violations.push({
        code: 'SVG_STRETCH',
        message: `${prefix} map card SVG "${label}" has non-uniform transform "${svg.transform}" (scaleX=${scales.scaleX.toFixed(3)}, scaleY=${scales.scaleY.toFixed(3)})`,
        detail: { id: label, transform: svg.transform, ...scales },
      });
    }
  }

  if (snapshot?.canvas && snapshot.canvas.visible !== false) {
    const canvas = snapshot.canvas;
    const scales = parseTransformScales(canvas.transform);
    if (!scales.uniform) {
      violations.push({
        code: 'CANVAS_STRETCH',
        message: `${prefix} .game-canvas has non-uniform transform "${canvas.transform}" (scaleX=${scales.scaleX.toFixed(3)}, scaleY=${scales.scaleY.toFixed(3)})`,
        detail: { transform: canvas.transform, ...scales },
      });
    }
    const cRect = normalizeRect(canvas.rect);
    if (cRect && cRect.width > 0 && cRect.height > 0) {
      const canvasAspect = cRect.width / cRect.height;
      const viewportAspect = vw / vh;
      const relDiff = Math.abs(canvasAspect - viewportAspect) / viewportAspect;
      if (!Number.isFinite(relDiff) || relDiff > CANVAS_ASPECT_TOLERANCE) {
        violations.push({
          code: 'CANVAS_ASPECT_MISMATCH',
          message: `${prefix} .game-canvas rect aspect (${canvasAspect.toFixed(4)}) deviates from viewport aspect (${viewportAspect.toFixed(4)}) by ${(relDiff * 100).toFixed(2)}% (> 1%)`,
          detail: { canvasAspect, viewportAspect, relDiff, rect: cRect },
        });
      }
    }
    const bw = Number(canvas.backingWidth);
    const bh = Number(canvas.backingHeight);
    if (Number.isFinite(bw) && Number.isFinite(bh) && bw > 0 && bh > 0) {
      const backingAspect = bw / bh;
      const viewportAspect = vw / vh;
      const relDiff = Math.abs(backingAspect - viewportAspect) / viewportAspect;
      const tol = 0.015 + 1 / Math.min(bw, bh);
      if (relDiff > tol) {
        violations.push({
          code: 'CANVAS_BACKING_STRETCH',
          message: `${prefix} .game-canvas backing aspect (${bw}x${bh} -> ${backingAspect.toFixed(4)}) deviates from viewport (${viewportAspect.toFixed(4)})`,
          detail: { backingWidth: bw, backingHeight: bh, backingAspect, viewportAspect, relDiff },
        });
      }
    }
  }

  // 5. Touch combat buttons hit target >= 40px on mobile touch profiles
  if (profile?.touch) {
    const minHit = MIN_TOUCH_TARGET_PX - TOUCH_TARGET_TOLERANCE_PX;
    for (const w of visibleWidgets) {
      if (!w.combatButton) continue;
      if (w.rect.width < minHit || w.rect.height < minHit) {
        violations.push({
          code: 'TOUCH_TARGET_TOO_SMALL',
          message: `${prefix} touch combat button "${w.id}" is ${w.rect.width.toFixed(1)}x${w.rect.height.toFixed(1)}px (minimum ${MIN_TOUCH_TARGET_PX}x${MIN_TOUCH_TARGET_PX}px)`,
          detail: { id: w.id, width: w.rect.width, height: w.rect.height, minPx: MIN_TOUCH_TARGET_PX },
        });
      }
    }
  }

  return {
    passed: violations.length === 0,
    profile: profileId,
    state,
    violations,
    errors: violations.map(v => v.message),
  };
}

function detectSystemChromium() {
  const candidates = [
    process.env.BROWSER_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return candidates.find(p => p && existsSync(p));
}

async function launchAuditBrowser() {
  const args = process.platform === 'linux'
    ? ['--no-sandbox', '--disable-dev-shm-usage']
    : [];
  if (process.env.BROWSER_PATH && existsSync(process.env.BROWSER_PATH)) {
    return launchSilent({ executablePath: process.env.BROWSER_PATH, args });
  }
  try {
    return await launchSilent({ args });
  } catch (bundledErr) {
    const fallback = detectSystemChromium();
    if (!fallback) throw bundledErr;
    return launchSilent({ executablePath: fallback, args });
  }
}

async function startStaticServer(rootDir) {
  const absRoot = resolve(rootDir);
  if (!existsSync(absRoot)) {
    throw new Error(`Static server root does not exist: ${absRoot} (run npm run build:client or pass --src)`);
  }
  const server = createHttpServer((req, res) => {
    const urlPath = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const rawRel = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
    const cleaned = normalize(rawRel).replace(/^([/\\])+/, '');
    const abs = resolve(absRoot, cleaned);
    if (abs !== absRoot && !abs.startsWith(absRoot + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    let filePath = abs;
    if (existsSync(filePath) && statSync(filePath).isDirectory()) {
      filePath = resolve(filePath, 'index.html');
    }
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const mime = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    res.end(readFileSync(filePath));
  });
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const addr = server.address();
  return {
    origin: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise(done => server.close(() => done())),
  };
}

async function startAuditServer({ repoRoot, useSrc, customDir }) {
  if (customDir) {
    return startStaticServer(resolve(repoRoot, customDir));
  }
  if (!useSrc) {
    return startStaticServer(resolve(repoRoot, 'dist'));
  }
  try {
    const { createServer } = await import('vite');
    const vite = await createServer({
      root: repoRoot,
      cacheDir: 'node_modules/.vite-mobile-layout',
      mode: 'development',
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
    });
    await vite.listen();
    const origin = new URL(vite.resolvedUrls.local[0]).origin;
    return { origin, close: () => vite.close() };
  } catch {
    return startStaticServer(repoRoot);
  }
}

async function collectDomSnapshot(page) {
  return page.evaluate(({ hudSelectors, touchSelectors, combatIds }) => {
    const isElementVisible = (el) => {
      if (!el || !el.isConnected) return false;
      for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
        if (node.hidden) return false;
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if (Number.parseFloat(cs.opacity) <= 0.01) return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0.5 && rect.height > 0.5;
    };

    const serializeRect = (r) => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });

    const foundEntries = [];
    const addEntries = (selectorMap, kind) => {
      for (const [id, selector] of Object.entries(selectorMap)) {
        const el = document.querySelector(selector);
        if (!el || !isElementVisible(el)) continue;
        foundEntries.push({
          id,
          kind,
          el,
          combatButton: kind === 'touch' && (combatIds.includes(id) || el.hasAttribute('data-touch-combat')),
          rect: serializeRect(el.getBoundingClientRect()),
        });
      }
    };
    addEntries(hudSelectors, 'hud');
    addEntries(touchSelectors, 'touch');

    const widgets = foundEntries.map(entry => {
      const nestedWith = [];
      for (const other of foundEntries) {
        if (other === entry) continue;
        if (entry.el.contains(other.el) || other.el.contains(entry.el)) {
          nestedWith.push(other.id);
        }
      }
      return {
        id: entry.id,
        kind: entry.kind,
        combatButton: entry.combatButton,
        rect: entry.rect,
        nestedWith,
      };
    });

    const mapCardSvgs = [];
    document.querySelectorAll('.eq-mcard-art svg').forEach((svg, idx) => {
      if (!isElementVisible(svg)) return;
      const card = svg.closest('[data-map], [data-lan-map]');
      const label = card?.getAttribute('data-map') || card?.getAttribute('data-lan-map') || `mcard-svg-${idx}`;
      mapCardSvgs.push({
        id: label,
        rect: serializeRect(svg.getBoundingClientRect()),
        transform: getComputedStyle(svg).transform,
      });
    });

    const canvasEl = document.querySelector('canvas.game-canvas') || document.querySelector('.game-canvas');
    let canvas = null;
    if (canvasEl && isElementVisible(canvasEl)) {
      canvas = {
        visible: true,
        rect: serializeRect(canvasEl.getBoundingClientRect()),
        transform: getComputedStyle(canvasEl).transform,
        backingWidth: typeof canvasEl.width === 'number' ? canvasEl.width : null,
        backingHeight: typeof canvasEl.height === 'number' ? canvasEl.height : null,
      };
    }

    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      canvas,
      mapCardSvgs,
      widgets,
    };
  }, {
    hudSelectors: HUD_WIDGET_SELECTORS,
    touchSelectors: TOUCH_CONTROL_SELECTORS,
    combatIds: [...TOUCH_COMBAT_BUTTON_IDS],
  });
}

/**
 * Run the live headless Chromium multi-device layout audit across all DEVICE_PROFILES.
 */
export async function runMobileLayoutGate({
  repoRoot = REPO_ROOT,
  useSrc = false,
  customDir = null,
  profileFilter = null,
  states = AUDIT_STATES,
} = {}) {
  let viewportMod;
  try {
    viewportMod = await import('../src/adaptive-viewport.js');
  } catch (error) {
    throw new Error(`Cannot load src/adaptive-viewport.js: ${error.message}`);
  }
  const allProfiles = viewportMod.DEVICE_PROFILES;
  const profiles = profileFilter
    ? allProfiles.filter(p => profileFilter.includes(p.id))
    : allProfiles;
  if (!profiles.length) {
    throw new Error(`No matching DEVICE_PROFILES for filter: ${String(profileFilter)}`);
  }

  const server = await startAuditServer({ repoRoot, useSrc, customDir });
  let browser;
  const results = [];
  const errors = [];

  try {
    browser = await launchAuditBrowser();
    for (const profile of profiles) {
      const context = await browser.newContext({
        viewport: { width: profile.width, height: profile.height },
        deviceScaleFactor: profile.dpr,
        hasTouch: profile.touch,
        isMobile: profile.touch,
      });
      const pageErrors = [];
      try {
        await context.addInitScript(({ safeInsets }) => {
          const applyInsets = () => {
            const rootEl = document.documentElement;
            if (!rootEl) return;
            rootEl.style.setProperty('--eq-native-safe-top', `${safeInsets.top}px`);
            rootEl.style.setProperty('--eq-native-safe-right', `${safeInsets.right}px`);
            rootEl.style.setProperty('--eq-native-safe-bottom', `${safeInsets.bottom}px`);
            rootEl.style.setProperty('--eq-native-safe-left', `${safeInsets.left}px`);
          };
          applyInsets();
          document.addEventListener('DOMContentLoaded', applyInsets, { once: true });
        }, { safeInsets: profile.safeInsets });

        await context.route('**/*', route => {
          const reqOrigin = new URL(route.request().url()).origin;
          return reqOrigin === server.origin ? route.continue() : route.abort();
        });

        const page = await context.newPage();
        page.on('pageerror', err => pageErrors.push(err.message));

        const query = profile.touch ? '?layoutAudit=1&touch=1' : '?layoutAudit=1';
        await page.goto(`${server.origin}/${query}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForFunction(
          () => Boolean(window.__emberLayoutAudit && typeof window.__emberLayoutAudit.setState === 'function'),
          { timeout: 15000 },
        );

        await page.evaluate(safeInsets => {
          const rootEl = document.documentElement;
          rootEl.style.setProperty('--eq-native-safe-top', `${safeInsets.top}px`);
          rootEl.style.setProperty('--eq-native-safe-right', `${safeInsets.right}px`);
          rootEl.style.setProperty('--eq-native-safe-bottom', `${safeInsets.bottom}px`);
          rootEl.style.setProperty('--eq-native-safe-left', `${safeInsets.left}px`);
          window.__emberAndroidInsets?.(safeInsets);
          window.dispatchEvent(new Event('resize'));
        }, profile.safeInsets);

        for (const state of states) {
          await page.evaluate(async ({ nextState, safeInsets }) => {
            await window.__emberLayoutAudit.setState(nextState);
            const rootEl = document.documentElement;
            rootEl.style.setProperty('--eq-native-safe-top', `${safeInsets.top}px`);
            rootEl.style.setProperty('--eq-native-safe-right', `${safeInsets.right}px`);
            rootEl.style.setProperty('--eq-native-safe-bottom', `${safeInsets.bottom}px`);
            rootEl.style.setProperty('--eq-native-safe-left', `${safeInsets.left}px`);
            window.__emberAndroidInsets?.(safeInsets);
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          }, { nextState: state, safeInsets: profile.safeInsets });

          const snapshot = await collectDomSnapshot(page);
          const evaluation = evaluateLayoutSnapshot(profile, state, snapshot, { requireWidgets: true });
          results.push(evaluation);
          if (!evaluation.passed) errors.push(...evaluation.errors);
        }

        const lockAttempts = await page.evaluate(() => Number(window.__pointerLockAttempts || 0));
        if (lockAttempts > 0) {
          errors.push(`[${profile.id}] forbidden pointer lock attempt(s): ${lockAttempts}`);
        }
        if (pageErrors.length > 0) {
          errors.push(`[${profile.id}] pageerror(s): ${pageErrors.join(' | ')}`);
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser?.close();
    await server.close();
  }

  return { passed: errors.length === 0, results, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: opt } = parseArgs({
    options: {
      src: { type: 'boolean', default: false },
      dir: { type: 'string' },
      profiles: { type: 'string' },
      states: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  });
  const profileFilter = opt.profiles ? opt.profiles.split(',').map(s => s.trim()).filter(Boolean) : null;
  const states = opt.states ? opt.states.split(',').map(s => s.trim()).filter(Boolean) : AUDIT_STATES;
  const report = await runMobileLayoutGate({
    repoRoot: REPO_ROOT,
    useSrc: opt.src,
    customDir: opt.dir ?? null,
    profileFilter,
    states,
  });

  if (opt.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const r of report.results) {
      console.log(`${r.passed ? 'PASS' : 'FAIL'} [${r.profile}/${r.state}]${r.passed ? '' : ' ' + r.errors.join(' | ')}`);
    }
    if (!report.passed) {
      console.error(`\nMobile layout gate FAILED (${report.errors.length} error(s)).`);
    } else {
      console.log(`\nMobile layout gate PASS (${report.results.length} profile×state checks).`);
    }
  }
  if (!report.passed) process.exit(1);
}
