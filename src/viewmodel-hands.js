import * as THREE from 'three';
import {
  addGlowTube,
  glowAuraMaterial,
  glowCoreMaterial,
  holoPanelMaterial,
  studioFinish,
} from './weapon-fx.js';

const UP = new THREE.Vector3(0, 1, 0);

// Hand materials are procedural. Share vertices across the wrap instead of
// splitting the normals at a UV seam. Rings progress along +Y, from +X to +Z.
function shell(rings, endY) {
  const n = rings[0].length;
  const last = (rings.length - 1) * n;
  const points = rings.flat(2);
  const indices = [];
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % n ? i + 1 : i + 1 - n;
    indices.push(i, i + n, j + n, i, j + n, j);
  }
  for (const base of [0, last]) {
    const ring = rings[base / n];
    const center = points.length / 3;
    for (let axis = 0; axis < 3; axis++) {
      const average = ring.reduce((sum, p) => sum + p[axis], 0) / n;
      points.push(axis === 1 && base === last ? endY ?? average : average);
    }
    for (let i = 0; i < n; i++) {
      const a = base + i, b = base + (i + 1) % n;
      if (base === 0) indices.push(center, a, b);
      else indices.push(center, b, a);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted anatomical palm in canonical hand-local space:
// +Y = distal (toward fingertips), +Z = dorsal (back of hand), +X = radial on the left hand, mirrored for the right.
const palmSections = [
  // [y, halfWidthX, thickBackZ, thickPalmZ, offsetX, offsetZ, arch]
  [-0.058, 0.031, 0.017, 0.017,  0.000,  0.000, 0.001], // Wrist collar
  [-0.040, 0.036, 0.019, 0.021,  0.004, -0.001, 0.002], // Carpal heel
  [-0.018, 0.043, 0.020, 0.025,  0.009, -0.002, 0.003], // Thenar bulge (thumb muscle)
  [ 0.006, 0.046, 0.020, 0.023,  0.007, -0.001, 0.004], // Mid palm
  [ 0.028, 0.045, 0.019, 0.019,  0.003,  0.001, 0.005], // Upper metacarpal
  [ 0.046, 0.043, 0.017, 0.015,  0.000,  0.002, 0.005], // Knuckle ridge
  [ 0.056, 0.036, 0.011, 0.010, -0.001,  0.001, 0.003], // Interdigital bevel
];

function buildPalmGeometry(mirror = 1) {
  const segs = 16;
  const rings = palmSections.map(([y, rx, zb, zp, ox, oz, arch]) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Squared-off anatomical cross-section (flatter palm and subtly arched back).
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.84) * rx + ox;
      const baseZ = (sa >= 0 ? zb : zp) * Math.sign(sa) * Math.pow(Math.abs(sa), 0.88);
      // Slight palm concavity on volar side + metacarpal dorsal arch.
      const cup = sa < 0 ? 0.0035 * (1 - ca * ca) : arch * (1 - ca * ca);
      // Subtle thenar muscle pad on +X volar side near lower palm.
      const thenar = (y > -0.044 && y < 0.015 && ca > 0.15 && sa < 0.1) ? -0.0055 * ca * (1 - Math.abs(y + 0.015) / 0.032) : 0;
      const sz = baseZ + oz + cup + thenar;
      ring.push([sx * mirror, y, sz]);
    }
    if (mirror < 0) ring.reverse();
    return ring;
  });
  return shell(rings);
}

// Keep the joint center at the bone endpoint. The rolled surface extends
// around that pivot so the next segment can curl without opening a wedge.
function buildPhalanxGeometry(rBase, rTip, len, flat = 0.86, tipRound = false, hem = false) {
  const rows = tipRound
    ? [[0, rBase], [len * 0.24, rBase * 0.88], [len * 0.5, (rBase + rTip) * 0.44],
       [len * 0.72, THREE.MathUtils.lerp(rBase, rTip, 0.72) * 0.82]]
    : [[0, rBase], [len * 0.46, (rBase + rTip) * 0.46], [len * 0.84, rTip * 0.96], [len, rTip]];
  if (hem) rows.splice(2, 1, [len*.74, rTip*.98], [len*.80, rTip*1.08], [len*.9, rTip*1.07]);
  const [neck, radius] = rows.at(-1);
  const depth = tipRound ? len - neck : radius * flat;
  for (const angle of [Math.PI / 6, Math.PI / 3, Math.PI * 0.43]) {
    rows.push([neck + depth * Math.sin(angle), radius * Math.cos(angle)]);
  }
  const rings = rows.map(([y, r]) => Array.from({ length: 12 }, (_, i) => {
    const a = Math.PI * i / 6;
    return [Math.cos(a) * r, y, Math.sin(a) * r * flat];
  }));
  const geo = shell(rings, neck + depth);
  if (hem) {
    const shades = [], tint = new THREE.Color();
    for (const color of [0x191e25,0x333c4b,0x1b212b,0x64504b,0x292e37,0x241d20,0x19171b,0x19171b,0x19171b]) {
      tint.setHex(color);
      for (let i=0; i<12; i++) shades.push(tint.r,tint.g,tint.b);
    }
    shades.push(0,0,0,0,0,0);
    geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  }
  return geo;
}

// A low curved shield with tucked corners; the long edges follow finger curvature.
function fingerShield(width, height, depth) {
  const rings = [[-0.50, 0.55, 0.55], [-0.37, 1, 1], [0.29, 0.92, 0.96], [0.50, 0.61, 0.48]]
    .map(([y, w, h]) => Array.from({ length: 8 }, (_, i) => {
      const a = Math.PI * i / 4;
      const x = Math.cos(a) * w;
      return [x * width * 0.5, y * height, (Math.sin(a) * h * 0.5 - x * x * 0.47) * depth];
    }));
  return shell(rings);
}

