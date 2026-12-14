import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';

const SEA_LEVEL = -1.02;
const PALETTE = {
  haze: '#b9c3bd', horizon: '#bec8c4', lowSky: '#83aec0', upperSky: '#3979a5',
  sunMist: '#f3dfb6', cirrus: '#ecece2',
  deepWater: '#1e6872', bankWater: '#317c7b', rippleLight: '#a9cecb',
  limestone: '#a29882', grove: '#4f655b',
};
const color = (name) => new T.Color(PALETTE[name] ?? name);
const uniform = (value) => ({ value });

// The same atmospheric gradient illuminates the water. The sun's disk and
// high clouds are evaluated only in the sky pass, not for every water pixel.
const atmosphere = /* glsl */ `
  uniform vec3 sunDirection, haze, horizon, lowSky, upperSky, sunMist;

  vec3 skyLight(vec3 ray) {
    float elevation = max(ray.y, 0.0);
    float warm = pow(max(0.0, dot(ray, sunDirection) * 0.5 + 0.5), 7.0);
    vec3 lowAir = mix(horizon, sunMist, warm * 0.42);
    vec3 air = mix(lowAir, lowSky, smoothstep(0.015, 0.35, elevation));
    air = mix(air, upperSky, smoothstep(0.12, 0.85, elevation) * 0.85);
    return mix(haze, air, smoothstep(-0.012, 0.094, ray.y));
  }
`;

const skyFragment = /* glsl */ `
  ${atmosphere}
  varying vec3 skyRay;
  uniform vec3 cirrus;

  float hash21(vec2 p) {
    vec3 q = fract(p.xyx * vec3(0.1031, 0.11369, 0.13787));
    q += dot(q, q.yzx + 21.19);
    return fract((q.x + q.y) * q.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
               mix(hash21(i + vec2(0, 1)), hash21(i + 1.0), f.x), f.y);
  }

  void main() {
    vec3 ray = normalize(skyRay);
    vec3 sky = skyLight(ray);
    float sunAngle = dot(ray, sunDirection);
    float halo = exp(-max(0.0, 1.0 - sunAngle) * 46.0);
    sky += sunMist * (halo * 0.10 + halo * halo * 0.07);
    float sunEdge = 1.0 - sunAngle;
    float aa = max(0.000001, fwidth(sunEdge));
    float disk = 1.0 - smoothstep(0.000011 - aa, 0.000011 + aa, sunEdge);
    sky += vec3(1.0, 0.87, 0.61) * disk * 1.9;

    // A few broken cloud banks at player-view elevations, with clear sky between.
    float field = max(smoothstep(0.88, 0.98, dot(ray, normalize(vec3(-0.49, 0.43, 0.78)))),
                      smoothstep(0.90, 0.985, dot(ray, normalize(vec3(0.55, 0.48, 0.70)))));
    field = max(field, smoothstep(0.91, 0.985, dot(ray, normalize(vec3(0.35, 0.45, -0.82)))) * 0.85);
    field = max(field, smoothstep(0.92, 0.99, dot(ray, normalize(vec3(-0.85, 0.37, -0.38)))) * 0.8);
    if (field > 0.0 && ray.y > 0.10) {
      vec2 p = ray.xz / (ray.y + 0.65);
      vec2 q = mat2(0.91, 0.414, -0.414, 0.91) * p;
      float broad = noise2(q * vec2(5.0, 7.0) + 4.0);
      float detail = noise2(q * vec2(11.0, 15.0) + 13.0);
      // Break up broad banks into wind-stretched strands rather than flat white patches.
      float tufts = noise2(q * vec2(26.0, 44.0) + vec2(.85*detail,1.25*broad));
      float filaments = noise2(q * vec2(64.0, 106.0) + vec2(.64*tufts,.81*detail));
      float density = broad * .42 + detail * .27 + tufts * .22 + filaments * .09;
      float cloud = smoothstep(.45, .68, density);
      float veil = smoothstep(.51, .73, .61 * tufts + .39 * filaments);
      float coverage = (cloud * .53 + veil * .065) * field * smoothstep(.10, .24, ray.y);
      vec3 cloudColor = mix(cirrus * vec3(.78,.85,.93), mix(cirrus,sunMist,halo*.28), .32 + .60 * tufts);
      sky = mix(sky, cloudColor, coverage);
    }
    gl_FragColor = vec4(sky, 1.0);
    #include <colorspace_fragment>
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    gl_FragColor.rgb += (dither - 0.5) * (1.0 / 255.0);
  }
`;

