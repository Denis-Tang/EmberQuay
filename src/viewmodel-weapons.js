import * as THREE from 'three';
import {
  SKIN_LUMINOUS_PALETTES,
  addGlowTube,
  addRibbonChannel,
  disposeObject3D,
  flowingLightGuideMaterial,
  fluxRingMaterial,
  glowAuraMaterial,
  glowCoreMaterial,
  holoPanelMaterial,
  holoReticleMaterial,
  luminousArmorFinish,
  orientedCylinder,
  plasmaChamberMaterial,
  plateGeometry,
  studioFinish,
} from './weapon-fx.js';
import {
  addCncPocket,
  addCncRail,
  addGrooveLightInlay,
  addHexBolt,
  addRefinedBullpupButtstock,
  addRefinedCarbineStock,
  addRefinedHeroMagazine,
  addRefinedPistolGrip,
  addRefinedReceiverControls,
  addRefinedReflexOptic,
  addSculptedPeqModule,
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

function makeLensGlass(tintA = 0x10444d, tintB = 0x3be5f2) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      cA: { value: new THREE.Color(tintA) },
      cB: { value: new THREE.Color(tintB) },
    },
    vertexShader: `varying vec2 vP;
      void main() {
        vP = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 vP;
      uniform vec3 cA, cB;
      void main() {
        float r = length(vP);
        float rim = smoothstep(0.45, 1.0, r);
        float glint = exp(-pow((vP.y + vP.x * 0.65 - 0.34) / 0.14, 2.0)) * (1.0 - smoothstep(0.0, 0.92, r));
        vec3 col = mix(cA, cB, rim * 0.72) + cB * glint * 0.95;
        gl_FragColor = vec4(col, 0.42 + 0.36 * rim + 0.22 * glint);
        #include <colorspace_fragment>
      }`,
  });
}

function addPistolGripAndTrigger(body, gripMat, guardMat, triggerMat, { zShift = 0, topY = -0.084, metalMat = null, detailed = false } = {}) {
  // profile() maps p0 -> -Z, p1 -> Y, depth -> X.
  const p = (z, y) => [-(z + zShift), y];
  const grip = profile(body, gripMat, [
    p(0.162, topY),
    p(0.102, topY - 0.002),
    p(0.096, -0.165),
    p(0.130, -0.278),
    p(0.186, -0.268),
    p(0.158, -0.160),
  ], detailed ? 0.040 : 0.042, 0, 0, 0, 0.006);
  grip.name = 'PistolGrip';

  if (detailed) {
    const capMat = metalMat || guardMat;
    for (const s of [-1, 1]) {
      const pad = profile(body, guardMat, [
        p(0.148, -0.112),
        p(0.114, -0.118),
        p(0.132, -0.244),
        p(0.168, -0.238),
      ], 0.004, s * 0.020, 0, 0, 0.0015);
      pad.name = 'PistolGripPanel';
    }
    box(body, capMat, 0.044, 0.012, 0.060, 0, -0.273, 0.156 + zShift, 0.002).rotation.x = -0.14;
    for (const s of [-1, 1]) {
      const selPivot = mesh(body, new THREE.CylinderGeometry(0.0065, 0.0065, 0.006, 12), capMat, s * 0.041, -0.056, 0.115 + zShift);
      selPivot.rotation.z = Math.PI * 0.5;
      const selLever = box(body, triggerMat, 0.006, 0.006, 0.022, s * 0.043, -0.054, 0.105 + zShift, 0.001);
      selLever.rotation.x = 0.25;
    }
  }

  // Sculpted trigger guard enclosing the trigger well cleanly below the lower receiver.
  const guard = profile(body, guardMat, [
    p(0.102, -0.154),
    p(0.026, -0.154),
    p(0.016, topY - 0.002),
    p(0.028, topY - 0.002),
    p(0.036, -0.142),
    p(0.100, -0.142),
  ], detailed ? 0.018 : 0.020, 0, 0, 0, 0.0025);
  guard.name = 'PistolGripGuard';

  // Curved anatomical trigger blade + explicit TriggerFace marker for index alignment.
  const trigger = profile(body, triggerMat, [
    p(0.068, topY - 0.002),
    p(0.056, topY - 0.002),
    p(0.062, -0.128),
    p(0.072, -0.144),
    p(0.080, -0.140),
    p(0.071, -0.124),
  ], detailed ? 0.009 : 0.010, 0, 0, 0, 0.0015);
  trigger.name = 'Trigger';

  const triggerPos = new THREE.Vector3(0, -0.128, 0.062 + zShift);
  const triggerFace = new THREE.Object3D();
  triggerFace.name = 'TriggerFace';
  triggerFace.position.copy(triggerPos);
  body.add(triggerFace);

  return {
    beavertail: new THREE.Vector3(0, -0.126, 0.160 + zShift),
    palmTarget: new THREE.Vector3(0.020, -0.174, 0.148 + zShift),
    trigger: triggerPos,
    gripAxis: new THREE.Vector3(0, -0.96, 0.28).normalize(),
    gripWidth: 0.042,
    gripDepth: 0.056,
    shoulderHint: new THREE.Vector3(0.24, -0.36, 0.56 + zShift * 0.5),
  };
}

