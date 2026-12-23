// Headless Node test suite for src/kill-fx.js and src/kill-fx-audio.js.
// Run: node --test scripts/test-kill-fx.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { loadSettings, saveSettings } from '../src/controls.js';
import {
  KILL_FX_ARCHETYPES,
  resolveKillFinisherId,
  createKillFinisherSystem,
} from '../src/kill-fx.js';
import {
  KILL_FX_AUDIO_RECIPES,
  STREAK_FREQUENCIES_MINOR,
  STREAK_FREQUENCIES_MAJOR_ACE,
  scheduleKillFinisherOnContext,
  createKillFinisherAudio,
} from '../src/kill-fx-audio.js';

class MockAudioContext {
  state = 'suspended';
  currentTime = 1.0;
  sampleRate = 48000;
  nodes = [];
  started = [];
  closed = false;

  constructor() {
    this.destination = this._node('destination');
  }

  async resume() {
    this.state = 'running';
  }

  async close() {
    this.state = 'closed';
    this.closed = true;
  }

  _node(kind) {
    const node = {
      kind,
      type: 'sine',
      events: {},
      next: null,
      connected: [],
      fftSize: 256,
      curve: null,
      buffer: null,
      loop: false,
      endAt: null,
      connect(dest) {
        this.next = dest;
        this.connected.push(dest);
        return dest;
      },
      disconnect() {},
      getFloatTimeDomainData(arr) {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.sin(i * 0.25) * 0.25;
      },
    };
    for (const key of ['gain', 'frequency', 'Q', 'threshold', 'knee', 'ratio', 'attack', 'release']) {
      const events = (node.events[key] = []);
      const param = (node[key] = { value: 0 });
      for (const method of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) {
        param[method] = (...args) => events.push({ method, args });
      }
    }
    node.start = (t, offset) => this.started.push({ node, onset: t, offset });
    node.stop = t => { node.endAt = t; };
    this.nodes.push(node);
    return node;
  }

  createDynamicsCompressor() { return this._node('compressor'); }
  createWaveShaper() { return this._node('waveshaper'); }
  createGain() { return this._node('gain'); }
  createAnalyser() { return this._node('analyser'); }
  createBufferSource() { return this._node('buffer'); }
  createOscillator() { return this._node('oscillator'); }
  createBiquadFilter() { return this._node('filter'); }
  createBuffer(channels, length, rate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { duration: length / rate, sampleRate: rate, length, getChannelData: i => data[i] };
  }
}

