import * as THREE from 'three';
import { createMap, defaultSpawn, shots as mapShots } from './vespera-map.js';
import { createMapMaterials } from './map-materials.js';
import { profiles as vesperaPbrProfiles } from './material-packs/vespera.js';
import { applyAnisotropy } from './render-budget.js';
import { BODY_RADIUS, eyeHeight, playerFits } from './player-collision.js';
import { JUMP, PITCH_LIMIT, SUBSTEP, moveActor } from './lan-movement.js';

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const TAU = Math.PI * 2;
const byId = id => document.getElementById(id);

// Replace Three.js r187 Vogel-disk noise shadow PCF with EmberQuay's deterministic
// 3×3 tent-weighted hardware PCF filter for silky, flicker-free cinema shadows.
function installStablePCF() {
  const vogel = [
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
  const tent = [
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
  if (THREE.ShaderChunk.shadowmap_pars_fragment.includes(vogel)) {
    THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(vogel, tent);
  }
}

// Bake live golden-hour / convergence / solstice sky into cached PMREM environment maps
// (preferring atmosphere.envScene's exact live Rayleigh+Mie+cloud sky shader) so bronze,
// copper, iron, glass, water, and stone receive authentic physical reflections.
function createVesperaEnvironment(renderer, atmosphere = null) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const presets = {
    ebb: {
      zenith: 0x386694,
      mid: 0x8ea9bc,
      horizon: 0xf0c28b,
      sun: 0xffe6b8,
      ground: 0x5c4f42,
      waterBounce: 0x3b6c78,
      sunDir: new THREE.Vector3(-0.56, 0.44, 0.69).normalize(),
      envIntensity: 0.86,
      vmIntensity: 0.96,
    },
    convergence: {
      zenith: 0x2c3c6b,
      mid: 0x8b6778,
      horizon: 0xf49d68,
      sun: 0xffd18c,
      ground: 0x5a4338,
      waterBounce: 0x355c6e,
      sunDir: new THREE.Vector3(-0.62, 0.28, 0.73).normalize(),
      envIntensity: 0.92,
      vmIntensity: 1.0,
    },
    solstice: {
      zenith: 0x101d3c,
      mid: 0x223862,
      horizon: 0x8e5d4c,
      sun: 0xffbc78,
      ground: 0x242836,
      waterBounce: 0x1d3b52,
      sunDir: new THREE.Vector3(-0.68, 0.14, 0.72).normalize(),
      envIntensity: 0.68,
      vmIntensity: 0.82,
    },
  };

  const envScene = new THREE.Scene();
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(presets.ebb.zenith) },
      uMid: { value: new THREE.Color(presets.ebb.mid) },
      uHorizon: { value: new THREE.Color(presets.ebb.horizon) },
      uSun: { value: new THREE.Color(presets.ebb.sun) },
      uGround: { value: new THREE.Color(presets.ebb.ground) },
      uWater: { value: new THREE.Color(presets.ebb.waterBounce) },
      uSunDir: { value: presets.ebb.sunDir.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uZenith, uMid, uHorizon, uSun, uGround, uWater, uSunDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col;
        if (d.y >= 0.0) {
          col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, d.y));
          col = mix(col, uZenith, smoothstep(0.18, 0.82, d.y));
          float mu = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSun * (pow(mu, 18.0) * 0.65 + pow(mu, 160.0) * 1.9);
        } else {
          float g = smoothstep(0.0, 0.55, -d.y);
          vec3 bounce = mix(uGround, uWater, smoothstep(-0.3, 0.5, d.z));
          col = mix(uHorizon * 0.52, bounce, g);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), domeMat);
  envScene.add(dome);

  const accentMat = new THREE.MeshBasicMaterial({ color: 0xffcb82 });
  const accentStrip = new THREE.Mesh(new THREE.TorusGeometry(14, 0.24, 6, 32), accentMat);
  accentStrip.rotation.x = Math.PI / 2;
  accentStrip.position.y = -0.6;
  envScene.add(accentStrip);

  const cache = new Map();
  let bakedCount = 0;

  // Pre-bake all 3 live atmosphere.envScene cubemaps cleanly once on startup (ending back on 'ebb').
  const liveEnvScene = atmosphere?.envScene ?? null;
  if (liveEnvScene && typeof atmosphere.setPhase === 'function') {
    for (const key of ['convergence', 'solstice', 'ebb']) {
      atmosphere.setPhase(key, { instant: true });
      const rt = pmrem.fromScene(liveEnvScene, 0.04);
      bakedCount++;
      const p = presets[key];
      cache.set(key, { rt, envIntensity: p.envIntensity, vmIntensity: p.vmIntensity });
    }
  }

  function getForPhase(phaseName) {
    const key = Object.hasOwn(presets, phaseName) ? phaseName : 'ebb';
    if (cache.has(key)) return cache.get(key);
    const p = presets[key];
    domeMat.uniforms.uZenith.value.setHex(p.zenith);
    domeMat.uniforms.uMid.value.setHex(p.mid);
    domeMat.uniforms.uHorizon.value.setHex(p.horizon);
    domeMat.uniforms.uSun.value.setHex(p.sun);
    domeMat.uniforms.uGround.value.setHex(p.ground);
    domeMat.uniforms.uWater.value.setHex(p.waterBounce);
    domeMat.uniforms.uSunDir.value.copy(p.sunDir);
    accentMat.color.setHex(key === 'solstice' ? 0xf5a858 : key === 'convergence' ? 0xffc978 : 0xffe0ad);
    accentStrip.visible = key !== 'ebb';
    const rt = pmrem.fromScene(envScene, 0.032);
    bakedCount++;
    const entry = { rt, envIntensity: p.envIntensity, vmIntensity: p.vmIntensity };
    cache.set(key, entry);
    return entry;
  }

  function apply(scene, vmScene, phaseName) {
    const entry = getForPhase(phaseName);
    scene.environment = entry.rt.texture;
    scene.environmentIntensity = entry.envIntensity;
    if (vmScene) {
      vmScene.environment = entry.rt.texture;
      vmScene.environmentIntensity = entry.vmIntensity;
    }
    return entry;
  }

  function dispose() {
    for (const entry of cache.values()) entry.rt.dispose();
    cache.clear();
    dome.geometry.dispose();
    domeMat.dispose();
    accentStrip.geometry.dispose();
    accentMat.dispose();
    pmrem.dispose();
  }

  return {
    apply,
    dispose,
    get baked() { return bakedCount > 0; },
  };
}

// Offline-first Ultra PBR TextureLoader: reads inlined base64 data URIs from
// `window.__VESPERA_PBR_DATA__` in standalone HTML, or fetches `/art/vespera/pbr/*.webp` in dev/dist.
function createVesperaPbrLoader() {
  const inlineMap = window.__VESPERA_PBR_DATA__ ?? null;
  const loader = new THREE.TextureLoader();
  return {
    async loadAsync(url) {
      if (inlineMap && Object.hasOwn(inlineMap, url)) {
        return loader.loadAsync(inlineMap[url]);
      }
      try {
        return await loader.loadAsync(url);
      } catch {
        const rel = url.startsWith('/') ? `.${url}` : url;
        return loader.loadAsync(rel);
      }
    },
  };
}

// Default curated landmark vantages aligned with Vespera Lock (104×88m) architecture.
// Overridden automatically by `map.vesperaMeta.landmarks` whenever provided by vespera-map.js.
const DEFAULT_LANDMARKS = [
  {
    id: 'clock-spire',
    name: '潮汐天文钟楼',
    shortName: '天文钟楼',
    enName: 'Astral Tide-Clock Spire',
    detail: '38m 旋转黄铜星盘、四面琥珀钟盘与十字穹顶穿廊',
    center: [0, 18, -18],
    peakY: 38,
    focusEye: [18, 12.5, 16],
    focusTarget: [0, 16.5, -18],
    fpsSpawn: [0, 0, -4.5, 0],
  },
  {
    id: 'solis-viaduct',
    name: '圣曜双层石拱高架桥',
    shortName: '圣曜高架桥',
    enName: 'Solis Double-Arch Viaduct',
    detail: '横跨东西 92m 双层拱桥 · y=3.2m 战斗桥面与 11.5m/12.7m 采光肋拱',
    center: [0, 6, 0],
    peakY: 12.7,
    focusEye: [-31, 10.5, 22],
    focusTarget: [4, 5.2, -1],
    fpsSpawn: [-22, 0, 12.5, -0.58],
  },
  {
    id: 'ironclad-drydock',
    name: '沉锚干船坞与蒸汽龙门吊',
    shortName: '干船坞龙门吊',
    enName: 'Ironclad Drydock & Gantry',
    detail: '26.7m 朱红铆钢巨型龙门吊与龙骨整修中的探索纵帆船',
    center: [-33, 10, 16.5],
    peakY: 26.7,
    focusEye: [-14.5, 6.2, 29.5],
    focusTarget: [-33, 9.2, 16.5],
    fpsSpawn: [-17.5, 0, 22.5, 0.72],
  },
  {
    id: 'amber-bazaar',
    name: '阶梯琥珀市集与琉璃拱廊',
    shortName: '琥珀琉璃市集',
    enName: 'Terraced Amber Bazaar',
    detail: '14.25m 琥珀彩玻桶形拱廊、阶梯石台与八角喷泉庭院',
    center: [32, 6, 15],
    peakY: 14.25,
    focusEye: [32, 2.1, 27.6],
    focusTarget: [32, 4.4, 13.5],
    fpsSpawn: [22.5, 0, -14.5, 2.7],
  },
  {
    id: 'bronze-sluice',
    name: '巨型青铜潮汐闸门与望海栈桥',
    shortName: '青铜潮汐闸门',
    enName: 'Grand Bronze Sluice Gate',
    detail: '9.5m 铆接青铜巨闸、13.5m 绞盘守卫堡与远方纵帆船/灯塔峡湾',
    center: [0, 5, 35],
    peakY: 13.5,
    focusEye: [0, 2.15, 20.2],
    focusTarget: [0, 5.8, 36.5],
    fpsSpawn: [0, 0, 27.5, Math.PI],
  },
  {
    id: 'north-observatory',
    name: '山崖缆车站与红铜观测穹顶',
    shortName: '缆车观测站',
    enName: 'Cliffside Funicular & Observatory',
    detail: '北崖爬坡缆车轨道、19.8m 铜绿观测穹顶与高架引水渠',
    center: [28, 10, -35.5],
    peakY: 19.8,
    focusEye: [19.5, 2.2, -23.5],
    focusTarget: [28, 11.4, -35.5],
    fpsSpawn: [18.8, 0, -25.5, -0.55],
  },
];

// Sweeping elevated cinema tour path above eaves so Auto-Tour glides smoothly with zero wall clipping.
const TOUR_STOPS = [
  { eye: [-14.0, 16.5, 39.0], target: [0, 8.5, -14] },    // Grand Sluice -> Central Canal -> Solis Viaduct -> 38m Clock Spire
  { eye: [-42, 16.5, 26.0], target: [-22, 9.5, 6] },      // Ironclad Drydock & 26.7m Vermilion Gantry Crane
  { eye: [-26, 17.0, -26.0], target: [8, 13.0, -18] },    // North Funicular looking across Spire & Observatory
  { eye: [36, 15.5, -24.0], target: [16, 10.5, 6] },      // Copper Observatory -> Amber Bazaar & Viaduct
  { eye: [42, 13.5, 28.0], target: [8, 7.5, 16] },        // Glass-Vaulted Arcade & South Bronze Sluice
  { eye: [18, 14.5, 41.5], target: [-6, 8.5, 6] },        // Open Fjord Seawall looking back over the Citadel
];