// Anatomical curved fingernail conforming flush to the tapered dorsal surface of the fingertip.
function buildCurvedNailGeometry(rBase, rTip, len, flat = 0.84) {
  const uSteps = 6;
  const vSteps = 4;
  const positions = [];
  const uvs = [];
  const indices = [];

  const radiusAt = (t) => {
    const bodyT = Math.min(t, 0.72);
    const scale = THREE.MathUtils.lerp(1.0, 0.82, bodyT / 0.72);
    let r = THREE.MathUtils.lerp(rBase, rTip, bodyT) * scale;
    if (t > 0.72) {
      const u = THREE.MathUtils.clamp((t - 0.72) / 0.28, 0, 1);
      r *= Math.sqrt(Math.max(0.08, 1 - u * u * 0.88));
    }
    return r;
  };

  const tStart = 0.42;
  const tEnd = 0.86;
  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    const t = THREE.MathUtils.lerp(tStart, tEnd, v);
    const y = t * len;
    const r = radiusAt(t);
    const halfArc = 0.62 * Math.sin(THREE.MathUtils.clamp(v * 0.86 + 0.07, 0.05, 0.95) * Math.PI) ** 0.35;
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const ang = Math.PI / 2 + (u * 2 - 1) * halfArc;
      const edgeTuck = Math.cos((u * 2 - 1) * (Math.PI / 2)) * 0.00055 - 0.00018;
      positions.push(Math.cos(ang) * (r + edgeTuck), y, Math.sin(ang) * (r * flat + edgeTuck));
      uvs.push(u, v);
    }
  }
  const stride = uSteps + 1;
  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted organic thenar eminence bridging the wrist/radial palm into the ~45deg forward-sloping thumb metacarpal.
function buildThenarBlendGeometry(mirror = 1) {
  const sections = [
    [0.014, -0.046, -0.005, 0.017, 0.015],
    [0.026, -0.033, -0.011, 0.020, 0.017],
    [0.035, -0.019, -0.017, 0.019, 0.016],
    [0.040, -0.005, -0.024, 0.016, 0.014],
    [0.043,  0.008, -0.030, 0.011, 0.010],
  ];
  const segs = 14;
  const rings = sections.map(([cx, cy, cz, rx, rz]) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push([
        (cx + Math.cos(a) * rx) * mirror,
        cy + Math.sin(a) * rz * 0.42,
        cz + Math.sin(a) * rz,
      ]);
    }
    if (mirror < 0) ring.reverse();
    return ring;
  });
  return shell(rings);
}

// The band edges are rows of the sleeve itself. They taper with the arm and
// stay attached during animation, including when seen edge-on in inspection.
function buildForearmGeometry(style, mirror, extend) {
  const rows = extend ? [[-0.70, 0, 0.009, 1]] : [];
  const wrapped = style === 'shadow';
  const steps = wrapped ? 9 : style === 'luminous' ? 10 : 20;
  for (let i = 0; i <= steps; i++) rows.push([i / steps * (wrapped ? 0.47 : 1), 0, 0, 1]);
  if (wrapped) {
    // [along sleeve, diagonal, relief, lightness]. Tuck the cloth into each hem.
    for (const [mid, tilt] of [[0.55, 0.026], [0.66, -0.023], [0.77, 0.022]]) {
      rows.push([mid - 0.027, tilt, -0.001, 0.48], [mid - 0.019, tilt, 0.002, 1.7],
        [mid - 0.013, tilt, 0.003, 2.4], [mid + 0.014, tilt, 0.003, 1.8],
        [mid + 0.019, tilt, 0.002, 2.2], [mid + 0.025, tilt, -0.001, 0.55]);
    }
    rows.push([0.83, 0, 0, 1], [0.94, 0, 0, 1], [1, 0, 0, 1]);
  }
  const shades = [];
  const segments = style === 'luminous' ? 16 : 20;
  const rings = rows.map(([height, tilt, relief, tint]) => Array.from({ length: segments }, (_, i) => {
    const a = i * 2 * Math.PI / segments;
    const ca = Math.cos(a), sa = Math.sin(a);
    const along = height + tilt * ca * mirror;
    const t = Math.max(0, along);
    const rx = THREE.MathUtils.lerp(0.062, 0.033, Math.pow(t, 0.82)) * (1 + 0.08 * Math.sin(t * Math.PI));
    let fold = 0.01 * Math.cos(t * 14);
    if (style === 'tactical') {
      const bunch = Math.exp(-Math.pow((t - 0.74) / 0.14, 2));
      fold = (0.025 + 0.055 * bunch) * Math.sin(t * 28 + Math.cos(a * 2 + t * 5) * 1.4);
    } else if (wrapped) {
      fold = 0.034 * Math.sin(t * 25 + Math.sin(a * 2 + t * 4) * 1.65);
      const facing = Math.max(0,ca*mirror);
      const binding = relief === .003 && facing > .92;
      if (binding) shades.push(12,1.55,1.26);
      else shades.push(tint,tint*1.07,tint*1.13);
    }
    return [
      ca * (rx * (1 + fold) + relief) - mirror * 0.015 * Math.sin(t * Math.PI),
      along,
      sa * (rx * 0.82 * (1 + fold * 0.85) + relief) + 0.008 * Math.sin(t * Math.PI),
    ];
  }));
  const geo = shell(rings);
  if (wrapped) {
    shades.push(1, 1, 1, 1, 1, 1);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  }
  return geo;
}

// One fitted surface across all four metacarpals. Height and lightness
// are sampled separately so each crease still reads at gameplay scale.
const inlays = {
  shadow:   { base: 0x333e4a, pad: 0x45505e, welt: 0xcd3e39, thread: 0xd5987f, trough: 0x131721 },
  tactical: { base: 0x455248, pad: 0x596873, welt: 0x939e88, thread: 0xe0c494, trough: 0x1d2828 },
  luminous: { base: 0xc7d6e1, pad: 0xf0f6fa, welt: 0x36ddff, thread: 0x87f9ff, trough: 0x2b414d },
};

