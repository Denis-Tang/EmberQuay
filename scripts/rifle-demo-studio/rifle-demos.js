import * as THREE from 'three';
import { buildWeaponModel } from '../../src/viewmodel-weapons.js';
import {
  addCncPocket,
  addCncRail,
  addGrooveLightInlay,
  addHexBolt,
  addRefinedBullpupButtstock,
  addRefinedCarbineStock,
  addRefinedHeroMagazine,
  addRefinedPistolGrip,
  addRefinedReceiverControls,
  addRefinedReflexOptic,
  addSculptedPeqModule,
  box,
  cncBox,
  coatedOpticGlass,
  craftFinish,
  disposeObject3D,
  focalLightMaterial,
  holoReticleMaterial,
  mesh,
  profile,
  recessedDisplayMaterial,
  tube,
} from './craft-kit.js';

export const RIFLE_DEMO_CATALOG = Object.freeze({
  tactical: [
    {
      id: 'baseline',
      code: 'ORIG',
      name: '当前原版（Baseline）',
      tag: '基准对照',
      summary: '仓库现有 EQ-17 战术近未来步枪，用于同屏对照建模精度与光效克制度。',
      highlights: ['原版陶瓷白上机匣 + 深黑下机匣', '全长青色侧面/顶部导光条', '护木内部长条暖橙光管'],
    },
    {
      id: 't1',
      code: 'T1',
      name: '精工军工 · 机匣微点睛',
      tag: '硬核 CNC 写实',
      summary: '彻底移除通体导光条，重点精修下机匣镂空口袋、高密 CNC 导轨、弹匣井扩口与多节枪托；光效收敛到光纤准星点、内嵌弹量屏与护木深层铜热芯。',
      highlights: ['零通体光条：仅光纤准星/照门点 + 嵌入式微屏 + 护木微热芯点睛', '下机匣 CNC 减重凹槽、扩口弹匣井、空仓挂机拨片与内六角螺栓', '22 槽中空铣削皮卡汀尼导轨 + 多层镀膜瞄具镜片'],
    },
    {
      id: 't2',
      code: 'T2',
      name: '热核铜芯 · 导气散热焦点（二轮精修）',
      tag: '已选定 · 结构纹理点睛',
      summary: '对照红圈标注打磨：前段镂空铜芯散热笼与导气箍明亮化，下机匣 CNC 凹槽嵌入六段炽金纹理灯条，搭配中段热电窥视窗与青绿镀膜瞄具形成锐利焦点。',
      highlights: ['红圈① 镂空钛灰散热笼 + 双铜管背后增设明亮炽琥珀热核纹理槽与导气箍热缝', '红圈② 下机匣 CNC 减重凹槽嵌入六段高对比琥珀金能量纹理（零外溢泛光）', '抗掠射角衰减着色：FPS 主视角下亮而不胀、机械层次分明'],
    },
    {
      id: 't3',
      code: 'T3',
      name: '陶瓷装甲 · 瞄具与弹匣精雕',
      tag: '航空精密特种',
      summary: '强化陶瓷白分体装甲层次与钛灰阴影缝，为全息瞄具增设双翼陶瓷护甲与双侧准直棱镜点，弹匣观察窗配微刻度导光条映亮黄铜实弹。',
      highlights: ['多层倒角陶瓷分体上护甲 + 钛合金骨架托鳃垫', '全息瞄具陶瓷侧护翼 + 双侧微光准直棱镜点（FPS 黄金视觉位）', '弹匣观察窗微光刻度 + 拉机柄闭锁与快慢机微状态灯珠'],
    },
  ],
  luminous: [
    {
      id: 'baseline',
      code: 'ORIG',
      name: '当前原版（Baseline）',
      tag: '基准对照',
      summary: '仓库现有 EQ-17 等离子脉冲步枪（含原版枪口双悬浮光环与侧悬弹药牌），用于对比去浮夸后的高级感。',
      highlights: ['原版珍珠白分体护甲', '枪口外浮双光环 + 侧悬全息弹药牌', '通体冰蓝导光条 + 3 根外露侧光管'],
    },
    {
      id: 'l1',
      code: 'L1',
      name: '磁轨聚能 · 腔体核心点睛',
      tag: '核心腔体美学',
      summary: '取消外浮光环与悬空弹药牌，在机匣分体缝隙中精雕“嵌入式等离子聚能腔”作为唯一主光源，枪口改为紧贴枪管的双轨镀铬加速爪。',
      highlights: ['去掉枪口悬浮环与外悬弹药牌，告别廉价环绕感', '机匣中段熏黑晶罩“聚能核心窗”：整枪唯一的焦点主光源', '枪口双轨铬金属加速爪内壁微槽光 + 机匣尾斜面内嵌仪表窗'],
    },
    {
      id: 'l2',
      code: 'L2',
      name: '晶棱光学 · 瞄具与进气精工（二轮精修）',
      tag: '已选定 · 结构纹理点睛',
      summary: '对照红圈标注打磨：回归紧致锐利的枪口冰蓝双加速环，点亮护木三段进气百叶、机身珍珠白折缝纹理槽与弹匣 7 格高能晶格，克制锐利绝不臃肿。',
      highlights: ['红圈① 回归紧致高锐度枪口双冰蓝能量环（配金属支座、零模糊大光晕）', '红圈②③ 三段深凹进气百叶提亮 + 珍珠白装甲折缝升级为明亮冰蓝纹理光槽', '红圈④ 弹匣 7 格冰蓝能量晶格抗掠射提亮，FPS 底边清晰晶莹'],
    },
    {
      id: 'l3',
      code: 'L3',
      name: '鎏金白瓷 · 双色核心脉冲',
      tag: '白金殿堂质感',
      summary: '将次级金属件升级为香槟浅金钛合金 CNC 硬件，与珍珠白瓷、深钛骨架及极克制的冰蓝聚能窗/瞄具瞳点形成殿堂级材质对比。',
      highlights: ['香槟浅金 CNC 导轨齿、瞄具夹桥、枪口箍、弹匣井唇与紧固件', '中前段双轨聚能微窗 + 枪口内膛微蓝反光（开火过载脉冲）', '机匣尾肩内嵌五段充能微灯条 + 浅金分隔 7 格冰蓝晶格弹匣'],
    },
  ],
  shadow: [
    {
      id: 'baseline',
      code: 'ORIG',
      name: '当前原版（Baseline）',
      tag: '基准对照',
      summary: '仓库现有 EQ-17 暗影电磁无托枪，用于对比解决暗部死黑、修整尾部托垫与收敛红光后的表现。',
      highlights: ['原版碳纤无托机身（暗部偏糊黑）', '通体细红导光条 + 方块侧挂激光器', '尾部平直外突橡胶托垫'],
    },
    {
      id: 's1',
      code: 'S1',
      name: '隐刃碳纤 · 钛灰折面精工',
      tag: '特战隐身锋芒',
      summary: '修复碳纤暗部死黑与外突枪托，引入三阶深灰 PBR 分层（斜纹碳纤/拉丝冷钛折面筋/哑光黑曜）与精雕 PEQ 激光器，红光收敛于散热百叶与激光镜瞳。',
      highlights: ['彻底解决暗部糊黑：拉丝钛灰折面肋条 + CNC 倒角反光层次清晰', '重构无托一体化贴鳃尾托 + 精雕 PEQ 激光器（宝石红镜瞳）', '去掉通体红线，护木 4 格深凹百叶暗红余热随连射亮起'],
    },
    {
      id: 's2',
      code: 'S2',
      name: '绯铜电磁 · 膛室加速焦点（二轮精修）',
      tag: '已选定 · 结构纹理点睛',
      summary: '对照红圈标注打磨：全面提亮枪口制退器热缝、中前段绯铜电磁加速窗与下机身结构筋内嵌炽红光脉，让暗影无托机身在 FPS 视角下凌厉高燃。',
      highlights: ['红圈① 隐身枪口制退器三排气口 + 顶棱微槽炽红点睛，FPS 枪端清晰锐利', '红圈② 中前段电磁加速窗双轨炽红电容芯高对比提亮，穿透四道绯铜定子筋', '红圈③ 无托下机身绯铜结构筋内嵌锐利绯红纹理光脉，克制而极具杀气'],
    },
    {
      id: 's3',
      code: 'S3',
      name: '暗夜熔芯 · 极简微灯点睛',
      tag: '极简刺客美学',
      summary: '最克制的高级隐身方案：全枪零光管零光条，大面呈现折面石墨碳纤与精密机械细节，仅用拉机柄旁五段微充能灯、瞄具瞳点与枪口深膛余烬点睛。',
      highlights: ['零光管零长条：极致哑光隐身折面 + 机械折叠备用准星结构', '机匣中段拉机柄旁“五段微充能灯珠”（静置暗琥珀，连射跃绯红）', '棱镜瞄具红宝石镀膜镜片 + 精雕 PEQ 瞳点 + 弹匣弹头微光'],
    },
  ],
});

function makeWindowGlass(tint = 0x16222c, opacity = 0.22) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    roughness: 0.10,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity,
    depthWrite: false,
  });
}

// ===========================================================================
// SHARED TACTICAL SKELETON HELPER (Preserves exact silhouette, sockets & nozzle)
// ===========================================================================
function createTacticalMaterials(overload, variant) {
  const ceramicColor = variant === 't2' ? 0xe0ddd5 : variant === 't3' ? 0xe7ecea : 0xdde3e0;
  const ceramic = craftFinish(ceramicColor, variant === 't3' ? 0.22 : 0.27, 0.10, {
    surface: 9, strength: 0.12, bump: 0.10, clearcoat: variant === 't3' ? 0.82 : 0.64,
    clearcoatRoughness: 0.10, reflection: 0.62, edgePop: 0.24, cavity: 0.18, rimTint: 0x8be9ff,
  });
  const gunmetal = craftFinish(variant === 't1' ? 0x6a7988 : variant === 't2' ? 0x647280 : 0x5f6e7d, 0.25, 0.80, {
    surface: 1, strength: 0.24, bump: 0.28, reflection: 0.88, edgePop: 0.36, cavity: 0.16, rimTint: 0x9ce8ff,
  });
  const darkMetal = craftFinish(0x3f4956, 0.36, 0.64, {
    surface: 1, strength: 0.22, bump: 0.26, reflection: 0.68, edgePop: 0.34, cavity: 0.18, rimTint: 0x8adfff,
  });
  const polymer = craftFinish(0x2b323a, 0.64, 0.10, {
    surface: 0, strength: 0.24, bump: 0.36, reflection: 0.32, edgePop: 0.18, cavity: 0.20,
  });
  const rubber = craftFinish(0x1d2228, 0.80, 0.04, {
    surface: 7, strength: 0.26, bump: 0.48, reflection: 0.20, edgePop: 0.10, cavity: 0.18,
  });
  const copper = craftFinish(0xd9874a, 0.21, 0.90, {
    surface: 1, strength: 0.20, bump: 0.20, reflection: 0.92, edgePop: 0.30, cavity: 0.16,
    warmTint: 0xffd6aa,
    thermalTint: 0xff6a18,
    thermalStrength: variant === 't2' ? 0.95 : 0.45,
    overload,
  });
  const brass = craftFinish(0xe6be64, 0.18, 0.92, {
    surface: 1, strength: 0.16, bump: 0.16, reflection: 0.94, edgePop: 0.28, warmTint: 0xffe6ac,
  });
  const heatCollar = craftFinish(0x6d6978, 0.24, 0.88, {
    surface: 1, strength: 0.20, bump: 0.20, reflection: 0.90, edgePop: 0.32,
    rimTint: 0x7cb8ff, warmTint: 0xffa86a, thermalTint: 0xff5a1a, thermalStrength: 0.55, overload,
  });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0e1318, roughness: 0.66, metalness: 0.52 });
  const glassMat = makeWindowGlass(0x1a2026, 0.22);
  return { ceramic, gunmetal, darkMetal, polymer, rubber, copper, brass, heatCollar, grooveMat, glassMat };
}

