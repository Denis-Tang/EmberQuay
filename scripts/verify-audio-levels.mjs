// Host-only offline PCM gate. Same headless launch and pointer-lock veto as bench-gpu.
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { launchSilent } from './silent-browser.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { blindWav, checkAudioLevels, checkCombatMix, distances, limits, wav } from './audio-levels.mjs';
import { audioPreview, footstepPreview } from './audio-preview.mjs';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { eyeHeight, playerFits } from '../src/player-collision.js';
import { stepSpatial, stepSurface, shotSpatial } from '../src/footsteps.js';
import { random } from '../src/world-kit.js';

const { values: { out, compare, seed, baseline } } = parseArgs({ options: {
  out: { type: 'string' }, compare: { type: 'boolean' }, seed: { type: 'string', default: '831' },
  baseline: { type: 'string' },
} });
if (baseline !== undefined && (compare || !/^[a-f0-9]{7,40}$/i.test(baseline))) {
  throw Error('Use --baseline <local commit hash> or --compare, not both');
}
if (!/^\d+$/.test(seed) || Number(seed)>0xffffffff) throw Error('Pass --seed <uint32>');
if (!out || existsSync(out)) throw Error('Pass --out <new-dir>');
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!executablePath) throw Error('Set BROWSER_PATH to a Chromium executable');

// Twelve balanced, shuffled trials per track. Only the separate key reveals
// their order. Use the live mixer and leave a full two seconds per judgment.
const listening = {
  '01-左右': {左:{pan:-.8}, 右:{pan:.8}},
  '02-远近': {近:{d:3}, 中:{d:9}, 远:{d:16}},
  '03-遮挡': {直达:{}, 隔墙:{occluded:true}},
  '04-前后': {正前:{}, 正后:{rear:1}},
  '05-材质': {石面:{}, 金属:{surface:'metal'}, 木面:{surface:'wood'}, 积雪:{surface:'snow'}, 砂砾:{surface:'grit'}, 湿地:{surface:'wet'}},
  '06-敌枪': {步枪:{weapon:'rifle'}, 狙击枪:{weapon:'sniper'}},
  '07-交火': {左脚步:{fire:true,pan:-.8}, 右脚步:{fire:true,pan:.8}, 无脚步:{fire:true}},
  '08-近身反转': {第一声:{pair:[2,5]}, 第二声:{pair:[5,2]} },
};

