import * as T from 'three';
import {random} from './world-kit.js';

const sandstone=0xb98b66, pale=0xc79c76, redStone=0xa57155, broken=0x996b51;
const diadem=0xa17c61, pigment=0x965b45, sand=0xc69971;
const tau=Math.PI*2;
const signedPow=(x,p)=>Math.sign(x)*Math.pow(Math.abs(x),p);
const bell=(x,r)=>Math.exp(-Math.pow(x/r,2));

// All sculpture parts use opaque world stone. The local axes have a positive
// determinant, so the authored face winding also works after laying the head over.
function frame(x,y,z,yaw,roll=0,tilt=0){
  const q=new T.Quaternion().setFromEuler(new T.Euler(tilt,yaw,roll,'YXZ'));
  return {x,y,z,q};
}

function place(k,g,f,color){
  g.applyQuaternion(f.q);
  k.mesh(g,f.x,f.y,f.z,1,1,1,0,0,0,color,'stone');
  g.dispose();
}

// Compute normals on the full surface before splitting the stone colors, so
// staining and broken layers never add overlapping faces or shading seams.
function sculpt(k,f,points,faces){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));
  g.setIndex(faces.flatMap(([a,b,c])=>[a,b,c]));
  g.computeVertexNormals();
  const colors=new Map();
  for(const [a,b,c,color] of faces){
    if(!colors.has(color))colors.set(color,{p:[],n:[],i:[],ids:new Map()});
    const {p,n,i,ids}=colors.get(color);
    for(const j of [a,b,c]){
      if(!ids.has(j)){
        ids.set(j,p.length/3);
        p.push(...points[j]);
        n.push(...g.attributes.normal.array.subarray(j*3,j*3+3));
      }
      i.push(ids.get(j));
    }
  }
  for(const [color,{p,n,i}] of colors){
    const part=new T.BufferGeometry();
    part.setAttribute('position',new T.Float32BufferAttribute(p,3));
    part.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    part.setIndex(i);
    place(k,part,f,color);
  }
  g.dispose();
}

function cut(k,f,outline,back,depth,bevel,color){
  const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
  const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:bevel,
    bevelThickness:bevel,bevelSegments:1,steps:1});
  g.translate(0,0,back);
  place(k,g,f,color);
}

// Anatomical height, half width, setback at the temples, and forward fullness.
const profile=[
  [-3.22,1.00,-.23,.58],[-3.01,1.63,-.27,1.02],[-2.63,2.06,-.33,1.45],
  [-2.03,2.43,-.42,1.58],[-1.35,2.68,-.49,1.51],[-.60,2.91,-.60,1.57],
  [.18,3.00,-.67,1.60],[.90,2.82,-.66,1.74],[1.59,2.73,-.55,1.98],
  [2.35,2.82,-.44,1.76],[2.92,2.77,-.42,1.53],[3.19,2.49,-.44,1.28],
];

function facialStone(x,y){
  const ax=Math.abs(x), eye=ax-1.23;
  const eyeY=y-(.64+.14*(1-Math.pow(eye/.73,2))+.11*eye);
  const browY=y-(1.23-.20*eye-.24*eye*eye);
  const eyeWidth=bell(eye,.68), noseWidth=.25+.25*bell(y+.58,.53);
  const mouthY=y-(-1.56+.14*bell(x,.34)+.10*ax);
  const mouthWidth=bell(x,1.02);
  // The socket, eyelids, nose and mouth are one continuous piece of relief.
  return .36*bell(eye,.83)*bell(browY,.21) - .51*eyeWidth*bell(eyeY,.43)
    + eyeWidth*(.21*bell(eyeY+.02,.145)+.145*bell(eyeY-.145,.09)+.09*bell(eyeY+.19,.13))
    + .32*bell(ax-1.62,.76)*bell(y+.18,.49) - .16*bell(ax-1.78,.64)*bell(y+1.16,.62)
    + .79*bell(x,noseWidth)*bell(y-.19,1.05)+.84*bell(x,.46)*bell(y+.49,.36)
    + .32*bell(ax-.46,.24)*bell(y+.55,.26)-.26*bell(ax-.35,.15)*bell(y+.76,.14)
    + .22*bell(x,1.02)*bell(y+1.30,.61)-.08*bell(x,.14)*bell(y+1.08,.25)
    + mouthWidth*(.19*bell(mouthY-.16,.17)-.21*bell(mouthY,.105)+.24*bell(mouthY+.19,.19))
    - .16*bell(x,.88)*bell(y+2.02,.19)+.30*bell(x,.98)*bell(y+2.59,.34);
}

