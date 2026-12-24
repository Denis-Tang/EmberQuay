// Pure DOM/WebGL-free deterministic state machines for EmberQuay Phase 3 Mobile FPS Innovations:
// #1 Gyro Micro-Stabilizer & Sniper Breath-Hold Lock
// #2a/2b Kinetic Wrist-Flick Reload & Empty-Mag Sidearm Snap
// #2c Comfort-Safe Zero-Roll Gyro Peek-Lean
// #4 Tactical Momentum Slide + Slide-Hop
// #5a Sniper Release-to-Fire Quick-Scope + Cancel Zone
// #6 Barrel-Heat & Kill-Streak Overdrive Telemetry
// #12a Tactical Quick-Ping

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const cleanZero = (value) => (value === 0 ? 0 : value);

// ---------------------------------------------------------------------------
// #1 Gyro Micro-Stabilizer & Sniper Breath-Hold Lock
// ---------------------------------------------------------------------------

/**
 * Adaptive velocity-gated gyro micro-tremor stabilizer with automatic/held sniper breath focus.
 * Damps low-velocity hand tremor (>= 50%) when scoped/ADS and steady >= 180 ms (or focusHeld),
 * while passing intentional flicks (> 0.45 rad/s) >= 95% linearly 1:1 with exact +0 rollDelta.
 */
export function createGyroStabilizer(options = {}) {
  const tremorThreshold = Number.isFinite(options.tremorThreshold) && options.tremorThreshold > 0
    ? options.tremorThreshold
    : 0.18;
  const flickThreshold = Number.isFinite(options.flickThreshold) && options.flickThreshold > tremorThreshold
    ? options.flickThreshold
    : 0.45;
  const steadyHoldSec = Number.isFinite(options.steadyHoldMs) && options.steadyHoldMs >= 0
    ? options.steadyHoldMs / 1000
    : 0.18;
  const sniperDamping = Number.isFinite(options.sniperDamping)
    ? clamp(options.sniperDamping, 0.5, 0.85)
    : 0.68;
  const adsDamping = Number.isFinite(options.adsDamping)
    ? clamp(options.adsDamping, 0.5, 0.8)
    : 0.56;

  let steadySec = 0;
  let breathFocus = 0;

  function process(input) {
    if (!input || typeof input !== 'object') {
      return { yawDelta: 0, pitchDelta: 0, rollDelta: 0, breathFocus: cleanZero(breathFocus) };
    }
    const {
      yawDelta,
      pitchDelta,
      dtSec,
      aiming = false,
      weapon = 'rifle',
      focusHeld = false,
      enabled = true,
    } = input;

    if (!Number.isFinite(yawDelta) || !Number.isFinite(pitchDelta) || !Number.isFinite(dtSec) || dtSec <= 0) {
      return { yawDelta: 0, pitchDelta: 0, rollDelta: 0, breathFocus: cleanZero(breathFocus) };
    }

    if (!enabled) {
      steadySec = 0;
      breathFocus = 0;
      return {
        yawDelta: cleanZero(yawDelta),
        pitchDelta: cleanZero(pitchDelta),
        rollDelta: 0,
        breathFocus: 0,
      };
    }

    const dtStep = Math.min(dtSec, 0.1);
    const rate = Math.hypot(yawDelta, pitchDelta) / dtSec;

    if (aiming) {
      if (focusHeld) {
        steadySec = Math.min(steadyHoldSec + 0.5, steadySec + dtStep);
        breathFocus = Math.min(1, breathFocus + dtStep / 0.08);
      } else if (rate <= tremorThreshold) {
        steadySec = Math.min(steadyHoldSec + 1.0, steadySec + dtStep);
        if (steadySec >= steadyHoldSec - 1e-9) {
          breathFocus = Math.min(1, breathFocus + dtStep / 0.18);
        }
      } else if (rate >= flickThreshold) {
        steadySec = 0;
        breathFocus = Math.max(0, breathFocus - dtStep * 6);
      } else {
        steadySec = Math.max(0, steadySec - dtStep * 1.5);
        breathFocus = Math.max(0, breathFocus - dtStep * 2.5);
      }
    } else {
      steadySec = 0;
      breathFocus = Math.max(0, breathFocus - dtStep * 6);
    }

    let velBlend = 1;
    if (rate <= tremorThreshold) {
      velBlend = 0;
    } else if (rate < flickThreshold) {
      const u = (rate - tremorThreshold) / (flickThreshold - tremorThreshold);
      velBlend = u * u * (3 - 2 * u);
    }

    const maxDamping = weapon === 'sniper' ? sniperDamping : adsDamping;
    const effectiveDamp = aiming ? breathFocus * maxDamping * (1 - velBlend) : 0;
    const gain = 1 - effectiveDamp;

    return {
      yawDelta: cleanZero(yawDelta * gain),
      pitchDelta: cleanZero(pitchDelta * gain),
      rollDelta: 0,
      breathFocus: cleanZero(breathFocus),
    };
  }

  function getState() {
    return {
      breathFocus: cleanZero(breathFocus),
      steadyMs: Math.round(steadySec * 1000),
      active: breathFocus > 0.05,
    };
  }

  function reset() {
    steadySec = 0;
    breathFocus = 0;
  }

  return { process, getState, reset };
}

