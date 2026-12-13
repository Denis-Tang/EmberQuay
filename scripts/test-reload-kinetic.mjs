// Deterministic craft gates for the 5-beat kinetic tactical reload system:
// 1) Asymmetric slam acceleration (significantly snappier than symmetric smoothstep)
// 2) Three distinct damped physical collision impulses (mag pull, mag slam, bolt slap)
// 3) High-Workspace first-person viewport visibility of the magazine during extraction & insertion
// 4) Beat 5 left-hand bolt-release slap + charging handle kickback + strict palm/sleeve invariants
// 5) Audio beat cue synchronization across the 1.2s rifle reload window
// Run: node --test scripts/test-reload-kinetic.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { evalKineticReload } from '../src/reload-kinetics.js';
import { createViewmodel } from '../src/viewmodel.js';
import { STYLE_IDS } from '../src/viewmodel-styles.js';
import { createAudio } from '../src/audio.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('5-beat kinetic curves deliver asymmetric acceleration and crisp damped collision impulses', () => {
  const dp = 0.001;
  let peakPullSpeed = 0;
  let peakSlamSpeed = 0;
  for (let p = 0.19; p < 0.36; p += dp) {
    const v = (evalKineticReload(p + dp).drop - evalKineticReload(p).drop) / dp;
    if (v > peakPullSpeed) peakPullSpeed = v;
  }
  for (let p = 0.49; p < 0.59; p += dp) {
    const v = (evalKineticReload(p).drop - evalKineticReload(p + dp).drop) / dp;
    if (v > peakSlamSpeed) peakSlamSpeed = v;
  }

  // Legacy smoothstep(0.51, 0.74) peak slope was 1.5 / 0.23 ≈ 6.52.
  const legacySmoothstepPeak = 1.5 / 0.23;
  assert.ok(peakPullSpeed > legacySmoothstepPeak * 1.4, `pull speed ${peakPullSpeed.toFixed(2)} too sluggish`);
  assert.ok(peakSlamSpeed > legacySmoothstepPeak * 2.5, `slam speed ${peakSlamSpeed.toFixed(2)} must exceed 2.5x smoothstep`);
  assert.ok(peakSlamSpeed > peakPullSpeed * 1.4, `slam (${peakSlamSpeed.toFixed(2)}) should hit harder than pull (${peakPullSpeed.toFixed(2)})`);

  // Strict EmberQuay palm-lock invariant: whenever drop > 0, reach === 1.
  for (let i = 0; i <= 400; i++) {
    const p = i / 400;
    const k = evalKineticReload(p);
    if (k.drop > 0) assert.equal(k.reach, 1, `reach must be 1 while drop > 0 at p=${p}`);
  }

  // Three physical impulse peaks right after 0.19 (pull), 0.59 (slam), 0.71 (bolt slap).
  const pullPeak = evalKineticReload(0.22);
  const slamPeak = evalKineticReload(0.618);
  const slapPeak = evalKineticReload(0.735);
  assert.ok(pullPeak.impulses.pullImp > 0.35, `missing mag-pull impulse (${pullPeak.impulses.pullImp.toFixed(3)})`);
  assert.ok(slamPeak.impulses.slamImp > 0.45, `missing mag-slam impulse (${slamPeak.impulses.slamImp.toFixed(3)})`);
  assert.ok(slapPeak.impulses.slapImp > 0.45, `missing bolt-slap impulse (${slapPeak.impulses.slapImp.toFixed(3)})`);
  assert.ok(slapPeak.boltKick > 0.012, `missing charging-handle kickback (${slapPeak.boltKick.toFixed(4)})`);

  // Upward slam kick must push rigY and rigPitch higher than pre-impact 0.585.
  const preSlam = evalKineticReload(0.585);
  assert.ok(slamPeak.rigY > preSlam.rigY + 0.015, `slam rigY kick too weak: ${preSlam.rigY.toFixed(4)} -> ${slamPeak.rigY.toFixed(4)}`);
  assert.ok(slamPeak.rigPitch > preSlam.rigPitch + 0.055, `slam rigPitch kick too weak: ${preSlam.rigPitch.toFixed(4)} -> ${slamPeak.rigPitch.toFixed(4)}`);

  // Low pouch swap arc must differentiate discard (-X) vs fresh insert (+X).
  assert.ok(evalKineticReload(0.35).magSwapArc < -0.20, 'discard arc should swing negatively');
  assert.ok(evalKineticReload(0.49).magSwapArc > 0.35, 'fresh mag insert arc should swing positively');

  // Bullpup Shadow should cant slightly deeper than standard rifles to showcase rear magwell.
  const stdMid = evalKineticReload(0.35, { isBullpup: false });
  const bullMid = evalKineticReload(0.35, { isBullpup: true });
  assert.ok(bullMid.rigRoll < stdMid.rigRoll - 0.06, 'bullpup roll should expose rear magwell further');
});

test('High-Workspace presentation keeps magazine showcase-visible in first-person viewport across all rifles', () => {
  const proj = new THREE.Vector3();
  for (const weaponStyle of STYLE_IDS) {
    const vm = createViewmodel('rifle', { weaponStyle, handStyle: weaponStyle });
    vm.resize(16 / 9);
    for (const p of [0.28, 0.56]) {
      vm.update(1 / 60, { reload: p });
      vm.scene.updateMatrixWorld(true);
      vm.camera.updateMatrixWorld(true);
      const cellContact = vm.scene.getObjectByName('CellPalmContact');
      assert.ok(cellContact, `${weaponStyle} missing CellPalmContact`);
      cellContact.getWorldPosition(proj).project(vm.camera);
      assert.ok(proj.z > -1 && proj.z < 1, `${weaponStyle} mag out of depth frustum at p=${p}`);
      assert.ok(Math.abs(proj.x) <= 0.85, `${weaponStyle} mag clipped horizontally at p=${p}: ndc.x=${proj.x.toFixed(3)}`);
      assert.ok(proj.y >= -0.90 && proj.y <= 0.45, `${weaponStyle} mag clipped vertically at p=${p}: ndc.y=${proj.y.toFixed(3)}`);
    }
  }
});

