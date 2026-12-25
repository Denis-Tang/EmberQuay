import * as T from 'three';
import { random } from './world-kit.js';
import { frontage } from './facades.js';
import { PAL } from './vespera-landmarks.js';

const PI = Math.PI;
const TAU = PI * 2;
const HALF = PI * 0.5;

// Shared reusable high-craft procedural templates (built once, stamped via worldKit batching).
// Avoid r = 0.00 poles in LatheGeometry so Three.js emits zero degenerate cap triangles!
const latheGeo = (pts, segs = 12) =>
  new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(Math.max(0.012, r), y)), segs);

// Classical turned limestone baluster (height = 0.62m, y in [0, 0.62])
const BALUSTER_GEO = latheGeo([
  [0.095, 0.00], [0.095, 0.06], [0.072, 0.10], [0.056, 0.15],
  [0.088, 0.24], [0.102, 0.32], [0.084, 0.42], [0.048, 0.50],
  [0.068, 0.56], [0.092, 0.58], [0.092, 0.62],
], 10);

// Carved stone plaza urn finial (height = 0.66m)
const URN_GEO = latheGeo([
  [0.16, 0.00], [0.17, 0.06], [0.09, 0.13], [0.11, 0.18],
  [0.21, 0.30], [0.23, 0.40], [0.18, 0.49], [0.11, 0.55],
  [0.16, 0.61], [0.14, 0.66], [0.03, 0.64],
], 12);

// Cast-iron harbor stanchion post (height = 0.86m)
const STANCHION_GEO = latheGeo([
  [0.11, 0.00], [0.11, 0.05], [0.08, 0.11], [0.055, 0.18],
  [0.052, 0.66], [0.068, 0.72], [0.045, 0.78], [0.064, 0.83],
  [0.036, 0.87], [0.015, 0.88],
], 10);

// Granite harbor bollard (height = 0.58m)
const BOLLARD_GEO = latheGeo([
  [0.24, 0.00], [0.24, 0.08], [0.19, 0.14], [0.165, 0.42],
  [0.21, 0.48], [0.215, 0.54], [0.16, 0.58], [0.02, 0.59],
], 12);

// Curved terracotta amphora (height = 0.64m)
const AMPHORA_GEO = latheGeo([
  [0.07, 0.00], [0.11, 0.08], [0.185, 0.24], [0.195, 0.36],
  [0.14, 0.47], [0.075, 0.54], [0.082, 0.60], [0.11, 0.63],
  [0.09, 0.64], [0.06, 0.58],
], 12);

// Hammered copper market kettle / urn (height = 0.38m)
const KETTLE_GEO = latheGeo([
  [0.11, 0.00], [0.16, 0.07], [0.175, 0.17], [0.14, 0.26],
  [0.09, 0.31], [0.11, 0.35], [0.08, 0.38], [0.02, 0.36],
], 10);

// Lathe-curved oak wine/cargo barrel (height = 0.76m, radius ~0.34m)
const BARREL_GEO = latheGeo([
  [0.02, 0.00], [0.27, 0.00], [0.29, 0.05], [0.33, 0.20],
  [0.345, 0.38], [0.33, 0.56], [0.29, 0.71], [0.275, 0.76],
  [0.245, 0.76], [0.245, 0.73], [0.02, 0.73],
], 16);

// Terracotta planter pot (height = 0.52m)
const PLANTER_GEO = latheGeo([
  [0.02, 0.00], [0.21, 0.00], [0.25, 0.10], [0.32, 0.38],
  [0.36, 0.45], [0.36, 0.52], [0.30, 0.52], [0.28, 0.44], [0.02, 0.44],
], 14);

// Ornate cast-iron street lamp post shaft (height = 2.94m)
const LAMP_POST_GEO = latheGeo([
  [0.20, 0.00], [0.21, 0.06], [0.17, 0.14], [0.14, 0.48],
  [0.155, 0.54], [0.11, 0.62], [0.085, 0.82], [0.065, 2.72],
  [0.095, 2.80], [0.06, 2.92], [0.02, 2.94],
], 12);

// Sculpted organic foliage cluster lump
function makeCanopyLump(detail = 1) {
  const g = new T.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 1 + 0.13 * Math.sin(4.1 * x + 5.7 * y - 3.1 * z) + 0.08 * Math.cos(5.3 * z + 3.9 * y);
    p.setXYZ(i, x * r, y * r, z * r);
  }
  const flat = g.index ? g.toNonIndexed() : g.clone();
  flat.computeVertexNormals();
  g.dispose();
  return flat;
}
const CANOPY_LUMP_GEO = makeCanopyLump(1);

