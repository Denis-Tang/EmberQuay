// Phase 2 Cinema-Grade Look-Development, ±320m Ridged Alpine Fjord Vista,
// Terraced Stone Villages, Voussoir Mountain Aqueduct & Water Cascades,
// Curved Lofted Tall-Masted Steam-Schooner, Deep Multi-Octave GLSL Water & Sky,
// and 3-Phase Live-Ops Lighting Rig for Vespera Lock (`vespera` · 暮钟潮闸城).
// Pure Node-safe (zero DOM/Canvas dependency), 9 lean batches, 0% eyeSlice occlusion.
import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';

export const VESPERA_PHASES = Object.freeze(['ebb', 'convergence', 'solstice']);
export const VESPERA_WATER_Y = -0.55;

const TAU = Math.PI * 2;
const clamp = T.MathUtils.clamp;
const lerp = T.MathUtils.lerp;
const smooth = T.MathUtils.smoothstep;

// 3 Live-Ops atmospheric lighting & sky presets ("潮汐溯光节 · Festival of the Turning Tide").
// Disciplined contrast & luminance uphold EmberQuay visual-comfort & anti-flicker redlines.
const PHASE_CONFIGS = {
  ebb: {
    label: '落潮启闸 · Golden Hour',
    sunDir: [-0.58, 0.34, 0.74],
    zenith: 0x224678,
    midSky: 0x678eb3,
    horizon: 0xe6b98b,
    sunGlow: 0xffd99e,
    cloudLit: 0xfff0d4,
    cloudShade: 0x7685a3,
    starIntensity: 0.0,
    sunDiskStrength: 0.86,
    deepWater: 0x0b3247,
    shallowWater: 0x1b5c66,
    subsurface: 0x2a7d78,
    foamColor: 0xe8dfd0,
    specIntensity: 0.36,
    canalGlow: 0.16,
    fogColor: 0xdcc0a1,
    fogDensity: 0.0033,
    sunColor: 0xffddb0,
    sunIntensity: 3.40,
    hemiSky: 0xa6c8eb,
    hemiGround: 0x886e5a,
    hemiIntensity: 1.72,
    bounceColor: 0xf0b882,
    bounceIntensity: 0.58,
    terrainAmbient: 0x6e7d96,
    terrainSun: 0xffe0b5,
    terrainRim: 0.38,
    windowGlow: 0.18,
    godRayColor: 0xffd796,
    godRayOpacity: 0.125,
    lighthouseBeamOpacity: 0.13,
    moteColor: 0xffe1a6,
    moteOpacity: 0.54,
  },
  convergence: {
    label: '钟楼鸣潮 · Tide-Bell Convergence',
    sunDir: [-0.68, 0.21, 0.70],
    zenith: 0x1b2957,
    midSky: 0x7b5272,
    horizon: 0xe6895a,
    sunGlow: 0xffae66,
    cloudLit: 0xffc78e,
    cloudShade: 0x4e4369,
    starIntensity: 0.22,
    sunDiskStrength: 0.72,
    deepWater: 0x0c243c,
    shallowWater: 0x1b4658,
    subsurface: 0x2f5e68,
    foamColor: 0xdec0aa,
    specIntensity: 0.40,
    canalGlow: 0.62,
    fogColor: 0xc5886d,
    fogDensity: 0.0039,
    sunColor: 0xffad6c,
    sunIntensity: 2.88,
    hemiSky: 0x9489b8,
    hemiGround: 0x715044,
    hemiIntensity: 1.50,
    bounceColor: 0xf7a05e,
    bounceIntensity: 0.68,
    terrainAmbient: 0x5d5678,
    terrainSun: 0xffb272,
    terrainRim: 0.48,
    windowGlow: 0.76,
    godRayColor: 0xffb26a,
    godRayOpacity: 0.195,
    lighthouseBeamOpacity: 0.36,
    moteColor: 0xffbf72,
    moteOpacity: 0.86,
  },
  solstice: {
    label: '暮蓝潮汐夜 · Blue-Hour Solstice Finale',
    sunDir: [-0.72, 0.15, 0.68],
    zenith: 0x0e1c3e,
    midSky: 0x273f70,
    horizon: 0xbc7152,
    sunGlow: 0xe69660,
    cloudLit: 0xc98c6e,
    cloudShade: 0x1b2a4e,
    starIntensity: 0.80,
    sunDiskStrength: 0.14,
    deepWater: 0x07182e,
    shallowWater: 0x13344c,
    subsurface: 0x1e4c60,
    foamColor: 0x8da0b6,
    specIntensity: 0.28,
    canalGlow: 0.96,
    fogColor: 0x3b4b70,
    fogDensity: 0.0042,
    sunColor: 0xc0d0f0,
    sunIntensity: 1.48,
    hemiSky: 0x6687c2,
    hemiGround: 0x5f4a40,
    hemiIntensity: 1.58,
    bounceColor: 0xf2aa64,
    bounceIntensity: 0.88,
    terrainAmbient: 0x3f5278,
    terrainSun: 0xdca078,
    terrainRim: 0.44,
    windowGlow: 1.0,
    godRayColor: 0x9ec0eb,
    godRayOpacity: 0.095,
    lighthouseBeamOpacity: 0.58,
    moteColor: 0xffcc7e,
    moteOpacity: 0.90,
  },
};

function makeSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2(a, b) {
  const s = Math.sin(a * 127.13 + b * 311.71) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2(a, b) {
  const i = Math.floor(a), j = Math.floor(b);
  const u = smooth(a - i, 0, 1), v = smooth(b - j, 0, 1);
  return lerp(
    lerp(hash2(i, j), hash2(i + 1, j), u),
    lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u),
    v,
  );
}

function fbm2(x, z, seed = 0) {
  return (
    noise2(x * 0.017 + seed, z * 0.017 - seed) * 0.48 +
    noise2(x * 0.039 - seed * 1.3, z * 0.039 + seed) * 0.28 +
    noise2(x * 0.086 + seed * 0.7, z * 0.086 + seed * 2.1) * 0.16 +
    noise2(x * 0.175 - seed * 0.4, z * 0.175 + seed * 1.6) * 0.08
  );
}

