import * as T from 'three';
import { frontage } from './facades.js';
import {
  PAL, PI, TAU, HALF, tint,
  addPointLight, addSolid, addSolidBox, extrudePrism,
  buildStoneArch, buildSteppedStair, buildStratifiedBlock,
  buildBeveledRing, buildColumn, buildRitualBeacon, buildFestivalBanner,
} from './solstice-kit.js';

// Segmental Roman masonry arch spanning [-span/2, +span/2] with custom arch rise (so wide viaduct spans
// maintain generous >= 4.6m headroom while looking authentically Roman).
function buildSegmentalArch(k, cx, cz, yaw, {
  span = 14.0,
  ySpring = 2.6,
  rise = 2.8,
  wallTop = 6.2,
  depth = 5.0,
  voussoirThick = 0.62,
  segments = 13,
  wallCol = PAL.limestoneA,
  voussoirA = PAL.travertine,
  voussoirB = PAL.limestoneWarm,
  soffitCol = PAL.limestoneB,
} = {}) {
  const f = frontage(k, cx, cz, yaw);
  const halfS = span * 0.5;
  // Circular arc passing through (-halfS, 0), (0, rise), (+halfS, 0)
  const R = (halfS * halfS + rise * rise) / (2 * rise);
  const cyArc = ySpring + rise - R;
  const maxAng = Math.asin(Math.min(0.999, halfS / R));

  const pt = (t, dr) => {
    const a = -maxAng + t * (2 * maxAng); // -maxAng (left) -> +maxAng (right)
    const rad = R + dr;
    return [Math.sin(a) * rad, cyArc + Math.cos(a) * rad];
  };

  // Recessed shadowed soffit band
  const soffit = [];
  for (let i = 0; i <= segments; i++) soffit.push(pt(i / segments, 0));
  for (let i = segments; i >= 0; i--) soffit.push(pt(i / segments, 0.16));
  extrudePrism(f, soffit, -depth * 0.48, depth * 0.96, soffitCol, 'stone');

  // Spandrel wall fill above the arch extrados up to wallTop
  const spandrel = [[-halfS - 0.15, ySpring], [-halfS - 0.15, wallTop], [halfS + 0.15, wallTop], [halfS + 0.15, ySpring]];
  for (let i = segments; i >= 0; i--) spandrel.push(pt(i / segments, voussoirThick - 0.04));
  extrudePrism(f, spandrel, -depth * 0.45, depth * 0.90, wallCol, 'stone');

  // Carved radial voussoirs proud of spandrel by 0.08m
  const mid = (segments / 2) | 0;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments + (i === 0 ? 0 : 0.004);
    const t1 = (i + 1) / segments - (i === segments - 1 ? 0 : 0.004);
    const isKey = i === mid;
    const ro = isKey ? voussoirThick + 0.18 : voussoirThick;
    const d = isKey ? depth + 0.24 : depth + 0.08;
    const col = isKey ? PAL.travertine : (i % 2 === 0 ? voussoirA : voussoirB);
    extrudePrism(
      f,
      [pt(t0, 0), pt(t1, 0), pt(t1, ro), pt(t0, ro)],
      -d * 0.5,
      d,
      col,
      'stone',
    );
  }
}

