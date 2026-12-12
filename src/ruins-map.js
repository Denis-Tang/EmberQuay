import * as T from 'three';
import {worldKit,collisionWorld,random} from './world-kit.js';
import {frontage} from './facades.js';

const PI=Math.PI, TAU=PI*2;
const sand=0xd6a771,ochre=0xb76d48,russet=0x92533c,cream=0xe4c493;
const gold=0xe5ad48,jade=0x307976,indigo=0x24465b,brick=0x953b29;
const flags=[0xc89e78,0xca9670,0xc69873,0xd1a27a,0xc9966a,0xbe8a64];

export const defaultSpawn={x:0,z:21,yaw:0};
export const shots={
  vista:{x:-2.1,y:1.76,z:11.6,yaw:-.012,pitch:.227,fov:64},
  facade:{x:3.9,y:1.68,z:5.6,yaw:.33,pitch:.39,fov:69},
  quay:{x:-25.2,y:1.97,z:9,yaw:-.86,pitch:.162,fov:65},
  lane:{x:21.4,y:1.62,z:16,yaw:.04,pitch:.074},
};
const starts=[[24,20],[26,1],[26,-20],[12,-20],[-1,-20],[-18,-20],[-26,-10],
  [-26,7],[-24,20],[-12,20],[-8,-1],[11,2],[12,19]];
const bounds={minX:-29,maxX:29,minZ:-24,maxZ:24};

// A broad processional avenue links two courts. Shorter passages alternate
// between the western reservoir and the partially collapsed eastern galleries.
const walls=[
  [0,-24.6,59,1.2,3.3],[0,24.6,59,1.2,1.6],[-29.6,0,1.2,49,2.1],[29.6,0,1.2,49,1.4],
  [-17,13,7,5,5.8],[-9,10,5.5,2,3.6],[-19,-10,7,9,6.1],[-11,-10,4,3,3.4],
  [17,10,5,9,4.8],[9,14,6,2.6,4.2],[17,-11,8,8,6.5],[8,-14,4,3,3.1],
  [0,-14.5,5,3,4.4],[-2,12,2.8,.9,.78],[6,5.5,2,1.3,1.18],[-6,3,1.4,3,1.7],
  [-14,-3,3.1,1.2,1.1],[12,-4,1.1,3.2,1.6],[24,12,2.5,1.2,1.1],
  [-24,15,3,1.1,1.35],[22,-4,2.4,1.6,1.1],[-7,-17,2.7,1.5,1.3],
];
const arches=[[0,-6,0,3.1],[-17,7.8,0,2],[8.9,9,0,1.8],[20,-.1,PI/2,2.2],
  [-10,-.3,PI/2,1.9],[6.6,-5.7,PI/2,2.1]];
const palms=[[-21.7,3.6,5.4],[-14,4.3,3.9],[-19,-1.6,6.2],[-17.8,-1.6,4],[-23.3,-5,4.3],
  [10,-8.6,5.6],[12,-9.3,3.9],[11.4,6.7,6.4],[-9,6,5.1],[5,13,4.3],
  [-6,-7.4,5.6],[23,4.6,4.5],[27,11.6,6.5],[26,-17,4.9],[-22,17.5,4.3],[4,-18,6.9]];

function band(f,y,z,w,base=jade){
  f.box(0,y,z,w,.44,.078,base);
  for(const s of [-1,1])f.box(0,y+s*.24,z,w,.058,.12,cream);
  const n=Math.ceil(w/.63);
  for(let i=0;i<n;i++){
    const u=(i+.5-n/2)*w/n;
    f.tilt(u,y,z+.049,.23,.23,.035,i%3===0?gold:sand,'stone',0,PI/4);
  }
}

function seal(f,y,z,scale){
  const diamond=(size,offset,c)=>f.tilt(0,y,z+offset,size*scale,size*scale,.027,c,'stone',0,PI/4);
  diamond(.78,0,indigo);diamond(.63,.018,cream);diamond(.49,.036,jade);
  f.ball(0,y,z+.051,.195*scale,.195*scale,.058,gold,'stone',1);
}

function shrine(f){
  f.box(0,1.38,.092,2.6,2.76,.047,0x4b2e2a);
  for(let i=-3;i<=3;i++){
    f.box(i*.30,1.29,.116,.28,2.53,.068,i%2?0x455654:0x354844);
    for(const y of [.63,1.95])f.ball(i*.30,y,.175,.036,.036,.02,gold,'stone',0);
  }
  for(const s of [-1,1]){
    f.box(s*1.25,1.41,.149,.36,2.82,.27,sand);
    f.box(s*1.25,1.41,.30,.09,2.64,.04,brick);
  }
  f.box(0,2.72,.176,3.36,.32,.28,sand);
  f.box(0,2.91,.194,3.65,.1,.38,cream);
  seal(f,1.31,.17,1.24);
}

