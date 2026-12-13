import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Scene, Vector3} from 'three';
import {DISTRICT_IDS} from '../src/districts.js';
import {loadLanLayout} from '../src/lan-layout.js';
import {JUMP, LAN_WEAPONS, moveActor, SUBSTEP} from '../src/lan-movement.js';
import {BODY_RADIUS, bodyHeight, eyeHeight, playerFits} from '../src/player-collision.js';
import {SCOPE_META} from '../src/scope-designs.js';
import {DEFAULT_STYLES} from '../src/viewmodel-styles.js';
import {gameplayFov} from '../src/sniper-scope.js';
import {collisionWorld, random} from '../src/world-kit.js';
import {groundTravel} from './plan-art-space.mjs';
import {createMap} from './garden-greybox.mjs';
import {layers} from './ffa-layers.mjs';

const round=x=>+x.toFixed(3);
const percent=(a,b)=>b ? round(100*a/b) : null;
export const cellSize=6;
// A half-unit grid skips passable gaps narrower than half a unit after
// subtracting the player diameter. Keep grid spacing separate from region size.
export const gridStep=.25;
export const cell=(x,z,shift=0)=>[x,z].map(v=>Math.floor((v+shift)/cellSize)).join();
const flat={blocks:[],bounds:{minX:-40,maxX:40,minZ:-40,maxZ:40}};
const actor=(x=0,z=0,yaw=0)=>({x,y:0,z,yaw,vx:0,vy:0,vz:0,crouch:0,grounded:true,weapon:'rifle'});
export const scopeFraction=SCOPE_META[DEFAULT_STYLES.sniper].diameterPercent/100;
function measureMotion(state,input,weapon='rifle') {
  const p={...actor(),weapon,crouch:Number(!!input.crouch),aim:!!input.aim};
  let firstHalf;
  for (let i=1;i<=Math.round(2/SUBSTEP);i++) {
    moveActor(flat,p,SUBSTEP,{forward:true,...input},0);
    if (i===Math.round(.5/SUBSTEP)) firstHalf=-p.z;
  }
  const fov=gameplayFov(weapon,Number(p.aim),p.sprint);
  const image=f=>new Vector3(0,1,-20).project(new PerspectiveCamera(f,16/9,.1,200)).y;
  const base=gameplayFov(weapon,0),ratio=image(fov)/image(base);
  assert.ok(Math.abs(ratio-Math.tan(base*Math.PI/360)/Math.tan(fov*Math.PI/360))<1e-10);
  return {state,weapon,radius:BODY_RADIUS,height:bodyHeight(p.crouch),eye:eyeHeight(p.crouch),
    speed:round(-p.vz),firstHalf:round(firstHalf),fov,ratio:round(ratio),
    circle:weapon==='sniper' && p.aim ? scopeFraction : null};
}
export const motion=[
  measureMotion('步行',{}),measureMotion('疾跑',{sprint:true}),measureMotion('瞄准',{aim:true}),
  measureMotion('蹲行',{crouch:true}),measureMotion('蹲姿瞄准',{crouch:true,aim:true}),
  measureMotion('开镜',{aim:true},'sniper'),
];
function jump(p,world,forward=false) {
  let peak=0;
  for (let i=0;i<90;i++) {
    moveActor(world,p,SUBSTEP,{forward},i ? 0 : JUMP);
    peak=Math.max(peak,p.y);
    if (p.grounded) break;
  }
  return peak;
}
export const peak=jump(actor(),flat);
export const walk=motion[0].speed;
// Only count actual landings from ground. A missed sample is not proof of inaccessibility.
function heights(world) {
  const {blocks}=world;
  const candidates=blocks.filter(b=>b.top>0 && b.top<=peak+1e-6);
  const landed=candidates.filter(b=>{
    const x=(b.minX+b.maxX)/2, z=(b.minZ+b.maxZ)/2;
    for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      for (const gap of [1,1.5,2]) {
        const p=actor(x+dx*((b.maxX-b.minX)/2+gap),z+dz*((b.maxZ-b.minZ)/2+gap),Math.atan2(dx,dz));
        if (!playerFits(world,p.x,0,p.z)) continue;
        jump(p,world,true);
        if (p.grounded && Math.abs(p.y-b.top)<1e-6 && p.x>=b.minX && p.x<=b.maxX && p.z>=b.minZ && p.z<=b.maxZ) return true;
      }
    }
    return false;
  });
  return {blocks:blocks.length,maxTop:round(Math.max(...blocks.map(b=>b.top))),
    aboveEye:blocks.filter(b=>b.bottom<eyeHeight() && b.top>=eyeHeight()).length,
    candidates:candidates.length,landed:landed.length,highest:round(Math.max(0,...landed.map(b=>b.top)))};
}