const settings = { rate: 48000, windowMs: 120, renderMs: 320, seeds: 8, listeningSeed: Number(seed), distances, cadence: LAN_WEAPONS.rifle.cadence };
// Real Harbor collision geometry, same listener heading, stone and 9 m range.
const harbor = await loadLanLayout('harbor');
const lanes = [[1,16.7],[-.8,-15.2],[-1.6,16.7],[-5.8,8.1]].map(([x,z]) => {
  const ear = {x,y:0,z,yaw:0}, bot = {x,y:0,z:z-9}, muzzle = {...bot,y:eyeHeight()};
  if (![ear,bot].every(p=>playerFits(harbor,p.x,p.y,p.z)) || stepSurface(harbor,bot)!=='stone')
    throw Error(`Invalid Harbor listening lane at ${x},${z}`);
  const step = stepSpatial(ear,bot,harbor);
  const shot = weapon => shotSpatial(ear,muzzle,{...muzzle,x:x+1},harbor,false,weapon);
  return {step,land:{...step,contact:'land'},rifle:shot('rifle'),sniper:shot('sniper'),pistol:shot('pistol')};
});
async function render({ rate, windowMs, renderMs, seeds, distances, cadence, lanes }) {
  const { createAudio } = await import('/src/audio.js');
  const frames = rate * windowMs / 1000;
  const offline = (length, hz=rate) => new OfflineAudioContext(2, length, hz);

  // Fourth-order Butterworth edges. Web Audio low/highpass Q is expressed in dB.
  async function bandpass(pcm, low=1000, high=5000) {
    const ctx = offline(pcm.length,pcm.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = pcm;
    let tail = source;
    for (const [type, hz] of [['highpass', low], ['lowpass', high]]) {
      for (const q of [.5411961, 1.306563]) {
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = hz;
        filter.Q.value = 20 * Math.log10(q);
        tail = tail.connect(filter);
      }
    }
    tail.connect(ctx.destination);
    source.start();
    return ctx.startRendering();
  }

  async function synth(play, seed = 48, seconds = renderMs/1000, volume = .58, hz = rate) {
    const ctx = offline(Math.round(seconds*hz),hz);
    // Move just the scheduling clock. The entire mix is rendered in one pass.
    let time = 0;
    Object.defineProperty(ctx, 'currentTime', {get: () => time});
    ctx.resume = async () => { Object.defineProperty(ctx, 'state', { value: 'running' }); };
    window.AudioContext = function () { return ctx; };
    const audio = createAudio(seed);
    audio.setVolume(volume);
    if (!await audio.unlock()) throw Error('Offline synth failed to unlock');
    if (!await audio.samplesReady()) throw Error('Offline sound bank unavailable');
    play(audio, t => {time = t;});
    return ctx.startRendering();
  }

  async function measure(play, onset = 0, volume = .58, count = seeds, hz = rate) {
    const first = Math.round(onset*hz), frames = Math.round(windowMs*hz/1000);
    let left = 0, right = 0, band = 0, peak = 0;
    for (let i = 0; i < count; i++) {
      const pcm = await synth((a,at) => { at(onset); play(a); }, 48+i, onset+renderMs/1000, volume, hz);
      const filtered = await bandpass(pcm);
      const l = pcm.getChannelData(0), r = pcm.getChannelData(1);
      const bl = filtered.getChannelData(0), br = filtered.getChannelData(1);
      for (let j = 0; j < pcm.length; j++) {
        peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]));
        if (j < first || j >= first+frames) continue;
        left += l[j] ** 2;
        right += r[j] ** 2;
        band += bl[j] ** 2 + br[j] ** 2;
      }
    }
    const db = energy => 10 * Math.log10(energy / (2 * frames * count));
    return { rmsDbfs: db(left + right), bandDbfs: db(band), peakDbfs: 20 * Math.log10(peak),
      rightMinusLeftDb: 10 * Math.log10(right / left) };
  }

  const walls = {};
  for (const kind of Object.keys(lanes[0])) {
    const rows = [];
    for (const lane of lanes) {
      const path = lane[kind];
      const play = a => kind==='step' || kind==='land' ? a.enemyStep(path.distance,path.pan,5.35,path)
        : a.enemyShot(path.distance,path.pan,kind,path);
      if (lane === lanes.at(-1)) {
        const pcm = await synth(play,48,1.5);
        const silent = [0,1].every(ch => pcm.getChannelData(ch).every(x=>x===0));
        walls[kind] = {open:rows[0], thin:rows[1], thick:rows[2], silent};
      } else rows.push((await measure(play)).rmsDbfs);
    }
  }
  const levels = { player: await measure(a => a.step(1)) };
  for (const d of distances) {
    levels[`step${d}`] = await measure(a => a.enemyStep(d, 0, 5.35));
    levels[`shot${d}`] = await measure(a => a.enemyShot(d, 0));
  }
  levels.left5 = await measure(a => a.enemyStep(5, -1, 5.35));
  levels.right5 = await measure(a => a.enemyStep(5, 1, 5.35));
  levels.walk = await measure(a => a.step(.89));
  levels.crouch = await measure(a => a.step(.38));
  levels.sprint = await measure(a => a.step(1.21));
  levels.land = await measure(a => a.step(.89,'stone','land'));
  levels.hurtLeft = await measure(a => a.hurt(-.8),.2,.65);
  levels.hurtRight = await measure(a => a.hurt(.8),.2,.65);
  levels.wall5 = await measure(a => a.enemyStep(5, 0, 5.35, {occluded:true}));
  levels.rear5 = await measure(a => a.enemyStep(5, 0, 5.35, {rear:1}));
  levels.rifle = await measure(a => a.shot());
  levels.sniper = await measure(a => a.shot(true));
  levels.left8 = await measure(a => a.enemyShot(8,-.8));
  levels.right8 = await measure(a => a.enemyShot(8,.8));
  levels.right40 = await measure(a => a.enemyShot(40,.8));
  levels.sniper8 = await measure(a => a.enemyShot(8,.8,'sniper'));
  levels.sniper40 = await measure(a => a.enemyShot(40,.8,'sniper'));
  levels.liveWalk = await measure(a => a.step(.89),.2,.65);
  levels.liveNear = await measure(a => a.enemyShot(8,.8),.2,.65);
  levels.liveRifle = await measure(a => a.shot(),.2,.65);
  levels.liveSniper = await measure(a => a.shot(true),.2,.65);
  levels.liveStep5 = await measure(a => a.enemyStep(5,0,5.35),.2,.65);
  levels.liveStep18 = await measure(a => a.enemyStep(18,0,5.35),.2,.65);
  levels.liveAim = await measure(a => a.scope(true,false),.2,.65);
  function energy(pcm, start, duration, reference) {
    const first = Math.round(start*rate), count = Math.round(duration*rate);
    let sum = 0;
    for (let channel=0; channel<2; channel++) {
      const signal = pcm.getChannelData(channel), ref = reference?.getChannelData(channel);
      for (let j=first; j<first+count; j++) sum += (signal[j]-(ref?.[j] ?? 0))**2;
    }
    return 10*Math.log10(Math.max(1e-15, sum/(2*count)));
  }
  // Match the isolated gameplay probe's first trial as well as the warm mix.
  const entryWalk = await measure(a => a.step(.89),.06,.65,1);
  const entryShot = await measure(a => a.enemyShot(8,.8),.06,.65,1);
  const mix = { entryGunOverWalk: entryShot.rmsDbfs-entryWalk.rmsDbfs };
  // Compare against the same shot's first 40 ms, not its peak or the volume
  // setting. Align to audible onset after compressor lookahead. A mono file or
  // out-of-phase widening cannot pass the early side/mid check.
  for (const [weapon,delay,length] of [['rifle',.04,.04],['sniper',.26,.14]]) {
    let head=0, body=0, side=0, mid=0;
    for (let i=0;i<seeds;i++) {
      const pcm=await synth((a,at)=>{ at(.2); a.shot(weapon); },48+i,1,.65);
      const l=pcm.getChannelData(0), r=pcm.getChannelData(1);
      const first=l.findIndex(x=>Math.abs(x)>.0001);
      if (first<0) throw Error(`Missing ${weapon} report`);
      head+=10**(energy(pcm,first/rate,.04)/10);
      body+=10**(energy(pcm,first/rate+delay,length)/10);
      if (weapon==='rifle') {
        // Don't mistake a clipped-off report for a crisp one. Measure the
        // actual energy decay, then check for flutter in the sustained treble.
        const start=first/rate;
        const target=.9*2*.75*rate*10**(energy(pcm,start,.75)/10);
        let sum=0, j=first;
        while (j<pcm.length && sum<target) { sum+=l[j]**2+r[j]**2; j++; }
        const t90=(j-first)*1000/rate;
        mix.rifleMinT90Ms=Math.min(mix.rifleMinT90Ms??Infinity,t90);
        mix.rifleMaxT90Ms=Math.max(mix.rifleMaxT90Ms??0,t90);
        const high=await bandpass(pcm,2700,10500);
        let previous=energy(high,start+.055,.005), changes=0;
        for (let ms=60;ms<260;ms+=5) {
          const db=energy(high,start+ms/1000,.005);
          changes+=(db-previous)**2;
          previous=db;
        }
        mix.rifleRippleDb=Math.max(mix.rifleRippleDb??0,Math.sqrt(changes/40));
      }
      for (let j=first+.015*rate;j<first+.08*rate;j++) {
        side+=(l[j]-r[j])**2;
        mid+=(l[j]+r[j])**2;
      }
    }
    mix[weapon+'BodyDb']=10*Math.log10(body/head);
    mix[weapon+'SideDb']=10*Math.log10(side/mid);
  }
  // Sweep 120 ms windows every 20 ms. Check the loudest passage on any map,
  // not the average over the long spaces between two ambience cues.
  const maps=['harbor','cyber','ridge','ruins','garden','arcade'];
  for(let i=0;i<seeds;i++) {
    const bed=await synth((a,at)=>{
      maps.forEach((district,index)=>{ at(.2+2*index); a.ambience(district); });
      at(12.2); a.reload(1.2);
    },48+i,13.5,.65);
    const band=await bandpass(bed);
    for (let j=10;j<=664;j++) {
      const key=j<600?'airPeak':'reloadPeak';
      mix[key]=Math.max(mix[key]??-Infinity,energy(band,j/50,.12));
    }
  }
  // Native-rate noise used to make remote fire too soft on 96 kHz devices.
  for (const hz of [44100,96000]) {
    const walk = await measure(a=>a.step(.89),.2,.65,seeds,hz);
    const shot = await measure(a=>a.enemyShot(8,.8),.2,.65,seeds,hz);
    mix['gunOverWalk'+hz] = shot.rmsDbfs-walk.rmsDbfs;
  }
  const burst = (a,at,start=0) => {
    for (let i=0; i<7; i++) { at(start+i*cadence); a.shot(); }
  };
  // A/B with identical shots. The residual includes any compressor interaction.
  for (let i=0; i<seeds; i++) {
    const gun = await bandpass(await synth(burst,48+i,1,.65));
    // Check every follow-up attack in the 1–5 kHz band. Use the first onset
    // plus the real cadence, not a best-case peak found separately per shot.
    const first = gun.getChannelData(0).findIndex(x => Math.abs(x) > .0001);
    if (first < 0) throw Error('Missing rifle burst');
    for (let j=1; j<7; j++) {
      const at = first/rate+j*cadence;
      const rise = energy(gun,at,.018)-energy(gun,at-.018,.018);
      mix.rifleAttackDb = Math.min(mix.rifleAttackDb ?? Infinity, rise);
    }
    for (const [name,phase] of [['onShot',0],['betweenShots',.5]]) {
      const t = (2+phase)*cadence;
      const withStep = await bandpass(await synth((a,at) => {
        burst(a,at);
        at(t); a.enemyStep(5,.8,5.35);
      },48+i,1,.65));
      const residual = energy(withStep,t,.12,gun)-energy(gun,t,.12);
      mix[name] = Math.min(mix[name] ?? Infinity, residual);
    }
  }

  // A quieter flourish can also produce a large A/B difference. Count only
  // the component aligned with the actual isolated step in this busy scene.
  for (let i=0;i<seeds;i++) for (const key of ['crossfire','sniperOnset','sniperTail']) {
    const t=.7+2*cadence;
    const scene=(combat,step)=>synth((a,at)=>{
      if (combat && key!=='crossfire') {
        at(t-(key==='sniperTail' ? .12 : 0)); a.shot('sniper');
        at(t); a.step(.89);
      } else if (combat) {
        a.ambience('cyber'); a.casing('metal',1.626);
        burst(a,at,.7);
        at(t-.04); a.enemyShot(9,-.75);
        at(t); a.hit(true); a.kill(3,{weapon:'rifle',style:'luminous',quality:'full',head:true});
        a.impact({distance:3,pan:-.4,surface:'metal'});
      }
      if (step) { at(t); a.enemyStep(5,.8,5.35); }
    },48+i,1.6,.65).then(bandpass);
    const gun=await scene(true,false), both=await scene(true,true), sole=await scene(false,true);
    let xx=0,xy=0,gg=0;
    for (const ch of [0,1]) {
      const g=gun.getChannelData(ch), b=both.getChannelData(ch), s=sole.getChannelData(ch);
      for (let j=Math.round(t*rate);j<Math.round(t*rate)+frames;j++) {
        xx+=s[j]*s[j]; xy+=s[j]*(b[j]-g[j]); gg+=g[j]*g[j];
      }
    }
    const db=20*Math.log10(Math.max(1e-8,xy/Math.sqrt(xx*gg)));
    mix[key]=Math.min(mix[key]??Infinity,db);
    // Retained contact vs the identical isolated step, not just its ratio to gunfire.
    const retained=20*Math.log10(Math.max(1e-8,xy/xx));
    mix.minStepRetention=Math.min(mix.minStepRetention??Infinity,retained);
  }

  const surfaces = ['stone','metal','wood','snow','grit','wet'];
  // Replay the same 36 contacts at each distance. Compare slow combat
  // movement against a farther sprint, not just equal-speed averages.
  async function depth(d, speed) {
    const pcm = await synth((a,at) => {
      for (const [i,surface] of surfaces.entries()) for (let j=0;j<6;j++) {
        at(.2+i*2+j*.27); a.enemyStep(d,0,speed,{surface});
      }
    },48,12,.65);
    const band = await bandpass(pcm);
    const high = await bandpass(pcm,3200,5500), body = await bandpass(pcm,180,800);
    return surfaces.flatMap((surface,i) => Array.from({length:6},(_,j) => {
      const t=.2+i*2+j*.27, level=energy(band,t,.12);
      if (!(level > -75)) throw Error(`Missing depth contact ${surface}/${j} at ${d} m`);
      return {level, tilt:energy(high,t,.12)-energy(body,t,.12)};
    }));
  }
  const slow2=await depth(2,1.5), fast5=await depth(5,7.05);
  const slow3=await depth(3,1.5), fast9=await depth(9,7.05);
  const slow9=await depth(9,1.5), fast16=await depth(16,7.05);
  const worst = (a,b,key='level') => Math.min(...a.map((row,i)=>row[key]-b[i][key]));
  mix.depthTakes=slow2.length;
  mix.slow2OverFast5=worst(slow2,fast5);
  mix.slow3OverFast9=worst(slow3,fast9);
  mix.slow9OverFast16=worst(slow9,fast16);
  mix.tilt3Over16=worst(slow3,fast16,'tilt');

  // One unnormalised reel at the fresh-profile volume. Every surface and take
  // is measured through the real compressor, including quiet gaps between steps.
  const reel = await synth((a,at) => {
    for (const [i,surface] of surfaces.entries()) for (let j=0;j<6;j++) {
      at(.2+i*2+j*.27); a.step(.89,surface);
    }
    for (const [i,d] of [18,15,12,9,6,3,2,3,6,9,12,15,18].entries()) {
      at(12.15+i*.27); a.enemyStep(d,Math.tanh((i-6)*.65),5.35);
    }
    at(16.1); a.shot();
    burst(a,at,16.8);
    at(17.95); a.enemyShot(8,-.8);
    at(18.55); a.enemyShot(40,.8);
    at(19.3); a.shot(true);
    at(20.9); a.enemyShot(8,.8,'sniper');
    at(22.1); a.enemyShot(40,-.8,'sniper');
    for (let i=0; i<2; i++) {
      const t=23.5+i*1.6;
      burst(a,at,t);
      for (let j=0; j<4; j++) { at(t+.09+j*.27); a.enemyStep(5,i?.85:-.85,5.35); }
    }
  },48,27,.65);
  const band = await bandpass(reel), contacts=[];
  for (let i=0;i<surfaces.length;i++) for (let j=0;j<6;j++) {
    const t=.2+i*2+j*.27;
    contacts.push({start:Math.round(t*rate), band:energy(band,t,.12), attack:energy(reel,t,.026)-energy(reel,t,.12),
      tail:energy(reel,t+.21,.05)});
  }
  // Compare aligned, band-limited contacts independent of volume or foot pan.
  // This detects a repeated slot, not whether a listener can name a material.
  const signal = band.getChannelData(0);
  mix.takes = contacts.length;
  mix.maxSimilarity = 0;
  for (let i=0;i<contacts.length;i++) for (let j=0;j<i;j++) {
    let xx=0, yy=0, xy=0;
    for (let k=0;k<frames;k++) {
      const x=signal[contacts[i].start+k], y=signal[contacts[j].start+k];
      xx+=x*x; yy+=y*y; xy+=x*y;
    }
    mix.maxSimilarity = Math.max(mix.maxSimilarity, Math.abs(xy)/Math.sqrt(xx*yy));
  }
  mix.quietest = Math.min(...contacts.map(c=>c.band));
  mix.spread = Math.max(...contacts.map(c=>c.band))-mix.quietest;
  mix.attack = Math.min(...contacts.map(c=>c.attack));
  mix.tail = Math.max(...contacts.map(c=>c.tail));

  // A loud 120 ms average can hide a soft heel followed by a loud scuff.
  // Check the two windows across all surfaces and the four listening directions.
  const directions = [[-.8,0],[0,0],[.8,0],[0,1]];
  const steps = await synth((a,at) => {
    for (const [id,[pan,rear]] of directions.entries()) for (let j=0;j<6;j++) {
      at(.2+id*2+j*.27);
      a.enemyStep(5,pan,5.35,{id,rear});
    }
  },48,8,.65);
  for (const [pcm, groups] of [[reel,surfaces],[steps,directions]]) {
    const body = await bandpass(pcm,125,680), treble = await bandpass(pcm,2800,9400);
    for (let i=0;i<groups.length;i++) for (let j=0;j<6;j++) {
      const t=.2+i*2+j*.27;
      const decay=energy(pcm,t,.06)-energy(pcm,t+.06,.10);
      const contrast=energy(body,t,.06)-energy(treble,t+.06,.10);
      mix.stepDecay=Math.min(mix.stepDecay??Infinity,decay);
      mix.heelOverScuff=Math.min(mix.heelOverScuff??Infinity,contrast);
    }
  }

  const stress = (a,at) => {
    at(.2);
    a.shot(true); a.hit(true); a.kill(5,{weapon:'sniper',style:'luminous',quality:'full',head:true});
    a.ui('error'); a.round('clock'); a.death(); a.spawn(); a.ambience('garden');
    a.scope(true,true); a.equip('knife'); a.slash(true); a.inspectGun('sniper');
    a.reload(1.2); a.casing('stone',1.626,true); a.impact({distance:1,pan:.5,surface:'metal'});
    for (let id=0; id<13; id++) {
      const pan=(id-6)/6;
      a.enemyShot(2,pan,id<3?'sniper':'rifle',{id});
      a.enemyStep(2,pan,7,{id});
    }
  };
  let peak=0;
  for (let i=0; i<seeds; i++) {
    const full = await synth(stress,48+i,2,1);
    for (const ch of [0,1]) for (const x of full.getChannelData(ch)) peak=Math.max(peak,Math.abs(x));
  }
  mix.peak = 20*Math.log10(peak);
  mix.muted = energy(await synth(stress,48,2,0),0,2);

  function encode(pcm) {
    const interleaved = new Float32Array(pcm.length*2);
    for (const channel of [0,1]) {
      const samples=pcm.getChannelData(channel);
      for(let i=0;i<samples.length;i++) interleaved[2*i+channel]=samples[i];
    }
    const bytes=new Uint8Array(interleaved.buffer), chunks=[];
    for(let i=0;i<bytes.length;i+=16384) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+16384))));
    return chunks;
  }
  window.previewTrack = async ({cues,seconds}) => {
    const pcm=await synth((a,at)=>{
      for(const [t,name,...args] of cues) { at(t); a[name](...args); }
    },48,seconds,.65);
    // Isolated actions should survive in the actual file, including quiet
    // details. Casings have a gravity-dependent delay before the first sample.
    for (const [t,name] of cues) {
      if (name==='casing' && t<55) continue;
      const start=t+(name==='casing'?.67:0);
      const level=energy(pcm,start,name==='ambience'?.7:.15);
      if (!(level>-72)) throw Error(`Inactive ${name} at ${t}s (${level} dBFS)`);
    }
    let peak=0;
    for (const ch of [0,1]) for (const x of pcm.getChannelData(ch)) peak=Math.max(peak,Math.abs(x));
    if (!(peak<.89) || energy(pcm,seconds-.22,.22)>-80) throw Error('Preview overload or unfinished tail');
    return encode(pcm);
  };
  window.listeningTrack = async trials => encode(await synth((a,at) => {
    trials.forEach(({weapon,fire,pair,d=5,pan=0,...path},i) => {
      const t = .2+i*2;
      if (pair) {
        pair.forEach((m,j) => { at(t+j*.75); a.enemyStep(m,0,m===2 ? 1.5 : 7.05); });
        return;
      }
      at(t);
      if (weapon) return a.enemyShot(8,0,weapon);
      if (fire) {
        burst(a,at,t);
        if (!pan) return;
      }
      for (const delay of fire ? [cadence,4*cadence] : [0,.27,.54]) {
        at(t+delay);
        a.enemyStep(d,pan,5.35,path);
      }
    });
  },48,2*trials.length,.65));
  return {levels, mix, walls, chunks:encode(reel)};
}

