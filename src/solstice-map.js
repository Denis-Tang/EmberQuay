import * as T from 'three';
import { worldKit, collisionWorld, random } from './world-kit.js';
import { artCatalogFor } from './art-catalog.js';
import { PAL, PI, HALF, tint, addSolid, addSolidBox } from './solstice-kit.js';
import {
  buildAstrolabeBellTower,
  buildDoubleViaduct,
  buildDrydockCaravel,
  buildNorthBastion,
} from './solstice-landmarks.js';
import {
  buildTidalQuay,
  buildAstrolabePlaza,
  buildSaltAlleys,
  buildDrydockFoundry,
  buildCoastalVista,
} from './solstice-districts.js';
import { buildSolsticeCraft } from './solstice-craft.js';

// ============================================================================
// SOLSTICE CITADEL (日蚀潮闸城) — 136m × 124m = 16,864 m² Open-World Citadel
// 2.27× linear width, 2.23× depth, 5.06× playable area of Harbor (3,336 m²).
// ============================================================================
export const bounds = { minX: -68, maxX: 68, minZ: -62, maxZ: 62 };

export const defaultSpawn = { x: 0.0, y: 0.0, z: 56.5, yaw: 0.0 };

// Canonical deterministic cameras (baked into EQM2 for menu orbit, Comfort & Surface gates)
export const shots = {
  vista:  { x: 0.0,   y: 2.30,  z: 57.5, yaw: 0.0,   pitch: 0.08,  fov: 65 },
  lane:   { x: -16.5, y: 1.626, z: 26.0, yaw: 0.0,   pitch: 0.0,   fov: 65 },
  facade: { x: 26.5,  y: 1.626, z: 4.0,  yaw: -1.42, pitch: 0.0,   fov: 65 },
  quay:   { x: 18.0,  y: 8.55,  z: 9.75, yaw: 0.42,  pitch: -0.06, fov: 65 },
};

