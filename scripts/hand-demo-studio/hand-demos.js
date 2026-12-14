import * as THREE from 'three';
import { createArticulatedHand } from '../../src/viewmodel-hands.js';
import {
  addGlowTube,
  disposeObject3D,
  glowAuraMaterial,
  glowCoreMaterial,
  holoPanelMaterial,
  loftRings,
  studioFinish,
} from '../../src/weapon-fx.js';

const UP = new THREE.Vector3(0, 1, 0);

// 3 hand styles x (baseline + 3 distinct seamless wrist & craft demos) = 9 demos + 3 baselines.
export const HAND_DEMO_CATALOG = Object.freeze({
  tactical: [
    {
      id: 'baseline',
      code: 'ORIG',
      name: '修复前原版（Legacy）',
      tag: '历史基准 · 腕部露空',
      summary: '修复前战术手套与前臂袖管：袖管腕端未封口、腕环单面敞口，在持枪/换弹/切刀弯腕时外侧可见明显空洞。',
      highlights: [
        '前臂袖管腕端 capEnd: false，单面背面剔除看穿空腔',
        '腕环与掌底留有 7–11mm 悬空缝，无连续过渡桥',
        '换弹与无托握姿腕弯达 60°–105°，外侧裂口达 3.8–4.6cm',
      ],
    },
    {
      id: 't1',
      code: 'T1',
      name: '氯丁内衬 · 双壁卷边作训袖',
      tag: '写实特战标杆 · CS2 层次',
      summary: '以连续变形的氯丁橡胶贴腕内衬无缝缝合掌底与前臂，外覆带真实卷边壁厚的作训服双壁袖口与无畸变钛金 D 环收紧带。',
      highlights: [
        '连续 Bézier 水密腕桥：0 开放边界边，任意角度弯折 0 裂口',
        '双壁卷边厚袖口（外壁+圆润卷唇+深色内衬壁）替代单面空筒',
        '1:1 无压扁钛金 D 环 + 斜向魔术贴束带 + 掌跟缝线过渡箍',
      ],
    },
    {
      id: 't2',
      code: 'T2',
      name: '硬核特勤 · 战术军表与防撞腕领',
      tag: 'COD 现代战争硬派',
      summary: '加厚弹力针织内袖无缝入掌，左腕装配 CNC 倒角战术军表（夜光微刻盘+表冠护肩），右腕配防撞分段橡胶护腕领。',
      highlights: [
        '左腕 1:1 比例 CNC 倒角战术军表（深蓝表盘 + 琥珀指针点睛）',
        '分段弹性橡胶防撞腕领沿腕背曲线自适应贴合，兼顾防护与灵活',
        '加强尺骨茎突与屈肌腱微起伏，袖口收紧褶皱层次清晰',
      ],
    },
    {
      id: 't3',
      code: 'T3',
      name: '轻量 CQB · 交叉束带流线短腕',
      tag: '★ 已选定 · 已合入主模型',
      summary: '收窄袖口冗余体积，采用贴合骨感的连续弹力腕桥配双道交叉战术织带与快拆金属微扣，手腕线条干练不挡视野。',
      highlights: [
        '流线低轮廓贴腕剪裁，大幅减轻大角度持枪时的袖口臃肿感',
        '双道交叉弹力束带 + CNC 金属微扣（零轴向缩放畸变，清晰悬高倒角）',
        '掌跟斜切皮革收口 + 细密防滑压纹，已正式合入 src/viewmodel-hands.js',
      ],
    },
  ],
  luminous: [
    {
      id: 'baseline',
      code: 'ORIG',
      name: '修复前原版（Legacy）',
      tag: '历史基准 · 腕部露空',
      summary: '修复前瓷白外骨骼手部：袖管与瓷白护甲间缺少封闭机械关节内胆，弯曲时从甲片间隙直接看穿中空袖管。',
      highlights: [
        '前臂腕端无机械内胆封口，大角度弯折露空明显',
        '袖口锁环为单面薄壁空筒，边缘缺少 CNC 倒角厚度',
        '全息投影与锁环随袖管 Y 轴压扁，透视比例失衡',
      ],
    },
    {
      id: 'l1',
      code: 'L1',
      name: '精密波纹风琴管 · 球铰内胆',
      tag: '★ 已选定 · 已合入主模型',
      summary: '以连续弯曲的深枪灰 CNC 金属波纹风琴管作为水密腕关节内胆，外覆高光瓷白倒角护腕环与双侧钛金枢轴销钉。',
      highlights: [
        '6 节连续变形 CNC 金属波纹风琴管：随手腕弯曲自然伸缩且 100% 封闭',
        '双壁倒角瓷白袖甲 + 两侧精密钛金球铰销钉（无压扁）',
        '克制冰青核心微光槽与 1:1 全息投影，已正式合入 src/viewmodel-hands.js',
      ],
    },
    {
      id: 'l2',
      code: 'L2',
      name: '瓷白叠片鳞甲 · 自适应护腕',
      tag: '轻甲流线 · 动态跟随',
      summary: '哑光碳黑水密内芯彻底堵死空隙，外层三片弧形瓷白装甲鳞片随实时腕弯 Bézier 曲线动态排布、自然叠合。',
      highlights: [
        '3 阶动态跟随瓷白弧形鳞甲，随腕弯平滑展合不穿模',
        '全封闭深黑弹性密封内芯 + 倒角钛金袖口锁圈',
        '腕侧精密磁吸锁扣与收敛光学刻度微光',
      ],
    },
    {
      id: 'l3',
      code: 'L3',
      name: '双连杆液压 · 外骨骼义体腕',
      tag: '硬核机械 · 实时联动',
      summary: '全封闭碳编织关节膜内衬搭配背侧/尺侧双组精工微型钛合金液压连杆，随手腕弯折实时伸缩与指向联动。',
      highlights: [
        '双组实动微型钛合金液压连杆：实时追踪腕部姿态伸缩联动',
        '高强度封闭碳黑关节内胆 + 瓷白双壁厚甲护袖',
        '缸体微蓝电感状态灯点睛，高辨识度机械工艺',
      ],
    },
  ],
  shadow: [
    {
      id: 'baseline',
      code: 'ORIG',
      name: '修复前原版（Legacy）',
      tag: '历史基准 · 腕部露空',
      summary: '修复前暗影露指手套：三道斜环与护腕均为单面空筒，手腕弯曲（尤其暗影无托步枪换弹 105° 弯折）时严重露空断裂。',
      highlights: [
        '暗影无托步枪换弹左手腕折角高达 105°，视觉断裂显著',
        '袖口护腕与掌底间无实体过渡，背面剔除漏出空腔',
        '袖口环带吃非均匀缩放，红铜扣件被沿臂轴压扁',
      ],
    },
    {
      id: 's1',
      code: 'S1',
      name: '战术压缩绷带 · 红铜锁扣过渡',
      tag: '暗黑格斗特工标杆',
      summary: '连续随动的多圈斜缠暗灰运动压缩绷带紧裹腕关节，隐约呈现尺骨茎突骨感，衔接露指碳纤手套与红铜倒角袖扣。',
      highlights: [
        '连续变形多层斜缠压缩绷带：带真实叠层棱脊与织物微起伏',
        '双壁厚暗色作战袖口 + 1:1 比例红铜倒角战术卡扣',
        '柔和生理前臂跟随：无托换弹告别 105° 折断感，自然利落',
      ],
    },
    {
      id: 's2',
      code: 'S2',
      name: '解剖裸腕过渡 · 碳纤低轮廓护腕',
      tag: '露指美学 · 真实肌腱骨感',
      summary: '呼应暗影露指设定，在卷边袖口与碳纤手套间展现精雕裸露手腕皮肤（尺骨茎突+腕屈肌腱微隆），配低轮廓八角碳纤/红铜锁带。',
      highlights: [
        '连续解剖皮肤腕桥：还原尺骨茎突、腕腹肌腱与暖色肤质过渡',
        '上下双端真实卷边袖口与手套皮革压边收口，层叠贴肉不悬空',
        '腕背低轮廓碳纤/红铜微锁带，突出皮肤与碳金材质反差',
      ],
    },
    {
      id: 's3',
      code: 'S3',
      name: '暗刃织带锁甲 · 双壁潜行袖口',
      tag: '★ 已选定 · 已合入主模型',
      summary: '水密弹力潜行内衬无缝进掌，外覆厚壁暗黑袖口、交叉金属扣织带与拉丝红铜防割腕盾，全视角绝对封闭且力量感十足。',
      highlights: [
        '连续弹力潜行内衬 + 双壁厚织物袖口，零露空零单面纸片感',
        '交叉战术织带 + 拉丝红铜防割腕盾与收敛暗红脉冲细缝',
        '掌跟强化碳纤红铜压边护桥，已正式合入 src/viewmodel-hands.js',
      ],
    },
  ],
});

