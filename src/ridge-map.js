import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {frontage} from './facades.js';
import {signPainter} from './cyber-props.js';
import {wallArt} from './wall-art.js';
import {coverAtlas} from './cover-art.js';
import {equipment} from './ridge-equipment.js';
import {lodge,meridian,cableway,shiftChange} from './ridge-life.js';
import {snowfield,drifts} from './ridge-snow.js';
import {alpine} from './ridge-alpine.js';
import {glazing,entry,services,trailBoard} from './ridge-craft.js';
import {stationFinish} from './ridge-finish.js';
import {ridgeArray} from './ridge-array.js';

const PI=Math.PI, half=PI/2;
const ice=0xd9e5ed, steel=0x455567, shadow=0x293947, orange=0xe36526, ember=0xad3b18, slate=0x63798a;
const bounds={minX:-26,maxX:26,minZ:-24,maxZ:24};
export const defaultSpawn={x:1.6,z:20.6,yaw:0};
export const shots={
  vista:{x:2.8,z:19.6,y:2.2,yaw:.12,pitch:.16,fov:65},
  facade:{x:2.6,z:12.2,y:1.85,yaw:.72,pitch:.15},
  lane:{x:-23.6,z:9.0,y:1.62,yaw:-.04,pitch:.06},
  quay:{x:19.4,z:16.0,y:2.25,yaw:.25,pitch:.10},
};

function solid(k,x,z,w,d,top,color,bottom=0,mat='metal'){
  k.box(x,(top+bottom)/2,z,w,top-bottom,d,color,mat);
  k.block(x-w/2,x+w/2,z-d/2,z+d/2,top,bottom,mat);
}

const routes=[[1.4,13.5,0,11.6],[-.4,-11.2,0,11],[-18.8,0,0,38.8],[19,0,0,38.8],[0,21,half,44],[0,-21.2,half,44]];
function campus(k){
  drifts(k);
  for(const [x,z,angle,length,colLen] of [[0,-24.25,0,52.5,52.5],[0,24.25,PI,52.5,52.5],[-26.25,0,half,48.0,48.5],[26.25,0,-half,48.0,48.5]]){
    const f=frontage(k,x,z,angle);
    f.box(0,.50,0,length,1,.5,slate,'metal');
    f.box(0,1.06,0,length,.12,.52,ice,'pave');
    f.box(0,.71,.256,length,.113,.022,orange,'metal');
    const lateral=!!x;
    k.block(x-(lateral?.25:colLen/2),x+(lateral?.25:colLen/2),z-(lateral?colLen/2:.25),z+(lateral?colLen/2:.25),1.12);
    for(let u=-length/2+.42;u<length/2;u+=3.6){
      f.box(u,.565,0,.26,1.13,.56,steel,'metal');
      f.box(u,1.16,0,.32,.08,.60,ice,'pave');
    }
  }
}

function weatherMast(k,x,z,h){
  const f=frontage(k,x,z);
  for(const s of [-1,1]){
    f.rod(s*1.14,0,0,s*.45,h,0,.12,steel);
    f.rod(s*1.14,0,-1.52,s*.45,h,-.82,.1,steel);
    for(let i=0;i<7;i++){
      const u=1.14-i*.69/7,y=h*i/7;
      f.rod(s*u,y,0,-s*(u-.69/7),y+h/7,0,.055,i%2?steel:orange);
      f.rod(s*u,y,0,s*(u-.69/7),y+h/7,-1.52+i*.1,.066,steel);
    }
  }
  f.box(0,h,-.5,3,.28,2.1,steel,'metal');
  f.box(0,h+.21,-.5,3.05,.16,2.14,ice,'pave');
  for(const s of [-1,1]){
    f.box(s*1.21,h+.91,0,.26,1.29,.23,orange,'metal');
    f.box(s*1.21,h+1.58,0,.22,.21,.21,0xff9d3c,'emissive');
  }
  f.cyl(0,h+1.89,-.42,.058,.112,3.21,steel,'metal');
  f.cyl(0,h+3.51,-.42,.104,.104,.26,0xf3844c,'emissive');
  for(let i=0;i<6;i++){
    const y=h+2.85-i*.056;
    f.rod(.33*i,y,-.42,.33*(i+1),y-.056,-.42,.26-i*.021,i%2?ice:orange,'fabric',9);
  }
}

