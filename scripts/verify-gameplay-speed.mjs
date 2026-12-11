import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {chromium} from './isolated-browser.mjs';
import {createServer} from 'vite';
import {collisionWorld} from '../src/world-kit.js';

const {values: {out, ffmpeg}} = parseArgs({options: {out: {type: 'string'}, ffmpeg: {type: 'string'}}});
if (ffmpeg && !out) throw Error('--ffmpeg requires --out <new-directory>');
const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium'].find(p => p && existsSync(p));
const hz = 120, stride = 6, warmup = 48, ticks = 1800, windowTicks = 60;
const stopFrames = 3; // A 150 ms near-stop, not a stationary pose or a speed sample.
const frameSeconds = stride/hz, windowFrames = windowTicks/stride;
const expected = 5.35, tolerance = .05, hull = .34;
const viewport = {width: 768, height: 432};
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
const travel = (a,b) => ({x:b.x-a.x, z:b.z-a.z});
const heading = ({x,z}) => Math.atan2(x,z);
const angle = (a,b) => Math.abs(Math.atan2(Math.sin(a-b), Math.cos(a-b)));
const gap = (a,b) => Math.hypot(a[0]-b[0],a[2]-b[2]);
const percent = (a,b) => 100*Math.abs(a-b)/b;

function measure(path) {
  const a = path[0], b = path.at(-1), displacement = distance(a,b);
  const steps = path.slice(1).map((p,i) => travel(path[i],p));
  const speeds = steps.map(p => Math.hypot(p.x,p.z)/frameSeconds);
  const direction = heading(travel(a,b));
  const seconds = (b.tick-a.tick)/hz;
  return {startTick:a.tick, endTick:b.tick, seconds, displacement, speed:displacement/seconds,
    from:[a.x,a.z], to:[b.x,b.z], minStepSpeed:Math.min(...speeds), maxStepSpeed:Math.max(...speeds),
    maxHeadingDeviationDeg:Math.max(...steps.map(p => angle(heading(p),direction)))*180/Math.PI};
}

