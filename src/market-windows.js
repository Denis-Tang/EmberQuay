import {brushes} from './cover-art.js';

// Painted interiors sit behind the steel glazing bars. All silhouettes in the
// window are merchandise; no human figures, lit doorways or see-through glass.
function noodles(ctx) {
  const {rect,ellipse,path,fade}=brushes(ctx);
  rect(fade('#804055','#e99058'),0,0,640,320);
  for(let i=0;i<18;i++)rect('#522d453c',i*37,0,4,320);
  for(let i=0;i<5;i++){
    const x=i*133-8;
    rect('#ad3940',x,0,126,86,8);
    rect('#70243560',x,0,11,86);
    rect('#ffbd75',x+6,72,114,4);
    ellipse('#f6d29a',x+65,38,22);
    path('#b34245',`M${x+49} 34h32q-16 29-32 0`);
  }
  for(const x of [58,574]){
    rect('#392a3a',x-13,39,26,157);
    ellipse(fade('#f69d3d','#ffe6a5',50,182),x,117,43,71);
    for(let j=-3;j<=3;j++)ellipse('#c244383b',x,117+j*17,43-Math.abs(j)**2*1.7,2);
    rect('#a83b37',x-6,89,12,54);
  }
  rect(fade('#e5a45f','#693546',212,315),0,212,640,108);
  for(let i=0;i<3;i++){
    ctx.save(); ctx.translate(143+i*170, i===1?234:212);
    ellipse('#762b3c7a',0,57,85,12);
    path('#39293d','M-66 -8L-89 -64L-31 -23 M31 -13L67 -63L55 -3Z');
    path('#922f38','M-74 0Q-57 64 0 60Q57 64 74 0');
    path('#fce5a6','M-68 17Q0 47 68 17L64 29Q0 58-64 29Z');
    ellipse('#ffd790',0,0,74,21); ellipse('#ae4a27',0,-1,64,14);
    for(let n=0;n<5;n++)path('#f9b45e',`M-47 ${n*4-7} Q-20 ${n*4-24} 35 ${n*4-7}`,3);
    ellipse('#fff6ca',23,-5,24,13,-.21);ellipse('#ff992b',24,-8,12,8);
    for(let j=0;j<8;j++)ellipse('#6e974e',-35+j*4,(-7*j)%14-2,6,3,j);
    for(const x of [-21,11])path('#ffefd198',`M${x} -27c-29 -21 34 -32 1 -66`,5);
    ctx.restore();
  }
}

function records(ctx) {
  const {rect,ellipse,path,fade}=brushes(ctx);
  rect(fade('#244164','#49988f'),0,0,640,320);
  // Listening room, a row of LP jackets with a turntable on the counter.
  for(let i=0;i<5;i++){
    const x=16+i*123;
    rect(['#f19b65','#68bec5','#e66576','#f5be69','#64b69d'][i],x,37,114,114);
    ellipse('#303552',x+70,94,47);
    for(let j=0;j<4;j++)ellipse('#ffffff21',x+70,94,42-j*5,1.5,-.7);
    ellipse('#ffcd86',x+70,94,14);
    path('#ffffff52',`M${x} 151l49 -114h35l-49 114Z`);
  }
  rect('#203653',0,151,640,162);
  rect('#a7d4c0',0,151,640,6);
  for(const x of [22,488]){
    rect('#596783',x,171,129,135,6);
    ellipse('#20344a',x+64,239,56);
    ellipse('#344767',x+64,239,46);
    ellipse('#192e4b',x+64,239,25);
    ellipse('#79c9bd',x+64,239,17);
  }
  rect(fade('#7d9a9a','#64808e',179,293),173,179,291,116,12);
  ellipse('#203148',309,238,102,48);
  for(let i=0;i<5;i++){
    ellipse('#495771',309,238,95-i*11,45-i*5);
    ellipse('#212f4a',309,238,92-i*11,44-i*5);
  }
  ellipse('#ef826b',309,238,35,16);ellipse('#f6e2ac',309,238,7,4);
  path('#ffda9c','M426 195V235L369 266',7);
  rect('#d97875',363,258,24,15,4);
}

