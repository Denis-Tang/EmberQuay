import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { Vector3 } from 'three';
import { createMatch } from '../server/match.mjs';
import { playerFits } from '../src/player-collision.js';
import { loadLanWorld } from '../server/lan-world.mjs';
import { collisionWorld } from '../src/world-kit.js';
import { BUTTONS, JUMP, LAN_WEAPONS, SUBSTEP, inputEdges, stepMovement } from '../src/lan-movement.js';
import { createLanPredictor, lanInputDue } from '../src/lan-predict.js';
import { createSnapshotBuffer } from '../src/lan-interp.js';
import { createLanShotTimeline } from '../src/lan-shot-timeline.js';
import { createLanShotPresentation } from '../src/weapon-presentation.js';
import { advanceFootstep, createLanFootsteps, impactSpatial, stepSurface, stepSpatial, shotSpatial } from '../src/footsteps.js';
import { QUALITY_PRESETS, shadowDue } from '../src/render-budget.js';
import { CS_RADIANS_PER_COUNT, DEFAULT_FOV, gameplayFov, lookScale, scopeLocked, stepSniperScope } from '../src/sniper-scope.js';

const tickMs = 1000/30, frames = 10/SUBSTEP, inputDelay = 4, lostSeq = 24;
const idle = Object.fromEntries(BUTTONS.map(key => [key, false]));
const distance = ({dx, dy, dz}) => Math.hypot(dx, dy, dz);
function near(actual, expected, label) {
  assert.ok(Math.abs(actual-expected) < 1e-9, `${label ?? 'value'}: ${actual} vs ${expected}`);
}

function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525)+1013904223) >>> 0)/2**32;
}

function referenceServer(world, spawn) {
  const actor = {id: 'self', y: 0, ...spawn, vx: 0, vy: 0, vz: 0, pitch: 0, crouch: 0,
    grounded: true, sprint: false, aim: false, rezoom: false, weapon: 'rifle', primary: 'rifle',
    loadout: {rifle: {ammo: 21, reserve: 60}, sniper: {ammo: 2, reserve: 10}, knife: {ammo: 0, reserve: 0}},
    reloadFor: 0, equipFor: 0, respawnFor: 0, hp: 100, alive: true, kills: 0, deaths: 0,
    kind: 'human', appearance: 0, connected: true};
  const queue = [];
  let prev, control, ack = -1, lastConsumed = -Infinity, edges = 0, overflows = 0, holds = 0;

  function enqueue(next) {
    queue.push({control: next, edges: inputEdges(prev, next)});
    prev = next;
    if (queue.length > 6) {
      const dropped = queue.shift();
      queue[0].edges |= dropped.edges;
      overflows++;
    }
  }

  function step(slice) {
    if (queue.length) {
      const entry = queue.shift();
      if (control?.weapon !== entry.control.weapon) edges &= JUMP;
      edges |= entry.edges;
      control = entry.control;
      ack = control.seq;
      lastConsumed = slice;
    } else if (slice-lastConsumed >= .3/SUBSTEP) control = undefined;
    else holds++;
    stepMovement(world, actor, SUBSTEP, control, edges);
    edges = 0;
  }

  function snapshot(tick) {
    const {loadout, slashFor, slashHeavy, ...self} = actor;
    return {type: 'state', matchId: 'test', tick, time: 60-tick/30, over: false,
      players: [{...self, ...loadout[self.weapon], ack}], events: []};
  }

  return {enqueue, step, snapshot, get depth() { return queue.length; },
    get overflows() { return overflows; }, get holds() { return holds; }};
}

function input(seq) {
  return {...idle, seq, forward: seq < 136 || seq >= 360, right: seq === lostSeq || (seq >= 136 && seq < 350),
    yaw: seq < 136 ? Math.sin(seq/42)*.65 : 0, pitch: Math.sin(seq/70)*.1,
    jump: seq >= 45 && seq < 100, crouch: seq >= 310 && seq < 360,
    sprint: seq >= 85, aim: seq >= 550, weapon: seq < 360 ? 'rifle' : 'sniper',
    reload: seq === 130 || seq === 420, heavy: false};
}

