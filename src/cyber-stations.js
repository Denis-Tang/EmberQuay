import {solid} from './cyber-architecture.js';
import {brushes, coverFaces} from './cover-art.js';

// The colour and number follow the gantries and lane paint, even on the
// narrow end that the player sees first coming out of the south gate.
const freight = {code:'01', line:'DOCK', coat:0xc5894f, pale:'#ffde91', mid:'#ee9c54', deep:'#754342'};
const tide = {code:'02', line:'TIDE', coat:0x479998, pale:'#aeffeb', mid:'#54c5c3', deep:'#205475'};
const market = {code:'03', line:'MARKET', coat:0xb25b75, pale:'#ffe0b8', mid:'#ff8a91', deep:'#7c395f'};

function district(ctx, route) {
  const {rect,ellipse,path,text,fade,grain}=brushes(ctx);
  const {pale,mid,deep,code,line}=route;
  rect(fade(deep,mid),0,0,640,320);
  // A continuous enamel landscape in the lower third. Compress x for the
  // near-square end panel, so the sun and numerals look round in the world.
  ellipse(pale,491,123,102,57);
  for(let i=0;i<6;i++)rect(mid,375,138+9*i,238,1.6+i*.45);
  text('#ffefcd',code,33,162,160,255);
  text(pale,line,44,200,37,194);
  if(route===freight){
    path(deep,'M313 241 V92 H332 V241 M277 103 L518 49 L535 58 L301 117Z M479 64 V144 H483 V62 M421 80 V144 H425 V76 M406 143 H501 V174 H406Z');
    path(deep,'M283 100 L321 66 L527 56 M320 110 L392 238 M316 109 L278 231',5);
    path(deep,'M243 222 H279 V202 H349 V177 H385 V211 H425 V190 H561 L614 175 L582 239 H243Z');
    for(let j=0;j<5;j++) rect(mid,430+j*25,216,15,4);
  }else if(route===market){
    path(deep,'M270 206 L295 191 Q385 190 440 112 Q491 179 605 188 L644 207 H564 V247 H328 V207Z');
    path(pale,'M302 199 Q381 192 440 137 Q516 199 595 196',3);
    for(let i=0;i<4;i++) {
      const u=360+i*56;
      rect(deep,u,112,4,52);ellipse(mid,u,150,22,16);rect(pale,u-4,139,8,20);
    }
    path(deep,'M272 77 Q450 155 650 80',4);
  }else{
    path(deep,'M260 227 L347 170 L422 236 M380 214 L527 154 L668 215 V250 H380Z');
    path(deep,'M437 218 L451 95 H473 L487 218Z M435 95 V76 L461 63 L489 76 V95Z');
    rect(pale,444,81,34,9);
    path('#fffed766','M486 83 L655 53 V100Z');
  }
  path('#203e56','M0 238 Q100 204 210 232 T427 229 T650 231 V330 H0Z');
  path(mid,'M0 252 Q110 218 210 246 T427 243 T650 245',4);
  for(let i=0;i<8;i++)rect(i%2?mid:pale,385+(i*54)%178,254+7*i,28+(i*23)%33,2.2);
  grain(32);
}

function network(ctx, route) {
  const {rect,ellipse,path,text,fade}=brushes(ctx);
  rect(fade('#203944','#355564'),0,0,640,320);
  // A simplified schematic, with no arrows that could suggest a door.
  path('#6ba0a4','M260 320 L299 235 V133 L456 0',30);
  for(const [i,r] of [freight,tide,market].entries()){
    const y=80+80*i;
    path(r.mid,`M54 ${y} H210 L${335-i*10} ${150+i*10} H431 L498 ${y} H596`,7);
    for(const x of [64,133,208,503,570])ellipse(r.pale,x,y,6);
  }
  for(const x of [341,427]){
    ellipse('#ecffed',x,160,15);ellipse('#29445a',x,160,8);
  }
  rect(route.deep,0,0,640,46);
  text(route.pale,'夜汐    /    TRANSIT',25,32,22);
  text('#efffcf','03:20',533,32,22);
  rect('#1b3040',0,275,640,45);
  for(const [i,r] of [freight,tide,market].entries()){
    text(r.pale,r.code+'    '+r.line,30+i*204,304,17);
  }
}

