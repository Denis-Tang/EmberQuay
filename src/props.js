import {
  BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, LatheGeometry,
  SphereGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';

const TAU = Math.PI * 2;
const pick = (rng, items) => items[Math.floor(rng() * items.length)];
const mix = (a, b, t) => a + (b - a) * t;
const v3 = (p) => new Vector3(...p);

function random(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

// All authored coordinates are local to the prop, including points used for fine trim.
function at(kit, x, z, yaw = 0, scale = 1, y = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const X = (a, b) => x + scale * (c * a + s * b);
  const Z = (a, b) => z + scale * (-s * a + c * b);
  const Y = (b) => y + scale * b;
  return {
    box: (a, b, d, w, h, l, color, mat, angle = 0) =>
      kit.box(X(a, d), Y(b), Z(a, d), w * scale, h * scale, l * scale, color, mat, angle + yaw),
    cyl: (a, b, d, rt, rb, h, color, mat, sides, angle = 0) =>
      kit.cyl(X(a, d), Y(b), Z(a, d), rt * scale, rb * scale, h * scale, color, mat, sides, angle + yaw),
    rod: (a, b, r, color, mat, sides = 6) =>
      kit.rod(X(a[0], a[2]), Y(a[1]), Z(a[0], a[2]), X(b[0], b[2]), Y(b[1]), Z(b[0], b[2]), r * scale, color, mat, sides),
    mesh: (g, color, mat, a = 0, b = 0, d = 0, sx = 1, sy = 1, sz = 1, angle = 0) =>
      kit.mesh(g, X(a, d), Y(b), Z(a, d), sx * scale, sy * scale, sz * scale, 0, yaw + angle, 0, color, mat),
    sphere: (a, b, d, rx, ry, rz, color, mat, detail = 1) =>
      kit.sphere(X(a, d), Y(b), Z(a, d), rx * scale, ry * scale, rz * scale, color, mat, detail),
  };
}

const lathe = (profile, sides = 24, start = 0, arc = TAU) =>
  new LatheGeometry(profile.map(p => new Vector2(...p)), sides, start, arc);

function surface(points, indices) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(points, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function curve(points) {
  return new CatmullRomCurve3(points.map(v3));
}

function tube(p, points, radius, color, mat, steps = 12, sides = 6) {
  p.mesh(new TubeGeometry(curve(points), steps, radius, sides), color, mat);
}

// A tapered organic extrusion with cross-sections oriented along the curve.
function swept(points, radii, steps = 20, sides = 10) {
  const path = curve(points);
  const { normals, binormals } = path.computeFrenetFrames(steps, false);
  const pos = [], tri = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, q = path.getPointAt(t);
    const r = t * (radii.length - 1), k = Math.min(Math.floor(r), radii.length - 2);
    const w = mix(radii[k][0], radii[k + 1][0], r - k), h = mix(radii[k][1], radii[k + 1][1], r - k);
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * TAU;
      const pt = q.clone().addScaledVector(normals[i], -w * Math.cos(a)).addScaledVector(binormals[i], h * Math.sin(a));
      pos.push(pt.x, pt.y, pt.z);
      if (i && j) {
        const c = i * (sides + 1) + j, b = c - 1, d = c - sides - 1, a = d - 1;
        tri.push(a, b, d, b, c, d);
      }
    }
  }
  return surface(pos, tri);
}

// Closed pointed lens, useful for things with real thickness: fins, petals, and leaves.
function lens(pos, tri, a, b, width, thickness, normal, belly = .55) {
  const A = v3(a), B = v3(b), direction = B.clone().sub(A).normalize();
  const side = new Vector3().crossVectors(direction, v3(normal)).normalize();
  if (side.lengthSq() === 0) side.set(1, 0, 0);
  const n = new Vector3().crossVectors(side, direction);
  const m = A.clone().lerp(B, belly);
  const base = pos.length / 3;
  for (const q of [A, m.clone().addScaledVector(side, width), B, m.clone().addScaledVector(side, -width),
    m.clone().addScaledVector(n, thickness), m.clone().addScaledVector(n, -thickness * .65)]) pos.push(q.x, q.y, q.z);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tri.push(base + i, base + j, base + 4, base + i, base + 5, base + j);
  }
}

function fin(p, a, b, span, depth, normal, color, belly) {
  const pos = [], tri = [];
  lens(pos, tri, a, b, span, depth, normal, belly);
  p.mesh(surface(pos, tri), color, 'metal');
}

