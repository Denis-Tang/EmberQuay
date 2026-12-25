// Node-only movement callbacks and synthesis scheduling. PCM is checked separately.
// Run: node --test scripts/test-gameplay-audio.mjs
import { audioSite, shotLane } from './fixtures/shot-lane.mjs';
import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { MathUtils, Scene } from 'three';
import { createAudio } from '../src/audio.js';
import { createBots } from '../src/bots.js';
import { advanceFootstep, impactSpatial, shotSpatial, stepSpatial, stepSurface } from '../src/footsteps.js';
import { bindMenuAudio } from '../src/action-audio.js';
import { loadDistrict } from '../src/districts.js';
import { loadLanLayout } from '../src/lan-layout.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { JUMP_SPEED, playerFits, stepPlayer } from '../src/player-collision.js';
import { collisionWorld } from '../src/world-kit.js';

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const movement = new Script(['move', 'localStep', 'enemyStep', 'botShot']
  .map(name => main.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'))[0]).join('\n'));

class ClockedAudioContext {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  nodes = [];
  started = [];
  destination = this.node('destination');

  async resume() { this.state = 'running'; }
  node(kind) {
    const node = {
      kind, events: {}, next: null, outgoing: new Set(), disconnected: false,
      connect(next) { this.next = next; this.outgoing.add(next); return next; },
      disconnect() { this.disconnected = true; this.outgoing.clear(); },
    };
    for (const key of ['gain', 'frequency', 'Q', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release', 'delayTime']) {
      const events = node.events[key] = [];
      const param = node[key] = {value: 0};
      for (const method of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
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
  createDelay() { return this.node('delay'); }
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

test('solo collision, jump and landing: one contact, no footsteps against a wall or in the air', () => {
  const calls = [], held = new Set(['forward']);
  const game = {
    player:{x:0,y:0,z:0,yaw:0,alive:true,crouch:0}, held:key => held.has(key),
    map:{blocks:[],groundSurface:'snow',bounds:{minX:-5,maxX:5,minZ:-4,maxZ:4}},
    weapon:'rifle', sprint:false, aim:false, grounded:true, jumpTap:false, parity:false,
    moveX:0, moveZ:0, dy:0, stepDist:0, stepPlayer, JUMP_SPEED, damp:MathUtils.damp,
    advanceFootstep, stepSurface, audio:{step:(...args)=>calls.push(args)},
  };
  movement.runInNewContext(game);
  for (let frame=0; frame<60; frame++) game.move(1/60,0);
  assert.equal(calls.length,2);
  assert.ok(calls.every(([pace,surface]) => pace === .89 && surface === 'snow'));
  for (let frame=0; frame<60; frame++) game.move(1/60,0);
  assert.equal(calls.length,2);
  held.clear();
  game.jumpTap=true;
  for (let frame=0; frame<60; frame++) game.move(1/60,0);
  assert.deepEqual(calls.slice(2).map(c=>c[2]),['jump','land']);
  assert.equal(game.stepDist,0);
});

test('occlusion, rear colour and firing direction are separate from the ear position', () => {
  const listener={x:0,y:0,z:0,yaw:0}, front={x:0,y:0,z:-5}, back={...front,z:5};
  const map=collisionWorld([{minX:-1,maxX:1,minZ:-3,maxZ:-2,bottom:0,top:3}],{});
  assert.deepEqual(stepSpatial(listener,front,map),{distance:5,pan:0,rear:0,occluded:true});
  assert.deepEqual(stepSpatial(listener,back,map),{distance:5,pan:0,rear:1,occluded:false});
  const muzzle={...front,y:1.55};
  for(const [to,toward] of [[listener,1],[{x:4,z:-5},0],[{x:0,z:-10},-1]]) {
    const path=shotSpatial(listener,muzzle,to,map);
    assert.equal(path.toward,toward);
    assert.equal(path.pan,0);
    assert.equal(path.occluded,true);
  }
});

test('a foot overhanging the edge still sounds like the supporting barrel', () => {
  const map = {groundSurface:'wet', blocks:[{minX:0,maxX:1,minZ:0,maxZ:1,top:.76,surface:'wood'}]};
  assert.equal(stepSurface(map,{x:1.2,z:.5,y:.76}),'wood');
  assert.equal(stepSurface(map,{x:1.35,z:.5,y:0}),'wet');
});

test('near misses require an unobstructed finite trajectory passing the ear', () => {
  const listener={x:0,y:0,z:0,yaw:0};
  const wall=collisionWorld([{minX:-1,maxX:1,minZ:-3,maxZ:-2,bottom:0,top:3}],{});
  const shot=(x,z,map,y=1.6)=>shotSpatial(listener,{x,y,z:-8},{x,y,z},map).flyby;
  assert.ok(shot(-.5,4).pan<0 && shot(.5,4).pan>0);
  assert.ok(shot(.1,4).gain>shot(1,4).gain);
  // Server rewind can put the confirmed victim behind their current rendered ear.
  assert.equal(shotSpatial(listener,{x:0,y:1.6,z:-8},{x:0,y:1.6,z:1},null,true).flyby,undefined);
  for (const path of [shot(.1,-2),shot(.1,0),shot(0,4,wall),shot(2,4),shot(0,4,null,3.2)])
    assert.equal(path,undefined);
});

test('confirmed impacts use the struck face, ground and ear distance, with a separate knife scrape', () => withAudio(async ({audio,at})=>{
  assert.ok(await audio.unlock());
  const listener={x:0,y:0,z:0,yaw:0};
  const blocks=[{minX:1,maxX:2,minZ:-3,maxZ:3,top:2,bottom:0,surface:'wood'}];
  const map={blocks,groundSurface:'wet',...collisionWorld(blocks,{})};
  const point=(x,y)=>impactSpatial(listener,{x,y,z:0},map);
  assert.equal(point(1,1).surface,'wood');
  assert.equal(point(2,1).occluded,true);
  assert.equal(point(-2,0).surface,'wet');
  assert.equal(point(0,16),null);
  assert.equal(point(14.1,1),null);
  assert.deepEqual(at(0,a=>a.impact(null)),[]);
  const bullet=at(.1,a=>a.impact(point(1,1)));
  assert.deepEqual(at(.11,a=>a.impact(point(1,1))),[]);
  assert.ok(at(.3,a=>a.impact(point(1,1),'knife')).length>bullet.length);
  for(const [i,surface] of ['stone','metal','wood','snow','grit','wet'].entries()) {
    const voices=at(i+1,a=>a.impact({...point(-2,0),surface}));
    assert.ok(voices.length && voices.every(v=>v.pan<0&&v.endAt-v.onset<.17));
  }
}));

test('pending brass, reload and ambience stop on exit, resuming midway skips earlier reload beats', () => withAudio(async ({audio,context,at})=>{
  assert.ok(await audio.unlock());
  const hard=at(1,a=>a.casing('stone',1.626,false));
  assert.ok(hard.length>1&&hard.every(v=>v.onset>1.65&&v.pan>0));
  assert.deepEqual(at(1.15,a=>a.casing('stone',1.626,false)),[]);
  const soft=at(1.23,a=>a.casing('snow',1.026,true));
  assert.ok(soft.length<hard.length&&soft[0].onset-1.23<hard[0].onset-1);
  at(1.24,a=>{a.reload(2); a.ambience('harbor');});
  at(1.28,a=>a.stopActions());
  assert.ok(context.started.every(({node})=>node.endAt<=1.28));
  const resumed=at(2,a=>a.reload(1.2,.5));
  assert.equal(resumed.length,4);
  assert.ok(resumed.every(v=>v.onset>=2.19&&v.onset<2.4));
  audio.stopReload();
  assert.ok(context.started.every(({node})=>node.endAt<=2));
}));

test('round cues follow distinct transitions and never replay a muted clock warning', () => withAudio(async ({audio,at})=>{
  assert.ok(await audio.unlock());
  const hud=(t,left,own,other,aim=false)=>at(t,a=>a.progress('harbor',left,
    [{isPlayer:true,kills:own},{kills:other}],'sniper',aim,true));
  assert.ok(at(1,a=>a.startRound('harbor')).length);
  assert.deepEqual(hud(1,30,0,0),[]);
  assert.ok(hud(2,29,1,0).length);
  assert.deepEqual(hud(3,28,1,1),[]);
  assert.ok(hud(4,27,1,2).length);
  assert.deepEqual(hud(4.1,27,1,2),[]);
  assert.ok(hud(4.2,27,1,2,true).length);
  assert.deepEqual(hud(4.3,27,1,2,true),[]);
  assert.ok(hud(4.4,27,1,2,false).length);
  assert.ok(hud(5,10,1,2).length);
  assert.deepEqual(hud(6,9,1,2),[]);
  audio.setVolume(0);
  assert.deepEqual(at(7,a=>{a.startRound('cyber'); a.ui(); a.death(); a.inspectGun('rifle');}),[]);
  assert.deepEqual(hud(8,11,0,0),[]);
  assert.deepEqual(hud(9,10,1,0),[]);
  audio.setVolume(.65);
  assert.deepEqual(hud(10,9,1,0),[]);
  for(const [i,id] of GATE_MAPS.entries()) {
    const time=12+20*i;
    assert.ok(at(time,a=>a.startRound(id)).length);
    assert.deepEqual(hud(time,40,0,0),[]);
    assert.ok(hud(time+18,22,0,0).length);
    assert.deepEqual(hud(time+18.1,22,0,0),[]);
  }
}));

test('menu sounds need a trusted, enabled control and a successful unlock',async ()=>{
  const events={}, played=[];
  let ok=true;
  bindMenuAudio({addEventListener:(k,fn)=>events[k]=fn},{unlock:async()=>ok,ui:k=>played.push(k)});
  const click=(id,isTrusted=true,disabled=false,action=false)=>events.click({isTrusted,
    target:{closest:()=>({dataset:{testid:id},disabled,hasAttribute:()=>action})}});
  click('apply',false); click('settings',true,true); click('fire',true,false,true); click('start');
  click('settings'); click('settings-close'); click('apply');
  events.change({isTrusted:true,target:{matches:()=>true}});
  ok=false;
  click('save');
  await Promise.resolve();
  assert.deepEqual(played,['select','close','confirm','select']);
});

test('same-frame sources survive in both ears and duplicates do not affect gameplay randomness', () => withAudio(async ({audio,at}) => {
  const original = Math.random;
  Math.random = () => assert.fail('audio consumed a gameplay draw');
  try {
    assert.ok(await audio.unlock());
    const play = (id,pan) => at(1, a => {
      a.enemyStep(4,pan,5.35,{id});
      a.enemyShot(5,pan,'rifle',{id});
    });
    const left=play('bot-1',-1), right=play('peer',1);
    assert.ok(left.length && left.every(v=>v.pan<0));
    assert.equal(right.length,left.length);
    assert.ok(right.every(v=>v.pan>0));
    assert.deepEqual(play('bot-1',-1),[]);
    assert.ok(at(1,a=>{a.step(); a.shot();}).length);
    assert.ok(at(1,a=>a.shot('pistol',true)).length);
    assert.ok(at(1.03,a=>a.enemyShot(5,1,'sniper',{id:'peer'})).length);
    assert.ok(at(1.03,a=>a.enemyShot(5,-1,'pistol',{id:'bot-1'})).length);
  } finally { Math.random=original; }
}));

test('auto-fire can reach the empty latch on the next round without blocking the next live shot', () => withAudio(async ({audio,at})=>{
  assert.ok(await audio.unlock());
  assert.ok(at(1,a=>a.shot()).length);
  assert.ok(at(1+60/680,a=>a.empty()).length);
  assert.deepEqual(at(1.10,a=>a.empty()),[]);
  assert.ok(at(1.12,a=>a.shot()).length);
}));

test('footstep direction follows listener yaw, stays finite and cuts off beyond 18 units', () => {
  const listener = {x:0,y:0,z:0,yaw:0};
  assert.deepEqual(stepSpatial(listener,listener), {distance:0,pan:0,rear:0,occluded:false});
  assert.deepEqual(stepSpatial(listener,{x:-18,y:0,z:0}), {distance:18,pan:-1,rear:0,occluded:false});
  assert.equal(stepSpatial(listener,{x:18.01,y:0,z:0}), null);
  assert.equal(stepSpatial({...listener,yaw:Math.PI/2},{x:0,y:0,z:-3}).pan, 1);
  for (let yaw=-4; yaw<=4; yaw+=.1) {
    const {distance,pan} = stepSpatial({...listener,yaw},{x:3,y:0,z:4});
    assert.equal(distance,5);
    assert.ok(Math.abs(pan) <= 1);
  }
});

test('enemy steps attenuate, pan and have a per-actor cooldown independent of local steps and shots', () => withAudio(async ({audio, at}) => {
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

test('enemy steps and landings are not compressed by gunfire or local movement', () => withAudio(async ({audio, context, at}) => {
  assert.ok(await audio.unlock());
  function channels(t, play) {
    const start = context.started.length;
    assert.ok(at(t,play).length);
    return new Set(context.started.slice(start).map(({node}) => {
      while (node.kind !== 'compressor') node = node.next;
      return node;
    }));
  }
  const ordinary = channels(1,a=>{ a.shot(); a.step(); });
  const feet = channels(1,a=>{ a.enemyStep(5,.6,4,{id:1}); a.enemyStep(5,-.6,4,{id:2,contact:'land'}); });
  assert.equal(ordinary.size,1);
  assert.equal(feet.size,1);
  const [gun] = ordinary, [foot] = feet;
  assert.notEqual(foot,gun);
  assert.equal(foot.next,gun.next,'common limiter and master volume');
}));

// [listener, behind a solid building, open at the same distance], all at ground level.
const footOcclusionSites = {
  arcade: [[-5,10.5], [-15,10.5], [5,10.5]],
  cyber: [[9.5,-13.65], [17,-13.65], [2,-13.65]],
  harbor: [[-13.6,-14.8], [-22,-14.8], [-13.6,-6.4]],
  ridge: [[16,-8.8], [7.2,-8.8], [24.8,-8.8]],
  ruins: [[12.8,5.6], [12.8,14.4], [4,5.6]],
  garden: [[-12.2,8.2], [-12.2,15], [-19,8.2]],
  vespera: [[-24,-16], [-14,-16], [-24,-6]],
};

for (const id of GATE_MAPS) test(`${id}: a solid building blocks enemy steps and landings without ducking`, t => withAudio(async ({audio, context, at}) => {
  const map = await loadLanLayout(id);
  assert.ok(footOcclusionSites[id], 'record an occlusion fixture for every district');
  const [player, covered, exposed] = footOcclusionSites[id].map(([x,z],i) => {
    assert.ok(playerFits(map,x,0,z), `cannot stand at (${x}, ${z})`);
    return {x,y:0,z,yaw:0,id:i ? 'opponent' : 'player',alive:true};
  });
  const open = stepSpatial(player,exposed,map), sealed = stepSpatial(player,covered,map);
  assert.equal(open?.occluded,false);
  assert.equal(sealed?.occluded,true);
  assert.ok(Math.abs(open.distance-sealed.distance)<.001);
  const game = {player, audio, map, stepSpatial, stepSurface, mode:'playing', lanSelf:null};
  movement.runInNewContext(game);
  assert.ok(await audio.unlock());
  const callback = t.mock.method(audio, 'enemyStep');
  for (const [i,contact] of [undefined,'land'].entries()) {
    const label = contact ?? 'step';
    assert.ok(at(1+i*2, () => game.enemyStep(exposed,5.35,contact)).length, `open ${label} should schedule`);
    assert.equal(callback.mock.calls.at(-1).arguments[3].contact,contact);
    const calls = callback.mock.callCount();
    const nodes = context.nodes.slice();
    const gains = () => nodes.map(n => [n.gain.value,n.events.gain.length]);
    const before = gains();
    const time = 2+i*2;
    assert.equal(at(time, () => game.enemyStep(covered,5.35,contact)).length,0, `sealed ${label} must not schedule`);
    assert.equal(callback.mock.callCount(),calls, `main must skip the sealed ${label}`);
    assert.deepEqual(sealed.routes,[], 'blocked sound must not return via a reflection');
    // The audio boundary must also reject a sealed path if a caller passes one through.
    assert.deepEqual(at(time, a => a.enemyStep(sealed.distance,sealed.pan,5.35,{...sealed,id:covered.id,contact})), []);
    assert.deepEqual(gains(),before, `sealed ${label} must not duck the mix`);
  }
}));

test('a wall edge admits a weaker delayed step; layers accumulate without reflected leaks', () => withAudio(async ({audio, context, at}) => {
  const listener = {x:0,y:0,z:0,yaw:0,alive:true}, actor = {x:0,y:0,z:-8,id:'opponent'};
  const block = (minX,maxX,minZ,maxZ) => ({minX,maxX,minZ,maxZ,bottom:0,top:6});
  const world = (...blocks) => ({blocks,...collisionWorld(blocks,{})});
  const path = (...blocks) => stepSpatial(listener,actor,world(...blocks));
  // Alone, this wall has no reflecting face shared by both endpoints.
  const corner = block(-8,.55,-4.5,-4), edge = path(corner);
  const bend = edge.routes?.find(r => r.delay>0 && r.gain>0 && r.gain<1);
  assert.ok(edge.occluded && bend && edge.routes.some(r => r.delay===0 && r.gain>0));
  const game = {player:listener, audio, map:world(), stepSpatial, stepSurface, mode:'playing', lanSelf:null};
  movement.runInNewContext(game);
  assert.ok(await audio.unlock());
  const open = at(1, () => game.enemyStep(actor,5.35));
  game.map = world(corner);
  const routed = at(2, () => game.enemyStep(actor,5.35));
  assert.ok(open.length>0);
  assert.equal(routed.length,open.length, 'several routes share one set of footfall sources');
  assert.ok(context.nodes.some(n => n.kind==='delay' && n.delayTime.value===bend.delay));

  const near = depth => block(-2,2,-3.95,-3.95+depth);
  const far = depth => block(-2,2,-4.05-depth,-4.05);
  const reflector = block(5.5,6,-9,1);
  const one = path(near(1)), two = path(near(1),far(1),reflector);
  const gain = p => p.routes?.find(r => r.delay===0)?.gain ?? 0;
  assert.ok(gain(two)>0 && gain(two)<gain(one) && gain(one)<1);
  // Thickening both layers closes transmission without obstructing the side bounce.
  assert.ok(two.routes.some(r => r.delay>0 && r.gain>0), 'the thin layers still admit a reflection');
  const sealed = path(near(2.4),far(2.4),reflector);
  assert.ok(sealed.occluded);
  assert.deepEqual(sealed.routes,[], 'no reflected route through sealed layers');
  const split = [block(-8,0,-6,-2),block(0,8,-6,-2)];
  assert.deepEqual(path(...split).routes,[], 'a shared face is not an opening');
  const muzzle = {...actor,y:1.626};
  for (const weapon of ['rifle','sniper','pistol']) {
    const shot = shotSpatial(listener,muzzle,{...muzzle,x:1},world(...split),false,weapon);
    assert.deepEqual(shot.routes,[]);
    assert.deepEqual(at(3,a => a.enemyShot(shot.distance,shot.pan,weapon,{...shot,id:weapon})),[]);
  }
}));

test('slow close steps stay ahead of running steps farther away, including before decode', () => withAudio(async ({audio, at}) => {
  assert.ok(await audio.unlock());
  let t = 0;
  const gain = (d, speed, pan) => at(++t, a => a.enemyStep(d, pan, speed))[0].gain;
  for (const pan of [0, -.8, .8]) {
    for (const [near, far, minDb] of [[2,5,1.25], [3,9,5.25], [9,16,4.75]]) {
      const delta = 20*Math.log10(gain(near,1.5,pan)/gain(far,7.05,pan));
      assert.ok(delta >= minDb, `${near}→${far} m: ${delta.toFixed(2)} dB before mixing`);
    }
  }
  let prev = gain(0,5.35,0);
  for (let i=1; i<=180; i++) {
    const next = gain(i/10,5.35,0);
    const drop = 20*Math.log10(prev/next);
    assert.ok(drop > 0 && drop <= .15, `unexpected drop ${drop} dB at ${i/10} m`);
    prev = next;
  }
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

test('late or invalid bank uses synthesis, then the decoded bank replaces it without a missing contact', async t => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ok:true, arrayBuffer:async () => pending}));
  await withAudio(async ({audio,context,at}) => {
    context.decodeAudioData = async () => ({numberOfChannels:1, duration:1});
    assert.ok(await audio.unlock());
    assert.ok(at(0,a=>a.step()).length);
    resolve();
    assert.equal(await audio.samplesReady(),false);
    assert.ok(at(1,a=>a.enemyStep(5,1,5.35)).length);
    assert.ok(at(2,a=>a.shot()).length);
    assert.ok(at(3,a=>a.shot('sniper')).length);
  });
  await withAudio(async ({audio,context,at}) => {
    const bank = {numberOfChannels:1, duration:7.2};
    const weapons = {numberOfChannels:1,duration:1.6};
    const reports = {numberOfChannels:2,duration:4.8};
    fetch.mock.mockImplementation(async url=>({ok:true,arrayBuffer:async()=>url}));
    context.decodeAudioData = async url => url.includes('reports')?reports:url.includes('weapons')?weapons:bank;
    assert.ok(await audio.unlock());
    assert.ok(await audio.samplesReady());
    assert.equal(fetch.mock.callCount(),6);
    for (let i=0; i<6; i++) at(i+1,a=>a.step(.89,'wood'));
    const takes = context.started.filter(s=>s.node.buffer===bank).map(s=>Math.round(s.offset/.2));
    assert.deepEqual(takes.sort((a,b)=>a-b),[12,13,14,15,16,17]);
    // Exactly one stereo source per local shot, no repeated adjacent takes.
    for (let i=0; i<6; i++) {
      const [voice,...extra] = at(7+i*LAN_WEAPONS.rifle.cadence,a=>a.shot());
      assert.ok(voice.busThreshold===-20 && !extra.length);
      assert.ok(Math.abs(voice.endAt-voice.onset-.758)<1e-6);
    }
    for (let i=0; i<2; i++) {
      const [voice,...extra] = at(8+i,a=>a.shot('sniper'));
      assert.ok(voice.busThreshold>-5 && !extra.length);
      assert.ok(Math.abs(voice.endAt-voice.onset-.908)<1e-6);
    }
    at(10,a=>a.enemyShot(5,.7)); at(11,a=>a.enemyShot(5,.7,'sniper')); at(12,a=>a.reload());
    const shots=context.started.filter(s=>s.node.buffer===reports);
    const close=shots.map(s=>s.offset);
    assert.equal(close.length,8);
    // Only overlapping rifle tails are shortened. Cancellation must not
    // leave a nonzero gain when the buffer reaches the next take.
    shots.forEach(({node,t},i)=>{
      const events=node.next.events.gain;
      const fade=events.at(-1);
      assert.equal(fade.method,'linearRampToValueAtTime');
      assert.equal(fade.args[0],0);
      assert.equal(events.some(e=>e.method==='cancelScheduledValues'),i<5);
      if (i<5) assert.ok(fade.args[1]>shots[i+1].t && fade.args[1]<t+.75);
      else assert.ok(Math.abs(fade.args[1]-t-(i===5?.75:.9))<1e-6);
    });
    assert.ok(close.slice(0,6).every((t,i)=>[0,.75,1.5,2.25].includes(t) && t!==close[i-1]));
    assert.deepEqual(close.slice(6).sort(),[3,3.9]);
    const contacts=context.started.filter(s=>s.node.buffer===weapons).map(s=>s.offset);
    assert.ok(contacts[0]<.4 && contacts[1]>=.4 && contacts[1]<.8);
    assert.ok(contacts.slice(2).length===5&&contacts.slice(2).every(v=>v>=.8&&v<=1.5));
  });
});

test('decoded distance colour reaches the boot band without turning far steps into walls', t => withAudio(async ({audio, context, at}) => {
  context.sampleRate = 48000;
  t.mock.method(globalThis, 'fetch', async url => ({ok:true, arrayBuffer:async()=>url}));
  const bank = {numberOfChannels:1, duration:7.2};
  context.decodeAudioData = async url => url.includes('reports') ? {numberOfChannels:2,duration:4.8}
    : url.includes('weapons') ? {numberOfChannels:1,duration:1.6} : bank;
  assert.ok(await audio.unlock());
  assert.ok(await audio.samplesReady());
  let time = 0;
  function cutoff(d, occluded=false) {
    at(++time, a => a.enemyStep(d,0,5.35,{occluded}));
    const source = context.started.at(-2).node;
    assert.equal(source.buffer, bank);
    assert.equal(source.next.type, 'lowpass');
    return source.next.frequency.value;
  }
  const near=cutoff(3), mid=cutoff(9), far=cutoff(16), wall=cutoff(3,true);
  assert.ok(near>6000 && mid<5500 && mid>far && far<3200 && far>wall && wall<2200);
}));

test('a missing weapons file cannot delay the first decoded footfall',async t=>{
  let fail;
  const remote=new Promise(resolve=>{fail=resolve;});
  t.mock.method(globalThis,'fetch',async url=>url.includes('weapons')?remote:{ok:true,arrayBuffer:async()=>null});
  await withAudio(async ({audio,context,at})=>{
    context.sampleRate=24000;
    const bank={numberOfChannels:1,duration:7.2};
    context.decodeAudioData=async()=>bank;
    assert.ok(await audio.unlock());
    await new Promise(resolve=>setImmediate(resolve));
    at(1,a=>a.step());
    assert.equal(context.started[0].node.buffer,bank);
    fail({ok:false});
    assert.equal(await audio.samplesReady(),false);
    assert.ok(at(2,a=>a.shot()).length);
  });
});

test('armory preview actions use the match audio, with one report per shot and a cancellable reload',()=>{
  const source=readFileSync(new URL('../src/armory.js',import.meta.url),'utf8');
  const calls=[], noop=()=>{};
  const audio=new Proxy({},{get:(_,id)=>(...args)=>calls.push([id,...args])});
  const vm={fire:noop,inspect:()=>true,draw:noop,slash:noop,heavySlash:noop};
  const pistolVM={...vm,stepShot:noop};
  const state={category:'rifle',reloadDuration:1.65};
  const game={state,audio,scopeOverlay:null,pulseActionButton:noop,syncActionButtonStates:noop,
    guns:{rifle:vm,sniper:vm,pistol:pistolVM},pistolVM,knifeVM:vm,LAN_WEAPONS,shotSpeed:1};
  new Script(source.slice(source.indexOf('  function stopReload('),source.indexOf('  function renderActionBar('))).runInNewContext(game);
  game.triggerAction('fire');
  assert.equal(state.fireCooldown,.115);
  game.triggerAction('reload');
  game.triggerAction('inspect');
  assert.equal(state.reloading,false);
  Object.assign(state,{category:'sniper',scopeAmmo:1,scopePreview:true});
  game.triggerAction('fire');
  assert.equal(state.fireCooldown,.94);
  assert.equal(state.reloading,true);
  Object.assign(state,{category:'pistol',scopePreview:false,reloading:false});
  for(const id of ['fire','reload','fire','inspect']) game.triggerAction(id);
  assert.equal(state.reloading,false);
  state.category='knife';
  for(const id of ['draw','inspect','slash','heavy']) game.triggerAction(id);
  assert.deepEqual(calls,[['shot',false],['casing','stone',1.6,false],['reload',1.65],['stopReload'],
    ['inspectGun','rifle'],['shot',true],['casing','stone',1.6,true],['reload',1.65],
    ['shot','pistol'],['casing','stone',1.6,false],['reload',LAN_WEAPONS.pistol.reload],['stopReload'],['inspectGun','pistol'],
    ['equip','knife'],['inspectKnife'],['slash'],['slash',true]]);
});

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

  const remoteRifle = at(4, a => a.enemyShot(12, -0.6, 'rifle'));
  const remoteSniperNear = at(5, a => a.enemyShot(12, -0.6, 'sniper'));
  const remoteSniperFar = at(6, a => a.enemyShot(135, 0.7, 'sniper'));
  const remoteRifleTooFar = at(7, a => a.enemyShot(135, 0.7, 'rifle'));
  assert.ok(remoteSniperNear.length > remoteRifle.length, 'remote sniper has heavier layered boom + echo than rifle');
  assert.ok(remoteSniperNear.every(v => v.busThreshold > -5), 'remote sniper uses high-headroom sniper bus');
  assert.ok(remoteSniperNear[0].pan < 0 && remoteSniperFar[0].pan > 0, 'remote sniper preserves stereo pan');
  assert.ok(remoteSniperNear[0].gain > remoteSniperFar[0].gain, 'remote sniper attenuates with distance');
  assert.ok(remoteSniperFar.length > 0 && remoteRifleTooFar.length === 0);
  assert.ok(at(8,a=>a.enemyShot(60.99,0)).length);
  assert.deepEqual(at(9,a=>a.enemyShot(61,0)),[]);
  assert.deepEqual(at(10,a=>a.enemyShot(165,0,'sniper')),[]);
}));

test('pistol reports are short and dry, with distance, pan and independent footstep scheduling', () => withAudio(async ({audio, at}) => {
  assert.equal(await audio.unlock(), true);
  const rifle = at(1, a => a.shot('rifle'));
  const pistol = at(2, a => a.shot('pistol'));
  assert.equal(pistol.length, 3);
  assert.ok(pistol.every(v => v.busThreshold === -20 && v.endAt - 2 < .060));
  assert.ok(Math.max(...pistol.map(v => v.gain)) < Math.max(...rifle.map(v => v.gain)));
  assert.deepEqual(at(2, a => a.shot('pistol')), []);
  assert.equal(at(2, a => a.shot('pistol', true)).length, pistol.length, 'distinct shots can share a clock');
  assert.ok(at(2, a => a.step(1)).length > 0);

  const near = at(3, a => a.enemyShot(4, -.8, 'pistol', {id:'a'}));
  const steps = at(3, a => a.enemyStep(4, -.8, 5.35, {id:'a'}));
  assert.deepEqual(at(3, a => a.enemyShot(4, -.8, 'pistol', {id:'a'})), []);
  const blocked = at(3, a => a.enemyShot(4, -.8, 'pistol', {id:'b', occluded:true, rear:1}));
  const far = at(4, a => a.enemyShot(30, .8, 'pistol', {id:'a'}));
  assert.equal(near.length, pistol.length);
  assert.ok(steps.every(v => v.pan < 0) && steps.length > 0);
  assert.equal(blocked.length, near.length);
  assert.ok(blocked[0].gain < near[0].gain);
  assert.equal(far.length, near.length);
  assert.ok(near.every((v, i) => v.pan < 0 && v.endAt - 3 < .060 && v.gain > far[i].gain && far[i].pan > 0));
  assert.deepEqual(at(5, a => a.enemyShot(61, 0, 'pistol', {id:'a'})), []);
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
  const game = {player, audio, map, impactSpatial, shotSpatial, stepSpatial, stepSurface, mode:'playing', lanSelf:null,
    camera:{position:{y:1.6}}, RESPAWN_SECONDS:2, inputsOff(){}, view(){}, onKill(){}, syncHud(){},
    seq:0, fx:{tracer(){}}, ui:{hurt(){}}, clamp:MathUtils.clamp, aimWobble:0, modeHost:null};
  movement.runInNewContext(game);
  const near = a => Math.hypot(a.x-player.x,a.z-player.z) <= 18;
  let updating = false, shooting = false, travel = 0, steps = 0, shots = 0;
  const pending = [];
  const bots = createBots({scene:new Scene(), map,
    onShot(s) {
      shooting = true;
      const before = context.started.length;
      game.botShot(s);
      if (near(s) && context.started.length > before) shots++;
      shooting = false;
    },
    onStep(actor, speed) {
      assert.ok(updating && !shooting && actor.alive && Number.isFinite(speed) && speed > 0);
      const spatial = stepSpatial(player, actor);
      if (!spatial) return;
      const {distance,pan} = spatial;
      assert.ok(distance >= 0 && distance <= 18 && Math.abs(pan) <= 1);
      const before = context.started.length;
      game.enemyStep(actor,speed);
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

test('routed spatialOutput subgraphs disconnect every temporary AudioNode after voices finish', (t) => withAudio(async ({audio, context}) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(await audio.unlock(), true);
  const baselineNodes = new Set(context.nodes);

  // Zero-delay single route (enemyStep) and delayed multi-route (enemyShot rifle + sniper + pistol).
  context.currentTime = 1;
  audio.enemyStep(6, -0.4, 5.35, { id: 'b1', routes: [{ gain: 0.7, cutoff: 4200, delay: 0, pan: -0.4 }] });
  context.currentTime = 2;
  audio.enemyShot(10, 0.5, 'rifle', { id: 'b2', routes: [
    { gain: 0.8, cutoff: 6500, delay: 0, pan: 0.5 },
    { gain: 0.25, cutoff: 1450, delay: 0.025, pan: -0.3 },
  ] });
  context.currentTime = 3;
  audio.enemyShot(15, 0.2, 'sniper', { id: 'b3', routes: [{ gain: 0.6, cutoff: 3200, delay: 0.015, pan: 0.2 }] });
  context.currentTime = 4;
  audio.enemyShot(8, -0.2, 'pistol', { id: 'b4', routes: [{ gain: 0.9, cutoff: 20000, delay: 0, pan: -0.2 }] });

  const created = context.nodes.filter(n => !baselineNodes.has(n));
  assert.ok(created.length > 20, 'routed cues must create temporary voice and spatial nodes');
  assert.ok(created.some(n => n.kind === 'delay'), 'multi-path routes include delay nodes');

  // Fire onended for every scheduled source and advance timers past max delay tail.
  for (const { node } of context.started) node.onended?.();
  t.mock.timers.tick(200);

  const lingering = created.filter(n => !n.disconnected);
  assert.equal(lingering.length, 0, `expected all temporary voice & spatial nodes disconnected, got ${lingering.map(n => n.kind).join(', ')}`);
}));
