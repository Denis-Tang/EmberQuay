import * as T from 'three';
import { frontage } from './facades.js';
import {
  PAL, PI, TAU, HALF, tint,
  addPointLight, addSolid, addSolidBox,
  buildStoneArch, buildSteppedStair, buildStratifiedBlock,
  buildWindowBay, buildBeveledRing, buildColumn, buildRitualBeacon,
  buildFestivalBanner, buildCypress, buildOliveTree,
  buildCargoStack, buildBollard, buildLanternPost,
} from './solstice-kit.js';

// ============================================================================
// 1. SOUTH-CENTRAL: Tidal Lock Basin & Quay (X: [-28, +28], Z: [18, 62])
// ============================================================================
export function buildTidalQuay(k, scene, rng, draw = true) {
  // South Quay Ritual Beacon at (0.0, 0.0, 48.0) — hero foreground anchor for Vista!
  buildRitualBeacon(k, scene, 0.0, 0.0, 48.0, {
    plinthR: 0.85,
    plinthH: 1.02,
    lightColor: 0xff9a3c,
    lightIntensity: 5.2,
    lightRange: 24,
    tall: false,
    draw,
  });

  // Grand Mid-Lock Masonry Arch Footbridge spanning the Tidal Lock Canal at Z: [29.0, 33.4]
  // Gentle 3-step arched deck rising 0 -> 0.32 -> 0.64 -> 0.96m (smoothly walkable, zero snagging!)
  const brZ0 = 29.0, brZ1 = 33.4, brZMid = 31.2;
  // Center crown span (X: -5.4..+5.4, top: 0.96m, bottom: 0.36m -> visible water flows beneath!)
  addSolid(k, -5.4, 5.4, brZ0, brZ1, 0.96, 0.36);
  for (const s of [-1, 1]) {
    // Approach steps: outer step (9.4..11.4 -> 0.32m), mid step (7.4..9.4 -> 0.64m), crown edge (5.4..7.4 -> 0.96m)
    const xA0 = s < 0 ? -11.4 : 9.4, xA1 = s < 0 ? -9.4 : 11.4;
    const xB0 = s < 0 ? -9.4 : 7.4,  xB1 = s < 0 ? -7.4 : 9.4;
    const xC0 = s < 0 ? -7.4 : 5.4,  xC1 = s < 0 ? -5.4 : 7.4;
    addSolid(k, xA0, xA1, brZ0, brZ1, 0.32, 0.0);
    addSolid(k, xB0, xB1, brZ0, brZ1, 0.64, 0.0);
    addSolid(k, xC0, xC1, brZ0, brZ1, 0.96, 0.0);
  }
  // Bridge stone side parapets (Z: 28.9..29.45 & 32.95..33.5, leaving 3.5m clear bridge walkway!)
  for (const pz0 of [28.9, 32.95]) {
    addSolid(k, -9.2, 9.2, pz0, pz0 + 0.55, 1.82, 0.64);
  }

  // Twin Carved Lock-Gate Winch Piers framing North & South canal mouths (X = +/-10.2, Z = 19.6 & 43.2)
  const winchPiers = [
    [-10.2, 43.2], [10.2, 43.2],
    [-10.2, 19.6], [10.2, 19.6],
  ];
  for (const [wx, wz] of winchPiers) {
    addSolidBox(k, wx, wz, 2.4, 2.4, 3.6, 0);
  }

  // Flanking South Quay Harbor Customs Houses along X = +/-29.5 (Z: 34..54)
  // West Quay Customs facade sits cleanly at X = -27.5 (viewed by `quay_west` surface camera at (-22.5, 1.75, 42, yaw=+HALF)!)
  buildStratifiedBlock(k, -29.8, 44.0, 4.6, 20.0, 8.6, {
    plinthH: 0.92,
    plinthCol: PAL.plinthDark,
    wallCol: PAL.limestoneA,
    upperCol: PAL.ochrePlasterA,
    corniceCol: PAL.travertine,
    roofCol: PAL.terraA,
    roofHeight: 2.2,
    pilasters: true,
    solid: true,
    draw,
  });
  // East Quay Maritime Shed (darker basalt & slate contrast!)
  buildStratifiedBlock(k, 29.8, 44.0, 4.6, 20.0, 8.2, {
    plinthH: 0.95,
    plinthCol: PAL.basaltDark,
    wallCol: PAL.basaltMid,
    upperCol: PAL.basaltLight,
    corniceCol: PAL.basaltCap,
    roofCol: PAL.slateRoof,
    roofHeight: 2.1,
    pilasters: true,
    solid: true,
    draw,
  });

  // Tactical Harbor Cargo Cover Stacks (well clear of X=-16.5 combat lane & Vista central axis!)
  buildCargoStack(k, -21.5, 0, 50.5, 2.8, 1.9, 1.24, { draw });
  buildCargoStack(k, 21.5, 0, 50.5, 2.8, 1.9, 1.24, { draw, woodCol: PAL.oakDark });
  buildCargoStack(k, 19.5, 0, 36.5, 2.6, 1.8, 1.18, { draw, woodCol: PAL.oakMid });
  buildCargoStack(k, -22.2, 0, 26.0, 2.2, 2.8, 1.22, { draw });

  // Mooring Bollards lining the wet quay canal curbs
  const bollards = [
    [-9.2, 23.5], [-9.2, 26.8], [-9.2, 35.8], [-9.2, 39.2],
    [9.2, 23.5],  [9.2, 26.8],  [9.2, 35.8],  [9.2, 39.2],
    [-6.5, 58.8], [6.5, 58.8],
  ];
  for (const [bx, bz] of bollards) buildBollard(k, bx, 0, bz, draw);

  // Harbor Lantern Posts illuminating South Quay (lamps high at y = 4.0m -> zero eye-band glare!)
  buildLanternPost(k, -11.5, 0, 53.5, -HALF, 4.5, draw);
  buildLanternPost(k, 11.5, 0, 53.5, HALF, 4.5, draw);

  // Timber Harbor Hoist Derrick on West Quay at (-13.0, 0, 47.0)
  addSolidBox(k, -13.0, 47.0, 1.4, 1.4, 3.2, 0);

  // Twin Harbor Arrival Obelisk Piers flanking the South Seawall (X = +/-13.5, Z = 60.8)
  for (const s of [-1, 1]) {
    addSolidBox(k, s * 13.5, 60.8, 2.2, 2.2, 5.2, 0);
  }

  if (!draw) return;

  // Recessed Shimmering Tidal Lock Canal (X: -8.5..+8.5, Z: 19.5..43.0)
  // Dark canal bed below + shimmering water mirror at y = +0.02 (FLAG_WATER via 'water' material!)
  k.box(0, -0.22, 31.25, 17.4, 0.24, 24.0, PAL.canalBed, 'dark');
  k.box(0, 0.015, 31.25, 17.0, 0.03, 23.5, PAL.canalWater, 'water');
  // Dressed limestone canal curb edging around the water basin (offset slightly proud for clean shadow line)
  for (const s of [-1, 1]) {
    k.box(s * 8.75, 0.08, 31.25, 0.56, 0.20, 24.2, PAL.paveCurb, 'stone');
  }
  for (const cz of [19.4, 43.1]) {
    k.box(0, 0.08, cz, 17.9, 0.20, 0.56, PAL.paveCurb, 'stone');
  }

  // Mid-Lock Arch Bridge visual masonry & arched span over canal water
  k.box(0, 0.72, brZMid, 10.8, 0.48, 4.4, PAL.limestoneA, 'stone');
  k.box(0, 0.94, brZMid, 10.8, 0.06, 4.3, PAL.paveB, 'pave');
  for (const s of [-1, 1]) {
    k.box(s * 10.4, 0.16, brZMid, 2.0, 0.32, 4.4, PAL.limestoneB, 'stone');
    k.box(s * 8.4, 0.32, brZMid, 2.0, 0.64, 4.4, PAL.limestoneA, 'stone');
    k.box(s * 6.4, 0.48, brZMid, 2.0, 0.96, 4.4, PAL.limestoneB, 'stone');
    for (const [sx, sy] of [[10.4, 0.31], [8.4, 0.63], [6.4, 0.95]]) {
      k.box(s * sx, sy, brZMid, 2.02, 0.05, 4.36, PAL.travertine, 'pave');
    }
  }
  // Bridge stone parapets & central keystone coping
  for (const pz of [29.18, 33.22]) {
    k.box(0, 1.32, pz, 18.4, 0.92, 0.52, PAL.limestoneB, 'stone');
    k.box(0, 1.82, pz, 18.6, 0.14, 0.64, PAL.travertine, 'stone');
    for (const px of [-8.8, -4.4, 0, 4.4, 8.8]) {
      k.box(px, 1.44, pz, 0.72, 1.16, 0.66, PAL.travertine, 'stone');
    }
  }
  // Underwater stone arch shadow ring framing bridge crossing
  buildStoneArch(k, 0, brZMid, 0, {
    span: 9.6, ySpring: -3.9, wallTop: 0.92, depth: 4.3,
    voussoirThick: 0.42, segments: 11,
  });

  // Lock-Gate Winch Pier detailing (bronze capstan gears + raised wooden floodgate stop-logs!)
  for (const [wx, wz] of winchPiers) {
    buildStratifiedBlock(k, wx, wz, 2.4, 2.4, 3.6, {
      plinthH: 0.72, plinthCol: PAL.plinthDark, wallCol: PAL.limestoneB, corniceCol: PAL.travertine, solid: false,
    });
    k.cyl(wx, 4.15, wz, 0.55, 0.62, 0.95, PAL.bronzeDark, 'metal', 8);
    k.cyl(wx, 4.75, wz, 0.25, 0.72, 0.55, PAL.verdigris, 'metal', 8);
    k.box(wx, 4.2, wz, 1.65, 0.16, 0.16, PAL.oakLight, 'wood');
  }

  // Timber Quay Hoist Derrick at (-13.0, 0, 47.0)
  k.box(-13.0, 0.7, 47.0, 1.4, 1.4, 1.4, PAL.plinthDark, 'stone');
  k.cyl(-13.0, 4.9, 47.0, 0.22, 0.28, 7.8, PAL.oakDark, 'wood', 8);
  k.rod(-13.0, 4.2, 47.0, -7.8, 9.4, 43.2, 0.18, PAL.oakMid, 'wood', 6);
  k.rod(-13.0, 8.6, 47.0, -7.8, 9.4, 43.2, 0.10, PAL.ironDark, 'metal', 6);
  k.box(-7.8, 7.6, 43.2, 0.9, 0.9, 0.9, PAL.oakLight, 'wood');

  // High upper windows & festive banners on West/East Quay Customs facades (strictly y >= 4.2m!)
  const wf = frontage(k, -27.5, 44.0, HALF);
  const ef = frontage(k, 27.5, 44.0, -HALF);
  for (const u of [-6.0, -2.0, 2.0, 6.0]) {
    buildWindowBay(wf, u, 4.4, 0, 1.35, 2.1, { shutterCol: PAL.verdigrisDark });
    buildWindowBay(ef, u, 4.3, 0, 1.35, 2.0, { frameCol: PAL.basaltCap, shutterCol: PAL.oakDark });
  }
  buildFestivalBanner(k, -27.2, 7.2, 38.0, HALF, { width: 1.1, height: 2.5, color: PAL.bannerCrimson });
  buildFestivalBanner(k, 27.2, 7.2, 38.0, -HALF, { width: 1.1, height: 2.5, color: PAL.bannerIndigo });

  // Twin Harbor Arrival Obelisk Piers visual masonry flanking the South Seawall (X = +/-13.5, Z = 60.8)
  for (const s of [-1, 1]) {
    const ox = s * 13.5, oz = 60.8;
    buildStratifiedBlock(k, ox, oz, 2.2, 2.2, 5.2, {
      plinthH: 0.9, plinthCol: PAL.plinthDark, wallCol: PAL.limestoneB, corniceCol: PAL.travertine, solid: false,
    });
    k.cyl(ox, 6.1, oz, 0.22, 0.95, 1.65, PAL.bronzeMid, 'metal', 4);
    k.sphere(ox, 7.05, oz, 0.36, 0.36, 0.36, PAL.bronzeGilt, 'metal', 1);
  }
}

