import * as T from 'three';
import { random } from './world-kit.js';

const tau = 2 * Math.PI;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const offset = ([x, y, z], a, r, lift = 0) => [x + Math.sin(a) * r, y + lift, z + Math.cos(a) * r];
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function geometry(positions, indices) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// The trunk has longitudinal ridges and a soft S-bend. Use the same swept tube
// for tapered limbs and lianas, so there are no cap seams between segments.
function woody(k, points, radii, color, sides = 8, fluting = .10, key = 'wood', subdivisions = 2) {
  const p = [], i = [], anchor = points[0], origin = new T.Vector3(...anchor);
  const path = new T.CatmullRomCurve3(points.map(v => new T.Vector3(...v).sub(origin)));
  const rings = (points.length - 1) * subdivisions;
  const frame = path.computeFrenetFrames(rings, false);
  for (let j = 0; j <= rings; j++) {
    const u = Math.min(radii.length - 2, Math.floor(j / subdivisions)), t = j / subdivisions - u;
    const r = T.MathUtils.lerp(radii[u], radii[u + 1], t);
    const c = path.getPointAt(j / rings);
    for (let l = 0; l < sides; l++) {
      const a = l * tau / sides;
      const swell = r * (1 + fluting * (Math.cos(5 * a + j * .14) + .32 * Math.sin(3 * a - j * .28)));
      const v = c.clone().addScaledVector(frame.normals[j], swell * Math.cos(a))
        .addScaledVector(frame.binormals[j], swell * Math.sin(a));
      p.push(v.x, v.y, v.z);
      if (j) {
        const m = (l + 1) % sides, lo = (j - 1) * sides, hi = j * sides;
        i.push(lo + l, lo + m, hi + l, lo + m, hi + m, hi + l);
      }
    }
  }
  const g = geometry(p, i);
  k.mesh(g, ...anchor, 1, 1, 1, 0, 0, 0, color, key);
  g.dispose();
}

// Folded opaque blades with unequal margins and distinct silhouettes. Their
// widths are real coverage, not alpha-tested hairline cutouts against the sky.
function blade(profile, phase) {
  const p = [0, profile[0][1], profile[0][0]], i = [0,1,2, 0,2,3];
  for (let j = 1; j < profile.length - 1; j++) {
    const [z, rise, width] = profile[j];
    for (const s of [-1, 0, 1]) {
      p.push(s * width * (1 + .14 * s * Math.sin(3 * j + phase)),
        rise - Math.abs(s) * width * .37, z + s * width * .15);
    }
    if (j > 1) for (const a of [j * 3 - 5, j * 3 - 4]) i.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
  }
  const tip = p.length / 3, [end, fall] = profile.at(-1);
  p.push(0, fall, end);
  i.push(tip - 3, tip, tip - 2, tip - 2, tip, tip - 1);
  return geometry(p, i);
}
const blades = [
  blade([[0,0,.014],[.21,.13,.14],[.48,.22,.19],[.75,.20,.15],[1,.08,.007]], .4),
  blade([[0,0,.012],[.18,.04,.18],[.41,.09,.22],[.70,.03,.13],[1,-.16,.006]], 2),
  blade([[0,0,.014],[.24,.21,.075],[.57,.31,.15],[.82,.31,.106],[1,.19,.008]], 4),
];
const vineBlade = blade([[0,0,.016],[.22,.04,.22],[.48,.12,.15],[.62,.13,.18],[1,.03,.006]], 1);

const air = new T.Color(0xa3c5cd);
const forest = [
  [0x547a50, 0x4d7e56, 0x3c684a, 0x789552, 0x5e8756, 0x416e58],
  [0x4b7466, 0x5b8170, 0x577e68, 0x779381, 0x6a8c7b, 0x527667],
  [0x668f97, 0x72969a, 0x7c9c9e, 0x829fa1, 0x77999a, 0x729698],
].map(colors => colors.map(c => new T.Color(c)));
const bark = [0x61564b, 0x657678, 0x79939d].map(c => new T.Color(c));
const moss = [0x537454, 0x628577, 0x769b9b].map(c => new T.Color(c));

