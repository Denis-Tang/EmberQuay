import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Scene} from 'three';
import {createBots} from '../src/bots.js';
import {collisionWorld} from '../src/world-kit.js';
import {BODY_RADIUS, bodyHeight, eyeHeight, playerFits, stepPlayer} from '../src/player-collision.js';

const rates = [30, 60, 144];
const bounds = {minX:-40, maxX:40, minZ:-34, maxZ:34};
const box = (minX, maxX, minZ, maxZ, top, bottom=0) => ({minX,maxX,minZ,maxZ,top,bottom});
const world = (...blocks) => ({bounds,blocks});
const body = (x, y, z, extra={}) => ({x,y,z,vx:0,vy:0,vz:0,crouch:0,grounded:y===0,...extra});
// Authored one-crate stack at (-28.63, 1.83), including its rotated footprint.
const actualCrate = box(-29.426031365203105,-27.833968634796893,1.1930788783093376,2.4669211216906626,.8);
const crate = box(0,1.4,0,.94,.8);

function tick(map, p, fps, seconds, drive, crouch=false) {
  for (let i = 0; i < Math.round(seconds*fps); i++) {
    drive?.(p);
    stepPlayer(map,p,1/fps,crouch);
    assert.ok(playerFits(map,p.x,p.y,p.z,p.crouch), `hull overlaps at ${fps} FPS: ${JSON.stringify(p)}`);
  }
}

for (const fps of rates) {
  test(`${fps} FPS: land with center outside a crate, then walk off without sticking`, () => {
    const map = world(actualCrate);
    const p = body(actualCrate.maxX+.22,.83,1.83,{vy:-2});
    tick(map,p,fps,.25);
    assert.equal(p.y,actualCrate.top);
    assert.equal(p.grounded,true);
    tick(map,p,fps,.55,p=>{p.vx=2;});
    assert.ok(p.x>actualCrate.maxX+1);
    assert.equal(p.y,0);
  });

  test(`${fps} FPS: diagonal jump catches the top; walking into the side only slides`, () => {
    const map = world(crate);
    const p = body(-.48,0,-.24,{vy:5.51,grounded:false});
    let landed = false;
    for (let i = 0; i < Math.round(fps*.64); i++) {
      tick(map,p,fps,1/fps,p=>{p.vx=4.6;p.vz=2.6;});
      if (p.grounded && p.y===crate.top) landed = true;
    }
    assert.ok(landed,`never stood on the crate: ${JSON.stringify(p)}`);
    const sliding = body(-BODY_RADIUS,0,.12);
    tick(map,sliding,fps,.23,p=>{p.vx=2;p.vz=2;});
    assert.ok(Math.abs(sliding.x+BODY_RADIUS)<1e-6);
    assert.ok(sliding.z>.5);
    tick(map,sliding,fps,.55,p=>{p.vx=2;p.vz=2;});
    assert.ok(sliding.z>crate.maxZ+BODY_RADIUS && sliding.x>0,'rounded corner lets the player slide out');
  });

  test(`${fps} FPS: low roof blocks standing, clips jump and permits crouch passage`, () => {
    const roof = box(0,1.8,-1,1,1.7,1.34), map = world(roof);
    const p = body(-.7,0,0);
    tick(map,p,fps,.5,p=>{p.vx=2;});
    assert.ok(Math.abs(p.x+BODY_RADIUS)<1e-6);
    tick(map,p,fps,.58,p=>{p.vx=2;},true);
    assert.equal(p.crouch,1);
    assert.ok(p.x>.6 && p.x<1.5);
    assert.ok(eyeHeight(p.crouch)<eyeHeight()-.55);
    assert.ok(bodyHeight(p.crouch)<roof.bottom);
    tick(map,p,fps,.18);
    assert.equal(p.crouch,1,'releasing the key under the roof cannot raise the hull');
    p.vy=5.51;p.grounded=false;
    tick(map,p,fps,.12);
    assert.ok(p.vy<=0 && p.y<.19,'head contact ends vertical ascent');
    tick(map,p,fps,.90,p=>{p.vx=2;});
    assert.ok(p.x>roof.maxX+BODY_RADIUS);
    assert.equal(p.crouch,0);
  });

  test(`${fps} FPS: take the highest contact on overlapping and raised boxes`, () => {
    const base = box(-1,1,-1,1,.52), raised = box(.1,1.6,-1,1,.89,.48), map = world(base,raised);
    const p = body(.04,1.21,0,{vy:-4});
    tick(map,p,fps,.24);
    assert.equal(p.y,raised.top);
    tick(map,p,fps,.45,p=>{p.vx=-2;});
    assert.equal(p.y,base.top);
    assert.equal(p.grounded,true);
  });
}

