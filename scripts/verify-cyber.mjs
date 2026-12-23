import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from './isolated-browser.mjs';
import {readUnmaskedRenderer,requireHardwareRenderer} from './2k-evidence.mjs';
import {createServer} from 'vite';
import {testSites as site} from '../src/cyber-map.js';
import {districtInfo,DISTRICT_IDS} from '../src/districts.js';
import {KNIFE_DRAW_TIME} from '../src/knife-viewmodel.js';
import {gateArgs} from './isolated-gates.mjs';
import {paths} from './isolated-sites.mjs';

const {maps:selected,values}=gateArgs({options:{capture:{type:'boolean'},'render-ab':{type:'boolean'}}});
const output=values.capture?'verification/night-tide':null;
const renderAB=values['render-ab'];
const renderSize=renderAB?{width:2560,height:1440}:{width:1600,height:900};
assert.ok(!renderAB||!output,'Use --render-ab without --capture to preserve historical visual evidence');
const bin=[process.env.BROWSER_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&existsSync(p));
if(!bin)throw Error('Set BROWSER_PATH to a Chromium browser');
const server=await createServer({cacheDir:'node_modules/.vite-city-check',mode:'development',logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null}});
await server.listen();const url=new URL(server.resolvedUrls.local[0]).origin;
let browser;
async function run(pass){
  const ctx=await browser.newContext({viewport:renderSize,deviceScaleFactor:1,reducedMotion:'reduce'});
  const params=`verify&stepped${renderAB&&pass===2?'&render-reference':''}`;
  const errors=[],external=[],trace=[],menuTrace=[],hashes={},images={},renderers={};
  try{
    await ctx.addInitScript(()=>{let a=0x7151de;Math.random=()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a/4294967296;};});
    await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===url)return r.continue();external.push(r.request().url());return r.abort();});
    const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const ready=async()=>{
      await page.waitForFunction(()=>window.__ember?.snapshot().ready||document.querySelector('.eq-ui')?.dataset.screen==='error',undefined,{timeout:45000});
      assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>window.__ember?.snapshot().ready),'game did not load');
    };
    const step=n=>page.evaluate(n=>{__ember.step(n);return __ember.snapshot();},n);
    const wait2k=()=>page.waitForFunction(()=>window.__ember?.snapshot().viewport.join('x')==='2560x1440');
    const recordRenderer=async id=>{
      const render=await step(0);
      assert.equal(render.district,id);
      assert.equal(render.quality,'high');
      assert.deepEqual(render.viewport,[renderSize.width,renderSize.height]);
      assert.equal(render.renderReference,pass===2);
      renderers[id]=requireHardwareRenderer(await page.evaluate(readUnmaskedRenderer),`${id} pixel A/B pass ${pass}`);
    };
    const names=Object.fromEntries(DISTRICT_IDS.map(id=>[id,districtInfo(id).name]));
    const panel=kind=>page.locator(`[data-eq-panel="${kind}"]`);
    const maps=kind=>panel(kind).locator('[data-eq="district"]');
    const option=(kind,id)=>maps(kind).getByRole('button',{name:names[id],exact:true});
    const matchState=()=>page.evaluate(()=>{
      const {mode,district,seq}=__ember.snapshot();
      return {mode,district,seq,map:new URL(location.href).searchParams.get('map'),title:document.title,locked:!!document.pointerLockElement};
    });
    const openDeathmatchSetup=async()=>{
      const modeStart=page.getByTestId('mode-start');
      if(!(await modeStart.isVisible()))await page.locator('[data-eq-mode="deathmatch"]').click();
    };
    const checkMenu=async(kind,id,action,expectedMap=id)=>{
      await ready();const state=await matchState();
      assert.equal(state.mode,kind);assert.equal(state.district,id);assert.equal(state.map,expectedMap);assert.equal(state.locked,false);
      assert.ok(state.title.startsWith(names[id]));
      if(kind==='start'){
        if(!(await page.getByTestId('mode-start').isVisible())){
          assert.ok(await page.getByTestId('lobby-friends').isVisible());
        }
        assert.equal(await page.locator('a[href*="/?lan=1"]').count(),0);
        await openDeathmatchSetup();
      }
      assert.ok(await maps(kind).locator('> strong').isVisible());
      assert.ok(await panel(kind).getByRole('button',{name:kind==='start'?'开始对局':'再来一局',exact:true}).isVisible());
      assert.equal(await maps(kind).getByRole('button').count(),DISTRICT_IDS.length);
      for(const key of Object.keys(names)){
        const button=option(kind,key);
        assert.ok(await button.isVisible());assert.equal(await button.getAttribute('aria-pressed'),String(key===id));
        if(key===id)assert.match(await button.innerText(),/当前/);
      }
      menuTrace.push({action,...state});
    };
    const checkLayout=async(kind,id)=>{
      const previous=page.viewportSize();
      for(const [width,height] of [[1280,720],[960,540]]){
        await page.setViewportSize({width,height});
        const clear=await panel(kind).evaluate(el=>{
          const clip=el.closest('.eq-menu-scroll').getBoundingClientRect();
          const controls=[...el.querySelectorAll('[data-map], [data-testid="mode-start"], [data-testid="replay"]')];
          const rects=controls.map(control=>control.getBoundingClientRect());
          return rects.every((r,i)=>r.width>0&&r.height>0&&r.left>=clip.left&&r.right<=clip.right&&r.top>=clip.top&&r.bottom<=clip.bottom
            &&controls[i].contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            &&rects.slice(i+1).every(o=>r.right<=o.left||o.right<=r.left||r.bottom<=o.top||o.bottom<=r.top));
        });
        assert.ok(clear,`${kind} / ${id} at ${width}×${height}: map options or actions overlap or are clipped`);
        menuTrace.push({action:'layout',kind,district:id,viewport:[width,height]});
      }
      await page.setViewportSize(previous);
    };
    const switchMap=async(kind,id,key)=>{
      const target=new URL(page.url());target.searchParams.set('map',id);
      const button=option(kind,id);
      if(key){
        let focused=false;
        for(let i=0;i<16&&!focused;i++){
          await page.keyboard.press('Tab');
          focused=await button.evaluate(node=>node===document.activeElement);
        }
        assert.ok(focused,'Tab did not reach the map option');
      }
      await Promise.all([page.waitForURL(u=>u.href===target.href),key?page.keyboard.press(key):button.click()]);
      await checkMenu('start',id,`${kind}: ${key?'Tab + '+key:'click'} ${id}`);
      assert.equal((await matchState()).seq,0);
    };
    let navRequests=0;
    page.on('request',r=>{if(r.isNavigationRequest())navRequests++;});
    const checkCurrentMap=async(kind,id)=>{
      const previousURL=page.url(), count=navRequests, origin=await page.evaluate(()=>performance.timeOrigin);
      await option(kind,id).click();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(navRequests,count,'clicking the current map requested a document');
      assert.equal(await page.evaluate(()=>performance.timeOrigin),origin,'clicking the current map reloaded the document');
      assert.equal(page.url(),previousURL);
      await checkMenu(kind,id,`${kind}: click current ${id} (no navigation)`,new URL(previousURL).searchParams.get('map'));
    };
    const startMap=async(id)=>{
      await openDeathmatchSetup();
      await page.getByTestId('mode-start').click();
      await page.waitForFunction(()=>__ember.snapshot().mode==='playing'&&!!document.pointerLockElement);
      const state=await matchState();assert.equal(state.district,id);assert.equal(state.map,id);
      menuTrace.push({action:`click start ${id}`,...state});
    };
    const finishRound=async()=>{
      await page.evaluate(()=>__ember.expire(.1));await step(24);
      await page.waitForFunction(()=>__ember.snapshot().mode==='results'&&!document.pointerLockElement);
    };
    const menuPhoto=async(name)=>{
      await step(0);
      if(output&&pass===1)await page.screenshot({path:`${output}/${name}.jpg`,quality:90,animations:'disabled'});
    };
    const mark=async(label,n)=>{const s=await step(n);trace.push([label,s.seq,s.x,s.y,s.z,s.cameraY,s.crouched,s.grounded,s.weapon,s.equipFor,s.ammo]);return s;};
    const place=async(p,pitch=0)=>assert.ok(await page.evaluate(([p,v])=>__ember.place(p.x,p.z,p.yaw??0,p.pitch??v),[p,pitch]));
    const frame=async(name)=>{
      const [png,jpg]=await page.evaluate(()=>{__ember.step(0);const canvas=document.querySelector('.game-canvas');return [canvas.toDataURL(),canvas.toDataURL('image/jpeg',.92)].map(u=>u.split(',')[1]);});
      const bytes=Buffer.from(png,'base64');assert.ok(bytes.length>30000,`blank canvas: ${name}`);
      images[name]=png;
      hashes[name]=createHash('sha256').update(bytes).digest('hex');
      if(output&&pass===1)await writeFile(`${output}/${name}.jpg`,Buffer.from(jpg,'base64'));
    };
    const counts={};
    const checkPaths=async id=>{counts[id]=paths(await page.evaluate(()=>__ember.layout()),id);};
    const bindCrouch=async()=>{
      await page.getByTestId('open-settings').click();
      await page.getByTestId('edit-bindings').click();
      await page.locator('[data-bind-action="crouch"]').click();await page.keyboard.press('KeyX');
      await page.locator('[data-eq="close-bindings"]').click();
    };
    const direct=async id=>{
      await page.goto(`${url}/?map=${id}&${params}`,{waitUntil:'domcontentloaded'});
      await checkMenu('start',id,'open '+id+' direct URL');
    };
    const views=async id=>{
      await page.evaluate(()=>__ember.freeze(true));
      for(const shot of ['vista','quay','lane','facade']){
        await page.evaluate(key=>__ember.inspect(key,key==='lane'),shot);
        await step(4);await frame(id+'-'+shot);
      }
      await page.evaluate(()=>{__ember.inspect(null);__ember.freeze(false);});
    };
    const paired=selected.includes('cyber')&&selected.includes('harbor');
    if(selected.includes('cyber')){
      await page.setViewportSize({width:1280,height:720});
      await page.goto(`${url}/?${params}`,{waitUntil:'domcontentloaded'});
      await checkMenu('start','cyber','open default menu',null);
      await checkLayout('start','cyber');await menuPhoto('00-map-cyber-menu');await checkCurrentMap('start','cyber');
      if(paired){
        await switchMap('start','harbor');
        await checkLayout('start','harbor');await menuPhoto('00-map-harbor-menu');
        await checkPaths('harbor');
        await startMap('harbor');
        if(!renderAB){
          await page.setViewportSize(renderSize);await views('harbor');
          await page.setViewportSize({width:1280,height:720});
        }
        await finishRound();
        await checkMenu('results','harbor','finish harbor round');await checkLayout('results','harbor');
        await bindCrouch();
        await direct('harbor');
        if(renderAB){
          await page.setViewportSize(renderSize);await wait2k();await startMap('harbor');
          await recordRenderer('harbor');
          await views('harbor');await finishRound();
          await switchMap('results','cyber','Enter');
        } else await switchMap('start','cyber','Enter');
      }else{
        await bindCrouch();
        await direct('cyber');
      }
      await page.setViewportSize(renderSize);
      if(renderAB){await wait2k();await recordRenderer('cyber');}
      await checkPaths('cyber');
      await menuPhoto('00-menu');await startMap('cyber');
      await page.evaluate(()=>__ember.freeze(true));
      await place(site.range.player);let s=await mark('stand',20);const eye=s.cameraY;
      await page.keyboard.down('KeyC');assert.equal((await step(24)).crouched,false);await page.keyboard.up('KeyC');
      await page.keyboard.down('KeyX');s=await mark('crouch',24);assert.ok(s.crouched&&eye-s.cameraY>.5);assert.match(await page.locator('[data-eq="posture"]').innerText(),/蹲/);
      await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW');s=await mark('crouch walk',120);
      assert.ok(!s.sprinting&&site.range.player.z-s.z>1.8&&site.range.player.z-s.z<2.6);
      await page.keyboard.up('ShiftLeft');await page.keyboard.up('KeyW');await page.keyboard.up('KeyX');assert.equal((await step(20)).crouched,false);
      await place(site.lowCeiling.entrance);await page.keyboard.down('KeyW');s=await mark('blocked at lintel',55);assert.ok(s.z>site.lowCeiling.maxZ+.28);
      await page.keyboard.down('KeyX');s=await mark('enter crouched',83);await page.keyboard.up('KeyX');await page.keyboard.up('KeyW');s=await mark('release under pipe',42);
      assert.ok(s.crouched&&s.z<site.lowCeiling.maxZ&&s.z>site.lowCeiling.minZ);
      await page.keyboard.down('KeyW');s=await mark('emerge',160);await page.keyboard.up('KeyW');assert.ok(!s.crouched&&s.z<site.lowCeiling.minZ-.31);
      for(const from of ['south','north']){
        const jump=site.jump;await place(jump[from]);await page.keyboard.down('KeyW');await step(80);
        await page.keyboard.press('Space');await step(46);await page.keyboard.up('KeyW');s=await mark(`land ${from}`,90);
        assert.ok(Math.abs(s.y-jump.top)<.001&&s.grounded&&s.z>jump.minZ-.30&&s.z<jump.maxZ+.30,`landing ${from}: ${JSON.stringify([s.x,s.y,s.z])}`);
        await page.keyboard.down('KeyD');await step(100);await page.keyboard.up('KeyD');s=await mark(`walk off ${from}`,90);assert.ok(s.y===0&&s.grounded);
      }
      await place({...site.range.player,pitch:-.18});
      // A separate portrait at about three metres; never move the camera just to hide the fingers.
      assert.ok(await page.evaluate(p=>__ember.target(p.x+.16,p.z-2.95,-.62,0,.62),site.range.player));await step(60);await frame('05-character');
      await page.keyboard.press('Digit3');const total=Math.ceil(KNIFE_DRAW_TIME*120), times=[.18,.42,.68,1].map(f=>Math.ceil(f*total));let last=0;
      for(let i=0;i<times.length;i++){s=await mark(`draw ${i}`,times[i]-last);last=times[i];assert.equal(s.weapon,'knife');if(i<3)assert.ok(s.equipFor>0);await frame(`knife-${i+1}`);}
      assert.ok(s.equipFor<1e-8);assert.equal(new Set(Object.entries(hashes).filter(([k])=>k.startsWith('knife')).map(([,v])=>v)).size,4);
      await page.mouse.down();await step(16);await page.mouse.up();await frame('knife-swing');s=await mark('melee out of range',60);assert.equal(s.actors[0].hp,100);
      assert.ok(await page.evaluate(p=>__ember.target(p.x,p.z),site.range.near));
      await page.mouse.down();s=await mark('melee one contact',24);await page.mouse.up();assert.equal(s.actors[0].hp,45);
      await step(60);await page.mouse.down();s=await mark('melee elimination',24);await page.mouse.up();assert.equal(s.kills,1);assert.equal(s.ammo,30);
      await page.keyboard.press('Digit1');s=await mark('rifle ready',80);assert.ok(s.weapon==='rifle'&&s.equipFor===0);
      await page.evaluate(p=>{__ember.target(p.x-.49,p.z-3.25,2.71,0,.93);__ember.target(p.x+.84,p.z-4.2,-.41,1,1.1);},site.range.player);await step(1);await frame('06-uniforms');
      for(const [label,z,yaw,gait] of [['front',18.1,.25,0],['back',18.1,3.24,.88],['range',12.4,.41,.55]]){
        await place({...site.range.player,pitch:label==='range'?-.045:-.13});
        const placed=await page.evaluate(([z,yaw,gait])=>Array.from({length:6},(_,i)=>__ember.target(.9+(i-2.5)*1.07,z,yaw,i,gait)),[z,yaw,gait]);
        assert.ok(placed.every(Boolean));await step(1);await frame('wardrobe-'+label);
      }
      await place({...site.range.player,pitch:-.16});await step(1);await frame('street-wet');
      await page.evaluate(()=>__ember.mirror(false));await frame('street-reflection-disabled');await page.evaluate(()=>__ember.mirror(true));
      assert.notEqual(hashes['street-wet'],hashes['street-reflection-disabled'],'turning the live city reflection off did not affect the street view');
      for(const [shot,n] of [['vista','01-concourse'],['facade','02-market'],['lane','03-freight'],['quay','04-link']]){await page.evaluate(k=>__ember.inspect(k,false),shot);await step(1);await frame(n);}
      await page.evaluate(()=>{__ember.inspect(null);__ember.freeze(false);});const before=(await step(0)).actors;s=await mark('AI traverse',180);assert.ok(s.actors.some((p,i)=>Math.hypot(p.x-before[i].x,p.z-before[i].z)>.4));
      await finishRound();await page.setViewportSize({width:1280,height:720});
      await checkMenu('results','cyber','finish cyber round');
      await checkLayout('results','cyber');await menuPhoto('00-map-cyber-results');await checkCurrentMap('results','cyber');
      if(paired){
        await switchMap('results','harbor','Space');await startMap('harbor');await finishRound();
      }
      await direct('cyber');
    }
    for(const id of selected){
      if(id==='cyber'||(paired&&id==='harbor'))continue;
      await direct(id);
      await checkLayout('start',id);await checkCurrentMap('start',id);
      await menuPhoto('00-map-'+id+'-menu');
      await checkPaths(id);
      await page.setViewportSize(renderSize);
      if(renderAB){await wait2k();await recordRenderer(id);}
      await startMap(id);
      await views(id);
      const before=(await step(0)).actors;
      const s=await mark(id+' AI traverse',180);
      assert.ok(s.actors.some((p,i)=>Math.hypot(p.x-before[i].x,p.z-before[i].z)>.4),id+' AI traverse');
      await finishRound();
      await checkMenu('results',id,'finish '+id+' round');
      await checkLayout('results',id);await checkCurrentMap('results',id);
      await menuPhoto('00-map-'+id+'-results');
    }
    const spawns=counts.cyber??counts[selected[0]];
    const gpu=renderAB?renderers[selected[0]]:await page.evaluate(()=>__ember.gpu());
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    return {trace,menuTrace,hashes,images,spawns,counts,gpu,renderers};
  }finally{await ctx.close();}
}
try{
  if(output)await mkdir(output,{recursive:true});
  browser=await chromium.launch({executablePath:bin,headless:!renderAB,args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']});
  const a=await run(1),b=await run(2);
  if(renderAB){
    assert.deepEqual(a.renderers,b.renderers,'pixel A/B used different GPUs');
    for(const id of selected)assert.equal(a.renderers[id],a.gpu,'pixel A/B maps used different GPUs');
  }
  assert.deepEqual(a.counts,b.counts);
  assert.deepEqual(Object.keys(a.hashes),Object.keys(b.hashes));
  assert.deepEqual(a.trace,b.trace,'simulation replay diverged');
  assert.deepEqual(a.menuTrace,b.menuTrace,'map selection replay diverged');
  // ANGLE's 8-bit resolve can round a channel by one LSB on otherwise identical frames.
  // Compare every channel, not a perceptual hash; a single pixel changing by 2 fails.
  const comparator=await browser.newPage(),differences={};
  for(const name of Object.keys(a.hashes)){
    if(a.hashes[name]===b.hashes[name]){differences[name]={max:0,mean:0};continue;}
    const diff=await comparator.evaluate(async pair=>{
      const [a,b]=await Promise.all(pair.map(async p=>{const img=new Image();img.src='data:image/png;base64,'+p;await img.decode();const ctx=new OffscreenCanvas(img.width,img.height).getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(0,0,img.width,img.height).data;}));
      let max=0,sum=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);sum+=d;max=Math.max(d,max);}return {max,mean:sum/a.length};
    },[a.images[name],b.images[name]]);
    if(diff.max>1&&process.env.NT_DIAG){await mkdir(process.env.NT_DIAG,{recursive:true});for(const [i,r] of [a,b].entries())await writeFile(`${process.env.NT_DIAG}/${i}-${name}.png`,Buffer.from(r.images[name],'base64'));}
    assert.ok(diff.max<=1&&diff.mean<=.025,`pixel replay divergence ${name}: ${JSON.stringify(diff)}`);differences[name]=diff;
  }
  await comparator.close();
  if(renderAB&&process.env.NT_DIAG){
    await mkdir(process.env.NT_DIAG,{recursive:true});
    await writeFile(`${process.env.NT_DIAG}/render-ab.json`,JSON.stringify({pass:true,seed:'0x7151de',hz:120,
      viewport:[renderSize.width,renderSize.height],browser:browser.version(),gpu:{optimized:a.renderers,reference:b.renderers},
      traceSamples:a.trace.length,hashes:a.hashes,repeatHashes:b.hashes,differences},null,2)+'\n');
  }
  if(output)await writeFile(`${output}/replay.json`,JSON.stringify({seed:'0x7151de',hz:120,viewport:[1600,900],gpu:a.gpu,spawns:a.spawns,spawnsByMap:a.counts,trace:a.trace,menuTrace:a.menuTrace,hashes:a.hashes,repeatHashes:b.hashes,differences},null,2)+'\n');
  console.log(`PASS ${renderAB?'original vs optimized 2K render':'two seeded 120 Hz Chromium replays'}: ${a.trace.length} identical state samples, ${Object.keys(a.hashes).length} full-frame pixel comparisons (max channel delta ${Math.max(...Object.values(differences).map(d=>d.max))}/255), ${JSON.stringify(a.counts)} connected spawns; 0 browser errors or network escapes. ${a.gpu}`);
}finally{await browser?.close();await server.close();}