function samples(chunks) {
  const bytes = Buffer.concat(chunks.map(chunk=>Buffer.from(chunk,'base64')));
  return new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
}
async function saveTrack(path, chunks) {
  await writeFile(path,wav(samples(chunks),settings.rate));
}

async function saveListeningTests(page) {
  const preview=audioPreview();
  const demo=await page.evaluate(plan=>window.previewTrack(plan),footstepPreview(preview));
  await saveTrack(`${out}/脚步实战混音.wav`,demo);
  const full=await page.evaluate(plan=>window.previewTrack(plan),preview);
  await saveTrack(`${out}/EmberQuay-SFX.wav`,full);
  const guide=['余烬港 · 竞技音效试听 02     1 分 36 秒 · 立体声',
    '建议先调低音量，确认第一轮枪声后再固定音量。环境声较轻，末尾提示音会恢复正常音量。',
    '这是用游戏声音引擎编排的试听，无旁白、配乐和逐段增响。',''];
  for (const [t,name] of preview.chapters) guide.push(`0${Math.floor(t/60)}:${t%60<10?'0':''}${t%60}  ${name}`);
  await writeFile(`${out}/试听时间轴.txt`, guide.join('\n')+'\n');
  await saveTrials(page, `${out}/listening`);
}

const blindGroups = ['02-远近','08-近身反转'];
const blind = [];
async function saveTrials(page, dir) {
  if (dir) await mkdir(dir);
  const sheet = [
    '余烬港 · 竞技音效盲听    设备 ________    音量 ________    日期 ________',
    '先用主试听开头的交火调到舒适音量。关闭额外环绕和响度均衡，之后保持音量不变。',
    '先戴立体声耳机，可再用外放单独测一轮。每轨 24 秒，从第 0 秒起每两秒一题。',
    '每题填一个选项。听不清就填「？」，按未答对计。做完八组再核对同包的答案.txt。',
    '距离分近 3 米、中 9 米、远 16 米。交火题的左右按敌人方位判断，外放只记有无脚步。',
    '第 08 组每题两声，选离你更近的一声。','',
  ];
  const shuffle = random(settings.listeningSeed);
  const key = [`题序种子 ${settings.listeningSeed}。每组 12 题，按每 2 秒一题依次核对。`];
  for (const [name,choices] of Object.entries(listening)) {
    const labels = Object.keys(choices);
    sheet.push(name+'　'+labels.join(' / '), '01___  02___  03___  04___  05___  06___',
      '07___  08___  09___  10___  11___  12___','');
    const order = Array.from({length:12},(_,i)=>labels[i%labels.length]);
    for (let i=order.length-1; i>0; i--) {
      const j = Math.floor(shuffle()*(i+1));
      [order[i],order[j]] = [order[j],order[i]];
    }
    const group = blindGroups.indexOf(name);
    // Advance the same shuffle for both mixes, but render only the two reference tracks.
    if (!dir && group < 0) continue;
    const chunks = await page.evaluate(trials=>window.listeningTrack(trials),order.map(label=>choices[label]));
    if (dir) await saveTrack(`${dir}/${name}.wav`,chunks);
    if (baseline && group >= 0) {
      const pcm = samples(chunks), stride = 2*settings.rate*2;
      if (pcm.length !== order.length*stride) throw Error('Unexpected listening track length');
      order.forEach((answer,i) => {
        // Cut only trailing silence; both versions share one listening gain.
        const clip = pcm.subarray(i*stride,i*stride + Math.round(1.4*settings.rate)*2);
        blind.push({group, answer, version:dir ? 1 : 0, audio:blindWav(clip,settings.rate).toString('base64')});
      });
    }
    key.push(name+'  '+order.map((label,i)=>`${i+1}.${label}`).join('  '));
  }
  if (!dir) return;
  sheet.push('首轮目标 · 每组单独计分，记录最易混淆的声音和题号。',
    '左右和枪种各答对至少 11 题。距离、遮挡、前后和材质各至少 9 题。第 08 组至少 10 题。单声道跳过左右和前后。',
    '交火分两项计。8 道有脚步的题至少答对 6 道，4 道无脚步的题最多误报 1 道。');
  await writeFile(`${dir}/00-盲听答题卡.txt`, sheet.join('\n')+'\n');
  await writeFile(`${dir}/答案.txt`, key.join('\n')+'\n');
}