function buildDorsal(group, style, mirror, finish, light) {
  const colors = inlays[style] ?? inlays.tactical, luminous = style === 'luminous';
  const vertices = [], indices = [], shades = [];
  // y, fraction of palm width, lift at the crown, finish, lightness.
  // Narrow double rows form the recessed piping below the knuckles.
  const rows = [
    [-.040, .60, -.0030, 'trough', 1],
    [-.033, .67,  .0014, 'base', .78],
    [-.026, .73,  .0020, 'base', 1],
    [-.017, .78,  .0010, 'trough', 1],
    [-.013, .80,  .0029, 'base', .98],
    [ .008, .85,  .0039, 'base', 1.08],
    [ .012, .87,  .0022, 'trough', 1],
    [ .014, .88,  .0023, 'welt', .85],
    [ .016, .89,  .0024, 'welt', 1.35],
    [ .019, .90,  .0016, 'trough', 1],
    [ .027, .92,  .0030, 'base', 1],
    [ .030, .93,  .0015, 'trough', 1],
    [ .034, .95,  .0047, 'pad', .86],
    [ .041, .95,  .0068, 'pad', 1.2],
    [ .048, .93,  .0040, 'pad', .77],
    [ .053, .91, -.0030, 'trough', 1],
  ];
  const stride = 25;
  const color = new THREE.Color();
  for (let r = 0; r < rows.length; r++) {
    const [height, width, depth, tone, gain] = rows[r];
    const knuckle = THREE.MathUtils.smoothstep(height,.014,.042);
    for (let col = 0; col < stride; col++) {
      const u = col / 12 - 1, edge = Math.abs(u);
      const t = 1 - Math.abs(col % 6 - 3) / 3;
      const crown = luminous ? Math.min(1, 2*t) : Math.sin(Math.PI * t / 2);
      // The little-finger side dips earlier. The transverse seam follows
      // the wrist, then rises toward the central pair of knuckles.
      const y = height + (.006 - .0035 * knuckle) * (1 - (u-.15)**2)
        - .002 * knuckle + .0012 * crown;
      const x = u * width;
      const cosine = Math.abs(x)**(1/.84);
      const sin2 = 1 - cosine * cosine;
      const upper = palmSections.findIndex(row => row[0] >= y);
      const a = palmSections[upper - 1], b = palmSections[upper];
      const f = (y - a[0]) / (b[0] - a[0]);
      const value = i => THREE.MathUtils.lerp(a[i], b[i], f);
      const back = value(2) * sin2**.44 + value(5) + value(6) * sin2;
      // Bury the cut edge in the glove. Internal troughs stay above the
      // palm so that movement and oblique viewing angles cannot reveal gaps.
      const lift = edge === 1 ? -.003 : depth > 0 ? .0007 + (depth-.0007) * crown : depth;
      vertices.push((value(4) + x * value(1)) * mirror, y, back + lift);
      const piping = tone === 'welt' && (luminous || edge >= .25);
      const material = piping || tone !== 'welt' ? tone : 'base';
      color.setHex(t === 0 ? colors.trough : colors[material]);
      color.multiplyScalar(gain * (.52 + .48*crown));
      shades.push(color.r, color.g, color.b);
      if (r && col) {
        const i = vertices.length / 3 - stride - 2;
        indices.push(i,i+1,i+stride, i+1,i+stride+1,i+stride);
      }
    }
  }

  // Short thread runs follow the actual vertices along both side seams.
  // Keeping them in this buffer avoids separate draw calls for stitches.
  if (!luminous) for (const col of [1, stride-2]) {
    color.setHex(colors.thread);
    for (let r = 1; r < rows.length - 2; r++) {
      const v = 3 * (r*stride + col);
      const stitches = Math.max(1, Math.round((vertices[v+3*stride+1]-vertices[v+1])/.005));
      for (let i = 0; i < stitches; i++) {
        const start = vertices.length / 3;
        for (const dt of [.13,.78]) for (const dx of [-.00048,.00048]) {
          const at = d => THREE.MathUtils.lerp(vertices[v+d],vertices[v+3*stride+d], (i+dt)/stitches);
          vertices.push(at(0)+dx*mirror, at(1), at(2)+.00076);
          shades.push(color.r,color.g,color.b);
        }
        indices.push(start,start+1,start+2, start+1,start+3,start+2);
      }
    }
  }
  if (mirror < 0) indices.reverse();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, finish));

  // Keep the ceramic glove's pulsing channels in the two outside grooves.
  // The ribbons sample the same grid as the plates, including their arch.
  if (luminous) {
    const rail = [], uv = [], triangles = [];
    for (const col of [6,18]) {
      for (let row = 1; row <= 7; row++) {
        const i = (row*stride + col)*3;
        const n = rail.length / 3;
        for (const edge of [-1,1]) {
          rail.push(vertices[i]+edge*.0013, vertices[i+1], vertices[i+2]+.0011);
          uv.push((row-1)/6, edge > 0 ? 1 : 0);
        }
        if (row > 1) triangles.push(n-2,n-1,n, n-1,n+1,n);
      }
    }
    const channels = new THREE.BufferGeometry();
    channels.setAttribute('position',new THREE.Float32BufferAttribute(rail,3));
    channels.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    channels.setIndex(triangles);
    channels.computeVertexNormals();
    group.add(new THREE.Mesh(channels,light));
  }
}

// A tapered welt rolls over the edge of the sleeve. Its seam and two
// breaks in the colored binding are baked into the same vertex grid.
function buildCuff(style, mirror) {
  const colors = inlays[style] ?? inlays.tactical, shadow = style === 'shadow';
  const rows = [
    [.825, .039, 'trough'], [.842, .045, 'base'], [.857, .044, 'pad'],
    ...(shadow ? [[.885, .041, 'base'], [.895, .042, 'trough'],
      [.913, .043, 'pad'], [.936, .042, 'base']] : []),
    [.951, .041, 'welt'], [.962, .041, 'welt'], [.979, .036, 'trough'],
  ];
  const shades = [], tint = new THREE.Color();
  const rings = rows.map(([y,r,part]) => Array.from({length:16}, (_,i) => {
    const a = i * Math.PI/8;
    const accent = part === 'welt' && (i%8 === 0 || i%8 === 4);
    const f = accent ? 'trough' : part;
    tint.setHex(colors[f]);
    shades.push(tint.r,tint.g,tint.b);
    return [Math.cos(a)*r, y + mirror * Math.sin(a*2) * .007, Math.sin(a)*r*.82];
  }));
  shades.push(0,0,0,0,0,0);
  const geo = shell(rings);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  return geo;
}

