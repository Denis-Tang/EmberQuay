import * as THREE from 'three';
import { buildRifleArt } from './rifle-art.js';
import {
  disposeObject3D,
  holoReticleMaterial,
  orientedCylinder,
  plateGeometry,
} from './weapon-fx.js';
import {
  addCncPocket,
  addCncRail,
  addGrooveLightInlay,
  addHexBolt,
  addRefinedPistolGrip,
  cncBox,
  coatedOpticGlass,
  craftFinish,
  focalLightMaterial,
  makeCrystalWindowGlass,
  recessedDisplayMaterial,
} from './weapon-craft.js';

function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function profile(parent, mat, points, depth, x = 0, y = 0, z = 0, bevel = 0.005) {
  const part = mesh(parent, plateGeometry(points, depth, bevel), mat, x, y, z);
  part.rotation.y = Math.PI / 2;
  return part;
}

function box(parent, mat, w, h, d, x = 0, y = 0, z = 0, edge = 0.003) {
  const e = Math.min(edge, w * 0.28, h * 0.28, d * 0.28);
  const hw = Math.max(0.0005, w * 0.5 - e);
  const hh = Math.max(0.0005, h * 0.5 - e);
  return mesh(parent, plateGeometry([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], d, e, 2), mat, x, y, z);
}

