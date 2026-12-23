import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Script} from 'node:vm';
import {MathUtils, PerspectiveCamera, Quaternion, Vector3} from 'three';
import * as controls from '../src/controls.js';
import * as budget from '../src/render-budget.js';
import * as scope from '../src/sniper-scope.js';
import {advanceFootstep, stepSurface} from '../src/footsteps.js';
import {eyeHeight, JUMP_SPEED, stepPlayer} from '../src/player-collision.js';
import {LAN_WEAPONS, PITCH_LIMIT, SUBSTEP, yawAngle} from '../src/lan-movement.js';
import {createLanPredictor, lanInputDue} from '../src/lan-predict.js';
import {newLanLoadout, packLanWeapons, rifleCooldown, shotBloom} from '../src/lan-weapon.js';
import {shotRecoil} from '../src/weapon-presentation.js';
import {createEquipMotion, createViewmodel} from '../src/viewmodel.js';
import {createKnifeViewmodel} from '../src/knife-viewmodel.js';
import {createPistolShowcase} from '../src/pistol-showcase.js';

// Run the browser's input, simulation and presentation code without booting a browser.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const production = new Script([
  '"use strict";',
  ...main.match(/^const (?:DRAW_TIME|SNIPER_CADENCE)=.+;|^  const (?:rifleAim|scoped|view)=.+;/gm),
  main.match(/^  surface\.addEventListener\('webglcontextlost'[^]*?^  }\);([^]*?)^  document\.addEventListener\('mousemove'/m)[1],
  ...['weaponSlot', 'equip', 'beginReload', 'localStep', 'move', 'cameraLook', 'poseCamera',
    'decayRecoil', 'kickCamera', 'fireModel', 'discharge', 'simulation', 'lanControl', 'sendLanInput',
    'syncLanWeapon', 'presentLanShot', 'lanSimulation', 'tick'].map(name =>
    main.match(new RegExp(`^  function ${name}\\(.*?(?:}$|\\n[^]*?^  }$)`, 'm'))[0]),
].join('\n'));

