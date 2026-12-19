// While the main muzzle flame is shown, the bore (and the coaxial flame along it) must point
// at the screen centre and away from the camera. At rest the hip pose is free; the kick must
// still move the rig; actions right after a shot keep the flame on centre and never flip the gun.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { STYLE_IDS } from '../src/viewmodel-styles.js';
import { createViewmodel } from '../src/viewmodel.js';

const WIDTH = 1920, DT = 1 / 144;

// At a given frame the shortest still-visible life leaves the least bore lock.
// Slowest falloff maximises visibility: (1 - t / life)^1.12 > 0.002.
// Probe just inside every such boundary, plus both ends of the life range.
const visibleFraction = 1 - 0.002 ** (1 / 1.12);
const lastFrame = life => Math.floor(life * visibleFraction / DT);
const lives = [0.068];
for (let frame = lastFrame(0.068) + 1; frame <= lastFrame(0.088); frame++) {
  lives.push(frame * DT / visibleFraction + 1e-12);
}
lives.push(0.088);

const flame = model => model.scene.getObjectByName('MainFlameCone');
// The cone is visible only while its parent group is: both must be on for the flame to show.
const flameShown = model => flame(model).visible && flame(model).parent.visible;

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

function settled(kind, style = 'tactical', aspect = 16 / 9, frames = 144) {
  const model = createViewmodel(kind, { handStyle: style, weaponStyle: style });
  model.resize(aspect);
  model.reset();
  for (let i = 0; i < frames; i++) model.update(DT, { raise: 1 });
  return model;
}

// Measure the exit face in the weapon's frame, independently of the effect's transform.
function muzzleError(vm) {
  vm.scene.updateMatrixWorld(true);
  const body = vm.rig.children.find(o => o.name.startsWith('EQ-17'));
  const inverse = body.matrixWorld.clone().invert();
  const face = new THREE.Box3(), vertex = new THREE.Vector3();
  const flash = flame(vm).parent;
  const local = inverse.clone().multiply(flash.matrixWorld);
  const origin = new THREE.Vector3().setFromMatrixPosition(local);
  const axis = new THREE.Vector3(0, 0, -1);
  let front = Infinity;
  body.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.material.transparent) return;
    const toBody = inverse.clone().multiply(mesh.matrixWorld);
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(toBody);
      if (vertex.z < front - 1e-6) face.makeEmpty();
      front = Math.min(front, vertex.z);
      if (vertex.z <= front + 1e-6) face.expandByPoint(vertex);
    }
  });
  assert.ok(!face.isEmpty() && face.getSize(vertex).x > .02, 'missing muzzle face');
  return { gap: face.getCenter(vertex).distanceTo(origin), tilt: axis.angleTo(axis.clone().transformDirection(local)) };
}

test('rifle ignition starts at the physical muzzle and spark tails stay in front of it', t => {
  let seed = 17;
  t.mock.method(Math, 'random', () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32));
  const vertex = new THREE.Vector3(), instance = new THREE.Matrix4();
  for (const style of STYLE_IDS) {
    const vm = settled('rifle', style);
    vm.fire();
    vm.update(0, { raise: 1 });
    const flash = flame(vm).parent;
    const { gap, tilt } = muzzleError(vm);
    assert.ok(gap < .001, `${style}: flame origin offset ${gap * 1000} mm`);
    assert.ok(tilt < THREE.MathUtils.degToRad(.5), `${style}: tilted flash axis`);
    const sparks = flash.children.find(o => o.isInstancedMesh);
    const positions = sparks.geometry.attributes.position;
    let active = 0;
    for (let i = 0; i < sparks.count; i++) {
      if (sparks.geometry.attributes.aSpark.getX(i) <= 0) continue;
      active++;
      sparks.getMatrixAt(i, instance);
      for (let j = 0; j < positions.count; j++) {
        assert.ok(vertex.fromBufferAttribute(positions, j).applyMatrix4(instance).z <= 0,
          `${style}: spark extends behind the muzzle`);
      }
    }
    assert.ok(sparks.visible && active > 0, 'missing initial sparks');
  }
});

