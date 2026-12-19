import * as T from 'three';

const TAU = 2 * Math.PI;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const floret = new T.SphereGeometry(1, 6, 3);
const goldWashes = [
  [0x9f5028, 0xc37c32, 0xdfa445, 0xe0ae52],
  [0xac602a, 0xce8630, 0xe5aa46, 0xe8b957],
  [0xae652f, 0xcc8a3b, 0xe1a94b, 0xe5b154],
];
const seedTones = [0x553522, 0x65402a, 0x734b2e, 0x855935, 0x94693d];
const pigments = [0xe5ae8a, 0xf2c79f, 0xffffff].map(hex => new T.Color(hex));

function wash(stops, pigment) {
  const shades = stops.map(hex => new T.Color(hex));
  return t => {
    const u = t * (shades.length - 1), i = Math.min(Math.floor(u), shades.length - 2);
    return shades[i].clone().lerp(shades[i + 1], u - i).multiply(pigment);
  };
}

// Build one closed, smoothly shaded skin, then split it into contiguous tint
// bands. worldKit assigns a single color per mesh, so keep the same normals at
// color boundaries; no coplanar overlays, perforated texture, or emissive pass.
function skin(put, rows, sides, point, tint) {
  const positions = [], indices = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i < sides; i++) {
    positions.push(...point(j / rows, i * TAU / sides, j));
    if (j === rows) continue;
    const a = j * sides + i, b = j * sides + (i + 1) % sides;
    indices.push(a, b, a + sides, b, b + sides, a + sides);
  }
  const last = rows * sides, startCap = [], endCap = [];
  for (let i = 1; i < sides - 1; i++) {
    startCap.push(0, i + 1, i);
    endCap.push(last, last + i, last + i + 1);
  }
  const shell = new T.BufferGeometry();
  shell.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  shell.setIndex(indices.concat(startCap, endCap));
  shell.computeVertexNormals();
  for (let j = 0; j < rows; j++) {
    const first = j * sides;
    const band = new T.BufferGeometry();
    for (const key of ['position', 'normal']) {
      band.setAttribute(key, new T.BufferAttribute(shell.attributes[key].array.subarray(first * 3, (first + sides * 2) * 3), 3));
    }
    const faces = indices.slice(first * 6, (first + sides) * 6);
    if (j === 0) faces.push(...startCap);
    if (j === rows - 1) faces.push(...endCap);
    band.setIndex(faces.map(i => i - first));
    put(band, tint((j + .5) / rows, j));
  }
}

// Longitudinal section of a folded ray, green bract, or ordinary leaf. Each
// cross-section encloses an actual thickness and rolls around its midrib.
function blade(put, frame, a, root, length, width, sweep, arch, hook, cup, tint, leaf = false) {
  const c = Math.cos(a), s = Math.sin(a);
  skin(put, leaf ? 14 : 12, 8, (t, phi) => {
    const u = Math.cos(phi), lengthwise = Math.sin(Math.PI * t);
    const shape = leaf
      ? .06 + .93 * Math.sin(Math.PI * t ** .64) ** 1.12 - .054 * t
      : .046 + .94 * lengthwise ** .82 * (.79 + .31 * t) - .038 * t;
    const rib = 1 - u * u, wave = Math.sin(t * 31 + a * 3 + u * .55);
    const roll = sweep * (.22 * t + .78 * t * t);
    const span = roll + u * width * shape * (1 + (leaf ? .09 : .055) * wave);
    const along = length * t - Math.abs(u) * width * .22 * lengthwise * (1 - t);
    const depth = arch * lengthwise + hook * t ** 3 + lengthwise * (
      cup * rib + cup * .56 * Math.sin(3.1 * t + a) * u + cup * .23 * wave * u * u
    ) + Math.sin(phi) * width * (.026 + .105 * shape);
    return frame(root[0] + c * along - s * span, root[1] + s * along + c * span, root[2] + depth);
  }, tint);
}

const discTop = d => .205 - .102 * (d / .439) ** 2;
const headRings = [
  [.046, -.333], [.115, -.314], [.201, -.280], [.305, -.224], [.381, -.155],
  [.430, -.080], [.453, -.021], [.451, .050],
  ...[.439, .412, .367, .309, .237, .161, .084, .016].map(d => [d, discTop(d)]),
];
const diskBark = [0x46552b, 0x52602e, 0x626630, 0x756733, 0x846430, 0x87542d, 0x895932, 0x956439,
  0x8b5c33, 0x80512f, 0x75472c, 0x6e422a, 0x653c26, 0x603825, 0x593524];

