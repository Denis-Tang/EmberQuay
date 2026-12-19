import * as T from 'three';
import {frontage} from './facades.js';

const PI=Math.PI, TAU=2*PI;
const wall=0xb9855f, foot=0xad7d59, lip=0xc3966d, shade=0x9d7358;
const roof=[0x316b70,0x347276,0x397c7b,0x3d807b,0x437e78,0x427974];
const vec2=points=>points.map(([u,y])=>new T.Vector2(u,y));

function panel(f,outline,color,holes=[],v=0){
  const shape=new T.Shape(vec2(outline));
  for(const hole of holes)shape.holes.push(new T.Path(vec2(hole)));
  const g=new T.ShapeGeometry(shape);
  f.geo(g,0,0,v,color);g.dispose();
}

// Join surfaces at their edges, rather than overlaying stones or glaze decals.
function strip(meshes,color,a,b,c,d){
  if(!meshes.has(color))meshes.set(color,[]);
  meshes.get(color).push(...a,...b,...c,...a,...c,...d);
}

function submit(f,meshes,material){
  for(const [color,xyz] of meshes){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.computeVertexNormals();f.geo(g,0,0,0,color,material);g.dispose();
  }
}

function arch(u,r,sill,spring,rise){
  const rim=[[u-r,sill],[u+r,sill]];
  for(let i=0;i<=16;i++){
    const a=PI*i/16;
    rim.push([u+r*Math.cos(a),spring+rise*Math.sin(a)]);
  }
  return rim;
}

function blindBay(f,meshes,bay){
  const {u,r,sill,spring,rise,mouth,low}=bay;
  const inset=low ? .105 : .15, depth=low ? .44 : .31;
  const bevel=arch(u,r-inset,sill+inset,spring,rise-inset);
  const back=arch(u,r-inset-.04,sill+inset+.025,spring,rise-inset-.03);
  const at=(rim,i,v)=>[...rim[i],v];
  for(let i=0;i<mouth.length;i++){
    const j=(i+1)%mouth.length;
    const color=low?0xb1805e:i===9||i===10?0xcba278:i%2?lip:0xba8d65;
    strip(meshes,color,at(mouth,i,0),at(mouth,j,0),at(bevel,j,-.07),at(bevel,i,-.07));
    strip(meshes,shade,at(bevel,i,-.07),at(bevel,j,-.07),at(back,j,-depth),at(back,i,-depth));
  }
  panel(f,back,low?0xa47758:0x366061,[],-depth);
  if(!low){
    for(let i=0;i<11;i++){
      const a=(i+.5)*PI/11;
      f.tilt(u+(r+.09)*Math.cos(a),spring+(rise+.09)*Math.sin(a),.065,
        .19,Math.hypot(r*Math.sin(a),rise*Math.cos(a))*.26,.16,
        i===5?0xd1a251:i%2?0xd8b480:0xebd3a3,'stone',0,a);
    }
    for(const s of [-1,1]){
      f.cyl(u+s*(r+.095),(spring+sill)/2,.027,.085,.109,spring-sill,0xe3c898,'stone',8);
      f.cyl(u+s*(r+.095),spring-.054,.027,.134,.113,.14,0x498883,'stone',8);
    }
  }
}

// West overflow, dry since the aqueduct broke. Both open vessels are sunk
// below the wall plane; at no point does either rim project into the lane.
function overflow(f){
  const turning=(profile,y,v,color,sx,sz,tilt=0)=>{
    const g=new T.LatheGeometry(vec2(profile),20);
    if(tilt)g.rotateX(tilt);
    f.geo(g,0,y,v,color,'stone',sx,1,sz);g.dispose();
  };
  turning([[.23,0],[.20,.13],[.15,.27],[.124,.30],[.081,.29],[.078,.09]],.94,-.392,0x746d59,1,1,PI/2);
  turning([[.80,0],[1,.16],[1,.22],[.83,.224],[.73,.116],[.02,.073]],.45,-.205,0x987756,.57,.197);
}

