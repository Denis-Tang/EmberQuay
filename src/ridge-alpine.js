import * as T from 'three';
import {artCatalogFor} from './art-catalog.js';
import {random} from './world-kit.js';

const {lerp,smoothstep}=T.MathUtils;
const tau=Math.PI*2;
const sun=new T.Vector3(-.63,.69,.41).normalize();

// A continuous seeded field in world coordinates, rather than a random value
// per triangle. The same field drives gullies, exposed bedrock and drifting snow.
const field=(()=>{
  const rand=random(6701),size=128,data=Float32Array.from({length:size*size},rand);
  return (x,y,mask=size-1)=>{
    const i=Math.floor(x),j=Math.floor(y),u=smoothstep(x-i,0,1),v=smoothstep(y-j,0,1);
    const a=i&mask,b=(i+1)&mask,c=(j&mask)*size,d=((j+1)&mask)*size;
    return lerp(lerp(data[c+a],data[c+b],u),lerp(data[d+a],data[d+b],u),v);
  };
})();

function strata(k){
  const size=512;
  return k.paintTexture(size,size,ctx=>{
    const image=ctx.createImageData(size,size),data=image.data;
    const encode=v=>Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055));
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x/size,v=y/size;
      // Both axes repeat exactly. Break up the sediment into patches rather
      // than high-contrast parallel lines that would shimmer in the distance.
      const bend=2*field(u*8,v*8,7)+1.3*Math.sin(tau*u);
      const bed=field(16*u,48*v+bend,15),seam=field(32*u+5,64*(v+u)+bend,31);
      const wash=field(4*u+4,8*v+5,3),rift=field(8*u+3,24*v+bend*.48,7);
      const grain=field(128*u,128*v),i=4*(y*size+x);
      // Pack broad snow retention, broken rock seams and powder grain into
      // one sRGB, mipmapped lookup; narrow striations never gate coverage.
      data[i]=encode(.07+.86*(.56*wash+.30*rift+.14*bed));
      data[i+1]=encode(.15+.65*(.31*bed+.54*seam+.15*grain));
      data[i+2]=encode(.23+.56*(.58*grain+.42*wash));data[i+3]=255;
    }
    ctx.putImageData(image,0,0);
  },{repeat:true,anisotropy:8});
}

