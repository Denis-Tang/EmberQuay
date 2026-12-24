import * as THREE from 'three';
import {
  createBladeTrail,
  plateGeometry,
} from './weapon-fx.js';
import {
  craftFinish,
  focalLightMaterial,
} from './weapon-craft.js';
import { createArticulatedHand, HAND_POSES, lerpHandPose } from './viewmodel-hands.js';
import { DEFAULT_STYLES } from './viewmodel-styles.js';
import { computeViewmodelFraming } from './adaptive-viewport.js';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;

export const KNIFE_DRAW_TIME = 0.42;
export const KNIFE_LIGHT_CADENCE = 0.42;
export const KNIFE_HEAVY_CADENCE = 0.72;
export const KNIFE_HEAVY_HIT_DELAY = 0.72 * 0.32;
export const KNIFE_LIGHT_HIT_DELAY = 0.42 * 0.29;

const DRAW_VISUAL_TIME = 0.62;
const STRIKE_SUBSTEPS = 3;

// Camera-space offsets and local rotations. Time is in seconds. The two fast
// accents share the same glove socket as the longer, stationary final pose.
const INSPECT_TRACK = [
  // t      x       y       z    turn  tilt   roll   blade   fan  open
  [0.00,  .000,  .000,  .000,  .00,  .00,   .00,  .00,  .00, .00],
  [0.06, -.007, -.014, -.009,  .06, -.05,  -.06, -.06, -.03, .10],
  [0.18, -.053,  .068,  .026,  .95,  .03,  -.76, -.31,  .32, .74],
  [0.29, -.009,  .089, -.070, 1.00, -.04,  1.05, -.22,  .04, .99],
  [0.40, -.021,  .047,  .001,  .80,  .18,  -.08, -.65,  .31, .63],
  [0.53, -.063,  .038, -.046,  .77,  .26, -3.16, -.09, -.29, .65],
  [0.67,  .013,  .091, -.083, 1.00, -.12,  1.25 - TAU, -.25,  .12, .98],
  [0.79, -.029,  .051, -.006,  .82,  .12,  -.13 - TAU, -.64,  .31, .61],
  [0.92, -.070,  .037, -.046,  .77,  .24, -3.17 - TAU, -.10, -.31, .64],
  [1.04,  .009,  .074, -.079, 1.00, -.09,  1.29 - 2 * TAU, -.27,  .13, .96],
  [1.17, -.054,  .012,  .004,  .93,  .14,  -.20 - 2 * TAU, -.58,  .22, .75],
  [1.30, -.095, -.005, -.021,  .77, -.02,  -.81 - 2 * TAU, -.16,  .02, .38],
  [1.51, -.068,  .065,  .060, 1.00,  .06,  -.14 - 2 * TAU, -.70,  .24, .97],
  [1.68, -.062,  .061,  .067, 1.00,  .00,   -2 * TAU, -.72,  .31, 1.0],
];
const INSPECT_REVEAL_TIME = INSPECT_TRACK.at(-1)[0];
const DISPLAY_POSE = {
  Index:  { mcp: .80, pip: 1.81, dip: .72, splay:  .53 },
  Middle: { mcp: .26, pip: .32, dip: .20, splay:  .02 },
  Ring:   { mcp: .24, pip: .44, dip: .34, splay: -.04 },
  Pinky:  { mcp: .18, pip: .45, dip: .45, splay: -.12 },
  Thumb:  { cmcX: .84, cmcY: .00, cmcZ: -.20, mcpOpp: -2.95, mcp: .45, ip: .24 },
};
const TRANSITION_POSE = {
  Index:  { mcp: .79, pip: 1.99, dip: .60, splay:  .53 },
  Middle: { mcp: .02, pip: .20, dip: .12, splay:  .02 },
  Ring:   { mcp: .04, pip: .22, dip: .14, splay: -.08 },
  Pinky:  { mcp: .06, pip: .30, dip: .22, splay: -.18 },
  Thumb:  { cmcX: 1.06, cmcY: .00, cmcZ: -.16, mcpOpp: -3.12, mcp: .74, ip: .31 },
};
const BASE_FOV = 64;

// Monotone cubic Hermite spline sampler for animation tracks.
function sampleTrack(track, time, out) {
  let i = 1;
  while (i < track.length - 1 && time > track[i][0]) i++;
  const a = track[i - 1];
  const b = track[i];
  const before = track[i - 2];
  const after = track[i + 1];
  const duration = Math.max(1e-6, b[0] - a[0]);
  const t = clamp((time - a[0]) / duration, 0, 1);
  const tt = t * t;
  const ttt = tt * t;
  const tangent = (p, q) => (p * q > 0 ? (2 * p * q) / (p + q) : 0);
  for (let j = 1; j < a.length; j++) {
    const v = (b[j] - a[j]) / duration;
    const va = before ? tangent(v, (a[j] - before[j]) / Math.max(1e-6, a[0] - before[0])) : 0;
    const vb = after ? tangent(v, (after[j] - b[j]) / Math.max(1e-6, after[0] - b[0])) : 0;
    out[j - 1] =
      (2 * ttt - 3 * tt + 1) * a[j] +
      (ttt - 2 * tt + t) * duration * va +
      (-2 * ttt + 3 * tt) * b[j] +
      (ttt - tt) * duration * vb;
  }
}

// [t, dx, dy, dz, wristPitch, wristYaw, wristRoll, hubSpinZ, hubTiltX, bladeAngle, biteAngle, openGrip, extRollover]
const DRAW_TRACK = [
  [0.00,  0.12, -0.28,  0.12,  0.44,  0.38, -0.68,  0.00,  0.00, -3.14,  3.14, 1.00, 1.00],
  [0.12,  0.05, -0.08,  0.04,  0.22,  0.26, -0.46, -0.56, -0.14, -2.05,  2.95, 1.00, 1.00],
  [0.26, -0.03,  0.05, -0.04, -0.20, -0.16,  0.22, -1.98, -0.22, -0.45,  2.55, 1.00, 1.00],
  [0.44, -0.05,  0.08, -0.06, -0.26, -0.30,  0.50, -3.60, -0.10,  0.26,  1.45, 1.00, 1.00],
  [0.62,  0.02,  0.01, -0.01,  0.12, -0.08,  0.22, -5.58,  0.05,  0.06,  0.22, 0.92, 0.88],
  [0.74,  0.012,-0.014, 0.004, 0.16,  0.04, -0.08, -6.28,  0.02, -0.02,  0.02, 0.30, 0.22],
  [0.83,  0.006,-0.010, 0.006, 0.10,  0.02, -0.04, -6.28,  0.00,  0.01, -0.01, 0.00, 0.00],
  [0.91, -0.003, 0.005,-0.003,-0.02, -0.01,  0.02, -6.28,  0.00,  0.00,  0.00, 0.00, 0.00],
  [1.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, -6.28,  0.00,  0.00,  0.00, 0.00, 0.00],
];

// Normalized time, camera-space translation, YXZ rotation (pitch, yaw, roll),
// support hand, glove tension, trail, camera. Both arcs reach furthest into
// the scene at the match's light contact time, then sweep across and return.
const SLASH_A = [
  [0.000,  .000,  .000,  .000,  .00,  .00,  .00,  .00,  .00,  .00,  .00],
  // High left to low right. Keep the edge trailing the wrist on the way back.
  [0.080, -.205,  .192,  .016, -.21,  .08,  .08, -.52,  .12,  .00, -.10],
  [0.145, -.415,  .330,  .002, -.10,  .02, -.11,-1.03,  .41,  .00, -.11],
  [0.170, -.424,  .332, -.023, -.09,  .01, -.14,-1.07,  .58,  .01, -.08],
  [0.226, -.251,  .273, -.215, -.10, -.04, -.12, -.94,  .85,  .30,  .21],
  [0.290,  .010,  .112, -.391, -.12, -.10, -.08, -.53, 1.00,  .74,  .57],
  [0.380,  .288, -.034, -.332, -.12, -.43, -.14,  .22,  .92,  .68,  .49],
  [0.500,  .304, -.124, -.222, -.10, -.52, -.20,  .56,  .61,  .32,  .20],
  [0.610,  .245, -.098, -.184, -.09, -.43, -.29,  .55,  .36,  .04,  .06],
  [0.720,  .162, -.049, -.094, -.05, -.33, -.46,  .38,  .17,  .00, -.04],
  [0.850,  .021,  .006, -.006,  .02, -.19, -.42,  .09,  .04,  .00, -.02],
  [0.935, -.007,  .003,  .000,  .01,  .02, -.04, -.03,  .00,  .00,  .01],
  [1.000,  .000,  .000,  .000,  .00,  .00,  .00,  .00,  .00,  .00,  .00],
];

const SLASH_B = [
  [0.000,  .000,  .000,  .000,  .00,  .00,  .00,  .00,  .00,  .00,  .00],
  // Turn the point outward, cut a shallow arch, then recover under the arc.
  [0.085,  .065,  .025, -.025, -.28,-1.26,  .19,  .44,  .13,  .00, -.09],
  [0.145,  .178,  .040, -.040, -.36,-1.90,  .24,  .79,  .44,  .00, -.11],
  [0.180,  .182,  .050, -.058, -.36,-1.95,  .22,  .77,  .59,  .01, -.08],
  [0.226,  .090,  .121, -.245, -.26,-1.86,  .12,  .12,  .85,  .30,  .21],
  [0.290, -.181,  .166, -.405, -.15,-1.10,  .05, -.64, 1.00,  .78,  .56],
  [0.380, -.463,  .117, -.355, -.21, -.32,  .14,-1.01,  .90,  .67,  .46],
  [0.500, -.617,  .044, -.266, -.26,  .19,  .26, -.94,  .67,  .34,  .18],
  [0.610, -.531, -.032, -.230, -.32,  .23,  .28, -.81,  .38,  .07,  .05],
  [0.730, -.264, -.071, -.125, -.27,  .08,  .08, -.63,  .13,  .00, -.05],
  [0.850, -.019, -.015, -.018, -.04, -.22, -.47, -.18,  .03,  .00, -.02],
  [0.935,  .003,  .007, -.002,  .02, -.05, -.15,  .03,  .00,  .00,  .01],
  [1.000,  .000,  .000,  .000,  .00,  .00,  .00,  .00,  .00,  .00,  .00],
];

