// Isolated CI/VM only: EMBER_ISOLATED_BROWSER=1 node scripts/verify-gameplay-audio.mjs --out <new-dir>
// Captures real-time solo matches. Does not modify any production file or simulate AudioContext time.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { gateArgs } from './isolated-gates.mjs';
import { chromium } from './isolated-browser.mjs';
import { createServer } from 'vite';
import { walkYaw } from './isolated-sites.mjs';
import { audioSite } from './fixtures/shot-lane.mjs';
import { loadLanLayout } from '../src/lan-layout.js';

const {values: {out},maps} = gateArgs({options: {out: {type: 'string'}}});
assert.ok(out, 'Pass --out <new-dir> (PCM and trace output)');
const root = resolve(out);
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium', '/usr/bin/google-chrome']
  .find(p => p && existsSync(p));
if (process.env.BROWSER_PATH && !existsSync(process.env.BROWSER_PATH)) throw Error('BROWSER_PATH does not exist');
const limits = {playerWalkUnits:3, playerStopUnits:.06, minimumSteps:2, pcmActiveDbfs:-62,
  pcmIdleDbfs:-75, stepAboveIdleDb:12, botNearUnits:18, botTravelUnits:3, botMinimumSteps:2,
  botMinimumGunshots:2, nearOverFarDb:6, favoredEarDb:4, nearGunOverWalkDb:6, loudnessWindowSeconds:.12};
const viewport = {width:768, height:432};

// Test-only Vite transform: wrap the actual factory exports, preserving every call and return.
// Wrapping onShot witnesses actual AI releases (even if the game suppresses audio).
const probe = {name:'audio-verification-only', enforce:'pre', transform(code, id) {
  const file = id.split('?')[0].replaceAll('\\', '/');
  const audio = file.endsWith('/src/audio.js');
  if (!audio && !file.endsWith('/src/bots.js')) return;
  const name = audio ? 'createAudio' : 'createBots';
  const declaration = `export function ${name}(`;
  assert.equal(code.split(declaration).length, 2, `Cannot attach audio witness to ${file}`);
  return code.replace(declaration, `function observedOriginal(`) + (audio ? `
    export function createAudio(...args) {
      const api = observedOriginal(...args);
      return Object.fromEntries(Object.entries(api).map(([name, call]) => [name,
        (...values) => window.__audioProbe.call(name, values, () => call(...values))]));
    }
  ` : `
    export function createBots(options) {
      const api = observedOriginal({...options, onShot: shot =>
        window.__audioProbe.shot(shot, () => options.onShot?.(shot))});
      return {...api, update: (...args) => window.__audioProbe.update(() => api.update(...args))};
    }
  `);
}};

