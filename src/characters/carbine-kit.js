import * as THREE from 'three';
import {CLOTH,WEBBING,LEATHER,METAL,RUBBER,POLYMER,LENS} from '../bot-geometry.js';
import {freeGlove} from './field-kit.js';

// Six Valorant-inspired high-contrast tactical squad colorways:
// [shirt, yoke, trouser, canvas (carrier/rig), hat (helmet/cap), mark (accent), skin]
// Grounded dark trousers & rich distinct mid-tone jackets keep every silhouette sharp and readable.
export const UNIFORMS=[
  // U0 · Night Watch (FAST) — Midnight steel-blue jacket, deep slate yoke, charcoal trousers & rig, amber gold mark
  [0x394d5e,0x23303c,0x272e36,0x333b44,0x2d3b48,0xe3a13b,0xc48b67],
  // U1 · Pilot Service (CAP) — Ranger olive flight jacket, deep pine yoke, dark charcoal trousers, coyote rig, gold ochre mark
  [0x4b583e,0x2d3627,0x25292d,0x6e624c,0x384330,0xdfb74f,0xa77554],
  // U2 · Railyard (FAST) — Terracotta-umber combat jacket, espresso-slate yoke, dark basalt trousers, wolf-grey rig, crimson mark
  [0x72493b,0x372926,0x2b2e33,0x58534b,0x493832,0xdf4d3f,0x9d674a],
  // U3 · Towpath (FAST) — Deep sea-teal tactical jacket, storm-pine yoke, dark navy-charcoal trousers, stone-slate rig, ice cyan mark
  [0x315354,0x1f3638,0x232b32,0x4a5457,0x2a4244,0x4ec8de,0xce9a79],
  // U4 · Customs (CAP) — Crisp storm-silver jacket, ink-navy yoke, deep indigo-charcoal trousers, obsidian rig, signal orange mark
  [0x808c96,0x26313f,0x242a34,0x2f3640,0x27313d,0xec7834,0x815c47],
  // U5 · Shore Survey (FAST) — Warm coyote-sand jacket, deep umber-slate yoke, charcoal-slate trousers, ranger-dark rig, sunlit amber mark
  [0x826d52,0x3f372e,0x2c3235,0x3b413d,0x615341,0xe9aa44,0xa8765d],
].map(([shirt,yoke,trouser,canvas,hat,mark,skin])=>({shirt,yoke,trouser,canvas,hat,mark,skin}));

const _v0=new THREE.Vector3(),_v1=new THREE.Vector3(),_t=new THREE.Vector3(),_n=new THREE.Vector3(),_b=new THREE.Vector3();

