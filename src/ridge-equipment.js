import * as T from 'three';
import {brushes,coverFaces} from './cover-art.js';

const steel=0x586e80, edge=0x364c5e, white=0xd5e3e7, amber=0xff893a;
const finishes={
  thermal:[0xf48a38,white],
  sampler:[0x89bdc4,0x217184],
  receiver:[0xc8d8e1,0x43779c],
  stores:[0x8298af,0xf9ad45],
};

// Point the rotor along the local normal of the face, not world up.
const fanRim=new T.TorusGeometry(.72,.035,5,28);
const fanBack=new T.CircleGeometry(.717,28);
const fanHub=new T.CylinderGeometry(.157,.18,.014,16).rotateX(Math.PI/2);
function fan(f,u,y,spin=1) {
  f.geo(fanBack,u,y,.003,edge,'metal');
  f.geo(fanRim,u,y,-.014,white,'metal');
  for(let i=0;i<9;i++){
    const a=i*Math.PI*2/9;
    f.tilt(u+.393*Math.cos(a),y+.393*Math.sin(a),.008,.52,.14,.007,0x7993a3,'metal',0,a+.38*spin);
  }
  f.geo(fanHub,u,y,.017,amber,'metal');
  for(const a of [0,Math.PI/3,-Math.PI/3])f.tilt(u,y,.015,1.416,.027,.005,steel,'metal',0,a);
}

function radiator(f,twin) {
  const u=f.angle===Math.PI||f.angle===Math.PI/2?.89:-.89, y=1.31;
  fan(f,u,y);
  if(twin){
    fan(f,-u,y,-1);
    for(const s of [-1,1]){
      f.box(s*.88,.447,.002,1.46,.122,.017,edge,'metal');
      for(let j=-5;j<=5;j++)f.tilt(s*.88+j*.123,.448,.012,.056,.105,.009,amber,'metal',0,-.37);
    }
    return;
  }
  f.box(-u,y,.001,1.36,1.48,.01,steel,'metal');
  for(let j=-4;j<=4;j++)f.tilt(-u,y+j*.15,.008,1.28,.077,.012,white,'metal',.18);
  for(const s of [-1,1])f.box(-u+s*.47,y,.018,.038,1.44,.012,edge,'metal');
  for(let i=0;i<6;i++)f.tilt(-u-.33+.13*i,.407,.001,.057,.16,.018,edge,'metal',0,-.41);
}

function survey(ctx,site) {
  const {rect,path,ellipse,text,fade,grain}=brushes(ctx);
  if(site==='aurora'){
    rect(fade('#263a67','#486b90'),0,0,640,320);
    for(let i=0;i<30;i++)ellipse('#c3ede9',27+(i*83)%598,18+(i*49)%171,i%3?1.4:2.5);
    for(let i=0;i<62;i++){
      const x=216+i*7, y=98+36*Math.sin(i*.115)+11*Math.sin(i*.32);
      rect(fade('#66ffbb00',i%20<9?'#68d8cb':'#57afa9',y-127,y),x,y-127,9,129);
    }
    path('#b1d2de','M0 238L133 167L223 221L340 155L382 183L463 126L640 212V320H0Z');
    path('#254665','M0 266L128 180L85 242L183 222L245 258L341 163L310 226L366 192L407 231L463 133L470 195L576 177L640 234V320H0Z');
  }else if(site==='shelf'){
    rect(fade('#457895','#ffbb83'),0,0,640,320);
    ellipse('#ffdea0',372,145,51);
    path('#cff0ec','M0 260V140L77 106L194 128L238 207H356L425 134L560 58L640 86V260Z');
    path('#79b6c6','M0 156L71 133L165 151L190 213H395L486 142L555 95L640 113V320H0V156');
    for(let i=0;i<8;i++)rect('#edf9fb',415+31*i,185-i*10,10+i,80);
    rect('#236181',0,206,640,120);
    for(let i=0;i<39;i++)rect(i%4?'#89c5ca':'#fdd8a7',(i*13%45)*14,209+(i*19)%49,19+(i%5)*12,3);
  }else{
    rect(fade('#2f799a','#86cbce'),0,0,640,320);
    ellipse('#ffbd5a',491,89,54);
    path('#a0ccd3','M0 219L110 106L168 154L244 91L400 216L508 159L640 271V320H0Z');
    path('#f6fbef','M0 268L180 167L222 190L350 45L518 211L554 188L650 286V322H0Z');
    path('#5793a4','M350 45L361 127L305 185L331 176L280 239L387 151L447 214L425 160Z M180 167L135 224L181 211L212 199Z');
    path('#286281','M0 234L95 195L173 236L294 207L427 247L525 202L640 248V324H0Z');
  }
  text('#e9f6e5',site==='shelf'?'ICE SHELF':site==='aurora'?'AURORA':'ICE CORE',30,63,41);
  text('#c1f0ef',site==='aurora'?'POLAR SURVEY':'GLACIER SURVEY',32,94,19);
  for(let i=0;i<22;i++)rect('#e3f1e6',31+i*27,274,3,i%5?12:22);
  grain(326);
}

