import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';

const stone=[0xa96d50,0xb27653,0xb77d58,0xbf885f,0xac7252];
const mortar=0x915e47, shadow=0x775642, coping=0xc59b72, tufa=0x9c9273;
const greens=[0x4f6850,0x627953,0x758459,0x586e49];
const span=6.6, radius=2.34, slices=11;

function prism(f,points,near,far,color){
  const shape=new T.Shape(points.map(([u,y])=>new T.Vector2(u,y)));
  const g=new T.ExtrudeGeometry(shape,{depth:far-near,bevelEnabled:false});
  f.geo(g,0,0,near,color);
  g.dispose();
}

function pier(f,u,spring,rng){
  // The exposed footings and battered ashlar carry the load below the spring line.
  for(const [y,w,h,d,c] of [[-1.88,3.50,1.65,4.0,mortar],[-.85,3.0,.49,3.62,stone[1]],[-.48,2.62,.31,3.32,coping]]){
    f.box(u,y,0,w,h,d,c);
  }
  const rows=6, start=-.36, step=(spring+.20-start)/rows;
  for(let i=0;i<rows;i++){
    const t=i/(rows-1), w=2.62-.59*t, d=3.15-.64*t, y=start+step*(i+.5);
    const seam=(i%2?-.24:.18)+rng()*.12;
    const blocks=i%3===0?[[-w/2,w/2]]:[[-w/2,seam-.028],[seam+.028,w/2]];
    for(const [a,b] of blocks){
      f.box(u+(a+b)/2,y,0,b-a,step-.055,d,stone[Math.floor(rng()*stone.length)]);
    }
  }
  f.box(u,(spring-.32)/2,0,1.87,spring+.35,2.29,mortar);
  f.box(u,spring-.22,0,2.52,.26,2.91,stone[0]);
  f.box(u,spring+.035,0,2.43,.26,2.81,coping);
  f.box(u,spring+.56,0,1.99,.88,2.07,stone[1]);
}

function arch(f,left,spring,belt){
  const u=left+span/2, right=left+span;
  const p=(a,r)=>[u+Math.cos(a)*r,spring+Math.sin(a)*r];
  const core=[[left+.014,belt],[right-.014,belt],[right-.014,spring-.10]];
  for(let j=0;j<=slices;j++)core.push(p(Math.PI*j/slices,radius+.095));
  core.push([left+.014,spring-.10]);
  prism(f,core,-.98,.98,mortar);
  for(let j=0;j<slices;j++){
    const a=Math.PI*j/slices+.008,b=Math.PI*(j+1)/slices-.008;
    const key=j===(slices-1)/2;
    const outer=radius+(key?.74:.60);
    prism(f,[p(a,radius),p(b,radius),p(b,outer),p(a,outer)],
      key?-1.37:-1.25,key?1.37:1.25,key?coping:stone[(j*3)%stone.length]);
  }
}

function run(f,piers,spring,breakAtStart,rng){
  const first=piers[0],last=piers.at(-1),belt=spring+3.22;
  const tip=breakAtStart?first-1.28:last+1.29, dir=breakAtStart?-1:1;
  const sawn=breakAtStart?last+1.18:first-1.20;
  const lo=Math.min(tip,sawn),hi=Math.max(tip,sawn);
  const box=(a,b,y,v,h,d,color)=>f.box((a+b)/2,y,v,Math.abs(b-a),h,d,color);
  for(const u of piers)pier(f,u,spring,rng);
  for(const u of piers.slice(0,-1))arch(f,u,spring,belt);
  // Abutment at the intact end, and a diagonal shear through the unsupported end.
  box(sawn,sawn+dir*1.22,spring+1.60,0,3.26,1.95,stone[1]);
  const end=tip-dir*1.27;
  prism(f,[[end-dir*.014,belt+.03],[tip+dir*.28,belt+.03],[tip-dir*.15,belt-.54],
    [tip-dir*.01,belt-1.05],[end+dir*.27,spring+.38],[end-dir*.014,spring+.27]],-1.05,1.05,stone[0]);
  box(lo+(dir<0?.12:0),hi-(dir>0?.12:0),belt+.115,0,.27,2.54,stone[2]);
  box(lo+(dir<0?.28:0),hi-(dir>0?.28:0),belt+.332,0,.17,2.93,coping);
  box(lo,hi,belt+.57,0,.35,2.60,stone[3]);
  const wallEnd=tip-dir*.18;
  for(const side of [-1,1]){
    const v=side*1.045;
    // Lead the eye along the raised water channel to the jagged profile at the breach.
    const shoulder=wallEnd-dir*(side>0?.87:.50), tooth=wallEnd-dir*(side>0?.54:.29);
    prism(f,[[sawn,belt+.70],[sawn,belt+1.32],[shoulder,belt+1.32],
      [tooth,belt+1.08],[tooth-dir*.10,belt+.99],[wallEnd,belt+.77],[wallEnd,belt+.70]],
      v-.255,v+.255,stone[2]);
    box(sawn+.08*dir,shoulder-dir*.03,belt+1.365,v,.14,.62,coping);
  }
  for(let u=lo+.82,i=0;u<hi-.65;u+=1.81,i++){
    // Corbels under the overhang; empty putlog sockets between them.
    const points=[[u-.24,belt+.15],[u+.24,belt+.15],[u+.18,belt-.18],[u-.17,belt-.30]];
    prism(f,points,.94,i%3===0?1.71:1.64,stone[i%5]);
    if(i%2===0){
      prism(f,points,-1.59,-.94,stone[(i+1)%5]);
      f.box(u+.43,belt-.30,.995,.26,.20,.044,shadow,'dark');
    }
  }
  return belt+.765;
}