// ---------------------------------------------------------------------------
// RIFLE 1: EQ-17 Tactical Spec-Ops Carbine (Finalized T2 Thermal-Core Craft)
// CNC Gunmetal & Warm-Ceramic Receiver + Open-Frame Copper Heat-Sink Cage
// + Gas-Block Thermal Vents + 6-Segment Recessed Lower Pocket Inlay
// ---------------------------------------------------------------------------
function buildRifleTactical(body, clock, animated, overload) {
  const ceramic = craftFinish(0xe0ddd5, 0.27, 0.10, {
    surface: 9, strength: 0.12, bump: 0.10, clearcoat: 0.64,
    clearcoatRoughness: 0.10, reflection: 0.62, edgePop: 0.24, cavity: 0.18, rimTint: 0x8be9ff,
  });
  const gunmetal = craftFinish(0x647280, 0.25, 0.80, {
    surface: 1, strength: 0.24, bump: 0.28, reflection: 0.88, edgePop: 0.36, cavity: 0.16, rimTint: 0x9ce8ff,
  });
  const darkMetal = craftFinish(0x3f4956, 0.36, 0.64, {
    surface: 1, strength: 0.22, bump: 0.26, reflection: 0.68, edgePop: 0.34, cavity: 0.18, rimTint: 0x8adfff,
  });
  const polymer = craftFinish(0x2b323a, 0.64, 0.10, {
    surface: 0, strength: 0.24, bump: 0.36, reflection: 0.32, edgePop: 0.18, cavity: 0.20,
  });
  const rubber = craftFinish(0x1d2228, 0.80, 0.04, {
    surface: 7, strength: 0.26, bump: 0.48, reflection: 0.20, edgePop: 0.10, cavity: 0.18,
  });
  const copper = craftFinish(0xd9874a, 0.21, 0.90, {
    surface: 1, strength: 0.20, bump: 0.20, reflection: 0.92, edgePop: 0.30, cavity: 0.16,
    warmTint: 0xffd6aa, thermalTint: 0xff6a18, thermalStrength: 0.95, overload,
  });
  const brass = craftFinish(0xe6be64, 0.18, 0.92, {
    surface: 1, strength: 0.16, bump: 0.16, reflection: 0.94, edgePop: 0.28, warmTint: 0xffe6ac,
  });
  const heatCollar = craftFinish(0x6d6978, 0.24, 0.88, {
    surface: 1, strength: 0.20, bump: 0.20, reflection: 0.90, edgePop: 0.32,
    rimTint: 0x7cb8ff, warmTint: 0xffa86a, thermalTint: 0xff5a1a, thermalStrength: 0.55, overload,
  });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0e1318, roughness: 0.66, metalness: 0.52 });
  const glassMat = makeCrystalWindowGlass(0x1a2026, 0.22);
  const clearGlass = makeCrystalWindowGlass(0x201812, 0.10);

  const amberFocal = focalLightMaterial(clock, overload, {
    colorA: 0xff6e14, colorB: 0xffc642, colorCore: 0xfff8de, mode: 0, speed: 2.0, intensity: 2.15, idleFloor: 0.94,
  });
  const amberVent = focalLightMaterial(clock, overload, {
    colorA: 0xf05c10, colorB: 0xffbd3a, colorCore: 0xfff8dc, mode: 2, speed: 2.2, intensity: 2.20, idleFloor: 0.92,
  });
  const pocketInlay = focalLightMaterial(clock, overload, {
    colorA: 0xff6208, colorB: 0xffae24, colorCore: 0xffe48a, mode: 1, segments: 6, speed: 1.75, intensity: 1.78, idleFloor: 0.90,
  });
  const cyanPip = focalLightMaterial(clock, overload, {
    colorA: 0x26f0d8, colorB: 0x98fff4, colorCore: 0xf8fffe, mode: 3, speed: 1.5, intensity: 1.85, additive: true,
  });
  const magPipMat = focalLightMaterial(clock, overload, {
    colorA: 0xff8c24, colorB: 0xffd65c, colorCore: 0xfff9e4, mode: 1, segments: 5, speed: 1.6, intensity: 1.85, idleFloor: 0.90,
  });
  const opticGlass = coatedOpticGlass(0x0b3634, 0x38f2d8, 0.25);
  const holoMat = holoReticleMaterial(clock, 0x45ffcf, 'carbine');

  // Sculpted lower receiver + flared beveled magwell + front grip serrations.
  profile(body, darkMetal, [[-0.24, -0.056], [-0.21, 0.024], [0.32, 0.024], [0.35, -0.012], [0.32, -0.086], [0.06, -0.098], [-0.19, -0.082]], 0.078, 0, 0, 0, 0.006);
  cncBox(body, gunmetal, 0.088, 0.044, 0.156, 0, -0.088, -0.220, 0.004);
  cncBox(body, darkMetal, 0.096, 0.013, 0.168, 0, -0.107, -0.220, 0.0025);
  for (let i = 0; i < 3; i++) {
    cncBox(body, darkMetal, 0.072, 0.0045, 0.005, 0, -0.076 - i * 0.011, -0.300, 0.0008);
  }

  // Sculpted ceramic upper shroud + recessed CNC lower receiver pocket with 6-segment molten-amber inlay.
  profile(body, ceramic, [[-0.23, 0.008], [-0.19, 0.070], [0.34, 0.070], [0.38, 0.044], [0.36, 0.004], [-0.20, 0.000]], 0.084, 0, 0, 0, 0.0065);
  for (const s of [-1, 1]) {
    profile(body, gunmetal, [[-0.18, 0.020], [-0.13, 0.058], [0.24, 0.058], [0.29, 0.036], [0.26, 0.014], [-0.15, 0.012]], 0.012, s * 0.042, 0, 0, 0.0028);
    cncBox(body, grooveMat, 0.004, 0.0055, 0.50, s * 0.0425, 0.003, -0.06, 0.0008);
    addCncPocket(body, gunmetal, grooveMat, s * 0.0405, -0.044, -0.02, 0.028, 0.135, s, 0);
    const inlay = mesh(body, new THREE.PlaneGeometry(0.114, 0.0115), pocketInlay, s * 0.0439, -0.044, -0.02);
    inlay.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    inlay.renderOrder = 5;
    for (const dz of [-0.026, 0.026]) {
      cncBox(body, gunmetal, 0.0036, 0.017, 0.006, s * 0.0442, -0.044, -0.02 + dz, 0.0008);
    }
    cncBox(body, gunmetal, 0.006, 0.040, 0.118, s * 0.045, -0.082, -0.220, 0.0018);
    cncBox(body, grooveMat, 0.003, 0.024, 0.086, s * 0.0472, -0.082, -0.220, 0.0008);
    addHexBolt(body, gunmetal, grooveMat, s * 0.044, 0.054, 0.145, s, 0.0038);
    addHexBolt(body, gunmetal, grooveMat, s * 0.044, 0.054, -0.265, s, 0.0038);
  }

  addCncRail(body, darkMetal, gunmetal, grooveMat, { y: 0.075, zStart: 0.19, zEnd: -0.75, slots: 22, width: 0.046 });
  const receiverControls = addRefinedReceiverControls(body, {
    darkMetal, titanium: gunmetal, accentMat: copper, grooveMat, boltGlowMat: amberFocal, halfW: 0.044,
  });

  // Mid-receiver armored thermal inspection window right above lower CNC pocket.
  cncBox(body, gunmetal, 0.010, 0.022, 0.078, -0.046, 0.026, -0.015, 0.002);
  cncBox(body, grooveMat, 0.006, 0.015, 0.066, -0.049, 0.026, -0.015, 0.0008);
  const coreSlit = mesh(body, new THREE.PlaneGeometry(0.058, 0.0095), amberFocal, -0.0523, 0.026, -0.015);
  coreSlit.rotation.y = -Math.PI * 0.5;
  coreSlit.renderOrder = 5;
  const winGlass = cncBox(body, clearGlass, 0.0016, 0.015, 0.064, -0.0533, 0.026, -0.015, 0.0003);
  winGlass.renderOrder = 6;

  // Open-frame CNC skeletal heat-sink handguard + twin copper manifolds + thermal core & gas block.
  profile(body, darkMetal, [[0.34, 0.044], [0.38, 0.068], [0.76, 0.062], [0.79, 0.032], [0.75, 0.022], [0.38, 0.022]], 0.056, 0, 0, 0, 0.004);
  profile(body, darkMetal, [[0.34, -0.028], [0.38, -0.054], [0.76, -0.046], [0.79, -0.022], [0.75, -0.014], [0.38, -0.016]], 0.058, 0, 0, 0, 0.004);
  for (const s of [-1, 1]) {
    tube(body, copper, 0.0095, 0.0095, [s * 0.016, 0.020, -0.36], [s * 0.016, 0.020, -0.75], 12);
    tube(body, copper, 0.0075, 0.0075, [s * 0.018, -0.006, -0.38], [s * 0.018, -0.006, -0.74], 10);
    const thermalSlot = mesh(body, new THREE.PlaneGeometry(0.325, 0.0125), amberVent, s * 0.0315, 0.008, -0.552);
    thermalSlot.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    thermalSlot.renderOrder = 4;
    cncBox(body, grooveMat, 0.004, 0.0065, 0.095, s * 0.0432, 0.044, -0.435, 0.0008);
    const clampVein = mesh(body, new THREE.PlaneGeometry(0.086, 0.0036), amberFocal, s * 0.0454, 0.044, -0.435);
    clampVein.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    clampVein.renderOrder = 5;
  }
  tube(body, amberVent, 0.0085, 0.0085, [0, 0.010, -0.38], [0, 0.010, -0.73], 12);
  for (let i = 0; i < 6; i++) {
    const z = -0.405 - i * 0.058;
    const collar = mesh(body, new THREE.TorusGeometry(0.028, 0.0052, 8, 16), copper, 0, 0.010, z);
    collar.rotation.y = 0.10;
    for (const s of [-1, 1]) {
      const rib = cncBox(body, gunmetal, 0.0085, 0.042, 0.0125, s * 0.036, 0.008, z, 0.0018);
      rib.rotation.x = 0.28;
      if (i < 2) cncBox(body, ceramic, 0.008, 0.018, 0.044, s * 0.040, 0.044, z, 0.0018);
    }
  }
  // Sculpted front Gas Block collar with bright amber thermal relief slits.
  cncBox(body, gunmetal, 0.066, 0.070, 0.054, 0, 0.014, -0.768, 0.004);
  cncBox(body, copper, 0.070, 0.012, 0.036, 0, 0.042, -0.768, 0.0018);
  for (const s of [-1, 1]) {
    cncBox(body, grooveMat, 0.005, 0.026, 0.036, s * 0.033, 0.012, -0.768, 0.001);
    const vent = mesh(body, new THREE.PlaneGeometry(0.030, 0.013), amberFocal, s * 0.036, 0.012, -0.768);
    vent.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    vent.renderOrder = 5;
  }
  const topGasSlit = mesh(body, new THREE.PlaneGeometry(0.038, 0.006), amberFocal, 0, 0.0492, -0.768);
  topGasSlit.rotation.x = -Math.PI * 0.5;
  topGasSlit.renderOrder = 5;

  const sightY = 0.152, sightZ = -0.04;
  addRefinedReflexOptic(body, {
    baseMat: darkMetal, hoodMat: gunmetal, trimMat: darkMetal, accentMat: copper,
    grooveMat, glassMat: opticGlass, holoMat, focalPipMat: cyanPip,
    sightY, sightZ, variant: 'tactical',
  });

  addRefinedCarbineStock(body, {
    bodyMat: polymer, cheekMat: ceramic, metalMat: gunmetal, accentMat: copper, rubberMat: rubber, grooveMat, zEnd: 0.54,
  });

  const rightSocket = addRefinedPistolGrip(body, rubber, darkMetal, gunmetal, {
    zShift: 0, topY: -0.084, metalMat: gunmetal, accentMat: copper,
  });
  const foregrip = tube(body, rubber, 0.021, 0.019, [0, -0.058, -0.54], [0, -0.186, -0.525], 16);
  foregrip.name = 'Foregrip';
  cncBox(body, gunmetal, 0.046, 0.020, 0.068, 0, -0.062, -0.54, 0.0025).name = 'ForegripMount';
  cncBox(body, copper, 0.048, 0.005, 0.022, 0, -0.072, -0.54, 0.001);

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.110, -0.22);
  body.add(cell);
  addRefinedHeroMagazine(cell, 'tactical', {
    bodyMat: polymer, ribMat: darkMetal, trimMat: gunmetal, rubberMat: rubber,
    glassMat, grooveMat, brassMat: brass, copperMat: copper, accentMat: copper,
  }, { pipMat: magPipMat });

  const muzzleY = 0.020;
  tube(body, darkMetal, 0.021, 0.018, [0, muzzleY, -0.76], [0, muzzleY, -0.925], 16);
  tube(body, heatCollar, 0.0235, 0.0225, [0, muzzleY, -0.895], [0, muzzleY, -0.930], 14);
  tube(body, gunmetal, 0.027, 0.0245, [0, muzzleY, -0.925], [0, muzzleY, -1.048], 16);
  mesh(body, new THREE.TorusGeometry(0.024, 0.0032, 8, 18), gunmetal, 0, muzzleY, -1.046);
  for (let i = 0; i < 3; i++) {
    const portZ = -0.946 - i * 0.032;
    cncBox(body, grooveMat, 0.056, 0.013, 0.015, 0, muzzleY, portZ, 0.001);
    cncBox(body, darkMetal, 0.052, 0.004, 0.007, 0, muzzleY + 0.018, portZ, 0.0008);
    mesh(body, new THREE.TorusGeometry(0.0265, 0.0030, 8, 16), darkMetal, 0, muzzleY, portZ - 0.016);
  }

  const leftSocket = {
    mode: 'foregrip',
    palmTarget: new THREE.Vector3(-0.020, -0.140, -0.530),
    thumbRest: new THREE.Vector3(-0.026, -0.094, -0.558),
    forendWidth: 0.044,
    forendHeight: 0.125,
    shoulderHint: new THREE.Vector3(-0.28, -0.35, 0.18),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.052, -0.142, 0.005),
    palmContact: new THREE.Vector3(-0.038, -0.138, -.017),
    dropOffset: new THREE.Vector3(-0.08, -0.26, 0.045),
    pullTiltZ: -0.36,
  };

  return {
    cell,
    cellRest,
    sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -1.06),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket,
    ...receiverControls,
    flashColors: { inner: 0xfff0c0, outer: 0xff6e1e, light: 0xffaa56 },
    animated,
  };
}