// Piazza fountain: squat octagonal masonry bowl, carved columns, and a bronze dolphin.
export function fountain(kit, x, z) {
  const p = at(kit, x, z);
  const rot = Math.PI / 8;
  const stone = [0xb4a184, 0xc0af92, 0xccbd9f, 0xbdab8c, 0xd0bea0];
  const section = TAU / 8;
  const bands = [
    { color: 0x958572, profile: [[0, .015], [1.97, .015], [2.12, .043], [2.12, .121], [2.05, .148], [0, .148]] },
    { color: 0x9e8d76, profile: [[1.61, .142], [1.92, .142], [1.98, .164], [1.98, .233], [1.91, .258], [1.66, .258]] },
    { color: 0xa79070, profile: [[1.66, .222], [1.90, .222], [1.90, .665], [1.88, .699], [1.64, .699], [1.64, .222]] },
    { color: 0x897d67, profile: [[1.64, .244], [1.66, .244], [1.66, .658], [1.65, .668], [1.63, .668], [1.63, .244]] },
  ];
  for (const { color, profile } of bands) p.mesh(lathe(profile, 8, rot), color, 'stone');
  // Real ashlar joints and broad coping bevels catch the light around the entire bowl.
  for (let i = 0; i < 8; i++) {
    const a = rot + i * section, f = a + section / 2;
    p.mesh(lathe([[1.89, .265], [1.933, .273], [1.940, .283], [1.940, .628], [1.927, .642], [1.89, .65]],
      1, a + .005, section - .010), stone[i % stone.length], 'stone');
    p.mesh(lathe([[1.65, .647], [1.925, .647], [1.973, .657], [2.008, .683], [2.008, .740], [1.978, .777],
      [1.718, .777], [1.683, .746], [1.673, .712], [1.673, .660]], 1, a + .003, section - .006), stone[(i + 2) % stone.length], 'stone');
    const px = Math.sin(f), pz = Math.cos(f), tx = Math.cos(f), tz = -Math.sin(f);
    const side = (v, y, depth = 1.798) => [px * depth + tx * v, y, pz * depth + tz * v];
    for (const n of [-1, 1]) {
      p.rod(side(n * .62, .29), side(n * .62, .618), .026, 0xb6a080, 'stone');
      p.rod(side(n * .47, .46), side(n * .18, .46), .012, 0xb59c76, 'stone');
    }
    p.box(...side(0, .459), .24, .208, .026, 0x786c57, 'stone', f);
    p.box(...side(0, .459, 1.813), .193, .161, .012, i % 2 ? 0x577166 : 0x5c786f, 'stone', f);
    for (const [u, dy] of [[-.05, 0], [.05, 0], [0, -.046], [0, .046]])
      p.rod(side(0, .459, 1.825), side(u, .459 + dy, 1.825), .0105, 0xbab48b, 'stone');
  }
  p.cyl(0, .405, 0, 1.641, 1.641, .15, 0x2c7371, 'water', 8, rot);
  p.mesh(lathe([[0, .42], [.58, .42], [.63, .455], [.63, .504], [.55, .536], [.51, .536], [.51, .557],
    [.46, .58], [.378, .603], [.336, .648], [.294, .727], [.272, .872], [.282, 1.018], [.326, 1.075],
    [.391, 1.105], [.403, 1.148], [.371, 1.186], [0, 1.186]], 16), 0xc5b394, 'stone');
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12;
    const q = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    tube(p, [q(.339, .638), q(.299, .731), q(.283, .867), q(.293, 1.005), q(.326, 1.064)], .017, 0xab9778, 'stone', 9, 4);
  }
  p.mesh(lathe([[.25, 1.105], [.39, 1.132], [.52, 1.159], [.67, 1.22], [.80, 1.302], [.876, 1.373], [.891, 1.418], [.865, 1.445],
    [.799, 1.448], [.765, 1.42], [.696, 1.376], [.55, 1.32], [.45, 1.304], [0, 1.304]], 32), 0xcbb99a, 'stone');
  p.cyl(0, 1.345, 0, .731, .70, .03, 0x45827c, 'water', 32);
  p.mesh(lathe([[0, 1.29], [.32, 1.29], [.34, 1.329], [.34, 1.37], [.276, 1.39], [.215, 1.51], [.189, 1.597], [0, 1.618]], 20), 0xae9e85, 'stone');
  const greens = [0x496f65, 0x668679, 0x344d48];
  p.mesh(swept([[0, 1.562, -.073], [0, 1.76, -.22], [0, 1.99, -.27], [0, 2.25, -.286], [0, 2.56, -.192],
    [0, 2.722, .062], [0, 2.638, .295], [0, 2.538, .397]], [[.026, .03], [.048, .063], [.093, .106],
    [.139, .151], [.178, .18], [.144, .126], [.072, .088], [.018, .038]], 36, 15), greens[0], 'metal');
  for (const n of [-1, 1]) {
    fin(p, [n * .017, 1.725, -.17], [n * .24, 1.60, -.08], .071, .023, [0, 0, 1], greens[1], .48);
    fin(p, [n * .105, 2.51, .027], [n * .35, 2.285, -.104], .069, .028, [0, 0, 1], greens[2], .38);
    p.sphere(n * .132, 2.645, .247, .017, .021, .018, 0x243633, 'metal');
    p.sphere(n * .140, 2.655, .244, .008, .005, .011, 0x8d9c78, 'metal');
  }
  fin(p, [0, 2.38, -.396], [0, 2.33, -.675], .128, .035, [1, 0, 0], greens[2], .385);
  p.mesh(swept([[0, 2.551, .327], [0, 2.524, .403], [0, 2.50, .512], [0, 2.493, .566]],
    [[.077, .049], [.062, .035], [.044, .026], [.006, .015]], 14, 10), greens[1], 'metal');
  // Small gravity-fed streams and single-sided fine ripples, kept separate from the wet stone.
  tube(p, [[0, 2.485, .537], [0, 2.363, .65], [0, 2.15, .70], [0, 1.865, .70], [0, 1.66, .695], [0, 1.367, .683]],
    .016, 0x88c1bb, 'water', 20, 6);
  for (const i of [1, 3, 6]) {
    const a = i / 8 * TAU, q = (r, h) => [Math.sin(a) * r, h, Math.cos(a) * r];
    tube(p, [q(.875, 1.408), q(.906, 1.366), q(.95, 1.179), q(.971, .939), q(.99, .66), q(1.015, .481)],
      .009, 0x8ab6ad, 'water', 13, 5);
    const [rx, ry, rz] = q(1.014, .484);
    for (let j = 0; j < 2; j++) {
      const r = .071 + j * .068;
      p.mesh(lathe([[r + .010, .002], [r, .008]], 15, a, TAU * .75), 0x83aaa2, 'water', rx, ry, rz);
    }
  }
}

const oak = [0x9d7950, 0xac8759, 0x97714b, 0xab8155, 0x8c6847, 0xb28b60, 0x9e7958];
function crate(kit, x, y, z, yaw, w, h, d, rng) {
  const p = at(kit, x, z, yaw, 1, y);
  p.box(0, h * .50, 0, w - .034, h - .024, d - .034, 0x5b4130, 'wood');
  for (let i = 0; i < 5; i++) {
    const top = (i + .5) / 5, cy = h * top;
    for (const side of [-1, 1]) {
      p.box(0, cy, side * d / 2, w, h / 5 - .011, .034, pick(rng, oak), 'wood');
      p.box(side * w / 2, cy, 0, .034, h / 5 - .011, d - .009, pick(rng, oak), 'wood');
      if (i > 0 && i < 4) {
        const gw = .11 + rng() * .25, gx = (rng() - .5) * w * .53;
        p.box(gx, cy + (rng() - .5) * .075, side * (d / 2 + .018), gw, .006 + rng() * .003, .0025, 0x826145, 'wood');
      }
    }
    p.box((top - .5) * w, h, 0, w / 5 - .009, .041, d - .02, pick(rng, oak), 'wood');
  }
  for (const side of [-1, 1]) {
    const zSide = side * (d / 2 + .033), xSide = side * (w / 2 + .033);
    for (const edge of [-1, 1]) {
      const railX = edge * (w / 2 - .085), railZ = edge * (d / 2 - .075);
      p.box(railX, h * .50, zSide, .112, h + .057, .050, 0x987756, 'wood');
      p.box(xSide, h * .50, railZ, .049, h + .056, .103, 0x917055, 'wood');
      p.box(railX, h + .034, 0, .102, .037, d, 0xa58158, 'wood');
      for (const fraction of [.115, .477, .872]) {
        p.sphere(railX + edge * .017, h * fraction, zSide + side * .026, .011, .011, .005, 0x493b30, 'metal', 0);
        p.sphere(xSide + side * .026, h * fraction, railZ - edge * .017, .004, .011, .011, 0x493b30, 'metal', 0);
      }
    }
    p.rod([-w * .38, h * .14, zSide], [w * .38, h * .87, zSide], .031, 0xae8b61, 'wood', 4);
    // Stamped shipping mark, raised paint bars small enough not to read like signage.
    for (const i of [-1, 0, 1]) p.box(w * .17 + i * .034, h * .26, side * (d / 2 + .019), .022, .031 + (i + 1) * .010, .003, 0x54483b, 'wood');
  }
  for (const i of [-1, 1]) p.box(i * w * .29, .037, 0, .094, .074, d + .034, 0x6b503a, 'wood');
}

