import * as THREE from 'three';
import { createBotModelKit } from './bot-model.js';
import { KILL_FX_ARCHETYPES, createKillFinisherSystem } from './kill-fx.js';
import { createKillFinisherAudio } from './kill-fx-audio.js';
import { getLocale, isEnglish, onLocaleChange, setLocale, t } from './i18n.js';

const { clamp, damp } = THREE.MathUtils;

const ARCHETYPE_UI_FALLBACK = {
  ash_burst: {
    name: '灰烬粉尘爆散',
    nameEn: 'Ash Dust Burst',
    skin: 'EQ-17 战术近未来步枪',
    skinEn: 'EQ-17 Tactical Rifle',
    weapon: 'rifle',
    style: 'tactical',
    swatches: ['#fff6d6', '#ff6e14', '#1c1715'],
    accent: '#ff8a34',
  },
  seraph_ascension: {
    name: '圣羽星穹升天',
    nameEn: 'Seraph Ascension',
    skin: 'NT-90 星穹能量狙击枪',
    skinEn: 'NT-90 Astral Energy Sniper',
    weapon: 'sniper',
    style: 'luminous',
    swatches: ['#ffffff', '#ffe27a', '#4ae8ff'],
    accent: '#ffe27a',
  },
  voltaic_arc: {
    name: '苍雷电磁击穿',
    nameEn: 'Voltaic Rail Pierce',
    skin: 'NT-90 双轨电磁狙击枪',
    skinEn: 'NT-90 Twin-Rail Sniper',
    weapon: 'sniper',
    style: 'tactical',
    swatches: ['#f2feff', '#10ceff', '#d88440'],
    accent: '#2ce4ff',
  },
  cryo_shatter: {
    name: '棱晶脉冲爆碎',
    nameEn: 'Cryo-Prism Shatter',
    skin: 'EQ-17 等离子脉冲步枪',
    skinEn: 'EQ-17 Plasma Pulse Rifle',
    weapon: 'rifle',
    style: 'luminous',
    swatches: ['#f2feff', '#10c8ff', '#9970ff'],
    accent: '#4ae8ff',
  },
  cyber_derez: {
    name: '暗影矩阵解构',
    nameEn: 'Shadow Matrix Derez',
    skin: 'EQ-17 暗影电磁无托枪',
    skinEn: 'EQ-17 Shadow Rail Bullpup',
    weapon: 'rifle',
    style: 'shadow',
    swatches: ['#fff6e2', '#ff1a34', '#181c26'],
    accent: '#ff364c',
  },
  void_implosion: {
    name: '虚空奇点坍缩',
    nameEn: 'Void Singularity',
    skin: 'NT-90 暗影反器材狙击枪',
    skinEn: 'NT-90 Shadow Anti-Materiel',
    weapon: 'sniper',
    style: 'shadow',
    swatches: ['#ffdfb8', '#ff2866', '#c238ff'],
    accent: '#d85cff',
  },
};

const archName = (item) => (isEnglish() ? (item.nameEn || item.name) : item.name);
const archSkin = (item) => (isEnglish() ? (item.skinEn || item.skin) : item.skin);

const DEFAULT_ORBIT = Object.freeze({
  yaw: 0.08,
  pitch: 0.10,
  dist: 4.55,
  minDist: 2.35,
  maxDist: 7.80,
});

function hexCss(val, fallback) {
  if (typeof val === 'string' && val.startsWith('#')) return val;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `#${val.toString(16).padStart(6, '0')}`;
  }
  return fallback;
}

function normalizeArchetypeMeta(entry) {
  const fb = ARCHETYPE_UI_FALLBACK[entry.id] ?? ARCHETYPE_UI_FALLBACK.ash_burst;
  const pal = entry.palette ?? entry.colors ?? entry;
  const swatches = [
    hexCss(pal.core ?? pal.coreHex, fb.swatches[0]),
    hexCss(pal.primary ?? pal.primaryHex ?? pal.mid, fb.swatches[1]),
    hexCss(pal.dark ?? pal.darkHex ?? pal.secondary, fb.swatches[2]),
  ];
  return {
    id: entry.id,
    name: entry.name ?? entry.cn ?? entry.title ?? fb.name,
    nameEn: entry.nameEn ?? fb.nameEn,
    skin: entry.skinLabel ?? entry.skin ?? fb.skin,
    skinEn: entry.skinLabelEn ?? entry.skinEn ?? fb.skinEn,
    weapon: entry.weapon ?? fb.weapon,
    style: entry.style ?? fb.style,
    swatches,
    accent: hexCss(pal.primary ?? pal.primaryHex ?? pal.accent, fb.accent),
  };
}

