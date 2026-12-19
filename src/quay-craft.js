import {brushes,coverFaces} from './cover-art.js';
import {random} from './world-kit.js';

// Limewash, plinth, coping, quoins. The two quays share a blue tile course,
// while the street and alley trades pick up the neighbouring shop colours.
export const finishes={
  pescheria:[0xdeb489,0x99795e,0xdac29b,0xd6bb96],
  octopus:[0xd2c09e,0x8b8f82,0xbeb39d,0xe1ceb1],
  regatta:[0xe0cca7,0x9a8d77,0xe3ce9f,0xd8c39d],
  cantina:[0xb37758,0x94745e,0xb99879,0xd6b594],
  limoni:[0xe3ba78,0xa2876a,0xd6b58b,0xe3cc9c],
};

function glaze(ctx,cols,rows) {
  const {rect,grain}=brushes(ctx),r=random(812);
  const w=640/cols,h=320/rows;
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=w*i,y=h*j;
    rect(r()>.42?'#ffffdb14':'#322c3912',x,y,w,h);
    rect('#302a343a',x,y,w,1.3);rect('#ffedbe7f',x,y+1.3,w,.95);
    rect('#302a343a',x,y,1.3,h);rect('#ffedbe7f',x+1.3,y,.95,h);
    if(r()>.72)rect('#e6c79c8c',x+r()*w,y-.6,3+r()*4,2+r()*2);
  }
  grain(117,4900);
}

function regatta(ctx) {
  const {rect,ellipse,path,fade}=brushes(ctx),r=random(422);
  const milk='#ffeec3',blue='#265673',chine='#9f4e37';
  rect(fade('#609ba4','#f7d8a2',0,206),0,0,640,320);
  ellipse('#efaf58',450,110,61);
  path(milk,'M12 88 Q36 82 59 87 Q99 57 142 83 Q174 80 218 97 H12Z M501 61 Q556 37 596 58 L656 59 V67Z');
  path('#608790','M0 133 L52 118 L99 144 L144 114 L252 161 L331 143 L401 177 L526 120 L612 145 L660 112 V202 H0Z');
  for(let i=0;i<27;i++){
    const x=r()*145+(i%2?0:493),y=119+Math.abs(x-320)*.08+r()*34;
    rect(i%3?milk:'#d7a573',x,y,17,32);
    rect(chine,x-2,y,21,3);rect(blue,x+3,y+7,4,7);
  }
  path('#3a706e','M0 157 Q92 165 127 185 L239 193 V209 H0Z M444 198 L574 172 L648 170 V213 H420Z');
  rect(fade('#298794','#244665',192,320),0,192,640,128);
  for(let i=0;i<96;i++)rect(i%3?'#98c6b1a0':milk,r()*640,195+r()*118,5+r()*37,1.2+r()*2);
  for(const [x,y,s] of [[469,222,.60],[317,257,1],[144,230,.49]]){
    ctx.save();ctx.translate(x,y);ctx.scale(s,s);
    path(blue,'M-122 -11 L112 -20 L71 3 L-95 6Z M-5 -11 L-12 -209 H-8 L0 -11Z');
    path(milk,'M-14 -207 Q-85 -142 -104 -22 L-12 -25Z');
    path('#db6a42','M-4 -191 Q98 -84 106 -30 L2 -28Z');
    path(chine,'M2 -28 L90 -31 Q69 -49 45 -107Z');
    path('#e6aa45','M-14 -211 L-60 -202 L-13 -196Z');
    path(milk,'M-119 -10 L111 -19 L102 -13 L-114 -5Z M-95 10 L117 3 L-42 16Z');
    ctx.restore();
  }
  path(blue,'M362 49 Q377 39 390 59 Q393 39 413 36 M407 80 Q418 74 424 83 Q427 72 436 70',3);
  glaze(ctx,14,7);
}

