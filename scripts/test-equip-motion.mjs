import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { createEquipMotion, createViewmodel } from '../src/viewmodel.js';
import { createKnifeViewmodel, KNIFE_DRAW_TIME } from '../src/knife-viewmodel.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';

const models = { rifle: createViewmodel(), sniper: createViewmodel('sniper'), knife: createKnifeViewmodel() };
const times = { rifle: .34, sniper: .56, knife: KNIFE_DRAW_TIME };
const dt = 1 / 120;
const state = {};
const motion = createEquipMotion(models, 'rifle', times);
const advance = n => { for (let i = 0; i < n; i++) motion.update(dt, state); };

// Measure submitted prop geometry, not an arbitrary marker or the visible flag.
function clearance(model, kind) {
  const rig = model.scene.getObjectByName(kind === 'knife' ? 'Knife viewmodel' : `${kind} viewmodel`);
  const visible = rig.visible;
  rig.visible = true;
  model.scene.updateMatrixWorld(true);
  model.camera.updateMatrixWorld();
  const proj = new T.Matrix4().multiplyMatrices(model.camera.projectionMatrix, model.camera.matrixWorldInverse);
  const m = new T.Matrix4(), v = new T.Vector4();
  let top = -Infinity;
  rig.traverseVisible(o => {
    if (!o.isMesh) return;
    m.multiplyMatrices(proj, o.matrixWorld);
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i), 1).applyMatrix4(m);
      // A negative y+w for all vertices clips every triangle under the viewport.
      top = Math.max(top, v.y + v.w);
    }
  });
  rig.visible = visible;
  return top;
}

test('all six switches keep the old rig first, show the new rig before eligibility, and settle on time', () => {
  for (const from of Object.keys(models)) for (const to of Object.keys(models)) {
    if (from === to) continue;
    motion.reset(from);
    const before = motion.view().artPose();
    motion.select(to);
    assert.equal(motion.snapshot().kind, from);
    assert.deepEqual(motion.view().artPose(), before, `${from}→${to} changed on request`);
    advance(4);
    assert.equal(motion.snapshot().phase, 'holster');
    assert.equal(motion.snapshot().kind, from);
    assert.ok(motion.snapshot().stow > 0);
    assert.notDeepEqual(motion.view().artPose(), before);
    const ticks = Math.ceil(times[to] * 120);
    advance(ticks - 5);
    assert.equal(motion.snapshot().kind, to);
    assert.equal(motion.snapshot().phase, 'draw');
    assert.equal(motion.view().artPose().raised, true);
    advance(1);
    assert.deepEqual(motion.snapshot(), { kind: to, target: to, phase: 'ready', progress: 1, stow: 0 });
  }
});

test('repeat, reverse, third-item redirect, mid-draw reversal and scoped exit do not flash a stale rig', () => {
  motion.reset('rifle');
  motion.select('sniper');
  advance(5);
  const lowering = motion.snapshot(), riflePose = motion.view().artPose();
  motion.select('sniper');
  assert.deepEqual(motion.snapshot(), lowering);
  motion.select('knife');
  assert.deepEqual(motion.snapshot(), { ...lowering, target: 'knife' });
  motion.select('rifle');
  assert.deepEqual(motion.snapshot(), { ...lowering, target: 'rifle', phase: 'draw' });
  assert.deepEqual(motion.view().artPose(), riflePose);
  advance(1);
  assert.ok(motion.snapshot().stow < lowering.stow);
  advance(50);
  motion.select('knife');
  advance(26);
  const incoming = motion.snapshot(), knifePose = motion.view().artPose();
  assert.equal(incoming.kind, 'knife');
  assert.ok(incoming.progress > 0 && incoming.progress < 1);
  motion.select('rifle');
  assert.deepEqual(motion.view().artPose(), knifePose);
  advance(2);
  assert.equal(motion.snapshot().kind, 'knife');
  motion.select('knife');
  assert.equal(motion.snapshot().progress, incoming.progress);
  advance(51);
  assert.equal(motion.snapshot().phase, 'ready');
  motion.reset('sniper');
  motion.select('rifle', true);
  assert.equal(motion.snapshot().kind, 'rifle');
  assert.equal(motion.view().artPose().raised, false);
});

