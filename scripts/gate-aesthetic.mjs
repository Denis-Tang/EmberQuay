// Executable Quantitative Map Aesthetic & Open-World Quality Gate.
// Runs headlessly in pure Node (Three.js geometry + collision world, zero GPU/browser, fixed seeds).
// Enforces P0 Visual Comfort / Readability hard vetoes above aesthetic scores (per AGENTS.md).
//
// CLI:
//   node scripts/gate-aesthetic.mjs [--maps id1,id2] [--json] [--out path] [--tier auto|arena|grand]
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as T from 'three';
import { districtInfo, loadDistrict } from '../src/districts.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { disposeMapScene } from '../src/match-scene.js';
import { eyeHeight, playerFits } from '../src/player-collision.js';
import { random } from '../src/world-kit.js';
import { eyeSlice, sceneBudget } from './ffa-vision.mjs';
import { gateMaps } from './gate-maps.mjs';
import { planSpace } from './plan-art-space.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Reference maximum arena footprint: harbor (60m x 55.6m = 3,336 m^2).
export const REFERENCE_ARENA_AREA_SQM = 3336;

export const DIMENSION_WEIGHTS = Object.freeze({
  scale: 0.14,
  silhouette: 0.15,
  landmarkAnchoring: 0.16,
  layering: 0.16,
  colorAndMaterial: 0.15,
  craft: 0.14,
  eventReadiness: 0.10,
});

export const GRADE_CUTOFFS = Object.freeze({
  S: 88,
  A: 78,
  B: 68,
  C: 58,
});

export const TIER_POLICY = Object.freeze({
  arena: Object.freeze({
    minOverallScore: 58,
    minDimensionScores: Object.freeze({
      scale: 45,
      silhouette: 50,
      landmarkAnchoring: 50,
      layering: 55,
      colorAndMaterial: 55,
      craft: 60,
      eventReadiness: 50,
    }),
    p0: Object.freeze({
      maxMeanSaturation: 0.54,
      maxP95Saturation: 0.85,
      maxMeanChroma: 0.36,
      maxP95Chroma: 0.78,
      maxEyeEmissiveFraction: 0.06,
      maxEyeLightnessStd: 0.24,
      maxEyeQuietRatio: 1.15,
      maxDegenerateRatio: 0.01,
    }),
    scale: Object.freeze({
      minAreaSqm: 1200,
      targetAreaSqm: 3336,
      minAreaVsHarbor: 0.35,
      minVerticalSpan: 6,
      targetVerticalSpan: 22,
      minVistaRatio: 1.0,
      targetVistaRatio: 2.2,
    }),
    silhouette: Object.freeze({
      minMaxElevationDeg: 12,
      minContrastRatio: 1.25,
      minSkyOpenness: 0.18,
      requireUnfilteredOpenSky: false,
    }),
    landmark: Object.freeze({
      minLandmarks: 2,
      minCoveragePct: 50,
      minQuadrantCoveragePct: 30,
      targetCoveragePct: 80,
    }),
    craft: Object.freeze({
      maxBatches: 220,
      maxTriangles: 2_000_000,
      minTrisPerSqm: 8,
      targetTrisPerSqm: 38,
      minPlayableTrisPerSqm: 6,
      minMicroMesoTrimRatio: 0.50,
      minMicroMesoAreaRatio: 0.06,
      minTrimTrisPerSqm: 5,
      requireUltraPbrPack: false,
      minPbrProfiles: 3,
      minPbrProbes: 3,
      maxVisualOnlyPct: 10,
      maxSolidOnlyPct: 3,
    }),
    event: Object.freeze({
      minNodes: 3,
      minReachablePct: 100,
      minClearancePct: 66,
      minFlankPct: 66,
      minLandmarkFramedPct: 60,
      minNodeSpacing: 10,
    }),
  }),
  grand: Object.freeze({
    minOverallScore: 70,
    minDimensionScores: Object.freeze({
      scale: 70,
      silhouette: 60,
      landmarkAnchoring: 65,
      layering: 65,
      colorAndMaterial: 65,
      craft: 65,
      eventReadiness: 65,
    }),
    p0: Object.freeze({
      maxMeanSaturation: 0.46,
      maxP95Saturation: 0.78,
      maxMeanChroma: 0.30,
      maxP95Chroma: 0.65,
      maxEyeEmissiveFraction: 0.05,
      maxEyeLightnessStd: 0.22,
      maxEyeQuietRatio: 1.05,
      maxDegenerateRatio: 0.01,
    }),
    scale: Object.freeze({
      minAreaSqm: REFERENCE_ARENA_AREA_SQM * 2, // >= 6,672 m^2 (>= 2.0x harbor)
      targetAreaSqm: 9152,
      minAreaVsHarbor: 2.0,
      minVerticalSpan: 20,
      targetVerticalSpan: 38,
      minVistaRatio: 1.8,
      targetVistaRatio: 3.0,
    }),
    silhouette: Object.freeze({
      minMaxElevationDeg: 18,
      minContrastRatio: 1.40,
      minSkyOpenness: 0.35,
      requireUnfilteredOpenSky: true,
    }),
    landmark: Object.freeze({
      minLandmarks: 5,
      minCoveragePct: 75,
      minQuadrantCoveragePct: 55,
      targetCoveragePct: 90,
    }),
    craft: Object.freeze({
      maxBatches: 220,
      maxTriangles: 2_000_000,
      minTrisPerSqm: 55,
      targetTrisPerSqm: 95,
      minPlayableTrisPerSqm: 40,
      minMicroMesoTrimRatio: 0.85,
      minMicroMesoAreaRatio: 0.24,
      minTrimTrisPerSqm: 38,
      requireUltraPbrPack: true,
      minPbrProfiles: 5,
      minPbrProbes: 5,
      maxVisualOnlyPct: 10,
      maxSolidOnlyPct: 3,
    }),
    event: Object.freeze({
      minNodes: 5,
      minReachablePct: 100,
      minClearancePct: 80,
      minFlankPct: 80,
      minLandmarkFramedPct: 80,
      minNodeSpacing: 18,
    }),
  }),
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v, digits = 3) => (Number.isFinite(v) ? +v.toFixed(digits) : null);
const lerpScore = (val, lo, hi, scoreLo = 0, scoreHi = 100) => {
  if (!Number.isFinite(val)) return scoreLo;
  if (hi === lo) return val >= hi ? scoreHi : scoreLo;
  const t = clamp((val - lo) / (hi - lo), 0, 1);
  return scoreLo + t * (scoreHi - scoreLo);
};
const bandScore = (val, idealLo, idealHi, hardLo, hardHi) => {
  if (!Number.isFinite(val)) return 0;
  if (val >= idealLo && val <= idealHi) return 100;
  if (val < idealLo) return lerpScore(val, hardLo, idealLo, 0, 100);
  return lerpScore(val, hardHi, idealHi, 0, 100);
};

function linToSrgb(c) {
  const x = clamp(c, 0, 1);
  return x <= 0.0031308 ? 12.92 * x : 1.055 * (x ** (1 / 2.4)) - 0.055;
}

// Perceptually uniform CIE 1976 L* normalized to [0, 1].
function cieLightness(linearY) {
  const y = clamp(linearY, 0, 1);
  const f = y > 0.008856 ? Math.cbrt(y) : 7.787 * y + 16 / 116;
  return clamp(1.16 * f - 0.16, 0, 1);
}

function rgbToHsvChroma(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const s = max <= 1e-6 ? 0 : chroma / max;
  let h = 0;
  if (chroma > 1e-6) {
    if (max === r) h = ((g - b) / chroma + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / chroma + 2) / 6;
    else h = ((r - g) / chroma + 4) / 6;
  }
  return [h, s, max, chroma];
}

function classifyMaterialKey(mesh, mat) {
  const name = mat?.name || '';
  if (name.startsWith('World / ')) return name.slice(8).trim().toLowerCase();
  if (mat?.userData?.worldSurface) return String(mat.userData.worldSurface).toLowerCase();
  const text = `${name} ${mesh?.name || ''}`.toLowerCase();
  if (/emissive|neon|beacon|lantern|glow|lamp|clock.?face|dial/.test(text)) return 'emissive';
  if (/water|ocean|canal|fjord|sea|puddle|mirror/.test(text)) return 'water';
  if (/glass|skylight|window/.test(text)) return 'glass';
  if (/pave|road|cobble|floor|ground|deck|promenade/.test(text)) return 'pave';
  if (/plaster|stucco|lime|facade/.test(text)) return 'plaster';
  if (/stone|granite|brick|masonry|rock|cliff|concrete|precast|sandstone/.test(text)) return 'stone';
  if (/wood|timber|plank|hull|crate|barrel/.test(text)) return 'wood';
  if (/metal|steel|iron|brass|bronze|copper|crane|gantry|rail|pipe/.test(text)) return 'metal';
  if (/roof|tile|slate|dome|spire/.test(text)) return 'roof';
  if (/fabric|awning|cloth|sail|banner|canopy/.test(text)) return 'fabric';
  if (/leaf|foliage|tree|pine|cypress|bush|hedge|plant|lotus/.test(text)) return 'leaf';
  if (/dark|shadow|interior/.test(text)) return 'dark';
  return name ? `custom:${name.slice(0, 24).toLowerCase()}` : 'custom';
}

function isSkyOrFxMesh(mesh, mat) {
  if (!mat) return true;
  if (mat.depthWrite === false || mat.transparent || mat.side === T.BackSide) return true;
  const text = `${mesh?.name || ''} ${mat?.name || ''}`.toLowerCase();
  return /\bsky\b|skydome|skybox|cloud|godray|sun.?halo|sun.?disc|starfield|dust|mote|beam|flare|glow.?halo|bird|seagull|discharge/.test(text);
}

function isMaterialEmissive(mat, key) {
  if (key === 'emissive') return true;
  if (!mat?.emissive) return false;
  const intensity = Number.isFinite(mat.emissiveIntensity) ? mat.emissiveIntensity : 1;
  return (mat.emissive.r + mat.emissive.g + mat.emissive.b) * intensity > 0.35;
}

function histPercentile(bins, total, p) {
  if (total <= 0) return 0;
  const target = total * p;
  let acc = 0;
  for (let i = 0; i < bins.length; i++) {
    acc += bins[i];
    if (acc >= target) return (i + 0.5) / bins.length;
  }
  return 1;
}

function nearestOpenPoint(world, tx, tz) {
  if (playerFits(world, tx, 0, tz)) return { x: tx, z: tz };
  const b = world.bounds;
  for (let r = 1; r <= 24; r += 1) {
    const steps = Math.max(8, Math.round(2 * Math.PI * r));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      const x = clamp(tx + Math.cos(a) * r, b.minX + 0.6, b.maxX - 0.6);
      const z = clamp(tz + Math.sin(a) * r, b.minZ + 0.6, b.maxZ - 0.6);
      if (playerFits(world, x, 0, z)) return { x, z };
    }
  }
  const sp = world.spawnPoints?.[0];
  return sp ? { x: sp.x, z: sp.z } : { x: tx, z: tz };
}