// ============================================================================
// 1. HERO MACRO LANDMARK: Great Tidal Astrolabe Bell-Tower & Sluice Gate
//    Centered at (0, 0..52, -18), visible above the skyline from all 5 districts!
// ============================================================================
export function buildAstrolabeBellTower(k, scene, draw = true) {
  const tx = 0.0;
  const tz = -18.0;

  // Twin monumental battered sluice piers straddling an 8.0m wide x 8.2m tall walk-through arch
  for (const s of [-1, 1]) {
    const px = s * 6.8;
    addSolid(k, px - 2.8, px + 2.8, tz - 3.2, tz + 3.2, 18.5, 0);
    // Flanking octagonal Floodgate Winch Turrets (X = +/- 11.4, Z = -18.0)
    const wx = s * 11.4;
    addSolid(k, wx - 1.9, wx + 1.9, tz - 2.1, tz + 2.1, 14.5, 0);

    if (draw) {
      // Main battered stone pier with dark weathered plinth & stepped buttresses
      buildStratifiedBlock(k, px, tz, 5.6, 6.4, 18.5, {
        plinthH: 1.6,
        plinthCol: PAL.plinthDark,
        wallCol: PAL.limestoneA,
        upperCol: PAL.limestoneB,
        corniceCol: PAL.travertine,
        pilasters: true,
        solid: false,
      });
      // Outer diagonal-feel stepped buttress shoulders anchoring tower to plaza
      k.box(px + s * 2.95, 2.8, tz, 0.75, 5.6, 4.4, PAL.plinthMid, 'stone');
      k.box(px + s * 2.95, 6.2, tz, 0.55, 1.4, 3.6, PAL.limestoneC, 'stone');
      for (const zs of [-1, 1]) {
        k.box(px, 3.0, tz + zs * 3.35, 3.4, 6.0, 0.55, PAL.plinthMid, 'stone');
        k.box(px, 6.6, tz + zs * 3.30, 2.8, 1.2, 0.42, PAL.travertine, 'stone');
      }

      // Flanking Floodgate Winch Turret (octagonal shaft + conical terracotta roof!)
      k.cyl(wx, 1.1, tz, 2.15, 2.35, 2.2, PAL.plinthDark, 'stone', 8);
      k.cyl(wx, 7.2, tz, 1.88, 2.08, 10.2, PAL.limestoneC, 'stone', 8);
      k.cyl(wx, 12.6, tz, 2.15, 2.05, 0.72, PAL.travertine, 'stone', 8);
      // Dark arched belfry-slit collar on winch turret
      k.cyl(wx, 13.7, tz, 1.72, 1.72, 1.5, PAL.recessStone, 'stone', 8);
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8;
        k.box(wx + Math.cos(a) * 1.75, 13.7, tz + Math.sin(a) * 1.75, 0.42, 1.55, 0.42, PAL.limestoneB, 'stone', -a);
      }
      k.cyl(wx, 14.65, tz, 2.18, 2.02, 0.42, PAL.travertine, 'stone', 8);
      // Conical terracotta turret spire rising to y = 19.6m
      k.cyl(wx, 16.9, tz, 0.25, 2.28, 4.2, PAL.terraA, 'roof', 8);
      k.cyl(wx, 19.4, tz, 0.14, 0.26, 0.9, PAL.bronzeGilt, 'metal', 8);
    }
  }

  // Overhead Sluice Arch bridge block (leaves 8.2m clean headroom below!)
  addSolid(k, -4.0, 4.0, tz - 3.2, tz + 3.2, 18.5, 8.2);

  // Real warm amber PointLights: Gateway Lantern + Glowing Belfry Interior!
  if (scene) {
    addPointLight(scene, tx, 7.6, tz, 0xffa64a, 4.8, 22);
    addPointLight(scene, tx, 25.5, tz, 0xffb552, 7.5, 32);
  }

  if (!draw) return;

  // Monumental central walk-through Sluice Arch (span = 8.0m, springs at y = 4.2m -> crown at y = 8.2m!)
  buildStoneArch(k, tx, tz, 0, {
    span: 8.0,
    ySpring: 4.2,
    wallTop: 11.4,
    depth: 6.2,
    voussoirThick: 0.72,
    segments: 13,
    wallCol: PAL.limestoneA,
    voussoirA: PAL.travertine,
    voussoirB: PAL.limestoneWarm,
    keystoneCol: PAL.bronzeGilt,
    soffitCol: PAL.limestoneB,
  });

  // Raised oak-and-bronze Tidal Floodgate Portcullis Beam tucked high inside arch (y = 7.2..8.2m)
  k.box(tx, 7.65, tz, 7.6, 0.42, 0.48, PAL.oakDark, 'wood');
  k.box(tx, 8.08, tz, 7.6, 0.22, 0.56, PAL.bronzeDark, 'metal');
  for (let i = -3; i <= 3; i++) {
    k.box(tx + i * 1.05, 7.28, tz, 0.18, 0.48, 0.18, PAL.ironDark, 'metal');
  }
  // Festival banners flanking the high sluice piers at y = 7.4..4.6m (strictly above eye band!)
  for (const s of [-1, 1]) {
    buildFestivalBanner(k, s * 6.8, 7.2, tz + 3.55, 0, {
      width: 1.45,
      height: 3.1,
      color: s < 0 ? PAL.bannerCrimson : PAL.bannerIndigo,
    });
  }

  // Lower Clockwork Drum (y = 11.2..18.8m) straddling the twin piers
  k.box(tx, 11.45, tz, 19.6, 0.65, 7.0, PAL.travertine, 'stone');
  k.box(tx, 15.0, tz, 17.6, 6.6, 6.2, PAL.limestoneB, 'stone');
  k.box(tx, 18.55, tz, 18.8, 0.72, 7.0, PAL.travertine, 'stone');
  // Oxidized verdigris copper cornice flashing
  k.box(tx, 19.05, tz, 17.8, 0.32, 6.4, PAL.verdigris, 'metal');

  // Sculpted Giant Solstice Tide Clock Dials (BOTH South & North faces at y = 14.9m!)
  for (const faceZ of [-1, 1]) {
    const f = frontage(k, tx, tz + faceZ * 3.16, faceZ > 0 ? 0 : PI);
    // Dark slate astronomical dial face
    f.geo(new T.CylinderGeometry(2.35, 2.35, 0.16, 20).rotateX(HALF), 0, 14.9, 0.08, PAL.basaltDark, 'stone');
    // Outer gilded bronze zodiac ring
    buildBeveledRing(k, tx, 14.9, tz + faceZ * 3.24, 2.38, 0.28, 0.22, HALF, 0, 0, 24, PAL.bronzeGilt, 'metal');
    // Inner bronze compass ring
    buildBeveledRing(k, tx, 14.9, tz + faceZ * 3.26, 1.38, 0.16, 0.14, HALF, 0, 0, 20, PAL.bronzeMid, 'metal');
    // 12 bold radial hour bosses
    for (let h = 0; h < 12; h++) {
      const a = (h * TAU) / 12;
      f.box(Math.sin(a) * 1.92, 14.9 + Math.cos(a) * 1.92, 0.18, 0.22, 0.22, 0.14, PAL.bronzeGilt, 'metal');
    }
    // Central gilded sun boss + dramatic diagonal tide indicator hand
    f.ball(0, 14.9, 0.24, 0.38, 0.38, 0.18, PAL.solarOrb, 'emissive', 1);
    f.rod(0, 14.9, 0.22, 1.25, 16.35, 0.22, 0.11, PAL.bronzeGilt, 'metal', 6);
    f.rod(0, 14.9, 0.22, -0.85, 14.1, 0.22, 0.09, PAL.bronzeGilt, 'metal', 6);
  }

  // Monumental Stepped Octagonal Belfry Shaft (y = 19.2..33.4m)
  k.cyl(tx, 20.4, tz, 5.7, 6.2, 2.4, PAL.limestoneA, 'stone', 8);
  k.cyl(tx, 21.8, tz, 6.0, 5.8, 0.45, PAL.travertine, 'stone', 8);

  // Open Octagonal Belfry Chamber (y = 22.0..31.8m) — 8 heavy limestone piers framing glowing bell!
  const belfryR = 5.1;
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8 + PI / 8;
    const px = tx + Math.cos(a) * belfryR;
    const pz = tz + Math.sin(a) * belfryR;
    k.box(px, 26.9, pz, 1.28, 9.8, 1.28, PAL.limestoneB, 'stone', -a);
    k.box(px, 22.3, pz, 1.48, 0.65, 1.48, PAL.travertine, 'stone', -a);
    k.box(px, 31.5, pz, 1.52, 0.68, 1.52, PAL.travertine, 'stone', -a);
  }
  // Shadowed inner core ceiling & lower belfry sill so silhouette reads crisply at 100m
  k.cyl(tx, 22.8, tz, 4.6, 4.6, 1.6, PAL.recessStone, 'stone', 8);
  k.cyl(tx, 31.6, tz, 5.2, 5.2, 1.4, PAL.recessStone, 'stone', 8);
  // Belfry crown entablature & projecting gallery cornice
  k.cyl(tx, 32.6, tz, 6.15, 5.75, 1.1, PAL.travertine, 'stone', 8);
  k.cyl(tx, 33.4, tz, 5.6, 6.1, 0.55, PAL.verdigrisDark, 'metal', 8);

  // Massive Cast-Bronze Great Solstice Bell suspended inside the Belfry (y = 24.4..28.8m)
  k.cyl(tx, 25.0, tz, 1.25, 2.05, 1.35, PAL.bronzeMid, 'metal', 14);
  k.cyl(tx, 26.6, tz, 1.05, 1.30, 1.95, PAL.bronzeDark, 'metal', 14);
  k.sphere(tx, 27.6, tz, 1.08, 0.72, 1.08, PAL.bronzeGilt, 'metal', 1);
  // Heavy oak bell yoke timber
  k.box(tx, 28.6, tz, 4.2, 0.65, 0.75, PAL.oakDark, 'wood');
  // Warm amber hanging belfry glow lantern inside bell mouth
  k.sphere(tx, 24.3, tz, 0.52, 0.52, 0.52, PAL.emberGlow, 'emissive', 1);

  // Ribbed Verdigris-Copper Cupola Dome (y = 33.6..38.4m)
  k.sphere(tx, 33.8, tz, 5.2, 4.6, 5.2, PAL.verdigris, 'metal', 2);
  // 8 bold gilded bronze cupola ribs
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    const x1 = tx + Math.cos(a) * 5.25;
    const z1 = tz + Math.sin(a) * 5.25;
    const x2 = tx + Math.cos(a) * 1.45;
    const z2 = tz + Math.sin(a) * 1.45;
    k.rod(x1, 33.8, z1, x2, 38.3, z2, 0.16, PAL.bronzeGilt, 'metal', 6);
  }
  // Lantern pedestal ring supporting the giant armillary sphere
  k.cyl(tx, 38.6, tz, 1.85, 2.25, 1.3, PAL.travertine, 'stone', 10);
  k.cyl(tx, 39.4, tz, 1.45, 1.75, 0.65, PAL.bronzeDark, 'metal', 10);

  // 3 GIGANTIC INTERLOCKING GILDED-BRONZE ARMILLARY RINGS (y = 37..51.5m!)
  // Thick bold cross-sections (>= 0.36m) guarantee zero fine-line flicker & iconic skyline silhouette!
  const orbY = 44.2;
  buildBeveledRing(k, tx, orbY, tz, 7.4, 0.52, 0.40, 0.42, 0.18, 0.0, 32, PAL.bronzeGilt, 'metal');
  buildBeveledRing(k, tx, orbY, tz, 6.2, 0.46, 0.36, -0.68, 0.92, 0.25, 28, PAL.bronzeMid, 'metal');
  buildBeveledRing(k, tx, orbY, tz, 5.0, 0.40, 0.34, 1.12, -0.58, 0.15, 24, PAL.bronzeGilt, 'metal');

  // Heavy bronze meridian axle piercing the solar core up to y = 52.0m!
  k.cyl(tx, 45.2, tz, 0.22, 0.34, 12.6, PAL.bronzeDark, 'metal', 8);
  k.cyl(tx, 51.4, tz, 0.04, 0.32, 1.4, PAL.bronzeGilt, 'metal', 8);
  // Glowing Golden Solar Core Orb suspended in the center of the rings
  k.sphere(tx, orbY, tz, 1.72, 1.72, 1.72, PAL.solarOrb, 'emissive', 2);
  buildBeveledRing(k, tx, orbY, tz, 2.35, 0.20, 0.18, 0.2, 0.0, 0.1, 20, PAL.bronzeGilt, 'metal');
}

