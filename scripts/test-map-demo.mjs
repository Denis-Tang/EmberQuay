import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Texture,Vector3} from 'three';
import {readCollection} from '../map-demo/collection.mjs';
import {floorPlan} from '../map-demo/locator.js';
import {startPosition,move} from '../map-demo/walk-state.js';
import {coverAtlas,coverFaces} from '../src/cover-art.js';
import {loadLanLayout} from '../src/lan-layout.js';
import {eyeHeight,playerFits} from '../src/player-collision.js';
import {worldKit} from '../src/world-kit.js';
import {GATE_MAPS} from './gate-maps.mjs';
import {coverViews,gardenTour} from './cover-views.mjs';

test('garden tour frames four distinct directions and four landmarks at standing height',async()=>{
  const map=await loadLanLayout('garden');
  const views=gardenTour();
  assert.equal(views.length,8);
  assert.equal(new Set(views.map(([name])=>name)).size,8);
  const directions={north:0,south:Math.PI,east:-Math.PI/2,west:Math.PI/2};
  for (const [name,,cam] of views) {
    assert.equal(cam.y,eyeHeight(0));
    assert.ok(playerFits(map,cam.x,0,cam.z,0),name);
    if (name in directions) {
      assert.ok(Math.cos(cam.yaw-directions[name])>.97,name);
      delete directions[name];
    }
  }
  assert.deepEqual(directions,{});
});

test('wall inlays face the lane, seat their bevels in the wall and reuse one painted design',()=>{
  let painted=0;
  const k=worldKit(new Scene(),{paintTexture:(width,height,paint)=>{
    assert.deepEqual([width,height],[640,320]);
    paint(new Proxy({}, {get:()=>()=>{}}));
    return new Texture({width,height});
  }});
  const atlas=coverAtlas(k,'Test ceramics');
  const sides=[];
  coverFaces(k,[2,5,4,2,2.6],(f,width,height,long)=>{
    sides.push(long);
    assert.equal(height,2.6);
    atlas.panel(f,0,1.1,.005,width-.4,1.2,'shared',()=>painted++,{bevel:.02,mirror:!long});
  });
  assert.deepEqual(sides,[true,true,false,false]);
  assert.deepEqual(k.blocks,[]);
  assert.deepEqual(atlas.flush(),{batches:1,triangles:40});
  assert.equal(painted,1);
  const mesh=k.world.children[0];
  const {position,normal,uv}=mesh.geometry.attributes;
  assert.equal(mesh.material.transparent,false);
  assert.ok(uv.getX(0)<uv.getX(1));
  assert.ok(uv.getX(40)>uv.getX(41));
  const center=new Vector3(2,1.1,5);
  for(let i=0;i<position.count;i++){
    const p=new Vector3().fromBufferAttribute(position,i).sub(center);
    const n=new Vector3().fromBufferAttribute(normal,i);
    assert.ok(Math.abs(n.length()-1)<1e-5);
    assert.ok(Math.abs(p.x)<=2.006&&Math.abs(p.z)<=1.006);
    if(i%20<4)assert.ok(n.dot(p)>1);
    for(const value of [uv.getX(i),uv.getY(i)])assert.ok(value>0&&value<1);
  }
});

test('every comparison view belongs to a registered map and opens at a legal player position',async()=>{
  const collection=await readCollection();
  assert.deepEqual(collection.map(m=>m.id).sort(),[...GATE_MAPS].sort());
  for(const {id,views} of collection){
    const map=await loadLanLayout(id);
    assert.equal(views.length,8);
    assert.equal(new Set(views.map(v=>v.key)).size,views.length);
    assert.equal(new Set(views.map(v=>v.title)).size,views.length);
    assert.equal(new Set(views.map(v=>v.note)).size,views.length);
    assert.ok(views.every(v=>v.title&&v.note));
    assert.ok(views.slice(0,4).every(v=>v.street));
    assert.deepEqual(views.filter(v=>v.street).map(v=>v.key).sort(),coverViews(id).map(v=>v[0]).sort());
    for(const {key,camera:p,street} of views){
      assert.ok([p.x,p.y,p.z,p.pitch,p.yaw].every(Number.isFinite),id+'/'+key);
      if(street)assert.equal(p.y,eyeHeight(0));
      const body=startPosition(map,p);
      for(let i=0;i<160;i++){
        const y=move(map,body,1/60,.31,1,i>80,i===16);
        assert.ok(Number.isFinite(y));
        assert.ok(playerFits(map,body.x,body.y,body.z,body.crouch),id+'/'+key);
      }
    }
  }
});

