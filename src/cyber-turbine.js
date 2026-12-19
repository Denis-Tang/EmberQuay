import * as T from 'three';
import {artCatalogFor} from './art-catalog.js';
import {atmosphere} from './cyber-pavement.js';
import {frontage} from './facades.js';
import {iron,zinc,edge,amber,cyan,bar,rail,cable,recess} from './cyber-architecture.js';

const pi=Math.PI, half=pi/2, tau=2*pi;
const copper=0xa36538, gunmetal=0x3a484e, cement=0x929288;

function blade(){
  // Swept blades with a pitched leading edge. A shallow stepped metal lip on
  // each vane catches the warm light on one side of the hub.
  const s=new T.Shape();
  s.moveTo(.88,.075);
  s.bezierCurveTo(1.57,-.12,2.77,-.27,4.13,.34);
  s.lineTo(4.21,1.17);
  s.bezierCurveTo(3.01,.46,2.16,.37,.88,.38);
  s.closePath();
  return new T.ExtrudeGeometry(s,{depth:.09,bevelEnabled:true,bevelSegments:1,bevelSize:.027,bevelThickness:.025,curveSegments:5});
}

function turbine(kit,x,y,z,yaw,scale,rotor,plateDepth=.11){
  const {k,line,scatter}=kit,f=frontage(k,x,z,yaw);
  const wheel=new T.InstancedMesh(rotor.geometry,rotor.material,21);
  wheel.name='Tideworks / impeller';
  wheel.rotation.set(0,yaw,0,'YXZ');
  wheel.position.set(x,y,z+.51*scale*Math.cos(yaw));
  const art=artCatalogFor(k.world);
  if(art)wheel.userData.artAuditInstances=[];
  k.world.add(wheel);
  const count=wheel.geometry.attributes.position.count;
  kit.extras.push({batches:1,triangles:wheel.count*count/3});
  const at=(u,v,d)=>[f.px(u*scale,d*scale),y+v*scale,f.pz(u*scale,d*scale)];
  const disk=(r,d,th,c,n=48)=>k.rod(...at(0,0,d),...at(0,0,d+th),r*scale,c,'metal',n);
  function orbit(r,d,a,b,tint,radius,power=1){
    const steps=Math.max(3,Math.ceil((b-a)*11));
    line(Array.from({length:steps+1},(_,i)=>{
      const t=a+(b-a)*i/steps;
      return at(r*Math.cos(t),r*Math.sin(t),d);
    }),tint,radius*scale,power);
  }
  k.withArt('turbine',()=>{
    disk(5.77,-1.43,1.58,iron,64);
    disk(5.32,.16,.14,gunmetal,64);
    disk(4.79,.31,plateDepth,recess,64);
    for(let i=0;i<wheel.count;i++){
      wheel.setMatrixAt(i,new T.Matrix4().makeRotationFromEuler(new T.Euler(.38,0,i*tau/wheel.count,'YZX')));
      wheel.setColorAt(i,new T.Color(i%3?0x3d5360:0x48596a));
      if(art)wheel.userData.artAuditInstances.push(art.record('instance',{
        instanceId:i,first:i,count:1,geometryFirst:0,geometryCount:count,material:wheel.name,materialSlot:0,
      }));
    }
    disk(1.56,.38,1.18,iron);
    disk(1.35,1.57,.22,copper);
    disk(1.18,1.8,.22,edge);
    disk(.98,2.03,.18,iron);
    disk(.79,2.2,.12,recess);
    disk(.58,2.32,.17,gunmetal);
    disk(.38,2.49,.06,iron,12);
    for(let i=0;i<24;i++){
      const a=i*tau/24;
      f.tilt(1.235*Math.cos(a),y+1.235*Math.sin(a),1.94,.191,.065,.27,iron,'metal',0,a);
    }
    for(let j=0;j<8;j++){
      const a=j*tau/8;
      const u=Math.cos(a)*1.023,v=Math.sin(a)*1.023;
      k.rod(...at(u,v,2),...at(u,v,2.29),.086*scale,zinc,'metal',6);
    }
    orbit(1.39,1.61,0,tau,amber,.078,1.17);
    orbit(.66,2.35,0,tau,0x7cedff,.034);
    orbit(4.28,.49,0,tau,0xff5909,.165,1.25);
  });
  k.withArt('turbine-rim',()=>{
    for(let j=0;j<48;j++){
      const a=j*tau/48;
      const sector=(r,d,dr,dz,c,ratio=1.01)=>{
        f.tilt(r*scale*Math.cos(a),y+r*scale*Math.sin(a),d*scale,dr*scale,r*tau/48*scale*ratio,dz*scale,c,'metal',0,a);
      };
      sector(4.68,1.06,.41,1.3,gunmetal);
      sector(5.48,.52,.56,.97,j%3===0?0x647678:0x465557,.97);
      if(j%3===0){
        sector(5.11,1.09,.99,.39,edge,.49);
        sector(5.52,1.48,.53,.41,iron,.47);
      }
      if(j%6===0)sector(5.74,1.03,.62,1.16,copper,.68);
      if(j%3===0){
        orbit(5.037,1.17,a+.036,a+tau/16-.036,amber,.21,1.51);
        orbit(4.532,1.78,a+.03,a+tau/16-.03,0xffbe74,.067,.96);
      }
    }
    const ring=Array.from({length:65},(_,i)=>at(5.05*Math.cos(tau*i/64),5.05*Math.sin(tau*i/64),1.74));
    scatter(ring,0xff650b,.55*scale,.20);
  });
  return wheel;
}


