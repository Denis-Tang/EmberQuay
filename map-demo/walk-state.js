import {eyeHeight,JUMP_SPEED,playerFits,stepPlayer} from '../src/player-collision.js';

export function startPosition(map,view) {
  const {x,z,yaw,pitch}=view;
  if(!playerFits(map,x,0,z))throw new Error('No clear ground at this viewpoint');
  return {x,y:0,z,yaw,pitch:Math.max(pitch,-.18),vx:0,vy:0,vz:0,grounded:true,crouch:0};
}

export function move(map,body,dt,side,forward,duck,jump) {
  const speed=(duck?2.25:4.7)/Math.max(1,Math.hypot(side,forward));
  const c=Math.cos(body.yaw),s=Math.sin(body.yaw);
  body.vx=(side*c-forward*s)*speed;
  body.vz=(-side*s-forward*c)*speed;
  if(jump&&body.grounded){body.vy=JUMP_SPEED;body.grounded=false;}
  if(dt>0)stepPlayer(map,body,Math.min(dt,.075),duck);
  return body.y+eyeHeight(body.crouch);
}