// Two-wheeled handcart, shafts pointing along local +Z. Ground footprint is
// approximately x [-.96,.96], z [-.84,1.86]; rotate it with yaw.
export function cargoCart(kit, x, z, { yaw = 0, seed = 1 } = {}) {
  const p = at(kit, x, z, yaw), rng = random(seed);
  const iron = 0x55554d, darkWood = 0x674b36, rope = 0xb6a078;
  // Underframe, individual deck boards and long projecting pull shafts.
  for (const s of [-1, 1]) {
    p.box(s * .48, .51, .01, .11, .13, 1.58, darkWood, 'wood');
    p.rod([s * .46, .48, -.45], [s * .55, .38, 1.82], .055, 0x79573b, 'wood', 6);
    p.rod([s * .55, .38, 1.65], [s * .55, .38, 1.84], .061, 0x594639, 'wood', 6);
  }
  for (let i = 0; i < 6; i++)
    p.box((i - 2.5) * .19, .59, -.03, .18, .07, 1.51, pick(rng, oak), 'wood');
  p.rod([-.91, .48, 0], [.91, .48, 0], .055, iron, 'metal', 8);
  // Wooden fellies with a thin iron tyre, radial spokes and capped hubs.
  for (const s of [-1, 1]) {
    const wx = s * .85, cy = .48, segments = 16;
    for (let i = 0; i < segments; i++) {
      const a = i * TAU / segments, b = (i + 1) * TAU / segments;
      const pt = (r, t, dx = 0) => [wx + dx, cy + Math.cos(t) * r, Math.sin(t) * r];
      p.rod(pt(.432, a), pt(.432, b), .032, 0x795a3e, 'wood', 5);
      p.rod(pt(.468, a), pt(.468, b), .013, iron, 'metal', 5);
      if (i % 2 === 0) p.rod(pt(.085, a), pt(.425, a), .025, 0x96704b, 'wood', 5);
    }
    p.rod([wx - .085, cy, 0], [wx + .085, cy, 0], .09, darkWood, 'wood', 10);
    p.rod([wx + s * .085, cy, 0], [wx + s * .11, cy, 0], .046, iron, 'metal', 8);
  }
  // Open-topped plank body, with uprights and iron fasteners.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = .70 + i * .14;
      p.box(s * .59, y, -.04, .055, .13, 1.48, pick(rng, oak), 'wood');
      p.box(0, y, s * .72 - .04, 1.18, .13, .055, pick(rng, oak), 'wood');
    }
    for (const end of [-1, 1]) {
      p.box(s * .62, .84, end * .66 - .04, .075, .52, .085, darkWood, 'wood');
      for (const y of [.70, .98])
        p.sphere(s * .662, y, end * .66 - .04, .008, .014, .014, iron, 'metal', 0);
    }
    p.box(s * .60, 1.10, -.04, .09, .055, 1.53, 0x78583d, 'wood');
  }
  // Bulging tied sacks and a faded blue-red cloth hanging over the south rail.
  p.sphere(-.27, 1.05, -.27, .30, .24, .34, 0xb6a27e, 'wood', 2);
  p.sphere(.27, 1.04, .12, .29, .23, .36, 0xc5b28d, 'wood', 2);
  for (const [sx, sz] of [[-.27, -.27], [.27, .12]]) {
    tube(p, [[sx - .25, 1.06, sz], [sx - .20, 1.20, sz], [sx, 1.29, sz],
      [sx + .20, 1.20, sz], [sx + .25, 1.06, sz]], .012, rope, 'wood', 12, 5);
  }
  p.box(.20, 1.17, .48, .55, .035, .46, 0x557f80, 'wood', -.08);
  p.box(.20, 1.04, .705, .55, .27, .035, 0x557f80, 'wood', -.08);
  p.box(.20, 1.04, .727, .065, .25, .01, 0xb56e55, 'wood', -.08);
  p.rod([-.47, 1.14, -.65], [.48, 1.14, .66], .013, rope, 'wood', 5);
  p.rod([.47, 1.14, -.65], [-.48, 1.14, .66], .013, rope, 'wood', 5);
}

// One 1.43 × 1.05 trunk crate, then one staggered crate per additional level (up to three).
export function crateStack(kit, x, z, { yaw = 0, seed = 1, level = 2 } = {}) {
  const rng = random(seed), n = Math.min(3, Math.max(1, Math.floor(level)));
  const tiers = [[0, 0, 0, 1.32, .75, .94, 0], [.095, .805, -.06, 1.02, .59, .76, -.125],
    [-.07, 1.446, -.04, .69, .455, .57, .17]];
  for (let i = 0; i < n; i++) {
    const [dx, y, dz, w, h, d, angle] = tiers[i];
    crate(kit, x + Math.cos(yaw) * dx + Math.sin(yaw) * dz, y,
      z - Math.sin(yaw) * dx + Math.cos(yaw) * dz, yaw + angle, w, h, d, rng);
  }
}

const barrelStaves = [[.374, .038], [.389, .088], [.422, .214], [.455, .399], [.457, .561],
  [.424, .764], [.389, .913], [.372, .972]];
const barrelHoops = [[.391, .111, .058], [.443, .333, .048], [.439, .682, .049], [.395, .881, .058]];
// Barrels are furniture a player can jump onto: an ordinary standing jump peaks at 0.887 m and
// lands on tops up to 0.88 m (shared movement code), so the pair is scaled for the larger head to
// sit at 0.80 m, level with a one-tier crate stack. Each barrel collides up to its own head.
const BARREL_SCALE = .83, HOOP_RISE = .017;
const BARREL_RADIUS = Math.max(...barrelStaves.map(([r]) => r), ...barrelHoops.map(([r]) => r + HOOP_RISE));
const HEAD_Y = .949, HEAD_THICKNESS = .026;

function barrel(p, rng, rotation) {
  p.mesh(lathe([[0, .003], [.349, .003], [.365, .024], ...barrelStaves.map(([r, h]) => [r - .013, Math.min(h, .936)]), [.32, .918], [0, .918]], 24), 0x564131, 'wood');
  const step = TAU / 26;
  for (let i = 0; i < 26; i++) {
    const a = i * step + rotation;
    p.mesh(lathe(barrelStaves, 2, a + .007, step - .014), pick(rng, oak), 'wood');
    if (i % 3 === 0) {
      const u = a + step * (.3 + rng() * .35), h = .25 + rng() * .16;
      tube(p, [[Math.sin(u) * .438, h, Math.cos(u) * .438], [Math.sin(u) * .456, .45, Math.cos(u) * .456],
        [Math.sin(u) * .457, .54, Math.cos(u) * .457]], .004, 0x7f603f, 'wood', 5, 3);
    }
  }
  for (const [r, y, h] of barrelHoops) {
    p.mesh(lathe([[r - .004, y - h / 2], [r + .011, y - h / 2], [r + HOOP_RISE, y - h * .26], [r + HOOP_RISE, y + h * .24],
      [r + .011, y + h / 2], [r - .003, y + h / 2]], 32), 0x50514a, 'metal');
    const a = rotation + y * 5;
    for (const d of [a - .043, a + .043, a + Math.PI])
      p.sphere(Math.sin(d) * (r + .019), y, Math.cos(d) * (r + .019), .012, .012, .012, 0x8b7d68, 'metal', 0);
  }
  p.mesh(lathe([[.326, .938], [.373, .938], [.381, .958], [.38, .980], [.344, .985], [.331, .969], [.326, .938]], 32), 0xa98157, 'wood');
  p.cyl(0, .926, 0, .34, .34, .033, 0x5b4737, 'wood', 26);
  // Tangentially clipped wooden head slats, visible inside the projecting stave ends.
  for (let i = -3; i <= 3; i++) {
    const z = i * .094;
    const w = Math.sqrt(.333 ** 2 - (Math.abs(z) + .045) ** 2) * 2;
    p.box(0, HEAD_Y, z, w, HEAD_THICKNESS, .088, pick(rng, oak), 'wood');
  }
  p.cyl(.119, .971, -.028, .024, .026, .020, 0x604836, 'wood', 10);
}

export function wineBarrelLayout(x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [[-.458, .095, 1], [.486, -.109, .92]].map(([dx, dz, scalar]) => {
    const scale = BARREL_SCALE * scalar;
    return {
      x: x + BARREL_SCALE * (c * dx + s * dz),
      z: z + BARREL_SCALE * (-s * dx + c * dz),
      scale, radius: BARREL_RADIUS * scale,
      // Feet rest on the broad wooden head inside the raised rim.
      top: (HEAD_Y + HEAD_THICKNESS / 2) * scale,
    };
  });
}

export function wineBarrels(kit, x, z, { yaw = 0, seed = 1 } = {}) {
  const rng = random(seed);
  for (const b of wineBarrelLayout(x, z, yaw))
    barrel(at(kit, b.x, b.z, yaw + (rng() - .5) * .48, b.scale), rng, rng() * TAU);
}

