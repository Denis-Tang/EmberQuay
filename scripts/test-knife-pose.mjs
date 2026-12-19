import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { surfaceDistance } from './viewmodel-surface.mjs';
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

test('inspect(): turns the glove, articulates the fingers, holds, and supports all cancellation paths', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'luminous' });
  settleToIdle(vm);

  const palm = findNode(vm, 'RightHand');
  const middleMcp = findNode(vm, 'RightMiddleMCP');
  const restPalm = palm.quaternion.clone();
  const restMiddleMcpX = middleMcp.rotation.x;

  assert.equal(vm.artPose().inspecting, false);
  assert.equal(vm.inspect(), true);
  assert.equal(vm.artPose().inspecting, true);

  let palmAngle = 0;
  let maxMiddleSplayDelta = 0;
  for (let i = 0; i < 90; i++) {
    vm.update(1 / 60);
    palmAngle = Math.max(palmAngle, palm.quaternion.angleTo(restPalm));
    maxMiddleSplayDelta = Math.max(maxMiddleSplayDelta, middleMcp.rotation.x - restMiddleMcpX);
  }

  assert.equal(vm.artPose().inspecting, true, 'Inspect should stay active during showcase');
  assert.ok(palmAngle > 1.8, 'The hand should visibly turn with the model');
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
    let widestDx = 0;
    let minDz = 0;
    for (let i = 0; i < 62; i++) {
      vm.update(1 / 120);
      const angle = cluster.quaternion.angleTo(restQuat);
      minDz = Math.min(minDz, cluster.position.z - restPos.z);
      maxAngle = Math.max(angle, maxAngle);
      // Peak wrist rotation can precede the sweep during anticipation.
      const dx = cluster.position.x - restPos.x;
      if ((i + 1) / 120 >= KNIFE_LIGHT_HIT_DELAY && Math.abs(dx) > Math.abs(widestDx)) widestDx = dx;
    }
    peakDx.push(widestDx);
    assert.ok(maxAngle > 0.4, `Light slash #${hit + 1} peak rotation too small (${maxAngle})`);
    assert.ok(minDz < -0.36, `Light slash #${hit + 1} expected forward -Z reach, got minDz=${minDz}`);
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

test('heavySlash(): arcs from high near the camera to below center, with a flash, follow-through and clean settle', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'shadow' });
  settleToIdle(vm);

  const cluster = findNode(vm, 'Right glove and grip');
  const biteAxis = findNode(vm, 'FreeRailFlipAxis');
  const bladeTip = findNode(vm, 'BladeTip');
  const thrustFx = findNode(vm, 'HeavyThrustFlashFX');
  const wrist = findNode(vm, 'RightWrist');
  const restWrist = worldPos(wrist);

  const restQuat = cluster.quaternion.clone();
  const restPos = cluster.position.clone();
  const baseFov = vm.camera.fov;
  assert.equal(baseFov, 64);

  vm.heavySlash();
  let minDz = 0;
  const bladeAxis = findNode(vm, 'BladeFlipAxis');
  let maxFov = baseFov;
  let maxLunge = 0;
  let peakFlashVisible = false;
  let highWrist, hitWrist, hitScreen;
  let hitTipZ = 0;

  const dt = 1 / 120;
  for (let i = 1; i <= 96; i++) {
    vm.update(dt);
    const t = i * dt;
    minDz = Math.min(minDz, cluster.position.z - restPos.z);
    assert.ok(Math.abs(biteAxis.rotation.z) < .001 && Math.abs(bladeAxis.rotation.z) < .001,
      `Heavy frame ${i}: the blade and both handles must turn as one locked unit`);
    maxFov = Math.max(maxFov, vm.camera.fov);
    const kick = vm.getCameraKick();
    maxLunge = Math.max(maxLunge, kick.lunge);
    if (thrustFx.visible) peakFlashVisible = true;
    if (i === 16) {
      highWrist = worldPos(wrist);
      assert.ok(highWrist.z > restWrist.z + .04, 'The hand must come back toward the camera');
      const { x, y } = screen(vm, wrist);
      assert.ok(x > .69 && x < .9 && y < .19, 'The hand should rise into the upper right');
      const tip = screen(vm, bladeTip);
      assert.ok(tip.y > y + .09 && tip.y < .38 && tip.x < x - .2,
        'At the top the reversed blade should already point down and left of the fist');
    }

    if (Math.abs(t - KNIFE_HEAVY_HIT_DELAY) < dt * 0.75) {
      vm.scene.updateMatrixWorld(true);
      vm.camera.updateMatrixWorld();
      const tipW = worldPos(bladeTip);
      hitScreen = screen(vm, bladeTip);
      hitWrist = worldPos(wrist);
      hitTipZ = tipW.z;
    }
    if (i >= 29 && i <= 48) {
      assert.ok(screen(vm, bladeTip).y > .63 && worldPos(wrist).z < -.74, 'Premature return from impact');
    }
  }

  assert.ok(minDz < -.40 && hitWrist.z < highWrist.z - .42 && hitWrist.y < highWrist.y - .16);
  assert.ok(Math.abs(hitScreen.x - .5) < .04 && hitScreen.y > .61 && hitScreen.y < .71,
    `Expected lower-center contact, got ${hitScreen.toArray()}`);
  assert.ok(hitTipZ < -.9, `Expected strong depth change at impact, got z=${hitTipZ.toFixed(3)}`);
  assert.ok(maxFov > 67, `Expected dynamic wide-angle FOV surge on heavy thrust, got maxFov=${maxFov.toFixed(2)}`);
  assert.ok(maxLunge > 0.8, `Expected strong camera lunge telemetry, got ${maxLunge.toFixed(3)}`);
  assert.ok(peakFlashVisible, 'Expected HeavyThrustFlashFX to trigger during impact peak');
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

