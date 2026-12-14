import * as THREE from 'three';
import {CLOTH,WEBBING,LEATHER,METAL,RUBBER,POLYMER,LENS} from '../bot-geometry.js';
import {skinFace} from './tailoring.js';

const mix=(a,b,t)=>new THREE.Color(a).lerp(new THREE.Color(b),t).getHex();
const clip=THREE.MathUtils.clamp;

// A woven strap follows the torso with real 4mm thickness and two selvages, avoiding zero-thickness coplanar faces.
function strap(b,knots,w,color,edge,zone=.88){
  const src=knots.map(k=>new THREE.Vector3(...k)),path=new THREE.CatmullRomCurve3(src);const xyz=[],one=[],rim=[[],[]];
  for(let i=0;i<=18;i++){const t=i/18,p=path.getPoint(t),d=path.getTangent(t),dx=Math.sqrt(Math.max(.06,1-d.x*d.x));
    const u=new THREE.Vector3(1,0,0).addScaledVector(d,-d.x).multiplyScalar(w/(2*dx));
    for(const s of [-1,1]){
      const q=p.clone().addScaledVector(u,s);
      // Seat the outer edge on the slope of the shoulder.
      q.y-=.013*THREE.MathUtils.smoothstep(q.y,.49,.565)*THREE.MathUtils.smoothstep(Math.abs(q.x),.095,.134);
      xyz.push(...q.toArray());if(i%3===0)rim[s<0?0:1].push(q.toArray());
    }
    if(i){const k=i*2;one.push(k-2,k-1,k,k,k-1,k+1);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setIndex(one);g.computeVertexNormals();
  const nrm=g.attributes.normal, front=new Float32Array(xyz.length), back=new Float32Array(xyz.length);
  for(let i=0;i<nrm.count;i++){
    const nx=nrm.getX(i), ny=nrm.getY(i), nz=nrm.getZ(i);
    front[i*3]=xyz[i*3]+nx*.0022; front[i*3+1]=xyz[i*3+1]+ny*.0022; front[i*3+2]=xyz[i*3+2]+nz*.0022;
    back[i*3]=xyz[i*3]-nx*.0022; back[i*3+1]=xyz[i*3+1]-ny*.0022; back[i*3+2]=xyz[i*3+2]-nz*.0022;
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(front,3));g.computeVertexNormals();
  const solid=new THREE.BufferGeometry();solid.setAttribute('position',new THREE.Float32BufferAttribute(back,3));
  solid.setIndex(one.slice().reverse());solid.computeVertexNormals();
  b.surface(g,color,WEBBING,zone);b.surface(solid,color,WEBBING,zone);
  for(const edgeLine of rim)b.piping(edge,edgeLine,.0022,WEBBING,zone);
}

export function fieldLoadout(builder,chest,waist,pal,i){
  const b=builder(chest,'Compact JPC plate carrier, radio harness and assault pack',.76);
  const carrier=pal.canvas, web=mix(carrier,0x343937,.48), edge=mix(carrier,0xd8cdb6,.24);
  const armorDark=0x353b3f, metal=0x9aa4ac, mark=pal.mark, magTan=0x6f685a;

  // Compact hexagonal SAPI ballistic plate carrier (snug to athletic V-taper torso, clear of skinned cloth across strides).
  const sapi=[[-.090,.106],[.090,.106],[.125,.046],[.123,-.118],[.095,-.139],[-.095,-.139],[-.123,-.118],[-.125,.046]];
  b.plate(carrier,sapi,.026,0,.332,.134,-.05,0,0,CLOTH,1.38,.78);
  // Upper admin panel & laser-cut MOLLE webbing rows.
  b.plate(mix(carrier,0x3b3d37,.18),[[-.080,.035],[.080,.035],[.103,-.014],[.093,-.046],[-.093,-.046],[-.103,-.014]],.010,0,.392,.146,-.11,0,0,WEBBING,1.45,.88);
  for(let k=0;k<3;k++)b.piping(web,[[-.080,.338+k*.019,.147],[0,.340+k*.019,.155],[.080,.338+k*.019,.147]],.0030,WEBBING,.80);

  // Subtle sand/accent identification morale patch on upper chest.
  const sx=i%2===0?1:-1;
  b.plate(mark,[[-.031,.012],[.031,.012],[.031,-.012],[-.031,-.012]],.004,sx*.052,.398,.153,-.14,sx*.16,0,WEBBING,.6,.92);

  // Contoured shoulder straps, brushed metal quick-release buckles & skeletonized cummerbund.
  b.form(mix(web,armorDark,.48),[[.202,.162,.124],[.214,.169,.129],[.281,.171,.129],[.297,.167,.125]],
    {sides:24,squareness:.71},WEBBING,.49);
  for(const s of [-1,1]){
    strap(b,[[s*.091,.404,.134],[s*.099,.488,.097],[s*.114,.548,.050],[s*.118,.573,-.020],
      [s*.115,.547,-.096],[s*.102,.480,-.131],[s*.090,.382,-.129]],.046,mix(web,armorDark,.54),web,.90);
    b.part('pad',armorDark,s*.099,.455,.118,.057,.040,.016,-.46,s*.10,0,POLYMER,.90);
    b.part('box',edge,s*.099,.456,.129,.039,.016,.006,-.46,s*.10,0,WEBBING,.90);
    for(let r=0;r<3;r++){
      const ry=.218+r*.033;
      b.piping(web,[[s*.122,ry,.112],[s*.169,ry,.048],[s*.170,ry,-.034],[s*.120,ry,-.112]],.0058,WEBBING,.52);
    }
  }

  // Three slim front rifle magazine pouches with peeking polymer magazines & pull tabs.
  for(let k=-1;k<=1;k++){
    const px=k*.070, pz=.152-Math.abs(k)*.010;
    b.part('pad',mix(carrier,0x3b3e38,.22),px,.248,pz,.062,.110,.035,-.03,k*.14,0,WEBBING,.65);
    b.part('box',magTan,px,.306,pz-.002,.048,.030,.023,-.03,k*.14,0,POLYMER,.70);
    b.part('box',mark,px,.317,pz+.011,.017,.011,.006,-.03,k*.14,0,WEBBING,.74);
  }

  // Radio PTT & rear-MOLLE routed flexible whip antenna on the support/non-aiming side (+X).
  b.part('pad',armorDark,.150,.296,.078,.040,.100,.036,0,.44,.05,POLYMER,.70);
  b.part('box',metal,.096,.398,.138,.025,.036,.012,-.20,.24,0,METAL,.88);
  b.piping(armorDark,[[.156,.346,.070],[.148,.382,-.055],[.148,.468,-.126],[.136,.560,-.148],[.124,.640,-.156]],.0028,RUBBER,.90);

  // Rear SAPI plate + slim hydration/assault pack with metallic drag handle & retention cord.
  b.plate(carrier,sapi,.023,0,.338,-.126,.05,Math.PI,0,CLOTH,1.25,.72);
  b.part('pad',web,0,.322,-.161,.178,.246,.063,.04,0,0,WEBBING,.66);
  b.part('pad',carrier,0,.406,-.176,.158,.080,.046,.06,0,0,CLOTH,.78);
  b.piping(metal,[[-.042,.446,-.150],[-.032,.466,-.156],[.032,.466,-.156],[.042,.446,-.150]],.0048,METAL,.86);
  for(const s of [-1,1]){
    b.piping(mark,[[s*.060,.366,-.180],[-s*.058,.316,-.194],[s*.058,.267,-.192],[-s*.055,.228,-.171]],.0026,WEBBING,.72);
    b.part('box',web,s*.048,.403,-.201,.022,.071,.009,.06,0,0,WEBBING,.78);
    b.part('box',edge,s*.048,.390,-.206,.026,.014,.005,.06,0,0,WEBBING,.78);
  }
  // Collar and pack share the chest transform, material and shadow pass.
  collar(b,pal,i);
  b.finish();

  // Snug 2-piece tactical battle belt & hip pouches (aligned cleanly outside waist/glutes across all strides & crouches).
  const w=builder(waist,'Woven duty belt and split utility pouch',.34);
  w.form(web,[[.030,.176,.132,.015],[.036,.184,.137,.015],[.070,.184,.137,.015],[.075,.178,.133,.015]],{sides:26,squareness:.82},WEBBING,.36);
  w.part('pad',metal,0,.053,.155,.055,.033,.015,0,0,0,METAL,.44);
  w.part('pad',armorDark,0,.053,.165,.023,.019,.006,0,0,0,POLYMER,.40);
  w.part('pad',carrier,.190,.052,.032,.027,.082,.043,.04,.22,-.04,WEBBING,.36);
  w.part('pad',carrier,-.186,.050,-.038,.031,.082,.053,0,-.40,.04,WEBBING,.34);
  w.part('pad',web,.016,.048,-.126,.086,.074,.022,-.02,.05,0,WEBBING,.30);
  w.finish();
}

// Each strip is curved around the cheek, with a raised saddle over the nose.
// Flat extruded faces would connect the outer edges across the eye sockets.
function visor(b,frame){
  // Half-span, depth, lower and upper edge in head-local millimetres.
  const profile=[[0,124,134,146],[9,123,132,146],[17,121,118,146],
    [29,117,111,146],[46,110,111,146],[58,102,115,145],[67,88,122,143],[70,78,126,141]];
  for(const side of [-1,1]){
    for(const lens of [false,true]){
      const xyz=[],index=[],tone=[];
      for(const [x,z,bottom,top] of lens ? profile.slice(1,-1) : profile){
        const start=xyz.length/3;
        const inset=lens ? 3 : 0;
        const zOut=lens ? 4.5 : 0;
        const xOut=lens ? Math.max(0,(x-35)*.05) : 0;
        for(const [y,shade] of [[bottom+inset,.55],[(top+bottom)*.5,1],[top-inset,1.55]]){
          xyz.push(side*(x+xOut)*.001,y*.001,(z+zOut)*.001);
          tone.push(lens ? shade : 1);
        }
        if(start)for(let j=start;j<start+2;j++)index.push(j-3,j,j-2,j-2,j,j+1);
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      g.setAttribute('tone',new THREE.Float32BufferAttribute(tone,1));
      g.setIndex(side<0?index.reverse():index);g.computeVertexNormals();
      b.surface(g,lens?0x39637a:frame,lens?LENS:POLYMER,1);
    }
    b.piping(frame,[[0,.1475,.124],[side*.029,.1475,.117],[side*.053,.1475,.105],[side*.069,.1435,.081]],.0026,POLYMER,1);
    b.part('pad',frame,side*.073,.134,.065,.010,.012,.055,-.05,-side*.12,0,POLYMER,1);
  }
}

export function headwear(builder,parent,pal,i){
  const b=builder(parent,'Exposed face, tactical eyewear, comms headset and headwear',1.0);
  b.surface(skinFace(i),i%2?0xfff5e7:0xfff6e9,[.76,0,-1,-1-[2,1,0,0,1,2][i]],1.0);
  const helmetCol=pal.hat, armorDark=0x353b3f, web=0x444947, metal=0x9aa4ac;
  visor(b,0x252b31);
  b.part('pad',armorDark,.034,.071,.125,.023,.012,.013,.04,.23,.16,RUBBER,1);

  if(i===1||i===4){
    // Tactical operator cap + active comms headset for squad silhouette variety.
    const crown=[[.151,.085,.103,.020],[.165,.091,.109,.020],[.188,.092,.109,.018],[.212,.087,.103,.015],[.232,.074,.087,.013],[.244,.046,.056,.012],[.248,.014,.020,.012]];
    b.form(helmetCol,crown,{sides:30,squareness:.78},CLOTH,1.0);
    const bill=[[-.076,-.020],[-.083,.004],[-.073,.029],[-.046,.048],[-.010,.056],[.032,.054],[.062,.041],[.081,.017],[.079,-.020],[.037,-.042],[-.034,-.041]];
    b.plate(helmetCol,bill,.0045,-.002,.180,.117,1.44,0,-.02,CLOTH,-1.6,1.0);
    b.plate(pal.mark,[[-.022,.011],[.022,.011],[.022,-.011],[-.022,-.011]],.003,0,.197,.129,-.25,0,0,WEBBING,1.0,1.0);
    // Comms headband & Peltor ear cups
    b.piping(armorDark,[[-.092,.149,.016],[-.098,.189,.016],[-.068,.248,.014],[0,.262,.012],[.068,.248,.014],[.098,.189,.016],[.092,.149,.016]],.0052,WEBBING,1.0);
    for(const s of [-1,1]){
      b.part('pad',web,s*.087,.115,.017,.023,.063,.052,0,0,s*.06,POLYMER,1.0);
      b.part('pad',helmetCol,s*.096,.115,.017,.010,.046,.038,0,0,s*.06,POLYMER,1.0);
    }
    b.piping(armorDark,[[.090,.102,.028],[.076,.078,.084],[.036,.071,.124]],.0025,RUBBER,1.0);
  }else{
    // Modular FAST high-cut composite ballistic helmet + NVG shroud + ARC rails + Peltor comms.
    b.form(helmetCol,[
      [.149,.083,.101,.020],
      [.163,.088,.107,.019],
      [.184,.089,.107,.016],
      [.209,.082,.099,.012],
      [.232,.066,.081,.009],
      [.247,.040,.052,.008],
      [.253,.011,.017,.008],
    ],{sides:34,squareness:.84,sculpt:(x,y,z,a,cos,sin)=>{
      const sideMask=Math.pow(Math.abs(sin),2.2)*Math.max(0,1-Math.abs(cos)*1.35);
      const lowMask=clip((.178-y)/.040,0,1);
      const rearDrop=Math.max(0,-cos)*lowMask*.028;
      const earCut=sideMask*lowMask*.025;
      const browLip=Math.max(0,cos)*lowMask*.008;
      const arch=Math.max(0,cos)*lowMask*.010;
      return [x,y+earCut-rearDrop+arch,z+browLip,(1+.04*cos)*(1-.38*lowMask)];
    }},POLYMER,1.0);
    // Forehead aluminum NVG shroud mount
    b.plate(metal,[[-.020,.025],[.020,.025],[.025,-.015],[.014,-.025],[-.014,-.025],[-.025,-.015]],.010,0,.187,.126,-.28,0,0,METAL,.6,1.0);
    b.part('box',armorDark,0,.185,.131,.019,.021,.007,-.28,0,0,POLYMER,1.0);
    for(const s of [-1,1]){
      b.part('pad',armorDark,s*.088,.169,.025,.011,.020,.107,-.10,s*.08,0,POLYMER,1.0);
      b.part('pad',web,s*.087,.115,.017,.023,.063,.052,0,0,s*.06,POLYMER,1.0);
      b.part('pad',helmetCol,s*.096,.115,.017,.010,.046,.038,0,0,s*.06,POLYMER,1.0);
      b.piping(metal,[[s*.096,.165,.019],[s*.102,.140,.019],[s*.096,.122,.019]],.0025,METAL,1.0);
      b.piping(web,[[s*.081,.134,.025],[s*.078,.086,.042],[s*.058,.044,.068],[0,.021,.089]],.0024,WEBBING,.96);
    }
    b.part('round',metal,-.099,.180,.048,.016,.055,.016,Math.PI/2-.08,0,0,METAL,1.0);
    b.piping(armorDark,[[.090,.102,.028],[.076,.078,.084],[.036,.071,.124]],.0025,RUBBER,1.0);
    b.part('pad',web,0,.159,-.097,.082,.050,.024,-.16,0,0,WEBBING,.98);
    b.part('box',pal.mark,0,.192,-.093,.044,.017,.006,-.22,0,0,WEBBING,1.0);
  }
  return b.finish();
}

function collar(b,pal,i){
  const c=i%3===0?mix(pal.shirt,0x3b4342,.35):mix(pal.shirt,0x494d46,.42);
  const scarf=(x,y,z,a,f)=>{const low=clip((.572-y)/.062,0,1),bias=Math.cos(a-.22);
    return [x+.003*Math.sin(a*2),y+.025-.048*Math.pow(Math.max(0,bias),7)*low+.010*Math.sin(a+.5),1.08*z-.016+.042*Math.max(0,f)*low,.87+.13*Math.cos(a*4+y*42)];};
  const weave=[.95,0,.96,-9];
  b.form(c,[[.510,.080,.081],[.518,.085,.087],[.528,.088,.091],[.539,.084,.086],[.551,.080,.081],[.562,.076,.077],[.572,.071,.071]],
    {sides:30,sculpt:scarf,folds:[[.528,0,.007,.006,1.7,.008],[.547,1.4,.007,.007,1.5,-.010]]},weave,.94);
}

export function sleevePocket(builder,upper,s,pal,i){
  const w=builder(upper,'Pleated sleeve pocket and stitched watch tab',.80);
  w.part('pad',mix(pal.shirt,0x303539,.40),s*.071,-.108,.002,.022,.103,.075,.04,0,s*.06,CLOTH,.80);
  w.part('box',pal.canvas,s*.080,-.081,.002,.012,.029,.065,.04,0,s*.06,WEBBING,.84);
  w.plate(pal.mark,[[-.021,.007],[.021,.007],[.021,-.007],[-.021,-.007]],.003,s*.0885,-.081,.002,0,s*Math.PI/2,0,WEBBING,.5,.88);
  w.finish();
}

// The two-handed prop carries both gloves in its batch. When it is hidden
// the free hand has to follow the wrist independently of the other arm.
export function freeGlove(builder,forearm,length){
  const b=builder(forearm,'Relaxed free glove',.58);
  const hide=0x504939,pad=0x323539;
  b.form(hide,[[-.072,.022,.033],[-.041,.025,.043],[-.016,.023,.036],[.012,.027,.029]],
    {sides:10,squareness:.74},LEATHER);
  b.part('pad',pad,.022,-.048,0,.013,.031,.067,.09,0,0,POLYMER);
  for(let j=0;j<4;j++){
    const z=.030-.020*j,tip=.096-.005*Math.abs(j-1)-.005*(j===3);
    b.piping(hide,[[.012,-.061,z],[.007,-tip,z],[-.022,-tip-.010,z-.002],[-.035,-tip+.008,z-.004]],.0092-.0004*j,LEATHER);
  }
  b.piping(hide,[[-.008,-.029,.024],[-.030,-.053,.039],[-.043,-.082,.018]],.012,LEATHER);
  const glove=b.finish();
  glove.position.y=-length;
  glove.visible=false;
  return glove;
}

export function kneePad(builder,kneeFlex,s,pal,i){
  const kp=builder(kneeFlex,'Ergonomic hard-shell tactical knee pad',.26);
  kp.plate(0x353b3f,[[-.035,.043],[.035,.043],[.043,.006],[.033,-.041],[0,-.049],[-.033,-.041],[-.043,.006]],.014,0,.002,.078,.05,0,0,POLYMER,2.5,.26);
  kp.plate(pal.hat,[[-.021,.023],[.021,.023],[.023,-.019],[0,-.027],[-.023,-.019]],.006,0,.004,.086,.05,0,0,POLYMER,2.4,.30);
  kp.finish();
}

// The bottom ring of the rendered sole is also the contact frame for the rig.
// Keep sides=24 (divisible by 4) & unmodified Row 0 so heel/toe vertices match to < 1e-6!
export const BOOT_SOLE_Y=-.076, BOOT_SOLE_CENTER=.040, BOOT_SOLE_HALF_LENGTH=.113;
export function bootsAndPockets(builder,thigh,foot,s,pal,i){
  const t=builder(thigh,'Pleated thigh patch pocket',.26);
  if(s<0){
    // Right thigh (-X): low-profile molded drop-leg tactical holster
    t.part('pad',0x353b3f,-.090,-.178,.008,.031,.124,.066,.06,0,.04,POLYMER,.28);
    t.part('pad',0x9aa4ac,-.106,-.140,.014,.012,.040,.040,.06,0,.04,METAL,.32);
  }else{
    // Left thigh (+X): flat pleated Crye tactical cargo pocket
    t.part('pad',mix(pal.trouser,pal.canvas,.26),.090,-.178,.004,.023,.122,.085,.04,0,-.04,CLOTH,.26);
    t.part('box',pal.mark,.103,-.150,.010,.006,.015,.046,.04,0,-.04,WEBBING,.30);
  }
  t.finish();

  const f=builder(foot,'Leather field boot with stitched quarters and a lug sole',.14);
  const leather=i%3===1?0x50493c:0x44413a, sole=0x26282a;
  f.form(sole,[[BOOT_SOLE_Y,.046,BOOT_SOLE_HALF_LENGTH,BOOT_SOLE_CENTER],[-.069,.052,.122,.040],[-.056,.053,.125,.040],[-.049,.052,.122,.039]],{sides:24,squareness:.72},RUBBER,.10);
  f.form(leather,[[-.053,.046,.114,.039],[-.040,.052,.119,.039],[-.016,.053,.112,.034],[.004,.052,.097,.024],[.028,.056,.081,.012],[.052,.061,.074,.006],[.068,.064,.074,.005]],{sides:22,squareness:.78,folds:[[.016,.3,.005,.012,1.1,.010]]},LEATHER,.16);
  for(let k=0;k<4;k++){const y=.062-k*.016,z=.078+k*.013;f.piping(0x888475,[[-.024,y+.001,z+.002],[.019,y-.009,z+.012]],.0022,WEBBING,.18);f.piping(0x747267,[[.024,y,z+.006],[-.019,y-.009,z+.016]],.0022,WEBBING,.18);}
  f.finish();
}
