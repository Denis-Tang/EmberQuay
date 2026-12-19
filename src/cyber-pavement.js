import * as T from 'three';
import {random} from './world-kit.js';

// A reusable mould surface. Pigment, aggregate pockets, and runoff are in
// world metres so seams can turn corners without a model-specific UV sheet.
function formwork(paint){
  return paint(1024,1024,c=>{
    const r=random(67324);
    c.fillStyle='#dddcd7';c.fillRect(0,0,1024,1024);
    for(let i=0;i<230;i++){
      const x=r()*1024;
      c.fillStyle=i%3?'#181a2308':'#fffce31a';
      c.fillRect(x,0,1+r()*18,1024);
    }
    for(let j=0;j<16;j++){
      const y=j*64;
      c.fillStyle='#2b2a282e';c.fillRect(0,y,1024,1.62);
      c.fillStyle='#fffce58e';c.fillRect(0,y+2,1024,.92);
      for(let n=0;n<90;n++){
        c.fillStyle=n%2?'#4b41390f':'#ffffef21';c.fillRect(r()*1024,y+r()*64,8+r()*159,.8+r()*.6);
      }
    }
    function run(x,y,w,h){
      const g=c.createLinearGradient(x,y,x,y+h);
      g.addColorStop(0,'#41321e44');g.addColorStop(.23,'#51413230');g.addColorStop(1,'#71655600');
      c.fillStyle=g;c.fillRect(x,y,w,h);
    }
    for(let j=0;j<3;j++)for(let n=0;n<32;n++){
      const x=r()*1024,y=j*512-512;
      run(x,y,4+r()*39,55+r()*517);
      for(let i=0;i<5;i++)run(x+r()*12,y,r()*2+1,24+r()*282);
    }
    for(let i=0;i<16096;i++){
      const x=r()*1024,y=r()*1024,size=.41+2.12*r()**6;
      c.fillStyle=i%4?'#2a242447':'#fffbd76a';
      c.fillRect(x,y,size,size*.75);
    }
    for(const x of [38,474,550,986])for(const y of [61,451,573,963]){
      run(x-5,y,10,29+r()*126);
      for(const [v,rad,col] of [[0,9,'#c6c6c0'],[2,6,'#fffce6'],[0,6,'#292e36'],[.7,3.6,'#525351']]){
        c.fillStyle=col;c.beginPath();c.arc(x,y+v,rad,0,2*Math.PI);c.fill();
      }
    }
  },{repeat:true,anisotropy:16});
}

// Integrate light along the visible part of each world-space ray. The
// ellipsoids are fitted to the luminaires and slots in the roof, so a surface
// between the viewer and the source cuts the beam short at its own depth.
export function atmosphere(material,worldPosition,rain){
  const compile=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+(rain?'/rain':'/tide');
  material.onBeforeCompile=(s,renderer)=>{
    compile(s,renderer);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      float shaft(vec3 p,vec3 center,vec3 radii,vec2 tilt){
        vec3 a=cameraPosition-center, b=p-center;
        a.xz-=a.y*tilt; b.xz-=b.y*tilt;
        a/=radii; b/=radii;
        vec3 ray=b-a; float len=max(.001,length(ray)); ray/=len;
        float t=-dot(a,ray);
        vec3 nearest=a+ray*t;
        float segment=smoothstep(-1.4,1.4,t)-smoothstep(-1.4,1.4,t-len);
        return exp(-dot(nearest,nearest)*1.74)*segment;
      }`)
      .replace('#include <opaque_fragment>',`
        vec3 mistPoint=${worldPosition};
        ${rain?`
          float redGas=shaft(mistPoint,vec3(-4.57,5.51,11.15),vec3(2.3,4.7,4.8),vec2(-.08,.14));
          float blueGas=shaft(mistPoint,vec3(5.82,5.89,10.3),vec3(2.4,4.96,4.34),vec2(.14,.07));
          float core=shaft(mistPoint,vec3(-.68,8.45,-1.6),vec3(4.83,8.,5.),vec2(0.));
          outgoingLight+=vec3(.148,.002,.038)*redGas+vec3(.004,.103,.167)*blueGas+vec3(.024,.038,.083)*core;
        `:`
          float sunBeam=0.;
          for(int j=0;j<3;j++){
            float x=float(j);
            sunBeam+=shaft(mistPoint,vec3(-.3+1.41*x,12.,6.4+x*.22),vec3(.51,11.6,2.3),vec2(-.51,-.29));
          }
          float amberDust=shaft(mistPoint,vec3(-.5,12.,6.6),vec3(5.9,12.,5.3),vec2(-.51,-.29));
          float spray=shaft(mistPoint,vec3(.92,1.41,-8.36),vec3(8.,2.48,5.2),vec2(0.));
          outgoingLight+=vec3(.94,.44,.13)*(.16*sunBeam+.101*amberDust)+vec3(.016,.074,.092)*spray;
        `}
        #include <opaque_fragment>`);
  };
}

