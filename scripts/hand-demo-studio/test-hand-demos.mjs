import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createViewmodel } from '../../src/viewmodel.js';
import { createKnifeViewmodel } from '../../src/knife-viewmodel.js';
import { HAND_POSES } from '../../src/viewmodel-hands.js';
import { STYLE_IDS } from '../../src/viewmodel-styles.js';
import { HAND_DEMO_CATALOG, createHandDemoBuilder } from './hand-demos.js';

const BASELINE_BUDGETS = Object.freeze({
  tactical: [122, 47128],
  luminous: [177, 43922],
  shadow: [136, 47744],
});
const MAX_TRIS_PER_HAND = 25_000;

const GOLDEN_LOCAL_PIVOTS = Object.freeze({
  Wrist:       [ 0.000, -0.056,  0.000],
  PalmDorsal:  [ 0.000,  0.004,  0.025],
  PalmVolar:   [ 0.000,  0.004, -0.025],
  IndexMCP:    [ 0.030,  0.050,  0.002],
  MiddleMCP:   [ 0.009,  0.054,  0.004],
  RingMCP:     [-0.013,  0.050,  0.002],
  PinkyMCP:    [-0.032,  0.042, -0.001],
  ThumbRadial: [ 0.036, -0.032, -0.015],
});

function countOpenBoundaryEdges(mesh) {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const count = idx ? idx.count : pos.count;
  const edges = new Map();
  const keyOf = (vi) => `${Math.round(pos.getX(vi) * 1e5)},${Math.round(pos.getY(vi) * 1e5)},${Math.round(pos.getZ(vi) * 1e5)}`;
  for (let i = 0; i < count; i += 3) {
    const tri = [idx ? idx.getX(i) : i, idx ? idx.getX(i + 1) : i + 1, idx ? idx.getX(i + 2) : i + 2];
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const ka = keyOf(a);
      const kb = keyOf(b);
      if (ka === kb) continue;
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  let open = 0;
  for (const c of edges.values()) {
    if (c === 1) open += 1;
  }
  return open;
}

function surfaceDistance(mesh, point) {
  const tri = new THREE.Triangle();
  const closest = new THREE.Vector3();
  let minSq = Infinity;
  const { index, attributes: { position } } = mesh.geometry;
  const count = index ? index.count : position.count;
  for (let i = 0; i < count; i += 3) {
    tri.a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    tri.b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
    tri.c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
    tri.closestPointToPoint(point, closest);
    minSq = Math.min(minSq, closest.distanceToSquared(point));
  }
  return Math.sqrt(minSq);
}

function firstOpaque(model, screen) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(screen, model.camera);
  return ray.intersectObject(model.rig).find((hit) => !hit.object.material?.transparent)?.object;
}