function measureAI(samples, layout, playerSpeed) {
  const {blocked} = collisionWorld(layout.blocks, layout.bounds);
  // A padded cover witness: both sight rays must hit geometry inset by .15
  // horizontally, or the rival must be well outside sense range. The pad
  // exceeds half a sample's travel at the intended speed (±.134 world units).
  const cover = layout.blocks.map(b => ({...b, minX:b.minX+.15, maxX:b.maxX-.15, minZ:b.minZ+.15, maxZ:b.maxZ-.15}))
    .filter(b => b.minX<b.maxX && b.minZ<b.maxZ);
  const {raycast} = collisionWorld(cover, layout.bounds);
  function screened(a,b) {
    if (distance(a,b)>37.30) return true;
    const o = {x:a.x, y:1.55, z:a.z};
    return [1.31, b.actors ? 1.620 : 1.61].every(height => {
      const dx=b.x-o.x, dy=(b.y??0)+height-o.y, dz=b.z-o.z, len=Math.hypot(dx,dy,dz);
      return len>.03 && raycast(o,{x:dx/len,y:dy/len,z:dz/len},len)<len-.03;
    });
  }
  function chordBlocked(a,b,radius) {
    const count = Math.ceil(distance(a,b)/.035);
    for (let i=1;i<count;i++) {
      const f=i/count;
      if (blocked(a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f,radius)) return true;
    }
    return false;
  }
  const speedSegments = [], detours = [], stops = [], collisions = [];
  const gait = {supportSamples:0, supportContinuations:0, contactSwitches:0, maxSlip:0, maxGroundGap:0};
  let liveSamples = 0, nearWall = 0, maxStep = 0;
  for (let index=0;index<samples[0].actors.length;index++) {
    const path = samples.map(s => {
      const a=s.actors[index], rivals=[...(s.hp>0?[s]:[]), ...s.actors.filter((b,i)=>i!==index&&b.alive)];
      return {...a, tick:s.seq, pose:s.poses[index].pose, id:s.poses[index].id,
        isolated:a.alive&&rivals.every(b=>distance(a,b)>1.15&&screened(a,b)),
        clear:a.alive&&!blocked(a.x,a.z,.50)};
    });
    const plant = {left:null,right:null};
    for (const [i,p] of path.entries()) {
      const prev=path[i-1];
      if (p.alive) {
        liveSamples++;
        if (blocked(p.x,p.z,hull)) collisions.push({id:p.id,tick:p.tick,kind:'hull overlap',x:p.x,z:p.z});
        if (!p.clear) nearWall++;
      }
      if (p.alive&&prev?.alive&&p.deaths===prev.deaths) {
        const d=distance(prev,p);
        maxStep=Math.max(maxStep,d);
        if (d>expected*frameSeconds+1e-5 || chordBlocked(prev,p,.30)) collisions.push({id:p.id,tick:p.tick,kind:'jump or obstructed motion chord',step:d});
      }
      for (const side of ['left','right']) {
        const foot=p.pose[side];
        if (!p.alive || p.deaths!==prev?.deaths) plant[side]=null;
        if (!p.alive||!foot.support) {plant[side]=null;continue;}
        gait.supportSamples++;
        if (plant[side]) gait.supportContinuations++;
        else {plant[side]=foot;gait.contactSwitches++;}
        for (const key of ['heel','toe']) {
          gait.maxSlip=Math.max(gait.maxSlip,gap(plant[side][key],foot[key]));
          gait.maxGroundGap=Math.max(gait.maxGroundGap,Math.abs(foot[key][1]));
        }
      }
    }
    let chosenUntil = 0;
    for (let i=warmup/stride;i+windowFrames<path.length;i++) {
      const segment=path.slice(i,i+windowFrames+1), a=segment[0], b=segment.at(-1);
      const stableLife=segment.every(p=>p.alive&&p.deaths===a.deaths);
      if (!stableLife) continue;
      const m=measure(segment);
      if (detours.length<3 && m.displacement>1 && !segment.every(p=>p.clear) && chordBlocked(a,b,.30) &&
          segment.slice(1).every((p,j)=>!chordBlocked(segment[j],p,.30)) &&
          (detours.at(-1)?.id!==a.id||a.tick>=detours.at(-1).endTick)) {
        detours.push({id:a.id,...m,positions:segment.map(p=>[p.tick,p.x,p.z])});
      }
      if (stops.length<3 && i>=4 && path.slice(i-4,i).every(p=>p.alive&&p.deaths===a.deaths) &&
          distance(path[i-4],a)>.28 && (stops.at(-1)?.id!==a.id||a.tick>=stops.at(-1).endTick)) {
        const stop=measure(segment.slice(0,stopFrames+1));
        if (stop.maxStepSpeed<.20) stops.push({id:a.id,...stop,precedingDisplacement:distance(path[i-4],a),
          positions:path.slice(i-4,i+stopFrames+1).map(p=>[p.tick,p.x,p.z])});
      }
      // Selection does not depend on the expected speed: an old, slower bot
      // can satisfy these filters but must fail the comparison below.
      const history=path.slice(i-warmup/stride,i+windowFrames+1);
      if(a.tick>=chosenUntil && history.every(p=>p.isolated&&p.clear&&p.hp===a.hp&&p.deaths===a.deaths) &&
          m.minStepSpeed>0 && m.minStepSpeed/m.maxStepSpeed>=.98 && m.maxHeadingDeviationDeg<=2) {
        speedSegments.push({id:a.id,...m,differencePercent:percent(m.speed,playerSpeed),
          isolatedSinceTick:history[0].tick, positions:segment.map(p=>[p.tick,p.x,p.z])});
        chosenUntil=b.tick+stride;
      }
    }
  }
  return {speedSegments, detours, stops, collisions, liveSamples, nearWall, maxStep, gait};
}

