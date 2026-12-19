import * as T from 'three';
import {coverFaces} from './cover-art.js';

const cream=0xf1d39d, ochre=0xb67145, gold=0xf2b955, red=0xb04d32;
const ink=0x274c60, jade=0x207470, mint=0x66b5a4;
const stones={
  sun:    {edge:red, trim:gold, ashlar:[0xc27949,0xcc905e,0xd3965b,0xdca76e]},
  spring: {edge:jade,trim:mint, ashlar:[0xe3bb87,0xd3a67b,0xe1b386,0xd1a17c]},
  moon:   {edge:ink, trim:cream,ashlar:[0x986953,0xac7150,0xab775e,0xa77559]},
  stair:  {edge:0x9c402c,trim:cream,ashlar:[0xac6041,0xc97751,0xcc794d,0xc1704e]},
};
export const masonryTints=kind=>stones[kind].ashlar;

// Shallow carved pieces use the same weathering and cast shadows as the
// sandstone. Reuse the profiles for each orientation, including end faces.
const coin=new T.CylinderGeometry(1,.96,1,24).rotateX(Math.PI/2);
const leaf=profile([[0,0],[-.35,.25],[-.48,.57],[0,1],[.48,.57],[.35,.25]]);
const feather=profile([[-.48,0],[.48,.12],[.34,.91],[-.38,1]]);
function profile(points) {
  const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
  return new T.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false});
}
function disc(f,u,y,z,r,c){
  f.geo(coin,u,y,z,c,'stone',r,r,.012);
}
function fan(f,u,y,z,w,h,angle,c,part=leaf){
  f.geo(part,u,y,z,c,'stone',w,h,.009,angle);
}

function wingedSun(f,len,long,variant) {
  const cy=1.31;
  if(long&&variant==='dawn'){
    // A rising disc at the eastern colonnade, below the long court wings.
    for(let j=-5;j<=5;j++){
      const a=j*Math.PI/10;
      fan(f,Math.sin(a)*.49,1.01+Math.cos(a)*.49,-.006,.19,j%2?.41:.57,-a,j%2?red:gold);
    }
    disc(f,0,1.01,.003,.49,red);
    disc(f,0,1.01,.01,.42,gold);
    for(let j=0;j<4;j++)f.box(0,.52+j*.13,.015,len-1.72+.37*j,.105,.014,j%2?jade:ink);
    return;
  }else if(long){
    // Each feather is a separate cut stone, swept up from the solar disc.
    const span=(len-.94)/2;
    for(const s of [-1,1]){
      for(let i=0;i<8;i++){
        const t=(i+.5)/8, x=(.25+span*t)*s, y=cy+.08+t*t*.47;
        fan(f,x,y,-.009,.119*span,.78-.44*t,Math.PI+s*.34,i%2?jade:ink,feather);
        fan(f,x,y+.035,.001,.119*span,.32-.12*t,Math.PI+s*.34,i%2?gold:red,feather);
      }
      for(let i=0;i<4;i++){
        const a=i/4,b=(i+1)/4;
        const y=cy+.105+.47*(a*a+b*b)*.5;
        f.tilt(s*(.25+span*(a+b)*.5),y,.009,Math.hypot(span/4,.47*(b*b-a*a))+.006,.075,.012,cream,'stone',0,
          s*Math.atan2(.47*(b*b-a*a),span/4));
      }
    }
  }else{
    for(let i=0;i<12;i++){
      const a=Math.PI*i/6;
      fan(f,Math.sin(a)*.33,cy+Math.cos(a)*.33,-.009,.16,i%2?.22:.36,-a,i%2?cream:red);
    }
  }
  disc(f,0,cy,.001,.405,ink);
  disc(f,0,cy,.009,.341,gold);
  disc(f,0,cy,.017,.243,0xe27033);
}