function simulate(world, spawn, {jitter = false, loss = false} = {}) {
  const server = referenceServer(world, spawn), predictor = createLanPredictor(world);
  predictor.reset(server.snapshot(0).players[0]);
  const sendRandom = random(108), receiveRandom = random(207), burstSizes = new Set();
  const inputs = [], arrivals = [], corrections = [];
  let next = 0, lastDelivery = 0, hitWall = false, jumped = false, crouched = false, sprinted = false;
  const reloaded = new Set();

  const end = frames+inputDelay;
  for (let slice = 0; slice < end+5; slice++) {
    if (slice < frames) {
      const control = input(slice);
      inputs.push(control);
      predictor.advance(control, slice);
    }
    if (slice >= inputDelay && slice < end) {
      const desired = !jitter ? 1 : slice === inputDelay ? 3 : Math.max(server.depth ? 0 : 1, Math.floor(sendRandom()*4));
      const count = Math.min(inputs.length-next, desired);
      burstSizes.add(count);
      for (let i = 0; i < count; i++, next++) {
        if (!loss || next !== lostSeq) server.enqueue(inputs[next]);
      }
    }
    if (slice < end) {
      server.step(slice);
      if (slice % 2 === 1) {
        const state = server.snapshot((slice+1)/2), [self] = state.players, seq = self.ack;
        jumped ||= self.y > 0 && !self.grounded;
        crouched ||= self.crouch === 1;
        sprinted ||= self.sprint;
        hitWall ||= seq >= 170 && seq < 310 && Math.abs(self.vx) < 1e-9;
        if (self.reloadFor > 0) reloaded.add(self.weapon);
        // Snapshots share an ordered connection, even when their delays vary.
        lastDelivery = Math.max(lastDelivery, slice+(jitter ? 1+Math.floor(receiveRandom()*5) : 3));
        arrivals.push({slice: lastDelivery, self});
      }
    }
    while (arrivals.length && arrivals[0].slice === slice) {
      const {self} = arrivals.shift();
      const correction = predictor.reconcile(self);
      corrections.push({seq: self.ack, error: distance(correction), snap: correction.snap});
    }
  }

  assert.equal(next, frames);
  assert.equal(corrections.at(-1).seq, frames-1);
  assert.equal(server.overflows, 0);
  assert.equal(server.holds, loss ? 1 : 0);
  if (jitter) assert.deepEqual([...burstSizes].sort(), [0, 1, 2, 3]);
  assert.ok(jumped && crouched && sprinted && hitWall, `fixture coverage: ${JSON.stringify({jumped, crouched, sprinted, hitWall})}`);
  assert.deepEqual([...reloaded], ['rifle', 'sniper']);
  assert.ok(corrections.every(c => !c.snap));
  return corrections;
}

async function predictionWorld(id) {
  const spawnIndex = {cyber: 3, harbor: 2}[id];
  const world = await loadLanWorld(id);
  // Start near the east side so the right strafe meets a wall before crouching.
  const spawn = spawnIndex === undefined
    ? world.spawnPoints.filter(p => p.z > 0).sort((a, b) => b.x-a.x)[0]
    : world.spawnPoints[spawnIndex];
  assert.ok(spawn && playerFits(world, spawn.x, 0, spawn.z), `${id}: invalid prediction spawn`);
  return {world, spawn};
}

for (const id of GATE_MAPS) {
  const {world, spawn} = await predictionWorld(id);

  test(`${id}: predictions reconcile exactly with fixed latency and burst jitter`, () => {
    for (const jitter of [false, true]) {
      for (const {seq, error} of simulate(world, spawn, {jitter})) near(error, 0, `${jitter ? 'jitter' : 'fixed'} ack ${seq}`);
    }
  });

  test(`${id}: a dropped input corrects by less than half a meter and replay recovers`, () => {
    const corrections = simulate(world, spawn, {loss: true});
    const changed = corrections.filter(c => c.error >= 1e-9);
    assert.ok(changed.length > 0);
    assert.ok(changed.every(c => c.seq >= lostSeq-1 && c.seq <= lostSeq+3 && c.error < .5));
    assert.equal(corrections.at(-1).error, 0);
  });

  test(`${id}: local sampling, death, distant respawn and bounded history`, () => {
    const server = referenceServer(world, spawn), [self] = server.snapshot(0).players;
    const predictor = createLanPredictor(world);
    const control = {...input(0), crouch: true};
    predictor.reset(self);
    predictor.advance(control, 0);
    server.enqueue(control);
    server.step(0);
    const [stepped] = server.snapshot(1).players, mid = predictor.sample(.5);
    for (const key of ['x', 'y', 'z', 'crouch']) near(mid[key], (self[key]+stepped[key])/2, key);
    for (const key of ['vx', 'vy', 'vz']) near(mid[key], stepped[key], key);
    assert.equal(mid.grounded, stepped.grounded);
    near(distance(predictor.reconcile(stepped)), 0);
    assert.deepEqual(predictor.sample(.5), mid, 'ack preserves the partially rendered step');

    const dead = {...self, alive: false, hp: 0, deaths: 1};
    predictor.reconcile(dead);
    const stopped = predictor.sample(.5);
    predictor.advance(input(1), 1);
    assert.deepEqual(predictor.sample(.5), stopped);
    const respawn = {...self, ...world.spawnPoints.at(-1), deaths: 1};
    const correction = predictor.reconcile(respawn);
    assert.deepEqual(correction, {dx: respawn.x-self.x, dy: 0, dz: respawn.z-self.z, snap: true});
    assert.equal(predictor.sample(.5).x, respawn.x);
    predictor.advance(input(2), 2);
    assert.notDeepEqual(predictor.sample(.5), predictor.sample(0));

    predictor.reset(self);
    for (let seq = 0; seq <= 2/SUBSTEP; seq++) predictor.advance(input(seq), seq);
    assert.deepEqual(predictor.sample(.5), stopped);
    near(distance(predictor.reconcile(self)), 0);
  });
}

