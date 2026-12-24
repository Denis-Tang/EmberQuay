import { STEP_RANGE } from './footsteps.js';
import { scheduleKillFinisherOnContext } from './kill-fx-audio.js';
import { createActionAudio } from './action-audio.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const floor = 0.0001;
// Author noise at one rate. Fresh white noise per device sample loses 3 dB
// in a fixed frequency band each time the output sample rate doubles.
const synthesisRate = 48000;
// Six L/R alternates per surface, 200 ms per slot (scripts/bake-footsteps.py).
const surfaces = ['stone', 'metal', 'wood', 'snow', 'grit', 'wet'];
const slot = .2, takes = 6;
// reports.wav: four rifle takes followed by two sniper takes (seconds).
const rifleSlot = .75, sniperSlot = .9, sniperStart = 4*rifleSlot;
// Continuous dB slopes through 0, 2, 5, 9 and 18 m. Keep the edge audible
// while reserving enough level change for a slow approach at close range.
function stepLossDb(m) {
  if (m <= 2) return .18*m;
  if (m <= 5) return .36 + .8*(m-2);
  if (m <= 9) return 2.76 + 1.25*(m-5);
  return 7.76 + .85*(m-9);
}

const clips = new Map();
function loadBank(ctx,name,duration,channels=1) {
  // Offline captures use many contexts at the same rate. Decode the bank just once.
  const key = name + ctx.sampleRate;
  if (!clips.has(key)) {
    clips.set(key,fetch('/audio/' + name + '.wav').then(response => {
      if (!response.ok) throw Error('Sound bank unavailable');
      return response.arrayBuffer();
    }).then(data => ctx.decodeAudioData(data)).then(buffer => {
      if (buffer.numberOfChannels !== channels || Math.abs(buffer.duration - duration) > .001)
        throw Error('Wrong sound bank layout');
      return buffer;
    }).catch(() => { clips.delete(key); return null; }));
  }
  return clips.get(key);
}
// Five ascending resolutions for the badge tiers. Keep the same three voices
// and peak envelope at every tier, so a streak never turns up the mix.
const resolutions = [659.26, 739.99, 880, 987.77, 1108.73];

export const AUDIO_PROFILES = Object.freeze(['studio', 'speaker', 'earbuds']);

const AUDIO_PROFILE_CONFIGS = Object.freeze({
  studio: Object.freeze({
    presenceGainDb: 0,
    lowCutHz: 20,
    highShelfDb: 0,
    compressorRatio: 5,
    stereoWidth: 1.0,
  }),
  speaker: Object.freeze({
    presenceGainDb: 3.5,
    lowCutHz: 150,
    highShelfDb: 0,
    compressorRatio: 6.5,
    stereoWidth: 0.85,
  }),
  earbuds: Object.freeze({
    presenceGainDb: 0.5,
    lowCutHz: 45,
    highShelfDb: -3.0,
    compressorRatio: 5,
    stereoWidth: 1.0,
  }),
});

export function getAudioProfileConfig(profile) {
  return (typeof profile === 'string' && Object.hasOwn(AUDIO_PROFILE_CONFIGS, profile))
    ? AUDIO_PROFILE_CONFIGS[profile]
    : AUDIO_PROFILE_CONFIGS.studio;
}