// Turn the locked knife into an icepick grip before lifting it. Keep that grip
// through the downward strike and hold; only then roll back into ready.
// [t, x, y, z, pitch, yaw, roll, grip, leftSwing, reverse, trail, camera, flash]
const HEAVY_THRUST = [
  [0.000,  .000,  .000,  .000,  .00,  .00,  .00,  .00,  .00,  .00,  .00,  .00,  .00],
  [0.063, -.049,  .068, -.090,  .06,  .99, -.09,  .05,  .45,  .45,  .00, -.19,  .00],
  [0.122,  .012,  .151, -.065,  .85, 2.48, -.08,  .16,  .83,  .96,  .00, -.32,  .00],
  [0.177,  .059,  .290,  .014, 1.76, 2.58, -.11,  .36, 1.04, 1.00,  .00, -.38,  .00],
  [0.222,  .061,  .293,  .014, 1.76, 2.58, -.11,  .57,  .95, 1.00,  .03, -.32,  .00],
  [0.262,  .046,  .232, -.179,  .80, 2.73, -.20,  .83, -.15, 1.00,  .23,  .25,  .00],
  [0.320,  .005,  .112, -.426,  .03, 2.84, -.34, 1.00,-1.26, 1.00,  .59, 1.12,  .83],
  [0.360, -.020,  .081, -.440,  .03, 2.84, -.36, 1.00,-1.29, 1.00,  .21, 1.05,  .38],
  [0.412, -.024,  .087, -.422,  .03, 2.84, -.34,  .93,-1.16, 1.00,  .01,  .91,  .03],
  [0.560, -.039,  .078, -.395,  .03, 2.84, -.32,  .85,-1.08, 1.00,  .00,  .32,  .00],
  [0.640, -.031,  .062, -.245,  .06, 2.62, -.20,  .46, -.82,  .98,  .00,  .06,  .00],
  [0.738, -.045,  .068, -.105,  .06, 1.33, -.09,  .06, -.27,  .52,  .00, -.09,  .00],
  [0.820,  .026,  .031,  .015,  .04, -.13, -.61,  .00,  .07,  .00,  .00, -.05,  .00],
  [0.890, -.002, -.013, -.007,  .01,  .04,  .02,  .00, -.09,  .00,  .00,  .01,  .00],
  [1.000,  .000,  .000,  .000,  .00,  .00,  .00,  .00,  .00,  .00,  .00,  .00,  .00],
];

// Sculpted multi-bevel slimmed CS2/Benchmade balisong blade geometry (~24% slimmer, longer tapered clip-point).
function buildBladeGeometry(style) {
  let rows;
  if (style === 'luminous') {
    rows = [
      [-0.014, -0.0120, -0.0102,  0.0000,  0.0068,  0.0112, 0.0122, 0.0038],
      [ 0.014, -0.0132, -0.0094,  0.0000,  0.0068,  0.0110, 0.0124, 0.0042],
      [ 0.050, -0.0142, -0.0085,  0.0008,  0.0070,  0.0114, 0.0124, 0.0040],
      [ 0.094, -0.0154, -0.0084,  0.0016,  0.0076,  0.0120, 0.0130, 0.0038],
      [ 0.132, -0.0132, -0.0068,  0.0030,  0.0088,  0.0132, 0.0140, 0.0033],
      [ 0.164, -0.0058, -0.0014,  0.0060,  0.0108,  0.0136, 0.0144, 0.0024],
      [ 0.186,  0.0036,  0.0058,  0.0100,  0.0120,  0.0136, 0.0142, 0.0012],
      [ 0.204,  0.0126,  0.0126,  0.0126,  0.0126,  0.0126, 0.0126, 0.0000],
    ];
  } else if (style === 'shadow') {
    rows = [
      [-0.014, -0.0126, -0.0106,  0.0000,  0.0062,  0.0112, 0.0126, 0.0039],
      [ 0.018, -0.0126, -0.0088,  0.0000,  0.0064,  0.0112, 0.0126, 0.0043],
      [ 0.056, -0.0112, -0.0072,  0.0008,  0.0070,  0.0116, 0.0130, 0.0041],
      [ 0.100, -0.0168, -0.0098,  0.0016,  0.0076,  0.0122, 0.0136, 0.0038],
      [ 0.138, -0.0172, -0.0096,  0.0030,  0.0088,  0.0132, 0.0140, 0.0032],
      [ 0.170, -0.0100, -0.0044,  0.0054,  0.0102,  0.0132, 0.0140, 0.0022],
      [ 0.192,  0.0008,  0.0038,  0.0088,  0.0114,  0.0130, 0.0136, 0.0010],
      [ 0.210,  0.0114,  0.0114,  0.0114,  0.0114,  0.0114, 0.0114, 0.0000],
    ];
  } else {
    rows = [
      [-0.014, -0.0118, -0.0100,  0.0000,  0.0062,  0.0110, 0.0120, 0.0038],
      [ 0.016, -0.0126, -0.0092,  0.0008,  0.0068,  0.0110, 0.0122, 0.0041],
      [ 0.054, -0.0138, -0.0086,  0.0014,  0.0070,  0.0112, 0.0124, 0.0039],
      [ 0.098, -0.0148, -0.0090,  0.0022,  0.0076,  0.0116, 0.0128, 0.0036],
      [ 0.136, -0.0126, -0.0074,  0.0036,  0.0088,  0.0126, 0.0134, 0.0030],
      [ 0.168, -0.0052, -0.0016,  0.0060,  0.0102,  0.0130, 0.0138, 0.0021],
      [ 0.188,  0.0044,  0.0064,  0.0098,  0.0114,  0.0130, 0.0136, 0.0010],
      [ 0.204,  0.0126,  0.0126,  0.0126,  0.0126,  0.0126, 0.0126, 0.0000],
    ];
  }

  const thickness = [0.04, 0.56, 1.0, 0.72, 0.84, 0.28];
  const point = (r, k, side) => [r[k + 1], r[0], side * r[7] * thickness[k]];
  const yMin = rows[0][0];
  const ySpan = Math.max(1e-5, rows[rows.length - 1][0] - yMin);
  const vOf = (r) => clamp((r[0] - yMin) / ySpan, 0, 1);

  // Build each bevel strip as an indexed lengthwise-smooth mesh while keeping razor-sharp
  // hard creases between adjacent bevel zones (0=edge bevel, 1=primary grind, 2=fuller groove, 3=spine).
  const groups = Array.from({ length: 4 }, () => ({ pos: [], uv: [], idx: [] }));

  function pushIndexedStrip(bucket, fnA, fnB, rev, uA = 0, uB = 1, uTip = 0.5) {
    const n = rows.length;
    const base = bucket.pos.length / 3;
    for (let i = 0; i < n - 1; i++) {
      const v = vOf(rows[i]);
      const a = fnA(rows[i]);
      const b = fnB(rows[i]);
      bucket.pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      bucket.uv.push(uA, v, uB, v);
    }
    // Single shared vertex at the needle tip avoids degenerate zero-area tip normals.
    const tip = fnA(rows[n - 1]);
    const tipIdx = bucket.pos.length / 3;
    bucket.pos.push(tip[0], tip[1], tip[2]);
    bucket.uv.push(uTip, 1);

    for (let i = 0; i < n - 2; i++) {
      const a0 = base + i * 2;
      const b0 = a0 + 1;
      const a1 = a0 + 2;
      const b1 = a0 + 3;
      if (rev) bucket.idx.push(a0, b1, b0, a0, a1, b1);
      else bucket.idx.push(a0, b0, b1, a0, b1, a1);
    }
    const lastA = base + (n - 2) * 2;
    const lastB = lastA + 1;
    if (rev) bucket.idx.push(lastA, tipIdx, lastB);
    else bucket.idx.push(lastA, lastB, tipIdx);
  }

  const slotFor = [0, 1, 1, 2, 3];
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const uTip = k === 0 ? 0 : 0.5;
      pushIndexedStrip(
        groups[slotFor[k]],
        (r) => point(r, k, side),
        (r) => point(r, k + 1, side),
        side < 0,
        0,
        1,
        uTip,
      );
    }
  }
  // Razor edge seam (both vertices sit on u=0 cutting edge) and spine crest.
  pushIndexedStrip(groups[0], (r) => point(r, 0, 1), (r) => point(r, 0, -1), true, 0, 0, 0);
  pushIndexedStrip(groups[3], (r) => point(r, 5, 1), (r) => point(r, 5, -1), false, 0, 1, 0.5);

  return {
    rows,
    geometries: groups.map(({ pos, uv, idx }) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    }),
  };
}

