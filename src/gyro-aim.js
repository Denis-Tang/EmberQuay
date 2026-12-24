// Pure deterministic gyroscope aiming pipeline for EmberQuay.
// Converts right-handed device angular velocity (Android SensorManager rad/s or W3C DeviceMotion deg/s)
// into camera yaw/pitch radians with screen-orientation remapping, static zero-bias calibration,
// radial deadzone, spike/hitch clamping, ADS sensitivity scaling, and unconditional zero camera roll.

export const GYRO_MODES = Object.freeze(['off', 'ads', 'always']);

export const GYRO_DEFAULTS = Object.freeze({
  mode: 'always',
  sensitivity: 1.0,
  invertY: false,
  deadzoneRadPerSec: 0.015,
  maxRadPerSec: 12.0,
  maxDtSec: 0.05,
  maxStepRad: 0.45,
  calibrationSamples: 25,
});

const DEG_TO_RAD = Math.PI / 180;
const MIN_SENSITIVITY = 0.2;
const MAX_SENSITIVITY = 3.0;
const ADS_SCALE_DEFAULT = 0.72;
const ADS_SCALE_SNIPER = 0.30;

const cleanZero = (value) => (value === 0 ? 0 : value);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * Normalize a screen rotation angle (degrees) to a canonical cardinal orientation: 0 | 90 | 180 | 270.
 * Non-finite inputs fail closed to 90 (landscape-primary).
 */
export function normalizeScreenAngle(angle) {
  if (typeof angle !== 'number' || !Number.isFinite(angle)) return 90;
  const quadrant = Math.round(angle / 90);
  const normalized = (((quadrant % 4) + 4) % 4) * 90;
  return normalized === 0 ? 0 : normalized;
}

/**
 * Remap right-handed device-frame angular velocity (wx, wy, wz in rad/s) into screen-aligned
 * camera angular velocity rates { yawRate, pitchRate, rollRate } for screen rotation 0/90/180/270.
 * Non-finite rates fail closed to exact zeros.
 */
export function remapGyroAxes(wx, wy, wz, screenAngle = 90) {
  if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wz)) {
    return { yawRate: 0, pitchRate: 0, rollRate: 0 };
  }
  const angle = normalizeScreenAngle(screenAngle);
  if (angle === 0) {
    return { yawRate: cleanZero(wy), pitchRate: cleanZero(wx), rollRate: cleanZero(wz) };
  }
  if (angle === 90) {
    return { yawRate: cleanZero(wx), pitchRate: cleanZero(-wy), rollRate: cleanZero(wz) };
  }
  if (angle === 180) {
    return { yawRate: cleanZero(-wy), pitchRate: cleanZero(-wx), rollRate: cleanZero(wz) };
  }
  return { yawRate: cleanZero(-wx), pitchRate: cleanZero(wy), rollRate: cleanZero(wz) };
}

/**
 * Create a deterministic gyroscope aiming controller.
 */
