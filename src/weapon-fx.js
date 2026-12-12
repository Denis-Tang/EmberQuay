import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// Procedural AAA studio-lit viewmodel surface shader:
// surface 0 = fine pebbled leather / composite grain, 1 = directional brushed metal,
// 2 = fine 2x2 diagonal carbon-fiber twill weave, 3 = tactical ripstop weave,
// 4 = forged Damascus ripple steel, 5 = organic human skin (pores + joint creases + wrap SSS),
// 6 = anatomical layered fingernail (cuticle, lunula, rosy nail bed, creamy free edge),
// 7 = diamond anti-slip rubber grip stippling, 8 = woven athletic grip cloth tape,
// 9 = satin pearl ceramic / micro-matte composite.
export function studioFinish(color, roughness, metalness = 0, {
  surface = 0,
  strength = 0.16,
  bump = 0,
  clearcoat = 0,
  clearcoatRoughness = 0.14,
  reflection = 0.32,
  rimTint = 0x8be9ff,
  warmTint = 0xffcfa0,
  emissive = 0x000000,
  emissiveIntensity = 0,
} = {}) {
  const base = { color, roughness, metalness, emissive, emissiveIntensity };
  const material = clearcoat > 0
    ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat, clearcoatRoughness })
    : new THREE.MeshStandardMaterial(base);

  material.customProgramCacheKey = () => `eq-studio-finish-v2-${clearcoat > 0 ? 'phys' : 'std'}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.eqSurf = { value: new THREE.Vector4(surface, strength, reflection, bump) };
    shader.uniforms.eqRim = { value: new THREE.Color(rimTint) };
    shader.uniforms.eqWarm = { value: new THREE.Color(warmTint) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 eqLocalPos;\nvarying vec3 eqLocalNrm;\nvarying vec2 eqSurfUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\neqLocalPos = position;\neqLocalNrm = normal;\neqSurfUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 eqLocalPos;
        varying vec3 eqLocalNrm;
        varying vec2 eqSurfUv;
        uniform vec4 eqSurf;
        uniform vec3 eqRim;
        uniform vec3 eqWarm;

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

        float eqFineLeather(vec3 p) {
          float n1 = eqValueNoise3(p * 680.0);
          float n2 = eqValueNoise3(p * 1350.0 + 13.7);
          float n3 = eqValueNoise3(p * 260.0 + 4.1);
          float pebble = smoothstep(0.22, 0.78, n1) - 0.5;
          float pore = (n2 - 0.5) * 0.45;
          float supple = (n3 - 0.5) * 0.35;
          float aa = 1.0 - smoothstep(0.45, 1.45, length(fwidth(p) * 680.0));
          return (pebble * 0.65 + pore * 0.35) * aa + supple;
        }

        float eqWeave(vec2 p) {
          vec2 w = cos(p * 6.2831853);
          vec2 fade = 1.0 - smoothstep(vec2(0.22), vec2(0.72), fwidth(p));
          w *= fade;
          return 0.38 * (w.x + w.y) + 0.24 * w.x * w.y;
        }

        vec2 eqCarbonTwill2D(vec2 p) {
          float aa = 1.0 - smoothstep(0.25, 0.85, length(fwidth(p)));
          vec2 cell = floor(p);
          vec2 f = fract(p);
          float diag = mod(cell.x + cell.y, 4.0);
          float isWarp = step(diag, 1.5);
          float tow = isWarp > 0.5
            ? sin(f.x * 3.14159) * (0.86 + 0.14 * sin(f.y * 3.14159))
            : sin(f.y * 3.14159) * (0.86 + 0.14 * sin(f.x * 3.14159));
          float h = (tow - 0.62) * aa;
          float orient = (isWarp * 2.0 - 1.0) * aa;
          return vec2(h, orient);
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
          vec3 ax = abs(n);
          ax = pow(ax, vec3(3.0));
          ax /= max(1e-4, ax.x + ax.y + ax.z);
          float mode = eqSurf.x;

          if (mode > 8.5) {
            float micro = (eqValueNoise3(p * 820.0) - 0.5) * 0.14;
            float aa = 1.0 - smoothstep(0.45, 1.4, length(fwidth(p) * 820.0));
            return vec2(micro * aa, micro * aa * 0.25);
          }
          if (mode > 7.5) {
            vec2 tp = vec2(eqSurfUv.x * 96.0, eqSurfUv.y * 54.0);
            float w = eqWeave(tp);
            float wrapBand = sin(eqSurfUv.y * 18.85 + eqSurfUv.x * 6.283) * 0.22;
            float fuzz = (eqValueNoise3(p * 620.0) - 0.5) * 0.28;
            return vec2(w * 0.30 + wrapBand * 0.18 + fuzz * 0.25, w * 0.35 + wrapBand * 0.45);
          }
          if (mode > 6.5) {
            float g = ax.x * eqDiamondGrip2D(p.yz * 430.0)
                    + ax.y * eqDiamondGrip2D(p.zx * 430.0)
                    + ax.z * eqDiamondGrip2D(p.xy * 430.0);
            float micro = (eqValueNoise3(p * 780.0) - 0.5) * 0.18;
            return vec2(g * 0.36 + micro, g * 0.65 + micro * 0.2);
          }
          if (mode > 5.5) {
            float stria = sin(eqSurfUv.x * 160.0 + eqValueNoise3(p * 320.0) * 1.4) * 0.06;
            float aa = 1.0 - smoothstep(0.45, 1.5, fwidth(eqSurfUv.x * 160.0));
            return vec2(stria * aa, stria * aa * 0.30);
          }
          if (mode > 4.5) {
            float pores = (eqValueNoise3(p * 950.0) - 0.5) * 0.32 + (eqValueNoise3(p * 420.0) - 0.5) * 0.24;
            float poreAa = 1.0 - smoothstep(0.45, 1.35, length(fwidth(p) * 850.0));
            pores *= poreAa;
            float mottle = (eqValueNoise3(p * 115.0 + 7.2) - 0.5) * 0.16;
            float dorsalMask = smoothstep(0.15, 0.78, n.z);
            float c1 = exp(-pow((eqSurfUv.y - 0.07) / 0.016, 2.0));
            float c2 = exp(-pow((eqSurfUv.y - 0.13) / 0.014, 2.0)) * 0.75;
            float c3 = exp(-pow((eqSurfUv.y - 0.90) / 0.016, 2.0)) * 0.68;
            float c4 = exp(-pow((eqSurfUv.y - 0.95) / 0.013, 2.0)) * 0.52;
            float lateralFade = 1.0 - smoothstep(0.45, 0.92, abs(n.x));
            float dorsalCrease = -(c1 + c2 + c3 + c4) * dorsalMask * lateralFade;
            float volarMask = smoothstep(-0.15, -0.72, n.z);
            float volarCrease = -exp(-pow((eqSurfUv.y - 0.08) / 0.018, 2.0)) * volarMask * 0.65;
            float pat = pores * 0.24 + mottle + (dorsalCrease * 0.22 + volarCrease * 0.18);
            float h = pores * 0.28 + dorsalCrease * 0.72 + volarCrease * 0.55;
            return vec2(pat, h);
          }
          if (mode > 3.5) {
            vec3 m = sin(p * 58.0 + sin(p.yzx * 31.0));
            float wave = sin(p.y * 230.0 + 3.4 * sin(p.x * 165.0 + p.z * 90.0) + 1.4 * m.z);
            float fleck = (eqHash3(floor(p * 420.0)) - 0.5) * (1.0 - smoothstep(0.38, 1.15, length(fwidth(p) * 420.0)));
            return vec2(wave * 0.65 + 0.25 * fleck, wave * 0.30);
          }
          if (mode > 2.5) {
            vec3 th = p * vec3(380.0, 440.0, 380.0);
            float w = dot(ax, vec3(eqWeave(th.yz), eqWeave(th.zx), eqWeave(th.xy)));
            vec2 rGrid = abs(fract(p.xy * 115.0 + p.z * 35.0) - 0.5);
            float ripAa = 1.0 - smoothstep(0.25, 0.80, length(fwidth(p.xy * 115.0)));
            float rip = (1.0 - smoothstep(0.04, 0.11, min(rGrid.x, rGrid.y))) * 0.28 * ripAa;
            float macro = (eqValueNoise3(p * 120.0) - 0.5) * 0.20;
            return vec2(w * 0.35 + rip * 0.26 + macro, w * 0.48 + rip * 0.42);
          }
          if (mode > 1.5) {
            vec2 cYZ = eqCarbonTwill2D(p.yz * 520.0);
            vec2 cZX = eqCarbonTwill2D(p.zx * 520.0);
            vec2 cXY = eqCarbonTwill2D(p.xy * 520.0);
            vec2 c = ax.x * cYZ + ax.y * cZX + ax.z * cXY;
            return vec2(c.x * 0.32 + c.y * 0.28, c.x * 0.42);
          }
          if (mode > 0.5) {
            float m = eqValueNoise3(p * 180.0);
            float cut = 920.0 * (p.x * 0.88 + 0.18 * p.y + 0.12 * p.z) + 2.2 * m;
            float cutAa = 1.0 - smoothstep(0.65, 2.1, fwidth(cut));
            float brush = sin(cut) * cutAa;
            float micro = (eqValueNoise3(p * 520.0) - 0.5) * 0.26;
            return vec2(brush * 0.22 + micro * 0.20, brush * 0.24 + micro * 0.12);
          }
          float grain = eqFineLeather(p);
          return vec2(grain * 0.42, grain * 0.52);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 eqEval = eqSurfaceEval();
        float eqPat = eqEval.x * eqSurf.y;
        float eqBumpH = eqEval.y;
        float eqMode = eqSurf.x;
        if (eqMode > 5.5 && eqMode < 6.5) {
          float u = eqSurfUv.x;
          float v = eqSurfUv.y;
          float uCenter = abs(u - 0.5) * 2.0;
          float cuticle = 1.0 - smoothstep(0.0, 0.14, v);
          float lunulaRadius = length(vec2(uCenter * 0.88, (v - 0.04) * 3.5));
          float lunula = (1.0 - smoothstep(0.52, 0.88, lunulaRadius)) * smoothstep(0.03, 0.12, v);
          float freeStart = 0.74 + 0.06 * uCenter * uCenter;
          float freeEdge = smoothstep(freeStart, freeStart + 0.10, v);
          float sideShade = smoothstep(0.70, 1.0, uCenter) * 0.18;
          vec3 bedCol = diffuseColor.rgb * vec3(1.03, 0.84, 0.80);
          vec3 lunulaCol = vec3(0.96, 0.90, 0.86);
          vec3 freeCol = vec3(0.95, 0.92, 0.85);
          vec3 col = mix(bedCol, lunulaCol, lunula * 0.68);
          col = mix(col, freeCol, freeEdge * 0.82);
          col *= (1.0 - cuticle * 0.24 - sideShade);
          diffuseColor.rgb = col * (1.0 + eqPat);
        } else if (eqMode > 4.5 && eqMode < 5.5) {
          float jointFlush = exp(-pow((eqSurfUv.y - 0.10) / 0.14, 2.0)) * 0.42
                           + smoothstep(0.65, 0.98, eqSurfUv.y) * 0.52;
          float dorsal = smoothstep(-0.2, 0.7, eqLocalNrm.z);
          vec3 warmFlush = vec3(1.05, 0.88, 0.83);
          vec3 volarTint = vec3(1.04, 0.97, 0.94);
          diffuseColor.rgb *= mix(volarTint, vec3(1.0), dorsal);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * warmFlush, clamp(jointFlush * 0.45, 0.0, 0.52));
          diffuseColor.rgb *= (1.0 + eqPat);
        } else {
          diffuseColor.rgb *= (1.0 + eqPat);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (eqSurf.x > 4.5 && eqSurf.x < 5.5) {
          roughnessFactor = clamp(roughnessFactor - eqPat * 0.22 + max(0.0, -eqBumpH) * 0.10, 0.38, 0.84);
        } else if (eqSurf.x > 5.5 && eqSurf.x < 6.5) {
          roughnessFactor = clamp(roughnessFactor + smoothstep(0.75, 0.95, eqSurfUv.y) * 0.18, 0.14, 0.48);
        } else {
          roughnessFactor = clamp(roughnessFactor - eqPat * 0.30, 0.10, 0.98);
        }`)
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
            normal = normalize(abs(eqDet) * normal - (eqSurf.w * 0.00055) * eqGrad);
          }
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 eqRefl = reflect(-geometryViewDir, geometryNormal);
        float eqNdotV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
        float eqFresnel = pow(1.0 - eqNdotV, 3.0);
        float eqSoft = (dot(eqRefl, normalize(vec3(0.32, 0.78, 0.54))) - 0.30) * 3.4;
        float eqSpecBand = exp(-eqSoft * eqSoft);
        float eqRimCool = pow(max(0.0, dot(eqRefl, normalize(vec3(-0.84, 0.26, 0.48)))), 6.0);
        float eqRimWarm = pow(max(0.0, dot(eqRefl, normalize(vec3(0.75, -0.18, 0.63)))), 5.0);
        vec3 eqStudio = vec3(0.13, 0.16, 0.21) + eqSpecBand * vec3(0.88, 0.94, 1.0)
          + eqRimCool * eqRim * 0.78 + eqRimWarm * eqWarm * 0.38;
        reflectedLight.indirectSpecular += (material.specularColor * eqSurf.z * (0.40 + 0.85 * eqFresnel)) * eqStudio;
        if (eqSurf.x > 4.5 && eqSurf.x < 5.5) {
          float eqSssRim = pow(1.0 - eqNdotV, 2.1);
          float eqKeyWrap = clamp(dot(geometryNormal, normalize(vec3(-0.45, 0.72, 0.52))) * 0.5 + 0.5, 0.0, 1.0);
          float eqTerminator = exp(-pow((eqKeyWrap - 0.46) * 4.2, 2.0));
          reflectedLight.directDiffuse += diffuseColor.rgb * (vec3(0.36, 0.12, 0.07) * eqTerminator * 0.48 + vec3(0.26, 0.09, 0.055) * eqSssRim * 0.52);
        }`);
  };
  return material;
}

// High-energy glowing filament core (un-tonemapped for vivid sci-fi contrast).
export function glowCoreMaterial(clock, colorInner, colorOuter, speed = 2.4, intensity = 1.65) {
  return new THREE.ShaderMaterial({
    uniforms: {
      clock,
      enabled: { value: 1 },
      cInner: { value: new THREE.Color(colorInner) },
      cOuter: { value: new THREE.Color(colorOuter) },
      speed: { value: speed },
      intensity: { value: intensity },
    },
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `varying vec2 vUv; varying vec3 vNrm, vView;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNrm = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vNrm, vView;
      uniform float clock, enabled, speed, intensity;
      uniform vec3 cInner, cOuter;
      void main() {
        if (enabled < 0.5) discard;
        float facing = abs(dot(normalize(vNrm), normalize(vView)));
        float pulse = 0.82 + 0.18 * sin(clock * speed - vUv.x * 12.0);
        float surge = smoothstep(0.65, 1.0, sin(vUv.x * 9.0 - clock * speed * 1.45) * 0.5 + 0.5);
        vec3 col = mix(cOuter, cInner, clamp(pow(facing, 1.35) + 0.45 * surge, 0.0, 1.0));
        gl_FragColor = vec4(col * intensity * (pulse + 0.42 * surge), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// Soft additive volumetric bloom halo shell around energy cores, rails, and edges.
export function glowAuraMaterial(clock, color, opacity = 0.42, speed = 2.4) {
  return new THREE.ShaderMaterial({
    uniforms: {
      clock,
      enabled: { value: 1 },
      tint: { value: new THREE.Color(color) },
      opacity: { value: opacity },
      speed: { value: speed },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 vNrm, vView; varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNrm = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vNrm, vView; varying vec2 vUv;
      uniform float clock, enabled, opacity, speed;
      uniform vec3 tint;
      void main() {
        if (enabled < 0.5) discard;
        float ndv = abs(dot(normalize(vNrm), normalize(vView)));
        float halo = pow(ndv, 1.85);
        float pulse = 0.85 + 0.15 * sin(clock * speed + vUv.x * 8.0);
        gl_FragColor = vec4(tint * (0.9 + 0.4 * ndv), halo * opacity * pulse);
        #include <colorspace_fragment>
      }`,
  });
}

// Animated swirling plasma chamber shader for translucent high-tech weapon cores.
export function plasmaChamberMaterial(clock, colorInner, colorOuter, speed = 3.2) {
  return new THREE.ShaderMaterial({
    uniforms: {
      clock,
      enabled: { value: 1 },
      cInner: { value: new THREE.Color(colorInner) },
      cOuter: { value: new THREE.Color(colorOuter) },
      speed: { value: speed },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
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
      uniform float clock, enabled, speed;
      uniform vec3 cInner, cOuter;
      void main() {
        if (enabled < 0.5) discard;
        float t = clock * speed;
        float helixA = sin(vUv.y * 18.0 + vUv.x * 12.566 - t * 1.4);
        float helixB = sin(vUv.y * 28.0 - vUv.x * 18.849 + t * 1.9);
        float arc = pow(max(0.0, 0.52 + 0.48 * helixA * helixB), 2.4);
        float core = exp(-7.5 * (vUv.y - 0.5) * (vUv.y - 0.5)) * 0.45 + 0.55;
        float edge = 0.35 + 0.65 * pow(abs(dot(normalize(vNrm), normalize(vView))), 1.1);
        float energy = (0.34 + 1.35 * arc) * core * edge;
        vec3 col = mix(cOuter, cInner, clamp(arc * 1.25, 0.0, 1.0));
        gl_FragColor = vec4(col * (1.1 + 0.8 * arc), clamp(energy, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  });
}

// Projected floating holographic sight reticle (crisp, parallax-aware, zero flat blocks).
export function holoReticleMaterial(clock, color, variant = 'carbine') {
  const mode = variant === 'plasma' ? 1 : variant === 'stealth' ? 2 : variant === 'sniper' ? 3 : 0;
  return new THREE.ShaderMaterial({
    uniforms: {
      clock,
      tint: { value: new THREE.Color(color) },
      mode: { value: mode },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vP;
      void main() {
        vP = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 vP;
      uniform float clock, mode;
      uniform vec3 tint;
      void main() {
        vec2 p = vP;
        float r = length(p);
        float ax = abs(p.x), ay = abs(p.y);
        float scan = 0.88 + 0.12 * sin(p.y * 65.0 - clock * 8.0);
        float alpha = 0.0;
        float dotC = 1.0 - smoothstep(0.03, 0.075, r);
        alpha = max(alpha, dotC * 1.35);

        if (mode < 0.5) {
          // Carbine reflex: crisp inner circle + 4 bracket ticks.
          float ring = exp(-pow((r - 0.36) / 0.032, 2.0)) * smoothstep(0.10, 0.17, min(ax, ay));
          float ticks = (exp(-pow(ax / 0.024, 2.0)) * smoothstep(0.16, 0.22, ay) * (1.0 - smoothstep(0.46, 0.54, ay)))
                      + (exp(-pow(ay / 0.024, 2.0)) * smoothstep(0.16, 0.22, ax) * (1.0 - smoothstep(0.46, 0.54, ax)));
          alpha = max(alpha, max(ring * 0.9, ticks * 0.85));
        } else if (mode < 1.5) {
          // Plasma floating optic: double segmented rings + outer wings.
          float r1 = exp(-pow((r - 0.34) / 0.03, 2.0));
          float r2 = exp(-pow((r - 0.66) / 0.034, 2.0)) * smoothstep(0.18, 0.28, ax);
          float crossL = (exp(-pow(ax / 0.02, 2.0)) * smoothstep(0.14, 0.19, ay) * (1.0 - smoothstep(0.76, 0.85, ay)))
                       + (exp(-pow(ay / 0.02, 2.0)) * smoothstep(0.14, 0.19, ax) * (1.0 - smoothstep(0.76, 0.85, ax)));
          float glowBg = (1.0 - smoothstep(0.0, 0.92, r)) * 0.14;
          alpha = max(alpha, max(max(r1, r2), crossL * 0.85)) + glowBg;
        } else if (mode < 2.5) {
          // Stealth crimson prism: rotated diamond + horizontal range ticks.
          float d = ax + ay;
          float diamond = exp(-pow((d - 0.44) / 0.035, 2.0));
          float hline = exp(-pow(ay / 0.022, 2.0)) * smoothstep(0.12, 0.16, ax) * (1.0 - smoothstep(0.68, 0.78, ax));
          float vline = exp(-pow(ax / 0.022, 2.0)) * smoothstep(0.12, 0.16, ay) * (1.0 - smoothstep(0.60, 0.70, ay));
          alpha = max(alpha, max(diamond * 0.95, max(hline, vline) * 0.8));
        } else {
          // Sniper floating prism: precision outer ring + fine mildot crosshair.
          float ring = exp(-pow((r - 0.62) / 0.028, 2.0));
          float inner = exp(-pow((r - 0.24) / 0.024, 2.0)) * 0.7;
          float crossH = exp(-pow(ay / 0.018, 2.0)) * (1.0 - smoothstep(0.76, 0.86, ax)) * smoothstep(0.08, 0.12, ax);
          float crossV = exp(-pow(ax / 0.018, 2.0)) * (1.0 - smoothstep(0.76, 0.86, ay)) * smoothstep(0.08, 0.12, ay);
          float glowBg = (1.0 - smoothstep(0.0, 0.88, r)) * 0.16;
          alpha = max(alpha, max(max(ring, inner), max(crossH, crossV))) + glowBg;
        }
        float vig = 1.0 - smoothstep(0.84, 1.0, max(ax, ay));
        vec3 col = mix(tint, vec3(1.0), clamp(dotC * 0.75, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.35 * scan, clamp(alpha * vig, 0.0, 0.96));
        #include <colorspace_fragment>
      }`,
  });
}

// Diegetic holographic HUD / ammo bar / wrist telemetry panel shader.
export function holoPanelMaterial(clock, color, mode = 0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      clock,
      tint: { value: new THREE.Color(color) },
      mode: { value: mode },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 vUv;
      uniform float clock, mode;
      uniform vec3 tint;
      void main() {
        vec2 u = vUv;
        float border = step(0.93, max(abs(u.x * 2.0 - 1.0), abs(u.y * 2.0 - 1.0)));
        float scan = 0.82 + 0.18 * sin(u.y * 52.0 - clock * 6.0);
        float pattern = 0.16;
        if (mode < 0.5) {
          // Segmented vertical ammo/charge bars.
          float cell = fract(u.y * 7.0);
          float bar = step(0.24, cell) * step(0.14, u.x) * step(u.x, 0.86);
          float wave = 0.75 + 0.25 * sin(clock * 3.0 + floor(u.y * 7.0) * 0.7);
          pattern += bar * 0.78 * wave;
        } else if (mode < 1.5) {
          // Left wrist telemetry radar + waveform bars.
          vec2 c = (u - vec2(0.28, 0.56)) * vec2(1.4, 1.0);
          float rad = length(c);
          float circle = exp(-pow((rad - 0.24) / 0.025, 2.0)) + exp(-pow((rad - 0.12) / 0.022, 2.0)) * 0.65;
          float waveH = 0.25 + 0.22 * sin(u.x * 24.0 - clock * 4.5) * sin(u.x * 9.0 + clock * 1.8);
          float eq = step(0.55, u.x) * step(u.x, 0.92) * step(0.18, u.y) * step(u.y, 0.18 + abs(waveH));
          float strip = step(0.08, u.y) * step(u.y, 0.14) * step(0.10, u.x) * step(u.x, 0.88);
          pattern += circle * 0.9 + eq * 0.68 + strip * 0.55;
        } else {
          // Digital waveform readout (sniper side holo display).
          float colIdx = floor(u.x * 12.0);
          float barH = 0.22 + 0.52 * fract(sin(colIdx * 12.9898 + floor(clock * 2.0) * 0.15) * 43758.5453);
          float bar = step(0.22, fract(u.x * 12.0)) * step(0.14, u.y) * step(u.y, 0.14 + barH);
          pattern += bar * 0.72;
        }
        float alpha = clamp((pattern + border * 0.62) * scan, 0.0, 0.92);
        gl_FragColor = vec4(tint * (1.05 + 0.45 * border), alpha);
        #include <colorspace_fragment>
      }`,
  });
}

// Dynamic 3D sweeping blade ribbon trail for butterfly knife flips, spins, slashes, and stabs.
export function createBladeTrail(colorCore = 0xdffbff, colorAura = 0x35dfff, segments = 22) {
  const positions = new Float32Array(segments * 2 * 3);
  const uvs = new Float32Array(segments * 2 * 2);
  const alphas = new Float32Array(segments * 2);
  const indices = [];
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    uvs[i * 4 + 0] = t; uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = t; uvs[i * 4 + 3] = 1;
    if (i < segments - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aEnergy', new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      cCore: { value: new THREE.Color(colorCore) },
      cAura: { value: new THREE.Color(colorAura) },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `attribute float aEnergy; varying vec2 vUv; varying float vEnergy;
      void main() {
        vUv = uv;
        vEnergy = aEnergy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 vUv; varying float vEnergy;
      uniform vec3 cCore, cAura;
      void main() {
        float fadeTail = pow(1.0 - vUv.x, 1.65);
        float edgeHot = pow(vUv.y, 2.4);
        float widthMask = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.95, 1.0, vUv.y) * 0.25);
        vec3 col = mix(cAura, cCore, edgeHot);
        float alpha = fadeTail * widthMask * vEnergy;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * (0.95 + 0.75 * edgeHot), clamp(alpha, 0.0, 0.92));
        #include <colorspace_fragment>
      }`,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.name = 'BladeTrail';

  const tipHistory = Array.from({ length: segments }, () => new THREE.Vector3());
  const heelHistory = Array.from({ length: segments }, () => new THREE.Vector3());
  const energyHistory = new Float32Array(segments);
  let initialized = false;

  function reset(tip, heel) {
    for (let i = 0; i < segments; i++) {
      if (tip) tipHistory[i].copy(tip);
      if (heel) heelHistory[i].copy(heel);
      energyHistory[i] = 0;
    }
    initialized = Boolean(tip && heel);
    sync();
  }

  function sync() {
    let peak = 0;
    for (let i = 0; i < segments; i++) {
      const idx = i * 6;
      const h = heelHistory[i], t = tipHistory[i];
      positions[idx + 0] = h.x; positions[idx + 1] = h.y; positions[idx + 2] = h.z;
      positions[idx + 3] = t.x; positions[idx + 4] = t.y; positions[idx + 5] = t.z;
      const e = energyHistory[i];
      alphas[i * 2 + 0] = e;
      alphas[i * 2 + 1] = e;
      if (e > peak) peak = e;
    }
    mesh.visible = peak > 0.006;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aEnergy.needsUpdate = true;
  }

  function push(tip, heel, energy) {
    if (!initialized) {
      reset(tip, heel);
    }
    for (let i = segments - 1; i > 0; i--) {
      tipHistory[i].copy(tipHistory[i - 1]);
      heelHistory[i].copy(heelHistory[i - 1]);
      energyHistory[i] = energyHistory[i - 1] * 0.87;
    }
    tipHistory[0].copy(tip);
    heelHistory[0].copy(heel);
    energyHistory[0] = Math.max(0, Math.min(1, energy));
    sync();
  }

  function setColors(coreHex, auraHex) {
    material.uniforms.cCore.value.set(coreHex);
    material.uniforms.cAura.value.set(auraHex);
  }

  return { mesh, push, reset, setColors };
}

export function plateGeometry(points, depth, bevel = 0.005, curveSegments = 4) {
  const shape = new THREE.Shape();
  points.forEach((pt, i) => {
    if (i === 0) shape.moveTo(pt[0], pt[1]);
    else if (pt.length === 4) shape.quadraticCurveTo(pt[0], pt[1], pt[2], pt[3]);
    else shape.lineTo(pt[0], pt[1]);
  });
  shape.closePath();
  const safeBevel = Math.min(bevel, Math.max(0, depth * 0.44));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0005, depth - 2 * safeBevel),
    bevelEnabled: safeBevel > 0,
    bevelSize: safeBevel,
    bevelThickness: safeBevel,
    bevelSegments: 2,
    steps: 1,
    curveSegments,
  });
  geo.translate(0, 0, safeBevel - depth * 0.5);
  return geo;
}

// Loft an ordered array of closed 3D rings (each ring having the same vertex count).
export function loftRings(rings, { capStart = true, capEnd = true } = {}) {
  const n = rings[0].length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const v = r / Math.max(1, rings.length - 1);
    for (let i = 0; i <= n; i++) {
      const p = rings[r][i % n];
      positions.push(p[0], p[1], p[2]);
      uvs.push(i / n, v);
    }
  }
  const stride = n + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * stride + i;
      const b = a + stride;
      indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  if (capStart) {
    const cIdx = positions.length / 3;
    const avg = [0, 0, 0];
    for (const p of rings[0]) { avg[0] += p[0]; avg[1] += p[1]; avg[2] += p[2]; }
    positions.push(avg[0] / n, avg[1] / n, avg[2] / n);
    uvs.push(0.5, 0);
    for (let i = 0; i < n; i++) indices.push(cIdx, i + 1, i);
  }
  if (capEnd) {
    const cIdx = positions.length / 3;
    const last = rings.length - 1;
    const base = last * stride;
    const avg = [0, 0, 0];
    for (const p of rings[last]) { avg[0] += p[0]; avg[1] += p[1]; avg[2] += p[2]; }
    positions.push(avg[0] / n, avg[1] / n, avg[2] / n);
    uvs.push(0.5, 1);
    for (let i = 0; i < n; i++) indices.push(cIdx, base + i, base + i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function orientedCylinder(from, to, r0, r1, sides = 16) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const len = Math.max(0.0005, a.distanceTo(b));
  const geo = new THREE.CylinderGeometry(r1, r0, len, sides);
  const dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const m = new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

export function addGlowTube(parent, from, to, rCore, rAura, coreMat, auraMat, sides = 12) {
  const core = new THREE.Mesh(orientedCylinder(from, to, rCore, rCore, sides), coreMat);
  core.renderOrder = 3;
  parent.add(core);
  if (auraMat && rAura > rCore) {
    const aura = new THREE.Mesh(orientedCylinder(from, to, rAura, rAura, sides), auraMat);
    aura.renderOrder = 4;
    parent.add(aura);
  }
  return core;
}

// ===========================================================================
// Luminous V2 Weapon Shader Suite (Multi-layer Iridescent Fresnel, Diagonal
// Sweeping Light Wave, Flowing Photonic Light-Guide Channels & Flux Rings)
// ===========================================================================
export const SKIN_LUMINOUS_PALETTES = Object.freeze({
  tactical: Object.freeze({
    iridA: 0x9cf7ff,
    iridB: 0x38e8c8,
    iridC: 0xffd7a4,
    waveTint: 0x76fff0,
    guideA: 0x26d8c0,
    guideB: 0x98fbff,
    guideCore: 0xf4ffff,
    overload: 0x5effea,
    trimHex: 0x8ca8b8,
    trailCore: 0xf4ffff,
    trailAccent: 0x3ef2d6,
    trailSecondary: 0x86f6ff,
    trailSmoke: 0x92dce6,
  }),
  luminous: Object.freeze({
    iridA: 0x38eeff,
    iridB: 0x8d64ff,
    iridC: 0xff6ed8,
    waveTint: 0x62f4ff,
    guideA: 0x2cd8ff,
    guideB: 0xa266ff,
    guideCore: 0xf8feff,
    overload: 0x76c8ff,
    trimHex: 0xb6d2e8,
    trailCore: 0xf7fbff,
    trailAccent: 0x4ae8ff,
    trailSecondary: 0x9970ff,
    trailSmoke: 0x96bfff,
  }),
  shadow: Object.freeze({
    iridA: 0xff1654,
    iridB: 0xa626ff,
    iridC: 0xff5a2a,
    waveTint: 0xff2466,
    guideA: 0xff1858,
    guideB: 0xc834ff,
    guideCore: 0xffeef4,
    overload: 0xff2c68,
    trimHex: 0x3b3240,
    trailCore: 0xfff0ea,
    trailAccent: 0xff2866,
    trailSecondary: 0xc238ff,
    trailSmoke: 0xe0749a,
  }),
});

/**
 * Multi-layer luminous armor PBR shader:
 * - tactical / luminous: opalescent mother-of-pearl / anodized titanium Fresnel + diagonal silk light wave + etched micro-filigree.
 * - shadow: strictly deep matte-satin obsidian 2x2 carbon weave; crimson/violet shimmer stays confined to sharp bevel rims & overload pulse (zero pink/gray washout).
 * - Honors artGlow A/B toggle via `enabled` uniform (compatible with viewmodel.js traversal).
 */
export function luminousArmorFinish(baseColor, roughness = 0.24, metalness = 0.55, {
  skin = 'luminous',
  clock = { value: 0 },
  overload = { value: 0 },
  enabled = { value: 1 },
  waveBoost = 1.0,
} = {}) {
  const pal = SKIN_LUMINOUS_PALETTES[skin] || SKIN_LUMINOUS_PALETTES.luminous;
  const col = new THREE.Color(baseColor);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  const isShadow = skin === 'shadow';
  const isDarkBase = isShadow || hsl.l < 0.24;
  if (isShadow) col.multiplyScalar(0.68);
  else if (isDarkBase) col.multiplyScalar(0.84);

  const clampedRough = isShadow
    ? THREE.MathUtils.clamp(roughness * 0.96, 0.38, 0.62)
    : THREE.MathUtils.clamp(roughness * 0.68, 0.12, 0.56);
  const clampedMetal = isShadow
    ? THREE.MathUtils.clamp(metalness + 0.04, 0.24, 0.62)
    : THREE.MathUtils.clamp(metalness + 0.16, 0.24, 0.94);

  const mat = new THREE.MeshPhysicalMaterial({
    color: col,
    roughness: clampedRough,
    metalness: clampedMetal,
    clearcoat: isShadow ? 0.20 : 1.0,
    clearcoatRoughness: isShadow ? 0.34 : 0.07,
    reflectivity: isShadow ? 0.48 : 1.0,
  });
  mat.customProgramCacheKey = () => 'eq-luminous-armor-v5';
  const sharedGlow = enabled;
  mat.userData.luminousClock = clock;
  mat.userData.luminousOverload = overload;
  mat.userData.luminousEnabled = sharedGlow;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uClock = clock;
    shader.uniforms.uOverload = overload;
    shader.uniforms.uGlowEnabled = sharedGlow;
    shader.uniforms.uIridA = { value: new THREE.Color(pal.iridA) };
    shader.uniforms.uIridB = { value: new THREE.Color(pal.iridB) };
    shader.uniforms.uIridC = { value: new THREE.Color(pal.iridC) };
    shader.uniforms.uWaveTint = { value: new THREE.Color(pal.waveTint) };
    shader.uniforms.uOverloadCol = { value: new THREE.Color(pal.overload) };
    shader.uniforms.uParams = { value: new THREE.Vector3(isDarkBase ? 1.0 : 0.0, waveBoost, isShadow ? 1.0 : 0.0) };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 eqLPos;\nvarying vec3 eqLNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\neqLPos = position;\neqLNrm = normal;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 eqLPos;
        varying vec3 eqLNrm;
        uniform float uClock;
        uniform float uOverload;
        uniform float uGlowEnabled;
        uniform vec3 uIridA;
        uniform vec3 uIridB;
        uniform vec3 uIridC;
        uniform vec3 uWaveTint;
        uniform vec3 uOverloadCol;
        uniform vec3 uParams;

        float eqMicroHash(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float eqCarbonWeave(vec3 p, vec3 n) {
          vec3 ax = abs(normalize(n));
          ax *= ax;
          vec3 th = p * vec3(185.0, 185.0, 210.0);
          th.y += th.z * 0.65 + th.x * 0.45;
          vec2 wYZ = cos(th.yz * 6.2831853) * (1.0 - smoothstep(vec2(0.18), vec2(0.65), fwidth(th.yz)));
          vec2 wZX = cos(th.zx * 6.2831853) * (1.0 - smoothstep(vec2(0.18), vec2(0.65), fwidth(th.zx)));
          vec2 wXY = cos(th.xy * 6.2831853) * (1.0 - smoothstep(vec2(0.18), vec2(0.65), fwidth(th.xy)));
          return dot(ax, vec3(0.36 * (wYZ.x + wYZ.y) + 0.28 * wYZ.x * wYZ.y,
                              0.36 * (wZX.x + wZX.y) + 0.28 * wZX.x * wZX.y,
                              0.36 * (wXY.x + wXY.y) + 0.28 * wXY.x * wXY.y));
        }
        float eqMachinedGrain(vec3 p, vec3 n, float isShadow) {
          float fleck = eqMicroHash(floor(p * 440.0)) - 0.5;
          fleck *= 1.0 - smoothstep(0.35, 1.1, length(fwidth(p) * 440.0));
          float brush = sin(p.z * 420.0 + p.y * 90.0) * (1.0 - smoothstep(0.6, 2.2, fwidth(p.z * 420.0)));
          float weave = eqCarbonWeave(p, n) * isShadow;
          return fleck * 0.08 + brush * 0.04 + weave * 0.24;
        }
        float eqHexFiligree(vec2 p) {
          vec2 g1 = abs(fract(vec2(p.x * 22.0 + p.y * 12.0, p.y * 24.0)) - 0.5);
          vec2 g2 = abs(fract(vec2(p.x * 22.0 - p.y * 12.0, p.y * 24.0)) - 0.5);
          float l1 = 1.0 - smoothstep(0.012, 0.042, min(g1.x, g1.y));
          float l2 = 1.0 - smoothstep(0.012, 0.042, min(g2.x, g2.y));
          float aa = 1.0 - smoothstep(0.16, 0.55, length(fwidth(p * 22.0)));
          return clamp((l1 + l2) * 0.50, 0.0, 1.0) * aa;
        }
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float eqGrain = eqMachinedGrain(eqLPos, eqLNrm, uParams.z);
        diffuseColor.rgb *= (1.0 + eqGrain);
      `)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 eqN = normalize(geometryNormal);
        vec3 eqV = normalize(geometryViewDir);
        float eqNdotV = clamp(dot(eqN, eqV), 0.0, 1.0);
        float eqFresnel = pow(1.0 - eqNdotV, 2.35);
        float eqSharpRim = pow(1.0 - eqNdotV, 4.2);
        float eqDark = uParams.x;
        float eqShadow = uParams.z;
        float eqGlowOn = step(0.5, uGlowEnabled);

        float eqFilm = (1.0 - eqNdotV) * 2.65 + dot(eqLPos, vec3(0.42, 0.80, -0.68)) * 1.35 + uClock * 0.40;
        float eqMix1 = 0.5 + 0.5 * sin(eqFilm * 3.14159);
        float eqMix2 = 0.5 + 0.5 * sin(eqFilm * 3.14159 + 2.094);
        vec3 eqIridCol = mix(mix(uIridA, uIridB, eqMix1), uIridC, eqMix2 * (eqShadow > 0.5 ? 0.25 : 0.68));

        float eqDiag = dot(eqLPos, vec3(0.32, 0.66, -1.12));
        float eqPhase = fract(eqDiag * 0.44 - uClock * 0.36);
        float eqSilkBand = exp(-pow((eqPhase - 0.50) * (eqShadow > 0.5 ? 11.5 : 6.2), 2.0));
        float eqRazorCrest = exp(-pow((eqPhase - 0.52) * (eqShadow > 0.5 ? 42.0 : 30.0), 2.0));
        float eqPhase2 = fract(eqDiag * 0.78 - uClock * 0.60 + 0.44);
        float eqSubWave = exp(-pow((eqPhase2 - 0.50) * 18.0, 2.0)) * (eqShadow > 0.5 ? 0.16 : 0.48);

        float eqFiligree = eqHexFiligree(vec2(eqLPos.z, eqLPos.y + eqLPos.x * 0.4));
        float eqWaveTotal = (eqSilkBand * 0.68 + eqRazorCrest * 1.35 + eqSubWave) * uParams.y * eqGlowOn;
        vec3 eqWaveCol = mix(eqIridCol, uWaveTint, 0.48);

        vec3 eqR = reflect(-eqV, eqN);
        float eqSpecStrip = exp(-pow((dot(eqR, normalize(vec3(0.30, 0.78, 0.55))) - 0.36) * 5.2, 2.0));
        float eqRimBack = pow(max(0.0, dot(eqR, normalize(vec3(-0.76, 0.34, -0.54)))), 4.6);

        float eqOverZ = mix(0.55, -1.45, 1.0 - uOverload);
        float eqOverWave = exp(-pow((eqLPos.z - eqOverZ) * 7.5, 2.0)) * uOverload * eqGlowOn;

        if (eqShadow > 0.5) {
          float eqCarbonRim = pow(1.0 - eqNdotV, 7.2);
          float eqMicroRim = pow(1.0 - eqNdotV, 10.5);
          float eqBevelCatch = smoothstep(0.30, 0.90, eqCarbonRim);
          vec3 eqRubyEdge = mix(uIridA, uIridB, eqMix1 * 0.28);
          vec3 eqCarbonGlint = vec3(0.24, 0.22, 0.26) * (eqSilkBand * 0.10 * eqGlowOn + eqSpecStrip * 0.12);
          vec3 eqEdgeRim = eqRubyEdge * (eqCarbonRim * 0.55 + eqMicroRim * 0.90) * eqGlowOn
                         + eqRimBack * uIridA * 0.12 * eqGlowOn;
          reflectedLight.indirectSpecular += (eqCarbonGlint + eqEdgeRim) * (0.35 + 0.65 * material.specularColor);

          float eqEdgeCrest = eqRazorCrest * (0.02 + 0.55 * eqBevelCatch) * eqGlowOn;
          float eqEdgeOverload = (eqMicroRim * 0.55 + eqOverWave * (0.02 + 0.80 * eqCarbonRim)) * uOverload * eqGlowOn;
          totalEmissiveRadiance += eqRubyEdge * (eqEdgeCrest * 0.48 + eqMicroRim * 0.24 * eqGlowOn)
                                 + uOverloadCol * eqEdgeOverload * 0.58;
        } else {
          float eqBaseFill = mix(0.14, 0.02, eqDark);
          float eqFresnelWeight = mix(1.18, 0.85, eqDark);
          float eqWaveFace = mix(0.32, 0.10, eqDark);
          float eqSheenScale = mix(0.84, 0.42, eqDark);

          vec3 eqSheen = eqIridCol * (eqBaseFill + eqFresnel * eqFresnelWeight) * eqSheenScale * (0.35 + 0.65 * eqGlowOn)
                       + eqWaveCol * eqWaveTotal * (eqWaveFace + 0.78 * eqFresnel + 0.65 * eqFiligree) * eqSheenScale
                       + eqSpecStrip * mix(vec3(0.95, 0.98, 1.0), eqIridCol, 0.55) * mix(0.42, 0.20, eqDark)
                       + eqRimBack * uIridA * mix(0.58, 0.44, eqDark) * eqGlowOn;

          reflectedLight.indirectSpecular += eqSheen * (0.55 + 0.45 * material.specularColor);
          float eqOverEdge = uOverload * eqGlowOn * (eqFresnel * 0.42 + eqOverWave * (0.24 + 0.75 * eqFiligree + 0.68 * eqFresnel));
          totalEmissiveRadiance += eqWaveCol * (eqRazorCrest * (0.26 + 0.64 * eqFiligree) + eqSilkBand * eqFiligree * 0.30 + eqSharpRim * 0.32) * mix(0.92, 0.60, eqDark) * eqGlowOn
                                 + uOverloadCol * eqOverEdge * 0.48;
        }
      `);
  };
  return mat;
}

// Flowing Photonic Particle Light-Guide Channel Shader (honors artGlow via `enabled` uniform).
export function flowingLightGuideMaterial(clock, overload, skin = 'luminous') {
  const pal = SKIN_LUMINOUS_PALETTES[skin] || SKIN_LUMINOUS_PALETTES.luminous;
  return new THREE.ShaderMaterial({
    uniforms: {
      uClock: clock,
      uOverload: overload,
      enabled: { value: 1 },
      cA: { value: new THREE.Color(pal.guideA) },
      cB: { value: new THREE.Color(pal.guideB) },
      cCore: { value: new THREE.Color(pal.guideCore) },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uClock, uOverload, enabled;
      uniform vec3 cA, cB, cCore;
      void main() {
        if (enabled < 0.5) discard;
        float u = vUv.x;
        float v = abs(vUv.y * 2.0 - 1.0);
        float coreBand = exp(-v * v * 9.5);
        float softBand = 1.0 - smoothstep(0.15, 1.0, v);

        float flow = 0.5 + 0.5 * sin(u * 10.0 - uClock * 3.8);
        vec3 baseCol = mix(cA, cB, flow);

        float speedBoost = 1.0 + uOverload * 1.4;
        float p1 = fract(u * 2.2 - uClock * 0.85 * speedBoost);
        float bead1 = exp(-pow((p1 - 0.18) * 18.0, 2.0)) + exp(-pow((p1 - 0.10) * 6.5, 2.0)) * 0.42;
        float p2 = fract(u * 3.7 - uClock * 1.35 * speedBoost + 0.43);
        float bead2 = exp(-pow((p2 - 0.22) * 26.0, 2.0)) * 0.85;
        float p3 = fract(u * 6.5 - uClock * 2.15 * speedBoost + 0.17);
        float spark = exp(-pow((p3 - 0.50) * 34.0, 2.0)) * 0.70;

        float energy = 0.42 * softBand + coreBand * (0.65 + 1.35 * bead1 + 0.95 * bead2 + 0.65 * spark);
        energy *= (1.0 + uOverload * 1.35);

        vec3 col = mix(baseCol, cCore, clamp((bead1 * 0.85 + bead2 * 0.65 + spark * 0.5 + uOverload * 0.45) * coreBand, 0.0, 1.0));
        float endFade = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.94, 1.0, u));
        gl_FragColor = vec4(col * 1.55, clamp(energy * endFade, 0.0, 0.98));
        #include <colorspace_fragment>
      }
    `,
  });
}

