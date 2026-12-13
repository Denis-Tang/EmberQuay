import * as THREE from 'three';
import {
  addGlowTube,
  glowAuraMaterial,
  glowCoreMaterial,
  holoPanelMaterial,
  studioFinish,
} from './weapon-fx.js';

const UP = new THREE.Vector3(0, 1, 0);

// Hand materials are procedural. Share vertices across the wrap instead of
// splitting the normals at a UV seam. Rings progress along +Y, from +X to +Z.
function shell(rings, endY) {
  const n = rings[0].length;
  const last = (rings.length - 1) * n;
  const points = rings.flat(2);
  const indices = [];
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % n ? i + 1 : i + 1 - n;
    indices.push(i, i + n, j + n, i, j + n, j);
  }
  for (const base of [0, last]) {
    const ring = rings[base / n];
    const center = points.length / 3;
    for (let axis = 0; axis < 3; axis++) {
      const average = ring.reduce((sum, p) => sum + p[axis], 0) / n;
      points.push(axis === 1 && base === last ? endY ?? average : average);
    }
    for (let i = 0; i < n; i++) {
      const a = base + i, b = base + (i + 1) % n;
      if (base === 0) indices.push(center, a, b);
      else indices.push(center, b, a);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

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

// High-detail sculpted anatomical palm (13 sections x 20 radial segments).
function buildPalmGeometry(mirror = 1) {
  const segs = 20;
  const rings = PALM_SECTIONS.map((sec) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push(evalPalmRingPoint(sec, a, mirror));
    }
    if (mirror < 0) ring.reverse();
    return ring;
  });
  return shell(rings);
}

