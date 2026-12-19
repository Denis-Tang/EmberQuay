import * as T from 'three';
import {collisionWorld,worldKit} from './world-kit.js';
import {frontage} from './facades.js';
import {finishPavement} from './cyber-pavement.js';
import {bentGlass} from './cyber-luminous.js';
import {coloredBoxes} from './cyber-props.js';

export const iron=0x263039, edge=0x697980, recess=0x121c25, zinc=0x859199;
export const cyan=0x36e9ff, amber=0xff7624, pink=0xff1761;
const half=Math.PI/2;

// A single set of structural dimensions for movement, hitscan and the visible
// hull. Recessed machinery, cable racks and trim are built only by the client.
export function industrialDistrict(scene,options,{name,bounds,spawns,layout,dress,openAir,groundSurface}){
  const k=worldKit(scene,options);
  k.world.name=name;
  function hull(id,[x,z,w,d,top,bottom=0],paint,material='stone'){
    k.withArt(id,()=>{
      k.block(x-w/2,x+w/2,z-d/2,z+d/2,top,bottom,material);
      k.box(x,(top+bottom)/2,z,w,top-bottom,d,paint,material);
    });
  }
  layout(hull,k.block);
  const extras=[];
  let landscape;
  if(options?.batchGeometry!==false){
    const glow=coloredBoxes(k.world,name+' / lamps',2.4), glass=bentGlass(k.world);
    const line=glass.stroke;
    const scatter=(path,color,radius,power)=>line(path,color,radius,power,true);
    const light=(x,y,z,shade,intensity,range)=>{
      const point=new T.PointLight(shade,intensity,range,2);
      point.position.set(x,y,z);k.world.add(point);
    };
    const kit={k,glow,line,scatter,light,extras};
    k.withArt('drainage',()=>ground(kit,bounds,openAir));
    landscape=dress(kit);
    extras.push(glow.flush(),glass.flush());
  }
  const stat=k.flush();
  if(options?.batchGeometry!==false)finishPavement(k,openAir);
  for(const item of extras){
    stat.batches+=item.batches;
    stat.triangles+=item.triangles;
  }
  return {bounds,blocks:k.blocks,groundSurface,spawnPoints:spawns,stat,landscape,...collisionWorld(k.blocks,bounds)};
}

// Narrow drainage channels run to the sumps. Large uninterrupted surfaces
// carry the reflections. Light concrete route edges remain legible when dry.
function ground({k,glow},bounds,rain){
  const w=bounds.maxX*2,d=bounds.maxZ*2;
  k.box(0,-.10,0,w+.36,.20,d+.36,rain?0x414a60:0x515a60,'pave');
  for(const s of [-1,1]){
    for(const x of [s*4.85,s*19.05]){
      k.box(x,.004,0,.33,.008,d,0x182532,'pave');
      for(const t of [-.154,.154])k.box(x+t,.008,0,.029,.008,d,edge,'pave');
      k.box(x-s*.35,.008,0,.086,.008,d,rain?0x9e7866:0xad854b,'pave');
      for(let i=-5;i<=5;i++){
        const z=i*4.25;
        k.box(x,.009,z,.25,.009,1.04,0x37414a,'pave');
        for(let j=-2;j<=2;j++)k.box(x,.016,z+j*.186,.23,.007,.061,0x121921,'pave');
        if(i%2===0)glow.add(x,.022,z+.81,.075,.022,.22,rain?cyan:amber);
      }
    }
    for(const z of [s*18.1,s*17.95])k.box(0,.007,z,w,.014,.064,0x949286,'pave');
    for(let i=-6;i<=6;i++){
      const x=i*3.59;
      k.box(x,.005,s*21.97,2.4,.01,.21,0x202c37,'pave');
      for(let j=0;j<4;j++)k.box(x+.24*j,.012,s*21.97,.082,.008,.204,0xa48757,'pave',.46);
    }
  }
}

export function bar({glow,line},f,u,y,v,w,h,tint,radius=0){
  glow.add(f.px(u,v),y,f.pz(u,v),w,h,.045,tint,f.angle);
  if(!radius)return;
  const point=t=>[f.px(u+(w>h?w*t:0),v+.028),y+(w>h?0:h*t),f.pz(u+(w>h?w*t:0),v+.028)];
  line([point(-.5),point(.5)],tint,radius,.91);
}

export function conduit({k,line},path,r,metal,tint){
  for(let i=1;i<path.length;i++)k.rod(...path[i-1],...path[i],r,metal,'metal',8);
  if(tint)line(path,tint,r*1.54,.97);
}

