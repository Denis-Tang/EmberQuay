import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createViewmodel } from '../../src/viewmodel.js';
import { STYLE_IDS } from '../../src/viewmodel-styles.js';
import { RIFLE_DEMO_CATALOG, createRifleDemoBuilder } from './rifle-demos.js';

function solidSurfaceDistance(root, point) {
  root.updateWorldMatrix(true, true);
  const tri = new THREE.Triangle();
  const closest = new THREE.Vector3();
  let minSq = Infinity;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.material?.transparent) return;
    const { index, attributes: { position } } = o.geometry;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      tri.a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      tri.b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
      tri.c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
      tri.closestPointToPoint(point, closest);
      minSq = Math.min(minSq, closest.distanceToSquared(point));
    }
  });
  return Math.sqrt(minSq);
}

function firstOpaque(model, screen) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(screen, model.camera);
  return ray.intersectObject(model.rig).find((hit) => !hit.object.material?.transparent)?.object;
}

test('all 9 rifle demos + 3 baselines pass geometry, triangle budget (<=15k), mag contact (<2mm), and artGlow gates', (t) => {
  for (const style of STYLE_IDS) {
    for (const entry of RIFLE_DEMO_CATALOG[style]) {
      const label = `${style}:${entry.id}`;
      const clock = { value: 0.75 };
      const build = createRifleDemoBuilder(entry.id);
      const spec = build('rifle', style, clock);
      spec.body.updateMatrixWorld(true);

      assert.equal(spec.body.getObjectByName('LuminousPrecisionDetails'), undefined, `${label} must not mount legacy broad wash`);
      assert.ok(spec.cell.getObjectByName('MagCoreBody'), `${label} missing MagCoreBody`);
      assert.ok(spec.body.getObjectByName('PistolGrip'), `${label} missing PistolGrip`);
      assert.ok(spec.body.getObjectByName('ChargingHandle'), `${label} missing ChargingHandle`);
      assert.ok(spec.body.getObjectByName('TriggerFace'), `${label} missing TriggerFace`);

      let tris = 0;
      let meshes = 0;
      let glowMats = 0;
      spec.body.traverse((o) => {
        if (!o.isMesh) return;
        meshes += 1;
        const pos = o.geometry.getAttribute('position');
        assert.ok(pos && pos.count > 0, `${label} empty position buffer`);
        for (let i = 0; i < pos.array.length; i++) {
          assert.ok(Number.isFinite(pos.array[i]), `${label} non-finite vertex`);
        }
        const idx = o.geometry.getIndex();
        tris += idx ? idx.count / 3 : pos.count / 3;
        if (o.material?.uniforms?.enabled) {
          assert.ok(o.material.uniforms.clock, `${label} focal glow shader missing clock uniform`);
          glowMats += 1;
        }
      });

      t.diagnostic(`${label.padEnd(18)} meshes=${String(meshes).padStart(3)}  tris=${String(Math.round(tris)).padStart(5)}  glowMats=${glowMats}`);
      assert.ok(tris <= 15000, `${label} exceeded 15k tri budget: ${Math.round(tris)}`);
      assert.ok(glowMats > 0, `${label} expected controllable focal glow materials`);

      const contactWorld = spec.reloadSocket.palmContact.clone().applyMatrix4(spec.cell.matrixWorld);
      const gapMm = solidSurfaceDistance(spec.cell, contactWorld) * 1000;
      assert.ok(gapMm < 2.0, `${label} reload palmContact gap ${gapMm.toFixed(3)}mm >= 2mm`);
      spec.dispose();
    }
  }
});