const worldVertex = /* glsl */ `
  varying vec3 worldPoint;
  void main() {
    worldPoint = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPoint, 1.0);
  }
`;

const seaFragment = /* glsl */ `
  ${atmosphere}
  uniform vec3 deepWater, bankWater, rippleLight;
  uniform float elapsed, airDensity;
  varying vec3 worldPoint;

  void main() {
    vec2 p = worldPoint.xz;
    vec3 eye = cameraPosition - worldPoint;
    float dist = length(eye);
    vec3 V = eye / max(dist, 0.001);
    float t = elapsed;
    vec2 pixel = 0.5 * (abs(dFdx(p)) + abs(dFdy(p)));
    float warp = sin(dot(p, vec2(0.247, -0.137)) - t * 0.57);
    float crossWind = sin(dot(p, vec2(0.543, 0.320)) + t * 0.34 + 0.61 * warp);
    float a = dot(p, vec2(0.69, 1.77)) - t * 1.45 + 1.80 * warp + 0.94 * crossWind;
    float b = dot(p, vec2(-1.72, 0.92)) - t * 1.07 - 1.28 * crossWind;
    float c = dot(p, vec2(2.80, 0.75)) + t * 1.67 - 1.16 * warp + 0.71 * crossWind;
    float d = dot(p, vec2(3.60, -6.10)) - t * 2.27 + 0.83 * sin(b) + 1.15 * warp;
    float e = dot(p, vec2(-6.10, 4.20)) - t * 2.75 + 0.71 * sin(c) - 1.33 * crossWind;
    float broad = 1.0 - smoothstep(0.18, 1.25, dot(pixel, vec2(0.98, 1.49)));
    float medium = 1.0 - smoothstep(0.19, 0.87, dot(pixel, vec2(1.30, 1.68)));
    float fine = 1.0 - smoothstep(0.33, 1.65, dot(pixel, vec2(4.85, 5.15)));
    vec2 slope = broad * (vec2(0.028, 0.071) * cos(a) + vec2(-0.049, 0.026) * cos(b));
    slope += medium * vec2(0.062, 0.017) * cos(c);
    slope += fine * (vec2(0.036, -0.061) * cos(d) + vec2(-0.047, 0.032) * cos(e));
    slope *= 1.0 - smoothstep(18.0, 89.0, dist);
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 R = reflect(-V, N);
    float reflectance = pow(1.0 - clamp(mix(dot(N, V), V.y, 0.46), 0.0, 1.0), 4.0);

    float edge = length(max(max(vec2(-29.2, -27.2) - p, p - vec2(31.4, 28.9)), 0.0));
    float bank = 1.0 - smoothstep(0.0, 14.0, max(0.0, edge + warp * 1.3));
    vec3 body = mix(deepWater, bankWater, bank * 0.72);
    body *= 0.99 + 0.033 * warp + 0.026 * crossWind + 0.045 * medium * sin(b - a * 0.35);
    R.y = mix(0.112, abs(R.y), 0.74); // Roughness integrates a neighborhood of the reflected sky.
    vec3 reflection = skyLight(normalize(R)) * vec3(0.59, 0.78, 0.82);
    vec3 sea = mix(body, reflection, 0.16 + reflectance * 0.56);

    // Specular sun and broken skylight crests; screen-space attenuation keeps
    // distant waves and point glints from crawling across the horizon.
    float shine = max(0.0, dot(N, normalize(V + sunDirection)));
    sea += sunMist * (pow(shine, 42.0) * 0.066 + pow(shine, 195.0) * 0.55);
    float crest = smoothstep(0.40, 1.22, sin(d) * (0.57 + 0.43 * cos(e)) + 0.54 * cos(c + a));
    sea += rippleLight * crest * (0.079 * fine + 0.026 * medium) * (0.35 + reflectance * 0.65);

    float mist = airDensity * dist;
    float air = 1.0 - exp(-0.70 * mist * mist);
    air = mix(air, 1.0, smoothstep(138.0, 217.0, dist));
    gl_FragColor = vec4(mix(sea, haze, air), 1.0);
    #include <colorspace_fragment>
  }
`;

