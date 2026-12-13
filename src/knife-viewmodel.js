import * as THREE from 'three';
import {
  addGlowTube,
  createBladeTrail,
  glowAuraMaterial,
  glowCoreMaterial,
  plateGeometry,
  studioFinish,
} from './weapon-fx.js';
import { createArticulatedHand, HAND_POSES, lerpHandPose } from './viewmodel-hands.js';
import { DEFAULT_STYLES } from './viewmodel-styles.js';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;

export const KNIFE_DRAW_TIME = 0.42;
export const KNIFE_LIGHT_CADENCE = 0.42;
export const KNIFE_HEAVY_CADENCE = 0.72;
export const KNIFE_HEAVY_HIT_DELAY = 0.72 * 0.32;
export const KNIFE_LIGHT_HIT_DELAY = 0.42 * 0.29;

const DRAW_VISUAL_TIME = 0.62;
const SLASH_TIME_A = 0.42;
const SLASH_TIME_B = 0.46;
const HEAVY_TIME = 0.72;
const INSPECT_CYCLE = 1.48;
const BASE_FOV = 64;

// Monotone cubic Hermite spline sampler for smooth draw flourish curves.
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

// Nonlinear ballistic easing per combat segment: coiled ease-out windup,
// power-law ease-in acceleration peaking at impact, hard hit-stop, and weighted follow-through.
function evalCombatEase(t, mode) {
  const u = clamp(t, 0, 1);
  switch (mode) {
    case 'easeOut':
      return 1 - Math.pow(1 - u, 2.5);
    case 'easeOutHard':
      return 1 - Math.pow(1 - u, 3.4);
    case 'coilHold':
      return u * u * (3 - 2 * u);
    case 'accelSlash':
      return Math.pow(u, 2.85);
    case 'accelHeavy':
      return Math.pow(u, 3.45);
    case 'accelSnap':
      return Math.pow(u, 2.45);
    case 'linear':
      return u;
    case 'smooth':
    default:
      return u * u * u * (u * (u * 6 - 15) + 10);
  }
}

function sampleCombatTrack(track, time, out) {
  let i = 1;
  while (i < track.length - 1 && time > track[i][0]) i++;
  const a = track[i - 1];
  const b = track[i];
  const duration = Math.max(1e-6, b[0] - a[0]);
  const rawT = clamp((time - a[0]) / duration, 0, 1);
  const mode = typeof b[b.length - 1] === 'string' ? b[b.length - 1] : 'smooth';
  const k = evalCombatEase(rawT, mode);
  const count = typeof a[a.length - 1] === 'string' ? a.length - 1 : a.length;
  for (let j = 1; j < count; j++) {
    out[j - 1] = a[j] + (b[j] - a[j]) * k;
  }
}

// 1. Silky CS:GO Balisong Draw (Y2K Thumb Rollover -> Whip Open -> Snap Lock into Showcase Idle).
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

// 2A. LMB1 — Wide Forward-Reaching Forehand Whip-Slash (Large Left-Right Arc + Near-Big -> Far-Small Depth).
// [t, dx, dy, dz, pitch, yaw, roll, leftLift, bladeFlip, biteFlip, trailEnergy, camPunch, easeMode]
const SLASH_A = [
  [0.00,  0.000,  0.000,  0.000,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00,  0.00, 'smooth'],
  [0.14,  0.098, -0.012,  0.088,  0.14, -0.24, -0.22,  0.76,  0.00,  0.00, 0.08, -0.24, 'easeOut'],
  [0.19,  0.108, -0.015,  0.098,  0.16, -0.28, -0.25,  0.84,  0.00,  0.00, 0.12, -0.28, 'coilHold'],
  [0.29, -0.158,  0.040, -0.355, -0.22,  0.48,  0.44, -0.95,  0.00,  0.00, 1.00,  0.80, 'accelSlash'],
  [0.44, -0.345, -0.072, -0.295, -0.30,  0.84,  0.66, -1.10,  0.00,  0.00, 0.48,  0.38, 'easeOutHard'],
  [0.77, -0.036, -0.018, -0.024, -0.04,  0.09,  0.08, -0.06,  0.00,  0.00, 0.04,  0.00, 'smooth'],
  [0.90,  0.008,  0.005,  0.006,  0.02, -0.02, -0.02,  0.00,  0.00,  0.00, 0.00,  0.00, 'easeOut'],
  [1.00,  0.000,  0.000,  0.000,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00,  0.00, 'smooth'],
];

