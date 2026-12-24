// Pure zero-allocation Match Performance Passport (#10).
// Aggregates frame-time distributions into a fixed Uint32Array histogram (0.1 ms buckets across
// 0..500 ms, zero per-frame dynamic array growth) and computes avg/1%/0.1% low FPS, P95 ms,
// average DRS %, target Hz hold %, gyro Hz, peak thermal status, S+..C grade, and adviceKey.

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const round1 = (value) => Math.round(value * 10) / 10;

const BUCKET_MS = 0.1;
const MAX_VALID_FRAME_MS = 500;
const BUCKET_COUNT = Math.floor(MAX_VALID_FRAME_MS / BUCKET_MS) + 1; // 5001 fixed buckets (~20 KB)

/**
 * Create a fixed-memory Match Performance Passport telemetry collector.
 */
export function createPerfPassport(options = {}) {
  const maxValidFrameMs = Number.isFinite(options.maxValidFrameMs) && options.maxValidFrameMs > 0
    ? Math.min(MAX_VALID_FRAME_MS, options.maxValidFrameMs)
    : MAX_VALID_FRAME_MS;

  const buckets = new Uint32Array(BUCKET_COUNT);
  let frames = 0;
  let totalFrameMs = 0;
  let drsSum = 0;
  let drsCount = 0;
  let targetHzSum = 0;
  let targetHzCount = 0;
  let hzHeldFrames = 0;
  let gyroSum = 0;
  let gyroCount = 0;
  let peakThermal = 0;

  function recordFrame(sample) {
    if (!sample || typeof sample !== 'object') return;
    const { frameMs, drsScale, targetHz, gyroRateHz, thermalStatus } = sample;
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > maxValidFrameMs) return;

    frames += 1;
    totalFrameMs += frameMs;
    const idx = clamp(Math.round(frameMs / BUCKET_MS), 1, BUCKET_COUNT - 1);
    buckets[idx] += 1;

    if (Number.isFinite(drsScale) && drsScale > 0) {
      drsSum += clamp(drsScale, 0.1, 2.0);
      drsCount += 1;
    }

    if (Number.isFinite(targetHz) && targetHz > 0) {
      targetHzSum += targetHz;
      targetHzCount += 1;
      const budgetMs = 1000 / targetHz;
      if (frameMs <= budgetMs * 1.08) {
        hzHeldFrames += 1;
      }
    }

    if (Number.isFinite(gyroRateHz) && gyroRateHz >= 0) {
      gyroSum += gyroRateHz;
      gyroCount += 1;
    }

    if (Number.isFinite(thermalStatus) && thermalStatus >= 0) {
      const level = Math.floor(thermalStatus);
      if (level > peakThermal) peakThermal = level;
    }
  }

  function percentileMs(p) {
    if (frames <= 0) return 0;
    const targetRank = Math.max(1, Math.ceil(frames * p));
    let seen = 0;
    for (let i = 1; i < BUCKET_COUNT; i += 1) {
      const count = buckets[i];
      if (count === 0) continue;
      seen += count;
      if (seen >= targetRank) return i * BUCKET_MS;
    }
    return maxValidFrameMs;
  }

  function worstTailMeanMs(fraction) {
    if (frames <= 0) return 0;
    let remaining = Math.max(1, Math.ceil(frames * fraction));
    let taken = 0;
    let sumMs = 0;
    for (let i = BUCKET_COUNT - 1; i >= 1 && remaining > 0; i -= 1) {
      const count = buckets[i];
      if (count === 0) continue;
      const use = Math.min(count, remaining);
      sumMs += use * (i * BUCKET_MS);
      taken += use;
      remaining -= use;
    }
    return taken > 0 ? sumMs / taken : 0;
  }

  function computeGrade(hzHoldPct, low1Fps, low01Fps, avgDrsPct, avgTargetHz) {
    if (
      hzHoldPct >= 97
      && low1Fps >= avgTargetHz * 0.92
      && low01Fps >= avgTargetHz * 0.80
      && avgDrsPct >= 95
      && peakThermal <= 1
    ) {
      return 'S+';
    }
    if (hzHoldPct >= 92 && low1Fps >= avgTargetHz * 0.80 && peakThermal <= 1) {
      return 'S';
    }
    if (hzHoldPct >= 82 && low1Fps >= avgTargetHz * 0.60 && peakThermal <= 2) {
      return 'A';
    }
    if (hzHoldPct >= 65 && low1Fps >= 35) {
      return 'B';
    }
    return 'C';
  }

  function computeAdviceKey(low1Fps, avgDrsPct, avgTargetHz) {
    if (peakThermal >= 3) return 'passport.advice.thermalSevere';
    if (peakThermal >= 2) return 'passport.advice.thermalModerate';
    if (low1Fps < avgTargetHz * 0.85) return 'passport.advice.lowerQuality';
    if (avgDrsPct < 88) return 'passport.advice.enableDrsBalance';
    return 'passport.advice.optimal';
  }

  function summarize(meta = {}) {
    const quality = typeof meta?.quality === 'string' ? meta.quality : 'auto';
    const deviceTier = typeof meta?.deviceTier === 'string' ? meta.deviceTier : 'unknown';
    const mapId = typeof meta?.mapId === 'string' ? meta.mapId : '';

    if (frames === 0) {
      return {
        frames: 0,
        avgFps: 0,
        low1Fps: 0,
        low01Fps: 0,
        p95Ms: 0,
        avgDrsPct: 100,
        hzHoldPct: 0,
        gyroHz: 0,
        peakThermal: 0,
        grade: 'C',
        adviceKey: 'passport.advice.nodata',
        quality,
        deviceTier,
        mapId,
      };
    }

    const avgMs = totalFrameMs / frames;
    const rawLow1Ms = Math.max(avgMs, worstTailMeanMs(0.01));
    const rawLow01Ms = Math.max(rawLow1Ms, worstTailMeanMs(0.001));
    const p95Ms = percentileMs(0.95);

    const avgFps = 1000 / avgMs;
    const low1Fps = Math.min(avgFps, 1000 / rawLow1Ms);
    const low01Fps = Math.min(low1Fps, 1000 / rawLow01Ms);

    const avgDrsPct = drsCount > 0 ? clamp((drsSum / drsCount) * 100, 0, 100) : 100;
    const avgTargetHz = targetHzCount > 0 ? targetHzSum / targetHzCount : 60;
    const hzHoldPct = targetHzCount > 0 ? clamp((hzHeldFrames / targetHzCount) * 100, 0, 100) : 100;
    const gyroHz = gyroCount > 0 ? gyroSum / gyroCount : 0;

    const grade = computeGrade(hzHoldPct, low1Fps, low01Fps, avgDrsPct, avgTargetHz);
    const adviceKey = computeAdviceKey(low1Fps, avgDrsPct, avgTargetHz);

    const roundedAvg = round1(avgFps);
    const roundedLow1 = Math.min(roundedAvg, round1(low1Fps));
    const roundedLow01 = Math.min(roundedLow1, round1(low01Fps));

    return {
      frames,
      avgFps: roundedAvg,
      low1Fps: roundedLow1,
      low01Fps: roundedLow01,
      p95Ms: round1(p95Ms),
      avgDrsPct: round1(avgDrsPct),
      hzHoldPct: round1(hzHoldPct),
      gyroHz: round1(gyroHz),
      peakThermal,
      grade,
      adviceKey,
      quality,
      deviceTier,
      mapId,
    };
  }

  function reset() {
    buckets.fill(0);
    frames = 0;
    totalFrameMs = 0;
    drsSum = 0;
    drsCount = 0;
    targetHzSum = 0;
    targetHzCount = 0;
    hzHeldFrames = 0;
    gyroSum = 0;
    gyroCount = 0;
    peakThermal = 0;
  }

  return { recordFrame, summarize, reset };
}