export function createGyroController(options = {}) {
  const config = {
    mode: GYRO_DEFAULTS.mode,
    sensitivity: GYRO_DEFAULTS.sensitivity,
    invertY: GYRO_DEFAULTS.invertY,
    deadzoneRadPerSec: GYRO_DEFAULTS.deadzoneRadPerSec,
    maxRadPerSec: GYRO_DEFAULTS.maxRadPerSec,
    maxDtSec: GYRO_DEFAULTS.maxDtSec,
    maxStepRad: GYRO_DEFAULTS.maxStepRad,
    calibrationSamples: GYRO_DEFAULTS.calibrationSamples,
  };

  let currentScreenAngle = 90;
  let available = false;
  let source = 'none';
  let sampleCount = 0;
  let lastTimestampNs = null;
  let lastAimingActive = false;

  let pendingYaw = 0;
  let pendingPitch = 0;

  let biasX = 0;
  let biasY = 0;
  let biasZ = 0;

  let calActive = false;
  let calTarget = config.calibrationSamples;
  let calCount = 0;
  let calProgress = 0;
  let calMeanX = 0;
  let calMeanY = 0;
  let calMeanZ = 0;

  function applyConfig(partial) {
    if (!partial || typeof partial !== 'object') return;
    if (partial.mode !== undefined && GYRO_MODES.includes(partial.mode)) {
      if (partial.mode !== config.mode) {
        config.mode = partial.mode;
        pendingYaw = 0;
        pendingPitch = 0;
        lastTimestampNs = null;
      }
    }
    if (partial.sensitivity !== undefined && Number.isFinite(partial.sensitivity)) {
      config.sensitivity = clamp(partial.sensitivity, MIN_SENSITIVITY, MAX_SENSITIVITY);
    }
    if (partial.invertY !== undefined) {
      config.invertY = Boolean(partial.invertY);
    }
    if (partial.deadzoneRadPerSec !== undefined && Number.isFinite(partial.deadzoneRadPerSec)) {
      config.deadzoneRadPerSec = Math.max(0, partial.deadzoneRadPerSec);
    }
    if (partial.maxRadPerSec !== undefined && Number.isFinite(partial.maxRadPerSec) && partial.maxRadPerSec > 0) {
      config.maxRadPerSec = partial.maxRadPerSec;
    }
    if (partial.maxDtSec !== undefined && Number.isFinite(partial.maxDtSec) && partial.maxDtSec > 0) {
      config.maxDtSec = partial.maxDtSec;
    }
    if (partial.maxStepRad !== undefined && Number.isFinite(partial.maxStepRad) && partial.maxStepRad > 0) {
      config.maxStepRad = partial.maxStepRad;
    }
    if (partial.calibrationSamples !== undefined && Number.isFinite(partial.calibrationSamples) && partial.calibrationSamples >= 1) {
      config.calibrationSamples = Math.floor(partial.calibrationSamples);
    }
    if (partial.screenAngle !== undefined) {
      currentScreenAngle = normalizeScreenAngle(partial.screenAngle);
    }
  }

  applyConfig(options);

  function recordCalibrationSample(wx, wy, wz, weight = 1) {
    // Welford online mean keeps constant stationary drift exact to 0 ULP while avoiding sum drift.
    const step = Math.min(Math.max(1, Math.floor(weight)), Math.max(1, calTarget - calCount));
    calCount += step;
    const inv = step / calCount;
    calMeanX += (wx - calMeanX) * inv;
    calMeanY += (wy - calMeanY) * inv;
    calMeanZ += (wz - calMeanZ) * inv;
    calProgress = Math.min(1, calCount / calTarget);
    if (calCount >= calTarget) {
      biasX = cleanZero(calMeanX);
      biasY = cleanZero(calMeanY);
      biasZ = cleanZero(calMeanZ);
      calActive = false;
      calProgress = 1;
    }
  }

  function integrateRate(wx, wy, wz, dtSec, effectiveAngle) {
    if (config.mode === 'off') {
      pendingYaw = 0;
      pendingPitch = 0;
      return;
    }

    const adjWx = wx - biasX;
    const adjWy = wy - biasY;

    // Inline right-handed axis remap matching remapGyroAxes() with zero hot-path object allocation.
    let yawRate;
    let pitchRate;
    if (effectiveAngle === 0) {
      yawRate = adjWy;
      pitchRate = adjWx;
    } else if (effectiveAngle === 90) {
      yawRate = adjWx;
      pitchRate = -adjWy;
    } else if (effectiveAngle === 180) {
      yawRate = -adjWy;
      pitchRate = -adjWx;
    } else {
      yawRate = -adjWx;
      pitchRate = adjWy;
    }

    const deadzone = config.deadzoneRadPerSec;
    const radialMag = Math.hypot(yawRate, pitchRate);
    if (radialMag <= deadzone) {
      yawRate = 0;
      pitchRate = 0;
    } else if (deadzone > 0) {
      const scale = (radialMag - deadzone) / radialMag;
      yawRate *= scale;
      pitchRate *= scale;
    }

    const maxRate = config.maxRadPerSec;
    yawRate = clamp(yawRate, -maxRate, maxRate);
    pitchRate = clamp(pitchRate, -maxRate, maxRate);

    const clampedDt = Math.min(dtSec, config.maxDtSec);
    pendingYaw += yawRate * clampedDt;
    pendingPitch += pitchRate * clampedDt;
  }

  function resolveSampleAngle(screenAngle) {
    if (screenAngle !== undefined && screenAngle !== null) {
      currentScreenAngle = normalizeScreenAngle(screenAngle);
    }
    return currentScreenAngle;
  }

  function setConfig(partial) {
    applyConfig(partial);
  }

  function setScreenAngle(angle) {
    currentScreenAngle = normalizeScreenAngle(angle);
  }

  function startCalibration(sampleCountOverride) {
    calTarget = (Number.isFinite(sampleCountOverride) && sampleCountOverride >= 1)
      ? Math.floor(sampleCountOverride)
      : config.calibrationSamples;
    calActive = true;
    calCount = 0;
    calProgress = 0;
    calMeanX = 0;
    calMeanY = 0;
    calMeanZ = 0;
    pendingYaw = 0;
    pendingPitch = 0;
  }

  function getCalibration() {
    return {
      active: calActive,
      progress: calProgress,
      bias: { wx: biasX, wy: biasY, wz: biasZ },
    };
  }

  function pushNativeSample(wx, wy, wz, timestampNs, screenAngle) {
    if (
      !Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wz)
      || !Number.isFinite(timestampNs) || timestampNs < 0
    ) {
      return;
    }
    if (lastTimestampNs !== null && timestampNs <= lastTimestampNs) {
      return;
    }

    const effectiveAngle = resolveSampleAngle(screenAngle);
    const prevTimestampNs = lastTimestampNs;
    lastTimestampNs = timestampNs;
    available = true;
    source = 'native';
    sampleCount += 1;

    if (calActive) {
      recordCalibrationSample(wx, wy, wz);
      return;
    }
    if (prevTimestampNs === null) {
      return;
    }

    const dtSec = (timestampNs - prevTimestampNs) / 1e9;
    if (!Number.isFinite(dtSec) || !(dtSec > 0)) return;
    integrateRate(wx, wy, wz, dtSec, effectiveAngle);
  }

  function pushNativeDelta(dx, dy, dz, dtSec, count, screenAngle) {
    if (
      !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)
      || !Number.isFinite(dtSec) || dtSec < 0
    ) {
      return false;
    }
    const batchCount = count === undefined
      ? (dtSec > 0 ? 1 : 0)
      : (Number.isFinite(count) ? Math.floor(count) : 0);
    if (batchCount <= 0) {
      return false;
    }

    const effectiveAngle = resolveSampleAngle(screenAngle);
    lastTimestampNs = null;
    available = true;
    source = 'native';
    sampleCount += batchCount;

    if (dtSec === 0) {
      return true;
    }

    const avgWx = dx / dtSec;
    const avgWy = dy / dtSec;
    const avgWz = dz / dtSec;
    if (!Number.isFinite(avgWx) || !Number.isFinite(avgWy) || !Number.isFinite(avgWz)) {
      return false;
    }

    if (calActive) {
      recordCalibrationSample(avgWx, avgWy, avgWz, batchCount);
      return true;
    }

    integrateRate(avgWx, avgWy, avgWz, dtSec, effectiveAngle);
    return true;
  }

  function pushAngularVelocity(wx, wy, wz, dtSec, screenAngle) {
    if (
      !Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wz)
      || !Number.isFinite(dtSec) || !(dtSec > 0)
    ) {
      return;
    }

    const effectiveAngle = resolveSampleAngle(screenAngle);
    available = true;
    source = 'direct';
    sampleCount += 1;

    if (calActive) {
      recordCalibrationSample(wx, wy, wz);
      return;
    }
    integrateRate(wx, wy, wz, dtSec, effectiveAngle);
  }

  function pushDeviceMotion(rotationRate, dtSec, screenAngle) {
    if (!rotationRate || typeof rotationRate !== 'object') return;
    const { beta, gamma, alpha } = rotationRate;
    if (
      !Number.isFinite(beta) || !Number.isFinite(gamma) || !Number.isFinite(alpha)
      || !Number.isFinite(dtSec) || !(dtSec > 0)
    ) {
      return;
    }

    const wx = beta * DEG_TO_RAD;
    const wy = gamma * DEG_TO_RAD;
    const wz = alpha * DEG_TO_RAD;
    const effectiveAngle = resolveSampleAngle(screenAngle);
    available = true;
    source = 'devicemotion';
    sampleCount += 1;

    if (calActive) {
      recordCalibrationSample(wx, wy, wz);
      return;
    }
    integrateRate(wx, wy, wz, dtSec, effectiveAngle);
  }

  function consume(context = {}) {
    const rawYaw = pendingYaw;
    const rawPitch = pendingPitch;
    pendingYaw = 0;
    pendingPitch = 0;

    const aiming = Boolean(context?.aiming);
    const weapon = context?.weapon;
    lastAimingActive = aiming;

    const modeAllows = config.mode === 'always' || (config.mode === 'ads' && aiming);
    if (!modeAllows || calActive) {
      return { yawDelta: 0, pitchDelta: 0, rollDelta: 0, active: false };
    }

    const adsScale = aiming ? (weapon === 'sniper' ? ADS_SCALE_SNIPER : ADS_SCALE_DEFAULT) : 1.0;
    const gain = config.sensitivity * adsScale;
    const maxStep = config.maxStepRad;
    const pitchSign = config.invertY ? -1 : 1;

    const scaledYaw = Number.isFinite(rawYaw) ? clamp(rawYaw * gain, -maxStep, maxStep) : 0;
    const scaledPitch = Number.isFinite(rawPitch) ? clamp(rawPitch * gain * pitchSign, -maxStep, maxStep) : 0;

    return {
      yawDelta: cleanZero(scaledYaw),
      pitchDelta: cleanZero(scaledPitch),
      rollDelta: 0,
      active: available,
    };
  }

  function flush() {
    pendingYaw = 0;
    pendingPitch = 0;
    lastTimestampNs = null;
  }

  function reset() {
    pendingYaw = 0;
    pendingPitch = 0;
    lastTimestampNs = null;
    lastAimingActive = false;
    available = false;
    source = 'none';
    sampleCount = 0;
    biasX = 0;
    biasY = 0;
    biasZ = 0;
    calActive = false;
    calTarget = config.calibrationSamples;
    calCount = 0;
    calProgress = 0;
    calMeanX = 0;
    calMeanY = 0;
    calMeanZ = 0;
  }

  function isAvailable() {
    return available;
  }

  function isCalibrating() {
    return calActive;
  }

  function isActive() {
    const modeAllows = config.mode === 'always' || (config.mode === 'ads' && lastAimingActive);
    return available && !calActive && modeAllows;
  }

  function getStatus() {
    return {
      available,
      source,
      active: isActive(),
      calibrating: calActive,
      mode: config.mode,
      screenAngle: currentScreenAngle,
      sampleCount,
    };
  }

  return {
    setConfig,
    setScreenAngle,
    startCalibration,
    getCalibration,
    pushNativeSample,
    pushNativeDelta,
    pushAngularVelocity,
    pushDeviceMotion,
    consume,
    flush,
    reset,
    getStatus,
    isAvailable,
    isCalibrating,
    isActive,
  };
}
