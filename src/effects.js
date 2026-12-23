import * as THREE from 'three';
import { SKIN_LUMINOUS_PALETTES } from './weapon-fx.js';
import { createKillFinisherSystem } from './kill-fx.js';

const HIT_MIST_LIFE = 0.28;
const SNIPER_TRAIL_POOL_SIZE = 6;
const SNIPER_TRAIL_DURATION = 0.92;

// Pure-JS procedural FBM vapor + incandescent core + ionized tendril DataTexture (works identically in WebGL & Node tests).
function sniperTrailTexture() {
  const w = 256;
  const h = 64;
  const pixels = new Uint8Array(w * h * 4);
  const hash = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const vnoise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x, y) => {
    let val = 0, amp = 0.52, freq = 1;
    for (let o = 0; o < 4; o++) {
      val += amp * vnoise(x * freq, y * freq);
      freq *= 2.08;
      amp *= 0.5;
    }
    return val;
  };
  for (let y = 0; y < h; y++) {
    const v = (y / (h - 1)) * 2 - 1;
    const av = Math.abs(v);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const core = Math.exp(-av * av * 92.0) * (0.82 + 0.18 * vnoise(u * 24, 2.3));
      const swirl = fbm(u * 14.0 + v * 1.4, (v + 1.0) * 3.4);
      const streak = fbm(u * 26.0, (v + 1.0) * 6.2 + swirl * 1.8);
      const vaporMask = Math.exp(-av * av * 4.2) * (1 - Math.pow(av, 2.4));
      const vapor = Math.min(1, Math.max(0, (swirl * 0.65 + streak * 0.55) * vaporMask * 1.45));
      const twist = Math.sin(u * 38.0 + swirl * 4.0) * 0.24;
      const tendril = Math.exp(-Math.pow((v - twist) * 8.5, 2.0)) * (0.45 + 0.55 * streak);
      const idx = (y * w + x) * 4;
      pixels[idx + 0] = Math.round(Math.min(1, Math.max(0, core)) * 255);
      pixels[idx + 1] = Math.round(vapor * 255);
      pixels[idx + 2] = Math.round(Math.min(1, Math.max(0, tendril)) * 255);
      pixels[idx + 3] = Math.round(Math.min(1, Math.max(0, 1 - Math.pow(av, 2.2))) * 255);
    }
  }
  const tex = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function hitMistTexture() {
  const size = 48;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  // Overlapping soft lobes make one irregular cloud, with no hard outline or drops.
  const lobes = [[.51, .51, .35, .29, .74], [.34, .55, .24, .21, .55],
    [.66, .43, .26, .23, .54], [.57, .69, .24, .18, .37]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let clear = 1;
    for (const [cx, cy, rx, ry, weight] of lobes) {
      const q = Math.max(0, 1 - ((x / (size - 1) - cx) / rx) ** 2 - ((y / (size - 1) - cy) / ry) ** 2);
      clear *= 1 - weight * q * q;
    }
    pixels[(y * size + x) * 4 + 3] = Math.round((1 - clear) * 255);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Fixed-size pools keep firing and impacts allocation-light even under load.
export function createEffects(scene, { reference = false, killFxQuality = 'full' } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const killFinishers = createKillFinisherSystem(group, { quality: killFxQuality });
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const temp = new THREE.Vector3();
  const color = new THREE.Color();

  function pool(size, geometry, material) {
    const mesh = new THREE.InstancedMesh(geometry, material, size);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = reference;
    group.add(mesh);
    const items = Array.from({ length: size }, () => ({
      active: false, position: new THREE.Vector3(), velocity: new THREE.Vector3(),
      direction: new THREE.Vector3(), rotation: new THREE.Quaternion(),
    }));
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < size; i++) mesh.setMatrixAt(i, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    return { mesh, items, next: 0, active: 0 };
  }

  const tracers = pool(32, new THREE.CylinderGeometry(0.68, 0.24, 1, 5),
    new THREE.MeshBasicMaterial({ color: 0xffcf91, transparent: true, opacity: 0.64, depthWrite: false, blending: THREE.AdditiveBlending }));
  const dust = pool(128, new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }));
  const chips = pool(160, new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const casings = pool(48, new THREE.CylinderGeometry(0.035, 0.035, 0.15, 6),
    new THREE.MeshStandardMaterial({ color: 0xb99035, metalness: 0.75, roughness: 0.32 }));
  const decals = pool(30, new THREE.CircleGeometry(1, 8),
    new THREE.MeshBasicMaterial({ color: 0x26231f, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
  // Allocate the instance color channel before warming the impact materials.
  for (const p of [dust, chips]) p.mesh.setColorAt(0, color.set(0xffffff));
  const mistMap = hitMistTexture();
  const mistPoint = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  const hitMist = Array.from({ length: 16 }, () => {
    const material = new THREE.PointsMaterial({ color: 0xcb5963, map: mistMap, transparent: true, depthWrite: false });
    const cloud = new THREE.Points(mistPoint, material);
    cloud.visible = false;
    cloud.frustumCulled = false;
    group.add(cloud);
    return { cloud, velocity: new THREE.Vector3(), age: 0 };
  });
  let nextMist = 0;

  // Zero-GC fixed-size pool for shooter-exclusive lingering sniper air ballistic trails.
  // Strictly depthTest:true (never clips through walls/cover) and NEVER spawned by EQ-17 rifle.
  const trailTex = sniperTrailTexture();
  const sniperTrailGroup = new THREE.Group();
  sniperTrailGroup.name = 'SniperBallisticTrails';
  sniperTrailGroup.visible = reference;
  group.add(sniperTrailGroup);

  const vaporGeo = new THREE.PlaneGeometry(1, 0.32, 32, 1);
  const coreGeo = new THREE.PlaneGeometry(1, 0.084, 24, 1);
  const shockRingGeo = new THREE.RingGeometry(0.055, 0.086, 20);
  const _sDir = new THREE.Vector3();
  const _sMid = new THREE.Vector3();
  const _sUpRef = new THREE.Vector3();
  const _sRight = new THREE.Vector3();
  const _sUp = new THREE.Vector3();
  const _sBasis = new THREE.Matrix4();

  const sniperTrails = Array.from({ length: SNIPER_TRAIL_POOL_SIZE }, () => {
    const pal = SKIN_LUMINOUS_PALETTES.tactical;
    const uniforms = {
      uTex: { value: trailTex },
      uAge: { value: SNIPER_TRAIL_DURATION },
      uDuration: { value: SNIPER_TRAIL_DURATION },
      uLength: { value: 1 },
      uCoreCol: { value: new THREE.Color(pal.trailCore) },
      uAccentCol: { value: new THREE.Color(pal.trailAccent) },
      uSecondCol: { value: new THREE.Color(pal.trailSecondary) },
      uSmokeCol: { value: new THREE.Color(pal.trailSmoke) },
    };

    const vaporMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        uniform float uAge, uDuration, uLength;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          float p = clamp(uAge / uDuration, 0.0, 1.0);
          vec3 pos = position;
          float swell = 0.85 + p * 1.95 * smoothstep(0.0, 0.12, uv.x);
          pos.y *= swell;
          pos.y += p * (0.06 + 0.14 * p) * sin(uv.x * uLength * 0.48 + p * 3.6);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uAge, uDuration, uLength;
        uniform vec3 uCoreCol, uAccentCol, uSecondCol, uSmokeCol;
        varying vec2 vUv;
        void main() {
          float p = clamp(uAge / uDuration, 0.0, 1.0);
          float u = vUv.x;
          float v = vUv.y;
          float curl = sin(u * uLength * 0.75 + uAge * 3.4) * 0.07 * (0.35 + p);
          vec2 uvA = vec2(u * (uLength * 0.13) - uAge * 0.22, clamp(v + curl, 0.0, 1.0));
          vec2 uvB = vec2(u * (uLength * 0.24) + uAge * 0.14, clamp(v - curl * 0.7, 0.0, 1.0));
          vec4 sA = texture2D(uTex, uvA);
          vec4 sB = texture2D(uTex, uvB);
          float endMask = smoothstep(0.0, 0.04, u) * (1.0 - smoothstep(0.96, 1.0, u));
          float wisps = clamp(sA.g * 0.72 + sB.g * 0.58, 0.0, 1.0);
          float breakup = smoothstep(p * 0.42, p * 0.42 + 0.45, wisps);
          float life = smoothstep(0.0, 0.04, p) * pow(max(0.0, 1.0 - p), 0.82);
          vec3 energyTint = mix(uAccentCol, uSecondCol, clamp(u * 0.8 + p * 0.4, 0.0, 1.0));
          vec3 smokeRgb = mix(uSmokeCol * 0.65, energyTint * 1.15, clamp(sA.b * 0.7 + (1.0 - p) * 0.35, 0.0, 1.0));
          float alpha = breakup * wisps * life * endMask * 0.64;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(smokeRgb, alpha);
          #include <colorspace_fragment>
        }
      `,
    });

    const coreMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      vertexShader: `
        uniform float uAge, uDuration;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          float p = clamp(uAge / uDuration, 0.0, 1.0);
          vec3 pos = position;
          pos.y *= (1.0 + p * 0.55);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uAge, uDuration, uLength;
        uniform vec3 uCoreCol, uAccentCol, uSecondCol;
        varying vec2 vUv;
        void main() {
          float p = clamp(uAge / uDuration, 0.0, 1.0);
          float u = vUv.x;
          float v = vUv.y;
          vec2 uvCore = vec2(u * (uLength * 0.22) - uAge * 0.55, v);
          vec4 sCore = texture2D(uTex, uvCore);
          float endMask = smoothstep(0.0, 0.03, u) * (1.0 - smoothstep(0.97, 1.0, u));
          float coreLife = pow(max(0.0, 1.0 - p * 1.28), 1.35);
          float hotFlash = exp(-p * 6.5);
          float coreMask = sCore.r * (0.25 + 1.45 * coreLife);
          float tendrilMask = sCore.b * pow(max(0.0, 1.0 - p * 1.05), 1.2) * 0.72;
          vec3 energyGrad = mix(uAccentCol, uSecondCol, clamp(u * 0.85 + p * 0.35, 0.0, 1.0));
          vec3 coreCol = mix(energyGrad, uCoreCol, clamp(0.62 + 0.38 * hotFlash, 0.0, 1.0));
          vec3 finalRgb = coreCol * coreMask * (1.35 + 0.95 * hotFlash) + energyGrad * tendrilMask * 1.05;
          float alpha = clamp((coreMask * 0.92 + tendrilMask * 0.48) * endMask, 0.0, 0.95);
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(finalRgb, alpha);
          #include <colorspace_fragment>
        }
      `,
    });

    const root = new THREE.Group();
    root.visible = false;
    root.frustumCulled = false;

    const beamGroup = new THREE.Group();
    const vaporA = new THREE.Mesh(vaporGeo, vaporMat);
    const vaporB = new THREE.Mesh(vaporGeo, vaporMat);
    vaporB.rotation.x = Math.PI * 0.5;
    const coreA = new THREE.Mesh(coreGeo, coreMat);
    const coreB = new THREE.Mesh(coreGeo, coreMat);
    coreB.rotation.x = Math.PI * 0.5;
    vaporA.frustumCulled = vaporB.frustumCulled = coreA.frustumCulled = coreB.frustumCulled = false;
    beamGroup.add(vaporA, vaporB, coreA, coreB);
    root.add(beamGroup);

    const shockRings = [0.06, 0.22, 0.40].map((frac, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: pal.trailAccent,
        transparent: true,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const ring = new THREE.Mesh(shockRingGeo, mat);
      ring.rotation.y = Math.PI * 0.5;
      ring.frustumCulled = false;
      ring.visible = false;
      root.add(ring);
      return { mesh: ring, mat, frac, delay: idx * 0.02 };
    });

    sniperTrailGroup.add(root);
    return {
      root,
      beamGroup,
      vaporMat,
      coreMat,
      shockRings,
      uniforms,
      active: false,
      age: 0,
      duration: SNIPER_TRAIL_DURATION,
      length: 1,
      style: 'tactical',
    };
  });
  let nextSniperTrail = 0;
  let activeSniperTrails = 0;

  function take(p) {
    const index = p.next;
    p.next = (index + 1) % p.items.length;
    const item = p.items[index];
    if (!item.active) p.active++;
    item.active = true;
    p.mesh.visible = true;
    item.index = index;
    return item;
  }

  function deactivate(p, item) {
    item.active = false;
    if (--p.active === 0 && !reference) p.mesh.visible = false;
  }

  function draw(p, item, x, y, z) {
    dummy.position.copy(item.position);
    dummy.quaternion.copy(item.rotation);
    dummy.scale.set(x, y, z);
    dummy.updateMatrix();
    p.mesh.setMatrixAt(item.index, dummy.matrix);
    p.mesh.instanceMatrix.needsUpdate = true;
  }

  function tint(p, item, hex) {
    p.mesh.setColorAt(item.index, color.setHex(hex));
    p.mesh.instanceColor.needsUpdate = true;
  }

  function tracer(from, to, local = false) {
    const item = take(tracers);
    item.position.copy(from);
    item.direction.subVectors(to, from);
    item.distance = item.direction.length();
    if (item.distance < 0.001) {
      deactivate(tracers, item);
      draw(tracers, item, 0, 0, 0);
      return;
    }
    item.direction.multiplyScalar(1 / item.distance);
    item.rotation.setFromUnitVectors(up, item.direction);
    item.travel = 0;
    item.mid = 0;
    item.length = Math.min(item.distance, local ? 1.65 : 2.05);
    item.width = local ? 0.006 : 0.009;
    draw(tracers, item, item.width, 0.001, item.width);
  }

  function impact(position, normal, flesh = false) {
    temp.copy(normal);
    if (temp.lengthSq() < 0.000001) temp.copy(up);
    else temp.normalize();
    if (flesh) {
      const mist = hitMist[nextMist];
      nextMist = (nextMist + 1) % hitMist.length;
      // The hit capsule can lie inside clothing; bias toward the incoming shot.
      mist.cloud.position.copy(position).addScaledVector(temp, 0.14);
      mist.velocity.copy(temp).multiplyScalar(0.38);
      mist.velocity.y += 0.11;
      mist.age = 0;
      mist.cloud.material.size = 0.64;
      mist.cloud.material.opacity = 0.70;
      mist.cloud.visible = true;
      return;
    }
    for (let i = 0; i < 7; i++) {
      const item = take(dust);
      item.position.copy(position).addScaledVector(temp, 0.025);
      item.velocity.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .multiplyScalar(1.2).addScaledVector(temp, 0.5 + Math.random());
      item.rotation.identity();
      item.life = item.maxLife = 0.3 + Math.random() * 0.3;
      item.size = 0.09 + Math.random() * 0.07;
      tint(dust, item, 0x9c9080);
      draw(dust, item, item.size, item.size, item.size);
    }
    for (let i = 0; i < 8; i++) {
      const item = take(chips);
      item.position.copy(position).addScaledVector(temp, 0.025);
      item.velocity.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .multiplyScalar(3.5).addScaledVector(temp, 1 + Math.random() * 2);
      item.rotation.setFromEuler(dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3));
      item.life = item.maxLife = 0.2 + Math.random() * 0.35;
      item.size = 0.025 + Math.random() * 0.025;
      tint(chips, item, i % 3 === 0 ? 0xffb958 : 0xafa18d);
      draw(chips, item, item.size, item.size * 1.8, item.size);
    }
    const item = take(decals);
    item.position.copy(position).addScaledVector(temp, 0.008);
    item.rotation.setFromUnitVectors(forward, temp);
    const size = 0.035 + Math.random() * 0.025;
    draw(decals, item, size, size, size);
  }

  function spawnSniperTrail(start, end, style = 'tactical') {
    if (!start || !end) return false;
    _sDir.subVectors(end, start);
    const length = _sDir.length();
    if (!(length >= 0.15) || !Number.isFinite(length)) return false;
    _sDir.multiplyScalar(1 / length);

    const cleanStyle = SKIN_LUMINOUS_PALETTES[style] ? style : 'tactical';
    const pal = SKIN_LUMINOUS_PALETTES[cleanStyle];
    const slot = sniperTrails[nextSniperTrail];
    nextSniperTrail = (nextSniperTrail + 1) % SNIPER_TRAIL_POOL_SIZE;
    if (!slot.active) activeSniperTrails++;
    slot.active = true;
    slot.age = 0;
    slot.duration = SNIPER_TRAIL_DURATION;
    slot.length = length;
    slot.style = cleanStyle;

    _sMid.addVectors(start, end).multiplyScalar(0.5);
    slot.root.position.copy(_sMid);
    if (Math.abs(_sDir.y) > 0.92) _sUpRef.set(1, 0, 0);
    else _sUpRef.set(0, 1, 0);
    _sRight.crossVectors(_sDir, _sUpRef).normalize();
    _sUp.crossVectors(_sRight, _sDir).normalize();
    _sBasis.makeBasis(_sDir, _sUp, _sRight);
    slot.root.quaternion.setFromRotationMatrix(_sBasis);
    slot.beamGroup.scale.set(length, 1, 1);

    slot.uniforms.uAge.value = 0;
    slot.uniforms.uDuration.value = slot.duration;
    slot.uniforms.uLength.value = length;
    slot.uniforms.uCoreCol.value.setHex(pal.trailCore);
    slot.uniforms.uAccentCol.value.setHex(pal.trailAccent);
    slot.uniforms.uSecondCol.value.setHex(pal.trailSecondary);
    slot.uniforms.uSmokeCol.value.setHex(pal.trailSmoke);

    for (const r of slot.shockRings) {
      r.mesh.position.set((r.frac - 0.5) * length, 0, 0);
      r.mesh.scale.setScalar(0.8);
      r.mat.color.setHex(pal.trailAccent);
      r.mat.opacity = 0.72;
      r.mesh.visible = true;
    }

    slot.root.visible = true;
    sniperTrailGroup.visible = true;
    return true;
  }

  function casing(position, velocity, size = 1) {
    const item = take(casings);
    item.size = size;
    item.position.copy(position);
    item.velocity.copy(velocity);
    item.rotation.identity();
    item.life = item.maxLife = 1.5;
    item.spin = 8 + Math.random() * 12;
    draw(casings, item, size, size, size);
  }

  function update(dt, cameraPosition) {
    if (!(dt > 0)) return;
    killFinishers.update(dt, cameraPosition);
    for (const mist of hitMist) {
      if (!mist.cloud.visible) continue;
      mist.age += dt;
      const progress = mist.age / HIT_MIST_LIFE;
      if (progress >= 1) {
        mist.cloud.visible = false;
      } else {
        mist.cloud.position.addScaledVector(mist.velocity, dt);
        mist.cloud.material.size = 0.64 + 0.35 * progress;
        mist.cloud.material.opacity = 0.70 * (1 - THREE.MathUtils.smoothstep(progress, 0.18, 1));
      }
    }
    for (const item of tracers.items) {
      if (!item.active) continue;
      item.travel += dt * 180;
      const head = Math.min(item.travel, item.distance);
      const tail = Math.max(0, item.travel - item.length);
      if (tail >= item.distance) {
        deactivate(tracers, item);
        draw(tracers, item, 0, 0, 0);
      } else {
        // The starting point is retained separately from the rendered midpoint.
        item.position.addScaledVector(item.direction, (head + tail) * 0.5 - (item.mid || 0));
        item.mid = (head + tail) * 0.5;
        draw(tracers, item, item.width, Math.max(0.001, head - tail), item.width);
      }
    }
    for (const slot of sniperTrails) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        slot.root.visible = false;
        if (--activeSniperTrails === 0 && !reference) sniperTrailGroup.visible = false;
        continue;
      }
      slot.uniforms.uAge.value = slot.age;
      for (const r of slot.shockRings) {
        const rp = THREE.MathUtils.clamp((slot.age - r.delay) / 0.34, 0, 1);
        r.mesh.visible = slot.age >= r.delay && rp < 1;
        if (r.mesh.visible) {
          r.mesh.scale.setScalar(0.8 + rp * 3.2);
          r.mat.opacity = (1 - rp) * (1 - rp) * 0.72;
        }
      }
    }
    for (const p of [dust, chips, casings]) {
      for (const item of p.items) {
        if (!item.active) continue;
        item.life -= dt;
        if (item.life <= 0) {
          deactivate(p, item);
          draw(p, item, 0, 0, 0);
          continue;
        }
        item.position.addScaledVector(item.velocity, dt);
        item.velocity.y -= (p === dust ? 0.8 : 9.8) * dt;
        const remaining = item.life / item.maxLife;
        if (p === casings) {
          dummy.rotation.set(item.spin * dt, item.spin * 0.7 * dt, 0);
          item.rotation.multiply(dummy.quaternion);
          draw(p, item, item.size, item.size, item.size);
        } else {
          const size = item.size * (p === dust ? (2 - remaining) * remaining : remaining);
          draw(p, item, size, p === chips ? size * 1.8 : size, size);
        }
      }
    }
  }

  function reset() {
    killFinishers.clear();
    for (const mist of hitMist) mist.cloud.visible = false;
    nextMist = 0;
    for (const slot of sniperTrails) {
      slot.active = false;
      slot.age = slot.duration;
      slot.root.visible = false;
      for (const r of slot.shockRings) r.mesh.visible = false;
    }
    nextSniperTrail = 0;
    activeSniperTrails = 0;
    sniperTrailGroup.visible = reference;
    for (const p of [tracers, dust, chips, casings, decals]) {
      p.items.forEach((item, index) => {
        item.active = false;
        item.index = index;
        draw(p, item, 0, 0, 0);
      });
      p.next = 0;
      p.active = 0;
      p.mesh.visible = reference;
    }
  }

  function dispose() {
    reset();
    killFinishers.dispose();
    vaporGeo.dispose();
    coreGeo.dispose();
    shockRingGeo.dispose();
    trailTex.dispose();
    mistMap.dispose();
    mistPoint.dispose();
    for (const slot of sniperTrails) {
      slot.vaporMat.dispose();
      slot.coreMat.dispose();
      for (const r of slot.shockRings) r.mat.dispose();
    }
    for (const mist of hitMist) mist.cloud.material.dispose();
    for (const p of [tracers, dust, chips, casings, decals]) {
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      p.mesh.dispose();
    }
  }

  const trail = sniperTrails[0];
  const warmupMeshes = [tracers.mesh, dust.mesh, chips.mesh, casings.mesh, decals.mesh, hitMist[0].cloud,
    ...trail.beamGroup.children, ...trail.shockRings.map(ring => ring.mesh), ...killFinishers.warmupMeshes];
  return { tracer, impact, casing, spawnSniperTrail, update, reset, dispose, warmupMeshes,
    killFinisherGroup: killFinishers.group,
    spawnKillFinisher: killFinishers.trigger, setKillFxQuality: killFinishers.setQuality,
    clearKillFinishers: killFinishers.clear };
}
