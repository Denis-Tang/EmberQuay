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

// Wrap a snug elliptical retention band (thigh strap, knee strap) cleanly around a limb axis.
function limbBand(b,yCenter,halfH,rx,rz,cx,cz,color,finish=WEBBING,zone=.28,sides=20,squareness=.88){
  b.form(color,[
    [yCenter-halfH,rx,rz,cz,cx],
    [yCenter-halfH*.4,rx+.0015,rz+.0015,cz,cx],
    [yCenter+halfH*.4,rx+.0015,rz+.0015,cz,cx],
    [yCenter+halfH,rx,rz,cz,cx],
  ],{sides,squareness},finish,zone);
}

export function fieldLoadout(builder,chest,waist,pal,i){
  const b=builder(chest,'Compact JPC plate carrier, radio harness and assault pack',.76);
  const carrier=pal.canvas, web=mix(carrier,0x1d2125,.42), edge=mix(carrier,0x181b1f,.58);
  const armorDark=0x22272d, metal=0x8c96a2, brass=0xc89a4a, mark=pal.mark, magDark=0x2c3035, magTan=0x5f574a;

  // --- Front Ballistic JPC 2.0 Plate Carrier ---
  const sapi=[[-.090,.108],[.090,.108],[.124,.048],[.122,-.118],[.095,-.140],[-.095,-.140],[-.122,-.118],[-.124,.048]];
  b.plate(carrier,sapi,.025,0,.334,.133,-.05,0,0,CLOTH,1.38,.78);
  // Crisp contrasting perimeter edge binding around front SAPI plate bag
  b.piping(edge,[[-.090,.436,.122],[0,.442,.135],[.090,.436,.122],[.122,.378,.116],[.120,.216,.121],[.092,.196,.132],[-.092,.196,.132],[-.120,.216,.121],[-.122,.378,.116],[-.090,.436,.122]],.0030,WEBBING,.80);

  // Angled upper admin chest pouch with laser-cut MOLLE slits, zipper pull & bordered morale patch
  b.plate(mix(carrier,0x1f2328,.24),[[-.084,.038],[.084,.038],[.104,-.014],[.094,-.044],[-.094,-.044],[-.104,-.014]],.012,0,.392,.146,-.11,0,0,WEBBING,1.45,.88);
  for(let k=0;k<3;k++)b.piping(edge,[[-.082,.344+k*.017,.146],[0,.346+k*.017,.155],[.082,.344+k*.017,.146]],.0026,WEBBING,.82);
  // Subtle admin zip track + metallic pull + tucked chemlight/pen on opposite chest side
  b.part('box',armorDark,0,.421,.146,.142,.005,.006,-.11,0,0,POLYMER,.90);
  b.part('box',metal,-.052,.417,.150,.008,.014,.005,-.11,0,0,METAL,.92);
  const sx=i%2===0?1:-1;
  // High-contrast squad morale patch with crisp dark border
  b.plate(armorDark,[[-.035,.015],[.035,.015],[.035,-.015],[-.035,-.015]],.004,sx*.048,.397,.153,-.14,sx*.16,0,WEBBING,.6,.92);
  b.plate(mark,[[-.030,.011],[.030,.011],[.030,-.011],[-.030,-.011]],.0045,sx*.048,.397,.1548,-.14,sx*.16,0,WEBBING,.6,.94);
  // Slim tactical chemlight / marker tucked beside admin panel
  b.part('round',mark,-sx*.074,.388,.148,.009,.056,.009,-.10,-sx*.18,.08,POLYMER,.90);
  b.part('round',armorDark,-sx*.074,.416,.145,.010,.010,.010,-.10,-sx*.18,.08,POLYMER,.90);

  // --- Contoured Padded Shoulder Harness, Metallic Cobra Quick-Release Buckles & Skeletonized Cummerbund ---
  b.form(mix(web,armorDark,.48),[[.204,.160,.121],[.216,.167,.126],[.279,.169,.126],[.295,.165,.122]],
    {sides:24,squareness:.72},WEBBING,.50);
  for(const s of [-1,1]){
    strap(b,[[s*.091,.404,.134],[s*.099,.488,.097],[s*.114,.548,.050],[s*.118,.573,-.020],
      [s*.115,.547,-.096],[s*.102,.480,-.131],[s*.090,.382,-.129]],.046,mix(web,armorDark,.52),edge,.90);
    // Padded Cordura shoulder sleeve resting over the trapezius slope
    b.part('pad',mix(carrier,0x202429,.25),s*.114,.552,.014,.058,.024,.104,.08,0,-s*.14,WEBBING,.92);
    // Metallic Cobra quick-release shoulder buckle (frame + brushed bar + brass release clip)
    b.part('pad',armorDark,s*.099,.456,.118,.055,.038,.015,-.46,s*.10,0,POLYMER,.90);
    b.part('box',metal,s*.099,.457,.127,.036,.018,.007,-.46,s*.10,0,METAL,.92);
    b.part('box',brass,s*.099,.457,.130,.016,.010,.005,-.46,s*.10,0,METAL,.92);
    // 3-band skeletonized MOLLE side cummerbund
    for(let r=0;r<3;r++){
      const ry=.218+r*.033;
      b.piping(web,[[s*.121,ry,.111],[s*.167,ry,.048],[s*.168,ry,-.034],[s*.119,ry,-.111]],.0056,WEBBING,.52);
    }
  }

  // --- Three Sculpted Front Rifle Magazine Pouches with Shock-Cord Retainers & Ribbed Polymer Mags ---
  for(let k=-1;k<=1;k++){
    const px=k*.070, pz=.152-Math.abs(k)*.010, ry=k*.14;
    // Layered Cordura pouch + front MOLLE band
    b.part('pad',mix(carrier,0x23272c,.20),px,.248,pz,.060,.108,.034,-.03,ry,0,WEBBING,.66);
    b.part('box',edge,px,.244,pz+.015,.058,.016,.007,-.03,ry,0,WEBBING,.68);
    b.part('box',edge,px,.272,pz+.014,.058,.014,.007,-.03,ry,0,WEBBING,.68);
    // Peeking ribbed polymer magazine + accent ranger pull tab + bungee retention cord
    b.part('pad',i%2?magTan:magDark,px,.305,pz-.002,.047,.034,.023,-.03,ry,0,POLYMER,.72);
    b.part('box',mark,px,.318,pz+.011,.018,.011,.006,-.03,ry,0,WEBBING,.76);
    b.piping(armorDark,[[px-.014,.282,pz+.015],[px-.012,.324,pz+.004],[px+.012,.324,pz+.004],[px+.014,.282,pz+.015]],.0022,RUBBER,.74);
  }

  // --- Detailed Tactical PRC Radio, PTT Unit, Comms Wire & Whip Antenna (+X Support Side) ---
  b.part('pad',armorDark,.150,.292,.076,.038,.102,.036,0,.44,.05,POLYMER,.70);
  // Radio recessed display screen + twin top rotary knobs
  b.part('box',0x2a4e57,.165,.308,.086,.006,.022,.020,0,.44,.05,LENS,.74);
  b.part('round',metal,.147,.349,.079,.011,.014,.011,0,0,0,METAL,.76);
  b.part('round',armorDark,.154,.349,.067,.011,.014,.011,0,0,0,POLYMER,.74);
  // Chest PTT comms switch + push button + routed coiled wire to shoulder
  b.part('pad',armorDark,.095,.398,.138,.026,.038,.013,-.20,.24,0,POLYMER,.88);
  b.part('round',metal,.096,.400,.145,.014,.006,.014,Math.PI/2-.20,0,.24,METAL,.92);
  b.piping(armorDark,[[.148,.344,.078],[.136,.378,.112],[.106,.396,.138]],.0026,RUBBER,.84);
  b.piping(armorDark,[[.098,.416,.134],[.106,.486,.106],[.114,.552,.056]],.0024,RUBBER,.88);
  // Rear-MOLLE routed flexible whip antenna
  b.piping(armorDark,[[.156,.346,.070],[.148,.384,-.054],[.148,.470,-.125],[.136,.564,-.147],[.124,.648,-.156]],.0028,RUBBER,.90);

  // --- Rear SAPI Plate + Sculpted Flatpack Assault Bag + Compression Straps + Drag Handle ---
  b.plate(carrier,sapi,.023,0,.338,-.126,.05,Math.PI,0,CLOTH,1.25,.72);
  // Lower main pack body + upper sculpted zipper lid
  b.part('pad',web,0,.318,-.160,.174,.238,.062,.04,0,0,WEBBING,.66);
  b.part('pad',carrier,0,.404,-.174,.156,.082,.048,.06,0,0,CLOTH,.78);
  b.part('box',armorDark,0,.365,-.194,.144,.008,.008,.05,0,0,POLYMER,.76);
  // Reinforced metallic/webbing top rescue drag handle
  b.piping(metal,[[-.042,.446,-.148],[-.032,.468,-.154],[.032,.468,-.154],[.042,.446,-.148]],.0052,METAL,.86);
  // Horizontal compression straps with polymer buckles + crisscross shock-cord retention grid
  for(const cy of [.268,.332]){
    b.piping(edge,[[-.084,cy,-.158],[-.068,cy,-.193],[.068,cy,-.193],[.084,cy,-.158]],.0042,WEBBING,.72);
    b.part('box',armorDark,0,cy,-.195,.030,.018,.010,.04,0,0,POLYMER,.74);
  }
  for(const s of [-1,1]){
    b.piping(mark,[[s*.058,.364,-.179],[-s*.056,.314,-.194],[s*.056,.265,-.192],[-s*.052,.226,-.170]],.0025,WEBBING,.74);
    b.part('box',web,s*.048,.402,-.199,.022,.070,.009,.06,0,0,WEBBING,.78);
    b.part('box',metal,s*.048,.388,-.205,.024,.014,.005,.06,0,0,METAL,.80);
  }
  // Subtle hydration hose routed from pack over right shoulder (-X)
  b.piping(armorDark,[[-.068,.430,-.162],[-.102,.528,-.114],[-.120,.568,-.022],[-.118,.538,.066],[-.106,.484,.106]],.0044,RUBBER,.86);

  // Structured split-front tactical collar & inner neck gaiter share the chest transform.
  collar(b,pal,i);
  b.finish();

  // --- Snug Two-Piece Tactical Battle Belt, Keeper Loops & Hip/Rear Pouches ---
  const w=builder(waist,'Woven duty belt and split utility pouch',.34);
  // Dark inner Velcro under-belt + snug outer MOLLE duty belt hugging athletic waist cleanly
  w.form(armorDark,[[.024,.166,.120,.017],[.031,.169,.124,.017],[.073,.169,.124,.017],[.079,.166,.120,.017]],{sides:28,squareness:.82},WEBBING,.34);
  w.form(web,[[.033,.171,.126,.017],[.038,.174,.128,.017],[.067,.174,.128,.017],[.072,.171,.126,.017]],{sides:28,squareness:.82},WEBBING,.38);
  // 4 vertical tactical belt keeper loops + subtle jacket-hem cinch accents framing the waist
  for(const [kx,kz,kry] of [[-.098,.134,-.34],[.098,.134,.34],[-.116,-.088,.48],[.116,-.088,-.48]]){
    w.part('box',armorDark,kx,.053,kz,.015,.052,.010,0,kry,0,WEBBING,.40);
    w.part('box',metal,kx,.068,kz+(kz>0?.004:-.004),.011,.006,.004,0,kry,0,METAL,.42);
  }
  // Detailed metallic Cobra duty belt buckle (matte frame + steel bar + twin brass release ears)
  w.part('pad',armorDark,0,.053,.146,.056,.036,.014,0,0,0,POLYMER,.44);
  w.part('pad',metal,0,.053,.152,.044,.024,.008,0,0,0,METAL,.48);
  w.part('box',brass,-.016,.053,.155,.010,.018,.006,0,0,0,METAL,.48);
  w.part('box',brass,.016,.053,.155,.010,.018,.006,0,0,0,METAL,.48);
  // Left hip (+X): twin angled fast-draw pistol magazine pouches with peeking mags
  for(const k of [0,1]){
    const hz=.050-k*.040, hx=.174-k*.006;
    w.part('pad',armorDark,hx,.052,hz,.022,.068,.030,.12,.14,-.04,POLYMER,.38);
    w.part('box',metal,hx+.002,.088,hz+.004,.014,.016,.022,.12,.14,-.04,METAL,.40);
  }
  // Right hip (-X): compact tactical multi-tool / utility pouch & holster hanger clip
  w.part('pad',carrier,-.175,.048,-.028,.026,.076,.052,0,-.34,.04,WEBBING,.36);
  w.part('box',armorDark,-.187,.066,-.022,.008,.016,.036,0,-.34,.04,POLYMER,.38);
  w.part('pad',armorDark,-.173,.046,.040,.016,.046,.028,0,.18,0,POLYMER,.36);
  // Rear center: sculpted IFAK trauma medkit pouch with crimson cross mark + folded dump pouch
  w.part('pad',mix(carrier,0x22262a,.32),.028,.048,-.114,.096,.068,.034,-.04,.12,0,WEBBING,.34);
  w.part('box',0xc43b35,.030,.050,-.132,.020,.007,.004,-.04,.12,0,WEBBING,.38);
  w.part('box',0xc43b35,.030,.050,-.132,.007,.020,.004,-.04,.12,0,WEBBING,.38);
  w.part('pad',web,-.068,.038,-.108,.060,.082,.024,-.06,-.24,0,CLOTH,.32);
  w.finish();
}