function games(ctx) {
  const {rect,ellipse,path,fade,text}=brushes(ctx);
  rect(fade('#3c355f','#c96484'),0,0,640,320);
  const pigment=['#81ded2','#f4a14e','#ed697c'];
  for(let i=0;i<3;i++){
    const x=24+204*i, c=pigment[i];
    rect('#42375e',x,19,182,292,11);
    rect(c,x+8,27,166,36,7);
    rect(fade('#22516d','#6a557b',74,216),x+12,74,158,142,13);
    text('#332d4a',['ORBIT','DASH','RALLY'][i],x+41,53,26,114);
    ctx.save();ctx.translate(x+91,150);
    if(!i){
      ellipse('#f2ac69',0,0,36);
      path('#ffdb9a','M-60 20Q-13 25 57 -21Q41 17-60 20',6);
    }else if(i===1){
      for(let j=0;j<6;j++)rect(j===5?c:'#f6d0a2',-55+j*18,38-j*16,24,8);
      rect('#ff7955',-10,-21,18,18);
    }else{
      path('#997eae','M-73 57L-13 -9H14L73 57Z');
      ellipse('#ff928c',0,-23,24);
      for(let j=0;j<4;j++)rect('#f4cc92',-2,j*15,4,8);
    }
    ctx.restore();
    rect(c,x+7,232,168,14,4);
    path('#282036',`M${x+36} 211v25`,6);
    ellipse('#fb947d',x+36,211,11);
    for(let j=0;j<3;j++)ellipse('#ffbd78',x+108+j*19,229,8,5);
    rect('#27253e',x+57,261,69,27,6);
  }
}

function dispatch(ctx) {
  const {rect,ellipse,fade,path}=brushes(ctx);
  rect(fade('#245984','#68bdd7'),0,0,640,320);
  for(let j=0;j<2;j++){
    const foot=147+j*147;
    let x=12;
    for(let i=0;i<6;i++){
      const w=[97,75,134,103,58,127][(i+j)%6], h=[88,122,71,111][(i+j)%4];
      rect((i+j)%2?'#dea768':'#be7c57',x,foot-h,w,h);
      rect('#f4cb87',x+w*.45,foot-h,w*.14,h);
      rect('#49385166',x,foot-10,w,10);
      rect('#fce9bf',x+9,foot-h+14,32,22);
      for(let p=0;p<5;p++)rect('#764848',x+13+p*4,foot-h+21,2,10);
      x+=w+4;
    }
    rect('#34445c',0,foot,640,16);
    rect('#b2c0c4',0,foot,640,3);
  }
  rect('#2d7692',222,93,197,113,9);
  ellipse('#285a82',320,149,48);
  path('#cefff4','M246 140L396 107L321 194L308 161L367 121L293 155Z');
  path('#6acfc5','M308 161L321 194L344 161L367 121Z');
}

function citrus(ctx) {
  const {rect,ellipse,path,fade,grain}=brushes(ctx);
  rect(fade('#794c59','#f1ab59'),0,0,640,320);
  for(let i=0;i<6;i++){
    const x=50+i*109;
    const color=['#ffa453','#ff755a','#aae288'][i%3];
    rect('#522f46',x-33,60,70,148,9);
    rect(color,x-28,80+(i%3)*12,60,117-(i%3)*12,6);
    rect('#fff8b855',x-19,65,9,124,3);
    rect('#f8d3a4',x-34,48,72,15,6);
    rect('#562e48',x-18,198,36,15,6);
  }
  for(let j=0;j<3;j++)for(let i=0;i<15;i++){
    const x=i*45+(j%2)*22, y=275-j*22;
    ellipse(['#dc8033','#ffad47','#f9c558'][(i*5+j)%3],x,y,26,24);
    path('#668b54',`M${x} ${y-18}q-35 -1 -28 -20q28 -2 28 20Z`);
  }
  rect('#86453c',0,276,640,44);
  grain(48);
}

