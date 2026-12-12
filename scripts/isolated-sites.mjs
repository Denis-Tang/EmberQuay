import assert from 'node:assert/strict';
import {loadLanWorld} from '../server/lan-world.mjs';
import {loadDistrict} from '../src/districts.js';
import {BODY_RADIUS, bodyHeight, playerFits} from '../src/player-collision.js';

// Keep the original death, 2K and LAN coordinates. New sites face north so the
// movement pulses, radar displacement and target offsets use the same Z axis.
export async function lane(id) {
  if (id==='cyber') return {x:.9,z:22,enemyZ:17,pitch:-.12};
  if (id==='harbor') return {x:.1,z:25.5,enemyZ:21.5,pitch:-.10};
  const world=await loadLanWorld(id);
  for (const {x,z} of world.spawnPoints) {
    // Allow two units of LAN travel on either side and the 2K mouse turn.
    const clear=(dx,d)=>!world.blocked(x+dx,z-d,.4);
    let fits=true;
    for (let d=-2;d<=7;d+=.125) {
      if (!clear(0,d) || !clear(d*Math.sin(150*.00176),d*Math.cos(150*.00176))) { fits=false; break; }
    }
    if (fits && clear(.18,2.9) && clear(1.52,4.6)) return {x,z,enemyZ:z-5,pitch:-.10};
  }
  throw Error(id+': no clear north-facing movement lane');
}

export function walkYaw(world,start) {
  return Array.from({length:16},(_,i)=>i*Math.PI/8).find(yaw=>Array.from({length:37},(_,i)=>i*.25)
    .every(d=>playerFits(world,start.x-d*Math.sin(yaw),0,start.z-d*Math.cos(yaw))));
}

export function laneTarget(p) {
  return [p.x-5*Math.sin(p.yaw),p.z-5*Math.cos(p.yaw)];
}

export async function artSite(id) {
  const {shots}=await loadDistrict(id);
  if (id==='harbor') return {name:'old-harbor-arcade',shot:'lane',pose:shots.lane,targets:[[-12.05,7.28],[-12.5,7.5],[-11.65,7.8]]};
  if (id==='cyber') return {name:'night-tide-market',shot:'facade',pose:shots.facade,targets:[[20.8,10.4],[20.28,10.75],[20.1,10.2]]};
  return {name:id+'-lane',shot:'lane',pose:shots.lane,targets:[laneTarget(shots.lane)]};
}

// First contact of the standing cylinder moving west, including rounded corners.
export function westContact(blocks,x,z) {
  return Math.max(...blocks.filter(b=>b.maxX<x && b.bottom<bodyHeight() && b.top>0).map(b=>{
    const dz=Math.max(0,b.minZ-z,z-b.maxZ);
    return dz<BODY_RADIUS ? b.maxX+Math.sqrt(BODY_RADIUS**2-dz**2) : -Infinity;
  }));
}

export async function westWall(id) {
  const world=await loadLanWorld(id);
  if (id==='harbor') return {x:-8.71,z:25.12,contact:westContact(world.blocks,-8.71,25.12)};
  for (const b of world.blocks) {
    if (b.top<bodyHeight() || b.bottom>0 || b.maxZ-b.minZ<1) continue;
    const x=b.maxX+2,z=(b.minZ+b.maxZ)/2;
    if (playerFits(world,x,0,z) && westContact(world.blocks,x,z)===b.maxX+BODY_RADIUS)
      return {x,z,contact:b.maxX+BODY_RADIUS};
  }
  throw Error(id+': no west-facing wall approach');
}

const pose=(x,z,yaw)=>({x,y:0,z,yaw,pitch:-.055});
async function wallPair(id) {
  if (id==='cyber') return [pose(-.86,.2,0),pose(-.86,-5.7,Math.PI)];
  const world=await loadLanWorld(id);
  for (const b of world.blocks) {
    if (b.bottom>0 || b.top<1.65 || b.maxX-b.minX<2*BODY_RADIUS || b.maxZ-b.minZ>4) continue;
    const x=(b.minX+b.maxX)/2;
    const pair=[pose(x,b.maxZ+1,0),pose(x,b.minZ-1,Math.PI)];
    if (pair.every(p=>playerFits(world,x,0,p.z) &&
        world.raycast({x,y:1.626,z:p.z},{x:0,y:0,z:-Math.cos(p.yaw)},2)===1)) return pair;
  }
  throw Error(id+': no two-sided solid cover');
}

export async function lanCases(maps) {
  const cases=[];
  for (const map of maps) {
    const {x,z,enemyZ}=await lane(map);
    const spawns=[pose(x,z,0),pose(x,enemyZ,Math.PI)];
    const label=map==='cyber'?'C1-cyber':map==='harbor'?'C2-harbor':'open-'+map;
    cases.push({label,map,spawns,winner:map==='harbor'?1:0,pulses:16});
    cases.push({label:map==='cyber'?'C3-wall':'wall-'+map,map,wall:true,spawns:await wallPair(map)});
    if (map==='cyber' && maps.includes('harbor')) cases.push({label:'C4-results',map,spawns,returnToLobby:true});
    if (map==='harbor') cases.push({label:'C5-drop-in',map,lateJoin:true});
  }
  return cases;
}

// Independent standing-cylinder raster, not the game's navigation solver.
export function paths({blocks,spawns,bounds},district){
  const d=.5,r=.38,nx=Math.floor((bounds.maxX-bounds.minX)/d)+1,nz=Math.floor((bounds.maxZ-bounds.minZ)/d)+1;
  const x=i=>bounds.minX+(i%nx)*d,z=i=>bounds.minZ+Math.floor(i/nx)*d;
  const id=(a,b)=>Math.round((a-bounds.minX)/d)+nx*Math.round((b-bounds.minZ)/d);
  const free=Uint8Array.from({length:nx*nz},(_,i)=>{const a=x(i),b=z(i);
    return a>bounds.minX+r&&a<bounds.maxX-r&&b>bounds.minZ+r&&b<bounds.maxZ-r&&!blocks.some(o=>o.top>.001&&o.bottom<1.76&&Math.hypot(Math.max(0,o.minX-a,a-o.maxX),Math.max(0,o.minZ-b,b-o.maxZ))<r);
  });
  function flood(starts,left=-Infinity,right=Infinity){const seen=new Uint8Array(free.length),q=[];
    for(const i of starts)if(free[i]){seen[i]=1;q.push(i);}
    for(let h=0;h<q.length;h++)for(const j of [q[h]-1,q[h]+1,q[h]-nx,q[h]+nx])if(free[j]&&!seen[j]&&x(j)>=left&&x(j)<=right){q.push(j);seen[j]=1;}
    return seen;
  }
  assert.ok(spawns.length>=8);const all=flood([id(spawns[0].x,spawns[0].z)]);
  assert.ok(spawns.every(p=>all[id(p.x,p.z)]));
  // Only Night Tide authors three distinct north-south corridors at these coordinates.
  if(district==='cyber')for(const [l,h] of [[-27,-17.5],[-8,9],[17.5,27]]){
    const starts=[];for(let a=l;a<=h;a+=d)starts.push(id(a,17));
    const visited=flood(starts,l,h);assert.ok(starts.some(i=>visited[id(x(i),-17)]),`no north–south route in [${l},${h}]`);
  }
  return spawns.length;
}