test('idle pose, wrist angle, draw and heavy action preserve the expected hand orientation', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'luminous' });
  settleToIdle(vm);
  vm.scene.updateMatrixWorld(true);

  const rHand = findNode(vm, 'RightHand');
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

  vm.draw();
  vm.update(0, { equip: 0.35 });
  assert.ok(middleMcp.rotation.x > -0.35, 'Draw pose should visibly open the middle finger');

  // Check the contact frame after the draw has settled.
  settleToIdle(vm);
  vm.heavySlash();
  for (let i = 1; i <= 90; i++) {
    vm.update(1 / 120);
    if (i < 12 || i > 54) continue;
    assert.ok(bladeUlnarDot() > .85, `Heavy frame ${i}: blade must exit on the little-finger side`);
    const tip = screen(vm, bladeTip), heel = screen(vm, bladeHeel);
    assert.ok(tip.x < heel.x && tip.y > heel.y, `Heavy frame ${i}: blade should point down-left`);
  }
  assert.ok(bladeUlnarDot() < -.5, 'Recover to the thumb-side grip');

  vm.dispose();
});

function screen(vm, node, y = 0) {
  vm.camera.updateMatrixWorld();
  const p = node.localToWorld(new THREE.Vector3(0, y, 0)).project(vm.camera);
  return new THREE.Vector2((1 + p.x) / 2, (1 - p.y) / 2);
}

test('the visible edge faces outward in the idle pose and after recovery on all finishes', () => {
  const vm = createKnifeViewmodel();
  // Use surface vertices at the same height. Pivot orientation alone cannot
  // distinguish the two sides of the rendered mesh.
  function midpoint(name) {
    const mesh = findNode(vm, name);
    const position = mesh.geometry.getAttribute('position');
    const point = new THREE.Vector3(), sum = new THREE.Vector3();
    let count = 0;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      if (point.y > .08 && point.y < .12) {
        sum.add(point);
        count++;
      }
    }
    assert.ok(count > 0);
    return mesh.localToWorld(sum.divideScalar(count));
  }
  for (const style of STYLE_IDS) {
    vm.setStyles({ hand: style, knife: style });
    for (const action of ['draw', 'inspect', 'slash', 'heavySlash']) {
      vm[action]();
      for (let i = 0; i < 40; i++) vm.update(.05);
      vm.cancelInspect();
      for (let i = 0; i < 8; i++) vm.update(.05);
      const direction = midpoint('BladeEdge').sub(midpoint('BladeSpine')).normalize();
      assert.ok(direction.x > .35 && direction.z < -.12 && direction.y > .65,
        `${style} ${action} returned with inward-facing edge: ${direction.toArray()}`);
    }
  }
  vm.dispose();
});