test('kill effects default to full on upgrade and persist each supported setting', () => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) };
  try {
    saveSettings({ volume: 0 });
    assert.equal(loadSettings().killFxQuality, 'full');
    for (const killFxQuality of ['off', 'clean', 'full', 'invalid']) {
      saveSettings({ ...loadSettings(), killFxQuality });
      assert.equal(loadSettings().killFxQuality, killFxQuality === 'invalid' ? 'full' : killFxQuality);
      assert.equal(loadSettings().volume, 0);
    }
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('resolveKillFinisherId maps all 12 EmberQuay (weapon, style) combinations and falls back cleanly', () => {
  const expected = [
    ['pistol', 'tactical', 'ash_burst'],
    ['pistol', 'luminous', 'cryo_shatter'],
    ['pistol', 'shadow', 'cyber_derez'],
    ['rifle', 'tactical', 'ash_burst'],
    ['knife', 'tactical', 'ash_burst'],
    ['sniper', 'luminous', 'seraph_ascension'],
    ['sniper', 'tactical', 'voltaic_arc'],
    ['rifle', 'luminous', 'cryo_shatter'],
    ['knife', 'luminous', 'cryo_shatter'],
    ['rifle', 'shadow', 'cyber_derez'],
    ['sniper', 'shadow', 'void_implosion'],
    ['knife', 'shadow', 'void_implosion'],
  ];
  for (const [weapon, style, arch] of expected) {
    assert.equal(resolveKillFinisherId(weapon, style), arch, `${weapon}:${style} -> ${arch}`);
  }
  assert.equal(resolveKillFinisherId('unknown', 'none'), 'ash_burst');
  assert.equal(resolveKillFinisherId(undefined, undefined), 'ash_burst');

  assert.equal(KILL_FX_ARCHETYPES.length, 6);
  const ids = KILL_FX_ARCHETYPES.map(a => a.id);
  assert.deepEqual(ids, [
    'ash_burst',
    'seraph_ascension',
    'voltaic_arc',
    'cryo_shatter',
    'cyber_derez',
    'void_implosion',
  ]);
  for (const a of KILL_FX_ARCHETYPES) {
    assert.ok(a.name && a.nameEn && a.skinLabel && a.weapon && a.style);
    assert.match(a.core, /^#[0-9a-f]{6}$/i);
    assert.match(a.primary, /^#[0-9a-f]{6}$/i);
    assert.match(a.secondary, /^#[0-9a-f]{6}$/i);
    assert.match(a.dark, /^#[0-9a-f]{6}$/i);
    assert.ok(a.corpseHideDelay >= 0.055 && a.corpseHideDelay <= 0.19);
  }
});

test('createKillFinisherSystem satisfies Three.js pooling, zero-PointLight, material, and warmupMeshes contracts', () => {
  const root = new THREE.Group();
  const fx = createKillFinisherSystem(root, { maxConcurrent: 6, quality: 'full' });

  let lightCount = 0;
  let meshCount = 0;
  root.traverse(obj => {
    if (obj.isLight || obj.isPointLight) lightCount++;
    if (obj.isMesh) {
      meshCount++;
      assert.equal(obj.castShadow, false, `${obj.name} castShadow must be false`);
      assert.equal(obj.receiveShadow, false, `${obj.name} receiveShadow must be false`);
      const mat = obj.material;
      assert.equal(mat.transparent, true, `${obj.name} material must be transparent`);
      assert.equal(mat.depthWrite, false, `${obj.name} material must disable depthWrite`);
      assert.equal(mat.depthTest, true, `${obj.name} material must keep depthTest`);
      if (mat.blending === THREE.AdditiveBlending) {
        assert.equal(mat.toneMapped, false, `${obj.name} additive material must disable toneMapped`);
      }
    }
  });

  assert.equal(lightCount, 0, 'ZERO PointLights or Lights allowed in kill-fx system');
  assert.ok(meshCount > 0, 'pooled meshes must be attached under root');
  assert.ok(Array.isArray(fx.warmupMeshes) && fx.warmupMeshes.length === meshCount, 'warmupMeshes must expose all pooled meshes');
  assert.ok(fx.warmupMeshes.every(m => m.isMesh), 'every warmupMeshes entry must be a THREE.Mesh');

  const idleStats = fx.getStats();
  assert.equal(idleStats.activeCount, 0);
  assert.equal(idleStats.activeParticles, 0);
  assert.equal(idleStats.drawCallsEstimate, 0);
  assert.equal(idleStats.maxSightlineOpacity, 0);
  assert.equal(idleStats.quality, 'full');

  fx.dispose();
  assert.equal(root.children.length, 0, 'dispose detaches systemGroup from root');
});

test('all 6 archetypes × body/headshot × streak 1..5 fire onCorpseHide, clear eye-level sightlines, and finish within budget', () => {
  const root = new THREE.Group();
  const fx = createKillFinisherSystem(root, { maxConcurrent: 6, quality: 'full' });
  const camPos = new THREE.Vector3(0, 1.6, 6.0);
  const pos = new THREE.Vector3(0, 0, 0);

  for (const arch of KILL_FX_ARCHETYPES) {
    for (const head of [false, true]) {
      for (const streak of [1, 3, 5]) {
        fx.clear();
        let hideCalls = 0;
        let hideElapsed = -1;
        let elapsed = 0;

        const info = fx.trigger({
          archetypeId: arch.id,
          position: pos,
          cameraPosition: camPos,
          head,
          streak,
          onCorpseHide: () => {
            hideCalls++;
            hideElapsed = elapsed;
          },
        });

        assert.equal(info.archetypeId, arch.id);
        assert.ok(info.corpseHideDelay >= 0.055 && info.corpseHideDelay <= 0.19);
        if (streak < 5) {
          assert.ok(info.duration <= 0.95, `${arch.id} streak=${streak} duration ${info.duration} <= 0.95`);
        } else {
          assert.ok(info.duration <= 1.35, `${arch.id} 5x Ace duration ${info.duration} <= 1.35`);
        }

        // Verify pause (dt === 0) does not advance elapsed or prematurely fire onCorpseHide
        fx.update(0, camPos);
        assert.equal(hideCalls, 0);
        const earlyStats = fx.getStats();
        assert.equal(earlyStats.activeCount, 1);
        assert.ok(earlyStats.drawCallsEstimate > 0);

        // Step in 10ms deterministic increments up to 1.40s
        let sawParticles = false;
        let opacityAt350 = -1;
        let opacityAt380 = -1;
        let opacityAt480 = -1;
        let opacityAt500 = -1;
        const dt = 0.01;
        for (let step = 1; step <= 140; step++) {
          elapsed = Number((step * dt).toFixed(4));
          fx.update(dt, camPos);
          const st = fx.getStats();
          if (st.activeParticles > 0) sawParticles = true;
          if (step === 35) opacityAt350 = st.maxSightlineOpacity;
          if (step === 38) opacityAt380 = st.maxSightlineOpacity;
          if (step === 48) opacityAt480 = st.maxSightlineOpacity;
          if (step === 50) opacityAt500 = st.maxSightlineOpacity;
          if (step === 95 && streak < 5) {
            assert.equal(st.activeCount, 0, `${arch.id} body/head streak=${streak} must complete by 0.95s`);
          }
          if (step === 135 && streak === 5) {
            assert.equal(st.activeCount, 0, `${arch.id} 5x Ace must complete by 1.35s`);
          }
        }

        assert.equal(hideCalls, 1, `${arch.id} onCorpseHide must fire exactly once`);
        assert.ok(
          hideElapsed >= info.corpseHideDelay - 0.001 && hideElapsed <= info.corpseHideDelay + 0.015,
          `${arch.id} onCorpseHide fired at ${hideElapsed}s (expected ~${info.corpseHideDelay}s)`,
        );
        assert.equal(sawParticles, true, `${arch.id} must emit active particles`);
        assert.ok(
          opacityAt350 <= 0.1 && opacityAt380 <= 0.1,
          `${arch.id} head=${head} streak=${streak} eye-level opacity at 0.35s/0.38s was ${opacityAt350}/${opacityAt380} (> 0.10)`,
        );
        assert.equal(
          opacityAt480,
          0,
          `${arch.id} head=${head} streak=${streak} eye-level opacity at 0.48s must be 0 (got ${opacityAt480})`,
        );
        assert.equal(
          opacityAt500,
          0,
          `${arch.id} head=${head} streak=${streak} eye-level opacity at 0.50s must be 0 (got ${opacityAt500})`,
        );

        const endStats = fx.getStats();
        assert.equal(endStats.activeCount, 0);
        assert.equal(endStats.activeParticles, 0);
        assert.equal(endStats.drawCallsEstimate, 0);
      }
    }
  }

  fx.dispose();
});

test('camera distance fade, slow-mo determinism, quality modes (full/clean/off), and clear/dispose work reliably', () => {
  const root = new THREE.Group();
  const fx = createKillFinisherSystem(root, { maxConcurrent: 4, quality: 'full' });

  // Point-blank camera (< 0.8m) must suppress eye-level sightline opacity to 0
  fx.trigger({
    archetypeId: 'ash_burst',
    position: { x: 0, y: 0, z: 0 },
    hitPoint: { x: 0, y: 1.15, z: 0 },
    cameraPosition: { x: 0, y: 1.15, z: 0.5 },
  });
  fx.update(0.02, { x: 0, y: 1.15, z: 0.5 });
  assert.equal(fx.getStats().maxSightlineOpacity, 0, 'point-blank (<0.8m) must fade to 0');

  // Pull camera back to 4m with dt === 0 (paused): opacity appears cleanly without advancing time
  fx.update(0, { x: 0, y: 1.5, z: 4.0 });
  assert.ok(fx.getStats().maxSightlineOpacity > 0.4, 'normal distance (>2.2m) shows full burst');

  // Mid-range camera (1.5m = midpoint of 0.8..2.2 smoothstep -> 0.5x fade)
  const fullOp = fx.getStats().maxSightlineOpacity;
  fx.update(0, { x: 0, y: 1.15, z: 1.5 });
  const midOp = fx.getStats().maxSightlineOpacity;
  assert.ok(midOp > 0.1 && midOp < fullOp * 0.65, `mid distance fade ${midOp} < ${fullOp}`);

  // Slow-motion determinism: 60 steps of 0.003s (0.18s total) matches 9 steps of 0.02s (0.18s total)
  const rootA = new THREE.Group();
  const rootB = new THREE.Group();
  const fxA = createKillFinisherSystem(rootA);
  const fxB = createKillFinisherSystem(rootB);
  const cam = { x: 0, y: 1.6, z: 5.0 };
  fxA.trigger({ archetypeId: 'void_implosion', head: true, streak: 3, cameraPosition: cam });
  fxB.trigger({ archetypeId: 'void_implosion', head: true, streak: 3, cameraPosition: cam });
  for (let i = 0; i < 60; i++) fxA.update(0.003, cam);
  for (let i = 0; i < 9; i++) fxB.update(0.02, cam);
  assert.equal(fxA.getStats().activeParticles, fxB.getStats().activeParticles);
  assert.ok(Math.abs(fxA.getStats().maxSightlineOpacity - fxB.getStats().maxSightlineOpacity) < 1e-4);
  fxA.dispose();
  fxB.dispose();

  // Clean mode: shorter duration, fewer particles, faster sightline clearance
  fx.clear();
  fx.setQuality('clean');
  const cleanInfo = fx.trigger({ archetypeId: 'seraph_ascension', position: { x: 0, y: 0, z: 0 }, cameraPosition: { x: 0, y: 1.6, z: 5 } });
  assert.equal(fx.getStats().quality, 'clean');
  assert.ok(cleanInfo.duration <= 0.50);
  fx.update(0.08, { x: 0, y: 1.6, z: 5 });
  const cleanParticles = fx.getStats().activeParticles;
  assert.ok(cleanParticles > 0 && cleanParticles <= 35);
  fx.update(0.28, { x: 0, y: 1.6, z: 5 }); // t = 0.36s
  assert.equal(fx.getStats().maxSightlineOpacity, 0, 'clean mode clears eye-level by 0.36s');

  // Off mode: clears immediately and refuses new visual slots
  fx.setQuality('off');
  assert.equal(fx.getStats().activeCount, 0);
  let offHideFired = false;
  const offInfo = fx.trigger({ archetypeId: 'voltaic_arc', onCorpseHide: () => { offHideFired = true; } });
  assert.equal(offInfo.duration, 0);
  fx.update(0.2);
  assert.equal(fx.getStats().activeCount, 0);
  assert.equal(fx.getStats().drawCallsEstimate, 0);
  assert.equal(offHideFired, false);

  // Pool cap overflow recycling
  fx.setQuality('full');
  for (let i = 0; i < 6; i++) {
    fx.trigger({ weapon: 'rifle', style: 'shadow', position: { x: i, y: 0, z: 0 } });
    fx.update(0.02);
  }
  assert.equal(fx.getStats().activeCount, 4, 'capped strictly at maxConcurrent=4');

  fx.clear();
  assert.equal(fx.getStats().activeCount, 0);
  assert.equal(fx.getStats().activeParticles, 0);
  assert.equal(fx.getStats().drawCallsEstimate, 0);

  fx.dispose();
  fx.dispose(); // idempotent
});

test('scheduleKillFinisherOnContext verifies all 6 archetypes × body/headshot × streak 1..5 envelopes, duration, gains, and ascending scales', () => {
  assert.deepEqual([...STREAK_FREQUENCIES_MINOR], [659.25, 739.99, 783.99, 880.0, 987.77]);
  assert.deepEqual([...STREAK_FREQUENCIES_MAJOR_ACE], [659.25, 830.61, 987.77]);
  assert.equal(Object.keys(KILL_FX_AUDIO_RECIPES).length, 6);

  const archIds = KILL_FX_ARCHETYPES.map(a => a.id);

  for (const id of archIds) {
    assert.ok(KILL_FX_AUDIO_RECIPES[id], `recipe exists for ${id}`);

    // Verify ascending 1x-5x scale & 5x Ace chord tonality
    const streakNotes = [];
    for (let streak = 1; streak <= 5; streak++) {
      for (const head of [false, true]) {
        const ctx = new MockAudioContext();
        const noiseBuf = ctx.createBuffer(1, 48000 * 1.8, 48000);
        const startT = 2.0;
        const result = scheduleKillFinisherOnContext(ctx, ctx.destination, noiseBuf, {
          archetypeId: id,
          head,
          streak,
          startTime: startT,
        });

        assert.equal(result.archetypeId, id);
        assert.ok(result.voiceCount >= 3, `${id} must schedule at least 3 voices`);
        assert.ok(result.duration > 0.25 && result.duration <= 0.56, `${id} s=${streak} hs=${head} duration=${result.duration} <= 0.56s`);
        assert.ok(result.endTime - startT <= 0.56, `${id} endTime concise <= 0.56s`);
        assert.ok(result.peakGainSum > 0 && result.peakGainSum <= 1.35, `${id} s=${streak} hs=${head} bounded peakGainSum=${result.peakGainSum}`);

        // Inspect EVERY started voice on the mock AudioContext
        assert.equal(ctx.started.length, result.voiceCount);
        const oscFreqs = [];
        for (const { node, onset, offset } of ctx.started) {
          assert.ok(onset >= startT - 1e-9, 'voice onset >= startTime');
          assert.ok(node.endAt > onset && node.endAt <= startT + 0.56, `voice stop ${node.endAt - startT} <= 0.56s`);
          if (offset !== undefined) {
            assert.ok(offset >= 0 && offset < noiseBuf.duration, 'noise offset within buffer bounds');
          }

          // Traverse chain to verify gain envelope & destination connection
          const chain = [];
          for (let n = node; n; n = n.next) chain.push(n);
          assert.equal(chain.at(-1), ctx.destination, 'every voice reaches destination');
          const envNode = chain.find(n => n.kind === 'gain');
          assert.ok(envNode, 'every voice has a gain envelope');
          const ramp = envNode.events.gain.find(e => e.method === 'linearRampToValueAtTime');
          assert.ok(ramp, 'every voice has linearRampToValueAtTime attack');
          assert.ok(ramp.args[0] > 0 && ramp.args[0] <= 0.20, `voice gain ${ramp.args[0]} bounded in (0, 0.20]`);
          assert.ok(ramp.args[1] - onset >= 0.001999, `positive attack ramp >= 2ms (got ${ramp.args[1] - onset})`);

          if (node.kind === 'oscillator') {
            for (const ev of node.events.frequency) oscFreqs.push(ev.args[0]);
          }
        }

        if (head) {
          assert.ok(
            oscFreqs.some(f => f >= 2500),
            `${id} headshot must include high-frequency crystalline/metallic ping (>=2500Hz)`,
          );
        }

        if (!head) {
          streakNotes.push(result.streakFrequency);
          if (streak === 5) {
            if (id === 'seraph_ascension') {
              assert.ok(oscFreqs.some(f => Math.abs(f - 830.61) < 1), 'seraph_ascension 5x Ace must use E-major G#5 (830.61Hz)');
            } else {
              assert.ok(oscFreqs.some(f => Math.abs(f - 783.99) < 1), `${id} 5x Ace must use E-minor G5 (783.99Hz)`);
            }
            assert.ok(oscFreqs.some(f => Math.abs(f - 987.77) < 1), `${id} 5x Ace must reach B5 (987.77Hz)`);
          }
        }
      }
    }

    // Strictly ascending 1x..5x frequencies
    for (let i = 1; i < streakNotes.length; i++) {
      assert.ok(streakNotes[i] > streakNotes[i - 1], `${id} streak frequency must ascend: ${streakNotes.join(', ')}`);
    }
  }
});

test('createKillFinisherAudio builds compressor->waveshaper->master->analyser graph, reports meter, and enforces mute/zero-volume safety', async () => {
  const mockCtx = new MockAudioContext();
  const prevAudioCtx = globalThis.AudioContext;
  globalThis.AudioContext = function () { return mockCtx; };

  try {
    const audio = createKillFinisherAudio({ volume: 0.58 });

    // Before unlock: silent, 0 voices scheduled
    const pre = audio.play({ archetypeId: 'ash_burst' });
    assert.equal(pre.voiceCount, 0);
    assert.equal(mockCtx.started.length, 0);

    // Unlock builds graph & resumes context
    assert.equal(await audio.unlock(), true);

    const comp = mockCtx.nodes.find(n => n.kind === 'compressor');
    const shaper = mockCtx.nodes.find(n => n.kind === 'waveshaper');
    const analyser = mockCtx.nodes.find(n => n.kind === 'analyser');
    assert.ok(comp && shaper && analyser, 'compressor, waveshaper, and analyser must be created');
    assert.equal(comp.threshold.value, -18);
    assert.equal(comp.ratio.value, 6);
    assert.equal(analyser.fftSize, 256);
    assert.ok(shaper.curve instanceof Float32Array && shaper.curve.length >= 257);
    assert.ok(Math.abs(shaper.curve[shaper.curve.length - 1] - 0.68 * Math.tanh(1 / 0.68)) < 1e-4);

    // Verify graph routing: compressor -> waveshaper -> master -> analyser -> destination
    const master = shaper.next;
    assert.equal(comp.next, shaper);
    assert.equal(master.kind, 'gain');
    assert.equal(master.next, analyser);
    assert.equal(analyser.next, mockCtx.destination);

    // Active playback works and resolves weapon/style
    const played = audio.play({ weapon: 'sniper', style: 'luminous', head: true, streak: 5 });
    assert.equal(played.archetypeId, 'seraph_ascension');
    assert.ok(played.voiceCount > 0);
    const countAfterPlay = mockCtx.started.length;
    assert.equal(countAfterPlay, played.voiceCount);

    // Meter returns finite dB and Float32Array waveform
    const meter = audio.getMeter();
    assert.ok(meter.waveform instanceof Float32Array && meter.waveform.length === 256);
    assert.ok(Number.isFinite(meter.peakDb) && meter.peakDb <= 0 && meter.peakDb > -30);
    assert.ok(Number.isFinite(meter.rmsDb) && meter.rmsDb <= meter.peakDb);

    // Mute safety: 0 voices scheduled, meter drops to -96dB
    audio.setMuted(true);
    assert.equal(audio.play({ archetypeId: 'voltaic_arc' }).voiceCount, 0);
    assert.equal(mockCtx.started.length, countAfterPlay);
    assert.equal(audio.getMeter().peakDb, -96);

    // Unmute then zero-volume safety: 0 voices scheduled
    audio.setMuted(false);
    audio.setVolume(0);
    assert.equal(audio.play({ archetypeId: 'void_implosion' }).voiceCount, 0);
    assert.equal(mockCtx.started.length, countAfterPlay);

    // Restore volume -> plays again
    audio.setVolume(0.62);
    assert.ok(audio.play({ archetypeId: 'cryo_shatter' }).voiceCount > 0);

    // Dispose closes AudioContext and prevents further scheduling
    audio.dispose();
    assert.equal(mockCtx.closed, true);
    assert.equal(audio.play({ archetypeId: 'cyber_derez' }).voiceCount, 0);
  } finally {
    if (prevAudioCtx === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = prevAudioCtx;
  }
});

test('kill-fx-audio resolves identical finisher archetypes as kill-fx for all weapons and skins including pistol', () => {
  const ctx = new MockAudioContext();
  ctx.state = 'running';
  const noiseBuf = ctx.createBuffer(1, 48000, 48000);
  for (const weapon of ['rifle', 'sniper', 'knife', 'pistol']) {
    for (const style of ['tactical', 'luminous', 'shadow']) {
      const expected = resolveKillFinisherId(weapon, style);
      const res = scheduleKillFinisherOnContext(ctx, ctx.destination, noiseBuf, { weapon, style, streak: 1, quality: 'full', startTime: 1.0 });
      assert.equal(res.archetypeId, expected, `${weapon}:${style} audio archetype must match visual archetype`);
      assert.ok(res.voiceCount > 0, `${weapon}:${style} must schedule finisher voices`);
    }
  }
});
