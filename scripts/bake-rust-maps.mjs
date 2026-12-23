// Offline map asset baker for the ultra-lightweight Rust + wgpu engine.
// Imports all 6 authentic Ember Quay districts from src/districts.js,
// simplifies over-tessellated foliage/micro-bevels while preserving every
// architectural landmark, cover silhouette, and exact AABB collision hull,
// bakes static sun shadows + crevice AO + sky visibility per vertex, and
// writes compact binary .eqmap (EQM1) files into rust/assets/maps/.
//
// Usage: node scripts/bake-rust-maps.mjs

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import * as T from 'three';
import { DISTRICT_IDS, districtInfo, loadDistrict } from '../src/districts.js';
import { layoutVersion } from '../src/lan-world.js';
import { cityLight } from '../src/cyber-sky.js';
import { highlands } from '../src/highland-sky.js';

const OUT_DIR = join(process.cwd(), 'rust', 'assets', 'maps');
const TARGET_MAX_TRIS = 92_000;
const CHUNK_SIZE = 16.0;
const MAX_CHUNK_VERTS = 60_000;

const FLAG_EMISSIVE = 1 << 0;
const FLAG_WET_PAVE = 1 << 1;
const FLAG_METAL = 1 << 2;
const FLAG_WATER = 1 << 3;
const FLAG_GLASS = 1 << 4;
const FLAG_FOLIAGE = 1 << 5;

