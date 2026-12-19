import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  DEFAULT_STYLES,
  getStyleMeta,
  loadStyles,
  normalizeStyles,
  saveStyles,
  STYLE_CATALOG,
  STYLE_IDS,
  STYLE_PRESETS,
} from '../src/viewmodel-styles.js';
import { createKnifeViewmodel, KNIFE_DRAW_TIME } from '../src/knife-viewmodel.js';
import { createEquipMotion, createViewmodel } from '../src/viewmodel.js';
import { buildWeaponModel } from '../src/viewmodel-weapons.js';
import { createPistolShowcase } from '../src/pistol-showcase.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { warmCombatRendering } from '../src/render-warmup.js';
import { emitLocalTracer } from '../src/weapon-presentation.js';

function assertFiniteVec3(vec, label) {
  assert.ok(
    Number.isFinite(vec.x) && Number.isFinite(vec.y) && Number.isFinite(vec.z),
    `${label} has non-finite values: (${vec.x}, ${vec.y}, ${vec.z})`,
  );
}

function assertFiniteCoordArray(arr, label) {
  assert.ok(Array.isArray(arr) && arr.length === 3, `${label} must be a 3-element array`);
  for (let i = 0; i < 3; i++) {
    assert.ok(Number.isFinite(arr[i]), `${label}[${i}] is not finite (${arr[i]})`);
  }
}

function assertFiniteRigGeometry(root, label) {
  root.updateMatrixWorld(true);
  let meshCount = 0;
  let totalVertices = 0;

  root.traverse((obj) => {
    for (let i = 0; i < 16; i++) {
      assert.ok(
        Number.isFinite(obj.matrixWorld.elements[i]),
        `${label}: node "${obj.name || obj.type}" has non-finite matrixWorld[${i}]`,
      );
    }
    if (obj.isMesh) {
      meshCount++;
      const pos = obj.geometry?.getAttribute?.('position');
      assert.ok(pos && pos.count > 0, `${label}: mesh "${obj.name}" has empty position buffer`);
      totalVertices += pos.count;
      for (let i = 0; i < pos.array.length; i++) {
        assert.ok(
          Number.isFinite(pos.array[i]),
          `${label}: mesh "${obj.name}" has non-finite vertex value at index ${i}`,
        );
      }
    }
  });

  assert.ok(meshCount > 0, `${label}: expected non-empty mesh count`);
  assert.ok(totalVertices > 0, `${label}: expected non-empty geometry vertices`);

  const box = new THREE.Box3().setFromObject(root);
  assert.ok(!box.isEmpty(), `${label}: world bounding box is empty`);
  assertFiniteVec3(box.min, `${label} bbox.min`);
  assertFiniteVec3(box.max, `${label} bbox.max`);
  const size = box.getSize(new THREE.Vector3());
  assert.ok(size.length() > 0.05, `${label}: bounding box size unexpectedly degenerate (${size.length()})`);
  return { meshCount, totalVertices, box };
}

test('viewmodel-styles.js: STYLE_CATALOG has 3 entries per category, normalizeStyles sanitizes invalid input, STYLE_PRESETS normalize cleanly', () => {
  assert.deepEqual([...STYLE_IDS], ['tactical', 'luminous', 'shadow']);

  for (const category of ['hand', 'knife', 'pistol', 'rifle', 'sniper']) {
    const entries = STYLE_CATALOG[category];
    assert.ok(Array.isArray(entries), `STYLE_CATALOG.${category} should be an array`);
    assert.equal(entries.length, 3, `STYLE_CATALOG.${category} should have exactly 3 entries`);
    assert.deepEqual(
      entries.map((e) => e.id),
      [...STYLE_IDS],
      `STYLE_CATALOG.${category} ids should match STYLE_IDS`,
    );
    for (const [idx, entry] of entries.entries()) {
      assert.equal(entry.index, idx + 1);
      assert.ok(typeof entry.name === 'string' && entry.name.length > 0);
      assert.ok(typeof entry.tag === 'string' && entry.tag.length > 0);
      assert.ok(typeof entry.desc === 'string' && entry.desc.length > 0);
      assert.equal(getStyleMeta(category, entry.id), entry);
    }
    assert.equal(getStyleMeta(category, 'non-existent-id'), entries[0]);
  }

  // Invalid / partial inputs sanitize to defaults.
  assert.deepEqual(normalizeStyles(), { ...DEFAULT_STYLES });
  assert.deepEqual(normalizeStyles(null), { ...DEFAULT_STYLES });
  assert.deepEqual(
    normalizeStyles({ hand: 'invalid', knife: 42, rifle: null, sniper: '' }),
    { ...DEFAULT_STYLES },
  );
  assert.deepEqual(
    normalizeStyles({ hand: 'tactical', knife: 'bogus', rifle: 'shadow' }),
    {
      hand: 'tactical',
      knife: DEFAULT_STYLES.knife,
      rifle: 'shadow',
      sniper: DEFAULT_STYLES.sniper,
      pistol: DEFAULT_STYLES.pistol,
    },
  );

  // All presets normalize cleanly without mutation or fallback drift.
  assert.equal(STYLE_PRESETS.length, 3);
  for (const preset of STYLE_PRESETS) {
    assert.ok(typeof preset.id === 'string' && preset.id.length > 0);
    assert.ok(typeof preset.name === 'string' && preset.name.length > 0);
    assert.deepEqual(normalizeStyles(preset.styles), preset.styles);
  }

  // Storage helpers are safe when localStorage is unavailable in Node.
  assert.deepEqual(loadStyles(), { ...DEFAULT_STYLES });
  assert.deepEqual(
    saveStyles({ hand: 'tactical', knife: 'bad', rifle: 'shadow', sniper: 'luminous' }),
    { hand: 'tactical', knife: DEFAULT_STYLES.knife, rifle: 'shadow', sniper: 'luminous', pistol: DEFAULT_STYLES.pistol },
  );
});