// Multi-octave ridged multifractal FBM for craggy alpine mountain crests & glacial couloirs.
function ridgedFbm2(x, z, seed = 0) {
  let sum = 0, amp = 0.54, freq = 0.014, weight = 1.0, norm = 0;
  for (let o = 0; o < 4; o++) {
    const n = noise2(x * freq + seed * (o + 1) * 3.1, z * freq - seed * (o + 1) * 2.3);
    let r = 1.0 - Math.abs(2.0 * n - 1.0);
    r = r * r * weight;
    weight = clamp(r * 1.65, 0.25, 1.0);
    sum += r * amp;
    norm += amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum / norm;
}

// Seamless 256x256 DataTexture for sculpted atmospheric clouds (zero DOM dependency).
function buildCloudTexture(seed = 20419) {
  const size = 256;
  const pixels = new Float32Array(size * size);
  const rng = makeSeededRng(seed);
  const smoothstep01 = t => t * t * (3 - 2 * t);
  for (let cells = 8, weight = 0.50; cells <= 128; cells *= 2, weight *= 0.52) {
    const grid = Float32Array.from({ length: cells * cells }, rng);
    const mask = cells - 1;
    for (let y = 0; y < size; y++) {
      const v = (y * cells) / size;
      const ty = smoothstep01(v - Math.floor(v));
      const row = (Math.floor(v) & mask) * cells;
      const next = ((Math.floor(v) + 1) & mask) * cells;
      for (let x = 0; x < size; x++) {
        const u = (x * cells) / size;
        const tx = smoothstep01(u - Math.floor(u));
        const a = Math.floor(u) & mask;
        const b = (a + 1) & mask;
        const top = grid[row + a] * (1 - tx) + grid[row + b] * tx;
        const bot = grid[next + a] * (1 - tx) + grid[next + b] * tx;
        pixels[y * size + x] += weight * (top * (1 - ty) + bot * ty);
      }
    }
  }
  let maxV = 0.001;
  for (let i = 0; i < pixels.length; i++) if (pixels[i] > maxV) maxV = pixels[i];
  const bytes = Uint8Array.from(pixels, v => Math.min(255, Math.round((v / maxV) * 246)));
  const texture = new T.DataTexture(bytes, size, size, T.RedFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = 16;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// Shared GLSL atmospheric gradient used by both sky dome and water Fresnel reflection.
const SKY_EVAL_GLSL = /* glsl */ `
  uniform vec3 uSunDir, uZenith, uMidSky, uHorizon, uSunGlow, uFogColor;
  uniform float uAirDensity;

  vec3 evalSkyGradient(vec3 ray) {
    float el = max(ray.y, 0.0);
    float sunAlign = max(0.0, dot(ray, uSunDir));
    float mieBroad = pow(sunAlign, 4.0) * (1.0 - smoothstep(0.0, 0.62, el));
    vec3 lowBand = mix(uHorizon, uSunGlow, mieBroad * 0.54);
    vec3 sky = mix(lowBand, uMidSky, smoothstep(0.0, 0.28, el));
    sky = mix(sky, uZenith, smoothstep(0.14, 0.84, el));
    sky = mix(uFogColor, sky, smoothstep(-0.04, 0.085, ray.y));
    return sky;
  }
`;

const SKY_VERTEX = /* glsl */ `
  varying vec3 vRay;
  void main() {
    vec3 dir = normalize(position);
    vRay = dir;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * dir, 1.0);
    gl_Position = clip.xyww;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  ${SKY_EVAL_GLSL}
  uniform vec3 uCloudLit, uCloudShade;
  uniform sampler2D uVapor;
  uniform float uClock, uStarIntensity, uSunDiskStrength;
  varying vec3 vRay;

  float starHash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(0.1031, 0.11369, 0.13787));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  void main() {
    vec3 ray = normalize(vRay);
    vec3 col = evalSkyGradient(ray);

    float sunCos = dot(ray, uSunDir);
    float sunAngle = max(0.0, 1.0 - sunCos);
    float haloWide = exp(-sunAngle * 9.5);
    float haloCore = exp(-sunAngle * 92.0);
    col += uSunGlow * (haloWide * 0.25 + haloCore * 0.35);

    if (uSunDiskStrength > 0.01 && ray.y > -0.02) {
      float edge = max(fwidth(sunAngle), 0.000004);
      float disk = 1.0 - smoothstep(0.00018 - edge, 0.00018 + edge, sunAngle);
      col += uSunGlow * disk * uSunDiskStrength * 0.85 * smoothstep(-0.01, 0.03, ray.y);
    }

    // Smooth dual-layer sculpted cumulus & cirrus cloud banks with silver-lining edges.
    if (ray.y > 0.01) {
      float invY = 1.0 / (ray.y + 0.25);
      vec2 uv1 = ray.xz * vec2(0.18, 0.34) * invY + vec2(uClock * 0.9, uClock * 0.18);
      vec2 uv2 = ray.xz * vec2(0.42, 0.62) * invY + vec2(-uClock * 0.55 + 0.37, uClock * 0.28);
      float body = texture2D(uVapor, uv1).r;
      float detail = texture2D(uVapor, uv2).r;
      float shape = body * 0.70 + detail * 0.30;
      float mask = smoothstep(0.45, 0.77, shape) * smoothstep(0.02, 0.20, ray.y) * (1.0 - smoothstep(0.76, 0.98, ray.y) * 0.45);

      float bodySun = texture2D(uVapor, uv1 + uSunDir.xz * 0.024).r;
      float rim = smoothstep(-0.08, 0.09, body - bodySun);
      vec3 cloudCol = mix(uCloudShade, uCloudLit, clamp(0.32 + rim * 0.54 + haloWide * 0.32, 0.0, 1.0));
      col = mix(col, cloudCol, mask * 0.78);
    }

    // Steady non-twinkling high-altitude blue-hour stars (comfort-safe: zero flicker).
    if (uStarIntensity > 0.01 && ray.y > 0.16) {
      vec2 st = ray.xz / (ray.y + 0.35) * 44.0;
      vec2 cell = floor(st);
      vec2 f = fract(st) - 0.5;
      float rnd = starHash(cell);
      if (rnd > 0.968) {
        vec2 off = (vec2(starHash(cell + 17.3), starHash(cell + 41.9)) - 0.5) * 0.56;
        float d = length(f - off);
        float pt = smoothstep(0.16, 0.02, d) * smoothstep(0.16, 0.45, ray.y);
        col += vec3(0.88, 0.92, 1.0) * pt * uStarIntensity * (0.38 + 0.42 * fract(rnd * 97.0));
      }
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    gl_FragColor.rgb += (dither - 0.5) * (1.0 / 255.0);
  }
`;

const WATER_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Phase 2 Photorealistic Deep Emerald-Teal Fjord & 4-Basin Canal Water Shader.
// Multi-octave derivative-filtered wave normals, Beer-Lambert depth absorption,
// emerald subsurface sun scatter, stone-wall occlusion darkening, animated lace foam,
// and comfort-clamped warm golden sun specular track (zero horizon crawl or shimmer).
const WATER_FRAGMENT = /* glsl */ `
  ${SKY_EVAL_GLSL}
  uniform vec3 uDeepWater, uShallowWater, uSubsurface, uFoamColor;
  uniform float uElapsed, uSpecIntensity, uCanalGlow;
  varying vec3 vWorldPos;

  float sdBox2(vec2 p, vec2 bMin, vec2 bMax) {
    vec2 c = 0.5 * (bMin + bMax);
    vec2 h = 0.5 * (bMax - bMin);
    vec2 q = abs(p - c) - h;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    vec3 eye = cameraPosition - vWorldPos;
    float dist = length(eye);
    vec3 V = eye / max(dist, 0.001);
    float t = uElapsed;

    // 5-layer screen-space derivative-filtered capillary & swell wave normals.
    vec2 pix = 0.5 * (abs(dFdx(p)) + abs(dFdy(p)));
    float wBroad = 1.0 - smoothstep(0.18, 1.25, dot(pix, vec2(0.80, 1.10)));
    float wMed   = 1.0 - smoothstep(0.14, 0.72, dot(pix, vec2(1.45, 1.75)));
    float wFine  = 1.0 - smoothstep(0.08, 0.42, dot(pix, vec2(3.10, 3.40)));
    float distFade = 1.0 - smoothstep(26.0, 145.0, dist);

    float swell = sin(dot(p, vec2(0.19, -0.13)) - t * 0.54);
    float crossSw = sin(dot(p, vec2(-0.31, 0.25)) + t * 0.43 + 0.58 * swell);
    float a = dot(p, vec2(0.54, 1.18)) - t * 1.12 + 1.12 * swell;
    float b = dot(p, vec2(-1.14, 0.70)) - t * 0.86 - 0.84 * crossSw;
    float c = dot(p, vec2(1.92, 0.64)) + t * 1.32 + 0.62 * swell;
    float d = dot(p, vec2(-2.95, 2.35)) - t * 1.65 + 0.55 * sin(b);
    float e = dot(p, vec2(3.60, -2.80)) + t * 1.85 - 0.48 * cos(a);

    vec2 slope = wBroad * (vec2(0.025, 0.052) * cos(a) + vec2(-0.040, 0.024) * cos(b));
    slope += wMed * vec2(0.036, 0.019) * cos(c);
    slope += wFine * (vec2(-0.020, 0.016) * cos(d) + vec2(0.018, -0.014) * cos(e));
    slope *= distFade;

    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 R = reflect(-V, N);
    R.y = mix(0.09, abs(R.y), 0.78);

    // Physical Schlick Fresnel reflection (richer grazing sky mirror, deep dark down-look).
    float ndv = clamp(mix(dot(N, V), V.y, 0.36), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);

    // Depth absorption: deep alpine navy in fjord, emerald-teal in canal & seawall shoals.
    float inTown = sdBox2(p, vec2(-52.5, -44.5), vec2(52.5, 44.5));
    float nearSeawall = 1.0 - smoothstep(0.0, 18.0, max(0.0, inTown));
    float inCanalMask = (1.0 - smoothstep(6.2, 10.0, abs(p.x))) * step(-36.0, p.y) * step(p.y, 46.0);
    float shallow = clamp(max(nearSeawall * 0.72, inCanalMask * 0.86), 0.0, 1.0);

    vec3 body = mix(uDeepWater, uShallowWater, shallow);
    // Subtle dark masonry quay shadow right against canal embankments so basins feel deep!
    float canalWallDist = abs(abs(p.x) - 6.8);
    float canalEdgeShadow = inCanalMask * (1.0 - smoothstep(0.15, 2.2, canalWallDist));
    // Also darken subtly beneath the 5 bridge aprons & lock gates crossing the canal.
    float bridgeShadow = inCanalMask * (
      (1.0 - smoothstep(2.0, 5.2, abs(p.y))) * 0.42 +
      (1.0 - smoothstep(2.5, 5.0, abs(p.y + 18.0))) * 0.36 +
      (1.0 - smoothstep(1.8, 4.2, abs(p.y - 35.0))) * 0.35
    );
    body *= 1.0 - clamp(canalEdgeShadow * 0.38 + bridgeShadow, 0.0, 0.56);
    body *= 0.94 + 0.055 * swell + 0.042 * crossSw + 0.025 * wMed * sin(c - b);

    // Emerald subsurface sunlight scattering through backlit wave crests.
    float sss = pow(clamp(dot(V, normalize(-uSunDir + N * 0.45)), 0.0, 1.0), 3.2);
    float waveCrest = clamp(0.5 + 0.5 * (sin(a) * 0.5 + cos(c) * 0.5), 0.0, 1.0);
    body += uSubsurface * (sss * 0.30 + waveCrest * shallow * 0.14) * distFade;

    vec3 refl = evalSkyGradient(normalize(R)) * vec3(0.72, 0.82, 0.88);
    vec3 water = mix(body, refl, clamp(0.14 + fresnel * 0.68, 0.0, 0.82));

    // Detailed animated shoreline lace foam along seawall, 4 canal basins, schooner & lighthouse island.
    float lace = 0.5 + 0.5 * sin(p.x * 1.45 - p.y * 1.15 + t * 1.55 + swell * 2.2 + cos(d) * 0.8);
    float wavePulse = 0.55 + 0.45 * sin(t * 1.35 + p.x * 0.38 - p.y * 0.24 + swell * 1.6);
    float seawallEdge = abs(p.y - 44.3) + max(0.0, abs(p.x) - 53.0);
    float foamSeawall = (1.0 - smoothstep(0.25, 3.0, seawallEdge)) * (0.45 + 0.55 * lace * wavePulse);
    float foamCanal = inCanalMask * (1.0 - smoothstep(0.08, 1.05, canalWallDist)) * (0.32 + 0.48 * lace);
    float dSchooner = length((p - vec2(-24.0, 74.0)) * vec2(0.24, 0.072));
    float foamSchooner = (1.0 - smoothstep(0.76, 1.22, dSchooner)) * smoothstep(0.42, 0.76, dSchooner) * (0.55 + 0.45 * lace);
    float dIsland = length(p - vec2(68.0, 122.0));
    float foamIsland = (1.0 - smoothstep(14.0, 21.5, dIsland)) * smoothstep(9.5, 14.0, dIsland) * (0.45 + 0.55 * lace * wavePulse);
    float foam = clamp(foamSeawall * 0.46 + foamCanal * 0.36 + foamSchooner * 0.75 + foamIsland * 0.52, 0.0, 0.72) * distFade;
    water = mix(water, uFoamColor, foam);

    // Comfort-clamped warm golden sun specular track (silky broad + tight ripple sheen, never strobing).
    vec3 H = normalize(V + uSunDir);
    float ndh = max(0.0, dot(N, H));
    float spec = (pow(ndh, 28.0) * 0.24 + pow(ndh, 140.0) * 0.58) * uSpecIntensity * (0.32 + 0.68 * distFade);
    water += uSunGlow * min(spec, 0.36);

    // Warm shimmering lantern reflection ribbons in the central canal basins during twilight.
    if (uCanalGlow > 0.01 && abs(p.x) < 10.5 && p.y > -38.0 && p.y < 46.0) {
      float lanternBand = 0.5 + 0.5 * sin(p.y * 0.46 + swell * 1.5 + slope.x * 8.0);
      float bankProx = 1.0 - smoothstep(1.0, 6.8, abs(abs(p.x) - 5.6));
      water += vec3(0.98, 0.64, 0.28) * uCanalGlow * bankProx * (0.09 + 0.09 * lanternBand) * distFade;
    }

    float fogFactor = 1.0 - exp(-pow(dist * uAirDensity, 2.0));
    fogFactor = clamp(mix(fogFactor, 1.0, smoothstep(215.0, 325.0, dist)), 0.0, 1.0);
    gl_FragColor = vec4(mix(water, uFogColor, fogFactor), 1.0);
    #include <colorspace_fragment>
  }
`;

// Phase 2 Distant Alpine Cliff, Village & Schooner Shader:
// Adds procedural world-space stratified rock bands, triplanar grain, valley height-mist,
// cool crevice shading, and golden sun-rim so cliffs look sculpted & textured — NEVER flat beige!
const DISTANT_VERTEX = /* glsl */ `
  attribute vec3 aEmissive;
  varying vec3 vWorldPos, vNormal, vAlbedo, vEmissive;
  void main() {
    vAlbedo = color;
    vEmissive = aEmissive;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const DISTANT_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir, uSunColor, uAmbientColor, uFogColor, uSunGlow;
  uniform float uAirDensity, uRimStrength, uWindowGlow;
  varying vec3 vWorldPos, vNormal, vAlbedo, vEmissive;

  float h31(vec2 p) {
    vec3 q = fract(p.xyx * vec3(0.1031, 0.11369, 0.13787));
    q += dot(q, q.yzx + 19.19);
    return fract((q.x + q.y) * q.z);
  }
  float vNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h31(i), h31(i + vec2(1.0, 0.0)), f.x),
               mix(h31(i + vec2(0.0, 1.0)), h31(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float dist = distance(cameraPosition, vWorldPos);
    float microFade = 1.0 - smoothstep(140.0, 290.0, dist);

    // Procedural geological rock strata & masonry grain modulated on steeper faces (zero flat plastic!).
    float warp = vNoise(vWorldPos.xz * 0.045) * 4.5 + vNoise(vWorldPos.xz * 0.13) * 1.4;
    float strata = sin(vWorldPos.y * 0.72 + warp) * 0.5 + 0.5;
    float fineRock = vNoise(vWorldPos.xz * 0.24 + vec2(vWorldPos.y * 0.18, -vWorldPos.y * 0.11));
    float steep = 1.0 - smoothstep(0.42, 0.88, abs(N.y));
    float grainMod = 1.0 + ((strata - 0.5) * 0.20 * steep + (fineRock - 0.5) * 0.16) * microFade;

    // Subtle procedural normal tilt from strata ledges for crisp sunlit rock ridges.
    vec3 Np = normalize(N + vec3(0.0, (strata - 0.5) * 0.22 * steep * microFade, 0.0));
    float ndl = max(0.0, dot(Np, uSunDir));
    float hemi = 0.5 + 0.5 * Np.y;
    // Cool alpine valley shadow occlusion in lower folds.
    float crevice = smoothstep(-2.0, 16.0, vWorldPos.y) * 0.22 + 0.78;
    vec3 albedo = vAlbedo * grainMod;
    vec3 lit = albedo * (uAmbientColor * (0.50 + 0.50 * hemi) * crevice + uSunColor * (ndl * 0.88));

    // Warm golden grazing rim light along alpine crests and masonry aqueduct cornices.
    float rim = pow(1.0 - max(0.0, dot(Np, V)), 2.6) * max(0.0, dot(uSunDir, -V) * 0.5 + 0.5);
    lit += uSunGlow * rim * uRimStrength * smoothstep(0.0, 14.0, vWorldPos.y) * 0.28;
    lit += vEmissive * (0.28 + 1.05 * uWindowGlow);

    // Height-coupled aerial perspective haze: soft warm mist fills valleys while high peaks stay legible!
    float heightAtten = mix(1.0, 0.62, smoothstep(8.0, 75.0, vWorldPos.y));
    float fogFactor = 1.0 - exp(-pow(dist * uAirDensity * 0.90 * heightAtten, 2.0));
    fogFactor = clamp(mix(fogFactor, 1.0, smoothstep(245.0, 355.0, dist)), 0.0, 1.0);
    gl_FragColor = vec4(mix(lit, uFogColor, fogFactor), 1.0);
    #include <colorspace_fragment>
  }
`;

// Helper to merge transformed primitives into one vertex-colored BufferGeometry.
function createMeshBuilder() {
  const pos = [], norm = [], col = [], emis = [], idx = [];
  const mat = new T.Matrix4(), nmat = new T.Matrix3();
  const v = new T.Vector3(), n = new T.Vector3();
  const q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(), p = new T.Vector3();
  const c = new T.Color(), ec = new T.Color();

  function add(geom, x, y, z, sx, sy, sz, rx, ry, rz, hexColor, emissiveHex = 0x000000) {
    p.set(x, y, z);
    e.set(rx, ry, rz, 'YXZ');
    q.setFromEuler(e);
    s.set(sx, sy, sz);
    mat.compose(p, q, s);
    nmat.getNormalMatrix(mat);
    c.setHex(hexColor);
    ec.setHex(emissiveHex);

    const base = pos.length / 3;
    const gPos = geom.attributes.position;
    const gNorm = geom.attributes.normal;
    for (let i = 0; i < gPos.count; i++) {
      v.fromBufferAttribute(gPos, i).applyMatrix4(mat);
      n.fromBufferAttribute(gNorm, i).applyNormalMatrix(nmat).normalize();
      pos.push(v.x, v.y, v.z);
      norm.push(n.x, n.y, n.z);
      col.push(c.r, c.g, c.b);
      emis.push(ec.r, ec.g, ec.b);
      if (!geom.index) idx.push(base + i);
    }
    if (geom.index) {
      for (let i = 0; i < geom.index.count; i++) idx.push(base + geom.index.getX(i));
    }
  }

  function addRod(cylGeom, x1, y1, z1, x2, y2, z2, r, hexColor) {
    const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const up = new T.Vector3(0, 1, 0);
    const dir = new T.Vector3(dx / len, dy / len, dz / len);
    q.setFromUnitVectors(up, dir);
    p.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    s.set(r, len, r);
    mat.compose(p, q, s);
    nmat.getNormalMatrix(mat);
    c.setHex(hexColor);
    const base = pos.length / 3;
    const gPos = cylGeom.attributes.position, gNorm = cylGeom.attributes.normal;
    for (let i = 0; i < gPos.count; i++) {
      v.fromBufferAttribute(gPos, i).applyMatrix4(mat);
      n.fromBufferAttribute(gNorm, i).applyNormalMatrix(nmat).normalize();
      pos.push(v.x, v.y, v.z);
      norm.push(n.x, n.y, n.z);
      col.push(c.r, c.g, c.b);
      emis.push(0, 0, 0);
      if (!cylGeom.index) idx.push(base + i);
    }
    if (cylGeom.index) {
      for (let i = 0; i < cylGeom.index.count; i++) idx.push(base + cylGeom.index.getX(i));
    }
  }

  function addGrid(gridPos, gridNorm, gridCol, gridIdx) {
    const base = pos.length / 3;
    for (let i = 0; i < gridPos.length; i += 3) {
      pos.push(gridPos[i], gridPos[i + 1], gridPos[i + 2]);
      norm.push(gridNorm[i], gridNorm[i + 1], gridNorm[i + 2]);
      col.push(gridCol[i], gridCol[i + 1], gridCol[i + 2]);
      emis.push(0, 0, 0);
    }
    for (let i = 0; i < gridIdx.length; i++) idx.push(base + gridIdx[i]);
  }

  function build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setAttribute('aEmissive', new T.Float32BufferAttribute(emis, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  return { add, addRod, addGrid, build };
}

function recordAudit(art, mesh, id, design, materialName, gap) {
  if (!art) return;
  const { index, attributes: { position } } = mesh.geometry;
  const count = index?.count ?? position.count;
  mesh.userData.artAuditRanges = [art.withArt(`vespera/atmosphere/${id}`, () => art.record('geometry', {
    design,
    first: 0,
    count,
    firstVertex: 0,
    vertexCount: position.count,
    material: materialName,
    materialSlot: 0,
    ...(gap ? { diagnosticGap: gap } : {}),
  }))];
}

// Build high-resolution ridged alpine fjord cliffs, cohesive terraced hillside stone
// villages on deep limestone retaining walls, detailed voussoir North Mountain Aqueduct,
// craggy Coastal Lighthouse Island, sea-stacks, and 3-tier grounded spruce/cypress ridges
// into ONE merged open-world vista draw call.
function buildDistantVista(material, art) {
  const builder = createMeshBuilder();
  const cBasalt = new T.Color(0x4a4d52);
  const cMeadow = new T.Color(0x465b48);
  const cPineShelf = new T.Color(0x2d4337);
  const cLimestone = new T.Color(0x8e806e);
  const cWarmCliff = new T.Color(0x9e8b74);
  const cAlpineSlate = new T.Color(0x5b6472);
  const cSnow = new T.Color(0xdce2e8);
  const tmpC = new T.Color();

  // Loft a high-resolution ridged multifractal alpine cliff range and return an exact quad sampler.
  function addRange(outline, nx, nz, dirX, dirZ, seed, snowLine = 72) {
    const p = [], idx = [];
    for (let j = 0; j <= nz; j++) {
      const u = j / nz;
      for (let i = 0; i <= nx; i++) {
        const s = (i / nx) * (outline.length - 1);
        const k = Math.min(outline.length - 2, Math.floor(s));
        const f = smooth(s - k, 0, 1);
        const a = outline[k], b = outline[k + 1];
        const bx = lerp(a[0], b[0], f);
        const bz = lerp(a[1], b[1], f);
        const crest = lerp(a[2], b[2], f);
        const depth = lerp(a[3], b[3], f);

        const wx = bx + dirX * u * depth;
        const wz = bz + dirZ * u * depth;
        const ridged = ridgedFbm2(wx, wz, seed);
        const broad = fbm2(wx, wz, seed + 5.7);
        const ridgeProfile = Math.pow(Math.sin(u * Math.PI), 1.08);
        // Sculpted stepped coastal escarpments + sharp alpine crest ridges.
        let h = -3.8 + (crest + 3.8) * ridgeProfile * (0.58 + 0.56 * ridged + 0.18 * broad);
        if (h > 3.5) {
          // Sedimentary limestone terrace shelves every ~11m elevation.
          h += Math.sin(h * 0.55 + broad * 2.2) * 1.15;
        }
        p.push(wx, h, wz);
        if (i < nx && j < nz) {
          const row0 = j * (nx + 1) + i;
          const row1 = row0 + (nx + 1);
          idx.push(row0, row1, row0 + 1, row0 + 1, row1, row1 + 1);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const normAttr = g.attributes.normal;
    const cols = [];
    for (let i = 0; i < p.length / 3; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      const ny = normAttr.getY(i);
      const nxV = normAttr.getX(i);
      const patch = fbm2(x * 1.3, z * 1.3, seed + 19);
      const strataBand = 0.5 + 0.5 * Math.sin(y * 0.62 + patch * 3.1);
      const cliffMask = 1.0 - smooth(ny, 0.34, 0.78);
      const wetZone = 1.0 - smooth(y, -0.6, 3.8);
      const midForest = smooth(y, 4.0, 14.0) * (1.0 - smooth(y, 38.0, 56.0));

      tmpC.copy(cMeadow).lerp(cPineShelf, clamp(midForest * (0.45 + 0.55 * patch), 0, 1));
      // Warm sunlit limestone on steep faces, cool alpine slate at higher elevations.
      tmpC.lerp(nxV < 0 ? cWarmCliff : cLimestone, clamp(cliffMask * 0.90, 0, 1));
      tmpC.lerp(cAlpineSlate, clamp(cliffMask * 0.55 * smooth(y, 22, 58) + (1 - strataBand) * 0.16 * cliffMask, 0, 1));
      tmpC.lerp(cBasalt, wetZone * 0.82);
      if (y > snowLine - 14) {
        const snowMask = smooth(y, snowLine - 12, snowLine + 14) * smooth(ny, 0.42, 0.80);
        tmpC.lerp(cSnow, clamp(snowMask * 0.86, 0, 0.88));
      }
      tmpC.multiplyScalar(0.84 + 0.24 * patch);
      cols.push(tmpC.r, tmpC.g, tmpC.b);
    }
    const normCopy = Float32Array.from(normAttr.array);
    builder.addGrid(p, normCopy, cols, idx);
    g.dispose();

    const stride = nx + 1;
    return {
      nx,
      nz,
      sampleQuad(uFrac, vFrac) {
        const fi = clamp(uFrac, 0.02, 0.98) * nx;
        const fj = clamp(vFrac, 0.02, 0.98) * nz;
        const ci = Math.min(nx - 1, Math.floor(fi));
        const cj = Math.min(nz - 1, Math.floor(fj));
        const tx = fi - ci, ty = fj - cj;
        const i00 = cj * stride + ci, i10 = i00 + 1, i01 = i00 + stride, i11 = i01 + 1;
        const x = lerp(lerp(p[i00 * 3], p[i10 * 3], tx), lerp(p[i01 * 3], p[i11 * 3], tx), ty);
        const z = lerp(lerp(p[i00 * 3 + 2], p[i10 * 3 + 2], tx), lerp(p[i01 * 3 + 2], p[i11 * 3 + 2], tx), ty);
        const y00 = p[i00 * 3 + 1], y10 = p[i10 * 3 + 1], y01 = p[i01 * 3 + 1], y11 = p[i11 * 3 + 1];
        const minY = Math.min(y00, y10, y01, y11);
        const meanY = lerp(lerp(y00, y10, tx), lerp(y01, y11, tx), ty);
        const ny = 0.25 * (normCopy[i00 * 3 + 1] + normCopy[i10 * 3 + 1] + normCopy[i01 * 3 + 1] + normCopy[i11 * 3 + 1]);
        return { x, z, minY, meanY, ny };
      },
    };
  }

  // 1. High-Res North Citadel Cliff Amphitheater (96x28 ridged alpine cliffs).
  const northRange = addRange([
    [-210, -56, 26, 138], [-150, -58, 52, 152], [-96, -62, 68, 162],
    [-44, -66, 76, 172], [0, -70, 82, 180], [48, -65, 72, 168],
    [100, -60, 62, 155], [156, -56, 46, 140], [210, -54, 22, 125],
  ], 96, 28, 0, -1, 13.7, 62);

  // 2. Far High Snow-Dusted Alpine Glacier Peaks (72x18 dramatic skyline horns).
  addRange([
    [-295, -162, 48, 122], [-220, -182, 98, 132], [-132, -198, 128, 138],
    [-42, -206, 138, 140], [52, -202, 122, 138], [148, -188, 106, 132],
    [230, -172, 84, 122], [300, -152, 42, 112],
  ], 72, 18, 0, -1, 41.3, 66);

  // 3. West Coastal Fjord Promontory (48x18 ridged coastal cliffs).
  const westRange = addRange([
    [-64, -74, 52, 150], [-66, -32, 42, 140], [-69, 8, 36, 130],
    [-75, 46, 28, 115], [-94, 88, 22, 96], [-128, 132, 15, 76], [-168, 170, 5, 55],
  ], 48, 18, -1, 0.14, 27.9, 82);

  // 4. East Coastal Alpine Headland (48x18 ridged coastal cliffs).
  const eastRange = addRange([
    [66, -72, 48, 145], [68, -28, 39, 135], [73, 12, 33, 125],
    [82, 52, 26, 110], [100, 94, 19, 90], [132, 138, 13, 72], [170, 178, 4, 52],
  ], 48, 18, 1, 0.16, 53.1, 82);

  // 5. Craggy Stratified Sea-Stacks & Lighthouse Island Granite Ledges (sculpted stepped rock slabs).
  const rockGeom = new T.IcosahedronGeometry(1, 1);
  const box = new T.BoxGeometry(1, 1, 1);
  const cyl = new T.CylinderGeometry(1, 1, 1, 12);
  const taper = new T.CylinderGeometry(0.68, 1.0, 1, 14);
  const cone = new T.ConeGeometry(1, 1, 10);
  const dome = new T.SphereGeometry(1, 16, 10, 0, TAU, 0, Math.PI * 0.55);
  const rng = makeSeededRng(88421);

  // Sculpted stratified granite islet for Coastal Lighthouse (68, 0, 122)
  const isletLayers = [
    [68, -2.0, 122, 19.5, 5.2, 16.8, 0.15, 0x56544f],
    [67,  0.8, 121, 15.2, 4.4, 13.4, 0.45, 0x6f6b63],
    [69,  2.6, 122, 11.4, 3.6, 10.6, -0.35, 0x847d70],
    [62,  0.4, 118,  8.6, 4.2,  7.4, 0.72, 0x67645e],
    [74,  0.2, 125,  9.2, 3.8,  8.2, -0.55, 0x615e58],
    // Riprap stone breakwater mole extending NW toward harbor entrance
    [57, -0.6, 114,  7.5, 2.2,  3.8, 0.52, 0x7c766b],
    [52, -0.8, 111,  6.2, 1.9,  3.2, 0.52, 0x6b675f],
    // Craggy tiered sea-stacks across southern open fjord
    [-86, 5.5, 108, 10.5, 19.5, 9.2, 0.4, 0x66645e],
    [-82, 1.5, 113,  7.8, 11.2, 7.2, -0.5, 0x78736a],
    [-90, 2.2, 103,  6.8,  9.6, 6.4, 0.9, 0x5d5c57],
    [-58, 3.8, 154,  9.8, 15.2, 8.4, 1.1, 0x736f67],
    [-53, 0.9, 158,  6.2,  7.8, 5.8, -0.4, 0x605e58],
    [ 18, 2.8, 174,  8.8, 12.6, 7.4, -0.8, 0x6f6c65],
    [118, 4.2,  96, 11.2, 16.4, 9.0, 0.3, 0x6b6861],
    [112, 1.0, 100,  7.4,  8.4, 6.6, -0.7, 0x5c5a55],
  ];
  for (const [x, y, z, sx, sy, sz, ry, col] of isletLayers) {
    builder.add(rockGeom, x, y, z, sx, sy, sz, 0, ry, 0, col);
  }

  // 6a. Monumental Double-Tier North Mountain Aqueduct (Z = -98, X ∈ [-64..64])
  // Protruding carved arch voussoirs, keystones, battered piers grounded to y=-2m,
  // cutwater buttresses, corbelled parapet cornice & water-channel lip!
  const aqZ = -98, aqBaseY = 12.0, aqDeckY = 34.8;
  // Upper water channel & corbelled stone parapet walls
  builder.add(box, 0, aqDeckY, aqZ, 130, 2.0, 3.8, 0, 0, 0, 0xb5a38b);
  builder.add(box, 0, aqDeckY + 1.35, aqZ + 1.7, 131, 1.1, 0.55, 0, 0, 0, 0xc7b69b);
  builder.add(box, 0, aqDeckY + 1.35, aqZ - 1.7, 131, 1.1, 0.55, 0, 0, 0, 0xc7b69b);
  builder.add(box, 0, aqDeckY - 1.15, aqZ, 130, 0.45, 4.4, 0, 0, 0, 0x9b8a74); // corbel stringcourse
  // Mid gallery deck cornice
  builder.add(box, 0, aqBaseY + 11.4, aqZ, 128, 1.5, 4.1, 0, 0, 0, 0xa8967e);
  builder.add(box, 0, aqBaseY + 12.3, aqZ + 1.8, 128, 0.7, 0.45, 0, 0, 0, 0xbca990);
  for (let x = -56; x <= 56; x += 14) {
    // Deeply grounded lower tapered pier + triangular cutwater buttress on front face
    const pierTop = aqBaseY + 11.6;
    const pierH = pierTop + 2.0;
    builder.add(box, x, pierTop - pierH * 0.5, aqZ, 3.4, pierH, 4.0, 0, 0, 0, 0x988872);
    builder.add(box, x, pierTop - pierH * 0.5 - 2.0, aqZ + 2.1, 2.2, pierH - 4.0, 1.4, 0, Math.PI * 0.25, 0, 0x877865);
    builder.add(box, x, pierTop - 0.6, aqZ, 4.0, 0.85, 4.5, 0, 0, 0, 0xb2a089); // pier capital
    // Upper arcade pier + pilaster rib
    builder.add(box, x, aqBaseY + 17.5, aqZ, 2.5, 11.2, 3.3, 0, 0, 0, 0xae9d85);
    builder.add(box, x, aqBaseY + 17.5, aqZ + 1.65, 1.1, 10.6, 0.5, 0, 0, 0, 0xc2b198);
    // Parapet merlon blocks along top deck
    builder.add(box, x, aqDeckY + 2.15, aqZ + 1.75, 1.8, 0.75, 0.65, 0, 0, 0, 0xcab99e);
    if (x < 56) {
      const midX = x + 7;
      // Lower & upper sculpted radial voussoir arch rings + protruding keystones!
      for (const [archCY, archR, archDepth] of [[aqBaseY + 6.2, 5.2, 3.6], [aqDeckY - 6.0, 5.4, 3.2]]) {
        const segs = 9;
        for (let s = 0; s < segs; s++) {
          const ang = lerp(-Math.PI * 0.44, Math.PI * 0.44, s / (segs - 1));
          const vx = midX + Math.sin(ang) * archR;
          const vy = archCY + Math.cos(ang) * archR;
          const isKey = s === 4;
          builder.add(
            box,
            vx, vy, aqZ,
            isKey ? 1.55 : 1.35,
            isKey ? 1.65 : 1.15,
            isKey ? archDepth + 0.55 : archDepth + 0.25,
            0, 0, -ang,
            isKey ? 0xcab89c : (s % 2 ? 0xa5947d : 0xb3a28b),
          );
        }
        // Spandrel wall fill above haunches
        builder.add(box, midX - 4.4, archCY + archR * 0.72, aqZ, 2.6, 2.8, archDepth - 0.3, 0, 0, 0, 0x9c8c76);
        builder.add(box, midX + 4.4, archCY + archR * 0.72, aqZ, 2.6, 2.8, archDepth - 0.3, 0, 0, 0, 0x9c8c76);
      }
      // Subtle cornice corbel dentils along upper bridge span
      for (let dx = -4.5; dx <= 4.5; dx += 3.0) {
        builder.add(box, midX + dx, aqDeckY - 1.55, aqZ + 1.95, 0.55, 0.7, 0.55, 0, 0, 0, 0xa89780);
      }
    }
  }

  // 6b. Cohesive Terraced Stone Hillside Villages (NO detached pastel cubes!)
  // Each village rests on a continuous stepped limestone retaining bastion & vaulted stone
  // undercroft carved deep into the cliff bedrock, anchored by a slender stone chapel campanile.
  const vRoofs = [0x8c513e, 0x995e47, 0x7b4a3a, 0x4b6b67];
  const vWalls = [0xbfb098, 0xb5a58d, 0xc7b79d, 0xaa9b86];
  function buildTerracedVillage(range, uCenter, vBench, count, spanU, facingYaw) {
    const anchor = range.sampleQuad(uCenter, vBench);
    if (anchor.minY < 6.0) return;
    // Build continuous terraced stone retaining bastion wall supporting the whole village shelf!
    const wallW = 24.0;
    const shelfY = anchor.minY - 0.6;
    const retainH = 14.0;
    builder.add(box, anchor.x, shelfY - retainH * 0.5, anchor.z, wallW, retainH, 11.5, 0, facingYaw, 0, 0x827868);
    builder.add(box, anchor.x, shelfY + 0.35, anchor.z, wallW + 0.8, 0.75, 12.1, 0, facingYaw, 0, 0xa69986); // stone parapet cap
    // Recessed buttress ribs along front of retaining wall
    const cosY = Math.cos(facingYaw), sinY = Math.sin(facingYaw);
    for (let bx = -9.5; bx <= 9.5; bx += 4.75) {
      const rx = anchor.x + cosY * bx + sinY * 5.8;
      const rz = anchor.z - sinY * bx + cosY * 5.8;
      builder.add(box, rx, shelfY - retainH * 0.5, rz, 1.4, retainH, 1.5, 0, facingYaw, 0, 0x746b5d);
    }

    // Tightly clustered stepped hillside stone houses seated firmly on the retaining bastion & upper terrace
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const tier = i % 2; // front terrace + stepped rear upper terrace
      const s = range.sampleQuad(
        clamp(uCenter + frac * spanU, 0.06, 0.94),
        clamp(vBench + tier * 0.045, 0.06, 0.34),
      );
      if (Math.abs(s.z - aqZ) < 15 && Math.abs(s.x) < 70) continue;
      const w = 3.8 + rng() * 2.2;
      const h = 4.2 + rng() * 3.8 + tier * 1.4;
      const d = 3.6 + rng() * 1.8;
      const yaw = facingYaw + (rng() - 0.5) * 0.22;
      const floorY = Math.min(s.minY, shelfY + tier * 3.6) - 0.4;
      // Continuous deep stone undercroft plinth (-10m) guarantees ZERO hovering corner!
      builder.add(box, s.x, floorY - 5.0, s.z, w * 1.08, 10.0, d * 1.08, 0, yaw, 0, 0x7c7365);
      builder.add(box, s.x, floorY + h * 0.5, s.z, w, h, d, 0, yaw, 0, vWalls[i % vWalls.length]);
      // Overhanging pitched roof + ridge beam + stone chimney
      builder.add(cone, s.x, floorY + h + 1.25, s.z, w * 0.84, 2.5, d * 0.84, 0, yaw + Math.PI * 0.25, 0, vRoofs[i % vRoofs.length]);
      builder.add(box, s.x + w * 0.24, floorY + h + 1.9, s.z - d * 0.12, 0.55, 1.8, 0.55, 0, yaw, 0, 0x8f8270);
      // Framed dark timber window + warm dusk interior glow facing harbor
      const wx = s.x + Math.sin(yaw) * (d * 0.52);
      const wz = s.z + Math.cos(yaw) * (d * 0.52);
      builder.add(box, wx, floorY + h * 0.64, wz, w * 0.36, h * 0.22, 0.26, 0, yaw, 0, 0x3b2c1d, 0xf2a854);
      if (h > 6.2) {
        builder.add(box, wx, floorY + h * 0.32, wz, w * 0.28, h * 0.16, 0.26, 0, yaw, 0, 0x3b2c1d, 0xe89c4c);
      }
    }

    // Slender alpine hillside chapel bell-tower anchoring the village silhouette!
    const bellY = shelfY + 1.2;
    const tx = anchor.x - cosY * 2.5;
    const tz = anchor.z + sinY * 2.5;
    builder.add(box, tx, bellY - 4.0, tz, 3.6, 10.0, 3.6, 0, facingYaw, 0, 0x7c7365);
    builder.add(box, tx, bellY + 6.0, tz, 3.1, 12.0, 3.1, 0, facingYaw, 0, 0xc4b59c);
    builder.add(box, tx, bellY + 11.4, tz, 3.4, 0.65, 3.4, 0, facingYaw, 0, 0x9b8d7a);
    builder.add(cone, tx, bellY + 14.2, tz, 2.25, 5.2, 2.25, 0, facingYaw + Math.PI * 0.25, 0, 0x4a6f69);
    builder.add(box, tx + sinY * 1.6, bellY + 9.8, tz + cosY * 1.6, 0.9, 1.8, 0.25, 0, facingYaw, 0, 0x382818, 0xffbd64);
  }

  buildTerracedVillage(northRange, 0.26, 0.12, 8, 0.09, 0.18);   // NW cliff terraced village
  buildTerracedVillage(northRange, 0.74, 0.12, 8, 0.09, -0.18);  // NE cliff terraced village
  buildTerracedVillage(westRange,  0.34, 0.14, 6, 0.14, 1.35);   // West cove terraced village
  buildTerracedVillage(eastRange,  0.34, 0.14, 6, 0.14, -1.35);  // East headland terraced village

  // 6c. Detailed Coastal Lighthouse Island Complex at (68, 0, 122).
  const lx = 68, lz = 122, baseY = 5.2;
  // Stepped circular granite bastion + parapet wall + landing jetty
  builder.add(cyl, lx, baseY - 1.6, lz, 5.2, 6.2, 5.2, 0, 0, 0, 0x877f71);
  builder.add(cyl, lx, baseY + 1.8, lz, 4.3, 0.9, 4.3, 0, 0, 0, 0xb0a592);
  // Banded tapered lighthouse shaft with window slits
  builder.add(taper, lx, baseY + 6.4, lz, 3.3, 8.6, 3.3, 0, 0, 0, 0xd8cdb8);
  builder.add(taper, lx, baseY + 12.0, lz, 2.6, 3.4, 2.6, 0, 0, 0, 0x9b4839);
  builder.add(taper, lx, baseY + 15.6, lz, 2.28, 4.2, 2.28, 0, 0, 0, 0xd8cdb8);
  // Corbelled stone gallery deck + wrought-iron parapet + 6 vertical lantern mullions
  builder.add(cyl, lx, baseY + 17.8, lz, 2.85, 0.65, 2.85, 0, 0, 0, 0x6b7076);
  builder.add(cyl, lx, baseY + 18.5, lz, 2.75, 0.22, 2.75, 0, 0, 0, 0x454a50);
  builder.add(cyl, lx, baseY + 19.3, lz, 1.55, 2.25, 1.55, 0, 0, 0, 0xffd28a, 0xffc86e);
  for (let m = 0; m < 6; m++) {
    const a = (m / 6) * TAU;
    builder.add(box, lx + Math.cos(a) * 1.68, baseY + 19.3, lz + Math.sin(a) * 1.68, 0.14, 2.4, 0.14, 0, -a, 0, 0x3b4046);
  }
  // Ribbed verdigris copper dome + brass finial
  builder.add(dome, lx, baseY + 20.35, lz, 1.92, 1.95, 1.92, 0, 0, 0, 0x467970);
  builder.add(cone, lx, baseY + 22.9, lz, 0.24, 1.9, 0.24, 0, 0, 0, 0xc29a58);
  // Keeper's stone cottage + chimney + walled courtyard + timber landing jetty
  builder.add(box, lx - 6.9, baseY - 2.0, lz - 2.2, 6.2, 4.5, 5.0, 0, 0.35, 0, 0x7c7467);
  builder.add(box, lx - 6.9, baseY + 1.0, lz - 2.2, 5.6, 3.3, 4.4, 0, 0.35, 0, 0xc5b8a0);
  builder.add(cone, lx - 6.9, baseY + 3.45, lz - 2.2, 4.4, 2.0, 3.5, 0, 0.35 + Math.PI * 0.25, 0, 0x874d3b);
  builder.add(box, lx - 5.2, baseY + 3.8, lz - 2.8, 0.72, 2.2, 0.72, 0, 0.35, 0, 0x918472);
  builder.add(box, lx - 5.9, baseY + 1.1, lz - 0.1, 1.4, 0.95, 0.25, 0, 0.35, 0, 0x3b2c1d, 0xf2ab56);
  // Timber landing dock reaching into harbor water
  builder.add(box, 53.5, 0.55, 111.5, 9.5, 0.45, 2.6, 0, 0.52, 0, 0x614836);
  for (let pIdx = -3; pIdx <= 3; pIdx += 2) {
    builder.add(cyl, 53.5 + pIdx * 1.1, -0.6, 111.5 - pIdx * 0.65, 0.22, 2.6, 0.22, 0, 0, 0, 0x453428);
  }

  // 6d. 3-Tier Grounded Sculpted Alpine Spruce & Cypress Ridges (ZERO floating trees!).
  // Anchored strictly onto high-res front/mid-slope mountain quads (`minY - 2.0m`) with embedded
  // dark-bark trunks and strictly clear of the North Aqueduct arch corridor and playable skirt.
  const pineColors = [0x2d4438, 0x364f40, 0x263b32, 0x3f5845];
  const pineRanges = [
    { range: northRange, u0: 0.06, u1: 0.94, v0: 0.11, v1: 0.46, count: 120 },
    { range: westRange,  u0: 0.07, u1: 0.84, v0: 0.11, v1: 0.48, count: 68 },
    { range: eastRange,  u0: 0.07, u1: 0.84, v0: 0.11, v1: 0.48, count: 68 },
  ];
  for (const pr of pineRanges) {
    for (let i = 0; i < pr.count; i++) {
      const s = pr.range.sampleQuad(lerp(pr.u0, pr.u1, rng()), lerp(pr.v0, pr.v1, rng()));
      if (s.minY < 4.5 || s.ny < 0.44) continue;
      if (Math.abs(s.x) < 58 && s.z > -64) continue;
      if (Math.abs(s.z - aqZ) < 17 && Math.abs(s.x) < 74) continue;
      const h = 5.2 + rng() * 5.6;
      const r = 1.35 + rng() * 0.95;
      const tone = pineColors[i % pineColors.length];
      const rootY = s.minY - 2.0;
      const yaw = rng() * TAU;
      // Sturdy dark-bark trunk embedded deep into slope + 3 layered flared spruce bough tiers!
      builder.add(cyl, s.x, rootY + 1.6, s.z, r * 0.22, 4.0, r * 0.22, 0, 0, 0, 0x362a21);
      builder.add(cone, s.x, rootY + 2.2 + h * 0.30, s.z, r * 1.05, h * 0.56, r * 1.05, 0, yaw, 0, tone);
      builder.add(cone, s.x, rootY + 2.2 + h * 0.58, s.z, r * 0.80, h * 0.50, r * 0.80, 0, yaw + 0.5, 0, tone);
      builder.add(cone, s.x, rootY + 2.2 + h * 0.84, s.z, r * 0.52, h * 0.42, r * 0.52, 0, yaw + 1.0, 0, tone);
    }
  }

  for (const g of [rockGeom, box, cyl, taper, cone, dome]) g.dispose();

  const mesh = new T.Mesh(builder.build(), material);
  mesh.name = 'Vespera / ridged alpine fjord cliffs, terraced villages, aqueduct & lighthouse';
  mesh.frustumCulled = false;
  recordAudit(art, mesh, 'open-world-vista', 'coastal-alpine-fjord-vista', 'vespera-distant',
    'High-res ridged alpine cliffs, terraced retaining-wall villages, voussoir aqueduct, lighthouse island & 3-tier pines.');
  return mesh;
}

// Helper: loft a curved multi-station wooden schooner hull BufferGeometry (tapered bow & transom stern).
function buildLoftedSchoonerHullGeometry() {
  // Stations along Z from stern (-12.5) to bow (+15.5): [z, halfBeam, keelY, sheerY, deckDip]
  const stations = [
    [-12.4, 2.15,  0.35, 3.05, 0.12],
    [-10.2, 2.75, -0.35, 2.85, 0.14],
    [ -6.2, 3.25, -0.65, 2.38, 0.16],
    [  0.0, 3.42, -0.72, 2.18, 0.16],
    [  6.2, 3.08, -0.62, 2.38, 0.15],
    [ 10.6, 2.02, -0.32, 2.78, 0.12],
    [ 13.8, 0.78,  0.15, 3.22, 0.08],
    [ 15.6, 0.08,  0.75, 3.55, 0.04],
  ];
  // Cross-section profile from keel (0) to port gunwale -> deck -> starboard gunwale -> keel
  const segs = 12; // cross-section points around one side
  const p = [], idx = [];
  const ringStride = segs * 2 + 1;

  for (let s = 0; s < stations.length; s++) {
    const [z, hb, keelY, sheerY] = stations[s];
    for (let k = -segs; k <= segs; k++) {
      const side = k < 0 ? -1 : 1;
      const t = Math.abs(k) / segs; // 0 = keel bottom, 0.78 = gunwale rail, 1.0 = deck center
      let x, y;
      if (t <= 0.78) {
        const u = t / 0.78;
        const flare = Math.sin(u * Math.PI * 0.56);
        x = side * hb * Math.pow(flare, 0.78);
        y = lerp(keelY, sheerY, Math.pow(u, 1.25));
      } else {
        const u = (t - 0.78) / 0.22;
        x = side * hb * (1.0 - u);
        y = sheerY - 0.18 + Math.sin(u * Math.PI) * 0.08;
      }
      p.push(x, y, z);
    }
    if (s < stations.length - 1) {
      const r0 = s * ringStride, r1 = (s + 1) * ringStride;
      for (let k = 0; k < ringStride - 1; k++) {
        idx.push(r0 + k, r0 + k + 1, r1 + k, r0 + k + 1, r1 + k + 1, r1 + k);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Helper: curved billowing canvas sailcloth mesh.
function buildBillowingSailGeometry(width, height, belly = 0.72) {
  const nx = 6, ny = 6;
  const p = [], idx = [];
  for (let j = 0; j <= ny; j++) {
    const v = j / ny; // 0 = top yard, 1 = bottom foot
    for (let i = 0; i <= nx; i++) {
      const u = i / nx - 0.5; // -0.5..0.5
      const taper = lerp(0.92, 1.06, v);
      const x = u * width * taper;
      const y = -v * height;
      const archX = Math.cos(u * Math.PI);
      const archY = Math.sin(v * Math.PI);
      const z = belly * archX * Math.pow(archY, 0.75);
      p.push(x, y, z);
      if (i < nx && j < ny) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Build richly detailed moored tall-masted exploration steam-schooner at (-24, -0.55, 74)
// inside a gently bobbing pivot Group (1 single batched mesh).
function buildSteamSchooner(material, art) {
  const pivot = new T.Group();
  pivot.name = 'Vespera / moored steam-schooner pivot';
  pivot.position.set(-24, VESPERA_WATER_Y, 74);
  pivot.rotation.y = 0.46;

  const builder = createMeshBuilder();
  const box = new T.BoxGeometry(1, 1, 1);
  const cyl = new T.CylinderGeometry(1, 1, 1, 12);
  const rodCyl = new T.CylinderGeometry(1, 1, 1, 6);
  const taper = new T.CylinderGeometry(0.42, 1.0, 1, 10);

  // Curved lofted oak hull + copper lower waterline hull skirt + white sheer rail
  const hullGeom = buildLoftedSchoonerHullGeometry();
  builder.add(hullGeom, 0, 0.0, 0, 1.0, 1.0, 1.0, 0, 0, 0, 0x3b2b22);
  builder.add(hullGeom, 0, -0.35, 0, 0.99, 0.52, 0.99, 0, 0, 0, 0x744032); // copper antifouling belt
  hullGeom.dispose();

  // Raised quarterdeck stern cabin + glowing leaded transom gallery windows + stern brass lantern
  builder.add(box, 0, 2.95, -9.2, 4.9, 1.65, 5.8, 0, 0, 0, 0x4b362b);
  builder.add(box, 0, 3.85, -9.2, 5.2, 0.22, 6.2, 0, 0, 0, 0x755a44);
  // Stern transom window bays
  for (const wx of [-1.45, 0, 1.45]) {
    builder.add(box, wx, 3.10, -12.18, 0.95, 0.85, 0.16, 0, 0, 0, 0x442f1c, 0xffc268);
  }
  for (const px of [-2.52, 2.52]) {
    for (const pz of [-10.8, -9.2, -7.6]) {
      builder.add(box, px, 3.05, pz, 0.16, 0.48, 0.62, 0, 0, 0, 0x4a3420, 0xffbe64);
    }
  }
  builder.add(box, 0, 4.55, -12.1, 0.45, 0.72, 0.45, 0, 0, 0, 0x5c4222, 0xffc66c);

  // Midship oak pilothouse, deck hatches, lifeboats & twin riveted brass-banded steam funnels
  builder.add(box, 0, 3.25, 0.4, 3.5, 2.0, 6.0, 0, 0, 0, 0x5a4538);
  builder.add(box, 0, 4.32, 0.4, 3.9, 0.24, 6.4, 0, 0, 0, 0x3b4448);
  builder.add(box, 0, 3.45, 3.46, 2.6, 0.72, 0.14, 0, 0, 0, 0x42301e, 0xf8b962);
  // Lifeboats slung on port & starboard davits
  for (const side of [-1, 1]) {
    builder.add(box, side * 3.1, 3.55, -2.6, 1.15, 0.68, 3.6, 0, 0, side * 0.12, 0xcab89e);
  }
  // Twin tilted smokestacks with gilded brass bands
  for (const sz of [-1.1, 1.7]) {
    builder.add(cyl, 0, 6.7, sz, 0.64, 5.2, 0.64, -0.10, 0, 0, 0x2a2f36);
    builder.add(cyl, 0, 7.8, sz - 0.12, 0.69, 0.62, 0.69, -0.10, 0, 0, 0xc49048);
    builder.add(cyl, 0, 9.1, sz - 0.25, 0.68, 0.32, 0.68, -0.10, 0, 0, 0x1e2228);
  }

  // Long tapered bowsprit + jib sails + 3 towering masts with crow's nests, billowing sails & rigging!
  builder.add(taper, 0, 3.85, 19.2, 0.24, 11.4, 0.24, Math.PI * 0.40, 0, 0, 0x5b4434);
  const masts = [
    { z:  7.2, h: 19.4, sailW: 6.8 },
    { z: -0.4, h: 22.8, sailW: 8.2 },
    { z: -7.6, h: 17.6, sailW: 6.0 },
  ];
  for (const m of masts) {
    const topY = 2.4 + m.h;
    builder.add(taper, 0, 2.4 + m.h * 0.5, m.z, 0.30, m.h, 0.30, -0.04, 0, 0, 0x5c4434);
    builder.add(cyl, 0, 2.4 + m.h * 0.64, m.z - 0.40, 0.85, 0.55, 0.85, 0, 0, 0, 0x45352b);
    // Shroud rigging lines anchoring masthead down to port & starboard gunwales
    for (const side of [-1, 1]) {
      builder.addRod(rodCyl, 0, 2.4 + m.h * 0.64, m.z - 0.4, side * 3.1, 2.4, m.z - 0.9, 0.045, 0x3b3129);
      builder.addRod(rodCyl, 0, 2.4 + m.h * 0.64, m.z - 0.4, side * 3.1, 2.4, m.z + 0.5, 0.045, 0x3b3129);
      builder.addRod(rodCyl, 0, topY - 0.8, m.z - 0.7, side * 2.8, 2.4, m.z - 1.4, 0.035, 0x3b3129);
    }
    // 3 tiers of horizontal yards + sculpted curved billowing cream canvas sails!
    for (const [frac, scaleW, sailH, belly] of [[0.36, 1.0, 4.4, 0.88], [0.62, 0.78, 3.4, 0.66], [0.84, 0.54, 2.3, 0.44]]) {
      const yy = 2.4 + m.h * frac;
      const yz = m.z - frac * m.h * 0.04;
      const w = m.sailW * scaleW;
      builder.add(cyl, 0, yy, yz + 0.24, 0.12, w * 1.08, 0.12, 0, 0, Math.PI * 0.5, 0x523c2c);
      const sailG = buildBillowingSailGeometry(w, sailH, belly);
      builder.add(sailG, 0, yy - 0.08, yz + 0.34, 1, 1, 1, 0, 0, 0, 0xddd0b8);
      sailG.dispose();
    }
  }
  // Forestays & inter-mast stay lines + bowsprit jib triangle sails
  builder.addRod(rodCyl, 0, 2.4 + 19.4 * 0.86, 6.5, 0, 5.2, 23.8, 0.045, 0x3b3129);
  builder.addRod(rodCyl, 0, 2.4 + 22.8 * 0.88, -1.2, 0, 2.4 + 19.4 * 0.64, 6.8, 0.045, 0x3b3129);
  builder.addRod(rodCyl, 0, 2.4 + 17.6 * 0.88, -8.2, 0, 2.4 + 22.8 * 0.64, -0.8, 0.045, 0x3b3129);
  const jibG = buildBillowingSailGeometry(4.2, 6.4, 0.52);
  builder.add(jibG, 0, 12.2, 14.5, 0.85, 1.0, 1.0, 0.42, Math.PI * 0.45, 0, 0xd9cbb2);
  jibG.dispose();

  for (const g of [box, cyl, rodCyl, taper]) g.dispose();

  const mesh = new T.Mesh(builder.build(), material);
  mesh.name = 'Vespera / curved-hull tall-masted steam-schooner';
  recordAudit(art, mesh, 'steam-schooner', 'tall-masted-steam-schooner', 'vespera-distant',
    'Curved lofted hull, 3-mast billowing canvas sails, rigging & stern lanterns outside south harbor.');
  pivot.add(mesh);
  return { pivot, mesh };
}

// Build 2 animated foaming sunlit water cascades spilling from the North Mountain Aqueduct
// arches down into the alpine mist (1 lean transparent custom shader draw call!).
function buildAqueductCascades(art) {
  const pos = [], uv = [], idx = [];
  // Two graceful waterfall ribbons pouring from aqueduct arches at X = -35 and X = +35, Z = -96.1
  const cascades = [
    { x: -35, topY: 33.6, botY: 7.0, z: -96.0, wTop: 2.4, wBot: 4.6 },
    { x:  35, topY: 33.6, botY: 7.0, z: -96.0, wTop: 2.4, wBot: 4.6 },
  ];
  const segY = 12;
  for (const c of cascades) {
    const base = pos.length / 3;
    for (let j = 0; j <= segY; j++) {
      const v = j / segY;
      const y = lerp(c.topY, c.botY, v);
      const hw = lerp(c.wTop, c.wBot, Math.pow(v, 0.8)) * 0.5;
      // Natural parabolic forward arc as water spills over the stone lip
      const zOut = c.z + Math.sin(v * Math.PI * 0.5) * 3.4;
      pos.push(c.x - hw, y, zOut, c.x + hw, y, zOut);
      uv.push(0, v, 1, v);
      if (j < segY) {
        const r0 = base + j * 2;
        idx.push(r0, r0 + 2, r0 + 1, r0 + 1, r0 + 2, r0 + 3);
      }
    }
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  const uTime = { value: 0 };
  const uColor = { value: new T.Color(0xe6dfd2) };
  const uFogColor = { value: new T.Color(0xdcc0a1) };
  const uAirDensity = { value: 0.0033 };
  const mat = new T.ShaderMaterial({
    uniforms: { uTime, uColor, uFogColor, uAirDensity },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDist = distance(cameraPosition, wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAirDensity;
      uniform vec3 uColor, uFogColor;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        float sideFade = sin(vUv.x * 3.14159265);
        sideFade = pow(sideFade, 0.85);
        float topBot = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.76, 1.0, vUv.y));
        float flow1 = 0.5 + 0.5 * sin(vUv.y * 16.0 - uTime * 3.6 + sin(vUv.x * 9.0) * 1.2);
        float flow2 = 0.5 + 0.5 * sin(vUv.y * 28.0 - uTime * 5.2 - vUv.x * 11.0);
        float mist = smoothstep(0.55, 0.96, vUv.y) * 0.55;
        float alpha = sideFade * topBot * clamp(0.26 + 0.36 * flow1 + 0.18 * flow2 + mist, 0.0, 0.72);
        float fog = 1.0 - exp(-pow(vDist * uAirDensity * 0.85, 2.0));
        vec3 col = mix(uColor, uFogColor, clamp(fog, 0.0, 0.85));
        gl_FragColor = vec4(col, alpha * (1.0 - fog * 0.5));
        #include <colorspace_fragment>
      }
    `,
  });
  mat.name = 'Vespera / mountain aqueduct foaming water cascades';
  const mesh = new T.Mesh(geom, mat);
  mesh.name = 'Vespera / aqueduct cascades';
  mesh.frustumCulled = false;
  recordAudit(art, mesh, 'aqueduct-cascades', 'animated-aqueduct-waterfalls', mat.name,
    'Animated sunlit foam cascades pouring from North Mountain Aqueduct arches.');
  return { mesh, uTime, uColor, uFogColor, uAirDensity };
}

// Build rotating twin volumetric warm light beam atop coastal lighthouse (68, 24.4, 122).
function buildLighthouseBeam(art) {
  const pivot = new T.Group();
  pivot.name = 'Vespera / lighthouse beam pivot';
  pivot.position.set(68, 24.4, 122);

  const len = 105, rNear = 0.9, rFar = 14.5, segs = 18;
  const pos = [], norm = [], uv = [], idx = [];
  for (const dir of [1, -1]) {
    const base = pos.length / 3;
    for (let ring = 0; ring <= 1; ring++) {
      const z = dir * (ring === 0 ? 1.2 : len);
      const r = ring === 0 ? rNear : rFar;
      const yDrop = ring === 0 ? 0 : -6.5;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        pos.push(ca * r, sa * r + yDrop, z);
        norm.push(ca, sa, 0);
        uv.push(i / segs, ring);
      }
    }
    const stride = segs + 1;
    for (let i = 0; i < segs; i++) {
      const a = base + i, b = base + i + 1;
      const c = base + stride + i, d = base + stride + i + 1;
      if (dir > 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }

  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  const uOpacity = { value: 0.14 };
  const uColor = { value: new T.Color(0xffd28a) };
  const mat = new T.ShaderMaterial({
    uniforms: { uOpacity, uColor },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW, vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalW, vWorldPos;
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float edge = pow(abs(dot(normalize(vNormalW), V)), 1.5);
        float along = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.65);
        float alpha = edge * along * uOpacity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
  mat.name = 'Vespera / lighthouse volumetric beam';

  const mesh = new T.Mesh(geom, mat);
  mesh.name = 'Vespera / lighthouse beam';
  mesh.frustumCulled = false;
  recordAudit(art, mesh, 'lighthouse-beam', 'rotating-volumetric-beam', mat.name,
    'Additive volumetric lighthouse light cones.');
  pivot.add(mesh);
  return { pivot, mesh, uOpacity, uColor };
}

// Build soft slanted golden god-ray light shafts through Viaduct & Clock Spire archways.
function buildGodRays(art) {
  const pos = [], norm = [], uv = [], phaseAttr = [], idx = [];
  const shafts = [
    { x: -24, y: 12.5, z: -1.5, w: 4.8, h: 17.5, phase: 0.1 },
    { x: -11, y: 13.0, z: 0.2,  w: 5.2, h: 18.2, phase: 1.4 },
    { x: 0,   y: 14.5, z: 0.0,  w: 6.4, h: 19.5, phase: 2.3 },
    { x: 11,  y: 13.0, z: -0.4, w: 5.2, h: 18.2, phase: 3.7 },
    { x: 24,  y: 12.2, z: 1.2,  w: 4.6, h: 17.2, phase: 4.9 },
    { x: 0,   y: 15.0, z: -17.8, w: 6.2, h: 20.5, phase: 5.6 },
    { x: 26,  y: 11.8, z: -11.5, w: 4.4, h: 16.0, phase: 0.8 },
  ];

  const tiltMat = new T.Matrix4().makeRotationFromEuler(new T.Euler(0.32, -0.46, -0.34, 'YXZ'));
  const v = new T.Vector3(), n = new T.Vector3();

  for (const s of shafts) {
    for (const crossAngle of [0, Math.PI * 0.5]) {
      const base = pos.length / 3;
      const ca = Math.cos(crossAngle), sa = Math.sin(crossAngle);
      const localN = new T.Vector3(-sa, 0, ca).applyMatrix4(tiltMat).normalize();
      const hwTop = s.w * 0.36;
      const hwBot = s.w * 0.68;
      const corners = [
        [-hwBot * ca, -s.h * 0.55, -hwBot * sa, 0, 0],
        [hwBot * ca,  -s.h * 0.55,  hwBot * sa, 1, 0],
        [hwTop * ca,   s.h * 0.45,  hwTop * sa, 1, 1],
        [-hwTop * ca,  s.h * 0.45, -hwTop * sa, 0, 1],
      ];
      for (const [lx, ly, lz, u, vv] of corners) {
        v.set(lx, ly, lz).applyMatrix4(tiltMat);
        pos.push(s.x + v.x, Math.max(0.15, s.y + v.y), s.z + v.z);
        n.copy(localN);
        norm.push(n.x, n.y, n.z);
        uv.push(u, vv);
        phaseAttr.push(s.phase);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geom.setAttribute('aPhase', new T.Float32BufferAttribute(phaseAttr, 1));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  const uColor = { value: new T.Color(0xffd796) };
  const uOpacity = { value: 0.125 };
  const uTime = { value: 0 };
  const mat = new T.ShaderMaterial({
    uniforms: { uColor, uOpacity, uTime },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vNormalW, vWorldPos;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity, uTime;
      varying vec2 vUv;
      varying float vPhase;
      varying vec3 vNormalW, vWorldPos;
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float edge = pow(abs(dot(normalize(vNormalW), V)), 1.35);
        float horiz = sin(vUv.x * 3.14159265);
        horiz *= horiz;
        float vert = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
        float drift = 0.88 + 0.12 * sin(uTime * 0.28 + vPhase + vUv.x * 2.5);
        float distFade = smoothstep(6.0, 18.0, distance(cameraPosition, vWorldPos));
        float a = edge * horiz * vert * drift * distFade * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  mat.name = 'Vespera / volumetric god rays';

  const mesh = new T.Mesh(geom, mat);
  mesh.name = 'Vespera / volumetric god rays';
  mesh.renderOrder = 2;
  recordAudit(art, mesh, 'god-rays', 'volumetric-light-shafts', mat.name,
    'Soft additive light shafts through Viaduct & Clock Spire archways.');
  return { mesh, uColor, uOpacity, uTime };
}

// Build 140 floating golden ember-dust motes as one non-degenerate billboard quad shader mesh.
function buildEmberMotes(art) {
  const count = 140;
  const rng = makeSeededRng(314159);
  const pos = [], center = [], corner = [], seedA = [], idx = [];

  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.5) * 92;
    const y = 1.8 + rng() * 14.5;
    const z = (rng() - 0.5) * 76;
    const size = 0.08 + rng() * 0.11;
    const ph = rng() * TAU;
    const spd = 0.18 + rng() * 0.24;
    const base = pos.length / 3;
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(x + cx * size, y + cy * size, z);
      center.push(x, y, z);
      corner.push(cx * size, cy * size);
      seedA.push(ph, spd);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('aCenter', new T.Float32BufferAttribute(center, 3));
  geom.setAttribute('aCorner', new T.Float32BufferAttribute(corner, 2));
  geom.setAttribute('aSeed', new T.Float32BufferAttribute(seedA, 2));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  const uTime = { value: 0 };
  const uColor = { value: new T.Color(0xffe1a6) };
  const uOpacity = { value: 0.54 };

  const mat = new T.ShaderMaterial({
    uniforms: { uTime, uColor, uOpacity },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute vec2 aCorner, aSeed;
      uniform float uTime;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vUv = sign(aCorner) * 0.5 + 0.5;
        float ph = aSeed.x, spd = aSeed.y;
        vec3 wp = aCenter + vec3(
          sin(uTime * spd + ph) * 1.15,
          mod(uTime * (0.22 + spd * 0.4) + ph * 2.0, 12.0) - 6.0,
          cos(uTime * spd * 0.8 + ph * 1.7) * 1.15
        );
        vFade = smoothstep(0.8, 2.6, wp.y) * (1.0 - smoothstep(15.5, 19.5, wp.y));
        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        mv.xy += aCorner;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float glow = exp(-d * d * 4.2) * (1.0 - smoothstep(0.65, 1.0, d));
        float a = glow * vFade * uOpacity * 0.55;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  mat.name = 'Vespera / golden ember dust motes';

  const mesh = new T.Mesh(geom, mat);
  mesh.name = 'Vespera / golden ember dust motes';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  recordAudit(art, mesh, 'ember-motes', 'atmospheric-dust-motes', mat.name,
    'GPU-drifted low-opacity golden dust motes.');
  return { mesh, uTime, uColor, uOpacity };
}

// Build 18 circling coastal sea-birds soaring high over the fjord (1 GPU-animated draw call).
function buildSeaBirds(art) {
  const count = 18;
  const rng = makeSeededRng(77123);
  const pos = [], orbit = [], wing = [], idx = [];

  for (let i = 0; i < count; i++) {
    const cx = (rng() - 0.5) * 65;
    const cz = 18 + rng() * 88;
    const radius = 18 + rng() * 44;
    const alt = 27 + rng() * 19;
    const speed = (0.11 + rng() * 0.08) * (i % 2 ? 1 : -1);
    const phase = rng() * TAU;
    const span = 0.85 + rng() * 0.55;
    const base = pos.length / 3;

    const verts = [
      [0, 0, 0.38 * span, 0],
      [0, 0, -0.42 * span, 0],
      [-0.55 * span, 0, 0.04, 0.5],
      [-1.05 * span, 0, -0.18 * span, 1.0],
      [0.55 * span, 0, 0.04, 0.5],
      [1.05 * span, 0, -0.18 * span, 1.0],
    ];
    for (const [vx, vy, vz, wWeight] of verts) {
      pos.push(vx, vy, vz);
      orbit.push(cx, alt, cz, radius);
      wing.push(phase, speed, wWeight);
    }
    idx.push(
      base + 0, base + 2, base + 1,
      base + 2, base + 3, base + 1,
      base + 0, base + 1, base + 4,
      base + 4, base + 1, base + 5,
    );
  }

  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute('aOrbit', new T.Float32BufferAttribute(orbit, 4));
  geom.setAttribute('aWing', new T.Float32BufferAttribute(wing, 3));
  geom.setIndex(idx);
  geom.computeBoundingSphere();

  const uTime = { value: 0 };
  const uColor = { value: new T.Color(0x2e3645) };
  const uFogColor = { value: new T.Color(0xdcc0a1) };
  const uAirDensity = { value: 0.0033 };

  const mat = new T.ShaderMaterial({
    uniforms: { uTime, uColor, uFogColor, uAirDensity },
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aOrbit;
      attribute vec3 aWing;
      uniform float uTime;
      varying float vDist;
      void main() {
        float ang = aWing.x + uTime * aWing.y;
        float ca = cos(ang), sa = sin(ang);
        float dirSign = sign(aWing.y);
        vec3 forward = normalize(vec3(-sa * dirSign, 0.0, ca * dirSign));
        vec3 right = vec3(forward.z, 0.0, -forward.x);
        float flap = sin(uTime * 4.4 + aWing.x * 7.0) * 0.36 * aWing.z;
        vec3 local = position + vec3(0.0, flap, 0.0);
        vec3 center = vec3(
          aOrbit.x + ca * aOrbit.w,
          aOrbit.y + sin(ang * 2.0) * 1.6,
          aOrbit.z + sa * aOrbit.w
        );
        vec3 wp = center + right * local.x + vec3(0.0, local.y, 0.0) + forward * local.z;
        vDist = distance(cameraPosition, wp);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uFogColor;
      uniform float uAirDensity;
      varying float vDist;
      void main() {
        float fog = 1.0 - exp(-pow(vDist * uAirDensity, 2.0));
        gl_FragColor = vec4(mix(uColor, uFogColor, clamp(fog, 0.0, 0.92)), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  mat.name = 'Vespera / circling fjord sea-birds';

  const mesh = new T.Mesh(geom, mat);
  mesh.name = 'Vespera / circling fjord sea-birds';
  mesh.frustumCulled = false;
  recordAudit(art, mesh, 'sea-birds', 'circling-fjord-birds', mat.name,
    'High-altitude GPU-animated coastal birds.');
  return { mesh, uTime, uColor, uFogColor, uAirDensity };
}

function measureGroupStat(root) {
  let batches = 0, triangles = 0;
  root.traverse(obj => {
    if (!obj.isMesh) return;
    batches += 1;
    const g = obj.geometry;
    const count = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
    triangles += Math.floor(count / 3) * (obj.isInstancedMesh ? obj.count : 1);
  });
  return { batches, triangles };
}

function makeNoopController(initialPhase = 'ebb') {
  let current = VESPERA_PHASES.includes(initialPhase) ? initialPhase : 'ebb';
  return {
    group: null,
    phases: VESPERA_PHASES,
    setPhase(phaseName) {
      if (VESPERA_PHASES.includes(phaseName)) current = phaseName;
    },
    update() {},
    getSkyState() {
      const cfg = PHASE_CONFIGS[current];
      return {
        phase: current,
        label: cfg.label,
        sunDirection: [...cfg.sunDir],
        fogColor: cfg.fogColor,
        fogDensity: cfg.fogDensity,
        waterY: VESPERA_WATER_Y,
      };
    },
    stat: { batches: 0, triangles: 0 },
    dispose() {},
  };
}

export function createVesperaAtmosphere(scene, options = {}) {
  const initialPhase = VESPERA_PHASES.includes(options.phase) ? options.phase : 'ebb';
  if (options.collisionOnly || !scene) {
    return makeNoopController(initialPhase);
  }

  const group = new T.Group();
  group.name = 'Vespera Lock / open-world atmosphere';
  scene.add(group);
  const art = artCatalogFor(group);

  let targetPhase = initialPhase;
  const cfg0 = PHASE_CONFIGS[initialPhase];

  const uSunDir = { value: new T.Vector3(...cfg0.sunDir).normalize() };
  const uZenith = { value: new T.Color(cfg0.zenith) };
  const uMidSky = { value: new T.Color(cfg0.midSky) };
  const uHorizon = { value: new T.Color(cfg0.horizon) };
  const uSunGlow = { value: new T.Color(cfg0.sunGlow) };
  const uCloudLit = { value: new T.Color(cfg0.cloudLit) };
  const uCloudShade = { value: new T.Color(cfg0.cloudShade) };
  const uFogColor = { value: new T.Color(cfg0.fogColor) };
  const uAirDensity = { value: cfg0.fogDensity };
  const uStarIntensity = { value: cfg0.starIntensity };
  const uSunDiskStrength = { value: cfg0.sunDiskStrength };
  const uClock = { value: 0 };
  const uElapsed = { value: 0 };

  const uDeepWater = { value: new T.Color(cfg0.deepWater) };
  const uShallowWater = { value: new T.Color(cfg0.shallowWater) };
  const uSubsurface = { value: new T.Color(cfg0.subsurface) };
  const uFoamColor = { value: new T.Color(cfg0.foamColor) };
  const uSpecIntensity = { value: cfg0.specIntensity };
  const uCanalGlow = { value: cfg0.canalGlow };

  const uTerrainAmbient = { value: new T.Color(cfg0.terrainAmbient) };
  const uTerrainSun = { value: new T.Color(cfg0.terrainSun) };
  const uTerrainRim = { value: cfg0.terrainRim };
  const uWindowGlow = { value: cfg0.windowGlow };

  // 1. Procedural Rayleigh+Mie Sky Dome (r = 380m -> outside playable eyeSlice).
  const vapor = buildCloudTexture(20419);
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uSunDir, uZenith, uMidSky, uHorizon, uSunGlow, uFogColor, uAirDensity,
      uCloudLit, uCloudShade, uVapor: { value: vapor }, uClock, uStarIntensity, uSunDiskStrength,
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
  });
  skyMat.name = 'Vespera / procedural sky';
  skyMat.userData.anisoTextures = [vapor];
  const skyMesh = new T.Mesh(new T.SphereGeometry(380, 32, 16), skyMat);
  skyMesh.name = 'vespera / sky';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -1000;
  recordAudit(art, skyMesh, 'sky', 'analytic-rayleigh-mie-sky', skyMat.name,
    'Depthless procedural sky dome with sculpted clouds and blue-hour stars.');
  group.add(skyMesh);

  // 2. Deep Multi-Octave Emerald-Teal Fjord & 4-Basin Canal Water (680x680m at y = -0.55).
  const waterMat = new T.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      uSunDir, uZenith, uMidSky, uHorizon, uSunGlow, uFogColor, uAirDensity,
      uDeepWater, uShallowWater, uSubsurface, uFoamColor, uElapsed, uSpecIntensity, uCanalGlow,
    },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
  });
  waterMat.name = 'Vespera / tidal fjord water';
  const waterMesh = new T.Mesh(new T.PlaneGeometry(680, 680, 1, 1).rotateX(-Math.PI / 2), waterMat);
  waterMesh.name = 'vespera / tidal-water';
  waterMesh.position.y = VESPERA_WATER_Y;
  recordAudit(art, waterMesh, 'tidal-water', 'animated-fjord-and-canal-water', waterMat.name,
    'Deep multi-octave emerald-teal ocean & canal water with subsurface scatter and shoreline foam.');
  group.add(waterMesh);

  // 3 & 4. High-Res Ridged Alpine Vista + Curved Lofted Tall-Masted Steam-Schooner.
  const distantMat = new T.ShaderMaterial({
    vertexColors: true,
    toneMapped: false,
    uniforms: {
      uSunDir,
      uSunColor: uTerrainSun,
      uAmbientColor: uTerrainAmbient,
      uFogColor,
      uSunGlow,
      uAirDensity,
      uRimStrength: uTerrainRim,
      uWindowGlow,
    },
    vertexShader: DISTANT_VERTEX,
    fragmentShader: DISTANT_FRAGMENT,
  });
  distantMat.name = 'Vespera / open-world distant terrain & landmarks';

  const vistaMesh = buildDistantVista(distantMat, art);
  const schooner = buildSteamSchooner(distantMat, art);
  group.add(vistaMesh, schooner.pivot);

  // 5–9. Animated Aqueduct Cascades, Lighthouse Beam, God-Rays, Ember Motes & Sea-Birds.
  const cascades = buildAqueductCascades(art);
  const lighthouseBeam = buildLighthouseBeam(art);
  const godRays = buildGodRays(art);
  const motes = buildEmberMotes(art);
  const birds = buildSeaBirds(art);
  group.add(cascades.mesh, lighthouseBeam.pivot, godRays.mesh, motes.mesh, birds.mesh);

  // Smart Lighting Rig: adopt existing createMapScene lights or build standalone rig.
  const ownedLights = [];
  const existingDirs = scene.children.filter(o => o.isDirectionalLight);
  let sunLight = existingDirs.find(l => l.castShadow) ?? existingDirs[0] ?? null;
  let bounceLight = existingDirs.find(l => l !== sunLight) ?? null;
  let hemiLight = scene.children.find(o => o.isHemisphereLight) ?? null;

  if (!sunLight) {
    sunLight = new T.DirectionalLight(cfg0.sunColor, cfg0.sunIntensity);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.normalBias = 0.036;
    sunLight.shadow.bias = -0.00018;
    sunLight.shadow.radius = 2.2;
    group.add(sunLight, sunLight.target);
    ownedLights.push(sunLight);
  }
  if (sunLight.shadow?.camera) {
    Object.assign(sunLight.shadow.camera, { left: -62, right: 62, top: 56, bottom: -56, near: 6, far: 185 });
    sunLight.shadow.camera.updateProjectionMatrix();
    sunLight.shadow.needsUpdate = true;
  }
  if (!hemiLight) {
    hemiLight = new T.HemisphereLight(cfg0.hemiSky, cfg0.hemiGround, cfg0.hemiIntensity);
    group.add(hemiLight);
    ownedLights.push(hemiLight);
  }
  if (!bounceLight) {
    bounceLight = new T.DirectionalLight(cfg0.bounceColor, cfg0.bounceIntensity);
    bounceLight.position.set(36, 14, -42);
    group.add(bounceLight);
    ownedLights.push(bounceLight);
  }

  scene.background = new T.Color(cfg0.horizon);
  scene.fog = new T.FogExp2(cfg0.fogColor, cfg0.fogDensity);

  const scratchDir = new T.Vector3();
  const scratchCol = new T.Color();
  const birdCol = new T.Color(0x2e3645);

  function applyPhaseState(alpha) {
    const cfg = PHASE_CONFIGS[targetPhase];
    const t = clamp(alpha, 0, 1);

    scratchDir.set(...cfg.sunDir).normalize();
    uSunDir.value.lerp(scratchDir, t).normalize();

    const lerpUniformColor = (u, hex) => {
      scratchCol.setHex(hex);
      u.value.lerp(scratchCol, t);
    };
    lerpUniformColor(uZenith, cfg.zenith);
    lerpUniformColor(uMidSky, cfg.midSky);
    lerpUniformColor(uHorizon, cfg.horizon);
    lerpUniformColor(uSunGlow, cfg.sunGlow);
    lerpUniformColor(uCloudLit, cfg.cloudLit);
    lerpUniformColor(uCloudShade, cfg.cloudShade);
    lerpUniformColor(uFogColor, cfg.fogColor);
    lerpUniformColor(uDeepWater, cfg.deepWater);
    lerpUniformColor(uShallowWater, cfg.shallowWater);
    lerpUniformColor(uSubsurface, cfg.subsurface);
    lerpUniformColor(uFoamColor, cfg.foamColor);
    lerpUniformColor(uTerrainAmbient, cfg.terrainAmbient);
    lerpUniformColor(uTerrainSun, cfg.terrainSun);
    lerpUniformColor(godRays.uColor, cfg.godRayColor);
    lerpUniformColor(motes.uColor, cfg.moteColor);

    uAirDensity.value = lerp(uAirDensity.value, cfg.fogDensity, t);
    uStarIntensity.value = lerp(uStarIntensity.value, cfg.starIntensity, t);
    uSunDiskStrength.value = lerp(uSunDiskStrength.value, cfg.sunDiskStrength, t);
    uSpecIntensity.value = lerp(uSpecIntensity.value, cfg.specIntensity, t);
    uCanalGlow.value = lerp(uCanalGlow.value, cfg.canalGlow, t);
    uTerrainRim.value = lerp(uTerrainRim.value, cfg.terrainRim, t);
    uWindowGlow.value = lerp(uWindowGlow.value, cfg.windowGlow, t);
    godRays.uOpacity.value = lerp(godRays.uOpacity.value, cfg.godRayOpacity, t);
    lighthouseBeam.uOpacity.value = lerp(lighthouseBeam.uOpacity.value, cfg.lighthouseBeamOpacity, t);
    motes.uOpacity.value = lerp(motes.uOpacity.value, cfg.moteOpacity, t);

    cascades.uColor.value.copy(uFoamColor.value);
    cascades.uFogColor.value.copy(uFogColor.value);
    cascades.uAirDensity.value = uAirDensity.value;

    birds.uFogColor.value.copy(uFogColor.value);
    birds.uAirDensity.value = uAirDensity.value;
    birdCol.setHex(targetPhase === 'solstice' ? 0x1d263b : 0x353c48);
    birds.uColor.value.lerp(birdCol, t);

    sunLight.position.copy(uSunDir.value).multiplyScalar(92);
    scratchCol.setHex(cfg.sunColor);
    sunLight.color.lerp(scratchCol, t);
    sunLight.intensity = lerp(sunLight.intensity, cfg.sunIntensity, t);

    scratchCol.setHex(cfg.hemiSky);
    hemiLight.color.lerp(scratchCol, t);
    scratchCol.setHex(cfg.hemiGround);
    hemiLight.groundColor.lerp(scratchCol, t);
    hemiLight.intensity = lerp(hemiLight.intensity, cfg.hemiIntensity, t);

    scratchCol.setHex(cfg.bounceColor);
    bounceLight.color.lerp(scratchCol, t);
    bounceLight.intensity = lerp(bounceLight.intensity, cfg.bounceIntensity, t);

    if (scene.background?.isColor) scene.background.copy(uHorizon.value);
    if (scene.fog) {
      scene.fog.color.copy(uFogColor.value);
      if (scene.fog.isFogExp2) scene.fog.density = uAirDensity.value;
    }
  }

  applyPhaseState(1.0);
  const stat = measureGroupStat(group);

  let internalElapsed = 0;
  let disposed = false;

  function setPhase(phaseName, opts = {}) {
    if (!VESPERA_PHASES.includes(phaseName)) return;
    targetPhase = phaseName;
    if (opts.instant) {
      applyPhaseState(1.0);
      if (sunLight.shadow) sunLight.shadow.needsUpdate = true;
    }
  }

  function update(dt = 0, elapsed) {
    if (disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (Number.isFinite(elapsed)) {
      internalElapsed = elapsed;
    } else {
      internalElapsed += safeDt;
    }

    const blendAlpha = safeDt > 0 ? 1 - Math.exp(-safeDt * 2.4) : 1.0;
    applyPhaseState(blendAlpha);

    uElapsed.value = internalElapsed;
    uClock.value = (internalElapsed * 0.00072) % 1;
    cascades.uTime.value = internalElapsed;
    godRays.uTime.value = internalElapsed;
    motes.uTime.value = internalElapsed;
    birds.uTime.value = internalElapsed;

    schooner.pivot.position.y = VESPERA_WATER_Y + Math.sin(internalElapsed * 0.65) * 0.14;
    schooner.pivot.rotation.z = Math.sin(internalElapsed * 0.52 + 0.8) * 0.016;
    schooner.pivot.rotation.x = Math.cos(internalElapsed * 0.44) * 0.011;

    lighthouseBeam.pivot.rotation.y = (internalElapsed * 0.28 + 0.9) % TAU;
  }

  let envSceneCache = null;
  let envGeoCache = null;

  function getEnvScene() {
    if (envSceneCache) return envSceneCache;
    envSceneCache = new T.Scene();
    envGeoCache = new T.SphereGeometry(20, 24, 12);
    const envSky = new T.Mesh(envGeoCache, skyMat);
    envSky.name = 'vespera / pmrem sky env';
    envSky.frustumCulled = false;
    envSceneCache.add(envSky);
    return envSceneCache;
  }

  function getSkyState() {
    const cfg = PHASE_CONFIGS[targetPhase];
    return {
      phase: targetPhase,
      label: cfg.label,
      sunDirection: [uSunDir.value.x, uSunDir.value.y, uSunDir.value.z],
      fogColor: uFogColor.value.getHex(),
      fogDensity: uAirDensity.value,
      waterY: VESPERA_WATER_Y,
      skyColors: {
        zenith: uZenith.value.getHex(),
        midSky: uMidSky.value.getHex(),
        horizon: uHorizon.value.getHex(),
        sunGlow: uSunGlow.value.getHex(),
        cloudLit: uCloudLit.value.getHex(),
        cloudShade: uCloudShade.value.getHex(),
      },
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    const resources = new Set([vapor]);
    if (envGeoCache) resources.add(envGeoCache);
    if (envSceneCache) {
      envSceneCache.clear();
      envSceneCache = null;
      envGeoCache = null;
    }
    group.traverse(obj => {
      if (obj.geometry) resources.add(obj.geometry);
      if (obj.material) resources.add(obj.material);
    });
    for (const light of ownedLights) resources.add(light);
    for (const res of resources) res.dispose?.();
  }

  return {
    group,
    phases: VESPERA_PHASES,
    setPhase,
    update,
    getSkyState,
    get envScene() { return getEnvScene(); },
    stat,
    dispose,
  };
}