function hexToRgb(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function linearToSrgbByte(c) {
  const x = clamp(c, 0, 1);
  const s = x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return clamp(Math.round(s * 255), 0, 255);
}

function classifyMaterial(mat) {
  const name = (mat?.name || '').toLowerCase();
  const isBasic = Boolean(mat?.isMeshBasicMaterial);
  const isShader = Boolean(mat?.isShaderMaterial);
  const emissiveHex = mat?.emissive?.getHex?.() ?? 0;
  const emissiveInt = mat?.emissiveIntensity ?? 0;

  let flags = 0;
  if (isBasic || name.includes('emissive') || (emissiveHex !== 0 && emissiveInt > 0.35)) {
    flags |= FLAG_EMISSIVE;
  }
  if (name.includes('paving') || name.includes('pave') && mat?.userData?.streetMirror) {
    flags |= FLAG_WET_PAVE;
  }
  if (name.includes('metal') || (mat?.metalness ?? 0) >= 0.35) {
    flags |= FLAG_METAL;
  }
  if (name.includes('water') || name.includes('pool')) {
    flags |= FLAG_WATER;
  }
  if (name.includes('glass')) {
    flags |= FLAG_GLASS;
  }
  if (name.includes('leaf') || name.includes('living collections') || name.includes('lotus') || name.includes('jelly')) {
    flags |= FLAG_FOLIAGE;
  }

  let roughness = Number.isFinite(mat?.roughness) ? mat.roughness : 0.85;
  let metalness = Number.isFinite(mat?.metalness) ? mat.metalness : 0.04;
  if (flags & FLAG_EMISSIVE) { roughness = 0.4; metalness = 0.0; }
  if (flags & FLAG_GLASS) { roughness = 0.25; metalness = 0.35; }
  if (flags & FLAG_WATER) { roughness = 0.22; metalness = 0.15; }

  // Base tint color (linear in Three.js Color)
  const col = mat?.color;
  const baseR = col ? col.r : 1.0;
  const baseG = col ? col.g : 1.0;
  const baseB = col ? col.b : 1.0;

  // Emissive color fallback if MeshBasic/emissive has dark diffuse
  const em = mat?.emissive;
  const emR = em ? em.r * emissiveInt : 0;
  const emG = em ? em.g * emissiveInt : 0;
  const emB = em ? em.b * emissiveInt : 0;

  // Skip transparent pure-alpha decals / invisible additive shader quads, and
  // untextured white 2D-canvas overlay signs/posters (baked maps use vertex colors).
  const isOverlaySign =
    name.includes('poster') ||
    name.includes('decal') ||
    name.includes('maiolica') ||
    name.includes('field instruments') ||
    name.includes('sign');
  const skip =
    (isShader && (mat?.transparent || mat?.blending === T.AdditiveBlending)) ||
    isOverlaySign ||
    (Boolean(mat?.transparent) && !mat?.vertexColors && baseR > 0.95 && baseG > 0.95 && baseB > 0.95);

  return {
    name,
    flags,
    roughness: clamp(Math.round(roughness * 255), 0, 255),
    metalness: clamp(Math.round(metalness * 255), 0, 255),
    baseR, baseG, baseB,
    emR, emG, emB,
    skip,
  };
}

// Extract flat triangle soup from a Three.js scene into material buckets.
function extractSceneBuckets(scene, bounds) {
  scene.updateMatrixWorld(true);
  const buckets = new Map();
  const vA = new T.Vector3(), vB = new T.Vector3(), vC = new T.Vector3();
  const nA = new T.Vector3(), nB = new T.Vector3(), nC = new T.Vector3();
  const e1 = new T.Vector3(), e2 = new T.Vector3(), faceN = new T.Vector3();
  const normMat = new T.Matrix3();
  const instMat = new T.Matrix4(), worldMat = new T.Matrix4();

  const padX = 85, padZ = 85;
  const minBoundX = bounds.minX - padX, maxBoundX = bounds.maxX + padX;
  const minBoundZ = bounds.minZ - padZ, maxBoundZ = bounds.maxZ + padZ;

  scene.traverse(obj => {
    if (!obj.isMesh || !obj.visible || !obj.geometry) return;
    const geom = obj.geometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count < 3) return;

    const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const info = classifyMaterial(rawMat);
    if (info.skip) return;

    // Skip giant sky spheres (we render a crisp procedural sky dome in WGSL)
    if (geom.boundingSphere === null) geom.computeBoundingSphere();
    if (geom.boundingSphere && geom.boundingSphere.radius > 160) return;

    const normAttr = geom.getAttribute('normal');
    const colAttr = geom.getAttribute('color');
    // Skip untextured pure-white 2D image/canvas sign quads (<= 4 tris, no vertex colors)
    if (
      !colAttr &&
      !(info.flags & FLAG_EMISSIVE) &&
      info.baseR > 0.96 &&
      info.baseG > 0.96 &&
      info.baseB > 0.96 &&
      (info.name.includes('heritage') ||
        info.name.includes('botanical glass') ||
        (geom.index ? geom.index.count : posAttr.count) <= 12)
    ) {
      return;
    }
    const idxAttr = geom.index;
    const triCount = idxAttr ? (idxAttr.count / 3) | 0 : (posAttr.count / 3) | 0;
    const instances = obj.isInstancedMesh ? obj.count : 1;

    const bucketKey = `${info.flags}|${info.roughness}|${info.metalness}|${info.name}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = { info, tris: [] };
      buckets.set(bucketKey, bucket);
    }

    for (let inst = 0; inst < instances; inst++) {
      if (obj.isInstancedMesh) {
        obj.getMatrixAt(inst, instMat);
        worldMat.multiplyMatrices(obj.matrixWorld, instMat);
      } else {
        worldMat.copy(obj.matrixWorld);
      }
      normMat.getNormalMatrix(worldMat);

      for (let t = 0; t < triCount; t++) {
        const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
        const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

        vA.fromBufferAttribute(posAttr, i0).applyMatrix4(worldMat);
        vB.fromBufferAttribute(posAttr, i1).applyMatrix4(worldMat);
        vC.fromBufferAttribute(posAttr, i2).applyMatrix4(worldMat);

        // Cull triangles way outside playable + backdrop zone or buried deep underground
        if (vA.y < -6 && vB.y < -6 && vC.y < -6) continue;
        const cx = (vA.x + vB.x + vC.x) / 3;
        const cz = (vA.z + vB.z + vC.z) / 3;
        if (cx < minBoundX || cx > maxBoundX || cz < minBoundZ || cz > maxBoundZ) continue;

        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        faceN.crossVectors(e1, e2);
        const area2 = faceN.length();
        if (area2 < 2e-5) continue; // Degenerate/sliver triangle
        faceN.divideScalar(area2);

        if (normAttr) {
          nA.fromBufferAttribute(normAttr, i0).applyMatrix3(normMat).normalize();
          nB.fromBufferAttribute(normAttr, i1).applyMatrix3(normMat).normalize();
          nC.fromBufferAttribute(normAttr, i2).applyMatrix3(normMat).normalize();
        } else {
          nA.copy(faceN); nB.copy(faceN); nC.copy(faceN);
        }

        let r0 = info.baseR, g0 = info.baseG, b0 = info.baseB;
        let r1 = info.baseR, g1 = info.baseG, b1 = info.baseB;
        let r2 = info.baseR, g2 = info.baseG, b2 = info.baseB;
        if (colAttr) {
          r0 *= colAttr.getX(i0); g0 *= colAttr.getY(i0); b0 *= colAttr.getZ(i0);
          r1 *= colAttr.getX(i1); g1 *= colAttr.getY(i1); b1 *= colAttr.getZ(i1);
          r2 *= colAttr.getX(i2); g2 *= colAttr.getY(i2); b2 *= colAttr.getZ(i2);
        }
        if (info.emR > 0 || info.emG > 0 || info.emB > 0) {
          r0 = clamp(r0 * 0.35 + info.emR, 0, 1); g0 = clamp(g0 * 0.35 + info.emG, 0, 1); b0 = clamp(b0 * 0.35 + info.emB, 0, 1);
          r1 = clamp(r1 * 0.35 + info.emR, 0, 1); g1 = clamp(g1 * 0.35 + info.emG, 0, 1); b1 = clamp(b1 * 0.35 + info.emB, 0, 1);
          r2 = clamp(r2 * 0.35 + info.emR, 0, 1); g2 = clamp(g2 * 0.35 + info.emG, 0, 1); b2 = clamp(b2 * 0.35 + info.emB, 0, 1);
        }

        bucket.tris.push({
          ax: vA.x, ay: vA.y, az: vA.z, anx: nA.x, any: nA.y, anz: nA.z, ar: r0, ag: g0, ab: b0,
          bx: vB.x, by: vB.y, bz: vB.z, bnx: nB.x, bny: nB.y, bnz: nB.z, br: r1, bg: g1, bb: b1,
          cx: vC.x, cy: vC.y, cz: vC.z, cnx: nC.x, cny: nC.y, cnz: nC.z, cr: r2, cg: g2, cb: b2,
        });
      }
    }
  });

  return [...buckets.values()].filter(b => b.tris.length > 0);
}

// Normal-preserving vertex clustering decimation.
// Quantizing into (gridX, gridY, gridZ, normalSector) collapses tiny bevels,
// micro-pavers, and dense leaf clusters while keeping sharp 90-degree wall
// edges and silhouettes completely crisp!
function decimateBucket(bucket, cellSize, minTriArea = 0.0004) {
  if (cellSize <= 0) return bucket;
  const inv = 1 / cellSize;
  const clusters = new Map();
  const isFoliage = Boolean(bucket.info.flags & FLAG_FOLIAGE);

  function normalBin(nx, ny, nz) {
    if (isFoliage) return 0; // Foliage merges freely across angles for strong reduction
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    if (ay >= ax && ay >= az) return ny >= 0 ? 1 : 2;
    if (ax >= ay && ax >= az) return nx >= 0 ? 3 : 4;
    return nz >= 0 ? 5 : 6;
  }

  function vertexKey(x, y, z, nx, ny, nz) {
    const qx = Math.round(x * inv);
    const qy = Math.round(y * inv);
    const qz = Math.round(z * inv);
    const nb = normalBin(nx, ny, nz);
    return `${qx},${qy},${qz},${nb}`;
  }

  function addVert(x, y, z, nx, ny, nz, r, g, b) {
    const k = vertexKey(x, y, z, nx, ny, nz);
    let c = clusters.get(k);
    if (!c) {
      c = { id: clusters.size, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, r: 0, g: 0, b: 0, n: 0 };
      clusters.set(k, c);
    }
    c.x += x; c.y += y; c.z += z;
    c.nx += nx; c.ny += ny; c.nz += nz;
    c.r += r; c.g += g; c.b += b;
    c.n++;
    return c;
  }

  const mapped = [];
  for (const t of bucket.tris) {
    const ca = addVert(t.ax, t.ay, t.az, t.anx, t.any, t.anz, t.ar, t.ag, t.ab);
    const cb = addVert(t.bx, t.by, t.bz, t.bnx, t.bny, t.bnz, t.br, t.bg, t.bb);
    const cc = addVert(t.cx, t.cy, t.cz, t.cnx, t.cny, t.cnz, t.cr, t.cg, t.cb);
    if (ca.id === cb.id || cb.id === cc.id || cc.id === ca.id) continue;
    mapped.push([ca, cb, cc]);
  }

  // Finalize cluster averages
  for (const c of clusters.values()) {
    const invN = 1 / c.n;
    c.x *= invN; c.y *= invN; c.z *= invN;
    c.r *= invN; c.g *= invN; c.b *= invN;
    const nl = Math.hypot(c.nx, c.ny, c.nz) || 1;
    c.nx /= nl; c.ny /= nl; c.nz /= nl;
  }

  // Deduplicate triangles & drop tiny degenerate slivers
  const seen = new Set();
  const outTris = [];
  for (const [ca, cb, cc] of mapped) {
    const k = `${ca.id}:${cb.id}:${cc.id}`;
    if (seen.has(k)) continue;
    seen.add(k);

    const e1x = cb.x - ca.x, e1y = cb.y - ca.y, e1z = cb.z - ca.z;
    const e2x = cc.x - ca.x, e2y = cc.y - ca.y, e2z = cc.z - ca.z;
    const crx = e1y * e2z - e1z * e2y;
    const cry = e1z * e2x - e1x * e2z;
    const crz = e1x * e2y - e1y * e2x;
    const area = 0.5 * Math.hypot(crx, cry, crz);
    if (area < minTriArea) continue;

    outTris.push({
      ax: ca.x, ay: ca.y, az: ca.z, anx: ca.nx, any: ca.ny, anz: ca.nz, ar: ca.r, ag: ca.g, ab: ca.b,
      bx: cb.x, by: cb.y, bz: cb.z, bnx: cb.nx, bny: cb.ny, bnz: cb.nz, br: cb.r, bg: cb.g, bb: cb.b,
      cx: cc.x, cy: cc.y, cz: cc.z, cnx: cc.nx, cny: cc.ny, cnz: cc.nz, cr: cc.r, cg: cc.g, cb: cc.b,
    });
  }

  return { info: bucket.info, tris: outTris };
}

function fitToBudget(buckets) {
  const total = () => buckets.reduce((s, b) => s + b.tris.length, 0);

  // Pass 1: Decimate dense foliage/organics first (biggest win, zero structural loss)
  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i];
    if ((b.info.flags & FLAG_FOLIAGE) && b.tris.length > 12_000) {
      buckets[i] = decimateBucket(b, 0.24, 0.002);
    }
  }

  // Pass 2: If still over budget, gently simplify heavy detail buckets (bevels, pavers, props)
  let step = 0;
  const cells = [0.06, 0.10, 0.15, 0.22, 0.30, 0.40];
  while (total() > TARGET_MAX_TRIS && step < cells.length) {
    const cell = cells[step++];
    // Pick largest buckets first
    const order = buckets.map((b, i) => [b.tris.length, i]).sort((a, b) => b[0] - a[0]);
    for (const [count, idx] of order) {
      if (total() <= TARGET_MAX_TRIS) break;
      if (count < 8_000) continue;
      const b = buckets[idx];
      const mult = (b.info.flags & FLAG_FOLIAGE) ? 1.8 : (b.info.name.includes('pave') ? 1.5 : 1.0);
      buckets[idx] = decimateBucket(b, cell * mult, 0.0005 * (step + 1));
    }
  }
  return buckets;
}

// Fast AABB raycast for offline sun shadow + sky + crevice AO baking
function rayHitsAnyBlock(ox, oy, oz, dx, dy, dz, maxDist, blocks) {
  const invX = Math.abs(dx) > 1e-8 ? 1 / dx : Infinity;
  const invY = Math.abs(dy) > 1e-8 ? 1 / dy : Infinity;
  const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : Infinity;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    let lo = 0, hi = maxDist;
    if (invX === Infinity) { if (ox < b.minX || ox > b.maxX) continue; }
    else {
      const t1 = (b.minX - ox) * invX, t2 = (b.maxX - ox) * invX;
      const mn = t1 < t2 ? t1 : t2, mx = t1 < t2 ? t2 : t1;
      if (mn > lo) lo = mn;
      if (mx < hi) hi = mx;
      if (hi < lo) continue;
    }
    if (invY === Infinity) { if (oy < b.bottom || oy > b.top) continue; }
    else {
      const t1 = (b.bottom - oy) * invY, t2 = (b.top - oy) * invY;
      const mn = t1 < t2 ? t1 : t2, mx = t1 < t2 ? t2 : t1;
      if (mn > lo) lo = mn;
      if (mx < hi) hi = mx;
      if (hi < lo) continue;
    }
    if (invZ === Infinity) { if (oz < b.minZ || oz > b.maxZ) continue; }
    else {
      const t1 = (b.minZ - oz) * invZ, t2 = (b.maxZ - oz) * invZ;
      const mn = t1 < t2 ? t1 : t2, mx = t1 < t2 ? t2 : t1;
      if (mn > lo) lo = mn;
      if (mx < hi) hi = mx;
      if (hi < lo) continue;
    }
    if (lo > 0.02 && lo < maxDist) return true;
  }
  return false;
}

// Precomputed hemisphere directions for fast offline AO & sky visibility
const AO_DIRS = [
  [0.0, 1.0, 0.0],
  [0.707, 0.707, 0.0],
  [-0.707, 0.707, 0.0],
  [0.0, 0.707, 0.707],
  [0.0, 0.707, -0.707],
  [0.577, 0.577, 0.577],
  [-0.577, 0.577, -0.577],
];

function makeSunJitter(sunDir) {
  const s = new T.Vector3(...sunDir).normalize();
  const up = Math.abs(s.y) < 0.95 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0);
  const t1 = new T.Vector3().crossVectors(up, s).normalize();
  const t2 = new T.Vector3().crossVectors(s, t1).normalize();
  const r = 0.032; // soft solar disk angle
  const offsets = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]];
  return offsets.map(([u, v]) => {
    const d = s.clone().addScaledVector(t1, u).addScaledVector(t2, v).normalize();
    return [d.x, d.y, d.z];
  });
}

function bakeVertexLighting(px, py, pz, nx, ny, nz, flags, blocks, sunRays) {
  if (flags & FLAG_EMISSIVE) {
    return [255, 255, 255];
  }
  const ox = px + nx * 0.06;
  const oy = py + ny * 0.06;
  const oz = pz + nz * 0.06;

  // 1. Soft baked solar visibility (5-tap shadow rays against architectural blocks)
  const ndl = nx * sunRays[0][0] + ny * sunRays[0][1] + nz * sunRays[0][2];
  let sunVis = 0;
  if (ndl > 0.01) {
    let lit = 0;
    for (let k = 0; k < sunRays.length; k++) {
      const [dx, dy, dz] = sunRays[k];
      if (!rayHitsAnyBlock(ox, oy, oz, dx, dy, dz, 80.0, blocks)) lit++;
    }
    sunVis = lit / sunRays.length;
  }

  // 2. Ground contact AO (exact spirit of world-kit.js groundContact)
  let contact = 0;
  if (py < 1.15) {
    const heightFade = 1 - clamp((py - 0.02) / 1.13, 0, 1);
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.bottom > 0.25) continue;
      const dx = px < b.minX ? b.minX - px : px > b.maxX ? px - b.maxX : 0;
      const dz = pz < b.minZ ? b.minZ - pz : pz > b.maxZ ? pz - b.maxZ : 0;
      const reach = b.top > 2.6 ? 1.15 : 0.70;
      if (dx < reach && dz < reach) {
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < reach) {
          const c = 1 - d / reach;
          const v = c * c * heightFade;
          if (v > contact) contact = v;
        }
      }
    }
  }

  // 3. Short-range crevice AO + upward sky visibility
  let skyHit = 0, skyTotal = 0;
  let cavHit = 0, cavTotal = 0;
  for (let i = 0; i < AO_DIRS.length; i++) {
    const [dx, dy, dz] = AO_DIRS[i];
    const dot = nx * dx + ny * dy + nz * dz;
    if (dot > 0.05) {
      cavTotal++;
      if (rayHitsAnyBlock(ox, oy, oz, dx, dy, dz, 3.2, blocks)) cavHit++;
      if (i < 5) {
        skyTotal++;
        if (rayHitsAnyBlock(ox, oy, oz, dx, dy, dz, 20.0, blocks)) skyHit++;
      }
    }
  }
  const cavAO = cavTotal > 0 ? 1 - 0.42 * (cavHit / cavTotal) : 0.85;
  const ao = clamp(cavAO * (1 - contact * 0.44), 0.24, 1.0);
  const skyVis = skyTotal > 0 ? clamp(1 - 0.58 * (skyHit / skyTotal), 0.28, 1.0) : (ny > 0 ? 0.9 : 0.55);

  return [
    clamp(Math.round(sunVis * 255), 0, 255),
    clamp(Math.round(ao * 255), 0, 255),
    clamp(Math.round(skyVis * 255), 0, 255),
  ];
}

// Spatial chunking into 16m x 16m cells (plus distant backdrop) with vertex deduplication
function buildChunks(buckets, bounds, blocks, sunDir) {
  const sunRays = makeSunJitter(sunDir);
  const rawChunks = new Map();

  function chunkFor(x, z) {
    if (x < bounds.minX - 6 || x > bounds.maxX + 6 || z < bounds.minZ - 6 || z > bounds.maxZ + 6) {
      return 'backdrop';
    }
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    return `${cx}:${cz}`;
  }

  for (const b of buckets) {
    const { flags, roughness, metalness } = b.info;
    for (const t of b.tris) {
      const mx = (t.ax + t.bx + t.cx) / 3;
      const mz = (t.az + t.bz + t.cz) / 3;
      const key = chunkFor(mx, mz);
      let ch = rawChunks.get(key);
      if (!ch) {
        ch = { verts: [], indices: [], vertMap: new Map(), minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
        rawChunks.set(key, ch);
      }

      const verts = [
        [t.ax, t.ay, t.az, t.anx, t.any, t.anz, t.ar, t.ag, t.ab],
        [t.bx, t.by, t.bz, t.bnx, t.bny, t.bnz, t.br, t.bg, t.bb],
        [t.cx, t.cy, t.cz, t.cnx, t.cny, t.cnz, t.cr, t.cg, t.cb],
      ];

      // Split if chunk approaches u16 vertex limit
      if (ch.verts.length + 3 > MAX_CHUNK_VERTS) {
        let splitIdx = 1;
        while (rawChunks.has(`${key}#${splitIdx}`) && rawChunks.get(`${key}#${splitIdx}`).verts.length + 3 > MAX_CHUNK_VERTS) splitIdx++;
        const skey = `${key}#${splitIdx}`;
        ch = rawChunks.get(skey);
        if (!ch) {
          ch = { verts: [], indices: [], vertMap: new Map(), minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
          rawChunks.set(skey, ch);
        }
      }

      for (const [px, py, pz, nx, ny, nz, r, g, bl] of verts) {
        const qnx = clamp(Math.round(nx * 127), -127, 127);
        const qny = clamp(Math.round(ny * 127), -127, 127);
        const qnz = clamp(Math.round(nz * 127), -127, 127);
        const sr = linearToSrgbByte(r), sg = linearToSrgbByte(g), sb = linearToSrgbByte(bl);
        const vk = `${Math.round(px * 1000)},${Math.round(py * 1000)},${Math.round(pz * 1000)},${qnx},${qny},${qnz},${sr},${sg},${sb},${flags},${roughness}`;
        let idx = ch.vertMap.get(vk);
        if (idx === undefined) {
          idx = ch.verts.length;
          const [sunVis, ao, skyVis] = bakeVertexLighting(px, py, pz, nx, ny, nz, flags, blocks, sunRays);
          ch.verts.push({ px, py, pz, qnx, qny, qnz, flags, sr, sg, sb, roughness, sunVis, ao, metalness, skyVis });
          ch.vertMap.set(vk, idx);
          if (px < ch.minX) ch.minX = px; if (px > ch.maxX) ch.maxX = px;
          if (py < ch.minY) ch.minY = py; if (py > ch.maxY) ch.maxY = py;
          if (pz < ch.minZ) ch.minZ = pz; if (pz > ch.maxZ) ch.maxZ = pz;
        }
        ch.indices.push(idx);
      }
    }
  }

  return [...rawChunks.values()].filter(c => c.indices.length > 0);
}