test('createKnifeViewmodel: all 3 hand styles x 3 knife styles via construction and runtime setStyles()', () => {
  const vm = createKnifeViewmodel({ handStyle: 'tactical', knifeStyle: 'tactical' });

  for (const handStyle of STYLE_IDS) {
    for (const knifeStyle of STYLE_IDS) {
      // Runtime style switching
      vm.setStyles({ hand: handStyle, knife: knifeStyle });
      assert.deepEqual(vm.getStyles(), { hand: handStyle, knife: knifeStyle });
      vm.update(1 / 60, { equip: 1 });
      assertFiniteRigGeometry(vm.rig, `knife runtime(${handStyle} x ${knifeStyle})`);

      const pose = vm.artPose();
      assert.equal(pose.raised, true);
      assert.equal(pose.handStyle, handStyle);
      assert.equal(pose.knifeStyle, knifeStyle);
      assertFiniteCoordArray(pose.rightWrist, `knife(${handStyle} x ${knifeStyle}).rightWrist`);
      assertFiniteCoordArray(pose.leftWrist, `knife(${handStyle} x ${knifeStyle}).leftWrist`);
      assertFiniteCoordArray(pose.bladeTip, `knife(${handStyle} x ${knifeStyle}).bladeTip`);

      // Lighting switch runs cleanly
      for (const id of GATE_MAPS) vm.setLighting(id);
    }
  }

  // Also verify fresh constructor initialization for each diagonal pair.
  for (const style of STYLE_IDS) {
    const fresh = createKnifeViewmodel({ handStyle: style, knifeStyle: style });
    fresh.update(1 / 60, { equip: 1 });
    assertFiniteRigGeometry(fresh.rig, `knife fresh(${style})`);
    const pose = fresh.artPose();
    assertFiniteCoordArray(pose.rightWrist, `knife fresh(${style}).rightWrist`);
    assertFiniteCoordArray(pose.leftWrist, `knife fresh(${style}).leftWrist`);
    assertFiniteCoordArray(pose.bladeTip, `knife fresh(${style}).bladeTip`);
  }
});