// ============================================================================
// 1. CLASSICAL TURNED STONE BALUSTRADE WITH URN FINIALS
// ============================================================================
export function turnedBalusterRail(k, x0, z0, x1, z1, baseY, opts = {}) {
  const {
    height = 0.94,
    spacing = 0.42,
    postEvery = 4.5,
    urns = true,
    bodyCol = PAL.stone,
    trimCol = PAL.stoneLight,
    plinthCol = PAL.stoneWarm,
  } = opts;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.4) return;
  const yaw = Math.atan2(dx, dz);
  const mx = (x0 + x1) * 0.5;
  const mz = (z0 + z1) * 0.5;
  const f = frontage(k, mx, mz, yaw + HALF); // local +u runs along span

  // Molded plinth rail & overhanging coping cap rail
  f.box(0, baseY + 0.10, 0, len, 0.20, 0.36, plinthCol, 'stone');
  f.box(0, baseY + 0.22, 0, len + 0.02, 0.05, 0.30, trimCol, 'stone');
  f.box(0, baseY + height - 0.09, 0, len + 0.04, 0.14, 0.42, trimCol, 'stone');
  f.box(0, baseY + height - 0.18, 0, len, 0.06, 0.32, bodyCol, 'stone');

  // Turned lathe balusters scaled cleanly between plinth and coping
  const balH = Math.max(0.35, height - 0.40);
  const scaleY = balH / 0.62;
  const count = Math.max(2, Math.floor((len - 0.32) / spacing));
  const step = (len - 0.32) / count;
  const postStep = Math.max(2, Math.round(postEvery / step));
  for (let i = 0; i <= count; i++) {
    const u = -len * 0.5 + 0.16 + i * step;
    const isPost = i === 0 || i === count || (postEvery > 0 && i % postStep === 0 && i < count - 1);
    if (isPost) {
      f.box(u, baseY + height * 0.5, 0, 0.38, height + 0.04, 0.42, bodyCol, 'stone');
      f.box(u, baseY + height + 0.04, 0, 0.46, 0.10, 0.48, trimCol, 'stone');
      if (urns && (i === 0 || i === count || i % (postStep * 2) === 0)) {
        f.geo(URN_GEO, u, baseY + height + 0.08, 0, trimCol, 'stone', 0.85, 0.85, 0.85);
      }
    } else {
      f.geo(BALUSTER_GEO, u, baseY + 0.23, 0, bodyCol, 'stone', 1, scaleY, 1);
    }
  }
}

// ============================================================================
// 2. HANDCRAFTED WOODEN CANAL SKIFF / LANTERN GONDOLA (MOORED IN CANAL BASINS)
// Floats at y = -0.52m, max height y = 0.52m (< 0.95m -> zero eye-level occlusion!)
// ============================================================================
const SKIFF_SECTIONS = [
  // [dz, halfBeam, sheerY]
  [-2.65, 0.04, 0.72], [-2.35, 0.28, 0.54], [-1.90, 0.56, 0.40],
  [-1.25, 0.78, 0.32], [-0.45, 0.88, 0.28], [0.45, 0.86, 0.29],
  [1.25, 0.74, 0.34], [1.90, 0.50, 0.43], [2.35, 0.24, 0.58], [2.62, 0.05, 0.74],
];

