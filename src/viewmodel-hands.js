import * as THREE from 'three';
import {
  addGlowTube,
  glowAuraMaterial,
  glowCoreMaterial,
  holoPanelMaterial,
  loftRings,
  studioFinish,
} from './weapon-fx.js';

const UP = new THREE.Vector3(0, 1, 0);

// Sculpted anatomical palm profile in canonical hand-local space:
// +Y = distal (toward fingertips), +Z = dorsal (back of hand), +X = radial (thumb side for left hand; mirrored for right).
// Preserves exact mid-palm volar vertex at (0.007, 0.006, -0.0205) for LeftPalmContact (< 2mm contract).
const PALM_SECTIONS = [
  // [y, halfWidthX, thickBackZ, thickPalmZ, offsetX, offsetZ, arch]
  [-0.058, 0.0310, 0.0170, 0.0168,  0.0000,  0.0000, 0.0010], // Wrist collar
  [-0.050, 0.0332, 0.0180, 0.0185,  0.0015, -0.0005, 0.0015], // Carpal styloid
  [-0.040, 0.0365, 0.0190, 0.0210,  0.0040, -0.0010, 0.0022], // Carpal heel
  [-0.029, 0.0402, 0.0196, 0.0235,  0.0070, -0.0016, 0.0028], // Lower thenar/hypothenar
  [-0.018, 0.0432, 0.0200, 0.0248,  0.0090, -0.0020, 0.0033], // Peak thenar bulge
  [-0.006, 0.0452, 0.0202, 0.0242,  0.0082, -0.0015, 0.0037], // Lower-mid palm
  [ 0.006, 0.0460, 0.0200, 0.0230,  0.0070, -0.0010, 0.0040], // Mid palm (LeftPalmContact anchor)
  [ 0.017, 0.0458, 0.0196, 0.0212,  0.0052,  0.0000, 0.0045], // Mid-upper metacarpal
  [ 0.028, 0.0452, 0.0190, 0.0192,  0.0030,  0.0010, 0.0050], // Upper metacarpal
  [ 0.037, 0.0444, 0.0184, 0.0174,  0.0015,  0.0016, 0.0052], // Pre-knuckle arch
  [ 0.046, 0.0432, 0.0174, 0.0152,  0.0000,  0.0020, 0.0050], // Knuckle ridge
  [ 0.052, 0.0402, 0.0145, 0.0128, -0.0006,  0.0016, 0.0040], // Interdigital bevel upper
  [ 0.056, 0.0362, 0.0110, 0.0100, -0.0010,  0.0010, 0.0030], // Interdigital web edge
];

function samplePalmSection(y) {
  if (y <= PALM_SECTIONS[0][0]) return PALM_SECTIONS[0];
  const last = PALM_SECTIONS[PALM_SECTIONS.length - 1];
  if (y >= last[0]) return last;
  for (let i = 0; i < PALM_SECTIONS.length - 1; i++) {
    const a = PALM_SECTIONS[i];
    const b = PALM_SECTIONS[i + 1];
    if (y >= a[0] && y <= b[0]) {
      const t = (y - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a.map((v, k) => THREE.MathUtils.lerp(v, b[k], t));
    }
  }
  return last;
}

// Evaluates sculpted palm surface point for angle `a` (0 = radial/+X, PI/2 = dorsal/+Z, -PI/2 = volar/-Z).
function evalPalmRingPoint(sec, a, mirror = 1) {
  const [y, rx, zb, zp, ox, oz, arch] = sec;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.84) * rx + ox;
  const baseZ = (sa >= 0 ? zb : zp) * Math.sign(sa) * Math.pow(Math.abs(sa), 0.88);
  const cup = sa < 0 ? 0.0035 * (1 - ca * ca) : arch * (1 - ca * ca);

  // Sculpted anatomical thenar eminence (+X volar pad near lower radial palm).
  let thenar = 0;
  if (y > -0.046 && y < 0.016 && ca > 0.14 && sa < 0.12) {
    const wy = Math.sin(THREE.MathUtils.clamp((y + 0.046) / 0.062, 0, 1) * Math.PI);
    const wa = Math.pow(THREE.MathUtils.clamp((ca - 0.14) / 0.86, 0, 1), 1.15);
    const wv = THREE.MathUtils.clamp((0.12 - sa) / 0.95, 0, 1);
    thenar = -0.0068 * wy * wa * wv;
  }

  // Sculpted hypothenar eminence (-X ulnar heel muscle pad on volar pinky side).
  let hypothenar = 0;
  if (y > -0.046 && y < 0.022 && ca < -0.18 && sa < 0.05) {
    const wy = Math.sin(THREE.MathUtils.clamp((y + 0.046) / 0.068, 0, 1) * Math.PI);
    const wa = Math.pow(THREE.MathUtils.clamp((-ca - 0.18) / 0.82, 0, 1), 1.2);
    const wv = THREE.MathUtils.clamp((0.05 - sa) / 0.90, 0, 1);
    hypothenar = -0.0044 * wy * wa * wv;
  }

  // Subtle dorsal extensor tendon / metacarpal ridges leading to the 4 knuckles.
  let tendon = 0;
  if (sa > 0.35 && y > -0.028 && y < 0.050) {
    const wy = Math.sin(THREE.MathUtils.clamp((y + 0.028) / 0.078, 0, 1) * Math.PI);
    const ridgeCenters = [0.029, 0.009, -0.012, -0.031];
    let ridgeSum = 0;
    for (const rc of ridgeCenters) {
      const dx = sx - rc;
      ridgeSum += Math.exp(-(dx * dx) / 0.000048);
    }
    tendon = 0.00145 * wy * ridgeSum * THREE.MathUtils.clamp((sa - 0.35) / 0.65, 0, 1);
  }

  // Subtle ulnar styloid bone landmark on outer wrist (-X dorsal edge).
  let styloid = 0;
  if (y < -0.034 && ca < -0.45 && sa > 0.15) {
    const wy = Math.exp(-Math.pow((y + 0.048) / 0.010, 2));
    styloid = 0.0022 * wy * Math.abs(ca) * sa;
  }

  // Soft transverse metacarpal head cushion on upper volar palm (below finger roots).
  let metaPad = 0;
  if (sa < -0.35 && y > 0.022 && y < 0.048) {
    const wy = Math.sin(THREE.MathUtils.clamp((y - 0.022) / 0.026, 0, 1) * Math.PI);
    metaPad = -0.0020 * wy * (1 - 0.35 * ca * ca) * Math.abs(sa);
  }

  const sz = baseZ + oz + cup + thenar + hypothenar + tendon + styloid + metaPad;
  return [sx * mirror, y, sz];
}

// High-detail sculpted anatomical palm (13 sections x 28 radial segments).
function buildPalmGeometry(mirror = 1) {
  const segs = 28;
  const rings = PALM_SECTIONS.map((sec) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push(evalPalmRingPoint(sec, a, mirror));
    }
    if (mirror < 0) ring.reverse();
    return ring;
  });
  return loftRings(rings, { capStart: true, capEnd: true });
}