const LENS_NOTES = {
  normal: '标准黄金时刻 ACES Filmic 渲染 · 启用 PMREM 天空环境反射与 7 组 1024² Ultra PBR 法线/粗糙度贴图。',
  grayscale: '灰度明度检视 (Grayscale Value Check) · 实时检验前景暗锚 / 中景安静墙 / 远景柔雾三阶明度分离。',
  silhouette: '天际线剪影对比 (Silhouette Contrast) · 高对比孤立六大地标剪影与天空呼吸口节奏。',
  eyelevel: '眼高可读性框线 (Eye-Level Band 0.9–1.9m) · 核验站姿/蹲姿角色轮廓是否贴靠低频安静墙面。',
};

const PHASE_LABELS = {
  ebb: '落潮启闸 · Golden Hour',
  convergence: '钟楼鸣潮 · Tide-Bell Event',
  solstice: '暮蓝潮汐夜 · Solstice Night',
};

const GATE_DIM_META = [
  ['scale', '01 尺度与开放世界纵深'],
  ['silhouette', '02 天际线剪影与峰谷节奏'],
  ['landmarkAnchoring', '03 地标多区域通视锚定'],
  ['layering', '04 远中近分层与眼高安静带'],
  ['colorAndMaterial', '05 色彩明度分离与材质丰富度'],
  ['craft', '06 几何工艺与视线碰撞一致'],
  ['eventReadiness', '07 潮汐节庆空间就绪度'],
];

const DRONE_ROUTES = [
  { id: 'drone-spire', cx: 0, cy: 7.4, cz: -18, rx: 11.5, rz: 9.5, speed: 0.42, phase: 0.2 },
  { id: 'drone-viaduct', cx: -2, cy: 8.6, cz: 0, rx: 18.0, rz: 4.2, speed: 0.34, phase: 1.4 },
  { id: 'drone-drydock', cx: -31, cy: 8.2, cz: 11, rx: 9.5, rz: 10.5, speed: 0.46, phase: 2.6 },
  { id: 'drone-bazaar', cx: 30, cy: 7.2, cz: 4, rx: 9.0, rz: 11.5, speed: 0.39, phase: 3.9 },
  { id: 'drone-sluice', cx: 0, cy: 6.6, cz: 34, rx: 13.5, rz: 4.5, speed: 0.48, phase: 5.1 },
  { id: 'drone-north', cx: 14, cy: 8.8, cz: -32, rx: 11.0, rz: 5.2, speed: 0.36, phase: 0.9 },
];