function lemons(ctx) {
  const {rect,ellipse,path,fade}=brushes(ctx);
  rect(fade('#235d74','#2b445f'),0,0,640,320);
  path('#a8be83','M-7 110 Q130 68 326 160 T660 52 M174 109 Q280 -3 404 38 M300 151 Q350 245 595 281',9);
  for(const [x,y,a,s] of [[106,92,2.1,1],[118,100,.38,1],[216,94,-.9,.8],[271,135,2.2,1.35],
    [333,44,-.2,.8],[351,60,1,.9],[460,166,2.9,1],[558,128,-1.8,1],[563,147,1,1],[379,214,2.85,.82],[188,233,2.8,.8]]){
    ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.scale(s,s);
    path('#a7b574','M0 0 Q25 -46 110 -6 Q78 43 0 0Z');
    path('#477d66','M0 0 Q63 9 110 -6 Q78 43 0 0Z');
    path('#eee1a5','M0 0 Q43 9 93 -4',2);
    ctx.restore();
  }
  for(const [x,y,a] of [[151,196,.38],[303,88,-1.2],[423,153,-.67],[520,229,.44]]){
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    ellipse('#dc8835',0,0,45,57);ellipse('#ffcc53',-5,-4,40,53);ellipse('#ffcc53',-1,-55,8,11);
    ellipse('#efaf3d',0,53,7,11);ellipse('#fff0a0',-24,-21,8,14,.35);ctx.restore();
  }
  for(const [x,y] of [[94,82],[262,194],[440,57],[551,117],[147,270]]){
    for(let i=0;i<5;i++){const a=i*2*Math.PI/5;ellipse('#ffedc7',x+15*Math.cos(a),y+15*Math.sin(a),15,8,a);}
    ellipse('#eba542',x,y,8);
  }
  glaze(ctx,12,8);
}

function course(ctx,clay) {
  const {rect,ellipse,path,grain}=brushes(ctx);
  const ink=clay?'#9c5034':'#2b606c',sea=clay?'#e4aa5f':'#77b0a2',bone='#ecd6a7';
  rect(ink,0,0,640,320);
  rect(bone,0,32,640,256);rect(sea,0,43,640,234);
  for(let i=-1;i<5;i++){
    ctx.save();ctx.translate(160*i,0);ctx.scale(1,1.65);
    path(ink,'M0 144 Q40 107 52 75 C82 5 168 49 129 103 C148 80 102 62 94 102 Q76 155 0 144Z');
    path(bone,'M0 133 Q23 149 57 99 Q99 30 122 82 C103 77 90 91 84 110 Q61 155 0 161Z');
    ellipse(ink,137,139,11);ctx.restore();
  }
  for(let i=0;i<9;i++)rect('#614d384c',i*80,0,2,320);
  grain(5,3000);
}

function shutters(ctx) {
  const {rect,ellipse,fade,grain}=brushes(ctx);
  rect('#50342b',0,0,640,320);
  for(let i=0;i<4;i++){
    const x=3+i*159;
    rect(fade('#733c2d','#a75a3b'),x,6,154,307);
    for(let j=0;j<14;j++){
      const y=23+j*17;
      rect('#3e302b',x+12,y,130,17);
      rect(fade('#673a2b','#ac6546',y+4,y+16),x+14,y+3,126,13);
      rect('#d39366',x+14,y+15,126,1.4);
    }
    rect('#de9062',x+3,6,2,300);
    for(const y of [18,264]){
      const u=i%2?x+106:x;
      rect('#493f35',u,y,47,8,3);
      for(const b of [7,39])ellipse('#c79753',u+b,y+3,2);
    }
    rect('#6a3c30',x+15,277,124,19);rect('#a35338',x+18,280,119,15);
  }
  grain(263,4800);
}

function pescheria(ctx) {
  const {rect,path,ellipse,text,fade,grain}=brushes(ctx);
  rect(fade('#473f35','#68918a'),0,0,640,320);
  for(let i=0;i<15;i++){
    rect('#b0bca57a',i*44,38,42,182);
    for(let j=0;j<4;j++)rect('#4f746f85',i*44,58+44*j,43,1);
  }
  for(const x of [128,332,501]){
    rect('#413729',x,0,4,74);ellipse('#ffdf8d',x,80,17,15);
    ctx.save();ctx.translate(x,78);
    path('#77493a','M-43 0 L-12 -26 V-33 H12 V-26 L43 0Z');
    rect('#d29460',-42,-2,84,6,2);ctx.restore();
  }
  rect('#e2ca95',194,85,252,66,4);rect('#2b5750',198,89,244,58,3);
  ctx.textAlign='center';text('#ffebbe','PESCHERIA',320,127,33,212,'serif');
  for(let i=0;i<3;i++){
    const x=21+203*i;
    rect('#754d38',x,185,196,78);rect('#c8bfa9',x+7,190,182,60);
    for(let j=0;j<5;j++){
      ctx.save();ctx.translate(x+35+30*j,217+(j%2)*7);ctx.rotate(-1.17);
      const c=['#4f7078','#bb684a','#3f6575'][i];
      path(c,'M-28 0 Q-9 -21 31 0 Q3 22 -28 0 M-20 0 L-39 -9 L-39 10Z');
      path('#eee6ce','M-25 2 L28 0 Q8 17 -25 2Z');ellipse('#253e3e',19,-2,2.2);ctx.restore();
    }
    rect('#a07647',x,241,196,17);rect('#c49a63',x,241,196,3);
  }
  rect('#775540',0,261,640,59);
  for(let x=5;x<640;x+=48)rect('#387972',x,266,45,54);
  path('#faedc325','M134 0 H229 L75 260 H-20Z M270 0 H292 L138 260 H116Z M577 0 H653 L499 260 H423Z');
  rect(fade('#372619ae','#37272700',0,103),0,0,640,106);
  grain(78,2900);
}

