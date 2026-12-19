import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {frontage} from './facades.js';
import {wallArt} from './wall-art.js';
import {lintel,eclipse} from './mesa-temples.js';
import {fallenKing} from './mesa-king.js';
import {dyehouse,dyeVat} from './mesa-dyehouse.js';
import {brokenAqueduct} from './mesa-aqueduct.js';
import {cistern} from './mesa-cistern.js';
import {lilyPool} from './mesa-pool.js';
import {createMesaMaterials} from './mesa-materials.js';
import {excavation} from './mesa-excavation.js';
import {districtCover} from './mesa-cover.js';
import {starCourt,marketShades,streetLife} from './mesa-streets.js';

const PI=Math.PI, TAU=PI*2, half=PI/2;
const sand=0xd6a771, ochre=0xb76d48, russet=0x92533c, cream=0xe4c493;
const gold=0xe5ad48, jade=0x307976, indigo=0x24465b, brick=0x953b29;
const flags=[0xc89e78,0xca9670,0xc69873,0xd1a27a,0xc9966a,0xbe8a64];

const bounds={minX:-26,maxX:26,minZ:-24,maxZ:24};
export const defaultSpawn={x:-1.4,z:20.8,yaw:0};
export const shots={
  vista:{x:-2.0,y:2.1,z:16.5,yaw:-.06,pitch:.16,fov:65},
  facade:{x:-.4,y:1.72,z:4.6,yaw:0,pitch:.24,fov:66},
  quay:{x:-23.4,y:2.1,z:7.4,yaw:-.58,pitch:.08,fov:65},
  lane:{x:18.8,y:1.62,z:14.5,yaw:.04,pitch:.06},
};

const perimeterWalls=[
  [0,-24.4,53.2,.8,3.2],
  [0,24.4,53.2,.8,1.6],
  [-26.4,0,.8,48.8,2.1],
  [26.4,0,.8,48.8,1.5],
];

const temples=[
  [-12.6,10.6,7.2,5.8,5.6,'dyehouse'],  // SW dye workshop
  [-13.0,-10.4,7.0,7.6,6.0,'cistern'],
  [12.8,10.0,6.0,7.8,4.8,'camp'],
  [13.0,-10.6,7.6,7.4,6.4,'tomb'],
  [0,-14.2,5.6,3.0,4.4,'stars'],
];

// [x, z, yaw, r, main]
const arches=[
  [0,-4.5,0,2.7,true],       // Central Sun Arch
  [-12.6,4.2,0,1.8,false],   // SW entry arch
  [7.6,8.6,0,1.7,false],     // SE court arch
  [6.2,-5.2,half,1.9,false], // NE side arch
];

// Two dual-approach sandstone terraces (0 -> 0.72 -> 1.44)
const terraces=[
  [-17.4,-.4,3.8,4.8,1.44,'oasis'],
  [-17.4,2.9,3.4,1.8,.72,'step'],
  [-17.4,-3.7,3.4,1.8,.72,'step'],
  [17.6,-.6,3.6,4.6,1.44,'gallery'],
  [17.6,-3.8,3.2,1.8,.72,'step'],
  [17.6,2.6,3.2,1.8,.72,'step'],
];

// Carvings and their regional variants share the first five layout fields.
const screenWalls=[
  [3.6,13.4,4.4,2.0,2.65,'sun'],
  [-5.6,4.8,2.0,3.8,2.65,'stair'],
  [5.8,2.2,2.0,3.8,2.65,'sun'],
  [-6.2,-6.6,3.6,2.0,2.65,'moon'],
  [-8.6,20.6,2.2,4.2,2.60,'spring'],
  [8.6,20.6,2.2,4.2,2.65,'sun','dawn'],
  [-9.2,-20.6,2.2,4.2,2.65,'moon','full'],
  [9.2,-20.6,2.2,4.2,2.65,'moon','waning'],
  [-22.2,12.0,4.2,2.2,2.55,'spring'],
  [-22.2,-12.4,4.2,2.2,2.55,'spring','pool'],
  [22.2,-12.0,4.2,2.2,2.55,'stair'],
  [22.2,17.0,4.2,2.2,2.55,'sun','dawn'],
];