for (const id of GATE_MAPS) test(`${id}: an empty server queue can correct prediction even when all inputs eventually arrive`, async () => {
  const {world, spawn} = await predictionWorld(id);
  const server = referenceServer(world, spawn), predictor = createLanPredictor(world);
  predictor.reset(server.snapshot(0).players[0]);
  const walk = input(0), stop = {...walk, seq: 1, forward: false};
  predictor.advance(walk, 0);
  server.enqueue(walk);
  server.step(0);
  predictor.advance(stop, 1);
  server.step(1);
  assert.ok(distance(predictor.reconcile(server.snapshot(1).players[0])) > 0);
  server.enqueue(stop);
  server.step(2);
  assert.equal(server.overflows, 0);
  assert.equal(server.holds, 1);
  near(distance(predictor.reconcile(server.snapshot(2).players[0])), 0);
});

// Run the game loop's LAN functions with a reference server and no renderer.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const lanLoop = new Script('"use strict";\n'+
  main.match(/^  surface\.addEventListener\('webglcontextlost'[^]*?^  }\);([^]*?)^  document\.addEventListener\('mousemove'/m)[1]+'\n'+
  ['inputsOff', 'enterPlay', 'showPlay', 'cameraLook', 'decayRecoil', 'lanControl', 'sendLanInput',
  'localStep', 'enemyStep', 'syncLanWeapon', 'applyLanState', 'presentRemoteShot', 'lanSimulation']
  .map(name => main.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'))[0]).join('\n'));

function lanGame(server, predictor) {
  const noop = () => {}, player = {}, keys = new Set(), domElement = {};
  let seq = 0;
  const session = {id: 'self', room: {matchId: 'test'}, latest: server.snapshot(0), connected: true,
    sampleRemote: () => ({players: []}), sendInput(control) { server.enqueue({...control, seq: ++seq}); return seq; }};
  const game = {session, predictor, player, keys, ramp: null, surface: domElement, sun: {shadow: {}}, document: {pointerLockElement: domElement},
    lanShotTimeline: createLanShotTimeline(session.id, {own: assert.fail, hurt: assert.fail}),
    lanShots: createLanShotPresentation({predicted: assert.fail, fallback: assert.fail, hit: assert.fail, wall: assert.fail}),
    performance, LAN_WEAPONS, SUBSTEP, lanInputDue, advanceFootstep, impactSpatial, stepSurface, stepSpatial, shotSpatial, district:'harbor',
    QUALITY_PRESETS, shadowDue, CS_RADIANS_PER_COUNT, DEFAULT_FOV, gameplayFov, lookScale, scopeLocked, stepSniperScope,
    map: {blocks:[],raycast:()=>Infinity}, TAU: 2*Math.PI, maxAng: 1.5, clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
    damp: (a, b, rate, dt) => b+(a-b)*Math.exp(-rate*dt), held: key => keys.has(key), rifleAim: () => false,
    lanNames: new Map(), lanCorrection: new Vector3(), then: 0, lanStepTime: 0, lanWeapon: 'rifle', weapon: 'rifle', zoomWeapon: 'rifle', mode: 'playing',
    ui: {setCrosshair: noop, startOnboarding: noop, settings: {sensitivity: 1}, styles: {hand: 'shadow', rifle: 'tactical', pistol: 'luminous'}},
    audio: {step: noop, startRound: noop, impact: noop, death: noop, enemyShot: noop}, equipment: {reset: noop, update: noop},
    remote: {update: noop}, fx: {update: noop}, camera: {position: new Vector3(), fov: 65, updateProjectionMatrix: noop},
    poseCamera: noop, lanEvents: noop, tickHud: noop, quality: 'high', config: QUALITY_PRESETS.high,
    seq: 1, confirmedUntil: 0, lanFrame: null, lanSelf: null, lanPeers: [], lanRenderedPeers: [], lanView: undefined, lanSampleMode: undefined, lanPoseStep: 0,
    primary: 'rifle', previousSlot: 'knife', grounded: true, duration: 60, moveX: 0, moveZ: 0, aim: false, sprint: false, avatarClock: 0,
    killStreak: 0, ammo: 0, reserve: 0, reloadFor: 0, equipFor: 0, respawnFor: 0, hudClock: 0, elapsed: 0,
    xKick: 0, yKick: 0, aimWobble: 0, burst: 0, lanPendingShots: [], lanPendingFinishers: [],
    aiming: 0, stepDist: 0, sniperCooldown: 0, rezoom: false, aimTap: false, lanEquipFromScope: false,
    trigger: false, fireTap: false, aimMouse: false, heavyTap: false, jumpTap: false, emptyHeld: false, lanReload: false,
    mouseX: 0, mouseY: 0, lastVideoLook: -Infinity, lanProbe: null,
    verifyMode: false, benchMode: false, lanProbeMode: false, parity: false,
    activeMode: null, syncModeHud: noop};
  lanLoop.runInNewContext(game);
  game.lanFootsteps = createLanFootsteps(game.enemyStep);
  return game;
}

test('LAN HUD uses remaining sniper cooldown and stays at zero across idle syncs', () => {
  const game = lanGame({snapshot: () => ({})}, {});
  for (const [elapsed, cooldown] of [[1, .94], [1.1, .84], [2, 0], [3, -1], [4, 0]]) {
    game.elapsed = elapsed;
    game.syncLanWeapon({weapon: 'rifle', loadout: {rifle: {ammo: 30, reserve: 120}, sniper: {cooldown}},
      reloadFor: 0, equipFor: 0});
    assert.equal(game.sniperCooldown, Math.max(0, cooldown));
  }
});

function stagedGame() {
  const bounds = {minX: -20, maxX: 20, minZ: -20, maxZ: 20};
  const spawn = {x: 0, z: 0, yaw: 0};
  const world = {bounds, blocks: [], spawnPoints: [spawn, {...spawn, z: -8}], ...collisionWorld([], bounds)};
  const match = createMatch(world, {players: [{id: 'host'}, {id: 'self'}], initialSpawns: [spawn]});
  const predictor = createLanPredictor(world), resets = [], corrections = [], sent = [];
  const snapshot = tick => ({...match.snapshot(), matchId: 'test', tick});
  const game = lanGame({snapshot, enqueue: input => sent.push(input)}, {
    ...predictor,
    reset(self) { resets.push(self.z); predictor.reset(self); },
    reconcile(self) { const delta = predictor.reconcile(self); corrections.push(delta.dz); return delta; },
  });
  game.camera = {position: new Vector3(1, 2, 3), rotation: new Vector3(), fov: 65, updateProjectionMatrix: () => {}};
  game.eyeHeight = () => 1.6;
  game.ui.screen = game.ui.notice = game.audio.spawn = game.syncHud = () => {};
  game.mode = 'start';
  game.modeMapWork = game.modeHost = null;
  game.applyLanState(game.session.latest);
  return {match, snapshot, predictor, game, sent, resets, corrections};
}

test('staged entry resets at the chosen spawn without reconciling the placeholder', () => {
  const {match, snapshot, predictor, game, sent, resets, corrections} = stagedGame();
  assert.equal(game.lanSelf.staged, true);
  assert.equal(game.lanSelf.z, 0);
  game.mode = 'playing';
  game.sendLanInput(true);
  assert.equal(match.input('host', sent[0]), true);
  assert.equal(match.input('self', sent[0]), true);
  match.step(SUBSTEP);
  game.previousSlot = 'pistol';
  game.applyLanState(snapshot(1));
  assert.equal(game.previousSlot, 'knife');
  assert.equal(game.lanSelf.z, -8);
  assert.deepEqual(corrections, []);
  assert.deepEqual(resets, [-8]);
  assert.equal(predictor.sample(0).z, -8);
  assert.equal(game.player.z, -8);
  game.keys.add('forward');
  game.sendLanInput(true);
  assert.ok(predictor.sample(1).z < -8);
  assert.equal(match.input('self', sent[1]), true);
  match.step(SUBSTEP);
  game.applyLanState(snapshot(2));
  assert.deepEqual(corrections, [0]);
});

test('staged frames send active controls without predicted movement or local fire', () => {
  const {game, sent, snapshot, resets} = stagedGame();
  const shots = [];
  game.kickCamera = () => shots.push('kick');
  game.lanShots.predict = () => shots.push('fire');
  game.mode = 'playing';
  game.keys.add('forward');
  game.fireTap = true;
  game.session.latest = snapshot(1);
  game.lanSimulation(SUBSTEP, SUBSTEP);
  assert.ok(sent[0].active && sent[0].forward && sent[0].fire);
  assert.equal(sent[0].weaponStyle, 'tactical');
  assert.deepEqual(shots, []);
  assert.equal(game.lanPoseStep, 0);
  assert.deepEqual(resets, []);
});

test('LAN pistol keeps a quick tap until sent without turning held fire into repeated taps', () => {
  const {game, sent} = stagedGame();
  game.lanWeapon = 'pistol';
  game.aimMouse = game.fireTap = true;
  const send = game.session.sendInput;
  game.session.sendInput = () => false;
  game.sendLanInput(true);
  assert.equal(game.fireTap, true);
  game.session.sendInput = send;
  game.sendLanInput(true);
  assert.equal(game.fireTap, false);
  game.trigger = true;
  game.sendLanInput(true);
  assert.deepEqual(sent.map(c => [c.weapon, c.weaponStyle, c.fireTap, c.aim, c.aimTap]), [
    ['pistol', 'luminous', true, true, undefined], ['pistol', 'luminous', false, true, undefined],
  ]);
});

test('host and friend wait through full-rate entry before sending even the first LAN input', async () => {
  for (const host of [true, false]) {
    const {game, sent} = stagedGame();
    const commands = [], draws = [];
    game.session.view = {host};
    game.session.room.paused = host;
    game.session.resume = () => commands.push('resume');
    Object.assign(game, {pending: 'new', ramp: null, stepped: false, performance: {now: () => 0},
      root: {querySelector: () => ({})}, measureFrames: false, then: 0, lastDraw: 0,
      render: () => draws.push(game.mode), sun: {shadow: {}}});
    const start = main.indexOf('  function beginEntry(');
    assert.ok(start >= 0, 'missing entry ramp');
    new Script(main.slice(start, main.indexOf('  function enterPlay(', start))).runInNewContext(game);
    const ready = game.beginEntry('new');
    game.drawEntry(7);
    game.inputsOff(); // blur during ramp
    game.drawEntry(67);
    assert.deepEqual(draws, ['start', 'start']);
    assert.deepEqual(sent, []);
    assert.deepEqual(commands, []);
    assert.deepEqual(game.camera.position.toArray(), [1, 2, 3]);
    game.drawEntry(105);
    await ready;
    assert.deepEqual(commands, host ? ['resume'] : []);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].active);
  }
});

