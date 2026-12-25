#!/usr/bin/env node
// Phase 2 Photogrammetry-Grade Procedural 1024x1024 Seamless PBR Texture Baker
// for Vespera Lock (`vespera` · 暮钟潮闸城).
// Produces EmberQuay Ultra-compatible `<key>-tone.webp` (albedo multiplier centered
// strictly at 128 with realistic micro-AO & mineral tint) and `<key>-surface.webp`
// (RG = zero-mean OpenGL normal slope centered at 128, B = physical roughness map).
// Band-limited derivatives guarantee crisp close-up/mid-range tactile craft with
// zero subpixel shimmer under ACESFilmic + PMREM lighting.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';

const SIZE = 1024;
const TAU = Math.PI * 2;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'public/art/vespera/pbr');

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let n = Math.imul(s ^ (s >>> 15), 1 | s);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hash2(ix, iy, px, py, seed) {
  const x = ((ix % px) + px) % px;
  const y = ((iy % py) + py) % py;
  let h = (Math.imul(x + 37, 374761393) ^ Math.imul(y + 91, 668265263) ^ Math.imul(seed, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicOctave(cellsX, cellsY, seed) {
  const rng = mulberry32(seed);
  const grid = new Float32Array(cellsX * cellsY);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const ix = new Uint16Array(SIZE);
  const nx = new Uint16Array(SIZE);
  const tx = new Float32Array(SIZE);
  for (let x = 0; x < SIZE; x++) {
    const fx = (x * cellsX) / SIZE;
    const i = fx | 0;
    const f = fx - i;
    ix[x] = i % cellsX;
    nx[x] = (i + 1) % cellsX;
    tx[x] = f * f * (3 - 2 * f);
  }
  const out = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const fy = (y * cellsY) / SIZE;
    const j = fy | 0;
    const f = fy - j;
    const ty = f * f * (3 - 2 * f);
    const r0 = (j % cellsY) * cellsX;
    const r1 = ((j + 1) % cellsY) * cellsX;
    const row = y * SIZE;
    for (let x = 0; x < SIZE; x++) {
      const a = ix[x], b = nx[x], u = tx[x];
      const top = grid[r0 + a] * (1 - u) + grid[r0 + b] * u;
      const bot = grid[r1 + a] * (1 - u) + grid[r1 + b] * u;
      out[row + x] = top * (1 - ty) + bot * ty;
    }
  }
  return out;
}

function makeFbm(spec, seed) {
  const out = new Float32Array(SIZE * SIZE);
  let totalW = 0;
  let k = 0;
  for (const [cx, cy, w] of spec) {
    const oct = periodicOctave(cx, cy, seed + (++k) * 7919);
    for (let i = 0; i < out.length; i++) out[i] += oct[i] * w;
    totalW += w;
  }
  const inv = totalW > 0 ? 1 / totalW : 1;
  for (let i = 0; i < out.length; i++) out[i] *= inv;
  return out;
}

function smoothPeriodic(field, passes = 1) {
  let src = field;
  const tmp = new Float32Array(SIZE * SIZE);
  const mask = SIZE - 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < SIZE; y++) {
      const row = y * SIZE;
      for (let x = 0; x < SIZE; x++) {
        tmp[row + x] = (src[row + ((x - 1) & mask)] + src[row + x] * 2 + src[row + ((x + 1) & mask)]) * 0.25;
      }
    }
    const dst = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const r0 = ((y - 1) & mask) * SIZE;
      const r1 = y * SIZE;
      const r2 = ((y + 1) & mask) * SIZE;
      for (let x = 0; x < SIZE; x++) {
        dst[r1 + x] = (tmp[r0 + x] + tmp[r1 + x] * 2 + tmp[r2 + x]) * 0.25;
      }
    }
    src = dst;
  }
  return src;
}