function elevation(f,span,h,spec,west){
  const half=span/2, base=h*.782, crest=h*.91;
  const bays=spec.map(([center,width,sill,spring,rise])=>{
    const u=span*center, r=span*width;
    return {u,r,sill,spring,rise,mouth:arch(u,r,sill,spring,rise)};
  });
  if(west)bays.push({u:0,r:.89,sill:.28,spring:1.01,rise:.43,mouth:arch(0,.89,.28,1.01,.43),low:true});
  const kick=west ? .24 : .57;
  function field(lo,hi,color,holes){panel(f,[[-half,lo],[half,lo],[half,hi],[-half,hi]],color,holes);}
  field(0,kick,foot);
  f.box(0,h-.06,.059,span+(Math.abs(f.angle)===PI/2?-.18:.4),.18,.28,0xe8c58e);
  for(const s of [-1,1]){
    const u=s*(half-.2);
    f.cyl(u,h*.47,-.045,.22,.29,h*.94,0xca9967,'stone',10);
    f.cyl(u,h*.91,-.045,.327,.22,.41,0x418381,'stone',10);
    f.cyl(u,h*.951,-.045,.31,.32,.12,0xdbaf6a,'stone',10);
  }
  field(kick,base,wall,bays.map(b=>b.mouth));
  field(crest,h,lip);
  const meshes=new Map(), tide=new Map();
  for(const bay of bays)blindBay(f,meshes,bay);
  submit(f,meshes,'stone');

  // Continuous, broad ceramic water-ribbons. All joints are shared vertices,
  // including the framing courses. No luminous, mirrored or animated surface.
  const course=(i,j)=>{
    const t=i/32, wave=.115*Math.sin(TAU*t)+.035*Math.sin(2*TAU*t);
    return [(t-.5)*span,[base,base+.18+wave,base+.36+wave,crest][j],0];
  };
  const ribbon=[0x4c7973,0x588b83,0x3e726e];
  for(let i=0;i<32;i++)for(let j=0;j<3;j++){
    strip(tide,ribbon[j],course(i,j),course(i+1,j),course(i+1,j+1),course(i,j+1));
  }
  submit(f,tide,'roof');
  if(west)overflow(f);
}

function cupola(f,w,d,h){
  const count=48, courses=24, rise=3.78, spring=h+.71;
  const shoulder=new Map(), tiles=new Map();
  const point=(a,y,scale,square=false)=>{
    const s=Math.sin(a),c=Math.cos(a),r=square?scale/Math.max(Math.abs(s),Math.abs(c)):scale;
    return [w/2*r*c,y,d/2*r*s];
  };
  const rings=[[h,1,true],[h+.27,.92],[h+.41,.91],[h+.52,.94],[spring,.91]];
  const masonry=[0xb8865f,0x987c60,0x5e8072,0x47776f];
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<count;i++){
    const a=TAU*i/count,b=TAU*(i+1)/count;
    strip(shoulder,masonry[j],point(b,...rings[j]),point(a,...rings[j]),point(a,...rings[j+1]),point(b,...rings[j+1]));
  }
  submit(f,shoulder,'stone');

  // Broad glazed courses share the same shell. The rolled laps are moulded
  // into it, without raised seams or slots that could flicker at distance.
  function tilePoint(i,j){
    const t=j/courses*PI/2, a=TAU*i/count;
    const s=Math.sin(t), c=Math.cos(t), rows=1+.009*Math.sin(24*t);
    const belly=.91*c*(1+.17*s);
    const p=point(a,spring+rise*s,belly*rows);
    const dr=.91*(-s*(1+.17*s)+.17*c*c)*rows+belly*.216*Math.cos(24*t);
    const dy=rise*c;
    const n=new T.Vector3(dy*Math.cos(a)/(w/2),-dr,dy*Math.sin(a)/(d/2)).normalize();
    return {p,n:n.toArray()};
  }
  const grid=Array.from({length:courses+1},(_,j)=>Array.from({length:count+1},(_,i)=>tilePoint(i,j)));
  for(let j=0;j<courses;j++)for(let i=0;i<count;i++){
    const a=TAU*(i+.5)/count, course=Math.floor(j/4);
    const pool=.50*Math.sin(2*a-course*.78)+.31*Math.sin(3*a+course*1.2)+.10*Math.cos(i*2+course);
    const color=roof[Math.max(0,Math.min(5,Math.floor(3+pool*3)))];
    if(!tiles.has(color))tiles.set(color,{xyz:[],normals:[]});
    const {xyz,normals}=tiles.get(color), prev=grid[j], next=grid[j+1];
    const patch=[prev[i+1],prev[i],next[i]];
    if(j<courses-1)patch.push(prev[i+1],next[i],next[i+1]);
    for(const {p,n} of patch){xyz.push(...p);normals.push(...n);}
  }
  for(const [color,{xyz,normals}] of tiles){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    f.geo(g,0,0,0,color,'roof');g.dispose();
  }
  const top=spring+rise;
  f.cyl(0,top+.05,0,.22,.44,.27,0x557c76,'roof',20);
  f.ball(0,top+.34,0,.24,.24,.24,0x8e8666,'roof',2);
}

// Only visual geometry. ruins-map owns the original temple collision box.
export function cistern(k,x,z,w,d,h){
  elevation(frontage(k,x,z+d/2),w,h,[[-.315,.111,2.31,3.18,.64],[0,.156,2.17,3.28,1.08],[.315,.111,2.31,3.18,.64]],false);
  elevation(frontage(k,x+w/2,z,PI/2),d,h,[[-.30,.122,2.17,3.20,.86],[0,.122,2.17,3.27,.90],[.30,.122,2.17,3.20,.86]],false);
  elevation(frontage(k,x,z-d/2,PI),w,h,[[-.225,.158,2.34,3.34,.92],[.225,.158,2.34,3.34,.92]],false);
  elevation(frontage(k,x-w/2,z,-PI/2),d,h,[[-.30,.111,2.24,3.17,.85],[0,.133,2.49,3.35,.96],[.30,.111,2.24,3.17,.85]],true);
  cupola(frontage(k,x,z),w,d,h);
}