function pointInTriangleXZ(px, pz, ax, az, bx, bz, cx, cz) {
  const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
  const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
  const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

function markOverheadCeiling(vantages, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
  const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
  const avgY = (ay + by + cy) / 3;
  for (let v = 0; v < vantages.length; v++) {
    const o = vantages[v];
    if (o.hasOverheadCeiling || avgY <= o.y + 1.5) continue;
    if (o.x < minX || o.x > maxX || o.z < minZ || o.z > maxZ) continue;
    if (pointInTriangleXZ(o.x, o.z, ax, az, bx, bz, cx, cz)) {
      o.hasOverheadCeiling = true;
      for (let k = 0; k < 72; k++) {
        if (o.rawBins[k] < 72) o.rawBins[k] = 72;
      }
    }
  }
}

function collectVantages(world) {
  const b = world.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const qw = (b.maxX - b.minX) * 0.25;
  const qd = (b.maxZ - b.minZ) * 0.25;
  const eyeY = eyeHeight(0);
  const targets = [
    [cx, cz],
    [cx + qw, cz - qd],
    [cx - qw, cz - qd],
    [cx + qw, cz + qd],
    [cx - qw, cz + qd],
  ];
  return targets.map(([x, z]) => {
    const p = nearestOpenPoint(world, x, z);
    return {
      x: p.x,
      y: eyeY,
      z: p.z,
      hasOverheadCeiling: false,
      archBins: new Float64Array(72), // Horizon elevation (r >= 7.5m, excluding flat high ceiling slabs)
      rawBins: new Float64Array(72),  // Unfiltered sky occlusion (r >= 5.0m, includes ceilings/overhangs)
    };
  });
}

function stampSkylinePoint(vantages, px, py, pz, isOverheadCeiling) {
  for (let v = 0; v < vantages.length; v++) {
    const o = vantages[v];
    if (py <= o.y + 0.05) continue;
    const dx = px - o.x;
    const dz = pz - o.z;
    const r = Math.hypot(dx, dz);
    if (r < 5.0 || r > 155) continue;
    const elev = Math.atan2(py - o.y, r) * (180 / Math.PI);
    let ang = Math.atan2(dz, dx);
    if (ang < 0) ang += Math.PI * 2;
    const bin = Math.min(71, Math.floor((ang / (Math.PI * 2)) * 72));
    if (elev > o.rawBins[bin]) o.rawBins[bin] = elev;
    if (!isOverheadCeiling && r >= 7.5 && elev > o.archBins[bin]) {
      o.archBins[bin] = elev;
    }
  }
}

function stampSkylineEdge(vantages, ax, ay, az, bx, by, bz, isOverheadCeiling) {
  for (let v = 0; v < vantages.length; v++) {
    const o = vantages[v];
    const dax = ax - o.x, daz = az - o.z;
    const dbx = bx - o.x, dbz = bz - o.z;
    const ra = Math.hypot(dax, daz);
    const rb = Math.hypot(dbx, dbz);
    if ((ra < 5.0 && rb < 5.0) || (ra > 155 && rb > 155)) continue;
    const ta = Math.atan2(daz, dax);
    const tb = Math.atan2(dbz, dbx);
    let dTheta = tb - ta;
    if (dTheta > Math.PI) dTheta -= Math.PI * 2;
    else if (dTheta < -Math.PI) dTheta += Math.PI * 2;
    const steps = Math.min(18, Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 36))));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = ax + (bx - ax) * t;
      const py = ay + (by - ay) * t;
      const pz = az + (bz - az) * t;
      if (py <= o.y + 0.05) continue;
      const dx = px - o.x, dz = pz - o.z;
      const r = Math.hypot(dx, dz);
      if (r < 5.0 || r > 155) continue;
      const elev = Math.atan2(py - o.y, r) * (180 / Math.PI);
      let ang = Math.atan2(dz, dx);
      if (ang < 0) ang += Math.PI * 2;
      const bin = Math.min(71, Math.floor((ang / (Math.PI * 2)) * 72));
      if (elev > o.rawBins[bin]) o.rawBins[bin] = elev;
      if (!isOverheadCeiling && r >= 7.5 && elev > o.archBins[bin]) {
        o.archBins[bin] = elev;
      }
    }
  }
}