function westLink(k,signs){
  k.box(-12.0,4.425,-.6,3.0,1.85,11.54,orange,'metal');
  k.block(-13.5,-10.5,-6.4,5.2,5.35,3.5);
  k.box(-12.0,5.46,-.6,3.3,.22,11.50,ice,'pave');
  for(const s of [-1,1]){
    const f=frontage(k,-12.0,-.6,s*half);
    f.box(0,4.46,1.51,11.50,1.38,.08,shadow,'metal');
    f.box(0,3.55,1.54,11.50,.26,.18,steel,'metal');
    for(let i=0;i<9;i++){
      const u=(i-4)*1.24;
      f.box(u,4.45,1.56,1.14,1.20,.038,0x5f879b,'glass');
      f.rod(u-.54,3.82,1.62,u+.54,5.10,1.62,.065,steel);
      f.box(u-.60,4.46,1.62,.074,1.82,.12,steel,'metal');
    }
    f.box(0,4.42,1.69,3.71,1.22,.12,steel,'metal');
    signs.put(f,0,4.42,1.76,3.53,1.09,'WEST LINK','HABITAT  /  THERMAL','#f8dca3',{arrow:s>0?'right':'left'});
    f.rod(-5.74,3.60,1.56,5.74,3.60,1.56,.11,steel);
    for(let i=-5;i<=5;i+=2.5)f.box(i,3.62,1.57,.12,.30,.28,orange,'metal');
  }
}

function cabin(k,signs,atlas,finish,x,z,w,d,h,color,title,code){
  solid(k,x,z,w,d,h,color);
  k.box(x,.45,z,w+.09,.9,d+.09,steel,'metal');
  k.box(x,h-.07,z,w+.28,.24,d+.28,shadow,'metal');
  k.box(x,h+.12,z,w+.32,.17,d+.32,ice,'pave');
  // Four corner structural columns placed once (below the roofline fascia) so corners never double-draw or Z-fight with the roof.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    k.box(x+sx*(w/2-.04),(h-.18)/2,z+sz*(d/2-.04),.24,h-.18,.24,steel,'metal');
  }
  for(const yaw of [0,PI,half,-half]){
    const f=frontage(k,x,z,yaw),side=Math.abs(yaw)===half;
    const width=side?d:w,v=(side?w:d)/2;
    for(let i=-width/2+.36;i<width/2-.32;i+=.68){
      const y0=side?(Math.abs(i)<1.38?2.26:.92):(Math.abs(i+width*.23)<1.12?2.70:.92);
      const y1=h-.20;
      if(y1>y0+.05)f.box(i,(y0+y1)*.5,v+.012,.036,y1-y0,.04,x< -8?ember:slate,'metal');
    }
    const y=h-1.36;
    f.box(0,y,v+.025,width-.46,1.34,.12,shadow,'metal');
    const n=Math.floor(width/1.5),gap=(width-.8)/n;
    for(let i=0;i<n;i++){
      const u=(i-(n-1)/2)*gap;
      const lit=glazing(atlas,f,u,y,v+.09,gap-.11,i+code);
      finish?.windowBay(f,u,y,v+.09,lit);
    }
    f.box(0,y-.67,v+.10,width-.35,.08,.18,ice,'pave');
    const r=random(code*87+Math.floor(yaw*713));
    for(let i=0;i<9;i++){
      const u=(r()-.5)*(width-.37),len=.08+.32*r()**2;
      f.cyl(u,h+.022-len/2,v+.13,.042,0,len,0xc3ddeb,'pave',5);
    }
    for(const s of [-1,1]){
      const u=s*(width/2-.08);
      f.box(u,1.38,v+.095,.11,1.92,.03,orange,'metal');
      for(let j=0;j<4;j++)f.box(u,.71+j*.31,v+.116,.11,.13,.016,ice,'metal');
    }
    if(!side){
      const u=-width*.23;
      f.box(u,1.29,v+.055,2.16,2.56,.10,steel,'metal');
      f.box(u,1.23,v+.115,1.86,2.36,.06,shadow,'metal');
      f.box(u,1.19,v+.150,.055,2.36,.025,slate,'metal');
      entry(f,u,v);
      finish?.porch(f,u,v);
      signs.put(f,width*.21,1.84,v+.055,width*.39,1.03,title,'FROST PEAK   /   0'+code,'#f6c985',{panel:'#233342'});
    }else{
      if(code!==2||yaw!==half)services(f,width,v,h-2.56,x<0);
      f.box(0,1.66,v+.04,2.68,1.16,.12,steel,'metal');
      for(let i=0;i<6;i++)f.tilt(0,1.18+i*.17,v+.12,2.50,.07,.12,slate,'metal',.31);
      for(const s of [-1,1])f.rod(s*1.46,.17,v+.09,s*1.46,h-2.14,v+.09,.07,steel);
    }
  }
  if(x< -8)return lodge(k,x,z,w,d,h);
  if(x>8)return meridian(k,x,z,h,w*.44);
  for(const sx of [-1,1]){
    const cx=x+sx*w*.26;
    k.box(cx,h+.54,z,1.65,.78,1.15,slate,'metal');
    k.box(cx,h+.96,z,1.73,.11,1.25,ice,'pave');
    for(let j=-3;j<=3;j++)k.box(cx+j*.2,h+.55,z+.58,.068,.48,.04,shadow,'metal');
  }
  const pole=x+w*.34,bay=z+d*.30;
  k.cyl(pole,h+.40,bay,.18,.31,.48,steel,'metal',8);
  k.cyl(pole,h+1.76,bay,.035,.08,3.0,steel,'metal',8);
  k.cyl(pole,h+3.23,bay,.072,.065,.22,orange,'metal',8);
  if(code%2===0){
    for(let i=0;i<4;i++){
      const a=i*half+.41,dx=pole+.58*Math.sin(a),dz=bay+.58*Math.cos(a);
      k.rod(pole,h+2.93,bay,dx,h+2.93,dz,.03,steel);
      k.sphere(dx,h+2.93,dz,.15,.13,.14,i%2?shadow:orange,'metal',1);
    }
  }else{
    for(let i=0;i<4;i++)k.box(pole,h+2.62-i*.26,bay,1.02+.20*i,.048,.085,steel,'metal');
  }
}

