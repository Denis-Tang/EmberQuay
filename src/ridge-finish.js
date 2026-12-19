import * as T from 'three';

// A plan view of the lamps, baked once from the actual window and door locations.
// R: porch light, G: window spill, B: weighted window elevation, A: eave runoff.
// Vertical attenuation in the shader keeps the light off the roofs and instruments.
export function stationFinish(){
  const n=256,span=48,scale=n/span,pixels=new Uint8Array(n*n*4),porches=[];
  function stamp(x,z,radius,channel,height=0){
    const col=(x+span/2)*scale-.5,row=(z+span/2)*scale-.5,R=radius*scale;
    for(let j=Math.max(0,Math.ceil(row-R));j<=Math.min(n-1,row+R);j++){
      for(let i=Math.max(0,Math.ceil(col-R));i<=Math.min(n-1,col+R);i++){
        const at=(j*n+i)*4;
        const t=Math.max(0,1-((i-col)**2+(j-row)**2)/(R*R));
        const strength=Math.round(t*t*255);
        if(strength<=pixels[at+channel])continue;
        pixels[at+channel]=strength;
        if(channel===1)pixels[at+2]=Math.round(strength*height/8);
      }
    }
  }
  function windowBay(f,u,y,v,lit){
    const x=f.px(u,v),z=f.pz(u,v);
    if(lit)stamp(x,z,1.63,1,y);
    stamp(f.px(u-.61,v),f.pz(u-.61,v),.41,3);
  }
  function porch(f,u,v){
    stamp(f.px(u,v+.23),f.pz(u,v+.23),1.69,0);
    porches.push([f.px(u,v+.96),f.pz(u,v+.96)]);
  }
  function finish(world){
    const light=new T.DataTexture(pixels,n,n);
    light.generateMipmaps=true;light.minFilter=T.LinearMipmapLinearFilter;
    light.magFilter=T.LinearFilter;light.anisotropy=8;light.needsUpdate=true;
    const surfaces=new Set();
    world.traverse(o=>{if(o.material?.name==='World / metal')surfaces.add(o.material);});
    for(const mat of surfaces){
      const base=mat.onBeforeCompile,key=mat.customProgramCacheKey();
      mat.customProgramCacheKey=()=>key+'/frost';
      mat.userData.anisoTextures.push(light);
      mat.onBeforeCompile=(s,renderer)=>{
        base(s,renderer);
        s.uniforms.ridgePlan={value:light};
        s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
          uniform sampler2D ridgePlan;`)
          .replace('#include <roughnessmap_fragment>',`
            vec4 plan=texture2D(ridgePlan,qP.xz/${span.toFixed(1)}+.5);
            vec2 grainScale=vec2(1.32,.097);
            float runoff=textureGrad(quayGrain,q*grainScale,qDx*grainScale,qDy*grainScale).b;
            float melt=(1.-nq.y)*smoothstep(.10,.72,qP.y)*(1.-smoothstep(2.8,5.1,qP.y));
            float stain=smoothstep(.45,.72,runoff*.72+mq*.28)*melt*(.31+plan.a*.52);
            float baseWet=(1.-smoothstep(.15,1.19,qP.y+.42*(mq-.5)))*(1.-nq.y);
            float exposed=ageField*.42+gq.b*.25+runoff*.33+.12*stain+.038*baseWet;
            float aa=max(.064,fwidth(exposed));
            float oxide=smoothstep(.685-aa,.685+aa,exposed)*(1.-smoothstep(5.,7.,qP.y));
            diffuseColor.rgb*=1.-.38*stain-.21*baseWet;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.088,.052),oxide*.29);
            qRoughMod+=oxide*.21-.13*baseWet;
            #include <roughnessmap_fragment>`)
          .replace('#include <opaque_fragment>',`
            float dy=qP.y-plan.b*8./max(.012,plan.g);
            float pane=plan.g*exp(-dy*dy*1.46);
            float door=plan.r*exp(-1.37*(qP.y-2.25)*(qP.y-2.25))*(1.-smoothstep(2.49,2.76,qP.y));
            outgoingLight+=vec3(1.,.45,.135)*(.118*pane+.204*door);
            #include <opaque_fragment>`);
      };
    }
  }
  return {porch,windowBay,porches,finish};
}