// ============================================================================
// 2. GRAND DOUBLE-TIER ROMAN AQUEDUCT VIADUCT (X: -52..+52, Z: 9.0..14.0, y=6.80m)
//    Walkable elevated roadway with 6.15m clean headroom below & dramatic framing arches!
// ============================================================================
export function buildDoubleViaduct(k, scene, draw = true) {
  const zMin = 9.0;
  const zMax = 14.0;
  const zMid = 11.5;
  const depth = zMax - zMin; // 5.0m
  const deckBot = 6.15;
  const deckTop = 6.80;

  // Walkable viaduct deck collider spanning X = -52..+52 (6.15m headroom underneath!)
  addSolid(k, -52.0, 52.0, zMin, zMax, deckTop, deckBot);

  // 6 Monumental Roman Piers at X = -40.5, -25.0, -9.5, +9.5, +25.0, +40.5 (2.2m x 5.0m)
  // Note: Central opening [-8.4, +8.4] = 16.8m wide; flanking openings = 13.3m wide!
  // Actor sightline lane X = -16.5 runs right through the center of [-23.9, -10.6]!
  const pierXs = [-40.5, -25.0, -9.5, 9.5, 25.0, 40.5];
  for (const px of pierXs) {
    addSolidBox(k, px, zMid, 2.2, depth, deckBot, 0);
  }

  // Sturdy parapet walls along South edge (Z: 13.45..14.0) and North edge (Z: 9.0..9.55,
  // leaving openings at X: -52..-47.6 and +47.6..+52 for the West/East Ascent Stairs!)
  const paraTop = deckTop + 1.02; // 7.82m (waist-high cover with open sightlines!)
  addSolid(k, -52.0, 52.0, 13.45, 14.0, paraTop, deckTop);
  addSolid(k, -47.6, 47.6, 9.0, 9.55, paraTop, deckTop);

  if (scene) {
    addPointLight(scene, 0.0, 4.6, zMid, 0xffa248, 4.6, 22);
  }

  if (!draw) return;

  // Pier masonry with weathered dark plinths, bold molded impost capitals & projecting cutwaters
  for (const px of pierXs) {
    buildStratifiedBlock(k, px, zMid, 2.2, depth, deckBot, {
      plinthH: 1.05,
      plinthCol: PAL.plinthDark,
      wallCol: PAL.limestoneA,
      corniceCol: PAL.travertine,
      solid: false,
    });
    // Impost springer capital at y = 2.55m
    k.box(px, 2.55, zMid, 2.56, 0.34, depth + 0.34, PAL.travertine, 'stone');
    // Dramatic flanking pilasters on north & south pier faces
    for (const sz of [-1, 1]) {
      k.box(px, 3.1, zMid + sz * (depth * 0.5 + 0.18), 1.35, 5.9, 0.36, PAL.limestoneB, 'stone');
    }
  }

  // Segmental Roman stone arches spanning every bay between piers!
  const spans = [
    [-46.25, 9.3, 2.4, 2.6],  // West outer bay (-52..-41.6)
    [-32.75, 13.3, 2.5, 2.7], // West wing bay (-39.4..-26.1)
    [-17.25, 13.3, 2.5, 2.7], // West plaza bay (-23.9..-10.6) -> X=-16.5 combat lane passes right under!
    [0.0, 16.8, 2.3, 3.0],    // Central Triumphal Arch (-8.4..+8.4) -> frames Sundial & Astrolabe Tower!
    [17.25, 13.3, 2.5, 2.7],  // East plaza bay (+10.6..+23.9)
    [32.75, 13.3, 2.5, 2.7],  // East wing bay (+26.1..+39.4)
    [46.25, 9.3, 2.4, 2.6],   // East outer bay (+41.6..+52)
  ];
  for (const [cx, span, ySpr, rise] of spans) {
    buildSegmentalArch(k, cx, zMid, 0, {
      span,
      ySpring: ySpr,
      rise,
      wallTop: deckBot,
      depth: depth - 0.14,
      voussoirThick: 0.60,
      segments: span > 15 ? 15 : 11,
    });
  }

  // Continuous travertine viaduct roadway deck + bold molded entablature cornice
  k.box(0, deckBot + 0.22, zMid, 104.4, 0.44, depth + 0.36, PAL.travertine, 'stone');
  k.box(0, deckTop - 0.12, zMid, 104.0, 0.24, depth - 0.04, PAL.paveB, 'pave');

  // Sculpted Parapet Walls with classical merlons & arched viewing embrasures (NO thin bars!)
  // South parapet (-52..+52)
  k.box(0, deckTop + 0.46, 13.72, 104.0, 0.92, 0.54, PAL.limestoneA, 'stone');
  k.box(0, deckTop + 0.96, 13.72, 104.2, 0.14, 0.64, PAL.travertine, 'stone');
  // North parapet (-47.6..+47.6 — leaving clean open stair entries on outer ends!)
  k.box(0, deckTop + 0.46, 9.28, 95.2, 0.92, 0.54, PAL.limestoneA, 'stone');
  k.box(0, deckTop + 0.96, 9.28, 95.4, 0.14, 0.64, PAL.travertine, 'stone');

  // Bold spaced limestone parapet piers / merlons along both edges (gives dramatic aqueduct rhythm!)
  for (let x = -46; x <= 46; x += 4.6) {
    for (const pz of [9.28, 13.72]) {
      k.box(x, deckTop + 0.72, pz, 0.78, 1.44, 0.72, PAL.limestoneB, 'stone');
      k.box(x, deckTop + 1.48, pz, 0.90, 0.14, 0.84, PAL.travertine, 'stone');
    }
  }

  // Monumental Upper-Tier Twin Portal Arches straddling the viaduct roadway at X = +/- 9.5
  // (Marks the Roman Double-Tier Aqueduct identity without blocking the Astrolabe Bell-Tower axis!)
  for (const s of [-1, 1]) {
    const px = s * 9.5;
    for (const pz of [9.32, 13.68]) {
      k.box(px, deckTop + 2.6, pz, 1.45, 5.2, 0.92, PAL.limestoneB, 'stone');
      k.box(px, deckTop + 5.25, pz, 1.72, 0.42, 1.15, PAL.travertine, 'stone');
    }
    // Overhead cross-arch spanning across the roadway at y = 10.6..12.8m (4m headroom on viaduct!)
    buildStoneArch(k, px, zMid, HALF, {
      span: 3.4,
      ySpring: deckTop + 3.1,
      wallTop: deckTop + 5.45,
      depth: 1.38,
      voussoirThick: 0.42,
      segments: 9,
    });
    k.box(px, deckTop + 5.68, zMid, 1.85, 0.42, depth + 0.45, PAL.travertine, 'stone');
    // Subtle verdigris water-trough cap + warm saffron festival banner on outer viaduct piers
    k.box(px, deckTop + 6.02, zMid, 1.45, 0.28, depth + 0.1, PAL.verdigris, 'metal');
    buildFestivalBanner(k, px, deckBot - 0.35, zMax + 0.36, 0, {
      width: 1.15,
      height: 2.35,
      color: PAL.bannerSaffron,
    });
  }
}