// Three anti-slip panels share a mesh. Tuck their edges into the palm
// and leave the middle ring clear for the reload contact.
function buildPalmPads(mirror) {
  const points = [], indices = [];
  function patch(u0, u1, y0, y1, cols, rows) {
    for (let j = 0; j <= rows; j++) {
      const section = samplePalmSection(THREE.MathUtils.lerp(y0, y1, j / rows));
      for (let i = 0; i <= cols; i++) {
        const u = THREE.MathUtils.lerp(u0, u1, i / cols);
        const [x, y, z] = evalPalmRingPoint(section, -Math.acos(u), mirror);
        const edge = !i || !j || i === cols || j === rows;
        const n = points.length / 3;
        points.push(x, y, z + (edge ? .0004 : -.0024));
        if (i && j) indices.push(n-cols-2, n-1, n, n-cols-2, n, n-cols-1);
      }
    }
  }
  patch(-.78, .76, .022, .047, 6, 3);
  patch(-.82, -.18, -.038, .014, 3, 4);
  patch(.22, .80, -.038, .004, 3, 4);
  if (mirror < 0) indices.reverse();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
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

// Keep the joint center at the bone endpoint. The rolled surface extends
// around that pivot so the next segment can curl without opening a wedge.
function buildPhalanxGeometry(rBase, rTip, len, flat = 0.86, tipRound = false, hem = false) {
  // MERGE-DECISION: sample the sculpted pads on shared rings to retain
  // the two-hand mesh budget and continuous joint rolls during flexion.
  const rows = (tipRound ? [0, .24, .5, .72] : [0, .46, .84, 1])
    .map(t => [t * len, evalPhalanxRadius(rBase, rTip, t, tipRound)]);
  if (hem) rows.splice(2, 1, [len*.74, rTip*.98], [len*.80, rTip*1.08], [len*.9, rTip*1.07]);
  const [neck, radius] = rows.at(-1);
  const depth = tipRound ? len - neck : radius * flat;
  for (const angle of [Math.PI / 6, Math.PI / 3, Math.PI * 0.43]) {
    rows.push([neck + depth * Math.sin(angle), radius * Math.cos(angle)]);
  }
  const segments = 10;
  const rings = rows.map(([y, r]) => Array.from({ length: segments }, (_, i) => {
    const a = Math.PI * 2 * i / segments;
    const ca = Math.cos(a), sa = Math.sin(a);
    const t = Math.min(1, y / (tipRound ? len * .80 : len));
    const pad = Math.sin(t * Math.PI) * r * (tipRound ? .15 : .13);
    const x = Math.sign(ca) * Math.abs(ca) ** .92 * r;
    const z = sa * r * flat * (sa > 0 ? .96 : 1.02) - pad * Math.max(0, -sa) ** 1.4;
    return [x, y, z];
  }));
  const geo = shell(rings, neck + depth);
  if (hem) {
    const shades = [], tint = new THREE.Color();
    for (const color of [0x191e25,0x333c4b,0x1b212b,0x64504b,0x292e37,0x241d20,0x19171b,0x19171b,0x19171b]) {
      tint.setHex(color);
      for (let i=0; i<segments; i++) shades.push(tint.r,tint.g,tint.b);
    }
    shades.push(0,0,0,0,0,0);
    geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  }
  return geo;
}

// A low curved shield with tucked corners; the long edges follow finger curvature.
function fingerShield(width, height, depth) {
  const rings = [[-0.50, 0.55, 0.55], [-0.37, 1, 1], [0.29, 0.92, 0.96], [0.50, 0.61, 0.48]]
    .map(([y, w, h]) => Array.from({ length: 8 }, (_, i) => {
      const a = Math.PI * i / 4;
      const x = Math.cos(a) * w;
      return [x * width * 0.5, y * height, (Math.sin(a) * h * 0.5 - x * x * 0.47) * depth];
    }));
  return shell(rings);
}

// Sculpted multi-turn overlapping athletic grip tape wrap around middle phalanx (clears volar pad cleanly).
function buildAthleticTapeWrap(rBase, rTip, len, flat = 0.86) {
  const segs = 10;
  const rows = 8;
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
  return shell(rings);
}

// Anatomical curved fingernail conforming flush to the tapered dorsal surface of the fingertip.
function buildCurvedNailGeometry(rBase, rTip, len, flat = 0.84) {
  const uSteps = 6;
  const vSteps = 4;
  const positions = [];
  const uvs = [];
  const indices = [];

  const radiusAt = t => evalPhalanxRadius(rBase, rTip, t, true);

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
      indices.push(a, b, a + 1, a + 1, b, b + 1);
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
    [0.014, -0.047, -0.005, 0.0175, 0.0155],
    [0.021, -0.039, -0.008, 0.0196, 0.0170],
    [0.028, -0.030, -0.012, 0.0205, 0.0174],
    [0.034, -0.020, -0.017, 0.0196, 0.0164],
    [0.038, -0.010, -0.022, 0.0176, 0.0150],
    [0.041,  0.000, -0.026, 0.0148, 0.0128],
    [0.043,  0.009, -0.030, 0.0112, 0.0100],
  ];
  const segs = 12;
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
  return shell(rings);
}