function installProbe() {
  const events = [], shots = [], keys = [], samples = [], chunks = [];
  const destinationInputs = new Map(), sources = new WeakMap();
  let active, botUpdate = false, shotId = null, ctx, tap, timer;
  let seed = 831;
  Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (destination, ...args) {
    const result = connect.call(this, destination, ...args);
    if (destination === this.context.destination) {
      const inputs = destinationInputs.get(this.context) ?? new Set();
      inputs.add(this);
      destinationInputs.set(this.context, inputs);
    }
    return result;
  };
  for (const type of [AudioBufferSourceNode, OscillatorNode]) {
    const {start, stop} = type.prototype;
    type.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (active) {
        const voice = {type:type.name, start:args[0] ?? this.context.currentTime};
        active.voices.push(voice);
        sources.set(this, voice);
      }
      return result;
    };
    type.prototype.stop = function (...args) {
      const result = stop.apply(this, args);
      const voice = sources.get(this);
      if (voice) voice.stop = args[0] ?? this.context.currentTime;
      return result;
    };
  }
  for (const type of ['keydown','keyup']) window.addEventListener(type, event => {
    if (event.code === 'KeyW') keys.push({type, trusted:event.isTrusted, t:ctx?.currentTime, seq:window.__ember?.snapshot().seq});
  });
  function sample() {
    const {mode, seq, x, y, z, hp, ammo, grounded, actors} = window.__ember.snapshot();
    return {t:ctx.currentTime, wallMs:performance.now(), mode, seq, x, y, z, hp, ammo, grounded, actors,
      locked:document.pointerLockElement?.className === 'game-canvas'};
  }
  window.__audioProbe = {
    call(name, args, run) {
      const parent = active;
      active = {name, args, t:ctx?.currentTime, botUpdate, shotId, voices:[]};
      events.push(active);
      try { return run(); } finally { active = parent; }
    },
    update(run) { botUpdate = true; try { return run(); } finally { botUpdate = false; } },
    shot({actor,x,y,z,hit}, run) {
      const state = window.__ember.snapshot();
      shotId = shots.length;
      shots.push({id:shotId, actor:actor.id, t:ctx?.currentTime, seq:state.seq, x,y,z, hit,
        listener:[state.x,state.y,state.z], horizontalDistance:Math.hypot(x-state.x,z-state.z)});
      try { return run(); } finally { shotId = null; }
    },
    ready: () => [...destinationInputs.keys()].some(context => context.state === 'running'),
    async arm() {
      ctx = [...destinationInputs.keys()].find(context => context.state === 'running');
      if (!ctx || ctx.state !== 'running' || ctx.destination.channelCount !== 2) throw Error('Expected an unlocked stereo game AudioContext');
      const module = URL.createObjectURL(new Blob([`
        class PCMTap extends AudioWorkletProcessor {
          process(inputs, outputs) {
            const [left, right] = inputs[0], n = outputs[0][0].length;
            if (!this.offset) { this.frame = currentFrame; this.data = new Float32Array(n*16*2); this.offset = 0; }
            for (let i=0; i<n; i++) {
              this.data[this.offset++] = left?.[i] ?? 0;
              this.data[this.offset++] = right?.[i] ?? 0;
            }
            if (this.offset === this.data.length) {
              this.port.postMessage({frame:this.frame,data:this.data}, [this.data.buffer]);
              this.offset = 0;
            }
            return true; // Leave the output silent. The original speaker path is untouched.
          }
        }
        registerProcessor('pcm-tap', PCMTap);`], {type:'text/javascript'}));
      try { await ctx.audioWorklet.addModule(module); } finally { URL.revokeObjectURL(module); }
      tap = new AudioWorkletNode(ctx,'pcm-tap',{channelCount:2,channelCountMode:'explicit',outputChannelCount:[2]});
      tap.port.onmessage = ({data}) => chunks.push(data);
      for (const input of destinationInputs.get(ctx)) connect.call(input,tap);
      connect.call(tap,ctx.destination);
      timer = setInterval(() => samples.push(sample()), 80);
    },
    mark:sample,
    finish() {
      clearInterval(timer);
      return {rate:ctx.sampleRate, firstFrame:chunks[0]?.frame ?? 0, samples, events, shots, keys,
        chunks:chunks.map(({frame,data}) => {
          const bytes = new Uint8Array(data.buffer);
          return {frame, bytes:btoa(String.fromCharCode(...bytes))};
        })};
    },
  };
}

const db = value => 20*Math.log10(Math.max(value, 1e-9));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
function metrics(data, first, last) {
  assert.ok(first >= 0 && last*2 <= data.length && first < last, 'Missing stereo PCM for the requested window');
  let left = 0, right = 0, peak = 0;
  for (let i=first*2; i<last*2; i+=2) {
    const l = data[i], r = data[i+1];
    left += l*l; right += r*r;
    peak = Math.max(peak,Math.abs(l),Math.abs(r));
  }
  assert.ok(Number.isFinite(peak));
  return {rmsDbfs:db(Math.sqrt((left+right)/(2*(last-first)))),
    leftDbfs:db(Math.sqrt(left/(last-first))), rightDbfs:db(Math.sqrt(right/(last-first))), peak};
}
function wav(data, rate) {
  const bytes = Buffer.alloc(44+data.length*2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length-8,4); bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20); bytes.writeUInt16LE(2,22);
  bytes.writeUInt32LE(rate,24); bytes.writeUInt32LE(rate*4,28); bytes.writeUInt16LE(4,32);
  bytes.writeUInt16LE(16,34); bytes.write('data',36); bytes.writeUInt32LE(bytes.length-44,40);
  for (let i=0;i<data.length;i++) bytes.writeInt16LE(Math.round(Math.max(-1,Math.min(1,data[i]))*32767),44+i*2);
  return bytes;
}
function decode({chunks, firstFrame}) {
  assert.ok(chunks.length, 'AudioWorklet returned no PCM');
  let cursor = firstFrame;
  const bytes = Buffer.concat(chunks.map(chunk => {
    assert.equal(chunk.frame,cursor,'A render block was skipped; cannot align scheduling and PCM');
    const data = Buffer.from(chunk.bytes,'base64');
    cursor += data.length/8;
    return data;
  }));
  return new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
}

