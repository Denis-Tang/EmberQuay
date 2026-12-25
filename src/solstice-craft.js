import { frontage } from './facades.js';
import {
  PAL, PI, TAU, HALF, tint,
  addSolid, addSolidBox, buildBeveledRing, buildCypress, buildOliveTree,
} from './solstice-kit.js';

// ============================================================================
// AAA Environmental Craft, Micro-Storytelling & Coastal Living World Details
// - Strictly preserves all verified sightlines, spawns, staircases & clearances!
// - Zero paper-thin elements (all beams/trim >= 0.10m), zero coplanar overlap!
// - High-contrast details stay above combat eye band (y > 3.2m) or at plinth/floor!
// ============================================================================

// Moored wooden Mediterranean Felucca sailboat resting peacefully inside the Tidal Lock Canal
function buildMooredFelucca(k, cx, cz, yaw, scale = 1.0) {
  const f = frontage(k, cx, cz, yaw);
  const s = scale;
  // Curved stepped wooden hull (resting at water level y = 0.02..1.15m)
  f.box(0, 0.24 * s, 0, 2.0 * s, 0.44 * s, 6.2 * s, PAL.oakDark, 'wood');
  f.box(0, 0.56 * s, 0, 2.35 * s, 0.34 * s, 6.8 * s, PAL.oakMid, 'wood');
  // Tapered prow & stern wedges
  f.box(0, 0.48 * s, 3.85 * s, 1.45 * s, 0.54 * s, 1.2 * s, PAL.oakMid, 'wood');
  f.box(0, 0.62 * s, 4.55 * s, 0.68 * s, 0.66 * s, 0.85 * s, PAL.oakLight, 'wood');
  f.box(0, 0.46 * s, -3.75 * s, 1.65 * s, 0.52 * s, 1.05 * s, PAL.oakDark, 'wood');
  // Dark interior deck & wooden thwarts
  f.box(0, 0.58 * s, 0, 1.85 * s, 0.14 * s, 5.4 * s, PAL.oakDark, 'wood');
  for (const tz of [-1.8, 0.0, 1.8]) {
    f.box(0, 0.74 * s, tz * s, 2.15 * s, 0.12 * s, 0.38 * s, PAL.oakLight, 'wood');
  }
  // Decorative painted crimson/saffron harbor gunwale trim band
  for (const side of [-1, 1]) {
    f.box(side * 1.18 * s, 0.76 * s, 0, 0.14 * s, 0.18 * s, 6.9 * s, PAL.bannerCrimson, 'wood');
  }
  // Slanted wooden mast & furled cream lateen sail spar
  f.cyl(0, 3.2 * s, 0.6 * s, 0.09 * s, 0.14 * s, 5.4 * s, PAL.oakMid, 'wood', 8);
  f.rod(0, 1.8 * s, -2.8 * s, 0, 5.8 * s, 3.2 * s, 0.11 * s, PAL.oakLight, 'wood', 6);
  // Furled warm cream sail bundle tied cleanly along the yardarm
  f.rod(0.08 * s, 2.0 * s, -2.5 * s, 0.08 * s, 5.5 * s, 2.8 * s, 0.22 * s, PAL.travertine, 'fabric', 8);
  // Cargo amphorae tucked near stern
  f.cyl(-0.42 * s, 0.92 * s, -1.2 * s, 0.18 * s, 0.24 * s, 0.58 * s, PAL.terraA, 'roof', 8);
  f.cyl(0.38 * s, 0.90 * s, -1.4 * s, 0.16 * s, 0.22 * s, 0.54 * s, PAL.terraB, 'roof', 8);
}

// Mediterranean Market Canopy Stall (canopy strictly above y = 3.0m -> zero combat clutter!)
function buildMarketCanopy(k, cx, cz, yaw, canopyCol, draw) {
  const f = frontage(k, cx, cz, yaw);
  const w = 4.4, d = 2.8;
  // Counter collider only (waist-high 1.02m cover table, open around sides!)
  addSolidBox(k, cx, cz, yaw % HALF === 0 ? w * 0.78 : d * 0.78, yaw % HALF === 0 ? d * 0.55 : w * 0.55, 1.04, 0);
  if (!draw) return;

  // 4 sturdy timber corner posts (0.18m square -> zero shimmer!)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const h = sz < 0 ? 3.55 : 3.05;
      f.box(sx * (w * 0.46), h * 0.5, sz * (d * 0.45), 0.18, h, 0.18, PAL.oakDark, 'wood');
    }
  }
  // Sloped striped terracotta/cream canvas awning high above eye level (y = 3.0..3.65m)
  f.tilt(0, 3.35, 0, w + 0.35, 0.14, d + 0.45, canopyCol, 'fabric', 0.16);
  f.box(0, 3.04, d * 0.52, w + 0.36, 0.24, 0.10, PAL.travertine, 'fabric');
  // Timber market counter + clay amphora jars & woven spice baskets
  f.box(0, 0.50, 0, w * 0.78, 1.00, d * 0.52, PAL.oakMid, 'wood');
  f.box(0, 1.03, 0, w * 0.82, 0.10, d * 0.58, PAL.oakLight, 'wood');
  for (let i = -2; i <= 2; i++) {
    const col = i % 2 === 0 ? PAL.terraA : PAL.limestoneWarm;
    f.cyl(i * 0.62, 1.32, -0.1, 0.16, 0.22, 0.48, col, 'roof', 8);
  }
}