function tube(parent, mat, r0, r1, a, b, sides = 16) {
  const m = new THREE.Mesh(orientedCylinder(a, b, r0, r1, sides), mat);
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// Shared Precision Sniper Helpers (CNC Cantilever Scope Mount + Sculpted Box Mag)
// ---------------------------------------------------------------------------
function addCncScopeMount(body, baseMat, ringMat, accentMat, darkMat, {
  railY = 0.074,
  sightY = 0.210,
  zMounts = [0.08, -0.22],
  ringRadius = 0.046,
} = {}) {
  const spanY = sightY - ringRadius - railY;
  const midY = railY + spanY * 0.5;
  for (const zAt of zMounts) {
    // Chamfered rail clamp foot + cross-bolt
    cncBox(body, baseMat, 0.068, 0.018, 0.050, 0, railY + 0.009, zAt, 0.0022);
    addHexBolt(body, accentMat, darkMat, -0.035, railY + 0.009, zAt, -1, 0.0046);
    addHexBolt(body, accentMat, darkMat,  0.035, railY + 0.009, zAt,  1, 0.0046);
    // Twin sculpted swept riser legs (open weight-relief center instead of solid Lego brick!)
    for (const s of [-1, 1]) {
      const leg = cncBox(body, baseMat, 0.016, spanY + 0.012, 0.042, s * 0.022, midY, zAt, 0.0022);
      leg.rotation.z = s * 0.14;
    }
    cncBox(body, darkMat, 0.034, 0.014, 0.038, 0, sightY - ringRadius - 0.004, zAt, 0.0018);
    // Split CNC machined scope ring + side clamp ears + micro hex screws
    mesh(body, new THREE.TorusGeometry(ringRadius, 0.0085, 10, 26), ringMat, 0, sightY, zAt);
    for (const s of [-1, 1]) {
      cncBox(body, ringMat, 0.014, 0.014, 0.024, s * (ringRadius + 0.007), sightY, zAt, 0.0016);
      addHexBolt(body, accentMat, darkMat, s * (ringRadius + 0.012), sightY + 0.003, zAt, s, 0.0028);
    }
  }
}

function addSculptedSniperMag(body, cellRest, points, depth, {
  shellMat,
  bootMat,
  grooveMat,
  lightMat,
  windowGlass,
  accentMat = null,
}) {
  const cell = new THREE.Group();
  body.add(cell);
  // Exact solid outer profile & depth preserved so Reload cell finger-pad contact stays < 1mm.
  const core = profile(cell, shellMat, points, depth, 0, 0, 0, 0.006);
  core.name = 'MagCoreBody';
  // Chamfered reinforced floorplate boot sitting below the grip finger zone.
  cncBox(cell, bootMat, depth + 0.006, 0.020, 0.138, 0, -0.155, 0, 0.0035);
  if (accentMat) {
    cncBox(cell, accentMat, depth + 0.008, 0.006, 0.128, 0, -0.143, 0, 0.0014);
  }
  // Crisp crystal ammo-status window placed on the front magazine cheek (z=+0.024, clear of palmContact at z=-0.016).
  const halfX = depth * 0.5;
  for (const s of [-1, 1]) {
    const backing = mesh(cell, new THREE.PlaneGeometry(0.022, 0.088), grooveMat, s * (halfX + 0.0004), -0.078, 0.024);
    backing.rotation.y = s * Math.PI * 0.5;
    backing.renderOrder = 2;

    const bars = mesh(cell, new THREE.PlaneGeometry(0.078, 0.014), lightMat, s * (halfX + 0.0008), -0.078, 0.024);
    bars.rotation.y = s * Math.PI * 0.5;
    bars.rotation.z = Math.PI * 0.5;
    bars.renderOrder = 4;

    const glass = mesh(cell, new THREE.PlaneGeometry(0.024, 0.090), windowGlass, s * (halfX + 0.0012), -0.078, 0.024);
    glass.rotation.y = s * Math.PI * 0.5;
    glass.renderOrder = 5;
  }
  return { cell, cellRest };
}

// ---------------------------------------------------------------------------
// SNIPER 1: NT-90 Precision Twin-Rail Electromagnetic Sniper
// Warm-Ceramic & CNC Tungsten Receiver + 8 Exposed Anodized Copper Induction Coils
// + Crisp Cyan Electromagnetic Bore Core + CNC Cantilever Multi-Tier Tactical Scope
// ---------------------------------------------------------------------------
function buildSniperTactical(body, clock, animated, overload) {
  const ceramic = craftFinish(0xdad5cc, 0.25, 0.12, {
    surface: 9, strength: 0.12, bump: 0.08, clearcoat: 0.56, reflection: 0.62, edgePop: 0.26, cavity: 0.16, rimTint: 0x8be9ff,
  });
  const tungsten = craftFinish(0x3c4954, 0.26, 0.84, {
    surface: 1, strength: 0.24, bump: 0.22, reflection: 0.90, edgePop: 0.38, cavity: 0.18, rimTint: 0x8ee2ff,
  });
  const charcoal = craftFinish(0x21272f, 0.42, 0.48, {
    surface: 0, strength: 0.22, bump: 0.18, reflection: 0.50, edgePop: 0.28, cavity: 0.22,
  });
  const darkMetal = craftFinish(0x161c22, 0.48, 0.58, {
    surface: 1, strength: 0.20, bump: 0.16, reflection: 0.48, edgePop: 0.24, cavity: 0.24,
  });
  const grooveMat = craftFinish(0x0d1218, 0.68, 0.38, {
    surface: 0, strength: 0.12, reflection: 0.22, edgePop: 0.08, cavity: 0.32,
  });
  const copper = craftFinish(0xd88440, 0.20, 0.90, {
    surface: 1, strength: 0.18, bump: 0.16, clearcoat: 0.32, reflection: 0.94, edgePop: 0.34,
    warmTint: 0xffdca8, thermalTint: 0xff7018, thermalStrength: 0.45, overload,
  });
  const rubber = craftFinish(0x14181c, 0.82, 0.04, {
    surface: 7, strength: 0.34, bump: 0.30, reflection: 0.16, edgePop: 0.12,
  });

  // Restrained, razor-bright structural focal lights (zero bloated aura shells).
  const railCyan = focalLightMaterial(clock, overload, {
    colorA: 0x10ceff, colorB: 0x76f4ff, colorCore: 0xf4ffff,
    mode: 2, speed: 2.4, intensity: 2.45, idleFloor: 0.90,
  });
  const pocketAmber = focalLightMaterial(clock, overload, {
    colorA: 0xff5a0a, colorB: 0xff981e, colorCore: 0xffbe42,
    mode: 1, segments: 6, speed: 1.5, intensity: 1.38, idleFloor: 0.86,
  });
  const ventWarm = focalLightMaterial(clock, overload, {
    colorA: 0xff6612, colorB: 0xffa832, colorCore: 0xffd268,
    mode: 4, speed: 1.6, intensity: 1.55, idleFloor: 0.86,
  });
  const zeroScreen = recessedDisplayMaterial(clock, overload, 0x3ef0dc, 0xffae48, 0);
  const windowGlass = makeCrystalWindowGlass(0x16242c, 0.10);

  // Heavy precision CNC receiver & stock (preserving exact outer silhouette & clearance).
  profile(body, charcoal, [
    [-0.56, -0.078], [-0.52, 0.036], [-0.26, 0.048], [0.46, 0.062],
    [0.52, 0.015], [0.44, -0.088], [-0.20, -0.092], [-0.34, -0.046], [-0.52, -0.102],
  ], 0.124, 0, 0, 0, 0.008);
  // Sculpted warm-ceramic upper side armor plates + recessed dark lower receiver pocket with 6-segment warm inlay!
  for (const s of [-1, 1]) {
    profile(body, ceramic, [
      [-0.24, -0.008], [-0.18, 0.056], [0.40, 0.056], [0.45, 0.018], [0.38, -0.022], [-0.18, -0.024],
    ], 0.018, s * 0.063, 0, 0, 0.004);
    addCncPocket(body, tungsten, grooveMat, s * 0.0625, -0.044, -0.06, 0.024, 0.24, s);
    const pocketStrip = mesh(body, new THREE.PlaneGeometry(0.205, 0.011), pocketAmber, s * 0.0660, -0.044, -0.06);
    pocketStrip.rotation.y = s * Math.PI * 0.5;
    pocketStrip.renderOrder = 4;

    // Rear stock milled weight-reduction recess + hex fasteners
    addCncPocket(body, darkMetal, grooveMat, s * 0.061, -0.024, 0.37, 0.034, 0.18, s);
    for (const [hx, hy, hz] of [
      [s * 0.0725, 0.038, 0.14], [s * 0.0725, 0.038, -0.12], [s * 0.0725, 0.038, -0.34],
      [s * 0.063, -0.066, 0.12], [s * 0.063, -0.066, -0.32],
    ]) {
      addHexBolt(body, tungsten, grooveMat, hx, hy, hz, s, 0.0042);
    }
  }
  // Machined right-side bolt handle + knurled bolt knob + rubberized cheek rest & buttpad.
  tube(body, tungsten, 0.0085, 0.0075, [0.066, 0.018, 0.02], [0.122, -0.010, 0.05], 12);
  mesh(body, new THREE.SphereGeometry(0.016, 14, 12), darkMetal, 0.126, -0.012, 0.052);
  mesh(body, new THREE.TorusGeometry(0.012, 0.0022, 8, 18), copper, 0.114, -0.006, 0.046);
  profile(body, rubber, [[-0.50, 0.032], [-0.30, 0.042], [-0.28, 0.064], [-0.48, 0.056]], 0.104, 0, 0, 0, 0.006);
  cncBox(body, rubber, 0.114, 0.118, 0.024, 0, -0.028, 0.545, 0.005);

  // Full-length milled CNC Picatinny top rail.
  addCncRail(body, darkMetal, tungsten, grooveMat, { y: 0.066, zStart: 0.24, zEnd: -0.44, slots: 18, width: 0.054 });

  // SPLIT TWIN-RAIL ELECTROMAGNETIC BARREL with 8 EXPOSED COPPER INDUCTION COILS & crisp cyan bore rail!
  const muzzleY = 0.022;
  cncBox(body, tungsten, 0.070, 0.030, 0.96, 0, muzzleY + 0.038, -0.94, 0.004);
  cncBox(body, tungsten, 0.070, 0.030, 0.96, 0, muzzleY - 0.038, -0.94, 0.004);
  // Subtle ceramic spine cap on top accelerator rail + machined side chamfers & tie-yokes.
  cncBox(body, ceramic, 0.050, 0.009, 0.78, 0, muzzleY + 0.054, -0.88, 0.002);
  for (const s of [-1, 1]) {
    cncBox(body, darkMetal, 0.008, 0.014, 0.86, s * 0.035, muzzleY + 0.038, -0.94, 0.0014);
    cncBox(body, darkMetal, 0.008, 0.014, 0.86, s * 0.035, muzzleY - 0.038, -0.94, 0.0014);
    // Warm recessed thermal bleed slit on the forward barrel collar (visible cleanly in FPS view!)
    const collarSlit = mesh(body, new THREE.PlaneGeometry(0.11, 0.0055), ventWarm, s * 0.0398, muzzleY + 0.038, -0.56);
    collarSlit.rotation.y = s * Math.PI * 0.5;
    collarSlit.renderOrder = 4;
  }
  const forend = box(body, charcoal, 0.104, 0.048, 0.38, 0, muzzleY - 0.056, -0.64, 0.006);
  forend.name = 'HandguardForend';
  for (const s of [-1, 1]) {
    addCncPocket(body, tungsten, grooveMat, s * 0.051, muzzleY - 0.056, -0.64, 0.020, 0.28, s);
  }

  // Razor-bright ice-cyan electromagnetic bore rod framed by slim dark upper/lower inner rails & 8 exposed copper coils!
  const boreRod = tube(body, railCyan, 0.0096, 0.0088, [0, muzzleY, -0.46], [0, muzzleY, -1.42], 14);
  boreRod.renderOrder = 4;
  cncBox(body, grooveMat, 0.018, 0.007, 0.94, 0, muzzleY + 0.018, -0.94, 0.001);
  cncBox(body, grooveMat, 0.018, 0.007, 0.94, 0, muzzleY - 0.018, -0.94, 0.001);
  for (let i = 0; i < 8; i++) {
    const z = -0.54 - i * 0.102;
    const coil = mesh(body, new THREE.TorusGeometry(0.023, 0.0066, 10, 22), copper, 0, muzzleY, z);
    coil.rotation.y = 0.14;
    if (i === 2 || i === 5) {
      // Chamfered structural rail tie-bridge bracing the twin rails cleanly without hiding the coils
      for (const s of [-1, 1]) {
        cncBox(body, darkMetal, 0.010, 0.068, 0.020, s * 0.033, muzzleY, z - 0.051, 0.0018);
      }
    }
  }
  // Sculpted angular twin-port electromagnetic muzzle brake.
  cncBox(body, darkMetal, 0.082, 0.040, 0.145, 0, muzzleY + 0.038, -1.46, 0.0035);
  cncBox(body, darkMetal, 0.082, 0.040, 0.145, 0, muzzleY - 0.038, -1.46, 0.0035);
  cncBox(body, tungsten, 0.058, 0.096, 0.028, 0, muzzleY, -1.395, 0.0025);
  cncBox(body, copper, 0.062, 0.014, 0.016, 0, muzzleY + 0.054, -1.45, 0.0018);

  // Precision CNC Multi-Tier Tactical Scope (NO Lego blocks, NO scanlines, coated optical glass!).
  const sightY = 0.212;
  addCncScopeMount(body, darkMetal, tungsten, copper, grooveMat, {
    railY: 0.074, sightY, zMounts: [0.08, -0.22], ringRadius: 0.046,
  });
  // Recessed ballistic zeroing display solidly clamped to the Picatinny top rail (zero floating gap!).
  cncBox(body, darkMetal, 0.042, 0.016, 0.066, -0.022, 0.078, -0.07, 0.002);
  cncBox(body, darkMetal, 0.016, 0.032, 0.082, -0.040, 0.094, -0.07, 0.0022);
  cncBox(body, grooveMat, 0.006, 0.024, 0.068, -0.046, 0.094, -0.07, 0.0008);
  const zDisp = mesh(body, new THREE.PlaneGeometry(0.060, 0.020), zeroScreen, -0.0494, 0.094, -0.07);
  zDisp.rotation.y = -Math.PI / 2;
  zDisp.renderOrder = 5;

  // Stepped optical scope tube + knurled magnification ring + ballistic turrets with copper index rings.
  tube(body, charcoal, 0.053, 0.046, [0, sightY, 0.23], [0, sightY, 0.09], 24);
  tube(body, darkMetal, 0.042, 0.042, [0, sightY, 0.09], [0, sightY, -0.32], 24);
  tube(body, tungsten, 0.047, 0.047, [0, sightY, 0.105], [0, sightY, 0.068], 24);
  tube(body, charcoal, 0.042, 0.067, [0, sightY, -0.32], [0, sightY, -0.44], 24);
  tube(body, tungsten, 0.069, 0.067, [0, sightY, -0.44], [0, sightY, -0.56], 24);
  mesh(body, new THREE.TorusGeometry(0.052, 0.0038, 10, 26), darkMetal, 0, sightY, 0.230);
  // Elevation & windage ballistic turrets + copper calibration collars.
  tube(body, darkMetal, 0.025, 0.023, [0, sightY + 0.036, -0.08], [0, sightY + 0.080, -0.08], 18);
  tube(body, copper, 0.0265, 0.0265, [0, sightY + 0.048, -0.08], [0, sightY + 0.056, -0.08], 18);
  tube(body, darkMetal, 0.021, 0.019, [-0.038, sightY, -0.08], [-0.074, sightY, -0.08], 16);
  tube(body, copper, 0.0225, 0.0225, [-0.050, sightY, -0.08], [-0.058, sightY, -0.08], 16);
  // Sculpted side laser rangefinder pod + dark ruby coated emitter lens.
  cncBox(body, tungsten, 0.042, 0.044, 0.136, -0.066, sightY + 0.010, -0.34, 0.005);
  cncBox(body, darkMetal, 0.034, 0.010, 0.118, -0.066, sightY + 0.034, -0.34, 0.002);
  mesh(body, new THREE.CircleGeometry(0.013, 18), coatedOpticGlass(0x26080e, 0xff4056, 0.34), -0.066, sightY + 0.010, -0.410).renderOrder = 3;
  // Multi-coated dark emerald-cyan eyepiece & objective lenses (crystal depth, zero flat cyan glow cap!).
  const lensMat = coatedOpticGlass(0x092c36, 0x45f0e2, 0.28);
  mesh(body, new THREE.CircleGeometry(0.046, 32), lensMat, 0, sightY, 0.232).renderOrder = 3;
  mesh(body, new THREE.CircleGeometry(0.060, 32), lensMat, 0, sightY, -0.562).renderOrder = 3;

  // Upgraded anatomical pistol grip & sculpted heavy box magazine (exact Reload cell contact preserved!).
  const rightSocket = addRefinedPistolGrip(body, rubber, darkMetal, tungsten, {
    zShift: 0, topY: -0.086, metalMat: tungsten, accentMat: copper,
  });
  const { cell, cellRest } = addSculptedSniperMag(
    body,
    new THREE.Vector3(0, -0.102, -0.22),
    [[-0.082, 0.018], [0.084, 0.022], [0.080, -0.135], [0.060, -0.165], [-0.060, -0.160], [-0.082, -0.125]],
    0.104,
    { shellMat: charcoal, bootMat: tungsten, grooveMat, lightMat: pocketAmber, windowGlass, accentMat: copper },
  );

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.036, -0.0524, -0.64),
    thumbRest: new THREE.Vector3(-.053, -.019, -.728),
    thumbPose: { cmcX: -.184, cmcY: 1.304, cmcZ: -.555, mcp: -.297, ip: -.347 },
    fingerCurl: { Index: .350, Middle: .341, Ring: .467, Pinky: .503 },
    forendWidth: 0.104,
    forendHeight: 0.048,
    shoulderHint: new THREE.Vector3(-0.30, -0.32, 0.12),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.060, -0.105, 0.005),
    palmContact: new THREE.Vector3(-0.052, -0.105, -0.016),
    dropOffset: new THREE.Vector3(-0.08, -0.24, 0.045),
    pullTiltZ: -0.34,
  };

  return {
    cell,
    cellRest,
    sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -1.54),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket,
    flashColors: { inner: 0xeaffff, outer: 0x35c8ff, light: 0x62dcff },
    animated,
  };
}

