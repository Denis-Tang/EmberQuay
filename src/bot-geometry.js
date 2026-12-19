import * as THREE from 'three';
import {width,height,faces} from './characters/face-atlas.js';
import {FACE_SCALE} from './characters/tailoring.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Roughness, metalness, grain and optional emission travel with the vertex
// colors so fabric, glass, hardware and lamps share one draw per segment.
export const CLOTH = [.90, .01, 1, 0];
export const WEBBING = [.93, .01, .72, 0];
export const RUBBER = [.68, .02, .28, 0];
export const METAL = [.34, .62, .16, 0];
export const SKIN = [.76, 0, .12, 0];
export const LEATHER = [.64, .02, .42, 0];
export const POLYMER = [.54, .08, .26, 0];
export const COATED = [.83, .005, .84, 0];
export const LENS = [.16, .28, .04, 0];
export const LAMP = [.32, .02, 0, 1.85];
export const CERAMIC = [.22, .16, .06, 0];
export const CARBON = [.38, .22, .38, 0];
export const GLOW_CYAN = [.24, .05, 0, 1.75];
export const GLOW_CRIMSON = [.28, .05, 0, 1.65];
export const GLOW_AMBER = [.30, .05, 0, 1.40];

// Profile rows are [height, half-width, half-depth, z-offset, x-offset].
// The seam is at the front (+Z); the rings are shared to keep normals smooth.
function loft(profile, { sides = 14, squareness = 1, folds = [], sculpt, sewn } = {}) {
  const positions = [], tones = [], panels = [], indices = [];
  const arc = (v) => Math.sign(v) * Math.pow(Math.abs(v), squareness);
  for (const [y, rx, rz, z = 0, x = 0] of profile) {
    for (let i = 0; i < sides; i++) {
      const angle = i * Math.PI * 2 / sides;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      let dr = 0, tone = 1;
      for (const [center, toward, height, breadth, width, slope = 0] of folds) {
        const delta = angle - toward;
        const around = Math.atan2(Math.sin(delta), Math.cos(delta));
        const v = (y - center - around*slope) / breadth;
        const u = around / width;
        if (Math.abs(v) > 2.6 || Math.abs(u) > 2.6) continue;
        const across = Math.exp(-u*u);
        const ridge = Math.exp(-v*v) - .60*Math.exp(-Math.pow(v+.92, 2)*1.8);
        dr += height*across*ridge;
        tone *= 1 + across*(height>.014 ? .34 : .18)*ridge;
      }
      const px = x + (rx + dr) * arc(sin), pz = z + (rz + dr) * arc(cos);
      const [sx, sy, sz, shade = 1] = sculpt?.(px, y, pz, angle, cos, sin) ?? [px, y, pz];
      positions.push(sx, sy, sz);
      tones.push(tone*shade);
      if (sewn) panels.push(sewn(y,angle));
    }
  }
  for (let r = 0; r < profile.length-1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r*sides + i, b = r*sides + (i+1)%sides;
      indices.push(a,b,a+sides, b,b+sides,a+sides);
    }
  }
  for (const r of [0, profile.length-1]) {
    const base = r*sides, center = positions.length/3;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < sides; i++) {
      x += positions[(base+i)*3];y += positions[(base+i)*3+1];z += positions[(base+i)*3+2];
      positions.push(positions[(base+i)*3],positions[(base+i)*3+1],positions[(base+i)*3+2]);
      tones.push(tones[base+i]);
      if (sewn) panels.push(panels[base+i]);
    }
    positions.push(x/sides,y/sides,z/sides);tones.push(1);
    if (sewn) panels.push(-1);
    const c = center+sides;
    for (let i = 0; i < sides; i++) {
      if (r === 0) indices.push(c, center+(i+1)%sides, center+i);
      else indices.push(c, center+i, center+(i+1)%sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('tone',new THREE.Float32BufferAttribute(tones,1));
  if (sewn) geometry.setAttribute('botPanel',new THREE.Float32BufferAttribute(panels,1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createBotGeometry() {
  const pad = loft([[-.5,.40,.40],[-.34,.50,.50],[.34,.48,.48],[.5,.37,.39]],
    { sides: 12, squareness: .46 }).rotateX(Math.PI/2);
  const geos = {
    box: new THREE.BoxGeometry(1,1,1), pad,
    soft: new THREE.SphereGeometry(.5,12,8),
    round: new THREE.CylinderGeometry(.5,.5,1,12),
  };
  const texels=new Uint8Array(width*height*faces.length*4);
  faces.forEach(([pal,idx],layer)=>{const rgb=atob(pal),data=atob(idx);
    for(let i=0;i<data.length;i++){const p=data.charCodeAt(i)*3,k=(layer*width*height+i)*4;
      texels[k]=rgb.charCodeAt(p);texels[k+1]=rgb.charCodeAt(p+1);texels[k+2]=rgb.charCodeAt(p+2);texels[k+3]=255;}});
  const complexion=new THREE.DataTexture(texels,width,height*faces.length);complexion.colorSpace=THREE.SRGBColorSpace;
  complexion.minFilter=THREE.LinearMipmapLinearFilter;complexion.magFilter=THREE.LinearFilter;complexion.generateMipmaps=true;complexion.anisotropy=8;complexion.wrapS=THREE.RepeatWrapping;complexion.needsUpdate=true;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .90, metalness: .02, shadowSide: THREE.BackSide });
  material.userData.anisoTextures = [complexion];
  // The same material pool can be reused on a different district next round.
  const wallBounds = {value:new THREE.Vector2()};
  material.onBeforeRender = (_,scene) => {
    const bounds=scene.userData.wallLightBounds;
    if(bounds) wallBounds.value.fromArray(bounds);
    else wallBounds.value.set(0,0);
  };
  const invFaceScale = (1 / FACE_SCALE).toFixed(5);
  material.onBeforeCompile = shader => {
    shader.uniforms.wallLightBounds=wallBounds;
    shader.uniforms.botFaceAtlas={value:complexion};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec2 wallLightBounds;
        varying float vWallFill;
        attribute vec4 botFinish;
        attribute float botPanel;
        attribute float botZone;
        varying float vBotPanel;
        varying float vBotZone;
        varying vec4 vBotFinish;
        varying vec3 vBotPosition;
        varying vec3 vBotWorldNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBotFinish = botFinish;
        vBotPanel = botPanel;
        vBotZone = botZone;
        vBotPosition = position;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec3 wp = (modelMatrix * vec4(transformed,1.)).xyz;
        vec2 gap = wallLightBounds - abs(wp.xz);
        vWallFill = wallLightBounds.x > 0. ? (1.-smoothstep(.35,1.7,min(gap.x,gap.y)))
          * (1.-smoothstep(2.4,3.1,wp.y)) : 0.;
        vBotWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`)
      .replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
        // Moving bots travel 18-62cm between tick=3/5/8 shadow updates; clear their own
        // stale BackSide shadow depth proportionally to shadowMapSize (4096/2048/1024)
        // while preserving world building/arch/wall/crate shadows and bot ground shadows.
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          #pragma unroll_loop_start
          for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
            #ifdef USE_REVERSED_DEPTH_BUFFER
              vDirectionalShadowCoord[ i ].z += ( 0.0020 + 0.0016 * ( clamp( 4096.0 / max( directionalLightShadows[ i ].shadowMapSize.x, 1.0 ), 1.0, 4.0 ) - 1.0 ) ) * vDirectionalShadowCoord[ i ].w;
            #else
              vDirectionalShadowCoord[ i ].z -= ( 0.0020 + 0.0016 * ( clamp( 4096.0 / max( directionalLightShadows[ i ].shadowMapSize.x, 1.0 ), 1.0, 4.0 ) - 1.0 ) ) * vDirectionalShadowCoord[ i ].w;
            #endif
          }
          #pragma unroll_loop_end
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D botFaceAtlas;
        varying float vWallFill;
        varying float vBotPanel;
        varying float vBotZone;
        varying vec4 vBotFinish;
        varying vec3 vBotPosition;
        varying vec3 vBotWorldNormal;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Smooth material classification masks derived solely from vBotFinish.
        float botSkinMask = smoothstep(-0.35, -0.65, vBotFinish.z);
        float botLensMask = (1.0 - smoothstep(0.19, 0.23, vBotFinish.x)) * smoothstep(0.18, 0.24, vBotFinish.y);
        float botMetalMask = smoothstep(0.36, 0.46, vBotFinish.y);
        float botClothMask = smoothstep(0.54, 0.62, vBotFinish.z);
        float botLeatherMask = smoothstep(0.32, 0.36, vBotFinish.z) * (1.0 - smoothstep(0.50, 0.56, vBotFinish.z));
        float botPolyMask = smoothstep(0.18, 0.22, vBotFinish.z) * (1.0 - smoothstep(0.30, 0.34, vBotFinish.z));
        // Dual-scale woven loom + tactical ripstop check fabric grain & dye mottling.
        // Band-limit every periodic pattern strictly below Nyquist with mean-preserving
        // attenuation so moving bots and rotating cameras never shimmer or Moiré.
        vec3 grainP = vBotPosition * 1260.0;
        vec3 grainFW = fwidth(grainP);
        float grainAA = 1.0 - smoothstep(0.55, 1.65, grainFW.x + grainFW.y + grainFW.z);
        vec3 thread = cos(grainP + sin(grainP.yzx * 0.31));
        vec3 dyeP = vBotPosition * 72.0;
        vec3 dyeFW = fwidth(dyeP);
        float dyeAA = 1.0 - smoothstep(0.50, 1.45, length(vec3(dyeFW.x, dyeFW.y, dyeFW.z * 1.6)));
        float mottling = dyeAA * sin(dyeP.x + cos(dyeP.z * 1.4)) * cos(dyeP.y - dyeP.z * 0.8);
        vec2 loomUV = vec2(vBotPosition.x + 0.62*vBotPosition.z, vBotPosition.y + 0.29*vBotPosition.z) * 152.8;
        vec2 loomFW = fwidth(loomUV);
        vec2 warp = 1.0 - smoothstep(vec2(0.04), vec2(0.10) + loomFW*0.85, abs(fract(loomUV)-0.5));
        float loomAA = 1.0 - smoothstep(0.05, 0.18, max(loomFW.x, loomFW.y));
        float loomFade = 1.0 - smoothstep(0.12, 0.30, max(loomFW.x, loomFW.y));
        float grid = (max(warp.x, warp.y) - 0.14) * loomAA * loomFade;
        vec2 ripUV = vec2(vBotPosition.x + 0.45*vBotPosition.z, vBotPosition.y) * 165.0;
        vec2 ripFW = fwidth(ripUV);
        vec2 ripLine = 1.0 - smoothstep(vec2(0.04), vec2(0.10) + ripFW*0.85, abs(fract(ripUV)-0.5));
        float ripAA = 1.0 - smoothstep(0.05, 0.18, max(ripFW.x, ripFW.y));
        float ripFade = 1.0 - smoothstep(0.12, 0.30, max(ripFW.x, ripFW.y));
        float ripstop = (max(ripLine.x, ripLine.y) - 0.12) * ripAA * ripFade;
        float wear = (0.105*mottling + 0.175*grid + 0.075*ripstop + 0.10*grainAA*thread.x*thread.y*thread.z) * max(0.0,vBotFinish.z);
        float botScarfBand = 0.0;
        if (vBotFinish.w < -6.0 && vBotFinish.z > 0.0) {
          vec2 bias=vec2(vBotPosition.x*.77+vBotPosition.y*.42+vBotPosition.z*.38,vBotPosition.y*.83-vBotPosition.x*.48+vBotPosition.z*.25)*48.0;
          vec2 biasFW=fwidth(bias);
          vec2 biasAA=1.0-smoothstep(vec2(0.06),vec2(0.18),biasFW);
          vec2 band=mix(vec2(0.123),1.0-smoothstep(vec2(.045),vec2(.078)+biasFW*.90,abs(fract(bias)-.5)),biasAA);
          botScarfBand = (band.x - 0.123) * 0.65 + (band.y - 0.123) * 0.45;
          diffuseColor.rgb*=.82+.32*band.x+.20*band.y;
        }
        float botBeardMask = 0.0;
        if (vBotFinish.z < -0.5) {
          vec3 p=vBotPosition*${invFaceScale};
          float u=atan(p.x,p.z-.0162)/6.2831853+.5;
          float v=clamp((p.y/.108+.31)/3.0,.005,.995);
          vec2 fUV=vec2(u,(v+(-vBotFinish.w-1.0))/3.0);
          vec2 fDx=dFdx(fUV), fDy=dFdy(fUV);
          if (abs(fDx.x) > 0.5) fDx.x -= sign(fDx.x);
          if (abs(fDy.x) > 0.5) fDy.x -= sign(fDy.x);
          diffuseColor.rgb *= textureGrad(botFaceAtlas,fUV,fDx,fDy).rgb;
          vec3 pores=p*1350.0;
          float follicles=sin(pores.y+sin(pores.x*1.7))*cos(pores.x+pores.z+sin(pores.y*0.84));
          float cheekLine=0.085+0.62*abs(p.x)+0.003*sin(82.0*p.x+25.0*p.z);
          float beard=(1.0-smoothstep(cheekLine-.008,cheekLine+.003,p.y))*smoothstep(.038,.096,p.z)*smoothstep(.010,.052,p.y);
          botBeardMask = beard;
          float faceAA=1.0-smoothstep(.35,1.35,length(fwidth(pores)));
          diffuseColor.rgb *= 1.0 - beard*(0.10+0.24*mix(0.55,smoothstep(-.40,.55,follicles),faceAA));
          diffuseColor.rgb *= 1.0 + faceAA*.024*follicles;
        }
        // Double-stitched reinforcement insert seams on elbows & knees.
        float aa = max(0.0008, fwidth(vBotPanel));
        float panel = smoothstep(-aa, aa, vBotPanel);
        float welt = (1.0 - smoothstep(0.0015, 0.0015 + aa, abs(vBotPanel + 0.003))) * clamp(0.003 / max(0.003, aa), 0.0, 1.0);
        float stitch = (1.0 - smoothstep(0.0009, 0.0009 + aa, abs(vBotPanel - 0.004))) * clamp(0.0018 / max(0.0018, aa), 0.0, 1.0) * (1.0 - smoothstep(0.002, 0.014, aa));
        float dashPhase = dot(vBotPosition, vec3(485.0, 311.0, 373.0));
        float dashAA = 1.0 - smoothstep(0.45, 1.40, fwidth(dashPhase));
        float dash = 0.88 + 0.12 * dashAA * (2.0 * smoothstep(-0.2, 0.2, sin(dashPhase)) - 1.0);
        // Band-limited material micro-relief signals (uniform control flow for derivatives).
        vec2 bTwillP = vec2(vBotPosition.x + 0.62*vBotPosition.z + 0.55*vBotPosition.y, vBotPosition.y - 0.55*vBotPosition.x + 0.29*vBotPosition.z) * 1150.0;
        float bTwillAA = 1.0 - smoothstep(0.50, 1.35, length(fwidth(bTwillP)));
        float bTwill = bTwillAA * (sin(bTwillP.x) * 0.65 + cos(bTwillP.y * 0.92) * 0.35);
        float bWebRibP = vBotPosition.y * 780.0 + vBotPosition.x * 95.0;
        float bWebRibAA = 1.0 - smoothstep(0.50, 1.35, fwidth(bWebRibP));
        float bWebWeight = botClothMask * (1.0 - smoothstep(0.75, 0.88, vBotFinish.z));
        float bWebRib = bWebRibAA * sin(bWebRibP);
        vec3 bSlubP = vBotPosition * 185.0;
        float bSlubAA = 1.0 - smoothstep(0.50, 1.35, length(fwidth(bSlubP)));
        float bSlub = bSlubAA * sin(bSlubP.x + cos(bSlubP.z * 1.15)) * cos(bSlubP.y - sin(bSlubP.x * 0.85));
        vec3 bPeP1 = vBotPosition * 980.0;
        float bPeAA1 = 1.0 - smoothstep(0.50, 1.30, length(fwidth(bPeP1)));
        float bPebble = bPeAA1 * sin(bPeP1.x + cos(bPeP1.y * 1.17 + bPeP1.z * 0.83)) * cos(bPeP1.z * 1.09 - sin(bPeP1.x * 0.91 + bPeP1.y * 1.13));
        vec3 bPeP2 = vBotPosition * 310.0;
        float bPeAA2 = 1.0 - smoothstep(0.50, 1.30, length(fwidth(bPeP2)));
        float bHideCrease = bPeAA2 * sin(bPeP2.y * 1.2 + sin(bPeP2.x * 0.9 - bPeP2.z * 1.1));
        vec3 bStipP = vBotPosition * 1220.0;
        float bStipAA = 1.0 - smoothstep(0.50, 1.30, length(fwidth(bStipP)));
        float bStipple = bStipAA * sin(bStipP.x + sin(bStipP.y * 1.31 + bStipP.z * 0.77)) * cos(bStipP.y * 1.19 + sin(bStipP.z * 1.27 - bStipP.x * 0.83)) * cos(bStipP.z * 1.13 - bStipP.x * 0.67);
        vec2 bBrP = vec2(vBotPosition.x * 240.0 + vBotPosition.z * 180.0, vBotPosition.y * 2350.0 + vBotPosition.z * 1920.0);
        float bBrAA = 1.0 - smoothstep(0.48, 1.30, length(fwidth(bBrP)));
        float botMetalBrush = bBrAA * (sin(bBrP.y + 0.55 * sin(bBrP.x)) * 0.58 + sin(bBrP.y * 1.91 - 0.68 * bBrP.x) * 0.42);
        vec3 bSkinP = vBotPosition * (${invFaceScale} * 1180.0);
        float bSkinAA = 1.0 - smoothstep(0.45, 1.25, length(fwidth(bSkinP)));
        float bSkinPores = bSkinAA * sin(bSkinP.y + sin(bSkinP.x * 1.7)) * cos(bSkinP.x + bSkinP.z + sin(bSkinP.y * 0.84));
        diffuseColor.rgb *= (1.0 + wear) * mix(vec3(1.0), vec3(0.68, 0.72, 0.75), panel) * (1.0 - 0.27*welt);
        diffuseColor.rgb += 0.046 * dash * stitch * vec3(0.96, 0.90, 0.78);
        // Dark smoked polarized tint on ballistic optics so Fresnel reflections dominate over flat paint.
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.22, 0.30, 0.38), botLensMask);
        // Subtle solid head-shoulder value hierarchy (restrained on skin to prevent key-light nose blowout).
        diffuseColor.rgb *= (1.0 + mix(0.08, 0.015, botSkinMask) * vBotZone);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(vBotFinish.x + wear * 0.28 + panel * 0.06 + botLeatherMask * bPebble * 0.068 + botPolyMask * bStipple * 0.048, 0.16, 0.98);
        roughnessFactor = mix(roughnessFactor, clamp(0.26 + wear * 0.14 + botMetalBrush * 0.032, 0.19, 0.44), botMetalMask);
        roughnessFactor = mix(roughnessFactor, 0.07, botLensMask);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Geometric normal specular AA & band-limited bevel curvature (before micro-bump to avoid nested dFdx).
        vec3 bNdx = dFdx(normal), bNdy = dFdy(normal);
        float bGeoCurv2 = dot(bNdx, bNdx) + dot(bNdy, bNdy);
        float bSpecAA = clamp(0.25 * bGeoCurv2, 0.0, 0.18);
        // Band-limited screen-space micro-normal height field classified smoothly by vBotFinish.
        float hCloth = 0.00026 * bTwill + 0.00018 * ripstop + 0.00046 * bSlub + 0.00034 * bWebWeight * bWebRib + 0.00042 * botScarfBand
          + 0.00050 * panel - 0.00076 * welt + 0.00038 * dash * stitch;
        float hLeather = 0.00030 * bPebble + 0.00038 * bHideCrease;
        float hPoly = mix(0.00022, 0.00031, smoothstep(0.58, 0.66, vBotFinish.x)) * bStipple;
        float hMetal = 0.000055 * botMetalBrush;
        float hSkin = mix(0.000070, 0.000140, botBeardMask) * bSkinPores;
        float botMicroHeight = botClothMask * hCloth + botLeatherMask * hLeather + botPolyMask * hPoly + botMetalMask * hMetal + botSkinMask * hSkin;
        vec3 bPosDx = dFdx(-vViewPosition);
        vec3 bPosDy = dFdy(-vViewPosition);
        vec3 bR1 = cross(bPosDy, normal);
        vec3 bR2 = cross(normal, bPosDx);
        float bDet = dot(bPosDx, bR1);
        float bDetAbs = abs(bDet);
        vec2 bDh = vec2(dFdx(botMicroHeight), dFdy(botMicroHeight));
        float bSeamGuard = 1.0 - smoothstep(0.03, 0.18, length(fwidth(vBotFinish)));
        float bDistFade = 1.0 - smoothstep(6.0, 13.0, length(vViewPosition));
        float bGeoCurv = sqrt(bGeoCurv2);
        float botBevelEdge = smoothstep(0.06, 0.36, bGeoCurv) * (1.0 - smoothstep(0.60, 1.25, bGeoCurv)) * bSeamGuard * (1.0 - smoothstep(5.5, 11.5, length(vViewPosition)));
        float bGrazingGuard = smoothstep(0.08, 0.30, saturate(dot(normal, normalize(vViewPosition))));
        float bDetValid = smoothstep(1e-10, 1e-8, bDetAbs);
        vec3 bSlope = (bDetAbs > 1e-10) ? (sign(bDet) * (bDh.x * bR1 + bDh.y * bR2) / bDetAbs) : vec3(0.0);
        bSlope -= normal * dot(bSlope, normal);
        float bSlopeLen = length(bSlope);
        if (bSlopeLen > 0.0001) {
          float bCapped = (0.46 * bSlopeLen) / (0.46 + bSlopeLen);
          bSlope *= (bCapped / bSlopeLen);
        }
        bSlope *= bSeamGuard * bDistFade * bGrazingGuard * bDetValid * (1.0 - botLensMask);
        normal = normalize(normal - bSlope);
        float bBumpVar = clamp(0.32 * dot(bSlope, bSlope), 0.0, 0.10);
        float bMinR2 = mix(0.0256, 0.0049, botLensMask);
        roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + bSpecAA + bBumpVar, bMinR2, 0.9604));`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = clamp(mix(vBotFinish.y, 0.76, botMetalMask), 0.0, 0.85);
        metalnessFactor = mix(metalnessFactor, 0.52, botLensMask);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * max(0.0,vBotFinish.w);`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        // Valorant-crisp linear-space optical surface responses (before ACESFilmic tonemapping).
        float botNdotV = saturate(dot(geometryNormal, geometryViewDir));
        vec3 botWorldN = normalize(transformNormalByInverseViewMatrix(geometryNormal, viewMatrix));
        float botViewAA = 1.0 - 0.50 * smoothstep(0.16, 0.60, fwidth(botNdotV));
        // 1) Crisp microfiber / Cordura grazing sheen & cool-grounded fold shadow contrast.
        float botSheenF = pow(1.0 - botNdotV, 3.35) * botViewAA;
        float botSheenUp = 0.45 + 0.55 * saturate(botWorldN.y * 0.5 + 0.5);
        float botLitEnv = saturate(dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.28, 0.58, 0.14)) * 1.75);
        float botClothShadow = 1.0 - smoothstep(0.04, 0.34, dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1)));
        reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.86, 0.89, 0.96), botClothMask * botClothShadow * 0.30);
        vec3 botSheenCol = mix(diffuseColor.rgb * 1.24 + vec3(0.050, 0.051, 0.054), vec3(0.92, 0.94, 0.97), 0.28);
        reflectedLight.indirectDiffuse += botSheenCol * (botClothMask * smoothstep(0.66, 0.88, roughnessFactor) * botSheenF * botSheenUp * (0.24 + 0.76 * botLitEnv) * 0.35);
        // 2) Painterly-crisp skin highlight shoulder, warm SSS terminator wrap & restrained sebum glint.
        vec3 botSkinDiff = reflectedLight.directDiffuse;
        reflectedLight.directDiffuse = mix(botSkinDiff, botSkinDiff / (1.0 + 0.24 * botSkinDiff), botSkinMask);
        #if ( NUM_DIR_LIGHTS > 0 )
          vec3 botKeyDir = directionalLights[0].direction;
          vec3 botKeyCol = directionalLights[0].color;
          float botNdotL = dot(geometryNormal, botKeyDir);
          float botWrapL = saturate((botNdotL + 0.42) / 1.42);
          float botSssBand = max(0.0, botWrapL - saturate(botNdotL)) * smoothstep(-0.55, 0.18, botNdotL);
          float botOcc = 0.35 + 0.65 * smoothstep(0.0, 0.22, dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.3, 0.6, 0.1)));
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.40, 0.22) * botKeyCol * (botSkinMask * botSssBand * botOcc * 0.44);
          vec3 botKeyH = normalize(botKeyDir + geometryViewDir);
          float botNdotH = saturate(dot(geometryNormal, botKeyH));
          float botHAA = 1.0 - 0.60 * smoothstep(0.12, 0.48, fwidth(botNdotH));
          float botPeakGuard = 1.0 - 0.35 * pow(saturate(botNdotL), 3.0);
          float botSkinOil = pow(botNdotH, 36.0) * saturate(botNdotL * 1.3) * botPeakGuard * (0.025 + 0.13 * pow(1.0 - botNdotV, 3.8)) * botHAA;
          reflectedLight.directSpecular += botKeyCol * vec3(1.0, 0.94, 0.88) * (botSkinMask * botSkinOil * 0.13);
          // 3) Brushed anodized metal anisotropy & non-crushed dark metal/polymer bevel highlights.
          vec3 botRefUp = abs(geometryNormal.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          vec3 botTan = normalize(cross(botRefUp, geometryNormal));
          vec3 botBitan = cross(geometryNormal, botTan);
          float botTH = dot(botTan, botKeyH);
          float botBH = dot(botBitan, botKeyH);
          float botAniso = exp(-((botTH * botTH) * 6.5 + (botBH * botBH) * 34.0)) * saturate(botNdotL * 1.5) * botHAA;
          vec3 botAnisoTint = mix(vec3(0.86, 0.90, 0.95), max(diffuseColor.rgb * 1.4, vec3(0.18, 0.20, 0.23)), 0.50);
          reflectedLight.directSpecular += botKeyCol * botAnisoTint * (botMetalMask * botAniso * 0.28);
        #endif
        vec3 botMetalEdgeCol = mix(vec3(0.76, 0.83, 0.90), max(diffuseColor.rgb * 1.45, vec3(0.10, 0.11, 0.13)), 0.48);
        float botMetalRim = pow(1.0 - botNdotV, 3.0) * botViewAA * (0.48 + 0.52 * saturate(botWorldN.y * 0.5 + 0.5));
        reflectedLight.indirectSpecular += botMetalEdgeCol * (botMetalMask * (botMetalRim * 0.28 + botBevelEdge * botViewAA * (0.42 + 0.58 * botLitEnv) * 0.28));
        vec3 botPolyEdgeCol = mix(vec3(0.62, 0.68, 0.76), max(diffuseColor.rgb * 1.35, vec3(0.08, 0.09, 0.10)), 0.52);
        float botPolyRim = pow(1.0 - botNdotV, 3.6) * botViewAA * botSheenUp;
        reflectedLight.indirectSpecular += botPolyEdgeCol * (botPolyMask * (botPolyRim * 0.14 + botBevelEdge * botViewAA * (0.35 + 0.65 * botLitEnv) * 0.14));
        // 4) Crisp polarized ballistic eyewear optics (obsidian lower + crisp horizon glint + Fresnel).
        vec3 botReflW = normalize(transformNormalByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix));
        float botLensF = 0.08 + 0.92 * pow(1.0 - botNdotV, 2.7);
        float botLensHorizon = botReflW.y + 0.22 * botReflW.x;
        float botLensBand = smoothstep(-0.04, 0.10, botLensHorizon) * (1.0 - smoothstep(0.14, 0.34, botLensHorizon));
        vec3 botLensEnv = mix(vec3(0.015, 0.022, 0.036), vec3(0.18, 0.36, 0.58), smoothstep(-0.04, 0.28, botLensHorizon));
        botLensEnv += vec3(0.58, 0.78, 0.94) * botLensBand * 0.85;
        reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, reflectedLight.indirectSpecular * 0.42 + botLensEnv * (0.28 + 1.12 * botLensF) * botViewAA, botLensMask);
        #if ( NUM_DIR_LIGHTS > 0 )
          float botLensGlint = pow(botNdotH, 84.0) * (1.0 - 0.55 * smoothstep(0.06, 0.28, fwidth(botNdotH))) * saturate(botNdotL * 1.2 + 0.30);
          reflectedLight.directSpecular += vec3(0.94, 0.98, 1.0) * (botLensMask * botLensGlint * 1.25);
        #endif`)
      .replace('#include <dithering_fragment>', `
        // Automatic restrained CS2/Valorant solid rim contrast separation (<= 0.195 max).
        // Adapts automatically to camera distance & local shadow darkness; zero transparency.
        vec3 rimV = normalize(vViewPosition);
        vec3 rimN = normalize(normal);
        vec3 rimWN = normalize(vBotWorldNormal);
        float rimNdotV = clamp(dot(rimN, rimV), 0.0, 1.0);
        float rimDistT = smoothstep(3.5, 14.0, length(vViewPosition));
        float litLuma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float darkLit = 1.0 - smoothstep(0.06, 0.30, litLuma);
        // 1) Solid diffuse shadow lift in dark urban alleys (keeps close-range blacks crisp & deep).
        float fillAmt = darkLit * mix(0.011, 0.058, rimDistT) * (0.55 + 0.45 * vBotZone) * (1.0 - botLensMask);
        gl_FragColor.rgb += (gl_FragColor.rgb * 0.76 + vec3(0.58, 0.66, 0.74) * 0.24) * fillAmt;
        gl_FragColor.rgb += vec3(.040,.058,.070) * vWallFill * darkLit
          * mix(.45,1.,rimDistT) * (.65+.35*rimWN.y) * (1.-botLensMask);
        // 2) Restrained outer grazing catchlight strictly capped <= 0.195.
        float rimF = pow(1.0 - rimNdotV, mix(3.85, 2.70, rimDistT));
        float rimAA = 1.0 - 0.55 * smoothstep(0.18, 0.65, fwidth(rimNdotV));
        float rimEdge = smoothstep(0.26, 0.88, rimF) * rimAA;
        float rimUp = 0.54 + 0.46 * clamp(rimWN.y * 0.5 + 0.5, 0.0, 1.0);
        float rimZone = mix(0.66, 1.22, vBotZone);
        float maxRim = mix(0.135, 0.195, rimDistT);
        float rimGain = mix(mix(0.075, 0.135, darkLit), mix(0.14, 0.195, darkLit), rimDistT) * mix(1.0, 0.42, botLensMask);
        vec3 rimTint = mix(gl_FragColor.rgb * 1.45 + vec3(0.040), vec3(0.86, 0.90, 0.95), 0.52);
        gl_FragColor.rgb += min(rimTint * (rimEdge * rimUp * rimZone * rimGain), vec3(maxRim));
        #include <dithering_fragment>`);
  };
  const batches = [];
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  const quat = new THREE.Quaternion(), euler = new THREE.Euler();

  function builder(parent, name, defaultZone = .48) {
    const group = new THREE.Group();
    group.name = name;
    parent.add(group);
    const chunks = [];
    function add(geometry, tint, finish, zone = defaultZone) {
      const normals = geometry.attributes.normal, tone = geometry.attributes.tone, dye = geometry.attributes.dye;
      const colors = new Float32Array(normals.count*3), finishes = new Float32Array(normals.count*4);
      const zones = new Float32Array(normals.count).fill(zone);
      const isFace = finish[2] < -0.5;
      color.setHex(tint);
      for (let i = 0; i < normals.count; i++) {
        const ny = normals.getY(i), nz = normals.getZ(i);
        const upLift = isFace
          ? (ny > 0 ? ny * .048 : ny * .112)
          : (ny > 0 ? ny * .092 : ny * .142);
        const lit = ((isFace ? .912 : .935) + upLift + nz * (isFace ? .018 : .028)) * (tone?.getX(i) ?? 1);
        colors[i*3] = color.r*lit*(dye?.getX(i) ?? 1);
        colors[i*3+1] = color.g*lit*(dye?.getY(i) ?? 1);
        colors[i*3+2] = color.b*lit*(dye?.getZ(i) ?? 1);
        finishes.set(finish.length === 4 ? finish : [finish[0], finish[1], finish[2], 0], i*4);
      }
      geometry.deleteAttribute('uv');
      geometry.deleteAttribute('tone');
      geometry.deleteAttribute('dye');
      geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
      geometry.setAttribute('botFinish',new THREE.BufferAttribute(finishes,4));
      geometry.setAttribute('botZone',new THREE.BufferAttribute(zones,1));
      if (!geometry.hasAttribute('botPanel')) {
        geometry.setAttribute('botPanel',new THREE.BufferAttribute(new Float32Array(normals.count).fill(-1),1));
      }
      chunks.push(geometry);
    }
    function part(shape, tint, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, finish = WEBBING, zone = defaultZone) {
      const geometry = geos[shape].clone();
      matrix.compose(pos.set(x,y,z),quat.setFromEuler(euler.set(rx,ry,rz)),scale.set(w,h,d));
      add(geometry.applyMatrix4(matrix),tint,finish,zone);
    }
    function form(tint, rows, options = {}, finish = CLOTH, zone = defaultZone) {
      const mesh = loft(rows,options);
      if (options.tension) {
        const bunched = loft(rows,{...options,folds:[...(options.folds ?? []),...options.tension]});
        for (const key of ['position','normal']) {
          const delta = bunched.attributes[key], base = mesh.attributes[key];
          for (let i=0;i<delta.array.length;i++) delta.array[i] -= base.array[i];
          mesh.morphAttributes[key] = [delta];
        }
        mesh.morphTargetsRelative = true;
        bunched.dispose();
      }
      add(mesh,tint,finish,zone);
    }
    function plate(tint, outline, depth, x, y, z, rx = 0, ry = 0, rz = 0, finish = POLYMER, bow = 0, zone = defaultZone) {
      const shape = new THREE.Shape();
      outline.forEach(([u,v],i)=>i ? shape.lineTo(u,v) : shape.moveTo(u,v));
      shape.closePath();
      const bevel = Math.min(depth*.26,.004);
      const source = new THREE.ExtrudeGeometry(shape,{depth:Math.max(.001,depth-2*bevel),bevelThickness:bevel,
        bevelSize:bevel,bevelSegments:2,curveSegments:2});
      source.deleteAttribute('uv');
      source.translate(0,0,bevel-depth*.5);
      if (bow) {
        const verts = source.attributes.position, normal = source.attributes.normal;
        for (let i=0;i<verts.count;i++) {
          const u = verts.getX(i);
          verts.setZ(i,verts.getZ(i)-u*u*bow);
          pos.set(normal.getX(i)+2*u*bow*normal.getZ(i),normal.getY(i),normal.getZ(i)).normalize();
          normal.setXYZ(i,pos.x,pos.y,pos.z);
        }
      }
      const geometry = mergeVertices(source);
      source.dispose();
      matrix.compose(pos.set(x,y,z),quat.setFromEuler(euler.set(rx,ry,rz)),scale.set(1,1,1));
      add(geometry.applyMatrix4(matrix),tint,finish,zone);
    }
    function piping(tint, knots, radius = .0025, finish = WEBBING, zone = defaultZone, radialSegments = 6) {
      const curve = new THREE.CatmullRomCurve3(knots.map(p => new THREE.Vector3(...p)));
      // Straight stretches (e.g. laces) need only the two end rings.
      const steps = knots.length === 2 ? 1 : (knots.length-1)*2;
      add(new THREE.TubeGeometry(curve,steps,radius,radialSegments,false),tint,finish,zone);
    }
    function finish() {
      if (chunks.some(geometry=>geometry.morphTargetsRelative)) {
        for (const geometry of chunks) {
          if (geometry.morphTargetsRelative) continue;
          const length = geometry.attributes.position.array.length;
          geometry.morphTargetsRelative = true;
          for (const key of ['position','normal']) geometry.morphAttributes[key] = [new THREE.BufferAttribute(new Float32Array(length),3)];
        }
      }
      const geometry = mergeGeometries(chunks);
      for (const chunk of chunks) chunk.dispose();
      batches.push(geometry);
      const mesh = new THREE.Mesh(geometry,material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return group;
    }
    return { part, form, plate, piping, finish,
      surface:(geometry,tint,finish=CLOTH,zone=defaultZone)=>add(geometry,tint,finish,zone) };
  }

  function dispose() {
    for (const geometry of Object.values(geos)) geometry.dispose();
    for (const geometry of batches) geometry.dispose();
    complexion.dispose();material.dispose();
  }
  return { builder, material, dispose };
}
