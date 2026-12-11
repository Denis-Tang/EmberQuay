import * as THREE from 'three';
import {
  addGlowTube,
  glowAuraMaterial,
  glowCoreMaterial,
  holoPanelMaterial,
  loftRings,
  plateGeometry,
  studioFinish,
} from './weapon-fx.js';

const UP = new THREE.Vector3(0, 1, 0);

// Sculpted anatomical palm in canonical hand-local space:
// +Y = distal (toward fingertips), +Z = dorsal (back of hand), +X = radial (thumb side for right hand; mirrored for left).
function buildPalmGeometry(mirror = 1) {
  const sections = [
    // [y, halfWidthX, thickBackZ, thickPalmZ, offsetX, offsetZ, arch]
    [-0.058, 0.031, 0.017, 0.017,  0.000,  0.000, 0.001], // Wrist collar
    [-0.040, 0.036, 0.019, 0.021,  0.004, -0.001, 0.002], // Carpal heel
    [-0.018, 0.043, 0.020, 0.025,  0.009, -0.002, 0.003], // Thenar bulge (thumb muscle)
    [ 0.006, 0.046, 0.020, 0.023,  0.007, -0.001, 0.004], // Mid palm
    [ 0.028, 0.045, 0.019, 0.019,  0.003,  0.001, 0.005], // Upper metacarpal
    [ 0.046, 0.043, 0.017, 0.015,  0.000,  0.002, 0.005], // Knuckle ridge
    [ 0.056, 0.036, 0.011, 0.010, -0.001,  0.001, 0.003], // Interdigital bevel
  ];
  const segs = 16;
  const rings = sections.map(([y, rx, zb, zp, ox, oz, arch]) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Squared-off anatomical cross-section (flatter palm and subtly arched back).
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.84) * rx + ox;
      const baseZ = (sa >= 0 ? zb : zp) * Math.sign(sa) * Math.pow(Math.abs(sa), 0.88);
      // Slight palm concavity on volar side + metacarpal dorsal arch.
      const cup = sa < 0 ? 0.0035 * (1 - ca * ca) : arch * (1 - ca * ca);
      // Subtle thenar muscle pad on +X volar side near lower palm.
      const thenar = (y > -0.044 && y < 0.015 && ca > 0.15 && sa < 0.1) ? -0.0055 * ca * (1 - Math.abs(y + 0.015) / 0.032) : 0;
      const sz = baseZ + oz + cup + thenar;
      ring.push([sx * mirror, y, sz]);
    }
    if (mirror < 0) ring.reverse();
    return ring;
  });
  return loftRings(rings, { capStart: true, capEnd: true });
}

// Sculpted anatomical finger phalanx extending along +Y from 0 to len.
// When tipRound is true, builds a smooth hemispherical dome with unified pole normal
// (eliminates the flat-capped dark pin-ring artifact on fingertips).
function buildPhalanxGeometry(rBase, rTip, len, flat = 0.86, tipRound = false) {
  const segs = tipRound ? 16 : 12;
  if (tipRound) {
    const bodyLen = len * 0.72;
    const domeLen = len - bodyLen;
    const rows = [
      [0.00, 1.00],
      [0.24, 0.94],
      [0.50, 0.88],
      [0.72, 0.82],
    ];
    const rings = rows.map(([f, scale]) => {
      const r = THREE.MathUtils.lerp(rBase, rTip, f) * scale;
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        ring.push([Math.cos(a) * r, f * len, Math.sin(a) * r * flat]);
      }
      return ring;
    });
    const rNeck = THREE.MathUtils.lerp(rBase, rTip, 0.72) * 0.82;
    for (const phi of [0.22, 0.48, 0.76, 1.04, 1.32, 1.54]) {
      const r = Math.max(0.0001, rNeck * Math.cos(phi));
      const y = bodyLen + domeLen * Math.sin(phi);
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        ring.push([Math.cos(a) * r, y, Math.sin(a) * r * flat]);
      }
      rings.push(ring);
    }
    const geo = loftRings(rings, { capStart: true, capEnd: true });
    const nrm = geo.attributes.normal;
    nrm.setXYZ(nrm.count - 1, 0, 1, 0);
    nrm.needsUpdate = true;
    return geo;
  }
  const steps = [0, 0.16, 0.50, 0.84, 1.0];
  const rings = steps.map((t) => {
    const r = THREE.MathUtils.lerp(rBase, rTip, t) * (1 - 0.05 * Math.sin(t * Math.PI));
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push([Math.cos(a) * r, t * len, Math.sin(a) * r * flat]);
    }
    return ring;
  });
  return loftRings(rings, { capStart: true, capEnd: true });
}

// Anatomical curved fingernail conforming flush to the tapered dorsal surface of the fingertip.
function buildCurvedNailGeometry(rBase, rTip, len, flat = 0.84) {
  const uSteps = 8;
  const vSteps = 6;
  const positions = [];
  const uvs = [];
  const indices = [];

  const radiusAt = (t) => {
    const bodyT = Math.min(t, 0.72);
    const scale = THREE.MathUtils.lerp(1.0, 0.82, bodyT / 0.72);
    let r = THREE.MathUtils.lerp(rBase, rTip, bodyT) * scale;
    if (t > 0.72) {
      const u = THREE.MathUtils.clamp((t - 0.72) / 0.28, 0, 1);
      r *= Math.sqrt(Math.max(0.08, 1 - u * u * 0.88));
    }
    return r;
  };

  const tStart = 0.42;
  const tEnd = 0.86;
  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    const t = THREE.MathUtils.lerp(tStart, tEnd, v);
    const y = t * len;
    const r = radiusAt(t);
    const halfArc = 0.62 * Math.sin(THREE.MathUtils.clamp(v * 0.86 + 0.07, 0.05, 0.95) * Math.PI) ** 0.35;
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const ang = Math.PI / 2 + (u * 2 - 1) * halfArc;
      const edgeTuck = Math.cos((u * 2 - 1) * (Math.PI / 2)) * 0.00055 - 0.00018;
      positions.push(Math.cos(ang) * (r + edgeTuck), y, Math.sin(ang) * (r * flat + edgeTuck));
      uvs.push(u, v);
    }
  }
  const stride = uSteps + 1;
  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted organic thenar eminence bridging the wrist/radial palm into the ~45deg forward-sloping thumb metacarpal.