const noop = () => {};
const rates = [30, 60, 144, 240];
const guns = ['rifle', 'pistol', 'sniper'];
const {degToRad, radToDeg, clamp, damp} = MathUtils;
const drawTime = Object.fromEntries(Object.entries(LAN_WEAPONS).map(([name, gun]) => [name, gun.draw]));
function game(weapon, {lan = false, video = false, models, sensitivity = 1.5, settings = {}} = {}) {
  const map = {blocks: [], bounds: {minX: -30, maxX: 30, minZ: -30, maxZ: 30}, impact: noop};
  const player = {x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, alive: true, kills: 0};
  const stored = newLanLoadout(), mag = stored[weapon];
  if (mag.ammo) mag.ammo--; // Reload must actually interrupt ADS.
  const primary = weapon === 'sniper' ? weapon : 'rifle';
  const surface = {};
  const camera = new PerspectiveCamera(65, 16/9, .12, 265);
  camera.rotation.order = 'YXZ';
  const g = {
    ...scope, ...controls, ...budget, player, map, weapon, primary, camera, stored, models,
    ammo: mag.ammo, reserve: mag.reserve, LAN_WEAPONS, SUBSTEP, lanInputDue, shotBloom, shotRecoil, rifleCooldown,
    maxAng: PITCH_LIMIT, TAU: Math.PI*2, clamp, damp, JUMP_SPEED, stepPlayer, eyeHeight, advanceFootstep, stepSurface,
    ui: {settings: {sensitivity, adsSensitivity: 1, fov: 65, autoRezoom: true, ...settings}, styles: {},
      completeOnboardingStep: noop, killFxQuality: noop},
    surface, document: {pointerLockElement: surface}, held: () => false, performance: {now: () => now},
    mode: 'playing', duration: 300, elapsed: 0, WIN_SCORE: 30, then: 0, parity: false, lanProbe: null,
    grounded: true, sprint: false, aim: false, aiming: 0, aimTap: false, aimMouse: false, rezoom: false,
    xKick: 0, yKick: 0, aimWobble: 0, zoomWeapon: weapon, mouseX: 0, mouseY: 0,
    moveX: 0, moveZ: 0, dy: 0, stepDist: 0, burst: 0, shield: 0, jumpTap: false,
    trigger: false, fireTap: false, heavyTap: false, emptyHeld: false, previousSlot: 'knife', confirmedUntil: 0,
    slashContact: 0, reloadFor: 0, shotCool: 0, equipFor: 0, sniperCooldown: 0, sniperShots: 0,
    equipment: models ? createEquipMotion(models, weapon, drawTime) : {view: noop, update: noop, select: noop},
    audio: {step: noop, shot: noop, casing: noop, reload: noop, stopReload: noop, equip: noop},
    bots: {actors: [], trace: noop}, freezeBots: true, fx: {update: noop, setKillFxQuality: noop},
    dir: new Vector3(), impactPoint: new Vector3(), frameOnFire: false, measureFrames: false, lastHitWeapon: weapon,
    localGunEffects: noop, traceLanHitboxes: noop, syncHud: noop, tickHud: noop, hudClock: 0,
    modeHost: null, modeHud: null, activeMode: null, session: null, sun: null, stream: video, previews: [],
  };
  let now = 0, sent = 0;
  if (lan) {
    const self = {...player, id: 'local', ack: 0, vx: 0, vy: 0, vz: 0, grounded: true, weapon, primary,
      reloadFor: 0, equipFor: 0, aim: false, rezoom: false, arms: packLanWeapons({loadout: stored})};
    const predictor = createLanPredictor(map);
    predictor.reset(self);
    Object.assign(g, {
      session: {video, room: {hostId: 'host'}, sampleRemote: () => ({players: []}), sendInput: () => ++sent,
        signal(to, type, look) { if (to === 'host' && type === 'look') g.previews.push(look); }},
      predictor, lanSelf: self, lanWeapon: weapon, lanReload: false, lanStepTime: 0, lanEquipFromScope: false,
      lanCorrection: new Vector3(), lanPoseStep: 0, lanView: undefined, lanRenderedPeers: [], lanSampleMode: undefined,
      lanPendingShots: [], lanShots: {predict: shot => g.presentLanShot(shot)}, lanPendingFinishers: [],
      lanFootsteps: {update: noop}, lanShotTimeline: {takeThrough: () => []}, lanEvents: noop, remote: null,
    });
  }
  production.runInNewContext(g);
  g.step = (dt, dx = 0, dy = 0) => {
    now += dt*1000;
    g.previews.length = 0;
    g.moveMouse(dx, dy);
    g.then = now;
    g.elapsed += dt;
    (lan ? g.lanSimulation : g.simulation)(dt, dt);
  };
  return g;
}

const yaw = g => g.camera.rotation.y;
function hipScale(g) {
  const before = yaw(g);
  g.step(1/60, 10);
  const scale = Math.abs(yawAngle(yaw(g)-before))/10;
  assert.ok(scale > 0, `hip radians/count ${scale}, expected > 0`);
  return scale;
}

