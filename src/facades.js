import * as T from 'three';
import {random} from './world-kit.js';
import {flowerSprays} from './props.js';
import {artCatalogFor} from './art-catalog.js';
import {paintMapTexture} from './map-texture.js';

const PI=Math.PI;
const limestone=0xc7b296, pale=0xd4c5a8, iron=0x343b37, oak=0x695041, recess=0x332d28;
const stoneShades=[0xc4b397,0xb6a384,0xcfc0a4,0xbfaf9a,0xa99a81,0xd1c3aa];
const terraShades=[0xa8664b,0xb67553,0xb07653,0x9e614a,0xad7158,0xb78060,0x986653,0xba7d5d];
const color=(c,scale)=>new T.Color(c).multiplyScalar(scale);
const blockGeometry=new T.BoxGeometry(1,1,1);

export function frontage(k,x,z,angle=0) {
  const sn=Math.sin(angle),cs=Math.cos(angle), tiltAngles=new T.Euler(), tiltRotation=new T.Quaternion();
  const px=(u,v)=>x+cs*u+sn*v, pz=(u,v)=>z-sn*u+cs*v;
  return {
    x,z,angle,px,pz,
    box(u,y,v,w,h,d,c,m='stone') {k.box(px(u,v),y,pz(u,v),w,h,d,c,m,angle);},
    tilt(u,y,v,w,h,d,c,m,pitch,roll=0) {
      tiltRotation.setFromEuler(tiltAngles.set(pitch,angle,roll,'YXZ'));
      tiltAngles.setFromQuaternion(tiltRotation,'XYZ');
      k.mesh(blockGeometry,px(u,v),y,pz(u,v),w,h,d,tiltAngles.x,tiltAngles.y,tiltAngles.z,c,m);
    },
    cyl(u,y,v,t,b,h,c,m='stone',n=12) {k.cyl(px(u,v),y,pz(u,v),t,b,h,c,m,n,angle);},
    ball(u,y,v,rx,ry,rz,c,m='leaf',detail=1){k.sphere(px(u,v),y,pz(u,v),rx,ry,rz,c,m,detail);},
    rod(u,y,v,a,b,d,r,c,m='metal',s=6) {k.rod(px(u,v),y,pz(u,v),px(a,d),b,pz(a,d),r,c,m,s);},
    geo(geom,u,y,v,c,m='stone',sx=1,sy=1,sz=1,roll=0){k.mesh(geom,px(u,v),y,pz(u,v),sx,sy,sz,0,angle,roll,c,m);},
  };
}

function prism(f, points, atDepth, thick, c, m='stone') {
  const shape=new T.Shape();
  points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
  const geom=new T.ExtrudeGeometry(shape,{depth:thick,bevelEnabled:false,steps:1});
  f.geo(geom,0,0,atDepth,c,m);geom.dispose();
}

function ring(f,u,y,r,band,depth,thick,n=11,base=limestone) {
  for(let i=0;i<n;i++){
    const a=i*PI/n+.008,b=(i+1)*PI/n-.008;
    const pt=(a,dist)=>[u+Math.cos(a)*dist,y+Math.sin(a)*dist];
    prism(f,[pt(a,r),pt(b,r),pt(b,r+band),pt(a,r+band)],depth,thick,
      i===Math.floor(n/2)?color(base,1.12):color(base,.90+(i*11%7)*.032));
  }
}

function fillArch(f,u,y,r,v,col) {
  const points=[[u-r,y+r+.04],[u+r,y+r+.04]];
  for(let i=0;i<=14;i++) {
    const a=i*PI/14;points.push([u+Math.cos(a)*r,y+Math.sin(a)*r]);
  }
  prism(f,points,v,.19,col,'plaster');
}

function flatArch(f,u,y,r,v,c,m) {
  const points=[];for(let i=0;i<=16;i++){const a=i*PI/16;points.push([u+Math.cos(a)*r,y+Math.sin(a)*r]);}
  prism(f,points,v,.034,c,m);
}

function shutters(kit,f,u,y,w,h,c,rng,pose) {
  const ww=w*.46, sh=h-.072;
  for(const side of [-1,1]) {
    const swing=pose[side>0?1:0];
    if(swing===null)continue;
    const hinge=u+side*(w*.5+.041), v=.077, yy=y+.004+(rng()-.5)*.010;
    const leaf=frontage(kit,f.px(hinge,v),f.pz(hinge,v),f.angle-side*swing), q=side*ww*.5;
    leaf.box(q,yy,.003,ww-.122,sh-.176,.024,color(c,.64+rng()*.14),'wood');
    for(const d of [-1,1])leaf.box(q+d*(ww*.5-.035),yy,.003,.070,sh,.068,color(c,.89+rng()*.22),'wood');
    for(const d of [-1,0,1])leaf.box(q,yy+d*(sh*.5-.052),.003,ww-.142,.084,.050,color(c,1.04+rng()*.19),'wood');
    const slats=Math.floor(sh/.101);
    for(let i=1;i<slats;i++) {
      const j=yy-sh*.5+i*sh/slats;
      if(Math.abs(j-yy)<.064)continue;
      leaf.tilt(q,j,.016,ww-.100,.062,.04,color(c,.77+rng()*.31),'wood',-.60-rng()*.12);
    }
    for(const p of [-1,1]) {
      const b=yy+p*(sh*.5-.144);
      leaf.box(side*.08,b,.048,.152,.036,.018,iron,'metal');
      f.cyl(hinge,b,v,.023,.023,.093,iron,'metal',6);
    }
  }
}

function windowDetail(kit,f,u,bottom,w,h,shutter,r,variant,pose) {
  kit.weatherSill?.(f.px(u,0),bottom,f.pz(u,0),f.angle,w);
  const y=bottom+h*.5, head=bottom+h;
  const deep=variant===2?.168:.203;
  f.box(u,y,-.224,w,h,.029,recess,'dark');
  const glass=variant===1?0x434a45:0x35434a;
  f.box(u,y,-deep,w-.136,h-.122,.028,glass,'glass');
  f.box(u,y-.24*h,-deep+.016,w-.20,h*.34,.009,0x373638,'glass');
  f.box(u,bottom-.025,.071,w+(variant===2?.24:.34),.115,.433,pale);
  f.box(u,bottom-.103,.067,w+.18,.052,.298,limestone);
  f.box(u,head+.055,.02,w+.23,variant===2?.12:.16,.231,limestone);
  f.box(u,head-.026,-.079,w-.152,.051,.208,0x998972);
  for (const side of [-1,1]) {
    f.box(u+side*(w*.5-.035),y,-.079,.082,h,.213,side<0?0xb6a384:0xc4b397);
    if(variant!==2)f.box(u+side*(w*.252-.017),y,-deep+.025,.028,h-.064,.043,shutter,'wood');
    f.box(u+side*(w*.5-.08),y,-deep+.019,.038,h-.095,.044,color(shutter,.87),'wood');
  }
  f.box(u,y,-deep+.027,.058,h-.074,.052,color(shutter,.82),'wood');
  f.box(u,y+h*(variant===2?.21:.06),-deep+.026,w-.129,.046,.051,color(shutter,.79),'wood');
  if(variant===2)f.box(u,y+h*.22,-.109,w-.19,.024,.031,iron,'metal');
  shutters(kit,f,u,y,w,h,shutter,r,pose);
  if(variant===1) {
    f.box(u,bottom+.1,.26,w*.85,.22,.27,0x986754,'roof');
    f.box(u,bottom+.22,.28,w*.91,.08,.26,0xac7456,'roof');
    f.box(u,bottom+.266,.28,w*.75,.018,.2,0x5e4936,'dark');
    flowerSprays(kit,f.px(u,.279),bottom+.273,f.pz(u,.279),{
      yaw:f.angle,width:w*.67,depth:.17,height:.318+r()*.079,seed:(r()*1e8)|0,
    });
  }
}

function balcony(kit,f,u,y,w,r) {
  const depth=.91;
  f.box(u,y,.44,w+.13,.21,depth+.16,limestone);
  f.box(u,y+.12,.44,w+.21,.086,depth+.198,pale);
  for (const side of [-1,1]) {
    f.box(u+side*w*.34,y-.23,.238,.17,.35,.44,limestone);
    f.box(u+side*w*.34,y-.38,.103,.18,.10,.26,limestone);
  }
  f.box(u,y+.99,.93,w+.04,.071,.062,iron,'metal');
  f.box(u,y+.25,.93,w+.01,.054,.05,iron,'metal');
  for(let i=0;i<=14;i++){
    const a=u+(i/14-.5)*w;
    f.rod(a,y+.21,.93,a,y+.98,.93,i===0||i===14?.027:.011,iron);
    if(i%3===1) {
      f.rod(a-.066,y+.62,.93,a,y+.72,.93,.011,iron);
      f.rod(a+.066,y+.62,.93,a,y+.72,.93,.011,iron);
      f.rod(a-.066,y+.62,.93,a,y+.52,.93,.011,iron);
      f.rod(a+.066,y+.62,.93,a,y+.52,.93,.011,iron);
    }
  }
  for(const side of [-1,1]){
    f.box(u+side*w*.5,y+.985,.48,.056,.062,.94,iron,'metal');
    for(let i=1;i<5;i++) f.rod(u+side*w*.5,y+.18,.18*i,u+side*w*.5,y+.99,.18*i,.012,iron);
  }
  if(r()<.8){
    const at=u+w*.4;
    f.cyl(at,y+.295,.57,.16,.115,.29,0xad6e52,'roof');
    f.cyl(at,y+.452,.57,.166,.160,.023,0x8f5d44,'roof');
    f.cyl(at,y+.471,.57,.139,.139,.012,0x5e4936,'dark');
    flowerSprays(kit,f.px(at,.57),y+.476,f.pz(at,.57),{
      yaw:f.angle,width:.238,depth:.14,height:.35+r()*.093,seed:(r()*1e8)|0,
    });
  }
}