// Small independent stands along the two loading streets. Keep the focus
// below eye level, with a readable silhouette even from across the lane.
function ice(ctx) {
  const {rect,ellipse,path,fade}=brushes(ctx);
  rect(fade('#265979','#40abae'),0,0,640,320);
  for(let i=0;i<15;i++)rect('#b4fbee22',i*45,0,5,238);
  rect('#fea6a0',0,233,640,87);
  rect('#fee5b2',0,240,640,8);
  for(const [i,flavor] of ['#f58681','#f9c74f','#81dea9'].entries()){
    ctx.save();ctx.translate(122+198*i,166);
    ellipse('#71366369',0,96,70,11);
    rect('#cceae4',-10,46,20,43);
    ellipse('#bdded9',0,89,47,9);
    ellipse('#e7fff3',0,2,96,19);
    ellipse('#ecf9d6',0,-11,74,37);
    ellipse('#f9f3ce',0,-38,58,39);
    ellipse('#ffffe5',0,-68,39,31);
    path(flavor,'M-73-10 Q-46-50-46-57 Q-33-97 0-91 Q41-91 51-45 L74-11 Q31 7 6-8 Q-26 17-73-10Z');
    path('#fffbd8ae','M-32-62 Q-6-94 33-57 M-50-30 Q-24-51 3-38',8);
    ellipse('#ffd3a6',0,-90,25,11);ellipse('#e44856',-2,-106,14);
    path('#477760','M-2-112 Q0-132 23-133 Q18-112-2-112Z');
    path('#cdfff6','M-97 2 Q0 34 97 2 Q69 67 0 67 Q-63 67-97 2');
    path('#64a8b2','M-81 19 Q-6 48 81 19',8);
    ctx.restore();
  }
}

function film(ctx) {
  const {rect,ellipse,path,fade,text}=brushes(ctx);
  rect(fade('#613958','#da7560'),0,0,640,320);
  for(const s of [-1,1]){
    ctx.save();ctx.translate(320+s*228,164);ctx.rotate(s*.13);
    rect('#392b48',-65,-200,130,400);
    for(let i=-5;i<=5;i++){
      for(const x of [-59,48])rect('#de9e73',x,i*35,11,19,2);
    }
    for(let i=-2;i<=1;i++){
      const y=i*105;
      rect(i%2?'#72c1bb':'#feab71',-41,y,82,94,3);
      ellipse('#ffedaf',i%2?18:-18,y+28,14);
      path('#404761',`M-41 ${y+69}l35-33 31 32 16-11v37h-82Z`);
    }
    ctx.restore();
  }
  rect('#332f49',193,99,254,164,16);
  rect('#383853',257,67,126,61,13);
  rect('#ffd595',212,88,33,24,3);
  rect('#dce1c9',193,106,254,41,6);
  rect('#429995',394,116,35,18,5);
  for(const [i,c] of ['#303348','#a7cbc3','#29374e','#5e6d88','#42355d'].entries())
    ellipse(c,320,181,87-i*11);
  ellipse('#9c74b8',308,165,22);
  ellipse('#eafdd9',296,159,10);
  text('#ffeab6','F I L M',281,95,21,87);
}

