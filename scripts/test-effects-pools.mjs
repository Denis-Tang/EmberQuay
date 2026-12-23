import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEffects } from '../src/effects.js';

const make = (options) => {
  const scene = new THREE.Scene();
  const effects = createEffects(scene, options);
  const group = scene.children[0];
  const meshes = group.children.filter((child) => child.isInstancedMesh);
  const mist = group.children.filter((child) => child.isPoints);
  assert.equal(meshes.length, 5);
  assert.equal(mist.length, 16);
  return { effects, group, meshes, mist };
};

const optimized = make();
const reference = make({ reference: true });
const origin = new THREE.Vector3(0, 1, 0);
const target = new THREE.Vector3(0, 1, 10);
const normal = new THREE.Vector3(0, 1, 0);
let checks = 0;

function verify(label, expected) {
  assert.deepEqual(optimized.group.children.map((c) => c.type), reference.group.children.map((c) => c.type), label);
  for (let i = 0; i < 5; i++) {
    const a = optimized.meshes[i], b = reference.meshes[i];
    assert.equal(a.count, b.count, label);
    assert.equal(a.geometry.type, b.geometry.type, label);
    for (const key of ['type', 'opacity', 'transparent', 'depthWrite', 'blending', 'side', 'polygonOffset', 'polygonOffsetFactor', 'metalness', 'roughness']) {
      assert.equal(a.material[key], b.material[key], `${label}: material ${key}`);
    }
    assert.equal(a.material.color.getHex(), b.material.color.getHex(), label);
    assert.deepEqual(a.instanceMatrix.array, b.instanceMatrix.array, `${label}: matrices`);
    assert.deepEqual(a.instanceColor?.array, b.instanceColor?.array, `${label}: colors`);
    let drawable = 0;
    for (let j = 0; j < a.count; j++) {
      const m = a.instanceMatrix.array, k = j * 16;
      if (m[k] || m[k + 1] || m[k + 2] || m[k + 4] || m[k + 5] || m[k + 6] || m[k + 8] || m[k + 9] || m[k + 10]) drawable++;
    }
    assert.equal(a.visible, drawable > 0, `${label}: pool ${i} visibility`);
    assert.equal(b.visible, true, `${label}: reference pool ${i}`);
    if (expected) assert.equal(drawable, expected[i], `${label}: pool ${i} drawable count`);
  }
  for (let i = 0; i < 16; i++) {
    const a = optimized.mist[i], b = reference.mist[i];
    assert.equal(a.visible, b.visible, label);
    assert.deepEqual(a.position.toArray(), b.position.toArray(), label);
    assert.equal(a.material.opacity, b.material.opacity, label);
    assert.equal(a.material.size, b.material.size, label);
  }
  checks++;
}

// Give each implementation the same random sequence without changing the caller's RNG.
function run(method, ...args) {
  const random = Math.random;
  try {
    for (const instance of [optimized, reference]) {
      let seed = 123456789;
      Math.random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
      instance.effects[method](...args);
    }
  } finally {
    Math.random = random;
  }
}

verify('initial', [0, 0, 0, 0, 0]);
run('tracer', origin, target);
run('impact', origin, normal);
run('casing', origin, normal);
run('impact', origin, normal, true);
verify('spawn', [1, 7, 8, 1, 1]);
assert.equal(optimized.mist.filter((m) => m.visible).length, 1);
run('update', 0.1);
verify('active update', [0, 7, 8, 1, 1]);
run('update', 2);
verify('expired', [0, 0, 0, 0, 1]);
assert.equal(optimized.mist.filter((m) => m.visible).length, 0);

// Overflow all rings, including a zero-length tracer overwriting a live slot.
for (let i = 0; i < 40; i++) run('tracer', origin, target);
for (let i = 0; i < 50; i++) run('casing', origin, normal);
for (let i = 0; i < 35; i++) run('impact', origin, normal);
for (let i = 0; i < 20; i++) run('impact', origin, normal, true);
verify('ring overflow', [32, 128, 160, 48, 30]);
assert.equal(optimized.mist.filter((m) => m.visible).length, 16);
run('tracer', origin, origin);
verify('degenerate overwrite', [31, 128, 160, 48, 30]);
run('update', 2);
verify('overflow expired', [0, 0, 0, 0, 30]);
run('reset');
verify('reset', [0, 0, 0, 0, 0]);
assert.equal(optimized.mist.filter((m) => m.visible).length, 0);
run('tracer', origin, origin);
verify('degenerate empty', [0, 0, 0, 0, 0]);
run('impact', origin, normal);
run('casing', origin, normal);
run('tracer', origin, target, true);
verify('reuse after reset', [1, 7, 8, 1, 1]);
run('reset');
verify('second reset', [0, 0, 0, 0, 0]);