const jitter = [1/30, 1/144, .012, .041, 1/240, 1/60];
for (const weapon of guns) for (const lan of [false, true]) {
  test(`1 ${lan ? 'LAN + guest' : 'solo'} ${weapon}: centre speed on every ADS frame`, () => {
    const ranges = new Map();
    const previewErrors = {yaw: {value: 0}, pitch: {value: 0}};
    for (const hz of [...rates, 'jitter']) for (const exit of [
      'release', 'cancel', 'equip', 'reload', ...(weapon === 'sniper' ? ['fire'] : []),
    ]) {
      const local = game(weapon, {lan});
      const guest = lan && game(weapon, {lan, video: true});
      const clients = lan ? [local, guest] : [local];
      const base = hipScale(local);
      if (guest) hipScale(guest);
      // The vertical projection scale is cot(FOV/2). Read what will actually
      // be drawn, even when poseCamera suppresses tiny projection updates.
      const fov = () => radToDeg(2*Math.atan(1/local.camera.projectionMatrix.elements[5]));
      const hip = fov();
      let frame = 0;
      function play(phase, seconds) {
        const range = ranges.get(phase) ?? {min: Infinity, max: -Infinity};
        ranges.set(phase, range);
        let previews = 0;
        for (let time = 0; time < seconds-1e-10; frame++) {
          const dt = hz === 'jitter' ? jitter[frame % jitter.length] : 1/hz;
          const before = yaw(local), dx = 8;
          for (const g of clients) g.step(dt, dx, frame % 2 ? 1 : -1);
          time += dt;
          const speed = Math.abs(yawAngle(yaw(local)-before)/dx/base)
            * Math.tan(degToRad(hip)/2)/Math.tan(degToRad(fov())/2);
          const at = `${hz === 'jitter' ? hz : hz+'Hz'} ${phase} #${frame} FOV ${fov().toFixed(3)}`;
          assert.ok(Number.isFinite(speed), `${at}: ${speed}, expected 0.98–1.02`);
          if (speed < range.min) { range.min = speed; range.low = at; }
          if (speed > range.max) { range.max = speed; range.high = at; }
          // moveMouse throttles video previews. Compare each emitted absolute look
          // with the matching local frame, including the yaw wrap and both axes.
          if (guest) for (const look of guest.previews) {
            previews++;
            const delta = {yaw: yawAngle(look.yaw-yaw(local)), pitch: look.pitch-local.camera.rotation.x};
            for (const [axis, value] of Object.entries(delta)) {
              assert.ok(Number.isFinite(value), `${at} guest ${axis} error ${value}, max 1e-9 rad`);
              if (Math.abs(value) > previewErrors[axis].value) previewErrors[axis] = {value: Math.abs(value), at};
            }
          }
        }
        if (guest) assert.ok(previews > 0, `${hz}Hz ${phase}: ${previews} guest looks, expected > 0`);
      }

      for (const g of clients) {
        g.aimMouse = true;
        g.aimTap = weapon === 'sniper';
      }
      play('enter', exit === 'cancel' ? .05 : .5);
      const target = weapon === 'sniper' ? 18 : 48;
      assert.ok(exit === 'cancel' ? fov() > target && fov() < hip : Math.abs(fov()-target) < .1,
        `${exit} start FOV ${fov()}, expected ${exit === 'cancel' ? `between ${target} and ${hip}` : `${target} ±0.1`}`);
      const ammo = local.ammo;
      for (const g of clients) {
        if (exit === 'equip') g.equip(weapon === 'pistol' ? 'rifle' : 'pistol');
        else if (exit === 'reload') {
          if (lan) g.lanReload = true;
          else g.beginReload();
        } else if (exit === 'fire') g.fireTap = true;
        else {
          g.aimMouse = false;
          g.aimTap = weapon === 'sniper';
        }
      }
      play(exit, .5);
      assert.ok(Math.abs(fov()-hip) < .1, `${exit} end FOV ${fov()}, expected ${hip} ±0.1`);
      if (exit === 'fire') assert.equal(local.ammo, ammo-1);
      if (exit === 'reload') assert.ok(local.reloadFor > 0, `reload time ${local.reloadFor}, expected > 0`);
      if (exit === 'equip') assert.notEqual(local.weapon, weapon);
    }
    const errors = [];
    for (const [phase, {min, max, low, high}] of ranges) {
      if (min < .98 || max > 1.02) errors.push(`${phase} ${min.toFixed(5)} (${low}) – ${max.toFixed(5)} (${high}), allowed 0.98–1.02`);
    }
    for (const [axis, {value, at}] of Object.entries(previewErrors)) {
      if (value > 1e-9) errors.push(`guest ${axis} ${at}: ${value} rad > 1e-9 rad`);
    }
    if (errors.length) assert.fail(errors.join('\n'));
  });
}

// Loading a setting is not enough: it must reach the camera in every client.
for (const weapon of ['rifle', 'sniper']) for (const lan of [false, true]) {
  test(`1 ${lan ? 'LAN' : 'solo'} ${weapon}: FOV and ADS multiplier settings reach the camera`, () => {
    const errors = [];
    for (const fov of [60, 65, 80]) for (const adsSensitivity of [.5, 1, 2]) {
      const g = game(weapon, {lan, settings: {fov, adsSensitivity}});
      const drawn = () => radToDeg(2*Math.atan(1/g.camera.projectionMatrix.elements[5]));
      // Keep below the predictor's unacknowledged input window: no host replies here.
      const settle = () => { for (let i = 0; i < 30; i++) g.step(1/60); };
      const label = `FOV ${fov} ADS x${adsSensitivity}`;
      settle();
      const hip = drawn(), base = hipScale(g);
      if (Math.abs(hip-fov) > .1) errors.push(`${label}: hip FOV ${hip}, expected ${fov} ±0.1`);
      if (Math.abs(radToDeg(base)-.033) > 1e-9) errors.push(`${label}: hip ${radToDeg(base)}°/count, expected 0.033`);
      g.aimMouse = true;
      g.aimTap = weapon === 'sniper';
      settle();
      const target = weapon === 'sniper' ? 18 : 48;
      if (Math.abs(drawn()-target) > .1) errors.push(`${label}: ADS FOV ${drawn()}, expected ${target} ±0.1`);
      const speed = hipScale(g)/base*Math.tan(degToRad(hip)/2)/Math.tan(degToRad(drawn())/2);
      if (Math.abs(speed/adsSensitivity-1) > .02) errors.push(`${label}: ADS centre speed ${speed}, expected ${adsSensitivity} ±2%`);
    }
    if (errors.length) assert.fail(errors.join('\n'));
  });
}

