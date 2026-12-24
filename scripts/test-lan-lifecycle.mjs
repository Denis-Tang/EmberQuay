import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { MathUtils } from 'three';
import { newLanLoadout } from '../src/lan-weapon.js';
import { createLanShotTimeline } from '../src/lan-shot-timeline.js';
import { QUALITY_PRESETS, shadowDue } from '../src/render-budget.js';

// Run the actual boot listeners and LAN frame functions without starting the DOM/WebGL app.
// Only slice at boot's indentation level. Missing entry points must fail the fixture.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replaceAll('\r', '');
function block(start) {
  const end = main.indexOf('\n  }', start);
  assert.ok(start >= 0 && end > start);
  return main.slice(start, end + 4);
}
const shadowHelper = main.slice(main.indexOf('  let shadowLastAt='), main.indexOf('  function baseFov('));
const functions = ['cancelEntry', 'finish', 'clearKillFinishers', 'applyLanState', 'lanEvents', 'lanSimulation']
  .map(name => block(main.indexOf(`  function ${name}(`))).join('\n');
const listeners = block(main.lastIndexOf('  if(legacy){', main.indexOf('session.onRoomChange(')));
const shot = tick => ({ type: 'shot', shooter: 'bot', tick, eventIndex: 0 });
const noop = () => {};

function fixture() {
  const self = { id: 'me', alive: true, deaths: 0, hp: 100, ack: 1, weapon: 'rifle' };
  const room = { phase: 'playing', matchId: 'one' };
  const events = [shot(9)];
  const session = {
    id: self.id, room, connected: true, latest: { tick: 10, matchId: room.matchId, players: [self] },
    onRoomChange(fn) { this.change = fn; }, onDisconnect(fn) { this.disconnect = fn; },
    takeEvents: () => events.splice(0), sampleRemote: () => ({ players: [], tick: 8 }),
  };
  const timeline = createLanShotTimeline(self.id, { own: assert.fail, hurt: assert.fail });
  const { simulate, startRamp } = runInNewContext(`(function () {
    ${shadowHelper}
    ${functions}
    ${listeners}
    return { simulate: lanSimulation, startRamp(value) { mode='start'; pending='new'; ramp=value; } };
  })()`, {
    session, legacy: true, bootRoom: room, lanShotTimeline: timeline, lanFootsteps: {reset: noop, update: noop}, mode: 'playing', ramp: null, lanSelf: null, lanFrame: null,
    lanNames: new Map(), lanPendingShots: [], lanPendingFinishers: [], lanShots: { acknowledge: noop }, lanProbe: null,
    player: {}, mouseX: 0, mouseY: 0, reloadFor: 0, lanCorrection: { set: noop, multiplyScalar: noop, x: 0, y: 0, z: 0 },
    predictor: { reset: noop, reconcile: () => ({ snap: true }), sample: () => self },
    equipment: { reset: noop, update: noop }, audio: { spawn: noop, stopActions: noop, death: noop, ui: noop },
    ui: { screen: noop, notice: noop, clearOnboarding: noop },
    document: { pointerLockElement: null }, surface: {}, sun: { shadow: {} }, guestCameras: null,
    fx: { update: noop, clearKillFinishers: noop }, camera: { position: {} },
    remote: { update: noop }, warmScene: { resume: noop }, syncLanWeapon: noop, inputsOff: noop, tickHud: noop, poseCamera: noop,
    rankRows: () => [], returnToLan: noop, performance, clamp: MathUtils.clamp, seq: 1, then: 0,
    quality: 'high', config: QUALITY_PRESETS.high, shadowDue,
    modeHost: null, modeHud: null, activeMode: null,
  });
  simulate(1 / 60, 1 / 60); // Queues tick 9 behind the rendered tick 8.
  return { session, timeline, simulate, self, startRamp };
}

