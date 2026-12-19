import {ExtrudeGeometry, Shape} from 'three';
import {frontage} from './facades.js';
import {brushes} from './cover-art.js';
import {flowerSprays} from './props.js';
import {random} from './world-kit.js';

const gold=0xe3a13e, cream=0xe8d4a6, ink=0x234658, sea=0x288b92, clay=0xb54e36;

// Solid, two-sided festival carvings. The edges catch sunlight without decals.
function carve(f,shape,z,depth,color,material='wood') {
  const geometry=new ExtrudeGeometry(shape,{depth,curveSegments:10,bevelEnabled:false});
  f.geo(geometry,0,0,z,color,material);
  geometry.dispose();
}

function sunGate(k) {
  const f=frontage(k,-10.5,2.95), y=7.82;
  f.box(0,6.84,0,2.1,.37,.66,clay);
  for(let i=0;i<20;i++){
    const a=i*Math.PI/10, ray=new Shape();
    const point=(angle,r)=>[Math.cos(angle)*r,y+Math.sin(angle)*r];
    ray.moveTo(...point(a-.14,.88));
    ray.quadraticCurveTo(...point(a-.19,1.35),...point(a,i%2?1.57:1.96));
    ray.quadraticCurveTo(...point(a+.04,1.42),...point(a+.14,.88));
    carve(f,ray,-.09,.18,i%2?clay:gold);
  }
  f.ball(0,y,0,1.09,1.09,.31,0x983c2a,'wood',4);
  for(const s of [-1,1]){
    f.ball(0,y,.18*s,.95,.95,.24,gold,'wood',4);
    for(const side of [-1,1]){
      f.ball(side*.37,y+.09,s*.404,.18,.045,.04,0x703e32,'wood');
      f.ball(side*.51,y-.16,s*.37,.14,.12,.043,clay,'wood');
    }
    f.ball(0,y-.02,s*.419,.075,.2,.085,cream,'wood');
    f.ball(0,y-.37,s*.399,.16,.048,.036,clay,'wood');
  }
}

function whaleGate(k) {
  const f=frontage(k,23.6,-7.2);
  f.box(0,5.24,0,5.9,.28,.68,ink,'wood');
  const body=new Shape();
  body.moveTo(-3.1,6.64);
  body.bezierCurveTo(-3.3,8.25,-1.45,8.47,.27,7.39);
  body.bezierCurveTo(1.35,6.7,1.75,6.89,2.18,7.54);
  body.quadraticCurveTo(1.36,7.75,1.42,8.8);
  body.quadraticCurveTo(2.13,8.63,2.55,7.97);
  body.quadraticCurveTo(2.97,8.42,3.81,8.22);
  body.quadraticCurveTo(3.35,7.4,2.64,7.43);
  body.bezierCurveTo(2.17,5.55,-2.59,4.47,-3.1,6.64);
  carve(f,body,-.27,.54,ink);
  const belly=new Shape();
  belly.moveTo(-3.04,6.68);
  belly.bezierCurveTo(-1.85,6.08,-.62,6.79,1.01,6.31);
  belly.bezierCurveTo(-.65,5.38,-2.8,5.52,-3.04,6.68);
  carve(f,belly,-.299,.598,cream);
  const fin=new Shape();
  fin.moveTo(-.67,6.55);fin.quadraticCurveTo(.13,6.67,1.18,5.7);
  fin.quadraticCurveTo(-.16,5.66,-.67,6.55);
  carve(f,fin,-.35,.7,sea);
  for(const s of [-1,1]){
    f.ball(-1.96,6.94,s*.278,.15,.15,.043,gold,'wood',2);
    f.ball(-1.98,6.95,s*.321,.065,.065,.02,ink,'wood');
    for(let i=0;i<7;i++)f.ball(-1.32+i*.39,7.47-.115*i,s*.27,.085,.058,.032,i%2?sea:cream,'wood');
  }
  for(let i=0;i<5;i++){
    const x=(i-2)*1.08;
    f.ball(x,5.47,0,.66,.29+.07*(i%2),.38,i%2?0x407883:sea,'wood',2);
  }
}

// A pair of lateen sails on the existing south fishing boat.
function sails(k) {
  const f=frontage(k,-6.36,33.54);
  f.cyl(0,3.26,0,.055,.096,7.2,0x795442,'wood');
  f.rod(-2.5,.97,0,1.03,6.83,0,.057,0x855c39,'wood');
  const main=new Shape();
  main.moveTo(-2.32,1.05);main.lineTo(.99,6.67);
  main.quadraticCurveTo(.32,4.15,2.48,1.71);main.quadraticCurveTo(-.08,1.83,-2.32,1.05);
  carve(f,main,.093,.04,0xbb4938,'fabric');
  const jib=new Shape();
  jib.moveTo(-2.63,1.33);jib.lineTo(-.12,6.54);jib.lineTo(-.12,5.64);jib.closePath();
  carve(f,jib,-.12,.038,cream,'fabric');
  f.ball(.66,2.82,.11,.47,.47,.054,0xe8aa56,'fabric',3);
  f.rod(-2.38,1.08,0,.99,6.66,.1,.032,cream,'wood');
  f.rod(-2.63,1.33,-.1,-.12,6.54,-.1,.028,0x8c714c,'wood');
}

