import * as T from 'three';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {createHighQualityComposite} from './high-quality-composite.js';
import {cityLight,createCyberSky} from './cyber-sky.js';
import {createTransit} from './cyber-transit.js';
import {createStreetReflection} from './cyber-reflections.js';
import {loadDistrict} from './districts.js';
import {installMapMaterials} from './map-materials.js';
import {highlands,createHighlandSky} from './highland-sky.js';
import {createBots} from './bots.js';

// Three.js r187 PCFShadowMap rotates a 5-tap Vogel disk with screen-space
// interleavedGradientNoise(gl_FragCoord.xy), which requires TAA to denoise.
// Without TAA it produces crawling crosshatch flicker across shadow penumbrae
// and bot clothing whenever the camera turns or a bot moves. Replace it with a
// deterministic 3x3 tent-weighted hardware sampler2DShadow PCF filter.
const PCF_VOGEL_BLOCK = [
  '\t\t\t\tvec2 radius = shadowRadius * texelSize;',
  '\t\t\t\tfloat phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;',
  '\t\t\t\tshadow = (',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )',
  '\t\t\t\t) * 0.2;',
].join('\n');
const PCF_STABLE_TENT = [
  '\t\t\t\tvec2 stepUV = texelSize * clamp( shadowRadius * 0.5, 0.5, 1.0 ) * mix( 0.80, 1.0, clamp( ( shadowMapSize.x - 1024.0 ) / 1024.0, 0.0, 1.0 ) );',
  '\t\t\t\tshadow = (',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2( -1.0, -1.0 ) * stepUV, shadowCoord.z ) ) +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2(  0.0, -1.0 ) * stepUV, shadowCoord.z ) ) * 2.0 +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2(  1.0, -1.0 ) * stepUV, shadowCoord.z ) ) +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2( -1.0,  0.0 ) * stepUV, shadowCoord.z ) ) * 2.0 +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) ) * 4.0 +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2(  1.0,  0.0 ) * stepUV, shadowCoord.z ) ) * 2.0 +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2( -1.0,  1.0 ) * stepUV, shadowCoord.z ) ) +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2(  0.0,  1.0 ) * stepUV, shadowCoord.z ) ) * 2.0 +',
  '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vec2(  1.0,  1.0 ) * stepUV, shadowCoord.z ) )',
  '\t\t\t\t) * 0.0625;',
].join('\n');
const SHADOW_BIAS_BLOCK = [
  '\t\t\t#ifdef USE_REVERSED_DEPTH_BUFFER',
  '\t\t\t\tshadowCoord.z -= shadowBias;',
  '\t\t\t#else',
  '\t\t\t\tshadowCoord.z += shadowBias;',
  '\t\t\t#endif',
].join('\n');
const SHADOW_BIAS_SCALED = [
  '\t\t\tfloat scaledShadowBias = shadowBias * clamp( sqrt( 4096.0 / max( shadowMapSize.x, 1.0 ) ), 1.0, 2.0 );',
  '\t\t\t#ifdef USE_REVERSED_DEPTH_BUFFER',
  '\t\t\t\tshadowCoord.z -= scaledShadowBias;',
  '\t\t\t#else',
  '\t\t\t\tshadowCoord.z += scaledShadowBias;',
  '\t\t\t#endif',
].join('\n');
if (T.ShaderChunk.shadowmap_pars_fragment.includes(PCF_VOGEL_BLOCK)) {
  T.ShaderChunk.shadowmap_pars_fragment = T.ShaderChunk.shadowmap_pars_fragment
    .replace(SHADOW_BIAS_BLOCK, SHADOW_BIAS_SCALED)
    .replace(PCF_VOGEL_BLOCK, PCF_STABLE_TENT);
}
// Scale directional shadowNormalBias proportionally when balanced (2048) or fast (1024)
// lowers shadowMapSize so wider shadow texels never introduce sloped-surface acne stripes.
const DIR_NORMAL_BIAS_LINE = '\t\t\tshadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );';
const DIR_NORMAL_BIAS_SCALED = '\t\t\tshadowWorldPosition = worldPosition + vec4( shadowWorldNormal * ( directionalLightShadows[ i ].shadowNormalBias * clamp( 4096.0 / max( directionalLightShadows[ i ].shadowMapSize.x, 1.0 ), 1.0, 3.2 ) ), 0 );';
if (T.ShaderChunk.shadowmap_vertex.includes(DIR_NORMAL_BIAS_LINE)) {
  T.ShaderChunk.shadowmap_vertex = T.ShaderChunk.shadowmap_vertex.replace(DIR_NORMAL_BIAS_LINE, DIR_NORMAL_BIAS_SCALED);
}

