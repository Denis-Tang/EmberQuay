import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Raycaster, Vector3 } from 'three';
import { createBotModelKit } from '../src/bot-model.js';
import { LENS, POLYMER } from '../src/bot-geometry.js';
import { ARCHETYPE_IDS, archetypeForIndex } from '../src/characters/archetypes.js';
import {
  BOOT_SOLE_Y,
  BOOT_SOLE_CENTER,
  BOOT_SOLE_HALF_LENGTH,
} from '../src/characters/field-kit.js';
import { STYLE_IDS, STYLE_CATALOG, getStyleMeta } from '../src/viewmodel-styles.js';

const EXPECTED_SLOTS = ['tactical', 'luminous', 'shadow', 'tactical', 'luminous', 'shadow'];
const SIDES = ['left', 'right'];

function linearToSrgb(c) {
  const v = Math.max(0, c);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function countVisibleGeometry(root) {
  root.updateMatrixWorld(true);
  let meshes = 0;
  let triangles = 0;
  let vertices = 0;
  root.traverseVisible((part) => {
    if (!part.isMesh) return;
    meshes++;
    const geo = part.geometry;
    triangles += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    vertices += geo.attributes.position.count;
  });
  return { meshes, triangles, vertices };
}

function assertHeadVisorRaycast(root, label) {
  root.updateMatrixWorld(true);
  const head = root.getObjectByName('head');
  assert.ok(head, `${label}: missing head node`);
  const surface = (x, y, expected) => {
    const origin = head.localToWorld(new Vector3(x, y, 0.25));
    const direction = head.localToWorld(new Vector3(x, y, 0)).sub(origin).normalize();
    const [hit] = new Raycaster(origin, direction).intersectObject(head);
    assert.ok(hit, `${label}: missing head surface at (${x}, ${y})`);
    const attrs = hit.object.geometry.attributes.botFinish;
    assert.ok(attrs, `${label}: hit mesh missing botFinish attribute`);
    const finish = Array.from(attrs.array.slice(hit.face.a * 4, hit.face.a * 4 + 4));
    assert.deepEqual(
      finish,
      expected.map(Math.fround),
      `${label}: local sample (${x}, ${y}) expected ${expected.join(',')} got ${finish.join(',')}`,
    );
  };
  for (const x of [-0.052, -0.038, -0.023, 0.023, 0.038, 0.052]) {
    for (const y of [0.122, 0.130, 0.140]) {
      surface(x, y, LENS);
    }
  }
  surface(0, 0.140, POLYMER);
}

function analyzeFingerprint(root) {
  root.updateMatrixWorld(true);
  let meshes = 0;
  let triangles = 0;
  let vertices = 0;
  let finishVertices = 0;
  let sumLumaSrgb = 0;
  let sumRough = 0;
  let emissiveVerts = 0;
  let cyanEmissiveVerts = 0;
  let crimsonEmissiveVerts = 0;
  let pearlCeramicVerts = 0;
  let darkCarbonVerts = 0;
  let matteMilitaryVerts = 0;
  let posChecksum = 0;

  const partCounts = new Map();
  const v = new Vector3();

  root.traverseVisible((part) => {
    if (!part.isMesh) return;
    meshes++;
    const geo = part.geometry;
    const pos = geo.attributes.position;
    const col = geo.attributes.color;
    const fin = geo.attributes.botFinish;
    const tris = geo.index ? geo.index.count / 3 : pos.count / 3;
    triangles += tris;
    vertices += pos.count;

    const groupName = part.parent?.name || part.name || 'unnamed';
    partCounts.set(groupName, (partCounts.get(groupName) ?? 0) + pos.count);

    // Lightweight position fingerprint across vertices (handles non-skinned & rest pose).
    const step = Math.max(1, Math.floor(pos.count / 64));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld);
      posChecksum += v.x * 1.13 + v.y * 2.37 + v.z * 3.71;
    }

    if (!col || !fin) return;
    for (let i = 0; i < pos.count; i++) {
      finishVertices++;
      const rLin = col.getX(i);
      const gLin = col.getY(i);
      const bLin = col.getZ(i);
      const r = linearToSrgb(rLin);
      const g = linearToSrgb(gLin);
      const b = linearToSrgb(bLin);
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;

      const rough = fin.getX(i);
      const emissive = fin.getW(i);

      sumLumaSrgb += luma;
      sumRough += rough;

      if (emissive > 0.25) {
        emissiveVerts++;
        if (b > r * 1.35 && g > r * 1.1) {
          cyanEmissiveVerts++;
        } else if (r > g * 1.35 && r > b * 1.2) {
          crimsonEmissiveVerts++;
        }
      } else {
        if (luma > 0.64 && sat < 0.24 && rough <= 0.45) {
          pearlCeramicVerts++;
        }
        if (luma < 0.30) {
          darkCarbonVerts++;
        }
        if (rough >= 0.50 && luma >= 0.22 && luma <= 0.68) {
          matteMilitaryVerts++;
        }
      }
    }
  });

  const denom = Math.max(1, finishVertices);
  return {
    meshes,
    triangles,
    vertices,
    finishVertices,
    meanLumaSrgb: sumLumaSrgb / denom,
    meanRough: sumRough / denom,
    emissiveVerts,
    emissiveRatio: emissiveVerts / denom,
    cyanEmissiveVerts,
    crimsonEmissiveVerts,
    pearlCeramicVerts,
    darkCarbonVerts,
    matteMilitaryVerts,
    posChecksum,
    partCounts,
  };
}