function chair(p, x, z, heading, painted) {
  const c = Math.cos(heading), s = Math.sin(heading);
  const q = (a, y, b) => [x + c * a + s * b, y, z - s * a + c * b];
  const iron = 0x343b36;
  for (const a of [-.178, .178]) {
    tube(p, [q(a * 1.12, .015, -.196), q(a, .218, -.132), q(a, .428, -.165), q(a, .58, -.241), q(a, .867, -.272)], .0205, iron, 'metal', 10, 6);
    p.rod(q(a * 1.15, .015, .205), q(a, .439, .161), .020, iron, 'metal');
    p.rod(q(a, .181, -.153), q(a, .243, .177), .012, iron, 'metal');
  }
  for (let i = 0; i < 5; i++) p.box(...q((i - 2) * .071, .452, .004), .064, .043, .405, painted, 'wood', heading);
  for (const h of [.68, .765, .851]) p.box(...q(0, h, -.247 - (h - .68) * .13), .389, .059, .032, painted, 'wood', heading);
}

function parasolPanel(a, b, centerY) {
  const pos = [], tri = [];
  const cut = 5, rows = 9;
  for (let i = 0; i <= rows; i++) {
    const r = i / rows;
    for (let j = 0; j <= cut; j++) {
      const t = j / cut, angle = mix(a, b, t);
      let dist = .035 + r * 1.37;
      dist *= 1 - Math.sin(t * Math.PI) * .064 * r;
      const droop = -Math.sin(t * Math.PI) * .055 * (r * r);
      const y = centerY - .454 * r ** 1.31 + droop;
      pos.push(Math.sin(angle) * dist, y, Math.cos(angle) * dist);
      if (i && j) {
        const d = i * (cut + 1) + j, c = d - 1, b = d - cut - 1, a = b - 1;
        tri.push(a, c, d, a, d, b);
      }
    }
  }
  return surface(pos, tri);
}

export function cafeTable(kit, x, z, { yaw = 0, seed = 1, parasol = true } = {}) {
  const p = at(kit, x, z, yaw), rng = random(seed);
  const paint = pick(rng, [0x58786b, 0x426967, 0x8c6350]);
  chair(p, -.875, .06, Math.PI / 2 + .14, paint);
  chair(p, .844, -.10, -Math.PI / 2 + .15, paint);
  p.cyl(0, .050, 0, .25, .287, .1, 0x555450, 'metal', 16);
  p.cyl(0, .367, 0, .039, .075, .66, 0x3b4440, 'metal', 12);
  p.cyl(0, .748, 0, .579, .561, .066, 0x76654d, 'wood', 36);
  for (let i = -4; i <= 4; i++) {
    const z = i * .124;
    const w = Math.sqrt(.577 ** 2 - (Math.abs(z) + .060) ** 2) * 2;
    p.box(0, .791, z, w, .024, .119, pick(rng, oak), 'wood');
  }
  p.cyl(.173, .814, .23, .067, .052, .022, 0xc1a27e, 'stone', 15);
  p.mesh(lathe([[.023, .809], [.039, .814], [.044, .858], [.042, .879], [.033, .877], [.032, .828], [0, .825]], 16), 0xd7c5a9, 'stone', .173, 0, .23);
  if (!parasol) return;
  const pole = 0x72583d, cream = 0xead9b8, accent = pick(rng, [0x9a5343, 0x8d6050, 0x537568]);
  p.cyl(0, 1.61, 0, .023, .032, 1.67, pole, 'wood', 12);
  p.cyl(0, 2.43, 0, .018, .045, .106, 0x9d835b, 'wood', 12);
  p.sphere(0, 2.51, 0, .036, .048, .036, 0xa0865d, 'wood');
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, b = (i + 1) * TAU / 8;
    const panel = i % 2 ? cream : accent;
    const top = parasolPanel(a, b, 2.46);
    // Reversed underside prevents daylight showing through when viewed from a chair.
    const underside = top.clone();
    const index = underside.index.array;
    for (let j = 0; j < index.length; j += 3) [index[j + 1], index[j + 2]] = [index[j + 2], index[j + 1]];
    underside.translate(0, -.007, 0);
    underside.computeVertexNormals();
    p.mesh(top, panel, 'fabric');
    p.mesh(underside, panel, 'fabric');
    const edge = (r, y, t) => [Math.sin(mix(a, b, t)) * r, y, Math.cos(mix(a, b, t)) * r];
    const vertices = [], lining = [], faces = [], backFaces = [], hem = [];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8, sin = Math.sin(Math.PI * t), r = 1.405 * (1 - sin * .064), y = 2.006 - sin * .055;
      vertices.push(...edge(r, y + .003, t), ...edge(r + .01, y - .128 - sin * .035, t));
      lining.push(...edge(r - .003, y + .003, t), ...edge(r + .007, y - .128 - sin * .035, t));
      hem.push(edge(r + .010, y - .127 - sin * .035, t));
      if (j) {
        const s = (j - 1) * 2;
        faces.push(s, s + 1, s + 2, s + 1, s + 3, s + 2);
        backFaces.push(s, s + 2, s + 1, s + 1, s + 2, s + 3);
      }
    }
    p.mesh(surface(vertices, faces), i % 2 ? 0xd5bf9c : accent, 'fabric');
    p.mesh(surface(lining, backFaces), panel, 'fabric');
    tube(p, hem, .004, i % 2 ? 0xb7a284 : 0xd1ab8c, 'fabric', 16, 5);
    tube(p, [edge(.039, 2.451, 0), edge(.448, 2.346, 0), edge(.897, 2.207, 0), edge(1.408, 1.998, 0)], .011, pole, 'wood', 8, 5);
    p.rod([0, 2.046, 0], edge(.73, 2.262, 0), .009, pole, 'wood');
  }
}

const oliveLeaves = [0x546748, 0x62764f, 0x6b7b54, 0x637b5b, 0x748863, 0x84946e, 0x869379, 0x929d85, 0x9da58d];
const cypressLeaves = [0x3c4f39, 0x46563d, 0x505f43, 0x586a49, 0x627353, 0x6e7d5b, 0x7a8762];
const foliageBatches = (palette) => palette.map(() => ({ verts: [], faces: [] }));
function fillFoliage(p, palette, batches) {
  for (let i = 0; i < batches.length; i++) {
    const { verts, faces } = batches[i];
    if (faces.length) p.mesh(surface(verts, faces), palette[i], 'leaf');
  }
}

function foliageLump(segments, rows) {
  const g = new SphereGeometry(1, segments, rows);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 1 + .103 * Math.sin(4.2 * x + 6.1 * y - 2.8 * z) + .066 * Math.cos(5.1 * z + 4.25 * y);
    p.setXYZ(i, x * r, y * r, z * r);
  }
  return g;
}
const canopyCore = foliageLump(8, 5), canopyBud = foliageLump(6, 4);