test('16:10 framing holds for seven seconds, then returns to the original silhouette', () => {
  const vm = createKnifeViewmodel();
  vm.resize(1.6);
  settleToIdle(vm);
  const tip = findNode(vm, 'BladeTip');
  const fixed = findNode(vm, 'RightGripRail');
  const free = findNode(vm, 'BiteHandle');
  const wrist = findNode(vm, 'RightWrist');
  const near = (point, x, y) => {
    assert.ok(point.distanceTo(new THREE.Vector2(x, y)) < .055, `Expected (${x}, ${y}), got ${point.toArray()}`);
  };
  const idle = screen(vm, tip);
  near(idle, .45, .57);
  near(screen(vm, fixed), .63, .70);
  vm.inspect(true);
  for (let i = 0; i < 110; i++) vm.update(1 / 60);
  const held = screen(vm, tip);
  near(held, .78, .22);
  near(screen(vm, fixed), .66, .46);
  near(screen(vm, fixed, -.16), .45, .60);
  near(screen(vm, free, -.16), .53, .79);
  near(screen(vm, wrist), .73, .82);
  for (let i = 0; i < 420; i++) {
    vm.update(1 / 60);
    assert.ok(screen(vm, tip).distanceTo(held) < .03, 'Held inspection must not restart or drift out of frame');
  }
  vm.inspect(false);
  for (let i = 0; i < 60; i++) vm.update(1 / 60);
  assert.ok(screen(vm, tip).distanceTo(idle) < .03);
  vm.dispose();
});

test('the animated glove touches opaque geometry through draw, inspect, interrupts, attacks and style changes', t => {
  const vm = createKnifeViewmodel();
  let maxGlove = 0, maxProp = 0;
  for (const style of STYLE_IDS) {
    vm.setStyles({ hand: style, knife: style });
    const thumb = findNode(vm, 'RightThumbIP');
    const contact = findNode(vm, 'RightThumbContact');
    const rail = findNode(vm, 'RightGripRail');
    const hub = findNode(vm, 'BalisongSpinHub');
    const advance = frames => {
      for (let f = 0; f < frames; f++) {
        vm.update(1 / 120);
        const p = worldPos(contact);
        assert.ok(worldPos(hub).distanceTo(p) < 1e-6, 'The attachment must follow the animated hand');
        if (f % 10 === 0 || f === frames - 1) {
          maxGlove = Math.max(maxGlove, surfaceDistance(thumb, p));
          maxProp = Math.max(maxProp, surfaceDistance(rail, p));
        }
      }
    };
    vm.draw();
    const palm = findNode(vm, 'RightHand');
    const rest = palm.quaternion.clone();
    vm.inspect(true);
    advance(60);
    assert.ok(palm.quaternion.angleTo(rest) < 1e-6, 'Inspection should wait for the draw');
    advance(81);
    assert.ok(palm.quaternion.angleTo(rest) > 1.6, 'Queued inspection did not start');
    vm.cancelInspect();
    advance(8);
    vm.inspect();
    advance(186);
    vm.slash();
    advance(51);
    vm.slash();
    advance(51);
    vm.inspect();
    advance(107);
    vm.heavySlash();
    advance(90);
  }
  t.diagnostic(`Maximum marker distance to solid glove / prop in mm: ${(maxGlove * 1000).toFixed(3)} / ${(maxProp * 1000).toFixed(3)}`);
  assert.ok(maxGlove < .002 && maxProp < .002);
  vm.dispose();
});

function projectedWidth(vm, part) {
  vm.camera.updateMatrixWorld();
  part.updateWorldMatrix(true, true);
  const view = new THREE.Matrix4().multiplyMatrices(vm.camera.projectionMatrix, vm.camera.matrixWorldInverse);
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3();
  let left = Infinity, right = -Infinity;
  part.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.material.transparent) return;
    const positions = mesh.geometry.getAttribute('position');
    matrix.multiplyMatrices(view, mesh.matrixWorld);
    for (let i = 0; i < positions.count; i++) {
      const { x } = point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  });
  return (right - left) * .5;
}