function masonry(k,[x,z,w,d,h],rng){
  k.box(x,(h-.12)/2,z,w,h-.12,d,russet);
  const rows=Math.ceil(h/.64);
  for(let i=0;i<rows;i++){
    const dh=h/rows;
    const tint=[ochre,0xbf8259,0xc0855e,0xb77851,0xb47654];
    for(const side of [-1,1])for(const cross of [true,false]){
      const length=cross?w:d,off=(cross?d:w)/2;
      if(Math.abs((cross?z:x)+side*off)>(cross?24:29))continue;
      const n=Math.ceil(length/1.65)+(i%2);
      for(let j=0;j<n;j++){
        const u=(j+.5-n/2)*length/n,b=side*(off+.008);
        k.box(x+(cross?u:b),(i+.5)*dh,z+(cross?b:u),length/n-.018,dh-.014,.075+rng()*.04,
          tint[Math.floor(rng()*tint.length)],'stone',cross?0:PI/2);
      }
    }
  }
  k.box(x,h-.15,z,w+.28,.30,d+.28,sand);
  if(h>3.5){
    k.box(x,h-.52,z,w+.23,.14,d+.23,russet);
    for(const s of [-1,1]){
      band(frontage(k,x,z,s<0?PI:0),h-.96,d/2+.085,w);
      band(frontage(k,x,z,s*PI/2),h-.96,w/2+.085,d);
    }
    for(const a of [-1,1])for(const b of [-1,1]){
      const u=x+a*(w/2-.41),v=z+b*(d/2-.41);
      k.box(u,(h-1.2)/2,v,1,h-1.2,1,0xc28959);
      k.box(u,.31,v,1.09,.62,1.09,sand);
      k.box(u,h-1.37,v,1.12,.23,1.12,sand);
    }
    const tiers=Math.min(3,Math.floor(h-2));
    for(let i=0;i<tiers;i++){
      k.box(x,h+.235+i*.47,z,w-.49-i*.65,.47,d-.49-i*.65,i%2?ochre:0xb77f5e);
    }
  }else if(h<2&&w<6){
    for(const angle of [0,PI/2,PI,PI*1.5]){
      const f=frontage(k,x,z,angle),length=angle%PI?d:w,depth=(angle%PI?w:d)*.5+.085;
      f.box(0,.105,depth,length,.21,.09,sand);
      f.box(0,h-.36,depth,length,.105,.07,brick);
      if(h>1)seal(f,(h-.18)/2,depth,.48);
    }
  }
}

function relief(f,points,depth,c){
  const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
  f.geo(g,0,0,-depth/2,c);g.dispose();
}

function gate(k,[x,z,yaw,r],main){
  const f=frontage(k,x,z,yaw),rise=main?3.1:2.62;
  for(const s of [-1,1]){
    const u=s*(r+.57);
    f.box(u,rise/2,0,1.04,rise,1.26,ochre);
    for(const t of [-1,1])for(const a of [-.26,0,.26])f.box(u+a,rise/2,t*.64,.15,rise-.65,.09,sand);
    for(const t of [-1,1]){
      const side=frontage(k,f.px(u,0),f.pz(u,0),yaw+t*PI/2);
      for(const y of [.69,rise-.72])side.box(0,y,.524,1.26,.067,.042,sand);
      seal(side,rise/2,.558,.88);
    }
    for(const y of [.14,.39,rise-.4,rise-.12])f.box(u,y,0,1.26,.245,1.48,y===.39?jade:cream);
  }
  const n=15,pt=(a,R)=>[R*Math.cos(a),rise+R*Math.sin(a)];
  if(main){
    const fill=[[-4.22,rise],[-4.22,7.2],[4.22,7.2],[4.22,rise]];
    for(let i=0;i<=n;i++)fill.push(pt(PI*i/n,r+.46));
    relief(f,fill,1.26,russet);
  }
  for(let i=0;i<n;i++){
    const a=i*PI/n,b=(i+1)*PI/n;
    relief(f,[pt(a,r),pt(b,r),pt(b,r+1.1),pt(a,r+1.1)],i===7?1.65:1.44,
      i===7?gold:i%2?0xc68d5e:sand);
    relief(f,[pt(a,r+.71),pt(b,r+.71),pt(b,r+.85),pt(a,r+.85)],1.49,i%3===1?jade:cream);
  }
  if(main){
    for(const s of [-1,1])f.box(3.96*s,5.1,0,.55,4.41,1.46,ochre);
    f.box(0,7.32,0,9.4,.58,1.9,cream);
    for(const s of [-1,1]){
      const side=frontage(k,x,z,s<0?PI:0);
      band(side,7.28,.98,9.24,indigo);
      for(const t of [-1,1])side.ball(t*3.26,6.31,.644,.35,.35,.087,gold,'stone',1);
    }
    const cy=10.06;
    for(const [radius,tube,c] of [[2.38,.19,gold],[2.10,.105,jade],[1.39,.09,gold]]){
      const torus=new T.TorusGeometry(radius,tube,8,48);
      f.geo(torus,0,cy,0,c);torus.dispose();
    }
    f.ball(0,cy,0,1.06,1.06,.48,gold,'metal',2);
    for(let i=0;i<24;i++){
      const a=i*TAU/24;
      const ray=(a,r)=>[r*Math.cos(a),cy+r*Math.sin(a)];
      relief(f,[ray(a-.087,1),ray(a+.087,1),ray(a+.034,2.41),ray(a-.034,2.41)],.31,i%2?ochre:gold);
      relief(f,[ray(a-.073,2.32),ray(a+.073,2.32),ray(a,i%2?2.99:3.76)],.37,gold);
    }
  }
}