function encodeWebpRGB(rArr, gArr, bArr, quality = 90) {
  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  const data = img.data;
  for (let i = 0, o = 0; i < SIZE * SIZE; i++, o += 4) {
    data[o] = clamp(Math.round(rArr[i]), 0, 255);
    data[o + 1] = clamp(Math.round(gArr[i]), 0, 255);
    data[o + 2] = clamp(Math.round(bArr[i]), 0, 255);
    data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.encodeSync('webp', quality);
}

// Bake tone (centered at 128) and surface (Sobel OpenGL normal XY centered at 128, B = roughness).
function bakePair(key, { toneR, toneG, toneB, height, rough, normalGain = 1.65, smoothPasses = 1, webpQuality = 90 }) {
  const n = SIZE * SIZE;
  let mR = 0, mG = 0, mB = 0;
  for (let i = 0; i < n; i++) {
    mR += toneR[i];
    mG += toneG[i];
    mB += toneB[i];
  }
  mR /= n; mG /= n; mB /= n;

  const outTR = new Float32Array(n);
  const outTG = new Float32Array(n);
  const outTB = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    outTR[i] = clamp(128 + (toneR[i] - mR), 44, 212);
    outTG[i] = clamp(128 + (toneG[i] - mG), 44, 212);
    outTB[i] = clamp(128 + (toneB[i] - mB), 44, 212);
  }

  const hSmooth = smoothPasses > 0 ? smoothPeriodic(height, smoothPasses) : height;
  const nx = new Float32Array(n);
  const ny = new Float32Array(n);
  const mask = SIZE - 1;
  let meanX = 0, meanY = 0;
  for (let y = 0; y < SIZE; y++) {
    const ym = ((y - 1) & mask) * SIZE;
    const y0 = y * SIZE;
    const yp = ((y + 1) & mask) * SIZE;
    for (let x = 0; x < SIZE; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;
      const gx = (
        (hSmooth[ym + xp] + 2 * hSmooth[y0 + xp] + hSmooth[yp + xp]) -
        (hSmooth[ym + xm] + 2 * hSmooth[y0 + xm] + hSmooth[yp + xm])
      ) * 0.25;
      const gy = (
        (hSmooth[ym + xm] + 2 * hSmooth[ym + x] + hSmooth[ym + xp]) -
        (hSmooth[yp + xm] + 2 * hSmooth[yp + x] + hSmooth[yp + xp])
      ) * 0.25;
      const i = y0 + x;
      nx[i] = -gx;
      ny[i] = gy;
      meanX += nx[i];
      meanY += ny[i];
    }
  }
  meanX /= n;
  meanY /= n;

  const outNR = new Float32Array(n);
  const outNG = new Float32Array(n);
  const outRough = new Float32Array(n);
  const scale = 127 * normalGain;
  for (let i = 0; i < n; i++) {
    outNR[i] = clamp(128 + (nx[i] - meanX) * scale, 26, 230);
    outNG[i] = clamp(128 + (ny[i] - meanY) * scale, 26, 230);
    outRough[i] = clamp(rough[i], 132, 252);
  }

  const toneBuf = encodeWebpRGB(outTR, outTG, outTB, webpQuality);
  const surfBuf = encodeWebpRGB(outNR, outNG, outRough, webpQuality);
  writeFileSync(resolve(OUT_DIR, `${key}-tone.webp`), toneBuf);
  writeFileSync(resolve(OUT_DIR, `${key}-surface.webp`), surfBuf);

  let tSum = 0, tSq = 0, rSum = 0;
  for (let i = 0; i < n; i++) {
    const lum = 0.2126 * outTR[i] + 0.7152 * outTG[i] + 0.0722 * outTB[i];
    tSum += lum;
    tSq += lum * lum;
    rSum += outRough[i];
  }
  const tMean = tSum / n;
  const tStd = Math.sqrt(Math.max(0, tSq / n - tMean * tMean));
  return {
    key,
    toneBytes: toneBuf.length,
    surfaceBytes: surfBuf.length,
    toneMean: tMean.toFixed(1),
    toneStd: tStd.toFixed(1),
    roughMean: (rSum / n).toFixed(1),
  };
}

