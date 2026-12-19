import {brushes} from './cover-art.js';
import {random} from './world-kit.js';

// The numbered galleries, their smaller propagation houses and the street
// screens each share a botanical collection, a frame material and one colour.
const collections = {
  ORCHIDS: {seed:21, sky:'#f9e2cf', haze:'#98bfad', leaf:'#286c62', light:'#74a98b',
    trim:0xc96086, panel:'#713953', tint:'#ffdcca', petals:[0xb3326c,0xe45185,0xf98b98,0xffdac5]},
  FERNS: {seed:72, sky:'#dcf2bd', haze:'#86c4a9', leaf:'#235d55', light:'#84b752',
    trim:0x5f9443, panel:'#28543b', tint:'#dfffab', petals:[0x648831,0x84bc31,0xcbe37d,0xe3e98c]},
  CITRUS: {seed:119, sky:'#fff1b6', haze:'#bdd187', leaf:'#396951', light:'#8aae56',
    trim:0xe59936, panel:'#7b4d24', tint:'#fff0ad', petals:[0xeb591d,0xff802e,0xffae27,0xffdc57]},
  PALMS: {seed:55, sky:'#caeeec', haze:'#72bcb9', leaf:'#196061', light:'#47a687',
    trim:0x178e96, panel:'#185568', tint:'#b8f5f4', petals:[0x108773,0x37bd8b,0xffbc44,0xffec9f]},
};

export function gallery(x,z) {
  return x<0 ? (z>0?'ORCHIDS':'FERNS') : (z>0?'CITRUS':'PALMS');
}
export const collection=key=>collections[key];

// Opaque back-painted glass. Silhouettes in three depths, glazing bars,
// condensed droplets and oblique skylight reflections are baked once.
function conservatory(ctx,key,view) {
  const lotus=key==='LOTUS',orchid=key==='ORCHIDS';
  const close=view==='bed', specimen=view==='specimen';
  const {sky,haze,leaf,light,seed}=collections[lotus?'ORCHIDS':key];
  const rng=random(seed+(close?480:specimen?275:0));
  const {rect,path,ellipse,fade,grain}=brushes(ctx);
  rect(fade(sky,haze,24,207),0,0,640,320);
  const glow=ctx.createRadialGradient(233,98,0,233,98,216);
  glow.addColorStop(0,'#fffdda9c');glow.addColorStop(1,'#fffdda00');
  rect(glow,0,0,640,320);

  function blade(x,y,a,length,width,base,edge) {
    ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.scale(width,length);
    path(base,'M0 0 Q-.96 -.42 .28 -1 Q1.05 -.29 0 0');
    path(edge,'M0 0 Q.03 -.59 .28 -1 Q1.05 -.29 0 0');
    ctx.restore();
  }
  function spray(x,y,size,far=false) {
    const a=rng()*2;
    for(let i=0;i<9;i++){
      blade(x,y,(i/8-.5)*2.63+a*.15,(.55+.55*rng())*size,(.15+.24*rng())*size,
        far?haze:leaf,far?'#609789':i%3?light:'#57977b');
    }
  }
  for(let i=0;i<20;i++)spray(i*35-20,248+rng()*50,80+rng()*174,true);
  rect('#edffdf6e',0,0,640,310);
  for(let x=-15;x<800;x+=127){
    rect('#4979754a',x,0,8,260);rect('#ffffd865',x+8,0,3,260);
    ctx.save();ctx.translate(x,0);
    path('#49797548','M0 101 Q63 -16 127 101',5);ctx.restore();
  }
  rect('#bedcba4a',0,65,640,4);
  for(let i=0;i<12;i++)spray(i*61-19,285+rng()*33,80+rng()*128);
  rect(fade('#fff6d964',leaf+'80',0,304),0,0,640,320);

  function flower(x,y,s) {
    ctx.save();ctx.translate(x,y);ctx.rotate(rng()*.74-.37);ctx.scale(s,s);
    for(let i=0;i<5;i++){
      ctx.rotate(Math.PI*2/5);
      ellipse(i%2?'#db5980':'#f58891',0,-15,13,18);
      ellipse('#ffd3b0',0,-12,6,12);
      ellipse('#d23d6d',0,-8,2,7);
    }
    ellipse('#ad345b',0,3,9,8);ellipse('#ffbd49',0,1,5,5);ctx.restore();
  }
  function frond(x,y,angle,s,palm) {
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(s,s);
    path(leaf,'M0 0 Q0 -152 77 -233',4);
    for(let i=0;i<14;i++){
      const t=(i+.5)/14,u=t*t*77,v=-304*t+71*t*t;
      const w=Math.sin((t+.07)*2.99);
      for(const sign of [-1,1]){
        const a=sign*(palm?1.81:1.07)-.27+t*(palm?-.48:.25);
        blade(u,v,a,(palm?104:49)*w+9,palm?11:18,leaf,(i%4?light:'#6fa977'));
      }
    }
    path('#e2ed9380','M0 0 Q0 -152 77 -233',1.5);
    ctx.restore();
  }
  if(lotus){
    // Leave a gap at the middle mullion. Each flower has its own pane.
    rect(fade('#79bfaf','#2c787e',169,314),0,169,640,151);
    for(let j=0;j<64;j++)rect(j%2?'#f6f4cc5a':'#c2e7be3a',rng()*640,180+rng()*128,12+rng()*49,1+rng()*3);
    for(const [x,y,s] of [[40,217,.76],[275,242,.87],[547,193,.59],[389,259,.92]]){
      ellipse('#185945',x,y+4,61*s,19*s);
      ellipse('#72af71',x,y,61*s,19*s);
      ellipse('#559966',x+7,y-3,45*s,13*s);
    }
    for(const [x,y,s] of [[201,181,1.18],[442,153,.91]]){
      ctx.save();ctx.translate(x,y);ctx.scale(s*.71,s);
      ellipse('#16485e6e',0,39,132,10);
      path('#398550','M0 0Q8 19 2 41',7);
      for(let j=-3;j<=3;j++)blade(0,0,j*.406,117-Math.abs(j)*7,52,'#db5885','#ffada6');
      for(let j=-2;j<=2;j++)blade(0,3,j*.65,74-Math.abs(j)*6,48,'#b5436e','#f3768b');
      ellipse('#eab45c',0,0,33,9);
      ctx.restore();
    }
  }else if(orchid){
    for(const start of specimen?[206]:close?[93,405]:[42,314,496]){
      ctx.save();ctx.translate(start,0);ctx.scale(close?1.1:.83,close?1:.82);
      if(!close)ctx.translate(0,50);
      if(specimen){ctx.translate(0,-121);ctx.scale(2.7,1.75);}
      path(leaf,'M-28 320 Q-8 35 89 82',6);
      for(const [u,v,s] of [[111,92,.45],[70,79,.69],[26,94,.81],[49,131,.95],[-2,161,.87]]){
        flower(u,v,s);
      }
      ctx.restore();
    }
  }else if(key==='CITRUS'){
    path('#576340','M83 320 Q304 82 619 106 M142 242 Q183 61 378 39 M420 320 Q390 157 66 65',12);
    for(let i=0;i<(specimen?12:22);i++){
      const x=34+rng()*575,y=74+rng()*151;
      for(let j=0;j<4;j++)blade(x,y,j*1.63+1.1,39+rng()*36,33,leaf,light);
      if(i%2)continue;
      const r=specimen?34:close?22:17;
      ellipse('#c47022',x,y+15,r,r+3);ellipse('#f6a12e',x-1,y+13,r,r+2);
      ellipse('#ffc555',x-5,y+7,r*.69,r*.62);ellipse('#fff0ab',x-9,y+3,3);
      blade(x,y-6,-1.63,r*1.64,16,leaf,light);
    }
  }else if(key==='FERNS'){
    for(const x of specimen?[171,478]:close?[78,463]:[25,289,511]){
      frond(x,345,-.84,.81,false);frond(x,345,specimen?-.7:-.34,specimen?1.48:1.25,false);frond(x,345,.52,.95,false);
    }
  }else{
    for(const x of specimen?[328]:[119,482]){
      const y=specimen?77:close?83:54;
      path(leaf,'M'+(x-50)+' 334 Q'+(x-12)+' 216 '+x+' '+y,17);
      for(const a of [-2.53,-2.03,-1.4,-.55,.6,1.26,1.83,2.25])
        frond(x,y,a,specimen?1.12:.79,true);
    }
    for(let i=-4;i<=4;i++)
      blade(391,365,i*.246,215-Math.abs(i)*13,52,leaf,i%2?light:'#83b995');
  }
  for(let i=0;i<8;i++)spray(i*95-12,367,112+rng()*32);
  rect(fade('#457c7a00','#144546b8',170,309),0,150,640,170);
  rect(fade('#12454572','#21454000',0,55),0,0,640,57);
  path('#f7ffe62e','M80 0 H154 L4 320 H-70Z M163 0 H184 L34 320 H13Z M433 0 H607 L457 320 H283Z');
  for(let i=0;i<340;i++){
    const x=rng()*640,y=rng()*320;
    ellipse('#e7fff976',x,y,1,1+rng()*2.5);
  }
  grain(seed,2500);
}

