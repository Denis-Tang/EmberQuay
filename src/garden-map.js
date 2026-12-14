import * as T from 'three';
import { frontage } from './facades.js';
import { signPainter } from './cyber-props.js';
import { collisionWorld, random, worldKit } from './world-kit.js';
import { eyeHeight } from './player-collision.js';
import { wallArt } from './wall-art.js';

const TAU = 2 * Math.PI, half = Math.PI / 2;
const canopyBase = 6.4;
const ivory = 0xf1eee0, teal = 0x087e79, ink = 0x24475a, gold = 0xeaa443;
const leaves = [0x146451, 0x278556, 0x7eb73c, 0x309966, 0x195a4c, 0x9ccc55];
const corals = [0xe82861, 0xff4c63, 0xff7971, 0xffab80];
const sunset = [0xeb591d, 0xff802e, 0xffae27, 0xffdc57];

// Single-source-of-truth spatial layout ([x, z, w, d, h]).
// Every collider and visible architectural body shares the exact same footprint.
const bounds = { minX: -26, maxX: 26, minZ: -26, maxZ: 26 };
const centerCore = [0, 0, 5.2, 5.2, 2.8];
const domePiers = [[-7.8, -7.8], [7.8, -7.8], [-7.8, 7.8], [7.8, 7.8]].map(([x, z]) => [x, z, .72, .72, canopyBase]);

// Four staggered pinwheel glasshouses (main conservatory + outer gallery wing)
// leaving walk-through breezeways and breaking cross-map sniper corridors.
const pavilions = [
  { box: [-12.2, 11.6, 8.2, 5.8, 4.9], id: '01', title: 'ORCHIDS', main: true },
  { box: [-17.8, 19.8, 5.6, 3.4, 3.9], id: '01-w', title: 'ORCHIDS', main: false },
  { box: [-11.6, -12.2, 5.8, 8.2, 5.2], id: '02', title: 'FERNS', main: true },
  { box: [-19.8, -17.8, 3.4, 5.6, 4.0], id: '02-w', title: 'FERNS', main: false },
  { box: [12.2, -11.6, 8.2, 5.8, 5.0], id: '04', title: 'PALMS', main: true },
  { box: [17.8, -19.8, 5.6, 3.4, 3.9], id: '04-w', title: 'PALMS', main: false },
  { box: [11.6, 12.2, 5.8, 8.2, 4.7], id: '03', title: 'CITRUS', main: true },
  { box: [19.8, 17.8, 3.4, 5.6, 4.0], id: '03-w', title: 'CITRUS', main: false },
];

// Two dual-approach botanical viewing terraces (0 -> 0.74 -> 1.48) with clean drop-offs.
const terraces = [
  { box: [-16.2, .4, 3.8, 4.8, 1.48], upper: true },
  { box: [-16.2, 3.7, 3.2, 1.8, .74], upper: false },
  { box: [-16.2, -2.9, 3.2, 1.8, .74], upper: false },
  { box: [16.2, -.4, 3.8, 4.8, 1.48], upper: true },
  { box: [16.2, -3.7, 3.2, 1.8, .74], upper: false },
  { box: [16.2, 2.9, 3.2, 1.8, .74], upper: false },
];

// Solid botanical trellis screens breaking outer perimeter tracks and shielding spawns.
const screens = [
  [-5.2, 20.2, 5.0, 2.4, 2.85], [5.2, -20.2, 5.0, 2.4, 2.85],
  [-21.2, 5.6, 2.6, 4.8, 2.75], [21.2, -5.6, 2.6, 4.8, 2.75],
  [8.6, 21.8, 2.4, 3.6, 2.55], [-8.6, -21.8, 2.4, 3.6, 2.55],
  [-21.8, -8.6, 3.6, 2.4, 2.55], [21.8, 8.6, 3.6, 2.4, 2.55],
  [4.8, 9.8, 3.6, 2.2, 2.45], [-4.8, -9.8, 3.6, 2.2, 2.45],
  [-9.8, 4.8, 2.2, 3.6, 2.45], [9.8, -4.8, 2.2, 3.6, 2.45],
];