function fountain(f,len,long,variant){
  const pool=long&&variant==='pool',n=long&&!pool?3:1;
  if(pool)for(const s of [-1,1])for(let j=0;j<3;j++){
    f.box(s*1.29,.66+j*.174,-.003,.94+.16*j,.085,.014,j===1?mint:jade);
    disc(f,s*(1.1+.2*j),1.34+.24*(1-j%2),.003,.098,j===1?gold:jade);
  }
  for(let i=0;i<n;i++){
    const u=(i+.5-n/2)*(len-.45)/n;
    const big=!long||i===1;
    const s=big?1.02:.71;
    for(let j=-2;j<=2;j++){
      const a=j*.48;
      fan(f,u,.86,-.009,.32*s,(1-.095*Math.abs(j))*s,-a,j%2?mint:jade);
      fan(f,u,.86,.001,.155*s,(.68-.085*Math.abs(j))*s,-a,j%2?jade:cream);
    }
    f.box(u,.81,.006,s*.49,.095,.016,gold);
    for(const a of [-1,0,1])f.box(u+a*.113,.59,-.001,.066,a?.34:.55,.018,a?mint:jade);
  }
  f.box(0,.32,-.002,len-.39,.104,.022,jade);
  f.box(0,.263,.006,len-.41,.041,.02,mint);
}

function starChart(f,len,long,variant){
  const x=long?(len-.92)*.5:0;
  const r=long?.69:.55;
  disc(f,0,1.22,-.002,r,ink);
  disc(f,0,1.22,.006,r*.66,cream);
  if(variant!=='full')disc(f,r*(variant==='waning'?-.29:.21),1.22+r*.11,.013,r*.59,ink);
  else disc(f,0,1.22,.014,r*.45,gold);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    f.tilt(Math.sin(a)*r*.85,1.22+Math.cos(a)*r*.85,.008,.072,.072,.012,gold,'stone',0,Math.PI/4);
  }
  if(long) for(const s of [-1,1]){
    for(let j=0;j<2;j++){
      const u=s*(x-.45*j),y=1.4-.39*j;
      for(let i=0;i<4;i++){
        fan(f,u,y,-.008,.13,i%2?.2:.35,i*Math.PI/2,j?gold:cream);
      }
      disc(f,u,y,.007,.071,jade);
    }
    for(const y of [.54,1.92])f.box(s*(x-.22),y,-.003,.83,.04,.02,cream);
  }
}

function stair(f,len,long){
  // Terraced central niche. The serpent mural occupies its own west wall.
  const n=long?5:3;
  for(let i=0;i<n;i++){
    const width=(len-.37)*(1-i*.145);
    f.box(0,.5+i*(1.24/n),-.004,width,1.19/n,.026,i%2?0x923d2e:0xb95432);
    for(const s of [-1,1])f.box(s*(width/2-.078),.5+i*(1.24/n),.008,.14,1.17/n,.014,cream);
  }
  for(const [w,z,c] of [[.63,.005,ink],[.46,.011,gold],[.32,.017,jade]])
    f.tilt(0,1.03,z,w,w,.01,c,'stone',0,Math.PI/4);
}

export function carving(k,box,kind,variant) {
  const {edge,trim}=stones[kind];
  coverFaces(k,box,(f,len,h,long)=>{
    const cap=h-.21;
    // Recessed courses and pillars preserve the readable, solid outer corners.
    f.box(0,.126,.002,len-.012,.25,.033,ochre);
    f.box(0,cap-.11,.002,len-.01,.21,.035,edge);
    f.box(0,cap-.232,.008,len-.024,.045,.028,trim);
    for(const s of [-1,1]){
      const u=s*(len*.5-.103);
      f.box(u,cap/2,-.017,.191,cap,.034,kind==='moon'?ochre:cream);
      f.box(u,cap/2,.001,.057,cap-.48,.012,edge);
      f.box(u,cap-.18,.016,.23,.132,.026,trim);
    }
    if(kind==='stair'&&long&&f.angle===Math.PI/2)return;
    const sculpt={sun:wingedSun,spring:fountain,moon:starChart,stair}[kind];
    sculpt(f,len,long,variant);
  });
}

export function calendar(k,[x,z,w,d,h]){
  // A calendar stone set into the top, no raised props on the landing.
  k.cyl(x,h+.013,z,.725,.725,.009,ink,'stone',32);
  k.cyl(x,h+.02,z,.45,.45,.008,gold,'stone',24);
  k.cyl(x,h+.026,z,.33,.33,.007,red,'stone',24);
  for(let j=0;j<16;j++){
    const a=j*Math.PI/8;
    k.box(x+.578*Math.sin(a),h+.021,z+.578*Math.cos(a),.097,.01,j%2?.12:.22,j%2?mint:cream,'stone',a);
  }
}