for (const kind of ['rifle', 'sniper']) {
  test(`createViewmodel('${kind}'): all 3 ${kind} styles x 3 hand styles + runtime setStyles + actions`, () => {
    const vm = createViewmodel(kind, { handStyle: 'tactical', weaponStyle: 'tactical' });

    for (const weaponStyle of STYLE_IDS) {
      for (const handStyle of STYLE_IDS) {
        const label = `${kind}(${weaponStyle} x ${handStyle})`;
        vm.setStyles({ weapon: weaponStyle, hand: handStyle });
        assert.deepEqual(vm.getStyles(), { hand: handStyle, weapon: weaponStyle });

        vm.update(1 / 60, { equip: 1 });
        assertFiniteRigGeometry(vm.rig, label);

        const muz = vm.muzzle();
        assertFiniteVec3(muz, `${label} muzzle`);
        assert.ok(muz.z < 0, `${label} muzzle should point forward (-Z), got z=${muz.z}`);

        // Verify forearm sleeves anchor cleanly and stay in realistic bounds.
        vm.scene.updateMatrixWorld(true);
        for (const side of ['Right', 'Left']) {
          const sleeve = vm.scene.getObjectByName(`${side} sleeve`);
          const wrist = vm.scene.getObjectByName(`${side}Wrist`);
          assert.ok(sleeve && wrist, `${label}: missing ${side} sleeve or ${side}Wrist`);
          assert.ok(
            sleeve.scale.y >= 0.30 && sleeve.scale.y <= 0.56,
            `${label} ${side} forearm scale.y=${sleeve.scale.y.toFixed(4)} outside [0.30, 0.56]`,
          );
          const end = sleeve.localToWorld(new THREE.Vector3(0, 1, 0));
          const wristPos = wrist.getWorldPosition(new THREE.Vector3());
          assert.ok(
            end.distanceTo(wristPos) < 1e-4,
            `${label} ${side} sleeve detached by ${end.distanceTo(wristPos).toFixed(6)}m`,
          );
        }

        // Exercise actions: fire, flash, inspect, reload, artGlow, setLighting.
        vm.fire();
        vm.update(1 / 60, { moving: 0.4, grounded: true });
        assertFiniteVec3(vm.muzzle(), `${label} muzzle after fire`);

        vm.flash();
        vm.update(1 / 60, { moving: 0.2, grounded: true });

        assert.equal(vm.inspect(), true, `${label} inspect() should activate`);
        vm.update(1 / 60, { moving: 0, grounded: true });
        assertFiniteRigGeometry(vm.rig, `${label} during inspect`);

        // Reload mid-progress should move cell and left hand smoothly without NaN.
        vm.update(1 / 60, { reload: 0.5 });
        const reloadPose = vm.artPose();
        assert.equal(reloadPose.handStyle, handStyle);
        assert.equal(reloadPose.weaponStyle, weaponStyle);
        assert.ok(reloadPose.reloadGrip > 0, `${label} expected reloadGrip > 0 at reload=0.5`);
        assert.ok(reloadPose.cellExtension > 0, `${label} expected cellExtension > 0 at reload=0.5`);
        assertFiniteCoordArray(reloadPose.rightWrist, `${label} reload rightWrist`);
        assertFiniteCoordArray(reloadPose.leftWrist, `${label} reload leftWrist`);
        assertFiniteRigGeometry(vm.rig, `${label} during reload`);

        // artGlow toggles shader enabled uniforms on weapon body cleanly.
        vm.artGlow(false);
        let toggledOff = 0;
        vm.rig.traverse((obj) => {
          if (obj.isMesh && obj.material?.uniforms?.enabled) {
            if (obj.material.uniforms.enabled.value === 0) toggledOff++;
          }
        });
        assert.ok(toggledOff > 0, `${label} artGlow(false) should disable glow uniforms on weapon body`);

        vm.artGlow(true);
        let toggledOn = 0;
        vm.rig.traverse((obj) => {
          if (obj.isMesh && obj.material?.uniforms?.enabled) {
            if (obj.material.uniforms.enabled.value === 1) toggledOn++;
          }
        });
        assert.ok(toggledOn >= toggledOff, `${label} artGlow(true) should re-enable glow uniforms`);

        for (const id of GATE_MAPS) vm.setLighting(id);
        vm.update(1 / 60, { reload: 0, aim: false });
        assertFiniteRigGeometry(vm.rig, `${label} final`);
      }
    }

    // Verify fresh construction for every weapon style directly.
    for (const weaponStyle of STYLE_IDS) {
      const fresh = createViewmodel(kind, { handStyle: weaponStyle, weaponStyle });
      fresh.update(1 / 60);
      assertFiniteRigGeometry(fresh.rig, `${kind} fresh(${weaponStyle})`);
      assertFiniteVec3(fresh.muzzle(), `${kind} fresh(${weaponStyle}) muzzle`);
    }
  });
}

// Cast from opposite sides along the bore in weapon space. A nearby fingertip
// marker alone cannot distinguish contact from a finger outside the guard.
function checkTriggerContact(vm, y, label) {
  vm.scene.updateMatrixWorld(true);
  const trigger = vm.scene.getObjectByName('Trigger');
  const pad = vm.scene.getObjectByName('RightIndexDIP').children.find(child => child.isMesh);
  const body = trigger.parent;
  function surface(mesh, sign) {
    const origin = body.localToWorld(new THREE.Vector3(0, y, -.25 * sign));
    const direction = new THREE.Vector3(0, 0, sign).transformDirection(body.matrixWorld);
    const hit = new THREE.Raycaster(origin, direction).intersectObject(mesh, false)[0];
    assert.ok(hit, `${label}: missed ${mesh === pad ? 'index pad' : 'trigger'} at y=${y}`);
    return body.worldToLocal(hit.point).z;
  }
  const gap = 1000 * (surface(trigger, 1) - surface(pad, -1));
  assert.ok(Math.abs(gap) <= .5, `${label}: signed pad-to-trigger gap ${gap.toFixed(3)} mm`);
}

// Scan both sides, top and rear: ignore hidden intersections, fail if two different finishes
// compete for the frontmost depth. Fractional offsets avoid shared triangle edges.
function checkPistolDepth(body) {
  const ray = new THREE.Raycaster();
  const hits = [];
  body.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  const meshes = [];
  body.traverseVisible(obj => {
    if (!obj.isMesh) return;
    meshes.push(obj);
    box.expandByObject(obj);
  });
  assert.ok(box.getCenter(new THREE.Vector3()).length() < .001, 'off-center after switching styles');
  let samples = 0;
  for (const [axis, u, v, sign] of [['x','y','z',-1], ['x','y','z',1], ['y','x','z',-1], ['z','x','y',-1]]) {
    ray.ray.direction.set(0, 0, 0)[axis] = sign;
    ray.ray.origin[axis] = -sign * .4;
    for (let a = box.min[u] + .00039; a < box.max[u]; a += .002) {
      ray.ray.origin[u] = a;
      for (let b = box.min[v] + .00071; b < box.max[v]; b += .002) {
        ray.ray.origin[v] = b;
        hits.length = 0;
        ray.intersectObjects(meshes, false, hits);
        if (!hits.length) continue;
        samples++;
        const front = hits[0];
        const other = hits.find(h => h.object.material !== front.object.material);
        if (other && other.distance - front.distance < .000002) {
          assert.fail(`${body.name} coplanar finishes at ${front.point.toArray()}: ${front.object.material.color.getHexString()} / ${other.object.material.color.getHexString()}`);
        }
      }
    }
  }
  assert.ok(samples > 2000, `${body.name}: empty depth scan`);
}