// ============================================================================
// 2. CENTRAL CORE: Astrolabe Sundial Plaza & Flanking Loggias (X: [-28, 28], Z: [-24, 18])
// ============================================================================
export function buildAstrolabePlaza(k, scene, rng, draw = true) {
  // Central Astrolabe Sundial Ritual Beacon at (0.0, 0.0, 0.0)
  buildRitualBeacon(k, scene, 0.0, 0.0, 0.0, {
    plinthR: 1.0,
    plinthH: 1.08,
    lightColor: 0xffaa44,
    lightIntensity: 6.0,
    lightRange: 28,
    tall: true,
    draw,
  });

  // Flanking West & East Plaza Loggia Pavilions at X = +/-29.6, Z = -3.0 (Z: -12.0..+6.0)
  // Calm matte dressed stone facades sit at X = -27.5 & +27.5 (viewed directly by `plaza_west` & `plaza_east`!)
  // Leaves 12m wide breezeways North (Z: -24..-12) and South (Z: +6..+18)!
  buildStratifiedBlock(k, -29.7, -3.0, 4.4, 18.0, 9.4, {
    plinthH: 0.88,
    plinthCol: PAL.plinthDark,
    wallCol: PAL.limestoneA,
    upperCol: PAL.ochrePlasterB,
    corniceCol: PAL.travertine,
    roofCol: PAL.terraB,
    roofHeight: 2.3,
    pilasters: true,
    solid: true,
    draw,
  });
  buildStratifiedBlock(k, 29.7, -3.0, 4.4, 18.0, 9.2, {
    plinthH: 0.90,
    plinthCol: PAL.basaltDark,
    wallCol: PAL.limestoneC,
    upperCol: PAL.basaltLight,
    corniceCol: PAL.travertine,
    roofCol: PAL.slateRoof,
    roofHeight: 2.2,
    pilasters: true,
    solid: true,
    draw,
  });

  // Tactical Low Stone Benches & Planter Plinths in Plaza (STRICTLY outside X: [-20.5, -12.5] sightline lane!)
  const coverPlinths = [
    [-8.5, -8.5, 3.6, 1.5, 1.05],
    [8.5, -8.5, 3.6, 1.5, 1.05],
    [16.5, -1.5, 1.8, 3.8, 1.12],
    [10.2, 4.8, 3.2, 1.5, 0.82],
    [-9.2, 4.8, 2.8, 1.5, 0.82],
  ];
  for (const [px, pz, pw, pd, ph] of coverPlinths) {
    buildStratifiedBlock(k, px, pz, pw, pd, ph, {
      plinthH: 0.28, plinthCol: PAL.plinthDark, wallCol: PAL.limestoneB, corniceCol: PAL.travertine, solid: true, draw,
    });
  }

  if (!draw) return;

  // Monumental Inlaid Circular Compass-Rose Sundial Pavement at (0, 0.015, 0), radius = 8.4m
  buildBeveledRing(k, 0, 0.02, 0, 8.2, 0.95, 0.04, 0, 0, 0, 36, PAL.travertine, 'pave');
  buildBeveledRing(k, 0, 0.022, 0, 6.8, 0.52, 0.04, 0, 0, 0, 32, PAL.paveSlate, 'pave');
  buildBeveledRing(k, 0, 0.025, 0, 4.2, 0.36, 0.04, 0, 0, 0, 28, PAL.bronzeMid, 'metal');
  buildBeveledRing(k, 0, 0.025, 0, 2.1, 0.24, 0.04, 0, 0, 0, 20, PAL.travertine, 'pave');
  // 8 bold inlaid travertine & bronze compass spokes radiating cleanly across the plaza floor
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    const isCard = i % 2 === 0;
    const rMid = 5.1;
    const len = isCard ? 6.2 : 5.4;
    k.box(Math.sin(a) * rMid, 0.022, Math.cos(a) * rMid, isCard ? 0.42 : 0.24, 0.036, len, isCard ? PAL.travertine : PAL.bronzeDark, isCard ? 'pave' : 'metal', a);
  }
  // North-South ceremonial stone runner inlay guiding the eye from Viaduct Arch -> Sundial -> Astrolabe Sluice Arch
  for (const s of [-1, 1]) {
    k.box(s * 3.8, 0.018, -11.5, 0.38, 0.03, 12.0, PAL.travertine, 'pave');
    k.box(s * 3.8, 0.018, 12.5, 0.38, 0.03, 11.0, PAL.travertine, 'pave');
  }

  // Upper facade craft on West & East Plaza Loggias (windows & banners strictly above y >= 4.2m!)
  const wf = frontage(k, -27.5, -3.0, HALF);
  const ef = frontage(k, 27.5, -3.0, -HALF);
  for (const u of [-5.5, 0.0, 5.5]) {
    buildWindowBay(wf, u, 4.8, 0, 1.45, 2.2, { shutterCol: PAL.verdigris });
    buildWindowBay(ef, u, 4.8, 0, 1.45, 2.2, { frameCol: PAL.travertine, shutterCol: PAL.oakDark });
  }
  for (const bz of [-8.0, 2.0]) {
    buildFestivalBanner(k, -27.2, 7.6, bz, HALF, { width: 1.2, height: 2.6, color: PAL.bannerCrimson });
    buildFestivalBanner(k, 27.2, 7.6, bz, -HALF, { width: 1.2, height: 2.6, color: PAL.bannerSaffron });
  }

  // Sculpted Olive Trees flanking outer corners of the Plaza (away from combat lanes!)
  buildOliveTree(k, -23.5, 0, -16.5, 1.15, rng);
  buildOliveTree(k, 23.5, 0, -16.5, 1.15, rng);
}

