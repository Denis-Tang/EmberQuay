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

  for (const category of ['hand', 'knife', 'rifle', 'sniper']) {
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
    { hand: 'tactical', knife: DEFAULT_STYLES.knife, rifle: 'shadow', sniper: 'luminous' },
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

test('createEquipMotion: smoothly transitions between rifle, sniper, and knife', () => {
  const models = {
    rifle: createViewmodel('rifle'),
    sniper: createViewmodel('sniper'),
    knife: createKnifeViewmodel(),
  };
  const drawTime = { rifle: 0.48, sniper: 0.56, knife: KNIFE_DRAW_TIME };
  const equip = createEquipMotion(models, 'rifle', drawTime);

  assert.deepEqual(equip.snapshot(), {
    kind: 'rifle',
    target: 'rifle',
    phase: 'ready',
    progress: 1,
    stow: 0,
  });
  assert.equal(equip.view(), models.rifle);

  // Full cycle: rifle -> sniper -> knife -> rifle
  for (const next of ['sniper', 'knife', 'rifle']) {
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
        const trigW = triggerFace.getWorldPosition(new THREE.Vector3());
        const idxCon = vm.scene.getObjectByName('RightIndexContact').getWorldPosition(new THREE.Vector3());
        const idxTip = vm.scene.getObjectByName('RightIndexTip').getWorldPosition(new THREE.Vector3());
        const idxTrigMm = Math.min(idxCon.distanceTo(trigW), idxTip.distanceTo(trigW)) * 1000;
        assert.ok(idxTrigMm <= 25, `${kind}:${weaponStyle}x${handStyle} RightIndex too far from TriggerFace (${idxTrigMm.toFixed(1)}mm)`);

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
      }
    }
  }
});