const buffers=()=>({positions:[],colors:[],indices:[]});
function geometry({positions,colors,indices}){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  if(colors.length)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

// Angular lobes define individual massifs with broad flanks and valleys. The
// north-west col frames the red cableway; the eastern shoulder stays lower than
// the rear summits and quieter behind the domes and the weather mast.
const ranges=[
  {key:'tundra',rows:[0,.055,.115,.19,.28,.36,.44,.55,.71,.85,1]},
  {key:'cirques',rows:[0,.15,.28,.39,.49,.58,.66,.76,.89,1],
    start:62,end:114,base:-1.5,foot:-3,crest:12,seed:34,
    summits:[[-2.77,12,.43],[-1.84,16,.28],[-1.42,10,.19],[-.26,10,.33],[.33,19,.40],[1.58,9,.46],[2.38,14,.32]]},
  {key:'divide',rows:[0,.18,.34,.46,.55,.62,.71,.84,1],
    start:114,end:174,base:-3,foot:-9,crest:19,seed:81,
    summits:[[-2.86,29,.38],[-2.05,17,.32],[-1.27,13,.39],[-.88,20,.23],[-.38,26,.23],[-.05,19,.23],[.92,33,.36],[1.28,20,.26],[2.09,19,.35],[2.68,15,.30]]},
];

function relief(x,z,a,t,range){
  const gully=field(x*.13+z*.055,z*.087)-.5;
  const face=field(x*.31-z*.067,z*.24+11)-.5;
  if(range.key==='tundra'){
    const bank=smoothstep(t,0,.53)*(1-smoothstep(t,.52,1));
    const fold=field(x*.089,z*.073)*3.1+field(x*.18-11,z*.19)*1.5;
    const shoulder=1.8+2*field(3*Math.cos(a)-19,3*Math.sin(a))+1.25*Math.cos(a+1.4);
    // Lower the slope into the notch directly below the cableway descent.
    const col=1-.67*Math.exp(-((x+37)**2/66+(z+28)**2/117));
    return lerp(-.065,-1.5,smoothstep(t,.62,1))+col*bank*(shoulder+fold+2.7*gully+1.45*face);
  }
  let crown=range.crest;
  for(const [heading,height,width] of range.summits){
    const delta=Math.atan2(Math.sin(a-heading),Math.cos(a-heading));
    crown+=height*Math.exp(-Math.pow(delta/(width*(delta<0?1:.71)),2));
  }
  const warp=field(Math.cos(a)*6+range.seed,Math.sin(a)*6)-.5;
  const crest=.58+.14*warp+.036*Math.sin(11*a+range.seed);
  const rise=t<crest?Math.pow(smoothstep(t,0,crest),1.12):1-smoothstep(t,crest,1);
  const shoulder=(1-smoothstep(t,0,.28))*range.base+smoothstep(t,.79,1)*range.foot;
  const ribs=field(18*Math.cos(a+.16*t)+x*.017,range.seed+18*Math.sin(a+.16*t))-.5;
  return shoulder+rise*(crown+gully*8.1+ribs*14.5+face*4.2);
}

function slopes(k,bounds){
  const data=buffers(),uv=[],spans=[];
  const {minX,maxX,minZ,maxZ}=bounds,pad=.44;
  const corners=[[minX-pad,minZ-pad],[maxX+pad,minZ-pad],[maxX+pad,maxZ+pad],[minX-pad,maxZ+pad]];
  const sideSteps=55,count=sideSteps*4;
  // All layers use the same rays. The near edge follows the actual campus
  // rectangle (including its corners); the outer layer joints share positions.
  const rays=Array.from({length:count},(_,i)=>{
    const side=Math.floor(i/sideSteps),t=(i%sideSteps)/sideSteps;
    const [x0,z0]=corners[side],[x1,z1]=corners[(side+1)%4];
    const x=lerp(x0,x1,t),z=lerp(z0,z1,t),r=Math.hypot(x,z);
    return {a:Math.atan2(x,-z),r,dx:x/r,dz:z/r};
  });
  for(const range of ranges){
    const first=data.indices.length,firstVertex=data.positions.length/3;
    for(let j=0;j<range.rows.length;j++){
      const t=range.rows[j];
      for(let i=0;i<count;i++){
        const {a,r,dx,dz}=rays[i];
        const radius=lerp(range.start??r,range.end??62,t);
        const x=dx*radius,z=dz*radius,y=relief(x,z,a,t,range);
        data.positions.push(x,y,z);
        // Planar snow on the low slopes, shorter vertical contour spacing on the cliffs.
        uv.push(x*.056,(z+.36*y)*.056);
        if(j===range.rows.length-1)continue;
        const l=firstVertex+j*count+i,n=firstVertex+j*count+(i+1)%count;
        data.indices.push(l,n,l+count,n,n+count,l+count);
      }
    }
    spans.push({first,count:data.indices.length-first,firstVertex,
      vertexCount:data.positions.length/3-firstVertex,material:'snow-and-bedrock',part:range.key});
  }
  const g=geometry(data),{position,normal}=g.attributes;
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const n=new T.Vector3();
  for(const {firstVertex,vertexCount,part} of spans){
    for(let i=firstVertex;i<firstVertex+vertexCount;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i),distance=Math.hypot(x,z);
      n.fromBufferAttribute(normal,i);
      const plume=(field(.035*x+.071*y,.19*x+.13*z)-.5)*.32;
      const drift=(field(.098*x-.043*z,.11*z+.036*y)-.5)*.22;
      const pillow=part==='tundra'?.24*(1-smoothstep(y,.36,3.6)):.05*smoothstep(y,16,40);
      const retention=.45+1.06*(n.y-.81)+plume+drift+pillow;
      const light=.54+.57*Math.max(0,n.dot(sun));
      data.colors.push(light,retention,smoothstep(distance,54,157));
    }
  }
  g.setAttribute('color',new T.Float32BufferAttribute(data.colors,3));
  g.deleteAttribute('normal'); // The lighting term is baked at geometry vertices.
  const material=new T.MeshBasicMaterial({map:strata(k),vertexColors:true});
  // Macro cover follows slope and erosion. The filtered rock field breaks up
  // the snow/stone boundary after vertex interpolation, without overlay meshes.
  material.customProgramCacheKey=()=> 'ridge-alpine-strata';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 ledgeUV;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        ledgeUV=vec2(position.x-position.z*.71,position.y+.83*position.z+position.x*.51)*.094;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 ledgeUV;')
      .replace('#include <map_fragment>',`
      vec3 strata = texture2D(map, vMapUv).rgb;
      vec3 ledge = texture2D(map, ledgeUV).rgb;
      float settled = smoothstep(.38, .72, vColor.g + .58 * (strata.r - .5) + .29*(ledge.g-.47));
      vec3 stone = mix(vec3(.097,.117,.143), vec3(.177,.205,.274), vColor.b) * (.28+.62*strata.g+.85*ledge.g);
      vec3 powder = mix(vec3(.72,.80,.86), vec3(.63,.73,.88), vColor.b) * mix(.88,1.12,strata.b);
      diffuseColor.rgb *= mix(stone, powder, settled) * vColor.r;
    `).replace('#include <color_fragment>','').replace('#include <fog_fragment>',
      T.ShaderChunk.fog_fragment.replace('fogDensity * fogDensity','0.54 * fogDensity * fogDensity'));
  };
  return {mesh:new T.Mesh(g,material),spans};
}

