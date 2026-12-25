// Unit and adversarial counterexample tests for scripts/gate-aesthetic.mjs.
// Proves the executable aesthetic gate passes well-crafted maps and catches
// P0 comfort violations, flat shoeboxes, fake landmarks, occluded sights, NaN geometry,
// unreachable/congested event hubs, and small maps masquerading as grand open-world maps.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { collisionWorld, worldKit } from '../src/world-kit.js';
import {
  auditDistrict,
  DIMENSION_WEIGHTS,
  evaluateMapAesthetics,
  GRADE_CUTOFFS,
  inspectMaterialPack,
  REFERENCE_ARENA_AREA_SQM,
  TIER_POLICY,
} from './gate-aesthetic.mjs';

const COMPLETE_SYNTHETIC_PBR_PACK = Object.freeze({
  hasPack: true,
  procedural: false,
  profileCount: 7,
  probeCount: 7,
  expectedFiles: 14,
  presentFiles: 14,
  missingFiles: [],
  complete: true,
});

/**
 * Builds a deterministic, well-crafted synthetic 104x88m grand open-world citadel fixture
 * that can be selectively mutated by adversarial counterexamples.
 */
function buildSyntheticGrandMap(opts = {}) {
  const {
    width = 104,
    depth = 88,
    neonVomit = false,
    eyeEmissiveSpam = false,
    eyeNoiseSpam = false,
    flatShoebox = false,
    sparseBoxCitadel = false,
    enclosedCeiling = false,
    fakeLandmarks = false,
    injectNaN = false,
    visualOnlyWalls = false,
    brokenEventNodes = false,
    missingPbrPack = false,
    incompletePbrFiles = false,
    includeVista = true,
    trimInstances = 26_000,
  } = opts;

  const hw = width / 2;
  const hd = depth / 2;
  const bounds = { minX: -hw, maxX: hw, minZ: -hd, maxZ: hd };
  const scene = new T.Scene();
  const k = worldKit(scene, { paintTexture: () => null });

  const cGround = neonVomit ? 0x00ff44 : 0x5c574f;
  const cWall = neonVomit ? 0xff00dd : 0xb8a892;
  const cPlinth = neonVomit ? 0x00ffff : 0x736c63;
  const cRoof = neonVomit ? 0xffff00 : 0x4b7470;
  const cMetal = neonVomit ? 0xff0099 : 0x6b5c49;
  const cWood = neonVomit ? 0x22ff00 : 0x7a573a;
  const cFabric = neonVomit ? 0xff0055 : 0xa66341;

  // Ground paving
  k.box(0, -0.2, 0, width, 0.4, depth, cGround, flatShoebox ? 'stone' : 'pave');

  const landmarks = [
    { id: 'clock-spire', name: 'Clock Spire', center: [0, 0, -18], peakY: 36, radius: 5 },
    { id: 'viaduct', name: 'Solis Viaduct', center: [0, 0, 0], peakY: 13, radius: 5 },
    { id: 'drydock', name: 'Drydock Crane', center: [-30, 0, 12], peakY: 25, radius: 6 },
    { id: 'bazaar', name: 'Amber Bazaar', center: [30, 0, 10], peakY: 15, radius: 6 },
    { id: 'sluice', name: 'Bronze Sluice', center: [0, 0, 32], peakY: 16, radius: 6 },
    { id: 'observatory', name: 'Copper Observatory', center: [28, 0, -30], peakY: 21, radius: 5 },
  ];

  if (flatShoebox) {
    // 4 uniform monotonous monochrome perimeter walls, zero spires, zero upper craft.
    const t = 1.5, h = 8;
    k.box(0, h / 2, -hd + t / 2, width, h, t, 0x808080, 'stone');
    k.box(0, h / 2, hd - t / 2, width, h, t, 0x808080, 'stone');
    k.box(-hw + t / 2, h / 2, 0, t, h, depth, 0x808080, 'stone');
    k.box(hw - t / 2, h / 2, 0, t, h, depth, 0x808080, 'stone');
    k.block(-hw, hw, -hd, -hd + t, h);
    k.block(-hw, hw, hd - t, hd, h);
    k.block(-hw, -hw + t, -hd, hd, h);
    k.block(hw - t, hw, -hd, hd, h);
  } else {
    // Low perimeter parapet with scenic openings
    for (const [x, z, w, d, h] of [
      [-28, -hd + 1, 36, 2, 4.5],
      [28, -hd + 1, 36, 2, 4.5],
      [-hw + 1, -20, 2, 34, 5.2],
      [-hw + 1, 22, 2, 30, 4.0],
      [hw - 1, -20, 2, 34, 5.0],
      [hw - 1, 22, 2, 30, 4.6],
    ]) {
      k.box(x, 0.35, z, w + 0.2, 0.7, d + 0.2, cPlinth, 'stone');
      k.box(x, h / 2, z, w, h, d, cWall, 'plaster');
      k.block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h);
    }

    // Climbable tiered steps / decks (y = 0.8, 1.6, 2.4, 3.2m)
    for (let s = 0; s < 4; s++) {
      const top = (s + 1) * 0.8;
      const sx = -18 + s * 3.2;
      k.box(sx, top / 2, -2, 3.0, top, 3.4, cPlinth, 'stone');
      k.block(sx - 1.5, sx + 1.5, -3.7, -0.3, top);
    }

    // Build 6 real architectural landmarks with plinths, calm eye-level stone/plaster piers,
    // and richly sculpted upper friezes/domes/spires (y > 2.4m) so craft & layering shine.
    const buildTower = (cx, cz, baseW, peakY, matUpper, detailRings = 16) => {
      // Corner piers leaving walkable eye-level clearances
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = cx + sx * (baseW * 0.42);
          const pz = cz + sz * (baseW * 0.42);
          // Detailed plinth below 0.75m
          for (let p = 0; p < 6; p++) {
            const ang = (p / 6) * Math.PI * 2;
            k.box(px + Math.cos(ang) * 0.7, 0.32, pz + Math.sin(ang) * 0.7, 0.45, 0.64, 0.45, cPlinth, 'stone');
          }
          // Calm monolithic shaft across eye level
          k.box(px, 3.0, pz, 1.2, 6.0, 1.2, cWall, 'plaster');
          k.block(px - 0.6, px + 0.6, pz - 0.6, pz + 0.6, 6.0);
        }
      }
      if (!fakeLandmarks) {
        // Upper architectural crown, ribs, cornices, spire (strictly above y = 3.2m)
        const shaftH = Math.max(4, peakY - 9);
        k.box(cx, 5.5 + shaftH / 2, cz, baseW * 0.72, shaftH, baseW * 0.72, cWall, 'stone');
        k.cyl(cx, peakY - 3.5, cz, 0.25, baseW * 0.38, 7.0, cRoof, matUpper, detailRings);
        // Sculpted upper frieze ribs + lantern finials + timber/fabric accents
        for (let r = 0; r < detailRings; r++) {
          const a = (r / detailRings) * Math.PI * 2;
          const rad = baseW * 0.44;
          k.cyl(cx + Math.cos(a) * rad, 5.2 + shaftH * 0.4, cz + Math.sin(a) * rad, 0.14, 0.16, shaftH * 0.65, cMetal, 'metal', 10);
          k.box(cx + Math.cos(a) * (rad + 0.3), 4.6, cz + Math.sin(a) * (rad + 0.3), 0.7, 0.35, 0.7, cWood, 'wood');
          k.sphere(cx + Math.cos(a) * (rad * 0.8), peakY - 6.5, cz + Math.sin(a) * (rad * 0.8), 0.38, 0.38, 0.38, cFabric, 'fabric', 3);
          k.sphere(cx + Math.cos(a) * (rad * 0.95), 4.8 + shaftH * 0.6, cz + Math.sin(a) * (rad * 0.95), 0.24, 0.24, 0.24, cRoof, 'roof', 3);
        }
        // Subtle elevated clock/lantern emissive well above eye height (y > 6m)
        k.box(cx, Math.min(peakY - 4, 14), cz + baseW * 0.38, 1.2, 1.2, 0.15, 0xffc478, 'emissive');
      }
    };

    buildTower(0, -18, 6.5, 36, 'roof', 30);
    buildTower(0, 0, 5.5, 13, 'roof', 24);
    buildTower(-30, 12, 7.0, 25, 'metal', 28);
    buildTower(30, 10, 7.0, 15, 'fabric', 28);
    buildTower(0, 32, 6.5, 16, 'metal', 26);
    buildTower(28, -30, 6.0, 21, 'roof', 26);

    // Sculpted upper viaduct arch span + fine micro-ornaments above y = 3.2m for dense craft & 3-scale hierarchy
    if (!fakeLandmarks) {
      for (let x = -38; x <= 38; x += 6) {
        k.box(x, 3.6, 0, 5.8, 0.8, 4.2, cPlinth, 'stone');
        k.cyl(x, 6.8, 1.9, 0.22, 0.26, 5.6, cMetal, 'metal', 10);
        k.cyl(x, 6.8, -1.9, 0.22, 0.26, 5.6, cMetal, 'metal', 10);
        k.sphere(x, 9.8, 0, 0.55, 0.35, 2.2, cRoof, 'roof', 3);
      }
    }
    // Fine decorative timber/glass bazaar canopy frames above y = 3.0m
    for (let z = -22; z <= 22; z += 4) {
      k.box(22, 3.6, z, 3.6, 0.25, 2.8, cFabric, 'fabric');
      k.box(22, 4.3, z, 2.4, 0.6, 2.0, 0x8ea8b0, 'glass');
      k.box(-22, 3.4, z, 3.2, 0.3, 2.4, cWood, 'wood');
    }
    // Canal water basins
    k.box(0, -0.35, -8, 8, 0.1, 10, 0x3b6670, 'water');
    k.box(0, -0.35, 14, 8, 0.1, 12, 0x3b6670, 'water');
  }

  if (enclosedCeiling) {
    // Solid opaque flat roof sealing the entire sky
    k.box(0, 12, 0, width + 4, 0.8, depth + 4, 0x606060, 'stone');
    k.box(0, 6, -hd + 0.5, width, 12, 1, 0x606060, 'stone');
    k.box(0, 6, hd - 0.5, width, 12, 1, 0x606060, 'stone');
    k.box(-hw + 0.5, 6, 0, 1, 12, depth, 0x606060, 'stone');
    k.box(hw - 0.5, 6, 0, 1, 12, depth, 0x606060, 'stone');
  }

  if (eyeEmissiveSpam) {
    // Blinding glowing walls right at eye level (0.95..1.85m)
    for (let x = -40; x <= 40; x += 4) {
      k.box(x, 1.4, -10, 3.6, 0.9, 0.3, 0xffffff, 'emissive');
      k.box(x, 1.4, 10, 3.6, 0.9, 0.3, 0xffffff, 'emissive');
      k.box(x, 1.4, 22, 3.6, 0.9, 0.3, 0xffffff, 'emissive');
    }
  }

  if (eyeNoiseSpam) {
    // High-frequency black/white micro-clutter spam strictly inside fighter eye band (0.95..1.85m)
    for (let i = 0; i < 650; i++) {
      const gx = -38 + (i % 38) * 2.0;
      const gz = -28 + Math.floor(i / 38) * 3.2;
      const col = i % 2 === 0 ? 0xffffff : 0x050505;
      k.sphere(gx, 1.4, gz, 0.22, 0.22, 0.22, col, 'plaster', 2);
    }
  }

  if (visualOnlyWalls) {
    // Large uncollided opaque walls blocking eye-height sightlines across open streets!
    for (let z = -30; z <= 30; z += 10) {
      k.box(0, 1.5, z, width * 0.85, 2.4, 0.4, 0x7c746a, 'stone');
    }
    for (let x = -35; x <= 35; x += 14) {
      k.box(x, 1.5, 0, 0.4, 2.4, depth * 0.85, 0x7c746a, 'stone');
    }
  }

  if (includeVista && !flatShoebox) {
    // Distant open-world fjord cliffs & lighthouse at ±220m
    k.box(0, 22, -210, 160, 44, 30, 0x6e685f, 'stone');
    k.box(-200, 18, 0, 30, 36, 150, 0x6e685f, 'stone');
    k.box(200, 16, 0, 30, 32, 150, 0x6e685f, 'stone');
    k.cyl(60, 14, 150, 1.8, 3.2, 28, 0xc8beae, 'stone', 12);
  }

  k.flush();

  // Add sculpted meso/micro architectural trim strictly outside fighter eye height (plinth y=0.34m
  // and upper frieze y=3.6..10.5m) via 1 InstancedMesh batch so golden grand maps meet cinema
  // craft density (>= 95 tris/m^2), while sparseBoxCitadel mimics a barebones ~16 tris/m^2 box town.
  const actualTrim = flatShoebox ? 0 : (sparseBoxCitadel ? 3_200 : trimInstances);
  if (actualTrim > 0) {
    const trimGeo = new T.CylinderGeometry(0.11, 0.14, 0.48, 8, 1);
    const trimMat = new T.MeshStandardMaterial({
      name: 'World / stone',
      color: cPlinth,
      roughness: 0.86,
      metalness: 0.04,
    });
    const inst = new T.InstancedMesh(trimGeo, trimMat, actualTrim);
    inst.name = 'Synthetic / architectural trim';
    const dummy = new T.Matrix4();
    const anchors = [
      [0, -18, 3.0],
      [0, 0, 2.5],
      [-30, 12, 3.2],
      [30, 10, 3.2],
      [0, 32, 3.0],
      [28, -30, 2.8],
    ];
    for (let i = 0; i < actualTrim; i++) {
      const [ax, az, rad] = anchors[i % anchors.length];
      const ring = Math.floor(i / anchors.length);
      const ang = (ring * 2.3999632) % (Math.PI * 2);
      const r = rad * (0.78 + ((ring % 5) * 0.05));
      const isPlinth = (i % 4) === 0;
      const py = (isPlinth || fakeLandmarks) ? 0.34 : 3.8 + (ring % 16) * 0.45;
      dummy.makeTranslation(
        Math.max(-hw + 2, Math.min(hw - 2, ax + Math.cos(ang) * r)),
        py,
        Math.max(-hd + 2, Math.min(hd - 2, az + Math.sin(ang) * r)),
      );
      inst.setMatrixAt(i, dummy);
    }
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
  }

  if (injectNaN) {
    const mesh = k.world.children[0];
    mesh.geometry.attributes.position.array[0] = Number.NaN;
  }

  const spawnPoints = [
    { x: -12, z: -26, yaw: 0 },
    { x: 12, z: -26, yaw: 0 },
    { x: -12, z: 24, yaw: Math.PI },
    { x: 12, z: 24, yaw: Math.PI },
  ];

  const eventNodes = brokenEventNodes
    ? [
        // Clustered 2m apart AND trapped inside a solid block / wall
        { id: 'e1', name: 'Trapped 1', position: [-28, 1.3, -hd + 1], baseY: 0, radius: 2 },
        { id: 'e2', name: 'Crowded 2', position: [-27, 1.3, -hd + 1], baseY: 0, radius: 2 },
        { id: 'e3', name: 'Crowded 3', position: [-26, 1.3, -hd + 1], baseY: 0, radius: 2 },
      ]
    : [
        { id: 'clock-spire', name: 'Clock Spire', position: [0, 1.3, -18], baseY: 0, radius: 2.2 },
        { id: 'solis-viaduct', name: 'Solis Viaduct', position: [0, 1.3, 6], baseY: 0, radius: 2.2 },
        { id: 'drydock-quay', name: 'Drydock Quay', position: [-24, 1.3, 18], baseY: 0, radius: 2.2 },
        { id: 'bazaar-court', name: 'Bazaar Court', position: [24, 1.3, -8], baseY: 0, radius: 2.2 },
        { id: 'sluice-pier', name: 'Sluice Pier', position: [0, 1.3, 38], baseY: 0, radius: 2.2 },
      ];

  const world = {
    bounds,
    blocks: k.blocks,
    spawnPoints,
    ...collisionWorld(k.blocks, bounds),
  };

  const materialPack = missingPbrPack
    ? { hasPack: false, procedural: false, profileCount: 0, probeCount: 0, expectedFiles: 0, presentFiles: 0, missingFiles: [], complete: false }
    : incompletePbrFiles
      ? {
          ...COMPLETE_SYNTHETIC_PBR_PACK,
          presentFiles: 12,
          missingFiles: ['stone-surface.webp', 'metal-tone.webp'],
          complete: false,
        }
      : COMPLETE_SYNTHETIC_PBR_PACK;

  return {
    scene,
    world,
    materialPack,
    mapResult: {
      vesperaMeta: {
        id: 'synthetic-grand',
        areaSqm: width * depth,
        landmarks: flatShoebox ? [] : landmarks,
        eventNodes,
      },
    },
  };
}