function stabilizeGTAO(ao) {
  // 1) Three.js r187 PoissonDenoiseShader constructs a singular mat2(sin, -cos, sin, cos)
  //    instead of an orthogonal rotation, collapsing the denoise disk to a 1D slit on ~30%
  //    of pixels and leaking 5x5 magic-square stipple flicker when turning the camera.
  const brokenRot = 'mat2 rotationMatrix = mat2(noiseVec.x, -noiseVec.y, noiseVec.x, noiseVec.y);';
  const fixedRot = 'mat2 rotationMatrix = mat2(noiseVec.y, -noiseVec.x, noiseVec.x, noiseVec.y);';
  if (ao.pdMaterial.fragmentShader.includes(brokenRot)) {
    ao.pdMaterial.fragmentShader = ao.pdMaterial.fragmentShader.replace(brokenRot, fixedRot);
    ao.pdMaterial.needsUpdate = true;
  }
  // 2) Replace GTAOShader's hard binary thickness cutoff with a smooth attenuation, skip
  //    same-texel NearestFilter self-hits that create false 0-deg horizon flicker on angled
  //    mid/far walls, guard normalize(viewDelta), and clamp cosHorizons before acos/sqrt.
  let gtaoFrag = ao.gtaoMaterial.fragmentShader;
  const hardX = [
    '\t\t\t\t\tif (abs(viewDelta.z) < thickness) {',
    '\t\t\t\t\t\tfloat sampleCosHorizon = dot(viewDir, normalize(viewDelta));',
    '\t\t\t\t\t\tcosHorizons.x += max(0., (sampleCosHorizon - cosHorizons.x) * mix(1., 2. / float(j + 2), distanceFallOff));',
    '\t\t\t\t\t}',
  ].join('\n');
  const smoothX = [
    '\t\t\t\t\tfloat vLen2X = dot(viewDelta, viewDelta);',
    '\t\t\t\t\tfloat thickWX = 1.0 - smoothstep(thickness * 0.45, thickness, abs(viewDelta.z));',
    '\t\t\t\t\tif (thickWX > 0.0 && vLen2X > 1e-6 && any(notEqual(ivec2(sampleSceneUvDepth.xy * resolution), ivec2(vUv * resolution)))) {',
    '\t\t\t\t\t\tfloat sampleCosHorizon = dot(viewDir, viewDelta * inversesqrt(vLen2X));',
    '\t\t\t\t\t\tcosHorizons.x += max(0., (sampleCosHorizon - cosHorizons.x) * mix(1., 2. / float(j + 2), distanceFallOff) * thickWX);',
    '\t\t\t\t\t}',
  ].join('\n');
  const hardY = [
    '\t\t\t\t\tif (abs(viewDelta.z) < thickness) {',
    '\t\t\t\t\t\tfloat sampleCosHorizon = dot(viewDir, normalize(viewDelta));',
    '\t\t\t\t\t\tcosHorizons.y += max(0., (sampleCosHorizon - cosHorizons.y) * mix(1., 2. / float(j + 2), distanceFallOff));',
    '\t\t\t\t\t}',
  ].join('\n');
  const smoothY = [
    '\t\t\t\t\tfloat vLen2Y = dot(viewDelta, viewDelta);',
    '\t\t\t\t\tfloat thickWY = 1.0 - smoothstep(thickness * 0.45, thickness, abs(viewDelta.z));',
    '\t\t\t\t\tif (thickWY > 0.0 && vLen2Y > 1e-6 && any(notEqual(ivec2(sampleSceneUvDepth.xy * resolution), ivec2(vUv * resolution)))) {',
    '\t\t\t\t\t\tfloat sampleCosHorizon = dot(viewDir, viewDelta * inversesqrt(vLen2Y));',
    '\t\t\t\t\t\tcosHorizons.y += max(0., (sampleCosHorizon - cosHorizons.y) * mix(1., 2. / float(j + 2), distanceFallOff) * thickWY);',
    '\t\t\t\t\t}',
  ].join('\n');
  const sinLine = '\t\t\t\tvec2 sinHorizons = sqrt(1. - cosHorizons * cosHorizons);';
  const sinSafe = '\t\t\t\tcosHorizons = clamp(cosHorizons, -1.0, 1.0);\n\t\t\t\tvec2 sinHorizons = sqrt(max(vec2(0.0), 1. - cosHorizons * cosHorizons));';
  if (gtaoFrag.includes(hardX) && gtaoFrag.includes(hardY) && gtaoFrag.includes(sinLine)) {
    ao.gtaoMaterial.fragmentShader = gtaoFrag
      .replace(hardX, smoothX)
      .replace(hardY, smoothY)
      .replace(sinLine, sinSafe);
    ao.gtaoMaterial.needsUpdate = true;
  }
}

