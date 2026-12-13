import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;

// MERGE-DECISION: main requires full extension halfway through the action
// and fingertip contact through 74%. Share the remap with audio so the
// five beats still coincide at either gameplay duration.
const beats = [[0, 0], [.5, .36], [.75, .61], [1, 1]];
function remap(value, from, to) {
  for (let i = 1; i < beats.length; i++) {
    const a = beats[i - 1], b = beats[i];
    if (value <= b[from]) return mix(a[to], b[to], seg(value, a[from], b[from]));
  }
  return 1;
}
export const kineticProgress = progress => remap(progress, 0, 1);
export const reloadCues = [.15, .375, .59, .71].map(t => remap(t, 1, 0));

function seg(p, a, b) {
  return clamp((p - a) / Math.max(1e-5, b - a), 0, 1);
}

function easeOutCubic(u) {
  const k = 1 - clamp(u, 0, 1);
  return 1 - k * k * k;
}

function easeInPow(u, pow = 2.5) {
  return Math.pow(clamp(u, 0, 1), pow);
}

function easeOutBack(u, s = 1.45) {
  const t = clamp(u, 0, 1) - 1;
  return 1 + (s + 1) * t * t * t + s * t * t;
}

// Analytical second-order damped mechanical collision impulse (sharp velocity jump -> overshoot -> rapid settle).
export function dampedImpulse(p, t0, freq = 42, damp = 15) {
  const dt = p - t0;
  if (dt <= 0) return 0;
  return Math.sin(dt * freq) * Math.exp(-dt * damp);
}