function buildSkiffHullGeo(inward = false) {
  const rows = [
    [0.03, 0.00], [0.34, 0.05], [0.68, 0.20], [0.88, 0.46], [0.98, 0.76], [1.00, 1.00],
  ];
  const pos = [];
  const tri = [];
  const scale = inward ? 0.93 : 1.0;
  for (const side of [-1, 1]) {
    const start = pos.length / 3;
    for (let i = 0; i < SKIFF_SECTIONS.length; i++) {
      const [z, w, ySheer] = SKIFF_SECTIONS[i];
      const keel = -0.34 + 0.18 * Math.pow(Math.abs(z) / 2.65, 2.2);
      for (let j = 0; j < rows.length; j++) {
        const [wf, hf] = rows[j];
        const x = side * w * wf * scale;
        const y = keel + (ySheer - keel) * hf + (inward ? 0.025 : 0);
        pos.push(x, y, z);
        if (i && j) {
          const c = start + i * rows.length + j;
          const b = c - 1;
          const d = c - rows.length;
          const a = d - 1;
          if ((side === 1) !== inward) tri.push(a, d, c, a, c, b);
          else tri.push(a, c, d, a, b, c);
        }
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(tri);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  return flat;
}
const SKIFF_OUTER_GEO = buildSkiffHullGeo(false);
const SKIFF_INNER_GEO = buildSkiffHullGeo(true);

export function canalSkiff(k, x, y, z, yaw = 0, seed = 1, woodKey = 'wood', trimKey = 'metal') {
  const rng = random(seed);
  const f = frontage(k, x, z, yaw);
  const hullCols = [PAL.woodDark, 0x4b5f5c, 0x7c4a3a, 0x5c4738];
  const hullCol = hullCols[seed % hullCols.length];

  // Outer painted timber hull + warm oak interior planking
  f.geo(SKIFF_OUTER_GEO, 0, y, 0, hullCol, woodKey);
  f.geo(SKIFF_INNER_GEO, 0, y, 0, PAL.woodLight, woodKey);

  // Curved rub-rail gunwales & interior frame ribs
  for (const side of [-1, 1]) {
    for (let i = 0; i < SKIFF_SECTIONS.length - 1; i++) {
      const [z0, w0, y0] = SKIFF_SECTIONS[i];
      const [z1, w1, y1] = SKIFF_SECTIONS[i + 1];
      f.rod(side * w0, y + y0, z0, side * w1, y + y1, z1, 0.042, PAL.woodLight, woodKey, 6);
    }
  }
  for (const rz of [-1.4, -0.7, 0.0, 0.7, 1.4]) {
    const w = 0.82 - Math.abs(rz) * 0.14;
    f.box(0, y - 0.16, rz, w * 1.45, 0.05, 0.08, PAL.woodDark, woodKey);
  }
  // Oak deck floorboards, 3 bench thwarts & bow/stern bronze stem caps
  f.box(0, y - 0.12, 0, 0.92, 0.04, 3.1, PAL.wood, woodKey);
  for (const tz of [-1.15, 0.0, 1.12]) {
    const tw = tz === 0 ? 1.62 : 1.32;
    f.box(0, y + 0.14, tz, tw, 0.05, 0.32, PAL.woodLight, woodKey);
  }
  // Resting wooden oars with carved blades
  for (const side of [-1, 1]) {
    f.rod(side * 0.34, y + 0.22, -1.35, side * 0.42, y + 0.24, 1.35, 0.024, PAL.woodLight, woodKey, 6);
    f.box(side * 0.43, y + 0.24, 1.55, 0.14, 0.025, 0.56, PAL.wood, woodKey);
  }
  // Small oak cargo cask & coiled rope inside boat + bow bronze lantern stanchion (peak y <= +0.55m!)
  f.geo(BARREL_GEO, -0.22, y - 0.08, -0.58, PAL.wood, woodKey, 0.62, 0.62, 0.62);
  const coil = new T.TorusGeometry(0.18, 0.036, 7, 16);
  f.geo(coil, 0.26, y + 0.18, 1.08, PAL.paveBorder, woodKey, 1, 1, 1);
  coil.dispose();
  // Ornate brass bow lantern post (warm brass finish, zero extra emissive batch!)
  f.rod(0, y + 0.68, -2.55, 0, y + 1.04, -2.55, 0.026, PAL.iron, trimKey, 6);
  f.cyl(0, y + 0.96, -2.42, 0.09, 0.07, 0.20, PAL.emissive, trimKey, 6);
  f.cyl(0, y + 1.08, -2.42, 0.03, 0.11, 0.08, PAL.copper, trimKey, 6);
  // Mooring painter rope tied to nearest quay wall
  const moorSide = rng() > 0.5 ? 1 : -1;
  f.rod(0, y + 0.70, -2.58, moorSide * 1.4, y + 0.85, -2.95, 0.022, PAL.paveBorder, woodKey, 5);
}

// ============================================================================
// 3. HARBOR QUAY FURNITURE: BOLLARDS, COILS, CHAINS, DRAIN GRATES, TIMBER FENDERS
// All strictly below y = 0.90m (zero eye-level sight occlusion!)
// ============================================================================
export function coiledRopeBollard(k, x, z, y = 0, matKey = 'metal') {
  const col = matKey === 'metal' ? PAL.iron : PAL.stonePlinth;
  const capCol = matKey === 'metal' ? PAL.bronze : PAL.stoneLight;
  k.mesh(BOLLARD_GEO, x, y, z, 1, 1, 1, 0, 0, 0, col, matKey);
  k.cyl(x, y + 0.55, z, 0.17, 0.21, 0.07, capCol, matKey, 10);
  // Three stacked hemp rope turns wrapped around the bollard neck
  const rope = new T.TorusGeometry(0.215, 0.028, 7, 16);
  for (let i = 0; i < 3; i++) {
    k.mesh(rope, x, y + 0.17 + i * 0.052, z, 1, 1, 1, HALF, 0, 0, PAL.paveBorder, 'stone');
  }
  rope.dispose();
}

export function quayChainSpan(k, x0, z0, x1, z1, y = 0, posts = 4, matKey = 'metal') {
  const col = matKey === 'metal' ? PAL.iron : PAL.stoneDark;
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const px = x0 + (x1 - x0) * t;
    const pz = z0 + (z1 - z0) * t;
    k.mesh(STANCHION_GEO, px, y, pz, 1, 1, 1, 0, 0, 0, col, matKey);
    if (i < posts) {
      const nx = x0 + (x1 - x0) * ((i + 1) / posts);
      const nz = z0 + (z1 - z0) * ((i + 1) / posts);
      const segs = 6;
      for (let s = 0; s < segs; s++) {
        const a = s / segs, b = (s + 1) / segs;
        const sagA = Math.sin(a * PI) * 0.19;
        const sagB = Math.sin(b * PI) * 0.19;
        k.rod(
          px + (nx - px) * a, y + 0.74 - sagA, pz + (nz - pz) * a,
          px + (nx - px) * b, y + 0.74 - sagB, pz + (nz - pz) * b,
          0.024, PAL.ironMid, matKey, 5,
        );
      }
    }
  }
}

export function drainGrate(k, x, z, yaw = 0, key = 'metal') {
  const f = frontage(k, x, z, yaw);
  f.box(0, 0.010, 0, 0.62, 0.020, 0.88, 0x2c3032, 'stone');
  for (const s of [-0.28, 0.28]) f.box(s, 0.018, 0, 0.06, 0.026, 0.86, PAL.iron, key);
  for (const s of [-0.40, 0.40]) f.box(0, 0.018, s, 0.58, 0.026, 0.06, PAL.iron, key);
  for (let i = -5; i <= 5; i++) {
    f.box(0, 0.020, i * 0.068, 0.52, 0.022, 0.026, i % 2 ? PAL.ironMid : PAL.iron, key);
  }
  f.box(0, 0.022, 0, 0.036, 0.024, 0.78, PAL.iron, key);
}

export function timberDockFender(k, x, z, yaw = 0, len = 6.0, woodKey = 'wood', bandKey = 'metal') {
  const f = frontage(k, x, z, yaw);
  const count = Math.max(2, Math.round(len / 1.45));
  const step = len / count;
  for (let i = 0; i <= count; i++) {
    const u = -len * 0.5 + i * step;
    // Heavy vertical dock rubbing timber piling from canal bed up to coping underside
    f.cyl(u, -0.52, 0, 0.13, 0.14, 1.56, PAL.woodDark, woodKey, 8);
    f.cyl(u, 0.24, 0, 0.145, 0.145, 0.09, PAL.iron, bandKey, 8);
    f.cyl(u, -0.35, 0, 0.145, 0.145, 0.09, PAL.iron, bandKey, 8);
  }
  // Horizontal oak rubbing wales
  for (const wy of [-0.08, -0.46]) {
    f.box(0, wy, 0.05, len + 0.16, 0.14, 0.12, PAL.wood, woodKey);
  }
}

// ============================================================================
// 4. OVERHEAD FESTIVAL DETAILS: CATENARY BULB STRINGS & HERALDIC BANNERS (y > 4m)
// ============================================================================
export function catenaryLightString(k, x0, y0, z0, x1, y1, z1, sag = 0.65, bulbs = 7, bulbKey = 'emissive') {
  const segs = bulbs + 1;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const px0 = x0 + (x1 - x0) * t0, pz0 = z0 + (z1 - z0) * t0;
    const py0 = y0 + (y1 - y0) * t0 - Math.sin(t0 * PI) * sag;
    const px1 = x0 + (x1 - x0) * t1, pz1 = z0 + (z1 - z0) * t1;
    const py1 = y0 + (y1 - y0) * t1 - Math.sin(t1 * PI) * sag;
    k.rod(px0, py0, pz0, px1, py1, pz1, 0.016, PAL.iron, 'metal', 4);
    if (i > 0) {
      // Brass socket & warm glowing festival glass bulb hanging cleanly below the cable
      k.cyl(px0, py0 - 0.06, pz0, 0.032, 0.044, 0.09, PAL.bronze, 'metal', 6);
      k.sphere(px0, py0 - 0.17, pz0, 0.085, 0.105, 0.085, PAL.emissive, bulbKey, 1);
    }
  }
}

export function heraldicBanner(k, x, y, z, yaw, w = 1.15, h = 2.65, colMain = PAL.fabricTerra, colTrim = PAL.fabricOchre, clothKey = 'fabric') {
  const f = frontage(k, x, z, yaw);
  // Brass suspension crossbar + turned finials
  f.rod(-w * 0.58, y, 0, w * 0.58, y, 0, 0.036, PAL.brass, 'metal', 6);
  for (const s of [-1, 1]) {
    f.ball(s * w * 0.60, y, 0, 0.065, 0.065, 0.065, PAL.brass, 'metal', 1);
  }
  // Curved wind-bellied double-sided swallowtail pennant cloth
  const rows = 6;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const py = y - t * h;
    const sway = Math.sin(t * PI) * 0.14 + t * 0.06;
    const hw = w * 0.5 * (1 - t * 0.10);
    pos.push([-hw, py, sway], [0, py + (i === rows ? h * 0.18 : 0), sway], [hw, py, sway]);
  }
  for (let i = 0; i < rows; i++) {
    const r = i * 3, n = (i + 1) * 3;
    idx.push(
      r, n, n + 1, r, n + 1, r + 1,
      r + 1, n + 1, n + 2, r + 1, n + 2, r + 2,
      r, n + 1, n, r, r + 1, n + 1,
      r + 1, n + 2, n + 1, r + 1, r + 2, n + 2,
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos.flat(), 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  f.geo(flat, 0, 0, 0, colMain, clothKey);
  flat.dispose();
  // Contrasting woven chevron / band across banner chest
  f.box(0, y - h * 0.34, 0.13, w * 0.88, 0.24, 0.04, colTrim, clothKey);
}

// ============================================================================
// 5. RICHLY STOCKED MEDITERRANEAN BAZAAR MARKET STALL
// Counter sits at y = 0..0.78m (matches exact stall collision!), canopy sits at y >= 2.68m
// (completely airy & clean across 0.9..2.4m eye height!)
// ============================================================================
export function marketStallRich(k, x, z, yaw = 0, seed = 1, canopyA = PAL.fabricTerra, canopyB = PAL.fabricLinen, withCanopy = true) {
  const rng = random(seed);
  const f = frontage(k, x, z, yaw);
  const w = 2.36, d = 1.72, h = 0.78;

  // Heavy slatted timber counter frame with paneled apron & overhanging countertop
  f.box(0, h * 0.44, 0, w - 0.14, h * 0.88, d - 0.16, PAL.woodDark, 'wood');
  for (let i = -2; i <= 2; i++) {
    f.box(i * 0.42, h * 0.44, d * 0.5 - 0.06, 0.36, h * 0.72, 0.05, i % 2 ? PAL.wood : PAL.woodLight, 'wood');
    f.box(i * 0.42, h * 0.44, -d * 0.5 + 0.06, 0.36, h * 0.72, 0.05, i % 2 ? PAL.wood : PAL.woodLight, 'wood');
  }
  for (let p = -2; p <= 2; p++) {
    f.box(0, h - 0.035, p * 0.33, w, 0.065, 0.30, p % 2 ? PAL.woodLight : PAL.wood, 'wood');
  }
  // Draped woven market runner cloth hanging down the front edge of the counter (y = 0.24..0.78m)
  f.box(0.18, h + 0.008, 0.10, 0.86, 0.025, d * 0.82, canopyA, 'fabric');
  f.box(0.18, h - 0.24, d * 0.5 + 0.01, 0.86, 0.46, 0.03, canopyA, 'fabric');
  f.box(0.18, h - 0.42, d * 0.5 + 0.02, 0.86, 0.07, 0.03, PAL.fabricOchre, 'fabric');

  // Overflowing wooden spice bowls, terracotta amphorae, hammered copper kettles
  const spiceCols = [PAL.fabricOchre, PAL.fabricTerra, 0xc99c42, 0x8d4838, 0x5c7a52];
  for (let i = -2; i <= 2; i++) {
    const bx = i * 0.40 + (rng() - 0.5) * 0.06;
    const bz = (i % 2 ? 0.26 : -0.24) + (rng() - 0.5) * 0.08;
    f.cyl(bx, h + 0.05, bz, 0.19, 0.13, 0.10, PAL.woodDark, 'wood', 10);
    f.ball(bx, h + 0.10, bz, 0.16, 0.075, 0.16, spiceCols[(seed + i + 5) % spiceCols.length], 'stone', 1);
  }
  f.geo(KETTLE_GEO, -0.84, h, 0.38, PAL.bronzeBright, 'metal', 0.82, 0.82, 0.82);
  f.geo(AMPHORA_GEO, 0.88, 0, -0.35, PAL.terraLight, 'stone', 0.92, 0.92, 0.92);
  f.geo(AMPHORA_GEO, -0.92, 0, 0.55, PAL.terra, 'stone', 0.78, 0.78, 0.78);

  if (!withCanopy) return;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      f.cyl(sx * (w * 0.46), 1.76, sz * (d * 0.44), 0.036, 0.044, 2.02, PAL.woodDark, 'wood', 6);
    }
  }
  const stripes = 6;
  const sw = (w + 0.56) / stripes;
  for (let i = 0; i < stripes; i++) {
    const u = (i + 0.5 - stripes * 0.5) * sw;
    const col = i % 2 ? canopyB : canopyA;
    f.tilt(u, 2.94, 0.54, sw - 0.01, 0.045, d * 0.66, col, 'fabric', 0.36);
    f.tilt(u, 2.94, -0.54, sw - 0.01, 0.045, d * 0.66, col, 'fabric', -0.36);
    for (const sz of [-1, 1]) {
      f.box(u, 2.66, sz * (d * 0.5 + 0.22), sw - 0.02, 0.20, 0.03, col, 'fabric');
    }
  }
  f.rod(-w * 0.54, 3.16, 0, w * 0.54, 3.16, 0, 0.032, PAL.wood, 'wood', 6);
}

