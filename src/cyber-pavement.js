import * as T from 'three';
import {random} from './world-kit.js';

// All slabs, lane markings and expansion joints use the same surface pass.
// Wetness is part of the opaque slab, not a transparent quad over the AO depth pass.
export function finishPavement(world){
  const targets=[];
  world.traverse(o=>{if(o.material?.name==='World / pave'||o.material?.name==='World / stone')targets.push(o);});
  if(!targets.length)return; // Collision-only builds have no batched surfaces.
  const r=random(91045), n=2048, bytes=new Uint8Array(n*n*4);
  const grids=[8,32,64,256,512].map(s=>{
    const v=Float32Array.from({length:s*s},r);
    const mask=s-1, ix=new Uint16Array(n), nx=new Uint16Array(n), tx=new Float32Array(n);
    for(let x=0;x<n;x++){
      const fx=(x*s)/n, i=fx|0, a=fx-i;
      ix[x]=i&mask; nx[x]=(i+1)&mask; tx[x]=a*a*(3-2*a);
    }
    return {s,mask,v,ix,nx,tx};
  });
  const [g8,g32,g64,g256,g512]=grids;
  const rows=grids.map(g=>({y0:0,y1:0,ty:0,g}));
  let seed=0x1639d51b;
  for(let y=0;y<n;y++){
    for(let k=0;k<rows.length;k++){
      const rw=rows[k], {s,mask}=rw.g;
      const fy=(y*s)/n, j=fy|0, b=fy-j;
      rw.y0=(j&mask)*s; rw.y1=((j+1)&mask)*s; rw.ty=b*b*(3-2*b);
    }
    const r0=rows[0], r1=rows[1], r2=rows[2], r3=rows[3], r4=rows[4];
    const rowOff=y*n;
    for(let x=0;x<n;x++){
      seed=(seed+0x6D2B79F5)>>>0;
      let f=Math.imul(seed^seed>>>15,1|seed);
      f=f+Math.imul(f^f>>>7,61|f)^f;
      const sparkle=((f^f>>>14)>>>0)/4294967296;

      let v=g8.v, a=g8.ix[x], b=g8.nx[x], t=g8.tx[x];
      const broad=(v[r0.y0+a]*(1-t)+v[r0.y0+b]*t)*(1-r0.ty)+(v[r0.y1+a]*(1-t)+v[r0.y1+b]*t)*r0.ty;
      v=g32.v; a=g32.ix[x]; b=g32.nx[x]; t=g32.tx[x];
      const med=(v[r1.y0+a]*(1-t)+v[r1.y0+b]*t)*(1-r1.ty)+(v[r1.y1+a]*(1-t)+v[r1.y1+b]*t)*r1.ty;
      v=g64.v; a=g64.ix[x]; b=g64.nx[x]; t=g64.tx[x];
      const fine=(v[r2.y0+a]*(1-t)+v[r2.y0+b]*t)*(1-r2.ty)+(v[r2.y1+a]*(1-t)+v[r2.y1+b]*t)*r2.ty;
      v=g256.v; a=g256.ix[x]; b=g256.nx[x]; t=g256.tx[x];
      const agg=(v[r3.y0+a]*(1-t)+v[r3.y0+b]*t)*(1-r3.ty)+(v[r3.y1+a]*(1-t)+v[r3.y1+b]*t)*r3.ty;
      v=g512.v; a=g512.ix[x]; b=g512.nx[x]; t=g512.tx[x];
      const pebble=(v[r4.y0+a]*(1-t)+v[r4.y0+b]*t)*(1-r4.ty)+(v[r4.y1+a]*(1-t)+v[r4.y1+b]*t)*r4.ty;

      const i=(rowOff+x)*4;
      // R: crisp multi-scale asphalt aggregate micro-grain; G: medium runoff/sheen; B: broad puddle basin; A: sharp shoreline & stone grain.
      bytes[i]=Math.min(255,Math.max(0,(sparkle*.38+pebble*.36+agg*.26)*255));
      bytes[i+1]=Math.min(255,Math.max(0,(med*.82+fine*.18)*255));
      bytes[i+2]=Math.min(255,Math.max(0,(broad*.88+med*.12)*255));
      bytes[i+3]=Math.min(255,Math.max(0,(fine*.54+agg*.30+pebble*.16)*255));
    }
  }
  const grit=new T.DataTexture(bytes,n,n);grit.wrapS=grit.wrapT=T.RepeatWrapping;
  grit.magFilter=T.LinearFilter;grit.minFilter=T.LinearMipmapLinearFilter;grit.generateMipmaps=true;grit.anisotropy=16;grit.needsUpdate=true;
  const mat=new T.MeshStandardMaterial({name:'Night Tide / rain-polished station paving',vertexColors:true,roughness:.82,metalness:.08});
  mat.userData.anisoTextures=[grit];
  const mirror=mat.userData.streetMirror={texture:{value:null},matrix:{value:new T.Matrix4()},active:{value:0},time:{value:0}};
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{ntGrit:{value:grit},ntReflection:mirror.texture,ntProject:mirror.matrix,ntMirrorOn:mirror.active,ntTime:mirror.time});
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 streetP;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nstreetP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 streetP; uniform sampler2D ntGrit,ntReflection; uniform mat4 ntProject; uniform float ntMirrorOn,ntTime;
      float hollow(vec2 p,vec2 c,vec2 ab,float shear){vec2 q=p-c;q.x+=q.y*shear;return length(q/ab)-1.;}
      vec2 softPanel(vec3 at,vec3 ray,float z){return at.xy+ray.xy*((z-at.z)/max(.001,abs(ray.z))*sign(ray.z));}
      float sq(float x){return x*x;} float panel(vec2 q,vec2 size){return exp(-2.*dot(pow(abs(q)/size,vec2(2.0)),vec2(1.)));}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=streetP.xz;
        vec4 fleck=texture2D(ntGrit,p*.46);
        vec4 microAgg=texture2D(ntGrit,p*1.65+vec2(.31,.67));
        float broad=texture2D(ntGrit,p*.042+vec2(.16,.49)).b;
        float runoff=texture2D(ntGrit,p*vec2(.088,.041)+.6).g;
        // Shallow lows in the grading: broken sheets at the station entrance,
        // two gutters in the market and the drainage trench of the freight lane.
        float bank=min(min(hollow(p,vec2(.38,14.1),vec2(2.73,6.5),.25),hollow(p,vec2(-3.05,18.1),vec2(2.5,5.45),-.25)),
            min(hollow(p,vec2(2.9,2.8),vec2(3.0,8.9),-.10),hollow(p,vec2(-1.0,-14.),vec2(4.,8.7),.18)));
        bank=min(bank,min(hollow(p,vec2(20.77,7.9),vec2(2.70,10.5),-.11),hollow(p,vec2(22.3,-12.2),vec2(1.65,7.1),.20)));
        bank=min(bank,min(hollow(p,vec2(-22.65,7.3),vec2(1.96,7.9),.09),hollow(p,vec2(-20.3,-12.4),vec2(2.35,6.8),-.18)));
        float rag=texture2D(ntGrit,p*vec2(.17,.063)+vec2(.13,.70)).b;
        float shore=bank+.72*(broad-.47)+.38*(rag-.50)+.25*(runoff-.51)+.075*(fleck.g-.5)+.024*(microAgg.r-.5);
        // Water is smooth in the low spots. Damp aggregate, raised inlays and
        // the broken sediment band survive independently of planar reflections.
        float wet=1.-smoothstep(-.145,.055,shore);
        float soaked=1.-smoothstep(.03,.40,shore);
        float raised=smoothstep(.008,.017,streetP.y);
        // Flaked lane paint exposes the same aggregate that catches water in
        // the adjacent slab. Break it up at two scales without a decal layer.
        float chips=raised*smoothstep(.58,.74,.51*fleck.g+.33*fleck.a+.16*microAgg.r);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.136,.165,.184),chips);
        raised-=chips;
        float deposit=(1.-smoothstep(.025,.20,abs(shore-.055)))*smoothstep(.36,.68,.51*runoff+.29*rag+.20*fleck.a);
        float aggGrain=mix(fleck.r,microAgg.r,.45);
        diffuseColor.rgb *= (.87+.20*(fleck.g-.5)+.24*(aggGrain-.5)+.08*(fleck.a-.5))*(1.-(.16*soaked+.25*wet)*(1.-.58*raised));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.134,.109,.079)*(.81+.38*fleck.a),.52*deposit*(1.-raised));
        vec2 jointD=abs(fract(p/vec2(2.50,2.46))-.5)*vec2(2.50,2.46);
        float jointAA=clamp(length(fwidth(p))*.65,.003,.024);
        float dirtLine=exp(-23.*max(0.,min(jointD.x,jointD.y)-jointAA*.35));
        diffuseColor.rgb*=1.-dirtLine*(.14+.23*runoff)*(1.-.62*wet)*(1.-raised);
        float mirrorWet=wet*(1.-.48*raised)*(1.-.72*deposit);
        float aggHeight=(.58*microAgg.r+.27*fleck.a+.15*fleck.r-.09*chips-.13*dirtLine)*(1.-.92*mirrorWet);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=mix(.80+.09*aggGrain-.19*soaked,.18+.10*fleck.g,mirrorWet);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 pdx=dFdx(-vViewPosition), pdy=dFdy(-vViewPosition);
        vec3 pR1=cross(pdy,normal), pR2=cross(normal,pdx);
        float pDet=dot(pdx,pR1), pScale=abs(pDet);
        vec2 pD=vec2(dFdx(aggHeight),dFdy(aggHeight))*.0085;
        if(pScale>1e-7){
          vec3 pGrad=sign(pDet)*(pD.x*pR1+pD.y*pR2);
          float pLen=length(pGrad);
          if(pLen>pScale*.45) pGrad*=pScale*.45/pLen;
          normal=normalize(pScale*normal-pGrad);
        }`)
      .replace('#include <opaque_fragment>',`
        if(wet>0.){
          vec3 viewRay=normalize(streetP-cameraPosition);
          float fres=pow(1.-abs(viewRay.y),2.4), valid=0.;
          if(ntMirrorOn>.5&&mirrorWet>.001){
            vec4 proj=ntProject*vec4(streetP,1.);
            float rip=sin(5.4*p.y+3.4*runoff+ntTime*1.05)*sin(2.2*p.x+ntTime*.56);
            vec2 disp=vec2(.0021*(runoff-.5)+.00050*rip,.0034*(fleck.g-.5)+.0009*rip)*(1.+1.35*deposit);
            vec2 u=proj.xy/max(.0001,proj.w)+disp;
            vec3 reflected=texture2D(ntReflection,clamp(u,vec2(.002),vec2(.998))).rgb;
            // Fade the displaced sample before it reaches the clamped border.
            valid=step(.0001,proj.w)*smoothstep(.002,.014,min(min(u.x,1.-u.x),min(u.y,1.-u.y)));
            outgoingLight=mix(outgoingLight,reflected*vec3(.86,.95,.92),mirrorWet*valid*(.27+.51*fres));
          }
          // Analytic signs only fill uncovered pixels and the mirror's border.
          if(valid<1.){
            vec3 ray=reflect(viewRay,normalize(vec3((fleck.g-.5)*.026,1.,(runoff-.5)*.032)));
            vec3 signage=vec3(0.);
            if(ray.z<-.02&&streetP.z>17.7){vec2 q=softPanel(streetP,ray,17.7)-vec2(.85,3.93);
              signage+=vec3(1.,.49,.12)*panel(q+vec2(3.04,0.),vec2(1.58,.48))+vec3(.17,.93,.88)*panel(q,vec2(1.58,.48))+vec3(1.,.21,.44)*panel(q-vec2(3.04,0.),vec2(1.58,.48));}
            if(ray.z<-.02&&streetP.z>0.){vec2 q=softPanel(streetP,ray,-.15)-vec2(-.85,5.2);
              signage+=vec3(.13,.75,.75)*exp(-2.2*abs(length(q)-2.45));}
            if(ray.x>.02&&p.x<24.6){vec2 q=streetP.zy+ray.zy*((24.6-p.x)/ray.x);float dy=(q.y-2.53)/.48;
              signage+=(vec3(1.,.29,.33)*exp(-.24*sq(q.x-12.5))+vec3(1.,.56,.21)*exp(-.24*sq(q.x-6.83))+vec3(.42,.83,.79)*exp(-.24*sq(q.x+2.15)))*exp(-dy*dy);}
            outgoingLight+=signage*mirrorWet*(1.-valid)*(.10+.39*fres);
          }
          // Tannin and settled mineral deposits are visible where the sheet thins.
          outgoingLight+=wet*(1.-fres)*vec3(.004,.006,.004)*(1.-runoff);
        }
        #include <opaque_fragment>`);
  };
  // Precast service facades age at panel joints and close to the ground. Keep
  // their pigment and edge wear distinct from the harbor's carved, mottled stone.
  const concrete=new T.MeshStandardMaterial({name:'Night Tide / precast panels',vertexColors:true,roughness:.85});
  concrete.userData.anisoTextures=[grit];
  concrete.onBeforeCompile=s=>{
    s.uniforms.ntConcrete={value:grit};
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 slabP,slabN;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nslabP=(modelMatrix*vec4(transformed,1.)).xyz;slabN=normal;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D ntConcrete;varying vec3 slabP,slabN;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 panelP=vec2(abs(slabN.x)>.6?slabP.z:slabP.x,slabP.y);
        panelP.x+=.65*mod(floor(panelP.y/1.57),2.);
        vec2 dims=vec2(2.73,1.57),tile=mod(panelP,dims),edge=min(tile,dims-tile);
        vec4 micro=texture2D(ntConcrete,panelP*.78);float slabAA=clamp(length(fwidth(panelP)),.002,.030);
        float seam=1.-smoothstep(.008,.012+slabAA,min(edge.x,edge.y));
        float worn=1.-smoothstep(.014,.032+slabAA,min(edge.x,edge.y));
        float pocket=1.-smoothstep(.011,.020+slabAA,length(edge-vec2(.082,.086)));
        float run=texture2D(ntConcrete,panelP*vec2(.55,.08)).g, foot=exp(-slabP.y*.91);
        float damp=foot*(.12+.23*run)+.09*(1.-smoothstep(.03,.12,edge.x))*(1.-tile.y/dims.y);
        float facing=1.-smoothstep(.12,.85,abs(slabN.y));
        diffuseColor.rgb*=1.+.18*(micro.r-.5)+.09*(micro.g-.5)+.08*(micro.a-.5)+facing*(.07*worn-.33*seam-.28*pocket-damp);`);
  };
  const surfaces={'World / pave':mat,'World / stone':concrete};
  const replaced=new Set();
  for(const o of targets){replaced.add(o.material);o.material=surfaces[o.material.name];}
  for(const old of replaced)old.dispose();
}
