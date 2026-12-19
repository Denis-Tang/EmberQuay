import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {aligned,surfaceRuns,surfaceFailures} from './sample-surface.mjs';
import {checkMaterialCapture, discoverMaterialPacks, isMaterialRequest} from './material-packs.mjs';
import {captureMaterialLab} from './capture-material-lab.mjs';
import {GATE_MAPS} from './gate-maps.mjs';
import {checkPlume} from './muzzle-projection.mjs';

test('muzzle gate rejects transverse, detached, white-only and missing flames in both projections', () => {
  const w = 64, off = new Uint8Array(w*w*4);
  for (const rear of [false, true]) {
    function plume({sideways=false, start=0, white=false} = {}) {
      const frame = off.slice();
      for (let d=start; d<26; d++) for (let r=-2; r<2; r++) {
        const [x,y] = rear !== sideways ? [r,d] : [d,r];
        frame.set(white || r === 0 ? [250,235,200] : [240,105,20], 4*((32+y)*w+32+x));
      }
      checkPlume(frame,off,w,w,rear);
    }
    plume();
    assert.throws(() => plume({sideways:true}), /Off-axis/);
    assert.throws(() => plume({start:8}), /detached/);
    assert.throws(() => plume({white:true}), /Flat flame/);
    assert.throws(() => checkPlume(off,off,w,w,rear), /Missing/);
  }
});

const run = {map:'example',quality:'high',views:['wall']};
const good = {map:'example',quality:'high',view:'wall',peak:2,area:.001,detail:10,back:0,frames:7};

test('fixed rays follow a textured plane in either direction and reject shifted pigmentation', () => {
  const w = 960, h = 540, fov = 65, focal = h/(2*Math.tan(fov*Math.PI/360));
  function plane(angle, offset) {
    const pixels = new Uint8Array(w*h*4), c = Math.cos(angle), s = Math.sin(angle);
    for (let x=0;x<w;x++) {
      const ray = (x+.5-w/2)/focal, depth = c+s*ray;
      for (let y=0;y<h;y++) {
        const u = (ray*c-s)/depth, v = (y+.5-h/2)/(depth*focal);
        const l = 70+10*Math.cos(84*u+offset)+8*Math.sin(75*v);
        pixels.fill(l,4*(y*w+x),4*(y*w+x)+3);
      }
    }
    return aligned(pixels,w,h,fov,angle);
  }
  const base = plane(0,0);
  for (const angle of [-.05,.05]) for (const offset of [0,Math.PI]) {
    const diff = plane(angle,offset).map((v,i)=>Math.abs(v-base[i])).sort();
    const peak = diff[Math.floor(.95*diff.length)];
    assert.equal(surfaceFailures([{...good,peak}],run).length, offset ? 1 : 0);
  }
});

test('pitched probes align on the ground plane when yawing in either direction', () => {
  const w = 960, h = 540, fov = 65, focal = h/(2*Math.tan(fov*Math.PI/360)), pitch = -.7;
  function ground(angle, offset) {
    const pixels = new Uint8Array(w*h*4), c = Math.cos(angle), s = Math.sin(angle);
    for (let y=0;y<h;y++) {
      const dy = (y+.5-h/2)/focal;
      const distance = -1/(dy*Math.cos(pitch)+Math.sin(pitch));
      const z = distance*(Math.cos(pitch)-dy*Math.sin(pitch));
      for (let x=0;x<w;x++) {
        const u = distance*(x+.5-w/2)/focal;
        const l = 90+18*Math.cos(18*(u*c-z*s)+offset)+12*Math.sin(16*(u*s+z*c));
        const i = 4*(y*w+x);
        pixels[i] = pixels[i+1] = pixels[i+2] = l;
      }
    }
    return pixels;
  }
  const base = aligned(ground(0,0),w,h,fov,0,pitch);
  for (const angle of [-.05,.05]) {
    const peak = (pixels, elevation) => aligned(pixels,w,h,fov,angle,elevation)
      .map((v,i)=>Math.abs(v-base[i])).sort()[Math.floor(.95*base.length)];
    const original = ground(angle,0);
    assert.ok(peak(original,pitch) < 1, 'aligned rays must keep the same ground texture');
    assert.ok(peak(original,0) > 6, 'the same turn is not equivalent to yaw with zero pitch');
    assert.ok(peak(ground(angle,Math.PI),pitch) > 6, 'shifted ground texture must not align');
  }
});

