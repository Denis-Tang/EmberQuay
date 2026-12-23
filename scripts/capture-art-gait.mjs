// Small, seeded Chromium witness for live third-person movement; no grades.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {chromium} from './isolated-browser.mjs';
import {createServer} from 'vite';

const {values:{out:requested}}=parseArgs({options:{out:{type:'string'}}});
if(!requested)throw Error('Usage: node scripts/capture-art-gait.mjs --out <new-directory>');
const root=fileURLToPath(new URL('../',import.meta.url)),out=resolve(requested);
const bins=[process.env.BROWSER_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/google-chrome','/usr/bin/chromium'];
if(bins[0]&&!existsSync(bins[0]))throw Error(`BROWSER_PATH not found: ${bins[0]}`);
const executablePath=bins.find(p=>p&&existsSync(p));
if(!executablePath)throw Error('Set BROWSER_PATH to a local Chrome executable');
await mkdir(dirname(out),{recursive:true});await mkdir(out);
const cache=await mkdtemp(join(tmpdir(),'ember-gait-'));
const viewport={width:640,height:360},hertz=120,seed=0x7151de,frameTicks=3,endTick=91;
const targetId='bot-1',quality='balanced';
const sites={
  harbor:{site:'old-harbor-arcade',camera:[-12.08,10.32,.035,-.13],target:[-12.05,7.28]},
  cyber:{site:'night-tide-market',camera:[17.83,11.88,-1.117,-.13],target:[20.8,10.4]},
};
const maskTicks=new Set([1,13,46,91]);
const json=(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const hash=data=>createHash('sha256').update(data).digest('hex');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:10_000_000}).trimEnd();
const planar=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const len=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const yaw=([x,,z])=>Math.atan2(x,z);
const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

function observations(baseline,trace){
  const markers=['sole','heel','toe'],segments=[],active=new Map();
  let firstMotionSeq=null,travel=0,prev=baseline,maxTurn=0,maxStepTurn=0;
  for(const sample of trace){
    const {pose,tick}=sample,step=planar(pose.root,prev.pose.root);
    assert.equal(pose.root[1],0,'this witness assumes the flat ground under active AI roots');
    if(step>1e-6)firstMotionSeq??=tick;
    travel+=step;
    maxTurn=Math.max(maxTurn,Math.abs(angle(yaw(pose.facing),yaw(baseline.pose.facing))));
    maxStepTurn=Math.max(maxStepTurn,Math.abs(angle(yaw(pose.facing),yaw(prev.pose.facing))));
    sample.motion={stepWorld:step,stepSpeedWorldPerSecond:step*hertz,headingDeltaRadFromInitial:angle(yaw(pose.facing),yaw(baseline.pose.facing))};
    sample.supportRelativeToPlant={};prev=sample;
    for(const side of ['left','right']){
      const foot=pose[side];
      if(!foot.support){active.delete(side);continue;}
      if(!active.has(side)){
        const segment={side,startTick:tick,endTick:tick,clippedAtStart:tick===trace[0].tick,clippedAtEnd:false,samples:0,
          bootLengthWorld:len(foot.heel,foot.toe),rootStart:pose.root,plantMarkers:foot,maxPlanarWorld:0,maxGapWorld:0,maxRootFromPlantWorld:0};
        active.set(side,segment);segments.push(segment);
      }
      const segment=active.get(side);segment.endTick=tick;segment.clippedAtEnd=tick===trace.at(-1).tick;segment.samples++;
      const offsets={},displacements={},height={};
      for(const marker of markers){
        offsets[marker]=foot[marker].map((v,i)=>v-segment.plantMarkers[marker][i]);
        displacements[marker]=Math.hypot(offsets[marker][0],offsets[marker][2]);
        height[marker]=foot[marker][1]; // Flat ground Y=0; not a depth query.
      }
      sample.supportRelativeToPlant[side]={plantTick:segment.startTick,offsetsWorld:offsets,planarWorld:displacements,heightFromGroundWorld:height};
      segment.maxPlanarWorld=Math.max(segment.maxPlanarWorld,...Object.values(displacements));
      segment.maxGapWorld=Math.max(segment.maxGapWorld,...Object.values(height).map(Math.abs));
      segment.maxRootFromPlantWorld=Math.max(segment.maxRootFromPlantWorld,planar(pose.root,segment.rootStart));
    }
  }
  return {firstMotionSeq,travelWorld:travel,endDisplacementWorld:planar(baseline.pose.root,trace.at(-1).pose.root),
    maxTurnDegrees:maxTurn*180/Math.PI,maxStepTurnDegrees:maxStepTurn*180/Math.PI,maxObservedSpeedWorldPerSecond:Math.max(...trace.map(s=>s.motion.stepSpeedWorldPerSecond)),
    supportSegments:segments,supportSamples:segments.reduce((n,s)=>n+s.samples,0),maxSupportSlipWorld:Math.max(...segments.map(s=>s.maxPlanarWorld)),
    maxSupportSlipBootLengths:Math.max(...segments.map(s=>s.maxPlanarWorld/s.bootLengthWorld)),maxSupportGapWorld:Math.max(...segments.map(s=>s.maxGapWorld)),
    maxRootTravelWithinPlantWorld:Math.max(...segments.map(s=>s.maxRootFromPlantWorld))};
}