// ============================================================================
// 3. WEST WING: Salt Foundry & Terraced Alleys (X: [-68, -28], Z: [-24, 62])
//    Warm ochre Mediterranean terraced hillside town, vaulted alleys, cypress groves & salt pans!
// ============================================================================
export function buildSaltAlleys(k, scene, rng, draw = true) {
  const yTerr = 3.20;
  const yViad = 6.80;

  // Elevated West Salt Terrace Deck (X: -66.5..-46.0, Z: -24.0..+32.0, bottom: 2.65, top: 3.20)
  // Open arched limestone colonnade gallery underneath so players walk through at y = 0 too!
  addSolid(k, -66.5, -46.0, -24.0, 32.0, yTerr, 2.65);

  // Vaulted Arcade Support Piers along East edge of West Terrace (X = -46.6, generous 8.0m spacing!)
  const arcadeZs = [-22.0, -14.0, -6.0, 2.0, 10.0, 18.0, 26.0, 31.2];
  for (const az of arcadeZs) {
    addSolidBox(k, -46.6, az, 1.15, 1.15, 2.65, 0);
  }
  // West Terrace East Edge Parapet Balustrade (leaving clear mouths at Mid-West Stair Z:-4..0 & SW Stair Z:32!)
  addSolid(k, -46.6, -46.0, -24.0, -4.4, yTerr + 0.96, yTerr);
  addSolid(k, -46.6, -46.0, 0.4, 31.6, yTerr + 0.96, yTerr);

  // 3 Clean Stepped AABB Staircases (all rise <= 0.32m, tread >= 0.65m):
  // 1) South-West Terrace Stair (0.0 -> 3.20m): X: -50..-46, Z: 32..39 climbing -z
  buildSteppedStair(k, {
    minX: -50.0, maxX: -46.0, minZ: 32.0, maxZ: 39.0,
    y0: 0.0, y1: yTerr, dir: '-z', steps: 10, baseBottom: 0.0,
    balustrade: true, draw,
  });
  // 2) Mid-West Plaza Stair (0.0 -> 3.20m): X: -46..-39, Z: -4..0 climbing -x
  buildSteppedStair(k, {
    minX: -46.0, maxX: -39.0, minZ: -4.0, maxZ: 0.0,
    y0: 0.0, y1: yTerr, dir: '-x', steps: 10, baseBottom: 0.0,
    balustrade: true, draw,
  });
  // 3) West Viaduct Ascent Stair (3.20 -> 6.80m): X: -52..-48, Z: 1.2..9.0 climbing +z (12 steps x 0.30m x 0.65m!)
  buildSteppedStair(k, {
    minX: -52.0, maxX: -48.0, minZ: 1.2, maxZ: 9.0,
    y0: yTerr, y1: yViad, dir: '+z', steps: 12, baseBottom: yTerr - 0.05,
    balustrade: true, draw,
  });

  // Stepped Mediterranean Hillside Villa Facades framing West border (X: -67.8..-60.5)
  // Rest cleanly on the y = 3.2m terrace & south hillside, leaving wide X = -60.5..-46.6 terrace promenade!
  const westVillas = [
    [-64.2, -16.0, 7.0, 12.0, 11.2, yTerr, PAL.ochrePlasterA, PAL.terraA],
    [-64.2, -2.0,  7.0, 11.5, 13.4, yTerr, PAL.limestoneWarm, PAL.terraB],
    [-64.2, 12.5,  7.0, 13.0, 10.6, yTerr, PAL.ochrePlasterC, PAL.terraC],
    [-64.2, 26.0,  7.0, 11.0, 12.2, yTerr, PAL.ochrePlasterB, PAL.terraA],
    [-62.5, 44.5,  9.5, 14.0, 10.8, 0.0,   PAL.ochrePlasterA, PAL.terraB],
  ];
  for (const [vx, vz, vw, vd, vh, vbot, vcol, rcol] of westVillas) {
    buildStratifiedBlock(k, vx, vz, vw, vd, vh, {
      bottom: vbot,
      plinthH: 0.95,
      plinthCol: PAL.plinthDark,
      wallCol: PAL.limestoneB,
      upperCol: vcol,
      corniceCol: PAL.travertine,
      roofCol: rcol,
      roofHeight: 2.6,
      wallMat: 'plaster',
      pilasters: true,
      solid: true,
      draw,
    });
  }

  // Salt-Foundry Vaulted Warehouse dividing Lower Salt Alley cleanly (X: -36.5..-31.5, Z: 16..28)
  // Note: leaves wide 9m street at X = -45.5..-36.5 (for `salt_alleys` grayscale view at (-41.5, 1.626, 18.0)!)
  buildStratifiedBlock(k, -34.2, 22.0, 5.2, 11.5, 7.6, {
    plinthH: 0.90,
    plinthCol: PAL.plinthDark,
    wallCol: PAL.limestoneA,
    upperCol: PAL.ochrePlasterA,
    corniceCol: PAL.travertine,
    roofCol: PAL.terraA,
    roofHeight: 2.1,
    wallMat: 'plaster',
    pilasters: true,
    solid: true,
    draw,
  });

  // Terraced Salt-Evaporation Brine Basins in South-West Salt Yard (X: -48..-36, Z: 43..56)
  // Low stone curbs (height = 0.42m — walk over or around smoothly!) enclosing pale brine pools
  const brinePans = [
    [-44.0, 46.5, 6.2, 5.2],
    [-36.5, 46.5, 6.2, 5.2],
    [-44.0, 53.5, 6.2, 5.2],
    [-36.5, 53.5, 6.2, 5.2],
  ];
  for (const [bx, bz, bw, bd] of brinePans) {
    // Low stone rim blocks on north & south sides as authentic cover/curbs
    addSolidBox(k, bx, bz - bd * 0.5 + 0.25, bw, 0.48, 0.46, 0);
    addSolidBox(k, bx, bz + bd * 0.5 - 0.25, bw, 0.48, 0.46, 0);
  }

  // Salt Sacks & Alley Cover Planters
  buildCargoStack(k, -38.5, 0, -14.5, 2.6, 2.2, 1.18, { draw, woodCol: PAL.limestoneWarm });
  buildCargoStack(k, -55.0, yTerr, -14.0, 2.8, 2.0, 1.15, { draw });
  buildCargoStack(k, -56.0, yTerr, 24.5, 2.4, 2.4, 1.15, { draw });

  // Warm West Alley & Upper Terrace PointLights
  if (scene) {
    addPointLight(scene, -44.0, 2.8, 18.0, 0xffad58, 4.6, 22);
    addPointLight(scene, -54.0, 5.6, -6.0, 0xffa850, 4.8, 24);
  }

  if (!draw) return;

  // West Salt Terrace Deck Slab & Paving Surface
  k.box(-56.25, yTerr - 0.28, 4.0, 20.6, 0.56, 56.2, PAL.travertine, 'stone');
  k.box(-56.25, yTerr - 0.02, 4.0, 20.2, 0.08, 55.6, PAL.paveB, 'pave');

  // Vaulted Arcade Piers & Semicircular Arches along X = -46.6 underneath the West Terrace
  for (let i = 0; i < arcadeZs.length; i++) {
    buildColumn(k, -46.6, 0, arcadeZs[i], 2.65, 0.52, {
      shaftCol: PAL.limestoneA, capCol: PAL.travertine, plinthCol: PAL.plinthDark, sides: 8,
    });
    if (i < arcadeZs.length - 1) {
      const zMid = 0.5 * (arcadeZs[i] + arcadeZs[i + 1]);
      const span = arcadeZs[i + 1] - arcadeZs[i] - 1.15;
      if (span > 2.2) {
        buildStoneArch(k, -46.6, zMid, HALF, {
          span: Math.min(span, 4.4), ySpring: 0.45, wallTop: 2.75, depth: 1.05,
          voussoirThick: 0.34, segments: 9,
        });
      }
    }
  }
  // West Terrace East Balustrade visual stonework
  for (const [z0, z1] of [[-24.0, -4.4], [0.4, 31.6]]) {
    const zm = 0.5 * (z0 + z1), zl = z1 - z0;
    k.box(-46.3, yTerr + 0.44, zm, 0.52, 0.88, zl, PAL.limestoneB, 'stone');
    k.box(-46.3, yTerr + 0.92, zm, 0.62, 0.14, zl + 0.08, PAL.travertine, 'stone');
  }

  // Dramatic Overhead Cross-Alley Vaulted Limestone Flying Arches spanning X = -46..-34!
  // Gives unmistakable vaulted Mediterranean alley silhouette in `salt_alleys` grayscale view!
  for (const az of [22.5, 4.5, -11.5]) {
    buildStoneArch(k, -40.8, az, 0, {
      span: 8.6, ySpring: 3.4, wallTop: 8.2, depth: 1.35,
      voussoirThick: 0.48, segments: 11,
      wallCol: PAL.ochrePlasterA, voussoirA: PAL.travertine, voussoirB: PAL.limestoneWarm,
    });
    // Anchor piers supporting flying arch cleanly against side buildings (outside walking path!)
    k.box(-36.2, 4.0, az, 1.3, 8.0, 1.45, PAL.limestoneB, 'stone');
    k.box(-45.5, 5.6, az, 1.3, 4.8, 1.45, PAL.limestoneB, 'stone');
    // Festive cloth canopies/banners draped high above alley (y >= 4.8m!)
    buildFestivalBanner(k, -40.8, 7.6, az + 0.82, 0, {
      width: 1.35, height: 2.4, color: az > 0 ? PAL.bannerSaffron : PAL.bannerCrimson,
    });
  }

  // Upper Window Bays on Hillside Villas (strictly y >= 6.8m -> high visual interest without combat clutter!)
  for (const [, vz, , vd, , vbot] of westVillas) {
    const vf = frontage(k, -60.7, vz, HALF);
    for (const u of [-vd * 0.28, 0, vd * 0.28]) {
      buildWindowBay(vf, u, vbot + 4.4, 0, 1.45, 2.25, { shutterCol: PAL.verdigrisDark });
      buildWindowBay(vf, u, vbot + 7.6, 0, 1.35, 1.95, { shutterCol: PAL.oakMid });
    }
  }

  // Salt-Evaporation Brine Pools visual detail
  for (const [bx, bz, bw, bd] of brinePans) {
    k.box(bx, 0.22, bz - bd * 0.5 + 0.25, bw, 0.44, 0.46, PAL.limestoneB, 'stone');
    k.box(bx, 0.22, bz + bd * 0.5 - 0.25, bw, 0.44, 0.46, PAL.limestoneB, 'stone');
    for (const s of [-1, 1]) {
      k.box(bx + s * (bw * 0.5 - 0.23), 0.16, bz, 0.46, 0.32, bd - 0.9, PAL.limestoneA, 'stone');
    }
    k.box(bx, 0.04, bz, bw - 0.95, 0.04, bd - 0.95, PAL.brinePool, 'water');
    // Crystalline pale salt crust mounds along corner
    k.cyl(bx - bw * 0.22, 0.24, bz - bd * 0.18, 0.15, 0.72, 0.42, PAL.travertine, 'stone', 7);
  }

  // Sculpted Mediterranean Cypress Spires & Olive Groves (FLAG_FOLIAGE, positioned cleanly out of sightlines!)
  const cypresses = [
    [-58.5, yTerr, -21.0, 9.2],
    [-58.5, yTerr, -10.5, 8.0],
    [-58.5, yTerr, 20.5,  8.8],
    [-58.5, yTerr, 29.5,  7.6],
    [-54.0, 0.0,   42.0,  9.0],
    [-54.5, 0.0,   54.0,  8.4],
    [-33.5, 0.0,   -20.5, 8.2],
  ];
  for (const [cx, cy, cz, ch] of cypresses) {
    buildCypress(k, cx, cy, cz, ch, rng);
  }
  buildOliveTree(k, -57.2, yTerr, 5.5, 1.1, rng);
  buildOliveTree(k, -52.5, 0.0, 48.0, 1.2, rng);
}

