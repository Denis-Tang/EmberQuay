// Render budgets: upper bounds on work per frame, not a snapshot of the current implementation.
// Pixels and real GPU time are measured by scripts/bench-gpu.mjs and capture-quality-shots.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACESFilmicToneMapping, DirectionalLight, Mesh, PerspectiveCamera, Scene, SRGBColorSpace, Vector4 } from 'three';
import { precompileScene, warmCombatRendering } from '../src/render-warmup.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { createHighQualityComposite } from '../src/high-quality-composite.js';
import { IDLE_FPS, QUALITY_PRESETS, createSceneWarmup, drawingScale, estimateRefreshMs, pickAutoQuality, renderDue } from '../src/render-budget.js';
import { createVideoBudget } from '../src/lan-video-budget.js';
import { lanVideoAnswer } from '../src/lan-video.js';
import { guestLook } from '../src/lan-cameras.js';

test('camera preview ends at a newer ACK, death, respawn, staged entry, or timeout', () => {
  const self = {ack:8, alive:true, deaths:2, yaw:0, pitch:0};
  const preview = {afterSeq:9, at:500, life:2, yaw:.4, pitch:-.1};
  assert.equal(guestLook(self,null,510),self);
  assert.equal(guestLook(self,preview,510),preview);
  assert.equal(guestLook({...self,ack:9},preview,540),preview);
  for (const change of [{ack:10},{alive:false},{deaths:3},{staged:true}]) {
    const p = {...self,...change};
    assert.equal(guestLook(p,preview,560),p);
  }
  assert.equal(guestLook(self,preview,600),self);
});

test('LAN cameras use spare capacity per viewer, tolerate hitches and respect the display size', () => {
  const large = createVideoBudget(), small = createVideoBudget();
  const good = {hostRatio:1, encodedFps:60, encodeMs:6, queueMs:2, playback:{fps:59,qhd:true}};
  assert.equal(large.profile.width, 1920);
  for (let i = 0; i < 6; i++) {
    large.sample(good);
    small.sample({...good, playback:{fps:60,qhd:false}});
  }
  assert.deepEqual(large.profile, {width:2560, fps:60, mbps:48});
  assert.equal(small.profile.width, 1920);
  large.sample({...good, queueMs:100});
  large.sample(good);
  assert.equal(large.profile.width, 2560);
  large.sample({...good, playback:{fps:60,qhd:false}});
  assert.equal(large.profile.width, 1920);
  for (const pressure of [{hostRatio:.55}, {encodedFps:35}, {encodeMs:19}, {queueMs:70},
    {limited:true}, {availableMbps:6}, {playback:{fps:30,qhd:false}}]) {
    const camera = createVideoBudget();
    camera.sample({...good,...pressure});
    assert.equal(camera.profile.width, 1920);
    camera.sample({...good,...pressure});
    assert.equal(camera.profile.width, 1600);
    for (let i = 0; i < 6; i++) camera.sample({...good,availableMbps:11});
    assert.equal(camera.profile.width, 1600, 'hold while bandwidth recovers');
    for (let i = 0; i < 4; i++) camera.sample(good);
    assert.equal(camera.profile.width, 1600);
    camera.sample(good);
    assert.equal(camera.profile.width, 1920);
  }
});

test('LAN video primes both codecs without changing RTX or forcing a minimum bitrate', () => {
  const answer = lanVideoAnswer(['v=0','a=rtpmap:104 H264/90000','a=fmtp:104 packetization-mode=1',
    'a=rtpmap:96 VP8/90000','a=rtpmap:97 rtx/90000','a=fmtp:97 apt=96',''].join('\r\n'));
  assert.match(answer, /a=fmtp:104 x-google-start-bitrate=32000;.*;packetization-mode=1/);
  assert.match(answer, /a=fmtp:96 x-google-start-bitrate=32000;/);
  assert.match(answer, /a=fmtp:97 apt=96\r\n/);
  assert.doesNotMatch(answer, /min-bitrate/);
});

test('a constrained receiver recovers in steps without throttling another stream', () => {
  const a = createVideoBudget(), b = createVideoBudget();
  const good = {hostRatio:1, encodedFps:60, encodeMs:4, queueMs:1, availableMbps:80, playback:{fps:60,qhd:false}};
  for (let i = 0; i < 12; i++) {
    a.sample({...good, availableMbps:1});
    b.sample(good);
  }
  assert.deepEqual(a.profile, {width:960, fps:30, mbps:4});
  assert.equal(b.profile.width, 1920);
  for (const [width, fps] of [[1280,45],[1280,60],[1600,60],[1920,60]]) {
    for (let i = 0; i < 5; i++) {
      a.sample({...good, encodedFps:a.profile.fps, playback:{fps:a.profile.fps,qhd:false}});
    }
    assert.equal(a.profile.width, width);
    assert.equal(a.profile.fps, fps);
  }
});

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