export function ground(world,diagonal=false,step=gridStep) {
  const {bounds:b}=world, travel=groundTravel(world), nodes=[], index=new Map();
  const previous=[[-step,0],[0,-step]];
  if (diagonal) previous.push([-step,-step],[-step,step]);
  for (let x=Math.ceil(b.minX/step)*step;x<=b.maxX;x+=step) for (let z=Math.ceil(b.minZ/step)*step;z<=b.maxZ;z+=step) {
    if (!playerFits(world,x,0,z)) continue;
    const i=nodes.length, edges=[];
    for (const [dx,dz] of previous) {
      const u=x+dx,v=z+dz;
      const j=index.get([u,v].join());
      if (j!==undefined && travel(x,z,u,v,0) && travel(u,v,x,z,0)) {
        edges.push(j);
        nodes[j].edges.push(i);
      }
    }
    index.set([x,z].join(),i);
    nodes.push({x,z,edges});
  }
  return nodes;
}

// Label-correcting shortest paths in grid steps. The queue is FIFO;
// requeue improvements when a path with fewer diagonal steps is found.
const eps=1e-8;
const weight=(p,q)=>p.x!==q.x && p.z!==q.z ? Math.SQRT2 : 1;
export function search(nodes,source,excluded,centrality,regions) {
  const d=new Float64Array(nodes.length).fill(-1), queue=[source], pending=new Uint8Array(nodes.length);
  d[source]=0;
  for (let k=0;k<queue.length;k++) {
    const u=queue[k];
    pending[u]=0;
    for (const v of nodes[u].edges) {
      if (excluded?.has(v)) continue;
      const next=d[u]+weight(nodes[u],nodes[v]);
      if (d[v]<0 || next<d[v]-eps) {
        d[v]=next;
        if (!pending[v]) {pending[v]=1;queue.push(v);}
      }
    }
  }
  if (centrality) {
    // Count paths only after distances settle. A shortest path of length
    // a + b sqrt(2) always has the same integer counts a and b.
    const order=nodes.map((_,i)=>i).filter(i=>d[i]>=0).sort((a,b)=>d[a]-d[b]);
    const paths=new Float64Array(nodes.length),hops=new Int32Array(nodes.length);
    paths[source]=1;
    // Intersection over all predecessors gives exactly the regions common
    // to every shortest path. Count each region once, omitting both ends.
    const common=regions ? new Array(nodes.length) : null;
    if (common) common[source]=[];
    const forward=(u,v)=>Math.abs(d[u]+weight(nodes[u],nodes[v])-d[v])<eps;
    let interior=0;
    for (const u of order) {
      if (common) {
        for (const r of common[u]) if (r!==regions[u]) r.required++;
        if (regions[u]!==regions[source] && !common[u].includes(regions[u]))
          common[u]=[...common[u],regions[u]];
      }
      for (const v of nodes[u].edges) if (forward(u,v)) {
        paths[v]+=paths[u];
        hops[v]=hops[u]+1;
        if (common) common[v]=common[v] ? common[v].filter(r=>common[u].includes(r)) : common[u];
      }
    }
    const dep=new Float64Array(nodes.length);
    let mass=0;
    for (let k=order.length-1;k>0;k--) {
      const v=order[k];
      interior+=hops[v]-1;
      mass+=dep[v];
      centrality[v]+=dep[v];
      for (const u of nodes[v].edges) if (forward(u,v)) dep[u]+=paths[u]/paths[v]*(1+dep[v]);
    }
    assert.ok(Math.abs(mass-interior)<1e-5);
  }
  return d;
}

// Equal prior per authored spawn. Normalize each diffusion separately so
// a marker in open space doesn't receive more total mass than a corner.
export function arrivals(world,nodes) {
  const travel=groundTravel(world), values=new Map();
  for (const spawn of world.spawnPoints) {
    let nearest=-1,best=Infinity;
    nodes.forEach(({x,z},i)=>{
      const d=(x-spawn.x)**2+(z-spawn.z)**2;
      if (d<best && d<=2*gridStep**2 && travel(spawn.x,spawn.z,x,z,0)) {nearest=i;best=d;}
    });
    assert.notEqual(nearest,-1,'No reachable grid point next to spawn');
    const dist=search(nodes,nearest);
    for (const [field,tau] of [['arrival',1],['short',.5],['long',2]]) {
      const mass=dist.map(d=>d<0?0:Math.exp(-gridStep*d/(walk*tau)));
      const sum=mass.reduce((a,b)=>a+b,0)*world.spawnPoints.length;
      nodes.forEach(({x,z},i)=>{
        const key=cell(x,z);
        if (!values.has(key)) values.set(key,{arrival:0,short:0,long:0});
        values.get(key)[field]+=mass[i]/sum;
      });
    }
  }
  return values;
}

