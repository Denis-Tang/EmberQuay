// Batched world geometry is written into typed arrays; positions must equal the former plain-array
// path rounded to float32 once, colors are float32 values packed to 16 bits, and index width is chosen like three's setIndex(Array).
// Run: node --test scripts/test-world-batches.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { worldKit } from '../src/world-kit.js';

function batches(build) {
  const scene = new T.Scene(), kit = worldKit(scene, { paintTexture: () => null });
  build(kit);
  kit.flush();
  return kit.world.children.filter(child => child.isMesh);
}

test('a transformed box batch equals the plain-array reference, rounded to float32 once', () => {
  const [mesh] = batches(kit => kit.mesh(new T.BoxGeometry(1, 1, 1), 2, 1.5, -3, .4, 1.2, .7, .1, .9, -.2, 0x8a7a66, 'metal'));
  const matrix = new T.Matrix4().compose(new T.Vector3(2, 1.5, -3),
    new T.Quaternion().setFromEuler(new T.Euler(.1, .9, -.2)), new T.Vector3(.4, 1.2, .7));
  const reference = new T.BoxGeometry(1, 1, 1).applyMatrix4(matrix);
  const geometry = mesh.geometry, plain = [];
  const p = new T.Vector3();
  for (let i = 0; i < reference.attributes.position.count; i++) {
    p.fromBufferAttribute(new T.BoxGeometry(1, 1, 1).attributes.position, i).applyMatrix4(matrix);
    plain.push(p.x, p.y, p.z);
  }
  assert.ok(geometry.attributes.position.array instanceof Float32Array);
  assert.deepEqual([...geometry.attributes.position.array], [...Float32Array.from(plain)]);
  // Colors in [0,1] are stored as normalized 16-bit integers, quantized from the float32 batch value.
  const color = new T.Color(0x8a7a66), stored = geometry.attributes.color;
  assert.ok(stored.array instanceof Uint16Array && stored.normalized);
  assert.deepEqual([...stored.array.slice(0, 3)], [...Float32Array.of(color.r, color.g, color.b)].map(v => Math.round(v * 65535)));
  assert.deepEqual([...geometry.index.array], [...reference.index.array]);
});

test('index width follows three: 16-bit below index 65535, 32-bit from it', () => {
  const box = new T.BoxGeometry(1, 1, 1); // 24 vertices per copy
  for (const [copies, Type] of [[2730, Uint16Array], [2731, Uint32Array]]) {
    const [mesh] = batches(kit => { for (let i = 0; i < copies; i++) kit.mesh(box, 1, 0, 1, 1, 1, 1, 0, 0, 0, 0x777777, 'metal'); });
    const indices = mesh.geometry.index.array;
    assert.ok(indices instanceof Type, `${copies} copies → ${indices.constructor.name}`);
    const viaArray = new T.BufferGeometry();
    viaArray.setIndex(Array.from(indices));
    assert.equal(viaArray.index.array.constructor, Type, 'same choice as setIndex(Array)');
    assert.equal(mesh.geometry.attributes.position.count, copies * 24);
  }
});