function makeDemoPalette(style, clock) {
  if (style === 'luminous') {
    return {
      palm: studioFinish(0x1f2730, 0.68, 0.14, { surface: 3, strength: 0.18, bump: 0.32, reflection: 0.30, rimTint: 0x56ecff }),
      innerCore: studioFinish(0x18202a, 0.56, 0.38, { surface: 2, strength: 0.24, bump: 0.38, reflection: 0.42, rimTint: 0x4ee8ff }),
      bellows: studioFinish(0x28323e, 0.36, 0.72, { surface: 1, strength: 0.22, bump: 0.34, reflection: 0.72, rimTint: 0x72f4ff }),
      armor: studioFinish(0xedf4fa, 0.18, 0.18, { surface: 9, strength: 0.06, bump: 0.06, clearcoat: 0.94, clearcoatRoughness: 0.07, reflection: 0.76, rimTint: 0x72f6ff }),
      back: studioFinish(0xdce5ee, 0.22, 0.14, { surface: 9, strength: 0.08, bump: 0.08, clearcoat: 0.88, clearcoatRoughness: 0.09, reflection: 0.68, rimTint: 0x62f2ff }),
      joint: studioFinish(0x43515f, 0.28, 0.82, { surface: 1, strength: 0.16, bump: 0.24, reflection: 0.82, rimTint: 0x8ef5ff }),
      trim: studioFinish(0xa5bacb, 0.22, 0.86, { surface: 1, strength: 0.14, bump: 0.20, reflection: 0.88 }),
      sleeve: studioFinish(0x1a212a, 0.58, 0.16, { surface: 2, strength: 0.24, bump: 0.34, reflection: 0.32, rimTint: 0x5ceeff }),
      cuff: studioFinish(0xdde6ef, 0.22, 0.18, { surface: 9, strength: 0.07, bump: 0.08, clearcoat: 0.84, clearcoatRoughness: 0.10, reflection: 0.68 }),
      accentCore: glowCoreMaterial(clock, 0xe8ffff, 0x38e8ff, 2.6, 1.55),
      accentAura: glowAuraMaterial(clock, 0x36e6ff, 0.34, 2.6),
      wristHolo: holoPanelMaterial(clock, 0x4ef2ff, 0.85),
    };
  }
  if (style === 'shadow') {
    return {
      palm: studioFinish(0x21252b, 0.72, 0.05, { surface: 0, strength: 0.22, bump: 0.42, reflection: 0.24, rimTint: 0xff5a6f }),
      innerCore: studioFinish(0x1b1f26, 0.78, 0.06, { surface: 3, strength: 0.26, bump: 0.42, reflection: 0.18, rimTint: 0x70b8ff }),
      wrap: studioFinish(0x2a3038, 0.88, 0.02, { surface: 8, strength: 0.28, bump: 0.48, reflection: 0.12, rimTint: 0xff7082 }),
      skin: studioFinish(0xd8a587, 0.56, 0.0, { surface: 5, strength: 0.20, bump: 0.46, reflection: 0.15, rimTint: 0x90d0ff, warmTint: 0xffb892 }),
      back: studioFinish(0x232830, 0.62, 0.08, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.30, rimTint: 0xff6b7a }),
      armor: studioFinish(0x242b35, 0.34, 0.24, { surface: 2, strength: 0.34, bump: 0.44, clearcoat: 0.48, clearcoatRoughness: 0.20, reflection: 0.52, rimTint: 0xff5e72 }),
      joint: studioFinish(0x3a424d, 0.42, 0.56, { surface: 1, strength: 0.18, bump: 0.26, reflection: 0.56 }),
      trim: studioFinish(0xb54b3e, 0.30, 0.76, { surface: 1, strength: 0.16, bump: 0.22, reflection: 0.76, rimTint: 0xff7a68 }),
      sleeve: studioFinish(0x1a1e25, 0.76, 0.05, { surface: 3, strength: 0.26, bump: 0.42, reflection: 0.20, rimTint: 0x70b8ff }),
      cuff: studioFinish(0x262c35, 0.58, 0.18, { surface: 0, strength: 0.24, bump: 0.40, reflection: 0.32 }),
      accentCore: glowCoreMaterial(clock, 0xffd0c0, 0xff2f4a, 2.2, 1.45),
      accentAura: glowAuraMaterial(clock, 0xff3048, 0.28, 2.2),
    };
  }
  // tactical
  return {
    palm: studioFinish(0x272c30, 0.70, 0.05, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.24 }),
    innerCore: studioFinish(0x20252a, 0.78, 0.04, { surface: 3, strength: 0.26, bump: 0.46, reflection: 0.18 }),
    neoprene: studioFinish(0x23282e, 0.74, 0.05, { surface: 7, strength: 0.26, bump: 0.46, reflection: 0.20 }),
    back: studioFinish(0x2c3236, 0.64, 0.06, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.28 }),
    fabric: studioFinish(0x465040, 0.82, 0.03, { surface: 3, strength: 0.28, bump: 0.42, reflection: 0.15 }),
    armor: studioFinish(0x8a97a2, 0.28, 0.80, { surface: 1, strength: 0.22, bump: 0.30, reflection: 0.82, rimTint: 0xb8e0ff }),
    joint: studioFinish(0x2c3339, 0.62, 0.16, { surface: 0, strength: 0.22, bump: 0.40, reflection: 0.30 }),
    trim: studioFinish(0x86949e, 0.30, 0.82, { surface: 1, strength: 0.18, bump: 0.24, reflection: 0.78 }),
    sleeve: studioFinish(0x3c483f, 0.80, 0.03, { surface: 3, strength: 0.28, bump: 0.42, reflection: 0.15 }),
    cuff: studioFinish(0x2e3731, 0.74, 0.06, { surface: 3, strength: 0.26, bump: 0.42, reflection: 0.18 }),
    strap: studioFinish(0x252b2e, 0.66, 0.08, { surface: 0, strength: 0.24, bump: 0.44, reflection: 0.26 }),
    watchDial: studioFinish(0x101c28, 0.16, 0.15, { surface: 9, strength: 0.06, bump: 0.06, clearcoat: 0.96, clearcoatRoughness: 0.05, reflection: 0.85, rimTint: 0x70d8ff }),
    accentCore: glowCoreMaterial(clock, 0xfff0c8, 0xff9a38, 1.5, 1.35),
    accentAura: glowAuraMaterial(clock, 0xff9935, 0.24, 1.5),
  };
}