function clipWindow(samples, layout) {
  const {raycast} = collisionWorld(layout.blocks, layout.bounds);
  function visible(s,a) {
    const dx=a.x-s.x, dz=a.z-s.z, d=Math.hypot(dx,dz);
    if (!a.alive || d<2 || d>24 || angle(Math.atan2(-dx,-dz),s.yaw)>.39) return false;
    const dy=1.31-s.cameraY, len=Math.hypot(d,dy);
    return raycast({x:s.x,y:s.cameraY,z:s.z},{x:dx/len,y:dy/len,z:dz/len},len)>=len;
  }
  let best={visibleFrames:0};
  const frames=2.5/frameSeconds;
  for (let i=1;i+frames<=samples.length;i+=4) {
    const window=samples.slice(i,i+frames), first=window[0], last=window.at(-1);
    for (let j=0;j<first.actors.length;j++) {
      if (!window.every(s=>s.hp>0&&s.actors[j].deaths===first.actors[j].deaths)) continue;
      const shown=window.filter(s=>visible(s,s.actors[j]));
      if (shown.length<=best.visibleFrames || distance(shown[0].actors[j],shown.at(-1).actors[j])<1.2) continue;
      best={index:i, frames, id:first.poses[j].id,startTick:first.seq,endTick:last.seq,visibleFrames:shown.length,
        note:'Visibility inferred from camera yaw and map line of sight, not a rendered actor mask.'};
    }
  }
  return best;
}

async function runMap(browser, origin, map) {
  const page = await browser.newPage({viewport}), errors=[];
  try {
    await page.addInitScript(() => {
      window.speedKeys=[];
      for (const type of ['keydown','keyup']) window.addEventListener(type,e=>{
        if(e.code==='KeyW')window.speedKeys.push({type,tick:window.__ember?.snapshot().seq,trusted:e.isTrusted,repeat:e.repeat});
      });
    });
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(errors.push(r.request().url()),r.abort()));
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const query=`/?verify&stepped&map=${map}`;
    await page.goto(origin+query,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ember?.snapshot().ready||document.querySelector('.eq-ui')?.dataset.screen==='error',null,{timeout:45_000,polling:100});
    assert.deepEqual(errors,[]);
    assert.ok(await page.evaluate(()=>window.__ember?.snapshot().ready),`${map} initialization failed`);
    await page.getByTestId('quality').selectOption('fast');
    await page.getByTestId('start').click();
    await page.waitForFunction(()=>__ember.snapshot().mode==='playing'&&document.pointerLockElement?.className==='game-canvas');
    const {layout,gpu}=await page.evaluate(()=>({layout:__ember.layout(),gpu:__ember.gpu()}));
    const samples=[];
    async function collect(total) {
      while (samples.length*stride<=total) {
        const start=samples.length*stride, count=Math.min(20,1+(total-start)/stride);
        const batch=await page.evaluate(({start,count,stride,record})=>{
          const batch=[];
          for(let i=0;i<count;i++){
            const n=start+i*stride;
            if(n) __ember.step(stride);
            const frame=__ember.snapshot();
            batch.push({...frame,locked:document.pointerLockElement?.className==='game-canvas',poses:__ember.artActors(),
              jpeg:record&&n?document.querySelector('.game-canvas').toDataURL('image/jpeg',.83).split(',')[1]:null});
          }
          return batch;
        },{start,count,stride,record:Boolean(ffmpeg)});
        samples.push(...batch);
      }
    }
    await collect(0);
    await page.keyboard.down('KeyW');
    await collect(warmup+windowTicks);
    await page.keyboard.up('KeyW');
    await collect(ticks);
    const keys=await page.evaluate(()=>window.speedKeys);
    assert.deepEqual(errors,[]);
    assert.deepEqual(keys,[{type:'keydown',tick:0,trusted:true,repeat:false},
      {type:'keyup',tick:warmup+windowTicks,trusted:true,repeat:false}]);
    assert.ok(samples.every((s,i)=>s.mode==='playing'&&s.locked&&s.district===map&&s.seq===i*stride),'lost match, pointer lock or tick continuity');
    const walk=samples.slice(warmup/stride,1+(warmup+windowTicks)/stride);
    assert.ok(walk.every(s=>s.weapon==='rifle'&&s.grounded&&s.y===0&&!s.crouched&&!s.sprinting&&!s.scoped&&s.hp>0&&s.fov===65),'unexpected player stance');
    const positions=walk.map(s=>({tick:s.seq,x:s.x,z:s.z}));
    const player={...measure(positions),positions:positions.map(p=>[p.tick,p.x,p.z])};
    const ai=measureAI(samples,layout,player.speed);
    let clip;
    if(ffmpeg){
      clip=clipWindow(samples,layout);
      if(clip.frames){
        clip.file=`${map}.webm`;
        execFileSync(ffmpeg,['-loglevel','error','-f','image2pipe','-vcodec','mjpeg','-r',String(1/frameSeconds),'-i','pipe:0',
          '-an','-c:v','libvpx','-pix_fmt','yuv420p','-n',resolve(out,clip.file)],{
          input:Buffer.concat(samples.slice(clip.index,clip.index+clip.frames).map(s=>Buffer.from(s.jpeg,'base64'))),maxBuffer:4*1024*1024});
      }
    }
    const pass=percent(player.speed,expected)<=100*tolerance && player.maxHeadingDeviationDeg<=2 &&
      ai.speedSegments.length>=3 && ai.speedSegments.every(s=>s.differencePercent<=100*tolerance) && !ai.collisions.length;
    return {map,query,gpu,keys,pass,player,ai,clip,errors};
  } finally {
    await page.close();
  }
}