function analyzeSceneGeometry(scene, world, vantages) {
  scene.updateMatrixWorld(true);
  const b = world.bounds;
  const cxBounds = (b.minX + b.maxX) / 2;
  const czBounds = (b.minZ + b.maxZ) / 2;

  // 2m heightmap inside playable bounds for automatic landmark peak discovery & authored peak verification.
  const hmStep = 2;
  const hmCols = Math.max(1, Math.ceil((b.maxX - b.minX) / hmStep));
  const hmRows = Math.max(1, Math.ceil((b.maxZ - b.minZ) / hmStep));
  const heightMap = new Float32Array(hmCols * hmRows);

  // 72-sector interior architectural height profile (inner 84% of playable footprint, excluding flat ceilings).
  const interiorHeightBins = new Float64Array(72);
  const innerMarginX = (b.maxX - b.minX) * 0.08;
  const innerMarginZ = (b.maxZ - b.minZ) * 0.08;
  const inMinX = b.minX + innerMarginX, inMaxX = b.maxX - innerMarginX;
  const inMinZ = b.minZ + innerMarginZ, inMaxZ = b.maxZ - innerMarginZ;

  const bands = {
    plinth: { lo: 0.05, hi: 0.75, area: 0, tris: 0, lSum: 0, lSqSum: 0 },
    eye: { lo: 0.90, hi: 1.90, area: 0, tris: 0, lSum: 0, lSqSum: 0, emissiveArea: 0 },
    upper: { lo: 2.40, hi: Infinity, area: 0, tris: 0, lSum: 0, lSqSum: 0 },
  };
  const bPlinth = bands.plinth;
  const bEye = bands.eye;
  const bUpper = bands.upper;
  const scaleBuckets = {
    macroArea: 0, mesoArea: 0, microArea: 0,
    macroTris: 0, mesoTris: 0, microTris: 0,
    totalArchArea: 0, totalArchTris: 0,
    playableOpaqueTris: 0,
  };

  const tierLightness = {
    ground: { area: 0, lSum: 0 },
    wall: { area: 0, lSum: 0 },
    accent: { area: 0, lSum: 0 },
  };
  const satBins = new Float64Array(100);
  const chromaBins = new Float64Array(100);
  const lightBins = new Float64Array(100);
  const hueBins = new Float64Array(12);
  let satAreaTotal = 0;
  let satAreaSum = 0;
  let chromaAreaSum = 0;
  let accentHighChromaArea = 0;
  let lightAreaTotal = 0;
  let hueWeightTotal = 0;

  const materialAreas = new Map();
  let playableMinY = Infinity;
  let playableMaxY = -Infinity;
  let vistaMaxRadius = 0;
  let nanVertices = 0;
  let totalOpaqueTris = 0;
  let degenerateTris = 0;

  const instMat = new T.Matrix4();
  const worldMat = new T.Matrix4();

  scene.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    const g = mesh.geometry;
    const posAttr = g.attributes.position;
    const posArr = posAttr.array;
    const colAttr = g.attributes.color;
    const colArr = colAttr?.array;
    const colNormalized = Boolean(colAttr?.normalized);
    const colScale = !colAttr ? 1 : colNormalized
      ? (colArr instanceof Uint16Array ? 1 / 65535 : colArr instanceof Uint8Array ? 1 / 255 : 1)
      : 1;
    const ixArr = g.index?.array;
    const instances = mesh.isInstancedMesh ? mesh.count : 1;
    const { start, count } = g.drawRange;
    const limit = Math.min(start + count, ixArr ? ixArr.length : posAttr.count);
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = Array.isArray(mesh.material)
      ? g.groups.map(gr => ({
          mat: materials[gr.materialIndex],
          lo: Math.max(start, gr.start),
          hi: Math.min(limit, gr.start + gr.count),
        }))
      : [{ mat: materials[0], lo: start, hi: limit }];

    // Always validate NaN/Infinity across every geometry in the scene.
    for (let i = 0; i < posAttr.count * 3; i++) {
      if (!Number.isFinite(posArr[i])) nanVertices++;
    }
    const normAttr = g.attributes.normal;
    if (normAttr) {
      const nArr = normAttr.array;
      for (let i = 0; i < normAttr.count * 3; i++) {
        if (!Number.isFinite(nArr[i])) nanVertices++;
      }
    }

    for (const grp of groups) {
      const mat = grp.mat;
      if (!mat?.visible || grp.lo >= grp.hi || instances <= 0) continue;
      if (isSkyOrFxMesh(mesh, mat)) continue;

      const key = classifyMaterialKey(mesh, mat);
      const isWater = key === 'water';
      const isEmissive = isMaterialEmissive(mat, key);
      const useVertexColor = Boolean(colAttr && mat.vertexColors);
      const mr = mat.color ? mat.color.r : 1;
      const mg = mat.color ? mat.color.g : 1;
      const mb = mat.color ? mat.color.b : 1;

      for (let copy = 0; copy < instances; copy++) {
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(copy, instMat);
          worldMat.multiplyMatrices(mesh.matrixWorld, instMat);
        } else {
          worldMat.copy(mesh.matrixWorld);
        }
        const e = worldMat.elements;
        const e0 = e[0], e1 = e[1], e2 = e[2];
        const e4 = e[4], e5 = e[5], e6 = e[6];
        const e8 = e[8], e9 = e[9], e10 = e[10];
        const e12 = e[12], e13 = e[13], e14 = e[14];

        for (let i = grp.lo; i + 2 < grp.hi; i += 3) {
          const ia = ixArr ? ixArr[i] : i;
          const ib = ixArr ? ixArr[i + 1] : i + 1;
          const ic = ixArr ? ixArr[i + 2] : i + 2;
          const pa = ia * 3, pb = ib * 3, pc = ic * 3;

          const x0 = posArr[pa], y0 = posArr[pa + 1], z0 = posArr[pa + 2];
          const x1 = posArr[pb], y1 = posArr[pb + 1], z1 = posArr[pb + 2];
          const x2 = posArr[pc], y2 = posArr[pc + 1], z2 = posArr[pc + 2];

          const ax = e0 * x0 + e4 * y0 + e8 * z0 + e12;
          const ay = e1 * x0 + e5 * y0 + e9 * z0 + e13;
          const az = e2 * x0 + e6 * y0 + e10 * z0 + e14;

          const bx = e0 * x1 + e4 * y1 + e8 * z1 + e12;
          const by = e1 * x1 + e5 * y1 + e9 * z1 + e13;
          const bz = e2 * x1 + e6 * y1 + e10 * z1 + e14;

          const cx = e0 * x2 + e4 * y2 + e8 * z2 + e12;
          const cy = e1 * x2 + e5 * y2 + e9 * z2 + e13;
          const cz = e2 * x2 + e6 * y2 + e10 * z2 + e14;

          const abx = bx - ax, aby = by - ay, abz = bz - az;
          const acx = cx - ax, acy = cy - ay, acz = cz - az;
          const nx = aby * acz - abz * acy;
          const ny = abz * acx - abx * acz;
          const nz = abx * acy - aby * acx;
          const doubleArea = Math.hypot(nx, ny, nz);
          totalOpaqueTris++;
          if (!Number.isFinite(doubleArea) || doubleArea < 1e-8) {
            degenerateTris++;
            continue;
          }
          const area = 0.5 * doubleArea;
          const absNy = Math.abs(ny) / doubleArea;

          const mx = (ax + bx + cx) / 3;
          const my = (ay + by + cy) / 3;
          const mz = (az + bz + cz) / 3;
          const minY = Math.min(ay, by, cy);
          const maxY = Math.max(ay, by, cy);

          // Open-world vista extent outside sky domes (filter absurd >550m planes).
          const horizDist = Math.hypot(mx - cxBounds, mz - czBounds);
          if (horizDist <= 550) {
            const radA = Math.hypot(ax - cxBounds, az - czBounds);
            const radB = Math.hypot(bx - cxBounds, bz - czBounds);
            const radC = Math.hypot(cx - cxBounds, cz - czBounds);
            const localR = Math.min(550, Math.max(radA, radB, radC));
            if (localR > vistaMaxRadius) vistaMaxRadius = localR;
          }

          // Skyline elevation profile (fast path for micro-triangles, full edge sweep for large faces).
          if (!isWater && maxY > 1.7 && horizDist <= 155) {
            const isOverheadCeiling = absNy > 0.85 && minY > 8.5;
            if (area >= 1.5 && my > 3.5) {
              markOverheadCeiling(vantages, ax, ay, az, bx, by, bz, cx, cy, cz);
            }
            if (area >= 0.08) {
              stampSkylineEdge(vantages, ax, ay, az, bx, by, bz, isOverheadCeiling);
              stampSkylineEdge(vantages, bx, by, bz, cx, cy, cz, isOverheadCeiling);
              stampSkylineEdge(vantages, cx, cy, cz, ax, ay, az, isOverheadCeiling);
            } else {
              // Stamp highest vertex of tiny architectural detail.
              if (ay >= by && ay >= cy) stampSkylinePoint(vantages, ax, ay, az, isOverheadCeiling);
              else if (by >= cy) stampSkylinePoint(vantages, bx, by, bz, isOverheadCeiling);
              else stampSkylinePoint(vantages, cx, cy, cz, isOverheadCeiling);
            }
          }

          const inPlayable =
            mx >= b.minX - 2 && mx <= b.maxX + 2 &&
            mz >= b.minZ - 2 && mz <= b.maxZ + 2;
          if (!inPlayable) continue;
          scaleBuckets.playableOpaqueTris += 1;

          if (minY < playableMinY) playableMinY = minY;
          if (maxY > playableMaxY) playableMaxY = maxY;

          // Record heightmap peak for landmark detection & interior relief profile (skip water/ground).
          if (!isWater && maxY >= 2.0) {
            const isOverheadCeiling = absNy > 0.85 && minY > 8.5;
            const isSuspendedRafter = minY >= 13.0 && (maxY - minY) < 5.0;
            if (!isOverheadCeiling && !isSuspendedRafter) {
              if (area >= 4.0 && absNy < 0.7) {
                // Rasterize large vertical wall faces across their 2m grid footprint so flat walls don't look like isolated point peaks.
                const x0 = clamp(Math.floor((Math.min(ax, bx, cx) - b.minX) / hmStep), 0, hmCols - 1);
                const x1 = clamp(Math.floor((Math.max(ax, bx, cx) - b.minX) / hmStep), 0, hmCols - 1);
                const z0 = clamp(Math.floor((Math.min(az, bz, cz) - b.minZ) / hmStep), 0, hmRows - 1);
                const z1 = clamp(Math.floor((Math.max(az, bz, cz) - b.minZ) / hmStep), 0, hmRows - 1);
                if ((x1 - x0 + 1) * (z1 - z0 + 1) <= 120) {
                  for (let hz = z0; hz <= z1; hz++) {
                    const rowOff = hz * hmCols;
                    for (let hx = x0; hx <= x1; hx++) {
                      if (maxY > heightMap[rowOff + hx]) heightMap[rowOff + hx] = maxY;
                    }
                  }
                } else {
                  const hx = clamp(Math.floor((mx - b.minX) / hmStep), 0, hmCols - 1);
                  const hz = clamp(Math.floor((mz - b.minZ) / hmStep), 0, hmRows - 1);
                  if (maxY > heightMap[hz * hmCols + hx]) heightMap[hz * hmCols + hx] = maxY;
                }
              } else {
                const hx = clamp(Math.floor((mx - b.minX) / hmStep), 0, hmCols - 1);
                const hz = clamp(Math.floor((mz - b.minZ) / hmStep), 0, hmRows - 1);
                const idx = hz * hmCols + hx;
                if (maxY > heightMap[idx]) heightMap[idx] = maxY;
              }
              if (mx >= inMinX && mx <= inMaxX && mz >= inMinZ && mz <= inMaxZ && horizDist >= 3.0) {
                let ang = Math.atan2(mz - czBounds, mx - cxBounds);
                if (ang < 0) ang += Math.PI * 2;
                const sBin = Math.min(71, Math.floor((ang / (Math.PI * 2)) * 72));
                if (maxY > interiorHeightBins[sBin]) interiorHeightBins[sBin] = maxY;
              }
            }
          }

          // Material diversity area ledger.
          materialAreas.set(key, (materialAreas.get(key) ?? 0) + area);

          // Linear RGB -> CIE L* perceptual lightness & sRGB HSV/Chroma (inline for zero per-tri allocation).
          let lr = mr, lg = mg, lb = mb;
          if (useVertexColor) {
            const vr = (colArr[pa] + colArr[pb] + colArr[pc]) * (colScale / 3);
            const vg = (colArr[pa + 1] + colArr[pb + 1] + colArr[pc + 1]) * (colScale / 3);
            const vb = (colArr[pa + 2] + colArr[pb + 2] + colArr[pc + 2]) * (colScale / 3);
            lr = clamp(vr * mr, 0, 1);
            lg = clamp(vg * mg, 0, 1);
            lb = clamp(vb * mb, 0, 1);
          } else {
            lr = clamp(lr, 0, 1);
            lg = clamp(lg, 0, 1);
            lb = clamp(lb, 0, 1);
          }
          const linearY = clamp(0.2126 * lr + 0.7152 * lg + 0.0722 * lb, 0, 1);
          const lStar = cieLightness(linearY);
          const sr = linToSrgb(lr);
          const sg = linToSrgb(lg);
          const sb = linToSrgb(lb);
          const cMax = sr > sg ? (sr > sb ? sr : sb) : (sg > sb ? sg : sb);
          const cMin = sr < sg ? (sr < sb ? sr : sb) : (sg < sb ? sg : sb);
          const chroma = cMax - cMin;
          const sat = cMax <= 1e-6 ? 0 : chroma / cMax;
          let hue = 0;
          if (chroma > 1e-6) {
            if (cMax === sr) hue = ((sg - sb) / chroma + (sg < sb ? 6 : 0)) / 6;
            else if (cMax === sg) hue = ((sb - sr) / chroma + 2) / 6;
            else hue = ((sr - sg) / chroma + 4) / 6;
          }

          // Color & 3-tier value statistics (non-emissive opaque surfaces).
          if (!isEmissive) {
            const sBin = Math.min(99, Math.floor(sat * 100));
            satBins[sBin] += area;
            const cBin = Math.min(99, Math.floor(chroma * 100));
            chromaBins[cBin] += area;
            satAreaTotal += area;
            satAreaSum += sat * area;
            chromaAreaSum += chroma * area;
            if (chroma > 0.36 && sat > 0.45) accentHighChromaArea += area;

            const lBin = Math.min(99, Math.floor(lStar * 100));
            lightBins[lBin] += area;
            lightAreaTotal += area;

            if (sat >= 0.12 && chroma >= 0.06) {
              const hBin = Math.min(11, Math.floor(hue * 12));
              const w = area * chroma;
              hueBins[hBin] += w;
              hueWeightTotal += w;
            }

            // 3-Tier Value Classification: Ground vs Walls vs Upper Roofs/Accents.
            if (key === 'pave' || isWater || (absNy > 0.85 && my < 0.25)) {
              tierLightness.ground.area += area;
              tierLightness.ground.lSum += lStar * area;
            } else if (key === 'roof' || key === 'fabric' || key === 'metal' || key === 'leaf' || key === 'glass' || chroma > 0.32) {
              tierLightness.accent.area += area;
              tierLightness.accent.lSum += lStar * area;
            } else {
              tierLightness.wall.area += area;
              tierLightness.wall.lSum += lStar * area;
            }
          }

          // Vertical Layering & Eye-Level Quiet Zone (exclude flat ground floor & water).
          const isFlatGround = absNy > 0.85 && my < 0.25;
          if (!isWater && !isFlatGround) {
            scaleBuckets.totalArchArea += area;
            scaleBuckets.totalArchTris += 1;
            if (area >= 1.0) {
              scaleBuckets.macroArea += area;
              scaleBuckets.macroTris += 1;
            } else if (area >= 0.08) {
              scaleBuckets.mesoArea += area;
              scaleBuckets.mesoTris += 1;
            } else {
              scaleBuckets.microArea += area;
              scaleBuckets.microTris += 1;
            }

            const spanY = maxY - minY;
            const flatY = spanY < 1e-4;
            const lStarSq = lStar * lStar;
            // Plinth (0.05..0.75m)
            let ov = flatY ? (my >= bPlinth.lo && my < bPlinth.hi ? 1 : 0) : (Math.min(maxY, bPlinth.hi) - Math.max(minY, bPlinth.lo)) / spanY;
            if (ov > 0) {
              const wArea = area * ov;
              bPlinth.area += wArea;
              bPlinth.tris += ov;
              bPlinth.lSum += lStar * wArea;
              bPlinth.lSqSum += lStarSq * wArea;
            }
            // Eye-Level Quiet Zone (0.90..1.90m)
            ov = flatY ? (my >= bEye.lo && my < bEye.hi ? 1 : 0) : (Math.min(maxY, bEye.hi) - Math.max(minY, bEye.lo)) / spanY;
            if (ov > 0) {
              const wArea = area * ov;
              bEye.area += wArea;
              bEye.tris += ov;
              bEye.lSum += lStar * wArea;
              bEye.lSqSum += lStarSq * wArea;
              if (isEmissive) bEye.emissiveArea += wArea;
            }
            // Upper Frieze (>2.40m)
            ov = flatY ? (my >= bUpper.lo ? 1 : 0) : (maxY - Math.max(minY, bUpper.lo)) / spanY;
            if (ov > 0) {
              const wArea = area * ov;
              bUpper.area += wArea;
              bUpper.tris += ov;
              bUpper.lSum += lStar * wArea;
              bUpper.lSqSum += lStarSq * wArea;
            }
          }
        }
      }
    }
  });

  return {
    heightMap,
    interiorHeightBins,
    hmStep,
    hmCols,
    hmRows,
    bands,
    scaleBuckets,
    tierLightness,
    satBins,
    chromaBins,
    lightBins,
    hueBins,
    satAreaTotal,
    satAreaSum,
    chromaAreaSum,
    accentHighChromaArea,
    lightAreaTotal,
    hueWeightTotal,
    materialAreas,
    playableMinY: Number.isFinite(playableMinY) ? playableMinY : 0,
    playableMaxY: Number.isFinite(playableMaxY) ? playableMaxY : 0,
    vistaMaxRadius,
    nanVertices,
    totalOpaqueTris,
    degenerateTris,
  };
}

function countClimbableTiers(world) {
  const tiers = [0];
  const tops = [...new Set((world.blocks ?? []).map(b => b.top).filter(t => t > 0.35 && t <= 12))].sort((a, b) => a - b);
  for (const top of tops) {
    const matching = world.blocks.filter(b => Math.abs(b.top - top) < 1e-4);
    let walkable = false;
    for (const blk of matching) {
      const mx = (blk.minX + blk.maxX) / 2;
      const mz = (blk.minZ + blk.maxZ) / 2;
      if (playerFits(world, mx, top, mz)) {
        walkable = true;
        break;
      }
      for (const sx of [-0.3, 0.3]) {
        for (const sz of [-0.3, 0.3]) {
          const px = mx + (blk.maxX - blk.minX) * sx;
          const pz = mz + (blk.maxZ - blk.minZ) * sz;
          if (playerFits(world, px, top, pz)) {
            walkable = true;
            break;
          }
        }
        if (walkable) break;
      }
      if (walkable) break;
    }
    if (!walkable) continue;
    if (tiers.every(existing => Math.abs(existing - top) >= 0.65)) {
      tiers.push(top);
    }
  }
  return tiers.length;
}

