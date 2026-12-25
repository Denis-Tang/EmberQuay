import * as T from 'three';
import { collisionWorld, worldKit } from './world-kit.js';
import { frontage } from './facades.js';
import { signPainter } from './cyber-props.js';
import {
  buildAstralClockSpire,
  buildBronzeSluiceGate,
  buildSolisViaduct,
} from './vespera-landmarks.js';
import {
  buildAmberBazaar,
  buildCanalAndCover,
  buildIroncladDrydock,
  buildNorthRidge,
  buildPaving,
} from './vespera-districts.js';
import { createVesperaAtmosphere } from './vespera-atmosphere.js';
import { createVesperaEvents } from './vespera-events.js';

const PI = Math.PI;
const HALF = PI * 0.5;

export const VESPERA_BOUNDS = Object.freeze({
  minX: -52,
  maxX: 52,
  minZ: -44,
  maxZ: 44,
});

export const VESPERA_LANDMARKS = Object.freeze([
  {
    id: 'clock-spire',
    name: '潮汐天文钟楼',
    enName: 'Astral Tide-Clock Spire',
    center: [0, 0, -18],
    radius: 7.5,
    peakY: 38.0,
    focusEye: [-15.5, 6.2, -5.2],
    focusTarget: [0, 17.5, -18],
  },
  {
    id: 'solis-viaduct',
    name: '圣曜双层石拱高架桥',
    enName: 'Solis Double-Arch Viaduct',
    center: [0, 3.2, 0],
    radius: 16.0,
    peakY: 12.7,
    focusEye: [-18.0, 4.85, 0.2],
    focusTarget: [6.0, 5.6, -1.2],
  },
  {
    id: 'ironclad-drydock',
    name: '沉锚干船坞与蒸汽巨型龙门吊',
    enName: 'Ironclad Drydock & Steam Gantry Crane',
    center: [-33.0, 0, 16.5],
    radius: 14.0,
    peakY: 26.7,
    focusEye: [-21.5, 5.4, 36.5],
    focusTarget: [-33.0, 9.6, 16.5],
  },
  {
    id: 'amber-bazaar',
    name: '阶梯琥珀市集与琉璃拱廊',
    enName: 'Terraced Amber Bazaar & Glass-Vaulted Arcade',
    center: [32.0, 0, 15.0],
    radius: 14.0,
    peakY: 14.25,
    focusEye: [32.0, 2.2, 28.2],
    focusTarget: [32.0, 4.4, 13.5],
  },
  {
    id: 'bronze-sluice',
    name: '巨型青铜潮汐闸门与望海灯塔栈桥',
    enName: 'Grand Bronze Sluice Gate & Beacon Pier',
    center: [0, 0, 35.0],
    radius: 15.0,
    peakY: 13.5,
    focusEye: [0, 2.15, 20.2],
    focusTarget: [0, 5.8, 36.5],
  },
  {
    id: 'north-observatory',
    name: '旧城山崖缆车站与红铜观测穹顶',
    enName: 'Cliffside Funicular Terminus & Copper Observatory',
    center: [28.0, 0, -35.5],
    radius: 14.0,
    peakY: 19.8,
    focusEye: [19.5, 2.2, -23.5],
    focusTarget: [28.0, 11.4, -35.5],
  },
]);

// Opens on the East Canal Quay promenade with 38m straight forward runway facing Solis Viaduct & 38m Clock Spire.
export const defaultSpawn = { x: 10.3, z: 30.0, yaw: 0 };