function probeWristContinuity(model, side) {
  model.scene.updateMatrixWorld(true);
  const hand = model.rig.getObjectByName(`${side}Hand`);
  const sleeve = model.rig.getObjectByName(`${side} sleeve`);
  const wrist = model.rig.getObjectByName(`${side}Wrist`);
  assert.ok(hand && sleeve && wrist, `Missing ${side}Hand / ${side} sleeve / ${side}Wrist`);

  const wristPos = wrist.getWorldPosition(new THREE.Vector3());
  const sleeveEnd = sleeve.localToWorld(new THREE.Vector3(0, 1, 0));
  const anchorErr = sleeveEnd.distanceTo(wristPos);

  const handY = new THREE.Vector3(0, 1, 0).transformDirection(hand.matrixWorld).normalize();
  const sleeveY = new THREE.Vector3(0, 1, 0).transformDirection(sleeve.matrixWorld).normalize();
  const bendDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(handY.dot(sleeveY), -1, 1)));

  const meshes = [];
  for (const grp of [hand, sleeve]) {
    grp.traverse((o) => {
      if (o.isMesh && !o.material?.transparent) meshes.push(o);
    });
  }

  const ray = new THREE.Raycaster();
  const uAxis = new THREE.Vector3().crossVectors(sleeveY, handY);
  if (uAxis.lengthSq() < 1e-6) uAxis.set(1, 0, 0);
  uAxis.normalize();
  const midDir = sleeveY.clone().add(handY).normalize();
  const outDir = new THREE.Vector3().crossVectors(uAxis, midDir).normalize();

  // 1. 360-degree radial closed-shell raycast across 4 axial slices around the wrist pivot (96 rays).
  let radialMisses = 0;
  let radialBackfaces = 0;
  const shifts = [-0.014, -0.006, 0, 0.006];
  for (const shift of shifts) {
    const target = wristPos.clone().addScaledVector(midDir, shift);
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dir = uAxis.clone().multiplyScalar(Math.cos(a)).addScaledVector(outDir, Math.sin(a)).normalize();
      const rayDir = dir.clone().negate();
      ray.set(target.clone().addScaledVector(dir, 0.22), rayDir);
      const hits = ray.intersectObjects(meshes, false);
      if (!hits.length) {
        radialMisses += 1;
      } else {
        const hit = hits[0];
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
        if (n.dot(rayDir) > 0) radialBackfaces += 1;
      }
    }
  }

  // 2. First-person camera-space wrist silhouette integrity (when wrist lies inside viewport).
  const camPos = model.camera.getWorldPosition(new THREE.Vector3());
  const ndc = wristPos.clone().project(model.camera);
  const inView = Math.abs(ndc.x) < 0.98 && Math.abs(ndc.y) < 0.98 && ndc.z > -1 && ndc.z < 1;
  let camMisses = 0;
  let camBackfaces = 0;
  if (inView) {
    const viewDir = wristPos.clone().sub(camPos).normalize();
    const perp = new THREE.Vector3().crossVectors(viewDir, midDir);
    if (perp.lengthSq() > 1e-6) {
      perp.normalize();
      for (const along of [-0.012, -0.006, 0, 0.006]) {
        for (const across of [-0.014, -0.007, 0, 0.007, 0.014]) {
          const p = wristPos.clone().addScaledVector(midDir, along).addScaledVector(perp, across);
          const rDir = p.clone().sub(camPos).normalize();
          ray.set(camPos, rDir);
          const hits = ray.intersectObjects(meshes, false);
          if (!hits.length) {
            camMisses += 1;
          } else {
            const n = hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld).normalize();
            if (n.dot(rDir) > 0) camBackfaces += 1;
          }
        }
      }
    }
  }

  return { anchorErr, scaleY: sleeve.scale.y, bendDeg, radialMisses, radialBackfaces, inView, camMisses, camBackfaces };
}

test('gate sensitivity check: legacy hollow fixture fails wrist checks while integrated production hand passes 100%', (t) => {
  const legacyVM = createViewmodel('rifle', {
    weaponStyle: 'shadow',
    handStyle: 'shadow',
    handBuilder: createHandDemoBuilder('baseline'),
  });
  legacyVM.update(1 / 120, { reload: 0.5 });
  const rLegacy = probeWristContinuity(legacyVM, 'Right');
  const lLegacy = probeWristContinuity(legacyVM, 'Left');
  const legacyOpenEdges = countOpenBoundaryEdges(legacyVM.rig.getObjectByName('Left sleeve').children[0]);

  const prodVM = createViewmodel('rifle', { weaponStyle: 'shadow', handStyle: 'shadow' });
  prodVM.update(1 / 120, { reload: 0.5 });
  const rProd = probeWristContinuity(prodVM, 'Right');
  const lProd = probeWristContinuity(prodVM, 'Left');
  const prodOpenEdges = countOpenBoundaryEdges(prodVM.rig.getObjectByName('LeftForearmSleeve'));

  t.diagnostic(
    `legacy shadow reload=0.5: openEdges=${legacyOpenEdges}, ` +
    `R(bend=${rLegacy.bendDeg.toFixed(1)}°, radMiss=${rLegacy.radialMisses}/96, camMiss=${rLegacy.camMisses}/20), ` +
    `L(bend=${lLegacy.bendDeg.toFixed(1)}°, radMiss=${lLegacy.radialMisses}/96, camMiss=${lLegacy.camMisses}/20) | ` +
    `prod S3: openEdges=${prodOpenEdges}, ` +
    `R(bend=${rProd.bendDeg.toFixed(1)}°, radMiss=${rProd.radialMisses}/96, camMiss=${rProd.camMisses}/20), ` +
    `L(bend=${lProd.bendDeg.toFixed(1)}°, radMiss=${lProd.radialMisses}/96, camMiss=${lProd.camMisses}/20)`,
  );
  assert.ok(legacyOpenEdges > 0, 'Expected legacy sleeve fixture to have open wrist boundary edges');
  assert.ok(rLegacy.radialMisses > 15 && lLegacy.radialMisses > 15, 'Expected legacy wrist fixture to exhibit severe radial gap');
  assert.ok(rLegacy.camMisses > 0 || lLegacy.camMisses > 0, 'Expected legacy wrist fixture to leak camera rays');

  assert.equal(prodOpenEdges, 0, 'Expected production ForearmSleeve to have 0 open edges');
  assert.equal(rProd.radialMisses, 0);
  assert.equal(lProd.radialMisses, 0);
  assert.equal(rProd.camMisses, 0);
  assert.equal(lProd.camMisses, 0);
});