// Deep fins interrupt the roof light. A second wall stands far enough behind
// the service passage for the slot between walls to read from the ground.
function envelope(kit){
  const {k,glow,scatter}=kit;
  for(const a of [0,pi,half,-half]){
    const long=Math.abs(a)===half,span=long?54:56;
    const f=frontage(k,-Math.sin(a)*(long?27.54:a?26.6:26.56),-Math.cos(a)*(long?27.54:a?26.6:26.56),a);
    const tint=a===0||a===half?amber:cyan;
    f.box(0,16.26,-6.85,span+12,32.52,2.2,0x596469);
    f.box(0,5.02,-.37,span,.65,1.9,iron,'metal');
    f.box(0,3.76,-.45,span,.72,1.38,gunmetal,'metal');
    f.box(0,.29,.03,span,.58,.065,0x363e41,'metal');
    for(let j=-5;j<=5;j++){
      const u=j*4.94;
      f.box(u,2.02,.029,.31,2.83,.071,gunmetal,'metal');
      f.box(u,3.02,.061,3.72,.43,.131,iron,'metal');
      bar(kit,f,u,3.03,.14,2.8,.068,tint,.083);
      f.tilt(u,15.41,-1.81,2.91,24.18,3.74,j%3?0x7f8784:0x9a9a90,'stone',-.105);
      f.box(u+2.03,15.52,-4.7,1.89,25.3,1.4,iron,'metal');
      bar(kit,f,u+2.14,14.71,-3.9,1.1,18.33,tint,.24);
      f.box(u,8.62,-.14,1.67,7.72,1.19,0x777774);
      f.box(u,6.71,.42,1.15,2.78,.32,iron,'metal');
      for(let t=-3;t<=3;t++)f.tilt(u,6.69+.32*t,.68,1.03,.105,.31,edge,'metal',.44);
      if(j%3===0)scatter([[f.px(u+1.98,.4),5.9,f.pz(u+1.98,.4)],[f.px(u+1.97,.4),21.6,f.pz(u+1.97,.4)]],tint,.67,.051);
    }
    for(const y of [5.21,13.24,18.3]){
      f.box(0,y,-.14,span,.42,1.51,gunmetal,'metal');
      rail(kit,f,span,y+.19,.54);
    }
    for(const j of [-2,-1,0,1,2]){
      const u=j*9.9;
      f.rod(u,3.6,.36,u,5.47,.36,.116,copper);
    }
  }
  // The concrete ribs stop short of the centre. Warm strips recessed within
  // the roof openings throw a sequence of shadows across the east aisle.
  for(let j=-6;j<=6;j++){
    const z=j*4.8;
    k.box(0,24.06,z,63,3.2,1.22,cement);
    k.box(0,22.41,z,58,.23,1.31,gunmetal,'metal');
    for(const s of [-1,1]){
      k.box(s*17.52,26.97,z,26,.96,5.13,0x737a79);
      k.rod(s*4,22.78,z,s*12.1,17.91,z,.51,0x555c5c,'metal',8);
      k.box(s*10,21.68,z,1.4,2.06,1.32,0x5d635f);
    }
    if(j%2===0)glow.add(0,24.7,z+2.22,7.6,.71,2.63,0xffb36b);
  }
  for(const s of [-1,1]){
    k.box(s*5.96,23.62,0,1.01,3.07,60,0x4b565b);
    k.box(s*21,16.9,0,2.46,1.57,59,iron,'metal');
    for(const z of [-16,0,16])k.rod(s*21,16.9,z,s*14.3,22.6,z,.21,copper);
  }
}