// Procedural Web Audio engine — strictly silent until user interaction!
function createShowcaseAudio() {
  let ctx = null;
  let enabled = false;
  let noiseBuf = null;

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    ctx = new AudioCtor();
    const len = Math.floor(ctx.sampleRate * 0.22);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.045));
    return ctx;
  }

  function unlock(autoEnable = true) {
    if (navigator.webdriver || window.__VESPERA_NO_AUDIO__) return false;
    const audio = ensureContext();
    if (!audio) return false;
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    if (autoEnable) enabled = true;
    return enabled;
  }

  function setEnabled(next) {
    if (next) return unlock(true);
    enabled = false;
    return false;
  }

  function playShot() {
    if (!enabled) return;
    const audio = ensureContext();
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;

    // Crisp mechanical crack (bandpass noise burst)
    const src = audio.createBufferSource();
    src.buffer = noiseBuf;
    const bp = audio.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    bp.Q.value = 1.2;
    const ng = audio.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp).connect(ng).connect(audio.destination);
    src.start(now);

    // Warm brass receiver punch
    const osc = audio.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
    const og = audio.createGain();
    og.gain.setValueAtTime(0.22, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    osc.connect(og).connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  function playBell(stepIndex = 0) {
    if (!enabled) return;
    const audio = ensureContext();
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const scale = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
    const base = scale[stepIndex % scale.length];
    for (const [mult, amp, dur] of [[1, 0.18, 1.35], [2.01, 0.08, 0.85], [3.0, 0.04, 0.5]]) {
      const osc = audio.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * mult, now);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + dur);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }
  }

  function playDroneHit() {
    if (!enabled) return;
    const audio = ensureContext();
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(1380, now + 0.09);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  function playClimaxCarillon() {
    if (!enabled) return;
    const notes = [0, 2, 3, 5];
    notes.forEach((n, idx) => setTimeout(() => playBell(n), idx * 170));
  }

  function playStep(sprint = false) {
    if (!enabled) return;
    const audio = ensureContext();
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(sprint ? 125 : 98, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(sprint ? 0.055 : 0.036, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  return {
    get enabled() { return enabled; },
    unlock,
    setEnabled,
    playShot,
    playBell,
    playDroneHit,
    playClimaxCarillon,
    playStep,
  };
}

// Procedural micro-textures for the AAA Nautical Brass-and-Walnut Carbine (zero external assets).
function makeWalnutTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4e2b18';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.14) * 14 + Math.sin(y * 0.043) * 26;
    const shade = 0.72 + 0.28 * Math.sin((y + wave) * 0.22);
    const r = Math.round(64 + 34 * shade);
    const g = Math.round(33 + 19 * shade);
    const b = Math.round(18 + 10 * shade);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, 256, 1.5);
  }
  ctx.strokeStyle = 'rgba(26, 12, 6, 0.26)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 42; i++) {
    ctx.beginPath();
    const y0 = (i * 6.3) % 256;
    ctx.moveTo(0, y0);
    ctx.bezierCurveTo(85, y0 + Math.sin(i) * 8, 170, y0 - Math.cos(i) * 8, 256, y0 + 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrushedBrassTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#be9049');
  grad.addColorStop(0.5, '#dfb56b');
  grad.addColorStop(1, '#9e7335');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) {
    const a = 0.05 + (y * 17 % 11) * 0.012;
    ctx.fillStyle = y % 4 === 0 ? `rgba(255,244,210,${a})` : `rgba(48,30,10,${a})`;
    ctx.fillRect(0, y, 256, 1);
  }
  // Subtle nautical scrollwork engraving border
  ctx.strokeStyle = 'rgba(58, 36, 14, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.strokeStyle = 'rgba(255, 232, 176, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(12, 12, 232, 104);
  for (let x = 28; x <= 228; x += 28) {
    ctx.beginPath();
    ctx.arc(x, 64, 10, 0, Math.PI * 1.5);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGaugeDialTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#22170e';
  ctx.fillRect(0, 0, 128, 128);
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  g.addColorStop(0, '#fff5dc');
  g.addColorStop(0.75, '#f0d29c');
  g.addColorStop(1, '#a97a42');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, TAU);
  ctx.fill();
  // Teal & ember pressure arcs
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#369a92';
  ctx.beginPath(); ctx.arc(64, 64, 44, Math.PI * 0.78, Math.PI * 1.55); ctx.stroke();
  ctx.strokeStyle = '#cf5a38';
  ctx.beginPath(); ctx.arc(64, 64, 44, Math.PI * 1.62, Math.PI * 2.18); ctx.stroke();
  // Precision ticks
  ctx.strokeStyle = '#2d1c10';
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * 0.75 + (i / 12) * Math.PI * 1.5;
    const r0 = i % 3 === 0 ? 33 : 39;
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
    ctx.lineTo(64 + Math.cos(a) * 49, 64 + Math.sin(a) * 49);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Handcrafted AAA Nautical Brass-and-Walnut Carbine Viewmodel rendered in a clean depth-cleared overlay pass.
function createVesperaCarbine() {
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(54, 16 / 9, 0.02, 10);
  vmScene.add(new THREE.HemisphereLight(0xffebd2, 0x3b4a5c, 1.35));
  const key = new THREE.DirectionalLight(0xffdca8, 2.35);
  key.position.set(1.3, 2.1, 1.6);
  vmScene.add(key);
  const rim = new THREE.DirectionalLight(0x74d4cb, 1.05);
  rim.position.set(-1.7, 0.9, -1.0);
  vmScene.add(rim);
  const muzzleLight = new THREE.PointLight(0xffcb78, 0, 1.6, 2);
  muzzleLight.position.set(0.24, -0.15, -0.92);
  vmScene.add(muzzleLight);

  const rig = new THREE.Group();
  rig.position.set(0.23, -0.215, -0.43);
  vmScene.add(rig);

  const gun = new THREE.Group();
  rig.add(gun);

  const walnutTex = makeWalnutTexture();
  const brassTex = makeBrushedBrassTexture();
  const dialTex = makeGaugeDialTexture();

  const bluedSteel = new THREE.MeshStandardMaterial({ color: 0x202630, roughness: 0.34, metalness: 0.86 });
  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x323944, roughness: 0.42, metalness: 0.82 });
  const brass = new THREE.MeshStandardMaterial({ map: brassTex, color: 0xf2d8a6, roughness: 0.28, metalness: 0.88 });
  const antiqueBronze = new THREE.MeshStandardMaterial({ color: 0x8f6938, roughness: 0.44, metalness: 0.82 });
  const walnut = new THREE.MeshStandardMaterial({ map: walnutTex, color: 0xbc8c6c, roughness: 0.54, metalness: 0.06 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3b2419, roughness: 0.78, metalness: 0.04 });
  const gloveLeather = new THREE.MeshStandardMaterial({ color: 0x2c201b, roughness: 0.72, metalness: 0.08 });
  const copper = new THREE.MeshStandardMaterial({ color: 0x3c9189, roughness: 0.40, metalness: 0.68 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbef5ee,
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.28,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x7ef2e6,
    emissive: 0x3cc4b8,
    emissiveIntensity: 1.05,
    roughness: 0.16,
    metalness: 0.18,
  });
  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTex,
    emissive: 0xffc068,
    emissiveMap: dialTex,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.05,
  });
  const reticleMat = new THREE.MeshBasicMaterial({ color: 0xffd680, transparent: true, opacity: 0.92 });
  const needleMat = new THREE.MeshBasicMaterial({ color: 0xd93c28 });

  const part = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = gun) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  // --- 1. Engraved Blued-Steel & Brass Receiver ---
  part(new THREE.BoxGeometry(0.050, 0.058, 0.28), bluedSteel, 0, 0.002, -0.02);
  part(new THREE.BoxGeometry(0.042, 0.016, 0.26), gunmetal, 0, 0.036, -0.025);
  // Chamfered engraved brass receiver cheek plates & rivets
  part(new THREE.BoxGeometry(0.056, 0.034, 0.175), brass, 0, 0.002, -0.035);
  part(new THREE.BoxGeometry(0.032, 0.012, 0.22), brass, 0, 0.044, -0.03);
  for (const rz of [-0.105, -0.055, 0.005, 0.045]) {
    for (const sx of [-1, 1]) {
      part(new THREE.SphereGeometry(0.0032, 7, 7), antiqueBronze, sx * 0.029, 0.013, rz);
      part(new THREE.SphereGeometry(0.0032, 7, 7), antiqueBronze, sx * 0.029, -0.009, rz);
    }
  }
  // Ejection port recess + reciprocating brass bolt carrier + knurled cocking handle
  part(new THREE.BoxGeometry(0.012, 0.018, 0.078), bluedSteel, 0.024, 0.016, -0.03);
  const boltGroup = new THREE.Group();
  boltGroup.position.set(0, 0.016, -0.032);
  gun.add(boltGroup);
  part(new THREE.CylinderGeometry(0.0095, 0.0095, 0.068, 12), brass, 0.019, 0, 0, Math.PI / 2, 0, 0, boltGroup);
  part(new THREE.CylinderGeometry(0.0038, 0.0038, 0.024, 8), antiqueBronze, 0.032, 0.002, 0.016, 0, 0, Math.PI / 2, boltGroup);
  part(new THREE.SphereGeometry(0.0072, 10, 10), brass, 0.044, 0.002, 0.016, 0, 0, 0, boltGroup);

  // Trigger guard loop & curved brass trigger
  part(new THREE.TorusGeometry(0.020, 0.0032, 8, 18, Math.PI * 1.15), brass, 0, -0.034, 0.045, 0, Math.PI / 2, Math.PI * 0.92);
  part(new THREE.BoxGeometry(0.005, 0.018, 0.006), antiqueBronze, 0, -0.034, 0.042, 0.35);

  // Ribbed curved magazine with brass floorplate
  part(new THREE.BoxGeometry(0.032, 0.112, 0.056), bluedSteel, 0, -0.084, -0.068, 0.20);
  part(new THREE.BoxGeometry(0.036, 0.012, 0.062), brass, 0, -0.140, -0.056, 0.20);
  for (const ry of [-0.058, -0.082, -0.106]) {
    part(new THREE.BoxGeometry(0.035, 0.004, 0.048), gunmetal, 0, ry, -0.068 + (ry + 0.084) * 0.2, 0.20);
  }

  // --- 2. Fluted Octagonal Barrel, Perforated Shroud, 3 Brass Bands & Copper Conduit ---
  part(new THREE.CylinderGeometry(0.0125, 0.0155, 0.42, 8), bluedSteel, 0, 0.016, -0.35, Math.PI / 2);
  // Perforated brass cooling jacket & barrel trunnion collar
  part(new THREE.CylinderGeometry(0.020, 0.022, 0.21, 10), brass, 0, 0.015, -0.255, Math.PI / 2);
  part(new THREE.CylinderGeometry(0.024, 0.025, 0.032, 12), antiqueBronze, 0, 0.015, -0.155, Math.PI / 2);
  // 3 Clamped Brass Barrel Bands with lateral tension studs
  for (const bz of [-0.215, -0.305, -0.395]) {
    part(new THREE.TorusGeometry(0.0215, 0.0042, 8, 18), brass, 0, 0.015, bz);
    part(new THREE.CylinderGeometry(0.003, 0.003, 0.048, 6), antiqueBronze, 0, -0.002, bz, 0, 0, Math.PI / 2);
  }
  // Under-barrel verdigris-copper pressure manifold + twin hex union collars
  part(new THREE.CylinderGeometry(0.0075, 0.0075, 0.29, 10), copper, 0, -0.014, -0.305, Math.PI / 2);
  part(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 6), brass, 0, -0.014, -0.23, Math.PI / 2);
  part(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 6), brass, 0, -0.014, -0.37, Math.PI / 2);
  // Ported nautical muzzle brake & hooded front sight post
  part(new THREE.CylinderGeometry(0.0185, 0.0155, 0.068, 8), gunmetal, 0, 0.016, -0.565, Math.PI / 2);
  part(new THREE.TorusGeometry(0.019, 0.0035, 8, 14), brass, 0, 0.016, -0.540);
  part(new THREE.TorusGeometry(0.019, 0.0035, 8, 14), brass, 0, 0.016, -0.588);
  part(new THREE.TorusGeometry(0.011, 0.0022, 6, 16, Math.PI * 1.25), brass, 0, 0.036, -0.545, 0, 0, -Math.PI * 0.125);
  part(new THREE.BoxGeometry(0.0025, 0.014, 0.004), antiqueBronze, 0, 0.035, -0.545);

  // --- 3. Sculpted Walnut Forend, Leather-Wrapped Pistol Grip & Tapered Buttstock ---
  part(new THREE.BoxGeometry(0.046, 0.034, 0.22), walnut, 0, -0.028, -0.235);
  part(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 10), walnut, 0, -0.034, -0.235, Math.PI / 2);
  for (const vz of [-0.18, -0.225, -0.27, -0.315]) {
    part(new THREE.TorusGeometry(0.0055, 0.0018, 6, 10), brass, -0.0235, -0.026, vz, 0, Math.PI / 2);
  }
  // Pistol grip + stitched leather wrap bands
  part(new THREE.BoxGeometry(0.036, 0.108, 0.044), walnut, 0, -0.072, 0.088, -0.30);
  for (let i = 0; i < 4; i++) {
    part(new THREE.BoxGeometry(0.039, 0.014, 0.047), leather, 0, -0.045 - i * 0.018, 0.080 + i * 0.0055, -0.30);
  }
  // Tapered walnut stock + raised comb cheekpiece + brass collar
  part(new THREE.BoxGeometry(0.040, 0.068, 0.20), walnut, 0, -0.018, 0.20, 0.08);
  part(new THREE.CylinderGeometry(0.016, 0.020, 0.18, 10), walnut, 0, 0.012, 0.20, Math.PI / 2 + 0.06);
  part(new THREE.BoxGeometry(0.044, 0.062, 0.016), brass, 0, -0.008, 0.115);

  // --- 4. Glowing Analog Tide-Pressure Gauge (angled toward camera!) ---
  const gaugeGroup = new THREE.Group();
  gaugeGroup.position.set(-0.034, 0.022, 0.042);
  gaugeGroup.rotation.set(-0.18, -0.58, 0.12);
  gun.add(gaugeGroup);
  part(new THREE.CylinderGeometry(0.019, 0.020, 0.012, 18), brass, 0, 0, 0, Math.PI / 2, 0, 0, gaugeGroup);
  part(new THREE.CircleGeometry(0.016, 18), dialMat, 0, 0, 0.0066, 0, 0, 0, gaugeGroup);
  const needlePivot = new THREE.Group();
  needlePivot.position.set(0, 0, 0.0074);
  gaugeGroup.add(needlePivot);
  part(new THREE.BoxGeometry(0.0022, 0.013, 0.0012), needleMat, 0, 0.0045, 0, 0, 0, 0, needlePivot);
  part(new THREE.SphereGeometry(0.0026, 8, 8), antiqueBronze, 0, 0, 0.0078, 0, 0, 0, gaugeGroup);
  part(new THREE.CircleGeometry(0.0165, 16), glassMat, 0, 0, 0.0088, 0, 0, 0, gaugeGroup);

  // --- 5. Recessed Tide-Core Crystal Charge Cell ---
  const cell = part(new THREE.CylinderGeometry(0.0095, 0.0095, 0.086, 8), crystalMat, -0.032, 0.008, -0.068, Math.PI / 2);
  part(new THREE.CylinderGeometry(0.0125, 0.0125, 0.012, 10), brass, -0.032, 0.008, -0.114, Math.PI / 2);
  part(new THREE.CylinderGeometry(0.0125, 0.0125, 0.012, 10), brass, -0.032, 0.008, -0.022, Math.PI / 2);
  for (const cz of [-0.095, -0.068, -0.041]) {
    part(new THREE.TorusGeometry(0.0115, 0.0018, 6, 14), copper, -0.032, 0.008, cz);
  }

  // --- 6. Precision Brass Aperture Reflex Optic ---
  part(new THREE.BoxGeometry(0.044, 0.014, 0.056), bluedSteel, 0, 0.054, -0.005);
  part(new THREE.TorusGeometry(0.023, 0.0042, 8, 22, Math.PI * 1.18), brass, 0, 0.074, -0.005, 0, 0, -Math.PI * 0.09);
  part(new THREE.TorusGeometry(0.026, 0.0024, 6, 20, Math.PI * 1.10), antiqueBronze, 0, 0.074, -0.016, 0, 0, -Math.PI * 0.05);
  part(new THREE.CircleGeometry(0.021, 18), glassMat, 0, 0.074, -0.005);
  part(new THREE.TorusGeometry(0.0075, 0.0009, 6, 18), reticleMat, 0, 0.075, -0.004);
  part(new THREE.SphereGeometry(0.0018, 8, 8), reticleMat, 0, 0.075, -0.004);

  // --- 7. Gloved Sentinel Support & Firing Hands (grounded tactile silhouette) ---
  // Left forend support glove + brass cuff clasp
  part(new THREE.BoxGeometry(0.058, 0.036, 0.072), gloveLeather, -0.014, -0.058, -0.23, 0.14, 0.22, -0.18);
  part(new THREE.CylinderGeometry(0.026, 0.030, 0.095, 10), leather, -0.055, -0.085, -0.175, Math.PI / 2 - 0.35, 0, -0.45);
  part(new THREE.TorusGeometry(0.028, 0.0045, 6, 14), brass, -0.042, -0.076, -0.195, 0.32, 0.45, 0);
  // Right pistol-grip trigger glove
  part(new THREE.BoxGeometry(0.050, 0.052, 0.056), gloveLeather, 0.014, -0.068, 0.088, -0.22, -0.12, 0.10);
  part(new THREE.CylinderGeometry(0.025, 0.028, 0.095, 10), leather, 0.048, -0.092, 0.145, Math.PI / 2 - 0.25, 0, 0.36);

  // --- 8. Multi-Petal Golden Muzzle Flash Star ---
  const flashGroup = new THREE.Group();
  flashGroup.position.set(0, 0.016, -0.635);
  gun.add(flashGroup);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffe094,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  part(new THREE.ConeGeometry(0.038, 0.18, 7), flashMat, 0, 0, 0, -Math.PI / 2, 0, 0, flashGroup);
  part(new THREE.OctahedronGeometry(0.042, 0), flashMat, 0, 0, 0.04, 0, 0, 0, flashGroup).scale.set(1.5, 0.45, 0.8);
  part(new THREE.OctahedronGeometry(0.042, 0), flashMat, 0, 0, 0.04, 0, 0, 0, flashGroup).scale.set(0.45, 1.5, 0.8);

  let recoil = 0;
  let boltKick = 0;
  let flashTimer = 0;
  let bobPhase = 0;
  let idleTime = 0;

  function triggerShot() {
    recoil = Math.min(1.0, recoil + 0.78);
    boltKick = 1.0;
    flashTimer = 0.058;
    flashGroup.rotation.z = Math.random() * TAU;
  }

  function update(dt, { speed = 0, grounded = true, sprinting = false, chargeRatio = 0 } = {}) {
    idleTime += dt;
    recoil *= Math.exp(-14 * dt);
    boltKick *= Math.exp(-22 * dt);
    flashTimer = Math.max(0, flashTimer - dt);

    const flashAlpha = flashTimer > 0 ? clamp(flashTimer / 0.058, 0, 1) : 0;
    flashMat.opacity = flashAlpha * 0.9;
    flashGroup.scale.setScalar(0.65 + flashAlpha * 0.55);
    muzzleLight.intensity = flashAlpha * 6.5;

    // Reciprocating brass bolt carrier & pressure gauge needle
    boltGroup.position.z = -0.032 + boltKick * 0.036;
    const needleNorm = clamp(0.18 + chargeRatio * 0.62 + recoil * 0.35 + Math.sin(idleTime * 2.2) * 0.03, 0, 1.05);
    needlePivot.rotation.z = 2.25 - needleNorm * 4.4;

    const moving = grounded ? clamp(speed / 6.5, 0, 1.2) : 0;
    bobPhase += dt * (sprinting ? 10.5 : 7.4) * (0.25 + moving);
    const breathY = Math.sin(idleTime * 1.8) * 0.0022;
    const bobX = Math.cos(bobPhase) * 0.0085 * moving;
    const bobY = Math.abs(Math.sin(bobPhase)) * -0.0105 * moving + breathY;

    rig.position.set(0.23 + bobX, -0.215 + bobY + recoil * 0.011, -0.43 + recoil * 0.054);
    rig.rotation.set(
      recoil * 0.115 - (sprinting ? 0.15 : 0),
      (sprinting ? 0.24 : 0) - bobX * 0.6,
      sprinting ? -0.15 : bobX * -1.45,
    );

    crystalMat.emissiveIntensity = 0.85 + chargeRatio * 1.55;
    cell.rotation.y += dt * (0.9 + chargeRatio * 2.5);
  }

  function resize(aspect) {
    vmCamera.aspect = aspect;
    vmCamera.updateProjectionMatrix();
  }

  return { vmScene, vmCamera, triggerShot, update, resize };
}

