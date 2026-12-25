import * as T from 'three';
import { random } from './world-kit.js';
import { frontage } from './facades.js';
import {
  PAL,
  archSpan,
  dressedBuilding,
  pitchedRoof,
  rusticatedQuoins,
  solidBlock,
  steppedRamp,
} from './vespera-landmarks.js';
import {
  barrelCluster,
  cafeBistroSet,
  canalSkiff,
  catenaryLightString,
  coiledRopeBollard,
  drainGrate,
  marketStallRich,
  ornateStreetLamp,
  quayChainSpan,
  richCypressTree,
  richOliveTree,
  sculptedFountain3Tier,
  slattedCrate,
  terracottaPlanterRich,
  timberDockFender,
  turnedBalusterRail,
  wallBracketLamp,
} from './vespera-props.js';

const PI = Math.PI;
const TAU = PI * 2;
const HALF = PI * 0.5;

// Recessed canal basin Z spans (X in [-6.8, 6.8]).
// Leaves 5 generous walkable y=0 stone lock-deck bridges at:
//   Z in [-43, -33], [-22.5, -13.5], [-5.5, 5.5], [13.5, 21.5], [31.5, 43.2].
export const CANAL_BASINS = [
  { id: 'north-reach', z0: -33.0, z1: -22.5 },
  { id: 'clock-reach', z0: -13.5, z1: -5.5 },
  { id: 'viaduct-reach', z0: 5.5, z1: 13.5 },
  { id: 'sluice-forebay', z0: 21.5, z1: 31.5 },
];

// Raised curved striped fabric market awning with scalloped valance & scrolled iron brackets (strictly y >= 2.85m).
function marketAwning(k, x, z, yaw, width, reach = 2.2, mountY = 3.55, drop = 0.54, colA = PAL.fabricTerra, colB = PAL.fabricLinen) {
  const f = frontage(k, x, z, yaw);
  const stripes = Math.max(5, Math.round(width / 0.58));
  const sw = width / stripes;
  for (let i = 0; i < stripes; i++) {
    const u = (i + 0.5 - stripes * 0.5) * sw;
    const pts = [];
    const idx = [];
    for (let j = 0; j <= 5; j++) {
      const t = j / 5;
      const sag = -Math.sin(t * PI) * 0.10;
      const y = mountY - t * drop + sag;
      const v = 0.08 + t * reach;
      pts.push([u - sw * 0.5, y, v], [u + sw * 0.5, y, v]);
    }
    for (let j = 0; j < 5; j++) {
      const a = j * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3, a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3));
    g.setIndex(idx);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    g.dispose();
    const col = i % 2 ? colB : colA;
    f.geo(flat, 0, 0, 0, col, 'fabric');
    flat.dispose();
    // Hanging scalloped valance flap along front awning eave
    f.box(u, mountY - drop - 0.11, 0.08 + reach, sw - 0.02, 0.22, 0.028, col, 'fabric');
  }
  for (const s of [-1, 0, 1]) {
    const bu = s * width * 0.46;
    f.rod(bu, mountY - drop - 0.02, 0.08 + reach, bu, mountY - 0.04, 0.08, 0.030, PAL.iron, 'metal', 5);
    f.rod(bu, mountY - drop - 0.42, 0.08, bu, mountY - drop - 0.02, 0.08 + reach, 0.026, PAL.iron, 'metal', 5);
  }
  f.rod(-width * 0.5, mountY - drop, 0.08 + reach, width * 0.5, mountY - drop, 0.08 + reach, 0.034, PAL.iron, 'metal', 6);
}

