import * as THREE from 'three';
import {
  SKIN_LUMINOUS_PALETTES,
  addGlowTube,
  addRibbonChannel,
  cfGuideLineMaterial,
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

// Recessed machined groove + crisp CF-style glowing guide line along 2D [z, y] polyline on flank x.
function addGuideTrack(parent, grooveMat, guideMat, x, pathPoints, width = 0.0042) {
  const buildStrip = (mat, offsetX, stripW, order) => {
    const pos = [];
    const uvs = [];
    const idx = [];
    let accum = 0;
    for (let i = 0; i < pathPoints.length; i++) {
      const [z, y] = pathPoints[i];
      if (i > 0) accum += Math.hypot(z - pathPoints[i - 1][0], y - pathPoints[i - 1][1]);
      const prev = pathPoints[Math.max(0, i - 1)];
      const next = pathPoints[Math.min(pathPoints.length - 1, i + 1)];
      const dz = next[0] - prev[0];
      const dy = next[1] - prev[1];
      const len = Math.max(1e-4, Math.hypot(dz, dy));
      const nz = -dy / len;
      const ny = dz / len;
      const hw = stripW * 0.5;
      pos.push(offsetX, y - ny * hw, z - nz * hw, offsetX, y + ny * hw, z + nz * hw);
      uvs.push(accum * 1.6, 0, accum * 1.6, 1);
      if (i > 0) {
        const a = i * 2;
        idx.push(a - 2, a - 1, a, a, a - 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const strip = new THREE.Mesh(geo, mat);
    strip.renderOrder = order;
    parent.add(strip);
    return strip;
  };
  const sign = x >= 0 ? 1 : -1;
  buildStrip(grooveMat, x, width * 1.85, 2);
  buildStrip(guideMat, x + sign * 0.0009, width, 5);
}

// Recessed top-surface guide line along [x, z] at height y pointing straight toward muzzle/crosshair.
function addTopGuideTrack(parent, grooveMat, guideMat, y, pathXZ, width = 0.0032) {
  const buildStrip = (mat, offsetY, stripW, order) => {
    const pos = [];
    const uvs = [];
    const idx = [];
    let accum = 0;
    for (let i = 0; i < pathXZ.length; i++) {
      const [x, z] = pathXZ[i];
      if (i > 0) accum += Math.hypot(x - pathXZ[i - 1][0], z - pathXZ[i - 1][1]);
      const prev = pathXZ[Math.max(0, i - 1)];
      const next = pathXZ[Math.min(pathXZ.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.max(1e-4, Math.hypot(dx, dz));
      const nx = -dz / len;
      const nz = dx / len;
      const hw = stripW * 0.5;
      pos.push(x - nx * hw, offsetY, z - nz * hw, x + nx * hw, offsetY, z + nz * hw);
      uvs.push(accum * 1.5, 0, accum * 1.5, 1);
      if (i > 0) {
        const a = i * 2;
        idx.push(a - 2, a - 1, a, a, a - 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const strip = new THREE.Mesh(geo, mat);
    strip.renderOrder = order;
    parent.add(strip);
    return strip;
  };
  buildStrip(grooveMat, y, width * 1.9, 2);
  buildStrip(guideMat, y + 0.0008, width, 5);
}

function makeWindowGlass(tint = 0x16222c, opacity = 0.22) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    roughness: 0.10,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity,
    depthWrite: false,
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

// Precision gunsmith mechanical controls: ejection port, bolt carrier, charging handle, takedown pins, mag release.
function addReceiverControls(body, { darkMetal, titanium, accentMat, zShift = 0, halfW = 0.042, isBullpup = false }) {
  const portZ = isBullpup ? 0.14 : -0.07 + zShift;
  box(body, darkMetal, 0.010, 0.028, 0.096, halfW - 0.001, 0.026, portZ, 0.002);
  box(body, titanium, 0.007, 0.020, 0.072, halfW + 0.002, 0.026, portZ + 0.006, 0.0018);
  box(body, darkMetal, 0.014, 0.024, 0.018, halfW + 0.004, 0.026, portZ + 0.060, 0.003);

  const chZ = isBullpup ? -0.26 : -0.14 + zShift;
  box(body, darkMetal, 0.006, 0.014, 0.088, -halfW - 0.001, 0.036, chZ - 0.01, 0.0015);
  const chargingHandle = new THREE.Group();
  chargingHandle.name = 'ChargingHandle';
  body.add(chargingHandle);
  box(chargingHandle, titanium, 0.024, 0.011, 0.014, -halfW - 0.012, 0.036, chZ - 0.028, 0.0022);
  box(chargingHandle, accentMat, 0.006, 0.014, 0.016, -halfW - 0.023, 0.036, chZ - 0.028, 0.0015);

  for (const s of [-1, 1]) {
    for (const pz of [0.15 + zShift, -0.14 + zShift]) {
      const pin = mesh(body, new THREE.CylinderGeometry(0.0052, 0.0052, 0.005, 10), titanium, s * (halfW - 0.001), -0.036, pz);
      pin.rotation.z = Math.PI * 0.5;
    }
    if (!isBullpup) {
      box(body, titanium, 0.006, 0.016, 0.024, s * (halfW + 0.001), -0.056, -0.155, 0.0015);
    }
  }
  return {
    chargingHandle,
    boltSlapTarget: new THREE.Vector3(-halfW - 0.038, 0.036, chZ - 0.024),
  };
}

// Hero assault-rifle magazine builder: contoured waffle-rib body, recessed witness windows exposing
// 7 visible rounds / plasma cells / rail slugs, vertical CF guide filament, and quick-pull basepad.
function buildHeroMagazine(cell, style, mats, { guideMat }) {
  const { bodyMat, ribMat, trimMat, rubberMat, glassMat, coreMat, auraMat, grooveMat, brassMat, copperMat } = mats;
  const isBullpup = style === 'shadow';

  const magPts = isBullpup
    ? [[-0.058, 0.030], [0.058, 0.030], [0.064, -0.098], [0.076, -0.212], [0.052, -0.236], [-0.044, -0.236], [-0.062, -0.180], [-0.064, -0.080]]
    : [[-0.062, 0.030], [0.060, 0.030], [0.068, -0.095], [0.096, -0.210], [0.076, -0.242], [-0.032, -0.248], [-0.064, -0.194], [-0.072, -0.078]];
  const magCore = profile(cell, bodyMat, magPts, 0.070, 0, 0, 0, 0.005);
  magCore.name = 'MagCoreBody';

  const frontSpinePts = isBullpup
    ? [[0.048, 0.022], [0.062, 0.022], [0.070, -0.098], [0.082, -0.208], [0.066, -0.212], [0.054, -0.100]]
    : [[0.048, 0.022], [0.064, 0.022], [0.075, -0.095], [0.104, -0.206], [0.088, -0.210], [0.060, -0.098]];
  profile(cell, ribMat, frontSpinePts, 0.048, 0, 0, 0, 0.003);

  for (let i = 0; i < 4; i++) {
    const y = -0.052 - i * 0.042;
    const zShift = isBullpup ? -0.004 * i : -0.012 * i;
    const tilt = isBullpup ? 0.08 : 0.24;
    const rBar = box(cell, ribMat, 0.074, 0.0085, 0.112, 0, y, zShift, 0.002);
    rBar.rotation.x = tilt;
  }

  const tiltWin = isBullpup ? 0.08 : 0.24;
  for (const s of [-1, 1]) {
    const frame = box(cell, trimMat, 0.008, 0.148, 0.054, s * 0.0345, -0.122, isBullpup ? -0.006 : -0.020, 0.0022);
    frame.rotation.x = tiltWin;
    const cavity = box(cell, grooveMat, 0.006, 0.132, 0.040, s * 0.0365, -0.122, isBullpup ? -0.006 : -0.020, 0.001);
    cavity.rotation.x = tiltWin;

    const roundCount = 7;
    for (let k = 0; k < roundCount; k++) {
      const f = k / (roundCount - 1);
      const ry = -0.068 - f * 0.104;
      const rz = (isBullpup ? -0.002 : -0.006) - f * (isBullpup ? 0.010 : 0.030);
      if (style === 'tactical') {
        const casing = mesh(cell, new THREE.CylinderGeometry(0.0054, 0.0056, 0.024, 10), brassMat, s * 0.0385, ry, rz + 0.005);
        casing.rotation.x = Math.PI * 0.5;
        const bullet = mesh(cell, new THREE.ConeGeometry(0.0048, 0.015, 10), copperMat, s * 0.0385, ry, rz - 0.013);
        bullet.rotation.x = -Math.PI * 0.5;
      } else if (style === 'luminous') {
        const bar = box(cell, coreMat, 0.006, 0.0105, 0.034, s * 0.0390, ry, rz, 0.0014);
        bar.rotation.x = tiltWin;
        bar.renderOrder = 5;
        const glowCap = box(cell, auraMat, 0.007, 0.0135, 0.038, s * 0.0402, ry, rz, 0.0014);
        glowCap.rotation.x = tiltWin;
        glowCap.renderOrder = 6;
        const spacer = box(cell, trimMat, 0.004, 0.0024, 0.036, s * 0.0382, ry - 0.0075, rz - 0.002, 0.0005);
        spacer.rotation.x = tiltWin;
      } else {
        const slug = mesh(cell, new THREE.CylinderGeometry(0.0050, 0.0052, 0.022, 10), brassMat, s * 0.0385, ry, rz + 0.005);
        slug.rotation.x = Math.PI * 0.5;
        const tip = mesh(cell, new THREE.ConeGeometry(0.0048, 0.014, 10), coreMat, s * 0.0390, ry, rz - 0.012);
        tip.rotation.x = -Math.PI * 0.5;
        tip.renderOrder = 5;
      }
    }

    const glass = box(cell, glassMat, 0.0018, 0.132, 0.040, s * 0.0414, -0.122, isBullpup ? -0.006 : -0.020, 0.0004);
    glass.rotation.x = tiltWin;
    glass.renderOrder = 4;

    for (let t = 0; t < 3; t++) {
      const ty = -0.082 - t * 0.040;
      const tz = (isBullpup ? 0.026 : 0.016) - t * (isBullpup ? 0.004 : 0.010);
      box(cell, trimMat, 0.003, 0.0032, 0.011, s * 0.0378, ty, tz, 0.0005);
    }

    const gTrack = isBullpup
      ? [[0.034, -0.042], [0.030, -0.118], [0.022, -0.205]]
      : [[0.030, -0.038], [0.018, -0.118], [-0.002, -0.208]];
    addGuideTrack(cell, grooveMat, guideMat, s * 0.0375, gTrack, 0.0030);
  }

  const baseZ = isBullpup ? -0.014 : -0.034;
  const baseY = isBullpup ? -0.240 : -0.248;
  const baseTilt = isBullpup ? 0.08 : 0.24;
  const shoe = box(cell, rubberMat, 0.082, 0.024, 0.134, 0, baseY, baseZ, 0.004);
  shoe.rotation.x = baseTilt;
  const lockPlate = box(cell, trimMat, 0.086, 0.009, 0.124, 0, baseY + 0.012, baseZ + 0.003, 0.002);
  lockPlate.rotation.x = baseTilt;

  if (style === 'tactical' || style === 'luminous') {
    const loop = mesh(cell, new THREE.TorusGeometry(0.024, 0.0052, 8, 20, Math.PI), style === 'luminous' ? trimMat : rubberMat, 0, baseY - 0.010, baseZ - 0.018);
    loop.rotation.set(Math.PI + baseTilt, Math.PI * 0.5, 0);
    loop.scale.set(1.25, 0.88, 1.0);
  }
  addGlowTube(cell, [-0.018, baseY + 0.004, baseZ + 0.066], [0.018, baseY + 0.004, baseZ + 0.066], 0.0018, 0.0044, coreMat, auraMat, 8);
}

// ---------------------------------------------------------------------------
// RIFLE 1: EQ-17 Tactical Spec-Ops Carbine
// Slim CNC Gunmetal + Ceramic-White Upper + M-LOK Copper Heat-Sink Handguard
// + CF-style Amber->Cyan Recessed Guide Lines + Hero Brass-Window Magazine
// ---------------------------------------------------------------------------
function buildRifleTactical(body, clock, animated, overload) {
  const ceramic = studioFinish(0xdce2df, 0.25, 0.12, { surface: 9, strength: 0.08, bump: 0.08, clearcoat: 0.74, reflection: 0.60, rimTint: 0x8be9ff });
  const gunmetal = studioFinish(0x5c6975, 0.28, 0.80, { surface: 1, strength: 0.22, bump: 0.28, reflection: 0.84, rimTint: 0x9ce8ff });
  const darkMetal = studioFinish(0x303841, 0.40, 0.66, { surface: 1, strength: 0.18, bump: 0.24, reflection: 0.58 });
  const polymer = studioFinish(0x282e35, 0.66, 0.08, { surface: 0, strength: 0.20, bump: 0.36, reflection: 0.26 });
  const rubber = studioFinish(0x1b2026, 0.82, 0.04, { surface: 7, strength: 0.24, bump: 0.48, reflection: 0.18 });
  const copper = studioFinish(0xd68448, 0.22, 0.90, { surface: 1, strength: 0.18, bump: 0.20, reflection: 0.90, warmTint: 0xffd6aa });
  const brass = studioFinish(0xe4bc62, 0.18, 0.92, { surface: 1, strength: 0.14, bump: 0.16, reflection: 0.94, warmTint: 0xffe6ac });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0e1318, roughness: 0.62, metalness: 0.55 });
  const glassMat = makeWindowGlass(0x1a2026, 0.22);

  const amberCore = glowCoreMaterial(clock, 0xfff0c0, 0xff9228, 1.8, 1.55);
  const amberAura = glowAuraMaterial(clock, 0xff8d24, 0.34, 1.8);
  const guideMat = cfGuideLineMaterial(clock, overload, {
    colorA: 0x32e8d4,
    colorB: 0xffa638,
    colorCore: 0xfff7dc,
    speed: 1.55,
    intensity: 1.50,
  });
  const holoMat = holoReticleMaterial(clock, 0x45ffcf, 'carbine');

  profile(body, darkMetal, [[-0.24, -0.056], [-0.21, 0.024], [0.32, 0.024], [0.35, -0.012], [0.32, -0.086], [0.06, -0.098], [-0.19, -0.082]], 0.078, 0, 0, 0, 0.006);
  box(body, gunmetal, 0.088, 0.044, 0.156, 0, -0.088, -0.220, 0.005);
  box(body, darkMetal, 0.094, 0.012, 0.164, 0, -0.106, -0.220, 0.0025);

  profile(body, ceramic, [[-0.23, 0.008], [-0.19, 0.070], [0.34, 0.070], [0.38, 0.044], [0.36, 0.004], [-0.20, 0.000]], 0.084, 0, 0, 0, 0.007);
  for (const s of [-1, 1]) {
    profile(body, gunmetal, [[-0.18, 0.020], [-0.13, 0.058], [0.24, 0.058], [0.29, 0.036], [0.26, 0.014], [-0.15, 0.012]], 0.012, s * 0.042, 0, 0, 0.003);
    addGuideTrack(body, grooveMat, guideMat, s * 0.0485, [
      [0.20, 0.044],
      [-0.24, 0.046],
      [-0.36, 0.052],
      [-0.75, 0.048],
    ], 0.0040);
  }
  for (const s of [-1, 1]) {
    addTopGuideTrack(body, grooveMat, guideMat, 0.075, [[s * 0.028, 0.18], [s * 0.028, -0.74]], 0.0028);
  }

  const receiverControls = addReceiverControls(body, { darkMetal, titanium: gunmetal, accentMat: copper, halfW: 0.044 });

  box(body, darkMetal, 0.012, 0.028, 0.048, -0.044, -0.026, 0.140, 0.0025);
  const counterPanel = mesh(body, new THREE.PlaneGeometry(0.038, 0.020), holoPanelMaterial(clock, 0xffa638, 0), -0.051, -0.026, 0.140);
  counterPanel.rotation.y = -Math.PI / 2;
  counterPanel.renderOrder = 4;

  profile(body, darkMetal, [[0.34, 0.046], [0.38, 0.068], [0.76, 0.062], [0.80, 0.024], [0.76, -0.046], [0.38, -0.054], [0.34, -0.032]], 0.060, 0, 0, 0, 0.005);
  tube(body, copper, 0.012, 0.012, [0, 0.036, -0.35], [0, 0.036, -0.76], 12);
  for (let i = 0; i < 6; i++) {
    const z = -0.41 - i * 0.058;
    const fin = mesh(body, new THREE.TorusGeometry(0.030, 0.0062, 8, 18), copper, 0, 0.012, z);
    fin.rotation.y = 0.12;
    for (const s of [-1, 1]) {
      box(body, gunmetal, 0.010, 0.013, 0.046, s * 0.037, 0.042, z, 0.0018);
      box(body, gunmetal, 0.010, 0.014, 0.046, s * 0.037, -0.026, z, 0.0018);
      box(body, grooveMat, 0.006, 0.024, 0.036, s * 0.031, 0.010, z, 0.001);
    }
  }
  addGlowTube(body, [0, 0.012, -0.40], [0, 0.012, -0.74], 0.0045, 0.012, amberCore, amberAura, 10);

  box(body, darkMetal, 0.046, 0.014, 0.94, 0, 0.075, -0.25, 0.0025);
  for (let i = 0; i < 18; i++) {
    box(body, gunmetal, 0.050, 0.007, 0.016, 0, 0.083, 0.18 - i * 0.052, 0.0012);
  }

  const sightY = 0.152, sightZ = -0.04;
  box(body, darkMetal, 0.058, 0.024, 0.114, 0, 0.098, sightZ, 0.003);
  const turret = mesh(body, new THREE.CylinderGeometry(0.009, 0.009, 0.010, 12), gunmetal, 0.032, 0.104, sightZ);
  turret.rotation.z = Math.PI * 0.5;
  const archOut = [[-0.036, -0.032], [-0.033, 0.022], [-0.022, 0.034], [0.022, 0.034], [0.033, 0.022], [0.036, -0.032]];
  const archIn = [[-0.026, -0.021], [0.026, -0.021], [0.024, 0.017], [0.016, 0.025], [-0.016, 0.025], [-0.024, 0.017]];
  const hoodShape = new THREE.Shape();
  archOut.forEach((p, i) => (i ? hoodShape.lineTo(...p) : hoodShape.moveTo(...p))); hoodShape.closePath();
  const hoodHole = new THREE.Path();
  archIn.forEach((p, i) => (i ? hoodHole.lineTo(...p) : hoodHole.moveTo(...p))); hoodHole.closePath();
  hoodShape.holes.push(hoodHole);
  const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: 0.038, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 2 });
  hoodGeo.translate(0, 0, -0.019);
  mesh(body, hoodGeo, gunmetal, 0, sightY, sightZ).rotation.x = -0.06;
  const reticlePlane = mesh(body, new THREE.PlaneGeometry(0.052, 0.046), holoMat, 0, sightY, sightZ + 0.004);
  reticlePlane.renderOrder = 5;

  tube(body, darkMetal, 0.021, 0.021, [0, 0.020, 0.21], [0, 0.020, 0.46], 16);
  const stockShape = new THREE.Shape();
  [[-0.28, 0.044], [-0.52, 0.040], [-0.54, -0.112], [-0.46, -0.112], [-0.30, -0.024]].forEach((p, i) => (i ? stockShape.lineTo(...p) : stockShape.moveTo(...p)));
  stockShape.closePath();
  const stockCut = new THREE.Path();
  [[-0.36, 0.006], [-0.47, 0.006], [-0.47, -0.072]].forEach((p, i) => (i ? stockCut.lineTo(...p) : stockCut.moveTo(...p)));
  stockCut.closePath();
  stockShape.holes.push(stockCut);
  const stockGeo = new THREE.ExtrudeGeometry(stockShape, { depth: 0.048, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
  stockGeo.translate(0, 0, -0.024);
  const stockMesh = mesh(body, stockGeo, polymer, 0, 0, 0);
  stockMesh.rotation.y = Math.PI / 2;
  box(body, ceramic, 0.058, 0.024, 0.140, 0, 0.042, 0.41, 0.004);
  box(body, rubber, 0.052, 0.146, 0.018, 0, -0.036, 0.542, 0.003);

  const rightSocket = addPistolGripAndTrigger(body, rubber, darkMetal, gunmetal, { zShift: 0, topY: -0.084, metalMat: gunmetal, detailed: true });
  const foregrip = tube(body, rubber, 0.021, 0.019, [0, -0.058, -0.54], [0, -0.186, -0.525], 16);
  foregrip.name = 'Foregrip';
  const foregripMount = box(body, gunmetal, 0.044, 0.020, 0.064, 0, -0.062, -0.54, 0.003);
  foregripMount.name = 'ForegripMount';

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.110, -0.22);
  body.add(cell);
  buildHeroMagazine(cell, 'tactical', {
    bodyMat: polymer, ribMat: darkMetal, trimMat: gunmetal, rubberMat: rubber,
    glassMat, coreMat: amberCore, auraMat: amberAura, grooveMat, brassMat: brass, copperMat: copper,
  }, { guideMat });

  const muzzleY = 0.020;
  tube(body, darkMetal, 0.021, 0.018, [0, muzzleY, -0.76], [0, muzzleY, -0.94], 16);
  tube(body, gunmetal, 0.027, 0.025, [0, muzzleY, -0.92], [0, muzzleY, -1.045], 14);
  for (let i = 0; i < 3; i++) {
    const portZ = -0.945 - i * 0.034;
    box(body, grooveMat, 0.056, 0.012, 0.016, 0, muzzleY, portZ, 0.001);
    mesh(body, new THREE.TorusGeometry(0.026, 0.0035, 8, 18), darkMetal, 0, muzzleY, portZ - 0.016);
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
    palmContact: new THREE.Vector3(-0.038, -0.138, 0.005),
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
// RIFLE 2: EQ-17 Luminous Heroic Rail Rifle (CF Thunderbolt Aesthetic)
// Pearl-White Chamfered Ceramic Split Armor + Titanium Chassis
// + Recessed Ice-Cyan Lightning Guide Lines + 7-Cell Crystal Energy Magazine
// ---------------------------------------------------------------------------
function buildRifleLuminous(body, clock, animated, overload) {
  const pearl = studioFinish(0xe6eef4, 0.18, 0.14, { surface: 9, strength: 0.07, bump: 0.06, clearcoat: 0.94, clearcoatRoughness: 0.07, reflection: 0.78, rimTint: 0x5ef2ff });
  const chrome = studioFinish(0xa9bfce, 0.18, 0.90, { surface: 1, strength: 0.14, bump: 0.18, reflection: 0.94, rimTint: 0x72f6ff });
  const titanium = studioFinish(0x28323d, 0.34, 0.72, { surface: 1, strength: 0.20, bump: 0.26, reflection: 0.68, rimTint: 0x4ae8ff });
  const carbon = studioFinish(0x1b222a, 0.42, 0.26, { surface: 2, strength: 0.30, bump: 0.38, reflection: 0.46 });
  const rubber = studioFinish(0x161c24, 0.78, 0.06, { surface: 7, strength: 0.22, bump: 0.44, reflection: 0.20 });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0c131b, roughness: 0.56, metalness: 0.62 });
  const glassMat = makeWindowGlass(0x10384e, 0.18);

  const coreMat = glowCoreMaterial(clock, 0x9cf8ff, 0x0ed4ff, 2.8, 1.95);
  const auraMat = glowAuraMaterial(clock, 0x20dcff, 0.42, 2.8);
  const guideMat = cfGuideLineMaterial(clock, overload, {
    colorA: 0x1ac8ff,
    colorB: 0x6ef6ff,
    colorCore: 0xf6ffff,
    speed: 1.85,
    intensity: 1.70,
  });
  const holoOptic = holoReticleMaterial(clock, 0x4ef6ff, 'plasma');
  const holoAmmo = holoPanelMaterial(clock, 0x48f2ff, 0);

  profile(body, titanium, [[-0.24, -0.056], [-0.20, 0.052], [0.76, 0.044], [0.80, -0.010], [0.42, -0.022], [0.16, -0.084], [-0.19, -0.084]], 0.072, 0, 0, 0, 0.005);
  box(body, titanium, 0.084, 0.046, 0.150, 0, -0.088, -0.210, 0.005);
  box(body, pearl, 0.090, 0.012, 0.158, 0, -0.106, -0.210, 0.0025);

  profile(body, pearl, [[-0.25, 0.026], [-0.15, 0.076], [0.68, 0.068], [0.84, 0.044], [0.80, 0.026], [0.46, 0.042], [-0.16, 0.042]], 0.086, 0, 0, 0, 0.006);
  const lowerHandguard = profile(body, pearl, [[0.18, -0.046], [0.48, -0.036], [0.82, -0.022], [0.86, -0.044], [0.74, -0.074], [0.34, -0.088], [0.14, -0.082]], 0.082, 0, 0, 0, 0.006);
  lowerHandguard.name = 'HandguardLower';

  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.22, -0.016], [-0.16, 0.050], [0.22, 0.050], [0.30, 0.018], [0.24, -0.042], [-0.18, -0.046]], 0.012, s * 0.042, 0, 0, 0.003);
    profile(body, pearl, [[0.34, 0.016], [0.42, 0.052], [0.78, 0.044], [0.82, 0.014], [0.76, -0.018], [0.40, -0.020]], 0.010, s * 0.040, 0, 0, 0.003);
    addGuideTrack(body, grooveMat, guideMat, s * 0.0485, [
      [0.20, 0.014],
      [0.02, 0.022],
      [-0.14, 0.010],
      [-0.28, 0.028],
      [-0.78, 0.022],
    ], 0.0044);
    addGuideTrack(body, grooveMat, guideMat, s * 0.0455, [
      [-0.36, -0.024],
      [-0.74, -0.018],
    ], 0.0032);
    for (let i = 0; i < 3; i++) {
      const vz = -0.44 - i * 0.115;
      box(body, grooveMat, 0.008, 0.014, 0.072, s * 0.044, 0.016, vz, 0.0015);
      addGlowTube(body, [s * 0.046, 0.016, vz + 0.028], [s * 0.046, 0.016, vz - 0.028], 0.0022, 0.0052, coreMat, auraMat, 8);
    }
  }
  for (const s of [-1, 1]) {
    addTopGuideTrack(body, grooveMat, guideMat, 0.076, [[s * 0.026, 0.16], [s * 0.024, -0.78]], 0.0030);
  }

  const receiverControls = addReceiverControls(body, { darkMetal: titanium, titanium: chrome, accentMat: chrome, halfW: 0.046 });

  box(body, titanium, 0.044, 0.012, 0.88, 0, 0.078, -0.24, 0.002);
  for (let i = 0; i < 16; i++) {
    box(body, chrome, 0.048, 0.006, 0.015, 0, 0.085, 0.15 - i * 0.052, 0.001);
  }

  const sightY = 0.156, sightZ = -0.05;
  box(body, titanium, 0.056, 0.020, 0.096, 0, 0.096, sightZ, 0.003);
  for (const s of [-1, 1]) {
    profile(body, pearl, [[-0.038, -0.008], [0.032, -0.008], [0.020, 0.032], [-0.024, 0.028]], 0.010, s * 0.030, 0.114, sightZ, 0.0025);
    addGlowTube(body, [s * 0.028, 0.112, sightZ + 0.020], [s * 0.028, 0.138, sightZ - 0.014], 0.0015, 0.0038, coreMat, auraMat, 8);
  }
  const floatingOptic = mesh(body, new THREE.PlaneGeometry(0.096, 0.084), holoOptic, 0, sightY, sightZ - 0.004);
  floatingOptic.renderOrder = 6;

  const ammoPanel = mesh(body, new THREE.PlaneGeometry(0.030, 0.056), holoAmmo, -0.048, 0.124, 0.145);
  ammoPanel.rotation.set(0.08, -0.48, -0.22);
  ammoPanel.renderOrder = 6;

  const muzzleY = 0.014;
  tube(body, titanium, 0.018, 0.016, [0, muzzleY, -0.76], [0, muzzleY, -1.03], 16);
  addGlowTube(body, [0, muzzleY + 0.018, -0.78], [0, muzzleY + 0.018, -1.02], 0.0022, 0.0054, coreMat, auraMat, 10);
  tube(body, chrome, 0.024, 0.022, [0, muzzleY, -0.94], [0, muzzleY, -1.06], 16);
  const muzzleRings = [];
  for (let i = 0; i < 2; i++) {
    const ringPivot = new THREE.Group();
    ringPivot.position.set(0, muzzleY, -0.965 - i * 0.055);
    const radius = 0.031 - i * 0.003;
    mesh(ringPivot, new THREE.TorusGeometry(radius, 0.0020, 8, 28), coreMat);
    const aura = mesh(ringPivot, new THREE.TorusGeometry(radius, 0.0052, 8, 28), auraMat);
    aura.renderOrder = 5;
    body.add(ringPivot);
    muzzleRings.push(ringPivot);
  }
  animated.push((t) => {
    muzzleRings.forEach((ring, idx) => {
      ring.rotation.z = t * (1.4 + idx * 0.6) * (idx % 2 ? -1 : 1);
      ring.scale.setScalar(1 + 0.035 * Math.sin(t * 3.2 - idx * 1.1) + overload.value * 0.14);
    });
  });

  tube(body, chrome, 0.019, 0.019, [0, 0.022, 0.20], [0, 0.022, 0.46], 16);
  const stShape = new THREE.Shape();
  [[-0.27, 0.048], [-0.51, 0.038], [-0.53, -0.110], [-0.45, -0.110], [-0.29, -0.022]].forEach((p, i) => (i ? stShape.lineTo(...p) : stShape.moveTo(...p)));
  stShape.closePath();
  const stHole = new THREE.Path();
  [[-0.35, 0.010], [-0.46, 0.010], [-0.46, -0.068]].forEach((p, i) => (i ? stHole.lineTo(...p) : stHole.moveTo(...p)));
  stHole.closePath();
  stShape.holes.push(stHole);
  const stGeo = new THREE.ExtrudeGeometry(stShape, { depth: 0.050, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
  stGeo.translate(0, 0, -0.025);
  const stMesh = mesh(body, stGeo, pearl, 0, 0, 0);
  stMesh.rotation.y = Math.PI / 2;
  box(body, rubber, 0.052, 0.144, 0.018, 0, -0.036, 0.532, 0.003);

  const rightSocket = addPistolGripAndTrigger(body, carbon, titanium, chrome, { zShift: 0, topY: -0.084, metalMat: chrome, detailed: true });

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.112, -0.21);
  body.add(cell);
  buildHeroMagazine(cell, 'luminous', {
    bodyMat: carbon, ribMat: pearl, trimMat: chrome, rubberMat: titanium,
    glassMat, coreMat, auraMat, grooveMat, brassMat: chrome, copperMat: chrome,
  }, { guideMat });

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
    palmContact: new THREE.Vector3(-0.038, -0.142, 0.005),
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
// RIFLE 3: EQ-17 Shadow Stealth Bullpup (CF Dark Knight Aesthetic)
// Satin 2x2 Carbon-Fiber Faceted Bullpup + Anodized Bronze Brackets
// + Stepped Crimson Guide Filaments + Hero Bullpup Rail-Slug Magazine
// ---------------------------------------------------------------------------
function buildRifleShadow(body, clock, animated, overload) {
  const carbon = studioFinish(0x323b48, 0.32, 0.30, { surface: 2, strength: 0.36, bump: 0.42, clearcoat: 0.40, clearcoatRoughness: 0.20, reflection: 0.62, rimTint: 0xff5a66 });
  const obsidian = studioFinish(0x252c36, 0.46, 0.48, { surface: 0, strength: 0.22, bump: 0.32, reflection: 0.50, rimTint: 0xff6b78 });
  const titanium = studioFinish(0x5c6878, 0.26, 0.82, { surface: 1, strength: 0.22, bump: 0.28, reflection: 0.86, rimTint: 0xff7870 });
  const bronze = studioFinish(0xc45a46, 0.28, 0.80, { surface: 1, strength: 0.18, bump: 0.22, reflection: 0.82, warmTint: 0xffa082 });
  const rubber = studioFinish(0x1c2128, 0.80, 0.05, { surface: 7, strength: 0.24, bump: 0.48, reflection: 0.18 });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0c0f14, roughness: 0.60, metalness: 0.55 });
  const glassMat = makeWindowGlass(0x241418, 0.22);

  const redCore = glowCoreMaterial(clock, 0xffebd0, 0xff2838, 2.6, 1.85);
  const redAura = glowAuraMaterial(clock, 0xff2b38, 0.38, 2.6);
  const guideMat = cfGuideLineMaterial(clock, overload, {
    colorA: 0xd91834,
    colorB: 0xff5838,
    colorCore: 0xfff0dc,
    speed: 1.75,
    intensity: 1.65,
  });
  const holoStealth = holoReticleMaterial(clock, 0xff3b4a, 'stealth');

  profile(body, obsidian, [[-0.44, -0.068], [-0.42, 0.052], [0.58, 0.064], [0.68, 0.028], [0.65, -0.052], [0.24, -0.082], [-0.38, -0.092]], 0.076, 0, 0, 0, 0.006);
  profile(body, carbon, [[-0.46, 0.012], [-0.36, 0.070], [0.60, 0.072], [0.70, 0.040], [0.64, -0.008], [-0.34, -0.014]], 0.086, 0, 0, 0, 0.006);
  box(body, rubber, 0.074, 0.146, 0.020, 0, -0.022, 0.455, 0.004);
  box(body, titanium, 0.084, 0.042, 0.142, 0, -0.090, 0.240, 0.004);

  for (const s of [-1, 1]) {
    profile(body, carbon, [[-0.36, -0.040], [-0.26, 0.050], [0.06, 0.050], [0.16, 0.014], [0.06, -0.040], [-0.30, -0.048]], 0.012, s * 0.043, 0, 0, 0.003);
    box(body, bronze, 0.008, 0.024, 0.064, s * 0.047, -0.014, 0.24, 0.002);
    addGuideTrack(body, grooveMat, guideMat, s * 0.0495, [
      [0.34, 0.026],
      [0.06, 0.028],
      [-0.08, 0.006],
      [-0.64, 0.010],
    ], 0.0044);
    for (let i = 0; i < 4; i++) {
      const vz = -0.30 - i * 0.082;
      box(body, grooveMat, 0.008, 0.014, 0.052, s * 0.044, 0.036, vz, 0.0015);
      box(body, titanium, 0.010, 0.018, 0.012, s * 0.046, 0.010, vz, 0.0015);
    }
  }
  for (const s of [-1, 1]) {
    addTopGuideTrack(body, grooveMat, guideMat, 0.075, [[s * 0.026, 0.24], [s * 0.026, -0.64]], 0.0028);
  }

  const receiverControls = addReceiverControls(body, { darkMetal: obsidian, titanium, accentMat: bronze, zShift: -0.11, halfW: 0.045, isBullpup: true });

  box(body, obsidian, 0.028, 0.030, 0.094, -0.058, 0.028, -0.58, 0.003);
  addGlowTube(body, [-0.062, 0.028, -0.625], [-0.062, 0.028, -0.645], 0.0030, 0.0072, redCore, redAura, 8);

  box(body, obsidian, 0.046, 0.014, 0.86, 0, 0.078, -0.20, 0.0025);
  for (let i = 0; i < 15; i++) box(body, titanium, 0.050, 0.007, 0.016, 0, 0.086, 0.18 - i * 0.054, 0.0012);
  box(body, bronze, 0.058, 0.014, 0.034, 0, 0.080, 0.16, 0.002);

  const sightY = 0.154, sightZ = -0.05;
  box(body, obsidian, 0.058, 0.024, 0.118, 0, 0.100, sightZ, 0.003);
  const sOut = [[-0.038, -0.032], [-0.033, 0.024], [-0.016, 0.038], [0.016, 0.038], [0.033, 0.024], [0.038, -0.032]];
  const sIn = [[-0.026, -0.020], [0.026, -0.020], [0.023, 0.016], [0.012, 0.026], [-0.012, 0.026], [-0.023, 0.016]];
  const sShape = new THREE.Shape();
  sOut.forEach((p, i) => (i ? sShape.lineTo(...p) : sShape.moveTo(...p))); sShape.closePath();
  const sHole = new THREE.Path();
  sIn.forEach((p, i) => (i ? sHole.lineTo(...p) : sHole.moveTo(...p))); sHole.closePath();
  sShape.holes.push(sHole);
  const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: 0.048, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 2 });
  sGeo.translate(0, 0, -0.024);
  mesh(body, sGeo, carbon, 0, sightY, sightZ).rotation.x = -0.06;
  const holoMesh = mesh(body, new THREE.PlaneGeometry(0.054, 0.048), holoStealth, 0, sightY, sightZ + 0.006);
  holoMesh.renderOrder = 5;

  const rightSocket = addPistolGripAndTrigger(body, rubber, carbon, titanium, { zShift: -0.11, topY: -0.082, metalMat: bronze, detailed: true });
  const foregrip = tube(body, rubber, 0.021, 0.019, [0, -0.058, -0.48], [0, -0.186, -0.465], 16);
  foregrip.name = 'Foregrip';
  const foregripMount = box(body, titanium, 0.044, 0.020, 0.066, 0, -0.062, -0.48, 0.003);
  foregripMount.name = 'ForegripMount';

  const cell = new THREE.Group();
  const cellRest = new THREE.Vector3(0, -0.115, 0.24);
  body.add(cell);
  buildHeroMagazine(cell, 'shadow', {
    bodyMat: carbon, ribMat: obsidian, trimMat: bronze, rubberMat: rubber,
    glassMat, coreMat: redCore, auraMat: redAura, grooveMat, brassMat: titanium, copperMat: bronze,
  }, { guideMat });

  const muzzleY = 0.018;
  tube(body, titanium, 0.022, 0.020, [0, muzzleY, -0.66], [0, muzzleY, -0.80], 16);
  box(body, obsidian, 0.044, 0.046, 0.175, 0, muzzleY, -0.885, 0.005);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      box(body, titanium, 0.006, 0.018, 0.016, s * 0.023, muzzleY, -0.835 - i * 0.036, 0.0012);
    }
    addGuideTrack(body, grooveMat, guideMat, s * 0.0225, [[-0.81, muzzleY], [-0.96, muzzleY]], 0.0028);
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
    palmContact: new THREE.Vector3(-0.038, -0.142, 0.008),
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
    palmContact: new THREE.Vector3(-0.052, -0.105, 0.005),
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
    palmContact: new THREE.Vector3(-0.051, -0.102, 0.005),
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
    palmContact: new THREE.Vector3(-0.051, -0.105, 0.015),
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