// The same synth, a native offline render, no device/room/out-of-game loudness claim.
// Only the read-only state/time façade exists to let this real-time synth schedule at an explicit onset.
async function renderSpatial(page,dir) {
  const result = await page.evaluate(async () => {
    const {createAudio} = await import('/src/audio.js');
    const native = globalThis.AudioContext;
    const rate = 48000, onset = .06, length = .42;
    const cases = [];
    for (const [name,distance,pan] of [['left8',8,-.8],['right8',8,.8],['right40',40,.8],['walk',null,0]]) {
      const context = new OfflineAudioContext(2,Math.round(length*rate),rate);
      const adapter = new Proxy(context,{get(target, key) {
        if (key === 'state') return 'running';
        if (key === 'currentTime') return onset;
        const value = Reflect.get(target,key,target);
        return typeof value === 'function' ? value.bind(target) : value;
      }});
      // Use identical noise for the A/B. Restore the match RNG and constructor before rendering.
      const random = Math.random;
      let seed = 48;
      Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
      globalThis.AudioContext = function () { return adapter; };
      try {
        const audio = createAudio();
        audio.setVolume(.65);
        if (!await audio.unlock()) throw Error('Synth graph failed to initialize on OfflineAudioContext');
        if (name === 'walk') audio.step(.89);
        else audio.enemyShot(distance,pan);
      } finally { globalThis.AudioContext = native; Math.random = random; }
      const buffer = await context.startRendering();
      const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
      const pcm = new Float32Array(left.length*2);
      for (let i=0;i<left.length;i++) { pcm[i*2] = left[i]; pcm[i*2+1] = right[i]; }
      const bytes = new Uint8Array(pcm.buffer), chunks = [];
      for (let i=0;i<bytes.length;i+=16384) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+16384))));
      cases.push({name,distance,pan,chunks});
    }
    return {rate,onset,cases};
  });
  const cases = {};
  const onset = Math.round(result.onset*result.rate);
  const windowEnd = onset + Math.round(limits.loudnessWindowSeconds*result.rate);
  for (const {name,distance,pan,chunks} of result.cases) {
    const bytes = Buffer.concat(chunks.map(chunk => Buffer.from(chunk,'base64')));
    const data = new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
    await writeFile(resolve(dir,`${name}.wav`),wav(data,result.rate));
    cases[name] = {distance,pan,...metrics(data,onset,data.length/2), attack:metrics(data,onset,windowEnd)};
  }
  const nearOverFarDb = cases.right8.rmsDbfs-cases.right40.rmsDbfs;
  const favoredLeftDb = cases.left8.leftDbfs-cases.left8.rightDbfs;
  const favoredRightDb = cases.right8.rightDbfs-cases.right8.leftDbfs;
  const nearGunOverWalkDb = Math.min(cases.left8.attack.rmsDbfs,cases.right8.attack.rmsDbfs)-cases.walk.attack.rmsDbfs;
  return {cases,nearOverFarDb,favoredLeftDb,favoredRightDb,nearGunOverWalkDb,
    pass:cases.left8.rmsDbfs>=limits.pcmActiveDbfs && cases.right8.rmsDbfs>=limits.pcmActiveDbfs &&
      cases.walk.attack.rmsDbfs>=limits.pcmActiveDbfs && nearGunOverWalkDb>=limits.nearGunOverWalkDb &&
      nearOverFarDb>=limits.nearOverFarDb && favoredLeftDb>=limits.favoredEarDb && favoredRightDb>=limits.favoredEarDb};
}

