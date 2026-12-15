import * as THREE from 'three';

const EYE_MIN_Y = 0.80;
const EYE_MAX_Y = 1.80;
const TAU = Math.PI * 2;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Sightline hygiene envelope for eye-level corridor (y = 0.8..1.8m):
// <= 0.10 by 0.35s, strictly 0 by 0.45s (well inside the 0.48s budget).
function sightlineEnvelope(elapsed, clean) {
  const startFade = clean ? 0.11 : 0.15;
  const knee = clean ? 0.25 : 0.35;
  const zeroAt = clean ? 0.34 : 0.45;
  if (elapsed <= startFade) return 1;
  if (elapsed >= zeroAt) return 0;
  if (elapsed <= knee) {
    const p = (elapsed - startFade) / (knee - startFade);
    return 1 - 0.92 * (p * p * (3 - 2 * p));
  }
  const p = (elapsed - knee) / (zeroAt - knee);
  return 0.08 * (1 - p * p * (3 - 2 * p));
}

// Fast deterministic integer hash -> [0, 1).
function hash01(seed, idx) {
  let n = (seed * 374761393 + idx * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967296;
}

export const KILL_FX_ARCHETYPES = Object.freeze([
  Object.freeze({
    id: 'ash_burst',
    name: '灰烬粉尘爆散',
    nameEn: 'Ash & Ember Burst',
    weapon: 'rifle',
    style: 'tactical',
    skinLabel: 'EQ-17 战术近未来步枪',
    shortLabel: 'EQ-17 战术 · 灰烬粉尘爆散',
    core: '#fff6d6',
    primary: '#ff6e14',
    secondary: '#ffc642',
    dark: '#1c1715',
    palette: Object.freeze({ core: '#fff6d6', primary: '#ff6e14', secondary: '#ffc642', dark: '#1c1715' }),
    duration: 0.85,
    corpseHideDelay: 0.14,
    summary: '炽白闪爆 + 冲击环 + 速度拉伸余烬升腾 + 焦炭灰片白昼反差',
  }),
  Object.freeze({
    id: 'seraph_ascension',
    name: '圣羽星穹升天',
    nameEn: 'Seraph Ascension',
    weapon: 'sniper',
    style: 'luminous',
    skinLabel: 'NT-90 星穹能量狙击枪',
    shortLabel: 'NT-90 星穹 · 圣羽星穹升天',
    core: '#ffffff',
    primary: '#ffe27a',
    secondary: '#4ae8ff',
    dark: '#433863',
    palette: Object.freeze({ core: '#ffffff', primary: '#ffe27a', secondary: '#4ae8ff', dark: '#433863' }),
    duration: 0.88,
    corpseHideDelay: 0.16,
    summary: '空心菲涅尔光柱 + 视线上方双翼舒展 + 旋转金环 + 螺旋光羽',
  }),
  Object.freeze({
    id: 'voltaic_arc',
    name: '苍雷电磁击穿',
    nameEn: 'Voltaic Arc Shatter',
    weapon: 'sniper',
    style: 'tactical',
    skinLabel: 'NT-90 双轨电磁狙击枪',
    shortLabel: 'NT-90 电磁 · 苍雷电磁击穿',
    core: '#f2feff',
    primary: '#10ceff',
    secondary: '#d88440',
    dark: '#0b1b3b',
    palette: Object.freeze({ core: '#f2feff', primary: '#10ceff', secondary: '#d88440', dark: '#0b1b3b' }),
    duration: 0.68,
    corpseHideDelay: 0.11,
    summary: '苍青电频闪 + 5道动态折线雷弧 + 贴地电震环 + 高速针状电花',
  }),
  Object.freeze({
    id: 'cryo_shatter',
    name: '棱晶脉冲爆碎',
    nameEn: 'Cryo Crystal Shatter',
    weapon: 'rifle',
    style: 'luminous',
    skinLabel: 'EQ-17 等离子脉冲步枪',
    shortLabel: 'EQ-17 流光 · 棱晶脉冲爆碎',
    core: '#f2feff',
    primary: '#10c8ff',
    secondary: '#9970ff',
    dark: '#0e3a5d',
    palette: Object.freeze({ core: '#f2feff', primary: '#10c8ff', secondary: '#9970ff', dark: '#0e3a5d' }),
    duration: 0.72,
    corpseHideDelay: 0.055,
    summary: '55ms 棱晶顿帧定格 + 六角冰环 + 翻滚八面体晶屑速降退场',
  }),
  Object.freeze({
    id: 'cyber_derez',
    name: '暗影矩阵解构',
    nameEn: 'Cyber Voxel De-Rez',
    weapon: 'rifle',
    style: 'shadow',
    skinLabel: 'EQ-17 暗影电磁无托枪',
    shortLabel: 'EQ-17 暗影 · 暗影矩阵解构',
    core: '#fff6e2',
    primary: '#ff1a34',
    secondary: '#ff7034',
    dark: '#181c26',
    palette: Object.freeze({ core: '#fff6e2', primary: '#ff1a34', secondary: '#ff7034', dark: '#181c26' }),
    duration: 0.75,
    corpseHideDelay: 0.15,
    summary: '绯红扫描线自下而上切离 + 六边形线框地环 + 量化像素方块升空缩灭',
  }),
  Object.freeze({
    id: 'void_implosion',
    name: '虚空奇点坍缩',
    nameEn: 'Void Singularity Implosion',
    weapon: 'sniper',
    style: 'shadow',
    skinLabel: 'NT-90 暗影反器材狙击枪',
    shortLabel: 'NT-90 暗影 · 虚空奇点坍缩',
    core: '#ffdfb8',
    primary: '#ff2866',
    secondary: '#c238ff',
    dark: '#07040f',
    palette: Object.freeze({ core: '#ffdfb8', primary: '#ff2866', secondary: '#c238ff', dark: '#07040f' }),
    duration: 0.78,
    corpseHideDelay: 0.145,
    summary: '0-145ms 向心螺旋吸噬入黑曜奇点 + 吸积光环 → 145ms 真空瞬爆弹开',
  }),
]);

const ARCHETYPE_MAP = new Map(KILL_FX_ARCHETYPES.map(a => [a.id, a]));

const WEAPON_STYLE_MAP = {
  'rifle:tactical': 'ash_burst',
  'knife:tactical': 'ash_burst',
  'sniper:luminous': 'seraph_ascension',
  'sniper:tactical': 'voltaic_arc',
  'rifle:luminous': 'cryo_shatter',
  'knife:luminous': 'cryo_shatter',
  'rifle:shadow': 'cyber_derez',
  'sniper:shadow': 'void_implosion',
  'knife:shadow': 'void_implosion',
};

export function resolveKillFinisherId(weapon, style) {
  const key = `${weapon || ''}:${style || ''}`;
  return WEAPON_STYLE_MAP[key] || 'ash_burst';
}

// ---------------------------------------------------------------------------
// Procedural Lightweight Geometries (built once at system creation)
// ---------------------------------------------------------------------------

// Tapered 8-face elongated diamond needle pointing along +Y for velocity-stretched sparks.
function createDiamondNeedleGeometry() {
  const g = new THREE.BufferGeometry();
  const topY = 0.56;
  const midY = 0.08;
  const botY = -0.44;
  const r = 0.11;
  const positions = new Float32Array([
    // Upper 4 faces
    0, topY, 0,   r, midY, 0,   0, midY, r,
    0, topY, 0,   0, midY, r,  -r, midY, 0,
    0, topY, 0,  -r, midY, 0,   0, midY, -r,
    0, topY, 0,   0, midY, -r,  r, midY, 0,
    // Lower 4 faces
    0, botY, 0,   0, midY, r,   r, midY, 0,
    0, botY, 0,  -r, midY, 0,   0, midY, r,
    0, botY, 0,   0, midY, -r, -r, midY, 0,
    0, botY, 0,   r, midY, 0,   0, midY, -r,
  ]);
  const uvs = new Float32Array(24 * 2);
  for (let i = 0; i < 24; i++) {
    const y = positions[i * 3 + 1];
    uvs[i * 2] = 0.5;
    uvs[i * 2 + 1] = clamp((y - botY) / (topY - botY), 0, 1);
  }
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Curved organic diamond flake / stylized feather card (6 tris, double-sided with camber).
function createFeatherFlakeGeometry() {
  const g = new THREE.BufferGeometry();
  const positions = new Float32Array([
    // Spine tip -> left/right mid -> tail (subtle Z camber for 3D tumble readability)
    0,  0.52,  0.00,  -0.20,  0.12, 0.035,   0.00,  0.10, -0.02,
    0,  0.52,  0.00,   0.00,  0.10, -0.02,   0.20,  0.12, 0.035,
   -0.20, 0.12, 0.035, -0.14, -0.26, 0.02,   0.00,  0.10, -0.02,
    0.00, 0.10, -0.02,  0.14, -0.26, 0.02,   0.20,  0.12, 0.035,
   -0.14, -0.26, 0.02,  0.00, -0.52, 0.00,   0.00,  0.10, -0.02,
    0.00, 0.10, -0.02,  0.00, -0.52, 0.00,   0.14, -0.26, 0.02,
  ]);
  const uvs = new Float32Array([
    0.5, 1.0,  0.0, 0.62, 0.5, 0.60,
    0.5, 1.0,  0.5, 0.60, 1.0, 0.62,
    0.0, 0.62, 0.15, 0.24, 0.5, 0.60,
    0.5, 0.60, 0.85, 0.24, 1.0, 0.62,
    0.15, 0.24, 0.5, 0.0, 0.5, 0.60,
    0.5, 0.60, 0.5, 0.0, 0.85, 0.24,
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Sharp flat-faceted elongated octahedron crystal shard.
function createCrystalShardGeometry() {
  const base = new THREE.OctahedronGeometry(0.45, 0);
  const g = base.index ? base.toNonIndexed() : base;
  if (base.index) base.dispose();
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setXYZ(i, x * 0.68, y * 1.65, z * 0.54);
  }
  g.computeVertexNormals();
  return g;
}

// Crossed 3-plane radiant star flare for 0-45ms impact flash.
function createStarFlareGeometry() {
  const verts = [];
  const uvs = [];
  const pushPlane = (rotY, rotX, size) => {
    const half = size * 0.5;
    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    const cx = Math.cos(rotX), sx = Math.sin(rotX);
    const pts = [
      [-half, -half, 0, 0, 0],
      [ half, -half, 0, 1, 0],
      [ half,  half, 0, 1, 1],
      [-half, -half, 0, 0, 0],
      [ half,  half, 0, 1, 1],
      [-half,  half, 0, 0, 1],
    ];
    for (const [px, py, pz, u, v] of pts) {
      // Rotate X then Y
      const y1 = py * cx - pz * sx;
      const z1 = py * sx + pz * cx;
      const x2 = px * cy + z1 * sy;
      const z2 = -px * sy + z1 * cy;
      verts.push(x2, y1, z2);
      uvs.push(u, v);
    }
  };
  pushPlane(0, 0, 1.0);
  pushPlane(Math.PI * 0.5, 0, 1.0);
  pushPlane(0, Math.PI * 0.5, 0.85);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

// Crisp precision 4-point cross-flare geometry for headshots.
function createHeadCrossGeometry() {
  const verts = [];
  const uvs = [];
  const addBlade = (angle, len, width) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    const tx = (x, y) => [x * c - y * s, x * s + y * c];
    const p0 = tx(-len, 0);
    const p1 = tx(0, -width);
    const p2 = tx(len, 0);
    const p3 = tx(0, width);
    // XY plane + rotated 90deg around Y so visible from any azimuth
    for (const rot90 of [false, true]) {
      const emit = (p, u, v) => {
        if (!rot90) verts.push(p[0], p[1], 0);
        else verts.push(0, p[1], p[0]);
        uvs.push(u, v);
      };
      emit(p0, 0, 0.5); emit(p1, 0.5, 0); emit(p2, 1, 0.5);
      emit(p0, 0, 0.5); emit(p2, 1, 0.5); emit(p3, 0.5, 1);
    }
  };
  addBlade(0, 0.82, 0.055);
  addBlade(Math.PI * 0.5, 0.68, 0.055);
  addBlade(Math.PI * 0.25, 0.44, 0.032);
  addBlade(-Math.PI * 0.25, 0.44, 0.032);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

// Flat hexagonal wireframe/segmented ground ring (for Cryo Frost & Cyber De-Rez).
function createHexRingGeometry(innerR = 0.82, outerR = 0.96, includeInnerTick = true) {
  const verts = [];
  const uvs = [];
  const addRing = (r0, r1) => {
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * TAU;
      const a1 = ((i + 1) / 6) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      verts.push(
        c0 * r0, 0, s0 * r0,  c0 * r1, 0, s0 * r1,  c1 * r1, 0, s1 * r1,
        c0 * r0, 0, s0 * r0,  c1 * r1, 0, s1 * r1,  c1 * r0, 0, s1 * r0,
      );
      uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
  };
  addRing(innerR, outerR);
  if (includeInnerTick) {
    addRing(innerR * 0.62, innerR * 0.69);
    // 6 crisp radial spoke ticks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      const px = -s * 0.022, pz = c * 0.022;
      const r0 = innerR * 0.69, r1 = innerR;
      verts.push(
        c * r0 - px, 0, s * r0 - pz,  c * r1 - px, 0, s * r1 - pz,  c * r1 + px, 0, s * r1 + pz,
        c * r0 - px, 0, s * r0 - pz,  c * r1 + px, 0, s * r1 + pz,  c * r0 + px, 0, s * r0 + pz,
      );
      uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Twin sculpted low-poly angelic wings in ONE single draw call (aSide = -1 left, +1 right).
function createTwinAngelWingsGeometry() {
  const verts = [];
  const uvs = [];
  const sides = [];
  const tiers = [];

  const addFeather = (side, bx, by, bz, len, width, sweepAngle, liftAngle, zCurve, tier) => {
    const ca = Math.cos(sweepAngle), sa = Math.sin(sweepAngle);
    const cl = Math.cos(liftAngle), sl = Math.sin(liftAngle);
    // Local feather axes: dir along blade, perp across width
    const dx = side * ca * cl;
    const dy = sa * cl;
    const dz = sl;
    const wx = -sa * side;
    const wy = ca;
    const wz = 0.14;

    const pBase = [bx, by, bz];
    const pMidL = [bx + dx * len * 0.44 + wx * width * 0.55, by + dy * len * 0.44 + wy * width * 0.55, bz + dz * len * 0.44 + wz * width * 0.4 + zCurve * 0.4];
    const pMidR = [bx + dx * len * 0.44 - wx * width * 0.48, by + dy * len * 0.44 - wy * width * 0.48, bz + dz * len * 0.44 - wz * width * 0.4 + zCurve * 0.4];
    const pSpine = [bx + dx * len * 0.48, by + dy * len * 0.48, bz + dz * len * 0.48 + zCurve * 0.65 - 0.03];
    const pTip = [bx + dx * len, by + dy * len, bz + dz * len + zCurve];

    const pushTri = (a, b, c, ua, ub, uc) => {
      if (side < 0) {
        verts.push(...a, ...c, ...b);
        uvs.push(...ua, ...uc, ...ub);
      } else {
        verts.push(...a, ...b, ...c);
        uvs.push(...ua, ...ub, ...uc);
      }
      sides.push(side, side, side);
      tiers.push(tier, tier, tier);
    };

    pushTri(pBase, pMidL, pSpine, [0, 0.5], [0.45, 1.0], [0.48, 0.5]);
    pushTri(pBase, pSpine, pMidR, [0, 0.5], [0.48, 0.5], [0.45, 0.0]);
    pushTri(pSpine, pMidL, pTip,  [0.48, 0.5], [0.45, 1.0], [1.0, 0.5]);
    pushTri(pSpine, pTip, pMidR,  [0.48, 0.5], [1.0, 0.5], [0.45, 0.0]);
  };

  for (const side of [-1, 1]) {
    // Upper primary pinion feathers (sweeping gracefully high and wide)
    for (let i = 0; i < 7; i++) {
      const f = i / 6;
      const bx = side * (0.10 + f * 0.36);
      const by = 0.06 + Math.sin(f * Math.PI * 0.72) * 0.34;
      const bz = -0.05 - f * 0.14;
      const len = 0.78 + (1 - Math.abs(f - 0.35)) * 0.44;
      const width = 0.14 - f * 0.025;
      const sweep = 0.62 - f * 0.88;
      const lift = -0.26 - f * 0.16;
      const zCurve = -0.18 - f * 0.12;
      addFeather(side, bx, by, bz, len, width, sweep, lift, zCurve, 0.95);
    }
    // Mid-wing secondary coverts
    for (let i = 0; i < 5; i++) {
      const f = i / 4;
      const bx = side * (0.09 + f * 0.30);
      const by = 0.02 + Math.sin(f * Math.PI * 0.7) * 0.22;
      const bz = -0.02 - f * 0.08;
      const len = 0.52 + (1 - f) * 0.22;
      const width = 0.135;
      const sweep = 0.30 - f * 0.74;
      const lift = -0.18 - f * 0.10;
      const zCurve = -0.10 - f * 0.06;
      addFeather(side, bx, by, bz, len, width, sweep, lift, zCurve, 0.55);
    }
    // Inner luminous shoulder arch plumes
    for (let i = 0; i < 3; i++) {
      const f = i / 2;
      addFeather(side, side * (0.06 + f * 0.16), 0.06 + f * 0.10, 0.01, 0.34 + f * 0.10, 0.115, 0.72 - f * 0.38, -0.10, -0.06, 0.20);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  g.setAttribute('aTier', new THREE.Float32BufferAttribute(tiers, 1));
  g.computeVertexNormals();
  return g;
}

// 5x Ace Grand Vertical Crown geometry (segmented dual-ring + 6 spire chevrons, strictly above eye-level).
function createStreakCrownGeometry() {
  const verts = [];
  const uvs = [];
  const addBand = (radius, yOff, halfH, segs) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 0.78) / segs) * TAU; // segmented tactical gaps
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      verts.push(
        c0 * radius, yOff - halfH, s0 * radius,
        c1 * radius, yOff - halfH, s1 * radius,
        c1 * radius, yOff + halfH, s1 * radius,
        c0 * radius, yOff - halfH, s0 * radius,
        c1 * radius, yOff + halfH, s1 * radius,
        c0 * radius, yOff + halfH, s0 * radius,
      );
      uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
  };
  addBand(0.56, 0.0, 0.032, 12);
  addBand(0.36, 0.24, 0.024, 8);
  // 6 ascending diamond crown spires around perimeter
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const c = Math.cos(a), s = Math.sin(a);
    const tx = -s * 0.065, tz = c * 0.065;
    const r = 0.56;
    const bx = c * r, bz = s * r;
    verts.push(
      bx - tx, 0.04, bz - tz,
      bx + tx, 0.04, bz + tz,
      bx * 1.10, 0.42, bz * 1.10,
      bx - tx, 0.04, bz - tz,
      bx * 1.10, 0.42, bz * 1.10,
      bx, -0.08, bz,
    );
    uvs.push(0, 0, 1, 0, 0.5, 1, 0, 0, 0.5, 1, 0.5, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Cryo Lock-in faceted monolith cage around silhouette (only active 0-55ms).
function createCryoCageGeometry() {
  const base = new THREE.OctahedronGeometry(0.46, 1);
  const g = base.index ? base.toNonIndexed() : base;
  if (base.index) base.dispose();
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const pinch = 1.0 - Math.abs(y) * 0.35;
    pos.setXYZ(i, x * 0.85 * pinch, y * 1.95 + 0.92, z * 0.72 * pinch);
  }
  g.computeVertexNormals();
  return g;
}

// Dynamic 5-bolt vertical jagged lightning ribbon BufferGeometry (mutated in-place, zero GC).
const BOLT_COUNT = 5;
const BOLT_SEGS = 8;
const BOLT_VERTS = BOLT_COUNT * BOLT_SEGS * 6;

function createLightningBoltsGeometry() {
  const g = new THREE.BufferGeometry();
  const positions = new Float32Array(BOLT_VERTS * 3);
  const uvs = new Float32Array(BOLT_VERTS * 2);
  let vi = 0;
  for (let b = 0; b < BOLT_COUNT; b++) {
    for (let s = 0; s < BOLT_SEGS; s++) {
      const v0 = s / BOLT_SEGS;
      const v1 = (s + 1) / BOLT_SEGS;
      uvs[vi * 2 + 0] = 0; uvs[vi * 2 + 1] = v0; vi++;
      uvs[vi * 2 + 0] = 1; uvs[vi * 2 + 1] = v0; vi++;
      uvs[vi * 2 + 0] = 1; uvs[vi * 2 + 1] = v1; vi++;
      uvs[vi * 2 + 0] = 0; uvs[vi * 2 + 1] = v0; vi++;
      uvs[vi * 2 + 0] = 1; uvs[vi * 2 + 1] = v1; vi++;
      uvs[vi * 2 + 0] = 0; uvs[vi * 2 + 1] = v1; vi++;
    }
  }
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', posAttr);
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

// ---------------------------------------------------------------------------
// Custom Materials (all transparent, depthWrite: false, depthTest: true)
// ---------------------------------------------------------------------------

function createInstancedSparkMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      attribute vec4 aTint;
      varying vec4 vTint;
      varying vec2 vUv;
      void main() {
        vTint = aTint;
        vUv = uv;
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instMat * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec4 vTint;
      varying vec2 vUv;
      void main() {
        if (vTint.a < 0.004) discard;
        float core = smoothstep(0.15, 0.85, vUv.y);
        vec3 col = mix(vTint.rgb, vec3(1.0, 0.98, 0.94), core * 0.42) * (1.25 * vTint.a);
        gl_FragColor = vec4(col, vTint.a);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createInstancedFlakeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 aTint;
      varying vec4 vTint;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        vTint = aTint;
        vUv = uv;
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        vNormalW = normalize(mat3(modelMatrix) * mat3(instMat) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instMat * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec4 vTint;
      varying vec2 vUv;
      varying vec3 vNormalW;
      void main() {
        if (vTint.a < 0.004) discard;
        float lit = 0.62 + 0.38 * abs(dot(normalize(vNormalW), normalize(vec3(0.45, 0.82, 0.35))));
        // Dark underside contrast (reads crisply against both sunlit stone & dark night).
        float underside = gl_FrontFacing ? 1.0 : 0.44;
        float edge = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y) * 0.25);
        vec3 col = vTint.rgb * lit * underside;
        gl_FragColor = vec4(col, vTint.a * (0.78 + 0.22 * edge));
        #include <colorspace_fragment>
      }
    `,
  });
}

function createInstancedCrystalMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    vertexShader: `
      attribute vec4 aTint;
      varying vec4 vTint;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vTint = aTint;
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        vec4 mvPos = modelViewMatrix * instMat * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * mat3(instMat) * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec4 vTint;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        if (vTint.a < 0.004) discard;
        vec3 n = normalize(vNormalV);
        vec3 v = normalize(vViewDir);
        vec3 l = normalize(vec3(0.45, 0.82, 0.36));
        float ndl = max(0.0, dot(n, l));
        float spec = pow(max(0.0, dot(reflect(-l, n), v)), 18.0);
        float rim = pow(1.0 - abs(dot(n, v)), 2.2);
        vec3 deepAnchor = vTint.rgb * 0.24;
        vec3 col = mix(deepAnchor, vTint.rgb * 1.18, 0.35 + 0.65 * ndl) + vec3(0.95, 0.99, 1.0) * (spec * 0.85 + rim * 0.45);
        gl_FragColor = vec4(col, vTint.a);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createInstancedVoxelMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    vertexShader: `
      attribute vec4 aTint;
      varying vec4 vTint;
      varying vec2 vUv;
      varying vec3 vNormalV;
      void main() {
        vTint = aTint;
        vUv = uv;
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        vNormalV = normalize(normalMatrix * mat3(instMat) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instMat * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec4 vTint;
      varying vec2 vUv;
      varying vec3 vNormalV;
      void main() {
        if (vTint.a < 0.004) discard;
        float e = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5));
        float border = smoothstep(0.35, 0.46, e);
        float shade = 0.62 + 0.38 * max(0.0, dot(normalize(vNormalV), normalize(vec3(0.3, 0.85, 0.45))));
        vec3 inner = mix(vec3(0.09, 0.11, 0.15), vTint.rgb * 0.82, 0.48) * shade;
        vec3 col = mix(inner, vTint.rgb * 1.45, border);
        gl_FragColor = vec4(col, vTint.a);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createFlashMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color('#fff6d6') },
      uPrimary: { value: new THREE.Color('#ff6e14') },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCore, uPrimary;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity < 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float radial = exp(-r * r * 5.2);
        float crossRays = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.2) + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.2);
        float mask = clamp(radial + crossRays * 0.55, 0.0, 1.0) * (1.0 - smoothstep(0.72, 1.0, r));
        if (mask < 0.005) discard;
        vec3 col = mix(uPrimary, uCore, clamp(radial * 1.25, 0.0, 1.0)) * (1.5 * uOpacity);
        gl_FragColor = vec4(col, mask * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createRingMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color('#ffffff') },
      uPrimary: { value: new THREE.Color('#ff6e14') },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCore, uPrimary;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity < 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float band = smoothstep(0.64, 0.86, r) * (1.0 - smoothstep(0.88, 1.0, r));
        float hotEdge = smoothstep(0.80, 0.90, r) * (1.0 - smoothstep(0.90, 0.98, r));
        vec3 col = mix(uPrimary, uCore, hotEdge) * (1.35 * uOpacity);
        gl_FragColor = vec4(col, clamp(band * 1.15, 0.0, 1.0) * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createHollowColumnMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color('#ffffff') },
      uPrimary: { value: new THREE.Color('#ffe27a') },
      uSecondary: { value: new THREE.Color('#4ae8ff') },
      uOpacity: { value: 0 },
      uSightline: { value: 1 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uCore, uPrimary, uSecondary;
      uniform float uOpacity, uSightline, uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity < 0.004) discard;
        // Hollow Fresnel rim: center stays transparent so targets behind remain crisp.
        float rim = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewDir))), 2.15);
        float vFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
        // vUv.y spans y = 0.05..3.85m; mask eye-level corridor (0.20..0.48) via uSightline.
        float eyeBand = smoothstep(0.16, 0.22, vUv.y) * (1.0 - smoothstep(0.46, 0.56, vUv.y));
        float corridorMul = mix(1.0, uSightline, eyeBand);
        float shimmer = 0.85 + 0.15 * sin(vUv.x * 37.699 + uTime * 9.0);
        vec3 tint = mix(uPrimary, uSecondary, clamp(vUv.y * 1.15, 0.0, 1.0));
        vec3 col = mix(tint, uCore, rim * 0.65) * (1.35 * uOpacity * corridorMul);
        float alpha = rim * vFade * shimmer * uOpacity * corridorMul;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createWingsMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color('#ffffff') },
      uPrimary: { value: new THREE.Color('#ffe27a') },
      uSecondary: { value: new THREE.Color('#4ae8ff') },
      uDark: { value: new THREE.Color('#433863') },
      uOpacity: { value: 0 },
      uUnfurl: { value: 0 },
      uFlap: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      attribute float aSide;
      attribute float aTier;
      uniform float uUnfurl;
      uniform float uFlap;
      varying vec2 vUv;
      varying float vTier;
      void main() {
        vUv = uv;
        vTier = aTier;
        vec3 p = position;
        // Symmetrical shoulder hinge sweep + gentle organic wing beat.
        float sweep = (1.0 - uUnfurl) * 1.18 + uFlap * (0.14 + 0.10 * aTier);
        float c = cos(sweep * aSide);
        float s = sin(sweep * aSide);
        vec3 folded = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
        float scale = 0.25 + 0.75 * uUnfurl;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(folded * scale, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCore, uPrimary, uSecondary, uDark;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vTier;
      void main() {
        if (uOpacity < 0.004) discard;
        float tip = smoothstep(0.45, 1.0, vUv.x);
        float spine = 1.0 - abs(vUv.y - 0.5) * 2.0;
        vec3 featherCol = mix(uCore, uPrimary, clamp(vUv.x * 0.72 + vTier * 0.28, 0.0, 1.0));
        featherCol = mix(featherCol, uSecondary, tip * 0.58);
        featherCol = mix(featherCol, uCore, pow(max(0.0, spine), 3.0) * 0.55);
        // Subtle twilight indigo rim/underside anchor so golden-white wings stay crisp in daylight.
        vec3 col = gl_FrontFacing ? mix(uDark * 0.9, featherCol, 0.22 + 0.78 * spine) : mix(uDark, featherCol, 0.45);
        gl_FragColor = vec4(col, uOpacity * (0.72 + 0.28 * spine));
        #include <colorspace_fragment>
      }
    `,
  });
}

function createVoidCoreMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDark: { value: new THREE.Color('#07040f') },
      uPrimary: { value: new THREE.Color('#ff2866') },
      uSecondary: { value: new THREE.Color('#c238ff') },
      uCore: { value: new THREE.Color('#ffdfb8') },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    toneMapped: false,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uDark, uPrimary, uSecondary, uCore;
      uniform float uOpacity;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity < 0.004) discard;
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float rim = pow(1.0 - ndv, 2.8);
        float hot = pow(1.0 - ndv, 6.0);
        vec3 rimCol = mix(uSecondary, uPrimary, 0.55);
        vec3 col = mix(uDark, rimCol * 1.45, smoothstep(0.18, 0.82, rim));
        col += uCore * hot * 1.2;
        gl_FragColor = vec4(col, uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createAccretionMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPrimary: { value: new THREE.Color('#ff2866') },
      uSecondary: { value: new THREE.Color('#c238ff') },
      uCore: { value: new THREE.Color('#ffdfb8') },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uPrimary, uSecondary, uCore;
      uniform float uOpacity, uTime;
      varying vec2 vUv;
      void main() {
        if (uOpacity < 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float swirl = 0.55 + 0.45 * sin(ang * 4.0 - r * 14.0 + uTime * 28.0);
        float ring = smoothstep(0.36, 0.56, r) * (1.0 - smoothstep(0.76, 1.0, r));
        float innerHot = smoothstep(0.40, 0.54, r) * (1.0 - smoothstep(0.56, 0.72, r));
        vec3 col = mix(uSecondary, uPrimary, swirl) * 1.25 + uCore * innerHot * 0.9;
        float alpha = ring * (0.55 + 0.45 * swirl) * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createCryoCageMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color('#f2feff') },
      uPrimary: { value: new THREE.Color('#10c8ff') },
      uSecondary: { value: new THREE.Color('#9970ff') },
      uDark: { value: new THREE.Color('#0e3a5d') },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uCore, uPrimary, uSecondary, uDark;
      uniform float uOpacity;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity < 0.004) discard;
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float rim = pow(1.0 - ndv, 1.8);
        vec3 col = mix(uDark, mix(uPrimary, uSecondary, 0.35), 0.45 + 0.55 * rim) + uCore * pow(rim, 2.2) * 0.9;
        gl_FragColor = vec4(col, uOpacity * (0.45 + 0.55 * rim));
        #include <colorspace_fragment>
      }
    `,
  });
}

function createBoltMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color('#f2feff') },
      uPrimary: { value: new THREE.Color('#10ceff') },
      uSecondary: { value: new THREE.Color('#d88440') },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCore, uPrimary, uSecondary;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity < 0.004) discard;
        float center = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float core = pow(max(0.0, center), 2.4);
        vec3 col = mix(uPrimary, uSecondary, smoothstep(0.7, 1.0, vUv.y) * 0.32);
        col = mix(col, uCore, core * 0.85) * (1.55 * uOpacity);
        gl_FragColor = vec4(col, clamp(center * 1.15, 0.0, 1.0) * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Main System Factory (Zero Dynamic World Lights, Zero Runtime Allocations)
// ---------------------------------------------------------------------------

const SPARKS_PER_SLOT = 72;
const FLAKES_PER_SLOT = 48;
const CRYSTALS_PER_SLOT = 56;
const VOXELS_PER_SLOT = 72;

function prepMesh(mesh) {
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

function readVec3(src, out, fx, fy, fz) {
  if (!src) {
    out.set(fx, fy, fz);
  } else if (Array.isArray(src)) {
    out.set(src[0] ?? fx, src[1] ?? fy, src[2] ?? fz);
  } else {
    out.set(src.x ?? fx, src.y ?? fy, src.z ?? fz);
  }
  return out;
}

export function createKillFinisherSystem(root, { maxConcurrent = 6, quality = 'full' } = {}) {
  const poolSize = Math.max(1, Math.floor(maxConcurrent || 6));
  let qualityMode = quality === 'clean' || quality === 'off' ? quality : 'full';
  let disposed = false;
  let triggerCounter = 0;

  const systemGroup = new THREE.Group();
  systemGroup.name = 'KillFinisherSystem';
  if (root && typeof root.add === 'function') root.add(systemGroup);

  // Pre-allocated scratch math objects (ZERO new THREE.* inside trigger/update).
  const _pos = new THREE.Vector3();
  const _vel = new THREE.Vector3();
  const _cam = new THREE.Vector3();
  const _scale = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _mat4 = new THREE.Matrix4();
  const _zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);
  const _up = new THREE.Vector3(0, 1, 0);
  const _colA = new THREE.Color();
  const _colB = new THREE.Color();
  const _colC = new THREE.Color();
  const _colOut = new THREE.Color();
  const _evalOut = { heroDraws: 0, sightlineMax: 0, particles: 0 };

  // Pre-allocated archetype THREE.Color palette cache.
  const paletteCache = new Map();
  for (const arch of KILL_FX_ARCHETYPES) {
    paletteCache.set(arch.id, {
      core: new THREE.Color(arch.core),
      primary: new THREE.Color(arch.primary),
      secondary: new THREE.Color(arch.secondary),
      dark: new THREE.Color(arch.dark),
    });
  }

  // Shared pre-built geometries (disposed cleanly in dispose()).
  const sharedGeos = {
    spark: createDiamondNeedleGeometry(),
    flake: createFeatherFlakeGeometry(),
    crystal: createCrystalShardGeometry(),
    voxel: new THREE.BoxGeometry(1, 1, 1),
    starFlare: createStarFlareGeometry(),
    headCross: createHeadCrossGeometry(),
    shockRing: new THREE.RingGeometry(0.66, 1.0, 32),
    hexRing: createHexRingGeometry(0.78, 0.94, true),
    scanRing: new THREE.TorusGeometry(0.54, 0.024, 6, 28),
    lightColumn: new THREE.CylinderGeometry(0.32, 0.24, 3.8, 24, 1, true),
    twinWings: createTwinAngelWingsGeometry(),
    halo: new THREE.TorusGeometry(0.42, 0.022, 8, 32),
    cryoCage: createCryoCageGeometry(),
    voidCore: new THREE.IcosahedronGeometry(0.24, 2),
    voidHalo: new THREE.RingGeometry(0.24, 0.62, 32),
    streakCrown: createStreakCrownGeometry(),
  };
  sharedGeos.shockRing.rotateX(-Math.PI * 0.5);
  sharedGeos.scanRing.rotateX(Math.PI * 0.5);
  sharedGeos.halo.rotateX(Math.PI * 0.5);
  sharedGeos.voidHalo.rotateX(-Math.PI * 0.5);

  // Build 4 global partitioned InstancedMesh pools.
  function createInstancedPool(geometry, material, perSlot, name) {
    const cap = perSlot * poolSize;
    const mesh = new THREE.InstancedMesh(geometry, material, cap);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const tintArray = new Float32Array(cap * 4);
    const tintAttr = new THREE.InstancedBufferAttribute(tintArray, 4);
    tintAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aTint', tintAttr);
    for (let i = 0; i < cap; i++) {
      mesh.setMatrixAt(i, _zeroMat4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    tintAttr.needsUpdate = true;
    prepMesh(mesh);
    systemGroup.add(mesh);
    return { mesh, material, tintArray, tintAttr, perSlot, cap, visibleCount: 0, dirty: false };
  }

  const sparkPool = createInstancedPool(sharedGeos.spark, createInstancedSparkMaterial(), SPARKS_PER_SLOT, 'KillFxSparkPool');
  const flakePool = createInstancedPool(sharedGeos.flake, createInstancedFlakeMaterial(), FLAKES_PER_SLOT, 'KillFxFlakePool');
  const crystalPool = createInstancedPool(sharedGeos.crystal, createInstancedCrystalMaterial(), CRYSTALS_PER_SLOT, 'KillFxCrystalPool');
  const voxelPool = createInstancedPool(sharedGeos.voxel, createInstancedVoxelMaterial(), VOXELS_PER_SLOT, 'KillFxVoxelPool');
  const allPools = [sparkPool, flakePool, crystalPool, voxelPool];

  const warmupMeshes = [sparkPool.mesh, flakePool.mesh, crystalPool.mesh, voxelPool.mesh];
  const disposableMaterials = [sparkPool.material, flakePool.material, crystalPool.material, voxelPool.material];
  const disposableSlotGeos = [];

  function setPoolInstance(pool, idx, px, py, pz, quat, sx, sy, sz, color, alpha) {
    _pos.set(px, py, pz);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, quat, _scale);
    pool.mesh.setMatrixAt(idx, _mat4);
    const o = idx * 4;
    pool.tintArray[o] = color.r;
    pool.tintArray[o + 1] = color.g;
    pool.tintArray[o + 2] = color.b;
    pool.tintArray[o + 3] = alpha;
    pool.dirty = true;
  }

  function clearPoolInstance(pool, idx) {
    const alpha = idx * 4 + 3;
    if (!pool.tintArray[alpha]) return;
    pool.mesh.setMatrixAt(idx, _zeroMat4);
    pool.tintArray[alpha] = 0;
    pool.dirty = true;
  }

  function clearSlotParticles(slotIndex) {
    for (const pool of allPools) {
      const base = slotIndex * pool.perSlot;
      for (let i = 0; i < pool.perSlot; i++) clearPoolInstance(pool, base + i);
    }
  }

  // Pre-allocate per-slot hero meshes and flat typed particle descriptors (ZERO GC).
  const slots = [];
  for (let s = 0; s < poolSize; s++) {
    const group = new THREE.Group();
    group.name = `KillFxSlot_${s}`;
    group.visible = false;
    systemGroup.add(group);

    const flashMat = createFlashMaterial();
    const headCrossMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const shockMat = createRingMaterial();
    const auxRingMat = createRingMaterial();
    const hexMat = new THREE.MeshBasicMaterial({
      color: 0x10c8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const scanMat = new THREE.MeshBasicMaterial({
      color: 0xff1a34,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const columnMat = createHollowColumnMaterial();
    const wingsMat = createWingsMaterial();
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffe27a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const cryoMat = createCryoCageMaterial();
    const voidCoreMat = createVoidCoreMaterial();
    const voidHaloMat = createAccretionMaterial();
    const boltGeo = createLightningBoltsGeometry();
    const boltMat = createBoltMaterial();
    const crownMat = new THREE.MeshBasicMaterial({
      color: 0xffc642,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    disposableSlotGeos.push(boltGeo);
    disposableMaterials.push(
      flashMat, headCrossMat, shockMat, auxRingMat, hexMat, scanMat,
      columnMat, wingsMat, haloMat, cryoMat, voidCoreMat, voidHaloMat, boltMat, crownMat,
    );

    const coreFlash = prepMesh(new THREE.Mesh(sharedGeos.starFlare, flashMat));
    const headCross = prepMesh(new THREE.Mesh(sharedGeos.headCross, headCrossMat));
    const shockRing = prepMesh(new THREE.Mesh(sharedGeos.shockRing, shockMat));
    const auxRing = prepMesh(new THREE.Mesh(sharedGeos.shockRing, auxRingMat));
    const hexGround = prepMesh(new THREE.Mesh(sharedGeos.hexRing, hexMat));
    const scanRing = prepMesh(new THREE.Mesh(sharedGeos.scanRing, scanMat));
    const lightColumn = prepMesh(new THREE.Mesh(sharedGeos.lightColumn, columnMat));
    const twinWings = prepMesh(new THREE.Mesh(sharedGeos.twinWings, wingsMat));
    const halo = prepMesh(new THREE.Mesh(sharedGeos.halo, haloMat));
    const cryoCage = prepMesh(new THREE.Mesh(sharedGeos.cryoCage, cryoMat));
    const voidCore = prepMesh(new THREE.Mesh(sharedGeos.voidCore, voidCoreMat));
    const voidHalo = prepMesh(new THREE.Mesh(sharedGeos.voidHalo, voidHaloMat));
    const bolts = prepMesh(new THREE.Mesh(boltGeo, boltMat));
    const streakCrown = prepMesh(new THREE.Mesh(sharedGeos.streakCrown, crownMat));

    const heroMeshes = [
      coreFlash, headCross, shockRing, auxRing, hexGround, scanRing,
      lightColumn, twinWings, halo, cryoCage, voidCore, voidHalo, bolts, streakCrown,
    ];
    for (const m of heroMeshes) {
      group.add(m);
      warmupMeshes.push(m);
    }

    // Pre-allocated flat particle seeds per slot (fixed length, zero allocations at runtime).
    // Layout per particle (12 floats): x0, y0, z0, vx, vy, vz, life, delay, size, spin, colorMix, extra
    const STRIDE = 12;
    slots.push({
      index: s,
      id: 0,
      active: false,
      archetypeId: 'ash_burst',
      elapsed: 0,
      duration: 0.85,
      corpseHideDelay: 0.14,
      corpseHidden: false,
      onCorpseHide: null,
      head: false,
      streak: 1,
      clean: false,
      seed: 1,
      lastBoltStep: -1,
      origin: new THREE.Vector3(),
      hitOffset: new THREE.Vector3(0, 1.15, 0),
      hitWorld: new THREE.Vector3(0, 1.15, 0),
      group,
      heroMeshes,
      coreFlash, flashMat,
      headCross, headCrossMat,
      shockRing, shockMat,
      auxRing, auxRingMat,
      hexGround, hexMat,
      scanRing, scanMat,
      lightColumn, columnMat,
      twinWings, wingsMat,
      halo, haloMat,
      cryoCage, cryoMat,
      voidCore, voidCoreMat,
      voidHalo, voidHaloMat,
      bolts, boltGeo, boltMat,
      streakCrown, crownMat,
      sparkCount: 0,
      flakeCount: 0,
      crystalCount: 0,
      voxelCount: 0,
      sparkData: new Float32Array(SPARKS_PER_SLOT * STRIDE),
      flakeData: new Float32Array(FLAKES_PER_SLOT * STRIDE),
      crystalData: new Float32Array(CRYSTALS_PER_SLOT * STRIDE),
      voxelData: new Float32Array(VOXELS_PER_SLOT * STRIDE),
    });
  }

  const P_STRIDE = 12;

  // Populate deterministic particle initial parameters for a newly triggered slot.
  function populateParticles(slot) {
    const { archetypeId, head, streak, clean, seed } = slot;
    const velMul = head ? 1.3 : 1.0;
    const scaleMul = head ? 1.3 : 1.0;
    const countMul = clean ? 0.42 : (head ? 1.15 : 1.0);
    const hx = slot.hitOffset.x;
    const hy = slot.hitOffset.y;
    const hz = slot.hitOffset.z;

    slot.sparkCount = 0;
    slot.flakeCount = 0;
    slot.crystalCount = 0;
    slot.voxelCount = 0;

    if (archetypeId === 'ash_burst') {
      // 1. Velocity-stretched fiery embers bursting outward & rising buoyantly
      const nSparks = Math.min(SPARKS_PER_SLOT, Math.round(48 * countMul));
      slot.sparkCount = nSparks;
      for (let i = 0; i < nSparks; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed, i * 11 + 1);
        const r2 = hash01(seed, i * 11 + 2);
        const r3 = hash01(seed, i * 11 + 3);
        const r4 = hash01(seed, i * 11 + 4);
        const r5 = hash01(seed, i * 11 + 5);
        const ang = r1 * TAU;
        const rad = 0.08 + r2 * 0.28;
        const speed = (2.1 + r3 * 3.4) * velMul;
        slot.sparkData[o + 0] = hx * 0.3 + Math.cos(ang) * rad;
        slot.sparkData[o + 1] = 0.55 + r4 * 1.15;
        slot.sparkData[o + 2] = hz * 0.3 + Math.sin(ang) * rad;
        slot.sparkData[o + 3] = Math.cos(ang) * speed;
        slot.sparkData[o + 4] = (2.1 + r5 * 2.5) * velMul;
        slot.sparkData[o + 5] = Math.sin(ang) * speed;
        slot.sparkData[o + 6] = 0.42 + r3 * 0.38; // life
        slot.sparkData[o + 7] = r5 * 0.05; // delay
        slot.sparkData[o + 8] = (0.09 + r2 * 0.11) * scaleMul; // size
        slot.sparkData[o + 9] = (r4 - 0.5) * 6.0; // curl phase
        slot.sparkData[o + 10] = r1; // colorMix (core -> primary -> secondary)
        slot.sparkData[o + 11] = 2.2 + r2 * 1.8; // upward buoyancy
      }
      // 2. Dark charcoal ash flakes (60-30-10 daylight contrast anchor)
      const nFlakes = Math.min(FLAKES_PER_SLOT, Math.round(34 * countMul));
      slot.flakeCount = nFlakes;
      for (let i = 0; i < nFlakes; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 17, i * 13 + 1);
        const r2 = hash01(seed + 17, i * 13 + 2);
        const r3 = hash01(seed + 17, i * 13 + 3);
        const r4 = hash01(seed + 17, i * 13 + 4);
        const ang = r1 * TAU;
        const speed = (1.5 + r2 * 2.3) * velMul;
        slot.flakeData[o + 0] = Math.cos(ang) * (0.1 + r3 * 0.24);
        slot.flakeData[o + 1] = 0.35 + r4 * 1.30;
        slot.flakeData[o + 2] = Math.sin(ang) * (0.1 + r3 * 0.24);
        slot.flakeData[o + 3] = Math.cos(ang) * speed;
        slot.flakeData[o + 4] = (r3 > 0.45 ? (1.4 + r2 * 1.7) : (-1.4 - r2 * 1.3)) * velMul;
        slot.flakeData[o + 5] = Math.sin(ang) * speed;
        slot.flakeData[o + 6] = 0.46 + r3 * 0.34;
        slot.flakeData[o + 7] = 0.02 + r4 * 0.06;
        slot.flakeData[o + 8] = (0.075 + r2 * 0.075) * scaleMul;
        slot.flakeData[o + 9] = (r1 - 0.5) * 14.0;
        slot.flakeData[o + 10] = r4;
        slot.flakeData[o + 11] = r2 * TAU;
      }
      // 3. Brief glowing silhouette-shatter shards (0-240ms)
      if (!clean) {
        const nShards = Math.min(CRYSTALS_PER_SLOT, Math.round(18 * (head ? 1.2 : 1.0)));
        slot.crystalCount = nShards;
        for (let i = 0; i < nShards; i++) {
          const o = i * P_STRIDE;
          const r1 = hash01(seed + 41, i * 7 + 1);
          const r2 = hash01(seed + 41, i * 7 + 2);
          const r3 = hash01(seed + 41, i * 7 + 3);
          const ang = r1 * TAU;
          const speed = (1.9 + r2 * 2.1) * velMul;
          slot.crystalData[o + 0] = Math.cos(ang) * 0.18;
          slot.crystalData[o + 1] = 0.45 + r3 * 1.15;
          slot.crystalData[o + 2] = Math.sin(ang) * 0.18;
          slot.crystalData[o + 3] = Math.cos(ang) * speed;
          slot.crystalData[o + 4] = (0.6 + r2 * 1.2) * velMul;
          slot.crystalData[o + 5] = Math.sin(ang) * speed;
          slot.crystalData[o + 6] = 0.22 + r3 * 0.08; // brief silhouette shatter
          slot.crystalData[o + 7] = 0.03 + r1 * 0.04;
          slot.crystalData[o + 8] = (0.08 + r2 * 0.06) * scaleMul;
          slot.crystalData[o + 9] = (r3 - 0.5) * 16.0;
          slot.crystalData[o + 10] = r2;
          slot.crystalData[o + 11] = 0; // flag: ash shatter mode
        }
      }
    } else if (archetypeId === 'seraph_ascension') {
      // 1. Spiraling illuminated feathers rising smoothly above eye-level
      const nFeathers = Math.min(FLAKES_PER_SLOT, Math.round(36 * countMul));
      slot.flakeCount = nFeathers;
      for (let i = 0; i < nFeathers; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 23, i * 9 + 1);
        const r2 = hash01(seed + 23, i * 9 + 2);
        const r3 = hash01(seed + 23, i * 9 + 3);
        const r4 = hash01(seed + 23, i * 9 + 4);
        slot.flakeData[o + 0] = r1 * TAU; // initial azimuth
        slot.flakeData[o + 1] = 1.58 + r2 * 0.58; // upper shoulders / wingspan origin
        slot.flakeData[o + 2] = 0.28 + r3 * 0.55; // base spiral radius
        slot.flakeData[o + 3] = (2.4 + r4 * 2.2) * (r1 > 0.5 ? 1 : -1); // angular velocity
        slot.flakeData[o + 4] = (2.05 + r2 * 1.55) * velMul; // brisk upward climb above sightline
        slot.flakeData[o + 5] = 0.45 + r3 * 0.85; // radial expansion rate
        slot.flakeData[o + 6] = 0.58 + r4 * 0.26;
        slot.flakeData[o + 7] = 0.04 + r2 * 0.09;
        slot.flakeData[o + 8] = (0.11 + r3 * 0.08) * scaleMul;
        slot.flakeData[o + 9] = (r4 - 0.5) * 9.0;
        slot.flakeData[o + 10] = r1;
        slot.flakeData[o + 11] = r3 * TAU;
      }
      // 2. Radiant ascending star motes
      const nSparks = Math.min(SPARKS_PER_SLOT, Math.round(28 * countMul));
      slot.sparkCount = nSparks;
      for (let i = 0; i < nSparks; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 53, i * 7 + 1);
        const r2 = hash01(seed + 53, i * 7 + 2);
        const r3 = hash01(seed + 53, i * 7 + 3);
        const ang = r1 * TAU;
        slot.sparkData[o + 0] = Math.cos(ang) * (0.15 + r2 * 0.40);
        slot.sparkData[o + 1] = 1.45 + r3 * 0.65;
        slot.sparkData[o + 2] = Math.sin(ang) * (0.15 + r2 * 0.40);
        slot.sparkData[o + 3] = Math.cos(ang) * (0.7 + r2 * 1.1) * velMul;
        slot.sparkData[o + 4] = (2.4 + r3 * 2.2) * velMul;
        slot.sparkData[o + 5] = Math.sin(ang) * (0.7 + r2 * 1.1) * velMul;
        slot.sparkData[o + 6] = 0.45 + r2 * 0.35;
        slot.sparkData[o + 7] = r1 * 0.08;
        slot.sparkData[o + 8] = (0.075 + r3 * 0.07) * scaleMul;
        slot.sparkData[o + 9] = r1 * TAU;
        slot.sparkData[o + 10] = r2;
        slot.sparkData[o + 11] = 0.9;
      }
    } else if (archetypeId === 'voltaic_arc') {
      // Ultra-fast needle plasma sparks jetting radially & snapping out cleanly
      const nSparks = Math.min(SPARKS_PER_SLOT, Math.round(64 * countMul));
      slot.sparkCount = nSparks;
      for (let i = 0; i < nSparks; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 31, i * 9 + 1);
        const r2 = hash01(seed + 31, i * 9 + 2);
        const r3 = hash01(seed + 31, i * 9 + 3);
        const r4 = hash01(seed + 31, i * 9 + 4);
        const ang = r1 * TAU;
        const elev = (r2 - 0.42) * 1.3;
        const speed = (5.4 + r3 * 6.2) * velMul;
        slot.sparkData[o + 0] = Math.cos(ang) * 0.14;
        slot.sparkData[o + 1] = 0.35 + r4 * 1.35;
        slot.sparkData[o + 2] = Math.sin(ang) * 0.14;
        slot.sparkData[o + 3] = Math.cos(ang) * Math.cos(elev) * speed;
        slot.sparkData[o + 4] = Math.sin(elev) * speed * 0.85 + 0.5;
        slot.sparkData[o + 5] = Math.sin(ang) * Math.cos(elev) * speed;
        slot.sparkData[o + 6] = 0.24 + r3 * 0.32;
        slot.sparkData[o + 7] = r4 * 0.04;
        slot.sparkData[o + 8] = (0.09 + r2 * 0.10) * scaleMul;
        slot.sparkData[o + 9] = r1 * 12.0;
        slot.sparkData[o + 10] = r4; // cyan core vs copper coil spark accent
        slot.sparkData[o + 11] = 0;
      }
      // Subtle dark-indigo electric slag flecks for daylight readability
      if (!clean) {
        const nFlakes = Math.min(FLAKES_PER_SLOT, 14);
        slot.flakeCount = nFlakes;
        for (let i = 0; i < nFlakes; i++) {
          const o = i * P_STRIDE;
          const r1 = hash01(seed + 71, i * 7 + 1);
          const r2 = hash01(seed + 71, i * 7 + 2);
          const ang = r1 * TAU;
          const speed = (3.0 + r2 * 3.0) * velMul;
          slot.flakeData[o + 0] = Math.cos(ang) * 0.15;
          slot.flakeData[o + 1] = 0.4 + r2 * 1.2;
          slot.flakeData[o + 2] = Math.sin(ang) * 0.15;
          slot.flakeData[o + 3] = Math.cos(ang) * speed;
          slot.flakeData[o + 4] = -1.6 - r1 * 1.8;
          slot.flakeData[o + 5] = Math.sin(ang) * speed;
          slot.flakeData[o + 6] = 0.30 + r2 * 0.16;
          slot.flakeData[o + 7] = 0.02;
          slot.flakeData[o + 8] = 0.055 * scaleMul;
          slot.flakeData[o + 9] = (r1 - 0.5) * 18.0;
          slot.flakeData[o + 10] = 0.9;
          slot.flakeData[o + 11] = r2 * TAU;
        }
      }
    } else if (archetypeId === 'cryo_shatter') {
      // 1. Tumbling faceted octahedron crystal shards bursting at t=55ms and dropping sharply below sightline
      const nShards = Math.min(CRYSTALS_PER_SLOT, Math.round(48 * countMul));
      slot.crystalCount = nShards;
      for (let i = 0; i < nShards; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 61, i * 11 + 1);
        const r2 = hash01(seed + 61, i * 11 + 2);
        const r3 = hash01(seed + 61, i * 11 + 3);
        const r4 = hash01(seed + 61, i * 11 + 4);
        const ang = r1 * TAU;
        const rad = 0.06 + r2 * 0.28;
        const speed = (1.6 + r3 * 2.8) * velMul;
        slot.crystalData[o + 0] = Math.cos(ang) * rad;
        slot.crystalData[o + 1] = 0.32 + r4 * 1.25;
        slot.crystalData[o + 2] = Math.sin(ang) * rad;
        slot.crystalData[o + 3] = Math.cos(ang) * speed;
        slot.crystalData[o + 4] = (0.30 + r2 * 1.25) * velMul; // modest lift so -14.8 gravity drops sharply
        slot.crystalData[o + 5] = Math.sin(ang) * speed;
        slot.crystalData[o + 6] = 0.52 + r3 * 0.14;
        slot.crystalData[o + 7] = 0.055; // exact 55ms crystalline lock-in release!
        slot.crystalData[o + 8] = (0.095 + r2 * 0.095) * scaleMul;
        slot.crystalData[o + 9] = (r4 - 0.5) * 18.0;
        slot.crystalData[o + 10] = r1;
        slot.crystalData[o + 11] = 1; // flag: cryo heavy gravity + floor bounce
      }
      // 2. Crisp frost glint sparks on shatter
      const nSparks = Math.min(SPARKS_PER_SLOT, Math.round(24 * countMul));
      slot.sparkCount = nSparks;
      for (let i = 0; i < nSparks; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 79, i * 7 + 1);
        const r2 = hash01(seed + 79, i * 7 + 2);
        const r3 = hash01(seed + 79, i * 7 + 3);
        const ang = r1 * TAU;
        const speed = (3.2 + r2 * 3.0) * velMul;
        slot.sparkData[o + 0] = Math.cos(ang) * 0.16;
        slot.sparkData[o + 1] = 0.5 + r3 * 1.1;
        slot.sparkData[o + 2] = Math.sin(ang) * 0.16;
        slot.sparkData[o + 3] = Math.cos(ang) * speed;
        slot.sparkData[o + 4] = (r2 - 0.35) * 2.2 * velMul;
        slot.sparkData[o + 5] = Math.sin(ang) * speed;
        slot.sparkData[o + 6] = 0.24 + r2 * 0.16;
        slot.sparkData[o + 7] = 0.055;
        slot.sparkData[o + 8] = (0.065 + r3 * 0.055) * scaleMul;
        slot.sparkData[o + 9] = 0;
        slot.sparkData[o + 10] = r1;
        slot.sparkData[o + 11] = 0;
      }
    } else if (archetypeId === 'cyber_derez') {
      // Quantized rising 3D digital voxels shrinking cleanly to zero
      const nVoxels = Math.min(VOXELS_PER_SLOT, Math.round(68 * countMul));
      slot.voxelCount = nVoxels;
      for (let i = 0; i < nVoxels; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 89, i * 11 + 1);
        const r2 = hash01(seed + 89, i * 11 + 2);
        const r3 = hash01(seed + 89, i * 11 + 3);
        const r4 = hash01(seed + 89, i * 11 + 4);
        const y0 = 0.14 + (i / nVoxels) * 1.56;
        // Silhouetted humanoid column width (wider at shoulders/torso, narrower at head/legs)
        const radScale = y0 > 1.48 ? 0.15 : (y0 > 0.85 ? 0.28 : 0.20);
        const ang = r1 * TAU;
        const rad = Math.sqrt(r2) * radScale;
        slot.voxelData[o + 0] = Math.cos(ang) * rad;
        slot.voxelData[o + 1] = y0;
        slot.voxelData[o + 2] = Math.sin(ang) * rad;
        slot.voxelData[o + 3] = Math.cos(ang) * (0.45 + r3 * 1.15) * velMul;
        slot.voxelData[o + 4] = (2.35 + r4 * 2.1) * velMul; // brisk quantized climb out of sightline
        slot.voxelData[o + 5] = Math.sin(ang) * (0.45 + r3 * 1.15) * velMul;
        slot.voxelData[o + 6] = 0.36 + r3 * 0.24;
        slot.voxelData[o + 7] = 0.015 + (y0 / 1.75) * 0.135; // synchronized with bottom-to-top scanline!
        slot.voxelData[o + 8] = (0.068 + r2 * 0.056) * scaleMul;
        slot.voxelData[o + 9] = (r4 - 0.5) * 8.0;
        slot.voxelData[o + 10] = r1;
        slot.voxelData[o + 11] = (r3 - 0.5) * 0.24; // lateral digital glitch jitter
      }
      // Crisp micro sparks at scanline front
      const nSparks = Math.min(SPARKS_PER_SLOT, Math.round(18 * countMul));
      slot.sparkCount = nSparks;
      for (let i = 0; i < nSparks; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 97, i * 7 + 1);
        const r2 = hash01(seed + 97, i * 7 + 2);
        const ang = r1 * TAU;
        slot.sparkData[o + 0] = Math.cos(ang) * 0.32;
        slot.sparkData[o + 1] = 0.2 + r2 * 1.4;
        slot.sparkData[o + 2] = Math.sin(ang) * 0.32;
        slot.sparkData[o + 3] = Math.cos(ang) * (2.0 + r2 * 2.0) * velMul;
        slot.sparkData[o + 4] = (1.2 + r1 * 1.5) * velMul;
        slot.sparkData[o + 5] = Math.sin(ang) * (2.0 + r2 * 2.0) * velMul;
        slot.sparkData[o + 6] = 0.22 + r1 * 0.14;
        slot.sparkData[o + 7] = 0.02 + r2 * 0.11;
        slot.sparkData[o + 8] = 0.06 * scaleMul;
        slot.sparkData[o + 9] = 0;
        slot.sparkData[o + 10] = r2;
        slot.sparkData[o + 11] = 0;
      }
    } else if (archetypeId === 'void_implosion') {
      // Phase 1 (0-145ms): 36 inverse suction streaks spiraling INWARD into singularity core
      // Phase 2 (145ms+): 34 outward violet-crimson micro-sparks bursting clear of eye-level
      const nIn = Math.min(36, Math.round(36 * countMul));
      const nOut = Math.min(SPARKS_PER_SLOT - nIn, Math.round(34 * countMul));
      slot.sparkCount = nIn + nOut;
      const coreY = clamp(hy, 0.95, 1.42);

      for (let i = 0; i < nIn; i++) {
        const o = i * P_STRIDE;
        const r1 = hash01(seed + 109, i * 9 + 1);
        const r2 = hash01(seed + 109, i * 9 + 2);
        const r3 = hash01(seed + 109, i * 9 + 3);
        slot.sparkData[o + 0] = r1 * TAU; // initial spiral angle
        slot.sparkData[o + 1] = coreY + (r2 - 0.5) * 1.25; // initial Y
        slot.sparkData[o + 2] = 0.62 + r3 * 0.85; // initial radius
        slot.sparkData[o + 3] = (5.2 + r2 * 4.5) * (r1 > 0.5 ? 1 : -1); // spiral angular speed
        slot.sparkData[o + 4] = coreY; // target Y
        slot.sparkData[o + 5] = 0;
        slot.sparkData[o + 6] = 0.145; // completes exactly at 145ms snap!
        slot.sparkData[o + 7] = 0;
        slot.sparkData[o + 8] = (0.085 + r3 * 0.065) * scaleMul;
        slot.sparkData[o + 9] = 0;
        slot.sparkData[o + 10] = r1;
        slot.sparkData[o + 11] = -1; // negative flag = inward suction streak
      }
      for (let i = 0; i < nOut; i++) {
        const o = (nIn + i) * P_STRIDE;
        const r1 = hash01(seed + 131, i * 9 + 1);
        const r2 = hash01(seed + 131, i * 9 + 2);
        const r3 = hash01(seed + 131, i * 9 + 3);
        const ang = r1 * TAU;
        // Bias vertical velocity strongly UP or DOWN so particles rapidly leave eye-level corridor
        const goUp = r2 > 0.35;
        const speed = (3.4 + r3 * 3.8) * velMul;
        slot.sparkData[o + 0] = 0;
        slot.sparkData[o + 1] = coreY;
        slot.sparkData[o + 2] = 0;
        slot.sparkData[o + 3] = Math.cos(ang) * speed;
        slot.sparkData[o + 4] = (goUp ? (2.3 + r2 * 2.6) : (-2.4 - r2 * 1.8)) * velMul;
        slot.sparkData[o + 5] = Math.sin(ang) * speed;
        slot.sparkData[o + 6] = 0.36 + r3 * 0.24;
        slot.sparkData[o + 7] = 0.145; // launches on exact 145ms snap-pop!
        slot.sparkData[o + 8] = (0.075 + r2 * 0.065) * scaleMul;
        slot.sparkData[o + 9] = r1 * TAU;
        slot.sparkData[o + 10] = r3;
        slot.sparkData[o + 11] = 1; // positive flag = outward snap spark
      }
    }

    // Streak 3x-5x bonus elevated sparks strictly above y = 2.05m
    if (streak >= 3 && !clean && slot.sparkCount < SPARKS_PER_SLOT - 8) {
      const bonus = Math.min(SPARKS_PER_SLOT - slot.sparkCount, streak >= 5 ? 12 : 6);
      const start = slot.sparkCount;
      slot.sparkCount += bonus;
      for (let i = 0; i < bonus; i++) {
        const o = (start + i) * P_STRIDE;
        const r1 = hash01(seed + 199, i * 7 + 1);
        const r2 = hash01(seed + 199, i * 7 + 2);
        const ang = (i / bonus) * TAU + r1 * 0.4;
        slot.sparkData[o + 0] = Math.cos(ang) * 0.35;
        slot.sparkData[o + 1] = 2.15 + r2 * 0.45;
        slot.sparkData[o + 2] = Math.sin(ang) * 0.35;
        slot.sparkData[o + 3] = Math.cos(ang) * (1.2 + r1 * 1.1);
        slot.sparkData[o + 4] = 1.6 + r2 * 1.6;
        slot.sparkData[o + 5] = Math.sin(ang) * (1.2 + r1 * 1.1);
        slot.sparkData[o + 6] = streak >= 5 ? 0.85 : 0.45;
        slot.sparkData[o + 7] = 0.08 + r2 * 0.10;
        slot.sparkData[o + 8] = 0.085;
        slot.sparkData[o + 9] = r1 * TAU;
        slot.sparkData[o + 10] = 0.15;
        slot.sparkData[o + 11] = 2.0; // elevated crown spark flag
      }
    }
  }

  // Update 5 jagged dynamic lightning bolts in-place (zero allocations).
  function updateLightningGeometry(slot, stepIdx, scaleMul) {
    const posAttr = slot.boltGeo.getAttribute('position');
    const arr = posAttr.array;
    let ptr = 0;
    const width = 0.042 * scaleMul;

    for (let b = 0; b < BOLT_COUNT; b++) {
      const baseAng = (b / BOLT_COUNT) * TAU + hash01(slot.seed + stepIdx * 19, b * 17 + 1) * 0.7;
      const rad = 0.14 + hash01(slot.seed + stepIdx * 19, b * 17 + 2) * 0.28;
      const perpX = -Math.sin(baseAng) * width;
      const perpZ = Math.cos(baseAng) * width;

      let prevX = Math.cos(baseAng) * rad;
      let prevY = 0.04;
      let prevZ = Math.sin(baseAng) * rad;

      for (let s = 0; s < BOLT_SEGS; s++) {
        const f = (s + 1) / BOLT_SEGS;
        const jx = (hash01(slot.seed + stepIdx * 31, b * 67 + s * 3 + 1) - 0.5) * 0.46;
        const jz = (hash01(slot.seed + stepIdx * 31, b * 67 + s * 3 + 2) - 0.5) * 0.46;
        const envelope = Math.sin(f * Math.PI);
        const nx = Math.cos(baseAng) * rad * (1 - f * 0.45) + jx * envelope;
        const ny = 0.04 + f * (2.05 + (b % 2) * 0.35);
        const nz = Math.sin(baseAng) * rad * (1 - f * 0.45) + jz * envelope;
        const taper = 1.0 - f * 0.35;
        const px = perpX * taper;
        const pz = perpZ * taper;

        // Quad = 2 tris (6 verts)
        arr[ptr++] = prevX - px; arr[ptr++] = prevY; arr[ptr++] = prevZ - pz;
        arr[ptr++] = prevX + px; arr[ptr++] = prevY; arr[ptr++] = prevZ + pz;
        arr[ptr++] = nx + px;    arr[ptr++] = ny;    arr[ptr++] = nz + pz;

        arr[ptr++] = prevX - px; arr[ptr++] = prevY; arr[ptr++] = prevZ - pz;
        arr[ptr++] = nx + px;    arr[ptr++] = ny;    arr[ptr++] = nz + pz;
        arr[ptr++] = nx - px;    arr[ptr++] = ny;    arr[ptr++] = nz - pz;

        prevX = nx; prevY = ny; prevZ = nz;
      }
    }
    posAttr.needsUpdate = true;
  }

  let lastStats = {
    activeCount: 0,
    activeParticles: 0,
    drawCallsEstimate: 0,
    maxSightlineOpacity: 0,
    quality: qualityMode,
  };

  function evaluateSlot(slot, hasCam) {
    const t = slot.elapsed;
    const arch = ARCHETYPE_MAP.get(slot.archetypeId) || KILL_FX_ARCHETYPES[0];
    const pal = paletteCache.get(arch.id);
    const ox = slot.origin.x;
    const oy = slot.origin.y;
    const oz = slot.origin.z;
    const hx = slot.hitOffset.x;
    const hy = slot.hitOffset.y;
    const hz = slot.hitOffset.z;

    // Camera distance fade: smoothstep(0.8, 2.2, dist) prevents point-blank blinding;
    // subtle long-range scale/emissive readability boost (25-45m).
    let distFade = 1.0;
    let rangeBoost = 1.0;
    if (hasCam) {
      const dist = _cam.distanceTo(slot.hitWorld);
      distFade = smoothstep(0.8, 2.2, dist);
      rangeBoost = 1.0 + 0.22 * smoothstep(22.0, 45.0, dist);
    }

    const eyeEnv = sightlineEnvelope(t, slot.clean);
    const scaleBoost = (slot.head ? 1.3 : 1.0) * rangeBoost;
    let slotSightlineMax = 0;
    let slotHeroDraws = 0;

    const overlapsEye = (localY, halfHeight) =>
      localY + halfHeight >= EYE_MIN_Y && localY - halfHeight <= EYE_MAX_Y;

    const trackSightline = (localY, halfHeight, opacity) => {
      if (opacity <= 0.002) return;
      if (overlapsEye(localY, halfHeight)) {
        if (opacity > slotSightlineMax) slotSightlineMax = opacity;
      }
    };

    // Hide all hero meshes first, then selectively reveal only active stage elements.
    for (let i = 0; i < slot.heroMeshes.length; i++) slot.heroMeshes[i].visible = false;

    slot.group.position.set(ox, oy, oz);
    slot.group.visible = distFade > 0.002;
    if (!slot.group.visible) {
      clearSlotParticles(slot.index);
      _evalOut.heroDraws = 0;
      _evalOut.sightlineMax = 0;
      _evalOut.particles = 0;
      return _evalOut;
    }

    // 1. Stage 1 Impact Core Flash (0-45ms punch, fades cleanly by 0.15s; void also pops at 145ms)
    const isVoidSnapFlash = slot.archetypeId === 'void_implosion' && t >= 0.142 && t < 0.25;
    const flashDur = slot.clean ? 0.11 : (slot.archetypeId === 'void_implosion' ? 0.08 : 0.15);
    if (t < flashDur || isVoidSnapFlash) {
      const p = isVoidSnapFlash ? (t - 0.142) / 0.108 : t / flashDur;
      const op = clamp((1 - p) * (1 - p) * (slot.head ? 1.0 : 0.92) * distFade * eyeEnv, 0, 1);
      if (op > 0.004) {
        const s = (0.35 + smoothstep(0, 0.28, p) * (isVoidSnapFlash ? 0.95 : 0.72)) * (slot.head ? 1.2 : 1.0) * rangeBoost;
        const fy = isVoidSnapFlash ? clamp(hy, 0.95, 1.42) : hy;
        slot.coreFlash.visible = true;
        slot.coreFlash.position.set(isVoidSnapFlash ? 0 : hx, fy, isVoidSnapFlash ? 0 : hz);
        slot.coreFlash.scale.setScalar(s);
        slot.coreFlash.rotation.y = t * 5.0;
        slot.flashMat.uniforms.uCore.value.copy(pal.core);
        slot.flashMat.uniforms.uPrimary.value.copy(pal.primary);
        slot.flashMat.uniforms.uOpacity.value = op;
        slotHeroDraws++;
        trackSightline(fy, s * 0.45, op);
      }
    }

    // 2. Headshot Precision Cross-Flare (0-55ms snap, gone by 0.17s)
    if (slot.head && t < 0.17) {
      const p = t / 0.17;
      const op = clamp(Math.pow(1 - p, 1.7) * distFade * eyeEnv, 0, 1);
      if (op > 0.004) {
        const s = (0.55 + smoothstep(0, 0.25, p) * 0.65) * rangeBoost;
        slot.headCross.visible = true;
        slot.headCross.position.set(hx, hy, hz);
        slot.headCross.scale.setScalar(s);
        slot.headCross.rotation.z = p * 0.35;
        slot.headCrossMat.color.copy(pal.core);
        slot.headCrossMat.opacity = op;
        slotHeroDraws++;
        trackSightline(hy, 0.25, op);
      }
    }

    // 3. Archetype-specific Hero Meshes
    if (slot.archetypeId === 'ash_burst') {
      // Expanding heat shockwave ring (0-280ms)
      const rDur = slot.clean ? 0.20 : 0.28;
      if (t < rDur) {
        const p = t / rDur;
        const op = clamp((1 - p) * (1 - p) * 0.85 * distFade * eyeEnv, 0, 1);
        if (op > 0.004) {
          const radius = (0.18 + Math.pow(p, 0.58) * 1.32) * scaleBoost;
          slot.shockRing.visible = true;
          slot.shockRing.position.set(hx * 0.2, hy * 0.82, hz * 0.2);
          slot.shockRing.rotation.set(0.22, t * 2.0, 0);
          slot.shockRing.scale.setScalar(radius);
          slot.shockMat.uniforms.uCore.value.copy(pal.core);
          slot.shockMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.shockMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
          trackSightline(hy * 0.82, 0.08, op);
        }
      }
    } else if (slot.archetypeId === 'seraph_ascension') {
      // Hollow Fresnel light column (center transparent, eye-level band strictly masked by eyeEnv)
      if (!slot.clean && t < 0.72) {
        const p = t / 0.72;
        const rise = smoothstep(0, 0.075, t);
        const op = clamp(rise * (1 - smoothstep(0.45, 1.0, p)) * 0.86 * distFade, 0, 1);
        if (op > 0.004) {
          slot.lightColumn.visible = true;
          slot.lightColumn.position.set(0, 1.92 * rise, 0);
          slot.lightColumn.scale.set(0.9 + p * 0.35, Math.max(0.05, rise), 0.9 + p * 0.35);
          slot.columnMat.uniforms.uCore.value.copy(pal.core);
          slot.columnMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.columnMat.uniforms.uSecondary.value.copy(pal.secondary);
          slot.columnMat.uniforms.uOpacity.value = op;
          slot.columnMat.uniforms.uSightline.value = eyeEnv;
          slot.columnMat.uniforms.uTime.value = t;
          slotHeroDraws++;
          trackSightline(1.3, 0.5, op * eyeEnv);
        }
      }
      // Twin sculpted low-poly angelic wings unfurling smoothly ABOVE eye-level (y = 1.88 -> 2.75m)
      if (!slot.clean && t >= 0.04 && t < 0.78) {
        const u = (t - 0.04) / 0.74;
        const unfurlRaw = smoothstep(0.0, 0.19, u);
        // Elastic spring overshoot at ~170ms
        const overshoot = Math.sin(clamp(u / 0.28, 0, 1) * Math.PI) * 0.09;
        const unfurl = clamp(unfurlRaw + overshoot, 0, 1.08);
        const op = clamp(smoothstep(0.0, 0.08, u) * (1 - smoothstep(0.52, 1.0, u)) * 0.94 * distFade, 0, 1);
        if (op > 0.004) {
          const wingY = 1.88 + smoothstep(0, 0.78, u) * 0.87; // strictly above y = 1.80m eye-level corridor!
          slot.twinWings.visible = true;
          slot.twinWings.position.set(0, wingY, -0.06);
          slot.twinWings.scale.setScalar((0.88 + (slot.head ? 0.14 : 0)) * rangeBoost);
          slot.wingsMat.uniforms.uCore.value.copy(pal.core);
          slot.wingsMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.wingsMat.uniforms.uSecondary.value.copy(pal.secondary);
          slot.wingsMat.uniforms.uDark.value.copy(pal.dark);
          slot.wingsMat.uniforms.uOpacity.value = op;
          slot.wingsMat.uniforms.uUnfurl.value = unfurl;
          slot.wingsMat.uniforms.uFlap.value = Math.sin(t * 10.5) * (1 - u * 0.5);
          slotHeroDraws++;
        }
      }
      // Rotating golden halo strictly above eye-level (y = 2.45 -> 2.85m)
      if (!slot.clean && t >= 0.05 && t < 0.84) {
        const u = (t - 0.05) / 0.79;
        const op = clamp(smoothstep(0, 0.10, u) * (1 - smoothstep(0.58, 1.0, u)) * 0.92 * distFade, 0, 1);
        if (op > 0.004) {
          slot.halo.visible = true;
          slot.halo.position.set(0, 2.45 + u * 0.40, 0);
          slot.halo.rotation.set(0.18, t * 4.4, 0.08 * Math.sin(t * 6.0));
          slot.halo.scale.setScalar((0.75 + smoothstep(0, 0.25, u) * 0.45) * rangeBoost);
          slot.haloMat.color.copy(pal.primary);
          slot.haloMat.opacity = op;
          slotHeroDraws++;
        }
      }
    } else if (slot.archetypeId === 'voltaic_arc') {
      // 5 jagged dynamic lightning bolts jittering vertically every 33ms (0.02s - 0.26s)
      if (!slot.clean && t >= 0.015 && t < 0.27) {
        const u = (t - 0.015) / 0.255;
        const stepIdx = Math.floor(t / 0.033);
        if (stepIdx !== slot.lastBoltStep) {
          slot.lastBoltStep = stepIdx;
          updateLightningGeometry(slot, stepIdx, slot.head ? 1.25 : 1.0);
        }
        const strobe = (stepIdx % 2 === 0) ? 1.0 : 0.78;
        const op = clamp((1 - smoothstep(0.52, 1.0, u)) * strobe * distFade * eyeEnv, 0, 1);
        if (op > 0.004) {
          slot.bolts.visible = true;
          slot.bolts.position.set(0, 0, 0);
          slot.boltMat.uniforms.uCore.value.copy(pal.core);
          slot.boltMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.boltMat.uniforms.uSecondary.value.copy(pal.secondary);
          slot.boltMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
          trackSightline(1.15, 0.65, op);
        }
      }
      // Razor ground shock-ring at y = 0.04m (zero eye-level obstruction)
      const rDur = slot.clean ? 0.22 : 0.34;
      if (t < rDur) {
        const p = t / rDur;
        const op = clamp((1 - p) * (1 - p) * 0.92 * distFade, 0, 1);
        if (op > 0.004) {
          slot.shockRing.visible = true;
          slot.shockRing.position.set(0, 0.04, 0);
          slot.shockRing.rotation.set(0, t * 4.0, 0);
          slot.shockRing.scale.setScalar((0.22 + Math.pow(p, 0.5) * 1.48) * scaleBoost);
          slot.shockMat.uniforms.uCore.value.copy(pal.core);
          slot.shockMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.shockMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
        }
      }
    } else if (slot.archetypeId === 'cryo_shatter') {
      // 0-55ms tactile crystalline lock-in shell around victim
      if (!slot.clean && t < 0.062) {
        const op = clamp((1 - smoothstep(0.048, 0.062, t)) * 0.88 * distFade, 0, 1);
        if (op > 0.004) {
          slot.cryoCage.visible = true;
          slot.cryoCage.position.set(0, 0, 0);
          slot.cryoCage.scale.setScalar(0.96 + (t / 0.055) * 0.08);
          slot.cryoMat.uniforms.uCore.value.copy(pal.core);
          slot.cryoMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.cryoMat.uniforms.uSecondary.value.copy(pal.secondary);
          slot.cryoMat.uniforms.uDark.value.copy(pal.dark);
          slot.cryoMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
          trackSightline(1.0, 0.65, op);
        }
      }
      // Hex frost ground ring at y = 0.04m
      const hDur = slot.clean ? 0.28 : 0.48;
      if (t < hDur) {
        const p = t / hDur;
        const op = clamp(smoothstep(0, 0.08, p) * (1 - smoothstep(0.45, 1.0, p)) * 0.86 * distFade, 0, 1);
        if (op > 0.004) {
          slot.hexGround.visible = true;
          slot.hexGround.position.set(0, 0.04, 0);
          slot.hexGround.rotation.set(0, p * 0.22, 0);
          slot.hexGround.scale.setScalar((0.68 + smoothstep(0, 0.22, p) * 0.56) * scaleBoost);
          slot.hexMat.color.copy(pal.primary);
          slot.hexMat.opacity = op;
          slotHeroDraws++;
        }
      }
      // Crisp cold shatter wave at t >= 0.055s
      if (t >= 0.055 && t < 0.30) {
        const u = (t - 0.055) / 0.245;
        const op = clamp((1 - u) * (1 - u) * 0.72 * distFade * eyeEnv, 0, 1);
        if (op > 0.004) {
          slot.shockRing.visible = true;
          slot.shockRing.position.set(0, 0.68, 0);
          slot.shockRing.rotation.set(0, 0, 0);
          slot.shockRing.scale.setScalar((0.25 + u * 1.25) * scaleBoost);
          slot.shockMat.uniforms.uCore.value.copy(pal.core);
          slot.shockMat.uniforms.uPrimary.value.copy(pal.secondary);
          slot.shockMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
          trackSightline(0.68, 0.06, op);
        }
      }
    } else if (slot.archetypeId === 'cyber_derez') {
      // Sweeping horizontal crimson-amber scanline ring (bottom-to-top 0.0 -> 0.22s)
      if (t < 0.24) {
        const p = t / 0.24;
        const scanY = 0.08 + p * 1.88;
        const op = clamp((1 - smoothstep(0.72, 1.0, p)) * 0.96 * distFade * eyeEnv, 0, 1);
        if (op > 0.004) {
          slot.scanRing.visible = true;
          slot.scanRing.position.set(0, scanY, 0);
          slot.scanRing.scale.set(0.95 + Math.sin(p * Math.PI) * 0.25, 1.0, 0.95 + Math.sin(p * Math.PI) * 0.25);
          slot.scanMat.color.copy(pal.primary).lerp(pal.secondary, p * 0.45);
          slot.scanMat.opacity = op;
          slotHeroDraws++;
          trackSightline(scanY, 0.05, op);
        }
      }
      // Ground hex wireframe at y = 0.04m
      const hDur = slot.clean ? 0.28 : 0.46;
      if (t < hDur) {
        const p = t / hDur;
        const op = clamp(smoothstep(0, 0.08, p) * (1 - smoothstep(0.55, 1.0, p)) * 0.85 * distFade, 0, 1);
        if (op > 0.004) {
          slot.hexGround.visible = true;
          slot.hexGround.position.set(0, 0.04, 0);
          slot.hexGround.rotation.set(0, Math.floor(t * 16) * 0.04, 0);
          slot.hexGround.scale.setScalar((0.62 + smoothstep(0, 0.20, p) * 0.44) * scaleBoost);
          slot.hexMat.color.copy(pal.primary);
          slot.hexMat.opacity = op;
          slotHeroDraws++;
        }
      }
    } else if (slot.archetypeId === 'void_implosion') {
      const coreY = clamp(hy, 0.95, 1.42);
      // 0-145ms pitch-black obsidian singularity sphere + spinning accretion halo -> 145-188ms snap shut!
      if (!slot.clean && t < 0.19) {
        let s = 0;
        let op = 0;
        if (t <= 0.145) {
          const p = t / 0.145;
          s = 0.16 + Math.pow(p, 0.65) * 0.98;
          op = clamp(smoothstep(0, 0.03, t) * distFade, 0, 1);
        } else {
          const u = (t - 0.145) / 0.045;
          s = Math.max(0.001, (1 - u * u) * 1.14);
          op = clamp((1 - u) * distFade, 0, 1);
        }
        if (op > 0.004) {
          slot.voidCore.visible = true;
          slot.voidCore.position.set(0, coreY, 0);
          slot.voidCore.scale.setScalar(s * (slot.head ? 1.15 : 1.0) * rangeBoost);
          slot.voidCoreMat.uniforms.uDark.value.copy(pal.dark);
          slot.voidCoreMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.voidCoreMat.uniforms.uSecondary.value.copy(pal.secondary);
          slot.voidCoreMat.uniforms.uCore.value.copy(pal.core);
          slot.voidCoreMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
          trackSightline(coreY, 0.26 * s, op);

          slot.voidHalo.visible = true;
          slot.voidHalo.position.set(0, coreY, 0);
          slot.voidHalo.rotation.set(0.46, t * 9.0, 0.24);
          slot.voidHalo.scale.setScalar((0.55 + s * 0.85) * rangeBoost);
          slot.voidHaloMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.voidHaloMat.uniforms.uSecondary.value.copy(pal.secondary);
          slot.voidHaloMat.uniforms.uCore.value.copy(pal.core);
          slot.voidHaloMat.uniforms.uOpacity.value = op * 0.95;
          slot.voidHaloMat.uniforms.uTime.value = t;
          slotHeroDraws++;
        }
      }
      // 145ms crisp vacuum snap-pop outward violet-crimson shock ring (145ms -> 335ms)
      if (t >= 0.142 && t < 0.34) {
        const u = (t - 0.142) / 0.198;
        const op = clamp((1 - u) * (1 - u) * 0.95 * distFade * eyeEnv, 0, 1);
        if (op > 0.004) {
          slot.shockRing.visible = true;
          slot.shockRing.position.set(0, coreY, 0);
          slot.shockRing.rotation.set(0.32, u * 1.4, -0.18);
          slot.shockRing.scale.setScalar((0.18 + Math.pow(u, 0.55) * 1.42) * scaleBoost);
          slot.shockMat.uniforms.uCore.value.copy(pal.core);
          slot.shockMat.uniforms.uPrimary.value.copy(pal.primary);
          slot.shockMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
          trackSightline(coreY, 0.1, op);
        }
      }
    }

    // 4. 3x-5x Streak Escalation (Secondary Ring + Elevated Vertical Crown strictly above y > 2.0m!)
    if (!slot.clean && slot.streak >= 3) {
      // Secondary delayed shockwave ring at ground / above-sightline
      const ringStart = 0.045;
      const ringDur = 0.26;
      if (t >= ringStart && t < ringStart + ringDur) {
        const u = (t - ringStart) / ringDur;
        const op = clamp((1 - u) * (1 - u) * 0.78 * distFade, 0, 1);
        if (op > 0.004) {
          slot.auxRing.visible = true;
          slot.auxRing.position.set(0, 0.05, 0);
          slot.auxRing.rotation.set(0, -t * 3.0, 0);
          slot.auxRing.scale.setScalar((0.30 + Math.pow(u, 0.55) * 1.55) * rangeBoost);
          slot.auxRingMat.uniforms.uCore.value.copy(pal.core);
          slot.auxRingMat.uniforms.uPrimary.value.copy(pal.secondary);
          slot.auxRingMat.uniforms.uOpacity.value = op;
          slotHeroDraws++;
        }
      }

      // 4x Vertical Accent & 5x Ace Grand Vertical Crown strictly above y = 2.20m
      if (slot.streak >= 4) {
        const crownStart = 0.06;
        const crownDur = slot.streak >= 5 ? (slot.duration - 0.06) : 0.62;
        if (t >= crownStart && t < crownStart + crownDur) {
          const u = (t - crownStart) / crownDur;
          const op = clamp(smoothstep(0, 0.10, u) * (1 - smoothstep(0.62, 1.0, u)) * 0.92 * distFade, 0, 1);
          if (op > 0.004) {
            const isAce = slot.streak >= 5;
            const crownY = (isAce ? 2.38 : 2.18) + smoothstep(0, 1, u) * (isAce ? 0.58 : 0.34);
            slot.streakCrown.visible = true;
            slot.streakCrown.position.set(0, crownY, 0);
            slot.streakCrown.rotation.set(0, t * (isAce ? 2.8 : 2.0), 0);
            const cScale = (isAce ? 1.05 : 0.68) * (0.75 + smoothstep(0, 0.22, u) * 0.35) * rangeBoost;
            slot.streakCrown.scale.setScalar(cScale);
            slot.crownMat.color.copy(isAce ? pal.core : pal.secondary).lerp(pal.primary, 0.45);
            slot.crownMat.opacity = op;
            slotHeroDraws++;
          }
        }
      }
    }

    // 5. Evaluate Analytical Instanced Particle Pools (partitioned by slot.index)
    let activeParticles = 0;

    // 5A. Spark Pool
    const sparkBase = slot.index * SPARKS_PER_SLOT;
    for (let i = 0; i < SPARKS_PER_SLOT; i++) {
      const idx = sparkBase + i;
      if (i >= slot.sparkCount) {
        clearPoolInstance(sparkPool, idx);
        continue;
      }
      const o = i * P_STRIDE;
      const delay = slot.sparkData[o + 7];
      const life = slot.sparkData[o + 6];
      const u = t - delay;
      if (u < 0 || u >= life) {
        clearPoolInstance(sparkPool, idx);
        continue;
      }
      const p = u / life;
      const extra = slot.sparkData[o + 11];
      let lx, ly, lz, vx, vy, vz, sx, sy, sz, alpha;

      if (extra < 0) {
        // Void Implosion Phase 1: inward spiral suction streaks into singularity core
        const ang0 = slot.sparkData[o + 0];
        const y0 = slot.sparkData[o + 1];
        const r0 = slot.sparkData[o + 2];
        const omega = slot.sparkData[o + 3];
        const targetY = slot.sparkData[o + 4];
        const ease = 1 - Math.pow(1 - p, 2.2);
        const rad = r0 * (1 - ease);
        const ang = ang0 + omega * u;
        lx = Math.cos(ang) * rad;
        ly = y0 + (targetY - y0) * ease;
        lz = Math.sin(ang) * rad;
        // Tangent inward velocity vector
        vx = -Math.sin(ang) * rad * omega - Math.cos(ang) * r0 * 4.5;
        vy = (targetY - y0) * 5.0;
        vz = Math.cos(ang) * rad * omega - Math.sin(ang) * r0 * 4.5;
        const size = slot.sparkData[o + 8] * (0.65 + 0.65 * Math.sin(p * Math.PI));
        sx = size * 0.45;
        sy = size * 3.8;
        sz = size * 0.45;
        alpha = clamp(smoothstep(0, 0.12, p) * (1 - smoothstep(0.84, 1.0, p)) * 0.92 * distFade, 0, 1);
      } else {
        // Standard ballistic/buoyant velocity-stretched sparks
        const x0 = slot.sparkData[o + 0];
        const y0 = slot.sparkData[o + 1];
        const z0 = slot.sparkData[o + 2];
        const vx0 = slot.sparkData[o + 3];
        const vy0 = slot.sparkData[o + 4];
        const vz0 = slot.sparkData[o + 5];
        const drag = slot.archetypeId === 'voltaic_arc' ? 4.8 : 2.6;
        const expD = Math.exp(-drag * u);
        const disp = (1 - expD) / drag;
        const curlPhase = slot.sparkData[o + 9];
        const buoyancy = slot.archetypeId === 'ash_burst' ? extra : 0;
        const curlAmt = slot.archetypeId === 'ash_burst' ? 0.14 * u : 0;

        lx = x0 + vx0 * disp + Math.sin(u * 9.0 + curlPhase) * curlAmt;
        ly = Math.max(0.04, y0 + vy0 * disp + 0.5 * buoyancy * u * u);
        lz = z0 + vz0 * disp + Math.cos(u * 8.5 + curlPhase) * curlAmt;
        vx = vx0 * expD;
        vy = vy0 * expD + buoyancy * u;
        vz = vz0 * expD;

        const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
        const size = slot.sparkData[o + 8] * (1 - p * 0.65) * rangeBoost;
        const stretch = slot.archetypeId === 'voltaic_arc' ? (3.2 + speed * 0.35) : (1.7 + speed * 0.25);
        sx = size * 0.42;
        sy = size * Math.min(stretch, 5.2);
        sz = size * 0.42;
        alpha = clamp((1 - p * p) * 0.94 * distFade, 0, 1);
      }

      const halfH = sy * 0.45;
      if (overlapsEye(ly, halfH)) {
        alpha *= eyeEnv;
      }

      if (alpha < 0.004) {
        clearPoolInstance(sparkPool, idx);
        continue;
      }

      _vel.set(vx, vy, vz);
      if (_vel.lengthSq() > 1e-6) {
        _vel.normalize();
        _quat.setFromUnitVectors(_up, _vel);
      } else {
        _quat.identity();
      }

      const mixV = slot.sparkData[o + 10];
      _colA.copy(pal.core);
      _colB.copy(pal.primary);
      _colC.copy(pal.secondary);
      if (mixV < 0.32) _colOut.copy(_colA).lerp(_colB, p);
      else if (mixV < 0.78) _colOut.copy(_colB).lerp(_colC, p * 0.7);
      else _colOut.copy(_colC).lerp(_colA, (1 - p) * 0.5);

      setPoolInstance(sparkPool, idx, ox + lx, oy + ly, oz + lz, _quat, sx, sy, sz, _colOut, alpha);
      sparkPool.visibleCount++;
      activeParticles++;
      trackSightline(ly, halfH, alpha);
    }

    // 5B. Flake / Feather Pool
    const flakeBase = slot.index * FLAKES_PER_SLOT;
    for (let i = 0; i < FLAKES_PER_SLOT; i++) {
      const idx = flakeBase + i;
      if (i >= slot.flakeCount) {
        clearPoolInstance(flakePool, idx);
        continue;
      }
      const o = i * P_STRIDE;
      const delay = slot.flakeData[o + 7];
      const life = slot.flakeData[o + 6];
      const u = t - delay;
      if (u < 0 || u >= life) {
        clearPoolInstance(flakePool, idx);
        continue;
      }
      const p = u / life;
      let lx, ly, lz, alpha;
      const spin = slot.flakeData[o + 9];
      const phase = slot.flakeData[o + 11];
      const size = slot.flakeData[o + 8] * (1 - smoothstep(0.68, 1.0, p)) * rangeBoost;

      if (slot.archetypeId === 'seraph_ascension') {
        // Spiraling illuminated feathers climbing briskly above eye-level
        const ang0 = slot.flakeData[o + 0];
        const y0 = slot.flakeData[o + 1];
        const r0 = slot.flakeData[o + 2];
        const omega = slot.flakeData[o + 3];
        const vy = slot.flakeData[o + 4];
        const rExpand = slot.flakeData[o + 5];
        const ang = ang0 + omega * u;
        const rad = r0 + rExpand * u;
        lx = Math.cos(ang) * rad;
        ly = y0 + vy * u;
        lz = Math.sin(ang) * rad;
        alpha = clamp(smoothstep(0, 0.12, p) * (1 - smoothstep(0.62, 1.0, p)) * 0.92 * distFade, 0, 1);
        const mixV = slot.flakeData[o + 10];
        _colOut.copy(mixV < 0.45 ? pal.core : (mixV < 0.80 ? pal.primary : pal.secondary));
      } else {
        // Dark charcoal ash flakes / dark contrast anchor flecks
        const x0 = slot.flakeData[o + 0];
        const y0 = slot.flakeData[o + 1];
        const z0 = slot.flakeData[o + 2];
        const vx0 = slot.flakeData[o + 3];
        const vy0 = slot.flakeData[o + 4];
        const vz0 = slot.flakeData[o + 5];
        const disp = (1 - Math.exp(-2.2 * u)) / 2.2;
        lx = x0 + vx0 * disp + Math.sin(u * 7.0 + phase) * 0.11;
        ly = Math.max(0.04, y0 + vy0 * disp);
        lz = z0 + vz0 * disp + Math.cos(u * 6.5 + phase) * 0.11;
        alpha = clamp(smoothstep(0, 0.08, p) * (1 - smoothstep(0.58, 1.0, p)) * 0.90 * distFade, 0, 1);
        // Dark charcoal anchor with brief glowing burn-ember edge at birth
        const burnGlow = Math.max(0, 1 - p * 4.0) * (slot.flakeData[o + 10] > 0.65 ? 0.5 : 0.12);
        _colOut.copy(pal.dark).lerp(pal.primary, burnGlow);
      }

      const yStretch = slot.archetypeId === 'seraph_ascension' ? 1.85 : 1.15;
      const halfH = size * yStretch * 0.5;
      if (overlapsEye(ly, halfH)) {
        alpha *= eyeEnv;
      }

      if (alpha < 0.004 || size < 0.002) {
        clearPoolInstance(flakePool, idx);
        continue;
      }

      _euler.set(phase + u * spin, phase * 0.7 + u * spin * 0.65, Math.sin(u * 5.0 + phase) * 0.9);
      _quat.setFromEuler(_euler);
      setPoolInstance(flakePool, idx, ox + lx, oy + ly, oz + lz, _quat, size, size * yStretch, size, _colOut, alpha);
      flakePool.visibleCount++;
      activeParticles++;
      trackSightline(ly, halfH, alpha);
    }

    // 5C. Faceted Crystal Shard Pool (Cryo Shatter + Ash silhouette shards)
    const crystalBase = slot.index * CRYSTALS_PER_SLOT;
    for (let i = 0; i < CRYSTALS_PER_SLOT; i++) {
      const idx = crystalBase + i;
      if (i >= slot.crystalCount) {
        clearPoolInstance(crystalPool, idx);
        continue;
      }
      const o = i * P_STRIDE;
      const delay = slot.crystalData[o + 7];
      const life = slot.crystalData[o + 6];
      const u = t - delay;
      if (u < 0 || u >= life) {
        clearPoolInstance(crystalPool, idx);
        continue;
      }
      const p = u / life;
      const x0 = slot.crystalData[o + 0];
      const y0 = slot.crystalData[o + 1];
      const z0 = slot.crystalData[o + 2];
      const vx0 = slot.crystalData[o + 3];
      const vy0 = slot.crystalData[o + 4];
      const vz0 = slot.crystalData[o + 5];
      const isCryo = slot.crystalData[o + 11] > 0.5;
      const gravity = isCryo ? 14.8 : 6.2;

      let lx = x0 + vx0 * u;
      let lz = z0 + vz0 * u;
      let ly = y0 + vy0 * u - 0.5 * gravity * u * u;
      // Analytical single bounce on floor (y = 0.05) so shards settle crisply on ground
      if (ly < 0.05) {
        const disc = vy0 * vy0 + 2 * gravity * Math.max(0, y0 - 0.05);
        const tHit = (vy0 + Math.sqrt(disc)) / gravity;
        const u2 = Math.max(0, u - tHit);
        const vHit = Math.sqrt(disc) * 0.30;
        lx = x0 + vx0 * (tHit + u2 * 0.45);
        lz = z0 + vz0 * (tHit + u2 * 0.45);
        ly = Math.max(0.045, 0.05 + vHit * u2 - 0.5 * gravity * u2 * u2);
      }

      const size = slot.crystalData[o + 8] * (1 - smoothstep(0.72, 1.0, p)) * rangeBoost;
      const halfH = size * 0.8;
      let alpha = clamp((1 - smoothstep(0.62, 1.0, p)) * 0.94 * distFade, 0, 1);
      if (overlapsEye(ly, halfH)) {
        alpha *= eyeEnv;
      }
      if (alpha < 0.004 || size < 0.002) {
        clearPoolInstance(crystalPool, idx);
        continue;
      }

      const spin = slot.crystalData[o + 9];
      _euler.set(u * spin, u * spin * 0.72, u * spin * 0.45);
      _quat.setFromEuler(_euler);

      const mixV = slot.crystalData[o + 10];
      if (isCryo) {
        _colOut.copy(mixV < 0.52 ? pal.primary : (mixV < 0.82 ? pal.secondary : pal.core));
      } else {
        // Ash glowing silhouette-shatter shards: dark obsidian charred shard with hot ember glow
        _colOut.copy(pal.dark).lerp(pal.primary, Math.max(0.25, 1 - p * 1.1));
      }

      setPoolInstance(crystalPool, idx, ox + lx, oy + ly, oz + lz, _quat, size, size, size, _colOut, alpha);
      crystalPool.visibleCount++;
      activeParticles++;
      trackSightline(ly, halfH, alpha);
    }

    // 5D. Digital Voxel Pool (Cyber De-Rez quantized rising cubes)
    const voxelBase = slot.index * VOXELS_PER_SLOT;
    for (let i = 0; i < VOXELS_PER_SLOT; i++) {
      const idx = voxelBase + i;
      if (i >= slot.voxelCount) {
        clearPoolInstance(voxelPool, idx);
        continue;
      }
      const o = i * P_STRIDE;
      const delay = slot.voxelData[o + 7];
      const life = slot.voxelData[o + 6];
      const u = t - delay;
      if (u < 0 || u >= life) {
        clearPoolInstance(voxelPool, idx);
        continue;
      }
      const p = u / life;
      // Quantized discrete vertical step ticks (26 Hz digital stair-step feel!)
      const uq = Math.floor(u * 26) / 26;
      const x0 = slot.voxelData[o + 0];
      const y0 = slot.voxelData[o + 1];
      const z0 = slot.voxelData[o + 2];
      const vx0 = slot.voxelData[o + 3];
      const vy0 = slot.voxelData[o + 4];
      const vz0 = slot.voxelData[o + 5];
      const glitch = slot.voxelData[o + 11] * (Math.floor(u * 18) % 2 === 0 ? 1 : -0.5);

      const lx = x0 + vx0 * uq + glitch * (1 - p);
      const ly = y0 + vy0 * uq;
      const lz = z0 + vz0 * uq;
      // Clean shrink-pop to zero
      const shrink = 1 - smoothstep(0.45, 1.0, p);
      const size = slot.voxelData[o + 8] * shrink * rangeBoost;
      const halfH = size * 0.55;
      let alpha = clamp((1 - smoothstep(0.68, 1.0, p)) * 0.94 * distFade, 0, 1);

      if (overlapsEye(ly, halfH)) {
        alpha *= eyeEnv;
      }
      if (alpha < 0.004 || size < 0.002) {
        clearPoolInstance(voxelPool, idx);
        continue;
      }

      // Snap voxel rotations in crisp 90-degree / quantized steps
      const stepRot = Math.floor(u * 12) * 0.38;
      _euler.set(stepRot * 0.5, stepRot, 0);
      _quat.setFromEuler(_euler);

      const mixV = slot.voxelData[o + 10];
      _colOut.copy(mixV < 0.45 ? pal.primary : (mixV < 0.78 ? pal.secondary : (mixV < 0.90 ? pal.core : pal.dark)));
      setPoolInstance(voxelPool, idx, ox + lx, oy + ly, oz + lz, _quat, size, size, size, _colOut, alpha);
      voxelPool.visibleCount++;
      activeParticles++;
      trackSightline(ly, halfH, alpha);
    }

    _evalOut.heroDraws = slotHeroDraws;
    _evalOut.sightlineMax = slotSightlineMax;
    _evalOut.particles = activeParticles;
    return _evalOut;
  }

  function flushPoolsAndStats(activeCount, totalParticles, totalHeroDraws, maxSightlineOpacity) {
    let poolDraws = 0;
    for (let i = 0; i < allPools.length; i++) {
      const pool = allPools[i];
      pool.mesh.visible = pool.visibleCount > 0;
      if (pool.mesh.visible) poolDraws++;
      if (pool.dirty) {
        pool.mesh.instanceMatrix.needsUpdate = true;
        pool.tintAttr.needsUpdate = true;
        pool.dirty = false;
      }
    }
    lastStats.activeCount = activeCount;
    lastStats.activeParticles = totalParticles;
    lastStats.drawCallsEstimate = activeCount > 0 ? (totalHeroDraws + poolDraws) : 0;
    lastStats.maxSightlineOpacity = activeCount > 0 ? maxSightlineOpacity : 0;
    lastStats.quality = qualityMode;
  }

  function deactivateSlot(slot) {
    slot.active = false;
    slot.group.visible = false;
    slot.onCorpseHide = null;
    for (let i = 0; i < slot.heroMeshes.length; i++) slot.heroMeshes[i].visible = false;
    clearSlotParticles(slot.index);
  }

  function trigger({
    archetypeId,
    weapon,
    style,
    position,
    hitPoint,
    cameraPosition,
    head = false,
    streak = 1,
    onCorpseHide,
  } = {}) {
    const resolvedId = ARCHETYPE_MAP.has(archetypeId)
      ? archetypeId
      : resolveKillFinisherId(weapon, style);
    const arch = ARCHETYPE_MAP.get(resolvedId) || KILL_FX_ARCHETYPES[0];
    const id = ++triggerCounter;

    if (disposed || qualityMode === 'off') {
      return { id, archetypeId: arch.id, duration: 0, corpseHideDelay: 0 };
    }

    // Pick first inactive slot, otherwise recycle the oldest active slot (highest elapsed).
    let target = null;
    for (let i = 0; i < slots.length; i++) {
      if (!slots[i].active) { target = slots[i]; break; }
    }
    if (!target) {
      target = slots[0];
      for (let i = 1; i < slots.length; i++) {
        if (slots[i].elapsed > target.elapsed) target = slots[i];
      }
      deactivateSlot(target);
    }

    const clean = qualityMode === 'clean';
    const clampedStreak = clamp(Math.round(streak || 1), 1, 5);
    const baseDur = arch.duration;
    const duration = clean
      ? Math.min(0.46, Number((baseDur * 0.56).toFixed(3)))
      : (clampedStreak >= 5 ? Math.min(1.26, Number((baseDur + 0.36).toFixed(3))) : baseDur);
    const corpseHideDelay = clean ? Math.min(arch.corpseHideDelay, 0.10) : arch.corpseHideDelay;

    target.id = id;
    target.active = true;
    target.archetypeId = arch.id;
    target.elapsed = 0;
    target.duration = duration;
    target.corpseHideDelay = corpseHideDelay;
    target.corpseHidden = false;
    target.onCorpseHide = typeof onCorpseHide === 'function' ? onCorpseHide : null;
    target.head = !!head;
    target.streak = clampedStreak;
    target.clean = clean;
    target.seed = (id * 2654435761) ^ (clampedStreak * 97) ^ (target.head ? 0x55aa : 0x1337);
    target.lastBoltStep = -1;

    readVec3(position, target.origin, 0, 0, 0);
    if (hitPoint) {
      readVec3(hitPoint, target.hitWorld, target.origin.x, target.origin.y + (target.head ? 1.62 : 1.15), target.origin.z);
      target.hitOffset.subVectors(target.hitWorld, target.origin);
    } else {
      target.hitOffset.set(0, target.head ? 1.62 : 1.15, 0);
      target.hitWorld.copy(target.origin).add(target.hitOffset);
    }

    populateParticles(target);

    // Evaluate t = 0 frame immediately so frame-0 burst flash is ready even before first update().
    const hasCam = !!cameraPosition;
    if (hasCam) readVec3(cameraPosition, _cam, 0, 1.6, 5);
    for (let i = 0; i < allPools.length; i++) allPools[i].visibleCount = 0;
    let activeCount = 0;
    let totalParticles = 0;
    let totalHeroDraws = 0;
    let maxSightlineOpacity = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.active) continue;
      activeCount++;
      const res = evaluateSlot(s, hasCam);
      totalHeroDraws += res.heroDraws;
      totalParticles += res.particles;
      if (res.sightlineMax > maxSightlineOpacity) maxSightlineOpacity = res.sightlineMax;
    }
    flushPoolsAndStats(activeCount, totalParticles, totalHeroDraws, maxSightlineOpacity);

    return { id, archetypeId: arch.id, duration, corpseHideDelay };
  }

  function update(dt, cameraPosition) {
    if (disposed || lastStats.activeCount === 0) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const hasCam = !!cameraPosition;
    if (hasCam) readVec3(cameraPosition, _cam, 0, 1.6, 5);

    for (let i = 0; i < allPools.length; i++) allPools[i].visibleCount = 0;

    let activeCount = 0;
    let totalParticles = 0;
    let totalHeroDraws = 0;
    let maxSightlineOpacity = 0;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot.active) continue;

      slot.elapsed += step;

      if (!slot.corpseHidden && slot.elapsed >= slot.corpseHideDelay) {
        slot.corpseHidden = true;
        const cb = slot.onCorpseHide;
        slot.onCorpseHide = null;
        if (cb) cb();
        // Guard against re-entrant clear() or dispose() inside callback.
        if (!slot.active || disposed) continue;
      }

      if (slot.elapsed >= slot.duration) {
        deactivateSlot(slot);
        continue;
      }

      activeCount++;
      const res = evaluateSlot(slot, hasCam);
      totalHeroDraws += res.heroDraws;
      totalParticles += res.particles;
      if (res.sightlineMax > maxSightlineOpacity) maxSightlineOpacity = res.sightlineMax;
    }

    flushPoolsAndStats(activeCount, totalParticles, totalHeroDraws, maxSightlineOpacity);
  }

  function clear() {
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].active) deactivateSlot(slots[i]);
    }
    for (let i = 0; i < allPools.length; i++) allPools[i].visibleCount = 0;
    flushPoolsAndStats(0, 0, 0, 0);
  }

  function setQuality(mode) {
    if (disposed || mode === qualityMode || (mode !== 'full' && mode !== 'clean' && mode !== 'off')) return qualityMode;
    qualityMode = mode;
    // Active slots were prepared for the old mode (different particles, timing and visibility).
    clear();
    return qualityMode;
  }

  function getStats() {
    return {
      activeCount: lastStats.activeCount,
      activeParticles: lastStats.activeParticles,
      drawCallsEstimate: lastStats.drawCallsEstimate,
      maxSightlineOpacity: lastStats.maxSightlineOpacity,
      quality: qualityMode,
    };
  }

  function dispose() {
    if (disposed) return;
    clear();
    disposed = true;
    for (const pool of allPools) pool.mesh.dispose();
    for (const key in sharedGeos) sharedGeos[key].dispose();
    for (let i = 0; i < disposableSlotGeos.length; i++) disposableSlotGeos[i].dispose();
    for (let i = 0; i < disposableMaterials.length; i++) disposableMaterials[i].dispose();
    if (systemGroup.parent) systemGroup.parent.remove(systemGroup);
  }

  return {
    trigger,
    update,
    setQuality,
    clear,
    getStats,
    warmupMeshes,
    dispose,
  };
}