const landVertex = /* glsl */ `
  varying vec3 worldPoint, bakedColor;
  void main() {
    bakedColor = color;
    worldPoint = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPoint, 1.0);
  }
`;
const landFragment = /* glsl */ `
  uniform vec3 haze;
  uniform float airDensity;
  varying vec3 worldPoint, bakedColor;
  void main() {
    float dist = distance(cameraPosition, worldPoint);
    float a = dist * airDensity;
    float air = 1.0 - exp(-0.63 * a * a);
    gl_FragColor = vec4(mix(bakedColor, haze, air), 1.0);
    #include <colorspace_fragment>
  }
`;

const clamp = T.MathUtils.clamp;
const lerp = T.MathUtils.lerp;
const smooth = T.MathUtils.smoothstep;
const fract = (a) => a - Math.floor(a);
const hash = (a, b) => fract(Math.sin(a * 127.13 + b * 311.71) * 43758.5453123);
function noise(a, b) {
  const i = Math.floor(a), j = Math.floor(b);
  const u = smooth(a - i, 0, 1), v = smooth(b - j, 0, 1);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

// [x, coastline z, ridge crest height, ridge depth]. Shelves are anchored well
// beyond the quay, with an unobstructed channel between the foreground capes.
const HEADLANDS = [
  { id: 'far-ridge', tint: '#83918c', seed: 71, outline: [[-117, 181, -1, 12], [-92, 176, 11, 24], [-67, 161, 24, 32], [-50, 167, 26, 36], [-21, 160, 17, 30], [4, 164, 20, 27], [20, 168, 15, 23], [37, 174, 19, 26], [72, 182, 10, 20], [115, 200, -1, 11]] },
  { id: 'west-cape', tint: '#787e65', seed: 13, outline: [[-151, 124, 1, 17], [-128, 108, 14, 33], [-112, 109, 20, 38], [-98, 101, 25, 34], [-87, 105, 28, 38], [-76, 98, 19, 31], [-65, 95, 17, 25], [-53, 97, 12, 22], [-42, 101, 15, 23], [-30, 106, 8, 18], [-18, 111, 5, 12], [-10, 119, -1, 8]] },
  { id: 'east-cape', tint: '#757e69', seed: 43, outline: [[33, 116, -1, 12], [41, 112, 5, 18], [51, 109, 9, 20], [61, 108, 17, 30], [72, 106, 25, 40], [83, 109, 22, 35], [93, 103, 18, 33], [109, 104, 25, 39], [127, 111, 16, 33], [147, 119, 8, 21], [160, 131, -1, 10]] },
];

function coastAt(cape, x, u) {
  const { outline, seed } = cape;
  const i = Math.max(0, outline.findIndex((row) => row[0] >= x) - 1);
  const a = outline[i], b = outline[i + 1];
  const q = clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
  const t = lerp(q, smooth(q, 0, 1), 0.46);
  const crest = lerp(a[2], b[2], t);
  const z = lerp(a[1], b[1], t) + (noise(x * 0.29, seed) - 0.5) * 4.1;
  const depth = lerp(a[3], b[3], t);
  const rock = noise(x * 0.32, seed + u * 8.4) - 0.5;
  const gullies = noise(x * 0.117 + u * 2.4, seed + u * 5.2) - 0.5;
  const profile = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 1.43);
  const shelf = 1.55 * smooth(u, 0, 0.07) * (1 - smooth(u, 0.18, 0.33));
  return [x, -2.03 + (crest + 2.03 + rock * 2.7 + gullies * 7.0) * profile + shelf, z + u * depth * 1.81];
}

const HAZE_MASK_GAP = 'Procedural atmospheric haze shader is not represented by the world ID mask.';

function recordRange(art, id, material, fields) {
  return art.withArt(`harbor/scenery/${id}`, () => art.record('geometry', { material, materialSlot: 0, ...fields }));
}

function recordMesh(art, mesh, id, design, material, diagnosticGap) {
  if (!art) return;
  const { index, attributes: { position } } = mesh.geometry;
  mesh.userData.artAuditRanges = [recordRange(art, id, material, {
    design, first: 0, count: index?.count ?? position.count, firstVertex: 0, vertexCount: position.count,
    ...(diagnosticGap ? { diagnosticGap } : {}),
  })];
}