// Feed each pair of risers from one continuous U bend. Its elbows share a
// tangent with the straight runs, so the pipes also hold up in the side lanes.
const elbow=new T.TorusGeometry(.82,.32,10,6,half);
function pumpBlock(kit,[x,z,w,d,h],i){
  const {k,scatter}=kit;
  const tint=i===0||i===3?0xff802c:0x65cddc;
  k.box(x,(h+20)*.5,z,w-.04,20-h,d-.04,cement);
  for(const yaw of [0,pi,half,-half]){
    const around=Math.abs(yaw)===half,len=around?d:w,v=(around?w:d)*.5;
    const f=frontage(k,x,z,yaw), n=Math.floor(len/3.34), pitch=len/n;
    f.box(0,.24,v+.023,len,.48,.049,gunmetal,'metal');
    f.box(0,3.33,v+.11,len,.54,.24,iron,'metal');
    f.box(0,5.89,v+.061,len,4.68,.15,recess,'metal');
    f.box(0,8.07,v+.69,len+.1,.44,1.48,gunmetal,'metal');
    f.box(0,7.82,v+.85,len,.14,1.44,iron,'metal');
    rail(kit,f,len,8.28,v+1.32,0xab8352);
    f.box(0,19.19,v+.29,len+.18,1.74,1.5,gunmetal,'metal');
    const inset=len*.5-1.48, y=around?4.45:4.78, pipe=v+1.12;
    const coat=i%2?0x6d7776:0x625349;
    f.rod(-inset,y,pipe,inset,y,pipe,.32,coat,'metal',10);
    for(const side of [-1,1]){
      const u=side*(inset+.82);
      f.geo(elbow,inset*side,y+.82,pipe,coat,'metal',1,1,1,side<0?pi:-half);
      f.cyl(u,(y+.82+18.85)/2,pipe,.32,.32,18.85-y-.82,coat,'metal',10);
      for(const height of [y+.98,7.45,11.89,15.6,18.26]){
        f.cyl(u,height,pipe,.39,.39,.17,iron,'metal',10);
        f.cyl(u,height+.098,pipe,.391,.391,.034,copper,'metal',10);
      }
      f.box(u,1.79,v+.039,.29,2.65,.081,0x515e61,'metal');
      for(const a of [-1,1])f.rod(u+a*.058,.48,v+.11,u+a*.058,3.28,v+.11,.036,edge);
    }
    for(let j=0;j<n;j++){
      const u=pitch*(j+.5-n*.5);
      f.tilt(u,5.78,v+.29,pitch*.46,4.4,1.02,0x72746b,'stone',.21);
      f.tilt(u,13.6,v+.58,pitch-.99,10.6,1.46,0x8a8b82,'stone',-.066);
      f.box(u,8.95,v+.68,pitch-.79,1.14,1.99,cement);
      f.box(u,9.52,v+1.22,pitch-.81,.11,.85,gunmetal,'metal');
      f.box(u,7.57,v+.79,pitch*.41,.28,.95,iron,'metal');
      bar(kit,f,u,7.54,v+1.28,pitch*.27,.097,0xffbc67,.12);
      for(const t of [-1,1]){
        f.rod(u+.16*t-.046,y,pipe,u+.16*t+.046,y,pipe,.399,edge,'metal',10);
        f.box(u+t*.37,y+.08,v+.54,.085,.89,1.27,iron,'metal');
      }
      f.rod(u,3.76,v+.21,u,3.76,pipe,.146,copper,'metal',8);
      f.rod(u,3.76,pipe,u,y,pipe,.146,copper,'metal',8);
      if(j===n-1)continue;
      const slot=u+pitch/2;
      f.box(slot,13.51,v+.13,1.23,10.07,.3,iron,'metal');
      bar(kit,f,slot,13.46,v+.40,.21,9.44,tint,.19);
      f.rod(slot-.32,8.23,v+.97,slot-.32,18.82,v+.97,.083,edge);
    }
    f.box(0,3.46,v+.35,len+.06,.3,.83,0x35404a,'metal');
    bar(kit,f,0,3.51,v+.79,len-.5,.065,tint,.071);
    if(around){
      for(const h of [5.72,6.01])f.rod(-len*.5,h,v+.98,len*.5,h,v+.98,.076,copper);
      const ladder=(i%2?.18:-.18)*len;
      for(const s of [-1,1])f.rod(ladder+s*.33,3.61,v+1.59,ladder+s*.33,9.18,v+1.59,.047,edge);
      for(let j=0;j<15;j++)f.box(ladder,3.73+.32*j,v+1.59,.66,.039,.076,0xb69361,'metal');
      for(const y of [3.6,8.03])f.box(ladder,y,v+1.1,.74,.17,1.1,iron,'metal');
    }
  }
  for(const offset of [-1.72,-.57,.57,1.72]){
    k.cyl(x+offset,21.05,z,.45,.45,4.1,edge,'metal',10);
    k.cyl(x+offset,20.32,z,.56,.56,.23,copper,'metal',10);
  }
  const px=x-Math.sign(x)*(w*.5+1.36);
  scatter([[px,6.6,z-3.5],[px,6.6,z+3.5]],tint,.53,.052);
}