function telescope(k,signs){
  const z=-1.0, width=1.8, depth=4.8;
  const body=new T.BoxGeometry(1,1,1), panel=new T.PlaneGeometry(1,1);
  // The flush tiles replace the ±Z faces; no recesses or layered coplanar faces.
  body.setIndex(Array.from(body.index.array.slice(0,body.groups[4].start)));
  body.clearGroups();
  for(const s of [-1,1]){
    const x=s*2.8;
    k.block(x-width/2,x+width/2,z-depth/2,z+depth/2,3.90,0,'metal');
    k.box(x,.23,z,width,.46,depth,shadow,'metal');
    k.mesh(body,x,2.02,z,width,3.12,depth,0,0,0,slate,'metal','pier-shell');
    k.box(x,3.74,z,width,.32,depth,steel,'metal');
    for(const side of [-1,1]){
      const f=frontage(k,x,z,side>0?0:PI), access=s===side;
      const tile=(l,r,b,t,c)=>f.geo(panel,(l+r)/2,(b+t)/2,depth/2,c,'metal',r-l,t-b);
      tile(-.9,.9,3.06,3.58,slate);
      tile(-.9,.9,2.82,3.06,access?orange:steel);
      tile(-.9,.9,.46,.70,steel);
      tile(-.9,-.70,.70,2.82,steel);
      tile(.70,.90,.70,2.82,steel);
      tile(-.70,-.61,.70,2.82,shadow);
      tile(.61,.70,.70,2.82,shadow);
      if(access){
        const door=0x8da4b1;
        const strip=(b,t,l=-.61,r=.61,c=door)=>{
          if(l>-.61)tile(-.61,l,b,t,door);
          tile(l,r,b,t,c);
          if(r<.61)tile(r,.61,b,t,door);
        };
        tile(-.61,.61,.70,.82,shadow);
        strip(.82,.98);
        strip(.98,1.12,-.61,-.42,slate);
        strip(1.12,1.46);
        strip(1.46,1.56,.28,.51,shadow);
        strip(1.56,1.67,.28,.51,steel);
        strip(1.67,1.77,.28,.51,shadow);
        strip(1.77,2.21);
        strip(2.21,2.28,-.27,.27,steel);
        strip(2.28,2.35,-.27,.27,0xdcb16e);
        strip(2.35,2.43,-.27,.27,steel);
        strip(2.43,2.61,-.61,-.42,slate);
        strip(2.61,2.70);
        tile(-.61,.61,2.70,2.82,shadow);
      }else{
        let below=.70;
        for(let j=0;j<4;j++){
          const y=1.04+j*.36;
          tile(-.61,.61,below,y,shadow);
          tile(-.61,.61,y,y+.08,0x79909d);
          tile(-.61,.61,y+.08,y+.22,slate);
          below=y+.22;
        }
        tile(-.61,.61,below,2.82,shadow);
      }
    }
  }
  panel.dispose();body.dispose();
  solid(k,0,z,7.4,4.8,5.0,slate,3.9);
  for(const side of [-1,1]){
    const f=frontage(k,0,z,side>0?0:PI);
    f.box(0,4.46,2.409,5.77,.89,.036,shadow,'metal');
    signs.put(f,0,4.46,2.429,5.62,.80,side>0?'FROST PEAK':'ARRAY 01',
      side>0?'ARRAY  01    /    3 840 M':'DRIVE SERVICE   /   AZ + EL','#ffb760');
  }
  ridgeArray(k,z);
}