function submit(k,mesh,name,spans){
  mesh.name=`Frost Peak / ${name}`;
  const art=artCatalogFor(k.world);
  if(art)mesh.userData.artAuditRanges=spans.map(span=>art.record('geometry',{...span,materialSlot:0}));
  k.world.add(mesh);
  return {batches:1,triangles:mesh.geometry.index.count/3};
}

const groves=[
  // West is a wooded descent; the east is a more open wind-scoured slope.
  [-37,3,6.2,11.4,13,7.3],[-46,-15,6.7,10.9,10,6.8],[-34,22,4.9,6.5,7,6.1],
  [-26,36,8.8,5.8,6,7.0],[-6,39,8.4,5.3,5,5.2],[25,39,7.4,5.6,6,5.8],
  [-43,-44,8.3,6.5,7,5.2],[-3,-37,8.0,6.1,5,4.6],[10,-41,6.6,5.5,6,4.4],
  [40,-19,4.7,9.8,5,5.6],[42,12,6.5,9.1,6,6.2],
];

function spruce(data,x,y,z,h,rand){
  const {positions,colors,indices}=data;
  const phase=rand()*tau,leanX=(rand()-.5)*.064,leanZ=(rand()-.5)*.064;
  const growth=.82+.34*rand(),bark=new T.Color(0x51483f),needle=new T.Color(0x32493f),
    tips=new T.Color(0x577066),snow=new T.Color(0xc5d2dd),tone=new T.Color();
  const aspect=.79+.24*rand(),snowfall=.58+.30*rand();
  const bend=t=>t*t;
  function vertex(dx,dy,dz,ink){
    const i=positions.length/3,t=bend(dy);
    positions.push(x+(dx+t*leanX)*h,y+dy*h,z+(dz+t*leanZ)*h);colors.push(ink.r,ink.g,ink.b);
    return i;
  }
  const trunk=positions.length/3;
  for(const [at,r] of [[-.024,.022],[.22,.016],[.67,.007],[1,.002]]){
    for(let i=0;i<5;i++){
      const a=phase+i*tau/5;
      vertex(r*Math.cos(a),at,r*Math.sin(a),bark);
    }
  }
  for(let j=0;j<3;j++)for(let i=0;i<5;i++){
    const a=trunk+j*5+i,b=trunk+j*5+(i+1)%5;
    indices.push(a,a+5,b,b,a+5,b+5);
  }
  const near=Math.hypot(x,z)<40&&h>4;
  const tiers=(near?10:7)+Math.floor(rand()*2),crownBase=.108+rand()*.064;
  for(let tier=0;tier<tiers;tier++){
    const progress=tier/(tiers-1),at=lerp(crownBase,.945,progress);
    const span=lerp(.265,.042,progress**.91)*growth*(tier===0?.81:1);
    const whorl=tier<tiers-3?(near?9:6):5,step=tau/whorl;
    const root=vertex(0,at+lerp(.17,.063,progress),0,snow);
    const under=vertex(0,at-.021,0,needle);
    const lobes=[];
    function tuft(a,r,dy,light,load){
      tone.copy(needle).lerp(tips,light).lerp(snow,load);
      return vertex(Math.cos(a)*r,at+dy,Math.sin(a)*r*aspect,tone);
    }
    for(let i=0;i<whorl;i++){
      const a=phase+tier*2.37+(i+.33*(rand()-.5))*step;
      const length=span*(.69+.53*rand()),dip=(.04+.41*rand())*span;
      const h=lerp(.083,.035,progress)+.069*(rand()-.5);
      const load=snowfall*(.41+.59*rand());
      lobes.push([
        tuft(a-.08,length*.53,h,.72,load),
        tuft(a,length,-dip,.25,load*(.16+.43*rand())),
        tuft(a+step*.56,length*(.4+.28*rand()),.009+.039*rand(),.37,load*.38),
      ]);
    }
    // Broad, overlapping canopies with lobed branch ends. A row of connected
    // snow pillows reads as foliage; the dark underside keeps the layers apart.
    for(let i=0;i<whorl;i++){
      const [shoulder,tip,notch]=lobes[i];
      const [next,nextTip]=lobes[(i+1)%whorl],prevNotch=lobes[(i+whorl-1)%whorl][2];
      indices.push(root,next,shoulder,shoulder,next,notch,shoulder,notch,tip,shoulder,tip,prevNotch,
        under,tip,notch,under,notch,nextTip);
    }
  }
}

