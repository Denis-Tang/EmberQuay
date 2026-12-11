import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  createKnifeViewmodel,
  KNIFE_DRAW_TIME,
  KNIFE_HEAVY_CADENCE,
  KNIFE_HEAVY_HIT_DELAY,
  KNIFE_LIGHT_CADENCE,
  KNIFE_LIGHT_HIT_DELAY,
} from '../src/knife-viewmodel.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const FOREARM_MIN_SCALE_Y = 0.30;
const FOREARM_MAX_SCALE_Y = 0.56;

function findNode(vm, name) {
  const node = vm.scene.getObjectByName(name);
  assert.ok(node, `Expected scene node "${name}" to exist`);
  return node;
}

function worldPos(node) {
  return node.getWorldPosition(new THREE.Vector3());
}

function assertFiniteVec3(vec, label) {
  assert.ok(
    Number.isFinite(vec.x) && Number.isFinite(vec.y) && Number.isFinite(vec.z),
    `${label} has non-finite coordinates: (${vec.x}, ${vec.y}, ${vec.z})`,
  );
}

function assertHandChirality(vm, contextLabel) {
  vm.scene.updateMatrixWorld(true);
  for (const [side, expected] of [['Right', 1], ['Left', -1]]) {
    const dorsal = worldPos(findNode(vm, `${side}PalmDorsal`))
      .sub(worldPos(findNode(vm, `${side}PalmVolar`)))
      .normalize();
    const indexMcp = worldPos(findNode(vm, `${side}IndexMCP`));
    const pinkyMcp = worldPos(findNode(vm, `${side}PinkyMCP`));
    const radial = indexMcp.clone().sub(pinkyMcp).normalize();

    const avgMcp = new THREE.Vector3();
    for (const f of FINGERS) avgMcp.add(worldPos(findNode(vm, `${side}${f}MCP`)));
    avgMcp.multiplyScalar(0.25);
    const forward = avgMcp.sub(worldPos(findNode(vm, `${side}Wrist`))).normalize();

    const chirality = dorsal.clone().cross(forward).dot(radial);
    assert.ok(
      expected * chirality > 0.7,
      `${contextLabel} ${side} hand chirality failed: expected sign ${expected}, got ${chirality.toFixed(4)}`,
    );

    const radialOrtho = radial.clone().addScaledVector(forward, -radial.dot(forward)).normalize();
    const thumbRadial = worldPos(findNode(vm, `${side}ThumbRadial`));
    const thumbDot = thumbRadial.clone().sub(indexMcp).dot(radialOrtho);
    assert.ok(
      thumbDot > 0,
      `${contextLabel} ${side} ThumbRadial must lie on anatomical radial side of IndexMCP (dot=${thumbDot.toFixed(5)})`,
    );
    const thumbMcp = worldPos(findNode(vm, `${side}ThumbMCP`));
    const thumbMcpDot = thumbMcp.sub(indexMcp).dot(radialOrtho);
    assert.ok(
      thumbMcpDot > 0,
      `${contextLabel} ${side} ThumbMCP must lie on anatomical radial side of IndexMCP (dot=${thumbMcpDot.toFixed(5)})`,
    );
  }
}

function assertForearmsAnchored(vm, contextLabel) {
  vm.scene.updateMatrixWorld(true);
  for (const side of ['Right', 'Left']) {
    const sleeve = findNode(vm, `${side} sleeve`);
    const wrist = findNode(vm, `${side}Wrist`);

    assertFiniteVec3(sleeve.position, `${contextLabel} ${side} sleeve position`);
    assertFiniteVec3(sleeve.scale, `${contextLabel} ${side} sleeve scale`);
    assert.ok(
      Number.isFinite(sleeve.quaternion.x) &&
      Number.isFinite(sleeve.quaternion.y) &&
      Number.isFinite(sleeve.quaternion.z) &&
      Number.isFinite(sleeve.quaternion.w),
      `${contextLabel} ${side} sleeve quaternion has NaN/Infinity`,
    );

    assert.ok(
      sleeve.scale.y >= FOREARM_MIN_SCALE_Y && sleeve.scale.y <= FOREARM_MAX_SCALE_Y,
      `${contextLabel} ${side} forearm scale.y=${sleeve.scale.y.toFixed(4)} outside [${FOREARM_MIN_SCALE_Y}, ${FOREARM_MAX_SCALE_Y}]`,
    );

    const sleeveWristEnd = sleeve.localToWorld(new THREE.Vector3(0, 1, 0));
    const wristWorld = worldPos(wrist);
    const dist = sleeveWristEnd.distanceTo(wristWorld);
    assert.ok(
      dist < 1e-4,
      `${contextLabel} ${side} sleeve wrist anchor drifted by ${dist.toFixed(6)}m from ${side}Wrist`,
    );
  }
}