// 2B. LMB2 — Wide Forward-Reaching Backhand Whip-Return + CF Micro-Snap Recovery.
const SLASH_B = [
  [0.00,  0.000,  0.000,  0.000,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00,  0.00, 'smooth'],
  [0.14, -0.182, -0.012,  0.084, -0.04,  0.58,  0.52, -0.95,  0.00,  0.00, 0.12, -0.22, 'easeOut'],
  [0.19, -0.196, -0.014,  0.094, -0.05,  0.64,  0.56, -1.05,  0.00,  0.00, 0.16, -0.26, 'coilHold'],
  [0.29,  0.072,  0.052, -0.365, -0.16, -0.34, -0.50, -0.45,  0.00,  0.00, 1.00,  0.78, 'accelSlash'],
  [0.44,  0.258, -0.042, -0.285, -0.02, -0.70, -0.78,  0.38,  0.00,  0.00, 0.48,  0.34, 'easeOutHard'],
  [0.65,  0.052, -0.028, -0.012,  0.06, -0.12, -0.22,  0.08, -0.26,  0.88, 0.34,  0.00, 'smooth'],
  [0.77,  0.010, -0.005,  0.004,  0.04, -0.02, -0.04,  0.02,  0.05, -0.05, 0.16,  0.00, 'accelSnap'],
  [0.90, -0.004,  0.006, -0.003, -0.02,  0.01,  0.02,  0.00,  0.00,  0.00, 0.00,  0.00, 'easeOut'],
  [1.00,  0.000,  0.000,  0.000,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00,  0.00, 'smooth'],
];

// 3. RMB — Full-Extension Near-Big -> Far-Small Explosive Forward Lunge Thrust + Hard Hit-Stop + Whip V-Flip!
// [t, dx, dy, dz, pitch, yaw, roll, thrustAim, leftSwing, bladeFlip, biteFlip, gripOpen, trailEnergy, camLunge, flashEnergy, easeMode]
const HEAVY_THRUST = [
  [0.00,  0.000,  0.000,  0.000,  0.00,  0.00,  0.00, 0.00,  0.00,  0.00,  0.00, 0.00, 0.00,  0.00, 0.00, 'smooth'],
  [0.16,  0.064, -0.072,  0.096,  0.16, -0.18, -0.16, 0.03,  0.88,  0.00,  0.00, 0.00, 0.14, -0.32, 0.00, 'easeOut'],
  [0.22,  0.070, -0.078,  0.106,  0.18, -0.20, -0.18, 0.04,  0.96,  0.00,  0.00, 0.00, 0.18, -0.38, 0.00, 'coilHold'],
  [0.32, -0.042,  0.072, -0.365, -0.20, -0.02, -0.02, 1.00, -0.84,  0.00,  0.00, 0.00, 1.00,  1.15, 1.00, 'accelHeavy'],
  [0.39, -0.045,  0.068, -0.375, -0.21, -0.02, -0.02, 0.99, -0.88,  0.00,  0.00, 0.00, 0.68,  0.96, 0.58, 'linear'],
  [0.51,  0.028, -0.054, -0.025,  0.18,  0.08,  0.18, 0.00, -0.18, -0.50,  2.30, 0.80, 0.62,  0.12, 0.02, 'easeOutHard'],
  [0.65,  0.040, -0.022,  0.014,  0.10, -0.08, -0.14, 0.00, -0.04,  0.24,  1.52, 0.64, 0.58, -0.06, 0.00, 'smooth'],
  [0.76,  0.012,  0.005, -0.005, -0.04, -0.03, -0.05, 0.00,  0.00, -0.05,  0.06, 0.08, 0.28,  0.00, 0.00, 'accelSnap'],
  [0.88, -0.005,  0.007, -0.003, -0.02,  0.01,  0.02, 0.00,  0.00,  0.01, -0.01, 0.00, 0.04,  0.00, 0.00, 'easeOut'],
  [1.00,  0.000,  0.000,  0.000,  0.00,  0.00,  0.00, 0.00,  0.00,  0.00,  0.00, 0.00, 0.00,  0.00, 0.00, 'smooth'],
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
  const groups = [[], [], [], []]; // 0=edge bevel, 1=primary satin, 2=fuller groove, 3=spine

  function pushStrip(bucket, fnA, fnB, rev) {
    for (let i = 0; i < rows.length - 1; i++) {
      const a0 = fnA(rows[i]), b0 = fnB(rows[i]);
      const a1 = fnA(rows[i + 1]), b1 = fnB(rows[i + 1]);
      if (rev) bucket.push(a0, b1, b0, a0, a1, b1);
      else bucket.push(a0, b0, b1, a0, b1, a1);
    }
  }
  const slotFor = [0, 1, 1, 2, 3];
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      pushStrip(groups[slotFor[k]], (r) => point(r, k, side), (r) => point(r, k + 1, side), side < 0);
    }
  }
  pushStrip(groups[0], (r) => point(r, 0, 1), (r) => point(r, 0, -1), true);
  pushStrip(groups[3], (r) => point(r, 5, 1), (r) => point(r, 5, -1), false);

  return {
    rows,
    geometries: groups.map((verts) => {
      const pos = [];
      const uv = [];
      for (const v of verts) {
        pos.push(v[0], v[1], v[2]);
        uv.push(v[0] * 14 + 0.5, v[1] * 5);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      return g;
    }),
  };
}