// ============================================================================
// 6. SCULPTED 3-TIER OCTAGONAL LIMESTONE & BRONZE CISTERN FOUNTAIN
// ============================================================================
export function sculptedFountain3Tier(k, x, z) {
  const rot = PI / 8;
  const baseBands = [
    [[0.04, 0.01], [2.42, 0.01], [2.48, 0.06], [2.48, 0.16], [2.36, 0.20], [0.04, 0.20]],
    [[1.88, 0.19], [2.22, 0.19], [2.26, 0.24], [2.26, 0.32], [2.18, 0.35], [1.90, 0.35]],
    [[1.84, 0.32], [2.14, 0.32], [2.14, 0.74], [2.26, 0.78], [2.26, 0.85], [2.16, 0.88], [1.82, 0.88], [1.78, 0.80], [1.78, 0.32]],
  ];
  const bandCols = [PAL.stonePlinth, PAL.stoneWarm, PAL.stone];
  baseBands.forEach((prof, idx) => {
    const g = latheGeo(prof, 8);
    k.mesh(g, x, 0, z, 1, 1, 1, 0, rot, 0, bandCols[idx], 'stone');
    g.dispose();
  });
  for (let i = 0; i < 8; i++) {
    const a = rot + (i + 0.5) * (TAU / 8);
    const fx = x + Math.sin(a) * 2.02;
    const fz = z + Math.cos(a) * 2.02;
    k.box(fx, 0.56, fz, 0.66, 0.28, 0.06, PAL.stoneDark, 'stone', a);
    k.box(x + Math.sin(a) * 2.05, 0.56, z + Math.cos(a) * 2.05, 0.50, 0.18, 0.04, PAL.copper, 'stone', a);
    k.sphere(x + Math.sin(a) * 2.08, 0.56, z + Math.cos(a) * 2.08, 0.06, 0.06, 0.04, PAL.brass, 'metal', 1);
  }
  k.cyl(x, 0.64, z, 1.80, 1.80, 0.06, PAL.glass, 'glass', 16);

  const pedGeo = latheGeo([
    [0.04, 0.62], [0.68, 0.62], [0.72, 0.70], [0.58, 0.82],
    [0.44, 0.96], [0.36, 1.24], [0.42, 1.46], [0.56, 1.56],
    [0.92, 1.66], [1.14, 1.78], [1.16, 1.86], [1.06, 1.90],
    [0.94, 1.86], [0.74, 1.76], [0.04, 1.74],
  ], 24);
  k.mesh(pedGeo, x, 0, z, 1, 1, 1, 0, 0, 0, PAL.stoneLight, 'stone');
  pedGeo.dispose();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    k.cyl(x + Math.sin(a) * 0.40, 1.20, z + Math.cos(a) * 0.40, 0.042, 0.052, 0.56, PAL.stoneWarm, 'stone', 6);
  }
  k.cyl(x, 1.80, z, 0.94, 0.90, 0.04, PAL.glass, 'glass', 20);

  const cupGeo = latheGeo([
    [0.04, 1.74], [0.34, 1.74], [0.24, 1.96], [0.18, 2.26],
    [0.48, 2.48], [0.54, 2.58], [0.48, 2.62], [0.36, 2.52], [0.04, 2.48],
  ], 18);
  k.mesh(cupGeo, x, 0, z, 1, 1, 1, 0, 0, 0, PAL.bronze, 'metal');
  cupGeo.dispose();
  const finRing = new T.TorusGeometry(0.52, 0.048, 8, 24);
  k.mesh(finRing, x, 3.16, z, 1, 1, 1, 0.32, 0.55, 0, PAL.brass, 'metal');
  k.mesh(finRing, x, 3.16, z, 1, 1, 1, -0.32, -0.88, 0.55, PAL.brass, 'metal');
  finRing.dispose();
  k.sphere(x, 3.16, z, 0.17, 0.17, 0.17, PAL.emissive, 'emissive', 1);

  for (let i = 0; i < 4; i++) {
    const a = i * HALF + PI * 0.25;
    const sa = Math.sin(a), ca = Math.cos(a);
    const arcPts = [
      new T.Vector3(x + sa * 0.48, 2.54, z + ca * 0.48),
      new T.Vector3(x + sa * 0.72, 2.38, z + ca * 0.72),
      new T.Vector3(x + sa * 0.86, 1.82, z + ca * 0.86),
    ];
    const t1 = new T.TubeGeometry(new T.CatmullRomCurve3(arcPts), 10, 0.024, 6);
    k.mesh(t1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0x8cc2bf, 'glass');
    t1.dispose();
    const arcPts2 = [
      new T.Vector3(x + sa * 1.08, 1.82, z + ca * 1.08),
      new T.Vector3(x + sa * 1.32, 1.54, z + ca * 1.32),
      new T.Vector3(x + sa * 1.44, 0.68, z + ca * 1.44),
    ];
    const t2 = new T.TubeGeometry(new T.CatmullRomCurve3(arcPts2), 10, 0.026, 6);
    k.mesh(t2, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0x8cc2bf, 'glass');
    t2.dispose();
  }
}