test('entering a staged match keeps the menu camera and HUD until activation', () => {
  const {game, sent, match, snapshot} = stagedGame();
  const presented = [];
  game.pending = 'new';
  game.poseCamera = () => presented.push(game.player.z);
  game.syncHud = () => presented.push('hud');
  game.ui.screen = mode => presented.push(mode);
  game.audio.spawn = () => presented.push('spawn');
  game.enterPlay('new');
  game.lanSimulation(SUBSTEP, SUBSTEP);
  assert.deepEqual(presented, []);
  assert.deepEqual(game.camera.position.toArray(), [1, 2, 3]);
  assert.equal(sent[0].active, true);
  assert.equal(match.input('host', sent[0]), true);
  assert.equal(match.input('self', sent[0]), true);
  match.step(SUBSTEP);
  game.session.latest = snapshot(1);
  game.lanSimulation(SUBSTEP, SUBSTEP);
  assert.deepEqual(presented, ['playing', 'hud', 'spawn', -8]);
});

test('remote timeline preserves protected shots without flesh impacts or hurt', () => {
  const {game} = stagedGame();
  const impacts = [], released = [], reports=[], walls=[];
  game.mode='playing';
  game.audio.enemyShot=(distance,pan,weapon,path)=>reports.push([weapon,path.id]);
  game.audio.impact=(path,weapon)=>walls.push([path.surface,weapon]);
  const shot = {tick: 2, shooter: 'host', from: [0, 1, 0], to: [0, 1, -8], weapon: 'rifle', hit: 'peer'};
  for (const [eventIndex, fields] of [{protected: true}, {protected: true, hit: 'self'},
    {}, {hit: null, wall: [0, 0, 1]}].entries()) {
    game.lanShotTimeline.receive({...shot, eventIndex, ...fields});
  }
  game.session.sampleRemote = () => ({players: [], tick: 2});
  game.remote.update = (peers, self, dt, shots) => released.push(...shots);
  game.remote.muzzle = () => null;
  game.start = new Vector3();
  game.lanFrom = new Vector3();
  game.lanTo = new Vector3();
  game.side = new Vector3();
  game.fx.tracer = () => {};
  game.fx.impact = (at, normal, flesh) => impacts.push(flesh);
  game.lanSimulation(SUBSTEP, SUBSTEP);
  assert.equal(released.length, 4);
  assert.deepEqual(impacts, [true, false]);
  assert.deepEqual(reports,Array(4).fill(['rifle','host']));
  assert.deepEqual(walls,[['stone','rifle']]);
});

