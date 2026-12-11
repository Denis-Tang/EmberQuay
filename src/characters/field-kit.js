import * as THREE from 'three';
import {CLOTH,WEBBING,LEATHER,METAL,SKIN,RUBBER,LENS} from '../bot-geometry.js';
import {skinFace} from './tailoring.js';
const mix=(a,b,t)=>new THREE.Color(a).lerp(new THREE.Color(b),t).getHex();
const ell=(x)=>Math.exp(-x*x);
const clip=THREE.MathUtils.clamp;
// A woven strap follows the torso and has two selvages, not a rectangular slab.
function strap(b,knots,w,color,edge){
  const src=knots.map(k=>new THREE.Vector3(...k)),path=new THREE.CatmullRomCurve3(src);const xyz=[],idx=[],rim=[[],[]];
  for(let i=0;i<=18;i++){const t=i/18,p=path.getPoint(t),d=path.getTangent(t),dx=Math.sqrt(Math.max(.06,1-d.x*d.x));
    const u=new THREE.Vector3(1,0,0).addScaledVector(d,-d.x).multiplyScalar(w/(2*dx));
    for(const s of [-1,1]){const q=p.clone().addScaledVector(u,s);xyz.push(...q.toArray());if(i%3===0)rim[s<0?0:1].push(q.toArray());}
    if(i){const k=i*2;idx.push(k-2,k-1,k,k,k-1,k+1,k,k-1,k-2,k+1,k-1,k);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  // Front and back strips wrap over the shoulders. Do not average reversed faces together.
  const one=[];for(let i=0;i<idx.length;i+=12)one.push(...idx.slice(i,i+6));g.setIndex(one);g.computeVertexNormals();const solid=g.clone();solid.setIndex(one.slice().reverse());solid.computeVertexNormals();b.surface(g,color,WEBBING);b.surface(solid,color,WEBBING);
  for(const edgeLine of rim)b.piping(edge,edgeLine,.0018,WEBBING);
}
function bag(b,c,x,y,z,w,h,d,side=1){
  const seam=mix(c,0x201f19,.36),light=mix(c,0xc8bd9e,.17);
  const shift=(u,v,o,a,f)=>[x+u+side*.09*v,y+v,z+o,.97+.09*f];
  b.form(c,[[-.51*h,.38*w,.34*d],[-.46*h,.48*w,.46*d],[-.31*h,.50*w,.48*d],[-.07*h,.52*w,.54*d],[.20*h,.47*w,.48*d],[.39*h,.47*w,.46*d],[.49*h,.42*w,.35*d]],{sides:18,squareness:.45,folds:[[-h*.19,.28,.004,.014,.61,.025],[-h*.26,-.8,.004,.021,.71,-.018]],sculpt:shift});
  b.plate(light,[[-.48*w,.22*h],[-.5*w,-.055*h],[-.33*w,-.15*h],[.25*w,-.18*h],[.47*w,-.06*h],[.46*w,.21*h]],.005,x,y+.207*h,z+.51*d,.16,0,-side*.048,CLOTH,.7);
  b.piping(seam,[[x-.37*w,y+.14*h,z+.55*d],[x-.23*w,y+.088*h,z+.56*d],[x+.25*w,y+.07*h,z+.56*d],[x+.40*w,y+.14*h,z+.53*d]],.0016);
  b.part('pad',seam,x+.08*w,y+.035*h,z+.56*d,.014,.046,.008,.06,0,-side*.10,WEBBING);
}
export function fieldLoadout(builder,chest,waist,pal,i){
  const b=builder(chest,'Sewn field vest, shoulder slings and bellows pockets'),{canvas,shirt,mark}=pal,web=mix(canvas,0x39382f,.38),edge=mix(web,0xcebea2,.23);
  // Carrier ends above the belt. Its bottom can be seen lifting away from the shirt.
  b.form(canvas,[[.159,.161,.108,.025],[.172,.17,.114,.023],[.198,.168,.125,.021],[.247,.163,.133,.02],
    [.304,.17,.135,.02],[.355,.174,.137,.019],[.391,.163,.136,.018],[.429,.149,.129,.014],[.448,.131,.115,.016]],{
    sides:32,squareness:.80,sculpt:(x,y,z,a,f)=>[x,y-.068*Math.max(0,Math.abs(Math.sin(a))-.44)*clip((y-.28)/.14,0,1),z,1+.075*Math.cos(3*a+y*17)],
    folds:[[.213,1.58,.009,.018,1.04,.023],[.237,-1.66,.012,.024,.65,-.035],[.188,2.44,.008,.016,.75,.029]]});
  for(const s of [-1,1]){
    strap(b,[[s*.120,.305,.149],[s*.116,.395,.151],[s*.119,.478,.111],[s*.118,.547,.055],[s*.118,.564,-.006],[s*.124,.545,-.064],[s*.137,.462,-.114],[s*.128,.31,-.128]],.046,web,edge);
    for(let k=0;k<2;k++)b.piping(edge,[[s*.159,.238+k*.027,-.047],[s*.177,.231+k*.027,.020],[s*.164,.233+k*.027,.089]],.0045);
  }
  b.plate(mix(canvas,0x373426,.15),[[-.094,.018],[.088,.016],[.12,-.026],[.112,-.099],[-.101,-.099],[-.123,-.035]],.006,.002,.424,.163,-.11,0,.035,CLOTH,1.55);
  for(let k=0;k<3;k++)b.piping(web,[[-.084,.354+k*.021,.159],[-.037,.354+k*.021,.166],[.028,.353+k*.021,.168],[.082,.351+k*.021,.159]],.0035);
  const pocketCol=mix(canvas,0x696047,.25);
  for(let k=0;k<3;k++)bag(b,k===1?canvas:pocketCol,(k-1)*.085,.246+(k===2?.008:0),.146+(k===1?.012:0),.082,.128,.046,k%2?1:-1);
  const sx=i%2===0?1:-1;
  // One identifying cloth ticket, one dull metal buckle; no emissive team beacons.
  b.plate(mark,[[-.029,-.01],[.033,-.01],[.03,.01],[-.032,.011]],.002,sx*.073,.405,.158,-.16,sx*.26,-sx*.045,CLOTH,1);
  b.part('pad',0x6d7066,-sx*.116,.412,.145,.045,.027,.01,-.22,-sx*.24,0,METAL);
  b.part('box',web,-sx*.116,.414,.152,.033,.010,.005,-.22,-sx*.24,0,WEBBING);
  // Radio pouch and coiled lead stay on the non-aiming side.
  bag(b,web,sx*.150,.29,.080,.065,.139,.064,sx);
  b.part('pad',0x343733,sx*.151,.378,.082,.051,.044,.041,0,-sx*.1,.07,RUBBER);
  b.piping(0x373a32,[[sx*.162,.387,.08],[sx*.16,.431,.069],[sx*.164,.49,.052]],.0032,RUBBER);
  const back=builder(chest,'Canvas hydration sleeve, map roll and rear harness');
  const pack=builder(chest,'Folded map satchel');bag(pack,mix(canvas,shirt,.36),0,0,0,.215,.229,.072);const p=pack.finish();p.position.set(i%2?.053:.023,i%3===2?.234:.300,-.148);p.rotation.set(-.10,Math.PI,i%2?.18:-.10);p.scale.set(i%3===2?1.18:1,i%3===2?.69:1,1);
  for(const s of [-1,1]){
    back.piping(edge,[[s*.095,.426,-.095],[s*.124,.397,-.12],[s*.089,.33,-.156]],.0065);
    back.part('pad',web,s*.069,.251,-.166,.024,.115,.015,.11,Math.PI,-.12,WEBBING);
  }
  back.piping(web,[[-.039,.40,-.145],[-.028,.423,-.133],[.036,.421,-.133],[.052,.396,-.145]],.006);
  strap(back,[[-.112,.489,-.109],[-.084,.432,-.137],[-.043,.392,-.170],[.022,.334,-.192],[.085,.273,-.190],[.125,.220,-.167]],.025,web,edge);
  back.finish();const vest=b.finish();vest.scale.set(1.07,1,1.15);
  const w=builder(waist,'Woven duty belt and split utility pouch');
  w.form(web,[[.035,.174,.148,.012],[.041,.183,.15,.012],[.075,.183,.15,.012],[.080,.178,.147,.012]],{sides:24,squareness:.85},WEBBING);
  w.part('pad',0x77766a,.01,.058,.165,.067,.038,.017,0,0,.04,METAL);w.part('pad',0x47453c,.01,.058,.173,.049,.022,.008,0,0,.04,RUBBER);
  bag(w,web,-.159,.048,-.044,.067,.122,.074);const belt=w.finish();belt.scale.set(1.10,1,1.12);
}

export function headwear(builder,parent,pal,i){
  const b=builder(parent,'Exposed face, cloth headwear and ear anatomy');b.surface(skinFace(i),i%2?0xfff5e7:0xfff6e9,[.78,0,-1,-1-[2,1,0,0,1,2][i]]);
  const hat=pal.hat,worn=mix(hat,0xc0b39c,.20),shadow=mix(hat,0x29251d,.40),sclera=mix(pal.skin,0xa29d87,.41);
  for(const s of [-1,1]){
    b.part('soft',sclera,s*.0333,.1503,.1022,.030,.028,.032,0,0,0,SKIN);
    b.part('soft',0x484337,s*.0333,.1511,.1174,.0118,.012,.004,0,s*.14,0,LENS);
    b.part('soft',0x302d26,s*.0333,.1511,.1192,.006,.0068,.0018,0,s*.14,0,LENS);
  }
  if(i===1||i===4){ // Rib-knit watch cap with a real rolled welt and an off-axis crown.
    const rib=(x,y,z,a,f)=>{const r=.0022*Math.cos(a*34);return [x+Math.sin(a)*r+.017*(y-.177),y+.017*f,z+Math.cos(a)*r,1+.13*Math.cos(a*34)];};
    b.form(hat,[[.163,.083,.096,.024],[.167,.092,.105,.023],[.18,.094,.108,.022],[.204,.094,.107,.022],[.22,.089,.105,.021],[.24,.084,.098,.019],[.265,.072,.084,.012],[.283,.048,.059,.004],[.29,.015,.021,-.001]],{sides:80,sculpt:rib});
    b.form(worn,[[.164,.092,.106,.024],[.168,.097,.11,.023],[.193,.096,.109,.023],[.198,.092,.108,.023]],{sides:80,sculpt:rib});
  }else{
    const wide=i===3||i===5;const brim=(x,y,z,a,f)=>[x,y+.008*f-.005*Math.abs(Math.sin(a))+(wide?.005:0)*Math.cos(3*a+.8)-(!wide?.017:0)*clip((y-.198)/.065,0,1),z,1];
    const crown=wide?[[.174,.083,.101,.025],[.18,.095,.109,.026],[.21,.091,.105,.024],[.242,.086,.096,.02],[.261,.077,.083,.017],[.269,.051,.063,.017],[.273,.018,.025,.017]]:
      [[.177,.085,.101,.026],[.185,.095,.109,.026],[.208,.097,.11,.024],[.23,.097,.109,.021],[.249,.094,.105,.019],[.259,.084,.098,.017],[.262,.058,.076,.014],[.263,.018,.026,.014]];
    b.form(hat,crown,{sides:32,squareness:wide?.81:.75,sculpt:brim,folds:[[.235,1.54,.005,.012,.6,.009],[.229,-1.14,.005,.013,.79,-.014]]});
    b.form(shadow,[[.175,.092,.107,.024],[.182,.097,.112,.025],[.192,.097,.112,.025],[.197,.094,.109,.025]],{sides:32,sculpt:brim},WEBBING);
    if(wide){
      b.form(hat,[[.174,.094,.107,.025],[.164,.132,.144,.032],[.168,.136,.15,.032],[.176,.129,.145,.030],[.19,.092,.107,.025]],{sides:40,sculpt:brim});
      b.piping(shadow,[[-.084,.167,.013],[-.094,.119,.019],[-.074,.063,.046],[-.033,.043,.060]],.0025);
    }else{
      const bill=[[-.084,-.022],[-.092,.004],[-.081,.032],[-.052,.053],[-.012,.063],[.035,.06],[.068,.046],[.09,.019],[.088,-.022],[.041,-.047],[-.038,-.046]];
      // XY cut rotated onto XZ; bow makes the visor fall toward the temples.
      b.plate(hat,bill,.005,-.003,.196,.125,1.45,0,-.035,CLOTH,-1.5);
      // Painted thread follows the actual bill; there is no unsupported arch above the crown.
      b.plate(worn,[[-.018,.006],[.018,.006],[.012,-.003],[-.008,-.008],[-.018,-.004]],.002,-.008,.220,.135,-.14,-.07,-.03,WEBBING,1.8);
    }
  }
  if(i===0||i===2||i===5){ // One textile ear loop, with an unobstructed jawline on the other side.
    const s=i===2?-1:1;b.piping(0x51463b,[[s*.078,.159,.026],[s*.093,.146,.007],[s*.091,.124,.017],[s*.081,.117,.039],[s*.076,.103,.049]],.0028,LEATHER);
    b.part('soft',0x454137,s*.087,.14,.014,.010,.026,.019,0,0,0,RUBBER);
  }
  const group=b.finish();return group;
}

export function collar(builder,chest,pal,i){
  const b=builder(chest,'Open collar and folded neckerchief');const c=i%3===0?mix(pal.mark,0x594a39,.56):mix(pal.shirt,0x4e5046,.46);
  const scarf=(x,y,z,a,f)=>{const low=clip((.578-y)/.069,0,1),bias=Math.cos(a-.25);
    return [1.04*x+.004*Math.sin(a*2),y+.037-.063*Math.max(0,bias)**7*low+.018*Math.sin(a+.5),1.12*z+.026+.031*Math.max(0,f)*low,.94+.10*Math.cos(a*4+y*42)];};
  const weave=[.96,0,.98,-9];
  b.form(c,[[.509,.077,.078],[.513,.086,.085],[.519,.094,.094],[.525,.089,.088],[.531,.087,.084],[.537,.092,.090],[.543,.089,.085],[.549,.081,.079],[.555,.084,.083],[.562,.078,.077],[.568,.074,.074],[.578,.066,.065]],
    {sides:32,sculpt:scarf,folds:[[.525,0,.009,.006,1.84,.009],[.548,1.5,.008,.008,1.63,-.012],[.558,-.75,.009,.007,1.41,.010]]},weave);
  for(const s of [-1,1])b.plate(mix(pal.shirt,0x555248,.33),[[-.036,.033],[.032,.022],[.036,-.010],[-.012,-.044],[-.029,-.014]],.006,s*.084,.499,.097,-.50,-s*.7,-s*.47,CLOTH);
  b.finish();
}

export function sleevePocket(builder,upper,s,pal,i){
  const w=builder(upper,'Pleated sleeve pocket and stitched watch tab');
  bag(w,mix(pal.shirt,pal.canvas,.38),0,0,0,.081,.098,.021,s);
  w.plate(pal.mark,[[-.024,.007],[.023,.007],[.023,-.004],[-.018,-.009]],.0018,0,-.013,.012,.04,0,-s*.06,WEBBING);
  const pocket=w.finish();pocket.position.set(s*.067,-.112,.003);pocket.rotation.set(.06,s*1.48,.09*s);
}
// The bottom ring of the rendered sole is also the contact frame for the rig.
export const BOOT_SOLE_Y=-.076, BOOT_SOLE_CENTER=.040, BOOT_SOLE_HALF_LENGTH=.113;
export function bootsAndPockets(builder,thigh,foot,s,pal,i){
  const t=builder(thigh,'Pleated thigh patch pocket');const c=mix(pal.trouser,pal.canvas,.22);
  const pocket=builder(thigh,'Gusseted cargo pocket');bag(pocket,c,0,0,0,.116,.132,.046,s);const pk=pocket.finish();pk.position.set(s*.099,-.18,.004);pk.rotation.set(.095,s*1.46,s*.14);
  t.piping(mix(c,0xb3aa98,.18),[[s*.093,-.046,.035],[s*.103,-.104,.030],[s*.104,-.164,.027],[s*.087,-.276,.030]],.0019);t.finish();
  const f=builder(foot,'Leather field boot with stitched quarters and a lug sole');const leather=i%3===1?0x59503e:0x49473f,sole=0x302f29;
  f.form(sole,[[BOOT_SOLE_Y,.052,BOOT_SOLE_HALF_LENGTH,BOOT_SOLE_CENTER],[-.071,.059,.126,.041],[-.058,.060,.129,.042],[-.051,.060,.126,.041]],{sides:24,squareness:.70},RUBBER);
  f.form(leather,[[-.055,.059,.127,.043],[-.041,.062,.126,.043],[-.022,.061,.122,.04],[-.004,.059,.108,.032],[.018,.057,.091,.020],[.049,.055,.070,.008],[.078,.053,.066,.003],[.111,.057,.067,.004],[.141,.055,.064,.004]],{sides:22,squareness:.78,folds:[[.014,.3,.006,.012,1.14,.012],[.055,-1.23,.005,.013,1.03,-.006]]},LEATHER);
  for(let k=0;k<4;k++) {const y=.082-k*.019,z=.068+k*.014;f.piping(0x898574,[[-.029,y+.001,z],[.022,y-.014,z+.011]],.0025);f.piping(0x747369,[[.029,y,z],[-.022,y-.014,z+.011]],.0025);}
  f.piping(0x777467,[[-.057,-.02,.093],[-.044,-.011,.121],[0,-.005,.137],[.044,-.013,.119],[.055,-.02,.092]],.0019,LEATHER);
  for(const side of [-1,1])f.piping(0x716d60,[[side*.050,.062,-.017],[side*.054,.022,.009],[side*.058,-.003,.054],[side*.061,-.023,.074]],.002,LEATHER);
  f.finish();
}
