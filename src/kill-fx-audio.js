// Self-contained procedural WebAudio Kill-Finisher synthesizer (zero imports, independent of src/audio.js).

const FLOOR = 0.0001;
const MIN_ATTACK = 0.002;
const STOP_PAD = 0.006;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const STREAK_FREQUENCIES_MINOR = Object.freeze([659.25, 739.99, 783.99, 880.0, 987.77]);
export const STREAK_FREQUENCIES_MAJOR_ACE = Object.freeze([659.25, 830.61, 987.77]);
const ACE_MINOR_CHORD = Object.freeze([
  STREAK_FREQUENCIES_MINOR[0],
  STREAK_FREQUENCIES_MINOR[2],
  STREAK_FREQUENCIES_MINOR[4],
]);

const WEAPON_STYLE_TO_ARCHETYPE = {
  'pistol:tactical': 'ash_burst',
  'pistol:luminous': 'cryo_shatter',
  'pistol:shadow': 'cyber_derez',
  'rifle:tactical': 'ash_burst',
  'knife:tactical': 'ash_burst',
  'sniper:luminous': 'seraph_ascension',
  'sniper:tactical': 'voltaic_arc',
  'rifle:luminous': 'cryo_shatter',
  'knife:luminous': 'cryo_shatter',
  'rifle:shadow': 'cyber_derez',
  'sniper:shadow': 'void_implosion',
  'knife:shadow': 'void_implosion',
};

function resolveArchetype(archetypeId, weapon, style) {
  if (archetypeId && Object.prototype.hasOwnProperty.call(KILL_FX_AUDIO_RECIPES, archetypeId)) {
    return archetypeId;
  }
  const key = `${weapon || ''}:${style || ''}`;
  return WEAPON_STYLE_TO_ARCHETYPE[key] || 'ash_burst';
}

export const KILL_FX_AUDIO_RECIPES = Object.freeze({
  ash_burst: Object.freeze({
    id: 'ash_burst',
    name: '灰烬粉尘爆散',
    aceScale: 'minor',
    bodyDuration: 0.36,
    headshotDuration: 0.42,
    aceDuration: 0.49,
    layers: Object.freeze({
      transient: '135→52Hz 低频瞬态重击 + 2.4kHz 高通火花脆响',
      texture: '900→3400Hz 余烬带通噪声扫频 + 4次火星爆裂微脉冲',
      reward: '温暖三角波连杀音阶 + 二次泛音 + 爆头3.1kHz金属叮响',
    }),
  }),
  seraph_ascension: Object.freeze({
    id: 'seraph_ascension',
    name: '圣羽星穹升天',
    aceScale: 'major',
    bodyDuration: 0.43,
    headshotDuration: 0.48,
    aceDuration: 0.53,
    layers: Object.freeze({
      transient: '1760Hz 轻脆铃击 + 105→65Hz 暖底铺垫',
      texture: '900→3600Hz 柔和羽翼扬升气流噪声扫频',
      reward: '±5音分双失谐圣洁正弦 + 五度泛音 + E大调五杀光耀和弦',
    }),
  }),
  voltaic_arc: Object.freeze({
    id: 'voltaic_arc',
    name: '苍雷电磁击穿',
    aceScale: 'minor',
    bodyDuration: 0.32,
    headshotDuration: 0.38,
    aceDuration: 0.46,
    layers: Object.freeze({
      transient: '2400→190Hz 高速锯齿电弧下劈 + 4.2kHz 火花脆裂',
      texture: '1800→5200Hz 电磁带通撕裂 + 3次高频电弧抖动脉冲',
      reward: '3.2kHz 低通方波/三角波混合音色 + 爆头3.6kHz锋锐电鸣',
    }),
  }),
  cryo_shatter: Object.freeze({
    id: 'cryo_shatter',
    name: '棱晶脉冲爆碎',
    aceScale: 'minor',
    bodyDuration: 0.39,
    headshotDuration: 0.45,
    aceDuration: 0.51,
    layers: Object.freeze({
      transient: '0-48ms 3kHz 冰封脆裂 + 1600→2600Hz 结晶锁频上扫',
      texture: '50-200ms 6声错落高Q玻璃晶屑清脆叮响(2.5–6.3kHz)',
      reward: '纯净玻璃正弦 + 2.76x 钟琴非谐泛音 + 爆头5.2kHz冰棱高光',
    }),
  }),
  cyber_derez: Object.freeze({
    id: 'cyber_derez',
    name: '暗影矩阵解构',
    aceScale: 'minor',
    bodyDuration: 0.33,
    headshotDuration: 0.39,
    aceDuration: 0.47,
    layers: Object.freeze({
      transient: '980→140Hz 方波数字冲击 + 3.8kHz 故障脉冲',
      texture: '3步量化微型数字琶音(1.0x→1.5x→2.0x)',
      reward: '2:1 FM式电子拨弦 + 爆头双比特八度闪鸣',
    }),
  }),
  void_implosion: Object.freeze({
    id: 'void_implosion',
    name: '虚空奇点坍缩',
    aceScale: 'minor',
    bodyDuration: 0.43,
    headshotDuration: 0.47,
    aceDuration: 0.53,
    layers: Object.freeze({
      transient: '0-145ms 倒包络吸噬噪声(280→2100Hz) + 引力弯音下沉再拉升',
      texture: '145ms 奇点真空瞬爆(155→46Hz) + 3.2kHz 撕裂瞬态',
      reward: '145ms 锁定空灵共鸣三角钟音 + 爆头3.52kHz高次晶鸣',
    }),
  }),
});

