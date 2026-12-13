import {JUMP, SUBSTEP, moveActor} from '../src/lan-movement.js';
import {playerFits} from '../src/player-collision.js';
import {groundTravel} from './plan-art-space.mjs';

const directions=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];
const key=(x,z)=>x+','+z;

// Connected standing patches at *one* height. The same XZ can have a floor
// under a bridge and a separate walkable deck above it.
function patches(world,ground,travel,step) {
  const levels=new Map([[0,new Map(ground.map(({x,z})=>[key(x,z),{x,z,y:0}]))]]);
  for (const {minX,maxX,minZ,maxZ,top:y} of world.blocks) {
    if (y<=0) continue;
    if (!levels.has(y)) levels.set(y,new Map());
    const level=levels.get(y);
    for (let x=Math.ceil(minX/step)*step;x<=maxX;x+=step) {
      for (let z=Math.ceil(minZ/step)*step;z<=maxZ;z+=step) {
        if (playerFits(world,x,y,z)) level.set(key(x,z),{x,y,z});
      }
    }
  }
  const parts=[];
  for (const [y,level] of levels) for (const start of level.values()) {
    if (start.part!==undefined) continue;
    const part={id:parts.length,y,points:[start],out:new Map()};
    parts.push(part);
    start.part=part.id;
    for (const p of part.points) {
      for (const [dx,dz] of directions.slice(0,4)) {
        const q=level.get(key(p.x+dx*step,p.z+dz*step));
        if (!q || q.part!==undefined) continue;
        if (travel(p.x,p.z,q.x,q.z,0,y) && travel(q.x,q.z,p.x,p.z,0,y)) {
          q.part=part.id;
          part.points.push(q);
        }
      }
    }
  }
  return {levels,parts};
}

// A transition starts at rest, then releases movement and brakes. Touching
// a surface in mid-motion is insufficient for composing multiple transitions.
function transition(world,levels,travel,start,dx,dz,jump,step) {
  const p={...start,vx:0,vy:0,vz:0,crouch:0,grounded:true,yaw:Math.atan2(-dx,-dz),weapon:'rifle'};
  let airborne=false, forward=true;
  for (let tick=0;tick<180;tick++) {
    moveActor(world,p,SUBSTEP,{forward},jump && !tick ? JUMP : 0);
    if (!p.grounded) airborne=true;
    if (!airborne && tick>=24) break;
    if (!airborne || !p.grounded) continue;
    forward=false;
    if (Math.hypot(p.vx,p.vz)>.001) continue;
    const level=levels.get(p.y);
    if (!level) break;
    for (const x of [Math.floor(p.x/step)*step,Math.ceil(p.x/step)*step]) {
      for (const z of [Math.floor(p.z/step)*step,Math.ceil(p.z/step)*step]) {
        const to=level.get(key(x,z));
        if (to && to.part!==start.part && travel(p.x,p.z,x,z,0,p.y)) return to.part;
      }
    }
    break;
  }
}

export function layers(world,ground,peak,step) {
  const travel=groundTravel(world);
  const {levels,parts}=patches(world,ground,travel,step);
  const root=parts.find(p=>p.y===0);
  const hops=new Map([[root.id,0]]);
  for (const [id,depth] of hops) {
    const source=parts[id], level=levels.get(source.y);
    function tryEdge(p,dx,dz,jump) {
      const to=transition(world,levels,travel,p,dx,dz,jump,step);
      if (to===undefined || source.out.has(to)) return;
      source.out.set(to,{x:p.x,z:p.z,dx,dz,jump});
      if (!hops.has(to)) hops.set(to,depth+1);
    }
    // Probe approaches to a higher edge, including from intermediate decks.
    for (const target of parts) {
      if (target.y<=source.y || target.y-source.y>peak+1e-4) continue;
      const upper=levels.get(target.y);
      approach: for (const q of target.points) for (const [dx,dz] of directions) {
        if (upper.has(key(q.x-step*dx,q.z-step*dz))) continue;
        for (let r=step;r*Math.hypot(dx,dz)<=3;r+=step) {
          const p=level.get(key(q.x-r*dx,q.z-r*dz));
          if (p?.part!==id) continue;
          tryEdge(p,dx,dz,true);
          if (source.out.has(target.id)) break approach;
        }
      }
    }
    if (source.y>0) for (const p of source.points) for (const [dx,dz] of directions) {
      if (!level.has(key(p.x+dx*step,p.z+dz*step))) tryEdge(p,dx,dz,false);
    }
  }
  // Directed reverse reachability, never assume a drop can be reversed.
  const back=new Set([root.id]);
  for (const id of back) for (const p of parts) if (p.out.has(id)) back.add(p.id);
  const high=parts.filter(p=>p.y>0 && hops.has(p.id));
  return {patches:parts.filter(p=>p.y>0).length, reached:high.length, returnable:high.filter(p=>back.has(p.id)).length,
    multi:high.filter(p=>hops.get(p.id)>1).length, height:Math.max(0,...high.map(p=>p.y)),
    elevatedSamples:high.reduce((s,p)=>s+p.points.length,0)};
}