// ---------------------------------------------------------------------------
// #2a/2b Kinetic Wrist-Flick Gesture Recognizer
// ---------------------------------------------------------------------------

/**
 * Recognizes sharp sustained wrist-roll flicks (|rollRate| >= 3.2 rad/s for >= 45 ms) to emit
 * 'reload' or 'quickSidearm', while rejecting gentle aiming tilts, 1 ms glitches, dead/disabled
 * states, and rapid repeat events within a 650 ms refractory cooldown.
 */
export function createKineticGestureRecognizer(options = {}) {
  const thresholdRadPerSec = Number.isFinite(options.thresholdRadPerSec) && options.thresholdRadPerSec > 1.8
    ? options.thresholdRadPerSec
    : 3.2;
  const minDurationSec = Number.isFinite(options.minDurationMs) && options.minDurationMs > 0
    ? options.minDurationMs / 1000
    : 0.045;
  const cooldownMs = Number.isFinite(options.cooldownMs) && options.cooldownMs >= 0
    ? options.cooldownMs
    : 650;
  const doubleFlickWindowMs = Number.isFinite(options.doubleFlickWindowMs) && options.doubleFlickWindowMs > 0
    ? options.doubleFlickWindowMs
    : 450;

  let impulseSec = 0;
  let impulseDir = 0;
  let lastTriggerMs = -Infinity;
  let lastSilentFlickMs = -Infinity;
  let silentSettled = false;
  let lastNowMs = 0;
  let lastGesture = null;

  function sample(input) {
    if (!input || typeof input !== 'object') {
      impulseSec = 0;
      impulseDir = 0;
      return { gesture: null };
    }
    const {
      rollRate,
      dtSec,
      enabled = true,
      magFull = false,
      magEmpty = false,
      alive = true,
      weapon = 'rifle',
      nowMs,
    } = input;

    if (!Number.isFinite(rollRate) || !Number.isFinite(dtSec) || dtSec <= 0 || !Number.isFinite(nowMs)) {
      impulseSec = 0;
      impulseDir = 0;
      return { gesture: null };
    }

    lastNowMs = nowMs;

    if (!enabled || !alive) {
      impulseSec = 0;
      impulseDir = 0;
      return { gesture: null };
    }

    if (lastTriggerMs !== -Infinity && nowMs >= lastTriggerMs && nowMs - lastTriggerMs < cooldownMs) {
      impulseSec = 0;
      impulseDir = 0;
      return { gesture: null };
    }

    const absRate = Math.abs(rollRate);
    if (absRate < 1.0) {
      impulseSec = 0;
      impulseDir = 0;
      silentSettled = true;
      return { gesture: null };
    }

    if (absRate < thresholdRadPerSec) {
      impulseSec = 0;
      impulseDir = 0;
      return { gesture: null };
    }

    const dir = Math.sign(rollRate);
    const stepDt = Math.min(dtSec, 0.035);
    if (dir !== impulseDir) {
      impulseDir = dir;
      impulseSec = stepDt;
    } else {
      impulseSec += stepDt;
    }

    if (impulseSec < minDurationSec - 1e-6) {
      return { gesture: null };
    }

    impulseSec = 0;
    impulseDir = 0;

    let gesture = null;
    if (magEmpty && weapon !== 'pistol' && weapon !== 'knife') {
      gesture = 'quickSidearm';
    } else if (!magFull && !magEmpty && weapon !== 'knife') {
      gesture = 'reload';
    } else if (magEmpty && weapon === 'pistol') {
      gesture = 'reload';
    } else if (
      weapon !== 'pistol'
      && silentSettled
      && lastSilentFlickMs !== -Infinity
      && nowMs >= lastSilentFlickMs
      && nowMs - lastSilentFlickMs <= doubleFlickWindowMs
    ) {
      gesture = 'quickSidearm';
    } else {
      lastSilentFlickMs = nowMs;
      silentSettled = false;
      return { gesture: null };
    }

    lastTriggerMs = nowMs;
    lastSilentFlickMs = -Infinity;
    silentSettled = false;
    lastGesture = gesture;
    return { gesture };
  }

  function getState() {
    const cooldownRemaining = lastTriggerMs === -Infinity
      ? 0
      : Math.max(0, cooldownMs - Math.max(0, lastNowMs - lastTriggerMs));
    return {
      cooldownMs: Math.round(cooldownRemaining),
      activeImpulseMs: Math.round(impulseSec * 1000),
      lastGesture,
    };
  }

  function reset() {
    impulseSec = 0;
    impulseDir = 0;
    lastTriggerMs = -Infinity;
    lastSilentFlickMs = -Infinity;
    silentSettled = false;
    lastNowMs = 0;
    lastGesture = null;
  }

  return { sample, reset, getState };
}