// Screen-printed postcards: the same silhouettes as the two gates, without text cues.
function postcard(ctx,west) {
  const {rect,ellipse,path,text,grain}=brushes(ctx);
  const paper='#ecd6a6',dark='#24485b';
  rect(paper,0,0,640,320);rect(west?'#b94c36':'#398d95',13,12,614,296);
  ellipse('#efb440',west?262:475,108,77);
  if(west){
    for(let i=0;i<16;i++){
      const a=Math.PI*i/8;
      ellipse('#efb440',262+102*Math.cos(a),108+102*Math.sin(a),19,6,a);
    }
    path('#ec9963','M13 229 V128 L70 82 L130 128 V168 H210 V229 M360 222 V110 H420 V53 L454 20 L488 53 V158 H627 V229Z');
    path(dark,'M13 220 L115 184 H252 V156 L315 124 L375 156 V220 H525 V141 L574 114 L627 141 V240 H13Z');
    path(paper,'M286 230 V186 A29 29 0 0 1 344 186 V230Z');
  }else{
    path(dark,'M76 142 C78 20 216 44 308 101 Q432 176 484 105 Q434 94 418 44 Q490 48 513 88 Q556 57 604 81 Q568 119 516 117 C434 233 97 236 76 142Z');
    path(paper,'M86 144 Q157 170 310 145 Q213 226 86 144Z');ellipse(paper,165,111,10);
    path('#79beb3','M13 210 Q66 172 141 204 T293 204 T445 204 T627 198 V245 H13Z');
  }
  rect(dark,13,223,614,85);ctx.textAlign='center';
  text(paper,west?'PORTA DEL SOLE':'LA BALENA',320,285,59,548,'serif');grain(418);
}

function flowerFall(f,u,y,v,seed) {
  const r=random(seed);
  for(let j=0;j<7;j++){
    const x=u+(j-3)*.19, length=2+Math.floor(r()*6);
    for(let i=0;i<length;i++){
      const a=x+r()*.14,b=y-.125*i;
      f.ball(a,b,v,.166,.14,.14,r()<.5?0x527248:0x3f5942,'leaf',0);
      for(let n=0;n<5;n++){
        const dx=r()*.25-.11,dy=r()*.22-.1;
        const petal=r()<.58;
        f.ball(a+dx,b+dy,v+.12+r()*.06,petal?.06:.085,.054,.048,
          petal?(r()<.5?0xc83757:0xe66b6c):0x719051,'leaf',0);
      }
    }
  }
}

function bottles(f,u,y,v) {
  for(const [i,c] of [0x35675a,0xb78048,0x497782].entries()){
    const x=u+i*.19,h=[.22,.14,.18][i];
    f.cyl(x,y+h/2,v,.067,.068,h,c,'wood',9);
    f.cyl(x,y+h+.03,v,.029,.067,.06,c,'wood',9);
    f.cyl(x,y+h+.102,v,.028,.028,.086,c,'wood',9);
    f.cyl(x,y+h+.15,v,.035,.035,.024,gold,'wood',9);
    f.cyl(x,y+h*.46,v,.071,.071,.079,cream,'fabric',9);
  }
}

export function homecoming(k,atlas) {
  k.withArt('harbor/landmark/sun-crown',()=>sunGate(k));
  k.withArt('harbor/landmark/whale-gate',()=>whaleGate(k));
  k.withArt('harbor/boat/south-lateen',()=>sails(k));
  k.withArt('harbor/detail/market-procession',()=>{
    // Leave the middle of the approach open to the bell tower.
    const f=frontage(k,0,12.61);
    f.rod(-8.08,5.76,0,7.1,5.76,0,.024,0x65452f,'wood');
    for(const x of [-4.3,5.45]){
      const west=x<0;
      f.box(x,4.97,0,2.54,1.29,.072,west?clay:ink,'wood');
      for(const s of [-1,1]){
        f.rod(x+s*.91,5.54,0,x+s*.91,5.79,0,.035,0x896f42,'wood');
        const face=frontage(k,x,12.61,s===1?0:Math.PI);
        atlas.panel(face,0,4.97,.055,2.5,1.25,west?'sole':'balena',ctx=>postcard(ctx,west));
      }
    }
  });
  k.withArt('harbor/detail/flower-falls',()=>{
    const bridge=frontage(k,-10.5,2.95);
    for(const s of [-1,1]){
      bridge.box(s*1.36,4.84,.93,1.42,.23,.49,0x984631,'wood');
      flowerFall(bridge,s*1.36,4.99,1.13,104+s);
    }
    flowerFall(frontage(k,-5.8,6.3),.52,5.61,.62,83);
  });
  // Recesses between the buttresses of the two perimeter walls.
  for(const [id,x,z,yaw,west] of [
    ['west',-28.75,1.9,Math.PI/2,true],['north-west',-7.1,-26.75,0,true],
    ['north-east',16.9,-26.75,0,false],
  ])k.withArt(`harbor/artwork/${id}-postcard`,()=>{
    const f=frontage(k,x,z,yaw);
    f.box(0,2.12,.24,2.94,1.54,.15,0x724d38,'wood');
    atlas.panel(f,0,2.12,.344,2.84,1.44,west?'sole':'balena',ctx=>postcard(ctx,west),{bevel:.018});
    f.box(0,1.3,.31,3.06,.105,.42,0x876146,'wood');
    bottles(f,-1.19,1.353,.406);
    f.cyl(1.12,1.46,.37,.14,.1,.215,clay,'stone');
    f.cyl(1.12,1.575,.37,.155,.155,.053,cream,'stone');
    flowerSprays(k,f.px(1.12,.37),1.59,f.pz(1.12,.37),{yaw,width:.22,height:.32,seed:93});
  });
  k.withArt('harbor/detail/wildflowers',()=>{
    for(const [i,[x,z,yaw]] of [[-12.34,3.89,0],[-8.6,3.83,0],[20.92,-6.37,0],[26.26,-8.05,0],[-5.45,6.55,0],[7.28,20.02,0],[20.19,4.9,Math.PI/2],[-28.18,1.9,Math.PI/2]].entries())
      flowerSprays(k,x,.014,z,{yaw,width:.74,height:.27+i%3*.055,seed:37+i});
  });
}