for (const pistol of STYLE_IDS) {
  test(`armory pistol ${pistol}: depth separation, FPS materials and actions`, () => {
    const vm = createPistolShowcase({ pistol: STYLE_IDS.find(id => id !== pistol), hand: pistol });
    vm.update(.3, { inspecting: true });
    vm.setStyles({ pistol, hand: pistol });
    vm.reset();
    vm.update(0, { isOrbit: true });
    const muzzle = vm.scene.getObjectByName('Muzzle');
    muzzle.updateWorldMatrix(true, false);
    const slide = vm.scene.getObjectByName('Slide');
    const mag = vm.scene.getObjectByName('Magazine');
    const rest = mag.position.clone();
    checkPistolDepth(muzzle.parent);
    const handRig = vm.scene.getObjectByName('RightWrist');
    const gripVisible = () => {
      let visible = false;
      vm.rig.traverseVisible(o => { if (o === handRig) visible = true; });
      return visible;
    };
    assert.equal(gripVisible(), false, 'bare prop hides the glove on the turntable');
    vm.update(0, { isOrbit: true, showGrip: true });
    assert.equal(gripVisible(), true, 'turntable can show the grip');
    vm.update(0, { isOrbit: true });
    // Exercise the actual Three shader hooks: a missing chunk or a clock detached
    // from the armory update loop must not silently turn the wave into a flat tint.
    const clocks = new Set();
    const finishes = new Set();
    const litParts = {};
    muzzle.parent.traverseVisible(mesh => {
      if (!mesh.isMesh || !mesh.geometry.hasAttribute('flowLane')) return;
      const lane = mesh.geometry.attributes.flowLane;
      assert.equal(lane.count, mesh.geometry.attributes.position.count);
      assert.ok(lane.array.every(Number.isFinite));
      const mat = mesh.material;
      litParts[mat.name] = (litParts[mat.name] ?? 0) + 1;
      if (mat.name === 'Grille') assert.equal(new Set(lane.array).size, 1, 'one phase per blade');
      assert.ok(!mat.transparent && mat.depthWrite && mat.depthTest);
      if (finishes.has(mat)) return;
      finishes.add(mat);
      const source = THREE.ShaderLib[mat.isMeshPhysicalMaterial ? 'physical' : 'standard'];
      const shader = { ...source, uniforms: {} };
      mat.onBeforeCompile(shader);
      assert.match(shader.vertexShader, /vLane = flowLane/);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= pistolLight/);
      clocks.add(shader.uniforms.pistolTime);
    });
    // Both flanks included. Reusing an insert material on the slide or grip must fail.
    assert.deepEqual(litParts, {
      tactical: { Grille: 12, AmberStrip: 2 },
      luminous: { FrostTrim: 5, BlueTrim: 3, RingLip: 3 },
      shadow: { RedTrim: 2, Vent: 12 },
    }[pistol]);
    assert.equal(clocks.size, 1);
    const [flowClock] = clocks;
    if (pistol === 'luminous') {
      const rings = muzzle.parent.getObjectsByProperty('name', 'InductionRing');
      assert.equal(rings.length, 3);
      const phases = rings.map(ring => ring.children.find(m => m.material.name === 'RingLip').geometry.attributes.flowLane.getX(0));
      assert.equal(new Set(phases).size, 3, 'stagger the three inner lips');
      const core = muzzle.parent.getObjectByName('PlasmaCore').material;
      assert.equal(core.uniforms.flowTime, flowClock);
      assert.ok(core.depthWrite && core.depthTest && !core.transparent);
    }
    const before = flowClock.value;
    vm.update(.04, { isOrbit: true });
    assert.ok(Math.abs(flowClock.value - before - .04) < 1e-8);
    vm.setFlowSpeed(0);
    const paused = flowClock.value;
    vm.update(.05);
    assert.equal(flowClock.value, paused);
    vm.setFlowSpeed(2);
    vm.artGlow(false);
    vm.update(.05);
    assert.equal(flowClock.value, paused, 'diagnostic toggle also pauses the model clock');
    vm.artGlow(true);
    vm.update(.05);
    assert.ok(Math.abs(flowClock.value - paused - .1) < 1e-8, 'resume at the Armory speed');
    const flame = muzzle.getObjectByName('MainFlameCone');
    const smoke = vm.scene.getObjectByName('PistolAfterSmoke');
    const spill = muzzle.children.find(obj => obj.isPointLight);
    const age = flame.material.uniforms.age;
    const orbit = { isOrbit: true };
    vm.stepShot();
    vm.update(.05, orbit);
    const frame = age.value;
    const orbitRadius = flame.parent.scale.x;
    assert.ok(frame > 0 && flame.visible && spill.intensity > 0);
    vm.update(.05, orbit);
    assert.equal(age.value, frame, 'single frame holds while orbit camera moves');
    vm.stepShot();
    vm.update(.01, orbit);
    assert.equal(age.value, frame * 2);
    vm.setShotSpeed(.25);
    vm.update(1 / 30, orbit);
    assert.ok(Math.abs(age.value - frame * 3) < 1e-8);
    vm.setShotSpeed(.5);
    vm.update(.1, orbit);
    assert.ok(!flame.visible && smoke.visible && spill.intensity === 0);
    vm.setShotSpeed(1);
    vm.update(.2);
    assert.ok(!smoke.visible && !flame.parent.visible);
    const sparks = flame.parent.children.find(child => child.isInstancedMesh);
    const gas = muzzle.getObjectByName('PistolGasBloom');
    assert.ok(!gas.visible);
    vm.fire();
    for (let tick = 1; tick <= 30; tick++) {
      vm.update(1 / 120);
      assert.ok(!sparks.visible, 'no floating spark streaks in FPS');
      if (tick === 6) {
        assert.ok(gas.visible && gas.material.uniforms.energy.value > .45, 'visible plume at 50 ms');
        assert.ok(flame.parent.scale.x > 2 * orbitRadius);
      }
      if (tick >= 15) assert.ok(!gas.visible && !flame.parent.visible && spill.intensity === 0);
    }
    for (const hand of STYLE_IDS) {
      vm.setStyles({ pistol, hand });
      vm.update(.016);
      checkTriggerContact(vm, -.047, `pistol:${pistol}x${hand}`);
      vm.fire();
      vm.update(.025);
      assert.ok(slide.position.z > 0 && gas.visible && flame.parent.visible);
      checkTriggerContact(vm, -.047, `pistol:${pistol}x${hand} recoil`);
      vm.scene.traverseVisible(obj => {
        if (!obj.isMesh) return;
        const mat = obj.material;
        assert.ok(mat.depthTest && mat.depthWrite === !mat.transparent, `${obj.name} depth policy`);
        if (mat.isMeshStandardMaterial) assert.ok(mat.roughness >= .18, `${obj.name} specular aliasing`);
        if (mat.map) assert.ok(mat.map.generateMipmaps && mat.map.minFilter === THREE.LinearMipmapLinearFilter);
      });
      vm.update(.25, { reload: .5 });
      assert.ok(mag.position.y < rest.y - .1 && !flame.parent.visible && !smoke.visible);
      vm.update(.25, { aim: true });
      assert.ok(mag.position.equals(rest));
      assert.equal(vm.inspect(), true);
      vm.update(.3);
      assertFiniteVec3(muzzle.getWorldPosition(new THREE.Vector3()), 'pistol inspect');
      vm.reset();
    }
  });
}