// Flowing iridescent / crimson sheen shader for butterfly blade bevels.
function flowingBladeFinish(clock, color, roughness, metalness, {
  surface = 1,
  strength = 0.22,
  clearcoat = 0.55,
  reflection = 0.96,
  rimTint = 0x56f0ff,
  warmTint = 0xffcfa0,
  sheenA = 0x3ef2ff,
  sheenB = 0x9b72ff,
  sheenGain = 0.42,
  speed = 1.65,
} = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    clearcoat,
    clearcoatRoughness: 0.12,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.eqClock = clock;
    shader.uniforms.eqSurf = { value: new THREE.Vector3(surface, strength, reflection) };
    shader.uniforms.eqRim = { value: new THREE.Color(rimTint) };
    shader.uniforms.eqWarm = { value: new THREE.Color(warmTint) };
    shader.uniforms.eqSheenA = { value: new THREE.Color(sheenA) };
    shader.uniforms.eqSheenB = { value: new THREE.Color(sheenB) };
    shader.uniforms.eqSheenCfg = { value: new THREE.Vector2(sheenGain, speed) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 eqLocalPos;\nvarying vec3 eqLocalNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\neqLocalPos = position;\neqLocalNrm = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 eqLocalPos;
        varying vec3 eqLocalNrm;
        uniform float eqClock;
        uniform vec3 eqSurf, eqRim, eqWarm, eqSheenA, eqSheenB;
        uniform vec2 eqSheenCfg;
        float eqBladePat() {
          vec3 p = eqLocalPos;
          if (eqSurf.x > 3.5) {
            return sin(p.y * 235.0 + 3.6 * sin(p.x * 165.0 + p.z * 95.0)) * 0.65;
          }
          float brush = sin(360.0 * (p.x + 0.24 * p.y) + sin(p.y * 55.0));
          return brush * 0.34;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float eqPat = eqBladePat() * eqSurf.y;
        diffuseColor.rgb *= 1.0 + eqPat;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 eqRefl = reflect(-geometryViewDir, geometryNormal);
        float eqNdotV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
        float eqFresnel = pow(1.0 - eqNdotV, 2.6);
        float eqSpecA = exp(-pow((dot(eqRefl, normalize(vec3(0.28, 0.76, 0.58))) - 0.34) * 3.6, 2.0));
        float eqSpecB = exp(-pow((dot(eqRefl, normalize(vec3(-0.62, 0.45, 0.64))) - 0.38) * 4.2, 2.0));
        float eqWavePos = fract(eqLocalPos.y * 3.6 - eqLocalPos.x * 4.2 - eqClock * eqSheenCfg.y * 0.28);
        float eqFlowBand = exp(-pow((eqWavePos - 0.5) * 5.2, 2.0));
        vec3 eqIridescent = mix(eqSheenA, eqSheenB, clamp(eqNdotV * 0.55 + eqWavePos * 0.65, 0.0, 1.0));
        vec3 eqStudio = vec3(0.18, 0.22, 0.28)
          + eqSpecA * vec3(1.0, 0.98, 0.96) * 0.95
          + eqSpecB * eqRim * 0.72
          + eqFresnel * eqRim * 0.58
          + eqWarm * pow(max(0.0, dot(eqRefl, normalize(vec3(0.72, -0.15, 0.68)))), 5.0) * 0.38;
        reflectedLight.indirectSpecular += (material.specularColor * eqSurf.z * (0.52 + 0.92 * eqFresnel)) * eqStudio;
        reflectedLight.indirectSpecular += eqIridescent * eqSheenCfg.x * (0.28 + 0.95 * eqFlowBand + 0.55 * eqFresnel);`);
  };
  return mat;
}

function buildKnifeAssembly(style, clock) {
  const root = new THREE.Group();
  root.name = 'BalisongAssembly';

  let edgeMat, bladeMat, fullerMat, spineMat, handleMat, inlayMat, pivotMat, glowCore, glowAura, trailColors, flashColor;
  if (style === 'luminous') {
    edgeMat = glowCoreMaterial(clock, 0xf6ffff, 0x32ecff, 3.0, 1.95);
    bladeMat = flowingBladeFinish(clock, 0xcce6f5, 0.16, 0.88, {
      surface: 1, strength: 0.18, clearcoat: 0.72, reflection: 1.05,
      rimTint: 0x5ef5ff, sheenA: 0x3ef4ff, sheenB: 0x9e7bff, sheenGain: 0.52, speed: 1.5,
    });
    fullerMat = studioFinish(0x366d88, 0.24, 0.78, { surface: 1, strength: 0.20, reflection: 0.88, rimTint: 0x5ef5ff });
    spineMat = studioFinish(0xeaf3fa, 0.16, 0.46, { surface: 0, strength: 0.10, clearcoat: 0.92, reflection: 0.90 });
    handleMat = studioFinish(0xe2edf5, 0.20, 0.30, { surface: 0, strength: 0.10, clearcoat: 0.92, reflection: 0.80, rimTint: 0x58f4ff });
    inlayMat = studioFinish(0x2b3946, 0.34, 0.74, { surface: 1, strength: 0.22, reflection: 0.82 });
    pivotMat = studioFinish(0xc6dce9, 0.16, 0.92, { surface: 1, strength: 0.14, reflection: 0.96 });
    glowCore = glowCoreMaterial(clock, 0xf0ffff, 0x2ce8ff, 3.2, 1.95);
    glowAura = glowAuraMaterial(clock, 0x2ae4ff, 0.52, 3.2);
    trailColors = [0xf4ffff, 0x2ce6ff];
    flashColor = 0x3ef0ff;
  } else if (style === 'shadow') {
    edgeMat = glowCoreMaterial(clock, 0xffe6ba, 0xff2840, 2.8, 1.88);
    bladeMat = flowingBladeFinish(clock, 0x2d333c, 0.22, 0.86, {
      surface: 4, strength: 0.48, clearcoat: 0.48, reflection: 0.92,
      rimTint: 0xff5a6e, warmTint: 0xff8a4c, sheenA: 0xff2e4a, sheenB: 0xff7b38, sheenGain: 0.42, speed: 1.35,
    });
    fullerMat = studioFinish(0x1b1f27, 0.32, 0.72, { surface: 4, strength: 0.38, reflection: 0.74, rimTint: 0xff4662 });
    spineMat = studioFinish(0x282f3a, 0.28, 0.82, { surface: 1, strength: 0.24, reflection: 0.82, rimTint: 0xff6a78 });
    handleMat = studioFinish(0x20252e, 0.34, 0.40, { surface: 2, strength: 0.46, clearcoat: 0.38, reflection: 0.64, rimTint: 0xff5a6e });
    inlayMat = studioFinish(0x14171d, 0.62, 0.26, { surface: 0, strength: 0.24, reflection: 0.38 });
    pivotMat = studioFinish(0x6c7785, 0.24, 0.86, { surface: 1, strength: 0.22, reflection: 0.88, rimTint: 0xff6e7a });
    glowCore = glowCoreMaterial(clock, 0xffe0b2, 0xff2644, 2.6, 1.82);
    glowAura = glowAuraMaterial(clock, 0xff2a44, 0.46, 2.6);
    trailColors = [0xffe4bc, 0xff2a44];
    flashColor = 0xff4260;
  } else {
    // 'tactical': Brushed satin titanium blade + warm anodized bronze dual pivots + deep gunmetal fuller & carbon scales.
    edgeMat = studioFinish(0xf0f8ff, 0.10, 0.96, { surface: 1, strength: 0.14, clearcoat: 0.55, reflection: 1.05, rimTint: 0xc2ecff });
    bladeMat = flowingBladeFinish(clock, 0xb8ccd8, 0.18, 0.90, {
      surface: 1, strength: 0.28, clearcoat: 0.46, reflection: 1.00,
      rimTint: 0xa6e4ff, warmTint: 0xffd29a, sheenA: 0xd8f0ff, sheenB: 0xe6a86a, sheenGain: 0.24, speed: 1.0,
    });
    fullerMat = studioFinish(0x415464, 0.30, 0.80, { surface: 1, strength: 0.24, reflection: 0.78, rimTint: 0x9ce2ff });
    spineMat = studioFinish(0x8ea4b2, 0.24, 0.86, { surface: 1, strength: 0.20, reflection: 0.88 });
    handleMat = studioFinish(0x3f4d58, 0.30, 0.80, { surface: 1, strength: 0.26, clearcoat: 0.25, reflection: 0.84, rimTint: 0xa4dcff });
    inlayMat = studioFinish(0x222830, 0.40, 0.32, { surface: 2, strength: 0.48, reflection: 0.52 });
    pivotMat = studioFinish(0xdf9c5c, 0.20, 0.88, { surface: 1, strength: 0.18, clearcoat: 0.35, reflection: 0.94, warmTint: 0xffe2b4 });
    glowCore = null;
    glowAura = null;
    trailColors = [0xf6fcff, 0x86d2f4];
    flashColor = 0xa8e8ff;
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

      // Iconic dual pivot ring hardware ("OO").
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0078, 0.0024, 20), pivotMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0, face * 0.0090);
      h.add(collar);

      if (style === 'luminous' || style === 'shadow') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0060, 0.0013, 8, 22), glowCore);
        ring.position.set(0, 0, face * 0.0103);
        h.add(ring);
        const auraRing = new THREE.Mesh(new THREE.TorusGeometry(0.0060, 0.0030, 8, 22), glowAura);
        auraRing.position.set(0, 0, face * 0.0103);
        h.add(auraRing);
        if (style === 'shadow') {
          const coreCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0014, 6), inlayMat);
          coreCap.rotation.x = Math.PI / 2;
          coreCap.position.set(0, 0, face * 0.0104);
          h.add(coreCap);
        }
      } else {
        // Tactical bronze anodized double-bevel pivot ring + machined Torx screw.
        const bronzeRing = new THREE.Mesh(new THREE.TorusGeometry(0.0060, 0.0013, 8, 22), pivotMat);
        bronzeRing.position.set(0, 0, face * 0.0102);
        h.add(bronzeRing);
        const torx = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.0014, 6), inlayMat);
        torx.rotation.x = Math.PI / 2;
        torx.position.set(0, 0, face * 0.0104);
        h.add(torx);
      }

      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.0018, 14), pivotMat);
      butt.rotation.x = Math.PI / 2;
      butt.position.set(0, -0.150, face * 0.0086);
      h.add(butt);
    }

    for (const y of [0, -0.063, -0.109, -0.150]) {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(y === 0 ? 0.0062 : 0.0038, y === 0 ? 0.0062 : 0.0038, 0.0115, 14),
        inlayMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, y, 0);
      h.add(barrel);
    }
    if (glowCore && glowAura) {
      addGlowTube(h, [0, -0.026, 0], [0, -0.142, 0], 0.0017, 0.0046, glowCore, glowAura);
    }
    if (!isSafe) {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.019, 0.006), pivotMat);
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
  bladeAxis.add(blade);

  const { rows, geometries } = buildBladeGeometry(style);
  const mats = [edgeMat, bladeMat, fullerMat, spineMat];
  geometries.forEach((geo, idx) => {
    blade.add(new THREE.Mesh(geo, mats[idx]));
  });

  const tangBridge = new THREE.Mesh(
    plateGeometry([[-0.020, 0.010], [0.020, 0.010], [0.022, -0.004], [0.014, -0.012], [-0.014, -0.012], [-0.022, -0.004]], 0.0076, 0.0014),
    inlayMat,
  );
  blade.add(tangBridge);

  if (style === 'luminous') {
    addGlowTube(blade, [-0.0124, 0.018, 0], [-0.0140, 0.130, 0], 0.0014, 0.0044, glowCore, glowAura);
    addGlowTube(blade, [-0.0140, 0.130, 0], [0.0116, 0.200, 0], 0.0012, 0.0038, glowCore, glowAura);
    addGlowTube(blade, [0.0008, 0.026, 0], [0.0048, 0.138, 0], 0.0010, 0.0034, glowCore, glowAura);
  } else if (style === 'shadow') {
    addGlowTube(blade, [-0.0116, 0.022, 0], [-0.0168, 0.136, 0], 0.0013, 0.0042, glowCore, glowAura);
    addGlowTube(blade, [-0.0168, 0.136, 0], [0.0108, 0.206, 0], 0.0011, 0.0036, glowCore, glowAura);
    for (let i = 0; i < 4; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.0070, 0.0034), spineMat);
      tooth.position.set(0.0124, 0.038 + i * 0.015, 0);
      tooth.rotation.z = -0.35;
      blade.add(tooth);
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0038, 0.0038), fullerMat);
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

export function createKnifeViewmodel({ handStyle = DEFAULT_STYLES.hand, knifeStyle = DEFAULT_STYLES.knife } = {}) {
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

  // Mounted directly inside RightHand local space so idle palm seating, outer-thumb rollover,
  // and outer-index Chaplin inspect stay mathematically anchored to hand anatomy.
  const spinHub = new THREE.Group();
  spinHub.name = 'BalisongSpinHub';

  const knifeMount = new THREE.Group();
  knifeMount.name = 'BalisongMount';
  spinHub.add(knifeMount);

  // CS2 x CFHD Showcase Overhand Basis:
  // Preserves exact zero-clipping hand-local grip as a rigid unit while rolling -34 deg around blade axis
  // and lifting slightly so wide sculpted blade bevels, fuller, glowing edge, and twin pivot rings ("OO")
  // catch full studio light and angle cleanly toward the center crosshair.
  const _hx = new THREE.Vector3();
  const _hy = new THREE.Vector3(0.426, 0.376, -0.823).normalize();
  const _hz = new THREE.Vector3(0.154, 0.866, 0.476);
  _hz.addScaledVector(_hy, -_hz.dot(_hy)).normalize();
  _hx.crossVectors(_hy, _hz).normalize();
  const _qV2 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(_hx, _hy, _hz));
  const _qMountRef = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.02, -0.02, 1.24, 'ZXY'));
  const _bladeAxisV2 = new THREE.Vector3(0, 1, 0).applyQuaternion(_qMountRef).applyQuaternion(_qV2).normalize();
  const _qRollShowcase = new THREE.Quaternion().setFromAxisAngle(_bladeAxisV2, THREE.MathUtils.degToRad(-34));
  const _qLiftShowcase = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.14, 0.08, 'YXZ'));
  const rightHandRestQuat = _qLiftShowcase.multiply(_qRollShowcase).multiply(_qV2);

  let currentHandStyle = handStyle;
  let currentKnifeStyle = knifeStyle;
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
    rightHand = createArticulatedHand({ side: 'right', style, clock, sleeveParent: rig, extendForearm: true });
    leftHand = createArticulatedHand({ side: 'left', style, clock, sleeveParent: rig, extendForearm: true });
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
  let slashTime = SLASH_TIME_A;
  let slashDuration = SLASH_TIME_A;
  let slashCombo = 0; // 1 = LMB1 (Slash A), 0 = LMB2 (Slash B)
  let heavyTime = HEAVY_TIME;
  let inspecting = false;
  let inspectTime = 0;
  let inspectBlend = 0;

  let stride = 0, run = 0, air = 0, phase = 0, idle = 0, swayX = 0, swayY = 0;
  let cameraLunge = 0;
  let cameraShake = 0;
  let hitFlash = 0;

  const wristPos = new THREE.Vector3();
  const shoulderHint = new THREE.Vector3();
  const dorsalDir = new THREE.Vector3();
  const tipPos = new THREE.Vector3();
  const heelPos = new THREE.Vector3();
  const desiredTip = new THREE.Vector3();
  const tipDelta = new THREE.Vector3();
  const poseBuf = {};

  const drawSample = new Float32Array(12);
  const slashSample = new Float32Array(11);
  const heavySample = new Float32Array(14);

  function resize(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  function draw() {
    drawProgress = 0;
    raised = 1;
    holstered = 0;
    slashTime = slashDuration;
    slashCombo = 0;
    heavyTime = HEAVY_TIME;
    inspecting = false;
    inspectTime = inspectBlend = 0;
    cameraLunge = cameraShake = hitFlash = 0;
    trail.reset();
    thrustFX.reset();
    pose(0);
  }

  function reset() {
    stride = run = air = swayX = swayY = 0;
    draw();
  }

  function slash() {
    inspecting = false;
    heavyTime = HEAVY_TIME;
    slashCombo = 1 - slashCombo;
    slashDuration = slashCombo ? SLASH_TIME_A : SLASH_TIME_B;
    slashTime = 0;
    trail.reset();
  }

  function heavySlash() {
    inspecting = false;
    slashTime = slashDuration;
    heavyTime = 0;
    trail.reset();
  }

  function inspect(forceState) {
    if (typeof forceState === 'boolean') inspecting = forceState;
    else inspecting = !inspecting;
    if (inspecting) {
      inspectTime = 0;
      slashTime = slashDuration;
      heavyTime = HEAVY_TIME;
    }
    return inspecting;
  }

  function cancelInspect() {
    inspecting = false;
  }

  function setStyles({ hand, knife: nextKnife } = {}) {
    if (hand && hand !== currentHandStyle) rebuildHands(hand);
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

    const lightActive = slashTime < slashDuration;
    const heavyActive = heavyTime < HEAVY_TIME;
    const heavyNorm = clamp(heavyTime / HEAVY_TIME, 0, 1);

    sampleCombatTrack(slashCombo ? SLASH_A : SLASH_B, clamp(slashTime / slashDuration, 0, 1), slashSample);
    sampleCombatTrack(HEAVY_THRUST, heavyNorm, heavySample);

    const [sx, sy, sz, sp, syaw, sroll, sLeftLift, sBladeFlip, sBiteFlip, sTrail, sCamPunch] = lightActive
      ? slashSample
      : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const [
      hx, hy, hz, hp, hyaw, hroll,
      hThrustAim, hLeftSwing, hBladeFlip, hBiteFlip, hGripOpen, hTrail, hCamLunge, hFlash,
    ] = heavyActive ? heavySample : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

    // Continuous CS:GO Inspect: Chaplin spin + fluid dual-handle fan flourish.
    inspectBlend = damp(inspectBlend, inspecting && !lightActive && !heavyActive && drawNorm > 0.85 && !stow ? 1 : 0, 10, dt);
    const cyc = (inspectTime % INSPECT_CYCLE) / INSPECT_CYCLE;
    const cycAng = cyc * TAU;
    const insX = -0.070 * inspectBlend + Math.sin(cycAng) * 0.022 * inspectBlend;
    const insY =  0.072 * inspectBlend + Math.cos(cycAng * 2) * 0.014 * inspectBlend;
    const insZ =  0.018 * inspectBlend;
    const insPitch = (-0.28 + Math.sin(cycAng * 2) * 0.16) * inspectBlend;
    const insYaw   = ( 0.36 + Math.cos(cycAng) * 0.24) * inspectBlend;
    const insRoll  = (-0.34 + Math.sin(cycAng) * 0.34) * inspectBlend;
    const insHubSpinZ = (-cycAng * 2) * inspectBlend;
    const insHubTiltX = (Math.sin(cycAng * 2) * 0.14) * inspectBlend;
    const insBlade = (Math.sin(cycAng * 2) * 0.32) * inspectBlend;
    const insBite  = (Math.sin(cycAng * 2 - 0.55) * 1.52) * inspectBlend;

    // Blade + Bite handle articulation (includes LMB2 micro-snap & RMB signature CF V-Flip recovery).
    knife.bladeAxis.rotation.set(0, 0, dBlade + insBlade + sBladeFlip + hBladeFlip);
    knife.biteAxis.rotation.set(0, 0, dBite + insBite + sBiteFlip + hBiteFlip);

    // Zero-clipping hand-local seating:
    let hubX =  0.002;
    let hubY =  0.0270;
    let hubZ = -0.0275;
    let mountX = -0.060;
    let mountY =  0.008;
    let mountZ =  0.000;
    let mountRotX =  0.02;
    let mountRotY = -0.02;
    let mountRotZ =  1.24;

    if (dExt > 0.001) {
      hubX = lerp(hubX, -0.074, dExt);
      hubY = lerp(hubY,  0.044, dExt);
      hubZ = lerp(hubZ, -0.074, dExt);
      mountX = lerp(mountX, -0.012, dExt);
      mountY = lerp(mountY,  0.000, dExt);
      mountRotX = lerp(mountRotX, 0.0, dExt);
      mountRotY = lerp(mountRotY, -0.10, dExt);
      mountRotZ = lerp(mountRotZ, Math.PI / 2, dExt);
    }
    if (inspectBlend > 0.001) {
      hubX = lerp(hubX, -0.024, inspectBlend);
      hubY = lerp(hubY,  0.088, inspectBlend);
      hubZ = lerp(hubZ, -0.076, inspectBlend);
      mountX = lerp(mountX, -0.018, inspectBlend);
      mountY = lerp(mountY,  0.000, inspectBlend);
      mountRotX = lerp(mountRotX, 0.0, inspectBlend);
      mountRotY = lerp(mountRotY, -0.10, inspectBlend);
      mountRotZ = lerp(mountRotZ, Math.PI / 2, inspectBlend);
    }
    // During CF V-Flip recovery, gently lift hub 14mm outward for bite-handle clearance.
    if (hGripOpen > 0.01) {
      hubX = lerp(hubX, -0.010, hGripOpen);
      hubY = lerp(hubY,  0.036, hGripOpen);
      hubZ = lerp(hubZ, -0.042, hGripOpen);
    }

    spinHub.position.set(hubX, hubY, hubZ);
    spinHub.rotation.set(dHubX + insHubTiltX, 0, dHubZ + insHubSpinZ, 'YXZ');
    knifeMount.position.set(mountX, mountY, mountZ);
    knifeMount.rotation.set(mountRotX, mountRotY, mountRotZ, 'ZXY');

    // Articulated finger posing.
    const openAmt = Math.max(dOpen, hGripOpen * 0.65);
    if (hThrustAim > 0.02) {
      rightHand.setPose(lerpHandPose(HAND_POSES.knifeGrip, HAND_POSES.knifeThrust, hThrustAim, poseBuf));
    } else if (inspectBlend > 0.02) {
      const splayAmt = clamp(inspectBlend * (0.84 + 0.16 * Math.sin(cycAng * 2)), 0, 1);
      rightHand.setPose(lerpHandPose(HAND_POSES.knifeGrip, HAND_POSES.knifeSplay, splayAmt, poseBuf));
    } else if (openAmt > 0.01) {
      rightHand.setPose(lerpHandPose(HAND_POSES.knifeGrip, HAND_POSES.knifePinch, openAmt, poseBuf));
    } else {
      rightHand.setPose(HAND_POSES.knifeGrip);
    }
    leftHand.setPose(HAND_POSES.knifeLeftIdle);

    // Tactile impact micro-tremor during the 50ms heavy hit-stop window (t = 0.31..0.39).
    const hitStopWindow = heavyActive && heavyNorm > 0.31 && heavyNorm < 0.39
      ? Math.sin(((heavyNorm - 0.31) / 0.08) * Math.PI)
      : 0;
    const tremorX = hitStopWindow * Math.sin(heavyNorm * 460) * 0.0020;
    const tremorY = hitStopWindow * Math.cos(heavyNorm * 410) * 0.0020;

    // Camera-space combat framing & locomotion sway.
    const narrow = clamp(camera.aspect / 1.55, 0.48, 1.0);
    const enter = smoothstep(drawNorm, 0.05, 0.65);
    const swayScale = enter * (1 - clamp(Math.abs(sroll) * 0.55 + Math.abs(hroll) * 0.45 + hThrustAim * 0.85, 0, 1));
    const lower = (1 - raised) * 0.55;
    const gait = Math.sin(phase) * stride;
    const step = Math.cos(phase * 2) * stride;
    const breath = Math.sin(idle) * 0.0034;
    const breathRoll = Math.cos(idle * 0.5) * 0.006;

    // Translate both hands, extended sleeves, prop, and trail strictly below the viewport during equip/holster exchange.
    const belowFrame = 1 - smoothstep(drawNorm, 0, 0.12);
    rig.position.set(0.09 * stow * narrow, -0.96 * stow - 0.58 * belowFrame, 0.04 * stow);

    // Wide-perspective 64-deg showcase framing.
    const baseRX =  0.220;
    const baseRY = -0.154;
    const baseRZ = -0.358;

    rightCluster.position.set(
      (baseRX + dx + sx + hx + insX + 0.022 * run + (gait * 0.014 - swayX * 0.22) * swayScale) * narrow + tremorX,
      baseRY + dy + sy + hy + insY - lower - run * 0.036 - air * 0.020 + swayScale * (step * 0.009 - swayY * 0.20) + breath + tremorY,
      baseRZ + dz + sz + hz + insZ + run * 0.038,
    );
    rightCluster.rotation.set(
      dp + sp + hp + insPitch - run * 0.16 - swayY * 0.58 * swayScale + stow * 0.25,
      dyaw + syaw + hyaw + insYaw + swayX * 0.56 * swayScale + run * 0.12 - stow * 0.12,
      droll + sroll + hroll + insRoll + breathRoll + (gait * 0.028 - swayX * 0.24) * swayScale + run * 0.14 - stow * 0.22,
      'YXZ',
    );

    // RMB Heavy Lunge dead-center convergence (computed in rig-local space so holster drop is never counteracted).
    const activeKick = (1 - stow) * raised * (1 - belowFrame);
    if (hThrustAim > 0.001 && activeKick > 0.01) {
      rig.updateMatrixWorld(true);
      knife.bladeTip.getWorldPosition(tipPos);
      rig.worldToLocal(tipPos);
      desiredTip.set(0.0, 0.0, -0.82);
      tipDelta.subVectors(desiredTip, tipPos);
      const normAim = clamp((hThrustAim - 0.04) / 0.96, 0, 1);
      const lockWeight = normAim * Math.sqrt(normAim) * activeKick;
      rightCluster.position.addScaledVector(tipDelta, lockWeight);
    }

    // Athletic opposite-shoulder left-hand counterbalance.
    const lLift = sLeftLift;
    const lSwing = hLeftSwing;
    const pullBack = Math.max(0, -lLift) * 0.085 + Math.max(0, -lSwing) * 0.095;
    const pushFwd = Math.max(0, lLift) * 0.036 + Math.max(0, lSwing) * 0.028;
    const enterDrop = (1 - enter) * 0.16;
    leftCluster.position.set(
      (-0.180 - Math.max(0, -lLift) * 0.088 - Math.max(0, -lSwing) * 0.052 + Math.max(0, lLift) * 0.022 - gait * 0.018 - swayX * 0.16) * narrow,
      -0.148 - lower - enterDrop + Math.max(0, lLift) * 0.040 + Math.max(0, lSwing) * 0.028 - Math.max(0, -lLift) * 0.082 - Math.max(0, -lSwing) * 0.048
        - step * 0.008 - run * 0.030 - air * 0.018 + breath * 0.8 - swayY * 0.14,
      -0.368 - pushFwd + pullBack + gait * 0.015 - run * 0.020,
    );
    leftCluster.rotation.set(
      -0.92 + lLift * 0.22 - lSwing * 0.14 + run * 0.16 - swayY * 0.42,
      0.38 - lLift * 0.12 - lSwing * 0.16 + swayX * 0.40,
      -0.22 - lLift * 0.16 + lSwing * 0.20 - gait * 0.036,
      'YXZ',
    );

    // Connect sculpted anatomical forearms from wrists to natural shoulder hints.
    rightHand.root.updateMatrix();
    leftHand.root.updateMatrix();
    rightCluster.updateMatrix();
    leftCluster.updateMatrix();

    wristPos.copy(rightHand.wristMarker.position).applyMatrix4(rightHand.root.matrix).applyMatrix4(rightCluster.matrix);
    shoulderHint.set(0.46 * narrow, -0.38, 0.12);
    dorsalDir.set(0, 0, 1).applyQuaternion(rightHand.root.quaternion).applyQuaternion(rightCluster.quaternion);
    rightHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    wristPos.copy(leftHand.wristMarker.position).applyMatrix4(leftHand.root.matrix).applyMatrix4(leftCluster.matrix);
    shoulderHint.set(-0.42 * narrow, -0.44, -0.02);
    dorsalDir.set(0, 0, 1).applyQuaternion(leftHand.root.quaternion).applyQuaternion(leftCluster.quaternion);
    leftHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    rig.visible = raised > 0.035 && drawNorm > 0 && stow < 1;

    // Dynamic wide-angle perspective surge + deterministic hit-stop micro-shake (camera Z remains fixed at 0).
    cameraLunge = Math.max(hCamLunge, sCamPunch * 0.72) * activeKick;
    cameraShake = hitStopWindow * activeKick;
    const stowFade = 1 - smoothstep(stow, 0.05, 0.88);
    hitFlash = hFlash * stowFade * (1 - belowFrame);

    const targetFov = clamp(BASE_FOV + cameraLunge * 5.2, 60, 71);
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

      if (dt > 0) {
        const drawTrail = drawNorm > 0.10 && drawNorm < 0.84 ? 0.65 * Math.sin(((drawNorm - 0.10) / 0.74) * Math.PI) : 0;
        const inspectTrail = inspectBlend * (currentKnifeStyle === 'luminous' ? 0.68 : 0.42);
        const styleGain = currentKnifeStyle === 'luminous' ? 1.18 : currentKnifeStyle === 'shadow' ? 1.04 : 0.84;
        const energy = clamp(Math.max(drawTrail, inspectTrail, sTrail, hTrail * 1.15) * styleGain, 0, 1) * stowFade;
        trail.push(tipPos, heelPos, energy);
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
    raise = 1,
    equip,
    stow = 0,
  } = {}) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.065);
    const activeStrike = (slashTime < slashDuration || heavyTime < HEAVY_TIME) && dt > 0.006;
    const subSteps = activeStrike ? 3 : 1;
    const subDt = dt / subSteps;
    const move = clamp(moving, 0, 1);

    for (let s = 0; s < subSteps; s++) {
      clock.value = (clock.value + subDt) % 60;

      // Equipment progress is authoritative in matches; the armory's draw() runs its own clock.
      drawProgress = equip === undefined ? Math.min(1, drawProgress + subDt / DRAW_VISUAL_TIME) : clamp(equip, 0, 1);
      raised = clamp(raise, 0, 1);
      holstered = clamp(stow, 0, 1);
      slashTime = Math.min(slashDuration, slashTime + subDt);
      heavyTime = Math.min(HEAVY_TIME, heavyTime + subDt);
      if (inspecting) inspectTime += subDt;

      stride = damp(stride, grounded ? move : 0, 11, subDt);
      run = damp(run, sprinting && grounded ? move : 0, 9, subDt);
      air = damp(air, grounded ? 0 : 1, 8, subDt);
      swayX = damp(swayX, clamp(lookX * 0.0018, -0.072, 0.072), 15, subDt);
      swayY = damp(swayY, clamp(lookY * 0.0017, -0.063, 0.063), 15, subDt);
      phase = (phase + subDt * (1.8 + stride * (5.6 + run * 3.1))) % TAU;
      idle = (idle + subDt * 1.25) % TAU;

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