// Structured spatial metadata shared by Rust gates & the Interactive Web Showcase
export const pois = {
  districts: [
    { id: 'north_bastion',   zh: '观星礼拜堂与海岬烽火台', en: 'Solstice Observatory & Sea-Cliff Bastion', minX: -68, maxX: 68,  minZ: -62, maxZ: -24 },
    { id: 'salt_alleys',     zh: '盐仓拱巷与高架水道',     en: 'Salt Foundry & Terraced Alleys',           minX: -68, maxX: -28, minZ: -24, maxZ: 62  },
    { id: 'drydock_foundry', zh: '船坞干船台与铜铸作坊',   en: 'Drydock Slipway & Bronze Foundry',         minX: 28,  maxX: 68,  minZ: -24, maxZ: 62  },
    { id: 'tidal_quay',      zh: '潮汐船闸广场',           en: 'Tidal Lock Basin & Quay',                  minX: -28, maxX: 28,  minZ: 18,  maxZ: 62  },
    { id: 'astrolabe_plaza', zh: '星晷中庭与双层拱廊',     en: 'Astrolabe Plaza & Double Viaduct',         minX: -28, maxX: 28,  minZ: -24, maxZ: 18  },
  ],
  beacons: [
    {
      id: 'south', zh: '南闸潮汐烽火', en: 'South Quay Tidal Beacon',
      pos: { x: 0.0, y: 0.0, z: 48.0 },
      teleport: { x: 0.0, y: 0.0, z: 54.0, yaw: 0.0, pitch: 0.05 },
    },
    {
      id: 'center', zh: '星晷中庭日晷', en: 'Central Astrolabe Sundial Beacon',
      pos: { x: 0.0, y: 0.0, z: 0.0 },
      teleport: { x: -5.2, y: 0.0, z: 5.2, yaw: -0.78, pitch: 0.08 },
    },
    {
      id: 'north', zh: '北岬观星烽台', en: 'North Bastion Solstice Beacon',
      pos: { x: 0.0, y: 3.2, z: -50.0 },
      teleport: { x: 0.0, y: 3.2, z: -43.5, yaw: 0.0, pitch: 0.04 },
    },
  ],
  teleports: [
    { id: 'hero_arrival',    zh: '南闸迎宾大道',     en: 'South Quay Arrival',             x: 0.0,   y: 0.0, z: 56.5,  yaw: 0.0,   pitch: 0.08  },
    { id: 'astrolabe_plaza', zh: '星晷大钟塔与中庭', en: 'Astrolabe Bell-Tower & Plaza',   x: -6.5,  y: 0.0, z: 5.5,   yaw: -0.28, pitch: 0.16  },
    { id: 'double_viaduct',  zh: '双层罗马拱廊高架桥', en: 'Double Aqueduct Viaduct (6.8m)', x: -18.0, y: 6.8, z: 11.5,  yaw: -0.62, pitch: -0.04 },
    { id: 'salt_alleys',     zh: '盐仓拱巷露台',     en: 'Salt Foundry Terraces (3.2m)',   x: -53.0, y: 3.2, z: 14.0,  yaw: -1.10, pitch: 0.05  },
    { id: 'drydock_caravel', zh: '船坞干船台与木帆船', en: 'Drydock Caravel & Foundry',      x: 32.5,  y: 0.0, z: 22.0,  yaw: -0.52, pitch: 0.05  },
    { id: 'north_bastion',   zh: '观星海岬烽火台',   en: 'Solstice Observatory (3.2m)',    x: 0.0,   y: 3.2, z: -43.0, yaw: 0.0,   pitch: 0.02  },
  ],
  gateViews: {
    landmarkTriangulation: [
      { id: 'south_quay',    x: 0.0,   y: 2.30,  z: 57.5,  yaw: 0.0,     pitch: 0.14 },
      { id: 'west_salt',     x: -53.0, y: 4.826, z: -2.0,  yaw: -1.27,   pitch: 0.16 },
      { id: 'east_drydock',  x: 53.0,  y: 4.826, z: 14.0,  yaw: 1.028,   pitch: 0.16 },
      { id: 'north_bastion', x: 0.0,   y: 4.826, z: -53.5, yaw: PI,      pitch: 0.28 },
    ],
    grayscaleDistricts: [
      { id: 'tidal_quay',      x: 13.5,  y: 1.626, z: 42.0,  yaw: 0.62,  pitch: -0.06 },
      { id: 'salt_alleys',     x: -41.5, y: 1.626, z: 18.0,  yaw: 0.18,  pitch: -0.02 },
      { id: 'drydock_foundry', x: 32.5,  y: 1.626, z: 22.0,  yaw: -0.52, pitch: 0.02  },
      { id: 'north_bastion',   x: -16.0, y: 4.826, z: -42.0, yaw: -0.82, pitch: -0.04 },
    ],
    actorSightline: {
      camera: { x: -16.5, y: 1.626, z: 26.0, yaw: 0.0, pitch: 0.0 },
      targets: [
        { distance: 5.0,  x: -16.5, y: 0.0, z: 21.0 },
        { distance: 16.0, x: -16.5, y: 0.0, z: 10.0 },
        { distance: 30.0, x: -16.5, y: 0.0, z: -4.0 },
      ],
    },
  },
};

// 26 Spawns distributed across ALL 5 districts and ALL 3 elevation tiers (y = 0.0, 3.2, 6.8m).
// Every elevated spawn sits on an open-undercroft deck (bottom >= 2.65m) with solid support underneath!
const spawns = [
  defaultSpawn,
  // South Tidal Quay (ground)
  { x: -16.5, y: 0.0, z: 56.0, yaw: 0.0 },
  { x: 16.5,  y: 0.0, z: 56.0, yaw: 0.0 },
  { x: -18.5, y: 0.0, z: 36.0, yaw: -0.35 },
  { x: 18.5,  y: 0.0, z: 26.0, yaw: 0.35 },
  // Central Astrolabe Plaza (ground)
  { x: -16.5, y: 0.0, z: 16.0, yaw: 0.0 },
  { x: 16.5,  y: 0.0, z: 16.0, yaw: 0.0 },
  { x: -12.0, y: 0.0, z: -2.0, yaw: -0.65 },
  { x: 12.0,  y: 0.0, z: -2.0, yaw: 0.65 },
  { x: 0.0,   y: 0.0, z: -12.0, yaw: PI },
  { x: -22.0, y: 0.0, z: -18.0, yaw: -0.85 },
  { x: 22.0,  y: 0.0, z: -18.0, yaw: 0.85 },
  // West Salt Foundry & Terraced Alleys (ground + 3.2m terrace)
  { x: -41.5, y: 0.0, z: 34.0,  yaw: 0.0 },
  { x: -41.5, y: 0.0, z: 16.0,  yaw: 0.0 },
  { x: -36.0, y: 0.0, z: -19.0, yaw: -0.50 },
  { x: -53.0, y: 3.2, z: 20.0,  yaw: -1.10 },
  { x: -53.0, y: 3.2, z: -10.0, yaw: -1.30 },
  // East Drydock & Bronze Foundry (ground + 3.2m wharf)
  { x: 33.0,  y: 0.0, z: 22.0,  yaw: -0.50 },
  { x: 46.5,  y: 0.0, z: 28.0,  yaw: 0.40 },
  { x: 35.0,  y: 0.0, z: -10.0, yaw: 0.50 },
  { x: 54.0,  y: 3.2, z: 24.0,  yaw: 1.20 },
  { x: 54.0,  y: 3.2, z: -2.0,  yaw: 1.40 },
  // Elevated Double Viaduct (6.8m) & North Bastion Court (3.2m)
  { x: -18.0, y: 6.8, z: 11.5,  yaw: -0.60 },
  { x: 18.0,  y: 6.8, z: 11.5,  yaw: 0.60 },
  { x: -16.0, y: 3.2, z: -36.5, yaw: -0.40 },
  { x: 16.0,  y: 3.2, z: -36.5, yaw: 0.40 },
];