// ============================================================================
// 7. ORGANIC SCULPTED OLIVE & MEDITERRANEAN CYPRESS TREES (CANOPY y >= 2.25m)
// ============================================================================
export function richCypressTree(k, x, z, h = 8.4, seed = 1, trunkKey = 'stone') {
  const rng = random(seed);
  k.cyl(x, 1.30, z, 0.14, 0.24, 2.6, PAL.woodDark, trunkKey, 8);
  for (let r = 0; r < 4; r++) {
    const a = r * HALF + rng() * 0.5;
    k.rod(x + Math.sin(a) * 0.36, 0.04, z + Math.cos(a) * 0.36, x + Math.sin(a) * 0.12, 0.48, z + Math.cos(a) * 0.12, 0.07, PAL.woodDark, trunkKey, 5);
  }
  const palettes = [PAL.foliageA, PAL.foliageB, PAL.foliageC, 0x354d38, 0x486246];
  const clusters = 24;
  for (let i = 0; i < clusters; i++) {
    const t = i / (clusters - 1);
    const y = 2.55 + t * (h - 2.85);
    const env = Math.sin(Math.pow(t, 0.72) * PI * 0.92) * 0.85 + 0.15;
    const rad = (0.98 * env) * (0.88 + rng() * 0.24);
    const a = i * 2.39996 + rng() * 0.4;
    const off = (1 - t) * 0.28 * rng();
    const cx = x + Math.sin(a) * off;
    const cz = z + Math.cos(a) * off;
    const col = palettes[Math.min(palettes.length - 1, Math.floor(t * 2.5 + rng() * 2.5))];
    k.mesh(CANOPY_LUMP_GEO, cx, y, cz, rad, rad * (1.12 + rng() * 0.35), rad, 0, a, 0, col, 'leaf');
  }
  k.mesh(CANOPY_LUMP_GEO, x, h - 0.12, z, 0.26, 0.62, 0.26, 0, rng() * TAU, 0, PAL.foliageC, 'leaf');
}