function door(f,u,w,top,v,style,paint,r) {
  const rad=style==='flat'?0:w*.5;
  const spring=top-rad;
  const d=w-.13;
  f.box(u,spring*.5,v,d,spring,.13,style==='shop'?0x3b3d36:color(paint,.77),style==='shop'?'dark':'wood');
  if(rad)flatArch(f,u,spring,rad-.055,v+.056,style==='shop'?0x3c4340:color(paint,.62),style==='shop'?'glass':'wood');
  if(style==='shop') {
    for(let pane=0;pane<3;pane++) {
      const a=u+(pane-1)*d/3;
      const width=d/3;
      f.box(a,1.39,v+.076,width-.102,1.39,.033,[0x485650,0x333e3a,0x3d4842][pane],'glass');
      f.box(a,.385,v+.096,width-.105,.345,.046,color(paint,.63+r()*.16),'wood');
      f.box(a,.385,v+.128,width-.176,.23,.054,color(paint,.94+r()*.16),'wood');
      for(const s of [-1,1]) f.box(a+s*(width*.5-.058),1.380,v+.110,.064,2.360,.080,color(paint,.83+r()*.18),'wood');
      f.box(a,1.28,v+.114,width-.180,.041,.056,color(paint,.86),'wood');
      if(pane===1) {
        f.box(a+width*.28,1.01,v+.156,.037,.107,.024,0x534b38,'metal');
        f.rod(a+width*.28,1.015,v+.181,a+width*.129,1.015,v+.181,.016,0x9e8059,'metal');
      }
    }
    for (const h of [.565,2.16,spring-.055]) {
      f.box(u,h,v+.116,d,.074,.094,paint,'wood');
      f.box(u,h+.017,v+.166,d-.03,.023,.024,color(paint,1.13),'wood');
    }
    f.box(u,.145,v+.137,d,.103,.073,color(paint,.67),'wood');
  } else {
    const boards=Math.max(4,Math.floor(d/.155));
    for (let j=0;j<boards;j++)f.box(u+(j+.5-boards/2)*d/boards,spring*.5,v+.067,d/boards-.013,spring-.035,.061,color(paint,.72+r()*.42),'wood');
    f.box(u,spring*.46,v+.108,.039,spring*.91,.043,recess,'dark');
    for(const h of [.34,1.07,spring-.16]) for(const s of [-1,1]) {
      f.box(u+s*w*.25,h,v+.109,w*.39,.092,.05,color(paint,.83),'wood');
      f.box(u+s*w*.33,h,v+.14,w*.18,.037,.025,iron,'metal');
    }
    f.ball(u+.096,1.21,v+.18,.045,.045,.040,0x997348,'metal',2);
  }
}

function shopDisplay(f,u,w,h,paint,r) {
  const span=w-.12, ledge=.74, beam=h-.31;
  f.box(u,(ledge+beam)*.5,-.202,span,beam-ledge,.06,0x373c34,'dark');
  f.box(u,(ledge+beam)*.5,-.109,span-.086,beam-ledge,.036,0x454f46,'glass');
  f.box(u,ledge*.5,-.122,span,ledge,.149,color(paint,.75),'wood');
  for(const s of [-1,1]){
    f.box(u+s*span*.43,beam*.50,-.037,.099,beam,.096,color(paint,.89),'wood');
    f.box(u+s*span*.23,.35,-.024,span*.401,.46,.092,color(paint,.98+r()*.20),'wood');
    f.box(u+s*span*.23,.345,.024,span*.328,.353,.026,color(paint,.79),'wood');
  }
  for(const a of [-.169,.151])f.box(u+a*span,(ledge+beam)*.5,-.056,.046,beam-ledge,.076,paint,'wood');
  f.box(u,1.31,-.064,span,.038,.065,color(paint,.85),'wood');
  f.box(u,beam,-.022,span,.083,.122,paint,'wood');
  f.box(u,ledge,.107,span+.21,.127,.406,limestone);
  f.box(u,ledge-.092,.055,span+.075,.051,.262,0x9c8f76);
}

function downspout(f,w,h,ground,terrace) {
  const side=ground%4<2?1:-1, u=side*(w*.5-.314), elbow=u-side*(ground%3===0?.24:.0);
  const pipe=ground%2?0x786e5e:0x6b6760, top=h-.69;
  if(terrace)f.box(u,top+.51,.16,.24,.264,.248,color(pipe,.94),'metal');
  else {
    f.box(0,h-.062,.522,w+.44,.085,.108,pipe,'metal');
    f.box(0,h-.026,.568,w+.416,.036,.036,color(pipe,1.18),'metal');
    for(let x=-w*.5+.38;x<w*.5;x+=1.31)f.box(x,h-.092,.508,.038,.125,.180,color(pipe,.78),'metal');
  }
  const throat=terrace?.23:.522;
  f.cyl(u,h-.177,throat,.058,.052,.219,pipe,'metal',9);
  f.rod(u,h-.252,throat,elbow,top,.15,.036,pipe,'metal',8);
  f.rod(elbow,top,.15,elbow,.38,.15,.038,pipe,'metal',8);
  for(let yy=.82;yy<top;yy+=1.22)f.box(elbow,yy,.138,.088,.046,.138,color(pipe,.75),'metal');
  f.rod(elbow,.41,.15,elbow-side*.098,.14,.234,.042,color(pipe,.81),'metal',8);
  f.rod(elbow-side*.098,.14,.234,elbow-side*.14,.12,.272,.043,color(pipe,.79),'metal',8);
  f.box(elbow-side*.16,.018,.255,.212,.037,.260,0x968c78,'pave');
}

function sconce(f,u,y,v=.16) {
  f.box(u,y+.19,v,.13,.27,.095,iron,'metal');
  f.rod(u,y+.27,v+.04,u,y+.15,v+.34,.023,iron);
  f.cyl(u,y-.008,v+.33,.126,.096,.265,0xb89056,'emissive',6);
  f.cyl(u,y+.164,v+.33,.047,.154,.115,iron,'metal',6);
  f.cyl(u,y-.161,v+.33,.122,.062,.100,iron,'metal',6);
  for(let i=0;i<6;i++){
    const a=(i+.5)*PI/3,s=Math.sin(a),c=Math.cos(a);
    f.rod(u+s*.093,y-.136,v+.33+c*.093,u+s*.126,y+.128,v+.33+c*.126,.010,iron);
  }
}

function applique(kit, f, u,y,v,w,h,text,sub,theme='dark') {
  const styles={dark:['#293b37','#e3cc9b','#e1c498',0x383932], cream:['#d2c6a9','#34454a','#5d594b',0xcbb68f], rust:['#653b30','#f0d3a2','#d6ae81',0x634738]};
  const [bg,fg,accent,frame]=styles[theme];
  const tex=kit.paintTexture(512,128,ctx=>{
    ctx.fillStyle=bg;ctx.fillRect(0,0,512,128);
    // Sun-faded enamel and pressed brass corners, baked into the same plate.
    for(let i=0;i<10;i++){
      ctx.globalAlpha=(10-i)*.014;
      ctx.fillStyle='#fff3bc';ctx.fillRect(0,i*2,512,2);
      ctx.fillStyle='#311b12';ctx.fillRect(0,126-i*2,512,2);
    }
    ctx.globalAlpha=1;
    ctx.lineWidth=2;ctx.strokeStyle=accent;ctx.strokeRect(12,11,488,106);ctx.lineWidth=1;ctx.strokeRect(17,16,478,96);
    for(const x of [17,495])for(const y of [16,112]){
      ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);
      ctx.fillStyle=accent;ctx.fillRect(-5,-5,10,10);ctx.fillStyle=bg;ctx.fillRect(-2,-2,4,4);ctx.restore();
    }
    // Leave clearance below the subtitle where projecting cornices cut across
    // the lower edge of the plate at street level.
    ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=`bold ${text.length>17?32:42}px Georgia`;
    ctx.fillText(text,256,sub?45:65,459);
    if(sub){ctx.font='bold 18px serif';ctx.fillText(sub,256,79,455);}
    const rng=random(423);ctx.globalAlpha=.12;ctx.fillStyle='#765d45';
    for(let i=0;i<160;i++)ctx.fillRect(rng()*512,rng()*128,rng()*8,.6+rng()*1.4);
  });
  const plate=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map:tex,roughness:.91}));
  plate.position.set(f.px(u,v+.046),y,f.pz(u,v+.046));plate.rotation.y=f.angle;plate.receiveShadow=true;
  plate.name=`Harbor sign / ${text}`;
  const catalog=artCatalogFor(kit.world);
  if(catalog)plate.userData.artAuditRanges=[catalog.record('geometry',{
    first:0,count:plate.geometry.index.count,firstVertex:0,vertexCount:plate.geometry.attributes.position.count,
    primitive:'painted-sign-face',material:'painted-sign',materialSlot:0,text,sub,
  })];
  kit.world.add(plate);
  f.box(u,y,v,w+.09,h+.09,.072,frame,'wood');
  for(const s of [-1,1])f.ball(u+s*w*.471,y,v+.053,.019,.019,.013,0xb79052,'metal');
}

function verticalCorners(f,w,h,r,ground,base=0) {
  const top=h-.30, n=Math.max(1,Math.round((top-base)/.43)), step=(top-base)/n;
  for (const dir of [-1,1]) for(let i=0;i<n;i++) {
    const width=i%2?.295:.47, y=base+(i+.5)*step;
    f.box(dir*(w*.5-width*.44),y,.055,width,step-.015,.16,stoneShades[(i+(dir<0?3:0)+ground)%stoneShades.length]);
  }
}