test('policy invariants: weights sum to 1.00, grand floor >= 2x harbor, grand craft density >= 55 tris/m^2, unknown tier fails closed', () => {
  const sum = Object.values(DIMENSION_WEIGHTS).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `weights sum ${sum} !== 1`);
  assert.equal(REFERENCE_ARENA_AREA_SQM, 3336);
  assert.equal(TIER_POLICY.grand.scale.minAreaSqm, 6672);
  assert.equal(TIER_POLICY.grand.craft.minTrisPerSqm, 55);
  assert.equal(TIER_POLICY.grand.craft.targetTrisPerSqm, 95);
  assert.equal(TIER_POLICY.grand.craft.requireUltraPbrPack, true);
  assert.ok(GRADE_CUTOFFS.S > GRADE_CUTOFFS.A && GRADE_CUTOFFS.A > GRADE_CUTOFFS.B && GRADE_CUTOFFS.B > GRADE_CUTOFFS.C);
  const { scene, world } = buildSyntheticGrandMap({ trimInstances: 0 });
  assert.throws(() => evaluateMapAesthetics({ id: 'bad', scaleClass: 'planetary', scene, world }), RangeError);
});

test('golden grand open-world map passes all 7 dimensions + P0 comfort deterministically with A/S grade', () => {
  const a = buildSyntheticGrandMap();
  const b = buildSyntheticGrandMap();
  const r1 = evaluateMapAesthetics({ id: 'golden', name: 'Golden Grand', scaleClass: 'grand', ...a });
  const r2 = evaluateMapAesthetics({ id: 'golden', name: 'Golden Grand', scaleClass: 'grand', ...b });
  assert.deepEqual(r1, r2, 'evaluator must be 100% deterministic');
  assert.equal(r1.p0Comfort.passed, true, JSON.stringify(r1.p0Comfort));
  assert.deepEqual(r1.vetoes, [], r1.vetoes.join('\n'));
  assert.equal(r1.passed, true);
  assert.ok(r1.grade === 'S' || r1.grade === 'A', `expected A/S grade, got ${r1.grade} (${r1.totalScore})`);
  assert.ok(r1.dimensions.scale.metrics.areaVsHarbor >= 2.7);
  assert.ok(r1.dimensions.landmarkAnchoring.metrics.anchorCoveragePct >= 75);
  assert.ok(r1.dimensions.craft.metrics.trisPerSqm >= 90, `expected >= 90 tris/m^2, got ${r1.dimensions.craft.metrics.trisPerSqm}`);
  assert.ok(r1.dimensions.craft.metrics.microMesoTrimRatio >= 0.85);
  assert.equal(r1.dimensions.craft.metrics.ultraPbrComplete, true);
});