function buildTacticalBaseBody(body, mats, clock, overload, {
  boltGlowMat = null,
  selectorPipMat = null,
  magPipMat = null,
  magRimGlowMat = null,
  lowerPocketGlowMat = null,
  opticGlassMat,
  opticPipMat = null,
  opticWings = false,
  splitUpperTrim = false,
}) {
  const { ceramic, gunmetal, darkMetal, polymer, rubber, copper, brass, heatCollar, grooveMat, glassMat } = mats;

  // Sculpted lower receiver + flared beveled magwell + ribbed front grip face.
  profile(body, darkMetal, [[-0.24, -0.056], [-0.21, 0.024], [0.32, 0.024], [0.35, -0.012], [0.32, -0.086], [0.06, -0.098], [-0.19, -0.082]], 0.078, 0, 0, 0, 0.006);
  cncBox(body, gunmetal, 0.088, 0.044, 0.156, 0, -0.088, -0.220, 0.004);
  // Flared beveled magwell lip + front grip serrations.
  cncBox(body, darkMetal, 0.096, 0.013, 0.168, 0, -0.107, -0.220, 0.0025);
  for (let i = 0; i < 3; i++) {
    cncBox(body, darkMetal, 0.072, 0.0045, 0.005, 0, -0.076 - i * 0.011, -0.300, 0.0008);
  }

  // Sculpted ceramic upper receiver shroud + machined side chamfer flanks & CNC lightening pockets.
  profile(body, ceramic, [[-0.23, 0.008], [-0.19, 0.070], [0.34, 0.070], [0.38, 0.044], [0.36, 0.004], [-0.20, 0.000]], 0.084, 0, 0, 0, 0.0065);
  for (const s of [-1, 1]) {
    // Stepped gunmetal mid-flank bridge breaking up the lower/upper boundary.
    profile(body, gunmetal, [[-0.18, 0.020], [-0.13, 0.058], [0.24, 0.058], [0.29, 0.036], [0.26, 0.014], [-0.15, 0.012]], 0.012, s * 0.042, 0, 0, 0.0028);
    // Dark recessed shadow seam separating ceramic hood from dark lower chassis.
    cncBox(body, grooveMat, 0.004, 0.0055, 0.50, s * 0.0425, 0.003, -0.06, 0.0008);
    // CNC lightening pocket on the lower receiver (cures the old flat black slab!).
    addCncPocket(body, gunmetal, grooveMat, s * 0.0405, -0.044, -0.02, 0.028, 0.135, s, 0);
    if (lowerPocketGlowMat) {
      // Crisp restrained luminous structural texture nestled flush inside the CNC pocket!
      const inlay = mesh(body, new THREE.PlaneGeometry(0.114, 0.0115), lowerPocketGlowMat, s * 0.0439, -0.044, -0.02);
      inlay.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      inlay.renderOrder = 5;
      // Two precision machined titanium cross-bars dividing the luminous pocket cleanly.
      for (const dz of [-0.026, 0.026]) {
        cncBox(body, gunmetal, 0.0036, 0.017, 0.006, s * 0.0442, -0.044, -0.02 + dz, 0.0008);
      }
    }
    // Chamfered magwell flank frame + vertical stiffening rib.
    cncBox(body, gunmetal, 0.006, 0.040, 0.118, s * 0.045, -0.082, -0.220, 0.0018);
    cncBox(body, grooveMat, 0.003, 0.024, 0.086, s * 0.0472, -0.082, -0.220, 0.0008);
    // Precision Torx fasteners along upper ceramic cowling.
    addHexBolt(body, gunmetal, grooveMat, s * 0.044, 0.054, 0.145, s, 0.0038);
    addHexBolt(body, gunmetal, grooveMat, s * 0.044, 0.054, -0.265, s, 0.0038);
    if (splitUpperTrim) {
      // Stepped aerospace ceramic shoulder armor fin.
      profile(body, ceramic, [[-0.16, 0.024], [-0.10, 0.064], [0.16, 0.064], [0.22, 0.042], [0.18, 0.024]], 0.008, s * 0.048, 0, 0, 0.002);
      cncBox(body, grooveMat, 0.0035, 0.004, 0.28, s * 0.049, 0.044, -0.02, 0.0006);
    }
  }

  // High-density milled Picatinny rail with recessed center channel.
  addCncRail(body, darkMetal, gunmetal, grooveMat, { y: 0.075, zStart: 0.19, zEnd: -0.75, slots: 22, width: 0.046 });

  // Upgraded receiver controls (exact ChargingHandle + boltSlapTarget preserved!).
  const receiverControls = addRefinedReceiverControls(body, {
    darkMetal, titanium: gunmetal, accentMat: copper, grooveMat, boltGlowMat, halfW: 0.044,
  });

  // Upgraded reflex optic (exact sightY = 0.152 preserved!).
  const sightY = 0.152, sightZ = -0.04;
  const holoMat = holoReticleMaterial(clock, 0x45ffcf, 'carbine');
  addRefinedReflexOptic(body, {
    baseMat: darkMetal, hoodMat: gunmetal, trimMat: darkMetal, accentMat: copper,
    grooveMat, glassMat: opticGlassMat, holoMat, focalPipMat: opticPipMat,
    sightY, sightZ, variant: 'tactical',
  });
  if (opticWings) {
    for (const s of [-1, 1]) {
      profile(body, ceramic, [[-0.028, -0.026], [0.022, -0.026], [0.014, 0.026], [-0.018, 0.030]], 0.008, s * 0.040, sightY + 0.002, sightZ, 0.002);
      addHexBolt(body, gunmetal, grooveMat, s * 0.0445, sightY - 0.012, sightZ + 0.004, s, 0.0028);
    }
  }

  // Multi-layer sculpted stock (exact footprint).
  addRefinedCarbineStock(body, {
    bodyMat: polymer, cheekMat: ceramic, metalMat: gunmetal, accentMat: copper, rubberMat: rubber, grooveMat, zEnd: 0.54,
  });

  // Pistol grip, trigger & vertical foregrip (exact sockets preserved!).
  const rightSocket = addRefinedPistolGrip(body, rubber, darkMetal, gunmetal, {
    zShift: 0, topY: -0.084, metalMat: gunmetal, accentMat: copper, selectorPipMat,
  });
  const foregrip = tube(body, rubber, 0.021, 0.019, [0, -0.058, -0.54], [0, -0.186, -0.525], 16);
  foregrip.name = 'Foregrip';
  cncBox(body, gunmetal, 0.046, 0.020, 0.068, 0, -0.062, -0.54, 0.0025).name = 'ForegripMount';
  cncBox(body, copper, 0.048, 0.005, 0.022, 0, -0.072, -0.54, 0.001);

  // Hero Brass-Window Magazine (exact cellRest & MagCoreBody & <2mm palmContact).
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.110, -0.22);
  body.add(cell);
  addRefinedHeroMagazine(cell, 'tactical', {
    bodyMat: polymer, ribMat: darkMetal, trimMat: gunmetal, rubberMat: rubber,
    glassMat, grooveMat, brassMat: brass, copperMat: copper, accentMat: copper,
  }, { pipMat: magPipMat, windowRimGlowMat: magRimGlowMat });

  // Sculpted fluted barrel + 3-baffle CNC compensator + titanium heat collar (exact nozzle = (0, 0.020, -1.06)).
  const muzzleY = 0.020;
  tube(body, darkMetal, 0.021, 0.018, [0, muzzleY, -0.76], [0, muzzleY, -0.925], 16);
  tube(body, heatCollar, 0.0235, 0.0225, [0, muzzleY, -0.895], [0, muzzleY, -0.930], 14);
  tube(body, gunmetal, 0.027, 0.0245, [0, muzzleY, -0.925], [0, muzzleY, -1.048], 16);
  // Machined crown ring & 3 crisp recessed side expansion baffles.
  mesh(body, new THREE.TorusGeometry(0.024, 0.0032, 8, 18), gunmetal, 0, muzzleY, -1.046);
  for (let i = 0; i < 3; i++) {
    const portZ = -0.946 - i * 0.032;
    cncBox(body, grooveMat, 0.056, 0.013, 0.015, 0, muzzleY, portZ, 0.001);
    cncBox(body, darkMetal, 0.052, 0.004, 0.007, 0, muzzleY + 0.018, portZ, 0.0008);
    mesh(body, new THREE.TorusGeometry(0.0265, 0.0030, 8, 16), darkMetal, 0, muzzleY, portZ - 0.016);
  }

  const leftSocket = {
    mode: 'foregrip',
    palmTarget: new THREE.Vector3(-0.020, -0.140, -0.530),
    thumbRest: new THREE.Vector3(-0.026, -0.094, -0.558),
    forendWidth: 0.044,
    forendHeight: 0.125,
    shoulderHint: new THREE.Vector3(-0.28, -0.35, 0.18),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.052, -0.142, 0.005),
    palmContact: new THREE.Vector3(-0.038, -0.138, -.017),
    dropOffset: new THREE.Vector3(-0.08, -0.26, 0.045),
    pullTiltZ: -0.36,
  };

  return {
    cell, cellRest, sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -1.06),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket, leftSocket, reloadSocket,
    ...receiverControls,
    flashColors: { inner: 0xfff0c0, outer: 0xff6e1e, light: 0xffaa56 },
  };
}

