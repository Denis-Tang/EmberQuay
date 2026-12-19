import * as T from 'three';
import {random} from './world-kit.js';
import {plantBed} from './garden-botany.js';

const collections = {
  ORCHIDS: {seed:21, label:'Phalaenopsis', trim:0xc96086, panel:'#713953', tint:'#ffdcca', petals:[0xb3326c,0xe45185,0xf98b98,0xffdac5]},
  FERNS: {seed:72, label:'Nephrolepis', trim:0x5f9443, panel:'#28543b', tint:'#dfffab', petals:[0x648831,0x84bc31,0xcbe37d,0xe3e98c]},
  CITRUS: {seed:119, label:'Citrus sinensis', trim:0xe59936, panel:'#7b4d24', tint:'#fff0ad', petals:[0xeb591d,0xff802e,0xffae27,0xffdc57]},
  PALMS: {seed:55, label:'Chamaedorea', trim:0x178e96, panel:'#185568', tint:'#b8f5f4', petals:[0x108773,0x37bd8b,0xffbc44,0xffec9f]},
};

export function gallery(x,z) {
  return x<0 ? (z>0?'ORCHIDS':'FERNS') : (z>0?'CITRUS':'PALMS');
}
export const collection=key=>collections[key];

// Solid returns at the corners keep cross-corner sightlines closed even
// though the plants and the transparent panes do not provide cover.
export function caseBody(k,[x,z,w,d,h],depth,lo,hi,frame) {
  k.box(x,h/2,z,w-2*depth,h,d-2*depth,0x285050,'metal');
  k.box(x,lo/2,z,w,lo,d,frame,'metal');
  k.box(x,(hi+h)/2,z,w,h-hi,d,frame,'metal');
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    k.box(x+sx*(w-depth)/2,(lo+hi)/2,z+sz*(d-depth)/2,depth,hi-lo,depth,frame,'metal');
  }
}

const pane = new T.PlaneGeometry();
export function glazing(material) {
  Object.assign(material,{transparent:true,opacity:.19,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  const base = material.onBeforeCompile;
  material.customProgramCacheKey = ()=>'garden-glazing';
  material.onBeforeCompile = (shader,renderer)=>{
    base(shader,renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 eye = normalize(cameraPosition-qP);
      vec3 n = normalize(qN);
      vec3 ray = reflect(-eye,n);
      float edge = pow(1.-clamp(abs(dot(eye,n)),0.,1.),5.);
      float sky = smoothstep(-.12,.14,ray.y);
      vec3 daylight = mix(vec3(.62,.83,1.),vec3(.045,.29,.74),smoothstep(.0,.6,ray.y));
      vec3 env = mix(vec3(.09,.16,.17),daylight,sky);
      // Intersect the reflected ray with the central dome's ellipsoid. Its
      // ribs and rim move in perspective rather than sticking to the pane.
      vec3 radii = vec3(11.03,6.8,11.03);
      vec3 o = (qP-vec3(0.,6.4,0.))/radii;
      vec3 d = normalize(ray/radii);
      float b = dot(o,d), disc = b*b-dot(o,o)+1.;
      float t = -b-sqrt(max(disc,0.));
      vec3 hit = o+d*t;
      float rib = abs(sin(8.*atan(hit.z,hit.x)))*length(hit.xz);
      float aa = clamp(fwidth(rib),.015,.19);
      float rail = 1.-smoothstep(.03,.065+aa,rib);
      float rim = 1.-smoothstep(.02,.055,abs(hit.y));
      float dome = smoothstep(.0,.025,disc)*step(.01,t)*smoothstep(-.04,.0,hit.y);
      env = mix(env,mix(vec3(.12,.35,.47),vec3(.94,.95,.88),max(rail,rim)),dome*.76);
      // Distant mullions and tiny flower details merge into the skylight
      // reflected by the glass. Keep nearby leaves clearly visible.
      float haze = smoothstep(5.,21.,length(cameraPosition-qP))*(1.-abs(n.y));
      outgoingLight = mix(env,vec3(.17,.28,.31),haze*.64);
      diffuseColor.a = .068 + .05*sky + .36*edge + .32*haze;
      #include <opaque_fragment>`);
  };
}

// A pitched glass lid rather than an opaque shelf above the plants.
const gable = new T.BufferGeometry();
gable.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,0,1,0],3));
gable.computeVertexNormals();
export function lantern(k,[x,z,w,d,h]) {
  const yaw = w>=d ? 0 : Math.PI/2;
  const length = Math.max(w,d), run = Math.min(w,d)/2, rise = .43;
  const slope = Math.atan2(rise,run), span = Math.hypot(run,rise);
  const frame = 0x396465;
  const point = (u,y,v)=>[x+u*Math.cos(yaw)+v*Math.sin(yaw),y,z-u*Math.sin(yaw)+v*Math.cos(yaw)];
  const rotation = new T.Euler();
  for (const side of [-1,1]) {
    rotation.set(-Math.PI/2+side*slope,yaw,0,'YXZ').reorder('XYZ');
    k.mesh(pane,...point(0,h+rise/2,side*run/2),length,span,1,rotation.x,rotation.y,rotation.z,0xbcefff,'water');
    k.mesh(gable,...point(side*length/2,h,0),run*2,rise,1,0,yaw+Math.PI/2,0,0xbcefff,'water');
    const bays = Math.ceil(length/1.35);
    for (let i=0;i<=bays;i++) {
      const u = length*(i/bays-.5);
      k.rod(...point(u,h,side*run),...point(u,h+rise,0),.028,frame,'metal');
    }
  }
  k.box(x,h+rise,z,length+.08,.067,.075,0xb89153,'metal',yaw);
}

