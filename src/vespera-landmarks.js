import * as T from 'three';
import { frontage } from './facades.js';
import {
  coiledRopeBollard,
  drainGrate,
  heraldicBanner,
  quayChainSpan,
  timberDockFender,
  turnedBalusterRail,
  wallBracketLamp,
  wroughtIronBalconyRich,
} from './vespera-props.js';

const PI = Math.PI;
const TAU = PI * 2;
const HALF = PI * 0.5;

// Cohesive sunlit coastal limestone, verdigris copper, burnished bronze & terracotta palette.
// Disciplined saturation & 3-tier value separation (mid-dark ground < warm accents < sunlit walls).
export const PAL = {
  // Ground paving (calm mid-value granite & weathered slate)
  paveBase: 0x767169,
  paveA: 0x898276,
  paveB: 0x807a70,
  paveC: 0x928b7e,
  paveWarm: 0x9c907d,
  paveBorder: 0xa79c89,
  // Sunlit limestone & dressed travertine walls (high-value calm architectural backdrop)
  stone: 0xc5b89e,
  stoneLight: 0xd5c9af,
  stoneWarm: 0xcbb99a,
  stonePlinth: 0x948a7b,
  stoneDark: 0x787064,
  // Plaster facades (Mediterranean warm ochre, cream, coastal sage)
  plasterCream: 0xd6c7ac,
  plasterOchre: 0xcfa478,
  plasterCoral: 0xc58d6f,
  plasterSage: 0xb5bdb0,
  plasterSlate: 0xa8b3b6,
  // Roofs (verdigris-patina copper & aged terracotta)
  copper: 0x4b7e75,
  copperLight: 0x5d9288,
  copperDark: 0x3b645e,
  terra: 0xa65e46,
  terraLight: 0xb66c52,
  terraDark: 0x8e4f3c,
  // Metals (blackened iron, burnished bronze, weathered maritime vermilion steel)
  iron: 0x3a3f42,
  ironMid: 0x4f5558,
  bronze: 0x8a6d43,
  bronzeBright: 0xb69154,
  brass: 0xc79e52,
  vermilion: 0xa44736,
  vermilionDark: 0x84382b,
  // Wood (seasoned oak, dark dock timber, ship planking)
  wood: 0x7b5d42,
  woodLight: 0x967554,
  woodDark: 0x5c4532,
  // Architectural glass, fabric awnings & warm amber emissive
  glass: 0x4b6a73,
  glassAmber: 0x8c704c,
  fabricTerra: 0x9c5542,
  fabricOchre: 0xb88f4e,
  fabricTeal: 0x427073,
  fabricLinen: 0xd3c6aa,
  emissive: 0xe6b262,
  emissiveSoft: 0xd8a254,
  foliageA: 0x3e5942,
  foliageB: 0x4d6b4e,
  foliageC: 0x5e7c59,
};

const QUOIN_SHADES = [0xc9bc9f, 0xd4c8ae, 0xbdb096, 0xcfc2a7];

export function solidBlock(k, x, z, w, d, top, bottom = 0, surface) {
  k.block(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, top, bottom, surface);
}

// Extruded 2D polygon centered in depth on a frontage local frame.
export function extrudeFrontage(f, pts, depth, zOffset, color, key = 'stone') {
  const shape = new T.Shape();
  for (let i = 0; i < pts.length; i++) {
    const [u, y] = pts[i];
    if (i === 0) shape.moveTo(u, y);
    else shape.lineTo(u, y);
  }
  shape.closePath();
  const geom = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  f.geo(geom, 0, 0, zOffset - depth * 0.5, color, key);
  geom.dispose();
}

// Sculptural stone arch spandrel + dense individual beveled wedge voussoirs + oversized scroll keystone.
export function archSpan(k, x, z, yaw, span, spring, topY, depth, wallCol, trimCol, segs = 16, key = 'stone') {
  const f = frontage(k, x, z, yaw);
  const r = span * 0.5;
  const rise = Math.min(r, Math.max(0.55, topY - spring - 0.32));
  // Spandrel masonry above the arch intrados
  const spandrel = [[-r, topY], [r, topY]];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * PI;
    spandrel.push([Math.cos(a) * r, spring + Math.sin(a) * rise]);
  }
  extrudeFrontage(f, spandrel, depth, 0, wallCol, key);

  // Molded recessed archivolt inner bead & dense individual wedge voussoirs
  const band = Math.min(0.52, Math.max(0.26, r * 0.17));
  const n = Math.max(9, Math.min(19, Math.round(span * 2.4) | 1));
  const mid = Math.floor(n / 2);
  const pt = (a, radX, radY) => [Math.cos(a) * radX, spring + Math.sin(a) * radY];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * PI + 0.011;
    const a1 = ((i + 1) / n) * PI - 0.011;
    const isKey = i === mid;
    const bOut = isKey ? band * 1.48 : band * (i % 2 ? 1.06 : 0.96);
    const dOut = isKey ? depth + 0.30 : depth + (i % 2 ? 0.16 : 0.11);
    const poly = [
      pt(a0, r - 0.025, rise - 0.025),
      pt(a1, r - 0.025, rise - 0.025),
      pt(a1, r + bOut, rise + bOut),
      pt(a0, r + bOut, rise + bOut),
    ];
    const col = isKey ? PAL.stoneLight : QUOIN_SHADES[i % QUOIN_SHADES.length];
    extrudeFrontage(f, poly, dOut, 0, col, 'stone');
    if (isKey) {
      // Sculpted keystone scroll cap crown
      const capY = spring + rise + bOut + 0.08;
      f.box(0, capY, 0, Math.min(0.95, span * 0.22), 0.14, dOut + 0.10, PAL.stoneLight, 'stone');
    }
  }
  // Carved outer hood molding segments around the archivolt extrados
  const hSegs = Math.min(12, n);
  for (let i = 0; i < hSegs; i++) {
    const a0 = (i / hSegs) * PI;
    const a1 = ((i + 1) / hSegs) * PI;
    const p0 = pt(a0, r + band + 0.08, rise + band + 0.08);
    const p1 = pt(a1, r + band + 0.08, rise + band + 0.08);
    for (const s of [-1, 1]) {
      f.rod(p0[0], p0[1], s * (depth * 0.5 + 0.09), p1[0], p1[1], s * (depth * 0.5 + 0.09), 0.055, trimCol, 'stone', 5);
    }
  }
}

// Alternating rusticated corner stone quoins (flush <= 0.05m within eye height for zero sight mismatch).
export function rusticatedQuoins(k, x, z, w, d, y0, y1, size = 0.44, step = 0.42) {
  const n = Math.max(2, Math.floor((y1 - y0) / step));
  const dy = (y1 - y0) / n;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const y = y0 + (i + 0.5) * dy;
        const longX = i % 2 === 0;
        const qw = longX ? size * 1.48 : size * 0.96;
        const qd = longX ? size * 0.96 : size * 1.48;
        const qx = x + sx * (w * 0.5 - qw * 0.47);
        const qz = z + sz * (d * 0.5 - qd * 0.47);
        k.box(qx, y, qz, qw, dy - 0.025, qd, QUOIN_SHADES[(i + (sx > 0 ? 1 : 0)) % 4], 'stone');
      }
    }
  }
}

// Multi-stepped walkable stone/timber stair ramp with carved nosings and flush stringers.
export function steppedRamp(k, startX, startZ, dirX, dirZ, width, stepCount, tread, targetY, opts = {}, draw = true) {
  const {
    baseY = 0,
    bodyCol = PAL.stone,
    treadCol = PAL.paveC,
    trimCol = PAL.stoneLight,
    matKey = 'stone',
    surface,
    sideWalls = true,
  } = opts;
  const alongX = Math.abs(dirX) > 0.5;
  const rise = (targetY - baseY) / stepCount;
  for (let i = 0; i < stepCount; i++) {
    const h = +(baseY + (i + 1) * rise).toFixed(4);
    const dist = (i + 0.5) * tread;
    const cx = startX + dirX * dist;
    const cz = startZ + dirZ * dist;
    const w = alongX ? tread : width;
    const d = alongX ? width : tread;
    solidBlock(k, cx, cz, w, d, h, 0, surface);
    if (!draw) continue;
    const bodyH = h - 0.07;
    if (bodyH > 0.04) {
      k.box(cx, bodyH * 0.5, cz, w - 0.03, bodyH, d - 0.03, bodyCol, matKey);
      // Molded intermediate plinth course on taller risers
      if (bodyH > 0.55) {
        k.box(cx, 0.24, cz, w + 0.01, 0.46, d + 0.01, PAL.stonePlinth, matKey);
      }
    }
    // Overhanging beveled stone/wood stair nosing tread cap
    k.box(cx, h - 0.035, cz, w + 0.03, 0.07, d + 0.03, treadCol, matKey === 'wood' ? 'wood' : 'pave');
    if (sideWalls) {
      const sideH = h;
      for (const s of [-1, 1]) {
        const sx = alongX ? cx : cx + s * (width * 0.5 - 0.12);
        const sz = alongX ? cz + s * (width * 0.5 - 0.12) : cz;
        const sw = alongX ? tread : 0.24;
        const sd = alongX ? 0.24 : tread;
        k.box(sx, sideH * 0.5, sz, sw, sideH, sd, trimCol, matKey);
      }
    }
  }
}

