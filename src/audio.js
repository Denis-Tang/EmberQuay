const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const floor = 0.0001;

/** Offline game audio. Volume is normalized 0..1; enemy distance is in scene units. */
export function createAudio() {
  let ctx, bus, master, noiseBuffer;
  let volume = 0.58;
  let lastShot = -Infinity, lastEnemy = -Infinity, lastStep = -Infinity;
  let lastHurt = -Infinity, lastFeedback = -Infinity;
  let stepSide = 1;
  let reloadSounds = [];

  async function unlock() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    try {
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioContext();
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

        noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.4), ctx.sampleRate);
        const samples = noiseBuffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') await ctx.resume();
      return ctx.state === 'running';
    } catch {
      // No audio device, or the browser would not unlock outside a user gesture.
      return false;
    }
  }

  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    volume = clamp(value, 0, 1);
    if (ctx && master && ctx.state !== 'closed') {
      master.gain.setTargetAtTime(volume * 0.65, ctx.currentTime, 0.022);
    }
  }

  function time() {
    return ctx?.state === 'running' && volume > 0 ? ctx.currentTime : -Infinity;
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

  function noise(t, amp, duration, type, frequency, q = 0.8, pan = 0, endFrequency = frequency, attack = 0.002) {
    if (amp <= floor) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(frequency, t);
    if (endFrequency !== frequency) filter.frequency.exponentialRampToValueAtTime(endFrequency, t + duration);
    return voice(source, [filter], t, amp, duration, pan, attack, Math.random() * (noiseBuffer.duration - duration - 0.012));
  }

  function tone(t, amp, duration, from, to = from, type = 'sine', pan = 0, attack = 0.003) {
    if (amp <= floor) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    return voice(osc, [], t, amp, duration, pan, attack);
  }

  function shot(precision=false) {
    const t = time();
    if (t - lastShot < 0.045 || !Number.isFinite(t)) return;
    lastShot = t;
    const grit = 0.91 + Math.random() * 0.18;
    if(precision){
      tone(t,.26,.21,112,32,'triangle',0,.003);
      noise(t+.045,.18,.37,'bandpass',780,.64,-.12,175,.014);
      tone(t+.14,.039,.19,610,380,'sine',.2,.017);
    }
    noise(t, 0.44, 0.076, 'bandpass', 2150 * grit, 0.65, 0.06, 510, 0.0015);
    tone(t, 0.16, 0.087, 144 * grit, 44, 'triangle', 0.05, 0.002);
    noise(t + 0.011, 0.16, 0.060, 'highpass', 2700 * grit, 0.61, 0.19, 1420);
    noise(t + 0.034, 0.15, 0.24, 'bandpass', 590, 0.51, -0.12, 240, 0.009);
    noise(t + 0.10, 0.041, 0.16, 'bandpass', 820, 0.74, 0.27, 510, 0.012);
  }

  function enemyShot(distance = 0, pan = 0) {
    const t = time();
    if (!Number.isFinite(t) || t - lastEnemy < 0.023) return;
    distance = Number.isFinite(distance) ? Math.max(0, distance) : 0;
    pan = Number.isFinite(pan) ? clamp(pan, -1, 1) * 0.84 : 0;
    if (distance > 105) return;
    lastEnemy = t;
    const g = 1 / (1 + distance * 0.082 + distance * distance * 0.0012);
    const color = 1560 / (1 + distance * 0.028);
    noise(t, 0.25 * g, 0.11, 'bandpass', color * (0.90 + Math.random() * 0.19), 0.77, pan, color * 0.57);
    tone(t, 0.12 * g, 0.10, 117, 43, 'triangle', pan, 0.004);
    noise(t + 0.029 + Math.min(0.06, distance * 0.001), 0.136 * g, 0.23, 'bandpass', color * 0.7, 0.57, pan * 0.62, color * 0.36, 0.012);
  }

  function hit(head = false) {
    const t = time();
    if (!Number.isFinite(t) || t - lastFeedback < 0.025) return;
    lastFeedback = t;
    noise(t, head ? 0.145 : 0.074, 0.042, 'bandpass', head ? 3410 : 1910, 2.9, 0, 1250);
    tone(t + 0.005, head ? 0.105 : 0.078, head ? 0.111 : 0.071, head ? 1260 : 810, head ? 790 : 505, 'sine');
    if (head) tone(t + 0.021, 0.05, 0.075, 1790, 1670);
  }

  function kill() {
    const t = time();
    if (!Number.isFinite(t)) return;
    tone(t + 0.017, 0.10, 0.133, 440, 435, 'triangle', 0, 0.009);
    tone(t + 0.069, 0.081, 0.235, 668, 659, 'sine', 0.09, 0.005);
    tone(t + 0.098, 0.041, 0.175, 1001, 989, 'sine', -0.12, 0.011);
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

  function stopReload() {
    for (const sound of reloadSounds) sound.stop();
    reloadSounds = [];
  }
  function reload() {
    const t = time();
    if (!Number.isFinite(t)) return;
    stopReload();
    reloadSounds = [
      noise(t, 0.15, 0.17, 'bandpass', 1240, 1.1, 0.25, 930, 0.02),
      noise(t + 0.18, 0.21, 0.077, 'bandpass', 1980, 1.8, 0.31, 810),
      tone(t + 0.185, 0.07, 0.056, 406, 258, 'triangle', 0.22),
      noise(t + 0.45, 0.11, 0.173, 'bandpass', 1470, 1.2, -0.16, 2080, 0.018),
      noise(t + 0.64, 0.23, 0.128, 'bandpass', 2030, 1.38, 0.17, 610),
      tone(t + 0.645, 0.082, 0.076, 234, 127, 'triangle', 0.13),
      noise(t + 0.82, 0.13, 0.087, 'bandpass', 3150, 1.28, 0.25, 1340),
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

  return { unlock, shot, enemyShot, hit, kill, step, reload, stopReload, equip, slash, remoteSlash, inspectKnife, empty, hurt, spawn, setVolume };
}