// All slabs, lane markings and expansion joints use the same surface pass.
// Wetness is part of the opaque slab, not a transparent quad over the AO depth pass.
export function finishPavement({world,paintTexture},rain){
  const targets=[], metals=new Set();
  world.traverse(o=>{if(o.material?.name==='World / metal')metals.add(o.material);});
  world.traverse(o=>{if(o.material?.name==='World / pave'||o.material?.name==='World / stone')targets.push(o);});
  if(!targets.length)return; // Collision-only builds have no batched surfaces.
  const pour=formwork(paintTexture);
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
  mat.userData.worldSurface='pave';
  mat.userData.anisoTextures=[grit];
  const mirror=mat.userData.streetMirror={texture:{value:null},matrix:{value:new T.Matrix4()},active:{value:0},time:{value:0}};
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{ntRain:{value:rain},ntGrit:{value:grit},ntReflection:mirror.texture,ntProject:mirror.matrix,ntMirrorOn:mirror.active,ntTime:mirror.time});
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 streetP;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nstreetP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 streetP; uniform bool ntRain; uniform sampler2D ntGrit,ntReflection; uniform mat4 ntProject; uniform float ntMirrorOn,ntTime;
      float hollow(vec2 p,vec2 c,vec2 ab,float shear){vec2 q=p-c;q.x+=q.y*shear;return length(q/ab)-1.;}
      vec2 softPanel(vec3 at,vec3 ray,float z){return at.xy+ray.xy*((z-at.z)/max(.001,abs(ray.z))*sign(ray.z));}
      float sq(float x){return x*x;} float panel(vec2 q,vec2 size){return exp(-2.*dot(pow(abs(q)/size,vec2(2.0)),vec2(1.)));}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=streetP.xz;
        vec4 fleck=texture2D(ntGrit,p*.46);
        vec4 microAgg=texture2D(ntGrit,p*1.65+vec2(.31,.67));
        float broad=texture2D(ntGrit,p*.042+vec2(.16,.49)).b;
        float runoff=texture2D(ntGrit,p*vec2(.088,.041)+.6).g;
        // Catch basins under the coils and the turbine, gutters in both aisles.
        float bank=min(min(hollow(p,vec2(.38,14.1),vec2(2.73,6.5),.25),hollow(p,vec2(-3.05,18.1),vec2(2.5,5.45),-.25)),
            min(hollow(p,vec2(2.9,2.8),vec2(3.0,8.9),-.10),hollow(p,vec2(-1.0,-14.),vec2(4.,8.7),.18)));
        bank=min(bank,min(hollow(p,vec2(20.77,7.9),vec2(2.70,10.5),-.11),hollow(p,vec2(22.3,-12.2),vec2(1.65,7.1),.20)));
        bank=min(bank,min(hollow(p,vec2(-22.65,7.3),vec2(1.96,7.9),.09),hollow(p,vec2(-20.3,-12.4),vec2(2.35,6.8),-.18)));
        if(ntRain)bank=min(bank,.26-.85*broad+.091*cos(p.x*.8+p.y*.53));
        float rag=texture2D(ntGrit,p*vec2(.17,.063)+vec2(.13,.70)).b;
        float shore=bank+1.17*(broad-.47)+.38*(rag-.50)+.25*(runoff-.51)+.075*(fleck.g-.5)+.024*(microAgg.r-.5);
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
        float mirrorWet=mix(soaked*.19,1.,wet)*(1.-.48*raised)*(1.-.72*deposit);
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
        vec2 flowOffset=vec2(0.);
        // industrial-water-before-reflection
        if(wet>0.){
          vec3 viewRay=normalize(streetP-cameraPosition);
          float fres=pow(1.-abs(viewRay.y),2.4), valid=0.;
          if(ntMirrorOn>.5&&mirrorWet>.001){
            vec4 proj=ntProject*vec4(streetP,1.);
            float rip=sin(5.4*p.y+3.4*runoff+ntTime*1.05)*sin(2.2*p.x+ntTime*.56);
            vec2 disp=vec2(.0043*(runoff-.5)+.00092*rip,.0125*(fleck.g-.5)+.0019*rip)*(1.+1.35*deposit);
            vec2 u=proj.xy/max(.0001,proj.w)+disp+flowOffset;
            vec3 reflected=texture2D(ntReflection,clamp(u,vec2(.002),vec2(.998))).rgb;
            // Fade the displaced sample before it reaches the clamped border.
            valid=step(.0001,proj.w)*smoothstep(.002,.014,min(min(u.x,1.-u.x),min(u.y,1.-u.y)));
            outgoingLight=mix(outgoingLight,reflected*vec3(.86,.95,.92),mirrorWet*valid*(.27+.51*fres));
          }
          // In fast mode, approximate the emitter reflections at their real
          // height. High presets use the planar camera wherever it has data.
          if(valid<1.){
            vec3 ray=reflect(viewRay,normalize(vec3((fleck.g-.5)*.026,1.,(runoff-.5)*.032)));
            vec3 bounce=vec3(0.);
            if(ray.z<-.02&&streetP.z>0.){
              vec2 q=softPanel(streetP,ray,-1.68);
              if(ntRain){
                bounce+=vec3(.95,.03,.18)*panel(q-vec2(-1.52,7.23),vec2(1.45,3.));
                bounce+=vec3(.035,.73,.98)*panel(q-vec2(.24,7.23),vec2(1.45,3.));
              }else bounce+=vec3(1.,.43,.087)*exp(-1.28*abs(length(q-vec2(.9,11.42))-4.83));
            }
            vec2 h=p+ray.xz*max(0.,3.5-streetP.y)/max(.01,ray.y);
            float belt=exp(-1.1*sq(abs(h.x-.65)-5.56))*exp(-.062*sq(abs(h.y)-10.3));
            bounce+=belt*(h.x>0.?vec3(.02,.65,1.):(ntRain?vec3(.99,.015,.13):vec3(1.,.39,.09)));
            outgoingLight+=bounce*mirrorWet*(1.-valid)*(.12+.49*fres);
          }
          // Tannin and settled mineral deposits are visible where the sheet thins.
          outgoingLight+=wet*(1.-fres)*vec3(.004,.006,.004)*(1.-runoff);
        }
        #include <opaque_fragment>`);
  };
  // Precast service facades age at panel joints and close to the ground. Keep
  // their pigment and edge wear distinct from the harbor's carved, mottled stone.
  const concrete=new T.MeshStandardMaterial({name:'Night Tide / precast panels',vertexColors:true,roughness:.85});
  concrete.userData.worldSurface='stone';
  concrete.userData.anisoTextures=[grit,pour];
  concrete.onBeforeCompile=s=>{
    s.uniforms.ntConcrete={value:grit};s.uniforms.ntPour={value:pour};
    // Choose the panel origin before interpolation. On an integer wall, a
    // fragment-level floor can jump a whole panel offset between nearby rays
    // and corrupt the implicit mip gradients of every dependent texture.
    const slab = 'varying vec3 slabP; varying float panelU, slabNormalY;';
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+slab)
      .replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
        slabP=(modelMatrix*vec4(transformed,1.)).xyz;
        slabNormalY=normal.y;
        panelU=(abs(normal.x)>.6?slabP.z:slabP.x)+.73*floor(abs(dot(slabP.xz,normal.xz)));`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D ntConcrete,ntPour;'+slab)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 panelP=vec2(panelU,slabP.y);
        vec2 dims=vec2(2.73,1.57),tile=mod(panelP,dims),edge=min(tile,dims-tile);
        vec4 micro=texture2D(ntConcrete,panelP*.78);float slabAA=clamp(length(fwidth(panelP)),.002,.030);
        float seam=1.-smoothstep(.008,.012+slabAA,min(edge.x,edge.y));
        float worn=1.-smoothstep(.014,.032+slabAA,min(edge.x,edge.y));
        float pocket=1.-smoothstep(.011,.020+slabAA,length(edge-vec2(.082,.086)));
        float run=texture2D(ntConcrete,panelP*vec2(.55,.08)).g, foot=exp(-slabP.y*.91);
        float damp=foot*(.12+.23*run)+.09*(1.-smoothstep(.03,.12,edge.x))*(1.-tile.y/dims.y);
        float facing=1.-smoothstep(.12,.85,abs(slabNormalY));
        vec3 pour=texture2D(ntPour,panelP/(2.*dims)).rgb;
        float streak=texture2D(ntConcrete,panelP*vec2(.19,.027)).b;
        float blotch=texture2D(ntConcrete,panelP*.164+vec2(.1,.083)).b;
        float soot=smoothstep(.46,.685,.68*streak+.32*run);
        float mottling=(micro.g-.5)*.41+(blotch-.46)*.67;
        vec3 cement=pour*1.422+vec3(mottling+.28*(micro.r-.5)+.16*(micro.a-.5));
        vec3 rust=vec3(.15,.26,.31)*soot*(.8+foot);
        diffuseColor.rgb*=max(vec3(.17),cement+facing*(.14*worn-.51*seam-.23*pocket-damp-rust));`);
  };
  atmosphere(mat,'streetP',rain);
  atmosphere(concrete,'slabP',rain);
  for(const metal of metals){
    const surface=metal.onBeforeCompile;
    metal.onBeforeCompile=(s,r)=>{
      surface(s,r);
      s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float scuff=smoothstep(.51,.68,.63*gq.b+.37*gq.g);
        diffuseColor.rgb*=.92+.57*(gqFine.g-.46)+.28*(sq-.48);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.155,.113,.09),.37*scuff);
        roughnessFactor=clamp(roughnessFactor+.22*(gq.b-.5)+.21*scuff,.26,.96);`);
    };
    atmosphere(metal,'qP',rain);
  }
  const surfaces={'World / pave':mat,'World / stone':concrete};
  const replaced=new Set();
  for(const o of targets){replaced.add(o.material);o.material=surfaces[o.material.name];}
  for(const old of replaced)old.dispose();
}