function autoDetectLandmarks(world, geom) {
  const { heightMap, hmStep, hmCols, hmRows } = geom;
  const b = world.bounds;
  const minSep = Math.max(11, 0.17 * Math.min(b.maxX - b.minX, b.maxZ - b.minZ));
  const nonZero = [];
  for (let i = 0; i < heightMap.length; i++) {
    if (heightMap[i] >= 2.0) nonZero.push(heightMap[i]);
  }
  nonZero.sort((a, c) => a - c);
  const globalMedianH = nonZero.length ? nonZero[Math.floor(nonZero.length / 2)] : 0;

  const candidates = [];
  for (let hz = 0; hz < hmRows; hz++) {
    for (let hx = 0; hx < hmCols; hx++) {
      const h = heightMap[hz * hmCols + hx];
      if (h < 5.5) continue;
      let isPeak = true;
      let nbSum = 0;
      let nbCount = 0;
      for (let dz = -2; dz <= 2 && isPeak; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = hx + dx, nz = hz + dz;
          if (nx >= 0 && nx < hmCols && nz >= 0 && nz < hmRows) {
            const nh = heightMap[nz * hmCols + nx];
            if (nh > h + 0.05) {
              isPeak = false;
              break;
            }
            if (nh >= 2.0) {
              nbSum += nh;
              nbCount++;
            }
          }
        }
      }
      if (!isPeak) continue;
      const nbMean = nbCount > 0 ? nbSum / nbCount : 0;
      // Topographic prominence: reject flat uniform perimeter walls where peak == surrounding wall height.
      const prominence = Math.max(h - nbMean, h - globalMedianH);
      if (prominence < 1.5) continue;
      candidates.push({
        x: b.minX + (hx + 0.5) * hmStep,
        z: b.minZ + (hz + 0.5) * hmStep,
        peakY: h,
        prominence,
      });
    }
  }
  candidates.sort((a, c) => (c.peakY + c.prominence) - (a.peakY + a.prominence));
  const picked = [];
  for (const c of candidates) {
    if (picked.every(p => Math.hypot(p.center[0] - c.x, p.center[2] - c.z) >= minSep)) {
      picked.push({
        id: `auto-peak-${picked.length + 1}`,
        name: `Peak #${picked.length + 1}`,
        center: [round(c.x, 2), 0, round(c.z, 2)],
        peakY: round(c.peakY, 2),
        radius: 3.5,
      });
      if (picked.length >= 6) break;
    }
  }
  return picked;
}

function verifyLandmarkGeometry(landmarks, world, geom) {
  const { heightMap, hmStep, hmCols, hmRows } = geom;
  const b = world.bounds;
  return landmarks.filter(lm => {
    const [lx, , lz] = lm.center;
    const rad = Math.max(4, lm.radius ?? 5);
    const x0 = clamp(Math.floor((lx - rad - b.minX) / hmStep), 0, hmCols - 1);
    const x1 = clamp(Math.floor((lx + rad - b.minX) / hmStep), 0, hmCols - 1);
    const z0 = clamp(Math.floor((lz - rad - b.minZ) / hmStep), 0, hmRows - 1);
    const z1 = clamp(Math.floor((lz + rad - b.minZ) / hmStep), 0, hmRows - 1);
    let actualMax = 0;
    for (let hz = z0; hz <= z1; hz++) {
      for (let hx = x0; hx <= x1; hx++) {
        const h = heightMap[hz * hmCols + hx];
        if (h > actualMax) actualMax = h;
      }
    }
    return actualMax >= Math.max(4.0, (lm.peakY ?? 6) * 0.55);
  });
}

function summarizeBins(bins) {
  const arr = Array.from(bins);
  const sorted = [...arr].sort((a, b) => a - b);
  const maxElev = sorted[sorted.length - 1];
  const medianElev = (sorted[35] + sorted[36]) / 2;
  const contrastRatio = maxElev / Math.max(medianElev, 4.0);

  const span = Math.max(45, maxElev);
  const hist = new Float64Array(10);
  for (const deg of arr) {
    const idx = Math.min(9, Math.floor((deg / span) * 10));
    hist[idx]++;
  }
  let entropy = 0;
  for (let i = 0; i < 10; i++) {
    if (hist[i] > 0) {
      const p = hist[i] / 72;
      entropy -= p * Math.log(p);
    }
  }
  const normEntropy = entropy / Math.log(10);

  let diffSq = 0;
  let opennessSum = 0;
  let openCount = 0;
  for (let i = 0; i < 72; i++) {
    const d = arr[(i + 1) % 72] - arr[i];
    diffSq += d * d;
    opennessSum += clamp(1 - arr[i] / 65, 0, 1);
    if (arr[i] < 38) openCount++;
  }
  return {
    maxElev,
    medianElev,
    contrastRatio,
    normEntropy,
    rhythmMod: Math.sqrt(diffSq / 72),
    skyOpenness: opennessSum / 72,
    openHorizonPct: (100 * openCount) / 72,
  };
}

function evaluateSilhouette(vantages, geom, policy) {
  const archStats = vantages.map(v => summarizeBins(v.archBins));
  const rawStats = vantages.map(v => summarizeBins(v.rawBins));
  const meanOf = (list, key) => list.reduce((s, r) => s + r[key], 0) / list.length;

  const maxElevationDeg = Math.max(...archStats.map(r => r.maxElev));
  const medianElevationDeg = meanOf(archStats, 'medianElev');
  const rawSkylineContrast = meanOf(archStats, 'contrastRatio');
  const rawSilhouetteEntropy = meanOf(archStats, 'normEntropy');
  const rawRhythmMod = meanOf(archStats, 'rhythmMod');
  const archSkyOpenness = meanOf(archStats, 'skyOpenness');
  const rawSkyOpenness = meanOf(rawStats, 'skyOpenness');

  // Interior architectural vertical relief (for enclosed halls / deep skyscraper canyons on arena tier).
  // Uses the 2D spatial height distribution inside the inner 76% of playable bounds so perimeter piers
  // cannot mask interior bridges, turbines, and substations.
  const { heightMap, hmCols, hmRows } = geom;
  const xPad = Math.max(1, Math.floor(hmCols * 0.12));
  const zPad = Math.max(1, Math.floor(hmRows * 0.12));
  const innerHeights = [];
  for (let hz = zPad; hz < hmRows - zPad; hz++) {
    for (let hx = xPad; hx < hmCols - xPad; hx++) {
      const h = heightMap[hz * hmCols + hx];
      if (h >= 2.0) innerHeights.push(h);
    }
  }
  innerHeights.sort((a, b) => a - b);
  const interiorMaxH = innerHeights.length ? innerHeights[innerHeights.length - 1] : 0;
  const interiorP95H = innerHeights.length ? innerHeights[Math.min(innerHeights.length - 1, Math.floor(innerHeights.length * 0.95))] : 0;
  const interiorMedianH = innerHeights.length ? innerHeights[Math.floor(innerHeights.length * 0.50)] : 0;
  const interiorP25H = innerHeights.length ? innerHeights[Math.floor(innerHeights.length * 0.25)] : 0;
  const interiorContrastRatio = interiorP95H / Math.max(interiorMedianH, 2.5);
  const interiorReliefRatio = interiorP95H / Math.max(interiorP25H, 2.5);
  const intSpan = Math.max(16, interiorMaxH);
  const intHist = new Float64Array(10);
  for (const h of innerHeights) intHist[Math.min(9, Math.floor((h / intSpan) * 10))]++;
  let intEnt = 0;
  if (innerHeights.length > 0) {
    for (let i = 0; i < 10; i++) {
      if (intHist[i] > 0) {
        const p = intHist[i] / innerHeights.length;
        intEnt -= p * Math.log(p);
      }
    }
  }
  const interiorEntropy = intEnt / Math.log(10);
  const intArr = Array.from(geom.interiorHeightBins);
  let intDiffSq = 0;
  for (let i = 0; i < 72; i++) {
    const d = intArr[(i + 1) % 72] - intArr[i];
    intDiffSq += d * d;
  }
  const interiorRhythmModM = Math.sqrt(intDiffSq / 72);

  // Enclosed arena hall / deep urban canyon mode is ONLY available when open-sky is not required (never on grand).
  const enclosedCeilingFraction = vantages.filter(v => v.hasOverheadCeiling).length / Math.max(1, vantages.length);
  const isEnclosedArena = !policy.silhouette.requireUnfilteredOpenSky &&
    (archSkyOpenness < policy.silhouette.minSkyOpenness || rawSkyOpenness < 0.08 || enclosedCeilingFraction >= 0.8);

  const effectiveSkyOpenness = policy.silhouette.requireUnfilteredOpenSky ? rawSkyOpenness : archSkyOpenness;
  const openHorizonPct = meanOf(policy.silhouette.requireUnfilteredOpenSky ? rawStats : archStats, 'openHorizonPct');

  const skylineContrastRatio = isEnclosedArena ? Math.max(interiorContrastRatio, interiorReliefRatio * 0.55) : rawSkylineContrast;
  const silhouetteEntropy = isEnclosedArena ? interiorEntropy : rawSilhouetteEntropy;
  const rhythmModulationDeg = isEnclosedArena ? interiorRhythmModM * 2.0 : rawRhythmMod;

  const checks = [];
  if (maxElevationDeg < policy.silhouette.minMaxElevationDeg) {
    checks.push(`maxElevationDeg ${round(maxElevationDeg, 1)} < ${policy.silhouette.minMaxElevationDeg}`);
  }
  if (isEnclosedArena) {
    if (interiorMaxH < 8.0) {
      checks.push(`enclosed interiorMaxH ${round(interiorMaxH, 1)}m < 8m (empty/flat interior)`);
    }
    if (interiorContrastRatio < 1.18 || interiorReliefRatio < 1.28) {
      checks.push(`enclosed interior relief P95/med=${round(interiorContrastRatio, 2)} (>=1.18), P95/P25=${round(interiorReliefRatio, 2)} (>=1.28)`);
    }
    if (interiorEntropy < 0.42) {
      checks.push(`enclosed interiorEntropy ${round(interiorEntropy, 3)} < 0.42`);
    }
  } else {
    if (skylineContrastRatio < policy.silhouette.minContrastRatio) {
      checks.push(`skylineContrastRatio ${round(skylineContrastRatio, 2)} < ${policy.silhouette.minContrastRatio}`);
    }
    if (effectiveSkyOpenness < policy.silhouette.minSkyOpenness) {
      checks.push(`skyOpenness ${round(effectiveSkyOpenness, 3)} < ${policy.silhouette.minSkyOpenness}`);
    }
  }

  const elevScore = lerpScore(maxElevationDeg, 6, 38, 0, 100);
  const contrastScore = bandScore(skylineContrastRatio, 1.50, 5.2, 1.05, 8.5);
  const entropyScore = bandScore(silhouetteEntropy, 0.42, 0.90, 0.10, 1.0);
  const rhythmScore = lerpScore(rhythmModulationDeg, 0.8, 5.5, 0, 100);
  const opennessScore = isEnclosedArena
    ? lerpScore(interiorMaxH, 6, 24, 20, 92)
    : bandScore(effectiveSkyOpenness, 0.36, 0.85, 0.10, 0.97);

  const rawScore =
    0.20 * elevScore +
    0.26 * contrastScore +
    0.22 * entropyScore +
    0.16 * rhythmScore +
    0.16 * opennessScore;

  return {
    score: round(rawScore, 1),
    checks,
    metrics: {
      mode: isEnclosedArena ? 'enclosed-interior' : 'open-horizon',
      maxElevationDeg: round(maxElevationDeg, 2),
      medianElevationDeg: round(medianElevationDeg, 2),
      skylineContrastRatio: round(skylineContrastRatio, 3),
      silhouetteEntropy: round(silhouetteEntropy, 3),
      rhythmModulationDeg: round(rhythmModulationDeg, 2),
      skyOpenness: round(effectiveSkyOpenness, 3),
      rawSkyOpenness: round(rawSkyOpenness, 3),
      openHorizonPct: round(openHorizonPct, 1),
      interiorMaxHM: round(interiorMaxH, 2),
      interiorContrastRatio: round(interiorContrastRatio, 3),
    },
  };
}