function gauges(ctx) {
  const {ellipse,path,rect,text,grain}=brushes(ctx);
  rect('#e0e5da',0,0,640,320);
  for(const [i,title] of ['WIND','TEMP','RH'].entries()){
    const x=122+i*198;
    ellipse('#5f7887',x,134,88); ellipse('#354c5c',x,134,79);
    for(let j=-10;j<=10;j++){
      const a=j*.227;
      ellipse(j>7?'#ffa055':'#dfebe6',x+66*Math.sin(a),134-66*Math.cos(a),j%5?2:4);
    }
    const a=[.42,-1.12,1.4][i];
    path('#ffac58',`M${x} 134l${55*Math.sin(a)} ${-55*Math.cos(a)}`,6);
    ellipse('#e5efdf',x,134,8);
    text('#3e6477',title,x-37,263,24);
  }
  grain(63);
}

function specimens(ctx){
  const {rect,ellipse,text,fade,grain}=brushes(ctx);
  rect(fade('#264f6a','#4c8b9b'),0,0,640,320);
  for(let i=0;i<6;i++){
    const x=24+101*i;
    rect('#263d51',x,19,86,274,9);
    rect(fade('#ccf0ef','#639bb5',40,243),x+15,45,56,212,14);
    for(let j=0;j<7;j++)rect('#fffde677',x+15,51+(44*j+i*31)%192,56,3+j%4*2);
    rect('#fffef56b',x+24,58,8,188,4);
    for(const y of [27,248])rect('#b0ccd7',x+8,y,70,22,5);
    rect('#e7903c',x+9,31,68,7);
    ellipse('#b2ece5',x+14,282,4);
    text('#effef9','FP • 0'+(i+1),x+25,288,15,55);
  }
  grain(614);
}

