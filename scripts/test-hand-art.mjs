import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import * as THREE from 'three';
import { createArticulatedHand, HAND_POSES } from '../src/viewmodel-hands.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';
import { magazineHold } from '../src/reload-kinetics.js';
import { createViewmodel } from '../src/viewmodel.js';
import { createKnifeViewmodel } from '../src/knife-viewmodel.js';

test('curled finger joints keep a rounded dorsal surface and half-glove nails face outward', () => {
  for (const side of ['left', 'right']) for (const style of STYLE_IDS) {
    const hand = createArticulatedHand({ side, style });
    hand.setPose(HAND_POSES.knifeThrust);
    hand.root.updateMatrixWorld(true);
    for (const { mcp, pip, dip } of Object.values(hand.digits)) {
      for (const [bone, joint] of [[mcp, pip], [pip, dip]]) {
        // Probe halfway around the outside of the bend, where two flat
        // cylinder ends used to leave a wedge missing from the knuckle.
        const outward = bone.getWorldDirection(new THREE.Vector3())
          .add(joint.getWorldDirection(new THREE.Vector3())).normalize();
        const pivot = joint.getWorldPosition(new THREE.Vector3());
        const origin = pivot.clone().addScaledVector(outward, 0.03);
        const ray = new THREE.Raycaster(origin, outward.negate());
        const [surface] = ray.intersectObject(bone.getObjectByName(joint.name + 'Roll'), false);
        assert.ok(surface && surface.point.distanceTo(pivot) > 0.005, style + ' ' + joint.name);
      }
    }
    if (style !== 'shadow') continue;
    let nails = 0;
    hand.root.traverse(obj => {
      if (!obj.name.endsWith('Nail')) return;
      const n = obj.geometry.attributes.normal;
      for (let i = 0; i < n.count; i++) assert.ok(n.getZ(i) > 0.5, obj.name);
      nails++;
    });
    assert.equal(nails, 5);
  }
});

test('agy hands and sleeves baseline fails on any increase in meshes or triangles', t => {
  // bench-hands: c4d658e vs restored agy af0110e, 3 alternating runs each on
  // Cyber + Harbor, high 1920x1080, RTX 4060 Laptop. Valid viewmodel samples
  // rose from 0.52–0.57 to 0.60–0.67 ms. Frame GPU stayed within noise
  // (Harbor 5.12–5.19 vs 5.08–5.11 ms), CPU at most +0.2 ms. Keep full detail.
  const budgets = { tactical: [122, 47128], luminous: [177, 43922], shadow: [136, 47744] };
  for (const style of STYLE_IDS) {
    let meshes = 0, triangles = 0;
    for (const side of ['left', 'right']) {
      const hand = createArticulatedHand({ side, style, extendForearm: true });
      for (const part of [hand.root, hand.sleeve]) part.traverse(obj => {
        if (!obj.isMesh) return;
        const { index, attributes } = obj.geometry;
        triangles += (index?.count ?? attributes.position.count) / 3;
        if (obj.material.vertexColors) assert.equal(attributes.color.count, attributes.position.count);
        meshes++;
      });
    }
    t.diagnostic(style + ' ' + meshes + ' meshes, ' + triangles + ' triangles');
    assert.ok(meshes <= budgets[style][0] && triangles <= budgets[style][1], style);
  }
});

function firstOpaque(model, screen) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(screen, model.camera);
  return ray.intersectObject(model.rig).find(hit => !hit.object.material.transparent)?.object;
}

test('right fingertips sit outside the prop silhouette during the handoff', () => {
  for (const kind of ['rifle', 'sniper']) for (const weaponStyle of STYLE_IDS) {
    const model = createViewmodel(kind, { weaponStyle });
    model.update(0, { reload: .5 });
    model.scene.updateMatrixWorld(true);
    const surface = model.rig.getObjectByName('PistolGrip');
    const across = new THREE.Vector3(1, 0, 0).transformDirection(model.rig.matrixWorld);
    for (const finger of ['Middle', 'Ring', 'Pinky']) {
      const tip = model.rig.getObjectByName('Right' + finger + 'Tip').getWorldPosition(new THREE.Vector3());
      const ray = new THREE.Raycaster(tip.addScaledVector(across, -.2), across);
      const [side] = ray.intersectObject(surface);
      assert.ok(side && side.distance > .2 && side.distance < .215, [kind, weaponStyle, finger].join(' '));
    }
  }
});