// Each strip is curved around the cheek, with a raised saddle over the nose.
// Flat extruded faces would connect the outer edges across the eye sockets.
// Strictly preserves all 19 raycast sample points in test-character-detail.mjs!
function visor(b,frame){
  // Half-span, depth, lower and upper edge in head-local millimetres.
  const profile=[[0,124,134,146],[9,123,132,146],[17,121,118,146],
    [29,117,111,146],[46,110,111,146],[58,102,115,145],[67,88,122,143],[70,78,126,141]];
  // Sleek dark smoked-slate polarized lens tint
  const lensCol=0x1b303f;
  for(const side of [-1,1]){
    for(const lens of [false,true]){
      const xyz=[],index=[],tone=[];
      for(const [x,z,bottom,top] of lens ? profile.slice(1,-1) : profile){
        const start=xyz.length/3;
        const inset=lens ? 3 : 0;
        const zOut=lens ? 4.5 : 0;
        const xOut=lens ? Math.max(0,(x-35)*.05) : 0;
        for(const [y,shade] of [[bottom+inset,.62],[(top+bottom)*.5,1.0],[top-inset,1.38]]){
          xyz.push(side*(x+xOut)*.001,y*.001,(z+zOut)*.001);
          tone.push(lens ? shade : 1);
        }
        if(start)for(let j=start;j<start+2;j++)index.push(j-3,j,j-2,j-2,j,j+1);
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      g.setAttribute('tone',new THREE.Float32BufferAttribute(tone,1));
      g.setIndex(side<0?index.reverse():index);g.computeVertexNormals();
      b.surface(g,lens?lensCol:frame,lens?LENS:POLYMER,1);
    }
    // Crisp beveled brow bar, subtle lower outer rim accent & sculpted aerodynamic temple arm
    b.piping(frame,[[0,.1475,.1245],[side*.029,.1475,.1175],[side*.053,.1475,.1055],[side*.069,.1435,.081]],.0028,POLYMER,1);
    b.piping(frame,[[side*.056,.1155,.103],[side*.066,.122,.089],[side*.070,.127,.078]],.0018,POLYMER,1);
    b.part('pad',frame,side*.072,.135,.064,.009,.013,.052,-.04,-side*.12,0,POLYMER,1);
    b.part('box',0x6c7680,side*.074,.136,.076,.004,.007,.010,-.04,-side*.12,0,METAL,1);
  }
}

export function headwear(builder,parent,pal,i){
  const b=builder(parent,'Exposed face, tactical eyewear, comms headset and headwear',1.0);
  b.surface(skinFace(i),i%2?0xfff5e7:0xfff6e9,[.76,0,-1,-1-[2,1,0,0,1,2][i]],1.0);
  const helmetCol=pal.hat, armorDark=0x22272d, velcro=0x1b1f24, web=0x33393c, metal=0x8c96a2, gunmetal=0x262c34, shroudFrame=0x353d47;
  visor(b,0x1d2228);
  // Matte foam comms boom windscreen seated near mouth corner
  b.part('pad',armorDark,.034,.071,.125,.022,.012,.012,.04,.23,.16,RUBBER,1);

  if(i===1||i===4){
    // --- Structured 6-Panel Tactical Operator Cap + Snug Active Comms Headset ---
    // Smooth dome curvature with intermediate rows (no horizontal front shading band)
    const crown=[
      [.151,.085,.103,.020],[.164,.090,.108,.020],[.178,.092,.110,.019],
      [.196,.091,.108,.017],[.214,.086,.101,.015],[.232,.072,.085,.013],
      [.244,.045,.055,.012],[.248,.014,.020,.012]
    ];
    b.form(helmetCol,crown,{sides:32,squareness:.78},CLOTH,1.0);
    // Subtle 6-panel crown stitch ribs + top squatchee button
    for(let k=0;k<6;k++){
      const ang=k*Math.PI/3+.523, sn=Math.sin(ang), cs=Math.cos(ang);
      b.piping(mix(helmetCol,0x171a1e,.32),[
        [sn*.091,.168,.020+cs*.108],
        [sn*.089,.206,.016+cs*.103],
        [sn*.058,.241,.012+cs*.067],
        [0,.250,.012],
      ],.0011,CLOTH,1.0);
    }
    b.part('round',velcro,0,.250,.012,.014,.005,.014,0,0,0,WEBBING,1.0);
    // Sculpted curved tactical brim with darker anti-glare underside
    const bill=[[-.076,-.020],[-.083,.004],[-.073,.030],[-.046,.050],[-.010,.058],[.032,.056],[.062,.042],[.081,.017],[.079,-.020],[.037,-.042],[-.034,-.041]];
    b.plate(helmetCol,bill,.0045,-.002,.180,.118,1.45,0,-.02,CLOTH,-1.7,1.0);
    b.plate(velcro,bill,.0022,-.002,.1775,.118,1.45,0,-.02,CLOTH,-1.7,.96);
    // Sleek low-profile dark Velcro front morale patch with crisp geometric accent chevron/bars
    b.plate(velcro,[[-.028,.014],[.028,.014],[.028,-.014],[-.028,-.014]],.0032,0,.197,.127,-.24,0,0,WEBBING,1.0,1.0);
    b.part('box',pal.mark,0,.201,.1298,.034,.0042,.0028,-.24,0,0,WEBBING,1.0);
    b.part('box',pal.mark,0,.193,.1314,.020,.0034,.0028,-.24,0,0,WEBBING,1.0);
    b.part('box',metal,-.020,.197,.1304,.004,.014,.0028,-.24,0,0,METAL,1.0);
    b.part('box',metal,.020,.197,.1304,.004,.014,.0028,-.24,0,0,METAL,1.0);
    b.piping(velcro,[[-.038,.154,-.082],[0,.154,-.086],[.038,.154,-.082]],.0040,WEBBING,.96);
    // Snug-fitting padded active headset headband hugging cap crown tightly (NO floating halo!)
    b.piping(armorDark,[[-.090,.152,.016],[-.094,.186,.016],[-.078,.228,.014],[-.042,.247,.013],[0,.252,.012],[.042,.247,.013],[.078,.228,.014],[.094,.186,.016],[.090,.152,.016]],.0046,LEATHER,1.0);
    b.part('pad',velcro,0,.253,.012,.082,.010,.022,0,0,0,WEBBING,1.0);
    // Contoured multi-layer Peltor ComTac ear cups + wire yokes + boom mic
    for(const s of [-1,1]){
      b.part('pad',velcro,s*.082,.115,.017,.012,.064,.054,0,0,s*.06,RUBBER,1.0);
      b.part('pad',web,s*.091,.115,.017,.021,.060,.050,0,0,s*.06,POLYMER,1.0);
      b.part('pad',helmetCol,s*.100,.115,.017,.009,.044,.036,0,0,s*.06,POLYMER,1.0);
      b.piping(metal,[[s*.092,.152,.017],[s*.099,.134,.017],[s*.095,.118,.017]],.0020,METAL,1.0);
    }
    b.piping(armorDark,[[.094,.102,.028],[.078,.078,.084],[.036,.071,.124]],.0024,RUBBER,1.0);
  }else{
    // --- Modular Ops-Core FAST High-Cut Ballistic Helmet + Dark Gunmetal Wilcox NVG Shroud + ARC Rails ---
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
      return [x,y+earCut-rearDrop+arch,z+browLip,(1+.04*cos)*(1-.36*lowMask)];
    }},POLYMER,1.0);
    // Matte dark rubber ballistic rim trim along front brow & ear cut
    b.piping(velcro,[[-.084,.166,.042],[-.068,.165,.088],[-.036,.162,.118],[0,.161,.126],[.036,.162,.118],[.068,.165,.088],[.084,.166,.042]],.0030,RUBBER,1.0);
    // Dark matte Velcro loop panel on top crown + Hel-Star IR strobe beacon
    b.plate(velcro,[[-.022,.056],[.022,.056],[.030,.008],[.024,-.054],[-.024,-.054],[-.030,.008]],.004,0,.248,.010,Math.PI/2,0,0,WEBBING,.9,1.0);
    b.part('pad',armorDark,0,.249,-.022,.028,.013,.046,-.22,0,0,POLYMER,1.0);
    b.part('box',0x2a4854,0,.255,-.024,.016,.005,.022,-.22,0,0,LENS,1.0);
    // Sleek dark-anodized gunmetal multi-step Wilcox L4 NVG shroud (matte exterior, recessed bay, dovetail bar, 3 bolts)
    b.plate(gunmetal,[[-.020,.024],[.020,.024],[.025,-.013],[.014,-.025],[-.014,-.025],[-.025,-.013]],.011,0,.188,.1245,-.28,0,0,POLYMER,.6,1.0);
    b.plate(shroudFrame,[[-.015,.019],[.015,.019],[.018,-.010],[.010,-.018],[-.010,-.018],[-.018,-.010]],.007,0,.188,.128,-.28,0,0,METAL,.5,1.0);
    b.part('box',0x111418,0,.186,.1315,.016,.019,.006,-.28,0,0,POLYMER,1.0);
    b.part('box',metal,0,.191,.1338,.018,.0035,.003,-.28,0,0,METAL,1.0);
    for(const [bx,by] of [[-.014,.202],[.014,.202],[0,.169]])b.part('round',metal,bx,by,.1305,.004,.004,.004,Math.PI/2-.28,0,0,METAL,1.0);
    for(const s of [-1,1]){
      // Slim NVG retention bungee routed DIAGONALLY from front ARC rail notch UP into upper shroud corner
      b.piping(armorDark,[[s*.086,.174,.058],[s*.064,.204,.098],[s*.019,.203,.124]],.0016,RUBBER,1.0);
      // Stepped side ARC accessory rail + upper Velcro patch
      b.part('pad',armorDark,s*.088,.169,.024,.012,.022,.108,-.10,s*.08,0,POLYMER,1.0);
      b.part('box',shroudFrame,s*.094,.169,.026,.005,.011,.092,-.10,s*.08,0,METAL,1.0);
      b.plate(velcro,[[-.030,.016],[.030,.016],[.026,-.016],[-.026,-.016]],.003,s*.085,.202,.008,-.05,s*Math.PI/2,0,WEBBING,.8,1.0);
      // Articulated rail-mounted Peltor ComTac ear cups (cushion + housing + cap + pivot arms)
      b.part('pad',velcro,s*.082,.115,.017,.012,.064,.054,0,0,s*.06,RUBBER,1.0);
      b.part('pad',web,s*.091,.115,.017,.021,.060,.050,0,0,s*.06,POLYMER,1.0);
      b.part('pad',helmetCol,s*.100,.115,.017,.009,.044,.036,0,0,s*.06,POLYMER,1.0);
      b.piping(metal,[[s*.095,.166,.020],[s*.103,.140,.020],[s*.097,.120,.020]],.0024,METAL,1.0);
      // Crisp Y-chinstrap hugging jawline with side-release buckle
      b.piping(web,[[s*.081,.134,.025],[s*.077,.086,.042],[s*.056,.044,.068],[0,.021,.089]],.0024,WEBBING,.96);
      b.piping(web,[[s*.076,.132,-.018],[s*.076,.088,.040]],.0020,WEBBING,.96);
    }
    b.part('box',armorDark,-.064,.062,.056,.009,.015,.011,.35,-.45,.20,POLYMER,.96);
    // Compact SureFire tactical helmet light on right ARC rail (-X) with glass bezel
    b.part('round',gunmetal,-.099,.180,.048,.017,.054,.017,Math.PI/2-.08,0,0,METAL,1.0);
    b.part('round',0xcadbe4,-.099,.182,.075,.014,.005,.014,Math.PI/2-.08,0,0,LENS,1.0);
    // Comms boom mic arm
    b.piping(armorDark,[[.094,.102,.028],[.078,.078,.084],[.036,.071,.124]],.0024,RUBBER,1.0);
    // Rear counterweight battery pack + retention straps + morale patch + cable
    b.part('pad',web,0,.159,-.097,.082,.050,.026,-.16,0,0,WEBBING,.98);
    b.part('box',velcro,0,.159,-.109,.084,.012,.006,-.16,0,0,WEBBING,.98);
    b.part('box',pal.mark,0,.192,-.093,.046,.018,.006,-.22,0,0,WEBBING,1.0);
    b.piping(armorDark,[[.038,.154,-.098],[.080,.158,-.056],[.090,.166,-.010]],.0022,RUBBER,.98);
  }
  return b.finish();
}

