import * as T from 'three';
import {frontage} from './facades.js';
import {random} from './world-kit.js';

const oak=0x72412c, dark=0x442d28, cedar=0x985937, chalk=0xede0be;
const indigo=0x254d72, teal=0x367574, clay=0xb35835, brass=0xc18a47;
const pi=Math.PI;

function relief(f,points,z,depth,color,material='plaster',hole){
  const shape=new T.Shape(points.map(([u,y])=>new T.Vector2(u,y)));
  if(hole)shape.holes.push(new T.Path(hole.map(([u,y])=>new T.Vector2(u,y))));
  const g=new T.ExtrudeGeometry(shape,{bevelEnabled:false,depth});
  f.geo(g,0,0,z,color,material);g.dispose();
}

// The plaster ends in an actual broken edge. The original ashlar shows through
// below, with a thinner layer of ochre render between stone and limewash.
function renderWall(f,w,h,seed){
  const rng=random(seed), end=w/2, edge=[];
  for(let i=0;i<=36;i++){
    const t=i/36, u=(t-.5)*w;
    const rise=.12+.81*Math.pow(1-t,8)+.46*Math.pow(t,5)+.35*Math.exp(-((t-.65)**2)/.006);
    edge.push([u,rise+rng()*.14]);
  }
  // One old repair at the street corner, opened up at the lower joint.
  const chip=seed===611?[[-3.52,1.24],[-3.24,1.38],[-3.26,1.53],[-3.03,1.51],[-2.79,1.74],[-2.89,1.81],[-3.16,1.81],[-3.12,1.98],[-3.41,2.06],[-3.5,1.92]]:null;
  relief(f,[...edge,[end,h],[-end,h]],.006,.043,0xc59365,'plaster',chip);
  const outer=edge.map(([u,y])=>[u,y+.09+rng()*.12]);
  const spall=chip?.map(([u,y])=>[u+(u+3.16)*.14,y+(y-1.67)*.22]);
  relief(f,[...outer,[end,h-.025],[-end,h-.025]],.036,.043,chalk,'plaster',spall);
  // Tide line of indigo wash: a brush edge, not a ruler-straight skirting.
  const top=outer.map(([u,y])=>[u,Math.max(y+.045,.89+.043*Math.cos(u*3)+rng()*.035)]);
  relief(f,[...outer,...top.reverse()],.064,.033,0x568486);
  for(const s of [-1,1]){
    const x=s*(end-.42);
    f.box(x,h-.23,.13,.16,.48,.23,oak,'wood');
  }
}

function shutter(f,x,sill,width,height,paint){
  const y=sill+height/2;
  f.box(x,y,.108,width+.24,height+.27,.086,0xc3a37d);
  f.box(x,y,.162,width+.075,height+.11,.065,dark,'wood');
  for(const s of [-1,1]){
    const u=x+s*width*.25;
    f.box(u,y,.201,width*.5-.028,height,.045,paint,'wood');
    for(let i=0;i<5;i++)f.tilt(u,sill+height*(.20+i*.15),.242,width*.5-.13,height*.13,.045,paint,'wood',-.38);
    for(const a of [-1,1])f.box(u,y+a*height*.436,.24,width*.5-.017,.10,.055,paint,'wood');
  }
  f.box(x,sill-.085,.19,width+.38,.14,.39,0xdaac75);
  f.box(x,sill+height+.10,.19,width+.36,.14,.31,oak,'wood');
}

function pot(f,u,y,v,s,glaze){
  const profile=[[.01,0],[.14,0],[.21,.19],[.20,.29],[.124,.36],[.14,.4],[.123,.42],[.098,.4],[.09,.34],[0,.32]];
  const g=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r*s,h*s)),12);
  f.geo(g,u,y,v,glaze);g.dispose();
  f.cyl(u,y+s*.242,v,.212*s,.216*s,.042*s,0xe6b779,'stone',12);
}

