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

function addPistolGripAndTrigger(body, gripMat, guardMat, triggerMat, { zShift = 0, topY = -0.084 } = {}) {
  // profile() maps p0 -> -Z, p1 -> Y, depth -> X.
  const p = (z, y) => [-(z + zShift), y];
  const grip = profile(body, gripMat, [
    p(0.162, topY),
    p(0.102, topY - 0.002),
    p(0.096, -0.165),
    p(0.130, -0.278),
    p(0.186, -0.268),
    p(0.158, -0.160),
  ], 0.042, 0, 0, 0, 0.006);
  grip.name = 'PistolGrip';

  // Sculpted trigger guard enclosing the trigger well cleanly below the lower receiver.
  const guard = profile(body, guardMat, [
    p(0.102, -0.154),
    p(0.026, -0.154),
    p(0.016, topY - 0.002),
    p(0.028, topY - 0.002),
    p(0.036, -0.142),
    p(0.100, -0.142),
  ], 0.020, 0, 0, 0, 0.0025);
  guard.name = 'PistolGripGuard';

  // Curved anatomical trigger blade + explicit TriggerFace marker for index alignment.
  const trigger = profile(body, triggerMat, [
    p(0.068, topY - 0.002),
    p(0.056, topY - 0.002),
    p(0.062, -0.128),
    p(0.072, -0.144),
    p(0.080, -0.140),
    p(0.071, -0.124),
  ], 0.010, 0, 0, 0, 0.0015);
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
// RIFLE 1: Hard-Surface Near-Future Tactical Carbine (Ceramic White + Gunmetal + Copper Coils + Holo + Amber Counter)
// ---------------------------------------------------------------------------
function buildRifleTactical(body, clock, animated) {
  const ceramic = studioFinish(0xd6d9d4, 0.30, 0.10, { surface: 0, strength: 0.16, clearcoat: 0.65, reflection: 0.56, rimTint: 0x8be9ff });
  const titanium = studioFinish(0x3b454d, 0.36, 0.68, { surface: 1, strength: 0.28, reflection: 0.74, rimTint: 0x92e4ff });
  const darkMetal = studioFinish(0x20262c, 0.48, 0.52, { surface: 0, strength: 0.24, reflection: 0.48 });
  const carbon = studioFinish(0x1e242a, 0.50, 0.24, { surface: 2, strength: 0.40, reflection: 0.44 });
  const copper = studioFinish(0xc87a42, 0.28, 0.84, { surface: 1, strength: 0.20, reflection: 0.82, warmTint: 0xffd2a4 });
  const rubber = studioFinish(0x171b20, 0.84, 0.04, { surface: 0, strength: 0.30, reflection: 0.18 });
  const amberCore = glowCoreMaterial(clock, 0xfff0c0, 0xff9228, 1.8, 1.55);
  const amberAura = glowAuraMaterial(clock, 0xff8d24, 0.36, 1.8);
  const cyanLed = glowCoreMaterial(clock, 0xe8ffff, 0x3ef0d8, 2.0, 1.55);
  const holoMat = holoReticleMaterial(clock, 0x45ffcf, 'carbine');

  // Sculpted dark lower receiver & structural spine.
  profile(body, darkMetal, [[-0.26, -0.055], [-0.23, 0.052], [0.34, 0.056], [0.40, 0.025], [0.34, -0.088], [0.06, -0.105], [-0.21, -0.088]], 0.128, 0, 0, 0, 0.008);
  // Layered ceramic-white upper receiver & beveled side armor slabs.
  profile(body, ceramic, [[-0.24, 0.002], [-0.20, 0.072], [0.36, 0.072], [0.41, 0.045], [0.38, -0.006], [-0.21, -0.012]], 0.144, 0, 0, 0, 0.008);
  for (const s of [-1, 1]) {
    // Chamfered ceramic shoulder rib with recessed CNC pockets.
    profile(body, ceramic, [[-0.18, 0.012], [-0.14, 0.064], [0.24, 0.064], [0.30, 0.036], [0.26, 0.005], [-0.14, 0.002]], 0.016, s * 0.074, 0, 0, 0.004);
    for (let i = 0; i < 3; i++) {
      box(body, titanium, 0.008, 0.020, 0.062, s * 0.082, 0.034, 0.04 - i * 0.085, 0.002).rotation.x = 0.22;
    }
    // Crisp cyan micro-status LEDs along lower receiver.
    for (let i = 0; i < 2; i++) {
      box(body, cyanLed, 0.004, 0.005, 0.014, s * 0.068, -0.022, 0.01 - i * 0.024, 0.001);
    }
  }
  // Recessed amber digital ammo readout on left rear receiver flank (clearly visible in FPS!).
  box(body, darkMetal, 0.014, 0.034, 0.054, -0.074, -0.032, 0.155, 0.003);
  const counterPanel = mesh(body, new THREE.PlaneGeometry(0.042, 0.024), holoPanelMaterial(clock, 0xffa638, 0), -0.082, -0.032, 0.155);
  counterPanel.rotation.y = -Math.PI / 2;
  counterPanel.renderOrder = 4;
  addGlowTube(body, [-0.081, -0.032, 0.136], [-0.081, -0.032, 0.174], 0.0014, 0.0042, amberCore, amberAura);

  // Slotted futuristic handguard revealing copper heat-sink cooling coils!
  profile(body, titanium, [[0.34, 0.048], [0.40, 0.074], [0.74, 0.066], [0.78, 0.022], [0.75, -0.054], [0.40, -0.062], [0.34, -0.036]], 0.126, 0, 0, 0, 0.007);
  // Exposed inner heat-sink copper coils visible through upper/side vents.
  for (let i = 0; i < 6; i++) {
    const z = -0.42 - i * 0.054;
    const coil = mesh(body, new THREE.TorusGeometry(0.038, 0.0085, 8, 18), copper, 0, 0.024, z);
    coil.rotation.y = 0.20;
    for (const s of [-1, 1]) {
      box(body, ceramic, 0.012, 0.026, 0.038, s * 0.066, 0.044, z, 0.002);
      box(body, carbon, 0.012, 0.022, 0.044, s * 0.067, -0.018, z, 0.002);
    }
  }
  // Subtle warm heat-glow bar nestled deep inside the copper coil core.
  addGlowTube(body, [0, 0.024, -0.41], [0, 0.024, -0.72], 0.008, 0.022, amberCore, amberAura);

  // Full-length top machined rail.
  box(body, darkMetal, 0.064, 0.018, 0.92, 0, 0.080, -0.25, 0.003);
  for (let i = 0; i < 16; i++) {
    box(body, titanium, 0.068, 0.009, 0.018, 0, 0.090, 0.16 - i * 0.056, 0.0015);
  }

  // Frameless chamfered holographic reflex optic (crisp emerald-cyan reticle!).
  const sightY = 0.154, sightZ = -0.04;
  box(body, darkMetal, 0.072, 0.026, 0.118, 0, 0.104, sightZ, 0.004);
  const archOut = [[-0.038, -0.034], [-0.035, 0.024], [-0.024, 0.036], [0.024, 0.036], [0.035, 0.024], [0.038, -0.034]];
  const archIn = [[-0.027, -0.022], [0.027, -0.022], [0.025, 0.018], [0.017, 0.026], [-0.017, 0.026], [-0.025, 0.018]];
  const hoodShape = new THREE.Shape();
  archOut.forEach((p, i) => (i ? hoodShape.lineTo(...p) : hoodShape.moveTo(...p))); hoodShape.closePath();
  const hoodHole = new THREE.Path();
  archIn.forEach((p, i) => (i ? hoodHole.lineTo(...p) : hoodHole.moveTo(...p))); hoodHole.closePath();
  hoodShape.holes.push(hoodHole);
  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: 0.036, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
  hoodGeo.translate(0, 0, -0.018);
  mesh(body, hoodGeo, titanium, 0, sightY, sightZ).rotation.x = -0.08;
  const reticlePlane = mesh(body, new THREE.PlaneGeometry(0.054, 0.048), holoMat, 0, sightY, sightZ + 0.004);
  reticlePlane.renderOrder = 5;

  // Stock, angled pistol grip & vertical foregrip.
  profile(body, titanium, [[-0.25, 0.048], [-0.48, 0.042], [-0.52, -0.105], [-0.42, -0.110], [-0.36, -0.044], [-0.24, -0.038]], 0.092, 0, 0, 0, 0.007);
  profile(body, ceramic, [[-0.36, 0.044], [-0.50, 0.038], [-0.52, -0.056], [-0.39, -0.046]], 0.104, 0, 0, 0, 0.005);
  const rightSocket = addPistolGripAndTrigger(body, rubber, darkMetal, titanium, { zShift: 0, topY: -0.084 });
  // Tactical vertical foregrip.
  const foregrip = tube(body, rubber, 0.023, 0.021, [0, -0.062, -0.54], [0, -0.188, -0.525], 16);
  foregrip.name = 'Foregrip';
  const foregripMount = box(body, titanium, 0.050, 0.022, 0.068, 0, -0.066, -0.54, 0.003);
  foregripMount.name = 'ForegripMount';

  // Detachable magazine cell.
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.110, -0.22);
  body.add(cell);
  profile(cell, carbon, [[-0.068, 0.028], [0.066, 0.028], [0.074, -0.105], [0.104, -0.218], [0.085, -0.250], [-0.036, -0.258], [-0.070, -0.205], [-0.080, -0.085]], 0.096, 0, 0, 0, 0.006);
  for (let i = 0; i < 4; i++) box(cell, titanium, 0.104, 0.012, 0.115, 0, -0.065 - i * 0.045, -0.018 * i, 0.002);

  // Fluted barrel & multi-port compensator.
  const muzzleY = 0.022;
  tube(body, darkMetal, 0.028, 0.024, [0, muzzleY, -0.74], [0, muzzleY, -0.96], 16);
  tube(body, titanium, 0.036, 0.032, [0, muzzleY, -0.92], [0, muzzleY, -1.04], 12);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 2; i++) box(body, rubber, 0.008, 0.014, 0.024, s * 0.032, muzzleY, -0.955 - i * 0.042, 0.001);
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
    grabOffset: new THREE.Vector3(-0.058, -0.145, 0.005),
    // Cell-local contact on the solid left face, separate from the hand's approach offset.
    palmContact: new THREE.Vector3(-0.048, -0.138, -.017),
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
    flashColors: { inner: 0xffe4a0, outer: 0xff621a, light: 0xffa65a },
    animated,
  };
}