function model(weapon) {
  if (weapon === 'knife') return createKnifeViewmodel();
  if (weapon === 'pistol') return createPistolShowcase();
  return createViewmodel(weapon);
}

// At 144 Hz (and at the 60 ms deadline) the last sample is a partial frame.
function advance(ms, hz, step) {
  for (let left = ms/1000; left > 1e-10; left -= 1/hz) step(Math.min(left, 1/hz));
}

function turnProbe(weapon) {
  const scale = hipScale(game(weapon));
  const moving = model(weapon), idle = model(weapon);
  const body = vm => weapon === 'knife' ? vm.rig.getObjectByName('Right glove and grip') : vm.rig;
  const a = body(moving), b = body(idle);
  const qa = new Quaternion(), qb = new Quaternion();
  function deviation() {
    return radToDeg(a.getWorldQuaternion(qa).angleTo(b.getWorldQuaternion(qb)));
  }
  return (speed, ms, hz, stop = false) => {
    const g = game(weapon, {models: {[weapon]: moving}});
    const rest = createEquipMotion({[weapon]: idle}, weapon, drawTime);
    let peak = 0;
    advance(ms, hz, dt => {
      g.step(dt, -degToRad(speed)*dt/scale);
      rest.update(dt);
      peak = Math.max(peak, deviation());
    });
    const degrees = radToDeg(yaw(g));
    assert.ok(Math.abs(degrees-speed*ms/1000) < 1e-7,
      `${hz}Hz actual turn ${degrees}°, expected ${speed*ms/1000}° ±1e-7`);
    if (stop) advance(60, hz, dt => { g.step(dt); rest.update(dt); });
    return {peak, end: deviation()};
  };
}

for (const weapon of [...guns, 'knife']) {
  test(`2 ${weapon}: full rotation relative to idle during a flick and 60 ms after`, () => {
    const probe = turnProbe(weapon);
    const failures = [];
    for (const hz of rates) for (const [angle, ms] of [[180, 200], [180, 300], [90, 200]]) {
      const {peak, end} = probe(angle*1000/ms, ms, hz, true);
      if (!(peak <= 1 && end <= .15)) failures.push(
        `${hz}Hz ${angle}°/${ms}ms: peak ${peak.toFixed(5)}° (max 1°), +60ms ${end.toFixed(5)}° (max 0.15°)`);
    }
    if (failures.length) assert.fail(failures.join('\n'));
  });

  test(`3 ${weapon}: monotone turn response without a hard cutoff`, () => {
    const probe = turnProbe(weapon);
    const step = 15, samples = [];
    for (let speed = 60; speed <= 900; speed += step) samples.push(probe(speed, 200, 60).end);
    const slopes = samples.slice(1).map((value, i) => (value-samples[i])/step);
    // A smooth tail may round to zero once its slope is negligible. A hard
    // clamp goes straight from a substantial slope to a flat segment.
    const floor = Math.max(...slopes)*.01;
    for (const [i, slope] of slopes.entries()) {
      const speed = 60+i*step;
      const label = `${speed}–${speed+step}°/s: ${samples[i]}° → ${samples[i+1]}°, slope ${slope}`;
      assert.ok(slope >= -1e-9, `${label}, min -1e-9`);
      if (Math.abs(slope) <= 1e-9 && i > 0) {
        assert.ok(slopes[i-1] <= floor, `${label}, preceding slope ${slopes[i-1]}, max ${floor} before plateau`);
      }
    }
  });
}