// Dual-approach elevated arctic snowcat loading deck (0 -> 0.74 -> 1.48).
function loadingDeck(k,x,z,topW,topD,stepW,stepD,label,signs){
  solid(k,x,z,topW,topD,1.48,0x8cabb9);
  k.box(x,1.45,z,topW-.12,.08,topD-.12,0x8ca3b3,'metal');
  k.box(x,1.38,z,topW+.05,.12,topD+.05,orange,'metal');
  for(const s of [-1,1]){
    const sz=z+s*(topD/2+stepD/2);
    solid(k,x,sz,stepW,stepD,.74,slate);
    k.box(x,.71,sz,stepW+.04,.08,stepD+.04,ice,'pave');
    k.box(x,.59,sz+s*(stepD/2-.01),stepW-.1,.12,.06,orange,'metal');
    const riser=frontage(k,x,sz+s*stepD/2,s>0?0:PI);
    for(const t of [-1,1])riser.tilt(t*.16,.31,.008,.38,.065,.016,ice,'metal',0,-t*.49);
  }
  const f=frontage(k,x,z,x<0?half:-half);
  signs.put(f,0,.80,topW/2+.03,2.2,.56,label,'LOADING DECK  ·  1.48 M','#f8dca3',{panel:'#233342'});
}

function supplies(k,x,z,w,d,h){
  const low=h<1;
  solid(k,x,z,w,d,h,low?0xff9d49:0x81a9b9);
  // Snow cap sits cleanly proud of the container roof (+2cm) so roof & cap never Z-fight.
  k.box(x,h-.02,z,w+.03,.08,d+.03,ice,'pave');
  // Bright straps over the dark rim terminate under the snow cap.
  for(const s of [-1,1]){
    k.box(x+s*w*.36,(h-.05)*.5,z,.14,h-.05,d+.074,low?ice:orange,'metal');
    for(const side of [0,half]){
      const f=frontage(k,x,z,side+(s>0?0:PI)),width=side?d:w,v=(side?w:d)/2;
      // Mitered perimeter rim bars (Z-side spans corners, X-side tucks inside) eliminate corner overlap.
      const barW=side?d-.03:w+.044;
      for(const y of [.09,h-.14])f.box(0,y,v,barW,.09,.044,shadow,'metal');
      const ribH=Math.max(.12,h-.334), ribY=.142+ribH*.5;
      for(const t of [-1,1])f.box(t*width*.23,ribY,v+.004,.075,ribH,.026,steel,'metal');
      f.box(0,ribY,v+.004,.52,.16,.026,shadow,'metal');
      f.box(0,ribY+.026,v+.019,.37,.055,.018,ice,'metal');
    }
  }
}

const spawns=[
  defaultSpawn,
  {x:-1.0,z:-21.6,yaw:-half},
  {x:-14.8,z:21.4,yaw:half},
  {x:17.6,z:20.6,yaw:half},
  {x:-23.4,z:20.8,yaw:0},
  {x:23.4,z:20.8,yaw:0},
  {x:-23.6,z:6.4,yaw:PI},
  {x:-23.6,z:-1.4,yaw:0},
  {x:-23.6,z:-17.6,yaw:-half},
  {x:-15.4,z:-21.4,yaw:half},
  {x:5.2,z:-21.4,yaw:half},
  {x:15.8,z:-21.4,yaw:-half},
  {x:23.4,z:-20.6,yaw:PI},
  {x:23.6,z:-6.2,yaw:0},
  {x:23.6,z:4.8,yaw:PI},
  {x:-5.4,z:21.0,yaw:-half},
];