test('physical alignment detects a sideways offset and a rotated effect even with an unchanged aim ray', () => {
  const vm = settled('rifle', 'shadow');
  const flash = flame(vm).parent;
  flash.position.x = .012;
  assert.ok(muzzleError(vm).gap > .011);
  flash.position.x = 0;
  flash.rotation.y = Math.PI / 2;
  assert.ok(muzzleError(vm).tilt > 1.5);
});

function assertOnCentre(model, aspect, label) {
  const { miss, heading, forward } = boreMiss(model, aspect);
  assert.ok(forward > 0.5, `${label}: bore must point away from the camera (${forward.toFixed(3)})`);
  assert.ok(heading > 0, `${label}: bore must head towards the centre`);
  assert.ok(miss < 0.5, `${label}: bore misses the centre by ${miss.toFixed(3)} px`);
}

const maxStep = (model, frames, state = () => ({ raise: 1 })) => {
  let prev = model.rig.quaternion.clone(), worst = 0;
  for (let i = 0; i < frames; i++) {
    model.update(DT, state(i));
    worst = Math.max(worst, model.rig.quaternion.angleTo(prev));
    prev.copy(model.rig.quaternion);
  }
  return worst;
};

for (const kind of ['rifle', 'sniper']) for (const style of STYLE_IDS) for (const aspect of [16 / 9, 1.58, 3 / 4]) {
  const label = `${kind} ${style} ${aspect.toFixed(2)}`;
  test(`${label}: the main flame points at the crosshair through full-auto fire`, () => {
    const model = settled(kind, style, aspect);
    const interval = kind === 'sniper' ? 0.94 : 60 / 680;
    let frames = 0, next = 0;
    for (let t = 0; t < 1.2; t += DT) {
      if (t + 1e-9 >= next && next < 1) { model.fire(); next += interval; }
      model.update(DT, { raise: 1, moving: 0.4 });
      if (!flameShown(model)) continue;
      assertOnCentre(model, aspect, `${label} t=${t.toFixed(3)}`);
      frames++;
    }
    // Every shot shows its flame for roughly 68-88 ms.
    const shots = kind === 'sniper' ? 2 : 12;
    assert.ok(frames >= shots * 8, `main flame shown on only ${frames} frames`);
  });
}