// A crown is a fan of overlapping pinnate sprays. It is heavier at the roots
// of its shoots with long uneven tips, so separate tiers still read in profile.
function spray(k, rng, at, yaw, reach, depth) {
  const limbs = [6, 5, 4][depth], pairs = [4, 3, 3][depth];
  const colors = forest[depth];
  for (let j = 0; j < limbs; j++) {
    const a = yaw + (j / (limbs - 1) - .5) * 3.8 + (rng() - .5) * .44;
    const r = reach * (.72 + rng() * .45);
    const rise = (.19 + rng() * .19) * r, drop = (.18 + rng() * .22) * r;
    const sweep = (rng() - .5) * .65;
    const shoot = t => offset(at, a + sweep * t, r * t, Math.sin(Math.PI * t) * rise - t * t * drop);
    if (depth === 0) woody(k, [shoot(0), shoot(.36), shoot(.72), shoot(1)],
      [.17, .12, .074, .026], moss[depth], 5, .06, 'wood', 1);
    for (let l = 0; l < pairs; l++) {
      for (const side of [-1, 1]) {
        const t = .20 + (l + (side === 1 ? .38 : 0)) * .76 / pairs;
        const length = r * (.41 + Math.sin(t * Math.PI) * .22) * (.86 + rng() * .35);
        const width = length * (.88 + rng() * .41);
        const shape = blades[(j + l + (side === 1 ? 1 : 0)) % blades.length];
        const turn = a + sweep * t + side * (1.06 - .45 * t + rng() * .33);
        const base = colors[(j + l + Math.floor(rng() * 3)) % colors.length];
        k.mesh(shape, ...shoot(t), width, length, length, (rng() - .41) * .55, turn, 0, base, 'leaf');
      }
    }
    k.mesh(blades[j % 3], ...shoot(.88), r * .42, r * .49, r * .49,
      .22, a + sweep, 0, colors[j % colors.length], 'leaf');
  }
}

function hanging(k, rng, at, length, n, width, colors, turn, vineColor) {
  const phase = rng() * tau;
  const point = t => [at[0] + Math.sin(phase + t * 4.3) * t * length * .105,
    at[1] - t * length, at[2] + Math.cos(phase + t * 6.2) * t * length * .105];
  woody(k, [point(0), point(.25), point(.5), point(.75), point(1)],
    [width * .20, width * .155, width * .12, width * .08, width * .04], vineColor, 5, 0, 'leaf');
  for (let j = 0; j < n; j++) {
    const t = (j + .24) / n, scale = width * (1.13 - .48 * t) * (.86 + rng() * .28);
    const a = turn + (j % 2 ? .91 : -.91) + (rng() - .5) * .35;
    k.mesh(vineBlade, ...point(t), scale * 1.53, scale, scale * 1.24, .52 + .26 * rng(), a, 0,
      colors[j % colors.length], 'leaf');
  }
}