// Mixed calibers share the same ring. Rotation must preserve each casing's size.
run('casing', origin, normal, .16);
run('casing', origin, normal);
for (const dt of [0, .033, .1]) {
  run('update', dt);
  const scales = [];
  for (let i = 0; i < 48; i++) {
    const matrix = new THREE.Matrix4();
    optimized.meshes[3].getMatrixAt(i, matrix);
    const scale = new THREE.Vector3().setFromMatrixScale(matrix);
    if (scale.x) scales.push(scale.toArray().map(x => +x.toFixed(3)));
  }
  assert.deepEqual(scales, [[.16,.16,.16],[1,1,1]]);
}
run('reset');

// Sniper-exclusive lingering air ballistic trail pool verification (zero-GC, depthTest:true, 3 skin palettes).
const trailGroupOpt = optimized.group.getObjectByName('SniperBallisticTrails');
const trailGroupRef = reference.group.getObjectByName('SniperBallisticTrails');
assert.ok(trailGroupOpt && trailGroupRef, 'sniper trail pool group must be pre-allocated');
assert.equal(trailGroupOpt.children.length, 6, 'fixed-size pool of 6 sniper trail slots');
assert.equal(trailGroupOpt.visible, false, 'sniper trail pool hidden when idle');

// Verify every sniper trail material strictly enforces depthTest:true & depthWrite:false (no wall clipping).
let checkedTrailMats = 0;
trailGroupOpt.traverse((obj) => {
  if (obj.isMesh && obj.material) {
    assert.equal(obj.material.depthTest, true, 'sniper trail must keep depthTest:true to never clip through walls');
    assert.equal(obj.material.depthWrite, false, 'sniper trail must keep depthWrite:false');
    checkedTrailMats++;
  }
});
assert.ok(checkedTrailMats >= 6 * 7, `expected all pooled trail meshes checked, got ${checkedTrailMats}`);

// Degenerate shot is safely ignored.
assert.equal(optimized.effects.spawnSniperTrail(origin, origin, 'luminous'), false);
assert.equal(trailGroupOpt.visible, false);

// Spawn across all 3 skins and verify distinct palette colors + active visibility.
const endA = new THREE.Vector3(0, 1.6, -28);
const endB = new THREE.Vector3(-2.5, 1.6, -36);
const endC = new THREE.Vector3(1.2, 4.2, -50);
run('spawnSniperTrail', origin, endA, 'tactical');
run('spawnSniperTrail', origin, endB, 'luminous');
run('spawnSniperTrail', origin, endC, 'shadow');
assert.equal(trailGroupOpt.visible, true);
assert.equal(trailGroupOpt.children.filter((c) => c.visible).length, 3);
const accentColors = [0, 1, 2].map((i) => {
  const mesh = trailGroupOpt.children[i].children[0].children[0];
  return mesh.material.uniforms.uAccentCol.value.getHex();
});
assert.equal(new Set(accentColors).size, 3, 'all 3 sniper skins must map to distinct air trail accent colors');

// Lifespan 0.85~1.0s: still lingering at 0.50s, cleanly expired at 1.05s.
run('update', 0.50);
assert.equal(trailGroupOpt.children.filter((c) => c.visible).length, 3, 'sniper trails must still linger at 0.50s');
run('update', 0.55);
assert.equal(trailGroupOpt.children.filter((c) => c.visible).length, 0, 'sniper trails must expire by 1.05s');
assert.equal(trailGroupOpt.visible, false, 'sniper trail group must hide after expiration');

// Pool ring overflow keeps exact child count (zero scene-graph allocation).
for (let i = 0; i < 10; i++) run('spawnSniperTrail', origin, endB, i % 2 ? 'luminous' : 'shadow');
assert.equal(trailGroupOpt.children.length, 6, 'overflow must reuse fixed pool without growing scene graph');
assert.equal(trailGroupOpt.children.filter((c) => c.visible).length, 6);
run('reset');
assert.equal(trailGroupOpt.children.filter((c) => c.visible).length, 0, 'reset must clear all sniper trails');
assert.equal(trailGroupOpt.visible, false);

// Disposal releases every InstancedMesh instance buffer in effects.js and weapon-fx.js disposeObject3D().
const { disposeObject3D } = await import('../src/weapon-fx.js');
const disposedPools = [];
for (const mesh of optimized.meshes) {
  const orig = mesh.dispose.bind(mesh);
  mesh.dispose = () => { disposedPools.push(mesh); orig(); };
}
optimized.effects.dispose();
assert.equal(disposedPools.length, 5, 'effects.dispose() must call dispose() on all 5 InstancedMesh pools');

const holder = new THREE.Group();
const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 4);
let instDisposed = 0;
const origInst = inst.dispose.bind(inst);
inst.dispose = () => { instDisposed++; origInst(); };
holder.add(inst);
disposeObject3D(holder);
assert.equal(instDisposed, 1, 'disposeObject3D() must call dispose() on InstancedMesh children');

console.log(`effects pools: ${checks} states + sniper trail pool + InstancedMesh disposal verified`);