test('handoff opens the fingers and keeps the support palm in view without covering the center', () => {
  for (const kind of ['rifle', 'sniper']) for (const weaponStyle of STYLE_IDS) {
    const model = createViewmodel(kind, { weaponStyle });
    model.camera.updateMatrixWorld();
    for (const hand of STYLE_IDS) {
      model.setStyles({ hand });
      const palm = model.rig.getObjectByName('LeftPalm');
      const joint = model.rig.getObjectByName('LeftMiddlePIP');
      model.reset();
      model.update(0);
      const rest = Math.abs(joint.rotation.x);
      // Fingers fan open on approach. Sample the first quarter before the grip closes.
      const { approach, grab, extended, seated } = magazineHold;
      model.update(0, { reload: THREE.MathUtils.lerp(approach, grab, .25) });
      assert.ok(Math.abs(joint.rotation.x) < rest - 0.15);
      for (const aspect of [16 / 9, 3 / 4]) {
        model.resize(aspect);
        for (const reload of [grab, 0.2, extended, 0.5, seated, 0.74]) {
          const label = [kind, weaponStyle, hand, aspect, reload].join(' ');
          model.update(1 / 120, { reload });
          model.scene.updateMatrixWorld(true);
          const point = palm.getWorldPosition(new THREE.Vector3()).project(model.camera);
          assert.ok(Math.abs(point.x) < 0.9 && point.y > -0.94 && point.y < -0.4, label);
          const visible = firstOpaque(model, point);
          assert.ok(visible && palm.parent.getObjectById(visible.id), label + ' palm occluded by ' + visible?.parent.name);
          assert.ok(!firstOpaque(model, new THREE.Vector2()), label + ' center occluded');
        }
      }
    }
  }
});

test('walking reload clears the center between handoff marks, including the seating impulse', () => {
  const center = new THREE.Vector2();
  for (const [kind, duration] of [['rifle', 1.2], ['sniper', 2]]) for (const weaponStyle of STYLE_IDS) {
    const model = createViewmodel(kind, { weaponStyle });
    model.camera.updateMatrixWorld();
    for (const aspect of [16 / 9, 3 / 4]) {
      model.resize(aspect);
      model.reset();
      for (let tick = 1; tick <= duration * 120; tick++) {
        const reload = tick / (duration * 120);
        model.update(1 / 120, { reload, moving: 1 });
        model.scene.updateMatrixWorld(true);
        assert.ok(!firstOpaque(model, center), [kind, weaponStyle, aspect, reload].join(' '));
      }
    }
  }
});

// Firing turns the rig about its muzzle until the bore lock releases (0.42 s). In that window the
// new pose must be exactly the old pose turned about the old muzzle (no other change, at most
// 0.5 rad; test-flash-aim checks where it points). Everywhere else the pose is identical.
test('idle, aim, inspection and fire match af0110e, firing differing only by a turn about the muzzle', async t => {
  // Compare the two viewmodel modules in memory with identical dependencies.
  const base = new URL('../src/viewmodel.js', import.meta.url);
  // Same viewmodel blob as af0110e, reachable from main in a fresh CI checkout.
  const source = execFileSync('git', ['show', '00280e9:src/viewmodel.js'], { encoding: 'utf8' })
    .replace(/from '([^']+)'/g, (_, id) =>
      `from '${id.startsWith('.') ? new URL(id, base).href : import.meta.resolve(id)}'`);
  const baseline = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  let samples = 0, turned = 0;
  for (const kind of ['rifle', 'sniper']) for (const weaponStyle of STYLE_IDS) for (const handStyle of STYLE_IDS) {
    const models = [baseline.createViewmodel, createViewmodel].map(build => build(kind, { weaponStyle, handStyle }));
    const [before, after] = models.map(m => m.rig);
    for (const aspect of [16 / 9, 3 / 4]) for (const action of ['idle', 'aim', 'inspect', 'fire']) {
      for (const model of models) {
        model.resize(aspect);
        model.reset();
        if (action === 'inspect') model.inspect();
        if (action === 'fire') model.fire();
      }
      for (let tick = 0; tick <= (action === 'inspect' ? 324 : 120); tick++) {
        for (const model of models) model.update(tick ? 1 / 120 : 0, { aim: action === 'aim', moving: tick > 60 ? .5 : 0 });
        const label = [kind, weaponStyle, handStyle, aspect, action, tick].join(' ');
        if (action === 'fire' && tick <= Math.ceil(.42 * 120)) {
          const [a, b] = models.map(m => {
            m.scene.updateMatrixWorld(true);
            return m.scene.getObjectByName('ConicalMuzzleFlash').parent.getWorldPosition(new THREE.Vector3());
          });
          assert.ok(a.distanceTo(b) < 1e-12, label + ' muzzle');
          const turn = after.quaternion.clone().multiply(before.quaternion.clone().invert());
          const moved = before.position.clone().sub(a).applyQuaternion(turn).add(a);
          assert.ok(moved.distanceTo(after.position) < 1e-9, label + ' not a pure turn about the muzzle');
          assert.ok(2 * Math.acos(Math.min(1, Math.abs(turn.w))) <= .5, label + ' turn too large');
          turned++;
          samples--;
        } else {
          assert.ok(before.position.equals(after.position) && before.rotation.equals(after.rotation), label);
        }
        samples++;
      }
    }
  }
  t.diagnostic(`${samples} identical non-reload poses, ${turned} firing poses turned about the muzzle`);
});

