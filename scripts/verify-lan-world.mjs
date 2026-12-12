// Run only in isolated CI/VM: EMBER_ISOLATED_BROWSER=1 node scripts/verify-lan-world.mjs
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {chromium} from './isolated-browser.mjs';
import {createServer} from 'vite';
import {loadLanWorld} from '../server/lan-world.mjs';
import {gateArgs} from './isolated-gates.mjs';

const {maps}=gateArgs();

const executablePath=[process.env.BROWSER_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium'].find(p=>p&&existsSync(p));
const horizontal=['minX','maxX','minZ','maxZ'];
function compareRecord(node,browser,keys,label){
  for(const key of keys)assert.ok(Math.abs(node[key]-browser[key])<=1e-6,`${label}.${key}: Node ${node[key]}, browser ${browser[key]}`);
}

process.env.NODE_ENV='development'; // __ember.layout is a development verification hook.
let server,browser;
try{
  server=await createServer({cacheDir:'node_modules/.vite-lan-world-check',mode:'development',logLevel:'error',
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
  await server.listen();
  const origin=new URL(server.resolvedUrls.local[0]).origin;
  browser=await chromium.launch({executablePath});
  for(const id of maps){
    const node=await loadLanWorld(id),page=await browser.newPage(),errors=[];
    try{
      page.on('pageerror',error=>errors.push(error.message));
      page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
      await page.goto(`${origin}/?verify&stepped&map=${id}`,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__ember?.snapshot().ready||document.querySelector('.eq-ui')?.dataset.screen==='error',null,{timeout:45000});
      assert.deepEqual(errors,[]);
      // The menu renders the real scene before ready. Never start or lock input.
      const live=await page.evaluate(async()=>{
        const {layoutVersion}=await import('/src/lan-world.js');
        const {bounds,blocks,spawns:spawnPoints}=window.__ember.layout();
        return {state:window.__ember.snapshot(),locked:Boolean(document.pointerLockElement),bounds,blocks,spawnPoints,
          version:layoutVersion({bounds,blocks,spawnPoints})};
      });
      assert.deepEqual(errors,[]);
      assert.ok(live.state.ready&&live.state.mode==='start'&&live.state.district===id&&!live.locked);
      assert.ok(live.state.stats.triangles>0&&live.state.map.triangles>0);
      compareRecord(node.bounds,live.bounds,horizontal,`${id}.bounds`);
      assert.equal(live.blocks.length,node.blocks.length);
      assert.equal(live.spawnPoints.length,node.spawnPoints.length);
      node.blocks.forEach((block,i)=>compareRecord(block,live.blocks[i],[...horizontal,'top','bottom'],`${id}.blocks[${i}]`));
      node.spawnPoints.forEach((spawn,i)=>compareRecord(spawn,live.spawnPoints[i],['x','z','yaw'],`${id}.spawnPoints[${i}]`));
      assert.equal(live.version,node.layoutVersion);
      console.log(`PASS ${id}: Chromium ${browser.version()} menu vs Node ${process.version}; ${node.blocks.length} blocks, ${node.spawnPoints.length} spawns; ${live.version}`);
    }finally{
      await page.close();
    }
  }
}finally{
  await browser?.close();
  await server?.close();
}