// ---------------------------------------------------------------------------
// #2c Comfort-Safe Zero-Roll Gyro Peek-Lean
// ---------------------------------------------------------------------------

/**
 * Translates gentle sustained device roll while ADS into a smooth horizontal lateral eye offset
 * in [-0.26, 0.26] m validated against canOccupyOffset(), while ALWAYS enforcing cameraRoll === +0.
 */
export function createGyroPeekController(options = {}) {
  const deadzoneRad = Number.isFinite(options.deadzoneRad) && options.deadzoneRad >= 0
    ? options.deadzoneRad
    : 0.14;
  const fullTiltRad = Number.isFinite(options.fullTiltRad) && options.fullTiltRad > deadzoneRad
    ? options.fullTiltRad
    : 0.52;
  const maxOffsetMeters = Number.isFinite(options.maxOffsetMeters) && options.maxOffsetMeters > 0
    ? Math.min(0.26, options.maxOffsetMeters)
    : 0.26;
  const smoothRate = Number.isFinite(options.smoothRate) && options.smoothRate > 0
    ? options.smoothRate
    : 10;
  const returnRate = Number.isFinite(options.returnRate) && options.returnRate > 0
    ? options.returnRate
    : 12;

  let lateralOffset = 0;

  function update(input) {
    if (!input || typeof input !== 'object') {
      return { lateralOffset: cleanZero(lateralOffset), cameraRoll: 0 };
    }
    const {
      rollRad,
      aiming = false,
      alive = true,
      enabled = true,
      dtSec,
      canOccupyOffset,
    } = input;

    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return { lateralOffset: cleanZero(lateralOffset), cameraRoll: 0 };
    }

    let targetOffset = 0;
    if (enabled && alive && aiming && Number.isFinite(rollRad)) {
      const absRoll = Math.abs(rollRad);
      if (absRoll > deadzoneRad) {
        const norm = clamp((absRoll - deadzoneRad) / (fullTiltRad - deadzoneRad), 0, 1);
        targetOffset = Math.sign(rollRad) * norm * maxOffsetMeters;
      }
    }

    const safeDt = Math.min(dtSec, 0.05);
    const rate = targetOffset === 0 ? returnRate : smoothRate;
    const alpha = 1 - Math.exp(-rate * safeDt);
    let nextOffset = lateralOffset + (targetOffset - lateralOffset) * alpha;
    if (targetOffset === 0 && Math.abs(nextOffset) < 1e-4) {
      nextOffset = 0;
    }
    nextOffset = clamp(nextOffset, -maxOffsetMeters, maxOffsetMeters);

    if (typeof canOccupyOffset === 'function' && nextOffset !== 0) {
      if (!canOccupyOffset(nextOffset)) {
        let lo = 0;
        let hi = nextOffset;
        let safe = 0;
        for (let iter = 0; iter < 12; iter += 1) {
          const mid = (lo + hi) * 0.5;
          if (canOccupyOffset(mid)) {
            safe = mid;
            lo = mid;
          } else {
            hi = mid;
          }
        }
        nextOffset = safe;
      }
    }

    lateralOffset = cleanZero(nextOffset);
    return {
      lateralOffset,
      cameraRoll: 0,
    };
  }

  function getState() {
    return {
      lateralOffset: cleanZero(lateralOffset),
      cameraRoll: 0,
      active: lateralOffset !== 0,
    };
  }

  function reset() {
    lateralOffset = 0;
  }

  return { update, reset, getState };
}

