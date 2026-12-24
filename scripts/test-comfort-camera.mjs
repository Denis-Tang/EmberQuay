import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Script} from 'node:vm';
import {MathUtils, PerspectiveCamera, Raycaster, Scene, Texture, Vector3} from 'three';
import {DISTRICT_IDS, loadDistrict} from '../src/districts.js';
import {createKnifeViewmodel} from '../src/knife-viewmodel.js';
import {guestLook} from '../src/lan-cameras.js';
import {loadLanLayout} from '../src/lan-layout.js';
import {LAN_WEAPONS, PITCH_LIMIT, SUBSTEP} from '../src/lan-movement.js';
import {eyeHeight, JUMP_SPEED, stepPlayer} from '../src/player-collision.js';
import {advanceFootstep, stepSurface} from '../src/footsteps.js';
import {QUALITY_PRESETS, shadowDue} from '../src/render-budget.js';
import {CS_RADIANS_PER_COUNT, DEFAULT_FOV, gameplayFov, lookScale, scopeLocked, SCOPE_VISIBLE_AT, stepSniperScope} from '../src/sniper-scope.js';
import {createEquipMotion, createViewmodel} from '../src/viewmodel.js';

// Execute the actual browser frame functions, as the LAN prediction tests do.
// Supply deterministic network state and use Three cameras, collision and viewmodel poses.
const source = file => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
const fn = (text, name) => text.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'))[0];
const main = source('main.js').replaceAll('\r\n', '\n');
const production = new Script('"use strict";\n'+[
  ...main.match(/^  const (?:rifleAim)=.+;/gm),
  main.match(/^  surface\.addEventListener\('webglcontextlost'[^]*?^  }\);([^]*?)^  document\.addEventListener\('mousemove'/m)[1],
  ...['move', 'localStep', 'cameraLook', 'poseCamera', 'decayRecoil', 'lanControl', 'simulation', 'lanSimulation']
    .map(name => fn(main, name)),
].join('\n'));
const guestDraw = new Script('"use strict";\n'+fn(source('lan-cameras.js'), 'draw'));
const noop = () => {};
const world = {blocks: [], bounds: {minX: -30, maxX: 30, minZ: -30, maxZ: 30}};
const startYaw = Math.PI*2-.012;
const {clamp, damp} = MathUtils;
function camera() {
  const cam = new PerspectiveCamera(65, 16/9, .12, 265);
  cam.rotation.order = 'YXZ';
  return cam;
}
function near(actual, expected, message, tolerance = 1e-9) {
  assert.ok(Math.abs(actual-expected) <= tolerance, `${message}: ${actual} vs ${expected}`);
}
function game({lan = false, weapon = 'rifle', sensitivity = 1, model, map = world,
  spawn = {x: 0, z: 0, yaw: startYaw}} = {}) {
  const surface = {}, keys = new Set();
  const player = {...spawn, y: 0, pitch: 0, crouch: 0, alive: true, kills: 0};
  const self = {...player, vx: 0, vz: 0, grounded: true, ack: 0, deaths: 0};
  const g = {
    player, map, weapon, primary: weapon === 'knife' ? 'rifle' : weapon, camera: camera(),
    keys, held: key => keys.has(key), ui: {settings: {sensitivity}, styles: {hand: 'shadow'}},
    maxAng: PITCH_LIMIT, TAU: 2*Math.PI, clamp, damp, SUBSTEP, performance, advanceFootstep, stepSurface, lanFootsteps:{update:noop},
    JUMP_SPEED, stepPlayer, eyeHeight, LAN_WEAPONS, QUALITY_PRESETS, shadowDue,
    CS_RADIANS_PER_COUNT, DEFAULT_FOV, gameplayFov, lookScale, scopeLocked, stepSniperScope,
    guns: {rifle: {capacity: 30, reload: 1.2}, sniper: {capacity: 5, reload: 2}},
    duration: 300, elapsed: 0, then: 0, mode: 'playing', quality: 'high', WIN_SCORE: 30,
    grounded: true, sprint: false, aim: false, aiming: 0, aimTap: false, aimMouse: false, rezoom: false,
    xKick: 0, yKick: 0, aimWobble: 0, zoomWeapon: weapon, mouseX: 0, mouseY: 0,
    moveX: 0, moveZ: 0, dy: 0, stepDist: 0, burst: 0, parity: false, lanProbe: null,
    shield: 1, jumpTap: false, trigger: false, fireTap: false, heavyTap: false,
    slashContact: 0, reloadFor: 0, shotCool: 0, equipFor: 0, sniperCooldown: 0, ammo: 5, reserve: 20,
    RESPAWN_SECONDS: 2.18, DEATH_FALL_SECONDS: 1, respawnFor: 0, deathEyeY: 0,
    equipment: model ? createEquipMotion({[weapon]: model}, weapon, {}) : {update: noop},
    audio: {step: noop}, bots: {actors: []}, fx: {update: noop}, freezeBots: true, tickHud: noop,
    document: {pointerLockElement: surface}, surface,
    session: lan ? {sampleRemote: () => ({players: []})} : null,
    lanSelf: self, lanWeapon: weapon, lanReload: false, lanStepTime: 0, lanInputDue: () => false,
    predictor: {sample: () => self}, lanCorrection: new Vector3(), lanPoseStep: 0, lanView: undefined,
    lanRenderedPeers: [], lanSampleMode: undefined, lanEvents: noop, lanPendingShots: [], lanPendingFinishers: [],
    lanShotTimeline: {takeThrough: () => []}, remote: null, sun: null, modeHost: null,
  };
  production.runInNewContext(g);
  g.step = (rawDt = 1/60, dx = 0, dy = 0) => {
    const dt = Math.min(.052, rawDt);
    g.elapsed += dt;
    g.moveMouse(dx, dy);
    (lan ? g.lanSimulation : g.simulation)(dt, rawDt);
  };
  return g;
}
function worldPose(g, fov = 65) {
  const {player, camera: cam} = g;
  assert.deepEqual(cam.position.toArray(), [player.x, player.y+eyeHeight(player.crouch), player.z]);
  assert.equal(cam.rotation.z, 0, 'the horizon stays level');
  near(cam.fov, fov, 'world FOV');
}