// Reusable hipped or gabled architectural roof with genuine standing-seam / barrel-tile roof rib courses & cornice corbels!
export function pitchedRoof(k, x, z, w, d, h, opts = {}) {
  const {
    peak = 2.4,
    overhang = 0.40,
    color = PAL.terra,
    ridgeColor = PAL.stoneLight,
    hipped = true,
    key = 'roof',
    ridgeKey = 'stone',
    dentils = true,
    ribbed = true,
  } = opts;
  const hw = w * 0.5 + overhang;
  const hd = d * 0.5 + overhang;
  const rw = hipped ? Math.max(0.25, hw - Math.min(hw, hd) * 0.72) : hw;
  const rd = hipped ? Math.max(0.25, hd - Math.min(hw, hd) * 0.72) : 0.08;
  const alongX = w >= d;
  const rX = alongX ? rw : 0.08;
  const rZ = alongX ? 0.08 : rd;
  const pts = [
    [-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd],
    [-rX, peak, -rZ], [rX, peak, -rZ], [rX, peak, rZ], [-rX, peak, rZ],
  ];
  const idx = [
    0, 4, 5, 0, 5, 1,
    1, 5, 6, 1, 6, 2,
    2, 6, 7, 2, 7, 3,
    3, 7, 4, 3, 4, 0,
    4, 7, 6, 4, 6, 5,
    0, 1, 2, 0, 2, 3,
  ];
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  k.mesh(flat, x, h, z, 1, 1, 1, 0, 0, 0, color, key);
  flat.dispose();

  // Tactile raised standing-seam / terracotta barrel-tile rib courses merged at roof center (x, h, z)
  // so ribs stay in the exact same 18m worldKit cell as the roof with zero stray cell-spill batches!
  if (ribbed && h > 4.0) {
    const isCopper = color === PAL.copper || color === PAL.copperDark || color === PAL.copperLight;
    const ribCol = isCopper ? PAL.copperLight : PAL.terraLight;
    const ribW = isCopper ? 0.095 : 0.135;
    const ribH = isCopper ? 0.085 : 0.115;
    const ribStep = isCopper ? 0.82 : 0.64;
    const rPos = [];
    const rIdx = [];
    const pushRib = (ax, ay, az, bx, by, bz) => {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      const dir = new T.Vector3(dx / len, dy / len, dz / len);
      const up = new T.Vector3(0, 1, 0);
      const side = new T.Vector3().crossVectors(dir, up);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize().multiplyScalar(ribW * 0.5);
      const norm = new T.Vector3().crossVectors(side, dir).normalize().multiplyScalar(ribH);
      const base = rPos.length / 3;
      const v = [
        [ax - side.x, ay - side.y, az - side.z],
        [ax + side.x, ay + side.y, az + side.z],
        [ax + norm.x, ay + norm.y, az + norm.z],
        [bx - side.x, by - side.y, bz - side.z],
        [bx + side.x, by + side.y, bz + side.z],
        [bx + norm.x, by + norm.y, bz + norm.z],
      ];
      for (const p of v) rPos.push(p[0], p[1], p[2]);
      rIdx.push(
        base + 0, base + 3, base + 5, base + 0, base + 5, base + 2,
        base + 1, base + 2, base + 5, base + 1, base + 5, base + 4,
        base + 0, base + 1, base + 2, base + 3, base + 5, base + 4,
      );
    };
    if (alongX) {
      const nCols = Math.max(4, Math.floor((hw * 2 - 0.5) / ribStep));
      for (let i = 0; i <= nCols; i++) {
        const u = -hw + 0.25 + (i / nCols) * (hw * 2 - 0.5);
        const topU = Math.max(-rX, Math.min(rX, u));
        for (const sz of [-1, 1]) pushRib(u, 0.03, sz * hd, topU, peak + 0.03, sz * rZ);
      }
      if (hipped) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) pushRib(sx * hw, 0.04, sz * hd, sx * rX, peak + 0.04, sz * rZ);
        }
      }
    } else {
      const nCols = Math.max(4, Math.floor((hd * 2 - 0.5) / ribStep));
      for (let i = 0; i <= nCols; i++) {
        const v = -hd + 0.25 + (i / nCols) * (hd * 2 - 0.5);
        const topV = Math.max(-rZ, Math.min(rZ, v));
        for (const sx of [-1, 1]) pushRib(sx * hw, 0.03, v, sx * rX, peak + 0.03, topV);
      }
    }
    if (rIdx.length) {
      const rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.Float32BufferAttribute(rPos, 3));
      rg.setIndex(rIdx);
      const rFlat = rg.toNonIndexed();
      rFlat.computeVertexNormals();
      rg.dispose();
      k.mesh(rFlat, x, h, z, 1, 1, 1, 0, 0, 0, ribCol, key);
      rFlat.dispose();
    }
  }

  // Molded overhanging eaves cornice, dense carved stone corbel brackets & ridge cresting
  k.box(x, h - 0.13, z, w + overhang * 1.15, 0.26, d + overhang * 1.15, ridgeColor, 'stone');
  k.box(x, h - 0.28, z, w + overhang * 0.72, 0.10, d + overhang * 0.72, PAL.stoneWarm, 'stone');
  if (dentils && h > 4.0) {
    const nx = Math.max(4, Math.floor(w / 0.88));
    for (let i = 0; i < nx; i++) {
      const dx = (i + 0.5 - nx * 0.5) * (w / nx);
      for (const sz of [-1, 1]) {
        k.box(x + dx, h - 0.40, z + sz * (d * 0.5 + 0.12), 0.22, 0.26, 0.26, ridgeColor, 'stone');
      }
    }
    const nz = Math.max(4, Math.floor(d / 0.88));
    for (let i = 0; i < nz; i++) {
      const dz = (i + 0.5 - nz * 0.5) * (d / nz);
      for (const sx of [-1, 1]) {
        k.box(x + sx * (w * 0.5 + 0.12), h - 0.40, z + dz, 0.26, 0.26, 0.22, ridgeColor, 'stone');
      }
    }
  }
  // Sculpted ridge bar & terminal finials
  if (alongX) {
    k.box(x, h + peak + 0.09, z, rX * 2 + 0.24, 0.18, 0.24, ridgeColor, ridgeKey);
    for (const s of [-1, 1]) k.cyl(x + s * rX, h + peak + 0.34, z, 0.04, 0.11, 0.44, ridgeColor, ridgeKey, 6);
  } else {
    k.box(x, h + peak + 0.09, z, 0.24, 0.18, rZ * 2 + 0.24, ridgeColor, ridgeKey);
    for (const s of [-1, 1]) k.cyl(x, h + peak + 0.34, z + s * rZ, 0.04, 0.11, 0.44, ridgeColor, ridgeKey, 6);
  }
}

// Monumental calm-eye-level coastal townhouse / hall building:
// Rich stepped granite plinth (<0.72m), calm legible eye-level plaster/stone (0.72..2.4m),
// rusticated quoins, louvered shutters, wrought-iron balconies + flower boxes, ribbed tiled roofs & chimneys!
export function dressedBuilding(k, x, z, w, d, h, opts = {}, draw = true) {
  const {
    wall = PAL.plasterCream,
    wallKey = 'plaster',
    trim = PAL.stoneLight,
    plinthCol = PAL.stonePlinth,
    roofCol = PAL.terra,
    roofPeak = 2.3,
    hipped = true,
    balconyFace = null,
    woodDoorFace = null,
    portalFace = null,
    chimney = false,
    useGlass = false,
  } = opts;
  solidBlock(k, x, z, w, d, h);
  if (!draw) return;

  // Main structural body inset 0.02m from collision bounds so facade trim stays flush with collision
  k.box(x, h * 0.5, z, w - 0.04, h, d - 0.04, wall, wallKey);
  // Multi-course stepped granite plinth (< 0.72m)
  k.box(x, 0.26, z, w + 0.06, 0.52, d + 0.06, plinthCol, 'stone');
  k.box(x, 0.58, z, w + 0.10, 0.10, d + 0.10, trim, 'stone');
  k.box(x, 0.67, z, w + 0.06, 0.08, d + 0.06, PAL.stoneWarm, 'stone');
  // Full-height alternating rusticated corner stone quoins
  rusticatedQuoins(k, x, z, w, d, 0.72, h - 0.36, 0.40, 0.46);
  // Molded double belt-course strictly above fighter eye height (y = 2.82m)
  if (h > 3.8) {
    k.box(x, 2.82, z, w + 0.16, 0.16, d + 0.16, trim, 'stone');
    k.box(x, 2.70, z, w + 0.10, 0.08, d + 0.10, PAL.stoneWarm, 'stone');
  }

  const faces = [
    ['S', 0, w, d * 0.5],
    ['N', PI, w, d * 0.5],
    ['E', HALF, d, w * 0.5],
    ['W', -HALF, d, w * 0.5],
  ];
  const paneKey = useGlass ? 'glass' : 'stone';
  const paneCol = useGlass ? PAL.glass : 0x35474f;
  const shutterCol = roofCol === PAL.terra || roofCol === PAL.terraLight ? PAL.copperDark : 0x5c4b3a;

  for (const [dir, yaw, span, out] of faces) {
    const f = frontage(k, x, z, yaw);
    const floors = h >= 8.5 ? [4.15, 6.75] : h >= 6.0 ? [4.15] : [];
    const bays = Math.max(2, Math.floor((span - 1.6) / 2.45));
    const step = (span - 1.6) / bays;
    for (const fy of floors) {
      if (fy + 1.15 > h - 0.45) continue;
      for (let i = 0; i < bays; i++) {
        const u = (i + 0.5 - bays * 0.5) * step;
        // Carved stone window architrave, recessed mullioned glazing & angled louvered shutters
        f.box(u, fy, out - 0.01, 1.24, 1.62, 0.10, trim, 'stone');
        f.box(u, fy, out + 0.03, 0.92, 1.32, 0.05, paneCol, paneKey);
        f.box(u, fy, out + 0.06, 0.07, 1.32, 0.04, PAL.iron, 'stone');
        for (const wy of [-0.24, 0.22]) f.box(u, fy + wy, out + 0.06, 0.92, 0.06, 0.04, PAL.iron, 'stone');
        // Louvered hinged coastal shutters with raised frame rails & angled slats
        for (const s of [-1, 1]) {
          const su = u + s * 0.72;
          f.box(su, fy, out + 0.055, 0.38, 1.36, 0.05, shutterCol, 'stone');
          for (let sl = -0.48; sl <= 0.49; sl += 0.16) {
            f.tilt(su, fy + sl, out + 0.085, 0.30, 0.07, 0.03, PAL.copper, 'stone', -0.52);
          }
        }
        // Projecting carved stone sill with twin corbels + pedimented hood cornice
        f.box(u, fy - 0.82, out + 0.10, 1.44, 0.12, 0.24, trim, 'stone');
        for (const s of [-0.46, 0.46]) f.box(u + s, fy - 0.94, out + 0.08, 0.14, 0.14, 0.18, PAL.stoneWarm, 'stone');
        f.box(u, fy + 0.85, out + 0.10, 1.42, 0.15, 0.22, trim, 'stone');
        f.box(u, fy + 0.95, out + 0.12, 1.50, 0.07, 0.26, PAL.stoneWarm, 'stone');
      }
      // Rich wrought-iron scrolled balcony with terracotta flower box (strictly y >= 3.2m!)
      if (balconyFace === dir && fy < 5.0) {
        const bw = Math.min(span - 2.0, 4.8);
        wroughtIronBalconyRich(k, f, 0, fy - 0.88, out, bw, 'stone');
      }
    }

    // Flush tall paneled timber cargo door (for Sailmaker's Loft wood PBR probe!)
    if (woodDoorFace === dir) {
      f.box(0, 1.48, out + 0.01, 3.2, 2.76, 0.06, PAL.wood, 'wood');
      for (let p = -1.35; p <= 1.36; p += 0.45) {
        f.box(p, 1.48, out + 0.045, 0.045, 2.70, 0.028, PAL.woodDark, 'wood');
      }
      for (const hy of [0.58, 1.48, 2.38]) {
        f.box(0, hy, out + 0.05, 3.16, 0.10, 0.035, PAL.woodDark, 'wood');
      }
      f.box(0, 2.94, out + 0.05, 3.60, 0.20, 0.18, trim, 'stone');
      // Overhead timber cargo hoist jib beam strictly above y = 7.4m!
      f.rod(0, h - 1.2, out - 0.2, 0, h - 0.9, out + 1.85, 0.11, PAL.woodDark, 'wood', 6);
      f.rod(0, h - 2.1, out + 0.04, 0, h - 1.0, out + 1.35, 0.07, PAL.wood, 'wood', 5);
      f.cyl(0, h - 1.15, out + 1.65, 0.18, 0.18, 0.08, PAL.iron, 'stone', 10);
    }

    // Optional flush carved limestone ground doorway surround on non-probe faces
    if (portalFace === dir) {
      f.box(0, 1.36, out + 0.01, 1.82, 2.68, 0.06, PAL.woodDark, 'stone');
      for (const s of [-1, 1]) f.box(s * 0.98, 1.36, out + 0.03, 0.24, 2.72, 0.08, trim, 'stone');
      f.box(0, 2.76, out + 0.05, 2.34, 0.22, 0.16, trim, 'stone');
    }
  }

  pitchedRoof(k, x, z, w, d, h, { peak: roofPeak, color: roofCol, hipped });

  if (chimney) {
    const chX = x - w * 0.28;
    const chZ = z - d * 0.22;
    k.box(chX, h + roofPeak * 0.72, chZ, 1.02, 2.6, 1.02, PAL.stoneWarm, 'stone');
    k.box(chX, h + roofPeak * 0.72 + 1.34, chZ, 1.26, 0.20, 1.26, trim, 'stone');
    for (const s of [-0.24, 0.24]) {
      k.cyl(chX + s, h + roofPeak * 0.72 + 1.66, chZ, 0.14, 0.18, 0.46, PAL.terraLight, 'roof', 8);
    }
  }
}