function lockers(ctx) {
  const {rect,ellipse,text,fade,grain}=brushes(ctx);
  rect('#38424b',0,0,640,320);
  for(let col=0;col<5;col++)for(let row=0;row<3;row++){
    const x=11+124*col, y=9+102*row;
    const color=['#d49051','#db9557','#bea585','#d8b48b','#98a7a3'][(col+row*3)%5];
    rect(fade(color,'#946e56',y,y+96),x,y,119,96,5);
    rect('#ffeabc77',x+4,y+3,111,2);
    rect('#4e4d4a',x+67,y+13,40,13,3);
    ellipse('#adf9cb',x+97,y+19,3);
    text('#fff5ce','D'+(row*5+col+1).toString().padStart(2,'0'),x+10,y+25,16);
    for(let i=0;i<4;i++)rect('#704a39bf',x+12+i*7,y+76,4,10);
  }
  rect('#46515b',259,10,120,200,4);
  rect('#19384a',267,28,104,85,6);
  text('#89e2da','取件',287,72,29);
  text('#eee9c5','PICK UP',287,95,14);
  rect('#acaf9d',274,131,90,16,6);rect('#172c3f',283,134,72,8,4);
  grain(831);
}

function dispenser(ctx) {
  const {rect,ellipse,text,fade,path,grain}=brushes(ctx);
  rect('#a45268',0,0,640,320);
  rect('#612e4e',13,11,465,295,13);
  for(let j=0;j<2;j++){
    const y=20+144*j;
    rect(fade('#ffce95','#af5261',y,y+125),24,y,442,122);
    rect('#fff4c6',24,y,442,6);
    for(let i=0;i<9;i++){
      const x=33+i*48, color=['#87cbc6','#f29c50','#d35a6b','#ebc468'][(Math.floor(i/3)+j)%4];
      rect(color,x+9,y+23,17,20,4);
      rect('#fff5bf',x+9,y+22,17,6);
      rect(color,x,y+39,35,74,8);
      rect('#ffeacc',x,y+57,35,40);
      ellipse(color,x+17,y+77,11);rect('#fff4c34f',x+6,y+43,4,63);
    }
    rect('#452e47',25,y+113,440,22);
    for(let i=0;i<9;i++)rect('#ffc288',42+i*48,y+119,18,5,2);
  }
  text('#fff3c5','夜茶',505,63,43);
  path('#e69e85','M518 100 H602 L589 165 H531Z');
  ellipse('#ffd9a9',560,100,46,10);
  rect('#522d44',518,204,85,38,8);rect('#9ffade',530,214,61,5,2);
  rect('#e59192',508,265,106,21,5);
  grain(540);
}

// A backlit departure board only at the shuttle bays. The tracks follow
// the three colours already used by the gantries and painted lane strips.
function departures(ctx) {
  const {rect,text,ellipse,grain}=brushes(ctx);
  rect('#283c52',0,0,640,320);
  rect('#1f5064',0,0,640,77);
  text('#c7eee6','末班车    LAST SERVICE',28,52,33,413);
  text('#ffeabe','03:20',498,52,34);
  for(const [i,r] of [freight,tide,market].entries()){
    const y=120+78*i;
    rect('#536572',24,y+31,592,2);
    rect(r.deep,28,y-27,68,50,7);
    text(r.pale,r.code,40,y+10,30,50);
    text('#e9f0db',r.line,122,y+9,28);
    for(let j=0;j<5;j++)rect(j<4-i?r.mid:'#586573',310+22*j,y-6,16,7);
    text(r.pale,['03:26','03:31','03:38'][i],452,y+10,28);
    ellipse(r.mid,589,y,9);
  }
  grain(72);
}

function express(ctx) {
  const {rect,ellipse,path,text,fade,grain}=brushes(ctx);
  rect(fade('#1d3e5e','#5cb6c0'),0,0,640,320);
  ellipse('#ffe6b1',494,119,69);
  for(let j=0;j<27;j++){
    const x=j*24, y=77+(j*43)%83+(j>15&&j<25?51:0);
    rect('#2e5369',x,y,25,189);
    for(let t=0;t<4;t++)rect('#98c3b6',x+5,y+8+9*t,12,3);
  }
  path('#b6ecdc','M0 141H361Q429 141 472 181L533 230Q551 251 512 251H0Z');
  path('#25435d','M0 158H379Q424 158 457 187L471 202H0Z');
  for(let j=0;j<5;j++)rect('#b6ecdc',41+j*74,154,9,51);
  rect('#1d7085',0,220,464,12);
  rect('#f6bd73',477,220,35,12,5);
  rect('#214155',0,251,640,69);
  text('#ecffe9','02    NORTH EXPRESS',28,58,35,394);
  text('#6ff0d7','TIDE LINK',28,296,24);
  text('#ffeabe','03:31',519,296,25);
  grain(49);
}