function emergent(k, rng, [x, z, height, width, depth, turn]) {
  const foot = [x, -24, z], elbow = offset([x, -5, z], turn + 2.2, width * .24);
  const fork = offset([x, .52 * height, z], turn + 1.5, width * .20);
  const leader = offset([x, height, z], turn, width * .22);
  // The trunks nearest the platform grade into pale bark below the cloud line.
  const rootColor = bark[depth].clone().lerp(air, .39);
  const radius = width * .18;
  woody(k, [foot, lerp(foot, elbow, .45), elbow, fork, leader],
    [radius * 2.25, radius * 1.9, radius * 1.36, radius * .88, radius * .19], bark[depth], depth === 0 ? 16 : 10, .20);
  if (depth === 0) {
    // Flying buttress roots join high on the trunk and descend below the deck.
    for (let j = 0; j < 3; j++) {
      const a = turn + j * tau / 3;
      woody(k, [lerp(elbow, fork, .28), offset(elbow, a, radius * .95, -1.5),
        offset(elbow, a, radius * 2.2, -7), offset(foot, a, radius * 4.1, -1)],
      [radius * .46, radius * .46, radius * .59, radius * .68], rootColor, 8, .16);
    }
  }
  const limbs = [5,4,3][depth];
  spray(k, rng, leader, turn + 2.2, width * .42, depth);
  for (let j = 0; j < limbs; j++) {
    const a = j * goldenAngle + turn + rng() * .40;
    const stem = lerp(fork, leader, .08 + .71 * j / limbs);
    const reach = (.59 + rng() * .29) * width;
    const shoulder = offset(stem, a - .24, reach * .39, 1.03 + .76 * rng());
    const crotch = offset(stem, a + .04, reach * .74, 2.09 + .81 * rng());
    const tip = offset(stem, a + .20, reach, 2.72 + 1.23 * rng());
    woody(k, [stem, shoulder, crotch, tip],
      [radius * .55, radius * .43, radius * .26, radius * .09], bark[depth], depth === 0 ? 10 : 7);
    const b = a + (j % 2 ? -1 : 1) * (1.0 + rng() * .33);
    const second = offset(crotch, b, width * .34, .53 + rng() * 1.72);
    woody(k, [shoulder, crotch, second], [radius * .24, radius * .17, radius * .059], bark[depth], 7);
    spray(k, rng, tip, a, width * (.29 + rng() * .10), depth);
    spray(k, rng, second, b, width * (.27 + rng() * .09), depth);
    if (depth === 0 && j < 4) {
      const drape = offset(tip, a, width * .11, -.08);
      hanging(k, rng, drape, height * (.24 + .21 * rng()), 10 + j % 3,
        .54 + rng() * .31, forest[depth], a, moss[depth]);
      if (j === 1 || j === 3) hanging(k, rng, crotch, height * .32, 8, .64, forest[depth], b, moss[depth]);
    }
  }
}

function cloudForest(k) {
  const rng = random(0x735bd);
  // Silhouettes intentionally step in height and depth, with several sky windows
  // between the braided old-growth trees. The far groves are nearly blue-grey.
  for (const tree of [
    [-92,-62,20,10,2,2.6], [-97,-39,26,12,2,3.2], [-89,-16,15,10,2,1.9],
    [-97,  8,17,12,2,4.1], [-94, 35,25,11,2,4.6], [-96,60,20,13,2,5.8],
    [-72,-44,14,10,1,3.4], [-68,-25,22,11,1,4.9], [-76,-8,14,9,1,.8],
    [-71,  9,18,12,1,1.4], [-75, 29,24,11,1,5.2], [-71,49,14,10,1,.7],
    [-56,-38,19,10,0,5.7], [-47,-19,13,8.4,0,3.9], [-51,2,26,11,0,1.4],
    [-47, 22,16,9,0,2.6], [-58, 40,21,10,0,5.2],
  ]) emergent(k, rng, tree);
}

const bridgeX = 49;
const spring = 2.8, crown = 12.48, openRadius = 7.67, archRatio = .98;
const mortar = 0xb1987c, honey = 0xc8ad89, carved = 0xd9bf97, shaded = 0xb69e80;
const ashlar = [0xc2a784,0xc7ad8c,0xc3a98a,0xcdb393,0xc9ae8a];

// Continuous extrados-to-spandrel masonry. The two faces and the curved soffit
// are independently shaded (hard arris), but meet at exactly the same edges.
function vault(k, z, steps) {
  const p = [], i = [];
  for (const face of [-1, 1, 0]) {
    const first = p.length / 3;
    for (let j = 0; j <= steps; j++) {
      const a = Math.PI * (j / steps - .5);
      const y = openRadius * Math.cos(a) * archRatio, u = openRadius * Math.sin(a);
      if (face) p.push(face * 1.53, y, u, face * 1.53, crown - spring, u);
      else p.push(-1.53, y, u, 1.53, y, u);
      if (j) {
        const n = first + j * 2;
        if (face === -1) i.push(n - 2, n, n - 1, n - 1, n, n + 1);
        else i.push(n - 2, n - 1, n, n - 1, n + 1, n);
      }
    }
  }
  const g = geometry(p, i);
  k.mesh(g, bridgeX, spring, z, 1, 1, 1, 0, 0, 0, honey, 'stone');
  g.dispose();
}