async function match(page, origin,map,dir) {
  await page.addInitScript(installProbe);
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(`${origin}/?verify&map=${map}`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.__ember?.snapshot().ready || document.querySelector('.eq-ui[data-screen="error"]'),null,{timeout:45_000});
  assert.equal(await page.evaluate(()=>__ember.snapshot().district),map);
  const world = await loadLanLayout(map);
  const layout = await page.evaluate(() => { __ember.freeze(true); return __ember.layout(); });
  await page.getByTestId('quality').selectOption('fast');
  assert.equal(await page.getByTestId('volume').inputValue(),'0.65','fresh profile volume');
  await page.getByTestId('start').click();
  await page.waitForFunction(() => __ember.snapshot().mode === 'playing' && document.pointerLockElement?.className === 'game-canvas');
  await page.waitForFunction(() => __audioProbe.ready(),null,{timeout:5000});
  const start = await page.evaluate(async () => {
    await __audioProbe.arm();
    return __audioProbe.mark();
  });
  const yaw = walkYaw(layout,start);
  assert.ok(Number.isFinite(yaw),map+': no clear 9-unit walking lane');
  assert.ok(await page.evaluate(({x,z,yaw}) => __ember.place(x,z,yaw),{x:start.x,z:start.z,yaw}));
  const mark = () => page.evaluate(() => __audioProbe.mark());
  await page.waitForTimeout(650); // Spawn audio and any worklet warm-up finish before the test window.
  const beforeWalk = await mark();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1450);
  await page.keyboard.up('KeyW');
  const afterWalk = await mark();
  await page.waitForTimeout(400); // Separate real damping/last step tail from the stop control.
  const stillStart = await mark();
  await page.waitForTimeout(500);
  const stillEnd = await mark();
  const site = audioSite(map,world,stillEnd.actors);
  const botStart = await page.evaluate(([x,z,yaw,tx,tz,index]) => {
    if (!__ember.place(x,z,yaw) || !__ember.target(tx,tz,yaw,index)) throw Error('Exposed lane fixture no longer safe');
    const start = __audioProbe.mark();
    __ember.freeze(false);
    return start;
  },site);
  await page.waitForTimeout(6400);
  const botEnd = await page.evaluate(() => { __ember.freeze(true); return __audioProbe.mark(); });
  await page.waitForTimeout(700); // Capture the final scheduled tail and worklet message delivery.
  const {chunks,...trace} = await page.evaluate(() => __audioProbe.finish());
  const data = decode({...trace,chunks});
  await writeFile(resolve(dir,'match.wav'),wav(data,trace.rate));
  const pcm = (a,b) => metrics(data,Math.round(a*trace.rate)-trace.firstFrame,Math.round(b*trace.rate)-trace.firstFrame);
  const marks = {beforeWalk,afterWalk,stillStart,stillEnd,botStart,botEnd};
  const report = {marks,...trace,frames:data.length/2,limits,results:{}};
  const {events, keys, shots, samples} = trace;
  const walk = distance(beforeWalk,afterWalk), stop = distance(stillStart,stillEnd);
  const [down,up] = keys;
  const keyWitness = keys.length===2 && down.type==='keydown' && up.type==='keyup' && down.trusted && up.trusted &&
    up.seq>down.seq && up.t-down.t>=1;
  const clockRatio = (botEnd.t-beforeWalk.t)/((botEnd.wallMs-beforeWalk.wallMs)/1000);
  const continuity = clockRatio>=.85 && clockRatio<=1.15 && botEnd.seq>beforeWalk.seq &&
    [...Object.values(marks),...samples].every(s => s.mode==='playing' && s.locked);
  const idle = pcm(stillStart.t,stillEnd.t);
  const windowCalls = (a,b) => events.filter(e => e.t>=a && e.t<b && e.voices.length);
  const playerSteps = keyWitness ? windowCalls(down.t,up.t).filter(e => e.name==='step' && !e.botUpdate) : [];
  const stepPcm = playerSteps.map(e => pcm(e.voices[0].start,e.voices[0].start+.13));
  const audibleSteps = stepPcm.filter(m => m.rmsDbfs>=limits.pcmActiveDbfs && m.rmsDbfs-idle.rmsDbfs>=limits.stepAboveIdleDb).length;
  report.results.player = {status:continuity && keyWitness && beforeWalk.grounded && afterWalk.grounded &&
    walk>=limits.playerWalkUnits && stop<=limits.playerStopUnits && idle.rmsDbfs<=limits.pcmIdleDbfs &&
    audibleSteps>=limits.minimumSteps && !windowCalls(stillStart.t,stillEnd.t).length ? 'pass' : 'fail',
    keyWitness,continuity,clockRatio,walk,stop,idle,steps:playerSteps.length,audibleSteps,stepPcm};

  const botCalls = windowCalls(botStart.t,botEnd.t);
  const inRange = shots.filter(s => s.t>=botStart.t && s.t<botEnd.t && s.horizontalDistance<=limits.botNearUnits);
  const linkedShots = botCalls.filter(e => e.name==='enemyShot' && inRange.some(s => s.id===e.shotId));
  const scheduledReleases = new Set(linkedShots.map(e => e.shotId)).size;
  const isolatedShots = linkedShots.filter(e => {
    const t = e.voices[0].start;
    return !events.some(other => other!==e && other.voices.some(v =>
      v.start<t+.10 && (v.stop??v.start+.6)+.026>t));
  }).map(e => ({shotId:e.shotId,...pcm(e.voices[0].start,e.voices[0].start+.10)}));
  report.results.botGunRoute = {status:continuity && scheduledReleases>=limits.botMinimumGunshots &&
    (!isolatedShots.length || isolatedShots.some(m => m.rmsDbfs>=limits.pcmActiveDbfs)) ? 'pass' : 'fail',
    nearAIReleases:inRange.length, nearReleasesWithScheduledAudio:scheduledReleases, isolatedShots,
    pcmStatus:isolatedShots.length ? (isolatedShots.some(m => m.rmsDbfs>=limits.pcmActiveDbfs) ? 'signal' : 'fail') : 'not-verified (other voices overlap)'};

  let nearTravel = 0;
  const movingNearIntervals = [];
  const botSamples = [botStart,...samples.filter(s => s.t>botStart.t && s.t<botEnd.t),botEnd];
  for (let i=1;i<botSamples.length;i++) {
    const a = botSamples[i-1], b = botSamples[i];
    if (b.t-a.t>.4 || !a.hp || !b.hp || distance(a,b)>1) continue; // Exclude gaps and respawn jumps.
    let moved = 0;
    for (const [j,rival] of b.actors.entries()) {
      const prior = a.actors[j];
      if (rival.alive && prior.alive && prior.deaths===rival.deaths && Math.max(distance(a,prior),distance(b,rival))<=limits.botNearUnits)
        moved += distance(prior,rival);
    }
    nearTravel += moved;
    if (moved>.02) movingNearIntervals.push([a.t,b.t]);
  }
  const botSteps = botCalls.filter(e => e.botUpdate && e.shotId===null && ['enemyStep','botStep'].includes(e.name));
  const nearMovingSteps = botSteps.filter(e => {
    const [distance,pan] = e.args;
    return Number.isFinite(distance) && distance>=0 && distance<=limits.botNearUnits && Number.isFinite(pan) && Math.abs(pan)<=1 &&
      movingNearIntervals.some(([a,b]) => e.t>=a && e.t<=b);
  }).length;
  report.results.botWalk = {status:!continuity || nearTravel<limits.botTravelUnits ? 'invalid-fixture' :
    nearMovingSteps>=limits.botMinimumSteps ? 'pass' : botSteps.length ? 'fail' : 'missing (no attributable locomotion schedule)',
    cumulativeNearTravelUnits:nearTravel, attributedStepCalls:botSteps.length, stepsInNearMotionIntervals:nearMovingSteps,
    pcmStatus:'Match mix retained; Bot footstep route is judged from attributable scheduling.'};
  return report;
}

