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
export const KNIFE_HEAVY_CADENCE = 0.64;

const DRAW_VISUAL_TIME = 0.56;
const SLASH_TIME = 0.36;
const HEAVY_TIME = 0.60;
const INSPECT_CYCLE = 1.38;

// Monotone cubic Hermite spline sampler for crisp, snappy keyframe curves without unwanted drift.
function sampleTrack(track, time, out) {
  let i = 1;
  while (i < track.length - 1 && time > track[i][0]) i++;
  const a = track[i - 1], b = track[i], before = track[i - 2], after = track[i + 1];
  const duration = Math.max(1e-6, b[0] - a[0]);
  const t = clamp((time - a[0]) / duration, 0, 1);
  const tt = t * t, ttt = tt * t;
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

// CS:GO Y2K Thumb Rollover Draw Track (t in 0..1 of DRAW_VISUAL_TIME):
// [t, dx, dy, dz, wristPitch, wristYaw, wristRoll, hubSpinZ, hubTiltX, bladeAngle, biteAngle, openGrip, extRollover]
const DRAW_TRACK = [
  [0.00,  0.14, -0.34,  0.12,  0.52,  0.48, -0.75,  0.00,  0.00, -3.14,  3.14, 1.00, 1.00],
  [0.14,  0.07, -0.11,  0.04,  0.28,  0.34, -0.58, -0.45, -0.14, -2.15,  2.85, 1.00, 1.00],
  [0.30, -0.02,  0.04, -0.04, -0.24, -0.18,  0.18, -1.70, -0.24, -0.55,  2.35, 1.00, 1.00],
  [0.48, -0.05,  0.06, -0.07, -0.32, -0.36,  0.54, -3.14, -0.10,  0.18,  1.20, 1.00, 1.00],
  [0.64,  0.02, -0.01, -0.02,  0.14, -0.12,  0.28, -5.20,  0.06,  0.04,  0.08, 1.00, 0.96],
  [0.74,  0.01, -0.02,  0.00,  0.20,  0.02, -0.06, -6.28,  0.02, -0.01,  0.01, 0.78, 0.50],
  [0.82,  0.01, -0.02,  0.01,  0.18,  0.04, -0.08, -6.28,  0.01, -0.01,  0.00, 0.00, 0.00],
  [0.90,  0.00,  0.008,-0.006,-0.04, -0.02,  0.04, -6.28,  0.00,  0.01, -0.01, 0.00, 0.00],
  [1.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, -6.28,  0.00,  0.00,  0.00, 0.00, 0.00],
];

// Left-click Slash A (fast diagonal inward whip: high-right -> low-left with crisp wrist torque).
// [t, dx, dy, dz, pitch, yaw, roll, trailEnergy]
const SLASH_A = [
  [0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00],
  [0.12,  0.10,  0.06,  0.06,  0.24, -0.34, -0.48, 0.15],
  [0.30, -0.22, -0.04, -0.17, -0.28,  0.76,  1.02, 1.00],
  [0.48, -0.29, -0.10, -0.10, -0.18,  0.94,  1.28, 0.72],
  [0.76, -0.03, -0.02,  0.01,  0.05,  0.06,  0.08, 0.08],
  [1.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00],
];

// Left-click Slash B (snappy outward backhand diagonal cut: low-left -> high-right).
const SLASH_B = [
  [0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00],
  [0.13, -0.21, -0.08,  0.04, -0.22,  0.56,  0.86, 0.18],
  [0.32,  0.04,  0.05, -0.18,  0.20, -0.24, -0.78, 1.00],
  [0.50,  0.15,  0.09, -0.09,  0.34, -0.52, -1.10, 0.68],
  [0.78,  0.02,  0.01,  0.01, -0.04, -0.06, -0.09, 0.06],
  [1.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00],
];

// Right-click Heavy Stab (coiled reverse-grip flip -> explosive lunge thrust -> micro hit-stop -> recovery).
// [t, dx, dy, dz, pitch, yaw, roll, hubSpinY, hubSpinZ, reverseGrip, trailEnergy]
const HEAVY_STAB = [
  [0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00, 0.00, 0.00],
  [0.16,  0.12,  0.07,  0.11,  0.42, -0.36, -0.62,  0.35,  3.14, 1.00, 0.45],
  [0.24,  0.13,  0.08,  0.13,  0.48, -0.40, -0.70,  0.40,  3.14, 1.00, 0.35],
  [0.39, -0.17, -0.02, -0.33, -0.46,  0.46,  0.38,  0.10,  3.14, 1.00, 1.00],
  [0.52, -0.19, -0.04, -0.35, -0.50,  0.50,  0.44,  0.08,  3.14, 1.00, 0.62],
  [0.74,  0.02, -0.03, -0.04, -0.06,  0.06,  0.12,  0.00,  5.60, 0.35, 0.35],
  [0.90,  0.01,  0.01,  0.01,  0.04, -0.03, -0.05,  0.00,  6.28, 0.00, 0.05],
  [1.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  0.00,  6.28, 0.00, 0.00],
];

// Sculpted multi-bevel blade geometry for each butterfly knife style.
function buildBladeGeometry(style) {
  let rows;
  if (style === 'luminous') {
    // Swept crystalline futuristic dagger-tanto profile.
    rows = [
      [-0.014, -0.013, -0.011,  0.000,  0.008,  0.013, 0.014, 0.0042],
      [ 0.012, -0.017, -0.012,  0.000,  0.009,  0.014, 0.016, 0.0048],
      [ 0.046, -0.019, -0.011,  0.001,  0.009,  0.015, 0.016, 0.0046],
      [ 0.088, -0.021, -0.011,  0.002,  0.010,  0.016, 0.017, 0.0044],
      [ 0.124, -0.018, -0.009,  0.004,  0.012,  0.018, 0.019, 0.0038],
      [ 0.156, -0.008, -0.002,  0.008,  0.015,  0.019, 0.020, 0.0028],
      [ 0.178,  0.005,  0.008,  0.014,  0.017,  0.019, 0.020, 0.0014],
      [ 0.194,  0.018,  0.018,  0.018,  0.018,  0.018, 0.018, 0.0000],
    ];
  } else if (style === 'shadow') {
    // Dramatic aggressive recurve talon blade.
    rows = [
      [-0.014, -0.014, -0.012,  0.000,  0.007,  0.013, 0.015, 0.0044],
      [ 0.016, -0.016, -0.011,  0.000,  0.008,  0.014, 0.016, 0.0049],
      [ 0.052, -0.014, -0.009,  0.001,  0.009,  0.015, 0.017, 0.0047],
      [ 0.094, -0.023, -0.013,  0.002,  0.010,  0.016, 0.018, 0.0044],
      [ 0.132, -0.024, -0.013,  0.004,  0.012,  0.018, 0.019, 0.0037],
      [ 0.162, -0.014, -0.006,  0.007,  0.014,  0.018, 0.019, 0.0025],
      [ 0.184,  0.001,  0.005,  0.012,  0.016,  0.018, 0.019, 0.0012],
      [ 0.200,  0.016,  0.016,  0.016,  0.016,  0.016, 0.016, 0.0000],
    ];
  } else {
    // Classic CS:GO sleek tactical clip-point curved blade with fuller.
    rows = [
      [-0.014, -0.013, -0.011,  0.000,  0.007,  0.013, 0.014, 0.0042],
      [ 0.014, -0.016, -0.012,  0.001,  0.009,  0.014, 0.016, 0.0047],
      [ 0.050, -0.018, -0.011,  0.002,  0.009,  0.014, 0.016, 0.0045],
      [ 0.092, -0.020, -0.012,  0.003,  0.010,  0.015, 0.017, 0.0042],
      [ 0.130, -0.017, -0.010,  0.005,  0.012,  0.017, 0.018, 0.0035],
      [ 0.160, -0.007, -0.002,  0.008,  0.014,  0.018, 0.019, 0.0024],
      [ 0.180,  0.006,  0.009,  0.014,  0.016,  0.018, 0.019, 0.0012],
      [ 0.194,  0.018,  0.018,  0.018,  0.018,  0.018, 0.018, 0.0000],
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

function buildKnifeAssembly(style, clock) {
  const root = new THREE.Group();
  root.name = 'BalisongAssembly';

  // Style materials.
  let edgeMat, bladeMat, fullerMat, spineMat, handleMat, inlayMat, pivotMat, glowCore, glowAura, trailColors;
  if (style === 'luminous') {
    edgeMat = glowCoreMaterial(clock, 0xf2ffff, 0x30e8ff, 3.0, 1.85);
    bladeMat = studioFinish(0xbcd6e6, 0.22, 0.84, { surface: 1, strength: 0.16, clearcoat: 0.5, reflection: 0.92, rimTint: 0x4ef0ff });
    fullerMat = studioFinish(0x3a647a, 0.28, 0.72, { surface: 1, strength: 0.18, reflection: 0.78, rimTint: 0x4ef0ff });
    spineMat = studioFinish(0xe4edf4, 0.20, 0.40, { surface: 0, strength: 0.10, clearcoat: 0.86, reflection: 0.82 });
    handleMat = studioFinish(0xdce6ee, 0.24, 0.28, { surface: 0, strength: 0.10, clearcoat: 0.86, reflection: 0.72, rimTint: 0x52f2ff });
    inlayMat = studioFinish(0x2d3a46, 0.36, 0.70, { surface: 1, strength: 0.22, reflection: 0.78 });
    pivotMat = studioFinish(0xb2c8d8, 0.20, 0.88, { surface: 1, strength: 0.14, reflection: 0.90 });
    glowCore = glowCoreMaterial(clock, 0xe8ffff, 0x2ce6ff, 3.2, 1.85);
    glowAura = glowAuraMaterial(clock, 0x2ae2ff, 0.46, 3.2);
    trailColors = [0xf2ffff, 0x28e4ff];
  } else if (style === 'shadow') {
    edgeMat = glowCoreMaterial(clock, 0xffe4b8, 0xff2b3e, 2.8, 1.75);
    bladeMat = studioFinish(0x30363e, 0.28, 0.82, { surface: 4, strength: 0.44, reflection: 0.84, rimTint: 0xff5a66, warmTint: 0xff8a4c });
    fullerMat = studioFinish(0x1b2027, 0.36, 0.68, { surface: 4, strength: 0.36, reflection: 0.66 });
    spineMat = studioFinish(0x252b34, 0.34, 0.78, { surface: 1, strength: 0.24, reflection: 0.74 });
    handleMat = studioFinish(0x1f242c, 0.38, 0.36, { surface: 2, strength: 0.44, clearcoat: 0.30, reflection: 0.56, rimTint: 0xff5a6e });
    inlayMat = studioFinish(0x15181e, 0.66, 0.22, { surface: 0, strength: 0.24, reflection: 0.34 });
    pivotMat = studioFinish(0x525d68, 0.30, 0.82, { surface: 1, strength: 0.22, reflection: 0.80 });
    glowCore = glowCoreMaterial(clock, 0xffdcb0, 0xff2842, 2.6, 1.70);
    glowAura = glowAuraMaterial(clock, 0xff2a44, 0.42, 2.6);
    trailColors = [0xffe0b8, 0xff2a44];
  } else {
    // 'tactical' (K1 - CS:GO titanium & carbon balisong)
    edgeMat = studioFinish(0xe2eef5, 0.14, 0.94, { surface: 1, strength: 0.14, reflection: 0.98, rimTint: 0xb6e8ff });
    bladeMat = studioFinish(0xa6b9c4, 0.26, 0.86, { surface: 1, strength: 0.26, reflection: 0.88, rimTint: 0x9ce2ff });
    fullerMat = studioFinish(0x4b5c68, 0.36, 0.74, { surface: 1, strength: 0.24, reflection: 0.68 });
    spineMat = studioFinish(0x7d909c, 0.30, 0.82, { surface: 1, strength: 0.20, reflection: 0.80 });
    handleMat = studioFinish(0x3a4650, 0.36, 0.76, { surface: 1, strength: 0.24, reflection: 0.76, rimTint: 0x9bd6ff });
    inlayMat = studioFinish(0x232930, 0.44, 0.28, { surface: 2, strength: 0.44, reflection: 0.46 });
    pivotMat = studioFinish(0xc98b54, 0.28, 0.82, { surface: 1, strength: 0.18, reflection: 0.82, warmTint: 0xffd5a0 });
    glowCore = null;
    glowAura = null;
    trailColors = [0xf4fbff, 0x7bc6e8];
  }

  // Handle silhouette + 3 milled skeleton slots (each handle spans y=0..-0.158 around its tang pin!).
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
  handleOutline.forEach((pt, i) => (i === 0 ? handleShape.moveTo(pt[0], pt[1]) : pt.length === 4 ? handleShape.quadraticCurveTo(...pt) : handleShape.lineTo(...pt)));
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

      // Carbon/titanium side inlay strip.
      const strip = new THREE.Mesh(
        plateGeometry([[-0.0064, -0.020], [-0.0046, -0.020], [-0.0048, -0.146], [-0.0066, -0.146]], 0.0014, 0.0004),
        inlayMat,
      );
      strip.position.set(isSafe ? 0.0005 : -0.0005, 0, face * 0.0086);
      h.add(strip);

      // Pivot hardware (bronze Torx for tactical, glowing ring for luminous, machined alloy for shadow).
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0074, 0.0074, 0.0022, 20), pivotMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0, face * 0.0089);
      h.add(collar);

      if (style === 'luminous') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0058, 0.0012, 8, 20), glowCore);
        ring.position.set(0, 0, face * 0.0102);
        h.add(ring);
        const auraRing = new THREE.Mesh(new THREE.TorusGeometry(0.0058, 0.0028, 8, 20), glowAura);
        auraRing.position.set(0, 0, face * 0.0102);
        h.add(auraRing);
      } else {
        const torx = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.0012, 6), inlayMat);
        torx.rotation.x = Math.PI / 2;
        torx.position.set(0, 0, face * 0.0102);
        h.add(torx);
      }

      // Butt fastener.
      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.0018, 14), pivotMat);
      butt.rotation.x = Math.PI / 2;
      butt.position.set(0, -0.150, face * 0.0086);
      h.add(butt);
    }

    // Internal spacer barrels + style-specific glowing energy conduit inside the skeleton channel!
    for (const y of [0, -0.063, -0.109, -0.150]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(y === 0 ? 0.0062 : 0.0038, y === 0 ? 0.0062 : 0.0038, 0.0115, 14), inlayMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, y, 0);
      h.add(barrel);
    }
    if (glowCore && glowAura) {
      addGlowTube(h, [0, -0.026, 0], [0, -0.142, 0], 0.0017, 0.0046, glowCore, glowAura);
    }
    if (!isSafe) {
      // Compact butt latch on bite handle.
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.019, 0.006), pivotMat);
      latch.position.set(0, -0.166, 0);
      latch.rotation.z = 0.16;
      h.add(latch);
    }
    return h;
  }

  // True twin-tang mechanical hierarchy:
  // safeHandle sits at x = +0.0115 (gripped rail) -> safeTang at (0,0,0) -> bladeAxis -> biteTang at (-0.023,0,0) -> biteHandle!
  const safeHandle = makeHandle('RightGripRail', true);
  safeHandle.position.set(0.0115, 0, 0);
  root.add(safeHandle);

  const bladeAxis = new THREE.Group();
  bladeAxis.name = 'BladeFlipAxis';
  safeHandle.add(bladeAxis);

  // Blade sits centered between safeTang (0) and biteTang (-0.023), i.e. x = -0.0115 in bladeAxis space.
  const blade = new THREE.Group();
  blade.name = 'Blade';
  blade.position.set(-0.0115, 0, 0);
  bladeAxis.add(blade);

  const { rows, geometries } = buildBladeGeometry(style);
  const mats = [edgeMat, bladeMat, fullerMat, spineMat];
  geometries.forEach((geo, idx) => {
    const m = new THREE.Mesh(geo, mats[idx]);
    blade.add(m);
  });

  // Tang heel bridge connecting the two pivots cleanly.
  const tangBridge = new THREE.Mesh(
    plateGeometry([[-0.020, 0.010], [0.020, 0.010], [0.022, -0.004], [0.014, -0.012], [-0.014, -0.012], [-0.022, -0.004]], 0.0076, 0.0014),
    inlayMat,
  );
  blade.add(tangBridge);

  // Style-specific blade energy accents & spine serrations.
  if (style === 'luminous') {
    addGlowTube(blade, [-0.016, 0.018, 0], [-0.019, 0.122, 0], 0.0018, 0.0056, glowCore, glowAura);
    addGlowTube(blade, [-0.019, 0.122, 0], [0.016, 0.190, 0], 0.0015, 0.0050, glowCore, glowAura);
    addGlowTube(blade, [0.001, 0.024, 0], [0.006, 0.132, 0], 0.0013, 0.0042, glowCore, glowAura);
  } else if (style === 'shadow') {
    addGlowTube(blade, [-0.014, 0.022, 0], [-0.023, 0.128, 0], 0.0016, 0.0052, glowCore, glowAura);
    addGlowTube(blade, [-0.023, 0.128, 0], [0.015, 0.196, 0], 0.0014, 0.0046, glowCore, glowAura);
    // Aggressive spine serrations.
    for (let i = 0; i < 4; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.0075, 0.004), spineMat);
      tooth.position.set(0.016, 0.036 + i * 0.014, 0);
      tooth.rotation.z = -0.35;
      blade.add(tooth);
    }
  } else {
    // Precision jimping notches on tactical blade heel.
    for (let i = 0; i < 4; i++) {
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.004, 0.0045), fullerMat);
      notch.position.set(-0.015, 0.012 + i * 0.007, 0);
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
  bladeHeel.position.set(-0.014, 0.025, 0);
  blade.add(bladeHeel);

  // Bite handle pivoted on the second tang pin attached to bladeAxis!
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
  };
}

