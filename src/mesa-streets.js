import * as T from 'three';
import {random} from './world-kit.js';
import {frontage} from './facades.js';
import {guardian} from './mesa-animals.js';

const pi=Math.PI, tau=2*pi, brass=0xd29a48, basalt=0x41525a, bronze=0x865432;

// An armillary on the old surveyor's platform. The guards face out to the
// two approaches; the arch behind it is visible through the brass rings.
export function starCourt(k,x,z,w,d,h){
  k.box(x,h/2,z,w-.12,h,d-.12,0x95715e);
  for(const s of [-1,1]){
    const f=frontage(k,x,z,s===1?0:pi);
    for(const t of [-1,1]){
      f.box(t*2.02,2,1.408,1.47,4,.18,0xb08a69);
      f.box(t*2.03,3.71,1.52,1.49,.56,.12,basalt);
      for(let j=0;j<5;j++)f.cyl(t*2.04+(j-2)*.25,3.74,1.61,.052,.085,.42,brass,'metal',7);
    }
    f.box(0,2,1.47,2.51,4,.13,0x546369);
    for(const t of [-1,1])f.cyl(t*1.32,2,1.44,.135,.19,3.98,0xc49b6b);
    const g=new T.TorusGeometry(.93,.079,6,32);
    f.geo(g,0,2.53,1.58,brass,'metal');g.dispose();
    for(let i=0;i<8;i++){
      const a=i*pi/4;
      f.tilt(.69*Math.sin(a),2.53+.69*Math.cos(a),1.585,.064,.32,.05,0xdabb84,'stone',0,-a);
    }
    f.ball(0,2.53,1.55,.4,.4,.095,brass,'metal',1);
  }
  k.box(x,.19,z,w+.04,.38,d+.035,0x735142);
  k.box(x,h-.18,z,w+.14,.39,d+.14,0xd2a97c);
  for(const s of [-1,1])guardian(k,'jackal',x+s*1.97,h+.015,z,s>0?.17:pi+.17,1.19);
  k.cyl(x,h+.31,z,.58,1.09,.6,basalt,'stone',12);
  k.cyl(x,h+.72,z,.37,.55,.32,brass,'metal',12);
  const y=h+2.24;
  for(const [radius,pitch,roll,c] of [[1.67,0,0,bronze],[1.49,pi/2,.38,brass],[1.42,.85,-.7,0x33776c],[1.28,-.66,.37,brass]]){
    const g=new T.TorusGeometry(radius,.073,6,40);
    k.mesh(g,x,y,z,1,1,1,pitch,.18,roll,c,'metal');g.dispose();
  }
  k.rod(x-.79,y-1.83,z,x+.79,y+1.83,z,.065,brass);
  k.sphere(x,y,z,.49,.49,.49,brass,'metal',2);
}

// Cloth spans between existing roofs, never between invisible posts on the
// walkable ground. Leave the middle of the avenue open above the sun gate.
export function marketShades(k){
  function sail(a,b,c,d,color,sag){
    const rows=10, cols=14;
    const p=(i,j)=>{
      const u=i/cols,v=j/rows;
      const pos=a.map((n,l)=>(n*(1-u)+b[l]*u)*(1-v)+(c[l]*(1-u)+d[l]*u)*v);
      pos[1]-=Math.sin(u*pi)*(sag+.085*Math.cos(v*4*pi))+.17*Math.sin(v*pi);
      return pos;
    };
    const fabric=[],selvedge=[];
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const out=j===1||j===rows-2?selvedge:fabric;
      const A=p(i,j), B=p(i+1,j), C=p(i+1,j+1), D=p(i,j+1);
      out.push(...A,...B,...D,...D,...B,...C,...A,...D,...B,...D,...C,...B);
    }
    for(const [points,tint] of [[fabric,color],[selvedge,0xe4bb7f]]){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.computeVertexNormals();
      k.mesh(g,0,0,0,1,1,1,0,0,0,tint,'fabric');g.dispose();
    }
    for(const [u,v] of [[a,b],[c,d]])k.rod(...u,...v,.032,0x714529,'wood');
  }
  sail([-9.3,5.52,11.5],[-3.31,6.81,-4.15],[-9.32,5.34,8.55],[-3.89,6.46,-4.17],0xab4938,1.18);
  sail([5.45,4.84,8.57],[3.72,6.39,-4.41],[8.83,5.03,8.55],[4.05,7.26,-4.41],0xcf763b,.85);
  sail([-15,5.12,4.37],[-15.63,5.35,7.86],[-11.54,5.02,4.39],[-10.95,5.53,7.86],0x316a79,.52);
}

