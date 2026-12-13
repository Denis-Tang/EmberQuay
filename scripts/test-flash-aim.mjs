// While the muzzle flash is visible, the bore (and the coaxial flash along it) must point at
// the screen centre. At rest the hip pose is free; the kick must still move the rig.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { STYLE_IDS } from '../src/viewmodel-styles.js';
import { createViewmodel } from '../src/viewmodel.js';

const WIDTH = 1920, DT = 1 / 144;
const nozzleOf = model => model.scene.getObjectByName('ConicalMuzzleFlash').parent;

// Pixel distance from the screen centre to the projected bore line.
function boreMiss(model, aspect) {
  model.scene.updateMatrixWorld(true);
  const nozzle = nozzleOf(model), cam = model.camera;
  const a = nozzle.getWorldPosition(new THREE.Vector3());
  const dir = new THREE.Vector3(0, 0, -1).transformDirection(nozzle.matrixWorld);
  const b = a.clone().addScaledVector(dir, 0.5);
  const pa = a.project(cam), pb = b.project(cam);
  const px = v => new THREE.Vector2(v.x * WIDTH / 2, v.y * WIDTH / aspect / 2);
  const A = px(pa), B = px(pb), d = B.clone().sub(A).normalize();
  // Perpendicular distance from (0,0) to the line, and the line must head towards the centre.
  const toCentre = A.clone().negate();
  return { miss: Math.abs(toCentre.x * d.y - toCentre.y * d.x), heading: toCentre.dot(d) };
}

for (const kind of ['rifle', 'sniper']) for (const style of STYLE_IDS) for (const aspect of [16 / 9, 1.58, 3 / 4]) {
  test(`${kind} ${style} ${aspect.toFixed(2)}: flash points at the crosshair through full-auto fire`, () => {
    const model = createViewmodel(kind, { handStyle: style, weaponStyle: style });
    model.resize(aspect);
    model.reset();
    for (let i = 0; i < 144; i++) model.update(DT, { raise: 1 });
    const flare = model.scene.getObjectByName('ConicalMuzzleFlash');
    const interval = kind === 'sniper' ? 0.94 : 60 / 680;
    let worst = 0, frames = 0, next = 0;
    for (let t = 0; t < 1.2; t += DT) {
      if (t + 1e-9 >= next && next < 1) { model.fire(); next += interval; }
      model.update(DT, { raise: 1, moving: 0.4 });
      if (!flare.visible) continue;
      const { miss, heading } = boreMiss(model, aspect);
      assert.ok(heading > 0, 'bore must head towards the centre');
      worst = Math.max(worst, miss);
      frames++;
    }
    assert.ok(frames > 5, 'flash must be sampled');
    assert.ok(worst < 0.5, `bore misses the centre by ${worst.toFixed(3)} px`);
  });
}

test('kick still moves the rig, and the pose eases back after firing', () => {
  const make = () => { const m = createViewmodel('rifle'); m.resize(16 / 9); m.reset(); return m; };
  const fired = make(), still = make();
  for (const m of [fired, still]) for (let i = 0; i < 144; i++) m.update(DT, { raise: 1 });
  const rig = fired.rig;
  fired.fire();
  let peak = 0, prevQ = rig.quaternion.clone(), maxStep = 0;
  for (let i = 0; i < 144; i++) {
    fired.update(DT, { raise: 1 });
    still.update(DT, { raise: 1 });
    peak = Math.max(peak, rig.position.distanceTo(still.rig.position));
    if (i > 2) maxStep = Math.max(maxStep, rig.quaternion.angleTo(prevQ));
    prevQ.copy(rig.quaternion);
  }
  assert.ok(peak > 0.015, `kick displacement ${peak}`);
  // No snap on release: at most ~0.6 degrees of rotation between 144 Hz frames.
  assert.ok(maxStep < 0.0105, `release step ${maxStep} rad`);
  for (let i = 0; i < 288; i++) { fired.update(DT, { raise: 1 }); still.update(DT, { raise: 1 }); }
  assert.ok(rig.position.distanceTo(still.rig.position) < 1e-4 && rig.quaternion.angleTo(still.rig.quaternion) < 1e-4,
    'returns to the authored hip pose');
});