/** Offline game audio. Volume is normalized 0..1; enemy distance is in scene units. */
export function createAudio(seed = 0x454d4252) {
  let ctx, bus, enemyFeet, master, sniperBus, sniperMaster, sniperWetSend, crackCurve, noiseBuffer, details, scenery;
  let profileLowCut, profilePresence, profileHighShelf;
  let footfalls, weapons, reports, loading, blasts;
  let volume = 0.58;
  let activeProfile = 'studio';
  let lastShot = -Infinity, lastStep = -Infinity, lastEmpty = -Infinity;
  const emitters = new Map();
  let lastHurt = -Infinity, lastFeedback = -Infinity;
  let localTake = (seed%3)*2, remoteTake = (seed+1)%takes;
  let rifleTake = seed & 3, sniperTake = seed & 1, rifleTail;
  let reloadSounds = [], reloadEnd = 0;
  const detailVoices = new Set();
  let parked = null, unlocked = false, resuming = false;

  // Sound variation must never advance the random stream used by weapon spread.
  const stream = state => () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const random = stream(seed), detailRandom = stream(seed ^ 0x6563686f);
  const actions = createActionAudio({
    time, mechanism, random:detailRandom,
    tone:(t,g,len,from,to,type,pan,attack) => tone(t,g,len,from,to,type,pan,attack,details),
    noise:(t,g,len,type,hz,q,pan,to,attack) => noise(t,g,len,type,hz,q,pan,to,attack,undefined,details),
    air:(t,gain,from,to,pan) => noise(t,gain,1.54,'bandpass',from,.76,pan,to,.4,undefined,scenery),
    ring:(t,hz,pan) => tone(t+.12,.006,.99,hz*1.006,hz,'sine',pan,.19,scenery),
  });

  function emitter(id,t) {
    let actor = emitters.get(id);
    if (!actor) {
      for (const [key,a] of emitters) if (t-Math.max(a.shot,a.step)>2) emitters.delete(key);
      actor = {shot:-Infinity, step:-Infinity, take:remoteTake++};
      emitters.set(id,actor);
    }
    return actor;
  }

  // Four dry, mono rifle impulses. Shape the short pressure wave, turbulent gas
  // and first reflection once at load. The muzzle never waits for a file.
  function rifleImpulses() {
    const rate = synthesisRate;
    const bank = ctx.createBuffer(1, Math.ceil(rate*.4), rate);
    const samples = bank.getChannelData(0);
    const low = 1-Math.exp(-6100/rate), high = 1-Math.exp(-25800/rate);
    for (let n=0; n<4; n++) {
      const start = Math.round(rate*n*.1);
      const pitch = 1+(n-1.5)*.026;
      let body = 0, edge = 0;
      for (let i=0; i<rate*.09; i++) {
        const t = i/rate;
        const white = random()*2-1;
        body += (white-body)*low;
        edge += (white-edge)*high;
        const snap = (edge-body)*2.7*Math.exp(-t/.008);
        const punch = (2.15*body+.72*Math.sin(2*Math.PI*pitch*(218*t-1020*t*t)))*Math.exp(-t/.019);
        const slap = t>.016 ? .29*samples[start+i-Math.round(.016*rate)] : 0;
        samples[start+i] = Math.tanh(snap+punch+slap) * Math.min(1,(.09-t)*110);
      }
    }
    return bank;
  }

  function createCanyonImpulse(audioCtx, seconds) {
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
        const white = random() * 2 - 1;
        const alpha = clamp(0.45 * Math.exp(-t * 2.1) + 0.04, 0.03, 0.5);
        lp += alpha * (white - lp);
        const decay = Math.exp(-t * 2.65) * (1 - Math.exp(-t * 28));
        data[i] = lp * decay * 0.60;
      }
      for (const [delayS, gainL, gainR] of taps) {
        const idx = Math.floor(delayS * rate);
        const g = ch === 0 ? gainL : gainR;
        for (let k = 0; k < 24 && idx + k < len; k++) {
          data[idx + k] += (random() * 2 - 1) * g * (1 - k / 24) * 0.40;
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
        lastStep = lastShot = lastHurt = lastFeedback = lastEmpty = -Infinity;
        rifleTail = undefined;
        emitters.clear();
        if (ctx.decodeAudioData) {
          // A slow or damaged gun bank must never delay or disable a step.
          loading = Promise.all([
            loadBank(ctx,'footfalls',surfaces.length*takes*slot).then(bank => footfalls=bank),
            loadBank(ctx,'weapons',1.6).then(bank => weapons=bank),
            loadBank(ctx,'reports',sniperStart+2*sniperSlot,2).then(bank => reports=bank),
          ]).then(banks => banks.every(Boolean));
        }
        // unlock() awaits this, so a click that lands before the suspension settles still ends running.
        parked = ctx.state === 'running' ? ctx.suspend().catch(() => {}) : null;
        // Match latency and quiet-room gain, but don't let rifle bursts, own
        // footsteps or kill effects hold down the next opponent's heel attack.
        bus = ctx.createDynamicsCompressor();
        enemyFeet = ctx.createDynamicsCompressor();
        for (const channel of [bus, enemyFeet]) {
          channel.threshold.value = -20;
          channel.knee.value = 17;
          channel.ratio.value = 5;
          channel.attack.value = 0.003;
          channel.release.value = 0.13;
        }

        const softLimit = ctx.createWaveShaper();
        const curve = new Float32Array(1025);
        for (let i = 0; i < curve.length; i++) {
          const x = i / (curve.length - 1) * 2 - 1;
          curve[i] = 0.68 * Math.tanh(x / 0.68);
        }
        softLimit.curve = curve;
        master = ctx.createGain();
        master.gain.value = volume * 0.65;
        details = ctx.createGain();
        details.connect(bus);
        // Reserve the boot's presence band even for a distant, unducked step.
        scenery = ctx.createBiquadFilter();
        scenery.type = 'peaking';
        scenery.frequency.value = 2160;
        scenery.Q.value = .46;
        scenery.gain.value = -14;
        scenery.connect(details);
        // Sum the two regular channels before the shared soft limit and master.
        // The final output catches coincident peaks with the sniper channel.
        const output = ctx.createWaveShaper();
        output.curve = Float32Array.from(curve, (_, i) => {
          const x = 2*i/(curve.length-1) - 1;
          return Math.abs(x) < .6 ? x : Math.sign(x)*(.6 + .26*Math.tanh((Math.abs(x)-.6)/.26));
        });
        output.connect(ctx.destination);
        profileLowCut = ctx.createBiquadFilter();
        profilePresence = ctx.createBiquadFilter();
        profilePresence.type = 'peaking';
        profilePresence.frequency.value = 2400;
        profilePresence.Q.value = 0.9;
        profileHighShelf = ctx.createBiquadFilter();
        profileHighShelf.type = 'highshelf';
        profileHighShelf.frequency.value = 6500;
        profileLowCut.connect(profilePresence).connect(profileHighShelf).connect(output);
        enemyFeet.connect(softLimit);
        bus.connect(softLimit).connect(master).connect(profileLowCut);

        // Dedicated high-headroom sniper bus: transparent safety peak limiter ONLY above -1.8 dB
        // so transient crack & uncompressed sub-bass retain full physical weight without clipping.
        sniperBus = ctx.createDynamicsCompressor();
        sniperBus.threshold.value = -1.8;
        sniperBus.knee.value = 3.0;
        sniperBus.ratio.value = 14;
        sniperBus.attack.value = 0.001;
        sniperBus.release.value = 0.085;
        sniperMaster = ctx.createGain();
        sniperMaster.gain.value = volume * .68;
        sniperBus.connect(sniperMaster).connect(profileLowCut);
        applyProfileToNodes(false);

        crackCurve = new Float32Array(513);
        for (let i = 0; i < crackCurve.length; i++) {
          const x = (i / (crackCurve.length - 1)) * 2 - 1;
          crackCurve[i] = Math.tanh(x * 1.65) * 0.92;
        }

        sniperWetSend = null;
        if (typeof ctx.createConvolver === 'function') {
          try {
            const convolver = ctx.createConvolver();
            convolver.buffer = createCanyonImpulse(ctx, .68);
            const wetFilter = ctx.createBiquadFilter();
            wetFilter.type = 'lowpass';
            wetFilter.frequency.value = 1850;
            sniperWetSend = ctx.createGain();
            sniperWetSend.gain.value = 0.18;
            sniperWetSend.connect(convolver).connect(wetFilter).connect(sniperBus);
          } catch {
            sniperWetSend = null;
          }
        }

        noiseBuffer = ctx.createBuffer(1, synthesisRate * 1.8, synthesisRate);
        const samples = noiseBuffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
        blasts = rifleImpulses();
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

  function applyProfileToNodes(smooth = false) {
    if (!ctx || ctx.state === 'closed') return;
    const cfg = getAudioProfileConfig(activeProfile);
    const now = ctx.currentTime;
    const setParam = (param, target) => {
      if (!param) return;
      if (smooth && typeof param.setTargetAtTime === 'function') {
        param.setTargetAtTime(target, now, 0.025);
      } else {
        param.value = target;
      }
    };
    if (profileLowCut) {
      // Studio stays 0 dB neutral peaking; speaker/earbuds engage highpass low-cut cleanly.
      if (activeProfile === 'studio') {
        profileLowCut.type = 'peaking';
        profileLowCut.Q.value = 0.707;
        setParam(profileLowCut.frequency, 100);
        setParam(profileLowCut.gain, 0);
      } else {
        profileLowCut.type = 'highpass';
        profileLowCut.Q.value = 0.707;
        setParam(profileLowCut.frequency, cfg.lowCutHz);
      }
    }
    if (profilePresence) {
      setParam(profilePresence.gain, cfg.presenceGainDb);
    }
    if (profileHighShelf) {
      setParam(profileHighShelf.gain, cfg.highShelfDb);
    }
    if (bus) {
      setParam(bus.ratio, cfg.compressorRatio);
    }
  }

  function setProfile(profile) {
    activeProfile = AUDIO_PROFILES.includes(profile) ? profile : 'studio';
    applyProfileToNodes(true);
  }

  function getProfile() {
    return activeProfile;
  }

  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    volume = clamp(value, 0, 1);
    if (ctx && ctx.state !== 'closed') {
      if (!volume) stopActions();
      if (master) master.gain.setTargetAtTime(volume * 0.65, ctx.currentTime, 0.022);
      if (sniperMaster) sniperMaster.gain.setTargetAtTime(volume * .68, ctx.currentTime, 0.022);
    }
  }

  function time() {
    if (!unlocked) return -Infinity; // Autoplay may still be running while prepare's suspend is pending.
    const live = ctx?.state === 'running' || (resuming && ctx?.state === 'suspended');
    return live && volume > 0 ? ctx.currentTime : -Infinity;
  }

  // Mix one mono event (including bass, tails and fallback synth) before splitting
  // it across paths. Each copy has the same take and clock, not a second footfall.
  // Track temporary routing subgraphs so every node disconnects once its voices finish.
  const spatialOutputs = new WeakMap();
  function spatialOutput(routes, destination) {
    if (!routes) return destination;
    const input = ctx.createGain();
    const nodes = [input];
    let maxDelay = 0;
    for (const {gain, cutoff, delay, pan} of routes) {
      const level = ctx.createGain();
      level.gain.value = gain;
      nodes.push(level);
      let tail = input.connect(level);
      if (cutoff < 20000) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = -3;
        filter.frequency.value = Math.min(ctx.sampleRate*.47, cutoff);
        nodes.push(filter);
        tail = tail.connect(filter);
      }
      if (delay > 0) {
        const lag = ctx.createDelay(.1);
        lag.delayTime.value = delay;
        nodes.push(lag);
        maxDelay = Math.max(maxDelay, delay);
        tail = tail.connect(lag);
      }
      const ear = ctx.createStereoPanner();
      ear.pan.value = clamp(pan,-1,1)*.84;
      nodes.push(ear);
      tail.connect(ear).connect(destination);
    }
    const entry = {
      nodes,
      maxDelay,
      pending: 0,
      released: false,
      disconnect() {
        if (entry.released) return;
        entry.released = true;
        for (const node of nodes) node.disconnect?.();
      },
    };
    spatialOutputs.set(input, entry);
    return input;
  }
  function attachSpatial(target) {
    const entry = spatialOutputs.get(target);
    if (!entry) return null;
    entry.pending++;
    return () => {
      if (--entry.pending > 0) return;
      if (entry.maxDelay > 0 && typeof setTimeout === 'function') {
        const timer = setTimeout(entry.disconnect, Math.ceil((entry.maxDelay + 0.03) * 1000));
        timer.unref?.();
      } else {
        entry.disconnect();
      }
    };
  }
  function releaseSpatialIfUnused(target) {
    const entry = spatialOutputs.get(target);
    if (entry && entry.pending === 0) entry.disconnect();
  }

  // Give every voice a short attack and tail. The destination is bounded even
  // if multiple bots and player feedback overlap in the same video frame.
  function voice(source, filters, t, amp, duration, pan, attack, noiseOffset, target=bus) {
    if (amp <= floor) return;
    const chain = [source, ...filters];
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(floor, t);
    envelope.gain.linearRampToValueAtTime(amp, t + attack);
    if (source.buffer && source.buffer !== noiseBuffer) {
      // The sampled contacts and muzzle impulses carry their own envelope.
      if (source.buffer === reports && noiseOffset < sniperStart) {
        // Let shots overlap at the muzzle, then make space for footfalls by
        // easing down only the preceding rifle tail. A single tap rings out.
        if (rifleTail && t-rifleTail.time < .16) {
          const gain = rifleTail.gain;
          gain.cancelScheduledValues(t+.015);
          gain.setValueAtTime(amp,t+.015);
          gain.linearRampToValueAtTime(.42*amp,t+.04);
          gain.linearRampToValueAtTime(0,t+.24);
        }
        rifleTail = {time:t, gain:envelope.gain};
      }
      envelope.gain.setValueAtTime(amp, t + duration - .012);
      envelope.gain.linearRampToValueAtTime(0, t + duration);
    } else envelope.gain.exponentialRampToValueAtTime(floor, t + duration);
    chain.push(envelope);
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      chain.push(panner);
    }
    for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
    chain[chain.length - 1].connect(target);
    const releaseSpatial = attachSpatial(target);
    const supporting=target===details || target===scenery;
    if (supporting) detailVoices.add(source);
    source.onended = () => {
      if (supporting) detailVoices.delete(source);
      for (const node of chain) node.disconnect?.();
      releaseSpatial?.();
    };
    if (noiseOffset !== undefined) source.start(t, noiseOffset);
    else source.start(t);
    source.stop(t + duration + 0.008);
    return source;
  }

  function noise(t, amp, duration, type, frequency, q = 0.8, pan = 0, endFrequency = frequency, attack = 0.002, offset, target) {
    if (amp <= floor) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(frequency, t);
    if (endFrequency !== frequency) filter.frequency.exponentialRampToValueAtTime(endFrequency, t + duration);
    const pick = target===details || target===scenery ? detailRandom : random;
    return voice(source, [filter], t, amp, duration, pan, attack, offset ?? pick() * (noiseBuffer.duration - duration - 0.012),target);
  }

  function tone(t, amp, duration, from, to = from, type = 'sine', pan = 0, attack = 0.003, target) {
    if (amp <= floor) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    return voice(osc, [], t, amp, duration, pan, attack, undefined, target);
  }

  // High-headroom sniper bus voice helpers (preserves full transient & sub-bass headroom).
  function sniperVoice(source, filters, t, amp, duration, pan = 0, attack = 0.0015, { noiseOffset, sendWet = 0, shape = false, target = sniperBus } = {}) {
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
    // Geometric paths already carry the tail. No open-air send around a wall.
    if (target === sniperBus && sendWet > 0 && sniperWetSend) {
      wetTap = ctx.createGain();
      wetTap.gain.value = sendWet;
      tail.connect(wetTap);
      wetTap.connect(sniperWetSend);
    }
    tail.connect(target);
    const releaseSpatial = attachSpatial(target);
    source.onended = () => {
      for (const node of chain) node.disconnect?.();
      if (wetTap) wetTap.disconnect?.();
      releaseSpatial?.();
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
    return sniperVoice(source, [filter], t, amp, duration, pan, attack, { ...opts, noiseOffset: random() * maxOffset });
  }

  function sniperTone(t, amp, duration, f0, f1 = f0, type = 'sine', pan = 0, attack = 0.0015, { f2, tMid, lpFreq = 0, sendWet = 0, target } = {}) {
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
    return sniperVoice(osc, filters, t, amp, duration, pan, attack, { sendWet, target });
  }

  function pistolReport(t, gain, pan, grit, color = 1, target = bus) {
    // Dry snap, compact mid-bass punch and a quick click. No echo or sustained low end over footsteps.
    noise(t, 0.245 * gain, 0.046, 'bandpass', 3390 * color * grit, 0.8, pan, 1310 * color, 0.0011, undefined, target);
    tone(t, 0.087 * gain, 0.038, 238 * grit, 96, 'triangle', pan, 0.002, target);
    noise(t + 0.017, 0.048 * gain, 0.028, 'bandpass', 4800 * color, 2.25, pan, 2300 * color, .002, undefined, target);
  }

  // weapons.wav: four 100 ms rifle reports, two 200 ms sniper reports,
  // then eight short mechanical contacts. The synthesized layers work alone.
  function mechanism(t, name, gain, pan) {
    if (!weapons) return;
    const index = ['lift','latch','insert','bolt','lens','roll','brass','blade'].indexOf(name);
    const source = ctx.createBufferSource();
    source.buffer = weapons;
    return voice(source, [], t, gain, .09, pan, .0006, .8+index*.1, details);
  }

  function blast(t, gain, pan, cutoff, local = false, sniper = false, target = sniper ? sniperBus : bus) {
    if (sniper && !weapons) return;
    const source = ctx.createBufferSource();
    source.buffer = weapons ?? blasts;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(ctx.sampleRate*.47, cutoff);
    filter.Q.value = -3;
    const filters = [filter];
    if (local && !sniper) {
      // Give the heel attack space during automatic fire. A fixed dip avoids
      // telling the shooter when an otherwise inaudible opponent is nearby.
      const dip = ctx.createBiquadFilter();
      dip.type = 'peaking';
      dip.frequency.value = 2350;
      dip.Q.value = .65;
      dip.gain.value = -5;
      filters.push(dip);
    }
    if (sniper) {
      const offset = random()>.5 ? .4 : .6;
      voice(source, filters, t, gain, .19, pan, .0006, offset, target);
    } else voice(source, filters, t, gain, .09, pan, .0005, .1*Math.floor(random()*4), target);
  }

  function shot(weapon = 'rifle', distinct = false) {
    const t = time();
    if (!Number.isFinite(t) || (!distinct && t - lastShot < 0.045)) return;
    lastShot = t;
    if (weapon === 'pistol') return pistolReport(t, 1, 0, .96 + random() * .08);
    const isSniper = weapon === 'sniper' || weapon === true;
    if (reports) {
      // First person only. Each stereo take already includes the muzzle,
      // short returns and action. Do not layer the fallback or pan it twice.
      const source = ctx.createBufferSource();
      source.buffer = reports;
      if (isSniper) sniperTake ^= 1;
      else rifleTake = (rifleTake + 1 + Math.floor(random()*3)) % 4;
      const offset = isSniper ? sniperStart + sniperSlot*sniperTake : rifleSlot*rifleTake;
      voice(source, [], t, isSniper ? 1.06 : .34, isSniper ? sniperSlot : rifleSlot, 0, .00035,
        offset, isSniper ? sniperBus : bus);
      return;
    }
    const grit = 0.96 + random() * 0.08;
    if (isSniper) {
      // 4-Layer High-Headroom Anti-Materiel Heavy Sniper Synth (uncompressed sub + crisp crack + bolt + wide canyon tail)
      // Layer 1: Supersonic high-frequency crack & muzzle impulse
      blast(t,.53,.05,10800,true,true);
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
    // A short port-side slap and a two-part steel action. The action closes
    // before the next 680 rpm round; the wall return stays below the heel band.
    blast(t, .84, .04, 10500, true);
    noise(t, .31, .021, 'highpass', 4800*grit, .7, .04, 3150, .0004);
    tone(t, .48, .14, 156*grit, 54, 'sine', .04, .0013);
    noise(t+.006, .47, .103, 'bandpass', 730*grit, .65, -.06, 295, .002);
    noise(t+.026, .22, .023, 'bandpass', 3140, 1.65, .23, 1280, .0008);
    tone(t+.031, .065, .037, 965*grit, 830, 'triangle', .21, .001);
    noise(t+.047, .24, .125, 'bandpass', 485, .67, -.24, 190, .005);
  }

  function enemyShot(distance = 0, pan = 0, weapon = 'rifle', {id, rear=0, occluded=false, toward=0, flyby, routes} = {}) {
    if (routes?.length === 0) return;
    const t = time();
    if (!Number.isFinite(t) || !Number.isFinite(distance) || distance < 0 || !Number.isFinite(pan)) return;
    pan = clamp(pan, -1, 1) * .84;
    const isSniper = weapon === 'sniper' || weapon === true;
    // Keep the original solo and LAN gameplay ranges in one place.
    if (distance >= (isSniper ? 165 : 61)) return;
    const actor = emitter(id,t);
    if (t-actor.shot < .023) return;
    actor.shot = t;
    const target = spatialOutput(routes, isSniper ? sniperBus : bus);
    const level = routes ? 1 : (pan === 0 ? Math.SQRT1_2 : 1) * (occluded ? .71 : 1);
    const brightness = (1+.22*toward) * (1-.26*rear) * (occluded && !routes ? .64 : 1);
    if (routes) pan = 0; // The path panners handle equal-power centring.
    const grit = .96 + random()*.08;
    if (flyby) {
      const at=t+.008+Math.min(.045,distance/800);
      noise(at,.14*flyby.gain,.072,'bandpass',5350,1.3,flyby.pan,860,.001);
      noise(at+.003,.066*flyby.gain,.095,'highpass',3600,.7,flyby.pan,7100,.003);
    }

    if (weapon === 'pistol') {
      const gain = 0.64 * level / (1 + distance * 0.10 + distance * distance * 0.0018);
      pistolReport(t, gain, pan, grit, brightness / (1 + distance * 0.029), target);
      releaseSpatialIfUnused(target);
      return;
    }
    if (isSniper) {
      // Heavy distant anti-materiel sniper report: unmistakable deep boom + supersonic crack + canyon echo
      const g = level / (1 + distance * 0.052 + distance * distance * 0.00055);
      const color = 2880 * brightness / (1 + distance * 0.024);
      const echoDelay = 0.042 + Math.min(0.085, distance * 0.0014);
      blast(t,.38*g,pan,color*2.6,false,true,target);
      sniperNoise(t, 0.58 * g, 0.115, 'bandpass', color * grit, 0.72, pan, color * 0.34, 0.0015, { shape: true, sendWet: 0.65, target });
      sniperTone(t, 0.62 * g, 0.32, 128 * grit, 32, 'sine', pan, 0.002, { tMid: 0.07, f2: 26, target });
      sniperTone(t, 0.28 * g, 0.18, 195 * grit, 48, 'triangle', pan * 0.85, 0.003, { lpFreq: 360, target });
      sniperNoise(t + echoDelay, 0.32 * g, 0.52, 'bandpass', color * 0.45, 0.56, pan * 0.52, color * 0.16, 0.016, { sendWet: 0.82, target });
      sniperNoise(t + echoDelay + 0.065, 0.16 * g, 0.44, 'lowpass', Math.max(280, color * 0.32), 0.6, pan * 0.35, 115, 0.026, { sendWet: 0.42, target });
      releaseSpatialIfUnused(target);
      return;
    }

    const g = 1.045 * level / (1 + distance * .067 + distance * distance * .0012);
    const color = 2580 * brightness / (1 + distance * .026);
    blast(t, .88*g, pan, color*2.8, false, false, target);
    tone(t, .39*g, .13, 156*grit, 54, 'sine', pan, .0016, target);
    noise(t+.008, .38*g, .085, 'bandpass', color*.41, .68, pan, color*.18, .002, undefined, target);
    noise(t+.039+Math.min(.045,distance*.001), .26*g, .14, 'bandpass', 560, .68, pan*.65, 220, .006, undefined, target);
    releaseSpatialIfUnused(target);
  }

  function hit(head = false, weapon) {
    const t = time();
    if (!Number.isFinite(t) || t - lastFeedback < 0.025) return;
    lastFeedback = t;
    if (weapon==='knife') {
      noise(t,.19,.092,'bandpass',1260,.75,.07,370,.002);
      tone(t,.084,.085,186,68,'sine',.07,.002);
    }
    // A short dry tick and a delayed, pitched return cut through the initial
    // transient. Only the precision cue has a second, brighter attack.
    noise(t, head ? .13 : .092, .034, 'bandpass', head ? 3640 : 2250, 2.6, 0, 1190, .001);
    tone(t + .008, .092, head ? .105 : .068, head ? 1480 : 850, head ? 1110 : 420, 'triangle', 0, .002);
    if (head) tone(t + .034, .065, .082, 1880, 1760);
    else tone(t, .085, .054, 260, 95, 'sine', 0, .002);
  }

  function kill(streak = 1, options) {
    const t = time();
    if (!Number.isFinite(t)) return;
    const tier = Number.isFinite(streak) ? clamp(Math.floor(streak), 1, resolutions.length) : 1;
    const { weapon, style, head, quality } = options ?? {};
    if (quality === 'full' || quality === 'clean') {
      // Replace the badge cue, not the hit cue; use the existing gameplay master and limiter.
      scheduleKillFinisherOnContext(ctx, details, noiseBuffer, { weapon, style, head, quality, streak: tier, startTime: t });
      return;
    }
    // Off and legacy callers keep the original three-note feedback.
    const note = resolutions[tier - 1];
    // Leave room for the hit cue, then resolve in the center of the stereo field.
    tone(t + .036, .1, .106, 448, 440, 'triangle', 0, .003, details);
    tone(t + .083, .088, .184, note * 1.015, note, 'sine', 0, .004, details);
    tone(t + (tier === 1 ? .083 : .129), .048, .143, note * 1.5, note * 1.5, 'sine', 0, .005, details);
  }

  function footfall(t, gain, pan, take, surface, contact, cutoff, local, rear=0, target=local ? bus : enemyFeet) {
    const land = contact === 'land';
    const g = gain * (land ? 1.18 : contact === 'jump' ? .68 : 1);
    const color = Math.min(ctx.sampleRate*.47, cutoff);
    if (footfalls) {
      const source = ctx.createBufferSource();
      source.buffer = footfalls;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = color;
      filter.Q.value = -3;
      // Emphasise the contact, not the sub layer or the trailing high scuff.
      // The trim keeps a close step below the player's own full-band level.
      const contactEq = ctx.createBiquadFilter();
      contactEq.type = 'peaking';
      contactEq.frequency.value = 1900;
      contactEq.Q.value = 1.1;
      contactEq.gain.value = 6;
      const filters=[filter, contactEq];
      if (rear>0) {
        // A rear notch leaves the very top of a sole audible. A wall rolls
        // off the entire upper band, so these are distinct even at equal RMS.
        const pinna=ctx.createBiquadFilter();
        pinna.type='peaking';
        pinna.Q.value=.94;
        pinna.frequency.value=3200;
        pinna.gain.value=-9*rear;
        filters.push(pinna);
      }
      const index = Math.max(0, surfaces.indexOf(surface))*takes + take%takes;
      voice(source, filters, t, .195*g*(local ? .755 : .79), .19, pan, .0007, index*slot, target);
    } else {
      // No network or late decode: there must still be a distinct heel and sole.
      const offset = (take%takes)*.22;
      noise(t, .39*g, .046, 'bandpass', Math.min(color,2190), 1.7, pan, 1030, .001, offset, target);
      noise(t+.026, .36*g, .061, 'bandpass', Math.min(color,1280), 1.6, pan, 560, .003, offset+.095, target);
      tone(t+.004, .105*g, .089, 235, 114, 'triangle', pan, .002, target);
    }
    tone(t+.002, (land ? .22 : local ? .12 : .048)*g, land ? .14 : .07, land ? 134 : 105, 53, 'sine', pan, .003, target);
    if (land) noise(t+.031, .24*g, .11, 'lowpass', 1150, .65, pan, 360, .004, .75, target);
  }

  function step(speed = 1, surface = 'stone', contact) {
    const t = time();
    if (!Number.isFinite(t) || !Number.isFinite(speed) || speed <= 0 || (!contact && t - lastStep < .11)) return;
    lastStep = t;
    const take = localTake++;
    footfall(t, Math.min(speed,1.2), take%2 ? .13 : -.13, take, surface, contact, 10000, true);
  }

  function enemyStep(distance, pan, speed, {id, surface='stone', contact, rear=0, occluded=false, routes} = {}) {
    if (routes?.length === 0) return;
    const t = time();
    if (!Number.isFinite(t) || !Number.isFinite(distance) || distance < 0 || distance > STEP_RANGE ||
        !Number.isFinite(pan) || !Number.isFinite(speed) || speed <= 0) return;
    const actor = emitter(id,t);
    if (t-actor.step < .06) return;
    actor.step = t;
    const p = routes ? 0 : clamp(pan, -1, 1) * .84;
    // Cadence carries speed. A fast distant step must not overtake a slow close one.
    const pace = .9 + .1 * Math.min(1.32, speed / 5.35);
    const gain = pace * 10 ** (-stepLossDb(distance)/20);
    // Boolean-only callers (e.g. legacy listening trials) have no wall geometry.
    const rolloff = occluded && !routes ? 5.35 + .018*distance : 1 + .2*Math.max(0,distance-2);
    const cutoff = 10500 / (rolloff + (footfalls ? .6 : 2.4)*rear);
    const g = routes ? gain : gain * (p === 0 ? Math.SQRT1_2 : 1) * (occluded ? .78 : 1);
    const target = spatialOutput(routes, enemyFeet);
    footfall(t, g, p, actor.take++, surface, contact, cutoff, false, rear, target);
    releaseSpatialIfUnused(target);
    // Leave room under finishers, brass and ambience. Do not duck gun or hit cues.
    if (distance < 9) {
      const volume = details.gain;
      volume.cancelScheduledValues(t);
      const audible = routes ? Math.max(...routes.map(r => r.gain)) : 1;
      volume.setTargetAtTime(1-.52*gain*audible, t, .004);
      volume.setTargetAtTime(1, t+.072, .045);
    }
  }

  function stopReload() {
    if (reloadSounds.length && ctx.currentTime<reloadEnd) {
      for (const sound of reloadSounds) sound.stop(ctx.currentTime);
    }
    reloadSounds = [];
  }
  function stopActions() {
    stopReload();
    for (const sound of detailVoices) sound.stop(ctx.currentTime);
    detailVoices.clear();
  }
  // Beats are authored on the 1.2 s rifle reload. Longer reloads stretch the onsets, not the sounds.
  function reload(duration = 1.2, elapsed = 0) {
    const k = duration > 0 ? duration / 1.2 : 1;
    const now = time(), t = now - elapsed;
    if (!Number.isFinite(t) || elapsed>=duration) return;
    stopReload();
    reloadEnd = t+duration;
    // Resume only the beats that the animation has not reached.
    function beat(play, at, ...args) {
      if (at<now) return;
      const sound=play(at,...args);
      if (sound) reloadSounds.push(sound);
    }
    // Grab, unlatch, draw the new magazine, seat it, then close the action.
    beat(mechanism,t,'lift',.24,.22);
    beat(noise,t, .095, .105, 'bandpass', 1070, 1.1, .25, 750, .011);
    beat(mechanism,t+.18*k,'latch',.3,.27);
    beat(noise,t + .18*k, .13, .051, 'bandpass', 1730, 1.8, .31, 810);
    beat(tone,t + 0.185 * k, 0.07, 0.056, 406, 258, 'triangle', 0.22);
    beat(mechanism,t+.45*k,'roll',.21,-.18);
    beat(noise,t + .45*k, .067, .105, 'bandpass', 1090, 1.2, -.16, 1570, .012);
    beat(mechanism,t+.7*k,'insert',.39,.16);
    beat(noise,t + .70*k, .165, .084, 'bandpass', 1730, 1.38, .17, 570);
    beat(tone,t + 0.704 * k, 0.092, 0.076, 242, 118, 'triangle', 0.13);
    beat(mechanism,t+.85*k,'bolt',.32,.22);
    beat(noise,t + .85*k, .098, .056, 'bandpass', 2770, 1.35, .25, 1280);
    beat(tone,t + 0.853 * k, 0.058, 0.044, 2860, 1420, 'triangle', 0.22, 0.0015);
  }
  function equip(weapon) {
    const t = time();
    if (!Number.isFinite(t)) return;
    if (weapon === 'knife') {
      // Balisong flip, clack and lock.
      mechanism(t+.192,'blade',.16,.17);
      noise(t, 0.085, 0.11, 'bandpass', 1120, 0.85, 0.16, 2320, 0.014);
      tone(t + 0.065, 0.052, 0.036, 3120, 1840, 'triangle', 0.20, 0.0015);
      noise(t + 0.064, 0.042, 0.022, 'highpass', 3600, 1.4, 0.20, 2400, 0.001);
      noise(t + 0.125, 0.064, 0.095, 'bandpass', 1480, 1.0, 0.10, 2860, 0.016);
      tone(t + 0.195, 0.058, 0.040, 2760, 1490, 'triangle', 0.15, 0.0015);
      tone(t + 0.315, 0.068, 0.048, 2380, 1180, 'triangle', 0.12, 0.0015);
      tone(t + 0.318, 0.030, 0.032, 4120, 2860, 'sine', 0.14, 0.001);
    } else {
      mechanism(t,'lift',.23,.14);
      mechanism(t+.13,weapon==='sniper'?'bolt':'latch',.24,.16);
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
    const grit = 0.92 + random() * 0.16;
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
    const grit = 0.95 + random() * 0.10;
    mechanism(t+.032,'blade',.14,.18);
    noise(t, 0.045, 0.08, 'bandpass', 1550 * grit, 1.1, 0.12, 2600, 0.012);
    tone(t + 0.035, 0.038, 0.030, 3260 * grit, 2040, 'triangle', 0.16, 0.0015);
    tone(t + 0.115, 0.042, 0.032, 2840 * grit, 1680, 'triangle', 0.12, 0.0015);
    tone(t + 0.195, 0.034, 0.028, 3480 * grit, 2240, 'triangle', 0.15, 0.0015);
  }

  function empty() {
    const t = time();
    if (!Number.isFinite(t) || t - lastEmpty < 0.12) return;
    lastEmpty = t;
    noise(t, 0.18, 0.062, 'bandpass', 2480, 2.1, 0.24, 1560);
    tone(t, 0.053, 0.058, 636, 348, 'triangle', 0.15);
  }

  function hurt(pan=0) {
    const t = time();
    if (!Number.isFinite(t) || t - lastHurt < 0.09) return;
    lastHurt = t;
    // The initial fabric snap carries the direction even on small speakers.
    // The body follows on the same side with a narrower stereo spread.
    const g=pan===0?Math.SQRT1_2:1;
    noise(t, .19*g, .049, 'bandpass', 1850, .85, pan*.77, 730, .001);
    noise(t, .24*g, .107, 'lowpass', 760, .75, pan*.65, 230, .004);
    tone(t, .18*g, .178, 157, 57, 'triangle', pan*.53, .011);
    tone(t+.028, .054*g, .18, 230, 143, 'sine', pan*.36, .018);
  }

  function spawn() {
    const t = time();
    if (!Number.isFinite(t)) return;
    noise(t, 0.078, 0.24, 'bandpass', 730, 0.9, 0, 1630, 0.052);
    tone(t + 0.04, 0.079, 0.28, 261, 293, 'sine', -0.13, 0.028);
    tone(t + 0.13, 0.067, 0.29, 436, 441, 'sine', 0.14, 0.032);
  }

  return { prepare, unlock, samplesReady: () => loading, shot, enemyShot, hit, kill, step, enemyStep, reload, stopReload, stopActions, equip, slash, remoteSlash, inspectKnife, empty, hurt, spawn, setVolume, setProfile, getProfile, ...actions };
}
