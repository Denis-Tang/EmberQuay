import * as THREE from 'three';
import {headVertices,headIndices,blockVertices,blockIndices} from './hm08-data.js';

const M = .108, clamp=THREE.MathUtils.clamp, ease=THREE.MathUtils.smoothstep;
const bell=x=>Math.exp(-x*x);
export const ANCHOR = .965;
export const FACE_SCALE = .88;

// Unified 7.65 head-to-body athletic proportion mapping calibrated to exact
// 1.76m standing gameplay collision height (head center ~1.62m, helmet top 1.76m).
// Applied identically to the continuous SkinnedMesh uniform and skeleton pivots.
export function point(x,y,z){
  let ty;
  if(y<-3.695){
    // Ankle (-7.448) to Knee (-3.695): elongated athletic lower legs (+8% shin ratio)
    const t=(y+7.448)/(-3.695+7.448);
    ty=.076+t*.436; // Ankle 0.076m (sole 0.000m), Knee 0.512m
  }else if(y<.486){
    // Knee (-3.695) to Hip (+0.486): athletic thigh taper
    const t=(y+3.695)/(.486+3.695);
    ty=.512+t*.450; // Hip 0.962m (54.7% leg height ratio)
  }else{
    // Hip (+0.486) up through broad athletic shoulders (+5.246) & neck (+5.89)
    const t=(y-.486)/(5.89-.486);
    ty=.962+t*.563; // Shoulder ~1.460m, Neck/HeadBase ~1.525m
  }

  const isArm=ease(y,1.5,2.6)*ease(Math.abs(x),1.45,2.15);
  const waistSlim=bell((y-1.25)/2.2)*(1-isArm);
  const legSlim=1-ease(y,-.4,1.2);
  const shoulderBroad=bell((y-4.95)/1.15)*(1-isArm);

  // Proportional athletic arm reach (+9.5%) keeps the support elbow naturally flexed (~66°-70°)
  const armStretch=1+.095*isArm;
  const sx=(1-.14*waistSlim-.11*legSlim+.035*shoulderBroad)*armStretch;
  const sz=1-.06*waistSlim-.09*legSlim;

  const tx=x*M*sx;
  let tz=(z-.35)*M*sz+.10*isArm*Math.max(0,z-.35)*M;

  // Straighten hm08's built-in lumbar S-curve & posterior glute protrusion
  // (raw hm08 has glute minZ=-1.09 at y=+0.5 and lumbar hollow minZ=-0.32 at y=+2.85).
  if(isArm<.25){
    const torsoMask=1-isArm;
    const hipAlign=bell((y-.35)/1.45)*torsoMask;
    tz+=.017*hipAlign;
    if(z<.45){
      const backWeight=ease(.45-z,0,.95)*torsoMask;
      const gluteTrim=bell((y-.48)/.92)*backWeight;
      const lumbarFill=bell((y-2.85)/1.10)*backWeight;
      tz+=.043*gluteTrim-.027*lumbarFill;
    }
  }
  return new THREE.Vector3(tx,ty,tz);
}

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

// Raw linear reference for face vertices so head proportions stay crisp and undistorted
const rawPoint=(x,y,z)=>new THREE.Vector3(x*M,(y+8.168)*M,(z-.35)*M);
const rawHeadBase=rawPoint(0,5.89,.30);

