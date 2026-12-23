import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from './isolated-browser.mjs';
import {gateArgs} from './isolated-gates.mjs';
import {lane,laneTarget,westWall,westContact} from './isolated-sites.mjs';
import {loadDistrict} from '../src/districts.js';

const {maps,values}=gateArgs({options:{capture:{type:'string'},'1440p':{type:'boolean'},headed:{type:'boolean'}}});
const {capture}=values;
const size=values['1440p']?{width:2560,height:1440}:{width:1920,height:1080};
const bin=[process.env.BROWSER_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&existsSync(p));
if(!bin)throw new Error('请通过 BROWSER_PATH 指定本机 Chromium（Chrome 或 Edge）的可执行文件。');
const server=await createServer({cacheDir:'node_modules/.vite-harbor-check',logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
await server.listen();
const url=new URL(server.resolvedUrls.local[0]).origin;
let browser;
try {
  browser=await chromium.launch({executablePath:bin,headless:!values.headed,args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']});
  for(const map of maps) await runMap(map);
} finally {await browser?.close();await server.close();}

async function runMap(map){
  const {x,z,enemyZ}=await lane(map);
  const harbor=map==='harbor';
  const originZ=harbor?25.45:z;
  const context=await browser.newContext({viewport:size,deviceScaleFactor:1});
  const external=[],errors=[];
  await context.route('**/*',route=>{
    if(new URL(route.request().url()).origin===url)return route.continue();
    external.push(route.request().url());return route.abort();
  });
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(`${url}/?map=${map}&verify`,{waitUntil:'domcontentloaded'});
  const wait=(fn,arg,max=8000)=>page.waitForFunction(fn,arg,{timeout:max});
  const act=(fn,arg)=>page.evaluate(fn,arg);
  const read=()=>act(()=>window.__ember.snapshot());
  const check=msg=>console.log(`PASS ${map} ${msg}`);
  await wait(()=>window.__ember?.snapshot().seq>=12||document.querySelector('.eq-ui')?.dataset.screen==='error',undefined,40000);
  assert.deepEqual(errors,[],'engine initialization');
  assert.equal((await read()).district,map);
  assert.ok((await read()).spawnCount>=8);
  // 'auto' starts on high, which now draws native pixels (2K supersampling is the explicit 'ultra' preset).
  assert.deepEqual((await read()).viewport,[size.width,size.height],'high preset draws the native drawing buffer');
  console.log(`GPU ${await act(()=>__ember.gpu())}`);
  check('WebGL 2 boot, high preset, local spawn points');

  if(capture){
    assert.match(capture,/^[1-6]$/);
    const dir=`verification/round-${capture}`+(harbor?'':'/'+map);
    await mkdir(dir,{recursive:true});
    const pic=(name)=>page.screenshot({path:`${dir}/${name}.jpg`,quality:94,animations:'disabled'});
    await pic('00-menu');
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await page.getByTestId('mode-start').click();
    await wait(()=>__ember.snapshot().mode==='playing'&&document.pointerLockElement?.className==='game-canvas');
    await act(()=>{document.querySelector('.eq-hud').style.visibility='hidden';__ember.freeze(true);});
    const view=async(name,weapon)=>{
      const seq=await act(([n,w])=>{__ember.inspect(n,w);return __ember.snapshot().seq;},[name,weapon]);
      await wait(s=>__ember.snapshot().seq>s+11,seq);
    };
    await view('vista',false);await pic('01-street');
    await view('facade',false);await pic('02-facade');
    await view('quay',false);await pic('04-quay');
    const point=harbor?[-12.03,-1.65]:laneTarget((await loadDistrict(map)).shots.lane);
    assert.equal(await act(p=>__ember.target(...p),point),true);
    if(Number(capture)>=3){
      assert.equal(await act(()=>__ember.recordShot()),true);
      await page.mouse.down({button:'left'});
      await wait(()=>__ember.snapshot().photo);
      await page.mouse.up({button:'left'});
      await pic('03-lane');
    } else {await view('lane',true);await pic('03-lane');}
    if(Number(capture)>=4){
      await act(()=>__ember.inspect(null));
      const portrait=harbor?[.28,22.55]:[x+.18,z-2.9];
      const second=harbor?[1.62,20.85]:[x+1.52,z-4.6];
      assert.equal(await act(p=>__ember.place(...p),[x,originZ,-.12,-.19]),true);
      assert.equal(await act(p=>__ember.target(...p,-.66),portrait),true);
      await page.waitForTimeout(240);await pic('05-character');
      await page.keyboard.press('Digit3');
      await wait(()=>__ember.snapshot().weapon==='knife'&&__ember.snapshot().equipFor===0);
      await page.waitForTimeout(120);await pic('06-knife');
      assert.equal(await act(p=>__ember.target(...p,1.85,1,1.4),second),true);
      assert.equal(await act(p=>__ember.target(...p,2.7,0,1.1),portrait),true);
      await page.waitForTimeout(130);await pic('07-stride');
    }
    check(`reference views captured: ${dir}`);
  } else {
    const place=async(...values)=>assert.equal(await act(args=>__ember.place(...args),values),true);
    const target=async(x,z)=>assert.equal(await act(([x,z])=>__ember.target(x,z),[x,z]),true);
    const lock=()=>wait(()=>__ember.snapshot().mode==='playing'&&!!document.pointerLockElement);
    const openEditKeys=async()=>{
      await page.getByTestId('open-settings').click();
      await page.getByTestId('edit-bindings').click();
    };
    const knifeKey=page.locator('[data-bind-action="knife"]');
    await openEditKeys();await knifeKey.click();await page.keyboard.press('KeyW');
    await page.locator('[data-eq="swap-binding"]').waitFor({state:'visible'});
    await page.keyboard.press('Escape');assert.equal(await knifeKey.innerText(),'3');
    await knifeKey.click();await page.keyboard.press('KeyV');
    await page.locator('[data-eq="close-bindings"]').click();
    await page.getByTestId('open-settings').click();
    await page.getByTestId('sensitivity').focus();await page.keyboard.press('ArrowRight');
    await page.reload();await wait(()=>window.__ember?.snapshot().ready,undefined,40000);
    assert.equal(await page.getByTestId('sensitivity').inputValue(),'1.05');
    await openEditKeys();assert.equal(await knifeKey.innerText(),'V');
    await page.locator('[data-eq="close-bindings"]').click();
    check('key conflict/cancel, remap and sensitivity persist across a page reload');
    await page.locator('[data-eq-mode="deathmatch"]').click();
    await page.getByTestId('mode-start').click();await lock();
    check('trusted menu click acquires real browser mouse lock');
    const s0=await read();
    await page.mouse.move(size.width*.47,size.height*.51,{steps:5});
    await wait(yaw=>Math.abs(__ember.snapshot().yaw-yaw)>.005,s0.yaw);
    await act(({x,z,yaw,pitch})=>__ember.place(x,z,yaw,pitch),s0);
    await page.keyboard.down('KeyW');await page.waitForTimeout(440);await page.keyboard.up('KeyW');
    assert.ok((await read()).z<s0.z-1.25);
    await page.keyboard.press('Space');await wait(()=>__ember.snapshot().y>.17);
    await wait(()=>__ember.snapshot().y===0);
    await page.mouse.down({button:'right'});
    await wait(()=>__ember.snapshot().fov<55);
    await page.mouse.up({button:'right'});
    await wait(()=>__ember.snapshot().fov>62);
    check('movement, mouse look, jump/landing, mouse ADS and field of view');
    const wall=await westWall(map);
    await place(wall.x,wall.z,Math.PI*.5,0);
    await page.keyboard.down('KeyW');await page.waitForTimeout(670);await page.keyboard.up('KeyW');
    const contact=westContact(await act(()=>__ember.layout().blocks),wall.x,wall.z);
    const stop=(await read()).x;assert.ok(Math.abs(stop-contact)<.004,`${map} wall: stopped at ${stop}; expected cylinder contact ${contact}`);
    check('building collision stops movement');

    await act(()=>__ember.freeze(true));
    await place(x,originZ,0,-.046);
    await target(x,harbor?18.45:z-7);
    await page.mouse.down({button:'left'});
    await wait(()=>__ember.snapshot().kills===1);
    await page.mouse.up({button:'left'});
    const shot=await read();
    assert.ok(shot.ammo<30);
    assert.equal(shot.actors[0].alive,false);
    await page.keyboard.press('KeyR');await wait(()=>__ember.snapshot().reloadFor>0);
    await wait(()=>__ember.snapshot().ammo===30);
    assert.equal((await read()).reserve,120-(30-shot.ammo));
    await page.keyboard.down('Tab');await page.locator('.eq-board').waitFor({state:'visible'});
    assert.equal(await page.locator('.eq-board tbody tr').count(),7);
    await page.keyboard.up('Tab');await page.locator('.eq-board').waitFor({state:'hidden'});
    check('live hit registration, kill/scoreboard, ammunition and reload');

    await page.mouse.click(size.width/2,size.height/2);
    await wait(()=>__ember.snapshot().ammo<30);
    const partial=await read();await page.keyboard.press('KeyR');
    await wait(()=>__ember.snapshot().reloadFor>0);
    await page.keyboard.press('Digit3');assert.equal((await read()).weapon,'rifle');
    await page.keyboard.press('KeyV');await wait(()=>__ember.snapshot().weapon==='knife'&&!__ember.snapshot().equipFor);
    assert.equal((await read()).reloadFor,0);
    await page.keyboard.press('KeyR');await page.mouse.down({button:'right'});
    await wait(()=>__ember.snapshot().fov>64);await page.mouse.up({button:'right'});
    await place(x,originZ,0,-.025);await target(x,harbor?22.1:z-3.35);
    await page.mouse.click(size.width/2,size.height/2);await page.waitForTimeout(520);
    assert.equal((await read()).actors[0].hp,100);
    await target(x,harbor?24.1:z-1.35);await page.mouse.down({button:'left'});
    await wait(()=>!__ember.snapshot().actors[0].alive);await page.mouse.up({button:'left'});
    assert.equal((await read()).kills,partial.kills+1);
    await page.keyboard.press('KeyQ');await wait(()=>__ember.snapshot().weapon==='rifle'&&!__ember.snapshot().equipFor);
    assert.equal((await read()).ammo,partial.ammo);assert.equal((await read()).reserve,partial.reserve);
    await page.mouse.wheel(0,120);await wait(()=>__ember.snapshot().weapon==='knife');
    await page.keyboard.press('Digit1');await wait(()=>__ember.snapshot().weapon==='rifle');
    check('slot / previous / wheel, interrupted reload preserves ammo, melee reach and scoring');

    await place(x,z,0,-.01);
    await target(x,enemyZ);
    await act(()=>__ember.freeze(false));
    await wait(()=>__ember.snapshot().hp<100,undefined,13000);
    await wait(()=>__ember.snapshot().deaths>0,undefined,18000);
    await wait(()=>__ember.snapshot().hp===100&&__ember.snapshot().ammo===30,undefined,8000);
    check('real AI damages/kills player and respawn restores health and ammo');
    await page.keyboard.press('Escape');
    let esc=true;
    try{await wait(()=>__ember.snapshot().mode==='pause',undefined,750);}catch{esc=false;await act(()=>__ember.unlock());await wait(()=>__ember.snapshot().mode==='pause');}
    const paused=await read();await page.waitForTimeout(290);
    assert.equal((await read()).time,paused.time);
    await editKeys.click();await page.locator('[data-eq="reset-bindings"]').click();
    assert.equal(await knifeKey.innerText(),'3');await page.locator('[data-eq="close-bindings"]').click();
    await page.getByTestId('quality').selectOption('fast');
    assert.deepEqual((await read()).viewport,[1280,720]);
    await page.getByTestId('quality').selectOption('ultra');
    assert.deepEqual((await read()).viewport,[2560,1440],'ultra supersamples to a 2K drawing buffer');
    await page.getByTestId('quality').selectOption('high');
    await page.getByTestId('resume').click();await lock();
    await act(()=>__ember.expire(.28));await wait(()=>__ember.snapshot().mode==='results');
    await page.getByTestId('replay').click();await lock();
    const replay=await read();assert.equal(replay.kills,0);assert.equal(replay.deaths,0);assert.ok(replay.time>299);
    check(`pause via ${esc?'Escape':'browser pointer-lock exit'}, render presets, result and replay`);

    await page.waitForTimeout(420);
    const sample=act(()=>new Promise(resolve=>{
      let start,last;const spans=[];
      function frame(t){
        if(start===undefined){start=t;last=t;}else {spans.push(t-last);last=t;}
        if(t-start<12000)requestAnimationFrame(frame);
        else {
          spans.sort((a,b)=>a-b);
          resolve({frames:spans.length,seconds:+((t-start)/1e3).toFixed(2),averageFPS:+(spans.length*1e3/(t-start)).toFixed(1),
            p95FrameMs:+spans[Math.floor((spans.length-1)*.95)].toFixed(2)});
        }
      }
      requestAnimationFrame(frame);
    }));
    await page.keyboard.down('KeyW');await page.waitForTimeout(2350);await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyA');await page.waitForTimeout(1100);await page.keyboard.up('KeyA');
    await page.mouse.down({button:'left'});await page.waitForTimeout(370);await page.mouse.up({button:'left'});
    const perf=await sample;
    console.log(`PERF ${size.width}x${size.height} high, ${browser.isConnected()?'Chromium':''} ${JSON.stringify(perf)}`);
  }
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  check('zero page/console errors and zero external resource requests');
  await context.close();
}