function settleToIdle(vm) {
  // Advance a couple frames so world matrices and idle damping are settled.
  for (let i = 0; i < 4; i++) vm.update(1 / 60, { equip: 1 });
}

test('knife timing constants match gameplay draw, cadence, and visual hit-sync delays', () => {
  assert.equal(KNIFE_DRAW_TIME, 0.42);
  assert.equal(KNIFE_LIGHT_CADENCE, 0.42);
  assert.equal(KNIFE_HEAVY_CADENCE, 0.72);
  assert.ok(Math.abs(KNIFE_HEAVY_HIT_DELAY - 0.72 * 0.32) < 1e-9);
  assert.ok(Math.abs(KNIFE_LIGHT_HIT_DELAY - 0.42 * 0.29) < 1e-9);
});

test('right (+1) and left (-1) hand anatomical chirality and radial thumb placement across all 3 hand styles', () => {
  for (const style of STYLE_IDS) {
    const vm = createKnifeViewmodel({ handStyle: style, knifeStyle: style });
    vm.update(1 / 60, { equip: 1 });
    assertHandChirality(vm, `init(${style})`);
  }

  // Also verify chirality after runtime setStyles switches.
  const dynamicVm = createKnifeViewmodel({ handStyle: 'tactical', knifeStyle: 'tactical' });
  for (const style of STYLE_IDS) {
    dynamicVm.setStyles({ hand: style });
    dynamicVm.update(1 / 60, { equip: 1 });
    assertHandChirality(dynamicVm, `setStyles(${style})`);
  }
});

test('forearm sleeves anchor precisely to RightWrist and LeftWrist on initial construction and after setStyles', () => {
  for (const style of STYLE_IDS) {
    const vm = createKnifeViewmodel({ handStyle: style, knifeStyle: 'luminous' });
    assertForearmsAnchored(vm, `initial(${style})`);
  }

  const vm = createKnifeViewmodel({ handStyle: 'tactical', knifeStyle: 'tactical' });
  settleToIdle(vm);
  for (const style of ['luminous', 'shadow', 'tactical']) {
    vm.setStyles({ hand: style });
    assertForearmsAnchored(vm, `post-setStyles(${style})`);
  }
});

test('forearm sleeves stay anchored and within [0.30, 0.56] scale Y throughout draw, inspect, light slash, and heavy stab', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'luminous' });
  settleToIdle(vm);

  // Draw
  vm.draw();
  for (let i = 0; i <= 80; i++) {
    vm.update(1 / 120);
    assertForearmsAnchored(vm, `draw step ${i}`);
  }

  // Inspect
  vm.inspect(true);
  for (let i = 0; i <= 90; i++) {
    vm.update(1 / 60);
    assertForearmsAnchored(vm, `inspect step ${i}`);
  }
  vm.inspect(false);
  for (let i = 0; i <= 30; i++) {
    vm.update(1 / 60);
    assertForearmsAnchored(vm, `inspect-exit step ${i}`);
  }

  // Light slash 2-hit combo
  for (let hit = 0; hit < 2; hit++) {
    vm.slash();
    for (let i = 0; i <= 50; i++) {
      vm.update(1 / 120);
      assertForearmsAnchored(vm, `slash#${hit + 1} step ${i}`);
    }
  }

  // Heavy thrust (0.72s duration -> 95 steps at 120Hz)
  vm.heavySlash();
  for (let i = 0; i <= 95; i++) {
    vm.update(1 / 120);
    assertForearmsAnchored(vm, `heavySlash step ${i}`);
  }
});

