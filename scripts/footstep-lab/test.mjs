import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acoustics, chord, distance, loadBank, loadGuns, position, presets, renderStep, renderFire, scene, tick, valid, wall, RATE } from './model.mjs';
import { LAN_WEAPONS } from '../../src/lan-movement.js';

const bank=loadBank(readFileSync(new URL('../../public/audio/footfalls.wav',import.meta.url)));
const guns=loadGuns(readFileSync(new URL('../../public/audio/weapons.wav',import.meta.url)));
const energy=ch=>ch.reduce((sum,x)=>sum+x*x,0);
const rms=pcm=>10*Math.log10((energy(pcm[0])+energy(pcm[1]))/(2*pcm[0].length));
const at=(s,f)=>acoustics(s,position(s,distance(s.a,s.b)*f));

test('all routes valid, reversible, finite; one bot per scene',()=>{
  for(const [i] of presets.entries()){
    const s=scene(i),length=distance(s.a,s.b);
    assert.ok(valid(s));
    assert.deepEqual(position(s,length),s.b);
    assert.deepEqual(position(s,2*length),s.a);
    for(let j=0;j<=100;j++){
      const path=at(s,j/100);
      assert(path.paths.length<=4);
      if(i===4)assert.equal(path.paths.length,0);
      for(const p of path.paths){assert(p.gain>0&&p.gain<=1);assert(Math.abs(p.pan)<=1);assert(p.delay>=0&&p.delay<.04);}
    }
  }
});

test('open, thin, thick and building use the same 9 m positions across 36 clips',()=>{
  const paths=[1,2,3,4].map(i=>at(scene(i),.5));
  assert.deepEqual(paths.map(p=>Math.round(100*p.depth)),[0,44,160,540]);
  const min=[Infinity,Infinity];
  for(const clip of bank){
    const pcm=paths.map(p=>renderStep(clip,p.paths,5.35));
    assert.equal(pcm.pop(),null,'sealed building must not allocate a sound');
    const levels=pcm.map(rms);
    for(let i=0;i<2;i++)min[i]=Math.min(min[i],levels[i]-levels[i+1]);
  }
  console.log('Minimum adjacent drops in dB',min);
  assert(min[0]>3&&min[1]>5);
  const s=scene(4);
  assert(acoustics(s,position(s,7),true).paths.length>0);
  s.listener.z=2;
  assert(at(s,.5).paths.length>0);
});

test('moving past fixed cover exposes an edge, changes ears, and the near/far lane crosses 18 m',()=>{
  const s=scene(0);
  const seen=new Set(Array.from({length:101},(_,j)=>at(s,j/100).status));
  assert.deepEqual(seen,new Set(['无遮挡','部分遮挡','墙角绕行','厚遮挡']));
  const grazing=at(s,.22);
  assert(grazing.depth<.02&&grazing.paths[0].cutoff>3000);
  for(const [f,sign] of [[0,-1],[1,1]]){
    const [l,r]=renderStep(bank[0],at(s,f).paths,5.35);
    assert(sign*10*Math.log10(energy(r)/energy(l))>6);
  }
  s.listener.yaw=Math.PI;
  assert(at(s,0).paths[0].pan>0);
  const near=scene(5);
  assert.equal(at(near,0).paths.length,0);
  assert(at(near,1).paths.length>0);
});

test('editing protects patrol and listener, sums non-overlapping walls and supports rotation',()=>{
  const s=scene(1);
  for(const z of [5,14])assert(!valid({...s,walls:[wall('thin',15,z)]}));
  const w=wall('thick',15,9.5);s.walls.push(w);
  assert(valid(s)); assert(!valid({...s,walls:[w,w]}));
  [w.w,w.h]=[w.h,w.w];assert(valid(s));
  assert(Math.abs(chord(s.listener,position(s,7),w)-5)<.001);
  assert(Math.abs(at(scene(6),.5).depth-3.2)<.001);
});