function probeWristContinuity(rig, camera, side) {
  rig.updateMatrixWorld(true);
  const hand = rig.getObjectByName(`${side}Hand`);
  const sleeve = rig.getObjectByName(`${side} sleeve`);
  const wrist = rig.getObjectByName(`${side}Wrist`);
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

  let radialMisses = 0;
  let radialBackfaces = 0;
  for (const shift of [-0.014, -0.006, 0, 0.006]) {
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
        const n = hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld).normalize();
        if (n.dot(rayDir) > 0) radialBackfaces += 1;
      }
    }
  }

  let camMisses = 0;
  let camBackfaces = 0;
  if (camera) {
    camera.updateMatrixWorld();
    const camPos = camera.getWorldPosition(new THREE.Vector3());
    const ndc = wristPos.clone().project(camera);
    const inView = Math.abs(ndc.x) < 0.98 && Math.abs(ndc.y) < 0.98 && ndc.z > -1 && ndc.z < 1;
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
  }

  return { anchorErr, scaleY: sleeve.scale.y, bendDeg, radialMisses, radialBackfaces, camMisses, camBackfaces };
}

test('wrist continuity gate: zero radial gaps, zero backfaces, exact anchor, and <=55 deg bend across firearms, knife, and armory', (t) => {
  let probes = 0;
  let maxBend = 0;

  for (const handStyle of STYLE_IDS) {
    for (const kind of ['rifle', 'sniper']) {
      for (const weaponStyle of STYLE_IDS) {
        const vm = createViewmodel(kind, { weaponStyle, handStyle });
        const poses = [
          ['idle', () => { vm.reset(); vm.update(0, { equip: 1 }); }],
          ['aim', () => { vm.reset(); for (let i = 0; i < 30; i++) vm.update(1 / 60, { aim: true }); }],
          ['reload25', () => { vm.reset(); vm.update(1 / 120, { reload: 0.25 }); }],
          ['reload50', () => { vm.reset(); vm.update(1 / 120, { reload: 0.50 }); }],
          ['reload74', () => { vm.reset(); vm.update(1 / 120, { reload: 0.74 }); }],
          ['inspect', () => { vm.reset(); vm.inspect(); for (let i = 0; i < 156; i++) vm.update(1 / 120); }],
        ];
        for (const [poseName, apply] of poses) {
          apply();
          for (const side of ['Right', 'Left']) {
            const p = probeWristContinuity(vm.rig, vm.camera, side);
            const ctx = `${handStyle} ${kind}/${weaponStyle} ${poseName} ${side}`;
            assert.ok(p.anchorErr < 1e-4, `${ctx}: sleeve detached by ${p.anchorErr}m`);
            assert.ok(p.scaleY >= 0.30 && p.scaleY <= 0.56, `${ctx}: scaleY ${p.scaleY} out of bounds`);
            assert.ok(p.bendDeg <= 55.0, `${ctx}: wrist bend ${p.bendDeg.toFixed(1)} deg > 55 deg`);
            assert.equal(p.radialMisses, 0, `${ctx}: ${p.radialMisses}/96 radial wrist gap misses`);
            assert.equal(p.radialBackfaces, 0, `${ctx}: ${p.radialBackfaces}/96 radial wrist backfaces`);
            assert.equal(p.camMisses, 0, `${ctx}: ${p.camMisses}/20 camera-space wrist gap misses`);
            assert.equal(p.camBackfaces, 0, `${ctx}: ${p.camBackfaces}/20 camera-space wrist backfaces`);
            maxBend = Math.max(maxBend, p.bendDeg);
            probes += 1;
          }
        }
      }
    }

    const kvm = createKnifeViewmodel({ handStyle, knifeStyle: handStyle });
    const knifePoses = [
      ['idle', () => { kvm.reset(); kvm.update(1 / 60, { equip: 1 }); }],
      ['slash', () => { kvm.reset(); kvm.slash(); for (let i = 0; i < 14; i++) kvm.update(1 / 120, { equip: 1 }); }],
      ['heavy', () => { kvm.reset(); kvm.heavySlash(); for (let i = 0; i < 20; i++) kvm.update(1 / 120, { equip: 1 }); }],
      ['inspect', () => { kvm.reset(); kvm.inspect(true); for (let i = 0; i < 45; i++) kvm.update(1 / 60, { equip: 1 }); }],
    ];
    for (const [poseName, apply] of knifePoses) {
      apply();
      for (const side of ['Right', 'Left']) {
        const p = probeWristContinuity(kvm.rig, kvm.camera, side);
        const ctx = `${handStyle} knife ${poseName} ${side}`;
        assert.ok(p.anchorErr < 1e-4, `${ctx}: sleeve detached by ${p.anchorErr}m`);
        assert.ok(p.scaleY >= 0.30 && p.scaleY <= 0.56, `${ctx}: scaleY ${p.scaleY} out of bounds`);
        assert.ok(p.bendDeg <= 55.0, `${ctx}: wrist bend ${p.bendDeg.toFixed(1)} deg > 55 deg`);
        assert.equal(p.radialMisses, 0, `${ctx}: ${p.radialMisses}/96 radial wrist gap misses`);
        assert.equal(p.radialBackfaces, 0, `${ctx}: ${p.radialBackfaces}/96 radial wrist backfaces`);
        assert.equal(p.camMisses, 0, `${ctx}: ${p.camMisses}/20 camera-space wrist gap misses`);
        assert.equal(p.camBackfaces, 0, `${ctx}: ${p.camBackfaces}/20 camera-space wrist backfaces`);
        maxBend = Math.max(maxBend, p.bendDeg);
        probes += 1;
      }
    }

    // Armory-style standalone showcase rig calling updateSleeve(wristPos, shoulderHint) without dorsalHint.
    const armoryRig = new THREE.Group();
    const leftHand = createArticulatedHand({ side: 'left', style: handStyle, sleeveParent: armoryRig });
    const rightHand = createArticulatedHand({ side: 'right', style: handStyle, sleeveParent: armoryRig });
    armoryRig.add(leftHand.root, rightHand.root);
    leftHand.root.position.set(-0.118, 0.015, 0);
    leftHand.root.rotation.set(-0.55, 0.34, 0.22, 'YXZ');
    rightHand.root.position.set(0.118, 0.015, 0);
    rightHand.root.rotation.set(-0.55, -0.34, -0.22, 'YXZ');
    leftHand.root.updateMatrix();
    rightHand.root.updateMatrix();
    leftHand.updateSleeve(leftHand.wristMarker.position.clone().applyMatrix4(leftHand.root.matrix), new THREE.Vector3(-0.245, -0.255, 0.33));
    rightHand.updateSleeve(rightHand.wristMarker.position.clone().applyMatrix4(rightHand.root.matrix), new THREE.Vector3(0.245, -0.255, 0.33));
    for (const side of ['Right', 'Left']) {
      const p = probeWristContinuity(armoryRig, null, side);
      const ctx = `${handStyle} armory ${side}`;
      assert.ok(p.anchorErr < 1e-4, `${ctx}: sleeve detached by ${p.anchorErr}m`);
      assert.ok(p.bendDeg <= 55.0, `${ctx}: wrist bend ${p.bendDeg.toFixed(1)} deg > 55 deg`);
      assert.equal(p.radialMisses, 0, `${ctx}: ${p.radialMisses}/96 radial wrist gap misses`);
      assert.equal(p.radialBackfaces, 0, `${ctx}: ${p.radialBackfaces}/96 radial wrist backfaces`);
      maxBend = Math.max(maxBend, p.bendDeg);
      probes += 1;
    }
  }

  t.diagnostic(`Verified ${probes} wrist probes across rifle/sniper/knife/armory (0 gaps, 0 backfaces, maxBend=${maxBend.toFixed(1)} deg)`);
});