// ============================================================================
// LANDMARK 3: 沉锚干船坞与蒸汽巨型龙门吊 · IRONCLAD DRYDOCK & STEAM GANTRY CRANE
// Curved clinker-planked 2-masted Exploration Schooner (stern cabin windows, ship's wheel,
// furled cream sails, shroud ratlines, drydock shoring timbers) + detailed 26.7m Gantry Crane!
// ============================================================================
export function buildIroncladDrydock(k, draw = true) {
  const sx = -33.0;
  const sz = 16.5;

  // 1. Exact collision blocks (unchanged walkability & layout parity!)
  const hullY = 2.6;
  solidBlock(k, sx, sz, 5.4, 13.4, hullY, 0, 'wood');
  solidBlock(k, sx, sz - 4.9, 5.0, 3.6, 3.1, hullY, 'wood');
  solidBlock(k, sx, sz - 0.4, 0.76, 0.76, 14.5, hullY, 'wood');

  const eastCatX = -28.4;
  const eastCatY = 1.6;
  solidBlock(k, eastCatX, sz, 2.6, 12.0, eastCatY, 0, 'wood');
  steppedRamp(k, eastCatX, sz - 9.75, 0, 1, 2.4, 3, 1.25, eastCatY, { bodyCol: PAL.woodDark, treadCol: PAL.woodLight, trimCol: PAL.wood, matKey: 'wood', surface: 'wood', sideWalls: false }, draw);
  steppedRamp(k, eastCatX, sz + 9.75, 0, -1, 2.4, 3, 1.25, eastCatY, { bodyCol: PAL.woodDark, treadCol: PAL.woodLight, trimCol: PAL.wood, matKey: 'wood', surface: 'wood', sideWalls: false }, draw);
  solidBlock(k, -30.0, sz + 0.5, 1.3, 3.0, 2.1, 0, 'wood');

  const westCatX = -37.8;
  const westCatY = 3.0;
  solidBlock(k, westCatX, sz, 2.6, 9.0, westCatY, 0, 'wood');
  steppedRamp(k, westCatX, sz - 12.0, 0, 1, 2.4, 6, 1.25, westCatY, { bodyCol: PAL.woodDark, treadCol: PAL.woodLight, trimCol: PAL.wood, matKey: 'wood', surface: 'wood', sideWalls: false }, draw);
  solidBlock(k, -36.1, sz + 1.0, 1.1, 2.8, 2.6, 0, 'wood');

  const craneLegs = [
    [-41.8, 10.5], [-41.8, 22.5],
    [-24.2, 10.5], [-24.2, 22.5],
  ];
  for (const [lx, lz] of craneLegs) solidBlock(k, lx, lz, 1.8, 1.8, 21.5, 0, 'metal');

  // Adjacent West Sector Architecture (preserves lookdev plaster & wood probes!)
  dressedBuilding(k, -44.2, -15.5, 9.6, 12.0, 9.6, {
    wall: PAL.plasterCream,
    roofCol: PAL.copper,
    roofPeak: 2.8,
    hipped: false,
    woodDoorFace: 'E',
    chimney: true,
  }, draw);

  dressedBuilding(k, -19.2, -15.5, 8.2, 7.6, 7.6, {
    wall: PAL.stoneWarm,
    wallKey: 'stone',
    roofCol: PAL.terraDark,
    roofPeak: 2.1,
    balconyFace: 'E',
    portalFace: 'W',
  }, draw);

  dressedBuilding(k, -43.5, 32.5, 9.2, 6.8, 8.4, {
    wall: PAL.plasterSlate,
    roofCol: PAL.copperDark,
    roofPeak: 2.4,
    balconyFace: 'N',
    portalFace: 'E',
  }, draw);

  if (!draw) return;

  k.withArt('vespera/district/drydock-schooner', () => {
    // Stepped stone drydock slipway cradle, oak keel blocks & angled shoring props
    k.box(sx, 0.14, sz, 7.0, 0.28, 16.0, PAL.stonePlinth, 'stone');
    k.box(sx, 0.30, sz, 5.8, 0.12, 14.8, PAL.stoneLight, 'stone');
    for (let kz = sz - 6.4; kz <= sz + 6.41; kz += 1.6) {
      k.box(sx, 0.42, kz, 3.8, 0.36, 0.56, PAL.woodDark, 'wood');
      k.box(sx, 0.28, kz, 4.4, 0.18, 0.72, PAL.stoneDark, 'stone');
      // Diagonal drydock shoring timbers wedging the hull flanks (strictly below y = 1.6m tucked into catwalk!)
      for (const side of [-1, 1]) {
        k.rod(sx + side * 3.1, 0.18, kz, sx + side * 2.42, 1.35, kz, 0.085, PAL.wood, 'wood', 6);
      }
    }

    // High-resolution 15-station lofted curved exploration schooner hull (bow pointing South +Z!)
    const sections = [
      [-7.4, 1.88, 0.78, 3.46], [-6.5, 2.28, 0.52, 3.38], [-5.2, 2.58, 0.34, 3.24],
      [-3.8, 2.74, 0.26, 2.96], [-2.2, 2.82, 0.22, 2.82], [-0.6, 2.85, 0.20, 2.78],
      [1.0, 2.80, 0.22, 2.80],  [2.6, 2.66, 0.26, 2.86],  [4.0, 2.40, 0.34, 2.98],
      [5.2, 2.02, 0.46, 3.12],  [6.2, 1.54, 0.64, 3.28],  [7.1, 1.02, 0.88, 3.44],
      [7.8, 0.54, 1.18, 3.60],  [8.3, 0.20, 1.52, 3.74],  [8.6, 0.05, 1.88, 3.86],
    ];
    const buildHullBand = (t0, t1, color, key, flare = 1.0) => {
      const pos = [];
      const idx = [];
      const subSteps = 4;
      for (const side of [-1, 1]) {
        const base = pos.length / 3;
        for (let i = 0; i < sections.length; i++) {
          const [dz, bw, ky, gy] = sections[i];
          for (let j = 0; j <= subSteps; j++) {
            const t = t0 + (t1 - t0) * (j / subSteps);
            const bulge = (Math.sin(t * PI * 0.78) * 0.28 + 0.72 * Math.pow(t, 0.38)) * flare;
            const x = side * bw * bulge;
            const y = ky + (gy - ky) * t;
            pos.push(x, y, dz);
          }
        }
        const stride = subSteps + 1;
        for (let i = 0; i < sections.length - 1; i++) {
          for (let j = 0; j < subSteps; j++) {
            const a = base + i * stride + j;
            const b = a + 1;
            const c = a + stride;
            const d = c + 1;
            if (side > 0) idx.push(a, c, d, a, d, b);
            else idx.push(a, d, c, a, b, d);
          }
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      g.dispose();
      k.mesh(flat, sx, 0, sz, 1, 1, 1, 0, 0, 0, color, key);
      flat.dispose();
    };
    buildHullBand(0.00, 0.36, 0x4d3a2c, 'wood', 0.99);     // Dark copper-sheathed/tarred lower hull
    buildHullBand(0.36, 0.62, PAL.wood, 'wood', 1.00);     // Clinker-planked seasoned oak bilge
    buildHullBand(0.62, 0.84, PAL.iron, 'metal', 1.015);   // Riveted ironclad waist strake
    buildHullBand(0.84, 1.00, PAL.woodLight, 'wood', 1.00);// Curved oak gunwale bulwark

    // Heavy curved timber keel, cutwater stempost & sweeping rub-rail wales following hull sheer
    k.box(sx, 0.26, sz + 0.2, 0.38, 0.44, 14.8, PAL.woodDark, 'wood');
    for (const side of [-1, 1]) {
      for (let i = 0; i < sections.length - 1; i++) {
        const [z0, w0, , y0] = sections[i];
        const [z1, w1, , y1] = sections[i + 1];
        k.rod(sx + side * w0 * 1.01, y0, sz + z0, sx + side * w1 * 1.01, y1, sz + z1, 0.08, PAL.woodLight, 'wood', 6);
        k.rod(sx + side * w0 * 1.02, y0 - 0.45, sz + z0, sx + side * w1 * 1.02, y1 - 0.45, sz + z1, 0.06, PAL.bronze, 'metal', 5);
        // Sculpted wooden bulwark stanchions along gunwale rail (above walkable deck y = 2.6..3.3m)
        if (i > 1 && i < sections.length - 2 && i % 2 === 0) {
          k.rod(sx + side * (w0 - 0.14), hullY, sz + z0, sx + side * (w0 - 0.06), y0 + 0.34, sz + z0, 0.045, PAL.woodDark, 'wood', 5);
        }
      }
      // Bolted brass portholes with torus bezel & amber glass lining the ironclad waist strake!
      const portRing = new T.TorusGeometry(0.19, 0.038, 8, 16);
      for (let pz = sz - 4.4; pz <= sz + 4.41; pz += 1.75) {
        k.mesh(portRing, sx + side * 2.82, 2.02, pz, 1, 1, 1, 0, HALF, 0, PAL.brass, 'metal');
        k.cyl(sx + side * 2.78, 2.02, pz, 0.16, 0.16, 0.08, PAL.glassAmber, 'glass', 10, 0);
      }
      portRing.dispose();
    }

    // Ornate Carved Stern Transom with Mullioned Captain's Cabin Windows & Stern Brass Lantern (North end Z = sz - 7.35)
    const sternZ = sz - 7.35;
    k.box(sx, 2.08, sternZ, 3.85, 2.75, 0.34, PAL.woodDark, 'wood');
    k.box(sx, 3.48, sternZ, 4.10, 0.20, 0.46, PAL.brass, 'metal');
    for (let u = -1.2; u <= 1.21; u += 0.80) {
      k.box(sx + u, 2.68, sternZ - 0.18, 0.56, 0.78, 0.08, PAL.brass, 'metal');
      k.box(sx + u, 2.68, sternZ - 0.22, 0.44, 0.66, 0.04, PAL.glassAmber, 'glass');
      k.box(sx + u, 2.68, sternZ - 0.24, 0.04, 0.66, 0.03, PAL.iron, 'metal');
    }
    // Ornate stern brass gallery lantern mounted at stern crest (y = 3.92m)
    k.cyl(sx, 3.92, sternZ - 0.24, 0.18, 0.13, 0.42, PAL.emissive, 'metal', 6);
    k.cyl(sx, 4.20, sternZ - 0.24, 0.04, 0.24, 0.20, PAL.copper, 'metal', 6);

    // Individual Oak Deck Planking, Grated Cargo Hatch, Raised Quarterdeck, Ship's Wheel & Brass Binnacle!
    for (let px = -2.25; px <= 2.26; px += 0.45) {
      k.box(sx + px, hullY - 0.12, sz, 0.41, 0.24, 13.0, Math.abs(px) % 0.9 < 0.4 ? PAL.woodLight : PAL.wood, 'wood');
    }
    // Slatted main cargo hatch frame (flush at y = 2.60..2.74m)
    k.box(sx, hullY + 0.06, sz + 2.4, 2.2, 0.16, 2.6, PAL.woodDark, 'wood');
    for (let gx = -0.8; gx <= 0.81; gx += 0.32) {
      k.box(sx + gx, hullY + 0.15, sz + 2.4, 0.08, 0.04, 2.35, PAL.woodLight, 'wood');
    }
    // Quarterdeck & Hand-Turned 8-Spoke Oak Ship's Wheel + Brass Compass Binnacle!
    k.box(sx, 2.86, sz - 4.9, 4.9, 0.48, 3.5, PAL.wood, 'wood');
    const wheelZ = sz - 5.2;
    k.box(sx, 3.52, wheelZ - 0.22, 0.34, 0.86, 0.34, PAL.woodDark, 'wood');
    const helmRim = new T.TorusGeometry(0.48, 0.042, 8, 20);
    k.mesh(helmRim, sx, 3.88, wheelZ, 1, 1, 1, 0, 0, 0, PAL.woodLight, 'wood');
    helmRim.dispose();
    for (let sp = 0; sp < 8; sp++) {
      const a = (sp / 8) * TAU;
      k.rod(sx, 3.88, wheelZ, sx + Math.cos(a) * 0.62, 3.88 + Math.sin(a) * 0.62, wheelZ, 0.022, PAL.wood, 'wood', 5);
    }
    // Polished brass compass binnacle in front of wheel
    k.cyl(sx, 3.52, wheelZ + 0.72, 0.18, 0.24, 0.82, PAL.woodDark, 'wood', 10);
    k.sphere(sx, 3.98, wheelZ + 0.72, 0.20, 0.22, 0.20, PAL.brass, 'metal', 1);
    // Deck barrels & coiled anchor ropes on bow deck
    barrelCluster(k, sx - 1.65, sz + 4.4, hullY, 0.4, 2, 'wood');
    const bowCoil = new T.TorusGeometry(0.34, 0.06, 7, 16);
    k.mesh(bowCoil, sx + 1.4, hullY + 0.08, sz + 4.6, 1, 1, 1, HALF, 0, 0, PAL.paveBorder, 'wood');
    bowCoil.dispose();

    // Sweeping Bowsprit + Jib-Boom + Twin Tapered Masts + Crow's Nests + Furled Cream Sails + Shroud Ratlines!
    k.rod(sx, 3.55, sz + 7.6, sx, 5.45, sz + 12.6, 0.17, PAL.woodLight, 'wood', 10);
    k.rod(sx, 2.35, sz + 8.1, sx, 5.30, sz + 12.2, 0.045, PAL.iron, 'metal', 5);
    // Furled cream jib sail bundled along bowsprit (matte linen cream in 'stone' batch -> saves 4 fabric batches!)
    k.rod(sx, 4.35, sz + 8.8, sx, 5.35, sz + 11.6, 0.24, PAL.fabricLinen, 'stone', 8);

    // Mainmast (16.2m) & Foremast (12.6m) with slatted crow's nests, yardarms, furled cream canvas sails & ratlines!
    const masts = [
      { mz: sz - 0.8, topY: 16.2, nestY: 11.8, yards: [[10.2, 4.6], [13.4, 3.2]] },
      { mz: sz + 3.2, topY: 12.6, nestY: 9.2, yards: [[7.8, 3.4], [10.6, 2.3]] },
    ];
    for (const m of masts) {
      k.cyl(sx, (hullY + m.topY) * 0.5, m.mz, 0.18, 0.36, m.topY - hullY, PAL.wood, 'wood', 12);
      // Slatted circular timber & iron crow's nest
      k.cyl(sx, m.nestY, m.mz, 0.98, 0.78, 0.76, PAL.woodDark, 'wood', 12);
      const nestRim = new T.TorusGeometry(0.98, 0.055, 7, 18);
      k.mesh(nestRim, sx, m.nestY + 0.38, m.mz, 1, 1, 1, HALF, 0, 0, PAL.iron, 'metal');
      nestRim.dispose();
      // Tapered yardarms + curved furled cream canvas sails lashed with bronze/rope reefing bands!
      for (const [yy, ySpan] of m.yards) {
        k.rod(sx - ySpan, yy, m.mz + 0.24, sx + ySpan, yy, m.mz + 0.24, 0.10, PAL.woodLight, 'wood', 8);
        const sailSegs = 8;
        for (let s = 0; s < sailSegs; s++) {
          const t0 = s / sailSegs, t1 = (s + 1) / sailSegs;
          const x0 = sx - ySpan * 0.88 + t0 * ySpan * 1.76;
          const x1 = sx - ySpan * 0.88 + t1 * ySpan * 1.76;
          const droop0 = Math.sin(t0 * PI) * 0.38;
          const droop1 = Math.sin(t1 * PI) * 0.38;
          k.rod(x0, yy - 0.22 - droop0, m.mz + 0.32, x1, yy - 0.22 - droop1, m.mz + 0.32, 0.26 + Math.sin((t0 + t1) * 0.5 * PI) * 0.12, PAL.fabricLinen, 'stone', 8);
        }
        // Yardarm lift stays
        for (const side of [-1, 1]) {
          k.rod(sx + side * ySpan * 0.82, yy, m.mz + 0.24, sx, yy + 2.1, m.mz, 0.022, PAL.iron, 'metal', 4);
        }
      }
      // Wire shroud ladders + horizontal ratline rungs climbing to crow's nest!
      for (const side of [-1, 1]) {
        const bx = sx + side * 2.55;
        const tx = sx + side * 0.28;
        k.rod(bx, 3.0, m.mz - 1.1, tx, m.nestY - 0.2, m.mz, 0.032, PAL.iron, 'metal', 5);
        k.rod(bx, 3.0, m.mz + 1.1, tx, m.nestY - 0.2, m.mz, 0.032, PAL.iron, 'metal', 5);
        for (let r = 1; r <= 8; r++) {
          const f = r / 9;
          const rx = bx + (tx - bx) * f;
          const ry = 3.0 + (m.nestY - 3.2) * f;
          const halfZ = 1.1 * (1 - f);
          k.rod(rx, ry, m.mz - halfZ, rx, ry, m.mz + halfZ, 0.015, PAL.ironMid, 'metal', 4);
        }
      }
    }
    // Forestay & mast-to-mast triatic stay rigging
    k.rod(sx, 15.4, sz - 0.8, sx, 12.1, sz + 3.2, 0.028, PAL.iron, 'metal', 4);
    k.rod(sx, 12.0, sz + 3.2, sx, 5.2, sz + 11.8, 0.032, PAL.iron, 'metal', 4);

    // East Scaffolding Catwalk (y = 1.60m) & West Upper Inspection Catwalk (y = 3.00m) + Boarding Gangways
    const drawCatwalk = (cx, cz, w, d, y) => {
      k.box(cx, y * 0.5 - 0.06, cz, w - 0.18, y - 0.12, d - 0.18, PAL.woodDark, 'wood');
      k.box(cx, y - 0.07, cz, w, 0.14, d, PAL.woodLight, 'wood');
      for (const sx2 of [-1, 1]) {
        for (let pz = cz - d * 0.46; pz <= cz + d * 0.47; pz += 1.9) {
          k.box(cx + sx2 * (w * 0.5 - 0.12), y * 0.5, pz, 0.20, y, 0.20, PAL.iron, 'metal');
        }
      }
      // Diagonal timber scaffolding X-braces flush on outer face
      k.rod(cx - w * 0.46, 0.2, cz - d * 0.42, cx - w * 0.46, y - 0.1, cz + d * 0.42, 0.055, PAL.wood, 'wood', 5);
    };
    drawCatwalk(eastCatX, sz, 2.6, 12.0, eastCatY);
    drawCatwalk(westCatX, sz, 2.6, 9.0, westCatY);
    k.box(-30.0, 1.05, sz + 0.5, 1.3, 2.1, 3.0, PAL.wood, 'wood');
    k.box(-30.0, 2.06, sz + 0.5, 1.36, 0.08, 3.04, PAL.woodLight, 'wood');
    k.box(-36.1, 1.30, sz + 1.0, 1.1, 2.6, 2.8, PAL.wood, 'wood');
    k.box(-36.1, 2.56, sz + 1.0, 1.16, 0.08, 2.84, PAL.woodLight, 'wood');
  });

  k.withArt('vespera/landmark/steam-gantry-crane', () => {
    // Ground crane iron tracks with timber sleeper ties
    for (const rx of [-41.8, -24.2]) {
      k.box(rx, 0.04, sz, 0.24, 0.08, 23.0, PAL.iron, 'metal');
      k.box(rx, 0.015, sz, 0.72, 0.03, 23.4, PAL.stonePlinth, 'stone');
      for (let tz = sz - 11.0; tz <= sz + 11.01; tz += 1.0) {
        k.box(rx, 0.025, tz, 1.15, 0.04, 0.22, PAL.woodDark, 'wood');
      }
    }
    // 4 Massive Portal Legs rising to y = 21.6m with bogie wheel trucks & riveted steel gusset plates!
    for (const [lx, lz] of craneLegs) {
      k.box(lx, 1.45, lz, 1.80, 2.90, 1.80, PAL.iron, 'metal');
      k.box(lx, 0.34, lz, 1.98, 0.68, 1.98, PAL.stonePlinth, 'stone');
      // Bogie rail wheels tucked under crane leg plinth
      for (const wz of [-0.62, 0.62]) {
        const wh = new T.CylinderGeometry(0.28, 0.28, 0.24, 12);
        k.mesh(wh, lx, 0.28, lz + wz, 1, 1, 1, 0, 0, HALF, PAL.bronze, 'metal');
        wh.dispose();
      }
      k.box(lx, 2.95, lz, 1.94, 0.24, 1.94, PAL.bronze, 'metal');
      for (const cx2 of [-0.62, 0.62]) {
        for (const cz2 of [-0.62, 0.62]) {
          k.rod(lx + cx2, 3.0, lz + cz2, lx + cx2 * 0.72, 21.6, lz + cz2 * 0.72, 0.14, PAL.vermilion, 'metal', 6);
        }
      }
      for (let tier = 0; tier < 6; tier++) {
        const y0 = 3.4 + tier * 3.0;
        const y1 = y0 + 3.0;
        const r0 = 0.62 * (1 - tier * 0.045);
        const r1 = 0.62 * (1 - (tier + 1) * 0.045);
        k.box(lx, y1, lz, r1 * 2.3, 0.22, r1 * 2.3, PAL.ironMid, 'metal');
        for (const s of [-1, 1]) {
          k.rod(lx - r0, y0, lz + s * r0, lx + r1, y1, lz + s * r1, 0.075, PAL.vermilionDark, 'metal', 5);
          k.rod(lx + r0, y0, lz + s * r0, lx - r1, y1, lz + s * r1, 0.075, PAL.vermilionDark, 'metal', 5);
          k.rod(lx + s * r0, y0, lz - r0, lx + s * r1, y1, lz + r1, 0.075, PAL.vermilionDark, 'metal', 5);
        }
      }
    }
    // Side portal tie-girders + corner knee gussets
    for (const rx of [-41.8, -24.2]) {
      k.box(rx, 12.4, sz, 1.08, 0.70, 12.4, PAL.vermilion, 'metal');
      k.box(rx, 21.4, sz, 1.28, 0.96, 13.2, PAL.iron, 'metal');
      k.rod(rx, 12.6, 10.6, rx, 21.2, 16.5, 0.14, PAL.vermilionDark, 'metal', 6);
      k.rod(rx, 12.6, 22.4, rx, 21.2, 16.5, 0.14, PAL.vermilionDark, 'metal', 6);
    }

    // 28.6m Cantilevered Horizontal Lattice Bridge Truss + Top Catwalk Handrails!
    for (const bz of [13.2, 19.8]) {
      k.box(-32.8, 21.75, bz, 28.6, 0.44, 0.48, PAL.vermilion, 'metal');
      k.box(-32.8, 24.15, bz, 26.2, 0.40, 0.44, PAL.vermilion, 'metal');
      // Safety catwalk handrails crowning the gantry bridge (y = 24.3..25.35m)
      k.rod(-45.2, 25.32, bz, -20.4, 25.32, bz, 0.036, PAL.ironMid, 'metal', 5);
      k.rod(-45.2, 24.82, bz, -20.4, 24.82, bz, 0.024, PAL.iron, 'metal', 4);
      for (let gx = -45.6; gx <= -20.0; gx += 3.2) {
        k.box(gx, 22.95, bz, 0.26, 2.4, 0.26, PAL.iron, 'metal');
        k.rod(gx, 24.3, bz, gx, 25.34, bz, 0.032, PAL.iron, 'metal', 5);
        if (gx < -20.5) {
          k.rod(gx, 21.8, bz, gx + 3.2, 24.1, bz, 0.10, PAL.vermilionDark, 'metal', 5);
          k.rod(gx + 3.2, 21.8, bz, gx, 24.1, bz, 0.10, PAL.vermilionDark, 'metal', 5);
        }
      }
    }
    k.box(-32.8, 21.65, sz, 28.0, 0.24, 6.8, PAL.ironMid, 'metal');
    k.box(-32.8, 24.25, sz, 25.8, 0.22, 6.6, PAL.iron, 'metal');

    // Glazed Operator Cabin suspended at East bridge shoulder (X = -25.4, y = 18.6..21.4m)
    k.box(-25.4, 20.0, sz, 3.2, 2.8, 3.6, PAL.vermilion, 'metal');
    k.box(-25.4, 20.2, sz, 3.28, 1.35, 3.68, PAL.glassAmber, 'glass');
    for (const mz of [-1.0, 0, 1.0]) k.box(-25.4, 20.2, sz + mz, 3.34, 1.40, 0.08, PAL.iron, 'metal');
    k.box(-25.4, 18.65, sz, 3.48, 0.26, 3.88, PAL.iron, 'metal');

    // Rooftop Brass Steam Winch Boiler, Spoked Pulley Sheaves & Smokestack peaking at y = 26.7m!
    k.box(-33.0, 25.1, sz, 5.4, 1.8, 4.4, PAL.iron, 'metal');
    k.box(-33.0, 26.05, sz, 5.8, 0.24, 4.8, PAL.copper, 'roof');
    // Horizontal riveted brass steam boiler cylinder + brass feed pipe
    const boiler = new T.CylinderGeometry(0.76, 0.76, 3.2, 16);
    k.mesh(boiler, -31.2, 25.3, sz + 0.9, 1, 1, 1, 0, 0, HALF, PAL.bronze, 'metal');
    boiler.dispose();
    k.cyl(-34.6, 25.4, sz - 1.2, 0.34, 0.42, 2.4, PAL.ironMid, 'metal', 12);
    k.cyl(-34.6, 26.6, sz - 1.2, 0.44, 0.36, 0.24, PAL.brass, 'metal', 12);

    // Traveling Trolley Carriage, Spoked Iron Pulley Sheaves & Slatted Banded Cargo Crate hovering at y = 10.6m!
    const crateY = 10.6;
    const sheave = new T.TorusGeometry(0.54, 0.09, 8, 18);
    for (const dz of [-0.9, 0.9]) {
      k.mesh(sheave, sx, 21.1, sz + dz, 1, 1, 1, 0, 0, 0, PAL.bronzeBright, 'metal');
      for (const dx of [-1.15, 1.15]) {
        k.rod(sx + dx, 21.4, sz + dz, sx + dx, crateY + 1.1, sz + dz, 0.045, PAL.iron, 'metal', 5);
      }
    }
    sheave.dispose();
    k.box(sx, crateY + 1.18, sz, 2.85, 0.26, 2.25, PAL.iron, 'metal');
    slattedCrate(k, sx, crateY - 1.0, sz, 0, 2.55, 2.05, 1.92, 912);
    for (const by of [crateY - 0.65, crateY + 0.65]) {
      k.box(sx, by, sz, 2.66, 0.14, 2.04, PAL.bronze, 'metal');
    }

    // West Quay Foundry tall industrial brick-and-iron chimney (y = 14.8m) + iron hoops
    k.cyl(-21.8, 10.8, -17.6, 0.54, 0.88, 7.6, PAL.terraDark, 'roof', 12);
    for (const cy of [9.0, 11.4, 13.6]) {
      const ch = new T.TorusGeometry(0.76 - (cy - 9) * 0.04, 0.05, 6, 14);
      k.mesh(ch, -21.8, cy, -17.6, 1, 1, 1, HALF, 0, 0, PAL.iron, 'metal');
      ch.dispose();
    }
    k.cyl(-21.8, 14.65, -17.6, 0.68, 0.62, 0.38, PAL.iron, 'metal', 12);

    // Drydock quayside maritime props (all <= 0.85m or wall-mounted >= 3.2m!)
    coiledRopeBollard(k, -23.0, 26.8, 0, 'metal');
    coiledRopeBollard(k, -38.8, 26.8, 0, 'metal');
    barrelCluster(k, -25.8, 6.2, 0, 0.5, 3, 'wood');
    drainGrate(k, -26.0, 28.8, 0, 'metal');
    wallBracketLamp(k, -39.4, 3.65, -12.2, HALF);
    wallBracketLamp(k, -15.1, 3.55, -15.5, HALF);
  });
}

// ============================================================================
// LANDMARK 4: 阶梯琥珀市集与琉璃拱廊 · TERRACED AMBER BAZAAR & GLASS-VAULTED ARCADE
// Victorian iron filigree vault, hanging brass chandeliers, catenary festival bulb strings,
// richly stocked market stalls, 3-tier sculpted Cistern Fountain, olive trees & café sets!
// ============================================================================
export function buildAmberBazaar(k, draw = true) {
  const ax = 32.0;
  const az = 15.0;
  const pierZs = [7.6, 11.3, 15.0, 18.7, 22.4];

  // 1. Collision blocks (unchanged layout parity!)
  for (const pz of pierZs) {
    solidBlock(k, 25.0, pz, 1.4, 1.4, 6.0, 0);
    solidBlock(k, 39.0, pz, 1.4, 1.4, 6.0, 0);
  }
  solidBlock(k, 25.0, az, 1.6, 16.4, 5.8, 4.5);
  solidBlock(k, 39.0, az, 1.6, 16.4, 5.8, 4.5);

  const eastTerrY = 1.6;
  solidBlock(k, 46.3, az, 6.2, 10.4, eastTerrY, 0);
  steppedRamp(k, 46.3, 6.05, 0, 1, 3.4, 3, 1.25, eastTerrY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);
  steppedRamp(k, 46.3, 23.95, 0, -1, 3.4, 3, 1.25, eastTerrY, { bodyCol: PAL.stone, treadCol: PAL.paveC }, draw);
  for (const sz of [-1, 1]) solidBlock(k, 43.38, az + sz * 3.4, 0.36, 3.0, eastTerrY + 0.96, eastTerrY);

  solidBlock(k, 17.2, az, 4.8, 8.0, eastTerrY, 0);
  steppedRamp(k, 17.2, 7.25, 0, 1, 3.0, 3, 1.25, eastTerrY, { bodyCol: PAL.stoneWarm, treadCol: PAL.paveC }, draw);
  steppedRamp(k, 17.2, 22.75, 0, -1, 3.0, 3, 1.25, eastTerrY, { bodyCol: PAL.stoneWarm, treadCol: PAL.paveC }, draw);

  // Cistern Fountain (X = 28.0, Z = -16.5)
  const fx = 28.0;
  const fz = -16.5;
  solidBlock(k, fx, fz, 3.8, 3.8, 0.80, 0);
  solidBlock(k, fx, fz, 1.0, 1.0, 2.85, 0);

  // East Sector Townhouses & Guildhalls
  dressedBuilding(k, 44.5, -15.5, 9.2, 11.0, 10.6, {
    wall: PAL.plasterOchre,
    roofCol: PAL.terra,
    roofPeak: 2.8,
    balconyFace: 'W',
    portalFace: 'W',
    chimney: true,
  }, draw);

  dressedBuilding(k, 16.5, -16.5, 7.4, 7.6, 8.4, {
    wall: PAL.plasterCream,
    roofCol: PAL.terraLight,
    roofPeak: 2.3,
    balconyFace: 'E',
    portalFace: 'E',
  }, draw);

  dressedBuilding(k, 43.5, 32.5, 9.2, 6.8, 8.6, {
    wall: PAL.plasterCoral,
    roofCol: PAL.terra,
    roofPeak: 2.5,
    balconyFace: 'N',
    portalFace: 'W',
  }, draw);

  if (!draw) return;

  k.withArt('vespera/landmark/bazaar-glass-arcade', () => {
    // Dressed colonnade piers with rusticated quoins, molded capitals, dense voussoirs & ribbed terracotta eaves!
    for (const cx2 of [25.0, 39.0]) {
      for (const pz of pierZs) {
        k.box(cx2, 2.9, pz, 1.36, 5.8, 1.36, PAL.stone, 'stone');
        k.box(cx2, 0.28, pz, 1.56, 0.56, 1.56, PAL.stonePlinth, 'stone');
        k.box(cx2, 0.60, pz, 1.48, 0.10, 1.48, PAL.stoneLight, 'stone');
        rusticatedQuoins(k, cx2, pz, 1.40, 1.40, 0.68, 4.30, 0.28, 0.44);
        k.box(cx2, 4.46, pz, 1.66, 0.26, 1.66, PAL.stoneLight, 'stone');
        k.box(cx2, 4.66, pz, 1.74, 0.14, 1.74, PAL.stoneWarm, 'stone');
      }
      k.box(cx2, 5.15, az, 1.56, 1.25, 16.4, PAL.stoneWarm, 'stone');
      const outDir = cx2 > ax ? 1 : -1;
      for (let i = 0; i < pierZs.length - 1; i++) {
        archSpan(k, cx2, (pierZs[i] + pierZs[i + 1]) * 0.5, HALF, 2.3, 3.2, 4.78, 1.24, PAL.stone, PAL.stoneLight, 10);
      }
      // Sloped terracotta side-aisle eave roof + raised barrel-tile ribs (preserves roof PBR probe!)
      const eavePts = [
        [0, 1.45, -8.3], [0, 1.45, 8.3], [outDir * 1.95, 0, 8.3], [outDir * 1.95, 0, -8.3],
      ];
      const eg = new T.BufferGeometry();
      eg.setAttribute('position', new T.Float32BufferAttribute(eavePts.flat(), 3));
      eg.setIndex(outDir > 0 ? [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2] : [0, 2, 1, 0, 3, 2, 0, 1, 2, 0, 2, 3]);
      const eFlat = eg.toNonIndexed();
      eFlat.computeVertexNormals();
      eg.dispose();
      k.mesh(eFlat, cx2 + outDir * 0.42, 3.85, az, 1, 1, 1, 0, 0, 0, PAL.terra, 'roof');
      eFlat.dispose();
      // Merged terracotta eave ribs centered at az so they stay in the same cell (0 extra roof batches!)
      const eRibs = [];
      const eIdx = [];
      for (let rz = -7.8; rz <= 7.81; rz += 0.65) {
        const b = eRibs.length / 3;
        eRibs.push(
          0, 1.48, rz - 0.05, 0, 1.48, rz + 0.05, 0, 1.56, rz,
          outDir * 1.95, 0.03, rz - 0.05, outDir * 1.95, 0.03, rz + 0.05, outDir * 1.95, 0.11, rz,
        );
        eIdx.push(b, b + 3, b + 5, b, b + 5, b + 2, b + 1, b + 2, b + 5, b + 1, b + 5, b + 4);
      }
      const erg = new T.BufferGeometry();
      erg.setAttribute('position', new T.Float32BufferAttribute(eRibs, 3));
      erg.setIndex(eIdx);
      const erFlat = erg.toNonIndexed();
      erFlat.computeVertexNormals();
      erg.dispose();
      k.mesh(erFlat, cx2 + outDir * 0.42, 3.85, az, 1, 1, 1, 0, 0, 0, PAL.terraLight, 'roof');
      erFlat.dispose();
    }

    // Semicircular Iron-and-Amber-Glass Barrel Vault (Z in [7.2, 21.4] -> sunlit South portal forecourt at Z = 22.4!)
    const vaultR = 7.0;
    const vaultSpring = 5.4;
    const vaultSegs = 20;
    const vaultZ0 = 7.2;
    const vaultZ1 = 21.4;
    {
      const pos = [];
      const idx = [];
      for (let j = 0; j < 2; j++) {
        const z = j === 0 ? vaultZ0 : vaultZ1;
        for (let i = 0; i <= vaultSegs; i++) {
          const a = (i / vaultSegs) * PI;
          pos.push(ax + Math.cos(a) * vaultR, vaultSpring + Math.sin(a) * vaultR, z);
        }
      }
      const stride = vaultSegs + 1;
      for (let i = 0; i < vaultSegs; i++) {
        const a = i, b = i + 1, c = stride + i, d = stride + i + 1;
        idx.push(a, c, d, a, d, b, a, d, c, a, b, d);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      g.dispose();
      k.mesh(flat, 0, 0, 0, 1, 1, 1, 0, 0, 0, PAL.glassAmber, 'glass');
      flat.dispose();
    }

    // 7 Sculpted Double-Chord Victorian Wrought-Iron Barrel-Vault Ribs + Filigree Ring Webbing + Hanging Brass Chandeliers!
    const ribZs = [7.2, 9.55, 11.9, 14.3, 16.65, 19.0, 21.4];
    const webRing = new T.TorusGeometry(0.28, 0.036, 6, 14);
    const chanRing = new T.TorusGeometry(0.74, 0.048, 8, 20);
    for (const [ri, rz] of ribZs.entries()) {
      const isEnd = rz === vaultZ0 || rz === vaultZ1;
      const rad = isEnd ? 0.22 : 0.14;
      for (let i = 0; i < vaultSegs; i++) {
        const a0 = (i / vaultSegs) * PI;
        const a1 = ((i + 1) / vaultSegs) * PI;
        k.rod(
          ax + Math.cos(a0) * vaultR, vaultSpring + Math.sin(a0) * vaultR, rz,
          ax + Math.cos(a1) * vaultR, vaultSpring + Math.sin(a1) * vaultR, rz,
          rad, isEnd ? PAL.bronze : PAL.iron, 'metal', 6,
        );
        const rIn = vaultR - 0.62;
        k.rod(
          ax + Math.cos(a0) * rIn, vaultSpring + Math.sin(a0) * rIn, rz,
          ax + Math.cos(a1) * rIn, vaultSpring + Math.sin(a1) * rIn, rz,
          0.065, PAL.ironMid, 'metal', 5,
        );
        if (i % 2 === 1 && i < vaultSegs - 1) {
          const am = (a0 + a1) * 0.5;
          k.mesh(webRing, ax + Math.cos(am) * (vaultR - 0.31), vaultSpring + Math.sin(am) * (vaultR - 0.31), rz, 1, 1, 1, 0, 0, 0, PAL.bronze, 'metal');
        }
      }
      k.rod(ax - vaultR, vaultSpring + 0.3, rz, ax + vaultR, vaultSpring + 0.3, rz, 0.055, PAL.iron, 'metal', 5);
      k.rod(ax, vaultSpring + 0.3, rz, ax, vaultSpring + vaultR, rz, 0.06, PAL.iron, 'metal', 5);
      if (isEnd) {
        for (let s = 1; s < 12; s++) {
          const a = (s / 12) * PI;
          k.rod(ax, vaultSpring + 0.3, rz, ax + Math.cos(a) * vaultR, vaultSpring + Math.sin(a) * vaultR, rz, 0.055, PAL.brass, 'metal', 5);
        }
      } else if (ri % 2 === 1) {
        k.rod(ax, vaultSpring + vaultR, rz, ax, 5.65, rz, 0.036, PAL.iron, 'metal', 5);
        k.mesh(chanRing, ax, 5.65, rz, 1, 1, 1, HALF, 0, 0, PAL.brass, 'metal');
        const bulbKey = Math.abs(rz - 14.3) < 3.0 ? 'emissive' : 'glass';
        for (let b = 0; b < 6; b++) {
          const ba = (b / 6) * TAU;
          const bx = ax + Math.sin(ba) * 0.74;
          const bz = rz + Math.cos(ba) * 0.74;
          k.rod(ax, 6.25, rz, bx, 5.65, bz, 0.020, PAL.bronze, 'metal', 4);
          k.sphere(bx, 5.55, bz, 0.11, 0.13, 0.11, PAL.emissive, bulbKey, 1);
        }
      }
    }
    webRing.dispose();
    chanRing.dispose();

    // Twin graceful festival catenary light garlands flanking the sunlit Bazaar Arcade nave (y = 5.0m)!
    catenaryLightString(k, 26.2, 5.15, vaultZ0 + 0.4, 26.2, 5.15, vaultZ1 - 0.4, 0.55, 8, 'metal');
    catenaryLightString(k, 37.8, 5.15, vaultZ0 + 0.4, 37.8, 5.15, vaultZ1 - 0.4, 0.55, 8, 'metal');

    // Longitudinal iron purlins + gilded copper skylight ridge cupola peaking at y = 14.25m
    for (const ang of [PI * 0.18, PI * 0.32, PI * 0.5, PI * 0.68, PI * 0.82]) {
      k.rod(ax + Math.cos(ang) * vaultR, vaultSpring + Math.sin(ang) * vaultR, vaultZ0 - 0.1, ax + Math.cos(ang) * vaultR, vaultSpring + Math.sin(ang) * vaultR, vaultZ1 + 0.1, 0.08, PAL.iron, 'metal', 5);
    }
    const vaultMidZ = (vaultZ0 + vaultZ1) * 0.5;
    k.box(ax, 12.65, vaultMidZ, 2.2, 0.72, 12.6, PAL.copper, 'roof');
    k.cyl(ax, 13.45, vaultMidZ, 0.42, 1.08, 1.40, PAL.copperLight, 'roof', 10);
    k.sphere(ax, 14.25, vaultMidZ, 0.22, 0.22, 0.22, PAL.brass, 'metal', 1);

    // Side-arcade decorative merchant display shelves & amphora/barrel clusters tucked inside colonnade piers (strictly <= 0.85m!)
    for (const pz of [9.45, 13.15, 16.85, 20.55]) {
      barrelCluster(k, 26.2, pz, 0, pz * 0.7, 2, 'wood');
      slattedCrate(k, 37.6, 0, pz, 0.15, 1.15, 0.72, 0.90, Math.round(pz * 31));
    }
  });

  k.withArt('vespera/district/bazaar-terraces-and-awnings', () => {
    // East Upper Terrace masonry + lathe-turned classical stone balustrades + draped woven carpets!
    k.box(46.3, eastTerrY * 0.5 - 0.03, az, 6.16, eastTerrY - 0.06, 10.36, PAL.stone, 'stone');
    k.box(46.3, eastTerrY - 0.03, az, 6.28, 0.08, 10.48, PAL.stoneLight, 'stone');
    k.box(46.3, eastTerrY + 0.01, az, 5.8, 0.02, 10.0, PAL.paveC, 'pave');
    for (const sz of [-1, 1]) {
      turnedBalusterRail(k, 43.38, az + sz * 1.95, 43.38, az + sz * 4.90, eastTerrY, { height: 0.94, spacing: 0.40, postEvery: 2.9, urns: true });
      // Draped woven bazaar rug hanging over the upper stone terrace balustrade!
      k.box(43.16, eastTerrY + 0.46, az + sz * 3.4, 0.05, 0.88, 1.15, sz > 0 ? PAL.fabricTerra : PAL.fabricTeal, 'fabric');
      k.box(43.13, eastTerrY + 0.46, az + sz * 3.4, 0.03, 0.70, 0.86, PAL.fabricOchre, 'fabric');
    }
    // Café bistro tables & terracotta planters on the sunlit East Terrace!
    cafeBistroSet(k, 46.8, 12.4, -HALF, 11, 'stone', 'metal');
    cafeBistroSet(k, 46.8, 17.6, -HALF + 0.3, 12, 'stone', 'metal');
    terracottaPlanterRich(k, 44.3, 10.6, eastTerrY, 0.95, 21, 'stone');
    terracottaPlanterRich(k, 44.3, 19.4, eastTerrY, 0.95, 22, 'stone');

    // West Bazaar Overlook Terrace masonry + planters & crates
    k.box(17.2, eastTerrY * 0.5 - 0.03, az, 4.76, eastTerrY - 0.06, 7.96, PAL.stoneWarm, 'stone');
    k.box(17.2, eastTerrY - 0.03, az, 4.88, 0.08, 8.08, PAL.stoneLight, 'stone');
    k.box(17.2, eastTerrY + 0.01, az, 4.4, 0.02, 7.6, PAL.paveWarm, 'pave');
    terracottaPlanterRich(k, 15.6, 12.2, eastTerrY, 0.90, 23, 'stone');
    terracottaPlanterRich(k, 15.6, 17.8, eastTerrY, 0.90, 24, 'stone');

    // Scalloped Striped Fabric Market Awnings (strictly above y = 2.9m; East Terrace preserves lookdev fabric probe!)
    marketAwning(k, 51.1, 12.2, -HALF, 4.2, 2.5, 4.25, 0.65, PAL.fabricTerra, PAL.fabricLinen);
    marketAwning(k, 51.1, 17.8, -HALF, 4.2, 2.5, 4.25, 0.65, PAL.fabricTeal, PAL.fabricLinen);
    marketAwning(k, 16.5, -12.68, 0, 5.2, 1.8, 3.48, 0.48, PAL.fabricOchre, PAL.fabricLinen);
    marketAwning(k, 20.22, -16.5, HALF, 5.2, 1.8, 3.48, 0.48, PAL.fabricTerra, PAL.fabricLinen);
    marketAwning(k, 39.88, -15.5, -HALF, 6.4, 2.0, 3.55, 0.50, PAL.fabricTeal, PAL.fabricLinen);
  });

  k.withArt('vespera/district/bazaar-fountain', () => {
    // Museum-grade 3-tier sculpted limestone & bronze Cistern Fountain (X = 28.0, Z = -16.5)
    sculptedFountain3Tier(k, fx, fz);

    // Sunlit Fountain Plaza life: café bistro sets, terracotta planters & tucked Guildhouse lamps (preserves wide open sky!)
    cafeBistroSet(k, 37.6, -13.2, -HALF, 31, 'stone', 'metal');
    cafeBistroSet(k, 37.6, -18.2, -HALF - 0.25, 32, 'stone', 'metal');
    cafeBistroSet(k, 22.4, -19.2, HALF, 33, 'stone', 'metal');
    terracottaPlanterRich(k, 38.6, -10.8, 0, 1.05, 41, 'stone');
    terracottaPlanterRich(k, 38.6, -20.2, 0, 1.05, 42, 'stone');
    terracottaPlanterRich(k, 21.4, -13.6, 0, 0.95, 43, 'stone');
    drainGrate(k, 28.0, -12.6, 0, 'metal');
    // Ornate cast-iron plaza street lamps tucked cleanly along the Merchants' Guildhouse frontage
    ornateStreetLamp(k, 39.1, -11.6, 0, 0.96, 'metal');
    ornateStreetLamp(k, 39.1, -19.4, 0, 0.96, 'metal');
    // Organic gnarled Mediterranean olive tree tucked beside the Merchants' Guildhouse NW corner
    richOliveTree(k, 39.2, -21.8, 0.80, 501, 'stone');
  });
}

// ============================================================================
// LANDMARK 6: 旧城山崖缆车站与红铜观测穹顶 · CLIFFSIDE FUNICULAR & COPPER OBSERVATORY
// Belle-Époque iron-and-glass station shed, ultra-detailed crimson-brass funicular railcar,
// 16-column Classical Copper Observatory with arched mullioned windows + detailed brass telescope,
// foaming aqueduct water cascades & lush organic sculpted Mediterranean cypresses!
// ============================================================================
export function buildNorthRidge(k, draw = true) {
  const fx = -28.0;
  solidBlock(k, fx, -40.5, 15.0, 5.0, 11.4, 0);
  const funPiers = [-34.6, -30.2, -25.8, -21.4];
  for (const px of funPiers) solidBlock(k, px, -33.6, 1.4, 1.4, 6.2, 0);
  solidBlock(k, fx, -36.0, 15.2, 6.2, 11.4, 4.6);

  const ox = 28.0;
  const oz = -35.5;
  solidBlock(k, ox, oz, 10.8, 10.8, 10.2, 0);

  solidBlock(k, 0, -43.6, 104.0, 0.80, 4.4, 0);
  for (const sx of [-1, 1]) {
    solidBlock(k, sx * 13.5, -39.5, 2.2, 2.2, 0.88, 0);
    solidBlock(k, sx * 13.5, -39.5, 0.56, 0.56, 2.6, 0, 'wood');
  }
  dressedBuilding(k, -45.5, -36.5, 7.2, 7.6, 8.2, { wall: PAL.stone, wallKey: 'stone', roofCol: PAL.copperDark, roofPeak: 2.2, portalFace: 'E' }, draw);
  dressedBuilding(k, 45.5, -36.5, 7.2, 7.6, 8.2, { wall: PAL.plasterOchre, roofCol: PAL.terra, roofPeak: 2.2, portalFace: 'W' }, draw);

  if (!draw) return;

  k.withArt('vespera/landmark/cliffside-funicular', () => {
    // Rear station machinery hall with rusticated quoins & upper rose-arch windows
    k.box(fx, 5.7, -40.5, 14.94, 11.4, 4.94, PAL.stone, 'stone');
    k.box(fx, 0.34, -40.5, 15.2, 0.68, 5.2, PAL.stonePlinth, 'stone');
    rusticatedQuoins(k, fx, -40.5, 14.98, 4.98, 0.72, 11.1, 0.42, 0.48);
    k.box(fx, 11.4, -40.5, 15.4, 0.36, 5.4, PAL.stoneLight, 'stone');

    // Concourse stone arcade piers with rusticated quoins, dense voussoirs & wall bracket lamps
    for (const px of funPiers) {
      k.box(px, 3.1, -33.6, 1.36, 6.2, 1.36, PAL.stone, 'stone');
      k.box(px, 0.32, -33.6, 1.56, 0.64, 1.56, PAL.stonePlinth, 'stone');
      rusticatedQuoins(k, px, -33.6, 1.40, 1.40, 0.68, 4.5, 0.28, 0.44);
      k.box(px, 4.65, -33.6, 1.66, 0.26, 1.66, PAL.stoneLight, 'stone');
      wallBracketLamp(k, px, 3.65, -32.92, 0);
    }
    for (let i = 0; i < funPiers.length - 1; i++) {
      archSpan(k, (funPiers[i] + funPiers[i + 1]) * 0.5, -33.6, 0, 3.0, 3.4, 6.2, 1.24, PAL.stone, PAL.stoneLight, 12);
    }

    // Belle-Époque standing-seam copper train-shed roof (preserves lookdev roof probe!) + ornate iron-and-glass gable lunette
    k.box(fx, 7.1, -36.5, 15.2, 1.8, 7.4, PAL.stoneWarm, 'stone');
    pitchedRoof(k, fx, -37.2, 15.0, 8.8, 8.0, { peak: 5.8, overhang: 0.55, color: PAL.copper, hipped: false });
    const lun = new T.CircleGeometry(2.65, 24, 0, PI);
    k.mesh(lun, fx, 8.4, -32.72, 1, 1, 1, 0, 0, 0, PAL.glassAmber, 'glass');
    lun.dispose();
    const lunRing = new T.TorusGeometry(2.67, 0.18, 10, 28, PI);
    k.mesh(lunRing, fx, 8.4, -32.66, 1, 1, 1, 0, 0, 0, PAL.bronze, 'metal');
    lunRing.dispose();
    const lunIn = new T.TorusGeometry(1.55, 0.08, 8, 22, PI);
    k.mesh(lunIn, fx, 8.4, -32.64, 1, 1, 1, 0, 0, 0, PAL.iron, 'metal');
    lunIn.dispose();
    for (let s = 1; s < 10; s++) {
      const a = (s / 10) * PI;
      k.rod(fx, 8.4, -32.64, fx + Math.cos(a) * 2.66, 8.4 + Math.sin(a) * 2.66, -32.64, 0.045, PAL.brass, 'metal', 5);
    }

    // Inclined Stone-Arched Cliff Viaduct Funicular Trestle (Z = -43.5..-53.5, stays inside row -3!)
    const trackSteps = 4;
    for (let i = 0; i < trackSteps; i++) {
      const z0 = -43.5 - i * 2.5;
      const yTop = 3.2 + i * 2.35;
      k.box(fx, yTop * 0.5, z0 - 1.25, 5.0, yTop, 1.25, PAL.stone, 'stone');
      k.box(fx, yTop - 0.25, z0 - 1.25, 5.5, 0.52, 2.7, PAL.stoneLight, 'stone');
      // Timber railway sleepers along incline
      for (let t = 0; t < 3; t++) {
        const tz = z0 - t * 0.82;
        const ty = yTop - 0.15 + t * 0.72;
        k.box(fx, ty, tz, 4.2, 0.16, 0.26, PAL.woodDark, 'stone');
      }
    }
    for (const rx of [-1.45, 1.45]) {
      k.rod(fx + rx, 2.4, -42.5, fx + rx, 12.6, -53.4, 0.12, PAL.iron, 'metal', 6);
    }
    k.rod(fx, 2.55, -42.5, fx, 12.75, -53.4, 0.055, PAL.bronze, 'metal', 5);
    // Large spoked haulage cable pulley wheel mounted at upper trestle head
    const pulley = new T.TorusGeometry(0.92, 0.10, 8, 20);
    k.mesh(pulley, fx, 12.7, -53.2, 1, 1, 1, HALF, 0, 0, PAL.brass, 'metal');
    pulley.dispose();

    // Detailed Crimson-and-Brass Mountain Funicular Railcar (bogies, bay window mullions, headlamps, roof luggage rail!)
    const cabZ = -47.4;
    const cabY = 7.25;
    const pitch = 0.68;
    const addCabPart = (w, h, d, dy, dz, col, key) => {
      const g = new T.BoxGeometry(w, h, d);
      k.mesh(g, fx, cabY + dy, cabZ + dz, 1, 1, 1, pitch, 0, 0, col, key);
      g.dispose();
    };
    addCabPart(3.54, 2.95, 6.4, 0, 0, PAL.vermilion, 'metal');
    addCabPart(3.62, 1.18, 5.2, 0.34, 0, PAL.glassAmber, 'glass');
    for (const mz of [-2.0, -1.0, 0, 1.0, 2.0]) {
      addCabPart(3.68, 1.24, 0.10, 0.34 - mz * 0.62, mz * 0.78, PAL.brass, 'metal');
    }
    addCabPart(3.84, 0.36, 6.8, 1.54, -0.58, PAL.copper, 'roof');
    addCabPart(3.40, 0.22, 5.6, 1.82, -0.70, PAL.iron, 'metal');
    addCabPart(3.66, 0.28, 6.5, -0.58, 0.24, PAL.brass, 'metal');
    addCabPart(3.30, 0.68, 5.8, -1.42, 0.65, PAL.iron, 'metal');
    // Twin brass headlamps on front (South) nose of railcar (stays in 'glass' batch -> saves 1 emissive batch!)
    for (const hx of [-0.95, 0.95]) {
      k.sphere(fx + hx, cabY - 1.45, cabZ + 2.85, 0.24, 0.24, 0.18, PAL.emissive, 'glass', 1);
    }
  });

  k.withArt('vespera/landmark/copper-observatory', () => {
    // 16-Column Fluted Classical Limestone Observatory Drum (radius strictly <= 5.36m inside 10.8m collision box!)
    k.cyl(ox, 0.28, oz, 5.40, 5.46, 0.56, PAL.stonePlinth, 'stone', 24);
    k.cyl(ox, 0.62, oz, 5.34, 5.38, 0.14, PAL.stoneLight, 'stone', 24);
    k.cyl(ox, 5.15, oz, 5.18, 5.22, 8.95, PAL.stone, 'stone', 24);
    // Molded mid-drum stone stringcourse strictly above eye height (y = 3.65m)
    k.cyl(ox, 3.65, oz, 5.38, 5.34, 0.24, PAL.stoneLight, 'stone', 24);

    // 16 Sculpted Classical Half-Columns with Stepped Bases & Capitals wrapping the drum!
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + PI / 16;
      const cx2 = ox + Math.sin(a) * 5.20;
      const cz2 = oz + Math.cos(a) * 5.20;
      k.cyl(cx2, 0.85, cz2, 0.26, 0.30, 0.36, PAL.stonePlinth, 'stone', 10);
      k.cyl(cx2, 5.20, cz2, 0.21, 0.24, 8.35, PAL.stoneLight, 'stone', 10);
      k.box(cx2, 9.48, cz2, 0.62, 0.28, 0.62, PAL.stoneLight, 'stone', a);
    }

    // 8 Deeply Recessed Arched Mullioned Observatory Gallery Windows (y = 5.4..8.6m) with carved archivolts & sills!
    const winArch = new T.TorusGeometry(0.62, 0.13, 8, 16, PI);
    for (let i = 0; i < 8; i++) {
      const a = i * PI * 0.25;
      const f = frontage(k, ox, oz, a);
      const out = 5.22;
      f.box(0, 6.75, out, 1.56, 2.35, 0.22, PAL.stoneLight, 'stone');
      f.box(0, 6.72, out + 0.08, 1.18, 1.96, 0.08, PAL.glassAmber, 'glass');
      // Sculpted semicircular stone archivolt hood crowning every observatory window
      f.geo(winArch, 0, 7.62, out + 0.10, PAL.stoneLight, 'stone');
      // Wrought-iron radial fanlight + vertical/horizontal mullions
      f.box(0, 6.72, out + 0.13, 0.08, 1.96, 0.06, PAL.iron, 'metal');
      for (const wy of [6.15, 6.78, 7.38]) f.box(0, wy, out + 0.13, 1.20, 0.07, 0.06, PAL.iron, 'metal');
      // Projecting corbelled stone sill
      f.box(0, 5.56, out + 0.18, 1.76, 0.18, 0.36, PAL.stoneLight, 'stone');
      for (const s of [-0.56, 0.56]) f.box(s, 5.38, out + 0.14, 0.18, 0.22, 0.26, PAL.stoneWarm, 'stone');
    }
    winArch.dispose();

    // Heavy Corbelled Observation Balcony & Full Encircling Wrought-Iron Gallery Railing (y = 9.6..11.4m)!
    k.cyl(ox, 9.85, oz, 6.18, 5.65, 0.72, PAL.stoneLight, 'stone', 24);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      k.box(ox + Math.sin(a) * 5.68, 9.35, oz + Math.cos(a) * 5.68, 0.26, 0.38, 0.44, PAL.stoneWarm, 'stone', a);
    }
    k.cyl(ox, 10.38, oz, 6.26, 6.26, 0.28, PAL.bronze, 'metal', 24);
    // Circular wrought-iron balcony balustrade crowning the observatory terrace!
    const topRail = new T.TorusGeometry(6.14, 0.055, 8, 36);
    k.mesh(topRail, ox, 11.35, oz, 1, 1, 1, HALF, 0, 0, PAL.iron, 'metal');
    k.mesh(topRail, ox, 10.75, oz, 1, 1, 1, HALF, 0, 0, PAL.ironMid, 'metal');
    topRail.dispose();
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * TAU;
      k.rod(ox + Math.sin(a) * 6.14, 10.48, oz + Math.cos(a) * 6.14, ox + Math.sin(a) * 6.14, 11.35, oz + Math.cos(a) * 6.14, i % 4 === 0 ? 0.055 : 0.024, PAL.iron, 'metal', 5);
    }

    // Ribbed Verdigris-Copper Hemispherical Observatory Dome (y = 10.5..16.7m) + 16 Standing-Seam Ribs!
    const domeR = 5.58;
    const domeGeo = new T.SphereGeometry(domeR, 32, 18, 0, TAU, 0, HALF);
    k.mesh(domeGeo, ox, 10.5, oz, 1, 1.08, 1, 0, 0, 0, PAL.copper, 'roof');
    domeGeo.dispose();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      for (let j = 0; j < 7; j++) {
        const p0 = (j / 7) * HALF;
        const p1 = ((j + 1) / 7) * HALF;
        k.rod(
          ox + Math.sin(a) * Math.cos(p0) * (domeR + 0.09), 10.5 + Math.sin(p0) * domeR * 1.08, oz + Math.cos(a) * Math.cos(p0) * (domeR + 0.09),
          ox + Math.sin(a) * Math.cos(p1) * (domeR + 0.09), 10.5 + Math.sin(p1) * domeR * 1.08, oz + Math.cos(a) * Math.cos(p1) * (domeR + 0.09),
          0.08, PAL.bronzeBright, 'metal', 6,
        );
      }
    }
    // Curved Bronze Observation Shutter Arch Rails (replaces flat triangles with authentic curved dome shutter track!)
    const shutterArc = new T.TorusGeometry(domeR + 0.24, 0.16, 8, 22, PI * 0.42);
    for (const dx of [-1.02, 1.02]) {
      k.mesh(shutterArc, ox + dx, 10.6, oz, 1, 1.08, 1, 0, HALF, 0, PAL.iron, 'metal');
    }
    shutterArc.dispose();

    // Detailed Multi-Stage Brass & Blackened-Iron Refractor Telescope (finder scope, collars, elevation arc, lens hood!)
    const tBase = new T.Vector3(ox, 12.6, oz + 0.4);
    const tTip = new T.Vector3(ox - 0.88, 19.8, oz + 6.0);
    const tDir = tTip.clone().sub(tBase).normalize();
    const tMid = tBase.clone().lerp(tTip, 0.56);
    const tCollar = tBase.clone().lerp(tTip, 0.82);
    k.rod(tBase.x, tBase.y, tBase.z, tMid.x, tMid.y, tMid.z, 0.58, PAL.iron, 'metal', 14);
    k.rod(tMid.x, tMid.y, tMid.z, tTip.x, tTip.y, tTip.z, 0.50, PAL.brass, 'metal', 14);
    // Flared brass objective lens dew-shield hood & graduated brass mounting rings
    k.rod(tCollar.x, tCollar.y, tCollar.z, tTip.x + tDir.x * 0.35, tTip.y + tDir.y * 0.35, tTip.z + tDir.z * 0.35, 0.60, PAL.bronzeBright, 'metal', 14);
    // Parallel brass finder telescope mounted alongside main barrel
    k.rod(tMid.x + 0.72, tMid.y + 0.15, tMid.z, tTip.x + 0.65, tTip.y - 0.15, tTip.z - 0.3, 0.14, PAL.brass, 'metal', 8);
    k.rod(tMid.x, tMid.y, tMid.z, tMid.x + 0.72, tMid.y + 0.15, tMid.z, 0.06, PAL.iron, 'metal', 5);
    k.rod(tCollar.x, tCollar.y, tCollar.z, tCollar.x + 0.68, tCollar.y - 0.05, tCollar.z - 0.15, 0.06, PAL.iron, 'metal', 5);
    // Crown cupola brass weather-ring finial
    k.cyl(ox, 16.95, oz, 0.18, 0.44, 1.35, PAL.brass, 'metal', 10);
    const crownRing = new T.TorusGeometry(0.54, 0.05, 7, 16);
    k.mesh(crownRing, ox, 17.75, oz, 1, 1, 1, 0.3, 0.6, 0, PAL.brass, 'metal');
    crownRing.dispose();
  });

  k.withArt('vespera/district/north-ridge-wall-and-trees', () => {
    // Dressed Limestone North Cliff Retaining Wall (Z = -43.6, height 4.4m) + Foaming Aqueduct Spillways!
    k.box(0, 2.2, -43.6, 104.0, 4.4, 0.78, PAL.stone, 'stone');
    k.box(0, 0.32, -43.6, 104.2, 0.64, 0.94, PAL.stonePlinth, 'stone');
    k.box(0, 4.42, -43.6, 104.4, 0.26, 1.06, PAL.stoneLight, 'stone');
    for (let wx = -48; wx <= 48; wx += 8) {
      k.box(wx, 2.2, -43.2, 0.96, 4.4, 0.38, PAL.stoneWarm, 'stone');
      k.box(wx, 4.58, -43.2, 1.18, 0.24, 0.52, PAL.stoneLight, 'stone');
      // Sculpted arched aqueduct spillway alcoves with foaming water cascades into stone catch basins!
      if (wx < 48 && Math.abs(wx + 4) < 20) {
        const ax2 = wx + 4;
        k.box(ax2, 3.25, -43.16, 2.5, 1.45, 0.16, PAL.stoneDark, 'stone');
        archSpan(k, ax2, -43.10, 0, 2.35, 3.15, 4.35, 0.24, PAL.stone, PAL.stoneLight, 10);
        // Sculpted stone spillway trough + foaming waterfall sheet + stone catch-basin flush against retaining wall!
        k.box(ax2, 2.55, -43.00, 1.4, 0.18, 0.42, PAL.stoneLight, 'stone');
        k.box(ax2, 1.45, -43.02, 1.05, 2.15, 0.08, 0x8cc2bf, 'stone');
        k.box(ax2, 0.22, -42.96, 2.2, 0.44, 0.48, PAL.stonePlinth, 'stone');
      }
    }
    // Twin stone-curbed cypress planter courts at (+-13.5, -39.5) with organic multi-cluster sculpted cypresses!
    for (const sx of [-1, 1]) {
      k.box(sx * 13.5, 0.42, -39.5, 2.2, 0.84, 2.2, PAL.stone, 'stone');
      k.box(sx * 13.5, 0.86, -39.5, 2.38, 0.12, 2.38, PAL.stoneLight, 'stone');
      richCypressTree(k, sx * 13.5, -39.5, 7.4, sx > 0 ? 71 : 37, 'stone');
    }
    // Organic Mediterranean cypress & alpine pine clusters framing the North Cliff ridge (outside playable Z < -44!)
    const ridgeTrees = [
      [-17, -46.2, 10.6, 13], [-12, -46.8, 9.2, 14],
      [-5, -46.5, 9.8, 15], [6, -46.4, 10.2, 16], [15, -46.2, 9.4, 17],
      [-34, -46.0, 9.6, 12], [34, -46.5, 10.0, 18],
    ];
    for (const [tx, tz, th, seed] of ridgeTrees) {
      richCypressTree(k, tx, tz, th, seed, 'stone');
    }
  });
}