function face(k,f){
  const cols=36;
  const rows=[...new Set([...Array.from({length:33},(_,i)=>-3.22+i*6.41/32),
    ...profile.map(([y])=>y),-.76,-.49,.60,.76,1.23,-1.56,-1.36])].sort((a,b)=>a-b)
    .filter((y,i,a)=>!i||y-a[i-1]>.035);
  const p=[], faces=[];
  const quad=(a,b,c,d,color)=>faces.push([a,b,d,color],[a,d,c,color]);
  let j=0;
  for(const y of rows){
    while(j<profile.length-2&&y>profile[j+1][0])j++;
    const [lo,w,d,b]=profile[j], [hi,W,D,B]=profile[j+1], t=(y-lo)/(hi-lo);
    for(let i=0;i<=cols;i++){
      const u=i*2/cols-1, x=u*(w+(W-w)*t), edge=1-u*u;
      // A weathered shear crosses only one cheek and disappears into the jaw.
      const shear=1.94+.25*Math.sin(y*2.7)+.12*y;
      const wear=.038*Math.sin(x*5.9+y*4.7)+.029*Math.sin(x*12.1-y*8.7);
      const cleft=.25*bell(x-shear,.22)*bell(y-.08,1.55);
      p.push([x+.039*Math.sin(y*5.4)*Math.abs(u),y,
        d+(D-d)*t+(b+(B-b)*t)*Math.pow(edge,.73)+facialStone(x,y)*Math.min(1,edge*2.8)+wear-cleft]);
    }
  }
  const at=(i,j)=>j*(cols+1)+i, end=rows.length-1;
  for(let j=0;j<end;j++)for(let i=0;i<cols;i++){
    // Traces of mineral pigment follow the sculpted eyelids and lips. Colour
    // the original triangles rather than laying a second skin over the face.
    const a=at(i,j), b=at(i+1,j+1);
    const x=Math.abs((p[a][0]+p[b][0])*.5), y=(rows[j]+rows[j+1])*.5;
    const e=x-1.23, lid=.78-.26*e*e+.11*e, brow=1.23-.20*e-.24*e*e;
    let tone=sandstone;
    if(Math.abs(e)<.79&&Math.abs(y-lid)<.14)tone=0x584239;
    else if(Math.abs(e)<.88&&Math.abs(y-brow)<.13)tone=0x81523a;
    else if(x<.94&&Math.abs(y+1.56-.14*bell(x,.34)-.10*x)<.1)tone=0x734435;
    else if(x<.89&&Math.abs(y+1.57)<.32)tone=0xa0654a;
    quad(a,at(i+1,j),at(i,j+1),b,tone);
  }
  // Wrap the face into a heavy, chipped skull instead of leaving a relief slab.
  const rim=[...Array.from({length:cols},(_,i)=>at(i,0)),...Array.from({length:end},(_,i)=>at(cols,i)),
    ...Array.from({length:cols},(_,i)=>at(cols-i,end)),...Array.from({length:end},(_,i)=>at(0,end-i))];
  let last=rim;
  for(const [scale,depth,c] of [[1.04,-1.24,sandstone],[.81,-2.57,redStone],[.47,-3.14,broken]]){
    const ring=rim.map((id,i)=>{
      const [x,y]=p[id], chip=.10*Math.sin(i*.47)+.07*Math.cos(i*.91);
      return p.push([x*scale+.14*(1-scale),y*scale+.14*Math.sin(i*.23),depth+chip])-1;
    });
    for(let i=0;i<rim.length;i++){
      const n=(i+1)%rim.length;
      quad(last[n],last[i],ring[n],ring[i],c);
    }
    last=ring;
  }
  const center=p.push([.14,.13,-3.36])-1;
  for(let i=0;i<last.length;i++)faces.push([last[(i+1)%last.length],last[i],center,broken]);
  sculpt(k,f,p,faces);
}