// ---------------------------------------------------------------------------
// Studio Firing Bay Environment (Cyber Night <-> Harbor Daylight)
// ---------------------------------------------------------------------------
function createFiringBay(scene) {
  const uTime = { value: 0 };
  const uHarbor = { value: 0 };

  const fog = new THREE.FogExp2(0x0b1524, 0.026);
  scene.fog = fog;

  const hemi = new THREE.HemisphereLight(0xc2dcff, 0x262838, 1.35);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xdfefff, 2.25);
  keyLight.position.set(-4.6, 8.8, 6.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 24 });
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  const rimCool = new THREE.DirectionalLight(0x4ee2ff, 1.35);
  rimCool.position.set(5.4, 3.2, -5.0);
  scene.add(rimCool);

  const rimWarm = new THREE.DirectionalLight(0xff7ca8, 0.72);
  rimWarm.position.set(-5.0, 2.1, -3.6);
  scene.add(rimWarm);

  // Sky Dome (Cyber rainy skyline <-> bright sunlit Harbor coastal daylight)
  const skyGeo = new THREE.SphereGeometry(48, 36, 22);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime, uHarbor },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime, uHarbor;
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        float horizon = exp(-abs(vDir.y + 0.01) * 6.2);

        // Cyber Night backdrop
        vec3 cLow = vec3(0.020, 0.036, 0.064);
        vec3 cMid = vec3(0.042, 0.088, 0.148);
        vec3 cTop = vec3(0.018, 0.035, 0.070);
        vec3 cyber = mix(cLow, cMid, smoothstep(0.32, 0.54, h));
        cyber = mix(cyber, cTop, smoothstep(0.56, 0.92, h));
        float az = atan(vDir.z, vDir.x);
        float pillarA = exp(-pow(sin(az * 2.0 + 0.45), 2.0) * 28.0) * smoothstep(-0.12, 0.30, vDir.y) * (1.0 - smoothstep(0.30, 0.75, vDir.y));
        float pillarB = exp(-pow(sin(az * 2.0 - 1.08), 2.0) * 34.0) * smoothstep(-0.12, 0.24, vDir.y) * (1.0 - smoothstep(0.24, 0.68, vDir.y));
        cyber += vec3(0.05, 0.42, 0.58) * pillarA * (0.36 + 0.08 * sin(uTime * 1.2 + az * 3.0));
        cyber += vec3(0.42, 0.10, 0.26) * pillarB * 0.24;
        cyber += vec3(0.06, 0.22, 0.34) * horizon * 0.36;

        // Harbor Daylight backdrop (bright sunlit Mediterranean coastal sky for daylight contrast testing!)
        vec3 hLow = vec3(0.76, 0.72, 0.66);
        vec3 hMid = vec3(0.68, 0.80, 0.90);
        vec3 hTop = vec3(0.36, 0.60, 0.84);
        vec3 harbor = mix(hLow, hMid, smoothstep(0.40, 0.56, h));
        harbor = mix(harbor, hTop, smoothstep(0.56, 0.92, h));
        vec3 sunDir = normalize(vec3(-0.46, 0.56, -0.68));
        float sunGlow = pow(max(0.0, dot(normalize(vDir), sunDir)), 14.0);
        harbor += vec3(1.0, 0.88, 0.68) * (horizon * 0.24 + sunGlow * 0.58);

        gl_FragColor = vec4(mix(cyber, harbor, uHarbor), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Shadow-receiving ground deck
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x161f2d,
    roughness: 0.72,
    metalness: 0.18,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Subtle range grid & distance rings overlay on floor
  const gridMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uHarbor },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float uHarbor;
      float grid(vec2 p, float scale, float w) {
        vec2 g = abs(fract(p * scale - 0.5) - 0.5) / max(fwidth(p * scale) * w, vec2(0.001));
        return 1.0 - clamp(min(g.x, g.y), 0.0, 1.0);
      }
      void main() {
        vec2 p = vWorld.xz;
        float dist = length(p);
        float fade = 1.0 - smoothstep(4.5, 16.0, dist);
        float major = grid(p, 0.5, 1.35);
        float minor = grid(p, 2.0, 0.9) * 0.35;
        float padPrimary = exp(-pow((length(p) - 0.78) * 32.0, 2.0));
        float padRear = exp(-pow((length(p - vec2(0.0, -4.2)) - 0.72) * 28.0, 2.0)) * 0.75;
        vec3 colCyber = vec3(0.24, 0.86, 1.0);
        vec3 colHarbor = vec3(0.46, 0.36, 0.26);
        vec3 col = mix(colCyber, colHarbor, uHarbor);
        float a = clamp((major * 0.22 + minor * 0.12 + padPrimary * 0.58 + padRear * 0.42) * fade, 0.0, 0.75);
        if (a < 0.005) discard;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
  });
  const gridOverlay = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), gridMat);
  gridOverlay.rotation.x = -Math.PI / 2;
  gridOverlay.position.y = 0.004;
  scene.add(gridOverlay);

  // Architectural range bay framing (flanking cover walls & pillars for scale/depth contrast)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x222c3c, roughness: 0.78, metalness: 0.22 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.54, metalness: 0.42 });
  const bayProps = new THREE.Group();
  for (const side of [-1, 1]) {
    const pillarA = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.4, 0.55), wallMat);
    pillarA.position.set(side * 4.4, 2.2, -1.6);
    pillarA.castShadow = pillarA.receiveShadow = true;
    bayProps.add(pillarA);

    const pillarB = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.2, 0.65), wallMat);
    pillarB.position.set(side * 5.2, 2.6, -6.8);
    pillarB.castShadow = pillarB.receiveShadow = true;
    bayProps.add(pillarB);

    const cover = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.12, 0.72), trimMat);
    cover.position.set(side * 3.1, 0.56, -2.5);
    cover.castShadow = cover.receiveShadow = true;
    bayProps.add(cover);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.5, 4.2, 0.5), wallMat);
  backWall.position.set(0, 2.1, -9.8);
  backWall.receiveShadow = true;
  bayProps.add(backWall);
  scene.add(bayProps);

  // Subtle eye-level sightline corridor side brackets (y = 0.8m .. 1.8m)
  const corridorMat = new THREE.MeshBasicMaterial({
    color: 0x4ae8ff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const corridorGroup = new THREE.Group();
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.0, 0.018), corridorMat);
    post.position.set(s * 1.48, 1.30, -0.05);
    corridorGroup.add(post);
    for (const y of [0.80, 1.80]) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.016), corridorMat);
      tick.position.set(s * 1.41, y, -0.05);
      corridorGroup.add(tick);
    }
  }
  scene.add(corridorGroup);

  const cyberGround = new THREE.Color(0x141d2b);
  const harborGround = new THREE.Color(0xb8a894);
  const cyberWall = new THREE.Color(0x1f2a3b);
  const harborWall = new THREE.Color(0xc5b49e);
  const cyberTrim = new THREE.Color(0x364960);
  const harborTrim = new THREE.Color(0x9f8b75);
  const cyberFog = new THREE.Color(0x0b1524);
  const harborFog = new THREE.Color(0xd2d7d6);

  let targetHarbor = 0;

  function setBackdrop(mode, snap = false) {
    targetHarbor = mode === 'harbor' ? 1 : 0;
    if (snap) {
      uHarbor.value = targetHarbor;
      syncColors();
    }
  }

  function syncColors() {
    const h = uHarbor.value;
    groundMat.color.copy(cyberGround).lerp(harborGround, h);
    groundMat.roughness = THREE.MathUtils.lerp(0.56, 0.88, h);
    wallMat.color.copy(cyberWall).lerp(harborWall, h);
    trimMat.color.copy(cyberTrim).lerp(harborTrim, h);
    fog.color.copy(cyberFog).lerp(harborFog, h);
    fog.density = THREE.MathUtils.lerp(0.024, 0.012, h);

    hemi.color.setHex(h > 0.5 ? 0xe0eef8 : 0xc2dcff);
    hemi.groundColor.setHex(h > 0.5 ? 0x9c8b76 : 0x262838);
    hemi.intensity = THREE.MathUtils.lerp(1.35, 1.95, h);

    keyLight.color.setHex(h > 0.5 ? 0xfff0d4 : 0xdfefff);
    keyLight.intensity = THREE.MathUtils.lerp(2.25, 3.45, h);
    rimCool.color.setHex(h > 0.5 ? 0xaad4f5 : 0x4ee2ff);
    rimCool.intensity = THREE.MathUtils.lerp(1.35, 0.72, h);
    rimWarm.color.setHex(h > 0.5 ? 0xffd6a6 : 0xff7ca8);
    rimWarm.intensity = THREE.MathUtils.lerp(0.72, 0.45, h);
    corridorMat.color.setHex(h > 0.5 ? 0x2a6678 : 0x4ae8ff);
  }

  function update(dt) {
    uTime.value = (uTime.value + dt) % 120;
    if (Math.abs(uHarbor.value - targetHarbor) > 0.001) {
      uHarbor.value = damp(uHarbor.value, targetHarbor, 7.5, dt);
      syncColors();
    }
  }

  syncColors();
  return { setBackdrop, update };
}

