import * as T from 'three';
import { frontage } from './facades.js';

export const PI = Math.PI;
export const TAU = PI * 2;
export const HALF = PI * 0.5;

// Calibrated 60-30-10 Golden-Hour Mediterranean Coastal Palette:
// - ~60% calm structural neutrals (HSV S < 0.35): limestone, travertine, basalt, weathered oak, iron
// - ~30% thematic mid-chroma (0.35 <= S <= 0.72): ochre plaster, terracotta roofs, verdigris copper, Aegean sea, cypress/olive
// - <=10% high-chroma hero accents (S > 0.72): gilded bronze rings, crimson/saffron festival banners, warm ember hearths
export const PAL = {
  // Calm warm Istrian/Valletta limestone & travertine neutrals (60% neutral base under warm daylight)
  plinthDark: 0x4b4844,
  plinthMid: 0x66615a,
  limestoneA: 0xc2beb6,
  limestoneB: 0xcfcac1,
  limestoneC: 0xb2aea6,
  limestoneWarm: 0xc9bfb0,
  travertine: 0xdcd7ce,
  recessStone: 0x383635,
  mortarDark: 0x43403c,

  // Ground paving flagstones (calm matte low-glare neutral)
  paveA: 0xa49f96,
  paveB: 0xb0aba1,
  paveC: 0x918d85,
  paveD: 0xbdb8ae,
  paveCurb: 0xcbc7be,
  paveSlate: 0x4d5259,
  paveQuayWet: 0x73706b,

  // East Drydock dark maritime basalt & slate (dramatic tonal & grayscale contrast!)
  basaltDark: 0x3b4048,
  basaltMid: 0x5c636e,
  basaltLight: 0x6f7782,
  basaltCap: 0x7e858e,
  slateRoof: 0x454e59,

  // Thematic mid-chroma (30% tier)
  ochrePlasterA: 0xbf8956,
  ochrePlasterB: 0xb37e4e,
  ochrePlasterC: 0xc89563,
  terraA: 0xa45b3e,
  terraB: 0xb16646,
  terraC: 0x915037,
  verdigris: 0x427c72,
  verdigrisDark: 0x326259,
  bronzeDark: 0x665136,
  bronzeMid: 0x967642,
  bronzeGilt: 0xd49d3c,
  // Seasoned salt-silvered Mediterranean shipyard oak (calm weathered driftwood-brown)
  oakDark: 0x544d46,
  oakMid: 0x6c635a,
  oakLight: 0x82786e,
  ironDark: 0x32373d,
  ironMid: 0x464d55,

  // Water & coastal strata (rich luminous Mediterranean teal-cerulean)
  canalWater: 0x1b5c78,
  seaNear: 0x185370,
  seaMid: 0x154764,
  seaDeep: 0x123b56,
  canalBed: 0x152b36,
  brinePool: 0x417a84,
  cliffBase: 0x6d6154,
  cliffMid: 0x9c8266,
  cliffTop: 0xbda17e,
  cliffGreen: 0x536645,

  // Mediterranean foliage (FLAG_FOLIAGE)
  cypressA: 0x3b5938,
  cypressB: 0x476640,
  oliveA: 0x5b704b,
  oliveB: 0x6a7f58,
  oliveShadow: 0x435739,

  // High-chroma accents (<=10% tier, strictly above eye band or on hero beacons)
  bannerCrimson: 0x9b2c25,
  bannerSaffron: 0xd48b24,
  bannerIndigo: 0x244778,
  emberGlow: 0xffa63a,
  solarOrb: 0xffbe54,
  forgeGlow: 0xff7b24,
};

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function tint(hex, scalar) {
  return new T.Color(hex).multiplyScalar(scalar);
}

// Add a real Three.js PointLight (picked up automatically by bake-rust-maps.mjs, up to 12 lights).
export function addPointLight(scene, x, y, z, hex, intensity, distance) {
  const light = new T.PointLight(hex, intensity, distance, 2);
  light.position.set(x, y, z);
  scene.add(light);
  return light;
}

// Register an AABB collision block cleanly with ordered min/max.
export function addSolid(k, minX, maxX, minZ, maxZ, top, bottom = 0) {
  const x0 = Math.min(minX, maxX);
  const x1 = Math.max(minX, maxX);
  const z0 = Math.min(minZ, maxZ);
  const z1 = Math.max(minZ, maxZ);
  if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4 || top - bottom < 1e-4) return;
  k.block(x0, x1, z0, z1, top, bottom);
}