// 5-Beat Kinetic Tactical Reload Evaluator (p in [0, 1]).
// Beat 1 (0.00..0.16): Anticipation dip + snappy High-Workspace cant exposing magwell; left hand grabs magazine.
// Beat 2 (0.15..0.36): Latch break (0.15..0.19) + pull impulse (0.19) + accelerating downward extraction (pow 2.2).
// Beat 3 (0.36..0.49): Low pouch swap arc (magSwapArc -0.35 -> +0.45) differentiating old discard vs fresh insert.
// Beat 4 (0.49..0.59): High-acceleration upward SLAM into magwell (pow 2.7) + strong upward lock impulse (0.59).
// Beat 5 (0.61..0.97): Left-hand bolt-release / charging-handle palm slap (peak 0.71) + crisp whip back to combat aim.
// Preserves EmberQuay's strict invariant: whenever drop > 0, reach === 1 so left palm stays locked to cellPalmContact.
export function evalKineticReload(p, { isBullpup = false, isSniper = false, framing } = {}) {
  const t = clamp(p, 0, 1);
  if (t <= 0) {
    return {
      cant: 0,
      reach: 0,
      drop: 0,
      magSwapArc: 0,
      slapWeight: 0,
      slapStrike: 0,
      rigX: 0,
      rigY: 0,
      rigZ: 0,
      rigPitch: 0,
      rigYaw: 0,
      rigRoll: 0,
      boltKick: 0,
      impulses: { pullImp: 0, slamImp: 0, slapImp: 0, settleImp: 0 },
    };
  }

  // Beat 1: Anticipation dip + snappy High-Workspace cant.
  const antic = Math.sin(Math.PI * seg(t, 0.0, 0.07)) * (1 - seg(t, 0.05, 0.09));
  const cantIn = easeOutBack(seg(t, 0.03, 0.16), 1.45);
  const cantOut = easeOutBack(seg(t, 0.76, 0.97), 1.35);
  const cant = t < 0.76 ? cantIn : (1 - cantOut);

  // Left hand snaps onto magazine (0.02..0.14), stays 100% locked while drop > 0 (0.14..0.61),
  // then releases sharply into Beat 5 bolt-slap and returns cleanly to foregrip/handguard.
  let reach = 0;
  if (t < 0.14) reach = easeOutCubic(seg(t, 0.02, 0.14));
  else if (t <= 0.61) reach = 1;
  else reach = 1 - easeOutCubic(seg(t, 0.61, 0.70));

  // Beats 2-4: Latch break -> accelerating yank -> low swap arc -> high-acceleration slam!
  let drop = 0;
  let magSwapArc = 0;
  if (t >= 0.15 && t < 0.19) {
    drop = 0.07 * easeOutCubic(seg(t, 0.15, 0.19));
  } else if (t >= 0.19 && t < 0.36) {
    drop = mix(0.07, 1.0, easeInPow(seg(t, 0.19, 0.36), 2.2));
    magSwapArc = -0.35 * easeInPow(seg(t, 0.22, 0.36), 1.8);
  } else if (t >= 0.36 && t < 0.49) {
    const u = seg(t, 0.36, 0.49);
    drop = mix(1.0, 0.91, u * u);
    magSwapArc = mix(-0.35, 0.45, easeOutCubic(u));
  } else if (t >= 0.49 && t < 0.59) {
    const u = seg(t, 0.49, 0.59);
    drop = 0.91 * (1 - easeInPow(u, 2.7));
    magSwapArc = 0.45 * (1 - easeOutCubic(u));
  }

  // Beat 5: Left-hand tactical bolt-release / charging-handle palm slap (peaks sharply at 0.71).
  let slapWeight = 0;
  let slapStrike = 0;
  if (t >= 0.61 && t < 0.71) {
    const u = seg(t, 0.61, 0.71);
    slapWeight = easeOutCubic(u);
    slapStrike = -0.35 * Math.sin(Math.PI * seg(t, 0.61, 0.68)) + easeInPow(seg(t, 0.67, 0.71), 2.5);
  } else if (t >= 0.71 && t < 0.88) {
    const u = seg(t, 0.71, 0.88);
    slapWeight = 1 - easeOutCubic(u);
    slapStrike = Math.max(0, 1 - seg(t, 0.71, 0.77));
  }

  // Four damped physical reaction impulses on the weapon rig.
  const pullImp = dampedImpulse(t, 0.19, 34, 15);
  const slamImp = dampedImpulse(t, 0.59, 46, 14);
  const slapImp = dampedImpulse(t, 0.71, 50, 16);
  const settleImp = dampedImpulse(t, 0.90, 32, 18);
  const fetchPoise = Math.sin(Math.PI * seg(t, 0.30, 0.58));

  // Framing is in rig space. Weight damps impacts without shifting the
  // calibrated contact position for the larger hands.
  const heavyScale = isSniper ? 0.88 : 1.0;
  const pose = framing ?? {
    shift: -0.095 * heavyScale,
    lift: (isBullpup ? 0.235 : 0.128) * heavyScale,
    push: isBullpup ? -0.30 : -0.045,
    pitch: (isBullpup ? -0.14 : 0.22) * heavyScale,
    yaw: (isBullpup ? 0.62 : 0.46) * heavyScale,
    roll: (isBullpup ? -0.56 : -0.48) * heavyScale,
  };
  const rigX = pose.shift * cant + (0.026 * slapImp - 0.008 * pullImp) * heavyScale;
  const rigY = pose.lift * cant + (-0.018 * antic - 0.026 * pullImp + 0.042 * slamImp + 0.014 * fetchPoise - 0.010 * settleImp) * heavyScale;
  const rigZ = pose.push * cant - 0.018 * slamImp + 0.016 * pullImp + 0.012 * slapImp;
  const rigPitch = pose.pitch * cant + (-0.055 * antic - 0.095 * pullImp + 0.155 * slamImp + 0.055 * fetchPoise - 0.036 * settleImp) * heavyScale;
  const rigYaw = pose.yaw * cant + (-0.065 * slapImp + 0.032 * slamImp) * heavyScale;
  const rigRoll = pose.roll * cant + (-0.080 * pullImp + 0.135 * slamImp + 0.175 * slapImp - 0.042 * settleImp) * heavyScale;

  const boltKick = Math.max(0, slapImp) * 0.028;

  return {
    cant,
    reach,
    drop,
    magSwapArc,
    slapWeight,
    slapStrike,
    rigX,
    rigY,
    rigZ,
    rigPitch,
    rigYaw,
    rigRoll,
    boltKick,
    impulses: { pullImp, slamImp, slapImp, settleImp },
  };
}