export function richOliveTree(k, x, z, scale = 1, seed = 1, trunkKey = 'stone') {
  const rng = random(seed);
  const s = scale;
  const trunkCurve = new T.CatmullRomCurve3([
    new T.Vector3(x, -0.05, z),
    new T.Vector3(x + (rng() - 0.5) * 0.16 * s, 0.75 * s, z + (rng() - 0.5) * 0.16 * s),
    new T.Vector3(x + (rng() - 0.5) * 0.20 * s, 1.65 * s, z + (rng() - 0.5) * 0.20 * s),
    new T.Vector3(x, 2.25 * s, z),
  ]);
  const tg = new T.TubeGeometry(trunkCurve, 10, 0.18 * s, 8);
  k.mesh(tg, 0, 0, 0, 1, 1, 1, 0, 0, 0, PAL.woodDark, trunkKey);
  tg.dispose();

  const oliveShades = [0x4b6344, 0x5c734e, 0x6c825a, 0x7b8f68, 0x899a74];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + (rng() - 0.5) * 0.38;
    const reach = (1.05 + rng() * 0.35) * s;
    const by = (2.65 + rng() * 0.55) * s;
    const tipX = x + Math.sin(a) * reach;
    const tipZ = z + Math.cos(a) * reach;
    k.rod(x, 1.95 * s, z, tipX, by, tipZ, 0.072 * s, PAL.wood, trunkKey, 6);
    for (let j = 0; j < 4; j++) {
      const ca = a + (j - 1.5) * 0.55;
      const cr = reach * (0.62 + j * 0.14);
      const px = x + Math.sin(ca) * cr;
      const pz = z + Math.cos(ca) * cr;
      const py = Math.max(2.55, by + (j % 2 ? 0.26 : -0.10) * s);
      const rx = (0.54 + rng() * 0.24) * s;
      k.mesh(CANOPY_LUMP_GEO, px, py, pz, rx, rx * 0.66, rx * (0.85 + rng() * 0.22), 0, ca, 0, oliveShades[(i + j) % oliveShades.length], 'leaf');
    }
  }
  k.mesh(CANOPY_LUMP_GEO, x, 3.40 * s, z, 1.02 * s, 0.64 * s, 1.00 * s, 0, rng() * TAU, 0, oliveShades[3], 'leaf');
}