// 1. Chiseled Coastal Alpine Limestone Ashlar Masonry (`stone`)
// Alternating tall/medium dressed stone courses, hand-chiseled diagonal dressing marks,
// deeply recessed lime-mortar joints, travertine micro-pitting, and warm/cool mineral variation.
function generateStone() {
  const n = SIZE * SIZE;
  const broad = makeFbm([[4, 4, 0.42], [8, 8, 0.33], [16, 16, 0.25]], 1101);
  const fine = makeFbm([[24, 24, 0.36], [48, 48, 0.34], [96, 96, 0.30]], 1107);
  const chisel = makeFbm([[48, 12, 0.55], [96, 24, 0.45]], 1113);
  const moss = makeFbm([[8, 8, 0.50], [16, 16, 0.50]], 1129);
  const toneR = new Float32Array(n), toneG = new Float32Array(n), toneB = new Float32Array(n);
  const height = new Float32Array(n), rough = new Float32Array(n);

  // Varied architectural ashlar course heights summing to 1.0 (5 courses).
  const courseEnds = [0.22, 0.41, 0.63, 0.80, 1.0];
  const courseCols = [3, 4, 3, 4, 3];
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    let rowIdx = 0;
    let v0 = 0;
    for (let r = 0; r < courseEnds.length; r++) {
      if (v < courseEnds[r]) { rowIdx = r; v0 = r === 0 ? 0 : courseEnds[r - 1]; break; }
    }
    const rowH = courseEnds[rowIdx] - v0;
    const rv = (v - v0) / rowH;
    const cols = courseCols[rowIdx];
    const stagger = (rowIdx % 2) * (0.5 / cols) + (hash2(0, rowIdx, 1, 5, 77) - 0.5) * 0.09;

    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const u = x / SIZE;
      const warp = (broad[i] - 0.5) * 0.013 + (fine[i] - 0.5) * 0.004;
      const colF = ((u + stagger + warp) % 1 + 1) % 1 * cols;
      const colIdx = Math.floor(colF);
      const cu = colF - colIdx;

      const blockTint = hash2(colIdx, rowIdx, cols, 5, 301) - 0.5;
      const blockWarm = hash2(colIdx, rowIdx, cols, 5, 509) - 0.5;
      const blockHeight = (hash2(colIdx, rowIdx, cols, 5, 719) - 0.5) * 0.24;
      const chiselAngle = hash2(colIdx, rowIdx, cols, 5, 919) > 0.5 ? 1 : -1;

      const dH = Math.min(rv, 1 - rv) * rowH;
      const dV = Math.min(cu, 1 - cu) / cols;
      const edgeDist = Math.min(dH, dV);

      const mortar = smoothstep(0.0045, 0.0135, edgeDist);
      const bevel = smoothstep(0.010, 0.032, edgeDist);
      const shoulder = (1 - bevel) * mortar;
      const dripUnder = (1 - smoothstep(0.0, 0.06, (1 - rv) * rowH)) * mortar;

      // Hand-chiseled diagonal stone dressing strokes + travertine pits.
      const toolStroke = Math.sin((u * 28 + chiselAngle * v * 14 + broad[i] * 0.7) * TAU) * 0.5 + 0.5;
      const cavity = smoothstep(0.18, 0.36, fine[i]);
      const jointDamp = (1 - smoothstep(0.005, 0.028, edgeDist)) * smoothstep(0.45, 0.78, moss[i]);

      const h = (
        0.10 +
        mortar * (0.52 + bevel * 0.24 + blockHeight) +
        (broad[i] - 0.5) * 0.20 +
        (fine[i] - 0.5) * 0.14 -
        (1 - cavity) * 0.12 +
        (chisel[i] - 0.5) * 0.08 * toolStroke
      );

      const shade = (
        128 +
        blockTint * 32 +
        (broad[i] - 0.5) * 24 +
        (fine[i] - 0.5) * 18 -
        (1 - cavity) * 14 -
        (1 - mortar) * 40 +
        shoulder * 11 -
        dripUnder * 7 -
        jointDamp * 14
      );
      toneR[i] = shade + blockWarm * 11 + (broad[i] - 0.5) * 6 - jointDamp * 8;
      toneG[i] = shade + blockWarm * 4 + jointDamp * 4;
      toneB[i] = shade - blockWarm * 9 - (1 - mortar) * 5 - jointDamp * 3;
      height[i] = h;
      rough[i] = lerp(244, 186 + (1 - cavity) * 26 + (broad[i] - 0.5) * 18 + jointDamp * 24, mortar);
    }
  }
  return bakePair('stone', { toneR, toneG, toneB, height, rough, normalGain: 1.95, smoothPasses: 1 });
}