// ============================================================================
// PERIMETER WALLS, 4 RECESSED CANAL BASINS (WITH SKIFFS & FENDERS) & TACTICAL COVER
// ============================================================================
export function buildCanalAndCover(k, draw = true) {
  for (const sx of [-1, 1]) {
    solidBlock(k, sx * 51.6, -8.0, 0.80, 72.0, 3.6, 0);
    solidBlock(k, sx * 51.6, 36.0, 0.80, 16.0, 1.05, 0);
  }
  for (const b of CANAL_BASINS) {
    solidBlock(k, 0, (b.z0 + b.z1) * 0.5, 14.2, b.z1 - b.z0, 0.95, 0);
  }

  const shelters = [
    [-19.5, 28.0, 4.4, 2.4, 2.65, 'booth'],
    [19.5, 28.0, 4.4, 2.4, 2.65, 'booth'],
    [-33.5, -24.5, 4.6, 2.4, 2.65, 'booth'],
    [34.5, -25.0, 4.6, 2.4, 2.65, 'booth'],
    [-15.5, -27.5, 2.6, 4.2, 2.65, 'booth'],
    [15.5, -27.5, 2.6, 4.2, 2.65, 'booth'],
    [-46.5, 10.0, 2.4, 4.8, 2.65, 'booth'],
    [45.5, -2.0, 2.4, 4.4, 2.65, 'booth'],
    [-31.5, -16.5, 2.4, 4.6, 2.65, 'booth'],
    [22.5, 28.5, 2.4, 4.2, 2.65, 'booth'],
    [-16.0, 16.5, 2.4, 4.6, 2.65, 'booth'],
    [11.5, -10.5, 2.2, 4.0, 2.65, 'booth'],
    [-12.5, -10.5, 2.2, 4.0, 2.65, 'booth'],
    [36.5, 28.5, 4.6, 2.4, 2.65, 'booth'],
    [-33.0, 32.5, 4.6, 2.4, 2.65, 'booth'],
  ];

  const lowCovers = [
    [-26.0, -7.5, 3.4, 1.2, 1.22, 'parapet'],
    [26.0, -7.0, 3.4, 1.2, 1.22, 'parapet'],
    [-16.5, 22.5, 3.4, 1.2, 1.22, 'parapet'],
    [32.0, 26.8, 3.6, 1.2, 1.22, 'parapet'],
    [-3.6, -28.0, 1.4, 3.4, 1.22, 'parapet'],
    [3.6, 26.5, 1.4, 3.4, 1.22, 'parapet'],
    [-44.5, 23.0, 3.2, 1.4, 1.22, 'parapet'],
    [44.5, 26.0, 3.2, 1.4, 1.22, 'parapet'],
    // Jumpable riveted-iron boiler crates (surface='metal', top=0.76m < 0.888m) & stone plinths / richly stocked stalls!
    [-21.0, 9.0, 2.4, 1.8, 0.76, 'metalCrate'],
    [-27.5, -20.5, 2.4, 1.8, 0.78, 'plinth'],
    [32.0, 11.8, 2.4, 1.8, 0.78, 'stall'],
    [32.0, 18.2, 2.4, 1.8, 0.78, 'stall'],
    [22.5, -16.5, 2.2, 1.6, 0.78, 'plinth'],
    [-3.5, 17.5, 2.4, 1.6, 0.78, 'plinth'],
    [3.5, 17.5, 2.4, 1.6, 0.78, 'plinth'],
    [-36.0, 28.0, 2.4, 1.8, 0.76, 'metalCrate'],
    [22.5, 8.5, 2.2, 1.6, 0.78, 'plinth'],
    [-20.5, -24.0, 2.2, 1.6, 0.78, 'plinth'],
  ];

  for (const [x, z, w, d, h] of shelters) solidBlock(k, x, z, w, d, h);
  for (const [x, z, w, d, h, kind] of lowCovers) {
    const surface = kind === 'metalCrate' ? 'metal' : kind === 'stall' ? 'wood' : 'stone';
    solidBlock(k, x, z, w, d, h, 0, surface);
  }

  if (!draw) return;

  k.withArt('vespera/boundary/east-west-walls', () => {
    for (const sx of [-1, 1]) {
      const wx = sx * 51.6;
      k.box(wx, 1.8, -8.0, 0.78, 3.6, 72.0, PAL.stone, 'stone');
      k.box(wx, 0.30, -8.0, 0.92, 0.60, 72.0, PAL.stonePlinth, 'stone');
      k.box(wx, 3.62, -8.0, 1.02, 0.22, 72.2, PAL.stoneLight, 'stone');
      for (let pz = -40; pz <= 24; pz += 8) {
        k.box(wx - sx * 0.22, 1.8, pz, 0.56, 3.6, 0.92, PAL.stoneWarm, 'stone');
        k.box(wx - sx * 0.22, 3.78, pz, 0.72, 0.18, 1.08, PAL.stoneLight, 'stone');
      }
      // Low waterfront balustrade South of Z = 28 with turned balusters!
      turnedBalusterRail(k, wx, 28.4, wx, 43.2, 0, { height: 1.02, spacing: 0.48, postEvery: 5.0, urns: false });
    }
  });

  k.withArt('vespera/canal/basins-and-curbs', () => {
    // 4 Moored Handcrafted Wooden Canal Skiffs / Lantern Gondolas floating at y = -0.50m inside the 4 basins!
    const skiffSpecs = [
      [-3.1, -27.8, 0.16, 101],
      [2.8, -9.5, -0.22, 202],
      [-2.9, 9.6, 0.18, 303],
      [3.0, 26.6, -0.14, 404],
    ];

    for (const [bi, b] of CANAL_BASINS.entries()) {
      const len = b.z1 - b.z0;
      const cz = (b.z0 + b.z1) * 0.5;
      const centralReach = Math.abs(cz) < 16;
      const fenderWoodKey = centralReach ? 'wood' : 'stone';
      const fenderBandKey = centralReach ? 'metal' : 'stone';

      // Deep recessed dark stone canal bed below water level (y = -1.65m)
      k.box(0, -1.75, cz, 14.0, 0.24, len + 0.4, PAL.stoneDark, 'stone');
      // Four ashlar canal walls + dark mossy damp waterline course (y = -0.78..-0.12m) + beveled stone coping
      for (const sx of [-1, 1]) {
        k.box(sx * 6.95, -0.82, cz, 0.44, 1.66, len + 0.36, PAL.stonePlinth, 'stone');
        k.box(sx * 6.72, -0.45, cz, 0.08, 0.56, len - 0.4, 0x4b5748, 'stone');
        k.box(sx * 6.95, 0.42, cz, 0.42, 0.84, len + 0.12, PAL.stone, 'stone');
        k.box(sx * 6.95, 0.88, cz, 0.56, 0.12, len + 0.20, PAL.stoneLight, 'stone');

        // Bolted timber rubbing dock fenders lining the canal interior face (y = -1.2..0.2m!)
        timberDockFender(k, sx * 6.56, cz, sx > 0 ? -HALF : HALF, Math.min(6.4, len - 1.8), fenderWoodKey, fenderBandKey);

        // Coiled-rope bollards along canal quay curbs (y <= 0.94m -> zero eye mismatch!)
        for (let bz = b.z0 + 1.8; bz <= b.z1 - 1.6; bz += 3.4) {
          coiledRopeBollard(k, sx * 6.95, bz, 0.36, fenderBandKey);
        }
      }
      for (const ez of [b.z0 + 0.20, b.z1 - 0.20]) {
        k.box(0, -0.82, ez, 13.6, 1.66, 0.44, PAL.stonePlinth, 'stone');
        k.box(0, -0.45, ez + (ez === b.z0 + 0.20 ? 0.22 : -0.22), 13.2, 0.56, 0.08, 0x4b5748, 'stone');
        k.box(0, 0.42, ez, 13.6, 0.84, 0.42, PAL.stone, 'stone');
        k.box(0, 0.88, ez, 13.8, 0.12, 0.56, PAL.stoneLight, 'stone');
        const inDir = ez === b.z0 + 0.20 ? 1 : -1;
        k.box(0, -0.26, ez + inDir * 0.20, 1.55, 0.92, 0.14, 0x222628, 'stone');
        for (let bar = -0.54; bar <= 0.55; bar += 0.27) {
          k.rod(bar, -0.68, ez + inDir * 0.26, bar, 0.16, ez + inDir * 0.26, 0.032, PAL.iron, fenderBandKey, 5);
        }
      }
      for (let st = 0; st < 4; st++) {
        k.box(-5.6 + st * 0.38, -0.06 - st * 0.20, b.z0 + 1.05, 0.40, 0.22, 1.25, PAL.stoneWarm, 'stone');
      }

      // Moored curved wooden canal skiff with oars, cask & bow lantern floating inside the basin!
      const [skX, skZ, skYaw, skSeed] = skiffSpecs[bi];
      canalSkiff(k, skX, -0.50, skZ, skYaw, skSeed, fenderWoodKey, fenderBandKey);
    }

    // Cast-iron harbor stanchions & sagging iron chains framing Central Lock Pier canal bridges (y <= 0.86m!)
    quayChainSpan(k, -6.95, -5.2, -6.95, 5.2, 0, 4, 'metal');
    quayChainSpan(k, 6.95, -5.2, 6.95, 5.2, 0, 4, 'metal');
    for (const [dx, dz] of [[-8.6, 15.0], [8.6, 15.0], [-8.6, -15.0], [8.6, -15.0]]) {
      drainGrate(k, dx, dz, 0, 'metal');
    }
  });

  k.withArt('vespera/props/tactical-cover', () => {
    for (const [x, z, w, d, h] of shelters) {
      // Calm eye-level dressed limestone quay pavilion with rusticated quoins, plinth, cornice & stone cap
      k.box(x, h * 0.5, z, w - 0.04, h, d - 0.04, x < 0 ? PAL.stone : PAL.stoneWarm, 'stone');
      k.box(x, 0.28, z, w + 0.06, 0.56, d + 0.06, PAL.stonePlinth, 'stone');
      k.box(x, 0.60, z, w + 0.10, 0.09, d + 0.10, PAL.stoneLight, 'stone');
      rusticatedQuoins(k, x, z, w, d, 0.68, h - 0.22, 0.28, 0.62);
      k.box(x, h - 0.08, z, w + 0.16, 0.18, d + 0.16, PAL.stoneLight, 'stone');
      pitchedRoof(k, x, z, w - 0.08, d - 0.08, h + 0.01, {
        peak: 0.66,
        overhang: 0.20,
        color: x < 0 ? PAL.copperDark : PAL.terra,
        hipped: true,
        key: 'stone',
        ridgeKey: 'stone',
        dentils: false,
        ribbed: false,
      });
    }

    for (const [x, z, w, d, h, kind] of lowCovers) {
      if (kind === 'parapet' || kind === 'plinth') {
        k.box(x, h * 0.5, z, w - 0.04, h, d - 0.04, kind === 'plinth' ? PAL.stoneWarm : PAL.stone, 'stone');
        k.box(x, 0.18, z, w + 0.08, 0.36, d + 0.08, PAL.stonePlinth, 'stone');
        k.box(x, h - 0.05, z, w + 0.12, 0.12, d + 0.12, PAL.stoneLight, 'stone');
        // Carved end pier caps & recessed stone panel bevel on parapets
        for (const s of [-1, 1]) {
          const alongX = w >= d;
          k.box(alongX ? x + s * (w * 0.5 - 0.20) : x, h * 0.5, alongX ? z : z + s * (d * 0.5 - 0.20), 0.40, h + 0.02, 0.40, PAL.stoneLight, 'stone');
        }
      } else if (kind === 'metalCrate') {
        // Riveted iron & bronze drydock boiler equipment crate (jumpable metal support, top = 0.76m!)
        k.box(x, h * 0.5, z, w - 0.06, h, d - 0.06, PAL.ironMid, 'metal');
        k.box(x, h - 0.04, z, w, 0.08, d, PAL.bronze, 'metal');
        // Bolted iron frame ribs, raised rivets & recessed brass pressure gauge wheel!
        for (const s of [-1, 0, 1]) {
          k.box(x + s * (w * 0.44), h * 0.5, z, 0.12, h - 0.04, d + 0.01, PAL.iron, 'metal');
        }
        k.box(x, h * 0.24, z, w + 0.03, 0.09, d + 0.03, PAL.iron, 'metal');
        k.box(x, h * 0.74, z, w + 0.03, 0.09, d + 0.03, PAL.iron, 'metal');
        const valve = new T.TorusGeometry(0.14, 0.026, 6, 12);
        k.mesh(valve, x, h * 0.50, z + d * 0.5 + 0.03, 1, 1, 1, 0, 0, 0, PAL.brass, 'metal');
        valve.dispose();
      } else {
        // Richly stocked open-top covered-arcade Bazaar Spice Counter (under the 14.25m glass skylight!)
        marketStallRich(
          k, x, z, 0,
          Math.round(Math.abs(x * 13 + z * 29)),
          z < 15 ? PAL.fabricTerra : PAL.fabricTeal,
          PAL.fabricLinen,
          false,
        );
      }
    }
  });
}

