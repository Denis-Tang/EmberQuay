import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BINDING_LABELS, DEFAULT_BINDINGS, SENSITIVITY_VERSION, cycleWeapon, isBindingCode, loadSettings, resolveBindingEdit, saveSettings } from '../src/controls.js';

function settingsStorage(t, initial) {
  const stored = new Map([['ember-quay.settings', JSON.stringify(initial)]]);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => stored.get(key), setItem: (key, value) => stored.set(key, value) },
  });
  t.after(() => original ? Object.defineProperty(globalThis, 'localStorage', original) : delete globalThis.localStorage);
}

test('the three weapon slots and previous weapon have distinct default bindings', (t) => {
  settingsStorage(t, {});
  const { rifle, pistol, knife, lastWeapon } = loadSettings().bindings;
  assert.deepEqual([rifle, pistol, knife, lastWeapon], ['Digit1', 'Digit2', 'Digit3', 'KeyQ']);
  assert.ok(BINDING_LABELS.pistol);
  assert.ok(isBindingCode('KeyV', 'pistol'));
  assert.ok(!isBindingCode('Digit2', 'backpack'), 'the existing backpack primary shortcuts stay reserved in the modal');
});

test('legacy bindings take priority over the added pistol default without resetting the layout', (t) => {
  const { pistol, ...legacy } = DEFAULT_BINDINGS;
  const bindings = { ...legacy, rifle: 'KeyT', reload: pistol, knife: 'Digit4', lastWeapon: 'KeyE' };
  settingsStorage(t, { bindings, volume: 0.2 });
  const settings = loadSettings();
  assert.deepEqual(settings.bindings, { ...bindings, pistol: 'Digit5' });
  assert.equal(settings.volume, 0.2);
  saveSettings(settings);
  assert.deepEqual(loadSettings(), settings);
});

test('pistol remaps persist and are repaired without overwriting another action on collision', (t) => {
  settingsStorage(t, { bindings: { pistol: 'KeyV' } });
  const settings = loadSettings();
  assert.equal(settings.bindings.pistol, 'KeyV');
  settings.bindings.pistol = 'Numpad2';
  saveSettings(settings);
  assert.equal(loadSettings().bindings.pistol, 'Numpad2');
  settings.bindings.pistol = settings.bindings.reload;
  saveSettings(settings);
  assert.equal(loadSettings().bindings.pistol, 'Digit2');
  assert.equal(loadSettings().bindings.reload, DEFAULT_BINDINGS.reload);
});

test('the wheel wraps through the selected primary, pistol and knife in both directions', () => {
  for (const primary of ['rifle', 'sniper']) {
    const slots = [primary, 'pistol', 'knife'];
    for (const [index, slot] of slots.entries()) {
      assert.equal(cycleWeapon(slot, primary, 100), slots[(index + 1) % slots.length]);
      assert.equal(cycleWeapon(slot, primary, -1), slots[(index + 2) % slots.length]);
      assert.equal(cycleWeapon(slot, primary, 0), slot);
    }
  }
});

test('resolveBindingEdit blocks binding backpack to Digit1/Digit2 directly or via conflict swap', () => {
  const b = { ...DEFAULT_BINDINGS };
  // Direct binding of backpack to reserved loadout keys 1/2 is rejected.
  assert.deepEqual(resolveBindingEdit(b, 'backpack', 'Digit1'), { ok: false, reason: 'invalid' });
  assert.deepEqual(resolveBindingEdit(b, 'backpack', 'Digit2'), { ok: false, reason: 'invalid' });
  assert.deepEqual(resolveBindingEdit(b, 'backpack', 'Escape'), { ok: false, reason: 'invalid' });
  // Editing rifle (Digit1) or pistol (Digit2) to KeyB reports conflict with canSwap:false so backpack never receives Digit1/Digit2.
  assert.deepEqual(resolveBindingEdit(b, 'rifle', 'KeyB'), { ok: false, reason: 'conflict', other: 'backpack', canSwap: false });
  assert.deepEqual(resolveBindingEdit(b, 'pistol', 'KeyB'), { ok: false, reason: 'conflict', other: 'backpack', canSwap: false });
  // Editing knife (Digit3) to KeyB allows swapping because Digit3 is valid for backpack.
  assert.deepEqual(resolveBindingEdit(b, 'knife', 'KeyB'), { ok: false, reason: 'conflict', other: 'backpack', canSwap: true });
  // Unused valid key succeeds.
  assert.deepEqual(resolveBindingEdit(b, 'backpack', 'KeyV'), { ok: true });
});

test('CS sensitivity scale, ADS multiplier and FOV defaults persist and migrate legacy saves once', (t) => {
  settingsStorage(t, { sensitivity: 1 });
  const migrated = loadSettings();
  assert.equal(migrated.sensitivityVersion, SENSITIVITY_VERSION);
  assert.equal(migrated.sensitivity, 4.58);
  assert.equal(migrated.adsSensitivity, 1);
  assert.equal(migrated.fov, 65);
  saveSettings(migrated);
  assert.deepEqual(loadSettings(), migrated);
});