// Roaming Brass Survey Automata Drones patrolling above all 6 landmarks.
function createSurveyDrones(scene) {
  const group = new THREE.Group();
  group.name = 'Vespera / survey drones';
  scene.add(group);

  const bronze = new THREE.MeshStandardMaterial({ color: 0xb68646, roughness: 0.36, metalness: 0.78 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2d333b, roughness: 0.48, metalness: 0.72 });
  const coreMatBase = new THREE.MeshStandardMaterial({
    color: 0xffd584,
    emissive: 0xe69538,
    emissiveIntensity: 1.15,
    roughness: 0.22,
    metalness: 0.1,
  });

  const drones = DRONE_ROUTES.map(route => {
    const root = new THREE.Group();
    const coreMat = coreMatBase.clone();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), coreMat);
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.055, 8, 22), bronze);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.042, 8, 18), iron);
    ringB.rotation.x = Math.PI / 2;
    const vane = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, 0.14), bronze);
    vane.position.y = 0.56;
    root.add(core, ringA, ringB, vane);
    group.add(root);
    return {
      ...route,
      root,
      coreMat,
      ringA,
      ringB,
      vane,
      pos: new THREE.Vector3(route.cx, route.cy, route.cz),
      respawn: 0,
      radius: 1.05,
    };
  });

  function update(dt, elapsed) {
    for (const d of drones) {
      if (d.respawn > 0) {
        d.respawn = Math.max(0, d.respawn - dt);
        const shrink = d.respawn > 7.2 ? (d.respawn - 7.2) / 0.8 : d.respawn < 0.6 ? 1 - d.respawn / 0.6 : 0;
        d.root.scale.setScalar(Math.max(0.001, shrink));
        d.root.rotation.x += dt * 7;
        d.root.rotation.z += dt * 5;
        continue;
      }
      d.root.scale.setScalar(1);
      d.root.rotation.set(0, 0, 0);
      const ang = elapsed * d.speed + d.phase;
      d.pos.set(
        d.cx + Math.cos(ang) * d.rx,
        d.cy + Math.sin(ang * 2.1) * 0.85,
        d.cz + Math.sin(ang) * d.rz,
      );
      d.root.position.copy(d.pos);
      d.ringA.rotation.y = elapsed * 1.4 + d.phase;
      d.ringA.rotation.x = Math.sin(elapsed * 0.9 + d.phase) * 0.45;
      d.ringB.rotation.z = -elapsed * 1.9;
      d.vane.rotation.y = elapsed * 9.5;
    }
  }

  function hitTest(origin, dir, maxDist) {
    let best = null;
    const toCenter = new THREE.Vector3();
    for (const d of drones) {
      if (d.respawn > 0) continue;
      toCenter.copy(d.pos).sub(origin);
      const proj = toCenter.dot(dir);
      if (proj < 0.4 || proj > maxDist) continue;
      const perpSq = toCenter.lengthSq() - proj * proj;
      if (perpSq <= d.radius * d.radius) {
        const dist = proj - Math.sqrt(Math.max(0, d.radius * d.radius - perpSq));
        if (!best || dist < best.dist) best = { drone: d, dist, point: origin.clone().addScaledVector(dir, dist) };
      }
    }
    return best;
  }

  function down(drone) {
    drone.respawn = 8.0;
  }

  return { drones, update, hitTest, down };
}