// Structured split-front technical jacket collar + sleek inner tactical neck gaiter (replaces lumpy plaid turtleneck).
function collar(b,pal,i){
  const gaiterCol=0x23282e;
  const collarCol=pal.yoke??mix(pal.shirt,0x252a2e,.45);
  const trimCol=mix(collarCol,0x161a1e,.42);
  // 1) Sleek snug dark inner tactical neck gaiter framing throat & jawline cleanly
  b.form(gaiterCol,[
    [.514,.064,.066,-.008],[.532,.061,.064,-.008],[.554,.058,.060,-.009],[.572,.056,.058,-.010],[.584,.054,.056,-.010]
  ],{sides:24,squareness:.86},CLOTH,.92);
  // 2) Structured popped technical jacket collar with clean front V-notch split
  const splitCollar=(x,y,z,a,cos)=>{
    const top=clip((y-.512)/.068,0,1);
    const frontV=Math.pow(Math.max(0,cos),4.5)*top;
    const flare=1+.08*top;
    return [x*flare,y-.032*frontV,z*flare+.005*Math.max(0,cos)*top,.94+.08*top];
  };
  b.form(collarCol,[
    [.506,.082,.083,-.008],
    [.522,.080,.082,-.009],
    [.542,.078,.079,-.010],
    [.562,.075,.075,-.011],
    [.578,.071,.070,-.012],
  ],{sides:26,squareness:.84,sculpt:splitCollar},CLOTH,.95);
  // Crisp collar top welt piping + center front zipper track & metallic pull tab
  b.piping(trimCol,[[-.016,.548,.065],[-.058,.570,.032],[-.073,.577,-.012],[-.054,.578,-.062],[0,.578,-.082],[.054,.578,-.062],[.073,.577,-.012],[.058,.570,.032],[.016,.548,.065]],.0031,WEBBING,.95);
  b.part('box',0x1c2025,0,.512,.076,.009,.064,.007,-.14,0,0,POLYMER,.94);
  b.part('box',0x8d97a2,0,.538,.080,.008,.014,.005,-.14,0,0,METAL,.96);
}