const source = () => readFile(new URL('../src/audio.js', import.meta.url), 'utf8');
async function capture(browser, code, name) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.addInitScript(() => {
      window.__pointerLockAttempts = 0;
      Element.prototype.requestPointerLock = function () {
        window.__pointerLockAttempts++;
        return Promise.reject(Error('Pointer lock is forbidden'));
      };
    });
    // Fulfill the whole module graph locally. No HTTP server or game page.
    const origin = 'http://127.0.0.1';
    const errors = [];
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url === origin + '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      if (url === origin + '/src/audio.js') return route.fulfill({ contentType: 'text/javascript', body: code });
      if (url === origin + '/src/action-audio.js') return route.fulfill({ path: 'src/action-audio.js', contentType: 'text/javascript' });
      if (url === origin + '/src/footsteps.js') return route.fulfill({ path: 'src/footsteps.js', contentType: 'text/javascript' });
      if (url === origin + '/src/acoustic-paths.js') return route.fulfill({ path: 'src/acoustic-paths.js', contentType: 'text/javascript' });
      if (url === origin + '/src/player-collision.js') return route.fulfill({ path: 'src/player-collision.js', contentType: 'text/javascript' });
      if (url === origin + '/audio/footfalls.wav') return route.fulfill({ path: 'public/audio/footfalls.wav', contentType: 'audio/wav' });
      if (url === origin + '/audio/weapons.wav') return route.fulfill({ path: 'public/audio/weapons.wav', contentType: 'audio/wav' });
      if (url === origin + '/audio/reports.wav') return route.fulfill({ path: 'public/audio/reports.wav', contentType: 'audio/wav' });
      if (url === origin + '/src/kill-fx-audio.js') return route.fulfill({ path: 'src/kill-fx-audio.js', contentType: 'text/javascript' });
      errors.push('Unexpected request blocked');
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin);
    const {levels,mix,walls,chunks} = await page.evaluate(render, {...settings,lanes});
    if (name==='audio-levels') await saveListeningTests(page);
    else if (baseline) await saveTrials(page, null);
    const pointerLockAttempts = await page.evaluate(() => window.__pointerLockAttempts);
    if (pointerLockAttempts) errors.push(`${pointerLockAttempts} pointer lock attempts`);
    if (errors.length) throw Error(errors.join(' | '));
    const result = checkAudioLevels(levels);
    result.failures.push(...checkCombatMix(levels, mix));
    for (const [kind,{open,thin,thick,silent}] of Object.entries(walls)) {
      if (![open,thin,thick].every(Number.isFinite) || open-thin<4 || thin-thick<5 || !silent)
        result.failures.push(`${kind}: Harbor wall separation or full silence failed`);
    }
    result.pass = !result.failures.length;
    const report = { settings, baseline, browser:browser.version(), limits, pointerLockAttempts, levels, mix, walls, ...result };
    await saveTrack(`${out}/${name}.wav`,chunks);
    await writeFile(`${out}/${name}.json`, JSON.stringify(report, null, 2) + '\n');
    console.table(levels);
    console.table(mix);
    console.table(walls);
    console.log(`${out}/${name}.json`, result.pass ? 'PASS' : 'FAIL', ...result.failures);
    return result.pass;
  } finally { await context.close(); }
}

