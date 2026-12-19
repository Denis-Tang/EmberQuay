import * as THREE from 'three';
import rifleMeshes from './rifle-meshes.js';
import { coatedOpticGlass, craftFinish, holoReticleMaterial } from './weapon-craft.js';

const styles = {
  tactical: {
    cellRest: [0, -0.110, -0.220], nozzle: [0, 0.020, -1.045],
    optic: { y: 0.152, z: -0.040, glassTint: 0x0b3634, rimTint: 0x38f2d8, opacity: 0.25, tint: 0x45ffcf, mode: 'carbine' },
    boltSlapTarget: [-0.082, 0.036, -0.164],
    leftSocket: {
      mode: 'foregrip', palmTarget: [-0.02480, -0.15110, -0.50432], thumbRest: [0.0163, -0.1233, -0.5193],
      wristForward: [0.39751, 0.14059, -0.90676], wristDorsal: [-0.91547, -0.00649, -0.40233],
      forendWidth: 0.044, forendHeight: 0.125, shoulderHint: [-0.28, -0.35, 0.18],
    },
    reloadSocket: { grabOffset: [-0.052, -0.142, 0.005], palmContact: [-0.038, -0.138, -0.017], dropOffset: [-0.08, -0.26, 0.045], pullTiltZ: -0.36 },
    flashColors: { inner: 0xfff0c0, outer: 0xff6e1e, light: 0xffaa56 },
  },
  luminous: {
    cellRest: [0, -0.112, -0.210], nozzle: [0, 0.014, -1.062],
    optic: { y: 0.156, z: -0.050, glassTint: 0x0a2c44, rimTint: 0x4ef6ff, opacity: 0.20, tint: 0x4ef6ff, mode: 'plasma' },
    boltSlapTarget: [-0.084, 0.036, -0.164],
    leftSocket: {
      mode: 'handguard', palmTarget: [-0.03102, -0.08722, -0.54744], thumbRest: [-0.0494, -0.0436, -0.6384],
      wristForward: [0.81027, -0.08305, -0.58014], wristDorsal: [-0.11915, -0.99258, -0.02432],
      forendWidth: 0.082, forendHeight: 0.052, shoulderHint: [-0.30, -0.35, 0.16],
    },
    reloadSocket: { grabOffset: [-0.052, -0.144, 0.005], palmContact: [-0.038, -0.142, -0.017], dropOffset: [-0.08, -0.26, 0.045], pullTiltZ: -0.36 },
    flashColors: { inner: 0xf4ffff, outer: 0x24dcff, light: 0x45e8ff },
  },
  shadow: {
    cellRest: [0, -0.115, 0.240], nozzle: [0, 0.018, -0.9725],
    optic: { y: 0.154, z: -0.050, glassTint: 0x280c14, rimTint: 0xff4656, opacity: 0.24, tint: 0xff3b4a, mode: 'stealth' },
    boltSlapTarget: [-0.117, 0.036, -0.284],
    gripZ: -0.11,
    leftSocket: {
      mode: 'foregrip', palmTarget: [-0.02206, -0.15194, -0.44663], thumbRest: [0.0172, -0.0917, -0.4592],
      wristForward: [0.37147, 0.16088, -0.91440], wristDorsal: [-0.92002, -0.06860, -0.38583],
      forendWidth: 0.044, forendHeight: 0.125, shoulderHint: [-0.28, -0.36, 0.22],
    },
    reloadSocket: { grabOffset: [-0.052, -0.145, 0.008], palmContact: [-0.038, -0.142, -0.006], dropOffset: [-0.09, -0.25, 0.05], pullTiltZ: -0.34 },
    flashColors: { inner: 0xffecd0, outer: 0xff2838, light: 0xff5a48 },
  },
};

const vec = (values) => new THREE.Vector3(...values);
const socket = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Array.isArray(value) ? vec(value) : value]));

function addOptic(body, clock, { y, z, glassTint, rimTint, opacity, tint, mode }) {
  // Only these game shader planes are missing from the Blender export.
  const plasma = mode === 'plasma';
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(plasma ? 0.046 : 0.050, plasma ? 0.042 : 0.044),
    coatedOpticGlass(glassTint, rimTint, opacity));
  lens.name = 'OpticGlass';
  lens.position.set(0, y - (plasma ? 0.010 : 0), z - 0.006);
  if (!plasma) lens.rotation.x = -0.05;
  lens.renderOrder = plasma ? 5 : 4;

  const reticle = new THREE.Mesh(new THREE.PlaneGeometry(plasma ? 0.088 : 0.052, plasma ? 0.076 : 0.046),
    holoReticleMaterial(clock, tint, mode));
  reticle.name = 'OpticReticle';
  reticle.position.set(0, y, z + (plasma ? -0.004 : 0.004));
  reticle.renderOrder = lens.renderOrder + 1;
  body.add(lens, reticle);
}