// Lightweight zero-dependency indexed BufferGeometry merger for same-material static sub-parts (keeps Draw Calls below baseline).
function mergeStaticGeos(geos) {
  let totalVerts = 0;
  let totalIndices = 0;
  const prepared = geos.map((g) => {
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const idx = g.getIndex();
    const vCount = pos.count;
    const iCount = idx ? idx.count : vCount;
    totalVerts += vCount;
    totalIndices += iCount;
    return { g, pos, nrm, uv, idx, vCount, iCount };
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const item of prepared) {
    positions.set(item.pos.array, vOffset * 3);
    if (item.nrm) normals.set(item.nrm.array, vOffset * 3);
    if (item.uv) uvs.set(item.uv.array, vOffset * 2);
    if (item.idx) {
      for (let i = 0; i < item.iCount; i++) indices[iOffset + i] = item.idx.getX(i) + vOffset;
    } else {
      for (let i = 0; i < item.iCount; i++) indices[iOffset + i] = i + vOffset;
    }
    vOffset += item.vCount;
    iOffset += item.iCount;
    item.g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

// Watertight double-wall cuff/collar with rolled top & bottom bevel lips (ZERO open boundary edges!).
function buildThickCuff({
  rTop,
  rBot,
  height,
  flat = 0.82,
  wall = 0.0042,
  ridge = 0.0012,
  segs = 18,
  tuckInner = 0.0018,
  stitchFreq = 0,
}) {
  const halfH = height * 0.5;
  // 8-point closed profile loop: outer wall -> rolled top lip -> inner wall -> rolled bottom lip.
  const profile = [
    [-halfH,          0.15,  0.0],
    [-halfH * 0.68,   1.00,  0.0],
    [ 0.0,            1.00 + ridge / Math.max(0.01, wall), 0.0],
    [ halfH * 0.68,   1.00,  0.0],
    [ halfH,          0.32,  0.0],
    [ halfH - 0.0016, -0.78, 1.0],
    [-halfH + 0.0016, -0.78, 1.0],
  ];

  const pLen = profile.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ip = 0; ip < pLen; ip++) {
    const [py, wallFactor, isInner] = profile[ip];
    const t = THREE.MathUtils.clamp((py + halfH) / Math.max(1e-5, height), 0, 1);
    const baseR = THREE.MathUtils.lerp(rBot, rTop, t);
    const rOff = isInner > 0.5
      ? wallFactor * wall - tuckInner
      : wallFactor * wall;
    const r = Math.max(0.004, baseR + rOff);
    for (let is = 0; is < segs; is++) {
      const a = (is / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const stitch = stitchFreq > 0 && isInner < 0.5 ? 1 + 0.009 * Math.cos(a * stitchFreq) : 1;
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.92) * r * stitch;
      const sz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.92) * r * flat * stitch;
      positions.push(sx, py, sz);
      uvs.push(is / segs, ip / pLen);
    }
  }

  for (let ip = 0; ip < pLen; ip++) {
    const nextIp = (ip + 1) % pLen;
    const rowA = ip * segs;
    const rowB = nextIp * segs;
    for (let is = 0; is < segs; is++) {
      const nextIs = (is + 1) % segs;
      const a0 = rowA + is;
      const a1 = rowA + nextIs;
      const b0 = rowB + is;
      const b1 = rowB + nextIs;
      // Verified outward normal: (b0 - a0) x (a1 - a0) = (+Y) x (+Z) = +X on outer wall, inward on inner wall.
      indices.push(a0, b0, a1, a1, b0, b1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted watertight forearm sleeve extending from y=0 (elbow) to y=yEnd (inside the cuff), capped at BOTH ends!
function buildCappedForearmGeometry(style, mirror = 1, yEnd = 0.875) {
  const segs = 18;
  const rows = 11;
  const rings = [];
  for (let r = 0; r <= rows; r++) {
    const f = r / rows;
    const t = f * yEnd;
    const rx = THREE.MathUtils.lerp(0.062, 0.0358, Math.pow(t, 0.82)) * (1 + 0.082 * Math.sin(t * Math.PI));
    const rz = rx * 0.82;
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let fold = 0;
      if (style === 'tactical') {
        const bunch = Math.exp(-Math.pow((t - 0.72) / 0.14, 2));
        fold = (0.022 + 0.052 * bunch) * Math.sin(t * 28 + Math.cos(a * 2 + t * 5.0) * 1.4);
        const seam = Math.exp(-Math.pow(a - Math.PI * 1.5, 2) / 0.06) * -0.020;
        fold += seam;
      } else if (style === 'shadow') {
        fold = 0.022 * Math.sin(t * 24 + a * 2) + 0.010 * Math.cos(t * 40 - a);
      } else {
        fold = 0.010 * Math.cos(t * 16) + 0.007 * Math.cos(a * 4);
      }
      // Smoothly taper folds to zero at the distal wrist cap so it mates cleanly inside the double-wall cuff.
      const endSmooth = 1 - THREE.MathUtils.smoothstep(f, 0.82, 1.0);
      fold *= endSmooth;
      const x = ca * rx * (1 + fold) - mirror * 0.0055 * Math.sin(t * Math.PI) * endSmooth;
      const z = sa * rz * (1 + fold * 0.85);
      ring.push([x, t, z]);
    }
    rings.push(ring);
  }
  return loftRings(rings, { capStart: true, capEnd: true });
}

// Curved closed beveled armor plate (scale/shield) with zero open edges, built around a local frame.
function buildCurvedScalePlate({
  rX = 0.038,
  rZ = 0.029,
  height = 0.016,
  halfArc = 1.25,
  thick = 0.0038,
  uSteps = 12,
  vSteps = 4,
}) {
  const outer = [];
  const inner = [];
  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    const y = (v - 0.5) * height;
    const taper = 0.88 + 0.12 * Math.sin(v * Math.PI);
    const rowOut = [];
    const rowIn = [];
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const ang = Math.PI * 0.5 + (u * 2 - 1) * halfArc * taper;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const edge = Math.min(u, 1 - u, v, 1 - v);
      const bevel = THREE.MathUtils.smoothstep(edge, 0, 0.22);
      const hOut = thick * (0.25 + 0.75 * bevel);
      const yArch = Math.cos((u * 2 - 1) * Math.PI * 0.5) * height * 0.14;
      rowOut.push([ca * (rX + hOut), y + yArch, sa * (rZ + hOut)]);
      rowIn.push([ca * (rX - 0.0024), y + yArch, sa * (rZ - 0.0024)]);
    }
    outer.push(rowOut);
    inner.push(rowIn);
  }
  // Stitch outer, inner, and 4 rim walls with outward normals.
  const stride = uSteps + 1;
  const gridCount = stride * (vSteps + 1);
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let iv = 0; iv <= vSteps; iv++) {
    for (let iu = 0; iu <= uSteps; iu++) {
      const p = outer[iv][iu];
      positions.push(p[0], p[1], p[2]);
      uvs.push(iu / uSteps, iv / vSteps);
    }
  }
  for (let iv = 0; iv <= vSteps; iv++) {
    for (let iu = 0; iu <= uSteps; iu++) {
      const p = inner[iv][iu];
      positions.push(p[0], p[1], p[2]);
      uvs.push(iu / uSteps, iv / vSteps);
    }
  }
  // Note: u sweeps +ang from right (-X) to left (+X)? At ang = PI/2 + (2u-1)*halfArc, cos(ang) decreases as u increases (-X),
  // v increases (+Y). So d/du = -X, d/dv = +Y => (d/dv) x (d/du) = (+Y) x (-X) = +Z (outward dorsal!).
  const pushTri = (a, b, c) => indices.push(a, c, b);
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

// Dynamic Watertight Cubic-Bézier Wrist Bridge:
// Connects deep inside the forearm sleeve (u=0) smoothly across the carpal joint to inside the palm heel (u=1).
// Pre-allocates geometry buffers and deforms in-place on updateSleeve() with ZERO open edges and ZERO per-frame GC.
function createDynamicWristBridge({
  material,
  mirror = 1,
  rings = 14,
  segs = 22,
  surfaceMode = 'neoprene',
  rArmX = 0.0365,
  rArmZ = 0.0298,
  rMidX = 0.0338,
  rMidZ = 0.0235,
  rPalmX = 0.0352,
  rPalmZ = 0.0192,
  armLen = 0.072,
  palmLen = 0.022,
}) {
  // Vertex layout: rings * segs ring vertices + 2 cap center vertices (startCapIdx, endCapIdx).
  const ringVertCount = rings * segs;
  const startCapIdx = ringVertCount;
  const endCapIdx = ringVertCount + 1;
  const totalVerts = ringVertCount + 2;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = [];

  for (let r = 0; r < rings; r++) {
    const v = r / (rings - 1);
    for (let s = 0; s < segs; s++) {
      const idx = r * segs + s;
      uvs[idx * 2] = s / segs;
      uvs[idx * 2 + 1] = v;
    }
  }
  uvs[startCapIdx * 2] = 0.5; uvs[startCapIdx * 2 + 1] = 0;
  uvs[endCapIdx * 2] = 0.5; uvs[endCapIdx * 2 + 1] = 1;

  for (let r = 0; r < rings - 1; r++) {
    const rowA = r * segs;
    const rowB = (r + 1) * segs;
    for (let s = 0; s < segs; s++) {
      const ns = (s + 1) % segs;
      const a0 = rowA + s;
      const a1 = rowA + ns;
      const b0 = rowB + s;
      const b1 = rowB + ns;
      // Verified outward winding in right-handed (S, T, D) basis: (b0 - a0) x (a1 - a0) = (+T) x (+D) = +S (outward).
      indices.push(a0, b0, a1, a1, b0, b1);
    }
  }
  // Start cap (r = 0, outward normal = -T)
  for (let s = 0; s < segs; s++) {
    const ns = (s + 1) % segs;
    indices.push(startCapIdx, s, ns);
  }
  // End cap (r = rings - 1, outward normal = +T)
  const lastRow = (rings - 1) * segs;
  for (let s = 0; s < segs; s++) {
    const ns = (s + 1) % segs;
    indices.push(endCapIdx, lastRow + ns, lastRow + s);
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'WristBridge';
  mesh.frustumCulled = false;

  // Scratch vectors (zero GC during animation).
  const b0 = new THREE.Vector3();
  const b1 = new THREE.Vector3();
  const b2 = new THREE.Vector3();
  const b3 = new THREE.Vector3();
  const center = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const dorsal = new THREE.Vector3();
  const side = new THREE.Vector3();
  const prevDorsal = new THREE.Vector3();
  const armDorsal = new THREE.Vector3(0, 0, 1);
  const rawDorsal = new THREE.Vector3();
  const frameCenters = Array.from({ length: rings }, () => new THREE.Vector3());
  const frameTangents = Array.from({ length: rings }, () => new THREE.Vector3());
  const frameDorsals = Array.from({ length: rings }, () => new THREE.Vector3());
  const frameSides = Array.from({ length: rings }, () => new THREE.Vector3());

  function evalBezier(u, outPos, outTan) {
    const omt = 1 - u;
    const omt2 = omt * omt;
    const u2 = u * u;
    outPos
      .copy(b0).multiplyScalar(omt2 * omt)
      .addScaledVector(b1, 3 * omt2 * u)
      .addScaledVector(b2, 3 * omt * u2)
      .addScaledVector(b3, u2 * u);

    outTan
      .copy(b1).sub(b0).multiplyScalar(3 * omt2)
      .addScaledVector(b2, 6 * omt * u).addScaledVector(b1, -6 * omt * u)
      .addScaledVector(b3, 3 * u2).addScaledVector(b2, -3 * u2);
    if (outTan.lengthSq() < 1e-10) outTan.set(0, 1, 0);
    else outTan.normalize();
  }

  function update(handYLocal, handZLocal, width = 1, bendAngle = 0) {
    const w = width || 1;
    const la = armLen * w;
    const lh = palmLen * w;
    // Slight convex volume boost at steeper bends prevents carpal flattening on extreme reloads.
    const bendBoost = 1 + Math.min(0.14, bendAngle * 0.10);

    b0.set(0, -la, 0);
    b1.set(0, -la * 0.22, 0);
    b2.copy(handYLocal).multiplyScalar(lh * 0.16);
    b3.copy(handYLocal).multiplyScalar(lh);

    prevDorsal.copy(armDorsal);

    for (let r = 0; r < rings; r++) {
      const u = r / (rings - 1);
      evalBezier(u, center, tangent);

      // Blend dorsal direction smoothly from forearm (0,0,1) to hand dorsal (handZLocal).
      const blend = u * u * (3 - 2 * u);
      rawDorsal.copy(armDorsal).lerp(handZLocal, blend);
      dorsal.copy(rawDorsal).addScaledVector(tangent, -rawDorsal.dot(tangent));
      if (dorsal.lengthSq() < 1e-5) {
        dorsal.copy(prevDorsal).addScaledVector(tangent, -prevDorsal.dot(tangent));
        if (dorsal.lengthSq() < 1e-5) dorsal.set(0, 0, 1);
      }
      dorsal.normalize();
      // Keep continuity with previous ring to prevent 180-deg flip.
      if (dorsal.dot(prevDorsal) < 0) dorsal.negate();
      prevDorsal.copy(dorsal);

      side.crossVectors(tangent, dorsal).normalize();
      // Re-orthogonalize dorsal for exact orthonormal frame.
      dorsal.crossVectors(side, tangent).normalize();

      frameCenters[r].copy(center);
      frameTangents[r].copy(tangent);
      frameDorsals[r].copy(dorsal);
      frameSides[r].copy(side);

      // Anatomical radial profile from forearm -> carpal neck -> palm heel.
      let rx, rz;
      if (u < 0.62) {
        const k = u / 0.62;
        const ke = k * k * (3 - 2 * k);
        rx = THREE.MathUtils.lerp(rArmX, rMidX, ke) * w;
        rz = THREE.MathUtils.lerp(rArmZ, rMidZ, ke) * w * bendBoost;
      } else {
        const k = (u - 0.62) / 0.38;
        const ke = k * k * (3 - 2 * k);
        rx = THREE.MathUtils.lerp(rMidX, rPalmX, ke) * w;
        rz = THREE.MathUtils.lerp(rMidZ, rPalmZ, ke) * w * THREE.MathUtils.lerp(bendBoost, 1.0, ke);
      }

      // Fade sculpted surface features cleanly at ends (u=0 and u=1).
      const env = Math.sin(THREE.MathUtils.clamp((u - 0.08) / 0.84, 0, 1) * Math.PI);

      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const caCanon = ca * mirror; // +1 = radial (thumb side), -1 = ulnar (pinky side)

        // Superellipse shaping matching palm & forearm cross-sections.
        const ex = Math.sign(ca) * Math.pow(Math.abs(ca), 0.88);
        const ez = Math.sign(sa) * Math.pow(Math.abs(sa), 0.90);

        let dr = 0;
        let dzExtra = 0;

        // Subtle anatomical ulnar styloid bone prominence on outer dorsal wrist (-X canonical, dorsal).
        if (caCanon < -0.35 && sa > 0.05) {
          const wy = Math.exp(-Math.pow((u - 0.68) / 0.14, 2));
          dr += 0.0022 * w * wy * Math.abs(caCanon) * sa;
        }

        // Subtle volar flexor tendon pair near center palm side (sa < -0.45).
        if (sa < -0.45 && (surfaceMode === 'skin' || surfaceMode === 'neoprene' || surfaceMode === 'wrap')) {
          const wy = Math.exp(-Math.pow((u - 0.60) / 0.24, 2));
          const tend = Math.exp(-Math.pow((caCanon - 0.14) / 0.14, 2)) + 0.85 * Math.exp(-Math.pow((caCanon + 0.14) / 0.14, 2));
          dzExtra -= (surfaceMode === 'skin' ? 0.0014 : 0.0008) * w * wy * tend * (-sa);
        }

        if (surfaceMode === 'bellows') {
          // 6 crisp CNC mechanical bellows corrugations across the flexible mid-wrist zone!
          const bEnv = Math.sin(THREE.MathUtils.clamp((u - 0.16) / 0.72, 0, 1) * Math.PI);
          const wave = Math.sin(u * Math.PI * 12);
          dr += (0.0023 * wave + 0.0005 * Math.cos(a * 4)) * w * bEnv;
        } else if (surfaceMode === 'wrap') {
          // Multi-turn diagonal overlapping athletic/tactical compression bandage ridges.
          const spiral = Math.sin(u * Math.PI * 10 + a * mirror * 1.0);
          dr += (0.0014 * (0.5 + 0.5 * spiral) + 0.0005 * Math.cos(u * Math.PI * 20)) * w * env;
        } else if (surfaceMode === 'neoprene') {
          // Fine anatomical knit ribs + flexion creases.
          const rib = Math.sin(u * Math.PI * 14) * 0.00075;
          const dorsalCrease = sa > 0.2 ? Math.cos(u * Math.PI * 8) * 0.0005 : 0;
          dr += (rib + dorsalCrease) * w * env;
        } else if (surfaceMode === 'knit') {
          const rib = Math.cos(a * 14) * 0.00045 + Math.sin(u * Math.PI * 10) * 0.0006;
          dr += rib * w * env;
        } else if (surfaceMode === 'carbonCore') {
          // Sleek pressurized inner exo-sleeve with subtle structural ribs.
          dr += (0.0009 * Math.sin(u * Math.PI * 8) + 0.0004 * Math.cos(a * 6)) * w * env;
        }

        const localX = ex * (rx + dr);
        const localZ = ez * (rz + dr * 0.85) + dzExtra;

        const vi = (r * segs + s) * 3;
        positions[vi]     = center.x + side.x * localX + dorsal.x * localZ;
        positions[vi + 1] = center.y + side.y * localX + dorsal.y * localZ;
        positions[vi + 2] = center.z + side.z * localX + dorsal.z * localZ;
      }
    }

    // Cap center vertices at B0 and B3.
    positions[startCapIdx * 3]     = b0.x;
    positions[startCapIdx * 3 + 1] = b0.y;
    positions[startCapIdx * 3 + 2] = b0.z;
    positions[endCapIdx * 3]       = b3.x;
    positions[endCapIdx * 3 + 1]   = b3.y;
    positions[endCapIdx * 3 + 2]   = b3.z;

    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
  }

  // Initialize immediately in neutral straight pose so static geometry audits pass before first updateSleeve().
  update(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), 1, 0);

  return {
    mesh,
    update,
    sampleFrame(ringIdx, outPos, outQuat) {
      const i = THREE.MathUtils.clamp(ringIdx, 0, rings - 1);
      outPos.copy(frameCenters[i]);
      const m = new THREE.Matrix4().makeBasis(frameSides[i], frameTangents[i], frameDorsals[i]);
      outQuat.setFromRotationMatrix(m);
    },
    frameCenters,
    frameTangents,
    frameDorsals,
    frameSides,
  };
}

// Build a CNC tactical wristwatch (left wrist on T2) in isotropic 1:1 meters (zero distortion!).
function buildTacticalWatch(pal, mirror) {
  const g = new THREE.Group();
  g.name = 'TacticalChronoWatch';

  // Merge metallic housing + bezel + crown into a single CNC body mesh (saves 2 draw calls!).
  const caseGeo = new THREE.CylinderGeometry(0.0175, 0.0188, 0.0082, 8);
  caseGeo.rotateX(Math.PI * 0.5);
  const bezelGeo = new THREE.TorusGeometry(0.0155, 0.0020, 6, 14);
  bezelGeo.translate(0, 0, 0.0038);
  const crownGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0046, 8);
  crownGeo.rotateZ(Math.PI * 0.5);
  crownGeo.translate(0.0195 * mirror, 0, 0.0005);
  g.add(new THREE.Mesh(mergeStaticGeos([caseGeo, bezelGeo, crownGeo]), pal.armor));

  // Recessed sapphire dark-blue dial.
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0138, 0.0014, 14), pal.watchDial);
  dial.rotation.x = Math.PI * 0.5;
  dial.position.z = 0.0039;
  g.add(dial);

  // Restrained glowing tactical hands (merged core pair for minimal mesh count).
  const handA = new THREE.CylinderGeometry(0.0008, 0.0008, 0.0092, 6);
  handA.rotateZ(-0.92);
  handA.translate(0.0036, 0.0030, 0.0052);
  const handB = new THREE.CylinderGeometry(0.0007, 0.0007, 0.0080, 6);
  handB.rotateZ(0.62);
  handB.translate(-0.0024, 0.0042, 0.0052);
  g.add(new THREE.Mesh(mergeStaticGeos([handA, handB]), pal.accentCore));

  return g;
}