test('locator matches ground coordinates, keeps travel under bridges and separates the four street shortcuts',async()=>{
  const bounds={minX:0,maxX:32,minZ:-8,maxZ:8};
  const box={minX:2,maxX:14,minZ:-5,maxZ:-3,bottom:0,top:4};
  const plan=floorPlan({bounds,blocks:[box,{...box,bottom:3.5},{...box,top:.8}]});
  assert.deepEqual(plan.project({x:16,z:0}),[50,50]);
  assert.deepEqual(plan.project({x:0,z:-8}),[6,28]);
  assert.equal(plan.paths.wall,plan.paths.low);
  assert.equal(plan.paths.wall.match(/M/g).length,1);
  for(const {id,views} of await readCollection()){
    const {project,paths}=floorPlan(await loadLanLayout(id));
    assert.ok(paths.wall&&paths.low);
    assert.ok(!/Infinity|NaN/.test(Object.values(paths).join('')));
    const markers=views.filter(v=>v.street).map(v=>project(v.camera));
    for(const [i,[x,y]] of markers.entries()){
      assert.ok(x>=6&&x<=94&&y>=6&&y<=94,id);
      for(const [u,v] of markers.slice(i+1))assert.ok(Math.hypot(u-x,v-y)>10,id);
    }
  }
});

test('tour movement stops at solid walls and uses the same standing, crouching and landing heights',()=>{
  const map={bounds:{minX:-5,maxX:5,minZ:-5,maxZ:5},
    blocks:[{minX:-1,maxX:1,minZ:-1,maxZ:0,top:2.45,bottom:0}]};
  const body=startPosition(map,{x:0,z:2,yaw:0,pitch:0});
  for(let i=0;i<45;i++)move(map,body,1/60,0,1,false,false);
  assert.ok(Math.abs(body.z-.31)<1e-6);
  let height=move(map,body,.05,0,0,false,true);
  assert.ok(height>eyeHeight(0));
  for(let i=0;i<30;i++)height=move(map,body,.05,0,0,true,false);
  assert.equal(height,eyeHeight(1));
  assert.ok(body.grounded);
  assert.throws(()=>startPosition(map,{x:0,z:-.5,yaw:0,pitch:0}));
});

test('substation passages, power stack steps and both levels of the turbine bridge are traversable',async()=>{
  const arcade=await loadLanLayout('arcade'), cyber=await loadLanLayout('cyber');
  function traverse(map,x,z,side,forward,peak=0){
    const body=startPosition(map,{x,z,yaw:0,pitch:0});
    let landed=0;
    for(let frame=0;frame<60*6;frame++){
      move(map,body,1/60,side,forward,false,body.grounded&&landed<peak);
      if(body.grounded)landed=Math.max(landed,body.y);
    }
    assert.ok(landed>=peak,'reachable height '+peak);
    assert.ok(body.grounded);
    return body;
  }
  assert.ok(traverse(arcade,-5,-10.7,-1,0).x<-16);
  assert.ok(traverse(arcade,6,10,1,0).x>17);
  assert.equal(traverse(arcade,-.6,4.3,0,1,1.36).y,1.36);
  assert.ok(traverse(cyber,.9,2.5,0,1).z<-10);
  assert.ok(traverse(cyber,-7.56,-6.8,1,0,2.96).x>9);
  assert.ok(traverse(cyber,9.38,-6.8,-1,0,2.96).x<-7.5);
});