export function skinFace(variant){
  const xyz=[],dye=[];
  for(let i=0;i<face.length;i+=3){let x=face[i],y=face[i+1],z=face[i+2];const ax=Math.abs(x),forward=ease(z,.57,1.37);
    const jaw=bell((y-6.48)/.39), bridge=bell(x/.19)*bell((y-6.99)/.28);
    x*=1+(.035+.020*(variant%3))*jaw;z+=(.055+.022*(variant%2))*bridge;
    y-=.028*bell((y-7.365)/.09)*bell((ax-.315)/.18)*forward;
    const hidden=ease(y,7.60,8.29);y-=.46*hidden;x*=1-.13*hidden;z=.55+(z-.55)*(1-.14*hidden);
    const p=rawPoint(x,y,z).sub(rawHeadBase).multiplyScalar(FACE_SCALE);
    xyz.push(p.x,p.y,p.z);
    const cheek=bell((ax-.43)/.25)*bell((y-6.98)/.24)*forward;
    const lip=bell(x/.29)*bell((y-6.59)/.068)*forward;
    const brow=bell((ax-.326)/.203)*bell((y-(7.478-.17*(ax-.31)))/.048)*forward;
    const lid=bell((ax-.30)/.18)*bell((y-7.32)/.125)*forward;
    const stubble=ease(6.82-y+.26*ax,-.12,.21)*ease(y,5.97,6.23)*ease(z,-.16,.98);
    const sideburn=ease(ax,.55,.73)*bell((y-7.20)/.43)*bell((z-.72)/.45);
    const groove=.20*bell((ax-(.175+(6.91-y)*.26))/.044)*bell((y-6.77)/.21)*forward;
    const hairline=6.73+.45*ease(z,.03,.54)+.55*ease(z,.62,1.14)+.07*Math.sin(x*5+.6);
    const scalp=ease(y,hairline-.025,hairline+.035)*(1-ease(z,.58,1.22));
    const shade=(1-.32*brow-.10*lid-.16*stubble-.31*sideburn-.38*groove)*(1-.48*scalp);
    const pore=1+.030*Math.sin(x*167+y*135-z*113)*Math.cos(y*85+x*95);
    dye.push(shade*pore*(1+.04*cheek-.03*lip),shade*pore*(1-.05*cheek-.13*lip),shade*pore*(1-.04*cheek-.12*lip+.07*stubble));
  }
  const g=new THREE.BufferGeometry();g.setIndex(new THREE.BufferAttribute(faceIx,1));g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));g.setAttribute('dye',new THREE.Float32BufferAttribute(dye,3));g.computeVertexNormals();return g;
}

const dir=(p,q)=>new THREE.Vector3(...q).sub(new THREE.Vector3(...p)).normalize();
const udir=dir(pivot.shoulder,pivot.elbow),fdir=dir(pivot.elbow,pivot.wrist);
const upperLen=new THREE.Vector3(...pivot.shoulder).distanceTo(new THREE.Vector3(...pivot.elbow));
const tmp=new THREE.Vector3(),rgb=new THREE.Color();
function ridge(v){return bell(v)-.65*bell((v+.93)*1.25);}