// Only the mixer differs: same code for scheduling, sampler, gates and trial order.
const prior = baseline && execFileSync('git',['show',`${baseline}:src/audio.js`],{encoding:'utf8'});
await mkdir(out, { recursive: true });
const browser = await launchSilent({ executablePath,
  args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
try {
  let code = await source();
  if (baseline) await capture(browser, prior, 'before');
  if (compare) {
    await capture(browser, code, 'before');
    console.log('Waiting for an edit to src/audio.js...');
    const deadline = Date.now() + 200_000;
    const before = code;
    while (code === before) {
      if (Date.now() > deadline) throw Error('No audio.js edit within 200 seconds');
      await delay(500);
      code = await source();
    }
  }
  if (!await capture(browser, code, 'audio-levels')) process.exitCode = 1;
} finally { await browser.close(); }

if (baseline && !process.exitCode) {
  const template = await readFile(new URL('./footstep-blind.html',import.meta.url),'utf8');
  const shuffle = random(settings.listeningSeed ^ 0xb17d);
  const trials = blindGroups.flatMap((_,group) => {
    const rows = blind.filter(row=>row.group===group);
    for (let i=rows.length-1;i>0;i--) {
      const j = Math.floor(shuffle()*(i+1));
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    return rows;
  });
  if (trials.length !== 48) throw Error('Incomplete blind comparison');
  await writeFile(`${out}/脚步盲听.html`, template.replace('/*TRIALS*/[]',JSON.stringify(trials)));
}