function foliage(p, rng, clusters, palette, { count, leafSize, buds = 4, upright = false }) {
  const batches = foliageBatches(palette);
  for (const [x, y, z, rx, ry, rz] of clusters) {
    // Low groundcover retains a small hidden heart beneath its overtopping leaves.
    p.mesh(canopyCore, palette[0], 'leaf', x, y - .035, z, rx * .57, ry * .58, rz * .56);
    for (let i = 0; i < buds; i++) {
      const a = rng() * TAU, r = .43 + rng() * .25;
      p.mesh(canopyBud, palette[1 + (i % 3)], 'leaf', x + rx * Math.cos(a) * r,
        y + ry * (rng() - .5) * .75, z + rz * Math.sin(a) * r,
        rx * (.27 + rng() * .24), ry * (.28 + rng() * .19), rz * (.26 + rng() * .23), a);
    }
    for (let i = 0; i < count; i++) {
      const a = rng() * TAU, h = rng() * 2 - 1, r = Math.sqrt(1 - h * h) * (.64 + rng() * .41);
      const bx = x + rx * Math.sin(a) * r, by = y + ry * h, bz = z + rz * Math.cos(a) * r;
      const len = leafSize * (.45 + rng() * 1.20), k = a + (rng() - .5) * 2.1;
      const end = [bx + Math.sin(k) * len, by + (upright ? .24 + rng() * .55 : rng() * .69 - .43) * len, bz + Math.cos(k) * len];
      const which = Math.min(palette.length - 1, Math.floor(rng() * (palette.length - 2) + 1 + h * 1.15));
      const { verts, faces } = batches[Math.max(0, which)];
      lens(verts, faces, [bx, by, bz], end, len * (.13 + rng() * .19), len * .056, [Math.sin(k) * .42, 1, Math.cos(k) * .42]);
    }
  }
  fillFoliage(p, palette, batches);
}

export function terracottaPlanter(kit, x, z, { scale = 1, seed = 1, flowers = true } = {}) {
  const p = at(kit, x, z, 0, scale), rng = random(seed);
  const terracotta = pick(rng, [0xb27453, 0xa35b45, 0xb16a4e, 0xa36f52]);
  p.mesh(lathe([[0, .006], [.217, .006], [.241, .045], [.245, .095], [.261, .127], [.298, .273], [.334, .419],
    [.366, .471], [.374, .482], [.375, .525], [.356, .55], [.318, .55], [.301, .515], [.292, .463], [.261, .292], [0, .28]], 26), terracotta, 'roof');
  p.mesh(lathe([[.258, .139], [.278, .145], [.278, .154], [.260, .159]], 26), 0xc38b66, 'roof');
  p.mesh(lathe([[.368, .476], [.389, .486], [.389, .504], [.370, .514]], 26), 0xc58b66, 'roof');
  p.cyl(0, .449, 0, .306, .285, .039, 0x4b4231, 'wood', 24);
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + rng() * .17, s = Math.sin(a), c = Math.cos(a);
    p.sphere(s * .234, .470, c * .234, .024 + rng() * .018, .012, .022, pick(rng, [0x64523a, 0x80664d, 0x79674e]), 'stone', 0);
  }
  const clusters = [[0, .733, 0, .305, .252, .303]];
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + rng() * .32;
    const vx = Math.cos(a) * (.22 + rng() * .09), vz = Math.sin(a) * (.22 + rng() * .09), h = .69 + rng() * .24;
    p.rod([vx * .3, .46, vz * .3], [vx, h + .08, vz], .015, 0x50623e, 'leaf', 5);
    clusters.push([vx, h, vz, .17 + rng() * .07, .11 + rng() * .09, .15 + rng() * .07]);
  }
  foliage(p, rng, clusters, [0x37482f, 0x445936, 0x577042, 0x677a49, 0x7b8c50], { count: 52, leafSize: .120, buds: 3, upright: true });
  if (!flowers) return;
  const pos = [], tri = [];
  const petals = pick(rng, [0xa75343, 0xb56755, 0xab5968, 0xc19a67]);
  for (let i = 0; i < 15; i++) {
    const a = rng() * TAU, r = .05 + rng() * .345;
    const u = Math.sin(a) * r, v = Math.cos(a) * r;
    const h = .875 + (.4 - r) * .57 + rng() * .114;
    p.rod([u * .6, .621, v * .6], [u, h, v], .007, 0x627041, 'leaf', 4);
    const roll = rng() * TAU;
    for (let k = 0; k < 5; k++) {
      const a = k * TAU / 5 + roll, len = .042 + rng() * .020;
      lens(pos, tri, [u, h, v], [u + Math.sin(a) * len, h + Math.cos(a) * .018 + len * .30, v + Math.cos(a) * len],
        len * .48, len * .16, [.12, 1, .08], .70);
    }
    p.sphere(u, h + .014, v, .012, .009, .012, 0xd0aa6b, 'leaf', 0);
  }
  p.mesh(surface(pos, tri), petals, 'leaf');
}

// Rooted, upright stems give the small plants an open, legible silhouette
// at window height and at the edge of the cypress bed.
export function flowerSprays(kit,x,y,z,{yaw=0,width=.64,depth=.20,height=.28,seed=1}={}) {
  const rng=random(seed), p=at(kit,x,z,yaw,1,y);
  const leaves=[0x47603d,0x597349,0x728855,0x8a965f], flowers=[0xa96558,0xbc6255,0xd09a70];
  const batches=foliageBatches(leaves), petals=foliageBatches(flowers);
  const shoots=Math.max(2,Math.ceil(width/.095));
  for(let i=0;i<shoots;i++) {
    const a=(i+.5-shoots*.5)*width/shoots, spin=rng()*TAU;
    const root=new Vector3(a+(rng()-.5)*width/(shoots*2),0,(rng()-.5)*depth*.73);
    const end=root.clone().add(new Vector3((rng()-.5)*height*.61,height*(.55+rng()*.45),(rng()-.43)*height*.68));
    p.rod(root.toArray(),end.toArray(),.004,0x65754b,'leaf',4);
    for(let j=0;j<8;j++) {
      const t=(j+.79)/8.9, angle=spin+j*2.39996+(rng()-.5)*.46;
      const base=root.clone().lerp(end,t), axis=new Vector3(Math.sin(angle),.11+rng()*.72,Math.cos(angle)).normalize();
      const len=height*(.29+rng()*.25)*(1-t*.53), normal=new Vector3(-.21,1,.12);
      const shade=Math.min(2,Math.floor(rng()*2+t*1.14));
      oliveBlade(batches[shade],batches[shade+1],base,axis,normal,len,len*(.23+rng()*.16));
    }
    if(i%3!==1) {
      const j=i%flowers.length, {verts,faces}=petals[j];
      for(let n=0;n<5;n++) {
        const a=spin+n*TAU*.2, s=height*(.070+rng()*.035);
        const tip=end.clone().add(new Vector3(s*Math.sin(a),s*.31,s*Math.cos(a)));
        lens(verts,faces,end.toArray(),tip.toArray(),s*.47,s*.09,[0,1,0],.68);
      }
      p.sphere(end.x,end.y+.004,end.z,.009,.006,.009,0xb89a61,'leaf',0);
    }
  }
  fillFoliage(p,leaves,batches);fillFoliage(p,flowers,petals);
}

// Olive blades have a curved six-point outline, a raised midrib, and a gray-green reverse.
function oliveBlade(front, back, base, axis, normal, len, width) {
  const side = new Vector3().crossVectors(axis, normal).normalize();
  const top = new Vector3().crossVectors(side, axis);
  const point = (t, w, bow) => base.clone().addScaledVector(axis, t * len)
    .addScaledVector(side, w * width).addScaledVector(top, bow * len);
  const outline = [base, point(.26, .78, .016), point(.62, 1, .018), point(1, 0, -.064),
    point(.67, -.88, .019), point(.28, -.75, .013)];
  for (const [batch, lift] of [[front, .050], [back, .009]]) {
    const a = batch.verts.length / 3;
    for (const v of outline) batch.verts.push(v.x, v.y, v.z);
    const vein = point(.49, .021, lift);
    batch.verts.push(vein.x, vein.y, vein.z);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      if (batch === front) batch.faces.push(a + i, a + j, a + 6);
      else batch.faces.push(a + i, a + 6, a + j);
    }
  }
}