test('missing, repeated, blank, unstable and incomplete passes fail closed', () => {
  assert.deepEqual(surfaceFailures([good],run),[]);
  for (const rows of [[],[good,good], ...[{area:.13},{back:3},{frames:6},{detail:0},{peak:NaN},
    {quality:'fast'},{map:'other'}].map(change=>[{...good,...change}])])
    assert.ok(surfaceFailures(rows,run).length);
});

test('all maps and both industrial maps on every auto preset are required', () => {
  const runs = surfaceRuns(GATE_MAPS);
  assert.deepEqual(runs.filter(r=>r.quality==='high').map(r=>r.map),GATE_MAPS);
  for (const map of ['arcade','cyber'])
    assert.deepEqual(runs.filter(r=>r.map===map && r.quality!=='ultra').map(r=>r.quality),['high','balanced','fast']);
  assert.throws(() => surfaceRuns(GATE_MAPS.filter(map=>map!=='arcade')), /incomplete surface map registry/);
});

test('discovered packs add only their own full Ultra runs and missing probes fail closed', async t => {
  const root = await mkdtemp(join(tmpdir(),'ember-packs-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const dir = new URL('material-packs/', pathToFileURL(root+sep));
  const empty = await discoverMaterialPacks(dir);
  const originals = surfaceRuns(GATE_MAPS, empty);
  assert.equal(originals.length,GATE_MAPS.length+4);
  await mkdir(dir);
  await writeFile(new URL('../package.json',dir),'{"type":"module"}');
  const profile = `export const profiles = {stone:{span:2,relief:.7,contrast:.8}};`;
  await writeFile(new URL('ridge.js',dir), profile + `export const probes = {
    face: {x:1,y:2,z:3,yaw:0}, ground: {x:2,y:1,z:0,yaw:1,pitch:-.7}
  };`);
  await writeFile(new URL('arcade.js',dir), profile + `export const procedural = true; export const probes = {floor: {x:-1,y:1,z:0,yaw:1,pitch:-.5}};`);
  await writeFile(new URL('notes.md',dir),'not an ESM module');
  const packs = await discoverMaterialPacks(dir);
  assert.deepEqual([...packs.keys()],['arcade','ridge']);
  assert.equal(packs.get('arcade').procedural,true);
  const runs = surfaceRuns(GATE_MAPS, packs);
  assert.deepEqual(runs.filter(r=>r.quality!=='ultra'), originals);
  assert.deepEqual(runs.filter(r=>r.quality==='ultra'),[
    {map:'arcade',quality:'ultra',size:'640x360',views:['floor']},
    {map:'ridge',quality:'ultra',size:'640x360',views:['face','ground']},
  ]);
  const ultra = runs.find(r=>r.map==='ridge' && r.quality==='ultra');
  assert.deepEqual(surfaceFailures([{...good, map:'ridge', quality:'ultra', view:'face'}], ultra),
    ['ridge/ultra/ground: missing capture']);
  await writeFile(new URL('harbor.js',dir), profile + `export const probes = {};`);
  await assert.rejects(discoverMaterialPacks(dir), /harbor\.js: export nonempty probes/);
});

test('game captures require the exact texture pairs in Ultra and none in High', () => {
  const pack = {profiles:{stone:{}, wood:{}}};
  const requests = new Set(['wood-surface','stone-tone','wood-tone','stone-surface'].map(key=>`/art/ridge/pbr/${key}.webp`));
  checkMaterialCapture('ridge','ultra',pack,true,requests);
  checkMaterialCapture('ridge','high',pack,false,new Set());
  assert.throws(() => checkMaterialCapture('ridge','high',pack,false,requests), /unexpected scanned materials/);
  assert.throws(() => checkMaterialCapture('ridge','ultra',pack,false,requests), /unexpected scanned materials/);
  requests.delete('/art/ridge/pbr/wood-surface.webp');
  requests.add('/art/ridge/pbr/extra-surface.webp');
  assert.throws(() => checkMaterialCapture('ridge','ultra',pack,true,requests), /unexpected scanned materials/);
});

test('procedural packs are active only in Ultra and do not request external images', () => {
  const pack = {procedural:true, profiles:{pave:{},stone:{},metal:{}}};
  const empty = new Set();
  checkMaterialCapture('cyber','ultra',pack,true,empty);
  assert.throws(() => checkMaterialCapture('cyber','ultra',pack,false,empty), /unexpected scanned materials/);
  for (const preset of ['high','balanced','fast']) {
    checkMaterialCapture('cyber',preset,pack,false,empty);
    assert.throws(() => checkMaterialCapture('cyber',preset,pack,true,empty), /unexpected scanned materials/);
  }
  const requests = [
    ['http://localhost/art/cyber/pbr/stone-tone.webp','fetch'],
    ['http://localhost/assets/other.webp?x=1','fetch'],
    ['https://example.invalid/extensionless','image'],
  ];
  for (const [url,type] of requests) {
    assert.ok(isMaterialRequest('cyber',pack,url,type));
    assert.throws(() => checkMaterialCapture('cyber','ultra',pack,true,new Set([url])), /unexpected scanned materials/);
  }
  assert.ok(!isMaterialRequest('cyber',pack,'http://localhost/icon.svg','image','http://localhost'));
  assert.ok(isMaterialRequest('cyber',pack,'https://example.invalid/icon.svg','image','http://localhost'));
  assert.ok(!isMaterialRequest('cyber',pack,'data:image/png;base64,abc','image'));
  assert.ok(!isMaterialRequest('cyber',pack,'http://localhost/src/main.js','script'));
  assert.ok(!isMaterialRequest('ridge',{profiles:{}},'http://localhost/art/ridge/sign.jpg','image'));
});

test('browser module imports without Node discovery and rejects Ultra without probes or scans', async () => {
  const code = await readFile(new URL('./sample-surface.mjs', import.meta.url),'utf8');
  // A relative import would fail from a data URL if Node discovery ran here.
  const browser = `const window = {__ember:{snapshot:() => ({scannedMaterials:false})}};\n${code}`;
  const {sampleSurface, materialPacks} = await import('data:text/javascript;base64,'+Buffer.from(browser).toString('base64'));
  assert.equal(materialPacks.size,0);
  assert.throws(() => sampleSurface('ridge','ultra'), /missing Ultra surface probes/);
  assert.throws(() => sampleSurface('ridge','ultra',{floor:{x:1,y:1,z:1,yaw:0}}), /missing Ultra scanned materials/);
});

test('lab captures legacy split and material exposures, plus original-only maps', async t => {
  globalThis.requestAnimationFrame = queueMicrotask;
  t.after(() => delete globalThis.requestAnimationFrame);
  t.mock.method(console,'log',()=>{});
  async function list(packed, groups, prefix) {
    const shots = [];
    let stop = -1, mode;
    const page = {
      goto: async url => {
        assert.equal(url, 'http://localhost/map-art.html?map=ridge&quality=high');
        return {ok:()=>true};
      },
      waitForSelector: async selector => assert.equal(selector,'#hud:not([hidden])'),
      locator: selector => {
        if (selector === '#material-error') return {isVisible:()=>!packed};
        if (selector === '#material-stops button') return {count:()=>groups.filter(g=>g==='material-stops').length};
        if (selector === '#stops button') return {count:()=>groups.length,nth:i=>({evaluate:fn=>fn({
          click:()=>{stop=i;}, textContent:`Stop ${i+1}`, parentElement:{id:groups[i]},
        })})};
        const variant = /^\[data-material-mode="(original|split|realistic)"\]$/.exec(selector)[1];
        return {evaluate:fn=>fn({click:()=>{mode=variant;}, getAttribute:()=>String(mode===variant)})};
      },
      screenshot: async ({path}) => {
        assert.ok(path.startsWith(`out/${prefix ?? 'ridge'}-${stop+1}`));
        assert.equal(mode, path.endsWith('-original.png') ? 'original' : path.endsWith('-realistic.png') ? 'realistic' : packed ? 'split' : 'original');
      },
    };
    await captureMaterialLab(page,{url:'http://localhost',map:'ridge',prefix,packed,out:'out',shots});
    return shots.map(({file,variant})=>[file,variant]);
  }
  assert.deepEqual(await list(true,['tour-stops','material-stops'],'mesa'),[
    ['mesa-1.png','split'], ['mesa-2.png','split'], ['mesa-2-original.png','original'], ['mesa-2-realistic.png','realistic'],
  ]);
  assert.deepEqual(await list(true,['tour-stops']),[
    ['ridge-1.png','split'], ['ridge-1-original.png','original'], ['ridge-1-realistic.png','realistic'],
  ]);
  assert.deepEqual(await list(false,['tour-stops']),[['ridge-1.png','original']]);
});

test('first-person report requires every pistol and glove pairing under both lights', async () => {
  const { viewmodelSamples } = await import('./sample-viewmodels.mjs');
  const inserts = {
    tactical: ['Grille', 'AmberStrip'],
    luminous: ['FrostTrim', 'BlueTrim', 'RingLip'],
    shadow: ['RedTrim', 'Vent'],
  };
  const pistol = viewmodelSamples().filter(row => row.label.startsWith('pistol/'));
  const loadouts = new Set(pistol.map(({lighting, label}) => `${lighting}/${label}`));
  assert.equal(loadouts.size, 18);
  for (const lighting of ['cyber','harbor']) for (const style of Object.keys(inserts)) for (const hand of Object.keys(inserts)) {
    const label = `pistol/${style}/${hand}`, id = `${lighting}/${label}`;
    const rows = pistol.filter(row => row.lighting === lighting && row.label === label);
    assert.deepEqual(rows.filter(row => !row.flat).map(row => row.name),
      ['equip','turn','inspect','fire','smoke','reload','aim','aim-fire','wide'], id);
    const swatches = rows.filter(row => row.flat);
    const patches = new Set(swatches.map(row => row.patch));
    assert.ok(patches.size > inserts[style].length, `${id}: missing body and glove materials`);
    for (const patch of patches) {
      assert.deepEqual(swatches.filter(row => row.patch === patch).map(row => row.name.split('/').at(-1)), ['0','15'], id);
    }
    for (const name of inserts[style])
      assert.equal(swatches.filter(row => row.name.startsWith(name + '/')).length, 2, `${id}: ${name}`);
  }
});

test('first-person gate preserves interpolated detail and rejects isolated or clustered glints', async () => {
  const { measure, unstable } = await import('./sample-viewmodels.mjs');
  const a = new Uint8Array(384*216), b = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) a[i] = i % 2 ? 190 : 10;
  b.fill(100);
  const swatch = () => measure(a,b,0,0,40,40,true);
  const pose = () => measure(a,b,0,0,384,216,false);
  assert.equal(unstable(swatch()), false);
  b[5*384+5] = 255;
  assert.equal(unstable(swatch()), true);
  assert.equal(unstable(pose()), false);
  for (let y=4; y<9; y++) b.fill(255, y*384+4, y*384+9);
  assert.equal(unstable(pose()), true);
  a.fill(0); b.fill(0);
  assert.equal(unstable(pose()), true);
});