// ---------------------------------------------------------------------------
// Pooled Muzzle Tracer + Target-Local 35ms Hit-Flash (NEVER touches shared bot material!)
// ---------------------------------------------------------------------------
function createShotVisuals(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const tracerMat = new THREE.MeshBasicMaterial({
    color: 0xffc864,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const tracerGeo = new THREE.CylinderGeometry(0.010, 0.004, 1, 6);
  const tracer = new THREE.Mesh(tracerGeo, tracerMat);
  tracer.visible = false;
  group.add(tracer);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const flashSphere = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), flashMat);
  flashSphere.visible = false;
  group.add(flashSphere);

  const up = new THREE.Vector3(0, 1, 0);
  const diff = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const white = new THREE.Color(0xffffff);
  let tracerAge = 1;
  let flashAge = 1;
  const TRACER_LIFE = 0.095;
  const FLASH_LIFE = 0.045;

  function fire(from, to, colorHex) {
    diff.subVectors(to, from);
    const len = Math.max(0.05, diff.length());
    mid.addVectors(from, to).multiplyScalar(0.5);
    tracer.position.copy(mid);
    tracer.quaternion.setFromUnitVectors(up, diff.multiplyScalar(1 / len));
    tracer.scale.set(1, len, 1);
    tracerMat.color.set(colorHex);
    tracerMat.opacity = 0.92;
    tracer.visible = true;
    tracerAge = 0;

    flashSphere.position.copy(to);
    flashSphere.scale.setScalar(0.55);
    flashMat.color.set(colorHex).lerp(white, 0.65);
    flashMat.opacity = 0.95;
    flashSphere.visible = true;
    flashAge = 0;
  }

  function update(dt) {
    if (tracerAge < TRACER_LIFE) {
      tracerAge += dt;
      const t = clamp(tracerAge / TRACER_LIFE, 0, 1);
      tracerMat.opacity = (1 - t) * (1 - t) * 0.92;
      tracer.visible = t < 1;
    }
    if (flashAge < FLASH_LIFE) {
      flashAge += dt;
      const t = clamp(flashAge / FLASH_LIFE, 0, 1);
      flashSphere.scale.setScalar(0.55 + t * 1.45);
      flashMat.opacity = (1 - t) * 0.95;
      flashSphere.visible = t < 1;
    }
  }

  function clear() {
    tracerAge = TRACER_LIFE;
    flashAge = FLASH_LIFE;
    tracer.visible = false;
    flashSphere.visible = false;
  }

  return { fire, update, clear };
}

// ---------------------------------------------------------------------------
// Sightline Chest Marker Badge (on rear strafing bot)
// ---------------------------------------------------------------------------
function createTargetBadge() {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x3ef2a8,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.155, 4), mat);
  ring.position.set(0, 1.32, 0.22);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.036, 12), mat);
  dot.position.set(0, 0, 0.002);
  ring.add(dot);
  return ring;
}