export function createMap(scene,options={}){
  const k=worldKit(scene,options),signs=options.batchGeometry===false?{put(){}}:signPainter(k.world,k.paintTexture);
  k.world.name='Frost Peak / listening station';
  const atlas=options.batchGeometry===false?null:coverAtlas(k,'Frost Peak / field instruments');
  const finish=atlas?stationFinish():null;
  k.withArt('snowfield',()=>campus(k));
  for(const row of [
    [-11.8,9.2,7.6,8.0,5.6,0xb23936,'HABITAT',2],
    [-12.2,-9.8,7.2,6.8,7.0,0x973137,'THERMAL',3],
    [11.6,-8.8,7.8,8.4,6.2,0x28797c,'TELEMETRY',4],
    [12.8,10.2,6.4,7.6,5.3,0x296573,'RELAY',5],
    [-1.0,-17.2,7.4,4.2,5.4,slate,'BATTERY',6],
  ])k.withArt(row[6],()=>cabin(k,signs,atlas,finish,...row));
  k.withArt('collector',()=>telescope(k,signs));
  k.withArt('west-link',()=>westLink(k,signs));
  k.withArt('loading-decks',()=>{
    loadingDeck(k,-19.2,-.4,3.6,4.6,3.0,1.8,'DECK 01',signs);
    loadingDeck(k,19.4,1.6,3.6,4.6,3.0,1.8,'DECK 02',signs);
  });
  k.withArt('wind-stations',()=>{
    cableway(k);
    weatherMast(k,23,-29,17);
    weatherMast(k,6,28,16);
  });
  k.withArt('shift-change',()=>shiftChange(k));
  for(const [i,unit] of [
    [-3.8,13.8,4.4,2.2,2.65,'receiver'],[4.8,-11.4,4.2,2.2,2.55,'sampler','aurora'],
    [-6.2,4.2,2.2,4.0,2.55,'receiver'],[6.4,3.4,2.2,4.0,2.55,'thermal'],
    [-9.0,20.6,2.2,4.2,2.60,'thermal'],[8.2,20.6,2.2,4.2,2.60,'stores','SOUTH'],
    [-9.6,-20.6,2.2,4.2,2.60,'stores','NORTH'],[9.4,-20.6,2.2,4.2,2.60,'thermal','twin'],
    [-22.2,11.6,4.2,2.2,2.60,'sampler'],[-22.2,-12.0,4.2,2.2,2.60,'thermal'],
    [22.2,-11.6,4.2,2.2,2.60,'stores','EAST'],[22.2,12.2,4.2,2.2,2.60,'sampler','shelf'],
  ].entries())k.withArt('station/'+unit[5]+'-'+i,()=>equipment(k,atlas,unit));
  k.withArt('supplies',()=>{
    for(const [x,z,w,d,h] of [
      [-5.2,-6.2,2.4,2.6,1.24],[5.2,-5.6,2.6,2.0,.78],
      [-1.0,7.6,2.8,1.8,.78],[12.4,-1.8,2.6,1.8,1.24],
      [-19.2,16.8,3.2,1.8,1.24],[19.2,-16.8,3.2,1.8,1.24],
    ])supplies(k,x,z,w,d,h);
  });
  if(atlas)k.withArt('trail-boards',()=>{
    trailBoard(atlas,frontage(k,-3.8,14.9),true);
    trailBoard(atlas,frontage(k,-3.8,12.7,PI),false);
  });
  const extras=atlas?[k.withArt('snow-ridges',()=>alpine(k,bounds)),signs.flush(),atlas.flush()]:[];
  if(options.batchGeometry!==false){
    extras.push(k.withArt('snowfield',()=>snowfield(k,routes,finish.porches)));
    const wa=wallArt(k,'Frost Peak');
    const panel=(url,x,y,z,yaw,w,h)=>{
      const f=frontage(k,x,z,yaw);
      f.box(0,y,0,w+.08,h+.08,.026,shadow,'metal');
      wa.poster(url,f.px(0,.021),y,f.pz(0,.021),yaw,w,h,{roughness:.68,metalness:.14});
    };
    k.withArt('station-graphics',()=>{
      // One alpine expedition poster at the habitat.
      panel('/art/ridge/poster-observatory.jpg',-7.92,1.98,11.6,half,1.44,1.92);
      for(const s of [-1,1])wa.decal('/art/ridge/graffiti-wolf.png',-6.2+s*1.105,1.32,4.2,s*half,1.94,2.00,{opacity:.96,roughness:.88});
    });
    extras.push(wa.flush());
  }
  const stat=k.flush();
  finish?.finish(k.world);
  const readyList=[];
  for(const s of extras){stat.batches+=s.batches;stat.triangles+=s.triangles;if(s.ready)readyList.push(s.ready);}
  const ready=readyList.length?Promise.all(readyList):undefined;
  const collision=collisionWorld(k.blocks,bounds);
  return {bounds,blocks:k.blocks,groundSurface:'snow',stat,ready,spawnPoints:spawns.filter(p=>!collision.blocked(p.x,p.z,.45)),...collision};
}