// Turned terracotta, a hollow mouth, mineral slips and two loop handles.
function amphora(k,x,z,height,color,wide,yaw=0){
  const r=wide?.43:.31;
  const shape=[[0,0],[.54,.01],[.93,.32],[1,.57],[.9,.69],[.48,.79],[.42,.93],[.56,.95],[.56,1],[.36,1],[.34,.82],[0,.74]];
  const g=new T.LatheGeometry(shape.map(([w,y])=>new T.Vector2(w*r*height,y*height)),10);
  k.mesh(g,x,.006,z,1,1,1,0,0,0,color);g.dispose();
  k.cyl(x,.61*height+.006,z,r*height*.95,r*height*1.025,.092*height,0xe2b87b,'stone',10);
  k.cyl(x,.84*height+.006,z,.35*r*height,.35*r*height,.023*height,0x442f2a,'stone',10);
  if(!wide){
    const loop=new T.TorusGeometry(.15,.032,5,10);
    for(const s of [-1,1])k.mesh(loop,x+s*.234*height*Math.cos(yaw),.78*height,z-s*.234*height*Math.sin(yaw),height*.78,height,height,0,yaw,0,color);
    loop.dispose();
  }
}

// One folded blade per leaf. Flowers and reeds share a handful of opaque
// meshes rather than alpha-tested cards or thin crossed billboards.
function garden(k){
  const rng=random(352), groups=new Map();
  function blade(x,y,z,a,r,h,w,bend,tone){
    const u=Math.cos(a),v=Math.sin(a), b=[x,y,z], tip=[x+r*u,y+h,z+r*v];
    const m=[x+.48*r*u,y+h*.59+bend,z+.48*r*v];
    const l=[m[0]+w*v,m[1]-.42*w,m[2]-w*u],q=[m[0]-w*v,m[1]-.42*w,m[2]+w*u];
    if(!groups.has(tone))groups.set(tone,[]);
    const out=groups.get(tone);
    for(const [p1,p2,p3] of [[b,l,m],[b,m,q],[m,l,tip],[m,tip,q]])out.push(...p1,...p2,...p3,...p3,...p2,...p1);
  }
  function clump(x,z,size,bloom){
    for(let j=0;j<13;j++){
      const t=j/13;
      blade(x,0,z,j*2.4+x,size*(.18+.63*t),size*(1.14-t*.87),size*(.047+rng()*.052),size*t*.21,[0x46705a,0x73834b,0x91a251,0x346856][j%4]);
    }
    if(!bloom)return;
    const height=size*(.91+rng()*.39),u=x+size*(rng()-.5)*.51,v=z+size*(rng()-.5)*.42;
    k.rod(x,.02,z,u,height,v,.012,0x58724b,'leaf',5);
    for(let i=0;i<8;i++)blade(u,height,v,i*pi/4+x,size*.29,size*(i%2?.15:.22),size*.083,.012,bloom);
    k.sphere(u,height+.045,v,.044,.062,.044,0xf2af35,'leaf',0);
  }
  const beds=[[-15.13,13.76,1,0,4],[-16.49,8.22,0,1,6],[-9.43,13.74,-1,0,3],[-15.71,-6.29,1,0,5],[-16.78,-9.1,0,-1,8],[-18.91,2.35,0,1,4],[-19.56,-2.36,0,1,10],[-15.26,-2.41,0,1,8],[-25.73,-10,0,1,14],[-25.74,1.4,0,1,13],[-24.03,10.64,1,0,5],[-22.96,13.36,1,0,6],[-8.85,-12.65,0,1,5],[-4.42,5.6,0,-1,5],[2.31,14.63,1,0,4],[-7.27,19.7,0,1,3],[9.34,11.8,0,1,3],[16.97,-13,0,1,4],[2.11,-15.97,-1,0,4],[-3.1,-14.7,0,1,3]];
  for(const [x,z,dx,dz,n] of beds){
    const damp=x<-12, span=n*.38;
    // A few seed heads per bed, each with its own colour and uneven spread.
    const pockets=Array.from({length:Math.ceil(n/5)},(_,i)=>({
      center:(i+.2+.6*rng())*span/Math.ceil(n/5),
      color:[0xf6ce6b,0xe78048,0xe9b7c8,0xeeebe3][Math.floor(rng()*4)],
    }));
    for(let j=0;j<n;j++){
      const pocket=pockets[j%pockets.length];
      const t=pocket.center+(rng()-rng())*.68;
      const px=x+dx*t+(rng()-.5)*.39, pz=z+dz*t+(rng()-.5)*.39;
      const size=(damp?.21:.14)+rng()*(damp?.4:.26);
      clump(px,pz,size,rng()<.38?0:pocket.color);
      for(let i=0;i<3;i++){
        const r=.047+rng()*.081;
        k.sphere(px+(rng()-.5)*.52,.019,pz+(rng()-.5)*.5,r,r*.58,r*.78,i%2?0xbd8d61:0x987554,'stone',0);
      }
      if(rng()<.34)clump(px+.34*(rng()-.5),pz+.42*(rng()-.5),size*.68,0);
    }
  }
  // Taller drifts against the damp lime wall, short rosettes toward the path.
  for(const [x,z] of [[-13.06,-6.34],[-10.63,-6.37],[-18.3,3.16],[-25.62,3.52],[-16.56,12.7]]){
    const count=5+Math.floor(rng()*6);
    for(let j=0;j<count;j++){
      const a=rng()*tau, r=.08+.32*rng();
      clump(x+r*Math.cos(a),z+r*.56*Math.sin(a),.22+.4*rng(),[0xe97647,0xf4c44a,0xe9aec4,0][Math.floor(rng()*4)]);
    }
  }
  // Lilies in the existing shallow reservoir. Broad petals, no transparent cards.
  for(const [x,z,r] of [[-18.46,-1.61,.29],[-18.13,-1.16,.19],[-16.44,.77,.24],[-17.72,1.03,.21]]){
    k.cyl(x,1.477,z,r,r,.04,0x4a8862,'leaf',10);
    for(let i=0;i<10;i++)blade(x,1.5,z,i*pi/5,r*.92,r*(i%2?.55:.85),r*.24,.026,i%2?0xd27b93:0xffd5cd);
    k.sphere(x,1.59,z,.075,.083,.075,0xf2b647,'leaf',0);
  }
  for(const [color,data] of groups){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(data,3));g.computeVertexNormals();
    k.mesh(g,0,0,0,1,1,1,0,0,0,color,'leaf');g.dispose();
  }
}