// Binary .eqmap writer (EQM1 format — compact, little-endian, fast parse in Rust/WASM)
class BinaryWriter {
  constructor(initialSize = 1024 * 1024) {
    this.buf = Buffer.allocUnsafe(initialSize);
    this.off = 0;
  }
  ensure(n) {
    if (this.off + n <= this.buf.length) return;
    let nextLen = this.buf.length * 2;
    while (nextLen < this.off + n) nextLen *= 2;
    const next = Buffer.allocUnsafe(nextLen);
    this.buf.copy(next, 0, 0, this.off);
    this.buf = next;
  }
  u8(v) { this.ensure(1); this.buf.writeUInt8(v & 255, this.off++); }
  i8(v) { this.ensure(1); this.buf.writeInt8(clamp(v, -128, 127), this.off++); }
  u16(v) { this.ensure(2); this.buf.writeUInt16LE(v & 0xffff, this.off); this.off += 2; }
  u32(v) { this.ensure(4); this.buf.writeUInt32LE(v >>> 0, this.off); this.off += 4; }
  f32(v) { this.ensure(4); this.buf.writeFloatLE(v, this.off); this.off += 4; }
  str(s) {
    const b = Buffer.from(s, 'utf8');
    this.u16(b.length);
    this.ensure(b.length);
    b.copy(this.buf, this.off);
    this.off += b.length;
  }
  finish() { return this.buf.subarray(0, this.off); }
}