// ============================================================================
// 8. ORNATE CAST-IRON STREET LAMPS, WALL BRACKETS, BARREL CLUSTERS & BALCONIES
// ============================================================================
export function ornateStreetLamp(k, x, z, y = 0, scale = 1, lanternKey = 'metal') {
  k.mesh(LAMP_POST_GEO, x, y, z, scale, scale, scale, 0, 0, 0, PAL.iron, 'metal');
  for (const s of [-1, 1]) {
    k.rod(x, y + 2.55 * scale, z, x + s * 0.24 * scale, y + 2.86 * scale, z, 0.018 * scale, PAL.ironMid, 'metal', 5);
  }
  k.cyl(x, y + 2.94 * scale, z, 0.16 * scale, 0.10 * scale, 0.10 * scale, PAL.iron, 'metal', 6);
  k.cyl(x, y + 3.16 * scale, z, 0.14 * scale, 0.11 * scale, 0.32 * scale, PAL.emissive, lanternKey, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    k.rod(
      x + Math.sin(a) * 0.13 * scale, y + 2.98 * scale, z + Math.cos(a) * 0.13 * scale,
      x + Math.sin(a) * 0.17 * scale, y + 3.34 * scale, z + Math.cos(a) * 0.17 * scale,
      0.013 * scale, PAL.iron, 'metal', 4,
    );
  }
  k.cyl(x, y + 3.40 * scale, z, 0.04 * scale, 0.24 * scale, 0.16 * scale, PAL.copper, 'metal', 6);
  k.sphere(x, y + 3.52 * scale, z, 0.045 * scale, 0.06 * scale, 0.045 * scale, PAL.brass, 'metal', 0);
}

export function wallBracketLamp(k, x, y, z, yaw = 0, lanternKey = 'metal') {
  const f = frontage(k, x, z, yaw);
  f.box(0, y, 0.05, 0.16, 0.42, 0.08, PAL.iron, 'metal');
  f.rod(0, y + 0.14, 0.06, 0, y + 0.22, 0.56, 0.024, PAL.iron, 'metal', 5);
  f.rod(0, y - 0.14, 0.06, 0, y + 0.18, 0.42, 0.020, PAL.ironMid, 'metal', 5);
  f.cyl(0, y - 0.02, 0.54, 0.14, 0.10, 0.32, PAL.emissive, lanternKey, 6);
  f.cyl(0, y + 0.18, 0.54, 0.04, 0.19, 0.12, PAL.copper, 'metal', 6);
  f.cyl(0, y - 0.20, 0.54, 0.11, 0.04, 0.09, PAL.iron, 'metal', 6);
}

export function barrelCluster(k, x, z, y = 0, yaw = 0, count = 2, key = 'wood') {
  const f = frontage(k, x, z, yaw);
  const spots = count >= 3
    ? [[-0.42, 0.12, 1.0], [0.36, -0.14, 0.94], [-0.04, -0.58, 0.88]]
    : [[-0.38, 0.06, 1.0], [0.38, -0.08, 0.92]];
  for (const [u, v, sc] of spots) {
    f.geo(BARREL_GEO, u, y, v, key === 'wood' ? PAL.wood : PAL.ironMid, key, sc, sc, sc);
    for (const hy of [0.14, 0.32, 0.50, 0.66]) {
      const hr = (hy > 0.2 && hy < 0.6 ? 0.345 : 0.305) * sc;
      const hoop = new T.TorusGeometry(hr, 0.015 * sc, 6, 16);
      k.mesh(hoop, f.px(u, v), y + hy * sc, f.pz(u, v), 1, 1, 1, HALF, 0, 0, PAL.iron, 'metal');
      hoop.dispose();
    }
  }
}

export function slattedCrate(k, x, y, z, yaw, w, h, d, seed = 1) {
  const rng = random(seed);
  const f = frontage(k, x, z, yaw);
  const oakTones = [PAL.wood, PAL.woodLight, 0x8b6948, 0x6e523a];
  f.box(0, y + h * 0.5, 0, w - 0.05, h - 0.04, d - 0.05, PAL.woodDark, 'wood');
  const slats = 4;
  for (let i = 0; i < slats; i++) {
    const sy = y + ((i + 0.5) / slats) * h;
    const sh = h / slats - 0.015;
    for (const s of [-1, 1]) {
      f.box(0, sy, s * d * 0.5, w, sh, 0.036, oakTones[(rng() * oakTones.length) | 0], 'wood');
      f.box(s * w * 0.5, sy, 0, 0.036, sh, d - 0.01, oakTones[(rng() * oakTones.length) | 0], 'wood');
    }
    f.box(((i + 0.5) / slats - 0.5) * w, y + h, 0, w / slats - 0.015, 0.04, d - 0.02, oakTones[i % oakTones.length], 'wood');
  }
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) {
      f.box(e * (w * 0.5 - 0.07), y + h * 0.5, s * (d * 0.5 + 0.02), 0.11, h + 0.02, 0.04, PAL.woodLight, 'wood');
      f.box(s * (w * 0.5 + 0.02), y + h * 0.5, e * (d * 0.5 - 0.07), 0.04, h + 0.02, 0.11, PAL.woodLight, 'wood');
    }
    f.rod(-w * 0.36, y + h * 0.14, s * (d * 0.5 + 0.025), w * 0.36, y + h * 0.86, s * (d * 0.5 + 0.025), 0.032, PAL.wood, 'wood', 4);
  }
}