test('P0 hard veto: neon clown vomit fails comfort saturation/chroma ceiling regardless of other scores', () => {
  const fx = buildSyntheticGrandMap({ neonVomit: true, trimInstances: 4_000 });
  const r = evaluateMapAesthetics({ id: 'neon-vomit', scaleClass: 'grand', ...fx });
  assert.equal(r.p0Comfort.passed, false);
  assert.equal(r.passed, false);
  assert.equal(r.grade, 'FAIL');
  assert.ok(r.vetoes.some(v => v.includes('p0_saturation_ceiling')), r.vetoes.join('\n'));
});

test('P0 hard veto: blinding eye-level emissive walls fail p0_emissive_discipline', () => {
  const fx = buildSyntheticGrandMap({ eyeEmissiveSpam: true, trimInstances: 4_000 });
  const r = evaluateMapAesthetics({ id: 'eye-glare', scaleClass: 'grand', ...fx });
  assert.equal(r.p0Comfort.passed, false);
  assert.equal(r.passed, false);
  assert.equal(r.grade, 'FAIL');
  assert.ok(r.vetoes.some(v => v.includes('p0_emissive_discipline')), r.vetoes.join('\n'));
});

test('P0 hard veto: high-frequency checkerboard eye-level clutter fails p0_eye_level_quietness', () => {
  const fx = buildSyntheticGrandMap({ eyeNoiseSpam: true, trimInstances: 4_000 });
  const r = evaluateMapAesthetics({ id: 'eye-noise', scaleClass: 'grand', ...fx });
  assert.equal(r.p0Comfort.passed, false);
  assert.equal(r.passed, false);
  assert.equal(r.grade, 'FAIL');
  assert.ok(r.vetoes.some(v => v.includes('p0_eye_level_quietness')), r.vetoes.join('\n'));
});

