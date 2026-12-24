// Deterministic unit & integration-contract tests for src/touch-controls.js.
// Enforces multi-touch pointer isolation, stick quantization & LAN v4 parity,
// right-drag look scaling/zero-roll, combat ergonomics, environment detection,
// and pointer-lock decoupling in src/main.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BUTTONS,
  FIRE,
  HEAVY,
  JUMP,
  LAN_INPUT_PROTOCOL,
  RELOAD,
  SCOPE,
  inputEdges,
  validInputButtons,
} from '../src/lan-movement.js';
import { stripJsComments } from './repo-guards.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const STICK_KEYS = ['forward', 'back', 'left', 'right', 'sprint'];
const HOLD_KEYS = ['forward', 'back', 'left', 'right', 'sprint', 'crouch', 'fire', 'aim', 'scores'];
const EDGE_BOOL_KEYS = ['fireTap', 'aimTap', 'heavyTap', 'jumpTap', 'reloadTap', 'pauseTap', 'backpackTap', 'inspectTap'];

async function loadTouchControls() {
  try {
    return await import('../src/touch-controls.js');
  } catch (err) {
    assert.fail(`Could not load src/touch-controls.js: ${err?.message ?? err}`);
  }
}

function near(actual, expected, label, tolerance = 1e-9) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} (±${tolerance}), got ${actual}`,
  );
}

function assertStickButtons(actual, expected, label) {
  for (const key of STICK_KEYS) {
    assert.equal(typeof actual[key], 'boolean', `${label}: ${key} must be a strict boolean`);
    assert.equal(actual[key], expected[key], `${label}: ${key}`);
  }
  assert.ok(!(actual.forward && actual.back), `${label}: forward and back cannot both be true`);
  assert.ok(!(actual.left && actual.right), `${label}: left and right cannot both be true`);
}

function assertAllHoldsFalse(holds, label) {
  for (const key of HOLD_KEYS) {
    assert.equal(typeof holds[key], 'boolean', `${label}: holds.${key} must be a strict boolean`);
    assert.equal(holds[key], false, `${label}: holds.${key} must be false`);
  }
}

function assertAllEdgesClear(edges, label) {
  for (const key of EDGE_BOOL_KEYS) {
    assert.equal(typeof edges[key], 'boolean', `${label}: edges.${key} must be a strict boolean`);
    assert.equal(edges[key], false, `${label}: edges.${key} must be false`);
  }
  assert.equal(edges.weaponRequest ?? null, null, `${label}: edges.weaponRequest must be cleared`);
}

function extractBraceBlock(code, blanked, signatureRegex, label) {
  const match = signatureRegex.exec(blanked);
  assert.ok(match, `src/main.js: missing expected block for ${label}`);
  const openIdx = blanked.indexOf('{', match.index + match[0].length - 1);
  assert.ok(openIdx !== -1, `src/main.js: missing opening brace for ${label}`);
  let depth = 0;
  for (let i = openIdx; i < blanked.length; i += 1) {
    const ch = blanked[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(match.index, i + 1);
    }
  }
  assert.fail(`src/main.js: unterminated block for ${label}`);
}

test('touch-controls exports frozen TOUCH_DEFAULTS and required API surface', async () => {
  const mod = await loadTouchControls();
  assert.ok(Object.isFrozen(mod.TOUCH_DEFAULTS), 'TOUCH_DEFAULTS must be frozen');
  assert.deepEqual(mod.TOUCH_DEFAULTS, {
    touchSensitivity: 1.0,
    crouchToggle: true,
    adsToggle: true,
    autoSprintThreshold: 0.78,
    stickDeadzone: 0.14,
    stickRadiusPx: 56,
  });
  assert.equal(typeof mod.quantizeStickToButtons, 'function');
  assert.equal(typeof mod.isMobileTouchEnvironment, 'function');
  assert.equal(typeof mod.createTouchController, 'function');
});

test('quantizeStickToButtons: deadzone, 8 directions, auto-sprint outer ring, diagonal sprint suppression, and NaN/Infinity fail-closed', async () => {
  const { quantizeStickToButtons } = await loadTouchControls();
  const none = { forward: false, back: false, left: false, right: false, sprint: false };

  // Deadzone interior (default stickDeadzone = 0.14) must output all false.
  for (const [nx, ny] of [[0, 0], [0.05, -0.05], [0.13, 0], [-0.13, 0], [0, 0.13], [0, -0.13], [0.09, -0.09]]) {
    assertStickButtons(quantizeStickToButtons(nx, ny), none, `deadzone (${nx}, ${ny})`);
  }

  // 4 cardinal directions in walk ring (below autoSprintThreshold 0.78).
  assertStickButtons(quantizeStickToButtons(0, -0.55), { forward: true, back: false, left: false, right: false, sprint: false }, 'cardinal forward');
  assertStickButtons(quantizeStickToButtons(0, 0.55), { forward: false, back: true, left: false, right: false, sprint: false }, 'cardinal back');
  assertStickButtons(quantizeStickToButtons(0.55, 0), { forward: false, back: false, left: false, right: true, sprint: false }, 'cardinal right');
  assertStickButtons(quantizeStickToButtons(-0.55, 0), { forward: false, back: false, left: true, right: false, sprint: false }, 'cardinal left');

  // 4 diagonal directions in walk ring.
  assertStickButtons(quantizeStickToButtons(0.55, -0.55), { forward: true, back: false, left: false, right: true, sprint: false }, 'diagonal forward-right');
  assertStickButtons(quantizeStickToButtons(-0.55, -0.55), { forward: true, back: false, left: true, right: false, sprint: false }, 'diagonal forward-left');
  assertStickButtons(quantizeStickToButtons(0.55, 0.55), { forward: false, back: true, left: false, right: true, sprint: false }, 'diagonal back-right');
  assertStickButtons(quantizeStickToButtons(-0.55, 0.55), { forward: false, back: true, left: true, right: false, sprint: false }, 'diagonal back-left');

  // Auto-sprint outer ring: -ny >= 0.78 and |nx| < 0.65.
  assertStickButtons(quantizeStickToButtons(0, -1.0), { forward: true, back: false, left: false, right: false, sprint: true }, 'full forward sprint');
  assertStickButtons(quantizeStickToButtons(0, -0.78), { forward: true, back: false, left: false, right: false, sprint: true }, 'exact sprint threshold');
  assertStickButtons(quantizeStickToButtons(0, -0.76), { forward: true, back: false, left: false, right: false, sprint: false }, 'below sprint threshold');
  assert.equal(quantizeStickToButtons(0.15, -0.9).sprint, true, 'slight right lean in forward sprint ring keeps sprint');
  assert.equal(quantizeStickToButtons(-0.2, -0.88).sprint, true, 'slight left lean in forward sprint ring keeps sprint');
  assert.equal(quantizeStickToButtons(0, 1.0).sprint, false, 'full backward must never sprint');
  assert.equal(quantizeStickToButtons(1.0, 0).sprint, false, 'full right strafe must never sprint');
  assert.equal(quantizeStickToButtons(-1.0, 0).sprint, false, 'full left strafe must never sprint');

  // Diagonal sprint suppression: |nx| >= 0.65 suppresses sprint even when -ny >= autoSprintThreshold.
  assertStickButtons(quantizeStickToButtons(0.7, -0.7), { forward: true, back: false, left: false, right: true, sprint: false }, 'outer forward-right suppresses sprint');
  assertStickButtons(quantizeStickToButtons(-0.7, -0.7), { forward: true, back: false, left: true, right: false, sprint: false }, 'outer forward-left suppresses sprint');
  assert.equal(quantizeStickToButtons(0.7, -0.85).sprint, false, 'high +nx suppresses sprint');
  assert.equal(quantizeStickToButtons(-0.7, -0.85).sprint, false, 'high -nx suppresses sprint');
  // Inside-unit-disk diagonal suppression check using custom autoSprintThreshold.
  assert.equal(quantizeStickToButtons(0.5, -0.65, { autoSprintThreshold: 0.6 }).sprint, true, 'unit-disk |nx|<0.65 sprints when -ny >= threshold');
  assert.equal(quantizeStickToButtons(0.7, -0.65, { autoSprintThreshold: 0.6 }).sprint, false, 'unit-disk |nx|>=0.65 suppresses sprint');
  assert.equal(quantizeStickToButtons(-0.7, -0.65, { autoSprintThreshold: 0.6 }).sprint, false, 'unit-disk |-nx|>=0.65 suppresses sprint');

  // Non-finite inputs fail closed to all false.
  for (const [nx, ny] of [
    [Number.NaN, 0],
    [0, Number.NaN],
    [Number.NaN, Number.NaN],
    [Number.POSITIVE_INFINITY, -1],
    [Number.NEGATIVE_INFINITY, -1],
    [0, Number.NEGATIVE_INFINITY],
    [0, Number.POSITIVE_INFINITY],
    [undefined, -0.9],
  ]) {
    assertStickButtons(quantizeStickToButtons(nx, ny), none, `non-finite (${String(nx)}, ${String(ny)})`);
  }
});

test('multi-touch pointer isolation: concurrent stick, look, fire, and jump never interfere across pointerIds', async () => {
  const { createTouchController } = await loadTouchControls();
  const ctrl = createTouchController();

  // Pointer 1 grabs virtual stick and pushes into forward auto-sprint ring.
  ctrl.onStickDown(1, 100, 244, 100, 300, 56);
  let holds = ctrl.getHolds();
  let vis = ctrl.getStickVisual();
  assert.equal(holds.forward, true);
  assert.equal(holds.sprint, true);
  assert.equal(vis.active, true);
  assert.equal(vis.sprint, true);
  near(vis.dx, 0, 'stick visual dx');
  near(vis.dy, -1, 'stick visual dy');

  // Concurrently: pointer 2 starts drag-look, pointer 3 presses fire, pointer 4 taps jump.
  ctrl.onLookDown(2, 600, 200);
  ctrl.onLookMove(2, 640, 212);
  ctrl.onActionDown('fire', 3);
  ctrl.onActionDown('jump', 4);

  holds = ctrl.getHolds();
  assert.equal(holds.forward, true, 'stick forward stays active while look/fire/jump engage');
  assert.equal(holds.sprint, true, 'stick sprint stays active while look/fire/jump engage');
  assert.equal(holds.fire, true, 'fire hold active');

  const edges = ctrl.consumeEdges();
  assert.equal(edges.fireTap, true, 'fire rising edge captured');
  assert.equal(edges.jumpTap, true, 'jump rising edge captured');

  const look1 = ctrl.consumeLook({ aiming: false, weapon: 'rifle' });
  assert.ok(look1.yawDelta < 0, 'rightward drag produces negative yawDelta');
  assert.ok(look1.pitchDelta < 0, 'downward drag produces negative pitchDelta');
  assert.equal(look1.rollDelta, 0, 'rollDelta is always 0');

  // Foreign pointer IDs must be ignored and must never hijack or break active stick/look/fire pointers.
  ctrl.onStickMove(2, 100, 360);
  ctrl.onStickUp(2);
  ctrl.onStickUp(3);
  ctrl.onStickUp(99);
  ctrl.onLookDown(1, 100, 244);
  ctrl.onLookMove(1, 220, 244);
  ctrl.onLookUp(1);
  ctrl.onLookMove(99, 720, 260);
  ctrl.onLookUp(99);
  ctrl.onActionUp('fire', 99);

  holds = ctrl.getHolds();
  assert.equal(holds.forward, true, 'foreign stick/look calls never disrupt pointer 1');
  assert.equal(holds.sprint, true, 'stick sprint remains intact');
  assert.equal(holds.fire, true, 'foreign pointer cannot release fire');
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 }, 'foreign look moves produced zero delta');

  // Look pointer 2 still owns look cleanly.
  ctrl.onLookMove(2, 620, 212);
  const look2 = ctrl.consumeLook();
  assert.ok(look2.yawDelta > 0, 'pointer 2 still active after foreign pointer interference');
  assert.equal(look2.rollDelta, 0);

  // Releasing fire (3), jump (4), and look (2) must NEVER disrupt stick pointer 1.
  ctrl.onActionUp('fire', 3);
  ctrl.onActionUp('jump', 4);
  ctrl.onLookUp(2);
  holds = ctrl.getHolds();
  assert.equal(holds.fire, false);
  assert.equal(holds.forward, true, 'releasing fire/jump/look leaves stick pointer 1 active');
  assert.equal(holds.sprint, true);
  assert.equal(ctrl.getStickVisual().active, true);

  // Moving stick pointer 1 far past radius clamps visual to [-1, 1] and updates movement cleanly.
  ctrl.onStickMove(1, 400, 300);
  holds = ctrl.getHolds();
  vis = ctrl.getStickVisual();
  assert.equal(holds.right, true);
  assert.equal(holds.forward, false);
  assert.equal(holds.sprint, false);
  assert.ok(vis.dx >= -1 && vis.dx <= 1 && vis.dy >= -1 && vis.dy <= 1, 'stick visual clamped to [-1, 1]');
  assert.ok(Math.hypot(vis.dx, vis.dy) <= 1 + 1e-6, 'stick visual magnitude clamped to unit circle');

  // Releasing stick pointer 1 clears stick state cleanly.
  ctrl.onStickUp(1);
  holds = ctrl.getHolds();
  vis = ctrl.getStickVisual();
  assert.equal(holds.right, false);
  assert.equal(vis.active, false);
  assert.equal(vis.dx, 0);
  assert.equal(vis.dy, 0);
  assert.equal(vis.sprint, false);
});

test('right-drag look direction, sensitivity linearity, ADS scaling (0.72/0.30), invertY, and zero roll', async () => {
  const { createTouchController } = await loadTouchControls();
  const ctrl = createTouchController();

  const drag = (dx, dy, consumeOpts) => {
    ctrl.onLookDown(20, 500, 200);
    ctrl.onLookMove(20, 500 + dx, 200 + dy);
    ctrl.onLookUp(20);
    return ctrl.consumeLook(consumeOpts);
  };

  // Sign conventions matching Three.js YXZ (right -> negative yaw, down -> negative pitch).
  const right = drag(50, 0, { aiming: false, weapon: 'rifle' });
  const left = drag(-50, 0, { aiming: false, weapon: 'rifle' });
  const down = drag(0, 30, { aiming: false, weapon: 'rifle' });
  const up = drag(0, -30, { aiming: false, weapon: 'rifle' });

  assert.ok(right.yawDelta < 0 && Math.abs(right.yawDelta) > 1e-4 && Math.abs(right.yawDelta) < 2, 'rightward drag gives negative radian yaw');
  near(right.pitchDelta, 0, 'horizontal drag has zero pitch');
  assert.equal(right.rollDelta, 0);
  near(left.yawDelta, -right.yawDelta, 'leftward drag mirrors rightward drag');
  assert.equal(left.rollDelta, 0);

  assert.ok(down.pitchDelta < 0 && Math.abs(down.pitchDelta) > 1e-4 && Math.abs(down.pitchDelta) < 2, 'downward drag gives negative radian pitch');
  near(down.yawDelta, 0, 'vertical drag has zero yaw');
  assert.equal(down.rollDelta, 0);
  near(up.pitchDelta, -down.pitchDelta, 'upward drag mirrors downward drag');
  assert.equal(up.rollDelta, 0);

  // consumeLook clears accumulated deltas.
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 });

  // Multi-step drag accumulation matches single drag of the same total displacement.
  ctrl.onLookDown(21, 500, 200);
  ctrl.onLookMove(21, 520, 210);
  ctrl.onLookMove(21, 550, 230);
  ctrl.onLookUp(21);
  const split = ctrl.consumeLook({ aiming: false, weapon: 'rifle' });
  near(split.yawDelta, right.yawDelta, 'accumulated yaw matches single drag');
  near(split.pitchDelta, down.pitchDelta, 'accumulated pitch matches single drag');
  assert.equal(split.rollDelta, 0);

  // ADS scaling: 0.72 for rifle & pistol, 0.30 for sniper.
  const hip = drag(50, 30, { aiming: false, weapon: 'rifle' });
  const rifleAds = drag(50, 30, { aiming: true, weapon: 'rifle' });
  const pistolAds = drag(50, 30, { aiming: true, weapon: 'pistol' });
  const sniperAds = drag(50, 30, { aiming: true, weapon: 'sniper' });

  near(rifleAds.yawDelta, hip.yawDelta * 0.72, 'rifle ADS yaw scale 0.72');
  near(rifleAds.pitchDelta, hip.pitchDelta * 0.72, 'rifle ADS pitch scale 0.72');
  assert.equal(rifleAds.rollDelta, 0);

  near(pistolAds.yawDelta, hip.yawDelta * 0.72, 'pistol ADS yaw scale 0.72');
  near(pistolAds.pitchDelta, hip.pitchDelta * 0.72, 'pistol ADS pitch scale 0.72');
  assert.equal(pistolAds.rollDelta, 0);

  near(sniperAds.yawDelta, hip.yawDelta * 0.3, 'sniper ADS yaw scale 0.30');
  near(sniperAds.pitchDelta, hip.pitchDelta * 0.3, 'sniper ADS pitch scale 0.30');
  assert.equal(sniperAds.rollDelta, 0);

  // Sensitivity linearity.
  ctrl.setConfig({ touchSensitivity: 2.0 });
  const doubleSens = drag(50, 30, { aiming: false, weapon: 'rifle' });
  near(doubleSens.yawDelta, hip.yawDelta * 2.0, '2x sensitivity yaw');
  near(doubleSens.pitchDelta, hip.pitchDelta * 2.0, '2x sensitivity pitch');
  assert.equal(doubleSens.rollDelta, 0);

  // invertY flips pitchDelta only and preserves yawDelta and rollDelta === 0.
  ctrl.setConfig({ touchSensitivity: 1.0, invertY: true });
  const inverted = drag(50, 30, { aiming: false, weapon: 'rifle' });
  near(inverted.yawDelta, hip.yawDelta, 'invertY keeps yaw unchanged');
  near(inverted.pitchDelta, -hip.pitchDelta, 'invertY negates pitch');
  assert.equal(inverted.rollDelta, 0);

  // Adversarial non-finite coordinates fail closed without poisoning subsequent valid look.
  ctrl.onLookDown(22, Number.NaN, 100);
  ctrl.onLookMove(22, Number.POSITIVE_INFINITY, Number.NaN);
  ctrl.onLookUp(22);
  const afterBad = ctrl.consumeLook();
  assert.ok(Number.isFinite(afterBad.yawDelta) && Number.isFinite(afterBad.pitchDelta), 'non-finite look never yields NaN');
  assert.equal(afterBad.rollDelta, 0);
});

test('combat ergonomics: pistol fireTap, ADS toggle/auto-clear, sniper aimTap, knife heavyTap, crouch toggle, onDeath, and reset', async () => {
  const { createTouchController } = await loadTouchControls();
  const ctrl = createTouchController();

  // Pistol semi-auto: each tap emits a single fireTap rising edge; holding does not re-emit fireTap.
  ctrl.onActionDown('fire', 30);
  assert.equal(ctrl.getHolds().fire, true);
  assert.equal(ctrl.consumeEdges().fireTap, true, 'first fire press emits fireTap');
  assert.equal(ctrl.getHolds().fire, true, 'fire remains held');
  assert.equal(ctrl.consumeEdges().fireTap, false, 'held fire does not re-emit fireTap');
  ctrl.onActionUp('fire', 30);
  assert.equal(ctrl.getHolds().fire, false);
  ctrl.onActionDown('fire', 31);
  assert.equal(ctrl.consumeEdges().fireTap, true, 'second tap emits fresh fireTap');
  ctrl.onActionUp('fire', 31);

  // Default adsToggle = true: press toggles holds.aim and always emits aimTap (for sniper scope toggle).
  ctrl.onActionDown('aim', 40);
  assert.equal(ctrl.getHolds().aim, true, 'first aim tap enables holds.aim');
  assert.equal(ctrl.consumeEdges().aimTap, true, 'first aim tap emits aimTap');
  ctrl.onActionUp('aim', 40);
  assert.equal(ctrl.getHolds().aim, true, 'releasing aim keeps toggle active');
  ctrl.onActionDown('aim', 41);
  assert.equal(ctrl.getHolds().aim, false, 'second aim tap disables holds.aim');
  assert.equal(ctrl.consumeEdges().aimTap, true, 'second aim tap emits aimTap for sniper scope toggle');
  ctrl.onActionUp('aim', 41);

  // Reload clears touch ADS toggle and emits reloadTap.
  ctrl.onActionDown('aim', 42);
  ctrl.onActionUp('aim', 42);
  assert.equal(ctrl.getHolds().aim, true);
  ctrl.onActionDown('reload', 43);
  ctrl.onActionUp('reload', 43);
  assert.equal(ctrl.getHolds().aim, false, 'reload clears touch ADS toggle');
  assert.equal(ctrl.consumeEdges().reloadTap, true, 'reload emits reloadTap');

  // Weapon slot requests emit weaponRequest one-shot and clear touch ADS toggle.
  for (const slot of ['primary', 'pistol', 'knife']) {
    ctrl.onActionDown('aim', 44);
    ctrl.onActionUp('aim', 44);
    assert.equal(ctrl.getHolds().aim, true);
    ctrl.onActionDown(slot, 45);
    ctrl.onActionUp(slot, 45);
    assert.equal(ctrl.getHolds().aim, false, `${slot} request clears touch ADS toggle`);
    const edges = ctrl.consumeEdges();
    assert.equal(edges.weaponRequest, slot, `weaponRequest === ${slot}`);
    assert.equal(ctrl.consumeEdges().weaponRequest ?? null, null, 'weaponRequest clears after consumeEdges');
  }

  // onWeaponChanged clears holds.aim and holds.fire so switching never sticks ADS or trigger.
  ctrl.onActionDown('aim', 46);
  ctrl.onActionUp('aim', 46);
  ctrl.onActionDown('fire', 47);
  assert.equal(ctrl.getHolds().aim, true);
  assert.equal(ctrl.getHolds().fire, true);
  ctrl.onWeaponChanged('knife');
  assert.equal(ctrl.getHolds().aim, false, 'onWeaponChanged clears holds.aim');
  assert.equal(ctrl.getHolds().fire, false, 'onWeaponChanged clears holds.fire');

  // Hold-to-ADS mode when adsToggle: false.
  ctrl.setConfig({ adsToggle: false });
  ctrl.onActionDown('aim', 48);
  assert.equal(ctrl.getHolds().aim, true);
  assert.equal(ctrl.consumeEdges().aimTap, true);
  ctrl.onActionUp('aim', 48);
  assert.equal(ctrl.getHolds().aim, false, 'adsToggle:false releases holds.aim on pointer up');
  ctrl.setConfig({ adsToggle: true });

  // Knife heavy stab & utility one-shots.
  ctrl.onActionDown('heavy', 50);
  ctrl.onActionDown('pause', 51);
  ctrl.onActionDown('backpack', 52);
  ctrl.onActionDown('inspect', 53);
  ctrl.onActionDown('scores', 54);
  const utilEdges = ctrl.consumeEdges();
  assert.equal(utilEdges.heavyTap, true);
  assert.equal(utilEdges.pauseTap, true);
  assert.equal(utilEdges.backpackTap, true);
  assert.equal(utilEdges.inspectTap, true);
  assert.equal(ctrl.getHolds().scores, true);
  assertAllEdgesClear(ctrl.consumeEdges(), 'after consuming utility edges');

  // Crouch toggle (default) and crouch hold mode.
  ctrl.onActionDown('crouch', 60);
  ctrl.onActionUp('crouch', 60);
  assert.equal(ctrl.getHolds().crouch, true, 'crouch toggle stays active after release');
  ctrl.onActionDown('crouch', 61);
  ctrl.onActionUp('crouch', 61);
  assert.equal(ctrl.getHolds().crouch, false, 'second crouch tap clears crouch');

  ctrl.setConfig({ crouchToggle: false });
  ctrl.onActionDown('crouch', 62);
  assert.equal(ctrl.getHolds().crouch, true);
  ctrl.onActionUp('crouch', 62);
  assert.equal(ctrl.getHolds().crouch, false, 'crouchToggle:false clears on release');
  ctrl.setConfig({ crouchToggle: true });

  // onDeath clears aim, crouch, and fire.
  ctrl.onActionDown('aim', 70);
  ctrl.onActionUp('aim', 70);
  ctrl.onActionDown('crouch', 71);
  ctrl.onActionUp('crouch', 71);
  ctrl.onActionDown('fire', 72);
  ctrl.onDeath();
  assert.equal(ctrl.getHolds().aim, false, 'onDeath clears aim');
  assert.equal(ctrl.getHolds().crouch, false, 'onDeath clears crouch');
  assert.equal(ctrl.getHolds().fire, false, 'onDeath clears fire');

  // reset() clears ALL pointers, holds, stick, look deltas, and pending edges cleanly.
  ctrl.onStickDown(80, 100, 240, 100, 300, 56);
  ctrl.onLookDown(81, 600, 200);
  ctrl.onLookMove(81, 660, 230);
  ctrl.onActionDown('fire', 82);
  ctrl.onActionDown('aim', 83);
  ctrl.onActionDown('crouch', 84);
  ctrl.onActionDown('jump', 85);
  ctrl.onActionDown('heavy', 86);
  ctrl.onActionDown('reload', 87);
  ctrl.onActionDown('knife', 88);
  ctrl.onActionDown('pause', 89);
  ctrl.onActionDown('backpack', 90);
  ctrl.onActionDown('inspect', 91);
  ctrl.onActionDown('scores', 92);

  ctrl.reset();
  assertAllHoldsFalse(ctrl.getHolds(), 'after reset');
  assertAllEdgesClear(ctrl.consumeEdges(), 'after reset');
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 }, 'reset clears pending look');
  assert.deepEqual(ctrl.getStickVisual(), { active: false, dx: 0, dy: 0, sprint: false }, 'reset clears stick visual');

  // Stale pointers moving after reset must not resurrect state.
  ctrl.onStickMove(80, 100, 240);
  ctrl.onLookMove(81, 720, 260);
  assertAllHoldsFalse(ctrl.getHolds(), 'stale stick pointer after reset');
  assert.deepEqual(ctrl.consumeLook(), { yawDelta: 0, pitchDelta: 0, rollDelta: 0 }, 'stale look pointer after reset');
});

test('isMobileTouchEnvironment distinguishes Android shell, mobile touch browsers, ?touch=1, and desktop mouse/keyboard', async () => {
  const { isMobileTouchEnvironment } = await loadTouchControls();

  // Positive cases -> strictly true.
  assert.equal(isMobileTouchEnvironment({ emberAndroid: { isAndroid: () => true } }), true, 'Android WebView shell');
  assert.equal(isMobileTouchEnvironment({ touchQuery: true }), true, 'explicit ?touch=1 query');
  assert.equal(isMobileTouchEnvironment({ coarsePointer: true }), true, 'coarse pointer media query');
  assert.equal(isMobileTouchEnvironment({ maxTouchPoints: 5, mobileUa: true }), true, 'mobile touch browser');

  // Negative cases -> strictly false (plain desktop & touchscreen desktop laptops must stay desktop).
  assert.equal(isMobileTouchEnvironment({}), false, 'empty desktop env');
  assert.equal(isMobileTouchEnvironment(null), false, 'null env fails closed to false');
  assert.equal(isMobileTouchEnvironment(undefined), false, 'undefined env fails closed to false');
  assert.equal(
    isMobileTouchEnvironment({
      emberAndroid: { isAndroid: () => false },
      touchQuery: false,
      coarsePointer: false,
      maxTouchPoints: 0,
      mobileUa: false,
    }),
    false,
    'plain desktop mouse/keyboard',
  );
  assert.equal(
    isMobileTouchEnvironment({
      touchQuery: false,
      coarsePointer: false,
      maxTouchPoints: 10,
      mobileUa: false,
    }),
    false,
    'desktop touchscreen laptop without coarsePointer or mobileUa stays desktop',
  );
  assert.equal(
    isMobileTouchEnvironment({
      touchQuery: false,
      coarsePointer: false,
      maxTouchPoints: 0,
      mobileUa: true,
    }),
    false,
    'mobile UA with zero touch points stays false',
  );
});

test('LAN v4 protocol compatibility: touch holds + edges map cleanly to LAN_INPUT_PROTOCOL = 4 without protocol bump', async () => {
  assert.equal(LAN_INPUT_PROTOCOL, 4, 'touch controls must not require bumping LAN_INPUT_PROTOCOL');
  const { createTouchController } = await loadTouchControls();
  const ctrl = createTouchController();

  const buildLanPacket = (weapon, yaw = 0, pitch = 0) => {
    const holds = ctrl.getHolds();
    const edges = ctrl.consumeEdges();
    return {
      active: true,
      forward: holds.forward,
      back: holds.back,
      left: holds.left,
      right: holds.right,
      jump: edges.jumpTap,
      crouch: holds.crouch,
      sprint: holds.sprint,
      fire: holds.fire || edges.fireTap,
      aim: weapon !== 'knife' && holds.aim,
      reload: edges.reloadTap,
      heavy: weapon === 'knife' && edges.heavyTap,
      ...(weapon === 'sniper' ? { aimTap: edges.aimTap, autoRezoom: true } : {}),
      ...(weapon === 'sniper' || weapon === 'pistol' ? { fireTap: edges.fireTap } : {}),
      weapon,
      yaw,
      pitch,
    };
  };

  // Idle packet validates cleanly.
  const idle = buildLanPacket('rifle');
  assert.equal(validInputButtons(idle), true, 'idle touch packet satisfies LAN v4 validInputButtons');
  for (const key of BUTTONS) assert.equal(typeof idle[key], 'boolean', `idle.${key} is strict boolean`);

  // Pistol tap -> triggers FIRE edge on tap tick, NOT on subsequent held tick.
  ctrl.onStickDown(1, 100, 240, 100, 300, 56);
  ctrl.onActionDown('fire', 2);
  ctrl.onActionDown('jump', 3);
  const pistolTap = buildLanPacket('pistol');
  assert.equal(validInputButtons(pistolTap), true, 'pistol tap packet satisfies LAN v4');
  assert.equal(pistolTap.forward, true);
  assert.equal(pistolTap.sprint, true);
  assert.equal(pistolTap.fireTap, true);
  assert.equal(pistolTap.jump, true);
  const edgesOnTap = inputEdges(idle, pistolTap);
  assert.ok((edgesOnTap & FIRE) !== 0, 'pistol tap sets LAN v4 FIRE edge');
  assert.ok((edgesOnTap & JUMP) !== 0, 'touch jump sets LAN v4 JUMP edge');

  const pistolHeld = buildLanPacket('pistol');
  assert.equal(validInputButtons(pistolHeld), true, 'pistol held packet satisfies LAN v4');
  assert.equal(pistolHeld.fire, true);
  assert.equal(pistolHeld.fireTap, false);
  assert.equal(inputEdges(pistolTap, pistolHeld) & FIRE, 0, 'pistol hold does not re-trigger FIRE');
  ctrl.onActionUp('fire', 2);

  // Sniper aim tap -> sets SCOPE edge.
  ctrl.onActionDown('aim', 4);
  const sniperScope = buildLanPacket('sniper');
  assert.equal(validInputButtons(sniperScope), true, 'sniper scope packet satisfies LAN v4');
  assert.ok((inputEdges(idle, sniperScope) & SCOPE) !== 0, 'sniper aimTap sets LAN v4 SCOPE edge');

  // Knife heavy stab -> sets HEAVY edge.
  ctrl.onActionDown('heavy', 5);
  const knifeHeavy = buildLanPacket('knife');
  assert.equal(validInputButtons(knifeHeavy), true, 'knife heavy packet satisfies LAN v4');
  assert.ok((inputEdges(idle, knifeHeavy) & HEAVY) !== 0, 'knife heavyTap sets LAN v4 HEAVY edge');

  // Reload tap -> sets RELOAD edge and clears aim.
  ctrl.onActionDown('reload', 6);
  const rifleReload = buildLanPacket('rifle');
  assert.equal(validInputButtons(rifleReload), true, 'rifle reload packet satisfies LAN v4');
  assert.equal(rifleReload.aim, false);
  assert.ok((inputEdges(idle, rifleReload) & RELOAD) !== 0, 'reloadTap sets LAN v4 RELOAD edge');
});

test('src/main.js contract: decouples pointer lock for touch/Android while keeping desktop lock intact, and wires solo + LAN + inputsOff', () => {
  const raw = readFileSync(resolve(REPO_ROOT, 'src/main.js'), 'utf8');
  const code = stripJsComments(raw);
  const blanked = stripJsComments(raw, { blankStrings: true });

  // 1. Imports touch controls module.
  const importMatch = code.match(/import\s*\{([^}]+)\}\s*from\s*['"]\.\/touch-controls\.js['"]/);
  assert.ok(importMatch, 'src/main.js must import from ./touch-controls.js');
  assert.match(importMatch[1], /\bcreateTouchController\b/, 'src/main.js must import createTouchController');
  assert.match(importMatch[1], /\bisMobileTouchEnvironment\b/, 'src/main.js must import isMobileTouchEnvironment');

  // 2. Instantiates and drives the touch controller lifecycle.
  assert.match(code, /\bcreateTouchController\s*\(/, 'src/main.js must create a touch controller');
  assert.match(code, /\.\s*consumeLook\s*\(/, 'src/main.js must consume touch look deltas');
  assert.match(code, /\.\s*consumeEdges\s*\(/, 'src/main.js must consume touch one-shot edges');
  assert.match(code, /\.\s*getHolds\s*\(/, 'src/main.js must read touch holds');
  assert.match(code, /\.\s*onDeath\s*\(/, 'src/main.js must notify touch controller on death');
  assert.match(code, /\.\s*onWeaponChanged\s*\(/, 'src/main.js must notify touch controller on weapon change');

  // 3. startInput decouples pointer lock for touch/Android entry while preserving desktop requestPointerLock.
  const startInputBody = extractBraceBlock(code, blanked, /(?<!\blet\s)\bstartInput\s*=\s*(?:\([^)]+\)|[A-Za-z_$]\w*)\s*=>\s*\{/, 'startInput');
  assert.match(
    startInputBody,
    /\b(?:shouldUseTouchEntry|touchMode|touchSession|touchEntry|useTouch|isTouch)\b/i,
    'startInput must check for touch/Android entry mode to bypass pointer lock',
  );
  assert.match(startInputBody, /\bbeginEntry\s*\(/, 'startInput must enter gameplay via beginEntry() on touch/Android');
  assert.match(startInputBody, /\bsurface\.requestPointerLock\b/, 'startInput must preserve desktop requestPointerLock check');
  assert.match(startInputBody, /\brequestGameLock\s*\(/, 'startInput must preserve desktop requestGameLock()');
  assert.match(code, /\bsurface\.requestPointerLock\s*\(\s*\{\s*unadjustedMovement\s*:\s*true\s*\}\s*\)/, 'desktop raw pointer lock must remain intact');

  // 4. inputsOff() resets the touch controller so pause/blur/respawn never stick touch inputs.
  const inputsOffBody = extractBraceBlock(code, blanked, /\bfunction\s+inputsOff\s*\([^)]*\)\s*\{/, 'inputsOff');
  assert.match(
    inputsOffBody,
    /(?:\btouch\w*\s*\??\.\s*reset\s*\(|\bresetTouch\w*\s*\()/i,
    'inputsOff() must reset the touch controller',
  );

  // 5. LAN loop allows active touch sessions without requiring document.pointerLockElement === surface.
  const lanSimBody = extractBraceBlock(code, blanked, /\bfunction\s+lanSimulation\s*\([^)]*\)\s*\{/, 'lanSimulation');
  assert.ok(
    /\b(?:touchSession|touchActive|touchMode|shouldUseTouchEntry|inputCaptured|isTouch)\b/i.test(lanSimBody)
      || !/mode\s*===\s*['"]playing['"]\s*&&\s*\(\s*lanProbe\?\.\s*active\s*\|\|\s*document\.pointerLockElement\s*===\s*surface\s*\)/.test(lanSimBody),
    'lanSimulation must allow active touch/Android sessions without requiring desktop pointerLockElement',
  );

  // 6. Both solo (simulation) and LAN (lanSimulation / lanControl) integrate touch inputs (directly or via shared look/held helpers).
  const simBody = extractBraceBlock(code, blanked, /\bfunction\s+simulation\s*\([^)]*\)\s*\{/, 'simulation');
  const lanControlBody = extractBraceBlock(code, blanked, /\bfunction\s+lanControl\s*\([^)]*\)\s*\{/, 'lanControl');
  const applyLookBody = extractBraceBlock(code, blanked, /\bfunction\s+applyMouseLook\s*\([^)]*\)\s*\{/, 'applyMouseLook');

  const hasTouchToken = body => /\b(?:touch|consumeLook|consumeEdges|getHolds|pumpTouch|applyTouch|syncTouch|stepTouch|auxLook|extraLook)\w*/i.test(body);
  const heldWiredToTouch = /\bheld\s*=\s*[^;\n]*(?:touch|getHolds)/i.test(code);

  assert.ok(
    hasTouchToken(simBody) || (/\bapplyMouseLook\s*\(/.test(simBody) && hasTouchToken(applyLookBody)),
    'solo simulation() must wire touch controls (look/edges/holds)',
  );
  assert.ok(
    hasTouchToken(lanSimBody) || hasTouchToken(lanControlBody) || (heldWiredToTouch && /\bapplyMouseLook\s*\(/.test(lanSimBody) && hasTouchToken(applyLookBody)),
    'LAN lanSimulation()/lanControl() must wire touch controls',
  );
});