// ---------------------------------------------------------------------------
// SNIPER 2: NT-90 Celestial Pulse Luminous Energy Sniper
// Pearl-White Ceramic Split Cowling + Recessed Ice-Cyan Grooves & Louvers
// + 3 Precision Counter-Rotating Gimbal Rings + Anchored Twin-Wing Holo Prism
// ---------------------------------------------------------------------------
function buildSniperLuminous(body, clock, animated, overload) {
  const pearl = craftFinish(0xecf2f7, 0.17, 0.12, {
    surface: 9, strength: 0.10, bump: 0.08, clearcoat: 0.90, reflection: 0.84, edgePop: 0.28, cavity: 0.14, rimTint: 0x5ef2ff,
  });
  const cobalt = craftFinish(0x2a4b66, 0.24, 0.84, {
    surface: 1, strength: 0.20, bump: 0.18, clearcoat: 0.42, reflection: 0.90, edgePop: 0.36, cavity: 0.18, rimTint: 0x66f4ff,
  });
  const brightSilver = craftFinish(0xd2e4f0, 0.15, 0.92, {
    surface: 1, strength: 0.14, bump: 0.12, clearcoat: 0.56, reflection: 0.96, edgePop: 0.34, rimTint: 0x6ef4ff,
  });
  const gold = craftFinish(0xdca854, 0.20, 0.90, {
    surface: 1, strength: 0.14, bump: 0.12, clearcoat: 0.40, reflection: 0.94, edgePop: 0.32, warmTint: 0xffe4aa,
  });
  const skeleton = craftFinish(0x1b242f, 0.36, 0.64, {
    surface: 1, strength: 0.22, bump: 0.20, reflection: 0.68, edgePop: 0.30, cavity: 0.22,
  });
  const grooveMat = craftFinish(0x0f1822, 0.62, 0.38, {
    surface: 0, strength: 0.10, reflection: 0.24, edgePop: 0.08, cavity: 0.30,
  });

  // Razor-sharp crystalline ice-cyan focal lights (zero purple fog, zero bloated aura shells!).
  const beamCore = focalLightMaterial(clock, overload, {
    colorA: 0x00ceff, colorB: 0x5af4ff, colorCore: 0xeaffff,
    mode: 2, speed: 2.8, intensity: 2.55, idleFloor: 0.92,
  });
  const grooveCyan = focalLightMaterial(clock, overload, {
    colorA: 0x08d4ff, colorB: 0x6ef6ff, colorCore: 0xe8ffff,
    mode: 4, speed: 1.9, intensity: 2.40, idleFloor: 0.92,
  });
  const louverCyan = focalLightMaterial(clock, overload, {
    colorA: 0x00a8ff, colorB: 0x18e2ff, colorCore: 0x8ef8ff,
    mode: 1, segments: 5, speed: 2.1, intensity: 1.38, idleFloor: 0.88,
  });
  const gillCyan = focalLightMaterial(clock, overload, {
    colorA: 0x00b4ff, colorB: 0x26e8ff, colorCore: 0xb6fcff,
    mode: 4, speed: 2.0, intensity: 1.55, idleFloor: 0.90,
  });
  const holoSniper = holoReticleMaterial(clock, 0x4ef6ff, 'sniper');
  const rearTelemetry = recessedDisplayMaterial(clock, overload, 0x3ef2ff, 0x9cfaff, 1);
  const windowGlass = makeCrystalWindowGlass(0x142c3c, 0.09);

  // Sculpted aerodynamic split pearl-white ceramic body over cobalt-titanium skeleton.
  profile(body, skeleton, [
    [-0.54, -0.072], [-0.48, 0.044], [0.48, 0.060], [0.54, -0.020],
    [0.42, -0.088], [-0.22, -0.092], [-0.50, -0.096],
  ], 0.104, 0, 0, 0, 0.008);
  profile(body, pearl, [
    [-0.54, 0.004], [-0.44, 0.062], [0.44, 0.074], [0.52, 0.036],
    [0.42, -0.056], [-0.22, -0.066], [-0.48, -0.062],
  ], 0.136, 0, 0, 0, 0.009);

  // Clean CNC top silver-cobalt rail + recessed rear slope micro telemetry screen (echoing EQ-17 L2!).
  addCncRail(body, skeleton, brightSilver, grooveMat, { y: 0.074, zStart: 0.22, zEnd: -0.44, slots: 16, width: 0.050 });
  const slopePod = new THREE.Group();
  slopePod.position.set(0, 0.064, 0.36);
  slopePod.rotation.x = 0.24;
  cncBox(slopePod, cobalt, 0.064, 0.012, 0.092, 0, 0, 0, 0.002);
  const disp = mesh(slopePod, new THREE.PlaneGeometry(0.048, 0.066), rearTelemetry, 0, 0.0068, 0);
  disp.rotation.x = -Math.PI * 0.5;
  disp.renderOrder = 5;
  body.add(slopePod);

  for (const s of [-1, 1]) {
    // Sleek chamfered champagne-gold structural collar & hex pins.
    profile(body, gold, [[-0.30, -0.056], [-0.26, 0.054], [-0.23, 0.054], [-0.27, -0.056]], 0.008, s * 0.0685, 0, 0, 0.002);
    // Razor-crisp recessed ice-cyan armor seam groove along pearl body (zero blurry wash!).
    addGrooveLightInlay(body, grooveMat, grooveCyan, s * 0.0692, [
      [0.36, 0.012], [0.06, 0.022], [-0.36, 0.030],
    ], 0.0048);
    // 3 sculpted recessed cooling gills with normalized-UV ice-cyan slit inlays flush on outer pocket face.
    for (let i = 0; i < 3; i++) {
      const gz = 0.04 - i * 0.028;
      const gillGroup = new THREE.Group();
      gillGroup.position.set(s * 0.0682, -0.018, gz);
      gillGroup.rotation.x = 0.38;
      cncBox(gillGroup, grooveMat, 0.005, 0.028, 0.012, 0, 0, 0, 0.001);
      const gillLight = mesh(gillGroup, new THREE.PlaneGeometry(0.021, 0.0052), gillCyan, s * 0.0029, 0, 0);
      gillLight.rotation.y = s * Math.PI * 0.5;
      gillLight.rotation.z = Math.PI * 0.5;
      gillLight.renderOrder = 4;
      body.add(gillGroup);
    }
    // Recessed rear reactor crystal window (bright segmented cyan core cleanly in front of bedMat!).
    addCncPocket(body, cobalt, grooveMat, s * 0.0682, 0.010, -0.26, 0.024, 0.16, s);
    const reactorBar = mesh(body, new THREE.PlaneGeometry(0.132, 0.011), louverCyan, s * 0.0718, 0.010, -0.26);
    reactorBar.rotation.y = s * Math.PI * 0.5;
    reactorBar.renderOrder = 4;
    addHexBolt(body, brightSilver, grooveMat, s * 0.069, 0.046, 0.12, s, 0.004);
    addHexBolt(body, brightSilver, grooveMat, s * 0.069, 0.046, -0.18, s, 0.004);
  }

  // Elongated OPEN-CHANNEL SPLIT BARREL housing crisp linear cyan accelerator rail + 3 precision gimbal rings!
  const muzzleY = 0.020;
  profile(body, pearl, [[0.42, 0.044], [1.46, 0.040], [1.50, 0.064], [1.42, 0.076], [0.46, 0.078]], 0.098, 0, muzzleY, 0, 0.006);
  const lowerRail = profile(body, pearl, [[0.42, -0.046], [1.46, -0.040], [1.50, -0.062], [1.40, -0.076], [0.44, -0.082]], 0.104, 0, muzzleY, 0, 0.006);
  lowerRail.name = 'HandguardLowerRail';
  // Bright-silver machined inner brow & recessed ice-cyan panel seam along split cowlings.
  cncBox(body, brightSilver, 0.062, 0.008, 0.94, 0, muzzleY + 0.078, -0.96, 0.002);
  for (const s of [-1, 1]) {
    addGrooveLightInlay(body, grooveMat, grooveCyan, s * 0.0502, [
      [-0.48, muzzleY + 0.058], [-1.42, muzzleY + 0.054],
    ], 0.0042);
    // 3 recessed forward bright ice-cyan intake louver bays (echoing EQ-17 L2!).
    for (let i = 0; i < 3; i++) {
      const bz = -0.58 - i * 0.105;
      cncBox(body, grooveMat, 0.006, 0.016, 0.068, s * 0.049, muzzleY + 0.058, bz, 0.0012);
      const bar = mesh(body, new THREE.PlaneGeometry(0.056, 0.0085), louverCyan, s * 0.0526, muzzleY + 0.058, bz);
      bar.rotation.y = s * Math.PI * 0.5;
      bar.renderOrder = 4;
    }
    // Slim machined silver inner guide tracks framing the accelerator beam
    cncBox(body, brightSilver, 0.010, 0.010, 0.98, s * 0.036, muzzleY + 0.034, -0.96, 0.0015);
    cncBox(body, brightSilver, 0.010, 0.010, 0.98, s * 0.036, muzzleY - 0.034, -0.96, 0.0015);
  }
  // Crisp linear ice-cyan accelerator rail (ZERO bloated purple fog shell!).
  const beamRod = tube(body, beamCore, 0.0088, 0.0080, [0, muzzleY, -0.46], [0, muzzleY, -1.48], 14);
  beamRod.renderOrder = 4;

  // Three precision counter-rotating magnetic stabilization gimbal rings cleanly suspended inside the split barrel!
  const magRings = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    g.position.set(0, muzzleY, -0.78 - i * 0.24);
    mesh(g, new THREE.TorusGeometry(0.038, 0.0044, 10, 28), cobalt);
    const innerRing = mesh(g, new THREE.TorusGeometry(0.032, 0.0024, 10, 28), beamCore);
    innerRing.renderOrder = 4;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const fin = cncBox(g, k % 2 ? gold : brightSilver, 0.005, 0.010, 0.008, Math.cos(a) * 0.041, Math.sin(a) * 0.041, 0, 0.001);
      fin.rotation.z = a;
    }
    body.add(g);
    magRings.push(g);
  }
  animated.push((t) => {
    magRings.forEach((ring, idx) => {
      ring.rotation.z = t * (1.45 + idx * 0.42) * (idx % 2 ? -1 : 1);
      ring.position.y = muzzleY + Math.sin(t * 2.6 + idx * 1.4) * 0.0022;
    });
  });

  // ANCHORED TWIN-WING HOLOGRAPHIC PRISM OPTIC (physically supported by swept silver-cobalt struts — zero midair floating!).
  const sightY = 0.192;
  const sightZ = -0.10;
  cncBox(body, skeleton, 0.072, 0.022, 0.26, 0, 0.094, sightZ, 0.0035);
  cncBox(body, cobalt, 0.064, 0.012, 0.22, 0, 0.108, sightZ, 0.0022);
  for (const s of [-1, 1]) {
    // Swept cantilevered metal support struts connecting rail base directly to each pearl prism wing!
    for (const sz of [0.06, -0.09]) {
      const strut = cncBox(body, brightSilver, 0.013, 0.066, 0.034, s * 0.036, 0.136, sightZ + sz, 0.002);
      strut.rotation.z = -s * 0.22;
      addHexBolt(body, gold, grooveMat, s * 0.042, 0.114, sightZ + sz, s, 0.0035);
    }
    // Sculpted aerodynamic pearl-white prism wing shroud
    profile(body, pearl, [
      [-0.10, -0.026], [0.16, -0.018], [0.22, 0.038], [0.06, 0.052], [-0.14, 0.028],
    ], 0.016, s * 0.046, sightY - 0.026, sightZ, 0.004);
    // Razor-sharp recessed ice-cyan emitter bar inside each wing bevel (normalized UV BoxGeometry, zero blurry halo!).
    const emitter = mesh(body, new THREE.BoxGeometry(0.0036, 0.006, 0.20), grooveCyan, s * 0.037, sightY - 0.010, sightZ - 0.015);
    emitter.rotation.x = 0.16;
    emitter.renderOrder = 4;
  }
  const holoBack = mesh(body, new THREE.PlaneGeometry(0.096, 0.084), holoSniper, 0, sightY, sightZ + 0.075);
  holoBack.renderOrder = 6;
  const holoFront = mesh(body, new THREE.PlaneGeometry(0.112, 0.084), holoSniper, 0, sightY, sightZ - 0.115);
  holoFront.renderOrder = 6;

  // Upgraded pistol grip & sculpted crystal capacitor magazine (exact Reload cell contact preserved!).
  const rightSocket = addRefinedPistolGrip(body, skeleton, cobalt, gold, {
    zShift: 0, topY: -0.084, metalMat: brightSilver, accentMat: gold,
  });
  const { cell, cellRest } = addSculptedSniperMag(
    body,
    new THREE.Vector3(0, -0.106, -0.22),
    [[-0.080, 0.018], [0.082, 0.022], [0.078, -0.130], [0.058, -0.158], [-0.058, -0.154], [-0.080, -0.122]],
    0.102,
    { shellMat: skeleton, bootMat: pearl, grooveMat, lightMat: louverCyan, windowGlass, accentMat: gold },
  );

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.036, -0.0595, -0.62),
    thumbRest: new THREE.Vector3(-.052, -.027, -.708),
    thumbPose: { cmcX: -.162, cmcY: 1.304, cmcZ: -.555, mcp: -.297, ip: -.347 },
    fingerCurl: { Index: .337, Middle: .356, Ring: .480, Pinky: .503 },
    forendWidth: 0.104,
    forendHeight: 0.042,
    shoulderHint: new THREE.Vector3(-0.30, -0.32, 0.12),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.060, -0.102, 0.005),
    palmContact: new THREE.Vector3(-0.051, -0.102, -0.016),
    dropOffset: new THREE.Vector3(-0.08, -0.24, 0.045),
    pullTiltZ: -0.34,
  };

  return {
    cell,
    cellRest,
    sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -1.52),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket,
    flashColors: { inner: 0xf4ffff, outer: 0x35d4ff, light: 0x5ce8ff },
    animated,
  };
}