// Jumpable low plinth planters (0.78) and crouch-cover stone flowerbeds (1.22..1.24).
const planters = [
  [-3.8, 5.4, 2.6, 1.8, .78], [3.8, -5.4, 2.6, 1.8, .78],
  [5.4, 3.8, 1.8, 2.6, .78], [-5.4, -3.8, 1.8, 2.6, .78],
  [-11.8, 22.4, 3.4, 1.8, 1.24], [11.8, -22.4, 3.4, 1.8, 1.24],
  [-22.4, -11.8, 1.8, 3.4, 1.24], [22.4, 11.8, 1.8, 3.4, 1.24],
  [4.4, 17.8, 3.4, 2.0, 1.22], [-4.4, -17.8, 3.4, 2.0, 1.22],
];

export const defaultSpawn = { x: 1.6, z: 22.6, yaw: 0 };
const spawns = [
  defaultSpawn,
  { x: -1.6, z: -22.6, yaw: Math.PI },
  { x: -8.6, z: 23.2, yaw: -half },
  { x: 8.6, z: -23.2, yaw: half },
  { x: 13.6, z: 23.2, yaw: -1.45 },
  { x: -13.6, z: -23.2, yaw: 1.69 },
  { x: -23.2, z: 18.4, yaw: 0 },
  { x: 23.2, z: -18.4, yaw: Math.PI },
  { x: 23.6, z: 22.8, yaw: half },
  { x: -23.6, z: -22.8, yaw: -half },
  { x: -23.2, z: 11.2, yaw: .05 },
  { x: 23.2, z: -11.2, yaw: Math.PI + .05 },
  { x: -23.4, z: -1.4, yaw: Math.PI },
  { x: 23.4, z: 1.4, yaw: 0 },
  { x: -18.4, z: 16.0, yaw: -half },
  { x: 18.4, z: -16.0, yaw: half },
];

export const shots = {
  vista: { x: .4, z: 21.8, y: 2.15, yaw: .02, pitch: .14, fov: 65 },
  facade: { x: -10.5, z: -5.8, y: 2.1, yaw: 2.40, pitch: .02, fov: 65 },
  lane: { x: 1.6, z: 16.5, y: 1.626, yaw: 0, pitch: .08 },
  // Also anchors visual-staging at eye height, framing actors against the NE Palms pavilion.
  quay: { x: 11.6, z: 4.6, y: 8.4, yaw: 0, pitch: -.28, fov: 64 },
};

// Long center crease and a swept tip for arching foliage and flower petals.
function blade(profile) {
  const p = [], faces = [];
  for (const [z, y, width] of profile) {
    for (const i of [-1, 0, 1]) p.push(i * width, y + (i ? 0 : width * .36), z);
    const n = p.length / 3 - 3;
    if (n) for (const a of [n - 3, n - 2]) faces.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}
const frond = blade([[0, 0, .025], [.24, .57, .16], [.63, .78, .19], [1, .41, .008]]);
const petal = blade([[0, 0, .045], [.25, .17, .21], [.54, .46, .29], [.83, .62, .20], [1, .94, .012]]);

function rosette(k, rng, x, y, z, scale, count = 8, ceiling = Infinity) {
  const offset = rng() * TAU;
  for (let j = 0; j < count; j++) {
    const size = scale * (.62 + rng() * .44);
    k.mesh(frond, x, y, z, size, Math.min(ceiling, size * (.58 + rng() * .8)), size, 0, offset + j * 2.4, 0,
      leaves[Math.floor(rng() * leaves.length)], 'leaf');
  }
}

function bloom(k, x, y, z, size, colors) {
  for (const [n, width, height, offset] of [[10, 1, .34, 0], [8, .81, .81, .3], [6, .48, 1.03, .5]]) {
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n + offset;
      k.mesh(petal, x, y, z, size * width, size * height * (1 + .13 * Math.cos(3 * a)), size * width,
        0, a, 0, colors[(i % 2) + (offset ? 2 : 0)], 'leaf');
    }
  }
  k.sphere(x, y + size * .42, z, size * .33, size * .45, size * .33, 0xffbf30, 'leaf');
}

function ring(k, x, y, z, radius, thickness, color, steps = 32) {
  for (let i = 0; i < steps; i++) {
    const a = (i + .5) * TAU / steps;
    k.box(x + Math.sin(a) * radius, y, z + Math.cos(a) * radius,
      2 * radius * Math.tan(Math.PI / steps), thickness, thickness, color, 'metal', a);
  }
}