function buildThenarBlendGeometry(mirror = 1) {
  const sections = [
    [0.014, -0.046, -0.005, 0.017, 0.015],
    [0.026, -0.033, -0.011, 0.020, 0.017],
    [0.035, -0.019, -0.017, 0.019, 0.016],
    [0.040, -0.005, -0.024, 0.016, 0.014],
    [0.043,  0.008, -0.030, 0.011, 0.010],
  ];
  const segs = 14;
  const rings = sections.map(([cx, cy, cz, rx, rz]) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push([
        (cx + Math.cos(a) * rx) * mirror,
        cy + Math.sin(a) * rz * 0.42,
        cz + Math.sin(a) * rz,
      ]);
    }
    if (mirror < 0) ring.reverse();
    return ring;
  });
  return loftRings(rings, { capStart: true, capEnd: true });
}

// Sculpted forearm sleeve extending from y=0 (elbow end) to y=1 (wrist end), scaled dynamically along Y.
function buildForearmGeometry(style, mirror = 1) {
  const segs = 24;
  const rows = 20;
  const rings = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    // Anatomical taper: muscular forearm near elbow -> slim oval wrist.
    const rx = THREE.MathUtils.lerp(0.062, 0.033, Math.pow(t, 0.82)) * (1 + 0.08 * Math.sin(t * Math.PI));
    const rz = rx * 0.82;
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let fold = 0;
      if (style === 'tactical') {
        const bunch = Math.exp(-Math.pow((t - 0.74) / 0.14, 2));
        fold = (0.025 + 0.055 * bunch) * Math.sin(t * 28 + Math.cos(a * 2 + t * 5) * 1.4);
      } else if (style === 'shadow') {
        fold = 0.022 * Math.sin(t * 22 + a * 2);
      } else {
        fold = 0.01 * Math.cos(t * 14);
      }
      const x = ca * rx * (1 + fold) - mirror * 0.006 * Math.sin(t * Math.PI);
      const z = sa * rz * (1 + fold * 0.85);
      ring.push([x, t, z]);
    }
    rings.push(ring);
  }
  return loftRings(rings, { capStart: true, capEnd: false });
}

function makePalette(style, clock) {
  if (style === 'luminous') {
    return {
      palm: studioFinish(0x232c35, 0.68, 0.16, { surface: 0, strength: 0.24, reflection: 0.36, rimTint: 0x56ecff }),
      back: studioFinish(0xdbe3ea, 0.26, 0.14, { surface: 0, strength: 0.12, clearcoat: 0.82, reflection: 0.62, rimTint: 0x62f2ff }),
      armor: studioFinish(0xe6eef4, 0.22, 0.22, { surface: 0, strength: 0.10, clearcoat: 0.88, reflection: 0.68, rimTint: 0x6ff5ff }),
      joint: studioFinish(0x3a4854, 0.34, 0.72, { surface: 1, strength: 0.22, reflection: 0.75, rimTint: 0x8ef5ff }),
      trim: studioFinish(0x9fb3c2, 0.24, 0.84, { surface: 1, strength: 0.18, reflection: 0.85 }),
      sleeve: studioFinish(0x202730, 0.56, 0.18, { surface: 2, strength: 0.34, reflection: 0.36, rimTint: 0x5ceeff }),
      cuff: studioFinish(0xd5dee6, 0.28, 0.20, { surface: 0, strength: 0.12, clearcoat: 0.76, reflection: 0.60 }),
      accentCore: glowCoreMaterial(clock, 0xe8ffff, 0x38e8ff, 2.8, 1.75),
      accentAura: glowAuraMaterial(clock, 0x36e6ff, 0.44, 2.8),
      wristHolo: holoPanelMaterial(clock, 0x4ef2ff, 1),
      skin: null,
      nail: null,
      tape: null,
    };
  }
  if (style === 'shadow') {
    return {
      palm: studioFinish(0x1b1f24, 0.78, 0.08, { surface: 0, strength: 0.30, reflection: 0.24, rimTint: 0xff5a6f }),
      back: studioFinish(0x1f242b, 0.64, 0.16, { surface: 2, strength: 0.38, reflection: 0.38, rimTint: 0xff6b7a }),
      armor: studioFinish(0x232933, 0.42, 0.34, { surface: 2, strength: 0.42, clearcoat: 0.35, reflection: 0.56, rimTint: 0xff5e72 }),
      joint: studioFinish(0x313842, 0.52, 0.46, { surface: 1, strength: 0.24, reflection: 0.52 }),
      trim: studioFinish(0xb24a3c, 0.36, 0.68, { surface: 1, strength: 0.20, reflection: 0.68, rimTint: 0xff7060 }),
      sleeve: studioFinish(0x1a1e24, 0.74, 0.08, { surface: 3, strength: 0.34, reflection: 0.24, rimTint: 0x70b8ff }),
      cuff: studioFinish(0x282f38, 0.46, 0.44, { surface: 1, strength: 0.22, reflection: 0.52 }),
      accentCore: glowCoreMaterial(clock, 0xffd0c0, 0xff2f4a, 2.3, 1.55),
      accentAura: glowAuraMaterial(clock, 0xff3048, 0.36, 2.3),
      wristHolo: null,
      skin: studioFinish(0xd5a488, 0.56, 0.0, { surface: 5, strength: 0.18, reflection: 0.16, rimTint: 0x90d0ff, warmTint: 0xffbf9a }),
      nail: studioFinish(0xe5c3b2, 0.34, 0.04, { surface: 0, strength: 0.08, clearcoat: 0.4, reflection: 0.26 }),
      tape: studioFinish(0x2b3037, 0.88, 0.0, { surface: 3, strength: 0.38, reflection: 0.12 }),
    };
  }
  // 'tactical' (H1 - CS:GO realistic spec-ops)
  return {
    palm: studioFinish(0x252b30, 0.76, 0.06, { surface: 0, strength: 0.34, reflection: 0.26 }),
    back: studioFinish(0x2b3238, 0.68, 0.08, { surface: 3, strength: 0.38, reflection: 0.30 }),
    armor: studioFinish(0x4a555e, 0.38, 0.54, { surface: 1, strength: 0.28, reflection: 0.64, rimTint: 0x9bd6ff }),
    joint: studioFinish(0x364048, 0.56, 0.28, { surface: 0, strength: 0.24, reflection: 0.38 }),
    trim: studioFinish(0x7c8a92, 0.42, 0.66, { surface: 1, strength: 0.22, reflection: 0.64 }),
    sleeve: studioFinish(0x3e4a44, 0.78, 0.04, { surface: 3, strength: 0.44, reflection: 0.18 }),
    cuff: studioFinish(0x2b3438, 0.66, 0.16, { surface: 0, strength: 0.26, reflection: 0.30 }),
    accentCore: glowCoreMaterial(clock, 0xfff0c8, 0xff9a38, 1.5, 1.35),
    accentAura: glowAuraMaterial(clock, 0xff9935, 0.30, 1.5),
    wristHolo: null,
    skin: null,
    nail: null,
    tape: null,
  };
}

