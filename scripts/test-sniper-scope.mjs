import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadSettings, saveSettings} from '../src/controls.js';
import {sniperEdges, stepSniperScope, shouldTriggerScopeFire} from '../src/sniper-scope.js';

const open = Object.freeze({aim: true, rezoom: false});
const closed = Object.freeze({aim: false, rezoom: false});
const pending = Object.freeze({aim: false, rezoom: true});
const step = (state, input = {}) => stepSniperScope(state, {ammo: 5, reserve: 20, ...input});

test('scoped shot closes immediately, held buttons do not repeat, ready reopens', () => {
  const held = {aim: true, fire: true};
  const shot = step(open, sniperEdges({aim: true}, held));
  assert.deepEqual([shot.fire, shot.aim, shot.rezoom], [true, false, true]);
  const bolt = step(shot, {cooldown: .94, ...sniperEdges(held, held)});
  assert.deepEqual([bolt.aim, bolt.rezoom, bolt.fire], [false, true, false]);
  const ready = step(bolt, {cooldown: 0, ...sniperEdges(held, held)});
  assert.deepEqual([ready.aim, ready.rezoom, ready.fire], [true, false, false]);
  assert.equal(step(closed, {fireTap: true}).rezoom, false);
  assert.equal(step(open, {aimTap: true}).aim, false);
});

test('right tap during bolt cancels rezoom through readiness', () => {
  const canceled = step(pending, {cooldown: .01, aimTap: true});
  assert.deepEqual([canceled.aim, canceled.rezoom, step(canceled).aim], [false, false, false]);
});

test('disabling automatic rezoom before or after a shot keeps scope closed', () => {
  assert.equal(step(step(open, {fireTap: true})).aim, true);
  const shot = step(open, {fireTap: true, autoRezoom: false});
  assert.deepEqual([shot.fire, shot.rezoom, step(shot).aim], [true, false, false]);
  assert.equal(step(pending, {autoRezoom: false}).aim, false);
});

for (const block of [{reloadFor: 2}, {equipFor: .56}, {alive: false}]) {
  test(`${Object.keys(block)[0]} closes scope, discards right taps and cancels rezoom`, () => {
    assert.equal(step(pending).aim, true);
    for (const state of [open, closed, pending]) {
      for (const aimTap of [false, true]) {
        const blocked = step(state, {...block, aimTap, fireTap: true});
        assert.deepEqual([blocked.aim, blocked.rezoom, blocked.fire, step(blocked).aim], [false, false, false, false]);
      }
    }
  });
}

test('every reachable scoped frame fires once on a left edge, including first ready step', () => {
  for (const state of [open, pending, closed]) {
    for (const cooldown of [-1, -.001, 0, .001, .94]) {
      const input = {aimTap: state === closed, cooldown};
      const ready = step(state, input);
      assert.equal(ready.aim, cooldown <= 0);
      const shot = step(state, {...input, fireTap: true, fire: false});
      assert.equal(shot.fire, ready.aim);
      assert.equal(shot.aim, false);
      assert.equal(step(shot, {cooldown: .94, fireTap: true}).fire, false);
    }
  }
});

test('empty click requests dry sound, exits for reload only with reserve, no bolt', () => {
  for (const reserve of [0, 20]) {
    const dry = step(open, {ammo: 0, reserve, fireTap: true});
    assert.deepEqual([dry.empty, dry.fire, dry.rezoom, dry.aim], [true, false, false, !reserve]);
    assert.equal(step(dry, {ammo: 0, reserve, ...sniperEdges({fire: true}, {fire: true})}).empty, false);
  }
});

test('idle HUD never fires, a single presented shot fires exactly once across repeated syncs', () => {
  let lastShot = 0, count = 0, oldCount = 0, lastUntil = 0;
  for (let frame = 1; frame <= 180; frame++) {
    const elapsed = frame/60, cooldown = 0, shot = Number(frame >= 121);
    const until = elapsed + Math.max(0, cooldown);
    oldCount += Number(until > lastUntil);
    if (shouldTriggerScopeFire(true, lastShot, shot)) count++;
    assert.equal(count, shot);
    if (frame === 120) assert.equal(oldCount, 120);
    lastShot = shot;
    lastUntil = until;
  }
  assert.equal(shouldTriggerScopeFire(false, 0, 1), false);
});

test('auto rezoom defaults on and round trips through existing settings', t => {
  let saved = '{"sensitivity":1.25}';
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: () => saved, setItem(key, value) { assert.equal(key, 'ember-quay.settings'); saved = value; },
  }});
  t.after(() => original ? Object.defineProperty(globalThis, 'localStorage', original) : delete globalThis.localStorage);
  const settings = loadSettings();
  assert.equal(settings.autoRezoom, true);
  saveSettings({...settings, autoRezoom: false});
  assert.deepEqual(loadSettings(), {...settings, autoRezoom: false});
});
