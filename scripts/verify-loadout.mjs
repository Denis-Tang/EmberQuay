import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from './isolated-browser.mjs';
import {gateArgs} from './isolated-gates.mjs';
import {lane} from './isolated-sites.mjs';
const {values:{out:evidence,capture},maps}=gateArgs({options:{out:{type:'string'},capture:{type:'boolean'}}});
const exe=[process.env.BROWSER_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&existsSync(p));
const server=await createServer({cacheDir:'node_modules/.vite-loadout-check',logLevel:'error',mode:'development',server:{host:'127.0.0.1',port:0,watch:null}});await server.listen();
let browser;
const output=evidence??(capture?'verification/night-tide':null);
const scopeTrace={};
try{
  if(output)await mkdir(output,{recursive:true});
  browser=await chromium.launch({executablePath:exe});
  const trace=[];
  for(const map of maps){
    const page=await browser.newPage({viewport:{width:1600,height:900}}),errors=[];
    await page.addInitScript(()=>{let seed=191;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);});
    const url=server.resolvedUrls.local[0];await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():(errors.push(r.request().url()),r.abort()));
    page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.goto(`${url}?verify&stepped&map=${map}`);
    await page.waitForFunction(()=>window.__ember?.snapshot().ready);
    const snap=n=>page.evaluate(n=>{__ember.step(n);return __ember.snapshot();},n);
    const waitPlay=()=>page.waitForFunction(()=>__ember.snapshot().mode==='playing'&&!!document.pointerLockElement);
    const photo=async(name,dom=false)=>{
      if(!output)return;
      const path=`${output}/${evidence||map!=='cyber'?`${map}-`:''}${name}.jpg`;
      if(dom)await page.screenshot({path,quality:92});else {const jpeg=await page.evaluate(()=>{__ember.step(0);return document.querySelector('.game-canvas').toDataURL('image/jpeg',.92).split(',')[1];});await writeFile(path,Buffer.from(jpeg,'base64'));}
    };
    const pack=async()=>{await page.keyboard.press('KeyB');await page.waitForFunction(()=>__ember.snapshot().mode==='backpack'&&!document.pointerLockElement);};
    const select=async key=>{await page.keyboard.press(key);await waitPlay();return snap(75);};
    const tap=async()=>{await page.mouse.down();const s=await snap(1);await page.mouse.up();return s;};
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await page.getByTestId('mode-start').click();await waitPlay();await page.evaluate(()=>__ember.freeze(true));const results=[];
    let s=await snap(80);assert.equal(s.weapon,'rifle');await photo('loadout-rifle');
    await page.mouse.down({button:'right'});assert.ok((await snap(72)).fov<49);
    await page.mouse.up({button:'right'});assert.ok((await snap(72)).fov>64);
    s=await tap();assert.equal(s.ammo,29);
    await pack();assert.ok(await page.getByTestId('backpack').isVisible());await photo('loadout-bag',true);const paused=await snap(120);assert.equal(paused.time,s.time);assert.equal(paused.ammo,29);
    const sidearm=page.getByTestId('backpack-pistol');
    assert.match(await sidearm.innerText(),/12 发弹匣 \/ 48 发备弹/);
    for(const style of ['tactical','shadow','luminous']){
      const choice=sidearm.locator(`[data-style-id="${style}"]`);
      await choice.click();
      assert.equal(await choice.getAttribute('aria-pressed'),'true');
      const href=await sidearm.getByTestId('pistol-armory-link').getAttribute('href');
      assert.equal(href,`./armory.html?category=pistol&view=orbit&pistol=${style}`);
      assert.equal(await page.getByTestId('backpack-rifle').getAttribute('aria-pressed'),'true');
    }
    if(map==='cyber'){await page.getByTestId('backpack-sniper').click();await waitPlay();s=await snap(75);}else s=await select('Digit2');assert.deepEqual([s.weapon,s.ammo,s.reserve],['sniper',5,20]);await photo('loadout-sniper');
    assert.equal(s.district,map);
    const {x,z}=await lane(map);
    assert.ok(await page.evaluate(({x,z})=>__ember.place(x,z,0,-.065)&&__ember.target(x,z-7,0,0,0),{x,z}));
    const stages=[];
    await page.evaluate(()=>{
      window.scopeInput=[];
      for(const type of ['mousedown','mouseup','contextmenu'])window.addEventListener(type,event=>{
        if(event.button===2)scopeInput.push({type,seq:__ember.snapshot().seq,trusted:event.isTrusted,canceled:event.defaultPrevented});
      });
    });
    const scopeState=async(action,state,active,ammo)=>{
      const visible=await page.getByTestId('sniper-scope').isVisible();
      stages.push({action,seq:state.seq,scoped:state.scoped,visible,fov:state.fov,ammo:state.ammo});
      assert.equal(state.mode,'playing');assert.equal(state.scoped,active,action);assert.equal(visible,active,action);
      assert.ok(active?state.fov<19:state.fov>64,`${action}: ${state.fov}`);assert.equal(state.ammo,ammo,action);
    };
    await page.mouse.down({button:'right'});await scopeState('right down held 600ms',await snap(72),true,5);
    await page.mouse.up({button:'right'});await scopeState('right up then 600ms',await snap(72),true,5);await photo('loadout-scope',true);
    await page.mouse.down();await scopeState('scoped left auto-unscopes after shot',await snap(72),false,4);
    s=await snap(169);await page.mouse.up();await scopeState('auto rezoom after bolt',s,true,4);
    assert.equal(s.kills,1,'scoped shot must register on the target');results.push(s.ammo);
    await page.mouse.down({button:'right'});await page.mouse.up({button:'right'});await scopeState('close automatic rezoom',await snap(72),false,4);
    await page.mouse.down({button:'right'});await scopeState('re-open scope after auto-unscope',await snap(72),true,4);
    await page.mouse.up({button:'right'});await scopeState('re-opened scope survives release',await snap(72),true,4);
    await page.mouse.down({button:'right'});await scopeState('manual right toggle closes scope',await snap(72),false,4);
    await page.mouse.up({button:'right'});await scopeState('manual close stays closed',await snap(72),false,4);
    await scopeState('unscoped left tap',await tap(),false,3);await scopeState('cooldown left tap',await tap(),false,3);
    await page.mouse.down({button:'right'});await page.mouse.up({button:'right'});await scopeState('right tap during bolt',await snap(72),false,3);
    await scopeState('bolt tap is discarded',await snap(48),false,3);
    await page.mouse.down({button:'right'});await page.mouse.up({button:'right'});await scopeState('right tap before reload',await snap(72),true,3);
    await page.keyboard.press('KeyR');s=await snap(30);assert.ok(s.reloadFor>1);await scopeState('during reload',s,false,3);
    await pack();s=await select('Digit1');assert.deepEqual([s.weapon,s.ammo,s.reserve,s.reloadFor],['rifle',29,120,0]);results.push(s.ammo);
    await pack();s=await select('Digit2');assert.deepEqual([s.ammo,s.reserve],[3,20]);await scopeState('back to sniper from rifle',s,false,3);
    await page.keyboard.press('KeyR');s=await snap(245);assert.deepEqual([s.ammo,s.reserve],[5,18]);results.push(s.reserve);
    await page.mouse.down({button:'right'});await page.mouse.up({button:'right'});await scopeState('right tap before knife',await snap(72),true,5);
    await page.keyboard.press('Digit3');s=await snap(56);assert.equal(s.weapon,'knife');await page.keyboard.press('Digit1');s=await snap(75);assert.deepEqual([s.weapon,s.ammo,s.reserve],['sniper',5,18]);await scopeState('back to sniper from knife',s,false,5);
    await pack();s=await select(map==='cyber'?'KeyB':'Escape');assert.equal(s.weapon,'sniper');
    const input=await page.evaluate(()=>window.scopeInput);
    assert.deepEqual(input.filter(e=>e.type!=='contextmenu').map(e=>e.type),Array.from({length:7},()=>['mousedown','mouseup']).flat());
    assert.ok(input.every(e=>e.trusted&&((e.type==='mouseup')||e.canceled)));
    scopeTrace[map]={input,stages};
    await page.keyboard.press('Digit2');s=await snap(75);
    assert.deepEqual([s.weapon,s.primary,s.ammo,s.reserve],['pistol','sniper',12,48]);
    assert.equal(await page.locator('[data-eq="weapon-slot"]').textContent(),'L-01 星环');
    await photo('loadout-pistol');
    await page.mouse.down({button:'right'});assert.ok((await snap(72)).fov<49);
    await page.mouse.down();await snap(2);await photo('loadout-pistol-fire');
    s=await snap(70);await page.mouse.up();await page.mouse.up({button:'right'});
    assert.equal(s.ammo,11,'holding the pistol trigger must fire only once');
    await page.keyboard.press('KeyR');assert.ok((await snap(20)).reloadFor>0);
    await page.keyboard.press('KeyQ');s=await snap(75);
    assert.deepEqual([s.weapon,s.ammo,s.reserve,s.reloadFor],['sniper',5,18,0]);
    await page.keyboard.press('KeyQ');s=await snap(75);
    assert.deepEqual([s.weapon,s.ammo,s.reserve],['pistol',11,48]);
    await page.keyboard.press('KeyR');s=await snap(150);
    assert.deepEqual([s.ammo,s.reserve],[12,47]);
    const pistolBadge=page.getByTestId('kill-badge');
    for(const head of [false,true]){
      await page.evaluate(head=>__ember.demoKillBadge({weapon:'pistol',head}),head);
      assert.equal(await pistolBadge.getAttribute('data-weapon'),'pistol');
      assert.equal(await pistolBadge.getAttribute('data-kill-type'),head?'headshot':'pistol');
      assert.equal(await pistolBadge.locator('[data-eq="kb-pill"]').textContent(),head?'爆头 · 手枪击杀':'手枪击杀');
    }
    await page.keyboard.press('Digit1');s=await snap(75);
    assert.deepEqual([s.weapon,s.ammo,s.reserve],['sniper',5,18]);
    if(map==='cyber'){
      // Isolate the glow via its public A/B control without changing pose or simulation time.
      const counts=await page.evaluate(async()=>{
        const {createViewmodel}=await import('/src/viewmodel.js');const T=await import('/node_modules/three/build/three.module.js');
        const renderer=new T.WebGLRenderer(),w=960,h=540,rt=new T.WebGLRenderTarget(w,h);renderer.setRenderTarget(rt);
        const counts={};for(const kind of ['rifle','sniper']){
          const v=createViewmodel(kind,{weaponStyle:'luminous'});v.resize(w/h);
          for(let i=0;i<84;i++)v.update(1/120);
          const capture=enabled=>{v.artGlow(enabled);renderer.render(v.scene,v.camera);const p=new Uint8Array(w*h*4);renderer.readRenderTargetPixels(rt,0,0,w,h,p);return p;};
          const a=capture(true),b=capture(false),again=capture(true);let changed=0;
          for(let i=0;i<a.length;i+=4){if(Math.max(...[0,1,2].map(j=>Math.abs(a[i+j]-again[i+j])))>1)throw Error('inlay replay unstable');if(Math.max(...[0,1,2].map(j=>Math.abs(a[i+j]-b[i+j])))>5)changed++;}
          counts[kind]=changed;
        }rt.dispose();renderer.dispose();return counts;
      });assert.ok(counts.rifle>45&&counts.sniper>45,JSON.stringify(counts));console.log('Glow on/off at the same 700ms pose, 960×540:',counts);
    }
    assert.deepEqual(errors,[]);trace.push(results);await page.close();console.log(`PASS ${map}: rifle hold ADS, sniper scope toggle, scoped/unscoped single-shot, cooldown, reload, weapon switches and independent ammo`);
  }
  for(const result of trace.slice(1))assert.deepEqual(result,trace[0]);
  if(evidence)await writeFile(`${evidence}/scope.json`,JSON.stringify(scopeTrace,null,2)+'\n');
}finally{await browser?.close();await server.close();}