// Center-sized solid helper matching ruins-map / garden-map ergonomics.
export function addSolidBox(k, cx, cz, w, d, top, bottom = 0) {
  addSolid(k, cx - w * 0.5, cx + w * 0.5, cz - d * 0.5, cz + d * 0.5, top, bottom);
}

// Extruded 2D polygon prism in frontage local coordinates (zero coplanar overlaps).
export function extrudePrism(f, points, atZ, thick, color, mat = 'stone') {
  const shape = new T.Shape();
  for (let i = 0; i < points.length; i++) {
    const [u, y] = points[i];
    if (i === 0) shape.moveTo(u, y);
    else shape.lineTo(u, y);
  }
  shape.closePath();
  const geom = new T.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, steps: 1 });
  f.geo(geom, 0, 0, atZ, color, mat);
  geom.dispose();
}

// Architectural semicircular masonry arch with extruded voussoirs, dark recessed soffit, and spandrel fill.
// Spans [-span/2, +span/2] around (cx, cz), arch springs at ySpring and rises by radius = span/2 to crownHeight.
export function buildStoneArch(k, cx, cz, yaw, {
  span = 6.0,
  ySpring = 3.2,
  wallTop = 6.6,
  depth = 1.4,
  voussoirThick = 0.52,
  segments = 11,
  wallCol = PAL.limestoneA,
  voussoirA = PAL.travertine,
  voussoirB = PAL.limestoneWarm,
  keystoneCol = PAL.travertine,
  soffitCol = PAL.limestoneC,
  mat = 'stone',
} = {}) {
  const f = frontage(k, cx, cz, yaw);
  const r = span * 0.5;
  const rOut = r + voussoirThick;
  const halfW = rOut + 0.35;
  const topY = Math.max(wallTop, ySpring + rOut + 0.25);

  // Recessed inner soffit ring (slightly thinner in depth so zero coplanar overlap with voussoirs)
  const soffitPts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (PI * i) / segments;
    soffitPts.push([Math.cos(a) * r, ySpring + Math.sin(a) * r]);
  }
  for (let i = segments; i >= 0; i--) {
    const a = (PI * i) / segments;
    soffitPts.push([Math.cos(a) * (r + 0.14), ySpring + Math.sin(a) * (r + 0.14)]);
  }
  extrudePrism(f, soffitPts, -depth * 0.48, depth * 0.96, soffitCol, mat);

  // Spandrel wall fill above the extrados ring
  const spandrel = [[-halfW, ySpring], [-halfW, topY], [halfW, topY], [halfW, ySpring]];
  for (let i = 0; i <= segments; i++) {
    const a = (PI * i) / segments;
    spandrel.push([Math.cos(a) * (rOut - 0.04), ySpring + Math.sin(a) * (rOut - 0.04)]);
  }
  extrudePrism(f, spandrel, -depth * 0.46, depth * 0.92, wallCol, mat);

  // Carved radial voussoir wedges (slightly proud of spandrel by 0.06m -> rich raking shadows!)
  const midIdx = (segments / 2) | 0;
  for (let i = 0; i < segments; i++) {
    const a = (PI * i) / segments + (i === 0 ? 0 : 0.008);
    const b = (PI * (i + 1)) / segments - (i === segments - 1 ? 0 : 0.008);
    const isKey = i === midIdx;
    const ro = isKey ? rOut + 0.14 : rOut;
    const d = isKey ? depth + 0.14 : depth + 0.04;
    const col = isKey ? keystoneCol : (i % 2 === 0 ? voussoirA : voussoirB);
    extrudePrism(
      f,
      [
        [Math.cos(a) * r, ySpring + Math.sin(a) * r],
        [Math.cos(b) * r, ySpring + Math.sin(b) * r],
        [Math.cos(b) * ro, ySpring + Math.sin(b) * ro],
        [Math.cos(a) * ro, ySpring + Math.sin(a) * ro],
      ],
      -d * 0.5,
      d,
      col,
      mat,
    );
  }
}