// --- TACTICAL DEMO T1: 精工军工 · 机匣微点睛 ---
function buildRifleTacticalT1(body, clock, animated, overload) {
  const mats = createTacticalMaterials(overload, 't1');
  const { darkMetal, gunmetal, copper, grooveMat } = mats;
  const tritiumMat = focalLightMaterial(clock, overload, {
    colorA: 0x2df5c8, colorB: 0x8effe8, colorCore: 0xf4fffa, mode: 3, speed: 1.4, intensity: 1.55, additive: true,
  });
  const thermalCoreMat = focalLightMaterial(clock, overload, {
    colorA: 0xc95214, colorB: 0xff9b34, colorCore: 0xfff0c4, mode: 2, speed: 2.0, intensity: 1.25, idleFloor: 0.30,
  });
  const magPipMat = focalLightMaterial(clock, overload, {
    colorA: 0x2ae8be, colorB: 0xffa638, colorCore: 0xfff8e0, mode: 1, segments: 5, speed: 1.3, intensity: 1.35,
  });
  const displayMat = recessedDisplayMaterial(clock, overload, 0xffa83c, 0xfff4d0, 0);
  const opticGlass = coatedOpticGlass(0x0d3632, 0x45ffcf, 0.22);

  const spec = buildTacticalBaseBody(body, mats, clock, overload, {
    opticGlassMat: opticGlass,
    magPipMat,
    selectorPipMat: tritiumMat,
  });

  // Sculpted CNC M-LOK handguard with recessed deep thermal copper core (quiet at idle, warms on fire!).
  profile(body, darkMetal, [[0.34, 0.046], [0.38, 0.068], [0.76, 0.062], [0.80, 0.024], [0.76, -0.046], [0.38, -0.054], [0.34, -0.032]], 0.060, 0, 0, 0, 0.005);
  tube(body, copper, 0.011, 0.011, [0, 0.036, -0.35], [0, 0.036, -0.76], 12);
  // Deep recessed subtle thermal spine behind copper coils.
  tube(body, thermalCoreMat, 0.0048, 0.0048, [0, 0.012, -0.40], [0, 0.012, -0.73], 10);
  for (let i = 0; i < 6; i++) {
    const z = -0.41 - i * 0.058;
    const fin = mesh(body, new THREE.TorusGeometry(0.029, 0.0062, 8, 18), copper, 0, 0.012, z);
    fin.rotation.y = 0.12;
    for (const s of [-1, 1]) {
      cncBox(body, gunmetal, 0.011, 0.013, 0.048, s * 0.037, 0.042, z, 0.0018);
      cncBox(body, gunmetal, 0.011, 0.014, 0.048, s * 0.037, -0.026, z, 0.0018);
      cncBox(body, grooveMat, 0.005, 0.022, 0.036, s * 0.031, 0.010, z, 0.0008);
    }
  }
  // Machined front folding tritium iron sight post + rear backup sight with pinpoint glowing fiber-optic dots!
  cncBox(body, darkMetal, 0.028, 0.024, 0.024, 0, 0.095, -0.735, 0.002);
  for (const s of [-1, 1]) {
    cncBox(body, gunmetal, 0.005, 0.022, 0.016, s * 0.012, 0.106, -0.735, 0.001);
  }
  const frontDot = mesh(body, new THREE.PlaneGeometry(0.0065, 0.0065), tritiumMat, 0, 0.112, -0.722);
  frontDot.renderOrder = 6;
  // Rear backup sight ears at back of top rail with twin micro tritium dots.
  cncBox(body, darkMetal, 0.042, 0.018, 0.022, 0, 0.092, 0.165, 0.002);
  for (const s of [-1, 1]) {
    const rDot = mesh(body, new THREE.PlaneGeometry(0.0052, 0.0052), tritiumMat, s * 0.014, 0.099, 0.177);
    rDot.renderOrder = 6;
  }

  // Recessed machined bezel ammo telemetry screen on rear left receiver.
  cncBox(body, gunmetal, 0.012, 0.030, 0.054, -0.044, -0.024, 0.138, 0.002);
  cncBox(body, grooveMat, 0.006, 0.023, 0.044, -0.048, -0.024, 0.138, 0.0008);
  const screen = mesh(body, new THREE.PlaneGeometry(0.040, 0.019), displayMat, -0.0512, -0.024, 0.138);
  screen.rotation.y = -Math.PI / 2;
  screen.renderOrder = 4;

  return { ...spec, animated };
}

// --- TACTICAL DEMO T2: 热核铜芯 · 导气散热焦点（二轮精修） ---
function buildRifleTacticalT2(body, clock, animated, overload) {
  const mats = createTacticalMaterials(overload, 't2');
  const { ceramic, darkMetal, gunmetal, copper, grooveMat } = mats;
  const clearGlass = makeWindowGlass(0x201812, 0.10);
  const amberFocal = focalLightMaterial(clock, overload, {
    colorA: 0xff6e14, colorB: 0xffc642, colorCore: 0xfff8de, mode: 0, speed: 2.0, intensity: 2.15, idleFloor: 0.94,
  });
  const amberVent = focalLightMaterial(clock, overload, {
    colorA: 0xf05c10, colorB: 0xffbd3a, colorCore: 0xfff8dc, mode: 2, speed: 2.2, intensity: 2.20, idleFloor: 0.92,
  });
  const pocketInlay = focalLightMaterial(clock, overload, {
    colorA: 0xff6208, colorB: 0xffae24, colorCore: 0xffe48a, mode: 1, segments: 6, speed: 1.75, intensity: 1.78, idleFloor: 0.90,
  });
  const cyanPip = focalLightMaterial(clock, overload, {
    colorA: 0x26f0d8, colorB: 0x98fff4, colorCore: 0xf8fffe, mode: 3, speed: 1.5, intensity: 1.85, additive: true,
  });
  const opticGlass = coatedOpticGlass(0x0b3634, 0x38f2d8, 0.25);

  const spec = buildTacticalBaseBody(body, mats, clock, overload, {
    boltGlowMat: amberFocal,
    lowerPocketGlowMat: pocketInlay,
    opticGlassMat: opticGlass,
    opticPipMat: cyanPip,
    magPipMat: focalLightMaterial(clock, overload, {
      colorA: 0xff8c24, colorB: 0xffd65c, colorCore: 0xfff9e4, mode: 1, segments: 5, speed: 1.6, intensity: 1.85, idleFloor: 0.90,
    }),
  });

  // Red Circle #1: Open-frame CNC skeletal heat-sink handguard + twin copper manifolds + crisp bright internal thermal slits!
  profile(body, darkMetal, [[0.34, 0.044], [0.38, 0.068], [0.76, 0.062], [0.79, 0.032], [0.75, 0.022], [0.38, 0.022]], 0.056, 0, 0, 0, 0.004);
  profile(body, darkMetal, [[0.34, -0.028], [0.38, -0.054], [0.76, -0.046], [0.79, -0.022], [0.75, -0.014], [0.38, -0.016]], 0.058, 0, 0, 0, 0.004);
  // Twin fluted copper manifolds running visibly inside the skeletal cage.
  for (const s of [-1, 1]) {
    tube(body, copper, 0.0095, 0.0095, [s * 0.016, 0.020, -0.36], [s * 0.016, 0.020, -0.75], 12);
    tube(body, copper, 0.0075, 0.0075, [s * 0.018, -0.006, -0.38], [s * 0.018, -0.006, -0.74], 10);
    // Crisp bright recessed thermal conduit bars tucked right behind the 6 angled titanium louvers (zero outer fog!).
    const thermalSlot = mesh(body, new THREE.PlaneGeometry(0.325, 0.0125), amberVent, s * 0.0315, 0.008, -0.552);
    thermalSlot.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    thermalSlot.renderOrder = 4;
    // Precision recessed glowing notch inside the ceramic forward handguard clamp plates!
    cncBox(body, grooveMat, 0.004, 0.0065, 0.095, s * 0.0432, 0.044, -0.435, 0.0008);
    const clampVein = mesh(body, new THREE.PlaneGeometry(0.086, 0.0036), amberFocal, s * 0.0454, 0.044, -0.435);
    clampVein.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    clampVein.renderOrder = 5;
  }
  // Central bright thermal core spine inside the copper coils.
  tube(body, amberVent, 0.0085, 0.0085, [0, 0.010, -0.38], [0, 0.010, -0.73], 12);
  for (let i = 0; i < 6; i++) {
    const z = -0.405 - i * 0.058;
    const collar = mesh(body, new THREE.TorusGeometry(0.028, 0.0052, 8, 16), copper, 0, 0.010, z);
    collar.rotation.y = 0.10;
    for (const s of [-1, 1]) {
      const rib = cncBox(body, gunmetal, 0.0085, 0.042, 0.0125, s * 0.036, 0.008, z, 0.0018);
      rib.rotation.x = 0.28;
      // Ceramic forward cheek clamp gripping top edge of handguard.
      if (i < 2) cncBox(body, ceramic, 0.008, 0.018, 0.044, s * 0.040, 0.044, z, 0.0018);
    }
  }
  // Sculpted front Gas Block collar with bright amber thermal relief slits on flanks + top chamfer!
  cncBox(body, gunmetal, 0.066, 0.070, 0.054, 0, 0.014, -0.768, 0.004);
  cncBox(body, copper, 0.070, 0.012, 0.036, 0, 0.042, -0.768, 0.0018);
  for (const s of [-1, 1]) {
    cncBox(body, grooveMat, 0.005, 0.026, 0.036, s * 0.033, 0.012, -0.768, 0.001);
    const vent = mesh(body, new THREE.PlaneGeometry(0.030, 0.013), amberFocal, s * 0.036, 0.012, -0.768);
    vent.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    vent.renderOrder = 5;
  }
  const topGasSlit = mesh(body, new THREE.PlaneGeometry(0.038, 0.006), amberFocal, 0, 0.0492, -0.768);
  topGasSlit.rotation.x = -Math.PI * 0.5;
  topGasSlit.renderOrder = 5;

  // Mid-receiver armored thermal inspection window (right above lower CNC pocket — clear glass, crisp bright slit!).
  cncBox(body, gunmetal, 0.010, 0.022, 0.078, -0.046, 0.026, -0.015, 0.002);
  cncBox(body, grooveMat, 0.006, 0.015, 0.066, -0.049, 0.026, -0.015, 0.0008);
  const coreSlit = mesh(body, new THREE.PlaneGeometry(0.058, 0.0095), amberFocal, -0.0523, 0.026, -0.015);
  coreSlit.rotation.y = -Math.PI * 0.5;
  coreSlit.renderOrder = 5;
  const winGlass = cncBox(body, clearGlass, 0.0016, 0.015, 0.064, -0.0533, 0.026, -0.015, 0.0003);
  winGlass.renderOrder = 6;

  return { ...spec, animated };
}

