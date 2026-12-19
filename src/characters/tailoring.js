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
  const waistSlim=bell((y-1.25)/2.05)*(1-isArm);
  const legSlim=1-ease(y,-.4,1.2);
  const shoulderBroad=bell((y-4.92)/1.12)*(1-isArm);
  const chestFill=bell((y-4.20)/1.15)*(1-isArm);

  // Proportional athletic arm reach (+9.5%) keeps the support elbow naturally flexed (~66°-70°)
  // Sharper Valorant V-taper: squared athletic shoulders, lean waist, sleeker tapered legs.
  const armStretch=1+.095*isArm;
  const sx=(1-.165*waistSlim-.105*legSlim+.062*shoulderBroad+.024*chestFill)*armStretch;
  const sz=1-.075*waistSlim-.085*legSlim+.022*chestFill;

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

// Curvature-preserving Taubin smoothing (shrink + inflate) removes low-poly hm08 faceting
// across shoulders, deltoids, forearms, thighs and calves without shrinking limb volume.
{
  const vCount=cloth.length/3;
  const nbrs=Array.from({length:vCount},()=>new Set());
  const edgeUse=new Map();
  const link=(a,b)=>{
    nbrs[a].add(b);nbrs[b].add(a);
    const k=Math.min(a,b)*65536+Math.max(a,b);
    edgeUse.set(k,(edgeUse.get(k)??0)+1);
  };
  for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2];link(a,b);link(b,c);link(c,a);}
  const boundary=new Uint8Array(vCount);
  for(const [k,cnt] of edgeUse){if(cnt===1){boundary[Math.floor(k/65536)]=1;boundary[k%65536]=1;}}
  const buf=new Float64Array(cloth.length);
  for(const factor of [.44,-.45,.28,-.29]){
    buf.set(cloth);
    for(let v=0;v<vCount;v++){
      const set=nbrs[v];if(!set.size)continue;
      const w=boundary[v]?factor*.20:factor;
      let sx=0,sy=0,sz=0;
      for(const u of set){sx+=cloth[3*u];sy+=cloth[3*u+1];sz+=cloth[3*u+2];}
      const inv=1/set.size;
      buf[3*v]+=w*(sx*inv-cloth[3*v]);
      buf[3*v+1]+=w*(sy*inv-cloth[3*v+1]);
      buf[3*v+2]+=w*(sz*inv-cloth[3*v+2]);
    }
    for(let k=0;k<cloth.length;k++)cloth[k]=buf[k];
  }
}

const block=new THREE.BufferGeometry();block.setIndex(indices);block.setAttribute('position',new THREE.Float32BufferAttribute(cloth,3));block.computeVertexNormals();

// Raw linear reference for face vertices so head proportions stay crisp and undistorted
const rawPoint=(x,y,z)=>new THREE.Vector3(x*M,(y+8.168)*M,(z-.35)*M);
const rawHeadBase=rawPoint(0,5.89,.30);

