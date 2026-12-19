import * as T from 'three';
import {random} from './world-kit.js';
import {artCatalogFor} from './art-catalog.js';
import {frontage} from './facades.js';

// Bake wheel ruts, windblown powder and boot prints into one opaque surface.
// No overlapping track decals, including at the four road junctions.
export function snowfield(k,routes,porches){
  const size=2048, width=66, depth=62;
  const map=k.paintTexture(size,size,ctx=>{
    const rand=random(9237);
    ctx.scale(size/width,size/depth);ctx.translate(width/2,depth/2);
    ctx.fillStyle='#cbd6e4';ctx.fillRect(-33,-31,66,62);
    for(let i=0;i<3100;i++){
      ctx.fillStyle=i%2?'rgba(113,137,168,.045)':'rgba(255,255,255,.09)';
      ctx.beginPath();ctx.ellipse(rand()*56-28,rand()*52-26,.1+rand()*1.9,.04+rand()*.35,-.42+rand()*.19,0,Math.PI*2);ctx.fill();
    }
    // Buried lane paint shares the snow's depth and mip chain, even at grazing angles.
    ctx.fillStyle='#b06836e0';
    for(let i=0;i<48;i++){
      const a=Math.PI*i/24;
      if(Math.abs(Math.sin(a))<.38)continue;
      ctx.save();ctx.translate(0,-1);ctx.rotate(-a);ctx.fillRect(-.24,5.795,.48,.11);ctx.restore();
    }
    for(const [x,z,yaw,length] of routes){
      ctx.save();ctx.translate(x,z);ctx.rotate(-yaw);
      for(const side of [-1,1]){
        ctx.fillStyle='#ab6530cf';
        for(let s=-length/2+.56;s<length/2;s+=2.6)ctx.fillRect(side*2.05-.052,s-.525,.104,1.05);
        const u=side*.92;
        const rut=ctx.createLinearGradient(u-.45,0,u+.45,0);
        for(const [t,c] of [[0,'#d9e1ee00'],[.17,'#f3f4f47a'],[.28,'#8395b196'],[.64,'#97abc286'],[.81,'#e2e9eead'],[1,'#d9e1ee00']])rut.addColorStop(t,c);
        for(let v=-length/2;v<length/2;v+=.235){
          const offset=.066*Math.sin(v*.74)+.024*rand();
          ctx.globalAlpha=Math.min(1,(length*.5-Math.abs(v))*.56)*(.65+.23*Math.sin(v*1.64)+rand()*.12);
          ctx.fillStyle=rut;ctx.fillRect(u-.45,v,.9,.238);
          ctx.fillStyle=`rgba(86,108,136,${.07+rand()*.19})`;
          ctx.fillRect(u-.19+offset,v,.32+rand()*.11,.08);
          ctx.fillStyle='rgba(242,248,255,.23)';ctx.fillRect(u-.16+offset,v+.08,.31,.044);
        }
        ctx.globalAlpha=1;
      }
      ctx.restore();
    }
    for(const b of k.blocks){
      if(b.bottom>.16)continue;
      for(let i=1;i<=9;i++){
        const d=i*.069;
        ctx.fillStyle='rgba(46,61,89,.046)';ctx.beginPath();
        ctx.roundRect(b.minX-d,b.minZ-d,b.maxX-b.minX+2*d,b.maxZ-b.minZ+2*d,d);ctx.fill();
      }
    }
    for(const [x,z,angle,count] of [[-13.55,13.2,0,12],[9.8,-4.6,0,9],[13.4,-13,Math.PI,12],[-10.54,-13.2,Math.PI,10],[-7.55,7.1,-1.3,11],[2,16.9,2.97,17]]){
      ctx.save();ctx.translate(x,z);ctx.rotate(angle);
      for(let i=0;i<count;i++){
        const side=i%2?1:-1;
        ctx.save();ctx.translate(side*.11+.012*i*i,.35+i*.413+rand()*.05);ctx.rotate(-.05*i-side*.13);
        ctx.fillStyle=`rgba(81,100,124,${.28+.27*rand()})`;
        ctx.beginPath();ctx.ellipse(0,-.05,.072,.102,0,0,Math.PI*2);ctx.fill();
        ctx.fillRect(-.055,.071,.11,.084);ctx.restore();
      }
      ctx.restore();
    }
    // Low-frequency wind scour across both the fresh powder and the packed tracks.
    for(let i=0;i<1200;i++){
      const x=rand()*54-27,z=rand()*50-25;
      ctx.save();ctx.translate(x,z);ctx.rotate(-.57+.24*rand());ctx.scale(.28+rand()*1.72,.15+rand()*.55);
      const g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,i%3?'#ffffff36':'#4c638340');g.addColorStop(1,'#cbd6e400');
      ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    // Lamplight ends at the threshold, under the boot prints and snow flecks.
    for(const [x,z] of porches){
      const glow=ctx.createRadialGradient(x,z,0,x,z,1.86);
      glow.addColorStop(0,'#ffd38e93');glow.addColorStop(.5,'#ffd6984a');glow.addColorStop(1,'#ffd69800');
      ctx.fillStyle=glow;ctx.fillRect(x-2,z-2,4,4);
    }
    // Short, stretched clumps break up the polished tracks without alpha-tested grain.
    for(let i=0;i<32000;i++){
      ctx.fillStyle=i%2?'#ffffff36':'#69768129';
      ctx.fillRect(rand()*54-27,rand()*50-25,.028+rand()*.073,.03+rand()*.039);
    }
  },{anisotropy:16});
  const geo=new T.PlaneGeometry(width,depth);
  geo.rotateX(-Math.PI/2);
  const material=new T.MeshStandardMaterial({map,roughness:.96});
  material.userData.worldSurface='powder';
  material.userData.scanPlane=[width,depth];
  const mesh=new T.Mesh(geo,material);
  mesh.name='Frost Peak / packed powder';mesh.receiveShadow=true;
  const art=artCatalogFor(k.world);
  if(art)mesh.userData.artAuditRanges=[art.record('geometry',{first:0,count:6,firstVertex:0,vertexCount:4,material:'powder',materialSlot:0})];
  k.world.add(mesh);
  return {batches:1,triangles:2};
}

