import * as THREE from 'three';
import {headVertices,headIndices,blockVertices,blockIndices} from './hm08-data.js';

const M = .108, clamp=THREE.MathUtils.clamp, ease=THREE.MathUtils.smoothstep;
const bell=x=>Math.exp(-x*x);
export const point=(x,y,z)=>new THREE.Vector3(x*M,(y+8.168)*M,(z-.35)*M);
export const pivot={shoulder:[1.677,5.246,.146],elbow:[3.129,3.493,.132],wrist:[4.312,2.452,1.757],hip:[1.104,.486,.123],knee:[1.581,-3.695,.320],ankle:[2.196,-7.448,-.009]};
export const headBase=point(0,5.89,.30);
function values(b64,Type){return new Type(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer);}
const positions=str=>Array.from(values(str,Int16Array),v=>v/3200);
const face=positions(headVertices), faceIx=values(headIndices,Uint16Array);
const cloth=positions(blockVertices), original=values(blockIndices,Uint16Array), indices=[], edges=new Map();
// Split each edge once before sculpting. Adjacent panels still share their vertices
// across the axilla, groin and knees, unlike separately rotated shells.
function split(a,b){const key=Math.min(a,b)*65536+Math.max(a,b);if(edges.has(key))return edges.get(key);
  const i=cloth.length/3;for(let k=0;k<3;k++)cloth.push((cloth[3*a+k]+cloth[3*b+k])*.5);edges.set(key,i);return i;}
for(let i=0;i<original.length;i+=3){const a=original[i],b=original[i+1],c=original[i+2],d=split(a,b),e=split(b,c),f=split(c,a);indices.push(a,d,f,d,b,e,f,e,c,d,e,f);}
edges.clear();
const block=new THREE.BufferGeometry();block.setIndex(indices);block.setAttribute('position',new THREE.Float32BufferAttribute(cloth,3));block.computeVertexNormals();

