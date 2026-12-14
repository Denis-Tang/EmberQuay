import * as THREE from 'three';
import {
  disposeObject3D,
  holoReticleMaterial,
  orientedCylinder,
  plateGeometry,
} from './weapon-fx.js';

export function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function profile(parent, mat, points, depth, x = 0, y = 0, z = 0, bevel = 0.005, curveSegments = 4) {
  const part = mesh(parent, plateGeometry(points, depth, bevel, curveSegments), mat, x, y, z);
  part.rotation.y = Math.PI / 2;
  return part;
}

export function box(parent, mat, w, h, d, x = 0, y = 0, z = 0, edge = 0.003) {
  const e = Math.min(edge, w * 0.28, h * 0.28, d * 0.28);
  const hw = Math.max(0.0005, w * 0.5 - e);
  const hh = Math.max(0.0005, h * 0.5 - e);
  return mesh(parent, plateGeometry([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], d, e, 1), mat, x, y, z);
}

// Sharp CNC 45-degree chamfered prism (1-segment bevel: crisper machined specular catch & 3x lighter tri budget).
export function cncBox(parent, mat, w, h, d, x = 0, y = 0, z = 0, edge = 0.0022) {
  const e = Math.min(edge, w * 0.30, h * 0.30, d * 0.30);
  const hw = Math.max(0.0004, w * 0.5 - e);
  const hh = Math.max(0.0004, h * 0.5 - e);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0004, d - 2 * e),
    bevelEnabled: e > 0.0002,
    bevelSize: e,
    bevelThickness: e,
    bevelSegments: 1,
    steps: 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, e - d * 0.5);
  return mesh(parent, geo, mat, x, y, z);
}

export function tube(parent, mat, r0, r1, a, b, sides = 16) {
  const m = new THREE.Mesh(orientedCylinder(a, b, r0, r1, sides), mat);
  parent.add(m);
  return m;
}