// ============================================================================
// 4. EAST WING: Drydock Slipway & Bronze Bell-Foundry (X: [28, 68], Z: [-24, 62])
//    Stark dark basalt masonry, Bronze Foundry Furnace Hall, twin forge chimneys & timber stacks!
// ============================================================================
export function buildDrydockFoundry(k, scene, rng, draw = true) {
  const yWharf = 3.20;
  const yViad = 6.80;

  // Elevated East Drydock Wharf Deck (X: 48.0..66.5, Z: -24.0..+32.0, bottom: 2.65, top: 3.20)
  // Open basalt & riveted-iron colonnade gallery underneath at y = 0!
  addSolid(k, 48.0, 66.5, -24.0, 32.0, yWharf, 2.65);

  // Heavy Basalt Support Piers along West face of East Wharf (X = 48.6, 8.0m spacing!)
  const pierZs = [-22.0, -14.0, -6.0, 2.0, 10.0, 18.0, 26.0, 31.2];
  for (const pz of pierZs) {
    addSolidBox(k, 48.6, pz, 1.25, 1.25, 2.65, 0);
  }
  // East Wharf West Edge Parapet (leaving clear mouths at Mid-East Stair Z:-18..-14 & SE Stair Z:32!)
  addSolid(k, 48.0, 48.6, -24.0, -18.4, yWharf + 0.96, yWharf);
  addSolid(k, 48.0, 48.6, -13.6, 31.6, yWharf + 0.96, yWharf);

  // 3 Clean Stepped AABB Staircases (all rise <= 0.32m, tread >= 0.65m):
  // 1) South-East Drydock Stair (0.0 -> 3.20m): X: 48..52, Z: 32..39 climbing -z
  buildSteppedStair(k, {
    minX: 48.0, maxX: 52.0, minZ: 32.0, maxZ: 39.0,
    y0: 0.0, y1: yWharf, dir: '-z', steps: 10, baseBottom: 0.0,
    stepCol: PAL.basaltMid, treadCol: PAL.basaltCap, riserShadowCol: PAL.basaltDark,
    balustradeCol: PAL.basaltMid, balustrade: true, draw,
  });
  // 2) Mid-East Foundry Stair (0.0 -> 3.20m): X: 41..48, Z: -18..-14 climbing +x
  buildSteppedStair(k, {
    minX: 41.0, maxX: 48.0, minZ: -18.0, maxZ: -14.0,
    y0: 0.0, y1: yWharf, dir: '+x', steps: 10, baseBottom: 0.0,
    stepCol: PAL.basaltMid, treadCol: PAL.basaltCap, riserShadowCol: PAL.basaltDark,
    balustradeCol: PAL.basaltMid, balustrade: true, draw,
  });
  // 3) East Viaduct Ascent Stair (3.20 -> 6.80m): X: 48..52, Z: 1.2..9.0 climbing +z (12 steps x 0.30m x 0.65m!)
  buildSteppedStair(k, {
    minX: 48.0, maxX: 52.0, minZ: 1.2, maxZ: 9.0,
    y0: yWharf, y1: yViad, dir: '+z', steps: 12, baseBottom: yWharf - 0.05,
    stepCol: PAL.basaltMid, treadCol: PAL.basaltCap, riserShadowCol: PAL.basaltDark,
    balustradeCol: PAL.basaltMid, balustrade: true, draw,
  });

  // Monumental Bronze Bell-Foundry Hall along East Border (X: 59.0..67.5, Z: -24..+6, bottom: yWharf)
  buildStratifiedBlock(k, 63.25, -9.0, 8.5, 30.0, 11.4, {
    bottom: yWharf,
    plinthH: 1.1,
    plinthCol: PAL.basaltDark,
    wallCol: PAL.basaltMid,
    upperCol: PAL.basaltLight,
    corniceCol: PAL.basaltCap,
    roofCol: PAL.slateRoof,
    roofHeight: 3.1,
    pilasters: true,
    solid: true,
    draw,
  });
  // South-East Timber Yard Rigging Loft (X: 59.0..67.5, Z: 34..56, ground level)
  buildStratifiedBlock(k, 63.25, 45.0, 8.5, 22.0, 10.6, {
    plinthH: 1.0,
    plinthCol: PAL.basaltDark,
    wallCol: PAL.basaltMid,
    upperCol: PAL.basaltLight,
    corniceCol: PAL.basaltCap,
    roofCol: PAL.slateRoof,
    roofHeight: 2.6,
    pilasters: true,
    solid: true,
    draw,
  });

  // Glowing Bronze Foundry Furnace Hearth Pavilion (X: 54.0..59.0, Z: -21..-15, on y = 3.2m Wharf!)
  addSolid(k, 54.5, 59.0, -21.0, -15.0, yWharf + 4.8, yWharf);
  if (scene) {
    addPointLight(scene, 52.0, 3.0, -18.0, 0xff6e24, 6.4, 26);
  }

  // Shipwright Timber Stacks & Cast-Bronze Bell Molds in Drydock Yard (clean tactical cover!)
  buildCargoStack(k, 34.5, 0, 34.0, 3.2, 1.8, 1.15, { draw, woodCol: PAL.oakDark });
  buildCargoStack(k, 43.0, 0, 44.5, 4.2, 2.2, 1.28, { draw, woodCol: PAL.oakMid });
  buildCargoStack(k, 53.5, 0, 49.0, 3.6, 2.4, 1.24, { draw, woodCol: PAL.oakDark });
  buildCargoStack(k, 35.0, 0, -16.5, 2.6, 2.2, 1.18, { draw, woodCol: PAL.oakMid });

  if (!draw) return;

  // East Drydock Wharf Deck & Heavy Dark-Basalt Framing
  k.box(57.25, yWharf - 0.28, 4.0, 18.8, 0.56, 56.2, PAL.basaltDark, 'stone');
  k.box(57.25, yWharf - 0.02, 4.0, 18.4, 0.08, 55.6, PAL.paveSlate, 'pave');

  // Heavy Basalt & Riveted-Iron Pier Colonnade underneath East Wharf
  for (let i = 0; i < pierZs.length; i++) {
    k.box(48.6, 1.32, pierZs[i], 1.25, 2.64, 1.25, PAL.basaltDark, 'stone');
    k.box(48.6, 2.48, pierZs[i], 1.48, 0.34, 1.48, PAL.ironMid, 'metal');
    if (i < pierZs.length - 1) {
      const zm = 0.5 * (pierZs[i] + pierZs[i + 1]);
      const len = pierZs[i + 1] - pierZs[i] - 1.25;
      // Heavy riveted iron I-beam girder spanning between piers (industrial contrast vs West arches!)
      k.box(48.6, 2.52, zm, 0.65, 0.42, len, PAL.ironDark, 'metal');
    }
  }
  // West edge wharf parapet walls
  for (const [z0, z1] of [[-24.0, -18.4], [-13.6, 31.6]]) {
    const zm = 0.5 * (z0 + z1), zl = z1 - z0;
    k.box(48.3, yWharf + 0.46, zm, 0.54, 0.92, zl, PAL.basaltMid, 'stone');
    k.box(48.3, yWharf + 0.96, zm, 0.66, 0.14, zl + 0.08, PAL.basaltCap, 'stone');
  }

  // Glowing Bronze Bell-Foundry Furnace Hearth & Twin Industrial Chimneys (y = 3.2..21.5m!)
  buildStratifiedBlock(k, 56.75, -18.0, 4.5, 6.0, 4.8, {
    bottom: yWharf, plinthH: 0.6, plinthCol: PAL.basaltDark, wallCol: PAL.basaltMid, corniceCol: PAL.ironMid, solid: false,
  });
  // Recessed glowing molten-bronze furnace mouth facing West toward Drydock & Plaza!
  k.box(54.44, yWharf + 1.55, -18.0, 0.24, 2.1, 2.8, PAL.ironDark, 'metal');
  k.box(54.38, yWharf + 1.45, -18.0, 0.16, 1.65, 2.2, PAL.forgeGlow, 'emissive');
  // Twin soaring octagonal brick-and-basalt Foundry Smokestacks (X = 63.0, Z = -18.5 & -4.5 -> y = 21.5m!)
  for (const cz of [-18.5, -4.5]) {
    k.cyl(63.0, yWharf + 11.5, cz, 1.35, 1.85, 11.2, PAL.terraC, 'stone', 8);
    k.cyl(63.0, yWharf + 17.5, cz, 1.55, 1.45, 0.68, PAL.ironDark, 'metal', 8);
    k.cyl(63.0, yWharf + 18.2, cz, 1.15, 1.35, 0.85, PAL.basaltDark, 'stone', 8);
  }

  // Cast-Bronze Giant Bell Molds & Crucible Ladle on the Foundry Apron
  for (const [bx, by, bz] of [[52.5, yWharf, -11.0], [54.2, yWharf, -6.5], [35.5, 0.0, -7.5]]) {
    k.box(bx, by + 0.22, bz, 2.1, 0.44, 2.1, PAL.oakDark, 'wood');
    k.cyl(bx, by + 1.15, bz, 0.58, 0.92, 1.45, PAL.bronzeMid, 'metal', 12);
    k.sphere(bx, by + 1.92, bz, 0.56, 0.36, 0.56, PAL.bronzeGilt, 'metal', 1);
  }

  // Industrial clerestory windows on Bronze Foundry Hall (strictly high y >= 7.6m!)
  const ff = frontage(k, 59.0, -9.0, -HALF);
  for (const u of [-10.0, -4.0, 2.0, 8.0]) {
    buildWindowBay(ff, u, yWharf + 5.2, 0, 2.2, 2.4, {
      frameCol: PAL.basaltCap, shutterCol: PAL.ironDark, glassCol: 0x3b4852, arched: false,
    });
  }
  buildFestivalBanner(k, 58.6, yWharf + 7.2, 0.0, -HALF, { width: 1.3, height: 2.8, color: PAL.bannerIndigo });
}

