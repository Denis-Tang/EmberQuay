// Pure render-budget policy: presets, drawing-buffer scale, idle cadence and auto quality.
// Kept DOM- and WebGL-free so the host regression suite can test every rule in Node.

/**
 * ultra3k  — flagship 3K supersampling (up to 3072×1728, up to 3× DPR) with full AO, mirror & scanned materials.
 * ultra    — the previous "极清 2K": always draws ≥1.5× device pixels (supersampling) up to 2560×1440.
 * high     — same pipeline at native resolution (capped at 2560×1440); the default on capable GPUs.
 * balanced / fast — direct rendering without the AO composite.
 * lite     — ultra-light battery/low-RAM preset (≤540p, shadows disabled) keeping anisotropy ≥4 for art parity.
 * `ao.scale` is relative to the drawing buffer; `reflection` sizes the wet-street mirror.
 */
export const HRR_MIN_HZ = 120;
export const HRR_MAX_HZ = 165;
export const FRAME_RATE_OPTIONS = Object.freeze(['full', '165', '144', '120', '90', '60', 'half']);
export const DRS_SCALE_LADDER = Object.freeze([1.0, 0.9, 0.8, 0.72, 0.65, 0.55]);

export const QUALITY_PRESETS = Object.freeze({
  ultra3k: { label: '极致 3K 超清', enLabel: 'Ultra 3K', pixelLimit: 3072 * 1728, minDpr: 1.6, maxDpr: 3, shadow: 4096, tick: 3, anisotropy: 16,
    composite: true, ao: { scale: .75 }, reflection: { scale: .75, cap: 1920, samples: 2 } },
  ultra: { label: '极清 2K 超采样', enLabel: 'Ultra 2K Supersampled', pixelLimit: 2560 * 1440, minDpr: 1.5, maxDpr: 2, shadow: 4096, tick: 3, anisotropy: 16,
    composite: true, ao: { scale: .78 }, reflection: { scale: .75, cap: 1920, samples: 2 } },
  high: { label: '极清（原生分辨率）', enLabel: 'High (Native)', pixelLimit: 2560 * 1440, minDpr: 1, maxDpr: 2, shadow: 4096, tick: 3, anisotropy: 16,
    composite: true, ao: { scale: .6 }, reflection: { scale: .5, cap: 1920, samples: 2 } },
  balanced: { label: '均衡', enLabel: 'Balanced', pixelLimit: 1708 * 960, minDpr: 1, maxDpr: 1.25, shadow: 2048, tick: 5, anisotropy: 8,
    composite: false, ao: null, reflection: { scale: .45, cap: 480, samples: 0 } },
  fast: { label: '流畅', enLabel: 'Fast', pixelLimit: 1280 * 720, minDpr: 1, maxDpr: 1, shadow: 1024, tick: 8, anisotropy: 4,
    composite: false, ao: null, reflection: null },
  lite: { label: '极速省电', enLabel: 'Lite (Battery)', pixelLimit: 960 * 540, minDpr: 0.5, maxDpr: 0.8, shadow: 0, tick: 0, anisotropy: 4,
    composite: false, ao: null, reflection: null },
});
export const QUALITY_IDS = Object.freeze(['auto', ...Object.keys(QUALITY_PRESETS)]);
export const SCANNED_MATERIAL_PRESETS = Object.freeze(new Set(['ultra', 'ultra3k']));