// ============================================================================
// 3. EAST MESO LANDMARK: 24m Half-Built Wooden Caravel Ship Hull & 22m Shipyard Crane
//    Unmistakable maritime industrial silhouette even in grayscale!
// ============================================================================
export function buildDrydockCaravel(k, scene, draw = true) {
  const cx = 41.0;
  const cz = 8.5; // Hull spans Z = -3.2 (stern) to Z = +20.2 (prow) -> 23.4m long + 4.5m bowsprit!

  // Clean AABB collider around the ship cradle & lower hull so players take cover & navigate smoothly
  addSolid(k, 37.3, 44.7, -3.3, 20.2, 3.8, 0);

  // Crane stone pedestal on East Drydock Wharf (y = 3.2m -> 5.2m)
  const crX = 57.5;
  const crZ = 18.0;
  addSolid(k, crX - 1.7, crX + 1.7, crZ - 1.7, crZ + 1.7, 5.2, 3.2);

  if (scene) {
    addPointLight(scene, 42.0, 3.2, 10.0, 0xff8c38, 5.2, 25);
  }

  if (!draw) return;

  // Recessed Basalt Drydock Slipway Curb framing the ship (y = 0..0.38m)
  for (const s of [-1, 1]) {
    k.box(cx + s * 4.35, 0.18, cz, 0.65, 0.36, 25.0, PAL.basaltDark, 'stone');
  }
  // Massive oak keel blocks supporting the hull every 2.8m
  for (let z = -2.2; z <= 19.2; z += 2.65) {
    k.box(cx, 0.42, z, 2.2, 0.84, 0.58, PAL.basaltMid, 'stone');
    k.box(cx, 0.96, z, 1.65, 0.28, 0.46, PAL.oakDark, 'wood');
  }

  // Heavy central oak keel spine running full length of hull
  k.box(cx, 1.28, cz, 0.72, 0.58, 23.0, PAL.oakDark, 'wood');

  // 14 Bold Curved Structural Oak Ship Ribs (gives iconic cathedral-like Caravel skeleton!)
  const ribCount = 14;
  for (let i = 0; i < ribCount; i++) {
    const t = i / (ribCount - 1); // 0 = stern (-2.8), 1 = prow (+19.4)
    const rz = -2.8 + t * 22.2;
    // Taper hull beam toward stern and sharply toward prow
    const beamFactor = Math.sin(t * PI * 0.88 + 0.18);
    const halfBeam = 1.45 + 2.35 * beamFactor;
    const gunwaleY = 4.6 + (1 - t) * 1.4 + (t > 0.75 ? (t - 0.75) * 4.2 : 0);

    for (const s of [-1, 1]) {
      // 4-segment sweeping curved rib timber (bold 0.26m x 0.30m cross-section!)
      const pts = [
        [cx, 1.25],
        [cx + s * (halfBeam * 0.52), 1.65],
        [cx + s * (halfBeam * 0.92), 2.75],
        [cx + s * (halfBeam * 1.04), 4.15],
        [cx + s * (halfBeam * 0.96), gunwaleY],
      ];
      for (let seg = 0; seg < pts.length - 1; seg++) {
        const [x0, y0] = pts[seg];
        const [x1, y1] = pts[seg + 1];
        k.rod(x0, y0, rz, x1, y1, rz, 0.16, seg < 2 ? PAL.oakDark : PAL.oakMid, 'wood', 6);
      }
      // Diagonal timber slipway shoring props holding the hull upright
      if (i % 2 === 1 && i < ribCount - 1) {
        k.rod(cx + s * (halfBeam + 1.05), 0.05, rz, cx + s * (halfBeam * 0.88), 2.85, rz, 0.13, PAL.oakLight, 'wood', 6);
      }
    }
    // Heavy transverse oak deck beams connecting port & starboard ribs
    if (i % 2 === 0) {
      k.box(cx, 3.65, rz, halfBeam * 1.92, 0.28, 0.30, PAL.oakMid, 'wood');
    }
  }

  // Lower tarred-oak hull planking strakes (y = 1.3..3.5m) wrapping port & starboard flanks
  for (let i = 0; i < ribCount - 1; i++) {
    const t = (i + 0.5) / (ribCount - 1);
    const rz = -2.8 + t * 22.2;
    const beamFactor = Math.sin(t * PI * 0.88 + 0.18);
    const halfBeam = 1.45 + 2.35 * beamFactor;
    const segLen = 1.78;
    for (const s of [-1, 1]) {
      k.box(cx + s * (halfBeam * 0.82), 2.15, rz, 0.22, 0.92, segLen, PAL.oakDark, 'wood');
      k.box(cx + s * (halfBeam * 0.98), 3.10, rz, 0.22, 0.92, segLen, PAL.oakMid, 'wood');
      // Heavy outer sheer wale rail timber along gunwale
      k.box(cx + s * (halfBeam * 1.02), 4.25, rz, 0.26, 0.34, segLen + 0.06, PAL.oakLight, 'wood');
    }
  }

  // Towering Carved Stern Transom Castle (Z = -3.1, y = 1.2..8.2m)
  k.box(cx, 4.6, -3.05, 4.8, 6.2, 0.55, PAL.oakDark, 'wood');
  k.box(cx, 7.85, -3.05, 5.2, 0.45, 0.68, PAL.bronzeMid, 'metal');
  // Recessed stern gallery windows (above eye height at y = 5.8m)
  for (const sx of [-1.25, 0, 1.25]) {
    k.box(cx + sx, 5.85, -3.36, 0.72, 1.15, 0.10, 0x2c3c45, 'glass');
    k.box(cx + sx, 5.22, -3.40, 0.86, 0.14, 0.18, PAL.bronzeDark, 'metal');
  }

  // Sweeping Curved Prow Stempost & 10m Angled Bowsprit (Z = +19.5..+25.5, y = 1.2..9.6m!)
  k.rod(cx, 1.3, 19.6, cx, 4.8, 20.6, 0.28, PAL.oakDark, 'wood', 8);
  k.rod(cx, 4.8, 20.6, cx, 7.6, 21.6, 0.24, PAL.oakMid, 'wood', 8);
  // Dramatic angled bowsprit mast jutting south-upward
  k.rod(cx, 4.6, 17.5, cx, 9.6, 25.4, 0.24, PAL.oakLight, 'wood', 8);
  // Stub mainmast rising amidships (Z = 7.5, y = 1.2..13.5m) with timber crow's nest platform!
  k.cyl(cx, 7.4, 7.5, 0.32, 0.44, 12.2, PAL.oakMid, 'wood', 10);
  k.cyl(cx, 11.4, 7.5, 1.35, 1.15, 0.45, PAL.oakDark, 'wood', 10);
  k.box(cx, 12.1, 7.5, 5.4, 0.26, 0.28, PAL.oakLight, 'wood'); // Unrigged timber yardarm!

  // 22m Riveted Iron Shipyard Jib Crane on the East Wharf (X = 57.5, Z = 18.0, y = 3.2..22.0m!)
  buildStratifiedBlock(k, crX, crZ, 3.4, 3.4, 2.0, {
    bottom: 3.2,
    plinthH: 0.4,
    plinthCol: PAL.basaltDark,
    wallCol: PAL.basaltMid,
    corniceCol: PAL.basaltCap,
    solid: false,
  });
  // Riveted dark-iron slewing turntable & tapered A-frame mast (y = 5.2..17.2m)
  k.cyl(crX, 5.65, crZ, 1.35, 1.48, 0.9, PAL.ironDark, 'metal', 10);
  k.box(crX, 8.8, crZ, 1.65, 5.6, 1.65, PAL.ironMid, 'metal');
  k.box(crX, 13.8, crZ, 1.25, 4.8, 1.25, PAL.ironDark, 'metal');
  // Counterweight stone ballast box pointing East
  k.box(crX + 3.2, 11.4, crZ + 0.8, 3.6, 1.8, 2.2, PAL.basaltDark, 'stone');
  k.rod(crX, 16.0, crZ, crX + 4.2, 12.0, crZ + 1.0, 0.22, PAL.ironMid, 'metal', 6);
  // Heavy twin-girder jib boom cantilevers WNW over the Caravel hull up to (44.0, 22.0, 12.5)!
  const tipX = 44.2, tipY = 22.0, tipZ = 12.4;
  for (const off of [-0.42, 0.42]) {
    k.rod(crX, 7.2, crZ + off, tipX, tipY, tipZ + off * 0.5, 0.22, PAL.ironDark, 'metal', 6);
    k.rod(crX, 16.0, crZ + off * 0.6, tipX, tipY + 0.35, tipZ + off * 0.4, 0.16, PAL.bronzeDark, 'metal', 6);
  }
  // Crane head pulley housing + thick hoist chain + suspended oak keel timber!
  k.box(tipX, tipY - 0.1, tipZ, 1.15, 0.95, 1.15, PAL.bronzeMid, 'metal');
  k.cyl(tipX, 16.5, tipZ, 0.08, 0.08, 10.2, PAL.ironDark, 'metal', 6);
  k.box(tipX, 11.4, tipZ, 0.52, 0.52, 6.4, PAL.oakLight, 'wood', 0.35);
}