function dome(k, x, y, z, radius, height) {
  const point = (a, t) => [x + Math.sin(a) * radius * Math.cos(t), y + height * Math.sin(t), z + Math.cos(a) * radius * Math.cos(t)];
  const ribs = 16, levels = 8;
  for (let i = 0; i < ribs; i++) {
    const a = TAU * i / ribs;
    for (let j = 0; j < levels; j++) {
      const t = j * .17;
      k.rod(...point(a, t), ...point(a, t + .17), i % 2 ? .066 : .15, ivory, 'metal', 8);
    }
  }
  for (const j of [0, 3, 6, 8]) {
    ring(k, x, y + height * Math.sin(.17 * j), z,
      radius * Math.cos(.17 * j), j === 0 ? .42 : j === 8 ? .30 : .072, j === 8 ? gold : ivory);
  }
  const panels = new T.SphereGeometry(1, 32, 8, 0, TAU, Math.PI / 2 - 1.36, 1.36);
  k.mesh(panels, x, y, z, radius, height, radius, 0, 0, 0, 0x83e9f4, 'water');
  panels.dispose();
}

function faces(k, [x, z, w, d, h], draw) {
  for (const angle of [0, Math.PI, half, -half]) {
    const side = Math.abs(angle) === half;
    const len = side ? d : w, r = (side ? w : d) * .5;
    draw(frontage(k, x + Math.sin(angle) * r, z + Math.cos(angle) * r, angle), len, h, side);
  }
}

function rotunda(k, rng) {
  const [x, z, w, d, h] = centerCore;
  // Solid conservatory core blocks cross-map sightlines while the giant lotus
  // blooms above it under the open glass dome.
  k.box(x, h * .5, z, w, h, d, 0x245a65, 'glass');
  k.box(x, .42, z, w + .02, .84, d + .02, ivory, 'stone');
  k.box(x, .92, z, w + .06, .10, d + .06, gold, 'metal');
  k.box(x, h - .21, z, w + .05, .44, d + .05, ivory, 'stone');
  k.box(x, h - .05, z, w + .07, .08, d + .07, teal, 'metal');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * (w * .5 - .12), (h - .42) * .5, z + sz * (d * .5 - .12), .28, h - .42, .28, ivory, 'metal');
  }
  faces(k, centerCore, (f, len) => {
    for (let u = -len * .3; u <= len * .31; u += len * .3) {
      f.box(u, (h + .54) * .5, .006, .10, h - 1.40, .032, ivory, 'metal');
    }
  });
  // Giant glowing lotus mounted cleanly above the plinth top (y >= 2.8).
  const baseY = h;
  k.box(x, baseY + .022, z, w - .4, .024, d - .4, 0x204934, 'leaf');
  k.cyl(0, baseY + 1.15, 0, .34, .60, 2.3, 0x297452, 'leaf');
  for (let i = 0; i < 9; i++) {
    const a = i * TAU / 9;
    k.rod(Math.sin(a) * .30, baseY + .25, Math.cos(a) * .30, Math.sin(a) * 1.48, baseY + 2.55, Math.cos(a) * 1.48, .15, 0x5a913b, 'leaf');
    k.mesh(frond, 0, baseY + .7 + i * .16, 0, 3.1, 2.6, 3.2, 0, a, 0, leaves[i % 6], 'leaf');
  }
  bloom(k, 0, baseY + 2.45, 0, 4.35, corals);
  ring(k, 0, baseY + 3.25, 0, 3.1, .06, gold, 36);
  for (let j = 0; j < 12; j++) {
    const a = TAU * j / 12, sx = Math.sin(a), sz = Math.cos(a);
    const high = baseY + 6.45 + .8 * Math.sin(j * 2.1);
    k.rod(sx * .65, baseY + 4.1, sz * .65, sx * 1.35, high, sz * 1.35, .05, 0xffc74b, 'leaf');
    k.sphere(sx * 1.35, high, sz * 1.35, .16, .29, .16, 0xffde51, 'leaf');
    const low = baseY + 2.1 + .35 * Math.cos(4 * a);
    k.rod(sx * 3.1, baseY + 3.25, sz * 3.1, sx * 3.35, low, sz * 3.35, .026, 0xf8dfa1, 'leaf');
    k.cyl(sx * 3.35, low, sz * 3.35, .09, .17, .25, 0xffac26, 'leaf', 8);
  }
  for (let j = 0; j < 16; j++) {
    const a = TAU * j / 16;
    rosette(k, rng, 1.9 * Math.sin(a), baseY + .02, 1.9 * Math.cos(a), .62, 6, .7);
  }
  // Open glass dome spanning the four conservatory piers.
  dome(k, 0, canopyBase, 0, Math.hypot(7.8, 7.8), 13.2 - canopyBase);
  ring(k, 0, 10.6, 0, 3.2, .085, gold);
  for (let j = 0; j < 10; j++) {
    const a = TAU * j / 10, sx = 3.2 * Math.sin(a), sz = 3.2 * Math.cos(a);
    k.rod(sx, 10.6, sz, sx * .68, 12.9, sz * .68, .024, ink);
    k.sphere(sx, 10.3, sz, .12, .32, .12, gold, 'metal', 0);
  }
}