// 2. European Fan-Arch Cobbles & Interlocking Harbor Granite Flagstones (`pave`)
// Authentic staggered dressed harbour setts with rounded worn shoulders, dark wet
// tidal mortar joints, granite quartz grain, and foot-polished crown sheen.
function generatePave() {
  const n = SIZE * SIZE;
  const broad = makeFbm([[4, 4, 0.44], [8, 8, 0.34], [16, 16, 0.22]], 2203);
  const grit = makeFbm([[24, 24, 0.40], [64, 64, 0.35], [128, 128, 0.25]], 2213);
  const wear = makeFbm([[6, 6, 0.60], [12, 12, 0.40]], 2237);
  const toneR = new Float32Array(n), toneG = new Float32Array(n), toneB = new Float32Array(n);
  const height = new Float32Array(n), rough = new Float32Array(n);

  const rows = 8;
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const u = x / SIZE;
      // Subtle European fan-arch wave across courses (strictly periodic across 2 arches per tile).
      const archWave = Math.sin(u * TAU * 2) * 0.042;
      const vArch = ((v + archWave + (broad[i] - 0.5) * 0.012) % 1 + 1) % 1;
      const rowF = vArch * rows;
      const rowIdx = Math.floor(rowF);
      const rv = rowF - rowIdx;

      const cols = rowIdx % 2 === 0 ? 6 : 7;
      const offset = (rowIdx * 0.31) % 1;
      const colF = ((u + offset + (broad[i] - 0.5) * 0.014) % 1 + 1) % 1 * cols;
      const colIdx = Math.floor(colF);
      const cu = colF - colIdx;

      const settTint = hash2(colIdx, rowIdx, cols, rows, 411) - 0.5;
      const settWarm = hash2(colIdx, rowIdx, cols, rows, 619) - 0.5;
      const settLift = (hash2(colIdx, rowIdx, cols, rows, 823) - 0.5) * 0.18;

      const dH = Math.min(rv, 1 - rv) / rows;
      const dV = Math.min(cu, 1 - cu) / cols;
      const cornerCut = Math.hypot(Math.max(0, 0.022 - dH), Math.max(0, 0.022 - dV));
      const d = Math.min(dH, dV) - cornerCut * 0.34;

      const joint = smoothstep(0.0042, 0.0135, d);
      const crown = smoothstep(0.010, 0.046, d);
      const polish = smoothstep(0.030, 0.068, d) * (0.6 + 0.4 * wear[i]);

      const h = (
        0.08 +
        joint * (0.48 + crown * 0.30 + settLift) +
        (broad[i] - 0.5) * 0.14 +
        (grit[i] - 0.5) * 0.12
      );
      const base = (
        128 +
        settTint * 34 +
        (broad[i] - 0.5) * 20 +
        (grit[i] - 0.5) * 18 -
        (1 - joint) * 42 +
        polish * 10
      );
      toneR[i] = base + settWarm * 9 + polish * 3;
      toneG[i] = base + settWarm * 3 + polish * 2;
      toneB[i] = base - settWarm * 8 + (1 - joint) * 4;
      height[i] = h;
      // Foot-worn granite crowns glint gently under golden hour; recessed mortar stays matte.
      rough[i] = lerp(244, 166 + (1 - polish) * 26 + (grit[i] - 0.5) * 22, joint);
    }
  }
  return bakePair('pave', { toneR, toneG, toneB, height, rough, normalGain: 2.0, smoothPasses: 1 });
}