test('draw(): blade flips from closed (~ -PI) to open (~ 0) and bite handle swings cleanly from +PI to 0, settling to idle', () => {
  const vm = createKnifeViewmodel({ handStyle: 'tactical', knifeStyle: 'tactical' });
  settleToIdle(vm);

  const cluster = findNode(vm, 'Right glove and grip');
  const bladeAxis = findNode(vm, 'BladeFlipAxis');
  const biteAxis = findNode(vm, 'FreeRailFlipAxis');
  const restQuat = cluster.quaternion.clone();

  vm.draw();
  assert.ok(bladeAxis.rotation.z < -2.8, `Expected blade closed (~ -PI) at draw start, got ${bladeAxis.rotation.z}`);
  assert.ok(biteAxis.rotation.z > 2.8, `Expected bite handle closed (~ +PI) at draw start, got ${biteAxis.rotation.z}`);

  let minBlade = bladeAxis.rotation.z;
  let maxBlade = bladeAxis.rotation.z;
  let minBite = biteAxis.rotation.z;
  let maxBite = biteAxis.rotation.z;

  for (let i = 0; i < 85; i++) {
    vm.update(1 / 120);
    assert.ok(Number.isFinite(bladeAxis.rotation.z), 'Blade rotation became non-finite during draw');
    assert.ok(Number.isFinite(biteAxis.rotation.z), 'Bite handle rotation became non-finite during draw');
    minBlade = Math.min(minBlade, bladeAxis.rotation.z);
    maxBlade = Math.max(maxBlade, bladeAxis.rotation.z);
    minBite = Math.min(minBite, biteAxis.rotation.z);
    maxBite = Math.max(maxBite, biteAxis.rotation.z);
  }

  assert.ok(minBlade < -2.8 && maxBlade > -0.2, `Blade did not swing through full open arc (${minBlade}..${maxBlade})`);
  assert.ok(maxBite > 2.8 && minBite < 0.2, `Bite handle did not swing through full arc (${minBite}..${maxBite})`);
  assert.ok(Math.abs(bladeAxis.rotation.z) < 0.01, `Blade did not settle to 0 (got ${bladeAxis.rotation.z})`);
  assert.ok(Math.abs(biteAxis.rotation.z) < 0.01, `Bite handle did not settle to 0 (got ${biteAxis.rotation.z})`);
  assert.ok(
    cluster.quaternion.angleTo(restQuat) < 0.015,
    `Right glove and grip did not settle to idle after draw (angle=${cluster.quaternion.angleTo(restQuat)})`,
  );
});

test('inspect(): toggles continuous twirl, rotates BalisongSpinHub, splays MiddleMCP, and cleanly cancels via inspect(false), slash(), and heavySlash()', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'luminous' });
  settleToIdle(vm);

  const spinHub = findNode(vm, 'BalisongSpinHub');
  const middleMcp = findNode(vm, 'RightMiddleMCP');
  const restHubZ = spinHub.rotation.z;
  const restMiddleMcpX = middleMcp.rotation.x;

  assert.equal(vm.artPose().inspecting, false);
  assert.equal(vm.inspect(), true);
  assert.equal(vm.artPose().inspecting, true);

  let maxHubDelta = 0;
  let maxMiddleSplayDelta = 0;
  for (let i = 0; i < 90; i++) {
    vm.update(1 / 60);
    maxHubDelta = Math.max(maxHubDelta, Math.abs(spinHub.rotation.z - restHubZ));
    // Splay opens MiddleMCP from flexed (~ -1.18) toward extended (~ -0.22), i.e., positive delta.
    maxMiddleSplayDelta = Math.max(maxMiddleSplayDelta, middleMcp.rotation.x - restMiddleMcpX);
  }

  assert.equal(vm.artPose().inspecting, true, 'Inspect should stay active for continuous twirl');
  assert.ok(maxHubDelta > 3.0, `Expected visible BalisongSpinHub spin during inspect, got delta=${maxHubDelta}`);
  assert.ok(maxMiddleSplayDelta > 0.5, `Expected MiddleMCP finger splay during inspect, got delta=${maxMiddleSplayDelta}`);

  // Cancel via inspect(false)
  assert.equal(vm.inspect(false), false);
  assert.equal(vm.artPose().inspecting, false);

  // Cancel via slash()
  assert.equal(vm.inspect(true), true);
  assert.equal(vm.artPose().inspecting, true);
  vm.slash();
  assert.equal(vm.artPose().inspecting, false, 'slash() must cancel inspect');

  // Settle and cancel via heavySlash()
  for (let i = 0; i < 60; i++) vm.update(1 / 120);
  assert.equal(vm.inspect(true), true);
  assert.equal(vm.artPose().inspecting, true);
  vm.heavySlash();
  assert.equal(vm.artPose().inspecting, false, 'heavySlash() must cancel inspect');
});

