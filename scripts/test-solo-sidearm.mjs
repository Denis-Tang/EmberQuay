import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {PerspectiveCamera, Vector3} from 'three';
import {LAN_WEAPONS} from '../src/lan-movement.js';
import {gunDamage, newLanLoadout, shotBloom} from '../src/lan-weapon.js';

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
    ui:{completeOnboardingStep:noop}, applyMouseLook:()=>({yawDelta:0,lookX:0,lookY:0}),
    mouseScale:()=>1, clamp:x=>x, move:noop, poseCamera:noop, decayRecoil:noop,
    localGunEffects:noop, kickCamera:noop, lanProbe:null, parity:false, measureFrames:false, frameOnFire:false,
    mouseX:0, mouseY:0, moveX:0, moveZ:0, grounded:true, shield:0, sprint:false, sniperCooldown:0,
    aim:false, rezoom:false, aimTap:false, aimMouse:false, trigger:false, fireTap:false, heavyTap:false,
    emptyHeld:false, confirmedUntil:0, equipFor:0, reloadFor:0, shotCool:0, slashContact:0, burst:0, lastHitWeapon:null,
  };
  runInNewContext(`'use strict';\n` + [section('const DRAW_TIME=', 'const KNIFE_REACH='),
    main.match(/  const rifleAim=.*;/)[0], section('  function weaponSlot(', "  surface.addEventListener('wheel'"),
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