test('adversarial flat uniform monochrome shoebox fails silhouette, layering, color/material, landmarks, and craft', () => {
  const fx = buildSyntheticGrandMap({ flatShoebox: true });
  const r = evaluateMapAesthetics({ id: 'shoebox', scaleClass: 'grand', ...fx });
  assert.equal(r.passed, false);
  assert.equal(r.grade, 'FAIL');
  for (const dim of ['silhouette', 'landmarkAnchoring', 'colorAndMaterial', 'craft']) {
    assert.equal(r.dimensions[dim].passed, false, `shoebox should fail ${dim}`);
  }
});

test('adversarial sparse_box_citadel (~16 tris/m^2 blocky landmarks) fails grand craft density and trim gates', () => {
  const fx = buildSyntheticGrandMap({ sparseBoxCitadel: true });
  const r = evaluateMapAesthetics({ id: 'sparse-box-citadel', scaleClass: 'grand', ...fx });
  assert.equal(r.passed, false);
  assert.equal(r.grade, 'FAIL');
  assert.equal(r.p0Comfort.passed, true, JSON.stringify(r.p0Comfort));
  assert.equal(r.dimensions.scale.passed, true);
  assert.equal(r.dimensions.landmarkAnchoring.passed, true);
  assert.equal(r.dimensions.craft.metrics.ultraPbrComplete, true);
  assert.equal(r.dimensions.craft.passed, false);
  assert.ok(
    r.dimensions.craft.metrics.trisPerSqm >= 10 && r.dimensions.craft.metrics.trisPerSqm < 25,
    `expected ~16 tris/m^2 sparse citadel, got ${r.dimensions.craft.metrics.trisPerSqm}`,
  );
  assert.ok(r.vetoes.some(v => v.includes('trisPerSqm')), r.vetoes.join('\n'));
  assert.ok(r.vetoes.some(v => v.includes('playableTrisPerSqm')), r.vetoes.join('\n'));
  assert.ok(r.vetoes.some(v => v.includes('trimTrisPerSqm')), r.vetoes.join('\n'));
});

