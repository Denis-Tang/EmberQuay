// Node-only render workload soak: node --test scripts/test-finisher-soak.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Matrix4, Vector3 } from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { KILL_FX_ARCHETYPES, createKillFinisherSystem } from '../src/kill-fx.js';

test('a finisher triggered by a corpse callback cannot double-pack the instance buffers', t => {
  const fx = createKillFinisherSystem(new Group(), { maxConcurrent: 3 });
  t.after(() => fx.dispose());
  const burst = { archetypeId: 'cyber_derez', head: true };
  let callbacks = 0;
  fx.trigger({ ...burst, onCorpseHide() { callbacks++; fx.trigger(burst); } });
  fx.trigger(burst);
  fx.trigger(burst);
  fx.update(.149);
  fx.update(.020);
  assert.equal(callbacks, 1);
  let submitted = 0;
  for (const mesh of fx.warmupMeshes.filter(m => m.isInstancedMesh && m.visible)) {
    assert.ok(mesh.count <= mesh.instanceMatrix.count, `${mesh.name} overflow: ${mesh.count}`);
    submitted += mesh.count;
    for (const attr of [mesh.instanceMatrix, mesh.geometry.getAttribute('aTint')]) {
      assert.deepEqual(attr.updateRanges, [{ start: 0, count: mesh.count * attr.itemSize }]);
    }
  }
  assert.ok(submitted > 0);
  assert.equal(submitted, fx.getStats().activeParticles);
});

test('20 minutes of overlapping finishers submit and upload only live particles', t => {
  const root = new Group();
  const fx = createKillFinisherSystem(root);
  t.after(() => fx.dispose());
  const pools = fx.warmupMeshes.filter(mesh => mesh.isInstancedMesh);
  let bytes = 0;
  // Exercise Three's real range/dirty-version handling without a browser or GPU.
  const attributes = WebGLAttributes({
    createBuffer: () => ({}), bindBuffer() {}, bufferData() {},
    bufferSubData(_target, _offset, array, _start, count = array.length) {
      bytes += count * array.BYTES_PER_ELEMENT;
    },
  });
  const arrayBuffer = 0x8892;
  for (const mesh of pools) {
    attributes.update(mesh.instanceMatrix, arrayBuffer);
    attributes.update(mesh.geometry.getAttribute('aTint'), arrayBuffer);
  }
  const position = new Vector3(), camera = new Vector3(0, 1.6, 8);
  let kills = 0, corpsesHidden = 0, live = 0, submitted = 0, peakSubmitted = 0;
  let inactiveInPrefix = 0, liveMismatchFrames = 0;
  const fps = 60;
  for (let frame = 0; frame < 20 * 60 * fps; frame++) {
    // Regularly overlap effects and mix all styles. A six-kill burst every
    // 30 seconds exercises every slot without relying on elapsed wall time.
    const burst = frame % (30 * fps) === 0 ? 6 : frame % 54 === 0 ? 1 : 0;
    for (let i = 0; i < burst; i++) {
      const archetypeId = KILL_FX_ARCHETYPES[kills % KILL_FX_ARCHETYPES.length].id;
      position.set((kills % 7) - 3, 0, -3);
      fx.trigger({ archetypeId, position, cameraPosition: camera, head: kills % 2 === 0,
        streak: kills % 5 + 1, onCorpseHide: () => corpsesHidden++ });
      kills++;
    }
    fx.update(1 / fps, camera);
    const { activeParticles } = fx.getStats();
    let instances = 0;
    for (const mesh of pools) {
      if (!mesh.visible) continue;
      instances += mesh.count;
      const tint = mesh.geometry.getAttribute('aTint');
      for (let i = 0; i < mesh.count; i++) {
        if (tint.getW(i) < .004) inactiveInPrefix++;
      }
      attributes.update(mesh.instanceMatrix, arrayBuffer);
      attributes.update(tint, arrayBuffer);
    }
    if (instances !== activeParticles) liveMismatchFrames++;
    live += activeParticles;
    submitted += instances;
    peakSubmitted = Math.max(peakSubmitted, instances);
  }
  fx.update(2, camera);
  t.diagnostic(JSON.stringify({ frames: 20 * 60 * fps, kills, corpsesHidden, live, submitted, bytes,
    peakSubmitted, inactiveInPrefix, liveMismatchFrames }));
  assert.ok(corpsesHidden > 1000, 'the workload exercised real corpse callbacks');
  assert.equal(fx.getStats().activeCount, 0);
  assert.ok(pools.every(mesh => !mesh.visible));
  assert.equal(liveMismatchFrames, 0);
  assert.equal(inactiveInPrefix, 0);
  assert.equal(submitted, live);
  assert.equal(bytes, live * (16 + 4) * Float32Array.BYTES_PER_ELEMENT);
  const matrix = new Matrix4(), zeroScale = new Matrix4().makeScale(0, 0, 0);
  for (const mesh of pools) {
    assert.equal(mesh.count, 1, 'warmup can still issue a non-empty draw for each hidden pool');
    mesh.getMatrixAt(0, matrix);
    assert.deepEqual(matrix.elements, zeroScale.elements, 'idle warmup instance is not shown');
    assert.equal(mesh.geometry.getAttribute('aTint').getW(0), 0);
  }
});