test('round end and disconnect cancel an in-flight entry before accepting controls', () => {
  for (const end of ['results', 'disconnect']) {
    const { session, startRamp } = fixture();
    const menu = { inert: true }, resolved = [];
    startRamp({ menu, resolve: value => resolved.push(value) });
    if (end === 'disconnect') session.disconnect();
    else {
      session.latest = { ...session.latest, over: true };
      session.change({ ...session.room, phase: 'results' });
    }
    assert.equal(menu.inert, false);
    assert.deepEqual(resolved, [null]);
  }
});

test('main.js holds a remote shot until the rendered tick reaches it', () => {
  assert.deepEqual(fixture().timeline.takeThrough(9, []), [shot(9)]);
});

for (const boundary of ['round end', 'disconnect', 'new match', 'respawn']) {
  test(`main.js clears pending remote shots on ${boundary}`, () => {
    const { session, timeline, simulate, self } = fixture();
    switch (boundary) {
      case 'round end':
        session.latest = { ...session.latest, over: true };
        session.change({ ...session.room, phase: 'results' });
        break;
      case 'disconnect': session.disconnect(); break;
      case 'new match': session.change({ ...session.room, matchId: 'two' }); break;
      case 'respawn':
        session.latest = { ...session.latest, tick: 12, players: [{ ...self, deaths: 1 }] };
        simulate(1 / 60, 1 / 60);
        break;
    }
    assert.deepEqual(timeline.takeThrough(20, []), []);
    // Respawn retires old ticks through 11. Other boundaries allow a fresh tick 1.
    timeline.receive(shot(1));
    timeline.receive(shot(12));
    assert.deepEqual(timeline.takeThrough(20, []), boundary === 'respawn' ? [shot(12)] : [shot(1), shot(12)]);
  });
}

function weaponFixture(options = {}) {
  const state = {
    newLanLoadout, stored: newLanLoadout(), previousSlot: 'knife', primary: 'rifle', weapon: 'rifle', ammo: 30, reserve: 120,
    mode: 'start', player: { alive: true }, match: { defaultSpawn: { x: 0, z: 0 } }, bots: null, fx: null, sun: null,
    ROUND_SECONDS: 300, parity: null, session: null, lanSelf: null, lanWeapon: 'rifle', pending: null,
    clearLanStartTimer: noop, clearKillFinishers: noop, root: { querySelector: () => ({}) }, performance, stepped: false, ramp: null,
    equipFor: 0, reloadFor: 0, sniperCooldown: 0, shotCool: 0, respawnFor: 0, dy: 0, moveX: 0, moveZ: 0, stepDist: 0,
    slashContact: 0, lastWheel: 0, aim: false, rezoom: false, sprint: false, xKick: 0, yKick: 0, aimWobble: 0,
    aiming: 0, shield: 0, grounded: true, burst: 0, killStreak: 0, packFromScope: false, duration: 300,
    ui: { screen: noop, backpack: noop, clearOnboarding: noop, completeOnboardingStep: noop },
    equipment: { select: noop, reset: noop }, audio: { stopReload: noop, stopActions: noop, equip: noop }, scoped: () => false,
    view: noop, confirmedUntil: 0, aimTap: false, aimMouse: false, trigger: false, fireTap: false, heavyTap: false,
    emptyHeld: false, DRAW_TIME: { rifle: .12, sniper: .3, knife: .1 }, savePrimary: kind => kind,
    startInput: noop, inputsOff: noop, syncHud: noop, poseCamera: noop,
    modeHost: null, modeHud: null, activeMode: null, modeLoadToken: 0, modeMapWork: null,
    createSoloModeHost: () => null, syncModeHud: noop, ...options,
  };
  const names = ['resetWeapon', 'spawn', 'resetRound', 'returnToMenu', 'handlePrimaryChange', 'closePack', 'beginEntry', 'weaponSlot', 'equip', 'stopRoomMatch', 'syncLanWeapon'];
  runInNewContext('"use strict";\n' + names.map(name => block(main.indexOf(`  function ${name}(`))).join('\n'), state);
  return state;
}

