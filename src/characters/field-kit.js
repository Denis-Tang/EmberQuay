import * as THREE from 'three';
import {CLOTH,WEBBING,LEATHER,METAL,SKIN,RUBBER,POLYMER,LENS} from '../bot-geometry.js';
import {FACE_SCALE,skinFace} from './tailoring.js';

const mix=(a,b,t)=>new THREE.Color(a).lerp(new THREE.Color(b),t).getHex();
const clip=THREE.MathUtils.clamp;

// A woven strap follows the torso and has two selvages, not a rectangular slab.
function strap(b,knots,w,color,edge,zone=.88){
  const src=knots.map(k=>new THREE.Vector3(...k)),path=new THREE.CatmullRomCurve3(src);const xyz=[],one=[],rim=[[],[]];
  for(let i=0;i<=18;i++){const t=i/18,p=path.getPoint(t),d=path.getTangent(t),dx=Math.sqrt(Math.max(.06,1-d.x*d.x));
    const u=new THREE.Vector3(1,0,0).addScaledVector(d,-d.x).multiplyScalar(w/(2*dx));
    for(const s of [-1,1]){const q=p.clone().addScaledVector(u,s);xyz.push(...q.toArray());if(i%3===0)rim[s<0?0:1].push(q.toArray());}
    if(i){const k=i*2;one.push(k-2,k-1,k,k,k-1,k+1);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setIndex(one);g.computeVertexNormals();
  const solid=g.clone();solid.setIndex(one.slice().reverse());solid.computeVertexNormals();
  b.surface(g,color,WEBBING,zone);b.surface(solid,color,WEBBING,zone);
  for(const edgeLine of rim)b.piping(edge,edgeLine,.0018,WEBBING,zone);
}

export function fieldLoadout(builder,chest,waist,pal,i){
  const b=builder(chest,'Compact JPC plate carrier, radio harness and assault pack',.76);
  const carrier=pal.canvas, web=mix(carrier,0x343937,.48), edge=mix(carrier,0xd8cdb6,.24);
  const armorDark=0x353b3f, metal=0x9aa4ac, mark=pal.mark, magTan=0x6f685a;

  // Compact hexagonal SAPI ballistic plate carrier (snug to athletic V-taper torso, no barrel bloat).
  const sapi=[[-.090,.106],[.090,.106],[.125,.046],[.123,-.118],[.095,-.139],[-.095,-.139],[-.123,-.118],[-.125,.046]];
  b.plate(carrier,sapi,.026,0,.332,.128,-.05,0,0,CLOTH,1.38,.78);
  // Upper admin panel & laser-cut MOLLE webbing rows.
  b.plate(mix(carrier,0x3b3d37,.18),[[-.080,.035],[.080,.035],[.103,-.014],[.093,-.046],[-.093,-.046],[-.103,-.014]],.010,0,.392,.140,-.11,0,0,WEBBING,1.45,.88);
  for(let k=0;k<3;k++)b.piping(web,[[-.080,.338+k*.019,.141],[0,.340+k*.019,.149],[.080,.338+k*.019,.141]],.0030,WEBBING,.80);

  // Subtle sand/accent identification morale patch on upper chest.
  const sx=i%2===0?1:-1;
  b.plate(mark,[[-.031,.012],[.031,.012],[.031,-.012],[-.031,-.012]],.004,sx*.052,.398,.146,-.14,sx*.16,0,WEBBING,.6,.92);

  // Contoured shoulder straps, brushed metal quick-release buckles & skeletonized cummerbund.
  for(const s of [-1,1]){
    strap(b,[[s*.102,.408,.121],[s*.105,.485,.079],[s*.109,.536,.023],[s*.111,.540,-.037],[s*.109,.475,-.093],[s*.103,.370,-.114]],.040,web,edge,.90);
    b.part('pad',metal,s*.103,.424,.120,.033,.023,.011,-.24,s*.22,0,METAL,.90);
    for(let r=0;r<3;r++){
      const ry=.218+r*.033;
      b.piping(web,[[s*.114,ry,.111],[s*.161,ry,.044],[s*.159,ry,-.031],[s*.112,ry,-.100]],.0068,WEBBING,.52);
    }
  }

  // Three slim front rifle magazine pouches with peeking polymer magazines & pull tabs.
  for(let k=-1;k<=1;k++){
    const px=k*.070, pz=.146-Math.abs(k)*.010;
    b.part('pad',mix(carrier,0x3b3e38,.22),px,.248,pz,.062,.110,.035,-.03,k*.14,0,WEBBING,.65);
    b.part('box',magTan,px,.306,pz-.002,.048,.030,.023,-.03,k*.14,0,POLYMER,.70);
    b.part('box',mark,px,.317,pz+.011,.017,.011,.006,-.03,k*.14,0,WEBBING,.74);
  }

  // Radio PTT & flexible whip antenna on the support/non-aiming side (+X).
  b.part('pad',armorDark,.138,.296,.073,.040,.100,.036,0,.44,.05,POLYMER,.70);
  b.part('box',metal,.092,.398,.128,.025,.036,.012,-.20,.24,0,METAL,.88);
  b.piping(armorDark,[[.148,.346,.065],[.154,.428,.034],[.146,.518,-.006],[.134,.600,-.035]],.0028,RUBBER,.90);

  // Rear SAPI plate + slim hydration/assault pack with metallic drag handle & retention cord.
  b.plate(carrier,sapi,.023,0,.338,-.116,.05,Math.PI,0,CLOTH,1.25,.72);
  b.part('pad',web,0,.322,-.151,.178,.246,.063,.04,0,0,WEBBING,.66);
  b.part('pad',carrier,0,.406,-.166,.158,.080,.046,.06,0,0,CLOTH,.78);
  b.piping(metal,[[-.042,.446,-.140],[-.032,.466,-.146],[.032,.466,-.146],[.042,.446,-.140]],.0048,METAL,.86);
  b.piping(mark,[[-.068,.368,-.186],[.068,.310,-.186],[-.068,.252,-.186],[.068,.214,-.186]],.0026,WEBBING,.72);
  b.finish();

  // Snug 2-piece tactical battle belt & hip pouches (aligned cleanly outside straightened waist/glutes).
  const w=builder(waist,'Woven duty belt and split utility pouch',.34);
  w.form(web,[[.030,.162,.122,.022],[.036,.170,.126,.022],[.070,.170,.126,.022],[.075,.164,.123,.022]],{sides:26,squareness:.82},WEBBING,.36);
  w.part('pad',metal,0,.053,.150,.055,.033,.015,0,0,0,METAL,.44);
  w.part('pad',armorDark,0,.053,.156,.023,.019,.006,0,0,0,POLYMER,.40);
  w.part('pad',carrier,.174,.052,.035,.027,.082,.043,.04,.22,-.04,WEBBING,.36);
  w.part('pad',carrier,-.170,.050,-.035,.031,.082,.053,0,-.40,.04,WEBBING,.34);
  w.part('pad',web,.016,.048,-.106,.086,.074,.022,-.02,.05,0,WEBBING,.30);
  w.finish();
}

export function headwear(builder,parent,pal,i){
  const b=builder(parent,'Exposed face, tactical eyewear, comms headset and headwear',1.0);
  const k=FACE_SCALE/.92; // Relative scale from V3 demo (0.92) to exact 1.76m hitbox scale (0.88)
  b.surface(skinFace(i),i%2?0xfff5e7:0xfff6e9,[.76,0,-1,-1-[2,1,0,0,1,2][i]],1.0);
  const helmetCol=pal.hat, armorDark=0x353b3f, web=0x444947, metal=0x9aa4ac, sclera=mix(pal.skin,0xa8a391,.42);

  // Realistic eyes behind semi-reflective ballistic tactical eyewear.
  for(const s of [-1,1]){
    b.part('soft',sclera,s*.0293,.1323,.0899,.026,.024,.028,0,0,0,SKIN,1.0);
    b.part('soft',0x3f3a31,s*.0293,.1330,.1034,.0105,.0105,.0038,0,s*.14,0,LENS,1.0);
  }

  // Wraparound ballistic tactical eyewear (crisp modern special-ops silhouette across all 6 uniforms).
  b.plate(armorDark,[[-.062,.019],[.062,.019],[.066,-.010],[.030,-.021],[.008,-.007],[-.008,-.007],[-.030,-.021],[-.066,-.010]],.011,0,.133,.109,.03,0,0,POLYMER,3.6,1.0);
  b.plate(0x3c5d6b,[[-.056,.013],[.056,.013],[.058,-.008],[.027,-.016],[.008,-.005],[-.008,-.005],[-.027,-.016],[-.058,-.008]],.005,0,.133,.114,.03,0,0,LENS,3.7,1.0);

  if(i===1||i===4){
    // Tactical operator cap + active comms headset for squad silhouette variety.
    const crown=[[.145,.079,.097,.019],[.162,.087,.104,.019],[.188,.088,.104,.017],[.212,.084,.099,.015],[.232,.072,.085,.013],[.244,.045,.055,.012],[.248,.014,.020,.012]];
    b.form(helmetCol,crown,{sides:30,squareness:.78},CLOTH,1.0);
    const bill=[[-.076,-.020],[-.083,.004],[-.073,.029],[-.046,.048],[-.010,.056],[.032,.054],[.062,.041],[.081,.017],[.079,-.020],[.037,-.042],[-.034,-.041]];
    b.plate(helmetCol,bill,.0045,-.002,.174,.111,1.44,0,-.02,CLOTH,-1.6,1.0);
    b.plate(pal.mark,[[-.022,.011],[.022,.011],[.022,-.011],[-.022,-.011]],.003,0,.194,.118,-.18,0,0,WEBBING,1.0,1.0);
    // Comms headband & Peltor ear cups
    b.piping(armorDark,[[-.084,.122,.016],[-.086,.182,.016],[-.055,.236,.014],[0,.252,.012],[.055,.236,.014],[.086,.182,.016],[.084,.122,.016]],.006,WEBBING,1.0);
    for(const s of [-1,1]){
      b.part('pad',web,s*.082,.115,.017,.023,.063,.052,0,0,s*.06,POLYMER,1.0);
      b.part('pad',helmetCol,s*.091,.115,.017,.010,.046,.038,0,0,s*.06,POLYMER,1.0);
    }
    b.piping(armorDark,[[.086,.102,.028],[.072,.078,.080],[.034,.071,.106]],.0025,RUBBER,1.0);
  }else{
    // Modular FAST high-cut composite ballistic helmet + NVG shroud + ARC rails + Peltor comms.
    b.form(helmetCol,[
      [.140,.080,.098,.019],
      [.159,.086,.105,.018],
      [.184,.087,.105,.015],
      [.209,.080,.097,.012],
      [.232,.065,.080,.009],
      [.247,.040,.052,.008],
      [.253,.011,.017,.008],
    ],{sides:34,squareness:.84,sculpt:(x,y,z,a,cos,sin)=>{
      const sideMask=Math.pow(Math.abs(sin),2.2)*Math.max(0,1-Math.abs(cos)*1.35);
      const lowMask=clip((.178-y)/.040,0,1);
      const rearDrop=Math.max(0,-cos)*lowMask*.028;
      const earCut=sideMask*lowMask*.025;
      const browLip=Math.max(0,cos)*lowMask*.008;
      return [x,y+earCut-rearDrop,z+browLip,1+.04*cos];
    }},POLYMER,1.0);
    // Forehead aluminum NVG shroud mount
    b.plate(metal,[[-.020,.025],[.020,.025],[.025,-.015],[.014,-.025],[-.014,-.025],[-.025,-.015]],.010,0,.187,.122,-.28,0,0,METAL,.6,1.0);
    b.part('box',armorDark,0,.185,.126,.019,.021,.007,-.28,0,0,POLYMER,1.0);
    for(const s of [-1,1]){
      b.part('pad',armorDark,s*.086,.169,.025,.011,.020,.107,-.10,s*.08,0,POLYMER,1.0);
      b.part('pad',web,s*.082,.115,.017,.023,.063,.052,0,0,s*.06,POLYMER,1.0);
      b.part('pad',helmetCol,s*.090,.115,.017,.010,.046,.038,0,0,s*.06,POLYMER,1.0);
      b.piping(metal,[[s*.089,.165,.019],[s*.096,.140,.019],[s*.090,.122,.019]],.0025,METAL,1.0);
      b.piping(web,[[s*.069,.134,.025],[s*.058,.088,.044],[s*.034,.048,.067],[0,.036,.075]],.0026,WEBBING,.96);
    }
    b.part('round',metal,-.096,.180,.048,.016,.055,.016,Math.PI/2-.08,0,0,METAL,1.0);
    b.piping(armorDark,[[.086,.102,.028],[.073,.078,.080],[.034,.071,.106]],.0025,RUBBER,1.0);
    b.part('pad',web,0,.159,-.090,.082,.050,.024,-.16,0,0,WEBBING,.98);
    b.part('box',pal.mark,0,.192,-.084,.044,.017,.006,-.22,0,0,WEBBING,1.0);
  }
  return b.finish();
}

export function collar(builder,chest,pal,i){
  const b=builder(chest,'Open collar and folded neckerchief',.94);
  const c=i%3===0?mix(pal.shirt,0x3b4342,.35):mix(pal.shirt,0x494d46,.42);
  const scarf=(x,y,z,a,f)=>{const low=clip((.572-y)/.062,0,1),bias=Math.cos(a-.22);
    return [.96*x+.003*Math.sin(a*2),y+.030-.048*Math.pow(Math.max(0,bias),7)*low+.013*Math.sin(a+.5),1.02*z+.014+.023*Math.max(0,f)*low,.95+.09*Math.cos(a*4+y*42)];};
  const weave=[.95,0,.96,-9];
  b.form(c,[[.510,.070,.070],[.518,.078,.077],[.528,.083,.082],[.539,.078,.076],[.551,.073,.071],[.562,.068,.067],[.572,.061,.060]],
    {sides:30,sculpt:scarf,folds:[[.528,0,.007,.006,1.7,.008],[.547,1.4,.007,.007,1.5,-.010]]},weave,.94);
  b.finish();
}

export function sleevePocket(builder,upper,s,pal,i){
  const w=builder(upper,'Pleated sleeve pocket and stitched watch tab',.80);
  w.part('pad',mix(pal.shirt,pal.canvas,.25),s*.062,-.102,.002,.017,.088,.064,.04,0,s*.06,CLOTH,.80);
  if(s>0){
    w.plate(pal.mark,[[-.021,.009],[.021,.009],[.021,-.009],[-.021,-.009]],.003,.072,-.088,.002,0,Math.PI/2,0,WEBBING,.5,.88);
  }
  w.finish();
}

export function kneePad(builder,kneeFlex,s,pal,i){
  const kp=builder(kneeFlex,'Ergonomic hard-shell tactical knee pad',.26);
  kp.plate(0x353b3f,[[-.035,.043],[.035,.043],[.043,.006],[.033,-.041],[0,-.049],[-.033,-.041],[-.043,.006]],.014,0,.002,.066,.05,0,0,POLYMER,2.5,.26);
  kp.plate(pal.hat,[[-.021,.023],[.021,.023],[.023,-.019],[0,-.027],[-.023,-.019]],.006,0,.004,.073,.05,0,0,POLYMER,2.4,.30);
  kp.finish();
}

// The bottom ring of the rendered sole is also the contact frame for the rig.
// Keep sides=24 (divisible by 4) & unmodified Row 0 so heel/toe vertices match to < 1e-6!
export const BOOT_SOLE_Y=-.076, BOOT_SOLE_CENTER=.040, BOOT_SOLE_HALF_LENGTH=.113;
export function bootsAndPockets(builder,thigh,foot,s,pal,i){
  const t=builder(thigh,'Pleated thigh patch pocket',.26);
  if(s<0){
    // Right thigh (-X): low-profile molded drop-leg tactical holster
    t.part('pad',0x353b3f,-.086,-.178,.008,.031,.124,.066,.06,0,.04,POLYMER,.28);
    t.part('pad',0x9aa4ac,-.098,-.140,.014,.010,.040,.040,.06,0,.04,METAL,.32);
  }else{
    // Left thigh (+X): flat pleated Crye tactical cargo pocket
    t.part('pad',mix(pal.trouser,pal.canvas,.26),.086,-.178,.004,.023,.122,.085,.04,0,-.04,CLOTH,.26);
    t.part('box',pal.mark,.098,-.150,.010,.005,.015,.046,.04,0,-.04,WEBBING,.30);
  }
  t.finish();

  const f=builder(foot,'Leather field boot with stitched quarters and a lug sole',.14);
  const leather=i%3===1?0x50493c:0x44413a, sole=0x26282a;
  f.form(sole,[[BOOT_SOLE_Y,.046,BOOT_SOLE_HALF_LENGTH,BOOT_SOLE_CENTER],[-.069,.052,.122,.040],[-.056,.053,.125,.040],[-.049,.052,.122,.039]],{sides:24,squareness:.72},RUBBER,.10);
  f.form(leather,[[-.053,.052,.122,.040],[-.035,.054,.120,.039],[-.016,.053,.112,.034],[.004,.051,.096,.024],[.028,.049,.076,.012],[.060,.049,.060,.004],[.098,.052,.059,.003],[.132,.051,.057,.003]],{sides:22,squareness:.78,folds:[[.016,.3,.005,.012,1.1,.010]]},LEATHER,.16);
  for(let k=0;k<4;k++){const y=.082-k*.020,z=.062+k*.014;f.piping(0x888475,[[-.024,y+.001,z],[.019,y-.012,z+.010]],.0022,WEBBING,.18);f.piping(0x747267,[[.024,y,z],[-.019,y-.012,z+.010]],.0022,WEBBING,.18);}
  f.finish();
}