for (const id of GATE_MAPS) test(`${id}: LAN render frames accumulate input at 60 Hz and cap a stalled frame at six substeps`, async () => {
  const {world, spawn} = await predictionWorld(id);
  const server = referenceServer(world, spawn), predictor = createLanPredictor(world);
  let alpha;
  const game = lanGame(server, {...predictor, sample(fraction) {
    alpha = fraction;
    return predictor.sample(fraction);
  }});
  game.lanSimulation(SUBSTEP, .75*SUBSTEP);
  assert.equal(server.depth, 0);
  near(alpha, .75);
  game.lanSimulation(SUBSTEP, .5*SUBSTEP);
  assert.equal(server.depth, 1);
  near(alpha, .25);
  server.step(0);
  game.lanSimulation(SUBSTEP, 10*SUBSTEP);
  assert.equal(server.depth, 6);
  assert.equal(server.overflows, 0);
  near(alpha, 0);
});

for (const id of GATE_MAPS) test(`${id}: a sent neutral pause frame predicts and reconciles within 1 mm when movement resumes two slices later`, async () => {
  const {world, spawn} = await predictionWorld(id);
  const server = referenceServer(world, spawn), predictor = createLanPredictor(world);
  const corrections = [];
  const game = lanGame(server, {...predictor, reconcile(self) {
    const correction = predictor.reconcile(self);
    corrections.push(distance(correction));
    return correction;
  }});
  game.applyLanState(game.session.latest);
  game.keys.add('forward');
  // Start with a two-frame lead so the paused slice can drain the existing queue.
  game.sendLanInput(true);
  game.sendLanInput(true);
  for (let slice = 0; slice < 10; slice++) {
    if (slice === 4) { game.mode = 'pause'; game.inputsOff(); }
    if (slice === 6) { game.mode = 'playing'; game.keys.add('forward'); }
    if (game.mode === 'playing') game.sendLanInput(true);
    server.step(slice);
    game.applyLanState(server.snapshot(slice));
  }
  assert.equal(server.holds, 0);
  assert.equal(corrections.length, 10);
  assert.ok(corrections.every(error => error < .001), `corrections in meters: ${corrections}`);
});

