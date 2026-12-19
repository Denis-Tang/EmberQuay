import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';

// Local coordinates, batched into the ordinary rough world materials. Surface
// bands meet edge-to-edge: there are no stacked stain or seam planes.
function surfaces(k,x,z){
  const batches=new Map();
  function triangle(a,b,c,tint,material='stone'){
    const id=`${material}/${tint}`;
    if(!batches.has(id))batches.set(id,{tint,material,xyz:[]});
    batches.get(id).xyz.push(...a,...b,...c);
  }
  function quad(a,b,c,d,tint,material){
    triangle(a,b,c,tint,material);triangle(a,c,d,tint,material);
  }
  function band(lo,hi,color,material,skip=-1){
    for(let i=0;i<lo.length;i++)if(i!==skip){
      const j=(i+1)%lo.length;
      quad(lo[i],lo[j],hi[j],hi[i],typeof color==='function'?color(i):color,material);
    }
  }
  function flush(){
    for(const {tint,material,xyz} of batches.values()){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals();
      k.mesh(g,x,0,z,1,1,1,0,0,0,tint,material);g.dispose();
    }
  }
  return {triangle,quad,band,flush};
}

const ledge=[[-.96,-.96],[-1,-.76],[-1,-.42],[-1,.43],[-.996,.78],[-.94,.97],
  [-.36,1],[.36,1],[.94,.97],[1,.77],[1,.22],[1,-.40],[.97,-.91],[.34,-1],[-.39,-1]];