export function sunWheel(k, x, base, z, r, count) {
  // A local seed gives the five flowers different bows without touching the
  // map's placement RNG. In this local frame +Z faces the playable south lane.
  let state = (Math.imul(Math.round(x * 100), 1597334677) ^ Math.imul(Math.round(z * 100), 3812015801)) >>> 0;
  const rng = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const put = (geometry, color) => k.mesh(geometry, x, base, z, r, r, r, 0, Math.PI, 0, color, 'leaf');
  const outer = Math.min(18, Math.max(8, count | 0));
  const phase = TAU * rng(), yaw = (rng() - .5) * .51, pitch = .14 + .15 * rng();
  const headRotation = new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, 0, 'YXZ'));
  const headPoint = new T.Vector3();
  const head = (u, v, w) => {
    headPoint.set(u, v, w).applyQuaternion(headRotation);
    return [headPoint.x, headPoint.y + 1.125, headPoint.z];
  };
  const identity = (u, v, w) => [u, v, w];

  const bend = .12 + .24 * rng(), lean = rng() < .5 ? -1 : 1;
  const [neckX, neckY, neckZ] = head(0, 0, -.326);
  const stem = t => [neckX * t + lean * bend * (1 - t) * Math.cos(t * 4),
    neckY * t, neckZ * t - .16 * Math.sin(Math.PI * t) - .08 * (1 - t)];
  const sage = wash([0x3b4928, 0x536331, 0x68763a], pigments[2]);
  skin(put, 17, 12, (t, phi) => {
    const [u, v, w] = stem(t);
    const radius = (.074 * (1 - t) + .039 * t + .021 * t ** 8) * (1 + .07 * Math.sin(phi * 5 + t * 2));
    return [u + radius * Math.cos(phi), v, w - radius * Math.sin(phi)];
  }, sage);

  for (const [t, side, length, width, rise, twist] of [
    [.27, 1, .72, .204, .52, .27], [.43, -1, .84, .226, .34, -.28],
    [.60, 1, .57, .170, .68, -.32], [.72, -1, .42, .142, .66, .16],
  ]) {
    const root = stem(t), a = side > 0 ? rise : Math.PI - rise;
    const petiole = .135;
    const leafRoot = [root[0] + Math.cos(a) * petiole, root[1] + Math.sin(a) * petiole, root[2] + twist * .22];
    skin(put, 4, 8, (u, phi) => {
      const h = .023 - .008 * u, s = Math.cos(phi) * h;
      return [T.MathUtils.lerp(root[0], leafRoot[0], u) - Math.sin(a) * s,
        T.MathUtils.lerp(root[1], leafRoot[1], u) + Math.cos(a) * s,
        T.MathUtils.lerp(root[2], leafRoot[2], u) + Math.sin(phi) * h];
    }, sage);
    const green = wash(side > 0 ? [0x42572b, 0x698041, 0x617237] : [0x394e2c, 0x5b763b, 0x64733b], pigments[2]);
    blade(put, identity, a, leafRoot, length, width, -side * .15, twist * .52, twist, .098, green, true);
  }

  // The back is a cupped green receptacle and swept, overlapping sepals,
  // distinct from both the golden rays and the seeded front.
  skin(put, headRings.length - 1, 48, (_t, a, j) => {
    const [d, depth] = headRings[j];
    const outline = 1 + .024 * Math.sin(3 * a + phase) + .012 * Math.cos(5 * a - phase);
    return head(d * outline * Math.cos(a), d * .977 * outline * Math.sin(a), depth + d * .024 * Math.sin(2 * a));
  }, (_t, j) => diskBark[j]);
  const bract = wash([0x40582a, 0x586933, 0x707638, 0x7d7a42], pigments[2]);
  for (let i = 0; i < 12; i++) {
    const a = phase + TAU * i / 12 + (rng() - .5) * .15;
    blade(put, head, a, [.11 * Math.cos(a), .11 * Math.sin(a), -.308],
      .32 + .17 * rng(), .077 + .038 * rng(), .043, -.061, .11, -.041, bract);
  }

  // Long brushstroke rays on the outside, curled and shorter at the heart.
  // Independent changes in length, roll, and depth break the stamped outline.
  const rings = [
    [outer, .323, -.128, .659, 1, -.054],
    [Math.round(outer * .78), .351, -.061, .532, .89, .027],
    [Math.round(outer * .56), .367, .013, .346, .72, .061],
  ];
  for (const [j, [n, root, depth, length, width, arch]] of rings.entries()) {
    for (let i = 0; i < n; i++) {
      const a = phase + TAU * (i + j * .47 + (rng() - .5) * .54) / n;
      const size = length * (.85 + .25 * rng() + .085 * Math.sin(3 * a + phase));
      const tint = wash(goldWashes[j], pigments[Math.floor(rng() * pigments.length)]);
      blade(put, head, a, [root * Math.cos(a), root * Math.sin(a), depth + .022 * (rng() - .5)],
        size, width * (.086 + .042 * rng()) * Math.sqrt(18 / n), (rng() - .33) * .24,
        arch + .071 * (rng() - .5), .32 * (rng() - .48), .038 + .032 * rng(), tint);
    }
  }

  // Golden-angle phyllotaxis creates interlaced seed spirals in relief. Dark,
  // neighboring clay tones keep the pattern legible without high-contrast dots.
  const seedCount = 76 + outer * 8;
  const facing = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI).multiply(headRotation);
  const spin = new T.Quaternion(), rotation = new T.Euler(), front = new T.Vector3(0, 0, 1);
  for (let i = 0; i < seedCount; i++) {
    const a = phase + i * goldenAngle, d = .429 * Math.sqrt((i + .45) / seedCount);
    const u = d * Math.cos(a), v = d * .977 * Math.sin(a);
    const [sx, sy, sz] = head(u, v, discTop(d) + d * .024 * Math.sin(2 * a) + .006);
    const size = .026 * Math.sqrt(200 / seedCount) * (.84 + .19 * rng() + .13 * d / .429);
    const streak = 1.95 * d / .429 + .63 * Math.sin(3 * a - d * 21) + rng() * 1.5;
    const color = seedTones[Math.min(seedTones.length - 1, Math.max(0, Math.round(streak)))];
    spin.setFromAxisAngle(front, a + .29).premultiply(facing);
    rotation.setFromQuaternion(spin);
    k.mesh(floret, x - r * sx, base + r * sy, z - r * sz, r * size, r * size * .77, r * size * .59,
      rotation.x, rotation.y, rotation.z, color, 'leaf');
  }
}
