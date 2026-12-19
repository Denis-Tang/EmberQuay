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

// Exact triangles in rifle-local space. YZ bins only accelerate the query; the
// signed distance uses a winding count through the opaque mesh (not an AABB hit).
function prepareGripSurface(body) {
  const bodyInverse = body.matrixWorld.clone().invert();
  const bins = new Map(), bin = .020, radius = .008;
  const key = (y, z) => `${y}:${z}`;
  body.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.transparent) return;
    const {index, attributes: {position}} = mesh.geometry;
    const toBody = mesh.matrixWorld.clone().premultiply(bodyInverse);
    for (let i = 0; i < index.count; i += 3) {
      const vertices = [i, i + 1, i + 2].map(j => new THREE.Vector3()
        .fromBufferAttribute(position, index.getX(j)).applyMatrix4(toBody));
      const tri = new THREE.Triangle(...vertices);
      const box = new THREE.Box3().setFromPoints(vertices);
      const nx = tri.getNormal(new THREE.Vector3()).x;
      const face = {tri, box, nx};
      for (let y = Math.floor((box.min.y - radius) / bin); y <= Math.floor((box.max.y + radius) / bin); y++) {
        for (let z = Math.floor((box.min.z - radius) / bin); z <= Math.floor((box.max.z + radius) / bin); z++) {
          const k = key(y, z);
          if (!bins.has(k)) bins.set(k, []);
          bins.get(k).push(face);
        }
      }
    }
  });
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(1, 0, 0));
  const hit = new THREE.Vector3(), nearest = new THREE.Vector3();
  return p => {
    ray.origin.set(-1, p.y, p.z);
    let winding = 0, distanceSq = radius ** 2;
    for (const {tri, box, nx} of bins.get(key(Math.floor(p.y / bin), Math.floor(p.z / bin))) ?? []) {
      if (box.distanceToPoint(p) ** 2 < distanceSq) {
        distanceSq = Math.min(distanceSq, tri.closestPointToPoint(p, nearest).distanceToSquared(p));
      }
      if (p.x < box.min.x || p.y < box.min.y || p.y > box.max.y || p.z < box.min.z || p.z > box.max.z || Math.abs(nx) < 1e-8) continue;
      if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit) && hit.x < p.x) winding -= Math.sign(nx);
    }
    return Math.sqrt(distanceSq) * (winding > 0 ? -1 : 1);
  };
}

test('EQ-17 support hand wraps the solid foregrip or cradles both sides of the shroud', t => {
  const digits = ['ThumbIP', 'IndexDIP', 'MiddleDIP', 'RingDIP', 'PinkyDIP'];
  const point = new THREE.Vector3(), corner = new THREE.Vector3();
  let held = 0, transitions = 0, minGap = Infinity, maxGap = 0, minSweepGap = Infinity;
  for (const weaponStyle of STYLE_IDS) for (const handStyle of STYLE_IDS) {
    const vm = createViewmodel('rifle', { weaponStyle, handStyle });
    vm.update(0, { equip: 1 });
    vm.scene.updateMatrixWorld(true);
    const body = vm.rig.children.find(o => o.name.startsWith('EQ-17'));
    const glove = vm.rig.getObjectByName('LeftHand');
    const gapToSurface = prepareGripSurface(body);
    function checkHand(label, settled) {
      const toBody = body.matrixWorld.clone().invert();
      const bones = new Map();
      let min = Infinity;
      glove.traverse(mesh => {
        if (!mesh.isMesh || mesh.material.transparent) return;
        const {index, attributes: {position}} = mesh.geometry;
        const local = mesh.matrixWorld.clone().premultiply(toBody);
        let meshGap = Infinity;
        function checkPoint() {
          point.applyMatrix4(local);
          // During the handoff, check the static fore-end; magazine fit and the
          // bolt-release beat have separate tests with their own moving geometry.
          if (settled || point.z < -.385) meshGap = Math.min(meshGap, gapToSurface(point));
        }
        for (let i = 0; i < position.count; i++) {
          point.fromBufferAttribute(position, i);
          checkPoint();
        }
        if (settled && index) for (let i = 0; i < index.count; i += 3) {
          point.fromBufferAttribute(position, index.getX(i))
            .add(corner.fromBufferAttribute(position, index.getX(i + 1)))
            .add(corner.fromBufferAttribute(position, index.getX(i + 2))).multiplyScalar(1 / 3);
          checkPoint();
        }
        const bone = mesh.parent.name;
        assert.ok(meshGap >= -.00010, `${label}: ${mesh.name || bone} clips ${(meshGap * 1000).toFixed(3)} mm`);
        bones.set(bone, Math.min(bones.get(bone) ?? Infinity, meshGap));
        min = Math.min(min, meshGap);
      });
      if (!settled) return min;
      for (const name of [...digits, 'PalmPads']) {
        const gap = bones.get(`Left${name}`);
        assert.ok(gap < .004, `${label}: floating ${name}, ${(gap * 1000).toFixed(2)} mm gap`);
        minGap = Math.min(minGap, gap);
        maxGap = Math.max(maxGap, gap);
      }
      const x = name => glove.getObjectByName(`Left${name}`).getWorldPosition(point).applyMatrix4(toBody).x;
      if (weaponStyle === 'luminous') {
        assert.ok(x('ThumbTip') < -.042 && x('IndexTip') > .042, `${label}: shroud not held between opposing pads`);
      } else {
        assert.ok(x('ThumbRadial') < 0 && x('ThumbTip') > .018, `${label}: thumb did not reach the far flank of its foregrip`);
      }
      held++;
    }
    const label = `${weaponStyle}/${handStyle}`;
    checkHand(`${label} hip`, true);
    for (let i = 0; i < 30; i++) vm.update(1 / 120, { equip: 1, aim: true, moving: .6 });
    vm.scene.updateMatrixWorld(true);
    checkHand(`${label} ADS`, true);
    const approach = Array.from({length: 18}, (_, i) => .021 + i * .004);
    const returnToGrip = Array.from({length: 27}, (_, i) => .75 + i * .005);
    for (const reload of [...approach, ...returnToGrip]) {
      vm.update(1 / 120, { equip: 1, reload });
      vm.scene.updateMatrixWorld(true);
      minSweepGap = Math.min(minSweepGap, checkHand(`${label} reload ${reload.toFixed(3)}`, false));
      transitions++;
    }
  }
  t.diagnostic(`${held} holds; finger/palm gaps ${(minGap * 1000).toFixed(3)}–${(maxGap * 1000).toFixed(3)} mm; ` +
    `${transitions} transitions, minimum sampled fore-end gap ${(minSweepGap * 1000).toFixed(3)} mm`);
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