function oliveTwig(p, rng, batches, start, end, buds) {
  const direction = end.clone().sub(start).normalize();
  const lateral = new Vector3(-direction.z, 0, direction.x).normalize();
  const spin = rng() * Math.PI;
  p.rod(start.toArray(), end.toArray(), .0042, 0x747056, 'wood', 4);
  for (let i = 0; i < buds; i++) {
    const t = (i + 1) / (buds + .80);
    const joint = start.clone().lerp(end, t);
    const cross = lateral.clone().applyAxisAngle(direction, spin + i * Math.PI / 2 + (rng() - .5) * .65);
    for (const sign of [-1, 1]) {
      const l = (.064 + rng() * .059) * (1 - .20 * t);
      const blade = direction.clone().multiplyScalar(.42 + .35 * t).addScaledVector(cross, sign * .85);
      blade.y += rng() * .25 - .15;
      blade.normalize();
      const normal = new Vector3().crossVectors(blade, direction).normalize();
      if (normal.y < 0) normal.negate();
      const front = Math.min(5, Math.floor(rng() * 4.75 + t * .71));
      oliveBlade(batches[front], batches[6 + Math.floor(rng() * 3)], joint, blade, normal, l, l * (.108 + .056 * rng()));
    }
  }
}

function oliveSprays(p, rng, batches, anchor, bearing, spread) {
  const base = v3(anchor);
  for (let j = 0; j < 5; j++) {
    const a = bearing + (j - 2) * 1.05 + (rng() - .5) * .78;
    const reach = spread * (.58 + rng() * .46);
    const lift = (j === 2 ? .23 : -.10) + rng() * .31;
    const elbow = base.clone().add(new Vector3(Math.sin(a) * reach * .52, lift * .57 + .05, Math.cos(a) * reach * .52));
    const tip = base.clone().add(new Vector3(Math.sin(a) * reach, lift, Math.cos(a) * reach));
    p.rod(anchor, elbow.toArray(), .012, 0x71654c, 'wood', 5);
    p.rod(elbow.toArray(), tip.toArray(), .008, 0x776c51, 'wood', 5);
    for (let i = 0; i < 6; i++) {
      const t = .20 + i * .144, side = i % 2 ? 1 : -1;
      const start = t < .52 ? base.clone().lerp(elbow, t / .52) : elbow.clone().lerp(tip, (t - .52) / .48);
      const azimuth = a + side * (.63 + rng() * 1.13);
      const length = (.14 + rng() * .18) * (1 - t * .29);
      const end = start.clone().add(new Vector3(Math.sin(azimuth) * length, (rng() - .36) * length * 1.46,
        Math.cos(azimuth) * length));
      oliveTwig(p, rng, batches, start, end, 3 + Math.floor(rng() * 3));
    }
    const terminal = tip.clone().add(new Vector3(Math.sin(a) * .107, .118, Math.cos(a) * .108));
    oliveTwig(p, rng, batches, tip, terminal, 4);
  }
}

export function oliveTree(kit, x, z, { scale = 1, seed = 1 } = {}) {
  const rng = random(Math.imul(seed, 0x9e3779b1)), p = at(kit, x, z, rng() * TAU, scale);
  const trunkColor = 0x73624c, bark = 0x594d3f;
  p.mesh(swept([[0, -.048, 0], [-.062, .319, .042], [-.137, .744, .078], [.014, 1.183, -.034], [.069, 1.589, -.02], [.15, 1.880, .018]],
    [[.253, .23], [.197, .175], [.15, .157], [.154, .136], [.095, .092], [.025, .029]], 18), trunkColor, 'wood');
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6, q = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    p.mesh(swept([q(.379, .011), q(.221, .097), q(.140, .338), q(.093, .543)],
      [[.007, .014], [.049, .053], [.031, .036], [.003, .006]], 10, 7), i % 2 ? bark : 0x85735b, 'wood');
  }
  for (const [offset, color] of [[-.091, bark], [.048, 0x88745a], [.102, bark]]) {
    tube(p, [[offset, .084, .205], [offset - .055, .445, .184], [offset - .08, .779, .194], [offset + .004, 1.196, .093],
      [offset + .064, 1.470, .066]], .024, color, 'wood', 14, 5);
  }
  const sprays = [];
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + rng() * .42, cx = Math.sin(a), cz = Math.cos(a);
    const reach = .81 + rng() * .29, h = 2.18 + rng() * .44 - (i === 1 ? .14 : 0);
    const start = [0, 1.105 + rng() * .59, 0];
    const elbow = [cx * .48, h - .26, cz * .45], tip = [cx * reach, h, cz * reach];
    p.mesh(swept([start, [cx * .25, h - .53, cz * .23], elbow, tip], [[.09, .09], [.072, .068], [.045, .043], [.008, .012]], 14, 8), trunkColor, 'wood');
    for (const side of [-1, 1]) {
      const width = .26 + rng() * .21;
      const u = cx * (reach - .13) + cz * width * side, v = cz * (reach - .13) - cx * width * side;
      const y = h + .10 + rng() * .38;
      p.mesh(swept([elbow, [cx * .66 + cz * width * side * .52, h + .02, cz * .65 - cx * width * side * .52], [u, y, v]],
        [[.041, .039], [.025, .023], [.004, .007]], 11, 7), bark, 'wood');
      sprays.push([[u, y, v], a + side * .80, .34 + rng() * .15]);
    }
    sprays.push([tip, a, .36 + rng() * .16]);
  }
  p.mesh(swept([[.014, 1.183, -.034], [.094, 1.84, -.066], [.175, 2.49, -.126], [.09, 2.924, -.07]],
    [[.073, .084], [.052, .058], [.033, .023], [.006, .008]], 15, 8), trunkColor, 'wood');
  sprays.push([[.09, 2.924, -.07], 2.64, .47], [[.175, 2.49, -.126], -.36, .43]);
  const batches = foliageBatches(oliveLeaves);
  for (const [anchor, bearing, spread] of sprays) oliveSprays(p, rng, batches, anchor, bearing, spread);
  fillFoliage(p, oliveLeaves, batches);
}

// Small sprays fork around a runner and taper from dark root to olive tips.
// The needle faces are double-sided and just wide enough to read at mid range.
function cypressSpray(batches,root,axis,len,roll,shade,rng) {
  const cross=new Vector3(-axis.z,0,axis.x).normalize().applyAxisAngle(axis,roll);
  const bend=new Vector3().crossVectors(cross,axis);
  const bendAmount=(rng()-.37)*len*.56;
  const point=t=>root.clone().addScaledVector(axis,len*t).addScaledVector(bend,bendAmount*t*t);
  for(let i=0;i<10;i++) {
    const t=(i+.4+rng()*.83)/10.4, dir=i%2?1:-1;
    const side=cross.clone().applyAxisAngle(axis,(rng()-.5)*1.36), base=point(t);
    const reach=(.019+rng()*.022+len*.142)*(1-.45*t);
    const end=point(t+(.18+rng()*.14)*(1-.32*t)).addScaledVector(side,dir*reach);
    const shoulder=base.clone().lerp(end,.48);
    const across=new Vector3().crossVectors(end.clone().sub(base),bend).normalize().multiplyScalar(reach*.205);
    const a=shoulder.clone().add(across), b=shoulder.clone().sub(across);
    const key=Math.min(6,shade+(i>5?1:0)+(rng()>.64?1:0)),{verts,faces}=batches[key];
    const n=verts.length/3;
    for(const q of [base,a,end,b,base,a,end,b])verts.push(q.x,q.y,q.z);
    faces.push(n,n+1,n+2,n,n+2,n+3,n+4,n+6,n+5,n+4,n+7,n+6);
  }
}