// Each cloth is one continuous, opaque folded sheet. The woven borders share
// vertices with the dyed panels instead of floating a decal in front of them.
function cloth(f,x,y,z,width,length,color,phase){
  const nx=24, ny=28, bands=new Map();
  function point(i,j){
    const a=i/nx, t=j/ny, fold=Math.sin(a*19+phase+.32*Math.sin(4*t));
    return [x+width*(a-.5)+t*.076*Math.sin(phase+t*3),
      y-t*(length+.055*Math.sin(phase+7*a)+.022*fold),z+.075*fold+.036*Math.sin(36*a)+.095*Math.sin(pi*t)];
  }
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const diamond=Math.abs((i%8)-3.5)+Math.abs(j-22.5);
    const thread=j===17||j===26||i===1||i===22||diamond===3;
    const dye=thread?0xe6c791:diamond<3?0x469491:color;
    if(!bands.has(dye))bands.set(dye,[]);
    const a=point(i,j), b=point(i,j+1), c=point(i+1,j+1), d=point(i+1,j);
    bands.get(dye).push(...a,...b,...c,...a,...c,...d);
  }
  for(const [dye,xyz] of bands){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.computeVertexNormals();f.geo(g,0,0,0,dye,'fabric');g.dispose();
  }
}

function balcony(f){
  for(const u of [-2.8,-1.55,-.3,.95]){
    f.box(u,3.21,.53,.16,.19,1.16,oak,'wood');
    f.rod(u,2.65,.09,u,3.19,.92,.085,cedar,'wood',6);
    f.box(u,3.83,.96,.11,1.06,.11,oak,'wood');
    f.box(u,5.30,.57,.15,.18,1.25,cedar,'wood');
  }
  f.box(-.93,3.34,.55,4.04,.12,1.03,cedar,'wood');
  f.box(-.93,4.28,.96,4.06,.12,.17,oak,'wood');
  for(let i=0;i<18;i++)f.box(-2.69+.207*i,3.82,.96,.056,.84,.06,cedar,'wood');
  f.tilt(-.93,5.47,.58,4.33,.10,1.34,oak,'wood',.08);
  f.rod(-2.97,5.13,1.08,1.14,5.13,1.08,.055,dark,'wood');
  cloth(f,-2.10,5.15,1.21,1.22,2.33,indigo,.1);
  cloth(f,-.95,5.15,1.21,.83,1.76,0x328587,2.1);
  pot(f,.37,3.4,.61,1.38,clay);
}

function workshop(f){
  // A sealed joinery door with a fanlight, inset planks and two brass pulls.
  const x=1.84;
  const arch=[[-.97,.05],[.97,.05]];
  for(let i=0;i<=16;i++)arch.push([.97*Math.cos(i*pi/16),1.94+.97*Math.sin(i*pi/16)]);
  relief(f,arch.map(([u,y])=>[x+u,y]),.075,.056,0xbe8d58,'stone');
  relief(f,arch.map(([u,y])=>[x+.87*u,y*.94]),.12,.047,0x213e49,'wood');
  for(let i=-3;i<=3;i++)f.box(x+i*.22,1,.185,.207,1.87,.05,0x355e6a,'wood');
  for(const h of [.22,1.84])f.box(x,h,.225,1.59,.115,.064,indigo,'wood');
  for(let i=0;i<7;i++){
    const a=pi*(i+1)/8;
    f.rod(x,1.95,.185,x+.72*Math.cos(a),1.95+.72*Math.sin(a),.185,.022,brass,'metal');
  }
  for(const s of [-1,1])f.ball(x+s*.17,1.05,.25,.047,.061,.052,brass,'metal');
  shutter(f,-1.53,1.19,1.42,1.05,teal);
  pot(f,-1.95,1.17,.24,.92,clay);pot(f,-1.57,1.17,.23,.67,indigo);
  shutter(f,2.04,3.45,1.08,1.17,indigo);
  shutter(f,-.18,3.64,1.04,1.1,teal);
  balcony(f);
}