test('Beat 5 bolt-slap animates left hand and ChargingHandle while preserving palm and sleeve invariants across all 18 loadouts', () => {
  const dt = 1 / 120;
  for (const kind of ['rifle', 'sniper']) {
    for (const weaponStyle of STYLE_IDS) {
      for (const handStyle of STYLE_IDS) {
        const label = `${kind}:${weaponStyle}x${handStyle}`;
        const vm = createViewmodel(kind, { weaponStyle, handStyle });
        const rest = vm.artPose();
        const leftSleeve = vm.scene.getObjectByName('Left sleeve');
        const rightSleeve = vm.scene.getObjectByName('Right sleeve');

        // Verify Beat 5 slap peak (0.71) lifts left wrist toward receiver with mag seated.
        vm.update(dt, { reload: 0.71 });
        const slap = vm.artPose();
        assert.equal(slap.cellExtension, 0, `${label} mag must be seated during Beat 5 slap`);
        assert.ok(slap.leftWrist[1] > rest.leftWrist[1] + 0.04, `${label} left hand failed to lift for bolt slap`);
        assert.ok(dist(leftSleeve.localToWorld(new THREE.Vector3(0, 1, 0)).toArray(), slap.leftWrist) < 1e-10, `${label} left sleeve detached on slap`);
        assert.ok(dist(rightSleeve.localToWorld(new THREE.Vector3(0, 1, 0)).toArray(), slap.rightWrist) < 1e-10, `${label} right sleeve detached on slap`);

        // Verify rifle ChargingHandle physically kicks back on Beat 5 impact (0.735) and resets to 0 on idle.
        if (kind === 'rifle') {
          const ch = vm.scene.getObjectByName('ChargingHandle');
          assert.ok(ch, `${label} missing ChargingHandle group`);
          vm.update(dt, { reload: 0.735 });
          assert.ok(ch.position.z > 0.008, `${label} ChargingHandle did not kick on bolt slap: z=${ch.position.z}`);
          vm.reset();
          vm.update(0);
          assert.equal(ch.position.z, 0, `${label} ChargingHandle did not reset to 0`);
        }
      }
    }
  }
});

test('reload audio mechanical cues align tightly to 5-beat kinetic timings over 1.2s rifle reload', async () => {
  const started = [];
  let rifleCount = 0;
  class MockCtx {
    state = 'running';
    currentTime = 1.0;
    sampleRate = 8000;
    destination = this.node('dest');
    async suspend() { this.state = 'suspended'; }
    async resume() { this.state = 'running'; }
    node(kind) {
      const n = { kind, connect(x) { return x; } };
      for (const k of ['gain', 'frequency', 'Q', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) {
        n[k] = {
          value: 0,
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
          setTargetAtTime() {},
        };
      }
      n.start = (t) => started.push({ kind, dt: +(t - this.currentTime).toFixed(4) });
      n.stop = () => {};
      return n;
    }
    createDynamicsCompressor() { return this.node('comp'); }
    createWaveShaper() { return this.node('shaper'); }
    createGain() { return this.node('gain'); }
    createStereoPanner() { return this.node('pan'); }
    createBufferSource() { return this.node('buffer'); }
    createOscillator() { return this.node('osc'); }
    createBiquadFilter() { return this.node('filter'); }
    createConvolver() { return this.node('convolver'); }
    createBuffer(ch, len) { return { duration: len / 8000, getChannelData: () => new Float32Array(len) }; }
  }
  const prev = globalThis.AudioContext;
  globalThis.AudioContext = MockCtx;
  try {
    const audio = createAudio();
    assert.equal(await audio.unlock(), true);
    audio.reload();
    rifleCount = started.length;
    audio.reload(2.0);
  } finally {
    if (prev === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = prev;
  }

  const onsets = started.slice(0, rifleCount).map((s) => s.dt);
  // The 2.0 s sniper reload stretches the same beats so the slap cue lands on the slap pose.
  const sniper = started.slice(rifleCount).map((s) => s.dt);
  const sniperBeats = [0, .18, .45, .70, .85].map(t => t * 2 / 1.2);
  for (const beat of sniperBeats) assert.ok(sniper.some((t) => Math.abs(t - beat) <= .02), `missing sniper cue near ${beat} in ${sniper}`);
  assert.ok(onsets.some((t) => t >= 0.00 && t <= 0.02), `missing Beat 1 cue in ${onsets}`);
  assert.ok(onsets.some((t) => t >= 0.17 && t <= 0.20), `missing Beat 2 mag-out cue in ${onsets}`);
  assert.ok(onsets.some((t) => t >= 0.43 && t <= 0.47), `missing Beat 3 fetch cue in ${onsets}`);
  assert.ok(onsets.some((t) => t >= 0.68 && t <= 0.72), `missing Beat 4 mag-slam cue (~0.70s) in ${onsets}`);
  assert.ok(onsets.some((t) => t >= 0.83 && t <= 0.87), `missing Beat 5 bolt-slap cue (~0.85s) in ${onsets}`);
});