// Soft occlusion at the glove opening and warm color around the flexion
// creases. Apply once at build time, never during pose interpolation.
function shadeSkin(geo, length, isTip) {
  const pos = geo.attributes.position, shades = [];
  for (let i=0; i<pos.count; i++) {
    const t = pos.getY(i)/length;
    const exposure = THREE.MathUtils.smoothstep(t,0,.47);
    const warmth = isTip ? t*t : Math.exp(-((t-.88)**2)/.015);
    const value = THREE.MathUtils.lerp(isTip ? .81 : .43, 1, exposure);
    shades.push(value, value*(1-.18*warmth), value*(1-.13*warmth));
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  return geo;
}

function makePalette(style, clock) {
  if (style === 'luminous') {
    return {
      palm: studioFinish(0x232c35, 0.68, 0.16, { surface: 0, strength: 0.24, reflection: 0.36, rimTint: 0x56ecff }),
      back: studioFinish(0xdbe3ea, 0.26, 0.14, { surface: 0, strength: 0.12, clearcoat: 0.82, reflection: 0.62, rimTint: 0x62f2ff }),
      armor: studioFinish(0xe6eef4, 0.22, 0.22, { surface: 0, strength: 0.10, clearcoat: 0.88, reflection: 0.68, rimTint: 0x6ff5ff }),
      joint: studioFinish(0x3a4854, 0.34, 0.72, { surface: 1, strength: 0.22, reflection: 0.75, rimTint: 0x8ef5ff }),
      trim: studioFinish(0x9fb3c2, 0.24, 0.84, { surface: 1, strength: 0.18, reflection: 0.85 }),
      sleeve: studioFinish(0x202730, 0.56, 0.18, { surface: 2, strength: 0.34, reflection: 0.36, rimTint: 0x5ceeff }),
      cuff: studioFinish(0xd5dee6, 0.28, 0.20, { surface: 0, strength: 0.12, clearcoat: 0.76, reflection: 0.60 }),
      accentCore: glowCoreMaterial(clock, 0xe8ffff, 0x38e8ff, 2.8, 1.75),
      accentAura: glowAuraMaterial(clock, 0x36e6ff, 0.44, 2.8),
      wristHolo: holoPanelMaterial(clock, 0x4ef2ff, 1),
      skin: null,
      nail: null,
      tape: null,
    };
  }
  if (style === 'shadow') {
    return {
      palm: studioFinish(0x1b1f24, 0.78, 0.08, { surface: 0, strength: 0.30, reflection: 0.24, rimTint: 0xff5a6f }),
      back: studioFinish(0x1f242b, 0.64, 0.16, { surface: 2, strength: 0.38, reflection: 0.38, rimTint: 0xff6b7a }),
      armor: studioFinish(0x232933, 0.42, 0.34, { surface: 2, strength: 0.42, clearcoat: 0.35, reflection: 0.56, rimTint: 0xff5e72 }),
      joint: studioFinish(0x313842, 0.52, 0.46, { surface: 1, strength: 0.24, reflection: 0.52 }),
      trim: studioFinish(0xb24a3c, 0.36, 0.68, { surface: 1, strength: 0.20, reflection: 0.68, rimTint: 0xff7060 }),
      sleeve: studioFinish(0x1a1e24, 0.74, 0.08, { surface: 3, strength: 0.34, reflection: 0.24, rimTint: 0x70b8ff }),
      cuff: studioFinish(0x282f38, 0.46, 0.44, { surface: 1, strength: 0.22, reflection: 0.52 }),
      accentCore: glowCoreMaterial(clock, 0xffd0c0, 0xff2f4a, 2.3, 1.55),
      accentAura: glowAuraMaterial(clock, 0xff3048, 0.36, 2.3),
      wristHolo: null,
      skin: studioFinish(0xd5a488, 0.56, 0.0, { surface: 5, strength: 0.18, reflection: 0.16, rimTint: 0x90d0ff, warmTint: 0xffbf9a }),
      nail: studioFinish(0xe5c3b2, 0.34, 0.04, { surface: 0, strength: 0.08, clearcoat: 0.4, reflection: 0.26 }),
      tape: studioFinish(0x2b3037, 0.88, 0.0, { surface: 3, strength: 0.38, reflection: 0.12 }),
    };
  }
  // 'tactical' (H1 - CS:GO realistic spec-ops)
  return {
    palm: studioFinish(0x252b30, 0.76, 0.06, { surface: 0, strength: 0.34, reflection: 0.26 }),
    back: studioFinish(0x2b3238, 0.68, 0.08, { surface: 3, strength: 0.38, reflection: 0.30 }),
    armor: studioFinish(0x4a555e, 0.38, 0.54, { surface: 1, strength: 0.28, reflection: 0.64, rimTint: 0x9bd6ff }),
    joint: studioFinish(0x364048, 0.56, 0.28, { surface: 0, strength: 0.24, reflection: 0.38 }),
    trim: studioFinish(0x7c8a92, 0.42, 0.66, { surface: 1, strength: 0.22, reflection: 0.64 }),
    sleeve: studioFinish(0x3e4a44, 0.78, 0.04, { surface: 3, strength: 0.44, reflection: 0.18 }),
    cuff: studioFinish(0x2b3438, 0.66, 0.16, { surface: 0, strength: 0.26, reflection: 0.30 }),
    accentCore: glowCoreMaterial(clock, 0xfff0c8, 0xff9a38, 1.5, 1.35),
    accentAura: glowAuraMaterial(clock, 0xff9935, 0.30, 1.5),
    wristHolo: null,
    skin: null,
    nail: null,
    tape: null,
  };
}

// Finger specs in canonical hand space (+Y distal, +Z dorsal, +X radial for left hand).
const FINGER_SPECS = [
  { name: 'Index',  x:  0.030, y: 0.050, z: 0.002, r: 0.0112, len: [0.037, 0.025, 0.021], splay:  0.07 },
  { name: 'Middle', x:  0.009, y: 0.054, z: 0.004, r: 0.0118, len: [0.042, 0.028, 0.022], splay:  0.01 },
  { name: 'Ring',   x: -0.013, y: 0.050, z: 0.002, r: 0.0110, len: [0.038, 0.025, 0.020], splay: -0.05 },
  { name: 'Pinky',  x: -0.032, y: 0.042, z: -0.001, r: 0.0095, len: [0.030, 0.020, 0.017], splay: -0.11 },
];

const supportPose = {
  Index:  { mcp: .26, pip: .36, dip: .24, splay: .06 },
  Middle: { mcp: .34, pip: .53, dip: .34, splay: .02 },
  Ring:   { mcp: .40, pip: .55, dip: .40, splay: -.04 },
  Pinky:  { mcp: .46, pip: .57, dip: .44, splay: -.1 },
  Thumb:  { cmcX: .41, cmcY: .69, cmcZ: -.97, mcp: .04, mcpOpp: .18, ip: -.25 },
};

export const HAND_POSES = Object.freeze({
  relaxed: {
    Index:  { mcp: 0.34, pip: 0.42, dip: 0.25, splay:  0.08 },
    Middle: { mcp: 0.40, pip: 0.48, dip: 0.28, splay:  0.01 },
    Ring:   { mcp: 0.48, pip: 0.56, dip: 0.34, splay: -0.05 },
    Pinky:  { mcp: 0.56, pip: 0.62, dip: 0.38, splay: -0.11 },
    Thumb:  { cmcX: 0.38, cmcY: 0.42, cmcZ: 0.44, mcp: 0.24, ip: 0.22 },
  },
  // Mathematically verified OBB zero-clipping CS2 diagonal overhand saber grip on butterfly knife.
  knifeGrip: {
    Index:  { mcp: 1.05, pip: 1.42, dip: 0.68, splay:  0.04 },
    Middle: { mcp: 1.37, pip: 1.42, dip: 0.40, splay:  0.00 },
    Ring:   { mcp: 1.41, pip: 1.26, dip: 0.56, splay: -0.03 },
    Pinky:  { mcp: 1.37, pip: 1.10, dip: 0.52, splay: -0.06 },
    Thumb:  { cmcX: 0.80, cmcY: 0.01, cmcZ: -0.15, mcpOpp: -2.84, mcp: 0.65, ip: 0.40, mcpRoll: 0.00 },
  },
  // Heavy thrust saber lock: fingers cinch solidly, thumb drives forward along outer spine bolster.
  knifeThrust: {
    Index:  { mcp: 1.07, pip: 1.44, dip: 0.68, splay:  0.03 },
    Middle: { mcp: 1.38, pip: 1.44, dip: 0.42, splay:  0.00 },
    Ring:   { mcp: 1.42, pip: 1.28, dip: 0.58, splay: -0.03 },
    Pinky:  { mcp: 1.38, pip: 1.12, dip: 0.54, splay: -0.06 },
    Thumb:  { cmcX: 0.78, cmcY: 0.02, cmcZ: -0.18, mcpOpp: -2.88, mcp: 0.60, ip: 0.34, mcpRoll: 0.00 },
  },
  // CS:GO Y2K Thumb Rollover pinch: thumb + index guide rollover outside palm, lower 3 fingers open flat & clear!
  knifePinch: {
    Index:  { mcp: 0.36, pip: 0.50, dip: 0.28, splay:  0.14 },
    Middle: { mcp: -0.04, pip: 0.08, dip: 0.06, splay: -0.04 },
    Ring:   { mcp: -0.06, pip: 0.08, dip: 0.06, splay: -0.12 },
    Pinky:  { mcp: -0.08, pip: 0.08, dip: 0.06, splay: -0.20 },
    Thumb:  { cmcX: 0.52, cmcY: 0.18, cmcZ: -0.16, mcpOpp: -0.35, mcp: 0.24, ip: 0.18, mcpRoll: 0.04 },
  },
  // Open splayed flourish during inspect continuous Chaplin / index-knuckle twirl.
  knifeSplay: {
    Index:  { mcp: 0.14, pip: 0.18, dip: 0.10, splay:  0.15 },
    Middle: { mcp: 0.08, pip: 0.14, dip: 0.06, splay:  0.02 },
    Ring:   { mcp: -0.02, pip: 0.12, dip: 0.06, splay: -0.10 },
    Pinky:  { mcp: -0.06, pip: 0.12, dip: 0.06, splay: -0.18 },
    Thumb:  { cmcX: 0.42, cmcY: 0.12, cmcZ: -0.24, mcpOpp: -0.20, mcp: 0.18, ip: 0.14, mcpRoll: 0.00 },
  },
  // Tight icepick reverse-grip fist (retained for backward compatibility).
  knifeReverse: {
    Index:  { mcp: 1.26, pip: 1.38, dip: 0.66, splay:  0.02 },
    Middle: { mcp: 1.28, pip: 1.40, dip: 0.66, splay:  0.00 },
    Ring:   { mcp: 1.28, pip: 1.38, dip: 0.62, splay: -0.02 },
    Pinky:  { mcp: 1.22, pip: 1.30, dip: 0.56, splay: -0.05 },
    Thumb:  { cmcX: 0.16, cmcY: 0.52, cmcZ: 0.42, mcpOpp: 0.00, mcp: 0.54, ip: 0.50, mcpRoll: 0.00 },
  },
  gunRight: {
    Index:  { mcp: .08, pip: .47, dip: .68, splay: .01 },
    Middle: { mcp: .84, pip: 1.06, dip: 1.03, splay: -.045 },
    Ring:   { mcp: .94, pip: .85, dip: .89, splay: .005 },
    Pinky:  { mcp: 1.05, pip: .65, dip: .55, splay: .01 },
    Thumb:  { cmcX: .91, cmcY: -.24, cmcZ: -.008, mcp: .19, mcpOpp: -3.32, ip: 1.18 },
  },
  // Two support silhouettes. The thumb stays on the outside plane of the glove.
  gunLeftForegrip: {
    Index:  { mcp: .69, pip: 1.30, dip: .72, splay: .04 },
    Middle: { mcp: .78, pip: 1.30, dip: .78, splay: .01 },
    Ring:   { mcp: .83, pip: 1.24, dip: .75, splay: -.04 },
    Pinky:  { mcp: .90, pip: 1.18, dip: .67, splay: -.09 },
    Thumb:  { cmcX: -.23, cmcY: .71, cmcZ: -.26, mcp: .70, mcpOpp: 1.11, ip: .23 },
  },
  gunLeftHandguard: supportPose,
  gunLeft: supportPose,
  gunReload: {
    Index:  { mcp: .5, pip: 1.2, dip: .57, splay: .15 },
    Middle: { mcp: .64, pip: 1.21, dip: .85, splay: .06 },
    Ring:   { mcp: .56, pip: 1.22, dip: .59, splay: -.01 },
    Pinky:  { mcp: .55, pip: .76, dip: .52, splay: -.07 },
    Thumb:  { cmcX: -.39, cmcY: .24, cmcZ: -.6, mcp: .54, mcpOpp: .72, ip: .60 },
  },
  // Left hand balanced combat pose during butterfly knife usage.
  knifeLeftIdle: {
    Index:  { mcp: 0.30, pip: 0.38, dip: 0.20, splay:  0.10 },
    Middle: { mcp: 0.36, pip: 0.44, dip: 0.24, splay:  0.02 },
    Ring:   { mcp: 0.46, pip: 0.54, dip: 0.30, splay: -0.06 },
    Pinky:  { mcp: 0.56, pip: 0.62, dip: 0.34, splay: -0.14 },
    Thumb:  { cmcX: 0.46, cmcY: 0.24, cmcZ: -0.34, mcpOpp: 0.00, mcp: 0.22, ip: 0.16, mcpRoll: 0.00 },
  },
});

export function lerpHandPose(a, b, t, out = {}) {
  const k = THREE.MathUtils.clamp(t, 0, 1);
  for (const { name } of FINGER_SPECS) {
    const fa = a[name], fb = b[name];
    const finger = out[name] ??= {};
    finger.mcp = THREE.MathUtils.lerp(fa.mcp, fb.mcp, k);
    finger.pip = THREE.MathUtils.lerp(fa.pip, fb.pip, k);
    finger.dip = THREE.MathUtils.lerp(fa.dip, fb.dip, k);
    finger.splay = THREE.MathUtils.lerp(fa.splay, fb.splay, k);
  }
  const ta = a.Thumb, tb = b.Thumb;
  const thumb = out.Thumb ??= {};
  thumb.cmcX = THREE.MathUtils.lerp(ta.cmcX, tb.cmcX, k);
  thumb.cmcY = THREE.MathUtils.lerp(ta.cmcY, tb.cmcY, k);
  thumb.cmcZ = THREE.MathUtils.lerp(ta.cmcZ, tb.cmcZ, k);
  thumb.mcpOpp = THREE.MathUtils.lerp(ta.mcpOpp || 0, tb.mcpOpp || 0, k);
  thumb.mcpRoll = THREE.MathUtils.lerp(ta.mcpRoll || 0, tb.mcpRoll || 0, k);
  thumb.mcp = THREE.MathUtils.lerp(ta.mcp, tb.mcp, k);
  thumb.ip = THREE.MathUtils.lerp(ta.ip, tb.ip, k);
  return out;
}

// Create one fully articulated anatomical hand + sculpted forearm sleeve.
export function createArticulatedHand({ side = 'right', style = 'shadow', clock = { value: 0 }, sleeveParent = null, extendForearm = false }) {
  // Anatomical right-hand rule: +Y distal, +Z dorsal => Right hand radial (thumb) is -X; Left hand radial (thumb) is +X.
  const mirror = side === 'right' ? -1 : 1;
  const label = side === 'right' ? 'Right' : 'Left';
  const pal = makePalette(style, clock);
  const root = new THREE.Group();
  root.name = `${label}Hand`;

  // Anatomical markers used by tests and sleeve anchoring.
  function marker(parent, name, x, y, z) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }

  const wristMarker = marker(root, `${label}Wrist`, 0, -0.056, 0);
  marker(root, `${label}PalmDorsal`, 0, 0.004, 0.025);
  marker(root, `${label}PalmVolar`, 0, 0.004, -0.025);

  // Main lofted palm mesh.
  const palmMesh = new THREE.Mesh(buildPalmGeometry(mirror), pal.palm);
  palmMesh.name = `${label}Palm`;
  root.add(palmMesh);

  const dorsalShell = new THREE.Group();
  dorsalShell.name = `${label}DorsalShell`;
  const ceramic = style === 'luminous';
  const finish = studioFinish(0xffffff, ceramic ? .27 : .54, ceramic ? .20 : .13, {
    surface: style === 'shadow' ? 2 : ceramic ? 0 : 3,
    strength: ceramic ? .11 : .36, clearcoat: ceramic ? .62 : 0,
    rimTint: ceramic ? 0x7cf9ff : style === 'shadow' ? 0xf08a7c : 0xb1d3df,
  });
  finish.vertexColors = true;
  if (pal.skin) pal.skin.vertexColors = true;
  buildDorsal(dorsalShell,style,mirror,finish,pal.accentCore);
  root.add(dorsalShell);

  // A curved inner cuff closes the wrist when the sleeve tilts off its axis.
  const collar = [[-0.024, 0.019], [-0.016, 0.033], [-0.009, 0.037],
    [0.007, 0.036], [0.011, 0.033]].map(([y, r]) => Array.from({ length: 16 }, (_, i) => {
      const a = Math.PI * i / 8;
      return [r * Math.cos(a), y, r * Math.sin(a)];
    }));
  const wristRing = new THREE.Mesh(shell(collar), pal.cuff);
  wristRing.scale.set(1.05, 1, 0.72);
  wristRing.position.set(0, -0.049, 0);
  root.add(wristRing);

  // Build 4 articulated fingers (Index, Middle, Ring, Pinky).
  const digits = {};
  for (const spec of FINGER_SPECS) {
    const mcp = new THREE.Group();
    mcp.name = `${label}${spec.name}MCP`;
    mcp.position.set(spec.x * mirror, spec.y, spec.z);
    root.add(mcp);

    const [l0, l1, l2] = spec.len;
    const exposedSkin = style === 'shadow';
    const matProx = exposedSkin ? finish : ceramic ? pal.palm : pal.back;
    const matMid = exposedSkin ? pal.skin : pal.palm;
    const matDist = exposedSkin ? pal.skin : pal.palm;

    // Proximal phalanx.
    const proxMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r, spec.r * 0.90, l0, .86, false, exposedSkin), matProx);
    proxMesh.name = `${label}${spec.name}PIPRoll`;
    mcp.add(proxMesh);

    // Knuckle dorsal armor / pad on proximal segment.
    const knucklePad = new THREE.Mesh(
      fingerShield(spec.r * 1.48, l0 * 0.56, spec.r * 0.62),
      style === 'shadow' ? pal.back : pal.armor,
    );
    knucklePad.name = `${label}${spec.name}KnucklePad`;
    knucklePad.position.set(0, l0 * 0.42, spec.r * 0.72);
    mcp.add(knucklePad);

    if (style === 'luminous') {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.45, spec.r * 0.45, spec.r * 1.75, 10), pal.joint);
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(0, l0, spec.r * 0.35);
      mcp.add(hinge);
    }

    // Middle phalanx (PIP).
    const pip = new THREE.Group();
    pip.name = `${label}${spec.name}PIP`;
    pip.position.set(0, l0, 0);
    mcp.add(pip);

    const midMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r * 0.89, spec.r * 0.78, l1), matMid);
    midMesh.name = `${label}${spec.name}DIPRoll`;
    if (exposedSkin) shadeSkin(midMesh.geometry,l1,false);
    pip.add(midMesh);

    if (style === 'luminous') {
      const plateMid = new THREE.Mesh(fingerShield(spec.r * 1.32, l1 * 0.72, spec.r * 0.48), pal.armor);
      plateMid.position.set(0, l1 * 0.50, spec.r * 0.62);
      pip.add(plateMid);
    } else if (style === 'shadow' && side === 'right' && (spec.name === 'Index' || spec.name === 'Middle')) {
      // Tactical athletic finger tape wrap matching the shadow operative concept render.
      const tape = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 0.88, spec.r * 0.90, l1 * 0.52, 12), pal.tape);
      tape.scale.z = 0.88;
      tape.position.set(0, l1 * 0.52, 0);
      pip.add(tape);
    }

    // Distal phalanx (DIP).
    const dip = new THREE.Group();
    dip.name = `${label}${spec.name}DIP`;
    dip.position.set(0, l1, 0);
    pip.add(dip);

    const distMesh = new THREE.Mesh(buildPhalanxGeometry(spec.r * 0.78, spec.r * 0.62, l2, 0.84, true), matDist);
    if (exposedSkin) shadeSkin(distMesh.geometry,l2,true);
    dip.add(distMesh);

    if (style === 'luminous') {
      const cap = new THREE.Mesh(fingerShield(spec.r * 1.12, l2 * 0.56, spec.r * 0.36), pal.armor);
      cap.position.set(0, l2 * 0.44, spec.r * 0.50);
      dip.add(cap);
    } else if (exposedSkin) {
      // Flush curved fingernail conforming smoothly to tapered dorsal fingertip.
      const nail = new THREE.Mesh(buildCurvedNailGeometry(spec.r * 0.78, spec.r * 0.62, l2, 0.84), pal.nail);
      nail.name = `${label}${spec.name}Nail`;
      dip.add(nail);
    }

    const tipMarker = marker(dip, `${label}${spec.name}Tip`, 0, l2 * 0.88, 0);
    const contactMarker = marker(dip, `${label}${spec.name}Contact`, 0, l2 * 0.68, -spec.r * 0.68);
    digits[spec.name] = { mcp, pip, dip, tipMarker, contactMarker };
  }

  // Smooth anatomical thenar eminence bridging lower radial palm into forward-sloping thumb metacarpal.
  const thenarMesh = new THREE.Mesh(buildThenarBlendGeometry(mirror), pal.palm);
  thenarMesh.name = `${label}ThenarEminence`;
  root.add(thenarMesh);

  // Articulated 3-segment Thumb (true carpal CMC anchor -> rounded MCP -> rounded IP).
  const thumbBase = new THREE.Group();
  thumbBase.name = `${label}ThumbRadial`;
  thumbBase.position.set(0.036 * mirror, -0.032, -0.015);
  root.add(thumbBase);

  const metaLen = 0.044;
  const tMeta = new THREE.Mesh(buildPhalanxGeometry(0.0165, 0.0122, metaLen, 0.90), pal.palm);
  thumbBase.add(tMeta);

  const thumbMcp = new THREE.Group();
  thumbMcp.name = `${label}ThumbMCP`;
  thumbMcp.position.set(0, metaLen, 0);
  thumbBase.add(thumbMcp);

  const proxLen = 0.030;
  const tProx = new THREE.Mesh(
    buildPhalanxGeometry(0.0120, 0.0104, proxLen, 0.88),
    style === 'shadow' ? pal.skin : pal.back,
  );
  if (pal.skin) shadeSkin(tProx.geometry,proxLen,false);
  thumbMcp.add(tProx);

  if (style === 'luminous' || style === 'tactical') {
    const thumbPad = new THREE.Mesh(fingerShield(0.013, 0.015, 0.0042), pal.armor);
    thumbPad.name = `${label}ThumbPad`;
    thumbPad.position.set(0, proxLen * 0.48, 0.0082);
    thumbMcp.add(thumbPad);
  } else {
    const thumbCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0122, 0.0130, 0.008, 12), pal.palm);
    thumbCuff.name = `${label}ThumbPad`;
    thumbCuff.scale.z = 0.88;
    thumbCuff.position.set(0, 0.003, 0);
    thumbMcp.add(thumbCuff);
  }

  const thumbIp = new THREE.Group();
  thumbIp.name = `${label}ThumbIP`;
  thumbIp.position.set(0, proxLen, 0);
  thumbMcp.add(thumbIp);

  const distLen = 0.025;
  const tDist = new THREE.Mesh(
    buildPhalanxGeometry(0.0102, 0.0084, distLen, 0.84, true),
    style === 'shadow' ? pal.skin : pal.palm,
  );
  if (pal.skin) shadeSkin(tDist.geometry,distLen,true);
  thumbIp.add(tDist);
  if (style === 'shadow') {
    const nail = new THREE.Mesh(buildCurvedNailGeometry(0.0102, 0.0084, distLen, 0.84), pal.nail);
    nail.name = `${label}ThumbNail`;
    thumbIp.add(nail);
  }
  const thumbTip = marker(thumbIp, `${label}ThumbTip`, 0, distLen * 0.88, 0);
  const thumbContact = marker(thumbIp, `${label}ThumbContact`, 0, distLen * 0.58, -0.0082);

  // Sculpted anatomical forearm sleeve (attached to sleeveParent so it connects wrist -> elbow cleanly).
  const sleeveGroup = new THREE.Group();
  sleeveGroup.name = `${label} sleeve`;
  if (sleeveParent) sleeveParent.add(sleeveGroup);

  pal.sleeve.vertexColors = style === 'shadow';
  const armMesh = new THREE.Mesh(buildForearmGeometry(style, mirror, extendForearm), pal.sleeve);
  sleeveGroup.add(armMesh);

  // Forearm cuff & style-specific hardware along local Y in [0..1] (y=1 is at the wrist!).
  const cuffBase = new THREE.Mesh(buildCuff(style,mirror), finish);
  sleeveGroup.add(cuffBase);

  if (style === 'tactical') {
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.040, 0.038, 20), pal.armor);
    strap.scale.z = 0.84;
    strap.position.set(0, 0.955, 0);
    sleeveGroup.add(strap);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.010), pal.trim);
    buckle.position.set(0.012 * mirror, 0.955, 0.033);
    sleeveGroup.add(buckle);
    if (side === 'left') {
      // Muted warm amber status LED on left tactical cuff.
      addGlowTube(sleeveGroup, [0.004 * mirror, 0.946, 0.038], [0.016 * mirror, 0.946, 0.038], 0.0025, 0.0055, pal.accentCore, pal.accentAura);
    }
  } else if (style === 'luminous') {
    const armorShell = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.054, 0.34, 20, 1, false, -0.9, 2.8), pal.armor);
    armorShell.scale.z = 0.84;
    armorShell.position.set(0, 0.72, 0.004);
    sleeveGroup.add(armorShell);
    addGlowTube(sleeveGroup, [0.012 * mirror, 0.54, 0.040], [0.006 * mirror, 0.98, 0.032], 0.0026, 0.0062, pal.accentCore, pal.accentAura);
    if (side === 'left') {
      // Floating holographic wrist telemetry display!
      const holoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.072), pal.wristHolo);
      holoPlane.position.set(-0.042, 0.89, 0.056);
      holoPlane.rotation.set(-0.18, -0.62, -0.06);
      holoPlane.renderOrder = 5;
      sleeveGroup.add(holoPlane);
    }
  } else {
    // The diagonal wraps are built into the sleeve.
    addGlowTube(sleeveGroup, [-0.010 * mirror, 0.935, 0.035], [0.012 * mirror, 0.935, 0.035], 0.0020, 0.0048, pal.accentCore, pal.accentAura);
  }

  function setPose(pose) {
    for (const { name } of FINGER_SPECS) {
      const f = pose[name];
      const d = digits[name];
      if (!f || !d) continue;
      // Flex curls fingers toward -Z (volar palm side), splay rotates around Z.
      d.mcp.rotation.set(-f.mcp, 0, -f.splay * mirror);
      d.pip.rotation.set(-f.pip, 0, 0);
      d.dip.rotation.set(-f.dip, 0, 0);
    }
    const t = pose.Thumb;
    if (t) {
      thumbBase.rotation.set(-t.cmcX, t.cmcY * mirror, t.cmcZ * mirror, 'YXZ');
      thumbMcp.rotation.set(-t.mcp, (t.mcpOpp || 0) * mirror, (t.mcpRoll || 0) * mirror, 'YXZ');
      thumbIp.rotation.set(-t.ip, 0, 0);
    }
  }

  // Keep forearm natural fixed length by dynamically computing elbow anchor relative to wrist + shoulder bias!
  const axisVec = new THREE.Vector3();
  const elbowPos = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();
  const basisMat = new THREE.Matrix4();
  const sideAxis = new THREE.Vector3();
  const dorsalAxis = new THREE.Vector3();
  const forearmLength = 0.44;

  function updateSleeve(wristPosInRig, shoulderHint, dorsalHint = null) {
    // Direction from wrist toward natural elbow/shoulder so forearm NEVER stretches weirdly!
    elbowPos.copy(shoulderHint).sub(wristPosInRig);
    const dist = elbowPos.length();
    if (dist > 0.001) {
      // Blend toward a realistic fixed forearm length so fast swings stay solid and muscular.
      const clampedLen = THREE.MathUtils.clamp(dist, forearmLength * 0.84, forearmLength * 1.12);
      elbowPos.multiplyScalar(clampedLen / dist).add(wristPosInRig);
    } else {
      elbowPos.copy(shoulderHint);
    }
    axisVec.subVectors(wristPosInRig, elbowPos);
    const len = Math.max(0.05, axisVec.length());
    sleeveGroup.position.copy(elbowPos);
    const width = root.parent?.scale.x ?? 1;
    sleeveGroup.scale.set(width, len, width);
    axisVec.normalize();
    if (dorsalHint && dorsalHint.lengthSq() > 1e-6) {
      dorsalAxis.copy(dorsalHint).addScaledVector(axisVec, -dorsalHint.dot(axisVec));
      if (dorsalAxis.lengthSq() > 1e-6) {
        dorsalAxis.normalize();
        sideAxis.crossVectors(axisVec, dorsalAxis).normalize();
        basisMat.makeBasis(sideAxis, axisVec, dorsalAxis);
        sleeveGroup.quaternion.setFromRotationMatrix(basisMat);
      } else {
        quatTmp.setFromUnitVectors(UP, axisVec);
        sleeveGroup.quaternion.copy(quatTmp);
      }
    } else {
      quatTmp.setFromUnitVectors(UP, axisVec);
      sleeveGroup.quaternion.copy(quatTmp);
    }
  }

  setPose(side === 'right' ? HAND_POSES.knifeGrip : HAND_POSES.knifeLeftIdle);

  return {
    root,
    sleeve: sleeveGroup,
    wristMarker,
    digits,
    thumb: { base: thumbBase, mcp: thumbMcp, ip: thumbIp, tip: thumbTip, contact: thumbContact },
    setPose,
    updateSleeve,
  };
}