// ---------------------------------------------------------------------------
// #4 Tactical Momentum Slide + Slide-Hop
// ---------------------------------------------------------------------------

/**
 * Sprint-to-crouch tactical momentum slide (~0.52 s, 8.4 -> 3.4 m/s, crouchWeight: 1, cameraRoll: +0)
 * with >= 900 ms cooldown and safe mid-slide jump-cancel slideHopBoost in (1.0, 1.18].
 */
export function createTacticalSlideController(options = {}) {
  const minStartSpeed = Number.isFinite(options.minStartSpeed) && options.minStartSpeed > 0
    ? options.minStartSpeed
    : 5.2;
  const durationSec = Number.isFinite(options.durationSec) && options.durationSec > 0
    ? options.durationSec
    : 0.52;
  const startSpeed = Number.isFinite(options.startSpeed) && options.startSpeed > 0
    ? options.startSpeed
    : 8.4;
  const endSpeed = Number.isFinite(options.endSpeed) && options.endSpeed >= 0
    ? Math.min(startSpeed, options.endSpeed)
    : 3.4;
  const cooldownMs = Number.isFinite(options.cooldownMs) && options.cooldownMs >= 0
    ? options.cooldownMs
    : 900;
  const maxHopBoost = Number.isFinite(options.maxHopBoost)
    ? clamp(options.maxHopBoost, 1.02, 1.18)
    : 1.15;

  let active = false;
  let elapsedSec = 0;
  let currentSpeed = 0;
  let slideDirX = 0;
  let slideDirZ = 0;
  let lastStartMs = -Infinity;
  let cooldownUntilMs = -Infinity;

  function endSlide() {
    if (active && Number.isFinite(lastStartMs)) {
      const endMs = lastStartMs + Math.min(elapsedSec, durationSec) * 1000;
      cooldownUntilMs = endMs + cooldownMs;
    }
    active = false;
    elapsedSec = 0;
    currentSpeed = 0;
    slideDirX = 0;
    slideDirZ = 0;
  }

  function tryStart(input) {
    if (!input || typeof input !== 'object') return false;
    const {
      sprinting = false,
      speed,
      grounded = false,
      crouchPressed = false,
      alive = false,
      enabled = true,
      nowMs,
      dirX,
      dirZ,
    } = input;

    if (
      active
      || !enabled
      || !alive
      || !grounded
      || !sprinting
      || !crouchPressed
      || !Number.isFinite(speed)
      || speed < minStartSpeed
      || !Number.isFinite(nowMs)
    ) {
      return false;
    }

    if (lastStartMs !== -Infinity && nowMs >= lastStartMs && nowMs < cooldownUntilMs) {
      return false;
    }

    active = true;
    elapsedSec = 0;
    currentSpeed = startSpeed;
    lastStartMs = nowMs;
    if (Number.isFinite(dirX) && Number.isFinite(dirZ)) {
      const len = Math.hypot(dirX, dirZ);
      if (len > 1e-6) {
        slideDirX = dirX / len;
        slideDirZ = dirZ / len;
      } else {
        slideDirX = 0;
        slideDirZ = 0;
      }
    } else {
      slideDirX = 0;
      slideDirZ = 0;
    }
    return true;
  }

  function step(input) {
    if (!active) {
      return { active: false, speed: 0, crouchWeight: 0, cameraRoll: 0, slideHopBoost: 1, dirX: 0, dirZ: 0 };
    }
    if (!input || typeof input !== 'object') {
      return {
        active: true,
        speed: currentSpeed,
        crouchWeight: 1,
        cameraRoll: 0,
        slideHopBoost: 1,
        dirX: slideDirX,
        dirZ: slideDirZ,
      };
    }

    const {
      dtSec,
      grounded = true,
      jumpPressed = false,
      alive = true,
      moveDirX = 0,
      moveDirZ = 0,
    } = input;

    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return {
        active: true,
        speed: currentSpeed,
        crouchWeight: 1,
        cameraRoll: 0,
        slideHopBoost: 1,
        dirX: slideDirX,
        dirZ: slideDirZ,
      };
    }

    if (slideDirX === 0 && slideDirZ === 0 && Number.isFinite(moveDirX) && Number.isFinite(moveDirZ)) {
      const len = Math.hypot(moveDirX, moveDirZ);
      if (len > 1e-6) {
        slideDirX = moveDirX / len;
        slideDirZ = moveDirZ / len;
      }
    }

    if (!alive || !grounded) {
      endSlide();
      return { active: false, speed: 0, crouchWeight: 0, cameraRoll: 0, slideHopBoost: 1, dirX: 0, dirZ: 0 };
    }

    if (jumpPressed) {
      const remainFrac = clamp(1 - elapsedSec / durationSec, 0, 1);
      const boost = clamp(1 + (maxHopBoost - 1) * (0.4 + 0.6 * remainFrac), 1.01, 1.18);
      const hopDirX = slideDirX;
      const hopDirZ = slideDirZ;
      endSlide();
      return {
        active: false,
        speed: 0,
        crouchWeight: 0,
        cameraRoll: 0,
        slideHopBoost: boost,
        dirX: hopDirX,
        dirZ: hopDirZ,
      };
    }

    elapsedSec += Math.min(dtSec, 0.1);
    if (elapsedSec >= durationSec) {
      endSlide();
      return { active: false, speed: 0, crouchWeight: 0, cameraRoll: 0, slideHopBoost: 1, dirX: 0, dirZ: 0 };
    }

    const progress = clamp(elapsedSec / durationSec, 0, 1);
    currentSpeed = startSpeed + (endSpeed - startSpeed) * Math.pow(progress, 0.85);
    return {
      active: true,
      speed: currentSpeed,
      crouchWeight: 1,
      cameraRoll: 0,
      slideHopBoost: 1,
      dirX: slideDirX,
      dirZ: slideDirZ,
    };
  }

  function cancel() {
    if (active) endSlide();
  }

  function reset() {
    active = false;
    elapsedSec = 0;
    currentSpeed = 0;
    slideDirX = 0;
    slideDirZ = 0;
    lastStartMs = -Infinity;
    cooldownUntilMs = -Infinity;
  }

  function getState() {
    return {
      active,
      speed: active ? currentSpeed : 0,
      crouchWeight: active ? 1 : 0,
      progress: active ? clamp(elapsedSec / durationSec, 0, 1) : 0,
      cameraRoll: 0,
      dirX: slideDirX,
      dirZ: slideDirZ,
    };
  }

  return { tryStart, step, cancel, reset, getState };
}