function machineDeck(kit,{piers,bridge,stairs,doors,pumps,plinths}){
  const {k,glow}=kit;
  for(const [i,[x,z,w,d,h]] of doors.entries()){
    const f=frontage(k,x,z,i<2?0:pi);
    for(const s of [-1,1]){
      f.box(s*1.13,1.55,d/2+.022,2.19,3.09,.045,edge,'metal');
      f.box(s*2.34,1.77,d/2+.028,.25,3.52,.06,iron,'metal');
      f.box(s*.28,1.43,d/2+.057,.17,.52,.067,iron,'metal');
    }
    bar(kit,f,0,3.27,d/2+.052,3.28,.091,0xa1fff6,.116);
  }
  for(const [x,z,w,d,h] of plinths){
    // These stacks are the feet of pressure vessels. Leave an actual top
    // surface where the player can reach it.
    if(h<2.4||Math.abs(x)<7)continue;
    const radius=Math.min(w,d)*.42;
    k.cyl(x,h+2.06,z,radius,radius,4.14,gunmetal,'metal',16);
    for(const y of [h+.15,h+3.61,h+4.09])k.cyl(x,y,z,radius+.06,radius+.06,.185,edge,'metal',16);
    const top=11+Math.abs(x)*.23;
    for(const s of [-1,1]){
      const pipe=x+s*radius*.52;
      k.rod(pipe,h+4.09,z,pipe,top+.16,z,.176,copper,'metal',10);
      k.rod(pipe,top,z,pipe,top,Math.sign(z)*32.51,.176,copper,'metal',10);
      for(const y of [h+4.38,top-.35])k.cyl(pipe,y,z,.235,.235,.13,edge,'metal',8);
    }
  }
  for(const [j,[x,z,w,d,h]] of pumps.entries()){
    const f=frontage(k,x,z,d>w?-half:pi), n=Math.floor(Math.max(w,d)/.91);
    const v=Math.min(w,d)*.5;
    for(let i=0;i<n;i++){
      const u=.89*(i+.5-.5*n);
      f.box(u,h*.5,v+.034,.81,h-.18,.072,iron,'metal');
      f.cyl(u,h*.52,v+.038,.173,.173,h-.66,i%3?copper:edge,'metal',10);
      for(const y of [.39,h-.31]){
        f.box(u,y,v+.103,.57,.19,.23,edge,'metal');
        f.cyl(u,y+Math.sign(h*.5-y)*.24,v+.052,.215,.215,.12,gunmetal,'metal',10);
      }
      if(i===1)f.rod(u,h*.57,v+.08,u,h*.57,v+.28,.21,iron,'metal',10);
    }
    for(const t of [-1,1])f.box(0,h*.57+t*.29,v+.199,n*.895,.069,.08,gunmetal,'metal');
    f.box(0,h,v+.09,Math.max(w,d)+.13,.16,.56,edge,'metal');
    bar(kit,f,0,h-.09,v+.271,Math.max(w,d)-.13,.058,0x69e5f7,.071);
    if(j===1)continue;
    const y=5.83+j*.93;
    for(const s of [-1,1]){
      const u=s*.31;
      f.cyl(u,(h+y)/2,0,.162,.162,y-h+.17,gunmetal,'metal',10);
      f.cyl(u,h+.17,0,.225,.225,.27,iron,'metal',10);
      f.cyl(u,y-.41,0,.21,.21,.19,copper,'metal',10);
      f.rod(u,y,.15,u,y,j===3?-15:-6,.16,gunmetal,'metal',10);
    }
    f.box(0,y,-.11,1.25,.56,.71,iron,'metal');
    bar(kit,f,0,y,.252,.84,.078,0xf4a752,.092);
  }
  k.withArt('turbine',()=>{
    for(const [x,z,w,d,h] of piers){
      const side=Math.sign(x);
      for(const yaw of [0,pi]){
        const f=frontage(k,x,z,yaw),s=yaw===0?side:-side;
        f.box(0,.46,1.824,w,.92,.05,gunmetal,'metal');
        f.box(0,3.72,1.91,w+.08,.55,.25,iron,'metal');
        f.box(0,4.57,2.06,w+.42,1.15,.86,cement);
        for(const t of [-1,1]){
          f.box(t*1.29,2.14,1.84,.19,2.56,.091,iron,'metal');
          bar(kit,f,t*1.29,2.31,1.905,.055,1.45,0xff992e,.065);
        }
        f.tilt(s*1.13,11.38,1.84,1.28,13.4,1.91,0x6b716e,'stone',0,-s*.18);
        f.tilt(s*2.55,13.51,1.42,.63,11.3,1.48,edge,'metal',0,-s*.28);
        for(let j=0;j<3;j++)f.rod(s*(1.3+j*.22),5.13,2.4,s*(4.55+j*.22),19.08,2.4,.091,j?iron:copper);
      }
      k.box(x,19.36,z,w,5.48,d-.54,0x7c807d);
      for(const s of [-1,1])k.cyl(x+s*.91,21.44,z,.31,.31,3.7,iron,'metal',12);
    }
  });
  k.withArt('tide-platform',()=>{
    const [x,z,w,d,top]=bridge;
    for(const s of [-1,1]){
      const f=frontage(k,x,z,s>0?0:pi);
      f.box(0,2.24,d*.5+.012,w,.23,.072,edge,'metal');
      f.box(0,2.85,d*.5+.03,w,.14,.092,0xab733e,'metal');
      for(let j=-3;j<=3;j++)f.tilt(j*1.2,2.57,1.24,.15,.63,.167,gunmetal,'metal',0,.68*(j%2?1:-1));
      bar(kit,f,0,2.52,d*.5+.089,w-.14,.046,cyan,.064);
    }
    for(const [u,v,len,depth,h] of stairs){
      k.box(u,h-.057,v,len-.01,.111,depth+.058,copper,'metal');
      for(const s of [-1,1])glow.add(u,h-.18,v+s*(depth/2+.018),len-.23,.04,.061,amber);
    }
  });
}