// ============================================================================
// 5. OUTER CINEMATIC SEASCAPE, STRATIFIED CLIFFS & DISTANT LIGHTHOUSE (±70..±225m)
//    Non-collidable vista chunks kept < 95m radius each so 100% survive EQM2 baking!
// ============================================================================
export function buildCoastalVista(k, rng, draw = true) {
  if (!draw) return;

  // 1) Sweeping Golden-Hour Mediterranean Sea tiled into 5x5 grid (each 90m x 90m -> radius ~64m << 165m!)
  const seaY = -1.85;
  const tile = 90.0;
  for (let gx = -2; gx <= 2; gx++) {
    for (let gz = -2; gz <= 2; gz++) {
      if (gx === 0 && gz === 0) continue; // Inner island core covered by citadel ground & canal!
      const sx = gx * tile;
      const sz = gz * tile;
      const dist = Math.hypot(sx, sz);
      const col = dist < 115 ? PAL.seaNear : dist < 170 ? PAL.seaMid : PAL.seaDeep;
      k.box(sx, seaY, sz, tile + 0.5, 0.35, tile + 0.5, col, 'water');
    }
  }
  // Sub-cliff island skirt dipping cleanly into the sea around the playable perimeter
  k.box(0, -1.05, 0, 144.0, 1.9, 132.0, PAL.cliffBase, 'stone');

  // 2) Layered Coastal Limestone Cliffs & Stepped Terraced Headlands (West, East, SW, SE arms)
  //    Each rock promontory has 3 stratigraphic color bands (cliffBase -> cliffMid -> cliffTop + olive scrub)
  const cliffs = [
    // Western coastal headland rising steeply behind Salt Foundry villas
    [-98, -28, 36, 52, 34],
    [-112, 22, 42, 58, 42],
    [-148, -12, 48, 72, 50],
    [-136, 76, 46, 54, 38],
    [-86, -88, 34, 38, 22],
    // Eastern rugged basalt/limestone sea cliffs & rocky cove headland
    [98, -22, 34, 48, 28],
    [116, 30, 42, 60, 36],
    [152, -18, 48, 68, 44],
    [134, 84, 44, 52, 32],
    [88, -86, 32, 36, 20],
    // Distant northern sea stacks framing the horizon bay (leaving central north sea open!)
    [-125, -145, 36, 32, 26],
    [125, -148, 38, 34, 24],
    // Distant southern estuary bluffs
    [-115, 145, 48, 38, 30],
    [118, 148, 46, 38, 28],
  ];
  for (const [cx, cz, w, d, h] of cliffs) {
    const yaw = (rng() - 0.5) * 0.45;
    k.box(cx, seaY + h * 0.18, cz, w, h * 0.38, d, PAL.cliffBase, 'stone', yaw);
    k.box(cx + (cx < 0 ? -3 : 3), seaY + h * 0.52, cz, w * 0.78, h * 0.34, d * 0.80, PAL.cliffMid, 'stone', yaw + 0.08);
    k.box(cx + (cx < 0 ? -5 : 5), seaY + h * 0.80, cz, w * 0.54, h * 0.26, d * 0.58, PAL.cliffTop, 'stone', yaw - 0.06);
    // Sunlit olive-scrub green plateau cap & distant whitewashed Mediterranean hilltop villa silhouettes
    k.box(cx + (cx < 0 ? -5 : 5), seaY + h * 0.94, cz, w * 0.48, 1.4, d * 0.52, PAL.cliffGreen, 'leaf', yaw);
    if (h >= 30 && Math.abs(cx) < 130) {
      const topY = seaY + h * 0.95;
      k.box(cx + (cx < 0 ? -4 : 4), topY + 3.2, cz, 9.0, 6.4, 7.5, PAL.travertine, 'plaster', yaw);
      k.box(cx + (cx < 0 ? -4 : 4), topY + 7.2, cz, 9.6, 2.2, 8.0, PAL.terraA, 'roof', yaw);
    }
  }

  // 3) Northern Harbor Breakwater Mole & Distant Solstice Lighthouse Silhouette (Z = -175..-182!)
  //    Iconic vista seen directly across the sparkling golden bay from North Sea-Cliff Bastion!
  k.box(16.0, seaY + 2.2, -176.0, 110.0, 4.6, 7.5, PAL.cliffBase, 'stone');
  k.box(16.0, seaY + 4.8, -176.0, 108.0, 1.1, 6.2, PAL.limestoneA, 'stone');
  // Distant Breakwater Lighthouse Tower at (58, seaY..34, -176)
  const lhX = 58.0, lhZ = -176.0;
  k.cyl(lhX, seaY + 5.0, lhZ, 5.2, 6.4, 8.0, PAL.plinthMid, 'stone', 10);
  k.cyl(lhX, seaY + 17.5, lhZ, 3.2, 4.8, 18.0, PAL.travertine, 'stone', 10);
  k.cyl(lhX, seaY + 27.5, lhZ, 4.0, 3.6, 1.6, PAL.bronzeDark, 'metal', 10);
  k.cyl(lhX, seaY + 30.2, lhZ, 2.6, 2.6, 3.8, PAL.solarOrb, 'emissive', 10);
  k.cyl(lhX, seaY + 33.8, lhZ, 0.3, 3.4, 3.6, PAL.verdigris, 'metal', 10);

  // 4) Distant Southern Coastal Aqueduct Arches receding across the southern estuary (Z = +122)
  for (let x = -72; x <= 72; x += 18) {
    k.box(x, seaY + 8.5, 122.0, 3.4, 17.0, 4.2, PAL.limestoneC, 'stone');
    if (x < 72) {
      k.box(x + 9.0, seaY + 15.8, 122.0, 18.0, 3.2, 3.8, PAL.limestoneA, 'stone');
      k.box(x + 9.0, seaY + 17.7, 122.0, 18.2, 0.85, 4.2, PAL.travertine, 'stone');
    }
  }
}