// Perimeter coastal seawalls & cliff retaining enclosure sealing bounds cleanly with open sea horizons!
function buildPerimeterWalls(k, draw) {
  // South Harbor Seawall Balustrade (Z: 61.1..62.0, height = 1.05m so sea estuary vista stays open!)
  addSolid(k, -68.0, 68.0, 61.1, 62.0, 1.05, 0);
  // West Coastal Hillside Wall (X: -68.0..-67.1)
  addSolid(k, -68.0, -67.1, -62.0, 62.0, 4.4, 0);
  // East Maritime Cliff Seawall (X: 67.1..68.0)
  addSolid(k, 67.1, 68.0, -62.0, 62.0, 4.4, 0);
  // North-West & North-East Outer Cliff Parapets flanking the central North Bastion wall (X: -48..+48)
  addSolid(k, -68.0, -48.0, -62.0, -61.1, 4.25, 0);
  addSolid(k, 48.0, 68.0, -62.0, -61.1, 4.25, 0);

  if (!draw) return;

  // South Harbor Quay Balustrade coping + spaced stone bollards
  k.box(0, 0.48, 61.55, 136.0, 0.96, 0.88, PAL.limestoneA, 'stone');
  k.box(0, 1.00, 61.55, 136.2, 0.14, 0.98, PAL.travertine, 'stone');
  for (let x = -60; x <= 60; x += 12) {
    k.box(x, 0.62, 61.55, 1.15, 1.24, 1.05, PAL.travertine, 'stone');
  }
  // West & East Perimeter Retaining Masonry
  k.box(-67.55, 2.2, 0, 0.90, 4.4, 124.0, PAL.limestoneC, 'stone');
  k.box(-67.55, 4.45, 0, 1.05, 0.16, 124.2, PAL.travertine, 'stone');
  k.box(67.55, 2.2, 0, 0.90, 4.4, 124.0, PAL.basaltMid, 'stone');
  k.box(67.55, 4.45, 0, 1.05, 0.16, 124.2, PAL.basaltCap, 'stone');
  // North Outer Flanks
  for (const s of [-1, 1]) {
    k.box(s * 58.0, 2.1, -61.55, 20.0, 4.2, 0.90, s < 0 ? PAL.limestoneA : PAL.basaltMid, 'stone');
    k.box(s * 58.0, 4.26, -61.55, 20.2, 0.16, 1.02, s < 0 ? PAL.travertine : PAL.basaltCap, 'stone');
  }
}