function bootSoleMetrics(root, side) {
  const boot = root.getObjectByName(`${side} boot`);
  assert.ok(boot, `missing ${side} boot`);
  const bootGroup = boot.getObjectByName('Leather field boot with stitched quarters and a lug sole');
  assert.ok(bootGroup && bootGroup.children[0], `missing boot mesh group on ${side} boot`);
  const mesh = bootGroup.children[0];
  const pos = mesh.geometry.attributes.position;
  let minY = Infinity;
  let heelIdx = -1;
  let toeIdx = -1;
  for (let i = 0; i < pos.count; i++) {
    minY = Math.min(minY, pos.getY(i));
  }
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > minY + 1e-6) continue;
    if (heelIdx < 0 || pos.getZ(i) < pos.getZ(heelIdx)) heelIdx = i;
    if (toeIdx < 0 || pos.getZ(i) > pos.getZ(toeIdx)) toeIdx = i;
  }
  assert.ok(heelIdx >= 0 && toeIdx >= 0, `${side} boot: failed to locate sole heel/toe vertices`);
  const v = new Vector3();
  const worldHeel = mesh.localToWorld(mesh.getVertexPosition(heelIdx, v)).toArray();
  const worldToe = mesh.localToWorld(mesh.getVertexPosition(toeIdx, v)).toArray();
  return {
    minY,
    localHeelZ: pos.getZ(heelIdx),
    localToeZ: pos.getZ(toeIdx),
    worldHeel,
    worldToe,
  };
}

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('ARCHETYPE_IDS and 6 default squad slots map 0..5 to [tactical, luminous, shadow, tactical, luminous, shadow]', (t) => {
  assert.deepEqual([...ARCHETYPE_IDS], ['tactical', 'luminous', 'shadow']);
  const mapped = Array.from({ length: 6 }, (_, i) => archetypeForIndex(i));
  assert.deepEqual(mapped, EXPECTED_SLOTS);

  const kit = createBotModelKit();
  t.after(() => kit.dispose());

  for (let i = 0; i < 6; i++) {
    const model = kit.create(i);
    assert.equal(model.archetype, EXPECTED_SLOTS[i], `slot ${i} archetype mismatch`);
    for (const key of ['root', 'muzzle', 'skull', 'pose', 'collapse', 'artPose', 'tall', 'frame', 'visualMuzzle', 'archetype']) {
      assert.notEqual(model[key], undefined, `slot ${i} missing contract property '${key}'`);
    }
  }

  // Explicit archetype override must take precedence over index default.
  for (const archetype of ARCHETYPE_IDS) {
    const m0 = kit.create(0, { archetype });
    const m4 = kit.create(4, { remote: true, archetype });
    assert.equal(m0.archetype, archetype, `explicit archetype ${archetype} on index 0`);
    assert.equal(m4.archetype, archetype, `explicit remote archetype ${archetype} on index 4`);
  }
});