test('old snapshots keep the local pose authoritative and extrapolate missing velocities as zero', () => {
  const sent = [], legacy = ({ack, vx, vy, vz, ...pose}) => pose;
  const peer = legacy(moving(4));
  const snapshot = (tick, x) => ({...state(tick, [
    legacy(moving(x, {id: 'self', grounded: true, weapon: 'rifle'})), peer,
  ], 'test'), time: 60});
  const fail = () => assert.fail('legacy snapshots must bypass prediction');
  const game = lanGame({snapshot: () => snapshot(0, 1), enqueue: input => sent.push(input)},
    {reset: fail, advance: fail, reconcile: fail, sample: fail});
  const buffer = createSnapshotBuffer({delayMs: 0});
  for (const [tick, x] of [1, 1.2, 1.5].entries()) {
    game.session.latest = snapshot(tick, x);
    buffer.push(game.session.latest, tick*tickMs);
    game.lanSimulation(SUBSTEP, 2*SUBSTEP);
    assert.deepEqual([game.player.x, game.player.y, game.player.z], [x, 0, 0]);
    assert.ok([game.player.crouch, game.moveX, game.moveZ].every(Number.isFinite));
  }
  assert.deepEqual(sent.map(control => control.seq), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(buffer.sample(5*tickMs).players.find(p => p.id === 'peer'), peer);
});

const moving = (x, fields) => ({id: 'peer', x, y: 0, z: 0, vx: 5, vy: 0, vz: 0, yaw: 0,
  pitch: 0, crouch: 0, alive: true, deaths: 0, ...fields});
const state = (tick, players, matchId = 'a') => ({tick, matchId, players});

test('144 Hz playback stays smooth for five seconds of jittered 30 Hz snapshots', () => {
  const buffer = createSnapshotBuffer(), rng = random(81), points = [];
  let tick = 0, receivedAt = 100+24*rng()-12;
  for (let frame = 0; frame <= 5*144; frame++) {
    const now = 500+frame*1000/144;
    while (receivedAt <= now) {
      buffer.push(state(tick, [moving(5*tick*tickMs/1000)]), receivedAt);
      receivedAt = 100+(++tick)*tickMs+24*rng()-12;
    }
    points.push(buffer.sample(now).players[0].x);
  }
  const mean = (points.at(-1)-points[0])/(points.length-1);
  for (let i = 1; i < points.length; i++) {
    const step = points[i]-points[i-1];
    assert.ok(step > 0 && Math.abs(step-mean) < .15*mean, `frame ${i}: ${step} vs ${mean}`);
  }
});

test('144 Hz playback recovers within half a second of a one-second host stall', () => {
  const buffer = createSnapshotBuffer(), arrival = tick => 100+tick*tickMs+(tick >= 30 ? 1000 : 0);
  let tick = 0, previous;
  for (let frame = 0; frame < 3.6*144; frame++) {
    const now = 500+frame*1000/144;
    while (arrival(tick) <= now) {
      buffer.push(state(tick, [moving(tick*tickMs*.005)]), arrival(tick));
      tick++;
    }
    const [{x}] = buffer.sample(now).players;
    if (now >= arrival(30)+500) assert.ok(x > previous, `held frame at ${now} ms`);
    previous = x;
  }
});

test('clock slews when the least-delayed arrival expires', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 100});
  let tick = 1, lastX;
  buffer.push(state(0, [moving(0)]), 0);
  for (let now = 100; now <= 2400; now += 10) {
    while (now >= tick*40+28) {
      buffer.push(state(tick, [moving(tick*.2)]), tick*40+28);
      tick++;
    }
    const [{x}] = buffer.sample(now).players;
    if (now === 1900 || now === 2400) near(x, (now-100-(now === 2400 ? 28 : 0))*.005);
    if (lastX !== undefined) assert.ok(Math.abs(x-lastX-.05) <= .005000001);
    lastX = x;
  }
});