test('light combo sweeps in opposite directions while visibly extending into the scene', t => {
  const vm = createKnifeViewmodel();
  const tip = findNode(vm, 'BladeTip');
  const wrist = findNode(vm, 'RightWrist');
  const cuff = findNode(vm, 'RightCuffHardware');
  const contact = Math.round(KNIFE_LIGHT_HIT_DELAY * 120) - 1;
  for (const aspect of [4 / 3, 16 / 10, 16 / 9]) {
    vm.resize(aspect);
    vm.update(0, { equip: 1 });
    for (const direction of [1, -1]) {
      const points = [], wrists = [], depth = [];
      const startZ = worldPos(wrist).z;
      const startWidth = projectedWidth(vm, cuff);
      let ratio;
      vm.slash();
      for (let f = 0; f < Math.ceil(KNIFE_LIGHT_CADENCE * 120); f++) {
        vm.update(1 / 120);
        points.push(screen(vm, tip));
        wrists.push(screen(vm, wrist));
        depth.push(worldPos(wrist).z);
        if (f === contact) ratio = projectedWidth(vm, cuff) / startWidth;
      }
      const visible = ({ x, y }) => x > 0 && x < 1 && y > 0 && y < 1;
      assert.ok(points.every(visible) && wrists.every(visible), 'The action should fit within the viewport');
      const a = points[7], b = points[25];
      assert.ok((b.x - a.x) * direction > .56, 'The arc should cover most of the frame');
      assert.ok(depth[7] - depth[contact] > .30, 'Keep the arm close until the downswing');
      if (direction === 1) {
        assert.ok(wrists[7].y < .27 && a.y < .18 && b.y - a.y > .42,
          'Lift the whole arm high left before cutting down to the right');
      } else {
        assert.ok(wrists[7].x > .78 && wrists[7].y > .68, 'Load the return cut low on the right');
        assert.ok(wrists[7].x - wrists[25].x > .60 && wrists[29].x < .24,
          'Carry the wrist across to the far left before recovering');
        assert.ok(Math.abs(a.y - b.y) < .14, 'Return cut must be flatter than the diagonal');
        assert.ok(points[contact].y < Math.min(a.y, b.y) - .07, 'Return cut must crest near center');
        assert.ok(wrists[7].x < a.x - .10, 'Turn the point to the right before sweeping left');
      }
      assert.ok((wrists[25].x - wrists[7].x) * direction > .44, 'The arm must travel with the prop');
      if (aspect === 1.6) {
        t.diagnostic(`Wrist span ${Math.abs(wrists[25].x - wrists[7].x).toFixed(3)} of frame, cuff width ${ratio.toFixed(3)} of idle`);
      }
      assert.ok(ratio > .30 && ratio < .52, 'The visible cuff should recede without disappearing');
      assert.ok(points[contact].distanceTo(new THREE.Vector2(.5, .5)) < .09);
      assert.ok(depth[contact] < startZ - .35, 'The extension must come from the hand, not a zoom');
      assert.ok(Math.abs(depth[contact] - Math.min(...depth)) < .01, 'Peak reach should coincide with contact');
      assert.ok(depth.slice(contact - 2, contact + 5).every(z => z < startZ - .29), 'Do not retract during the sweep');
      for (let i = 1; i < points.length; i++) {
        assert.ok(points[i].distanceTo(points[i - 1]) < .14, 'The sweep jumped between frames');
      }
    }
  }
  vm.dispose();
});

test('a pause or heavy attack resets the light combo to the diagonal opener', () => {
  const vm = createKnifeViewmodel();
  vm.resize(1.6);
  vm.update(0, { equip: 1 });
  for (const heavy of [false, true]) {
    vm.reset();
    vm.update(0, { equip: 1 });
    vm.slash();
    for (let i = 0; i < (heavy ? 51 : 66); i++) vm.update(1 / 120);
    if (heavy) vm.heavySlash();
    vm.slash();
    for (let i = 0; i < 8; i++) vm.update(1 / 120);
    assert.ok(screen(vm, findNode(vm, 'BladeTip')).x < .2);
  }
  vm.dispose();
});