export function buildTurbineHall(kit,layout){
  const {k,light,scatter}=kit;
  k.withArt('spillway',()=>envelope(kit));
  k.withArt('gallery',()=>layout.halls.forEach((b,i)=>pumpBlock(kit,b,i)));
  k.withArt('service',()=>machineDeck(kit,layout));
  const rotor={geometry:blade(),material:new T.MeshStandardMaterial({roughness:.51,metalness:.37})};
  atmosphere(rotor.material,'cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz',false);
  const south=turbine(kit,.9,11.42,-.24,0,1,rotor);
  // The north pier ends at z=-3.48. Keep the exposed cap 2 cm proud of it.
  const north=turbine(kit,.9,11.42,-3.06,pi,1,rotor,.13);
  k.withArt('pressure-lines',()=>{
    for(const s of [-1,1]){
      const x=.9+s*4.7;
      for(let i=0;i<4;i++)cable(kit,[x,17.05+i*.25,-1.94],[s*11.7,19+i*.5,11.81],4.7,.087);
      for(const z of [-14,13.41]){
        for(const d of [-.39,.39])k.rod(s*8.9,13,z+d,s*30,13,z+d,.29,gunmetal,'metal',10);
      }
      for(let j=0;j<3;j++){
        const a=s*(4.41+j*.44),b=s*(3.31+j*.37);
        scatter([[a,21,3.91],[b,6.6,6.87]],0xff9f53,.55,.044);
      }
    }
  });
  for(const args of [
    [.74,10.73,3.41,0xff7121,94,13],[.71,10.42,-6.72,0xff6a14,96,12],
    [5.36,12.78,2.81,0x5fe0ef,49,9],[-5.05,4.17,10.89,0xff8f36,88,14],[6.29,4.31,13,0x54d6ff,102,14],
    [.87,3.7,-2.36,0x47cfff,50,10],[-22.72,5.13,.8,0xff781e,94,17],
    [21.15,5.4,8.6,0x70ceea,80,18],[23.16,3.86,-1.56,0xff9e4f,53,12],
    [-.33,4.28,-15.82,0x66cddc,72,15]
  ])light(...args);
  // Both ends share one shaft. Only the vanes move, clear of the bridge.
  return {update(seconds){
    south.rotation.z=seconds*.067;
    north.rotation.z=-south.rotation.z;
  }};
}