test('knife equip endpoints, overshoot, and an exact split budget settle immediately', () => {
  const { knife } = models;
  const blade = knife.scene.getObjectByName('BladeFlipAxis');
  knife.reset();
  knife.update(0, { equip: 0 });
  assert.equal(knife.artPose().raised, false);
  assert.ok(blade.rotation.z < -2.8);
  knife.setStyles({ knife: 'shadow', hand: 'tactical' });
  assert.equal(knife.artPose().raised, false, 'style changes must not reveal a hidden rig');
  const replacementBlade = knife.scene.getObjectByName('BladeFlipAxis');
  for (const step of [0, dt]) {
    knife.update(0, { equip: .35 });
    knife.update(step, { equip: 1 });
    assert.equal(knife.artPose().raised, true);
    assert.equal(replacementBlade.rotation.z, 0);
  }
  knife.setStyles({ knife: 'luminous', hand: 'shadow' });

  for (const steps of [[times.knife + .1], Array(10).fill(times.knife / 10)]) {
    motion.reset('rifle');
    motion.select('knife');
    for (const seconds of steps) motion.update(seconds);
    assert.deepEqual(motion.snapshot(), { kind: 'knife', target: 'knife', phase: 'ready', progress: 1, stow: 0 });
    assert.equal(knife.artPose().raised, true);
    assert.equal(knife.scene.getObjectByName('BladeFlipAxis').rotation.z, 0);
  }
});

test('each style combination exchanges rigs physically below the viewport at wide and narrow aspects', () => {
  for (const kind of Object.keys(models)) for (const style of STYLE_IDS) for (const handStyle of STYLE_IDS) {
    const model = kind === 'knife' ? createKnifeViewmodel({ knifeStyle: style, handStyle }) : createViewmodel(kind, { weaponStyle: style, handStyle });
    for (const aspect of [16 / 9, 3 / 4]) {
      const label = `${kind}:${style}×${handStyle} at aspect ${aspect}`;
      model.resize(aspect);
      model.reset();
      model.update(0, { equip: .0001 });
      assert.ok(clearance(model, kind) < 0, `${label} starting pose reaches the viewport`);
      model.update(0, { equip: 1, stow: .9999 });
      assert.ok(clearance(model, kind) < 0, `${label} outgoing pose reaches the viewport`);
      if (kind === 'knife') {
        model.slash();
        model.update(.065, { equip: 1, stow: .9999 });
        assert.ok(clearance(model, kind) < 0, `${label} swings into the cut`);
      } else {
        for (let i = 0; i < 36; i++) model.update(dt, { aim: true });
        model.update(0, { equip: 1, stow: .9999, aim: true });
        assert.ok(clearance(model, kind) < 0, `${label} ADS reaches the viewport`);
      }
    }
  }
});

const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
function surfaceDistance(group, point) {
  group.updateWorldMatrix(true, true);
  const triangle = new T.Triangle(), closest = new T.Vector3();
  let min = Infinity;
  group.traverse(o => {
    if (!o.isMesh || o.material.transparent) return;
    const { index, attributes: { position } } = o.geometry;
    for (let i = 0; i < (index ? index.count : position.count); i += 3) {
      triangle.a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      triangle.b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
      triangle.c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
      triangle.closestPointToPoint(point, closest);
      min = Math.min(min, closest.distanceToSquared(point));
    }
  });
  return Math.sqrt(min);
}

test('both sleeves stay attached and the support palm tracks the solid cell until it reseats across all styles', () => {
  for (const kind of ['rifle', 'sniper']) for (const weaponStyle of STYLE_IDS) for (const handStyle of STYLE_IDS) {
    const label = `${kind}:${weaponStyle}×${handStyle}`;
    const model = createViewmodel(kind, { weaponStyle, handStyle });
    const rest = model.artPose();
    const group = name => model.scene.getObjectByName(name);
    const assertSleeves = (pose) => {
      for (const [side, wrist] of [['Left', pose.leftWrist], ['Right', pose.rightWrist]]) {
        assert.ok(distance(group(`${side} sleeve`).localToWorld(new T.Vector3(0, 1, 0)).toArray(), wrist) < 1e-10, `${label} ${side} sleeve detached`);
      }
    };
    for (let i = 1; i < 100; i++) {
      model.update(dt, { reload: i / 100 });
      const pose = model.artPose();
      if (pose.cellExtension > 0) assert.ok(distance(pose.palm, pose.cell) < 1e-10, `${label} at ${i}%`);
      assertSleeves(pose);
    }
    model.update(dt, { reload: .48 });
    const cancel = model.artPose();
    const palm = new T.Vector3().fromArray(cancel.palm);
    assert.ok(surfaceDistance(group('LeftPalm'), palm) < .002, `${label} palm marker off mesh`);
    assert.ok(surfaceDistance(group('Reload cell'), palm) < .002, `${label} palm detached from cell`);
    model.update(dt);
    const after = model.artPose();
    assert.ok(after.cellExtension > .80 && after.cellExtension < cancel.cellExtension);
    assert.ok(distance(after.palm, after.cell) < 1e-10);
    for (let i = 0; i < 90; i++) {
      model.update(dt);
      const pose = model.artPose();
      if (pose.cellExtension > 0) assert.ok(distance(pose.palm, pose.cell) < 1e-10);
      assertSleeves(pose);
    }
    const recovered = model.artPose();
    assert.equal(recovered.cellExtension, 0);
    assert.equal(recovered.reloadGrip, 0);
    assert.ok(distance(recovered.leftWrist, rest.leftWrist) < .005);
    assert.ok(distance(recovered.rightWrist, rest.rightWrist) < .005);
  }
});