export function createKnifeViewmodel({ handStyle = DEFAULT_STYLES.hand, knifeStyle = DEFAULT_STYLES.knife } = {}) {
  const clock = { value: 0 };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.015, 14);
  const rig = new THREE.Group();
  rig.name = 'Knife viewmodel';
  scene.add(rig);

  // Rich studio + cyber dual-rim viewmodel lighting.
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x605268, 1.55);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff0dc, 2.25);
  keyLight.position.set(-2.2, 3.6, 2.6);
  const rimCool = new THREE.DirectionalLight(0x66dcff, 1.45);
  rimCool.position.set(2.8, 1.5, -2.5);
  const rimWarm = new THREE.DirectionalLight(0xff9a78, 0.72);
  rimWarm.position.set(-2.6, -0.8, -1.8);
  scene.add(keyLight, rimCool, rimWarm);

  const rightCluster = new THREE.Group();
  rightCluster.name = 'Right glove and grip';
  const leftCluster = new THREE.Group();
  leftCluster.name = 'Left glove';
  rig.add(rightCluster, leftCluster);

  // Mounted directly inside RightHand local space so idle palm seating, outer-thumb rollover,
  // outer-index Chaplin inspect, and icepick reverse grip stay mathematically anchored to hand anatomy!
  const spinHub = new THREE.Group();
  spinHub.name = 'BalisongSpinHub';

  const knifeMount = new THREE.Group();
  knifeMount.name = 'BalisongMount';
  spinHub.add(knifeMount);

  // Precomputed anatomical right-hand basis in rightCluster space (blade rising forward-up-left, wrist inline with forearm).
  const _hx = new THREE.Vector3();
  const _hy = new THREE.Vector3(-0.32, 0.20, -0.925).normalize();
  const _hz = new THREE.Vector3(0.76, 0.16, -0.22);
  _hz.addScaledVector(_hy, -_hz.dot(_hy)).normalize();
  _hx.crossVectors(_hy, _hz).normalize();
  const rightHandRestQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(_hx, _hy, _hz));

  let currentHandStyle = handStyle;
  let currentKnifeStyle = knifeStyle;
  let rightHand, leftHand, knife;
  const trail = createBladeTrail(0xf2ffff, 0x28e4ff, 22);
  rig.add(trail.mesh);

  function rebuildHands(style) {
    if (rightHand) {
      rightHand.root.remove(spinHub);
      rightCluster.remove(rightHand.root);
      rig.remove(rightHand.sleeve);
    }
    if (leftHand) {
      leftCluster.remove(leftHand.root);
      rig.remove(leftHand.sleeve);
    }
    currentHandStyle = style;
    rightHand = createArticulatedHand({ side: 'right', style, clock, sleeveParent: rig });
    leftHand = createArticulatedHand({ side: 'left', style, clock, sleeveParent: rig });
    rightHand.root.position.set(0, 0, 0);
    rightHand.root.quaternion.copy(rightHandRestQuat);
    rightHand.root.add(spinHub);
    rightCluster.add(rightHand.root);

    leftHand.root.position.set(0, 0, 0);
    leftHand.root.rotation.set(0, 0, 0);
    leftCluster.add(leftHand.root);
  }

  function rebuildKnife(style) {
    if (knife) knifeMount.remove(knife.root);
    currentKnifeStyle = style;
    knife = buildKnifeAssembly(style, clock);
    knifeMount.add(knife.root);
    trail.setColors(knife.trailColors[0], knife.trailColors[1]);
    trail.reset();
  }

  rebuildHands(currentHandStyle);
  rebuildKnife(currentKnifeStyle);

  // Animation state.
  let drawProgress = 1;
  let raised = 1;
  let holstered = 0;
  let slashTime = SLASH_TIME;
  let slashCombo = 0; // 0 = Slash A, 1 = Slash B
  let heavyTime = HEAVY_TIME;
  let inspecting = false;
  let inspectTime = 0;
  let inspectBlend = 0;

  let stride = 0, run = 0, air = 0, phase = 0, idle = 0, swayX = 0, swayY = 0;
  const wristPos = new THREE.Vector3();
  const shoulderHint = new THREE.Vector3();
  const dorsalDir = new THREE.Vector3();
  const tipPos = new THREE.Vector3();
  const heelPos = new THREE.Vector3();
  const poseBuf = {};
  const drawSample = new Float32Array(12);
  const slashSample = new Float32Array(7);
  const heavySample = new Float32Array(10);

  function resize(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  function draw() {
    drawProgress = 0;
    raised = 1;
    holstered = 0;
    slashTime = SLASH_TIME;
    slashCombo = 0;
    heavyTime = HEAVY_TIME;
    inspecting = false;
    inspectTime = inspectBlend = 0;
    trail.reset();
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
    slashTime = 0;
  }

  function heavySlash() {
    inspecting = false;
    slashTime = SLASH_TIME;
    heavyTime = 0;
  }

  function inspect(forceState) {
    if (typeof forceState === 'boolean') inspecting = forceState;
    else inspecting = !inspecting;
    if (inspecting) {
      inspectTime = 0;
      slashTime = SLASH_TIME;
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
    const cyber = district !== 'harbor';
    hemi.color.setHex(cyber ? 0xd8ecff : 0xf4ece2);
    hemi.groundColor.setHex(cyber ? 0x605268 : 0x9b8976);
    keyLight.color.setHex(cyber ? 0xfff0dc : 0xffe4c2);
    rimCool.color.setHex(cyber ? 0x66dcff : 0xc0ddf5);
    rimCool.intensity = cyber ? 1.45 : 0.92;
    rimWarm.color.setHex(cyber ? 0xff78a8 : 0xffd2a4);
    rimWarm.intensity = cyber ? 0.85 : 0.55;
  }

  function pose(dt) {
    const drawNorm = drawProgress;
    const stow = holstered;
    sampleTrack(DRAW_TRACK, drawNorm, drawSample);
    const [dx, dy, dz, dp, dyaw, droll, dHubZ, dHubX, dBlade, dBite, dOpen, dExt] = drawSample;

    const lightActive = slashTime < SLASH_TIME;
    const heavyActive = heavyTime < HEAVY_TIME;
    sampleTrack(slashCombo ? SLASH_A : SLASH_B, clamp(slashTime / SLASH_TIME, 0, 1), slashSample);
    sampleTrack(HEAVY_STAB, clamp(heavyTime / HEAVY_TIME, 0, 1), heavySample);
    const [sx, sy, sz, sp, syaw, sroll, sTrail] = lightActive ? slashSample : [0, 0, 0, 0, 0, 0, 0];
    const [hx, hy, hz, hp, hyaw, hroll, hHubY, hHubZ, hRev, hTrail] = heavyActive ? heavySample : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

    // Continuous CS:GO / CF Inspect Chaplin / Index-Knuckle Twirl!
    inspectBlend = damp(inspectBlend, inspecting && !lightActive && !heavyActive && drawNorm > 0.85 && !stow ? 1 : 0, 10, dt);
    const cyc = (inspectTime % INSPECT_CYCLE) / INSPECT_CYCLE;
    const cycAng = cyc * TAU;
    const insX = -0.070 * inspectBlend + Math.sin(cycAng) * 0.024 * inspectBlend;
    const insY = 0.050 * inspectBlend + Math.cos(cycAng * 2) * 0.015 * inspectBlend;
    const insZ = 0.040 * inspectBlend;
    const insPitch = (-0.24 + Math.sin(cycAng * 2) * 0.18) * inspectBlend;
    const insYaw = (0.32 + Math.cos(cycAng) * 0.22) * inspectBlend;
    const insRoll = (0.28 + Math.sin(cycAng) * 0.36) * inspectBlend;
    const insHubSpinZ = (-cycAng * 2) * inspectBlend;
    const insHubTiltX = (Math.sin(cycAng * 2) * 0.16) * inspectBlend;
    const insBlade = (Math.sin(cycAng * 2) * 0.36) * inspectBlend;
    const insBite = (Math.sin(cycAng * 2 - 0.55) * 1.45) * inspectBlend;

    // Combine blade/handle mechanical rotations cleanly!
    const bladeAng = dBlade + insBlade;
    const biteAng = dBite + insBite;
    knife.bladeAxis.rotation.set(0, 0, bladeAng);
    knife.biteAxis.rotation.set(0, 0, biteAng);

    // Anatomical external-pivot kinematics in RightHand local space:
    // 1. Idle/Slash: safe handle seated flush in cupped palm (y=+0.020, z=-0.035), blade past radial thumb/index (-X).
    // 2. Draw (Y2K Thumb Rollover): hub moves OUT to outer thumb knuckle (-0.072, +0.044, -0.072) clear of palm & open fingers!
    // 3. Inspect (Chaplin Twirl): hub moves OUT to outer index/middle knuckle (-0.024, +0.088, -0.074) clear of palm & splayed fingers!
    // 4. Heavy Stab (Icepick Reverse Grip): hub flips +PI around Z so blade extends past pinky (+X) & pommel caps right under thumb (-X)!
    let hubX = 0.000;
    let hubY = 0.0245;
    let hubZ = -0.0326;
    let mountX = -0.066;
    let mountY = 0.000;
    let mountZ = 0.000;
    let mountRotY = -0.59;
    let mountRotZ = Math.PI / 2;

    if (dExt > 0.001) {
      hubX = lerp(hubX, -0.074, dExt);
      hubY = lerp(hubY,  0.044, dExt);
      hubZ = lerp(hubZ, -0.074, dExt);
      mountX = lerp(mountX, -0.012, dExt);
      mountRotY = lerp(mountRotY, 0.0, dExt);
    }
    if (inspectBlend > 0.001) {
      hubX = lerp(hubX, -0.024, inspectBlend);
      hubY = lerp(hubY,  0.088, inspectBlend);
      hubZ = lerp(hubZ, -0.076, inspectBlend);
      mountX = lerp(mountX, -0.018, inspectBlend);
      mountRotY = lerp(mountRotY, 0.0, inspectBlend);
    }
    if (hRev > 0.001) {
      // Icepick reverse grip: flip +PI around Z so blade extends cleanly past pinky (+X),
      // while setting mountRotY = PI + 0.60 keeps safeHandle seated in upper fist & pommel capped squarely under thumb (-X)!
      hubX = lerp(hubX,  0.064, hRev);
      hubY = lerp(hubY,  0.0265, hRev);
      hubZ = lerp(hubZ, -0.0328, hRev);
      mountX = lerp(mountX, -0.082, hRev);
      mountRotY = lerp(mountRotY, Math.PI + 0.60, hRev);
    }

    spinHub.position.set(hubX, hubY, hubZ);
    spinHub.rotation.set(dHubX + insHubTiltX, hHubY * 0.15, dHubZ + hHubZ + insHubSpinZ, 'YXZ');
    knifeMount.position.set(mountX, mountY, mountZ);
    knifeMount.rotation.set(0, mountRotY, mountRotZ, 'ZXY');

    // Dynamic articulated hand finger posing!
    if (hRev > 0.01) {
      rightHand.setPose(lerpHandPose(HAND_POSES.knifeGrip, HAND_POSES.knifeReverse, hRev, poseBuf));
    } else if (inspectBlend > 0.02) {
      const splayAmt = clamp(inspectBlend * (0.82 + 0.18 * Math.sin(cycAng * 2)), 0, 1);
      rightHand.setPose(lerpHandPose(HAND_POSES.knifeGrip, HAND_POSES.knifeSplay, splayAmt, poseBuf));
    } else if (dOpen > 0.01) {
      rightHand.setPose(lerpHandPose(HAND_POSES.knifeGrip, HAND_POSES.knifePinch, dOpen, poseBuf));
    } else {
      rightHand.setPose(HAND_POSES.knifeGrip);
    }
    leftHand.setPose(HAND_POSES.knifeLeftIdle);

    // Camera-space combat framing (crisp CS:GO / Valorant proportions).
    const narrow = clamp(camera.aspect / 1.55, 0.45, 1.0);
    const enter = smoothstep(drawNorm, 0.05, 0.65);
    const swayScale = enter * (1 - clamp(Math.abs(sroll) * 0.55 + Math.abs(hroll) * 0.45, 0, 1));
    const lower = (1 - raised) * 0.55;
    const gait = Math.sin(phase) * stride;
    const step = Math.cos(phase * 2) * stride;
    const breath = Math.sin(idle) * 0.0042;

    // Translate both hands, the prop, and the trail below the viewport at the exchange.
    const belowFrame = 1 - smoothstep(drawNorm, 0, 0.12);
    rig.position.set(0.09 * stow * narrow, -0.68 * stow - 0.12 * belowFrame, 0.04 * stow);

    // Base ready pose for right hand + butterfly knife.
    const baseRX = 0.275;
    const baseRY = -0.220;
    const baseRZ = -0.565;
    const baseRPitch = 0.06;
    const baseRYaw = -0.06;
    const baseRRoll = 0.06;

    rightCluster.position.set(
      (baseRX + dx + sx + hx + insX + 0.026 * run + (gait * 0.016 - swayX * 0.24) * swayScale) * narrow,
      baseRY + dy + sy + hy + insY - lower - run * 0.042 - air * 0.024 + swayScale * (step * 0.010 + breath - swayY * 0.22),
      baseRZ + dz + sz + hz + insZ + run * 0.044,
    );
    rightCluster.rotation.set(
      baseRPitch + dp + sp + hp + insPitch - run * 0.18 - swayY * 0.65 * swayScale + stow * 0.25,
      baseRYaw + dyaw + syaw + hyaw + insYaw + swayX * 0.62 * swayScale + run * 0.14 - stow * 0.12,
      baseRRoll + droll + sroll + hroll + insRoll + (gait * 0.032 - swayX * 0.28) * swayScale + run * 0.16 - stow * 0.22,
      'YXZ',
    );

    // Left hand natural athletic counterbalance (shifts subtly during slashes/stabs without weird stretching).
    const counterX = -(sx + hx) * 0.18;
    const counterY = -Math.abs(sx + hx) * 0.14 - (1 - enter) * 0.20;
    leftCluster.position.set(
      (-0.275 - gait * 0.020 + counterX - swayX * 0.18) * narrow,
      -0.295 - lower + counterY - step * 0.009 - run * 0.035 - air * 0.022 + breath * 0.8 - swayY * 0.16,
      -0.625 + gait * 0.018 - run * 0.024 - Math.max(0, -hz) * 0.18,
    );
    leftCluster.rotation.set(
      -0.74 + run * 0.20 - swayY * 0.48 - hp * 0.14,
      0.34 + swayX * 0.45,
      -0.36 - gait * 0.042 - (sroll + hroll) * 0.10,
      'YXZ',
    );

    // Connect sculpted anatomical forearms from wrists to natural shoulder hints (NO rubber-tube stretching!).
    rightHand.root.updateMatrix();
    leftHand.root.updateMatrix();
    rightCluster.updateMatrix();
    leftCluster.updateMatrix();
    wristPos.copy(rightHand.wristMarker.position).applyMatrix4(rightHand.root.matrix).applyMatrix4(rightCluster.matrix);
    shoulderHint.set(0.46 * narrow, -0.36, -0.08);
    dorsalDir.set(0, 0, 1).applyQuaternion(rightHand.root.quaternion).applyQuaternion(rightCluster.quaternion);
    rightHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    wristPos.copy(leftHand.wristMarker.position).applyMatrix4(leftHand.root.matrix).applyMatrix4(leftCluster.matrix);
    shoulderHint.set(-0.52 * narrow, -0.60, -0.16);
    dorsalDir.set(0, 0, 1).applyQuaternion(leftHand.root.quaternion).applyQuaternion(leftCluster.quaternion);
    leftHand.updateSleeve(wristPos, shoulderHint, dorsalDir);

    rig.visible = raised > 0.035 && drawNorm > 0 && stow < 1;

    // Update dynamic 3D blade ribbon trail on fast flips, inspect spins, slashes, and heavy stabs!
    if (dt > 0 && rig.visible) {
      rig.updateMatrixWorld(true);
      knife.bladeTip.getWorldPosition(tipPos);
      knife.bladeHeel.getWorldPosition(heelPos);
      rig.worldToLocal(tipPos);
      rig.worldToLocal(heelPos);

      const drawTrail = drawNorm > 0.12 && drawNorm < 0.82 ? 0.62 * Math.sin(((drawNorm - 0.12) / 0.70) * Math.PI) : 0;
      const inspectTrail = inspectBlend * (currentKnifeStyle === 'luminous' ? 0.62 : 0.34);
      const styleGain = currentKnifeStyle === 'luminous' ? 1.15 : currentKnifeStyle === 'shadow' ? 0.96 : 0.72;
      const energy = clamp(Math.max(drawTrail, inspectTrail, sTrail, hTrail) * styleGain, 0, 1) * (1 - smoothstep(stow, 0.05, 0.88));
      trail.push(tipPos, heelPos, energy);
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
    clock.value = (clock.value + dt) % 60;

    // Equipment progress is authoritative in matches; the armory's draw() runs its own clock.
    drawProgress = equip === undefined ? Math.min(1, drawProgress + dt / DRAW_VISUAL_TIME) : clamp(equip, 0, 1);
    raised = clamp(raise, 0, 1);
    holstered = stow;
    slashTime = Math.min(SLASH_TIME, slashTime + dt);
    heavyTime = Math.min(HEAVY_TIME, heavyTime + dt);
    if (inspecting) inspectTime += dt;

    const move = clamp(moving, 0, 1);
    stride = damp(stride, grounded ? move : 0, 11, dt);
    run = damp(run, sprinting && grounded ? move : 0, 9, dt);
    air = damp(air, grounded ? 0 : 1, 8, dt);
    swayX = damp(swayX, clamp(lookX * 0.0018, -0.072, 0.072), 15, dt);
    swayY = damp(swayY, clamp(lookY * 0.0017, -0.063, 0.063), 15, dt);
    phase = (phase + dt * (1.8 + stride * (5.6 + run * 3.1))) % TAU;
    idle = (idle + dt * 1.25) % TAU;

    pose(dt);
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
  };
}
