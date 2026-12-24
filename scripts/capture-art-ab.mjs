// Capture the same color frames from two revisions, including revisions that predate art instrumentation.
// Pair these by (recipe, seed, camera, seq, viewport, quality, GPU); a difference is not a CS2 score.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir, writeFile, mkdtemp, rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {resolve, join} from 'node:path';
import {createServer} from 'vite';
import {chromium} from './isolated-browser.mjs';

const arg = flag => {const i=process.argv.indexOf(flag);return i<0?null:process.argv[i+1];};
const root=resolve(arg('--root') || '.'), outArg=arg('--out'), revision=arg('--label');
if(!outArg || !revision)throw Error('Usage: node scripts/capture-art-ab.mjs [--root <checkout>] --out <new-dir> --label <revision>');
const out=resolve(outArg);
if(existsSync(out))throw Error(`Will not overwrite an evidence directory: ${out}`);
const executablePath=[process.env.BROWSER_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p && existsSync(p));
const recipe='eq-map-ab/1',seed=0x7151de,viewport={width:1280,height:720};
const cases={harbor:['facade','lane','vista'],cyber:['facade','lane','vista']};
const cacheDir=await mkdtemp(join(tmpdir(),'eq-ab-vite-'));let server,browser;
try {
  server=await createServer({root,cacheDir,mode:'development',logLevel:'error',server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});await server.listen();
  const origin=new URL(server.resolvedUrls.local[0]).origin;
  browser=await chromium.launch({executablePath,headless:true,args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']});
  await mkdir(out,{recursive:true});const frames=[];
  for(const [map,views] of Object.entries(cases)){
    const ctx=await browser.newContext({viewport,deviceScaleFactor:1,reducedMotion:'reduce'});
    try {
      await ctx.addInitScript(seed=>{let a=seed;Math.random=()=>((a=(Math.imul(a,1664525)+1013904223)>>>0)/4294967296);},seed);
      const errors=[];await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(errors.push('non-local request'),r.abort()));
      const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
      await p.goto(`${origin}/?map=${map}&verify&stepped`);
      await p.waitForFunction(()=>window.__ember?.snapshot().ready,undefined,{timeout:45000});
      await p.locator('[data-eq-mode="deathmatch"]').click();
      await p.getByTestId('mode-start').click();await p.waitForFunction(()=>__ember.snapshot().mode==='playing'&&!!document.pointerLockElement);
      await p.evaluate(()=>{__ember.freeze(true);__ember.step(60);});
      for(const view of views){
        const f=await p.evaluate(async ({map,view})=>{
          const {shots}=map==='harbor'?await import('/src/map.js'):await import('/src/cyber-map.js');
          __ember.inspect(view,false);__ember.step(1);const s=__ember.snapshot();
          return {pose:shots[view],seq:s.seq,quality:s.quality,viewport:s.viewport,gpu:__ember.gpu(),png:document.querySelector('.game-canvas').toDataURL('image/png').split(',')[1]};
        },{map,view});
        assert.deepEqual(f.viewport,[viewport.width,viewport.height]);assert.equal(f.quality,'high');
        const file=`${map}-${view}.png`,bytes=Buffer.from(f.png,'base64');delete f.png;
        assert.ok(bytes.length>30000);await writeFile(join(out,file),bytes,{flag:'wx'});
        frames.push({map,view,file,...f,sha256:createHash('sha256').update(bytes).digest('hex')});
      }
      assert.deepEqual(errors,[]);
    } finally {await ctx.close();}
  }
  const report={recipe,revision,seed,hz:120,browser:browser.version(),dpr:1,viewport,frames,scope:'six authored camera captures only; no CS2 reference or coverage claim'};
  await writeFile(join(out,'witness.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(`${recipe}: ${frames.length} lossless frames, ${Object.keys(cases).length} maps, ${out}`);
} finally {await browser?.close();await server?.close();await rm(cacheDir,{recursive:true,force:true});}