function writeEqMap({ id, info, ver, bounds, defaultSpawn, vista, blocks, spawns, lighting, chunks }) {
  const w = new BinaryWriter(2 * 1024 * 1024);
  // Magic: "EQM1" + version 1
  w.u8(0x45); w.u8(0x51); w.u8(0x4D); w.u8(0x31);
  w.u32(1);

  // Metadata
  w.str(id);
  w.str(info.name);
  w.str(info.enName);
  w.str(ver);

  // Bounds (4 f32)
  w.f32(bounds.minX); w.f32(bounds.maxX); w.f32(bounds.minZ); w.f32(bounds.maxZ);

  // Default spawn (4 f32)
  w.f32(defaultSpawn.x); w.f32(defaultSpawn.y ?? 0); w.f32(defaultSpawn.z); w.f32(defaultSpawn.yaw ?? 0);

  // Vista camera (6 f32)
  w.f32(vista.x); w.f32(vista.y); w.f32(vista.z); w.f32(vista.yaw ?? 0); w.f32(vista.pitch ?? 0); w.f32(vista.fov ?? 65);

  // Lighting & Atmosphere
  w.f32(lighting.sunDir[0]); w.f32(lighting.sunDir[1]); w.f32(lighting.sunDir[2]);
  w.f32(lighting.sunColor[0]); w.f32(lighting.sunColor[1]); w.f32(lighting.sunColor[2]); w.f32(lighting.sunIntensity);
  w.f32(lighting.hemiSky[0]); w.f32(lighting.hemiSky[1]); w.f32(lighting.hemiSky[2]);
  w.f32(lighting.hemiGround[0]); w.f32(lighting.hemiGround[1]); w.f32(lighting.hemiGround[2]); w.f32(lighting.hemiIntensity);
  w.f32(lighting.fogColor[0]); w.f32(lighting.fogColor[1]); w.f32(lighting.fogColor[2]);
  w.f32(lighting.fogNear); w.f32(lighting.fogFar); w.f32(lighting.fogDensity);
  w.f32(lighting.skyZenith[0]); w.f32(lighting.skyZenith[1]); w.f32(lighting.skyZenith[2]);
  w.f32(lighting.skyHorizon[0]); w.f32(lighting.skyHorizon[1]); w.f32(lighting.skyHorizon[2]);
  w.f32(lighting.skyGround[0]); w.f32(lighting.skyGround[1]); w.f32(lighting.skyGround[2]);
  w.f32(lighting.accentColor[0]); w.f32(lighting.accentColor[1]); w.f32(lighting.accentColor[2]);
  w.u8(lighting.isCyber ? 1 : 0);

  // Collision blocks
  w.u32(blocks.length);
  for (const b of blocks) {
    w.f32(b.minX); w.f32(b.maxX); w.f32(b.minZ); w.f32(b.maxZ);
    w.f32(b.bottom ?? 0); w.f32(b.top);
  }

  // Spawn points
  w.u32(spawns.length);
  for (const s of spawns) {
    w.f32(s.x); w.f32(s.y ?? 0); w.f32(s.z); w.f32(s.yaw ?? 0);
  }

  // Render chunks (24-byte packed vertices + u16 indices)
  w.u32(chunks.length);
  for (const ch of chunks) {
    w.f32(ch.minX); w.f32(ch.minY); w.f32(ch.minZ);
    w.f32(ch.maxX); w.f32(ch.maxY); w.f32(ch.maxZ);
    w.u32(ch.verts.length);
    w.u32(ch.indices.length);
    for (const v of ch.verts) {
      w.f32(v.px); w.f32(v.py); w.f32(v.pz);
      w.i8(v.qnx); w.i8(v.qny); w.i8(v.qnz); w.u8(v.flags);
      w.u8(v.sr); w.u8(v.sg); w.u8(v.sb); w.u8(v.roughness);
      w.u8(v.sunVis); w.u8(v.ao); w.u8(v.metalness); w.u8(v.skyVis);
    }
    for (const idx of ch.indices) {
      w.u16(idx);
    }
  }

  return w.finish();
}