function valance(ctx) {
  const {rect,ellipse,fade,grain}=brushes(ctx);
  rect('#403e30',0,0,640,320);
  for(let i=0;i<14;i++){
    const x=i*640/14,ink=i%2?'#377365':'#e4ce9e';
    ellipse(ink,x+23,222,23,82);rect(ink,x,0,46,222);
    rect('#fffbd52b',x+1,0,3,220);
  }
  rect(fade('#fff4c638','#2b221931'),0,0,640,320);grain(3,2500);
}

// Each frame sits between the existing limestone corners, below the coping.
// The short ends get a related detail instead of a stretched copy of the scene.
export function dressQuay(k,atlas,box,kind) {
  const shop=kind==='pescheria',wine=kind==='cantina',citrus=kind==='limoni';
  coverFaces(k,box,(f,len,h,long)=>{
    const w=len-.68,clay=wine||citrus;
    tileCourse(atlas,f,len,.38,clay);
    if(kind==='octopus'&&long)return;
    if(long){
      const paint={regatta,limoni:lemons,cantina:shutters,pescheria}[kind];
      atlas.panel(f,0,1.42,.009,w,1.66,kind,paint,{tw:768,th:448,bevel:.014});
    }else{
      if(wine){
        atlas.panel(f,0,1.42,.009,w,1.64,'cellar-end',shutters,{tw:384,th:384,bevel:.014});
      }else{
        const key=shop?'MARE':citrus?'LIMONI':kind==='regatta'?'VELA':'MOLO';
        atlas.panel(f,0,1.46,.01,w*.86,.61,key,ctx=>{
          const {rect,text,grain}=brushes(ctx);
          rect('#a38761',0,0,640,320);rect('#f0dbad',15,18,610,284,10);
          const ink=shop?'#325f56':'#2b5b77';
          rect(ink,32,37,576,246,8);rect('#ecd9b1',39,45,562,230,6);
          ctx.textAlign='center';text(ink,key,320,173,103,475,'serif');
          text(ink,'PORTO DI ROCCA',320,238,31,440,'serif');grain(55);
        },{tw:288,th:160,bevel:.015});
      }
    }
    if(shop||wine){
      const trim=shop?'#316554':'#77402d';
      const timber=ctx=>{const {rect,fade,grain}=brushes(ctx);rect(fade(trim,shop?'#234d48':'#5d3729'),0,0,640,320);grain(621);};
      if(long||wine){
        for(const u of [-1,0,1]){
          if(!wine&&!u)continue;
          atlas.panel(f,u*(w/2-.039),1.42,.016,.078,1.66,trim,timber,{tw:96,th:96,bevel:.009});
        }
        for(const y of [.62,shop?.91:2.20])
          atlas.panel(f,0,y,.025,w+.04,.09,trim,timber,{tw:96,th:96,bevel:.018});
      }
      if(shop&&long)atlas.panel(f,0,h-.29,.036,len-.09,.245,'awning',valance,{tw:640,th:96,bevel:.024});
    }
  });
}

export function tileCourse(atlas,f,len,y,clay) {
  const n=Math.max(1,Math.round(len/1.82)),w=(len-.055)/n;
  for(let i=0;i<n;i++)
    atlas.panel(f,(i+.5-n/2)*w,y,.023,w,.229,clay?'clay-wave':'marine-wave',
      ctx=>course(ctx,clay),{tw:384,th:80,bevel:.009});
}