// --- TACTICAL DEMO T3: 陶瓷装甲 · 瞄具与弹匣精雕 ---
function buildRifleTacticalT3(body, clock, animated, overload) {
  const mats = createTacticalMaterials(overload, 't3');
  const { ceramic, darkMetal, gunmetal, copper, grooveMat } = mats;
  const cyanJewel = focalLightMaterial(clock, overload, {
    colorA: 0x20e2d6, colorB: 0x84fff8, colorCore: 0xf4ffff, mode: 3, speed: 1.5, intensity: 1.60, additive: true,
  });
  const cyanSlit = focalLightMaterial(clock, overload, {
    colorA: 0x1fd8cc, colorB: 0x7efcf4, colorCore: 0xf2ffff, mode: 0, speed: 1.45, intensity: 1.50, idleFloor: 0.72,
  });
  const cyanPips = focalLightMaterial(clock, overload, {
    colorA: 0x22e4d8, colorB: 0x90fff8, colorCore: 0xf6ffff, mode: 1, segments: 5, speed: 1.35, intensity: 1.45,
  });
  const opticGlass = coatedOpticGlass(0x0c3844, 0x45f2ff, 0.26);

  const spec = buildTacticalBaseBody(body, mats, clock, overload, {
    opticGlassMat: opticGlass,
    opticPipMat: cyanJewel,
    opticWings: true,
    splitUpperTrim: true,
    selectorPipMat: cyanJewel,
    magPipMat: cyanPips,
    magRimGlowMat: cyanSlit,
  });

  // Sleek layered ceramic + gunmetal aero handguard (clean surfaces, recessed copper coils).
  profile(body, darkMetal, [[0.34, 0.046], [0.38, 0.068], [0.76, 0.062], [0.80, 0.024], [0.76, -0.046], [0.38, -0.054], [0.34, -0.032]], 0.060, 0, 0, 0, 0.005);
  tube(body, copper, 0.011, 0.011, [0, 0.034, -0.36], [0, 0.034, -0.76], 12);
  for (let i = 0; i < 6; i++) {
    const z = -0.41 - i * 0.058;
    const fin = mesh(body, new THREE.TorusGeometry(0.028, 0.0055, 8, 16), copper, 0, 0.012, z);
    fin.rotation.y = 0.12;
  }
  for (const s of [-1, 1]) {
    // Sleek stepped ceramic side shroud plates wrapping upper edge of handguard.
    profile(body, ceramic, [[0.38, 0.020], [0.43, 0.058], [0.75, 0.054], [0.78, 0.024], [0.72, 0.018]], 0.010, s * 0.036, 0, 0, 0.0025);
    cncBox(body, gunmetal, 0.010, 0.016, 0.34, s * 0.036, -0.024, -0.57, 0.002);
    addHexBolt(body, gunmetal, grooveMat, s * 0.041, 0.040, -0.45, s, 0.0034);
    addHexBolt(body, gunmetal, grooveMat, s * 0.041, 0.040, -0.69, s, 0.0034);
    // Surgical optic base prism jewels (FPS focal point!).
    cncBox(body, grooveMat, 0.005, 0.008, 0.042, s * 0.029, 0.100, -0.04, 0.0008);
    const prism = mesh(body, new THREE.PlaneGeometry(0.034, 0.0042), cyanSlit, s * 0.0318, 0.100, -0.04);
    prism.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    prism.renderOrder = 5;
  }

  // Charging-handle lock status micro-pip right at rear of milled track (tactile Beat-5 cue!).
  cncBox(body, grooveMat, 0.005, 0.010, 0.014, -0.046, 0.036, -0.088, 0.0008);
  const lockPip = mesh(body, new THREE.PlaneGeometry(0.009, 0.0052), cyanJewel, -0.0488, 0.036, -0.088);
  lockPip.rotation.y = -Math.PI * 0.5;
  lockPip.renderOrder = 6;

  // Recessed rear ceramic shoulder micro status bar (compact, flush, zero floating cards).
  cncBox(body, darkMetal, 0.010, 0.016, 0.056, -0.044, -0.022, 0.138, 0.0018);
  const rearBar = mesh(body, new THREE.PlaneGeometry(0.046, 0.0075), cyanPips, -0.0494, -0.022, 0.138);
  rearBar.rotation.y = -Math.PI * 0.5;
  rearBar.renderOrder = 5;

  return { ...spec, animated };
}

// ===========================================================================
// SHARED LUMINOUS SKELETON HELPER (Preserves pearl split-armor & exact sockets)
// ===========================================================================
function createLuminousMaterials(overload, variant) {
  const pearl = craftFinish(variant === 'l3' ? 0xedf0f2 : 0xe8eff5, 0.19, 0.12, {
    surface: 9, strength: 0.10, bump: 0.08, clearcoat: 0.92, clearcoatRoughness: 0.08,
    reflection: 0.78, edgePop: 0.24, cavity: 0.20, rimTint: variant === 'l3' ? 0xffe4b2 : 0x5ef2ff,
  });
  const chrome = craftFinish(0xb2c6d4, 0.18, 0.90, {
    surface: 1, strength: 0.16, bump: 0.18, reflection: 0.94, edgePop: 0.34, cavity: 0.14, rimTint: 0x72f6ff,
  });
  const accentMetal = variant === 'l3'
    ? craftFinish(0xf0d69a, 0.22, 0.68, {
      surface: 1, strength: 0.16, bump: 0.16, reflection: 1.04, edgePop: 0.36, cavity: 0.10,
      warmTint: 0xfff0c4, rimTint: 0xc2f6ff,
    })
    : chrome;
  const titanium = craftFinish(0x313c4a, 0.32, 0.76, {
    surface: 1, strength: 0.22, bump: 0.26, reflection: 0.74, edgePop: 0.34, cavity: 0.20, rimTint: 0x4ae8ff,
  });
  const carbon = craftFinish(0x232b36, 0.38, 0.28, {
    surface: 2, strength: 0.36, bump: 0.38, reflection: 0.56, edgePop: 0.24, cavity: 0.18,
  });
  const rubber = craftFinish(0x181f28, 0.78, 0.06, {
    surface: 7, strength: 0.24, bump: 0.44, reflection: 0.20, edgePop: 0.10, cavity: 0.18,
  });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0c131b, roughness: 0.58, metalness: 0.62 });
  const glassMat = makeWindowGlass(0x10384e, 0.20);
  return { pearl, chrome, accentMetal, titanium, carbon, rubber, grooveMat, glassMat };
}

function buildLuminousBaseBody(body, mats, clock, overload, {
  magCoreMat,
  magPipMat,
  opticPipMat,
  opticInnerSlitMat,
  rearTelemetryMat,
  flankSeamGlowMat = null,
  lowerSeamGlowMat = null,
  clearMagGlass = false,
}) {
  const { pearl, chrome, accentMetal, titanium, carbon, rubber, grooveMat, glassMat } = mats;
  const magGlass = clearMagGlass ? makeWindowGlass(0x144662, 0.08) : glassMat;

  // Inner titanium structural chassis + chamfered pearl magwell lip.
  profile(body, titanium, [[-0.24, -0.056], [-0.20, 0.052], [0.76, 0.044], [0.80, -0.010], [0.42, -0.022], [0.16, -0.084], [-0.19, -0.084]], 0.072, 0, 0, 0, 0.005);
  cncBox(body, titanium, 0.084, 0.046, 0.150, 0, -0.088, -0.210, 0.004);
  cncBox(body, accentMetal, 0.092, 0.012, 0.160, 0, -0.107, -0.210, 0.0022);

  // Split pearl-white ceramic upper & lower cowlings (preserving iconic silhouette!).
  profile(body, pearl, [[-0.25, 0.026], [-0.15, 0.076], [0.68, 0.068], [0.84, 0.044], [0.80, 0.026], [0.46, 0.042], [-0.16, 0.042]], 0.086, 0, 0, 0, 0.006);
  const lowerHandguard = profile(body, pearl, [[0.18, -0.046], [0.48, -0.036], [0.82, -0.022], [0.86, -0.044], [0.74, -0.074], [0.34, -0.088], [0.14, -0.082]], 0.082, 0, 0, 0, 0.006);
  lowerHandguard.name = 'HandguardLower';

  // Sculpted side armor plates + recessed titanium/accent trim ribs & Torx bolts (breaks up flat white slab!).
  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.22, -0.016], [-0.16, 0.050], [0.22, 0.050], [0.30, 0.018], [0.24, -0.042], [-0.18, -0.046]], 0.012, s * 0.042, 0, 0, 0.003);
    profile(body, pearl, [[0.34, 0.016], [0.42, 0.052], [0.78, 0.044], [0.82, 0.014], [0.76, -0.018], [0.40, -0.020]], 0.010, s * 0.040, 0, 0, 0.003);
    if (flankSeamGlowMat) {
      // Crisp bright recessed photon groove replacing the dull dark seam across the pearl-white flank!
      addGrooveLightInlay(body, grooveMat, flankSeamGlowMat, s * 0.0488, [
        [0.19, 0.014],
        [0.02, 0.014],
        [-0.14, 0.008],
        [-0.26, 0.018],
      ], 0.0052);
    } else {
      // Crisp dark mechanical seam groove + metallic spine strap across the pearl armor.
      cncBox(body, grooveMat, 0.0035, 0.005, 0.42, s * 0.048, 0.014, 0.00, 0.0006);
    }
    cncBox(body, accentMetal, 0.006, 0.012, 0.135, s * 0.046, -0.018, 0.05, 0.0018);
    if (lowerSeamGlowMat) {
      // Recessed luminous structural trim seated inside lower handguard channel!
      cncBox(body, titanium, 0.006, 0.013, 0.255, s * 0.0435, -0.054, -0.52, 0.0018);
      addGrooveLightInlay(body, grooveMat, lowerSeamGlowMat, s * 0.0468, [
        [-0.39, -0.054],
        [-0.65, -0.054],
      ], 0.0044);
    } else {
      cncBox(body, accentMetal, 0.006, 0.010, 0.240, s * 0.044, -0.054, -0.52, 0.0018);
    }
    addHexBolt(body, accentMetal, grooveMat, s * 0.0485, 0.036, 0.14, s, 0.0038);
    addHexBolt(body, accentMetal, grooveMat, s * 0.0485, -0.026, 0.14, s, 0.0038);
    addHexBolt(body, accentMetal, grooveMat, s * 0.046, 0.034, -0.70, s, 0.0035);
    addHexBolt(body, accentMetal, grooveMat, s * 0.045, -0.056, -0.68, s, 0.0035);
  }

  // High-density milled Picatinny rail with recessed center channel.
  addCncRail(body, titanium, accentMetal, grooveMat, { y: 0.078, zStart: 0.16, zEnd: -0.74, slots: 20, width: 0.044 });

  // Refined receiver controls (exact ChargingHandle + boltSlapTarget preserved!).
  const receiverControls = addRefinedReceiverControls(body, {
    darkMetal: titanium, titanium: chrome, accentMat: accentMetal, grooveMat, halfW: 0.046,
  });

  // Flush recessed rear telemetry bridge (replaces the awkward floating sticky-note ammo panel!).
  const telemHousing = new THREE.Group();
  telemHousing.position.set(-0.036, 0.078, 0.165);
  telemHousing.rotation.set(0.32, -0.26, 0.18);
  cncBox(telemHousing, titanium, 0.034, 0.010, 0.054, 0, 0, 0, 0.002);
  cncBox(telemHousing, accentMetal, 0.036, 0.004, 0.056, 0, -0.004, 0, 0.001);
  const telemFace = mesh(telemHousing, new THREE.PlaneGeometry(0.026, 0.044), rearTelemetryMat, 0, 0.0056, 0);
  telemFace.rotation.x = -Math.PI * 0.5;
  telemFace.renderOrder = 5;
  body.add(telemHousing);

  // Upgraded Twin-Wing Floating Prismatic Optic (exact sightY = 0.156 preserved!).
  const sightY = 0.156, sightZ = -0.05;
  const holoOptic = holoReticleMaterial(clock, 0x4ef6ff, 'plasma');
  cncBox(body, titanium, 0.056, 0.020, 0.104, 0, 0.096, sightZ, 0.0028);
  cncBox(body, accentMetal, 0.060, 0.006, 0.072, 0, 0.088, sightZ, 0.0012);
  const opticGlass = coatedOpticGlass(0x0a2c44, 0x4ef6ff, 0.20);
  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.040, -0.010], [0.034, -0.010], [0.020, 0.038], [-0.026, 0.034]], 0.010, s * 0.032, 0.116, sightZ, 0.0024);
    // Metallic inner clamp frame gripping each pearl wing.
    profile(body, accentMetal, [[-0.032, -0.006], [0.024, -0.006], [0.014, 0.028], [-0.018, 0.026]], 0.005, s * 0.026, 0.116, sightZ, 0.0014);
    addHexBolt(body, accentMetal, grooveMat, s * 0.0375, 0.116, sightZ + 0.006, s, 0.0028);
    // Surgical inner optical emitter slit + rear focal jewel dot!
    const eSlit = mesh(body, new THREE.PlaneGeometry(0.034, 0.0042), opticInnerSlitMat, s * 0.023, 0.130, sightZ - 0.002);
    eSlit.rotation.y = s > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    eSlit.rotation.x = 0.52;
    eSlit.renderOrder = 5;
    const pip = mesh(body, new THREE.PlaneGeometry(0.0060, 0.0060), opticPipMat, s * 0.028, 0.136, sightZ + 0.028);
    pip.renderOrder = 6;
  }
  const lensPane = mesh(body, new THREE.PlaneGeometry(0.046, 0.042), opticGlass, 0, sightY - 0.010, sightZ - 0.006);
  lensPane.renderOrder = 5;
  const floatingOptic = mesh(body, new THREE.PlaneGeometry(0.088, 0.076), holoOptic, 0, sightY, sightZ - 0.004);
  floatingOptic.renderOrder = 6;

  // Sculpted multi-layer luminous stock (replaces plain flat white extruded triangle!).
  addRefinedCarbineStock(body, {
    bodyMat: pearl, cheekMat: titanium, metalMat: accentMetal, accentMat: chrome, rubberMat: rubber, grooveMat, zEnd: 0.532,
  });

  // Pistol grip & Hero 7-cell crystal magazine (exact sockets & MagCoreBody preserved!).
  const rightSocket = addRefinedPistolGrip(body, carbon, titanium, accentMetal, {
    zShift: 0, topY: -0.084, metalMat: accentMetal, accentMat: chrome,
  });
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.112, -0.21);
  body.add(cell);
  addRefinedHeroMagazine(cell, 'luminous', {
    bodyMat: carbon, ribMat: pearl, trimMat: accentMetal, rubberMat: titanium,
    glassMat: magGlass, grooveMat, brassMat: chrome, copperMat: accentMetal, accentMat: accentMetal,
  }, { pipMat: magPipMat, luminousCoreMat: magCoreMat });

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.042, -0.092, -0.56),
    thumbRest: new THREE.Vector3(-0.066, -0.056, -0.60),
    forendWidth: 0.082,
    forendHeight: 0.052,
    shoulderHint: new THREE.Vector3(-0.30, -0.35, 0.16),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.052, -0.144, 0.005),
    palmContact: new THREE.Vector3(-0.038, -0.142, -.017),
    dropOffset: new THREE.Vector3(-0.08, -0.26, 0.045),
    pullTiltZ: -0.36,
  };

  return {
    cell, cellRest, sightY,
    nozzle: new THREE.Vector3(0, 0.014, -1.08),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket, leftSocket, reloadSocket,
    ...receiverControls,
    flashColors: { inner: 0xf4ffff, outer: 0x24dcff, light: 0x45e8ff },
  };
}

