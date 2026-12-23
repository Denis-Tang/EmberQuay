// Pure render-budget policy: presets, drawing-buffer scale, idle cadence and auto quality.
// Kept DOM- and WebGL-free so the host regression suite can test every rule in Node.

/**
 * ultra    — the previous "极清 2K": always draws ≥1.5× device pixels (supersampling) up to 2560×1440.
 * high     — same pipeline at native resolution (capped at 2560×1440); the default on capable GPUs.
 * balanced / fast — direct rendering without the AO composite.
 * `ao.scale` is relative to the drawing buffer; `reflection` sizes the wet-street mirror.
 */
export const QUALITY_PRESETS = Object.freeze({
  ultra: { label: '极清 2K 超采样', enLabel: 'Ultra 2K Supersampled', pixelLimit: 2560 * 1440, minDpr: 1.5, maxDpr: 2, shadow: 4096, tick: 3, anisotropy: 16,
    composite: true, ao: { scale: .78 }, reflection: { scale: .75, cap: 1920, samples: 2 } },
  high: { label: '极清（原生分辨率）', enLabel: 'High (Native)', pixelLimit: 2560 * 1440, minDpr: 1, maxDpr: 2, shadow: 4096, tick: 3, anisotropy: 16,
    composite: true, ao: { scale: .6 }, reflection: { scale: .5, cap: 1920, samples: 2 } },
  balanced: { label: '均衡', enLabel: 'Balanced', pixelLimit: 1708 * 960, minDpr: 1, maxDpr: 1.25, shadow: 2048, tick: 5, anisotropy: 8,
    composite: false, ao: null, reflection: { scale: .45, cap: 480, samples: 0 } },
  fast: { label: '流畅', enLabel: 'Fast', pixelLimit: 1280 * 720, minDpr: 1, maxDpr: 1, shadow: 1024, tick: 8, anisotropy: 4,
    composite: false, ao: null, reflection: null },
});
export const QUALITY_IDS = Object.freeze(['auto', ...Object.keys(QUALITY_PRESETS)]);

// Custom world shaders keep their extra samplers outside the standard material slots.
const textureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'aoMap'];
export function applyAnisotropy(root, limit, hardwareLimit) {
  if (!root || !hardwareLimit) return;
  const target = Math.min(hardwareLimit, limit);
  const seen = new Set();
  function update(texture) {
    if (!texture?.isTexture || texture.anisotropy === target) return;
    texture.anisotropy = target;
    texture.needsUpdate = true;
  }
  root.traverse(object => {
    if (!object.material) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material || seen.has(material)) continue;
      seen.add(material);
      for (const slot of textureSlots) update(material[slot]);
      const extra = material.userData?.anisoTextures;
      if (Array.isArray(extra)) extra.forEach(update);
    }
  });
}

// Drain changes in one chain so boot waits for the latest preset. Recheck after each
// asynchronous batch: entering play defers unfinished work until the next pause/results.
export function createSceneWarmup(getMode, getConfig, run) {
  let queue = Promise.resolve(), pending = false;
  const canRun = () => getMode() !== 'playing' && getMode() !== 'error';
  async function drain() {
    while (pending && canRun()) {
      pending = false;
      const config = getConfig();
      const path = { worldDisplay: !config.composite, offscreen: Boolean(config.composite || config.reflection) };
      function allowed() {
        // Remember a skipped batch even if play ends before the other compiles settle.
        if (!canRun() || getConfig() !== config) pending = true;
        return !pending;
      }
      await run(path, allowed);
    }
  }
  function resume() {
    if (pending) queue = queue.then(drain, drain);
    return queue;
  }
  return { request() { pending = true; return resume(); }, resume };
}

/** Device-pixel scale for a CSS viewport: honours the preset's DPR floor/ceiling and pixel cap. */
export function drawingScale({ dpr = 1, width, height, preset }) {
  const p = QUALITY_PRESETS[preset];
  return Math.min(Math.max(dpr || 1, p.minDpr), p.maxDpr, Math.sqrt(p.pixelLimit / Math.max(1, width * height)));
}

/** Menus, pause, backpack and results only need a slow backdrop; gameplay renders every display frame. */
export const IDLE_FPS = 30;
export function renderDue({ mode, sinceLastMs, frameDivisor = 1, refreshMs = 1000 / 60 }) {
  // 1 ms of slack keeps a 30 FPS target from skipping a whole extra vsync at 60/120/144 Hz.
  if (mode !== 'playing') return sinceLastMs >= 1000 / IDLE_FPS - 1;
  return frameDivisor <= 1 || sinceLastMs >= refreshMs * frameDivisor - 1;
}

export const SHADOW_TURN_RATE = 0.25;
export const SHADOW_MAX_GAP_MS = 250;

/**
 * Decide whether the sun shadow map should refresh this frame.
 * At rest, preserve each preset's cadence without raising idle cost.
 * While turning, ultra/high refresh every frame for even frame pacing;
 * balanced/fast defer until rest, capped at 250 ms.
 */
export function shadowDue({ sinceLastMs = Infinity, turnRate = 0, preset = 'high', framesSince } = {}) {
  const config = QUALITY_PRESETS[preset] ?? QUALITY_PRESETS.high;
  const turning = Number.isFinite(turnRate) && Math.abs(turnRate) >= SHADOW_TURN_RATE;
  if (turning) {
    if (preset === 'ultra' || preset === 'high') return true;
    return sinceLastMs >= SHADOW_MAX_GAP_MS;
  }
  if (Number.isFinite(framesSince)) return framesSince >= config.tick;
  return sinceLastMs >= config.tick * (1000 / 60) - 1;
}

/**
 * First-run quality from measured GPU time of the high preset on the start screen.
 * Leaves 25% of the display frame free for gameplay effects and bots; without a timer
 * measurement (other browsers) it keeps `high`.
 */
export function pickAutoQuality({ highGpuMs, refreshMs }) {
  if (!Number.isFinite(highGpuMs) || !Number.isFinite(refreshMs) || refreshMs <= 0) return 'high';
  // Above 144 Hz, extra frames are a bonus rather than a reason to drop detail.
  const budget = Math.max(refreshMs, 1000 / 144) * .75;
  if (highGpuMs <= budget) return 'high';
  // The composite (AO) is roughly half the high-preset GPU time on measured hardware.
  if (highGpuMs * .55 <= budget) return 'balanced';
  return 'fast';
}

/** Median frame interval in ms from rAF timestamps, ignoring hitches. */
export function estimateRefreshMs(intervals) {
  const s = intervals.filter(v => v > 2 && v < 100).sort((a, b) => a - b);
  return s.length >= 10 ? s[s.length >> 1] : null;
}