function canSeeLandmark(world, ox, oy, oz, lm) {
  const [lx, ly = 0, lz] = lm.center;
  const rad = Math.max(1.5, lm.radius ?? 3.5);
  const peakY = Math.max(lm.peakY ?? 8, ly + 4);
  const targets = [
    Math.max(ly + 4.5, peakY * 0.72),
    Math.max(ly + 5.0, peakY * 0.90),
  ];
  for (const ty of targets) {
    const dx = lx - ox;
    const dy = ty - oy;
    const dz = lz - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < rad + 1.0) return true;
    const stopDist = Math.max(0.5, dist - rad - 0.5);
    const hit = world.raycast(
      { x: ox, y: oy, z: oz },
      { x: dx / dist, y: dy / dist, z: dz / dist },
      stopDist,
    );
    if (hit === Infinity) return true;
  }
  return false;
}

function evaluateLandmarks(world, geom, mapResult, policy) {
  const authored = mapResult?.vesperaMeta?.landmarks;
  const landmarks = Array.isArray(authored) && authored.length > 0
    ? verifyLandmarkGeometry(authored, world, geom)
    : autoDetectLandmarks(world, geom);

  const b = world.bounds;
  const midX = (b.minX + b.maxX) / 2;
  const midZ = (b.minZ + b.maxZ) / 2;
  const quadrants = [
    { name: 'NE', x0: midX, x1: b.maxX, z0: b.minZ, z1: midZ },
    { name: 'NW', x0: b.minX, x1: midX, z0: b.minZ, z1: midZ },
    { name: 'SE', x0: midX, x1: b.maxX, z0: midZ, z1: b.maxZ },
    { name: 'SW', x0: b.minX, x1: midX, z0: midZ, z1: b.maxZ },
  ];

  const rng = random(707);
  const eyeY = eyeHeight(0);
  const perQuadrant = [];
  let totalSamples = 0;
  let anchoredCount = 0;
  let dualAnchoredCount = 0;
  const signatures = [];

  for (const q of quadrants) {
    const samples = [];
    for (let attempt = 0; attempt < 600 && samples.length < 16; attempt++) {
      const x = q.x0 + rng() * (q.x1 - q.x0);
      const z = q.z0 + rng() * (q.z1 - q.z0);
      if (playerFits(world, x, 0, z)) samples.push({ x, z });
    }
    let qAnchored = 0;
    const sigLen = Math.max(1, landmarks.length * 4);
    const sig = new Float64Array(sigLen);
    for (const s of samples) {
      let seen = 0;
      for (let li = 0; li < landmarks.length; li++) {
        const lm = landmarks[li];
        if (canSeeLandmark(world, s.x, eyeY, s.z, lm)) {
          seen++;
          const ang = Math.atan2(lm.center[2] - s.z, lm.center[0] - s.x);
          const dirBucket = Math.floor((((ang + Math.PI) / (Math.PI * 2)) * 4)) & 3;
          sig[li * 4 + dirBucket] += 1;
        }
      }
      if (seen >= 1) {
        qAnchored++;
        anchoredCount++;
      }
      if (seen >= 2) dualAnchoredCount++;
      totalSamples++;
    }
    const norm = Math.hypot(...sig) || 1;
    for (let i = 0; i < sig.length; i++) sig[i] /= norm;
    signatures.push(sig);
    perQuadrant.push({
      quadrant: q.name,
      samples: samples.length,
      coveragePct: samples.length ? round((100 * qAnchored) / samples.length, 1) : 0,
    });
  }

  let pairDistSum = 0;
  let pairCount = 0;
  for (let i = 0; i < signatures.length; i++) {
    for (let j = i + 1; j < signatures.length; j++) {
      let dot = 0;
      for (let k = 0; k < signatures[i].length; k++) dot += signatures[i][k] * signatures[j][k];
      pairDistSum += clamp(1 - dot, 0, 1);
      pairCount++;
    }
  }
  const orientationUniqueness = landmarks.length > 0 && pairCount > 0 ? pairDistSum / pairCount : 0;

  const anchorCoveragePct = totalSamples ? (100 * anchoredCount) / totalSamples : 0;
  const dualAnchorPct = totalSamples ? (100 * dualAnchoredCount) / totalSamples : 0;
  const quadrantMinCoveragePct = perQuadrant.length
    ? Math.min(...perQuadrant.map(q => q.coveragePct))
    : 0;

  const checks = [];
  if (landmarks.length < policy.landmark.minLandmarks) {
    checks.push(`landmarkCount ${landmarks.length} < ${policy.landmark.minLandmarks}`);
  }
  if (anchorCoveragePct < policy.landmark.minCoveragePct) {
    checks.push(`anchorCoveragePct ${round(anchorCoveragePct, 1)}% < ${policy.landmark.minCoveragePct}%`);
  }
  if (quadrantMinCoveragePct < policy.landmark.minQuadrantCoveragePct) {
    checks.push(`quadrantMinCoveragePct ${round(quadrantMinCoveragePct, 1)}% < ${policy.landmark.minQuadrantCoveragePct}%`);
  }

  const countScore = lerpScore(landmarks.length, 1, Math.max(4, policy.landmark.minLandmarks), 0, 100);
  const covScore = lerpScore(anchorCoveragePct, 30, policy.landmark.targetCoveragePct, 0, 100);
  const dualScore = lerpScore(dualAnchorPct, 10, 65, 0, 100);
  const quadMinScore = lerpScore(quadrantMinCoveragePct, 20, 75, 0, 100);
  const uniqueScore = lerpScore(orientationUniqueness, 0.25, 0.85, 0, 100);

  const rawScore =
    0.16 * countScore +
    0.34 * covScore +
    0.16 * dualScore +
    0.18 * quadMinScore +
    0.16 * uniqueScore;

  return {
    score: round(rawScore, 1),
    checks,
    landmarks,
    metrics: {
      landmarkCount: landmarks.length,
      authoredLandmarks: Boolean(Array.isArray(authored) && authored.length > 0),
      anchorCoveragePct: round(anchorCoveragePct, 1),
      dualAnchorPct: round(dualAnchorPct, 1),
      quadrantMinCoveragePct: round(quadrantMinCoveragePct, 1),
      orientationUniqueness: round(orientationUniqueness, 3),
      quadrants: perQuadrant,
    },
  };
}

function evaluateLayering(geom, policy) {
  const { bands, scaleBuckets } = geom;
  const bandStats = name => {
    const b = bands[name];
    const meanL = b.area > 1e-6 ? b.lSum / b.area : 0;
    const variance = b.area > 1e-6 ? Math.max(0, b.lSqSum / b.area - meanL * meanL) : 0;
    const density = b.area > 1e-6 ? b.tris / b.area : 0;
    return { area: b.area, tris: b.tris, density, meanL, lStd: Math.sqrt(variance) };
  };
  const plinth = bandStats('plinth');
  const eye = bandStats('eye');
  const upper = bandStats('upper');

  const framingDensity = Math.max(plinth.density, upper.density, 1e-4);
  const eyeQuietRatio = eye.area > 1e-3 ? eye.density / framingDensity : 0;
  const eyeEmissiveFraction = eye.area > 1e-3 ? bands.eye.emissiveArea / eye.area : 0;
  const upperDetailShare = scaleBuckets.totalArchTris > 0 ? upper.tris / scaleBuckets.totalArchTris : 0;

  const totA = Math.max(1e-6, scaleBuckets.totalArchArea);
  const macroShare = scaleBuckets.macroArea / totA;
  const mesoShare = scaleBuckets.mesoArea / totA;
  const microShare = scaleBuckets.microArea / totA;
  let scaleEnt = 0;
  for (const p of [macroShare, mesoShare, microShare]) {
    if (p > 1e-6) scaleEnt -= p * Math.log(p);
  }
  const scaleHierarchyBalance = scaleEnt / Math.log(3);

  const checks = [];
  if (eyeQuietRatio > policy.p0.maxEyeQuietRatio) {
    checks.push(`eyeQuietRatio ${round(eyeQuietRatio, 3)} > ${policy.p0.maxEyeQuietRatio}`);
  }
  if (eye.lStd > policy.p0.maxEyeLightnessStd) {
    checks.push(`eyeLightnessStd ${round(eye.lStd, 3)} > ${policy.p0.maxEyeLightnessStd}`);
  }
  if (eyeEmissiveFraction > policy.p0.maxEyeEmissiveFraction) {
    checks.push(`eyeEmissiveFraction ${round(eyeEmissiveFraction * 100, 2)}% > ${round(policy.p0.maxEyeEmissiveFraction * 100, 1)}%`);
  }
  if (upperDetailShare < 0.12) {
    checks.push(`upperDetailShare ${round(upperDetailShare * 100, 1)}% < 12%`);
  }

  const quietScore = eyeQuietRatio <= 0.78
    ? 100
    : lerpScore(eyeQuietRatio, policy.p0.maxEyeQuietRatio * 1.25, 0.78, 0, 100);
  const eyeCalmScore = bandScore(eye.lStd, 0.03, 0.17, 0.005, policy.p0.maxEyeLightnessStd * 1.2);
  const upperScore = lerpScore(upperDetailShare, 0.10, 0.42, 0, 100);
  const balanceScore = lerpScore(scaleHierarchyBalance, 0.25, 0.88, 0, 100);
  const plinthPresenceScore = lerpScore(plinth.tris / Math.max(1, scaleBuckets.totalArchTris), 0.02, 0.14, 25, 100);

  const rawScore =
    0.32 * quietScore +
    0.24 * eyeCalmScore +
    0.22 * upperScore +
    0.14 * balanceScore +
    0.08 * plinthPresenceScore;

  return {
    score: round(rawScore, 1),
    checks,
    metrics: {
      plinthTriDensity: round(plinth.density, 3),
      eyeTriDensity: round(eye.density, 3),
      upperTriDensity: round(upper.density, 3),
      eyeQuietRatio: round(eyeQuietRatio, 3),
      eyeLightnessStd: round(eye.lStd, 4),
      upperLightnessStd: round(upper.lStd, 4),
      eyeEmissivePct: round(eyeEmissiveFraction * 100, 2),
      upperDetailSharePct: round(upperDetailShare * 100, 1),
      macroSharePct: round(macroShare * 100, 1),
      mesoSharePct: round(mesoShare * 100, 1),
      microSharePct: round(microShare * 100, 1),
      scaleHierarchyBalance: round(scaleHierarchyBalance, 3),
    },
  };
}