function crown(k,f){
  // Missing finial and a diagonal break keep the crown readable in silhouette.
  cut(k,f,[[-3.14,2.28],[-2.65,2.53],[2.58,2.61],[2.93,2.20],[3.2,2.72],
    [2.79,3.00],[2.45,3.08],[2.19,3.62],[1.83,3.41],[1.57,3.70],[1.25,3.46],
    [.56,4.56],[.14,4.65],[-.36,4.48],[-.77,3.92],[-1.17,3.92],[-1.17,4.18],
    [-1.60,4.18],[-1.60,3.67],[-2.15,3.64],[-2.15,3.32],[-2.75,3.32],[-3.08,3.05]],
  -1.34,2.83,.11,diadem);
  cut(k,f,[[-2.63,2.71],[2.48,2.74],[2.22,3.04],[-2.42,3.03]],1.43,.25,.06,pale);
  cut(k,f,[[-.91,3.16],[.04,3.28],[.80,3.19],[.14,4.29]],1.47,.14,.08,pigment);
  cut(k,f,[[-.49,3.31],[.06,3.40],[.49,3.33],[.13,3.94]],1.60,.13,.05,pale);
  for(const s of [-1,1]){
    cut(k,f,[[s*2.50,1.68],[s*3.04,1.91],[s*3.32,1.38],[s*3.18,.06],[s*2.89,-.56],
      [s*2.62,-.36],[s*2.72,.45],[s*2.52,.81]],-.78,1.12,.11,diadem);
  }
}

// The feet, ankles and knee breaks are sculpted through successive outlines;
// the last ring shares edges with irregular fracture facets, not a stacked cap.
function leg(k,x,z,yaw,height,tall){
  const f=frame(x,-.28,z,yaw), crownY=height, n=16;
  const local=(u,v)=>[x+Math.cos(yaw)*u+Math.sin(yaw)*v,z-Math.sin(yaw)*u+Math.cos(yaw)*v];
  for(const [y,w,h,d,c] of [[-1.83,6.9,1.8,8.6,redStone],[-.83,6.4,.32,8.08,0x744131],[-.49,6.68,.46,8.3,diadem]]){
    k.box(x,y,z,w,h,d,c,'stone',yaw);
  }
  // The sandal projects well beyond the ankle; separated toe blocks and
  // ochre ankle cuffs read from the gallery even in silhouette.
  const [sx,sz]=local(0,1.14);
  k.box(sx,.04,sz,3.79,.67,5.45,0x87523a,'stone',yaw);
  for(let i=0;i<5;i++){
    const t=tall?i:4-i, [px,pz]=local((i-2)*.69,3.12-t*.104);
    k.sphere(px,.51,pz,.41-t*.017,.46-t*.035,.78-t*.026,pale,'stone',1);
  }
  for(const [y,r,h,c] of [[2.48,1.48,.25,0xbc8440],[2.89,1.43,.61,0x673e31],[3.3,1.45,.23,0xbd853c]]){
    k.cyl(x,y,z,r,r+.04,h,c,'stone',12,yaw);
  }
  const [cx,cz]=local(0,1.44);
  k.box(cx,2.87,cz,.88,1.25,.21,0xc9964d,'stone',yaw);
  k.box(cx,2.87,cz,.52,.83,.26,0x89422b,'stone',yaw);
  const sections=[
    [0,1.70,2.32,.58,-.03,broken],[.50,1.76,2.26,.64,-.01,sandstone],
    [1.12,1.63,1.97,.43,0,pale],[1.83,1.26,1.24,.14,.04,sandstone],
    [2.70,1.18,1.12,0,.13,redStone],[2.92,1.32,1.24,-.01,.15,diadem],
    [3.35,1.25,1.17,-.06,.19,sandstone],
    [4.65,1.35,1.24,-.18,.17,sandstone],[6.24,1.60,1.46,-.28,.03,sandstone],
    ...(tall?[[7.76,1.53,1.44,-.24,-.20,pale],[9.24,1.45,1.34,-.10,-.30,sandstone],
      [10.28,1.64,1.55,.05,-.43,sandstone]]:[]),
    [crownY,tall?1.73:1.55,tall?1.54:1.38,-.08,tall?-.54:.02,broken],
  ];
  const p=[], faces=[];
  for(let j=0;j<sections.length;j++){
    const [y,rx,rz,d,u,color]=sections[j];
    for(let i=0;i<n;i++){
      const a=tau*i/n, s=Math.sin(a), c=Math.cos(a), foot=j<3, cut=j===sections.length-1;
      const chip=cut?.78*Math.sin(a*2+.85)+.38*Math.cos(a*5-1.3)+s*.65:.075*Math.sin(i*2.37+j);
      const kx=foot?signedPow(s,.66):s, kz=foot?signedPow(c,.69):c;
      const toe=foot&&c>.6?.19*Math.sin(i*2.3):0;
      p.push([u+rx*kx+.07*Math.sin(i*4.1+j),y+chip,d+rz*kz+toe]);
      if(j){
        const next=(i+1)%n, a=i+(j-1)*n, b=next+(j-1)*n, c=i+j*n, d=next+j*n;
        faces.push([a,b,c,color],[b,d,c,color]);
      }
    }
  }
  const first=p.push([0,-.08,0])-1, last=p.push([.38,crownY-.46,-.42])-1, top=(sections.length-1)*n;
  for(let i=0;i<n;i++){
    const next=(i+1)%n;
    faces.push([first,next,i,broken],[last,top+i,top+next,i%5<2?redStone:broken]);
  }
  sculpt(k,f,p,faces);
}