for (const district of DISTRICT_IDS) test(`${district}: walk, sprint start and sprint release leave world camera steady`, async () => {
  const [map, {defaultSpawn}] = await Promise.all([loadLanLayout(district), loadDistrict(district)]);
  const g = game({map, spawn: defaultSpawn});
  const projection = g.camera.projectionMatrix.clone();
  g.keys.add('forward');
  for (const sprint of [false, true, false]) {
    if (sprint) g.keys.add('sprint');
    else g.keys.delete('sprint');
    for (let frame = 0; frame < 13; frame++) {
      g.step(1/60, 8);
      assert.equal(g.sprint, sprint);
      worldPose(g);
      assert.ok(g.camera.projectionMatrix.equals(projection), 'sprint does not pump the projection');
    }
  }
  assert.ok(Math.hypot(g.player.x-defaultSpawn.x, g.player.z-defaultSpawn.z) > .25, 'exercise real movement');
});

test('local LAN predicted sprint and host-rendered guest sprint do not alter world FOV', () => {
  const g = game({lan: true});
  const guest = {camera: camera(), T: {MathUtils}, eyeHeight, gameplayFov, SCOPE_VISIBLE_AT,
    guestLook, pose: () => ({scene: {}, camera: {}})};
  guestDraw.runInNewContext(guest);
  const seat = {ads: 0, previous: 0, link: {profile: {width: 1280}, submit: noop},
    renderer: {domElement: {width: 1280}, render: noop, clearDepth: noop}};
  for (let i = 1; i <= 60; i++) {
    const sprint = i > 20 && i <= 40;
    Object.assign(g.lanSelf, {sprint, z: g.lanSelf.z-(sprint ? .11 : .08), vz: sprint ? -7 : -5});
    g.step(1/60, -12);
    assert.equal(g.sprint, sprint);
    worldPose(g);
    const now = i*1000/60;
    seat.look = {yaw: g.player.yaw, pitch: g.player.pitch, life: 0, afterSeq: 0, at: now-5};
    guest.draw(seat, g.lanSelf, {}, now);
    worldPose({player: g.lanSelf, camera: guest.camera});
    near(guest.camera.rotation.y, g.camera.rotation.y, 'guest preview directly applies fresh look');
  }
});

