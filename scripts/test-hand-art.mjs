import assert from 'node:assert/strict';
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

test('both hands and sleeves stay within the original mesh and triangle counts', t => {
  // Combined pre-change totals in the first-person rig. Mesh counts are
  // submission estimates, not an assertion about a specific GPU.
  const budgets = { tactical: [72, 11272], luminous: [97, 11074], shadow: [90, 12888] };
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