// 3. Hand-Troweled Mediterranean & Alpine Limewash Plaster (`plaster`)
// Sweeping plasterer trowel crescents, warm mineral limewash blotches, faint aged
// under-plaster warmth, vertical coastal rain patina, and fine sand aggregate.
function generatePlaster() {
  const n = SIZE * SIZE;
  const wash = makeFbm([[4, 4, 0.46], [8, 8, 0.32], [16, 16, 0.22]], 3301);
  const trowel = makeFbm([[6, 12, 0.44], [12, 24, 0.34], [24, 48, 0.22]], 3319);
  const sand = makeFbm([[32, 32, 0.42], [64, 64, 0.34], [128, 128, 0.24]], 3329);
  const streak = makeFbm([[12, 2, 0.55], [24, 4, 0.45]], 3343);
  const toneR = new Float32Array(n), toneG = new Float32Array(n), toneB = new Float32Array(n);
  const height = new Float32Array(n), rough = new Float32Array(n);

  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const u = x / SIZE;
      // Overlapping artisanal trowel sweep arcs + thin lime-crust edges.
      const arc1 = Math.sin((u * 3 + Math.sin(v * TAU * 2) * 0.24 + wash[i] * 0.55) * TAU);
      const arc2 = Math.sin((v * 4 - Math.cos(u * TAU * 2) * 0.20 + trowel[i] * 0.45) * TAU);
      const ridge = smoothstep(-0.1, 0.85, arc1) * 0.22 + smoothstep(0.1, 0.9, arc2) * 0.14;
      const peelEdge = smoothstep(0.66, 0.74, wash[i] * 0.7 + trowel[i] * 0.3);

      const h = (
        0.48 +
        (wash[i] - 0.5) * 0.30 +
        (trowel[i] - 0.5) * 0.26 +
        ridge -
        peelEdge * 0.16 +
        (sand[i] - 0.5) * 0.14
      );
      const rainWash = smoothstep(0.42, 0.82, streak[i]) * 14;
      const base = (
        128 +
        (wash[i] - 0.5) * 34 +
        (trowel[i] - 0.5) * 20 +
        (sand[i] - 0.5) * 14 +
        ridge * 12 -
        peelEdge * 14 -
        rainWash
      );
      toneR[i] = base + (wash[i] - 0.5) * 9 + peelEdge * 6;
      toneG[i] = base + (wash[i] - 0.5) * 4 + peelEdge * 2;
      toneB[i] = base - (wash[i] - 0.5) * 10 - peelEdge * 4;
      height[i] = h;
      rough[i] = 216 + (sand[i] - 0.5) * 26 + peelEdge * 18 + (1 - wash[i]) * 14;
    }
  }
  return bakePair('plaster', { toneR, toneG, toneB, height, rough, normalGain: 1.55, smoothPasses: 1 });
}

// 4. Tar-Caulked Shipyard Seasoned Oak Planks & Timber Decking (`wood`)
// Authentic staggered oak planking with pitch-black caulking seams, organic cathedral
// growth rings, tight knots, fine longitudinal fiber grooves, and rusted iron nail-heads.
function generateWood() {
  const n = SIZE * SIZE;
  const warpField = makeFbm([[4, 2, 0.52], [8, 4, 0.30], [16, 8, 0.18]], 4409);
  const fiber = makeFbm([[48, 4, 0.45], [96, 8, 0.35], [160, 16, 0.20]], 4421);
  const fine = makeFbm([[32, 16, 0.55], [64, 32, 0.45]], 4441);
  const toneR = new Float32Array(n), toneG = new Float32Array(n), toneB = new Float32Array(n);
  const height = new Float32Array(n), rough = new Float32Array(n);

  const planks = 6;
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const u = x / SIZE;
      const pF = u * planks;
      const pIdx = Math.floor(pF);
      const pu = pF - pIdx;

      const buttV = hash2(pIdx, 0, planks, 1, 901);
      const dvButt = Math.min(Math.abs(v - buttV), 1 - Math.abs(v - buttV));
      const dSeamX = Math.min(pu, 1 - pu) / planks;

      const seamX = smoothstep(0.0028, 0.0092, dSeamX);
      const seamY = smoothstep(0.0022, 0.0072, dvButt);
      const seam = seamX * seamY;
      const chamfer = 1 - smoothstep(0.008, 0.028, dSeamX);

      const plankTone = hash2(pIdx, 1, planks, 2, 419) - 0.5;
      const plankPhase = hash2(pIdx, 2, planks, 3, 613) * TAU;
      const ringFreq = 4.2 + hash2(pIdx, 3, planks, 4, 733) * 3.8;

      // Occasional tight oak knot warping grain naturally around it.
      const knotU = 0.28 + hash2(pIdx, 4, planks, 5, 811) * 0.44;
      const knotV = (buttV + 0.45) % 1;
      const kdv = Math.min(Math.abs(v - knotV), 1 - Math.abs(v - knotV));
      const knotDist = Math.hypot((pu - knotU) / planks * 2.4, kdv * 1.1);
      const knotWarp = Math.exp(-knotDist * knotDist * 190) * 1.6;
      const knotDark = Math.exp(-knotDist * knotDist * 650);

      const cathedral = Math.sin(v * TAU + plankPhase) * 0.55 + Math.sin(v * TAU * 2 - plankPhase * 1.3) * 0.25;
      const grainCoord = pu * ringFreq + cathedral + (warpField[i] - 0.5) * 3.6 + knotWarp;
      const rawRing = 0.5 + 0.5 * Math.sin(grainCoord * TAU);
      const latewood = Math.pow(rawRing, 2.5);
      const fiberStreak = fiber[i] - 0.5;

      // Twin iron treenails / boat nails flanking each butt joint with faint dark iron bleed.
      let nailDip = 0, ironStain = 0;
      for (const nSign of [-1, 1]) {
        const nv = (buttV + nSign * 0.032 + 1) % 1;
        const dnv = Math.min(Math.abs(v - nv), 1 - Math.abs(v - nv));
        for (const nu of [0.24, 0.76]) {
          const dx = (pu - nu) / planks;
          const dd = Math.hypot(dx, dnv);
          nailDip = Math.max(nailDip, 1 - smoothstep(0.004, 0.0095, dd));
          ironStain = Math.max(ironStain, Math.exp(-(dx * dx * 18000 + dnv * dnv * 1400)));
        }
      }

      const h = (
        0.12 +
        seam * (0.60 - latewood * 0.14 + fiberStreak * 0.18 - chamfer * 0.08 - knotDark * 0.14) -
        nailDip * 0.20
      );
      const base = (
        128 +
        plankTone * 32 -
        latewood * 22 +
        fiberStreak * 26 +
        (fine[i] - 0.5) * 12 -
        chamfer * 10 -
        (1 - seam) * 40 -
        knotDark * 26 -
        nailDip * 26 -
        ironStain * 12
      );
      toneR[i] = base + plankTone * 8 - latewood * 3 - ironStain * 4;
      toneG[i] = base + plankTone * 3 - ironStain * 4;
      toneB[i] = base - plankTone * 7 + latewood * 2 - ironStain * 2;
      height[i] = h;
      rough[i] = lerp(234, 162 + latewood * 28 + (1 - fiber[i]) * 24 + chamfer * 16, seam);
    }
  }
  return bakePair('wood', { toneR, toneG, toneB, height, rough, normalGain: 2.05, smoothPasses: 1 });
}

