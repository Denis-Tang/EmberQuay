// Review two versions of the same playable space. Use the candidate's sampler
// on both versions, even if the reference predates these visual checks.
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Scene,Texture} from 'three';
import {loadDistrict} from '../src/districts.js';
import {layoutVersion} from '../src/lan-world.js';
import {ground} from './ffa-space.mjs';
import {sceneBudget,sightAudit} from './ffa-vision.mjs';
import {gateMaps} from './gate-maps.mjs';

const {values:{base,maps}}=parseArgs({options:{base:{type:'string'},maps:{type:'string'}}});
if(!base)throw new Error('Use --base <path to reference source tree>');
const districts=gateMaps(maps);
const reference=await import(pathToFileURL(resolve(base,'src/districts.js')).href);

async function inspect(load,id) {
  const {createMap,defaultSpawn,shots}=await load(id);
  const scene=new Scene();
  const map=createMap(scene,{paintTexture:(width,height)=>new Texture({width,height})});
  const {bounds,blocks,spawnPoints}=map;
  return {
    layout:{bounds,blocks,spawnPoints,defaultSpawn,shots,version:layoutVersion(map)},
    budget:sceneBudget(scene),
    vision:sightAudit(scene,map,ground(map,true)),
  };
}

for(const id of districts){
  const old=await inspect(reference.loadDistrict,id);
  const next=await inspect(loadDistrict,id);
  const changed=Object.keys(old.layout).filter(k=>!isDeepStrictEqual(old.layout[k],next.layout[k]));
  if(changed.length){
    console.error(id+' changed '+changed.join(', '));
    process.exitCode=1;
    continue;
  }
  const {blocks,spawnPoints,version}=next.layout;
  console.log(id,version,blocks.length+' blocks',spawnPoints.length+' spawns','unchanged');
  console.log('  static batches',old.budget.batches,'→',next.budget.batches,
    'triangles',old.budget.triangles,'→',next.budget.triangles);
  for(const [i,v] of next.vision.entries()){
    const b=old.vision[i];
    const pair=(key,total)=>b[key]+'/'+b[total]+' → '+v[key]+'/'+v[total];
    console.log('  '+(v.crouch?'crouch':'stand'),'visual-only',pair('visualOnly','open'),
      'continuous',pair('checkVisual','checkOpen'),'collision-only',pair('solidOnly','closed'));
  }
}