// ---------------------------------------------------------------------------
// #5a Sniper Release-to-Fire Quick-Scope + Cancel Zone
// ---------------------------------------------------------------------------

/**
 * Sniper quick-scope controller: pressing fire enters ADS scope without firing; releasing inside
 * normal range fires a single shot; dragging >= cancelZoneRadius (>= 72 px) safely aborts on release.
 */
export function createQuickScopeController(options = {}) {
  const defaultCancelRadius = Number.isFinite(options.cancelZoneRadius) && options.cancelZoneRadius > 0
    ? options.cancelZoneRadius
    : 72;

  let scoping = false;
  let inCancelZone = false;
  let originX = 0;
  let originY = 0;
  let lastDragPx = 0;

  function reset() {
    scoping = false;
    inCancelZone = false;
    originX = 0;
    originY = 0;
    lastDragPx = 0;
  }

  function onFireDown(input = {}) {
    const { weapon = 'rifle', enabled = true, alive = true, x = 0, y = 0 } = input ?? {};
    if (!alive) {
      reset();
      return { scoping: false, wantAim: false, fireTap: false, passthrough: false, inCancelZone: false };
    }
    if (!enabled || weapon !== 'sniper') {
      reset();
      return { scoping: false, wantAim: false, fireTap: false, passthrough: true, inCancelZone: false };
    }

    scoping = true;
    inCancelZone = false;
    originX = Number.isFinite(x) ? x : 0;
    originY = Number.isFinite(y) ? y : 0;
    lastDragPx = 0;
    return { scoping: true, wantAim: true, fireTap: false, passthrough: false, inCancelZone: false };
  }

  function onFireMove(input = {}) {
    if (!scoping) {
      return { scoping: false, inCancelZone: false, dragPx: 0 };
    }
    const { x, y, cancelZoneRadius = defaultCancelRadius } = input ?? {};
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { scoping: true, inCancelZone, dragPx: lastDragPx };
    }
    const radius = Number.isFinite(cancelZoneRadius) && cancelZoneRadius > 0
      ? cancelZoneRadius
      : defaultCancelRadius;
    lastDragPx = Math.hypot(x - originX, y - originY);
    inCancelZone = lastDragPx >= radius;
    return { scoping: true, inCancelZone, dragPx: lastDragPx };
  }

  function onFireUp() {
    if (!scoping) {
      inCancelZone = false;
      lastDragPx = 0;
      return { fireTap: false, cancelled: false, scoping: false, wantAim: false };
    }
    const cancelled = inCancelZone;
    scoping = false;
    inCancelZone = false;
    lastDragPx = 0;
    return {
      fireTap: !cancelled,
      cancelled,
      scoping: false,
      wantAim: false,
    };
  }

  function getState() {
    return {
      scoping,
      inCancelZone,
      dragPx: lastDragPx,
    };
  }

  return { onFireDown, onFireMove, onFireUp, reset, getState };
}