// Stitch an outer surface grid, inner surface grid, and 4 perimeter rim walls into a closed BufferGeometry.
function stitchShellGrid(outer, inner, uSteps, vSteps, flipWinding = false) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const stride = uSteps + 1;
  const gridCount = stride * (vSteps + 1);

  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    for (let iu = 0; iu <= uSteps; iu++) {
      const p = outer[iv][iu];
      positions.push(p[0], p[1], p[2]);
      uvs.push(iu / uSteps, v);
    }
  }
  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    for (let iu = 0; iu <= uSteps; iu++) {
      const p = inner[iv][iu];
      positions.push(p[0], p[1], p[2]);
      uvs.push(iu / uSteps, v);
    }
  }

  const pushTri = (a, b, c) => {
    if (flipWinding) indices.push(a, c, b);
    else indices.push(a, b, c);
  };

  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      pushTri(a, a + 1, b);
      pushTri(a + 1, b + 1, b);
    }
  }
  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = gridCount + iv * stride + iu;
      const b = a + stride;
      pushTri(a, b, a + 1);
      pushTri(a + 1, b, b + 1);
    }
  }
  for (let iu = 0; iu < uSteps; iu++) {
    const o0 = iu, o1 = iu + 1;
    const i0 = gridCount + o0, i1 = gridCount + o1;
    pushTri(o0, i0, o1);
    pushTri(o1, i0, i1);
  }
  for (let iu = 0; iu < uSteps; iu++) {
    const o0 = vSteps * stride + iu, o1 = o0 + 1;
    const i0 = gridCount + o0, i1 = gridCount + o1;
    pushTri(o0, o1, i0);
    pushTri(o1, i1, i0);
  }
  for (let iv = 0; iv < vSteps; iv++) {
    const o0 = iv * stride, o1 = o0 + stride;
    const i0 = gridCount + o0, i1 = gridCount + o1;
    pushTri(o0, o1, i0);
    pushTri(o1, i1, i0);
  }
  for (let iv = 0; iv < vSteps; iv++) {
    const o0 = iv * stride + uSteps, o1 = o0 + stride;
    const i0 = gridCount + o0, i1 = gridCount + o1;
    pushTri(o0, i0, o1);
    pushTri(o1, i0, i1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Builds a closed, beveled curved shell conforming flush onto either the dorsal (+1) or volar (-1) palm surface.
function buildConformingPalmPatch({
  uMin, uMax, yMin, yMax,
  uRangeFn = null,
  side = 1,
  offset = 0.0012,
  thickness = 0.0026,
  uSteps = 14,
  vSteps = 10,
  mirror = 1,
  sculptFn = null,
}) {
  const outer = [];
  const inner = [];
  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    const y = THREE.MathUtils.lerp(yMin, yMax, v);
    const sec = samplePalmSection(y);
    const [rowUMin, rowUMax] = uRangeFn ? uRangeFn(v) : [uMin, uMax];
    const rowOut = [];
    const rowIn = [];
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const uSigned = THREE.MathUtils.lerp(rowUMin, rowUMax, u);
      const a = side > 0
        ? Math.PI * 0.5 - uSigned * (Math.PI * 0.44)
        : -Math.PI * 0.5 + uSigned * (Math.PI * 0.44);
      const base = evalPalmRingPoint(sec, a, mirror);
      const nx = Math.cos(a) * mirror * 0.36;
      const nz = Math.sin(a);
      const nLen = Math.hypot(nx, nz) || 1;
      const onx = nx / nLen;
      const onz = nz / nLen;

      const edgeU = Math.min(u, 1 - u);
      const edgeV = Math.min(v, 1 - v);
      const edgeDist = Math.min(edgeU, edgeV);
      const bevel = THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.14);
      const extra = sculptFn ? sculptFn(u, v, base[0] * mirror, y) : 0;
      const hOut = offset + (thickness + extra) * (0.28 + 0.72 * bevel);
      const hIn = Math.max(-0.0012, offset - 0.0008);

      rowOut.push([base[0] + onx * hOut, base[1], base[2] + onz * hOut]);
      rowIn.push([base[0] + onx * hIn, base[1], base[2] + onz * hIn]);
    }
    outer.push(rowOut);
    inner.push(rowIn);
  }
  return stitchShellGrid(outer, inner, uSteps, vSteps, mirror * side < 0);
}

function evalPhalanxRadius(rBase, rTip, t, tipRound) {
  if (tipRound) {
    const bodyT = Math.min(t, 0.72);
    const scale = THREE.MathUtils.lerp(1.0, 0.85, bodyT / 0.72);
    const waist = 1 - 0.035 * Math.sin((bodyT / 0.72) * Math.PI);
    let r = THREE.MathUtils.lerp(rBase, rTip, bodyT) * scale * waist;
    if (t > 0.72) {
      const phi = ((t - 0.72) / 0.28) * (Math.PI * 0.5);
      r *= Math.max(0.001, Math.cos(phi));
    }
    return r;
  }
  const baseR = THREE.MathUtils.lerp(rBase, rTip, t);
  const waist = 1.0 - 0.055 * Math.sin(t * Math.PI)
    + 0.032 * Math.exp(-Math.pow((t - 0.04) / 0.12, 2))
    + 0.025 * Math.exp(-Math.pow((t - 0.96) / 0.12, 2));
  return baseR * waist;
}

// Sculpted anatomical finger phalanx extending along +Y from 0 to len.
// Gently flattened dorsal bed, fuller volar soft-tissue finger pad, subtle mid-shaft waist,
// and hemispherical dome fingertip with unified pole normal.
function buildPhalanxGeometry(rBase, rTip, len, flat = 0.86, tipRound = false) {
  const segs = tipRound ? 22 : 18;
  const rings = [];

  if (tipRound) {
    const bodyLen = len * 0.72;
    const domeLen = len - bodyLen;
    const bodyTs = [0.00, 0.14, 0.30, 0.48, 0.62, 0.72];
    for (const f of bodyTs) {
      const r = evalPhalanxRadius(rBase, rTip, f, true);
      const padBulge = Math.sin(THREE.MathUtils.clamp(f / 0.80, 0, 1) * Math.PI) * r * 0.15;
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.92) * r;
        const dorsalFlat = sa > 0 ? 0.94 : 1.0;
        const volarPad = sa < 0 ? padBulge * Math.pow(-sa, 1.4) : 0;
        const sz = sa * r * flat * dorsalFlat - volarPad;
        ring.push([sx, f * len, sz]);
      }
      rings.push(ring);
    }
    const rNeck = evalPhalanxRadius(rBase, rTip, 0.72, true);
    for (const phi of [0.22, 0.46, 0.72, 0.98, 1.24, 1.46, 1.54]) {
      const c = Math.cos(phi), s = Math.sin(phi);
      const r = Math.max(0.00012, rNeck * c);
      const y = bodyLen + domeLen * s;
      const padTip = c * rNeck * 0.08;
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const volarPad = sa < 0 ? padTip * (-sa) : 0;
        ring.push([ca * r, y, sa * r * flat - volarPad]);
      }
      rings.push(ring);
    }
    const geo = loftRings(rings, { capStart: true, capEnd: true });
    const nrm = geo.attributes.normal;
    nrm.setXYZ(nrm.count - 1, 0, 1, 0);
    nrm.needsUpdate = true;
    return geo;
  }

  const steps = [0.00, 0.10, 0.24, 0.40, 0.56, 0.72, 0.86, 0.94, 1.00];
  for (const t of steps) {
    const r = evalPhalanxRadius(rBase, rTip, t, false);
    const pad = Math.sin(t * Math.PI) * r * 0.13;
    const dorsalJoint = (Math.exp(-Math.pow(t / 0.16, 2)) * 0.06 + Math.exp(-Math.pow((1 - t) / 0.16, 2)) * 0.05) * r;
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.91) * r;
      const zScale = sa > 0 ? flat * 0.96 : flat * 1.02;
      const sz = sa * r * zScale + (sa > 0 ? dorsalJoint * sa : -pad * Math.pow(-sa, 1.3));
      ring.push([sx, t * len, sz]);
    }
    rings.push(ring);
  }
  return loftRings(rings, { capStart: true, capEnd: true });
}