// ---------------------------------------------------------------------------
// SNIPER 3: NT-90 Shadow Obsidian Anti-Materiel Sniper
// 2x2 Carbon-Fiber Twill Integral-Suppressed Chassis + Anodized Crimson-Copper Structure
// + Crisp Ember-Crimson Thermal Vents & Pulse Capacitors + CNC Night-Vision Prism Scope
// ---------------------------------------------------------------------------
function buildSniperShadow(body, clock, animated, overload) {
  const carbon = craftFinish(0x1c2129, 0.30, 0.28, {
    surface: 2, strength: 0.46, bump: 0.36, clearcoat: 0.42, reflection: 0.68, edgePop: 0.34, cavity: 0.22, rimTint: 0xff5268,
  });
  const obsidian = craftFinish(0x13171e, 0.46, 0.48, {
    surface: 0, strength: 0.20, bump: 0.18, reflection: 0.46, edgePop: 0.28, cavity: 0.24, rimTint: 0xff465c,
  });
  const titanium = craftFinish(0x3e4754, 0.26, 0.86, {
    surface: 1, strength: 0.22, bump: 0.18, reflection: 0.88, edgePop: 0.36, cavity: 0.18, rimTint: 0xff5c70,
  });
  const crimsonCopper = craftFinish(0xb84232, 0.22, 0.84, {
    surface: 1, strength: 0.18, bump: 0.16, clearcoat: 0.34, reflection: 0.90, edgePop: 0.34,
    warmTint: 0xff9a6a, thermalTint: 0xff2818, thermalStrength: 0.38, overload,
  });
  const grooveMat = craftFinish(0x0c0f15, 0.68, 0.34, {
    surface: 0, strength: 0.10, reflection: 0.20, edgePop: 0.08, cavity: 0.32,
  });

  // Fiery ember-crimson & molten-orange focal lights (matching EQ-17 S2 & Shadow Knife — zero Barbie-pink fog!).
  const emberCore = focalLightMaterial(clock, overload, {
    colorA: 0xff1632, colorB: 0xff5a3a, colorCore: 0xffdfb8,
    mode: 2, speed: 2.3, intensity: 2.50, idleFloor: 0.90,
  });
  const emberGroove = focalLightMaterial(clock, overload, {
    colorA: 0xff1834, colorB: 0xff5638, colorCore: 0xffd8b0,
    mode: 4, speed: 1.9, intensity: 2.40, idleFloor: 0.90,
  });
  const amberVent = focalLightMaterial(clock, overload, {
    colorA: 0xff0e24, colorB: 0xff3c26, colorCore: 0xff8254,
    mode: 1, segments: 5, speed: 2.0, intensity: 1.42, idleFloor: 0.88,
  });
  const sideTelemetry = recessedDisplayMaterial(clock, overload, 0xff3b52, 0xffa042, 0);
  const windowGlass = makeCrystalWindowGlass(0x221016, 0.10);

  // Ultra-sleek faceted stealth carbon body & rear stock.
  profile(body, obsidian, [
    [-0.58, -0.076], [-0.54, 0.044], [0.56, 0.064], [0.60, -0.026],
    [0.46, -0.090], [-0.22, -0.094], [-0.54, -0.102],
  ], 0.122, 0, 0, 0, 0.008);
  profile(body, carbon, [
    [-0.56, -0.008], [-0.46, 0.068], [0.56, 0.072], [0.62, 0.022], [0.48, -0.046], [-0.48, -0.056],
  ], 0.140, 0, 0, 0, 0.007);
  addCncRail(body, obsidian, titanium, grooveMat, { y: 0.074, zStart: 0.24, zEnd: -0.46, slots: 18, width: 0.052 });

  // Sculpted rear thermal exhaust bay + mid-receiver exposed titanium/crimson-copper pulse capacitors + inlaid flank vein!
  for (const s of [-1, 1]) {
    // Anodized crimson-copper structural flank rib with inlaid ember-crimson vein (echoing EQ-17 S2!)
    cncBox(body, crimsonCopper, 0.007, 0.012, 0.72, s * 0.0695, -0.032, -0.06, 0.0018);
    addGrooveLightInlay(body, grooveMat, emberGroove, s * 0.0734, [
      [0.28, -0.032], [-0.40, -0.032],
    ], 0.0044);

    // Sculpted rear thermal core vent bay bridged by 3 chamfered carbon struts (zero bloated aura fog!)
    cncBox(body, grooveMat, 0.014, 0.038, 0.30, s * 0.065, 0.012, 0.22, 0.002);
    const rearEmber = mesh(body, new THREE.PlaneGeometry(0.26, 0.016), amberVent, s * 0.0724, 0.012, 0.22);
    rearEmber.rotation.y = s * Math.PI * 0.5;
    rearEmber.renderOrder = 4;
    for (let i = 0; i < 3; i++) {
      cncBox(body, carbon, 0.012, 0.044, 0.022, s * 0.0715, 0.012, 0.13 + i * 0.09, 0.0018);
    }

    // 4 Exposed Machined Titanium Pulse Capacitors with anodized crimson-copper end caps & crisp charge slits!
    for (let i = 0; i < 4; i++) {
      const z = -0.04 - i * 0.062;
      const cap = mesh(body, new THREE.CylinderGeometry(0.015, 0.015, 0.046, 14), titanium, s * 0.066, 0.016, z);
      cap.rotation.x = Math.PI / 2;
      for (const ez of [-0.019, 0.019]) {
        const collar = mesh(body, new THREE.CylinderGeometry(0.016, 0.016, 0.007, 14), crimsonCopper, s * 0.066, 0.016, z + ez);
        collar.rotation.x = Math.PI / 2;
      }
      const slit = mesh(body, new THREE.PlaneGeometry(0.028, 0.006), emberCore, s * 0.0815, 0.016, z);
      slit.rotation.y = s * Math.PI * 0.5;
      slit.renderOrder = 4;
    }
    addHexBolt(body, crimsonCopper, grooveMat, s * 0.070, 0.048, 0.14, s, 0.004);
    addHexBolt(body, crimsonCopper, grooveMat, s * 0.070, 0.048, -0.34, s, 0.004);
  }

  // Ultra-long faceted carbon integral-suppressed electromagnetic barrel + ergonomic lower forend grip!
  const muzzleY = 0.020;
  const barrelShroud = profile(body, carbon, [
    [0.54, 0.062], [1.48, 0.046], [1.54, 0.018], [1.50, -0.042], [0.54, -0.068],
  ], 0.114, 0, muzzleY, 0, 0.007);
  barrelShroud.name = 'HandguardShroud';
  const forendGrip = box(body, obsidian, 0.108, 0.036, 0.34, 0, muzzleY - 0.060, -0.66, 0.005);
  forendGrip.name = 'HandguardForend';
  // Top stealth rail ridge & crimson-copper front crown accent
  cncBox(body, titanium, 0.040, 0.008, 0.86, 0, muzzleY + 0.056, -1.00, 0.002);
  cncBox(body, crimsonCopper, 0.052, 0.010, 0.055, 0, muzzleY + 0.050, -1.44, 0.0018);
  // Crisp inner bore electromagnetic core visible subtly through front stealth crown (zero bloated aura fog!)
  const innerCore = tube(body, emberCore, 0.0085, 0.0075, [0, muzzleY, -0.62], [0, muzzleY, -1.46], 12);
  innerCore.renderOrder = 4;
  // 6 Sculpted CNC Recoil-Vent Bays along both shroud flanks with crimson-copper baffles & bright ember slits!
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const vz = -0.66 - i * 0.125;
      cncBox(body, grooveMat, 0.008, 0.024, 0.080, s * 0.056, muzzleY + 0.014, vz, 0.0014);
      const vLight = mesh(body, new THREE.PlaneGeometry(0.064, 0.0095), emberCore, s * 0.0604, muzzleY + 0.014, vz);
      vLight.rotation.y = s * Math.PI * 0.5;
      vLight.renderOrder = 4;
      cncBox(body, crimsonCopper, 0.009, 0.024, 0.012, s * 0.058, muzzleY + 0.014, vz - 0.042, 0.0012);
    }
  }

  // Physically anchored CNC left-shoulder telemetry pod (replaces awkwardly floating midair equalizer billboard!).
  const telePod = new THREE.Group();
  telePod.position.set(-0.068, 0.072, -0.34);
  telePod.rotation.set(0.08, -0.26, 0.12);
  cncBox(telePod, obsidian, 0.016, 0.042, 0.096, 0, 0, 0, 0.0025);
  cncBox(telePod, crimsonCopper, 0.018, 0.007, 0.092, 0, 0.022, 0, 0.0014);
  const teleScreen = mesh(telePod, new THREE.PlaneGeometry(0.078, 0.028), sideTelemetry, -0.0086, 0, 0);
  teleScreen.rotation.y = -Math.PI * 0.5;
  teleScreen.renderOrder = 5;
  body.add(telePod);

  // Angular Stealth Night-Vision Prism Scope (CNC cantilever mounts + razor-thin crimson eyepiece ring — ZERO bloated pink doughnut!).
  const sightY = 0.204;
  addCncScopeMount(body, obsidian, titanium, crimsonCopper, grooveMat, {
    railY: 0.076, sightY, zMounts: [0.06, -0.22], ringRadius: 0.046,
  });
  // Angular faceted carbon prism front objective hood + crimson-copper brow trim.
  cncBox(body, carbon, 0.090, 0.086, 0.24, 0, sightY, -0.34, 0.011);
  cncBox(body, crimsonCopper, 0.074, 0.009, 0.21, 0, sightY + 0.045, -0.34, 0.002);
  for (const s of [-1, 1]) {
    addCncPocket(body, titanium, grooveMat, s * 0.045, sightY, -0.34, 0.026, 0.15, s);
  }
  tube(body, obsidian, 0.046, 0.044, [0, sightY, 0.19], [0, sightY, -0.24], 24);
  tube(body, titanium, 0.049, 0.049, [0, sightY, 0.095], [0, sightY, 0.062], 24);
  tube(body, titanium, 0.023, 0.021, [0, sightY + 0.036, -0.08], [0, sightY + 0.076, -0.08], 16);
  tube(body, crimsonCopper, 0.0245, 0.0245, [0, sightY + 0.048, -0.08], [0, sightY + 0.056, -0.08], 16);
  // Machined dark-titanium eyepiece bezel + razor-thin recessed ember-crimson alignment ring (zero blurry halo!).
  mesh(body, new THREE.TorusGeometry(0.0475, 0.0044, 10, 28), titanium, 0, sightY, 0.191);
  const eyeRing = mesh(body, new THREE.TorusGeometry(0.0455, 0.0018, 10, 28), emberCore, 0, sightY, 0.194);
  eyeRing.renderOrder = 4;
  // Dark ruby-crimson coated optical lenses.
  const lensMat = coatedOpticGlass(0x200810, 0xff3b52, 0.28);
  mesh(body, new THREE.CircleGeometry(0.044, 28), lensMat, 0, sightY, 0.194).renderOrder = 3;
  mesh(body, new THREE.CircleGeometry(0.044, 28), lensMat, 0, sightY, -0.464).renderOrder = 3;

  // Upgraded pistol grip & sculpted stealth anti-materiel magazine (exact Reload cell contact preserved!).
  const rightSocket = addRefinedPistolGrip(body, obsidian, carbon, crimsonCopper, {
    zShift: 0, topY: -0.084, metalMat: titanium, accentMat: crimsonCopper,
  });
  const { cell, cellRest } = addSculptedSniperMag(
    body,
    new THREE.Vector3(0, -0.104, -0.22),
    [[-0.082, 0.018], [0.082, 0.022], [0.078, -0.132], [0.056, -0.162], [-0.056, -0.158], [-0.082, -0.124]],
    0.102,
    { shellMat: carbon, bootMat: obsidian, grooveMat, lightMat: amberVent, windowGlass, accentMat: crimsonCopper },
  );

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.038, -0.0524, -0.66),
    thumbRest: new THREE.Vector3(-.057, -.015, -.747),
    thumbPose: { cmcX: -.174, cmcY: 1.277, cmcZ: -.607, mcp: -.300, ip: -.330 },
    fingerCurl: { Index: .350, Middle: .322, Ring: .416, Pinky: .503 },
    forendWidth: 0.108,
    forendHeight: 0.044,
    shoulderHint: new THREE.Vector3(-0.30, -0.32, 0.12),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.060, -0.105, 0.005),
    palmContact: new THREE.Vector3(-0.051, -0.105, -0.016),
    dropOffset: new THREE.Vector3(-0.08, -0.24, 0.045),
    pullTiltZ: -0.34,
  };

  return {
    cell,
    cellRest,
    sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -1.56),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket,
    flashColors: { inner: 0xffecd0, outer: 0xff2838, light: 0xff5a48 },
    animated,
  };
}