let server, browser;
try {
  await mkdir(dirname(root),{recursive:true});
  await mkdir(root); // Never overwrite earlier evidence.
  process.env.NODE_ENV = 'development';
  server = await createServer({plugins:[probe],cacheDir:'node_modules/.vite-audio-check',mode:'development',logLevel:'error',
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
  await server.listen();
  browser = await chromium.launch({executablePath,ignoreDefaultArgs:['--mute-audio'],
    args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']});
  const failures = [];
  for (const map of maps) {
    const dir=maps.length===1 ? root : resolve(root,map);
    if (dir!==root) await mkdir(dir);
    const errors = [];
    const page = await browser.newPage({viewport,deviceScaleFactor:1});
    page.on('pageerror',e => errors.push(e.message));
    try {
      const report = await match(page,new URL(server.resolvedUrls.local[0]).origin,map,dir);
      report.map=map;
      try { report.spatial = await renderSpatial(page,dir); }
      catch (error) { report.spatial = {pass:false,error:error.message}; }
      report.browser = browser.version();
      report.errors = errors;
      report.notes = [`Solo ${map}, real time (no stepped mode). Start click and KeyW are actual browser input.`,
        'match.wav is the unmodified game mix tapped immediately before speaker destination; WAV time zero is firstFrame/rate on the stimulus clock.',
        'Native offline PCM compares 8 vs 40 units, left vs right, and the first 120 ms of near fire vs a normal walk step at the same master level. It is not an in-room audibility measurement.',
        'Bot footsteps must schedule through enemyStep(distance, pan, speed) or botStep(distance, pan) during bots.update outside the onShot callback. If implementation chooses another route, update this probe before claiming coverage.'];
      await writeFile(resolve(dir,'audio.json'),JSON.stringify(report,null,2)+'\n');
      console.log(map, JSON.stringify({...report.results,spatial:report.spatial,errors},null,2));
      assert.ok(!errors.length && report.spatial.pass && Object.values(report.results).every(r => r.status==='pass'),`See ${resolve(dir,'audio.json')}`);
    } catch(error) {
      console.error(map,error);
      failures.push(map);
    } finally { await page.close(); }
  }
  assert.deepEqual(failures,[],'audio failures');
} finally {
  await browser?.close();
  await server?.close();
}