test('solo loadout keeps independent magazines in backpack and pause, but a new round starts full', () => {
  const game = weaponFixture();
  const mag = () => [game.ammo, game.reserve];
  Object.assign(game, { mode: 'backpack', ammo: 11, reserve: 91 });
  game.handlePrimaryChange('sniper');
  assert.deepEqual(mag(), [5, 20], 'rifle ammo must not be assigned to the sniper');
  Object.assign(game, { ammo: 2, reserve: 15 });
  // The pause modal reports fromLobby=true; it is still the same live match.
  game.handlePrimaryChange('rifle', { fromLobby: true });
  assert.deepEqual(mag(), [11, 91]);
  game.handlePrimaryChange('rifle', { fromLobby: true });
  assert.deepEqual(mag(), [11, 91], 'reselecting the same gun must not refill it');
  game.handlePrimaryChange('sniper', { fromLobby: true });
  assert.deepEqual(mag(), [2, 15]);
  game.beginEntry('resume');
  assert.deepEqual(mag(), [2, 15]);
  game.mode = 'results';
  game.beginEntry('new');
  assert.deepEqual(mag(), [5, 20]);
  game.mode = 'backpack';
  game.handlePrimaryChange('rifle');
  assert.deepEqual(mag(), [30, 120], 'the unequipped weapon must also refill on rematch');
  Object.assign(game, { ammo: 4, reserve: 54 });
  game.returnToMenu();
  game.handlePrimaryChange('sniper', { fromLobby: true });
  game.beginEntry('new');
  assert.deepEqual(mag(), [5, 20]);
});

test('LAN pause selection does not replace server ammo; leaving the match discards old weapon presentation', () => {
  const game = weaponFixture({ mode: 'pause', ammo: 11, reserve: 91,
    session: { room: { phase: 'playing', paused: true } }, sendLanInput: noop,
    lanSelf: {}, lanFrame: {}, predictor: {}, lanShotTimeline: { reset: noop }, lanShots: {}, ready: true,
    lanPeers: [], lanRenderedPeers: [], lanPendingShots: [], lanNames: new Map(), lanCorrection: { set: noop },
    lanView: null, lanSampleMode: null, lanPoseStep: 0, lanStepTime: 0, lanEquipFromScope: false, lanReload: false,
    document: { documentElement: { dataset: {} } }, hudClock: 0 });
  const mag = () => [game.ammo, game.reserve];
  game.handlePrimaryChange('sniper', { fromLobby: true });
  assert.equal(game.lanWeapon, 'sniper');
  assert.equal(game.weapon, 'rifle', 'only the authoritative/predicted state equips the requested weapon');
  assert.deepEqual(mag(), [11, 91]);
  game.syncLanWeapon({ weapon: 'sniper', primary: 'sniper', ammo: 2, reserve: 15, reloadFor: 1, equipFor: 0 });
  assert.deepEqual(mag(), [2, 15]);
  game.stopRoomMatch({ keepLock: true, showLoadingPanel: false });
  assert.equal(game.predictor, null);
  assert.equal(game.reloadFor, 0);
  assert.deepEqual(mag(), [5, 20]);
  // A reconnect must adopt the saved server magazine, never keep the provisional local value.
  game.syncLanWeapon({ weapon: 'sniper', primary: 'sniper', ammo: 2, reserve: 15, reloadFor: 0, equipFor: 0 });
  const entry = [];
  game.syncHud = () => entry.push(mag());
  game.ui.screen = mode => entry.push(mode);
  game.beginEntry('new');
  assert.deepEqual(entry, [[2, 15], 'playing'], 'the first visible HUD must already reflect the current frame');
});