const galleryPiers=[6.5,10.0,13.5].map(z=>[22.8,z,1.0,1.0,3.5]);
const galleryRoof=[19.4,10.0,7.6,8.2,4.2,3.5];

const lowCover=[
  [-2.6,8.6,2.6,1.8,.76],    // Jumpable calendar court plinth
  [4.8,-10.8,2.8,1.8,.76],   // Jumpable NE plinth
  [-4.4,-11.6,2.8,1.8,1.22],
  [12.4,2.4,2.4,1.8,1.22],
  [-19.2,16.6,3.0,1.8,1.22,'vat'],
  [19.2,-16.8,3.0,1.8,1.22],
];

// Exterior oasis palms surrounding the canyon courtyard (strictly outside play bounds -> 0 vision/collision mismatch).
const rimPalms=[
  [-32,16.5,8.2],[-32.8,13.7,6.4],[-32,-6.8,9.4],[-32.6,-16.2,7.8],
  [-16.0,-26.8,7.5],[-18.4,-27.6,5.8],[-14.5,26.6,6.8],
];

const spawns=[
  defaultSpawn,
  {x:1.6,z:-21.2,yaw:-half},
  {x:-14.6,z:21.2,yaw:half},
  {x:17.8,z:20.6,yaw:half},
  {x:-23.4,z:20.8,yaw:0},
  {x:23.4,z:21.0,yaw:half},
  {x:-23.6,z:6.4,yaw:PI},
  {x:-23.6,z:-1.4,yaw:0},
  {x:-23.6,z:-17.6,yaw:-half},
  {x:-15.4,z:-21.2,yaw:half},
  {x:-5.4,z:-21.2,yaw:-half},
  {x:15.6,z:-21.2,yaw:-half},
  {x:23.4,z:-20.6,yaw:PI},
  {x:23.6,z:-6.2,yaw:0},
  {x:23.6,z:.6,yaw:PI},
  {x:18.8,z:10.0,yaw:PI},
];

// Carry the terrace cues up to the skyline: oasis diamonds, gallery steps, central indigo.
const districtColor=x=>x<0?jade:x>0?brick:indigo;

function band(f,y,z,w,base){
  f.box(0,y,z,w,.42,.04,base);
  for(const s of [-1,1])f.box(0,y+s*.22,z,w,.05,.06,cream);
  const n=Math.max(2,Math.ceil(w/.72));
  for(let i=0;i<n;i++){
    const u=(i+.5-n/2)*w/n;
    if(base===brick)f.box(u,y,z+.024,.36,i%2?.12:.26,.02,i%2?sand:gold);
    else f.tilt(u,y,z+.024,.20,.20,.02,i%3===0?gold:sand,'stone',0,PI/4);
  }
}

function seal(f,y,z,scale){
  const diamond=(size,offset,c)=>f.tilt(0,y,z+offset,size*scale,size*scale,.018,c,'stone',0,PI/4);
  diamond(.74,0,indigo);diamond(.58,.014,cream);diamond(.44,.028,jade);
  f.ball(0,y,z+.042,.17*scale,.17*scale,.016,gold,'stone',1);
}

const districtBuildings={cistern,camp:excavation,tomb:excavation,stars:starCourt,vat:dyeVat};

// Flush ashlar masonry matching collision box bounds so vision-solid agreement stays near 100%.
function masonry(k,[x,z,w,d,h,kind],rng){
  const workshop=kind==='dyehouse';
  k.box(x,(h-.08)/2,z,w-.06,h-.08,d-.06,russet);
  const bodyH=h-.21, rows=Math.max(1,Math.ceil(bodyH/.70));
  const tint=workshop?[0xc79c6f,0xd5ad80,0xcfa576,0xcda072]:[ochre,0xbf8259,0xc0855e,0xb77851,0xb47654];
  const recess=.012;
  for(let i=0;i<rows;i++){
    const dh=bodyH/rows;
    for(const side of [-1,1])for(const cross of [true,false]){
      const length=cross?w:(d-.05), off=(cross?d:w)/2;
      if(Math.abs((cross?z:x)+side*off)>(cross?24.1:26.1))continue;
      const n=Math.max(1,Math.ceil(length/1.75)+(i%2));
      for(let j=0;j<n;j++){
        const u=(j+.5-n/2)*length/n, b=side*(off-recess);
        const thickness=.042+rng()*.016, color=tint[Math.floor(rng()*tint.length)];
        if(!workshop||i<2||(cross&&side===1&&i<4))k.box(x+(cross?u:b),(i+.5)*dh,z+(cross?b:u),length/n-.02,dh-.016,thickness,color,'stone',cross?0:half);
      }
    }
  }
  if(workshop)return dyehouse(k,x,z,w,d,h);
  k.box(x,h-.10,z,w+(h>2.2?.14:.04),.22,d+(h>2.2?.14:.04),sand);
}