let server,browser;
async function runMap(map,site,origin){
  const dest=join(out,map);await mkdir(dest);
  const context=await browser.newContext({viewport,deviceScaleFactor:1,reducedMotion:'reduce'});
  const errors=[],frames=[],trace=[];
  const save=async(file,base)=>{
    const bytes=Buffer.from(base,'base64');
    assert.ok(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&bytes.readUInt32BE(16)===viewport.width&&bytes.readUInt32BE(20)===viewport.height);
    await writeFile(join(dest,file),bytes,{flag:'wx'});return {file,sha256:hash(bytes),bytes:bytes.length};
  };
  try{
    await context.addInitScript(({seed,quality})=>{
      let a=seed;Math.random=()=>((a=(Math.imul(a,1664525)+1013904223)>>>0)/4294967296);
      localStorage.setItem('ember-quay.settings',JSON.stringify({quality,volume:0,sensitivity:1}));
    },{seed,quality});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(errors.push(`non-local request: ${r.request().url()}`),r.abort()));
    const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    p.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
    const query=`?map=${map}&verify&stepped&art`;
    assert.ok((await p.goto(origin+'/'+query,{waitUntil:'domcontentloaded'}))?.ok());
    try{
      await p.waitForFunction(()=>window.__ember?.snapshot().ready||document.querySelector('.eq-ui')?.dataset.screen==='error',null,{timeout:45000,polling:100});
    }catch(error){
      const status=await p.evaluate(()=>({url:location.href,app:document.querySelector('#app')?.innerText.slice(0,140),canvas:Boolean(document.querySelector('.game-canvas')),snapshot:window.__ember?.snapshot()}));
      throw new Error(`Game startup failed on ${map}: ${JSON.stringify(status)} ${errors.join('; ')}`,{cause:error});
    }
    assert.deepEqual(errors,[]);
    await p.locator('[data-eq-mode="deathmatch"]').click();
    await p.getByTestId('mode-start').click();
    await p.waitForFunction(()=>__ember.snapshot().mode==='playing'&&Boolean(document.pointerLockElement));
    const initial=await p.evaluate(({camera,target,id})=>{
      const [x,z]=camera,[tx,tz]=target;
      // +Z is the model's forward. Begin obliquely so the game can actually turn
      // the actor toward what it sees. No phase injection or mid-clip placements.
      const turnFrom=Math.atan2(x-tx,z-tz)+1.08;
      const cameraAccepted=__ember.place(...camera),actorAccepted=__ember.target(tx,tz,turnFrom,0,0);
      const state=__ember.snapshot(),{pose}=__ember.artActors().find(a=>a.id===id);
      return {tick:state.seq,pose,mode:state.mode,district:state.district,quality:state.quality,gpu:__ember.gpu(),locked:Boolean(document.pointerLockElement),cameraAccepted,actorAccepted,initialActorYaw:turnFrom};
    },{...site,id:targetId});
    assert.equal(initial.tick,0);assert.equal(initial.mode,'playing');assert.equal(initial.district,map);assert.equal(initial.quality,quality);
    assert.ok(initial.locked&&initial.cameraAccepted&&initial.actorAccepted,'One-time placement or genuine start rejected');
    for(let tick=1;tick<=endTick;tick+=frameTicks){
      const result=await p.evaluate(({id,n,mask})=>{
        const samples=[];
        for(let i=0;i<n;i++){
          __ember.step(1);
          const s=__ember.snapshot(),actors=__ember.artActors(),index=actors.findIndex(a=>a.id===id);
          samples.push({tick:s.seq,mode:s.mode,alive:s.actors[index].alive,hp:s.actors[index].hp,pose:actors[index].pose});
        }
        // Raw RGB and camera are read in the same browser turn as rendering.
        const {png,camera,renderer,worldMask}=__ember.art.capture({world:mask});
        const idEntry=mask?__ember.art.idTable().find(x=>x.category==='actor'&&x.id===id):null;
        return {samples,png,camera,renderer,mask:mask?{png:worldMask.png,code:idEntry?.code??null,
          visible:worldMask.visible.find(x=>x.code===idEntry?.code)??null}:null};
      },{id:targetId,n:tick===1?1:frameTicks,mask:maskTicks.has(tick)});
      for(const s of result.samples)assert.ok(s.mode==='playing'&&s.alive&&s.pose.mode==='locomotion','Clip stopped sampling live locomotion');
      assert.equal(result.samples.at(-1).tick,tick);trace.push(...result.samples);
      const stem=`tick-${String(tick).padStart(3,'0')}`;
      const raw=await save(`${stem}.png`,result.png);
      const frame={tick,tSec:tick/hertz,camera:result.camera,renderer:result.renderer,rgb:raw};
      if(result.mask){
        frame.actorVisibility={code:result.mask.code,visible:result.mask.visible,mask:await save(`${stem}.id.png`,result.mask.png)};
      }
      frames.push(frame);
    }
    assert.deepEqual(errors,[]);
    const metrics=observations(initial,trace);
    const masks=frames.filter(f=>f.actorVisibility),visible=masks.filter(f=>f.actorVisibility.visible?.pixels>0);
    const visibility={sampledTicks:masks.map(f=>f.tick),actorVisibleAt:visible.map(f=>f.tick),actorPixels:masks.map(f=>f.actorVisibility.visible?.pixels??0),
      actorBoundingHeightPixels:masks.map(f=>{const box=f.actorVisibility.visible?.bounds;return box?box[3]-box[1]+1:0;}),
      note:'Depth-tested actor ID in the diagnostic world pass, no first-person occluders or transparent surfaces; not a pixel-accurate RGB silhouette. RGB remains the original game canvas.'};
    await json(join(dest,'trace.json'),{map,query,targetId,site,setup:'Playwright click Start, then one camera/actor placement at tick 0; live AI thereafter; actor never frozen',
      initial,frames,trace,metrics,visibility});
    assert.equal(trace.length,endTick);assert.ok(metrics.travelWorld>.15,'Target never made observable live movement');
    assert.ok(visible.length>=2,'Target lacks confirmed visibility in at least two checks');
    assert.ok(new Set(frames.map(f=>f.rgb.sha256)).size>1,'RGB was static');
    return {map,trace:`${map}/trace.json`,rgbFrames:frames.length,firstFrame:frames[0].tick,lastFrame:frames.at(-1).tick,
      actorSamples:trace.length,gpu:initial.gpu,visibility,travelWorld:metrics.travelWorld,maxTurnDegrees:metrics.maxTurnDegrees,
      maxSupportSlipWorld:metrics.maxSupportSlipWorld,maxSupportSlipBootLengths:metrics.maxSupportSlipBootLengths,
      maxSupportGapWorld:metrics.maxSupportGapWorld,supportSamples:metrics.supportSamples};
  }finally{await context.close();}
}