// Shared rigs and effects are detached first. The remaining graph belongs to this district.
// A single texture can be the sky, environment, a material slot and a custom uniform.
export function disposeMapScene(scene) {
  const resources = new Set();
  function texture(value) {
    if (value?.isTexture && !value.isRenderTargetTexture) resources.add(value);
  }
  texture(scene.background);
  texture(scene.environment);
  scene.traverse(object => {
    if (object.isInstancedMesh || object.isLight) resources.add(object);
    if (object.geometry) resources.add(object.geometry);
    for (const mat of [object.material].flat()) {
      if (!mat || resources.has(mat)) continue;
      resources.add(mat);
      for (const value of Object.values(mat)) texture(value);
      for (const uniform of Object.values(mat.uniforms ?? {})) texture(uniform.value);
      for (const extra of mat.userData.anisoTextures ?? []) texture(extra);
    }
  });
  scene.clear();
  scene.background = scene.environment = null;
  for (const resource of resources) resource.dispose();
}

// Shared by the match and the walk-through. A tour needs the real sky,
// lighting, surfaces and collision layout without starting a round.
const vesperaLight = {
  fog: 0xdab997, near: 68, far: 310, direction: [-.56, .46, .69],
  sun: [0xffd7a4, 3.35], hemi: [0xa8c8e8, 0x8f745e, 1.55], bounce: [0xffc98f, .48],
};

export async function createMapScene(district) {
  const vespera=district==='vespera';
  const cyber=Boolean(cityLight[district]), harbor=district==='harbor';
  const air=vespera?vesperaLight:(cityLight[district]??highlands[district]);
  const scene=new T.Scene();
  scene.background=new T.Color(vespera?0xc8a98a:0xb8c5c5);
  scene.fog=air?.far?new T.Fog(air.fog,air.near,air.far)
    :new T.FogExp2(air?.fog??0xbdc6be,air?.density??.0078);
  const camera=new T.PerspectiveCamera(65,1,.12,vespera?560:265);
  camera.rotation.order='YXZ';
  const sunDirection=new T.Vector3(...(air?.direction??[-.52,.75,.35])).normalize();
  const sun=new T.DirectionalLight(...(air?.sun??[0xffebd5,3.85]));
  sun.position.copy(sunDirection).multiplyScalar(vespera?92:72);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,vespera
    ?{left:-62,right:62,top:56,bottom:-56,near:10,far:210}
    :{left:-48,right:48,top:48,bottom:-48,near:8,far:154});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=vespera?.036:.032;
  sun.shadow.bias=vespera?-.00022:-.00017;
  sun.shadow.radius=2.28;
  sun.shadow.autoUpdate=false;
  sun.shadow.needsUpdate=true;
  scene.add(sun,sun.target,new T.HemisphereLight(...(air?.hemi??[0xc5daee,0xb6a18d,2.04])));
  const bounce=new T.DirectionalLight(...(air?.bounce??[0xffe9cd,.46]));
  bounce.position.set(vespera?34:24,vespera?14:8,vespera?-42:-31);scene.add(bounce);
  const {createMap,defaultSpawn,shots}=await loadDistrict(district);
  const landscape=district==='arcade'?createTransit(scene):cyber||vespera?null:harbor?(await import('./landscape.js')).createLandscape(scene,{sunDirection})
    :createHighlandSky(scene,district,sunDirection);
  if(cyber)createCyberSky(scene,district);
  const map=createMap(scene);
  if(district==='arcade'){
    const transit=landscape.update;
    landscape.update=t=>{transit(t);map.landscape.update(t);};
  }
  let mapLandscape=landscape??map.landscape;
  if(vespera&&!mapLandscape&&typeof map.update==='function'){
    let prev=0;
    mapLandscape={update(t){const dt=t>prev?Math.min(.05,t-prev):0;prev=t;map.update(dt,t);}};
  }
  if(map.ready){
    try { await map.ready; }
    catch(error){ disposeMapScene(scene); throw error; }
  }
  installMapMaterials(scene,map,district);
  const streetMirror=cyber||map.reflectionY!=null?createStreetReflection(scene,map.reflectionY):null;
  return {scene,camera,sun,landscape:mapLandscape,map,defaultSpawn,shots,streetMirror,cyber};
}