// ============================================================================
// LANDMARK 1: 潮汐天文钟楼 · ASTRAL TIDE-CLOCK SPIRE (38.0m)
// Rusticated quoins, Gothic arched lancet tracery, 3 corbelled baluster galleries,
// deeply sculpted 3D astronomical clock dials + gears, open belfry Tide-Bell + oak yoke,
// ribbed copper spire + 4 lucarne dormers, and engraved rotating brass astrolabe!
// ============================================================================
export function buildAstralClockSpire(scene, k, draw = true) {
  const cx = 0;
  const cz = -18;
  const pierW = 2.6;
  const pierD = 2.2;
  const offX = 4.3;
  const offZ = 3.5;

  // 1. Four monumental corner piers (solid collision unchanged!)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      solidBlock(k, cx + sx * offX, cz + sz * offZ, pierW, pierD, 25.0, 0);
    }
  }
  solidBlock(k, cx, cz, 11.2, 9.2, 25.0, 4.4);

  // 2. Accessible West Viewing Gallery at y = 2.40m + dual 5-step limestone stairs
  const galX = -8.3;
  const galW = 3.8;
  const galD = 5.6;
  const galY = 2.4;
  solidBlock(k, galX, cz, galW, galD, galY, 0);
  solidBlock(k, -10.02, cz, 0.36, galD, galY + 0.96, galY);
  steppedRamp(k, -8.8, -26.8, 0, 1, 2.4, 5, 1.2, galY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);
  steppedRamp(k, -8.8, -9.2, 0, -1, 2.4, 5, 1.2, galY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);

  let astrolabePivot = null;

  if (draw) {
    k.withArt('vespera/landmark/clock-spire-base', () => {
      // Dressed corner piers with rusticated quoins, molded granite plinths & sculpted capitals
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = cx + sx * offX;
          const pz = cz + sz * offZ;
          k.box(px, 2.25, pz, pierW - 0.04, 4.5, pierD - 0.04, PAL.stone, 'stone');
          k.box(px, 0.24, pz, pierW + 0.24, 0.48, pierD + 0.24, PAL.stonePlinth, 'stone');
          k.box(px, 0.56, pz, pierW + 0.14, 0.16, pierD + 0.14, PAL.stoneLight, 'stone');
          rusticatedQuoins(k, px, pz, pierW, pierD, 0.68, 3.06, 0.38, 0.40);
          // Multi-stepped impost capital (strictly above eye height y = 3.1..3.55m)
          k.box(px, 3.20, pz, pierW + 0.24, 0.22, pierD + 0.24, PAL.stoneLight, 'stone');
          k.box(px, 3.40, pz, pierW + 0.36, 0.16, pierD + 0.36, PAL.stoneWarm, 'stone');
          // Outer stepped flying corner buttresses with Gothic gablettes & copper pinnacles (y = 4.5..18.2m)
          const bx = px + sx * 0.55;
          const bz = pz + sz * 0.45;
          k.box(bx, 10.2, bz, 1.44, 11.4, 1.34, PAL.stoneWarm, 'stone');
          rusticatedQuoins(k, bx, bz, 1.48, 1.38, 4.8, 15.6, 0.34, 0.52);
          k.box(bx, 9.6, bz, 1.66, 0.26, 1.56, PAL.stoneLight, 'stone');
          k.box(bx, 15.9, bz, 1.72, 0.36, 1.62, PAL.stoneLight, 'stone');
          // Sculpted Gothic spirelet pinnacle atop each corner buttress
          k.cyl(bx, 17.2, bz, 0.10, 0.58, 2.35, PAL.copper, 'roof', 8);
          k.sphere(bx, 18.48, bz, 0.13, 0.13, 0.13, PAL.brass, 'metal', 1);
          // Ornate wrought-iron archway bracket lantern mounted at y = 3.7m facing out
          wallBracketLamp(k, px, 3.65, pz + sz * (pierD * 0.5), sz > 0 ? 0 : PI);
        }
      }

      // Four grand vaulted ground archways with dense sculpted voussoirs & keystones
      archSpan(k, cx, cz + offZ, 0, 6.0, 3.3, 6.2, pierD, PAL.stone, PAL.stoneLight, 18);
      archSpan(k, cx, cz - offZ, PI, 6.0, 3.3, 6.2, pierD, PAL.stone, PAL.stoneLight, 18);
      archSpan(k, cx + offX, cz, HALF, 4.8, 3.3, 6.2, pierW, PAL.stone, PAL.stoneLight, 16);
      archSpan(k, cx - offX, cz, -HALF, 4.8, 3.3, 6.2, pierW, PAL.stone, PAL.stoneLight, 16);

      // Coffered stone vault ceiling ribs overhead (y = 4.6..6.1m) + inlaid 16-ray marble compass rose on ground!
      k.box(cx, 5.45, cz, 6.4, 1.5, 5.2, PAL.stoneDark, 'stone');
      for (const s of [-1, 1]) {
        k.rod(cx - 2.9, 4.65, cz - 2.3 * s, cx + 2.9, 4.65, cz + 2.3 * s, 0.16, PAL.stoneLight, 'stone', 6);
      }
      k.sphere(cx, 4.65, cz, 0.36, 0.18, 0.36, PAL.brass, 'metal', 1);
      // Detailed inlaid floor compass rose at (0, 0.015, -18)
      k.cyl(cx, 0.012, cz, 3.15, 3.15, 0.024, PAL.paveBorder, 'pave', 24);
      k.cyl(cx, 0.017, cz, 2.75, 2.75, 0.020, PAL.paveBase, 'pave', 24);
      k.cyl(cx, 0.021, cz, 2.15, 2.15, 0.020, PAL.paveWarm, 'pave', 16);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const longRay = i % 2 === 0;
        k.box(
          cx + Math.sin(a) * (longRay ? 1.45 : 1.05), 0.025, cz + Math.cos(a) * (longRay ? 1.45 : 1.05),
          longRay ? 0.16 : 0.10, 0.014, longRay ? 2.6 : 1.7,
          longRay ? PAL.bronze : PAL.paveBorder, 'pave', a,
        );
      }

      // West Viewing Gallery masonry + lathe-turned classical stone balustrade with urns!
      k.box(galX, galY * 0.5 - 0.03, cz, galW - 0.02, galY - 0.06, galD - 0.02, PAL.stone, 'stone');
      k.box(galX, 0.26, cz, galW + 0.12, 0.52, galD + 0.12, PAL.stonePlinth, 'stone');
      k.box(galX, galY - 0.03, cz, galW + 0.14, 0.10, galD + 0.14, PAL.stoneLight, 'stone');
      k.box(galX, galY + 0.01, cz, galW - 0.35, 0.02, galD - 0.35, PAL.paveC, 'pave');
      turnedBalusterRail(k, -10.02, cz - 2.65, -10.02, cz + 2.65, galY, { height: 0.94, spacing: 0.40, postEvery: 2.6, urns: true });
    });

    k.withArt('vespera/landmark/clock-spire-shaft', () => {
      // Lower Triforium Gallery Drum (y = 6.2..9.6m) with corbelled stone cornice & arched niches
      k.box(cx, 7.9, cz, 10.6, 3.4, 8.8, PAL.stone, 'stone');
      k.box(cx, 6.25, cz, 11.4, 0.36, 9.6, PAL.stoneLight, 'stone');
      // Dense carved corbel brackets under y = 9.6m gallery ledge
      k.box(cx, 9.55, cz, 11.5, 0.38, 9.7, PAL.stoneLight, 'stone');
      for (let u = -4.8; u <= 4.81; u += 0.8) {
        for (const sz of [-1, 1]) k.box(cx + u, 9.22, cz + sz * 4.52, 0.26, 0.34, 0.36, PAL.stoneWarm, 'stone');
      }
      for (let v = -3.8; v <= 3.81; v += 0.8) {
        for (const sx of [-1, 1]) k.box(cx + sx * 5.42, 9.22, cz + v, 0.36, 0.34, 0.26, PAL.stoneWarm, 'stone');
      }
      // Encircling lathe-turned gallery balustrades at y = 9.74m!
      turnedBalusterRail(k, cx - 5.2, cz + 4.55, cx + 5.2, cz + 4.55, 9.72, { height: 0.90, spacing: 0.44, postEvery: 5.0, urns: false });
      turnedBalusterRail(k, cx - 5.2, cz - 4.55, cx + 5.2, cz - 4.55, 9.72, { height: 0.90, spacing: 0.44, postEvery: 5.0, urns: false });

      // Middle Tapered Shaft (y = 9.7..16.2m) with rusticated quoins & recessed Gothic arched lancet tracery!
      k.box(cx, 12.95, cz, 8.8, 6.5, 8.2, PAL.stoneWarm, 'stone');
      rusticatedQuoins(k, cx, cz, 8.84, 8.24, 9.8, 16.0, 0.42, 0.48);
      k.box(cx, 16.2, cz, 9.7, 0.42, 9.1, PAL.stoneLight, 'stone');
      for (let u = -4.2; u <= 4.21; u += 0.72) {
        for (const sz of [-1, 1]) k.box(cx + u, 15.88, cz + sz * 4.24, 0.24, 0.32, 0.32, PAL.stoneLight, 'stone');
      }
      for (let v = -3.8; v <= 3.81; v += 0.72) {
        for (const sx of [-1, 1]) k.box(cx + sx * 4.54, 15.88, cz + v, 0.32, 0.32, 0.24, PAL.stoneLight, 'stone');
      }

      const oculusRing = new T.TorusGeometry(0.40, 0.075, 7, 18);
      for (const yaw of [0, PI, HALF, -HALF]) {
        const side = Math.abs(yaw) === HALF;
        const out = side ? 4.42 : 4.12;
        const f = frontage(k, cx, cz, yaw);
        // Sculpted arched triforium blind arcade on lower drum (y = 6.6..9.1m)
        const drumOut = side ? 5.32 : 4.42;
        for (let u = -3.0; u <= 3.01; u += 1.5) {
          f.box(u, 7.65, drumOut, 0.96, 1.85, 0.16, PAL.stoneDark, 'stone');
          f.cyl(u - 0.56, 7.65, drumOut + 0.06, 0.11, 0.13, 1.85, PAL.stoneLight, 'stone', 8);
          f.box(u, 8.70, drumOut + 0.06, 1.16, 0.22, 0.20, PAL.stoneLight, 'stone');
        }
        // Twin deeply recessed Gothic arched lancet windows on mid shaft with stone tracery & diamond mullions!
        for (const u of [-1.62, 1.62]) {
          f.box(u, 12.85, out, 1.48, 4.45, 0.20, PAL.stoneLight, 'stone');
          f.box(u, 12.75, out + 0.08, 1.02, 3.95, 0.06, PAL.glassAmber, 'glass');
          // Projecting carved stone sill + corbels
          f.box(u, 10.62, out + 0.16, 1.66, 0.18, 0.34, PAL.stoneLight, 'stone');
          // Central mullion, transoms & diagonal leaded diamond lattice
          f.box(u, 12.75, out + 0.12, 0.08, 3.95, 0.06, PAL.iron, 'metal');
          for (const wy of [11.55, 12.55, 13.55]) f.box(u, wy, out + 0.12, 1.04, 0.07, 0.06, PAL.iron, 'metal');
          for (const wy of [11.05, 12.05, 13.05]) {
            f.rod(u - 0.46, wy, out + 0.13, u + 0.46, wy + 0.92, out + 0.13, 0.022, PAL.ironMid, 'metal', 4);
            f.rod(u + 0.46, wy, out + 0.13, u - 0.46, wy + 0.92, out + 0.13, 0.022, PAL.ironMid, 'metal', 4);
          }
          // Stone Gothic tracery oculus rosette crowning each lancet window
          f.geo(oculusRing, u, 14.32, out + 0.14, PAL.stoneLight, 'stone');
          f.box(u, 15.05, out + 0.14, 1.62, 0.22, 0.28, PAL.stoneLight, 'stone');
        }
      }
      oculusRing.dispose();
    });

    k.withArt('vespera/landmark/clock-chamber-dials', () => {
      // Grand Clock Chamber (y = 16.4..24.4m) — 7.8m x 7.8m stone chamber with corner quoins & spirelets!
      k.box(cx, 20.3, cz, 7.8, 7.8, 7.8, PAL.stone, 'stone');
      rusticatedQuoins(k, cx, cz, 7.86, 7.86, 16.6, 24.0, 0.44, 0.48);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          k.box(cx + sx * 3.88, 20.3, cz + sz * 3.88, 0.92, 7.8, 0.92, PAL.stoneLight, 'stone');
          k.cyl(cx + sx * 3.92, 25.3, cz + sz * 3.92, 0.08, 0.48, 2.3, PAL.copper, 'roof', 8);
          k.sphere(cx + sx * 3.92, 26.52, cz + sz * 3.92, 0.14, 0.14, 0.14, PAL.brass, 'metal', 1);
        }
      }
      // Corbelled upper clock-chamber balcony & balustrade at y = 24.3m
      k.box(cx, 24.3, cz, 9.0, 0.52, 9.0, PAL.stoneLight, 'stone');
      k.box(cx, 24.72, cz, 8.5, 0.34, 8.5, PAL.bronze, 'metal');
      for (let u = -3.6; u <= 3.61; u += 0.65) {
        for (const s of [-1, 1]) {
          k.box(cx + u, 23.96, cz + s * 4.18, 0.22, 0.34, 0.34, PAL.stoneWarm, 'stone');
          k.box(cx + s * 4.18, 23.96, cz + u, 0.34, 0.34, 0.22, PAL.stoneWarm, 'stone');
        }
      }

      // 4 Deeply Sculpted 3D Astronomical Clock Faces (N, S, E, W)
      const dialY = 20.35;
      const dialR = 2.52;
      const outerDisc = new T.CircleGeometry(dialR + 0.10, 36);
      const innerDisc = new T.CircleGeometry(dialR * 0.72, 36);
      const outerBezel = new T.TorusGeometry(dialR + 0.14, 0.24, 12, 36);
      const midBezel = new T.TorusGeometry(dialR * 0.74, 0.085, 10, 32);
      const innerBezel = new T.TorusGeometry(dialR * 0.40, 0.055, 8, 24);
      const miniGear = new T.TorusGeometry(0.56, 0.08, 8, 18);

      for (const yaw of [0, PI, HALF, -HALF]) {
        const f = frontage(k, cx, cz, yaw);
        // Sculpted stone square recessed clock surround + corner spandrel bosses
        f.box(0, dialY, 3.88, 5.65, 5.65, 0.14, PAL.stoneWarm, 'stone');
        for (const sx of [-2.35, 2.35]) {
          for (const sy of [-2.35, 2.35]) {
            f.ball(sx, dialY + sy, 4.00, 0.26, 0.26, 0.14, PAL.bronzeBright, 'metal', 1);
          }
        }
        // Deep astronomical chapter ring backing + glowing warm-amber inner dial
        f.geo(outerDisc, 0, dialY, 3.95, PAL.emissiveSoft, 'emissive');
        f.geo(innerDisc, 0, dialY, 3.97, PAL.emissive, 'emissive');
        // 3 concentric molded gilded-bronze bezels + 12 outer bezel ornamental rivets
        f.geo(outerBezel, 0, dialY, 4.02, PAL.bronze, 'metal');
        f.geo(midBezel, 0, dialY, 4.03, PAL.brass, 'metal');
        f.geo(innerBezel, 0, dialY, 4.03, PAL.iron, 'metal');
        // 12 raised 3D hour numeral bars + 24 half-hour studs + bezel bosses
        for (let h = 0; h < 24; h++) {
          const a = (h / 24) * TAU;
          const isHour = h % 2 === 0;
          const isCardinal = h % 6 === 0;
          if (isHour) {
            const r0 = isCardinal ? dialR * 0.64 : dialR * 0.74;
            const r1 = dialR * 0.96;
            f.rod(
              Math.sin(a) * r0, dialY + Math.cos(a) * r0, 4.06,
              Math.sin(a) * r1, dialY + Math.cos(a) * r1, 4.06,
              isCardinal ? 0.095 : 0.058, PAL.iron, 'metal', 6,
            );
            f.ball(Math.sin(a) * (dialR + 0.16), dialY + Math.cos(a) * (dialR + 0.16), 4.22, 0.08, 0.08, 0.08, PAL.brass, 'metal', 1);
          } else {
            f.ball(Math.sin(a) * (dialR * 0.88), dialY + Math.cos(a) * (dialR * 0.88), 4.05, 0.045, 0.045, 0.045, PAL.bronze, 'metal', 0);
          }
        }
        // Ornate scroll-cut filigree bronze clock hands (evocative 5:10 vespers chime!)
        f.rod(-0.34, dialY + 0.20, 4.10, 1.32, dialY - 0.78, 4.10, 0.10, PAL.iron, 'metal', 6);
        f.ball(0.82, dialY - 0.48, 4.12, 0.20, 0.20, 0.08, PAL.brass, 'metal', 1);
        f.rod(-0.36, dialY - 0.32, 4.15, 1.72, dialY + 1.54, 4.15, 0.072, PAL.iron, 'metal', 6);
        f.ball(1.18, dialY + 1.06, 4.16, 0.15, 0.15, 0.07, PAL.brass, 'metal', 1);
        f.ball(0, dialY, 4.20, 0.28, 0.28, 0.16, PAL.brass, 'metal', 2);
        // Exposed meshing bronze clockwork escapement gear peeking below each clock bezel!
        f.geo(miniGear, 0, dialY - 2.95, 3.96, PAL.brass, 'metal');
        for (let g = 0; g < 6; g++) {
          const ga = (g / 6) * TAU;
          f.rod(0, dialY - 2.95, 3.96, Math.sin(ga) * 0.54, dialY - 2.95 + Math.cos(ga) * 0.54, 3.96, 0.04, PAL.bronze, 'metal', 4);
        }
      }
      outerDisc.dispose();
      innerDisc.dispose();
      outerBezel.dispose();
      midBezel.dispose();
      innerBezel.dispose();
      miniGear.dispose();
    });

    k.withArt('vespera/landmark/clock-belfry-spire', () => {
      // Open Octagonal Belfry (y = 24.8..28.8m) with 8 fluted columns, 8 stone arches,
      // and a richly cast bronze Tide-Bell hung from a bolted oak headstock yoke & wooden bell-wheel!
      const belfryR = 3.15;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + PI / 8;
        const bx = cx + Math.sin(a) * belfryR;
        const bz = cz + Math.cos(a) * belfryR;
        k.cyl(bx, 25.05, bz, 0.34, 0.38, 0.45, PAL.stonePlinth, 'stone', 8);
        k.cyl(bx, 26.85, bz, 0.26, 0.30, 3.35, PAL.stoneLight, 'stone', 12);
        k.box(bx, 28.60, bz, 0.72, 0.30, 0.72, PAL.stoneLight, 'stone', a);
        // Belfry arched lintel linking adjacent columns
        const midA = a + PI / 8;
        const ax = cx + Math.sin(midA) * (belfryR * 0.92);
        const az = cz + Math.cos(midA) * (belfryR * 0.92);
        archSpan(k, ax, az, midA, 1.85, 27.2, 28.65, 0.52, PAL.stone, PAL.stoneLight, 8);
      }

      // Sculpted Flared Cast-Bronze Tide-Bell + Clapper + Bolted Oak Yoke & Ringing Wheel (non-zero poles -> 0 degenerate tris!)
      const bellProfile = [
        [0.03, 0], [0.18, 0], [0.42, 0.20], [0.66, 0.72], [0.88, 1.48],
        [1.18, 1.96], [1.28, 2.12], [1.08, 2.16], [0.78, 1.62], [0.03, 1.62],
      ].map(([r, y]) => new T.Vector2(r, 2.16 - y));
      const bellGeo = new T.LatheGeometry(bellProfile, 24);
      k.mesh(bellGeo, cx, 25.3, cz, 1, 1, 1, 0, 0, 0, PAL.bronze, 'metal');
      bellGeo.dispose();
      // Decorative gilded relief bands & cast-iron bell clapper
      const bellBand = new T.TorusGeometry(1.16, 0.045, 7, 24);
      k.mesh(bellBand, cx, 25.55, cz, 1, 1, 1, HALF, 0, 0, PAL.brass, 'metal');
      bellBand.dispose();
      k.rod(cx, 25.25, cz, cx, 26.8, cz, 0.06, PAL.iron, 'metal', 6);
      k.sphere(cx, 25.22, cz, 0.22, 0.22, 0.22, PAL.iron, 'metal', 1);
      // Heavy bolted dark-timber headstock yoke & spoked bell-ringing wheel (y = 27.6m, stays in 'stone' batch!)
      k.box(cx, 27.65, cz, 2.6, 0.36, 0.42, PAL.woodDark, 'stone');
      k.box(cx, 27.65, cz, 0.75, 0.48, 0.50, PAL.iron, 'metal');
      const wheel = new T.TorusGeometry(0.95, 0.065, 7, 20);
      k.mesh(wheel, cx + 1.15, 27.55, cz, 1, 1, 1, 0, HALF, 0, PAL.woodLight, 'stone');
      wheel.dispose();
      for (let s = 0; s < 6; s++) {
        const sa = (s / 6) * TAU;
        k.rod(cx + 1.15, 27.55, cz, cx + 1.15, 27.55 + Math.cos(sa) * 0.92, cz + Math.sin(sa) * 0.92, 0.032, PAL.wood, 'stone', 4);
      }
      // Cornice ring crowning belfry
      k.cyl(cx, 28.82, cz, 3.65, 3.72, 0.56, PAL.stoneLight, 'stone', 8, PI / 8);

      // Steep Octagonal Verdigris-Copper Standing-Seam Spire (y = 29.0..33.6m) + 4 Lucarne Dormers!
      k.cyl(cx, 31.3, cz, 0.72, 3.45, 4.65, PAL.copper, 'roof', 8, PI / 8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + PI / 8;
        k.rod(cx + Math.sin(a) * 3.44, 29.0, cz + Math.cos(a) * 3.44, cx + Math.sin(a) * 0.72, 33.6, cz + Math.cos(a) * 0.72, 0.09, PAL.brass, 'metal', 6);
      }
      // Horizontal embossed copper seam bands
      for (const [ry, rr] of [[30.1, 2.86], [31.3, 2.16], [32.5, 1.46]]) {
        const band = new T.TorusGeometry(rr, 0.065, 7, 16);
        k.mesh(band, cx, ry, cz, 1, 1, 1, HALF, 0, 0, PAL.copperLight, 'roof');
        band.dispose();
      }
      // 4 Projecting Gothic Copper Lucarne Dormers on N/S/E/W spire faces
      for (const yaw of [0, PI, HALF, -HALF]) {
        const f = frontage(k, cx, cz, yaw);
        f.box(0, 30.15, 2.55, 1.05, 1.45, 0.95, PAL.stoneLight, 'stone');
        f.box(0, 30.15, 3.04, 0.62, 1.05, 0.06, PAL.glassAmber, 'glass');
        f.cyl(0, 31.35, 2.55, 0.04, 0.72, 1.15, PAL.copperDark, 'roof', 4);
      }
      // Spire crown brass lantern pedestal supporting the rotating astrolabe at y = 33.6..34.25m
      k.cyl(cx, 33.82, cz, 0.96, 1.02, 0.68, PAL.bronze, 'metal', 16);
    });

    // Animated Multi-Ring Engraved Brass Astrolabe (4 compact meshes inside astrolabePivot, peak y = 38.0m)
    astrolabePivot = new T.Group();
    astrolabePivot.name = 'Vespera / Astral Astrolabe';
    astrolabePivot.position.set(cx, 34.85, cz);

    const brassMat = new T.MeshStandardMaterial({
      name: 'Vespera / Astrolabe Brass',
      color: 0xd9ad58,
      roughness: 0.30,
      metalness: 0.78,
    });
    const innerBrassMat = new T.MeshStandardMaterial({
      name: 'Vespera / Astrolabe Inner Ring',
      color: 0x528d82,
      roughness: 0.36,
      metalness: 0.68,
    });
    const coreMat = new T.MeshStandardMaterial({
      name: 'Vespera / Astrolabe Solar Core',
      color: 0xffd580,
      emissive: 0xffae4a,
      emissiveIntensity: 1.4,
      roughness: 0.22,
      metalness: 0.12,
    });

    const outerRing = new T.Mesh(new T.TorusGeometry(2.22, 0.125, 14, 48), brassMat);
    outerRing.name = 'Vespera / Astrolabe Outer Ring';
    outerRing.rotation.x = 0.24;
    astrolabePivot.add(outerRing);

    const midRing = new T.Mesh(new T.TorusGeometry(1.60, 0.10, 14, 42), innerBrassMat);
    midRing.name = 'Vespera / Astrolabe Ecliptic Ring';
    midRing.rotation.set(0.72, 0.55, 0.35);
    midRing.userData.ringIndex = 1;
    astrolabePivot.add(midRing);

    const core = new T.Mesh(new T.IcosahedronGeometry(0.58, 3), coreMat);
    core.name = 'Vespera / Astrolabe Solar Core';
    astrolabePivot.add(core);

    // Sculpted lathe finial needle peaking crisply at y = 38.0m (non-zero poles -> 0 degenerate tris!)
    const spireNeedleGeo = new T.LatheGeometry([
      [0.02, 0.00], [0.22, 0.00], [0.16, 0.28], [0.28, 0.44],
      [0.14, 0.66], [0.09, 1.85], [0.18, 2.02], [0.06, 2.30], [0.02, 3.15],
    ].map(([r, y]) => new T.Vector2(r, y)), 14);
    const spireNeedle = new T.Mesh(spireNeedleGeo, brassMat);
    spireNeedle.name = 'Vespera / Astrolabe Spire Finial';
    astrolabePivot.add(spireNeedle);

    if (scene) scene.add(astrolabePivot);
  }

  return { astrolabePivot };
}

