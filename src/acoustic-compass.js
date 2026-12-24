// Pure DOM/WebGL-free 360° Acoustic Combat Compass (#3).
// Computes exact Three.js yaw-relative bearings in (-PI, PI] (forward = (-sin(yaw), -cos(yaw)),
// right = (cos(yaw), -sin(yaw)): ahead = 0, right = +PI/2, left = -PI/2, behind = +PI),
// attenuates by distance and occlusion, smoothly decays over TTL, and caps concurrent arcs <= 6.

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export const ACOUSTIC_KINDS = Object.freeze(['footstep', 'gunshot', 'reload']);

const KIND_SPECS = Object.freeze({
  'footstep': Object.freeze({
    ttlMs: 1050,
    distSlope: 0.08,
    baseOpacity: 0.80,
    baseWidth: 0.54,
    priority: 2,
  }),
  'gunshot': Object.freeze({
    ttlMs: 1250,
    distSlope: 0.045,
    baseOpacity: 0.94,
    baseWidth: 0.40,
    priority: 3,
  }),
  'reload': Object.freeze({
    ttlMs: 1150,
    distSlope: 0.09,
    baseOpacity: 0.74,
    baseWidth: 0.48,
    priority: 1,
  }),
});

function normalizeBearing(rad) {
  if (!Number.isFinite(rad)) return 0;
  let angle = rad;
  while (angle <= -Math.PI) angle += Math.PI * 2;
  while (angle > Math.PI) angle -= Math.PI * 2;
  if (angle <= -Math.PI + 1e-12) return Math.PI;
  return angle === 0 ? 0 : angle;
}

function angularDistance(a, b) {
  let diff = a - b;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return Math.abs(diff);
}

/**
 * Create a 360° acoustic threat compass tracker.
 */
export function createAcousticCompass(options = {}) {
  const maxArcs = Number.isFinite(options.maxArcs) && options.maxArcs >= 1
    ? Math.min(6, Math.floor(options.maxArcs))
    : 6;
  const mergeAngleRad = Number.isFinite(options.mergeAngleRad) && options.mergeAngleRad >= 0
    ? options.mergeAngleRad
    : 0.18;

  const events = [];

  function prune(nowMs) {
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const age = nowMs - events[i].createdAtMs;
      if (age >= events[i].ttlMs || age < -1000) {
        events.splice(i, 1);
      }
    }
  }

  function pushEvent(ev) {
    if (!ev || typeof ev !== 'object') return;
    const {
      sourceX,
      sourceZ,
      listenerX,
      listenerZ,
      listenerYaw,
      kind,
      occluded = false,
      distance,
      nowMs,
    } = ev;

    if (typeof kind !== 'string' || !Object.hasOwn(KIND_SPECS, kind)) return;
    if (
      !Number.isFinite(sourceX)
      || !Number.isFinite(sourceZ)
      || !Number.isFinite(listenerX)
      || !Number.isFinite(listenerZ)
      || !Number.isFinite(listenerYaw)
      || !Number.isFinite(nowMs)
    ) {
      return;
    }

    const dx = sourceX - listenerX;
    const dz = sourceZ - listenerZ;
    const dist = distance !== undefined ? distance : Math.hypot(dx, dz);
    if (!Number.isFinite(dist) || dist < 0) return;

    const spec = KIND_SPECS[kind];
    const sinY = Math.sin(listenerYaw);
    const cosY = Math.cos(listenerYaw);
    // Three.js YXZ yaw convention: forward = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw)).
    const rightDot = dx * cosY - dz * sinY;
    const forwardDot = -dx * sinY - dz * cosY;
    const bearingRad = Math.hypot(dx, dz) < 1e-9
      ? 0
      : normalizeBearing(Math.atan2(rightDot, forwardDot));

    const distAtten = clamp(1 / (1 + dist * spec.distSlope), 0.14, 1);
    const occlAtten = occluded ? 0.58 : 1.0;
    const initialOpacity = clamp(spec.baseOpacity * distAtten * occlAtten, 0.08, 1);
    const width = clamp(spec.baseWidth * (occluded ? 1.25 : 1.0) * (1 + Math.min(dist, 30) * 0.008), 0.28, 0.92);

    prune(nowMs);

    // Coalesce near-identical direction + kind bursts instead of stacking flickering duplicates.
    let merged = null;
    for (let i = 0; i < events.length; i += 1) {
      const existing = events[i];
      if (existing.kind === kind && angularDistance(existing.bearingRad, bearingRad) <= mergeAngleRad) {
        merged = existing;
        break;
      }
    }

    if (merged) {
      merged.bearingRad = bearingRad;
      merged.initialOpacity = Math.max(merged.initialOpacity * 0.7, initialOpacity);
      merged.width = width;
      merged.occluded = Boolean(occluded);
      merged.distance = dist;
      merged.createdAtMs = nowMs;
      merged.ttlMs = spec.ttlMs;
      merged.priority = spec.priority;
    } else {
      events.push({
        bearingRad,
        kind,
        initialOpacity,
        width,
        occluded: Boolean(occluded),
        distance: dist,
        createdAtMs: nowMs,
        ttlMs: spec.ttlMs,
        priority: spec.priority,
      });
    }

    if (events.length > maxArcs) {
      events.sort((a, b) => {
        const lifeA = clamp(1 - Math.max(0, nowMs - a.createdAtMs) / a.ttlMs, 0, 1);
        const lifeB = clamp(1 - Math.max(0, nowMs - b.createdAtMs) / b.ttlMs, 0, 1);
        const scoreA = a.initialOpacity * lifeA * (0.7 + 0.3 * a.priority);
        const scoreB = b.initialOpacity * lifeB * (0.7 + 0.3 * b.priority);
        return scoreB - scoreA;
      });
      events.length = maxArcs;
    }
  }

  function getArcs(nowMs) {
    if (!Number.isFinite(nowMs)) return [];
    prune(nowMs);
    const out = [];
    const limit = Math.min(events.length, maxArcs);
    for (let i = 0; i < limit; i += 1) {
      const ev = events[i];
      const age = Math.max(0, nowMs - ev.createdAtMs);
      const lifeRatio = clamp(1 - age / ev.ttlMs, 0, 1);
      if (lifeRatio <= 0) continue;
      const opacity = clamp(ev.initialOpacity * Math.pow(lifeRatio, 1.15), 0, 1);
      out.push({
        bearingRad: ev.bearingRad,
        kind: ev.kind,
        opacity,
        width: ev.width,
        occluded: ev.occluded,
        distance: ev.distance,
        lifeRatio,
      });
    }
    return out;
  }

  function clear() {
    events.length = 0;
  }

  return { pushEvent, getArcs, clear };
}