function addTerrain(group, material, sun, cape, art) {
  const [minX] = cape.outline[0], [maxX] = cape.outline.at(-1);
  const nx = Math.ceil((maxX - minX) / 1.52), nz = 24;
  const p = [], idx = [], colors = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      p.push(...coastAt(cape, lerp(minX, maxX, i / nx), j / nz));
      if (i < nx && j < nz) {
        const k = j * (nx + 1) + i;
        idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const n = new T.Vector3(), c = new T.Color();
  const scrub = color(cape.tint), limestone = color('limestone'), grove = color('grove');
  for (let i = 0; i < p.length / 3; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    n.fromBufferAttribute(geo.attributes.normal, i);
    const wear = noise(x * 0.22, z * 0.21), patch = noise(z * 0.095, x * 0.033 + cape.seed);
    const stoneBand = noise(x * 0.16 + z * 0.12, y * 0.38 + cape.seed) * 1.1 - 0.44;
    const outcrop = Math.max((1 - smooth(y, -0.4, 3.3)) * 0.72,
      (1 - smooth(n.y, 0.43, 0.93)) * (0.41 + stoneBand * 0.51));
    c.copy(scrub).lerp(grove, smooth(patch, 0.23, 0.76) * 0.72).lerp(limestone, outcrop);
    c.multiplyScalar(0.69 + Math.max(0, n.dot(sun)) * 0.35 + wear * 0.17 + 0.10 * patch);
    c.multiplyScalar(lerp(0.70, 1, smooth(y, -1.15, -0.12)));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(geo, material);
  mesh.name = `Headland / contour ${cape.seed}`;
  recordMesh(art, mesh, `headland/${cape.id}`, 'coastline-and-ridge', 'coastal-haze', HAZE_MASK_GAP);
  group.add(mesh);
}

function addCoastalDetails(group, material, sun, art) {
  const p = [], c = [], i = [], ranges = art ? [] : null;
  const up = new T.Vector3(0, 1, 0), point = new T.Vector3(), n = new T.Vector3();
  const q = new T.Quaternion(), matrix = new T.Matrix4(), nmat = new T.Matrix3();
  const position = new T.Vector3(), scale = new T.Vector3(), shade = new T.Color();
  const box = new T.BoxGeometry(1, 1, 1), rock = new T.IcosahedronGeometry(1, 0);
  const tower = new T.CylinderGeometry(0.59, 0.87, 1, 12), round = new T.CylinderGeometry(1, 1, 1, 12);
  const spire = new T.ConeGeometry(1, 1, 12);
  const cypress = new T.LatheGeometry([[0, 0], [0.26, 0.08], [0.47, 0.22], [0.48, 0.38], [0.4, 0.57], [0.27, 0.74], [0.13, 0.9], [0, 1]].map(([x, y]) => new T.Vector2(x, y)), 7);
  function shape(g, x, y, z, sx, sy, sz, yaw, ink) {
    matrix.compose(position.set(x, y, z), q.setFromAxisAngle(up, yaw), scale.set(sx, sy, sz));
    nmat.getNormalMatrix(matrix);
    const base = p.length / 3, a = g.attributes;
    const paint = color(ink);
    for (let j = 0; j < a.position.count; j++) {
      point.fromBufferAttribute(a.position, j).applyMatrix4(matrix);
      n.fromBufferAttribute(a.normal, j).applyNormalMatrix(nmat);
      shade.copy(paint).multiplyScalar(0.69 + 0.38 * Math.max(0, n.dot(sun)) + 0.08 * n.y);
      p.push(point.x, point.y, point.z); c.push(shade.r, shade.g, shade.b);
      if (!g.index) i.push(base + j);
    }
    if (g.index) for (let j = 0; j < g.index.count; j++) i.push(base + g.index.getX(j));
  }
  // A range belongs to the whole placement (e.g. body plus roof), not to a primitive.
  function recordPlacement(id, design, first, firstVertex, position) {
    ranges.push(recordRange(art, id, 'coastal-haze', {
      design, position, first, count: i.length - first, firstVertex, vertexCount: p.length / 3 - firstVertex,
      diagnosticGap: HAZE_MASK_GAP,
    }));
  }

  // Cypresses and maquis dot the near capes, denser on shaded folds, with
  // occasional slender trees on ridgelines to break the sky silhouette.
  for (const cape of HEADLANDS.slice(1)) {
    const min = cape.outline[0][0] + 3, max = cape.outline.at(-1)[0] - 3;
    for (let j = 0; j < 154; j++) {
      const x = lerp(min, max, hash(j, cape.seed));
      const u = lerp(0.19, 0.72, hash(cape.seed, j));
      const [, y, z] = coastAt(cape, x, u);
      if (y < 1.8 || noise(x * 0.12, z * 0.11) < 0.36) continue;
      const variety = hash(j, 89), yaw = hash(j, 59) * Math.PI;
      const first = i.length, firstVertex = p.length / 3;
      if (variety > 0.35) {
        const height = 1.28 + hash(j, 111) * 2.06, width = 0.57 + hash(j, 115) * 0.44;
        shape(cypress, x, y - 0.26, z, width, height, width * 0.83, yaw, variety > 0.66 ? '#475e50' : '#516553');
      } else {
        shape(rock, x, y - 0.16, z, 0.9, 0.66 + hash(j, 60) * 0.48, 0.72, yaw, '#6d7a60');
      }
      if (art) recordPlacement(`${cape.id}/plant-${j + 1}`, variety > 0.35 ? 'coastal-cypress' : 'maquis-shrub', first, firstVertex, [x, y, z]);
    }
  }
  // Small plaster settlements follow the coast rather than repeating up the hills.
  const roofs = ['#a47962', '#987058', '#a58162'];
  for (const [cape, center, v, count] of [[HEADLANDS[1], -51, 0.19, 7], [HEADLANDS[2], 81, 0.15, 6]]) {
    for (let j = 0; j < count; j++) {
      const x = center + j * 2.6 + hash(j, center) * 1.6;
      const [, y, z] = coastAt(cape, x, v + hash(j, 89) * 0.09);
      const h = 1.08 + hash(j, center + 3) * 1.12, w = 1.55 + hash(j, 73) * 1.07;
      const first = i.length, firstVertex = p.length / 3;
      shape(box, x, y + h * 0.36, z, w, h, 1.7, -0.12, j % 3 ? '#c5b69b' : '#b8afa0');
      shape(box, x, y + h * 0.86, z, w * 1.12, 0.21, 1.84, -0.12, roofs[j % 3]);
      if (art) recordPlacement(`${cape.id}/village-house-${j + 1}`, 'plaster-village-house', first, firstVertex, [x, y, z]);
    }
  }

  // Outer riprap mole and its single masonry harbor light.
  const lx = 19, lz = 91;
  const moleFirst = i.length, moleVertex = p.length / 3;
  for (let j = 0; j < 29; j++) {
    const x = lx + j * 1.44, z = lz + j * 0.66 + Math.sin(j * 0.27) * 1.31;
    shape(rock, x, -0.81, z, 1.78, 0.69 + 0.47 * hash(j, 21), 1.66, hash(j, 5) * Math.PI, '#8f8a7b');
    shape(rock, x + 0.69, -0.73, z + 0.81, 1.31, 0.73 + 0.35 * hash(j, 7), 1.52, -j, '#817d71');
    if (j < 18) shape(box, x, -0.07, z + 0.36, 1.57, 0.47, 1.25, -0.41, '#a09784');
  }
  if (art) recordPlacement('harbor-entrance/riprap-mole', 'armored-breakwater', moleFirst, moleVertex, [lx, -0.81, lz]);
  const lightFirst = i.length, lightVertex = p.length / 3;
  shape(round, lx, -0.25, lz, 2.24, 1.57, 2.24, 0, '#a09784');
  shape(round, lx, 0.57, lz, 1.51, 0.27, 1.51, 0, '#bfb5a2');
  shape(tower, lx, 2.67, lz, 1.16, 4.06, 1.16, 0, '#ddd2b8');
  shape(round, lx, 4.74, lz, 1.02, 0.23, 1.02, 0, '#919084');
  shape(round, lx, 5.19, lz, 0.63, 0.71, 0.63, 0, '#4a6466');
  for (let j = 0; j < 6; j++) {
    const a = j * Math.PI / 3;
    shape(box, lx + Math.cos(a) * 0.62, 5.17, lz + Math.sin(a) * 0.62, 0.062, 0.74, 0.063, a, '#9e9a89');
  }
  shape(spire, lx, 5.72, lz, 0.82, 0.54, 0.82, 0, '#875e51');
  shape(spire, lx, 6.02, lz, 0.095, 0.28, 0.095, 0, '#776951');
  if (art) recordPlacement('harbor-entrance/harbor-light', 'masonry-harbor-light', lightFirst, lightVertex, [lx, 0, lz]);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  geo.setIndex(i);
  const detail = new T.Mesh(geo, material);
  detail.name = 'Headland / cypresses, villages and outer harbor light';
  if (ranges) detail.userData.artAuditRanges = ranges;
  group.add(detail);
  for (const source of [box, rock, tower, round, spire, cypress]) source.dispose();
}

export function createLandscape(scene, { sunDirection } = {}) {
  const scenery = new T.Group();
  scenery.name = 'Ember Quay / atmosphere and harbor';
  const art = artCatalogFor(scenery);
  scene.add(scenery);
  const sun = (sunDirection ?? new T.Vector3(-0.52, 0.75, 0.35)).clone().normalize();
  const shared = { sunDirection: uniform(sun), haze: uniform(color('haze')) };
  for (const name of ['horizon', 'lowSky', 'upperSky', 'sunMist']) shared[name] = uniform(color(name));
  const airDensity = uniform(0.0085), elapsed = uniform(0);

  const sky = new T.Mesh(new T.SphereGeometry(1, 32, 16), new T.ShaderMaterial({
    uniforms: { ...shared, cirrus: uniform(color('cirrus')) },
    side: T.BackSide, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 skyRay;
      void main() {
        skyRay = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: skyFragment,
  }));
  sky.name = 'Analytical Mediterranean sky';
  sky.renderOrder = -1000;
  sky.frustumCulled = false;
  recordMesh(art, sky, 'sky/mediterranean', 'analytic-sky-dome', 'sky-atmosphere',
    'Depthless sky shader; sun, halo and cloud banks are procedural fragments, not separately maskable objects.');
  scenery.add(sky);

  const sea = new T.Mesh(new T.PlaneGeometry(640, 640).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    uniforms: { ...shared, airDensity, elapsed, deepWater: uniform(color('deepWater')), bankWater: uniform(color('bankWater')), rippleLight: uniform(color('rippleLight')) },
    vertexShader: worldVertex, fragmentShader: seaFragment, toneMapped: false,
  }));
  sea.name = 'Harbor / animated open water';
  sea.position.y = SEA_LEVEL;
  recordMesh(art, sea, 'water/harbor-and-open-sea', 'continuous-harbor-water', 'animated-sea',
    'Animated waves, reflections and foam-like crests are procedural shading, not separately maskable geometry.');
  scenery.add(sea);

  // A submerged solid plinth closes tiny pavement seams without replacing the
  // town's finished opaque surface or adding playable collision outside it.
  const underlay = new T.Mesh(new T.BoxGeometry(60.2, 1.57, 55.6), new T.MeshStandardMaterial({ color: 0x777266, roughness: 0.96 }));
  underlay.name = 'Quay / stone foundation';
  underlay.position.set(1.0, -0.895, 0.8);
  recordMesh(art, underlay, 'foundation/quay-plinth', 'submerged-quay-foundation', 'quay-stone');
  scenery.add(underlay);

  const terrain = new T.ShaderMaterial({
    uniforms: { haze: shared.haze, airDensity }, vertexColors: true, toneMapped: false,
    vertexShader: landVertex, fragmentShader: landFragment,
  });
  for (const cape of HEADLANDS) addTerrain(scenery, terrain, sun, cape, art);
  addCoastalDetails(scenery, terrain, sun, art);

  function update(time) {
    elapsed.value = time;
    if (scene.fog) {
      shared.haze.value.copy(scene.fog.color);
      if (scene.fog.isFogExp2) airDensity.value = clamp(scene.fog.density * 0.77, 0.005, 0.0106);
    }
  }
  update(0);
  return { update };
}