function meshMaterial({ mat, color, metal, rough, alpha = 1, emission, strength }, clock, overload) {
  // Blender supplies linear RGB; do not decode it as sRGB or reapply Blender's grain.
  const base = new THREE.Color().fromArray(color);
  const material = craftFinish(base, rough, metal, { strength: 0, bump: 0, reflection: 0.28 + 0.48 * metal });
  material.name = mat;
  if (alpha < 1) {
    material.opacity = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
  }
  if (strength > 0 && emission.some((channel) => channel > 0)) {
    material.emissive.fromArray(emission);
    material.emissiveIntensity = strength;
    // Let viewmodel.artGlow toggle only the emitted light, never the solid insert or optic.
    // The modeled light stays steady at rest; firing raises it gently as overload decays.
    material.uniforms = { clock, enabled: { value: 1 }, uRifleOverload: overload };
    const compileFinish = material.onBeforeCompile;
    const finishKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `${finishKey}-rifle-emissive`;
    material.onBeforeCompile = (shader, renderer) => {
      compileFinish(shader, renderer);
      shader.uniforms.uRifleGlow = material.uniforms.enabled;
      shader.uniforms.uRifleOverload = material.uniforms.uRifleOverload;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uRifleGlow, uRifleOverload;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance *= uRifleGlow * (1.0 + 0.12 * uRifleOverload);`);
    };
  }
  return material;
}

function mergeGeometry(chunks, origin) {
  const positionCount = chunks.reduce((n, chunk) => n + chunk.positions.length, 0);
  const indexCount = chunks.reduce((n, chunk) => n + chunk.indices.length, 0);
  const positions = new Float32Array(positionCount);
  const indices = positionCount / 3 > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  let p = 0, i = 0;
  for (const chunk of chunks) {
    positions.set(chunk.positions, p);
    for (let j = 0; j < chunk.indices.length; j++) indices[i++] = chunk.indices[j] + p / 3;
    p += chunk.positions.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  if (origin.lengthSq() !== 0) geometry.translate(-origin.x, -origin.y, -origin.z);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildRifleArt(body, style, clock, animated, overload) {
  if (!Object.hasOwn(styles, style)) style = 'tactical';
  const data = styles[style];
  const cellRest = vec(data.cellRest);
  const cell = new THREE.Group();
  const chargingHandle = new THREE.Group();
  chargingHandle.name = 'ChargingHandle';
  body.add(cell, chargingHandle);

  const parts = new Map([
    ['MagCoreBody', { parent: cell, origin: cellRest }],
    ['cell', { parent: cell, origin: cellRest }],
    ['PistolGrip', { parent: body, origin: body.position }],
    ['Trigger', { parent: body, origin: body.position }],
    ['body', { parent: body, origin: body.position }],
    ['chargingHandle', { parent: chargingHandle, origin: chargingHandle.position }],
  ]);
  if (style === 'luminous') {
    for (let idx = 0; idx < 2; idx++) {
      const ring = new THREE.Group();
      ring.name = `MuzzleRing${idx}`;
      ring.position.set(0, data.nozzle[1], -0.968 - idx * 0.054);
      parts.set(`muzzleRing${idx}`, { parent: ring, origin: ring.position });
      body.add(ring);
      animated.push((t) => {
        ring.rotation.z = t * (1.2 + idx * 0.5) * (idx % 2 ? -1 : 1);
        ring.scale.setScalar(1 + 0.022 * Math.sin(t * 3.0 - idx * 1.1) + overload.value * 0.10);
      });
    }
  }

  const batches = new Map();
  for (const entry of rifleMeshes[style]) {
    const part = entry.part === 'pistolGrip' ? 'PistolGrip' : entry.part;
    if (!parts.has(part)) throw new Error(`EQ-17 ${style}: unknown mesh part ${part}`);
    if (!batches.has(part)) batches.set(part, new Map());
    const materials = batches.get(part);
    if (!materials.has(entry.mat)) materials.set(entry.mat, []);
    materials.get(entry.mat).push(entry);
  }

  // Insert the magazine core first: viewmodel binds left-hand contact shading to cell.children[0].
  for (const [part, { parent, origin }] of parts) {
    const materials = batches.get(part);
    if (!materials) throw new Error(`EQ-17 ${style}: missing mesh part ${part}`);
    for (const chunks of materials.values()) {
      const geometry = mergeGeometry(chunks, origin);
      const material = meshMaterial(chunks[0], clock, overload);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = ['MagCoreBody', 'PistolGrip', 'Trigger'].includes(part) ? part : `${part}: ${material.name}`;
      if (material.transparent) mesh.renderOrder = 4;
      parent.add(mesh);
    }
  }
  addOptic(body, clock, data.optic);

  const z = data.gripZ ?? 0;
  const rightSocket = {
    beavertail: new THREE.Vector3(0, -0.126, 0.160 + z),
    palmTarget: new THREE.Vector3(0.020, -0.174, 0.148 + z),
    trigger: new THREE.Vector3(0, -0.128, 0.062 + z),
    gripAxis: new THREE.Vector3(0, -0.96, 0.28).normalize(),
    gripWidth: 0.042,
    gripDepth: 0.056,
    shoulderHint: new THREE.Vector3(0.24, -0.36, 0.56 + z * 0.5),
  };
  const triggerFace = new THREE.Object3D();
  triggerFace.name = 'TriggerFace';
  triggerFace.position.copy(rightSocket.trigger);
  body.add(triggerFace);
  const leftSocket = socket(data.leftSocket);
  return {
    cell,
    cellRest,
    sightY: data.optic.y,
    nozzle: vec(data.nozzle),
    leftRest: leftSocket.palmTarget.clone(),
    rightGrip: rightSocket.palmTarget.clone(),
    rightSocket,
    leftSocket,
    reloadSocket: socket(data.reloadSocket),
    chargingHandle,
    boltSlapTarget: vec(data.boltSlapTarget),
    flashColors: { ...data.flashColors },
    animated,
  };
}
