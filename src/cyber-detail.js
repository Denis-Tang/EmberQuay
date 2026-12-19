import {MeshStandardMaterial} from 'three';

// The station's existing mipmapped fields also drive the close-up finishes.
// Preserve the waterline, road paint and reflector: no second plane, image or light.
function pavement(rain){
  return `
    vec4 chipsD=texture2D(ntGrit,p/detailSpan+vec2(.27,.61));
    vec4 washD=texture2D(ntGrit,p*vec2(.37,.079)+vec2(.38,.16));
    float inclusions=smoothstep(.53,.80,.72*chipsD.a+.28*chipsD.r);
    float runnels=smoothstep(.38,.68,washD.g+.18*(chipsD.a-.5));
    float bankD=1.-smoothstep(.025,.21,abs(shore-.12+.07*(chipsD.g-.5)));
    float bareD=(1.-raised*.89)*(1.-mirrorWet*.84);
    ${rain?`
    // Cool exposed asphalt and two dark wheel runs beneath the power bus.
    float tyres=1.-smoothstep(.13,.25,abs(abs(p.x-.65)-.94)+.09*(washD.g-.5));
    float polish=tyres*(.35+.65*runnels);
    vec3 pigment=vec3(.76,.93,1.04)*(inclusions-.19)*.68-vec3(.19*polish);
    pigment+=vec3(.11,.13,.14)*bankD*runnels;`:`
    // Warm mineral bands at the tide line, silt in the low slab joints.
    float polish=bankD*(.28+.72*runnels);
    vec3 pigment=vec3(.96,.71,.43)*polish*.72+vec3(.42*(inclusions-.18))
      -vec3(.31,.21,.14)*dirtLine*(1.-washD.g);`}
    float detailHeight=bareD*(.41*chipsD.a+.20*inclusions-.19*polish-.22*dirtLine);
    diffuseColor.rgb*=1.+pigment*detailMix*bareD;
    roughnessFactor+=detailMix*bareD*(.12*inclusions-.14*polish);`;
}

// Frozen capillary crests, sampled in world space. Calculate derivatives
// outside the wet-only branch so shore edges have the same mip footprint.
function water(rain){
  return `
    vec2 flowD=p*vec2(.51,.27);
    vec4 filmD=texture2D(ntGrit,flowD+vec2(.63,.25));
    float closeD=(1.-smoothstep(3.,12.,length(vViewPosition)))*(1.-raised);
    float filmFade=closeD*(1.-smoothstep(.009,.044,length(fwidth(p))));
    ${rain?`
      // Offset each impact within its cell; no moving or flashing rings.
      vec2 cell=floor(p*1.48);
      vec2 seedD=textureLod(ntGrit,(cell+.5)/32.,2.).gb;
      vec2 deltaD=fract(p*1.48)-.5-(seedD-.5)*.34;
      float rD=length(deltaD);
      float ringD=(rD-.075-.19*seedD.x)*42.;
      float rippleD=(exp(-ringD*ringD)-.57*exp(-pow(abs(ringD+1.9),2.)))*smoothstep(.25,.68,seedD.y);
      flowOffset=deltaD*vec2(.039,.065)*rippleD*filmFade;
      float crestD=max(rippleD,0.)*filmFade;`:`
      // Shallow sheet flow across the turbine hall, broken up near the piers.
      float eddyD=sin(p.y*23.+p.x*2.7+filmD.b*7.+1.1*filmD.g);
      float shearD=sin(p.y*41.-p.x*4.+4.*filmD.b);
      float crestD=smoothstep(.38,.96,.61*eddyD+.39*shearD)*filmFade*filmD.g;
      flowOffset=vec2(.0016*shearD,.0042*eddyD)*filmD.g*filmFade;`}
    flowOffset+=vec2(.005,.008)*(filmD.ag-.5)*filmFade;
    outgoingLight+=vec3(.026,.033,.036)*crestD*mirrorWet;`;
}