// Swept mouldings use a real stone cross-section (X depth, radial height).
// Each arris is independent, while the faces along the curve shade smoothly.
function arch(k, z, section, from, to, steps, color) {
  const p = [], i = [];
  for (let side = 0; side < section.length; side++) {
    const first = p.length / 3;
    const v = [section[side], section[(side + 1) % section.length]];
    for (let j = 0; j <= steps; j++) {
      const a = T.MathUtils.lerp(from, to, j / steps);
      for (const [x, r] of v) p.push(x, r * Math.cos(a) * archRatio, r * Math.sin(a));
      if (j) {
        const n = first + j * 2;
        i.push(n - 2, n, n - 1, n - 1, n, n + 1);
      }
    }
  }
  // End faces close the dressed wedges. The mortar ring runs under every joint.
  for (const [a, reverse] of [[from, false],[to, true]]) {
    const n = p.length / 3;
    for (const [x, r] of section) p.push(x, r * Math.cos(a) * archRatio, r * Math.sin(a));
    for (let j = 1; j < section.length - 1; j++) {
      if (reverse) i.push(n, n + j + 1, n + j);
      else i.push(n, n + j, n + j + 1);
    }
  }
  const g = geometry(p, i);
  k.mesh(g, bridgeX, spring, z, 1, 1, 1, 0, 0, 0, color, 'stone');
  g.dispose();
}

function arcade(k, z, bay) {
  const lo = -Math.PI / 2, hi = Math.PI / 2;
  vault(k, z, 30);
  arch(k, z, [[-1.77,7.58],[-1.77,8.96],[1.77,8.96],[1.77,7.58]], lo, hi, 30, mortar);
  // Rolled inner bead and projecting eyebrow, both continuous over the joints.
  arch(k, z, [[-1.72,7.55],[-1.98,7.66],[-2.00,7.80],[-1.78,7.94],[-1.71,7.94]], lo, hi, 30, carved);
  arch(k, z, [[-1.46,8.77],[-1.91,8.84],[-1.96,9.04],[-1.69,9.18],[-1.46,9.18]], lo, hi, 30, carved);
  for (let j = 0; j < 15; j++) {
    const a = lo + j * Math.PI / 15, b = a + Math.PI / 15;
    // Constant angular seam, not separate rotated blocks. Its backing is opaque.
    const key = j === 7, front = key ? -2.08 : -1.91;
    arch(k, z, [[-1.73,7.83],[front + .07,7.89],[front,7.97],[front,8.72],
      [front + .08,8.84],[-1.73,8.90]], a + .003, b - .003, 4,
    key ? carved : ashlar[(j * 3 + bay * 2) % ashlar.length]);
    if (key) k.box(bridgeX - 1.93, 11.08, z, .40, .56, .55, carved, 'stone');
  }
}

// Shell cartouches mark the spandrels. Broad ribs are cut into the relief
// itself, avoiding a decal, tiny relief overlays or glass-like highlights.
function shell(k, z) {
  const p = [], i = [], span = 24, radii = [.044, .31, .58, .82, 1];
  for (let j = 0; j < radii.length; j++) for (let l = 0; l <= span; l++) {
    const a = 2.3 * (l / span - .5), r = radii[j];
    const flute = .5 + .5 * Math.cos(l * Math.PI * .5), cap = 1 - .068 * flute;
    const lift = Math.sin(Math.PI * r) * (.17 + .10 * flute) * Math.sin(Math.PI * l / span) ** .4;
    p.push(-.09 - lift, r * cap * Math.cos(a) * 1.34, r * cap * Math.sin(a) * 1.14);
    if (j && l) {
      const n = p.length / 3 - 1, stride = span + 1;
      i.push(n - stride - 1, n - stride, n - 1, n - stride, n, n - 1);
    }
  }
  const g = geometry(p, i);
  k.mesh(g, bridgeX - 1.88, 9.90, z, 1, 1, 1, 0, 0, 0, carved, 'stone');
  g.dispose();
  k.box(bridgeX - 1.90, 9.71, z, .55, .24, .68, shaded, 'stone');
  k.box(bridgeX - 1.98, 9.82, z, .57, .18, .91, carved, 'stone');
}