test('all 9 rifle demos preserve locked barrel-to-flash collinearity (<0.5 deg) and screen-center firing aim (<1.0 deg)', () => {
  for (const style of STYLE_IDS) {
    for (const entry of RIFLE_DEMO_CATALOG[style]) {
      const label = `${style}:${entry.id}`;
      const vm = createViewmodel('rifle', {
        weaponStyle: style,
        handStyle: style,
        weaponBuilder: createRifleDemoBuilder(entry.id),
      });

      // Verify artGlow toggle cleanly updates all weapon body emissives (gloves/optics excluded by design).
      vm.artGlow(false);
      let checked = 0;
      const weaponBody = vm.rig.children.find((c) => c.name.startsWith('EQ-17'));
      assert.ok(weaponBody, `${label} missing EQ-17 weapon body group`);
      weaponBody.traverse((o) => {
        if (o.isMesh && o.material?.uniforms?.enabled) {
          assert.equal(o.material.uniforms.enabled.value, 0, `${label} artGlow(false) failed`);
          checked += 1;
        }
      });
      assert.ok(checked > 0, `${label} no glow meshes bound to artGlow`);
      vm.artGlow(true);

      for (const aspect of [16 / 9, 4 / 3]) {
        vm.resize(aspect);
        vm.reset();
        vm.update(0, { equip: 1, aim: false, moving: 0, grounded: true });
        vm.fire();
        vm.scene.updateMatrixWorld(true);
        vm.camera.updateMatrixWorld();

        const flashGroup = vm.scene.getObjectByName('ConicalMuzzleFlash');
        assert.ok(flashGroup, `${label} missing ConicalMuzzleFlash`);

        const proj2D = (worldPos) => {
          const p = worldPos.clone().project(vm.camera);
          return new THREE.Vector2(p.x * aspect, p.y);
        };
        const muzzleLocal = vm.rig.worldToLocal(vm.muzzle());
        const pBreech = proj2D(new THREE.Vector3(0, muzzleLocal.y, 0.15).applyMatrix4(vm.rig.matrixWorld));
        const pMuzzle = proj2D(vm.muzzle());
        const pFlashTip = proj2D(new THREE.Vector3(0, 0, -0.95).applyMatrix4(flashGroup.matrixWorld));
        const pCenter = new THREE.Vector2(0, 0);

        const dirBarrel = pMuzzle.clone().sub(pBreech).normalize();
        const dirFlash = pFlashTip.clone().sub(pMuzzle).normalize();
        const dirCrosshair = pCenter.clone().sub(pMuzzle).normalize();

        const kinkDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(dirBarrel.dot(dirFlash), -1, 1)));
        const errDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(dirFlash.dot(dirCrosshair), -1, 1)));
        assert.ok(kinkDeg < 0.5, `${label} aspect=${aspect.toFixed(2)} kink=${kinkDeg.toFixed(3)} deg >= 0.5`);
        assert.ok(errDeg < 1.0, `${label} aspect=${aspect.toFixed(2)} aimErr=${errDeg.toFixed(3)} deg >= 1.0`);

        // Verify screen center (0,0) is never occluded at idle or during reload!
        vm.reset();
        vm.update(0);
        vm.scene.updateMatrixWorld(true);
        assert.ok(!firstOpaque(vm, pCenter), `${label} occluded screen center at idle`);
        vm.update(1 / 120, { reload: 0.5 });
        vm.scene.updateMatrixWorld(true);
        assert.ok(!firstOpaque(vm, pCenter), `${label} occluded screen center during reload`);
      }

      // Verify Beat 5 charging handle slap kicks back and right fingertips stay outside PistolGrip.
      vm.resize(16 / 9);
      vm.reset();
      vm.update(1 / 120, { reload: 0.735 });
      const ch = vm.scene.getObjectByName('ChargingHandle');
      assert.ok(ch.position.z > 0.008, `${label} ChargingHandle did not kick on Beat 5 slap`);

      vm.reset();
      vm.update(0, { reload: 0.5 });
      vm.scene.updateMatrixWorld(true);
      const grip = vm.rig.getObjectByName('PistolGrip');
      const across = new THREE.Vector3(1, 0, 0).transformDirection(vm.rig.matrixWorld);
      for (const finger of ['Middle', 'Ring', 'Pinky']) {
        const tip = vm.rig.getObjectByName(`Right${finger}Tip`).getWorldPosition(new THREE.Vector3());
        const [side] = new THREE.Raycaster(tip.addScaledVector(across, -0.2), across).intersectObject(grip);
        assert.ok(side && side.distance > 0.2 && side.distance < 0.215, `${label} right ${finger} fingertip silhouette`);
      }
    }
  }
});