function relief(f,points,depth,c){
  const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
  f.geo(g,0,0,-depth/2,c);g.dispose();
}

function gate(k,[x,z,yaw,r,main]){
  const f=frontage(k,x,z,yaw), rise=main?3.1:2.62;
  const accent=main?jade:districtColor(x);
  for(const s of [-1,1]){
    const u=s*(r+.57);
    f.box(u,rise/2,0,1.08,rise,1.26,ochre);
    for(const t of [-1,1])for(const a of [-.24,0,.24])f.box(u+a,rise/2,t*.635,.14,rise-1.00,.04,sand);
    for(const t of [-1,1]){
      const side=frontage(k,f.px(u,0),f.pz(u,0),yaw+t*half);
      for(const y of [.66,rise-.68])side.box(0,y,.545,1.22,.06,.03,sand);
      seal(side,rise/2,.555,.78);
    }
    for(const y of [.14,.38,rise-.38,rise-.12])f.box(u,y,0,1.14,.22,1.32,y===.38?accent:cream);
  }
  if(!main)return lintel(k,x,z,yaw,r,rise);
  const n=15, pt=(a,R)=>[R*Math.cos(a),rise+R*Math.sin(a)];
  {
    const fill=[[-3.76,rise],[-3.76,7.2],[3.76,7.2],[3.76,rise]];
    for(let i=0;i<=n;i++)fill.push(pt(PI*i/n,r+.42));
    relief(f,fill,1.24,russet);
  }
  // Recessed mortar core seals voussoir joints cleanly without coplanar overlaps.
  const core=[];
  for(let i=0;i<=n;i++)core.push(pt(.004+i*(PI-.008)/n,r+.04));
  for(let i=n;i>=0;i--)core.push(pt(.004+i*(PI-.008)/n,r+.89));
  relief(f,core,1.18,russet);
  for(let i=0;i<n;i++){
    const a=i===0?0:i*PI/n+.006, b=i===n-1?PI:(i+1)*PI/n-.006;
    relief(f,[pt(a,r),pt(b,r),pt(b,r+.95),pt(a,r+.95)],i===7?1.52:1.36,
      i===7?gold:i%2?0xc68d5e:sand);
    if(i!==7){
      const ia=a+.016, ib=b-.016;
      relief(f,[pt(ia,r+.62),pt(ib,r+.62),pt(ib,r+.75),pt(ia,r+.75)],1.42,i%3===1?accent:cream);
    }
  }
  {
    for(const s of [-1,1])f.box(3.56*s,5.1,0,.52,4.35,1.34,ochre);
    f.box(0,7.32,0,8.5,.56,1.72,cream);
    for(const s of [-1,1]){
      const side=frontage(k,x,z,s<0?PI:0);
      band(side,7.28,.88,8.3,indigo);
      for(const t of [-1,1])side.ball(t*2.96,6.31,.64,.32,.32,.08,gold,'stone',1);
    }
    eclipse(f);
  }
}