for (const weapon of guns) test(`4 ${weapon}: firing, reloading and switching still move the rig`, t => {
  const next = weapon === 'pistol' ? 'rifle' : 'pistol';
  const models = {[weapon]: model(weapon), [next]: model(next)};
  const rest = model(weapon);
  for (const action of ['fire', 'reload', 'equip']) {
    const g = game(weapon, {models});
    rest.reset();
    if (action === 'fire') g.fireTap = true;
    if (action === 'reload') g.beginReload();
    if (action === 'equip') g.equip(next);
    let distance = 0;
    advance(action === 'reload' ? 600 : 80, 60, dt => {
      g.step(dt);
      rest.update(dt);
      distance = Math.max(distance, models[weapon].rig.position.distanceTo(rest.rig.position));
    });
    t.diagnostic(`${weapon} ${action} displacement ${distance}`);
    assert.ok(distance > 1e-9, `${action}: displacement ${distance}, expected > 1e-9`);
    if (action === 'equip') {
      advance(drawTime[next]*1000, 60, dt => g.step(dt));
      assert.equal(g.equipment.view().rig.name, models[next].rig.name);
    }
  }
});

test('5 shadowDue: continuous turning updates every frame or defers to rest / 250 ms', () => {
  const {shadowDue, QUALITY_PRESETS} = budget;
  if (typeof shadowDue !== 'function') {
    // Diagnose the live frame loop even before the decision function exists.
    const observed = [];
    for (const [preset, config] of Object.entries(QUALITY_PRESETS)) {
      const g = game('rifle');
      Object.assign(g, {config, match: {}, sun: {shadow: {}}, seq: 0, fpsCount: 0, fpsAccum: 0,
        inspection: null, syncCrosshair: noop});
      const frames = [];
      for (let i = 1; i <= 32; i++) {
        g.sun.shadow.needsUpdate = false;
        g.moveMouse(20, 0);
        g.tick(1/60, 1/60);
        if (g.sun.shadow.needsUpdate) frames.push(i);
      }
      observed.push(`${preset} [${frames}]`);
    }
    assert.fail(`shadowDue is ${typeof shadowDue}, expected function. 60Hz updates ${observed.join(', ')}; expected every frame or defer until rest / 250ms`);
  }
  for (const preset of Object.keys(QUALITY_PRESETS)) for (const speed of [60, -450, 900]) {
    const turnRate = degToRad(speed);
    function due(sinceLastMs, rate = turnRate) {
      const input = {sinceLastMs, turnRate: rate, preset};
      const result = shadowDue(input);
      assert.equal(typeof result, 'boolean', `${JSON.stringify(input)} returned ${result}, expected boolean`);
      assert.equal(shadowDue({...input}), result, `${JSON.stringify(input)} must be deterministic`);
      return result;
    }
    for (const hz of rates) {
      const label = `${preset} ${speed}°/s ${hz}Hz`;
      const every = due(1000/hz);
      let last = 0;
      for (let frame = 1; frame <= hz; frame++) {
        const now = frame*1000/hz, elapsed = now-last;
        const update = due(elapsed);
        assert.equal(update, every || elapsed >= 250,
          `${label} frame ${frame} after ${elapsed}ms: ${update}, expected ${every ? 'every frame' : 'defer until 250ms'}`);
        if (update) last = now;
      }
      if (!every) assert.ok(due(200, 0), `${label}: no catch-up on rest after 200ms, expected true`);
    }
    assert.ok(due(250), `${preset} ${speed}°/s: false at 250ms, max gap 250ms`);
  }
});

test('5 without turning, every preset keeps its exact shadow cadence', () => {
  for (const [preset, config] of Object.entries(budget.QUALITY_PRESETS)) {
    const g = game('rifle');
    Object.assign(g, {config, quality: preset, match: {}, sun: {shadow: {}}, seq: 0, fpsCount: 0, fpsAccum: 0, fps: 0, modeHost: null, modeHud: null, activeMode: null,
      inspection: null, syncCrosshair: noop});
    const frames = [];
    for (let i = 1; i <= config.tick*6; i++) {
      g.sun.shadow.needsUpdate = false;
      g.tick(1/60, 1/60);
      if (g.sun.shadow.needsUpdate) frames.push(i);
    }
    const gaps = frames.slice(1).map((frame, i) => frame-frames[i]);
    assert.ok(gaps.length >= 4 && gaps.every(gap => gap === config.tick),
      `${preset}: updates at ${frames}, expected every ${config.tick} frames`);
  }
});