// Open the two principal faces of an equipment cabinet into a set of deep
// fins. Other faces carry only corner shoes and sacrificial steel ridges.
export function cover(kit,[x,z,w,d,h],tint,step=false){
  const {k}=kit;
  const yaw=w>=d?0:half, len=Math.max(w,d), depth=Math.min(w,d);
  for(const a of [yaw,yaw+Math.PI]){
    const f=frontage(k,x,z,a), v=depth/2;
    for(const s of [-1,1]){
      f.box(s*(len/2-.115),h/2,v+.025,.20,h,.055,iron,'metal');
      for(const y of [.105,h-.105])f.box(s*(len/2-.164),y,v+.047,.297,.193,.088,edge,'metal');
    }
    f.box(0,Math.min(.18,h*.15),v+.03,len-.42,.091,.075,iron,'metal');
    if(step){
      f.box(0,h-.097,v+.033,len-.34,.116,.065,0xa67b3b,'metal');
      for(const s of [-1,1])bar(kit,f,s*(len*.5-.38),h-.096,v+.084,.36,.042,0xffbe66);
    }else{
      const u=len*.19;
      f.box(u,h*.54,v+.023,len*.33,h*.48,.046,recess,'metal');
      for(let i=-2;i<=2;i++)f.tilt(u,h*(.54+i*.081),v+.056,len*.31,h*.043,.067,edge,'metal',-.28);
      f.box(-u,h*.54,v+.025,len*.31,h*.48,.061,iron,'metal');
      bar(kit,f,-u,h*.63,v+.079,len*.16,.043,tint,.044);
      for(const s of [-1,1])f.box(s*len*.028,h*.54,v+.052,.035,h*.72,.071,zinc,'metal');
    }
  }
  for(const a of [yaw+half,yaw-half]){
    const f=frontage(k,x,z,a),v=len/2;
    const rib=depth*.34;
    f.box(0,h*.48,v+.017,depth-.18,h*.69,.04,step?0x4e565a:iron,'metal');
    for(const s of [-1,1]){
      f.box(s*rib,h*.48,v+.041,.087,h*.83,.051,edge,'metal');
      f.box(s*rib,h-.11,v+.062,.26,.12,.05,step?0xb58845:zinc,'metal');
    }
    if(!step){
      f.box(0,h*.63,v+.043,.59,.21,.052,recess,'metal');
      f.box(0,h*.66,v+.088,.47,.064,.073,zinc,'metal');
      for(const s of [-1,1])f.tilt(s*rib*.35,h*.33,v+.046,rib*.72,.087,.065,edge,'metal',0,s*.31);
    }
  }
  k.box(x,h-.065,z,w+.032,.132,d+.032,iron,'metal');
  k.box(x,h+.006,z,w-.18,.012,d-.18,step?0x80776a:edge,'metal');
  const lid=frontage(k,x,z,yaw);
  for(const s of [-1,1]){
    lid.box(s*len*.355,h+.018,0,.078,.019,depth-.21,iron,'metal');
    for(const t of [-1,1])lid.box(s*len*.38,h+.022,t*(depth/2-.16),.28,.022,.105,step?0xf0b050:iron,'metal');
  }
}

export function rail(kit,f,len,y,v,shade=edge){
  f.box(0,y+.88,v,len,.06,.06,shade,'metal');
  f.box(0,y+.43,v,len,.035,.04,shade,'metal');
  const count=Math.ceil(len/1.75);
  for(let i=0;i<=count;i++)f.box(len*(i/count-.5),y+.43,v,.046,.91,.068,iron,'metal');
}

// The groove is part of the concrete pour. Each side can be read from an
// oblique angle, including the backs used as cover in the exterior alleys.
export function plinth(kit,box,tint){
  const {k}=kit;
  const [x,z,w,d,h]=box;
  for(const a of [0,half,Math.PI,-half]){
    const along=a===0||a===Math.PI, span=along?w:d,v=(along?d:w)/2;
    const f=frontage(k,x,z,a);
    f.box(0,.16,v+.024,span,.32,.05,iron,'metal');
    f.box(0,.38,v+.012,span,.062,.025,edge,'metal');
    f.box(0,h-.165,v+.042,span+.066,.31,.085,iron,'metal');
    for(const s of [-1,1])f.box(s*(span*.5-.151),h/2,v+.024,.135,h-.16,.065,0x515b60,'metal');
    if(span<1.7)continue;
    f.box(0,h-.368,v+.049,span-.56,.17,.105,recess,'metal');
    bar(kit,f,0,h-.39,v+.106,Math.min(1.7,span-.87),.043,tint,.04);
    if(span>3) {
      const u=span*.33;
      f.box(u,h*.48,v+.032,.28,h-.99,.066,iron,'metal');
      f.box(u,h*.48,v+.056,.096,h-1.01,.062,edge,'metal');
    }
  }
}

export function cable(kit,p,q,sag,r,color=iron,tint){
  const pts=Array.from({length:10},(_,i)=>{
    const t=i/9;
    return p.map((v,j)=>v+(q[j]-v)*t-(j===1?sag*4*t*(1-t):0));
  });
  conduit(kit,pts,r,color,tint);
}