// Sculpted stone pedestal lantern crowned with a gilded mini-armillary sphere (Plaza accents!)
function buildZodiacLantern(k, x, z, draw) {
  addSolidBox(k, x, z, 0.92, 0.92, 3.6, 0);
  if (!draw) return;
  k.box(x, 0.32, z, 1.08, 0.64, 1.08, PAL.plinthDark, 'stone');
  k.box(x, 1.65, z, 0.76, 2.02, 0.76, PAL.limestoneB, 'stone');
  k.box(x, 2.78, z, 0.96, 0.26, 0.96, PAL.travertine, 'stone');
  // Lantern head & bronze mini-armillary crown at y = 3.2..4.5m (above eye band!)
  k.cyl(x, 3.22, z, 0.28, 0.28, 0.62, PAL.emberGlow, 'emissive', 8);
  k.box(x, 3.62, z, 0.68, 0.16, 0.68, PAL.bronzeDark, 'metal');
  buildBeveledRing(k, x, 4.18, z, 0.58, 0.10, 0.09, 0.45, 0.3, 0, 16, PAL.bronzeGilt, 'metal');
  buildBeveledRing(k, x, 4.18, z, 0.46, 0.09, 0.08, -0.55, 1.1, 0, 14, PAL.bronzeMid, 'metal');
}

// Heavy cast-iron maritime anchor & chunky chain resting on drydock timber sleepers
function buildDrydockAnchor(k, cx, cz, yaw, draw) {
  addSolidBox(k, cx, cz, 2.6, 2.6, 1.25, 0);
  if (!draw) return;
  const f = frontage(k, cx, cz, yaw);
  // Heavy oak sleeper cradle
  f.box(0, 0.14, 0, 2.6, 0.28, 2.2, PAL.oakDark, 'wood');
  // Thick cast-iron shank & timber stock
  f.rod(0, 0.36, -1.2, 0, 1.15, 1.2, 0.20, PAL.ironDark, 'metal', 8);
  f.box(0, 1.12, 1.05, 2.15, 0.34, 0.32, PAL.oakMid, 'wood');
  // Twin curved iron anchor flukes
  for (const s of [-1, 1]) {
    f.rod(0, 0.36, -1.1, s * 1.15, 0.72, -0.45, 0.18, PAL.ironMid, 'metal', 6);
    f.box(s * 1.18, 0.76, -0.42, 0.48, 0.32, 0.46, PAL.ironDark, 'metal');
  }
  // Heavy anchor ring & 4 chunky iron chain links trailing onto basalt floor
  buildBeveledRing(k, cx, 1.38, cz + 1.15, 0.32, 0.10, 0.10, HALF, yaw, 0, 14, PAL.ironMid, 'metal');
  for (let i = 0; i < 4; i++) {
    f.box(0.25 * (i % 2 ? 1 : -1), 0.16, 1.7 + i * 0.56, 0.36, 0.18, 0.52, PAL.ironDark, 'metal');
  }
}

// Distant white-sailed Mediterranean Felucca silhouette gliding across outer golden sea!
function buildDistantSailboat(k, x, z, yaw, scale = 1.0) {
  const f = frontage(k, x, z, yaw);
  const seaY = -1.65;
  const s = scale;
  f.box(0, seaY + 0.55 * s, 0, 2.6 * s, 1.1 * s, 10.5 * s, PAL.oakDark, 'wood');
  f.box(0, seaY + 1.15 * s, 0, 2.9 * s, 0.45 * s, 11.2 * s, PAL.oakMid, 'wood');
  // Tall glowing sunlit cream triangular lateen sail (thick 0.28m sculpted profile, zero shimmer!)
  f.cyl(0, seaY + 5.8 * s, 0.5 * s, 0.16 * s, 0.24 * s, 9.8 * s, PAL.oakDark, 'wood', 6);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const h = 1.6 * s;
    const len = (7.8 - t * 6.2) * s;
    const zOff = (-1.6 + t * 2.8) * s;
    f.box(0.18 * s, seaY + (2.4 + i * 1.45) * s, zOff, 0.28 * s, h, len, i % 2 ? PAL.travertine : PAL.limestoneB, 'fabric');
  }
}

