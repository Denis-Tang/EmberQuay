// While the main muzzle flash is alive, the bore (and the coaxial flash along it) must point
// at the screen centre and away from the camera. At rest the hip pose is free; the kick must
// still move the rig; reload, inspection and weapon changes right after a shot never flip it.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { STYLE_IDS } from '../src/viewmodel-styles.js';
import { createViewmodel } from '../src/viewmodel.js';

const WIDTH = 1920, DT = 1 / 144;
// The cone lives 68-88 ms (viewmodel flash()); later frames carry only sparks and smoke.
const MAIN_FLAME = 0.088;

function bore(model) {
  model.scene.updateMatrixWorld(true);
  const nozzle = model.scene.getObjectByName('ConicalMuzzleFlash').parent;
  return { at: nozzle.getWorldPosition(new THREE.Vector3()),
    dir: new THREE.Vector3(0, 0, -1).transformDirection(nozzle.matrixWorld) };
}

// Pixel distance from the screen centre to the projected bore line, plus 3D sanity.
function boreMiss(model, aspect) {
  const { at, dir } = bore(model), cam = model.camera;
  const px = v => { const p = v.clone().project(cam); return new THREE.Vector2(p.x * WIDTH / 2, p.y * WIDTH / aspect / 2); };
  const A = px(at), d = px(at.clone().addScaledVector(dir, 0.5)).sub(A).normalize();
  const toCentre = A.clone().negate();
  return { miss: Math.abs(toCentre.x * d.y - toCentre.y * d.x), heading: toCentre.dot(d), forward: -dir.z };
}

function settled(kind, style, aspect, frames = 144) {
  const model = createViewmodel(kind, { handStyle: style, weaponStyle: style });
  model.resize(aspect);
  model.reset();
  for (let i = 0; i < frames; i++) model.update(DT, { raise: 1 });
  return model;
}

function assertOnCentre(model, aspect, label) {
  const { miss, heading, forward } = boreMiss(model, aspect);
  assert.ok(forward > 0.5, `${label}: bore must point away from the camera (${forward.toFixed(3)})`);
  assert.ok(heading > 0, `${label}: bore must head towards the centre`);
  assert.ok(miss < 0.5, `${label}: bore misses the centre by ${miss.toFixed(3)} px`);
}

for (const kind of ['rifle', 'sniper']) for (const style of STYLE_IDS) for (const aspect of [16 / 9, 1.58, 3 / 4]) {
  const label = `${kind} ${style} ${aspect.toFixed(2)}`;
  test(`${label}: the main flame points at the crosshair through full-auto fire`, () => {
    const model = settled(kind, style, aspect);
    const interval = kind === 'sniper' ? 0.94 : 60 / 680;
    let frames = 0, next = 0, shot = -1;
    for (let t = 0; t < 1.2; t += DT) {
      if (t + 1e-9 >= next && next < 1) { model.fire(); shot = t; next += interval; }
      model.update(DT, { raise: 1, moving: 0.4 });
      if (t + DT - shot > MAIN_FLAME) continue;
      assertOnCentre(model, aspect, `${label} t=${t.toFixed(3)}`);
      frames++;
    }
    assert.ok(frames > 5, 'main flame must be sampled');
  });
}

for (const kind of ['rifle', 'sniper']) {
  test(`${kind}: fire while aiming, mid aim-in and after fast look sway`, () => {
    for (const [name, input] of [['aimed', { aim: true }], ['aim-in', { aim: true }], ['sway', { lookX: 50, lookY: 50 }]]) {
      const model = settled(kind, 'tactical', 16 / 9);
      const lead = name === 'aim-in' ? 10 : name === 'sway' ? 18 : 144;
      for (let i = 0; i < lead; i++) model.update(DT, { raise: 1, ...input });
      model.fire();
      for (let t = 0; t <= MAIN_FLAME; t += DT) {
        model.update(DT, { raise: 1, ...input });
        assertOnCentre(model, 16 / 9, `${kind} ${name}`);
      }
    }
  });

  test(`${kind}: reload, inspection or stow right after a shot never flips the gun`, () => {
    const reloadTime = kind === 'sniper' ? 2 : 1.2;
    for (const action of ['reload', 'inspect', 'stow']) {
      // Twin never fires: the difference is the bore turn (<= 0.5 rad) plus the kick (<= 0.105 rad).
      const fired = settled(kind, 'tactical', 16 / 9), twin = settled(kind, 'tactical', 16 / 9);
      fired.fire();
      let t = 0, worst = 0;
      for (let i = 0; i < 6; i++) { fired.update(DT, { raise: 1 }); twin.update(DT, { raise: 1 }); t += DT; }
      if (action === 'inspect') { fired.inspect(); twin.inspect(); }
      for (; t < 0.6; t += DT) {
        const state = { raise: 1,
          ...(action === 'reload' ? { reload: Math.min(0.99, (t - 6 * DT) / reloadTime) } : {}),
          ...(action === 'stow' ? { stow: Math.min(1, (t - 6 * DT) / 0.3) } : {}) };
        fired.update(DT, state);
        twin.update(DT, state);
        assert.ok(bore(fired).dir.z < 0, `${kind} ${action} t=${t.toFixed(3)}: bore turned towards the camera`);
        worst = Math.max(worst, fired.rig.quaternion.angleTo(twin.rig.quaternion));
      }
      assert.ok(worst <= 0.61, `${kind} ${action}: turned ${worst.toFixed(3)} rad away from the never-fired pose`);
    }
  });
}

test('kick still moves the rig, and the pose eases back after firing', () => {
  const fired = settled('rifle', 'tactical', 16 / 9), still = settled('rifle', 'tactical', 16 / 9);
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