function plinth(f,w,doorways,r,style,authoredWear) {
  const open=(u)=>doorways.some(o=>Math.abs(o.u-u)<o.w*.5+.22);
  let x0=-w*.5+.04;
  for(const opening of [...doorways,{u:w*.5-.04,w:0}]) {
    const x1=opening.u-opening.w*.5-(opening.w?.18:0), len=x1-x0;
    if(len>.12) {
      const lift=style===0?.49:style===1?.36:.59;
      const wall=style===1?0x9a8a74:0xa89a80;
      const mid=(x0+x1)*.5;
      f.box(mid,lift*.5,.028,len,lift,.115,wall,style===1?'plaster':'stone');
      if(style!==2)f.box(mid,lift+.017,.057,len+.012,.058,.171,style===1?0xb5a388:0xb6a58a);
      const courses=style===0?2:style===1?1:3;
      for(let j=0;j<courses;j++) {
        const step=lift/courses;
        let x=x0;
        while(x<x1-.053) {
          const width=Math.min(x1-x,.28+r()*(style===2?.41:.66));
          const c=stoneShades[(r()*stoneShades.length)|0];
          if(width>.05)f.box(x+width*.5,(j+.5)*step,.071+r()*.016,width-.014,step-.020,.077,color(c,.79+r()*.19));
          x+=width;
        }
      }
    }
    x0=opening.u+opening.w*.5+.18;
  }
  // A few tapered patches show the brickwork where raised stone meets plaster.
  const cs=[0xa37d62,0xaf8871,0xb8977e,0x9b745f];
  for(const s of [-1,1]) {
    const u=s*w*(.22+r()*.16);
    for(let j=0;j<4;j++)for(let i=-3;i<=3;i++) {
      const x=u+i*.17+(j%2)*.076,y=(style===1?.39:style===2?.605:.545)+j*.084;
      if(!open(x)&&Math.abs(x)<w*.46&&r()>.29+Math.abs(i)*.15+j*.078){
        const width=.139+r()*.022, tint=cs[(r()*4)|0];
        if(!authoredWear)f.box(x,y,.014,width,.067,.041,tint);
      }
    }
  }
}

// Thin lime/render layers above the splash line. The fitted brick shapes sit
// inside the broken edge, rather than protruding as separate blocks.
function spalledPlaster(f,u,y,s,wall) {
  const layer=(pts,v,tint)=>prism(f,pts.map(([x,h])=>[u+x*s,y+h]),v,.003,tint);
  layer([[-.39,.019],[-.36,.107],[-.264,.13],[-.213,.217],[-.115,.231],[-.077,.312],
    [.023,.348],[.093,.322],[.121,.259],[.199,.266],[.249,.198],[.36,.154],[.38,.047],[.302,0],[-.31,0]],.001,color(wall,.74));
  layer([[-.34,.027],[-.299,.11],[-.224,.123],[-.176,.201],[-.103,.211],[-.041,.301],
    [.032,.319],[.082,.291],[.123,.226],[.195,.242],[.238,.177],[.331,.14],[.34,.058],[.277,.016],[-.28,.011]],.004,0xa18b73);
  for(const [pts,tint] of [
    [[[-.294,.039],[-.287,.107],[-.152,.115],[-.134,.082],[-.14,.027]],0x9e7961],
    [[[-.119,.027],[-.126,.118],[.104,.119],[.118,.032]],0xad8669],
    [[[.132,.03],[.117,.119],[.284,.127],[.317,.074],[.27,.036]],0x9c765e],
    [[[-.217,.134],[-.157,.192],[-.086,.202],[.015,.207],[.022,.131]],0xb38b70],
    [[[.036,.134],[.028,.207],[.134,.199],[.185,.211],[.223,.166],[.254,.139]],0xa67d62],
    [[[-.064,.218],[-.015,.281],[.037,.298],[.077,.272],[.108,.225]],0x9b775f],
  ])layer(pts,.007,tint);
}

function surface(f,w,h,v,wall,windows,doors,r) {
  const a=[0,h];
  for (const o of [...windows,...doors])a.push(o.lo,o.hi);
  a.sort((x,y)=>x-y);
  for(let i=0;i<a.length-1;i++) {
    const y0=a[i],y1=a[i+1],mid=(y0+y1)*.5;if(y1-y0<.001)continue;
    const gaps=[...windows,...doors].filter(o=>o.lo<mid&&o.hi>mid).sort((a,b)=>a.u-b.u);
    let left=-w*.5;
    for (const o of [...gaps,{u:w*.5,w:0}]) {
      const right=o.u-o.w*.5;
      if(right>left+.0001)f.box((right+left)*.5,mid,v,right-left,y1-y0,.24,color(wall,.979+r()*.039),'plaster');
      left=Math.max(left,o.u+o.w*.5);
    }
  }
}

function buildSide(kit,f,w,h,options,r,sideIndex) {
  const {wall,trim,shutter,ground,tiers}=options, face=sideIndex===0;
  const windows=[],doors=[];
  const bays=Math.max(1,Math.round((w-.62)/(face?2.55:3.15)));
  const gap=(w-.48)/bays;
  const baysAt=Array.from({length:bays},(_,i)=>(i+.5-bays/2)*gap+(r()-.5)*Math.min(.51,gap*.24));
  const pitch=2.14+r()*.19;
  for(let row=0;row<tiers;row++)for(let i=0;i<bays;i++){
    if(row>0&&i===(ground+sideIndex)%bays&&bays>=3&&r()>(face?.77:.43))continue;
    const isBalcony=face&&options.balconies!==false&&((row===0&&i===(ground%2?bays-1:0)&&bays>1)||(options.terrace&&i===Math.min(1,bays-1)&&row===1));
    const u=baysAt[i]+(r()-.5)*(row?.24:.105);
    const ww=Math.min(gap*.56,(isBalcony?1.16:.90)+r()*.24);
    const lo=3.41+row*pitch+(r()-.5)*(isBalcony?.10:.25), ht=isBalcony?1.36:1.15+r()*.26;
    const variant=isBalcony?0:r()<.29?1:r()<.27?2:0;
    const swing=r(), side=r()<.5?-1:1;
    const pose=[.07+r()*.13,.07+r()*.13];
    if(variant===2)pose[swing<.48?0:1]=null;
    else if(swing<.49)pose[side<0?0:1]=(swing<.20?1.54:.58)+r()*.53;
    windows.push({u,lo:isBalcony?lo-.48:lo,hi:lo+ht,w:ww,balcony:isBalcony,variant,pose});
  }
  if(face || options.sideDoor) {
    const u=face?(bays>2?(ground%2?.28:-.24):0):Math.min(1.05,w*.17);
    if(options.shop&&face) {
      const ww=Math.min(2.42,w*.37);
      if(w>6.6){
        doors.push({u:-w*.226,lo:0,hi:2.64,w:ww*.91,style:options.shop==='warehouse'?'panel':'display'});
        doors.push({u:w*.196,lo:0,hi:3.12,w:ww,style:'shop'});
      }else doors.push({u,lo:0,hi:3.12,w:ww,style:'shop'});
    } else {
      const ww=Math.min(w*.34,1.59);
      doors.push({u,lo:0,hi:2.88,w:ww,style:options.flatDoor?'flat':'door'});
    }
  }
  surface(f,w,h,-.12,wall,windows,doors,r);
  const plinthStyle=(ground+sideIndex)%3, wear=options.plasterWear?.[sideIndex];
  plinth(f,w,doors,r,plinthStyle,wear);
  if(wear)kit.withArt(`harbor/detail/${wear.id}`,()=>spalledPlaster(f,wear.u,[.54,.41,.605][plinthStyle],wear.side,wall));
  verticalCorners(f,w,h,r,ground,[.545,.415,.600][plinthStyle]);
  for(const o of windows){
    windowDetail(kit,f,o.u,o.lo,o.w,o.hi-o.lo,shutter,r,o.variant,o.pose);
    if(o.balcony)balcony(kit,f,o.u,o.lo-.15,Math.min(gap-.22,o.w+.92),r);
  }
  for(const o of doors) {
    const display=o.style==='display', panel=o.style==='panel', arched=o.style==='shop'||o.style==='door';
    const y=o.hi-(arched?o.w*.5:0);
    if(display)shopDisplay(f,o.u,o.w,y,shutter,r);
    else door(f,o.u,o.w,o.hi,-.13,panel?'flat':o.style,o.style==='shop'?shutter:panel?color(shutter,.84):options.doorColor||oak,r);
    if(arched){fillArch(f,o.u,y,o.w*.5,-.23,wall);ring(f,o.u,y,o.w*.5,.186,-.052,.214,11,trim);}
    else {
      f.box(o.u,y+.042,.069,o.w+.35,.166,.273,trim);
      f.box(o.u,y+.141,.103,o.w+.45,.054,.31,pale);
      if(panel || display)f.box(o.u,y-.188,.046,o.w-.048,.229,.159,color(shutter,.69),'wood');
    }
    const nj=Math.max(1,Math.ceil((y-.19)/.377)), jStep=y/nj;
    for(const s of [-1,1])for(let j=0;j<nj;j++)f.box(o.u+s*(o.w*.5+.076),(j+.5)*jStep,.059,.18,jStep-.016,.219,color(trim,.88+r()*.19));
    f.box(o.u,.047,.15,o.w+.44,.093,.437,stoneShades[1]);
    if(o.style==='shop') for(const s of [-1,1]) {
      f.box(o.u+s*(o.w*.5+.097),.135,.115,.272,.258,.283,color(trim,.87));
      f.box(o.u+s*(o.w*.5+.097),.269,.127,.296,.052,.302,trim);
      f.box(o.u+s*(o.w*.5+.095),y-.04,.14,.285,.079,.326,trim);
      f.box(o.u+s*(o.w*.5+.092),y+.014,.13,.254,.032,.288,color(trim,1.04));
    }
    if(o.style==='door'&&face) sconce(f,o.u-o.w*.5-.45,2.42);
  }
  if(face&&!options.shop&&ground%3!==1) {
    const level=ground%3===0?2.98:3.19;
    f.box(0,level,.030,w+.096,.065,.072,color(trim,.84));
    f.box(0,level-.047,.016,w+.076,.036,.042,color(trim,.92));
  }
  f.box(0,h-.22,.031,w+.028,.135,.23,trim);
  f.box(0,h-.111,.079,w+.105,.112,.299,pale);
  f.box(0,h-.052,.121,w+.16,.053,.353,color(trim,.74));
  if(face) {
    downspout(f,w,h,ground,options.roofType==='terrace');
    if(options.sign){
      const [text,sub,theme]=options.sign;
      const signW=Math.min(w*.44,options.shop?3.35:1.81);
      applique(kit,f,w>6.6?-w*.137:0,options.shop?2.99:2.14,options.shop?.232:.217,signW,options.shop?.33:.39,text,sub,theme);
    }
  } else if(options.number) {
    applique(kit,f,-w*.365,1.6,.14,.35,.25,String(ground+9),'','cream');
  }
}