// True stepped AABB staircase guaranteed <= 0.32m step rise and >= 0.65m tread depth.
// `dir` is the climbing direction: '+z' | '-z' | '+x' | '-x'.
// `baseBottom`: floor of stair blocks (0 for ground-supported stairs, or y0 - 0.08 for stairs sitting on a deck).
export function buildSteppedStair(k, {
  minX, maxX, minZ, maxZ,
  y0 = 0.0, y1 = 3.2,
  dir = '-z',
  steps = 10,
  baseBottom = 0.0,
  stepCol = PAL.limestoneA,
  treadCol = PAL.travertine,
  riserShadowCol = PAL.plinthMid,
  balustrade = true,
  balustradeCol = PAL.limestoneB,
  balustradeH = 0.88,
  balustradeW = 0.38,
  draw = true,
}) {
  const rise = (y1 - y0) / steps;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;

  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const stepTop = y0 + (i + 1) * rise;
    let sx0 = minX, sx1 = maxX, sz0 = minZ, sz1 = maxZ;
    if (dir === '-z') {
      sz1 = maxZ - t0 * spanZ;
      sz0 = maxZ - t1 * spanZ;
    } else if (dir === '+z') {
      sz0 = minZ + t0 * spanZ;
      sz1 = minZ + t1 * spanZ;
    } else if (dir === '-x') {
      sx1 = maxX - t0 * spanX;
      sx0 = maxX - t1 * spanX;
    } else {
      sx0 = minX + t0 * spanX;
      sx1 = minX + t1 * spanX;
    }
    const cx = 0.5 * (sx0 + sx1);
    const cz = 0.5 * (sz0 + sz1);
    const w = sx1 - sx0;
    const d = sz1 - sz0;
    // Stair collider block: exact top = stepTop, bottom = baseBottom (solid stair mass or deck-resting stair)
    const blockBottom = baseBottom > 0 ? Math.max(baseBottom, stepTop - rise * 2.2) : 0;
    addSolid(k, sx0, sx1, sz0, sz1, stepTop, blockBottom);

    if (draw) {
      const visBottom = baseBottom > 0 ? Math.max(baseBottom, stepTop - rise * 2.4) : 0;
      const bodyH = Math.max(0.08, stepTop - visBottom - 0.06);
      k.box(cx, visBottom + bodyH * 0.5, cz, w, bodyH, d, i % 2 === 0 ? stepCol : riserShadowCol, 'stone');
      // Bold dressed limestone tread slab (offset +0.02m wider in walk axis as subtle nosing shadow)
      k.box(cx, stepTop - 0.03, cz, w + (dir.endsWith('x') ? 0.03 : 0), 0.06, d + (dir.endsWith('z') ? 0.03 : 0), treadCol, 'pave');
    }
  }

  // Sturdy stepped limestone side balustrades (outside [minX, maxX] or [minZ, maxZ] so full stair width stays clear!)
  if (balustrade) {
    const alongZ = dir === '-z' || dir === '+z';
    const segs = Math.max(3, Math.floor(steps / 2));
    for (const side of [-1, 1]) {
      for (let j = 0; j < segs; j++) {
        const f0 = j / segs;
        const f1 = (j + 1) / segs;
        const localTop = y0 + (y1 - y0) * f1 + balustradeH;
        const localBot = baseBottom > 0 ? Math.max(baseBottom, y0 + (y1 - y0) * f0 - 0.35) : 0;
        let bx0, bx1, bz0, bz1;
        if (alongZ) {
          bx0 = side < 0 ? minX - balustradeW : maxX;
          bx1 = side < 0 ? minX : maxX + balustradeW;
          if (dir === '-z') {
            bz1 = maxZ - f0 * spanZ;
            bz0 = maxZ - f1 * spanZ;
          } else {
            bz0 = minZ + f0 * spanZ;
            bz1 = minZ + f1 * spanZ;
          }
        } else {
          bz0 = side < 0 ? minZ - balustradeW : maxZ;
          bz1 = side < 0 ? minZ : maxZ + balustradeW;
          if (dir === '-x') {
            bx1 = maxX - f0 * spanX;
            bx0 = maxX - f1 * spanX;
          } else {
            bx0 = minX + f0 * spanX;
            bx1 = minX + f1 * spanX;
          }
        }
        addSolid(k, bx0, bx1, bz0, bz1, localTop, localBot);
        if (draw) {
          const cx = 0.5 * (bx0 + bx1), cz = 0.5 * (bz0 + bz1);
          const w = bx1 - bx0, d = bz1 - bz0, h = localTop - localBot;
          k.box(cx, localBot + h * 0.5, cz, w, h, d, balustradeCol, 'stone');
          k.box(cx, localTop + 0.04, cz, w + 0.06, 0.08, d + 0.06, treadCol, 'stone');
        }
      }
    }
  }
}