// The band edges are rows of the sleeve itself. They taper with the arm and
// stay attached during animation, including when seen edge-on in inspection.
function buildForearmGeometry(style, mirror, extend) {
  const rows = extend ? [[-0.70, 0, 0.009, 1]] : [];
  const wrapped = style === 'shadow';
  const steps = wrapped ? 9 : style === 'luminous' ? 10 : 20;
  for (let i = 0; i <= steps; i++) rows.push([i / steps * (wrapped ? 0.47 : 1), 0, 0, 1]);
  if (wrapped) {
    // [along sleeve, diagonal, relief, lightness]. Tuck the cloth into each hem.
    for (const [mid, tilt] of [[0.55, 0.026], [0.66, -0.023], [0.77, 0.022]]) {
      rows.push([mid - 0.027, tilt, -0.001, 0.48], [mid - 0.019, tilt, 0.002, 1.7],
        [mid - 0.013, tilt, 0.003, 2.4], [mid + 0.014, tilt, 0.003, 1.8],
        [mid + 0.019, tilt, 0.002, 2.2], [mid + 0.025, tilt, -0.001, 0.55]);
    }
    rows.push([0.83, 0, 0, 1], [0.94, 0, 0, 1], [1, 0, 0, 1]);
  }
  const shades = [];
  const segments = style === 'luminous' ? 16 : 20;
  const rings = rows.map(([height, tilt, relief, tint]) => Array.from({ length: segments }, (_, i) => {
    const a = i * 2 * Math.PI / segments;
    const ca = Math.cos(a), sa = Math.sin(a);
    const along = height + tilt * ca * mirror;
    const t = Math.max(0, along);
    const rx = THREE.MathUtils.lerp(0.062, 0.033, Math.pow(t, 0.82)) * (1 + 0.08 * Math.sin(t * Math.PI));
    let fold = 0.01 * Math.cos(t * 14);
    if (style === 'tactical') {
      const bunch = Math.exp(-Math.pow((t - 0.74) / 0.14, 2));
      fold = (0.025 + 0.055 * bunch) * Math.sin(t * 28 + Math.cos(a * 2 + t * 5) * 1.4);
    } else if (wrapped) {
      fold = 0.034 * Math.sin(t * 25 + Math.sin(a * 2 + t * 4) * 1.65);
      const facing = Math.max(0,ca*mirror);
      const binding = relief === .003 && facing > .92;
      if (binding) shades.push(12,1.55,1.26);
      else shades.push(tint,tint*1.07,tint*1.13);
    }
    return [
      ca * (rx * (1 + fold) + relief) - mirror * 0.015 * Math.sin(t * Math.PI),
      along,
      sa * (rx * 0.82 * (1 + fold * 0.85) + relief) + 0.008 * Math.sin(t * Math.PI),
    ];
  }));
  const geo = shell(rings);
  if (wrapped) {
    shades.push(1, 1, 1, 1, 1, 1);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  }
  return geo;
}

// One fitted surface across all four metacarpals. Height and lightness
// are sampled separately so each crease still reads at gameplay scale.
const inlays = {
  shadow:   { base: 0x333e4a, pad: 0x45505e, welt: 0xcd3e39, thread: 0xd5987f, trough: 0x131721 },
  tactical: { base: 0x455248, pad: 0x596873, welt: 0x939e88, thread: 0xe0c494, trough: 0x1d2828 },
  luminous: { base: 0xc7d6e1, pad: 0xf0f6fa, welt: 0x36ddff, thread: 0x87f9ff, trough: 0x2b414d },
};

const knuckles = [
  { x:  0.029, y: 0.0415, r: 0.0086, h: 1.00 },
  { x:  0.009, y: 0.0435, r: 0.0090, h: 1.08 },
  { x: -0.012, y: 0.0405, r: 0.0084, h: 0.96 },
  { x: -0.030, y: 0.0360, r: 0.0074, h: 0.82 },
];