function buildTerrace(k,[x,z,w,d,h,kind]){
  k.box(x,h/2,z,w,h,d,ochre);
  k.box(x,h-.05,z,w+.03,.12,d+.03,sand);
  for(const angle of [0,half,PI,PI*1.5]){
    const f=frontage(k,x,z,angle), side=Boolean(angle%PI), len=side?d-.02:w+.04, depth=(side?w:d)/2+.015;
    f.box(0,.12,depth,len,.24,.03,russet);
    if(h>1.1)band(f,h-.36,depth+.006,len-.1,kind==='oasis'?jade:brick);
  }
  if(kind==='oasis'){
    // The reflecting water is a separate mesh, not part of the stone batch.
    for(const s of [-1,1]){
      k.box(x+s*(w/2-.24),h+.025,z,.24,.03,d-.35,cream);
      k.box(x,h+.025,z+s*(d/2-.28),w-.52,.03,.24,cream);
    }
  }else if(kind==='gallery'){
    // Inlaid sun-stone paving border on the East Gallery Terrace.
    k.box(x,h+.015,z,w-.55,.014,d-.65,cream,'pave');
    k.box(x,h+.026,z,w-1.2,.012,d-1.4,brick,'pave');
  }
}

function horizon(k,rng){
  const strata=[[0,1.47],[.32,1.07,0x9d4d39],[.41,.85,0xbb6646],[.47,.81,0xd58451],
    [.51,.8,0x974032],[.77,.67,0xb2583c],[.81,.7,0xc67851],[.84,.58,0x873729],
    [.93,.59,0xac5039],[.97,.63,0xce7145],[1,.60,0xd68953]];
  for(let i=0;i<54;i++){
    const a=i*TAU/54, d=46+rng()*34+14*Math.abs(Math.sin(a)), x=Math.sin(a)*d, z=Math.cos(a)*d;
    const h=9+rng()*24, w=i%4?6+rng()*9:1.5+rng()*2, sz=.63+rng()*.76;
    const outline=Array.from({length:15},(_,j)=>{
      const t=j*TAU/15, r=w*(.73+.41*rng());
      return [Math.sin(t)*r,Math.cos(t)*r*sz,(rng()-.5)*.074*h];
    });
    let prev;
    for(const [t,s,c] of strata){
      const next=outline.map(([u,v,y])=>[u*s+.6*t,h*t+y,v*s]);
      if(prev){
        const faces=[];
        for(let j=0;j<next.length;j++){
          const l=(j+1)%next.length;
          faces.push(...prev[j],...prev[l],...next[j],...next[j],...prev[l],...next[l]);
          if(t===1)faces.push(0,h,0,...next[j],...next[l]);
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(faces,3));g.computeVertexNormals();
        k.mesh(g,x,-5,z,1,1,1,0,a,0,c);g.dispose();
      }
      prev=next;
    }
  }
  k.box(0,-3.1,0,184,1,184,ochre);
}

function leaves(k,x,y,z,scale,rng,palm){
  const count=palm?14:8;
  for(let i=0;i<count;i++){
    const a=i*2.4, u=Math.cos(a), v=Math.sin(a), fall=i/count;
    const reach=.26+.65*fall+.14*rng(), height=.74-.82*fall;
    const p=(t,s,droop=0)=>{
      const d=t*reach;
      return [d*u+s*v,height*t+Math.sin(t*PI)*(palm?.28:.07)-droop,d*v-s*u];
    };
    const xyz=[], tri=(a,b,c)=>xyz.push(...a,...b,...c,...a,...c,...b);
    if(palm){
      for(let j=0;j<7;j++){
        const t=j/7, w=.048+.087*Math.sin(t*PI);
        for(const s of [-1,1]){
          const tip=Math.min(1.09,t+.27+rng()*.06);
          tri(p(t,0),p(t+1/7,0),p(tip,s*w,w*1.22));
          tri(p(t,0),p(tip,s*w,w*1.22),p(t+.19,s*w,w*.94));
        }
      }
    }else for(const s of [-1,1])tri(p(0,0),p(.38,s*.095,-.008),p(1,0));
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals();
    const tones=palm?[0x456c49,0x71814a,0x829044,0x3e603e]:[0x567955,0x48846f,0x82a472,0x609074];
    k.mesh(g,x,y,z,scale,scale,scale,0,0,0,tones[i%4],'leaf');g.dispose();
  }
}