test('an initially embedded crate-edge hull separates locally and keeps its outward movement', () => {
  const map = world(actualCrate), p = body(actualCrate.maxX+.22,.35,1.83,{vx:1});
  const before = p.x;
  assert.equal(playerFits(map,p.x,p.y,p.z),false);
  tick(map,p,60,1/60);
  assert.ok(p.x-before>.09 && p.x-before<.12);
  assert.ok(p.y<.35, 'do not teleport the player up to the top of the crate');
  tick(map,p,60,.5);
  assert.equal(p.y,0);
});

test('an initially trapped standing hull gets shorter instead of moving through the roof', () => {
  const map = world(box(-1,1,-1,1,2,1.4)), p = body(0,0,0);
  assert.equal(playerFits(map,p.x,p.y,p.z),false);
  tick(map,p,60,.25);
  assert.deepEqual([p.x,p.y,p.z,p.crouch],[0,0,0,1]);
});

test('two adjacent contacts do not squeeze the hull through a wall', () => {
  const map = world(box(-1,0,-1,1,2),box(.3163,1.5,0,.15,.574));
  const p = body(BODY_RADIUS,.574,-.35,{vy:-2});
  tick(map,p,30,.16,p=>{p.vx=-1.9;p.vz=.83;});
  assert.ok(p.x>=BODY_RADIUS-1e-8 && p.z<-.30);
  tick(map,p,30,.19,p=>{p.vx=0;p.vz=-2;});
  assert.ok(p.z<-.6,'reversing along the edge remains possible');
});

test('a 120 ms hitch cannot tunnel through a thin wall or drop through a platform', () => {
  const thin = box(0,.015,-1,1,2), map = world(thin);
  const p = body(-.45,0,0,{vx:18});
  stepPlayer(map,p,.12,false);
  assert.ok(Math.abs(p.x+BODY_RADIUS)<1e-6);
  assert.equal(p.vx,0);
  const platform = box(-1,1,-1,1,.81,.8), platformMap = world(platform);
  const fall = body(0,1,0,{vy:-22});
  stepPlayer(platformMap,fall,.12,false);
  assert.equal(fall.y,platform.top);
  assert.equal(fall.grounded,true);
});

test('AI sees and hits the crouched body under low cover, not the old standing target height', () => {
  const map = world(box(-1,1,4.9,7,2.2,1.24));
  map.bounds = {minX:-10,maxX:10,minZ:-10,maxZ:10};
  Object.assign(map,collisionWorld(map.blocks,map.bounds),{spawnPoints:[{x:0,z:0,yaw:0}]});
  function shootAt(crouch) {
    const player = {id:'player',alive:true,x:0,y:0,z:6,crouch};
    const shots = [];
    const bots = createBots({scene:new Scene(),map,count:1,onShot:shot=>shots.push(shot)});
    try {
      for(let i=0;i<240;i++)bots.update(1/120,player);
      return shots.filter(shot=>shot.hit && shot.target===player);
    } finally { bots.dispose(); }
  }
  assert.equal(shootAt(0).length,0);
  const crouchHits = shootAt(1);
  assert.ok(crouchHits.length>=1);
  assert.ok(crouchHits.every(({to})=>to.y<bodyHeight(1)));
});