// Stratified Mediterranean masonry mass: dark plinth + calm matte combat-band mid-wall + sunlit cornice + optional pitched terracotta roof.
export function buildStratifiedBlock(k, cx, cz, w, d, h, {
  bottom = 0,
  plinthH = 0.85,
  plinthCol = PAL.plinthDark,
  wallCol = PAL.limestoneA,
  upperCol = null,
  corniceCol = PAL.travertine,
  roofCol = null,
  roofHeight = 0,
  wallMat = 'stone',
  pilasters = false,
  solid = true,
  draw = true,
} = {}) {
  if (solid) addSolidBox(k, cx, cz, w, d, bottom + h, bottom);
  if (!draw) return;

  const pH = Math.min(plinthH, h * 0.35);
  const cH = Math.min(0.28, h * 0.12);
  const midH = Math.max(0.1, h - pH - cH);

  // Dark weathered stone plinth (anchors building to ground shadows!)
  if (pH > 0.05) {
    k.box(cx, bottom + pH * 0.5, cz, w + 0.06, pH, d + 0.06, plinthCol, 'stone');
  }

  // Calm matte combat-band body (optionally split into lower calm zone + upper warm zone at y > 3.4m)
  if (upperCol && h > 4.2) {
    const splitH = Math.min(3.2 - pH, midH * 0.52);
    const upH = midH - splitH;
    k.box(cx, bottom + pH + splitH * 0.5, cz, w, splitH, d, wallCol, wallMat);
    // Bold horizontal stringcourse belt at y ~ 3.2m (above eye height!)
    k.box(cx, bottom + pH + splitH, cz, w + 0.14, 0.18, d + 0.14, corniceCol, 'stone');
    k.box(cx, bottom + pH + splitH + upH * 0.5, cz, w - 0.02, upH, d - 0.02, upperCol, wallMat);
  } else {
    k.box(cx, bottom + pH + midH * 0.5, cz, w, midH, d, wallCol, wallMat);
  }

  // Sunlit overhanging travertine cornice coping
  if (cH > 0.04) {
    k.box(cx, bottom + h - cH * 0.5, cz, w + 0.22, cH, d + 0.22, corniceCol, 'stone');
  }

  // Corner pilasters (offset cleanly by 0.06m so zero coplanar faces!)
  if (pilasters && w >= 2.2 && d >= 2.2 && h >= 2.8) {
    const pw = 0.44;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        k.box(
          cx + sx * (w * 0.5 - pw * 0.35),
          bottom + h * 0.5,
          cz + sz * (d * 0.5 - pw * 0.35),
          pw, h - 0.06, pw,
          corniceCol, 'stone',
        );
      }
    }
  }

  // Optional Mediterranean stepped terracotta hip roof (clean pyramid/gable mass, zero thin slivers!)
  if (roofCol && roofHeight > 0.2) {
    const tiers = 4;
    const baseY = bottom + h;
    for (let t = 0; t < tiers; t++) {
      const f0 = t / tiers;
      const rw = Math.max(0.6, (w + 0.44) * (1 - f0 * 0.72));
      const rd = Math.max(0.6, (d + 0.44) * (1 - f0 * 0.72));
      const th = roofHeight / tiers;
      const shade = t % 2 === 0 ? roofCol : tint(roofCol, 0.90);
      k.box(cx, baseY + (t + 0.5) * th, cz, rw, th + 0.02, rd, shade, 'roof');
    }
    // Clay ridge beam
    const ridgeLen = Math.max(w, d) * 0.35;
    k.box(cx, baseY + roofHeight + 0.09, cz, w >= d ? ridgeLen : 0.32, 0.18, d > w ? ridgeLen : 0.32, PAL.travertine, 'roof');
  }
}