export function cypress(kit, x, z, { scale = 1, seed = 1, detail = 1 } = {}) {
  const rng = random(Math.imul(seed, 0x9e3779b1)), p = at(kit, x, z, rng() * TAU, scale);
  const trunk = 0x6b5b43, twig = 0x635943, bend = (rng() - .45) * .24;
  const stem = (y) => [y * bend * .21, y, Math.sin(y * .94) * -.073];
  p.mesh(swept([stem(-.015), stem(.72), stem(1.73), stem(2.82), stem(3.74), stem(4.42)],
    [[.131,.117],[.098,.087],[.064,.060],[.048,.041],[.021,.023],[.002,.004]],24,9),trunk,'wood');
  for(let i=0;i<4;i++) {
    const a=i*TAU*.25+rng()*.64, u=Math.cos(a), v=Math.sin(a);
    p.mesh(swept([[u*.24,.009,v*.24],[u*.14,.098,v*.14],[u*.087,.32,v*.086]],
      [[.041,.019],[.048,.040],[.011,.013]],6,5),i%2?trunk:twig,'wood');
  }
  const batches = foliageBatches(cypressLeaves), plumes = Math.round(51*detail);
  for (let i = 0; i < plumes; i++) {
    const t = (i + .3) / plumes;
    const a = i * 2.399963 + (rng() - .5) * 1.17;
    const y = .83 + 3.26*t + (rng() - .5)*.27;
    const spread = (.43 + .26*Math.sin(t*Math.PI*.86)) * (1-t)**.56 * (.71+rng()*.42);
    const r = spread * (i%6 ? 1 : .50), rise = .22 + .48*(1-t) + rng()*.19;
    const reach=(theta,y,r)=>v3(stem(y)).add(new Vector3(Math.sin(theta)*r,0,Math.cos(theta)*r));
    const fork = reach(a-.20,y+.08,r*.60), middle = reach(a+.11,y+rise*.56,r), tip = reach(a+.21*Math.sin(i),y+rise,r*.73);
    const anchor = stem(Math.max(.38,y-.33-rng()*.14));
    p.rod(anchor,fork.toArray(),(.007+r*.036)*(1-t*.38),trunk,'wood',6);
    p.rod(fork.toArray(),middle.toArray(),(.006+r*.022)*(1-t*.38),twig,'wood',5);
    p.rod(middle.toArray(),tip.toArray(),.009*(1-t*.54),twig,'wood',5);
    const shade=i%6===0?0:1+Math.floor(rng()*3);
    for (let j=0;j<7;j++) {
      const u=(j+.52)/7, sign=j%2?1:-1;
      const root=u<.56?fork.clone().lerp(middle,u/.56):middle.clone().lerp(tip,(u-.56)/.44);
      const theta=a+sign*(.33+rng()*1.14), reach=(.079+spread*(.24+rng()*.23))*(1-u*.39);
      const branch=new Vector3(Math.sin(theta)*.76,.41+rng()*.89,Math.cos(theta)*.76).normalize();
      const end=root.clone().addScaledVector(branch,reach);
      const cross=new Vector3(-branch.z,0,branch.x).normalize();
      p.rod(root.toArray(),end.toArray(),.0034+reach*.008,twig,'wood',4);
      for(let k=0;k<3;k++){
        const leaf=k-1, joint=root.clone().lerp(end,k===1?.69:.23+rng()*.32);
        const axis=branch.clone().addScaledVector(cross,leaf*(.55+rng()*.49));
        axis.y+=.10+rng()*.34;axis.normalize();
        const len=(.071+rng()*.061+spread*.22)*(1-u*.22);
        const key=Math.min(4,shade+Math.floor(rng()*2+t*.74));
        cypressSpray(batches,joint,axis,len,(rng()-.5)*2.98,key,rng);
      }
      if(j<3&&t>.17&&t<.91) {
        const interior=root.clone().lerp(v3(stem(root.y)),.33);
        const lift=branch.clone().addScaledVector(cross,sign*.79);lift.y+=.96;lift.normalize();
        // Use a separate stream so filling the crown does not move its silhouette.
        const fill=random(seed*131+i*17309+j*251);
        cypressSpray(batches,interior,lift,.14+spread*.18,sign*.57,shade,fill);
      }
    }
  }
  fillFoliage(p, cypressLeaves, batches);
}

export function streetLamp(kit, x, z, { height = 3.5, yaw = 0 } = {}) {
  const p = at(kit, x, z, yaw, height / 3.5);
  const iron = 0x3b4039, edge = 0x56584c;
  p.mesh(lathe([[0, 0], [.202, 0], [.224, .032], [.224, .081], [.187, .119], [.145, .142], [.135, .211], [.136, .482],
    [.147, .528], [.134, .565], [.102, .583], [.084, .642], [.081, .725], [.068, .792], [.059, 2.96], [0, 2.96]], 16), iron, 'metal');
  for (const [r, y] of [[.138, .189], [.143, .511], [.080, .712], [.065, 1.314], [.065, 2.736]])
    p.cyl(0, y, 0, r, r, .035, edge, 'metal', 16);
  for (const side of [-1, 1]) {
    tube(p, [[0, 2.417, 0], [side * .17, 2.598, 0], [side * .21, 2.747, 0], [side * .16, 2.861, 0],
      [side * .081, 2.809, 0], [side * .106, 2.759, 0]], .013, iron, 'metal', 13, 6);
  }
  const rot = Math.PI / 4;
  p.cyl(0, 2.844, 0, .157, .095, .080, iron, 'metal', 4, rot);
  for (let i = 0; i < 4; i++) {
    const a = rot + i * TAU / 4;
    p.rod([Math.sin(a) * .151, 2.868, Math.cos(a) * .151], [Math.sin(a) * .208, 3.205, Math.cos(a) * .208], .016, iron, 'metal');
  }
  p.cyl(0, 2.91, 0, .074, .105, .066, 0x776345, 'metal', 12);
  p.cyl(0, 3.168, 0, .137, .10, .034, 0x635741, 'metal', 12);
  p.mesh(lathe([[0, 2.941], [.029, 2.943], [.043, 2.983], [.044, 3.028], [.022, 3.078], [.007, 3.089], [0, 3.104]], 14), 0xe3aa60, 'emissive');
  p.cyl(0, 3.203, 0, .246, .246, .054, iron, 'metal', 4, rot);
  p.cyl(0, 3.279, 0, .075, .253, .114, 0x56564a, 'metal', 4, rot);
  p.cyl(0, 3.362, 0, .053, .080, .071, iron, 'metal', 10);
  p.sphere(0, 3.423, 0, .042, .055, .042, edge, 'metal');
}

// Optional paving accents: a recessed cast grate and a gently worn cobbled gutter.
export function drainGrate(kit, x, z, { yaw = 0 } = {}) {
  const p = at(kit, x, z, yaw);
  p.box(0, .011, 0, .508, .022, .756, 0x48443b, 'dark');
  p.box(0, .014, 0, .444, .028, .681, 0x292e2a, 'dark');
  for (const xr of [-.220, .220]) p.box(xr, .022, 0, .043, .028, .720, 0x5d5e51, 'metal');
  for (const zr of [-.339, .339]) p.box(0, .022, zr, .43, .028, .043, 0x626155, 'metal');
  for (let i = -5; i <= 5; i++) p.box(0, .024, i * .055, .423, .022, .020, i % 2 ? 0x54564b : 0x626052, 'metal');
  p.box(0, .027, 0, .026, .025, .632, 0x4c5146, 'metal');
}

