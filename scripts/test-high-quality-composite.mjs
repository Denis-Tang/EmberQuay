import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACESFilmicToneMapping, HalfFloatType, PerspectiveCamera, Scene, SRGBColorSpace } from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { createKillFinisherSystem } from '../src/kill-fx.js';
import { createHighQualityComposite } from '../src/high-quality-composite.js';

function draw(reference) {
  const scene = new Scene(), camera = new PerspectiveCamera(), calls = [];
  const ao = new GTAOPass(scene, camera, 1, 1, undefined, { samples: 14 }, { samples: 12 });
  ao.blendIntensity = .67;
  const composite = createHighQualityComposite(scene, camera, ao, { reference });
  const fx = createKillFinisherSystem(scene);
  const visibility = [];
  let target = null;
  const renderer = {
    autoClear: true, outputColorSpace: SRGBColorSpace, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.08,
    getClearColor: color => color.set(0), getClearAlpha: () => 1,
    setClearColor() {}, setClearAlpha() {}, clear() {},
    setRenderTarget: value => { target = value; },
    render(object) {
      if (object === scene) visibility.push(fx.group.visible);
      calls.push({ object, target, override: object.overrideMaterial, material: object.material });
    },
  };
  composite.setSize(2560, 1440, .78);
  composite.render(renderer, undefined, fx.group);
  assert.deepEqual(visibility, [true, false], 'render flashes in color but never as solid GTAO geometry');
  assert.equal(fx.group.visible, true, 'restore finishers for the next frame');
  fx.dispose();
  return { ao, calls, renderer, scene };
}

test('2K composite removes only the full-resolution copy and AO blend, retaining both AO shader passes and MSAA', () => {
  const legacy = draw(true), optimized = draw(false);
  // Negative control: the precise draw-budget assertion must reject the previous pipeline.
  const assertBudget = ({ calls }) => assert.equal(calls.length, 5, '2K uses one final color draw; no shaded 2K target');
  assert.throws(() => assertBudget(legacy), /one final color draw/);
  assert.equal(legacy.calls.length, 7);
  assert.ok(legacy.calls[4].target && legacy.calls[4].target === legacy.calls[5].target);
  assertBudget(optimized);
  for (const { calls, scene, ao } of [legacy, optimized]) {
    const [world, normals, rawAO, denoise] = calls;
    assert.equal(world.object, scene);
    assert.deepEqual([world.target.width, world.target.height, world.target.samples, world.target.texture.type], [2560, 1440, 4, HalfFloatType]);
    assert.equal(normals.object, scene);
    assert.equal(normals.override, ao.normalMaterial);
    assert.equal(rawAO.material, ao.gtaoMaterial);
    assert.equal(denoise.material, ao.pdMaterial);
    assert.deepEqual([ao.width, ao.height, ao.gtaoMaterial.defines.SAMPLES, ao.pdMaterial.defines.SAMPLES], [1997, 1123, 14, 12]);
    assert.equal(calls.at(-1).target, null);
  }
  const pass = optimized.calls.at(-1).material;
  assert.equal(pass.uniforms.hdr.value, optimized.calls[0].target.texture);
  assert.equal(pass.uniforms.ao.value, optimized.ao.gtaoMap);
  assert.equal(pass.uniforms.intensity.value, .67);
  assert.equal(optimized.renderer.autoClear, false);
});