// ---------------------------------------------------------------------------
// RIFLE 2: EQ-17 Luminous Heroic Rail Rifle (Finalized L2 Prismatic Craft)
// Pearl-White Split Armor + Crisp Recessed Ice-Cyan Seam Grooves + 3 Bright
// Intake Louvers + Mechanically Mounted Twin Muzzle Rings + 7-Cell Crystal Mag
// ---------------------------------------------------------------------------
function buildRifleLuminous(body, clock, animated, overload) {
  const pearl = craftFinish(0xe8eff5, 0.19, 0.12, {
    surface: 9, strength: 0.10, bump: 0.08, clearcoat: 0.92, clearcoatRoughness: 0.08,
    reflection: 0.78, edgePop: 0.24, cavity: 0.20, rimTint: 0x5ef2ff,
  });
  const chrome = craftFinish(0xb2c6d4, 0.18, 0.90, {
    surface: 1, strength: 0.16, bump: 0.18, reflection: 0.94, edgePop: 0.34, cavity: 0.14, rimTint: 0x72f6ff,
  });
  const brightSilver = craftFinish(0xd6e6f2, 0.16, 0.72, {
    surface: 1, strength: 0.14, bump: 0.14, reflection: 0.98, edgePop: 0.36, cavity: 0.08, rimTint: 0x8efaff,
  });
  const titanium = craftFinish(0x313c4a, 0.32, 0.76, {
    surface: 1, strength: 0.22, bump: 0.26, reflection: 0.74, edgePop: 0.34, cavity: 0.20, rimTint: 0x4ae8ff,
  });
  const carbon = craftFinish(0x232b36, 0.38, 0.28, {
    surface: 2, strength: 0.36, bump: 0.38, reflection: 0.56, edgePop: 0.24, cavity: 0.18,
  });
  const rubber = craftFinish(0x181f28, 0.78, 0.06, {
    surface: 7, strength: 0.24, bump: 0.44, reflection: 0.20, edgePop: 0.10, cavity: 0.18,
  });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0c131b, roughness: 0.58, metalness: 0.62 });
  const magGlass = makeCrystalWindowGlass(0x144662, 0.08);

  const sapphireVent = focalLightMaterial(clock, overload, {
    colorA: 0x10c8ff, colorB: 0x8efaff, colorCore: 0xffffff, mode: 2, speed: 2.0, intensity: 2.25, idleFloor: 0.96,
  });
  const crystalVein = focalLightMaterial(clock, overload, {
    colorA: 0x18ccff, colorB: 0x92fbff, colorCore: 0xffffff, mode: 0, speed: 1.9, intensity: 2.20, idleFloor: 0.95,
  });
  const crystalCell = focalLightMaterial(clock, overload, {
    colorA: 0x16d2ff, colorB: 0x9afcff, colorCore: 0xffffff, mode: 4, speed: 2.2, intensity: 2.30, idleFloor: 0.96,
  });
  const ringMat = focalLightMaterial(clock, overload, {
    colorA: 0x0ed2ff, colorB: 0x7ef8ff, colorCore: 0xffffff, mode: 4, speed: 2.4, intensity: 2.55, idleFloor: 1.0,
  });
  const jewelPip = focalLightMaterial(clock, overload, {
    colorA: 0x2ce8ff, colorB: 0xb0fdff, colorCore: 0xffffff, mode: 3, speed: 1.6, intensity: 1.95, additive: true,
  });
  const magPipMat = focalLightMaterial(clock, overload, {
    colorA: 0x1ad6ff, colorB: 0x9cfcff, colorCore: 0xffffff, mode: 1, segments: 5, speed: 1.6, intensity: 1.95, idleFloor: 0.92,
  });
  const telemMat = recessedDisplayMaterial(clock, overload, 0x48f2ff, 0xffffff, 0);
  const holoOptic = holoReticleMaterial(clock, 0x4ef6ff, 'plasma');
  const opticGlass = coatedOpticGlass(0x0a2c44, 0x4ef6ff, 0.20);

  profile(body, titanium, [[-0.24, -0.056], [-0.20, 0.052], [0.76, 0.044], [0.80, -0.010], [0.42, -0.022], [0.16, -0.084], [-0.19, -0.084]], 0.072, 0, 0, 0, 0.005);
  cncBox(body, titanium, 0.084, 0.046, 0.150, 0, -0.088, -0.210, 0.004);
  cncBox(body, chrome, 0.092, 0.012, 0.160, 0, -0.107, -0.210, 0.0022);

  profile(body, pearl, [[-0.25, 0.026], [-0.15, 0.076], [0.68, 0.068], [0.84, 0.044], [0.80, 0.026], [0.46, 0.042], [-0.16, 0.042]], 0.086, 0, 0, 0, 0.006);
  const lowerHandguard = profile(body, pearl, [[0.18, -0.046], [0.48, -0.036], [0.82, -0.022], [0.86, -0.044], [0.74, -0.074], [0.34, -0.088], [0.14, -0.082]], 0.082, 0, 0, 0, 0.006);
  lowerHandguard.name = 'HandguardLower';

  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.22, -0.016], [-0.16, 0.050], [0.22, 0.050], [0.30, 0.018], [0.24, -0.042], [-0.18, -0.046]], 0.012, s * 0.042, 0, 0, 0.003);
    profile(body, pearl, [[0.34, 0.016], [0.42, 0.052], [0.78, 0.044], [0.82, 0.014], [0.76, -0.018], [0.40, -0.020]], 0.010, s * 0.040, 0, 0, 0.003);
    // Recessed dual ice-cyan structural light seams + silver bevel brow + X-split crystal core.
    addGrooveLightInlay(body, grooveMat, crystalVein, s * 0.0488, [
      [0.19, 0.014],
      [0.02, 0.014],
      [-0.14, 0.008],
      [-0.26, 0.018],
    ], 0.0052);
    cncBox(body, brightSilver, 0.0055, 0.0075, 0.36, s * 0.0472, 0.024, -0.02, 0.0016);
    addGrooveLightInlay(body, grooveMat, crystalVein, s * 0.0496, [
      [0.16, 0.024],
      [-0.20, 0.024],
    ], 0.0036);
    cncBox(body, chrome, 0.006, 0.012, 0.135, s * 0.046, -0.018, 0.05, 0.0018);
    cncBox(body, titanium, 0.006, 0.013, 0.255, s * 0.0435, -0.054, -0.52, 0.0018);
    addGrooveLightInlay(body, grooveMat, crystalVein, s * 0.0468, [
      [-0.39, -0.054],
      [-0.65, -0.054],
    ], 0.0044);
    cncBox(body, grooveMat, 0.008, 0.022, 0.078, s * 0.041, 0.014, -0.320, 0.001);
    const splitSlit = mesh(body, new THREE.PlaneGeometry(0.066, 0.0115), sapphireVent, s * 0.0454, 0.014, -0.320);
    splitSlit.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    splitSlit.renderOrder = 5;

    // 3 Vivid Recessed Intake Louver Bays behind thin bright-silver blades.
    for (let i = 0; i < 3; i++) {
      const vz = -0.44 - i * 0.115;
      cncBox(body, titanium, 0.009, 0.023, 0.084, s * 0.044, 0.016, vz, 0.002);
      cncBox(body, grooveMat, 0.005, 0.016, 0.074, s * 0.0462, 0.016, vz, 0.0008);
      const glowBack = mesh(body, new THREE.PlaneGeometry(0.068, 0.013), sapphireVent, s * 0.0492, 0.016, vz);
      glowBack.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      glowBack.renderOrder = 5;
      for (let b = 0; b < 3; b++) {
        const blade = cncBox(body, brightSilver, 0.0038, 0.016, 0.0044, s * 0.0504, 0.016, vz - 0.020 + b * 0.020, 0.0006);
        blade.rotation.y = s * 0.34;
      }
    }
    addHexBolt(body, chrome, grooveMat, s * 0.0485, 0.036, 0.14, s, 0.0038);
    addHexBolt(body, chrome, grooveMat, s * 0.0485, -0.026, 0.14, s, 0.0038);
    addHexBolt(body, chrome, grooveMat, s * 0.046, 0.034, -0.70, s, 0.0035);
    addHexBolt(body, chrome, grooveMat, s * 0.045, -0.056, -0.68, s, 0.0035);
  }

  addCncRail(body, titanium, chrome, grooveMat, { y: 0.078, zStart: 0.16, zEnd: -0.74, slots: 20, width: 0.044 });
  const receiverControls = addRefinedReceiverControls(body, {
    darkMetal: titanium, titanium: chrome, accentMat: chrome, grooveMat, halfW: 0.046,
  });

  // Flush recessed angled rear telemetry screen.
  const telemHousing = new THREE.Group();
  telemHousing.position.set(-0.036, 0.078, 0.165);
  telemHousing.rotation.set(0.32, -0.26, 0.18);
  cncBox(telemHousing, titanium, 0.034, 0.010, 0.054, 0, 0, 0, 0.002);
  cncBox(telemHousing, chrome, 0.036, 0.004, 0.056, 0, -0.004, 0, 0.001);
  const telemFace = mesh(telemHousing, new THREE.PlaneGeometry(0.026, 0.044), telemMat, 0, 0.0056, 0);
  telemFace.rotation.x = -Math.PI * 0.5;
  telemFace.renderOrder = 5;
  body.add(telemHousing);

  // Twin-Wing Prismatic Optic with chrome clamp frames, coated sapphire glass & emitter jewels.
  const sightY = 0.156, sightZ = -0.05;
  cncBox(body, titanium, 0.056, 0.020, 0.104, 0, 0.096, sightZ, 0.0028);
  cncBox(body, chrome, 0.060, 0.006, 0.072, 0, 0.088, sightZ, 0.0012);
  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.040, -0.010], [0.034, -0.010], [0.020, 0.038], [-0.026, 0.034]], 0.010, s * 0.032, 0.116, sightZ, 0.0024);
    profile(body, chrome, [[-0.032, -0.006], [0.024, -0.006], [0.014, 0.028], [-0.018, 0.026]], 0.005, s * 0.026, 0.116, sightZ, 0.0014);
    addHexBolt(body, chrome, grooveMat, s * 0.0375, 0.116, sightZ + 0.006, s, 0.0028);
    const eSlit = mesh(body, new THREE.PlaneGeometry(0.034, 0.0042), crystalVein, s * 0.023, 0.130, sightZ - 0.002);
    eSlit.rotation.y = s > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    eSlit.rotation.x = 0.52;
    eSlit.renderOrder = 5;
    const pip = mesh(body, new THREE.PlaneGeometry(0.0060, 0.0060), jewelPip, s * 0.028, 0.136, sightZ + 0.028);
    pip.renderOrder = 6;
  }
  const lensPane = mesh(body, new THREE.PlaneGeometry(0.046, 0.042), opticGlass, 0, sightY - 0.010, sightZ - 0.006);
  lensPane.renderOrder = 5;
  const floatingOptic = mesh(body, new THREE.PlaneGeometry(0.088, 0.076), holoOptic, 0, sightY, sightZ - 0.004);
  floatingOptic.renderOrder = 6;

  // Tight precision-mounted twin ice-cyan muzzle accelerator rings.
  const muzzleY = 0.014;
  tube(body, titanium, 0.018, 0.0165, [0, muzzleY, -0.76], [0, muzzleY, -0.94], 16);
  tube(body, brightSilver, 0.024, 0.022, [0, muzzleY, -0.93], [0, muzzleY, -1.062], 16);
  cncBox(body, pearl, 0.028, 0.010, 0.145, 0, muzzleY + 0.022, -0.87, 0.002);
  const barrelVein = mesh(body, new THREE.PlaneGeometry(0.115, 0.0045), crystalVein, 0, muzzleY + 0.0245, -1.00);
  barrelVein.rotation.x = -Math.PI * 0.5;
  barrelVein.rotation.z = Math.PI * 0.5;
  barrelVein.renderOrder = 5;

  const muzzleRings = [];
  for (let i = 0; i < 2; i++) {
    const zPos = -0.968 - i * 0.054;
    const radius = 0.0305 - i * 0.0024;
    tube(body, grooveMat, 0.0245, 0.0245, [0, muzzleY, zPos + 0.008], [0, muzzleY, zPos - 0.008], 16);
    for (const s of [-1, 1]) {
      cncBox(body, brightSilver, 0.009, 0.005, 0.006, s * (radius - 0.003), muzzleY, zPos, 0.001);
    }
    const ringPivot = new THREE.Group();
    ringPivot.position.set(0, muzzleY, zPos);
    const ringCore = mesh(ringPivot, new THREE.TorusGeometry(radius, 0.0031, 10, 28), ringMat);
    ringCore.renderOrder = 5;
    body.add(ringPivot);
    muzzleRings.push(ringPivot);
  }
  animated.push((t) => {
    muzzleRings.forEach((ring, idx) => {
      ring.rotation.z = t * (1.2 + idx * 0.5) * (idx % 2 ? -1 : 1);
      ring.scale.setScalar(1 + 0.022 * Math.sin(t * 3.0 - idx * 1.1) + overload.value * 0.10);
    });
  });

  addRefinedCarbineStock(body, {
    bodyMat: pearl, cheekMat: titanium, metalMat: chrome, accentMat: chrome, rubberMat: rubber, grooveMat, zEnd: 0.532,
  });

  const rightSocket = addRefinedPistolGrip(body, carbon, titanium, chrome, {
    zShift: 0, topY: -0.084, metalMat: chrome, accentMat: chrome,
  });

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.112, -0.21);
  body.add(cell);
  addRefinedHeroMagazine(cell, 'luminous', {
    bodyMat: carbon, ribMat: pearl, trimMat: chrome, rubberMat: titanium,
    glassMat: magGlass, grooveMat, brassMat: chrome, copperMat: chrome, accentMat: chrome,
  }, { pipMat: magPipMat, luminousCoreMat: crystalCell });

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.042, -0.092, -0.56),
    thumbRest: new THREE.Vector3(-0.066, -0.056, -0.60),
    forendWidth: 0.082,
    forendHeight: 0.052,
    shoulderHint: new THREE.Vector3(-0.30, -0.35, 0.16),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.052, -0.144, 0.005),
    palmContact: new THREE.Vector3(-0.038, -0.142, -.017),
    dropOffset: new THREE.Vector3(-0.08, -0.26, 0.045),
    pullTiltZ: -0.36,
  };

  return {
    cell,
    cellRest,
    sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -1.08),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket,
    ...receiverControls,
    flashColors: { inner: 0xf4ffff, outer: 0x24dcff, light: 0x45e8ff },
    animated,
  };
}