test('all 9 hand demos pass static topology watertightness, pivot locks, budgets, and outward normals', (t) => {
  for (const style of STYLE_IDS) {
    const demos = HAND_DEMO_CATALOG[style].filter((d) => d.id !== 'baseline');
    for (const entry of demos) {
      const builder = createHandDemoBuilder(entry.id);
      let pairMeshes = 0;
      let pairTris = 0;

      for (const side of ['left', 'right']) {
        const mirror = side === 'right' ? -1 : 1;
        const label = side === 'right' ? 'Right' : 'Left';
        const rig = new THREE.Group();
        const hand = builder({ side, style, sleeveParent: rig, extendForearm: true });
        rig.add(hand.root);
        hand.setPose(HAND_POSES.relaxed);
        rig.updateMatrixWorld(true);

        // Frozen anatomical pivots & chirality lock.
        for (const [key, [gx, gy, gz]] of Object.entries(GOLDEN_LOCAL_PIVOTS)) {
          const node = hand.root.getObjectByName(`${label}${key}`);
          assert.ok(node, `${entry.id}/${side}: missing pivot ${label}${key}`);
          assert.ok(node.position.distanceTo(new THREE.Vector3(gx * mirror, gy, gz)) < 1e-6, `${entry.id}/${side} ${key} drifted`);
        }

        // LeftPalmContact < 2mm contract.
        if (side === 'left') {
          const palm = hand.root.getObjectByName('LeftPalm');
          const gapMm = surfaceDistance(palm, new THREE.Vector3(0.007, 0.006, -0.0205)) * 1000;
          assert.ok(gapMm < 2.0, `${entry.id} LeftPalmContact gap ${gapMm.toFixed(3)}mm >= 2mm`);
        }

        // WristBridge & Sleeve watertightness: ZERO open boundary edges on any opaque sleeve/wrist mesh!
        let handTris = 0;
        let boxCount = 0;
        let nailCount = 0;

        for (const part of [hand.root, hand.sleeve]) {
          part.traverse((obj) => {
            if (!obj.isMesh) return;
            const geo = obj.geometry;
            if (geo.type === 'BoxGeometry') boxCount += 1;
            const pos = geo.getAttribute('position');
            const nrm = geo.getAttribute('normal');
            assert.ok(pos && pos.count > 0, `${entry.id}/${side}: empty geometry on ${obj.name}`);
            assert.ok(nrm && nrm.count === pos.count, `${entry.id}/${side}: missing normals on ${obj.name}`);
            for (let i = 0; i < pos.array.length; i++) {
              assert.ok(Number.isFinite(pos.array[i]), `${entry.id}/${side}: non-finite vertex on ${obj.name}`);
            }
            for (let i = 0; i < nrm.count; i++) {
              const l = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
              assert.ok(Number.isFinite(l) && l > 0.01, `${entry.id}/${side}: degenerate normal on ${obj.name}`);
            }
            const idx = geo.getIndex();
            const tris = idx ? idx.count / 3 : pos.count / 3;
            handTris += tris;
            pairTris += tris;
            pairMeshes += 1;

            if (obj.name.endsWith('Nail')) {
              nailCount += 1;
              let avgNz = 0;
              for (let i = 0; i < nrm.count; i++) avgNz += nrm.getZ(i);
              avgNz /= nrm.count;
              assert.ok(avgNz > 0.65, `${entry.id}/${side} ${obj.name} inverted normals`);
            }
          });
        }

        // Strict ZERO open-boundary-edge check on WristBridge, PalmHeelCollar, and all opaque meshes inside sleeve!
        const heelCollar = hand.root.getObjectByName('PalmHeelCollar');
        assert.ok(heelCollar, `${entry.id}/${side}: missing PalmHeelCollar`);
        assert.equal(countOpenBoundaryEdges(heelCollar), 0, `${entry.id}/${side}: PalmHeelCollar has open edges`);

        hand.sleeve.traverse((obj) => {
          if (!obj.isMesh || obj.material?.transparent) return;
          if (obj.geometry.type === 'PlaneGeometry') return;
          const open = countOpenBoundaryEdges(obj);
          assert.equal(open, 0, `${entry.id}/${side}: opaque sleeve/wrist mesh "${obj.name || obj.geometry.type}" has ${open} open boundary edges`);
        });

        assert.equal(boxCount, 0, `${entry.id}/${side}: found BoxGeometry`);
        assert.ok(handTris <= MAX_TRIS_PER_HAND, `${entry.id}/${side}: ${Math.round(handTris)} tris > ${MAX_TRIS_PER_HAND}`);
        if (style === 'shadow') assert.equal(nailCount, 5, `${entry.id}/${side}: expected 5 fingernails`);
      }

      const [maxMeshes, maxTris] = BASELINE_BUDGETS[style];
      t.diagnostic(
        `${entry.code.padEnd(4)} (${style.padEnd(8)}) pair: meshes=${String(pairMeshes).padStart(3)}/${maxMeshes}, ` +
        `tris=${String(Math.round(pairTris)).padStart(5)}/${maxTris}`,
      );
      assert.ok(pairMeshes <= maxMeshes, `${entry.id}: meshes ${pairMeshes} > budget ${maxMeshes}`);
      assert.ok(pairTris <= maxTris, `${entry.id}: tris ${Math.round(pairTris)} > budget ${maxTris}`);
    }
  }
});