// 10 cinematic & verification camera shots (includes EmberQuay's mandatory vista/facade/quay/lane keys).
export const shots = {
  // Primary establishing vista looking North across Central Lock Pier, Solis Viaduct & 38m Clock Spire.
  vista: { x: -2.6, y: 2.35, z: 38.6, yaw: -0.04, pitch: 0.14, fov: 66 },
  // Clean open East Waterfront avenue framing East Beacon Keeper's Hall (satisfies visualStaging 3.6m & 11.6m).
  facade: { x: 24.5, y: 1.72, z: 32.5, yaw: -HALF, pitch: 0.06, fov: 65 },
  // Panoramic South-West Drydock & Sluice waterfront view capturing the schooner hull & 26.7m vermilion gantry crane.
  quay: { x: -21.5, y: 5.4, z: 36.5, yaw: 0.52, pitch: 0.18, fov: 66 },
  // Street-level walkable lane shot (playerFits at y=0) through the sunlit Bazaar Glass Arcade & market stalls.
  lane: { x: 32.0, y: 1.626, z: 25.2, yaw: 0, pitch: 0.08, fov: 65 },
  // Six dedicated landmark showcase vantages (all raycast-verified unobstructed):
  clockSpire: { x: -15.5, y: 6.2, z: -5.2, yaw: -0.88, pitch: 0.51, fov: 66 },
  solisViaduct: { x: -18.0, y: 4.85, z: 0.2, yaw: -1.52, pitch: 0.06, fov: 66 },
  ironcladDrydock: { x: -21.5, y: 5.4, z: 36.5, yaw: 0.52, pitch: 0.18, fov: 66 },
  amberBazaar: { x: 32.0, y: 2.2, z: 28.2, yaw: 0, pitch: 0.15, fov: 66 },
  bronzeSluice: { x: 0.0, y: 2.15, z: 20.2, yaw: PI, pitch: 0.14, fov: 66 },
  northObservatory: { x: 19.2, y: 2.15, z: -23.2, yaw: -0.64, pitch: 0.36, fov: 66 },
};

// 24 well-spaced, sheltered spawns across all 6 districts with >= 6m unobstructed forward sightline.
const rawSpawns = [
  defaultSpawn,
  // South Sluice Promenade & Waterfront (4)
  { x: -2.4, z: 39.2, yaw: 0 },
  { x: -27.5, z: 39.2, yaw: 0.35 },
  { x: 28.5, z: 39.2, yaw: -0.35 },
  // Central Lock Pier & Canal Crossings (4)
  { x: -3.2, z: 0.8, yaw: HALF },
  { x: 3.2, z: -0.8, yaw: -HALF },
  { x: -2.4, z: 19.6, yaw: 0.2 },
  { x: 2.4, z: -36.5, yaw: PI },
  // Ironclad Drydock & West Quay (4)
  { x: -19.2, z: 24.4, yaw: 0.82 },
  { x: -46.8, z: 26.8, yaw: -0.65 },
  { x: -47.2, z: -5.8, yaw: PI },
  { x: -26.5, z: -13.5, yaw: 0.28 },
  // Terraced Amber Bazaar & Glass Arcade (4)
  { x: 32.0, z: 24.8, yaw: 0 },
  { x: 46.5, z: 27.2, yaw: 0.62 },
  { x: 21.8, z: -7.6, yaw: -0.45 },
  { x: 35.8, z: -15.5, yaw: HALF },
  // Astral Clock Spire & Mid-North Quays (4)
  { x: -12.6, z: -18.0, yaw: 0 },
  { x: 10.6, z: -18.0, yaw: PI },
  { x: -36.5, z: -27.5, yaw: -0.85 },
  { x: 37.8, z: -28.0, yaw: 0.85 },
  // North Ridge Funicular & Observatory (4)
  { x: -28.0, z: -36.2, yaw: PI },
  { x: -19.2, z: -36.2, yaw: -HALF },
  { x: 18.8, z: -36.2, yaw: HALF },
  { x: 40.2, z: -39.2, yaw: PI - 0.35 },
];