function tickets(ctx) {
  const {rect,ellipse,path,text,fade,grain}=brushes(ctx);
  rect(fade('#417383','#254861'),0,0,640,320);
  rect('#173b52',17,14,412,288,16);
  ctx.save();ctx.translate(224,157);ctx.rotate(-.18);
  rect('#65c9c1',-150,-83,300,166,16);
  rect('#f7e9bd',-150,-83,212,166,16);
  for(let i=0;i<6;i++)rect('#235460',47,-69+26*i,4,17);
  for(let i=0;i<10;i++)rect('#235460',76+5*i,-48,i%3?2:4,96);
  text('#225064','TIDE',-130,-15,55,159);
  text('#36787d','NIGHT PASS',-129,47,24,151);
  ctx.restore();
  rect('#72a7a9',444,15,178,286,10);
  text('#173644','车票',493,78,39);
  rect('#1e4351',467,130,132,69,7);
  rect('#142c42',472,137,122,21,4);
  path('#f4db9f','M481 146H581L598 177H463Z');
  ellipse('#88f5ca',533,241,15);
  grain(172);
}

function umbrellas(ctx) {
  const {rect,ellipse,path,fade,grain}=brushes(ctx);
  rect(fade('#522f54','#2a4e64'),0,0,640,320);
  for(let i=0;i<7;i++){
    const x=42+i*67, ink=['#e4b077','#96cfbd','#df7a89'][(i*2)%3];
    ctx.save();ctx.translate(x,0);
    path('#ffedc6','M0 104 V45 Q18 19 30 47 V61',8);
    path(ink,'M-27 72 H27 L9 265 H-11Z');
    path('#fff4dc69','M-21 83 H-11 L-6 238Z');
    rect('#553747',-21,160,42,13);
    ctx.restore();
  }
  rect('#9a596a',12,212,462,73,6);
  for(let i=0;i<7;i++)ellipse('#fcdca5',42+i*67,235,6);
  rect('#bc6e7b',484,12,146,293,10);
  rect('#633e54',500,115,116,75,9);
  path('#ffdeba','M508 81 Q553 7 606 81 M557 68 V95 H566',5);
  rect('#baf2e7',516,134,84,7);rect('#fed393',516,151,62,7);
  rect('#5a394a',516,237,83,21,6);grain(300);
}

// A long current and moonlight across two concrete bays. Leave the rest
// of each approach quiet, particularly below the illuminated gate signs.
export function tideWall(atlas,f,u,zone,part) {
  const route=zone==='freight'?freight:zone==='market'?market:tide;
  atlas.panel(f,u,1.3,.279,2.59,1.38,route.line+'-wave-'+part,ctx=>{
    const {rect,ellipse,path,fade,grain}=brushes(ctx);
    ctx.translate(-640*part,0);
    rect(fade('#36455d',route.deep),0,0,1280,320);
    ellipse(route.mid,914,135,95);
    rect('#3a4b63',785,142,282,90);
    path('#263c55','M0 128 Q217 53 418 161 T838 144 T1280 128 V323 H0Z');
    for(let j=0;j<6;j++){
      ctx.save();ctx.translate(0,18*j);
      path(j===0?route.mid:'#527e8b','M0 141 Q210 62 419 169 T840 157 T1280 141',j===0?8:3);
      ctx.restore();
    }
    for(let i=0;i<17;i++)rect(route.pale,810+i*12,153+(i*31)%51,14+i%4*6,3);
    ctx.translate(640*part,0);grain(214);
  },{tw:448,th:224});
}

const services={
  parcel:[freight,'PARCEL SERVICE',lockers],
  dock:[freight,'SHUTTLE',departures],
  link:[tide,'NIGHT TIDE  /  NETWORK',ctx=>network(ctx,tide)],
  shuttle:[tide,'NORTH SHUTTLE',express],
  pass:[tide,'TICKETS',tickets],
  tea:[market,'NIGHT TEA',dispenser],
  rain:[market,'UMBRELLA RENTAL',umbrellas],
};

export function station(k,atlas,glow,signs,[x,z,w,d,h,label,service]) {
  const [route,sub,cabinet]=services[service];
  solid(k,x,z,w,d,h,route.coat,'metal');
  k.box(x,.14,z,w+.03,.28,d+.03,0x455665,'metal');
  k.box(x,h-.04,z,w+.04,.10,d+.04,0xb6c0bc,'metal');
  coverFaces(k,[x,z,w,d,h],(f,len,top,long)=>{
    const lit = (u,y,width,height) => glow.add(f.px(u,.023),y,f.pz(u,.023),width,height,.018,route.mid,f.angle);
    if (long) {
      f.box(0,1.28,.001,len-.22,1.96,.018,0x3c505f,'metal');
      signs.put(f,0,2.06,.022,Math.min(2.16,len-.8),.37,label,sub,route.pale,{panel:route.deep});
      atlas?.panel(f,0,1.12,.024,len-.38,1.44,service,cabinet,{bevel:.015});
      lit(0,top-.223,len-.21,.042);
    } else {
      atlas?.panel(f,0,1.33,.007,len-.23,1.89,route.line+'-line',ctx=>district(ctx,route),{tw:480,th:448});
      for (const s of [-1,1]) lit(s*(len/2-.067),2.104,.027,.53);
    }
  });
}
