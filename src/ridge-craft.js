import {random} from './world-kit.js';
import {brushes} from './cover-art.js';

// Separate room layouts share a single opaque window atlas with the field equipment.
function room(ctx,lit,bay){
  const {rect,fade,ellipse,grain}=brushes(ctx),r=random(173+bay);
  rect(lit?fade('#754132','#ffd694'):fade('#24334a','#8394a8'),0,0,640,320);
  if(lit){
    rect('#663932',0,0,640,29);
    rect('#784736',121,30,12,167);
    rect('#894638',460,28,16,198);
    rect('#fff1b1',182,46,228,13,4);
    const glow=ctx.createRadialGradient(293,64,14,293,67,205);
    glow.addColorStop(0,'#ffedabec');glow.addColorStop(1,'#ffa44900');
    rect(glow,0,0,640,300);
    for(let i=0;i<8;i++)rect(i%2?'#875139':'#633937',471+i*15,140+r()*24,12,75);
    rect('#543331',0,211,640,109);
    const desk=bay?154:285;
    rect('#392e32',desk,137,129,58,5);
    rect('#412b29',desk+53,183,17,30);
    rect('#616674',desk+7,142,115,45);
    for(let i=0;i<8;i++)rect('#a0b5b8',desk+13+12*i,178-r()*16,7,3);
    rect('#59362f',desk+152,179,32,34,5);
    for(let j=-2;j<=2;j++)ellipse('#624835',desk+168+j*11,162+Math.abs(j)*6,7,28,j*-.49);
    for(let i=0;i<3;i++)rect('#a46a4a',desk-75,202-i*8,54,6);
    rect('#da945c',0,212,640,5);
    for(const x of [12,581])rect('#763c34ad',x,0,48,320);
  }else{
    // One skyline spans the whole row; no isolated zigzag repeated in every pane.
    for(let layer=0;layer<2;layer++){
      ctx.fillStyle=layer?'#32435b77':'#beccda2b';ctx.beginPath();ctx.moveTo(0,320);
      for(let i=0;i<=64;i++){
        const t=(bay+i/64)*Math.PI*2/5;
        ctx.lineTo(i*10,166+layer*17+Math.sin(t*3)*32+Math.cos(t*7)*14+r()*10);
      }
      ctx.lineTo(640,320);ctx.fill();
    }
    rect(fade('#23334b00','#182534bd',174,320),0,174,640,146);
    rect('#17283d70',0,0,640,33);
    rect('#b3ccde15',75+bay*116,0,31,290);
    if(bay===3)for(let i=0;i<6;i++)rect('#1d2c424f',0,33+i*18,640,12);
  }
  for(let i=0;i<126;i++)ellipse('#dce8f12b',r()*640,317-r()**3*18,3+r()*12,2+r()*5);
  for(let i=0;i<42;i++)rect('#e1edff16',r()*640,276+r()*22,1+r()*4,-89*r()**2);
  rect('#1c2539a6',0,0,11,320);rect('#1c25397a',0,0,640,9);
  grain(812+bay,800);
}

export function glazing(atlas,f,u,y,v,w,index){
  const lit=index%5===1,bay=lit?index%3:index%5;
  f.box(u,y,v,w,1.06,.04,0x243749,'glass');
  atlas?.panel(f,u,y,v+.025,w-.025,1.032,`window-${lit}-${bay}`,ctx=>room(ctx,lit,bay),{tw:320,th:192});
  f.box(u,y+.26,v+.053,w+.01,.052,.064,0x354555,'metal');
  f.box(u-w*.5,y,v+.036,.043,1.125,.095,0x344353,'metal');
  return lit;
}