test('no clipping, and the echo switch never revives a silent source',()=>{
  let peak=0;
  for(const [i] of presets.entries()){
    const s=scene(i);
    for(let j=0;j<45;j++){
      const bot=position(s,j*1.61), p=acoustics(s,bot);
      assert.equal(!p.paths.length,!acoustics(s,bot,false,false).paths.length);
      const pcm=renderStep(bank[j%36],p.paths,7.05);
      if(pcm)for(const ch of pcm)for(const x of ch)peak=Math.max(peak,Math.abs(x));
    }
  }
  assert(peak>.1&&peak<.85);console.log('Maximum isolated step peak (dBFS)',20*Math.log10(peak));
  const s=scene(2), bot=position(s,7);
  assert(acoustics(s,bot).paths.length>acoustics(s,bot,false,false).paths.length);
});

test('all six reports lose level and top end through walls; sealed routes are silent',()=>{
  const onset=pcm=>pcm.map(ch=>ch.slice(0,.12*RATE));
  const brightness=pcm=>rms(pcm.map(ch=>ch.map((v,i)=>v-(ch[i-1]??0))))-rms(pcm);
  for(const weapon of ['rifle','sniper'])for(const take of guns[weapon].keys()){
    const [open,thin,thick]=[1,2,3].map(i=>onset(renderFire(guns,scene(i),7,0,weapon,take,false,true)));
    assert(rms(open)-rms(thin)>4 && rms(thin)-rms(thick)>5);
    assert(brightness(open)-brightness(thick)>6);
    const foot=onset(renderStep(bank[0],at(scene(1),.5).paths,5.35));
    assert(rms(open)-rms(foot)>6 && rms(open)-rms(foot)<13);
    assert(renderFire(guns,scene(4),7,0,weapon,take,true,true));
    assert.equal(renderFire(guns,scene(4),7,0,weapon,take,false,true),null);
  }
});

test('gun paths survive the footstep cutoff, follow the ear, and respect weapon ranges',()=>{
  const s=scene(5);
  for(const [weapon,range] of [['rifle',61],['sniper',165]]){
    const far=renderFire(guns,s,0,0,weapon,0,false,false);
    const near=renderFire(guns,s,distance(s.a,s.b),0,weapon,0,false,false);
    assert(rms(near)>rms(far)+5 && energy(far[0])>energy(far[1]));
    s.listener.yaw=Math.PI;
    const reversed=renderFire(guns,s,0,0,weapon,0,false,false);
    assert(energy(reversed[0])<energy(reversed[1]));
    s.listener.yaw=0;
    const forward=d=>acoustics(s,{...s.listener,z:s.listener.z-d},false,false,weapon);
    assert(forward(range-.1).paths.length);
    assert.equal(forward(range).paths.length,0);
  }
});

test('three rounds are sample-spaced and use independent muzzle positions at cover edges',()=>{
  const burst=(s,t,v)=>renderFire(guns,s,t,v,'burst',0,false,true);
  const samples=burst(scene(1),7,0);
  for(let i=0;i<3;i++){
    const start=Math.round(i*LAN_WEAPONS.rifle.cadence*RATE);
    assert(energy(samples[0].slice(start,start+480))>energy(samples[0].slice(start+1440,start+1920))*4);
  }
  assert.equal(burst(scene(4),7,5.35),null);
  const s=scene(0);s.walls=[wall('house',15,9.5,6)];
  let transition=false;
  for(let i=0;i<26;i+=.25){
    const pcm=burst(s,i,7.05);
    if(!pcm)continue;
    if(!at(s,i/26).paths.length){
      assert.equal(energy(pcm[0].slice(0,Math.round(LAN_WEAPONS.rifle.cadence*RATE))),0);
      assert(energy(pcm[0])>0);transition=true;
    }
    for(const ch of pcm)assert(ch.every(v=>Number.isFinite(v)&&Math.abs(v)<.85));
  }
  assert(transition,'a moving burst must be able to leave cover');
});

test('the same travel emits the same number of steps at 30, 60 and 144 Hz',()=>{
  for(const speed of [2.6,5.35,7.05])for(const fps of [30,60,144]){
    const clock={travel:0,stride:0};let count=0;
    for(let i=0;i<fps*10;i++)if(tick(clock,1/fps,speed))count++;
    assert.equal(count,Math.floor(10*speed/(speed>6?1.61:1.45)));
  }
});