function evaluateColorAndMaterial(geom, policy) {
  const {
    tierLightness, satBins, chromaBins, lightBins, hueBins,
    satAreaTotal, satAreaSum, chromaAreaSum, accentHighChromaArea,
    lightAreaTotal, hueWeightTotal, materialAreas,
  } = geom;

  const meanGroundL = tierLightness.ground.area > 1e-3 ? tierLightness.ground.lSum / tierLightness.ground.area : 0.4;
  const meanWallL = tierLightness.wall.area > 1e-3 ? tierLightness.wall.lSum / tierLightness.wall.area : meanGroundL;
  const meanAccentL = tierLightness.accent.area > 1e-3 ? tierLightness.accent.lSum / tierLightness.accent.area : meanWallL;

  const groundWallContrast = Math.abs(meanWallL - meanGroundL);
  const tierValues = [
    tierLightness.ground.area > 1 ? meanGroundL : null,
    tierLightness.wall.area > 1 ? meanWallL : null,
    tierLightness.accent.area > 1 ? meanAccentL : null,
  ].filter(v => v !== null);
  const tierValueSpread = tierValues.length >= 2 ? Math.max(...tierValues) - Math.min(...tierValues) : 0;

  const lightP10 = histPercentile(lightBins, lightAreaTotal, 0.10);
  const lightP90 = histPercentile(lightBins, lightAreaTotal, 0.90);
  const lightnessDynamicRange = Math.max(0, lightP90 - lightP10);

  const meanSaturation = satAreaTotal > 1e-6 ? satAreaSum / satAreaTotal : 0;
  const p95Saturation = histPercentile(satBins, satAreaTotal, 0.95);
  const meanChroma = satAreaTotal > 1e-6 ? chromaAreaSum / satAreaTotal : 0;
  const p95Chroma = histPercentile(chromaBins, satAreaTotal, 0.95);
  const accentAreaPct = satAreaTotal > 1e-6 ? (100 * accentHighChromaArea) / satAreaTotal : 0;

  const sortedHues = Array.from(hueBins).sort((a, b) => b - a);
  const hueHarmony = hueWeightTotal > 1e-6
    ? (sortedHues[0] + sortedHues[1] + sortedHues[2]) / hueWeightTotal
    : 0.4;

  const activeMaterials = [...materialAreas.entries()]
    .filter(([, area]) => area >= 2.0)
    .map(([k]) => k)
    .sort();
  const materialCount = activeMaterials.length;

  const checks = [];
  if (meanSaturation > policy.p0.maxMeanSaturation) {
    checks.push(`meanSaturation ${round(meanSaturation, 3)} > ${policy.p0.maxMeanSaturation}`);
  }
  if (p95Saturation > policy.p0.maxP95Saturation) {
    checks.push(`p95Saturation ${round(p95Saturation, 3)} > ${policy.p0.maxP95Saturation}`);
  }
  if (meanChroma > policy.p0.maxMeanChroma) {
    checks.push(`meanChroma ${round(meanChroma, 3)} > ${policy.p0.maxMeanChroma}`);
  }
  if (p95Chroma > policy.p0.maxP95Chroma) {
    checks.push(`p95Chroma ${round(p95Chroma, 3)} > ${policy.p0.maxP95Chroma}`);
  }
  if (materialCount < 4) {
    checks.push(`materialCount ${materialCount} < 4`);
  }
  if (lightnessDynamicRange < 0.12) {
    checks.push(`lightnessDynamicRange ${round(lightnessDynamicRange, 3)} < 0.12`);
  }

  const valueSepScore = 0.45 * lerpScore(groundWallContrast, 0.025, 0.18, 0, 100) +
    0.55 * lerpScore(Math.max(tierValueSpread, lightnessDynamicRange * 0.5), 0.06, 0.28, 0, 100);
  const dynamicRangeScore = bandScore(lightnessDynamicRange, 0.22, 0.62, 0.06, 0.90);
  const chromaDisciplineScore =
    0.5 * bandScore(meanChroma, 0.05, 0.25, 0.01, policy.p0.maxMeanChroma * 1.15) +
    0.5 * lerpScore(p95Chroma, policy.p0.maxP95Chroma * 1.15, 0.48, 0, 100);
  const accentDisciplineScore = bandScore(accentAreaPct, 0.5, 22, 0, 50);
  const harmonyScore = lerpScore(hueHarmony, 0.42, 0.82, 20, 100);
  const diversityScore = lerpScore(materialCount, 2, 7, 0, 100);

  const rawScore =
    0.22 * valueSepScore +
    0.15 * dynamicRangeScore +
    0.23 * chromaDisciplineScore +
    0.10 * accentDisciplineScore +
    0.12 * harmonyScore +
    0.18 * diversityScore;

  return {
    score: round(rawScore, 1),
    checks,
    metrics: {
      meanGroundLightness: round(meanGroundL, 3),
      meanWallLightness: round(meanWallL, 3),
      meanAccentLightness: round(meanAccentL, 3),
      groundWallContrast: round(groundWallContrast, 3),
      tierValueSpread: round(tierValueSpread, 3),
      lightnessDynamicRange: round(lightnessDynamicRange, 3),
      meanSaturation: round(meanSaturation, 3),
      p95Saturation: round(p95Saturation, 3),
      meanChroma: round(meanChroma, 3),
      p95Chroma: round(p95Chroma, 3),
      accentAreaPct: round(accentAreaPct, 1),
      hueHarmony: round(hueHarmony, 3),
      materialCount,
      materials: activeMaterials,
    },
  };
}

/**
 * Verifies whether a district ships a complete Ultra PBR Material Pack:
 * `src/material-packs/<id>.js` (valid profiles & probes) plus non-empty
 * `<surface>-tone.webp` and `<surface>-surface.webp` files in `public/art/<id>/pbr/`
 * (unless the pack explicitly declares `procedural: true`).
 */
export async function inspectMaterialPack(id, repoRoot = REPO_ROOT) {
  const packPath = resolve(repoRoot, 'src', 'material-packs', `${id}.js`);
  if (!existsSync(packPath)) {
    return {
      hasPack: false,
      procedural: false,
      profileCount: 0,
      probeCount: 0,
      expectedFiles: 0,
      presentFiles: 0,
      missingFiles: [],
      complete: false,
    };
  }
  let mod;
  try {
    mod = await import(pathToFileURL(packPath).href);
  } catch {
    return {
      hasPack: false,
      procedural: false,
      profileCount: 0,
      probeCount: 0,
      expectedFiles: 0,
      presentFiles: 0,
      missingFiles: [`${id}.js (import failed)`],
      complete: false,
    };
  }
  const profilesObj = mod?.profiles && typeof mod.profiles === 'object' && !Array.isArray(mod.profiles) ? mod.profiles : {};
  const probesObj = mod?.probes && typeof mod.probes === 'object' && !Array.isArray(mod.probes) ? mod.probes : {};
  const profileEntries = Object.entries(profilesObj);
  const probeEntries = Object.entries(probesObj);
  const validProfiles = profileEntries.length > 0 && profileEntries.every(([k, p]) =>
    Boolean(k) && p && [p.span, p.relief, p.contrast].every(Number.isFinite) && p.span > 0,
  );
  const validProbes = probeEntries.length > 0 && probeEntries.every(([k, c]) =>
    Boolean(k) && c && [c.x, c.y, c.z, c.yaw].every(Number.isFinite) &&
    (c.pitch === undefined || Number.isFinite(c.pitch)),
  );
  const procedural = mod?.procedural === true;
  const missingFiles = [];
  let expectedFiles = 0;
  let presentFiles = 0;
  if (!procedural) {
    const pbrDir = resolve(repoRoot, 'public', 'art', id, 'pbr');
    for (const [key] of profileEntries) {
      for (const part of ['tone', 'surface']) {
        const fileName = `${key}-${part}.webp`;
        expectedFiles += 1;
        const full = resolve(pbrDir, fileName);
        if (existsSync(full) && statSync(full).size > 0) {
          presentFiles += 1;
        } else {
          missingFiles.push(fileName);
        }
      }
    }
  }
  const complete = validProfiles && validProbes && missingFiles.length === 0;
  return {
    hasPack: true,
    procedural,
    profileCount: profileEntries.length,
    probeCount: probeEntries.length,
    expectedFiles,
    presentFiles,
    missingFiles,
    complete,
  };
}

function evaluateCraft(scene, world, geom, footprintAreaSqm, policy, scaleClass, materialPack) {
  const budget = sceneBudget(scene);
  const { scaleBuckets } = geom;
  const degenerateRatio = geom.totalOpaqueTris > 0 ? geom.degenerateTris / geom.totalOpaqueTris : 0;
  const trisPerSqm = footprintAreaSqm > 0 ? budget.triangles / footprintAreaSqm : 0;
  const playableTrisPerSqm = footprintAreaSqm > 0 ? scaleBuckets.playableOpaqueTris / footprintAreaSqm : 0;
  const trimTris = scaleBuckets.mesoTris + scaleBuckets.microTris;
  const microMesoTrimRatio = scaleBuckets.totalArchTris > 0 ? trimTris / scaleBuckets.totalArchTris : 0;
  const microMesoAreaRatio = scaleBuckets.totalArchArea > 1e-6
    ? (scaleBuckets.mesoArea + scaleBuckets.microArea) / scaleBuckets.totalArchArea
    : 0;
  const trimTrisPerSqm = footprintAreaSqm > 0 ? trimTris / footprintAreaSqm : 0;

  const pbrPack = materialPack ?? {
    hasPack: false,
    procedural: false,
    profileCount: 0,
    probeCount: 0,
    expectedFiles: 0,
    presentFiles: 0,
    missingFiles: [],
    complete: false,
  };

  // Deterministic eye-level sight-vs-collision parity audit (1200 pairs via ffa-vision eyeSlice).
  const eyeY = eyeHeight(0);
  const hit = eyeSlice(scene, eyeY);
  const rng = random(1508);
  const b = world.bounds;
  const points = [];
  for (let attempt = 0; attempt < 4000 && points.length < 320; attempt++) {
    const x = b.minX + rng() * (b.maxX - b.minX);
    const z = b.minZ + rng() * (b.maxZ - b.minZ);
    if (playerFits(world, x, 0, z)) points.push({ x, z });
  }
  let open = 0, closed = 0, visualOnly = 0, solidOnly = 0;
  if (points.length >= 2) {
    for (let i = 0; i < 1200; i++) {
      const a = points[Math.floor(rng() * points.length)];
      const p = points[Math.floor(rng() * points.length)];
      if (a === p) continue;
      const dx = p.x - a.x, dz = p.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) continue;
      const dir = { x: dx / d, y: 0, z: dz / d };
      const solid = world.raycast({ x: a.x, y: eyeY, z: a.z }, dir, d) < d;
      const matName = hit(a, dir, d);
      if (solid) {
        closed++;
        if (matName === null) solidOnly++;
      } else {
        open++;
        if (matName !== null) visualOnly++;
      }
    }
  }
  const visualOnlyPct = open > 0 ? (100 * visualOnly) / open : 0;
  const solidOnlyPct = closed > 0 ? (100 * solidOnly) / closed : 0;

  const checks = [];
  if (budget.batches < 1 || budget.batches > policy.craft.maxBatches) {
    checks.push(`batches ${budget.batches} outside 1..${policy.craft.maxBatches}`);
  }
  if (budget.triangles < 1 || budget.triangles > policy.craft.maxTriangles) {
    checks.push(`triangles ${budget.triangles} outside 1..${policy.craft.maxTriangles}`);
  }
  if (trisPerSqm < policy.craft.minTrisPerSqm) {
    checks.push(`trisPerSqm ${round(trisPerSqm, 1)} < ${policy.craft.minTrisPerSqm}`);
  }
  if (playableTrisPerSqm < policy.craft.minPlayableTrisPerSqm) {
    checks.push(`playableTrisPerSqm ${round(playableTrisPerSqm, 1)} < ${policy.craft.minPlayableTrisPerSqm}`);
  }
  if (microMesoTrimRatio < policy.craft.minMicroMesoTrimRatio) {
    checks.push(`microMesoTrimRatio ${round(microMesoTrimRatio, 3)} < ${policy.craft.minMicroMesoTrimRatio}`);
  }
  if (microMesoAreaRatio < policy.craft.minMicroMesoAreaRatio) {
    checks.push(`microMesoAreaRatio ${round(microMesoAreaRatio, 3)} < ${policy.craft.minMicroMesoAreaRatio}`);
  }
  if (trimTrisPerSqm < policy.craft.minTrimTrisPerSqm) {
    checks.push(`trimTrisPerSqm ${round(trimTrisPerSqm, 1)} < ${policy.craft.minTrimTrisPerSqm}`);
  }
  if (policy.craft.requireUltraPbrPack) {
    if (!pbrPack.hasPack) {
      checks.push('ultraPbrPack missing (src/material-packs/<id>.js required for grand tier)');
    } else {
      if (pbrPack.profileCount < policy.craft.minPbrProfiles) {
        checks.push(`ultraPbrPack profiles ${pbrPack.profileCount} < ${policy.craft.minPbrProfiles}`);
      }
      if (pbrPack.probeCount < policy.craft.minPbrProbes) {
        checks.push(`ultraPbrPack probes ${pbrPack.probeCount} < ${policy.craft.minPbrProbes}`);
      }
      if (!pbrPack.complete || (pbrPack.missingFiles?.length ?? 0) > 0) {
        const missing = (pbrPack.missingFiles ?? []).slice(0, 4).join(', ');
        checks.push(`ultraPbrPack incomplete (${pbrPack.presentFiles}/${pbrPack.expectedFiles} pbr files${missing ? `: missing ${missing}` : ''})`);
      }
    }
  }
  if (geom.nanVertices > 0) {
    checks.push(`nanVertices ${geom.nanVertices} > 0`);
  }
  if (degenerateRatio > policy.p0.maxDegenerateRatio) {
    checks.push(`degenerateRatio ${round(degenerateRatio * 100, 2)}% > ${round(policy.p0.maxDegenerateRatio * 100, 1)}%`);
  }
  if (visualOnlyPct > policy.craft.maxVisualOnlyPct) {
    checks.push(`visualOnlyPct ${round(visualOnlyPct, 2)}% > ${policy.craft.maxVisualOnlyPct}%`);
  }
  if (solidOnlyPct > policy.craft.maxSolidOnlyPct) {
    checks.push(`solidOnlyPct ${round(solidOnlyPct, 2)}% > ${policy.craft.maxSolidOnlyPct}%`);
  }

  const isGrand = scaleClass === 'grand';
  const batchIdeal = isGrand ? 195 : 180;
  const batchScore = budget.batches <= batchIdeal
    ? 100
    : lerpScore(budget.batches, policy.craft.maxBatches + 20, batchIdeal, 0, 100);
  const densityScore = isGrand
    ? 0.65 * lerpScore(trisPerSqm, 25, policy.craft.targetTrisPerSqm, 0, 100) +
      0.35 * lerpScore(playableTrisPerSqm, 18, policy.craft.targetTrisPerSqm * 0.80, 0, 100)
    : lerpScore(trisPerSqm, policy.craft.minTrisPerSqm * 0.4, policy.craft.targetTrisPerSqm, 0, 100);
  const trimScore = isGrand
    ? 0.35 * lerpScore(microMesoTrimRatio, 0.55, 0.96, 0, 100) +
      0.35 * lerpScore(microMesoAreaRatio, 0.14, 0.42, 0, 100) +
      0.30 * lerpScore(trimTrisPerSqm, 15, 80, 0, 100)
    : 0.50 * lerpScore(microMesoTrimRatio, 0.40, 0.94, 0, 100) +
      0.50 * lerpScore(microMesoAreaRatio, 0.05, 0.35, 0, 100);
  const pbrScore = pbrPack.complete && (!isGrand || (pbrPack.profileCount >= policy.craft.minPbrProfiles && pbrPack.probeCount >= policy.craft.minPbrProbes))
    ? 100
    : (pbrPack.hasPack ? 45 : 0);
  const integrityScore = geom.nanVertices > 0 ? 0 : lerpScore(degenerateRatio, 0.015, 0.001, 0, 100);
  const parityScore =
    0.6 * lerpScore(visualOnlyPct, policy.craft.maxVisualOnlyPct * 1.4, 1.5, 0, 100) +
    0.4 * lerpScore(solidOnlyPct, policy.craft.maxSolidOnlyPct * 1.5, 0.5, 0, 100);

  const rawScore = isGrand
    ? 0.15 * batchScore +
      0.28 * densityScore +
      0.18 * trimScore +
      0.09 * pbrScore +
      0.12 * integrityScore +
      0.18 * parityScore
    : 0.20 * batchScore +
      0.24 * densityScore +
      0.12 * trimScore +
      0.18 * integrityScore +
      0.26 * parityScore;

  return {
    score: round(rawScore, 1),
    checks,
    metrics: {
      batches: budget.batches,
      triangles: budget.triangles,
      trisPerSqm: round(trisPerSqm, 1),
      playableTriangles: scaleBuckets.playableOpaqueTris,
      playableTrisPerSqm: round(playableTrisPerSqm, 1),
      microMesoTrimRatio: round(microMesoTrimRatio, 3),
      microMesoAreaRatio: round(microMesoAreaRatio, 3),
      trimTrisPerSqm: round(trimTrisPerSqm, 1),
      ultraPbrComplete: Boolean(pbrPack.complete),
      ultraPbrProfiles: pbrPack.profileCount,
      ultraPbrProbes: pbrPack.probeCount,
      ultraPbrFilesPresent: pbrPack.presentFiles,
      ultraPbrFilesExpected: pbrPack.expectedFiles,
      nanVertices: geom.nanVertices,
      degenerateRatioPct: round(degenerateRatio * 100, 3),
      visualOnlyPct: round(visualOnlyPct, 2),
      solidOnlyPct: round(solidOnlyPct, 2),
    },
  };
}

