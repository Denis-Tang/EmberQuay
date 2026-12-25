// Interactive 3-phase Live-Ops Event runtime ("潮汐溯光节 · Festival of the Turning Tide")
// for Vespera Lock (`vespera` · 暮钟潮闸城).
// Pure Node-safe (zero DOM dependency), ultra-lean 6-batch instanced rendering,
// 0% eye-level visual-only occlusion, and strict Visual Comfort luminance caps.
import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';
import { VESPERA_PHASES } from './vespera-atmosphere.js';

const TAU = Math.PI * 2;
const clamp = T.MathUtils.clamp;
const lerp = T.MathUtils.lerp;

export const VESPERA_EVENT_PHASES = Object.freeze({
  ebb: {
    id: 'ebb',
    name: '落潮启闸',
    enName: 'Golden Hour Ebb',
    subtitle: '潮汐退稳，钟楼星盘缓转，集市暖灯微亮。',
    astrolabeSpeed: 0.18,
    lanternGlow: 0.35,
    skyLanternFactor: 0.0,
    beaconFactor: 0.16,
    crystalPulse: 0.38,
  },
  convergence: {
    id: 'convergence',
    name: '钟楼鸣潮',
    enName: 'Tide-Bell Convergence',
    subtitle: '星盘加速共振，28盏溯光天灯升空，5处潮汐核待共鸣！',
    astrolabeSpeed: 0.65,
    lanternGlow: 0.78,
    skyLanternFactor: 1.0,
    beaconFactor: 0.96,
    crystalPulse: 1.0,
  },
  solstice: {
    id: 'solstice',
    name: '暮蓝潮汐夜',
    enName: 'Blue-Hour Solstice Finale',
    subtitle: '深蓝暮空与48盏暖铜港灯交映，灯塔光束缓缓掠过海峡。',
    astrolabeSpeed: 0.38,
    lanternGlow: 1.0,
    skyLanternFactor: 0.86,
    beaconFactor: 0.84,
    crystalPulse: 0.85,
  },
});

// Exact 5 ground-reachable multi-flank plazas aligned 1:1 with Vespera world geometry.
// `baseY` = walkable plaza floor height; `position[1] = baseY + 1.3` = floating crystal center.
const EVENT_NODE_SPECS = [
  {
    id: 'clock-spire',
    name: '天文钟楼潮汐核',
    enName: 'Clock Spire Reliquary',
    basePosition: [0, 0, -18],
    baseY: 0,
    position: [0, 1.3, -18],
    radius: 2.2,
    district: '潮汐天文钟楼',
  },
  {
    id: 'solis-viaduct',
    name: '圣曜桥心潮汐核',
    enName: 'Solis Viaduct Reliquary',
    basePosition: [0, 0, 0],
    baseY: 0,
    position: [0, 1.3, 0],
    radius: 2.2,
    district: '圣曜双层石拱高架桥',
  },
  {
    id: 'ironclad-drydock',
    name: '干船坞船首潮汐核',
    enName: 'Drydock Basin Reliquary',
    basePosition: [-23.5, 0, 16.0],
    baseY: 0,
    position: [-23.5, 1.3, 16.0],
    radius: 2.2,
    district: '沉锚干船坞与蒸汽龙门吊',
  },
  {
    id: 'amber-bazaar',
    name: '琥珀喷泉潮汐核',
    enName: 'Bazaar Fountain Reliquary',
    basePosition: [28.0, 0, -10.5],
    baseY: 0,
    position: [28.0, 1.3, -10.5],
    radius: 2.2,
    district: '阶梯琥珀市集与琉璃拱廊',
  },
  {
    id: 'bronze-sluice',
    name: '青铜闸口灯塔核',
    enName: 'Bronze Sluice Reliquary',
    basePosition: [0, 0, 36.8],
    baseY: 0,
    position: [0, 1.3, 36.8],
    radius: 2.2,
    district: '巨型青铜潮汐闸门与望海栈桥',
  },
];