test('repeated F presses can reverse the return without a discontinuity or a stale trail', () => {
  const vm = createKnifeViewmodel();
  vm.resize(1.6);
  const mount = findNode(vm, 'BalisongMount');
  const trail = findNode(vm, 'BladeTrail');
  const rotation = () => mount.getWorldQuaternion(new THREE.Quaternion());
  const start = rotation();
  let last = start;
  for (const steps of [60, 8, 7, 4, 15, 16, 34, 21, 181, 48]) {
    vm.inspect();
    for (let f = 0; f < steps; f++) {
      vm.update(1 / 120);
      const current = rotation();
      assert.ok(current.angleTo(last) < .42, 'Discontinuity across inspection blend');
      assert.equal(trail.visible, false);
      last = current;
    }
  }
  assert.equal(vm.artPose().inspecting, false);
  assert.ok(last.angleTo(start) < .02);
  vm.dispose();
});

test('trails fade on animation time and never linger into a queued inspection', () => {
  const vm = createKnifeViewmodel();
  const trail = findNode(vm, 'BladeTrail');
  for (const hz of [20, 60, 120, 240]) {
    for (const [action, limit] of [['draw', .70], ['slash', .34], ['heavySlash', .38]]) {
      vm[action]();
      let last = 0;
      for (let frame = 1; frame <= hz; frame++) {
        vm.update(1 / hz);
        if (trail.visible) last = frame / hz;
      }
      assert.ok(last > .15 && last <= limit, `${action} trail lasted ${last}s at ${hz} Hz`);
    }
    vm.draw();
    vm.inspect(true);
    for (let frame = 1; frame <= hz; frame++) {
      vm.update(1 / hz);
      if (frame / hz >= .63) assert.equal(trail.visible, false, `stale draw trail at ${hz} Hz`);
    }
  }
  vm.dispose();
});

test('the index stays near the prop through the fast inspection accents and the held pose', () => {
  const vm = createKnifeViewmodel();
  const tip = findNode(vm, 'RightIndexTip');
  const rail = findNode(vm, 'RightGripRail');
  vm.inspect();
  for (let frame = 1; frame <= 220; frame++) {
    vm.update(1 / 120);
    // The tip marker is at the center of the fingertip, not on its surface.
    if (frame >= 22 && frame % 4 === 0) assert.ok(surfaceDistance(rail, worldPos(tip)) < .016);
  }
  vm.dispose();
});

test('switching from the held pose to either attack keeps the entire silhouette in view', () => {
  const vm = createKnifeViewmodel();
  vm.resize(1.6);
  const points = [['BladeTip', 0], ['RightGripRail', -.16], ['BiteHandle', -.17], ['RightWrist', 0]]
    .map(([name, y]) => [findNode(vm, name), y]);
  for (const action of ['slash', 'heavySlash']) {
    vm.reset();
    vm.update(0, { equip: 1 });
    vm.inspect(true);
    for (let i = 0; i < 110; i++) vm.update(1 / 60);
    vm[action]();
    for (let f = 1; f <= 16; f++) {
      vm.update(1 / 120);
      for (const [node, offset] of points) {
        const { x, y } = screen(vm, node, offset);
        assert.ok(x > 0 && x < 1 && y > 0 && y < 1, `${action} frame ${f} clips ${node.name} at ${x},${y}`);
      }
    }
  }
  vm.dispose();
});

test('residual sprint and look motion do not clip the prop on the next gesture', () => {
  const vm = createKnifeViewmodel({ handStyle: 'shadow', knifeStyle: 'luminous' });
  vm.resize(1.55); // Last aspect before narrow-screen framing takes over.
  const points = [['BladeTip', 0], ['RightGripRail', -.16], ['BiteHandle', -.18], ['RightWrist', 0]]
    .map(([name, y]) => [findNode(vm, name), y]);
  for (const direction of [-1, 1]) {
    const motion = { moving: 1, lookX: direction * 28, lookY: direction * 20 };
    for (const action of ['slash', 'heavySlash', 'inspect']) {
      vm.reset();
      vm.update(0, { equip: 1 });
      for (let i = 0; i < 23; i++) vm.update(.05, { ...motion, sprinting: true });
      vm[action]();
      for (let i = 1; i <= (action === 'inspect' ? 108 : 45); i++) {
        vm.update(1 / 60, motion);
        for (const [node, offset] of points) {
          const { x, y } = screen(vm, node, offset);
          assert.ok(x > 0 && x < 1 && y > 0 && y < 1, `${action} frame ${i} clips ${node.name} at ${x},${y} after running`);
        }
      }
    }
  }
  vm.dispose();
});