function domePier(k, [x, z, w, d, h]) {
  // Square fluted pier matches its collider footprint so solidOnly stays 0%.
  k.box(x, h * .5, z, w, h, d, ivory, 'metal');
  k.box(x, .35, z, w + .02, .70, d + .02, ink, 'metal');
  k.box(x, 1.15, z, w + .02, .16, d + .02, gold, 'metal');
  k.box(x, h - .27, z, w + .18, .56, d + .18, ivory, 'metal');
  k.box(x, h - .62, z, w + .08, .12, d + .08, gold, 'metal');
}

function pavilion(k, rng, signs, { box, id, title, main }) {
  const [x, z, w, d, h] = box;
  const west = x < 0, accent = west ? teal : gold, tint = west ? '#94ffdf' : '#ffd88c';
  // Flush architectural skin at body/eye height; overhangs sit strictly above y = 3.2.
  k.box(x, h * .5, z, w, h, d, 0x245a65, 'glass');
  k.box(x, .42, z, w + .016, .84, d + .016, ivory, 'stone');
  k.box(x, .92, z, w + .024, .09, d + .024, accent, 'metal');
  k.box(x, h - .56, z, w + .06, .16, d + .06, ink, 'metal');
  k.box(x, h - .25, z, w + .24, .52, d + .24, ivory, 'metal');
  k.box(x, h - .11, z, w + .28, .07, d + .28, accent, 'metal');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = x + sx * (w * .5 - .12), cz = z + sz * (d * .5 - .12);
    k.box(cx, (h - .54) * .5, cz, .28, h - .54, .28, ivory, 'metal');
    k.box(cx, 1.32, cz, .30, .24, .30, accent, 'metal');
  }
  faces(k, box, (f, len) => {
    const cols = Math.max(2, Math.round(len / 1.65));
    const m0 = .97, m1 = h - .64;
    for (let i = 1; i < cols; i++) {
      const u = (i / cols - .5) * (len - .4);
      f.box(u, (m0 + m1) * .5, .006, .10, m1 - m0, .032, ivory, 'metal');
    }
    // High-mounted conservatory identification bands (strictly above eye height).
    if (main && len >= 5.5) {
      const sw = Math.min(3.5, len - 1.2);
      f.box(0, 2.52, .014, sw + .08, 1.02, .048, ink, 'metal');
      f.box(0, 2.00, .022, sw + .08, .06, .048, accent, 'metal');
      signs?.put(f, 0, 2.52, .046, sw, .94, id + '  /  ' + title, 'SKY BLOOM    •    CONSERVATORY', tint,
        { panel: west ? '#134343' : '#60442d' });
    }
  });
  // Rooftop botanical silhouette (strictly above y = h >= 3.9).
  const crown = main ? 14 : 8;
  for (let i = 0; i < crown; i++) {
    const a = TAU * i / crown;
    rosette(k, rng, x + Math.sin(a) * w * .38, h + .01, z + Math.cos(a) * d * .38, .92, 6);
  }
  if (main) {
    const r = Math.min(w, d) * .32;
    k.cyl(x, h + .42, z, r * .92, r, .84, 0x59a8a2, 'glass', 20);
    dome(k, x, h + .84, z, r * 1.04, r * .88);
    bloom(k, x, h + .86, z, r * .68, west ? corals : sunset);
  }
}

