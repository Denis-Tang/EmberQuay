import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {Scene, Texture} from 'three';
import {districtInfo, DISTRICT_IDS, loadDistrict} from '../src/districts.js';
import {loadLanLayout} from '../src/lan-layout.js';
import {eyeHeight, playerFits, stepPlayer} from '../src/player-collision.js';
import {random} from '../src/world-kit.js';
import {layoutVersion} from '../src/lan-world.js';
import {planSpace} from './plan-art-space.mjs';
import {mkdirSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {arrivals, gridStep, ground, peak, topology, walk as speed} from './ffa-space.mjs';
import {layers} from './ffa-layers.mjs';
import {sceneBudget,sightAudit} from './ffa-vision.mjs';
import {series,validation} from './ffa-rounds.mjs';
import {createMap as greenhouse} from './garden-greybox.mjs';
import {writeReport} from './ffa-report.mjs';

const pct = (n,d) => d ? +(100*n/d).toFixed(2) : null;
function clear(world,a,b,crouch=0) {
  const x=b.x-a.x, z=b.z-a.z, d=Math.hypot(x,z);
  return d>0 && world.raycast({x:a.x,z:a.z,y:eyeHeight(crouch)}, {x:x/d,y:0,z:z/d}, d)===Infinity;
}

// A straight half-second at steady walk speed. Sliding along a wall doesn't count.
function canTurn(w,a) {
  const free=[];
  for (let i=0;i<8;i++) {
    const vx=speed*Math.cos(i*Math.PI/4), vz=speed*Math.sin(i*Math.PI/4);
    const p={...a,y:0,vx,vz,vy:0,grounded:true,crouch:0};
    stepPlayer(w,p,.5,false);
    if (Math.hypot(p.x-a.x-vx*.5,p.z-a.z-vz*.5)<1e-5) {
      if (free.some(j=>[2,3,5,6].includes(i-j))) return true;
      free.push(i);
    }
  }
  return false;
}

function geometry(w) {
  const [first] = w.spawnPoints;
  const space = planSpace({...w,spawns:[first]},1/gridStep);
  const {standingFits} = space.counts;
  assert.ok(standingFits && space.routes.standing.spawnLinks[0], 'No reachable standing grid');
  // Flood from one origin. Multiple simultaneous origins can mask disconnected islands.
  const rng=random(42), b=w.bounds;
  function point() {
    for (;;) {
      const x=b.minX+rng()*(b.maxX-b.minX), z=b.minZ+rng()*(b.maxZ-b.minZ);
      if (playerFits(w,x,0,z)) return {x,z};
    }
  }
  let standing=0, low=0, far=0, openFar=0, crowded7=0, crowded10=0;
  const rounds=6000, span=Math.hypot(b.maxX-b.minX,b.maxZ-b.minZ);
  const bins=[0,0,0], visible=[0,0,0];
  const exposure=w.spawnPoints.map(()=>0);
  for (let i=0;i<rounds;i++) {
    const a=point();
    if (i<2000) w.spawnPoints.forEach((p,k)=>{exposure[k]+=clear(w,p,a);});
    let count=0;
    for (let j=1;j<=9;j++) {
      const other=point(), open=clear(w,a,other);
      standing+=open;
      low+=clear(w,a,other,1);
      const distance=Math.hypot(a.x-other.x,a.z-other.z);
      const bin=distance<span*.2 ? 0 : distance<span*.4 ? 1 : 2;
      bins[bin]++;
      visible[bin]+=open;
      if (distance>=25) { far++; openFar+=open; }
      count+=open;
      if (j===6 && count>=3) crowded7++;
    }
    if (count>=3) crowded10++;
  }
  let turns=0;
  for (let i=0;i<1000;i++) turns+=canTurn(w,point());
  const area=standingFits*space.grid.step**2;
  const links=planSpace({...w,spawns:w.spawnPoints},1/gridStep).routes.standing.spawnLinks;
  const valid=w.spawnPoints.filter(s=>!w.blocked(s.x,s.z,.41)).length;
  const facing=w.spawnPoints.map(s=>w.raycast({...s,y:eyeHeight()},{x:-Math.sin(s.yaw),y:0,z:-Math.cos(s.yaw)}));
  return {scale:{area,fill:pct(area,(b.maxX-b.minX)*(b.maxZ-b.minZ)),area7:Math.round(area/7),area10:Math.round(area/10),
      near:pct(visible[0],bins[0]),mid:pct(visible[1],bins[1]),long:pct(visible[2],bins[2]),
      spawns:links.length,linked:links.filter(Boolean).length,botClear:valid,front4:facing.filter(d=>d>4).length,
      spawnMin:pct(Math.min(...exposure),2000),spawnMax:pct(Math.max(...exposure),2000)},
    ground:standingFits, connected:space.routes.standing.connected, turn:pct(turns,1000),
    stand:pct(standing,9*rounds), crouch:pct(low,9*rounds), far:pct(openFar,far),
    multi7:pct(crowded7,rounds), multi10:pct(crowded10,rounds)};
}

// Offline candidates use the same measurements as every registered district.
export const layouts=[...DISTRICT_IDS.map(id=>({id,name:districtInfo(id).name})),
  {id:'prototype',name:'温室灰盒',baseline:'garden',createMap:greenhouse}];

export async function measure(layout) {
  const {id}=layout;
  const build=layout.createMap ?? (await loadDistrict(id)).createMap;
  const world=layout.createMap ? build(new Scene(),{batchGeometry:false}) : await loadLanLayout(id);
  const scene=new Scene();
  const rendered=build(scene,{paintTexture:(width,height)=>new Texture({width,height})});
  for (const key of ['bounds','blocks','spawnPoints']) assert.deepEqual(world[key],rendered[key]);
  const {scale,...stats}=geometry(world);
  assert.equal(stats.connected,stats.ground,id);
  assert.equal(scale.linked,scale.spawns,id);
  const nodes=ground(world,true);
  assert.equal(nodes.length,stats.ground);
  const routes=[42,73].flatMap(seed=>topology(nodes,seed,true));
  const density=arrivals(world,nodes);
  const [a,b]=routes.filter(r=>!r.offset);
  const regions=a.regions.map((c,i)=>{
    const q=b.regions[i];
    assert.equal(c.key,q.key);
    return {...c,...density.get(c.key),share:(c.share+q.share)/2,required:c.required===null || q.required===null ? null : (c.required+q.required)/2};
  });
  const space={id,version:layoutVersion(world),gridStep,...stats,...scale,...sceneBudget(scene),...layers(world,nodes,peak,gridStep)};
  const vision=sightAudit(scene,world,nodes).map(v=>({id,...v}));
  return {...layout,world,space,vision,regions,routes:routes.map(({regions,...row})=>({id,...row}))};
}

async function main() {
  const {values}=parseArgs({options:{maps:{type:'string'},out:{type:'string'}}});
  const ids=values.maps?.split(',')??layouts.map(m=>m.id);
  const chosen=layouts.filter(m=>ids.includes(m.id));
  if (!chosen.length || chosen.length!==ids.length) throw Error('Expected distinct IDs from '+layouts.map(m=>m.id).join(','));
  const out=values.out??'.cache/ffa-'+new Date().toISOString().replace(/[:.]/g,'-');
  mkdirSync('.cache',{recursive:true});
  mkdirSync(out);
  const results=[];
  for (const layout of chosen) {
    console.log('Measuring',layout.id);
    const r=await measure(layout);
    results.push({...r,...series(layout.id,r.world),validation:validation(layout.id,r.world)});
  }
  writeReport(out,results);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) await main();