// ============================================================================
// 4. NORTH HIGH GROUND: Solstice Observatory & Sea-Cliff Bastion (y=3.2m & y=6.4m)
//    Twin ceremonial stairs, semi-circular Observatory Colonnade, North Beacon & Sea Overlook!
// ============================================================================
export function buildNorthBastion(k, scene, draw = true) {
  const yCourt = 3.20;
  const yRampart = 6.40;

  // Front vaulted apron deck (X: -48..+48, Z: -40..-32, bottom: 2.65, top: 3.20)
  addSolid(k, -48.0, 48.0, -40.0, -32.0, yCourt, 2.65);
  // Solid northern bedrock fortress court (X: -48..+48, Z: -60.5..-40.0, bottom: 0, top: 3.20)
  addSolid(k, -48.0, 48.0, -60.5, -40.0, yCourt, 0.0);

  // Calm battered limestone Bastion Retaining Wall along Z = -34..-32 between the twin ceremonial stairs
  // (Viewed directly by extra surface wall camera `bastion_retaining` at (-10.0, 1.75, -26.5, yaw=0)!)
  addSolid(k, -14.8, 14.8, -34.0, -32.0, yCourt, 0.0);
  // Outer retaining flanks beyond stairs
  addSolid(k, -48.0, -20.5, -34.0, -32.0, yCourt, 0.0);
  addSolid(k, 20.5, 48.0, -34.0, -32.0, yCourt, 0.0);

  // Seamless Tier-1 Promenade Connectors linking West Salt Terrace & East Drydock Wharf to North Bastion
  addSolid(k, -54.0, -46.0, -36.0, -24.0, yCourt, 2.65);
  addSolid(k, 46.0, 54.0, -36.0, -24.0, yCourt, 2.65);

  // Twin Monumental Ceremonial Staircases (0.0 -> 3.20m: 10 steps x 0.32m rise x 0.70m tread = 7.0m run!)
  // Pale sunlit travertine steps give grand Mediterranean readability & crisp silhouette backdrop for long-lane actors!
  // NW Stair: X = -20.0..-15.0, Z = -32.0..-25.0 (climbing -z)
  buildSteppedStair(k, {
    minX: -20.0, maxX: -15.0, minZ: -32.0, maxZ: -25.0,
    y0: 0.0, y1: yCourt, dir: '-z', steps: 10, baseBottom: 0.0,
    stepCol: PAL.travertine, treadCol: PAL.travertine, riserShadowCol: PAL.limestoneB,
    balustrade: true, draw,
  });
  // NE Stair: X = +15.0..+20.0, Z = -32.0..-25.0 (climbing -z)
  buildSteppedStair(k, {
    minX: 15.0, maxX: 20.0, minZ: -32.0, maxZ: -25.0,
    y0: 0.0, y1: yCourt, dir: '-z', steps: 10, baseBottom: 0.0,
    stepCol: PAL.travertine, treadCol: PAL.travertine, riserShadowCol: PAL.limestoneB,
    balustrade: true, draw,
  });

  // Twin Elevated Sea-Cliff Bastion Watchtowers (y = 6.40m) + 10-step stone rampart stairs from y = 3.20m!
  for (const s of [-1, 1]) {
    const wx0 = s < 0 ? -38.0 : 22.0;
    const wx1 = s < 0 ? -22.0 : 38.0;
    addSolid(k, wx0, wx1, -58.5, -50.0, yRampart, yCourt);
    // Rampart stairs climbing -z from Z = -43.5 (y=3.20) to Z = -50.0 (y=6.40)
    const sx0 = s < 0 ? -28.0 : 24.0;
    const sx1 = s < 0 ? -24.0 : 28.0;
    buildSteppedStair(k, {
      minX: sx0, maxX: sx1, minZ: -50.0, maxZ: -43.5,
      y0: yCourt, y1: yRampart, dir: '-z', steps: 10, baseBottom: yCourt,
      balustrade: true, draw,
    });
    // Low fortress battlements around outer Watchtower edges (Z = -58.5, outer X, inner parapet except stair mouth)
    addSolid(k, wx0, wx1, -58.8, -58.0, yRampart + 1.05, yRampart);
    addSolid(k, s < 0 ? wx0 : wx1 - 0.8, s < 0 ? wx0 + 0.8 : wx1, -58.5, -50.0, yRampart + 1.05, yRampart);
  }

  // Northern Crenellated Fortress Sea-Wall Parapet along Z = -60.5 (with open vista embrasures!)
  addSolid(k, -48.0, 48.0, -61.2, -60.3, yCourt + 1.05, yCourt);
  // Bastion South balustrade along Z = -32.0 (leaving wide open mouths at the twin ceremonial stairs!)
  addSolid(k, -14.6, 14.6, -32.45, -31.95, yCourt + 0.96, yCourt);
  addSolid(k, -46.0, -20.5, -32.45, -31.95, yCourt + 0.96, yCourt);
  addSolid(k, 20.5, 46.0, -32.45, -31.95, yCourt + 0.96, yCourt);

  // North Bastion Solstice Ritual Beacon at (0.0, 3.2, -50.0)
  buildRitualBeacon(k, scene, 0.0, yCourt, -50.0, {
    plinthR: 1.05,
    plinthH: 1.15,
    lightColor: 0xff8e34,
    lightIntensity: 6.2,
    lightRange: 30,
    tall: true,
    draw,
  });

  // Flanking Observatory Colonnade PointLights
  if (scene) {
    addPointLight(scene, -28.0, 5.8, -42.0, 0xffa44a, 4.5, 22);
    addPointLight(scene, 28.0, 5.8, -42.0, 0xffa44a, 4.5, 22);
  }

  // Semi-circular Solstice Observatory Colonnade around (0, 3.2, -50), radius = 12.2m
  // Placed on SW, W, E, SE arcs (leaving South approach [-5.5, +5.5] & North sea vista completely open!)
  const obsAngles = [-2.55, -2.10, -1.65, -1.20, 1.20, 1.65, 2.10, 2.55]; // 0 = South (+Z), +/-PI = North (-Z)
  const obsR = 12.2;
  for (const ang of obsAngles) {
    const px = Math.sin(ang) * obsR;
    const pz = -50.0 + Math.cos(ang) * obsR;
    addSolidBox(k, px, pz, 1.15, 1.15, yCourt + 6.4, yCourt);
  }

  if (!draw) return;

  // Main Bastion Court Paving Slab & Stratified Retaining Walls
  k.box(0, yCourt - 0.28, -46.2, 96.4, 0.56, 28.6, PAL.travertine, 'stone');
  k.box(0, yCourt - 0.02, -46.2, 95.6, 0.08, 28.0, PAL.paveA, 'pave');

  // West & East Wing Connector Decks
  for (const s of [-1, 1]) {
    const cx = s * 50.0;
    k.box(cx, yCourt - 0.28, -30.0, 8.2, 0.56, 12.2, PAL.travertine, 'stone');
    k.box(cx, yCourt - 0.02, -30.0, 7.8, 0.08, 11.8, PAL.paveB, 'pave');
    // Supporting colonnade piers underneath wing connector
    for (const cz of [-34.5, -25.5]) {
      buildColumn(k, cx - s * 2.5, 0, cz, yCourt - 0.55, 0.48);
    }
  }

  // Calm dressed stone Battered Retaining Wall along Z = -32 (central & outer spans)
  buildStratifiedBlock(k, 0, -33.0, 29.6, 2.0, yCourt, {
    plinthH: 0.78,
    plinthCol: PAL.plinthDark,
    wallCol: PAL.limestoneA,
    corniceCol: PAL.travertine,
    solid: false,
  });
  for (const s of [-1, 1]) {
    buildStratifiedBlock(k, s * 34.2, -33.0, 27.4, 2.0, yCourt, {
      plinthH: 0.78,
      plinthCol: PAL.plinthDark,
      wallCol: s < 0 ? PAL.limestoneC : PAL.basaltMid,
      corniceCol: s < 0 ? PAL.travertine : PAL.basaltCap,
      solid: false,
    });
  }

  // South balustrade coping & stone piers overlooking Central Plaza
  for (const [bx, bw] of [[0, 29.2], [-33.2, 25.5], [33.2, 25.5]]) {
    k.box(bx, yCourt + 0.45, -32.2, bw, 0.90, 0.48, PAL.limestoneB, 'stone');
    k.box(bx, yCourt + 0.94, -32.2, bw + 0.12, 0.14, 0.58, PAL.travertine, 'stone');
  }

  // Northern Fortress Sea-Wall Crenellations along Z = -60.75 (wide viewing embrasures over sea!)
  k.box(0, yCourt + 0.48, -60.75, 96.2, 0.96, 0.88, PAL.limestoneA, 'stone');
  k.box(0, yCourt + 1.00, -60.75, 96.4, 0.14, 0.98, PAL.travertine, 'stone');
  for (let x = -45; x <= 45; x += 5.0) {
    k.box(x, yCourt + 1.24, -60.75, 1.65, 0.62, 0.92, PAL.limestoneB, 'stone');
    k.box(x, yCourt + 1.60, -60.75, 1.80, 0.12, 1.02, PAL.travertine, 'stone');
  }

  // Inlaid Circular Observatory Celestial Star-Chart Paving at y = 3.22m around (0, -50)
  // Dark volcanic basalt meridian bands + pale travertine rings give rich chiaroscuro depth!
  buildBeveledRing(k, 0, yCourt + 0.025, -50.0, 15.6, 2.20, 0.05, 0, 0, 0, 36, PAL.basaltDark, 'pave');
  buildBeveledRing(k, 0, yCourt + 0.03, -50.0, 12.2, 1.18, 0.06, 0, 0, 0, 32, PAL.travertine, 'pave');
  buildBeveledRing(k, 0, yCourt + 0.03, -50.0, 9.2, 1.55, 0.05, 0, 0, 0, 28, PAL.basaltDark, 'pave');
  buildBeveledRing(k, 0, yCourt + 0.03, -50.0, 6.2, 0.72, 0.06, 0, 0, 0, 24, PAL.paveSlate, 'pave');
  buildBeveledRing(k, 0, yCourt + 0.04, -50.0, 3.2, 0.24, 0.06, 0, 0, 0, 20, PAL.bronzeMid, 'metal');
  // 8 dark-basalt radial meridian spokes anchoring the celestial amphitheater court
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4;
    k.box(Math.sin(a) * 11.4, yCourt + 0.028, -50.0 + Math.cos(a) * 11.4, 0.92, 0.05, 12.6, PAL.basaltDark, 'pave', a);
  }
  // Dark basalt courtyard border flagstones along the west & east promenade approaches
  for (let gx = -22; gx <= 22; gx += 4.4) {
    for (let gz = -58; gz <= -35; gz += 4.4) {
      if (Math.hypot(gx, gz + 50.0) < 16.5) continue;
      if ((Math.round(gx / 4.4) + Math.round(gz / 4.4)) % 2 === 0) {
        k.box(gx, yCourt + 0.024, gz, 3.7, 0.045, 3.7, PAL.basaltDark, 'pave');
      }
    }
  }

  // Semi-circular Solstice Observatory Columns & Curved Architrave Beam!
  const ptsL = [];
  const ptsR = [];
  for (const ang of obsAngles) {
    const px = Math.sin(ang) * obsR;
    const pz = -50.0 + Math.cos(ang) * obsR;
    buildColumn(k, px, yCourt, pz, 6.0, 0.52, {
      shaftCol: PAL.limestoneB,
      capCol: PAL.travertine,
      plinthCol: PAL.basaltDark,
      sides: 12,
    });
    if (ang < 0) ptsL.push([px, pz]);
    else ptsR.push([px, pz]);
  }
  // Connect each arc's 4 columns with bold travertine architrave entablature beams + verdigris trim
  for (const arc of [ptsL, ptsR]) {
    for (let i = 0; i < arc.length - 1; i++) {
      const [x0, z0] = arc[i];
      const [x1, z1] = arc[i + 1];
      const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);
      const len = Math.hypot(x1 - x0, z1 - z0) + 0.85;
      const yaw = Math.atan2(x1 - x0, z1 - z0) - HALF;
      k.box(mx, yCourt + 6.32, mz, len, 0.68, 1.18, PAL.travertine, 'stone', yaw);
      k.box(mx, yCourt + 6.82, mz, len + 0.16, 0.34, 1.38, PAL.limestoneB, 'stone', yaw);
      k.box(mx, yCourt + 7.12, mz, len, 0.22, 1.05, PAL.verdigris, 'metal', yaw);
    }
  }

  // Twin Elevated Sea-Cliff Watchtower Ramparts (y = 6.40m) with vaulted masonry facades & bronze braziers
  for (const s of [-1, 1]) {
    const cx = s * 30.0;
    const cz = -54.25;
    buildStratifiedBlock(k, cx, cz, 16.0, 8.5, yRampart - yCourt, {
      bottom: yCourt,
      plinthH: 0.55,
      plinthCol: PAL.plinthDark,
      wallCol: PAL.limestoneA,
      corniceCol: PAL.travertine,
      pilasters: true,
      solid: false,
    });
    k.box(cx, yRampart - 0.02, cz, 15.4, 0.08, 7.9, PAL.paveB, 'pave');
    // Watchtower parapets + corner merlons
    k.box(cx, yRampart + 0.50, -58.4, 16.0, 1.0, 0.80, PAL.limestoneB, 'stone');
    k.box(cx + s * 7.6, yRampart + 0.50, cz, 0.80, 1.0, 8.5, PAL.limestoneB, 'stone');
    k.box(cx, yRampart + 1.04, -58.4, 16.2, 0.14, 0.92, PAL.travertine, 'stone');
    // High watchtower stone pavilion corner lantern posts (dramatic silhouette at y = 6.4..10.5m)
    const lx = cx + s * 6.5;
    k.box(lx, yRampart + 1.8, -57.2, 1.35, 3.6, 1.35, PAL.limestoneB, 'stone');
    k.box(lx, yRampart + 3.72, -57.2, 1.65, 0.28, 1.65, PAL.travertine, 'stone');
    k.cyl(lx, yRampart + 4.45, -57.2, 0.15, 1.15, 1.25, PAL.verdigris, 'metal', 4);
  }
}