// --- LUMINOUS DEMO L1: 磁轨聚能 · 腔体核心点睛 ---
function buildRifleLuminousL1(body, clock, animated, overload) {
  const mats = createLuminousMaterials(overload, 'l1');
  const { pearl, chrome, titanium, grooveMat, glassMat } = mats;
  const crystalCore = focalLightMaterial(clock, overload, {
    colorA: 0x0ec6ff, colorB: 0x76f8ff, colorCore: 0xf8ffff, mode: 0, speed: 2.1, intensity: 1.70, idleFloor: 0.78,
  });
  const opticPip = focalLightMaterial(clock, overload, {
    colorA: 0x2ae4ff, colorB: 0x9efcff, colorCore: 0xffffff, mode: 3, speed: 1.7, intensity: 1.65, additive: true,
  });
  const magPip = focalLightMaterial(clock, overload, {
    colorA: 0x16d2ff, colorB: 0x8efcff, colorCore: 0xf8ffff, mode: 1, segments: 5, speed: 1.6, intensity: 1.45,
  });
  const telemMat = recessedDisplayMaterial(clock, overload, 0x3ceeff, 0xffffff, 1);

  const spec = buildLuminousBaseBody(body, mats, clock, overload, {
    magCoreMat: crystalCore, magPipMat: magPip, opticPipMat: opticPip, opticInnerSlitMat: crystalCore, rearTelemetryMat: telemMat,
  });

  // HERO FOCAL STRUCTURE: Mid-receiver split-armor Plasma Core Containment Chamber!
  const chamberGroup = new THREE.Group();
  chamberGroup.position.set(0, 0.012, -0.320);
  body.add(chamberGroup);
  // Deep dark chamber core bed (narrower than side armor so glowing plasma filaments shine unobstructed!).
  cncBox(chamberGroup, grooveMat, 0.072, 0.044, 0.126, 0, 0, 0, 0.002);
  // Twin chrome containment stator collars framing the open split-armor window.
  for (const dz of [-0.056, 0.056]) {
    cncBox(chamberGroup, chrome, 0.098, 0.050, 0.014, 0, 0, dz, 0.0022);
  }
  // Rotating faceted central plasma core visible through top/side split gap + twin armored side energy filaments!
  const corePivot = new THREE.Group();
  const coreCyl = mesh(corePivot, new THREE.CylinderGeometry(0.022, 0.022, 0.096, 8), crystalCore, 0, 0, 0);
  coreCyl.rotation.x = Math.PI * 0.5;
  coreCyl.renderOrder = 4;
  for (let i = 0; i < 3; i++) {
    const r = mesh(corePivot, new THREE.TorusGeometry(0.025, 0.0028, 6, 16), chrome, 0, 0, -0.028 + i * 0.028);
    r.rotation.y = 0.24 * (i - 1);
  }
  chamberGroup.add(corePivot);
  for (const s of [-1, 1]) {
    // Deep recessed chamber cavity frame + crisp glowing plasma core crystal seated clearly behind smoked glass!
    cncBox(chamberGroup, grooveMat, 0.008, 0.036, 0.098, s * 0.041, 0, 0, 0.001);
    const coreBar = cncBox(chamberGroup, crystalCore, 0.007, 0.014, 0.084, s * 0.0445, 0, 0, 0.0015);
    coreBar.renderOrder = 5;
    // Twin horizontal chrome containment bars + 2 vertical stator clamps gripping the crystal window.
    cncBox(chamberGroup, chrome, 0.008, 0.006, 0.104, s * 0.047, 0.018, 0, 0.0012);
    cncBox(chamberGroup, chrome, 0.008, 0.006, 0.104, s * 0.047, -0.018, 0, 0.0012);
    for (const dz of [-0.022, 0.022]) {
      cncBox(chamberGroup, titanium, 0.006, 0.034, 0.008, s * 0.048, 0, dz, 0.001);
    }
    const win = cncBox(chamberGroup, glassMat, 0.0018, 0.032, 0.090, s * 0.0495, 0, 0, 0.0003);
    win.renderOrder = 6;
  }
  animated.push((t) => {
    corePivot.rotation.z = t * (1.3 + overload.value * 4.5);
  });

  // Clean recessed dark mechanical vents on front pearl shroud (no glowing side rods!).
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const vz = -0.46 - i * 0.112;
      addCncPocket(body, chrome, grooveMat, s * 0.045, 0.016, vz, 0.015, 0.072, s, 0);
    }
  }

  // Machined Twin-Rail Magnetic Accelerator Muzzle (replaces floating loose rings!).
  const muzzleY = 0.014;
  tube(body, titanium, 0.018, 0.016, [0, muzzleY, -0.76], [0, muzzleY, -1.045], 16);
  tube(body, chrome, 0.024, 0.022, [0, muzzleY, -0.84], [0, muzzleY, -0.90], 16);
  for (const s of [-1, 1]) {
    // Precision chrome rail claws gripping left & right of the barrel tip.
    profile(body, chrome, [[0.84, -0.008], [1.055, -0.006], [1.068, 0.004], [1.045, 0.018], [0.85, 0.018]], 0.010, s * 0.022, muzzleY - 0.004, 0, 0.002);
    // Razor-thin recessed magnetic accelerator slot set into a chamfered cutout on the outer claw face!
    cncBox(body, grooveMat, 0.004, 0.009, 0.140, s * 0.0262, muzzleY + 0.002, -0.960, 0.0008);
    const slot = mesh(body, new THREE.PlaneGeometry(0.128, 0.0042), crystalCore, s * 0.0285, muzzleY + 0.002, -0.960);
    slot.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    slot.renderOrder = 5;
  }
  cncBox(body, pearl, 0.036, 0.011, 0.155, 0, muzzleY + 0.022, -0.915, 0.002);

  return { ...spec, animated };
}

