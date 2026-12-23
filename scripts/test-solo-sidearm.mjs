import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {MathUtils, PerspectiveCamera, Vector3} from 'three';
import {LAN_WEAPONS} from '../src/lan-movement.js';
import {gunDamage, newLanLoadout, shotBloom} from '../src/lan-weapon.js';
import {DEFAULT_FOV, gameplayFov} from '../src/sniper-scope.js';

// Exercise the actual solo frame loop without a renderer, DOM input or audio device.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
function section(from, to) {
  const start = main.indexOf(from), end = main.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return main.slice(start, end);
}

test('solo pistol: click, hold, cancel reload, replace primary and return via Q', () => {
  const noop = () => {}, hits = [], sounds = [];
  const g = {
    LAN_WEAPONS, gunDamage, shotBloom, stored: newLanLoadout(), player: {alive:true, yaw:0, pitch:0, kills:0},
    weapon:'rifle', primary:'rifle', ammo:24, reserve:90, previousSlot:'knife', session:null,
    view:noop, scoped:()=>false, equipment:{select:noop, update:noop}, audio:{stopReload:noop, equip:noop, reload:noop, casing:noop, shot:k=>sounds.push(k)}, stepSurface:noop, eyeHeight:noop,
    mode:'playing', models:null, syncHud:noop, tickHud:noop, duration:300, WIN_SCORE:30, freezeBots:true,
    bots:{actors:[], trace:()=>({head:false,distance:8}), hurt:(_,n)=>{hits.push(n);}}, map:{impact:noop},
    camera:new PerspectiveCamera(), dir:new Vector3(), impactPoint:new Vector3(), fx:{update:noop},
    ui:{completeOnboardingStep:noop, settings:{sensitivity:1.5, adsSensitivity:1, fov:65}},
    applyMouseLook:()=>({yawDelta:0,lookX:0,lookY:0}),
    mouseScale:()=>1, clamp:x=>x, damp:MathUtils.damp, DEFAULT_FOV, gameplayFov,
    move:noop, poseCamera:noop, decayRecoil:noop,
    localGunEffects:noop, kickCamera:noop, lanProbe:null, parity:false, measureFrames:false, frameOnFire:false,
    mouseX:0, mouseY:0, moveX:0, moveZ:0, grounded:true, shield:0, sprint:false, sniperCooldown:0,
    aim:false, aiming:0, zoomWeapon:'rifle', lastTurnRate:0, rezoom:false, aimTap:false, aimMouse:false, trigger:false, fireTap:false, heavyTap:false,
    emptyHeld:false, confirmedUntil:0, equipFor:0, reloadFor:0, shotCool:0, slashContact:0, burst:0, lastHitWeapon:null, modeHost:null,
  };
  runInNewContext(`'use strict';\n` + [section('const DRAW_TIME=', 'const KNIFE_REACH='),
    main.match(/  const rifleAim=.*;/)[0], section('  function baseFov(', '  function mouseScale('),
    section('  function weaponSlot(', "  surface.addEventListener('wheel'"),
    section('  function beginReload(', '  function currentCrosshair('), section('  function fireModel(', '  function localGunEffects('),
    section('  function discharge(', '  function meleeContact('), section('  function simulation(', '  function animateSlash(')].join('\n'), g);
  const step = n => {for(let i=0;i<n;i++) g.simulation(.01,.01);};
  g.equip('pistol');
  g.trigger = g.fireTap = true;
  step(30);
  assert.equal(g.ammo,12,'click during draw must not queue a shot');
  g.aimMouse = g.fireTap = true;
  step(40);
  assert.equal(g.aim,true);
  assert.deepEqual(hits,[32]);
  assert.deepEqual(sounds,['pistol']);
  g.trigger = false;
  g.fireTap = true;
  step(1);
  assert.equal(g.ammo,10);
  assert.ok(g.beginReload());
  step(50);
  g.swap();
  assert.deepEqual([g.weapon,g.ammo,g.reserve,g.reloadFor],['rifle',24,90,0]);
  g.equip('sniper');
  g.swap();
  assert.deepEqual([g.weapon,g.primary,g.ammo,g.reserve],['pistol','sniper',10,48]);
  step(30);
  assert.ok(g.beginReload());
  step(111);
  assert.deepEqual([g.ammo,g.reserve],[12,46]);
  g.swap();
  assert.deepEqual([g.weapon,g.ammo,g.reserve],['sniper',5,20]);
});