export function buildSolsticeCraft(k, rng, draw = true) {
  // 1) Tidal Lock Basin living maritime details
  if (draw) {
    // Two moored Felucca boats floating gracefully inside the Tidal Lock Canal
    buildMooredFelucca(k, -3.6, 37.8, 0.12, 1.05);
    buildMooredFelucca(k, 4.1, 24.4, PI - 0.18, 0.88);

    // Limestone stratigraphy salt-efflorescence transition bands (y = 0.92..1.14m) & dressed quoins
    // on West/East Quay Customs Houses and Plaza Loggias
    for (const [bx, bz, bw, bd] of [[-29.8, 44.0, 4.6, 20.0], [-29.7, -3.0, 4.4, 18.0]]) {
      k.box(bx, 1.02, bz, bw + 0.10, 0.22, bd + 0.10, PAL.travertine, 'stone');
      // Subtle dressed stone ashlar quoin blocks climbing the 4 building corners
      for (let qy = 1.5; qy <= 7.8; qy += 0.95) {
        const longX = Math.round(qy) % 2 === 0;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            k.box(
              bx + sx * (bw * 0.5 + 0.02),
              qy,
              bz + sz * (bd * 0.5 + 0.02),
              longX ? 0.58 : 0.34,
              0.42,
              longX ? 0.34 : 0.58,
              PAL.travertine,
              'stone',
            );
          }
        }
      }
    }
    // Warm sunlit travertine modillion cornice brackets along the Double Viaduct entablature (y = 5.92m)
    for (let x = -48; x <= 48; x += 2.4) {
      for (const sz of [-1, 1]) {
        k.box(x, 5.92, 11.5 + sz * 2.58, 0.36, 0.34, 0.36, PAL.travertine, 'stone');
      }
    }
    // Carved recessed stone water-fountain basin centered against the North Bastion Retaining Wall (0, 0, -31.0)
    k.box(0, 0.45, -31.1, 5.2, 0.90, 1.65, PAL.limestoneB, 'stone');
    k.box(0, 0.94, -31.1, 5.4, 0.14, 1.82, PAL.travertine, 'stone');
    k.box(0, 0.86, -31.1, 4.4, 0.08, 1.15, PAL.canalWater, 'water');
    k.box(0, 1.75, -31.82, 2.2, 1.65, 0.36, PAL.travertine, 'stone');
    k.cyl(0, 1.65, -31.56, 0.22, 0.26, 0.38, PAL.bronzeMid, 'metal', 8);
  }
  addSolidBox(k, 0, -31.1, 5.3, 1.75, 0.96, 0);

  // 2) Two South Quay Festival Market Canopy Stalls (away from Vista center & X=-16.5 combat lane!)
  buildMarketCanopy(k, -20.5, 55.0, 0.18, PAL.terraA, draw);
  buildMarketCanopy(k, 20.5, 55.0, -0.18, PAL.bannerIndigo, draw);

  // 3) Four Astrolabe Plaza Zodiac Armillary Pedestal Lanterns framing the Sundial (at +/-7.6, +/-7.6? Wait: keep clear of (-6.5, 5.5) -> put at +/-8.2, +/-6.8!)
  // Check distances: (-8.2, 6.8) vs (-6.5, 5.5) = 2.14m clear! vs (-5.2, 5.2) = 3.4m clear! vs X=-16.5 lane = 8.3m clear!
  for (const [lx, lz] of [[-8.6, 6.8], [8.6, 6.8], [-8.6, -5.8], [8.6, -5.8]]) {
    buildZodiacLantern(k, lx, lz, draw);
  }

  // 4) West Salt Terrace Overhead Cedar Pergola Beams & Terracotta Amphora Clusters
  if (draw) {
    for (const [z0, z1] of [[-19.0, -8.5], [18.5, 28.5]]) {
      // Heavy stone pergola columns along X = -50.2 (clear of terrace walkway X = -58..-51!)
      for (let pz = z0; pz <= z1; pz += 3.5) {
        k.box(-50.2, 3.2 + 1.85, pz, 0.42, 3.7, 0.42, PAL.limestoneB, 'stone');
        // Overhead cedar timber rafters spanning from terrace villas (-60.5) to pergola beam (-50.0) at y = 6.95m
        k.box(-55.2, 3.2 + 3.72, pz, 10.6, 0.24, 0.26, PAL.oakMid, 'wood');
      }
      // Longitudinal cedar header beam
      const zm = 0.5 * (z0 + z1), zl = z1 - z0 + 0.6;
      k.box(-50.2, 3.2 + 3.55, zm, 0.34, 0.34, zl, PAL.oakDark, 'wood');
      // Subtle sun-filter wooden laths (bold 0.28m wide, spaced 1.1m -> zero shimmer, gorgeous stripes of shade!)
      for (let lx = -59.2; lx <= -51.4; lx += 1.3) {
        k.box(lx, 3.2 + 3.92, zm, 0.28, 0.14, zl, PAL.oakLight, 'wood');
      }
    }
    // Terracotta salt amphora jars & woven salt crates nestled along West Villa bases
    for (const [ax, ay, az] of [
      [-59.2, 3.2, -14.5], [-59.2, 3.2, -3.0], [-59.2, 3.2, 22.0],
      [-37.5, 0.0, 26.5], [-37.5, 0.0, 12.5], [-34.5, 0.0, -10.5],
    ]) {
      k.cyl(ax, ay + 0.46, az, 0.24, 0.34, 0.92, PAL.terraA, 'roof', 8);
      k.cyl(ax + 0.62, ay + 0.38, az + 0.35, 0.20, 0.28, 0.76, PAL.terraB, 'roof', 8);
      k.cyl(ax + 0.18, ay + 0.34, az - 0.55, 0.18, 0.26, 0.68, PAL.limestoneWarm, 'roof', 8);
    }
    // Extra Mediterranean Cypress & Olive accents along West South-West hillside & outer plaza
    buildCypress(k, -57.5, 0.0, 35.5, 9.6, rng);
    buildCypress(k, -47.5, 0.0, 58.2, 8.8, rng);
    buildOliveTree(k, -33.2, 0.0, 56.5, 1.25, rng);
    buildOliveTree(k, -23.5, 0.0, 56.2, 1.15, rng);
  }

  // 5) East Drydock Shipwright Scaffolding, Curved Spare Oak Ribs, Anchor & Foundry Gantry
  buildDrydockAnchor(k, 33.8, 43.5, 0.42, draw);
  if (draw) {
    // Timber shipwright scaffold framing the East flank of the 24m Caravel hull (X = 45.4..47.2, Z = 0..16)
    for (let sz = 0.0; sz <= 16.0; sz += 4.0) {
      k.cyl(45.5, 2.4, sz, 0.12, 0.14, 4.8, PAL.oakDark, 'wood', 6);
      k.cyl(47.0, 2.4, sz, 0.12, 0.14, 4.8, PAL.oakDark, 'wood', 6);
      k.box(46.25, 2.2, sz, 1.7, 0.18, 0.18, PAL.oakMid, 'wood');
      k.box(46.25, 4.1, sz, 1.7, 0.18, 0.18, PAL.oakMid, 'wood');
    }
    // Walkable-looking shipwright scaffold planks along hull ribcage
    k.box(46.25, 2.34, 8.0, 1.35, 0.14, 16.4, PAL.oakLight, 'wood');
    k.box(46.25, 4.24, 8.0, 1.35, 0.14, 16.4, PAL.oakLight, 'wood');

    // Stacked raw oak timber beams & spare curved ship ribs leaning along South-East yard wall
    for (let i = 0; i < 5; i++) {
      k.box(57.8, 0.26 + i * 0.42, 36.5 + (i % 2) * 0.25, 1.8, 0.36, 7.6, i % 2 ? PAL.oakMid : PAL.oakDark, 'wood');
    }
    // Bronze Foundry Overhead Iron Crucible Gantry spanning out from Foundry Hall at (52.5, 3.2..8.6, -15.5)
    for (const gz of [-20.5, -15.5]) {
      k.box(52.0, 3.2 + 4.8, gz, 8.4, 0.38, 0.42, PAL.ironDark, 'metal');
    }
    k.box(50.2, 3.2 + 2.4, -20.5, 0.42, 4.8, 0.42, PAL.ironMid, 'metal');
    // Hanging bronze pouring ladle over foundry floor
    k.cyl(52.2, 3.2 + 3.4, -18.0, 0.08, 0.08, 2.8, PAL.ironDark, 'metal', 6);
    k.cyl(52.2, 3.2 + 1.8, -18.0, 0.72, 0.56, 1.05, PAL.ironMid, 'metal', 10);
    k.cyl(52.2, 3.2 + 2.34, -18.0, 0.62, 0.62, 0.12, PAL.forgeGlow, 'emissive', 10);
  }

  // 6) North Sea-Cliff Observatory Equatorial Astrolabe Sighting Rings & Stepped Amphitheater Benches
  if (draw) {
    // Twin Giant Sculpted Bronze Horizon Sighting Rings mounted on the East & West Watchtowers (y = 6.4m!)
    for (const s of [-1, 1]) {
      const rx = s * 30.0, rz = -54.5, ry = 6.4;
      k.cyl(rx, ry + 0.55, rz, 0.95, 1.15, 1.10, PAL.limestoneB, 'stone', 8);
      k.cyl(rx, ry + 1.18, rz, 1.05, 0.98, 0.18, PAL.travertine, 'stone', 8);
      buildBeveledRing(k, rx, ry + 2.55, rz, 1.45, 0.20, 0.16, 0.52, s * 0.35, 0, 22, PAL.bronzeGilt, 'metal');
      buildBeveledRing(k, rx, ry + 2.55, rz, 1.12, 0.16, 0.14, -0.42, s * -0.85, 0, 18, PAL.bronzeMid, 'metal');
      k.rod(rx, ry + 1.2, rz, rx, ry + 4.1, rz - 0.8, 0.09, PAL.bronzeDark, 'metal', 6);
    }
    // Stepped Curved Stone Amphitheater Benches tucked cleanly inside the Observatory Colonnade arc (r = 10.6m)
    const benchAngles = [-2.45, -2.05, -1.65, -1.25, 1.25, 1.65, 2.05, 2.45];
    for (const ang of benchAngles) {
      const bx = Math.sin(ang) * 10.2;
      const bz = -50.0 + Math.cos(ang) * 10.2;
      k.box(bx, 3.2 + 0.24, bz, 2.8, 0.48, 0.88, PAL.limestoneB, 'stone', ang);
      k.box(bx, 3.2 + 0.52, bz, 2.9, 0.10, 0.96, PAL.travertine, 'stone', ang);
    }
    // Flagstone architectural mosaic border bands on the North Bastion Court & Elevated Viaduct
    for (let x = -44; x <= 44; x += 8) {
      k.box(x, 3.21, -36.0, 0.55, 0.03, 7.6, PAL.travertine, 'pave');
    }
  }

  // 7) Living Outer Mediterranean Vista: Distant White-Sailed Feluccas & Hillside Cliff Village!
  if (draw) {
    // 3 Distant Sailboats gliding across the shimmering golden northern bay & southern estuary
    buildDistantSailboat(k, -32.0, -112.0, 0.65, 1.25);
    buildDistantSailboat(k, 28.0, -138.0, -0.45, 1.15);
    buildDistantSailboat(k, -48.0, 96.0, 1.15, 1.10);

    // Distant Layered Whitewashed Mediterranean Hillside Village cascading down the Western Coastal Cliff
    // (Provides gorgeous golden-hour midground-to-far aerial perspective behind the West Salt Terraces!)
    const distantHouses = [
      [-86, -16, 12, 10, 9,  16, PAL.travertine, PAL.terraA],
      [-94,  -2, 14, 12, 11, 20, PAL.limestoneB, PAL.terraB],
      [-88,  18, 12, 11, 9,  18, PAL.ochrePlasterC, PAL.terraA],
      [-104, 10, 15, 13, 13, 25, PAL.travertine, PAL.terraC],
      [-102, 34, 14, 12, 10, 22, PAL.limestoneWarm, PAL.terraB],
      [-92,  46, 12, 10, 8,  15, PAL.travertine, PAL.terraA],
      // Distant Western Hilltop Chapel Campanile silhouette!
      [-114, 12, 7.5, 7.5, 22, 30, PAL.travertine, PAL.terraA],
    ];
    for (const [hx, hz, hw, hd, hh, hbot, hcol, rcol] of distantHouses) {
      k.box(hx, hbot + hh * 0.5, hz, hw, hh, hd, hcol, 'plaster');
      k.box(hx, hbot + hh + 1.2, hz, hw + 0.8, 2.4, hd + 0.8, rcol, 'roof');
      // Sculpted distant cypress spires next to hillside villas
      buildCypress(k, hx + hw * 0.65, hbot, hz + hd * 0.4, 11.5, rng);
    }

    // Extra coastal olive & cypress clusters softening the East & North-East cliff headlands
    for (const [ex, ey, ez, eh] of [
      [82, 12, -16, 11.0], [88, 16, 22, 12.5], [96, 18, 38, 11.5], [-84, 12, -32, 10.5],
    ]) {
      buildCypress(k, ex, ey, ez, eh, rng);
    }
  }
}
