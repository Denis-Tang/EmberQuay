import {frontage} from './facades.js';
import {brushes} from './cover-art.js';
import {random} from './world-kit.js';

const lime=0xe4d4b2, terracotta=0xb55336, indigo=0x2c4a63;

// Beyond the two landward walls only. Keep the sea horizon clear and let the
// distant roofs step down towards the bell tower rather than swallowing it.
function hillside(f,heights,colors,seed) {
  const rng=random(seed);
  for(const [i,h] of heights.entries()){
    const x=(i-(heights.length-1)/2)*5.6, v=-rng()*2.2;
    const wall=colors[i%colors.length],paint=[0x336760,indigo,0x7a493d][i%3];
    const block=(u,y,z,w,b,d,c)=>f.box(x+u,y,v+z,w,b,d,c,'plaster');
    block(0,h/2,-2.6,5.59,h,5.2,wall);
    block(0,h,.01,5.65,.22,.36,lime);
    block(0,h+.25,-.11,5.6,.38,.23,wall);
    block(0,h+.47,-.1,5.68,.11,.36,lime);
    const side=i%2?1:-1;
    block(side*1.23,h+.73,-2,2.86,1.5,2.83,wall);
    block(side*1.23,h+1.53,-2,3.05,.19,3.03,lime);
    block(side*1.1,h+.65,-.56,.68,1.3,.1,paint);
    for(let y=h-1.56;y>4.25;y-=2.62){
      for(const s of [-1,1]){
        const u=s*1.31;
        block(u,y,.04,1.18,1.64,.13,lime);
        block(u,y,.12,.93,1.44,.085,0x374445);
        for(const a of [-1,1])block(u+a*.715,y,.16,.44,1.46,.11,paint);
        block(u,y-.85,.16,1.47,.12,.44,lime);
      }
    }
    if(i%3!==1){
      block(0,h-2.49,.47,5.36,.2,1.17,lime);
      block(0,h-2.08,.96,5.3,.71,.16,wall);
      block(0,h-1.69,.96,5.38,.09,.24,lime);
      for(let a=0;a<3;a++)block(-1.37+a*.98,h-1.97,.88,.81,.69+rng()*.39,.4,[0xd18b52,0xe4dabe,0x4b8b93][(a+i)%3]);
    }
  }
}

// Hand-painted ceramic panel for the citrus co-op. One tile in the existing
// maiolica atlas, including the lettering and border (no coplanar overlays).
function agrumi(ctx) {
  const {rect,ellipse,path,text,grain}=brushes(ctx);
  const ivory='#f3dfae',blue='#254b74';
  rect(blue,0,0,640,320);rect(ivory,10,13,620,294);rect('#277b82',18,24,604,272);
  ellipse('#70b5ad',333,145,158,106);
  path(blue,'M175 179 Q250 125 307 162 Q392 88 489 174 L470 223 H196Z');
  for(const [i,h] of [43,66,54,78,62,81,48,39].entries()){
    const x=225+i*24,y=194-h;
    rect([ivory,'#ef9a63','#d66754','#f2b83f'][i%4],x,y,25,h);
    rect(blue,x+6,y+9,6,16);rect(blue,x+15,y+9,5,16);
  }
  path('#348da0','M151 195 Q259 184 336 201 T494 191 V245 H151Z');
  path(ivory,'M300 209 H378 L364 222 H311Z M333 202 L333 141 L308 201Z M339 202 L339 153 L367 202Z');
  for(const s of [-1,1]){
    ctx.save();ctx.translate(s===1?0:640,0);ctx.scale(s,1);
    path('#614531','M23 35 Q133 26 177 188',8);
    for(const [x,y,a] of [[68,92,1.15],[132,50,.13],[175,88,.48],[92,183,-.32],[142,215,.9],[206,140,-.64]]){
      ellipse('#154f43',x,y,46,17,a);ellipse('#649444',x,y-4,39,8,a);
    }
    for(const [x,y,a] of [[110,120,-.36],[185,177,.46],[63,222,-.32]]){
      ellipse('#e79024',x,y,31,47,a);ellipse('#f7c239',x-3,y-5,28,42,a);ellipse('#ffe897',x-13,y-13,6,15,a);
    }
    ctx.restore();
  }
  rect(blue,130,230,380,66,15);ctx.textAlign='center';text(ivory,'LIMONI DI ROCCA',320,278,43,345,'serif');grain(192);
}

function cactus(f,x,y,v) {
  f.cyl(x,y+.155,v,.195,.13,.31,terracotta,'wood');
  f.cyl(x,y+.299,v,.218,.218,.062,0xd68a56,'wood');
  f.cyl(x,y+.33,v,.18,.18,.018,0x63452f,'wood');
  for(const [dx,dy,w,h] of [[0,.49,.106,.2],[-.099,.644,.091,.14],[.088,.692,.118,.18],[.183,.834,.07,.117],[-.142,.828,.065,.108]])
    f.ball(x+dx,y+dy,v,w,h,.055,dx<0?0x568149:0x769453,'leaf',1);
  for(const dx of [-.142,.183])f.ball(x+dx,y+.942,v,.037,.057,.04,0xe26042,'leaf',0);
}