// Bespoke AAA blade metallurgy shader: anisotropic satin grind / crystalline steel / acid-etched
// Damascus relief, crisp bevel-ridge catch light, and optional recessed fuller or razor-edge inlay.
function craftBladeFinish(clock, color, roughness, metalness, {
  surface = 1,
  strength = 0.24,
  bump = 0.26,
  clearcoat = 0.48,
  clearcoatRoughness = 0.10,
  reflection = 0.96,
  edgePop = 0.34,
  rimTint = 0x9ce2ff,
  warmTint = 0xffcfa0,
  sheenA = 0xdff4ff,
  sheenB = 0x8cc8e8,
  sheenGain = 0.16,
  speed = 1.15,
  glowMode = 0, // 0=pure metal, 1=razor cutting edge hairline, 2=recessed fuller groove inlay
  glowCore = 0xffffff,
  glowEdge = 0x26e6ff,
  glowIntensity = 0,
  segFreq = 0,
  segDuty = 0.62,
} = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    clearcoat,
    clearcoatRoughness,
  });
  mat.customProgramCacheKey = () => 'eq-knife-blade-v2';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.eqClock = clock;
    shader.uniforms.eqGlowEnabled = { value: 1 };
    shader.uniforms.eqSurf = { value: new THREE.Vector4(surface, strength, reflection, bump) };
    shader.uniforms.eqBladeCfg = { value: new THREE.Vector4(edgePop, sheenGain, speed, 0) };
    shader.uniforms.eqGlowCfg = { value: new THREE.Vector4(glowMode, glowIntensity, segFreq, segDuty) };
    shader.uniforms.eqRim = { value: new THREE.Color(rimTint) };
    shader.uniforms.eqWarm = { value: new THREE.Color(warmTint) };
    shader.uniforms.eqSheenA = { value: new THREE.Color(sheenA) };
    shader.uniforms.eqSheenB = { value: new THREE.Color(sheenB) };
    shader.uniforms.eqGlowCore = { value: new THREE.Color(glowCore) };
    shader.uniforms.eqGlowEdge = { value: new THREE.Color(glowEdge) };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 eqLocalPos;\nvarying vec3 eqLocalNrm;\nvarying vec2 eqBladeUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\neqLocalPos = position;\neqLocalNrm = normal;\neqBladeUv = uv;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 eqLocalPos;
        varying vec3 eqLocalNrm;
        varying vec2 eqBladeUv;
        uniform float eqClock, eqGlowEnabled;
        uniform vec4 eqSurf, eqBladeCfg, eqGlowCfg;
        uniform vec3 eqRim, eqWarm, eqSheenA, eqSheenB, eqGlowCore, eqGlowEdge;

        float eqKHash(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float eqKNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(eqKHash(i), eqKHash(i + vec3(1, 0, 0)), f.x),
                mix(eqKHash(i + vec3(0, 1, 0)), eqKHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(eqKHash(i + vec3(0, 0, 1)), eqKHash(i + vec3(1, 0, 1)), f.x),
                mix(eqKHash(i + vec3(0, 1, 1)), eqKHash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z
          );
        }

        vec2 eqBladeEval() {
          vec3 p = eqLocalPos;
          float mode = eqSurf.x;
          if (mode > 3.5) {
            // Fine hand-forged acid-etched Damascus steel: silky folded wave bands + crisp etching contrast.
            float warp1 = eqKNoise(p * 68.0 + vec3(1.7, 0.0, 2.3)) * 2.1;
            float warp2 = sin(p.x * 290.0 + p.y * 44.0 + warp1 * 2.8) * 1.65;
            float phase = p.y * 285.0 + warp2 + sin(p.x * 135.0 - p.y * 85.0) * 1.25;
            float aa = 1.0 - smoothstep(0.65, 2.2, fwidth(phase));
            float ridge = smoothstep(-0.42, 0.48, sin(phase)) * 2.0 - 1.0;
            float fine = sin(phase * 2.0 + 1.1) * 0.22;
            float pat = (ridge * 0.68 + fine) * aa;
            return vec2(pat, ridge * 0.72 * aa);
          }
          if (mode > 1.5) {
            // Ultra-fine longitudinal mirror-satin titanium polish.
            float line = 3400.0 * (p.x * 0.94 + p.y * 0.12) + eqKNoise(p * 260.0) * 1.4;
            float aa = 1.0 - smoothstep(0.55, 1.9, fwidth(line));
            float micro = (eqKNoise(p * 780.0) - 0.5) * 0.14;
            float brush = sin(line) * aa * 0.18 + micro;
            return vec2(brush, brush * 0.45);
          }
          // Fine CNC hollow-ground satin M390 powder steel (hairline cross-blade grind grain).
          float grind = 3650.0 * (p.y * 0.96 + p.x * 0.22) + eqKNoise(p * 280.0) * 1.5;
          float aa = 1.0 - smoothstep(0.55, 1.9, fwidth(grind));
          float micro = (eqKNoise(p * 820.0) - 0.5) * 0.16;
          float s = sin(grind) * aa * 0.22 + micro;
          return vec2(s, s * 0.45);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 eqBEval = eqBladeEval();
        float eqBPat = eqBEval.x * eqSurf.y;
        float eqBBump = eqBEval.y;
        vec3 eqBN = normalize(eqLocalNrm);
        float eqBEdge = clamp(length(fwidth(eqBN)) * 2.3, 0.0, 1.0);
        // Darken recessed CNC fuller channel shoulders so inlaid groove light pops cleanly.
        float eqRecess = (eqGlowCfg.x > 1.5)
          ? (1.0 - 0.58 * smoothstep(0.48, 0.26, abs(eqBladeUv.x - 0.50)) * smoothstep(0.08, 0.14, eqBladeUv.y) * (1.0 - smoothstep(0.76, 0.83, eqBladeUv.y)))
          : 1.0;
        diffuseColor.rgb = diffuseColor.rgb * (1.0 + eqBPat) * eqRecess + diffuseColor.rgb * (eqBEdge * eqBladeCfg.x * 0.32);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 eqBRN = normalize(eqLocalNrm);
        float eqBREdge = clamp(length(fwidth(eqBRN)) * 2.3, 0.0, 1.0);
        float eqDamascusRough = (eqSurf.x > 3.5) ? (-eqBBump * 0.15) : (-eqBPat * 0.24);
        roughnessFactor = clamp(roughnessFactor + eqDamascusRough - eqBREdge * eqBladeCfg.x * 0.14, 0.06, 0.92);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (eqSurf.w > 0.001) {
          vec3 eqPdx = dFdx(vViewPosition);
          vec3 eqPdy = dFdy(vViewPosition);
          float eqHdx = dFdx(eqBBump);
          float eqHdy = dFdy(eqBBump);
          vec3 eqR1 = cross(eqPdy, normal);
          vec3 eqR2 = cross(normal, eqPdx);
          float eqDet = dot(eqPdx, eqR1);
          if (abs(eqDet) > 1e-10) {
            vec3 eqGrad = sign(eqDet) * (eqHdx * eqR1 + eqHdy * eqR2);
            normal = normalize(abs(eqDet) * normal - (eqSurf.w * 0.00050) * eqGrad);
          }
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 eqRefl = reflect(-geometryViewDir, geometryNormal);
        float eqNdotV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
        float eqFresnel = pow(1.0 - eqNdotV, 2.8);
        float eqRidgePop = clamp(length(fwidth(normalize(eqLocalNrm))) * 2.4, 0.0, 1.0);
        float eqSoftTop = exp(-pow((dot(eqRefl, normalize(vec3(0.24, 0.80, 0.54))) - 0.34) * 3.4, 2.0));
        float eqSoftFlank = exp(-pow((dot(eqRefl, normalize(vec3(-0.70, 0.38, 0.60))) - 0.24) * 3.0, 2.0));
        float eqRimCool = pow(max(0.0, dot(eqRefl, normalize(vec3(-0.82, 0.28, 0.50)))), 5.5);
        float eqRimWarm = pow(max(0.0, dot(eqRefl, normalize(vec3(0.76, -0.16, 0.63)))), 4.8);
        vec3 eqStudio = vec3(0.18, 0.22, 0.28)
          + eqSoftTop * vec3(1.0, 0.99, 0.97) * 0.98
          + eqSoftFlank * mix(vec3(0.76, 0.84, 0.92), eqRim, 0.34) * 0.68
          + eqRimCool * eqRim * 0.65
          + eqRimWarm * eqWarm * 0.42;
        float eqSpecGain = eqSurf.z * (0.48 + 0.88 * eqFresnel + eqRidgePop * eqBladeCfg.x * 0.62);
        reflectedLight.indirectSpecular += material.specularColor * eqSpecGain * eqStudio;

        // Controlled traveling metallic sheen glint (strictly specular, never washes out blade albedo).
        if (eqBladeCfg.y > 0.001) {
          float eqWavePos = fract(eqBladeUv.y * 1.45 - eqLocalPos.x * 3.2 - eqClock * eqBladeCfg.z * 0.22);
          float eqGlint = exp(-pow((eqWavePos - 0.5) * 8.5, 2.0));
          vec3 eqTint = mix(eqSheenA, eqSheenB, clamp(eqFresnel * 0.75 + eqBladeUv.y * 0.35, 0.0, 1.0));
          reflectedLight.indirectSpecular += eqTint * eqBladeCfg.y * (0.14 + 0.82 * eqGlint + 0.50 * eqFresnel);
        }

        // Structural-texture focal lighting strictly embedded inside honed cutting edge or fuller channel.
        if (eqGlowCfg.x > 0.5 && eqGlowEnabled > 0.5) {
          float gMode = eqGlowCfg.x;
          float gInt = eqGlowCfg.y;
          float gFreq = eqGlowCfg.z;
          float gDuty = eqGlowCfg.w;
          float mask = 0.0;
          float core = 0.0;
          float travel = 0.88 + 0.12 * sin(eqClock * 2.6 - eqBladeUv.y * 14.0);
          if (gMode < 1.5) {
            // Mode 1: razor-sharp luminous cutting-edge micro-bevel along u=0 (leaves rest of bevel honed steel).
            float startMask = smoothstep(0.050, 0.110, eqBladeUv.y);
            float skirt = smoothstep(0.58, 0.04, eqBladeUv.x);
            float hot = smoothstep(0.22, 0.0, eqBladeUv.x);
            mask = skirt * startMask;
            core = hot;
          } else {
            // Mode 2: recessed CNC fuller groove light inlay strictly centered in blood groove.
            float dCenter = abs(eqBladeUv.x - 0.50);
            float across = 1.0 - smoothstep(0.18, 0.34, dCenter);
            float hotCenter = 1.0 - smoothstep(0.06, 0.18, dCenter);
            float span = smoothstep(0.090, 0.130, eqBladeUv.y) * (1.0 - smoothstep(0.76, 0.815, eqBladeUv.y));
            float seg = 1.0;
            if (gFreq > 0.5) {
              float cell = fract((eqBladeUv.y - 0.105) * gFreq);
              seg = smoothstep(0.05, 0.13, cell) * (1.0 - smoothstep(gDuty - 0.05, gDuty + 0.04, cell));
            }
            mask = across * span * seg;
            core = hotCenter;
          }
          if (mask > 0.002) {
            float angleLift = 0.86 + 0.14 * eqNdotV;
            vec3 gCol = mix(eqGlowEdge, eqGlowCore, clamp(core * 0.65, 0.0, 1.0));
            totalEmissiveRadiance += gCol * gInt * mask * travel * angleLift;
          }
        }`);
  };
  return mat;
}

function buildKnifeAssembly(style, clock) {
  const root = new THREE.Group();
  root.name = 'BalisongAssembly';

  const zeroOverload = { value: 0 };
  let edgeMat, bladeMat, fullerMat, spineMat, handleMat, inlayMat, pivotMat, tangMat;
  let pivotLightMat, slotCoreMat, inlaySeamMat, spineAccentMat, latchMat;
  let trailColors, flashColor;
  let pivotRingRadius = 0.0055;
  let pivotRingTube = 0.00084;
  let slotCoreRadius = 0.0012;

  if (style === 'luminous') {
    // Luminous: Mirror-satin ice-titanium steel + vivid razor ice-cyan cutting hairline & fuller vein + pearl ceramic handles.
    edgeMat = craftBladeFinish(clock, 0xc2e8f8, 0.09, 0.94, {
      surface: 2, strength: 0.10, bump: 0.08, clearcoat: 0.76, reflection: 1.08, edgePop: 0.36,
      rimTint: 0x3ef0ff, warmTint: 0x9cecff, sheenA: 0x56f2ff, sheenB: 0x16d2ff, sheenGain: 0.18,
      glowMode: 1, glowCore: 0xbefcff, glowEdge: 0x00d8ff, glowIntensity: 4.35,
    });
    bladeMat = craftBladeFinish(clock, 0xc0dced, 0.15, 0.90, {
      surface: 2, strength: 0.14, bump: 0.10, clearcoat: 0.72, reflection: 1.06, edgePop: 0.44,
      rimTint: 0x3ef0ff, warmTint: 0xb6ebff, sheenA: 0x46f0ff, sheenB: 0x26b8ff, sheenGain: 0.24, speed: 1.35,
    });
    fullerMat = craftBladeFinish(clock, 0x10283a, 0.24, 0.84, {
      surface: 2, strength: 0.12, bump: 0.08, clearcoat: 0.52, reflection: 0.86, edgePop: 0.34,
      rimTint: 0x30eeff, sheenGain: 0.06,
      glowMode: 2, glowCore: 0xb8fcff, glowEdge: 0x00d4ff, glowIntensity: 4.75, segFreq: 0,
    });
    spineMat = craftFinish(0xebf3f9, 0.16, 0.18, {
      surface: 9, strength: 0.10, bump: 0.08, clearcoat: 0.92, reflection: 0.88, edgePop: 0.30, cavity: 0.14, rimTint: 0x5ef2ff,
    });
    handleMat = craftFinish(0xe9f1f7, 0.18, 0.14, {
      surface: 9, strength: 0.10, bump: 0.10, clearcoat: 0.90, reflection: 0.84, edgePop: 0.28, cavity: 0.18, rimTint: 0x5ef2ff,
    });
    inlayMat = craftFinish(0x233444, 0.28, 0.82, {
      surface: 1, strength: 0.22, bump: 0.24, reflection: 0.84, edgePop: 0.32, cavity: 0.20, rimTint: 0x52efff,
    });
    tangMat = craftFinish(0x283a4a, 0.26, 0.86, {
      surface: 1, strength: 0.20, bump: 0.18, reflection: 0.86, edgePop: 0.30, rimTint: 0x5ef2ff,
    });
    pivotMat = craftFinish(0xd2e4f0, 0.14, 0.94, {
      surface: 1, strength: 0.14, bump: 0.12, clearcoat: 0.55, reflection: 0.98, edgePop: 0.34, rimTint: 0x62f2ff,
    });
    latchMat = pivotMat;
    pivotLightMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0x00d4ff, colorB: 0x58f4ff, colorCore: 0xd0ffff,
      mode: 0, speed: 2.0, intensity: 2.35, idleFloor: 0.92,
    });
    slotCoreMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0x00ccff, colorB: 0x4ef0ff, colorCore: 0xc8ffff,
      mode: 1, segments: 6, speed: 2.2, intensity: 2.25, idleFloor: 0.90,
    });
    inlaySeamMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0x00d2ff, colorB: 0x52f2ff, colorCore: 0xc6ffff,
      mode: 4, speed: 1.8, intensity: 2.05, idleFloor: 0.90,
    });
    trailColors = [0xf6ffff, 0x20e4ff];
    flashColor = 0x3ef0ff;
  } else if (style === 'shadow') {
    // Shadow: Fine acid-etched obsidian Damascus steel + vivid crimson-ember cutting hairline & fuller vein + carbon/crimson-copper handles.
    edgeMat = craftBladeFinish(clock, 0x343a44, 0.11, 0.94, {
      surface: 1, strength: 0.10, bump: 0.08, clearcoat: 0.44, reflection: 0.98, edgePop: 0.34,
      rimTint: 0xff465c, warmTint: 0xff8c50, sheenA: 0xff3248, sheenB: 0xff6e38, sheenGain: 0.12,
      glowMode: 1, glowCore: 0xffcca2, glowEdge: 0xff0e28, glowIntensity: 4.25,
    });
    bladeMat = craftBladeFinish(clock, 0x222832, 0.24, 0.88, {
      surface: 4, strength: 0.44, bump: 0.28, clearcoat: 0.38, reflection: 0.94, edgePop: 0.38,
      rimTint: 0xff445a, warmTint: 0xff7e46, sheenA: 0xff2842, sheenB: 0xd04834, sheenGain: 0.14, speed: 1.15,
    });
    fullerMat = craftBladeFinish(clock, 0x11151d, 0.30, 0.78, {
      surface: 4, strength: 0.26, bump: 0.18, clearcoat: 0.28, reflection: 0.76, edgePop: 0.30,
      rimTint: 0xff3650, sheenGain: 0.04,
      glowMode: 2, glowCore: 0xffc69a, glowEdge: 0xff0c26, glowIntensity: 4.65, segFreq: 0,
    });
    spineMat = craftFinish(0x202630, 0.26, 0.84, {
      surface: 1, strength: 0.20, bump: 0.16, reflection: 0.84, edgePop: 0.36, cavity: 0.20, rimTint: 0xff5468,
    });
    spineAccentMat = craftFinish(0xc64434, 0.22, 0.86, {
      surface: 1, strength: 0.18, bump: 0.14, clearcoat: 0.34, reflection: 0.92, edgePop: 0.34, warmTint: 0xff9a6a,
    });
    handleMat = craftFinish(0x1b2028, 0.30, 0.30, {
      surface: 2, strength: 0.46, bump: 0.38, clearcoat: 0.42, reflection: 0.68, edgePop: 0.34, cavity: 0.22, rimTint: 0xff5a6e,
    });
    inlayMat = craftFinish(0xb43c2e, 0.22, 0.84, {
      surface: 1, strength: 0.18, bump: 0.16, clearcoat: 0.30, reflection: 0.88, edgePop: 0.32, warmTint: 0xff9466,
    });
    tangMat = craftFinish(0x191e26, 0.32, 0.78, {
      surface: 1, strength: 0.20, bump: 0.16, reflection: 0.72, edgePop: 0.28, rimTint: 0xff5066,
    });
    pivotMat = craftFinish(0x56606e, 0.22, 0.88, {
      surface: 1, strength: 0.18, bump: 0.14, reflection: 0.90, edgePop: 0.34, rimTint: 0xff6274,
    });
    latchMat = spineAccentMat;
    pivotLightMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0xff1430, colorB: 0xff5044, colorCore: 0xffd6b0,
      mode: 0, speed: 1.9, intensity: 2.35, idleFloor: 0.92,
    });
    slotCoreMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0xff122c, colorB: 0xff4c3e, colorCore: 0xffcfa6,
      mode: 1, segments: 6, speed: 2.1, intensity: 2.25, idleFloor: 0.90,
    });
    inlaySeamMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0xff1632, colorB: 0xff5440, colorCore: 0xffd2a8,
      mode: 4, speed: 1.8, intensity: 2.05, idleFloor: 0.90,
    });
    trailColors = [0xffe8c6, 0xff1e3a];
    flashColor = 0xff3c58;
  } else {
    // Tactical: Fine CNC brushed satin M390 titanium steel + pure honed mirror edge + warm copper-amber segmented fuller inlay + CNC gunmetal/carbon scales.
    edgeMat = craftBladeFinish(clock, 0xf2f8ff, 0.08, 0.96, {
      surface: 1, strength: 0.08, bump: 0.06, clearcoat: 0.64, reflection: 1.12, edgePop: 0.38,
      rimTint: 0xd0eeff, warmTint: 0xffdcac, sheenA: 0xf4fbff, sheenB: 0xffcf94, sheenGain: 0.10,
    });
    bladeMat = craftBladeFinish(clock, 0xc4d4e0, 0.18, 0.90, {
      surface: 1, strength: 0.14, bump: 0.10, clearcoat: 0.46, reflection: 1.04, edgePop: 0.42,
      rimTint: 0xb2e2ff, warmTint: 0xffd29a, sheenA: 0xe6f4ff, sheenB: 0xf0b26e, sheenGain: 0.14, speed: 0.95,
    });
    fullerMat = craftBladeFinish(clock, 0x26323e, 0.28, 0.82, {
      surface: 1, strength: 0.14, bump: 0.10, clearcoat: 0.26, reflection: 0.80, edgePop: 0.32,
      rimTint: 0xa2dcff, sheenGain: 0.04,
      glowMode: 2, glowCore: 0xffe088, glowEdge: 0xff7814, glowIntensity: 3.15, segFreq: 8.6, segDuty: 0.58,
    });
    spineMat = craftFinish(0x7c909e, 0.22, 0.88, {
      surface: 1, strength: 0.16, bump: 0.12, reflection: 0.90, edgePop: 0.36, cavity: 0.18, rimTint: 0xb4e4ff,
    });
    handleMat = craftFinish(0x36434e, 0.28, 0.82, {
      surface: 1, strength: 0.22, bump: 0.18, clearcoat: 0.24, reflection: 0.86, edgePop: 0.38, cavity: 0.24, rimTint: 0xa8deff,
    });
    inlayMat = craftFinish(0x1c222a, 0.34, 0.30, {
      surface: 2, strength: 0.48, bump: 0.34, clearcoat: 0.32, reflection: 0.56, edgePop: 0.28, cavity: 0.20,
    });
    tangMat = craftFinish(0x27313b, 0.30, 0.82, {
      surface: 1, strength: 0.18, bump: 0.14, reflection: 0.80, edgePop: 0.32,
    });
    pivotMat = craftFinish(0xdf944f, 0.18, 0.90, {
      surface: 1, strength: 0.14, bump: 0.10, clearcoat: 0.38, reflection: 0.96, edgePop: 0.34, warmTint: 0xffe4b6,
    });
    latchMat = pivotMat;
    pivotLightMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0xff8218, colorB: 0xffbf48, colorCore: 0xffe8a6,
      mode: 0, speed: 1.5, intensity: 1.85, idleFloor: 0.90,
    });
    slotCoreMat = focalLightMaterial(clock, zeroOverload, {
      colorA: 0xff7e14, colorB: 0xffb840, colorCore: 0xffe296,
      mode: 1, segments: 6, speed: 1.6, intensity: 1.75, idleFloor: 0.88,
    });
    inlaySeamMat = null;
    pivotRingRadius = 0.0046;
    pivotRingTube = 0.00050;
    slotCoreRadius = 0.00095;
    trailColors = [0xf8fcff, 0xf2b468];
    flashColor = 0xffc878;
  }

  // Handle silhouette + 3 milled skeleton slots (each handle spans y=0..-0.158 around its tang pin).
  const handleOutline = [
    [-0.0072,  0.010], [0.0072,  0.010],
    [ 0.0102,  0.004,  0.0098, -0.008],
    [ 0.0090, -0.068], [0.0096, -0.146],
    [ 0.0082, -0.158,  0.0034, -0.160],
    [-0.0034, -0.160], [-0.0082, -0.158, -0.0096, -0.146],
    [-0.0090, -0.068], [-0.0098, -0.008],
    [-0.0102,  0.004, -0.0072,  0.010],
  ];
  const makeSlot = (y0, y1) => [
    [-0.0034, y0], [0.0034, y0], [0.0038, y1], [-0.0038, y1],
  ];
  const handleShape = new THREE.Shape();
  handleOutline.forEach((pt, i) => (
    i === 0 ? handleShape.moveTo(pt[0], pt[1]) : pt.length === 4 ? handleShape.quadraticCurveTo(...pt) : handleShape.lineTo(...pt)
  ));
  handleShape.closePath();
  for (const [y0, y1] of [[-0.024, -0.058], [-0.068, -0.104], [-0.114, -0.144]]) {
    const hole = new THREE.Path();
    const s = makeSlot(y0, y1);
    hole.moveTo(...s[0]); s.slice(1).forEach((p) => hole.lineTo(...p)); hole.closePath();
    handleShape.holes.push(hole);
  }
  const scaleGeo = new THREE.ExtrudeGeometry(handleShape, {
    depth: 0.0040, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2, curveSegments: 6,
  });
  scaleGeo.translate(0, 0, -0.0020);

  function makeHandle(name, isSafe) {
    const h = new THREE.Group();
    h.name = name;
    for (const face of [-1, 1]) {
      const plate = new THREE.Mesh(scaleGeo, handleMat);
      plate.position.z = face * 0.0058;
      h.add(plate);

      const strip = new THREE.Mesh(
        plateGeometry([[-0.0064, -0.020], [-0.0046, -0.020], [-0.0048, -0.146], [-0.0066, -0.146]], 0.0014, 0.0004),
        inlayMat,
      );
      strip.position.set(isSafe ? 0.0005 : -0.0005, 0, face * 0.0086);
      h.add(strip);

      if (inlaySeamMat) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.0007, 0.116, 0.0005), inlaySeamMat);
        seam.position.set((isSafe ? 0.0005 : -0.0005) - 0.0055, -0.083, face * 0.0094);
        seam.renderOrder = 4;
        h.add(seam);
      }

      // Iconic dual pivot ring hardware ("OO"): crisp machined metallic collar + tight recessed focal ring (zero blurry aura).
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0078, 0.0024, 24), pivotMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0, face * 0.0090);
      h.add(collar);

      if (style === 'tactical') {
        const bronzeRing = new THREE.Mesh(new THREE.TorusGeometry(0.0062, 0.0011, 10, 26), pivotMat);
        bronzeRing.position.set(0, 0, face * 0.0102);
        h.add(bronzeRing);
        const microRing = new THREE.Mesh(new THREE.TorusGeometry(pivotRingRadius, pivotRingTube, 8, 24), pivotLightMat);
        microRing.position.set(0, 0, face * 0.01035);
        microRing.renderOrder = 4;
        h.add(microRing);
        const torx = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.0014, 6), tangMat);
        torx.rotation.x = Math.PI / 2;
        torx.position.set(0, 0, face * 0.0104);
        h.add(torx);
      } else {
        const outerBevel = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.00075, 8, 26), pivotMat);
        outerBevel.position.set(0, 0, face * 0.0101);
        h.add(outerBevel);
        const crispRing = new THREE.Mesh(new THREE.TorusGeometry(pivotRingRadius, pivotRingTube, 10, 28), pivotLightMat);
        crispRing.position.set(0, 0, face * 0.0103);
        crispRing.renderOrder = 4;
        h.add(crispRing);
        const coreCap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0035, 0.0035, 0.0014, style === 'shadow' ? 6 : 16),
          style === 'shadow' ? tangMat : pivotMat,
        );
        coreCap.rotation.x = Math.PI / 2;
        coreCap.position.set(0, 0, face * 0.0104);
        h.add(coreCap);
      }

      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.0018, 16), pivotMat);
      butt.rotation.x = Math.PI / 2;
      butt.position.set(0, -0.150, face * 0.0086);
      h.add(butt);
    }

    for (const y of [0, -0.063, -0.109, -0.150]) {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(y === 0 ? 0.0062 : 0.0038, y === 0 ? 0.0062 : 0.0038, 0.0115, 16),
        tangMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, y, 0);
      h.add(barrel);
    }
    if (slotCoreMat) {
      // Crisp recessed inner spine core glimpsed cleanly through the 3 skeleton handle slots (zero halo shell).
      const coreRod = new THREE.Mesh(new THREE.CylinderGeometry(slotCoreRadius, slotCoreRadius, 0.116, 10), slotCoreMat);
      coreRod.position.set(0, -0.084, 0);
      coreRod.renderOrder = 4;
      h.add(coreRod);
    }
    if (!isSafe) {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.019, 0.006), latchMat);
      latch.position.set(0, -0.166, 0);
      latch.rotation.z = 0.16;
      h.add(latch);
    }
    return h;
  }

  // True twin-tang mechanical hierarchy:
  // safeHandle sits at x = +0.0115 (gripped rail) -> safeTang at (0,0,0) -> bladeAxis -> biteTang at (-0.023,0,0) -> biteHandle.
  const safeHandle = makeHandle('RightGripRail', true);
  safeHandle.position.set(0.0115, 0, 0);
  root.add(safeHandle);

  const bladeAxis = new THREE.Group();
  bladeAxis.name = 'BladeFlipAxis';
  safeHandle.add(bladeAxis);

  const blade = new THREE.Group();
  blade.name = 'Blade';
  blade.position.set(-0.0115, 0, 0);
  // The authored edge is on local -X. Present the outside face in the
  // first-person rig, keeping all finish details and trail markers together.
  blade.rotation.y = Math.PI;
  bladeAxis.add(blade);

  const { rows, geometries } = buildBladeGeometry(style);
  const mats = [edgeMat, bladeMat, fullerMat, spineMat];
  geometries.forEach((geo, idx) => {
    const surface = new THREE.Mesh(geo, mats[idx]);
    surface.name = ['BladeEdge', 'BladeFace', 'BladeFuller', 'BladeSpine'][idx];
    blade.add(surface);
  });

  const tangBridge = new THREE.Mesh(
    plateGeometry([[-0.020, 0.010], [0.020, 0.010], [0.022, -0.004], [0.014, -0.012], [-0.014, -0.012], [-0.022, -0.004]], 0.0076, 0.0014),
    tangMat,
  );
  blade.add(tangBridge);

  if (style === 'shadow') {
    for (let i = 0; i < 4; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.0070, 0.0034), spineAccentMat);
      tooth.position.set(0.0124, 0.038 + i * 0.015, 0);
      tooth.rotation.z = -0.35;
      blade.add(tooth);
    }
  } else if (style === 'tactical') {
    for (let i = 0; i < 4; i++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0038, 0.0038), tangMat);
      notch.position.set(-0.0118, 0.014 + i * 0.007, 0);
      blade.add(notch);
    }
  }

  const tipRow = rows[rows.length - 1];
  const bladeTip = new THREE.Object3D();
  bladeTip.name = 'BladeTip';
  bladeTip.position.set(tipRow[1], tipRow[0], 0);
  blade.add(bladeTip);

  const bladeHeel = new THREE.Object3D();
  bladeHeel.name = 'BladeHeel';
  bladeHeel.position.set(-0.011, 0.025, 0);
  blade.add(bladeHeel);

  const biteAxis = new THREE.Group();
  biteAxis.name = 'FreeRailFlipAxis';
  biteAxis.position.set(-0.023, 0, 0);
  bladeAxis.add(biteAxis);

  const biteHandle = makeHandle('BiteHandle', false);
  biteAxis.add(biteHandle);

  // Contact markers on safe handle matching hand grip geometry.
  for (const [name, y, z] of [
    ['Index', -0.030, 0.010],
    ['Middle', -0.056, 0.010],
    ['Ring', -0.082, 0.010],
    ['Pinky', -0.106, 0.010],
    ['Thumb', -0.026, -0.010],
  ]) {
    const m = new THREE.Object3D();
    m.name = `GripRail${name}Contact`;
    m.position.set(0, y, z);
    safeHandle.add(m);
  }

  return {
    root,
    safeHandle,
    bladeAxis,
    blade,
    biteAxis,
    biteHandle,
    bladeTip,
    bladeHeel,
    trailColors,
    flashColor,
  };
}

// High-energy piercing star flash + shockwave cone spawned at the blade tip on Heavy Thrust peak.
function createThrustFlashFX(colorHex = 0x3ef0ff) {
  const group = new THREE.Group();
  group.name = 'HeavyThrustFlashFX';
  group.visible = false;

  const uEnergy = { value: 0 };
  const uColor = { value: new THREE.Color(colorHex) };

  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uEnergy, uColor },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uEnergy;
      uniform vec3 uColor;
      void main() {
        vec2 p = vUv;
        float r = length(p);
        float core = exp(-r * r * 68.0) * 0.72;
        float hRay = exp(-abs(p.y) * 52.0) * exp(-abs(p.x) * 3.0) * 0.92;
        float vRay = exp(-abs(p.x) * 52.0) * exp(-abs(p.y) * 3.4) * 0.68;
        float d1 = exp(-abs(p.x - p.y) * 44.0) * exp(-r * 5.2) * 0.36;
        float d2 = exp(-abs(p.x + p.y) * 44.0) * exp(-r * 5.2) * 0.36;
        float ring = exp(-pow((r - (0.34 + (1.0 - uEnergy) * 0.36)) * 32.0, 2.0)) * 0.56;
        float intensity = (core + hRay + vRay + d1 + d2 + ring) * uEnergy;
        if (intensity < 0.008) discard;
        vec3 col = mix(uColor, vec3(1.0), clamp(core * 0.75 + hRay * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.15, clamp(intensity * 0.76, 0.0, 0.82));
        #include <colorspace_fragment>
      }
    `,
  });

  const starPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), starMat);
  starPlane.name = 'HeavyThrustStarFlash';
  starPlane.renderOrder = 12;
  group.add(starPlane);

  const lanceMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uEnergy, uColor },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uEnergy;
      uniform vec3 uColor;
      void main() {
        float radial = 1.0 - abs(vUv.x * 2.0 - 1.0);
        float tip = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.68, 1.0, vUv.y));
        float a = pow(radial, 2.6) * tip * uEnergy * 0.42;
        if (a < 0.006) discard;
        vec3 col = mix(uColor, vec3(1.0), pow(radial, 3.0) * 0.55);
        gl_FragColor = vec4(col * 1.15, a);
        #include <colorspace_fragment>
      }
    `,
  });

  const lanceGeo = new THREE.ConeGeometry(0.022, 0.28, 16, 1, true);
  lanceGeo.rotateX(-Math.PI / 2);
  lanceGeo.translate(0, 0, 0.11);
  const lance = new THREE.Mesh(lanceGeo, lanceMat);
  lance.name = 'HeavyThrustShockCone';
  lance.renderOrder = 11;
  group.add(lance);

  return {
    group,
    setColor(hex) {
      uColor.value.setHex(hex);
    },
    update(energy, pos) {
      const e = clamp(energy, 0, 1);
      uEnergy.value = e;
      group.visible = e > 0.01;
      if (group.visible && pos) {
        group.position.copy(pos);
        const s = 0.78 + e * 0.34;
        starPlane.scale.setScalar(s);
        lance.scale.set(0.75 + e * 0.35, 0.75 + e * 0.35, 0.65 + e * 0.65);
      }
    },
    reset() {
      uEnergy.value = 0;
      group.visible = false;
    },
  };
}

function disposeSubtree(root) {
  if (!root) return;
  const geos = new Set();
  const mats = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geos.add(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
      else mats.add(obj.material);
    }
  });
  for (const g of geos) g.dispose?.();
  for (const m of mats) m.dispose?.();
}

export function createKnifeViewmodel({
  handStyle = DEFAULT_STYLES.hand,
  knifeStyle = DEFAULT_STYLES.knife,
  handBuilder = createArticulatedHand,
} = {}) {
  const clock = { value: 0 };
  const scene = new THREE.Scene();
  // Crisp 64-deg wide-angle viewmodel lens for authentic "near-big, far-small" 3D foreshortening.
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.012, 20);
  const rig = new THREE.Group();
  rig.name = 'Knife viewmodel';
  scene.add(rig);

  // Studio + cyber dual-rim viewmodel lighting.
  const hemi = new THREE.HemisphereLight(0xdff0ff, 0x5c526a, 1.65);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff3e2, 2.35);
  keyLight.position.set(-2.0, 3.8, 2.8);
  const rimCool = new THREE.DirectionalLight(0x62e2ff, 1.55);
  rimCool.position.set(2.6, 1.6, -2.4);
  const rimWarm = new THREE.DirectionalLight(0xff8e78, 0.82);
  rimWarm.position.set(-2.4, -0.6, -1.6);
  scene.add(keyLight, rimCool, rimWarm);

  const rightCluster = new THREE.Group();
  rightCluster.name = 'Right glove and grip';
  const leftCluster = new THREE.Group();
  leftCluster.name = 'Left glove';
  rig.add(rightCluster, leftCluster);

  // The socket follows a mesh marker after posing the hand, including during interrupts.
  const restContact = new THREE.Vector3(.004, -.001, -.010);
  const displayContact = new THREE.Vector3(.0115, -.013, -.010);
  const spinHub = new THREE.Group();
  spinHub.name = 'BalisongSpinHub';

  const knifeMount = new THREE.Group();
  knifeMount.name = 'BalisongMount';
  spinHub.add(knifeMount);

  // Rest orientation in the viewmodel camera. Keep this separate from the
  // presentation rotation so the wrist can move without detaching the prop.
  const _hx = new THREE.Vector3();
  const _hy = new THREE.Vector3(0.426, 0.376, -0.823).normalize();
  const _hz = new THREE.Vector3(0.154, 0.866, 0.476);
  _hz.addScaledVector(_hy, -_hz.dot(_hy)).normalize();
  _hx.crossVectors(_hy, _hz).normalize();
  const _qV2 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(_hx, _hy, _hz));
  const _qMountRef = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.02, -0.02, 1.24, 'ZXY'));
  const _bladeAxisV2 = new THREE.Vector3(0, 1, 0).applyQuaternion(_qMountRef).applyQuaternion(_qV2).normalize();
  const _qRollShowcase = new THREE.Quaternion().setFromAxisAngle(_bladeAxisV2, THREE.MathUtils.degToRad(-34));
  const _qLiftShowcase = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.14, 0.174, 'YXZ'));
  const rightHandRestQuat = _qLiftShowcase.multiply(_qRollShowcase).multiply(_qV2);

  const displayY = new THREE.Vector3(-.625, .387, -.36).normalize();
  const displayX = displayY.clone().cross(new THREE.Vector3(-.234, -.385, -.95)).normalize();
  const displayZ = displayX.clone().cross(displayY);
  const displayQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(displayX, displayY, displayZ));

  let currentHandStyle = handStyle;
  let currentKnifeStyle = knifeStyle;
  let currentHandBuilder = handBuilder;
  let rightHand, leftHand, knife;
  const trail = createBladeTrail(0xf4ffff, 0x2ce6ff, 54);
  rig.add(trail.mesh);

  const thrustFX = createThrustFlashFX(0x3ef0ff);
  rig.add(thrustFX.group);

  function rebuildHands(style) {
    if (rightHand) {
      rightHand.root.remove(spinHub);
      rightCluster.remove(rightHand.root);
      rig.remove(rightHand.sleeve);
      disposeSubtree(rightHand.root);
      disposeSubtree(rightHand.sleeve);
    }
    if (leftHand) {
      leftCluster.remove(leftHand.root);
      rig.remove(leftHand.sleeve);
      disposeSubtree(leftHand.root);
      disposeSubtree(leftHand.sleeve);
    }
    currentHandStyle = style;
    rightHand = currentHandBuilder({ side: 'right', style, clock, sleeveParent: rig, extendForearm: true });
    leftHand = currentHandBuilder({ side: 'left', style, clock, sleeveParent: rig, extendForearm: true });
    rightHand.root.position.set(0, 0, 0);
    rightHand.root.quaternion.copy(rightHandRestQuat);
    rightHand.root.add(spinHub);
    rightCluster.add(rightHand.root);

    leftHand.root.position.set(0, 0, 0);
    leftHand.root.rotation.set(0, 0, 0);
    leftCluster.add(leftHand.root);
  }

  function rebuildKnife(style) {
    if (knife) {
      knifeMount.remove(knife.root);
      disposeSubtree(knife.root);
    }
    currentKnifeStyle = style;
    knife = buildKnifeAssembly(style, clock);
    knifeMount.add(knife.root);
    trail.setColors(knife.trailColors[0], knife.trailColors[1]);
    trail.reset();
    thrustFX.setColor(knife.flashColor);
  }

  rebuildHands(currentHandStyle);
  rebuildKnife(currentKnifeStyle);

  // Animation state.
  let drawProgress = 1;
  let raised = 1;
  let holstered = 0;
  // Allow input jitter after recovery, but start isolated clicks with the diagonal.
  const comboWindow = KNIFE_LIGHT_CADENCE + .10;
  let slashTime = KNIFE_LIGHT_CADENCE;
  let slashCombo = 0; // 1 = LMB1 (Slash A), 0 = LMB2 (Slash B)
  let heavyTime = KNIFE_HEAVY_CADENCE;
  let inspecting = false;
  let inspectTime = 0;
  let inspectBlend = 0;
  const inspectSample = new Float32Array(9);

  let stride = 0, run = 0, air = 0, phase = 0, idle = 0, swayX = 0, swayY = 0;
  let cameraLunge = 0;
  let cameraShake = 0;
  let hitFlash = 0;

  const wristPos = new THREE.Vector3();
  const shoulderHint = new THREE.Vector3();
  const dorsalDir = new THREE.Vector3();
  const tipPos = new THREE.Vector3();
  const heelPos = new THREE.Vector3();
  const poseBuf = {}, leftPoseBuf = {};

  const drawSample = new Float32Array(12);
  const slashSample = new Float32Array(10);
  const heavySample = new Float32Array(12);

  let framing = computeViewmodelFraming('knife', camera.aspect);

  function resize(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    framing = computeViewmodelFraming('knife', aspect);
    camera.aspect = aspect;
    const baseFov = framing.fov;
    camera.fov = clamp(baseFov + cameraLunge * 5.2, baseFov - 4, baseFov + 7);
    camera.updateProjectionMatrix();
  }

  function draw() {
    drawProgress = 0;
    raised = 1;
    holstered = 0;
    slashTime = KNIFE_LIGHT_CADENCE;
    slashCombo = 0;
    heavyTime = KNIFE_HEAVY_CADENCE;
    inspecting = false;
    inspectTime = inspectBlend = 0;
    cameraLunge = cameraShake = hitFlash = 0;
    trail.reset();
    thrustFX.reset();
    pose(0);
  }

  function reset() {
    idle = clock.value = 0;
    stride = run = air = phase = swayX = swayY = 0;
    draw();
  }

  function slash() {
    inspecting = false;
    heavyTime = KNIFE_HEAVY_CADENCE;
    slashCombo = slashTime < comboWindow ? 1 - slashCombo : 1;
    slashTime = 0;
    trail.reset();
  }

  function heavySlash() {
    inspecting = false;
    slashTime = KNIFE_LIGHT_CADENCE;
    slashCombo = 0;
    heavyTime = 0;
    trail.reset();
  }

  function inspect(forceState) {
    if (typeof forceState === 'boolean') inspecting = forceState;
    else inspecting = !inspecting;
    return inspecting;
  }

  function cancelInspect() {
    inspecting = false;
  }

  function setStyles({ hand, knife: nextKnife, handBuilder: nextHandBuilder } = {}) {
    const changeHandBuilder = typeof nextHandBuilder === 'function' && nextHandBuilder !== currentHandBuilder;
    if (changeHandBuilder) currentHandBuilder = nextHandBuilder;
    if ((hand && hand !== currentHandStyle) || changeHandBuilder) rebuildHands(hand || currentHandStyle);
    if (nextKnife && nextKnife !== currentKnifeStyle) rebuildKnife(nextKnife);
    pose(0);
  }

  function getStyles() {
    return { hand: currentHandStyle, knife: currentKnifeStyle };
  }

  function setLighting(district = 'cyber') {
    const cyber = district === 'cyber' || district === 'arcade';
    hemi.color.setHex(cyber ? 0xdff0ff : 0xf6eee4);
    hemi.groundColor.setHex(cyber ? 0x5c526a : 0x9b8976);
    keyLight.color.setHex(cyber ? 0xfff3e2 : 0xffe4c2);
    rimCool.color.setHex(cyber ? 0x62e2ff : 0xc0ddf5);
    rimCool.intensity = cyber ? 1.55 : 0.96;
    rimWarm.color.setHex(cyber ? 0xff78a8 : 0xffd2a4);
    rimWarm.intensity = cyber ? 0.88 : 0.56;
  }

  function pose(dt) {
    const drawNorm = drawProgress;
    const stow = holstered;
    sampleTrack(DRAW_TRACK, drawNorm, drawSample);
    const [dx, dy, dz, dp, dyaw, droll, dHubZ, dHubX, dBlade, dBite, dOpen, dExt] = drawSample;

    const lightActive = slashTime < KNIFE_LIGHT_CADENCE;
    const heavyActive = heavyTime < KNIFE_HEAVY_CADENCE;
    const attacking = lightActive || heavyActive;
    const lightNorm = clamp(slashTime / KNIFE_LIGHT_CADENCE, 0, 1);
    const heavyNorm = clamp(heavyTime / KNIFE_HEAVY_CADENCE, 0, 1);

    sampleTrack(slashCombo ? SLASH_A : SLASH_B, lightNorm, slashSample);
    sampleTrack(HEAVY_THRUST, heavyNorm, heavySample);

    const [sx, sy, sz, sp, syaw, sroll, sLeftLift, sGrip, sTrail, sCamPunch] = slashSample;
    const [
      hx, hy, hz, hp, hyaw, hroll,
      hGrip, hLeftSwing, hReverse, hTrail, hCamLunge, hFlash,
    ] = heavySample;

    // Suspend the inspect clock while equipping or finishing a previous action.
    // A cancellation blends from the current frame, never from a wrapped angle.
    const reveal = inspecting && !attacking && drawNorm >= 1 && !stow;
    if (reveal) {
      // Restore the frozen sample first when F is pressed during a return.
      if (inspectTime === 0) inspectBlend = 1;
      const resume = Math.min(dt, (1 - inspectBlend) * .22);
      inspectBlend = Math.min(1, inspectBlend + dt / .22);
      inspectTime = Math.min(INSPECT_REVEAL_TIME, inspectTime + dt - resume);
    } else if (inspectBlend > 0) {
      inspectBlend = Math.max(0, inspectBlend - dt / (attacking ? .105 : .32));
      if (!inspectBlend) inspectTime = 0;
    }
    const weight = smoothstep(inspectBlend, 0, 1);
    sampleTrack(INSPECT_TRACK, inspectTime, inspectSample);
    const [ix, iy, iz, turn, tilt, roll, blade, fan, open] = inspectSample;
    // Cross-fade translations so two gestures cannot push the hand out of frame.
    // Leave extra clearance for the long silhouette halfway through the turn.
    const offsetX = lerp(sx + hx, ix, weight);
    const offsetY = lerp(sy + hy, iy, weight);
    const offsetZ = lerp(sz + hz, iz, weight) - .065 * 4 * weight * (1 - weight);
    const palm = turn * weight;
    rightHand.root.quaternion.copy(rightHandRestQuat).slerp(displayQuat, palm);
    knife.bladeAxis.rotation.z = dBlade + blade * weight;
    knife.biteAxis.rotation.z = dBite + fan * weight;

    const reverse = clamp(hReverse, 0, 1) * (1 - weight);
    const openAmt = Math.max(dOpen, 2.4 * reverse * (1 - reverse));
    let glove = HAND_POSES.knifeGrip;
    if (openAmt > 0) glove = lerpHandPose(glove, HAND_POSES.knifePinch, openAmt, poseBuf);
    const tension = Math.max(hGrip, sGrip);
    if (tension > 0) glove = lerpHandPose(glove, HAND_POSES.knifeThrust, tension, poseBuf);
    const spread = weight * smoothstep(inspectTime, .08, .25) * (1 - smoothstep(inspectTime, 1.14, 1.33));
    if (weight > 0) {
      glove = lerpHandPose(glove, DISPLAY_POSE, open * weight, poseBuf);
      if (spread > 0) glove = lerpHandPose(glove, TRANSITION_POSE, spread * (.59 + .30 * open), poseBuf);
    }
    rightHand.setPose(glove);
    // The index keeps its own timing as the other fingers open and close.
    const curl = smoothstep(inspectTime, .015, .085) * weight;
    if (curl > 0) {
      const index = rightHand.digits.Index;
      index.mcp.rotation.set(lerp(index.mcp.rotation.x, -.80, curl),
        (.76 - .22 * spread) * curl, lerp(index.mcp.rotation.z, .53, curl));
      index.pip.rotation.x = lerp(index.pip.rotation.x, -1.81 - .18 * spread, curl);
      index.dip.rotation.x = lerp(index.dip.rotation.x, -.72 + .12 * spread, curl);
    }
    const counter = sLeftLift + hLeftSwing;
    const leftPose = counter > 0 ? HAND_POSES.knifeSplay : HAND_POSES.relaxed;
    leftHand.setPose(counter === 0 ? HAND_POSES.knifeLeftIdle :
      lerpHandPose(HAND_POSES.knifeLeftIdle, leftPose, Math.abs(counter) * .68, leftPoseBuf));

    // Resolve the marker in hand space without updating the whole scene a second time.
    const marker = rightHand.thumb.contact;
    spinHub.position.copy(marker.position);
    for (let parent = marker.parent; parent !== rightHand.root; parent = parent.parent) {
      parent.updateMatrix();
      spinHub.position.applyMatrix4(parent.matrix);
    }
    spinHub.rotation.set(dHubX, 0, dHubZ, 'YXZ');
    // Keep full turns continuous while playing. On exit take the shortest
    // rotation from the sampled frame, even if interrupted after a full turn.
    const spin = weight === 1 ? roll : Math.atan2(Math.sin(roll), Math.cos(roll)) * weight;
    knifeMount.rotation.set(.02 + .026 * palm, -.02 + .32 * palm * (1 - .65 * spread), 1.24 + .885 * palm + spin + .33 * dExt - Math.PI * reverse, 'ZXY');
    // The thumb slides along the gripped rail, never away from the metal.
    knifeMount.position.lerpVectors(restContact, displayContact, palm);
    knifeMount.position.y -= .116 * reverse;
    knifeMount.position.applyQuaternion(knifeMount.quaternion).negate();

    // Tactile impact micro-tremor during the 50ms heavy hit-stop window (t = 0.31..0.39).
    const hitStopWindow = heavyActive && heavyNorm > 0.31 && heavyNorm < 0.39
      ? Math.sin(((heavyNorm - 0.31) / 0.08) * Math.PI)
      : 0;
    const tremorX = hitStopWindow * Math.sin(heavyNorm * 460) * 0.0020;
    const tremorY = hitStopWindow * Math.cos(heavyNorm * 410) * 0.0020;

    // Camera-space combat framing & locomotion sway.
    const narrow = framing.hipXScale;
    const enter = smoothstep(drawNorm, 0.05, 0.65);
    // Blend locomotion out during the large gestures. Otherwise residual
    // sprint and look offsets stack with the arc at the edge of the screen.
    const strike = Math.min(lightNorm, heavyNorm);
    const arc = smoothstep(strike, 0, .065) * (1 - smoothstep(strike, .66, .94));
    const follow = (1 - .84 * weight * smoothstep(inspectTime, 0, .05)) * (1 - .94 * arc);
    const swayScale = enter * follow;
    const runOffset = run * .82 * follow;
    const lower = (1 - raised) * 0.55;
    const gait = Math.sin(phase) * stride;
    const step = Math.cos(phase * 2) * stride;
    const breath = Math.sin(idle) * 0.0034;
    const breathRoll = Math.cos(idle * 0.5) * 0.006;

    // Translate both hands, extended sleeves, prop, and trail strictly below the viewport during equip/holster exchange.
    const belowFrame = 1 - smoothstep(drawNorm, 0, 0.12);
    rig.position.set(0.09 * stow * narrow, -0.96 * stow - 0.58 * belowFrame, 0.04 * stow - framing.zPullback);

    // Wide-perspective 64-deg showcase framing.
    const baseRX =  0.164;
    const baseRY = -0.142;
    const baseRZ = -0.407;

    rightCluster.position.set(
      (baseRX + dx + offsetX + 0.022 * runOffset + (gait * 0.014 - swayX * 0.22) * swayScale) * narrow + tremorX,
      baseRY + dy + offsetY - lower - runOffset * 0.036 - air * follow * 0.020 + swayScale * (step * 0.009 - swayY * 0.20) + breath + tremorY,
      baseRZ + dz + offsetZ + runOffset * 0.038,
    );
    rightCluster.rotation.set(
      dp + sp + hp + tilt * weight - runOffset * 0.16 - swayY * 0.58 * swayScale + stow * 0.25,
      dyaw + syaw + hyaw + swayX * 0.56 * swayScale + runOffset * 0.12 - stow * 0.12,
      droll + sroll + hroll + breathRoll + (gait * 0.028 - swayX * 0.24) * swayScale + runOffset * 0.14 - stow * 0.22,
      'YXZ',
    );

    const activeKick = (1 - stow) * raised * (1 - belowFrame);

    // Athletic opposite-shoulder left-hand counterbalance.
    const lLift = sLeftLift;
    const lSwing = hLeftSwing;
    const pullBack = Math.max(0, -lLift) * 0.085 + Math.max(0, -lSwing) * 0.095;
    const pushFwd = Math.max(0, lLift) * 0.036 + Math.max(0, lSwing) * 0.028;
    const enterDrop = (1 - enter) * 0.16;
    leftCluster.position.set(
      (-0.124 - Math.max(0, -lLift) * 0.088 - Math.max(0, -lSwing) * 0.052 + Math.max(0, lLift) * 0.022 - gait * 0.018 - swayX * 0.16) * narrow,
      -0.176 - .28 * palm - lower - enterDrop + Math.max(0, lLift) * 0.040 + Math.max(0, lSwing) * 0.028 - Math.max(0, -lLift) * 0.082 - Math.max(0, -lSwing) * 0.048
        - step * 0.008 - run * 0.030 - air * 0.018 + breath * 0.8 - swayY * 0.14,
      -0.368 - pushFwd + pullBack + gait * 0.015 - run * 0.020,
    );
    leftCluster.rotation.set(
      -0.92 + lLift * 0.22 - lSwing * 0.14 + run * 0.16 - swayY * 0.42,
      0.38 - lLift * 0.12 - lSwing * 0.16 + swayX * 0.40,
      -0.79 - lLift * 0.16 + lSwing * 0.20 - gait * 0.036,
      'YXZ',
    );

    // Connect sculpted anatomical forearms from wrists to natural shoulder hints.
    rightHand.root.updateMatrix();
    leftHand.root.updateMatrix();
    rightCluster.updateMatrix();
    leftCluster.updateMatrix();

    wristPos.copy(rightHand.wristMarker.position).applyMatrix4(rightHand.root.matrix).applyMatrix4(rightCluster.matrix);
    // Lower the elbow as the arm extends so the end of the sleeve remains
    // below the screen even at the furthest part of the arc.
    const reach = smoothstep(-offsetZ, .11, .36);
    shoulderHint.set((.46 - .23 * palm) * narrow, -.38 - .27 * reach, .12 - .15 * reach);
    dorsalDir.set(0, 0, 1).applyQuaternion(rightHand.root.quaternion).applyQuaternion(rightCluster.quaternion);
    rightHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    wristPos.copy(leftHand.wristMarker.position).applyMatrix4(leftHand.root.matrix).applyMatrix4(leftCluster.matrix);
    shoulderHint.set(-0.66 * narrow, -0.34, -0.02);
    dorsalDir.set(0, 0, 1).applyQuaternion(leftHand.root.quaternion).applyQuaternion(leftCluster.quaternion);
    leftHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    rig.visible = raised > 0.035 && drawNorm > 0 && stow < 1;

    // Dynamic wide-angle perspective surge + deterministic hit-stop micro-shake (camera Z remains fixed at 0).
    cameraLunge = Math.max(hCamLunge, sCamPunch * 0.72) * activeKick;
    cameraShake = hitStopWindow * activeKick;
    const stowFade = 1 - smoothstep(stow, 0.05, 0.88);
    hitFlash = hFlash * stowFade * (1 - belowFrame);

    const baseFov = framing.fov;
    const targetFov = clamp(baseFov + cameraLunge * 5.2, baseFov - 4, baseFov + 7);
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    const shakeX = cameraShake * Math.sin(clock.value * 90) * 0.0025;
    const shakeY = cameraShake * Math.cos(clock.value * 110) * 0.0025;
    camera.position.set(shakeX, shakeY, 0);
    camera.rotation.set(0, 0, -cameraLunge * 0.014);

    if (rig.visible) {
      rig.updateMatrixWorld(true);
      knife.bladeTip.getWorldPosition(tipPos);
      knife.bladeHeel.getWorldPosition(heelPos);
      rig.worldToLocal(tipPos);
      rig.worldToLocal(heelPos);

      thrustFX.update(hitFlash, tipPos);

      if (reveal && trail.mesh.visible) {
        trail.reset();
      } else if (dt > 0 && (drawNorm < 1 || attacking || trail.mesh.visible)) {
        const drawTrail = drawNorm > 0.10 && drawNorm < 0.84 ? 0.32 * Math.sin(((drawNorm - 0.10) / 0.74) * Math.PI) : 0;
        const styleGain = currentKnifeStyle === 'luminous' ? 1.18 : currentKnifeStyle === 'shadow' ? 1.04 : 0.84;
        const energy = clamp(Math.max(drawTrail, sTrail, hTrail) * styleGain, 0, 1) * stowFade;
        // Preserve the 120 Hz review's fade duration at other frame rates.
        const samples = dt * 120 * (attacking ? STRIKE_SUBSTEPS : 1);
        trail.push(tipPos, heelPos, energy, samples);
      }
    } else {
      thrustFX.reset();
    }
  }

  function update(dt, {
    moving = 0,
    sprinting = false,
    grounded = true,
    lookX = 0,
    lookY = 0,
    lookDt,
    raise = 1,
    equip,
    stow = 0,
  } = {}) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.065);
    const activeStrike = (slashTime < KNIFE_LIGHT_CADENCE || heavyTime < KNIFE_HEAVY_CADENCE) && dt > 0.006;
    const subSteps = activeStrike ? STRIKE_SUBSTEPS : 1;
    const subDt = dt / subSteps, swayDt = (lookDt ?? dt) / subSteps;
    const move = clamp(moving, 0, 1);

    for (let s = 0; s < subSteps; s++) {
      clock.value = (clock.value + subDt) % 60;

      // Equipment progress is authoritative in matches; the armory's draw() runs its own clock.
      drawProgress = equip === undefined ? Math.min(1, drawProgress + subDt / DRAW_VISUAL_TIME) : clamp(equip, 0, 1);
      raised = clamp(raise, 0, 1);
      holstered = clamp(stow, 0, 1);
      slashTime = Math.min(comboWindow, slashTime + subDt);
      heavyTime = Math.min(KNIFE_HEAVY_CADENCE, heavyTime + subDt);

      stride = damp(stride, grounded ? move : 0, 11, subDt);
      run = damp(run, sprinting && grounded ? move : 0, 9, subDt);
      air = damp(air, grounded ? 0 : 1, 8, subDt);
      swayX = damp(swayX, clamp(lookX * 0.0018, -0.072, 0.072), 15, swayDt);
      swayY = damp(swayY, clamp(lookY * 0.0017, -0.063, 0.063), 15, swayDt);
      phase = (phase + subDt * (1.8 + stride * (5.6 + run * 3.1))) % TAU;
      idle = (idle + subDt * 1.25) % (2 * TAU);

      pose(subDt);
    }
  }

  function getCameraKick() {
    return {
      lunge: cameraLunge,
      shake: cameraShake,
      hitFlash,
      fov: camera.fov,
      roll: -cameraLunge * 0.014,
    };
  }

  function artPose() {
    scene.updateMatrixWorld(true);
    const point = (node) => node.getWorldPosition(new THREE.Vector3()).toArray();
    return {
      raised: rig.visible,
      inspecting,
      handStyle: currentHandStyle,
      knifeStyle: currentKnifeStyle,
      rightWrist: point(rightHand.wristMarker),
      leftWrist: point(leftHand.wristMarker),
      bladeTip: point(knife.bladeTip),
    };
  }

  function dispose() {
    disposeSubtree(scene);
  }

  update(0);
  return {
    scene,
    camera,
    rig,
    resize,
    update,
    draw,
    reset,
    slash,
    heavySlash,
    inspect,
    cancelInspect,
    setStyles,
    getStyles,
    setLighting,
    artPose,
    getCameraKick,
    warmupMeshes: [trail.mesh, ...thrustFX.group.children],
    dispose,
  };
}
