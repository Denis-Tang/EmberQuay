import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createViewmodel } from '../src/viewmodel.js';
import { buildWeaponModel } from '../src/viewmodel-weapons.js';
import { createConicalMuzzleFlash } from '../src/weapon-fx.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';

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

test('all 3 assault rifles use CF guide lines (no full-body wash), hero magazines (<2mm reload contact), and stay under 15k tris', () => {
  for (const style of STYLE_IDS) {
    const clock = { value: 0.75 };
    const spec = buildWeaponModel('rifle', style, clock);
    spec.body.updateMatrixWorld(true);

    assert.equal(
      spec.body.getObjectByName('LuminousPrecisionDetails'),
      undefined,
      `rifle:${style} should not mount legacy broad full-body LuminousPrecisionDetails wash`,
    );
    assert.ok(spec.cell.getObjectByName('MagCoreBody'), `rifle:${style} missing hero magazine MagCoreBody`);

    let tris = 0;
    let glowMats = 0;
    spec.body.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.getAttribute('position');
      const idx = o.geometry.getIndex();
      tris += idx ? idx.count / 3 : pos.count / 3;
      if (o.material?.uniforms?.enabled) {
        assert.ok(o.material.uniforms.clock, `rifle:${style} energy shader missing clock uniform`);
        glowMats += 1;
      }
    });

    assert.ok(tris <= 15000, `rifle:${style} triangle budget exceeded: ${Math.round(tris)} > 15000`);
    assert.ok(glowMats > 0, `rifle:${style} expected controllable CF guide-line glow materials`);

    const contactWorld = spec.reloadSocket.palmContact.clone().applyMatrix4(spec.cell.matrixWorld);
    const gapMm = solidSurfaceDistance(spec.cell, contactWorld) * 1000;
    assert.ok(gapMm < 2.0, `rifle:${style} Reload cell solid palmContact gap ${gapMm.toFixed(3)}mm >= 2mm`);
    spec.dispose();
  }
});

test('rifle barrel axis and coaxial conical muzzle flash stay collinear with center crosshair (<0.5 deg kink, <1.0 deg aim err)', () => {
  for (const style of STYLE_IDS) {
    const vm = createViewmodel('rifle', { weaponStyle: style, handStyle: 'shadow' });
    for (const aspect of [16 / 9, 4 / 3]) {
      vm.resize(aspect);
      vm.reset();
      vm.update(0, { equip: 1, aim: false, moving: 0, grounded: true });
      vm.flash();
      vm.scene.updateMatrixWorld(true);
      vm.camera.updateMatrixWorld();

      const flashGroup = vm.scene.getObjectByName('ConicalMuzzleFlash');
      assert.ok(flashGroup, `rifle:${style} missing ConicalMuzzleFlash`);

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
      assert.ok(kinkDeg < 0.5, `rifle:${style} aspect=${aspect.toFixed(2)} barrel-flash kink ${kinkDeg.toFixed(3)} deg >= 0.5 deg`);
      assert.ok(errDeg < 1.0, `rifle:${style} aspect=${aspect.toFixed(2)} crosshair error ${errDeg.toFixed(3)} deg >= 1.0 deg`);
    }
  }
});

test('V3 dynamic conical muzzle flash enforces full-auto anti-repeat variation and 3-stage lifecycle with lingering sparks', () => {
  const flash = createConicalMuzzleFlash({
    flashTime: { value: 0 },
    flashEnergy: { value: 1 },
    flashSeed: { value: 0 },
    flashInnerColor: { value: new THREE.Color(0xf4ffff) },
    flashOuterColor: { value: new THREE.Color(0x26d8ff) },
  });

  let s = 12345;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  let prev = null;
  for (let i = 0; i < 8; i++) {
    const cur = flash.ignite({ style: 'luminous', sprayHeat: i / 7, rng });
    if (prev) {
      assert.notEqual(cur.petals, prev.petals, `shot ${i} repeated petal count ${cur.petals}`);
      const diff = Math.abs(cur.rollRad - prev.rollRad);
      const jumpDeg = THREE.MathUtils.radToDeg(Math.min(diff, Math.PI * 2 - diff));
      assert.ok(jumpDeg >= 55, `shot ${i} roll jump ${jumpDeg.toFixed(1)} deg < 55 deg`);
    }
    prev = cur;
  }

  flash.resetSparks();
  flash.ignite({ style: 'tactical', sprayHeat: 0, rng });
  const s1 = flash.updateVisual(0.10, 0.92, 0.008);
  assert.ok(s1.flameAlive && flash.shockRing.visible && flash.sideCones[0].visible && s1.aliveSparks === 10, 'Stage 1 ignition state');
  const s2 = flash.updateVisual(0.58, 0.36, 0.040);
  assert.ok(s2.flameAlive && !flash.shockRing.visible && !flash.sideCones[0].visible, 'Stage 2->3 crown and side jets clear early');
  const s3 = flash.updateVisual(1.0, 0.0, 0.048);
  assert.ok(!s3.flameAlive && s3.aliveSparks > 0 && flash.group.visible, 'Stage 3+ sparks persist past main flame');
  const s4 = flash.updateVisual(1.0, 0.0, 0.25);
  assert.ok(!s4.flameAlive && s4.aliveSparks === 0 && !flash.group.visible, 'Sparks extinguish cleanly');
});