function bakery(f) {
  // The existing shop ledges top out at 0.8035 m.
  f.box(0,.84,.16,1.72,.07,.31,0x926345,'wood');
  for(let i=-3;i<=3;i++){
    const x=i*.225;
    f.ball(x,.969,.16,.109,.103,.14,i%2?0xe29a42:0xc57b30,'wood',1);
    for(const a of [-1,1])f.rod(x+a*.032-.019,1.049,.21,x+a*.032+.019,1.008,.283,.012,0xf5ce83,'wood',5);
  }
  for(const s of [-1,1])f.box(0,.905,.16+s*.154,1.75,.082,.029,0xb88759,'wood');
  f.box(0,1.34,.095,1.85,.075,.27,0x975335,'wood');
  for(const i of [-1,0,1]){
    f.ball(i*.56,1.51,.1,.242,.14,.124,0xd6903d,'wood',2);
    for(const j of [-1,0,1])f.rod(i*.56+j*.108-.023,1.611,.159,i*.56+j*.108+.022,1.53,.223,.014,lime,'wood',6);
  }
}

function florist(f,atlas) {
  const r=random(122);
  f.box(0,1.6,.184,3.62,2.18,.135,0x345948,'wood');
  for(const x of [-1.75,0,1.75])f.box(x,1.61,.269,.116,2.22,.12,0x598275,'wood');
  atlas.panel(f,0,2.47,.343,2.19,.407,'fioraio',ctx=>{
    const {rect,text,grain}=brushes(ctx);
    rect('#efce88',0,0,640,320);rect('#794135',9,21,622,278);
    ctx.textAlign='center';text('#ffe2b5','FIORI DI LUCIA',320,226,190,551,'serif');grain(67);
  },{tw:448,th:112,bevel:.012});
  for(const y of [.74,1.48]){
    f.box(0,y,.349,3.73,.095,.377,0x975136,'wood');
    for(const i of [-3,-2,-1,1,2,3]){
      const x=i*.48-Math.sign(i)*.153;
      f.cyl(x,y+.163,.397,.149,.092,.23,i%2?terracotta:lime,'wood',9);
      f.cyl(x,y+.278,.397,.165,.165,.052,i%2?0xe0a059:indigo,'wood',9);
      const c=[0xe95251,0xefaa36,0xe783a3,0xf6dba8][Math.floor(r()*4)];
      for(let n=0;n<8;n++){
        const dx=(r()-.5)*.34,dz=(r()-.5)*.245,h=.399+r()*.18;
        f.rod(x,y+.29,.397,x+dx,y+h,.397+dz,.013,0x59824a,'leaf',4);
        f.ball(x+dx*.74,y+h-.087,.397+dz,.074,.065,.06,0x6c8e3b,'leaf',0);
        f.ball(x+dx,y+h,.397+dz,.067,.064,.073,c,'leaf',0);
      }
    }
  }
}

function net(f) {
  // Coarse knotted mesh with cork floats. The two sets of diagonals
  // share the same sagging boundary and sit clear of the plaster.
  const point=(i,j)=>[i*.235,2.56-j*.174-.37*(1-i*i/100),.23+.07*Math.sin(j*.46)];
  for(let i=-10;i<=10;i++){
    if(i<10)f.rod(...point(i,0),...point(i+1,0),.022,0x89603f,'wood');
    if(i%2===0){
      const [x,y,v]=point(i,0);
      f.ball(x,y,v,.085,.121,.089,i%4?terracotta:lime,'wood',1);
    }
    for(let j=0;j<8;j++)if((i+j)%2===0){
      for(const s of [-1,1])if(Math.abs(i+s)<=10)f.rod(...point(i,j),...point(i+s,j+1),.012,0x586b5b,'wood',4);
    }
  }
  for(const s of [-1,1])f.rod(s*2.35,2.56,0,s*2.35,2.56,.34,.045,indigo,'wood');
}

export function portQuarter(k,atlas) {
  k.withArt('harbor/backdrop/upper-port',()=>{
    hillside(frontage(k,1,-30),[8,10,7,9,6,7,6,8,10,7],
      [0xd98c74,0xe2b35e,0x7eabb0,0xcc7582,0xe2be98,0xd57d52],728);
    hillside(frontage(k,-32,.4,Math.PI/2),[6,8,11,9,7,10,8,6,9],
      [0xe8b974,0xd37a55,0x80a79a,0xce7f87,0xe0cd9d],921);
  });
  k.withArt('harbor/artwork/citrus-cooperative',()=>{
    const f=frontage(k,-19,16.4,Math.PI/2);
    atlas.panel(f,0,1.78,.057,4.88,1.93,'agrumi',agrumi,{tw:640,th:208,bevel:.026});
  });
  k.withArt('harbor/detail/west-florist',()=>florist(frontage(k,-28.75,-12.5,Math.PI/2),atlas));
  k.withArt('harbor/detail/forno-bread',()=>bakery(frontage(k,-16.2-7.2*.226,5.3)));
  k.withArt('harbor/detail/osteria-prickly-pears',()=>{
    const f=frontage(k,-8.1,15.8+7.8*.226,Math.PI/2);
    cactus(f,-.55,.804,.135);cactus(f,.32,.804,.135);
  });
  k.withArt('harbor/detail/emporio-drying-net',()=>net(frontage(k,14.1,16.4,Math.PI/2)));
}