// ---------------------------------------------------------------------------
// RIFLE 2: High-Energy Luminous Plasma-Rail Rifle (Pearl White Split Chassis + Swirling Cyan Plasma Core + Floating Muzzle Rings + Floating Holo)
// ---------------------------------------------------------------------------
function buildRifleLuminous(body, clock, animated) {
  const pearl = studioFinish(0xe4ecf2, 0.22, 0.14, { surface: 0, strength: 0.09, clearcoat: 0.90, reflection: 0.72, rimTint: 0x52f2ff });
  const chrome = studioFinish(0xa6bccb, 0.20, 0.88, { surface: 1, strength: 0.16, reflection: 0.92, rimTint: 0x6ef6ff });
  const skeleton = studioFinish(0x1f2832, 0.42, 0.64, { surface: 1, strength: 0.22, reflection: 0.62, rimTint: 0x45e8ff });
  const carbon = studioFinish(0x1c232b, 0.46, 0.30, { surface: 2, strength: 0.42, reflection: 0.48 });
  const plasmaMat = plasmaChamberMaterial(clock, 0xf2ffff, 0x22dcff, 3.6);
  const coreMat = glowCoreMaterial(clock, 0xf4ffff, 0x26e4ff, 3.2, 1.95);
  const auraMat = glowAuraMaterial(clock, 0x28e2ff, 0.48, 3.2);
  const holoOptic = holoReticleMaterial(clock, 0x4ef6ff, 'plasma');
  const holoAmmo = holoPanelMaterial(clock, 0x48f2ff, 0);

  // Dark mechanical inner spine (recessed cleanly above the lower handguard cowl).
  profile(body, skeleton, [[-0.25, -0.058], [-0.21, 0.056], [0.76, 0.048], [0.78, -0.014], [0.40, -0.024], [0.16, -0.086], [-0.20, -0.088]], 0.094, 0, 0, 0, 0.006);

  // Split pearl-white aerodynamic ceramic upper & lower cowlings hovering over the glowing plasma cavity!
  profile(body, pearl, [[-0.26, 0.042], [-0.14, 0.088], [0.68, 0.078], [0.86, 0.048], [0.82, 0.026], [0.46, 0.046], [-0.16, 0.052]], 0.142, 0, 0, 0, 0.008);
  const lowerHandguard = profile(body, pearl, [[0.14, -0.048], [0.48, -0.036], [0.84, -0.022], [0.88, -0.048], [0.76, -0.078], [0.32, -0.094], [0.10, -0.086]], 0.122, 0, 0, 0, 0.007);
  lowerHandguard.name = 'HandguardLower';
  for (const s of [-1, 1]) {
    // Sculpted split rear flank armor framing the glowing plasma core!
    profile(body, pearl, [[-0.24, -0.012], [-0.18, 0.056], [-0.04, 0.056], [0.02, 0.022], [-0.04, -0.052], [-0.21, -0.056]], 0.022, s * 0.068, 0, 0, 0.005);
    profile(body, chrome, [[0.32, -0.025], [0.44, 0.050], [0.80, 0.036], [0.83, 0.014], [0.44, 0.024], [0.36, -0.026]], 0.018, s * 0.068, 0, 0, 0.004);
    // Glowing rear status bar slots.
    for (let i = 0; i < 4; i++) {
      box(body, coreMat, 0.004, 0.018, 0.006, s * 0.081, -0.024, 0.13 - i * 0.014, 0.001);
    }
  }

  // MASSIVE glowing swirling ice-cyan plasma core right inside the open mid-receiver window!
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 0.006, -0.22);
  body.add(coreGroup);
  const innerTube = mesh(coreGroup, new THREE.CylinderGeometry(0.022, 0.022, 0.30, 18), coreMat, 0, 0, 0);
  innerTube.rotation.x = Math.PI / 2;
  const swirlShell = mesh(coreGroup, new THREE.CylinderGeometry(0.042, 0.042, 0.32, 24, 1, true), plasmaMat, 0, 0, 0);
  swirlShell.rotation.x = Math.PI / 2;
  swirlShell.renderOrder = 4;
  const auraShell = mesh(coreGroup, new THREE.CylinderGeometry(0.062, 0.062, 0.34, 20, 1, true), auraMat, 0, 0, 0);
  auraShell.rotation.x = Math.PI / 2;
  auraShell.renderOrder = 5;
  for (const zOff of [-0.145, -0.05, 0.05, 0.145]) {
    const collar = mesh(coreGroup, new THREE.TorusGeometry(0.045, 0.007, 8, 22), chrome, 0, 0, zOff);
    collar.renderOrder = 2;
  }

  // Forward glowing plasma accelerator barrel conduit.
  addGlowTube(body, [0, 0.010, -0.38], [0, 0.010, -0.94], 0.015, 0.036, coreMat, auraMat, 16);
  for (let i = 0; i < 5; i++) {
    mesh(body, new THREE.TorusGeometry(0.034, 0.006, 8, 18), chrome, 0, 0.010, -0.46 - i * 0.095);
  }

  // Three floating concentric glowing cyan muzzle stabilization rings (animated!).
  const muzzleRings = [];
  const muzzleY = 0.010;
  for (let i = 0; i < 3; i++) {
    const ringPivot = new THREE.Group();
    ringPivot.position.set(0, muzzleY, -0.94 - i * 0.062);
    const radius = 0.054 - i * 0.009;
    mesh(ringPivot, new THREE.TorusGeometry(radius, 0.0034, 8, 28), coreMat);
    const aura = mesh(ringPivot, new THREE.TorusGeometry(radius, 0.0105, 8, 28), auraMat);
    aura.renderOrder = 5;
    body.add(ringPivot);
    muzzleRings.push(ringPivot);
  }
  animated.push((t) => {
    muzzleRings.forEach((ring, idx) => {
      ring.rotation.z = t * (1.2 + idx * 0.55) * (idx % 2 ? -1 : 1);
      const pulse = 1 + 0.06 * Math.sin(t * 3.5 - idx * 1.1);
      ring.scale.setScalar(pulse);
    });
    swirlShell.rotation.y = t * 1.4;
  });

  // Floating open projected cyan holographic optic (zero boxy cage!).
  const sightY = 0.162, sightZ = -0.05;
  box(body, skeleton, 0.064, 0.022, 0.098, 0, 0.096, sightZ, 0.004);
  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.042, -0.010], [0.036, -0.010], [0.022, 0.030], [-0.026, 0.026]], 0.012, s * 0.034, 0.114, sightZ, 0.003);
    addGlowTube(body, [s * 0.032, 0.110, sightZ + 0.022], [s * 0.032, 0.136, sightZ - 0.018], 0.0020, 0.0055, coreMat, auraMat);
  }
  const floatingOptic = mesh(body, new THREE.PlaneGeometry(0.112, 0.096), holoOptic, 0, sightY, sightZ - 0.004);
  floatingOptic.renderOrder = 6;

  // Floating angled holographic ammo bar panel behind the optic!
  const ammoPanel = mesh(body, new THREE.PlaneGeometry(0.036, 0.072), holoAmmo, -0.055, 0.132, 0.145);
  ammoPanel.rotation.set(0.10, -0.52, -0.26);
  ammoPanel.renderOrder = 6;

  // Ergonomic pearl-white stock & dark carbon pistol grip.
  profile(body, pearl, [[-0.25, 0.052], [-0.49, 0.038], [-0.52, -0.106], [-0.41, -0.110], [-0.35, -0.044], [-0.24, -0.038]], 0.098, 0, 0, 0, 0.007);
  const rightSocket = addPistolGripAndTrigger(body, carbon, skeleton, chrome, { zShift: 0, topY: -0.084 });

  // Detachable glowing energy magazine cell.
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.112, -0.21);
  body.add(cell);
  profile(cell, carbon, [[-0.065, 0.026], [0.064, 0.026], [0.076, -0.108], [0.102, -0.214], [0.082, -0.246], [-0.034, -0.252], [-0.068, -0.198], [-0.078, -0.082]], 0.096, 0, 0, 0, 0.006);
  for (const s of [-1, 1]) {
    addGlowTube(cell, [s * 0.051, -0.055, -0.010], [s * 0.051, -0.185, -0.048], 0.0028, 0.0075, coreMat, auraMat);
  }

  const leftSocket = {
    mode: 'handguard',
    palmTarget: new THREE.Vector3(-0.042, -0.092, -0.56),
    thumbRest: new THREE.Vector3(-0.066, -0.056, -0.60),
    forendWidth: 0.122,
    forendHeight: 0.052,
    shoulderHint: new THREE.Vector3(-0.30, -0.35, 0.16),
  };
  const reloadSocket = {
    grabOffset: new THREE.Vector3(-0.058, -0.145, 0.005),
    palmContact: new THREE.Vector3(-0.048, -0.145, -.017),
    dropOffset: new THREE.Vector3(-0.08, -0.26, 0.045),
    pullTiltZ: -0.36,
  };

  return {
    cell,
    cellRest,
    sightY,
    nozzle: new THREE.Vector3(0, muzzleY, -1.09),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket,
    flashColors: { inner: 0xf4ffff, outer: 0x24dcff, light: 0x45e8ff },
    animated,
  };
}