/**
 * Schedules a kill-finisher SFX on any standard or mock AudioContext.
 * Clean mode keeps the recognizable attack and reward while dropping decorative voices.
 * Returns { archetypeId, endTime, voiceCount, peakGainSum, duration, streakFrequency, chordFrequencies }.
 */
export function scheduleKillFinisherOnContext(
  ctx,
  destination,
  noiseBuffer,
  { archetypeId, weapon, style, head = false, streak = 1, startTime, quality } = {},
) {
  const id = resolveArchetype(archetypeId, weapon, style);
  const clean = quality === 'clean';
  const t0 = Number.isFinite(startTime) ? startTime : (ctx?.currentTime ?? 0);
  const tier = clamp(Math.round(streak || 1), 1, 5);
  const isHead = !!head;
  const isAce = tier >= 5;
  const streakFreq = STREAK_FREQUENCIES_MINOR[tier - 1];
  const aceChord = id === 'seraph_ascension' ? STREAK_FREQUENCIES_MAJOR_ACE : ACE_MINOR_CHORD;

  let voiceCount = 0;
  let peakGainSum = 0;
  let maxEnd = t0;
  let noiseCursor = 0.03;

  function scheduleVoice(source, filters, onset, amp, dur, attack, noiseOffset) {
    if (!ctx || !destination || amp <= FLOOR || dur <= MIN_ATTACK) return;
    const safeAttack = clamp(Math.max(MIN_ATTACK, attack), MIN_ATTACK, Math.max(MIN_ATTACK, dur - 0.002));
    // Hard ceiling keeping total cue duration strictly <= 0.55s.
    const maxDur = Math.max(safeAttack + 0.004, (t0 + 0.544) - onset);
    const safeDur = Math.min(dur, maxDur);
    if (safeDur <= safeAttack) return;

    const env = ctx.createGain();
    env.gain.setValueAtTime(FLOOR, onset);
    env.gain.linearRampToValueAtTime(amp, onset + safeAttack);
    env.gain.exponentialRampToValueAtTime(FLOOR, onset + safeDur);

    const chain = [source, ...filters, env];
    for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
    env.connect(destination);

    source.onended = () => {
      for (let i = 0; i < chain.length; i++) {
        try { chain[i].disconnect(); } catch { /* noop */ }
      }
    };

    const stopAt = onset + safeDur + STOP_PAD;
    if (noiseOffset !== undefined) {
      source.start(onset, noiseOffset);
    } else {
      source.start(onset);
    }
    source.stop(stopAt);

    voiceCount++;
    peakGainSum += amp;
    if (stopAt > maxEnd) maxEnd = stopAt;
  }

  function tone(onset, amp, dur, fromHz, toHz = fromHz, type = 'sine', attack = 0.003, filterSpec = null) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, onset);
    if (toHz !== fromHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), onset + dur);
    }
    const filters = [];
    if (filterSpec) {
      const f = ctx.createBiquadFilter();
      f.type = filterSpec.type;
      f.Q.value = filterSpec.q ?? 1.0;
      f.frequency.setValueAtTime(filterSpec.from, onset);
      if (filterSpec.to && filterSpec.to !== filterSpec.from) {
        f.frequency.exponentialRampToValueAtTime(filterSpec.to, onset + dur);
      }
      filters.push(f);
    }
    scheduleVoice(osc, filters, onset, amp, dur, attack);
  }

  function noise(onset, amp, dur, type, fromHz, toHz = fromHz, q = 1.0, attack = 0.002) {
    if (!noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bufDur = noiseBuffer.duration || 1.0;
    let offset = 0;
    if (bufDur > dur + 0.03) {
      offset = noiseCursor % (bufDur - dur - 0.02);
      noiseCursor += 0.173;
    } else {
      src.loop = true;
      offset = 0;
    }
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(fromHz, onset);
    if (toHz !== fromHz) {
      f.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), onset + dur);
    }
    scheduleVoice(src, [f], onset, amp, dur, attack, offset);
  }

  // Shared helper for L3 musical reward ladder (flat loudness across 1x-5x via harmonic spread).
  function scheduleRewardLayer(onset, baseDur, baseAmp, oscType, { detuneDual = false, inharmonic = 0, fmDecay = false, lpfHz = 0, harmonicMult = 2.0 } = {}) {
    const filter = lpfHz > 0 ? { type: 'lowpass', from: lpfHz, q: 0.9 } : null;
    if (isAce) {
      // 5x Ace resolving 3-note triumph chord (E-minor for normal skins, E-major for Seraph Ascension)
      const noteAmps = [baseAmp * 0.44, baseAmp * 0.38, baseAmp * 0.48];
      const delays = [0, 0.030, 0.062];
      const durs = [baseDur, baseDur * 0.92, Math.min(baseDur + 0.04, (t0 + 0.538) - (onset + delays[2]))];
      for (let i = 0; i < aceChord.length; i++) {
        tone(onset + delays[i], noteAmps[i], Math.max(0.12, durs[i]), aceChord[i], aceChord[i], oscType, 0.004, filter);
      }
      // Clean 75Hz Ace sub-bloom (tight, zero muddy tail)
      tone(onset, 0.075, 0.16, 78, 68, 'sine', 0.006);
      return;
    }

    if (detuneDual) {
      tone(onset, baseAmp * 0.54, baseDur, streakFreq * 0.997, streakFreq * 0.997, 'sine', 0.007);
      tone(onset, baseAmp * 0.54, baseDur, streakFreq * 1.003, streakFreq * 1.003, 'sine', 0.007);
    } else {
      tone(onset, baseAmp, baseDur, streakFreq, streakFreq, oscType, 0.004, filter);
    }

    if (inharmonic > 0) {
      tone(onset + 0.002, baseAmp * 0.32, Math.min(0.16, baseDur * 0.55), streakFreq * inharmonic, streakFreq * inharmonic, 'sine', 0.003);
    } else if (fmDecay) {
      // Simulates 2:1 FM synth-pluck fast 60ms mod-index decay cleanly across all AudioContexts
      tone(onset, baseAmp * 0.48, 0.068, streakFreq * 2.0, streakFreq * 2.0, 'sine', 0.002);
    } else {
      const shimmerFreq = detuneDual ? streakFreq * 1.498 : streakFreq * harmonicMult;
      tone(onset + 0.004, baseAmp * 0.30, baseDur * 0.72, shimmerFreq, shimmerFreq, 'sine', 0.006);
    }

    // Streak 3x subtle octave sparkle; 4x adds E5 harmonic tension dyad
    if (tier === 3) {
      tone(onset + 0.014, 0.036, Math.min(0.16, baseDur * 0.6), streakFreq * 2.0, streakFreq * 2.0, 'sine', 0.004);
    } else if (tier === 4) {
      tone(onset + 0.012, 0.048, Math.min(0.24, baseDur * 0.85), STREAK_FREQUENCIES_MINOR[0], STREAK_FREQUENCIES_MINOR[0], 'triangle', 0.005);
    }
  }

  // -------------------------------------------------------------------------
  // Archetype 3-Layer Synthesis Recipes
  // -------------------------------------------------------------------------
  if (id === 'ash_burst') {
    // L1 Transient (0-32ms): sine thump + high-pass snap
    tone(t0, 0.145, 0.034, 135, 52, 'sine', 0.002);
    noise(t0, 0.095, 0.026, 'highpass', 2400, 2400, 0.9, 0.002);
    // L2 Ember Crackle (15-210ms): swept bandpass + 4 micro cinder pops
    if (!clean) {
      noise(t0 + 0.015, 0.088, 0.165, 'bandpass', 900, 3400, 2.2, 0.006);
      const pops = [[0.026, 3600], [0.062, 4350], [0.104, 5100], [0.148, 5750]];
      for (const [delay, hz] of pops) noise(t0 + delay, 0.038, 0.014, 'bandpass', hz, hz, 4.2, 0.002);
    }
    // L3 Reward Tone (25-350ms)
    scheduleRewardLayer(t0 + 0.025, isHead ? 0.34 : 0.30, 0.115, 'triangle');
    // Headshot metallic bell ping
    if (isHead) {
      tone(t0 + 0.008, 0.082, 0.095, 3100, 3040, 'sine', 0.002);
      tone(t0 + 0.014, 0.036, 0.065, 4120, 4120, 'sine', 0.002);
    }
  } else if (id === 'seraph_ascension') {
    // L1 Transient (0-26ms): soft chime tap + warm low foundation
    tone(t0, 0.082, 0.026, 1760, 1760, 'sine', 0.002);
    tone(t0, 0.105, 0.048, 105, 65, 'sine', 0.003);
    // L2 Wing Lift (10-185ms): airy smooth bandpass sweep
    if (!clean) noise(t0 + 0.010, 0.078, 0.175, 'bandpass', 900, 3600, 1.4, 0.032);
    // L3 Celestial Chime (22-430ms) with E-major 5x Ace!
    scheduleRewardLayer(t0 + 0.022, isHead ? 0.41 : 0.37, 0.12, 'sine', { detuneDual: true });
    if (isHead) {
      const hsHz = Math.min(4200, streakFreq * 4);
      tone(t0 + 0.006, 0.078, 0.115, hsHz, hsHz, 'sine', 0.002);
    }
  } else if (id === 'voltaic_arc') {
    // L1 Transient (0-30ms): sawtooth zap drop + razor high-pass spark crack
    tone(t0, 0.11, 0.030, 2400, 190, 'sawtooth', 0.002, { type: 'lowpass', from: 4800, q: 1.0 });
    noise(t0, 0.095, 0.022, 'highpass', 4200, 4200, 1.0, 0.002);
    // L2 Arc Crackle (18-160ms): electric bandpass sweep + 3 rapid flutter stabs
    if (!clean) {
      noise(t0 + 0.018, 0.082, 0.135, 'bandpass', 1800, 5200, 2.5, 0.003);
      const arcs = [[0.026, 3300], [0.060, 4500], [0.098, 2950]];
      for (const [delay, hz] of arcs) noise(t0 + delay, 0.042, 0.020, 'bandpass', hz, hz * 0.78, 5.0, 0.002);
    }
    // L3 Crisp filtered square/triangle reward tone
    scheduleRewardLayer(t0 + 0.025, isHead ? 0.31 : 0.27, 0.11, 'triangle', { lpfHz: 3200 });
    tone(t0 + 0.025, 0.045, 0.18, streakFreq, streakFreq, 'square', 0.003, { type: 'lowpass', from: 3200, q: 1.0 });
    if (isHead) {
      tone(t0 + 0.005, 0.082, 0.085, 3600, 3150, 'sine', 0.002);
    }
  } else if (id === 'cryo_shatter') {
    // L1 Freeze Lock (0-48ms): tight brittle crack + rising crystalline lock zip
    noise(t0, 0.088, 0.022, 'highpass', 3000, 3000, 1.2, 0.002);
    tone(t0, 0.075, 0.046, 1600, 2600, 'sine', 0.002);
    // L2 Ice Shatter (50-220ms): 6 staggered micro high-Q glass pings synced with 55ms shatter!
    if (!clean) {
      const shards = [
        [0.050, 2500, 0.044],
        [0.062, 3100, 0.050],
        [0.076, 3900, 0.056],
        [0.092, 4700, 0.062],
        [0.110, 5400, 0.068],
        [0.130, 6300, 0.072],
      ];
      for (const [delay, hz, duration] of shards) tone(t0 + delay, 0.036, duration, hz, hz * 0.98, 'sine', 0.002);
    }
    // L3 Glassy sine + 2.76x bell partial
    scheduleRewardLayer(t0 + 0.055, isHead ? 0.35 : 0.31, 0.11, 'sine', { inharmonic: 2.76 });
    if (isHead) {
      tone(t0 + 0.055, 0.075, 0.095, 5200, 5120, 'sine', 0.002);
    }
  } else if (id === 'cyber_derez') {
    // L1 Transient (0-26ms): punchy square drop + short digital glitch tick
    tone(t0, 0.105, 0.025, 980, 140, 'square', 0.002, { type: 'lowpass', from: 3600, q: 1.0 });
    noise(t0, 0.080, 0.016, 'highpass', 3800, 3800, 1.2, 0.002);
    // L2 De-Rez Chirp (20-120ms): 3-step quantized micro-arp (1.0x -> 1.5x -> 2.0x)
    if (!clean) {
      const arpSteps = [[0.022, 1.0], [0.050, 1.5], [0.078, 2.0]];
      for (const [delay, ratio] of arpSteps) {
        const hz = streakFreq * 0.5 * ratio;
        tone(t0 + delay, 0.052, 0.028, hz, hz, 'square', 0.002, { type: 'lowpass', from: 3600, q: 1.0 });
      }
    }
    // L3 Clean FM-style synth pluck
    scheduleRewardLayer(t0 + 0.032, isHead ? 0.31 : 0.27, 0.11, 'triangle', { fmDecay: true });
    if (isHead) {
      // Dual-bit octave blip
      tone(t0 + 0.006, 0.062, 0.036, streakFreq * 3.0, streakFreq * 3.0, 'square', 0.002, { type: 'lowpass', from: 5400, q: 1.0 });
      tone(t0 + 0.044, 0.068, 0.048, streakFreq * 4.0, streakFreq * 4.0, 'sine', 0.002);
    }
  } else if (id === 'void_implosion') {
    // L1 Suction Pull (0-145ms): rising reverse-envelope bandpass noise + downward-then-rising sine warp
    noise(t0, 0.098, 0.145, 'bandpass', 280, 2100, 2.5, 0.130);
    if (!clean) {
      tone(t0, 0.072, 0.072, 220, 110, 'sine', 0.012);
      tone(t0 + 0.066, 0.082, 0.079, 110, 320, 'sine', 0.055);
    }
    // L2 Singularity Snap (142-210ms): vacuum pop + 3.2kHz snap transient
    tone(t0 + 0.142, 0.155, 0.062, 155, 46, 'sine', 0.002);
    noise(t0 + 0.142, 0.095, 0.024, 'bandpass', 3200, 2600, 2.0, 0.002);
    // L3 Hollow resonant bell/triangle locked to 145ms snap!
    scheduleRewardLayer(t0 + 0.145, isHead ? 0.30 : 0.27, 0.115, 'triangle');
    if (isHead) {
      tone(t0 + 0.145, 0.082, 0.11, 3520, 3460, 'sine', 0.002);
    }
  }

  const duration = Math.max(0, maxEnd - t0);
  return {
    archetypeId: id,
    endTime: maxEnd,
    voiceCount,
    peakGainSum: Number(peakGainSum.toFixed(4)),
    duration: Number(duration.toFixed(4)),
    streakFrequency: streakFreq,
    chordFrequencies: isAce ? [...aceChord] : [streakFreq],
  };
}

