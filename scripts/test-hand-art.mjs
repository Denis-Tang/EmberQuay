import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import * as THREE from 'three';
import { createArticulatedHand, HAND_POSES } from '../src/viewmodel-hands.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';
import { magazineHold } from '../src/reload-kinetics.js';
import { createViewmodel } from '../src/viewmodel.js';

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
  const source = execFileSync('git', ['show', 'af0110e:src/viewmodel.js'], { encoding: 'utf8' })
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