// --- LUMINOUS DEMO L2: 晶棱光学 · 瞄具与进气精工（二轮精修） ---
function buildRifleLuminousL2(body, clock, animated, overload) {
  const mats = createLuminousMaterials(overload, 'l2');
  const { pearl, chrome, titanium, grooveMat } = mats;
  // Bright, crisp, grazing-angle-safe ice-cyan materials (ZERO bloated outer wash!).
  const sapphireVent = focalLightMaterial(clock, overload, {
    colorA: 0x10c8ff, colorB: 0x8efaff, colorCore: 0xffffff, mode: 2, speed: 2.0, intensity: 2.25, idleFloor: 0.96,
  });
  const crystalVein = focalLightMaterial(clock, overload, {
    colorA: 0x18ccff, colorB: 0x92fbff, colorCore: 0xffffff, mode: 0, speed: 1.9, intensity: 2.20, idleFloor: 0.95,
  });
  const crystalCell = focalLightMaterial(clock, overload, {
    colorA: 0x16d2ff, colorB: 0x9afcff, colorCore: 0xffffff, mode: 4, speed: 2.2, intensity: 2.30, idleFloor: 0.96,
  });
  const jewelPip = focalLightMaterial(clock, overload, {
    colorA: 0x2ce8ff, colorB: 0xb0fdff, colorCore: 0xffffff, mode: 3, speed: 1.6, intensity: 1.95, additive: true,
  });
  const telemMat = recessedDisplayMaterial(clock, overload, 0x48f2ff, 0xffffff, 0);

  // Red Circles #3 & #4: Luminous pearl-flank recessed groove seam + bright 7-cell crystal magazine!
  const spec = buildLuminousBaseBody(body, mats, clock, overload, {
    magCoreMat: crystalCell,
    magPipMat: focalLightMaterial(clock, overload, {
      colorA: 0x1ad6ff, colorB: 0x9cfcff, colorCore: 0xffffff, mode: 1, segments: 5, speed: 1.6, intensity: 1.95, idleFloor: 0.92,
    }),
    opticPipMat: jewelPip,
    opticInnerSlitMat: crystalVein,
    rearTelemetryMat: telemMat,
    flankSeamGlowMat: crystalVein,
    lowerSeamGlowMat: crystalVein,
    clearMagGlass: true,
  });

  // Red Circle #2 & #3: Bright 3-Bay Deep Recessed Intake Louvers + sculpted X-notch core crystal & crisp silver-framed flank light channel!
  const brightSilver = craftFinish(0xd6e6f2, 0.16, 0.72, {
    surface: 1, strength: 0.14, bump: 0.14, reflection: 0.98, edgePop: 0.36, cavity: 0.08, rimTint: 0x8efaff,
  });
  for (const s of [-1, 1]) {
    // Sleek slim bright-silver bevel brow crowning the bright icy-cyan recessed flank groove (zero dull dark slab!).
    cncBox(body, brightSilver, 0.0055, 0.0075, 0.36, s * 0.0472, 0.024, -0.02, 0.0016);
    addGrooveLightInlay(body, grooveMat, crystalVein, s * 0.0496, [
      [0.16, 0.024],
      [-0.20, 0.024],
    ], 0.0036);
    // Bright crystal sliver nested inside the dark X-split junction between front & rear pearl armor!
    cncBox(body, grooveMat, 0.008, 0.022, 0.078, s * 0.041, 0.014, -0.320, 0.001);
    const splitSlit = mesh(body, new THREE.PlaneGeometry(0.066, 0.0115), sapphireVent, s * 0.0454, 0.014, -0.320);
    splitSlit.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    splitSlit.renderOrder = 5;

    // 3 Vivid Recessed Intake Louver Bays (razor-thin bright silver blades so bright cyan pops even at grazing FPS angle!).
    for (let i = 0; i < 3; i++) {
      const vz = -0.44 - i * 0.115;
      cncBox(body, titanium, 0.009, 0.023, 0.084, s * 0.044, 0.016, vz, 0.002);
      cncBox(body, grooveMat, 0.005, 0.016, 0.074, s * 0.0462, 0.016, vz, 0.0008);
      const glowBack = mesh(body, new THREE.PlaneGeometry(0.068, 0.013), sapphireVent, s * 0.0492, 0.016, vz);
      glowBack.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      glowBack.renderOrder = 5;
      for (let b = 0; b < 3; b++) {
        const blade = cncBox(body, brightSilver, 0.0038, 0.016, 0.0044, s * 0.0504, 0.016, vz - 0.020 + b * 0.020, 0.0006);
        blade.rotation.y = s * 0.34;
      }
    }
  }

  // Red Circle #1: Iconic Tight Precision-Mounted Twin Ice-Cyan Muzzle Accelerator Rings (vivid & crisp, zero bloated fog!).
  const ringMat = focalLightMaterial(clock, overload, {
    colorA: 0x0ed2ff, colorB: 0x7ef8ff, colorCore: 0xffffff, mode: 4, speed: 2.4, intensity: 2.55, idleFloor: 1.0,
  });
  const muzzleY = 0.014;
  tube(body, titanium, 0.018, 0.0165, [0, muzzleY, -0.76], [0, muzzleY, -0.94], 16);
  tube(body, brightSilver, 0.024, 0.022, [0, muzzleY, -0.93], [0, muzzleY, -1.062], 16);
  cncBox(body, pearl, 0.028, 0.010, 0.145, 0, muzzleY + 0.022, -0.87, 0.002);
  // Crisp hairline plasma energy spine riding cleanly along top barrel collar into the twin muzzle rings!
  const barrelVein = mesh(body, new THREE.PlaneGeometry(0.115, 0.0045), crystalVein, 0, muzzleY + 0.0245, -1.00);
  barrelVein.rotation.x = -Math.PI * 0.5;
  barrelVein.rotation.z = Math.PI * 0.5;
  barrelVein.renderOrder = 5;

  const muzzleRings = [];
  for (let i = 0; i < 2; i++) {
    const zPos = -0.968 - i * 0.054;
    const radius = 0.0305 - i * 0.0024;
    // Sleek machined chrome collar groove + twin micro-struts mechanically anchoring each tight plasma ring!
    tube(body, grooveMat, 0.0245, 0.0245, [0, muzzleY, zPos + 0.008], [0, muzzleY, zPos - 0.008], 16);
    for (const s of [-1, 1]) {
      cncBox(body, brightSilver, 0.009, 0.005, 0.006, s * (radius - 0.003), muzzleY, zPos, 0.001);
    }
    const ringPivot = new THREE.Group();
    ringPivot.position.set(0, muzzleY, zPos);
    const ringCore = mesh(ringPivot, new THREE.TorusGeometry(radius, 0.0031, 10, 28), ringMat);
    ringCore.renderOrder = 5;
    body.add(ringPivot);
    muzzleRings.push(ringPivot);
  }
  animated.push((t) => {
    muzzleRings.forEach((ring, idx) => {
      ring.rotation.z = t * (1.2 + idx * 0.5) * (idx % 2 ? -1 : 1);
      ring.scale.setScalar(1 + 0.022 * Math.sin(t * 3.0 - idx * 1.1) + overload.value * 0.10);
    });
  });

  return { ...spec, animated };
}

// --- LUMINOUS DEMO L3: 鎏金白瓷 · 双色核心脉冲 ---
function buildRifleLuminousL3(body, clock, animated, overload) {
  const mats = createLuminousMaterials(overload, 'l3');
  const { pearl, chrome, accentMetal: gold, titanium, grooveMat, glassMat } = mats;
  const iceCore = focalLightMaterial(clock, overload, {
    colorA: 0x16c8ff, colorB: 0x82f8ff, colorCore: 0xf8ffff, mode: 0, speed: 1.9, intensity: 1.65, idleFloor: 0.76,
  });
  const goldPip = focalLightMaterial(clock, overload, {
    colorA: 0x20dcff, colorB: 0xffe4a0, colorCore: 0xffffff, mode: 1, segments: 5, speed: 1.45, intensity: 1.50,
  });
  const opticJewel = focalLightMaterial(clock, overload, {
    colorA: 0x2ee6ff, colorB: 0xa4fcff, colorCore: 0xffffff, mode: 3, speed: 1.6, intensity: 1.65, additive: true,
  });
  const telemMat = recessedDisplayMaterial(clock, overload, 0x4aefff, 0xffe8b4, 1);

  const spec = buildLuminousBaseBody(body, mats, clock, overload, {
    magCoreMat: iceCore, magPipMat: goldPip, opticPipMat: opticJewel, opticInnerSlitMat: iceCore, rearTelemetryMat: telemMat,
  });

  // Champagne-Gold CNC receiver spine accent & twin-rail forend crystal focal ports!
  for (const s of [-1, 1]) {
    // Sleek sculpted champagne-gold bevel rail & machined lock clasps along receiver seam.
    cncBox(body, gold, 0.0065, 0.0085, 0.28, s * 0.0485, 0.014, -0.02, 0.0018);
    cncBox(body, gold, 0.008, 0.024, 0.044, s * 0.0475, 0.014, -0.22, 0.002);
    addHexBolt(body, chrome, grooveMat, s * 0.052, 0.014, -0.22, s, 0.0034);
    // Two precision gold-bezel recessed accelerator core ports in forend (replacing 3 plain tubes!).
    for (let i = 0; i < 2; i++) {
      const vz = -0.47 - i * 0.165;
      cncBox(body, gold, 0.010, 0.022, 0.112, s * 0.044, 0.016, vz, 0.002);
      cncBox(body, grooveMat, 0.006, 0.014, 0.098, s * 0.0465, 0.016, vz, 0.0008);
      const slit = mesh(body, new THREE.PlaneGeometry(0.088, 0.0075), iceCore, s * 0.0496, 0.016, vz);
      slit.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      slit.renderOrder = 5;
      const lens = cncBox(body, glassMat, 0.0016, 0.014, 0.094, s * 0.0504, 0.016, vz, 0.0003);
      lens.renderOrder = 6;
    }
  }
  // Rear left receiver 5-segment flush charge pip gauge in champagne-gold bezel!
  cncBox(body, gold, 0.008, 0.014, 0.062, -0.048, 0.030, 0.115, 0.0015);
  const rearPips = mesh(body, new THREE.PlaneGeometry(0.050, 0.0062), goldPip, -0.0524, 0.030, 0.115);
  rearPips.rotation.y = -Math.PI * 0.5;
  rearPips.renderOrder = 5;

  // Precision Gilded-Collar Fluted Muzzle Brake with recessed inner port glow!
  const muzzleY = 0.014;
  tube(body, titanium, 0.018, 0.0165, [0, muzzleY, -0.76], [0, muzzleY, -0.93], 16);
  tube(body, gold, 0.024, 0.024, [0, muzzleY, -0.905], [0, muzzleY, -0.945], 16);
  tube(body, chrome, 0.025, 0.0225, [0, muzzleY, -0.942], [0, muzzleY, -1.062], 16);
  mesh(body, new THREE.TorusGeometry(0.023, 0.003, 8, 18), gold, 0, muzzleY, -1.058);
  for (const s of [-1, 1]) {
    cncBox(body, grooveMat, 0.008, 0.014, 0.066, s * 0.021, muzzleY, -1.00, 0.001);
    const portGlow = mesh(body, new THREE.PlaneGeometry(0.054, 0.0052), iceCore, s * 0.0254, muzzleY, -1.00);
    portGlow.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    portGlow.renderOrder = 5;
  }

  return { ...spec, animated };
}

// ===========================================================================
// SHARED SHADOW BULLPUP SKELETON HELPER (Cures dark crush & fixes buttstock!)
// ===========================================================================
function createShadowMaterials(overload, variant) {
  // Lifted slightly & tuned with crisp bevel edgePop + flank softbox catch so dark carbon reads luxuriously!
  const carbon = craftFinish(variant === 's3' ? 0x3a4352 : 0x3d4758, 0.30, 0.32, {
    surface: 2, strength: 0.42, bump: 0.44, clearcoat: 0.46, clearcoatRoughness: 0.18,
    reflection: 0.72, edgePop: 0.34, cavity: 0.18, rimTint: 0xff626e,
  });
  const obsidian = craftFinish(0x2d3542, 0.42, 0.52, {
    surface: 0, strength: 0.24, bump: 0.32, reflection: 0.62, edgePop: 0.30, cavity: 0.20, rimTint: 0xff6f7c,
  });
  const titanium = craftFinish(variant === 's1' ? 0x8090a4 : 0x6b7a8e, 0.23, 0.80, {
    surface: 1, strength: 0.24, bump: 0.28, reflection: 0.94, edgePop: 0.40, cavity: 0.14, rimTint: 0xff8278,
  });
  const bronze = craftFinish(variant === 's2' ? 0xdc6c52 : 0xcc624a, 0.24, 0.78, {
    surface: 1, strength: 0.20, bump: 0.22, reflection: 0.92, edgePop: 0.36, cavity: 0.12,
    warmTint: 0xffb292, thermalTint: 0xff3624, thermalStrength: variant === 's2' ? 0.55 : 0.25, overload,
  });
  const rubber = craftFinish(0x1f252e, 0.80, 0.05, {
    surface: 7, strength: 0.26, bump: 0.48, reflection: 0.20, edgePop: 0.12, cavity: 0.18,
  });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.62, metalness: 0.54 });
  const glassMat = makeWindowGlass(0x281218, 0.24);
  return { carbon, obsidian, titanium, bronze, rubber, grooveMat, glassMat };
}