export function makeCrystalWindowGlass(tint = 0x16222c, opacity = 0.12) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    roughness: 0.10,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// AAA Look-Dev Weapon Material: multi-panel studio softbox reflection
// (eliminating dark flank crush), anti-aliased CNC bevel edge pop, subtle
// underside cavity AO, and optional overload-linked thermal incandescence.
// ---------------------------------------------------------------------------
export function craftFinish(color, roughness, metalness = 0, {
  surface = 0,
  strength = 0.18,
  bump = 0.22,
  clearcoat = 0,
  clearcoatRoughness = 0.12,
  reflection = 0.45,
  edgePop = 0.22,
  cavity = 0.16,
  rimTint = 0x8be9ff,
  warmTint = 0xffcfa0,
  thermalTint = 0x000000,
  thermalStrength = 0,
  overload = null,
} = {}) {
  const base = { color, roughness, metalness };
  const material = clearcoat > 0
    ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat, clearcoatRoughness })
    : new THREE.MeshStandardMaterial(base);

  const hasThermal = thermalStrength > 0 && overload;
  material.customProgramCacheKey = () => `eq-craft-finish-v1-${clearcoat > 0 ? 'phys' : 'std'}-${hasThermal ? 'th' : 'base'}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.eqSurf = { value: new THREE.Vector4(surface, strength, reflection, bump) };
    shader.uniforms.eqCraft = { value: new THREE.Vector4(edgePop, cavity, thermalStrength, 0) };
    shader.uniforms.eqRim = { value: new THREE.Color(rimTint) };
    shader.uniforms.eqWarm = { value: new THREE.Color(warmTint) };
    shader.uniforms.eqThermal = { value: new THREE.Color(thermalTint) };
    shader.uniforms.eqOverload = overload || { value: 0 };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 eqLocalPos;\nvarying vec3 eqLocalNrm;\nvarying vec2 eqSurfUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\neqLocalPos = position;\neqLocalNrm = normal;\neqSurfUv = uv;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 eqLocalPos;
        varying vec3 eqLocalNrm;
        varying vec2 eqSurfUv;
        uniform vec4 eqSurf;
        uniform vec4 eqCraft;
        uniform vec3 eqRim;
        uniform vec3 eqWarm;
        uniform vec3 eqThermal;
        uniform float eqOverload;

        float eqHash3(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float eqValueNoise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = eqHash3(i + vec3(0.0, 0.0, 0.0));
          float n100 = eqHash3(i + vec3(1.0, 0.0, 0.0));
          float n010 = eqHash3(i + vec3(0.0, 1.0, 0.0));
          float n110 = eqHash3(i + vec3(1.0, 1.0, 0.0));
          float n001 = eqHash3(i + vec3(0.0, 0.0, 1.0));
          float n101 = eqHash3(i + vec3(1.0, 0.0, 1.0));
          float n011 = eqHash3(i + vec3(0.0, 1.0, 1.0));
          float n111 = eqHash3(i + vec3(1.0, 1.0, 1.0));
          float nx00 = mix(n000, n100, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx11 = mix(n011, n111, f.x);
          return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
        }
        vec2 eqCarbonTwill2D(vec2 p) {
          float aa = 1.0 - smoothstep(0.22, 0.82, length(fwidth(p)));
          vec2 cell = floor(p);
          vec2 f = fract(p);
          float diag = mod(cell.x + cell.y, 4.0);
          float isWarp = step(diag, 1.5);
          float tow = isWarp > 0.5
            ? sin(f.x * 3.14159) * (0.86 + 0.14 * sin(f.y * 3.14159))
            : sin(f.y * 3.14159) * (0.86 + 0.14 * sin(f.x * 3.14159));
          return vec2((tow - 0.58) * aa, (isWarp * 2.0 - 1.0) * aa);
        }
        float eqDiamondGrip2D(vec2 p) {
          float aa = 1.0 - smoothstep(0.25, 0.80, length(fwidth(p)));
          vec2 q = vec2(p.x + p.y, p.x - p.y);
          vec2 f = abs(fract(q) - 0.5) * 2.0;
          float pyr = 1.0 - max(f.x, f.y);
          return (smoothstep(0.18, 0.82, pyr) - 0.45) * aa;
        }
        vec2 eqSurfaceEval() {
          vec3 p = eqLocalPos;
          vec3 n = normalize(eqLocalNrm);
          vec3 ax = pow(abs(n), vec3(3.0));
          ax /= max(1e-4, ax.x + ax.y + ax.z);
          float mode = eqSurf.x;
          if (mode > 8.5) {
            float micro = (eqValueNoise3(p * 740.0) - 0.5) * 0.22;
            float aa = 1.0 - smoothstep(0.45, 1.4, length(fwidth(p) * 740.0));
            float macro = (eqValueNoise3(p * 95.0) - 0.5) * 0.08;
            return vec2(micro * aa + macro, micro * aa * 0.35);
          }
          if (mode > 6.5) {
            float g = ax.x * eqDiamondGrip2D(p.yz * 430.0)
                    + ax.y * eqDiamondGrip2D(p.zx * 430.0)
                    + ax.z * eqDiamondGrip2D(p.xy * 430.0);
            float micro = (eqValueNoise3(p * 780.0) - 0.5) * 0.18;
            return vec2(g * 0.38 + micro, g * 0.68 + micro * 0.2);
          }
          if (mode > 1.5) {
            vec2 c = ax.x * eqCarbonTwill2D(p.yz * 440.0)
                   + ax.y * eqCarbonTwill2D(p.zx * 440.0)
                   + ax.z * eqCarbonTwill2D(p.xy * 440.0);
            return vec2(c.x * 0.42 + c.y * 0.38, c.x * 0.48);
          }
          if (mode > 0.5) {
            float m = eqValueNoise3(p * 165.0);
            float cut = 860.0 * (p.x * 0.85 + 0.16 * p.y + 0.22 * p.z) + 2.0 * m;
            float cutAa = 1.0 - smoothstep(0.65, 2.0, fwidth(cut));
            float brush = sin(cut) * cutAa;
            float micro = (eqValueNoise3(p * 480.0) - 0.5) * 0.24;
            return vec2(brush * 0.26 + micro * 0.22, brush * 0.28 + micro * 0.14);
          }
          float n1 = eqValueNoise3(p * 620.0);
          float n2 = eqValueNoise3(p * 240.0 + 4.1);
          float aa = 1.0 - smoothstep(0.45, 1.4, length(fwidth(p) * 620.0));
          float grain = ((smoothstep(0.24, 0.76, n1) - 0.5) * 0.62 * aa) + (n2 - 0.5) * 0.26;
          return vec2(grain * 0.44, grain * 0.54);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 eqEval = eqSurfaceEval();
        float eqPat = eqEval.x * eqSurf.y;
        float eqBumpH = eqEval.y;
        vec3 eqN = normalize(eqLocalNrm);
        float eqUnder = clamp(-eqN.y, 0.0, 1.0);
        float eqCavityAo = 1.0 - eqCraft.y * (0.26 + 0.74 * eqUnder);
        float eqEdge = clamp(length(fwidth(eqN)) * 2.1, 0.0, 1.0);
        diffuseColor.rgb = diffuseColor.rgb * (1.0 + eqPat) * eqCavityAo + diffuseColor.rgb * (eqEdge * eqCraft.x * 0.28);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 eqRN = normalize(eqLocalNrm);
        float eqREdge = clamp(length(fwidth(eqRN)) * 2.1, 0.0, 1.0);
        roughnessFactor = clamp(roughnessFactor - eqPat * 0.34 - eqREdge * eqCraft.x * 0.14, 0.08, 0.96);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (eqSurf.w > 0.001) {
          vec3 eqPdx = dFdx(vViewPosition);
          vec3 eqPdy = dFdy(vViewPosition);
          float eqHdx = dFdx(eqBumpH);
          float eqHdy = dFdy(eqBumpH);
          vec3 eqR1 = cross(eqPdy, normal);
          vec3 eqR2 = cross(normal, eqPdx);
          float eqDet = dot(eqPdx, eqR1);
          if (abs(eqDet) > 1e-10) {
            vec3 eqGrad = sign(eqDet) * (eqHdx * eqR1 + eqHdy * eqR2);
            normal = normalize(abs(eqDet) * normal - (eqSurf.w * 0.00058) * eqGrad);
          }
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 eqRefl = reflect(-geometryViewDir, geometryNormal);
        float eqNdotV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
        float eqFresnel = pow(1.0 - eqNdotV, 2.8);
        float eqBevelCatch = clamp(length(fwidth(normalize(eqLocalNrm))) * 2.4, 0.0, 1.0);
        float eqTopSoft = exp(-pow((dot(eqRefl, normalize(vec3(0.24, 0.84, 0.48))) - 0.36) * 3.3, 2.0));
        float eqFlankSoft = exp(-pow((dot(eqRefl, normalize(vec3(-0.78, 0.34, 0.52))) - 0.18) * 2.6, 2.0));
        float eqSideKey = clamp(dot(geometryNormal, normalize(vec3(-0.76, 0.42, 0.50))), 0.0, 1.0);
        float eqRimCool = pow(max(0.0, dot(eqRefl, normalize(vec3(-0.84, 0.26, 0.48)))), 5.0);
        float eqRimWarm = pow(max(0.0, dot(eqRefl, normalize(vec3(0.76, -0.14, 0.63)))), 4.8);
        vec3 eqStudio = vec3(0.18, 0.21, 0.26)
          + eqTopSoft * vec3(0.95, 0.98, 1.0)
          + (eqFlankSoft * 0.72 + eqSideKey * 0.34) * mix(vec3(0.68, 0.76, 0.86), eqWarm, 0.28)
          + eqRimCool * eqRim * 0.72
          + eqRimWarm * eqWarm * 0.42;
        float eqSpecGain = eqSurf.z * (0.48 + 0.85 * eqFresnel + eqBevelCatch * eqCraft.x * 0.58);
        reflectedLight.indirectSpecular += material.specularColor * eqSpecGain * eqStudio;
        if (eqCraft.z > 0.001) {
          float eqHot = clamp(eqOverload, 0.0, 1.0) * eqCraft.z;
          float eqCoreGlow = (0.35 + 0.65 * pow(eqNdotV, 1.2)) * eqHot;
          totalEmissiveRadiance += eqThermal * eqCoreGlow;
        }`);
  };
  return material;
}