test('adversarial Ultra PBR pack completeness: missing or incomplete PBR packs fail grand craft while vespera pack passes', async () => {
  const noPackFx = buildSyntheticGrandMap({ missingPbrPack: true, trimInstances: 18_000 });
  const rNoPack = evaluateMapAesthetics({ id: 'no-pbr', scaleClass: 'grand', ...noPackFx });
  assert.equal(rNoPack.passed, false);
  assert.equal(rNoPack.grade, 'FAIL');
  assert.equal(rNoPack.dimensions.craft.passed, false);
  assert.ok(rNoPack.vetoes.some(v => v.includes('ultraPbrPack missing')), rNoPack.vetoes.join('\n'));

  const partialFx = buildSyntheticGrandMap({ incompletePbrFiles: true, trimInstances: 18_000 });
  const rPartial = evaluateMapAesthetics({ id: 'partial-pbr', scaleClass: 'grand', ...partialFx });
  assert.equal(rPartial.passed, false);
  assert.equal(rPartial.grade, 'FAIL');
  assert.equal(rPartial.dimensions.craft.passed, false);
  assert.ok(rPartial.vetoes.some(v => v.includes('ultraPbrPack incomplete')), rPartial.vetoes.join('\n'));

  const livePack = await inspectMaterialPack('vespera');
  assert.equal(livePack.hasPack, true);
  assert.equal(livePack.complete, true);
  assert.ok(livePack.profileCount >= 7, `expected >= 7 vespera profiles, got ${livePack.profileCount}`);
  assert.ok(livePack.probeCount >= 7, `expected >= 7 vespera probes, got ${livePack.probeCount}`);
  assert.equal(livePack.presentFiles, livePack.expectedFiles);
  assert.ok(livePack.presentFiles >= 14);
});