function lightingFor(id) {
  const cyber = cityLight[id];
  const high = highlands[id];
  const air = cyber ?? high ?? {
    fog: 0xb8c5c5, density: 0.0078, direction: [-0.52, 0.75, 0.35],
    sun: [0xffebd5, 3.85], hemi: [0xc5daee, 0xb6a18d, 2.04], bounce: [0xffe9cd, 0.46],
    sky: 0x3b76b8, low: 0xc2d8e8,
  };
  const d = new T.Vector3(...air.direction).normalize();
  const isCyber = Boolean(cyber);
  const skyZenith = isCyber ? hexToRgb(cyber.sky[0]) : hexToRgb(air.sky ?? 0x3b76b8);
  const skyHorizon = isCyber ? hexToRgb(cyber.sky[1]) : hexToRgb(air.low ?? air.fog);
  const skyGround = isCyber ? hexToRgb(cyber.sky[2]) : hexToRgb(air.hemi[1]);
  const accentColor = isCyber ? hexToRgb(cyber.reflection) : hexToRgb(air.bounce[0]);

  return {
    sunDir: [d.x, d.y, d.z],
    sunColor: hexToRgb(air.sun[0]),
    sunIntensity: air.sun[1],
    hemiSky: hexToRgb(air.hemi[0]),
    hemiGround: hexToRgb(air.hemi[1]),
    hemiIntensity: air.hemi[2],
    fogColor: hexToRgb(air.fog),
    fogNear: air.near ?? 0,
    fogFar: air.far ?? 0,
    fogDensity: air.density ?? 0,
    skyZenith,
    skyHorizon,
    skyGround,
    accentColor,
    isCyber,
  };
}