function horizon(k,rng){
  // A single irregular footprint runs through all strata of each butte.
  // Recesses below the lighter cap rock read as a distant eroded ledge.
  const strata=[[0,1.47],[.32,1.07,0x9d4d39],[.41,.85,0xbb6646],[.47,.81,0xd58451],
    [.51,.8,0x974032],[.77,.67,0xb2583c],[.81,.7,0xc67851],[.84,.58,0x873729],
    [.93,.59,0xac5039],[.97,.63,0xce7145],[1,.60,0xd68953]];
  for(let i=0;i<57;i++){
    const a=i*TAU/57,d=49+rng()*36,x=Math.sin(a)*d,z=Math.cos(a)*d;
    const h=9+rng()*24,w=i%4?6+rng()*9:1.5+rng()*2,sz=.63+rng()*.76;
    const outline=Array.from({length:15},(_,j)=>{
      const t=j*TAU/15,r=w*(.73+.41*rng());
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
  k.box(0,-3.1,0,190,1,190,ochre);
}

// Folded, two-sided leaves share the world batches and move no alpha pixels.
function leaves(k,x,y,z,scale,rng,palm){
  const count=palm?15:10;
  for(let i=0;i<count;i++){
    const a=i*2.4,u=Math.cos(a),v=Math.sin(a),fall=i/count;
    const reach=.26+.65*fall+.16*rng(),height=.72-.86*fall;
    const p=(t,s,droop=0)=>{
      const d=t*reach;
      return [d*u+s*v,height*t+Math.sin(t*PI)*(palm?.28:.07)-droop,d*v-s*u];
    };
    const xyz=[],tri=(a,b,c)=>xyz.push(...a,...b,...c,...a,...c,...b);
    if(palm){
      for(let j=0;j<7;j++){
        const t=j/7,w=.048+.087*Math.sin(t*PI);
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
  for(const [x,z,h] of palms){
    k.cyl(x,h/2,z,.138,.24,h,0x7b4c36,'stone',8);
    for(let i=1;i<16;i++){
      const t=i/16,w=.24-.102*t;
      k.cyl(x,h*t,z,w+.024,w,.11,0x9d7249,'stone',8);
    }
    k.sphere(x,h-.16,z,.33,.45,.33,0x80542a,'stone',1);
    leaves(k,x,h,z,2.38+.35*rng(),rng,true);
    leaves(k,x,.02,z,.86,rng,false);
  }
  for(const [x,z,w,d] of walls){
    for(let i=0;i<(w+d)*1.5;i++){
      const s=rng()<.5?-1:1;
      const u=x+s*(w*.5+rng()*.48),v=z+(rng()-.5)*(d+.3);
      if(Math.abs(u)>29||Math.abs(v)>24)continue;
      const r=.034+.122*rng();
      k.sphere(u,.012,v,r,r*.8,r*1.26,i%3?ochre:sand,'stone',0);
      if(i%4===1)leaves(k,u,.016,v,.28+rng()*.56,rng,false);
    }
  }
}

function paving(k,rng){
  k.box(0,-.268,0,59,.51,49,0xa07456,'pave');
  for(let j=0;j<48;j++)for(let i=0;i<42;i++){
    const x=(i-20.5)*1.4+(j%2-.5)*.46,z=j-23.5;
    if(k.blocks.some(b=>!b.bottom&&x>b.minX+.75&&x<b.maxX-.75&&z>b.minZ+.55&&z<b.maxZ-.55))continue;
    const c=flags[Math.floor(rng()*flags.length)];
    k.groundStone(x,z,[[x-.7,z-.5],[x-.7,z+.5],[x+.7,z+.5],[x+.7,z-.5]],c,.003+rng()*.005,.027,rng()*80);
  }
  for(const s of [-1,1])for(let i=0;i<54;i++)k.box(s*3.7,.01,21-i*.65,.38,.018,.632,i%4?jade:cream,'pave');
  // A tessellated solar calendar, laid flush with the processional path.
  const point=(a,r)=>[Math.sin(a)*r,3.4+Math.cos(a)*r];
  const tile=(points,c)=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points.flatMap(([x,z])=>[x,.016,z]),3));
    g.setIndex(points.length===3?[0,1,2]:[0,1,2,0,2,3]);g.computeVertexNormals();
    k.mesh(g,0,0,0,1,1,1,0,0,0,c,'pave');g.dispose();
  };
  for(let i=0;i<48;i++){
    const a=i*TAU/48+.002,b=(i+1)*TAU/48-.002;
    for(const [r,t,c] of [[.05,.57,0xd59d58],[.58,.72,brick],[.73,.85,cream],[2.83,3.05,i%3?jade:cream],[3.06,3.16,brick]]){
      tile([point(a,r),point(a,t),point(b,t),point(b,r)],c);
    }
    tile([point(a,.89),point((a+b)/2,i%2?2.69:2.11),point(b,.89)],i%2?0x557f75:0xac5e3a);
  }
}

function easternGallery(k){
  for(const z of [6,10,14]){
    for(let i=0;i<7;i++)k.cyl(25,(i+.5)*.5,z,.445,.47,.498,i%2?sand:0xcf9265,'stone',10);
    for(const y of [.17,3.33])k.box(25,y,z,1.14,.34,1.14,cream);
    k.box(22.25,3.75,z,6.75,.5,.68,russet);
  }
  k.box(25,4.22,10,1.28,.54,9,sand);
  band(frontage(k,25,10,PI/2),4.22,.672,9,brick);
  for(let i=0;i<12;i++){
    const z=6.35+i*.66;
    k.box(22.13,4.08,z,5.3,.14,.46,i%3?0x815338:0x76462b);
  }
}

export function createMap(scene,options={}){
  const k=worldKit(scene,options),rng=random(1381),draw=options.batchGeometry!==false;
  const solid=(x,z,w,d,h,lo=0)=>k.block(x-w/2,x+w/2,z-d/2,z+d/2,h,lo);
  for(const [i,wall] of walls.entries()){
    solid(...wall);
    if(draw)k.withArt('ruins/masonry/'+i,()=>masonry(k,wall,rng));
  }
  for(const [i,arch] of arches.entries()){
    const [x,z,yaw,r]=arch,main=i===0,base=main?3.1:2.62;
    for(const s of [-1,1]){
      const u=s*(r+.57);
      solid(x+(yaw?0:u),z+(yaw?-u:0),yaw?1.48:1.26,yaw?1.26:1.48,main?7.6:base+.4);
    }
    // Approximate the curved soffit with nested boxes well above standing height.
    for(const s of [-1,0,1]){
      const offset=s*r*.805,span=s?r*.39:r*1.22;
      solid(x+(yaw?0:offset),z+(yaw?-offset:0),yaw?1.44:span,yaw?span:1.44,
        main?7.6:base+r+1.1,base+r*(s?.58:.947));
    }
    if(draw)k.withArt('ruins/arch/'+i,()=>gate(k,arch,main));
  }
  solid(-18,1.5,7,5,.67);
  for(const [x,z,h] of palms)solid(x,z,.4,.4,h);
  for(const z of [6,10,14])solid(25,z,1.1,1.1,3.5);
  solid(22.5,10,6,8.7,4.23,3.5);
  if(draw){
    k.withArt('ruins/eastern-gallery',()=>easternGallery(k));
    for(const [x,z,yaw] of [[0,-13,0],[0,-16,PI],[-19,-5.5,0],[17,-7,0],[-13.5,13,PI/2],[14.5,10,-PI/2]]){
      k.withArt('ruins/sealed-portal',()=>shrine(frontage(k,x,z,yaw)));
    }
    k.withArt('ruins/reservoir',()=>{
      k.box(-18,.30,1.5,7,.60,5,ochre);
      k.box(-18,.316,1.5,6.65,.63,4.65,0x25968d,'water');
      for(const s of [-1,1]){
        k.box(-18+s*3.34,.62,1.5,.32,.10,5,sand);
        k.box(-18,.62,1.5+s*2.34,6.36,.10,.32,sand);
      }
    });
    k.withArt('ruins/oasis',()=>oasis(k,rng));
    k.withArt('ruins/horizon',()=>horizon(k,rng));
    k.withArt('ruins/ground',()=>paving(k,rng));
  }
  const spawnPoints=[defaultSpawn,...starts.map(([x,z])=>({x,z,yaw:Math.atan2(x,z)}))];
  return {bounds,blocks:k.blocks,stat:k.flush(),spawnPoints,...collisionWorld(k.blocks,bounds)};
}
