import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadLanLayout} from '../src/lan-layout.js';
import {moveActor, JUMP} from '../src/lan-movement.js';
import {BODY_RADIUS, JUMP_SPEED, playerFits, stepPlayer} from '../src/player-collision.js';

// Run with npm run test:jump. Fixed input times and real collision layouts only.
const flat = {bounds:{minX:-10,maxX:10,minZ:-10,maxZ:10}, blocks:[]};
const crate = top => ({...flat, blocks:[{minX:-2,maxX:2,minZ:-4,maxZ:0,bottom:0,top}]});
const always = () => true, never = () => false, delayed = t => t >= .15;

function jump(world, fps, crouch, x=0, edge=0, forward=true) {
  const p = {x,y:0,z:edge+BODY_RADIUS,vx:0,vy:0,vz:0,yaw:0,crouch:0,grounded:true};
  let peak = 0;
  for (let i=0; i<fps; i++) {
    moveActor(world,p,1/fps,{forward:forward && i/fps < .55,crouch:crouch(i/fps)},i===0 ? JUMP : 0);
    assert.ok(playerFits(world,p.x,p.y,p.z,p.crouch), JSON.stringify(p));
    peak = Math.max(peak,p.y);
  }
  assert.ok(p.grounded);
  return {peak,y:p.y,crouch:p.crouch};
}

for (const fps of [30,60,120,144]) {
  test(`${fps} Hz ordinary jump and foot lift limits`, () => {
    assert.ok(Math.abs(jump(flat,fps,never).peak-.888)<.003);
    assert.ok(Math.abs(jump(flat,fps,delayed).peak-1.338)<.003);
    assert.equal(jump(crate(.8),fps,never).y,.8);
    assert.equal(jump(crate(1.26),fps,never).y,0);
    for (const input of [always,delayed]) {
      assert.equal(jump(crate(1.26),fps,input).y,1.26);
      assert.equal(jump(crate(1.48),fps,input).y,0);
    }
    const released = jump(crate(1.26),fps,t=>t>=.1 && t<.32);
    assert.equal(released.y,1.26);
    assert.equal(released.crouch,0);
    assert.ok(jump(flat,fps,t=>Math.floor(t*12)%2===0).peak<=1.338);
  });
}

// Approach the south face of an authored collider from rest.
for (const [id,x,edge,top] of [
  ['arcade',4.3,13.8,1.26], ['cyber',-19.8,4.7,1.18], ['harbor',9.8,-5.52,.98],
  ['ridge',-5.2,-4.9,1.24], ['ruins',-4.4,-10.7,1.22], ['garden',4.4,18.8,1.22],
]) {
  test(`${id} ground to ${top} with crouch jump only`, async () => {
    const world = await loadLanLayout(id);
    assert.ok(playerFits(world,x,0,edge+BODY_RADIUS));
    assert.equal(jump(world,60,never,x,edge).y,0);
    assert.equal(jump(world,60,delayed,x,edge).y,top);
  });
}

test('harbor cargo cart from the outer base edge', async () => {
  const world = await loadLanLayout('harbor');
  assert.equal(jump(world,60,never,-2.22,6.5).y,.67);
  assert.equal(jump(world,60,delayed,-2.22,6.5).y,1.26);
});

test('releasing under a ceiling keeps the hull clear and restores standing on landing', () => {
  const room = {...flat,blocks:[{minX:-3,maxX:3,minZ:-3,maxZ:3,bottom:2.1,top:2.2}]};
  const result = jump(room,60,t=>t<.11,0,0,false);
  assert.ok(result.peak > .9 && result.peak <= .94 + 1e-7, JSON.stringify(result));
  assert.equal(result.crouch,0);
  assert.equal(result.y,0);
});

test('fixed-step solo and LAN poses agree, including replay from mid-tuck', () => {
  const lan = {x:0,y:0,z:0,vx:0,vy:0,vz:0,yaw:0,crouch:0,grounded:true};
  const solo = {...lan,vy:JUMP_SPEED,grounded:false};
  const pose = p => [p.y,p.vy,p.crouch,p.grounded];
  let replay;
  for (let i=0; i<60; i++) {
    const crouch = i>=8 && i<22;
    stepPlayer(flat,solo,1/60,crouch);
    moveActor(flat,lan,1/60,{crouch},i===0 || i===18 ? JUMP : 0);
    assert.deepEqual(pose(lan),pose(solo));
    if (replay) {
      moveActor(flat,replay,1/60,{crouch},0);
      assert.deepEqual(pose(replay),pose(lan));
    }
    if (i===10) {
      const {x,y,z,vx,vy,vz,yaw,crouch,grounded} = lan;
      replay = {x,y,z,vx,vy,vz,yaw,crouch,grounded};
    }
  }
});

test('starting fully crouched cannot gain a second foot lift', () => {
  const p = {x:0,y:0,z:0,vx:0,vy:0,vz:0,yaw:0,crouch:1,grounded:true};
  let peak = 0;
  for (let i=0; i<60; i++) {
    moveActor(flat,p,1/60,{crouch:true},i===0 ? JUMP : 0);
    peak = Math.max(peak,p.y);
  }
  assert.ok(Math.abs(peak-.888)<.003);
});

test('arcade: service belt, crate jumps and insulator cover', async () => {
  const world = await loadLanLayout('arcade');
  for (const fps of [30,60,120,144]) {
    for (const [x,y,z,speed,tuck,top] of [
      [-15,1.4,5.9,0,Infinity,1.4],
      [-20.72,1.22,12.8,5.35,.22,2.35],
      [-10.05,1.24,-18.6,5.35,.15,2.2],
    ]) {
      const p = {x,y,z,vx:speed,vy:0,vz:0,yaw:-Math.PI/2,crouch:0,grounded:true};
      for (let i=0;i<fps;i++) {
        moveActor(world,p,1/fps,{forward:speed>0 && i/fps<.55,crouch:i/fps>=tuck},i?0:JUMP);
        if (!speed) assert.ok(p.y+1.76<=3.285001);
        assert.ok(playerFits(world,p.x,p.y,p.z,p.crouch));
      }
      assert.ok(p.grounded);
      assert.equal(p.y,top);
    }
  }
  for (const x of [-17.735,-16.8,-15.865]) {
    assert.ok(!playerFits(world,x,2.35,13.3));
    assert.ok(playerFits(world,x,3.6,13.3));
    assert.ok(Math.abs(world.raycast({x,y:3,z:12},{x:0,y:0,z:1})-.94)<.001);
  }
});