function energyMaterials(root) {
  const materials = new Set();
  root.traverse(o => { if (o.isMesh && o.material.uniforms?.enabled) materials.add(o.material); });
  return [...materials];
}

test('neutral toggle affects only weapon energy layers, stays set across styles, and leaves pose, clocks, and geometry intact', () => {
  for (const kind of ['rifle', 'sniper']) {
    const model = createViewmodel(kind);
    const body = () => model.rig.children.find(o => /^(EQ-17|NT-90)/.test(o.name));
    const glow = energyMaterials(body());
    assert.ok(glow.length > 0, `${kind} default style must be testable`);
    const { enabled, clock } = glow[0].uniforms;
    const gloves = energyMaterials(model.rig).filter(m => !glow.includes(m));
    assert.ok(gloves.length > 0, `${kind} test requires a separate glove energy layer`);
    const entries = [];
    model.scene.traverse(o => { if (o.isMesh) entries.push([o, o.geometry, o.material, o.visible]); });
    assert.equal(enabled.value, 1);
    const before = model.artPose();
    const clockBefore = clock.value;
    model.artGlow(false);
    assert.deepEqual(model.artPose(), before);
    assert.equal(clock.value, clockBefore);
    for (const mat of glow) assert.ok(mat.uniforms.enabled === enabled && enabled.value === 0);
    for (const mat of gloves) assert.equal(mat.uniforms.enabled.value, 1);
    for (const [mesh, g, m, visible] of entries) assert.ok(mesh.geometry === g && mesh.material === m && mesh.visible === visible);
    model.update(dt);
    assert.notEqual(clock.value, clockBefore);

    for (const weapon of STYLE_IDS) {
      model.setStyles({ weapon });
      const next = energyMaterials(body());
      assert.ok(next.length > 0);
      for (const mat of next) assert.ok(mat.uniforms.enabled === enabled && enabled.value === 0);
    }
    model.artGlow(true);
    assert.equal(enabled.value, 1);
  }
});

test('muzzle flash, recoil and smoke retain their trigger, timing and reset contracts', () => {
  for (const kind of ['rifle', 'sniper']) {
    const model = createViewmodel(kind);
    const smoke = model.scene.children.find(o => o.isInstancedMesh);
    const flare = model.rig.children.find(o => o.children.some(part => part.isPointLight));
    const light = flare.children.find(o => o.isPointLight);
    assert.ok(model.muzzle().distanceTo(flare.getWorldPosition(new T.Vector3())) < 1e-10);
    const restZ = model.rig.position.z;
    model.flash();
    assert.ok(light.intensity > 0 && smoke.visible);
    model.update(dt);
    assert.equal(model.rig.position.z, restZ, 'flash() alone must not kick the rig');
    model.fire();
    model.update(0);
    model.update(.1);
    assert.ok(model.rig.position.z > restZ, 'fire() must kick the rig');
    assert.ok(light.intensity > 0 && smoke.visible, 'a slow first update must retain ignition');
    for (let i = 0; i < 30; i++) model.update(dt);
    assert.equal(light.intensity, 0);
    assert.equal(smoke.visible, false);
    model.fire();
    model.reset();
    assert.equal(light.intensity, 0);
    assert.equal(smoke.visible, false);
  }
});