test('mesh count <= 15 and triangle count <= 32000 for all 3 archetypes and 6 slots (standing & remote)', (t) => {
  const kit = createBotModelKit();
  t.after(() => kit.dispose());
  const summary = [];

  for (const archetype of ARCHETYPE_IDS) {
    for (const remote of [false, true]) {
      const model = kit.create(0, { remote, archetype });
      model.pose({ weapon: 'rifle', aim: 0.4 });
      const rifleStats = countVisibleGeometry(model.root);
      assert.ok(
        rifleStats.meshes <= 15 && rifleStats.triangles <= 32000,
        `${archetype} (remote=${remote}, rifle): ${rifleStats.meshes} meshes, ${rifleStats.triangles} triangles`,
      );
      assert.ok(rifleStats.triangles >= 4000, `${archetype} unexpectedly low triangles: ${rifleStats.triangles}`);

      if (remote) {
        model.pose({ weapon: 'knife', motion: false, gait: 0.5, stride: 0.8 });
        const knifeStats = countVisibleGeometry(model.root);
        // Swapping the single two-handed carbine mesh for separate knife + Relaxed free glove adds +1 mesh over the 15-mesh standing budget.
        assert.ok(
          knifeStats.meshes <= 16 && knifeStats.triangles <= 32000,
          `${archetype} (remote=true, knife): ${knifeStats.meshes} meshes, ${knifeStats.triangles} triangles`,
        );
      } else {
        summary.push(`${archetype}: ${rifleStats.meshes} meshes / ${rifleStats.triangles} tris`);
      }
    }
  }

  for (let i = 0; i < 6; i++) {
    for (const remote of [false, true]) {
      const model = kit.create(i, { remote });
      model.pose();
      const stats = countVisibleGeometry(model.root);
      assert.ok(
        stats.meshes <= 15 && stats.triangles <= 32000,
        `slot ${i} (${model.archetype}, remote=${remote}): ${stats.meshes} meshes, ${stats.triangles} triangles`,
      );
    }
  }

  t.diagnostic(`standing budgets -> ${summary.join(' | ')}`);
});

test('each archetype has genuinely distinct geometry and material/color/emissive fingerprint', (t) => {
  const kit = createBotModelKit();
  t.after(() => kit.dispose());

  const fp = {};
  for (const [idx, archetype] of ARCHETYPE_IDS.entries()) {
    const model = kit.create(idx, { archetype });
    model.pose();
    fp[archetype] = analyzeFingerprint(model.root);
  }

  for (const id of ARCHETYPE_IDS) {
    const f = fp[id];
    t.diagnostic(
      `${id}: tris=${f.triangles}, verts=${f.vertices}, meanLuma=${f.meanLumaSrgb.toFixed(3)}, ` +
      `meanRough=${f.meanRough.toFixed(3)}, pearl=${f.pearlCeramicVerts}, dark=${f.darkCarbonVerts}, ` +
      `matte=${f.matteMilitaryVerts}, emissive=${f.emissiveVerts} (cyan=${f.cyanEmissiveVerts}, crimson=${f.crimsonEmissiveVerts})`,
    );
  }

  // Pairwise geometry distinctness (triangles or vertex counts/positions must clearly differ).
  for (const [a, b] of [['tactical', 'luminous'], ['tactical', 'shadow'], ['luminous', 'shadow']]) {
    const triDiff = Math.abs(fp[a].triangles - fp[b].triangles);
    const vertDiff = Math.abs(fp[a].vertices - fp[b].vertices);
    const posDiff = Math.abs(fp[a].posChecksum - fp[b].posChecksum);
    assert.ok(
      triDiff >= 50 || vertDiff >= 50 || posDiff > 0.5,
      `${a} vs ${b} lack distinct geometry (triDiff=${triDiff}, vertDiff=${vertDiff}, posDiff=${posDiff.toFixed(3)})`,
    );
  }

  // Luminous: bright pearl-white ceramic armor + cyan emissive conduits/visor accents.
  assert.ok(
    fp.luminous.pearlCeramicVerts >= 150,
    `luminous should have substantial bright pearl ceramic vertices (got ${fp.luminous.pearlCeramicVerts})`,
  );
  assert.ok(
    fp.luminous.cyanEmissiveVerts >= 24,
    `luminous should have cyan emissive vertices (got ${fp.luminous.cyanEmissiveVerts})`,
  );
  assert.ok(
    fp.luminous.cyanEmissiveVerts > fp.luminous.crimsonEmissiveVerts * 2,
    `luminous emissive should be predominantly cyan (cyan=${fp.luminous.cyanEmissiveVerts}, crimson=${fp.luminous.crimsonEmissiveVerts})`,
  );

  // Shadow: dark obsidian carbon armor/suit + crimson emissive optic/pulse accents.
  assert.ok(
    fp.shadow.darkCarbonVerts >= 300,
    `shadow should have substantial dark carbon vertices (got ${fp.shadow.darkCarbonVerts})`,
  );
  assert.ok(
    fp.shadow.crimsonEmissiveVerts >= 24,
    `shadow should have crimson emissive vertices (got ${fp.shadow.crimsonEmissiveVerts})`,
  );
  assert.ok(
    fp.shadow.crimsonEmissiveVerts > fp.shadow.cyanEmissiveVerts * 2,
    `shadow emissive should be predominantly crimson (crimson=${fp.shadow.crimsonEmissiveVerts}, cyan=${fp.shadow.cyanEmissiveVerts})`,
  );
  assert.ok(
    fp.shadow.meanLumaSrgb < fp.luminous.meanLumaSrgb - 0.05,
    `shadow (${fp.shadow.meanLumaSrgb.toFixed(3)}) should be visibly darker than luminous (${fp.luminous.meanLumaSrgb.toFixed(3)})`,
  );

  // Tactical: matte olive/tan military finish with low/no emissive compared to luminous & shadow.
  assert.ok(
    fp.tactical.emissiveVerts < Math.min(fp.luminous.emissiveVerts, fp.shadow.emissiveVerts),
    `tactical emissive (${fp.tactical.emissiveVerts}) should be lower than luminous (${fp.luminous.emissiveVerts}) and shadow (${fp.shadow.emissiveVerts})`,
  );
  assert.ok(
    fp.tactical.emissiveRatio < 0.01,
    `tactical should have low/no emissive ratio (got ${(fp.tactical.emissiveRatio * 100).toFixed(2)}%)`,
  );
  assert.ok(
    fp.tactical.matteMilitaryVerts >= 500,
    `tactical should have matte military finish vertices (got ${fp.tactical.matteMilitaryVerts})`,
  );
  assert.ok(
    fp.tactical.meanRough > fp.luminous.meanRough + 0.03,
    `tactical roughness (${fp.tactical.meanRough.toFixed(3)}) should be more matte than luminous ceramic (${fp.luminous.meanRough.toFixed(3)})`,
  );
  assert.ok(
    fp.tactical.pearlCeramicVerts < fp.luminous.pearlCeramicVerts * 0.5,
    `tactical (${fp.tactical.pearlCeramicVerts}) should not mimic luminous pearl ceramic mass (${fp.luminous.pearlCeramicVerts})`,
  );
});