function treeline(k,surface){
  const data=buffers(),rand=random(7352),planted=[],spans=[];
  const probe=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,16);
  for(const [cx,cz,rx,rz,count,height] of groves){
    const first=data.indices.length,firstVertex=data.positions.length/3;
    for(let i=0,placed=0;i<count*4&&placed<count;i++){
      const a=rand()*tau,r=Math.sqrt(rand());
      const x=cx+rx*r*Math.cos(a),z=cz+rz*r*Math.sin(a);
      if(planted.some(([px,pz])=>(x-px)**2+(z-pz)**2<2.8))continue;
      // Keep the cable cars and mast footings away from dense foliage.
      if((x>-65&&x< -8&&Math.abs(z+31)<6.2)||Math.hypot(x-23,z+29)<5||Math.hypot(x-6,z-28)<5)continue;
      probe.ray.origin.set(x,14,z);
      const [hit]=probe.intersectObject(surface,false);
      if(!hit||hit.point.y<.055||hit.face.normal.y<.63)continue;
      const h=height*(.44+.56*rand()**.62);
      spruce(data,x,hit.point.y-.025,z,h,rand);
      planted.push([x,z]);placed++;
    }
    if(data.indices.length>first)spans.push({first,count:data.indices.length-first,firstVertex,
      vertexCount:data.positions.length/3-firstVertex,material:'spruce',part:'grove'});
  }
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:1});
  return submit(k,new T.Mesh(geometry(data),material),'snow-loaded treeline',spans);
}

export function alpine(k,bounds){
  const {mesh,spans}=slopes(k,bounds);
  const land=submit(k,mesh,'glacial shoulders and divide',spans);
  const trees=k.withArt('treeline',()=>treeline(k,mesh));
  return {batches:land.batches+trees.batches,triangles:land.triangles+trees.triangles};
}