export function skinFace(variant){
  const xyz=[],dye=[];
  for(let i=0;i<face.length;i+=3){let x=face[i],y=face[i+1],z=face[i+2];const ax=Math.abs(x),forward=ease(z,.57,1.37);
    // Crisp Valorant hero-portrait facial planes: angular jaw, defined chin, sculpted zygomatic cheekbones & brow ridge
    const jaw=bell((y-6.47)/.35), chin=bell(x/.21)*bell((y-6.24)/.16)*forward;
    const cheekPlane=bell((ax-.42)/.18)*bell((y-7.01)/.18)*forward;
    const hollowCheek=bell((ax-.44)/.18)*bell((y-6.70)/.18)*forward;
    const bridge=bell(x/.17)*bell((y-7.02)/.25);
    const browArch=bell((ax-.32)/.21)*bell((y-7.47)/.075)*forward;
    x*=1+(.044+.020*(variant%3))*jaw+.022*cheekPlane-.016*hollowCheek;
    z+=(.050+.018*(variant%2))*bridge+.030*chin+.018*cheekPlane+.014*browArch;
    y-=.030*bell((y-7.365)/.09)*bell((ax-.315)/.18)*forward;
    const hidden=ease(y,7.60,8.29);y-=.46*hidden;x*=1-.13*hidden;z=.55+(z-.55)*(1-.14*hidden);
    const p=rawPoint(x,y,z).sub(rawHeadBase).multiplyScalar(FACE_SCALE);
    xyz.push(p.x,p.y,p.z);
    // Crisp Valorant-style sculpted facial shading: clean brow, cheek plane separation, philtrum/lip & under-jaw contact AO
    const cheek=bell((ax-.43)/.22)*bell((y-6.98)/.21)*forward;
    const cheekShadow=bell((ax-.46)/.20)*bell((y-6.72)/.20)*forward;
    const lip=bell(x/.27)*bell((y-6.59)/.058)*forward;
    const underLip=bell(x/.20)*bell((y-6.45)/.052)*forward;
    const brow=bell((ax-.326)/.190)*bell((y-(7.478-.17*(ax-.31)))/.042)*forward;
    const lid=bell((ax-.30)/.170)*bell((y-7.32)/.110)*forward;
    const stubble=ease(6.80-y+.26*ax,-.12,.20)*ease(y,5.98,6.24)*ease(z,-.16,.98);
    const sideburn=ease(ax,.55,.72)*bell((y-7.20)/.42)*bell((z-.72)/.44);
    const groove=.17*bell((ax-(.175+(6.91-y)*.25))/.042)*bell((y-6.77)/.19)*forward;
    const jawAO=ease(6.36-y+.20*ax,-.08,.24)*ease(y,5.75,6.12)*ease(z,-.40,.85);
    const hairline=6.73+.45*ease(z,.03,.54)+.55*ease(z,.62,1.14)+.07*Math.sin(x*5+.6);
    const scalp=ease(y,hairline-.025,hairline+.035)*(1-ease(z,.58,1.22));
    const shade=(1-.36*brow-.12*lid-.14*stubble-.30*sideburn-.30*groove-.13*underLip-.07*cheekShadow-.22*jawAO)*(1-.50*scalp);
    const pore=1+.020*Math.sin(x*167+y*135-z*113)*Math.cos(y*85+x*95);
    dye.push(shade*pore*(1+.048*cheek-.02*lip),shade*pore*(1-.046*cheek-.13*lip),shade*pore*(1-.040*cheek-.12*lip+.06*stubble));
  }
  const g=new THREE.BufferGeometry();g.setIndex(new THREE.BufferAttribute(faceIx,1));g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));g.setAttribute('dye',new THREE.Float32BufferAttribute(dye,3));g.computeVertexNormals();return g;
}

const dir=(p,q)=>new THREE.Vector3(...q).sub(new THREE.Vector3(...p)).normalize();
const udir=dir(pivot.shoulder,pivot.elbow),fdir=dir(pivot.elbow,pivot.wrist);
const upperLen=new THREE.Vector3(...pivot.shoulder).distanceTo(new THREE.Vector3(...pivot.elbow));
const tmp=new THREE.Vector3(),rgb=new THREE.Color(),baseTorso=new THREE.Color();
function ridge(v){return bell(v)-.65*bell((v+.93)*1.25);}