for (const pistol of STYLE_IDS) test(`pistol ${pistol}: ADS sight and moving FPS depth`, () => {
  const vm = createPistolShowcase({pistol, hand:pistol});
  vm.resize(16/9);
  const ray = new THREE.Raycaster(), hits = [], point = new THREE.Vector2();
  const worldNormal = hit => hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  const solid = [];
  vm.rig.traverse(obj => { if (obj.isMesh && !obj.material.transparent) solid.push(obj); });
  function sample(label) {
    vm.scene.updateMatrixWorld(true);
    vm.camera.updateMatrixWorld(true);
    const visible = solid.filter(mesh => {
      for (let node = mesh; node; node = node.parent) if (!node.visible) return false;
      return true;
    });
    let count = 0;
    for (let y = -.98; y < .28; y += .061) for (let x = -.27; x < .93; x += .038) {
      ray.setFromCamera(point.set(x, y), vm.camera);
      hits.length = 0;
      ray.intersectObjects(visible, false, hits);
      if (!hits.length) continue;
      count++;
      const front = hits[0], other = hits.find(h => h.object.material !== front.object.material);
      // Exclude genuine crossing edges, not two parallel finishes sharing a depth.
      if (other && other.distance-front.distance < .000002 && worldNormal(front).dot(worldNormal(other)) > .9999) {
        assert.fail(`${pistol} ${label}: overlapping finishes at ${front.point.toArray()}`);
      }
    }
    assert.ok(count > 5, `${pistol} ${label}: empty projected rig`);
  }
  for (let frame=0; frame<120; frame++) {
    vm.update(1/120, {moving:1, sprinting:frame<50, grounded:frame<60 || frame>80,
      lookX:frame<60 ? 36 : -36, lookY:frame<60 ? -32 : 32});
    if (frame%20===19) sample(`turn ${frame}`);
  }
  for (let i=0; i<120; i++) vm.update(1/120,{aim:true});
  sample('aim');
  ray.setFromCamera(point.set(0,0), vm.camera);
  const sight = ray.intersectObject(vm.rig,true)[0];
  assert.equal(sight?.object.name, 'FrontSight', 'the physical sight must be visible on the shot axis');
  vm.fire();
  for (let i=0;i<4;i++) vm.update(1/120,{aim:true});
  sample('recoil');
  vm.update(1/120,{reload:.5});
  sample('reload');
});