// 6 elevated Viaduct & Sluice Brass Signal Beacons (all strictly above y >= 4.35m).
const SIGNAL_BEACON_POSITIONS = [
  [-28.0, 4.35, -3.1],
  [-12.5, 4.35,  3.1],
  [ 12.5, 4.35, -3.1],
  [ 28.0, 4.35,  3.1],
  [ -9.4, 5.20, 34.8],
  [  9.4, 5.20, 34.8],
];

// 48 warm brass festival lanterns distributed along quays, Viaduct, Bazaar, Drydock,
// Clock Spire approaches & South Sluice promenade — ALL mounted strictly above eye height (y >= 3.35m).
function buildHarborLanternAnchors() {
  const anchors = [];
  for (const z of [-34, -25, -15, -7, 7, 15, 24, 33]) {
    anchors.push([-8.2, 3.35, z]);
    anchors.push([ 8.2, 3.35, z]);
  }
  for (const x of [-38, -22, -6, 6, 22, 38]) {
    anchors.push([x, 5.15, x < 0 ? -3.3 : 3.3]);
  }
  for (const x of [-30, -14, 14, 30]) {
    anchors.push([x, 5.15, x < 0 ? 3.3 : -3.3]);
  }
  for (const [x, y, z] of [
    [18.5, 3.85, -16], [26.0, 3.85, -18], [34.5, 3.85, -14], [38.0, 4.20, -4], [22.0, 3.95, 10],
    [30.0, 4.45, 10],  [38.0, 4.45, 10],  [22.0, 3.95, 20],  [32.0, 4.20, 20], [42.0, 3.85, 14],
  ]) anchors.push([x, y, z]);
  for (const [x, y, z] of [
    [-19.0, 3.65, 10], [-28.0, 4.25, 18], [-39.0, 4.25, 16],
    [-22.0, 3.75, -12], [-34.0, 3.95, -16], [-41.0, 3.85, 4],
  ]) anchors.push([x, y, z]);
  for (const [x, y, z] of [
    [-16.0, 3.45, 38.5], [16.0, 3.45, 38.5], [-28.0, 3.45, 38.5],
    [ 28.0, 3.45, 38.5], [-16.0, 3.65, -32.0], [16.0, 3.65, -32.0],
  ]) anchors.push([x, y, z]);
  return anchors;
}

function makeSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function recordInstances(art, instMesh, groupId, materialName) {
  if (!art) return;
  const g = instMesh.geometry;
  const elements = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
  const rows = [];
  art.withArt(`vespera/events/${groupId}`, () => {
    for (let i = 0; i < instMesh.count; i++) {
      rows.push(art.record('instance', {
        instanceId: i,
        first: i,
        count: 1,
        geometryFirst: 0,
        geometryCount: elements,
        material: materialName,
        materialSlot: 0,
      }));
    }
  });
  instMesh.userData.artAuditInstances = rows;
}

function measureGroupStat(root) {
  let batches = 0, triangles = 0;
  root.traverse(obj => {
    if (!obj.isMesh) return;
    batches += 1;
    const g = obj.geometry;
    const count = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
    triangles += Math.floor(count / 3) * (obj.isInstancedMesh ? obj.count : 1);
  });
  return { batches, triangles };
}

function cloneNodeState(node) {
  return {
    id: node.id,
    name: node.name,
    enName: node.enName,
    position: [...node.position],
    basePosition: [...node.basePosition],
    baseY: node.baseY,
    radius: node.radius,
    activated: node.activated,
    district: node.district,
  };
}