// Two faces of the same enclosure. Flip destinations, never the lettering.
export function trailBoard(atlas,f,south){
  f.box(0,1.38,.015,2.74,1.58,.042,0x293947,'metal');
  atlas.panel(f,0,1.38,.047,2.66,1.5,south?'guide-south':'guide-north',ctx=>{
    const {rect,text,ellipse,path,grain}=brushes(ctx);
    rect('#25323a',0,0,640,320);
    ctx.textAlign='center';
    text('#c7d5d7','FROST PEAK    /    3 840 M',320,53,26);
    for(const sign of [-1,1]){
      const lodge=(sign<0)===south;
      ctx.save();ctx.translate(320+sign*148,0);
      rect(lodge?'#973a31':'#1d656d',-144,73,288,205,8);
      const ink='#f5eada';
      if(lodge){
        path(ink,'M-65 159 L0 98 L65 159 H43 V196 H12 V166 H-12 V196 H-43 V159 Z');
        rect(ink,26,106,14,28);
      }else{
        ellipse(ink,0,151,50,50);ellipse('#1d656d',0,151,41,41);
        ellipse(ink,0,151,15);ellipse(ink,0,151,74,5,-.52);
      }
      text(ink,lodge?'W   LODGE':'E   SKY LAB',0,248,31,242);
      ctx.scale(sign,1);path(ink,'M76 140 H96 V126 L126 151 L96 176 V162 H76 Z');ctx.restore();
    }
    for(const x of [20,620])for(const y of [22,298])ellipse('#91a0a4',x,y,5);
    grain(42,3800);
  },{tw:768,th:416,bevel:.009});
}

export function entry(f,u,v){
  for(const s of [-1,1]){
    const at=u+s*.48;
    f.box(at,1.59,v+.161,.73,.54,.061,0x54616c,'metal');
    f.box(at,1.59,v+.202,.61,.422,.036,0x2e4457,'glass');
    f.box(at,.25,v+.171,.83,.31,.047,0x66747c,'metal');
    for(const y of [.48,1.95])f.box(u+s*.926,y,v+.17,.126,.24,.107,0x82919c,'metal');
    f.box(u+s*.146,1.04,v+.25,.044,.39,.047,0xacb3b1,'metal');
    for(const y of [.86,1.22])f.box(u+s*.146,y,v+.203,.045,.044,.093,0x727e86,'metal');
    f.rod(u+s*1.02,2.2,v+.1,u+s*1.02,2.58,v+.55,.038,0x415467);
  }
  f.tilt(u,2.65,v+.31,2.42,.092,.75,0x465362,'metal',.11);
  f.tilt(u,2.718,v+.31,2.46,.06,.76,0xdce5eb,'pave',.11);
  f.box(u,2.464,v+.135,.81,.123,.17,0x323b45,'metal');
  f.box(u,2.451,v+.227,.68,.075,.044,0xffc185,'emissive');
  f.box(u,.033,v+.46,2.02,.063,.81,0x424855,'metal');
  for(let i=-4;i<=4;i++)f.box(u+i*.207,.068,v+.46,.144,.018,.71,0x59616c,'metal');
}

export function services(f,width,v,y,warm){
  // Bracketed conduit and a weatherproof junction box on the blind elevation.
  const steel=0x495768,pipe=warm?0x96644a:0x718895;
  for(const lift of [0,.17]){
    const riser=-width*.39-lift;
    f.rod(riser,y+lift,v+.095,width*.4,y+lift,v+.095,.052,pipe,'metal',8);
    f.rod(riser,.22,v+.095,riser,y+lift,v+.095,.046,pipe,'metal',8);
  }
  for(let i=-2;i<=2;i++)f.box(i*width*.18,y+.08,v+.095,.084,.35,.14,steel,'metal');
  const u=width*.285;
  f.box(u,1.68,v+.07,.54,.72,.14,steel,'metal');
  f.box(u,1.68,v+.146,.47,.64,.033,0x85939a,'metal');
  f.box(u,1.79,v+.17,.32,.11,.023,0xd39941,'metal');
  f.box(u,1.5,v+.174,.18,.052,.038,0x334457,'metal');
  for(const s of [-1,1])f.rod(u+s*.13,2,v+.115,u+s*.13,y,v+.115,.027,steel);
}