// Hand-set district-differentiated ground paving across the 136m × 124m open world:
// - Warm travertine flagstones in South Quay, Central Plaza & West Salt Alleys
// - Dark maritime slate-basalt slabs in East Drydock & Foundry
// - Dedicated wet-sheen paving strips along the Tidal Lock Canal border (FLAG_WET_PAVE!)
function buildGroundPaving(k, rng, draw) {
  if (!draw) return { batches: 0, triangles: 0 };

  // Continuous mortar sub-base split into 4 rectangles around the Tidal Lock Canal opening [-8.5..8.5, 19.5..43.0]
  // so ZERO sub-base overlaps the canal water surface!
  k.box(0, -0.27, -21.25, 136.4, 0.50, 81.5, PAL.mortarDark, 'pave'); // North of canal: Z -62..+19.5
  k.box(0, -0.27, 52.5,   136.4, 0.50, 19.0, PAL.mortarDark, 'pave'); // South of canal: Z +43.0..+62
  k.box(-38.25, -0.27, 31.25, 59.5, 0.50, 23.6, PAL.mortarDark, 'pave'); // West of canal: X -68..-8.5
  k.box(38.25,  -0.27, 31.25, 59.5, 0.50, 23.6, PAL.mortarDark, 'pave'); // East of canal: X +8.5..+68

  // Architectural flagstone slabs (4m × 4m tiles with subtle warm/cool weathering variation -> ultra-low triangle count!)
  const warmFlags = [PAL.paveA, PAL.paveB, PAL.paveC, PAL.paveD];
  const eastFlags = [PAL.paveSlate, PAL.basaltLight, PAL.basaltMid, 0x62676e];
  const step = 4.0;
  for (let gx = -66; gx <= 66; gx += step) {
    for (let gz = -60; gz <= 60; gz += step) {
      // Skip Tidal Lock Canal water basin
      if (gx > -10.0 && gx < 10.0 && gz > 18.0 && gz < 44.5) continue;
      // Skip solid North Bastion bedrock rear (covered at y = 3.2m)
      if (gx > -47.5 && gx < 47.5 && gz < -40.5) continue;
      // Skip dressed cobblestone hero aprons (authored in finer detail below with zero overlap!)
      if (gx >= -14.0 && gx <= 14.0 && gz >= 46.5 && gz <= 60.5) continue;
      if (gx >= -12.0 && gx <= 12.0 && gz >= -10.0 && gz <= 8.0) continue;
      // Skip wet-sheen quay strip right alongside the canal (handled by wet-paving mesh below!)
      const inWetStrip =
        ((gx >= -12.5 && gx <= -8.5) || (gx >= 8.5 && gx <= 12.5)) && gz >= 19.0 && gz <= 44.0;
      if (inWetStrip) continue;

      const isEast = gx >= 28.0;
      const palette = isEast ? eastFlags : warmFlags;
      const col = palette[(rng() * palette.length) | 0];
      const jitterH = (rng() - 0.5) * 0.008;
      k.box(gx, -0.014 + jitterH, gz, step - 0.08, 0.028, step - 0.08, col, 'pave');
    }
  }

  // Dressed Mediterranean Harbor Mosaic Apron on South Quay (X: -14..+14, Z: 46.5..60.5)
  // Alternating travertine & weathered dark-slate dressed flagstones over recessed dark mortar joints!
  const qStep = 1.4;
  for (let ix = -10; ix <= 10; ix++) {
    for (let iz = 0; iz <= 9; iz++) {
      const qx = ix * qStep;
      const qz = 47.4 + iz * qStep;
      if (qz > 60.6) continue;
      const isBorder = Math.abs(ix) === 3 || Math.abs(ix) === 7 || iz === 0 || iz === 5 || iz === 9;
      const checker = ((ix + iz) & 1) === 0;
      const col = isBorder
        ? (checker ? PAL.paveSlate : PAL.travertine)
        : (checker ? PAL.paveB : (iz % 2 === 0 ? PAL.plinthMid : PAL.paveD));
      k.box(qx, -0.010, qz, qStep - 0.14, 0.024, qStep - 0.14, col, 'pave');
    }
  }

  // Dressed Architectural Courtyard Stonework around Central Sundial Plaza (X: -12..+12, Z: -10..+8)
  const pStep = 2.0;
  for (let ix = -6; ix <= 6; ix++) {
    for (let iz = -5; iz <= 4; iz++) {
      const px = ix * pStep;
      const pz = iz * pStep;
      const ring = Math.hypot(px, pz);
      const isDarkBand = Math.abs(ix) === 4 || Math.abs(iz) === 4 || (ring > 8.6 && ring < 10.6);
      const checker = ((ix + iz) & 1) === 0;
      const col = isDarkBand ? PAL.paveSlate : (checker ? PAL.travertine : PAL.paveC);
      k.box(px, -0.012, pz, pStep - 0.14, 0.024, pStep - 0.14, col, 'pave');
    }
  }

  // Dedicated Wet-Sheen Quay Paving Apron bordering the Tidal Lock Canal (`Solstice / wet paving` -> FLAG_WET_PAVE!)
  const wetRects = [
    [-10.8, 31.25, 3.8, 24.4], // West wet quay strip
    [10.8,  31.25, 3.8, 24.4], // East wet quay strip
    [0.0,   45.0,  25.2, 3.4], // South lock-head wet apron
    [0.0,   17.8,  25.2, 3.0], // North sluice-head wet apron
  ];
  const pos = [];
  const norm = [];
  const col = [];
  const idx = [];
  const baseCol = new T.Color(PAL.paveQuayWet);
  let vOff = 0;
  for (const [cx, cz, w, d] of wetRects) {
    const x0 = cx - w * 0.5, x1 = cx + w * 0.5;
    const z0 = cz - d * 0.5, z1 = cz + d * 0.5;
    const y = 0.005;
    pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
    for (let i = 0; i < 4; i++) {
      norm.push(0, 1, 0);
      col.push(baseCol.r, baseCol.g, baseCol.b);
    }
    idx.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }
  const wetGeom = new T.BufferGeometry();
  wetGeom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  wetGeom.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  wetGeom.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  wetGeom.setIndex(idx);
  wetGeom.computeBoundingSphere();
  wetGeom.computeBoundingBox();

  const wetMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.05,
  });
  wetMat.name = 'Solstice / wet paving';
  wetMat.userData.streetMirror = true;

  const wetMesh = new T.Mesh(wetGeom, wetMat);
  wetMesh.name = 'Solstice / wet quay paving';
  wetMesh.receiveShadow = true;

  const art = artCatalogFor(k.world);
  if (art) {
    wetMesh.userData.artAuditRanges = [
      art.withArt('solstice/paving/wet-quay', () => art.record('geometry', {
        first: 0,
        count: idx.length,
        firstVertex: 0,
        vertexCount: vOff,
        primitive: 'wetQuayApron',
        material: 'paving',
        materialSlot: 0,
      })),
    ];
  }
  k.world.add(wetMesh);
  return { batches: 1, triangles: idx.length / 3 };
}