export async function createMatchScene(district, {renderReference, effectsRoot, botPool, botCount, botDifficulty, onShot, onKill, onStep}) {
  const {scene,camera,sun,landscape,map,defaultSpawn,shots,streetMirror,cyber}=await createMapScene(district);
  // The map uses a high-clarity geometry AO pass at the 2K high preset;
  // the viewmodel is composited afterwards, so it doesn't occlude the world.
  const ao=new GTAOPass(scene,camera,1,1,undefined,{radius:.50,thickness:.80,distanceExponent:1.28,samples:14},
    {radius:4.1,lumaPhi:8,depthPhi:2.0,normalPhi:2.8,samples:12});
  stabilizeGTAO(ao);
  ao.blendIntensity=.67;
  ao.setSceneClipBox(new T.Box3(new T.Vector3(map.bounds.minX-3,-.32,map.bounds.minZ-3),new T.Vector3(map.bounds.maxX+3,district==='vespera'?42:cyber?35:21,map.bounds.maxZ+3)));
  const highComposite=createHighQualityComposite(scene,camera,ao,{reference:renderReference});

  const player={id:'player',name:'你',kills:0,deaths:0,alive:true,hp:100,x:defaultSpawn.x,y:0,z:defaultSpawn.z,yaw:defaultSpawn.yaw,pitch:0,crouch:0};
  scene.add(effectsRoot);
  let bots=null;
  let rows=[];
  function attachBots(pool=botPool, callbacks={}){
    if(!pool)return null;
    const count=callbacks.count??botCount;
    const difficulty=callbacks.difficulty??botDifficulty;
    if(bots){
      const countChanged=count!==undefined&&bots.count!==count;
      const diffChanged=difficulty!==undefined&&bots.difficulty!==difficulty;
      if(!countChanged&&!diffChanged){
        if(pool.group.parent!==scene)scene.add(pool.group);
        bots.reset(player);
        return bots;
      }
      bots.dispose();
      bots=null;
    }
    bots=createBots({
      scene,map,pool,count,difficulty,
      onShot:callbacks.onShot??onShot,
      onKill:callbacks.onKill??onKill,
      onStep:callbacks.onStep??onStep,
    });
    rows=[player,...bots.actors].map(a=>({name:a.name,isPlayer:a===player,kills:0,deaths:0}));
    return bots;
  }
  function growBots(count){
    if(!bots)return null;
    bots.grow(count);
    for(let i=rows.length-1;i<bots.actors.length;i++)rows.push({name:bots.actors[i].name,isPlayer:false,kills:0,deaths:0});
    return bots;
  }
  function detachBots(){
    if(!bots)return;
    bots.dispose();
    bots=null;
    rows=[];
  }
  if(botPool)attachBots(botPool);
  const radar={...map.bounds,blocks:map.blocks.filter(b=>b.top>2.1&&b.bottom<.01)};
  function dispose(){
    effectsRoot.removeFromParent();
    detachBots();
    map.materialPilot?.dispose();
    streetMirror?.dispose();
    highComposite.dispose();
    disposeMapScene(scene);
  }
  return {
    scene,camera,sun,landscape,map,defaultSpawn,shots,streetMirror,ao,highComposite,player,radar,
    get bots(){return bots;},
    get rows(){return rows;},
    attachBots,growBots,detachBots,dispose,
  };
}