// Curved beveled armor/pad shield wrapping flush around the dorsal surface of a finger phalanx.
function buildCurvedFingerShield({
  rBase, rTip, len, flat = 0.86,
  tStart = 0.14, tEnd = 0.78,
  halfArc = 0.85,
  offset = 0.0005,
  thickness = 0.0022,
  tipRound = false,
  ribs = 0,
  uSteps = 10,
  vSteps = 8,
}) {
  const outer = [];
  const inner = [];
  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    const t = THREE.MathUtils.lerp(tStart, tEnd, v);
    const y = t * len;
    const r = evalPhalanxRadius(rBase, rTip, t, tipRound);
    const endTaper = 0.76 + 0.24 * Math.sin(THREE.MathUtils.clamp(v * 0.88 + 0.06, 0.05, 0.95) * Math.PI);
    const arc = halfArc * endTaper;
    const ribBoost = ribs > 0 ? (0.5 + 0.5 * Math.cos(v * Math.PI * 2 * ribs)) * thickness * 0.36 : 0;
    const rowOut = [];
    const rowIn = [];
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const ang = Math.PI * 0.5 + (u * 2 - 1) * arc;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const edgeDist = Math.min(u, 1 - u, v, 1 - v);
      const bevel = THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.18);
      const hOut = offset + (thickness + ribBoost) * (0.25 + 0.75 * bevel);
      const hIn = offset - 0.0008;
      rowOut.push([ca * (r + hOut), y, sa * (r * flat + hOut)]);
      rowIn.push([ca * (r + hIn), y, sa * (r * flat + hIn)]);
    }
    outer.push(rowOut);
    inner.push(rowIn);
  }
  return stitchShellGrid(outer, inner, uSteps, vSteps, true);
}

// Sculpted rolled stitched hem cuff for half-finger glove transitions (proximal glove -> bare skin).
function buildFingerHemCuff(r, flat = 0.86, height = 0.0048) {
  const segs = 20;
  const rows = [
    [-0.50, 0.98],
    [-0.25, 1.07],
    [ 0.10, 1.10],
    [ 0.38, 1.06],
    [ 0.50, 0.96],
  ];
  const rings = rows.map(([f, sc]) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const stitch = 1.0 + 0.015 * Math.cos(a * 10);
      ring.push([ca * r * sc * stitch, f * height, sa * r * flat * sc * stitch]);
    }
    return ring;
  });
  return loftRings(rings, { capStart: false, capEnd: false });
}

// Sculpted multi-turn overlapping athletic grip tape wrap around middle phalanx (clears volar pad cleanly).
function buildAthleticTapeWrap(rBase, rTip, len, flat = 0.86) {
  const segs = 22;
  const rows = 14;
  const rings = [];
  for (let ir = 0; ir <= rows; ir++) {
    const v = ir / rows;
    const t = THREE.MathUtils.lerp(0.22, 0.78, v);
    const r = evalPhalanxRadius(rBase, rTip, t, false);
    const pad = Math.sin(t * Math.PI) * r * 0.13;
    const edgeTaper = THREE.MathUtils.smoothstep(Math.min(v, 1 - v), 0.0, 0.12);
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const overlap = 0.00045 * (0.5 + 0.5 * Math.sin(v * Math.PI * 6.0 + a));
      const thick = (0.00125 + overlap) * (0.45 + 0.55 * edgeTaper);
      const tiltY = sa * 0.00055;
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.91) * (r + thick);
      const zScale = sa > 0 ? flat * 0.96 : flat * 1.02;
      const sz = sa * (r + thick) * zScale + (sa < 0 ? -(pad + 0.0005) * Math.pow(-sa, 1.3) : 0);
      ring.push([sx, t * len + tiltY, sz]);
    }
    rings.push(ring);
  }
  return loftRings(rings, { capStart: true, capEnd: true });
}

// Anatomical curved fingernail conforming flush to the tapered dorsal surface of the fingertip,
// with outward (+Z) front-face winding so dorsal nails render cleanly without backface culling.
function buildCurvedNailGeometry(rBase, rTip, len, flat = 0.84) {
  const uSteps = 12;
  const vSteps = 9;
  const positions = [];
  const uvs = [];
  const indices = [];

  const radiusAt = (t) => evalPhalanxRadius(rBase, rTip, t, true);

  const tStart = 0.34;
  const tEnd = 0.84;
  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    const t = THREE.MathUtils.lerp(tStart, tEnd, v);
    const y = t * len;
    const r = radiusAt(t);
    const archCurve = Math.sin(THREE.MathUtils.clamp(v * 0.84 + 0.08, 0.05, 0.95) * Math.PI);
    const halfArc = 0.80 * Math.pow(archCurve, 0.22);
    const freeLift = THREE.MathUtils.smoothstep(v, 0.72, 1.0) * 0.00045;
    const cuticleTuck = (1 - THREE.MathUtils.smoothstep(v, 0.0, 0.14)) * -0.00028;
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const uCentered = u * 2 - 1;
      const ang = Math.PI * 0.5 + uCentered * halfArc;
      const edgeTuck = Math.cos(uCentered * (Math.PI * 0.5)) * 0.00072 - 0.00018 + freeLift + cuticleTuck;
      const tipArchY = Math.cos(uCentered * (Math.PI * 0.5)) * 0.00045 * v;
      positions.push(
        Math.cos(ang) * (r + edgeTuck),
        y + tipArchY,
        Math.sin(ang) * (r * flat * 0.94 + edgeTuck),
      );
      uvs.push(u, v);
    }
  }
  const stride = uSteps + 1;
  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      // u sweeps -X, v sweeps +Y => (a, b, a+1) yields outward +Z normal.
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Carry the nail bed's normals over the tucked free edge without moving it.
  const normals = geo.attributes.normal;
  const normal = new THREE.Vector3(), bed = new THREE.Vector3();
  for (let i = (vSteps - 1) * stride; i < normals.count; i++) {
    bed.fromBufferAttribute(normals, (vSteps - 2) * stride + i % stride);
    normal.fromBufferAttribute(normals, i).lerp(bed, 0.65).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geo;
}

// Sculpted organic thenar eminence bridging the wrist/radial palm into the ~45deg forward-sloping thumb metacarpal.
function buildThenarBlendGeometry(mirror = 1) {
  const sections = [
    [0.014, -0.047, -0.005, 0.0175, 0.0155],
    [0.021, -0.039, -0.008, 0.0196, 0.0170],
    [0.028, -0.030, -0.012, 0.0205, 0.0174],
    [0.034, -0.020, -0.017, 0.0196, 0.0164],
    [0.038, -0.010, -0.022, 0.0176, 0.0150],
    [0.041,  0.000, -0.026, 0.0148, 0.0128],
    [0.043,  0.009, -0.030, 0.0112, 0.0100],
  ];
  const segs = 18;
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
  const segs = 28;
  const rows = 26;
  const rings = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const rx = THREE.MathUtils.lerp(0.062, 0.0335, Math.pow(t, 0.82)) * (1 + 0.085 * Math.sin(t * Math.PI));
    const rz = rx * 0.82;
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let fold = 0;
      if (style === 'tactical') {
        const bunch = Math.exp(-Math.pow((t - 0.74) / 0.14, 2));
        fold = (0.024 + 0.058 * bunch) * Math.sin(t * 30 + Math.cos(a * 2 + t * 5.2) * 1.5);
        const seam = Math.exp(-Math.pow(a - Math.PI * 1.5, 2) / 0.06) * -0.022;
        fold += seam;
      } else if (style === 'shadow') {
        fold = 0.024 * Math.sin(t * 24 + a * 2) + 0.012 * Math.cos(t * 42 - a);
      } else {
        fold = 0.012 * Math.cos(t * 16) + 0.008 * Math.cos(a * 4);
      }
      const x = ca * rx * (1 + fold) - mirror * 0.006 * Math.sin(t * Math.PI);
      const z = sa * rz * (1 + fold * 0.85);
      ring.push([x, t, z]);
    }
    rings.push(ring);
  }
  return loftRings(rings, { capStart: true, capEnd: false });
}