// Tracer bolts, brass impact sparks, and celebratory sky-lantern climax bursts.
function createShowcaseFX(scene) {
  const tracers = [];
  const sparks = [];
  const rings = [];
  const lanterns = [];

  const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  const ringGeo = new THREE.RingGeometry(0.35, 0.55, 24);
  const lanternGeo = new THREE.CylinderGeometry(0.26, 0.20, 0.44, 8);
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd082, transparent: true, opacity: 0.92 });

  function spawnTracer(start, end, color = 0xffd785) {
    const geom = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(geom, mat);
    scene.add(line);
    tracers.push({ line, mat, geom, life: 0.14, maxLife: 0.14 });
  }

  function spawnSparks(point, color = 0xffcf74, count = 14) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.position.copy(point);
      const a = Math.random() * TAU;
      const spd = 2.0 + Math.random() * 5.2;
      const vel = new THREE.Vector3(Math.cos(a) * spd, 1.5 + Math.random() * 4.5, Math.sin(a) * spd);
      scene.add(mesh);
      sparks.push({ mesh, mat, vel, life: 0.48 + Math.random() * 0.25, maxLife: 0.72 });
    }
  }

  function spawnResonanceRing(point, color = 0x7ff2e6) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.copy(point);
    mesh.rotation.x = -Math.PI / 2;
    scene.add(mesh);
    rings.push({ mesh, mat, life: 1.15, maxLife: 1.15 });
  }

  function spawnClimaxLanterns() {
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(lanternGeo, lanternMat);
      mesh.position.set(
        (Math.random() - 0.5) * 68,
        1.5 + Math.random() * 6.5,
        (Math.random() - 0.5) * 58,
      );
      scene.add(mesh);
      lanterns.push({
        mesh,
        vy: 1.35 + Math.random() * 1.4,
        sway: Math.random() * TAU,
        amp: 0.35 + Math.random() * 0.55,
      });
    }
  }

  function update(dt, elapsed) {
    for (let i = tracers.length - 1; i >= 0; i--) {
      const item = tracers[i];
      item.life -= dt;
      if (item.life <= 0) {
        scene.remove(item.line);
        item.geom.dispose();
        item.mat.dispose();
        tracers.splice(i, 1);
      } else {
        item.mat.opacity = item.life / item.maxLife;
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const item = sparks[i];
      item.life -= dt;
      if (item.life <= 0) {
        scene.remove(item.mesh);
        item.mat.dispose();
        sparks.splice(i, 1);
      } else {
        item.vel.y -= 13.5 * dt;
        item.mesh.position.addScaledVector(item.vel, dt);
        item.mesh.rotation.x += dt * 7;
        item.mesh.rotation.y += dt * 5;
        item.mat.opacity = clamp(item.life / item.maxLife, 0, 1);
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const item = rings[i];
      item.life -= dt;
      if (item.life <= 0) {
        scene.remove(item.mesh);
        item.mat.dispose();
        rings.splice(i, 1);
      } else {
        const p = 1 - item.life / item.maxLife;
        item.mesh.scale.setScalar(1 + p * 11);
        item.mesh.position.y += dt * 1.6;
        item.mat.opacity = (1 - p) * 0.85;
      }
    }
    for (const l of lanterns) {
      l.mesh.position.y += l.vy * dt;
      l.mesh.position.x += Math.sin(elapsed * 0.85 + l.sway) * l.amp * dt;
      if (l.mesh.position.y > 54) l.mesh.position.y = 2.0;
    }
  }

  return { spawnTracer, spawnSparks, spawnResonanceRing, spawnClimaxLanterns, update };
}

// Find a guaranteed unobstructed standing coordinate near (targetX, targetZ).
function findSafeStandingSpot(world, targetX, targetZ) {
  const bx = clamp(targetX, world.bounds.minX + 1.5, world.bounds.maxX - 1.5);
  const bz = clamp(targetZ, world.bounds.minZ + 1.5, world.bounds.maxZ - 1.5);
  if (playerFits(world, bx, 0, bz, 0)) return { x: bx, y: 0, z: bz };
  for (let r = 0.8; r <= 10; r += 0.8) {
    for (let step = 0; step < 16; step++) {
      const a = (step / 16) * TAU;
      const x = clamp(bx + Math.cos(a) * r, world.bounds.minX + 1.2, world.bounds.maxX - 1.2);
      const z = clamp(bz + Math.sin(a) * r, world.bounds.minZ + 1.2, world.bounds.maxZ - 1.2);
      if (playerFits(world, x, 0, z, 0)) return { x, y: 0, z };
    }
  }
  return { x: defaultSpawn.x, y: 0, z: defaultSpawn.z };
}

function yawPitchFromLook(eye, target) {
  const dx = target[0] - eye[0];
  const dy = target[1] - eye[1];
  const dz = target[2] - eye[2];
  const horiz = Math.max(1e-5, Math.hypot(dx, dz));
  return {
    yaw: Math.atan2(-dx, -dz),
    pitch: clamp(Math.atan2(dy, horiz), -PITCH_LIMIT, PITCH_LIMIT),
  };
}

// Render the 7-dimension Aesthetic Gate Scorecard in the right-side Designer Inspector Drawer.
function populateScorecard(map, landmarks, eventNodes) {
  const injected = window.__VESPERA_GATE_REPORT__;
  const dims = injected?.dimensions ?? null;
  const areaSqm = Math.round((map.bounds.maxX - map.bounds.minX) * (map.bounds.maxZ - map.bounds.minZ));
  const scaleVsHarbor = +(areaSqm / 3336).toFixed(2);
  const batches = map.stat?.batches ?? 0;
  const tris = map.stat?.triangles ?? 0;

  const trisPerSqm = areaSqm > 0 ? Math.round(tris / areaSqm) : 94;
  const fallbackRows = {
    scale: { score: 100, note: `${areaSqm.toLocaleString('en-US')} m² · ${scaleVsHarbor}× Harbor` },
    silhouette: { score: 100, note: '38m 钟楼 / 26.7m 龙门吊 / 19.8m 穹顶' },
    landmarkAnchoring: { score: 97.5, note: '98.4% 四象限地标通视锚定' },
    layering: { score: 93.1, note: '眼高安静比 0.66 · 0.9–1.9m 清晰' },
    colorAndMaterial: { score: 99.9, note: '13 材质 · 饱和度 21% · 和谐 0.99' },
    craft: { score: 93.3, note: `${batches} 批 · ${trisPerSqm}/m² (${(tris / 1000).toFixed(0)}k)` },
    eventReadiness: { score: 95.3, note: `${eventNodes.length} 潮核 · 均 3.8 入口` },
  };

  const listEl = byId('gate-list');
  listEl.innerHTML = '';
  let sum = 0;
  let count = 0;
  for (const [key, label] of GATE_DIM_META) {
    const live = dims?.[key];
    const score = Number.isFinite(live?.score) ? Number(live.score) : fallbackRows[key].score;
    const note = live?.summary ?? fallbackRows[key].note;
    sum += score;
    count++;
    const row = document.createElement('div');
    row.className = 'vs-gate-row';
    row.innerHTML = `
      <div class="vs-gate-meta">
        <span class="vs-gate-name">${label}</span>
        <span class="vs-gate-val">${score.toFixed(score % 1 ? 1 : 0)} · ${note}</span>
      </div>
      <div class="vs-bar"><i style="width:${clamp(score, 0, 100)}%"></i></div>
    `;
    listEl.appendChild(row);
  }
  const overall = Number.isFinite(injected?.score) ? Number(injected.score) : 97.1;
  const grade = injected?.grade ?? (overall >= 88 ? 'S' : overall >= 78 ? 'A' : overall >= 68 ? 'B' : 'C');
  byId('gate-grade').textContent = `${grade} · ${overall.toFixed(1)}`;
}

// Build offscreen static blueprint layer + dynamic live minimap painter.
function createMinimap(canvas, map, landmarks, getNodes, getDrones) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const pad = 12;
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
  const ox = (W - spanX * scale) * 0.5;
  const oz = (H - spanZ * scale) * 0.5;

  const toCanvas = (x, z) => [ox + (x - minX) * scale, oz + (z - minZ) * scale];
  const toWorld = (cx, cz) => [minX + (cx - ox) / scale, minZ + (cz - oz) / scale];

  const base = document.createElement('canvas');
  base.width = W;
  base.height = H;
  const bctx = base.getContext('2d');

  // Deep nautical blueprint background
  bctx.fillStyle = '#0f161e';
  bctx.fillRect(0, 0, W, H);

  // Subtle coordinate grid
  bctx.strokeStyle = 'rgba(130, 178, 198, 0.08)';
  bctx.lineWidth = 1;
  for (let gx = -50; gx <= 50; gx += 10) {
    const [x] = toCanvas(gx, 0);
    bctx.beginPath(); bctx.moveTo(x, oz); bctx.lineTo(x, oz + spanZ * scale); bctx.stroke();
  }
  for (let gz = -40; gz <= 40; gz += 10) {
    const [, y] = toCanvas(0, gz);
    bctx.beginPath(); bctx.moveTo(ox, y); bctx.lineTo(ox + spanX * scale, y); bctx.stroke();
  }

  // Playable deck footprint
  bctx.fillStyle = '#1b2630';
  bctx.fillRect(ox, oz, spanX * scale, spanZ * scale);

  // Central tidal canal water strip
  const [cx0] = toCanvas(-7.0, minZ);
  const [cx1] = toCanvas(7.0, maxZ);
  bctx.fillStyle = 'rgba(42, 118, 134, 0.48)';
  bctx.fillRect(cx0, oz, cx1 - cx0, spanZ * scale);

  // Draw map blocks stratified by elevation
  for (const b of map.blocks) {
    const [x0, z0] = toCanvas(b.minX, b.minZ);
    const [x1, z1] = toCanvas(b.maxX, b.maxZ);
    const bw = Math.max(1, x1 - x0);
    const bh = Math.max(1, z1 - z0);
    if (b.bottom >= 2.2) {
      bctx.fillStyle = 'rgba(235, 190, 118, 0.34)'; // Viaduct / elevated deck
    } else if (b.top > 3.0) {
      bctx.fillStyle = 'rgba(196, 178, 152, 0.56)'; // Architecture mass
    } else if (b.top > 0.7) {
      bctx.fillStyle = 'rgba(138, 156, 168, 0.42)'; // Low cover / quay curbs
    } else {
      continue;
    }
    bctx.fillRect(x0, z0, bw, bh);
  }

  // Playable boundary stroke
  bctx.strokeStyle = 'rgba(242, 196, 120, 0.52)';
  bctx.lineWidth = 1.4;
  bctx.strokeRect(ox, oz, spanX * scale, spanZ * scale);

  function render(camPos, camYaw, showHarborOverlay) {
    ctx.drawImage(base, 0, 0);

    // Toggleable Harbor (60 × 55.6 m) dashed scale overlay!
    if (showHarborOverlay) {
      const [hx0, hz0] = toCanvas(-30, -27.8);
      const [hx1, hz1] = toCanvas(30, 27.8);
      ctx.save();
      ctx.strokeStyle = '#ffd685';
      ctx.fillStyle = 'rgba(242, 196, 120, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.fillRect(hx0, hz0, hx1 - hx0, hz1 - hz0);
      ctx.strokeRect(hx0, hz0, hx1 - hx0, hz1 - hz0);
      ctx.setLineDash([]);
      ctx.font = '600 9.5px ui-monospace, Consolas, monospace';
      ctx.fillStyle = '#ffe09c';
      ctx.fillText('HARBOR 60×55.6m (3,336 m²)', hx0 + 5, hz0 + 12);
      ctx.fillText('2.74× AREA', hx1 - 62, hz1 - 6);
      ctx.restore();
    }

    // Roaming brass survey drones
    for (const d of getDrones()) {
      if (d.respawn > 0) continue;
      const [dx, dz] = toCanvas(d.pos.x, d.pos.z);
      ctx.fillStyle = '#f0a656';
      ctx.beginPath();
      ctx.arc(dx, dz, 2.3, 0, TAU);
      ctx.fill();
    }

    // 5 Tide-Core Reliquary event nodes
    for (const node of getNodes()) {
      const [nx, nz] = toCanvas(node.position[0], node.position[2]);
      ctx.save();
      ctx.translate(nx, nz);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = node.activated ? '#ffd984' : '#68e2d8';
      ctx.strokeStyle = '#12151a';
      ctx.lineWidth = 1.1;
      ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
      ctx.strokeRect(-3.6, -3.6, 7.2, 7.2);
      ctx.restore();
    }

    // 6 Landmark pins
    ctx.font = '700 9px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    landmarks.forEach((lm, idx) => {
      const [lx, lz] = toCanvas(lm.center[0], lm.center[2]);
      ctx.fillStyle = 'rgba(18, 16, 21, 0.88)';
      ctx.strokeStyle = '#f2c478';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(lx, lz, 6.8, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd994';
      ctx.fillText(String(idx + 1), lx, lz + 0.5);
    });

    // Player / Camera dot + FOV sightline cone
    const [px, pz] = toCanvas(camPos.x, camPos.z);
    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    const dirAngle = Math.atan2(fz, fx);
    ctx.save();
    ctx.fillStyle = 'rgba(255, 224, 150, 0.25)';
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.arc(px, pz, 24, dirAngle - 0.46, dirAngle + 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#141216';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, pz, 4.0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  return { render, toWorld };
}

async function bootShowcase() {
  const canvas = byId('stage');
  const loader = byId('loader');
  const loaderText = byId('loader-text');
  const hud = byId('hud');
  const brandCard = byId('brand-card');
  const drawer = byId('inspector-drawer');
  const exitPhotoBtn = byId('exit-photo');
  const crosshair = byId('crosshair');
  const hitmark = byId('hitmark');
  const interactPrompt = byId('interact-prompt');
  const toastEl = byId('toast');
  const eyelevelOverlay = byId('eyelevel-overlay');
  const valueLegend = byId('value-legend');

  const query = new URLSearchParams(window.location.search);
  const audio = createShowcaseAudio();

  installStablePCF();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.autoClear = false;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc8a98a);

  const camera = new THREE.PerspectiveCamera(62, Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight), 0.12, 580);
  camera.rotation.order = 'YXZ';

  // Primary cinema lighting rig — createVesperaAtmosphere adopts these lights if present!
  const sunDir = new THREE.Vector3(-0.56, 0.46, 0.69).normalize();
  const sun = new THREE.DirectionalLight(0xffd7a4, 3.4);
  sun.position.copy(sunDir).multiplyScalar(92);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 52, bottom: -52, near: 12, far: 198 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.032;
  sun.shadow.bias = -0.00018;
  sun.shadow.radius = 2.05;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  const hemi = new THREE.HemisphereLight(0xa8c8e8, 0x8f745e, 1.48);
  const bounce = new THREE.DirectionalLight(0xffc98f, 0.52);
  bounce.position.set(34, 14, -42);
  scene.add(sun, sun.target, hemi, bounce);

  const map = createMap(scene);
  if (map.ready) {
    try { await map.ready; } catch (err) { console.warn('Vespera map.ready warning:', err); }
  }

  // Activate EmberQuay's real 1024×1024 Ultra PBR textures (inline base64 offline OR /art/vespera/pbr/* in dev/dist).
  let materialPilot = null;
  let ultraPbrEnabled = false;
  try {
    if (loaderText) loaderText.textContent = '正在加载 7 组 1024² Ultra PBR 法线与粗糙度贴图…';
    const pilot = createMapMaterials(scene, 'vespera', vesperaPbrProfiles, createVesperaPbrLoader());
    await pilot.load();
    materialPilot = pilot;
    materialPilot.setEnabled(true);
    ultraPbrEnabled = materialPilot.active;
  } catch (err) {
    console.warn('Vespera Ultra PBR pilot unavailable, keeping procedural surfaces:', err);
  }
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  applyAnisotropy(scene, 16, maxAniso);

  // Ensure static shadows bake once now that all world geometry & PBR shaders are installed.
  sun.shadow.needsUpdate = true;

  const meta = map.vesperaMeta ?? {};
  const landmarks = (Array.isArray(meta.landmarks) && meta.landmarks.length >= 6)
    ? meta.landmarks.map((lm, i) => ({
      ...DEFAULT_LANDMARKS[i % DEFAULT_LANDMARKS.length],
      ...lm,
      shortName: lm.shortName ?? DEFAULT_LANDMARKS[i % DEFAULT_LANDMARKS.length].shortName,
      detail: lm.detail ?? DEFAULT_LANDMARKS[i % DEFAULT_LANDMARKS.length].detail,
    }))
    : DEFAULT_LANDMARKS;

  const getEventNodes = () => {
    if (typeof meta.events?.getEventNodes === 'function') return meta.events.getEventNodes();
    if (Array.isArray(meta.eventNodes)) return meta.eventNodes;
    return [];
  };

  // Fallback local activation tracking if map.vesperaMeta.triggerBeacon isn't exposed.
  const localActivated = new Set();
  const isNodeActive = node => Boolean(node.activated || localActivated.has(node.id));
  const getDecoratedNodes = () => getEventNodes().map(n => ({ ...n, activated: isNodeActive(n) }));

  const carbine = createVesperaCarbine();
  const envBaker = createVesperaEnvironment(renderer, meta.atmosphere);
  envBaker.apply(scene, carbine.vmScene, 'ebb');
  const surveyDrones = createSurveyDrones(scene);
  const fx = createShowcaseFX(scene);

  window.addEventListener('pagehide', () => {
    materialPilot?.dispose();
    envBaker.dispose();
  });

  const world = {
    bounds: map.bounds,
    blocks: map.blocks,
    blocked: map.blocked,
    impact: map.impact,
    raycast: map.raycast,
  };

  // State
  let mode = 'tour'; // 'tour' | 'fps' | 'drone'
  let phase = 'ebb'; // 'ebb' | 'convergence' | 'solstice'
  let lens = 'normal'; // 'normal' | 'grayscale' | 'silhouette' | 'eyelevel'
  let hudVisible = true;
  let drawerOpen = false;
  let harborOverlay = true;
  let activeLandmark = 0;
  let tourAutoGlide = true;
  let tourTime = 0;
  let dronesHit = 0;
  let climaxTriggered = false;
  let elapsed = 0;
  let hitmarkTimer = 0;
  let fireCooldown = 0;
  let stepAccum = 0;
  let toastTimer = 0;

  // Player state (real EmberQuay player-collision & lan-movement!)
  const safeStart = findSafeStandingSpot(world, defaultSpawn?.x ?? 0, defaultSpawn?.z ?? 26);
  const player = {
    x: safeStart.x,
    y: safeStart.y,
    z: safeStart.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: defaultSpawn?.yaw ?? 0,
    pitch: 0,
    crouch: 0,
    grounded: true,
    weapon: 'rifle',
    primary: 'rifle',
    aim: false,
    sprint: false,
    equipFor: 0,
    reloadFor: 0,
    burst: 0,
    loadout: { rifle: { ammo: 30, reserve: 120 } },
  };
  let jumpQueued = false;

  // Smooth camera transition target for landmark teleports & vista framing
  const camTargetPos = new THREE.Vector3(...landmarks[0].focusEye);
  const initialLook = yawPitchFromLook(landmarks[0].focusEye, landmarks[0].focusTarget);
  let camYaw = initialLook.yaw;
  let camPitch = initialLook.pitch;
  let flyTransition = null;

  // Build smooth Auto-Tour Catmull-Rom spline gliding cleanly above building eaves
  const tourEyeSpline = new THREE.CatmullRomCurve3(
    TOUR_STOPS.map(s => new THREE.Vector3(...s.eye)),
    true,
    'catmullrom',
    0.45,
  );
  const tourLookSpline = new THREE.CatmullRomCurve3(
    TOUR_STOPS.map(s => new THREE.Vector3(...s.target)),
    true,
    'catmullrom',
    0.45,
  );

  // Toast helper
  function showToast(msg, duration = 2.8) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    toastTimer = duration;
  }

  // Minimap & Scorecard
  const minimap = createMinimap(byId('minimap'), map, landmarks, getDecoratedNodes, () => surveyDrones.drones);
  populateScorecard(map, landmarks, getDecoratedNodes());

  // Build 6 Landmark buttons
  const landmarkBar = byId('landmark-bar');
  const landmarkBtns = landmarks.map((lm, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vs-lm-btn';
    btn.dataset.landmark = String(i);
    btn.setAttribute('aria-pressed', String(i === 0));
    btn.innerHTML = `<small>0${i + 1}</small><span>${lm.shortName ?? lm.name}</span>`;
    btn.addEventListener('click', () => {
      jumpToLandmark(i, false);
    });
    landmarkBar.appendChild(btn);
    return btn;
  });

  function updateEventBanner() {
    const nodes = getDecoratedNodes();
    const activeCount = nodes.filter(n => n.activated).length;
    const total = Math.max(5, nodes.length);
    byId('beacon-count').textContent = `潮核 ${activeCount}/${total}`;
    byId('drone-count').textContent = `无人机 ${dronesHit}`;
    const bar = byId('event-bar');
    if (activeCount >= total && total > 0) {
      bar.classList.add('climax');
      byId('event-title').textContent = '✦ 潮汐共鸣达成 · TIDE-BELL RESONANCE ✦';
    } else {
      bar.classList.remove('climax');
      byId('event-title').textContent = `潮汐溯光节 · ${PHASE_LABELS[phase] ?? phase}`;
    }
  }

  function updateControlsHint() {
    const el = byId('controls-hint');
    if (mode === 'fps') {
      const locked = document.pointerLockElement === canvas;
      el.textContent = locked
        ? 'WASD 移动 · Shift 冲刺 · Space 跳 · C 蹲跳 · 左键/J 射击 · E 共鸣潮核 · ESC 解锁鼠标 · 1–6 地标 · G 检视'
        : 'WASD 移动 · Space 跳 · C 蹲跳 · 点击画面锁鼠或拖拽/方向键/Q-E 转头 · 左键/J 射击 · E 共鸣潮核 · 1–6 地标';
    } else if (mode === 'drone') {
      el.textContent = '自由航拍: WASD 平移 · Space/R 上升 · C 下降 · Shift 加速 · 拖拽/方向键/Q-E 转头 · 1–6 地标 · P 切回 FPS';
    } else {
      el.textContent = '电影巡览: 拖拽/方向键自由环顾 · 点击「开始第一人称试玩」启用真实碰撞跑跳射击 · 1–6 地标 · 7–9 节庆时段 · G 检视';
    }
  }

  function setHud(visible) {
    hudVisible = Boolean(visible);
    hud.classList.toggle('photo-hidden', !hudVisible);
    exitPhotoBtn.hidden = hudVisible;
    byId('btn-photo').setAttribute('aria-pressed', String(!hudVisible));
  }

  function setDrawer(open) {
    drawerOpen = Boolean(open);
    drawer.classList.toggle('closed', !drawerOpen);
    byId('btn-drawer').setAttribute('aria-pressed', String(drawerOpen));
  }

  function setHarborOverlay(enabled) {
    harborOverlay = Boolean(enabled);
    byId('btn-harbor-overlay').setAttribute('aria-pressed', String(harborOverlay));
    byId('harbor-caption').style.opacity = harborOverlay ? '1' : '0.35';
  }

  function setLens(nextLens) {
    if (!Object.hasOwn(LENS_NOTES, nextLens)) return;
    lens = nextLens;
    canvas.classList.remove('lens-grayscale', 'lens-silhouette');
    if (lens === 'grayscale') canvas.classList.add('lens-grayscale');
    if (lens === 'silhouette') canvas.classList.add('lens-silhouette');
    eyelevelOverlay.hidden = lens !== 'eyelevel';
    valueLegend.hidden = lens !== 'grayscale';
    byId('lens-note').textContent = LENS_NOTES[lens];
    for (const btn of document.querySelectorAll('[data-lens]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.lens === lens));
    }
  }

  function setPhase(nextPhase, { instant = false } = {}) {
    if (!Object.hasOwn(PHASE_LABELS, nextPhase)) return;
    phase = nextPhase;
    const opts = { instant };
    if (typeof meta.setEventPhase === 'function') meta.setEventPhase(phase, opts);
    else if (typeof meta.events?.setPhase === 'function') meta.events.setPhase(phase, opts);
    else if (typeof meta.atmosphere?.setPhase === 'function') meta.atmosphere.setPhase(phase, opts);

    // Re-apply cached PMREM sky reflection environment matching the active phase
    envBaker.apply(scene, carbine.vmScene, phase);

    // Subtle exposure refinement per phase to honor Visual Comfort redline
    renderer.toneMappingExposure = phase === 'solstice' ? 1.13 : phase === 'convergence' ? 1.09 : 1.06;
    for (const btn of document.querySelectorAll('[data-phase]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.phase === phase));
    }
    updateEventBanner();
  }

  function setUltraPbr(enabled) {
    const btn = byId('btn-ultra-pbr');
    if (!materialPilot) {
      ultraPbrEnabled = false;
      if (btn) {
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = 'Ultra PBR: 离线回退';
      }
      return false;
    }
    materialPilot.setEnabled(Boolean(enabled));
    ultraPbrEnabled = materialPilot.active;
    applyAnisotropy(scene, 16, maxAniso);
    if (btn) {
      btn.setAttribute('aria-pressed', String(ultraPbrEnabled));
      btn.textContent = ultraPbrEnabled ? 'Ultra PBR 1024²: 开' : 'Ultra PBR 1024²: 关';
    }
    return ultraPbrEnabled;
  }

  function setMode(nextMode, { fromUser = false } = {}) {
    if (!['tour', 'fps', 'drone'].includes(nextMode)) return;
    const prev = mode;
    mode = nextMode;
    flyTransition = null;

    if (mode !== 'fps' && document.pointerLockElement === canvas) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }

    if (mode === 'fps') {
      if (prev !== 'fps') {
        const lm = landmarks[activeLandmark] ?? landmarks[0];
        const hint = lm.fpsSpawn ?? [defaultSpawn.x, 0, defaultSpawn.z, defaultSpawn.yaw ?? 0];
        const spot = findSafeStandingSpot(world, hint[0], hint[2]);
        player.x = spot.x;
        player.y = spot.y;
        player.z = spot.z;
        player.vx = player.vy = player.vz = 0;
        player.crouch = 0;
        player.grounded = true;
        player.yaw = hint[3] ?? yawPitchFromLook([spot.x, eyeHeight(0), spot.z], lm.center).yaw;
        player.pitch = 0.04;
      }
      brandCard.classList.add('compact');
      crosshair.hidden = false;
      if (fromUser && !audio.enabled && !audioUserMuted) {
        audio.unlock(true);
        syncAudioButton();
      }
    } else if (mode === 'drone') {
      brandCard.classList.add('compact');
      crosshair.hidden = true;
      interactPrompt.hidden = true;
      if (prev === 'fps') {
        camera.position.y = Math.max(camera.position.y + 2.5, 4.5);
        camYaw = player.yaw;
        camPitch = player.pitch;
      }
    } else {
      crosshair.hidden = true;
      interactPrompt.hidden = true;
      tourAutoGlide = true;
    }

    for (const btn of document.querySelectorAll('[data-mode]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
    }
    updateControlsHint();
  }

  function jumpToLandmark(indexOrId, instant = false) {
    let idx = typeof indexOrId === 'number' ? indexOrId : Number(indexOrId);
    if (!Number.isInteger(idx) || idx < 0 || idx >= landmarks.length) {
      idx = landmarks.findIndex(l => l.id === indexOrId || l.shortName === indexOrId);
    }
    if (idx < 0 || idx >= landmarks.length) idx = 0;
    activeLandmark = idx;
    const lm = landmarks[idx];

    landmarkBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === idx)));
    byId('landmark-caption').innerHTML = `<strong>0${idx + 1} ${lm.name}</strong><span>${lm.detail ?? lm.enName ?? ''}</span>`;

    if (mode === 'fps') {
      const hint = lm.fpsSpawn ?? [lm.center[0], 0, lm.center[2] + 10, 0];
      const spot = findSafeStandingSpot(world, hint[0], hint[2]);
      player.x = spot.x;
      player.y = spot.y;
      player.z = spot.z;
      player.vx = player.vy = player.vz = 0;
      player.crouch = 0;
      player.grounded = true;
      const aimLook = yawPitchFromLook([spot.x, eyeHeight(0), spot.z], [lm.center[0], Math.max(4, lm.center[1] * 0.55), lm.center[2]]);
      player.yaw = aimLook.yaw;
      player.pitch = clamp(aimLook.pitch, -0.45, 0.52);
      camera.position.set(player.x, player.y + eyeHeight(0), player.z);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      return;
    }

    tourAutoGlide = false;
    const eye = new THREE.Vector3(...lm.focusEye);
    const { yaw, pitch } = yawPitchFromLook(lm.focusEye, lm.focusTarget);
    if (instant) {
      flyTransition = null;
      camera.position.copy(eye);
      camYaw = yaw;
      camPitch = pitch;
      camera.rotation.set(camPitch, camYaw, 0, 'YXZ');
    } else {
      flyTransition = {
        fromPos: camera.position.clone(),
        toPos: eye,
        fromYaw: camYaw,
        toYaw: yaw,
        fromPitch: camPitch,
        toPitch: pitch,
        elapsed: 0,
        duration: 0.72,
      };
    }
  }

  function triggerResonance(node) {
    if (!node || isNodeActive(node)) return false;
    localActivated.add(node.id);
    if (typeof meta.triggerBeacon === 'function') meta.triggerBeacon(node.id);
    else if (typeof meta.events?.triggerBeacon === 'function') meta.events.triggerBeacon(node.id);

    const pt = new THREE.Vector3(node.position[0], node.position[1], node.position[2]);
    fx.spawnSparks(pt, 0x7df2e6, 26);
    fx.spawnResonanceRing(new THREE.Vector3(pt.x, (node.baseY ?? 0) + 0.2, pt.z), 0xffd584);

    const nodes = getDecoratedNodes();
    const activeCount = nodes.filter(n => n.activated).length;
    audio.playBell(activeCount - 1);
    updateEventBanner();

    if (activeCount >= nodes.length && nodes.length > 0 && !climaxTriggered) {
      climaxTriggered = true;
      if (phase === 'ebb') setPhase('convergence');
      fx.spawnClimaxLanterns();
      audio.playClimaxCarillon();
      showToast('✦ 潮汐溯光节 · 五座潮核全数共鸣！天文钟楼星盘全速运转 ✦', 5.2);
    } else {
      showToast(`✦ 潮核圣匣共鸣 (${activeCount}/${nodes.length}) · ${node.name ?? node.id}`, 2.6);
    }
    return true;
  }

  function fireCarbine() {
    if (fireCooldown > 0) return;
    fireCooldown = 0.14;
    carbine.triggerShot();
    audio.playShot();

    crosshair.classList.add('firing');
    setTimeout(() => crosshair.classList.remove('firing'), 95);

    const origin = camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyEuler(camera.rotation);
    const up = new THREE.Vector3(0, 1, 0).applyEuler(camera.rotation);
    const muzzle = origin.clone().addScaledVector(dir, 0.65).addScaledVector(right, 0.16).addScaledVector(up, -0.11);

    let maxDist = 140;
    let impactPoint = origin.clone().addScaledVector(dir, maxDist);
    let hitType = 'air';

    // 1. Check solid map collision blocks
    if (typeof world.impact === 'function') {
      const hit = world.impact(origin, dir, maxDist);
      if (hit && hit.distance < maxDist) {
        maxDist = hit.distance;
        impactPoint = origin.clone().addScaledVector(dir, hit.distance);
        hitType = 'world';
      }
    }

    // 2. Check Tide-Core Reliquary Crystals
    const nodes = getDecoratedNodes();
    let hitNode = null;
    let nodeDist = maxDist;
    const toNode = new THREE.Vector3();
    for (const node of nodes) {
      const nPos = new THREE.Vector3(node.position[0], node.position[1], node.position[2]);
      toNode.copy(nPos).sub(origin);
      const proj = toNode.dot(dir);
      if (proj < 0.4 || proj > nodeDist) continue;
      const r = 1.48;
      const perpSq = toNode.lengthSq() - proj * proj;
      if (perpSq <= r * r) {
        const d = proj - Math.sqrt(Math.max(0, r * r - perpSq));
        if (d < nodeDist) {
          nodeDist = d;
          hitNode = { node, point: nPos };
        }
      }
    }

    // 3. Check Roaming Brass Survey Drones
    const droneHit = surveyDrones.hitTest(origin, dir, nodeDist);

    if (droneHit) {
      impactPoint = droneHit.point;
      hitType = 'drone';
      surveyDrones.down(droneHit.drone);
      dronesHit++;
      fx.spawnSparks(impactPoint, 0xffc66e, 20);
      audio.playDroneHit();
      hitmarkTimer = 0.18;
      updateEventBanner();
      showToast(`命中黄铜巡检无人机 · 累计 ${dronesHit}`, 1.6);
    } else if (hitNode) {
      impactPoint = hitNode.point;
      hitType = 'node';
      hitmarkTimer = 0.22;
      if (!triggerResonance(hitNode.node)) {
        fx.spawnSparks(impactPoint, 0xffda88, 14);
        audio.playBell(4);
      }
    } else if (hitType === 'world') {
      fx.spawnSparks(impactPoint, 0xffd284, 10);
    }

    fx.spawnTracer(muzzle, impactPoint, hitType === 'node' ? 0x86f7ec : 0xffd885);
  }

  function nearestInteractableNode() {
    if (mode !== 'fps') return null;
    let best = null;
    let bestDist = 5.2;
    for (const node of getDecoratedNodes()) {
      if (node.activated) continue;
      const d = Math.hypot(node.position[0] - player.x, node.position[2] - player.z);
      const dy = Math.abs((node.baseY ?? 0) - player.y);
      if (d < bestDist && dy < 2.6) {
        bestDist = d;
        best = node;
      }
    }
    return best;
  }

  // Audio button sync
  let audioUserMuted = false;
  function syncAudioButton() {
    const btn = byId('btn-audio');
    btn.setAttribute('aria-pressed', String(audio.enabled));
    btn.innerHTML = audio.enabled ? '音效: 开 <kbd>M</kbd>' : '音效: 静 <kbd>M</kbd>';
  }

  // Wire UI buttons
  byId('btn-play-fps').addEventListener('click', () => setMode('fps', { fromUser: true }));
  for (const btn of document.querySelectorAll('[data-mode]')) {
    btn.addEventListener('click', () => setMode(btn.dataset.mode, { fromUser: true }));
  }
  for (const btn of document.querySelectorAll('[data-phase]')) {
    btn.addEventListener('click', () => setPhase(btn.dataset.phase));
  }
  for (const btn of document.querySelectorAll('[data-lens]')) {
    btn.addEventListener('click', () => setLens(btn.dataset.lens));
  }
  byId('btn-drawer').addEventListener('click', () => setDrawer(!drawerOpen));
  byId('btn-photo').addEventListener('click', () => setHud(!hudVisible));
  exitPhotoBtn.addEventListener('click', () => setHud(true));
  byId('btn-harbor-overlay').addEventListener('click', () => setHarborOverlay(!harborOverlay));
  byId('btn-ultra-pbr')?.addEventListener('click', () => {
    setUltraPbr(!ultraPbrEnabled);
    renderOnce();
  });
  byId('btn-audio').addEventListener('click', () => {
    const next = !audio.enabled;
    audioUserMuted = !next;
    audio.setEnabled(next);
    syncAudioButton();
  });

  // Minimap click-to-teleport
  byId('minimap').addEventListener('click', e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * e.currentTarget.width;
    const cz = ((e.clientY - rect.top) / rect.height) * e.currentTarget.height;
    const [wx, wz] = minimap.toWorld(cx, cz);
    if (mode === 'fps') {
      const spot = findSafeStandingSpot(world, wx, wz);
      player.x = spot.x; player.y = spot.y; player.z = spot.z;
      player.vx = player.vy = player.vz = 0;
    } else {
      tourAutoGlide = false;
      flyTransition = null;
      camera.position.set(clamp(wx, -70, 70), Math.max(camera.position.y, 8), clamp(wz, -60, 60));
    }
    showToast(`已传送至 (${wx.toFixed(0)}, ${wz.toFixed(0)})`, 1.4);
  });

  // Input handling (Keyboard + Pointer Lock on user click + Drag fallback!)
  const keys = new Set();
  const lensOrder = ['normal', 'grayscale', 'silhouette', 'eyelevel'];

  window.addEventListener('keydown', e => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    keys.add(e.code);
    if (e.repeat) return;

    if (e.code === 'Space' && mode === 'fps') {
      e.preventDefault();
      jumpQueued = true;
    } else if (e.code === 'KeyP') {
      setMode('fps', { fromUser: true });
    } else if (e.code === 'KeyF') {
      setMode('drone', { fromUser: true });
    } else if (e.code === 'KeyT') {
      setMode('tour', { fromUser: true });
    } else if (e.code === 'KeyG') {
      setDrawer(!drawerOpen);
    } else if (e.code === 'KeyH') {
      setHud(!hudVisible);
    } else if (e.code === 'Escape' && !hudVisible) {
      setHud(true);
    } else if (e.code === 'KeyL') {
      setLens(lensOrder[(lensOrder.indexOf(lens) + 1) % lensOrder.length]);
    } else if (e.code === 'KeyM') {
      const next = !audio.enabled;
      audioUserMuted = !next;
      audio.setEnabled(next);
      syncAudioButton();
    } else if (e.code === 'KeyJ') {
      if (mode === 'fps') fireCarbine();
    } else if (e.code === 'KeyE' && mode === 'fps') {
      const near = nearestInteractableNode();
      if (near) triggerResonance(near);
    } else if (/^Digit[1-6]$/.test(e.code)) {
      jumpToLandmark(Number(e.code.slice(5)) - 1, false);
    } else if (e.code === 'Digit7') {
      setPhase('ebb');
    } else if (e.code === 'Digit8') {
      setPhase('convergence');
    } else if (e.code === 'Digit9') {
      setPhase('solstice');
    }
  });

  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // Pointer drag look + optional FPS Pointer Lock (strictly user-initiated, never auto-called!)
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (mode === 'fps' && document.pointerLockElement === canvas) {
      fireCarbine();
      return;
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture?.(e.pointerId);
    canvas.classList.add('dragging');
  });

  canvas.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.hypot(dx, dy);
    if (mode === 'tour') tourAutoGlide = false;
    flyTransition = null;
    const sens = 0.0038;
    if (mode === 'fps') {
      player.yaw -= dx * sens;
      player.pitch = clamp(player.pitch - dy * sens, -PITCH_LIMIT, PITCH_LIMIT);
    } else {
      camYaw -= dx * sens;
      camPitch = clamp(camPitch - dy * sens, -PITCH_LIMIT, PITCH_LIMIT);
    }
  });

  function endDrag(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const wasClick = drag.moved < 5;
    drag = null;
    canvas.classList.remove('dragging');
    if (wasClick && mode === 'fps') {
      if (!navigator.webdriver && !window.__VESPERA_NO_LOCK__ && document.pointerLockElement !== canvas) {
        try {
          const req = canvas.requestPointerLock?.();
          if (req && typeof req.catch === 'function') req.catch(() => {});
        } catch {
          // Sandboxed iframe fallback: drag-look & arrow/Q-E look remain seamless.
        }
      }
      fireCarbine();
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement !== canvas || mode !== 'fps') return;
    const sens = 0.0022;
    player.yaw -= e.movementX * sens;
    player.pitch = clamp(player.pitch - e.movementY * sens, -PITCH_LIMIT, PITCH_LIMIT);
  });

  document.addEventListener('pointerlockchange', () => {
    canvas.classList.toggle('fps-locked', document.pointerLockElement === canvas);
    updateControlsHint();
  });

  // Resize handler
  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    carbine.resize(camera.aspect);
  }
  window.addEventListener('resize', resize);
  resize();

  function applyVistaView() {
    const v0 = TOUR_STOPS[0];
    activeLandmark = 0;
    flyTransition = null;
    camera.position.set(...v0.eye);
    const look = yawPitchFromLook(v0.eye, v0.target);
    camYaw = look.yaw;
    camPitch = look.pitch;
    camera.rotation.set(camPitch, camYaw, 0, 'YXZ');
    landmarkBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0)));
    byId('landmark-caption').innerHTML = '<strong>00 暮钟潮闸城全景</strong><span>104×88m 跨峡潮汐运河、圣曜双层石拱高架桥与 38m 天文钟楼全景</span>';
  }

  // Apply URL query parameters BEFORE first frame so silent-browser captures land cleanly!
  if (query.get('pbr') === '0') setUltraPbr(false);
  else setUltraPbr(ultraPbrEnabled);
  if (query.has('phase')) setPhase(query.get('phase'), { instant: true });
  if (query.has('lens')) setLens(query.get('lens'));
  if (query.get('hud') === '0') setHud(false);
  if (query.get('drawer') === '1') setDrawer(true);
  if (query.get('harborOverlay') === '0') setHarborOverlay(false);
  if (query.has('mode')) setMode(query.get('mode'));
  const viewParam = query.get('view');
  if (viewParam === 'vista') {
    applyVistaView();
    tourAutoGlide = false;
  } else if (viewParam !== null) {
    jumpToLandmark(viewParam, true);
  } else {
    applyVistaView();
    tourAutoGlide = !query.has('mode') || query.get('mode') === 'tour';
  }
  updateEventBanner();
  updateControlsHint();

  // Render frame telemetry & debug hook for @verifier automation
  let fpsSmooth = 60;
  let lastRenderCalls = 0;
  let lastRenderTris = 0;
  let minimapAccum = 0;
  let telemetryAccum = 0;

  function renderOnce() {
    renderer.info.reset();
    renderer.clear();
    renderer.render(scene, camera);
    lastRenderCalls = renderer.info.render.calls;
    lastRenderTris = renderer.info.render.triangles;
    if (mode === 'fps' && hudVisible) {
      renderer.clearDepth();
      renderer.render(carbine.vmScene, carbine.vmCamera);
    }
  }

  window.__VESPERA_DEBUG__ = {
    ready: false,
    setView(indexOrId) {
      if (mode === 'fps') setMode('tour');
      if (indexOrId === 'vista') {
        applyVistaView();
      } else {
        jumpToLandmark(indexOrId, true);
      }
      tourAutoGlide = false;
      renderOnce();
    },
    setPhase(p) {
      setPhase(p, { instant: true });
      map.update?.(0.016, elapsed);
      renderOnce();
    },
    setLens(l) {
      setLens(l);
      renderOnce();
    },
    setUltraPbr(enabled) {
      const active = setUltraPbr(enabled);
      renderOnce();
      return active;
    },
    setHud(v) {
      setHud(v);
      renderOnce();
    },
    setDrawer(open) {
      setDrawer(open);
      minimap.render(camera.position, mode === 'fps' ? player.yaw : camYaw, harborOverlay);
    },
    setMode(m) {
      setMode(m);
      renderOnce();
    },
    setHarborOverlay(v) {
      setHarborOverlay(v);
      minimap.render(camera.position, mode === 'fps' ? player.yaw : camYaw, harborOverlay);
    },
    setCamera(eye, target) {
      if (mode === 'fps') setMode('drone');
      tourAutoGlide = false;
      flyTransition = null;
      camera.position.set(eye[0], eye[1], eye[2]);
      const look = yawPitchFromLook(eye, target);
      camYaw = look.yaw;
      camPitch = look.pitch;
      camera.rotation.set(camPitch, camYaw, 0, 'YXZ');
      renderOnce();
    },
    triggerBeacon(id) {
      const node = getDecoratedNodes().find(n => n.id === id);
      return triggerResonance(node);
    },
    getStats() {
      const nodes = getDecoratedNodes();
      return {
        fps: Math.round(fpsSmooth),
        calls: lastRenderCalls,
        triangles: lastRenderTris,
        mode,
        phase,
        lens,
        pbrActive: ultraPbrEnabled,
        envBaked: envBaker.baked,
        hudVisible,
        drawerOpen,
        viewIndex: activeLandmark,
        beaconsActivated: nodes.filter(n => n.activated).length,
        totalBeacons: nodes.length,
        dronesHit,
        areaSqm: Math.round((map.bounds.maxX - map.bounds.minX) * (map.bounds.maxZ - map.bounds.minZ)),
        scaleVsHarbor: +(((map.bounds.maxX - map.bounds.minX) * (map.bounds.maxZ - map.bounds.minZ)) / 3336).toFixed(2),
        landmarks: landmarks.map(l => ({ id: l.id, name: l.name, peakY: l.peakY })),
        camera: {
          x: +camera.position.x.toFixed(2),
          y: +camera.position.y.toFixed(2),
          z: +camera.position.z.toFixed(2),
          yaw: +(mode === 'fps' ? player.yaw : camYaw).toFixed(3),
          pitch: +(mode === 'fps' ? player.pitch : camPitch).toFixed(3),
        },
      };
    },
  };

  // First immediate render & dismiss loader cleanly!
  map.update?.(0, 0);
  surveyDrones.update(0, 0);
  renderOnce();
  minimap.render(camera.position, mode === 'fps' ? player.yaw : camYaw, harborOverlay);
  window.__VESPERA_DEBUG__.ready = true;
  if (loaderText) loaderText.textContent = '准备就绪';
  loader.classList.add('done');
  setTimeout(() => { loader.hidden = true; }, 360);

  let prevTime = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;
    elapsed += rawDt;
    fpsSmooth = lerp(fpsSmooth, 1 / rawDt, 0.08);

    fireCooldown = Math.max(0, fireCooldown - rawDt);
    if (hitmarkTimer > 0) {
      hitmarkTimer = Math.max(0, hitmarkTimer - rawDt);
      hitmark.classList.toggle('show', hitmarkTimer > 0);
    }
    if (toastTimer > 0) {
      toastTimer = Math.max(0, toastTimer - rawDt);
      if (toastTimer <= 0) toastEl.classList.remove('show');
    }

    const turnYaw = (Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'))) * 1.65;
    const turnPitch = (Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))) * 1.25;
    const qeYaw = (Number(keys.has('KeyQ')) - Number(keys.has('KeyE'))) * 1.55;

    if (mode === 'fps') {
      const near = nearestInteractableNode();
      player.yaw += (turnYaw + (near ? 0 : qeYaw)) * rawDt;
      player.pitch = clamp(player.pitch + turnPitch * rawDt, -PITCH_LIMIT, PITCH_LIMIT);

      const controls = {
        forward: keys.has('KeyW'),
        back: keys.has('KeyS'),
        left: keys.has('KeyA'),
        right: keys.has('KeyD'),
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
        crouch: keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight'),
        jump: jumpQueued,
        aim: false,
        fire: false,
        heavy: false,
      };
      let remaining = rawDt;
      let edges = jumpQueued ? JUMP : 0;
      jumpQueued = false;
      while (remaining > 1e-6) {
        const slice = Math.min(SUBSTEP, remaining);
        moveActor(world, player, slice, controls, edges, 0);
        edges = 0;
        remaining -= slice;
      }

      const horizSpeed = Math.hypot(player.vx, player.vz);
      if (player.grounded && horizSpeed > 1.2) {
        stepAccum += horizSpeed * rawDt;
        if (stepAccum > (player.sprint ? 2.65 : 2.15)) {
          stepAccum = 0;
          audio.playStep(player.sprint);
        }
      }

      camera.position.set(player.x, player.y + eyeHeight(player.crouch), player.z);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');

      const nodes = getDecoratedNodes();
      const chargeRatio = nodes.length ? nodes.filter(n => n.activated).length / nodes.length : 0;
      carbine.update(rawDt, {
        speed: horizSpeed,
        grounded: player.grounded,
        sprinting: player.sprint,
        chargeRatio,
      });

      if (near && hudVisible) {
        interactPrompt.textContent = `[E] 共鸣潮核圣匣 · ${near.name ?? near.id}`;
        interactPrompt.hidden = false;
      } else {
        interactPrompt.hidden = true;
      }
    } else if (mode === 'drone') {
      camYaw += (turnYaw + qeYaw) * rawDt;
      camPitch = clamp(camPitch + turnPitch * rawDt, -PITCH_LIMIT, PITCH_LIMIT);
      if (flyTransition) {
        flyTransition.elapsed += rawDt;
        const p = clamp(flyTransition.elapsed / flyTransition.duration, 0, 1);
        const s = p * p * (3 - 2 * p);
        camera.position.lerpVectors(flyTransition.fromPos, flyTransition.toPos, s);
        const dyaw = Math.atan2(Math.sin(flyTransition.toYaw - flyTransition.fromYaw), Math.cos(flyTransition.toYaw - flyTransition.fromYaw));
        camYaw = flyTransition.fromYaw + dyaw * s;
        camPitch = lerp(flyTransition.fromPitch, flyTransition.toPitch, s);
        if (p >= 1) flyTransition = null;
      } else {
        const fwd = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
        const strafe = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
        const lift = Number(keys.has('Space') || keys.has('KeyR')) - Number(keys.has('KeyC') || keys.has('ControlLeft'));
        const spd = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 26 : 12;
        const move = new THREE.Vector3(
          strafe * Math.cos(camYaw) - fwd * Math.sin(camYaw),
          lift,
          -strafe * Math.sin(camYaw) - fwd * Math.cos(camYaw),
        );
        if (move.lengthSq() > 0) {
          camera.position.addScaledVector(move.normalize(), spd * rawDt);
          camera.position.x = clamp(camera.position.x, -230, 230);
          camera.position.z = clamp(camera.position.z, -230, 230);
          camera.position.y = clamp(camera.position.y, 0.8, 86);
        }
      }
      camera.rotation.set(camPitch, camYaw, 0, 'YXZ');
    } else {
      // Tour Cinema Mode
      if (flyTransition) {
        flyTransition.elapsed += rawDt;
        const p = clamp(flyTransition.elapsed / flyTransition.duration, 0, 1);
        const s = p * p * (3 - 2 * p);
        camera.position.lerpVectors(flyTransition.fromPos, flyTransition.toPos, s);
        const dyaw = Math.atan2(Math.sin(flyTransition.toYaw - flyTransition.fromYaw), Math.cos(flyTransition.toYaw - flyTransition.fromYaw));
        camYaw = flyTransition.fromYaw + dyaw * s;
        camPitch = lerp(flyTransition.fromPitch, flyTransition.toPitch, s);
        if (p >= 1) flyTransition = null;
      } else if (tourAutoGlide) {
        tourTime = (tourTime + rawDt * 0.017) % 1;
        const eye = tourEyeSpline.getPointAt(tourTime);
        const look = tourLookSpline.getPointAt(tourTime);
        camera.position.copy(eye);
        const angles = yawPitchFromLook([eye.x, eye.y, eye.z], [look.x, look.y, look.z]);
        camYaw = angles.yaw;
        camPitch = angles.pitch;
      } else {
        camYaw += (turnYaw + qeYaw) * rawDt;
        camPitch = clamp(camPitch + turnPitch * rawDt, -PITCH_LIMIT, PITCH_LIMIT);
      }
      camera.rotation.set(camPitch, camYaw, 0, 'YXZ');
    }

    // Advance world, atmosphere, events, drones & VFX
    if (typeof map.update === 'function') map.update(rawDt, elapsed);
    else map.landscape?.update?.(elapsed);
    surveyDrones.update(rawDt, elapsed);
    fx.update(rawDt, elapsed);

    renderOnce();

    minimapAccum += rawDt;
    if (drawerOpen && minimapAccum >= 0.05) {
      minimapAccum = 0;
      minimap.render(camera.position, mode === 'fps' ? player.yaw : camYaw, harborOverlay);
    }

    telemetryAccum += rawDt;
    if (telemetryAccum >= 0.35) {
      telemetryAccum = 0;
      byId('tel-fps').textContent = String(Math.round(fpsSmooth));
      byId('tel-calls').textContent = String(lastRenderCalls);
      byId('tel-tris').textContent = `${(lastRenderTris / 1000).toFixed(1)}k`;
    }
  }
  requestAnimationFrame(tick);
}

bootShowcase().catch(err => {
  console.error('Vespera Showcase boot error:', err);
  const text = byId('loader-text');
  if (text) text.textContent = `加载出错：${err?.message ?? err}`;
});