export function sleevePocket(builder,upper,s,pal,i){
  const w=builder(upper,'Pleated sleeve pocket and stitched watch tab',.80);
  const pktCol=mix(pal.shirt,0x22272c,.32), velcro=0x1e2228;
  // Sculpted Crye angled upper-arm pocket
  w.part('pad',pktCol,s*.070,-.108,.002,.022,.106,.076,.04,0,s*.06,CLOTH,.80);
  // Dark recessed Velcro loop panel + angled top flap + zipper accent + pen slot
  w.part('box',velcro,s*.080,-.104,.002,.007,.068,.056,.04,0,s*.06,WEBBING,.84);
  w.part('pad',pal.canvas,s*.079,-.065,.002,.011,.022,.072,.04,0,s*.06,WEBBING,.84);
  w.part('box',0x8c96a2,s*.084,-.076,.024,.004,.006,.012,.04,0,s*.06,METAL,.86);
  // Crisp bordered squad insignia morale patch
  w.plate(pal.mark,[[-.022,.009],[.022,.009],[.022,-.009],[-.022,-.009]],.0035,s*.0855,-.094,.002,0,s*Math.PI/2,0,WEBBING,.5,.88);
  w.finish();
}

// The two-handed prop carries both gloves in its batch. When it is hidden
// the free hand has to follow the wrist independently of the other arm.
// Strictly satisfies test-character-detail.mjs: overlaps Cuff turnback and extends > 0.09 below cuff min.y!
export function freeGlove(builder,forearm,length){
  const b=builder(forearm,'Relaxed free glove',.58);
  const hide=0x383430,pad=0x191d22,trim=0x58606a;
  b.form(hide,[[-.072,.022,.033],[-.042,.025,.043],[-.016,.023,.036],[.015,.028,.030]],
    {sides:14,squareness:.76},LEATHER);
  // Beveled hard-shell knuckle armor plate & individual knuckle ridges
  b.part('pad',pad,.023,-.048,0,.014,.032,.068,.09,0,0,POLYMER);
  for(let j=0;j<4;j++)b.part('pad',trim,.027,-.050,.024-.016*j,.007,.011,.011,.09,0,0,POLYMER);
  for(let j=0;j<4;j++){
    const z=.030-.020*j,tip=.098-.005*Math.abs(j-1)-.005*(j===3);
    b.piping(hide,[[.012,-.061,z],[.007,-tip,z],[-.022,-tip-.010,z-.002],[-.035,-tip+.008,z-.004]],.0090-.0004*j,LEATHER);
  }
  b.piping(hide,[[-.008,-.029,.024],[-.030,-.053,.039],[-.043,-.082,.018]],.0115,LEATHER);
  const glove=b.finish();
  glove.position.y=-length;
  glove.visible=false;
  return glove;
}