// Sculpted ergonomic 4-dome dorsal knuckle guard conforming to the metacarpal arch.
function buildSculptedKnuckleGuard(mirror = 1, {
  style = 'tactical',
  offset = 0.0018,
  baseThick = 0.0042,
  domeHeight = 0.0046,
  yMin = 0.024,
  yMax = 0.051,
  uRangeFn = null,
} = {}) {
  const knuckles = [
    { x:  0.029, y: 0.0415, r: 0.0086, h: 1.00 },
    { x:  0.009, y: 0.0435, r: 0.0090, h: 1.08 },
    { x: -0.012, y: 0.0405, r: 0.0084, h: 0.96 },
    { x: -0.030, y: 0.0360, r: 0.0074, h: 0.82 },
  ];
  const defaultRange = (v) => {
    const botTaper = THREE.MathUtils.smoothstep(v, 0.0, 0.28);
    const topTaper = 1 - THREE.MathUtils.smoothstep(v, 0.78, 1.0) * 0.12;
    const width = (0.76 + 0.14 * botTaper) * topTaper;
    return [-width, width];
  };
  return buildConformingPalmPatch({
    uMin: -0.88,
    uMax: 0.88,
    uRangeFn: uRangeFn || defaultRange,
    yMin,
    yMax,
    side: 1,
    offset,
    thickness: baseThick,
    uSteps: 24,
    vSteps: 12,
    mirror,
    sculptFn: (u, v, xCanon, y) => {
      let dome = 0;
      for (const k of knuckles) {
        const dx = (xCanon - k.x) / k.r;
        const dy = (y - k.y) / (k.r * 0.86);
        const d2 = dx * dx + dy * dy;
        dome = Math.max(dome, Math.exp(-d2 * 1.65) * k.h);
      }
      let vent = 0;
      if (style === 'tactical') {
        for (const vx of [0.019, -0.0015, -0.021]) {
          const dx = (xCanon - vx) / 0.0024;
          const dy = (y - 0.040) / 0.0062;
          vent = Math.max(vent, Math.exp(-(dx * dx + dy * dy * 0.8)));
        }
      }
      return dome * domeHeight - vent * 0.0026;
    },
  });
}

// Evaluates a point cleanly on the curved dorsal hand surface at canonical (uSigned, y) + outward offset.
function dorsalSurfacePos(uSigned, y, offset, mirror = 1) {
  const sec = samplePalmSection(y);
  const a = Math.PI * 0.5 - uSigned * (Math.PI * 0.44);
  const base = evalPalmRingPoint(sec, a, mirror);
  const nx = Math.cos(a) * mirror * 0.36;
  const nz = Math.sin(a);
  const len = Math.hypot(nx, nz) || 1;
  return [base[0] + (nx / len) * offset, base[1], base[2] + (nz / len) * offset];
}

// Sculpted collar/strap ring around wrist or forearm.
function buildSculptedWristStrap(rTop, rBot, height, flat = 0.82, ridge = 0.0012) {
  const segs = 28;
  const rows = [
    [-0.50, 0.96],
    [-0.38, 1.02],
    [-0.18, 1.00],
    [ 0.00, 1.00 + ridge / rTop],
    [ 0.18, 1.00],
    [ 0.38, 1.02],
    [ 0.50, 0.96],
  ];
  const rings = rows.map(([f, sc]) => {
    const r = THREE.MathUtils.lerp(rBot, rTop, f + 0.5) * sc;
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push([Math.cos(a) * r, f * height, Math.sin(a) * r * flat]);
    }
    return ring;
  });
  return loftRings(rings, { capStart: false, capEnd: false });
}

function makePalette(style, clock) {
  if (style === 'luminous') {
    return {
      palm: studioFinish(0x1f2730, 0.68, 0.14, { surface: 3, strength: 0.18, bump: 0.32, reflection: 0.30, rimTint: 0x56ecff }),
      palmPad: studioFinish(0x171d25, 0.76, 0.08, { surface: 7, strength: 0.22, bump: 0.45, reflection: 0.22, rimTint: 0x56ecff }),
      back: studioFinish(0xdce5ee, 0.22, 0.14, { surface: 9, strength: 0.08, bump: 0.08, clearcoat: 0.88, clearcoatRoughness: 0.09, reflection: 0.68, rimTint: 0x62f2ff }),
      armor: studioFinish(0xedf4fa, 0.18, 0.18, { surface: 9, strength: 0.06, bump: 0.06, clearcoat: 0.94, clearcoatRoughness: 0.07, reflection: 0.76, rimTint: 0x72f6ff }),
      joint: studioFinish(0x43515f, 0.28, 0.82, { surface: 1, strength: 0.16, bump: 0.24, reflection: 0.82, rimTint: 0x8ef5ff }),
      trim: studioFinish(0xa5bacb, 0.22, 0.86, { surface: 1, strength: 0.14, bump: 0.20, reflection: 0.88 }),
      sleeve: studioFinish(0x1a212a, 0.58, 0.16, { surface: 2, strength: 0.24, bump: 0.34, reflection: 0.32, rimTint: 0x5ceeff }),
      cuff: studioFinish(0xdde6ef, 0.22, 0.18, { surface: 9, strength: 0.07, bump: 0.08, clearcoat: 0.84, clearcoatRoughness: 0.10, reflection: 0.68 }),
      accentCore: glowCoreMaterial(clock, 0xe8ffff, 0x38e8ff, 2.8, 1.75),
      accentAura: glowAuraMaterial(clock, 0x36e6ff, 0.42, 2.8),
      wristHolo: holoPanelMaterial(clock, 0x4ef2ff, 1),
      skin: null,
      nail: null,
      tape: null,
      hem: null,
      fabric: null,
    };
  }
  if (style === 'shadow') {
    return {
      palm: studioFinish(0x21252b, 0.72, 0.05, { surface: 0, strength: 0.22, bump: 0.42, reflection: 0.24, rimTint: 0xff5a6f }),
      palmPad: studioFinish(0x191d22, 0.80, 0.04, { surface: 7, strength: 0.24, bump: 0.50, reflection: 0.18, rimTint: 0xff5a6f }),
      back: studioFinish(0x232830, 0.62, 0.08, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.30, rimTint: 0xff6b7a }),
      fabric: studioFinish(0x1d2128, 0.78, 0.04, { surface: 3, strength: 0.26, bump: 0.40, reflection: 0.18, rimTint: 0x80b8ff }),
      armor: studioFinish(0x242b35, 0.34, 0.24, { surface: 2, strength: 0.34, bump: 0.44, clearcoat: 0.48, clearcoatRoughness: 0.20, reflection: 0.52, rimTint: 0xff5e72 }),
      joint: studioFinish(0x3a424d, 0.42, 0.56, { surface: 1, strength: 0.18, bump: 0.26, reflection: 0.56 }),
      trim: studioFinish(0xab4439, 0.32, 0.72, { surface: 1, strength: 0.16, bump: 0.22, reflection: 0.72, rimTint: 0xff7060 }),
      sleeve: studioFinish(0x1a1e25, 0.76, 0.05, { surface: 3, strength: 0.26, bump: 0.42, reflection: 0.20, rimTint: 0x70b8ff }),
      cuff: studioFinish(0x272d36, 0.56, 0.22, { surface: 0, strength: 0.22, bump: 0.38, reflection: 0.34 }),
      hem: studioFinish(0x1d2228, 0.80, 0.04, { surface: 3, strength: 0.24, bump: 0.38, reflection: 0.16 }),
      accentCore: glowCoreMaterial(clock, 0xffd0c0, 0xff2f4a, 2.3, 1.55),
      accentAura: glowAuraMaterial(clock, 0xff3048, 0.34, 2.3),
      wristHolo: null,
      skin: studioFinish(0xd8a587, 0.56, 0.0, { surface: 5, strength: 0.20, bump: 0.46, reflection: 0.15, rimTint: 0x90d0ff, warmTint: 0xffb892 }),
      nail: studioFinish(0xe2bfb2, 0.22, 0.02, { surface: 6, strength: 0.12, bump: 0.18, clearcoat: 0.72, clearcoatRoughness: 0.14, reflection: 0.38 }),
      tape: studioFinish(0x2a2f36, 0.90, 0.0, { surface: 8, strength: 0.26, bump: 0.44, reflection: 0.10 }),
    };
  }
  // 'tactical' (H1 - CS2 realistic spec-ops full-grain leather + olive ripstop + satin brushed titanium)
  return {
    palm: studioFinish(0x272c30, 0.70, 0.05, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.24 }),
    palmPad: studioFinish(0x1f2428, 0.80, 0.04, { surface: 7, strength: 0.24, bump: 0.50, reflection: 0.18 }),
    back: studioFinish(0x2c3236, 0.64, 0.06, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.28 }),
    fabric: studioFinish(0x465040, 0.82, 0.03, { surface: 3, strength: 0.28, bump: 0.42, reflection: 0.15 }),
    armor: studioFinish(0x8a97a2, 0.28, 0.80, { surface: 1, strength: 0.22, bump: 0.30, reflection: 0.82, rimTint: 0xb8e0ff }),
    joint: studioFinish(0x2c3339, 0.62, 0.16, { surface: 0, strength: 0.22, bump: 0.40, reflection: 0.30 }),
    trim: studioFinish(0x829099, 0.34, 0.78, { surface: 1, strength: 0.18, bump: 0.24, reflection: 0.74 }),
    sleeve: studioFinish(0x3c483f, 0.80, 0.03, { surface: 3, strength: 0.28, bump: 0.42, reflection: 0.15 }),
    cuff: studioFinish(0x2a3135, 0.68, 0.10, { surface: 0, strength: 0.22, bump: 0.40, reflection: 0.26 }),
    accentCore: glowCoreMaterial(clock, 0xfff0c8, 0xff9a38, 1.5, 1.35),
    accentAura: glowAuraMaterial(clock, 0xff9935, 0.28, 1.5),
    wristHolo: null,
    skin: null,
    nail: null,
    tape: null,
    hem: null,
  };
}