export function createVesperaEvents(scene, context = {}) {
  const { astrolabePivot = null, collisionOnly = false, atmosphere = null } = context;
  let currentPhase = VESPERA_PHASES.includes(context.phase) ? context.phase : 'ebb';

  const nodes = EVENT_NODE_SPECS.map(spec => ({
    ...spec,
    position: [...spec.position],
    basePosition: [...spec.basePosition],
    activated: false,
    pulseAge: -1,
  }));
  const nodeById = new Map(nodes.map(n => [n.id, n]));

  let resonanceBoost = 0;
  let allResonated = false;

  function syncPhaseToAtmosphere(phaseName, opts) {
    if (atmosphere && typeof atmosphere.setPhase === 'function') {
      atmosphere.setPhase(phaseName, opts);
    }
  }

  function getProgress() {
    let activatedCount = 0;
    for (const n of nodes) if (n.activated) activatedCount += 1;
    return { activatedCount, totalCount: nodes.length, allActivated: activatedCount === nodes.length };
  }

  function getEventNodes() {
    return nodes.map(cloneNodeState);
  }

  function triggerBeacon(id) {
    const node = nodeById.get(id);
    if (!node) {
      return { ok: false, node: null, ...getProgress() };
    }
    const wasNew = !node.activated;
    node.activated = true;
    node.pulseAge = 0;
    resonanceBoost = Math.min(1.6, resonanceBoost + (wasNew ? 0.95 : 0.45));
    const progress = getProgress();
    if (progress.allActivated && !allResonated) {
      allResonated = true;
      resonanceBoost = 1.85;
    }
    return { ok: true, newlyActivated: wasNew, node: cloneNodeState(node), ...progress };
  }

  function resetBeacons() {
    for (const n of nodes) {
      n.activated = false;
      n.pulseAge = -1;
    }
    allResonated = false;
    resonanceBoost = 0;
  }

  function findBeaconNear(x, y, z, extraRadius = 0) {
    let best = null, bestD2 = Infinity;
    for (const n of nodes) {
      const dx = x - n.position[0];
      const dy = y - n.position[1];
      const dz = z - n.position[2];
      const r = n.radius + extraRadius;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= r * r && d2 < bestD2) {
        best = n;
        bestD2 = d2;
      }
    }
    return best ? cloneNodeState(best) : null;
  }

  if (collisionOnly || !scene) {
    return {
      group: null,
      phases: VESPERA_PHASES,
      phaseMetadata: VESPERA_EVENT_PHASES,
      getPhase: () => currentPhase,
      setPhase(phaseName, opts) {
        if (!VESPERA_PHASES.includes(phaseName)) return;
        currentPhase = phaseName;
        syncPhaseToAtmosphere(phaseName, opts);
      },
      getEventNodes,
      triggerBeacon,
      resetBeacons,
      findBeaconNear,
      getProgress,
      update() {},
      stat: { batches: 0, triangles: 0 },
      dispose() {},
    };
  }

  const group = new T.Group();
  group.name = 'Vespera Lock / Festival of the Turning Tide events';
  scene.add(group);
  const art = artCatalogFor(group);

  const dummyMat = new T.Matrix4();
  const dummyPos = new T.Vector3();
  const dummyQuat = new T.Quaternion();
  const dummyEuler = new T.Euler();
  const dummyScale = new T.Vector3();
  const tmpCol = new T.Color();

  // --- Batch 1: 5 Fluted Reliquary Bronze Plinths (y <= 0.56m) + 6 Elevated Signal Braziers (y >= 4.35m) ---
  // Turned architectural LatheGeometry pedestal/chalice profile (strictly r >= 0.015 to avoid degenerate tris).
  const fixtureCount = nodes.length + SIGNAL_BEACON_POSITIONS.length;
  const fixtureProfile = [
    [0.02, -0.28], [0.56, -0.28], [0.56, -0.21], [0.47, -0.17],
    [0.44, -0.11], [0.34, -0.02], [0.32,  0.09], [0.40,  0.16],
    [0.46,  0.22], [0.42,  0.28], [0.02,  0.28],
  ].map(([r, y]) => new T.Vector2(r, y));
  const fixtureGeom = new T.LatheGeometry(fixtureProfile, 14);
  const fixtureMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0.62,
    emissive: 0x5c3312,
    emissiveIntensity: 0.14,
  });
  fixtureMat.name = 'Vespera / sculpted reliquary plinths & signal braziers';
  const fixtureInst = new T.InstancedMesh(fixtureGeom, fixtureMat, fixtureCount);
  fixtureInst.name = 'vespera / bronze-fixtures';
  fixtureInst.castShadow = true;
  fixtureInst.receiveShadow = true;
  for (let i = 0; i < nodes.length; i++) {
    const [x, y, z] = nodes[i].basePosition;
    dummyPos.set(x, y + 0.28, z);
    dummyQuat.identity();
    dummyScale.set(1.0, 1.0, 1.0);
    dummyMat.compose(dummyPos, dummyQuat, dummyScale);
    fixtureInst.setMatrixAt(i, dummyMat);
    fixtureInst.setColorAt(i, tmpCol.setHex(0x826d52));
  }
  for (let j = 0; j < SIGNAL_BEACON_POSITIONS.length; j++) {
    const [x, y, z] = SIGNAL_BEACON_POSITIONS[j];
    dummyPos.set(x, y, z);
    dummyQuat.setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI); // flared brazier chalice upward
    dummyScale.set(0.86, 1.20, 0.86);
    dummyMat.compose(dummyPos, dummyQuat, dummyScale);
    fixtureInst.setMatrixAt(nodes.length + j, dummyMat);
    fixtureInst.setColorAt(nodes.length + j, tmpCol.setHex(0x6b5036));
  }
  fixtureInst.instanceMatrix.needsUpdate = true;
  fixtureInst.instanceColor.needsUpdate = true;
  recordInstances(art, fixtureInst, 'bronze-fixtures', fixtureMat.name);
  group.add(fixtureInst);

  // --- Batch 2: 10 Engraved Brass Armillary Gimbal Rings (transparent: true -> 0% eyeSlice) ---
  const gimbalGeom = new T.TorusGeometry(0.48, 0.028, 10, 40);
  const gimbalMat = new T.MeshStandardMaterial({
    color: 0xd4a65a,
    roughness: 0.32,
    metalness: 0.84,
    transparent: true,
    opacity: 0.94,
  });
  gimbalMat.name = 'Vespera / reliquary brass armillary gimbal';
  const gimbalInst = new T.InstancedMesh(gimbalGeom, gimbalMat, nodes.length * 2);
  gimbalInst.name = 'vespera / event-gimbal-rings';
  gimbalInst.frustumCulled = false;
  recordInstances(art, gimbalInst, 'reliquary-gimbals', gimbalMat.name);
  group.add(gimbalInst);

  // --- Batch 3: 5 Faceted Double-Terminated Tide-Core Crystals (transparent: true -> 0% eyeSlice, raycastable!) ---
  const crystalProfile = [
    [0.014, -0.38], [0.16, -0.18], [0.24, 0.0], [0.18, 0.20], [0.014, 0.42],
  ].map(([r, y]) => new T.Vector2(r, y));
  const crystalGeom = new T.LatheGeometry(crystalProfile, 6);
  const crystalMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdca048,
    emissiveIntensity: 0.65,
    roughness: 0.18,
    metalness: 0.18,
    flatShading: true,
    transparent: true,
    opacity: 0.92,
  });
  crystalMat.name = 'Vespera / faceted tide-core reliquary crystal';
  const crystalInst = new T.InstancedMesh(crystalGeom, crystalMat, nodes.length);
  crystalInst.name = 'vespera / event-crystals';
  crystalInst.userData.eventNodeIds = nodes.map(n => n.id);
  crystalInst.frustumCulled = false;
  const colDormant = new T.Color(0x52a8b8);
  const colReady = new T.Color(0xf2b55c);
  const colResonated = new T.Color(0xffe096);
  for (let i = 0; i < nodes.length; i++) crystalInst.setColorAt(i, colDormant);
  crystalInst.instanceColor.needsUpdate = true;
  recordInstances(art, crystalInst, 'reliquary-crystals', crystalMat.name);
  group.add(crystalInst);

  // --- Batch 4: 5 Expanding Golden Resonance Ripple Rings ---
  const rippleGeom = new T.TorusGeometry(1.0, 0.055, 10, 44);
  rippleGeom.rotateX(Math.PI * 0.5);
  const rippleMat = new T.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  rippleMat.name = 'Vespera / resonance ripple ring';
  const rippleInst = new T.InstancedMesh(rippleGeom, rippleMat, nodes.length);
  rippleInst.name = 'vespera / event-ripples';
  rippleInst.frustumCulled = false;
  recordInstances(art, rippleInst, 'reliquary-ripples', rippleMat.name);
  group.add(rippleInst);

  // --- Batch 5: 76 Sculpted Nautical & Sky Lanterns (28 Rising Sky-Lanterns + 48 Harbor Lanterns) ---
  const SKY_LANTERN_COUNT = 28;
  const harborAnchors = buildHarborLanternAnchors();
  const rngLantern = makeSeededRng(42071);
  const skyLanternSeeds = Array.from({ length: SKY_LANTERN_COUNT }, (_, i) => {
    const zone = i % 3;
    const baseX = zone === 0
      ? lerp(16, 42, rngLantern())
      : zone === 1
        ? lerp(-6.2, 6.2, rngLantern())
        : lerp(-18, 22, rngLantern());
    const baseZ = zone === 0
      ? lerp(-18, 20, rngLantern())
      : zone === 1
        ? lerp(-28, 30, rngLantern())
        : lerp(22, 40, rngLantern());
    return {
      x: baseX,
      z: baseZ,
      phase: rngLantern(),
      speed: 0.020 + rngLantern() * 0.015,
      swayR: 0.9 + rngLantern() * 1.4,
      swayFreq: 0.35 + rngLantern() * 0.32,
      scale: 0.84 + rngLantern() * 0.34,
      hex: [0xf7b862, 0xf2a154, 0xffca7a, 0xeb9452][i % 4],
    };
  });

  const lanternBodyCount = SKY_LANTERN_COUNT + harborAnchors.length;
  // Turned tapered bell-lantern silhouette (pinched base ring, swelling glass belly, pagoda crown).
  const lanternProfile = [
    [0.015, -0.28], [0.13, -0.26], [0.16, -0.18], [0.25, -0.02],
    [0.24,  0.14],  [0.16,  0.23], [0.19,  0.26], [0.015,  0.32],
  ].map(([r, y]) => new T.Vector2(r, y));
  const lanternBodyGeom = new T.LatheGeometry(lanternProfile, 10);
  const lanternBodyMat = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.90,
  });
  lanternBodyMat.name = 'Vespera / sculpted festival sky & harbor lantern bodies';
  const lanternBodyInst = new T.InstancedMesh(lanternBodyGeom, lanternBodyMat, lanternBodyCount);
  lanternBodyInst.name = 'vespera / festival-lantern-bodies';
  lanternBodyInst.frustumCulled = false;
  for (let i = 0; i < SKY_LANTERN_COUNT; i++) {
    lanternBodyInst.setColorAt(i, tmpCol.setHex(skyLanternSeeds[i].hex));
  }
  for (let j = 0; j < harborAnchors.length; j++) {
    const [x, y, z] = harborAnchors[j];
    dummyPos.set(x, y, z);
    dummyQuat.identity();
    dummyScale.set(0.58, 0.72, 0.58);
    dummyMat.compose(dummyPos, dummyQuat, dummyScale);
    lanternBodyInst.setMatrixAt(SKY_LANTERN_COUNT + j, dummyMat);
    lanternBodyInst.setColorAt(SKY_LANTERN_COUNT + j, tmpCol.setHex(0xf4bd6e));
  }
  lanternBodyInst.instanceMatrix.needsUpdate = true;
  lanternBodyInst.instanceColor.needsUpdate = true;
  recordInstances(art, lanternBodyInst, 'festival-lantern-bodies', lanternBodyMat.name);
  group.add(lanternBodyInst);

  // --- Batch 6: 82 Soft Comfort-Capped Warm Volumetric Halos (28 Sky + 6 Beacons + 48 Harbor) ---
  // Smooth radial Fresnel-falloff shader dissolves edges to zero alpha (zero flat polygon outline!).
  const haloCount = SKY_LANTERN_COUNT + SIGNAL_BEACON_POSITIONS.length + harborAnchors.length;
  const haloGeom = new T.IcosahedronGeometry(0.74, 2);
  const haloMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { uIntensity: { value: 0.48 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vTint;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(0.95, 0.66, 0.31);
        #endif
        vec4 mvPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
        #endif
        mvPos = modelViewMatrix * mvPos;
        vViewPos = -mvPos.xyz;
        mat3 nMat = mat3(modelViewMatrix);
        #ifdef USE_INSTANCING
          nMat = nMat * mat3(instanceMatrix);
        #endif
        vNormalV = normalize(nMat * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vTint;
      void main() {
        float ndv = clamp(dot(normalize(vNormalV), normalize(vViewPos)), 0.0, 1.0);
        float glow = pow(ndv, 2.35) * uIntensity;
        gl_FragColor = vec4(vTint * glow, glow);
      }
    `,
  });
  haloMat.name = 'Vespera / festival warm volumetric halos';
  const haloInst = new T.InstancedMesh(haloGeom, haloMat, haloCount);
  haloInst.name = 'vespera / festival-warm-halos';
  haloInst.frustumCulled = false;
  for (let i = 0; i < haloCount; i++) haloInst.setColorAt(i, tmpCol.setHex(0xf2a84e));
  haloInst.instanceColor.needsUpdate = true;
  recordInstances(art, haloInst, 'festival-warm-halos', haloMat.name);
  group.add(haloInst);

  const initCfg = VESPERA_EVENT_PHASES[currentPhase];
  let smoothLanternGlow = initCfg.lanternGlow;
  let smoothSkyFactor = initCfg.skyLanternFactor;
  let smoothBeaconFactor = initCfg.beaconFactor;
  let smoothAstroSpeed = initCfg.astrolabeSpeed;
  let smoothCrystalPulse = initCfg.crystalPulse;
  let internalElapsed = 0;
  let disposed = false;

  function applyTransforms(dt, t) {
    const cfg = VESPERA_EVENT_PHASES[currentPhase];
    const alpha = dt > 0 ? 1 - Math.exp(-dt * 2.5) : 1.0;

    smoothLanternGlow = lerp(smoothLanternGlow, cfg.lanternGlow, alpha);
    smoothSkyFactor = lerp(smoothSkyFactor, cfg.skyLanternFactor, alpha);
    smoothBeaconFactor = lerp(smoothBeaconFactor, cfg.beaconFactor, alpha);
    smoothAstroSpeed = lerp(smoothAstroSpeed, cfg.astrolabeSpeed, alpha);
    smoothCrystalPulse = lerp(smoothCrystalPulse, cfg.crystalPulse, alpha);
    if (resonanceBoost > 0.001 && dt > 0) {
      resonanceBoost *= Math.exp(-dt * 0.65);
    }

    // 1. Animate 38m Astral Tide-Clock Spire brass astrolabe crown if provided.
    if (astrolabePivot) {
      const spin = (smoothAstroSpeed + resonanceBoost) * (dt > 0 ? dt : 0);
      astrolabePivot.rotation.y = (astrolabePivot.rotation.y + spin) % TAU;
      if (astrolabePivot.children?.[0]) {
        astrolabePivot.children[0].rotation.x = Math.sin(t * 0.42) * 0.22;
      }
    }

    // 2. Animate 5 Tide-Core Reliquary Crystals, orbiting gimbal rings & resonance ripples.
    fixtureMat.emissiveIntensity = 0.08 + 0.36 * smoothBeaconFactor;
    crystalMat.emissiveIntensity = 0.42 + 0.48 * smoothCrystalPulse + Math.min(0.32, resonanceBoost * 0.18);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const [x, cy, z] = n.position;
      const bob = Math.sin(t * 1.45 + i * 1.25) * 0.09;
      const activeBoost = n.activated ? 1.18 : 1.0;

      dummyPos.set(x, cy + bob, z);
      dummyEuler.set(0.28 * Math.sin(t * 0.9 + i), t * (n.activated ? 1.35 : 0.65) + i, 0.18 * Math.cos(t * 0.8 + i));
      dummyQuat.setFromEuler(dummyEuler);
      dummyScale.setScalar(activeBoost);
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      crystalInst.setMatrixAt(i, dummyMat);

      if (n.activated) {
        tmpCol.copy(colResonated);
      } else {
        tmpCol.copy(colDormant).lerp(colReady, smoothCrystalPulse);
      }
      crystalInst.setColorAt(i, tmpCol);

      for (let r = 0; r < 2; r++) {
        const ringIdx = i * 2 + r;
        const speed = n.activated ? 1.15 : (0.42 + 0.35 * smoothCrystalPulse);
        dummyPos.set(x, cy + bob * 0.6, z);
        if (r === 0) {
          dummyEuler.set(0.55 + Math.sin(t * 0.5 + i) * 0.18, t * speed + i * 0.9, 0.35);
          dummyScale.setScalar(1.0);
        } else {
          dummyEuler.set(-0.62, -t * speed * 1.28 + i * 1.4, Math.PI * 0.42);
          dummyScale.setScalar(0.84);
        }
        dummyQuat.setFromEuler(dummyEuler);
        dummyMat.compose(dummyPos, dummyQuat, dummyScale);
        gimbalInst.setMatrixAt(ringIdx, dummyMat);
      }

      if (n.pulseAge >= 0) {
        n.pulseAge += dt;
        const p = clamp(n.pulseAge / 1.65, 0, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        const radius = 0.45 + ease * 3.6;
        const thin = Math.max(0.001, (1 - p) * 1.15);
        dummyPos.set(x, n.baseY + 0.18 + ease * 1.25, z);
        dummyQuat.identity();
        dummyScale.set(radius, thin, radius);
        if (p >= 1) n.pulseAge = -1;
      } else if (n.activated) {
        const idleR = 0.72 + Math.sin(t * 1.1 + i) * 0.06;
        dummyPos.set(x, n.baseY + 0.62, z);
        dummyQuat.identity();
        dummyScale.set(idleR, 0.45, idleR);
      } else {
        dummyPos.set(x, n.baseY + 0.15, z);
        dummyQuat.identity();
        dummyScale.setScalar(0.001);
      }
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      rippleInst.setMatrixAt(i, dummyMat);
    }
    crystalInst.instanceMatrix.needsUpdate = true;
    crystalInst.instanceColor.needsUpdate = true;
    gimbalInst.instanceMatrix.needsUpdate = true;
    rippleInst.instanceMatrix.needsUpdate = true;

    // 3. Animate 28 Rising Sky-Lanterns + 48 Warm Brass Harbor Lanterns (shared batch 5 & 6).
    for (let i = 0; i < SKY_LANTERN_COUNT; i++) {
      const s = skyLanternSeeds[i];
      const u = (s.phase + t * s.speed) % 1;
      const y = lerp(4.2, 46.0, u);
      const lifeFade = Math.min(clamp(u / 0.12, 0, 1), clamp((1 - u) / 0.16, 0, 1));
      const visScale = smoothSkyFactor * lifeFade * s.scale;
      const sx = s.x + Math.sin(t * s.swayFreq + s.phase * TAU) * s.swayR;
      const sz = s.z + Math.cos(t * s.swayFreq * 0.8 + s.phase * TAU * 1.3) * s.swayR;

      dummyPos.set(sx, y, sz);
      dummyEuler.set(0.05 * Math.sin(t * 0.7 + i), t * 0.25 + i, 0.05 * Math.cos(t * 0.6 + i));
      dummyQuat.setFromEuler(dummyEuler);
      dummyScale.setScalar(Math.max(0.001, visScale));
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      lanternBodyInst.setMatrixAt(i, dummyMat);

      dummyScale.setScalar(Math.max(0.001, visScale * 1.15));
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      haloInst.setMatrixAt(i, dummyMat);
      tmpCol.setHex(0xffb85c).multiplyScalar(clamp(smoothSkyFactor, 0.0, 0.95));
      haloInst.setColorAt(i, tmpCol);
    }

    // 4. 6 Viaduct & Sluice Signal Beacon Volumetric Halos (indices 28..33 in haloInst).
    for (let j = 0; j < SIGNAL_BEACON_POSITIONS.length; j++) {
      const [x, y, z] = SIGNAL_BEACON_POSITIONS[j];
      const breath = 1.0 + 0.05 * Math.sin(t * 1.6 + j * 1.1);
      const sc = Math.max(0.001, (0.36 + 0.96 * smoothBeaconFactor) * breath);
      dummyPos.set(x, y + 0.54, z);
      dummyQuat.identity();
      dummyScale.set(sc, sc * 1.25, sc);
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      const hi = SKY_LANTERN_COUNT + j;
      haloInst.setMatrixAt(hi, dummyMat);
      tmpCol.setHex(0xffae4a).multiplyScalar(clamp(0.18 + 0.92 * smoothBeaconFactor, 0.15, 1.0));
      haloInst.setColorAt(hi, tmpCol);
    }

    // 5. 48 Warm Brass Dock/Viaduct/Bazaar Lanterns (comfort-capped gentle luminance).
    const warmDim = lerp(0.52, 1.0, smoothLanternGlow);
    const dockHaloMult = lerp(0.14, 0.74, smoothLanternGlow);
    const dockHaloScale = lerp(0.55, 0.95, smoothLanternGlow);
    for (let j = 0; j < harborAnchors.length; j++) {
      const [x, y, z] = harborAnchors[j];
      tmpCol.setRGB(0.95 * warmDim, 0.72 * warmDim, 0.38 * warmDim);
      lanternBodyInst.setColorAt(SKY_LANTERN_COUNT + j, tmpCol);

      dummyPos.set(x, y, z);
      dummyQuat.identity();
      dummyScale.setScalar(dockHaloScale);
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      const hi = SKY_LANTERN_COUNT + SIGNAL_BEACON_POSITIONS.length + j;
      haloInst.setMatrixAt(hi, dummyMat);
      tmpCol.setHex(0xf0a64e).multiplyScalar(dockHaloMult);
      haloInst.setColorAt(hi, tmpCol);
    }

    lanternBodyInst.instanceMatrix.needsUpdate = true;
    lanternBodyInst.instanceColor.needsUpdate = true;
    haloInst.instanceMatrix.needsUpdate = true;
    haloInst.instanceColor.needsUpdate = true;
  }

  applyTransforms(0, 0);
  const stat = measureGroupStat(group);

  function setPhase(phaseName, opts = {}) {
    if (!VESPERA_PHASES.includes(phaseName)) return;
    currentPhase = phaseName;
    syncPhaseToAtmosphere(phaseName, opts);
    if (opts.instant) {
      const cfg = VESPERA_EVENT_PHASES[currentPhase];
      smoothLanternGlow = cfg.lanternGlow;
      smoothSkyFactor = cfg.skyLanternFactor;
      smoothBeaconFactor = cfg.beaconFactor;
      smoothAstroSpeed = cfg.astrolabeSpeed;
      smoothCrystalPulse = cfg.crystalPulse;
      applyTransforms(0, internalElapsed);
    }
  }

  function update(dt = 0, elapsed) {
    if (disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (Number.isFinite(elapsed)) {
      internalElapsed = elapsed;
    } else {
      internalElapsed += safeDt;
    }
    applyTransforms(safeDt, internalElapsed);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    const resources = new Set();
    group.traverse(obj => {
      if (obj.isInstancedMesh) resources.add(obj);
      if (obj.geometry) resources.add(obj.geometry);
      if (obj.material) resources.add(obj.material);
    });
    for (const res of resources) res.dispose?.();
  }

  return {
    group,
    phases: VESPERA_PHASES,
    phaseMetadata: VESPERA_EVENT_PHASES,
    getPhase: () => currentPhase,
    setPhase,
    getEventNodes,
    triggerBeacon,
    resetBeacons,
    findBeaconNear,
    getProgress,
    update,
    stat,
    dispose,
  };
}