export function topology(nodes,seed,diagonal=false,step=gridStep) {
  const rng=random(seed), sources=new Set(), scores=new Float64Array(nodes.length);
  while (sources.size<Math.min(64,nodes.length)) sources.add(Math.floor(rng()*nodes.length));
  const base=new Map();
  function partition(offset) {
    const cells=new Map();
    const labels=nodes.map(({x,z},i)=>{
      const key=cell(x,z,offset);
      if (!cells.has(key)) cells.set(key,{ids:new Set(),score:0,required:0,sources:0});
      const region=cells.get(key);
      region.ids.add(i);
      if (sources.has(i)) region.sources++;
      return region;
    });
    return {cells,labels};
  }
  const primary=partition(0);
  let sum=0, direct=0;
  for (const s of sources) {
    const dist=search(nodes,s,null,scores,primary.labels);
    base.set(s,dist);
    for (const [i,d] of dist.entries()) {
      assert.ok(d>=0);
      const x=Math.abs(nodes[i].x-nodes[s].x), z=Math.abs(nodes[i].z-nodes[s].z);
      const unobstructed=diagonal ? Math.max(x,z)+(Math.SQRT2-1)*Math.min(x,z) : x+z;
      assert.ok(step*d+eps>=unobstructed);
      sum+=step*d;
      direct+=unobstructed;
    }
  }
  const total=scores.reduce((a,b)=>a+b,0);
  // Half-tile shift probes sensitivity to the arbitrary region grid origin.
  return [0,cellSize/2].map(offset=>{
    const {cells,labels}=offset ? partition(offset) : primary;
    labels.forEach((c,i)=>{c.score+=scores[i];});
    const [key,top]=[...cells].sort((a,b)=>b[1].score-a[1].score)[0];
    const [column,line]=key.split(',').map(Number);
    let pairs=0,lost=0,slower=0,extra=0;
    let half=0,one=0,two=0;
    for (const [s,dist] of base) {
      if (top.ids.has(s)) continue;
      const after=search(nodes,s,top.ids);
      for (const [i,d] of dist.entries()) {
        if (i===s || top.ids.has(i)) continue;
        pairs++;
        if (after[i]<0) {lost++;continue;}
        assert.ok(after[i]+eps>=d);
        if (after[i]>d+eps) {
          const seconds=step*(after[i]-d)/walk;
          slower++;
          extra+=seconds;
          if (seconds>.5+eps) half++;
          if (seconds>1+eps) one++;
          if (seconds>2+eps) two++;
        }
      }
    }
    if (!offset) assert.equal(top.required,lost+slower);
    const regions=[...cells].map(([key,c])=>({key,points:c.ids.size,share:c.score/total,
      required:offset ? null : percent(c.required,(sources.size-c.sources)*(nodes.length-c.ids.size-1))}));
    // A disconnected pair exceeds every finite detour budget.
    return {regions,seed,offset,minX:column*cellSize-offset,minZ:line*cellSize-offset,pairs,
      meanWalk:round(sum/(sources.size*(nodes.length-1)*walk)),detour:round(sum/direct),
      share:percent(top.score,total),lost:percent(lost,pairs),longer:percent(slower,pairs),
      delay:slower ? round(extra/slower) : null,
      over05:percent(half+lost,pairs),over1:percent(one+lost,pairs),over2:percent(two+lost,pairs)};
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  console.table(motion);
  console.log({peak:round(peak),metadata:Object.values(SCOPE_META).map(m=>m.zoom)});
  console.table(LAN_WEAPONS);

  // Identical standing and crouching visibility, different traversability.
  const bounds={minX:-4,maxX:4,minZ:-4,maxZ:4};
  const wall={minX:-.25,maxX:.25,minZ:-4,maxZ:4,bottom:0,top:.95};
  assert.ok(peak<wall.top && wall.top<eyeHeight(1));
  for (const blocks of [[],[wall]]) {
    const world={bounds,blocks,...collisionWorld(blocks,bounds)};
    for (const posture of [0,1]) {
      assert.equal(world.raycast({x:-2,y:eyeHeight(posture),z:0},{x:1,y:0,z:0},4),Infinity);
    }
    const nodes=ground(world);
    assert.equal(search(nodes,0).every(d=>d>=0),blocks.length===0);
  }

  // A four-cycle and a chain have identical all-pairs reachability but different redundancy.
  for (const cycle of [false,true]) {
    const nodes=[[1],[0,2],[1,3],[2]].map(edges=>({edges}));
    if (cycle) {nodes[0].edges.push(3);nodes[3].edges.push(0);}
    const scores=new Float64Array(4);
    for (let i=0;i<4;i++) assert.ok(search(nodes,i,null,scores).every(d=>d>=0));
    assert.deepEqual([...scores],cycle ? [1,1,1,1] : [0,4,4,0]);
    assert.equal(search(nodes,0,new Set([1]))[2],cycle ? 2 : -1);
  }

  const vertical=[], routes=[];
  for (const id of [...DISTRICT_IDS,'prototype']) {
    const world=id==='prototype' ? createMap(new Scene(),{batchGeometry:false}) : await loadLanLayout(id);
    const nodes=ground(world,true);
    vertical.push({id,...heights(world),...layers(world,nodes,peak,gridStep)});
    for (const seed of [42,73]) for (const {regions,...row} of topology(nodes,seed,true)) routes.push({id,...row});
  }
  console.table(vertical);
  console.table(routes);
}