// Finger specs in canonical hand space (+Y distal, +Z dorsal, +X radial for left hand; mirrored for right).
const FINGER_SPECS = [
  { name: 'Index',  x:  0.030, y: 0.050, z: 0.002, r: 0.0112, len: [0.037, 0.025, 0.021], splay:  0.07 },
  { name: 'Middle', x:  0.009, y: 0.054, z: 0.004, r: 0.0118, len: [0.042, 0.028, 0.022], splay:  0.01 },
  { name: 'Ring',   x: -0.013, y: 0.050, z: 0.002, r: 0.0110, len: [0.038, 0.025, 0.020], splay: -0.05 },
  { name: 'Pinky',  x: -0.032, y: 0.042, z: -0.001, r: 0.0095, len: [0.030, 0.020, 0.017], splay: -0.11 },
];

const supportPose = {
  Index:  { mcp: .26, pip: .36, dip: .24, splay: .06 },
  Middle: { mcp: .34, pip: .53, dip: .34, splay: .02 },
  Ring:   { mcp: .40, pip: .55, dip: .40, splay: -.04 },
  Pinky:  { mcp: .46, pip: .57, dip: .44, splay: -.1 },
  Thumb:  { cmcX: .41, cmcY: .69, cmcZ: -.97, mcp: .04, mcpOpp: .18, ip: -.25 },
};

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
  gunRight: {
    // Keep the first joint outside the frame; curl the pad back onto the blade.
    Index:  { mcp: -.165, pip: 1.01, dip: .60, splay: .14 },
    Middle: { mcp: .84, pip: 1.06, dip: 1.03, splay: -.045 },
    Ring:   { mcp: .94, pip: .85, dip: .89, splay: .005 },
    Pinky:  { mcp: 1.05, pip: .65, dip: .55, splay: .01 },
    Thumb:  { cmcX: .91, cmcY: -.24, cmcZ: -.008, mcp: .19, mcpOpp: -3.32, ip: 1.18 },
  },
  // Two support silhouettes. The thumb stays on the outside plane of the glove.
  gunLeftForegrip: {
    Index:  { mcp: .69, pip: 1.30, dip: .72, splay: .04 },
    Middle: { mcp: .78, pip: 1.30, dip: .78, splay: .01 },
    Ring:   { mcp: .83, pip: 1.24, dip: .75, splay: -.04 },
    Pinky:  { mcp: .90, pip: 1.18, dip: .67, splay: -.09 },
    Thumb:  { cmcX: -.23, cmcY: .71, cmcZ: -.26, mcp: .70, mcpOpp: 1.11, ip: .23 },
  },
  gunLeftHandguard: supportPose,
  gunLeft: supportPose,
  gunReload: {
    Index:  { mcp: .5, pip: 1.2, dip: .57, splay: .15 },
    Middle: { mcp: .64, pip: 1.21, dip: .85, splay: .06 },
    Ring:   { mcp: .56, pip: 1.22, dip: .59, splay: -.01 },
    Pinky:  { mcp: .55, pip: .76, dip: .52, splay: -.07 },
    Thumb:  { cmcX: -.39, cmcY: .24, cmcZ: -.6, mcp: .54, mcpOpp: .72, ip: .60 },
  },
  // Left hand firm open palm-blade slap onto receiver bolt release / charging handle (Beat 5).
  gunBoltSlap: {
    Index:  { mcp: 0.18, pip: 0.22, dip: 0.14, splay:  0.02 },
    Middle: { mcp: 0.16, pip: 0.20, dip: 0.12, splay:  0.00 },
    Ring:   { mcp: 0.20, pip: 0.24, dip: 0.14, splay: -0.02 },
    Pinky:  { mcp: 0.24, pip: 0.28, dip: 0.16, splay: -0.04 },
    Thumb:  { cmcX: 0.30, cmcY: 0.18, cmcZ: 0.04, mcp: 0.18, ip: 0.12 },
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

  // Main lofted anatomical palm mesh.
  const palmMesh = new THREE.Mesh(buildPalmGeometry(mirror), pal.palm);
  palmMesh.name = `${label}Palm`;
  root.add(palmMesh);

  // Conforming volar anti-slip palm reinforcement pads (keeps central mid-palm anchor clean).
  const palmPadsGroup = new THREE.Group();
  palmPadsGroup.name = `${label}PalmPads`;
  root.add(palmPadsGroup);

  const upperPalmPad = new THREE.Mesh(
    buildConformingPalmPatch({
      uMin: -0.78, uMax: 0.76, yMin: 0.022, yMax: 0.047,
      side: -1, offset: 0.0005, thickness: 0.0019, uSteps: 14, vSteps: 8, mirror,
    }),
    pal.palmPad,
  );
  palmPadsGroup.add(upperPalmPad);

  const hypothenarPad = new THREE.Mesh(
    buildConformingPalmPatch({
      uMin: -0.82, uMax: -0.18, yMin: -0.038, yMax: 0.014,
      side: -1, offset: 0.0004, thickness: 0.0020, uSteps: 10, vSteps: 8, mirror,
    }),
    pal.palmPad,
  );
  palmPadsGroup.add(hypothenarPad);

  const thenarPad = new THREE.Mesh(
    buildConformingPalmPatch({
      uMin: 0.22, uMax: 0.80, yMin: -0.038, yMax: 0.004,
      side: -1, offset: 0.0004, thickness: 0.0019, uSteps: 10, vSteps: 8, mirror,
    }),
    pal.palmPad,
  );
  palmPadsGroup.add(thenarPad);

  // Sculpted dorsal armor / back-of-hand shell (distinct per style, all curved conforming shells).
  const dorsalShell = new THREE.Group();
  dorsalShell.name = `${label}DorsalShell`;
  root.add(dorsalShell);

  if (style === 'tactical') {
    const ripstopPanel = new THREE.Mesh(
      buildConformingPalmPatch({
        uRangeFn: (v) => {
          const w = 0.68 + 0.12 * Math.sin(v * Math.PI);
          return [-w, w];
        },
        yMin: -0.042, yMax: 0.018,
        side: 1, offset: 0.0005, thickness: 0.0017, uSteps: 14, vSteps: 10, mirror,
      }),
      pal.fabric,
    );
    dorsalShell.add(ripstopPanel);

    const leatherSaddle = new THREE.Mesh(
      buildConformingPalmPatch({
        uRangeFn: (v) => {
          const w = 0.78 + 0.10 * THREE.MathUtils.smoothstep(v, 0.0, 0.35);
          return [-w, w];
        },
        yMin: 0.008, yMax: 0.052,
        side: 1, offset: 0.0007, thickness: 0.0024, uSteps: 18, vSteps: 10, mirror,
      }),
      pal.back,
    );
    dorsalShell.add(leatherSaddle);

    const tiGuard = new THREE.Mesh(
      buildSculptedKnuckleGuard(mirror, {
        style: 'tactical',
        offset: 0.0022,
        baseThick: 0.0036,
        domeHeight: 0.0052,
        yMin: 0.025,
        yMax: 0.050,
        uRangeFn: (v) => {
          const w = 0.72 + 0.14 * Math.sin(v * Math.PI * 0.85 + 0.15);
          return [-w, w];
        },
      }),
      pal.armor,
    );
    dorsalShell.add(tiGuard);

    // 3 dark recessed vertical ventilation slots seated cleanly in the inter-knuckle valleys.
    for (const [vxCanon, vy] of [[0.019, 0.0415], [-0.0015, 0.0415], [-0.021, 0.0385]]) {
      const sec = samplePalmSection(vy);
      const uSlot = THREE.MathUtils.clamp(
        Math.asin(THREE.MathUtils.clamp((vxCanon - sec[4]) / sec[1], -0.92, 0.92)) / (Math.PI * 0.44),
        -0.82,
        0.82,
      );
      const pSlot = dorsalSurfacePos(uSlot, vy, 0.0074, mirror);
      const vent = new THREE.Mesh(new THREE.CapsuleGeometry(0.0016, 0.0086, 4, 8), pal.palmPad);
      vent.scale.set(0.95, 1.0, 0.44);
      vent.position.set(pSlot[0], pSlot[1], pSlot[2]);
      vent.rotation.set(0.06, uSlot * 0.42 * mirror, 0);
      dorsalShell.add(vent);
    }
  } else if (style === 'luminous') {
    const upperCarapace = new THREE.Mesh(
      buildSculptedKnuckleGuard(mirror, {
        style: 'luminous',
        offset: 0.0018,
        baseThick: 0.0038,
        domeHeight: 0.0034,
        yMin: 0.010,
        yMax: 0.052,
        uRangeFn: (v) => {
          const w = 0.74 + 0.12 * THREE.MathUtils.smoothstep(v, 0.0, 0.45);
          return [-w, w];
        },
      }),
      pal.armor,
    );
    dorsalShell.add(upperCarapace);

    const lowerCarapace = new THREE.Mesh(
      buildConformingPalmPatch({
        uRangeFn: (v) => {
          const w = 0.56 + 0.18 * v;
          return [-w, w];
        },
        yMin: -0.044, yMax: -0.002,
        side: 1, offset: 0.0016, thickness: 0.0036, uSteps: 16, vSteps: 10, mirror,
        sculptFn: (u, v) => Math.sin(u * Math.PI) * 0.0012 * (1 - Math.abs(v - 0.5)),
      }),
      pal.back,
    );
    dorsalShell.add(lowerCarapace);

    // Recessed glowing ice-cyan photonic Y-vein channels conforming to the dorsal hand arch.
    const hL = dorsalSurfacePos(-0.56, 0.004, 0.0042, mirror);
    const hC = dorsalSurfacePos( 0.00, 0.004, 0.0048, mirror);
    const hR = dorsalSurfacePos( 0.56, 0.004, 0.0042, mirror);
    addGlowTube(dorsalShell, hL, hC, 0.0015, 0.0038, pal.accentCore, pal.accentAura);
    addGlowTube(dorsalShell, hC, hR, 0.0015, 0.0038, pal.accentCore, pal.accentAura);

    const bL = dorsalSurfacePos(-0.62, -0.042, 0.0042, mirror);
    const mL = dorsalSurfacePos(-0.74, -0.012, 0.0044, mirror);
    const tL = dorsalSurfacePos(-0.56,  0.004, 0.0044, mirror);
    addGlowTube(dorsalShell, bL, mL, 0.0013, 0.0034, pal.accentCore, pal.accentAura);
    addGlowTube(dorsalShell, mL, tL, 0.0013, 0.0034, pal.accentCore, pal.accentAura);

    const bR = dorsalSurfacePos(0.62, -0.042, 0.0042, mirror);
    const mR = dorsalSurfacePos(0.74, -0.012, 0.0044, mirror);
    const tR = dorsalSurfacePos(0.56,  0.004, 0.0044, mirror);
    addGlowTube(dorsalShell, bR, mR, 0.0013, 0.0034, pal.accentCore, pal.accentAura);
    addGlowTube(dorsalShell, mR, tR, 0.0013, 0.0034, pal.accentCore, pal.accentAura);

    for (const uTick of [-0.58, -0.20, 0.18, 0.56]) {
      const p0 = dorsalSurfacePos(uTick, 0.024, 0.0068, mirror);
      const p1 = dorsalSurfacePos(uTick, 0.034, 0.0068, mirror);
      addGlowTube(dorsalShell, p0, p1, 0.0011, 0.0028, pal.accentCore, pal.accentAura, 8);
    }
  } else {
    // 'shadow': Octagonal contoured carbon knuckle shell framed by crimson-bronze beveled trim.
    const lowerFabric = new THREE.Mesh(
      buildConformingPalmPatch({
        uRangeFn: (v) => {
          const w = 0.66 + 0.14 * Math.sin(v * Math.PI);
          return [-w, w];
        },
        yMin: -0.044, yMax: 0.004,
        side: 1, offset: 0.0005, thickness: 0.0015, uSteps: 14, vSteps: 8, mirror,
      }),
      pal.fabric,
    );
    dorsalShell.add(lowerFabric);

    const trimFrame = new THREE.Mesh(
      buildConformingPalmPatch({
        uRangeFn: (v) => {
          const bot = THREE.MathUtils.smoothstep(v, 0.0, 0.32);
          const top = 1 - THREE.MathUtils.smoothstep(v, 0.80, 1.0) * 0.14;
          const w = (0.64 + 0.25 * bot) * top;
          return [-w, w];
        },
        yMin: -0.005, yMax: 0.052,
        side: 1, offset: 0.0011, thickness: 0.0029, uSteps: 22, vSteps: 14, mirror,
      }),
      pal.trim,
    );
    dorsalShell.add(trimFrame);

    const carbonGuard = new THREE.Mesh(
      buildSculptedKnuckleGuard(mirror, {
        style: 'shadow',
        offset: 0.0020,
        baseThick: 0.0034,
        domeHeight: 0.0052,
        yMin: 0.001,
        yMax: 0.048,
        uRangeFn: (v) => {
          const bot = THREE.MathUtils.smoothstep(v, 0.0, 0.30);
          const top = 1 - THREE.MathUtils.smoothstep(v, 0.80, 1.0) * 0.14;
          const w = (0.56 + 0.25 * bot) * top;
          return [-w, w];
        },
      }),
      pal.armor,
    );
    dorsalShell.add(carbonGuard);

    const lowerChevron = new THREE.Mesh(
      buildConformingPalmPatch({
        uRangeFn: (v) => {
          const w = 0.56 + 0.08 * v;
          return [-w, w];
        },
        yMin: -0.017, yMax: -0.010,
        side: 1, offset: 0.0014, thickness: 0.0020, uSteps: 14, vSteps: 4, mirror,
      }),
      pal.trim,
    );
    dorsalShell.add(lowerChevron);
  }

  // Sculpted wrist guard collar on hand base.
  const wristRing = new THREE.Mesh(buildSculptedWristStrap(0.036, 0.038, 0.024, 0.74, 0.0016), pal.cuff);
  wristRing.position.set(0, -0.049, 0);
  root.add(wristRing);

  // Build 4 articulated fingers (Index, Middle, Ring, Pinky) with full joint capsules & curved guards.
  const digits = {};
  for (const spec of FINGER_SPECS) {
    const mcp = new THREE.Group();
    mcp.name = `${label}${spec.name}MCP`;
    mcp.position.set(spec.x * mirror, spec.y, spec.z);
    root.add(mcp);

    const [l0, l1, l2] = spec.len;
    const exposedSkin = style === 'shadow';
    const matProx = style === 'luminous' ? pal.palm : pal.back;
    const matMid = exposedSkin ? pal.skin : (style === 'tactical' ? pal.fabric : pal.palm);
    const matDist = exposedSkin ? pal.skin : pal.palm;

    // MCP joint capsule dome.
    const mcpCap = new THREE.Mesh(
      new THREE.SphereGeometry(spec.r * 1.01, 14, 10),
      style === 'luminous' ? pal.joint : matProx,
    );
    mcpCap.scale.set(1.0, 0.96, 0.88);
    mcp.add(mcpCap);

    // Proximal phalanx.
    const proxMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r, spec.r * 0.90, l0), matProx);
    mcp.add(proxMesh);

    // Curved conforming dorsal knuckle pad / armor shield.
    if (style === 'tactical') {
      const flexPad = new THREE.Mesh(
        buildCurvedFingerShield({
          rBase: spec.r, rTip: spec.r * 0.90, len: l0, flat: 0.86,
          tStart: 0.14, tEnd: 0.78, halfArc: 0.88, offset: 0.0004, thickness: 0.0024, ribs: 3,
        }),
        pal.joint,
      );
      flexPad.name = `${label}${spec.name}KnucklePad`;
      mcp.add(flexPad);
    } else if (style === 'luminous') {
      const exoProx = new THREE.Mesh(
        buildCurvedFingerShield({
          rBase: spec.r, rTip: spec.r * 0.90, len: l0, flat: 0.86,
          tStart: 0.12, tEnd: 0.86, halfArc: 0.96, offset: 0.0006, thickness: 0.0028,
        }),
        pal.armor,
      );
      exoProx.name = `${label}${spec.name}KnucklePad`;
      mcp.add(exoProx);
    } else {
      const shadowPad = new THREE.Mesh(
        buildCurvedFingerShield({
          rBase: spec.r, rTip: spec.r * 0.90, len: l0, flat: 0.86,
          tStart: 0.16, tEnd: 0.68, halfArc: 0.78, offset: 0.0005, thickness: 0.0022,
        }),
        pal.armor,
      );
      shadowPad.name = `${label}${spec.name}KnucklePad`;
      mcp.add(shadowPad);

      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0018, 0.0014, 6), pal.joint);
      rivet.rotation.x = Math.PI * 0.5;
      rivet.position.set(0, l0 * 0.42, spec.r * 0.86 + 0.0022);
      mcp.add(rivet);

      const hem = new THREE.Mesh(buildFingerHemCuff(spec.r * 0.91, 0.86, 0.0046), pal.hem);
      hem.position.set(0, l0 * 0.92, 0);
      mcp.add(hem);
    }

    // PIP joint capsule / precision mechanical dual-lug hinge.
    if (style === 'luminous') {
      const hingeAxle = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.42, spec.r * 0.42, spec.r * 1.92, 12), pal.joint);
      hingeAxle.rotation.z = Math.PI / 2;
      // Seat the inner axles dorsally to close the wedge between bent segments.
      hingeAxle.name = `${label}${spec.name}PIPRoll`;
      hingeAxle.position.set(0, l0, spec.r * 0.20);
      mcp.add(hingeAxle);
      for (const s of [-1, 1]) {
        const lug = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.50, spec.r * 0.50, 0.0026, 10), pal.trim);
        lug.rotation.z = Math.PI / 2;
        lug.position.set(s * spec.r * 0.88, l0, spec.r * 0.14);
        mcp.add(lug);
      }
    } else {
      const pipCap = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.895, 14, 10), matMid);
      pipCap.scale.set(1.0, 0.92, 0.86);
      pipCap.position.set(0, l0, 0);
      pipCap.name = `${label}${spec.name}PIPRoll`;
      mcp.add(pipCap);
    }

    // Middle phalanx (PIP).
    const pip = new THREE.Group();
    pip.name = `${label}${spec.name}PIP`;
    pip.position.set(0, l0, 0);
    mcp.add(pip);

    const midMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r * 0.89, spec.r * 0.78, l1), matMid);
    pip.add(midMesh);

    if (style === 'luminous') {
      const plateMid = new THREE.Mesh(
        buildCurvedFingerShield({
          rBase: spec.r * 0.89, rTip: spec.r * 0.78, len: l1, flat: 0.86,
          tStart: 0.14, tEnd: 0.86, halfArc: 0.92, offset: 0.0005, thickness: 0.0024,
        }),
        pal.armor,
      );
      pip.add(plateMid);

      const dipHinge = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.34, spec.r * 0.34, spec.r * 1.62, 10), pal.joint);
      dipHinge.rotation.z = Math.PI / 2;
      dipHinge.name = `${label}${spec.name}DIPRoll`;
      dipHinge.position.set(0, l1, spec.r * 0.25);
      pip.add(dipHinge);
    } else if (style === 'tactical') {
      const midStrip = new THREE.Mesh(
        buildCurvedFingerShield({
          rBase: spec.r * 0.89, rTip: spec.r * 0.78, len: l1, flat: 0.86,
          tStart: 0.12, tEnd: 0.86, halfArc: 0.74, offset: 0.0003, thickness: 0.0014, ribs: 2,
        }),
        pal.back,
      );
      pip.add(midStrip);
    } else if (style === 'shadow' && side === 'right' && (spec.name === 'Index' || spec.name === 'Middle')) {
      const tape = new THREE.Mesh(buildAthleticTapeWrap(spec.r * 0.89, spec.r * 0.78, l1, 0.86), pal.tape);
      pip.add(tape);
    }

    if (style !== 'luminous') {
      const dipCap = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.785, 14, 10), matDist);
      dipCap.scale.set(1.0, 0.90, 0.84);
      dipCap.position.set(0, l1, 0);
      dipCap.name = `${label}${spec.name}DIPRoll`;
      pip.add(dipCap);
    }

    // Distal phalanx (DIP).
    const dip = new THREE.Group();
    dip.name = `${label}${spec.name}DIP`;
    dip.position.set(0, l1, 0);
    pip.add(dip);

    const distMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r * 0.78, spec.r * 0.62, l2, 0.84, true), matDist);
    dip.add(distMesh);

    if (style === 'luminous') {
      const cap = new THREE.Mesh(
        buildCurvedFingerShield({
          rBase: spec.r * 0.78, rTip: spec.r * 0.62, len: l2, flat: 0.84,
          tStart: 0.12, tEnd: 0.76, halfArc: 0.88, offset: 0.0005, thickness: 0.0020, tipRound: true,
        }),
        pal.armor,
      );
      dip.add(cap);
    } else if (style === 'tactical') {
      const tipCap = new THREE.Mesh(
        buildCurvedFingerShield({
          rBase: spec.r * 0.78, rTip: spec.r * 0.62, len: l2, flat: 0.84,
          tStart: 0.18, tEnd: 0.72, halfArc: 0.82, offset: 0.0003, thickness: 0.0012, tipRound: true,
        }),
        pal.back,
      );
      dip.add(tipCap);
    } else if (exposedSkin) {
      const nail = new THREE.Mesh(buildCurvedNailGeometry(spec.r * 0.78, spec.r * 0.62, l2, 0.84), pal.nail);
      nail.name = `${label}${spec.name}Nail`;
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

  const mcpCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.0122, 16, 12),
    style === 'luminous' ? pal.joint : pal.palm,
  );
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
    style === 'shadow' ? pal.skin : (style === 'tactical' ? pal.fabric : pal.palm),
  );
  thumbMcp.add(tProx);

  if (style === 'luminous') {
    const thumbPad = new THREE.Mesh(
      buildCurvedFingerShield({
        rBase: 0.0120, rTip: 0.0104, len: proxLen, flat: 0.88,
        tStart: 0.14, tEnd: 0.84, halfArc: 0.94, offset: 0.0006, thickness: 0.0026,
      }),
      pal.armor,
    );
    thumbPad.name = `${label}ThumbPad`;
    thumbMcp.add(thumbPad);
  } else if (style === 'tactical') {
    const thumbPad = new THREE.Mesh(
      buildCurvedFingerShield({
        rBase: 0.0120, rTip: 0.0104, len: proxLen, flat: 0.88,
        tStart: 0.14, tEnd: 0.82, halfArc: 0.86, offset: 0.0004, thickness: 0.0020, ribs: 2,
      }),
      pal.back,
    );
    thumbPad.name = `${label}ThumbPad`;
    thumbMcp.add(thumbPad);
  } else {
    const thumbCuff = new THREE.Mesh(buildFingerHemCuff(0.0124, 0.88, 0.0056), pal.hem);
    thumbCuff.name = `${label}ThumbPad`;
    thumbCuff.position.set(0, 0.0028, 0);
    thumbMcp.add(thumbCuff);
  }

  const ipCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.0103, 14, 12),
    style === 'shadow' ? pal.skin : (style === 'luminous' ? pal.joint : pal.back),
  );
  ipCap.scale.set(1.0, 0.94, 0.86);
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
  if (style === 'luminous') {
    const tCap = new THREE.Mesh(
      buildCurvedFingerShield({
        rBase: 0.0102, rTip: 0.0084, len: distLen, flat: 0.84,
        tStart: 0.12, tEnd: 0.74, halfArc: 0.86, offset: 0.0005, thickness: 0.0020, tipRound: true,
      }),
      pal.armor,
    );
    thumbIp.add(tCap);
  } else if (style === 'shadow') {
    const nail = new THREE.Mesh(buildCurvedNailGeometry(0.0102, 0.0084, distLen, 0.84), pal.nail);
    nail.name = `${label}ThumbNail`;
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
    const extGeo = new THREE.CylinderGeometry(0.053, 0.066, 0.72, 20, 1, false);
    extGeo.scale(1.0, 1.0, 0.86);
    extGeo.translate(0, -0.34, 0);
    const extMesh = new THREE.Mesh(extGeo, pal.sleeve);
    extMesh.name = 'UpperForearmContinuation';
    sleeveGroup.add(extMesh);
  }

  // Forearm cuff & style-specific hardware along local Y in [0..1] (y=1 is at the wrist!).
  const cuffBase = new THREE.Mesh(buildSculptedWristStrap(0.0375, 0.0435, 0.145, 0.82, 0.0014), pal.cuff);
  cuffBase.position.set(0, 0.90, 0);
  sleeveGroup.add(cuffBase);

  if (style === 'tactical') {
    const strap = new THREE.Mesh(buildSculptedWristStrap(0.0402, 0.0412, 0.042, 0.84, 0.0018), pal.back);
    strap.position.set(0, 0.948, 0);
    sleeveGroup.add(strap);

    const buckleFrame = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0026, 8, 18), pal.trim);
    buckleFrame.scale.set(0.62, 1.18, 0.65);
    buckleFrame.position.set(0.014 * mirror, 0.948, 0.0345);
    sleeveGroup.add(buckleFrame);

    const pullTab = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.016, 6, 10), pal.palmPad);
    pullTab.scale.set(1.25, 1.0, 0.34);
    pullTab.rotation.z = Math.PI * 0.5;
    pullTab.position.set(-0.008 * mirror, 0.948, 0.0352);
    sleeveGroup.add(pullTab);

    if (side === 'left') {
      addGlowTube(sleeveGroup, [0.004 * mirror, 0.944, 0.0385], [0.016 * mirror, 0.944, 0.0385], 0.0020, 0.0048, pal.accentCore, pal.accentAura);
    }
  } else if (style === 'luminous') {
    const armorShell = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.055, 0.34, 24, 1, false, -0.88, 2.75), pal.armor);
    armorShell.scale.z = 0.85;
    armorShell.position.set(0, 0.72, 0.004);
    sleeveGroup.add(armorShell);

    const cuffLock = new THREE.Mesh(buildSculptedWristStrap(0.041, 0.043, 0.048, 0.85, 0.0022), pal.trim);
    cuffLock.position.set(0, 0.935, 0);
    sleeveGroup.add(cuffLock);

    addGlowTube(sleeveGroup, [0.012 * mirror, 0.54, 0.041], [0.006 * mirror, 0.97, 0.033], 0.0020, 0.0050, pal.accentCore, pal.accentAura);
    addGlowTube(sleeveGroup, [-0.014 * mirror, 0.935, 0.036], [0.014 * mirror, 0.935, 0.036], 0.0014, 0.0036, pal.accentCore, pal.accentAura);
    if (side === 'left') {
      const holoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.072), pal.wristHolo);
      holoPlane.position.set(-0.042, 0.89, 0.056);
      holoPlane.rotation.set(-0.18, -0.62, -0.06);
      holoPlane.renderOrder = 5;
      sleeveGroup.add(holoPlane);
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.045 + i * 0.004, 0.0042, 8, 24), pal.cuff);
      band.scale.set(1.02, 0.82, 1);
      band.rotation.set(Math.PI / 2 + (i % 2 ? 0.34 : -0.34), 0, 0);
      band.position.set(0, 0.64 + i * 0.11, 0);
      sleeveGroup.add(band);
    }
    const guard = new THREE.Mesh(buildSculptedWristStrap(0.0395, 0.0425, 0.058, 0.84, 0.0020), pal.armor);
    guard.position.set(0, 0.94, 0);
    sleeveGroup.add(guard);

    const trimClasp = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, 0.018, 6, 10), pal.trim);
    trimClasp.scale.set(1.0, 1.0, 0.45);
    trimClasp.rotation.z = Math.PI * 0.5;
    trimClasp.position.set(0.012 * mirror, 0.944, 0.0345);
    sleeveGroup.add(trimClasp);

    addGlowTube(sleeveGroup, [-0.010 * mirror, 0.935, 0.0355], [0.012 * mirror, 0.935, 0.0355], 0.0017, 0.0042, pal.accentCore, pal.accentAura);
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

  const axisVec = new THREE.Vector3();
  const elbowPos = new THREE.Vector3();
  const wristWorld = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();
  const basisMat = new THREE.Matrix4();
  const sideAxis = new THREE.Vector3();
  const dorsalAxis = new THREE.Vector3();
  const forearmLength = 0.44;

  function updateSleeve(wristPosInRig, shoulderHint, dorsalHint = null) {
    elbowPos.copy(shoulderHint).sub(wristPosInRig);
    const dist = elbowPos.length();
    if (dist > 0.001) {
      const clampedLen = THREE.MathUtils.clamp(dist, forearmLength * 0.84, forearmLength * 1.12);
      elbowPos.multiplyScalar(clampedLen / dist).add(wristPosInRig);
    } else {
      elbowPos.copy(shoulderHint);
    }
    axisVec.subVectors(wristPosInRig, elbowPos);
    const len = Math.max(0.05, axisVec.length());
    sleeveGroup.position.copy(elbowPos);
    const width = root.parent?.scale.x ?? 1;
    sleeveGroup.scale.set(width, len, width);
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