// ---------------------------------------------------------------------------
// #6 Barrel-Heat & Kill-Streak Overdrive Telemetry
// ---------------------------------------------------------------------------

const HEAT_INCREMENT = Object.freeze({
  rifle: 0.075,
  sniper: 0.24,
  pistol: 0.11,
  knife: 0,
});

const TAP_RESET_MS = Object.freeze({
  rifle: 240,
  sniper: 650,
  pistol: 210,
  knife: 0,
});

function streakTierFor(streak) {
  if (streak >= 5) return 'unstoppable';
  if (streak === 4) return 'quad';
  if (streak === 3) return 'triple';
  if (streak === 2) return 'double';
  return 'none';
}

/**
 * Tracks normalized barrel heat (0..1), optimal tap-fire reset beat (tapReady), and kill streak
 * tiers ('none' | 'double' | 'triple' | 'quad' | 'unstoppable') with smooth non-flashing cooling.
 */
export function createBarrelHeatTracker(options = {}) {
  const coolRate = Number.isFinite(options.coolRate) && options.coolRate > 0
    ? options.coolRate
    : 0.65;

  let heat = 0;
  let tapReady = true;
  let tapCooldownSec = 0;
  let currentTapResetMs = TAP_RESET_MS.rifle;
  let lastShotMs = -Infinity;
  let streak = 0;
  let lastHeadshot = false;
  let lastKillMs = -Infinity;

  function onShot(input = {}) {
    const { weapon = 'rifle', nowMs } = input ?? {};
    const inc = Object.hasOwn(HEAT_INCREMENT, weapon) ? HEAT_INCREMENT[weapon] : HEAT_INCREMENT.rifle;
    const resetMs = Object.hasOwn(TAP_RESET_MS, weapon) ? TAP_RESET_MS[weapon] : TAP_RESET_MS.rifle;
    if (inc > 0) {
      heat = clamp(heat + inc, 0, 1);
      tapReady = false;
      currentTapResetMs = resetMs;
      tapCooldownSec = resetMs / 1000;
      if (Number.isFinite(nowMs)) lastShotMs = nowMs;
    }
  }

  function onKill(input = {}) {
    const { nowMs, headshot = false } = input ?? {};
    streak += 1;
    lastHeadshot = Boolean(headshot);
    if (Number.isFinite(nowMs)) lastKillMs = nowMs;
  }

  function step(dtSec, nowMs) {
    if (!Number.isFinite(dtSec) || dtSec <= 0) return;
    const safeDt = Math.min(dtSec, 0.2);
    if (heat > 0) {
      heat = Math.max(0, heat * Math.exp(-coolRate * safeDt) - 0.04 * safeDt);
      if (heat < 1e-4) heat = 0;
    }
    if (!tapReady) {
      tapCooldownSec = Math.max(0, tapCooldownSec - safeDt);
      const byClock = Number.isFinite(nowMs) && Number.isFinite(lastShotMs)
        && nowMs >= lastShotMs && (nowMs - lastShotMs) >= currentTapResetMs;
      if (tapCooldownSec <= 0 || byClock) {
        tapCooldownSec = 0;
        tapReady = true;
      }
    }
  }

  function reset() {
    heat = 0;
    tapReady = true;
    tapCooldownSec = 0;
    currentTapResetMs = TAP_RESET_MS.rifle;
    lastShotMs = -Infinity;
    streak = 0;
    lastHeadshot = false;
    lastKillMs = -Infinity;
  }

  function getState() {
    return {
      heat: cleanZero(heat),
      tapReady,
      streak,
      streakTier: streakTierFor(streak),
      lastHeadshot,
      lastKillMs: Number.isFinite(lastKillMs) ? lastKillMs : null,
    };
  }

  return { onShot, onKill, step, reset, getState };
}