// ---------------------------------------------------------------------------
// RIFLE 3: EQ-17 Shadow Stealth Bullpup (Finalized S2 Crimson-Bronze Rail)
// Satin Carbon + Anodized Bronze Structural Hardware + Twin-Rail Accelerator
// Window + Inlaid Bronze Flank Vein + Sculpted PEQ & Stealth Compensator
// ---------------------------------------------------------------------------
function buildRifleShadow(body, clock, animated, overload) {
  const carbon = craftFinish(0x3d4758, 0.30, 0.32, {
    surface: 2, strength: 0.42, bump: 0.44, clearcoat: 0.46, clearcoatRoughness: 0.18,
    reflection: 0.72, edgePop: 0.34, cavity: 0.18, rimTint: 0xff626e,
  });
  const obsidian = craftFinish(0x2d3542, 0.42, 0.52, {
    surface: 0, strength: 0.24, bump: 0.32, reflection: 0.62, edgePop: 0.30, cavity: 0.20, rimTint: 0xff6f7c,
  });
  const titanium = craftFinish(0x6b7a8e, 0.23, 0.80, {
    surface: 1, strength: 0.24, bump: 0.28, reflection: 0.94, edgePop: 0.40, cavity: 0.14, rimTint: 0xff8278,
  });
  const bronze = craftFinish(0xdc6c52, 0.24, 0.78, {
    surface: 1, strength: 0.20, bump: 0.22, reflection: 0.92, edgePop: 0.36, cavity: 0.12,
    warmTint: 0xffb292, thermalTint: 0xff3624, thermalStrength: 0.55, overload,
  });
  const rubber = craftFinish(0x1f252e, 0.80, 0.05, {
    surface: 7, strength: 0.26, bump: 0.48, reflection: 0.20, edgePop: 0.12, cavity: 0.18,
  });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.62, metalness: 0.54 });
  const clearGlass = makeCrystalWindowGlass(0x281016, 0.08);

  const crimsonRail = focalLightMaterial(clock, overload, {
    colorA: 0xff1a34, colorB: 0xff7034, colorCore: 0xfff6e2, mode: 0, speed: 2.2, intensity: 2.30, idleFloor: 0.96,
  });
  const baffleHeat = focalLightMaterial(clock, overload, {
    colorA: 0xf01830, colorB: 0xff6e32, colorCore: 0xfff4de, mode: 2, speed: 2.3, intensity: 2.30, idleFloor: 0.95,
  });
  const slugGlow = focalLightMaterial(clock, overload, {
    colorA: 0xf41e38, colorB: 0xff7038, colorCore: 0xfff4de, mode: 4, speed: 2.0, intensity: 2.15, idleFloor: 0.95,
  });
  const rubyJewel = focalLightMaterial(clock, overload, {
    colorA: 0xff223c, colorB: 0xff7452, colorCore: 0xfff5e4, mode: 3, speed: 1.7, intensity: 1.95, additive: true,
  });
  const magPipMat = focalLightMaterial(clock, overload, {
    colorA: 0xf01c36, colorB: 0xff723c, colorCore: 0xfff4de, mode: 1, segments: 5, speed: 1.6, intensity: 1.90, idleFloor: 0.92,
  });
  const holoStealth = holoReticleMaterial(clock, 0xff3b4a, 'stealth');
  const opticGlass = coatedOpticGlass(0x280c14, 0xff4656, 0.24);

  profile(body, obsidian, [[-0.44, -0.068], [-0.42, 0.052], [0.58, 0.064], [0.68, 0.028], [0.65, -0.052], [0.24, -0.082], [-0.38, -0.092]], 0.076, 0, 0, 0, 0.006);
  profile(body, carbon, [[-0.46, 0.012], [-0.36, 0.070], [0.60, 0.072], [0.70, 0.040], [0.64, -0.008], [-0.34, -0.014]], 0.086, 0, 0, 0, 0.006);

  addRefinedBullpupButtstock(body, { carbon, obsidian, titanium, accentMat: bronze, rubber, grooveMat });
  cncBox(body, titanium, 0.086, 0.044, 0.148, 0, -0.090, 0.240, 0.004);
  cncBox(body, bronze, 0.092, 0.010, 0.156, 0, -0.109, 0.240, 0.002);

  for (const s of [-1, 1]) {
    profile(body, carbon, [[-0.36, -0.040], [-0.26, 0.050], [0.06, 0.050], [0.16, 0.014], [0.06, -0.040], [-0.30, -0.048]], 0.012, s * 0.043, 0, 0, 0.003);
    cncBox(body, grooveMat, 0.0035, 0.0055, 0.86, s * 0.0445, -0.010, -0.08, 0.0006);
    // Bright molten-crimson energy vein embedded inside the anodized bronze flank rail.
    cncBox(body, bronze, 0.0065, 0.0155, 0.46, s * 0.0468, -0.012, -0.05, 0.002);
    addGrooveLightInlay(body, grooveMat, crimsonRail, s * 0.0502, [
      [0.16, -0.012],
      [-0.04, -0.012],
      [-0.27, -0.010],
    ], 0.0052);
    cncBox(body, bronze, 0.0085, 0.023, 0.052, s * 0.0475, -0.012, 0.14, 0.002);
    addHexBolt(body, titanium, grooveMat, s * 0.052, -0.012, 0.14, s, 0.0034);
    addCncPocket(body, titanium, grooveMat, s * 0.0475, 0.018, 0.24, 0.026, 0.13, s, 0);
    addHexBolt(body, titanium, grooveMat, s * 0.0485, 0.040, 0.08, s, 0.0040);
    addHexBolt(body, titanium, grooveMat, s * 0.0485, -0.036, 0.08, s, 0.0040);
    addHexBolt(body, titanium, grooveMat, s * 0.046, 0.042, -0.54, s, 0.0038);

    // Mid-forend Electromagnetic Accelerator Window with twin molten-crimson capacitor rails & bronze stator ribs.
    cncBox(body, bronze, 0.011, 0.034, 0.258, s * 0.044, 0.030, -0.43, 0.0022);
    cncBox(body, grooveMat, 0.007, 0.024, 0.240, s * 0.0468, 0.030, -0.43, 0.0008);
    for (const dy of [-0.0058, 0.0058]) {
      const slit = mesh(body, new THREE.PlaneGeometry(0.228, 0.0062), crimsonRail, s * 0.0504, 0.030 + dy, -0.43);
      slit.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      slit.renderOrder = 5;
    }
    for (let i = 0; i < 4; i++) {
      cncBox(body, bronze, 0.0055, 0.028, 0.010, s * 0.0502, 0.030, -0.34 - i * 0.060, 0.001);
    }
    const win = cncBox(body, clearGlass, 0.0014, 0.024, 0.234, s * 0.0516, 0.030, -0.43, 0.0003);
    win.renderOrder = 6;
  }

  addCncRail(body, obsidian, titanium, grooveMat, { y: 0.078, zStart: 0.20, zEnd: -0.64, slots: 20, width: 0.046 });
  cncBox(body, bronze, 0.058, 0.014, 0.036, 0, 0.081, 0.16, 0.002);

  const receiverControls = addRefinedReceiverControls(body, {
    darkMetal: obsidian, titanium, accentMat: bronze, grooveMat, zShift: -0.11, halfW: 0.045, isBullpup: true,
  });

  addSculptedPeqModule(body, {
    bodyMat: obsidian, metalMat: titanium, accentMat: bronze, grooveMat, emitterMat: rubyJewel,
    x: -0.056, y: 0.028, z: -0.56,
  });

  const sightY = 0.154, sightZ = -0.05;
  addRefinedReflexOptic(body, {
    baseMat: obsidian, hoodMat: carbon, trimMat: titanium, accentMat: bronze,
    grooveMat, glassMat: opticGlass, holoMat: holoStealth, focalPipMat: rubyJewel,
    sightY, sightZ, variant: 'shadow',
  });

  const rightSocket = addRefinedPistolGrip(body, rubber, carbon, titanium, {
    zShift: -0.11, topY: -0.082, metalMat: bronze, accentMat: bronze,
  });
  const foregrip = tube(body, rubber, 0.021, 0.019, [0, -0.058, -0.48], [0, -0.186, -0.465], 16);
  foregrip.name = 'Foregrip';
  cncBox(body, titanium, 0.046, 0.020, 0.068, 0, -0.062, -0.48, 0.0025).name = 'ForegripMount';
  cncBox(body, bronze, 0.048, 0.005, 0.022, 0, -0.072, -0.48, 0.001);

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.115, 0.24);
  body.add(cell);
  addRefinedHeroMagazine(cell, 'shadow', {
    bodyMat: carbon, ribMat: obsidian, trimMat: bronze, rubberMat: rubber,
    glassMat: clearGlass, grooveMat, brassMat: titanium, copperMat: bronze, accentMat: bronze,
  }, { pipMat: magPipMat, luminousCoreMat: slugGlow });

  // Stealth compensator with bright molten-crimson side baffle ports & top bevel collar groove.
  const muzzleY = 0.018;
  tube(body, titanium, 0.022, 0.020, [0, muzzleY, -0.66], [0, muzzleY, -0.80], 16);
  cncBox(body, obsidian, 0.044, 0.046, 0.175, 0, muzzleY, -0.885, 0.0055);
  cncBox(body, bronze, 0.048, 0.010, 0.022, 0, muzzleY + 0.020, -0.812, 0.0018);
  cncBox(body, bronze, 0.048, 0.010, 0.022, 0, muzzleY + 0.020, -0.958, 0.0018);
  cncBox(body, grooveMat, 0.016, 0.004, 0.122, 0, muzzleY + 0.022, -0.885, 0.0006);
  const topMuzzleSlit = mesh(body, new THREE.PlaneGeometry(0.114, 0.0068), baffleHeat, 0, muzzleY + 0.0246, -0.885);
  topMuzzleSlit.rotation.x = -Math.PI * 0.5;
  topMuzzleSlit.rotation.z = Math.PI * 0.5;
  topMuzzleSlit.renderOrder = 5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const pz = -0.835 - i * 0.038;
      cncBox(body, grooveMat, 0.008, 0.019, 0.024, s * 0.022, muzzleY, pz, 0.001);
      const portGlow = mesh(body, new THREE.PlaneGeometry(0.020, 0.011), baffleHeat, s * 0.0259, muzzleY, pz);
      portGlow.rotation.y = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      portGlow.renderOrder = 5;
      cncBox(body, bronze, 0.0055, 0.022, 0.007, s * 0.024, muzzleY, pz + 0.015, 0.001);
    }
  }

  const leftSocket = {
    mode: 'foregrip',
    palmTarget: new THREE.Vector3(-0.020, -0.146, -0.470),
    thumbRest: new THREE.Vector3(-0.026, -0.100, -0.498),
    forendWidth: 0.044,
    forendHeight: 0.125,
    shoulderHint: new THREE.Vector3(-0.28, -0.36, 0.22),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.052, -0.145, 0.008),
    palmContact: new THREE.Vector3(-0.038, -0.142, -.006),
    dropOffset: new THREE.Vector3(-0.09, -0.25, 0.05),
    pullTiltZ: -0.34,
  };

  return {
    cell,
    cellRest,
    sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -0.985),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket,
    ...receiverControls,
    flashColors: { inner: 0xffecd0, outer: 0xff2838, light: 0xff5a48 },
    animated,
  };
}

