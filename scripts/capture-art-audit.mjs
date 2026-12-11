import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {platform,arch,release} from 'node:os';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {createServer} from 'vite';
import {chromium} from './isolated-browser.mjs';
import {shots as harborShots} from '../src/map.js';
import {shots as cyberShots} from '../src/cyber-map.js';
import {DEFAULT_BINDINGS} from '../src/controls.js';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const HZ=120,SEED=0x7151de;
const usage=`Capture one bounded pilot run (never assigns a score or full coverage).
node scripts/capture-art-audit.mjs --out <new-dir> [--map harbor|cyber|both]
  [--shard site|switch|switch-all|all] [--size 640x360] [--quality balanced|fast|high]
  [--max-transition-ticks 120]
site: one RGB/ID pair per map. switch: the two rifle/knife directions. all (default): site + switch.
switch-all: six rifle/sniper/knife directions, including two real backpack operations.
Switches save one RGB/ID pair per tick at 120 Hz; limit ticks for a smoke run (truncation is a gap).
Existing output dirs are rejected. A failed run leaves partial evidence in its own dir.`;
const {values}=parseArgs({options:{help:{type:'boolean'},out:{type:'string'},map:{type:'string',default:'both'},
  shard:{type:'string',default:'all'},size:{type:'string',default:'640x360'},quality:{type:'string',default:'balanced'},
  'max-transition-ticks':{type:'string',default:'120'}}});
if(values.help){console.log(usage);process.exit(0);}
const size=values.size.match(/^(\d{3,4})x(\d{3,4})$/)?.slice(1).map(Number);
const cap=Number(values['max-transition-ticks']);
if(!values.out?.trim()||!['both','harbor','cyber'].includes(values.map)||!['all','site','switch','switch-all'].includes(values.shard)||
  !['fast','balanced','high'].includes(values.quality)||!size||size[0]<400||size[1]<240||size[0]>1600||size[1]>900||!Number.isSafeInteger(cap)||cap<1||cap>240){
  throw Error(usage);
}
// Provenance only. The browser receives the fixed SEED, never these fields.
const captureId=randomUUID(),startedAt=new Date().toISOString();
const path=resolve(values.out);
const maps=values.map==='both'?['harbor','cyber']:[values.map];
const wantSite=['site','all'].includes(values.shard),wantSwitch=values.shard!=='site';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function json(file,payload){await writeFile(file,JSON.stringify(payload,null,2)+'\n',{flag:'wx'});}
const git=args=>execFileSync('git',args,{cwd:ROOT,encoding:'utf8',maxBuffer:10_000_000});
const head=git(['rev-parse','HEAD']).trim();
const sourceFiles=[...new Set(git(['ls-files','--cached','--others','--exclude-standard','-z','--','src','public','scripts/capture-art-audit.mjs','package.json','package-lock.json','index.html']).split('\0').filter(Boolean))].sort();
const sourceHashes=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,existsSync(join(ROOT,file))?hash(await readFile(join(ROOT,file))):null])));
const sourceSha256=hash(JSON.stringify(sourceHashes));
const envBin=process.env.BROWSER_PATH;
if(envBin&&!existsSync(envBin))throw Error(`BROWSER_PATH not found: ${envBin}`);
const executablePath=[envBin,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>p&&existsSync(p));
await mkdir(dirname(path),{recursive:true});await mkdir(path);
const run={schema:'ember-art-capture-index/v1',scope:'pilot',status:'in-progress',fullCoverage:false,manifestComplete:false,
  shard:values.shard,requestedMaps:maps,maps:{},run:{captureId,startedAt,gitCommit:head,sourceSha256,sourceHashes,node:process.version,platform:platform(),arch:arch(),osRelease:release(),
    hertz:HZ,seedUnsigned:SEED,rng:'Math.random set before page JS: LCG32 multiplier 1664525 increment 1013904223; other project RNG seeds are in source',
    viewport:size,dpr:1,quality:values.quality,transitionTickLimit:cap,bindings:DEFAULT_BINDINGS,mouseSensitivity:1,
    headless:true,render:'game WebGL canvas only, lossless PNG; no DOM HUD or browser scaling'},
  formats:{layout:'verbatim __ember.layout() {bounds,blocks,spawns}; collision inputs only, not visibility/reachability',
    inventory:'ember-art-render-inventory/v1 (world scene graph and submitted draw spans, not reviewed observations)',
    png:'RGB files are the game canvas; diagnostic ID PNGs are separate and not color images or segmentation ground truth',
    ids:'RGB little-endian unsigned integer R+256*G+65536*B, 0=no attributed fragment; codebook keyed per map AND run, inclusive bbox [minX,minY,maxX,maxY] from top-left',
    mask:'Single-sampled, same raster dimensions and camera as RGB. Depth-tested supported opaque geometry only; built-in color/alpha-map cutout, backface, depth policy and pose respected. Shadows, reflections, shader deformations, transparent effects, custom shaders and other excluded materials are not represented. Custom onBeforeCompile is not replicated. Unsupported occluders and coplanar draw ordering can change ownership. World excludes viewmodel/HUD; viewmodel excludes world by design.',
    marker:'Existing named viewmodel transforms only, Three column-major camera/world matrices. Named marker transforms do not prove visibility or surface contact.',
    occupancyDelta:'Adjacent rendered ticks in one transition: XOR foreground pixel count / OR foreground pixel count, null for empty union. Use viewmodel ID PNG pixel != 0, not RGB differences. Diagnostic discontinuity only; not a threshold/quality score.',
    trace:'inputs bind to seq before next simulation tick, browserInput reports trusted DOM events at the same tick; debug functions are explicit, not evidence of player reachability'},
  gaps:['No complete or frozen CS2 reference in this capture','No score, review-completeness claim, or cross-run tolerance test',
    'No scorer observations.json conversion: ID PNGs are diagnostic, not approved subject masks; frozen conditions, PPM/PGM takes, verified landmarks/visibility and independent replay are still required.']};
