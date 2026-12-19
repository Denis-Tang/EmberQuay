import { STEP_RANGE } from './footsteps.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const floor = 0.0001;
// Five ascending resolutions for the badge tiers. Keep the same three voices
// and peak envelope at every tier, so a streak never turns up the mix.
const resolutions = [659.26, 739.99, 880, 987.77, 1108.73];

/** Offline game audio. Volume is normalized 0..1; enemy distance is in scene units. */
export function createAudio() {
  let ctx, bus, master, sniperBus, sniperMaster, sniperWetSend, crackCurve, noiseBuffer;
  let volume = 0.58;
  let lastShot = -Infinity, lastEnemy = -Infinity, lastStep = -Infinity;
  let lastEnemyStep = -Infinity;
  let lastHurt = -Infinity, lastFeedback = -Infinity;
  let stepSide = 1;
  let reloadSounds = [];
  let parked = null, unlocked = false, resuming = false;

  function createCanyonImpulse(audioCtx, seconds = 1.45) {
    const rate = audioCtx.sampleRate;
    const len = Math.max(64, Math.floor(rate * seconds));
    const buffer = audioCtx.createBuffer(2, len, rate);
    const taps = [
      [0.026, 0.55, 0.34],
      [0.051, 0.32, 0.52],
      [0.088, 0.44, 0.28],
      [0.142, 0.25, 0.38],
      [0.215, 0.28, 0.22],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / rate;
        const white = Math.random() * 2 - 1;
        const alpha = clamp(0.45 * Math.exp(-t * 2.1) + 0.04, 0.03, 0.5);
        lp += alpha * (white - lp);
        const decay = Math.exp(-t * 2.65) * (1 - Math.exp(-t * 28));
        data[i] = lp * decay * 0.60;
      }
      for (const [delayS, gainL, gainR] of taps) {
        const idx = Math.floor(delayS * rate);
        const g = ch === 0 ? gainL : gainR;
        for (let k = 0; k < 24 && idx + k < len; k++) {
          data[idx + k] += (Math.random() * 2 - 1) * g * (1 - k / 24) * 0.40;
        }
      }
    }
    return buffer;
  }

  // Opening the output device inside `new AudioContext()` blocks the main thread for tens of
  // milliseconds (14-96 ms measured in Chrome on Windows), so the graph is built while the scene
  // loads and the match-entry click only resumes it. A context that starts running (autoplay
  // allowed, e.g. the desktop build) is suspended again: the menu stays silent as before.
  function prepare() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    try {
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioContext();
        // unlock() awaits this, so a click that lands before the suspension settles still ends running.
        parked = ctx.state === 'running' ? ctx.suspend().catch(() => {}) : null;
        bus = ctx.createDynamicsCompressor();
        bus.threshold.value = -20;
        bus.knee.value = 17;
        bus.ratio.value = 5;
        bus.attack.value = 0.003;
        bus.release.value = 0.13;

        const softLimit = ctx.createWaveShaper();
        const curve = new Float32Array(1025);
        for (let i = 0; i < curve.length; i++) {
          const x = i / (curve.length - 1) * 2 - 1;
          curve[i] = 0.68 * Math.tanh(x / 0.68);
        }
        softLimit.curve = curve;
        master = ctx.createGain();
        master.gain.value = volume * 0.65;
        bus.connect(softLimit).connect(master).connect(ctx.destination);

        // Dedicated high-headroom sniper bus: transparent safety peak limiter ONLY above -1.8 dB
        // so transient crack & uncompressed sub-bass retain full physical weight without clipping.
        sniperBus = ctx.createDynamicsCompressor();
        sniperBus.threshold.value = -1.8;
        sniperBus.knee.value = 3.0;
        sniperBus.ratio.value = 14;
        sniperBus.attack.value = 0.001;
        sniperBus.release.value = 0.085;
        sniperMaster = ctx.createGain();
        sniperMaster.gain.value = volume * 0.92;
        sniperBus.connect(sniperMaster).connect(ctx.destination);

        crackCurve = new Float32Array(513);
        for (let i = 0; i < crackCurve.length; i++) {
          const x = (i / (crackCurve.length - 1)) * 2 - 1;
          crackCurve[i] = Math.tanh(x * 1.65) * 0.92;
        }

        sniperWetSend = null;
        if (typeof ctx.createConvolver === 'function') {
          try {
            const convolver = ctx.createConvolver();
            convolver.buffer = createCanyonImpulse(ctx, 1.45);
            const wetFilter = ctx.createBiquadFilter();
            wetFilter.type = 'lowpass';
            wetFilter.frequency.value = 1850;
            sniperWetSend = ctx.createGain();
            sniperWetSend.gain.value = 0.42;
            sniperWetSend.connect(convolver).connect(wetFilter).connect(sniperBus);
          } catch {
            sniperWetSend = null;
          }
        }

        noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.8), ctx.sampleRate);
        const samples = noiseBuffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      return true;
    } catch {
      // Drop a half-built graph so the next call rebuilds it instead of reporting success.
      const failed = ctx;
      ctx = undefined;
      parked = null;
      try { failed?.close?.()?.catch?.(() => {}); } catch { /* already unusable */ }
      return false;
    }
  }

  async function unlock() {
    if (!prepare()) return false;
    // Pointer lock can enter the match before resume() settles; until then voices are scheduled
    // on the paused clock and start the moment it resumes, so the spawn cue is not lost.
    // The paused clock does not advance, so rate-limited repeats of the same sound
    // can queue only their first occurrence until resume completes.
    unlocked = resuming = true;
    try {
      if (parked) await parked;
      parked = null;
      if (ctx.state !== 'running') await ctx.resume();
      return ctx.state === 'running';
    } catch {
      // No audio device, or the browser would not unlock outside a user gesture.
      return false;
    } finally {
      resuming = false;
    }
  }

  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    volume = clamp(value, 0, 1);
    if (ctx && ctx.state !== 'closed') {
      if (master) master.gain.setTargetAtTime(volume * 0.65, ctx.currentTime, 0.022);
      if (sniperMaster) sniperMaster.gain.setTargetAtTime(volume * 0.92, ctx.currentTime, 0.022);
    }
  }

  function time() {
    if (!unlocked) return -Infinity; // Autoplay may still be running while prepare's suspend is pending.
    const live = ctx?.state === 'running' || (resuming && ctx?.state === 'suspended');
    return live && volume > 0 ? ctx.currentTime : -Infinity;
  }

  // Give every voice a short attack and tail. The destination is bounded even
  // if multiple bots and player feedback overlap in the same video frame.
  function voice(source, filters, t, amp, duration, pan, attack, noiseOffset) {
    if (amp <= floor) return;
    const chain = [source, ...filters];
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(floor, t);
    envelope.gain.linearRampToValueAtTime(amp, t + attack);
    envelope.gain.exponentialRampToValueAtTime(floor, t + duration);
    chain.push(envelope);
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      chain.push(panner);
    }
    for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
    chain[chain.length - 1].connect(bus);
    source.onended = () => {
      for (const node of chain) node.disconnect();
    };
    if (noiseOffset !== undefined) source.start(t, noiseOffset);
    else source.start(t);
    source.stop(t + duration + 0.008);
    return source;
  }

  function noise(t, amp, duration, type, frequency, q = 0.8, pan = 0, endFrequency = frequency, attack = 0.002, offset) {
    if (amp <= floor) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(frequency, t);
    if (endFrequency !== frequency) filter.frequency.exponentialRampToValueAtTime(endFrequency, t + duration);
    return voice(source, [filter], t, amp, duration, pan, attack, offset ?? Math.random() * (noiseBuffer.duration - duration - 0.012));
  }

  function tone(t, amp, duration, from, to = from, type = 'sine', pan = 0, attack = 0.003) {
    if (amp <= floor) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    return voice(osc, [], t, amp, duration, pan, attack);
  }

  // High-headroom sniper bus voice helpers (preserves full transient & sub-bass headroom).
  function sniperVoice(source, filters, t, amp, duration, pan = 0, attack = 0.0015, { noiseOffset, sendWet = 0, shape = false } = {}) {
    if (amp <= floor) return;
    const chain = [source, ...filters];
    if (shape && crackCurve) {
      const ws = ctx.createWaveShaper();
      ws.curve = crackCurve;
      chain.push(ws);
    }
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(floor, t);
    envelope.gain.linearRampToValueAtTime(amp, t + attack);
    envelope.gain.exponentialRampToValueAtTime(floor, t + duration);
    chain.push(envelope);
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      chain.push(panner);
    }
    for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
    const tail = chain[chain.length - 1];
    let wetTap = null;
    if (sendWet > 0 && sniperWetSend) {
      wetTap = ctx.createGain();
      wetTap.gain.value = sendWet;
      tail.connect(wetTap);
      wetTap.connect(sniperWetSend);
    }
    tail.connect(sniperBus);
    source.onended = () => {
      for (const node of chain) node.disconnect();
      if (wetTap) wetTap.disconnect();
    };
    if (noiseOffset !== undefined) source.start(t, noiseOffset);
    else source.start(t);
    source.stop(t + duration + 0.015);
    return source;
  }

  function sniperNoise(t, amp, duration, type, f0, q = 0.8, pan = 0, f1 = f0, attack = 0.001, opts = {}) {
    if (amp <= floor) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(f1, t + duration);
    const maxOffset = Math.max(0.01, noiseBuffer.duration - duration - 0.02);
    return sniperVoice(source, [filter], t, amp, duration, pan, attack, { ...opts, noiseOffset: Math.random() * maxOffset });
  }

  function sniperTone(t, amp, duration, f0, f1 = f0, type = 'sine', pan = 0, attack = 0.0015, { f2, tMid, lpFreq = 0, sendWet = 0 } = {}) {
    if (amp <= floor) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (tMid && f2) {
      osc.frequency.exponentialRampToValueAtTime(f1, t + tMid);
      osc.frequency.exponentialRampToValueAtTime(f2, t + duration);
    } else if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(f1, t + duration);
    }
    const filters = [];
    if (lpFreq > 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lpFreq;
      filters.push(lp);
    }
    return sniperVoice(osc, filters, t, amp, duration, pan, attack, { sendWet });
  }

  function pistolReport(t, gain, pan, color = 1) {
    // Dry snap, compact mid-bass punch and a quick click. No echo or sustained low end over footsteps.
    const grit = 0.94 + Math.random() * 0.12;
    noise(t, 0.245 * gain, 0.046, 'bandpass', 3390 * color * grit, 0.8, pan, 1310 * color, 0.0011);
    tone(t, 0.087 * gain, 0.038, 238 * grit, 96, 'triangle', pan, 0.002);
    noise(t + 0.017, 0.048 * gain, 0.028, 'bandpass', 4800 * color, 2.25, pan, 2300 * color);
  }

  function shot(precision = false, distinct = false) {
    const t = time();
    if (!Number.isFinite(t) || (!distinct && t - lastShot < 0.045)) return;
    lastShot = t;
    if (precision === 'pistol') return pistolReport(t, 1, 0);
    const isSniper = precision === true || precision === 'sniper';
    const grit = 0.94 + Math.random() * 0.12;
    if (isSniper) {
      // 4-Layer High-Headroom Anti-Materiel Heavy Sniper Synth (uncompressed sub + crisp crack + bolt + wide canyon tail)
      // Layer 1: Supersonic high-frequency crack & muzzle impulse
      sniperNoise(t, 0.86, 0.022, 'highpass', 2100 * grit, 0.6, 0, 980, 0.0005, { shape: true, sendWet: 0.45 });
      sniperNoise(t, 0.76, 0.105, 'bandpass', 3600 * grit, 0.75, -0.14, 720, 0.0008, { shape: true, sendWet: 0.72 });
      sniperNoise(t + 0.004, 0.66, 0.135, 'bandpass', 2350 * grit, 0.68, 0.16, 420, 0.0012, { shape: true, sendWet: 0.68 });
      sniperNoise(t + 0.007, 0.28, 0.068, 'highpass', 4400 * grit, 0.9, 0.08, 6800, 0.002, { sendWet: 0.25 });

      // Layer 2: Clean, uncompressed chest-thump sub-bass cannon punch
      sniperTone(t, 0.90, 0.42, 152 * grit, 46, 'sine', 0, 0.0015, { tMid: 0.058, f2: 26 });
      sniperTone(t, 0.44, 0.21, 224 * grit, 54, 'triangle', 0, 0.002, { lpFreq: 420, sendWet: 0.18 });
      sniperTone(t, 0.36, 0.032, 680 * grit, 145, 'sine', 0, 0.0008);

      // Layer 3: Heavy metallic breech/bolt ring + post-fire magnetic-bolt vent cycle (matches auto-unscope timing)
      sniperNoise(t + 0.015, 0.25, 0.085, 'bandpass', 1280 * grit, 2.3, 0.22, 620, 0.002, { sendWet: 0.22 });
      sniperTone(t + 0.014, 0.082, 0.145, 960 * grit, 890, 'triangle', 0.20, 0.002);
      sniperTone(t + 0.018, 0.052, 0.120, 1640 * grit, 1510, 'sine', -0.16, 0.002);
      sniperTone(t + 0.020, 0.030, 0.095, 2820 * grit, 2640, 'sine', 0.24, 0.002);
      sniperNoise(t + 0.27, 0.13, 0.055, 'bandpass', 2950, 1.7, 0.28, 1550, 0.003);
      sniperTone(t + 0.275, 0.058, 0.042, 2150, 1280, 'triangle', 0.28, 0.0015);
      sniperTone(t + 0.365, 0.066, 0.048, 1680, 920, 'triangle', 0.24, 0.0015);
      sniperNoise(t + 0.362, 0.10, 0.040, 'highpass', 2600, 1.4, 0.24, 1800, 0.002);

      // Layer 4: Wide open-air stereo canyon / harbor thunder tail
      sniperNoise(t + 0.036, 0.40, 0.56, 'bandpass', 620, 0.58, -0.46, 145, 0.016, { sendWet: 0.88 });
      sniperNoise(t + 0.068, 0.34, 0.72, 'bandpass', 510, 0.54, 0.48, 118, 0.022, { sendWet: 0.90 });
      sniperNoise(t + 0.165, 0.17, 0.88, 'lowpass', 440, 0.6, -0.18, 120, 0.038, { sendWet: 0.55 });
      return;
    }
    const rifleGrit = 0.91 + Math.random() * 0.18;
    noise(t, 0.44, 0.076, 'bandpass', 2150 * rifleGrit, 0.65, 0.06, 510, 0.0015);
    tone(t, 0.16, 0.087, 144 * rifleGrit, 44, 'triangle', 0.05, 0.002);
    noise(t + 0.011, 0.16, 0.060, 'highpass', 2700 * rifleGrit, 0.61, 0.19, 1420);
    noise(t + 0.034, 0.15, 0.24, 'bandpass', 590, 0.51, -0.12, 240, 0.009);
    noise(t + 0.10, 0.041, 0.16, 'bandpass', 820, 0.74, 0.27, 510, 0.012);
  }

  function enemyShot(distance = 0, pan = 0, weapon = 'rifle') {
    const t = time();
    if (!Number.isFinite(t) || t - lastEnemy < 0.023) return;
    distance = Number.isFinite(distance) ? Math.max(0, distance) : 0;
    pan = Number.isFinite(pan) ? clamp(pan, -1, 1) * 0.84 : 0;
    const isSniper = weapon === 'sniper' || weapon === true;
    const isPistol = weapon === 'pistol';
    const maxDist = isSniper ? 165 : isPistol ? 61 : 105;
    if (distance > maxDist) return;
    lastEnemy = t;

    if (isPistol) {
      const gain = 0.64 / (1 + distance * 0.10 + distance * distance * 0.0018);
      return pistolReport(t, gain, pan, 1 / (1 + distance * 0.029));
    }
    if (isSniper) {
      // Heavy distant anti-materiel sniper report: unmistakable deep boom + supersonic crack + canyon echo
      const g = 1 / (1 + distance * 0.052 + distance * distance * 0.00055);
      const color = 2250 / (1 + distance * 0.024);
      const grit = 0.93 + Math.random() * 0.14;
      const echoDelay = 0.042 + Math.min(0.085, distance * 0.0014);
      sniperNoise(t, 0.58 * g, 0.115, 'bandpass', color * grit, 0.72, pan, color * 0.34, 0.0015, { shape: true, sendWet: 0.65 });
      sniperTone(t, 0.62 * g, 0.32, 128 * grit, 32, 'sine', pan, 0.002, { tMid: 0.07, f2: 26 });
      sniperTone(t, 0.28 * g, 0.18, 195 * grit, 48, 'triangle', pan * 0.85, 0.003, { lpFreq: 360 });
      sniperNoise(t + echoDelay, 0.32 * g, 0.52, 'bandpass', color * 0.45, 0.56, pan * 0.52, color * 0.16, 0.016, { sendWet: 0.82 });
      sniperNoise(t + echoDelay + 0.065, 0.22 * g, 0.64, 'lowpass', Math.max(280, color * 0.32), 0.6, -pan * 0.35, 115, 0.026, { sendWet: 0.60 });
      return;
    }

    const g = 1 / (1 + distance * 0.082 + distance * distance * 0.0012);
    const color = 1560 / (1 + distance * 0.028);
    noise(t, 0.25 * g, 0.11, 'bandpass', color * (0.90 + Math.random() * 0.19), 0.77, pan, color * 0.57);
    tone(t, 0.12 * g, 0.10, 117, 43, 'triangle', pan, 0.004);
    noise(t + 0.029 + Math.min(0.06, distance * 0.001), 0.136 * g, 0.23, 'bandpass', color * 0.7, 0.57, pan * 0.62, color * 0.36, 0.012);
  }

  function playRemoteShot(distance = 0, pan = 0, weapon = 'rifle') {
    return enemyShot(distance, pan, weapon);
  }

  function hit(head = false) {
    const t = time();
    if (!Number.isFinite(t) || t - lastFeedback < 0.025) return;
    lastFeedback = t;
    // A short dry tick and a delayed, pitched return cut through the initial
    // transient. Only the precision cue has a second, brighter attack.
    noise(t, head ? .13 : .092, .034, 'bandpass', head ? 3640 : 2250, 2.6, 0, 1190, .001);
    tone(t + .008, .092, head ? .105 : .068, head ? 1480 : 850, head ? 1110 : 420, 'triangle', 0, .002);
    if (head) tone(t + .034, .065, .082, 1880, 1760);
    else tone(t, .085, .054, 260, 95, 'sine', 0, .002);
  }

  function kill(streak = 1) {
    const t = time();
    if (!Number.isFinite(t)) return;
    const tier = Number.isFinite(streak) ? clamp(Math.floor(streak), 1, resolutions.length) : 1;
    const note = resolutions[tier - 1];
    // Leave room for the hit cue, then resolve in the center of the stereo field.
    tone(t + .036, .1, .106, 448, 440, 'triangle', 0, .003);
    tone(t + .083, .088, .184, note * 1.015, note, 'sine', 0, .004);
    tone(t + (tier === 1 ? .083 : .129), .048, .143, note * 1.5, note * 1.5, 'sine', 0, .005);
  }

  function step(speed = 1) {
    const t = time();
    if (!Number.isFinite(t) || t - lastStep < 0.11) return;
    lastStep = t;
    const pace = Number.isFinite(speed) ? clamp(speed, 0, 1) : 1;
    const g = 0.62 + pace * 0.38;
    const p = 0.18 * (stepSide *= -1);
    const grit = 0.85 + Math.random() * 0.30;
    noise(t, 0.135 * g, 0.121, 'lowpass', 600 * grit, 0.52, p, 215, 0.006);
    noise(t + 0.01, 0.117 * g, 0.125, 'bandpass', 1170 * grit, 1.65, p, 515, 0.009);
    tone(t, 0.039 * g, 0.052, 93 * grit, 53, 'sine', p, 0.004);
  }

  function enemyStep(distance, pan, speed) {
    const t = time();
    if (!Number.isFinite(t) || t - lastEnemyStep < .06 || !Number.isFinite(distance) ||
        distance < 0 || distance > STEP_RANGE || !Number.isFinite(pan) || !Number.isFinite(speed) || speed <= 0) return;
    lastEnemyStep = t;
    const p = clamp(pan, -1, 1) * .84;
    const pace = .62 + .38 * Math.min(1, speed / 5.35);
    // Match the player's heel band up close, then halve the gain at 8 m.
    const gain = .66 / (1 + (distance / 8) ** 2.4);
    // voice() skips the equal-power panner at center, duplicating mono into both ears.
    const g = gain * pace * (p === 0 ? Math.SQRT1_2 : 1);
    // Sample the existing noise by audio time without consuming gameplay random draws.
    const offset = t % 1.4;
    // Heel, then sole. Let the low thump recede faster than the directional cues.
    noise(t, .119 * g, .06, 'bandpass', 2550, 2.4, p, 1800, .003, offset);
    noise(t + .01, .162 * g, .106, 'bandpass', 1600, 2.3, p, 1050, .008, offset + .12);
    tone(t, .012 * g / (1 + .08 * distance), .052, 93, 53, 'sine', p, .004);
  }

  function stopReload() {
    for (const sound of reloadSounds) sound.stop();
    reloadSounds = [];
  }
  // Beats are authored on the 1.2 s rifle reload. Longer reloads stretch the onsets, not the sounds.
  function reload(duration = 1.2) {
    const k = duration > 0 ? duration / 1.2 : 1;
    const t = time();
    if (!Number.isFinite(t)) return;
    stopReload();
    reloadSounds = [
      // Beat 1 (0.00s): crisp cant & support-hand grab rustle
      noise(t, 0.14, 0.15, 'bandpass', 1240, 1.1, 0.25, 930, 0.018),
      // Beat 2 (0.18s / 15%): latch break + mag extraction snap
      noise(t + 0.18 * k, 0.21, 0.077, 'bandpass', 1980, 1.8, 0.31, 810),
      tone(t + 0.185 * k, 0.07, 0.056, 406, 258, 'triangle', 0.22),
      // Beat 3 (0.45s / 37.5%): fresh magazine pouch draw
      noise(t + 0.45 * k, 0.11, 0.165, 'bandpass', 1470, 1.2, -0.16, 2080, 0.018),
      // Beat 4 (0.70s / 58.3%): high-acceleration mag slam & magwell lock clunk
      noise(t + 0.70 * k, 0.24, 0.125, 'bandpass', 2030, 1.38, 0.17, 610),
      tone(t + 0.704 * k, 0.092, 0.076, 242, 118, 'triangle', 0.13),
      // Beat 5 (0.85s / 70.8%): palm slap onto bolt-release / charging handle metallic snap
      noise(t + 0.85 * k, 0.15, 0.085, 'bandpass', 3150, 1.35, 0.25, 1340),
      tone(t + 0.853 * k, 0.058, 0.044, 2860, 1420, 'triangle', 0.22, 0.0015),
    ];
  }
  function equip(weapon) {
    const t = time();
    if (!Number.isFinite(t)) return;
    if (weapon === 'knife') {
      // CS:GO balisong metallic flip-clack-lock: light whip + 3 crisp staggered metallic clicks.
      noise(t, 0.085, 0.11, 'bandpass', 1120, 0.85, 0.16, 2320, 0.014);
      tone(t + 0.065, 0.052, 0.036, 3120, 1840, 'triangle', 0.20, 0.0015);
      noise(t + 0.064, 0.042, 0.022, 'highpass', 3600, 1.4, 0.20, 2400, 0.001);
      noise(t + 0.125, 0.064, 0.095, 'bandpass', 1480, 1.0, 0.10, 2860, 0.016);
      tone(t + 0.195, 0.058, 0.040, 2760, 1490, 'triangle', 0.15, 0.0015);
      tone(t + 0.315, 0.068, 0.048, 2380, 1180, 'triangle', 0.12, 0.0015);
      tone(t + 0.318, 0.030, 0.032, 4120, 2860, 'sine', 0.14, 0.001);
    } else {
      noise(t, 0.09, 0.10, 'bandpass', 970, 0.8, 0.18, 1750, 0.014);
      noise(t + 0.13, 0.12, 0.078, 'bandpass', 1650, 1.8, 0.14, 770);
    }
  }
  function remoteSlash(distance, pan) {
    const t = time();
    if (Number.isFinite(t)&&distance<14) noise(t,.17/(1+distance*.24),.145,'bandpass',780,.92,pan,3250,.054);
  }
  function slash(heavy = false) {
    const t = time();
    if (!Number.isFinite(t)) return;
    const grit = 0.92 + Math.random() * 0.16;
    if (heavy) {
      // Brief coiled low-mid whip + handle flip click, followed by heavier punchy blade thrust burst.
      noise(t, 0.11, 0.105, 'bandpass', 520 * grit, 1.05, 0.14, 1380, 0.018);
      tone(t + 0.035, 0.042, 0.036, 2650 * grit, 1520, 'triangle', 0.18, 0.002);
      noise(t + 0.105, 0.26, 0.175, 'bandpass', 620 * grit, 0.78, -0.08, 2550, 0.022);
      tone(t + 0.115, 0.13, 0.115, 168 * grit, 54, 'triangle', -0.05, 0.006);
      noise(t + 0.125, 0.12, 0.095, 'highpass', 2200 * grit, 0.9, -0.10, 3900, 0.012);
    } else {
      // Crisp high-speed slice whoosh.
      noise(t, 0.185, 0.132, 'bandpass', 960 * grit, 0.96, -0.10, 3750 * grit, 0.034);
      noise(t + 0.022, 0.075, 0.085, 'highpass', 2600 * grit, 0.85, 0.08, 4200, 0.018);
    }
  }
  function inspectKnife() {
    const t = time();
    if (!Number.isFinite(t)) return;
    const grit = 0.95 + Math.random() * 0.10;
    noise(t, 0.045, 0.08, 'bandpass', 1550 * grit, 1.1, 0.12, 2600, 0.012);
    tone(t + 0.035, 0.038, 0.030, 3260 * grit, 2040, 'triangle', 0.16, 0.0015);
    tone(t + 0.115, 0.042, 0.032, 2840 * grit, 1680, 'triangle', 0.12, 0.0015);
    tone(t + 0.195, 0.034, 0.028, 3480 * grit, 2240, 'triangle', 0.15, 0.0015);
  }

  function empty() {
    const t = time();
    if (!Number.isFinite(t) || t - lastShot < 0.12) return;
    lastShot = t;
    noise(t, 0.18, 0.062, 'bandpass', 2480, 2.1, 0.24, 1560);
    tone(t, 0.053, 0.058, 636, 348, 'triangle', 0.15);
  }

  function hurt() {
    const t = time();
    if (!Number.isFinite(t) || t - lastHurt < 0.09) return;
    lastHurt = t;
    noise(t, 0.19, 0.107, 'lowpass', 760, 0.75, 0, 230, 0.004);
    tone(t, 0.145, 0.178, 157, 57, 'triangle', 0, 0.011);
    tone(t + 0.028, 0.044, 0.18, 230, 143, 'sine', -0.09, 0.018);
  }

  function spawn() {
    const t = time();
    if (!Number.isFinite(t)) return;
    noise(t, 0.078, 0.24, 'bandpass', 730, 0.9, 0, 1630, 0.052);
    tone(t + 0.04, 0.079, 0.28, 261, 293, 'sine', -0.13, 0.028);
    tone(t + 0.13, 0.067, 0.29, 436, 441, 'sine', 0.14, 0.032);
  }

  return { prepare, unlock, shot, enemyShot, playRemoteShot, hit, kill, step, enemyStep, reload, stopReload, equip, slash, remoteSlash, inspectKnife, empty, hurt, spawn, setVolume };
}