// ---------------------------------------------------------------------------
// #12a Tactical Quick-Ping
// ---------------------------------------------------------------------------

/**
 * Tracks up to 3 active world-space tactical pings with whole-meter distances, 6000 ms TTL,
 * smooth lifeRatio decay (1 -> 0), auto-expiry, and strict rejection of non-finite coordinates.
 */
export function createTacticalPingTracker(options = {}) {
  const ttlMs = Number.isFinite(options.ttlMs) && options.ttlMs > 0 ? options.ttlMs : 6000;
  const maxActive = Number.isFinite(options.maxActive) && options.maxActive >= 1
    ? Math.min(3, Math.floor(options.maxActive))
    : 3;

  const pings = [];
  let nextId = 0;

  function prune(nowMs) {
    for (let i = pings.length - 1; i >= 0; i -= 1) {
      const age = nowMs - pings[i].createdAtMs;
      if (age >= ttlMs || age < -1000) {
        pings.splice(i, 1);
      }
    }
  }

  function placePing(input) {
    if (!input || typeof input !== 'object') return null;
    const { x, y, z, distance, kind = 'spot', nowMs } = input;
    if (
      !Number.isFinite(x)
      || !Number.isFinite(y)
      || !Number.isFinite(z)
      || !Number.isFinite(distance)
      || distance < 0
      || !Number.isFinite(nowMs)
    ) {
      return null;
    }

    prune(nowMs);
    const entry = {
      id: ++nextId,
      x,
      y,
      z,
      distance: Math.round(distance),
      kind: kind === 'enemy' ? 'enemy' : 'spot',
      createdAtMs: nowMs,
    };
    pings.push(entry);
    if (pings.length > maxActive) {
      pings.splice(0, pings.length - maxActive);
    }
    return {
      id: entry.id,
      x: entry.x,
      y: entry.y,
      z: entry.z,
      distance: entry.distance,
      kind: entry.kind,
      lifeRatio: 1,
    };
  }

  function getActivePings(nowMs) {
    if (!Number.isFinite(nowMs)) return [];
    prune(nowMs);
    return pings.map((p) => {
      const age = Math.max(0, nowMs - p.createdAtMs);
      const lifeRatio = clamp(1 - age / ttlMs, 0, 1);
      return {
        id: p.id,
        x: p.x,
        y: p.y,
        z: p.z,
        distance: p.distance,
        kind: p.kind,
        lifeRatio,
      };
    });
  }

  function clear() {
    pings.length = 0;
  }

  return { placePing, getActivePings, clear };
}
