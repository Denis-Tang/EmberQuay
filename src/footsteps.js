import { addAcousticRoutes } from './acoustic-paths.js';
import { eyeHeight, overlapsFootprint } from './player-collision.js';

export const STEP_RANGE = 18;

// Carry excess horizontal travel between frames. Solo bots walk on the y=0 plane.
export function advanceFootstep(travel, moved, dt, actor, local = false) {
  const grounded = actor.grounded ?? (actor.y === 0);
  if (!actor.alive || !grounded || (!local && actor.crouch >= .5)) return {travel:0, speed:0};
  if (dt <= 0 || moved < dt*.25) return {travel, speed:0};
  const stride = actor.sprint ? 1.61 : actor.aim === true ? 1.18 : 1.45;
  const total = travel + moved;
  return {travel:total % stride, speed:total >= stride ? moved/dt : 0};
}

export function stepSurface(map, actor) {
  if (actor.y < .06) return map.groundSurface ?? 'stone';
  // The centre can overhang a barrel. Use the same footprint as player support.
  const support = map.blocks.find(b => Math.abs(b.top-actor.y) < .06 && overlapsFootprint(actor.x, actor.z, b));
  return support?.surface ?? 'stone';
}

// A streamed guest has a collision map and interpolated peers but no actor meshes.
// Keep a single stride clock per life, independent of the renderer and cosmetics.
export function createLanFootsteps(onStep) {
  const tracks = new Map();
  function update(peers, self, dt) {
    for (const track of tracks.values()) track.seen = false;
    for (const p of peers) {
      if (p.id === self || !p.alive || p.connected === false || p.staged) continue;
      let a = tracks.get(p.id);
      if (!a || a.deaths !== p.deaths || Math.hypot(p.x-a.x, p.y-a.y, p.z-a.z) > 3) {
        a = {deaths:p.deaths, travel:0};
        tracks.set(p.id, a);
      } else {
        const moved = Math.hypot(p.x-a.x, p.z-a.z);
        const step = advanceFootstep(a.travel, moved, dt, p);
        const landed = !a.grounded && p.grounded && a.vy < -2.4 && p.crouch < .5;
        a.travel = landed ? 0 : step.travel;
        if (landed) onStep(p, 5.35, 'land');
        else if (step.speed) onStep(p, step.speed);
      }
      a.seen = true;
      a.x = p.x; a.y = p.y; a.z = p.z; a.grounded = p.grounded; a.vy = p.vy;
    }
    for (const [id, a] of tracks) if (!a.seen) tracks.delete(id);
  }
  return {update, reset: () => tracks.clear()};
}

function spatial(listener, source, map, feet) {
  const dx = source.x-listener.x, dz = source.z-listener.z;
  const ear = listener.y + eyeHeight(listener.crouch);
  const dy = source.y + (feet ? .35 : 0) - ear;
  const ray = Math.hypot(dx, dy, dz);
  const distance = feet ? Math.hypot(dx, source.y-listener.y, dz) : ray;
  if (feet && distance > STEP_RANGE) return null;
  const s = Math.sin(listener.yaw), c = Math.cos(listener.yaw);
  const pan = (dx*c - dz*s) / Math.max(1,distance);
  const rear = Math.max(0, (dx*s + dz*c) / Math.max(1,distance));
  const origin={x:listener.x,y:ear,z:listener.z};
  const occluded = ray > .1 && map?.raycast?.(origin,{x:dx/ray,y:dy/ray,z:dz/ray},ray-.05) < ray-.05;
  const path={distance, pan:Math.max(-1,Math.min(1,pan)), rear, occluded};
  if(feet) addAcousticRoutes(path,origin,{x:source.x,y:source.y+.35,z:source.z},listener.yaw,map,STEP_RANGE);
  return path;
}

export function stepSpatial(listener, actor, map) {
  return spatial(listener, actor, map, true);
}

// Resolve a confirmed contact on the same collision hulls on both clients.
// Hitscan endpoints are on a face, including the far side of a thin wall.
export function impactSpatial(listener, point, map) {
  if (Math.hypot(point.x-listener.x,point.z-listener.z)>14) return null;
  const path=spatial(listener,point,map,false);
  if (path.distance>14) return null;
  const {x,y,z}=point, eps=.003;
  if (y<eps) path.surface=map.groundSurface??'stone';
  else path.surface=map.blocks.find(b=>x>=b.minX-eps&&x<=b.maxX+eps&&z>=b.minZ-eps&&z<=b.maxZ+eps&&
    y>=b.bottom-eps&&y<=b.top+eps)?.surface??'stone';
  return path;
}

export function shotSpatial(listener, from, to, map, hitListener=false, weapon='rifle') {
  const path = spatial(listener, from, map, false);
  const {occluded}=path; // The finite-segment flyby keeps the original hitscan test.
  const ear=listener.y+eyeHeight(listener.crouch);
  addAcousticRoutes(path,{x:listener.x,y:ear,z:listener.z},from,listener.yaw,map,weapon==='sniper'?165:61);
  // Aim colours the report independently of where the shooter is heard.
  const x = to.x-from.x, z = to.z-from.z;
  const dx = listener.x-from.x, dz = listener.z-from.z;
  path.toward = (dx*x + dz*z) / Math.max(.001, Math.hypot(dx,dz)*Math.hypot(x,z));
  // Use the finite, collision-clipped segment. A shot stopping short of
  // the ear (including a hit on the listener) cannot be a pass-by.
  const y=to.y-from.y, dy=ear-from.y;
  const length=Math.hypot(x,y,z);
  if (hitListener || occluded || length<=1.8) return path;
  const u=(dx*x+dy*y+dz*z)/(length*length);
  if (u*length>1 && (1-u)*length>.8) {
    const rx=u*x-dx, rz=u*z-dz;
    const miss=Math.hypot(rx,u*y-dy,rz);
    if (miss<1.25) path.flyby={
      pan:(rx*Math.cos(listener.yaw)-rz*Math.sin(listener.yaw))/Math.max(.35,miss)*.87,
      gain:1-miss/1.25,
    };
  }
  return path;
}