test('solo sprint cancels on knife heavy stab and single-frame fireTap, and wheel scrolling does not starve on rapid ticks', async () => {
  const { MathUtils } = await import('three');
  const { JUMP_SPEED, stepPlayer } = await import('../src/player-collision.js');
  const { cycleWeapon } = await import('../src/controls.js');
  const noop = () => {}, slashes = [], shots = [], wheelListeners = [];
  const heldSet = new Set(['forward', 'sprint']);
  let now = 1000;
  const surface = { addEventListener(type, fn) { if (type === 'wheel') wheelListeners.push(fn); } };
  const g = {
    LAN_WEAPONS, gunDamage, shotBloom, stored: newLanLoadout(),
    player: { x: 0, y: 0, z: 0, alive: true, yaw: 0, pitch: 0, crouch: 0, kills: 0 },
    weapon: 'knife', primary: 'rifle', ammo: 0, reserve: 0, previousSlot: 'primary', session: null,
    view: noop, scoped: () => false, equipment: { select: noop, update: noop },
    audio: { stopReload: noop, equip: noop, reload: noop, casing: noop, shot: k => shots.push(k), slash: h => slashes.push(h) },
    stepSurface: noop, eyeHeight: noop, mode: 'playing', models: null, syncHud: noop, tickHud: noop,
    duration: 300, WIN_SCORE: 30, freezeBots: true,
    bots: { actors: [], trace: () => null, hurt: noop },
    map: { impact: noop, raycast: () => 50, blocks: [], bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 } },
    camera: new PerspectiveCamera(), dir: new Vector3(), impactPoint: new Vector3(), fx: { update: noop },
    ui: { completeOnboardingStep: noop, settings: { sensitivity: 1.5, adsSensitivity: 1, fov: 65 } },
    applyMouseLook: () => ({ yawDelta: 0, lookX: 0, lookY: 0 }),
    mouseScale: () => 1, clamp: MathUtils.clamp, damp: MathUtils.damp, DEFAULT_FOV, gameplayFov,
    poseCamera: noop, decayRecoil: noop,
    localGunEffects: noop, kickCamera: noop, lanProbe: null, parity: false, measureFrames: false, frameOnFire: false,
    held: k => heldSet.has(k), stepPlayer, JUMP_SPEED, localStep: noop, SUBSTEP: 1 / 60,
    mouseX: 0, mouseY: 0, moveX: 0, moveZ: 0, dy: 0, grounded: true, shield: 0, sprint: true, sniperCooldown: 0,
    aim: false, aiming: 0, zoomWeapon: 'knife', lastTurnRate: 0, rezoom: false, aimTap: false, aimMouse: false, trigger: false, fireTap: false, heavyTap: false,
    jumpTap: false, emptyHeld: false, confirmedUntil: 0, equipFor: 0, reloadFor: 0, shotCool: 0,
    slashContact: 0, slashDamage: 55, burst: 0, lastHitWeapon: null, lastWheel: -Infinity,
    surface, document: { pointerLockElement: surface }, performance: { now: () => now },
    cycleWeapon, knifeModel: {}, knifeVM: { heavySlash: noop, slash: noop }, modeHost: null,
  };
  const wheelEnd = main.indexOf('\n  window.addEventListener(\'keydown\'');
  runInNewContext(`'use strict';\n` + [
    section('const DRAW_TIME=', 'const KNIFE_REACH='),
    main.match(/  const rifleAim=.*;/)[0],
    section('  function baseFov(', '  function mouseScale('),
    section('  function weaponSlot(', '  window.addEventListener(\'keydown\''),
    section('  function beginReload(', '  function currentCrosshair('),
    section('  function move(', '  function cameraLook('),
    section('  function fireModel(', '  function localGunEffects('),
    section('  function discharge(', '  function meleeContact('),
    section('  function simulation(', '  function slash('),
    section('  function slash(', '  function lanControl('),
  ].join('\n'), g);
  assert.ok(wheelEnd > 0 && wheelListeners.length === 1);

  // 1. Sprinting with knife + RMB heavyTap cancels sprint and executes heavy stab.
  g.heavyTap = true;
  g.simulation(1 / 60, 1 / 60);
  assert.equal(g.sprint, false);
  assert.deepEqual(slashes, [true]);
  assert.equal(g.slashDamage, 100);

  // 2. Sprinting with pistol + quick single-frame fireTap (trigger already false) fires instead of swallowing.
  g.equip('pistol');
  g.equipFor = 0;
  g.sprint = true;
  g.trigger = false;
  g.fireTap = true;
  g.simulation(1 / 60, 1 / 60);
  assert.equal(g.sprint, false);
  assert.deepEqual(shots, ['pistol']);
  assert.equal(g.ammo, 11);

  // 3. Continuous wheel scroll ticks every 50ms must switch again once >170ms elapse since last switch.
  const scroll = () => wheelListeners[0]({ deltaY: 1, preventDefault: noop });
  g.weapon = 'rifle';
  now = 1000; scroll();
  assert.equal(g.weapon, 'pistol');
  now = 1050; scroll();
  assert.equal(g.weapon, 'pistol', 'throttled within 170ms');
  now = 1120; scroll();
  assert.equal(g.weapon, 'pistol', 'still within 170ms of 1000');
  now = 1180; scroll();
  assert.equal(g.weapon, 'knife', 'continuous scrolling must switch once 170ms passed since last switch');
});

test('solo botShot forwards lethal headshot flag to onKill', () => {
  const noop = () => {}, kills = [];
  const player = { id: 'player', x: 0, y: 0, z: 0, yaw: 0, hp: 20, alive: true, invulnerable: false };
  const g = {
    player, map: {}, seq: 0, RESPAWN_SECONDS: 2,
    shotSpatial: () => ({ distance: 5, pan: 0, routes: [{ gain: 1 }] }),
    impactSpatial: noop,
    audio: { enemyShot: noop, impact: noop, hurt: noop, death: noop, stopReload: noop },
    fx: { tracer: noop }, camera: { position: { y: 1.6 } },
    deathEyeY: 0, respawnFor: 0, reloadFor: 0, slashContact: 0, aim: false, rezoom: false, sprint: false,
    view: noop, inputsOff: noop, syncHud: noop, ui: { hurt: noop }, aimWobble: 0, clamp: x => x,
    onKill: ev => kills.push(ev), modeHost: null,
  };
  runInNewContext(`'use strict';\n` + section('  function botShot(', '  function beginReload('), g);
  g.botShot({ x: 0, z: -5, target: player, hit: true, head: true, damage: 45, from: { x: 0, y: 1.5, z: -5 }, to: { x: 0, y: 1.6, z: 0 }, actor: { id: 'bot-1', name: '岬鸦' }, wall: false });
  assert.equal(kills.length, 1);
  assert.equal(kills[0].head, true);
  assert.equal(kills[0].victim, player);
});