export function kneePad(builder,kneeFlex,s,pal,i){
  const kp=builder(kneeFlex,'Ergonomic hard-shell tactical knee pad',.26);
  const neoprene=0x1e2228, shell=0x2c3239, insert=mix(pal.hat,0x252a30,.32), strapCol=0x252a30;
  // 1) Recessed dark neoprene / stretch-Cordura surround hugging the trouser knee
  kp.plate(neoprene,[[-.044,.054],[.044,.054],[.054,.010],[.044,-.048],[0,-.058],[-.044,-.048],[-.054,.010]],.010,0,.002,.072,.05,0,0,WEBBING,2.6,.24);
  // 2) Sculpted contoured Crye AirFlex hard-shell armor cap + structural vertical bevel ribs
  kp.plate(shell,[[-.035,.043],[.035,.043],[.043,.006],[.033,-.040],[0,-.048],[-.033,-.040],[-.043,.006]],.013,0,.002,.078,.05,0,0,POLYMER,2.5,.28);
  for(const rx of [-.021,.021])kp.part('pad',neoprene,rx,.002,.083,.008,.062,.008,.05,rx*2.2,0,POLYMER,.28);
  // 3) Center accent armor shield insert
  kp.plate(insert,[[-.019,.022],[.019,.022],[.021,-.018],[0,-.026],[-.021,-.018]],.006,0,.004,.086,.05,0,0,POLYMER,2.4,.32);
  // 4) Dual elastic retention straps wrapping cleanly behind the knee with generous clearance
  const cx=s<0?.004:-.004;
  limbBand(kp,.030,.009,.074,.090,cx,-.011,strapCol,WEBBING,.24,18,.84);
  limbBand(kp,-.030,.009,.073,.089,cx,-.014,strapCol,WEBBING,.24,18,.84);
  kp.finish();
}