test('slash(): alternating 2-hit light combo rotates Right glove and grip (> 0.4 rad) and settles near rest', () => {
  const vm = createKnifeViewmodel({ handStyle: 'luminous', knifeStyle: 'shadow' });
  settleToIdle(vm);

  const cluster = findNode(vm, 'Right glove and grip');
  const restQuat = cluster.quaternion.clone();
  const restPos = cluster.position.clone();
  const peakDx = [];

  for (let hit = 0; hit < 2; hit++) {
    vm.slash();
    let maxAngle = 0;
    let dxAtPeak = 0;
    let minDz = 0;
    for (let i = 0; i < 62; i++) {
      vm.update(1 / 120);
      const angle = cluster.quaternion.angleTo(restQuat);
      minDz = Math.min(minDz, cluster.position.z - restPos.z);
      if (angle > maxAngle) {
        maxAngle = angle;
        dxAtPeak = cluster.position.x - restPos.x;
      }
    }
    peakDx.push(dxAtPeak);
    assert.ok(maxAngle > 0.4, `Light slash #${hit + 1} peak rotation too small (${maxAngle})`);
    assert.ok(minDz < -0.25, `Light slash #${hit + 1} expected forward -Z reach, got minDz=${minDz}`);
    assert.ok(
      cluster.quaternion.angleTo(restQuat) < 0.02,
      `Light slash #${hit + 1} failed to settle near rest (angle=${cluster.quaternion.angleTo(restQuat)})`,
    );
  }

  assert.ok(
    peakDx[0] * peakDx[1] < 0,
    `Expected alternating 2-hit light combo directions, got peakDx=${JSON.stringify(peakDx)}`,
  );
});

test('heavySlash(): triggers center-aligned forward -Z thrust, wide-FOV surge, hit flash, CF V-Flip recovery, and clean settle', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'shadow' });
  settleToIdle(vm);

  const cluster = findNode(vm, 'Right glove and grip');
  const biteAxis = findNode(vm, 'FreeRailFlipAxis');
  const bladeTip = findNode(vm, 'BladeTip');
  const thrustFx = findNode(vm, 'HeavyThrustFlashFX');

  const restQuat = cluster.quaternion.clone();
  const restPos = cluster.position.clone();
  const baseFov = vm.camera.fov;
  assert.equal(baseFov, 64);

  vm.heavySlash();
  let minDz = 0;
  let maxBiteFlip = 0;
  let maxFov = baseFov;
  let maxLunge = 0;
  let peakFlashVisible = false;
  let hitNdcDist = Infinity;
  let hitTipZ = 0;

  const dt = 1 / 120;
  for (let i = 1; i <= 96; i++) {
    vm.update(dt);
    const t = i * dt;
    minDz = Math.min(minDz, cluster.position.z - restPos.z);
    maxBiteFlip = Math.max(maxBiteFlip, Math.abs(biteAxis.rotation.z));
    maxFov = Math.max(maxFov, vm.camera.fov);
    const kick = vm.getCameraKick();
    maxLunge = Math.max(maxLunge, kick.lunge);
    if (thrustFx.visible) peakFlashVisible = true;

    if (Math.abs(t - KNIFE_HEAVY_HIT_DELAY) < dt * 0.75) {
      vm.scene.updateMatrixWorld(true);
      vm.camera.updateMatrixWorld();
      const tipW = worldPos(bladeTip);
      const ndc = tipW.clone().project(vm.camera);
      hitNdcDist = Math.hypot(ndc.x, ndc.y);
      hitTipZ = tipW.z;
    }
  }

  assert.ok(minDz < -0.25, `Expected deep forward -Z lunge thrust during heavySlash, got minDz=${minDz}`);
  assert.ok(hitNdcDist < 0.06, `Heavy thrust tip must converge on screen-center crosshair at hit delay (ndcDist=${hitNdcDist.toFixed(4)})`);
  assert.ok(hitTipZ < -0.75, `Heavy thrust tip must drive deep forward along -Z at impact (z=${hitTipZ.toFixed(3)})`);
  assert.ok(maxFov > 67, `Expected dynamic wide-angle FOV surge on heavy thrust, got maxFov=${maxFov.toFixed(2)}`);
  assert.ok(maxLunge > 0.8, `Expected strong camera lunge telemetry, got ${maxLunge.toFixed(3)}`);
  assert.ok(peakFlashVisible, 'Expected HeavyThrustFlashFX to trigger during impact peak');
  assert.ok(maxBiteFlip > 1.8, `Expected CF V-Flip bite-handle recovery swing (> 1.8 rad), got ${maxBiteFlip.toFixed(3)}`);
  assert.equal(thrustFx.visible, false, 'HeavyThrustFlashFX must hide after recovery');
  assert.ok(Math.abs(biteAxis.rotation.z) < 0.01, `Bite handle did not lock back to 0 (got ${biteAxis.rotation.z})`);
  assert.ok(Math.abs(vm.camera.fov - 64) < 0.05, `Camera FOV did not recover to 64 (got ${vm.camera.fov})`);
  assert.ok(
    cluster.quaternion.angleTo(restQuat) < 0.02,
    `Heavy thrust failed to recover rotation to rest (angle=${cluster.quaternion.angleTo(restQuat)})`,
  );
  assert.ok(
    cluster.position.distanceTo(restPos) < 0.015,
    `Heavy thrust failed to recover position to rest (dist=${cluster.position.distanceTo(restPos)})`,
  );
});