function slabGeom(points,indices) {
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));g.setIndex(indices);g.computeVertexNormals();return g;
}

function roof(k,x,z,w,d,h,yaw,r,kind) {
  const f=frontage(k,x,z,yaw), gabled=kind==='chapel';
  const over=gabled?.25:.38;
  if(kind==='terrace') {
    f.box(0,h+.06,0,w+.36,.14,d+.36,limestone);
    for(const s of [-1,1]) {
      f.box(0,h+.44,s*d*.5,w+.26,.71,.23,0xb6aa94,'plaster');
      f.box(0,h+.81,s*d*.5,w+.42,.13,.39,limestone);
      f.box(s*w*.5,h+.44,0,.24,.71,d+.18,0xb6aa94,'plaster');
      f.box(s*w*.5,h+.81,0,.44,.13,d+.30,limestone);
    }
    f.box(-w*.25,h+.56,.43,.74,1.03,.71,0xb59d85,'plaster');
    f.box(-w*.25,h+1.114,.43,.99,.138,.96,0x928371);
    return;
  }
  const half=d*.5+over, wide=w*.5+over;
  const rise=gabled?half*.333:Math.min(2.06, .39*half+.12);
  const e=h+(gabled?.025:.11);
  let g=slabGeom([[-wide,e,half],[wide,e,half],[-wide,e+rise,0],[wide,e+rise,0],[-wide,e,-half],[wide,e,-half]], [0,1,2,1,3,2,2,3,4,3,5,4]);
  f.geo(g,0,0,0,0x825642,'roof');g.dispose();
  for (const s of [-1,1]) {
    const u=s*(w*.5-.04);
    if(!gabled){
      const g=slabGeom([[u,e,-half],[u,e,half],[u,e+rise,0]],s>0?[0,2,1]:[0,1,2]);
      f.geo(g,0,0,0,0xbdad91,'plaster');g.dispose();
    }
    for(const t of [-1,1]) {
      if(gabled) {
        const bw=s*(wide+.015);
        const border=slabGeom([[bw,e-.097,t*half],[bw,e+rise-.097,0],[bw,e+rise+.014,0],[bw,e+.014,t*half]],s*t>0?[0,1,2,0,2,3]:[0,2,1,0,3,2]);
        f.geo(border,0,0,0,0x785745,'wood');border.dispose();
      } else f.rod(s*wide,e,t*half,s*wide,e+rise,0,.076,t>0?0x735545:0x6e5647,'wood');
    }
  }
  const cols=Math.ceil((wide*2)/.34),rows=Math.ceil(half/.56), dx=wide*2/cols,dv=half/rows;
  const rd=gabled?.22:.35;
  for(const s of [-1,1]) {
    const points=[];
    // Curved barrel tiles; the leading lip catches sunlight even from the street.
    for(let j=0;j<2;j++)for(let i=0;i<=4;i++) {
      const t=i/4,a=t*PI;
      points.push([(t-.5)*1.0,Math.sin(a)*.072-j*1.15*dv*rise/half+(j?.054:.022),s*j*1.15]);
    }
    const ids=[];
    for(let i=0;i<4;i++)ids.push(...(s>0?[i,i+5,i+1,i+1,i+5,i+6]:[i,i+1,i+5,i+1,i+6,i+5]));
    const tile=slabGeom(points,ids);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const u=-wide+(i+.5)*dx,rr=j*dv;
      f.geo(tile,u,e+rise-rr*rise/half,s*rr,terraShades[(r()*terraShades.length)|0],'roof',dx,1,dv);
    }
    tile.dispose();
    f.box(0,e-.068,s*half,w+over*2,.139,.176,0x8b624d,'wood');
    f.box(0,e-.125,s*(half-.025),w+over*2-.024,.067,.2,0x5a463c,'wood');
    for(let j=gabled?2:0;j<cols-(gabled?2:0);j+=2) f.box(-wide+(j+.68)*dx,e-.24,s*(half-rd*.5-.02),.12,.196,rd,0x705345,'wood');
  }
  for(let i=0;i<cols;i++)f.rod(-wide+i*dx,e+rise+.041,0,-wide+(i+.976)*dx,e+rise+.041,0,.103,terraShades[i%terraShades.length],'roof',9);
  if(gabled)return;
  const chX=-w*.28+(r()-.5)*.60, chZ=d*.16*(r()>.5?1:-1);
  f.box(chX,e+rise-.08,chZ,.63,1.51,.61,0xac8d72,'plaster');
  for(let i=0;i<5;i++)f.box(chX,e+rise+.20+i*.097,chZ,.654,.028,.644,0x9c7d65,'roof');
  f.box(chX,e+rise+.709,chZ,.92,.104,.92,0xb2a18b);
  for(const s of [-1,1])for(const t of [-1,1])f.box(chX+s*.31,e+rise+.858,chZ+t*.30,.117,.236,.11,limestone);
  f.box(chX,e+rise+1.026,chZ,.91,.137,.91,0x976652,'roof');
}

export function house(k,x,z,w,d,{yaw=0,wall=0xbca185,trim=limestone,shutter=0x56685e,tiers=2,seed=1,shop=false,sign=null,roofType='tile',balconies=true,terrace=false,doorColor,sideDoor=false,number=false,flatDoor=false,plasterWear}={}) {
  const r=random(seed), h=3.29+tiers*2.23+.34;
  const f=frontage(k,x,z,yaw);
  f.box(0,h*.5-.015,0,w-.50,h-.03,d-.49,wall,'plaster');
  const options={wall,trim,shutter,ground:seed%19,tiers,balconies,terrace,shop,sign,doorColor,sideDoor,number,flatDoor,roofType,plasterWear};
  for(let i=0;i<4;i++) {
    const a=yaw+i*PI*.5, half=i%2?w*.5:d*.5;
    const side=frontage(k,x+Math.sin(a)*half,z+Math.cos(a)*half,a);
    buildSide(k,side,i%2?d:w,h,i===0?options:{...options,sign:null,shop:false,sideDoor:sideDoor&&i===1},r,i);
  }
  const b=Math.abs(Math.cos(yaw))>.5;
  k.block(x-(b?w:d)*.5,x+(b?w:d)*.5,z-(b?d:w)*.5,z+(b?d:w)*.5,h);
  roof(k,x,z,w,d,h,yaw,r,roofType);
}

export function portal(k,x,z,{yaw=0,span=4.1,total=6.5,depth=1.37,spring=2.44,wall=0xb09d84,trim=pale,topExtra=.48}={}) {
  const f=frontage(k,x,z,yaw),r=span*.5, height=spring+r+topExtra, pier=(total-span)*.5;
  for(const s of [-1,1]){
    const u=s*(r+pier*.5);
    f.box(u,height*.5,0,pier,height,depth,wall,'plaster');
    for(let j=0;j<6;j++) f.box(u,j*.34+.17,0,pier+.11,.317,depth+.15,stoneShades[j%stoneShades.length]);
  }
  for(const s of [-1,1]){
    const side=frontage(k,f.px(0,s*depth*.5),f.pz(0,s*depth*.5),yaw+(s<0?PI:0));
    const points=[[-r,height],[r,height]];
    for(let i=0;i<=24;i++){const a=i/24*PI;points.push([Math.cos(a)*r,spring+Math.sin(a)*r]);}
    prism(side,points,-depth*.5,depth*.5,wall,'plaster');
    ring(side,0,spring,r-.014,.249,-.015,.176,15,trim);
    for(const t of [-1,1]) for(let j=0;j<6;j++)side.box(t*(r+.095),.195+j*.394,.048,.218,.378,.256,stoneShades[(j+1)%stoneShades.length]);
  }
  f.box(0,height+.029,0,total+.22,.134,depth+.23,trim);
  f.box(0,height+.135,0,total+.37,.115,depth+.38,0x9a7461,'roof');
  const cardinal=Math.abs(Math.cos(yaw))>.5;
  for(const s of [-1,1]){
    const xx=f.px(s*(r+pier*.5),0),zz=f.pz(s*(r+pier*.5),0);
    k.block(xx-(cardinal?pier:depth)*.5,xx+(cardinal?pier:depth)*.5,zz-(cardinal?depth:pier)*.5,zz+(cardinal?depth:pier)*.5,height);
  }
  k.block(x-(cardinal?span:depth)*.5,x+(cardinal?span:depth)*.5,z-(cardinal?depth:span)*.5,z+(cardinal?depth:span)*.5,height,spring+.16);
}

const stoneCuts=[.030,.043,.066,.085].map((nick,j)=>{
  const bevel=.019+j*.003;
  const contour=(inset)=>[[-.5+nick,-.5+inset],[.46,-.5+inset],[.5-inset,-.38],[.5-inset,.40],[.47,.5-inset],[-.47,.5-inset],[-.5+inset,.41],[-.5+inset,-.31-j*.023]];
  const points=[...contour(0).map(p=>[...p,-.5]),...contour(0).map(p=>[...p,.28]),...contour(bevel).map(p=>[...p,.5])],ids=[];
  for(let i=0;i<8;i++) {
    const n=(i+1)%8;
    for(const b of [0,8])ids.push(b+i,b+n,b+n+8,b+i,b+n+8,b+i+8);
  }
  for(let i=1;i<7;i++)ids.push(0,i+1,i,16,16+i,17+i);
  const g=slabGeom(points,ids),flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();return flat;
});

function cutStone(f,u,y,v,w,h,d,c,j=0) {
  f.geo(stoneCuts[j%stoneCuts.length],u,y,v,c,'stone',w,h,d);
}

const ashlarPalette=[0xc6b49c,0xc4b299,0xbdab94,0xcfbfa7,0xcbb89e,0xc3ae93,0xb8a890];
const ribbonPalette=[0xab9c87,0xb3a38c,0xb5a38c,0xb7aa94,0xb29f87];