/**
 * Browser/headless procedural Kill-Finisher audio engine with compressor -> soft limiter -> master -> analyser.
 */
export function createKillFinisherAudio({ volume = 0.58 } = {}) {
  let ctx = null;
  let compressor = null;
  let softLimiter = null;
  let master = null;
  let analyser = null;
  let noiseBuffer = null;
  let currentVolume = clamp(Number.isFinite(volume) ? volume : 0.58, 0, 1);
  let muted = false;
  let unlocked = false;
  let resuming = false;
  let disposed = false;

  const waveform = new Float32Array(256);
  let byteScratch = null;

  function buildNoiseBuffer(audioCtx) {
    const rate = audioCtx.sampleRate || 48000;
    const len = Math.max(256, Math.ceil(rate * 1.8));
    const buf = audioCtx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    // Deterministic xorshift32 white noise
    let s = 0x9e3779b9;
    for (let i = 0; i < len; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      data[i] = ((s >>> 0) / 2147483648) - 1;
    }
    return buf;
  }

  function effectiveGain() {
    return muted ? 0 : currentVolume;
  }

  function applyGain() {
    if (!ctx || !master || ctx.state === 'closed') return;
    const target = effectiveGain();
    if (typeof master.gain.setTargetAtTime === 'function' && target > 0) {
      master.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
    } else if (typeof master.gain.setValueAtTime === 'function') {
      master.gain.setValueAtTime(target, ctx.currentTime);
    } else {
      master.gain.value = target;
    }
  }

  function prepare() {
    if (disposed) return false;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioCtx();
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -18;
        compressor.knee.value = 12;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.12;

        softLimiter = ctx.createWaveShaper();
        const curve = new Float32Array(1025);
        for (let i = 0; i < curve.length; i++) {
          const x = (i / (curve.length - 1)) * 2 - 1;
          curve[i] = 0.68 * Math.tanh(x / 0.68);
        }
        softLimiter.curve = curve;

        master = ctx.createGain();
        master.gain.value = effectiveGain();

        compressor.connect(softLimiter);
        softLimiter.connect(master);

        if (typeof ctx.createAnalyser === 'function') {
          analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          master.connect(analyser);
          analyser.connect(ctx.destination);
        } else {
          analyser = null;
          master.connect(ctx.destination);
        }

        noiseBuffer = buildNoiseBuffer(ctx);
      }
      return true;
    } catch {
      const failed = ctx;
      ctx = null;
      compressor = softLimiter = master = analyser = noiseBuffer = null;
      try { failed?.close?.()?.catch?.(() => {}); } catch { /* noop */ }
      return false;
    }
  }

  async function unlock() {
    if (disposed || !prepare()) return false;
    unlocked = true;
    resuming = true;
    try {
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        await ctx.resume();
      }
      applyGain();
      return ctx.state === 'running';
    } catch {
      return false;
    } finally {
      resuming = false;
    }
  }

  function play(options = {}) {
    const id = resolveArchetype(options.archetypeId, options.weapon, options.style);
    if (disposed || muted || currentVolume <= 0 || !unlocked || !ctx || !compressor) {
      return { archetypeId: id, endTime: 0, voiceCount: 0, peakGainSum: 0, duration: 0 };
    }
    const live = ctx.state === 'running' || (resuming && ctx.state === 'suspended');
    if (!live) {
      return { archetypeId: id, endTime: 0, voiceCount: 0, peakGainSum: 0, duration: 0 };
    }
    return scheduleKillFinisherOnContext(ctx, compressor, noiseBuffer, {
      ...options,
      archetypeId: id,
      startTime: Number.isFinite(options.startTime) ? options.startTime : ctx.currentTime,
    });
  }

  function setVolume(v) {
    if (!Number.isFinite(v)) return currentVolume;
    currentVolume = clamp(v, 0, 1);
    applyGain();
    return currentVolume;
  }

  function setMuted(flag) {
    muted = !!flag;
    applyGain();
    return muted;
  }

  function getMeter() {
    if (disposed || muted || currentVolume <= 0 || !analyser || !ctx || ctx.state !== 'running') {
      waveform.fill(0);
      return { peakDb: -96, rmsDb: -96, waveform };
    }
    if (typeof analyser.getFloatTimeDomainData === 'function') {
      analyser.getFloatTimeDomainData(waveform);
    } else if (typeof analyser.getByteTimeDomainData === 'function') {
      if (!byteScratch) byteScratch = new Uint8Array(waveform.length);
      analyser.getByteTimeDomainData(byteScratch);
      for (let i = 0; i < waveform.length; i++) waveform[i] = (byteScratch[i] - 128) / 128;
    } else {
      waveform.fill(0);
    }
    let peak = 0;
    let sumSq = 0;
    for (let i = 0; i < waveform.length; i++) {
      const s = waveform[i];
      const a = s < 0 ? -s : s;
      if (a > peak) peak = a;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / waveform.length);
    const toDb = x => clamp(20 * Math.log10(Math.max(x, 1e-5)), -96, 0);
    return { peakDb: toDb(peak), rmsDb: toDb(rms), waveform };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    unlocked = false;
    resuming = false;
    const prev = ctx;
    ctx = compressor = softLimiter = master = analyser = noiseBuffer = null;
    waveform.fill(0);
    try { prev?.close?.()?.catch?.(() => {}); } catch { /* noop */ }
  }

  return {
    unlock,
    play,
    setVolume,
    setMuted,
    getMeter,
    dispose,
  };
}