function moduleFace(f,atlas,kind,accent,len,h,site) {
  if(kind==='thermal'){
    radiator(f,site==='twin');
  }else if(kind==='sampler'){
    const open=f.angle===Math.PI;
    atlas.panel(f,0,h*.5,.008,len-.88,1.56,open?'ice-cores':site,open?specimens:ctx=>survey(ctx,site),{bevel:.015});
    for(const s of [-1,1]){
      f.box(s*(len/2-.42),h*.5,.008,.062,1.63,.02,accent,'metal');
      f.box(0,h*.5+s*.807,.008,len-.78,.066,.018,white,'metal');
    }
  }else if(kind==='receiver'){
    // The central weather placard and the wolf stencil have a quiet backing.
    for(const s of [-1,1]){
      f.box(s*(len/2-.49),1.28,.005,.17,1.92,.018,accent,'metal');
      for(let i=0;i<4;i++)f.box(s*(len/2-.49),.53+i*.14,.015,.17,.04,.012,white,'metal');
    }
  }else{
    for(const s of [-1,1]){
      const u=s*len*.21;
      f.box(u,1.29,.001,len*.404,1.95,.01,0xa4b9c2,'metal');
      for(const b of [-1,1]){
        const a=u+b*.51;
        f.box(a,1.29,.009,.062,1.86,.012,steel,'metal');
        for(const y of [.61,1.94])f.box(a,y,.012,.16,.09,.015,edge,'metal');
      }
      f.box(u,1.16,.01,.48,.13,.015,edge,'metal');
      f.box(u,1.17,.017,.31,.048,.01,amber,'metal');
    }
    atlas.panel(f,0,1.62,.021,1.32,.54,site,ctx=>{
      const {rect,text}=brushes(ctx);
      rect('#2b4b61',0,0,640,320);
      rect('#f2b368',0,0,640,24);
      ctx.textAlign='center';
      text('#ecf6ff',site,320,175,146,560);
      text('#c2dce4','FIELD STORES',320,266,61);
    },{tw:320,th:128,bevel:.009});
  }
}

export function equipment(k,atlas,[x,z,w,d,h,kind,site='glacier']){
  const [paint,accent]=finishes[kind];
  k.block(x-w/2,x+w/2,z-d/2,z+d/2,h);
  if(!atlas)return;
  // Recess the sheet metal inside the collision corners. The frames, snow
  // cap and fan surround stay at the original edge even at crouch height.
  k.box(x,h*.5,z,w-.012,h,d-.012,paint,'metal');
  k.box(x,h-.03,z,w+.018,.082,d+.018,white,'pave');
  k.box(x,.12,z,w,.24,d,edge,'metal');
  for(const sx of [-1,1])for(const sz of [-1,1]){
    k.box(x+sx*(w/2-.08),h/2,z+sz*(d/2-.08),.16,h-.07,.16,steel,'metal');
  }
  coverFaces(k,[x,z,w,d,h],(f,len,top,long)=>{
    f.box(0,h-.17,0,len-.34,.119,.02,accent,'metal');
    // Folded flashing and latches give the service bays a real edge in profile.
    f.box(0,h-.095,.019,len-.32,.053,.056,steel,'metal');
    f.box(0,.211,.012,len-.33,.064,.057,steel,'metal');
    for(const side of [-1,1]){
      const u=side*(len/2-.078);
      for(const y of [.31,h-.32]){
        f.box(u,y,.021,.121,.167,.055,edge,'metal');
        f.rod(u,y,.044,u,y,.065,.034,white,'metal',6);
      }
      if(long){
        const latch=side*(len/2-.275);
        f.box(latch,1.19,.002,.118,.38,.029,steel,'metal');
        f.box(latch,1.17,.021,.074,.225,.024,edge,'metal');
        f.box(latch,1.28,.036,.096,.055,.019,amber,'metal');
      }
    }
    if(long)moduleFace(f,atlas,kind,accent,len,h,site);
    else if(kind==='receiver'){
      atlas.panel(f,0,1.42,.009,1.81,.91,'weather',gauges,{tw:448,th:224,bevel:.009});
      for(let i=0;i<4;i++)f.tilt(0,.52+i*.095,.019,1.53,.048,.081,steel,'metal',.34);
      for(const s of [-1,1])f.box(0,1.42+s*.47,.014,1.81,.042,.049,steel,'metal');
    }else{
      f.box(0,1.38,.001,1.56,1.44,.012,edge,'metal');
      if(kind==='sampler'){
        for(let i=-2;i<=2;i++)f.box(i*.28,1.38,.008,.23,1.32,.012,white,'metal');
        f.box(0,1.03,.016,1.56,.12,.008,accent,'metal');
      }else{
        for(let i=-4;i<=4;i++)f.tilt(0,1.38+i*.145,.029,1.46,.089,.081,kind==='stores'?0x9aafbc:0xb5744a,'metal',.39);
      }
    }
  });
}