test('LENS + POLYMER bridge raycast on head passes for all 3 archetypes and all 6 squad slots', (t) => {
  const kit = createBotModelKit();
  t.after(() => kit.dispose());

  for (const archetype of ARCHETYPE_IDS) {
    for (const idx of [0, 3]) {
      const { root } = kit.create(idx, { archetype });
      assertHeadVisorRaycast(root, `explicit ${archetype} (idx=${idx})`);
    }
  }

  for (let i = 0; i < 6; i++) {
    const model = kit.create(i);
    assertHeadVisorRaycast(model.root, `slot ${i} (${model.archetype})`);
  }
});

test('boot sole contact Row 0 alignment holds for all 3 archetypes and all 6 squad slots', (t) => {
  const kit = createBotModelKit();
  t.after(() => kit.dispose());

  const expectedHeelZ = BOOT_SOLE_CENTER - BOOT_SOLE_HALF_LENGTH;
  const expectedToeZ = BOOT_SOLE_CENTER + BOOT_SOLE_HALF_LENGTH;

  for (let i = 0; i < 6; i++) {
    const model = kit.create(i);
    model.pose({ motion: true });
    model.root.updateMatrixWorld(true);
    const ap = model.artPose();

    for (const side of SIDES) {
      const m = bootSoleMetrics(model.root, side);
      assert.ok(
        Math.abs(m.minY - BOOT_SOLE_Y) < 1e-6,
        `slot ${i} (${model.archetype}) ${side} sole Row 0 Y=${m.minY} != ${BOOT_SOLE_Y}`,
      );
      assert.ok(
        Math.abs(m.localHeelZ - expectedHeelZ) < 1e-6,
        `slot ${i} (${model.archetype}) ${side} heel Z=${m.localHeelZ} != ${expectedHeelZ}`,
      );
      assert.ok(
        Math.abs(m.localToeZ - expectedToeZ) < 1e-6,
        `slot ${i} (${model.archetype}) ${side} toe Z=${m.localToeZ} != ${expectedToeZ}`,
      );
      assert.ok(
        dist3(m.worldHeel, ap[side].heel) < 1e-6 && dist3(m.worldToe, ap[side].toe) < 1e-6,
        `slot ${i} (${model.archetype}) ${side} world sole markers drift from rendered Row 0`,
      );
      assert.ok(
        Math.abs(m.worldHeel[1]) < 1e-4 && Math.abs(m.worldToe[1]) < 1e-4,
        `slot ${i} (${model.archetype}) ${side} standing sole not grounded at y=0`,
      );
    }
  }

  for (const archetype of ARCHETYPE_IDS) {
    const model = kit.create(0, { archetype, remote: true });
    model.pose({ motion: true });
    model.root.updateMatrixWorld(true);
    const ap = model.artPose();
    for (const side of SIDES) {
      const m = bootSoleMetrics(model.root, side);
      assert.ok(Math.abs(m.minY - BOOT_SOLE_Y) < 1e-6, `${archetype} remote ${side} Row 0 Y`);
      assert.ok(
        dist3(m.worldHeel, ap[side].heel) < 1e-6 && dist3(m.worldToe, ap[side].toe) < 1e-6,
        `${archetype} remote ${side} artPose heel/toe alignment`,
      );
    }
  }
});