export function createMap(scene, options = {}) {
  const k = worldKit(scene, options);
  const rng = random(20261224);
  const draw = options.batchGeometry !== false;
  const lightScene = draw ? scene : null;

  k.withArt('solstice/perimeter', () => buildPerimeterWalls(k, draw));
  k.withArt('solstice/landmarks/astrolabe-tower', () => buildAstrolabeBellTower(k, lightScene, draw));
  k.withArt('solstice/landmarks/double-viaduct', () => buildDoubleViaduct(k, lightScene, draw));
  k.withArt('solstice/landmarks/drydock-caravel', () => buildDrydockCaravel(k, lightScene, draw));
  k.withArt('solstice/landmarks/north-bastion', () => buildNorthBastion(k, lightScene, draw));

  k.withArt('solstice/districts/tidal-quay', () => buildTidalQuay(k, lightScene, rng, draw));
  k.withArt('solstice/districts/astrolabe-plaza', () => buildAstrolabePlaza(k, lightScene, rng, draw));
  k.withArt('solstice/districts/salt-alleys', () => buildSaltAlleys(k, lightScene, rng, draw));
  k.withArt('solstice/districts/drydock-foundry', () => buildDrydockFoundry(k, lightScene, rng, draw));
  k.withArt('solstice/craft', () => buildSolsticeCraft(k, rng, draw));

  k.withArt('solstice/vista/coastal', () => buildCoastalVista(k, rng, draw));
  const wetStat = k.withArt('solstice/paving', () => buildGroundPaving(k, rng, draw));

  const stat = k.flush();
  if (wetStat) {
    stat.batches += wetStat.batches;
    stat.triangles += wetStat.triangles;
  }

  const collision = collisionWorld(k.blocks, bounds);
  const validSpawns = spawns.filter(p => !collision.blocked(p.x, p.z, 0.36, (p.y ?? 0) + 0.02, (p.y ?? 0) + 1.76));
  return {
    bounds,
    blocks: k.blocks,
    groundSurface: 'stone',
    stat,
    pois,
    spawnPoints: validSpawns,
    ...collision,
  };
}
