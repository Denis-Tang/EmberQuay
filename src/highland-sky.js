import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';

// Shared daylight rig. The layer heights, light temperature and cloud cover
// are authored per valley so the horizon blends into the distant silhouettes.
export const highlands = {
  ridge: {
    fog: 0xe3c8cc, density: .0078, direction: [-.63, .69, .41],
    sun: [0xffd6ac, 3.2], hemi: [0xbccfff, 0xb1adc6, 1.85], bounce: [0xffd4b8, .36],
    sky: 0x303875, low: 0xf3a78d, cloud: 0xffdebd, cover: .51, stretch: 2.7, seed: 7551,
  },
  ruins: {
    fog: 0xffd2ad, near: 37, far: 135, direction: [-38, 52, 24],
    sun: [0xffebcd, 3.8], hemi: [0xb4d9ff, 0xcf9774, 1.78], bounce: [0xffb97b, .38],
    sky: 0x316fae, low: 0x89bbd4, cloud: 0xffe4c8, cover: .56, stretch: 3.6, seed: 13312,
  },
  garden: {
    fog: 0xc4e6fb, near: 39, far: 145, direction: [-25, 40, 22],
    sun: [0xfff3df, 3.45], hemi: [0xc4e4ff, 0x8a9da6, 1.93], bounce: [0xffeacf, .36],
    sky: 0x075aba, low: 0x379df0, cloud: 0xfffefd, cover: .485, stretch: 1.12, seed: 9402,
  },
  solstice: {
    fog: 0xc8ced4, near: 40, far: 255, direction: [-0.74, 0.42, 0.52],
    sun: [0xffe4b6, 3.68], hemi: [0x5c8dc4, 0x6c6258, 0.96], bounce: [0xdcc29e, .26],
    sky: 0x1a5496, low: 0x74aed6, cloud: 0xffeacc, cover: .52, stretch: 2.6, seed: 20261,
  },
};

// Seamless, seeded cloud noise. Bake once into a 64 KiB red channel, then
// use two filtered lookups in the sky pass. No random calls enter gameplay.
function cloudTexture(seed) {
  const size = 256, pixels = new Float32Array(size * size);
  const smooth = x => x * x * (3 - 2 * x);
  for (let cells = 8, weight = .48; cells <= 256; cells *= 2, weight *= .54) {
    const grid = Float32Array.from({ length: cells * cells }, () =>
      (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    const mask = cells - 1;
    for (let y = 0; y < size; y++) {
      const v = y * cells / size, ty = smooth(v % 1);
      const row = Math.floor(v) * cells, next = (Math.floor(v + 1) & mask) * cells;
      for (let x = 0; x < size; x++) {
        const u = x * cells / size, tx = smooth(u % 1), a = Math.floor(u), b = (a + 1) & mask;
        const top = grid[row + a] * (1 - tx) + grid[row + b] * tx;
        const bottom = grid[next + a] * (1 - tx) + grid[next + b] * tx;
        pixels[y * size + x] += weight * (top * (1 - ty) + bottom * ty);
      }
    }
  }
  const texture = new T.DataTexture(Uint8Array.from(pixels, v => Math.min(255, 248 * v)), size, size, T.RedFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = 16;
  texture.generateMipmaps = texture.needsUpdate = true;
  return texture;
}

export function createHighlandSky(scene, id, sunDirection) {
  const air = highlands[id];
  const clock = { value: 0 };
  const tint = hex => ({ value: new T.Color(hex) });
  const vapor = cloudTexture(air.seed);
  const sky = new T.Mesh(new T.SphereGeometry(1, 24, 12), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, toneMapped: false,
    uniforms: {
      zenith: tint(air.sky), horizon: tint(air.fog), middle: tint(air.low), cloud: tint(air.cloud),
      sunDir: {value: sunDirection}, cover: {value: air.cover}, stretch: {value: air.stretch},
      vapor: {value: vapor}, clock, cloudSea: {value: id === 'garden'},
    },
    vertexShader: /* glsl */ `
      varying vec3 ray;
      void main() {
        ray = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 ray;
      uniform vec3 zenith, horizon, middle, cloud, sunDir;
      uniform sampler2D vapor;
      uniform float clock, cover, stretch;
      uniform bool cloudSea;
      void main() {
        vec3 v = normalize(ray);
        float elevation = max(v.y, 0.);
        vec3 sky = mix(horizon, middle, smoothstep(-.02, .23, elevation));
        sky = mix(sky, zenith, smoothstep(.08, .79, elevation));
        if (cloudSea) {
          sky = mix(horizon, middle, smoothstep(-.045,.19,elevation));
          sky = mix(sky, zenith, smoothstep(.06,.72,elevation));
        }
        float angle = max(0., 1. - dot(sunDir, v));
        float glow = exp(-angle * 12.);
        sky = mix(sky, cloud, .29 * glow + .40 * exp(-angle * 185.));
        vec2 uv = v.xz * vec2(.24, .24 * stretch) / (.34 + abs(v.y)) + vec2(clock, 0.);
        float body = texture2D(vapor, uv).r;
        float tuft = texture2D(vapor, uv.yx * 3.4 + vec2(.33,clock)).r;
        float shape = body * .77 + tuft * .23;
        float opacity = smoothstep(cover, cover + .23, shape) * smoothstep(.025, .22, elevation);
        if (cloudSea) {
          float bank = smoothstep(cover,cover+.105,shape)*smoothstep(.0,.12,elevation);
          float lit = smoothstep(-.055,.045,body-texture2D(vapor,uv+.018*sunDir.xz).r);
          vec3 shade = mix(vec3(.52,.73,.94),cloud,lit*.72+tuft*.28);
          sky = mix(sky,shade,bank);
        } else {
          sky = mix(sky, mix(middle, cloud, .65 + tuft * .35), opacity);
        }
        if (cloudSea && v.y < 0.) {
          vec3 underside = mix(middle, cloud, smoothstep(.20, .66, shape));
          sky = mix(horizon, underside, smoothstep(0., .12, -v.y));
        }
        float edge = max(fwidth(angle), .000001);
        sky += cloud * (1. - smoothstep(.00005 - edge, .00005 + edge, angle));
        gl_FragColor = vec4(sky, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.name = id + ' / sky';
  sky.material.userData.anisoTextures = [vapor];
  sky.frustumCulled = false;
  sky.renderOrder = 500;
  const art = artCatalogFor(sky);
  if (art) sky.userData.artAuditRanges = [art.withArt(id + '/scenery/sky', () => art.record('geometry', {
    first: 0, count: sky.geometry.index.count, firstVertex: 0, vertexCount: sky.geometry.attributes.position.count,
    material: 'sky', materialSlot: 0, design: id + '-sky', diagnosticGap: 'Atmospheric shader and cloud banks share one dome.',
  }))];
  scene.add(sky);
  return { update(elapsed) { clock.value = (elapsed * .00068) % 1; } };
}