function archGap(u,bottom,spring,radius) {
  return (lo,hi)=>{
    if(hi<=bottom||lo>=spring+radius)return null;
    const dy=Math.max(0,lo-spring), r=Math.sqrt(radius*radius-dy*dy);
    return [u-r,u+r];
  };
}

function circleGap(u,y,r) {
  return (lo,hi)=>{
    const dy=Math.max(0,lo-y,y-hi);
    if(dy>=r)return null;
    const w=Math.sqrt(r*r-dy*dy);
    return [u-w,u+w];
  };
}

function ashlar(f,w,bottom,top,r,gaps=[]) {
  const heights=[.363,.407,.302,.174,.364,.382,.294,.201];
  for(let row=0,y=bottom;y<top-.04;row++) {
    const hi=Math.min(top,y+heights[row%heights.length]);
    const palette=row%4===3?ribbonPalette:ashlarPalette;
    const openings=gaps.map(g=>g(y,hi)).filter(Boolean).sort((a,b)=>a[0]-b[0]);
    for(let x=-w*.5,i=0;x<w*.5-.025;i++) {
      const right=Math.min(w*.5,x+(i===0?.28+r()*.58:.57+r()*.58));
      let left=x;
      for(const [a,b] of [...openings,[w*.5,w*.5]]) {
        if(b<left)continue;
        const edge=Math.min(right,a), span=edge-left;
        if(span>.045) {
          const damp=y<.58?.88+y*.13:1;
          cutStone(f,(left+edge)*.5,(y+hi)*.5,-.029+(r()-.5)*.022,span-.013,hi-y-.012,.153,
            color(palette[(r()*palette.length)|0],damp*(.97+r()*.065)),(r()*4)|0);
        }
        left=Math.max(left,b);
        if(left>=right)break;
      }
      x=right;
    }
    y=hi;
  }
}

function stringcourse(f,w,y,depth=.12) {
  f.box(0,y-.087,.048,w+.150,.07,.150,0xb1a087);
  f.box(0,y-.022,depth*.44+.02,w+.190,.098,.232,limestone);
  f.box(0,y+.043,depth*.7+.02,w+.240,.039,.266,pale);
}

function archivolt(f,u,y,r,band,v,d,count,base,full=false) {
  const range=full?2*PI:PI, gap=Math.max(.0055,.002/r);
  for(let i=0;i<count;i++) {
    const a=i*range/count+gap,b=(i+1)*range/count-gap;
    const pt=(at,rd)=>[u+Math.cos(at)*rd,y+Math.sin(at)*rd];
    const outline=[pt(a,r),pt((a+b)*.5,r),pt(b,r),pt(b,r+band),pt((a+b)*.5,r+band),pt(a,r+band)];
    const c=color(base,(i===Math.floor(count*.5)&&!full)?1.12:.9+(i*11%9)*.024);
    prism(f,outline,v,d+(i*13%5)*.003,c);
  }
}

function bead(f,u,y,r,v,t,c,full=false) {
  const g=new T.TorusGeometry(r,t,6,full?48:24,full?PI*2:PI);
  f.geo(g,u,y,v,c);g.dispose();
}

function archInset(f,u,bottom,spring,r,depth,col,m) {
  const outline=[[u-r,bottom],[u+r,bottom]];
  for(let j=0;j<=16;j++)outline.push([u+Math.cos(j*PI/16)*r,spring+Math.sin(j*PI/16)*r]);
  prism(f,outline,depth,.024,col,m);
}

function sill(f,u,y,w,depth=.14) {
  cutStone(f,u,y,depth*.48,w,.111,.28,limestone,2);
  f.box(u,y+.065,depth*.62,w+.054,.039,.281,pale);
}

function blindArch(f,u,bottom,spring,r,band=.095,lining=0x85735d) {
  archInset(f,u,bottom+.035,spring,r+.027,-.024,lining,'stone');
  archivolt(f,u,spring,r,band,-.028,.146,r>.27?9:7,limestone);
  for(const s of [-1,1]) {
    const x=u+s*(r+band*.5);
    const n=Math.max(1,Math.ceil((spring-bottom)/.31)), step=(spring-bottom)/n;
    for(let j=0;j<n;j++)cutStone(f,x,bottom+(j+.5)*step,.047,band+.009,step-.008,.145,ashlarPalette[(j+(s<0?2:4))%7],j%4);
    f.box(x,spring-.019,.079,band+.056,.053,.16,pale);
  }
  sill(f,u,bottom,2*(r+band)+.083,.093);
}

function portRelief(f,u,y,v,scale,tone) {
  const line=(x0,y0,x1,y1,t=.024)=>f.rod(u+x0*scale,y+y0*scale,v,u+x1*scale,y+y1*scale,v,t*scale,tone,'metal',6);
  const eye=new T.TorusGeometry(.055*scale,.014*scale,6,14);
  f.geo(eye,u,y+.262*scale,v,tone,'metal');eye.dispose();
  line(0,-.295,0,.215,.029);line(-.166,.089,.166,.089);
  for(const s of [-1,1]){
    line(0,-.295,s*.14,-.266);line(s*.14,-.266,s*.26,-.122);
    line(s*.26,-.122,s*.183,-.161,.034);
  }
}

function chapelRose(f,y) {
  const disc=new T.CircleGeometry(.677,48);
  f.geo(disc,0,y,-.016,0x293b3e,'glass');disc.dispose();
  archivolt(f,0,y,.62,.157,-.035,.136,20,pale,true);
  bead(f,0,y,.622,.042,.119,0xb6a990,true);
  bead(f,0,y,.756,.038,.14,pale,true);
  for(let i=0;i<8;i++){
    const a=i*PI/4;
    const p=(l,s)=>[Math.cos(a)*l-Math.sin(a)*s,y+Math.sin(a)*l+Math.cos(a)*s];
    const lead=[[.097,-.028],[.504,-.026],[.606,-.058],[.624,0],[.606,.058],[.504,.026],[.097,.028]];
    prism(f,lead.map(([l,s])=>p(l,s)),.028,.075,pale);
    // Lobes cradle each aperture rather than painting a rosette onto glass.
    const b=a+PI/8;
    bead(f,Math.cos(b)*.389,y+Math.sin(b)*.389,.141,.014+(i%2)*.014,.072,i%3?limestone:pale,true);
  }
  bead(f,0,y,.109,.028,.105,pale,true);
  f.ball(0,y,.098,.078,.078,.06,0xbeae94,'stone');
}

function chapelGable(f,w,h) {
  const span=w*.5+.025, e=h+.057, peak=h+1.702;
  prism(f,[[-span,h-.04],[span,h-.04],[span,e],[0,peak],[-span,e]],-.265,.26,0xb4a087);
  for(let j=0,y=e;j<5;j++) {
    const hi=Math.min(e+.32*(j+1),peak-.016), l=(peak-y)*span/(peak-e), t=(peak-hi)*span/(peak-e);
    const n=Math.max(2,Math.round(l*2/1.06));
    for(let i=0;i<n;i++) {
      const a=i/n,b=(i+1)/n;
      prism(f,[[(2*a-1)*l+.014,y+.008],[(2*b-1)*l-.014,y+.008],[(2*b-1)*t-.005,hi-.006],[(2*a-1)*t+.005,hi-.006]],-.017,.065,(j===1? ribbonPalette:ashlarPalette)[(i+j)%5]);
    }
    y=hi;
  }
  for(const s of [-1,1]) {
    prism(f,[[s*(span+.09),e-.042],[0,peak-.117],[0,peak-.014],[s*(span+.09),e+.055]],-.039,.211,limestone);
    prism(f,[[s*(span+.118),e-.003],[0,peak-.03],[0,peak+.016],[s*(span+.118),e+.043]],.144,.049,pale);
  }
  const bezel=new T.CircleGeometry(.286,24);
  f.geo(bezel,0,h+.674,.063,0xa7967c);bezel.dispose();
  bead(f,0,h+.674,.283,.041,.089,pale,true);
  portRelief(f,0,h+.679,.115,.64,0x625e4e);
}