test('external-pivot balisong invariants: idle palm seating, outer-thumb draw rollover, outer-knuckle inspect, and forward saber heavy thrust', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'luminous' });
  settleToIdle(vm);
  vm.scene.updateMatrixWorld(true);

  const rHand = findNode(vm, 'RightHand');
  const spinHub = findNode(vm, 'BalisongSpinHub');
  const safeHandle = findNode(vm, 'RightGripRail');
  const bladeTip = findNode(vm, 'BladeTip');
  const bladeHeel = findNode(vm, 'BladeHeel');
  const idxMcp = findNode(vm, 'RightIndexMCP');
  const pinkyMcp = findNode(vm, 'RightPinkyMCP');
  const middleMcp = findNode(vm, 'RightMiddleMCP');
  const sleeve = findNode(vm, 'Right sleeve');
  const wrist = findNode(vm, 'RightWrist');

  const toHandLocal = (worldPt) => worldPt.clone().applyMatrix4(rHand.matrixWorld.clone().invert());
  const bladeUlnarDot = () => {
    const bDir = worldPos(bladeTip).sub(worldPos(bladeHeel)).normalize();
    const uDir = worldPos(pinkyMcp).sub(worldPos(idxMcp)).normalize();
    return bDir.dot(uDir);
  };

  // 1. Idle Ready: safe handle seated on volar palm side, blade extending past radial (thumb/index) side, ergonomic showcase wrist.
  const idleSafeMid = toHandLocal(safeHandle.localToWorld(new THREE.Vector3(0, -0.075, 0)));
  assert.ok(idleSafeMid.z < -0.015 && idleSafeMid.z > -0.042, `Idle safeHandle should sit flush on volar palm, got z=${idleSafeMid.z.toFixed(4)}`);
  assert.ok(bladeUlnarDot() < -0.5, `Idle forward saber grip blade should extend past radial side (dot=${bladeUlnarDot().toFixed(3)})`);

  const forearmDir = sleeve.localToWorld(new THREE.Vector3(0, 1, 0)).sub(sleeve.localToWorld(new THREE.Vector3(0, 0, 0))).normalize();
  const handDir = worldPos(middleMcp).sub(worldPos(wrist)).normalize();
  const wristDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(forearmDir.dot(handDir), -1, 1)));
  assert.ok(wristDeg <= 65, `Knife idle right wrist bend ${wristDeg.toFixed(1)}deg exceeds 65deg`);

  // 2. Draw (Y2K Thumb Rollover): hub moves OUT to outer thumb knuckle clear of palm & lower fingers open!
  vm.draw();
  vm.update(0, { equip: 0.35 });
  vm.scene.updateMatrixWorld(true);
  const drawHub = toHandLocal(worldPos(spinHub));
  assert.ok(drawHub.x < -0.055 && drawHub.z < -0.055, `Draw rollover hub must move outside thumb knuckle (got ${drawHub.toArray().map((n) => n.toFixed(4))})`);
  assert.ok(middleMcp.rotation.x > -0.35, `Draw rollover must open middle finger clear of swing plane (got rotX=${middleMcp.rotation.x.toFixed(3)})`);

  // 3. Inspect (Chaplin / Index-Knuckle Twirl): hub moves OUT to outer index/middle knuckle clear of palm!
  settleToIdle(vm);
  vm.inspect(true);
  for (let i = 0; i < 30; i++) vm.update(1 / 60);
  vm.scene.updateMatrixWorld(true);
  const inspectHub = toHandLocal(worldPos(spinHub));
  assert.ok(inspectHub.y > 0.070 && inspectHub.z < -0.055, `Inspect twirl hub must sit outside index/middle knuckle (got ${inspectHub.toArray().map((n) => n.toFixed(4))})`);
  vm.inspect(false);

  // 4. Heavy Forward Thrust: retains forward saber grip straight into center crosshair (blade past radial side).
  settleToIdle(vm);
  vm.heavySlash();
  for (let i = 0; i < 28; i++) vm.update(KNIFE_HEAVY_HIT_DELAY / 28);
  vm.scene.updateMatrixWorld(true);
  assert.ok(bladeUlnarDot() < -0.3, `Heavy forward thrust must keep forward saber grip with blade past radial side (dot=${bladeUlnarDot().toFixed(3)})`);

  vm.dispose();
});