// Build a clean isotropic CNC tactical strap buckle + pull-tab fastener (solid, curved flush to strap, zero floating torus gap!).
function buildFastenerBuckle(pal, mirror) {
  const g = new THREE.Group();
  g.name = 'WristBuckleAssembly';

  // Curved titanium buckle frame sitting crisply proud of cinchStrap (rOuter=0.0450, zOuter=0.0374).
  const housing = buildCurvedScalePlate({
    rX: 0.0456, rZ: 0.0378, height: 0.017, halfArc: 0.32, thick: 0.0034, uSteps: 8, vSteps: 3,
  });
  const barGeo = new THREE.CylinderGeometry(0.0019, 0.0019, 0.0155, 8);
  barGeo.translate(0.0068 * mirror, 0, 0.0402);
  g.add(new THREE.Mesh(mergeStaticGeos([housing, barGeo]), pal.trim));

  // Textured leather pull tab sitting cleanly alongside the buckle.
  const tab = new THREE.Mesh(
    buildCurvedScalePlate({
      rX: 0.0458, rZ: 0.0380, height: 0.012, halfArc: 0.24, thick: 0.0028, uSteps: 6, vSteps: 3,
    }),
    pal.strap || pal.cuff,
  );
  tab.rotation.y = -0.26 * mirror;
  g.add(tab);
  return g;
}