function buildShadowBaseBody(body, mats, clock, overload, {
  slugTipMat,
  magPipMat,
  opticPipMat,
  peqEmitterMat,
  flankAccentMat,
  flankGrooveGlowMat = null,
  clearMagGlass = false,
  selectorPipMat = null,
  includePeq = true,
  foldingSights = false,
}) {
  const { carbon, obsidian, titanium, bronze, rubber, grooveMat, glassMat } = mats;
  const magGlass = clearMagGlass ? makeWindowGlass(0x281016, 0.08) : glassMat;

  // Faceted bullpup lower chassis + sculpted satin carbon upper shroud (exact original footprint!).
  profile(body, obsidian, [[-0.44, -0.068], [-0.42, 0.052], [0.58, 0.064], [0.68, 0.028], [0.65, -0.052], [0.24, -0.082], [-0.38, -0.092]], 0.076, 0, 0, 0, 0.006);
  profile(body, carbon, [[-0.46, 0.012], [-0.36, 0.070], [0.60, 0.072], [0.70, 0.040], [0.64, -0.008], [-0.34, -0.014]], 0.086, 0, 0, 0, 0.006);

  // Integrated sculpted bullpup buttstock (replaces the awkward floating stick buttplate!).
  addRefinedBullpupButtstock(body, { carbon, obsidian, titanium, accentMat: flankAccentMat, rubber, grooveMat });

  // Sculpted rear magwell collar with chamfered reload funnel & grip ribs.
  cncBox(body, titanium, 0.086, 0.044, 0.148, 0, -0.090, 0.240, 0.004);
  cncBox(body, flankAccentMat, 0.092, 0.010, 0.156, 0, -0.109, 0.240, 0.002);

  // Faceted side cheek & flank armor plates with sleek brushed-titanium/bronze CNC bevel ribs!
  for (const s of [-1, 1]) {
    profile(body, carbon, [[-0.36, -0.040], [-0.26, 0.050], [0.06, 0.050], [0.16, 0.014], [0.06, -0.040], [-0.30, -0.048]], 0.012, s * 0.043, 0, 0, 0.003);
    // Machined bevel seam + taut tapered CNC structural rail breaking up the flat bullpup side!
    cncBox(body, grooveMat, 0.0035, 0.0055, 0.86, s * 0.0445, -0.010, -0.08, 0.0006);
    if (flankGrooveGlowMat) {
      // Red Circle #3: Crisp bright molten-crimson energy vein embedded right inside the sculpted bronze structural rail!
      cncBox(body, flankAccentMat, 0.0065, 0.0155, 0.46, s * 0.0468, -0.012, -0.05, 0.002);
      addGrooveLightInlay(body, grooveMat, flankGrooveGlowMat, s * 0.0502, [
        [0.16, -0.012],
        [-0.04, -0.012],
        [-0.27, -0.010],
      ], 0.0052);
      cncBox(body, flankAccentMat, 0.0085, 0.023, 0.052, s * 0.0475, -0.012, 0.14, 0.002);
      addHexBolt(body, titanium, grooveMat, s * 0.052, -0.012, 0.14, s, 0.0034);
    } else {
      cncBox(body, flankAccentMat, 0.0065, 0.011, 0.44, s * 0.0472, -0.012, -0.05, 0.002);
      cncBox(body, flankAccentMat, 0.008, 0.022, 0.052, s * 0.0475, -0.012, 0.14, 0.002);
      addHexBolt(body, titanium, grooveMat, s * 0.0512, -0.012, 0.14, s, 0.0034);
    }
    // CNC rear cheek pocket + precision bolts.
    addCncPocket(body, titanium, grooveMat, s * 0.0475, 0.018, 0.24, 0.026, 0.13, s, 0);
    addHexBolt(body, titanium, grooveMat, s * 0.0485, 0.040, 0.08, s, 0.0040);
    addHexBolt(body, titanium, grooveMat, s * 0.0485, -0.036, 0.08, s, 0.0040);
    addHexBolt(body, titanium, grooveMat, s * 0.046, 0.042, -0.54, s, 0.0038);
  }

  // High-density CNC Picatinny top rail with center groove & bronze/titanium rear clamp block.
  addCncRail(body, obsidian, titanium, grooveMat, { y: 0.078, zStart: 0.20, zEnd: -0.64, slots: 20, width: 0.046 });
  cncBox(body, bronze, 0.058, 0.014, 0.036, 0, 0.081, 0.16, 0.002);

  // Refined bullpup receiver controls (exact ChargingHandle + boltSlapTarget preserved!).
  const receiverControls = addRefinedReceiverControls(body, {
    darkMetal: obsidian, titanium, accentMat: bronze, grooveMat, zShift: -0.11, halfW: 0.045, isBullpup: true,
  });

  // Sculpted compact PEQ-15 laser module on left forend (replaces blocky brick!).
  if (includePeq) {
    addSculptedPeqModule(body, {
      bodyMat: obsidian, metalMat: titanium, accentMat: bronze, grooveMat, emitterMat: peqEmitterMat,
      x: -0.056, y: 0.028, z: -0.56,
    });
  }

  // Upgraded Stealth Prism Optic (exact sightY = 0.154 preserved!) + multi-coated ruby glass!
  const sightY = 0.154, sightZ = -0.05;
  const holoStealth = holoReticleMaterial(clock, 0xff3b4a, 'stealth');
  const opticGlass = coatedOpticGlass(0x280c14, 0xff4656, 0.24);
  addRefinedReflexOptic(body, {
    baseMat: obsidian, hoodMat: carbon, trimMat: titanium, accentMat: bronze,
    grooveMat, glassMat: opticGlass, holoMat: holoStealth, focalPipMat: opticPipMat,
    sightY, sightZ, variant: 'shadow',
  });
  if (foldingSights) {
    // Low-profile folding tactical iron sight stubs at front & rear of rail with ruby fiber-optic dot.
    cncBox(body, titanium, 0.028, 0.020, 0.024, 0, 0.094, -0.625, 0.002);
    const fDot = mesh(body, new THREE.PlaneGeometry(0.0062, 0.0062), peqEmitterMat, 0, 0.105, -0.612);
    fDot.renderOrder = 6;
    cncBox(body, obsidian, 0.038, 0.016, 0.022, 0, 0.092, 0.195, 0.002);
  }

  // Pistol grip, foregrip & rear bullpup rail-slug magazine (exact sockets & MagCoreBody!).
  const rightSocket = addRefinedPistolGrip(body, rubber, carbon, titanium, {
    zShift: -0.11, topY: -0.082, metalMat: bronze, accentMat: bronze, selectorPipMat,
  });
  const foregrip = tube(body, rubber, 0.021, 0.019, [0, -0.058, -0.48], [0, -0.186, -0.465], 16);
  foregrip.name = 'Foregrip';
  cncBox(body, titanium, 0.046, 0.020, 0.068, 0, -0.062, -0.48, 0.0025).name = 'ForegripMount';
  cncBox(body, bronze, 0.048, 0.005, 0.022, 0, -0.072, -0.48, 0.001);

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.115, 0.24);
  body.add(cell);
  addRefinedHeroMagazine(cell, 'shadow', {
    bodyMat: carbon, ribMat: obsidian, trimMat: bronze, rubberMat: rubber,
    glassMat: magGlass, grooveMat, brassMat: titanium, copperMat: bronze, accentMat: bronze,
  }, { pipMat: magPipMat, luminousCoreMat: slugTipMat });

  const leftSocket = {
    mode: 'foregrip',
    palmTarget: new THREE.Vector3(-0.020, -0.146, -0.470),
    thumbRest: new THREE.Vector3(-0.026, -0.100, -0.498),
    forendWidth: 0.044,
    forendHeight: 0.125,
    shoulderHint: new THREE.Vector3(-0.28, -0.36, 0.22),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.052, -0.145, 0.008),
    palmContact: new THREE.Vector3(-0.038, -0.142, -.006),
    dropOffset: new THREE.Vector3(-0.09, -0.25, 0.05),
    pullTiltZ: -0.34,
  };

  return {
    cell, cellRest, sightY,
    nozzle: new THREE.Vector3(0, 0.018, -0.985),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket, leftSocket, reloadSocket,
    ...receiverControls,
    flashColors: { inner: 0xffecd0, outer: 0xff2838, light: 0xff5a48 },
  };
}

// --- SHADOW DEMO S1: 隐刃碳纤 · 钛灰折面精工 ---
function buildRifleShadowS1(body, clock, animated, overload) {
  const mats = createShadowMaterials(overload, 's1');
  const { obsidian, titanium, bronze, grooveMat } = mats;
  const rubyJewel = focalLightMaterial(clock, overload, {
    colorA: 0xe61c34, colorB: 0xff6250, colorCore: 0xfff0dc, mode: 3, speed: 1.6, intensity: 1.70, additive: true,
  });
  const emberVent = focalLightMaterial(clock, overload, {
    colorA: 0x9c1222, colorB: 0xff4632, colorCore: 0xffe4c4, mode: 2, speed: 2.1, intensity: 1.50, idleFloor: 0.42,
  });
  const slugTip = focalLightMaterial(clock, overload, {
    colorA: 0xd91834, colorB: 0xff543c, colorCore: 0xffeed6, mode: 0, speed: 1.8, intensity: 1.50, idleFloor: 0.72,
  });
  const magPip = focalLightMaterial(clock, overload, {
    colorA: 0xd91c34, colorB: 0xff6040, colorCore: 0xfff0dc, mode: 1, segments: 5, speed: 1.5, intensity: 1.40,
  });

  const spec = buildShadowBaseBody(body, mats, clock, overload, {
    slugTipMat: slugTip, magPipMat: magPip, opticPipMat: rubyJewel, peqEmitterMat: rubyJewel,
    flankAccentMat: titanium, selectorPipMat: rubyJewel, includePeq: true,
  });

  // 4 Sculpted Deep Cooling Louvers on forend (dark titanium blades hiding subtle ember-red inner heat!).
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const vz = -0.30 - i * 0.082;
      cncBox(body, titanium, 0.009, 0.020, 0.062, s * 0.044, 0.034, vz, 0.0018);
      cncBox(body, grooveMat, 0.006, 0.013, 0.052, s * 0.0462, 0.034, vz, 0.0008);
      const glow = mesh(body, new THREE.PlaneGeometry(0.046, 0.0072), emberVent, s * 0.0493, 0.034, vz);
      glow.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      glow.renderOrder = 4;
      const louver = cncBox(body, titanium, 0.004, 0.015, 0.008, s * 0.0498, 0.034, vz, 0.0008);
      louver.rotation.y = s * 0.36;
    }
  }

  // Sculpted Chamfered Stealth Fluted Compensator (replaces plain black muzzle brick!).
  const muzzleY = 0.018;
  tube(body, titanium, 0.022, 0.020, [0, muzzleY, -0.66], [0, muzzleY, -0.80], 16);
  tube(body, bronze, 0.024, 0.023, [0, muzzleY, -0.77], [0, muzzleY, -0.805], 14);
  cncBox(body, obsidian, 0.044, 0.046, 0.175, 0, muzzleY, -0.885, 0.006);
  cncBox(body, titanium, 0.048, 0.012, 0.155, 0, muzzleY + 0.019, -0.885, 0.002);
  cncBox(body, titanium, 0.048, 0.012, 0.155, 0, muzzleY - 0.019, -0.885, 0.002);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const pz = -0.835 - i * 0.038;
      cncBox(body, grooveMat, 0.008, 0.018, 0.020, s * 0.022, muzzleY, pz, 0.001);
      cncBox(body, titanium, 0.006, 0.022, 0.009, s * 0.024, muzzleY, pz + 0.014, 0.0012);
    }
  }

  return { ...spec, animated };
}