function terrace(k, { box, upper }) {
  const [x, z, w, d, h] = box;
  const accent = x < 0 ? teal : gold;
  k.box(x, h * .5, z, w, h, d, ivory, 'stone');
  k.box(x, .14, z, w + .016, .28, d + .016, ink, 'metal');
  k.box(x, h - .09, z, w + .03, .12, d + .03, accent, 'metal');
  // Slatted conservatory viewing deck clearly reads as a climbable tactical terrace.
  k.box(x, h + .001, z, w - .12, .018, d - .12, upper ? 0x6f8d88 : 0x8ea69f, 'pave');
  const slats = Math.max(4, Math.floor(d / .48));
  for (let i = 0; i < slats; i++) {
    const sz = z + ((i + .5) / slats - .5) * (d - .22);
    k.box(x, h + .014, sz, w - .24, .008, .05, ink, 'metal');
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * (w * .5 - .09), (h - .15) * .5, z + sz * (d * .5 - .09), .22, h - .15, .22, ink, 'metal');
  }
  if (upper) {
    faces(k, box, (f, len) => {
      f.box(0, h * .52, .003, len - .5, h * .42, .020, 0x2c646d, 'glass');
    });
  }
}

function trellisScreen(k, rng, box) {
  const [x, z, w, d, h] = box;
  const west = x < 0, accent = west ? teal : gold;
  k.box(x, h * .5, z, w, h, d, 0x2a6169, 'glass');
  k.box(x, .42, z, w + .016, .84, d + .016, ivory, 'stone');
  k.box(x, .90, z, w + .024, .08, d + .024, accent, 'metal');
  k.box(x, h - .13, z, w + .03, .28, d + .03, ivory, 'stone');
  k.box(x, h + .019, z, w - .26, .016, d - .26, 0x204934, 'leaf');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * (w * .5 - .10), (h - .27) * .5, z + sz * (d * .5 - .10), .24, h - .27, .24, ivory, 'metal');
  }
  faces(k, box, (f, len) => {
    const bays = Math.max(2, Math.round(len / 1.3));
    const m0 = .94, m1 = h - .27;
    for (let i = 1; i < bays; i++) {
      f.box((i / bays - .5) * (len - .3), (m0 + m1) * .5, .004, .08, m1 - m0, .024, ivory, 'metal');
    }
  });
  // Lush botanical crest sits strictly above y = h (>= 2.45), clear of all sightlines.
  const nx = Math.max(2, Math.round(w / 1.4)), nz = Math.max(2, Math.round(d / 1.4));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const bx = x + (i / (nx - 1) - .5) * Math.max(.4, w - .9);
    const bz = z + (j / (nz - 1) - .5) * Math.max(.4, d - .9);
    rosette(k, rng, bx, h + .02, bz, .46 + rng() * .16, 6, .62);
    if ((i + j) % 2 === 0) bloom(k, bx, h + .24, bz, .32 + rng() * .10, west ? corals : sunset);
  }
}

function gardenBed(k, rng, [x, z, w, d, h]) {
  const accent = x < 0 ? teal : gold;
  k.box(x, h * .50, z, w, h, d, ivory, 'stone');
  k.box(x, .11, z, w + .016, .22, d + .016, ink, 'metal');
  k.box(x, h - .13, z, w + .026, .075, d + .026, accent, 'metal');
  k.box(x, h + .011, z, w - .3, .018, d - .3, 0x204934, 'leaf');
  // Keep every plant inside the planter rim and strictly below the lowest eye
  // plane that can see over the rim (crouch for low jumpable beds, stand for mid beds).
  const clearance = eyeHeight(h < eyeHeight(1) ? 1 : 0) - h - .03;
  const nx = Math.max(2, Math.ceil(w * .85)), nz = Math.max(2, Math.ceil(d * .85));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const bx = x + (i / (nx - 1) - .5) * Math.max(.4, w - 1.0);
    const bz = z + (j / (nz - 1) - .5) * Math.max(.4, d - 1.0);
    rosette(k, rng, bx, h + .015, bz, .32 + rng() * .12, 6, clearance);
    if (rng() < .32) bloom(k, bx, h + clearance * .18, bz, clearance * (.45 + rng() * .18), x > 0 ? sunset : corals);
  }
}