function defaultEventHubs(world) {
  const b = world.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const dx = (b.maxX - b.minX) * 0.28;
  const dz = (b.maxZ - b.minZ) * 0.28;
  const candidates = [
    ['hub-center', 'Center Hub', cx, cz],
    ['hub-north', 'North Sector Hub', cx - dx * 0.5, cz - dz],
    ['hub-south', 'South Sector Hub', cx + dx * 0.5, cz + dz],
  ];
  return candidates.map(([id, name, tx, tz]) => {
    const p = nearestOpenPoint(world, tx, tz);
    return { id, name, position: [p.x, 1.3, p.z], baseY: 0, radius: 2.0 };
  });
}

function decodePlanGrid(plan) {
  const { minX, minZ, nx, nz, step } = plan.grid;
  const flags = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    let ix = 0;
    for (const [len, val] of plan.rows[iz]) {
      flags.fill(val, iz * nx + ix, iz * nx + ix + len);
      ix += len;
    }
  }
  return (x, z) => {
    const gx = Math.round((x - minX) / step);
    const gz = Math.round((z - minZ) / step);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = gx + dx, iz = gz + dz;
        if (ix >= 0 && ix < nx && iz >= 0 && iz < nz) {
          if (flags[iz * nx + ix] & 4) return true;
        }
      }
    }
    return false;
  };
}

function evaluateEventReadiness(world, landmarks, mapResult, policy) {
  const declared = mapResult?.vesperaMeta?.eventNodes;
  const authored = Array.isArray(declared) && declared.length > 0;
  const nodes = authored ? declared : defaultEventHubs(world);

  const firstSpawn = world.spawnPoints?.[0];
  let isGroundConnected = null;
  if (firstSpawn) {
    const groundPlan = planSpace({ ...world, spawns: [firstSpawn] }, 2);
    isGroundConnected = decodePlanGrid(groundPlan);
  }

  let reachableCount = 0;
  let clearanceOkCount = 0;
  let flankOkCount = 0;
  let landmarkFramedCount = 0;
  let totalFlanks = 0;
  let totalClearance = 0;
  const nodeReports = [];

  for (const node of nodes) {
    const [nx, ny = 0, nz] = node.position;
    const baseY = Number.isFinite(node.baseY) ? node.baseY : (ny > 0.4 && ny < 2.2 ? 0 : ny);
    const eyeY = baseY + eyeHeight(0);

    let standPos = null;
    if (playerFits(world, nx, baseY, nz)) {
      standPos = { x: nx, z: nz };
    } else {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const px = nx + Math.cos(a) * 1.0;
        const pz = nz + Math.sin(a) * 1.0;
        if (playerFits(world, px, baseY, pz)) {
          standPos = { x: px, z: pz };
          break;
        }
      }
    }
    let reachable = Boolean(standPos);
    if (reachable && baseY < 0.05 && isGroundConnected) {
      reachable = isGroundConnected(standPos.x, standPos.z);
    }
    if (reachable) reachableCount++;

    const probeX = standPos?.x ?? nx;
    const probeZ = standPos?.z ?? nz;
    const rayDists = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const d = world.raycast(
        { x: probeX, y: eyeY, z: probeZ },
        { x: Math.cos(a), y: 0, z: Math.sin(a) },
        8.0,
      );
      rayDists.push(Number.isFinite(d) ? Math.min(8.0, d) : 8.0);
    }
    const meanClearance = rayDists.reduce((s, v) => s + v, 0) / 8;
    totalClearance += meanClearance;
    const clearanceOk = meanClearance >= 2.2;
    if (clearanceOk) clearanceOkCount++;

    const openDirs = [];
    for (let k = 0; k < 8; k++) {
      if (rayDists[k] >= 4.8) openDirs.push(k);
    }
    const flanks = [];
    for (const k of openDirs) {
      if (flanks.every(f => Math.min(Math.abs(k - f), 8 - Math.abs(k - f)) >= 2)) {
        flanks.push(k);
      }
    }
    totalFlanks += flanks.length;
    const flankOk = flanks.length >= 2;
    if (flankOk) flankOkCount++;

    const framed = landmarks.some(lm => canSeeLandmark(world, probeX, eyeY, probeZ, lm));
    if (framed) landmarkFramedCount++;

    nodeReports.push({
      id: node.id,
      reachable,
      meanClearance: round(meanClearance, 2),
      flanks: flanks.length,
      landmarkFramed: framed,
    });
  }

  let minNodeSpacing = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const d = Math.hypot(
        nodes[i].position[0] - nodes[j].position[0],
        nodes[i].position[2] - nodes[j].position[2],
      );
      if (d < minNodeSpacing) minNodeSpacing = d;
    }
  }
  if (!Number.isFinite(minNodeSpacing)) minNodeSpacing = 0;

  const n = Math.max(1, nodes.length);
  const reachablePct = (100 * reachableCount) / n;
  const clearanceOkPct = (100 * clearanceOkCount) / n;
  const flankOkPct = (100 * flankOkCount) / n;
  const landmarkFramedPct = (100 * landmarkFramedCount) / n;
  const meanFlanks = totalFlanks / n;
  const avgClearance = totalClearance / n;

  const checks = [];
  if (nodes.length < policy.event.minNodes) {
    checks.push(`nodeCount ${nodes.length} < ${policy.event.minNodes}`);
  }
  if (reachablePct < policy.event.minReachablePct) {
    checks.push(`reachablePct ${round(reachablePct, 1)}% < ${policy.event.minReachablePct}%`);
  }
  if (clearanceOkPct < policy.event.minClearancePct) {
    checks.push(`clearanceOkPct ${round(clearanceOkPct, 1)}% < ${policy.event.minClearancePct}%`);
  }
  if (flankOkPct < policy.event.minFlankPct) {
    checks.push(`flankOkPct ${round(flankOkPct, 1)}% < ${policy.event.minFlankPct}%`);
  }
  if (landmarkFramedPct < policy.event.minLandmarkFramedPct) {
    checks.push(`landmarkFramedPct ${round(landmarkFramedPct, 1)}% < ${policy.event.minLandmarkFramedPct}%`);
  }
  if (nodes.length >= 2 && minNodeSpacing < policy.event.minNodeSpacing) {
    checks.push(`minNodeSpacing ${round(minNodeSpacing, 1)}m < ${policy.event.minNodeSpacing}m`);
  }

  const reachScore = reachablePct;
  const clearScore = lerpScore(avgClearance, 1.5, 5.2, 0, 100);
  const flankScore = lerpScore(meanFlanks, 1.0, 3.2, 0, 100);
  const frameScore = landmarkFramedPct;
  const spaceScore = lerpScore(minNodeSpacing, 6, Math.max(18, policy.event.minNodeSpacing + 6), 0, 100);

  const rawScore =
    0.26 * reachScore +
    0.18 * clearScore +
    0.24 * flankScore +
    0.18 * frameScore +
    0.14 * spaceScore;

  return {
    score: round(rawScore, 1),
    checks,
    metrics: {
      authoredNodes: authored,
      nodeCount: nodes.length,
      reachablePct: round(reachablePct, 1),
      clearanceOkPct: round(clearanceOkPct, 1),
      avgClearanceM: round(avgClearance, 2),
      flankOkPct: round(flankOkPct, 1),
      meanFlanks: round(meanFlanks, 2),
      landmarkFramedPct: round(landmarkFramedPct, 1),
      minNodeSpacingM: round(minNodeSpacing, 2),
      nodes: nodeReports,
    },
  };
}