test('real movement height, ADS, recoil and death presentation still reach the world camera', () => {
  const g = game();
  g.keys.add('crouch');
  for (let i = 0; i < 40; i++) { g.step(); worldPose(g); }
  assert.ok(g.camera.position.y < eyeHeight()-.5, 'crouching lowers the view');
  g.keys.clear();
  for (let i = 0; i < 40; i++) g.step();
  g.jumpTap = true;
  let apex = 0;
  for (let i = 0; i < 60; i++) {
    g.step(); worldPose(g);
    apex = Math.max(apex, g.camera.position.y);
  }
  assert.ok(apex > eyeHeight()+.7 && g.grounded, 'jump lifts the view and lands');
  g.xKick = .02; g.yKick = .06;
  g.step();
  near(g.camera.rotation.y, g.player.yaw+.02*Math.exp(-24/60), 'yaw recoil survives');
  near(g.camera.rotation.x, g.player.pitch+.06*Math.exp(-19/60), 'pitch recoil survives');
  g.deathEyeY = g.camera.position.y;
  g.player.alive = false; g.respawnFor = g.RESPAWN_SECONDS;
  for (let i = 0; i < 30; i++) g.step();
  near(g.camera.position.y, g.deathEyeY-.45, 'the death fall still eases downward');

  for (const [weapon, target] of [['rifle', 48], ['sniper', 18]]) {
    const aiming = game({weapon});
    aiming.aimMouse = aiming.aimTap = true;
    aiming.step();
    assert.ok(aiming.camera.fov < 65 && aiming.camera.fov > target, `${weapon}: zoom still eases`);
    const yaw = aiming.player.yaw;
    aiming.step(1/60, 20);
    const scale = CS_RADIANS_PER_COUNT * Math.tan(aiming.camera.fov*Math.PI/360) / Math.tan(65*Math.PI/360);
    near(aiming.camera.rotation.y, yaw-20*scale, `${weapon}: ADS look is direct`);
    for (let i = 0; i < 40; i++) aiming.step();
    near(aiming.camera.fov, target, `${weapon}: ADS endpoint`, .03);
  }
});

test('equal mouse travel gives equal yaw per count across speeds, event batching, wrap and frame hitches', () => {
  // Replay the actual event handler against a plain JS object, never an OS input device.
  const listener = new Script(main.slice(main.indexOf("  document.addEventListener('mousemove'"),
    main.indexOf("  document.addEventListener('mousedown'")));
  for (const lan of [false, true]) for (const sensitivity of [.3, 1, 2.5]) {
    for (const sign of [-1, 1]) for (const [frames, events, dt] of [
      [1, 1, .12], [1, 100, .016], [10, 10, 1/60], [100, 1, 1/144], [100, 10, 1/30],
    ]) {
      const g = game({lan, sensitivity});
      let onMove;
      g.document.addEventListener = (type, callback) => { assert.equal(type, 'mousemove'); onMove = callback; };
      listener.runInNewContext(g);
      const count = sign * 1000 / frames;
      for (let i = 1; i <= frames; i++) {
        for (let j = 0; j < events; j++) onMove({movementX: count / events, movementY: 0});
        g.step(dt);
        const error = g.camera.rotation.y - (startYaw - i * count * CS_RADIANS_PER_COUNT * sensitivity);
        near(Math.atan2(Math.sin(error), Math.cos(error)), 0, `LAN=${lan}, ${frames} frames, ${events} events, frame ${i}`);
      }
    }
  }
});