function floor(k, rng) {
  k.box(0, -.48, 0, 53.6, .92, 53.6, ink, 'pave');
  const finish = [0xcacfc5, 0xd1d4c7, 0xcbd1c9, 0xd4d7cc];
  for (let i = -13; i < 13; i++) for (let j = -13; j < 13; j++) {
    const x = i * 2 + 1, z = j * 2 + 1;
    const band = Math.abs(x) === 7 || Math.abs(z) === 7;
    k.box(x, -.022, z, 1.979, .044, 1.979, band ? 0x7da59d : finish[Math.floor(rng() * 4)], 'pave');
  }
  for (const side of [-1, 1]) {
    for (const x of [-4.2, 4.2]) {
      const route = x < 0 ? teal : gold;
      k.box(x, .005, side * 16.5, .18, .01, 17, route, 'pave');
      k.box(x + .22, .005, side * 16.5, .04, .01, 17, route, 'pave');
    }
    if (side > 0) {
      for (const radius of [4.1, 4.5, 8.2]) ring(k, 0, .008, 0, radius, .036, radius === 4.1 ? gold : teal, 56);
    }
    // Perimeter conservatory balustrade sits cleanly outside the +-26 playable deck.
    k.box(0, .26, side * 26.25, 53, .52, .50, ivory, 'metal');
    k.box(side * 26.25, .26, 0, .50, .52, 51.96, ivory, 'metal');
    for (const y of [.80, 1.09]) {
      k.box(0, y, side * 26.25, 53, .08, .12, ink, 'metal');
      k.box(side * 26.25, y, 0, .12, .08, 52.34, ink, 'metal');
    }
    for (let i = -25.5; i <= 25.5; i += 3) {
      k.box(i, .74, side * 26.25, .10, .82, .15, ink, 'metal');
      k.box(side * 26.25, .74, i, .15, .82, .10, ink, 'metal');
    }
  }
}

function skyline(k, rng) {
  for (let j = 0; j < 22; j++) {
    const a = TAU * (j + rng() * .65) / 22, r = 44 + rng() * 32;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 5 + rng() * 22, s = 1.9 + rng() * 3.8;
    k.cyl(x, h / 2 - 16, z, s * .86, s * .38, h + 32, 0x85afbc, 'metal', 12);
    for (let t = h; t > -7; t -= 4.2) {
      k.cyl(x, t, z, s * 1.18, s, .67, 0xe4f5f3, 'metal', 14);
      k.cyl(x, t - .79, z, s * .98, s * .95, .96, 0x487a89, 'metal', 14);
    }
    k.cyl(x, h + .56, z, s * .84, s * .9, .72, 0x6da26e, 'metal', 14);
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.4;
      k.sphere(x + s * .57 * Math.cos(angle), h + 1, z + s * .57 * Math.sin(angle),
        s * .4, 1 + rng() * 2.4, s * .4, 0x559375, 'metal', 0);
    }
    k.rod(x, h, z, x, h + 6, z, .105, ivory);
  }
}