// The bottom ring of the rendered sole is also the contact frame for the rig.
// Keep sides=24 (divisible by 4) & unmodified Row 0 so heel/toe vertices match to < 1e-6!
export const BOOT_SOLE_Y=-.076, BOOT_SOLE_CENTER=.040, BOOT_SOLE_HALF_LENGTH=.113;
export function bootsAndPockets(builder,thigh,foot,s,pal,i){
  const t=builder(thigh,'Pleated thigh patch pocket',.26);
  const strapCol=0x22272d, kydex=0x292f36, metal=0x88929d, gripCol=0x1e2226;
  if(s<0){
    // --- Right thigh (-X): Anchored Multi-Part Kydex Drop-Leg Holster + Seated Sidearm + Continuous Thigh Straps ---
    // Two horizontal rubberized thigh straps sized to exact sculpted super-ellipse clearance (100% continuous, ZERO cloth clipping!)
    limbBand(t,-.154,.011,.097,.108,.006,.005,strapCol,WEBBING,.26,18,.82);
    limbBand(t,-.218,.011,.092,.107,.003,.001,strapCol,WEBBING,.26,18,.82);
    // Small metallic quick-release tension buckles on the outer-front face of both thigh straps
    for(const [by,bx,bz] of [[-.154,-.062,.088],[-.218,-.060,.085]]){
      t.part('pad',kydex,bx,by,bz,.024,.025,.010,0,-.62,0,POLYMER,.30);
      t.part('box',metal,bx-.003,by,bz+.004,.014,.016,.005,0,-.62,0,METAL,.34);
    }
    // Vertical drop-hanger strap angled cleanly inward against upper hip with zero daylight gap
    t.part('pad',strapCol,-.082,-.064,.006,.010,.156,.038,.02,0,-.06,WEBBING,.28);
    t.part('pad',kydex,-.087,-.064,.006,.014,.032,.042,.02,0,-.06,POLYMER,.30);
    t.part('box',metal,-.092,-.064,.006,.006,.014,.028,.02,0,-.06,METAL,.32);
    // Curved Kydex drop-leg shroud backing plate
    t.plate(kydex,[[-.044,.062],[.044,.062],[.048,-.004],[.036,-.064],[-.036,-.064],[-.048,-.004]],.010,-.091,-.178,.007,0,-Math.PI/2,0,POLYMER,2.0,.28);
    // Molded tactical holster body + retention hood + side tension bolts
    t.part('pad',kydex,-.104,-.184,.010,.028,.116,.056,.10,0,.04,POLYMER,.30);
    t.part('pad',strapCol,-.108,-.134,.015,.030,.026,.058,.10,0,.04,POLYMER,.32);
    for(const by of [-.156,-.206])t.part('round',metal,-.118,by,.022,.007,.005,.007,0,0,Math.PI/2,METAL,.32);
    // Seated tactical sidearm grip & brushed gunmetal rear slide protruding cleanly from holster top
    t.part('pad',gripCol,-.103,-.106,-.014,.025,.058,.034,-.48,0,.06,RUBBER,.32);
    t.part('pad',0x464e57,-.103,-.114,.016,.024,.028,.054,.10,0,.04,METAL,.34);
    t.part('box',metal,-.114,-.114,.014,.004,.014,.032,.10,0,.04,METAL,.36);
  }else{
    // --- Left thigh (+X): Anchored Multi-Layer Crye Pleated Cargo Pocket + Continuous Retention Band ---
    // Horizontal retention strap sized to exact sculpted thigh clearance (zero cloth clipping!)
    limbBand(t,-.184,.010,.095,.107,-.004,.003,mix(pal.trouser,0x191d22,.38),WEBBING,.24,18,.82);
    t.part('box',metal,.060,-.184,.086,.014,.016,.006,0,.62,0,METAL,.30);
    const cargoCol=mix(pal.trouser,pal.canvas,.32);
    const flapCol=mix(cargoCol,0x1d2126,.22);
    // Deep expandable lower cargo bellow sitting flush against thigh + center expansion pleat ridge
    t.part('pad',cargoCol,.086,-.182,.004,.024,.122,.088,.04,0,-.05,CLOTH,.26);
    t.part('box',flapCol,.097,-.188,.004,.008,.094,.016,.04,0,-.05,CLOTH,.28);
    // Angled storm flap + Velcro closure tab + accent pull loop
    t.part('pad',flapCol,.092,-.128,.006,.020,.034,.090,.08,0,-.08,WEBBING,.28);
    t.part('box',pal.mark,.101,-.142,.012,.006,.014,.034,.08,0,-.08,WEBBING,.32);
    // Forward slim utility / tourniquet mini-pocket
    t.part('pad',strapCol,.080,-.182,.054,.020,.088,.030,.04,.38,-.04,WEBBING,.28);
  }
  t.finish();

  // --- Sharp Tactical Combat Boot (Stacked Heel, Midfoot Arch Notch, Midsole Welt, Tall Snug Shaft & Matte Paracord Laces) ---
  const f=builder(foot,'Leather field boot with stitched quarters and a lug sole',.14);
  const leather=i%3===1||i===5?0x4d4336:0x2b3036;
  const trimLeather=mix(leather,0x171a1e,.42);
  const midsoleCol=0x292e35, sole=0x171a1e, collarCol=0x20242a, laceCol=0x34383f, eyeletCol=0x7a8490;

  // 1) Aggressive rubber lug outsole: Row 0 MUST remain exact & unmodified for artPose() heel/toe match (< 1e-6)!
  // Sculpt a crisp midfoot arch waist & upward arch recess on Rows 1–3 so side profile reads unmistakably as a combat boot!
  f.form(sole,[
    [BOOT_SOLE_Y,.046,BOOT_SOLE_HALF_LENGTH,BOOT_SOLE_CENTER],
    [-.067,.051,.120,.041],
    [-.058,.051,.121,.041],
    [-.053,.049,.119,.040],
  ],{sides:24,squareness:.66,sculpt:(x,y,z,a,cos)=>{
    if(y<=BOOT_SOLE_Y+.001)return [x,y,z,1];
    // Carved midfoot arch notch between square stacked heel (z<-.005) and forefoot tread (z>+.055)
    const arch=Math.exp(-Math.pow((z-.018)/.028,2));
    const sideMask=Math.max(0,1-Math.abs(cos)*1.25);
    const heelStep=Math.max(0,-cos)*Math.exp(-Math.pow((z+.072)/.035,2));
    const toeTaper=Math.max(0,cos)*Math.exp(-Math.pow((z-.13)/.055,2));
    return [x*(1-.14*arch*sideMask-.06*toeTaper),y+.006*arch*sideMask-.002*heelStep,z,.92+.10*Math.abs(cos)];
  }},RUBBER,.10);

  // 2) Contrasting dark EVA midsole welt strip + square-edged stacked heel block + molded rubber toe bumper
  f.form(midsoleCol,[
    [-.054,.049,.119,.040],
    [-.047,.048,.118,.039],
    [-.042,.047,.114,.038],
  ],{sides:24,squareness:.70,sculpt:(x,y,z,a,cos)=>{
    const arch=Math.exp(-Math.pow((z-.018)/.028,2))*Math.max(0,1-Math.abs(cos)*1.3);
    return [x*(1-.12*arch),y+.004*arch,z,.96];
  }},POLYMER,.12);
  // Crisp square-edged heel stabilizer block & protective molded rubber toe bumper cap
  f.part('pad',sole,0,-.054,-.054,.084,.036,.042,0,0,0,RUBBER,.11);
  f.part('pad',sole,0,-.038,.128,.072,.028,.052,.18,0,0,RUBBER,.12);
  // Subtle stitched cap-toe seam ridge across forefoot vamp
  f.piping(trimLeather,[[-.043,-.034,.090],[-.028,-.014,.096],[0,-.010,.098],[.028,-.014,.096],[.043,-.034,.090]],.0024,LEATHER,.15);

  // 3) Crisp anatomical combat boot upper: low flat forefoot vamp breaking cleanly into a TALL, STEEP, SNUG ankle shaft (+1.5cm taller!)
  f.form(leather,[
    [-.044,.046,.112,.038],
    [-.030,.046,.110,.039],
    [-.016,.045,.096,.033],
    [.004,.044,.072,.023],
    [.028,.043,.057,.019],
    [.058,.043,.053,.018],
    [.092,.044,.052,.018],
  ],{sides:24,squareness:.76,folds:[[.008,.25,.0035,.011,1.1,.008]]},LEATHER,.16);

  // 4) Tall padded Cordura ankle collar roll (y = +.088..+.104) + rear heel pull-tab loop
  f.form(collarCol,[
    [.086,.046,.054,.018],
    [.096,.048,.056,.018],
    [.104,.045,.052,.018],
  ],{sides:24,squareness:.80},WEBBING,.18);
  f.piping(trimLeather,[[0,.080,-.035],[0,.107,-.040],[0,.111,-.032],[0,.096,-.031]],.0032,WEBBING,.18);

  // 5) Structured square-backed stitched heel counter wrap + layered quarter eye-stay overlays + recessed padded tongue
  f.form(trimLeather,[
    [-.044,.047,.036,-.038],
    [-.022,.047,.035,-.038],
    [.004,.045,.031,-.034],
  ],{sides:18,squareness:.72},LEATHER,.15);
  // Recessed dark padded gusset tongue rising up the steep tactical shaft
  f.part('pad',collarCol,0,.048,.063,.038,.094,.016,-.32,0,0,WEBBING,.18);
  // Layered stitched quarter eye-stay strips flanking the tongue
  for(const side of [-1,1]){
    f.part('pad',trimLeather,side*.027,.042,.060,.013,.090,.022,-.30,side*.28,side*.08,LEATHER,.17);
  }

  // 6) Metallic speed-lace D-ring eyelets (5 pairs) + dark matte tactical paracord laces recessed neatly over tongue
  for(let k=0;k<5;k++){
    const y=.082-k*.0155, z=.067+k*.0088;
    for(const side of [-1,1])f.part('round',eyeletCol,side*.021,y+.001,z+.003,.0050,.004,.0050,Math.PI/2-.32,0,0,METAL,.20);
    f.piping(laceCol,[[-.019,y+.001,z+.002],[.017,y-.007,z+.008]],.0017,WEBBING,.17);
    f.piping(laceCol,[[.019,y,z+.0035],[-.017,y-.007,z+.0095]],.0017,WEBBING,.17);
  }
  // Crisp tactical ankle support strap across front collar + small matte buckle
  f.piping(trimLeather,[[-.031,.092,.056],[0,.094,.071],[.031,.092,.056]],.0030,WEBBING,.19);
  f.part('box',eyeletCol,.024,.093,.063,.008,.009,.005,0,.45,0,METAL,.20);
  f.finish();
}