// 5. Riveted Brushed Maritime Bronze & Verdigris Seam Plates (`metal`)
// Heavy staggered sluice/shipyard armor plates, crisp beveled lap seams, double-row
// embossed bronze rivet domes, fine brushed streaks, and oxidized seam patina.
function generateMetal() {
  const n = SIZE * SIZE;
  const patina = makeFbm([[4, 4, 0.45], [8, 8, 0.33], [16, 16, 0.22]], 5501);
  const brushed = makeFbm([[8, 64, 0.55], [16, 128, 0.45]], 5519);
  const streaks = makeFbm([[16, 4, 0.52], [32, 8, 0.48]], 5527);
  const micro = makeFbm([[32, 32, 0.55], [64, 64, 0.45]], 5531);
  const toneR = new Float32Array(n), toneG = new Float32Array(n), toneB = new Float32Array(n);
  const height = new Float32Array(n), rough = new Float32Array(n);

  const cols = 2, rows = 3;
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    const rF = v * rows;
    const rIdx = Math.floor(rF);
    const rv = rF - rIdx;
    const stagger = (rIdx % 2) * (0.5 / cols);

    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const u = x / SIZE;
      const cF = ((u + stagger) % 1) * cols;
      const cIdx = Math.floor(cF);
      const cu = cF - cIdx;

      const plateTone = hash2(cIdx, rIdx, cols, rows, 577) - 0.5;
      const dH = Math.min(rv, 1 - rv) / rows;
      const dV = Math.min(cu, 1 - cu) / cols;
      const dEdge = Math.min(dH, dV);

      const seam = smoothstep(0.0030, 0.0105, dEdge);
      const bevelLip = (1 - smoothstep(0.008, 0.022, dEdge)) * seam;
      const patinaHalo = (1 - smoothstep(0.008, 0.056, dEdge)) * seam * (0.65 + 0.7 * patina[i]);

      // Embossed circular bronze rivets with recessed collar shadows along all 4 margins.
      let rivetDome = 0;
      let rivetCollar = 0;
      const insetX = 0.064, insetY = 0.084;
      if (cu < 0.14 || cu > 0.86 || rv < 0.18 || rv > 0.82) {
        const rivetCols = 7, rivetRows = 4;
        const rx = Math.round(cu * rivetCols) / rivetCols;
        const ry = Math.round(rv * rivetRows) / rivetRows;
        const candidates = [
          [clamp(rx, insetX, 1 - insetX), insetY],
          [clamp(rx, insetX, 1 - insetX), 1 - insetY],
          [insetX, clamp(ry, insetY, 1 - insetY)],
          [1 - insetX, clamp(ry, insetY, 1 - insetY)],
        ];
        for (const [cx, cy] of candidates) {
          const dist = Math.hypot((cu - cx) / cols, (rv - cy) / rows);
          if (dist < 0.013) {
            const q = 1 - dist / 0.013;
            rivetDome = Math.max(rivetDome, Math.sqrt(q) * 0.48);
          } else if (dist < 0.021) {
            rivetCollar = Math.max(rivetCollar, 1 - (dist - 0.013) / 0.008);
          }
        }
      }

      const h = (
        0.20 +
        seam * (0.48 + bevelLip * 0.08) +
        rivetDome -
        rivetCollar * 0.06 +
        (patina[i] - 0.5) * 0.10 +
        (brushed[i] - 0.5) * 0.07
      );
      const base = (
        128 +
        plateTone * 24 +
        (patina[i] - 0.5) * 22 +
        (brushed[i] - 0.5) * 14 +
        (streaks[i] - 0.5) * 12 +
        (micro[i] - 0.5) * 8 -
        (1 - seam) * 36 +
        bevelLip * 10 +
        rivetDome * 42 -
        rivetCollar * 16 -
        patinaHalo * 10
      );
      // Warm burnished bronze centers + cool verdigris patina tucked inside seams & rivet collars.
      const ox = clamp(patinaHalo + rivetCollar * 0.55, 0, 1.2);
      toneR[i] = base - ox * 12 + rivetDome * 11;
      toneG[i] = base + ox * 7 + rivetDome * 6;
      toneB[i] = base + ox * 8 - rivetDome * 5;
      height[i] = h;
      rough[i] = lerp(218, 138 + ox * 46 + (patina[i] - 0.5) * 24 + (brushed[i] - 0.5) * 12 - rivetDome * 22, seam);
    }
  }
  return bakePair('metal', { toneR, toneG, toneB, height, rough, normalGain: 1.85, smoothPasses: 1 });
}