export function createMap(scene, options) {
  const k = worldKit(scene, options);
  k.world.name = 'Sky Bloom / conservatory';
  const rng = random(4319);
  const signs = options?.batchGeometry !== false && typeof document !== 'undefined'
    ? signPainter(k.world, k.paintTexture) : null;
  // Keep the server collision layout independent of decorative random draws.
  const art = (id, fn) => { if (options?.batchGeometry !== false) k.withArt('garden/' + id, fn); };
  const solid = (x, z, w, d, h) => k.block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h);

  art('deck', () => floor(k, rng));
  art('skyline', () => skyline(k, rng));
  for (const s of [-1, 1]) {
    solid(0, s * 26.25, 53, .5, 1.12);
    solid(s * 26.25, 0, .5, 53, 1.12);
  }

  solid(...centerCore);
  art('landmark/rotunda', () => rotunda(k, rng));

  domePiers.forEach((p, i) => {
    solid(...p);
    art('pier/' + i, () => domePier(k, p));
  });

  pavilions.forEach(item => {
    solid(...item.box);
    art('house/' + item.id, () => pavilion(k, rng, signs, item));
  });

  terraces.forEach((item, i) => {
    solid(...item.box);
    art('terrace/' + i, () => terrace(k, item));
  });

  screens.forEach((box, i) => {
    solid(...box);
    art('screen/' + i, () => trellisScreen(k, rng, box));
  });

  planters.forEach((box, i) => {
    solid(...box);
    art('bed/' + i, () => gardenBed(k, rng, box));
  });

  let wallStat = null;
  if (options?.batchGeometry !== false) {
    const wa = wallArt(k, 'Sky Bloom');
    const framed = (url, x, y, z, yaw, w, h, border = gold) => {
      const f = frontage(k, x, z, yaw);
      f.box(0, y, 0, w + .09, h + .09, .026, border, 'metal');
      wa.poster(url, f.px(0, .021), y, f.pz(0, .021), yaw, w, h, { roughness: .62 });
    };
    art('wall-art', () => {
      // Art Nouveau exhibition posters on all four faces of the central lotus conservatory
      framed('/art/garden/poster-bloom.jpg', 0, 1.66, 2.625, 0, 1.20, 1.60);
      framed('/art/garden/poster-bloom.jpg', 0, 1.66, -2.625, Math.PI, 1.20, 1.60);
      framed('/art/garden/poster-bloom.jpg', 2.625, 1.66, 0, half, 1.20, 1.60);
      framed('/art/garden/poster-bloom.jpg', -2.625, 1.66, 0, -half, 1.20, 1.60);
      // Gilded emerald botanical conservatory signboards on inner courtyard screens
      framed('/art/garden/sign-orchids.jpg', 4.8, 1.64, 10.925, 0, 2.24, 1.26);
      framed('/art/garden/sign-orchids.jpg', -4.8, 1.64, -10.925, Math.PI, 2.24, 1.26);
      // Botanical hummingbird & lotus spray murals on outer screens and viewing terraces
      wa.decal('/art/garden/graffiti-flora.png', -5.2, 1.68, 21.425, 0, 2.36, 1.80, { opacity: .95 });
      wa.decal('/art/garden/graffiti-flora.png', -5.2, 1.68, 18.975, Math.PI, 2.36, 1.80, { opacity: .95 });
      wa.decal('/art/garden/graffiti-flora.png', 5.2, 1.68, -21.425, Math.PI, 2.36, 1.80, { opacity: .95 });
      wa.decal('/art/garden/graffiti-flora.png', -14.275, .78, .4, half, 1.52, 1.16, { opacity: .95 });
      wa.decal('/art/garden/graffiti-flora.png', 14.275, .78, -.4, -half, 1.52, 1.16, { opacity: .95 });
    });
    wallStat = wa.flush();
  }

  const stat = k.flush();
  if (wallStat) {
    stat.batches += wallStat.batches;
    stat.triangles += wallStat.triangles;
  }
  const foliage = k.world.children.find(mesh => mesh.material.name === 'World / leaf')?.material;
  if (foliage) {
    foliage.side = T.DoubleSide;
    const baseShader = foliage.onBeforeCompile;
    foliage.customProgramCacheKey = () => 'garden-foliage';
    foliage.onBeforeCompile = (shader, renderer) => {
      baseShader(shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float petal = smoothstep(.02,.5,diffuseColor.r - diffuseColor.g * .65);
        totalEmissiveRadiance += diffuseColor.rgb * mix(.085, .48, petal);`);
    };
  }
  for (const mesh of k.world.children) {
    if (mesh.material.name === 'World / water') {
      Object.assign(mesh.material, { transparent: true, opacity: .19, depthWrite: false, side: T.DoubleSide, forceSinglePass: true });
    }
  }
  if (signs) {
    const atlas = signs.flush();
    k.world.children.at(-1).name = 'Sky Bloom / conservatory labels';
    stat.triangles += atlas.triangles;
    stat.batches += atlas.batches;
  }
  return { bounds, blocks: k.blocks, stat, ready: wallStat?.ready, spawnPoints: spawns, ...collisionWorld(k.blocks, bounds) };
}