// ---------------------------------------------------------------------------
// SNIPER 1: Precision Twin-Rail Electromagnetic Sniper (Tungsten Titanium + Copper Induction Coils + Multi-Tier Tactical Optic)
// ---------------------------------------------------------------------------
function buildSniperTactical(body, clock, animated) {
  const tungsten = studioFinish(0x4b5862, 0.32, 0.78, { surface: 1, strength: 0.28, reflection: 0.80, rimTint: 0x8ee2ff });
  const charcoal = studioFinish(0x232a30, 0.52, 0.44, { surface: 0, strength: 0.26, reflection: 0.46 });
  const darkMetal = studioFinish(0x181e24, 0.58, 0.50, { surface: 0, strength: 0.22, reflection: 0.42 });
  const copper = studioFinish(0xc87b44, 0.28, 0.84, { surface: 1, strength: 0.20, reflection: 0.84, warmTint: 0xffd09e });
  const rubber = studioFinish(0x14181c, 0.84, 0.04, { surface: 0, strength: 0.30, reflection: 0.18 });
  const blueCore = glowCoreMaterial(clock, 0xe8ffff, 0x38d2ff, 2.4, 1.65);
  const blueAura = glowAuraMaterial(clock, 0x35ccff, 0.42, 2.4);
  const zeroScreen = holoPanelMaterial(clock, 0x52ecff, 2);

  // Heavy precision receiver & stock.
  profile(body, charcoal, [[-0.56, -0.078], [-0.52, 0.036], [-0.26, 0.048], [0.46, 0.062], [0.52, 0.015], [0.44, -0.088], [-0.20, -0.092], [-0.34, -0.046], [-0.52, -0.102]], 0.124, 0, 0, 0, 0.009);
  for (const s of [-1, 1]) {
    profile(body, tungsten, [[-0.24, -0.016], [-0.18, 0.056], [0.40, 0.056], [0.45, 0.018], [0.38, -0.032], [-0.18, -0.034]], 0.022, s * 0.064, 0, 0, 0.005);
  }
  // Bolt handle on right receiver + cheek rest pad.
  tube(body, tungsten, 0.009, 0.008, [0.068, 0.018, 0.02], [0.125, -0.010, 0.05], 10);
  mesh(body, new THREE.SphereGeometry(0.017, 12, 10), darkMetal, 0.128, -0.012, 0.052);
  profile(body, rubber, [[-0.50, 0.032], [-0.30, 0.042], [-0.28, 0.064], [-0.48, 0.056]], 0.106, 0, 0, 0, 0.006);
  const rightSocket = addPistolGripAndTrigger(body, rubber, darkMetal, tungsten, { zShift: 0, topY: -0.086 });

  // SPLIT TWIN-RAIL ELECTROMAGNETIC BARREL with exposed copper induction coils & ice-blue energy core!
  const muzzleY = 0.022;
  // Upper & lower split accelerator rails.
  box(body, tungsten, 0.072, 0.032, 0.96, 0, muzzleY + 0.038, -0.94, 0.005);
  box(body, tungsten, 0.072, 0.032, 0.96, 0, muzzleY - 0.038, -0.94, 0.005);
  const forend = box(body, charcoal, 0.104, 0.048, 0.38, 0, muzzleY - 0.056, -0.64, 0.006);
  forend.name = 'HandguardForend';
  // Central glowing rail guide + 8 copper induction coils!
  addGlowTube(body, [0, muzzleY, -0.46], [0, muzzleY, -1.40], 0.012, 0.028, blueCore, blueAura, 14);
  for (let i = 0; i < 8; i++) {
    const z = -0.54 - i * 0.102;
    const coil = mesh(body, new THREE.TorusGeometry(0.024, 0.0075, 8, 18), copper, 0, muzzleY, z);
    coil.rotation.y = 0.16;
  }
  // Angular heavy twin-port electromagnetic muzzle brake.
  box(body, darkMetal, 0.084, 0.042, 0.14, 0, muzzleY + 0.038, -1.46, 0.004);
  box(body, darkMetal, 0.084, 0.042, 0.14, 0, muzzleY - 0.038, -1.46, 0.004);
  box(body, tungsten, 0.056, 0.096, 0.032, 0, muzzleY, -1.40, 0.003);

  // Multi-tier precision tactical scope (turrets, rangefinder pod, zeroing screen, emerald-cyan lens!).
  const sightY = 0.212;
  box(body, darkMetal, 0.068, 0.016, 0.56, 0, 0.072, -0.18, 0.003);
  for (const zAt of [0.08, -0.22]) {
    box(body, darkMetal, 0.074, 0.056, 0.056, 0, 0.118, zAt, 0.005);
    const ring = mesh(body, new THREE.TorusGeometry(0.046, 0.009, 8, 24), tungsten, 0, sightY, zAt);
    ring.renderOrder = 1;
  }
  // Digital zeroing display on left side of optic mount!
  box(body, darkMetal, 0.012, 0.028, 0.072, -0.040, 0.122, -0.07, 0.002);
  const zDisp = mesh(body, new THREE.PlaneGeometry(0.060, 0.020), zeroScreen, -0.047, 0.122, -0.07);
  zDisp.rotation.y = -Math.PI / 2;
  zDisp.renderOrder = 5;

  // Stepped optical scope tube.
  tube(body, charcoal, 0.054, 0.046, [0, sightY, 0.23], [0, sightY, 0.09], 24);
  tube(body, darkMetal, 0.042, 0.042, [0, sightY, 0.09], [0, sightY, -0.32], 24);
  tube(body, charcoal, 0.042, 0.068, [0, sightY, -0.32], [0, sightY, -0.44], 24);
  tube(body, tungsten, 0.070, 0.068, [0, sightY, -0.44], [0, sightY, -0.56], 24);
  // Machined elevation & windage turrets.
  tube(body, darkMetal, 0.026, 0.024, [0, sightY + 0.036, -0.08], [0, sightY + 0.082, -0.08], 16);
  tube(body, darkMetal, 0.022, 0.020, [-0.038, sightY, -0.08], [-0.076, sightY, -0.08], 16);
  // Side-mounted laser rangefinder pod.
  box(body, tungsten, 0.044, 0.046, 0.138, -0.068, sightY + 0.012, -0.34, 0.006);
  mesh(body, new THREE.CircleGeometry(0.014, 16), makeLensGlass(0x280c12, 0xff3b52), -0.068, sightY + 0.012, -0.412);
  // Multi-coated emerald-cyan eyepiece & objective lenses.
  const lensMat = makeLensGlass(0x0b353e, 0x45f0e2);
  mesh(body, new THREE.CircleGeometry(0.046, 32), lensMat, 0, sightY, 0.232).renderOrder = 3;
  mesh(body, new THREE.CircleGeometry(0.060, 32), lensMat, 0, sightY, -0.562).renderOrder = 3;

  // Heavy box magazine cell.
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.102, -0.22);
  body.add(cell);
  profile(cell, charcoal, [[-0.082, 0.018], [0.084, 0.022], [0.080, -0.135], [0.060, -0.165], [-0.060, -0.160], [-0.082, -0.125]], 0.104, 0, 0, 0, 0.006);
  box(cell, tungsten, 0.112, 0.022, 0.145, 0, -0.155, 0, 0.004);

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.036, -0.058, -0.64),
    thumbRest: new THREE.Vector3(-0.056, -0.020, -0.68),
    forendWidth: 0.104,
    forendHeight: 0.048,
    shoulderHint: new THREE.Vector3(-0.30, -0.32, 0.12),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.060, -0.105, 0.005),
    palmContact: new THREE.Vector3(-0.052, -0.105, -.016),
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
// SNIPER 2: Celestial Pulse Luminous Energy Sniper (Pearl White Split Cowling + 3 Floating Magnetic Rings + Twin-Wing Floating Holo Prism)
// ---------------------------------------------------------------------------
function buildSniperLuminous(body, clock, animated) {
  const pearl = studioFinish(0xe6eef4, 0.20, 0.16, { surface: 0, strength: 0.08, clearcoat: 0.92, reflection: 0.76, rimTint: 0x5ef2ff });
  const cobalt = studioFinish(0x3a6486, 0.26, 0.72, { surface: 1, strength: 0.18, reflection: 0.84, rimTint: 0x70f4ff });
  const gold = studioFinish(0xd6a656, 0.24, 0.86, { surface: 1, strength: 0.14, reflection: 0.86, warmTint: 0xffe4aa });
  const skeleton = studioFinish(0x1f2834, 0.42, 0.62, { surface: 1, strength: 0.22, reflection: 0.62 });
  const beamCore = glowCoreMaterial(clock, 0xf6ffff, 0x45c8ff, 3.8, 2.0);
  const beamAura = glowAuraMaterial(clock, 0x7874ff, 0.52, 3.8);
  const cyanCore = glowCoreMaterial(clock, 0xefffff, 0x2ce8ff, 3.2, 1.9);
  const cyanAura = glowAuraMaterial(clock, 0x2ae4ff, 0.46, 3.2);
  const plasmaMat = plasmaChamberMaterial(clock, 0xf4ffff, 0x5c7eff, 4.2);
  const holoSniper = holoReticleMaterial(clock, 0x52f6ff, 'sniper');

  // Sculpted aerodynamic split pearl-white body.
  profile(body, skeleton, [[-0.54, -0.072], [-0.48, 0.044], [0.48, 0.060], [0.54, -0.020], [0.42, -0.088], [-0.22, -0.092], [-0.50, -0.096]], 0.104, 0, 0, 0, 0.008);
  profile(body, pearl, [[-0.54, 0.004], [-0.44, 0.062], [0.44, 0.074], [0.52, 0.036], [0.42, -0.056], [-0.22, -0.066], [-0.48, -0.062]], 0.136, 0, 0, 0, 0.009);
  for (const s of [-1, 1]) {
    // Sleek gold accent collar & glowing side cooling gills!
    profile(body, gold, [[-0.30, -0.056], [-0.26, 0.054], [-0.23, 0.054], [-0.27, -0.056]], 0.008, s * 0.069, 0, 0, 0.002);
    for (let i = 0; i < 3; i++) {
      box(body, cyanCore, 0.005, 0.026, 0.009, s * 0.070, -0.014, 0.03 - i * 0.024, 0.001).rotation.x = 0.42;
    }
  }
  // Internal rear reactor window glowing cyan.
  addGlowTube(body, [0, 0.012, -0.10], [0, 0.012, -0.44], 0.020, 0.044, cyanCore, cyanAura, 16);

  // Elongated OPEN-CHANNEL SPLIT BARREL housing hovering cyan-violet plasma beam + 3 FLOATING MAGNETIC RINGS!
  const muzzleY = 0.020;
  // Upper and lower sculpted pearl-white split rails with wide open center slot.
  profile(body, pearl, [[0.42, 0.044], [1.46, 0.040], [1.50, 0.064], [1.42, 0.076], [0.46, 0.078]], 0.098, 0, muzzleY, 0, 0.006);
  const lowerRail = profile(body, pearl, [[0.42, -0.046], [1.46, -0.040], [1.50, -0.062], [1.40, -0.076], [0.44, -0.082]], 0.104, 0, muzzleY, 0, 0.006);
  lowerRail.name = 'HandguardLowerRail';
  // Central crackling plasma beam core!
  addGlowTube(body, [0, muzzleY, -0.46], [0, muzzleY, -1.48], 0.011, 0.034, beamCore, beamAura, 16);
  const beamPlasma = mesh(body, new THREE.CylinderGeometry(0.024, 0.020, 1.02, 18, 1, true), plasmaMat, 0, muzzleY, -0.97);
  beamPlasma.rotation.x = Math.PI / 2;
  beamPlasma.renderOrder = 5;

  // Three suspended glowing magnetic stabilization rings inside the open barrel channel!
  const magRings = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    g.position.set(0, muzzleY, -0.78 - i * 0.24);
    mesh(g, new THREE.TorusGeometry(0.044, 0.0055, 8, 28), cobalt);
    mesh(g, new THREE.TorusGeometry(0.037, 0.0038, 8, 28), cyanCore);
    const a = mesh(g, new THREE.TorusGeometry(0.039, 0.012, 8, 28), cyanAura);
    a.renderOrder = 5;
    body.add(g);
    magRings.push(g);
  }
  animated.push((t) => {
    magRings.forEach((ring, idx) => {
      ring.rotation.z = t * (1.5 + idx * 0.45) * (idx % 2 ? -1 : 1);
      ring.position.y = muzzleY + Math.sin(t * 2.8 + idx * 1.4) * 0.0025;
    });
    beamPlasma.rotation.y = -t * 2.1;
  });

  // TWIN-WINGED FLOATING HOLOGRAPHIC PRISM OPTIC (futuristic open sight, zero clumsy cylinder!).
  const sightY = 0.192, sightZ = -0.10;
  box(body, skeleton, 0.074, 0.026, 0.24, 0, 0.098, sightZ, 0.005);
  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.10, -0.026], [0.16, -0.018], [0.22, 0.038], [0.06, 0.052], [-0.14, 0.028]], 0.018, s * 0.046, sightY - 0.026, sightZ, 0.005);
    addGlowTube(body, [s * 0.040, sightY - 0.028, sightZ + 0.08], [s * 0.040, sightY + 0.012, sightZ - 0.14], 0.0022, 0.006, cyanCore, cyanAura);
  }
  // Projected translucent cyan holographic lenses & hovering rear prism wing!
  const holoBack = mesh(body, new THREE.PlaneGeometry(0.098, 0.086), holoSniper, 0, sightY, sightZ + 0.075);
  holoBack.renderOrder = 6;
  const holoFront = mesh(body, new THREE.PlaneGeometry(0.115, 0.086), holoSniper, 0, sightY, sightZ - 0.115);
  holoFront.renderOrder = 6;

  // Pistol grip & detachable energy capacitor magazine.
  const rightSocket = addPistolGripAndTrigger(body, skeleton, skeleton, gold, { zShift: 0, topY: -0.084 });
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.106, -0.22);
  body.add(cell);
  profile(cell, skeleton, [[-0.080, 0.018], [0.082, 0.022], [0.078, -0.130], [0.058, -0.158], [-0.058, -0.154], [-0.080, -0.122]], 0.102, 0, 0, 0, 0.006);
  for (const s of [-1, 1]) addGlowTube(cell, [s * 0.054, -0.035, -0.02], [s * 0.054, -0.125, -0.02], 0.003, 0.008, cyanCore, cyanAura);

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.036, -0.060, -0.62),
    thumbRest: new THREE.Vector3(-0.056, -0.026, -0.66),
    forendWidth: 0.104,
    forendHeight: 0.042,
    shoulderHint: new THREE.Vector3(-0.30, -0.32, 0.12),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.060, -0.102, 0.005),
    palmContact: new THREE.Vector3(-0.051, -0.102, -.016),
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
// SNIPER 3: Phantom Obsidian Anti-Materiel Cyber Sniper (Stealth Carbon + Magenta-Crimson Thermal Vents + Prism Scope + Side Holo)
// ---------------------------------------------------------------------------
function buildSniperShadow(body, clock, animated) {
  const carbon = studioFinish(0x1e222a, 0.34, 0.36, { surface: 2, strength: 0.50, clearcoat: 0.34, reflection: 0.60, rimTint: 0xff4c92 });
  const obsidian = studioFinish(0x13161c, 0.54, 0.46, { surface: 0, strength: 0.24, reflection: 0.44 });
  const titanium = studioFinish(0x3a404a, 0.30, 0.80, { surface: 1, strength: 0.24, reflection: 0.78, rimTint: 0xff5ca0 });
  const magCore = glowCoreMaterial(clock, 0xffd6ec, 0xff2674, 3.0, 1.95);
  const magAura = glowAuraMaterial(clock, 0xff2876, 0.52, 3.0);
  const amberCore = glowCoreMaterial(clock, 0xfff0c0, 0xff8222, 2.6, 1.75);
  const amberAura = glowAuraMaterial(clock, 0xff7b1c, 0.44, 2.6);
  const plasmaMag = plasmaChamberMaterial(clock, 0xffe4f0, 0xff2470, 3.4);
  const sideHolo = holoPanelMaterial(clock, 0xff4d7a, 2);

  // Ultra-sleek faceted stealth carbon body & rear stock.
  profile(body, obsidian, [[-0.58, -0.076], [-0.54, 0.044], [0.56, 0.064], [0.60, -0.026], [0.46, -0.090], [-0.22, -0.094], [-0.54, -0.102]], 0.122, 0, 0, 0, 0.008);
  profile(body, carbon, [[-0.56, -0.008], [-0.46, 0.068], [0.56, 0.072], [0.62, 0.022], [0.48, -0.046], [-0.48, -0.056]], 0.140, 0, 0, 0, 0.007);

  // Glowing magenta-crimson & molten-amber rear thermal core vents visible through sculpted cutouts!
  for (const s of [-1, 1]) {
    box(body, obsidian, 0.020, 0.042, 0.32, s * 0.066, 0.012, 0.22, 0.003);
    addGlowTube(body, [s * 0.071, 0.012, 0.07], [s * 0.071, 0.012, 0.35], 0.009, 0.024, magCore, magAura);
    addGlowTube(body, [s * 0.071, 0.004, 0.26], [s * 0.071, 0.004, 0.37], 0.006, 0.016, amberCore, amberAura);
    for (let i = 0; i < 3; i++) {
      box(body, carbon, 0.016, 0.050, 0.022, s * 0.074, 0.012, 0.12 + i * 0.09, 0.002);
    }
    // Exposed mid-receiver segmented capacitor cells pulsing crimson!
    for (let i = 0; i < 4; i++) {
      const z = -0.04 - i * 0.062;
      const cap = mesh(body, new THREE.CylinderGeometry(0.018, 0.018, 0.046, 12), titanium, s * 0.068, 0.016, z);
      cap.rotation.x = Math.PI / 2;
      addGlowTube(body, [s * 0.078, 0.016, z - 0.016], [s * 0.078, 0.016, z + 0.016], 0.0045, 0.011, magCore, magAura);
    }
  }

  // Ultra-long faceted carbon integral-suppressed electromagnetic barrel + ergonomic lower forend grip!
  const muzzleY = 0.020;
  const barrelShroud = profile(body, carbon, [[0.54, 0.062], [1.48, 0.046], [1.54, 0.018], [1.50, -0.042], [0.54, -0.068]], 0.114, 0, muzzleY, 0, 0.007);
  barrelShroud.name = 'HandguardShroud';
  const forendGrip = box(body, obsidian, 0.108, 0.036, 0.34, 0, muzzleY - 0.060, -0.66, 0.005);
  forendGrip.name = 'HandguardForend';
  addGlowTube(body, [0, muzzleY, -0.58], [0, muzzleY, -1.44], 0.012, 0.030, magCore, magAura);
  const innerBar = mesh(body, new THREE.CylinderGeometry(0.022, 0.018, 0.84, 14, 1, true), plasmaMag, 0, muzzleY, -1.02);
  innerBar.rotation.x = Math.PI / 2;
  innerBar.renderOrder = 4;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      box(body, obsidian, 0.012, 0.024, 0.078, s * 0.058, muzzleY + 0.014, -0.66 - i * 0.125, 0.002);
      addGlowTube(body, [s * 0.060, muzzleY + 0.014, -0.63 - i * 0.125], [s * 0.060, muzzleY + 0.014, -0.69 - i * 0.125], 0.0032, 0.0085, magCore, magAura);
    }
  }

  // Left-flank floating holographic range/charge data display (directly visible in FPS view!).
  const holoFlank = mesh(body, new THREE.PlaneGeometry(0.115, 0.068), sideHolo, -0.105, 0.042, -0.34);
  holoFlank.rotation.set(0.06, -0.34, 0.04);
  holoFlank.renderOrder = 6;

  // Angular digital night-vision prism scope with glowing magenta-crimson eyepiece rim!
  const sightY = 0.204;
  box(body, obsidian, 0.066, 0.018, 0.56, 0, 0.076, -0.18, 0.003);
  for (const zAt of [0.06, -0.22]) box(body, titanium, 0.070, 0.058, 0.056, 0, 0.118, zAt, 0.004);
  // Angular faceted prism housing (distinct from round tube!).
  box(body, carbon, 0.092, 0.088, 0.24, 0, sightY, -0.34, 0.012);
  tube(body, obsidian, 0.046, 0.044, [0, sightY, 0.19], [0, sightY, -0.24], 20);
  tube(body, titanium, 0.024, 0.022, [0, sightY + 0.036, -0.08], [0, sightY + 0.076, -0.08], 14);
  // Glowing magenta-crimson ring around eyepiece!
  const eyeRing = mesh(body, new THREE.TorusGeometry(0.048, 0.0042, 8, 28), magCore, 0, sightY, 0.192);
  eyeRing.renderOrder = 4;
  mesh(body, new THREE.TorusGeometry(0.048, 0.011, 8, 28), magAura, 0, sightY, 0.192).renderOrder = 5;
  const lensMat = makeLensGlass(0x280d22, 0xff428a);
  mesh(body, new THREE.CircleGeometry(0.044, 28), lensMat, 0, sightY, 0.194).renderOrder = 3;
  mesh(body, new THREE.CircleGeometry(0.044, 28), lensMat, 0, sightY, -0.464).renderOrder = 3;

  // Pistol grip & detachable stealth magazine.
  const rightSocket = addPistolGripAndTrigger(body, obsidian, carbon, titanium, { zShift: 0, topY: -0.084 });
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.104, -0.22);
  body.add(cell);
  profile(cell, carbon, [[-0.082, 0.018], [0.082, 0.022], [0.078, -0.132], [0.056, -0.162], [-0.056, -0.158], [-0.082, -0.124]], 0.102, 0, 0, 0, 0.006);
  for (const s of [-1, 1]) addGlowTube(cell, [s * 0.054, -0.036, 0], [s * 0.054, -0.130, 0], 0.0028, 0.0075, magCore, magAura);

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.038, -0.058, -0.66),
    thumbRest: new THREE.Vector3(-0.058, -0.022, -0.70),
    forendWidth: 0.108,
    forendHeight: 0.044,
    shoulderHint: new THREE.Vector3(-0.30, -0.32, 0.12),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.060, -0.105, 0.005),
    palmContact: new THREE.Vector3(-0.051, -0.105, -.016),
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
    flashColors: { inner: 0xffe4f4, outer: 0xff2470, light: 0xff4c92 },
    animated,
  };
}