function evaluateScale(world, geom, policy, scaleClass) {
  const b = world.bounds;
  const width = b.maxX - b.minX;
  const depth = b.maxZ - b.minZ;
  const footprintAreaSqm = width * depth;
  const areaVsHarbor = footprintAreaSqm / REFERENCE_ARENA_AREA_SQM;
  const verticalSpan = Math.max(0, geom.playableMaxY - Math.min(0, geom.playableMinY));
  const climbableTiers = countClimbableTiers(world);
  const playableHalfDiag = Math.hypot(width / 2, depth / 2);
  const vistaExtensionRatio = playableHalfDiag > 0 ? Math.max(1, geom.vistaMaxRadius / playableHalfDiag) : 1;

  const checks = [];
  if (footprintAreaSqm < policy.scale.minAreaSqm) {
    checks.push(`footprintAreaSqm ${round(footprintAreaSqm, 1)} < ${policy.scale.minAreaSqm}`);
  }
  if (areaVsHarbor < policy.scale.minAreaVsHarbor) {
    checks.push(`areaVsHarbor ${round(areaVsHarbor, 2)}x < ${policy.scale.minAreaVsHarbor}x`);
  }
  if (verticalSpan < policy.scale.minVerticalSpan) {
    checks.push(`verticalSpan ${round(verticalSpan, 1)}m < ${policy.scale.minVerticalSpan}m`);
  }
  if (vistaExtensionRatio < policy.scale.minVistaRatio) {
    checks.push(`vistaExtensionRatio ${round(vistaExtensionRatio, 2)}x < ${policy.scale.minVistaRatio}x`);
  }

  const areaScore = scaleClass === 'grand'
    ? (areaVsHarbor < 2.0
        ? lerpScore(areaVsHarbor, 0.5, 2.0, 0, 45)
        : lerpScore(footprintAreaSqm, policy.scale.minAreaSqm, policy.scale.targetAreaSqm, 75, 100))
    : lerpScore(footprintAreaSqm, 900, policy.scale.targetAreaSqm, 25, 100);

  const vertScore = lerpScore(verticalSpan, policy.scale.minVerticalSpan * 0.5, policy.scale.targetVerticalSpan, 20, 100);
  const tierScore = climbableTiers <= 1 ? 35 : climbableTiers === 2 ? 68 : climbableTiers === 3 ? 88 : 100;
  const vistaScore = scaleClass === 'grand'
    ? lerpScore(vistaExtensionRatio, 1.0, policy.scale.targetVistaRatio, 15, 100)
    : lerpScore(vistaExtensionRatio, 1.0, policy.scale.targetVistaRatio, 45, 100);

  const rawScore = 0.35 * areaScore + 0.25 * vertScore + 0.20 * tierScore + 0.20 * vistaScore;

  return {
    score: round(rawScore, 1),
    checks,
    metrics: {
      widthM: round(width, 2),
      depthM: round(depth, 2),
      footprintAreaSqm: round(footprintAreaSqm, 1),
      areaVsHarbor: round(areaVsHarbor, 2),
      playableMinY: round(geom.playableMinY, 2),
      playableMaxY: round(geom.playableMaxY, 2),
      verticalSpan: round(verticalSpan, 2),
      climbableTiers,
      vistaMaxRadiusM: round(geom.vistaMaxRadius, 1),
      vistaExtensionRatio: round(vistaExtensionRatio, 2),
    },
  };
}

/**
 * Pure headless evaluator for any EmberQuay (or synthetic) map.
 */
export function evaluateMapAesthetics({ id, name = id, scaleClass = 'arena', scene, world, mapResult = null, materialPack = null }) {
  if (!TIER_POLICY[scaleClass]) {
    throw new RangeError(`Unknown aesthetic scaleClass: ${String(scaleClass)} (expected arena or grand)`);
  }
  const policy = TIER_POLICY[scaleClass];
  const vantages = collectVantages(world);
  const geom = analyzeSceneGeometry(scene, world, vantages);

  const scale = evaluateScale(world, geom, policy, scaleClass);
  const silhouette = evaluateSilhouette(vantages, geom, policy);
  const landmarkAnchoring = evaluateLandmarks(world, geom, mapResult, policy);
  const layering = evaluateLayering(geom, policy);
  const colorAndMaterial = evaluateColorAndMaterial(geom, policy);
  const craft = evaluateCraft(scene, world, geom, scale.metrics.footprintAreaSqm, policy, scaleClass, materialPack);
  const eventReadiness = evaluateEventReadiness(world, landmarkAnchoring.landmarks, mapResult, policy);

  // P0 Hard Comfort & Readability Vetoes (Visual Comfort > Art, never offset by score).
  const p0Checks = [
    {
      id: 'p0_saturation_ceiling',
      passed:
        colorAndMaterial.metrics.meanSaturation <= policy.p0.maxMeanSaturation &&
        colorAndMaterial.metrics.p95Saturation <= policy.p0.maxP95Saturation &&
        colorAndMaterial.metrics.meanChroma <= policy.p0.maxMeanChroma &&
        colorAndMaterial.metrics.p95Chroma <= policy.p0.maxP95Chroma,
      detail: `meanSat=${colorAndMaterial.metrics.meanSaturation} (<=${policy.p0.maxMeanSaturation}), p95Sat=${colorAndMaterial.metrics.p95Saturation} (<=${policy.p0.maxP95Saturation}), meanChroma=${colorAndMaterial.metrics.meanChroma} (<=${policy.p0.maxMeanChroma}), p95Chroma=${colorAndMaterial.metrics.p95Chroma} (<=${policy.p0.maxP95Chroma})`,
    },
    {
      id: 'p0_emissive_discipline',
      passed: layering.metrics.eyeEmissivePct <= policy.p0.maxEyeEmissiveFraction * 100,
      detail: `eyeEmissivePct=${layering.metrics.eyeEmissivePct}% (<=${round(policy.p0.maxEyeEmissiveFraction * 100, 1)}%)`,
    },
    {
      id: 'p0_eye_level_quietness',
      passed:
        layering.metrics.eyeLightnessStd <= policy.p0.maxEyeLightnessStd &&
        layering.metrics.eyeQuietRatio <= policy.p0.maxEyeQuietRatio,
      detail: `eyeLightnessStd=${layering.metrics.eyeLightnessStd} (<=${policy.p0.maxEyeLightnessStd}), eyeQuietRatio=${layering.metrics.eyeQuietRatio} (<=${policy.p0.maxEyeQuietRatio})`,
    },
    {
      id: 'p0_zero_degenerate_nan',
      passed:
        craft.metrics.nanVertices === 0 &&
        craft.metrics.degenerateRatioPct <= policy.p0.maxDegenerateRatio * 100,
      detail: `nanVertices=${craft.metrics.nanVertices}, degenerate=${craft.metrics.degenerateRatioPct}% (<=${round(policy.p0.maxDegenerateRatio * 100, 1)}%)`,
    },
  ];
  const p0Passed = p0Checks.every(c => c.passed);

  const rawDimensions = {
    scale,
    silhouette,
    landmarkAnchoring: { score: landmarkAnchoring.score, checks: landmarkAnchoring.checks, metrics: landmarkAnchoring.metrics },
    layering,
    colorAndMaterial,
    craft,
    eventReadiness,
  };

  const dimensions = {};
  const vetoes = [];
  for (const c of p0Checks) {
    if (!c.passed) vetoes.push(`P0 VETO [${c.id}]: ${c.detail}`);
  }

  let weightedSum = 0;
  for (const [key, weight] of Object.entries(DIMENSION_WEIGHTS)) {
    const dim = rawDimensions[key];
    const minScore = policy.minDimensionScores[key];
    const dimPassed = dim.score >= minScore && dim.checks.length === 0;
    if (dim.score < minScore) {
      vetoes.push(`DIM FLOOR [${key}]: score ${dim.score} < min ${minScore}`);
    }
    for (const reason of dim.checks) {
      vetoes.push(`DIM GATE [${key}]: ${reason}`);
    }
    weightedSum += dim.score * weight;
    dimensions[key] = {
      score: dim.score,
      minScore,
      weight,
      passed: dimPassed,
      checks: dim.checks,
      metrics: dim.metrics,
    };
  }

  const totalScore = round(weightedSum, 1);
  if (totalScore < policy.minOverallScore) {
    vetoes.push(`OVERALL SCORE: ${totalScore} < min ${policy.minOverallScore}`);
  }
  const passed = p0Passed && vetoes.length === 0;

  let grade = 'FAIL';
  if (passed) {
    if (totalScore >= GRADE_CUTOFFS.S) grade = 'S';
    else if (totalScore >= GRADE_CUTOFFS.A) grade = 'A';
    else if (totalScore >= GRADE_CUTOFFS.B) grade = 'B';
    else if (totalScore >= GRADE_CUTOFFS.C) grade = 'C';
  }

  return {
    id,
    name,
    scaleClass,
    passed,
    grade,
    totalScore,
    minOverallScore: policy.minOverallScore,
    p0Comfort: {
      passed: p0Passed,
      checks: p0Checks,
    },
    vetoes,
    dimensions,
  };
}

export async function auditDistrict(id, { tier = 'auto' } = {}) {
  const info = districtInfo(id);
  const scaleClass = tier === 'auto' ? (info.scale ?? 'arena') : tier;
  const [{ createMap }, world, materialPack] = await Promise.all([
    loadDistrict(id),
    loadLanLayout(id),
    inspectMaterialPack(id),
  ]);
  const scene = new T.Scene();
  try {
    const mapResult = createMap(scene, {
      paintTexture: (width, height) => new T.Texture({ width, height }),
    });
    return evaluateMapAesthetics({
      id,
      name: info.name,
      scaleClass,
      scene,
      world,
      mapResult,
      materialPack,
    });
  } finally {
    disposeMapScene(scene);
  }
}

function formatTableLine(r) {
  const d = r.dimensions;
  const status = r.passed ? `PASS [${r.grade}]` : 'FAIL [FAIL]';
  return `${status.padEnd(11)} ${r.id.padEnd(8)} (${r.scaleClass.padEnd(5)}) total=${String(r.totalScore).padStart(5)} | ` +
    `scale=${d.scale.score} sil=${d.silhouette.score} lm=${d.landmarkAnchoring.score} ` +
    `layer=${d.layering.score} color=${d.colorAndMaterial.score} craft=${d.craft.score} evt=${d.eventReadiness.score}`;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({
    options: {
      maps: { type: 'string' },
      json: { type: 'boolean', default: false },
      out: { type: 'string' },
      tier: { type: 'string', default: 'auto' },
    },
  });
  const ids = gateMaps(values.maps);
  const results = [];
  for (const id of ids) {
    const report = await auditDistrict(id, { tier: values.tier });
    results.push(report);
    if (!report.passed) process.exitCode = 1;
  }
  const payload = {
    version: '1.1.0',
    referenceArenaAreaSqm: REFERENCE_ARENA_AREA_SQM,
    weights: DIMENSION_WEIGHTS,
    gradeCutoffs: GRADE_CUTOFFS,
    passed: results.every(r => r.passed),
    maps: results,
  };
  if (values.out) {
    mkdirSync(dirname(values.out), { recursive: true });
    writeFileSync(values.out, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  }
  if (values.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    for (const r of results) {
      console.log(formatTableLine(r));
      for (const veto of r.vetoes) console.error(`  - ${veto}`);
    }
  }
}