test('all 9 hand demos maintain ZERO wrist gaps, ZERO backfaces, <=55° bend, and clear crosshair across rifle, sniper, and knife poses', (t) => {
  const center = new THREE.Vector2(0, 0);
  let totalChecks = 0;
  let worstBend = 0;

  for (const style of STYLE_IDS) {
    const demos = HAND_DEMO_CATALOG[style].filter((d) => d.id !== 'baseline');
    for (const entry of demos) {
      const handBuilder = createHandDemoBuilder(entry.id);

      // 1. Rifle & Sniper across all 3 weapon styles + idle, aim, reload (0.25, 0.50, 0.74), inspect.
      for (const kind of ['rifle', 'sniper']) {
        for (const weaponStyle of STYLE_IDS) {
          const vm = createViewmodel(kind, { weaponStyle, handStyle: style, handBuilder });
          const checks = [
            ['idle', () => { vm.reset(); vm.update(0, { equip: 1 }); }],
            ['aim', () => { vm.reset(); for (let i = 0; i < 30; i++) vm.update(1 / 60, { aim: true }); }],
            ['reload25', () => { vm.reset(); vm.update(1 / 120, { reload: 0.25 }); }],
            ['reload50', () => { vm.reset(); vm.update(1 / 120, { reload: 0.50 }); }],
            ['reload74', () => { vm.reset(); vm.update(1 / 120, { reload: 0.74 }); }],
            ['inspect', () => { vm.reset(); vm.inspect(); for (let i = 0; i < 156; i++) vm.update(1 / 120); }],
          ];
          for (const [poseName, runPose] of checks) {
            runPose();
            vm.camera.updateMatrixWorld();
            for (const side of ['Right', 'Left']) {
              const p = probeWristContinuity(vm, side);
              const ctx = `${entry.code} ${kind}/${weaponStyle} ${poseName} ${side}`;
              assert.ok(p.anchorErr < 1e-4, `${ctx}: sleeve detached by ${p.anchorErr}m`);
              assert.ok(p.scaleY >= 0.30 && p.scaleY <= 0.56, `${ctx}: scaleY ${p.scaleY} out of bounds`);
              assert.ok(p.bendDeg <= 55.0, `${ctx}: wrist bend ${p.bendDeg.toFixed(1)}° > 55°`);
              assert.equal(p.radialMisses, 0, `${ctx}: ${p.radialMisses}/96 radial wrist gap misses`);
              assert.equal(p.radialBackfaces, 0, `${ctx}: ${p.radialBackfaces}/96 radial backface exposures`);
              assert.equal(p.camMisses, 0, `${ctx}: ${p.camMisses}/20 camera-space wrist gap misses`);
              assert.equal(p.camBackfaces, 0, `${ctx}: ${p.camBackfaces}/20 camera-space wrist backfaces`);
              worstBend = Math.max(worstBend, p.bendDeg);
              totalChecks += 1;
            }
            if (poseName !== 'aim') {
              assert.ok(!firstOpaque(vm, center), `${entry.code} ${kind}/${weaponStyle} ${poseName} occluded screen center`);
            }
          }
        }
      }

      // 2. Butterfly knife across idle, slash, heavySlash, inspect.
      const kvm = createKnifeViewmodel({ handStyle: style, knifeStyle: style, handBuilder });
      const knifeChecks = [
        ['idle', () => { kvm.reset(); kvm.update(1 / 60, { equip: 1 }); }],
        ['slash', () => { kvm.reset(); kvm.slash(); for (let i = 0; i < 14; i++) kvm.update(1 / 120, { equip: 1 }); }],
        ['heavy', () => { kvm.reset(); kvm.heavySlash(); for (let i = 0; i < 20; i++) kvm.update(1 / 120, { equip: 1 }); }],
        ['inspect', () => { kvm.reset(); kvm.inspect(true); for (let i = 0; i < 45; i++) kvm.update(1 / 60, { equip: 1 }); }],
      ];
      for (const [poseName, runPose] of knifeChecks) {
        runPose();
        kvm.camera.updateMatrixWorld();
        for (const side of ['Right', 'Left']) {
          const p = probeWristContinuity(kvm, side);
          const ctx = `${entry.code} knife ${poseName} ${side}`;
          assert.ok(p.anchorErr < 1e-4, `${ctx}: sleeve detached by ${p.anchorErr}m`);
          assert.ok(p.scaleY >= 0.30 && p.scaleY <= 0.56, `${ctx}: scaleY ${p.scaleY} out of bounds`);
          assert.ok(p.bendDeg <= 55.0, `${ctx}: wrist bend ${p.bendDeg.toFixed(1)}° > 55°`);
          assert.equal(p.radialMisses, 0, `${ctx}: ${p.radialMisses}/96 radial wrist gap misses`);
          assert.equal(p.radialBackfaces, 0, `${ctx}: ${p.radialBackfaces}/96 radial backface exposures`);
          assert.equal(p.camMisses, 0, `${ctx}: ${p.camMisses}/20 camera-space wrist gap misses`);
          assert.equal(p.camBackfaces, 0, `${ctx}: ${p.camBackfaces}/20 camera-space wrist backfaces`);
          worstBend = Math.max(worstBend, p.bendDeg);
          totalChecks += 1;
        }
      }
    }
  }

  t.diagnostic(`Verified ${totalChecks} full-pose wrist probes across 9 demos (0 gaps, 0 backfaces, maxBend=${worstBend.toFixed(1)}°)`);
});