export function skinFace(variant){
  const xyz=[],dye=[];
  for(let i=0;i<face.length;i+=3){let x=face[i],y=face[i+1],z=face[i+2];const ax=Math.abs(x),forward=ease(z,.57,1.37);
    // Individual jaw, nose and cheek mass without scaling the neck or eye sockets.
    const jaw=bell((y-6.48)/.39), bridge=bell(x/.19)*bell((y-6.99)/.28);
    x*=1+(.045+.025*(variant%3))*jaw;z+=(.06+.026*(variant%2))*bridge;
    // Hair and fabric cover the cranium above the hairline. Sink that hidden
    // surface rather than letting it punch through the slouched headwear.
    y-=.028*bell((y-7.365)/.09)*bell((ax-.315)/.18)*forward;
    const hidden=ease(y,7.60,8.29);y-=.46*hidden;x*=1-.13*hidden;z=.55+(z-.55)*(1-.14*hidden);
    const p=point(x,y,z).sub(headBase);xyz.push(...p.toArray());
    const cheek=bell((ax-.43)/.25)*bell((y-6.98)/.24)*forward;
    const lip=bell(x/.29)*bell((y-6.59)/.068)*forward;
    const brow=bell((ax-.326)/.203)*bell((y-(7.478-.17*(ax-.31)))/.048)*forward;
    const lid=bell((ax-.30)/.18)*bell((y-7.32)/.125)*forward;
    const stubble=ease(6.82-y+.26*ax,-.12,.21)*ease(y,5.97,6.23)*ease(z,-.16,.98);
    const sideburn=ease(ax,.55,.73)*bell((y-7.20)/.43)*bell((z-.72)/.45);
    const groove=.20*bell((ax-(.175+(6.91-y)*.26))/.044)*bell((y-6.77)/.21)*forward;
    const hairline=6.73+.45*ease(z,.03,.54)+.55*ease(z,.62,1.14)+.07*Math.sin(x*5+.6);
    const scalp=ease(y,hairline-.025,hairline+.035)*(1-ease(z,.58,1.22));
    const shade=(1-.32*brow-.10*lid-.18*stubble-.31*sideburn-.40*groove)*(1-.48*scalp);
    const pore=1+.032*Math.sin(x*167+y*135-z*113)*Math.cos(y*85+x*95);
    dye.push(shade*pore*(1+.04*cheek-.03*lip),shade*pore*(1-.05*cheek-.13*lip),shade*pore*(1-.04*cheek-.12*lip+.07*stubble));
  }
  const g=new THREE.BufferGeometry();g.setIndex(new THREE.BufferAttribute(faceIx,1));g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));g.setAttribute('dye',new THREE.Float32BufferAttribute(dye,3));g.computeVertexNormals();return g;
}
const dir=(p,q)=>new THREE.Vector3(...q).sub(new THREE.Vector3(...p)).normalize();
const udir=dir(pivot.shoulder,pivot.elbow),fdir=dir(pivot.elbow,pivot.wrist);
const upperLen=new THREE.Vector3(...pivot.shoulder).distanceTo(new THREE.Vector3(...pivot.elbow));
const tmp=new THREE.Vector3(),rgb=new THREE.Color();
// Local coordinate along the sleeve: creases converge on the inside of the
// elbow, and run diagonally between a pulled-up cuff and the outer seam.
function ridge(v){return bell(v)-.67*bell((v+.93)*1.27);}
export function cutUniform(material,bones,palette,variant){
  const [pants,jacket,duck,mark]=[palette.trouser,palette.shirt,palette.canvas,palette.mark].map(c=>new THREE.Color(c));
  const xyz=[],color=[],finish=[],panel=[],skinIndex=[],skinWeight=[];
  const wrinkles=Array.from({length:4},()=>new Float32Array(cloth.length));
  for(let i=0;i<cloth.length;i+=3){const x=cloth[i],y=cloth[i+1],z=cloth[i+2],a=Math.abs(x),n=i/3,s=x<0?-1:1,j=s<0?2:8;
    const nx=block.attributes.normal.getX(n),ny=block.attributes.normal.getY(n),nz=block.attributes.normal.getZ(n);
    const chest=ease(y,.59,2.55), liftArm=ease(y,1.48,2.45);
    const sleeve=liftArm*ease(a,Math.max(1.14,1.37+(4.65-y)*.21),Math.max(1.92,1.97+(4.65-y)*.36));
    tmp.set(a-pivot.elbow[0],y-pivot.elbow[1],z-pivot.elbow[2]);
    const eu=tmp.dot(udir),ef=tmp.dot(fdir), elbow=ease((eu+ef)/2,-.49,.49);
    const along=upperLen+THREE.MathUtils.lerp(eu,ef,elbow), turn=Math.atan2(nx*s,nz);
    const leg=(1-ease(y,-.80,.96)) * (.67+.33*ease(a,.03,.84)), knee=1-ease(y,-4.22,-3.22);
    // Route the narrow blend across a half-angle bend bone. Without that
    // bridge, averaging the two opposing rigid transforms flattens the cross
    // section precisely where the sleeve/trouser is most compressed.
    const armBridge=sleeve*Math.min(elbow,1-elbow)*.92,legBridge=leg*Math.min(knee,1-knee)*.92;
    const w=[(1-leg)*(1-sleeve)*(1-chest),(1-leg)*(1-sleeve)*chest,sleeve*(1-elbow)-armBridge,sleeve*elbow-armBridge,
      leg*(1-knee)-legBridge,leg*knee-legBridge,2*armBridge,2*legBridge];
    const ids=[0,1,j,j+1,j+2,j+3,j+4,j+5],order=[0,1,2,3,4,5,6,7].sort((l,r)=>w[r]-w[l]).slice(0,4),sum=order.reduce((sum,k)=>sum+w[k],0);
    order.forEach(k=>{skinIndex.push(ids[k]);skinWeight.push(w[k]/sum);});
    const wrap=Math.atan2(x,z-.27), outer=nx*s;
    const armCreases=.082*ridge((along-1.32-.33*Math.sin(turn+.5))/.12)+.145*ridge((along-1.92+.26*Math.sin(turn-1.23))/.14)
      +.13*ridge((along-2.35-.28*Math.sin(turn+.36))/.125)+.085*ridge((along-3.43+.30*Math.sin(turn+.77))/.11)
      +.090*ridge((along-3.90-.16*Math.sin(turn+.42))/.13);
    // Drape is not an offset body stocking: roomy upper sleeves, free waist,
    // pressed thigh and seat, draw-in at each wrist and bloused boot tops.
    const sleeveEase=.14+.16*bell((along-1.28)/1.15)+.14*bell((along-3.55)/.8)-.17*ease(along,4.22,4.62);
    const front=ease(nz,-.4,.62);
    const torsoCrease=.092*ridge((y-2.02-.34*Math.sin(wrap*2+.5))/.15)+.12*ridge((y-1.48+.22*Math.sin(wrap*2.4))/.13)
      +.15*ridge((y-3.89-.9*(a-1.12)-.37*(z-.3))/.18)*ease(a,.62,1.33);
    const legAng=Math.atan2(nx*s,nz),rear=ease(-nz,-.25,.78);
    const kneeCreases=.14*ridge((y+3.20+.36*Math.sin(legAng+.35))/.19)+(.08+.10*rear)*ridge((y+3.81-.26*Math.sin(legAng+1))/.14)
      +.14*ridge((y+4.19+.23*Math.sin(legAng+.35))/.16)+.14*ridge((y+6.24-.31*Math.sin(legAng))/.13)+.115*ridge((y+6.67+.23*Math.sin(legAng-.4))/.13)
      +.11*ridge((y+.54-.67*Math.sin(legAng+.31))/.16)*front;
    const slack=.16+.11*bell((y+1.8)/2)+.17*bell((y+6.3)/.9);
    const shift=THREE.MathUtils.lerp(THREE.MathUtils.lerp(.20+.12*bell((y-2.4)/1.0)+torsoCrease,slack+kneeCreases,ease(1.4-y,0,1.24)),sleeveEase+armCreases,sleeve);
    let px=x+nx*shift, py=y+ny*shift*.45,pz=z+nz*shift;
    px+=s*(.18*bell((y-4.81)/1.01)*ease(a,.55,1.55))*(1-sleeve); // broader upper back, not larger shoulder caps
    pz+=.09*front*bell((y-4.06)/1.25)*(1-sleeve);
    // Compress the shirt under the vest and shoulder straps. The garment is
    // still continuous across the armholes; the visible hem remains loose.
    const under=(1-sleeve)*ease(y,1.56,2.32)*(1-ease(y,5.12,5.9));
    pz=.35+(pz-.35)*(1-.27*under);px*=1-.12*under;
    const p=point(px,py,pz);xyz.push(p.x,p.y,p.z);
    // Compression fans open on the inside elbow and behind the knee. These
    // offsets are zero in extension, driven independently by each joint angle.
    const e=sleeve*(.22+.78*ease(nz,-.32,.67))*(.010*ridge((along-2.08-.26*Math.sin(turn+.8))/.14)+.009*ridge((along-2.48+.24*Math.sin(turn))/.16));
    const k=leg*(.22+.78*rear)*(.011*ridge((y+3.46-.25*Math.sin(legAng+1.4))/.16)+.012*ridge((y+3.91+.21*Math.sin(legAng))/.17));
    const off=s<0?0:2;wrinkles[off].set([e*nx,e*ny,e*nz],i);wrinkles[off+1].set([k*nx,k*ny,k*nz],i);
    const coat=ease(y,1.16,1.27), flap=bell((a-.75)/.40)*bell((y-4.21)/.53)*front*(1-sleeve);
    rgb.copy(pants).lerp(jacket,coat);
    const salt=Math.sin(2.6*x+1.7*y+Math.sin(z*3.8 + y*.96))*.5+Math.cos(2.3*z-1.37*y+Math.cos(x*2.9))*.5;
    // Yarn-dyed disruptive panels: edge bleed and irregular scale, not
    // interchangeable hard shoulder plates. One sleeve carries a sewn pennant.
    const pigment=ease(salt+.23*Math.sin(5.13*y+4.03*x-z),-.03,.35);
    rgb.multiplyScalar(1-(variant===1||variant===3?.37:.20)*pigment);
    const emblem=s===((variant%2)?1:-1)&&sleeve>.82 ? ease(1-Math.hypot((along-.94)/.55,(outer-.86)/.44),-.09,.15):0;
    rgb.lerp(duck,emblem*.86);rgb.lerp(mark,emblem*.86*ease(-Math.abs(along-.95+.22*nz),-.15,-.07));
    const faded=1+.11*salt+.09*flap;
    const shade=clamp(1.01+.47*(sleeve*armCreases+(1-sleeve)*(y>1.21?torsoCrease:kneeCreases))+.07*ny,.65,1.32)*faded;
    color.push(rgb.r*shade,rgb.g*shade,rgb.b*shade);finish.push(.94,0,1,0);
    // Signed distance to the double-stitched sleeve/elbow insert and trouser outseam.
    const patch=sleeve>.65 ? .067*(1-Math.hypot((along-2.24)/.89,(outer-.90)/.65)) : y<.9 ? .055*(1-Math.hypot((y+3.68)/1.05,(nz-.91)/.63)) : -.3;
    panel.push(patch);
  }
  const g=new THREE.BufferGeometry();g.setIndex(indices);
  for(const [name,data,size] of [['position',xyz,3],['color',color,3],['botFinish',finish,4],['botPanel',panel,1],['skinWeight',skinWeight,4]])g.setAttribute(name,new THREE.Float32BufferAttribute(data,size));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skinIndex,4));g.computeVertexNormals();
  g.morphTargetsRelative=true;
  for(const offsets of wrinkles){
    (g.morphAttributes.position??=[]).push(new THREE.BufferAttribute(offsets,3));
    const absolute=Float32Array.from(xyz,(v,i)=>v+offsets[i]);const temp=new THREE.BufferGeometry();temp.setIndex(g.index);temp.setAttribute('position',new THREE.BufferAttribute(absolute,3));temp.computeVertexNormals();
    const delta=temp.attributes.normal;for(let j=0;j<delta.array.length;j++)delta.array[j]-=g.attributes.normal.array[j];
    (g.morphAttributes.normal??=[]).push(delta);temp.dispose();
  }
  const mesh=new THREE.SkinnedMesh(g,material);mesh.name='One-piece fitted and articulated field uniform';mesh.castShadow=mesh.receiveShadow=true;
  mesh.bind(new THREE.Skeleton(bones));mesh.frustumCulled=false;return mesh;
}