function buildDorsal(group, style, mirror, finish, light) {
  const colors = inlays[style] ?? inlays.tactical, luminous = style === 'luminous';
  const vertices = [], indices = [], shades = [];
  // y, fraction of palm width, lift at the crown, finish, lightness.
  // Narrow double rows form the recessed piping below the knuckles.
  const rows = [
    [-.040, .60, -.0030, 'trough', 1],
    [-.033, .67,  .0014, 'base', .78],
    [-.026, .73,  .0020, 'base', 1],
    [-.017, .78,  .0010, 'trough', 1],
    [-.013, .80,  .0029, 'base', .98],
    [ .008, .85,  .0039, 'base', 1.08],
    [ .012, .87,  .0022, 'trough', 1],
    [ .014, .88,  .0023, 'welt', .85],
    [ .016, .89,  .0024, 'welt', 1.35],
    [ .019, .90,  .0016, 'trough', 1],
    [ .027, .92,  .0030, 'base', 1],
    [ .030, .93,  .0015, 'trough', 1],
    [ .034, .95,  .0047, 'pad', .86],
    [ .041, .95,  .0068, 'pad', 1.2],
    [ .048, .93,  .0040, 'pad', .77],
    [ .053, .91, -.0030, 'trough', 1],
  ];
  const stride = 25;
  const color = new THREE.Color();
  for (let r = 0; r < rows.length; r++) {
    const [height, width, depth, tone, gain] = rows[r];
    const knuckle = THREE.MathUtils.smoothstep(height,.014,.042);
    for (let col = 0; col < stride; col++) {
      const u = col / 12 - 1, edge = Math.abs(u);
      const t = 1 - Math.abs(col % 6 - 3) / 3;
      const crown = luminous ? Math.min(1, 2*t) : Math.sin(Math.PI * t / 2);
      // The little-finger side dips earlier. The transverse seam follows
      // the wrist, then rises toward the central pair of knuckles.
      const y = height + (.006 - .0035 * knuckle) * (1 - (u-.15)**2)
        - .002 * knuckle + .0012 * crown;
      const cosine = Math.sign(u) * Math.abs(u * width) ** (1 / .84);
      const [x, , back] = evalPalmRingPoint(samplePalmSection(y), Math.acos(cosine));
      let dome = 0;
      for (const k of knuckles) {
        const dx = (x - k.x) / k.r, dy = (y - k.y) / (k.r * .86);
        dome = Math.max(dome, Math.exp(-1.65 * (dx * dx + dy * dy)) * k.h);
      }
      // Bury the cut edge in the glove. Internal troughs stay above the
      // palm so that movement and oblique viewing angles cannot reveal gaps.
      const lift = edge === 1 ? -.003 : depth > 0 ? .0007 + (depth-.0007) * crown : depth;
      const vent = style === 'tactical' && tone === 'pad' && t === 0 && edge < 1;
      const relief = dome * (luminous ? .0034 : .0052) - (vent ? .0006 : 0);
      vertices.push(x * mirror, y, back + lift + relief);
      const piping = tone === 'welt' && (luminous || edge >= .25);
      const trim = style === 'shadow' && edge > .90 && height >= -.005;
      const material = trim ? 'welt' : piping || tone !== 'welt' ? tone : 'base';
      color.setHex(t === 0 ? colors.trough : colors[material]);
      color.multiplyScalar(gain * (.52 + .48*crown));
      shades.push(color.r, color.g, color.b);
      if (r && col) {
        const i = vertices.length / 3 - stride - 2;
        indices.push(i,i+1,i+stride, i+1,i+stride+1,i+stride);
      }
    }
  }

  // Short thread runs follow the actual vertices along both side seams.
  // Keeping them in this buffer avoids separate draw calls for stitches.
  if (!luminous) for (const col of [1, stride-2]) {
    color.setHex(colors.thread);
    for (let r = 1; r < rows.length - 2; r++) {
      const v = 3 * (r*stride + col);
      const stitches = Math.max(1, Math.round((vertices[v+3*stride+1]-vertices[v+1])/.005));
      for (let i = 0; i < stitches; i++) {
        const start = vertices.length / 3;
        for (const dt of [.13,.78]) for (const dx of [-.00048,.00048]) {
          const at = d => THREE.MathUtils.lerp(vertices[v+d],vertices[v+3*stride+d], (i+dt)/stitches);
          vertices.push(at(0)+dx*mirror, at(1), at(2)+.00076);
          shades.push(color.r,color.g,color.b);
        }
        indices.push(start,start+1,start+2, start+1,start+3,start+2);
      }
    }
  }
  if (mirror < 0) indices.reverse();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, finish));

  // Keep the ceramic glove's pulsing channels in the two outside grooves.
  // The ribbons sample the same grid as the plates, including their arch.
  if (luminous) {
    const rail = [], uv = [], triangles = [];
    for (const col of [6,18]) {
      for (let row = 1; row <= 7; row++) {
        const i = (row*stride + col)*3;
        const n = rail.length / 3;
        for (const edge of [-1,1]) {
          rail.push(vertices[i]+edge*.0013, vertices[i+1], vertices[i+2]+.0011);
          uv.push((row-1)/6, edge > 0 ? 1 : 0);
        }
        if (row > 1) triangles.push(n-2,n-1,n, n-1,n+1,n);
      }
    }
    // Join the two luminous branches across the metacarpal arch.
    for (let col = 6; col <= 18; col += 2) {
      const i = (5 * stride + col) * 3, n = rail.length / 3;
      for (const edge of [-1, 1]) {
        rail.push(vertices[i], vertices[i+1] + edge * .0013, vertices[i+2] + .0011);
        uv.push((col - 6) / 12, edge > 0 ? 1 : 0);
      }
      if (col > 6) triangles.push(n-2,n,n-1, n-1,n,n+1);
    }
    const channels = new THREE.BufferGeometry();
    channels.setAttribute('position',new THREE.Float32BufferAttribute(rail,3));
    channels.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    channels.setIndex(triangles);
    channels.computeVertexNormals();
    group.add(new THREE.Mesh(channels,light));
  }
}