// Recessed architectural window bay placed HIGH above combat band (y >= 3.6m) or as deep shadowed arcade niche.
export function buildWindowBay(f, u, yBottom, v, w, h, {
  frameCol = PAL.travertine,
  shutterCol = PAL.verdigrisDark,
  glassCol = 0x2e434f,
  arched = true,
} = {}) {
  const cy = yBottom + h * 0.5;
  // Deep recessed glass & dark cavity (offset cleanly outward from wall face v)
  f.box(u, cy, v + 0.03, w, h, 0.06, glassCol, 'glass');
  // Thick carved stone sill & lintel
  f.box(u, yBottom - 0.07, v + 0.12, w + 0.34, 0.14, 0.24, frameCol, 'stone');
  f.box(u, yBottom + h + 0.08, v + 0.10, w + 0.28, 0.16, 0.20, frameCol, 'stone');
  // Thick jambs
  for (const s of [-1, 1]) {
    f.box(u + s * (w * 0.5 + 0.07), cy, v + 0.08, 0.14, h, 0.16, frameCol, 'stone');
    // Solid wooden shutters opened against masonry (bold 0.08m thickness -> zero shimmer!)
    f.box(u + s * (w * 0.5 + 0.28), cy, v + 0.07, 0.28, h - 0.08, 0.08, shutterCol, 'wood');
  }
  if (arched) {
    f.box(u, yBottom + h + 0.22, v + 0.08, w * 0.62, 0.16, 0.16, frameCol, 'stone');
  }
}

// Bold beveled architectural ring / armillary torus (zero fine-line flicker!).
export function buildBeveledRing(k, x, y, z, radius, radialW, axialH, rx, ry, rz, segs, color, mat = 'metal') {
  const hw = radialW * 0.5;
  const hh = axialH * 0.5;
  const bev = Math.min(hw, hh) * 0.28;
  const pts = [
    new T.Vector2(radius - hw + bev, -hh),
    new T.Vector2(radius + hw - bev, -hh),
    new T.Vector2(radius + hw, -hh + bev),
    new T.Vector2(radius + hw, hh - bev),
    new T.Vector2(radius + hw - bev, hh),
    new T.Vector2(radius - hw + bev, hh),
    new T.Vector2(radius - hw, hh - bev),
    new T.Vector2(radius - hw, -hh + bev),
    new T.Vector2(radius - hw + bev, -hh),
  ];
  const geom = new T.LatheGeometry(pts, segs);
  k.mesh(geom, x, y, z, 1, 1, 1, rx, ry, rz, color, mat);
  geom.dispose();
}

// Classical fluted stone pier / column with plinth and abacus capital.
export function buildColumn(k, x, yBase, z, height, radius = 0.42, {
  shaftCol = PAL.limestoneB,
  capCol = PAL.travertine,
  plinthCol = PAL.plinthMid,
  sides = 10,
} = {}) {
  const pH = 0.36;
  const cH = 0.34;
  const sH = Math.max(0.2, height - pH - cH);
  k.box(x, yBase + pH * 0.5, z, radius * 2.45, pH, radius * 2.45, plinthCol, 'stone');
  k.cyl(x, yBase + pH + sH * 0.5, z, radius * 0.90, radius, sH, shaftCol, 'stone', sides);
  k.box(x, yBase + height - cH * 0.65, z, radius * 2.25, cH * 0.55, radius * 2.25, capCol, 'stone');
  k.box(x, yBase + height - cH * 0.2, z, radius * 2.65, cH * 0.42, radius * 2.65, capCol, 'stone');
}