test('returnToSoloInPlace invalidates LAN prewarm state so returning to LAN never reuses detached roomActors', async () => {
  const fnStart = main.indexOf('  async function returnToSoloInPlace(');
  const fnSrc = block(fnStart);
  let detached = false;
  const ctx = {
    clearLanStartTimer: noop, cancelEntry: noop, clearKillFinishers: noop,
    document: { pointerLockElement: null, documentElement: { dataset: {} } },
    surface: {}, stopVideo: noop, disposeActiveSession: noop,
    desktop: null, activeCache: { tag: 1 }, lanShotTimeline: { reset: noop },
    lanShots: {}, predictor: {}, lanFrame: {}, lanSelf: {},
    lanPeers: [1], lanRenderedPeers: [1], lanPendingShots: [1],
    lanNames: new Map([['a', 'b']]), lanCorrection: { set: noop },
    lanView: {}, lanSampleMode: 'interp', lanPoseStep: 1, lanStepTime: 1,
    primary: 'rifle', lanWeapon: 'sniper', lanEquipFromScope: true,
    prewarmedDistrict: 'cyber', lanActorsWarmed: 'cyber', lanActorsWarmedCount: 6,
    prewarmedLayout: { layoutVersion: 'v1' }, prewarmToken: 4,
    remote: { detach() { detached = true; } },
    lobbyMode: 'lan', lanTab: 'host', mode: 'playing',
    match: { attachBots: () => ({ actors: [] }) }, bots: null, renderer: {}, desktopGuestPending: null,
    ensureBotPool: () => ({}), ui: { settings: { botCount: 6, botDifficulty: 'standard' }, clearOnboarding: noop, clearUndoBanner: noop, setLobbyState: noop, screen: noop },
    botShot: noop, onKill: noop, enemyStep: noop, fx: { reset: noop },
    resetRound: noop, sun: { shadow: {} }, ready: false,
    lanStatus: { hosting: false }, nics: [],
  };
  runInNewContext('"use strict";\n' + fnSrc, ctx);
  await ctx.returnToSoloInPlace({ closeLan: false });
  assert.equal(detached, true);
  assert.equal(ctx.remote, null);
  assert.equal(ctx.prewarmedDistrict, null);
  assert.equal(ctx.lanActorsWarmed, null);
  assert.equal(ctx.lanActorsWarmedCount, 0);
  assert.equal(ctx.prewarmedLayout, null);
  assert.equal(ctx.prewarmToken, 5);
});

test('changing primary in pause while dead applies on respawn, and LAN equip updates primary immediately', () => {
  // 1. Solo dead in pause: selecting sniper updates primary so respawn spawns with sniper.
  const solo = weaponFixture({ mode: 'pause', player: { alive: false } });
  solo.handlePrimaryChange('sniper', { fromLobby: true });
  assert.equal(solo.primary, 'sniper');
  solo.spawn({ x: 0, z: 0, yaw: 0 });
  assert.equal(solo.weapon, 'sniper');
  assert.deepEqual([solo.ammo, solo.reserve], [5, 20]);

  // 2. LAN alive in pause: switching primary updates both lanWeapon and primary immediately.
  const sent = [];
  const lan = weaponFixture({
    mode: 'pause',
    player: { alive: true },
    session: { room: { phase: 'playing', paused: true } },
    sendLanInput: active => sent.push({ active, lanWeapon: lan.lanWeapon, primary: lan.primary }),
    lanEquipFromScope: false, lanReload: false,
    document: { pointerLockElement: null }, surface: {}, lanProbe: null,
  });
  lan.handlePrimaryChange('sniper', { fromLobby: true });
  assert.equal(lan.lanWeapon, 'sniper');
  assert.equal(lan.primary, 'sniper');
  assert.deepEqual(sent, [{ active: false, lanWeapon: 'sniper', primary: 'sniper' }]);

  // 3. LAN dead in pause: switching primary records the new primary and notifies server.
  lan.player.alive = false;
  lan.handlePrimaryChange('rifle', { fromLobby: true });
  assert.equal(lan.primary, 'rifle');
  assert.equal(lan.lanWeapon, 'rifle');
  assert.deepEqual(sent.at(-1), { active: false, lanWeapon: 'rifle', primary: 'rifle' });
});