// ============================================================================
// LANDMARK 2: 圣曜双层石拱高架桥 · SOLIS DOUBLE-ARCH VIADUCT (92m span, 12.7m peak)
// Cutwater starlings, fluted pier pilasters, dense beveled arch voussoirs, spandrel medallions,
// lathe-turned stone balustrades + urns, wrought-iron bracket lamps & draped heraldic banners!
// ============================================================================
export function buildSolisViaduct(k, draw = true) {
  const deckY = 3.2;
  const deckBottom = 3.0;
  const pierXs = [-44, -30, -18, -8.4, 8.4, 18, 30, 44];
  const pierW = 2.2;
  const pierD = 5.8;

  // 1. Collision blocks (unchanged layout parity!)
  for (const px of pierXs) solidBlock(k, px, 0, pierW, pierD, deckY, 0);
  solidBlock(k, 0, 0, 92.4, 7.0, deckY, deckBottom, 'stone');
  for (const px of pierXs) {
    for (const sz of [-1, 1]) solidBlock(k, px, sz * 3.05, 0.92, 0.90, 11.5, deckY);
  }
  for (let i = 0; i < pierXs.length - 1; i++) {
    const mid = (pierXs[i] + pierXs[i + 1]) * 0.5;
    if (Math.abs(mid) < 1.0) continue;
    for (const sz of [-1, 1]) solidBlock(k, mid, sz * 3.05, 0.62, 0.76, 10.6, deckY);
  }
  for (const sz of [-1, 1]) solidBlock(k, 0, sz * 3.05, 92.4, 1.0, 11.5, 10.4);

  const northRailSpans = [[-45.8, -38.1], [-34.9, 34.9], [38.1, 45.8]];
  const southRailSpans = [[-45.8, -14.2], [-11.0, 11.0], [14.2, 45.8]];
  for (const [x0, x1] of northRailSpans) solidBlock(k, (x0 + x1) * 0.5, -3.32, x1 - x0, 0.36, deckY + 0.96, deckY);
  for (const [x0, x1] of southRailSpans) solidBlock(k, (x0 + x1) * 0.5, 3.32, x1 - x0, 0.36, deckY + 0.96, deckY);
  for (const sx of [-1, 1]) solidBlock(k, sx * 46.02, 0, 0.36, 7.0, deckY + 0.96, deckY);

  // 4 Smooth 6-Step Stone Access Staircases
  steppedRamp(k, -36.5, -11.9, 0, 1, 2.8, 6, 1.4, deckY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);
  steppedRamp(k, 36.5, -11.9, 0, 1, 2.8, 6, 1.4, deckY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);
  steppedRamp(k, -12.6, 11.9, 0, -1, 2.8, 6, 1.4, deckY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);
  steppedRamp(k, 12.6, 11.9, 0, -1, 2.8, 6, 1.4, deckY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);

  if (!draw) return;

  k.withArt('vespera/landmark/solis-viaduct-lower', () => {
    for (const px of pierXs) {
      k.box(px, deckY * 0.5, 0, pierW - 0.04, deckY, pierD - 0.04, PAL.stone, 'stone');
      // Stepped cutwater granite base plinth (< 0.65m)
      k.box(px, 0.28, 0, pierW + 0.24, 0.56, pierD + 0.26, PAL.stonePlinth, 'stone');
      k.box(px, 0.60, 0, pierW + 0.14, 0.12, pierD + 0.16, PAL.stoneLight, 'stone');
      // Triangular stone cutwater starling prows on central canal piers (height <= 0.72m -> zero eye mismatch!)
      if (Math.abs(px) < 20) {
        for (const sz of [-1, 1]) {
          k.cyl(px, 0.34, sz * (pierD * 0.5 + 0.24), 0.72, 0.96, 0.68, PAL.stonePlinth, 'stone', 3, sz > 0 ? 0 : PI);
        }
      }
      // Subtle flush rusticated corner quoins on piers + rich multi-stepped impost capital (y = 2.55..2.98m)
      rusticatedQuoins(k, px, 0, pierW, pierD, 0.68, 2.52, 0.32, 0.60);
      k.box(px, 2.66, 0, pierW + 0.22, 0.22, pierD + 0.22, PAL.stoneWarm, 'stone');
      k.box(px, 2.84, 0, pierW + 0.36, 0.18, pierD + 0.36, PAL.stoneLight, 'stone');
      // Carved relief plaque on N/S pier faces above y = 2.15m
      const plaqueKey = Math.abs(px) < 16 ? 'metal' : 'stone';
      for (const sz of [-1, 1]) {
        k.box(px, 2.36, sz * (pierD * 0.5 + 0.04), 0.78, 0.40, 0.08, Math.abs(px) < 16 ? PAL.bronze : PAL.stoneWarm, plaqueKey);
      }
    }

    // Main deck slab, beveled sandstone roadway paving & molded outer deck cornice with corbel brackets!
    k.box(0, 3.06, 0, 92.4, 0.24, 7.0, PAL.stoneWarm, 'stone');
    k.box(0, 3.19, 0, 91.6, 0.04, 6.2, PAL.paveC, 'pave');
    k.box(0, 3.214, 0, 88.0, 0.014, 0.32, PAL.paveBorder, 'pave');
    for (let dx = -44; dx <= 44; dx += 2.2) {
      k.box(dx, 3.212, 0, 0.08, 0.012, 6.0, PAL.paveBase, 'pave');
    }
    for (const sz of [-1, 1]) {
      k.box(0, 3.06, sz * 3.58, 92.6, 0.26, 0.26, PAL.stoneLight, 'stone');
      // Dense carved under-deck cornice corbels along the entire 92m viaduct
      for (let dx = -45; dx <= 45; dx += 1.25) {
        k.box(dx, 2.84, sz * 3.52, 0.22, 0.24, 0.28, PAL.stoneWarm, 'stone');
      }
      // Sculptural lower arch haunches with dense individual voussoirs beneath each span
      for (let i = 0; i < pierXs.length - 1; i++) {
        const x0 = pierXs[i] + pierW * 0.5;
        const x1 = pierXs[i + 1] - pierW * 0.5;
        const mid = (x0 + x1) * 0.5;
        const span = x1 - x0;
        const rise = Math.min(1.05, span * 0.11);
        archSpan(k, mid, sz * 2.55, sz > 0 ? 0 : PI, span, deckBottom - rise, deckY - 0.02, 0.95, PAL.stone, PAL.stoneLight, 14);
      }
    }

    // Dense lathe-turned classical stone balustrades with carved stone urn finials along all 92m!
    for (const [x0, x1] of northRailSpans) {
      turnedBalusterRail(k, x0, -3.32, x1, -3.32, deckY, { height: 0.95, spacing: 0.42, postEvery: 6.2, urns: true });
    }
    for (const [x0, x1] of southRailSpans) {
      turnedBalusterRail(k, x0, 3.32, x1, 3.32, deckY, { height: 0.95, spacing: 0.42, postEvery: 6.2, urns: true });
    }
    for (const sx of [-1, 1]) {
      turnedBalusterRail(k, sx * 46.02, -3.32, sx * 46.02, 3.32, deckY, { height: 0.95, spacing: 0.44, postEvery: 3.3, urns: true });
    }
  });

  k.withArt('vespera/landmark/solis-viaduct-upper', () => {
    const medalRing = new T.TorusGeometry(0.46, 0.075, 8, 18);
    for (const px of pierXs) {
      const central = Math.abs(px) < 16;
      for (const sz of [-1, 1]) {
        const uz = sz * 3.05;
        k.box(px, 6.85, uz, 0.92, 7.3, 0.90, PAL.stone, 'stone');
        k.box(px, 3.55, uz, 1.12, 0.72, 1.10, PAL.stonePlinth, 'stone');
        k.box(px, 3.96, uz, 1.04, 0.14, 1.02, PAL.stoneLight, 'stone');
        // Fluted stone pilasters hugging upper piers + stepped classical capitals
        k.box(px, 6.1, uz + sz * 0.46, 0.54, 4.1, 0.10, PAL.stoneLight, 'stone');
        k.box(px, 8.20, uz, 1.24, 0.30, 1.22, PAL.stoneLight, 'stone');
        k.box(px, 8.42, uz, 1.34, 0.14, 1.32, PAL.stoneWarm, 'stone');
        // Crown copper/stone spirelet finial atop each upper aqueduct pilaster
        k.cyl(px, 12.08, uz, 0.10, 0.32, 1.18, central ? PAL.copper : PAL.stoneLight, central ? 'roof' : 'stone', 8);
        k.sphere(px, 12.74, uz, 0.16, 0.16, 0.16, central ? PAL.brass : PAL.stoneLight, central ? 'metal' : 'stone', 1);
        // Wrought-iron bracket lantern illuminating the Viaduct skyway (y = 5.65m, central & mid piers!)
        if (Math.abs(px) < 34) {
          wallBracketLamp(k, px, 5.65, uz - sz * 0.46, sz > 0 ? PI : 0, Math.abs(px) < 10 ? 'emissive' : 'metal');
        }
      }
      // Overhead transverse stone tie-arch spanning across the viaduct roadway at y = 8.2..10.6m
      archSpan(k, px, 0, HALF, 5.2, 8.2, 10.6, 0.74, PAL.stoneWarm, PAL.stoneLight, 12);
      // Wind-bellied festival heraldic banners suspended cleanly under central transverse arches (y = 8.65..6.2m)!
      if (Math.abs(px) < 20) {
        heraldicBanner(
          k, px, 8.65, 0, HALF, 1.15, 2.35,
          px < 0 ? PAL.fabricTeal : PAL.fabricTerra, PAL.fabricOchre, 'stone',
        );
      }
    }

    // Longitudinal upper aqueduct arches + carved spandrel medallions
    for (const sz of [-1, 1]) {
      const uz = sz * 3.05;
      for (let i = 0; i < pierXs.length - 1; i++) {
        const x0 = pierXs[i] + 0.46;
        const x1 = pierXs[i + 1] - 0.46;
        const mid = (x0 + x1) * 0.5;
        const span = x1 - x0;
        const isCentral = Math.abs(mid) < 1.0;
        if (isCentral) {
          archSpan(k, mid, uz, sz > 0 ? 0 : PI, span, 7.2, 10.7, 0.94, PAL.stone, PAL.stoneLight, 20);
          // Grand sculpted gilded solar sunburst medallion crowning the central span
          const disc = new T.CylinderGeometry(0.76, 0.76, 0.20, 20);
          k.mesh(disc, 0, 10.90, uz + sz * 0.52, 1, 1, 1, HALF, 0, 0, PAL.brass, 'metal');
          disc.dispose();
          for (let r = 0; r < 12; r++) {
            const ra = (r / 12) * TAU;
            k.rod(
              Math.cos(ra) * 0.65, 10.90 + Math.sin(ra) * 0.65, uz + sz * 0.56,
              Math.cos(ra) * 1.08, 10.90 + Math.sin(ra) * 1.08, uz + sz * 0.56,
              0.042, PAL.brass, 'metal', 4,
            );
          }
          k.sphere(0, 10.90, uz + sz * 0.66, 0.30, 0.30, 0.14, PAL.emissive, 'emissive', 1);
        } else {
          const subMidA = x0 + span * 0.25;
          const subMidB = x0 + span * 0.75;
          const subSpan = span * 0.44;
          k.box(mid, 6.9, uz, 0.62, 7.2, 0.76, PAL.stoneWarm, 'stone');
          k.box(mid, 8.12, uz, 0.84, 0.24, 0.96, PAL.stoneLight, 'stone');
          archSpan(k, subMidA, uz, sz > 0 ? 0 : PI, subSpan, 8.1, 10.6, 0.82, PAL.stone, PAL.stoneLight, 12);
          archSpan(k, subMidB, uz, sz > 0 ? 0 : PI, subSpan, 8.1, 10.6, 0.82, PAL.stone, PAL.stoneLight, 12);
          // Carved circular spandrel medallion crowning every twin-arch spandrel!
          k.mesh(medalRing, mid, 9.65, uz + sz * 0.44, 1, 1, 1, 0, 0, 0, PAL.stoneLight, 'stone');
          k.sphere(mid, 9.65, uz + sz * 0.46, 0.24, 0.24, 0.10, Math.abs(mid) < 22 ? PAL.bronze : PAL.stoneWarm, Math.abs(mid) < 22 ? 'metal' : 'stone', 1);
        }
      }
      // Continuous upper aqueduct entablature + dense carved cornice corbels (y = 10.5..11.55m)
      k.box(0, 10.88, uz, 92.6, 0.46, 1.12, PAL.stoneLight, 'stone');
      k.box(0, 11.28, uz, 93.0, 0.34, 1.30, PAL.stone, 'stone');
      k.box(0, 11.50, uz, 92.8, 0.12, 0.98, PAL.copper, 'stone');
      for (let dx = -45; dx <= 45; dx += 1.15) {
        k.box(dx, 10.54, uz + sz * 0.58, 0.26, 0.28, 0.26, PAL.stoneLight, 'stone');
      }
    }
    medalRing.dispose();
  });
}