export function chapel(k,x,z,seed=79) {
  const w=9.7,d=11.7,h=6.6, f=frontage(k,x,z+d*.5), r=random(seed), mortar=0xa99a84;
  k.box(x,h*.5-.04,z,w-.43,h-.08,d-.39,mortar,'plaster');
  const o={u:0,lo:0,hi:3.42,w:2.17}, rad=o.w*.5, sp=o.hi-rad, roseY=4.64;
  surface(f,w,h,-.164,mortar,[],[o],r);
  fillArch(f,0,sp,rad,-.22,mortar);
  const frontGaps=[archGap(0,0,sp,rad),circleGap(0,roseY,.642),...[-1,1].map(s=>archGap(s*2.78,1.19,2.41,.47))];
  ashlar(f,w,.018,h,r,frontGaps);
  door(f,0,o.w,o.hi,-.145,'door',0x624935,r);
  archivolt(f,0,sp,rad,.202,-.044,.294,15,pale);
  archivolt(f,0,sp,rad+.235,.179,-.049,.205,15,limestone);
  bead(f,0,sp,rad+.207,.038,.18,0xafa086);
  bead(f,0,sp,rad+.432,.031,.129,pale);
  for(const s of [-1,1]){
    const u=s*2.78;
    for(let j=0;j<6;j++) {
      cutStone(f,s*1.183,(j+.52)*sp/6,.09,.196,sp/6-.012,.306,ashlarPalette[(j+2)%7],j%4);
      cutStone(f,s*1.411,(j+.52)*sp/6,.063,.164,sp/6-.012,.226,ribbonPalette[(j+2)%5],j%4);
    }
    f.cyl(s*1.35,1.267,.184,.075,.088,1.978,0xc9baa1,'stone',12);
    for(const [yy,a,b,hh] of [[.219,.105,.093,.077],[.271,.087,.104,.041],[2.248,.128,.078,.092]])
      f.cyl(s*1.35,yy,.183,a,b,hh,pale,'stone',12);
    sill(f,s*1.309,2.304,.477,.218);
    cutStone(f,s*1.312,.155,.139,.468,.231,.393,limestone,2);
    for(let j=0;j<15;j++) {
      const yy=.45+j*.375;
      cutStone(f,s*4.12,yy,.082,j%4===1?.51:.391,.354,.247,ashlarPalette[(j+2)%7],j%4);
    }
    sill(f,s*4.12,.384,.552,.155);
    cutStone(f,s*4.12,.172,.112,.615,.299,.351,ribbonPalette[1],2);
    sill(f,s*4.12,6.058,.638,.173);
    sconce(f,s*1.914,2.27,.123);
    blindArch(f,u,1.23,2.41,.469,.132,0x88755d);
    bead(f,u,2.41,.456,.028,.059,0xb5a589);
    if(s<0) {
      portRelief(f,u,1.98,.052,1.07,0x4e625a);
      for(const [off,h] of [[-.23,.17],[-.119,.095],[.233,.13]]) {
        f.cyl(u+off,1.317,.115,.063,.067,.033,0x78543e,'roof',8);
        f.cyl(u+off,1.33+h*.5,.112,.026,.035,h,0xc5af84,'stone',8);
        f.rod(u+off,1.33+h,.112,u+off-.007,1.352+h,.111,.009,0x524030,'wood',5);
      }
    } else {
      cutStone(f,u,1.49,.04,.49,.318,.13,0xafa083,3);
      const shell=new T.CircleGeometry(.196,18,PI,PI);
      f.geo(shell,u,2.015,.013,0xbba98a);shell.dispose();
      for(let j=0;j<7;j++){
        const a=PI+j*PI/6;
        f.rod(u,2.028,.044,u+.184*Math.cos(a),2.028+.184*Math.sin(a),.044,.015,pale,'stone');
      }
      f.ball(u,2.033,.054,.074,.041,.029,pale,'stone');
    }
  }
  for(let j=0;j<3;j++) {
    const hh=.077+j*.066;
    cutStone(f,0,hh*.5,.365-j*.097,3.03-j*.29,hh,.568-j*.075,ashlarPalette[j],j+1);
  }
  chapelRose(f,roseY);
  stringcourse(f,7.48,5.507,.107);
  for(let j=-5;j<=5;j++)blindArch(f,j*.65,5.598,5.957,.234,.079,j%3===0?0x8d7d65:0x998970);
  for(let j=-10;j<=10;j++)cutStone(f,j*.43,6.34,.093,.127,.137,.22,j%3?pale:limestone,j+10);
  stringcourse(f,w,6.49,.193);
  f.box(0,h-.006,.112,w+.37,.093,.334,pale);
  chapelGable(f,w,h);

  for(let i=1;i<=3;i++){
    const yaw=i*PI*.5, width=i%2?d:w, half=(i%2?w:d)*.5;
    const side=frontage(k,x+Math.sin(yaw)*half,z+Math.cos(yaw)*half,yaw);
    const bays=i%2?[-3.61,-.86,1.37,3.76]:[-2.69,0,2.69];
    side.box(0,h*.5,-.165,width-.06,h,.245,mortar,'plaster');
    const sideGaps=bays.map(u=>archGap(u,3.36,4.66,.324));
    if(i===3)sideGaps.push(()=>[-1.38,2.58]);
    ashlar(side,width,.018,i%2?h-.025:h,r,sideGaps);
    for(const u of i%2?[-width*.38,width*.36]:[-width*.36,width*.36]) {
      // Shallow battered footings belong to the sidewall, not the church approach.
      const W=.61;
      cutStone(side,u,.085,.055,W+.31,.167,.226,ribbonPalette[2],2);
      cutStone(side,u,.234,.061,W+.16,.135,.20,ashlarPalette[1],3);
      prism(side,[[u-W*.5,.302],[u+W*.5,.302],[u+.21,.88],[u-.21,.88]],-.05,.202,ribbonPalette[1]);
      cutStone(side,u,.886,.035,W-.09,.062,.186,pale,2);
    }
    stringcourse(side,width,6.493,.117);
    if(i===2)chapelGable(side,w,h);
    for(const [j,u] of bays.entries()) {
      if(i===3&&u>-1.35&&u<2.55)continue;
      blindArch(side,u,3.37,4.66,.325,.124,0x766552);
      if(j%2===0||i===2) {
        archInset(side,u,3.44,4.66,.242,.008,0x343e3d,'glass');
        for(const s of [-1,0,1])side.rod(u+s*.117,3.45,.047,u+s*.117,4.847,.047,.018,iron);
        side.box(u,4.127,.05,.475,.046,.039,iron,'metal');
      }
    }
  }
  // Rotate the tile field only: its local X ridge now runs along the chapel's Z axis.
  roof(k,x,z,d,w,h,PI*.5,r,'chapel');
  k.block(x-w*.5,x+w*.5,z-d*.5,z+d*.5,h);
}

function towerClock(f,y) {
  const dial=new T.CircleGeometry(.637,36);
  f.geo(dial,0,y,.062,0xcec099);dial.dispose();
  archivolt(f,0,y,.616,.157,-.017,.149,16,limestone,true);
  bead(f,0,y,.627,.028,.113,0x796c57,true);
  for(let j=0;j<12;j++){
    const a=j*PI/6, xx=Math.cos(a), yy=Math.sin(a), l=j%3?.519:.481;
    f.rod(xx*l,y+yy*l,.087,xx*.576,y+yy*.576,.096,j%3?.015:.022,iron);
  }
  f.rod(0,y,.121,.14,y+.297,.121,.025,iron);
  f.rod(0,y,.135,-.317,y+.221,.135,.014,iron);
  f.ball(0,y,.143,.046,.046,.025,0x665546,'metal');
}

export function bellTower(k,x,z,seed=12) {
  const r=random(seed), w=3.85, h=16.92, mortar=0xa79a85;
  k.box(x,5.2,z,w-.26,10.4,w-.26,mortar,'plaster');
  for(let i=0;i<4;i++) {
    const a=i*PI*.5, f=frontage(k,x+Math.sin(a)*w*.5,z+Math.cos(a)*w*.5,a);
    const clock=i===0||i===3, keeper=i===0, againstChapel=i===1;
    const rOpen=.848, sp=13.11, openBottom=11.4;
    const middle=i%2===0?[-.66,.66]:[-.62,.62];
    const gaps=[archGap(0,openBottom,sp,rOpen+.18),...(againstChapel?[]:middle.map(u=>archGap(u,4.23,6.29,.586)))];
    if(keeper)gaps.push(archGap(-.29,.08,1.87,.749));
    if(clock)gaps.push(circleGap(0,9.02,.634));
    else gaps.push(archGap(0,8.11,9.15,.602));
    if(againstChapel)f.box(0,(6.6+openBottom)*.5,-.152,w,openBottom-6.6,.234,mortar,'plaster');
    else f.box(0,openBottom*.5,-.152,w,openBottom,.234,mortar,'plaster');
    f.box(0,14.49,-.141,w,.979,.25,mortar,'plaster');
    for(const s of [-1,1])f.box(s*(w*.5+rOpen)*.5,(openBottom+14.10)*.5,-.142,w*.5-rOpen,14.10-openBottom,.24,mortar,'plaster');
    fillArch(f,0,sp,rOpen,-.234,mortar);
    ashlar(f,w-.50,againstChapel?6.72:.038,14.60,r,gaps);
    for(const y of againstChapel?[7.37,10.63,14.7,15.015]:[3.04,7.37,10.63,14.7,15.015]) stringcourse(f,w,y,.151);
    for(const s of [-1,1])for(let j=againstChapel?17:0;j<36;j++){
      const yy=.24+j*.403;
      const ww=j%2?.267:.395;
      cutStone(f,s*(w*.5-ww*.46),yy,.049,ww,.379,.198,ashlarPalette[(i+j+2)%7],j%4);
    }
    if(!againstChapel)for(const u of middle) {
      blindArch(f,u,4.25,6.29,.456,.128,0x8f7e67);
      archInset(f,u,4.42,6.14,.262,.012,0x81705a,'stone');
      archInset(f,u,4.48,5.64,.114,.044,0x454641,'dark');
      for(const s of [-1,1])cutStone(f,u+s*.147,5.073,.05,.069,1.205,.081,ashlarPalette[4],2);
      archivolt(f,u,5.667,.112,.069,.032,.062,7,limestone);
      for(let j=0;j<7;j++) f.tilt(u,4.576+j*.148,.090,.196,.054,.047,color(iron,1.11+(j%3)*.165),'metal',-.64);
    }
    if(keeper){
      blindArch(f,-.29,.113,1.87,.57,.176,0x73634f);
      door(f,-.29,1.14,2.437,-.085,'door',0x546259,r);
      cutStone(f,-.29,.052,.148,1.61,.103,.331,ribbonPalette[1],3);
      cutStone(f,.98,1.12,.07,.385,1.20,.17,0xb6a58a,3);
      for(let j=0;j<8;j++)f.box(.988-(j%3?.043:.017),.698+j*.116,.164,j%3?.142:.218,.017,.011,0x6d6458);
      portRelief(f,.98,1.542,.163,.36,0x6e6b55);
    }
    if(clock)towerClock(f,9.02);
    else blindArch(f,0,8.13,9.15,.459,.142,0x83745e);

    // Clear opening and a shallow embrasure leave the bell visible through the rails.
    archivolt(f,0,sp,rOpen,.169,-.04,.208,13,pale);
    bead(f,0,sp,rOpen+.195,.036,.125,0xb7a88e);
    for(const s of [-1,1]) {
      const u=s*(rOpen+.092);
      for(let j=0;j<5;j++)cutStone(f,u,openBottom+(j+.5)*(sp-openBottom)/5,.069,.185,(sp-openBottom)/5-.009,.221,ashlarPalette[(j+2)%7],j%4);
      f.box(u,sp-.044,.099,.293,.108,.266,pale);
    }
    sill(f,0,openBottom,2.042,.182);
    for(let j=-3;j<=3;j++)f.rod(j*.221,11.46,.065,j*.221,12.19,.065,.016,iron);
    f.box(0,12.19,.077,1.67,.056,.048,iron,'metal');
    for(let j=-5;j<=5;j++)cutStone(f,j*.313,14.53,.109,.15,.168,.209,limestone,j+6);
  }
  k.box(x,13.8,z,3.55,.184,.412,oak,'wood');
  k.rod(x,13.8,z,x,13.35,z,.066,0x65533f);
  k.cyl(x,13.02,z,.25,.45,.63,0x7c623d,'metal',20);
  k.cyl(x,12.71,z,.46,.54,.107,0x917650,'metal',20);
  k.sphere(x,12.58,z,.082,.092,.082,0x65543c,'metal',2);
  const base=15.0;
  k.box(x,base+.11,z,w+.46,.22,w+.46,limestone);
  k.cyl(x,base+(h-base)*.5,z,.21,3.02,h-base,0xa5715b,'roof',4,PI*.25);
  for(let j=0;j<7;j++) k.cyl(x,base+.14+j*.248,z,2.93-j*.36,2.98-j*.36,.039,terraShades[(j+1)%8],'roof',4,PI*.25);
  k.rod(x,h-.04,z,x,h+.63,z,.039,iron);
  k.rod(x-.232,h+.41,z,x+.232,h+.41,z,.031,iron);
  k.block(x-w*.5,x+w*.5,z-w*.5,z+w*.5,h);
}

