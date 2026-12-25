// Content gate. Use the same samples for every district, including future ones.
// Wall-clock time, GPU, drivers and real player telemetry have no vote here.
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {gateMaps} from './gate-maps.mjs';
import {measure} from './model-ffa.mjs';
import {scenarios,runRound} from './ffa-rounds.mjs';
import {districtInfo,loadDistrict} from '../src/districts.js';
import {playerFits} from '../src/player-collision.js';

const seeds=[101,102,103,104];
const rosters=['3AI','7R','7S','10M'];

// Grand maps must be genuinely >= 2x the largest classic arena (harbor: 60 x 55.6 = 3,336 m^2).
export const GRAND_MIN_FOOTPRINT_SQM=6672;

export const FFA_SCALE_PROFILES=Object.freeze({
  arena:Object.freeze({
    area:[1200,3600],
    minSpawns:12,
    stand:[18,45],
    meanWalk:[3,8.5],
    detour:[1,1.12],
    quiet3:[0,60],
    tempo3AI:[3,20],
    tempo7:[20,55],
    tempo10M:[40,90],
    returns:[0,35],
  }),
  grand:Object.freeze({
    area:[4500,11000],
    minSpawns:16,
    stand:[8,42],
    meanWalk:[6,16],
    detour:[1,1.18],
    quiet3:[0,92],
    tempo3AI:[1,18],
    tempo7:[8,55],
    tempo10M:[15,90],
    returns:[0,35],
  }),
});

export function sampleRounds(world){
  return rosters.flatMap(name=>{
    const scenario=scenarios.find(s=>s.name===name);
    return seeds.map(seed=>runRound(world,scenario,seed).row);
  });
}

export function checkFFA({space:s,routes,vision,rounds,bounds},scale='arena'){
  const errors=[];
  const profile=FFA_SCALE_PROFILES[scale];
  if(!profile)return [`unknown FFA scale tier: ${scale}`];
  function range(name,value,lo,hi){
    if(!Number.isFinite(value)||value<lo||value>hi)
      errors.push(`${name} = ${value} (expected ${lo}..${hi})`);
  }
  if(scale==='grand'&&bounds){
    const footprint=(bounds.maxX-bounds.minX)*(bounds.maxZ-bounds.minZ);
    range('grand footprint area',footprint,GRAND_MIN_FOOTPRINT_SQM,Infinity);
  }
  range('ground coverage %',100*s.connected/s.ground,100,100);
  range('walkable area',s.area,profile.area[0],profile.area[1]);
  range('turn options %',s.turn,90,100);
  range('spawns',s.spawns,profile.minSpawns,Infinity);
  range('connected spawns',s.linked,s.spawns,s.spawns);
  range('bot-clear spawns',s.botClear,s.spawns,s.spawns);
  range('spawn forward clearance %',100*s.front4/s.spawns,85,100);
  range('most exposed spawn %',s.spawnMax,0,60);
  range('returnable upper patches',s.returnable,s.reached,s.reached);
  range('standing sight %',s.stand,profile.stand[0],profile.stand[1]);
  range('beyond 25 units %',s.far,0,32);
  range('3+ simultaneous lines (7) %',s.multi7,0,55);
  range('map batches',s.batches,1,220);
  range('map triangles',s.triangles,1,2_000_000);
  for(const seed of [42,73])for(const offset of [0,3]){
    const r=routes.find(q=>q.seed===seed&&q.offset===offset);
    const where=`routes ${seed}/${offset} (${r?.minX},${r?.minZ})`;
    if(!r){errors.push(where+' missing');continue;}
    range(where+' walk s',r.meanWalk,profile.meanWalk[0],profile.meanWalk[1]);
    range(where+' detour',r.detour,profile.detour[0],profile.detour[1]);
    range(where+' peak share %',r.share,0,6);
    range(where+' disconnected %',r.lost,0,0);
    range(where+' >1s %',r.over1,0,10);
  }
  for(const crouch of [0,1]){
    const v=vision.find(q=>q.crouch===crouch);
    const pose=crouch?'crouch':'stand';
    if(!v){errors.push(pose+' missing');continue;}
    range(pose+' visual-only % '+v.material,100*v.visualOnly/v.open,0,10);
    range(pose+' continuous visual-only %',100*v.checkVisual/v.checkOpen,0,10);
    range(pose+' collision-only %',100*v.solidOnly/v.closed,0,3);
  }
  for(const name of rosters){
    const rows=seeds.map(seed=>rounds.find(r=>r.scenario===name&&r.seed===seed));
    const mean=key=>rows.reduce((sum,r)=>sum+(r?.[key]??NaN),0)/rows.length;
    if(name==='3AI'){
      range(name+' quiet after respawn %',mean('quiet3'),profile.quiet3[0],profile.quiet3[1]);
      range(name+' tempo',mean('tempo'),profile.tempo3AI[0],profile.tempo3AI[1]);
    }else{
      const full=name==='10M';
      const [lo,hi]=full?profile.tempo10M:profile.tempo7;
      range(name+' tempo',mean('tempo'),lo,hi);
      range(name+' dead within 3s %',mean('dead3'),0,full?30:20);
      range(name+' returns %',mean('returns'),profile.returns[0],profile.returns[1]);
    }
  }
  return errors;
}

async function gate(id){
  const result=await measure({id});
  const {world,space:s}=result;
  const {defaultSpawn}=await loadDistrict(id);
  const scale=districtInfo(id).scale??'arena';
  const errors=[];
  if(new Set(world.spawnPoints.map(p=>p.x+','+p.z)).size!==s.spawns)errors.push('duplicate spawns');
  for(const p of [defaultSpawn,...world.spawnPoints]){
    if(![p?.x,p?.z,p?.yaw].every(Number.isFinite)||!playerFits(world,p.x,0,p.z))
      errors.push('invalid start '+JSON.stringify(p));
  }
  if(!errors.length)errors.push(...checkFFA({...result,bounds:world.bounds,rounds:sampleRounds(world)},scale));
  if(errors.length)throw Error(errors.join('\n  '));
  console.log(`PASS ${id} [${scale}]  ${s.connected} ground samples · ${s.spawns} spawns · ${s.reached} elevated · ${s.triangles} triangles · ${rosters.length*seeds.length} rounds`);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {values}=parseArgs({options:{maps:{type:'string'}}});
  for(const id of gateMaps(values.maps)){
    try{await gate(id);}
    catch(err){console.error('FAIL '+id,err.message);process.exitCode=1;}
  }
}