test('interpolation uses the short yaw arc and switches staged, life and warp transitions at the newer tick', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 0});
  const respawn = moving(1, {id: 'respawn', alive: false}), died = moving(1, {id: 'died'}),
    missedDeath = moving(1, {id: 'missed-death'}), warp = moving(1, {id: 'warp'}), joined = moving(5, {id: 'joined'}),
    staged = moving(1, {id: 'staged', staged: true});
  const changed = [{...respawn, x: 2, alive: true}, {...died, x: 2, alive: false},
    {...missedDeath, x: 2, deaths: 1}, {...warp, x: 30}, moving(2, {id: 'staged'})];
  buffer.push({...state(0, [moving(0, {yaw: Math.PI-.1, hp: 100}), moving(1, {id: 'left'}),
    respawn, died, missedDeath, warp, staged]), clock: 1}, 0);
  buffer.push({...state(1, [moving(2, {yaw: -Math.PI+.1, y: 1, z: 1, pitch: .4, crouch: .8, hp: 60}),
    joined, ...changed]), clock: 1.04}, 40);
  const [peer, ...rest] = buffer.sample(20).players;
  near(peer.yaw, Math.PI);
  assert.deepEqual([peer.x, peer.y, peer.z, peer.pitch, peer.crouch, peer.hp], [1, .5, .5, .2, .4, 60]);
  assert.deepEqual(rest, [joined, respawn, died, missedDeath, warp, staged]);
  const lastOld = buffer.sample(39.999), firstNew = buffer.sample(40);
  assert.ok(lastOld.clock < 1.04);
  assert.deepEqual(lastOld.players.slice(2), [respawn, died, missedDeath, warp, staged]);
  assert.equal(firstNew.clock, 1.04);
  assert.deepEqual(firstNew.players.slice(2), changed);
});

test('snapshot buffer discards stale ticks, caps extrapolation and resets for a new match', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 0, capacity: 2});
  assert.deepEqual(buffer.sample(0), {players: [], clock: undefined, tick: -Infinity, mode: 'starved'});
  buffer.push(state(4, [moving(10)]), 160);
  buffer.push(state(5, [moving(11)]), 200);
  buffer.push(state(6, [moving(12, {vy: 2, vz: -3})]), 240);
  buffer.push(state(5, [moving(99)]), 250);
  buffer.push(state(6, [moving(99)]), 260);
  assert.equal(buffer.sample(160).players[0].x, 11);
  assert.equal(buffer.sample(160).tick, 5);
  near(buffer.sample(260).players[0].x, 12.1);
  assert.equal(buffer.sample(260).mode, 'extrap');
  const [held] = buffer.sample(280).players;
  near(held.x, 12.2);
  near(held.y, .08);
  near(held.z, -.12);
  assert.deepEqual(buffer.sample(1000).players, [held]);
  assert.equal(buffer.sample(1000).mode, 'starved');
  assert.equal(buffer.sample(1000).tick, 7);
  buffer.push(state(0, [moving(-10)], 'b'), 1001);
  assert.equal(buffer.sample(1001).players[0].x, -10);
  near(buffer.sample(1021).players[0].x, -9.9);
});

test('view clock follows the delayed pose, including clamping and bounded extrapolation', () => {
  const buffer = createSnapshotBuffer({tickMs: 40, delayMs: 80});
  const push = (tick, clock) => buffer.push({...state(tick, [moving(tick*.2)]), clock}, 100+tick*40);
  push(0, 12);
  push(2, 12.08);
  near(buffer.sample(150).clock, 12);
  const middle = buffer.sample(220);
  near(middle.clock, 12.04);
  near(middle.players[0].x, .2);
  near(buffer.sample(280).clock, 12.1);
  near(buffer.sample(400).clock, 12.12);
  buffer.push(state(0, [moving(0)], 'b'), 500);
  assert.equal(buffer.sample(500).clock, undefined);
  buffer.push({...state(1, [moving(.2)], 'b'), clock: 1.04}, 540);
  assert.equal(buffer.sample(600).clock, undefined);
  near(buffer.sample(620).clock, 1.04);
});

function loopbackGame() {
  const world = {blocks: [], bounds: {minX: -20, maxX: 20, minZ: -20, maxZ: 20}};
  const server = referenceServer(world, {x: 0, z: 0, yaw: 0});
  const predictor = createLanPredictor(world);
  const game = lanGame(server, predictor);
  game.session.view = {host: true};
  return {game, server, predictor};
}

test('LAN and streamed clients hear the same peer, landing, shots and local travel without render dependencies', () => {
  function run(video) {
    const {game, server} = loopbackGame();
    game.session.video = video;
    game.session.view.host = false;
    game.map.groundSurface='wet';
    if(video)game.remote=null;
    else game.remote.muzzle=()=>null;
    game.lanFrom=new Vector3();
    game.lanTo=new Vector3();
    game.start=new Vector3();
    game.fx=null;
    const heard=[];
    game.audio.step=(_pace,surface,contact)=>heard.push(['self',surface,contact]);
    game.audio.enemyStep=(_d,pan,_speed,p)=>heard.push([p.id,p.surface,p.contact,Math.sign(pan)]);
    game.audio.enemyShot=(_d,pan,weapon,p)=>heard.push([p.id,weapon,Math.sign(pan)]);
    game.keys.add('forward');
    const other={id:'guest',x:3,y:0,z:-2,alive:true,grounded:true,vy:0,deaths:0,crouch:0};
    game.session.sampleRemote=()=>({players:[other],tick:game.session.latest.tick});
    for(let i=0;i<65;i++){
      if(i<25)other.x+=.08;
      if(i===5)game.lanShotTimeline.receive({tick:5,eventIndex:1,shooter:other.id,shooterDeaths:0,
        weapon:'rifle',from:[other.x,1.6,-2],to:[0,1.6,0]});
      if(i===28)Object.assign(other,{grounded:false,y:.08,vy:-4});
      if(i===29)Object.assign(other,{grounded:true,y:0,vy:0});
      if(i===31)game.jumpTap=true;
      game.session.latest=server.snapshot(i);
      game.lanSimulation(SUBSTEP,SUBSTEP);
      server.step(i);
    }
    return heard;
  }
  const events=run(false);
  assert.deepEqual(run(true),events);
  assert.deepEqual(events.filter(e=>e[0]==='guest'),[
    ['guest','rifle',1],['guest','wet',undefined,1],['guest','wet','land',1],
  ]);
  assert.deepEqual(events.filter(e=>e[0]==='self'),[['self','wet',undefined],['self','wet','jump']]);
});