await json(join(path,'run-plan.json'),run);

const sites={
  harbor:{name:'old-harbor-arcade',shot:'lane',pose:harborShots.lane,targets:[[-12.05,7.28],[-12.5,7.5],[-11.65,7.8]]},
  cyber:{name:'night-tide-market',shot:'facade',pose:cyberShots.facade,targets:[[20.8,10.4],[20.28,10.75],[20.1,10.2]]},
};
const transitionRequirements=[
  ['rifle-to-knife','rifle','knife','Digit3'],['knife-to-rifle','knife','rifle','Digit1'],
  ['rifle-to-sniper','rifle','sniper','Digit2','KeyB'],['sniper-to-knife','sniper','knife','Digit3'],
  ['knife-to-sniper','knife','sniper','Digit1'],['sniper-to-rifle','sniper','rifle','Digit1','KeyB'],
];
const selectedDirections=values.shard==='switch-all'?transitionRequirements:transitionRequirements.slice(0,2);
const pendingActions=['Q and wheel alternate inputs','short/rapid and interrupted draw','rifle and sniper reload including interruption',
  'scope and un-scope','fire and recovery','knife swing variations','inspect if required by CS2 baseline',
  'third-person movement, start/stop, turns, crouch, jumps, aim and death'];
const safeRelative=(map,name)=>`${map}/${name}`;

function spatialStatus(siteStatus){
  return {pilotSite:siteStatus,reachableSpace:{assessed:0,required:null,status:'not-enumerated-by-this-capture'},
    gaps:['Reachability, stairs/raised surfaces and crouch not proven','No full grid, direction, turn, or near/mid/far sampling',
      'Explicit inspection camera and simulator placement are not a traversal from spawn','No occluded/back-face, local atlas/text or reflection masks']};
}

function visibilityLedger(inventory,table,frames) {
  const codes=new Map(table.map(item=>[item.code,item]));
  const hits=new Map();
  for(const frame of frames)for(const v of frame.worldMask?.visible??[]){
    const entry=codes.get(v.code);
    if(!entry)continue;
    const h=hits.get(entry.key)??[];h.push({frame:frame.id,pixels:v.pixels,bounds:v.bounds});hits.set(entry.key,h);
  }
  const missingByGroup=new Map(), missingGrouping=[];
  const unmeasuredAtlasDesigns=inventory.drawables.flatMap(mesh=>mesh.designs.map(d=>({mesh:mesh.key,id:d.id,group:d.group})));
  let grouped=0,groupedWithVisiblePixels=0;
  for(const mesh of inventory.drawables)for(const [category,list] of [['range',mesh.ranges],['instance',mesh.instances]])for(const r of list){
    const group=typeof r.group==='string'?r.group:r.group?.id;
    if(!group?.trim()||typeof r.kind!=='string'||!r.kind.trim()){
      missingGrouping.push({mesh:mesh.key,id:r.id});continue;
    }
    grouped++;
    if(hits.has(`${mesh.key}/${category}/${r.first}`)){groupedWithVisiblePixels++;continue;}
    const groupKey=JSON.stringify([group,r.kind]);
    const g=missingByGroup.get(groupKey)??{group,kind:r.kind,ids:[]};g.ids.push(r.id);missingByGroup.set(groupKey,g);
  }
  return {groupedRegistrations:grouped,groupedWithVisiblePixels,groupedWithNoSamples:grouped-groupedWithVisiblePixels,
    missingGrouping,missingByGroup:[...missingByGroup.values()],unmeasuredAtlasDesigns,hitCodeKeys:hits.size,
    reviewedDesigns:null,reviewedPlacements:null,complete:false,
    note:'Positive pixels are diagnostic observations only. There are no approved scale, occlusion or per-placement adequacy rules in this pilot.'};
}