function tomb(k,x,z,w,d,h){
  const {triangle,quad,band,flush}=surfaces(k,x,z), rng=random(62117);
  // Fold the beds into a tilted scarp above the old wall height. The lower
  // beds still fill the rectangular gameplay blocker, aside from surface relief.
  const beds=[ // y, width, depth, shift x/z, vertical slip, red sandstone
    [-.08,.997,.997,0,0,0,0x9d644d],
    [.26,.993,.990,0,0,.025,0xad7355],
    [.83,.966,.980,0,0,.071,0xb98260],
    [1.47,.992,.991,0,0,.092,0xae7258],
    [2.23,.982,.979,0,0,.136,0xbc805c],
    [2.88,.989,.991,0,0,.126,0xa56951],
    [3.48,.974,.988,0,0,.173,0xbf8862],
    [4.08,.994,.997,0,0,.178,0xb67c58],
    [h-.94,.985,.976,0,0,.33,0x9c604a],
    [h-.48,.995,.995,0,0,.39,0xba7c56],
    [h+.53,.967,.969,0,0,.33,0xad6b4f],
    [h+.98,.867,.727,.37,-.44,.63,0xb67651],
    [h+1.26,.713,.692,.64,-.61,.88,0x9e6149],
    [h+1.69,.538,.543,1.06,-.63,.91,0xb87b55],
  ];
  const rings=beds.map(([y,sx,sz,dx,dz,slip],j)=>ledge.map(([a,b],i)=>{
    const wrinkle=(rng()-.5)*.025;
    if((i===2||i===3)&&j<=6)return [-w/2+.025+(1-sx)*.7,y,b*d/2];
    return [a*(sx+wrinkle)*w/2+dx,y+slip*(.68*a-.40*b+(rng()-.5)*.44),b*(sz+wrinkle)*d/2+dz];
  }));
  for(let j=0;j<rings.length-1;j++){
    band(rings[j],rings[j+1],i=>new T.Color(beds[j][6])
      .multiplyScalar(i%5===0?.94:i%5===3?1.055:1).getHex(),'stone',j>=1&&j<6?2:-1);
  }
  const crown=rings.at(-1);
  for(let i=0;i<crown.length;i++)triangle(crown[i],crown[(i+1)%crown.length],[1.16,h+1.53,-.84],0xc68b63);

  // A proper recess in the west rock face, with a solid sealed back. The
  // burial lintel and splayed jambs occupy the actual cut, not a wall decal.
  const widths=[1.16,1.17,1.11,1.00,.86,.65], backX=-w/2+.38;
  const mouth=widths.map((width,i)=>{
    const r=rings[i+1], y=r[2][1], shift=.20-.051*i;
    return [r[2],[r[2][0],y,shift-width],[r[2][0],y,shift+width],r[3]];
  });
  const inner=mouth.map(([,a,b],i)=>[
    [backX,a[1]+(i===0?.09:i===5?-.16:0),a[2]+.15],
    [backX,b[1]+(i===0?.09:i===5?-.16:0),b[2]-.15],
  ]);
  for(let i=0;i<mouth.length-1;i++){
    const [a,b,c,d]=mouth[i], [e,f,g,j]=mouth[i+1];
    const [l,r]=inner[i], [lt,rt]=inner[i+1];
    quad(a,b,f,e,beds[i+1][6]);quad(c,d,j,g,beds[i+1][6]);
    quad(b,l,lt,f,i%2?0xa16e50:0xad7958);quad(r,c,g,rt,0xae7859);
    quad(l,r,rt,lt,0x876252);
  }
  quad(mouth[0][1],mouth[0][2],inner[0][1],inner[0][0],0xb6835c);
  quad(mouth[5][2],mouth[5][1],inner[5][0],inner[5][1],0x9d684e);
  flush();

  // Broken fins of rock and a winged solar seal on the processional (north) face.
  const north=frontage(k,x,z-d/2,Math.PI);
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      const height=3.15+i*1.17+(s>0?.78:0);
      north.cyl(s*(2.25+i*.48),height/2,-.12,.32,.48,height,i===1?0xa6654a:0xc2865b,'stone',7);
      north.ball(s*(2.23+i*.48),height,-.16,.43,.53,.41,0xb0714e,'stone',0);
    }
    for(let i=0;i<7;i++){
      const u=.58+i*.29, y=3.24+.12*i+.015*i*i;
      north.tilt(s*u,y,.058,.265,1.16-i*.081,.524,i%2?0x38565a:0x487671,'stone',0,-s*.22);
      north.tilt(s*u,y+.47-i*.039,.34,.28,.19,.11,0xd8a153,'stone',0,s*.31);
    }
  }
  north.ball(0,3.43,.15,.76,.76,.29,0x813a26,'stone',2);
  north.ball(0,3.43,.31,.63,.63,.21,0xde9948,'stone',2);
  for(let i=0;i<7;i++){
    const dx=-2.7+i*.91, rise=i<3?1.4+i*.87:1.83-.25*(i-3);
    k.sphere(x+dx,h+.35,z-.64,.91,rise,1.68,0xb56b44,'stone',0);
  }
  const f=frontage(k,x+backX,z,-Math.PI/2);
  // A weathered stepped lintel and a broad split-river carving on the seal.
  function relief(points,offset,depth,tint){
    const shape=new T.Shape(points.map(([u,y])=>new T.Vector2(u,y)));
    const g=new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth});
    f.geo(g,0,0,offset,tint);g.dispose();
  }
  relief([[-.47,2.83],[.47,2.83],[.43,3.04],[.30,3.04],[.29,3.16],[-.31,3.16],[-.31,3.00],[-.46,3.00]],
    -.018,.101,0xb58766);
  for(const s of [-1,1]){
    relief([[s*.036,.76],[s*.13,.80],[s*.13,1.47],[s*.58,1.87],[s*.52,2.12],[s*.31,2.03],[s*.036,1.59]],
      -.021,.085,0x9e745e);
    relief([[s*.64,.48],[s*.87,.48],[s*.75,1.42],[s*.72,1.80],[s*.55,1.88],[s*.55,1.47]],
      -.015,.13,0xa57a5e);
  }
}

const timber=0x836045, endGrain=0x9f7953, hemp=0xa58961;
const across=[-1,-.95,-.65,-.32,-.038,0,.042,.36,.71,.955,1];
const along=[-1,-.959,-.73,-.49,-.24,-.037,.031,.27,.51,.73,.948,1];