// ============================================================================
// LANDMARK 5: 巨型青铜潮汐闸门与望海灯塔栈桥 · GRAND BRONZE SLUICE GATE & BEACON PIER
// Deeply riveted bronze miter gates with 3D rivet bosses, intermeshing spoked bevel gears
// + toothed vertical rack shafts, truss handrails, bastion turrets, coiled chains & fenders!
// ============================================================================
export function buildBronzeSluiceGate(k, draw = true) {
  const gateZ = 35.0;
  const bastionX = 14.2;
  const pylonX = 9.4;

  // 1. Collision blocks (unchanged layout parity!)
  for (const sx of [-1, 1]) {
    solidBlock(k, sx * bastionX, gateZ, 5.2, 5.2, 12.8, 0);
    solidBlock(k, sx * pylonX, gateZ, 2.0, 2.4, 10.2, 0, 'metal');
    solidBlock(k, sx * 25.5, 37.5, 1.7, 1.7, 6.8, 0);
    solidBlock(k, sx * 20.2, 33.8, 2.2, 2.2, 1.25, 0);
  }
  solidBlock(k, 0, gateZ, 20.8, 2.6, 9.8, 7.6, 'metal');
  solidBlock(k, 0, 43.6, 104.0, 0.80, 0.95, 0);
  for (const sx of [-1, 1]) solidBlock(k, sx * 9.2, 43.3, 2.6, 1.6, 9.5, 0);

  if (!draw) return;

  k.withArt('vespera/landmark/bronze-sluice-bastions', () => {
    for (const sx of [-1, 1]) {
      const bx = sx * bastionX;
      // Bastion tower body with rusticated quoins & stepped plinth
      k.box(bx, 4.2, gateZ, 5.14, 8.4, 5.14, PAL.stone, 'stone');
      k.box(bx, 0.34, gateZ, 5.38, 0.68, 5.38, PAL.stonePlinth, 'stone');
      k.box(bx, 0.72, gateZ, 5.46, 0.12, 5.46, PAL.stoneLight, 'stone');
      rusticatedQuoins(k, bx, gateZ, 5.18, 5.18, 0.78, 8.15, 0.42, 0.46);

      // Deeply riveted bronze sluice machinery door on North face (Z = 32.4 — preserves lookdev metal probe!)
      k.box(bx, 1.52, gateZ - 2.60, 2.86, 2.74, 0.08, PAL.bronze, 'metal');
      for (const rib of [-0.95, 0, 0.95]) {
        k.box(bx + rib, 1.52, gateZ - 2.65, 0.11, 2.68, 0.04, PAL.iron, 'metal');
      }
      for (const barY of [0.68, 1.52, 2.36]) {
        k.box(bx, barY, gateZ - 2.65, 2.78, 0.11, 0.04, PAL.iron, 'metal');
        for (let rv = -1.15; rv <= 1.16; rv += 0.38) {
          k.sphere(bx + rv, barY, gateZ - 2.68, 0.036, 0.036, 0.025, PAL.brass, 'metal', 0);
        }
      }
      k.box(bx, 2.98, gateZ - 2.62, 3.24, 0.22, 0.24, PAL.stoneLight, 'stone');

      // Upper corbelled watch-gallery + arched mullioned lantern windows + corner bartizan turrets!
      k.box(bx, 5.42, gateZ, 5.56, 0.24, 5.56, PAL.stoneLight, 'stone');
      for (let u = -2.2; u <= 2.21; u += 0.72) {
        for (const s of [-1, 1]) {
          k.box(bx + u, 5.16, gateZ + s * 2.64, 0.22, 0.28, 0.26, PAL.stoneWarm, 'stone');
          k.box(bx + s * 2.64, 5.16, gateZ + u, 0.26, 0.28, 0.22, PAL.stoneWarm, 'stone');
        }
      }
      for (const yaw of [0, PI, HALF, -HALF]) {
        const f = frontage(k, bx, gateZ, yaw);
        f.box(0, 6.75, 2.58, 1.72, 1.78, 0.12, PAL.stoneLight, 'stone');
        f.box(0, 6.75, 2.63, 1.32, 1.40, 0.05, PAL.glassAmber, 'glass');
        f.box(0, 6.75, 2.67, 0.08, 1.40, 0.05, PAL.iron, 'metal');
        f.box(0, 6.85, 2.67, 1.34, 0.07, 0.05, PAL.iron, 'metal');
        f.box(0, 5.86, 2.68, 1.88, 0.14, 0.26, PAL.stoneLight, 'stone');
      }
      // Corbelled corner bartizan mini-turret on the sea-facing outer corner (y = 5.6..10.4m)
      const turX = bx + sx * 2.48;
      const turZ = gateZ + 2.48;
      k.cyl(turX, 6.0, turZ, 0.62, 0.24, 0.85, PAL.stoneWarm, 'stone', 10);
      k.cyl(turX, 7.4, turZ, 0.68, 0.68, 1.95, PAL.stone, 'stone', 12);
      k.cyl(turX, 9.2, turZ, 0.06, 0.78, 1.65, PAL.copper, 'roof', 10);

      // Steep ribbed verdigris-copper hipped bastion roof + brass weathervane finial
      pitchedRoof(k, bx, gateZ, 5.3, 5.3, 8.4, { peak: 4.1, overhang: 0.50, color: PAL.copper, hipped: true });
      k.cyl(bx, 12.95, gateZ, 0.05, 0.13, 1.15, PAL.brass, 'metal', 8);
      k.rod(bx - 0.55, 13.35, gateZ, bx + 0.55, 13.35, gateZ, 0.028, PAL.brass, 'metal', 4);

      // Tide-Gauge Obelisk at X = +-25.5, Z = 37.5 with carved stepped base & graduated tide marks
      const ox = sx * 25.5;
      const oz = 37.5;
      k.box(ox, 0.24, oz, 1.82, 0.48, 1.82, PAL.stonePlinth, 'stone');
      k.box(ox, 0.58, oz, 1.56, 0.22, 1.56, PAL.stoneLight, 'stone');
      k.box(ox, 2.38, oz, 1.22, 3.36, 1.22, PAL.stone, 'stone');
      k.cyl(ox, 5.15, oz, 0.30, 0.62, 2.45, PAL.stoneLight, 'stone', 4, PI * 0.25);
      k.cyl(ox, 6.62, oz, 0.02, 0.32, 0.68, PAL.brass, 'stone', 4, PI * 0.25);
      k.box(ox, 2.40, oz - 0.64, 0.44, 2.65, 0.06, PAL.stoneDark, 'stone');
      for (let ty = 1.2; ty <= 3.5; ty += 0.38) {
        k.box(ox, ty, oz - 0.67, 0.34, 0.05, 0.04, PAL.stoneLight, 'stone');
      }

      // Sculpted Capstan Winch Drum & Spyglass Pedestal at X = +-20.2, Z = 33.8
      const kx = sx * 20.2;
      const kz = 33.8;
      k.box(kx, 0.34, kz, 2.22, 0.68, 2.22, PAL.stonePlinth, 'stone');
      k.box(kx, 0.72, kz, 2.30, 0.10, 2.30, PAL.stoneLight, 'stone');
      k.cyl(kx, 0.98, kz, 0.62, 0.84, 0.46, PAL.stoneWarm, 'stone', 14);
      k.cyl(kx, 1.24, kz, 0.78, 0.74, 0.14, PAL.stoneLight, 'stone', 14);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        k.rod(kx, 1.08, kz, kx + Math.sin(a) * 0.94, 1.08, kz + Math.cos(a) * 0.94, 0.042, PAL.stoneDark, 'stone', 5);
      }
    }
  });

  k.withArt('vespera/landmark/bronze-sluice-portal', () => {
    // Twin Riveted-Bronze Hydraulic Hoist Pylons + Intermeshing Spoked Bevel Gears & Vertical Rack Shafts!
    for (const sx of [-1, 1]) {
      const px = sx * pylonX;
      k.box(px, 0.36, gateZ, 2.16, 0.72, 2.56, PAL.stonePlinth, 'stone');
      k.box(px, 5.2, gateZ, 1.96, 9.1, 2.36, PAL.iron, 'metal');
      k.box(px, 5.2, gateZ, 1.70, 8.6, 2.44, PAL.bronze, 'metal');
      // Raised horizontal riveted bronze straps & vertical toothed iron lifting rack shaft!
      for (let sy = 1.6; sy <= 9.0; sy += 1.48) {
        k.box(px, sy, gateZ, 2.04, 0.16, 2.52, PAL.ironMid, 'metal');
      }
      // Vertical toothed rack column rising up inner pylon face into the giant hoist gear
      const rackX = px - sx * 1.04;
      k.box(rackX, 4.9, gateZ + 0.65, 0.16, 8.2, 0.24, PAL.iron, 'metal');
      for (let ry = 1.1; ry <= 8.6; ry += 0.34) {
        k.box(rackX - sx * 0.08, ry, gateZ + 0.65, 0.10, 0.14, 0.26, PAL.bronzeBright, 'metal');
      }
      k.box(px, 9.95, gateZ, 2.32, 0.66, 2.72, PAL.stoneLight, 'stone');
      k.cyl(px, 10.72, gateZ, 0.30, 0.76, 1.05, PAL.copper, 'roof', 8);

      // Giant Sculpted Intermeshing Primary + Secondary Spoked Bronze Bevel Gears (y = 8.6m)
      const gearX = px - sx * 1.14;
      const rim = new T.TorusGeometry(1.30, 0.15, 10, 24);
      k.mesh(rim, gearX, 8.6, gateZ, 1, 1, 1, 0, HALF, 0, PAL.brass, 'metal');
      rim.dispose();
      const hub = new T.CylinderGeometry(0.40, 0.40, 0.34, 14);
      k.mesh(hub, gearX, 8.6, gateZ, 1, 1, 1, 0, 0, HALF, PAL.bronze, 'metal');
      hub.dispose();
      for (let t = 0; t < 16; t++) {
        const a = (t / 16) * TAU;
        k.box(gearX, 8.6 + Math.cos(a) * 1.48, gateZ + Math.sin(a) * 1.48, 0.22, 0.20, 0.16, PAL.bronzeBright, 'metal');
        if (t % 2 === 0) {
          k.rod(gearX, 8.6, gateZ, gearX, 8.6 + Math.cos(a) * 1.24, gateZ + Math.sin(a) * 1.24, 0.068, PAL.iron, 'metal', 6);
        }
      }
      // Intermeshing secondary pinion gear driving the vertical rack shaft
      const pinRim = new T.TorusGeometry(0.56, 0.09, 8, 16);
      k.mesh(pinRim, gearX, 7.15, gateZ + 1.05, 1, 1, 1, 0, HALF, 0, PAL.bronzeBright, 'metal');
      pinRim.dispose();
      for (let t = 0; t < 8; t++) {
        const a = (t / 8) * TAU;
        k.rod(gearX, 7.15, gateZ + 1.05, gearX, 7.15 + Math.cos(a) * 0.66, gateZ + 1.05 + Math.sin(a) * 0.66, 0.045, PAL.iron, 'metal', 4);
      }
    }

    // Monumental Overhead Riveted-Bronze Sluice Mechanism Bridge + Steel Catwalk Handrails!
    k.box(0, 7.82, gateZ, 20.6, 0.44, 2.5, PAL.iron, 'metal');
    k.box(0, 9.52, gateZ, 20.6, 0.42, 2.5, PAL.bronze, 'metal');
    // Overhead catwalk safety handrails along y = 9.7..10.65m
    for (const sz of [-1, 1]) {
      k.rod(-9.2, 10.60, gateZ + sz * 1.15, 9.2, 10.60, gateZ + sz * 1.15, 0.036, PAL.ironMid, 'metal', 5);
      k.rod(-9.2, 10.18, gateZ + sz * 1.15, 9.2, 10.18, gateZ + sz * 1.15, 0.026, PAL.iron, 'metal', 5);
      for (let rx = -8.4; rx <= 8.41; rx += 1.68) {
        k.rod(rx, 9.65, gateZ + sz * 1.15, rx, 10.62, gateZ + sz * 1.15, 0.032, PAL.iron, 'metal', 5);
      }
    }
    // Truss lattice web + riveted corner gusset plates across the 18m clear span
    for (let u = -8.4; u <= 8.41; u += 2.1) {
      for (const sz of [-1, 1]) {
        k.box(u, 8.68, gateZ + sz * 1.12, 0.24, 1.38, 0.24, PAL.iron, 'metal');
        if (u < 8.0) {
          k.rod(u, 8.0, gateZ + sz * 1.12, u + 2.1, 9.35, gateZ + sz * 1.12, 0.085, PAL.bronzeBright, 'metal', 6);
          k.rod(u + 2.1, 8.0, gateZ + sz * 1.12, u, 9.35, gateZ + sz * 1.12, 0.055, PAL.ironMid, 'metal', 5);
        }
      }
    }
    // Central gilded maritime crest frame + ornate hanging lantern cage (y = 6.9..9.8m)
    k.box(0, 8.75, gateZ, 3.25, 2.24, 2.76, PAL.bronze, 'metal');
    k.box(0, 8.75, gateZ, 2.62, 1.62, 2.86, PAL.iron, 'metal');
    k.cyl(0, 7.08, gateZ, 0.40, 0.28, 0.80, PAL.emissive, 'emissive', 8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      k.rod(Math.sin(a) * 0.30, 6.66, gateZ + Math.cos(a) * 0.30, Math.sin(a) * 0.42, 7.50, gateZ + Math.cos(a) * 0.42, 0.025, PAL.iron, 'metal', 4);
    }
    k.cyl(0, 7.58, gateZ, 0.14, 0.52, 0.38, PAL.copper, 'roof', 8);

    // Monumental Twin Angled Riveted-Bronze Sea-Lock Gate Leaves (height 9.5m!) with 3D rivet bosses & timber fenders!
    for (const sx of [-1, 1]) {
      const abX = sx * 9.2;
      k.box(abX, 4.75, 43.3, 2.6, 9.5, 1.6, PAL.stone, 'stone');
      k.box(abX, 0.36, 43.3, 2.84, 0.72, 1.84, PAL.stonePlinth, 'stone');
      rusticatedQuoins(k, abX, 43.3, 2.64, 1.64, 0.78, 9.35, 0.36, 0.52);
      k.box(abX, 9.64, 43.3, 2.92, 0.34, 1.92, PAL.stoneLight, 'stone');
      // Heavy coiled iron anchor chain resting on abutment plinth (strictly <= 0.75m!)
      const ch = new T.TorusGeometry(0.42, 0.075, 8, 18);
      k.mesh(ch, sx * 10.9, 0.12, 42.3, 1, 1, 1, HALF, 0, 0, PAL.iron, 'metal');
      k.mesh(ch, sx * 10.9, 0.24, 42.3, 0.82, 0.82, 0.82, HALF, 0, 0, PAL.ironMid, 'metal');
      ch.dispose();

      // Angled 5.2m wide × 9.5m tall riveted-bronze mitered lock gate leaf
      const yaw = sx * 0.42;
      const leaf = frontage(k, sx * 7.8, 43.5, yaw);
      const uDir = -sx;
      leaf.box(uDir * 2.55, 4.4, 0.75, 5.1, 9.6, 0.56, PAL.bronze, 'metal');
      for (const gy of [0.4, 2.2, 4.0, 5.8, 7.6, 9.0]) {
        leaf.box(uDir * 2.55, gy, 0.75, 5.24, 0.30, 0.74, PAL.iron, 'metal');
        // Raised 3D brass rivet bosses across every girder!
        for (let rv = 0.5; rv <= 4.6; rv += 0.68) {
          leaf.ball(uDir * rv, gy, 1.14, 0.055, 0.055, 0.04, PAL.brass, 'metal', 0);
          leaf.ball(uDir * rv, gy, 0.36, 0.055, 0.055, 0.04, PAL.brass, 'metal', 0);
        }
      }
      for (let rx = 0.6; rx <= 4.6; rx += 1.0) {
        leaf.box(uDir * rx, 4.4, 0.75, 0.20, 9.4, 0.68, PAL.ironMid, 'metal');
      }
      leaf.rod(uDir * 0.3, 0.5, 1.10, uDir * 4.8, 8.9, 1.10, 0.12, PAL.brass, 'metal', 6);
      leaf.rod(uDir * 0.3, 0.5, 0.40, uDir * 4.8, 8.9, 0.40, 0.12, PAL.brass, 'metal', 6);
      // Top lock-gate walkway grating & iron railing (y = 9.2..10.1m)
      leaf.box(uDir * 2.55, 9.32, 0.75, 5.05, 0.14, 0.88, PAL.ironMid, 'metal');
      leaf.rod(uDir * 0.2, 10.05, 1.12, uDir * 4.9, 10.05, 1.12, 0.032, PAL.iron, 'metal', 5);
      // Heavy bronze hinge pintle column & bolted timber harbor fender pilings flanking sea-lock mouth
      k.cyl(sx * 7.85, 4.6, 43.65, 0.38, 0.44, 9.7, PAL.iron, 'metal', 12);
      timberDockFender(k, sx * 12.2, 44.35, 0, 4.4, 'stone', 'metal');
    }

    // Panoramic Granite & Timber Seawall Promenade (Z = 43.6 coping, timber boardwalk Z in [38.8, 42.6])
    k.box(0, -0.55, 43.75, 105.0, 2.2, 1.1, PAL.stonePlinth, 'stone');
    k.box(0, 0.46, 43.6, 104.0, 0.92, 0.72, PAL.stone, 'stone');
    k.box(0, 0.92, 43.6, 104.2, 0.14, 0.88, PAL.stoneLight, 'stone');
    // Coiled-rope maritime bollards + sagging harbor chains & street drain grates along South Promenade!
    for (let bx = -44; bx <= 44; bx += 8) {
      if (Math.abs(bx) < 12) continue;
      coiledRopeBollard(k, bx, 42.65, 0, Math.abs(bx) < 18 ? 'metal' : 'stone');
    }
    quayChainSpan(k, -7.2, 42.85, 7.2, 42.85, 0, 5, 'metal');
    for (const dx of [-17.5, -5.5, 5.5, 17.5]) {
      drainGrate(k, dx, 37.8, HALF, 'metal');
    }
    // Warm continuous timber seawall boardwalk deck + granite runner ties
    k.box(0, 0.015, 40.7, 98.0, 0.03, 3.4, PAL.wood, 'wood');
    for (let px = -46; px <= 46; px += 4.0) {
      k.box(px, 0.032, 40.7, 0.14, 0.014, 3.36, PAL.paveBorder, 'pave');
    }
  });
}