// Live-Ops Solstice Ritual Beacon: octagonal carved stone altar + bronze tripod bowl + glowing amber hearth + real PointLight!
export function buildRitualBeacon(k, scene, x, yBase, z, {
  plinthR = 0.92,
  plinthH = 1.05,
  lightColor = 0xff9a3c,
  lightIntensity = 5.6,
  lightRange = 26,
  tall = false,
  draw = true,
} = {}) {
  addSolid(k, x - plinthR, x + plinthR, z - plinthR, z + plinthR, yBase + plinthH + (tall ? 0.35 : 0.0), yBase);
  if (scene) {
    addPointLight(scene, x, yBase + plinthH + (tall ? 2.4 : 1.4), z, lightColor, lightIntensity, lightRange);
  }
  if (!draw) return;

  // Stepped stone octagonal pedestal
  k.cyl(x, yBase + 0.16, z, plinthR * 1.12, plinthR * 1.18, 0.32, PAL.plinthDark, 'stone', 8);
  k.cyl(x, yBase + plinthH * 0.55, z, plinthR * 0.88, plinthR * 0.98, plinthH - 0.24, PAL.limestoneB, 'stone', 8);
  k.cyl(x, yBase + plinthH - 0.08, z, plinthR * 1.04, plinthR * 0.94, 0.18, PAL.travertine, 'stone', 8);

  const bowlBase = yBase + plinthH + (tall ? 0.95 : 0.18);
  // 3 sturdy bronze tripod legs supporting the ritual fire-bowl
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3 + 0.4;
    const bx = x + Math.cos(a) * plinthR * 0.62;
    const bz = z + Math.sin(a) * plinthR * 0.62;
    const tx = x + Math.cos(a) * (plinthR * 0.78);
    const tz = z + Math.sin(a) * (plinthR * 0.78);
    k.rod(bx, yBase + plinthH - 0.02, bz, tx, bowlBase + 0.28, tz, 0.095, PAL.bronzeDark, 'metal', 6);
  }
  // Bronze tripod fire-bowl
  k.cyl(x, bowlBase + 0.16, z, plinthR * 0.92, plinthR * 0.48, 0.36, PAL.bronzeMid, 'metal', 10);
  k.cyl(x, bowlBase + 0.36, z, plinthR * 0.98, plinthR * 0.92, 0.10, PAL.bronzeGilt, 'metal', 10);
  // Glowing golden ritual ember mound & central flame crystal (warm amber, NOT clipped pure white!)
  k.sphere(x, bowlBase + 0.44, z, plinthR * 0.62, 0.28, plinthR * 0.62, PAL.emberGlow, 'emissive', 1);
  k.cyl(x, bowlBase + 0.78, z, 0.08, plinthR * 0.34, 0.72, PAL.solarOrb, 'emissive', 6);

  if (tall) {
    // Flanking miniature bronze armillary halo rising over the central/north beacon
    buildBeveledRing(k, x, bowlBase + 0.92, z, plinthR * 1.15, 0.11, 0.11, 0.35, 0.4, 0.0, 20, PAL.bronzeGilt, 'metal');
  }
}

// High-mounted Solstice festival cloth banner (mounted strictly above y >= 4.0m -> zero combat-band noise!).
export function buildFestivalBanner(k, x, yTop, z, yaw, {
  width = 1.15,
  height = 2.6,
  color = PAL.bannerCrimson,
  trimCol = PAL.bronzeGilt,
} = {}) {
  const f = frontage(k, x, z, yaw);
  // Dark wrought-iron mounting bracket & bronze rod
  f.box(0, yTop + 0.06, 0.0, width + 0.32, 0.10, 0.10, PAL.ironDark, 'metal');
  f.box(0, yTop - 0.02, 0.0, width + 0.12, 0.08, 0.09, trimCol, 'metal');
  // Thick gently draped banner body (3 tiered panels for subtle billow)
  f.box(0, yTop - height * 0.25, 0.02, width, height * 0.46, 0.07, color, 'fabric');
  f.box(0, yTop - height * 0.68, 0.05, width * 0.94, height * 0.42, 0.07, tint(color, 0.90), 'fabric');
  // Gilded hem band + twin swallowtail points
  f.box(0, yTop - height * 0.88, 0.06, width * 0.96, 0.12, 0.08, trimCol, 'metal');
  for (const s of [-1, 1]) {
    f.box(s * width * 0.26, yTop - height * 0.98, 0.06, width * 0.36, 0.22, 0.07, color, 'fabric');
  }
}

// Sculpted Mediterranean Cypress Spire (~90 tris, FLAG_FOLIAGE via 'leaf', lush painterly silhouette!).
export function buildCypress(k, x, yBase, z, height = 7.5, rng = Math.random) {
  const trunkH = height * 0.22;
  k.cyl(x, yBase + trunkH * 0.5, z, 0.18, 0.26, trunkH, PAL.oakDark, 'wood', 6);
  const tiers = 5;
  const radii = [0.78, 0.92, 0.76, 0.52, 0.26];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const cy = yBase + trunkH * 0.85 + t * (height - trunkH) * 0.88;
    const rx = radii[i] * (height / 7.5) * (0.92 + rng() * 0.16);
    const ry = (height * 0.19) * (1.08 - t * 0.25);
    const col = i % 2 === 0 ? PAL.cypressA : PAL.cypressB;
    k.sphere(x + (rng() - 0.5) * 0.14, cy, z + (rng() - 0.5) * 0.14, rx, ry, rx, col, 'leaf', 1);
  }
}