function fieldCamp(k,x,z,w,d,h){
  const {quad,band,flush}=surfaces(k,x,z);
  const nx=across.length-1,nz=along.length-1, perimeter=[];
  for(let j=0;j<nz;j++)perimeter.push([0,j]);
  for(let i=0;i<nx;i++)perimeter.push([i,nz]);
  for(let j=nz;j>0;j--)perimeter.push([nx,j]);
  for(let i=nx;i>0;i--)perimeter.push([i,0]);
  const corner=(u,v)=>Math.abs(u*v)**5;
  const earth=(top,u,v)=>{
    const cut=corner(u,v), fold=Math.sin(3.3*v+2*u)*Math.sin(8*v-5*u);
    const beds=[[-.075,.050,0],[.49,.069,.068],[1.12,.057,.096],[1.87,.082,.17],[2.45,.087,.24]];
    const [y,inset,rough]=beds[top];
    const shoulder=top===4?.15*Math.max(0,u)**4:0;
    return [u*(w/2-inset-.07*cut)+fold*rough*.32-shoulder,y+rough*(.64*v-.30*u+fold),
      v*(d/2-inset-.082*cut)+fold*rough*.24];
  };
  const edge=perimeter.map(([i,j])=>[across[i],along[j]]);
  const cuts=[0,1,2,3,4].map(layer=>edge.map(([u,v])=>earth(layer,u,v)));
  const tones=[0xa17051,0xba9168,0xb18460,0xc0986e];
  for(let j=0;j<4;j++)band(cuts[j],cuts[j+1],i=>new T.Color(tones[j])
    .multiplyScalar(.97+.044*Math.sin(i*.58+j*.54)).getHex(),'stone');

  // Off-center ridge, different hips, and an actual catenary-like dip in each
  // fabric panel. Keep the east tie line west of the stone gallery (x=15.6).
  function panel(u,v){
    const t=Math.abs(u), sag=Math.sin(Math.PI*t), long=Math.sin(Math.PI*(v+1)*.5);
    const mid=-.42+.24*v, eave=u<0?-w/2+.25:w/2-.36;
    const ridge=h+1.31+.32*v, hem=h+(u<0?.28:.43)+.16*v;
    return [mid+(eave-mid)*t,ridge+(hem-ridge)*t-.52*sag-.16*long*(.65+.35*t)
      +.036*sag*Math.sin(v*12+u*3),v*(d/2-.18)+.09*u];
  }
  const eaves=edge.map(([u,v])=>panel(u,v));
  const eyelets=eaves.map(([a,b,c],i)=>{
    const [u,v]=edge[i];
    return [a-(u>0?.014:.045)*u,b-.29-.048*Math.cos(v*9+u*3),c-.034*v];
  });
  band(cuts[4],eyelets,i=>i<3||i>=edge.length-4?0xa8774f:0xb38e65,'fabric');
  band(eyelets,eaves,i=>i%7===3?0x9b6e47:0xaa7c51,'fabric');
  flush();

  // Shared normals across cloth seams, and an opaque return face offset by
  // real fabric/lining thickness instead of coincident double-sided planes.
  const vertices=along.flatMap(v=>across.flatMap(u=>panel(u,v)));
  const stride=nx+1, indices=[], panels=new Map();
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const a=j*stride+i,b=a+stride;
    const face=[a,b,a+1,a+1,b,b+1];indices.push(...face);
    const color=i===0||i===nx-1||j===0||j===nz-1?0xad865b:i===4||i===5?0xcaa877:
      j===5?0xb78b59:i>6&&j>=6?0xb98c5e:i<4?0xc39c69:0xc7a274;
    if(!panels.has(color))panels.set(color,[]);
    panels.get(color).push(...face);
  }
  const roof=new T.BufferGeometry();
  roof.setAttribute('position',new T.Float32BufferAttribute(vertices,3));roof.setIndex(indices);roof.computeVertexNormals();
  for(const [color,index] of panels){
    // Pack only the vertices used by this tint, while preserving seam normals.
    const p=[],n=[], normals=roof.attributes.normal.array;
    for(const i of index){p.push(...vertices.slice(3*i,3*i+3));n.push(...normals.subarray(3*i,3*i+3));}
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    k.mesh(g,x,0,z,1,1,1,0,0,0,color,'fabric');g.dispose();
  }
  roof.setAttribute('position',new T.Float32BufferAttribute(vertices.map((v,i)=>i%3===1?v-.045:v),3));
  roof.setIndex(indices.reverse());roof.computeVertexNormals();
  k.mesh(roof,x,0,z,1,1,1,0,0,0,0xa17c55,'fabric');roof.dispose();

  const pole=(a,b,r,c=timber,m='wood')=>k.rod(x+a[0],a[1],z+a[2],x+b[0],b[1],z+b[2],r,c,m,7);
  for(const [i,v] of [-.94,-.31,.36,.94].entries()){
    const peak=panel(0,v), left=panel(-1,v), right=panel(1,v);
    pole([left[0],left[1]-.44,left[2]],[right[0],right[1]-.44,right[2]],.08,endGrain);
    const t=(peak[0]-left[0])/(right[0]-left[0]);
    pole([peak[0],T.MathUtils.lerp(left[1],right[1],t)-.42,peak[2]],
      [peak[0]+.04,peak[1]+.13,peak[2]],.072);
    for(const [s,tip] of [[-1,left],[1,right]]){
      const shoe=[tip[0]+.042*s,1.98+(i%2)*.15,tip[2]-.105*v];
      pole(shoe,[tip[0]+.018*s,tip[1]+.14,tip[2]],.071);
      for(const y of [tip[1]-.153,tip[1]-.065])
        pole([tip[0]+.019*s,y-.032,tip[2]],[tip[0]+.019*s,y+.026,tip[2]-.004],.091,hemp,'fabric');
      const brace=panel(s,v+(i<2?.31:-.31));
      pole([tip[0]+.045*s,tip[1]-.76,tip[2]],[brace[0]+.038*s,brace[1]-.24,brace[2]],.048,endGrain);
    }
  }
  // The sun-facing end is braced from outside. A rolled flap and contrasting
  // tied seams make the cloth read as a field tent rather than a plaster wall.
  const front=frontage(k,x,z+d/2);
  for(const s of [-1,1]){
    front.rod(s*2.62,.02,.02,s*2.52,5.53,.045,.1,0x633b25,'wood',8);
    front.rod(s*2.52,5.38,.045,-.18,6.58,.04,.094,timber,'wood',8);
    front.rod(s*2.55,4.64,.085,s*1.48,5.79,.068,.079,endGrain,'wood',7);
    front.rod(s*2.53,5.16,.04,s*2.53,5.38,.04,.121,0xefca8d,'fabric',9);
    front.tilt(s*1.89,3.67,.02,.68,2.22,.074,0x974531,'fabric',0,-s*.047);
    for(const y of [2.76,2.99,4.35])front.box(s*1.89,y,.073,.65,.09,.047,0xe4bb77,'fabric');
  }
  front.rod(-2.74,4.78,.17,2.76,4.72,.17,.18,0xae7341,'fabric',10);
  for(const u of [-2,-.7,.7,2])front.rod(u-.055,4.75,.17,u+.055,4.75,.17,.197,0x6a412e,'wood',10);
  for(let i=0;i<5;i++)front.tilt(0,.25+.42*i,.019,4.91,.39,.12,i%2?0xac754a:0xad7953,'wood',0,.008*(i-2));
  for(const u of [-2.14,-.62,1.96])front.box(u,1.21,.12,.14,2.41,.17,0x755039,'wood');
  for(let i=0;i<3;i++)front.rod(-1.2+i*.94,4.78,.07,-1.14+i*.94,2.45,.07,.036,0x765339,'wood');

  // A small shored cut and a survey rail on the courtyard side; most of the
  // excavated face at head height remains quiet, uninterrupted soil.
  const f=frontage(k,x-w/2+.069,z,-Math.PI/2);
  for(const u of [-2.50,-1.43,.04]){
    f.rod(u+.035,.04,-.026,u,.95,.004,.057,timber,'wood',7);
    f.rod(u,.81,.006,u,.89,.011,.081,hemp,'fabric',7);
  }
  f.rod(-2.65,.57,.012,.19,.61,.015,.071,endGrain,'wood',7);
  f.rod(-2.61,.28,.005,.16,.34,.010,.072,timber,'wood',7);
  f.tilt(1.68,1.27,.014,.70,.32,.086,endGrain,'wood',0,-.092);
  f.tilt(1.69,1.28,.061,.39,.083,.024,0xb39466,'wood',0,-.092);
  f.rod(1.31,.05,-.037,1.47,1.53,-.012,.048,timber,'wood',7);

  // The crew hung a battered sieve from the west rigging above the datum.
  // Use a broad dusty insert rather than an alias-prone wire grid.
  const u=1.94, yy=3.60;
  f.tilt(u,yy,-.020,1.00,.53,.075,0xad8a59,'fabric',0,.08);
  for(const s of [-1,1]){
    f.rod(u+s*.53,yy-.29+s*.04,.004,u+s*.53-.042,yy+.27+s*.04,.004,.047,timber,'wood');
    f.rod(u-.56,yy+s*.29-.044,.002,u+.53,yy+s*.29+.043,.002,.046,endGrain,'wood');
    f.rod(u+s*.47,yy+.30+s*.038,-.029,u+s*.27,4.55,-.21,.028,hemp,'fabric');
  }
}

// The caller retains the existing temple collision block. Nothing in this
// module adds colliders, changes routes, or consumes the parent map's RNG.
export function excavation(k,x,z,w,d,h){
  if(z<0)tomb(k,x,z,w,d,h);
  else fieldCamp(k,x,z,w,d,h);
}
