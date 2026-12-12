import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ACESFilmicToneMapping, PerspectiveCamera, Scene, SRGBColorSpace } from 'three';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { createViewmodel } from '../src/viewmodel.js';
import { createKnifeViewmodel } from '../src/knife-viewmodel.js';
import { DEFAULT_STYLES } from '../src/viewmodel-styles.js';
import { createSceneWarmup, QUALITY_PRESETS } from '../src/render-budget.js';
import { precompileScene, warmCombatRendering } from '../src/render-warmup.js';

// Exercise boot's real style, warmup and resume paths without creating a canvas or taking input.
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
function section(from, to) {
  const start = main.indexOf(from), end = main.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return main.slice(start, end);
}

function game(session) {
  const noop = () => {}, document = { addEventListener(name, fn) { this[name] = fn; } };
  const styles = { ...DEFAULT_STYLES };
  const models = {
    rifle: createViewmodel('rifle', { handStyle: styles.hand, weaponStyle: styles.rifle }),
    sniper: createViewmodel('sniper', { handStyle: styles.hand, weaponStyle: styles.sniper }),
    knife: createKnifeViewmodel({ handStyle: styles.hand, knifeStyle: styles.knife }),
  };
  const modelList = Object.values(models), warmed = new Set();
  const renderer = {
    domElement: { requestPointerLock() { document.pointerLockElement = this; } },
    getRenderTarget: () => null, setRenderTarget: noop, shadowMap: {},
    getScissor: v => v, getScissorTest: noop, setScissor: noop, setScissorTest: noop,
    state: { buffers: { depth: { getReversed: () => false } } },
    toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace,
    compileAsync: noop, render(scene) { collect(scene, warmed); },
  };
  const extensions = { has: () => false };
  const programs = WebGLPrograms(renderer, { get: () => null }, extensions, { precision: 'highp' }, {}, {});
  function collect(scene, keys) {
    const lights = WebGLLights(extensions);
    lights.setup(scene.getObjectsByProperty('isLight', true));
    scene.traverseVisible(object => {
      if (!object.material) return;
      for (const material of [object.material].flat()) {
        if (!material.visible) continue;
        const params = programs.getParameters(material, lights.state, [], scene, object, []);
        keys.add(programs.getProgramCacheKey(params));
      }
    });
  }
  const context = {
    document, window: { addEventListener(type, fn) { this[type] = fn; } }, renderer, session, ready: true, pending: null,
    lanProbe: null, inputsOff: noop,
    ui: { styles, screen: noop, backpack: noop }, primary: 'rifle', audio: { unlock: noop },
    models, modelList, vm: models.rifle, sniperVM: models.sniper, knifeVM: models.knife,
    config: QUALITY_PRESETS.fast, applyAnisotropy: noop, mode: 'start', scene: new Scene(),
    camera: new PerspectiveCamera(), fx: { warmupMeshes: [] }, bots: { flashMeshes: [] },
    remote: session ? { flashMeshes: [] } : null, remotePool: null, createSceneWarmup, precompileScene, warmCombatRendering,
    enterPlay() { context.missingAtEntry = context.missing(); context.mode = 'playing'; },
    missing() {
      const visible = new Set();
      for (const model of modelList) collect(model.scene, visible);
      return visible.difference(warmed).size;
    },
  };
  runInNewContext([
    section('  applyStyles=', '  function inputsOff('),
    section('  function pause(', '  function enterPlay('),
    section("  document.addEventListener('pointerlockchange'", "  document.addEventListener('pointerlockerror'"),
    section('  warmScene=createSceneWarmup(', '  await warmScene.request()'),
  ].join('\n'), context);
  return context;
}

for (const lan of [false, true]) {
  test(`${lan ? 'LAN' : 'solo'} backpack warms all visible program keys before play resumes`, async t => {
    const g = game(lan ? { room: { phase: 'playing' } } : null);
    await g.warmScene.request();
    assert.equal(g.missing(), 0);
    g.mode = 'backpack';
    const waiting = Promise.withResolvers();
    let compiles = 0;
    g.renderer.compileAsync = () => { compiles++; return waiting.promise; };
    const next = { ...DEFAULT_STYLES, hand: 'luminous' };
    g.applyStyles(next);
    const missing = g.missing();
    t.diagnostic(`${missing} visible program keys absent from initial warmup`);
    assert.ok(missing > 0);
    g.closePack();
    const resume = g.document.pointerlockchange();
    await Promise.resolve();
    const duringCompile = g.mode;
    waiting.resolve();
    await resume;
    assert.deepEqual({ duringCompile, after: g.mode, missing: g.missingAtEntry },
      { duringCompile: 'pause', after: 'playing', missing: 0 });

    g.mode = 'backpack';
    for (const key of ['rifle', 'sniper', 'knife']) {
      const before = compiles;
      next[key] = 'shadow';
      g.applyStyles({ ...next });
      await g.warmScene.resume();
      assert.ok(compiles > before, key);
      assert.equal(g.missing(), 0);
    }
    const before = compiles;
    g.applyStyles({ ...next });
    await g.warmScene.resume();
    assert.equal(compiles, before, 'same styles should not compile again');
  });
}

test('losing the lock during warmup cancels resume and allows a retry', async () => {
  const g = game(null);
  g.mode = 'backpack';
  const waiting = Promise.withResolvers();
  g.renderer.compileAsync = () => waiting.promise;
  g.applyStyles({ ...DEFAULT_STYLES, hand: 'luminous' });
  g.closePack();
  const resume = g.document.pointerlockchange();
  g.document.pointerLockElement = null;
  g.document.pointerlockchange();
  waiting.resolve();
  await resume;
  assert.equal(g.mode, 'pause');
  assert.equal(g.pending, null);
  g.startInput('resume');
  await g.document.pointerlockchange();
  assert.equal(g.mode, 'playing');
});

test('an armory storage update cannot introduce new materials during play', async () => {
  const g = game(null);
  await g.warmScene.request();
  g.mode = 'playing';
  g.ui.syncStylesFromStorage = () => g.applyStyles({ ...DEFAULT_STYLES, hand: 'luminous' });
  g.window.storage({ key: 'ember-quay.viewmodel-styles' });
  assert.equal(g.missing(), 0);
  g.pause();
  await g.warmScene.resume();
  assert.equal(g.vm.getStyles().hand, 'luminous');
  assert.equal(g.missing(), 0);
});

test('warmup failure releases the lock instead of trapping the player on pause', async () => {
  const g = game(null);
  g.mode = 'backpack';
  g.document.exitPointerLock = () => { g.document.pointerLockElement = null; };
  g.renderer.compileAsync = async () => { throw new Error('compile failed'); };
  g.applyStyles({ ...DEFAULT_STYLES, hand: 'luminous' });
  g.closePack();
  await g.document.pointerlockchange();
  assert.equal(g.document.pointerLockElement, null);
  assert.equal(g.pending, null);
  assert.equal(g.mode, 'error');
});