// Sculpted tapered jointed finger tube (8 radial sides, subtle knuckle swells & rounded cap).
function taperedFinger(b,knots,rBase,rTip,tint,finish=LEATHER,zone=.60,radial=8){
  const pts=knots.map(k=>new THREE.Vector3(...k));
  const curve=new THREE.CatmullRomCurve3(pts);
  const steps=(pts.length-1)*3;
  const xyz=[],idx=[];
  const frames=curve.computeFrenetFrames(steps,false);
  for(let i=0;i<=steps;i++){
    const u=i/steps;
    const p=curve.getPoint(u);
    const knuckle=1+.10*Math.exp(-Math.pow((u-.36)/.11,2))+.08*Math.exp(-Math.pow((u-.72)/.10,2));
    const cap=u>.92?Math.sqrt(Math.max(.12,1-Math.pow((u-.92)/.08,2)*0.75)):1;
    const r=THREE.MathUtils.lerp(rBase,rTip,u)*knuckle*cap;
    const N=frames.normals[i],B=frames.binormals[i];
    for(let j=0;j<radial;j++){
      const a=j*Math.PI*2/radial,ca=Math.cos(a),sa=Math.sin(a);
      xyz.push(p.x+r*(ca*N.x+sa*B.x),p.y+r*(ca*N.y+sa*B.y),p.z+r*(ca*N.z+sa*B.z));
    }
    if(i>0){
      const base=(i-1)*radial,cur=i*radial;
      for(let j=0;j<radial;j++){
        const jn=(j+1)%radial;
        idx.push(base+j,cur+j,base+jn,base+jn,cur+j,cur+jn);
      }
    }
  }
  // End caps
  for(const end of [0,steps]){
    const p=curve.getPoint(end/steps);
    const c=xyz.length/3;
    xyz.push(p.x,p.y,p.z);
    const ring=end*radial;
    for(let j=0;j<radial;j++){
      const jn=(j+1)%radial;
      if(end===0)idx.push(c,ring+jn,ring+j);
      else idx.push(c,ring+j,ring+jn);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.surface(g,tint,finish,zone);
}

export function carbine(builder,chest){
  const b=builder(chest,'Original field carbine and articulated grip contacts',.62),q=b.part;
  const dark=0x23272c,receiver=0x353b42,body=0x3d444d,metal=0x6f7984,steel=0x8c96a2,tan=0x6a6152,lensTint=0x274c5c;

  // --- Lower & Upper Receiver (beveled tactical profile) ---
  q('pad',dark,0,-.006,.018,.046,.056,.226,0,0,0,POLYMER,.60);
  // Flared beveled magazine well
  q('pad',dark,0,-.032,.066,.050,.042,.082,-.06,0,0,POLYMER,.59);
  q('box',receiver,0,-.051,.067,.052,.008,.076,-.06,0,0,POLYMER,.58);
  // Sculpted upper receiver + continuous top Picatinny rail spine
  q('pad',receiver,0,.027,.022,.050,.040,.244,0,0,0,METAL,.68);
  q('box',metal,0,.048,.024,.028,.010,.244,0,0,0,METAL,.70);
  // Ejection port recessed frame, metallic bolt carrier plate, brass deflector, forward assist & charging handle (-X right side)
  q('box',dark,-.025,.024,.048,.006,.022,.072,0,0,0,POLYMER,.68);
  q('box',steel,-.0268,.024,.048,.003,.014,.052,0,0,0,METAL,.74);
  q('box',dark,-.0278,.024,.034,.003,.007,.014,0,0,0,METAL,.70);
  q('pad',receiver,-.028,.024,-.002,.012,.018,.018,0,.22,0,METAL,.68);
  q('round',metal,-.028,.016,-.036,.011,.028,.011,Math.PI/2,.18,0,METAL,.68);
  q('pad',steel,0,.037,-.106,.038,.011,.018,0,0,0,METAL,.66);
  // Trigger guard + curved trigger + selector lever
  b.piping(dark,[[0,-.032,-.028],[0,-.057,-.014],[0,-.057,.026],[0,-.036,.034]],.0038,POLYMER,.58);
  q('box',steel,0,-.042,.000,.005,.020,.008,.35,0,0,METAL,.60);
  q('box',steel,-.025,-.006,-.042,.006,.007,.018,.28,0,0,METAL,.64);

  // --- Octagonal Slotted M-LOK Handguard & Picatinny Rail ---
  q('pad',body,0,.016,.234,.046,.052,.218,0,0,0,METAL,.64);
  q('box',dark,0,.044,.228,.028,.010,.216,0,0,0,METAL,.68);
  // Top Picatinny rail teeth
  for(let k=0;k<8;k++)q('box',metal,0,.050,.118+k*.028,.030,.006,.010,0,0,0,METAL,.70);
  // Side M-LOK ventilation slot recesses + rail scales
  for(const s of [-1,1]){
    for(let k=0;k<4;k++)q('box',dark,s*.0235,.018,.154+k*.046,.004,.012,.030,0,0,0,POLYMER,.62);
    q('pad',tan,s*.0245,.006,.168,.005,.018,.082,0,0,0,POLYMER,.62);
  }

  // --- Fluted Barrel, Gas Block & Dual-Baffle Tactical Muzzle Compensator (muzzle tip at z = 0.498) ---
  q('round',dark,0,.021,.396,.019,.144,.019,Math.PI/2,0,0,METAL,.66);
  q('round',metal,0,.021,.348,.026,.022,.026,Math.PI/2,0,0,METAL,.68);
  // Stepped dual-baffle ported muzzle compensator ending cleanly at z = 0.498
  q('round',receiver,0,.021,.454,.025,.026,.025,Math.PI/2,0,0,METAL,.70);
  q('pad',metal,0,.021,.482,.028,.026,.032,0,0,0,METAL,.74);
  for(const s of [-1,1]){
    q('box',0x14171b,s*.0135,.021,.474,.005,.012,.009,0,0,0,POLYMER,.70);
    q('box',0x14171b,s*.0135,.021,.489,.005,.012,.009,0,0,0,POLYMER,.70);
  }
  q('round',dark,0,.021,.497,.014,.004,.014,Math.PI/2,0,0,METAL,.70);

  // --- Ergonomic CTR / SOPMOD Tactical Stock (buttpad strictly at z = -0.215) ---
  q('round',metal,0,.014,-.134,.028,.104,.028,Math.PI/2,0,0,METAL,.62);
  // Sloped cheek weld upper stock + angled frame + lower triangle strut
  q('pad',tan,0,.004,-.172,.042,.050,.090,-.04,0,0,POLYMER,.62);
  q('pad',dark,0,-.028,-.182,.032,.058,.066,-.08,0,0,POLYMER,.60);
  b.piping(tan,[[0,-.006,-.126],[0,-.054,-.158],[0,-.060,-.206]],.0075,POLYMER,.60);
  // Ribbed rubber buttpad strictly centered at z = -0.215
  q('pad',dark,0,-.016,-.215,.046,.100,.020,-.05,0,0,RUBBER,.60);
  // QD sling mount ring on left side
  q('round',steel,.024,-.002,-.182,.011,.006,.011,0,0,Math.PI/2,METAL,.64);

  // --- Curved Ribbed Polymer PMAG Magazine + Ranger Baseplate ---
  q('pad',tan,0,-.094,.072,.034,.128,.058,-.21,0,0,POLYMER,.56);
  for(let k=0;k<4;k++)q('box',dark,0,-.068-k*.021,.068+k*.005,.037,.007,.052,-.21,0,0,POLYMER,.55);
  q('pad',dark,0,-.152,.085,.039,.016,.060,-.21,0,0,RUBBER,.54);
  b.piping(dark,[[0,-.158,.064],[0,-.174,.082],[0,-.158,.100]],.0038,RUBBER,.54);

  // --- Ergonomic Textured Pistol Grip (z = -0.050) & Mid-Handguard Angled Foregrip (z = +0.121) ---
  q('pad',dark,0,-.068,-.050,.033,.096,.044,.28,0,0,RUBBER,.58);
  q('box',tan,0,-.072,-.051,.035,.060,.024,.28,0,0,POLYMER,.58);
  q('pad',dark,0,-.024,.121,.034,.036,.076,-.34,0,0,RUBBER,.60);
  q('box',tan,0,-.038,.124,.032,.010,.056,-.34,0,0,POLYMER,.60);

  // --- Detailed Holographic Reflex Sight (EOTech Hood + Recessed Tinted Glass) + Flip-up Irons ---
  // Sight riser base
  q('pad',dark,0,.058,-.002,.038,.016,.082,0,0,0,METAL,.72);
  // Recessed outer protective hood (left wall, right wall, top canopy)
  for(const s of [-1,1])q('box',receiver,s*.019,.078,-.004,.005,.032,.064,0,0,0,METAL,.76);
  q('box',receiver,0,.094,-.004,.042,.005,.064,0,0,0,METAL,.76);
  // Front battery housing + recessed dark polarized reflex window
  q('pad',dark,0,.068,.026,.038,.024,.028,0,0,0,POLYMER,.74);
  q('box',lensTint,0,.078,-.008,.030,.025,.006,0,0,0,LENS,.80);
  q('box',lensTint,0,.078,.016,.030,.025,.006,0,0,0,LENS,.80);
  // Compact flip-up rear & front iron sights
  q('pad',dark,0,.057,-.082,.028,.014,.022,0,0,0,METAL,.70);
  q('pad',dark,0,.056,.318,.022,.016,.020,0,0,0,METAL,.70);

  // --- Top PEQ-15 Tactical Laser Module + Side Mini Weapon Light ---
  q('pad',tan,0,.060,.256,.042,.020,.068,0,0,0,POLYMER,.70);
  q('round',dark,-.011,.061,.290,.010,.008,.010,Math.PI/2,0,0,METAL,.72);
  q('round',lensTint,.011,.061,.290,.011,.008,.011,Math.PI/2,0,0,LENS,.74);
  q('round',dark,0,.071,.248,.012,.006,.012,0,0,0,POLYMER,.70);
  // Right-side compact tactical weapon light
  q('round',dark,-.033,.020,.272,.016,.070,.016,Math.PI/2,0,0,METAL,.68);
  q('round',0xcadbe4,-.033,.020,.308,.014,.006,.014,Math.PI/2,0,0,LENS,.74);

  // --- Sculpted Armored Tactical Gloves (crisp carbon knuckle / suede palm / leather finger tonal separation) ---
  const glove=0x383430,palm=0x52483c,armor=0x191d22,trim=0x58606a;

  // RIGHT FIRING HAND (-X, seated cleanly on pistol grip z=-0.050, wrist at -.031, -.071, -.081)
  q('pad',glove,-.024,-.066,-.066,.040,.068,.056,.26,0,-.12,LEATHER,.58);
  q('pad',palm,-.016,-.068,-.058,.028,.060,.042,.26,0,-.12,LEATHER,.60);
  // Beveled hard-shell carbon knuckle armor plate & individual knuckle ridges
  q('pad',armor,-.042,-.059,-.054,.014,.048,.034,.26,0,-.12,POLYMER,.64);
  for(let k=0;k<4;k++)q('pad',trim,-.045,-.044-k*.012,-.051+k*.003,.007,.009,.011,.26,0,-.12,POLYMER,.66);
  // Index trigger finger reaching forward into trigger guard
  taperedFinger(b,[[-.035,-.044,-.064],[-.030,-.042,-.028],[-.014,-.043,-.006],[.001,-.044,-.001]],.0084,.0064,glove,LEATHER,.62);
  // Three fingers wrapping tightly around front of pistol grip
  for(let k=0;k<3;k++){
    const y=-.057-k*.0135,zOff=k*.003;
    taperedFinger(b,[[-.035,y,-.067+zOff],[-.029,y+.001,-.038+zOff],[-.006,y,-.025+zOff],[.013,y,-.034+zOff]],.0085-k*.0004,.0066-k*.0003,glove,LEATHER,.60);
  }
  // Sculpted right thumb gripping backstrap tang
  taperedFinger(b,[[-.033,-.046,-.080],[-.024,-.026,-.062],[-.004,-.028,-.044],[.012,-.035,-.055]],.0098,.0076,palm,LEATHER,.60);

  // LEFT SUPPORT HAND (+X, tactical C-clamp / angled grip on mid-handguard z=+0.121, wrist at .029, -.042, .100)
  q('pad',glove,.028,-.036,.112,.042,.058,.076,-.34,0,.16,LEATHER,.60);
  q('pad',palm,.018,-.034,.118,.028,.048,.062,-.34,0,.16,LEATHER,.62);
  // Hard carbon knuckle armor guard on back of support hand
  q('pad',armor,.044,-.041,.112,.014,.034,.052,-.34,0,.16,POLYMER,.66);
  for(let k=0;k<4;k++)q('pad',trim,.047,-.042,.092+k*.013,.007,.010,.010,-.34,0,.16,POLYMER,.68);
  // Four jointed fingers wrapping cleanly underneath angled foregrip & handguard
  for(let k=0;k<4;k++){
    const z=.087+k*.0165;
    taperedFinger(b,[[.037,-.046,z],[.014,-.054,z+.006],[-.017,-.041,z+.007],[-.027,-.017,z+.003]],.0088-k*.0004,.0068-k*.0003,glove,LEATHER,.62);
  }
  // Support thumb wrapped high onto left rail (tactical C-clamp grip)
  taperedFinger(b,[[.034,-.030,.092],[.035,-.006,.098],[.027,.014,.118],[.018,.022,.136]],.0098,.0076,palm,LEATHER,.62);

  return b.finish();
}

export function remoteKnife(builder,chest){
  const b=builder(chest,'Remote field knife and grip',.60),q=b.part;
  const dark=0x24282d,steel=0xbec6ce,edge=0xdfe5ea,glove=0x3c3732,armor=0x202429;
  // Sculpted tactical tanto handle + handguard + pommel
  q('pad',dark,-.045,-.085,-.082,.034,.042,.128,0,0,0,RUBBER,.60);
  q('box',0x6a6152,-.045,-.085,-.082,.036,.024,.078,0,0,0,POLYMER,.60);
  q('pad',dark,-.045,-.085,-.016,.042,.064,.014,0,0,0,METAL,.64);
  q('pad',steel,-.045,-.085,-.148,.032,.038,.016,0,0,0,METAL,.64);
  // Beveled tactical tanto blade + fuller groove + bright edge
  b.plate(steel,[[-.022,-.008],[.020,-.008],[.020,.008],[-.002,.008],[-.022,-.002]],.007,-.045,-.085,.088,0,Math.PI/2,0,METAL,.0,.70);
  q('box',edge,-.045,-.104,.082,.004,.006,.194,0,0,0,METAL,.74);
  q('box',dark,-.045,-.078,.062,.009,.008,.110,0,0,0,METAL,.66);
  // Armored right glove gripping the knife handle
  q('pad',glove,-.038,-.082,-.090,.052,.068,.068,.18,0,-.14,LEATHER,.58);
  q('pad',armor,-.058,-.078,-.084,.014,.044,.040,.18,0,-.14,POLYMER,.62);
  for(let k=0;k<4;k++){
    const z=-.060-k*.015;
    taperedFinger(b,[[-.054,-.080,z],[-.050,-.112,z],[-.028,-.114,z],[-.022,-.092,z]],.0085,.0066,glove,LEATHER,.58);
  }
  taperedFinger(b,[[-.050,-.060,-.098],[-.042,-.052,-.070],[-.026,-.062,-.052]],.0096,.0075,glove,LEATHER,.58);
  const knife=b.finish();
  knife.visible=false;
  return knife;
}

export function wristCuff(builder,lower,s,l2,pal,{remote=false}={}){
  // Keep exact group name 'Cuff turnback' required by test-character-detail.mjs.
  const cuff=builder(lower,'Cuff turnback',.56);
  const darkTrim=0x23282e,metal=0x8d97a2,lensTint=0x264858;
  // Sleek tailored tapered combat sleeve cuff gripping wrist cleanly into glove
  cuff.form(pal.shirt,[
    [-l2-.005,.038,.037],
    [-l2+.004,.044,.043],
    [-l2+.015,.049,.049],
    [-l2+.032,.052,.053],
    [-l2+.048,.053,.054],
  ],{sides:18,squareness:.86,sculpt:(x,y,z,a,f)=>[x,y+.002*Math.sin(a),z,1+.06*f]},CLOTH,.56);
  // Low-profile Velcro wrist closure cinch strap + pull tab
  cuff.form(darkTrim,[
    [-l2+.004,.046,.045],
    [-l2+.018,.050,.050],
  ],{sides:18,squareness:.86},WEBBING,.58);
  cuff.part('pad',pal.canvas,s*.044,-l2+.012,.012,.010,.014,.030,0,s*.25,0,WEBBING,.60);

  let offhand=null;
  if(s>0){
    if(remote)offhand=freeGlove(builder,lower,l2);
    // Tactical GPS wrist watch seated snugly on tailored cuff (rubber band, gunmetal bezel, smoked screen)
    cuff.form(0x202429,[[-l2+.010,.048,.048],[-l2+.024,.050,.050]],{sides:18,squareness:.88},RUBBER,.62);
    cuff.part('pad',0x22272d,.009,-l2+.017,.050,.027,.029,.010,0,.28,0,POLYMER,.66);
    cuff.part('pad',metal,.010,-l2+.017,.054,.023,.025,.006,0,.28,0,METAL,.68);
    cuff.part('box',lensTint,.011,-l2+.017,.0578,.017,.019,.003,0,.28,0,LENS,.72);
    cuff.part('box',pal.mark,.014,-l2+.022,.0592,.006,.004,.002,0,.28,0,WEBBING,.74);
    cuff.part('round',metal,.023,-l2+.020,.050,.004,.006,.004,0,0,Math.PI/2,METAL,.68);
    cuff.part('round',metal,.023,-l2+.013,.050,.004,.006,.004,0,0,Math.PI/2,METAL,.68);
  }
  cuff.finish();
  return offhand;
}