for (const kind of ['rifle', 'sniper']) {
  test(`${kind}: fire while aiming, mid aim-in and after fast look sway`, () => {
    for (const [name, input] of [['aimed', { aim: true }], ['aim-in', { aim: true }], ['sway', { lookX: 50, lookY: 50 }]]) {
      const model = settled(kind);
      const lead = name === 'aim-in' ? 10 : name === 'sway' ? 18 : 144;
      for (let i = 0; i < lead; i++) model.update(DT, { raise: 1, ...input });
      model.fire();
      let frames = 0;
      for (let i = 0; i < 30; i++) {
        model.update(DT, { raise: 1, ...input });
        if (!flameShown(model)) continue;
        assertOnCentre(model, 16 / 9, `${kind} ${name}`);
        frames++;
      }
      assert.ok(frames >= 8, `${kind} ${name}: flame shown on ${frames} frames`);
    }
  });

  for (const action of ['reload', 'inspect', 'stow', 'sprint', 'death']) {
    const reloadTime = kind === 'sniper' ? 2 : 1.2;
    for (const life of lives) test(`${kind}: ${action} after a ${(life * 1000).toFixed(3)} ms shot keeps the flame on centre and never flips`, context => {
      // Twin never fires: the difference is the bore turn (<= 0.55 rad) plus the kick (<= 0.105 rad).
      // Reload and stow end the main flame at once; the others keep it, on centre.
      const cut = action === 'reload' || action === 'stow';
      const fired = settled(kind), twin = settled(kind);
      // First draw sets life, then minimum falloff and cosmetic draws only.
      const rng = context.mock.method(Math, 'random', () => 0);
      rng.mock.mockImplementationOnce(() => Math.min(1 - Number.EPSILON, (life - 0.068) / 0.020));
      fired.fire();
      rng.mock.restore();
      fired.update(DT, { raise: 1 }); twin.update(DT, { raise: 1 });
      if (action === 'inspect') { fired.inspect(); twin.inspect(); }
      let worst = 0, frames = 0;
      for (let t = DT; t < 0.6; t += DT) {
        const state = { raise: action === 'death' ? 0 : 1,
          ...(action === 'reload' ? { reload: Math.min(0.99, t / reloadTime) } : {}),
          ...(action === 'stow' ? { stow: Math.min(1, t / 0.3) } : {}),
          ...(action === 'sprint' ? { sprinting: true, moving: 1 } : {}) };
        fired.update(DT, state);
        twin.update(DT, state);
        assert.ok(bore(fired).dir.z < 0, `${kind} ${action} t=${t.toFixed(3)}: bore turned towards the camera`);
        worst = Math.max(worst, fired.rig.quaternion.angleTo(twin.rig.quaternion));
        if (flameShown(fired)) { assertOnCentre(fired, 16 / 9, `${kind} ${action} t=${t.toFixed(3)}`); frames++; }
      }
      assert.ok(cut ? frames <= 1 : frames >= 7, `${kind} ${action}: flame shown on ${frames} frames`);
      if (!cut) assert.equal(frames, lastFrame(life), `${kind} ${action}: last visible frame`);
      assert.ok(worst <= 0.66, `${kind} ${action}: turned ${worst.toFixed(3)} rad away from the never-fired pose`);
    });
  }

  test(`${kind}: firing out of an inspection adds no large single-frame turn`, () => {
    for (const hold of [0.5, 1, 1.5]) {
      const [fired, cancelled] = [settled(kind), settled(kind)];
      for (const m of [fired, cancelled]) { m.inspect(); for (let i = 0; i < hold * 144; i++) m.update(DT, { raise: 1 }); }
      fired.fire();
      cancelled.cancelInspect();
      const [a, b] = [maxStep(fired, 60), maxStep(cancelled, 60)];
      // The inspection already snaps back on cancel; the lock may add a turn, never a 30-degree jump.
      assert.ok(a <= b + 0.3, `${kind} inspect ${hold}s: ${a.toFixed(3)} rad step vs ${b.toFixed(3)} on cancel`);
    }
  });
}

test('kick still moves the rig, and the pose eases back after firing', () => {
  const fired = settled('rifle'), still = settled('rifle');
  const rig = fired.rig;
  fired.fire();
  let peak = 0, prevQ = rig.quaternion.clone(), worstStep = 0;
  for (let i = 0; i < 144; i++) {
    fired.update(DT, { raise: 1 });
    still.update(DT, { raise: 1 });
    peak = Math.max(peak, rig.position.distanceTo(still.rig.position));
    if (i > 2) worstStep = Math.max(worstStep, rig.quaternion.angleTo(prevQ));
    prevQ.copy(rig.quaternion);
  }
  assert.ok(peak > 0.015, `kick displacement ${peak}`);
  // No snap on release: at most ~0.6 degrees of rotation between 144 Hz frames.
  assert.ok(worstStep < 0.0105, `release step ${worstStep} rad`);
  for (let i = 0; i < 288; i++) { fired.update(DT, { raise: 1 }); still.update(DT, { raise: 1 }); }
  assert.ok(rig.position.distanceTo(still.rig.position) < 1e-4 && rig.quaternion.angleTo(still.rig.quaternion) < 1e-4,
    'returns to the authored hip pose');
});