export function loggia(k,x,z) {
  const f=frontage(k,x,z), rng=random(6137);
  const lime=0xc69687, wash=0xd2a395, carved=0xdbcaad, rubble=0xaf9d82, timber=0x61483c, bronze=0x987647;
  const pitch=2.46, front=1.51, spring=2.66, rad=1.01, lintel=4.48, eave=4.95;
  const block=(u0,u1,v0,v1,top,bottom=0)=>k.block(x+u0,x+u1,z+v0,z+v1,top,bottom);

  // The flags are nearly flush with the street, not a step across the openings.
  k.withArt('harbor/paving/salt-loggia',()=>{
    f.box(0,-.028,-.033,7.72,.026,3.76,0x8e7b67,'pave');
    for(let j=0;j<7;j++)for(let i=0;i<11;i++) {
      const lo=-3.89+i*.706, offset=j%2?.16:0;
      const left=Math.max(-3.85,lo+offset-(i===0?offset:0));
      const right=Math.min(3.85,lo+.706+(i===10?.024:offset));
      f.box((left+right)*.5,.013,-1.69+j*.507,right-left-.013,.022,.494,
        color(stoneShades[(i+2*j)%6],.79+rng()*.13),'pave');
    }
    for(let i=-5;i<=5;i++)f.box(i*.707,.011,1.815,.692,.026,.390,i%3?rubble:limestone,'pave');
  });
  // A soft upward bounce from the pale court stones lifts the arch returns
  // without putting a light pool on the piazza or flattening the rear wall.
  const courtBounce=new T.SpotLight(0xffe7cf,8.2,4.3,.86,.76,2);
  courtBounce.name='Salt loggia / reflected court daylight';
  courtBounce.position.set(x-.72,.36,z+2.14);
  courtBounce.target.position.set(x-.41,2.83,z+.94);
  k.world.add(courtBounce,courtBounce.target);

  // Four ashlar supports carry a continuous extruded wall above the open bays.
  for(let i=0;i<4;i++) {
    const u=(i-1.5)*pitch;
    f.box(u,1.25,front,.38,2.50,.38,rubble);
    cutStone(f,u,.104,front,.61,.205,.714,rubble,i);
    cutStone(f,u,.228,front,.571,.069,.662,carved,i);
    f.box(u,.289,front,.502,.064,.607,limestone);
    for(let j=0;j<7;j++) {
      const h=(2.51-.313)/7;
      cutStone(f,u,.313+(j+.5)*h,front,.451+(j%3)*.012,h-.011,.46,
        ashlarPalette[(i*2+j)%7],i+j);
    }
    f.box(u,2.522,front,.504,.079,.506,limestone);
    f.box(u,2.593,front,.576,.065,.561,carved);
    cutStone(f,u,2.648,front,.617,.051,.593,carved,i+1);
    block(u-.305,u+.305,front-.357,front+.357,.316);
    block(u-.233,u+.233,front-.232,front+.232,2.493,.316);
    block(u-.309,u+.309,front-.296,front+.296,2.676,2.493);
  }
  for(const [i,u] of [-pitch,0,pitch].entries())k.withArt(`harbor/arch/salt-loggia-${['west','center','east'][i]}`,()=>{
    const left=u-pitch*.5,right=u+pitch*.5,r=rad+.018;
    const outline=[[left,lintel],[right,lintel],[right,spring-.043],[u+r,spring-.043]];
    for(let i=0;i<=26;i++) {
      const a=i*PI/26;outline.push([u+r*Math.cos(a),spring+r*Math.sin(a)]);
    }
    outline.push([u-r,spring-.043],[left,spring-.043]);
    prism(f,outline,1.296,.426,lime,'plaster');
    archivolt(f,u,spring,rad,.183,1.273,.515,13,carved);
    bead(f,u,spring,rad+.199,1.792,.026,limestone);
    bead(f,u,spring,rad+.017,1.798,.019,0xc1ad92);
    cutStone(f,u,spring+rad+.136,1.779,.136,.246,.096,carved,2);

    // Stepped bounds stay outside the visible arch instead of plugging it.
    const bands=[.035,.30,.56,.77,.91,rad];
    for(let i=0;i<bands.length-1;i++) {
      const gap=Math.sqrt(rad*rad-bands[i]*bands[i]);
      block(left,u-gap,1.285,1.784,spring+bands[i+1],spring+bands[i]);
      block(u+gap,right,1.285,1.784,spring+bands[i+1],spring+bands[i]);
    }
  });
  // Close only the joints between the outer piers and the side returns.
  for(const s of [-1,1])f.box(s*3.79,3.564,front,.20,1.832,.426,lime,'plaster');
  block(-3.89,3.89,1.296,1.812,eave,spring+rad);
  f.box(0,4.411,front,7.80,.207,.476,wash,'plaster');
  for(const [y,w,h,d,v,c] of [[4.49,7.94,.078,.523,1.53,limestone],[4.585,7.98,.121,.595,1.54,carved],[4.713,8.07,.086,.653,1.55,carved]])
    f.box(0,y,v,w,h,d,c);
  f.box(0,4.818,front,7.72,.145,.487,wash,'plaster');
  for(let i=-11;i<=11;i++)cutStone(f,i*.331,4.642,1.794,.124,.092,.133,i%3?limestone:carved,i+12);

  // Setback rear plaster and two small, genuinely open grated side vents.
  f.box(0,2.449,-1.755,7.76,4.898,.351,0x8b7964,'plaster');
  f.box(0,.285,-1.569,7.69,.539,.084,0x94846d);
  f.box(0,.586,-1.523,7.74,.083,.145,0xb29e82);
  block(-3.888,3.888,-1.931,-1.491,eave);
  for(const s of [-1,1]) {
    const side=frontage(k,x+s*3.89,z,s*PI*.5);
    const v0=-1.79,v1=1.471,v=s*.40,lo=1.24,hi=2.41,half=.56;
    const panel=(a,b,y0,y1)=>{
      side.box(-s*(a+b)*.5,(y0+y1)*.5,-.156,b-a,y1-y0,.312,lime,'plaster');
      block(s>0?3.578:-3.89,s>0?3.89:-3.578,a,b,y1,y0);
    };
    panel(v0,v1,0,lo);
    panel(v0,v1,hi,eave);
    panel(v0,v-half,lo,hi);
    panel(v+half,v1,lo,hi);
    cutStone(side,-s*v,lo-.04,-.015,1.34,.137,.447,carved,2);
    cutStone(side,-s*v,hi+.045,-.015,1.37,.162,.402,carved,0);
    for(const t of [-1,1])for(let j=0;j<3;j++)
      cutStone(side,-s*v+t*.613,lo+(j+.5)*(hi-lo)/3,-.011,.144,.37,.383,ashlarPalette[(j+2)%7],j);
    for(let i=-3;i<=3;i++) {
      const zz=v+i*.153;
      side.rod(-s*zz,lo,-.116,-s*zz,hi,-.116,.018,iron);
      const barX=s*(3.89-.116);
      block(barX-.019,barX+.019,zz-.019,zz+.019,hi,lo);
    }
    side.box(-s*v,1.803,-.116,1.143,.035,.043,iron,'metal');
    side.box(0,4.59,-.06,3.79,.132,.382,carved);
    side.box(0,4.719,-.066,3.84,.075,.399,limestone);
    prism(side,[[-1.864,4.926],[1.864,4.926],[0,5.674]],-.252,.23,lime,'plaster');
    for(let j=0;j<4;j++) {
      const yy=.15+j*.209;
      cutStone(side,-s*(1.24-(j%2)*.064),yy,-.004,.426,.192,.132,ashlarPalette[j],j);
    }
  }
  // Dark joists and the undersides of the barrelling tile eaves are solid geometry.
  f.box(0,4.871,0,7.86,.089,4.21,0x826450,'wood');
  for(let i=-8;i<=8;i++)f.box(i*.464,4.732,-.12,.128,.180,3.52,i%3?timber:0x715442,'wood');
  for(const v of [-1.533,-.11,1.286]) {
    f.box(0,4.601,v,7.68,.229,.211,timber,'wood');
    f.box(0,4.467,v,7.66,.046,.256,0x755747,'wood');
  }
  block(-3.89,3.89,-1.92,1.73,4.917,4.47);
  roof(k,x,z,7.72,3.72,eave,0,rng,'chapel');

  const rear=frontage(k,x,z-1.577);
  blindArch(rear,-2.45,.05,2.154,.744,.151,0x514538);
  door(rear,-2.45,1.45,2.881,.016,'door',0x556058,rng);
  sconce(rear,-1.16,2.708,.104);
  sconce(rear,1.16,2.708,.104);
  cutStone(rear,0,2.377,.073,1.375,.928,.149,0x9f8a70,3);
  cutStone(rear,0,2.377,.155,1.219,.767,.068,0x536059,1);
  // Hand-forged weights-and-measures badge: balance beam, hooks and two pans.
  const mark=(a,b,c,d,t=.021)=>rear.rod(a,b,.218,c,d,.218,t,bronze,'metal',7);
  mark(0,2.153,0,2.651,.036);mark(-.454,2.514,.454,2.514,.031);
  mark(-.139,2.144,.139,2.144,.029);
  for(const s of [-1,1]) {
    const u=s*.35;
    mark(u,2.51,u-.109,2.303,.012);mark(u,2.51,u+.109,2.303,.012);
    rear.cyl(u,2.282,.217,.131,.068,.045,bronze,'metal',14);
  }

  // Sheltered salt counter and linen sacks stay against the back wall.
  k.withArt('harbor/prop/salt-loggia-counter',()=>{
    const counter=2.55, at=-1.111;
    for(const a of [-.636,.636])for(const b of [-.245,.245])
      f.box(counter+a,.452,at+b,.098,.903,.112,timber,'wood');
    f.box(counter,.247,at,1.36,.104,.556,timber,'wood');
    f.box(counter,.779,at,1.36,.177,.556,0x79604c,'wood');
    for(let j=0;j<5;j++)f.box(counter,.909,at+(j-2)*.136,1.511,.092,.131,color(0x8c6c51,.86+rng()*.21),'wood');
    for(const [u,v,sz] of [[2.215,-1.141,1],[2.627,-1.191,.88],[2.865,-.987,.77]]) {
      f.ball(u,1.122,v,.177*sz,.183*sz,.145*sz,0xb6a386,'fabric',2);
      f.ball(u-.015,1.127+.178*sz,v,.051*sz,.085*sz,.044*sz,0xc4b394,'fabric',1);
      f.rod(u-.061,1.13+.177*sz,v,u+.041,1.153+.177*sz,v,.015,0x7b634a,'wood');
    }
    block(counter-.757,counter+.757,at-.341,at+.341,1.05);
  });
}