test('6 sensitivity: degrees per mouse count on the displayed camera', () => {
  const errors = [];
  for (const lan of [false, true]) for (const sensitivity of [.1, 1, 1.5, 12]) {
    const actual = radToDeg(hipScale(game('rifle', {lan, sensitivity})));
    const expected = .022*sensitivity;
    if (Math.abs(actual-expected) > 1e-9) errors.push(
      `${lan ? 'LAN' : 'solo'} ×${sensitivity}: ${actual}°/count, expected ${expected} ±1e-9`);
  }
  if (errors.length) assert.fail(errors.join('\n'));
});

const version = controls.SENSITIVITY_VERSION;
const defaults = [1.5, 1, 65];
const fields = ['sensitivity', 'adsSensitivity', 'fov'];
function settings(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map(), key = 'ember-quay.settings';
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: name => storage.get(name) ?? null, setItem: (name, value) => storage.set(name, value),
  }});
  t.after(() => original ? Object.defineProperty(globalThis, 'localStorage', original) : delete globalThis.localStorage);
  return input => {
    storage.clear();
    if (input !== undefined) storage.set(key, typeof input === 'string' ? input : JSON.stringify(input));
    const first = controls.loadSettings();
    const values = fields.map(field => first[field]);
    controls.saveSettings(first);
    const saved = JSON.parse(storage.get(key));
    const next = controls.loadSettings();
    assert.deepEqual(fields.map(field => next[field]), values, `${JSON.stringify(input)} migrated again on reload`);
    return {values, saved};
  };
}

test('6 new players and corrupt settings: sensitivity, ADS and FOV defaults', t => {
  const roundTrip = settings(t);
  const cases = [undefined, '{broken', {}, {sensitivity: '1.25', adsSensitivity: 'bad', fov: null}];
  assert.deepEqual(cases.map(input => roundTrip(input).values), cases.map(() => defaults), fields.join(', '));
});

test('6 unversioned sensitivity migrates once, rounded to hundredths', t => {
  const roundTrip = settings(t);
  // 0.30 migrates into the legacy range, so a second migration is observable.
  const legacy = [.3, .75, 1, 1.25, 2.5];
  const results = legacy.map(sensitivity => roundTrip({sensitivity}));
  assert.deepEqual(results.map(r => r.values[0]), legacy.map(x => Math.round(x*4.5837*100)/100),
    `legacy ${legacy.join(', ')} × 4.5837`);
});

test('6 exported sensitivity version is written to storage and prevents re-scaling', t => {
  const roundTrip = settings(t);
  const {saved} = roundTrip({sensitivity: 1});
  assert.ok(Number.isInteger(version), `SENSITIVITY_VERSION = ${version}, expected integer`);
  assert.equal(saved.sensitivityVersion, version);
  const current = {sensitivityVersion: version, sensitivity: 1.25, adsSensitivity: .75, fov: 72};
  assert.deepEqual(roundTrip(current).values, [1.25, .75, 72]);
});

test('6 current settings accept both endpoints, and corrupt or future values stay in range', t => {
  const roundTrip = settings(t);
  const low = [.1, .5, 60], high = [12, 2, 80];
  const current = values => ({sensitivityVersion: version,
    ...Object.fromEntries(fields.map((field, i) => [field, values[i]]))});
  const endpoints = [low, high].map(values => roundTrip(current(values)).values);
  const invalid = [{sensitivity: -10}, {sensitivity: 500}, current([0, .49, 59]), current([12.01, 2.01, 81]),
    current([false, {}, []]), {...current([1.25, 1, 65]), sensitivityVersion: (version ?? 0)+1}];
  const results = invalid.map(roundTrip);
  const errors = [];
  for (const [i, values] of endpoints.entries()) {
    const expected = i ? high : low;
    values.forEach((v, j) => {
      if (v !== expected[j]) errors.push(`${fields[j]} endpoint ${v}, expected ${expected[j]}`);
    });
  }
  for (const [i, {values}] of results.entries()) {
    values.forEach((v, j) => {
      if (!Number.isFinite(v) || v < low[j] || v > high[j]) errors.push(
        `${JSON.stringify(invalid[i])}: ${fields[j]} ${v}, allowed ${low[j]}–${high[j]}`);
    });
  }
  const future = results.at(-1).values[0];
  if (future !== 1.25 && future !== defaults[0]) errors.push(`future version produced ${future}, expected 1.25 or default ${defaults[0]}`);
  if (errors.length) assert.fail(errors.join('\n'));
});