// A tapered welt rolls over the edge of the sleeve. Its seam and two
// breaks in the colored binding are baked into the same vertex grid.
function buildCuff(style, mirror) {
  const colors = inlays[style] ?? inlays.tactical, shadow = style === 'shadow';
  const rows = [
    [.825, .039, 'trough'], [.842, .045, 'base'], [.857, .044, 'pad'],
    ...(shadow ? [[.885, .041, 'base'], [.895, .042, 'trough'],
      [.913, .043, 'pad'], [.936, .042, 'base']] : []),
    [.951, .041, 'welt'], [.962, .041, 'welt'], [.979, .036, 'trough'],
  ];
  const shades = [], tint = new THREE.Color();
  const rings = rows.map(([y,r,part]) => Array.from({length:16}, (_,i) => {
    const a = i * Math.PI/8;
    const accent = part === 'welt' && (i%8 === 0 || i%8 === 4);
    const f = accent ? 'trough' : part;
    tint.setHex(colors[f]);
    shades.push(tint.r,tint.g,tint.b);
    return [Math.cos(a)*r, y + mirror * Math.sin(a*2) * .007, Math.sin(a)*r*.82];
  }));
  shades.push(0,0,0,0,0,0);
  const geo = shell(rings);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  return geo;
}

// Soft occlusion at the glove opening and warm color around the flexion
// creases. Apply once at build time, never during pose interpolation.
function shadeSkin(geo, length, isTip) {
  const pos = geo.attributes.position, shades = [];
  for (let i=0; i<pos.count; i++) {
    const t = pos.getY(i)/length;
    const exposure = THREE.MathUtils.smoothstep(t,0,.47);
    const warmth = isTip ? t*t : Math.exp(-((t-.88)**2)/.015);
    const value = THREE.MathUtils.lerp(isTip ? .81 : .43, 1, exposure);
    shades.push(value, value*(1-.18*warmth), value*(1-.13*warmth));
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  return geo;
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
    };
  }
  if (style === 'shadow') {
    return {
      palm: studioFinish(0x21252b, 0.72, 0.05, { surface: 0, strength: 0.22, bump: 0.42, reflection: 0.24, rimTint: 0xff5a6f }),
      palmPad: studioFinish(0x191d22, 0.80, 0.04, { surface: 7, strength: 0.24, bump: 0.50, reflection: 0.18, rimTint: 0xff5a6f }),
      back: studioFinish(0x232830, 0.62, 0.08, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.30, rimTint: 0xff6b7a }),
      armor: studioFinish(0x242b35, 0.34, 0.24, { surface: 2, strength: 0.34, bump: 0.44, clearcoat: 0.48, clearcoatRoughness: 0.20, reflection: 0.52, rimTint: 0xff5e72 }),
      joint: studioFinish(0x3a424d, 0.42, 0.56, { surface: 1, strength: 0.18, bump: 0.26, reflection: 0.56 }),
      trim: studioFinish(0xab4439, 0.32, 0.72, { surface: 1, strength: 0.16, bump: 0.22, reflection: 0.72, rimTint: 0xff7060 }),
      sleeve: studioFinish(0x1a1e25, 0.76, 0.05, { surface: 3, strength: 0.26, bump: 0.42, reflection: 0.20, rimTint: 0x70b8ff }),
      cuff: studioFinish(0x272d36, 0.56, 0.22, { surface: 0, strength: 0.22, bump: 0.38, reflection: 0.34 }),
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
  };
}