// ---------------------------------------------------------------------------
// RIFLE 3: Shadow Stealth Electromagnetic Bullpup Rifle (Obsidian Carbon + Blazing Crimson Rail Core + Crimson Prism Holo)
// ---------------------------------------------------------------------------
function buildRifleShadow(body, clock, animated) {
  const carbon = studioFinish(0x1f242c, 0.36, 0.34, { surface: 2, strength: 0.48, clearcoat: 0.32, reflection: 0.58, rimTint: 0xff5a66 });
  const obsidian = studioFinish(0x14181e, 0.56, 0.44, { surface: 0, strength: 0.24, reflection: 0.44 });
  const titanium = studioFinish(0x3a424c, 0.32, 0.78, { surface: 1, strength: 0.24, reflection: 0.76, rimTint: 0xff6e68 });
  const bronze = studioFinish(0xa64a3a, 0.34, 0.74, { surface: 1, strength: 0.20, reflection: 0.72 });
  const redCore = glowCoreMaterial(clock, 0xffe4a8, 0xff2838, 3.0, 1.90);
  const redAura = glowAuraMaterial(clock, 0xff2b38, 0.52, 3.0);
  const plasmaRed = plasmaChamberMaterial(clock, 0xffebd0, 0xff2834, 3.4);
  const holoStealth = holoReticleMaterial(clock, 0xff3b4a, 'stealth');

  // Compact stealth-faceted bullpup carbon chassis.
  profile(body, obsidian, [[-0.44, -0.068], [-0.42, 0.054], [0.58, 0.066], [0.68, 0.028], [0.66, -0.056], [0.24, -0.088], [-0.38, -0.095]], 0.128, 0, 0, 0, 0.008);
  // Faceted carbon-fiber stealth armor cowls.
  profile(body, carbon, [[-0.46, 0.010], [-0.36, 0.072], [0.60, 0.076], [0.70, 0.042], [0.64, -0.010], [-0.34, -0.018]], 0.144, 0, 0, 0, 0.007);
  for (const s of [-1, 1]) {
    profile(body, carbon, [[-0.36, -0.044], [-0.26, 0.054], [0.06, 0.054], [0.16, 0.012], [0.06, -0.046], [-0.30, -0.056]], 0.020, s * 0.072, 0, 0, 0.004);
    // Blazing crimson-amber recessed electromagnetic rail cylinders along the forward shroud!
    box(body, obsidian, 0.024, 0.048, 0.44, s * 0.064, 0.016, -0.40, 0.003);
    addGlowTube(body, [s * 0.072, 0.016, -0.19], [s * 0.072, 0.016, -0.61], 0.0085, 0.022, redCore, redAura, 14);
    const railGlow = mesh(body, new THREE.CylinderGeometry(0.015, 0.015, 0.40, 14, 1, true), plasmaRed, s * 0.072, 0.016, -0.40);
    railGlow.rotation.x = Math.PI / 2;
    railGlow.renderOrder = 4;
    for (let i = 0; i < 4; i++) {
      box(body, titanium, 0.022, 0.056, 0.016, s * 0.074, 0.016, -0.25 - i * 0.10, 0.002);
    }
  }
  // Compact side laser target module on left front rail.
  box(body, obsidian, 0.036, 0.038, 0.105, -0.088, 0.032, -0.64, 0.004);
  addGlowTube(body, [-0.092, 0.034, -0.69], [-0.092, 0.034, -0.71], 0.004, 0.009, redCore, redAura);

  // Top stealth rail with bronze accent bridge.
  box(body, obsidian, 0.060, 0.016, 0.88, 0, 0.082, -0.22, 0.003);
  for (let i = 0; i < 14; i++) box(body, titanium, 0.064, 0.008, 0.018, 0, 0.091, 0.18 - i * 0.058, 0.0015);
  box(body, bronze, 0.076, 0.016, 0.038, 0, 0.084, 0.16, 0.002);

  // Angular crimson holographic prism sight.
  const sightY = 0.156, sightZ = -0.05;
  box(body, obsidian, 0.074, 0.026, 0.122, 0, 0.104, sightZ, 0.004);
  const sOut = [[-0.042, -0.034], [-0.036, 0.026], [-0.018, 0.040], [0.018, 0.040], [0.036, 0.026], [0.042, -0.034]];
  const sIn = [[-0.028, -0.020], [0.028, -0.020], [0.024, 0.018], [0.012, 0.028], [-0.012, 0.028], [-0.024, 0.018]];
  const sShape = new THREE.Shape();
  sOut.forEach((p, i) => (i ? sShape.lineTo(...p) : sShape.moveTo(...p))); sShape.closePath();
  const sHole = new THREE.Path();
  sIn.forEach((p, i) => (i ? sHole.lineTo(...p) : sHole.moveTo(...p))); sHole.closePath();
  sShape.holes.push(sHole);
  const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: 0.052, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
  sGeo.translate(0, 0, -0.026);
  mesh(body, sGeo, carbon, 0, sightY, sightZ).rotation.x = -0.06;
  const holoMesh = mesh(body, new THREE.PlaneGeometry(0.056, 0.050), holoStealth, 0, sightY, sightZ + 0.006);
  holoMesh.renderOrder = 5;

  // Forward pistol grip + bullpup rear mag well + angled vertical foregrip.
  const rightSocket = addPistolGripAndTrigger(body, obsidian, carbon, titanium, { zShift: -0.11, topY: -0.082 });
  const foregrip = tube(body, obsidian, 0.023, 0.021, [0, -0.060, -0.48], [0, -0.188, -0.465], 16);
  foregrip.name = 'Foregrip';
  const foregripMount = box(body, carbon, 0.048, 0.022, 0.072, 0, -0.064, -0.48, 0.003);
  foregripMount.name = 'ForegripMount';

  // Bullpup detachable magazine (seated behind the grip, still animates cleanly during reload!).
  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.115, 0.24);
  body.add(cell);
  profile(cell, carbon, [[-0.062, 0.028], [0.062, 0.028], [0.068, -0.110], [0.082, -0.220], [0.055, -0.244], [-0.048, -0.244], [-0.068, -0.185], [-0.070, -0.085]], 0.094, 0, 0, 0, 0.005);
  for (const s of [-1, 1]) addGlowTube(cell, [s * 0.049, -0.06, 0], [s * 0.049, -0.18, -0.02], 0.0022, 0.006, redCore, redAura);

  // Angular stealth linear compensator muzzle.
  const muzzleY = 0.018;
  tube(body, titanium, 0.026, 0.024, [0, muzzleY, -0.66], [0, muzzleY, -0.84], 16);
  box(body, obsidian, 0.052, 0.056, 0.145, 0, muzzleY, -0.90, 0.005);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) box(body, titanium, 0.006, 0.024, 0.016, s * 0.027, muzzleY, -0.855 - i * 0.036, 0.001);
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
    grabOffset: new THREE.Vector3(-0.056, -0.145, 0.008),
    palmContact: new THREE.Vector3(-0.047, -0.145, -.006),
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
    flashColors: { inner: 0xffe4b0, outer: 0xff2c36, light: 0xff5a48 },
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
  let spec;
  if (kind === 'sniper') {
    if (style === 'luminous') spec = buildSniperLuminous(body, clock, animated);
    else if (style === 'shadow') spec = buildSniperShadow(body, clock, animated);
    else spec = buildSniperTactical(body, clock, animated);
  } else {
    if (style === 'luminous') spec = buildRifleLuminous(body, clock, animated);
    else if (style === 'shadow') spec = buildRifleShadow(body, clock, animated);
    else spec = buildRifleTactical(body, clock, animated);
  }
  spec.cell.name = 'Reload cell';
  const enhanced = applyLuminousEnhancements(body, kind, style, clock, animated);
  return { body, ...spec, ...enhanced };
}