test('adversarial enclosed ceiling box fails open-sky silhouette requirement on grand tier and flat-interior fails arena too', () => {
  const fx = buildSyntheticGrandMap({ enclosedCeiling: true, trimInstances: 4_000 });
  const r = evaluateMapAesthetics({ id: 'sealed-grand', scaleClass: 'grand', ...fx });
  assert.equal(r.passed, false);
  assert.equal(r.dimensions.silhouette.passed, false);
  assert.ok(r.vetoes.some(v => v.includes('skyOpenness')), r.vetoes.join('\n'));

  const flatRoom = buildSyntheticGrandMap({ width: 52, depth: 48, flatShoebox: true, enclosedCeiling: true });
  const rArena = evaluateMapAesthetics({ id: 'flat-room', scaleClass: 'arena', ...flatRoom });
  assert.equal(rArena.passed, false);
  assert.equal(rArena.dimensions.silhouette.passed, false);
});

test('anti-gaming: arena-sized 60x55.6m map cannot pass grand tier scale gate', () => {
  const fx = buildSyntheticGrandMap({ width: 60, depth: 55.6, trimInstances: 4_000 });
  const r = evaluateMapAesthetics({ id: 'fake-grand', scaleClass: 'grand', ...fx });
  assert.equal(r.passed, false);
  assert.equal(r.dimensions.scale.passed, false);
  assert.ok(r.vetoes.some(v => v.includes('areaVsHarbor') || v.includes('footprintAreaSqm')), r.vetoes.join('\n'));
});