// Iridescent Harmonic Flux Ring Shader (honors artGlow via `enabled` uniform).
export function fluxRingMaterial(clock, overload, skin = 'luminous') {
  const pal = SKIN_LUMINOUS_PALETTES[skin] || SKIN_LUMINOUS_PALETTES.luminous;
  return new THREE.ShaderMaterial({
    uniforms: {
      uClock: clock,
      uOverload: overload,
      enabled: { value: 1 },
      cA: { value: new THREE.Color(pal.iridA) },
      cB: { value: new THREE.Color(pal.iridB) },
      cC: { value: new THREE.Color(pal.iridC) },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uClock, uOverload, enabled;
      uniform vec3 cA, cB, cC;
      void main() {
        if (enabled < 0.5) discard;
        float ang = vUv.x * 6.2831853;
        float arc1 = smoothstep(0.2, 0.95, sin(ang * 2.0 - uClock * 3.2) * 0.5 + 0.5);
        float arc2 = smoothstep(0.45, 0.98, sin(ang * 3.0 + uClock * 2.4) * 0.5 + 0.5);
        float pulse = 0.32 + 0.78 * arc1 + 0.55 * arc2 + uOverload * 0.9;
        vec3 col = mix(mix(cA, cB, arc1), cC, arc2 * 0.55);
        gl_FragColor = vec4(col * (1.35 + uOverload * 0.8), clamp(pulse * 0.72, 0.0, 0.95));
        #include <colorspace_fragment>
      }
    `,
  });
}

// Recessed flank light-guide ribbon geometry along a 2D (z, y) path at given x offset.
export function addRibbonChannel(parent, mat, x, pathPoints, width) {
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
    const hw = width * 0.5;
    pos.push(x, y - ny * hw, z - nz * hw, x, y + ny * hw, z + nz * hw);
    uvs.push(accum * 1.45, 0, accum * 1.45, 1);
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
  strip.renderOrder = 5;
  parent.add(strip);
  return strip;
}

// Safely dispose geometries & materials under a weapon/prop subtree to prevent GPU memory leaks on skin switches.
export function disposeObject3D(root) {
  if (!root) return;
  const geos = new Set();
  const mats = new Set();
  root.traverse((obj) => {
    if (obj.geometry && !obj.userData?.sharedGeometry) geos.add(obj.geometry);
    if (obj.material) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) {
        if (m && !m.userData?.sharedMaterial) mats.add(m);
      }
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}