function pier(k, z, end) {
  const w = end ? 3.88 : 3.36;
  k.box(bridgeX, -17.5, z, 4.12, 24, w + 1.16, shaded, 'stone');
  k.box(bridgeX, -1.9, z, 3.76, 9.1, w + .24, honey, 'stone');
  k.box(bridgeX, 7.49, z, 3.31, 10.11, w, honey, 'stone');
  // Wide bevel steps give the pier a real impost, not a skinny floating cap.
  for (const [y,h,d,a,color] of [[-4.23,.59,4.4,w+.8,shaded],[-3.76,.42,4.18,w+.58,carved],
    [1.94,.34,4.01,w+.54,shaded],[2.20,.21,4.25,w+.64,carved],[2.53,.45,4.49,w+.77,honey],
    [2.82,.17,4.53,w+.81,carved]]) k.box(bridgeX,y,z,d,h,a,color,'stone');
  for (const [y,h,d] of [[-2.52,.9,1.52],[-1.88,.43,1.30],[-.04,3.28,.88],[1.58,.40,1.25]]) {
    k.box(bridgeX - 1.88,y,z,.46,h,d,y > -2 ? carved : shaded,'stone');
  }
  // Ashlar quoins overlap the structural face. The broad low-contrast joints
  // remain readable at a distance without turning into dark razor stripes.
  for (let j = 0; j < 6; j++) for (const s of [-1, 1]) {
    k.box(bridgeX - 1.64, 3.49 + j * 1.03, z + s * (.83 + (j % 2) * .13),
      .22, .97, .97 - (j % 2) * .23, ashlar[(j + (s + 1)) % ashlar.length], 'stone');
  }
  k.box(bridgeX - 1.61, 10.59, z, .54, 1.89, 2.50, shaded, 'stone');
  shell(k, z);
}

function aqueduct(k) {
  const rng = random(0x0c1ad), length = 130;
  for (let j = -3; j <= 3; j++) arcade(k, j * 18, j + 3);
  for (let j = 0; j <= 7; j++) pier(k, -63 + j * 18, !j || j === 7);
  // Cornice, parapets and a recessed trough. The slow water reads as matte
  // blue-green from above without a bright moving specular streak.
  for (const [y,h,w,color] of [[12.54,.26,3.36,shaded],[12.76,.27,3.85,carved],
    [13.01,.29,4.15,honey],[13.22,.21,4.49,carved],[13.57,.55,3.57,honey]]) {
    k.box(bridgeX,y,0,w,h,length,color,'stone');
  }
  for (const side of [-1, 1]) {
    k.box(bridgeX + side * 1.58,14.04,0,.52,.55,length,shaded,'stone');
    k.box(bridgeX + side * 1.58,14.36,0,.69,.21,length,carved,'stone');
  }
  k.box(bridgeX, 13.90, 0, 2.72, .16, length - .5, 0x60887f, 'stone');
  const ivyColors = [0x657747,0x71835b,0x57744e,0x85925f,0x608365];
  for (const [z, length, count] of [[-47,4.7,3],[-26,7.2,5],[-9,3.1,3],[11,6.9,5],[26,4.7,4],[47,6.1,4]]) {
    const root = [bridgeX - 1.82, 14.12, z];
    spray(k, rng, root, -Math.PI / 2, 1.1, 1);
    for (let j = 0; j < count; j++) {
      const p = [bridgeX - 2.29 - .26 * rng(), 13.95 - .26 * rng(), z + (j - count / 2) * .61];
      const len = length * (.65 + rng() * .39);
      woody(k, [root, lerp(root,p,.48), p], [.15,.13,.095], ivyColors[2], 5, 0, 'leaf');
      hanging(k, rng, p, len, Math.ceil(len * 2.3), .49 + rng() * .16, ivyColors, -Math.PI / 2, ivyColors[2]);
    }
  }
}

export function skyline(k, atlas) {
  // Use opaque geometry here; the atlas is reserved for near-field collections.
  cloudForest(k);
  aqueduct(k);
}