test('queued warmups cannot compile or draw in play and catch up once on exit', async () => {
  for (const exit of ['pause', 'results', 'start']) {
    let mode = 'pause';
    const calls = [], waiting = Promise.withResolvers();
    const warm = createSceneWarmup(() => mode, () => QUALITY_PRESETS.fast, async (_, allowed) => {
      calls.push('compile ' + mode);
      await waiting.promise;
      if (allowed()) calls.push('draw ' + mode);
    });
    warm.request();
    await Promise.resolve();
    const queued = warm.request();
    mode = 'playing';
    waiting.resolve();
    await queued;
    assert.deepEqual(calls, ['compile pause']);
    mode = exit;
    await warm.resume();
    await warm.resume();
    assert.deepEqual(calls, ['compile pause', 'compile ' + exit, 'draw ' + exit]);
  }
});

test('boot waits for the latest preset and never draws a stale mix of direct and composite paths', async () => {
  let config = QUALITY_PRESETS.fast;
  const events = [], waiting = Promise.withResolvers();
  const warm = createSceneWarmup(() => 'start', () => config, async (path, allowed) => {
    events.push(['compile', path.worldDisplay, path.offscreen]);
    await waiting.promise;
    if (allowed()) events.push(['draw', path.worldDisplay, path.offscreen]);
  });
  const ready = warm.request().then(() => events.push('ready'));
  await Promise.resolve();
  config = QUALITY_PRESETS.ultra;
  waiting.resolve();
  await ready;
  assert.deepEqual(events, [['compile', true, false], ['compile', false, true], ['draw', false, true], 'ready']);
});

test('balanced preset rechecks permission before its second compile batch', async () => {
  let playing = false, calls = 0;
  const renderer = { getRenderTarget: () => null, setRenderTarget() {}, compileAsync() { calls++; playing = true; } };
  await precompileScene(renderer, {}, {}, { display: true, offscreen: true, allowed: () => !playing });
  assert.equal(calls, 1);
});

test('a skipped offscreen batch stays pending if play ends while a viewmodel is still compiling', async () => {
  const model = { scene: {}, camera: {} }, waiting = Promise.withResolvers(), calls = [];
  let mode = 'pause', target = null;
  const renderer = {
    getRenderTarget: () => target, setRenderTarget: value => { target = value; },
    compileAsync(object) {
      if (object === model.scene) return waiting.promise;
      calls.push(target ? 'offscreen' : 'display');
    },
  };
  const warm = createSceneWarmup(() => mode, () => QUALITY_PRESETS.balanced, async (_, allowed) => {
    await precompileScene(renderer, {}, {}, { display: true, offscreen: true, models: [model], allowed });
    if (allowed()) calls.push('draw');
  });
  warm.request();
  await Promise.resolve();
  mode = 'playing';
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['display']);
  mode = 'pause';
  const resumed = warm.resume();
  waiting.resolve();
  await resumed;
  assert.deepEqual(calls, ['display', 'display', 'offscreen', 'draw']);
});

test('a stuck viewmodel compilation shares the world timeout', { timeout: 1000 }, async () => {
  const calls = [], model = { scene: {}, camera: {} }, scene = {};
  const renderer = { compileAsync(object) {
    calls.push(object);
    if (object === model.scene) return new Promise(() => {});
  } };
  await precompileScene(renderer, scene, {}, { display: true, models: [model], timeoutMs: 5 });
  assert.equal(calls.length, 2);
  assert.ok(calls.includes(model.scene) && calls.includes(scene));
});

for (const fail of [false, true]) test('warmup restores renderer and light state on shadow redraw ' + (fail ? 'failure' : 'success'), () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), hidden = new Mesh();
  const lights = [new DirectionalLight(), new DirectionalLight()];
  hidden.visible = false;
  scene.add(hidden, ...lights);
  for (const light of lights) light.castShadow = true;
  lights[0].shadow.needsUpdate = true;
  const original = {}, rect = new Vector4(2, 3, 4, 5);
  let target = original, testEnabled = false, disposed = false, passes = 0;
  const renderer = {
    autoClear: false, shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false },
    getScissor: out => out.copy(rect), getScissorTest: () => testEnabled,
    setScissor: (x, y, w, h) => x.isVector4 ? rect.copy(x) : rect.set(x, y, w, h),
    setScissorTest: value => { testEnabled = value; },
    getRenderTarget: () => target, setRenderTarget: value => { target = value; },
    render() {
      if (!this.shadowMap.needsUpdate) return;
      passes++;
      if (passes === 1) target.addEventListener('dispose', () => { disposed = true; });
      assert.equal(hidden.visible, passes === 1);
      for (const light of lights) {
        assert.equal(light.shadow.needsUpdate, true);
        light.shadow.needsUpdate = false;
      }
      this.shadowMap.needsUpdate = false;
      if (fail && passes === 2) throw new Error('shadow redraw');
    },
  };
  const warm = () => warmCombatRendering(renderer, scene, camera, [], [],
    { display: true, hdr: true, world: true, worldDisplay: false });
  if (fail) assert.throws(warm, /shadow redraw/);
  else warm();
  assert.equal(passes, 2);
  assert.equal(target, original);
  assert.equal(disposed, true);
  assert.deepEqual(rect.toArray(), [2, 3, 4, 5]);
  assert.equal(testEnabled, false);
  assert.equal(renderer.autoClear, false);
  assert.deepEqual(renderer.shadowMap, { enabled: true, autoUpdate: true, needsUpdate: false });
  assert.deepEqual(lights.map(light => light.shadow.needsUpdate), [true, false]);
  assert.ok(hidden.frustumCulled && !hidden.visible);
});