function concrete(rain){
  return `
    vec4 castD=texture2D(ntConcrete,panelP/detailSpan+vec2(.38,.19));
    vec4 trails=texture2D(ntConcrete,panelP*vec2(.54,.038)+vec2(.43,.61));
    float pits=smoothstep(.62,.83,.66*castD.a+.34*castD.r);
    float drain=smoothstep(.41,.77,trails.g+.17*(castD.a-.5));
    float jointD=exp(-10.*min(edge.x,edge.y))*(.38+.62*castD.g);
    ${rain?`
    // Form-tie holes leave thin, interrupted wash marks below each row.
    float tie=1.-smoothstep(.012,.068+slabAA,abs(edge.x-.082));
    float weep=tie*exp(-3.*max(0.,dims.y-.086-tile.y))*step(tile.y,dims.y-.086);
    vec3 pigment=vec3(.13,.16,.18)*worn-vec3(.36,.27,.21)*(drain+.83*weep+jointD);`:`
    // A tide stain follows the base of the load-bearing piers.
    float waterMark=slabP.y-.67-.23*castD.b-.12*trails.g;
    float bloom=exp(-8.*abs(waterMark))*(.52+.48*castD.g);
    vec3 pigment=vec3(.61,.46,.30)*bloom-vec3(.48,.34,.23)*(jointD+.66*drain+.4*foot);`}
    float detailHeight=facing*(.30*castD.a-.39*pits-.18*jointD-.21*pocket);
    diffuseColor.rgb*=1.+detailMix*facing*(pigment+vec3(.33*(castD.g-.4)-.47*pits));
    roughnessFactor+=detailMix*facing*(.06*pits-.14*drain);`;
}

function enamel(rain){
  return `
    vec2 grainD=vec2(.22,2.65)/detailSpan;
    vec4 brush=textureGrad(quayGrain,q*grainD,qDx*grainD,qDy*grainD);
    vec4 chip=textureGrad(quayGrain,q/detailSpan,qDx/detailSpan,qDy/detailSpan);
    float exposedD=smoothstep(.55,.73,.55*chip.b+.26*brush.g+.19*chip.r);
    float grimeD=smoothstep(.45,.76,.61*gq.b+.39*chip.g);
    float coatD=detailMix*qSeamOk;
    float detailHeight=qSeamOk*(.14*brush.g-.38*exposedD+.14*chip.a);
    diffuseColor.rgb*=1.+coatD*(.47*(brush.g-.5)-.21*grimeD);
    diffuseColor.rgb=mix(diffuseColor.rgb,${rain?'vec3(.145,.196,.235)':'vec3(.235,.123,.067)'},coatD*exposedD*.78);
    float abrasion=smoothstep(.54,.81,.35*chip.a+.65*brush.g);
    diffuseColor.rgb+=vec3(.054,.062,.068)*coatD*abrasion;
    roughnessFactor+=coatD*(.19*grimeD-.12*exposedD+.13*(brush.g-.5));`;
}

const finishes={pave:pavement,stone:concrete,metal:enamel};
export function industrialMaterial(base,id,key,{span,relief,contrast}){
  const mat=new MeshStandardMaterial({vertexColors:true,metalness:base.metalness,roughness:base.roughness});
  mat.name=`${base.name} / Ultra`;
  mat.userData={...base.userData}; // share the mirror uniforms and existing texture ownership
  mat.customProgramCacheKey=()=>`${base.customProgramCacheKey()}/${id}/${key}/${span}/${relief}/${contrast}`;
  mat.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    if(key==='pave')shader.fragmentShader=shader.fragmentShader
      .replace('// industrial-water-before-reflection',water(id==='arcade'));
    const hook=key==='metal'?'// world-detail-before-specular-aa':'#include <lights_physical_fragment>';
    shader.fragmentShader=shader.fragmentShader.replace(hook,`
      {
        vec3 detailX=dFdx(-vViewPosition), detailY=dFdy(-vViewPosition);
        float detailFoot=max(length(detailX),length(detailY));
        float industrialDetail=(1.-smoothstep(3.,14.,length(vViewPosition)))
          *smoothstep(.10,.42,abs(dot(normal,normalize(vViewPosition))));
        float detailMix=industrialDetail*${contrast.toFixed(3)};
        float detailSpan=${span.toFixed(3)};
        ${finishes[key](id==='arcade')}
        vec3 detailR=cross(detailY,normal), detailT=cross(normal,detailX);
        float detD=dot(detailX,detailR);
        vec3 slopeD=(dFdx(detailHeight)*detailR+dFdy(detailHeight)*detailT)*sign(detD)/max(1.e-8,abs(detD));
        slopeD*=.0035*${relief.toFixed(3)}*industrialDetail*(1.-smoothstep(.004,.025,detailFoot));
        normal=normalize(normal-slopeD/max(1.,length(slopeD)*5.));
        vec3 nxD=dFdx(normal),nyD=dFdy(normal);
        roughnessFactor=clamp(roughnessFactor+industrialDetail*min(.085,.24*(dot(nxD,nxD)+dot(nyD,nyD))),.16,1.);
      }
      ${hook}`);
  };
  return mat;
}