// ============================================================================
// GROUND PAVING — HIGH-DENSITY HAND-LAID BEVELED FLAGSTONES & PLAZA MOSAICS
// Brings street-level visual tactility to harbor-class richness while keeping
// smooth mid-value luminance and clean batch efficiency across all 36 cells!
// ============================================================================
export function buildPaving(k, draw = true) {
  if (!draw) return;

  const inCanal = (x, z) =>
    Math.abs(x) < 6.85 && CANAL_BASINS.some(b => z > b.z0 + 0.1 && z < b.z1 - 0.1);

  k.withArt('vespera/paving/subdeck-and-flags', () => {
    // Continuous dark granite mortar sub-deck across West bank, East bank, and all 5 Canal Bridge Crossings
    k.box(-29.6, -0.32, 0, 45.6, 0.62, 88.8, PAL.paveBase, 'pave');
    k.box(29.6, -0.32, 0, 45.6, 0.62, 88.8, PAL.paveBase, 'pave');
    const bridges = [
      [-44.4, -32.9], [-22.6, -13.4], [-5.6, 5.6], [13.4, 21.6], [31.4, 44.2],
    ];
    for (const [z0, z1] of bridges) {
      k.box(0, -0.32, (z0 + z1) * 0.5, 14.0, 0.62, z1 - z0, PAL.paveBase, 'pave');
    }

    // Hand-laid beveled ashlar flagstones & European granite cobbles (~0.62m x 0.56m running-bond courses!)
    const rng = random(73021);
    const tones = [PAL.paveA, PAL.paveB, PAL.paveC, PAL.paveA, PAL.paveWarm, 0x878075];
    const tallBlocks = k.blocks.filter(b => b.bottom <= 0.01 && b.top > 1.8);
    const hiddenUnder = (x, z) =>
      tallBlocks.some(b => x > b.minX + 0.85 && x < b.maxX - 0.85 && z > b.minZ + 0.85 && z < b.maxZ - 0.85);

    const stepX = 0.64;
    const stepZ = 0.58;
    const nx = Math.floor(102.4 / stepX);
    const nz = Math.floor(86.4 / stepZ);
    for (let iz = 0; iz < nz; iz++) {
      const z = -43.2 + (iz + 0.5) * stepZ;
      const stagger = (iz % 2) * (stepX * 0.5);
      for (let ix = 0; ix < nx; ix++) {
        const x = -51.2 + (ix + 0.5) * stepX + stagger;
        if (Math.abs(x) > 51.1 || Math.abs(z) > 43.1) continue;
        if (inCanal(x, z) || hiddenUnder(x, z)) continue;
        if (z > 38.8 && z < 42.6 && Math.abs(x) < 49.0) continue;
        // Skip interior of central compass-rose mosaics so they sit cleanly without z-fighting
        if (Math.hypot(x, z + 18) < 3.25) continue;
        if (Math.hypot(x - 28.0, z + 16.5) < 4.55) continue;

        const hw = stepX * (0.465 + (rng() - 0.5) * 0.025);
        const hd = stepZ * (0.465 + (rng() - 0.5) * 0.025);
        const onQuayRibbon = Math.abs(Math.abs(x) - 8.4) < 0.72 || Math.abs(z) < 4.2;
        const c = onQuayRibbon ? PAL.paveWarm : tones[(rng() * tones.length) | 0];
        k.groundStone(
          x,
          z,
          [[x - hw, z - hd], [x - hw, z + hd], [x + hw, z + hd], [x + hw, z - hd]],
          c,
          0.005 + rng() * 0.006,
          0.022,
          rng() * 64,
        );
      }
    }

    // Radiating travertine-and-granite fan-cobble plaza mosaic rings around the Bazaar Cistern Fountain & Central Lock Pier!
    const buildRadialMosaic = (mx, mz, rInner, rOuter, rings = 3) => {
      for (let ri = 0; ri < rings; ri++) {
        const r0 = rInner + (ri / rings) * (rOuter - rInner);
        const r1 = rInner + ((ri + 1) / rings) * (rOuter - rInner) - 0.03;
        const segs = Math.max(12, Math.round(TAU * ((r0 + r1) * 0.5) / 0.58));
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * TAU + 0.012;
          const a1 = ((i + 1) / segs) * TAU - 0.012;
          const am = (a0 + a1) * 0.5;
          const rm = (r0 + r1) * 0.5;
          const poly = [
            [mx + Math.cos(a0) * r0, mz + Math.sin(a0) * r0],
            [mx + Math.cos(a1) * r0, mz + Math.sin(a1) * r0],
            [mx + Math.cos(a1) * r1, mz + Math.sin(a1) * r1],
            [mx + Math.cos(a0) * r1, mz + Math.sin(a0) * r1],
          ];
          k.groundStone(
            mx + Math.cos(am) * rm, mz + Math.sin(am) * rm, poly,
            (i + ri) % 2 ? PAL.paveBorder : PAL.paveWarm, 0.012, 0.018, i * 7 + ri * 19,
          );
        }
      }
    };
    buildRadialMosaic(28.0, -16.5, 2.55, 4.45, 3);
    buildRadialMosaic(0.0, 0.0, 0.95, 3.35, 3);
    buildRadialMosaic(0.0, 36.8, 0.95, 3.10, 3);

    // Dressed granite quay walkway curb borders along both canal banks (X = +-8.4)
    for (const sx of [-1, 1]) {
      k.box(sx * 8.4, 0.008, 0, 0.52, 0.02, 84.0, PAL.paveBorder, 'pave');
    }
  });
}