test('player entry asks for raw input; only unsupported raw movement permits one ordinary retry', async () => {
  const source = main.slice(main.indexOf('  let legacyLock='), main.indexOf('  function lockFailed()'));
  const listener = main.match(/^  document\.addEventListener\('pointerlockerror'.+;/m)[0];
  const entry = main.slice(main.indexOf('  startInput=(kind)=>'), main.indexOf('  function beginEntry('));
  const script = new Script([source, listener, entry, fn(main, 'handleLanStartMatch')].join('\n'));
  for (const kind of ['new', 'resume', 'lan-start']) for (const result of ['ok', 'legacy', 'NotSupportedError', 'NotAllowedError', 'SecurityError', 'cancel']) {
    const calls = [];
    let failures = 0, onError;
    const district = DISTRICT_IDS[0];
    const g = {pending: null, relocking: false, modeMapWork: null, ready: true, mode: kind === 'resume' ? 'pause' : 'start', syncArmory: noop, audio: {unlock: noop},
      session: kind === 'lan-start' ? {view: {host: true}, startMatch: () => true} : null,
      district, isDistrict: id => id === district, match: {}, stream: false, prewarmedDistrict: district,
      lanActorsWarmed: district, prewarmedLayout: {}, lanProbe: null, navigator: {}, clearLanStartTimer: noop, setTimeout: noop,
      document: {addEventListener(_, fn) { onError = fn; }}, lockFailed() { failures++; },
      surface: {requestPointerLock(options) {
        calls.push(options?.unadjustedMovement);
        if (result === 'legacy') return;
        if (!options || result === 'ok') return Promise.resolve();
        return Promise.reject({name: result === 'cancel' ? 'NotSupportedError' : result});
      }}};
    script.runInNewContext(g);
    if (kind === 'lan-start') g.handleLanStartMatch();
    else g.startInput(kind);
    assert.equal(g.pending, kind);
    if (result === 'cancel') g.pending = null;
    await Promise.resolve();
    if (result !== 'ok') onError();
    assert.deepEqual(calls, result === 'NotSupportedError' ? [true, undefined] : [true]);
    assert.equal(failures, ['legacy', 'NotAllowedError', 'SecurityError'].includes(result) ? 1 : 0);
  }
});

test('mouse deltas are consumed immediately and never feed foreground lag back into aim', () => {
  for (const lan of [false, true]) {
    const g = game({lan, sensitivity: 2.5});
    g.step(.09, -173, 52);
    near(g.camera.rotation.y, (startYaw+173*CS_RADIANS_PER_COUNT*2.5)%(2*Math.PI), 'unfiltered yaw on the first frame');
    near(g.camera.rotation.x, -52*CS_RADIANS_PER_COUNT*2.5, 'unfiltered pitch on the first frame');
    const previous = g.camera.rotation.toArray();
    g.step(1/240);
    assert.deepEqual(g.camera.rotation.toArray(), previous, 'no angular drift when input ends');
    g.step(1/120, 0, -10000);
    assert.equal(g.camera.rotation.x, PITCH_LIMIT);
    g.step(1/120, 0, 1);
    near(g.camera.rotation.x, PITCH_LIMIT-CS_RADIANS_PER_COUNT*2.5, 'pitch reverses at the limit with no backlog');
  }
});

for (const [weapon, lan] of [['rifle', false], ['sniper', false], ['knife', true]]) test(`${weapon}: foreground turn response matches wall time and angular speed`, () => {
  const build = () => weapon === 'knife' ? createKnifeViewmodel() : createViewmodel(weapon);
  const model = build(), idle = build();
  const orientation = vm => (weapon === 'knife' ? vm.rig.getObjectByName('Right glove and grip') : vm.rig).rotation;
  const turning = orientation(model), resting = orientation(idle);
  const run = (sensitivity, turn, stop) => {
    const g = game({lan, sensitivity, weapon, model}), control = game({lan, sensitivity, weapon, model: idle});
    const response = () => [turning.y-resting.y, turning.x-resting.x];
    for (const dt of turn) {
      g.step(dt, -1.7*dt/(CS_RADIANS_PER_COUNT*sensitivity), .8*dt/(CS_RADIANS_PER_COUNT*sensitivity));
      control.step(dt);
    }
    const rotating = response();
    for (const dt of stop) { g.step(dt); control.step(dt); }
    return [rotating, response()];
  };
  const intervals = hz => Array(.2*hz).fill(1/hz);
  const baseline = run(1, intervals(60), intervals(60));
  for (const [i, amount] of baseline[0].entries()) {
    assert.ok(Math.abs(amount) > .005 && Math.abs(amount) < .075, 'turn response is visible and bounded');
    assert.ok(Math.abs(baseline[1][i]) < Math.abs(amount)/10, 'sway decays promptly when the turn stops');
  }
  for (const sensitivity of [.3, 1, 2.5]) {
    for (const [turn, stop] of [
      ...[15, 30, 120, 240].map(hz => [intervals(hz), intervals(hz)]),
      [[.02, .08, .04, .06], [.10, .024, .076]],
    ]) {
      const actual = run(sensitivity, turn, stop);
      actual.forEach((pair, sample) => pair.forEach((amount, axis) =>
        near(amount, baseline[sample][axis], `${weapon}, ${sensitivity}, sample ${sample}, axis ${axis}`)));
    }
  }
});

test('both turbine backplates clear the piers behind the blades', async () => {
  const {createMap} = await loadDistrict('cyber');
  const scene = new Scene();
  createMap(scene, {paintTexture: (width, height) => new Texture({width, height})});
  scene.updateMatrixWorld();
  const wheels = scene.getObjectsByProperty('name', 'Tideworks / impeller');
  assert.equal(wheels.length, 2);
  const solids = [];
  scene.traverse(o => {
    if (o.isMesh && !o.isInstancedMesh && !o.material.transparent) solids.push(o);
  });
  // Start behind the moving blades and sample both pier overlaps. A tied
  // depth is already a failure even if the renderer always picks one face.
  for (const wheel of wheels) {
    const direction = wheel.getWorldDirection(new Vector3()).negate();
    const ray = new Raycaster(new Vector3(), direction, 0, .25);
    for (const dx of [-3.7, -3.45, 3.45, 3.7]) for (const dy of [-1.2, .35, 1.2]) {
      ray.ray.origin.copy(wheel.position).add(new Vector3(dx, dy, 0));
      const hits = ray.intersectObjects(solids, false);
      const where = ray.ray.origin.toArray().join(',');
      assert.ok(hits.length >= 2, 'missing backplate or backing at ' + where);
      const gap = hits[1].distance - hits[0].distance;
      assert.ok(gap >= .01, `backplate clearance ${gap} at ${where}, expected at least 0.01`);
      assert.equal(hits[0].object.material.name, 'World / metal', 'exposed pier at ' + where);
    }
  }
});