function flowers(ctx) {
  const {rect,ellipse,path,fade}=brushes(ctx);
  rect(fade('#203946','#498b73'),0,0,640,320);
  for(let j=0;j<3;j++)rect('#d3f2a346',0,47+j*62,640,4);
  rect('#694550',0,250,640,70);
  for(let i=0;i<5;i++){
    ctx.save();ctx.translate(65+i*128,198);
    for(let j=-2;j<=2;j++){
      const x=j*26,y=-74-(2-Math.abs(j))*29-(i+j)%3*13;
      path('#95bf77',`M0 0L${x} ${y}`,6);
      ellipse('#81bd60',x-13,y+31,12,37,-.69);
      ellipse('#579258',x+11,y+42,13,32,.76);
      for(let t=0;t<7;t++){
        const a=t*Math.PI*2/7;
        ellipse(['#ff9da5','#ffd47b','#faf5c9'][i%3],x+16*Math.sin(a),y+16*Math.cos(a),11,16,-a);
      }
      ellipse('#ef8453',x,y,12);
    }
    path(i%2?'#83c0bf':'#ca8063','M-61-29H61L41 68H-41Z');
    rect('#fad9a1',-63,-31,126,17,4);rect('#fff1ca',-24,1,48,29,4);
    ctx.restore();
  }
}

export const marketCounters = [
  ['夜食堂','MIDNIGHT NOODLES',noodles,0xa9543f,0xffb562],
  ['唱片社','VINYL CLUB',records,0x34838a,0x5ff4e6],
  ['霓光街机','ARCADE  /  24 H',games,0xa04970,0xff7096],
  ['蓝线快递','BLUE LINE',dispatch,0x476aa1,0x84d7ff],
  ['橙子汽水','CITRUS SODA',citrus,0xb86a41,0xffb870],
  ['凉夏冰室','SHAVED ICE',ice,0x2c838d,0x82ffce],
  ['光圈相馆','FILM LAB',film,0x885477,0xffc180],
  ['花屿','FLOWER SHOP',flowers,0x467962,0xffb4ad],
];

export function windowDisplay(atlas,f,kind,u,y,v,w,h) {
  const [name,,draw]=marketCounters[kind];
  atlas.panel(f,u,y,v,w,h,name,ctx=>{
    const {rect,path,fade,grain}=brushes(ctx);
    draw(ctx);
    // The highlight is baked into the glass. A deep top reveal shades the goods.
    rect(fade('#261630a6','#26163000',0,65),0,0,640,65);
    rect(fade('#0e234400','#111e46a1',230,320),0,230,640,90);
    path('#e6fff71c','M60 320L237 0H310L133 320Z M160 320L337 0H356L179 320Z');
    rect('#b9ece810',0,0,640,320);
    rect('#ffebc2',7,4,626,6);
    grain(55,680);
  },{bevel:.008,...(kind>=5?{tw:512,th:256}:{})});
}