export function buildWeaponModel(kind, style, clock) {
  const body = new THREE.Group();
  const isSniper = kind === 'sniper';
  body.name = isSniper ? `NT-90 (${style})` : `EQ-17 (${style})`;
  const animated = [];
  const overload = { value: 0 };

  let spec;
  if (isSniper) {
    if (style === 'luminous') spec = buildSniperLuminous(body, clock, animated, overload);
    else if (style === 'shadow') spec = buildSniperShadow(body, clock, animated, overload);
    else spec = buildSniperTactical(body, clock, animated, overload);
  } else {
    spec = buildRifleArt(body, style, clock, animated, overload);
  }
  spec.cell.name = 'Reload cell';
  spec.cell.position.copy(spec.cellRest);

  const decayRate = isSniper ? 1.15 : 1.45;
  let lastT = null;
  animated.push((t) => {
    const dt = lastT === null ? 0 : Math.min(0.05, Math.max(0, t >= lastT ? t - lastT : (60 - lastT) + t));
    lastT = t;
    if (overload.value > 0 && dt > 0) {
      overload.value = Math.max(0, overload.value - dt * decayRate);
    }
  });

  return {
    body,
    ...spec,
    overload,
    triggerOverload: (strength = 1) => {
      overload.value = Math.min(1, Math.max(overload.value, strength));
    },
    dispose: () => disposeObject3D(body),
  };
}