try{
  const files=[...new Set(git('ls-files','--cached','--others','--exclude-standard','-z','--','src','public','package.json','package-lock.json','index.html','scripts/capture-art-gait.mjs').split('\0').filter(Boolean))].sort();
  const sourceSha256=hash(JSON.stringify(await Promise.all(files.map(async f=>[f,hash(await readFile(join(root,f)))]))));
  process.env.NODE_ENV='development'; // Vite DEV is false when the host exports production.
  server=await createServer({root,cacheDir:cache,mode:'development',logLevel:'error',
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});await server.listen();
  browser=await chromium.launch({executablePath,headless:true,args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']});
  const origin=new URL(server.resolvedUrls.local[0]).origin,maps=[];
  for(const [map,site] of Object.entries(sites))maps.push(await runMap(map,site,origin));
  const report={schema:'ember-art-gait-witness/v1',scope:'two bounded live third-person starts; no stop, full action coverage, CS2 reference, or score claim',
    gitHead:git('rev-parse','HEAD'),sourceSha256,browser:browser.version(),node:process.version,seed,hertz,rawFrameRate:hertz/frameTicks,viewport,dpr:1,quality,
    format:'Lossless unmodified game canvas PNGs, every third tick, with intervening world markers at 120 Hz. World [x,y,z]; phase support is not proof of visual contact.',maps};
  await json(join(out,'witness.json'),report);
  for(const m of maps)console.log(`${m.map}: ${m.rgbFrames} RGB frames, ${m.actorSamples} consecutive ticks, actor visible in ${m.visibility.actorVisibleAt.length}/${m.visibility.sampledTicks.length} masks, travel ${m.travelWorld.toFixed(3)}, turn ${m.maxTurnDegrees.toFixed(1)}°, maximum support slip ${m.maxSupportSlipWorld.toExponential(3)} world units`);
  console.log(`Gait witness: ${out}`);
}finally{await browser?.close();await server?.close();await rm(cache,{recursive:true,force:true});}