const sett = (() => {
  const rim = [[-.053, -.091], [.041, -.084], [.067, -.052], [.064, .057], [.038, .089], [-.046, .087], [-.069, .047], [-.072, -.042]];
  const pos = [], tri = [];
  for (const [scale, y] of [[.98, -.012], [1, .004], [.84, .026]])
    for (const [x, z] of rim) pos.push(x * scale, y, z * scale);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    for (const k of [0, rim.length]) tri.push(i + k, i + k + rim.length, j + k, j + k, i + k + rim.length, j + k + rim.length);
    if (i > 0 && i < rim.length - 1) tri.push(rim.length * 2, rim.length * 2 + j, rim.length * 2 + i);
  }
  return surface(pos, tri);
})();

export function streetSetts(kit, x, z, { yaw = 0, seed = 1, length = 2.4 } = {}) {
  const rng = random(seed), p = at(kit, x, z, yaw);
  const shades = [0x91816c, 0xa08f75, 0x8d7c67, 0xa5967d, 0xb09c7f, 0x99836d];
  const count = Math.max(1, Math.floor(length / .207)), step = length / count;
  for (let i = 0; i < count; i++) for (let j = -1; j <= 1; j++) {
    const dz = (i - (count - 1) / 2) * step + (j === 0 ? 0 : step * .22 * j);
    const dx = j * .145 + (rng() - .5) * .022;
    p.mesh(sett, pick(rng, shades), 'stone', dx, rng() * .007, dz, .90 + rng() * .13, .90 + rng() * .30, step / .207, (rng() - .5) * .28);
  }
}

const boatSections = [ // z, half-beam at sheer, freeboard relative to the sea
  [-2.49, .017, .63], [-2.29, .241, .485], [-1.96, .472, .377], [-1.48, .687, .292], [-.93, .807, .233],
  [-.27, .852, .211], [.37, .846, .213], [.98, .799, .241], [1.53, .666, .283], [1.91, .521, .331], [2.14, .446, .375],
];

// Closed-bottom hull geometry with rows from keel to gunwale. The side-normal winding flips for port.
function hullStrip(p, rows, color, mat, inward = false, offset = 0) {
  const pos = [], tri = [];
  for (const side of [-1, 1]) {
    const start = pos.length / 3;
    for (let i = 0; i < boatSections.length; i++) {
      const [z, w, y] = boatSections[i];
      for (let j = 0; j < rows.length; j++) {
        const [width, height] = rows[j];
        const tuck = Math.max(0, -z - 1.10) * (1 - height) * .23;
        pos.push(side * (w * width * (inward ? .965 : 1) + offset), mix(-.39 + .125 * (Math.abs(z) / 2.49) ** 2, y, height), z + tuck);
        if (i && j) {
          const c = start + i * rows.length + j, b = c - 1, d = c - rows.length, a = d - 1;
          if ((side === 1) !== inward) tri.push(a, d, c, a, c, b);
          else tri.push(a, c, d, a, b, c);
        }
      }
    }
  }
  p.mesh(surface(pos, tri), color, mat);
}

export function fishingBoat(kit, x, z, { yaw = 0, scale = 1 } = {}) {
  const p = at(kit, x, z, yaw, scale, -1.02);
  hullStrip(p, [[0, 0], [.56, .15], [.80, .35], [.87, .48]], 0x8b5949, 'wood');
  hullStrip(p, [[.87, .48], [.94, .62], [.98, .80], [1, .965]], 0x447d79, 'wood');
  hullStrip(p, [[.897, .529], [.910, .556]], 0x396863, 'wood', false, .015);
  hullStrip(p, [[.968, .722], [.978, .756]], 0x64958e, 'wood', false, .015);
  hullStrip(p, [[1, .963], [1.019, .984], [1.018, 1.028], [.976, 1.041]], 0xd0bd96, 'wood');
  hullStrip(p, [[.74, .32], [.86, .51], [.95, .78], [.982, 1.022]], 0x745f47, 'wood', true);
  for (const side of [-1, 1]) {
    for (const frac of [.56, .81]) {
      tube(p, boatSections.map(([z, w, y]) => [side * w * frac, y * .64 - .070, z + (z < -1.52 ? .041 : 0)]), .023, 0x836e52, 'wood', 27, 5);
    }
  }
  const stern = [-.446, .375, 2.142, .446, .375, 2.142, .267, -.177, 2.142, 0, -.26, 2.142, -.267, -.177, 2.142];
  p.mesh(surface(stern, [0, 3, 1, 0, 4, 3, 1, 3, 2]), 0x487670, 'wood');
  p.box(0, .379, 2.147, .899, .047, .070, 0xc8b287, 'wood');
  p.box(0, -.101, 2.215, .085, .284, .174, 0x5b5142, 'wood');
  for (const side of [-1, 1]) {
    const pts = boatSections.map(([z, w, y]) => [side * w * .989, y + .009, z]);
    tube(p, pts, .030, 0xcfb993, 'wood', 35, 7);
  }
  for (let i = -3; i <= 3; i++) p.box(i * .137, -.034, .31, .127, .034, 2.51 - Math.abs(i) * .10, oak[(i + 3) % oak.length], 'wood');
  for (const [z, width, y] of [[-1.46, 1.13, .134], [-.58, 1.45, .131], [.71, 1.47, .137], [1.66, 1, .203]]) {
    p.box(0, y, z, width, .047, .208, 0x9c8160, 'wood');
    for (const s of [-1, 1]) p.box(s * width * .341, y - .055, z, .082, .065, .22, 0x6a503a, 'wood');
  }
  p.box(0, .34, -1.95, .46, .043, .205, 0xb29973, 'wood');
  p.rod([0, .052, -.306], [.074, 2.382, -.325], .048, 0x796248, 'wood', 10);
  p.rod([-.29, 2.218, -1.137], [.210, .988, 1.068], .034, 0x917654, 'wood', 9);
  tube(p, [[-.27, 2.191, -1.106], [-.112, 1.875, -.644], [-.049, 1.631, -.172], [.081, 1.296, .396], [.194, 1.014, 1.009]],
    .061, 0xb7a982, 'plaster', 21, 8);
  for (const [a, b, c] of [[-.218, 2.115, -.984], [-.10, 1.87, -.61], [.006, 1.54, .008], [.135, 1.193, .64]])
    p.mesh(lathe([[.064, -.016], [.067, -.01], [.067, .01], [.062, .014]], 11), 0x837554, 'wood', a, b, c);
  for (const end of [[-.683, .268, .682], [.672, .278, .665], [0, .515, -2.050]])
    tube(p, [[.073, 2.288, -.32], [(end[0] + .073) * .49, (end[1] + 2.288) * .50 - .10, (end[2] - .32) * .50], end], .008, 0x948364, 'wood', 10, 5);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    p.sphere(side * .766, .072, .53, .123, .185, .113, 0x9d7856, 'wood');
    p.rod([side * .755, .265, .543], [side * .778, .161, .529], .014, 0x9d8b64, 'wood', 6);
  }
  p.sphere(-1.07, -.004, -3.06, .16, .104, .155, 0xbd7652, 'wood');
  p.cyl(-1.07, .093, -3.06, .028, .041, .066, 0x9e835f, 'wood', 8);
  tube(p, [[0, .572, -2.302], [-.22, .206, -2.619], [-.48, .081, -2.802], [-.77, .050, -2.972], [-1.07, .12, -3.06]],
    .015, 0xad9a73, 'wood', 17, 6);
}