// Attach a tailored, watertight palm-heel cuff collar onto hand.root (eliminates the old 7-11mm hollow wristRing gap!).
function addPalmHeelCollar(root, pal, demoId, style, mirror) {
  // Matches PALM_SECTIONS[0..2] (y = -0.058.. -0.036, rx ~ 0.0315..0.036, rz ~ 0.0175..0.0205) tightly!
  const mat = style === 'luminous'
    ? pal.cuff
    : style === 'shadow'
      ? (demoId === 's2' ? pal.back : pal.cuff)
      : (demoId === 't3' ? pal.back : pal.strap);

  const collar = new THREE.Mesh(
    buildThickCuff({
      rTop: 0.0360,
      rBot: 0.0332,
      height: demoId === 's2' ? 0.012 : 0.016,
      flat: 0.64,
      wall: 0.0030,
      ridge: 0.0012,
      segs: 18,
      tuckInner: 0.0022,
      stitchFreq: style === 'tactical' || demoId === 's2' ? 14 : 0,
    }),
    mat,
  );
  collar.name = 'PalmHeelCollar';
  collar.position.set(0.0012 * mirror, demoId === 's2' ? -0.044 : -0.049, -0.0005);
  root.add(collar);

  if (demoId === 's2' || demoId === 's3') {
    const trim = new THREE.Mesh(
      buildThickCuff({
        rTop: 0.0380,
        rBot: 0.0366,
        height: 0.0056,
        flat: 0.69,
        wall: 0.0022,
        ridge: 0.0008,
        segs: 18,
        tuckInner: 0.0016,
      }),
      pal.trim,
    );
    trim.name = 'PalmHeelTrim';
    trim.position.set(0.0012 * mirror, demoId === 's2' ? -0.0405 : -0.0420, -0.0005);
    root.add(trim);
  }
}

// Legacy pre-fix forearm & open wrist-ring fixture kept solely inside the Look-Dev Studio
// so Before/After split comparisons and gate sensitivity tests remain reproducible.
function buildLegacyOpenForearmGeometry(style, mirror = 1) {
  const segs = 24;
  const rows = 20;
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
      } else if (style === 'shadow') {
        fold = 0.024 * Math.sin(t * 24 + a * 2) + 0.012 * Math.cos(t * 42 - a);
      } else {
        fold = 0.012 * Math.cos(t * 16) + 0.008 * Math.cos(a * 4);
      }
      ring.push([ca * rx * (1 + fold) - mirror * 0.006 * Math.sin(t * Math.PI), t, sa * rz * (1 + fold * 0.85)]);
    }
    rings.push(ring);
  }
  return loftRings(rings, { capStart: true, capEnd: false });
}