export function cutUniform(material,bones,palette,variant){
  const arch=palette.archetype??'tactical';
  const isLuminous=arch==='luminous', isShadow=arch==='shadow';
  const [pants,jacket,yoke,mark]=[palette.trouser,palette.shirt,palette.yoke??palette.shirt,palette.mark].map(c=>new THREE.Color(c));
  const xyz=[],color=[],finish=[],panel=[],zone=[],skinIndex=[],skinWeight=[];
  const wrinkles=Array.from({length:4},()=>new Float32Array(cloth.length));
  const creaseScale=isLuminous?.56:isShadow?.76:1.0;
  for(let i=0;i<cloth.length;i+=3){const x=cloth[i],y=cloth[i+1],z=cloth[i+2],a=Math.abs(x),n=i/3,s=x<0?-1:1,j=s<0?2:8;
    const nx=block.attributes.normal.getX(n),ny=block.attributes.normal.getY(n),nz=block.attributes.normal.getZ(n);
    const chest=ease(y,.59,2.55), liftArm=ease(y,1.48,2.45);
    const sleeve=liftArm*ease(a,Math.max(1.14,1.37+(4.65-y)*.21),Math.max(1.92,1.97+(4.65-y)*.36));
    tmp.set(a-pivot.elbow[0],y-pivot.elbow[1],z-pivot.elbow[2]);
    const eu=tmp.dot(udir),ef=tmp.dot(fdir), elbow=ease((eu+ef)/2,-.49,.49);
    const along=upperLen+THREE.MathUtils.lerp(eu,ef,elbow), turn=Math.atan2(nx*s,nz);
    const leg=(1-ease(y,-.80,.96)) * (.67+.33*ease(a,.03,.84)), knee=1-ease(y,-4.22,-3.22);
    // Half-angle bend bridge bones preserve cloth cross-section at deep elbow/knee flex.
    const armBridge=sleeve*Math.min(elbow,1-elbow)*.92,legBridge=leg*Math.min(knee,1-knee)*.92;
    const w=[(1-leg)*(1-sleeve)*(1-chest),(1-leg)*(1-sleeve)*chest,sleeve*(1-elbow)-armBridge,sleeve*elbow-armBridge,
      leg*(1-knee)-legBridge,leg*knee-legBridge,2*armBridge,2*legBridge];
    const ids=[0,1,j,j+1,j+2,j+3,j+4,j+5],order=[0,1,2,3,4,5,6,7].sort((l,r)=>w[r]-w[l]).slice(0,4),sum=order.reduce((sum,k)=>sum+w[k],0);
    order.forEach(k=>{skinIndex.push(ids[k]);skinWeight.push(w[k]/sum);});

    const wrap=Math.atan2(x,z-.27), front=ease(nz,-.4,.62), rear=ease(-nz,-.25,.78);
    const armCreases=(.065*ridge((along-1.32-.30*Math.sin(turn+.5))/.12)+.115*ridge((along-1.92+.24*Math.sin(turn-1.23))/.14)
      +.105*ridge((along-2.35-.24*Math.sin(turn+.36))/.125)+.070*ridge((along-3.43+.26*Math.sin(turn+.77))/.11)
      +.072*ridge((along-3.90-.14*Math.sin(turn+.42))/.13))*creaseScale;
    const sleeveEase=(.08+.09*bell((along-1.25)/1.15)+.07*bell((along-3.50)/.8)-.13*ease(along,4.20,4.60))*(isLuminous?.78:isShadow?.88:1);
    const torsoCrease=(.072*ridge((y-2.02-.30*Math.sin(wrap*2+.5))/.15)+.095*ridge((y-1.48+.20*Math.sin(wrap*2.4))/.13)
      +.115*ridge((y-3.89-.85*(a-1.12)-.32*(z-.3))/.18)*ease(a,.62,1.33))*creaseScale;
    const legAng=Math.atan2(nx*s,nz);
    const kneeCreases=(.105*ridge((y+3.20+.34*Math.sin(legAng+.35))/.19)+(.065+.085*rear)*ridge((y+3.81-.24*Math.sin(legAng+1))/.14)
      +.105*ridge((y+4.19+.21*Math.sin(legAng+.35))/.16)+.095*ridge((y+6.24-.26*Math.sin(legAng))/.13)+.085*ridge((y+6.67+.20*Math.sin(legAng-.4))/.13)
      +.085*ridge((y+.54-.55*Math.sin(legAng+.31))/.16)*front)*creaseScale;

    // Fitted athletic Crye-style combat drape: trims baggy bulk & rear seat puffiness,
    // and tucks lower ankle fabric cleanly inside the rigid leather boot collar.
    const seatTrim=1-.65*rear*bell((y+.35)/1.4);
    const bootTuck=ease(-y,6.40,7.20);
    const slack=(.072+.052*bell((y+1.8)/2)+.065*bell((y+6.1)/.75)*(1-bootTuck))*seatTrim*(isLuminous?.78:isShadow?.86:1);
    const shift=THREE.MathUtils.lerp(THREE.MathUtils.lerp((isLuminous?.08:.11)+.07*bell((y-2.4)/1.0)+torsoCrease,slack+kneeCreases*(1-.8*bootTuck),ease(1.4-y,0,1.24)),sleeveEase+armCreases,sleeve);
    let px=x+nx*shift, py=y+ny*shift*.42, pz=z+nz*shift;
    px+=s*(.16*bell((y-4.85)/1.0)*ease(a,.55,1.55))*(1-sleeve);
    pz+=.08*front*bell((y-4.10)/1.2)*(1-sleeve);
    // Compress front shirt neatly under the plate carrier while keeping lower back straight.
    const under=(1-sleeve)*ease(y,1.85,2.55)*(1-ease(y,5.15,5.85));
    const backSafe=front*.20+(1-front)*.02;
    pz=.35+(pz-.35)*(1-backSafe*under);px*=1-.10*under;
    const neckTuck=(1-sleeve)*ease(y,5.30,5.85);
    if(neckTuck>.01){
      px*=1-.22*neckTuck;
      pz=.26+(pz-.26)*(1-.22*neckTuck);
    }
    if(bootTuck>.01){
      const ax=s*pivot.ankle[0], az=pivot.ankle[2];
      px=THREE.MathUtils.lerp(px,ax,.52*bootTuck);
      pz=THREE.MathUtils.lerp(pz,az,.52*bootTuck);
    }

    const p=point(px,py,pz);xyz.push(p.x,p.y,p.z);
    const e=sleeve*(.22+.78*ease(nz,-.32,.67))*(.009*ridge((along-2.08-.24*Math.sin(turn+.8))/.14)+.008*ridge((along-2.48+.22*Math.sin(turn))/.16));
    const k=leg*(.22+.78*rear)*(.012*ridge((y+3.46-.24*Math.sin(legAng+1.4))/.16)+.013*ridge((y+3.91+.20*Math.sin(legAng))/.17));
    const off=s<0?0:2;wrinkles[off].set([e*nx,e*ny,e*nz],i);wrinkles[off+1].set([k*nx,k*ny,k*nz],i);

    const coat=ease(y,1.10,1.25), shoulderYoke=ease(y,4.46-.16*a,4.79-.16*a);
    rgb.copy(pants).lerp(jacket,coat).lerp(yoke,shoulderYoke*(isLuminous?.94:.84));
    // Bake broad seams and contact shade into the undeformed cloth. These
    // values follow the skin and survive the LAN uniform's luminance tint.
    const seam=bell((y-4.46+.16*a)/.095)*ease(a,.66,1.62);
    const underVest=bell((y-2.32)/.67)*(1-sleeve);
    const shinBand=bell((y+4.48)/.31)*leg;
    rgb.multiplyScalar(1-.21*seam-.18*underVest-.22*shinBand);
    if(isLuminous){
      // Crisp bright ceramic-white athletic seam paneling on outer thighs & sleeves.
      const thighStripe=leg*ease(nx*s,.72,.96)*bell((y+1.85)/1.75);
      const sleeveStripe=sleeve*ease(nx*s,.74,.96)*bell((along-2.4)/1.1);
      rgb.lerp(yoke,Math.min(.55,thighStripe*.38+sleeveStripe*.44));
    }else if(isShadow){
      // Subtle crimson-copper techwear seam highlight along shoulder yoke & outer thigh.
      const yokePiping=bell((y-4.48+.16*a)/.065)*ease(a,.50,1.65);
      const sidePiping=leg*ease(nx*s,.84,.98)*bell((y+1.45)/1.45);
      rgb.lerp(mark,Math.min(.52,yokePiping*.46+sidePiping*.32));
    }
    const salt=Math.sin(2.6*x+1.7*y+Math.sin(z*3.8+y*.96))*.5+Math.cos(2.3*z-1.37*y+Math.cos(x*2.9))*.5;
    const pigment=ease(salt+.21*Math.sin(5.13*y+4.03*x-z),-.02,.36);
    const mottle=isLuminous?.04:isShadow?.06:(variant===1||variant===3?.24:.14);
    rgb.multiplyScalar(1-mottle*pigment);
    const shade=clamp(1.01+.50*(sleeve*armCreases+(1-sleeve)*(y>1.21?torsoCrease:kneeCreases))+.075*ny,.70,1.30)*(1+(isLuminous?.03:isShadow?.05:.09)*salt);
    color.push(rgb.r*shade,rgb.g*shade,rgb.b*shade);
    if(isLuminous) finish.push(.72,.08,.36,0);
    else if(isShadow) finish.push(.78,.06,.58,0);
    else finish.push(.92,0,1,0);

    const outer=nx*s;
    const patch=sleeve>.65 ? .065*(1-Math.hypot((along-2.24)/.86,(outer-.90)/.62)) : y<.8 ? .058*(1-Math.hypot((y+3.68)/1.02,(nz-.91)/.62)) : -.3;
    panel.push(patch);
    zone.push(clamp(ease(y,-4.5,5.2)*.76+.12,.12,.90));
  }
  const g=new THREE.BufferGeometry();g.setIndex(indices);
  for(const [name,data,size] of [['position',xyz,3],['color',color,3],['botFinish',finish,4],['botPanel',panel,1],['botZone',zone,1],['skinWeight',skinWeight,4]])g.setAttribute(name,new THREE.Float32BufferAttribute(data,size));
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