// ---------------------------------------------------------------------------
// Main Kill-Finisher Lab Controller
// ---------------------------------------------------------------------------
function initKillDemo() {
  const canvas = document.getElementById('kill-demo-canvas');
  if (!canvas) return;

  const archetypes = KILL_FX_ARCHETYPES.map(normalizeArchetypeMeta);
  const byId = new Map(archetypes.map((a) => [a.id, a]));

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.08, 120);
  const bay = createFiringBay(scene);

  // Real EmberQuay bot rigs (shared material — NEVER mutate bot materials!)
  const botKit = createBotModelKit();
  const primaryBot = botKit.create(0);
  primaryBot.root.position.set(0, 0, 0);
  primaryBot.root.rotation.y = 0;
  scene.add(primaryBot.root);

  const sightlineBot = botKit.create(3);
  sightlineBot.root.position.set(0, 0, -4.2);
  sightlineBot.root.rotation.y = 0;
  const sightlineBadge = createTargetBadge();
  sightlineBot.root.add(sightlineBadge);
  scene.add(sightlineBot.root);

  // Pooled Kill-Finisher VFX & Procedural WebAudio SFX
  const fxRoot = new THREE.Group();
  fxRoot.name = 'KillFinisherFX';
  scene.add(fxRoot);
  const fxSystem = createKillFinisherSystem(fxRoot, { maxConcurrent: 6, quality: 'full' });
  const shotVisuals = createShotVisuals(scene);
  const audio = createKillFinisherAudio({ volume: 0.58 });

  // Parse optional URL params for deterministic verification / direct links
  const params = new URLSearchParams(window.location.search);
  const paramArch = params.get('archetype');
  const paramBackdrop = params.get('backdrop') === 'harbor' ? 'harbor' : 'cyber';
  const paramQuality = ['full', 'clean', 'off'].includes(params.get('quality')) ? params.get('quality') : 'full';
  const paramHead = params.get('head') === '1' || params.get('head') === 'true';
  const paramStreak = clamp(Number(params.get('streak')) || 1, 1, 5);
  const paramPaused = params.get('paused') === '1';

  const state = {
    archetypeId: byId.has(paramArch) ? paramArch : archetypes[0].id,
    head: paramHead,
    streak: paramStreak,
    backdrop: paramBackdrop,
    quality: paramQuality,
    timeScale: 1,
    paused: paramPaused,
    sightlineVisible: true,
    audioMuted: false,
    volume: 0.58,
    simClock: 0,
    killGen: 0,
    activeElapsed: -1,
    activeDuration: 0.85,
    freezeRemaining: 0,
    respawnTimer: 0,
    hitmarkTimer: 0,
    bannerTimer: 0,
    camKick: 0,
    aceChainActive: false,
    aceChainStep: 0,
    aceChainCooldown: 0,
    fps: 60,
    fpsAccum: 0,
    fpsCount: 0,
    lastDrawCalls: 0,
    lastTriangles: 0,
  };

  const orbit = {
    yaw: DEFAULT_ORBIT.yaw,
    pitch: DEFAULT_ORBIT.pitch,
    dist: DEFAULT_ORBIT.dist,
    targetYaw: DEFAULT_ORBIT.yaw,
    targetPitch: DEFAULT_ORBIT.pitch,
    targetDist: DEFAULT_ORBIT.dist,
    dragging: false,
    moved: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    pointerId: null,
  };

  // DOM References
  const archListEl = document.getElementById('kd-arch-list');
  const backdropBtns = [...document.querySelectorAll('[data-backdrop-btn]')];
  const qualityBtns = [...document.querySelectorAll('[data-quality-btn]')];
  const timescaleBtns = [...document.querySelectorAll('[data-timescale]')];
  const fireBtn = document.getElementById('kd-fire-btn');
  const chainBtn = document.getElementById('kd-chain-btn');
  const bodyBtn = document.getElementById('kd-body-btn');
  const headBtn = document.getElementById('kd-head-btn');
  const sightlineBtn = document.getElementById('kd-sightline-btn');
  const camResetBtn = document.getElementById('kd-cam-reset-btn');
  const pauseBtn = document.getElementById('kd-pause-btn');
  const stepBtn = document.getElementById('kd-step-btn');
  const muteBtn = document.getElementById('kd-mute-btn');
  const volumeSlider = document.getElementById('kd-volume');
  const waveCanvas = document.getElementById('kd-wave-canvas');
  const waveCtx = waveCanvas?.getContext('2d');
  const peakDbEl = document.getElementById('kd-peak-db');
  const hitmarkEl = document.getElementById('kd-hitmark');
  const bannerEl = document.getElementById('kd-banner');
  const bannerStreakEl = document.getElementById('kd-banner-streak');
  const bannerTitleEl = document.getElementById('kd-banner-title');
  const bannerPillEl = document.getElementById('kd-banner-pill');

  const stagePills = {
    impact: document.querySelector('[data-stage-pill="impact"]'),
    motif: document.querySelector('[data-stage-pill="motif"]'),
    clear: document.querySelector('[data-stage-pill="clear"]'),
  };
  const stageBars = {
    impact: document.getElementById('kd-bar-impact'),
    motif: document.getElementById('kd-bar-motif'),
    clear: document.getElementById('kd-bar-clear'),
  };
  const elapsedMsEl = document.getElementById('kd-elapsed-ms');
  const statCallsEl = document.getElementById('kd-stat-calls');
  const statParticlesEl = document.getElementById('kd-stat-particles');
  const statSightlineEl = document.getElementById('kd-stat-sightline');
  const statStreakEl = document.getElementById('kd-stat-streak');
  const statFpsEl = document.getElementById('kd-stat-fps');

  // Pre-allocated scratch vectors (zero per-frame / per-trigger GC)
  const _targetPos = new THREE.Vector3(0, 0, 0);
  const _hitPoint = new THREE.Vector3(0, 1.18, 0.08);
  const _muzzlePos = new THREE.Vector3();
  const _camTarget = new THREE.Vector3(0, 1.24, -0.35);
  const _camRight = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _camFwd = new THREE.Vector3();
  const _orbitOffset = new THREE.Vector3();

  function renderArchetypeCards() {
    archListEl.innerHTML = '';
    archetypes.forEach((item, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kd-arch-btn' + (item.id === state.archetypeId ? ' is-active' : '');
      btn.dataset.archId = item.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(item.id === state.archetypeId));
      btn.innerHTML = `
        <span class="kd-arch-key">${index + 1}</span>
        <span class="kd-arch-meta">
          <span class="kd-arch-title">${archName(item)}</span>
          <span class="kd-arch-skin">${archSkin(item)}</span>
        </span>
        <span class="kd-swatches" aria-hidden="true">
          ${item.swatches.map((hex) => `<i class="kd-swatch" style="background:${hex}"></i>`).join('')}
        </span>
      `;
      btn.addEventListener('click', () => {
        state.aceChainActive = false;
        setArchetype(item.id);
        triggerKill({ clearFirst: true });
      });
      archListEl.appendChild(btn);
    });
  }

  function syncUiState() {
    document.body.dataset.backdrop = state.backdrop;
    for (const btn of backdropBtns) {
      btn.classList.toggle('is-active', btn.dataset.backdropBtn === state.backdrop);
    }
    for (const btn of qualityBtns) {
      btn.classList.toggle('is-active', btn.dataset.qualityBtn === state.quality);
    }
    for (const btn of timescaleBtns) {
      btn.classList.toggle('is-active', Number(btn.dataset.timescale) === state.timeScale);
    }
    for (const btn of archListEl.querySelectorAll('.kd-arch-btn')) {
      const active = btn.dataset.archId === state.archetypeId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    }
    bodyBtn.classList.toggle('is-active', !state.head);
    headBtn.classList.toggle('is-active', state.head);
    headBtn.classList.toggle('is-hot', state.head);
    sightlineBtn.classList.toggle('is-active', state.sightlineVisible);
    sightlineBtn.textContent = t(state.sightlineVisible ? 'kd.sightlineOn' : 'kd.sightlineOff');
    pauseBtn.classList.toggle('is-active', state.paused);
    pauseBtn.innerHTML = `${t(state.paused ? 'kd.resume' : 'kd.pause')} <kbd>P</kbd>`;
    chainBtn.classList.toggle('is-active', state.aceChainActive);
    muteBtn.classList.toggle('is-hot', state.audioMuted);
    muteBtn.textContent = t(state.audioMuted ? 'kd.soundMuted' : 'kd.soundOn');
    statStreakEl.textContent = `${state.streak}×`;
  }

  function setArchetype(idOrIndex) {
    let nextId = null;
    if (typeof idOrIndex === 'number' && Number.isInteger(idOrIndex)) {
      const idx = idOrIndex >= 1 && idOrIndex <= archetypes.length ? idOrIndex - 1 : idOrIndex;
      nextId = archetypes[idx]?.id ?? null;
    } else if (typeof idOrIndex === 'string' && byId.has(idOrIndex)) {
      nextId = idOrIndex;
    }
    if (!nextId) return;
    state.archetypeId = nextId;
    syncUiState();
  }

  function setHeadshot(enabled) {
    state.head = Boolean(enabled);
    syncUiState();
  }

  function setStreak(n) {
    state.streak = clamp(Math.floor(Number(n) || 1), 1, 5);
    syncUiState();
  }

  function setBackdrop(mode, snap = false) {
    state.backdrop = mode === 'harbor' ? 'harbor' : 'cyber';
    bay.setBackdrop(state.backdrop, snap);
    syncUiState();
  }

  function setQuality(mode) {
    if (!['full', 'clean', 'off'].includes(mode)) return;
    state.quality = mode;
    fxSystem.setQuality(mode);
    syncUiState();
  }

  function setTimeScale(scale) {
    const next = clamp(Number(scale) || 1, 0.05, 2);
    state.timeScale = next;
    syncUiState();
  }

  function setPaused(paused) {
    state.paused = Boolean(paused);
    syncUiState();
  }

  function setSightlineTarget(enabled) {
    state.sightlineVisible = Boolean(enabled);
    sightlineBot.root.visible = state.sightlineVisible;
    syncUiState();
  }

  function resetCamera(snap = false) {
    orbit.targetYaw = DEFAULT_ORBIT.yaw;
    orbit.targetPitch = DEFAULT_ORBIT.pitch;
    orbit.targetDist = DEFAULT_ORBIT.dist;
    if (snap) {
      orbit.yaw = orbit.targetYaw;
      orbit.pitch = orbit.targetPitch;
      orbit.dist = orbit.targetDist;
    }
  }

  function setOrbit({ yaw, pitch, dist } = {}, snap = true) {
    if (Number.isFinite(yaw)) orbit.targetYaw = yaw;
    if (Number.isFinite(pitch)) orbit.targetPitch = clamp(pitch, -0.22, 0.68);
    if (Number.isFinite(dist)) orbit.targetDist = clamp(dist, DEFAULT_ORBIT.minDist, DEFAULT_ORBIT.maxDist);
    if (snap) {
      orbit.yaw = orbit.targetYaw;
      orbit.pitch = orbit.targetPitch;
      orbit.dist = orbit.targetDist;
    }
  }

  function updateCameraTransform() {
    const cosP = Math.cos(orbit.pitch);
    _orbitOffset.set(
      Math.sin(orbit.yaw) * cosP * orbit.dist,
      Math.sin(orbit.pitch) * orbit.dist,
      Math.cos(orbit.yaw) * cosP * orbit.dist,
    );
    camera.position.copy(_camTarget).add(_orbitOffset);
    camera.position.y = Math.max(0.42, camera.position.y);
    camera.lookAt(_camTarget);
    if (state.camKick > 0.0001) {
      camera.rotateX(state.camKick);
    }
    camera.updateMatrixWorld();
  }

  function showBanner(meta, head, streak) {
    bannerEl.style.setProperty('--banner-accent', meta.accent);
    bannerEl.style.setProperty('--banner-glow', `${meta.accent}66`);
    bannerStreakEl.textContent = `${streak}×`;
    bannerTitleEl.textContent = `${t(`kd.streak.${clamp(streak, 1, 5)}`)} · ${archName(meta)}`;
    bannerPillEl.hidden = !head;
    bannerEl.classList.add('is-visible');
    state.bannerTimer = 1.15;
  }

  function triggerKill({
    archetypeId = state.archetypeId,
    head = state.head,
    streak = state.streak,
    silent = false,
    clearFirst = false,
  } = {}) {
    const meta = byId.get(archetypeId) ?? archetypes[0];
    if (meta.id !== state.archetypeId) state.archetypeId = meta.id;
    state.head = Boolean(head);
    state.streak = clamp(Math.floor(streak) || 1, 1, 5);
    if (clearFirst) {
      fxSystem.clear();
      shotVisuals.clear();
    }

    // Ensure target dummy is standing & ready for a clean impact frame
    primaryBot.root.visible = true;
    primaryBot.collapse(null, 0);
    primaryBot.pose({ aim: 0.45, idle: state.simClock, motion: false });
    state.freezeRemaining = 0.036;

    // Compute tracer start from lower-right camera space
    updateCameraTransform();
    _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _camFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _muzzlePos.copy(camera.position)
      .addScaledVector(_camRight, 0.34)
      .addScaledVector(_camUp, -0.24)
      .addScaledVector(_camFwd, 0.72);
    _hitPoint.set(0, state.head ? 1.62 : 1.15, 0.12);
    shotVisuals.fire(_muzzlePos, _hitPoint, meta.accent);

    // Micro tactile camera kick (<= 0.25 deg) & crosshair confirm pulse
    state.camKick = state.head ? 0.0042 : 0.0028;
    state.hitmarkTimer = 0.14;
    hitmarkEl.classList.toggle('is-head', state.head);
    hitmarkEl.classList.add('is-hit');

    const gen = ++state.killGen;
    const res = fxSystem.trigger({
      archetypeId: meta.id,
      weapon: meta.weapon,
      style: meta.style,
      position: _targetPos,
      hitPoint: _hitPoint,
      cameraPosition: camera.position,
      head: state.head,
      streak: state.streak,
      onCorpseHide: () => {
        if (gen === state.killGen) primaryBot.root.visible = false;
      },
    });

    const dur = Number.isFinite(res?.duration) ? res.duration : 0.85;
    if (dur > 0) {
      state.activeElapsed = 0;
      state.activeDuration = dur;
      state.respawnTimer = dur + 0.36;
    } else {
      state.activeElapsed = -1;
      state.respawnTimer = 0;
    }

    if (!silent && !state.audioMuted) {
      audio.unlock();
      audio.play({
        archetypeId: meta.id,
        weapon: meta.weapon,
        style: meta.style,
        head: state.head,
        streak: state.streak,
      });
    }

    showBanner(meta, state.head, state.streak);
    syncUiState();
    if (state.paused) {
      fxSystem.update(0, camera.position);
      renderScene();
      updateTelemetry();
    }
    return res;
  }

  function startAceChain() {
    if (state.aceChainActive) {
      state.aceChainActive = false;
      syncUiState();
      return;
    }
    state.paused = false;
    state.aceChainActive = true;
    state.aceChainStep = 1;
    state.aceChainCooldown = 0.88;
    triggerKill({ streak: 1, head: state.head });
  }

  // Viewport Sizing (offsets center cleanly away from left dock on desktop)
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;

  function handleResize() {
    viewW = Math.max(1, window.innerWidth);
    viewH = Math.max(1, window.innerHeight);
    renderer.setSize(viewW, viewH, false);
    camera.aspect = viewW / viewH;
    if (viewW > 720) {
      const dockW = viewW > 960 ? 312 : 268;
      camera.setViewOffset(viewW, viewH, -dockW * 0.48, 0, viewW, viewH);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', handleResize);

  // Zero-Pointer-Lock Canvas Interactions (Click = Fire & Kill, Drag = Orbit, Wheel = Zoom)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    orbit.dragging = true;
    orbit.moved = false;
    orbit.pointerId = e.pointerId;
    orbit.downX = orbit.lastX = e.clientX;
    orbit.downY = orbit.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!orbit.dragging || e.pointerId !== orbit.pointerId) return;
    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    if (!orbit.moved && Math.hypot(e.clientX - orbit.downX, e.clientY - orbit.downY) > 5) {
      orbit.moved = true;
      canvas.classList.add('is-dragging');
    }
    if (orbit.moved) {
      orbit.targetYaw -= dx * 0.0072;
      orbit.targetPitch = clamp(orbit.targetPitch + dy * 0.0056, -0.18, 0.68);
    }
  });

  const endPointer = (e) => {
    if (!orbit.dragging || (orbit.pointerId !== null && e.pointerId !== orbit.pointerId)) return;
    const wasClick = !orbit.moved;
    orbit.dragging = false;
    orbit.pointerId = null;
    canvas.classList.remove('is-dragging');
    if (wasClick) triggerKill();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0010);
    orbit.targetDist = clamp(orbit.targetDist * factor, DEFAULT_ORBIT.minDist, DEFAULT_ORBIT.maxDist);
  }, { passive: false });

  canvas.addEventListener('dblclick', () => resetCamera(false));

  // Wire Control Buttons
  for (const btn of backdropBtns) {
    btn.addEventListener('click', () => setBackdrop(btn.dataset.backdropBtn));
  }
  for (const btn of qualityBtns) {
    btn.addEventListener('click', () => setQuality(btn.dataset.qualityBtn));
  }
  for (const btn of timescaleBtns) {
    btn.addEventListener('click', () => setTimeScale(Number(btn.dataset.timescale)));
  }
  fireBtn.addEventListener('click', () => {
    state.aceChainActive = false;
    triggerKill();
  });
  chainBtn.addEventListener('click', startAceChain);
  bodyBtn.addEventListener('click', () => setHeadshot(false));
  headBtn.addEventListener('click', () => setHeadshot(true));
  sightlineBtn.addEventListener('click', () => setSightlineTarget(!state.sightlineVisible));
  camResetBtn.addEventListener('click', () => resetCamera(false));
  pauseBtn.addEventListener('click', () => setPaused(!state.paused));
  stepBtn.addEventListener('click', () => {
    setPaused(true);
    stepSimulation(16.6667 / 1000, 16.6667 / 1000);
    renderScene();
    updateTelemetry();
  });
  muteBtn.addEventListener('click', () => {
    state.audioMuted = !state.audioMuted;
    audio.setMuted(state.audioMuted);
    syncUiState();
  });
  volumeSlider.addEventListener('input', () => {
    state.volume = clamp(Number(volumeSlider.value) || 0, 0, 1);
    audio.setVolume(state.volume);
    if (state.volume > 0 && state.audioMuted) {
      state.audioMuted = false;
      audio.setMuted(false);
      syncUiState();
    }
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const key = e.key.toLowerCase();
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        state.aceChainActive = false;
        triggerKill();
      }
    } else if (key >= '1' && key <= String(archetypes.length)) {
      state.aceChainActive = false;
      setArchetype(Number(key));
      triggerKill({ clearFirst: true });
    } else if (key === 'h') {
      setHeadshot(!state.head);
    } else if (key === 'c') {
      startAceChain();
    } else if (key === 'p') {
      setPaused(!state.paused);
    } else if (key === '.') {
      setPaused(true);
      stepSimulation(16.6667 / 1000, 16.6667 / 1000);
      renderScene();
      updateTelemetry();
    } else if (key === 'm') {
      state.audioMuted = !state.audioMuted;
      audio.setMuted(state.audioMuted);
      syncUiState();
    }
  });

  // Simulation Step (deterministic for both real-time & stepMs headless capture)
  function stepSimulation(simDt, realDt) {
    orbit.yaw = damp(orbit.yaw, orbit.targetYaw, 11, realDt);
    orbit.pitch = damp(orbit.pitch, orbit.targetPitch, 11, realDt);
    orbit.dist = damp(orbit.dist, orbit.targetDist, 11, realDt);
    state.camKick = damp(state.camKick, 0, 24, realDt);
    updateCameraTransform();

    bay.update(realDt);

    if (simDt <= 0) {
      fxSystem.update(0, camera.position);
      return;
    }

    state.simClock += simDt;

    // Target-local hit-flash pose freeze (~36ms), never freezing global scene or rear bot!
    if (state.freezeRemaining > 0) {
      state.freezeRemaining = Math.max(0, state.freezeRemaining - simDt);
    } else if (primaryBot.root.visible) {
      primaryBot.pose({ aim: 0.45, idle: state.simClock * 2.1, motion: false });
    }

    // Rear live sightline target strafing gently behind z = -4.2
    if (state.sightlineVisible) {
      const strafeX = Math.sin(state.simClock * 1.45) * 1.18;
      sightlineBot.root.position.set(strafeX, 0, -4.2);
      sightlineBot.pose({
        stride: state.simClock * 5.2,
        gait: 0.65,
        aim: 0.55,
        idle: state.simClock * 2.0,
        motion: false,
      });
      sightlineBadge.rotation.z = state.simClock * 0.85;
    }

    shotVisuals.update(simDt);
    fxSystem.update(simDt, camera.position);

    if (state.activeElapsed >= 0) {
      state.activeElapsed += simDt;
      if (state.activeElapsed > state.activeDuration + 0.45) {
        state.activeElapsed = -1;
      }
    }

    if (state.respawnTimer > 0) {
      state.respawnTimer -= simDt;
      if (state.respawnTimer <= 0) {
        primaryBot.root.visible = true;
        primaryBot.collapse(null, 0);
        primaryBot.pose({ aim: 0.45, idle: state.simClock * 2.1, motion: false });
      }
    }

    if (state.hitmarkTimer > 0) {
      state.hitmarkTimer -= realDt;
      if (state.hitmarkTimer <= 0) hitmarkEl.classList.remove('is-hit');
    }

    if (state.bannerTimer > 0) {
      state.bannerTimer -= realDt;
      if (state.bannerTimer <= 0) bannerEl.classList.remove('is-visible');
    }

    // 1x -> 5x Auto Ace Chain progression
    if (state.aceChainActive) {
      state.aceChainCooldown -= simDt;
      if (state.aceChainCooldown <= 0) {
        state.aceChainStep++;
        if (state.aceChainStep <= 5) {
          state.aceChainCooldown = state.aceChainStep === 5 ? 1.25 : 0.82;
          triggerKill({ streak: state.aceChainStep, head: state.head || state.aceChainStep === 5 });
        } else {
          state.aceChainActive = false;
          syncUiState();
        }
      }
    }
  }

  function renderScene() {
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.render(scene, camera);
    state.lastDrawCalls = renderer.info.render.calls;
    state.lastTriangles = renderer.info.render.triangles;
  }

  function currentStageLabel(ms) {
    if (ms < 0) return 'idle';
    if (ms <= 45) return 'impact';
    if (ms <= 380) return 'motif';
    return 'clear';
  }

  function updateTelemetry() {
    const ms = state.activeElapsed >= 0 ? Math.round(state.activeElapsed * 1000) : 0;
    const stage = currentStageLabel(state.activeElapsed >= 0 ? state.activeElapsed * 1000 : -1);
    elapsedMsEl.textContent = `${ms} ms`;

    stagePills.impact.classList.toggle('is-active', stage === 'impact');
    stagePills.motif.classList.toggle('is-active', stage === 'motif');
    stagePills.clear.classList.toggle('is-active', stage === 'clear');

    stageBars.impact.style.width = `${state.activeElapsed < 0 ? 0 : clamp((ms / 45) * 100, 0, 100)}%`;
    stageBars.motif.style.width = `${state.activeElapsed < 0 ? 0 : clamp(((ms - 45) / 335) * 100, 0, 100)}%`;
    stageBars.clear.style.width = `${state.activeElapsed < 0 ? 0 : clamp(((ms - 380) / 470) * 100, 0, 100)}%`;

    const stats = fxSystem.getStats();
    statCallsEl.textContent = String(state.lastDrawCalls);
    statParticlesEl.textContent = String(stats.activeParticles ?? 0);

    const alpha = Number(stats.maxSightlineOpacity ?? 0);
    statSightlineEl.textContent = alpha.toFixed(2);
    statSightlineEl.classList.toggle('is-ok', alpha <= 0.12);
    statSightlineEl.classList.toggle('is-warn', alpha > 0.12 && alpha <= 0.35);
    statSightlineEl.classList.toggle('is-bad', alpha > 0.35);

    statFpsEl.textContent = String(Math.round(state.fps));

    // Audio Oscilloscope & Peak dBFS
    if (waveCtx && waveCanvas) {
      const meter = audio.getMeter?.();
      const w = waveCanvas.width;
      const h = waveCanvas.height;
      waveCtx.clearRect(0, 0, w, h);
      waveCtx.strokeStyle = 'rgba(140, 210, 240, 0.18)';
      waveCtx.beginPath();
      waveCtx.moveTo(0, h * 0.5);
      waveCtx.lineTo(w, h * 0.5);
      waveCtx.stroke();

      const wf = meter?.waveform;
      if (wf && wf.length) {
        waveCtx.strokeStyle = state.backdrop === 'harbor' ? '#f4ad68' : '#42e8ff';
        waveCtx.lineWidth = 1.5;
        waveCtx.beginPath();
        for (let i = 0; i < wf.length; i++) {
          const x = (i / (wf.length - 1)) * w;
          const y = h * 0.5 - clamp(wf[i], -1, 1) * (h * 0.44);
          if (i === 0) waveCtx.moveTo(x, y);
          else waveCtx.lineTo(x, y);
        }
        waveCtx.stroke();
      }
      const peakDb = meter?.peakDb;
      peakDbEl.textContent = Number.isFinite(peakDb) && peakDb > -90 ? `${peakDb.toFixed(1)} dB` : '-∞ dB';
    }
  }

  // Deterministic Programmatic API for Automated Visual Filmstrips (Zero Pointer Lock!)
  window.__KILL_DEMO__ = {
    trigger: (opts = {}) => triggerKill({ silent: true, ...opts }),
    setArchetype,
    setHeadshot,
    setStreak,
    setBackdrop: (mode) => setBackdrop(mode, true),
    setQuality,
    setTimeScale,
    setPaused,
    setSightlineTarget,
    setOrbit,
    resetCamera: () => resetCamera(true),
    clear: () => {
      fxSystem.clear();
      shotVisuals.clear();
      primaryBot.root.visible = true;
      state.activeElapsed = -1;
      state.respawnTimer = 0;
      renderScene();
      updateTelemetry();
    },
    stepMs: (ms) => {
      const total = Math.max(0, Number(ms) || 0);
      const step = 16.6667;
      let rem = total;
      if (total === 0) {
        stepSimulation(0, 0);
      } else {
        while (rem > 1e-4) {
          const chunk = Math.min(rem, step);
          stepSimulation(chunk / 1000, chunk / 1000);
          rem -= chunk;
        }
      }
      renderScene();
      updateTelemetry();
      return window.__KILL_DEMO__.getState();
    },
    getState: () => ({
      archetypeId: state.archetypeId,
      head: state.head,
      streak: state.streak,
      backdrop: state.backdrop,
      quality: state.quality,
      timeScale: state.timeScale,
      paused: state.paused,
      sightlineVisible: state.sightlineVisible,
      primaryVisible: primaryBot.root.visible,
      elapsedMs: state.activeElapsed >= 0 ? Math.round(state.activeElapsed * 1000) : 0,
      stage: currentStageLabel(state.activeElapsed >= 0 ? state.activeElapsed * 1000 : -1),
      stats: fxSystem.getStats(),
      drawCalls: state.lastDrawCalls,
      triangles: state.lastTriangles,
      audioMuted: state.audioMuted,
      volume: state.volume,
      aceChainActive: state.aceChainActive,
    }),
  };

  const langBtns = [...document.querySelectorAll('[data-kd-lang]')];
  function applyLocale() {
    const lang = getLocale();
    document.title = t('kd.docTitle');
    for (const el of document.querySelectorAll('[data-kd-i18n]')) {
      el.textContent = t(el.dataset.kdI18n);
    }
    for (const el of document.querySelectorAll('[data-kd-aria]')) {
      el.setAttribute('aria-label', t(el.dataset.kdAria));
    }
    for (const btn of langBtns) {
      const active = btn.dataset.kdLang === lang;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    renderArchetypeCards();
    syncUiState();
    const activeMeta = byId.get(state.archetypeId) ?? archetypes[0];
    if (activeMeta) {
      bannerTitleEl.textContent = `${t(`kd.streak.${clamp(state.streak, 1, 5)}`)} · ${archName(activeMeta)}`;
    }
  }
  for (const btn of langBtns) {
    btn.addEventListener('click', () => setLocale(btn.dataset.kdLang));
  }
  onLocaleChange(applyLocale);

  // Initial Setup & First Frame
  applyLocale();
  setBackdrop(state.backdrop, true);
  setQuality(state.quality);
  setSightlineTarget(true);
  handleResize();
  updateCameraTransform();
  primaryBot.pose({ aim: 0.45, idle: 0, motion: false });
  sightlineBot.pose({ gait: 0.65, aim: 0.55, idle: 0, motion: false });
  renderScene();
  updateTelemetry();
  document.documentElement.dataset.killDemoReady = '1';

  let lastNow = performance.now();
  function frame(now) {
    const rawDt = clamp((now - lastNow) / 1000, 0, 0.05);
    lastNow = now;
    if (rawDt > 0) {
      state.fpsAccum += rawDt;
      state.fpsCount++;
      if (state.fpsAccum >= 0.4) {
        state.fps = state.fpsCount / state.fpsAccum;
        state.fpsAccum = 0;
        state.fpsCount = 0;
      }
    }
    const simDt = state.paused ? 0 : rawDt * state.timeScale;
    stepSimulation(simDt, rawDt);
    renderScene();
    updateTelemetry();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

initKillDemo();
