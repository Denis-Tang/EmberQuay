// Node-only synthesis/scheduling baseline. This is not PCM or gameplay-route evidence.
// Run: node --test scripts/test-gameplay-audio.mjs
import { audioSite, shotLane } from './fixtures/shot-lane.mjs';
import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { createAudio } from '../src/audio.js';
import { createBots } from '../src/bots.js';
import { advanceFootstep, stepSpatial } from '../src/footsteps.js';
import { loadDistrict } from '../src/districts.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { playerFits } from '../src/player-collision.js';

class ClockedAudioContext {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  nodes = [];
  started = [];
  destination = this.node('destination');

  async resume() { this.state = 'running'; }
  node(kind) {
    const node = {kind, events: {}, next: null, connect(next) { this.next = next; return next; }};
    for (const key of ['gain', 'frequency', 'Q', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release']) {
      const events = node.events[key] = [];
      const param = node[key] = {value: 0};
      for (const method of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) {
        param[method] = (...args) => events.push({method, args});
      }
    }
    node.start = (t, offset) => this.started.push({node, t, offset});
    node.stop = t => { node.endAt = t; };
    this.nodes.push(node);
    return node;
  }
  createDynamicsCompressor() { return this.node('compressor'); }
  createWaveShaper() { return this.node('waveshaper'); }
  createGain() { return this.node('gain'); }
  createStereoPanner() { return this.node('panner'); }
  createBufferSource() { return this.node('buffer'); }
  createOscillator() { return this.node('oscillator'); }
  createBiquadFilter() { return this.node('filter'); }
  createConvolver() { return this.node('convolver'); }
  createBuffer(channels, length, rate) {
    const data = Array.from({length: channels}, () => new Float32Array(length));
    return {duration: length/rate, getChannelData: i => data[i]};
  }
}

async function withAudio(check) {
  const context = new ClockedAudioContext();
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = function () { return context; };
  try {
    const audio = createAudio();
    const at = (t, play) => {
      assert.ok(t >= context.currentTime);
      context.currentTime = t;
      const start = context.started.length;
      play(audio);
      return context.started.slice(start).map(({node, t: onset, offset}) => {
        const chain = [];
        for (let n = node; n; n = n.next) chain.push(n);
        assert.equal(chain.at(-1), context.destination);
        assert.ok(chain.some(n => n.kind === 'compressor'));
        assert.ok(node.endAt > onset && onset >= t);
        if (offset !== undefined) assert.ok(offset >= 0 && offset < node.buffer.duration);
        const envelope = chain.find(n => n.kind === 'gain').events.gain;
        const ramp = envelope.find(e => e.method === 'linearRampToValueAtTime');
        assert.ok(ramp?.args[0] > 0);
        const compressor = chain.find(n => n.kind === 'compressor');
        return {
          kind: node.kind,
          pitches: node.events.frequency.map(e => e.args[0]),
          gain: ramp.args[0],
          pan: chain.find(n => n.kind === 'panner')?.pan.value ?? 0,
          onset,
          endAt: node.endAt,
          busThreshold: compressor?.threshold.value ?? 0,
        };
      });
    };
    await check({audio, context, at});
  } finally {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  }
}

test('hit cues start immediately, separate a double attack, and rearm independently of the badge', () => withAudio(async ({audio, at}) => {
  assert.equal(await audio.unlock(), true);
  const body = at(1, a => a.hit());
  assert.equal(body[0].onset, 1);
  assert.equal(body.length, 3);
  assert.deepEqual(at(1.02, a => a.hit()), []);
  const head = at(1.05, a => a.hit(true));
  assert.equal(head[0].onset, 1.05);
  assert.equal(head.length, 3);
  assert.ok(head.some(v => v.onset >= 1.08 && v.pitches[0] > 1500));
  assert.ok(body.every(v => v.onset < 1.02));
  assert.equal(at(1.05, a => a.kill()).length, 3);
  audio.setVolume(0);
  assert.deepEqual(at(2, a => { a.hit(true); a.kill(3); }), []);
}));

test('streak resolution rises for five tiers with a bounded voice and gain budget', () => withAudio(async ({audio, at}) => {
  assert.equal(await audio.unlock(), true);
  const cues = Array.from({length: 6}, (_, i) => at(i + 1, a => a.kill(i + 1)));
  const notes = cues.map(voices => voices[1].pitches.at(-1));
  assert.ok(notes.slice(1, 5).every((pitch, i) => pitch > notes[i]));
  assert.equal(notes[4], notes[5]);
  for (const [i, voices] of cues.entries()) {
    assert.equal(voices.length, 3);
    assert.ok(voices.every(v => v.gain <= .1 && v.endAt - (i + 1) < .3 && v.pan === 0));
    assert.equal(voices[2].onset > voices[1].onset, i > 0);
  }
}));

test('kill finisher quality selects the skin cue, with fewer clean voices and unchanged off feedback', () => withAudio(async ({audio, at}) => {
  assert.equal(await audio.unlock(), true);
  const cases = [
    ['rifle', 'tactical', 135], ['rifle', 'luminous', 1600], ['rifle', 'shadow', 980],
    ['sniper', 'tactical', 2400], ['sniper', 'luminous', 1760], ['sniper', 'shadow', 155],
    ['knife', 'tactical', 135], ['knife', 'luminous', 1600], ['knife', 'shadow', 155],
  ];
  const legacy = at(1, a => a.kill(5));
  for (const [weapon, style, signature] of cases) {
    const play = (quality, head = true) => at(1, a => a.kill(5, {weapon, style, head, quality}));
    assert.deepEqual(play('off'), legacy);
    const full = play('full');
    const clean = play('clean');
    assert.ok(clean.length > 0 && clean.length < full.length, `${weapon}:${style} clean reduces voice count`);
    for (const [quality, voices] of [['full', full], ['clean', clean]]) {
      assert.ok(voices.every(v => v.busThreshold === -20 && v.endAt - 1 <= .55));
      assert.ok(voices.some(v => v.pitches[0] === signature), `${weapon}:${style} retains its signature`);
      assert.ok(voices.some(v => v.pitches[0] === (signature === 1760 ? 830.61 : 783.99)), 'ace chord');
      assert.ok(voices.length > play(quality, false).length, 'headshot accent');
      assert.ok(voices.every(v => v.pitches[0] !== 448), 'no stacked legacy cue');
    }
  }
}));

test('kill finishers respect the normal unlock, suspension and shared master volume', () => withAudio(async ({audio, context, at}) => {
  const full = a => a.kill(3, {weapon: 'rifle', style: 'shadow', quality: 'full'});
  const clean = a => a.kill(3, {weapon: 'rifle', style: 'shadow', quality: 'clean'});
  assert.deepEqual(at(0, full), []);
  assert.equal(await audio.unlock(), true);
  const bus = context.nodes.find(n => n.kind === 'compressor');
  const master = bus.next.next;
  assert.equal(master.gain.value, .58 * .65);
  assert.ok(at(1, full).length > 0);
  audio.setVolume(0);
  assert.deepEqual(at(2, a => { full(a); clean(a); }), []);
  assert.equal(master.events.gain.at(-1).args[0], 0);
  audio.setVolume(.4);
  assert.equal(master.events.gain.at(-1).args[0], .4 * .65);
  assert.ok(at(3, clean).length > 0);
  context.state = 'suspended';
  assert.deepEqual(at(4, full), []);
}));

test('local step synthesis reaches the destination, alternates left/right and honors mute', () => withAudio(async ({audio, context, at}) => {
  assert.deepEqual(at(0, a => a.step()), [], 'before unlock');
  assert.equal(await audio.unlock(), true);
  const slow = at(1, a => a.step(.38));
  const normal = at(1.5, a => a.step(.89));
  const rapid = at(1.609, a => a.step(.89));
  assert.ok(slow[0] && normal[0], 'both walking modes must schedule a voice');
  assert.ok(slow.some(s => s.pan < 0) && normal.some(s => s.pan > 0));
  assert.ok(normal[0].gain > slow[0].gain);
  audio.setVolume(0);
  assert.deepEqual(at(2, a => { a.step(); a.enemyShot(8); }), [], 'mute prevents scheduling');
  audio.setVolume(.58);
  context.state = 'suspended';
  assert.deepEqual(at(3, a => a.step()), [], 'suspended AudioContext');
  assert.equal(await audio.unlock(), true);
  assert.ok(at(3, a => a.step()).length > 0);
  console.log(`step: ${normal.length} normal voices; 109ms retry ${rapid.length} voices; pan ${slow[0].pan}/${normal[0].pan}; lead envelope ${slow[0].gain.toFixed(4)}/${normal[0].gain.toFixed(4)} (not PCM)`);
}));

test('footstep cadence uses actual ground travel, preserves overshoot and stops off ground', () => {
  function count(speed, flags = {}, hz = 60) {
    let travel = 0, steps = 0;
    for (let i=0; i<hz; i++) {
      const next = advanceFootstep(travel, speed/hz, 1/hz, {alive:true, grounded:true, ...flags});
      travel = next.travel;
      if (next.speed) steps++;
    }
    return steps;
  }
  assert.equal(count(0), 0);
  assert.equal(count(3), 2);
  assert.equal(count(6), 4);
  assert.equal(count(6, {}, 15), 4);
  assert.equal(count(6, {grounded:false}), 0);
  assert.equal(count(6, {alive:false}), 0);
  assert.equal(count(6, {crouch:1}), 0);
});

test('footstep direction follows listener yaw, stays finite and cuts off beyond 18 units', () => {
  const listener = {x:0,y:0,z:0,yaw:0};
  assert.deepEqual(stepSpatial(listener,listener), {distance:0,pan:0});
  assert.deepEqual(stepSpatial(listener,{x:-18,y:0,z:0}), {distance:18,pan:-1});
  assert.equal(stepSpatial(listener,{x:18.01,y:0,z:0}), null);
  assert.equal(stepSpatial({...listener,yaw:Math.PI/2},{x:0,y:0,z:-3}).pan, 1);
  for (let yaw=-4; yaw<=4; yaw+=.1) {
    const {distance,pan} = stepSpatial({...listener,yaw},{x:3,y:0,z:4});
    assert.equal(distance,5);
    assert.ok(Math.abs(pan) <= 1);
  }
});

test('enemy steps attenuate, pan and share a cooldown independent of local steps and shots', () => withAudio(async ({audio, at}) => {
  assert.deepEqual(at(0, a => a.enemyStep(4, 0, 4)), []);
  assert.equal(await audio.unlock(), true);
  assert.deepEqual(at(1, a => a.enemyStep(18.01, 1, 4)), []);
  const near = at(1, a => a.enemyStep(3, -.8, 4));
  assert.ok(near.length && near.every(v => v.pan < 0));
  assert.deepEqual(at(1, a => a.enemyStep(2, 1, 4)), []);
  assert.deepEqual(at(1.059, a => a.enemyStep(2, 1, 4)), []);
  const local = at(1.059, a => a.step(.89));
  assert.ok(local[0].gain > near[0].gain && local[0].pan < 0);
  assert.ok(at(1.06, a => a.enemyShot(5)).length);
  const far = at(1.061, a => a.enemyStep(18, .8, 4));
  assert.equal(far.length, near.length);
  assert.ok(far.every((v, i) => v.pan > 0 && v.gain < near[i].gain));
  audio.setVolume(0);
  assert.deepEqual(at(2, a => a.enemyStep(1, 0, 4)), []);
}));

test('prepare builds the graph at load; the entry click only resumes it, even before a pending suspend settles', async () => {
  // Autoplay allowed (desktop build): the context starts running, so prepare() parks it.
  let constructed = 0, settle;
  class AutoplayContext extends ClockedAudioContext {
    state = 'running';
    suspend() { return new Promise(resolve => { settle = () => { this.state = 'suspended'; resolve(); }; }); }
  }
  const context = new AutoplayContext();
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = function () { constructed++; return context; };
  try {
    const audio = createAudio();
    assert.equal(audio.prepare(), true);
    assert.equal(constructed, 1);
    assert.ok(context.nodes.some(n => n.kind === 'convolver'), 'sniper reverb is built at load');
    const built = context.nodes.length;
    audio.spawn();
    audio.step();
    assert.equal(context.started.length, 0, 'autoplay is running but suspend and the first click are still pending');
    const unlocking = audio.unlock(); // the click lands while the suspension is still pending
    settle();
    assert.equal(await unlocking, true);
    assert.equal(context.state, 'running', 'a late suspension must not silence the match');
    assert.equal(constructed, 1, 'unlock reuses the prepared context');
    assert.equal(context.nodes.length, built, 'unlock builds no new graph nodes');
    const voices = context.started.length;
    audio.step(.89);
    assert.ok(context.started.length > voices, 'sound plays after unlock');
  } finally {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  }
});

test('a prepared but not yet unlocked context keeps the menu silent', () => withAudio(async ({audio, context, at}) => {
  assert.equal(audio.prepare(), true);
  assert.equal(context.state, 'suspended');
  assert.deepEqual(at(1, a => { a.step(); a.enemyShot(8); a.shot('rifle'); }), [], 'no voice before the entry click');
  assert.equal(await audio.unlock(), true);
  assert.ok(at(2, a => a.step(.89)).length > 0);
}));

test('a cue raised while the entry click is still resuming the context is scheduled, not dropped', async () => {
  let finish;
  class SlowResume extends ClockedAudioContext {
    resume() { return new Promise(resolve => { finish = () => { this.state = 'running'; resolve(); }; }); }
  }
  const context = new SlowResume();
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = function () { return context; };
  try {
    const audio = createAudio();
    audio.prepare();
    audio.spawn();
    assert.equal(context.started.length, 0, 'menu: no cue before the click');
    const unlocking = audio.unlock();
    await Promise.resolve();
    audio.spawn(); // pointer lock entered the match before resume() settled
    assert.ok(context.started.length > 0, 'spawn cue scheduled on the paused clock');
    finish();
    assert.equal(await unlocking, true);
    const queued = context.started.length;
    context.state = 'suspended'; // e.g. the tab was backgrounded later: no resume pending, nothing queues
    audio.spawn();
    assert.equal(context.started.length, queued);
  } finally {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  }
});

test('a graph that fails half-way is discarded and rebuilt by the next call', async () => {
  let constructed = 0;
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = function () {
    constructed++;
    const context = new ClockedAudioContext();
    if (constructed === 1) context.createBuffer = () => { throw new Error('no buffer'); };
    context.closed = false;
    context.close = async () => { context.closed = true; };
    return context;
  };
  try {
    const audio = createAudio();
    assert.equal(audio.prepare(), false);
    assert.equal(await audio.unlock(), true, 'the click rebuilds a complete graph');
    assert.equal(constructed, 2);
    audio.spawn();
  } finally {
    if (previous === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = previous;
  }
});

test('enemy shot synthesis attenuates distance, preserves pan and reports rapid-fire scheduling', () => withAudio(async ({audio, at}) => {
  assert.equal(await audio.unlock(), true);
  const near = at(1, a => a.enemyShot(8, -.8));
  const overlap = at(1.022, a => a.enemyShot(8, .8));
  const retry = at(1.024, a => a.enemyShot(8, .8));
  const right = at(1.5, a => a.enemyShot(8, .8));
  const far = at(2, a => a.enemyShot(40, .8));
  assert.ok(near[0] && right[0] && far[0], 'both distances and directions must schedule a voice');
  assert.ok(near.some(s => s.pan < 0) && right.some(s => s.pan > 0));
  const ratio = near[0].gain / far[0].gain;
  assert.ok(ratio > 1, '8 vs 40 units, lead-envelope attenuation; final relative level uses PCM');
  console.log(`enemyShot: ${near.length} normal voices; +22ms=${overlap.length} voices; +24ms=${retry.length} voices; pan ${near[0].pan.toFixed(3)}/${right[0].pan.toFixed(3)}; 8/40u gain ${ratio.toFixed(2)}x (${(20*Math.log10(ratio)).toFixed(2)} dB envelope, not PCM)`);
  console.log('NOT VERIFIED here: player walk/stop audio routing, Bot gun/footstep audio routing or audibility, physical playback. Run the isolated capture for game routing and PCM.');
}));

test('heavy 4-layer sniper shot uses high-headroom bus and remote sniper shot distinguishes weapon=sniper', () => withAudio(async ({audio, at}) => {
  assert.equal(await audio.unlock(), true);
  const rifle = at(1, a => a.shot(false));
  const sniper = at(2, a => a.shot(true));
  assert.ok(rifle.length >= 4, 'rifle shot schedules voices');
  assert.ok(sniper.length >= 14, `heavy 4-layer sniper should schedule layered crack+sub+bolt+tail voices, got ${sniper.length}`);
  assert.ok(rifle.every(v => v.busThreshold === -20), 'rifle stays on standard mix bus');
  assert.ok(sniper.every(v => v.busThreshold > -5), 'sniper uses dedicated high-headroom bus (not -20dB crushed)');
  const sniperPeak = Math.max(...sniper.map(v => v.gain));
  const riflePeak = Math.max(...rifle.map(v => v.gain));
  assert.ok(sniperPeak > riflePeak, `sniper peak gain (${sniperPeak}) should exceed rifle (${riflePeak})`);
  const sniperMaxTail = Math.max(...sniper.map(v => v.endAt - 2));
  assert.ok(sniperMaxTail >= 0.85, `sniper open-air tail should exceed 0.85s, got ${sniperMaxTail.toFixed(3)}s`);

  // Remote shot distinguishes weapon === 'sniper' (via both playRemoteShot and enemyShot).
  const remoteRifle = at(4, a => a.playRemoteShot(12, -0.6, 'rifle'));
  const remoteSniperNear = at(5, a => a.playRemoteShot(12, -0.6, 'sniper'));
  const remoteSniperFar = at(6, a => a.playRemoteShot(135, 0.7, 'sniper'));
  const remoteRifleTooFar = at(7, a => a.playRemoteShot(135, 0.7, 'rifle'));
  assert.ok(remoteSniperNear.length > remoteRifle.length, 'remote sniper has heavier layered boom + echo than rifle');
  assert.ok(remoteSniperNear.every(v => v.busThreshold > -5), 'remote sniper uses high-headroom sniper bus');
  assert.ok(remoteSniperNear[0].pan < 0 && remoteSniperFar[0].pan > 0, 'remote sniper preserves stereo pan');
  assert.ok(remoteSniperNear[0].gain > remoteSniperFar[0].gain, 'remote sniper attenuates with distance');
  assert.ok(remoteSniperFar.length > 0 && remoteRifleTooFar.length === 0, 'remote sniper carries farther (135u) than rifle (105u cutoff)');
}));

test('local light/heavy knife audio and the LAN spatial knife cue stay separate', () => withAudio(async ({audio, at}) => {
  assert.equal(await audio.unlock(), true);
  const light = at(1, a => a.slash());
  const heavy = at(2, a => a.slash(true));
  const left = at(3, a => a.remoteSlash(2, -.7));
  const right = at(4, a => a.remoteSlash(8, .7));
  assert.ok(light.length > 0 && heavy.length > light.length);
  assert.ok(left.length > 0 && right.length > 0 && left[0].pan < 0 && right[0].pan > 0);
  assert.ok(right[0].gain < left[0].gain);
  assert.deepEqual(at(5, a => a.remoteSlash(18, .7)), []);
  assert.ok(at(6, a => a.inspectKnife()).length > 0);
}));

for (const id of GATE_MAPS) test(`${id}: real nearby Bot fire and movement`, async () => {
  const {createMap, defaultSpawn} = await loadDistrict(id);
  // Build authored collision geometry without a DOM, renderer or texture painter.
  const scene = new Scene();
  const map = createMap(scene,{paintTexture:() => null,batchGeometry:false});
  const yaw = Array.from({length:16},(_,i) => i*Math.PI/8).find(yaw => Array.from({length:37},(_,i) => i*.25)
    .every(d => playerFits(map,defaultSpawn.x-d*Math.sin(yaw),0,defaultSpawn.z-d*Math.cos(yaw))));
  assert.ok(Number.isFinite(yaw),'The real-time walking fixture needs a clear 9-unit lane');
  const {x,z,exposed} = shotLane(id,map);
  const player = {id:'player',x,y:0,z,alive:true,invulnerable:true};
  assert.ok(playerFits(map,player.x,0,player.z));
  assert.equal(map.blocked(exposed,z,.32),false);
  const near = a => Math.hypot(a.x-player.x,a.z-player.z)<=18;
  const shots = [];
  let t = 0, travel = 0;
  const bots = createBots({scene,map,onShot:s => { if (near(s)) shots.push(t); }});
  try {
    bots.reset({...player,...defaultSpawn});
    Object.assign(bots.actors[0],{x:exposed,z,y:0,vx:0,vz:0,alive:true,hp:100,shield:0,shotIn:.52,think:0,deadFor:0,aim:1,yaw:Math.PI/2});
    for (let tick=1;tick<=90;tick++) {
      t = tick/60;
      const prior = bots.actors.map(({x,z,alive,deaths}) => ({x,z,alive,deaths}));
      bots.update(1/60,player);
      for (const [j,a] of bots.actors.entries()) if (a.alive && prior[j].alive && a.deaths===prior[j].deaths && near(a) && near(prior[j])) {
        travel += Math.hypot(a.x-prior[j].x,a.z-prior[j].z);
      }
    }
    assert.ok(shots.length>=2 && travel>=2.5,'AI did not exercise the fixture');
    console.log(`${id} pure-logic fixture (1.5 s): walking yaw ${yaw}, ${shots.length} nearby AI releases, first ${shots[0].toFixed(3)} s, near travel ${travel.toFixed(2)}u; no gameplay audio claimed.`);
  } finally { bots.dispose(); }
});

for (const id of GATE_MAPS) test(`${id}: nearby Bot steps during movement outside onShot`, () => withAudio(async ({audio, context}) => {
  const map = await loadLanLayout(id);
  const {defaultSpawn} = await loadDistrict(id);
  const player = {id:'player', ...defaultSpawn, y:0, alive:true, hp:100};
  const near = a => Math.hypot(a.x-player.x,a.z-player.z) <= 18;
  let updating = false, shooting = false, travel = 0, steps = 0, shots = 0;
  const pending = [];
  const bots = createBots({scene:new Scene(), map,
    onShot(s) {
      shooting = true;
      if (near(s)) {
        shots++;
        audio.enemyShot(Math.hypot(s.x-player.x,s.z-player.z));
      }
      if (s.hit && s.target === player) {
        player.hp -= s.damage;
        if (player.hp <= 0) player.alive = false;
      }
      shooting = false;
    },
    onStep(actor, speed) {
      assert.ok(updating && !shooting && actor.alive && Number.isFinite(speed) && speed > 0);
      const spatial = stepSpatial(player, actor);
      if (!spatial) return;
      const {distance,pan} = spatial;
      assert.ok(distance >= 0 && distance <= 18 && Math.abs(pan) <= 1);
      const before = context.started.length;
      audio.enemyStep(distance,pan,speed);
      if (context.started.length > before) pending.push(actor);
    },
  });
  try {
    assert.equal(await audio.unlock(), true);
    bots.reset(player);
    const [x,z,yaw,tx,tz,index] = audioSite(id,map,bots.actors);
    Object.assign(player, {x,z,yaw});
    Object.assign(bots.actors[index], {x:tx,z:tz,yaw,shield:0,shotIn:.52,think:0,aim:1});
    // Sample the first life every 80 ms as in the isolated gate. Only count
    // scheduled voices from the very actor that moved in the sampled interval.
    const sample = () => bots.actors.map(({x,z,alive,deaths}) => ({x,z,alive,deaths}));
    let prior = sample(), nextSample = .08;
    for (let tick=1; tick<=6.4*30; tick++) {
      context.currentTime = tick/30;
      updating = true;
      bots.update(1/30,player);
      updating = false;
      if (!player.alive) break;
      if ((tick+1)/30 <= nextSample) continue;
      for (const [j,a] of bots.actors.entries()) {
        const b = prior[j];
        if (!a.alive || !b.alive || a.deaths !== b.deaths || !near(a) || !near(b)) continue;
        const moved = Math.hypot(a.x-b.x,a.z-b.z);
        travel += moved;
        if (moved > .02 && pending.includes(a)) steps++;
      }
      pending.length = 0;
      prior = sample();
      nextSample += .08;
    }
    console.log(`${id} (${context.currentTime.toFixed(2)}s): ${travel.toFixed(2)}u nearby travel, ${steps} steps, ${shots} shots`);
    assert.ok(travel >= 3 && shots >= 2);
    assert.ok(steps >= 2, `expected >=2 nearby steps, got ${steps}`);
  } finally { bots.dispose(); }
}));