test('anti-cheat: fake declared landmarks without real tall geometry are stripped and fail landmarkAnchoring', () => {
  const fx = buildSyntheticGrandMap({ fakeLandmarks: true, trimInstances: 4_000 });
  const r = evaluateMapAesthetics({ id: 'fake-landmarks', scaleClass: 'grand', ...fx });
  assert.equal(r.passed, false);
  assert.equal(r.dimensions.landmarkAnchoring.passed, false);
  assert.equal(r.dimensions.landmarkAnchoring.metrics.landmarkCount, 0);
});

test('P0 integrity & sight parity: NaN vertices and uncollided eye-height walls fail craft and P0', () => {
  const nanFx = buildSyntheticGrandMap({ injectNaN: true, trimInstances: 4_000 });
  const rNan = evaluateMapAesthetics({ id: 'nan-geo', scaleClass: 'grand', ...nanFx });
  assert.equal(rNan.p0Comfort.passed, false);
  assert.equal(rNan.passed, false);
  assert.ok(rNan.vetoes.some(v => v.includes('p0_zero_degenerate_nan')), rNan.vetoes.join('\n'));

  const occFx = buildSyntheticGrandMap({ visualOnlyWalls: true, trimInstances: 4_000 });
  const rOcc = evaluateMapAesthetics({ id: 'visual-only', scaleClass: 'grand', ...occFx });
  assert.equal(rOcc.passed, false);
  assert.equal(rOcc.dimensions.craft.passed, false);
  assert.ok(rOcc.vetoes.some(v => v.includes('visualOnlyPct')), rOcc.vetoes.join('\n'));
});

test('event readiness rejects unreachable, cramped, and congested live-ops event nodes', () => {
  const fx = buildSyntheticGrandMap({ brokenEventNodes: true, trimInstances: 4_000 });
  const r = evaluateMapAesthetics({ id: 'bad-events', scaleClass: 'grand', ...fx });
  assert.equal(r.passed, false);
  assert.equal(r.dimensions.eventReadiness.passed, false);
  assert.ok(r.vetoes.some(v => v.includes('eventReadiness')), r.vetoes.join('\n'));
});

test('live shipped district smoke: harbor passes arena aesthetic gate with reference 3,336 m^2 footprint', async () => {
  const r = await auditDistrict('harbor');
  assert.equal(r.passed, true, r.vetoes.join('\n'));
  assert.equal(r.dimensions.scale.metrics.footprintAreaSqm, REFERENCE_ARENA_AREA_SQM);
  assert.equal(r.dimensions.scale.metrics.areaVsHarbor, 1);
  assert.ok(r.totalScore >= GRADE_CUTOFFS.A, `harbor expected >= A, got ${r.totalScore}`);
  assert.equal(r.dimensions.craft.metrics.ultraPbrComplete, true);
});