// --- SHADOW DEMO S2: 绯铜电磁 · 膛室加速焦点（二轮精修） ---
function buildRifleShadowS2(body, clock, animated, overload) {
  const mats = createShadowMaterials(overload, 's2');
  const { obsidian, titanium, bronze, grooveMat } = mats;
  const clearGlass = makeWindowGlass(0x281016, 0.08);
  const crimsonRail = focalLightMaterial(clock, overload, {
    colorA: 0xff1a34, colorB: 0xff7034, colorCore: 0xfff6e2, mode: 0, speed: 2.2, intensity: 2.30, idleFloor: 0.96,
  });
  const baffleHeat = focalLightMaterial(clock, overload, {
    colorA: 0xf01830, colorB: 0xff6e32, colorCore: 0xfff4de, mode: 2, speed: 2.3, intensity: 2.30, idleFloor: 0.95,
  });
  const slugGlow = focalLightMaterial(clock, overload, {
    colorA: 0xf41e38, colorB: 0xff7038, colorCore: 0xfff4de, mode: 4, speed: 2.0, intensity: 2.15, idleFloor: 0.95,
  });
  const rubyJewel = focalLightMaterial(clock, overload, {
    colorA: 0xff223c, colorB: 0xff7452, colorCore: 0xfff5e4, mode: 3, speed: 1.7, intensity: 1.95, additive: true,
  });
  const magPip = focalLightMaterial(clock, overload, {
    colorA: 0xf01c36, colorB: 0xff723c, colorCore: 0xfff4de, mode: 1, segments: 5, speed: 1.6, intensity: 1.90, idleFloor: 0.92,
  });

  // Red Circle #3: Bright restrained molten-crimson vein inlaid right inside the lower-mid bronze structural rail!
  const spec = buildShadowBaseBody(body, mats, clock, overload, {
    slugTipMat: slugGlow,
    magPipMat: magPip,
    opticPipMat: rubyJewel,
    peqEmitterMat: rubyJewel,
    flankAccentMat: bronze,
    flankGrooveGlowMat: crimsonRail,
    clearMagGlass: true,
    includePeq: true,
  });

  // Red Circle #2: HERO FOCAL STRUCTURE — Bright Twin Molten-Crimson Electromagnetic Accelerator Window!
  for (const s of [-1, 1]) {
    // Bronze-framed armored chamber housing along forward upper flank.
    cncBox(body, bronze, 0.011, 0.034, 0.258, s * 0.044, 0.030, -0.43, 0.0022);
    cncBox(body, grooveMat, 0.007, 0.024, 0.240, s * 0.0468, 0.030, -0.43, 0.0008);
    // Twin parallel bright molten-crimson rail capacitor filaments inside chamber (angle-independent bright core!).
    for (const dy of [-0.0058, 0.0058]) {
      const slit = mesh(body, new THREE.PlaneGeometry(0.228, 0.0062), crimsonRail, s * 0.0504, 0.030 + dy, -0.43);
      slit.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      slit.renderOrder = 5;
    }
    // 4 crisp thin machined bronze stator cross-ribs cutting sharply across the glowing core!
    for (let i = 0; i < 4; i++) {
      cncBox(body, bronze, 0.0055, 0.028, 0.010, s * 0.0502, 0.030, -0.34 - i * 0.060, 0.001);
    }
    const win = cncBox(body, clearGlass, 0.0014, 0.024, 0.234, s * 0.0516, 0.030, -0.43, 0.0003);
    win.renderOrder = 6;
  }

  // Red Circle #1: Bronze-Trimmed Stealth Compensator with bright molten-crimson baffle ports & top bevel collar groove!
  const muzzleY = 0.018;
  tube(body, titanium, 0.022, 0.020, [0, muzzleY, -0.66], [0, muzzleY, -0.80], 16);
  cncBox(body, obsidian, 0.044, 0.046, 0.175, 0, muzzleY, -0.885, 0.0055);
  cncBox(body, bronze, 0.048, 0.010, 0.022, 0, muzzleY + 0.020, -0.812, 0.0018);
  cncBox(body, bronze, 0.048, 0.010, 0.022, 0, muzzleY + 0.020, -0.958, 0.0018);
  // Crisp recessed molten-crimson top vent strip along stealth muzzle bridge (clearly legible in FPS view!).
  cncBox(body, grooveMat, 0.016, 0.004, 0.122, 0, muzzleY + 0.022, -0.885, 0.0006);
  const topMuzzleSlit = mesh(body, new THREE.PlaneGeometry(0.114, 0.0068), baffleHeat, 0, muzzleY + 0.0246, -0.885);
  topMuzzleSlit.rotation.x = -Math.PI * 0.5;
  topMuzzleSlit.rotation.z = Math.PI * 0.5;
  topMuzzleSlit.renderOrder = 5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const pz = -0.835 - i * 0.038;
      cncBox(body, grooveMat, 0.008, 0.019, 0.024, s * 0.022, muzzleY, pz, 0.001);
      const portGlow = mesh(body, new THREE.PlaneGeometry(0.020, 0.011), baffleHeat, s * 0.0259, muzzleY, pz);
      portGlow.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      portGlow.renderOrder = 5;
      cncBox(body, bronze, 0.0055, 0.022, 0.007, s * 0.024, muzzleY, pz + 0.015, 0.001);
    }
  }

  return { ...spec, animated };
}

// --- SHADOW DEMO S3: 暗夜熔芯 · 极简微灯点睛 ---
function buildRifleShadowS3(body, clock, animated, overload) {
  const mats = createShadowMaterials(overload, 's3');
  const { carbon, obsidian, titanium, bronze, grooveMat } = mats;
  const microPips = focalLightMaterial(clock, overload, {
    colorA: 0xff8c28, colorB: 0xff263a, colorCore: 0xfff4e0, mode: 1, segments: 5, speed: 1.5, intensity: 1.65,
  });
  const rubyJewel = focalLightMaterial(clock, overload, {
    colorA: 0xe81c34, colorB: 0xff5a48, colorCore: 0xfff0dc, mode: 3, speed: 1.4, intensity: 1.70, additive: true,
  });
  const deepEmber = focalLightMaterial(clock, overload, {
    colorA: 0x8f121e, colorB: 0xff4228, colorCore: 0xffe4c4, mode: 2, speed: 1.8, intensity: 1.35, idleFloor: 0.32,
  });
  const slugTip = focalLightMaterial(clock, overload, {
    colorA: 0xd41c32, colorB: 0xff583c, colorCore: 0xffeed6, mode: 0, speed: 1.5, intensity: 1.45, idleFloor: 0.68,
  });

  const spec = buildShadowBaseBody(body, mats, clock, overload, {
    slugTipMat: slugTip, magPipMat: microPips, opticPipMat: rubyJewel, peqEmitterMat: rubyJewel,
    flankAccentMat: titanium, selectorPipMat: rubyJewel, includePeq: true, foldingSights: true,
  });

  // Clean faceted matte stealth louvers (ZERO side glowing bars!) + sculpted thumb shelf.
  for (const s of [-1, 1]) {
    profile(body, carbon, [[0.18, 0.016], [0.26, 0.054], [0.60, 0.054], [0.64, 0.022], [0.58, 0.010], [0.22, 0.008]], 0.009, s * 0.044, 0, 0, 0.0025);
    for (let i = 0; i < 4; i++) {
      const vz = -0.30 - i * 0.082;
      addCncPocket(body, titanium, grooveMat, s * 0.048, 0.034, vz, 0.014, 0.054, s, 0);
    }
  }

  // HERO FOCAL STRUCTURE: Machined 5-Segment Micro Charge Pip Array right behind left charging track (FPS prime zone!).
  cncBox(body, titanium, 0.009, 0.018, 0.072, -0.0465, 0.036, -0.155, 0.0018);
  cncBox(body, grooveMat, 0.006, 0.011, 0.060, -0.0492, 0.036, -0.155, 0.0008);
  const pipArray = mesh(body, new THREE.PlaneGeometry(0.056, 0.0072), microPips, -0.0524, 0.036, -0.155);
  pipArray.rotation.y = -Math.PI * 0.5;
  pipArray.renderOrder = 6;

  // Sleek Slotted Stealth Compensator with faint deep-recessed muzzle ember reflection!
  const muzzleY = 0.018;
  tube(body, titanium, 0.022, 0.020, [0, muzzleY, -0.66], [0, muzzleY, -0.80], 16);
  cncBox(body, obsidian, 0.044, 0.046, 0.175, 0, muzzleY, -0.885, 0.0065);
  cncBox(body, titanium, 0.046, 0.008, 0.140, 0, muzzleY + 0.021, -0.885, 0.0018);
  cncBox(body, bronze, 0.048, 0.048, 0.012, 0, muzzleY, -0.805, 0.0022);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const pz = -0.840 - i * 0.038;
      cncBox(body, grooveMat, 0.008, 0.016, 0.018, s * 0.022, muzzleY, pz, 0.001);
      if (i === 2) {
        const ember = mesh(body, new THREE.PlaneGeometry(0.014, 0.0065), deepEmber, s * 0.0256, muzzleY, pz);
        ember.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        ember.renderOrder = 5;
      }
    }
  }

  return { ...spec, animated };
}

// ===========================================================================
// PUBLIC DEMO FACTORY (Compatible directly with createViewmodel weaponBuilder)
// ===========================================================================
const BUILDERS = {
  tactical: { t1: buildRifleTacticalT1, t2: buildRifleTacticalT2, t3: buildRifleTacticalT3 },
  luminous: { l1: buildRifleLuminousL1, l2: buildRifleLuminousL2, l3: buildRifleLuminousL3 },
  shadow: { s1: buildRifleShadowS1, s2: buildRifleShadowS2, s3: buildRifleShadowS3 },
};

export function createRifleDemoBuilder(demoId = 'baseline') {
  return function buildDemoWeapon(kind, style, clock) {
    if (kind !== 'rifle' || demoId === 'baseline' || !BUILDERS[style]?.[demoId]) {
      return buildWeaponModel(kind, style, clock);
    }
    const body = new THREE.Group();
    body.name = `EQ-17 (${style}:${demoId})`;
    const animated = [];
    const overload = { value: 0 };
    const spec = BUILDERS[style][demoId](body, clock, animated, overload);
    spec.cell.name = 'Reload cell';
    spec.cell.position.copy(spec.cellRest);

    let lastT = null;
    animated.push((t) => {
      const dt = lastT === null ? 0 : Math.min(0.05, Math.max(0, t >= lastT ? t - lastT : (60 - lastT) + t));
      lastT = t;
      if (overload.value > 0 && dt > 0) {
        overload.value = Math.max(0, overload.value - dt * 1.45);
      }
    });

    return {
      body,
      ...spec,
      overload,
      triggerOverload: (strength = 1) => {
        overload.value = Math.min(1, Math.max(overload.value, strength));
      },
      dispose: () => disposeObject3D(body),
    };
  };
}
