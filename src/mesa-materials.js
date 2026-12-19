import * as T from 'three';

// World-space metres per repeat; strengths are tuned for the packed scans,
// not for replacement of the authored colours on the facade or carved stone.
const profiles={
  stone:   {span:2.65, relief:.74, contrast:.88},
  plaster: {span:3.75, relief:.72, contrast:.78},
  pave:    {span:2.10, relief:.78, contrast:.87},
  wood:    {span:1.12, relief:1.25, contrast:.98},
};

function scannedMaterial(base,key,tone,surface){
  const {span,relief,contrast}=profiles[key];
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:base.roughness,metalness:base.metalness});
  mat.name=`Red Mesa / scanned ${key}`;
  mat.userData.anisoTextures=[...base.userData.anisoTextures,tone,surface];
  mat.customProgramCacheKey=()=>`mesa-scan-${key}`;
  mat.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    shader.uniforms.mesaTone={value:tone};
    shader.uniforms.mesaSurface={value:surface};
    // Use the same planar coordinate derivatives and grazing/seam rejection
    // as worldKit. Perturb before its specular AA, not after lighting.
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform sampler2D mesaTone, mesaSurface;`)
      .replace('// world-detail-before-specular-aa',`
        vec2 tileScale=vec2(1.0/${span.toFixed(2)});
        ${key==='wood'?'if(!qTop)tileScale.y*=.52;':''}
        vec2 uvMesa=q*tileScale;
        vec2 dxMesa=qDx*tileScale, dyMesa=qDy*tileScale;
        vec3 toneMesa=textureGrad(mesaTone,uvMesa,dxMesa,dyMesa).rgb*(255./128.);
        vec3 nrMesa=textureGrad(mesaSurface,uvMesa,dxMesa,dyMesa).rgb;
        float nearMesa=1.-smoothstep(6.,28.,length(vViewPosition));
        float coverageMesa=nearMesa*qSeamOk*smoothstep(.035,.26,abs(dot(normal,normalize(vViewPosition))));
        vec3 tintMesa=clamp(toneMesa,vec3(.29),vec3(1.72));
        diffuseColor.rgb*=mix(vec3(1.),tintMesa,coverageMesa*${contrast.toFixed(2)});
        roughnessFactor=mix(roughnessFactor,clamp(nrMesa.b,.52,.99),coverageMesa*.82);
        vec2 slopeMesa=(nrMesa.rg-vec2(128./255.))*2.*${relief.toFixed(2)};
        // q is xz, zy or xy; map both scan axes into the real view tangent plane.
        vec3 dirMesa=qTop?vec3(slopeMesa.x,0.,slopeMesa.y):
          (qSideX?vec3(0.,slopeMesa.y,slopeMesa.x):vec3(slopeMesa,0.));
        dirMesa=mat3(viewMatrix)*dirMesa;
        dirMesa-=dot(dirMesa,normal)*normal;
        normal=normalize(normal+dirMesa*qBumpFade*nearMesa);
      `);
  };
  return mat;
}

// Static geometry is shared. Only the Ultra game setting or the explicit
// comparison page requests the images. One in-flight pack per active map.
export function createMesaMaterials(world,loader=new T.TextureLoader()){
  const receivers=[];
  for(const mesh of world.children){
    const key=mesh.material?.name?.match(/^World \/ (stone|pave|plaster|wood)$/)?.[1];
    if(key)receivers.push({mesh,key,base:mesh.material});
  }
  let pack=null;
  function load(){
    if(pack)return pack.ready;
    const current=pack={textures:[],materials:new Map()};
    async function get(key,part){
      const texture=await loader.loadAsync(`/art/ruins/pbr/${key}-${part}.webp`);
      if(pack!==current){texture.dispose();return;}
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
      texture.colorSpace=T.NoColorSpace;
      texture.minFilter=T.LinearMipmapLinearFilter;
      current.textures.push(texture);
      return texture;
    }
    current.ready=Promise.all(Object.keys(profiles).map(async key=>{
      const [tone,surface]=await Promise.all([get(key,'tone'),get(key,'surface')]);
      if(pack!==current)return;
      const {base}=receivers.find(receiver=>receiver.key===key);
      current.materials.set(key,scannedMaterial(base,key,tone,surface));
    })).catch(error=>{
      if(pack===current){dispose();throw error;}
    });
    return current.ready;
  }
  function setEnabled(enabled){
    for(const {mesh,key,base} of receivers)mesh.material=enabled?pack.materials.get(key):base;
  }
  function dispose(){
    if(!pack)return;
    setEnabled(false);
    for(const mat of pack.materials.values())mat.dispose();
    for(const texture of pack.textures)texture.dispose();
    pack=null;
  }
  return {load,setEnabled,dispose,get active(){return receivers.some(({mesh,base})=>mesh.material!==base);}};
}
