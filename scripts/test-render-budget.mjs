// Render budgets: upper bounds on work per frame, not a snapshot of the current implementation.
// Pixels and real GPU time are measured by scripts/bench-gpu.mjs and capture-quality-shots.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACESFilmicToneMapping, Mesh, PerspectiveCamera, Scene, SRGBColorSpace } from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { createHighQualityComposite } from '../src/high-quality-composite.js';
import { IDLE_FPS, QUALITY_PRESETS, drawingScale, estimateRefreshMs, pickAutoQuality, renderDue } from '../src/render-budget.js';

function drawComposite({ reference = false } = {}) {
  const scene = new Scene(), camera = new PerspectiveCamera(), calls = [];
  const ao = new GTAOPass(scene, camera, 1, 1);
  const composite = createHighQualityComposite(scene, camera, ao, { reference });
  let target = null;
  const renderer = {
    autoClear: true, outputColorSpace: SRGBColorSpace, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1,
    getClearColor: c => c.set(0), getClearAlpha: () => 1, setClearColor() {}, setClearAlpha() {}, clear() {},
    setRenderTarget: value => { target = value; },
    render(object) { calls.push({ object, target }); },
  };
  composite.setSize(2560, 1440, QUALITY_PRESETS.high.ao.scale);
  composite.render(renderer);
  return { scene, ao, calls };
}

test('high composite traverses the scene at most twice per frame (colour + AO normals)', () => {
  // Reusing the MSAA colour depth for GTAO was measured slower on an RTX 4060 (depth resolve and
  // per-tap normal reconstruction outweigh one normal-only geometry pass), so two passes is the budget.
  const { scene, calls } = drawComposite();
  const scenePasses = calls.filter(c => c.object === scene);
  assert.ok(scenePasses.length <= 2, `scene traversals: ${scenePasses.length}`);
  assert.equal(calls.at(-1).target, null, 'the final composite goes to the canvas');
  assert.ok(calls.length <= 5, `at most colour + normals + AO + denoise + composite, got ${calls.length}`);
});

test('AO and mirror targets stay inside their budgets', () => {
  const { ao } = drawComposite();
  assert.ok(ao.width * ao.height <= 2560 * 1440 * QUALITY_PRESETS.high.ao.scale ** 2 + 4096);
  for (const [id, p] of Object.entries(QUALITY_PRESETS)) {
    if (!p.reflection) continue;
    assert.ok(p.reflection.scale <= .75 && p.reflection.cap <= 1920, `${id}: mirror budget`);
    assert.ok(p.reflection.samples <= 2, `${id}: mirror MSAA`);
  }
  assert.equal(QUALITY_PRESETS.fast.reflection, null, 'fast skips the mirror pass');
});

test('only the explicit supersampling preset draws more pixels than the device has', () => {
  for (const [w, h, dpr] of [[1920, 1080, 1], [1366, 768, 1], [1280, 800, 1.5], [2560, 1440, 1], [3840, 2160, 1]]) {
    for (const id of ['high', 'balanced', 'fast']) {
      const scale = drawingScale({ dpr, width: w, height: h, preset: id });
      assert.ok(scale <= dpr + 1e-9, `${id} at ${w}x${h}@${dpr} must not supersample (scale ${scale})`);
      assert.ok(w * h * scale * scale <= QUALITY_PRESETS[id].pixelLimit + 1, `${id} pixel cap`);
    }
    const ultra = drawingScale({ dpr, width: w, height: h, preset: 'ultra' });
    assert.ok(w * h * ultra * ultra <= QUALITY_PRESETS.ultra.pixelLimit + 1, 'ultra pixel cap');
  }
  // A 1080p screen at 1× is drawn at 1920×1080 by high, and 2560×1440 only when supersampling is chosen.
  assert.equal(drawingScale({ dpr: 1, width: 1920, height: 1080, preset: 'high' }), 1);
  assert.ok(Math.abs(1920 * drawingScale({ dpr: 1, width: 1920, height: 1080, preset: 'ultra' }) - 2560) < 1);
});

test('menus render a slow backdrop; gameplay renders every frame unless the player halves it', () => {
  for (const mode of ['start', 'pause', 'backpack', 'results']) {
    assert.equal(renderDue({ mode, sinceLastMs: 1000 / 144 }), false, `${mode} at 144 Hz`);
    assert.equal(renderDue({ mode, sinceLastMs: 1000 / IDLE_FPS }), true, `${mode} after one idle interval`);
    // 30 FPS on 60 Hz means every second vsync, never every third.
    assert.equal(renderDue({ mode, sinceLastMs: 2 * 1000 / 60 - .3 }), true);
  }
  assert.ok(IDLE_FPS <= 30);
  assert.equal(renderDue({ mode: 'playing', sinceLastMs: 1 }), true);
  assert.equal(renderDue({ mode: 'playing', sinceLastMs: 1000 / 144, frameDivisor: 2, refreshMs: 1000 / 144 }), false);
  assert.equal(renderDue({ mode: 'playing', sinceLastMs: 2000 / 144 - .2, frameDivisor: 2, refreshMs: 1000 / 144 }), true);
});

test('auto quality keeps a quarter of the display frame free', () => {
  assert.equal(pickAutoQuality({ highGpuMs: 4, refreshMs: 1000 / 144 }), 'high');
  assert.equal(pickAutoQuality({ highGpuMs: 7.5, refreshMs: 1000 / 144 }), 'balanced');
  assert.equal(pickAutoQuality({ highGpuMs: 30, refreshMs: 1000 / 60 }), 'fast');
  assert.equal(pickAutoQuality({ highGpuMs: 4, refreshMs: 1000 / 240 }), 'high', '240 Hz is budgeted like 144 Hz');
  assert.equal(pickAutoQuality({ highGpuMs: NaN, refreshMs: 16.7 }), 'high', 'no timer: keep high');
  assert.equal(estimateRefreshMs([6.9, 6.95, 7, 6.9, 6.94, 50, 6.93, 6.91, 6.92, 6.94, 6.96]), 6.94);
  assert.equal(estimateRefreshMs([16.7, 16.6]), null, 'too few samples');
});
