import * as T from 'three';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {createHighQualityComposite} from './high-quality-composite.js';
import {createCyberSky} from './cyber-sky.js';
import {createTransit} from './cyber-transit.js';
import {createStreetReflection} from './cyber-reflections.js';
import {loadDistrict} from './districts.js';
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
  '\t\t\t\tvec2 stepUV = texelSize * clamp( shadowRadius * 0.5, 0.5, 1.0 );',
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
if (T.ShaderChunk.shadowmap_pars_fragment.includes(PCF_VOGEL_BLOCK)) {
  T.ShaderChunk.shadowmap_pars_fragment = T.ShaderChunk.shadowmap_pars_fragment.replace(PCF_VOGEL_BLOCK, PCF_STABLE_TENT);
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

export async function createMatchScene(district, {renderReference, effectsRoot, botPool, onShot, onKill, onStep}) {
  const cyber=district==='cyber'||district==='arcade', harbor=district==='harbor', air=highlands[district];
  const scene=new T.Scene();
  scene.background=new T.Color(0xb8c5c5);
  scene.fog=air?.far?new T.Fog(air.fog,air.near,air.far)
    :new T.FogExp2(air?.fog??(cyber?0x53647a:0xbdc6be),air?.density??(cyber?.011:.0078));
  const camera=new T.PerspectiveCamera(65,1,.12,265);
  camera.rotation.order='YXZ';
  const sunDirection=new T.Vector3(...(air?.direction??[-.52,.75,.35])).normalize();
  const sun=new T.DirectionalLight(...(air?.sun??(cyber?[0xbcdcff,2.05]:[0xffebd5,3.85])));
  sun.position.copy(sunDirection).multiplyScalar(72);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:8,far:154});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.032;
  sun.shadow.bias=-.00017;
  sun.shadow.radius=2.28;
  sun.shadow.autoUpdate=false;
  sun.shadow.needsUpdate=true;
  scene.add(sun,sun.target,new T.HemisphereLight(...(air?.hemi??(cyber?[0xc1d5ff,0x806888,1.4]:[0xc5daee,0xb6a18d,2.04]))));
  const bounce=new T.DirectionalLight(...(air?.bounce??(cyber?[0xff95af,.85]:[0xffe9cd,.46])));
  bounce.position.set(24,8,-31);scene.add(bounce);
  const {createMap,defaultSpawn,shots}=await loadDistrict(district);
  const landscape=district==='arcade'?null:cyber?createTransit(scene):harbor?(await import('./landscape.js')).createLandscape(scene,{sunDirection})
    :createHighlandSky(scene,district,sunDirection);
  if(cyber)createCyberSky(scene);
  const map=createMap(scene);
  if(map.ready)await map.ready;
  const streetMirror=district==='cyber'?createStreetReflection(scene):null;
  // The map uses a high-clarity geometry AO pass at the 2K high preset;
  // the viewmodel is composited afterwards, so it doesn't occlude the world.
  const ao=new GTAOPass(scene,camera,1,1,undefined,{radius:.50,thickness:.80,distanceExponent:1.28,samples:14},
    {radius:4.1,lumaPhi:8,depthPhi:2.0,normalPhi:2.8,samples:12});
  ao.blendIntensity=.67;
  ao.setSceneClipBox(new T.Box3(new T.Vector3(map.bounds.minX-3,-.32,map.bounds.minZ-3),new T.Vector3(map.bounds.maxX+3,cyber?35:21,map.bounds.maxZ+3)));
  const highComposite=createHighQualityComposite(scene,camera,ao,{reference:renderReference});

  const player={id:'player',name:'你',kills:0,deaths:0,alive:true,hp:100,x:defaultSpawn.x,y:0,z:defaultSpawn.z,yaw:defaultSpawn.yaw,pitch:0,crouch:0};
  scene.add(effectsRoot);
  const bots=botPool?createBots({scene,map,pool:botPool,onShot,onKill,onStep}):null;
  const rows=bots?[player,...bots.actors].map(a=>({name:a.name,isPlayer:a===player,kills:0,deaths:0})):[];
  const radar={...map.bounds,blocks:map.blocks.filter(b=>b.top>2.1&&b.bottom<.01)};
  function dispose(){
    effectsRoot.removeFromParent();
    bots?.dispose();
    streetMirror?.dispose();
    highComposite.dispose();
    disposeMapScene(scene);
  }
  return {scene,camera,sun,landscape,map,defaultSpawn,shots,streetMirror,ao,highComposite,player,bots,rows,radar,dispose};
}