export function glasshouse(atlas,f,key,len,lo,hi,view='gallery') {
  // Turn the sprays towards one another at adjacent corners. Reuse the
  // planted panes without flipping the gallery names or directional signs.
  atlas.panel(f,0,(lo+hi)/2,.005,len-.37,hi-lo,key+'-'+view,ctx=>conservatory(ctx,key,view),
    {tw:view==='specimen'?448:640,mirror:Math.abs(f.angle)===Math.PI/2});
}

// Shape motifs remain distinct even without colour. The details are held
// between the corner posts, behind the front edge of the original trim.
export function transom(f,key,w,bays,high) {
  const {trim}=collections[key], bay=w/bays;
  const brace=(u,y,a,b,c)=>f.tilt((u+a)/2,(y+b)/2,.011,Math.hypot(a-u,b-y)+.005,.042,.016,c,'metal',0,Math.atan2(b-y,a-u));
  for(let i=0;i<bays;i++){
    const u=(i+.5-bays*.5)*bay;
    if(key==='ORCHIDS'){
      const arch=t=>[u+Math.cos(t)*bay*.48,high-.39+Math.sin(t)*.34];
      for(let j=0;j<8;j++)brace(...arch(j*Math.PI/8),...arch((j+1)*Math.PI/8),0xf4d19a);
    }else if(key==='FERNS'){
      for(const side of [-1,1])brace(u,high-.05,u+side*bay*.48,high-.35,trim);
    }else if(key==='CITRUS'){
      f.box(u,high-.19,.011,bay*.97,.048,.016,0xffedbf,'metal');
      f.box(u,high-.09,.012,.054,.18,.016,trim,'metal');
    }else{
      for(const side of [-1,1])brace(u+side*.11,high,u+side*.32,high-.32,0xefcd8b);
      f.box(u,high-.32,.011,bay*.97,.043,.016,0xd6b276,'metal');
    }
  }
}