// A tapering drift, highest against the wall. Vary ridgeline and toe independently.
export function drifts(k){
  const rand=random(1407);
  function bank(x,z,yaw,length,height,reach){
    const count=Math.ceil(length*3),geo=new T.PlaneGeometry(length,1,count,4);
    const p=geo.attributes.position;
    for(let i=0;i<=count;i++){
      const phase=i/count,fall=Math.pow(Math.sin(phase*Math.PI),.52);
      const peak=fall*height*(.78+rand()*.19+.14*Math.sin(phase*9));
      const width=fall*reach*(.84+rand()*.26);
      for(let j=0;j<=4;j++){
        const t=j/4;
        p.setXYZ(j*(count+1)+i,length*(phase-.5),peak*(1-t*t)-.028,width*t-.053);
      }
    }
    geo.computeVertexNormals();frontage(k,x,z,yaw).geo(geo,0,0,0,0xdbe3ed,'pave');geo.dispose();
  }
  for(const side of [-1,1]){
    for(const z of [-13,-3.6,4.9,12.5,21])bank(side*26,z,-side*Math.PI/2,5+rand()*1.8,.3+rand()*.28,.68+rand()*.37);
    for(const x of [-18,-6,4,15])bank(x,side*24,side>0?Math.PI:0,7.6,.48,.94);
  }
  for(const [x,z,yaw,len] of [[-8,10.95,Math.PI/2,3.4],[-15.6,10.45,-Math.PI/2,4.6],[9.6,10.2,-Math.PI/2,6.9],[16,9.5,Math.PI/2,5],[7.7,-7.71,-Math.PI/2,5],[15.5,-10,Math.PI/2,5.45],[-8.6,-10.97,Math.PI/2,4],[-15.8,-8.7,-Math.PI/2,4.35],[-2.4,-15.1,0,3.9],[3.7,-1,Math.PI/2,4],[-3.7,-1,-Math.PI/2,3.8]])bank(x,z,yaw,len,.26,.49);
}