// Multi-coated optical lens glass with curved Fresnel coating & crisp glare, crystal clear center.
export function coatedOpticGlass(tintA = 0x0c343d, tintB = 0x3ef0dc, opacity = 0.24) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      cA: { value: new THREE.Color(tintA) },
      cB: { value: new THREE.Color(tintB) },
      uOpacity: { value: opacity },
    },
    vertexShader: `varying vec2 vP;
      void main() {
        vP = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 vP;
      uniform vec3 cA, cB;
      uniform float uOpacity;
      void main() {
        float r = length(vP);
        float rim = smoothstep(0.42, 1.02, r);
        float arc = exp(-pow((vP.y + vP.x * 0.55 - 0.36) / 0.13, 2.0)) * (1.0 - smoothstep(0.0, 0.96, r));
        float ghost = exp(-pow((vP.y - vP.x * 0.40 + 0.44) / 0.09, 2.0)) * (1.0 - smoothstep(0.0, 0.85, r)) * 0.38;
        vec3 col = mix(cA, cB, rim * 0.78) + cB * (arc * 0.90 + ghost);
        float a = clamp(uOpacity * (0.28 + 1.15 * rim) + arc * 0.24 + ghost * 0.14, 0.0, 0.72);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
}

// ---------------------------------------------------------------------------
// Structural-Texture Focal Light Shader (ZERO bloated wash/aura).
// Stays razor-crisp and vibrantly bright even at oblique FPS grazing angles.
// Exposes `clock` and `enabled` uniforms for full artGlow compatibility.
// ---------------------------------------------------------------------------
export function focalLightMaterial(clock, overload, {
  colorA = 0x26d8ff,
  colorB = 0x7ef7ff,
  colorCore = 0xf4ffff,
  mode = 0,
  segments = 6,
  speed = 1.6,
  intensity = 1.85,
  idleFloor = 0.88,
  additive = false,
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      clock,
      uOverload: overload,
      enabled: { value: 1 },
      cA: { value: new THREE.Color(colorA) },
      cB: { value: new THREE.Color(colorB) },
      cCore: { value: new THREE.Color(colorCore) },
      uMode: { value: mode },
      uSegments: { value: segments },
      uSpeed: { value: speed },
      uIntensity: { value: intensity },
      uIdleFloor: { value: idleFloor },
    },
    transparent: additive || mode === 3,
    depthWrite: !additive && mode !== 3,
    toneMapped: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; varying vec3 vNrm, vView;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNrm = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vNrm, vView;
      uniform float clock, uOverload, enabled, uMode, uSegments, uSpeed, uIntensity, uIdleFloor;
      uniform vec3 cA, cB, cCore;
      void main() {
        if (enabled < 0.5) discard;
        float ov = clamp(uOverload, 0.0, 1.0);
        float facing = abs(dot(normalize(vNrm), normalize(vView)));
        float angleLift = 0.84 + 0.16 * facing;
        float u = vUv.x;
        float v = vUv.y;

        if (uMode > 3.5) {
          float distV = abs(v * 2.0 - 1.0);
          float core = exp(-distV * distV * 5.2);
          float shimmer = 0.90 + 0.10 * sin(u * 14.0 - clock * uSpeed * 1.4);
          float surge = exp(-pow(fract(u * 1.15 - clock * 0.45 * uSpeed * (1.0 + ov * 1.4)) - 0.25, 2.0) * 18.0);
          vec3 col = mix(cA, cB, clamp(0.45 + 0.40 * core + 0.25 * surge, 0.0, 1.0));
          col = mix(col, cCore, clamp(pow(core, 1.7) * (0.58 + 0.34 * surge + 0.35 * ov), 0.0, 1.0));
          float gain = uIntensity * (uIdleFloor + 0.28 * surge + 0.48 * ov) * shimmer * angleLift;
          gl_FragColor = vec4(col * gain, 1.0);
          #include <colorspace_fragment>
          return;
        }

        if (uMode > 2.5) {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float core = exp(-r * r * 10.0);
          float halo = (1.0 - smoothstep(0.18, 1.0, r)) * 0.52;
          float pulse = 0.92 + 0.08 * sin(clock * uSpeed) + ov * 0.45;
          vec3 col = mix(cA, cCore, clamp(core * 1.2, 0.0, 1.0));
          float alpha = clamp((core + halo) * pulse, 0.0, 0.98);
          gl_FragColor = vec4(col * uIntensity * pulse, alpha);
          #include <colorspace_fragment>
          return;
        }

        if (uMode > 1.5) {
          float distV = abs(v * 2.0 - 1.0);
          float center = exp(-distV * distV * 4.5);
          float p1 = fract(u * 1.35 - clock * 0.48 * uSpeed * (1.0 + ov * 1.6));
          float pulseWave = exp(-pow((p1 - 0.22) * 11.0, 2.0));
          float ripple = 0.5 + 0.5 * sin(u * 16.0 - clock * uSpeed * 1.8);
          float heat = clamp(uIdleFloor + 0.34 * pulseWave + 0.14 * ripple + ov * 0.62, 0.0, 1.75);
          vec3 col = mix(cA, cB, clamp(center * 0.78 + pulseWave * 0.35 + ov * 0.3, 0.0, 1.0));
          col = mix(col, cCore, clamp(pow(center, 1.8) * (0.48 + 0.40 * pulseWave + 0.45 * ov), 0.0, 1.0));
          gl_FragColor = vec4(col * uIntensity * heat * angleLift * (0.58 + 0.42 * center), 1.0);
          #include <colorspace_fragment>
          return;
        }

        if (uMode > 0.5) {
          float idx = floor(u * uSegments);
          float cell = fract(u * uSegments);
          float barX = smoothstep(0.06, 0.15, cell) * (1.0 - smoothstep(0.85, 0.94, cell));
          float barY = smoothstep(0.08, 0.20, v) * (1.0 - smoothstep(0.80, 0.92, v));
          float mask = barX * barY;
          float sweep = exp(-pow(fract(idx / max(1.0, uSegments) - clock * 0.30 * uSpeed) - 0.15, 2.0) * 14.0);
          float lit = (uIdleFloor + 0.34 * sweep + ov * 0.55) * mask;
          vec3 segCol = mix(cA, cB, idx / max(1.0, uSegments - 1.0));
          vec3 hotCol = mix(segCol, cCore, clamp(0.32 + sweep * 0.52 + ov * 0.42, 0.0, 1.0));
          vec3 col = mix(vec3(0.025, 0.035, 0.045), hotCol * uIntensity * lit * angleLift, mask);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          return;
        }

        float distV = abs(v * 2.0 - 1.0);
        float spine = exp(-distV * distV * 7.5);
        float shoulder = 1.0 - smoothstep(0.35, 1.0, distV);
        float p1 = fract(u * 1.25 - clock * 0.46 * uSpeed * (1.0 + ov * 1.45));
        float bead1 = exp(-pow((p1 - 0.18) * 16.0, 2.0));
        float tail1 = exp(-pow((p1 - 0.32) * 6.5, 2.0)) * smoothstep(0.08, 0.22, p1) * 0.52;
        float p2 = fract(u * 2.1 - clock * 0.72 * uSpeed + 0.55);
        float bead2 = exp(-pow((p2 - 0.16) * 20.0, 2.0)) * 0.65;
        float pulse = bead1 * 1.15 + tail1 + bead2 + ov * 0.75;
        vec3 baseCol = mix(cA, cB, smoothstep(0.10, 0.90, fract(u * 0.85)));
        vec3 col = mix(baseCol, cCore, clamp(spine * (0.55 + 0.45 * clamp(pulse, 0.0, 1.0)), 0.0, 1.0));
        float gain = uIntensity * (uIdleFloor + 0.42 * pulse) * angleLift * (0.42 * shoulder + 0.72 * spine);
        gl_FragColor = vec4(col * gain, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// Recessed micro-telemetry screen seated cleanly inside a machined metal bezel.
export function recessedDisplayMaterial(clock, overload, color, accent = 0xffffff, mode = 0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      clock,
      uOverload: overload,
      enabled: { value: 1 },
      cMain: { value: new THREE.Color(color) },
      cAccent: { value: new THREE.Color(accent) },
      uMode: { value: mode },
    },
    toneMapped: false,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      uniform float clock, uOverload, enabled, uMode;
      uniform vec3 cMain, cAccent;
      void main() {
        if (enabled < 0.5) discard;
        vec2 u = vUv;
        float ov = clamp(uOverload, 0.0, 1.0);
        vec3 bg = vec3(0.018, 0.028, 0.036);
        float frame = step(0.90, max(abs(u.x * 2.0 - 1.0), abs(u.y * 2.0 - 1.0)));
        float scan = 0.88 + 0.12 * sin(u.y * 44.0 - clock * 5.0);
        float lit = 0.0;
        if (uMode < 0.5) {
          float seg = fract(u.x * 8.0);
          float bar = step(0.22, seg) * step(0.28, u.y) * step(u.y, 0.72) * step(0.10, u.x) * step(u.x, 0.90);
          float pulse = 0.76 + 0.24 * sin(clock * 2.6 - floor(u.x * 8.0) * 0.65);
          lit = bar * pulse;
        } else {
          float seg = fract(u.y * 6.0);
          float bar = step(0.26, seg) * step(0.18, u.x) * step(u.x, 0.82) * step(0.10, u.y) * step(u.y, 0.90);
          float pulse = 0.78 + 0.22 * sin(clock * 3.0 + floor(u.y * 6.0) * 0.7);
          lit = bar * pulse;
        }
        vec3 fg = mix(cMain, cAccent, clamp(ov * 0.65 + frame * 0.25, 0.0, 1.0));
        vec3 col = bg + fg * ((lit * 1.15 + frame * 0.35) * scan * (0.95 + ov * 0.45));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// High-density milled Picatinny rail with recessed center longitudinal channel + chamfered lugs.
export function addCncRail(parent, baseMat, toothMat, grooveMat, {
  y = 0.075,
  zStart = 0.18,
  zEnd = -0.74,
  slots = 24,
  width = 0.046,
} = {}) {
  const len = Math.abs(zStart - zEnd);
  const zMid = (zStart + zEnd) * 0.5;
  cncBox(parent, baseMat, width, 0.012, len, 0, y, zMid, 0.002);
  cncBox(parent, grooveMat, width * 0.34, 0.005, len - 0.012, 0, y + 0.0055, zMid, 0.0008);
  const step = len / Math.max(1, slots);
  for (let i = 0; i < slots; i++) {
    const z = zStart - (i + 0.5) * step;
    for (const s of [-1, 1]) {
      cncBox(parent, toothMat, width * 0.34, 0.0065, step * 0.46, s * width * 0.34, y + 0.0072, z, 0.0012);
    }
  }
}

export function addHexBolt(parent, metalMat, darkMat, x, y, z, side = 1, radius = 0.0044) {
  const head = mesh(parent, new THREE.CylinderGeometry(radius, radius * 1.08, 0.0036, 6), metalMat, x, y, z);
  head.rotation.z = Math.PI * 0.5;
  const hole = mesh(parent, new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.0018, 6), darkMat, x + side * 0.0014, y, z);
  hole.rotation.z = Math.PI * 0.5;
}

export function addCncPocket(parent, rimMat, bedMat, x, y, z, h, len, side = 1, rotX = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.x = rotX;
  cncBox(g, rimMat, 0.0045, h, len, 0, 0, 0, 0.0015);
  cncBox(g, bedMat, 0.0035, h * 0.68, len - h * 0.34, side * 0.0012, 0, 0, 0.0008);
  parent.add(g);
  return g;
}

// Recessed panel-texture light inlay along 2D [z, y] contour on flank x (sharp & bright, zero blurry halo bloat).
export function addGrooveLightInlay(parent, grooveMat, lightMat, x, pathPoints, width = 0.0042) {
  const buildStrip = (mat, offsetX, stripW, order) => {
    const pos = [];
    const uvs = [];
    const idx = [];
    let accum = 0;
    for (let i = 0; i < pathPoints.length; i++) {
      const [z, y] = pathPoints[i];
      if (i > 0) accum += Math.hypot(z - pathPoints[i - 1][0], y - pathPoints[i - 1][1]);
      const prev = pathPoints[Math.max(0, i - 1)];
      const next = pathPoints[Math.min(pathPoints.length - 1, i + 1)];
      const dz = next[0] - prev[0];
      const dy = next[1] - prev[1];
      const len = Math.max(1e-4, Math.hypot(dz, dy));
      const nz = -dy / len;
      const ny = dz / len;
      const hw = stripW * 0.5;
      pos.push(offsetX, y - ny * hw, z - nz * hw, offsetX, y + ny * hw, z + nz * hw);
      uvs.push(accum * 1.8, 0, accum * 1.8, 1);
      if (i > 0) {
        const a = i * 2;
        idx.push(a - 2, a - 1, a, a, a - 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const strip = new THREE.Mesh(geo, mat);
    strip.renderOrder = order;
    parent.add(strip);
    return strip;
  };
  const sign = x >= 0 ? 1 : -1;
  buildStrip(grooveMat, x, width * 1.75, 2);
  buildStrip(lightMat, x + sign * 0.0009, width, 5);
}

// Upgraded gunsmith receiver controls preserving exact ChargingHandle & boltSlapTarget.
export function addRefinedReceiverControls(body, {
  darkMetal,
  titanium,
  accentMat,
  grooveMat,
  boltGlowMat = null,
  zShift = 0,
  halfW = 0.044,
  isBullpup = false,
}) {
  const portZ = isBullpup ? 0.14 : -0.07 + zShift;
  cncBox(body, grooveMat, 0.011, 0.030, 0.100, halfW - 0.001, 0.026, portZ, 0.0018);
  cncBox(body, titanium, 0.008, 0.021, 0.076, halfW + 0.0015, 0.026, portZ + 0.005, 0.0015);
  for (let i = 0; i < 3; i++) {
    cncBox(body, darkMetal, 0.004, 0.0042, 0.056, halfW + 0.0045, 0.020 + i * 0.006, portZ + 0.004, 0.0006);
  }
  if (boltGlowMat) {
    const slit = mesh(body, new THREE.PlaneGeometry(0.042, 0.0032), boltGlowMat, halfW + 0.0062, 0.035, portZ + 0.004);
    slit.rotation.y = Math.PI * 0.5;
    slit.renderOrder = 4;
  }
  const defl = cncBox(body, darkMetal, 0.016, 0.026, 0.022, halfW + 0.005, 0.025, portZ + 0.062, 0.003);
  defl.rotation.y = -0.28;
  cncBox(body, darkMetal, 0.008, 0.005, 0.098, halfW + 0.003, 0.010, portZ, 0.001);

  const chZ = isBullpup ? -0.26 : -0.14 + zShift;
  cncBox(body, grooveMat, 0.007, 0.015, 0.096, -halfW - 0.0005, 0.036, chZ - 0.01, 0.0012);
  cncBox(body, titanium, 0.004, 0.0035, 0.098, -halfW - 0.002, 0.044, chZ - 0.01, 0.0008);
  const chargingHandle = new THREE.Group();
  chargingHandle.name = 'ChargingHandle';
  body.add(chargingHandle);
  cncBox(chargingHandle, titanium, 0.022, 0.011, 0.014, -halfW - 0.011, 0.036, chZ - 0.028, 0.002);
  cncBox(chargingHandle, accentMat, 0.006, 0.014, 0.016, -halfW - 0.022, 0.036, chZ - 0.028, 0.0015);
  cncBox(chargingHandle, darkMetal, 0.003, 0.0085, 0.008, -halfW - 0.0245, 0.036, chZ - 0.028, 0.0008);

  for (const s of [-1, 1]) {
    for (const pz of [0.15 + zShift, -0.14 + zShift]) {
      addHexBolt(body, titanium, grooveMat, s * (halfW - 0.0005), -0.036, pz, s, 0.0056);
    }
    if (!isBullpup) {
      cncBox(body, darkMetal, 0.006, 0.020, 0.032, s * (halfW + 0.0005), -0.056, -0.155, 0.0015);
      cncBox(body, titanium, 0.006, 0.013, 0.022, s * (halfW + 0.003), -0.056, -0.155, 0.0012);
    }
  }
  if (!isBullpup) {
    cncBox(body, titanium, 0.006, 0.028, 0.014, -halfW - 0.0025, -0.020, -0.135, 0.0015);
    cncBox(body, accentMat, 0.005, 0.009, 0.016, -halfW - 0.004, -0.008, -0.135, 0.001);
  }

  return {
    chargingHandle,
    boltSlapTarget: new THREE.Vector3(-halfW - 0.038, 0.036, chZ - 0.024),
  };
}

// Upgraded PistolGrip + Trigger preserving exact PistolGrip silhouette, TriggerFace & rightSocket.
export function addRefinedPistolGrip(body, gripMat, guardMat, triggerMat, {
  zShift = 0,
  topY = -0.084,
  metalMat = null,
  accentMat = null,
  selectorPipMat = null,
} = {}) {
  const p = (z, y) => [-(z + zShift), y];
  const grip = profile(body, gripMat, [
    p(0.162, topY),
    p(0.102, topY - 0.002),
    p(0.096, -0.165),
    p(0.130, -0.278),
    p(0.186, -0.268),
    p(0.158, -0.160),
  ], 0.040, 0, 0, 0, 0.006);
  grip.name = 'PistolGrip';

  const capMat = metalMat || guardMat;
  for (const s of [-1, 1]) {
    const pad = profile(body, guardMat, [
      p(0.148, -0.112),
      p(0.114, -0.118),
      p(0.132, -0.244),
      p(0.168, -0.238),
    ], 0.004, s * 0.020, 0, 0, 0.0015);
    pad.name = 'PistolGripPanel';
    const selPivot = mesh(body, new THREE.CylinderGeometry(0.0072, 0.0072, 0.006, 12), capMat, s * 0.041, -0.056, 0.115 + zShift);
    selPivot.rotation.z = Math.PI * 0.5;
    const selLever = cncBox(body, accentMat || triggerMat, 0.006, 0.0065, 0.024, s * 0.0435, -0.054, 0.104 + zShift, 0.0012);
    selLever.rotation.x = 0.25;
    if (selectorPipMat && s === -1) {
      const pip = mesh(body, new THREE.PlaneGeometry(0.0055, 0.0055), selectorPipMat, -0.045, -0.042, 0.104 + zShift);
      pip.rotation.y = -Math.PI * 0.5;
      pip.renderOrder = 5;
    }
  }
  cncBox(body, capMat, 0.045, 0.013, 0.062, 0, -0.273, 0.156 + zShift, 0.002).rotation.x = -0.14;
  if (accentMat) {
    cncBox(body, accentMat, 0.047, 0.004, 0.054, 0, -0.266, 0.155 + zShift, 0.001).rotation.x = -0.14;
  }

  const guard = profile(body, guardMat, [
    p(0.102, -0.154),
    p(0.026, -0.154),
    p(0.016, topY - 0.002),
    p(0.028, topY - 0.002),
    p(0.036, -0.142),
    p(0.100, -0.142),
  ], 0.018, 0, 0, 0, 0.0025);
  guard.name = 'PistolGripGuard';

  const trigger = profile(body, triggerMat, [
    p(0.068, topY - 0.002),
    p(0.056, topY - 0.002),
    p(0.062, -0.128),
    p(0.072, -0.144),
    p(0.080, -0.140),
    p(0.071, -0.124),
  ], 0.009, 0, 0, 0, 0.0015);
  trigger.name = 'Trigger';

  const triggerPos = new THREE.Vector3(0, -0.128, 0.062 + zShift);
  const triggerFace = new THREE.Object3D();
  triggerFace.name = 'TriggerFace';
  triggerFace.position.copy(triggerPos);
  body.add(triggerFace);

  return {
    beavertail: new THREE.Vector3(0, -0.126, 0.160 + zShift),
    palmTarget: new THREE.Vector3(0.020, -0.174, 0.148 + zShift),
    trigger: triggerPos,
    gripAxis: new THREE.Vector3(0, -0.96, 0.28).normalize(),
    gripWidth: 0.042,
    gripDepth: 0.056,
    shoulderHint: new THREE.Vector3(0.24, -0.36, 0.56 + zShift * 0.5),
  };
}

// Upgraded Hero Magazine preserving exact MagCoreBody & <2mm reload palmContact.
export function addRefinedHeroMagazine(cell, style, mats, {
  pipMat = null,
  windowRimGlowMat = null,
  luminousCoreMat = null,
} = {}) {
  const { bodyMat, ribMat, trimMat, rubberMat, glassMat, grooveMat, brassMat, copperMat, accentMat } = mats;
  const isBullpup = style === 'shadow';

  const magPts = isBullpup
    ? [[-0.058, 0.030], [0.058, 0.030], [0.064, -0.098], [0.076, -0.212], [0.052, -0.236], [-0.044, -0.236], [-0.062, -0.180], [-0.064, -0.080]]
    : [[-0.062, 0.030], [0.060, 0.030], [0.068, -0.095], [0.096, -0.210], [0.076, -0.242], [-0.032, -0.248], [-0.064, -0.194], [-0.072, -0.078]];
  const magCore = profile(cell, bodyMat, magPts, 0.070, 0, 0, 0, 0.005);
  magCore.name = 'MagCoreBody';

  const frontSpinePts = isBullpup
    ? [[0.048, 0.022], [0.062, 0.022], [0.070, -0.098], [0.082, -0.208], [0.066, -0.212], [0.054, -0.100]]
    : [[0.048, 0.022], [0.064, 0.022], [0.075, -0.095], [0.104, -0.206], [0.088, -0.210], [0.060, -0.098]];
  profile(cell, ribMat, frontSpinePts, 0.048, 0, 0, 0, 0.003);

  const tiltWin = isBullpup ? 0.08 : 0.24;
  for (let i = 0; i < 4; i++) {
    const y = -0.052 - i * 0.042;
    const zShift = isBullpup ? -0.004 * i : -0.012 * i;
    const rBar = cncBox(cell, ribMat, 0.074, 0.008, 0.112, 0, y, zShift, 0.0018);
    rBar.rotation.x = tiltWin;
  }

  for (const s of [-1, 1]) {
    const wz = isBullpup ? -0.006 : -0.020;
    const frame = cncBox(cell, trimMat, 0.0085, 0.150, 0.056, s * 0.0345, -0.122, wz, 0.002);
    frame.rotation.x = tiltWin;
    const cavity = cncBox(cell, grooveMat, 0.006, 0.132, 0.040, s * 0.0365, -0.122, wz, 0.0008);
    cavity.rotation.x = tiltWin;

    addHexBolt(cell, trimMat, grooveMat, s * 0.0385, -0.056, wz + (isBullpup ? 0.014 : 0.018), s, 0.0028);
    addHexBolt(cell, trimMat, grooveMat, s * 0.0385, -0.188, wz - (isBullpup ? 0.014 : 0.024), s, 0.0028);

    const roundCount = 7;
    for (let k = 0; k < roundCount; k++) {
      const f = k / (roundCount - 1);
      const ry = -0.068 - f * 0.104;
      const rz = (isBullpup ? -0.002 : -0.006) - f * (isBullpup ? 0.010 : 0.030);
      if (style === 'tactical') {
        const casing = mesh(cell, new THREE.CylinderGeometry(0.0054, 0.0056, 0.024, 10), brassMat, s * 0.0385, ry, rz + 0.005);
        casing.rotation.x = Math.PI * 0.5;
        const bullet = mesh(cell, new THREE.ConeGeometry(0.0048, 0.015, 10), copperMat, s * 0.0385, ry, rz - 0.013);
        bullet.rotation.x = -Math.PI * 0.5;
      } else if (style === 'luminous') {
        const bar = cncBox(cell, luminousCoreMat, 0.006, 0.0102, 0.034, s * 0.0390, ry, rz, 0.0012);
        bar.rotation.x = tiltWin;
        bar.renderOrder = 5;
        const spacer = cncBox(cell, trimMat, 0.0045, 0.0024, 0.036, s * 0.0382, ry - 0.0075, rz - 0.002, 0.0005);
        spacer.rotation.x = tiltWin;
      } else {
        const slug = mesh(cell, new THREE.CylinderGeometry(0.0050, 0.0052, 0.022, 10), brassMat, s * 0.0385, ry, rz + 0.005);
        slug.rotation.x = Math.PI * 0.5;
        const tip = mesh(cell, new THREE.ConeGeometry(0.0048, 0.014, 10), luminousCoreMat || copperMat, s * 0.0390, ry, rz - 0.012);
        tip.rotation.x = -Math.PI * 0.5;
        tip.renderOrder = 5;
      }
    }

    const glass = cncBox(cell, glassMat, 0.0016, 0.132, 0.040, s * 0.0414, -0.122, wz, 0.0003);
    glass.rotation.x = tiltWin;
    glass.renderOrder = 4;

    for (let t = 0; t < 3; t++) {
      const ty = -0.082 - t * 0.040;
      const tz = (isBullpup ? 0.026 : 0.016) - t * (isBullpup ? 0.004 : 0.010);
      cncBox(cell, accentMat || trimMat, 0.0032, 0.0032, 0.012, s * 0.0378, ty, tz, 0.0005);
    }

    if (windowRimGlowMat) {
      const strip = mesh(cell, new THREE.PlaneGeometry(0.0032, 0.122), windowRimGlowMat, s * 0.0392, -0.122, wz + 0.027);
      strip.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      strip.rotation.x = tiltWin;
      strip.renderOrder = 5;
    }
  }

  const baseZ = isBullpup ? -0.014 : -0.034;
  const baseY = isBullpup ? -0.240 : -0.248;
  const baseTilt = isBullpup ? 0.08 : 0.24;
  const shoe = cncBox(cell, rubberMat, 0.082, 0.024, 0.134, 0, baseY, baseZ, 0.0035);
  shoe.rotation.x = baseTilt;
  const lockPlate = cncBox(cell, trimMat, 0.086, 0.009, 0.126, 0, baseY + 0.012, baseZ + 0.003, 0.002);
  lockPlate.rotation.x = baseTilt;

  if (style === 'tactical' || style === 'luminous') {
    const loop = mesh(cell, new THREE.TorusGeometry(0.024, 0.0052, 8, 20, Math.PI), style === 'luminous' ? trimMat : rubberMat, 0, baseY - 0.010, baseZ - 0.018);
    loop.rotation.set(Math.PI + baseTilt, Math.PI * 0.5, 0);
    loop.scale.set(1.25, 0.88, 1.0);
  }
  if (pipMat) {
    cncBox(cell, grooveMat, 0.034, 0.008, 0.004, 0, baseY + 0.003, baseZ + 0.067, 0.001);
    const bar = mesh(cell, new THREE.PlaneGeometry(0.028, 0.0045), pipMat, 0, baseY + 0.003, baseZ + 0.0695);
    bar.renderOrder = 5;
  }
}

export function addRefinedCarbineStock(body, {
  bodyMat,
  cheekMat,
  metalMat,
  accentMat,
  rubberMat,
  grooveMat,
  zEnd = 0.54,
}) {
  tube(body, metalMat, 0.021, 0.021, [0, 0.020, 0.20], [0, 0.020, 0.46], 16);
  const castle = mesh(body, new THREE.CylinderGeometry(0.027, 0.028, 0.020, 12), metalMat, 0, 0.020, 0.228);
  castle.rotation.x = Math.PI * 0.5;
  const endPlate = cncBox(body, accentMat || metalMat, 0.056, 0.048, 0.012, 0, 0.012, 0.214, 0.002);
  endPlate.name = 'ReceiverEndplate';

  const stockShape = new THREE.Shape();
  [[-0.28, 0.046], [-0.52, 0.040], [-zEnd, -0.112], [-0.46, -0.112], [-0.30, -0.024]].forEach((pt, i) => (i ? stockShape.lineTo(...pt) : stockShape.moveTo(...pt)));
  stockShape.closePath();
  const stockCut = new THREE.Path();
  [[-0.355, 0.006], [-0.472, 0.006], [-0.472, -0.074]].forEach((pt, i) => (i ? stockCut.lineTo(...pt) : stockCut.moveTo(...pt)));
  stockCut.closePath();
  stockShape.holes.push(stockCut);
  const stockGeo = new THREE.ExtrudeGeometry(stockShape, { depth: 0.046, bevelEnabled: true, bevelSize: 0.0035, bevelThickness: 0.0035, bevelSegments: 2 });
  stockGeo.translate(0, 0, -0.023);
  const stockMesh = mesh(body, stockGeo, bodyMat, 0, 0, 0);
  stockMesh.rotation.y = Math.PI / 2;

  cncBox(body, cheekMat, 0.058, 0.022, 0.165, 0, 0.044, 0.415, 0.0035);
  for (const s of [-1, 1]) {
    cncBox(body, metalMat, 0.006, 0.016, 0.185, s * 0.026, 0.022, 0.41, 0.0015);
    const qd = mesh(body, new THREE.CylinderGeometry(0.010, 0.010, 0.006, 12), metalMat, s * 0.025, -0.068, 0.495);
    qd.rotation.z = Math.PI * 0.5;
    const qdIn = mesh(body, new THREE.CylinderGeometry(0.0055, 0.0055, 0.007, 10), grooveMat, s * 0.0255, -0.068, 0.495);
    qdIn.rotation.z = Math.PI * 0.5;
  }
  cncBox(body, rubberMat, 0.054, 0.148, 0.020, 0, -0.036, zEnd + 0.002, 0.003);
  for (let i = 0; i < 4; i++) {
    cncBox(body, grooveMat, 0.056, 0.005, 0.006, 0, -0.088 + i * 0.034, zEnd + 0.010, 0.0008);
  }
}

export function addRefinedBullpupButtstock(body, { carbon, obsidian, titanium, accentMat, rubber, grooveMat }) {
  profile(body, obsidian, [
    [-0.455, -0.084],
    [-0.445, 0.048],
    [-0.365, 0.066],
    [-0.320, 0.066],
    [-0.320, -0.092],
  ], 0.072, 0, 0, 0, 0.004);
  cncBox(body, titanium, 0.064, 0.014, 0.140, 0, 0.064, 0.355, 0.0025);
  cncBox(body, accentMat, 0.054, 0.005, 0.042, 0, 0.071, 0.355, 0.001);
  cncBox(body, rubber, 0.072, 0.138, 0.022, 0, -0.018, 0.460, 0.004);
  for (let i = 0; i < 4; i++) {
    cncBox(body, grooveMat, 0.074, 0.0055, 0.006, 0, -0.066 + i * 0.032, 0.469, 0.0008);
  }
  for (const s of [-1, 1]) {
    addHexBolt(body, titanium, grooveMat, s * 0.038, 0.026, 0.405, s, 0.0045);
    addHexBolt(body, titanium, grooveMat, s * 0.038, -0.048, 0.405, s, 0.0045);
  }
}

export function addSculptedPeqModule(body, {
  bodyMat,
  metalMat,
  accentMat,
  grooveMat,
  emitterMat,
  x = -0.056,
  y = 0.028,
  z = -0.56,
}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  cncBox(g, bodyMat, 0.026, 0.028, 0.092, 0, 0, 0, 0.003);
  cncBox(g, metalMat, 0.012, 0.022, 0.056, 0.012, 0, 0.004, 0.0018);
  const dial = mesh(g, new THREE.CylinderGeometry(0.0075, 0.0085, 0.006, 10), metalMat, -0.002, 0.016, 0.016);
  dial.name = 'PeqModeDial';
  cncBox(g, accentMat, 0.004, 0.004, 0.018, -0.002, 0.018, -0.018, 0.0008);
  const bezel = mesh(g, new THREE.CylinderGeometry(0.0068, 0.0074, 0.010, 12), metalMat, -0.004, 0.003, -0.048);
  bezel.rotation.x = Math.PI * 0.5;
  const cavity = mesh(g, new THREE.CylinderGeometry(0.0048, 0.0048, 0.004, 12), grooveMat, -0.004, 0.003, -0.052);
  cavity.rotation.x = Math.PI * 0.5;
  const dot = mesh(g, new THREE.PlaneGeometry(0.0085, 0.0085), emitterMat, -0.004, 0.003, -0.0545);
  dot.renderOrder = 6;
  const sideDot = mesh(g, new THREE.PlaneGeometry(0.0052, 0.0052), emitterMat, -0.0138, 0.005, 0.024);
  sideDot.rotation.y = -Math.PI * 0.5;
  sideDot.renderOrder = 6;
  body.add(g);
  return g;
}

export function addRefinedReflexOptic(body, {
  baseMat,
  hoodMat,
  trimMat,
  accentMat,
  grooveMat,
  glassMat,
  holoMat,
  focalPipMat = null,
  sightY = 0.152,
  sightZ = -0.04,
  variant = 'tactical',
}) {
  cncBox(body, baseMat, 0.056, 0.022, 0.118, 0, 0.097, sightZ, 0.0028);
  cncBox(body, trimMat, 0.060, 0.007, 0.088, 0, 0.088, sightZ, 0.0012);
  cncBox(body, accentMat, 0.007, 0.012, 0.036, -0.031, 0.095, sightZ + 0.016, 0.0015);
  const windage = mesh(body, new THREE.CylinderGeometry(0.0095, 0.0095, 0.011, 12), trimMat, 0.031, 0.101, sightZ - 0.008);
  windage.rotation.z = Math.PI * 0.5;
  const windageCap = mesh(body, new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 10), accentMat, 0.037, 0.101, sightZ - 0.008);
  windageCap.rotation.z = Math.PI * 0.5;
  for (let i = 0; i < 2; i++) {
    cncBox(body, grooveMat, 0.005, 0.007, 0.009, -0.029, 0.102, sightZ - 0.020 - i * 0.014, 0.0008);
  }

  const archOut = variant === 'shadow'
    ? [[-0.038, -0.032], [-0.033, 0.024], [-0.016, 0.038], [0.016, 0.038], [0.033, 0.024], [0.038, -0.032]]
    : [[-0.036, -0.032], [-0.033, 0.022], [-0.021, 0.035], [0.021, 0.035], [0.033, 0.022], [0.036, -0.032]];
  const archIn = variant === 'shadow'
    ? [[-0.026, -0.020], [0.026, -0.020], [0.023, 0.016], [0.012, 0.026], [-0.012, 0.026], [-0.023, 0.016]]
    : [[-0.026, -0.021], [0.026, -0.021], [0.024, 0.017], [0.015, 0.025], [-0.015, 0.025], [-0.024, 0.017]];
  const hoodShape = new THREE.Shape();
  archOut.forEach((pt, i) => (i ? hoodShape.lineTo(...pt) : hoodShape.moveTo(...pt)));
  hoodShape.closePath();
  const hoodHole = new THREE.Path();
  archIn.forEach((pt, i) => (i ? hoodHole.lineTo(...pt) : hoodHole.moveTo(...pt)));
  hoodHole.closePath();
  hoodShape.holes.push(hoodHole);
  const depth = variant === 'shadow' ? 0.048 : 0.040;
  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, { depth, bevelEnabled: true, bevelSize: 0.0026, bevelThickness: 0.0026, bevelSegments: 2 });
  hoodGeo.translate(0, 0, -depth * 0.5);
  const hood = mesh(body, hoodGeo, hoodMat, 0, sightY, sightZ);
  hood.rotation.x = -0.05;

  const rimDepth = 0.006;
  const rimGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: rimDepth, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 1 });
  rimGeo.translate(0, 0, -rimDepth * 0.5);
  const rearRim = mesh(body, rimGeo, trimMat, 0, sightY, sightZ + depth * 0.46);
  rearRim.scale.set(0.95, 0.95, 1);
  rearRim.rotation.x = -0.05;

  const lens = mesh(body, new THREE.PlaneGeometry(0.050, 0.044), glassMat, 0, sightY, sightZ - 0.006);
  lens.rotation.x = -0.05;
  lens.renderOrder = 4;
  const reticle = mesh(body, new THREE.PlaneGeometry(0.052, 0.046), holoMat, 0, sightY, sightZ + 0.004);
  reticle.renderOrder = 5;

  if (focalPipMat) {
    for (const s of [-1, 1]) {
      const pip = mesh(body, new THREE.PlaneGeometry(0.0055, 0.0055), focalPipMat, s * 0.025, sightY + 0.020, sightZ + depth * 0.52);
      pip.renderOrder = 6;
    }
  }
}

export { disposeObject3D, holoReticleMaterial };
