import * as T from 'three';
import {industrialMaterial} from './cyber-detail.js';

// Only data modules are eager. No scan is requested by the map registry or
// by the DOM-free server. Node gate tooling reads the same files directly.
const packs=import.meta.env ? import.meta.glob('./material-packs/*.js',{eager:true}) : {};

export function installMapMaterials(scene,map,id){
  const pack=packs[`./material-packs/${id}.js`];
  if(!pack)return;
  map.materialPilot=createMapMaterials(scene,id,pack.profiles,undefined,pack.procedural);
  if(pack.artLab)map.artLab=pack.artLab;
}

function scannedMaterial(base,id,key,profile,tone,surface){
  const {span,relief,contrast,verticalScale=1}=profile;
  const plane=base.userData.scanPlane;
  const mat=new T.MeshStandardMaterial({vertexColors:base.vertexColors,map:base.map,roughness:base.roughness,metalness:base.metalness});
  mat.name=`${id} / scanned ${key}`;
  mat.userData.anisoTextures=[...(base.userData.anisoTextures??[]),tone,surface];
  mat.customProgramCacheKey=()=>`scan-${id}-${key}-${span}-${relief}-${contrast}-${verticalScale}-${plane??''}`;
  mat.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    // A horizontal painted plane keeps its original map (e.g. tracks and
    // route markings). Derive metres from its UVs only in the scan variant.
    if(plane){
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        bool qTop=true, qSideX=false;
        vec2 q=vMapUv*vec2(${plane[0].toFixed(3)},-${plane[1].toFixed(3)});
        vec2 qDx=dFdx(q), qDy=dFdy(q);
        float qSeamOk=1.;
        float qBumpFade=(1.-smoothstep(.006,.032,max(length(qDx),length(qDy))))*
          smoothstep(.06,.32,abs(dot(normal,normalize(vViewPosition))));
        // world-detail-before-specular-aa
        vec3 scanNx=dFdx(normal), scanNy=dFdy(normal);
        roughnessFactor=sqrt(min(.99,roughnessFactor*roughnessFactor+.25*(dot(scanNx,scanNx)+dot(scanNy,scanNy))));`);
    }
    shader.uniforms.scanTone={value:tone};
    shader.uniforms.scanSurface={value:surface};
    // Project with worldKit's gradients; retain its seam and grazing fades.
    // Perturb before specular AA so it sees the final normal.
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform sampler2D scanTone, scanSurface;`)
      .replace('// world-detail-before-specular-aa',`
        vec2 tileScale=vec2(1.0/${span.toFixed(3)});
        ${verticalScale===1?'':`if(!qTop)tileScale.y*=${verticalScale.toFixed(3)};`}
        vec2 scanUV=q*tileScale;
        vec2 scanDx=qDx*tileScale, scanDy=qDy*tileScale;
        vec3 scanColor=textureGrad(scanTone,scanUV,scanDx,scanDy).rgb*(255./128.);
        vec3 scanNR=textureGrad(scanSurface,scanUV,scanDx,scanDy).rgb;
        float scanNear=1.-smoothstep(6.,28.,length(vViewPosition));
        float coverage=scanNear*qSeamOk*smoothstep(.035,.26,abs(dot(normal,normalize(vViewPosition))));
        vec3 scanTint=clamp(scanColor,vec3(.29),vec3(1.72));
        diffuseColor.rgb*=mix(vec3(1.),scanTint,coverage*${contrast.toFixed(3)});
        roughnessFactor=mix(roughnessFactor,clamp(scanNR.b,.52,.99),coverage*.82);
        vec2 scanSlope=(scanNR.rg-vec2(128./255.))*2.*${relief.toFixed(3)};
        vec3 scanDir=qTop?vec3(scanSlope.x,0.,scanSlope.y):
          (qSideX?vec3(0.,scanSlope.y,scanSlope.x):vec3(scanSlope,0.));
        scanDir=mat3(viewMatrix)*scanDir;
        scanDir-=dot(scanDir,normal)*normal;
        normal=normalize(normal+scanDir*qBumpFade*scanNear);
      `);
  };
  return mat;
}

// One pack per scene. Match only opt-in worldKit surfaces; the mirror, glass,
// signs, custom pavement, characters and weapons keep their original shaders.
export function createMapMaterials(root,id,profiles,loader=new T.TextureLoader(),procedural=false){
  const receivers=[];
  root.traverse(mesh=>{
    const base=mesh.material, key=base?.userData?.worldSurface;
    if(key&&Object.hasOwn(profiles,key))receivers.push({mesh,key,base});
  });
  let pack=null;
  function load(){
    if(pack)return pack.ready;
    const current=pack={textures:[],materials:new Map()};
    async function get(key,part){
      const texture=await loader.loadAsync(`/art/${id}/pbr/${key}-${part}.webp`);
      if(pack!==current){texture.dispose();return;}
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
      texture.colorSpace=T.NoColorSpace;
      texture.minFilter=T.LinearMipmapLinearFilter;
      current.textures.push(texture);
      return texture;
    }
    current.ready=Promise.all(Object.entries(profiles).map(async ([key,profile])=>{
      const bases=new Set(receivers.filter(r=>r.key===key).map(r=>r.base));
      if(!bases.size)throw Error(`${id}: no worldKit receiver for ${key}`);
      if(procedural){
        for(const base of bases)current.materials.set(base,industrialMaterial(base,id,key,profile));
        return;
      }
      const [tone,surface]=await Promise.all([get(key,'tone'),get(key,'surface')]);
      if(pack!==current)return;
      for(const base of bases)current.materials.set(base,scannedMaterial(base,id,key,profile,tone,surface));
    })).catch(error=>{
      if(pack===current){dispose();throw error;}
    });
    return current.ready;
  }
  function setEnabled(enabled){
    for(const {mesh,base} of receivers)mesh.material=enabled?pack?.materials.get(base)??base:base;
  }
  function dispose(){
    if(!pack)return;
    setEnabled(false);
    for(const mat of pack.materials.values())mat.dispose();
    for(const texture of pack.textures)texture.dispose();
    pack=null;
  }
  return {load,setEnabled,dispose,get active(){return receivers.length>0&&receivers.every(({mesh,base})=>mesh.material!==base);}};
}