// Finger specs in canonical hand space (+Y distal, +Z dorsal, +X radial for right hand).
const FINGER_SPECS = [
  { name: 'Index',  x:  0.030, y: 0.050, z: 0.002, r: 0.0112, len: [0.037, 0.025, 0.021], splay:  0.07 },
  { name: 'Middle', x:  0.009, y: 0.054, z: 0.004, r: 0.0118, len: [0.042, 0.028, 0.022], splay:  0.01 },
  { name: 'Ring',   x: -0.013, y: 0.050, z: 0.002, r: 0.0110, len: [0.038, 0.025, 0.020], splay: -0.05 },
  { name: 'Pinky',  x: -0.032, y: 0.042, z: -0.001, r: 0.0095, len: [0.030, 0.020, 0.017], splay: -0.11 },
];

export const HAND_POSES = Object.freeze({
  relaxed: {
    Index:  { mcp: 0.34, pip: 0.42, dip: 0.25, splay:  0.08 },
    Middle: { mcp: 0.40, pip: 0.48, dip: 0.28, splay:  0.01 },
    Ring:   { mcp: 0.48, pip: 0.56, dip: 0.34, splay: -0.05 },
    Pinky:  { mcp: 0.56, pip: 0.62, dip: 0.38, splay: -0.11 },
    Thumb:  { cmcX: 0.38, cmcY: 0.42, cmcZ: 0.44, mcp: 0.24, ip: 0.22 },
  },
  // Mathematically verified OBB zero-clipping CS2 diagonal overhand saber grip on butterfly knife.
  knifeGrip: {
    Index:  { mcp: 1.05, pip: 1.42, dip: 0.68, splay:  0.04 },
    Middle: { mcp: 1.37, pip: 1.42, dip: 0.40, splay:  0.00 },
    Ring:   { mcp: 1.41, pip: 1.26, dip: 0.56, splay: -0.03 },
    Pinky:  { mcp: 1.37, pip: 1.10, dip: 0.52, splay: -0.06 },
    Thumb:  { cmcX: 0.80, cmcY: 0.01, cmcZ: -0.15, mcpOpp: -2.84, mcp: 0.65, ip: 0.40, mcpRoll: 0.00 },
  },
  // Heavy thrust saber lock: fingers cinch solidly, thumb drives forward along outer spine bolster.
  knifeThrust: {
    Index:  { mcp: 1.07, pip: 1.44, dip: 0.68, splay:  0.03 },
    Middle: { mcp: 1.38, pip: 1.44, dip: 0.42, splay:  0.00 },
    Ring:   { mcp: 1.42, pip: 1.28, dip: 0.58, splay: -0.03 },
    Pinky:  { mcp: 1.38, pip: 1.12, dip: 0.54, splay: -0.06 },
    Thumb:  { cmcX: 0.78, cmcY: 0.02, cmcZ: -0.18, mcpOpp: -2.88, mcp: 0.60, ip: 0.34, mcpRoll: 0.00 },
  },
  // CS:GO Y2K Thumb Rollover pinch: thumb + index guide rollover outside palm, lower 3 fingers open flat & clear!
  knifePinch: {
    Index:  { mcp: 0.36, pip: 0.50, dip: 0.28, splay:  0.14 },
    Middle: { mcp: -0.04, pip: 0.08, dip: 0.06, splay: -0.04 },
    Ring:   { mcp: -0.06, pip: 0.08, dip: 0.06, splay: -0.12 },
    Pinky:  { mcp: -0.08, pip: 0.08, dip: 0.06, splay: -0.20 },
    Thumb:  { cmcX: 0.52, cmcY: 0.18, cmcZ: -0.16, mcpOpp: -0.35, mcp: 0.24, ip: 0.18, mcpRoll: 0.04 },
  },
  // Open splayed flourish during inspect continuous Chaplin / index-knuckle twirl.
  knifeSplay: {
    Index:  { mcp: 0.14, pip: 0.18, dip: 0.10, splay:  0.15 },
    Middle: { mcp: 0.08, pip: 0.14, dip: 0.06, splay:  0.02 },
    Ring:   { mcp: -0.02, pip: 0.12, dip: 0.06, splay: -0.10 },
    Pinky:  { mcp: -0.06, pip: 0.12, dip: 0.06, splay: -0.18 },
    Thumb:  { cmcX: 0.42, cmcY: 0.12, cmcZ: -0.24, mcpOpp: -0.20, mcp: 0.18, ip: 0.14, mcpRoll: 0.00 },
  },
  // Tight icepick reverse-grip fist (retained for backward compatibility).
  knifeReverse: {
    Index:  { mcp: 1.26, pip: 1.38, dip: 0.66, splay:  0.02 },
    Middle: { mcp: 1.28, pip: 1.40, dip: 0.66, splay:  0.00 },
    Ring:   { mcp: 1.28, pip: 1.38, dip: 0.62, splay: -0.02 },
    Pinky:  { mcp: 1.22, pip: 1.30, dip: 0.56, splay: -0.05 },
    Thumb:  { cmcX: 0.16, cmcY: 0.52, cmcZ: 0.42, mcpOpp: 0.00, mcp: 0.54, ip: 0.50, mcpRoll: 0.00 },
  },
  // Right hand holding pistol grip of rifle / sniper (index extended straight onto trigger face).
  gunRight: {
    Index:  { mcp: 0.28, pip: 0.44, dip: 0.30, splay:  0.00 },
    Middle: { mcp: 0.84, pip: 1.06, dip: 0.62, splay:  0.00 },
    Ring:   { mcp: 0.88, pip: 1.10, dip: 0.64, splay: -0.03 },
    Pinky:  { mcp: 0.92, pip: 1.10, dip: 0.64, splay: -0.06 },
    Thumb:  { cmcX: 0.56, cmcY: 0.22, cmcZ: 0.20, mcp: 0.36, ip: 0.24 },
  },
  // Left hand thumb-break wrap around vertical foregrip (R1 Tactical & R3 Shadow).
  gunLeftForegrip: {
    Index:  { mcp: 0.88, pip: 1.10, dip: 0.64, splay:  0.04 },
    Middle: { mcp: 0.94, pip: 1.16, dip: 0.68, splay:  0.01 },
    Ring:   { mcp: 0.98, pip: 1.18, dip: 0.68, splay: -0.04 },
    Pinky:  { mcp: 1.00, pip: 1.16, dip: 0.66, splay: -0.09 },
    Thumb:  { cmcX: 0.54, cmcY: 0.20, cmcZ: 0.18, mcp: 0.30, ip: 0.22 },
  },
  // Left hand tactical C-clamp / palm cradle hugging underside & left rail of handguard (R2, S1, S2, S3).
  gunLeftHandguard: {
    Index:  { mcp: 0.50, pip: 0.66, dip: 0.38, splay:  0.06 },
    Middle: { mcp: 0.56, pip: 0.72, dip: 0.42, splay:  0.02 },
    Ring:   { mcp: 0.64, pip: 0.78, dip: 0.46, splay: -0.04 },
    Pinky:  { mcp: 0.70, pip: 0.82, dip: 0.48, splay: -0.10 },
    Thumb:  { cmcX: 0.26, cmcY: 0.04, cmcZ: -0.04, mcp: 0.16, ip: 0.10 },
  },
  // Default left hand firearm pose alias.
  gunLeft: {
    Index:  { mcp: 0.50, pip: 0.66, dip: 0.38, splay:  0.06 },
    Middle: { mcp: 0.56, pip: 0.72, dip: 0.42, splay:  0.02 },
    Ring:   { mcp: 0.64, pip: 0.78, dip: 0.46, splay: -0.04 },
    Pinky:  { mcp: 0.70, pip: 0.82, dip: 0.48, splay: -0.10 },
    Thumb:  { cmcX: 0.26, cmcY: 0.04, cmcZ: -0.04, mcp: 0.16, ip: 0.10 },
  },
  // Left hand gripping reload cell/mag.
  gunReload: {
    Index:  { mcp: 0.88, pip: 1.04, dip: 0.58, splay:  0.06 },
    Middle: { mcp: 0.94, pip: 1.10, dip: 0.62, splay:  0.00 },
    Ring:   { mcp: 0.98, pip: 1.12, dip: 0.64, splay: -0.04 },
    Pinky:  { mcp: 1.00, pip: 1.12, dip: 0.62, splay: -0.08 },
    Thumb:  { cmcX: 0.44, cmcY: 0.14, cmcZ: 0.10, mcp: 0.30, ip: 0.22 },
  },
  // Left hand balanced combat pose during butterfly knife usage.
  knifeLeftIdle: {
    Index:  { mcp: 0.30, pip: 0.38, dip: 0.20, splay:  0.10 },
    Middle: { mcp: 0.36, pip: 0.44, dip: 0.24, splay:  0.02 },
    Ring:   { mcp: 0.46, pip: 0.54, dip: 0.30, splay: -0.06 },
    Pinky:  { mcp: 0.56, pip: 0.62, dip: 0.34, splay: -0.14 },
    Thumb:  { cmcX: 0.46, cmcY: 0.24, cmcZ: -0.34, mcpOpp: 0.00, mcp: 0.22, ip: 0.16, mcpRoll: 0.00 },
  },
});