// 6. Overlapping Sculpted Terracotta & Standing-Seam Copper Roof Tiles (`roof`)
// Rich curved barrel-ribbed courses with deep overlapping drip shadows, crisp vertical
// standing seams, salt-rain patina streaks, and varied weathered tile values.
function generateRoof() {
  const n = SIZE * SIZE;
  const weather = makeFbm([[4, 4, 0.44], [8, 8, 0.34], [16, 16, 0.22]], 6607);
  const streaks = makeFbm([[24, 4, 0.55], [48, 8, 0.45]], 6619);
  const grain = makeFbm([[32, 32, 0.55], [64, 64, 0.45]], 6637);
  const toneR = new Float32Array(n), toneG = new Float32Array(n), toneB = new Float32Array(n);
  const height = new Float32Array(n), rough = new Float32Array(n);

  const courses = 8, seams = 8;
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    const cF = v * courses;
    const cIdx = Math.floor(cF);
    const cv = cF - cIdx;
    const stagger = (cIdx % 2) * (0.5 / seams);

    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const u = x / SIZE;
      const sF = ((u + stagger) % 1) * seams;
      const sIdx = Math.floor(sF);
      const su = sF - sIdx;

      const tileVar = hash2(sIdx, cIdx, seams, courses, 683) - 0.5;
      const lip = smoothstep(0.0, 0.14, cv);
      const ribDist = Math.min(su, 1 - su) / seams;
      const standingRib = (1 - smoothstep(0.004, 0.016, ribDist)) * 0.34;
      // Subtle concave dish across each copper/terracotta pan between standing ribs.
      const panCurve = Math.sin(su * Math.PI) * 0.14;

      const h = (
        0.16 +
        cv * 0.36 +
        lip * 0.20 +
        standingRib +
        panCurve +
        (weather[i] - 0.5) * 0.12 +
        (grain[i] - 0.5) * 0.08
      );
      const base = (
        128 +
        tileVar * 26 +
        (weather[i] - 0.5) * 20 +
        (streaks[i] - 0.5) * 20 +
        (grain[i] - 0.5) * 10 -
        (1 - lip) * 34 +
        standingRib * 34 +
        panCurve * 12
      );
      toneR[i] = base - (1 - streaks[i]) * 7;
      toneG[i] = base + (weather[i] - 0.5) * 7;
      toneB[i] = base + (1 - streaks[i]) * 6;
      height[i] = h;
      rough[i] = 178 + (1 - lip) * 32 + (weather[i] - 0.5) * 26 + (grain[i] - 0.5) * 14 - standingRib * 18;
    }
  }
  return bakePair('roof', { toneR, toneG, toneB, height, rough, normalGain: 1.85, smoothPasses: 1 });
}

