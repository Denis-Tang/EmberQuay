import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// Procedural AAA studio-lit viewmodel surface shader:
// surface 0 = fine composite/leather grain, 1 = directional brushed metal,
// 2 = 2x2 diagonal carbon-fiber twill weave, 3 = tactical ripstop weave,
// 4 = forged Damascus ripple steel, 5 = organic skin subtle subsurface warmth.
export function studioFinish(color, roughness, metalness = 0, {
  surface = 0,
  strength = 0.16,
  clearcoat = 0,
  reflection = 0.32,
  rimTint = 0x8be9ff,
  warmTint = 0xffcfa0,
  emissive = 0x000000,
  emissiveIntensity = 0,
} = {}) {
  const base = { color, roughness, metalness, emissive, emissiveIntensity };
  const material = clearcoat > 0
    ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat, clearcoatRoughness: 0.14 })
    : new THREE.MeshStandardMaterial(base);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.eqSurf = { value: new THREE.Vector3(surface, strength, reflection) };
    shader.uniforms.eqRim = { value: new THREE.Color(rimTint) };
    shader.uniforms.eqWarm = { value: new THREE.Color(warmTint) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 eqLocalPos;\nvarying vec3 eqLocalNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\neqLocalPos = position;\neqLocalNrm = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 eqLocalPos;
        varying vec3 eqLocalNrm;
        uniform vec3 eqSurf;
        uniform vec3 eqRim;
        uniform vec3 eqWarm;
        float eqHash3(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float eqWeave(vec2 p) {
          vec2 w = cos(p * 6.2831853);
          vec2 fade = 1.0 - smoothstep(vec2(0.18), vec2(0.65), fwidth(p));
          w *= fade;
          return 0.38 * (w.x + w.y) + 0.24 * w.x * w.y;
        }
        float eqSurfacePattern() {
          vec3 p = eqLocalPos;
          vec3 m = sin(p * 58.0 + sin(p.yzx * 31.0));
          float fleck = eqHash3(floor(p * 420.0)) - 0.5;
          fleck *= 1.0 - smoothstep(0.38, 1.15, length(fwidth(p) * 420.0));
          float mode = eqSurf.x;
          if (mode > 4.5) {
            // Natural skin micro-grain + knuckle creases.
            return 0.35 * fleck + 0.18 * sin(p.y * 190.0 + m.x * 2.0) * (1.0 - smoothstep(0.6, 2.0, fwidth(p.y * 190.0)));
          }
          if (mode > 3.5) {
            // Forged Damascus steel flowing layers.
            float wave = sin(p.y * 230.0 + 3.4 * sin(p.x * 165.0 + p.z * 90.0) + 1.4 * m.z);
            return wave * 0.65 + 0.25 * fleck;
          }
          if (mode > 1.5) {
            vec3 ax = abs(normalize(eqLocalNrm));
            ax *= ax;
            vec3 th = p * (mode < 2.5 ? vec3(210.0, 210.0, 235.0) : vec3(140.0, 210.0, 155.0));
            if (mode < 2.5) th.y += th.z * 0.65 + th.x * 0.45;
            return dot(ax, vec3(eqWeave(th.yz), eqWeave(th.zx), eqWeave(th.xy))) + 0.22 * fleck;
          }
          float g = 0.48 * fleck + 0.26 * m.x * m.y * m.z;
          if (mode > 0.5) {
            float cut = 380.0 * (p.z + 0.28 * p.y + 0.15 * p.x) + 1.4 * m.y;
            g += 0.32 * sin(cut) * (1.0 - smoothstep(0.7, 2.2, fwidth(cut)));
          }
          return g;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float eqPat = eqSurfacePattern() * eqSurf.y;
        diffuseColor.rgb *= 1.0 + eqPat;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - eqPat * 0.32, 0.12, 0.98);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 eqRefl = reflect(-geometryViewDir, geometryNormal);
        float eqNdotV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
        float eqFresnel = pow(1.0 - eqNdotV, 3.1);
        float eqSoft = (dot(eqRefl, normalize(vec3(0.32, 0.78, 0.54))) - 0.30) * 3.4;
        float eqSpecBand = exp(-eqSoft * eqSoft);
        float eqRimCool = pow(max(0.0, dot(eqRefl, normalize(vec3(-0.84, 0.26, 0.48)))), 6.0);
        float eqRimWarm = pow(max(0.0, dot(eqRefl, normalize(vec3(0.75, -0.18, 0.63)))), 5.0);
        vec3 eqStudio = vec3(0.14, 0.17, 0.22) + eqSpecBand * vec3(0.88, 0.94, 1.0)
          + eqRimCool * eqRim * 0.85 + eqRimWarm * eqWarm * 0.42;
        reflectedLight.indirectSpecular += (material.specularColor * eqSurf.z * (0.45 + 0.85 * eqFresnel)) * eqStudio;
        if (eqSurf.x > 4.5) {
          reflectedLight.directDiffuse += vec3(0.12, 0.045, 0.032) * eqFresnel;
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