export function glasshouse(atlas,f,key,len,lo,hi,depth,bays,showLabel=true) {
  const {seed,trim,label} = collection(key);
  const rng = random(seed+Math.round(10*f.x+47*f.z));
  const w = len-2*depth, h = hi-lo, bay = w/bays, mid = (hi+lo)/2;
  // Shade below the sill and a pool of diffuse daylight near the clerestory.
  atlas.panel(f,0,mid,-depth+.005,w,h,'shade',ctx=>{
    const light = ctx.createRadialGradient(250,64,0,256,0,345);
    light.addColorStop(0,'#7c997a'); light.addColorStop(.51,'#35594b'); light.addColorStop(1,'#102d28');
    ctx.fillStyle=light; ctx.fillRect(0,0,640,320);
  },{tw:256,th:128});
  f.geo(pane,0,mid,-.009,0xa1d9e4,'water',w,h,1);
  f.box(0,lo+.045,-depth*.5,w,.09,depth*.88,0x543d30,'stone');
  f.box(0,lo+.055,.012,w+.05,.11,.045,0x80502e,'wood');
  f.box(0,hi-.045,-depth*.53,w,.07,depth*.24,0x9b8967,'metal');
  plantBed(atlas,f,key,rng,w,lo,h,depth);
  if (showLabel && len>=3.4) {
    f.box(0,.51,.044,1.06,.32,.045,0xc89047,'metal');
    atlas.panel(f,0,.51,.071,1,.27,'label-'+key,ctx=>{
      ctx.fillStyle='#153936'; ctx.fillRect(0,0,640,320);
      ctx.fillStyle='#ffe5a6'; ctx.textAlign='center';
      ctx.font='bold 54px sans-serif'; ctx.fillText('S B   /   0'+seed,320,96);
      ctx.font='italic 94px Georgia, serif'; ctx.fillText(label,320,240,580);
    },{tw:384,th:112});
  }
  for (let i=0; i<=bays; i++) {
    const u = i*bay-w/2;
    f.box(u,mid,0,.064,h,.056,0x526c67,'metal');
    f.box(u,lo+.13,.008,.08,.095,.072,0xbf905e,'metal');
    if (i===bays) break;
    const x = u+bay*.5;
    const brace=(a,b,c,d)=>f.tilt((a+c)/2,(b+d)/2,.011,Math.hypot(a-c,b-d),.036,.022,trim,'metal',0,Math.atan2(d-b,c-a));
    if (key==='ORCHIDS') {
      const arch=t=>[x+Math.cos(t)*bay*.48,hi-.33+Math.sin(t)*.29];
      for (let j=0;j<8;j++) brace(...arch(j*Math.PI/8),...arch((j+1)*Math.PI/8));
    } else if (key==='CITRUS') {
      f.box(x,hi-.18,.011,bay-.055,.045,.025,trim,'metal');
      f.box(x,hi-.09,.012,.054,.17,.025,trim,'metal');
    } else {
      for (const s of [-1,1]) brace(x,hi-.04,x+s*bay*.48,hi-.29);
      if (key==='PALMS') f.box(x,hi-.29,.011,bay*.96,.043,.025,trim,'metal');
    }
  }
}