test('streaming previews a turn before the tick and consumes all mouse motion exactly once', () => {
  const {game, server} = loopbackGame();
  const looks = [];
  game.session.video = true;
  game.session.view.host = false;
  game.session.room.hostId = 'owner';
  game.session.signal = (to,kind,look) => looks.push({to,kind,...look});
  game.applyLanState(game.session.latest);
  let now = 100;
  game.performance = {now: () => now};
  game.moveMouse(80,-20);
  assert.deepEqual(looks, [{to:'owner',kind:'look',yaw:-80*CS_RADIANS_PER_COUNT,pitch:20*CS_RADIANS_PER_COUNT}]);
  assert.equal(server.depth, 0);
  near(game.player.yaw, 0);
  for (let i=0; i<5; i++) { now++; game.moveMouse(-5,1); }
  assert.equal(looks.length, 1);
  now+=4;
  game.moveMouse(-100,20);
  assert.equal(looks.length, 2);
  near(looks[1].yaw, 45*CS_RADIANS_PER_COUNT);
  game.lanSimulation(SUBSTEP, SUBSTEP);
  assert.equal(server.depth, 1);
  near(game.player.yaw, looks[1].yaw);
  near(game.player.pitch, looks[1].pitch);
  assert.equal(game.mouseX, 0);
  now+=20;
  game.session.video = false;
  game.moveMouse(9,1);
  assert.equal(looks.length, 2);
});

test('loopback host renders movement on the first frame at every send phase without spending an input', () => {
  for (let phase = 0; phase < 16; phase++) {
    const {game, server, predictor} = loopbackGame();
    game.applyLanState(game.session.latest);
    game.keys.add('forward');
    game.lanStepTime = phase / 1000;
    game.lanSimulation(1/144, 1/144);
    assert.ok(game.player.z < -1e-5, 'phase ' + phase);
    assert.equal(server.depth, Number(phase/1000 + 1/144 >= SUBSTEP));
    if (!server.depth) near(predictor.sample(1).z, 0);
  }
});

test('loopback host does not queue duplicate idle controls after a 46 ms frame, but sends a fire edge immediately', () => {
  const {game, server} = loopbackGame();
  game.lanSimulation(.046, .046);
  assert.equal(server.depth, 1);
  game.fireTap = true;
  game.lanSimulation(.007, .007);
  assert.equal(server.depth, 2);
});

test('a late idle ACK leaves room for the next loopback press', () => {
  const {game, server} = loopbackGame();
  game.lanSimulation(SUBSTEP, SUBSTEP);
  game.lanSimulation(.014, .014);
  server.step(0);
  game.session.latest = server.snapshot(1);
  game.lanSimulation(.007, .007);
  assert.equal(server.depth, 0);
  game.fireTap = true;
  game.lanSimulation(.007, .007);
  assert.equal(server.depth, 1);
});

test('loopback movement splits the prediction lead across adjacent steps, including borrowed and acknowledged ones', () => {
  const {server, predictor} = loopbackGame();
  predictor.reset(server.snapshot(0).players[0]);
  const walk = {...idle, forward: true, yaw: 0, pitch: 0, weapon: 'rifle'};
  for (let seq = 1; seq <= 18; seq++) {
    const start = predictor.sample(1).z;
    const half = predictor.sample(.5, walk).z;
    const end = predictor.sample(1, walk).z;
    predictor.advance(walk, seq);
    near(end, (start + predictor.sample(1).z)/2);
    near(end, predictor.sample(0, walk).z);
    near(half, predictor.sample(-.5, walk).z);
    server.enqueue({...walk, seq});
    server.step(seq);
    predictor.reconcile(server.snapshot(seq).players[0]);
    near(half, predictor.sample(-.5, walk).z);
  }
});

test('released controls still advance the loopback camera while braking with an ACK pending', () => {
  const {game, server} = loopbackGame();
  game.keys.add('forward');
  game.lanSimulation(SUBSTEP, SUBSTEP);
  server.step(0);
  game.session.latest = server.snapshot(1);
  game.keys.clear();
  game.lanSimulation(SUBSTEP, SUBSTEP);
  game.lanSimulation(.010, .010);
  const z = game.player.z;
  game.lanSimulation(.005, .005);
  assert.ok(game.player.z < z);
});