let server,browser;
try {
  if(out){await mkdir(resolve(out,'..'),{recursive:true});await mkdir(out);}
  process.env.NODE_ENV='development'; // The existing verify hook is gated by import.meta.env.DEV.
  server=await createServer({cacheDir:'node_modules/.vite-speed-check',logLevel:'error',mode:'development',
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
  await server.listen();
  browser=await chromium.launch({executablePath});
  const origin=new URL(server.resolvedUrls.local[0]).origin, maps=[];
  for(const map of ['cyber','harbor']){
    const result=await runMap(browser,origin,map);
    maps.push(result);
    const {player,ai,pass}=result;
    console.log(`${pass?'PASS':'FAIL'} ${map}: W ${player.speed.toFixed(4)}; ${ai.speedSegments.length} straight AI segments; `+
      `${ai.nearWall} near-wall samples, ${ai.collisions.length} collision anomalies, ${ai.detours.length} detours, ${ai.stops.length} stops; `+
      `sampled support slip/gap ${ai.gait.maxSlip.toFixed(4)}/${ai.gait.maxGroundGap.toFixed(4)}`);
    const range=ai.speedSegments.map(s=>s.speed);
    if(range.length)console.log(`  AI ${Math.min(...range).toFixed(4)}–${Math.max(...range).toFixed(4)} units/s, `+
      `max W deviation ${Math.max(...ai.speedSegments.map(s=>s.differencePercent)).toFixed(3)}%; each segment ${windowTicks/hz}s`);
    if(result.clip)console.log(result.clip.file?`  Clip ${result.clip.file}: ${result.clip.id}, inferred visible ${result.clip.visibleFrames}/${result.clip.frames} frames`:'  No qualifying in-view path for a clip');
  }
  if(out)await writeFile(resolve(out,'speed.json'),JSON.stringify({browser:browser.version(),viewport,hz,stride,ticks,expected,tolerance,
    method:'Fresh match via trusted Start click; hold only KeyW, then release; no actor/player placement, inspection or freeze. Consecutive 120 Hz ticks, observations every six ticks. Eligibility excludes nearby actors, possible line of sight, turns, speed transients and nearby walls. Pose and collision statistics are limited to the observed match and sampling cadence.',maps},null,2)+'\n',{flag:'wx'});
  assert.ok(maps.every(m=>m.pass),'speed or sampled collision criterion failed (see per-map results)');
}finally{
  await browser?.close();
  await server?.close();
}