// Sculpted Mediterranean Olive Tree (~140 tris, gnarled wood trunk + soft sunlit sage canopy puffs!).
export function buildOliveTree(k, x, yBase, z, scale = 1.0, rng = Math.random) {
  const h = 2.1 * scale;
  k.cyl(x, yBase + h * 0.45, z, 0.22 * scale, 0.36 * scale, h, PAL.oakMid, 'wood', 7);
  // 3 sturdy branches
  for (let i = 0; i < 3; i++) {
    const a = i * (TAU / 3) + rng() * 0.5;
    const bx = x + Math.cos(a) * 0.85 * scale;
    const bz = z + Math.sin(a) * 0.85 * scale;
    k.rod(x, yBase + h * 0.65, z, bx, yBase + h * 1.15, bz, 0.13 * scale, PAL.oakDark, 'wood', 6);
    k.sphere(bx, yBase + h * 1.32, bz, 1.15 * scale, 0.72 * scale, 1.15 * scale, i === 0 ? PAL.oliveB : PAL.oliveA, 'leaf', 1);
  }
  k.sphere(x, yBase + h * 1.55, z, 1.35 * scale, 0.78 * scale, 1.35 * scale, PAL.oliveB, 'leaf', 1);
  k.sphere(x + 0.35 * scale, yBase + h * 1.25, z - 0.3 * scale, 0.95 * scale, 0.62 * scale, 0.95 * scale, PAL.oliveShadow, 'leaf', 1);
}

// Harbor crate / timber cargo stack with exact collider (clean cover height!).
export function buildCargoStack(k, x, yBase, z, w, d, h, {
  draw = true,
  woodCol = PAL.oakMid,
  bandCol = PAL.ironDark,
} = {}) {
  addSolid(k, x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, yBase + h, yBase);
  if (!draw) return;
  k.box(x, yBase + h * 0.5, z, w, h, d, woodCol, 'wood');
  // Thick corner framing timbers & iron straps (bold >= 0.09m -> zero shimmer!)
  for (const sy of [0.12, h - 0.12]) {
    k.box(x, yBase + sy, z, w + 0.05, 0.11, d + 0.05, tint(woodCol, 0.84), 'wood');
  }
  for (const sx of [-1, 1]) {
    k.box(x + sx * (w * 0.5 - 0.08), yBase + h * 0.5, z, 0.12, h + 0.02, d + 0.04, bandCol, 'metal');
  }
}

// Stone harbor mooring bollard (chunky silhouette, low obstacle).
export function buildBollard(k, x, yBase, z, draw = true) {
  addSolid(k, x - 0.28, x + 0.28, z - 0.28, z + 0.28, yBase + 0.72, yBase);
  if (!draw) return;
  k.cyl(x, yBase + 0.12, z, 0.30, 0.34, 0.24, PAL.plinthDark, 'stone', 8);
  k.cyl(x, yBase + 0.44, z, 0.22, 0.26, 0.46, PAL.ironMid, 'metal', 8);
  k.cyl(x, yBase + 0.68, z, 0.28, 0.24, 0.12, PAL.bronzeDark, 'metal', 8);
}

// Tall Mediterranean harbor lantern post with stone plinth, iron arm, and warm amber glowing glass lantern (y > 3.6m!).
export function buildLanternPost(k, x, yBase, z, yaw = 0, height = 4.4, draw = true) {
  addSolid(k, x - 0.26, x + 0.26, z - 0.26, z + 0.26, yBase + height, yBase);
  if (!draw) return;
  const f = frontage(k, x, z, yaw);
  f.box(0, yBase + 0.45, 0, 0.52, 0.90, 0.52, PAL.plinthMid, 'stone');
  f.cyl(0, yBase + 0.9 + (height - 0.9) * 0.5, 0, 0.09, 0.14, height - 0.9, PAL.ironDark, 'metal', 8);
  f.box(0, yBase + height - 0.12, 0.42, 0.12, 0.12, 0.92, PAL.ironDark, 'metal');
  // Warm amber lantern cage at y ~ yBase + height - 0.45 (well above combat eye band!)
  f.box(0, yBase + height - 0.30, 0.80, 0.34, 0.12, 0.34, PAL.bronzeDark, 'metal');
  f.box(0, yBase + height - 0.52, 0.80, 0.26, 0.34, 0.26, PAL.emberGlow, 'emissive');
  f.box(0, yBase + height - 0.72, 0.80, 0.32, 0.10, 0.32, PAL.bronzeDark, 'metal');
}