export function lerpHandPose(a, b, t, out = {}) {
  const k = THREE.MathUtils.clamp(t, 0, 1);
  for (const name of ['Index', 'Middle', 'Ring', 'Pinky']) {
    const fa = a[name], fb = b[name];
    out[name] = {
      mcp: THREE.MathUtils.lerp(fa.mcp, fb.mcp, k),
      pip: THREE.MathUtils.lerp(fa.pip, fb.pip, k),
      dip: THREE.MathUtils.lerp(fa.dip, fb.dip, k),
      splay: THREE.MathUtils.lerp(fa.splay, fb.splay, k),
    };
  }
  const ta = a.Thumb, tb = b.Thumb;
  out.Thumb = {
    cmcX: THREE.MathUtils.lerp(ta.cmcX, tb.cmcX, k),
    cmcY: THREE.MathUtils.lerp(ta.cmcY, tb.cmcY, k),
    cmcZ: THREE.MathUtils.lerp(ta.cmcZ, tb.cmcZ, k),
    mcpOpp: THREE.MathUtils.lerp(ta.mcpOpp || 0, tb.mcpOpp || 0, k),
    mcpRoll: THREE.MathUtils.lerp(ta.mcpRoll || 0, tb.mcpRoll || 0, k),
    mcp: THREE.MathUtils.lerp(ta.mcp, tb.mcp, k),
    ip: THREE.MathUtils.lerp(ta.ip, tb.ip, k),
  };
  return out;
}

