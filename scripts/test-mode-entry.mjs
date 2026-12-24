// The lobby path into a mode: lock, entry ramp and a map load all overlap. `?mode=` launches skip
// that overlap, so these run the production functions from main.js against a controllable load.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { createModeHost } from '../src/modes/host.js';
import expedition from '../src/modes/expedition.js';

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(from, to) {
  const start = main.indexOf(from), end = main.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return main.slice(start, end);
}
const noop = () => {};

function entry(overrides = {}) {
  const mount = Promise.withResolvers(), screens = [];
  const g = {
    mode: 'start', ready: true, district: 'arcade', match: {}, player: {}, bots: null, pending: null, ramp: null, session: null,
    modeMapWork: null, relocking: false, modeHost: null, modeHud: null, mouseX: 0, mouseY: 0, usedPointerLock: true, allowPointerLock: true,
    fireTap: false, aimTap: false, heavyTap: false, jumpTap: false, guestMode: false, lanSelf: null, lanProbe: null, lanFrame: null,
    isDistrict: () => true, localizedDistrict: name => ({ name }), t: key => key, inputsOff: noop, updateDocumentTitle: noop,
    changeQuality: noop, spawn: noop, botMeleeHit: noop, clearLanStartTimer: noop, poseCamera: noop, syncArmory: noop, warmScene: null,
    ui: { setDistrict: noop, quality: 'ultra', screen: kind => { screens.push(kind); }, clearOnboarding: noop },
    audio: { unlock: noop, stopActions: noop, ui: noop },
    async unmountMatch() { g.match = g.player = undefined; },
    async mountMatch() { await mount.promise; g.match = { defaultSpawn: {} }; g.player = {}; },
    async prepareMatch(initial, cache, { inMatch }) { assert.equal(inMatch, true); g.ready = true; },
    surface: { requestPointerLock() { return g.lock?.() ?? Promise.resolve(); } },
    cancelEntry() { g.pending = null; }, showPlay: noop, screens, mount, ...overrides,
  };
  g.document = { documentElement: { dataset: {} }, pointerLockElement: g.surface, hidden: false,
    addEventListener(type, fn) { g[type] = fn; } };
  runInNewContext([
    section('  function showModeMapLoading()', '  function createSoloModeHost()'),
    section('  function pause()', '  function openPack()'),
    section('  let legacyLock=', '  startInput=(kind)=>'),
    section("  document.addEventListener('pointerlockchange'", "  document.addEventListener('pointerlockerror'"),
  ].join('\n'), g);
  return g;
}

test('a map load that starts during the entry ramp leaves the player in control', async () => {
  const g = entry();
  const load = g.loadModeDistrict('harbor');
  await setImmediate();
  assert.equal(g.ready, false);
  g.mode = 'playing'; // the 100 ms ramp ends long before the map does
  g.mouseX = 5000;
  g.mount.resolve();
  await load;
  assert.deepEqual([g.mode, g.district, g.ready, g.screens.at(-1)], ['playing', 'harbor', true, 'playing']);
  assert.equal(g.mouseX, 0, 'mouse travel during the load must not whip the view');
  assert.equal(g.modeMapWork, null);
});

test('letting go of the mouse during a map load pauses and stays paused', async () => {
  const g = entry({ mode: 'playing', modeHost: { pausedByMode: true, offerPending: null } });
  const load = g.loadModeDistrict('harbor');
  await setImmediate();
  assert.equal(g.screens.at(-1), 'loading');
  g.document.pointerLockElement = null;
  await g.pointerlockchange();
  assert.equal(g.mode, 'pause');
  g.mount.resolve();
  await load;
  assert.deepEqual([g.mode, g.screens.at(-1)], ['pause', 'pause']);
});

test('the mode may free the mouse for a choice; taking it back must succeed or pause', async () => {
  const g = entry({ mode: 'playing', modeHost: { pausedByMode: true, offerPending: { slot: 'route' } } });
  g.document.pointerLockElement = null;
  await g.pointerlockchange();
  assert.equal(g.mode, 'playing', 'choosing is not pausing');
  g.lock = () => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }));
  g.modeHost.offerPending = null;
  g.relocking = true;
  g.requestGameLock();
  await setImmediate();
  assert.deepEqual([g.mode, g.relocking], ['pause', false], 'a refused lock must not leave a frozen view');
});

test('choosing a route asks for the mouse even though a map load follows', () => {
  const g = { mode: 'playing', usedPointerLock: true, allowPointerLock: true, relocking: false, asked: 0,
    root: { querySelector: () => null }, modeHud: null, syncModeHud: noop, surface: { requestPointerLock: noop },
    modeHost: { offerPending: { slot: 'route' }, get pausedByMode() { return true; }, choose() { this.offerPending = null; } },
    requestGameLock() { g.asked++; }, createModeHud: (_, hooks) => hooks };
  runInNewContext(section('  function ensureModeHud()', '  if(activeMode){'), g);
  g.ensureModeHud().onChoose({ type: 'choose', slot: 'route', id: 'ridge' });
  assert.equal(g.asked, 1);
});

test('shield, health and score follow the player onto the next map', async () => {
  let player = { id: 'player', alive: true, hp: 100, kills: 0, deaths: 0, x: 0, y: 0, z: 0 };
  const weapon = { weapon: 'rifle', primary: 'rifle', ammo: 0, reserve: 0, stored: {} };
  const host = createModeHost({
    mode: expedition, options: { seed: 3, primary: 'rifle', difficulty: 'standard' }, storage: null,
    getPlayer: () => player, getBots: () => null, getWeaponState: () => weapon,
    async onLoadMap() { player = { id: 'player', alive: true, hp: 100, x: 0, y: 0, z: 0 }; },
  });
  host.start();
  await setImmediate();
  assert.equal(host.playerMaxShield(), 50);
  Object.assign(player, { hp: 41, kills: 7, shieldHp: 12 });
  for (let i = 0; i < 400 && host.state.station === 1; i++) {
    const foe = host.state.liveEnemies[0];
    if (host.offerPending) host.choose({ type: 'choose', slot: host.offerPending.slot, id: host.offerPending.ids[0] });
    else if (foe) host.reportDown({ victim: foe.id, killer: 'player', weapon: 'rifle' });
    else host.dispatch({ type: 'tick', dt: .5 });
  }
  const before = { ...player };
  await setImmediate();
  assert.equal(host.state.station, 2);
  assert.notEqual(player.hp, undefined);
  assert.deepEqual([player.team, player.hp, player.kills, player.shieldHp, player.baseShieldMax],
    ['player', before.hp, 7, before.shieldHp, 50]);
  assert.ok(player.hp < 100, 'a new map is not a free heal');
});