let browser,server;
async function runMap(district) {
  const mapRoot=join(path,district);await mkdir(mapRoot);
  const gaps=[],frames=[],inputs=[],errors=[],network=[];
  const report={schema:'ember-art-map-capture/v1',map:district,scope:'pilot',fullCoverage:false,shard:values.shard,status:'in-progress',
    layout:null,inventory:null,idTable:null,frames,inputs,browserInput:[],gaps,coverage:{},transitionRuns:[]};
  const context=await browser.newContext({viewport:{width:size[0],height:size[1]},deviceScaleFactor:1,reducedMotion:'reduce'});
  let inventory,table,page;
  const usedCodes=new Set();
  try{
    await context.addInitScript(({seed,quality})=>{
      let a=seed;
      Math.random=()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a/4294967296;};
      localStorage.setItem('ember-quay.settings',JSON.stringify({quality,volume:0,sensitivity:1}));
      window.__artInputEvents=[];
      for(const type of ['keydown','keyup','pointerlockchange','mousemove','mousedown','mouseup','wheel']){
        window.addEventListener(type,e=>{
          window.__artInputEvents.push({type:e.type,seq:window.__ember?.snapshot().seq??null,trusted:e.isTrusted,
            code:e.code,button:e.button,buttons:e.buttons,repeat:e.repeat,clientX:e.clientX,clientY:e.clientY,
            movementX:e.movementX,movementY:e.movementY,deltaY:e.deltaY,pointerLocked:Boolean(document.pointerLockElement)});
        },true);
      }
    },{seed:SEED,quality:values.quality});
    const origin=new URL(server.resolvedUrls.local[0]).origin;
    await context.route('**/*',r=>{
      if(new URL(r.request().url()).origin===origin)return r.continue();
      errors.push(`External request blocked: ${r.request().url()}`);return r.abort();
    });
    page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.on('requestfailed',r=>network.push(`${r.failure()?.errorText}: ${r.url()}`));
    page.on('response',r=>{if(r.status()>=400)network.push(`${r.status()}: ${r.url()}`);});
    const response=await page.goto(`${origin}/?map=${district}&verify&stepped&art`,{waitUntil:'domcontentloaded'});
    assert.ok(response?.ok(),`Navigation failed: HTTP ${response?.status()}`);
    await page.waitForFunction(()=>window.__ember?.snapshot().ready||document.querySelector('.eq-ui')?.dataset.screen==='error',null,{timeout:45_000,polling:100});
    assert.deepEqual(errors,[],'Browser startup errors');
    const initial=await page.evaluate(()=>({state:__ember.snapshot(),layout:__ember.layout(),probe:__ember.art?.schema,gpu:__ember.gpu(),userAgent:navigator.userAgent}));
    report.urlQuery=`?map=${district}&verify&stepped&art`;report.initial=initial.state;report.gpu=initial.gpu;report.userAgent=initial.userAgent;
    assert.equal(initial.state.district,district);
    await json(join(mapRoot,'layout.json'),initial.layout);report.layout=safeRelative(district,'layout.json');
    assert.equal(initial.probe,'ember-art-probe/v1','Missing integration: window.__ember.art = createArtProbe(...) in verification mode');
    assert.equal(initial.state.quality,values.quality);
    assert.deepEqual(initial.state.viewport,size,'Game pixels differ from requested viewport');
    inventory=await page.evaluate(()=>__ember.art.inventory());
    await json(join(mapRoot,'inventory.json'),inventory);report.inventory=safeRelative(district,'inventory.json');
    if(inventory.catalog.errors.length)gaps.push(`worldKit catalog reconciliation: ${inventory.catalog.errors.length} errors; see inventory.json`);
    const snap=()=>page.evaluate(()=>({...__ember.snapshot(),equipment:__ember.artEquipment?.()}));
    const mark=async(kind,data)=>inputs.push({kind,...data,seq:(await snap()).seq});
    async function command(name,...args){
      const event={kind:'diagnostic-api',name,args,seq:null};const result=await page.evaluate(([name,args])=>{
        const seq=__ember.snapshot().seq;
        return {seq,value:__ember[name](...args)};
      },[name,args]);
      inputs.push({...event,...result});return result.value;
    }
    async function evidence(id,ticks,opts,labels={}){
      const data=await page.evaluate(({ticks,opts})=>{
        __ember.step(ticks);
        const state=__ember.snapshot(),equipment=__ember.artEquipment?.();
        // Capture must stay in this evaluation: preserveDrawingBuffer is false.
        const image=__ember.art.capture({...opts,viewKey:opts.view&&equipment?.composited?equipment.kind:null});
        if(opts.neutral){
          if(!__ember.artGlow||!equipment?.composited||equipment.kind==='knife')image.neutral={status:'neutral-capture-unavailable'};
          else {
            __ember.artGlow(false);
            try{
              __ember.step(0);
              image.neutral={status:'flow-off-only; no invariance claim',png:document.querySelector('.game-canvas').toDataURL('image/png').split(',')[1]};
            }finally{__ember.artGlow(true);__ember.step(0);}
          }
        }
        return {state,equipment,image};
      },{ticks,opts});
      const {image,state,equipment}=data;
      const png=async (base,suffix)=>{
        const file=`${id}.${suffix}.png`,bytes=Buffer.from(base,'base64');
        assert.ok(bytes.length>=64&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),`PNG missing or invalid for ${file}`);
        await writeFile(join(mapRoot,file),bytes,{flag:'wx'});
        return {path:safeRelative(district,file),sha256:hash(bytes),bytes:bytes.length};
      };
      const saveMask=async (mask,label)=>{
        if(!mask)return undefined;
        const {png:base,...meta}=mask;
        for(const {code} of meta.visible)usedCodes.add(code);
        return {...meta,image:await png(base,label)};
      };
      const frame={id,...labels,stepTicks:ticks,tick:state.seq,tMs:1000*state.seq/HZ,state,equipment,size:image.size,camera:image.camera,
        renderer:image.renderer,rgb:await png(image.png,'rgb'),worldMask:await saveMask(image.worldMask,'world-id'),
        viewMask:await saveMask(image.viewMask,'view-id'),viewCamera:image.viewCamera,viewMarkers:image.viewMarkers,
        occupancyDelta:image.occupancyDelta};
      if(image.neutral){
        const {png:base,...meta}=image.neutral;
        frame.neutral={...meta,image:base?await png(base,'neutral-rgb'):undefined};
      }
      frames.push(frame);return frame;
    }
    const site=sites[district],p=site.pose;
    await mark('playwright-click',{target:'[data-testid=start]'});
    await page.getByTestId('start').click();
    await page.waitForFunction(()=>__ember.snapshot().mode==='playing'&&Boolean(document.pointerLockElement));
    await command('freeze',true);
    const placed=await command('place',p.x,p.z,p.yaw,p.pitch);
    if(!placed)gaps.push('Sample site standing player placement rejected by collision');
    let siteStatus={id:site.name,status:wantSite?'not-captured':'not-requested',standingPlacementAccepted:placed};
    if(wantSite){
      let targetPlaced=false;
      for(const [x,z] of site.targets){
        if(await command('target',x,z,Math.atan2(p.x-x,p.z-z),0,0)){targetPlaced=true;break;}
      }
      await command('inspect',site.shot,false);
      const f=await evidence('site',1,{world:true},{type:'inspection-site',site:site.name});
      const table=await page.evaluate(()=>__ember.art.idTable());
      const actor=new Set(table.filter(e=>e.category==='actor').map(e=>e.code));
      const actorPixels=f.worldMask.visible.filter(e=>actor.has(e.code)).reduce((n,e)=>n+e.pixels,0);
      siteStatus={...siteStatus,status:actorPixels?'pilot-sampled':'pilot-sampled-without-visible-actor',targetPlaced,actorPixels,
        observation:'Inspection camera; frozen, placed actor, not movement; world ID pass is an opaque diagnostic subset'};
      if(!targetPlaced||!actorPixels)gaps.push('Sample target was not placed or has no opaque diagnostic pixels');
      if(!f.worldMask.visible.length)gaps.push('Sample world diagnostic pass has no marked pixels');
      await command('inspect',null);
    }
    report.coverage.spatial=spatialStatus(siteStatus);
    if(wantSwitch){
      const mode=()=>page.evaluate(()=>{const {mode,seq,weapon,primary}=__ember.snapshot();
        return {mode,seq,weapon,primary,pointerLocked:Boolean(document.pointerLockElement),backpackVisible:document.querySelector('[data-testid=backpack]')?.getClientRects().length>0};});
      const trustedKey=(events,code,seq,locked)=>events.some(e=>e.type==='keydown'&&e.code===code&&e.trusted&&e.pointerLocked===locked&&e.seq===seq);
      if(!placed)gaps.push('Switch trial uses spawn rather than rejected sample placement');
      assert.ok((await snap()).equipment,'Missing __ember.artEquipment(); cannot verify which viewmodel was rendered or when the transition settled');
      await command('step',8);
      const settle=async count=>{await command('step',count);return snap();};
      const finished=(frame,to)=>frame.state.weapon===to&&frame.state.equipFor===0&&frame.equipment.kind===to&&frame.equipment.phase==='ready';
      for(const [j,[id,from,to,key,backpackKey]] of selectedDirections.entries()){
        const trial={id,from,to,key,backpackKey,status:'not-started',frames:0};report.transitionRuns.push(trial);
        const before=await snap();
        if(!finished({state:before,equipment:before.equipment},from)){trial.status='blocked-start-state';gaps.push(`${id} could not start in settled ${from}`);continue;}
        const sequence={view:true,sequence:id};
        const f=await evidence(`${id}-000`,0,{...sequence,neutral:from!=='knife'},{type:'transition',transition:id,phase:'before-input'});
        trial.startTick=f.tick;trial.frames++;
        if(f.neutral?.status==='neutral-capture-unavailable')gaps.push(`${id} has no neutralization evidence`);
        if(backpackKey){
          const openOffset=await page.evaluate(()=>window.__artInputEvents.length);
          await mark('playwright-key-press',{code:backpackKey,transition:id});
          trial.modeBeforeOpen=await mode();
          await page.keyboard.press(backpackKey);
          await page.waitForFunction(()=>__ember.snapshot().mode==='backpack'&&!document.pointerLockElement,null,{timeout:8000});
          await page.getByTestId('backpack').waitFor({state:'visible',timeout:8000});
          trial.modeInBackpack=await mode();
          const openEvents=await page.evaluate(i=>window.__artInputEvents.slice(i),openOffset);
          trial.trustedBackpackKey=trustedKey(openEvents,backpackKey,f.tick,true);
          const image=`${id}.backpack.png`,bytes=await page.screenshot({animations:'disabled',type:'png'});
          await writeFile(join(mapRoot,image),bytes,{flag:'wx'});
          trial.backpackImage={path:safeRelative(district,image),sha256:hash(bytes),bytes:bytes.length};
        }
        await mark('playwright-key-press',{code:key,transition:id});
        const eventOffset=await page.evaluate(()=>window.__artInputEvents.length);
        await page.keyboard.press(key);
        if(backpackKey){
          await page.waitForFunction(()=>__ember.snapshot().mode==='playing'&&Boolean(document.pointerLockElement),null,{timeout:8000});
          trial.modeAfterSelection=await mode();
        }
        const after=await snap();trial.inputTick=after.seq;
        const keyEvents=await page.evaluate(i=>window.__artInputEvents.slice(i),eventOffset);
        trial.trustedKeydown=trustedKey(keyEvents,key,f.tick,!backpackKey);
        if(!trial.trustedKeydown||(backpackKey&&(!trial.trustedBackpackKey||trial.modeInBackpack.seq!==f.tick||trial.modeAfterSelection.primary!==to))||
          after.weapon!==to||after.equipFor<=0||after.seq!==f.tick){
          trial.status='blocked-input';gaps.push(`${id} key did not start a draw at the stated tick`);continue;
        }
        let last;
        for(let i=1;i<=cap;i++){
          last=await evidence(`${id}-${String(i).padStart(3,'0')}`,1,sequence,{type:'transition',transition:id,phase:'after-input'});
          trial.frames++;
          assert.equal(last.tick,f.tick+i,`${id} skipped a simulation tick`);
          if(finished(last,to)||last.state.weapon!==to)break;
        }
        trial.endTick=last.tick;
        trial.status=finished(last,to)?'captured-contiguous':'truncated-or-interrupted';
        if(trial.status!=='captured-contiguous'){
          gaps.push(`${id} did not capture the complete draw (limit ${cap} ticks or interruption)`);
          if(j<selectedDirections.length-1){
            const state=await settle(120);
            inputs.push({kind:'diagnostic-settle-without-capture',seq:last.tick,endSeq:state.seq});
          }
        }
        const deltas=frames.filter(f=>f.transition===id).map(f=>f.occupancyDelta?.ratio).filter(r=>typeof r==='number');
        trial.occupancyDeltaPeak=deltas.length?Math.max(...deltas):null;
        trial.occupancyDeltaSamples=deltas.length;
        if(!frames.some(f=>f.transition===id&&f.viewMask?.visible.length))gaps.push(`${id} has no diagnostic viewmodel pixels`);
      }
    }
    report.coverage.actions={pilotDirections:transitionRequirements.map(([id])=>({id,status:report.transitionRuns.find(x=>x.id===id)?.status??'not-requested'})),
      requiredSetFrozen:false,notSampled:pendingActions,fullCoverage:false,
      note:'Six standard switch directions, if complete, do not imply full action or interruption coverage.'};
    assert.deepEqual(errors,[],'Browser rendering or request errors');
    report.status=gaps.length?'pilot-with-gaps':'pilot-recorded';
  } catch(error){
    report.status='error';gaps.push(String(error));run.status='error';
  } finally {
    if(page&&!page.isClosed()){
      const tail=await page.evaluate(()=>({inputs:window.__artInputEvents,table:window.__ember?.art?.idTable()})).catch(()=>null);
      if(tail){report.browserInput=tail.inputs??[];table=tail.table??[];}
    }
    if(table){
      await json(join(mapRoot,'id-table.json'),{schema:'ember-art-id-table/v1',map:district,codeSpace:'local to this map/run; entries only for emitted ID pixels',
        entries:table.filter(e=>usedCodes.has(e.code))});
      report.idTable=safeRelative(district,'id-table.json');
      if(inventory)report.coverage.visibility=visibilityLedger(inventory,table,frames);
    }
    report.browserErrors=errors;report.networkErrors=network;
    if(report.status==='error'&&page&&!page.isClosed())report.pageAtFailure=await page.evaluate(()=>({ready:document.readyState,title:document.title,
      screen:document.querySelector('.eq-ui')?.dataset.screen,details:document.body?.innerText.slice(0,500)})).catch(()=>null);
    const name=safeRelative(district,'capture-index.json');
    await json(join(path,name),report);
    run.maps[district]={index:name,layout:report.layout,inventory:report.inventory,idTable:report.idTable,status:report.status,frames:frames.length,fullCoverage:false,gaps};
    await context.close();
    console.log(`${district}: ${report.status}, ${frames.length} RGB frames, ${frames.filter(f=>f.worldMask||f.viewMask).length} ID planes; ${name}`);
  }
}

