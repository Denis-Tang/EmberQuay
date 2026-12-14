import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {frontage} from './facades.js';
import {signPainter} from './cyber-props.js';
import {artCatalogFor} from './art-catalog.js';
import {wallArt} from './wall-art.js';

const PI=Math.PI, tau=2*PI, half=PI/2;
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
  k.block(x-w/2,x+w/2,z-d/2,z+d/2,top,bottom);
}

// Folded rock spurs, lee-side gullies and broken snow lines. One draw for all
// three distant ridges, no shadow passes or collision on the horizon.
function peaks(world){
  const r=random(7799),p=[],colors=[],sun=new T.Vector3(-.63,.69,.41).normalize();
  const normal=new T.Vector3(),edge=new T.Vector3();
  function face(a,b,c,snow){
    normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
    if(normal.y<0)normal.negate();
    const slope=normal.y+.09*r(),lit=.5+.5*normal.dot(sun);
    const pigment=new T.Color(0x526985).lerp(new T.Color(0xe2edfa),T.MathUtils.smoothstep(slope,snow-.16,snow+.16));
    pigment.multiplyScalar(.29+.84*lit);
    for(const v of [a,b,c]){
      const haze=.36*(1-T.MathUtils.smoothstep(v.y,1,26));
      const c=pigment.clone().lerp(new T.Color(0xb4d0e5),haze);
      p.push(v.x,v.y,v.z);colors.push(c.r,c.g,c.b);
    }
  }
  for(const [radius,height,count] of [[58,13,215],[94,34,367],[144,60,431]]){
    const spurs=[];
    for(let i=0;i<count;i++){
      const a=i*tau/count;
      const h=height*(.81+.12*Math.sin(9*a+height)+.068*Math.cos(17*a)+.043*Math.sin(39*a)+.054*r());
      const depth=radius*(.98+.036*r()+.042*Math.sin(13*a));
      const line=[];
      for(let j=0;j<=6;j++){
        const f=j/6,t=a+.017*Math.sin(f*6+a*13),d=depth-radius*(.24+.04*Math.cos(36*a))*(1-f)+r()*1.1;
        line.push(new T.Vector3(Math.sin(t)*d,-9+f*(h+9)+r()*1.25,-Math.cos(t)*d));
      }
      spurs.push(line);
    }
    for(let i=0;i<count;i++)for(let j=0;j<6;j++){
      const a=spurs[i],b=spurs[(i+1)%count],snow=.86-.082*j;
      face(a[j],b[j],a[j+1],snow);face(b[j],b[j+1],a[j+1],snow);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  mesh.name='Frost Peak / glacial cirques';
  const art=artCatalogFor(world);
  if(art)mesh.userData.artAuditRanges=[art.record('geometry',{first:0,count:p.length/3,firstVertex:0,vertexCount:p.length/3,material:'snowline',materialSlot:0})];
  world.add(mesh);
  return {batches:1,triangles:p.length/9};
}

function campus(k){
  const r=random(7352);
  k.box(0,-.37,0,66,.74,62,0xc6d5e1,'pave');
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
      const h=1.2+2.3*r();
      f.ball(u,h*.2,-2.2,2.8,h,2,slate,'stone',0);
      f.ball(u,h*.53,-2.4,2.79,h*.77,2.03,ice,'pave',0);
    }
    for(let j=0;j<28;j++){
      const u=(r()-.5)*(length+6),v=-4.2-r()*10.5,h=2+r()**2*8.5;
      f.cyl(u,h*.3,v,.07,.15,h*.72,0x44392f,'wood',6);
      for(let i=0;i<4;i++){
        const width=h*(.205-i*.03),y=h*(.36+i*.17);
        f.cyl(u,y,v,0,width,h*.395,0x29474a,'leaf',8);
        f.cyl(u,y+.055*h,v,0,width*.89,h*.37,0xbdcfde,'pave',8);
      }
    }
  }
  // Service road lanes & snowcat tread marks across the tightened courtyard.
  // Separate N-S and E-W strips cleanly so lanes never intersect coplanarly or sit within 2mm of snow.
  for(const [x,z,yaw,length,lift] of [[1.4,13.5,0,11.6,0],[-.4,-11.2,0,11,0],[-18.8,0,0,38.8,0],[19.0,0,0,38.8,0],[0,21.0,half,44,.008],[0,-21.2,half,44,.008]]){
    const f=frontage(k,x,z,yaw);
    f.box(0,.004+lift,0,3.2,.008,length,0xbccbd8,'pave');
    for(const side of [-1,1]){
      f.box(side*.92,.011+lift,0,.36,.006,length,0xadbfcf,'pave');
      for(let s=-length/2+.56;s<length/2;s+=2.6){
        const wx=f.px(side*2.05,s), wz=f.pz(side*2.05,s);
        if(Math.abs(wx+1.0)<1.7&&Math.abs(wz-7.6)<1.15)continue;
        f.box(side*2.05,.012+lift,s,.09,.008,1.05,0xbc722c,'metal');
      }
    }
  }
  // Broken safety arc around the rotating instrument at z=-1.
  for(let i=0;i<48;i++){
    const a=tau*i/48;
    if(Math.abs(Math.sin(a))<.38)continue;
    k.box(5.85*Math.sin(a),.012,-1+5.85*Math.cos(a),.48,.006,.11,0xc76723,'metal',a);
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

function cabin(k,signs,x,z,w,d,h,color,title,code){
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
      if(y1>y0+.05)f.box(i,(y0+y1)*.5,v+.012,.036,y1-y0,.04,color===orange?ember:slate,'metal');
    }
    const y=h-1.36;
    f.box(0,y,v+.025,width-.46,1.34,.12,shadow,'metal');
    const n=Math.floor(width/1.5),gap=(width-.8)/n;
    for(let i=0;i<n;i++){
      const u=(i-(n-1)/2)*gap;
      f.box(u,y,v+.09,gap-.11,1.06,.04,(i+code)%5===1?0xffbc73:0x41607a,(i+code)%5===1?'emissive':'glass');
      f.box(u,y+.26,v+.115,gap-.1,.045,.028,steel,'metal');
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
      for(const s of [-1,1])f.box(u+s*.48,1.59,v+.153,.66,.46,.04,0x7c9cb1,'glass');
      f.box(u,2.63,v+.155,2.40,.13,.32,ice,'pave');
      signs.put(f,width*.21,1.84,v+.055,width*.39,1.03,title,'FROST PEAK   /   0'+code,'#f6c985',{panel:'#233342'});
    }else{
      f.box(0,1.66,v+.04,2.68,1.16,.12,steel,'metal');
      for(let i=0;i<6;i++)f.tilt(0,1.18+i*.17,v+.12,2.50,.07,.12,slate,'metal',.31);
      for(const s of [-1,1])f.rod(s*1.46,.17,v+.09,s*1.46,h-2.14,v+.09,.07,steel);
    }
  }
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
  const z=-1.0;
  for(const s of [-1,1]){
    solid(k,s*2.8,z,1.8,4.8,3.90,steel);
    k.box(s*2.8,2.79,z,1.85,.50,4.85,orange,'metal');
    k.box(s*2.8,.22,z,1.84,.44,4.84,slate,'metal');
    for(const side of [-1,1]){
      const f=frontage(k,s*2.8,z,side>0?0:PI);
      f.box(0,1.42,2.42,1.26,1.64,.06,shadow,'metal');
      for(let j=0;j<8;j++)f.box(0,.81+j*.174,2.46,1.10,.08,.05,slate,'metal');
      for(let j=-2;j<=2;j++)f.tilt(.28*j,2.78,2.45,.08,.39,.025,shadow,'metal',0,-.47);
    }
  }
  solid(k,0,z,7.4,4.8,5.0,slate,3.9);
  signs.put(frontage(k,0,z),0,4.46,2.42,5.6,.85,'FROST PEAK','ARRAY  01     /     4 716 M','#ffb760');
  k.cyl(0,5.39,z,1.71,2.48,.84,orange,'metal',24);
  k.cyl(0,6.43,z,1.2,1.5,1.48,steel,'metal',24);
  // Parabolic collector, local normal (0, .6, .8).
  const at=(a,r,t=0)=>[Math.cos(a)*r,9.47+.8*Math.sin(a)*r+.6*(r*r*.089+t),z-.6*Math.sin(a)*r+.8*(r*r*.089+t)];
  const tip=at(0,0,4.72);
  // Uniform center hub disc (r=0..0.84) avoids 32-way pie-seam aliasing at the dish apex;
  // segmented alternating panels begin cleanly at r=0.84.
  const hubP=[],hubPb=[],hubI=[];
  for(let i=0;i<32;i++){
    const a=i*tau/32,b=(i+1)*tau/32,v=3*i;
    hubP.push(...at(a,0),...at(a,.84),...at(b,.84));
    hubPb.push(...at(a,0,-.03),...at(a,.84,-.03),...at(b,.84,-.03));
    hubI.push(v,v+1,v+2);
  }
  const hubG=new T.BufferGeometry();
  hubG.setAttribute('position',new T.Float32BufferAttribute(hubP,3));hubG.setIndex(hubI);hubG.computeVertexNormals();
  k.mesh(hubG,0,0,0,1,1,1,0,0,0,0xc1d1de,'metal');hubG.dispose();
  const hubBack=new T.BufferGeometry();
  hubBack.setAttribute('position',new T.Float32BufferAttribute(hubPb,3));hubBack.setIndex(hubI.slice().reverse());hubBack.computeVertexNormals();
  k.mesh(hubBack,0,0,0,1,1,1,0,0,0,slate,'metal');hubBack.dispose();
  for(let i=0;i<32;i++){
    const a=i*tau/32,b=(i+1)*tau/32,p=[],pb=[],index=[];
    for(let j=1;j<=7;j++){
      const r=j*.84;
      p.push(...at(a,r),...at(b,r));
      pb.push(...at(a,r,-.03),...at(b,r,-.03));
      const v=2*(j-1);
      if(j>1)index.push(v-2,v,v+1,v-2,v+1,v-1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(index);g.computeVertexNormals();
    k.mesh(g,0,0,0,1,1,1,0,0,0,i%4===0?0xc1d1de:ice,'metal');g.dispose();
    const back=new T.BufferGeometry();
    back.setAttribute('position',new T.Float32BufferAttribute(pb,3));back.setIndex(index.slice().reverse());back.computeVertexNormals();
    k.mesh(back,0,0,0,1,1,1,0,0,0,slate,'metal');back.dispose();
    k.rod(...at(a,5.88),...at(b,5.88),.105,orange,'metal',8);
    for(const radius of [2.52,4.2,5.04])
      k.rod(...at(a,radius,.006),...at(b,radius,.006),.025,slate,'metal',5);
    if(i%2===0){
      for(let j=0;j<7;j++)k.rod(...at(a,j*.84,-.13),...at(a,(j+1)*.84,-.13),.083,steel);
      const collar=at(a,2.1,-1.72);
      k.rod(0,6.9,z,...collar,.092,steel);
      k.rod(...collar,...at(a,4.2,-.13),.092,steel);
    }
    if(i%8===4)k.rod(...at(a,5.66),...tip,.085,steel);
  }
  k.rod(...at(0,0,4.37),...at(0,0,5.10),.51,orange,'metal',12);
  k.rod(0,6.89,z,...at(0,0,-.075),.87,slate,'metal',16);
}

// Dual-approach elevated arctic snowcat loading deck (0 -> 0.74 -> 1.48).
function loadingDeck(k,x,z,topW,topD,stepW,stepD,label,signs){
  solid(k,x,z,topW,topD,1.48,0x556c7d);
  k.box(x,1.45,z,topW-.12,.08,topD-.12,0x8ca3b3,'metal');
  k.box(x,1.38,z,topW+.05,.12,topD+.05,orange,'metal');
  for(const s of [-1,1]){
    const sz=z+s*(topD/2+stepD/2);
    solid(k,x,sz,stepW,stepD,.74,slate);
    k.box(x,.71,sz,stepW+.04,.08,stepD+.04,ice,'pave');
    k.box(x,.59,sz+s*(stepD/2-.01),stepW-.1,.12,.06,orange,'metal');
  }
  const f=frontage(k,x,z,x<0?half:-half);
  signs.put(f,0,.80,topW/2+.03,2.2,.56,label,'LOADING DECK  ·  1.48 M','#f8dca3',{panel:'#233342'});
}

function container(k,x,z,w,d,h,color=steel){
  solid(k,x,z,w,d,h,color);
  // Snow cap sits cleanly proud of the container roof (+2cm) so roof & cap never Z-fight.
  k.box(x,h-.02,z,w+.03,.08,d+.03,ice,'pave');
  // Orange lashing straps wrap proud of the dark rim bars (+15mm) and terminate under the snow cap.
  for(const s of [-1,1]){
    k.box(x+s*w*.36,(h-.05)*.5,z,.14,h-.05,d+.074,orange,'metal');
    for(const side of [0,half]){
      const f=frontage(k,x,z,side+(s>0?0:PI)),width=side?d:w,v=(side?w:d)/2;
      // Mitered perimeter rim bars (Z-side spans corners, X-side tucks inside) eliminate corner overlap.
      const barW=side?d-.03:w+.044;
      for(const y of [.09,h-.14])f.box(0,y,v,barW,.09,.044,shadow,'metal');
      const ribH=Math.max(.12,h-.334), ribY=.142+ribH*.5;
      for(let j=0;j<5;j++)f.box((j-2)*width*.14,ribY,v+.004,.075,ribH,.026,steel,'metal');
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
  k.withArt('snowfield',()=>campus(k));
  for(const row of [
    [-11.8,9.2,7.6,8.0,5.6,orange,'HABITAT',2],
    [-12.2,-9.8,7.2,6.8,7.0,slate,'THERMAL',3],
    [11.6,-8.8,7.8,8.4,6.2,orange,'TELEMETRY',4],
    [12.8,10.2,6.4,7.6,5.3,slate,'RELAY',5],
    [-1.0,-17.2,7.4,4.2,5.4,slate,'BATTERY',6],
  ])k.withArt(row[6],()=>cabin(k,signs,...row));
  k.withArt('collector',()=>telescope(k,signs));
  k.withArt('west-link',()=>westLink(k,signs));
  k.withArt('loading-decks',()=>{
    loadingDeck(k,-19.2,-.4,3.6,4.6,3.0,1.8,'DECK 01',signs);
    loadingDeck(k,19.4,1.6,3.6,4.6,3.0,1.8,'DECK 02',signs);
  });
  k.withArt('wind-stations',()=>{
    weatherMast(k,-21,-28,14);
    weatherMast(k,23,-29,17);
    weatherMast(k,6,28,16);
  });
  k.withArt('containers',()=>{
    for(const [x,z,w,d,h] of [
      [-3.8,13.8,4.4,2.2,2.65],[4.8,-11.4,4.2,2.2,2.55],
      [-6.2,4.2,2.2,4.0,2.55],[6.4,3.4,2.2,4.0,2.55],
      [-9.0,20.6,2.2,4.2,2.60],[8.2,20.6,2.2,4.2,2.60],
      [-9.6,-20.6,2.2,4.2,2.60],[9.4,-20.6,2.2,4.2,2.60],
      [-22.2,11.6,4.2,2.2,2.60],[-22.2,-12.0,4.2,2.2,2.60],
      [22.2,-11.6,4.2,2.2,2.60],[22.2,12.2,4.2,2.2,2.60],
    ])container(k,x,z,w,d,h,steel);
  });
  k.withArt('supplies',()=>{
    for(const [x,z,w,d,h] of [
      [-5.2,-6.2,2.4,2.6,1.24],[5.2,-5.6,2.6,2.0,.78],
      [-1.0,7.6,2.8,1.8,.78],[12.4,-1.8,2.6,1.8,1.24],
      [-19.2,16.8,3.2,1.8,1.24],[19.2,-16.8,3.2,1.8,1.24],
    ])container(k,x,z,w,d,h,slate);
  });
  const extras=options.batchGeometry===false?[]:[k.withArt('snow-ridges',()=>peaks(k.world)),signs.flush()];
  if(options.batchGeometry!==false){
    const wa=wallArt(k,'Frost Peak');
    const panel=(url,x,y,z,yaw,w,h)=>{
      const f=frontage(k,x,z,yaw);
      f.box(0,y,0,w+.08,h+.08,.026,shadow,'metal');
      wa.poster(url,f.px(0,.021),y,f.pz(0,.021),yaw,w,h,{roughness:.68,metalness:.14});
    };
    k.withArt('station-graphics',()=>{
      // Swiss Alpine expedition posters mounted on clean cabin side flanks
      panel('/art/ridge/poster-observatory.jpg',-7.92,1.98,11.6,half,1.44,1.92);
      panel('/art/ridge/poster-observatory.jpg',9.54,1.98,12.60,-half,1.44,1.92);
      panel('/art/ridge/poster-observatory.jpg',7.62,1.98,-6.40,-half,1.44,1.92);
      // Industrial telemetry & high-wind warning signboards on central windbreak containers
      panel('/art/ridge/sign-weather.jpg',-3.8,1.38,14.955,0,2.66,1.50);
      panel('/art/ridge/sign-weather.jpg',-3.8,1.38,12.645,PI,2.66,1.50);
      panel('/art/ridge/sign-weather.jpg',4.8,1.38,-10.245,0,2.66,1.50);
      panel('/art/ridge/sign-weather.jpg',4.8,1.38,-12.555,PI,2.66,1.50);
      // Arctic wolf Outpost 04 stencil spray-paint graffiti on windbreak containers
      wa.decal('/art/ridge/graffiti-wolf.png',-5.045,1.32,4.2,half,1.94,2.00,{opacity:.96,roughness:.88});
      wa.decal('/art/ridge/graffiti-wolf.png',5.245,1.32,3.4,-half,1.94,2.00,{opacity:.96,roughness:.88});
      wa.decal('/art/ridge/graffiti-wolf.png',-22.2,1.32,-10.845,0,1.94,2.00,{opacity:.96,roughness:.88});
      wa.decal('/art/ridge/graffiti-wolf.png',22.2,1.32,13.355,0,1.94,2.00,{opacity:.96,roughness:.88});
    });
    extras.push(wa.flush());
  }
  const stat=k.flush();
  const readyList=[];
  for(const s of extras){stat.batches+=s.batches;stat.triangles+=s.triangles;if(s.ready)readyList.push(s.ready);}
  const ready=readyList.length?Promise.all(readyList):undefined;
  const collision=collisionWorld(k.blocks,bounds);
  return {bounds,blocks:k.blocks,stat,ready,spawnPoints:spawns.filter(p=>!collision.blocked(p.x,p.z,.45)),...collision};
}