// Create one fully articulated anatomical hand + sculpted forearm sleeve.
export function createArticulatedHand({ side = 'right', style = 'shadow', clock = { value: 0 }, sleeveParent = null, extendForearm = false }) {
  // Anatomical right-hand rule: +Y distal, +Z dorsal => Right hand radial (thumb) is -X; Left hand radial (thumb) is +X.
  const mirror = side === 'right' ? -1 : 1;
  const label = side === 'right' ? 'Right' : 'Left';
  const pal = makePalette(style, clock);
  const root = new THREE.Group();
  root.name = `${label}Hand`;

  // Anatomical markers used by tests and sleeve anchoring.
  function marker(parent, name, x, y, z) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }

  const wristMarker = marker(root, `${label}Wrist`, 0, -0.056, 0);
  marker(root, `${label}PalmDorsal`, 0, 0.004, 0.025);
  marker(root, `${label}PalmVolar`, 0, 0.004, -0.025);

  // Main lofted palm mesh.
  const palmMesh = new THREE.Mesh(buildPalmGeometry(mirror), pal.palm);
  palmMesh.name = `${label}Palm`;
  root.add(palmMesh);

  // Sculpted dorsal armor / back-of-hand shell (distinct per style!).
  const dorsalShell = new THREE.Group();
  dorsalShell.name = `${label}DorsalShell`;
  root.add(dorsalShell);

  if (style === 'tactical') {
    // 4-ridge molded titanium knuckle guard + stitched leather backplate.
    const backPlate = new THREE.Mesh(
      plateGeometry([[-0.036, -0.024], [0.038, -0.022], [0.040, 0.036], [0.024, 0.048], [-0.028, 0.044], [-0.038, 0.020]], 0.009, 0.003),
      pal.back,
    );
    backPlate.position.set(0.002 * mirror, 0.004, 0.017);
    if (mirror < 0) backPlate.scale.x = -1;
    dorsalShell.add(backPlate);

    const knuckleBar = new THREE.Mesh(
      plateGeometry([[-0.037, -0.012], [0.038, -0.009], [0.041, 0.008], [0.028, 0.015], [-0.028, 0.012], [-0.039, 0.004]], 0.013, 0.0045),
      pal.armor,
    );
    knuckleBar.position.set(0.001 * mirror, 0.039, 0.020);
    if (mirror < 0) knuckleBar.scale.x = -1;
    dorsalShell.add(knuckleBar);

    for (let i = 0; i < 4; i++) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 8), pal.armor);
      dome.scale.set(1.0, 0.85, 0.62);
      dome.position.set((0.028 - i * 0.019) * mirror, 0.043 - Math.abs(i - 1.2) * 0.003, 0.024);
      dorsalShell.add(dome);
    }
  } else if (style === 'luminous') {
    // Pearl-white ceramic split dorsal carapace + glowing cyan vein channels!
    const upperCarapace = new THREE.Mesh(
      plateGeometry([[-0.036, 0.004], [0.038, 0.008], [0.041, 0.042], [0.024, 0.052], [-0.026, 0.048], [-0.039, 0.030]], 0.011, 0.0035),
      pal.armor,
    );
    upperCarapace.position.set(0.001 * mirror, 0.001, 0.019);
    if (mirror < 0) upperCarapace.scale.x = -1;
    dorsalShell.add(upperCarapace);

    const lowerCarapace = new THREE.Mesh(
      plateGeometry([[-0.032, -0.042], [0.034, -0.040], [0.037, -0.002], [-0.034, -0.005]], 0.010, 0.003),
      pal.back,
    );
    lowerCarapace.position.set(0.001 * mirror, 0.001, 0.018);
    if (mirror < 0) lowerCarapace.scale.x = -1;
    dorsalShell.add(lowerCarapace);

    // Glowing ice-cyan dorsal energy veins.
    addGlowTube(dorsalShell, [0.008 * mirror, -0.050, 0.022], [0.022 * mirror, 0.038, 0.025], 0.0022, 0.0052, pal.accentCore, pal.accentAura);
    addGlowTube(dorsalShell, [-0.006 * mirror, -0.050, 0.022], [-0.016 * mirror, 0.034, 0.024], 0.0018, 0.0044, pal.accentCore, pal.accentAura);
  } else {
    // 'shadow': Faceted obsidian carbon dorsal armor + crimson/bronze metallic bevel trim.
    const hexTrim = new THREE.Mesh(
      plateGeometry([[-0.037, -0.028], [0.039, -0.024], [0.043, 0.036], [0.024, 0.048], [-0.026, 0.044], [-0.039, 0.022]], 0.007, 0.002),
      pal.trim,
    );
    hexTrim.position.set(0.001 * mirror, 0.003, 0.0185);
    if (mirror < 0) hexTrim.scale.x = -1;
    dorsalShell.add(hexTrim);

    const carbonPlate = new THREE.Mesh(
      plateGeometry([[-0.033, -0.024], [0.035, -0.020], [0.039, 0.032], [0.022, 0.044], [-0.023, 0.040], [-0.035, 0.019]], 0.010, 0.0032),
      pal.armor,
    );
    carbonPlate.position.set(0.001 * mirror, 0.003, 0.020);
    if (mirror < 0) carbonPlate.scale.x = -1;
    dorsalShell.add(carbonPlate);

    for (let i = 0; i < 4; i++) {
      const facet = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.008), pal.armor);
      facet.position.set((0.027 - i * 0.0185) * mirror, 0.038 - Math.abs(i - 1.2) * 0.003, 0.0245);
      facet.rotation.x = 0.24;
      dorsalShell.add(facet);
    }
  }

  // Wrist guard collar on hand base.
  const wristRing = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.037, 0.022, 20), pal.cuff);
  wristRing.scale.set(1.05, 1, 0.72);
  wristRing.position.set(0, -0.049, 0);
  root.add(wristRing);

  // Build 4 articulated fingers (Index, Middle, Ring, Pinky).
  const digits = {};
  for (const spec of FINGER_SPECS) {
    const mcp = new THREE.Group();
    mcp.name = `${label}${spec.name}MCP`;
    mcp.position.set(spec.x * mirror, spec.y, spec.z);
    root.add(mcp);

    const [l0, l1, l2] = spec.len;
    const exposedSkin = style === 'shadow';
    const matProx = style === 'luminous' ? pal.palm : pal.back;
    const matMid = exposedSkin ? pal.skin : (style === 'luminous' ? pal.palm : pal.palm);
    const matDist = exposedSkin ? pal.skin : pal.palm;

    // Proximal phalanx.
    const proxMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r, spec.r * 0.90, l0), matProx);
    mcp.add(proxMesh);

    // Knuckle dorsal armor / pad on proximal segment.
    const knucklePad = new THREE.Mesh(
      new THREE.BoxGeometry(spec.r * 1.48, l0 * 0.56, spec.r * 0.62),
      style === 'luminous' ? pal.armor : style === 'tactical' ? pal.armor : pal.back,
    );
    knucklePad.name = `${label}${spec.name}KnucklePad`;
    knucklePad.position.set(0, l0 * 0.42, spec.r * 0.72);
    mcp.add(knucklePad);

    if (style === 'luminous') {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.45, spec.r * 0.45, spec.r * 1.75, 10), pal.joint);
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(0, l0, spec.r * 0.35);
      mcp.add(hinge);
    }

    // Middle phalanx (PIP).
    const pip = new THREE.Group();
    pip.name = `${label}${spec.name}PIP`;
    pip.position.set(0, l0, 0);
    mcp.add(pip);

    const midMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r * 0.89, spec.r * 0.78, l1), matMid);
    pip.add(midMesh);

    if (style === 'luminous') {
      const plateMid = new THREE.Mesh(new THREE.BoxGeometry(spec.r * 1.32, l1 * 0.72, spec.r * 0.48), pal.armor);
      plateMid.position.set(0, l1 * 0.50, spec.r * 0.62);
      pip.add(plateMid);
    } else if (style === 'shadow' && side === 'right' && (spec.name === 'Index' || spec.name === 'Middle')) {
      // Tactical athletic finger tape wrap matching the shadow operative concept render.
      const tape = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.88, spec.r * 0.90, l1 * 0.52, 12), pal.tape);
      tape.scale.z = 0.88;
      tape.position.set(0, l1 * 0.52, 0);
      pip.add(tape);
    }

    // Distal phalanx (DIP).
    const dip = new THREE.Group();
    dip.name = `${label}${spec.name}DIP`;
    dip.position.set(0, l1, 0);
    pip.add(dip);

    const distMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r * 0.78, spec.r * 0.62, l2, 0.84, true), matDist);
    dip.add(distMesh);

    if (style === 'luminous') {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(spec.r * 1.12, l2 * 0.56, spec.r * 0.36), pal.armor);
      cap.position.set(0, l2 * 0.44, spec.r * 0.50);
      dip.add(cap);
    } else if (exposedSkin) {
      // Flush curved fingernail conforming smoothly to tapered dorsal fingertip.
      const nail = new THREE.Mesh(buildCurvedNailGeometry(spec.r * 0.78, spec.r * 0.62, l2, 0.84), pal.nail);
      dip.add(nail);
    }

    const tipMarker = marker(dip, `${label}${spec.name}Tip`, 0, l2 * 0.88, 0);
    const contactMarker = marker(dip, `${label}${spec.name}Contact`, 0, l2 * 0.68, -spec.r * 0.68);
    digits[spec.name] = { mcp, pip, dip, tipMarker, contactMarker };
  }

  // Smooth anatomical thenar eminence bridging lower radial palm into forward-sloping thumb metacarpal.
  const thenarMesh = new THREE.Mesh(buildThenarBlendGeometry(mirror), pal.palm);
  thenarMesh.name = `${label}ThenarEminence`;
  root.add(thenarMesh);

  // Articulated 3-segment Thumb (true carpal CMC anchor -> rounded MCP -> rounded IP).
  const thumbBase = new THREE.Group();
  thumbBase.name = `${label}ThumbRadial`;
  thumbBase.position.set(0.036 * mirror, -0.032, -0.015);
  root.add(thumbBase);

  const metaLen = 0.044;
  const tMeta = new THREE.Mesh(buildPhalanxGeometry(0.0165, 0.0122, metaLen, 0.90), pal.palm);
  thumbBase.add(tMeta);

  const mcpCap = new THREE.Mesh(new THREE.SphereGeometry(0.0120, 12, 10), pal.palm);
  mcpCap.scale.set(1.0, 0.96, 0.88);
  mcpCap.position.set(0, metaLen, 0);
  thumbBase.add(mcpCap);

  const thumbMcp = new THREE.Group();
  thumbMcp.name = `${label}ThumbMCP`;
  thumbMcp.position.set(0, metaLen, 0);
  thumbBase.add(thumbMcp);

  const proxLen = 0.030;
  const tProx = new THREE.Mesh(
    buildPhalanxGeometry(0.0120, 0.0104, proxLen, 0.88),
    style === 'shadow' ? pal.skin : pal.back,
  );
  thumbMcp.add(tProx);

  if (style === 'luminous' || style === 'tactical') {
    const thumbPad = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.015, 0.0042), pal.armor);
    thumbPad.name = `${label}ThumbPad`;
    thumbPad.position.set(0, proxLen * 0.48, 0.0082);
    thumbMcp.add(thumbPad);
  } else {
    const thumbCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0122, 0.0130, 0.008, 12), pal.palm);
    thumbCuff.name = `${label}ThumbPad`;
    thumbCuff.scale.z = 0.88;
    thumbCuff.position.set(0, 0.003, 0);
    thumbMcp.add(thumbCuff);
  }

  const ipCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.0102, 12, 10),
    style === 'shadow' ? pal.skin : pal.back,
  );
  ipCap.scale.set(1.0, 0.96, 0.86);
  ipCap.position.set(0, proxLen, 0);
  thumbMcp.add(ipCap);

  const thumbIp = new THREE.Group();
  thumbIp.name = `${label}ThumbIP`;
  thumbIp.position.set(0, proxLen, 0);
  thumbMcp.add(thumbIp);

  const distLen = 0.025;
  const tDist = new THREE.Mesh(
    buildPhalanxGeometry(0.0102, 0.0084, distLen, 0.84, true),
    style === 'shadow' ? pal.skin : pal.palm,
  );
  thumbIp.add(tDist);
  if (style === 'shadow') {
    const nail = new THREE.Mesh(buildCurvedNailGeometry(0.0102, 0.0084, distLen, 0.84), pal.nail);
    thumbIp.add(nail);
  }
  const thumbTip = marker(thumbIp, `${label}ThumbTip`, 0, distLen * 0.88, 0);
  const thumbContact = marker(thumbIp, `${label}ThumbContact`, 0, distLen * 0.58, -0.0082);

  // Sculpted anatomical forearm sleeve (attached to sleeveParent so it connects wrist -> elbow cleanly).
  const sleeveGroup = new THREE.Group();
  sleeveGroup.name = `${label} sleeve`;
  if (sleeveParent) sleeveParent.add(sleeveGroup);

  const armMesh = new THREE.Mesh(buildForearmGeometry(style, mirror), pal.sleeve);
  sleeveGroup.add(armMesh);

  if (extendForearm) {
    // Seamless upper-forearm continuation behind y=0 so deep full-reach forward knife lunges
    // ALWAYS anchor solidly off the bottom-right viewport edge without cuff detachment!
    const extGeo = new THREE.CylinderGeometry(0.053, 0.066, 0.72, 18, 1, false);
    extGeo.scale(1.0, 1.0, 0.86);
    extGeo.translate(0, -0.34, 0);
    const extMesh = new THREE.Mesh(extGeo, pal.sleeve);
    extMesh.name = 'UpperForearmContinuation';
    sleeveGroup.add(extMesh);
  }

  // Forearm cuff & style-specific hardware along local Y in [0..1] (y=1 is at the wrist!).
  const cuffBase = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.043, 0.14, 20), pal.cuff);
  cuffBase.scale.z = 0.82;
  cuffBase.position.set(0, 0.90, 0);
  sleeveGroup.add(cuffBase);

  if (style === 'tactical') {
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.040, 0.038, 20), pal.armor);
    strap.scale.z = 0.84;
    strap.position.set(0, 0.955, 0);
    sleeveGroup.add(strap);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.010), pal.trim);
    buckle.position.set(0.012 * mirror, 0.955, 0.033);
    sleeveGroup.add(buckle);
    if (side === 'left') {
      // Muted warm amber status LED on left tactical cuff.
      addGlowTube(sleeveGroup, [0.004 * mirror, 0.946, 0.038], [0.016 * mirror, 0.946, 0.038], 0.0025, 0.0055, pal.accentCore, pal.accentAura);
    }
  } else if (style === 'luminous') {
    const armorShell = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.054, 0.34, 20, 1, false, -0.9, 2.8), pal.armor);
    armorShell.scale.z = 0.84;
    armorShell.position.set(0, 0.72, 0.004);
    sleeveGroup.add(armorShell);
    addGlowTube(sleeveGroup, [0.012 * mirror, 0.54, 0.040], [0.006 * mirror, 0.98, 0.032], 0.0026, 0.0062, pal.accentCore, pal.accentAura);
    if (side === 'left') {
      // Floating holographic wrist telemetry display!
      const holoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.072), pal.wristHolo);
      holoPlane.position.set(-0.042, 0.89, 0.056);
      holoPlane.rotation.set(-0.18, -0.62, -0.06);
      holoPlane.renderOrder = 5;
      sleeveGroup.add(holoPlane);
    }
  } else {
    // 'shadow': Diagonal tactical cross-straps + matte alloy wrist guard with crimson slit.
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.045 + i * 0.004, 0.0045, 6, 20), pal.cuff);
      band.scale.set(1.02, 0.82, 1);
      band.rotation.set(Math.PI / 2 + (i % 2 ? 0.34 : -0.34), 0, 0);
      band.position.set(0, 0.64 + i * 0.11, 0);
      sleeveGroup.add(band);
    }
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.041, 0.056, 20), pal.armor);
    guard.scale.z = 0.83;
    guard.position.set(0, 0.94, 0);
    sleeveGroup.add(guard);
    addGlowTube(sleeveGroup, [-0.010 * mirror, 0.935, 0.035], [0.012 * mirror, 0.935, 0.035], 0.0020, 0.0048, pal.accentCore, pal.accentAura);
  }

  function setPose(pose) {
    for (const name of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const f = pose[name];
      const d = digits[name];
      if (!f || !d) continue;
      // Flex curls fingers toward -Z (volar palm side), splay rotates around Z.
      d.mcp.rotation.set(-f.mcp, 0, -f.splay * mirror);
      d.pip.rotation.set(-f.pip, 0, 0);
      d.dip.rotation.set(-f.dip, 0, 0);
    }
    const t = pose.Thumb;
    if (t) {
      thumbBase.rotation.set(-t.cmcX, t.cmcY * mirror, t.cmcZ * mirror, 'YXZ');
      thumbMcp.rotation.set(-t.mcp, (t.mcpOpp || 0) * mirror, (t.mcpRoll || 0) * mirror, 'YXZ');
      thumbIp.rotation.set(-t.ip, 0, 0);
    }
  }

  // Keep forearm natural fixed length by dynamically computing elbow anchor relative to wrist + shoulder bias!
  const axisVec = new THREE.Vector3();
  const elbowPos = new THREE.Vector3();
  const wristWorld = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();
  const basisMat = new THREE.Matrix4();
  const sideAxis = new THREE.Vector3();
  const dorsalAxis = new THREE.Vector3();
  const forearmLength = 0.44;

  function updateSleeve(wristPosInRig, shoulderHint, dorsalHint = null) {
    // Direction from wrist toward natural elbow/shoulder so forearm NEVER stretches weirdly!
    elbowPos.copy(shoulderHint).sub(wristPosInRig);
    const dist = elbowPos.length();
    if (dist > 0.001) {
      // Blend toward a realistic fixed forearm length so fast swings stay solid and muscular.
      const clampedLen = THREE.MathUtils.clamp(dist, forearmLength * 0.84, forearmLength * 1.12);
      elbowPos.multiplyScalar(clampedLen / dist).add(wristPosInRig);
    } else {
      elbowPos.copy(shoulderHint);
    }
    axisVec.subVectors(wristPosInRig, elbowPos);
    const len = Math.max(0.05, axisVec.length());
    sleeveGroup.position.copy(elbowPos);
    sleeveGroup.scale.set(1, len, 1);
    axisVec.normalize();
    if (dorsalHint && dorsalHint.lengthSq() > 1e-6) {
      dorsalAxis.copy(dorsalHint).addScaledVector(axisVec, -dorsalHint.dot(axisVec));
      if (dorsalAxis.lengthSq() > 1e-6) {
        dorsalAxis.normalize();
        sideAxis.crossVectors(axisVec, dorsalAxis).normalize();
        basisMat.makeBasis(sideAxis, axisVec, dorsalAxis);
        sleeveGroup.quaternion.setFromRotationMatrix(basisMat);
      } else {
        quatTmp.setFromUnitVectors(UP, axisVec);
        sleeveGroup.quaternion.copy(quatTmp);
      }
    } else {
      quatTmp.setFromUnitVectors(UP, axisVec);
      sleeveGroup.quaternion.copy(quatTmp);
    }
    wristWorld.copy(wristPosInRig);
  }

  setPose(side === 'right' ? HAND_POSES.knifeGrip : HAND_POSES.knifeLeftIdle);

  return {
    root,
    sleeve: sleeveGroup,
    wristMarker,
    digits,
    thumb: { base: thumbBase, mcp: thumbMcp, ip: thumbIp, tip: thumbTip, contact: thumbContact },
    setPose,
    updateSleeve,
  };
}