try{
  // The Pi host can export NODE_ENV=production; Vite mode alone does not enable import.meta.env.DEV.
  process.env.NODE_ENV='development';
  run.run.nodeEnv=process.env.NODE_ENV;
  server=await createServer({root:ROOT,cacheDir:'node_modules/.vite-art-audit',mode:'development',logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
  await server.listen();
  browser=await chromium.launch({executablePath,headless:true,args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']});
  run.run.browser=browser.version();
  for(const district of maps)await runMap(district);
  if(run.status!=='error')run.status=Object.values(run.maps).some(m=>m.status==='pilot-with-gaps')?'pilot-with-gaps':'pilot-recorded';
} catch(error){run.status='error';run.gaps.push(String(error));}
finally{
  run.manifestComplete=maps.every(map=>Boolean(run.maps[map]&&run.maps[map].status!=='error'));
  await json(join(path,'capture-index.json'),run);
  await browser?.close();await server?.close();
}
console.log(`${join(path,'capture-index.json')} (${run.status}; fullCoverage=false)`);
if(run.status==='error'){
  for(const [map,result] of Object.entries(run.maps))if(result.status==='error')console.error(`${map}: ${result.gaps.join('; ')}`);
  if(!Object.values(run.maps).some(x=>x.status==='error'))console.error(run.gaps.at(-1));
  process.exitCode=1;
}