test('pistol FPS VM: movement, ADS, inspection, reload, death and muzzle projection', () => {
  const vm = createPistolShowcase({ ...DEFAULT_STYLES, pistol: 'luminous' });
  const hip = vm.rig.position.clone();
  assert.deepEqual(vm.getStyles(), { hand: DEFAULT_STYLES.hand, weapon: 'luminous' });
  vm.setStyles({ hand: 'tactical' });
  assert.deepEqual(vm.getStyles(), { hand: 'tactical', weapon: 'luminous' });
  for (const id of GATE_MAPS) vm.setLighting(id);
  vm.resize(21 / 9);
  const tick = 1 / 120;
  const advance = (state, ticks = 48) => {
    for (let i = 0; i < ticks; i++) vm.update(tick, state);
  };
  advance({ moving: 1 });
  assert.ok(vm.rig.position.distanceTo(hip) > .003, 'walking bobs the weapon');
  advance({ moving: 1, sprinting: true, aim: true });
  assert.ok(vm.rig.position.y < hip.y - .023, 'sprinting lowers the weapon and blocks ADS');
  advance({ grounded: false });
  assert.ok(vm.rig.position.y < hip.y - .01, 'airborne lowers the weapon');
  advance({ aim: true });
  assert.ok(Math.abs(vm.rig.position.x) < .002, 'ADS brings the pistol onto the centerline');
  checkTriggerContact(vm, -.047, 'pistol ADS');

  vm.reset();
  const start = new THREE.Vector3(), direction = new THREE.Vector3(0, 0, -1);
  const camera = new THREE.PerspectiveCamera(67, vm.camera.aspect, .1, 200);
  camera.position.set(4, 2, -6);
  camera.rotation.set(.16, -.5, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  const end = direction.clone().applyQuaternion(camera.quaternion).multiplyScalar(20).add(camera.position);
  const out = new THREE.Vector3();
  assert.equal(vm.muzzle(out), out);
  assert.ok(out.z < 0);
  let traced = false;
  emitLocalTracer({ weapon: 'pistol', model: vm, camera, direction, start, end, fx: {
    tracer(from, to, local) {
      assert.equal(to, end);
      assert.equal(local, true);
      const actual = from.clone().project(camera), expected = vm.muzzle().project(vm.camera);
      assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-9);
      traced = true;
    },
  } });
  assert.ok(traced);

  assert.equal(vm.inspect(), true);
  advance({});
  assert.ok(vm.rig.rotation.y > .65);
  vm.cancelInspect();
  advance({}, 90);
  assert.ok(Math.abs(vm.rig.rotation.y - .19) < .002);
  assert.equal(vm.inspect(), true);
  advance({}, 320);
  assert.equal(vm.artPose().inspecting, false, 'main-game inspect ends on its own');

  const reloadTime = LAN_WEAPONS.pistol.reload;
  assert.equal(reloadTime, 1.1);
  vm.fire();
  assert.ok(vm.scene.getObjectByName('PistolGasBloom').visible, 'ignition on fire');
  vm.update(tick, { reload: tick / reloadTime });
  assert.ok(!vm.scene.getObjectByName('PistolGasBloom').visible, 'reload cancels muzzle effects');
  vm.update(tick, { reload: .55 / reloadTime });
  assert.ok(vm.artPose().cellExtension > .1);
  checkTriggerContact(vm, -.047, 'pistol reload');
  vm.update(tick, { reload: 1 });
  assert.equal(vm.artPose().cellExtension, 0);
  advance({ raise: 0 });
  assert.equal(vm.artPose().raised, false);
  vm.fire();
  assert.ok(!vm.scene.getObjectByName('PistolGasBloom').visible, 'no plume with the pistol hidden');
  vm.reset();
  assert.deepEqual(vm.rig.position.toArray(), hip.toArray());
  assert.equal(vm.artPose().raised, true);
});