function countSceneGeometry(scene) {
  let batches = 0;
  let triangles = 0;
  if (!scene) return { batches, triangles };
  scene.traverse(obj => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry;
    const instances = obj.isInstancedMesh ? obj.count : 1;
    const { start, count } = g.drawRange;
    const totalIdx = g.index?.count ?? g.attributes.position?.count ?? 0;
    const limit = Math.min(start + count, totalIdx);
    const mat = obj.material;
    if (Array.isArray(mat)) {
      for (const group of g.groups) {
        const lo = Math.max(start, group.start);
        const hi = Math.min(limit, group.start + group.count);
        if (mat[group.materialIndex]?.visible && instances && lo < hi) {
          batches += 1;
          triangles += Math.floor((hi - lo) / 3) * instances;
        }
      }
    } else if (mat?.visible !== false && instances && start < limit) {
      batches += 1;
      triangles += Math.floor((limit - start) / 3) * instances;
    }
  });
  return { batches, triangles };
}

export function createMap(scene, options = {}) {
  const collisionOnly = options?.batchGeometry === false || !scene;
  const hostScene = scene ?? new T.Scene();
  const k = worldKit(hostScene, { ...options, batchGeometry: !collisionOnly });
  k.world.name = 'Vespera Lock / static geometry';
  const bounds = { ...VESPERA_BOUNDS };
  const draw = !collisionOnly;

  // Build all 6 landmarks + 3 surrounding districts + canal basins + perimeter + tactical cover + paving.
  // All k.block() collision calls execute unconditionally and deterministically regardless of draw!
  const { astrolabePivot } = buildAstralClockSpire(draw ? hostScene : null, k, draw);
  buildSolisViaduct(k, draw);
  buildBronzeSluiceGate(k, draw);
  buildIroncladDrydock(k, draw);
  buildAmberBazaar(k, draw);
  buildNorthRidge(k, draw);
  buildCanalAndCover(k, draw);
  buildPaving(k, draw);

  // Flush batched static geometry from worldKit.
  const kitStat = k.flush();

  // Single shared wayfinding plaque atlas (strictly above eye height y >= 2.5m, flush on stone lintels & sluice crest).
  const canPaintSigns = draw && (typeof options?.paintTexture === 'function' || typeof document !== 'undefined');
  if (canPaintSigns) {
    const signs = signPainter(k.world, k.paintTexture);
    k.withArt('vespera/signs/wayfinding', () => {
      const style = { panel: '#26343d' };
      // Hero double-sided harbor crest plaques crowning the central South Sluice Mechanism Bridge (y = 8.75m)
      signs.put(frontage(k, 0, 33.54, PI), 0, 8.75, 0.03, 2.45, 1.12, 'VESPERA LOCK', 'ASTRAL HARBOR  ·  EST. 1894', '#eec476', style);
      signs.put(frontage(k, 0, 36.46, 0), 0, 8.75, 0.03, 2.45, 1.12, 'VESPERA LOCK', 'ASTRAL HARBOR  ·  EST. 1894', '#eec476', style);
      // District wayfinding plaques on primary landmark portals (clear of bracket lamps, quoins & window shutters!)
      signs.put(frontage(k, 14.2, 32.36, PI), 0, 3.65, 0.08, 2.8, 0.88, 'VESPERA LOCK', 'BRONZE SLUICE  ·  07', '#e5ba73', style);
      signs.put(frontage(k, 4.3, -13.38, 0), 0, 2.52, 0.08, 2.05, 0.64, 'ASTRAL SPIRE', 'TIDE-CLOCK  ·  38M', '#e5ba73', style);
      signs.put(frontage(k, 8.4, 2.92, 0), 0, 2.58, 0.08, 1.9, 0.62, 'SOLIS VIADUCT', 'UPPER DECK  ·  3.2M', '#d9c08d', style);
      signs.put(frontage(k, -44.2, -9.48, 0), 0, 2.28, 0.08, 2.8, 0.68, 'IRONCLAD DRYDOCK', 'STEAM GANTRY  ·  WEST', '#e59d78', style);
      signs.put(frontage(k, 12.78, -16.5, -HALF), 0, 2.24, 0.08, 2.6, 0.64, 'AMBER BAZAAR', 'GLASS ARCADE  ·  EAST', '#e5ba73', style);
      signs.put(frontage(k, -28.0, -37.98, 0), 0, 3.55, 0.08, 3.2, 0.96, 'CLIFF FUNICULAR', 'NORTH RIDGE  ·  OBSERVATORY', '#9ad1c8', style);
    });
    signs.flush();
    k.world.children.at(-1).name = 'Vespera Lock / wayfinding plaques';
  }

  // Extract material dictionary from flushed worldKit meshes for callers & diagnostics.
  const materials = {};
  for (const child of k.world.children) {
    if (child.isMesh && child.material?.name?.startsWith('World / ')) {
      const key = child.material.name.slice('World / '.length);
      materials[key] = child.material;
    }
  }

  // Mount cinema-grade open-world atmosphere & 3-phase Live-Ops Event runtime (@lookdev modules).
  const atmosphere = createVesperaAtmosphere(draw ? hostScene : null, { bounds, collisionOnly });
  const events = createVesperaEvents(draw ? hostScene : null, {
    astrolabePivot,
    bounds,
    collisionOnly,
    atmosphere,
  });

  // Reconcile exact scene batches & triangles across worldKit + astrolabe + atmosphere + events
  // so test-districts.mjs & test-map-surfaces.mjs assertions match 100%.
  const stat = draw ? countSceneGeometry(hostScene) : kitStat;

  const collision = collisionWorld(k.blocks, bounds);
  const spawnPoints = rawSpawns.filter(s => !collision.blocked(s.x, s.z, 0.42));

  let lastElapsed = 0;
  function update(dt = 0, elapsed) {
    const safeDt = Number.isFinite(dt) && dt >= 0 ? Math.min(dt, 0.25) : 0;
    const t = Number.isFinite(elapsed) ? elapsed : lastElapsed + safeDt;
    lastElapsed = t;
    atmosphere?.update?.(safeDt, t);
    events?.update?.(safeDt, t);
    // Gentle inner-ring counter-rotation on the brass astrolabe if present
    if (astrolabePivot) {
      for (const child of astrolabePivot.children) {
        if (child.userData?.ringIndex === 1) {
          child.rotation.z = 0.35 + t * 0.28;
        }
      }
    }
  }

  // Compatibility bridge for match-scene.js which calls landscape.update(elapsed).
  let prevLandscapeT = 0;
  const landscape = {
    update(elapsed = 0) {
      const dt = elapsed >= prevLandscapeT ? Math.min(0.1, elapsed - prevLandscapeT) : 0.016;
      prevLandscapeT = elapsed;
      update(dt, elapsed);
    },
  };

  function dispose() {
    events?.dispose?.();
    atmosphere?.dispose?.();
    if (astrolabePivot) {
      astrolabePivot.removeFromParent();
      const mats = new Set();
      astrolabePivot.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) mats.add(obj.material);
      });
      for (const m of mats) m.dispose();
    }
  }

  const vesperaMeta = {
    id: 'vespera',
    name: '暮钟潮闸城',
    enName: 'VESPERA LOCK',
    scale: 'grand',
    areaSqm: 9152,
    scaleVsHarbor: 2.74,
    landmarks: VESPERA_LANDMARKS.map(l => ({ ...l })),
    eventNodes: events?.getEventNodes?.() ?? [],
    setEventPhase: (phase, opts) => events?.setPhase?.(phase, opts),
    getEventPhase: () => events?.getPhase?.() ?? 'ebb',
    triggerBeacon: id => events?.triggerBeacon?.(id),
    atmosphere,
    events,
  };

  return {
    group: k.world,
    world: k.world,
    bounds,
    blocks: k.blocks,
    stat,
    ready: undefined,
    spawnPoints,
    playerSpawn: defaultSpawn,
    shots,
    reflectionY: -0.55,
    groundSurface: 'stone',
    materials,
    update,
    landscape,
    dispose,
    vesperaMeta,
    ...collision,
  };
}