export function streetSign(k,x,y,z,yaw,text,sub='',theme='cream',w=1.48,h=.359){applique(k,frontage(k,x,z,yaw),0,y,0,w,h,text,sub,theme);}

const HARBOR_ARTWORKS = {
  fresco: {
    width: 640,
    height: 480,
    roughness: 0.90,
    draw(ctx, w, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
      sky.addColorStop(0, '#d8be92');
      sky.addColorStop(1, '#e8d4b0');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      const sea = ctx.createLinearGradient(0, h * 0.56, 0, h);
      sea.addColorStop(0, '#5a8f90');
      sea.addColorStop(1, '#39696f');
      ctx.fillStyle = sea;
      ctx.fillRect(0, h * 0.56, w, h * 0.44);
      ctx.fillStyle = '#e4ad54';
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.28, h * 0.14, 0, PI * 2);
      ctx.fill();
      // Stylized coastal headland and lighthouse
      ctx.fillStyle = '#a96c4d';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.64);
      ctx.lineTo(w * 0.34, h * 0.52);
      ctx.lineTo(w * 0.44, h * 0.64);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#dfd1b6';
      ctx.fillRect(w * 0.22, h * 0.26, w * 0.06, h * 0.30);
      ctx.fillStyle = '#9c523b';
      ctx.fillRect(w * 0.21, h * 0.23, w * 0.08, h * 0.04);
      // Warm weathered fresco border
      ctx.strokeStyle = '#9f6b4b';
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, w - 28, h - 28);
    },
  },
  cantina: {
    width: 480,
    height: 640,
    roughness: 0.84,
    draw(ctx, w, h) {
      ctx.fillStyle = '#dfcfb0';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#5a382c';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 18, w - 36, h - 36);
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, w - 56, h - 56);
      ctx.fillStyle = '#9e4e38';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.50, w * 0.19, h * 0.16, 0, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = '#56694a';
      ctx.beginPath();
      ctx.arc(w * 0.36, h * 0.60, 26, 0, PI * 2);
      ctx.arc(w * 0.64, h * 0.60, 22, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f2820';
      ctx.textAlign = 'center';
      ctx.font = 'bold 36px Georgia, serif';
      ctx.fillText('CANTINA N. 07', w * 0.5, 96, w - 80);
      ctx.font = 'bold 20px Georgia, serif';
      ctx.fillStyle = '#7b3e2d';
      ctx.fillText('VINO  ·  OLIO', w * 0.5, h - 54, w - 80);
    },
  },
  emporio: {
    width: 480,
    height: 640,
    roughness: 0.84,
    draw(ctx, w, h) {
      ctx.fillStyle = '#ded2b6';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#355f64';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 18, w - 36, h - 36);
      ctx.strokeStyle = '#b48746';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, w - 56, h - 56);
      ctx.strokeStyle = '#2d555a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.48, w * 0.24, 0, PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#d39f41';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.48, w * 0.08, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = '#244147';
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px Georgia, serif';
      ctx.fillText('EMPORIO MARITTIMO', w * 0.5, 96, w - 76);
      ctx.font = 'bold 18px Georgia, serif';
      ctx.fillStyle = '#8b6232';
      ctx.fillText('RETI  ·  CORDE  ·  SALE', w * 0.5, h - 54, w - 76);
    },
  },
};

function createHeritageMaterial(paintTexture, artKey, pending) {
  const spec = HARBOR_ARTWORKS[artKey];
  let map;
  if (paintTexture === paintMapTexture) {
    const p = new Promise((resolve, reject) => {
      map = new T.TextureLoader().load(`/art/harbor/${artKey}.jpg`, resolve, undefined, reject);
    });
    if (pending) pending.push(p);
    if (map) {
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 16;
    }
  } else {
    map = paintTexture(spec.width, spec.height, ctx => spec.draw(ctx, spec.width, spec.height), { anisotropy: 16 });
  }
  const mat = new T.MeshStandardMaterial({
    map,
    roughness: spec.roughness,
    metalness: 0.0,
  });
  mat.name = `Ember Quay / heritage art (${artKey})`;
  return mat;
}

// Mounts offline Mediterranean heritage artwork inside a recessed stone or oak
// wall frame. Strictly decorative: adds zero collision blocks.
export function framedArtwork(k, x, y, z, yaw, w, h, artKey, {style = 'wood', pending} = {}) {
  const f = frontage(k, x, z, yaw);
  const isStone = style === 'stone';
  const mat = createHeritageMaterial(k.paintTexture, artKey, pending);

  // Solid recessed backing seated into the wall behind the opening (v = -0.025..0.033)
  f.box(0, y, 0.004, w, h, 0.058, isStone ? 0xbaa88c : 0x45352a, isStone ? 'stone' : 'wood');

  // Artwork plane seated inside the recess, 15mm proud of backing (zero Z-fighting)
  const plane = new T.Mesh(new T.PlaneGeometry(w, h), mat);
  plane.name = `Ember Quay / framed artwork (${artKey})`;
  plane.position.set(f.px(0, 0.048), y, f.pz(0, 0.048));
  plane.rotation.y = yaw;
  plane.receiveShadow = true;
  const art=artCatalogFor(k.world);
  if(art)plane.userData.artAuditRanges=[art.record('geometry',{
    part:'framed-artwork',designKey:artKey,first:0,count:plane.geometry.index.count,
    firstVertex:0,vertexCount:plane.geometry.attributes.position.count,material:mat.name,materialSlot:0,
  })];
  k.world.add(plane);

  if (isStone) {
    // Carved limestone architectural niche surround (protrudes to v = 0.114)
    const bw = 0.125, tw = 0.036, ow = bw - tw, bd = 0.139, vMid = 0.0445;
    for (const s of [-1, 1]) {
      f.box(s * (w * 0.5 + tw + ow * 0.5), y, vMid, ow, h + bw * 2, bd, limestone, 'stone');
      f.box(s * (w * 0.5 + tw * 0.5), y, 0.061, tw, h, 0.054, pale, 'stone');
    }
    f.box(0, y + h * 0.5 + bw * 0.5, vMid, w + tw * 2, bw, bd, limestone, 'stone');
    f.box(0, y - h * 0.5 - bw * 0.5, vMid, w + tw * 2, bw, bd, limestone, 'stone');
    // Subtle top cornice cap and bottom limestone sill with corbels
    f.box(0, y + h * 0.5 + bw + 0.042, 0.078, w + bw * 2 + 0.18, 0.084, 0.156, pale, 'stone');
    f.box(0, y - h * 0.5 - bw - 0.044, 0.084, w + bw * 2 + 0.20, 0.088, 0.168, pale, 'stone');
    for (const s of [-1, 1]) {
      f.box(s * (w * 0.34), y - h * 0.5 - bw - 0.135, 0.062, 0.12, 0.10, 0.124, limestone, 'stone');
    }
  } else {
    // Weathered oak poster display case with protective top drip-cap & brass pins
    const bw = 0.076, tw = 0.028, ow = bw - tw, bd = 0.119, vMid = 0.0345;
    const frameWood = 0x5c4435, innerTrim = 0x7f6249;
    for (const s of [-1, 1]) {
      f.box(s * (w * 0.5 + tw + ow * 0.5), y, vMid, ow, h + bw * 2, bd, frameWood, 'wood');
      f.box(s * (w * 0.5 + tw * 0.5), y, 0.053, tw, h + tw * 2, 0.038, innerTrim, 'wood');
    }
    f.box(0, y + h * 0.5 + tw + ow * 0.5, vMid, w + tw * 2, ow, bd, frameWood, 'wood');
    f.box(0, y - h * 0.5 - tw - ow * 0.5, vMid, w + tw * 2, ow, bd, frameWood, 'wood');
    f.box(0, y + h * 0.5 + tw * 0.5, 0.053, w, tw, 0.038, innerTrim, 'wood');
    f.box(0, y - h * 0.5 - tw * 0.5, 0.053, w, tw, 0.038, innerTrim, 'wood');
    // Subtle sloped timber weather-cap above poster
    f.box(0, y + h * 0.5 + bw + 0.024, 0.062, w + bw * 2 + 0.08, 0.046, 0.124, 0x4b382c, 'wood');
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      f.ball(sx * (w * 0.5 + bw * 0.5), y + sy * (h * 0.5 + bw * 0.5), 0.098, 0.016, 0.016, 0.012, 0xa8844c, 'metal');
    }
  }
}