function buildLegacyOpenStrap(rTop, rBot, height, flat = 0.82, ridge = 0.0012) {
  const segs = 24;
  const rows = [[-0.50, 0.96], [-0.38, 1.02], [-0.18, 1.00], [0.00, 1.00 + ridge / rTop], [0.18, 1.00], [0.38, 1.02], [0.50, 0.96]];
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

function stripProductionPalmCollars(root) {
  const toRemove = root.children.filter(
    (c) => c.isMesh && (c.name === 'PalmHeelCollar' || c.name === 'PalmHeelTrim' || (!c.name && Math.abs(c.position.y + 0.049) < 0.003)),
  );
  for (const old of toRemove) {
    root.remove(old);
    disposeObject3D(old);
  }
}

function buildLegacyHollowBaseline({
  side = 'right',
  style = 'shadow',
  clock = { value: 0 },
  sleeveParent = null,
  extendForearm = false,
}) {
  const base = createArticulatedHand({ side, style, clock, sleeveParent, extendForearm });
  const mirror = side === 'right' ? -1 : 1;
  const label = side === 'right' ? 'Right' : 'Left';
  const pal = makeDemoPalette(style, clock);

  // Restore pre-fix inward palm caps so the legacy baseline reproduces the original hollow wrist opening faithfully.
  const palmMesh = base.root.getObjectByName(`${label}Palm`);
  if (palmMesh?.geometry?.getIndex()) {
    const idx = palmMesh.geometry.getIndex();
    const sideTris = 12 * 28 * 2;
    for (let t = sideTris; t < idx.count / 3; t++) {
      const b = idx.getX(t * 3 + 1), c = idx.getX(t * 3 + 2);
      idx.setX(t * 3 + 1, c);
      idx.setX(t * 3 + 2, b);
    }
    idx.needsUpdate = true;
    palmMesh.geometry.computeVertexNormals();
  }

  stripProductionPalmCollars(base.root);
  const legacyRing = new THREE.Mesh(buildLegacyOpenStrap(0.036, 0.038, 0.024, 0.74, 0.0016), pal.cuff);
  legacyRing.position.set(0, -0.049, 0);
  base.root.add(legacyRing);

  const sleeveGroup = base.sleeve;
  while (sleeveGroup.children.length > 0) {
    const child = sleeveGroup.children[0];
    sleeveGroup.remove(child);
    disposeObject3D(child);
  }

  const armMesh = new THREE.Mesh(buildLegacyOpenForearmGeometry(style, mirror), pal.sleeve);
  sleeveGroup.add(armMesh);
  if (extendForearm) {
    const extGeo = new THREE.CylinderGeometry(0.053, 0.066, 0.72, 20, 1, false);
    extGeo.scale(1.0, 1.0, 0.86);
    extGeo.translate(0, -0.34, 0);
    sleeveGroup.add(new THREE.Mesh(extGeo, pal.sleeve));
  }
  const cuffBase = new THREE.Mesh(buildLegacyOpenStrap(0.0375, 0.0435, 0.145, 0.82, 0.0014), pal.cuff);
  cuffBase.position.set(0, 0.90, 0);
  sleeveGroup.add(cuffBase);

  const axisVec = new THREE.Vector3();
  const elbowPos = new THREE.Vector3();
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
    const width = base.root.parent?.scale.x ?? 1;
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

  return { ...base, updateSleeve, demoId: 'baseline' };
}

const INTEGRATED_WINNERS = Object.freeze({
  tactical: 't3',
  luminous: 'l1',
  shadow: 's3',
});

export function createHandDemoBuilder(demoId = 'baseline') {
  if (!demoId || demoId === 'baseline') return buildLegacyHollowBaseline;

  return function buildDemoHand({
    side = 'right',
    style = 'shadow',
    clock = { value: 0 },
    sleeveParent = null,
    extendForearm = false,
  }) {
    // Delegate selected winners (T3, L1, S3) directly to production createArticulatedHand so zero drift exists!
    if (INTEGRATED_WINNERS[style] === demoId) {
      return createArticulatedHand({ side, style, clock, sleeveParent, extendForearm });
    }

    const base = createArticulatedHand({ side, style, clock, sleeveParent, extendForearm });
    const mirror = side === 'right' ? -1 : 1;
    const label = side === 'right' ? 'Right' : 'Left';
    const pal = makeDemoPalette(style, clock);

    // 1. Remove production palm-heel collar(s) before mounting the alternate demo variant's collar.
    stripProductionPalmCollars(base.root);
    addPalmHeelCollar(base.root, pal, demoId, style, mirror);

    // 2. Rebuild hand.sleeve with capped forearm + isotropic WristAnchor + continuous dynamic WristBridge + thick double-wall cuffs!
    const sleeveGroup = base.sleeve;
    while (sleeveGroup.children.length > 0) {
      const child = sleeveGroup.children[0];
      sleeveGroup.remove(child);
      disposeObject3D(child);
    }

    const ySleeveEnd = 0.875;
    const sleeveParts = [buildCappedForearmGeometry(style, mirror, ySleeveEnd)];
    if (extendForearm) {
      const extGeo = new THREE.CylinderGeometry(0.053, 0.066, 0.72, 14, 1, false);
      extGeo.scale(1.0, 1.0, 0.86);
      extGeo.translate(0, -0.34, 0);
      sleeveParts.push(extGeo);
    }
    const armMesh = new THREE.Mesh(
      sleeveParts.length > 1 ? mergeStaticGeos(sleeveParts) : sleeveParts[0],
      pal.sleeve,
    );
    armMesh.name = `${label}ForearmSleeve`;
    sleeveGroup.add(armMesh);

    // Isotropic wrist assembly mounted at sleeve local (0, 1, 0) === exact wristPosInRig!
    // Scaled dynamically to (1/width, 1/len, 1/width) so every wrist component is in true 1:1 meters (zero Y-squash!).
    const wristAnchor = new THREE.Group();
    wristAnchor.name = `${label}WristAssembly`;
    wristAnchor.position.set(0, 1, 0);
    sleeveGroup.add(wristAnchor);

    // Choose bridge surface & material by style + demo variant.
    let bridgeMat = pal.neoprene || pal.innerCore;
    let surfaceMode = 'neoprene';
    let rMidX = 0.0338;
    let rMidZ = 0.0238;
    let armLen = 0.074;
    let palmLen = 0.022;

    if (demoId === 't1') {
      bridgeMat = pal.neoprene;
      surfaceMode = 'neoprene';
      rMidX = 0.0340; rMidZ = 0.0242;
    } else if (demoId === 't2') {
      bridgeMat = pal.innerCore;
      surfaceMode = 'knit';
      rMidX = 0.0344; rMidZ = 0.0246;
    } else if (demoId === 't3') {
      bridgeMat = pal.neoprene;
      surfaceMode = 'neoprene';
      rMidX = 0.0326; rMidZ = 0.0224;
    } else if (demoId === 'l1') {
      bridgeMat = pal.bellows;
      surfaceMode = 'bellows';
      rMidX = 0.0342; rMidZ = 0.0248;
      armLen = 0.078;
    } else if (demoId === 'l2') {
      bridgeMat = pal.innerCore;
      surfaceMode = 'carbonCore';
      rMidX = 0.0332; rMidZ = 0.0234;
      armLen = 0.076;
    } else if (demoId === 'l3') {
      bridgeMat = pal.innerCore;
      surfaceMode = 'carbonCore';
      rMidX = 0.0336; rMidZ = 0.0238;
      armLen = 0.078;
    } else if (demoId === 's1') {
      bridgeMat = pal.wrap;
      surfaceMode = 'wrap';
      rMidX = 0.0344; rMidZ = 0.0244;
    } else if (demoId === 's2') {
      bridgeMat = pal.skin;
      surfaceMode = 'skin';
      rMidX = 0.0322; rMidZ = 0.0218;
      palmLen = 0.024;
    } else if (demoId === 's3') {
      bridgeMat = pal.innerCore;
      surfaceMode = 'neoprene';
      rMidX = 0.0338; rMidZ = 0.0240;
    }

    const bridge = createDynamicWristBridge({
      material: bridgeMat,
      mirror,
      rings: 12,
      segs: 18,
      surfaceMode,
      rArmX: 0.0368,
      rArmZ: 0.0300,
      rMidX,
      rMidZ,
      rPalmX: 0.0352,
      rPalmZ: 0.0196,
      armLen,
      palmLen,
    });
    wristAnchor.add(bridge.mesh);

    // Hardware sub-group scaled uniformly by hand width (so 1.21x rifle hands scale wrist hardware proportionally without Y-squashing!).
    const hwGroup = new THREE.Group();
    hwGroup.name = `${label}CuffHardware`;
    wristAnchor.add(hwGroup);

    // Dynamic articulated accessories updated per frame along the live wrist Bézier curve.
    const dynamicTrackers = [];

    if (demoId === 't1') {
      // T1: Double-wall rolled tactical BDU cuff + angled Velcro cinch strap + 1:1 titanium D-ring buckle.
      const rolledCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0392, rBot: 0.0445, height: 0.062, flat: 0.82,
          wall: 0.0046, ridge: 0.0014, segs: 18, stitchFreq: 16,
        }),
        pal.cuff,
      );
      rolledCuff.position.set(0, -0.060, 0);
      hwGroup.add(rolledCuff);

      const cinchStrap = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0418, rBot: 0.0426, height: 0.020, flat: 0.83,
          wall: 0.0032, ridge: 0.0014, segs: 18,
        }),
        pal.strap,
      );
      cinchStrap.position.set(0, -0.044, 0);
      hwGroup.add(cinchStrap);

      const buckle = buildFastenerBuckle(pal, mirror);
      buckle.position.set(0, -0.044, 0);
      hwGroup.add(buckle);

      if (side === 'left') {
        addGlowTube(hwGroup, [-0.008 * mirror, -0.044, 0.0402], [0.003 * mirror, -0.044, 0.0402], 0.0012, 0.0028, pal.accentCore, pal.accentAura, 6);
      }
    } else if (demoId === 't2') {
      // T2: Hardcore spec-ops — rolled cuff + articulated rubber bumper collar + CNC tactical chrono watch (left).
      const rolledCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0398, rBot: 0.0450, height: 0.060, flat: 0.82,
          wall: 0.0048, ridge: 0.0016, segs: 18, stitchFreq: 12,
        }),
        pal.cuff,
      );
      rolledCuff.position.set(0, -0.064, 0);
      hwGroup.add(rolledCuff);

      const band = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0384, rBot: 0.0392, height: 0.022, flat: 0.81,
          wall: 0.0030, ridge: 0.0010, segs: 18,
        }),
        pal.strap,
      );
      band.position.set(0, -0.034, 0);
      hwGroup.add(band);

      if (side === 'left') {
        const watch = buildTacticalWatch(pal, mirror);
        watch.position.set(0.004 * mirror, -0.034, 0.0358);
        watch.rotation.y = 0.14 * mirror;
        hwGroup.add(watch);
      } else {
        const bumper = new THREE.Mesh(
          buildCurvedScalePlate({ rX: 0.0375, rZ: 0.0295, height: 0.024, halfArc: 1.05, thick: 0.0042, uSteps: 8, vSteps: 3 }),
          pal.armor,
        );
        bumper.position.set(0, -0.034, 0);
        hwGroup.add(bumper);
      }

      const flexGuard = new THREE.Mesh(
        buildCurvedScalePlate({ rX: 0.0358, rZ: 0.0268, height: 0.015, halfArc: 0.95, thick: 0.0032, uSteps: 8, vSteps: 3 }),
        pal.joint,
      );
      flexGuard.name = 'ArticulatedBumperCollar';
      wristAnchor.add(flexGuard);
      dynamicTrackers.push({ type: 'ring', mesh: flexGuard, ringIdx: 7 });
    } else if (demoId === 't3') {
      // T3: Lightweight CQB — tapered low-profile cuff + twin crossed cinch straps (merged) + CNC micro-clasp.
      const lowCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0376, rBot: 0.0432, height: 0.056, flat: 0.81,
          wall: 0.0038, ridge: 0.0010, segs: 18, stitchFreq: 18,
        }),
        pal.cuff,
      );
      lowCuff.position.set(0, -0.062, 0);
      hwGroup.add(lowCuff);

      const bandGeos = [-0.18, 0.18].map((tilt) => {
        const g = buildThickCuff({
          rTop: 0.0380, rBot: 0.0384, height: 0.011, flat: 0.81,
          wall: 0.0028, ridge: 0.0008, segs: 16,
        });
        g.rotateZ(tilt * mirror);
        g.translate(0, -0.038, 0);
        return g;
      });
      hwGroup.add(new THREE.Mesh(mergeStaticGeos(bandGeos), pal.strap));

      const microClasp = new THREE.Mesh(
        buildCurvedScalePlate({ rX: 0.0414, rZ: 0.0336, height: 0.013, halfArc: 0.42, thick: 0.0030, uSteps: 8, vSteps: 3 }),
        pal.trim,
      );
      microClasp.position.set(0, -0.038, 0);
      hwGroup.add(microClasp);
    } else if (demoId === 'l1') {
      // L1: Precision CNC Bellows + Ceramic Exo-Cuff + Dual Titanium Gimbal Pivot Pins!
      const forearmShell = new THREE.Mesh(
        buildCurvedScalePlate({ rX: 0.043, rZ: 0.036, height: 0.115, halfArc: 1.55, thick: 0.0046, uSteps: 10, vSteps: 4 }),
        pal.armor,
      );
      forearmShell.position.set(0, -0.108, 0);
      hwGroup.add(forearmShell);

      const lockCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0398, rBot: 0.0436, height: 0.034, flat: 0.83,
          wall: 0.0044, ridge: 0.0018, segs: 18,
        }),
        pal.cuff,
      );
      lockCuff.position.set(0, -0.056, 0);
      hwGroup.add(lockCuff);

      const trimCollar = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0402, rBot: 0.0414, height: 0.011, flat: 0.83,
          wall: 0.0032, ridge: 0.0014, segs: 18,
        }),
        pal.trim,
      );
      trimCollar.position.set(0, -0.039, 0);
      hwGroup.add(trimCollar);

      // Dual CNC gimbal pivot lugs merged into a single ring-tracked pair (saves 2 meshes + stays aligned!).
      const lugL = new THREE.CylinderGeometry(0.0072, 0.0078, 0.0062, 10);
      lugL.rotateZ(Math.PI * 0.5);
      lugL.translate(-0.0355, 0, 0);
      const lugR = new THREE.CylinderGeometry(0.0072, 0.0078, 0.0062, 10);
      lugR.rotateZ(Math.PI * 0.5);
      lugR.translate(0.0355, 0, 0);
      const gimbalPair = new THREE.Mesh(mergeStaticGeos([lugL, lugR]), pal.trim);
      gimbalPair.name = 'GimbalPivotPair';
      wristAnchor.add(gimbalPair);
      dynamicTrackers.push({ type: 'ring', mesh: gimbalPair, ringIdx: 7 });

      addGlowTube(hwGroup, [-0.013 * mirror, -0.039, 0.0362], [0.013 * mirror, -0.039, 0.0362], 0.0013, 0.0032, pal.accentCore, pal.accentAura, 6);
      if (side === 'left') {
        const holoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.046), pal.wristHolo);
        holoPlane.position.set(-0.036, -0.055, 0.046);
        holoPlane.rotation.set(-0.14, -0.58, -0.05);
        holoPlane.renderOrder = 5;
        hwGroup.add(holoPlane);
      }
    } else if (demoId === 'l2') {
      // L2: Articulated Ceramic Scale Plates dynamically riding along the continuous wrist Bézier curve!
      const baseCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0395, rBot: 0.0445, height: 0.052, flat: 0.83,
          wall: 0.0042, ridge: 0.0014, segs: 18,
        }),
        pal.cuff,
      );
      baseCuff.position.set(0, -0.068, 0);
      hwGroup.add(baseCuff);

      const scaleConfigs = [
        { ringIdx: 3, rX: 0.0366, rZ: 0.0312, h: 0.017, arc: 1.06, mat: pal.armor },
        { ringIdx: 6, rX: 0.0348, rZ: 0.0274, h: 0.015, arc: 1.00, mat: pal.back },
        { ringIdx: 9, rX: 0.0352, rZ: 0.0244, h: 0.013, arc: 0.94, mat: pal.armor },
      ];
      for (const sc of scaleConfigs) {
        const plate = new THREE.Mesh(
          buildCurvedScalePlate({ rX: sc.rX, rZ: sc.rZ, height: sc.h, halfArc: sc.arc, thick: 0.0038, uSteps: 10, vSteps: 3 }),
          sc.mat,
        );
        plate.name = 'ArticulatedCeramicScale';
        wristAnchor.add(plate);
        dynamicTrackers.push({ type: 'ring', mesh: plate, ringIdx: sc.ringIdx });
      }

      addGlowTube(hwGroup, [-0.010 * mirror, -0.045, 0.0362], [0.010 * mirror, -0.045, 0.0362], 0.0013, 0.0030, pal.accentCore, pal.accentAura, 6);
    } else if (demoId === 'l3') {
      // L3: Dual Articulating Hydraulic Piston Exo-Wrist!
      const baseCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0405, rBot: 0.0455, height: 0.058, flat: 0.83,
          wall: 0.0046, ridge: 0.0018, segs: 18,
        }),
        pal.cuff,
      );
      baseCuff.position.set(0, -0.070, 0);
      hwGroup.add(baseCuff);

      const lockRing = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0410, rBot: 0.0422, height: 0.012, flat: 0.84,
          wall: 0.0032, ridge: 0.0014, segs: 18,
        }),
        pal.trim,
      );
      lockRing.position.set(0, -0.045, 0);
      hwGroup.add(lockRing);

      // Two articulating piston assemblies (dorsal-radial & dorsal-ulnar) sitting cleanly proud above the dorsal wrist!
      for (const ang of [Math.PI * 0.36, Math.PI * 0.64]) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0046, 1, 8), pal.joint);
        barrel.name = 'HydraulicBarrel';
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 1, 6), pal.trim);
        rod.name = 'HydraulicRod';
        wristAnchor.add(barrel, rod);
        dynamicTrackers.push({ type: 'piston', barrel, rod, ang });
      }

      const indicator = new THREE.Mesh(new THREE.CapsuleGeometry(0.0014, 0.022, 4, 8), pal.accentCore);
      indicator.rotation.z = Math.PI * 0.5;
      indicator.position.set(0, -0.045, 0.0385);
      hwGroup.add(indicator);
    } else if (demoId === 's1') {
      // S1: Tactical Compression Wrap + Double-Wall Dark Sleeve + CNC Crimson-Copper Clasp!
      const darkCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0394, rBot: 0.0448, height: 0.058, flat: 0.82,
          wall: 0.0044, ridge: 0.0015, segs: 18,
        }),
        pal.cuff,
      );
      darkCuff.position.set(0, -0.066, 0);
      hwGroup.add(darkCuff);

      const wrapAnchor = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0386, rBot: 0.0402, height: 0.018, flat: 0.82,
          wall: 0.0032, ridge: 0.0012, segs: 18,
        }),
        pal.armor,
      );
      wrapAnchor.position.set(0, -0.042, 0);
      hwGroup.add(wrapAnchor);

      const clasp = new THREE.Mesh(
        buildCurvedScalePlate({ rX: 0.0432, rZ: 0.0358, height: 0.015, halfArc: 0.44, thick: 0.0032, uSteps: 8, vSteps: 3 }),
        pal.trim,
      );
      clasp.position.set(0, -0.042, 0);
      hwGroup.add(clasp);

      addGlowTube(hwGroup, [-0.009 * mirror, -0.042, 0.0398], [0.009 * mirror, -0.042, 0.0398], 0.0013, 0.0030, pal.accentCore, pal.accentAura, 6);
    } else if (demoId === 's2') {
      // S2: Exposed Anatomical Bare-Skin Wrist + Rolled Dark Sleeve + Snug Low-Profile Carbon/Crimson Wrist Strap!
      const rolledSleeveEnd = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0392, rBot: 0.0446, height: 0.050, flat: 0.82,
          wall: 0.0046, ridge: 0.0018, segs: 18, stitchFreq: 14,
        }),
        pal.sleeve,
      );
      rolledSleeveEnd.position.set(0, -0.072, 0);
      hwGroup.add(rolledSleeveEnd);

      const thinStrap = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0332, rBot: 0.0338, height: 0.014, flat: 0.70,
          wall: 0.0024, ridge: 0.0010, segs: 18,
        }),
        pal.armor,
      );
      thinStrap.name = 'LowProfileCarbonStrap';
      wristAnchor.add(thinStrap);
      dynamicTrackers.push({ type: 'ring', mesh: thinStrap, ringIdx: 5, useBendBoost: true });

      const crimsonBadge = new THREE.Mesh(
        buildCurvedScalePlate({ rX: 0.0356, rZ: 0.0266, height: 0.012, halfArc: 0.44, thick: 0.0030, uSteps: 8, vSteps: 3 }),
        pal.trim,
      );
      crimsonBadge.name = 'CrimsonStrapLock';
      wristAnchor.add(crimsonBadge);
      dynamicTrackers.push({ type: 'ring', mesh: crimsonBadge, ringIdx: 5, useBendBoost: true });
    } else if (demoId === 's3') {
      // S3: Stealth Harness — Double-Wall Sleeve + Merged Crossed Straps + Brushed Crimson-Copper Anti-Slash Wrist Shield!
      const stealthCuff = new THREE.Mesh(
        buildThickCuff({
          rTop: 0.0402, rBot: 0.0454, height: 0.062, flat: 0.82,
          wall: 0.0046, ridge: 0.0016, segs: 18,
        }),
        pal.cuff,
      );
      stealthCuff.position.set(0, -0.064, 0);
      hwGroup.add(stealthCuff);

      const harnessGeos = [
        [-0.078,  0.16, 0.0472, 0.0480],
        [-0.050, -0.16, 0.0446, 0.0456],
      ].map(([yOff, tilt, rTop, rBot]) => {
        const g = buildThickCuff({
          rTop, rBot, height: 0.011, flat: 0.83,
          wall: 0.0028, ridge: 0.0010, segs: 16, tuckInner: 0.0038,
        });
        g.rotateZ(tilt * mirror);
        g.translate(0, yOff, 0);
        return g;
      });
      hwGroup.add(new THREE.Mesh(mergeStaticGeos(harnessGeos), pal.armor));

      const slashShield = new THREE.Mesh(
        buildCurvedScalePlate({ rX: 0.0488, rZ: 0.0404, height: 0.032, halfArc: 0.78, thick: 0.0038, uSteps: 10, vSteps: 3 }),
        pal.trim,
      );
      slashShield.position.set(0, -0.041, 0);
      hwGroup.add(slashShield);

      addGlowTube(hwGroup, [-0.011 * mirror, -0.041, 0.0448], [0.011 * mirror, -0.041, 0.0448], 0.0014, 0.0032, pal.accentCore, pal.accentAura, 6);
    }

    // Reusable scratch objects for zero-GC updateSleeve().
    const axisVec = new THREE.Vector3();
    const elbowPos = new THREE.Vector3();
    const handInRigMat = new THREE.Matrix4();
    const rotMat = new THREE.Matrix4();
    const scaleTmp = new THREE.Vector3();
    const handYRig = new THREE.Vector3();
    const handZRig = new THREE.Vector3();
    const bendAxis = new THREE.Vector3();
    const bendQuat = new THREE.Quaternion();
    const invSleeveQuat = new THREE.Quaternion();
    const handYLocal = new THREE.Vector3();
    const handZLocal = new THREE.Vector3();
    const basisMat = new THREE.Matrix4();
    const sideAxis = new THREE.Vector3();
    const dorsalAxis = new THREE.Vector3();
    const quatTmp = new THREE.Quaternion();
    const trackPos = new THREE.Vector3();
    const trackQuat = new THREE.Quaternion();
    const pStart = new THREE.Vector3();
    const pEnd = new THREE.Vector3();
    const pDir = new THREE.Vector3();
    const forearmLength = 0.44;
    // Physiological soft wrist-bend cap (52 deg) prevents broken 105-deg bullpup/reload snaps while keeping wrist anchor exact!
    const MAX_WRIST_BEND = THREE.MathUtils.degToRad(52);

    function updateDynamicTrackers(width, bendAngle = 0) {
      const w = width || 1;
      const bBoost = 1 + Math.min(0.14, bendAngle * 0.10);
      for (const item of dynamicTrackers) {
        if (item.type === 'ring') {
          bridge.sampleFrame(item.ringIdx, trackPos, trackQuat);
          item.mesh.position.copy(trackPos);
          item.mesh.quaternion.copy(trackQuat);
          item.mesh.scale.set(w, w, item.useBendBoost ? w * bBoost : w);
        } else if (item.type === 'piston') {
          const ca = Math.cos(item.ang), sa = Math.sin(item.ang);
          pStart.set(ca * 0.0415 * w, -0.056 * w, sa * 0.0365 * w);
          const fIdx = 9;
          pEnd.copy(bridge.frameCenters[fIdx])
            .addScaledVector(bridge.frameSides[fIdx], ca * 0.0375 * w)
            .addScaledVector(bridge.frameDorsals[fIdx], sa * 0.0298 * w * bBoost);
          pDir.subVectors(pEnd, pStart);
          const totalLen = Math.max(0.012, pDir.length());
          pDir.divideScalar(totalLen);
          quatTmp.setFromUnitVectors(UP, pDir);

          const barrelLen = totalLen * 0.54;
          item.barrel.position.copy(pStart).addScaledVector(pDir, barrelLen * 0.5);
          item.barrel.quaternion.copy(quatTmp);
          item.barrel.scale.set(w, barrelLen, w);

          const rodLen = totalLen * 0.64;
          item.rod.position.copy(pEnd).addScaledVector(pDir, -rodLen * 0.5);
          item.rod.quaternion.copy(quatTmp);
          item.rod.scale.set(w, rodLen, w);
        }
      }
    }

    // Initialize trackers in neutral pose right away.
    updateDynamicTrackers(1);

    function updateSleeve(wristPosInRig, shoulderHint, dorsalHint = null) {
      // 1. Compute hand.root transform in sleeveParent (rig) space cleanly.
      handInRigMat.copy(base.root.matrix);
      let parentNode = base.root.parent;
      while (parentNode && parentNode !== sleeveParent) {
        parentNode.updateMatrix();
        handInRigMat.premultiply(parentNode.matrix);
        parentNode = parentNode.parent;
      }
      scaleTmp.setFromMatrixScale(handInRigMat);
      const width = scaleTmp.x > 1e-4 ? scaleTmp.x : (base.root.parent?.scale.x ?? 1);
      rotMat.extractRotation(handInRigMat);
      handYRig.set(0, 1, 0).applyMatrix4(rotMat).normalize();
      handZRig.set(0, 0, 1).applyMatrix4(rotMat).normalize();

      // 2. Compute forearm length & direction from shoulderHint -> wristPosInRig.
      elbowPos.copy(shoulderHint).sub(wristPosInRig);
      const dist = elbowPos.length();
      let len = forearmLength;
      if (dist > 0.001) {
        len = THREE.MathUtils.clamp(dist, forearmLength * 0.84, forearmLength * 1.12);
        elbowPos.multiplyScalar(len / dist).add(wristPosInRig);
      } else {
        elbowPos.copy(shoulderHint);
      }
      axisVec.subVectors(wristPosInRig, elbowPos);
      len = Math.max(0.05, axisVec.length());
      axisVec.divideScalar(len);

      // 3. Physiological soft wrist-bend clamp: when reload/bullpup forces > 52 deg wrist snap,
      // smoothly align elbow around the FIXED wristPosInRig so wrist anchor stays exact (< 1e-12m)!
      const dotYH = THREE.MathUtils.clamp(axisVec.dot(handYRig), -1, 1);
      let bendAngle = Math.acos(dotYH);
      if (bendAngle > MAX_WRIST_BEND) {
        bendAxis.crossVectors(axisVec, handYRig);
        if (bendAxis.lengthSq() > 1e-8) {
          bendAxis.normalize();
          bendQuat.setFromAxisAngle(bendAxis, bendAngle - MAX_WRIST_BEND);
          axisVec.applyQuaternion(bendQuat).normalize();
          elbowPos.copy(wristPosInRig).addScaledVector(axisVec, -len);
          bendAngle = MAX_WRIST_BEND;
        }
      }

      // 4. Orient sleeveGroup so local (0, 1, 0) lands EXACTLY at wristPosInRig.
      sleeveGroup.position.copy(elbowPos);
      sleeveGroup.scale.set(width, len, width);

      const dHint = dorsalHint && dorsalHint.lengthSq() > 1e-6 ? dorsalHint : handZRig;
      dorsalAxis.copy(dHint).addScaledVector(axisVec, -dHint.dot(axisVec));
      if (dorsalAxis.lengthSq() < 1e-5) {
        dorsalAxis.copy(handZRig).addScaledVector(axisVec, -handZRig.dot(axisVec));
      }
      if (dorsalAxis.lengthSq() > 1e-6) {
        dorsalAxis.normalize();
        sideAxis.crossVectors(axisVec, dorsalAxis).normalize();
        basisMat.makeBasis(sideAxis, axisVec, dorsalAxis);
        sleeveGroup.quaternion.setFromRotationMatrix(basisMat);
      } else {
        quatTmp.setFromUnitVectors(UP, axisVec);
        sleeveGroup.quaternion.copy(quatTmp);
      }

      // 5. Keep wristAnchor isotropic (true 1:1 meters) at exact wristPosInRig & deform the continuous WristBridge!
      wristAnchor.scale.set(1 / width, 1 / len, 1 / width);
      hwGroup.scale.setScalar(width);

      invSleeveQuat.copy(sleeveGroup.quaternion).invert();
      handYLocal.copy(handYRig).applyQuaternion(invSleeveQuat).normalize();
      handZLocal.copy(handZRig).applyQuaternion(invSleeveQuat).normalize();

      bridge.update(handYLocal, handZLocal, width, bendAngle);
      updateDynamicTrackers(width, bendAngle);
    }

    return {
      ...base,
      updateSleeve,
      wristBridge: bridge.mesh,
      demoId,
    };
  };
}
