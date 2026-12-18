import * as T from 'three';
import {random} from './world-kit.js';
import {artCatalogFor} from './art-catalog.js';

const PI=Math.PI;
// An occupied bay, not a lit pixel: blinds stop at different heights, curtains,
// doorframes and the dark shapes of furniture break up the panes at street scale.
function curtainWall(k,style){
  const t=k.paintTexture(1024,1024,c=>{
    const r=random(83241+style*371),cols=16,rows=12,cw=1024/cols,ch=1024/rows;
    const skins=[['#081226','#132836','#1c394a'],['#17122a','#32203d','#452747'],['#141c2e','#192436','#243443']][style];
    const lights=[['#84c9cc','#4e899a','#eac78d','#8caea1'],['#dbb493','#d79589','#86a5ac','#b5ad97'],['#d2bc90','#94a79c','#c8866f','#708f95']][style];
    c.fillStyle=skins[0];c.fillRect(0,0,1024,1024);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const x=i*cw,y=j*ch,col=lights[Math.floor(r()*4)],on=r()<(style===0?.22:style===1?.29:.24),gl=c.createLinearGradient(x,y,x+cw*.23,y+ch);
      gl.addColorStop(0,on?col:skins[1]);gl.addColorStop(1,on?skins[1]:skins[0]);c.fillStyle=gl;c.fillRect(x+3,y+4,cw-5,ch*(style===2?.70:.85));
      if(on){c.fillStyle='#15293978';c.fillRect(x+3+r()*19,y+4,cw*(.11+r()*.25),ch*.71);c.fillStyle=col;c.fillRect(x+5,y+5,cw*.69,2.8);
        if(r()<.56){c.fillStyle='#172432b0';for(let h=4,max=ch*(.2+r()*.47);h<max;h+=6)c.fillRect(x+4,y+h,cw-7,2.4);}
        if(r()<.53){c.fillStyle='#20303cbd';c.fillRect(x+cw*.24,y+ch*.59,cw*.44,ch*.25);c.fillRect(x+cw*.61,y+ch*.51,cw*.12,ch*.21);}
      }else{c.fillStyle=skins[2]+'77';c.fillRect(x+3,y+4,cw*.13,ch*.7);if(r()<.3)c.fillRect(x+6,y+ch*.2,cw-14,2);}
      c.fillStyle='#101d2ad9';c.fillRect(x+cw*.57,y+3,2,ch*.85);c.fillStyle=skins[2];c.fillRect(x,y+ch-4,cw,2);if(style===2){c.fillRect(x+2,y+ch*.73,cw-4,4);c.fillRect(x+cw*.81,y+ch*.79,cw*.15,ch*.12);}
    }
  },{repeat:true});
  const mat=new T.MeshBasicMaterial({map:t,vertexColors:true});
  mat.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 glassP,glassN;').replace('#include <begin_vertex>','#include <begin_vertex>\nglassP=(modelMatrix*vec4(position,1.)).xyz;glassN=normal;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 glassP,glassN;
      float spill(vec3 p,vec3 c,vec3 scale){vec3 v=(p-c)/scale;return exp(-dot(v,v));}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        // Large fixtures wash the skin immediately around their own mounting.
        // The occupied windows are still lit independently behind the reflective glazing.
        vec3 p=glassP; vec3 light=vec3(.43,.006,.095)*spill(p,vec3(-8.4,12.4,10.),vec3(6.,7.8,8.))
          +vec3(.012,.31,.58)*spill(p,vec3(10.5,13.6,9.0),vec3(5.2,8.5,8.))
          +vec3(.27,.10,.028)*spill(p,vec3(-12.9,17.2,-8.9),vec3(4.8,9.,7.5))
          +vec3(.021,.19,.22)*spill(p,vec3(-4.,29.,-45.),vec3(12.,9.2,8.))
          +vec3(.29,.030,.090)*spill(p,vec3(30.3,12.9,-4.9),vec3(7.,11.,10.))
          +vec3(.26,.078,.024)*spill(p,vec3(-21.,18.,-35.),vec3(7.,10.,8.));
        float fres=pow(1.-abs(dot(normalize(glassN),normalize(cameraPosition-p))),2.0);
        diffuseColor.rgb+=light*(.10+.46*fres+.47*max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b));`);
  };return mat;
}
export function towers(k){
  const art=artCatalogFor(k.world),name='Arc Undercity / occupied curtain walls';
  const batches=['cobalt-glazing','copper-glazing','zinc-glazing'].map((designKey,style)=>({pos:[],uv:[],col:[],ids:[],ranges:[],mat:curtainWall(k,style),designKey}));
  // Faceted lofts. Each section can recede, cantilever or shear independently;
  // the glass follows the true perimeter, retaining constant room/floor scale.
  function shell(x,z,y,w,d,h,style,{yaw=0,cut=.17,tx=0,tz=0,topW=1,topD=1,round=false,seed=0}={}){
    const batch=batches[style],cs=Math.cos(yaw),sn=Math.sin(yaw);
    const record=(part,first,firstVertex)=>{if(art)batch.ranges.push(art.record('geometry',{
      part,first,count:batch.ids.length-first,firstVertex,vertexCount:batch.pos.length/3-firstVertex,
      designKey:batch.designKey,material:`${name} / ${batch.designKey}`,materialSlot:0,
    }));};
    const pts=round?Array.from({length:16},(_,i)=>[Math.sin(i*PI/8)/2,Math.cos(i*PI/8)/2]):[[-.5+cut,.5],[.5-cut,.5],[.5,.5-cut],[.5,-.5+cut],[.5-cut,-.5],[-.5+cut,-.5],[-.5,-.5+cut],[-.5,.5-cut]];
    const at=(p,upper)=>{const a=p[0]*w*(upper?topW:1)+(upper?tx:0),b=p[1]*d*(upper?topD:1)+(upper?tz:0);return [x+a*cs+b*sn,y+(upper?h:0),z-a*sn+b*cs];};
    let offset=seed;for(let j=0;j<pts.length;j++){
      const a=pts[j],b=pts[(j+1)%pts.length],p=at(a,false),q=at(b,false),dx=q[0]-p[0],dz=q[2]-p[2],len=Math.hypot(dx,dz),start=batch.pos.length/3;
      const shade=.76+.30*(dx/len*.57-dz/len*.82);for(const [p3,u,v,lit] of [[p,0,0,.80],[q,len,0,.80],[at(b,true),len,h,1.12],[at(a,true),0,h,1.12]]){
        batch.pos.push(...p3);batch.uv.push((offset+u)/(style===0?14.7:17.6),(seed*2+y+v)/(12*(style===2?2.15:1.84)));batch.col.push(shade*lit,shade*lit,shade*lit);}
      const first=batch.ids.length;
      batch.ids.push(start,start+1,start+2,start,start+2,start+3);record(`facade-${j}`,first,start);offset+=len;
    }
    const start=batch.pos.length/3,first=batch.ids.length;
    for(const p of pts){batch.pos.push(...at(p,true));batch.uv.push(.02,.02);batch.col.push(.44,.48,.53);}for(let j=1;j<pts.length-1;j++)batch.ids.push(start,start+j+1,start+j);
    record('roof-cap',first,start);
  }
  function flush(){let triangles=0;for(const {pos,uv,col,ids,mat,ranges} of batches){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(ids);g.computeVertexNormals();const mesh=new T.Mesh(g,mat);mesh.name=name;
    if(art)mesh.userData.artAuditRanges=ranges;
    k.world.add(mesh);triangles+=ids.length/3;}return{batches:3,triangles};}
  return {shell:(id,...params)=>k.withArt(id,()=>shell(...params)),flush};
}