export function cutUniform(material,bones,palette,variant){
  const arch=palette.archetype??'tactical';
  const isLuminous=arch==='luminous', isShadow=arch==='shadow';
  const [pants,jacket,yoke,mark]=[palette.trouser,palette.shirt,palette.yoke??palette.shirt,palette.mark].map(c=>new THREE.Color(c));
  // Darker breathable Crye G3 combat-shirt torso base under the carrier for crisp two-tone tailoring
  baseTorso.copy(jacket).lerp(yoke,.55).multiplyScalar(.82);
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
    // Sleek tailored tactical sleeve folds & streamlined forearm taper, scaled per archetype
    const armCreases=(.050*ridge((along-1.32-.28*Math.sin(turn+.5))/.12)+.098*ridge((along-1.92+.22*Math.sin(turn-1.23))/.14)
      +.090*ridge((along-2.35-.22*Math.sin(turn+.36))/.125)+.058*ridge((along-3.43+.24*Math.sin(turn+.77))/.11)
      +.060*ridge((along-3.92-.14*Math.sin(turn+.42))/.13))*creaseScale;
    const sleeveEase=(.075+.072*bell((along-1.15)/1.00)+.052*bell((along-3.45)/.82)-.15*ease(along,4.12,4.60))*(isLuminous?.80:isShadow?.88:1);

    // Crisp structured jacket hem lip sitting cleanly right above the battle belt + sculpted yoke seam ridge
    const yokeLine=y-4.57+.16*a;
    const yokeSeamRidge=(.036*bell(yokeLine/.065)-.026*bell((yokeLine+.065)/.060))*ease(a,.45,1.45);
    const jacketHem=(.132*bell((y-1.35)/.15)-.090*bell((y-1.06)/.14))*(isLuminous?.55:isShadow?.80:1);
    const torsoCrease=(.058*ridge((y-2.08-.26*Math.sin(wrap*2+.5))/.15)+.080*ridge((y-1.58+.18*Math.sin(wrap*2.4))/.13)
      +.092*ridge((y-3.92-.82*(a-1.12)-.30*(z-.3))/.18)*ease(a,.62,1.33))*creaseScale+jacketHem+yokeSeamRidge;

    const legAng=Math.atan2(nx*s,nz);
    // Tailored trouser front press crease, knee bellow folds & snug ankle blousing above combat boot collar
    const frontPress=.038*bell((legAng)/.35)*ease(-y,.5,5.8)*(1-ease(-y,5.6,6.4))*creaseScale;
    const kneeCreases=(.090*ridge((y+3.18+.30*Math.sin(legAng+.35))/.19)+(.058+.075*rear)*ridge((y+3.80-.22*Math.sin(legAng+1))/.14)
      +.092*ridge((y+4.22+.20*Math.sin(legAng+.35))/.16)+.082*ridge((y+5.96-.22*Math.sin(legAng))/.14)
      +.075*ridge((y+.54-.50*Math.sin(legAng+.31))/.16)*front)*creaseScale+frontPress;

    // Fitted athletic Crye-style combat drape: clean hip/seat tailoring, bloused cuff fold right at boot top (y~-6.18),
    // and snug taper inside the taller sleek combat boot collar below y=-6.58.
    const seatTrim=1-.62*rear*bell((y+.35)/1.4);
    const bootBlouse=bell((y+6.18)/.32)*(isLuminous?.50:isShadow?.75:1);
    const bootTuck=ease(-y,6.58,7.32);
    const slack=(.076+.048*bell((y+1.8)/2)+.102*bootBlouse*(1-bootTuck))*seatTrim*(isLuminous?.80:isShadow?.88:1);
    const shift=THREE.MathUtils.lerp(THREE.MathUtils.lerp((isLuminous?.08:.10)+.065*bell((y-2.4)/1.0)+torsoCrease,slack+kneeCreases*(1-.75*bootTuck),ease(1.32-y,0,1.10)),sleeveEase+armCreases+yokeSeamRidge*.8,sleeve);
    let px=x+nx*shift, py=y+ny*shift*.42, pz=z+nz*shift;
    // Sleek squared athletic Valorant shoulder cap & deltoid line
    const shoulderCap=bell((y-4.96)/.70)*ease(a,.72,1.88)*(1-sleeve*.70);
    px+=s*.105*shoulderCap;
    py+=.048*bell((y-5.16)/.48)*ease(a,.85,1.95)*(1-sleeve*.58);
    pz+=.075*front*bell((y-4.10)/1.15)*(1-sleeve);
    // Compress front combat shirt neatly under the plate carrier while keeping lower back straight.
    const under=(1-sleeve)*ease(y,1.78,2.50)*(1-ease(y,5.10,5.80));
    const backSafe=front*.22+(1-front)*.02;
    pz=.35+(pz-.35)*(1-backSafe*under);px*=1-.10*under;
    const neckTuck=(1-sleeve)*ease(y,5.30,5.85);
    if(neckTuck>.01){
      px*=1-.22*neckTuck;
      pz=.26+(pz-.26)*(1-.22*neckTuck);
    }
    if(bootTuck>.01){
      const ax=s*pivot.ankle[0], az=pivot.ankle[2];
      px=THREE.MathUtils.lerp(px,ax,.25*bootTuck);
      pz=THREE.MathUtils.lerp(pz,az,.25*bootTuck);
    }

    const p=point(px,py,pz);xyz.push(p.x,p.y,p.z);
    const e=sleeve*(.22+.78*ease(nz,-.32,.67))*(.009*ridge((along-2.08-.24*Math.sin(turn+.8))/.14)+.008*ridge((along-2.48+.22*Math.sin(turn))/.16));
    const k=leg*(.22+.78*rear)*(.012*ridge((y+3.46-.24*Math.sin(legAng+1.4))/.16)+.013*ridge((y+3.91+.20*Math.sin(legAng))/.17));
    const off=s<0?0:2;wrinkles[off].set([e*nx,e*ny,e*nz],i);wrinkles[off+1].set([k*nx,k*ny,k*nz],i);

    // Sharp Valorant multi-panel tailored jacket color breaks (crisp ~1cm panel seam, NOT soft airbrushed gradient!)
    const coat=ease(y,1.11,1.21), shoulderYoke=ease(y,4.51-.16*a,4.63-.16*a);
    const torsoCore=coat*(1-ease(sleeve,.15,.65))*(1-shoulderYoke*.95);
    rgb.copy(pants).lerp(jacket,coat).lerp(baseTorso,torsoCore*(isLuminous?.45:.85)).lerp(yoke,shoulderYoke*(isLuminous?.96:.94));

    // Crisp baked garment crevice AO & tailored panel seams (survives LAN uniform luminance tinting!)
    const raglanSeam=bell(yokeLine/.080)*ease(a,.48,1.72);
    const hemShadow=bell((y-1.10)/.13)*(1-sleeve);
    const underVest=bell((y-2.38)/.72)*(1-sleeve);
    const inseamAO=(1-ease(a,.08,.75))*ease(-y,-.2,3.4)*leg;
    const kneeBellow=bell((y+3.72)/.52)*leg;
    const shinBand=bell((y+6.45)/.26)*leg;
    const outseam=bell((Math.abs(legAng)-Math.PI*.5)/.14)*leg;
    rgb.multiplyScalar(1-.28*raglanSeam-.26*hemShadow-.18*underVest-.16*inseamAO-.14*kneeBellow-.24*shinBand-.08*outseam);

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

    // Subtle fabric tonal richness (clean, Valorant-crisp — no noisy muddy blotches)
    const salt=Math.sin(2.6*x+1.7*y+Math.sin(z*3.8+y*.96))*.5+Math.cos(2.3*z-1.37*y+Math.cos(x*2.9))*.5;
    const pigment=ease(salt+.18*Math.sin(5.13*y+4.03*x-z),-.02,.36);
    const mottle=isLuminous?.03:isShadow?.04:(variant===1||variant===3?.05:.03);
    rgb.multiplyScalar(1-mottle*pigment);
    const shade=clamp(1.01+.46*(sleeve*armCreases+(1-sleeve)*(y>1.21?torsoCrease:kneeCreases))+.085*ny,.72,1.28)*(1+.03*salt);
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