// 7. Heavy Woven Maritime Sailcloth & Stitched Bazaar Canvas (`fabric`)
// Broad stitched canvas panels, twin seam-stitch dimples, soft organic drape folds,
// and band-limited tactile warp-and-weft weave (zero distant moiré!).
function generateFabric() {
  const n = SIZE * SIZE;
  const folds = makeFbm([[3, 3, 0.52], [6, 6, 0.32], [12, 12, 0.16]], 7703);
  const softGrain = makeFbm([[24, 24, 0.55], [48, 48, 0.45]], 7717);
  const toneR = new Float32Array(n), toneG = new Float32Array(n), toneB = new Float32Array(n);
  const height = new Float32Array(n), rough = new Float32Array(n);

  const panels = 4;
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const u = x / SIZE;
      const pF = u * panels;
      const pIdx = Math.floor(pF);
      const pu = pF - pIdx;
      const seamDist = Math.min(pu, 1 - pu) / panels;
      const hemRidge = (1 - smoothstep(0.004, 0.019, seamDist)) * 0.30;
      const stitch = (
        (1 - smoothstep(0.002, 0.006, Math.abs(seamDist - 0.014))) *
        (0.5 + 0.5 * Math.sin(v * TAU * 44))
      ) * 0.12;
      const stripeTint = (pIdx % 2 === 0 ? 1 : -1) * 7;

      const drape = Math.sin((u * 4 + v * 2 + folds[i] * 0.55) * TAU) * 0.30 + (folds[i] - 0.5) * 0.42;
      const weave = (Math.sin(u * TAU * 44) * 0.5 + Math.sin(v * TAU * 44) * 0.5) * 0.06;

      const h = 0.5 + drape + hemRidge - stitch + weave + (softGrain[i] - 0.5) * 0.08;
      const base = (
        128 +
        stripeTint +
        drape * 34 +
        (softGrain[i] - 0.5) * 16 +
        hemRidge * 24 -
        stitch * 28 +
        weave * 28
      );
      toneR[i] = base + drape * 6;
      toneG[i] = base + drape * 2;
      toneB[i] = base - drape * 6;
      height[i] = h;
      rough[i] = 220 + (softGrain[i] - 0.5) * 20 - drape * 12;
    }
  }
  return bakePair('fabric', { toneR, toneG, toneB, height, rough, normalGain: 1.4, smoothPasses: 1 });
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const results = [
    generateStone(),
    generatePave(),
    generatePlaster(),
    generateWood(),
    generateMetal(),
    generateRoof(),
    generateFabric(),
  ];
  let totalBytes = 0;
  for (const r of results) {
    totalBytes += r.toneBytes + r.surfaceBytes;
    console.log(
      `[vespera-pbr] ${r.key.padEnd(7)} tone=${(r.toneBytes / 1024).toFixed(1)}KB (mean=${r.toneMean}, std=${r.toneStd}) ` +
      `surface=${(r.surfaceBytes / 1024).toFixed(1)}KB (roughMean=${r.roughMean})`
    );
  }
  console.log(`[vespera-pbr] TOTAL 14 WebPs = ${(totalBytes / 1024).toFixed(1)} KB`);
}

main();