export function terracottaPlanterRich(k, x, z, y = 0, scale = 1, seed = 1, leafKey = 'stone') {
  const rng = random(seed);
  const s = scale;
  k.mesh(PLANTER_GEO, x, y, z, s, s, s, 0, 0, 0, PAL.terraLight, 'stone');
  k.cyl(x, y + 0.44 * s, z, 0.28 * s, 0.26 * s, 0.04 * s, PAL.woodDark, 'stone', 12);
  const greens = [PAL.foliageA, PAL.foliageB, PAL.foliageC];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rng() * 0.4;
    const r = (0.14 + rng() * 0.12) * s;
    const h = (0.58 + rng() * 0.18) * s;
    k.mesh(CANOPY_LUMP_GEO, x + Math.sin(a) * r, y + h, z + Math.cos(a) * r, 0.16 * s, 0.14 * s, 0.16 * s, 0, a, 0, greens[i % 3], leafKey);
  }
  k.mesh(CANOPY_LUMP_GEO, x, y + 0.72 * s, z, 0.22 * s, 0.18 * s, 0.22 * s, 0, rng() * TAU, 0, greens[2], leafKey);
}

export function wroughtIronBalconyRich(k, f, u, y, out, bw, matKey = 'stone') {
  const railKey = matKey === 'metal' ? 'metal' : 'stone';
  const railCol = matKey === 'metal' ? PAL.iron : PAL.stoneDark;
  f.box(u, y, out + 0.46, bw + 0.16, 0.16, 0.94, PAL.stoneLight, 'stone');
  f.box(u, y + 0.10, out + 0.48, bw + 0.24, 0.06, 0.98, PAL.stone, 'stone');
  for (const s of [-0.38, 0, 0.38]) {
    f.box(u + s * bw, y - 0.18, out + 0.30, 0.18, 0.26, 0.56, PAL.stoneWarm, 'stone');
    f.box(u + s * bw, y - 0.36, out + 0.16, 0.16, 0.16, 0.30, PAL.stonePlinth, 'stone');
  }
  f.box(u, y + 0.96, out + 0.88, bw + 0.04, 0.06, 0.06, railCol, railKey);
  f.box(u, y + 0.22, out + 0.88, bw, 0.05, 0.05, railCol, railKey);
  const bars = Math.max(8, Math.round(bw * 3.4));
  for (let i = 0; i <= bars; i++) {
    const bu = u + (i / bars - 0.5) * bw;
    f.rod(bu, y + 0.18, out + 0.88, bu, y + 0.96, out + 0.88, i === 0 || i === bars ? 0.026 : 0.014, railCol, railKey, 5);
    if (i > 0 && i < bars && i % 3 === 1) {
      f.rod(bu - 0.08, y + 0.58, out + 0.88, bu, y + 0.72, out + 0.88, 0.013, PAL.bronze, railKey, 4);
      f.rod(bu + 0.08, y + 0.58, out + 0.88, bu, y + 0.72, out + 0.88, 0.013, PAL.bronze, railKey, 4);
      f.rod(bu - 0.08, y + 0.58, out + 0.88, bu, y + 0.44, out + 0.88, 0.013, PAL.bronze, railKey, 4);
      f.rod(bu + 0.08, y + 0.58, out + 0.88, bu, y + 0.44, out + 0.88, 0.013, PAL.bronze, railKey, 4);
    }
  }
  for (const s of [-1, 1]) {
    f.box(u + s * bw * 0.5, y + 0.96, out + 0.46, 0.05, 0.06, 0.88, railCol, railKey);
    for (let j = 1; j <= 3; j++) {
      f.rod(u + s * bw * 0.5, y + 0.18, out + j * 0.22, u + s * bw * 0.5, y + 0.96, out + j * 0.22, 0.014, railCol, railKey, 4);
    }
  }
  // Matte terracotta clay window flower box perched on balcony rail (strictly y > 3.2m, stays in 'stone' batch!)
  f.box(u, y + 0.28, out + 0.68, Math.min(1.5, bw * 0.46), 0.24, 0.26, PAL.terraLight, 'stone');
  f.box(u, y + 0.41, out + 0.68, Math.min(1.58, bw * 0.48), 0.05, 0.28, PAL.terra, 'stone');
  for (let i = -2; i <= 2; i++) {
    f.ball(u + i * 0.24, y + 0.52, out + 0.68, 0.14, 0.12, 0.14, i % 2 ? PAL.foliageB : PAL.foliageA, 'stone', 1);
    if (i % 2 === 0) f.ball(u + i * 0.24, y + 0.62, out + 0.72, 0.06, 0.05, 0.06, PAL.fabricTerra, 'stone', 0);
  }
}

// Outdoor wooden café bistro table + 2 chairs (compact height <= 0.86m -> zero eye-level occlusion!)
export function cafeBistroSet(k, x, z, yaw = 0, seed = 1, woodKey = 'wood', metalKey = 'metal') {
  const f = frontage(k, x, z, yaw);
  f.cyl(0, 0.04, 0, 0.24, 0.28, 0.08, PAL.iron, metalKey, 10);
  f.cyl(0, 0.38, 0, 0.04, 0.07, 0.66, PAL.ironMid, metalKey, 8);
  f.cyl(0, 0.74, 0, 0.54, 0.52, 0.055, PAL.woodLight, woodKey, 16);
  for (const s of [-1, 1]) {
    const cx = s * 0.76;
    f.box(cx, 0.44, 0, 0.38, 0.04, 0.38, PAL.copperDark, woodKey);
    f.box(cx + s * 0.17, 0.68, 0, 0.04, 0.44, 0.36, PAL.copperDark, woodKey);
    for (const lx of [-0.15, 0.15]) {
      for (const lz of [-0.15, 0.15]) {
        f.rod(cx + lx, 0, lz, cx + lx, 0.44, lz, 0.015, PAL.iron, metalKey, 4);
      }
    }
  }
  f.cyl(0.14, 0.78, 0.10, 0.065, 0.05, 0.02, PAL.stoneLight, 'stone', 10);
  f.cyl(0.14, 0.82, 0.10, 0.04, 0.032, 0.06, PAL.stoneLight, 'stone', 10);
}