// Contiguous, matte opaque facets: no animated foam, refraction or coplanar overlays.
// Each cross section is [u, height, depth, half-width, sideways skew].
function spill(f,rows){
  for(let band=0;band<3;band++){
    const color=[0x6e9686,0x83a99a,0x72998d][band], edge=[-1,-.34,.47,1];
    const vertices=[],indices=[];
    for(const [u,y,v,w,skew=0,lift=0] of rows){
      for(const t of edge.slice(band,band+2))vertices.push(u+t*w,y+t*lift,v+t*skew+.075*(1-t*t));
    }
    for(let i=0;i<rows.length-1;i++){
      const a=i*2,b=a+2;
      indices.push(a,b,a+1,a+1,b,b+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    g.setIndex(indices);g.computeVertexNormals();
    f.geo(g,0,0,0,color,'leaf');g.dispose();
  }
}

function rockSpring(f,waterY,rng){
  const rock=(u,y,v,w,h,d,c,level=0)=>f.ball(u,y,v,d,h,w,c,'stone',level);
  // Sloping tufa outcrop: a high catch basin and a broad second step above the boundary wall.
  rock(1.20,.12,2.25,3.45,2.88,2.58,mortar);
  rock(1.65,1.84,1.95,2.40,1.88,2.06,stone[1]);
  rock(1.45,2.34,2.42,1.48,1.67,1.50,tufa,1);
  rock(.32,.82,4.05,2.78,1.45,1.87,stone[0]);
  rock(-.14,1.47,4.81,1.86,.83,1.15,0x9e876a,1);
  for(let i=0;i<8;i++){
    const u=(rng()-.5)*10,v=1.45+rng()*4.5,r=.23+rng()*.62;
    rock(u,-1.10+rng()*1.06,v,r*(1.05+.46*rng()),r*.83,r,stone[i%5]);
  }
  for(const [u,y,v,w,d] of [[1.38,3.56,2.95,.82,.64],[-.33,2.19,5.07,1.15,.75]]){
    const g=new T.CylinderGeometry(1,.86,.10,11);
    f.geo(g,u,y,v,0x608b7d,'water',w,1,d,.022);g.dispose();
    rock(u-w*.78,y-.13,v+.31,.44,.27,.44,tufa);
    rock(u+w*.68,y-.15,v+.39,.55,.30,.42,stone[2]);
  }
  f.box(4.05,waterY,0,1.38,.038,1.33,0x608b7d,'water');
  spill(f,[[3.38,waterY+.007,.02,.035,.66],[3.14,waterY-.034,.13,.12,.64],
    [2.67,waterY-.32,.57,.33,.45,.033],[2.22,waterY-1.03,1.14,.52,.23,.08],
    [1.82,waterY-2.86,1.70,.46,.13,.057],[1.51,5.14,2.28,.42,.11,-.04],
    [1.34,3.58,2.95,.66,.065,.025]]);
  spill(f,[[.82,3.57,3.25,.28,.05],[.61,3.43,3.65,.37,.13,.045],
    [.20,2.86,4.13,.44,.15,-.028],[-.06,2.21,4.64,.53,.10]]);
  for(const [u,y,v] of [[2.84,3.84,2.17],[.37,3.48,2.67],[2.93,2.91,3.34],[-1.13,2.11,4.88],[.90,2.12,5.02]]){
    rock(u,y,v,.35,.24,.36,0x788265);
  }
}

function greenery(f,rng){
  // Broken, asymmetrical clumps rather than a continuous hedge in front of the water.
  for(const [u,y,v,s,lean] of [[4.32,1.07,3.12,1.08,.8],[-2.82,.51,4.13,.98,-.75],[3.32,3.16,2.88,.61,.51]]){
    const trunk=[u+lean*s,y+1.47*s,v+.23*s];
    f.rod(u,y,v,...trunk,.122*s,0x77563f,'wood',5);
    for(let i=0;i<4;i++){
      const a=i*2.4+u,r=(.40+rng()*.83)*s;
      const tip=[trunk[0]+Math.cos(a)*r,trunk[1]+(.34+rng()*.55)*s,trunk[2]+Math.sin(a)*r];
      f.rod(...trunk,...tip,.057*s,0x806147,'wood',4);
      f.ball(...tip,s*(.64+rng()*.17),s*(.31+rng()*.24),s*(.61+rng()*.14),greens[i],'leaf',i===0?1:0);
    }
  }
  for(const [u,y,v,s] of [[-3.72,-.4,3.1,.62],[-1.6,1.67,4.29,.47],[2.5,2.45,4.25,.54],
    [4.26,.35,5.00,.60],[3.5,9.74,1.26,.36],[-2.44,9.21,.94,.28],[7.2,-.46,2.22,.59]]){
    for(let i=0;i<2;i++){
      const a=i*2.4+u,r=s*(.36+rng()*.29);
      f.ball(u+Math.cos(a)*r,y+s*(.27+rng()*.35),v+Math.sin(a)*r,s*.59,s*.47,s*.58,greens[i],'leaf',0);
    }
  }
}

export function brokenAqueduct(k){
  // Local horizontal runs north/south; positive depth faces the playable basin.
  const f=frontage(k,-37.2,0,Math.PI/2), rng=random(4317);
  const waterY=run(f,[4.6,11.2,17.8,24.4],6.35,true,rng);
  run(f,[-23.2,-16.6,-10,-3.4],5.42,false,rng);
  rockSpring(f,waterY,rng);
  greenery(f,rng);
}