test('pistol flame, gas bloom and smoke participate in warmup after style changes', () => {
  const vm = createPistolShowcase({ hand: 'luminous', pistol: 'shadow' });
  const renderer = {
    shadowMap: {}, autoClear: true, getScissor: result => result, getScissorTest: () => false,
    getRenderTarget: () => null, setScissor() {}, setScissorTest() {}, setRenderTarget() {},
  };
  const meshes = vm.warmupMeshes;
  assert.ok(meshes.some(m => m.name === 'MainFlameCone'));
  assert.ok(meshes.some(m => m.name === 'PistolGasBloom'));
  assert.ok(meshes.some(m => m.name === 'PistolAfterSmoke'));
  for (const pistol of STYLE_IDS) {
    vm.setStyles({ pistol });
    assert.equal(vm.warmupMeshes, meshes, 'keep the warmup list across rebuilds');
    vm.update(0, { equip: 0 });
    let drew = false;
    renderer.render = (scene, camera) => {
      if (scene !== vm.scene) return;
      assert.equal(camera, vm.camera);
      const visible = new Set();
      scene.traverseVisible(o => visible.add(o));
      assert.ok(meshes.every(m => visible.has(m) && !m.frustumCulled));
      drew = true;
    };
    warmCombatRendering(renderer, new THREE.Scene(), vm.camera, [], [vm], { display: true });
    assert.ok(drew);
    assert.equal(vm.rig.visible, false, 'warmup does not reveal the holstered rig');
    for (const name of ['PistolGasBloom', 'PistolAfterSmoke']) {
      assert.equal(vm.scene.getObjectByName(name).visible, false, `${name} stays dormant`);
    }
  }
});

test('createEquipMotion: smoothly transitions between rifle, sniper, knife and pistol', () => {
  const models = {
    rifle: createViewmodel('rifle'),
    sniper: createViewmodel('sniper'),
    knife: createKnifeViewmodel(),
    pistol: createPistolShowcase(),
  };
  const drawTime = { rifle: 0.48, sniper: 0.56, knife: KNIFE_DRAW_TIME, pistol: LAN_WEAPONS.pistol.draw };
  const equip = createEquipMotion(models, 'rifle', drawTime);

  assert.deepEqual(equip.snapshot(), {
    kind: 'rifle',
    target: 'rifle',
    phase: 'ready',
    progress: 1,
    stow: 0,
  });
  assert.equal(equip.view(), models.rifle);

  // Full cycle: rifle -> sniper -> pistol -> knife -> rifle
  for (const next of ['sniper', 'pistol', 'knife', 'rifle']) {
    equip.select(next);
    let sawHolster = false;
    let sawDraw = false;
    let prevPhase = null;

    for (let i = 0; i < 120; i++) {
      equip.update(1 / 60, { moving: 0.25, grounded: true, reload: 0 });
      const snap = equip.snapshot();
      assert.ok(Number.isFinite(snap.progress) && snap.progress >= 0 && snap.progress <= 1);
      assert.ok(Number.isFinite(snap.stow) && snap.stow >= 0 && snap.stow <= 1);

      if (snap.phase === 'holster') sawHolster = true;
      if (snap.phase === 'draw') {
        sawDraw = true;
        assert.equal(snap.kind, next, `Active kind should switch to ${next} upon draw phase`);
      }
      if (prevPhase === 'draw' && snap.phase === 'holster') {
        assert.fail(`Unexpected regression from draw back to holster during transition to ${next}`);
      }
      prevPhase = snap.phase;

      // Active viewmodel transforms remain finite throughout the swap.
      const activeRig = equip.view().rig;
      activeRig.updateMatrixWorld(true);
      assertFiniteVec3(activeRig.position, `equip(${next}) active rig position`);
    }

    assert.equal(sawHolster, true, `Expected holster phase when switching to ${next}`);
    assert.equal(sawDraw, true, `Expected draw phase when switching to ${next}`);
    assert.deepEqual(equip.snapshot(), {
      kind: next,
      target: next,
      phase: 'ready',
      progress: 1,
      stow: 0,
    });
    assert.equal(equip.view(), models[next]);
  }

  assert.equal(drawTime.pistol, .26);
  equip.select('pistol');
  equip.update(.11);
  assert.deepEqual(equip.snapshot(), { kind: 'pistol', target: 'pistol', phase: 'draw', progress: 0, stow: 0 });
  assert.equal(models.pistol.rig.visible, false);
  models.pistol.setStyles({ pistol: 'shadow' });
  assert.equal(models.pistol.rig.visible, false, 'style changes do not flash a hidden rig');
  equip.update(.149);
  assert.equal(models.pistol.rig.visible, true);
  assert.equal(equip.snapshot().phase, 'draw');
  equip.update(.001);
  assert.equal(equip.snapshot().phase, 'ready');
  equip.select('rifle');
  equip.update(.10);
  assert.equal(models.pistol.rig.visible, false);
  assert.equal(equip.snapshot().kind, 'rifle');

  // Immediate reveal when previously hidden (wasHidden = true).
  equip.select('knife', true);
  assert.equal(equip.snapshot().kind, 'knife');
  assert.equal(equip.snapshot().phase, 'draw');
  for (let i = 0; i < 60; i++) equip.update(1 / 60, { moving: 0, grounded: true, reload: 0 });
  assert.equal(equip.snapshot().phase, 'ready');
  assert.equal(equip.snapshot().kind, 'knife');

  // Re-selecting current weapon mid-holster cancels swap and returns smoothly to ready.
  equip.select('sniper');
  equip.update(0.03, { moving: 0, grounded: true, reload: 0 });
  assert.equal(equip.snapshot().phase, 'holster');
  equip.select('knife');
  assert.equal(equip.snapshot().phase, 'draw');
  assert.equal(equip.snapshot().kind, 'knife');
  for (let i = 0; i < 60; i++) equip.update(1 / 60, { moving: 0, grounded: true, reload: 0 });
  assert.deepEqual(equip.snapshot(), {
    kind: 'knife',
    target: 'knife',
    phase: 'ready',
    progress: 1,
    stow: 0,
  });
});