export function usesScannedMaterials(preset) {
  return SCANNED_MATERIAL_PRESETS.has(preset);
}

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
export function renderDue({ mode, sinceLastMs, frameDivisor = 1, refreshMs = 1000 / 60, targetFps = null }) {
  // 1 ms of slack keeps a 30 FPS target from skipping a whole extra vsync at 60/120/144 Hz.
  if (mode !== 'playing') return sinceLastMs >= 1000 / IDLE_FPS - 1;
  if (Number.isFinite(targetFps) && targetFps > 0) {
    const targetMs = 1000 / targetFps;
    if (refreshMs >= targetMs - 0.35) return true;
    return sinceLastMs >= targetMs - 1;
  }
  return frameDivisor <= 1 || sinceLastMs >= refreshMs * frameDivisor - 1;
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

const NUMERIC_FRAME_RATES = Object.freeze(new Set(['165', '144', '120', '90', '60']));

/** Resolve numeric target FPS from a player frameRate setting and display refresh rate. */
export function targetFpsForSetting(setting, displayRefreshHz = 60) {
  const safeHz = Number.isFinite(displayRefreshHz) && displayRefreshHz > 0 ? displayRefreshHz : 60;
  const key = typeof setting === 'number' ? String(setting) : setting;
  if (key === 'full') return safeHz;
  if (key === 'half') return Math.max(30, safeHz * 0.5);
  if (NUMERIC_FRAME_RATES.has(key)) return Number(key);
  return safeHz;
}

/**
 * Choose the target display refresh rate from available panel modes.
 * Auto mode selects the highest mode inside [minHrrHz - 0.5, maxHrrHz + 0.5] (120-165 Hz),
 * falling back to the highest mode <= maxHrrHz + 0.5 on non-HRR panels.
 * Explicit requestedHz clamps to [30, maxHrrHz] and selects the nearest supported mode.
 */
export function resolveRefreshRateTarget({
  supportedHz,
  requestedHz = 0,
  minHrrHz = HRR_MIN_HZ,
  maxHrrHz = HRR_MAX_HZ,
} = {}) {
  const minHrr = Number.isFinite(minHrrHz) && minHrrHz > 0 ? minHrrHz : HRR_MIN_HZ;
  const maxHrr = Number.isFinite(maxHrrHz) && maxHrrHz >= minHrr ? maxHrrHz : HRR_MAX_HZ;
  const valid = Array.isArray(supportedHz)
    ? supportedHz.filter(hz => Number.isFinite(hz) && hz > 0)
    : [];

  if (valid.length === 0) {
    if (Number.isFinite(requestedHz) && requestedHz > 0) {
      return Math.max(30, Math.min(maxHrr, requestedHz));
    }
    return 60;
  }

  const eligible = valid.filter(hz => hz <= maxHrr + 0.5);

  if (!Number.isFinite(requestedHz) || requestedHz <= 0) {
    const hrr = eligible.filter(hz => hz >= minHrr - 0.5);
    if (hrr.length > 0) return Math.max(...hrr);
    if (eligible.length > 0) return Math.max(...eligible);
    return maxHrr;
  }

  const clampedTarget = Math.max(30, Math.min(maxHrr, requestedHz));
  const pool = eligible.length > 0 ? eligible : valid;
  let best = pool[0];
  let bestDiff = Math.abs(best - clampedTarget);
  for (let i = 1; i < pool.length; i += 1) {
    const hz = pool[i];
    const diff = Math.abs(hz - clampedTarget);
    if (diff < bestDiff - 1e-6 || (Math.abs(diff - bestDiff) <= 1e-6 && hz > best)) {
      best = hz;
      bestDiff = diff;
    }
  }
  return best > maxHrr + 0.5 ? maxHrr : best;
}

/**
 * Scale shadow-map update stride with display refresh rate so 120-165 Hz frames keep
 * a constant wall-clock shadow refresh cadence without re-baking shadows 2-3x as often.
 */
export function effectiveShadowTick(baseTick, refreshMs) {
  if (!Number.isFinite(baseTick) || baseTick <= 0) return 0;
  const safeRefreshMs = Number.isFinite(refreshMs) && refreshMs > 0 ? Math.max(4, refreshMs) : 1000 / 60;
  const ratio = Math.max(1, (1000 / 60) / safeRefreshMs);
  return Math.max(baseTick, Math.round(baseTick * ratio));
}

const LOW_END_GPU_RE = /adreno[^\d]*(?:[345]\d\d|61\d)\b|mali-(?:4\d\d|t\d+|g(?:31|51|52|57|61|71|72))\b|powervr|img\s*(?:ge|bxm)|vivante|swiftshader|llvmpipe|software/i;
const FLAGSHIP_GPU_RE = /adreno[^\d]*(?:7[3-9]\d|[89]\d\d)\b|immortalis|mali-g(?:715|720|725|925)\b|xclipse\s*9\d\d|nvidia|geforce|rtx|radeon\s*rx|apple\s*(?:m\d|a1[7-9]|gpu)/i;
const FLAGSHIP_SOC_RE = /\b(?:sm8[4-9]\d\d|mt69[89]\d|dimensity\s*9\d\d\d|tensor\s*g[4-9]|exynos\s*2[4-9]\d\d)\b/i;

/**
 * Classify device hardware capabilities into low / mid / flagship tier with initial quality,
 * max unlocked quality preset, target refresh rate (capped at HRR_MAX_HZ), and DRS floor.
 */
export function pickHardwareAutoQuality(deviceInfo) {
  const info = deviceInfo && typeof deviceInfo === 'object' ? deviceInfo : {};
  const ramMb = Number.isFinite(info.totalRamMb) && info.totalRamMb > 0
    ? info.totalRamMb
    : (Number.isFinite(info.deviceMemoryGb) && info.deviceMemoryGb > 0 ? info.deviceMemoryGb * 1024 : null);
  const cores = Number.isFinite(info.cpuCores) && info.cpuCores > 0 ? info.cpuCores : null;
  const renderer = typeof info.renderer === 'string' ? info.renderer : '';
  const socModel = typeof info.socModel === 'string' ? info.socModel : '';
  const isLowRam = Boolean(info.isLowRam);
  const powerSave = Boolean(info.powerSave);

  let displayHz = 60;
  if (Array.isArray(info.supportedHz) && info.supportedHz.length > 0) {
    displayHz = resolveRefreshRateTarget({ supportedHz: info.supportedHz });
  } else if (Number.isFinite(info.maxRefreshHz) && info.maxRefreshHz > 0) {
    displayHz = info.maxRefreshHz > HRR_MAX_HZ + 0.5 ? HRR_MAX_HZ : info.maxRefreshHz;
  }

  const lowGpu = renderer.length > 0 && LOW_END_GPU_RE.test(renderer);
  const flagshipGpu = renderer.length > 0 && FLAGSHIP_GPU_RE.test(renderer);
  const flagshipSoc = socModel.length > 0 && FLAGSHIP_SOC_RE.test(socModel);

  const isLow = powerSave
    || isLowRam
    || lowGpu
    || (ramMb !== null && ramMb <= 4096 && !flagshipGpu)
    || (cores !== null && cores <= 4 && !flagshipGpu);

  if (isLow) {
    return {
      tier: 'low',
      quality: 'lite',
      maxQuality: 'fast',
      targetHz: Math.min(displayHz, 60),
      drsFloor: 0.55,
    };
  }

  const isFlagship = (flagshipGpu || flagshipSoc)
    && (ramMb === null || ramMb >= 8192)
    && (cores === null || cores >= 6)
    || (!renderer && ramMb !== null && ramMb >= 12288 && (cores === null || cores >= 8) && displayHz >= HRR_MIN_HZ - 0.5);

  if (isFlagship) {
    return {
      tier: 'flagship',
      quality: 'high',
      maxQuality: 'ultra3k',
      targetHz: Math.min(displayHz, HRR_MAX_HZ),
      drsFloor: 0.72,
    };
  }

  return {
    tier: 'mid',
    quality: 'balanced',
    maxQuality: 'high',
    targetHz: Math.min(displayHz, HRR_MIN_HZ),
    drsFloor: 0.65,
  };
}

function thermalPolicy(status) {
  if (status >= 4) return { cap: 0.55, maxHz: 60, shed: true };
  if (status === 3) return { cap: 0.65, maxHz: 90, shed: true };
  if (status === 2) return { cap: 0.80, maxHz: 120, shed: false };
  if (status === 1) return { cap: 0.90, maxHz: null, shed: false };
  return { cap: 1.0, maxHz: null, shed: false };
}

function memoryPolicy(level) {
  if (level >= 15) return { cap: 0.55, shed: true };
  if (level >= 10) return { cap: 0.72, shed: false };
  if (level >= 5) return { cap: 0.80, shed: false };
  return { cap: 1.0, shed: false };
}

/**
 * Deterministic Dynamic Resolution Scaling (DRS) controller with hysteresis, hitch/spike rejection,
 * and immediate Android thermal / memory pressure clamping.
 */
export function createDrsController(options = {}) {
  const ladder = Array.isArray(options.ladder) && options.ladder.length > 0
    ? options.ladder.filter(v => Number.isFinite(v) && v > 0 && v <= 1)
    : DRS_SCALE_LADDER;
  const activeLadder = ladder.length > 0 ? ladder : DRS_SCALE_LADDER;
  const lowestRung = activeLadder[activeLadder.length - 1];

  let targetFps = Number.isFinite(options.targetFps) && options.targetFps > 0 ? options.targetFps : HRR_MIN_HZ;
  let targetMs = 1000 / targetFps;
  let enabled = options.enabled !== false;
  let minScale = Number.isFinite(options.minScale) && options.minScale > 0 && options.minScale <= 1
    ? options.minScale
    : lowestRung;

  const downHoldMs = Number.isFinite(options.downHoldMs) && options.downHoldMs >= 0 ? options.downHoldMs : 500;
  const downCooldownMs = Number.isFinite(options.downCooldownMs) && options.downCooldownMs >= 0 ? options.downCooldownMs : 1200;
  const upHoldMs = Number.isFinite(options.upHoldMs) && options.upHoldMs >= 0 ? options.upHoldMs : 3000;
  const upCooldownMs = Number.isFinite(options.upCooldownMs) && options.upCooldownMs >= 0 ? options.upCooldownMs : 3000;
  const overBudgetRatio = Number.isFinite(options.overBudgetRatio) && options.overBudgetRatio > 1 ? options.overBudgetRatio : 1.12;
  const underBudgetRatio = Number.isFinite(options.underBudgetRatio) && options.underBudgetRatio > 0 && options.underBudgetRatio < 1
    ? options.underBudgetRatio
    : 0.78;
  const maxSampleMs = Number.isFinite(options.maxSampleMs) && options.maxSampleMs > 0 ? options.maxSampleMs : 100;
  const ewmaAlpha = 0.2;

  let ladderIdx = 0;
  let ewmaMs = null;
  let overSince = null;
  let underSince = null;
  let lastDropAt = -Infinity;
  let lastUpAt = -Infinity;
  let lastSampleAt = null;
  let thermalStatus = 0;
  let memoryPressure = 0;

  function computeEffective() {
    const thermal = thermalPolicy(thermalStatus);
    const memory = memoryPolicy(memoryPressure);
    const baseScale = enabled ? activeLadder[ladderIdx] : 1.0;
    const pressureCap = Math.min(thermal.cap, memory.cap);
    const scale = Math.min(baseScale, pressureCap);
    return {
      scale,
      shedHeavyPasses: thermal.shed || memory.shed,
      recommendedMaxHz: thermal.maxHz,
    };
  }

  function sample(frameMs, nowMs) {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return computeEffective().scale;
    const hasExplicitNow = arguments.length >= 2;
    if (hasExplicitNow && !Number.isFinite(nowMs)) return computeEffective().scale;
    const now = hasExplicitNow ? nowMs : (lastSampleAt !== null ? lastSampleAt + frameMs : frameMs);

    if (lastSampleAt !== null && now < lastSampleAt) {
      return computeEffective().scale;
    }

    // Reject single-frame pause/resume/GC hitches without poisoning EWMA or hold timers.
    if (frameMs > maxSampleMs || (lastSampleAt !== null && now - lastSampleAt > 250)) {
      overSince = null;
      underSince = null;
      lastSampleAt = now;
      return computeEffective().scale;
    }

    lastSampleAt = now;
    if (!enabled) return computeEffective().scale;

    const clampedSample = Math.min(frameMs, targetMs * 4);
    ewmaMs = ewmaMs === null ? clampedSample : ewmaMs * (1 - ewmaAlpha) + clampedSample * ewmaAlpha;

    const overThreshold = targetMs * overBudgetRatio;
    const underThreshold = targetMs * underBudgetRatio;

    if (ewmaMs > overThreshold) {
      underSince = null;
      if (overSince === null) overSince = now;
      const canDrop = ladderIdx + 1 < activeLadder.length && activeLadder[ladderIdx + 1] >= minScale - 1e-9;
      if (canDrop && now - overSince >= downHoldMs && (lastDropAt === -Infinity || now - lastDropAt >= downCooldownMs)) {
        ladderIdx += 1;
        lastDropAt = now;
      }
    } else if (ewmaMs < underThreshold) {
      overSince = null;
      if (underSince === null) underSince = now;
      const canRaise = ladderIdx > 0;
      if (canRaise && now - underSince >= upHoldMs && (lastUpAt === -Infinity || now - lastUpAt >= upCooldownMs)) {
        ladderIdx -= 1;
        lastUpAt = now;
      }
    } else {
      overSince = null;
      underSince = null;
    }

    return computeEffective().scale;
  }

  function setTargetFps(fps) {
    if (!Number.isFinite(fps) || fps <= 0) return;
    targetFps = Math.max(15, Math.min(240, fps));
    targetMs = 1000 / targetFps;
    overSince = null;
    underSince = null;
  }

  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    if (!enabled) {
      ladderIdx = 0;
      overSince = null;
      underSince = null;
    }
  }

  function setMinScale(nextMinScale) {
    if (!Number.isFinite(nextMinScale) || nextMinScale <= 0 || nextMinScale > 1) return;
    minScale = nextMinScale;
    while (ladderIdx > 0 && activeLadder[ladderIdx] < minScale - 1e-9) {
      ladderIdx -= 1;
    }
  }

  function setThermalStatus(status) {
    thermalStatus = Number.isFinite(status) && status > 0 ? Math.floor(status) : 0;
  }

  function setMemoryPressure(level) {
    memoryPressure = Number.isFinite(level) && level > 0 ? Math.floor(level) : 0;
  }

  function reset() {
    ladderIdx = 0;
    ewmaMs = null;
    overSince = null;
    underSince = null;
    lastDropAt = -Infinity;
    lastUpAt = -Infinity;
    lastSampleAt = null;
  }

  function getScale() {
    return computeEffective().scale;
  }

  function getState() {
    const eff = computeEffective();
    return {
      scale: eff.scale,
      rungIndex: activeLadder.indexOf(eff.scale),
      targetFps,
      targetMs,
      ewmaMs: ewmaMs ?? 0,
      enabled,
      minScale,
      thermalStatus,
      memoryPressure,
      shedHeavyPasses: eff.shedHeavyPasses,
      recommendedMaxHz: eff.recommendedMaxHz,
    };
  }

  return {
    sample,
    setTargetFps,
    setEnabled,
    setMinScale,
    setMemoryPressure,
    setThermalStatus,
    reset,
    getScale,
    getState,
  };
}
