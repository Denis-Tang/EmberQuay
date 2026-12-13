// Content gate. Use the same samples for every district, including future ones.
// Wall-clock time, GPU, drivers and real player telemetry have no vote here.
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {gateMaps} from './gate-maps.mjs';
import {measure} from './model-ffa.mjs';
import {scenarios,runRound} from './ffa-rounds.mjs';
import {loadDistrict} from '../src/districts.js';
import {playerFits} from '../src/player-collision.js';

const seeds=[101,102,103,104];
const rosters=['3AI','7R','7S','10M'];

export function sampleRounds(world){
  return rosters.flatMap(name=>{
    const scenario=scenarios.find(s=>s.name===name);
    return seeds.map(seed=>runRound(world,scenario,seed).row);
  });
}

export function checkFFA({space:s,routes,vision,rounds}){
  const errors=[];
  function range(name,value,lo,hi){
    if(!Number.isFinite(value)||value<lo||value>hi)
      errors.push(`${name} = ${value} (expected ${lo}..${hi})`);
  }
  range('ground coverage %',100*s.connected/s.ground,100,100);
  range('walkable area',s.area,1200,3600);
  range('turn options %',s.turn,90,100);
  range('spawns',s.spawns,12,Infinity);
  range('connected spawns',s.linked,s.spawns,s.spawns);
  range('bot-clear spawns',s.botClear,s.spawns,s.spawns);
  range('spawn forward clearance %',100*s.front4/s.spawns,85,100);
  range('most exposed spawn %',s.spawnMax,0,60);
  range('returnable upper patches',s.returnable,s.reached,s.reached);
  range('standing sight %',s.stand,18,45);
  range('beyond 25 units %',s.far,0,32);
  range('3+ simultaneous lines (7) %',s.multi7,0,55);
  range('map batches',s.batches,1,220);
  range('map triangles',s.triangles,1,2_000_000);
  for(const seed of [42,73])for(const offset of [0,3]){
    const r=routes.find(q=>q.seed===seed&&q.offset===offset);
    const where=`routes ${seed}/${offset} (${r?.minX},${r?.minZ})`;
    if(!r){errors.push(where+' missing');continue;}
    range(where+' walk s',r.meanWalk,3,8.5);
    range(where+' detour',r.detour,1,1.12);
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
      range(name+' quiet after respawn %',mean('quiet3'),0,60);
      range(name+' tempo',mean('tempo'),3,20);
    }else{
      const full=name==='10M';
      range(name+' tempo',mean('tempo'),full?40:20,full?90:55);
      range(name+' dead within 3s %',mean('dead3'),0,full?30:20);
      range(name+' returns %',mean('returns'),0,35);
    }
  }
  return errors;
}

async function gate(id){
  const result=await measure({id});
  const {world,space:s}=result;
  const {defaultSpawn}=await loadDistrict(id);
  const errors=[];
  if(new Set(world.spawnPoints.map(p=>p.x+','+p.z)).size!==s.spawns)errors.push('duplicate spawns');
  for(const p of [defaultSpawn,...world.spawnPoints]){
    if(![p?.x,p?.z,p?.yaw].every(Number.isFinite)||!playerFits(world,p.x,0,p.z))
      errors.push('invalid start '+JSON.stringify(p));
  }
  if(!errors.length)errors.push(...checkFFA({...result,rounds:sampleRounds(world)}));
  if(errors.length)throw Error(errors.join('\n  '));
  console.log(`PASS ${id}  ${s.connected} ground samples · ${s.spawns} spawns · ${s.reached} elevated · ${s.triangles} triangles · ${rosters.length*seeds.length} rounds`);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const {values}=parseArgs({options:{maps:{type:'string'}}});
  for(const id of gateMaps(values.maps)){
    try{await gate(id);}
    catch(err){console.error('FAIL '+id,err.message);process.exitCode=1;}
  }
}