function oasis(k,rng){
  for(const [x,z,h] of rimPalms){
    k.cyl(x,h/2,z,.15,.25,h,0x7b4c36,'stone',8);
    for(let i=1;i<14;i++){
      const t=i/14, w=.25-.10*t;
      k.cyl(x,h*t,z,w+.024,w,.11,0x9d7249,'stone',8);
    }
    k.sphere(x,h-.16,z,.34,.45,.34,0x80542a,'stone',1);
    leaves(k,x,h,z,2.45+.30*rng(),rng,true);
  }
  const pebbles=[];
  for(const [x,z,w,d] of temples){
    for(let i=0;i<(w+d);i++){
      const s=rng()<.5?-1:1;
      const u=x+s*(w*.5+.18+rng()*.24), v=z+(rng()-.5)*(d-.4);
      if(Math.abs(u)>25.5||Math.abs(v)>23.5)continue;
      const r=.035+.09*rng();
      if(pebbles.some(([px,pz,pr])=>Math.hypot(u-px,v-pz)<r+pr+.04))continue;
      pebbles.push([u,v,r]);
      k.sphere(u,.012,v,r,r*.75,r*1.2,i%3?ochre:sand,'stone',0);
      if(x<0&&i%4===1)leaves(k,u,.014,v,.26+rng()*.34,rng,false);
    }
  }
}

function paving(k,rng){
  k.box(0,-.268,0,53.6,.51,49.6,0xa07456,'pave');
  for(let j=0;j<48;j++)for(let i=0;i<38;i++){
    const x=(i-18.5)*1.4+(j%2-.5)*.44, z=j-23.5;
    if(Math.abs(x)>26.2)continue;
    if(k.blocks.some(b=>!b.bottom&&x>b.minX+.75&&x<b.maxX-.75&&z>b.minZ+.55&&z<b.maxZ-.55))continue;
    const c=flags[Math.floor(rng()*flags.length)];
    k.groundStone(x,z,[[x-.7,z-.5],[x-.7,z+.5],[x+.7,z+.5],[x+.7,z-.5]],c,.003+rng()*.005,.025,rng()*80);
  }
  // The northern approach is bare stone; the two brass rails end at the sundial.
  for(const s of [-1,1])for(let i=0;i<12;i++)k.box(s*3.4,.013,18.5-i*1.14,.18,.018,1.11,i%4?0xb77d46:cream,'pave');
  // West: a shallow mineral runnel from the reservoir to the plaza, broken at the dry end.
  for(let i=0;i<13;i++){
    const x=-15.03+i*.9;
    k.box(x,.013,-.56,.884,.018,.53,i<8?0x477c70:0x967457,'pave');
    for(const s of [-1,1])k.box(x,.015,-.56+s*.35,.88,.02,.15,cream,'pave');
  }
  // Tessellated Solar Calendar mosaic centered in the inner court south of the Sun Arch.
  const point=(a,r)=>[Math.sin(a)*r,2.2+Math.cos(a)*r];
  const tile=(points,c)=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points.flatMap(([x,z])=>[x,.017,z]),3));
    g.setIndex(points.length===3?[0,1,2]:[0,1,2,0,2,3]);g.computeVertexNormals();
    k.mesh(g,0,0,0,1,1,1,0,0,0,c,'pave');g.dispose();
  };
  for(let i=0;i<48;i++){
    const a=i*TAU/48+.002, b=(i+1)*TAU/48-.002;
    for(const [r,t,c] of [[.05,.55,0xd59d58],[.56,.70,brick],[.71,.83,cream],[2.65,2.86,i%3?jade:cream],[2.87,2.97,brick]]){
      tile([point(a,r),point(a,t),point(b,t),point(b,r)],c);
    }
    tile([point(a,.87),point((a+b)/2,i%2?2.52:1.98),point(b,.87)],i%2?0x557f75:0xac5e3a);
  }
}

function easternGallery(k){
  for(const [px,pz] of galleryPiers){
    for(let i=0;i<7;i++)k.cyl(px,(i+.5)*.5,pz,.44,.47,.496,i%2?sand:0xcf9265,'stone',10);
    for(const y of [.17,3.34])k.box(px,y,pz,1.00,.34,1.00,cream);
    k.box(19.4,3.75,pz,7.6,.48,.64,russet);
  }
  k.box(22.8,4.08,10.0,1.06,.48,8.2,sand);
  band(frontage(k,22.8,10.0,half),4.06,.55,8.0,brick);
  for(let i=0;i<12;i++){
    const z=6.35+i*.66;
    k.box(19.4,4.06,z,6.8,.14,.44,i%3?0x815338:0x76462b);
  }
}

