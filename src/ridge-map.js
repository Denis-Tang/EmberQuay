import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {frontage} from './facades.js';
import {signPainter} from './cyber-props.js';
import {artCatalogFor} from './art-catalog.js';

const PI=Math.PI, tau=2*PI, half=PI/2;
const ice=0xd9e5ed, steel=0x455567, shadow=0x293947, orange=0xe36526, ember=0xad3b18, slate=0x63798a;
const bounds={minX:-29,maxX:29,minZ:-26,maxZ:26};
export const defaultSpawn={x:-1.6,z:22.2,yaw:-.08};
export const shots={
  vista:{x:-2.6,z:22.4,y:2.2,yaw:-.12,pitch:.19,fov:65},
  facade:{x:-5.7,z:16.1,y:1.7,yaw:.67,pitch:.17},
  lane:{x:-22.4,z:15.7,y:1.61,yaw:-.14,pitch:.09},
  quay:{x:12.4,z:17.8,y:2.35,yaw:.56,pitch:.16},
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
      const c= pigment.clone().lerp(new T.Color(0xb4d0e5),haze);
      p.push(v.x,v.y,v.z);colors.push(c.r,c.g,c.b);
    }
  }
  for(const [radius,height,count] of [[62,13,215],[98,34,367],[148,60,431]]){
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
  k.box(0,-.37,0,72,.74,66,0xc6d5e1,'pave');
  for(const [x,z,angle,length] of [[0,-26.2,0,58.8],[0,26.2,PI,58.8],[-29.2,0,half,52],[29.2,0,-half,52]]){
    const f=frontage(k,x,z,angle);
    f.box(0,.50,0,length,1,.4,slate,'metal');
    f.box(0,1.06,0,length,.12,.46,ice,'pave');
    f.box(0,.71,.207,length,.113,.029,orange,'metal');
    const lateral=!!x;
    k.block(x-(lateral?.2:length/2),x+(lateral?.2:length/2),z-(lateral?length/2:.2),z+(lateral?length/2:.2),1.12);
    for(let u=-length/2+.42;u<length/2;u+=3.6){
      f.box(u,.57,0,.26,1.14,.5,steel,'metal');
      f.box(u,1.16,0,.3,.08,.53,ice,'pave');
      const h=1.2+2.3*r();
      f.ball(u,h*.2,-2,2.8,h,2,slate,'stone',0);
      f.ball(u,h*.53,-2.2,2.79,h*.77,2.03,ice,'pave',0);
    }
    for(let j=0;j<34;j++){
      const u=(r()-.5)*(length+6),v=-4-r()*11,h=2+r()**2*9;
      f.cyl(u,h*.3,v,.07,.15,h*.72,0x44392f,'wood',6);
      for(let i=0;i<4;i++){
        const width=h*(.205-i*.03),y=h*(.36+i*.17);
        f.cyl(u,y,v,0,width,h*.395,0x29474a,'leaf',8);
        f.cyl(u,y+.055*h,v,0,width*.89,h*.37,0xbdcfde,'pave',8);
      }
    }
  }
  // The service road crosses the south apron and bends into the vehicle bay.
  for(const [x,z,yaw,length] of [[-.8,16,0,19],[5,2,0,18],[-21,1,0,43],[14,-18,half,25]]){
    const f=frontage(k,x,z,yaw);
    f.box(0,.0001,0,3.3,.001,length,0xbccbd8,'pave');
    for(const side of [-1,1]){
      f.box(side*.96,.002,0,.39,.006,length,0xadbfcf,'pave');
      for(let s=-length/2+.19;s<length/2;s+=.39)
        f.box(side*.96,.007,s,.31,.006,.112,0x98acbe,'pave');
      for(let s=-length/2+.56;s<length/2;s+=2.55)
        f.box(side*2.28,.004,s,.097,.009,1.13,0xbc722c,'metal');
    }
  }
  // Broken safety arc around the rotating instrument and a painted apron
  // marker. No additional geometry is included in the movement layout.
  for(let i=0;i<56;i++){
    const a=tau*i/56;
    if(Math.abs(Math.sin(a))<.38)continue;
    k.box(6.29*Math.sin(a),.012,-2+6.29*Math.cos(a),.51,.006,.115,0xc76723,'metal',a);
  }
  for(const z of [10.96,11.57])for(const s of [-1,1]){
    k.box(-.8+s*.325,.012,z,.77,.008,.164,0xc87325,'metal',-s*.51);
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
  solid(k,-13,-1.75,3.1,9.5,5.38,orange,3.47);
  k.box(-13,5.48,-1.75,3.5,.22,9.55,ice,'pave');
  for(const s of [-1,1]){
    const f=frontage(k,-13,-1.75,s*half);
    f.box(0,4.49,1.56,9.5,1.41,.086,shadow,'metal');
    f.box(0,3.53,1.59,9.5,.28,.21,steel,'metal');
    for(let i=0;i<8;i++){
      const u=(i-3.5)*1.18;
      f.box(u,4.47,1.61,1.09,1.22,.038,0x5f879b,'glass');
      f.rod(u-.52,3.82,1.68,u+.52,5.13,1.68,.07,steel);
      f.box(u-.57,4.49,1.68,.077,1.86,.143,steel,'metal');
    }
    f.box(0,4.44,1.77,3.71,1.22,.14,steel,'metal');
    signs.put(f,0,4.44,1.85,3.53,1.09,'WEST LINK','HABITAT  /  THERMAL','#f8dca3',{arrow:s>0?'right':'left'});
    f.rod(-4.73,3.58,1.62,4.73,3.58,1.62,.124,steel);
    for(let i=-4;i<=4;i+=2)f.box(i,3.61,1.63,.12,.32,.31,orange,'metal');
  }
}

function cabin(k,signs,x,z,w,d,h,color,title,code){
  solid(k,x,z,w,d,h,color);
  k.box(x,.45,z,w+.12,.9,d+.12,steel,'metal');
  k.box(x,h-.07,z,w+.37,.24,d+.37,shadow,'metal');
  k.box(x,h+.12,z,w+.41,.17,d+.41,ice,'pave');
  for(const yaw of [0,PI,half,-half]){
    const f=frontage(k,x,z,yaw),side=Math.abs(yaw)===half;
    const width=side?d:w,v=(side?w:d)/2;
    for(let i=-width/2+.1;i<width/2;i+=.63)
      f.box(i,h*.49,v,.037,h-.45,.067,color===orange?ember:slate,'metal');
    for(const s of [-1,1])f.box(s*(width/2-.14),h/2,v,.26,h,.21,steel,'metal');
    const y=h-1.38;
    f.box(0,y,v+.035,width-.46,1.38,.16,shadow,'metal');
    const n=Math.floor(width/1.47),gap=(width-.8)/n;
    for(let i=0;i<n;i++){
      const u=(i-(n-1)/2)*gap;
      f.box(u,y,v+.119,gap-.11,1.09,.048,(i+code)%5===1?0xffbc73:0x41607a,(i+code)%5===1?'emissive':'glass');
      f.box(u,y+.27,v+.151,gap-.1,.049,.032,steel,'metal');
    }
    f.box(0,y-.69,v+.13,width-.35,.088,.25,ice,'pave');
    // Snow cornices collect on the galvanized drip edge. Keep clear of doors.
    const r=random(code*87+Math.floor(yaw*713));
    for(let u=-width/2+.4;u<width/2;u+=.71+r()*.62){
      if(!side&&Math.abs(u+width*.24)<1.53)continue;
      f.ball(u,-.076,v,.55+r()*.54,.19+r()*.25,.26+r()*.29,ice,'pave',1);
    }
    for(let i=0;i<11;i++){
      const u=(r()-.5)*(width-.37),len=.085+.38*r()**2;
      f.cyl(u,h+.022-len/2,v+.172,.046,0,len,0xc3ddeb,'pave',5);
    }
    for(const s of [-1,1]){
      const u=s*(width/2-.18);
      f.box(u,1.38,v+.094,.117,1.97,.064,orange,'metal');
      for(let j=0;j<4;j++)f.box(u,.71+j*.31,v+.131,.118,.135,.026,ice,'metal');
    }
    if(!side){
      const u=-width*.24;
      f.box(u,1.29,v+.06,2.28,2.58,.15,steel,'metal');
      f.box(u,1.23,v+.16,1.95,2.38,.08,shadow,'metal');
      f.box(u,1.19,v+.207,.06,2.38,.03,slate,'metal');
      for(const s of [-1,1])f.box(u+s*.5,1.59,v+.209,.69,.48,.05,0x7c9cb1,'glass');
      f.box(u,2.65,v+.21,2.57,.14,.49,ice,'pave');
      signs.put(f,width*.21,1.84,v+.073,width*.39,1.03,title,'FROST PEAK   /   0'+code,'#f6c985',{panel:'#233342'});
    }else{
      f.box(0,1.66,v+.06,2.92,1.19,.17,steel,'metal');
      for(let i=0;i<7;i++)f.tilt(0,1.14+i*.17,v+.19,2.72,.077,.158,slate,'metal',.31);
      for(const s of [-1,1])f.rod(s*1.58,.17,v+.14,s*1.58,h-2.14,v+.14,.081,steel);
      for(const y of [.65,1.93])for(const s of [-1,1])f.box(s*1.58,y,v+.12,.233,.121,.261,orange,'metal');
    }
  }
  for(const sx of [-1,1]){
    const cx=x+sx*w*.26;
    k.box(cx,h+.54,z,1.79,.78,1.23,slate,'metal');
    k.box(cx,h+.96,z,1.87,.11,1.35,ice,'pave');
    for(let j=-3;j<=3;j++)k.box(cx+j*.2,h+.55,z+.62,.072,.49,.04,shadow,'metal');
  }
  // Rooftop monitoring equipment is staggered between buildings.
  const pole=x+w*.35,bay=z+d*.31;
  k.cyl(pole,h+.34,bay,.19,.33,.61,steel,'metal',8);
  k.cyl(pole,h+1.76,bay,.035,.082,3.02,steel,'metal',8);
  k.cyl(pole,h+3.23,bay,.075,.067,.22,orange,'metal',8);
  if(code%2===0){
    for(let i=0;i<4;i++){
      const a=i*half+.41,dx=pole+.59*Math.sin(a),dz=bay+.59*Math.cos(a);
      k.rod(pole,h+2.93,bay,dx,h+2.93,dz,.031,steel);
      k.sphere(dx,h+2.93,dz,.154,.133,.143,i%2?shadow:orange,'metal',1);
    }
  }else{
    for(let i=0;i<4;i++)k.box(pole,h+2.62-i*.26,bay,1.05+.21*i,.049,.09,steel,'metal');
  }
}

function telescope(k,signs){
  const z=-2;
  for(const s of [-1,1]){
    solid(k,s*2.76,z,1.57,4.66,3.95,steel);
    k.box(s*2.76,2.79,z,1.66,.51,4.74,orange,'metal');
    k.box(s*2.76,.22,z,1.64,.44,4.75,slate,'metal');
    for(const side of [-1,1]){
      const f=frontage(k,s*2.76,z,side>0?0:PI);
      f.box(0,1.42,2.348,1.17,1.64,.079,shadow,'metal');
      for(let j=0;j<8;j++)f.box(0,.81+j*.174,2.41,1.023,.083,.069,slate,'metal');
      for(let j=-2;j<=2;j++)f.tilt(.26*j,2.78,2.38,.083,.401,.027,shadow,'metal',0,-.47);
    }
  }
  solid(k,0,z,7.25,4.85,5,slate,3.9);
  signs.put(frontage(k,0,z),0,4.46,2.44,5.6,.85,'FROST PEAK','ARRAY  01     /     4 716 M','#ffb760');
  k.cyl(0,5.39,z,1.71,2.48,.84,orange,'metal',24);
  k.cyl(0,6.43,z,1.2,1.5,1.48,steel,'metal',24);
  // Parabolic collector, local normal (0, .6, .8). The radial panels and
  // supporting lattice share the exact same rim coordinates.
  const at=(a,r,t=0)=>[Math.cos(a)*r,9.47+.8*Math.sin(a)*r+.6*(r*r*.089+t),z-.6*Math.sin(a)*r+.8*(r*r*.089+t)];
  const tip=at(0,0,4.72);
  for(let i=0;i<32;i++){
    const a=i*tau/32,b=(i+1)*tau/32,p=[],index=[];
    for(let j=0;j<=7;j++){
      const r=j*.84;
      p.push(...at(a,r),...at(b,r));
      const v=2*j;
      if(j){index.push(v-2,v,v+1);if(j>1)index.push(v-2,v+1,v-1);}
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(index);g.computeVertexNormals();
    k.mesh(g,0,0,0,1,1,1,0,0,0,i%4===0?0xc1d1de:ice,'metal');
    const back=g.clone();back.setIndex(index.reverse());back.computeVertexNormals();
    k.mesh(back,0,0,0,1,1,1,0,0,0,slate,'metal');
    k.rod(...at(a,5.88),...at(b,5.88),.105,orange,'metal',8);
    for(const radius of [2.52,4.2,5.04])
      k.rod(...at(a,radius,.006),...at(b,radius,.006),.025,slate,'metal',5);
    if(i%2===0){
      for(let j=0;j<7;j++)k.rod(...at(a,j*.84,-.05),...at(a,(j+1)*.84,-.05),.083,steel);
      // A straight chord from the pedestal to the upper rim would intersect
      // the concave face. Anchor each brace to a recessed collar instead.
      const collar=at(a,2.1,-1.72);
      k.rod(0,6.9,z,...collar,.092,steel);
      k.rod(...collar,...at(a,4.2,-.13),.092,steel);
    }
    if(i%8===4)k.rod(...at(a,5.66),...tip,.085,steel);
  }
  k.rod(...at(0,0,4.37),...at(0,0,5.10),.51,orange,'metal',12);
  k.rod(0,6.89,z,...at(0,0,-.075),.87,slate,'metal',16);
}

const spawns=[defaultSpawn,[-24,22,-.57],[22,23,.44],[24,5,1.47],[-24,1,-1.4],
  [-25,-22,-2.46],[23,-23,2.59],[1,-22,PI],[-7,-9,-1.96],[7,7,.53],[-6,15,-.25],
  [8,-13,2.35],[12,18,.33],[-15,-21,-2.84],[-22,-11,-1.92],[25,-12,1.65]]
  .map(p=>Array.isArray(p)?{x:p[0],z:p[1],yaw:p[2]}:p);

export function createMap(scene,options={}){
  const k=worldKit(scene,options),signs=options.batchGeometry===false?{put(){}}:signPainter(k.world,k.paintTexture);
  k.world.name='Frost Peak / listening station';
  k.withArt('snowfield',()=>campus(k));
  for(const row of [
    [-13,8,9,10,5.7,orange,'HABITAT',2],[-14,-10,8,7,7.4,slate,'THERMAL',3],
    [14,-6,9,11,6.3,orange,'TELEMETRY',4],[19,13,6,8,5.3,slate,'RELAY',5],
    [4,-18,8,5,5.5,slate,'BATTERY',6],
  ])k.withArt(row[6],()=>cabin(k,signs,...row));
  k.withArt('collector',()=>telescope(k,signs));
  k.withArt('west-link',()=>westLink(k,signs));
  k.withArt('wind-stations',()=>{
    weatherMast(k,-23,-29,14);
    weatherMast(k,25,-30,17);
    weatherMast(k,6,29,16);
  });
  for(const [x,z,w,d,h] of [[-6,6,3,2,1.39],[5,13,2,3.5,1.16],[11,8,3,2,.77],[25,-4,3,4,2.9],
    [-24,8,3,5,2.61],[-21,-17,4,2,1.4],[-5,-17,3,2,1.11],[15,-18,6,3,2.76],[1,-10,2,2,.79],[-7,21,4,2.1,1.26]]){
    k.withArt('supplies',()=>{
      solid(k,x,z,w,d,h,slate);
      k.box(x,h-.04,z,w+.035,.11,d+.035,ice,'pave');
      for(const s of [-1,1]){
        k.box(x+s*w*.38,h*.5,z,.15,h,d+.08,orange,'metal');
        for(const side of [0,half]){
          const f=frontage(k,x,z,side+(s>0?0:PI)),width=side?d:w,v=(side?w:d)/2;
          for(const y of [.098,h-.15])f.box(0,y,v,width,.097,.065,steel,'metal');
          for(let j=0;j<5;j++)f.box((j-2)*width*.136,h*.47,v,.081,h-.322,.055,steel,'metal');
        }
      }
    });
  }
  const extras=options.batchGeometry===false?[]:[k.withArt('snow-ridges',()=>peaks(k.world)),signs.flush()];
  const stat=k.flush();
  for(const s of extras){stat.batches+=s.batches;stat.triangles+=s.triangles;}
  const collision=collisionWorld(k.blocks,bounds);
  return {bounds,blocks:k.blocks,stat,spawnPoints:spawns.filter(p=>!collision.blocked(p.x,p.z,.45)),...collision};
}