test('remote free glove intersects cuff during movement and hides on rifle swap for all 3 archetypes', (t) => {
  const kit = createBotModelKit();
  t.after(() => kit.dispose());

  for (const [idx, archetype] of ARCHETYPE_IDS.entries()) {
    const model = kit.create(idx, { remote: true, archetype });
    const glove = model.root.getObjectByName('Relaxed free glove');
    const lower = model.root.getObjectByName('right elbow');
    const cuff = lower?.getObjectByName('Cuff turnback');
    assert.ok(glove, `${archetype}: missing 'Relaxed free glove'`);
    assert.ok(lower, `${archetype}: missing 'right elbow'`);
    assert.ok(cuff, `${archetype}: missing 'Cuff turnback'`);
    assert.equal(glove.visible, false, `${archetype}: glove must start hidden`);

    const inForearm = (part) => {
      const mesh = part.children[0];
      assert.ok(mesh, `${archetype}: missing mesh in ${part.name}`);
      const local = lower.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      return new Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(local);
    };

    for (let step = 0; step < 30; step++) {
      model.root.position.z += 0.04;
      model.pose({
        weapon: 'knife',
        motion: true,
        dt: 1 / 60,
        gait: 1,
        stride: (step * Math.PI) / 15,
        crouch: step / 30,
      });
      model.root.updateMatrixWorld(true);
      assert.equal(glove.visible, true, `${archetype} step ${step}: glove must be visible on knife`);
      const sleeve = inForearm(cuff);
      const hand = inForearm(glove);
      assert.ok(hand.intersectsBox(sleeve), `${archetype} step ${step}: free glove must intersect cuff`);
      assert.ok(
        sleeve.min.y - hand.min.y > 0.09,
        `${archetype} step ${step}: fingers must extend beyond sleeve (${(sleeve.min.y - hand.min.y).toFixed(4)})`,
      );
    }

    model.pose({ weapon: 'rifle' });
    assert.equal(glove.visible, false, `${archetype}: glove must hide on rifle swap`);
  }
});

test('STYLE_CATALOG.character matches STYLE_IDS and STYLE_CATALOG.hand 1-to-1', () => {
  assert.ok(Array.isArray(STYLE_CATALOG.character), 'STYLE_CATALOG.character must be an array');
  assert.equal(STYLE_CATALOG.character.length, STYLE_IDS.length, 'STYLE_CATALOG.character length');
  assert.deepEqual(
    STYLE_CATALOG.character.map((item) => item.id),
    [...STYLE_IDS],
    'STYLE_CATALOG.character ids must match STYLE_IDS',
  );
  assert.deepEqual(
    STYLE_CATALOG.character.map((item) => item.id),
    STYLE_CATALOG.hand.map((item) => item.id),
    'STYLE_CATALOG.character ids must match STYLE_CATALOG.hand 1-to-1',
  );
  assert.deepEqual(
    STYLE_CATALOG.character.map((item) => item.index),
    STYLE_CATALOG.hand.map((item) => item.index),
    'STYLE_CATALOG.character indices must match STYLE_CATALOG.hand 1-to-1',
  );
  for (const item of STYLE_CATALOG.character) {
    assert.ok(typeof item.name === 'string' && item.name.trim().length > 0, `${item.id}: missing name`);
    assert.ok(typeof item.tag === 'string' && item.tag.trim().length > 0, `${item.id}: missing tag`);
    assert.ok(typeof item.desc === 'string' && item.desc.trim().length > 0, `${item.id}: missing desc`);
    assert.deepEqual(getStyleMeta('character', item.id), item, `getStyleMeta('character', '${item.id}')`);
  }
});