export function streetLife(k){
  garden(k);
  // Hand-place each group against its wall. Some yards store many jars, others
  // keep a single vessel. Leave the gaps between the groups empty.
  const clay=0xb65731, glaze=0x307d7a, ochre=0xca8544, ash=0x88634b;
  for(const jar of [
    [-13.35,13.79,.66,clay,false,.67],[-13.04,14.03,.31,glaze,true],
    [-16.52,11.46,.59,ash,true],[-16.68,11.86,.48,clay,false,1.1],[-16.48,12.18,.27,ochre,false,.5],
    [-9.05,7.48,.49,glaze,false,.45],
    [-11.77,-6.27,.71,clay,false,-.55],[-11.45,-5.97,.43,glaze,true],[-12.18,-6.14,.35,ochre,false,1.05],[-11.67,-5.76,.26,ash,true],
    [-8.99,-9.18,.54,glaze,true],
    [5.19,14.67,.67,ochre,false,.43],[4.72,14.78,.52,ash,true],[4.32,14.62,.4,clay,false,1.2],[5.34,15.05,.28,glaze,false,-.2],
    [6.99,3.17,.45,ash,false,.8],[-6.89,4.74,.59,glaze,true],[-7.05,5.17,.43,clay,false,.3],
    [10.6,14.25,.55,clay,false,1.4],[11.05,14.18,.39,ochre,true],
    [2.06,-12.36,.54,ash,true],[-1.05,-16.01,.64,clay,false,.86],[-.62,-16.2,.33,ochre,true],
    [-20.83,10.62,.48,glaze,true],[-21.17,10.38,.34,clay,false,-.4],
  ])amphora(k,...jar);
  // Open baskets of pomegranates under the south awning.
  for(const [x,z,r] of [[1.24,14.61,.28],[1.68,14.89,.23]]){
    k.cyl(x,.156,z,r,r*.69,.3,0xb27947,'wood',12);
    k.cyl(x,.293,z,r*1.06,r,.054,0xd1a15e,'wood',12);
    for(let i=0;i<12;i++){
      const a=i*2.4, t=r*.19*Math.sqrt(i);
      k.sphere(x+t*Math.cos(a),.39-t*.28,z+t*Math.sin(a),.073,.078,.072,[0xa33b2c,0xbd4c2a,0xdc8336][i%3],'leaf',0);
    }
  }
  // Larger planted urns at the cistern. Locate the cat on the arched sill so
  // the landmark is visible from the plaza, not just from the outside wall.
  const basin=frontage(k,-13,-6.6);
  basin.box(0,2.15,.19,2.28,.18,.76,0xd9ad7b);
  guardian(k,'cat',-13,2.24,-6.46,.12,.83);
  for(const s of [-1,1]){
    const x=-13+s*2.92;
    amphora(k,x,-6.24,.76,0x398181,true);
    for(let i=0;i<9;i++){
      const a=i*2.4, r=.25+.16*Math.sin(i*.7);
      k.rod(x,.68,-6.24,x+Math.cos(a)*r,1.37+.16*Math.sin(i),-6.24+Math.sin(a)*r,.023,0x57734d,'leaf',5);
      const u=x+Math.cos(a)*r, y=1.37+.16*Math.sin(i), v=-6.24+Math.sin(a)*r;
      k.sphere(u,y,v,.046,.074,.046,0xf3b333,'leaf',0);
      for(let j=0;j<5;j++){
        const t=j*tau/5;
        k.sphere(u+.057*Math.sin(t),y+.025,v+.057*Math.cos(t),.048,.076,.048,i%2?0xf3c561:0xec8d79,'leaf',0);
      }
    }
  }
  // Set life-size silhouettes on already solid walls, not in an open gun lane.
  for(const z of [-4,3.8]){
    k.box(-26.55,2.1,z,1.39,.22,1.23,0xd1b182);
    guardian(k,'cat',-26.55,2.21,z,pi/2,1.16);
  }
  for(const x of [-14.97,-10.23]){
    k.box(x,5.38,4.2,1.27,.16,1.58,0xd8bd8c);
    guardian(k,'cat',x,5.46,4.2,pi,.78);
  }
  for(const z of [-18.8,4.1,15.9]){
    k.box(26.54,1.53,z,1.43,.24,1.35,0xc39565);
    guardian(k,'falcon',26.54,1.65,z,-pi/2,1.14);
  }
}