function debris(k){
  const rng=random(7416), mound=new T.IcosahedronGeometry(1,1), rock=new T.IcosahedronGeometry(1,0);
  // The exterior canyon floor is below the arena. Accumulated sand and broad
  // blocks carry the head from that floor instead of suspending it at wall height.
  for(const [x,y,z,w,h,d] of [[34.9,-1.32,2.35,4.65,2.48,5.95],[36.1,-1.64,5.28,3.71,1.72,2.95],
    [36.2,-1.91,-14.4,3.71,.98,3.56],[40.5,-2.00,-24.0,4.24,.89,3.83]]){
    k.mesh(mound,x,y,z,w,h,d,0,.28,0,sand,'stone');
  }
  mound.dispose();
  for(let i=0;i<15;i++){
    const z=i<10?-5.1+rng()*10:-22+rng()*9, x=29.45+rng()*(i<10?7:9);
    const r=.31+rng()*.83;
    const y=-2.54+r*(.19+rng()*.19);
    k.mesh(rock,x,y,z,r,r*(.42+rng()*.38),r*(.72+rng()*.55),
      rng()*.74,rng()*tau,rng()*.80,i%4===0?diadem:i%3===0?broken:redStone,'stone');
  }
  rock.dispose();
  // A fallen section of the stepped diadem, echoed at ground level.
  cut(k,frame(31.6,-.57,5.20,-1.13,-.58,.1),
    [[-1.01,-.53],[.79,-.49],[.87,.03],[.25,.05],[.14,.49],[-.47,.57],[-.84,.28]],-.37,.66,.10,diadem);
}

export function fallenKing(k){
  // The face looks west / slightly south into the East Gallery sightline.
  const head=frame(34.75,3.34,2.10,-1.20,1.13,-.125);
  debris(k);
  face(k,head);
  crown(k,head);
  leg(k,35.8,-15.8,-1.30,7.38,false);
  leg(k,40.7,-24.5,-1.07,11.48,true);
}