test('all 6 firearms expose physical grip sockets (foregrip vs handguard), align index to trigger, and keep natural wrist angles', () => {
  const expectedSupport = {
    'rifle:tactical': 'foregrip',
    'rifle:luminous': 'handguard',
    'rifle:shadow': 'foregrip',
    'sniper:tactical': 'handguard',
    'sniper:luminous': 'handguard',
    'sniper:shadow': 'handguard',
  };

  for (const kind of ['rifle', 'sniper']) {
    for (const weaponStyle of STYLE_IDS) {
      const spec = buildWeaponModel(kind, weaponStyle, { value: 0 });
      assert.ok(spec.rightSocket?.trigger && spec.rightSocket?.beavertail && spec.rightSocket?.palmTarget, `${kind}:${weaponStyle} missing rightSocket`);
      assert.equal(spec.leftSocket?.mode, expectedSupport[`${kind}:${weaponStyle}`], `${kind}:${weaponStyle} leftSocket.mode mismatch`);
      assert.ok(spec.leftSocket?.palmTarget && spec.leftSocket?.thumbRest, `${kind}:${weaponStyle} missing leftSocket targets`);
      assert.ok(spec.reloadSocket?.grabOffset && spec.reloadSocket?.dropOffset, `${kind}:${weaponStyle} missing reloadSocket`);

      for (const handStyle of STYLE_IDS) {
        const vm = createViewmodel(kind, { handStyle, weaponStyle });
        for (let i = 0; i < 4; i++) vm.update(1 / 60, { equip: 1, reload: 0, aim: false });
        vm.scene.updateMatrixWorld(true);

        const triggerFace = vm.scene.getObjectByName('TriggerFace');
        assert.ok(triggerFace, `${kind}:${weaponStyle} missing TriggerFace node`);
        checkTriggerContact(vm, -.123, `${kind}:${weaponStyle}x${handStyle}`);

        // Right palm volar must face inward toward pistol grip (smaller body-local X than dorsal back).
        const body = vm.rig.children.find((c) => c.name?.startsWith('EQ-17') || c.name?.startsWith('NT-90'));
        const bodyInv = body.matrixWorld.clone().invert();
        const rVolar = vm.scene.getObjectByName('RightPalmVolar').getWorldPosition(new THREE.Vector3()).applyMatrix4(bodyInv);
        const rDorsal = vm.scene.getObjectByName('RightPalmDorsal').getWorldPosition(new THREE.Vector3()).applyMatrix4(bodyInv);
        assert.ok(rVolar.x < rDorsal.x, `${kind}:${weaponStyle}x${handStyle} RightPalm faces wrong way (volar.x=${rVolar.x}, dorsal.x=${rDorsal.x})`);

        // Left palm volar must stay seated near leftSocket.palmTarget (no 30mm floating gaps!).
        const lVolar = vm.scene.getObjectByName('LeftPalmVolar').getWorldPosition(new THREE.Vector3()).applyMatrix4(bodyInv);
        const lTargetGapMm = lVolar.distanceTo(spec.leftSocket.palmTarget) * 1000;
        assert.ok(lTargetGapMm <= 18, `${kind}:${weaponStyle}x${handStyle} LeftPalmVolar drifted ${lTargetGapMm.toFixed(1)}mm from leftSocket`);

        // Wrist bend stays straight-line & anatomical (<= 40 deg) on both hands.
        for (const side of ['Right', 'Left']) {
          const sleeve = vm.scene.getObjectByName(`${side} sleeve`);
          const wrist = vm.scene.getObjectByName(`${side}Wrist`);
          const midMcp = vm.scene.getObjectByName(`${side}MiddleMCP`);
          const forearmDir = sleeve.localToWorld(new THREE.Vector3(0, 1, 0)).sub(sleeve.localToWorld(new THREE.Vector3(0, 0, 0))).normalize();
          const handDir = midMcp.getWorldPosition(new THREE.Vector3()).sub(wrist.getWorldPosition(new THREE.Vector3())).normalize();
          const bendDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(forearmDir.dot(handDir), -1, 1)));
          assert.ok(bendDeg <= 40, `${kind}:${weaponStyle}x${handStyle} ${side} wrist bend ${bendDeg.toFixed(1)}deg exceeds 40deg`);
        }
        vm.fire();
        vm.update(1 / 60, { equip: 1, aim: true });
        checkTriggerContact(vm, -.123, `${kind}:${weaponStyle}x${handStyle} recoil`);
      }
    }
  }
});