// Finger specs in canonical hand space (+Y distal, +Z dorsal, +X radial for left hand).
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
    Index:  { mcp: .08, pip: .47, dip: .68, splay: .01 },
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
  for (const { name } of FINGER_SPECS) {
    const fa = a[name], fb = b[name];
    const finger = out[name] ??= {};
    finger.mcp = THREE.MathUtils.lerp(fa.mcp, fb.mcp, k);
    finger.pip = THREE.MathUtils.lerp(fa.pip, fb.pip, k);
    finger.dip = THREE.MathUtils.lerp(fa.dip, fb.dip, k);
    finger.splay = THREE.MathUtils.lerp(fa.splay, fb.splay, k);
  }
  const ta = a.Thumb, tb = b.Thumb;
  const thumb = out.Thumb ??= {};
  thumb.cmcX = THREE.MathUtils.lerp(ta.cmcX, tb.cmcX, k);
  thumb.cmcY = THREE.MathUtils.lerp(ta.cmcY, tb.cmcY, k);
  thumb.cmcZ = THREE.MathUtils.lerp(ta.cmcZ, tb.cmcZ, k);
  thumb.mcpOpp = THREE.MathUtils.lerp(ta.mcpOpp || 0, tb.mcpOpp || 0, k);
  thumb.mcpRoll = THREE.MathUtils.lerp(ta.mcpRoll || 0, tb.mcpRoll || 0, k);
  thumb.mcp = THREE.MathUtils.lerp(ta.mcp, tb.mcp, k);
  thumb.ip = THREE.MathUtils.lerp(ta.ip, tb.ip, k);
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
  const pads = new THREE.Mesh(buildPalmPads(mirror), pal.palmPad);
  pads.name = `${label}PalmPads`;
  root.add(pads);

  const dorsalShell = new THREE.Group();
  dorsalShell.name = `${label}DorsalShell`;
  const ceramic = style === 'luminous';
  const finish = studioFinish(0xffffff, ceramic ? .27 : .54, ceramic ? .20 : .13, {
    surface: style === 'shadow' ? 2 : ceramic ? 0 : 3,
    strength: ceramic ? .11 : .36, clearcoat: ceramic ? .62 : 0,
    rimTint: ceramic ? 0x7cf9ff : style === 'shadow' ? 0xf08a7c : 0xb1d3df,
  });
  finish.vertexColors = true;
  if (pal.skin) pal.skin.vertexColors = true;
  buildDorsal(dorsalShell,style,mirror,finish,pal.accentCore);
  root.add(dorsalShell);

  // A curved inner cuff closes the wrist when the sleeve tilts off its axis.
  const collar = [[-0.024, 0.019], [-0.016, 0.033], [-0.009, 0.037],
    [0.007, 0.036], [0.011, 0.033]].map(([y, r]) => Array.from({ length: 16 }, (_, i) => {
      const a = Math.PI * i / 8;
      return [r * Math.cos(a), y, r * Math.sin(a)];
    }));
  const wristRing = new THREE.Mesh(shell(collar), pal.cuff);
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
    const matProx = exposedSkin ? finish : ceramic ? pal.palm : pal.back;
    const matMid = exposedSkin ? pal.skin : pal.palm;
    const matDist = exposedSkin ? pal.skin : pal.palm;

    // Proximal phalanx.
    const proxMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r, spec.r * 0.90, l0, .86, false, exposedSkin), matProx);
    proxMesh.name = `${label}${spec.name}PIPRoll`;
    mcp.add(proxMesh);

    // Knuckle dorsal armor / pad on proximal segment.
    const knucklePad = new THREE.Mesh(
      fingerShield(spec.r * 1.48, l0 * 0.56, spec.r * 0.62),
      style === 'shadow' ? pal.back : pal.armor,
    );
    knucklePad.name = `${label}${spec.name}KnucklePad`;
    knucklePad.position.set(0, l0 * 0.42, spec.r * 0.72);
    mcp.add(knucklePad);

    if (style === 'luminous') {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.45, spec.r * 0.45, spec.r * 1.75, 9), pal.joint);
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
    midMesh.name = `${label}${spec.name}DIPRoll`;
    if (exposedSkin) shadeSkin(midMesh.geometry,l1,false);
    pip.add(midMesh);

    if (style === 'luminous') {
      const plateMid = new THREE.Mesh(fingerShield(spec.r * 1.32, l1 * 0.72, spec.r * 0.48), pal.armor);
      plateMid.position.set(0, l1 * 0.50, spec.r * 0.62);
      pip.add(plateMid);
    } else if (style === 'shadow' && side === 'right' && (spec.name === 'Index' || spec.name === 'Middle')) {
      // Tactical athletic finger tape wrap matching the shadow operative concept render.
      const tape = new THREE.Mesh(buildAthleticTapeWrap(spec.r * .89, spec.r * .78, l1), pal.tape);
      pip.add(tape);
    }

    // Distal phalanx (DIP).
    const dip = new THREE.Group();
    dip.name = `${label}${spec.name}DIP`;
    dip.position.set(0, l1, 0);
    pip.add(dip);

    const distMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r * 0.78, spec.r * 0.62, l2, 0.84, true), matDist);
    if (exposedSkin) shadeSkin(distMesh.geometry,l2,true);
    dip.add(distMesh);

    if (style === 'luminous') {
      const cap = new THREE.Mesh(fingerShield(spec.r * 1.12, l2 * 0.56, spec.r * 0.36), pal.armor);
      cap.position.set(0, l2 * 0.44, spec.r * 0.50);
      dip.add(cap);
    } else if (exposedSkin) {
      // Flush curved fingernail conforming smoothly to tapered dorsal fingertip.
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

  const thumbMcp = new THREE.Group();
  thumbMcp.name = `${label}ThumbMCP`;
  thumbMcp.position.set(0, metaLen, 0);
  thumbBase.add(thumbMcp);

  const proxLen = 0.030;
  const tProx = new THREE.Mesh(
    buildPhalanxGeometry(0.0120, 0.0104, proxLen, 0.88),
    style === 'shadow' ? pal.skin : pal.back,
  );
  if (pal.skin) shadeSkin(tProx.geometry,proxLen,false);
  thumbMcp.add(tProx);

  if (style === 'luminous' || style === 'tactical') {
    const thumbPad = new THREE.Mesh(fingerShield(0.013, 0.015, 0.0042), pal.armor);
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

  const thumbIp = new THREE.Group();
  thumbIp.name = `${label}ThumbIP`;
  thumbIp.position.set(0, proxLen, 0);
  thumbMcp.add(thumbIp);

  const distLen = 0.025;
  const tDist = new THREE.Mesh(
    buildPhalanxGeometry(0.0102, 0.0084, distLen, 0.84, true),
    style === 'shadow' ? pal.skin : pal.palm,
  );
  if (pal.skin) shadeSkin(tDist.geometry,distLen,true);
  thumbIp.add(tDist);
  if (style === 'shadow') {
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

  pal.sleeve.vertexColors = style === 'shadow';
  const armMesh = new THREE.Mesh(buildForearmGeometry(style, mirror, extendForearm), pal.sleeve);
  sleeveGroup.add(armMesh);

  // Forearm cuff & style-specific hardware along local Y in [0..1] (y=1 is at the wrist!).
  const cuffBase = new THREE.Mesh(buildCuff(style,mirror), finish);
  sleeveGroup.add(cuffBase);

  if (style === 'tactical') {
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.040, 0.038, 20), pal.armor);
    strap.scale.z = 0.84;
    strap.position.set(0, 0.955, 0);
    sleeveGroup.add(strap);

    const buckleFrame = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0026, 5, 12), pal.trim);
    buckleFrame.scale.set(0.62, 1.18, 0.65);
    buckleFrame.position.set(0.014 * mirror, 0.948, 0.0345);
    sleeveGroup.add(buckleFrame);

    const pullTab = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.016, 3, 8), pal.palmPad);
    pullTab.scale.set(1.25, 1.0, 0.34);
    pullTab.rotation.z = Math.PI * 0.5;
    pullTab.position.set(-0.008 * mirror, 0.948, 0.0352);
    sleeveGroup.add(pullTab);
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
    // The diagonal wraps are built into the sleeve.
    addGlowTube(sleeveGroup, [-0.010 * mirror, 0.935, 0.035], [0.012 * mirror, 0.935, 0.035], 0.0020, 0.0048, pal.accentCore, pal.accentAura);
  }

  function setPose(pose) {
    for (const { name } of FINGER_SPECS) {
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