// Skeins on a drying rack: the bound waist and the coloured ends distinguish
// the workshop from an ordinary house, even when looking away from the vat.
function dryingRack(f){
  const loop=new T.TorusGeometry(1,.17,6,20);
  f.rod(-2.58,3.06,.37,-1.06,3.06,.37,.042,oak,'wood');
  for(const u of [-2.5,-1.14])f.rod(u,3.06,.08,u,3.06,.43,.047,oak,'wood');
  for(let i=0;i<4;i++){
    const u=-2.36+i*.36, drop=[.48,.57,.52,.45][i];
    f.geo(loop,u,3.06-drop,.37,[0xc68c4e,0x214f6d,0x3e8780,0xe6c487][i],'fabric',.132,drop,.28);
    f.box(u,3.04-drop,.37,.32,.089,.11,0xab8153,'fabric');
  }
  loop.dispose();
}

function sideLane(f){
  shutter(f,-1.52,3.48,1.12,1.27,teal);
  shutter(f,1.06,3.48,1.34,1.27,indigo);
  f.box(.18,2.88,.47,4.57,.13,.79,oak,'wood');
  for(const u of [-1.86,.14,2.2]){
    f.tilt(u,3.01,.53,.124,.128,1.16,cedar,'wood',.14);
    f.rod(u,2.36,.1,u,2.89,.77,.063,oak,'wood');
  }
  f.rod(-2.14,2.78,.89,2.38,2.78,.89,.052,cedar,'wood');
  cloth(f,-1.14,2.82,1.01,1.38,.52,0xb6693a,.58);
  cloth(f,.33,2.82,1.01,1.24,.55,indigo,2.42);
  shutter(f,.19,1.03,1.68,1.12,0x547773);
  pot(f,-.42,1.01,.22,.91,clay);
  pot(f,-.05,1.01,.24,.63,0xca8c41);
}

export function dyehouse(k,x,z,w,d,h){
  const sides=[frontage(k,x,z+d/2),frontage(k,x-w/2,z,-pi/2),frontage(k,x,z-d/2,pi),frontage(k,x+w/2,z,pi/2)];
  sides.forEach((f,i)=>{
    const width=i%2?d:w;
    renderWall(f,width,h,611+i);
    f.box(0,h-.11,.09,width+(i%2?-.06:.40),.12,.22,oak,'wood');
    f.box(0,h+.06,.04,width+(i%2?-.25:.39),.18,.31,0xd1a372);
  });
  workshop(sides[0]);sideLane(sides[1]);
  dryingRack(sides[2]);
  shutter(sides[2],-1.86,3.43,1.26,1.31,indigo);
  shutter(sides[3],.96,3.34,1.31,1.2,teal);
  k.box(x,h-.05,z,w-.04,.13,d-.04,0xc0a380,'plaster');
  k.box(x+1.37,h+.37,z-.74,3.02,.79,2.52,0xdfcda5,'plaster');
  k.box(x+1.37,h+.8,z-.74,3.23,.13,2.7,0xad7046);
}

export function dyeVat(k,x,z,w,d,h){
  k.box(x,h/2-.05,z,w,h-.10,d,0x86513a,'wood');
  for(const s of [-1,1]){
    k.box(x,h-.06,z+s*(d-.16)/2,w,.12,.16,0xa3704a,'wood');
    k.box(x+s*(w-.16)/2,h-.06,z,.16,.12,d-.33,0xab7048,'wood');
  }
  // Matte indigo bath: the default water shader puts a sun glint at eye level.
  k.box(x,h-.067,z,w-.32,.025,d-.32,0x214761,'fabric');
  for(const [offset,tone] of [[-.86,oak],[-.56,cedar]])k.box(x+offset,h-.016,z,.28,.046,d-.32,tone,'wood');
  for(const y of [.18,h-.25])k.box(x,y,z,w+.025,.086,d+.025,0x5b4940,'metal');
}