export function createMap(scene,options={}){
  const k=worldKit(scene,options), rng=random(1381), draw=options.batchGeometry!==false;
  const solid=(x,z,w,d,h,lo=0)=>k.block(x-w/2,x+w/2,z-d/2,z+d/2,h,lo);

  const masonryList=[...perimeterWalls,...temples,...screenWalls,...lowCover];
  for(const [i,wall] of masonryList.entries()){
    solid(...wall.slice(0,5));
    const vis=i===2||i===3?[wall[0],wall[1],wall[2],47.96,wall[4]]:wall;
    if(draw)k.withArt('ruins/masonry/'+i,()=>{
      const build=districtBuildings[wall[5]];
      if(build)build(k,...wall.slice(0,5));
      else if(i<perimeterWalls.length+temples.length)masonry(k,vis,rng);
      else districtCover(k,wall);
    });
  }
  for(const [i,arch] of arches.entries()){
    const [x,z,yaw,r,main]=arch, base=main?3.1:2.62;
    for(const s of [-1,1]){
      const u=s*(r+.57);
      solid(x+(yaw?0:u),z+(yaw?-u:0),yaw?1.26:1.08,yaw?1.08:1.26,main?7.4:base+.4);
    }
    solid(x,z,yaw?1.26:2*(r+1.1),yaw?2*(r+1.1):1.26,main?7.4:base+r+.9,base+r*.65);
    if(draw)k.withArt('ruins/arch/'+i,()=>gate(k,arch));
  }
  let reflectionY;
  for(const [i,t] of terraces.entries()){
    solid(t[0],t[1],t[2],t[3],t[4]);
    if(draw){
      k.withArt('ruins/terrace/'+i,()=>buildTerrace(k,t));
      if(t[5]==='oasis')reflectionY=lilyPool(k.world,t);
    }
  }
  for(const p of galleryPiers)solid(...p);
  solid(...galleryRoof);
  let wallStat=null;
  if(draw){
    k.withArt('ruins/eastern-gallery',()=>easternGallery(k));
    k.withArt('ruins/fallen-king',()=>fallenKing(k));
    k.withArt('ruins/broken-aqueduct',()=>brokenAqueduct(k));
    k.withArt('ruins/market-shades',()=>marketShades(k));
    k.withArt('ruins/street-life',()=>streetLife(k));
    const wa=wallArt(k,'Red Mesa');
    k.withArt('ruins/wall-art',()=>{
      // The expedition poster, sun mural and serpent each mark a single site.
      k.box(16,1.69,-23.955,1.34,1.76,.032,0x5a3a28,'wood');
      wa.poster('/art/ruins/poster-mesa.jpg',16,1.69,-23.931,0,1.26,1.68,{roughness:.84});
      wa.decal('/art/ruins/mural-sun.png',0,1.64,-23.96,0,3.48,2.20,{opacity:.92,roughness:.94});
      wa.decal('/art/ruins/graffiti-canyon.png',-15,1.13,-23.96,0,2.22,1.60,{opacity:.95,roughness:.90});
    });
    wallStat=wa.flush();
    k.withArt('ruins/oasis',()=>oasis(k,rng));
    k.withArt('ruins/horizon',()=>horizon(k,rng));
    k.withArt('ruins/ground',()=>paving(k,rng));
  }
  const stat=k.flush();
  const materialPilot=draw?createMesaMaterials(k.world):null;
  if(wallStat){stat.batches+=wallStat.batches;stat.triangles+=wallStat.triangles;}
  if(reflectionY!=null){stat.batches++;stat.triangles+=2;}
  const collision=collisionWorld(k.blocks,bounds);
  return {bounds,blocks:k.blocks,groundSurface:'grit',stat,reflectionY,materialPilot,ready:wallStat?.ready,spawnPoints:spawns.filter(p=>!collision.blocked(p.x,p.z,.42)),...collision};
}