// The sides around the corner from the sales window face the waiting lane.
// One bright pictogram and a short list read better there than a second logo.
export function counterBoard(atlas,f,kind,len,u=0,y=1.5) {
  const [name,,,base,color]=marketCounters[kind];
  const items=[
    [['招牌豚骨','18'],['番茄牛肉','22'],['溏心蛋','4']],
    [['CITY POP','21:00'],['FUNK','23:30'],['AMBIENT','02:00']],
    [['ORBIT','02'],['DASH','01'],['RALLY','03']],
    [['同城速递','3 H'],['夜间送达','8 H'],['自助取件','24 H']],
    [['鲜榨甜橙','12'],['青柠苏打','10'],['葡萄柚','14']],
  ][kind];
  const tint='#'+color.toString(16);
  atlas.panel(f,u,y,.038,Math.min(len-.49,2.86),.99,'board-'+name,ctx=>{
    const {rect,ellipse,text,path,fade,grain}=brushes(ctx);
    rect(fade('#'+base.toString(16),'#493c56'),0,0,640,320);
    rect('#222d43ac',232,12,397,296,5);
    ellipse(tint,116,157,92,113);ellipse('#2a3049',116,157,85,105);
    ctx.save();ctx.translate(116,157);ctx.scale(.9,1.2);
    if(kind===0){
      path(tint,'M-70 -10 H70 Q56 44 12 43 H-15 Q-53 43 -70 -10');
      rect(tint,-29,44,55,11,4);
      path('#fdd4ac','M-30 -22 C-58 -48 -9 -45 -32 -69 M-1 -22 C-28 -48 22 -45 -2 -71 M29 -22 C2 -48 53 -45 28 -69',6);
    }else if(kind===1){
      for(let i=0;i<6;i++)ellipse(i%2?'#27435b':tint,0,0,69-i*5);
      ellipse('#fe9069',0,0,29);ellipse('#fff3cb',0,0,6);
    }else if(kind===2){
      rect(tint,-66,-36,132,76,19);
      rect('#553453',-42,-22,11,42);rect('#553453',-58,-7,43,11);
      for(const x of [18,46])ellipse('#553453',x,2,9);
      path(tint,'M0 -31 Q-11 -68 53 -63',9);
    }else if(kind===3){
      path(tint,'M-72 -15 L73 -57 L-2 61 L-19 14 L50 -42 L-32 4Z');
    }else{
      ellipse(tint,0,6,61);ellipse('#f17b47',0,6,51);
      for(let j=0;j<8;j++){ctx.rotate(Math.PI/4);rect('#ffe2ad',-2,0,5,52);}
      ellipse('#a4e39c',-15,-54,25,10,.4);
    }
    ctx.restore();
    for(const [i,[dish,cost]] of items.entries()){
      const y=85+i*93;
      rect(tint,256,y-23,10,10,3);
      text('#ffe9c8',dish,288,y,38,218);
      ctx.textAlign='right';text(tint,cost,600,y,36,94);
      ctx.textAlign='left';
      if(i!==2)rect('#fff8bd32',258,y+27,347,3);
    }
    grain(16);
  },{tw:512,th:224,bevel:.009});
}

// Long, restrained enamel panoramas break up runs of identical metal bays.
// Dividing the illustration across two panels lets the steel joints show.
export function marketMural(atlas,f,u,angle,side){
  const zone=[0,Math.PI,Math.PI/2,-Math.PI/2].indexOf(angle);
  const [sky,mid,sun,hill]=[
    ['#32496b','#6c97ad','#f6b86f','#364c70'],
    ['#533d6d','#b26379','#ffd091','#593858'],
    ['#464272','#96739c','#f5a49c','#3f3a63'],
    ['#30536d','#62afad','#f9d68e','#254d63'],
  ][zone];
  atlas.panel(f,u,1.714,.026,3.78,1.87,'panorama-'+zone+'-'+side,ctx=>{
    const {rect,ellipse,path,fade,grain}=brushes(ctx);
    ctx.translate(-640*side,0);
    rect(fade(sky,mid,0,227),0,0,1280,320);
    const cx=[822,379,936,405][zone];
    ellipse(sun,cx,143,91);
    for(let j=0;j<6;j++)rect(mid,cx-98,144+j*12,196,2+j);
    path(hill,'M0 121 L98 162 L170 144 L232 170 L358 115 L434 169 L523 129 L695 207 L854 165 L890 188 L993 149 L1051 181 L1175 109 L1280 125 V320 H0Z');
    for(let i=0;i<42;i++){
      const x=i*32-2,h=19+(i*31+zone*17)%61+(i%8?0:34);
      rect('#293958',x,248-h,i%3?29:41,h);
      for(let j=0;j<3;j++)if((j+i)%4!==1)rect((i+j)%3?mid:sun,x+5,258-h+j*13,14,4);
    }
    rect('#26324b',0,248,1280,72);
    for(let i=0;i<52;i++)rect(i%2?hill:mid,(i*75)%1229,252+(i*27)%72,13+i%6*8,3);
    path(mid,'M0 204 Q169 206 316 249 T668 244 T969 236 T1280 210',7);
    path(sun,'M0 214 Q169 216 316 259 T668 254 T969 246 T1280 220',3);
    ctx.translate(640*side,0);grain(zone+9);
  },{tw:512,th:256});
}