function applyLuminousEnhancements(body, kind, skinKey, clock, animated) {
  const pal = SKIN_LUMINOUS_PALETTES[skinKey] || SKIN_LUMINOUS_PALETTES.luminous;
  const overload = { value: 0 };
  const glowEnabled = { value: 1 };
  const isSniper = kind === 'sniper';
  const isShadow = skinKey === 'shadow';

  // PASS 1: Upgrade opaque armor & metal surfaces with the multi-layer luminous shader.
  const matCache = new Map();
  body.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const srcMat = obj.material;
    if (srcMat.isMeshStandardMaterial || srcMat.isMeshPhysicalMaterial) {
      if (!matCache.has(srcMat)) {
        const hsl = { h: 0, s: 0, l: 0 };
        srcMat.color.getHSL(hsl);
        const isDark = isShadow || hsl.l < 0.16;
        matCache.set(
          srcMat,
          luminousArmorFinish(srcMat.color, srcMat.roughness, srcMat.metalness, {
            skin: skinKey,
            clock,
            overload,
            enabled: glowEnabled,
            waveBoost: isDark ? 0.85 : 1.28,
          }),
        );
      }
      obj.material = matCache.get(srcMat);
    }
  });
  for (const oldMat of matCache.keys()) oldMat.dispose();

  // PASS 2: Precision mechanical layering + flowing photonic light-guide channels.
  const chamferPlateMat = luminousArmorFinish(
    isShadow ? 0x161922 : skinKey === 'tactical' ? 0xdbe5ea : 0xebf2fa,
    isShadow ? 0.34 : 0.18,
    isShadow ? 0.52 : 0.42,
    { skin: skinKey, clock, overload, enabled: glowEnabled, waveBoost: isShadow ? 0.85 : 1.48 },
  );
  const darkSeamMat = new THREE.MeshStandardMaterial({ color: 0x10151d, roughness: 0.56, metalness: 0.62 });
  const rivetMat = luminousArmorFinish(pal.trimHex, 0.22, 0.92, {
    skin: skinKey,
    clock,
    overload,
    enabled: glowEnabled,
    waveBoost: 0.9,
  });
  const tickEnamelMat = new THREE.MeshBasicMaterial({ color: pal.guideB });
  const guideMat = flowingLightGuideMaterial(clock, overload, skinKey);
  const fluxMat = fluxRingMaterial(clock, overload, skinKey);

  const rivetGeo = new THREE.CylinderGeometry(0.0048, 0.0056, 0.0055, 6);
  const rivetPinGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.0068, 6);

  const detailGroup = new THREE.Group();
  detailGroup.name = 'LuminousPrecisionDetails';
  body.add(detailGroup);

  const addHexRivet = (x, y, z, sideSign) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.z = sideSign * Math.PI * 0.5;
    g.add(new THREE.Mesh(rivetGeo, rivetMat));
    g.add(new THREE.Mesh(rivetPinGeo, darkSeamMat));
    detailGroup.add(g);
  };

  const flankX = isSniper ? 0.072 : 0.076;
  for (const s of [-1, 1]) {
    // 2A. Chamfered shoulder shroud & forward barrel winglets.
    const platePts = isSniper
      ? [[-0.28, 0.014], [-0.20, 0.068], [0.28, 0.070], [0.38, 0.036], [0.32, 0.004], [-0.22, -0.004]]
      : [[-0.22, 0.016], [-0.14, 0.068], [0.26, 0.068], [0.34, 0.034], [0.28, 0.006], [-0.16, 0.004]];
    const shroud = new THREE.Mesh(plateGeometry(platePts, 0.012, 0.0038, 2), chamferPlateMat);
    shroud.rotation.y = Math.PI / 2;
    shroud.position.set(s * (flankX + 0.004), 0.002, 0);
    detailGroup.add(shroud);

    const wingPts = isSniper
      ? [[0.52, 0.042], [1.14, 0.036], [1.26, 0.012], [1.18, -0.008], [0.56, 0.008]]
      : [[0.42, 0.044], [0.76, 0.038], [0.84, 0.014], [0.78, -0.006], [0.44, 0.010]];
    const wing = new THREE.Mesh(plateGeometry(wingPts, 0.010, 0.003, 2), chamferPlateMat);
    wing.rotation.y = Math.PI / 2;
    wing.position.set(s * (isSniper ? 0.062 : 0.070), 0.022, 0);
    detailGroup.add(wing);

    // 2B. Precision angled cooling louvers with recessed glowing thermal strip.
    const louverCount = isSniper ? 7 : 5;
    const louverStartZ = isSniper ? -0.58 : -0.44;
    const louverStep = isSniper ? -0.078 : -0.058;
    const bayLen = louverCount * Math.abs(louverStep) + 0.03;
    const bayCenterZ = louverStartZ + (louverCount - 1) * louverStep * 0.5;
    box(detailGroup, darkSeamMat, 0.007, 0.028, bayLen, s * (isSniper ? 0.060 : 0.070), -0.018, bayCenterZ, 0.0015);
    addRibbonChannel(
      detailGroup,
      guideMat,
      s * (isSniper ? 0.0642 : 0.0742),
      [[bayCenterZ + bayLen * 0.48, -0.018], [bayCenterZ - bayLen * 0.48, -0.018]],
      0.019,
    );
    for (let i = 0; i < louverCount; i++) {
      const z = louverStartZ + i * louverStep;
      box(detailGroup, rivetMat, 0.011, 0.025, 0.013, s * (isSniper ? 0.067 : 0.077), -0.018, z, 0.0018).rotation.x = 0.56;
    }

    // 2C. Countersunk precision hex rivets.
    const rivetCoords = isSniper
      ? [[0.056, 0.16], [0.056, -0.06], [0.056, -0.26], [-0.036, 0.24], [-0.036, -0.18], [0.052, -0.56], [0.048, -1.10]]
      : [[0.058, 0.14], [0.058, -0.06], [0.058, -0.24], [-0.032, 0.14], [-0.032, -0.22], [0.052, -0.44], [0.048, -0.72]];
    for (const [ry, rz] of rivetCoords) {
      addHexRivet(s * (rz < -0.40 ? (isSniper ? 0.067 : 0.074) : flankX + 0.010), ry, rz, s);
    }

    // 2D. Recessed photonic particle light-guide channels.
    const mainTrack = isSniper
      ? [[0.42, -0.006], [0.18, 0.010], [-0.14, 0.016], [-0.40, 0.022], [-0.72, 0.032], [-1.28, 0.026]]
      : [[0.24, 0.002], [0.04, 0.016], [-0.22, 0.022], [-0.46, 0.026], [-0.78, 0.020]];
    addRibbonChannel(detailGroup, darkSeamMat, s * (flankX + 0.0112), mainTrack, 0.013);
    addRibbonChannel(detailGroup, guideMat, s * (flankX + 0.0124), mainTrack, 0.009);

    const subTrack = isSniper
      ? [[-0.50, -0.024], [-0.88, -0.022], [-1.34, -0.016]]
      : [[-0.36, -0.026], [-0.60, -0.024], [-0.82, -0.016]];
    addRibbonChannel(detailGroup, guideMat, s * (isSniper ? 0.069 : 0.078), subTrack, 0.0065);
  }

  // 2E. Top Picatinny rail engraved calibration scale ticks.
  const railStartZ = isSniper ? 0.24 : 0.18;
  const railCount = isSniper ? 18 : 14;
  const railY = isSniper ? 0.082 : 0.094;
  for (let i = 0; i < railCount; i++) {
    const z = railStartZ - i * 0.048;
    box(detailGroup, rivetMat, 0.054, 0.006, 0.014, 0, railY, z, 0.0012);
    if (i % 3 === 0) {
      box(detailGroup, tickEnamelMat, 0.022, 0.0022, 0.004, 0, railY + 0.004, z, 0.0004);
      for (const s of [-1, 1]) {
        box(detailGroup, tickEnamelMat, 0.003, 0.005, 0.004, s * 0.029, railY, z, 0.0004);
      }
    }
  }

  // 2F. Floating chromatic flux rings + micro photonic motes along barrel channel.
  const fluxRings = [];
  const ringZList = isSniper ? [-0.66, -1.02, -1.36] : [-0.56, -0.84];
  const ringY = isSniper ? 0.020 : 0.018;
  for (let i = 0; i < ringZList.length; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(0, ringY, ringZList[i]);
    const r = (isSniper ? 0.066 : 0.058) - i * 0.006;
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0028, 8, 36), fluxMat);
    ringMesh.renderOrder = 6;
    pivot.add(ringMesh);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      box(pivot, rivetMat, 0.005, 0.012, 0.005, Math.cos(a) * (r + 0.005), Math.sin(a) * (r + 0.005), 0, 0.001).rotation.z = a;
    }
    detailGroup.add(pivot);
    fluxRings.push(pivot);
  }

  const moteCount = 14;
  const motePos = new Float32Array(moteCount * 3);
  const moteMeta = Array.from({ length: moteCount }, (_, i) => ({
    zBase: (isSniper ? -0.52 : -0.34) - (i / moteCount) * (isSniper ? 0.96 : 0.64),
    radius: (isSniper ? 0.088 : 0.082) + (i % 3) * 0.012,
    speed: 1.1 + (i % 4) * 0.35,
    phase: i * 1.37,
  }));
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3).setUsage(THREE.DynamicDrawUsage));
  const moteMat = new THREE.PointsMaterial({
    color: pal.guideCore,
    size: 0.014,
    transparent: true,
    opacity: 0.80,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.renderOrder = 7;
  detailGroup.add(motes);

  let lastT = null;
  animated.push((t) => {
    const dt = lastT === null ? 0 : Math.min(0.05, Math.max(0, t >= lastT ? t - lastT : (60 - lastT) + t));
    lastT = t;
    if (overload.value > 0 && dt > 0) {
      overload.value = Math.max(0, overload.value - dt * 1.15);
    }
    // Mirror viewmodel.js `artGlow` toggle seamlessly onto luminous armor & motes.
    const enabledVal = guideMat.uniforms.enabled?.value ?? 1;
    glowEnabled.value = enabledVal;
    motes.visible = enabledVal >= 0.5;
    const ov = overload.value;

    fluxRings.forEach((ring, idx) => {
      ring.rotation.z = t * (1.1 + idx * 0.45) * (idx % 2 ? -1 : 1);
      ring.scale.setScalar(1 + 0.045 * Math.sin(t * 3.2 - idx * 1.1) + ov * 0.16);
    });
    if (motes.visible) {
      for (let i = 0; i < moteCount; i++) {
        const m = moteMeta[i];
        const ang = t * m.speed + m.phase;
        const r = m.radius * (1 + ov * 0.25);
        motePos[i * 3 + 0] = Math.cos(ang) * r;
        motePos[i * 3 + 1] = ringY + Math.sin(ang) * r * 0.72;
        motePos[i * 3 + 2] = m.zBase + Math.sin(t * 1.4 + m.phase) * 0.04;
      }
      moteGeo.attributes.position.needsUpdate = true;
      moteMat.opacity = Math.min(1, 0.68 + ov * 0.32);
    }
  });

  return {
    overload,
    triggerOverload: (strength = 1) => {
      overload.value = Math.min(1, Math.max(overload.value, strength));
    },
    dispose: () => disposeObject3D(body),
  };
}

export function buildWeaponModel(kind, style, clock) {
  const body = new THREE.Group();
  body.name = kind === 'sniper' ? `NT-90 (${style})` : `EQ-17 (${style})`;
  const animated = [];
  if (kind === 'sniper') {
    let spec;
    if (style === 'luminous') spec = buildSniperLuminous(body, clock, animated);
    else if (style === 'shadow') spec = buildSniperShadow(body, clock, animated);
    else spec = buildSniperTactical(body, clock, animated);
    spec.cell.name = 'Reload cell';
    const enhanced = applyLuminousEnhancements(body, kind, style, clock, animated);
    return { body, ...spec, ...enhanced };
  }

  const overload = { value: 0 };
  let spec;
  if (style === 'luminous') spec = buildRifleLuminous(body, clock, animated, overload);
  else if (style === 'shadow') spec = buildRifleShadow(body, clock, animated, overload);
  else spec = buildRifleTactical(body, clock, animated, overload);
  spec.cell.name = 'Reload cell';
  spec.cell.position.copy(spec.cellRest);

  let lastT = null;
  animated.push((t) => {
    const dt = lastT === null ? 0 : Math.min(0.05, Math.max(0, t >= lastT ? t - lastT : (60 - lastT) + t));
    lastT = t;
    if (overload.value > 0 && dt > 0) {
      overload.value = Math.max(0, overload.value - dt * 1.45);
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