mkdirSync(OUT_DIR, { recursive: true });
const manifest = [];
let totalBytes = 0;

for (const id of DISTRICT_IDS) {
  const t0 = performance.now();
  const scene = new T.Scene();
  const { createMap, defaultSpawn, shots } = await loadDistrict(id);
  const map = createMap(scene, { paintTexture: () => null });
  const ver = layoutVersion(map);
  const info = districtInfo(id);
  const lighting = lightingFor(id);

  const rawBuckets = extractSceneBuckets(scene, map.bounds);
  const rawTris = rawBuckets.reduce((s, b) => s + b.tris.length, 0);
  const optBuckets = fitToBudget(rawBuckets);
  const chunks = buildChunks(optBuckets, map.bounds, map.blocks, lighting.sunDir);
  const bakedTris = chunks.reduce((s, c) => s + c.indices.length / 3, 0);
  const bakedVerts = chunks.reduce((s, c) => s + c.verts.length, 0);

  const vista = shots?.vista ?? { x: defaultSpawn.x, y: 2.1, z: defaultSpawn.z, yaw: defaultSpawn.yaw ?? 0, pitch: 0.1, fov: 65 };
  const bin = writeEqMap({
    id, info, ver, bounds: map.bounds, defaultSpawn, vista,
    blocks: map.blocks, spawns: map.spawnPoints, lighting, chunks,
  });

  const gz = gzipSync(bin, { level: 9 });
  const outPath = join(OUT_DIR, `${id}.eqmap.gz`);
  writeFileSync(outPath, gz);
  rmSync(join(OUT_DIR, `${id}.eqmap`), { force: true });
  totalBytes += gz.length;
  const dt = +(performance.now() - t0).toFixed(0);

  const row = {
    id, name: info.name, enName: info.enName, layoutVersion: ver,
    rawTris, bakedTris: Math.round(bakedTris), reductionX: +(rawTris / Math.max(1, bakedTris)).toFixed(2),
    bakedVerts, chunks: chunks.length, blocks: map.blocks.length, spawns: map.spawnPoints.length,
    gpuKB: +(bin.length / 1024).toFixed(1), diskKB: +(gz.length / 1024).toFixed(1), bakeMs: dt,
  };
  manifest.push(row);
  console.log(`BAKED ${id.padEnd(7)} ${String(rawTris).padStart(7)} -> ${String(row.bakedTris).padStart(6)} tris (${row.reductionX}x) | ${String(row.chunks).padStart(2)} chunks | GPU ${String(row.gpuKB).padStart(6)} KB | Disk ${String(row.diskKB).padStart(6)} KB | ${dt} ms`);
}

writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify({ format: 'EQM1+gzip', totalDiskKB: +(totalBytes / 1024).toFixed(1), maps: manifest }, null, 2));
console.log(`ALL 6 MAPS BAKED -> ${(totalBytes / 1048576).toFixed(2)} MB compressed total in ${OUT_DIR}`);
