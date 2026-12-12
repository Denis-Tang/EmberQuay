import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {loadLanWorld} from '../server/lan-world.mjs';
import {loadDistrict} from '../src/districts.js';
import {playerFits, stepPlayer} from '../src/player-collision.js';
import {GATE_MAPS} from './gate-maps.mjs';
import {scoreAudit} from './score-art-audit.mjs';
import {check2kLoad} from './check-2k-load.mjs';

const helpers = () => import('./isolated-gates.mjs');
const fixtures = () => import('./isolated-sites.mjs');

test('gate selection defaults to the registry and rejects ambiguous filters', async () => {
  const {gateArgs} = await helpers();
  const parse = (...args) => gateArgs({args}).maps;
  assert.deepEqual(parse(), GATE_MAPS);
  assert.deepEqual(parse('--map=all'), GATE_MAPS);
  assert.deepEqual(parse('--maps','garden,ridge'), ['garden','ridge']);
  assert.deepEqual(parse('--map','ruins'), ['ruins']);
  assert.deepEqual(gateArgs({args:['--map','both'], legacyBoth:true}).maps, ['harbor','cyber']);
  for (const args of [['--maps','moon'], ['--maps','ridge,ridge'], ['--map','cyber','--maps','garden'],
    ['--map=cyber','--map=harbor'], ['--maps']]) assert.throws(() => parse(...args));
});

test('scoring CLI includes all missing baselines, blocks them and honors subsets', async () => {
  const {status,stdout} = spawnSync(process.execPath, ['scripts/score-art-audit.mjs','--root','scripts'], {encoding:'utf8'});
  assert.equal(status,2);
  const report = JSON.parse(stdout);
  assert.deepEqual(report.scorecards.map(c=>c.map), GATE_MAPS);
  for (const card of report.scorecards) {
    assert.equal(card.status,'blocked');
    assert.equal(card.trialStatus,'blocked');
    assert.equal(card.score,null);
    assert.match(card.reason,/无基线/);
  }
  const one = await scoreAudit({root:'scripts', maps:'ridge'});
  assert.deepEqual(one.scorecards.map(c=>c.map), ['ridge']);
  assert.equal(one.trialStatus,'blocked');
});

test('OS trace selection requires every requested map and keeps the original ratios', () => {
  const setup = {machine:'fixture', gpu:'fixture', driver:'fixture', browser:'fixture', sampler:'fixture',
    preset:'high', viewport:[2560,1440], targetFps:60};
  const sample = n => ({seconds:12, fps:60, cpuMsPerSecond:n, gpuMsPerSecond:n});
  const pairs = Array.from({length:3},()=>({reference:sample(2),candidate:sample(1)}));
  const trace = {setup,maps:{ridge:pairs}};
  assert.deepEqual(Object.keys(check2kLoad(trace,'ridge')), ['ridge']);
  assert.throws(()=>check2kLoad(trace,'ridge,ruins'),/ruins/);
  trace.maps = Object.fromEntries(GATE_MAPS.map(id=>[id,structuredClone(pairs)]));
  assert.deepEqual(Object.keys(check2kLoad(trace,'all')), GATE_MAPS);
  delete trace.maps.ruins;
  assert.throws(()=>check2kLoad(trace),/ruins/);
  trace.maps.ruins=structuredClone(pairs);
  trace.maps.garden[2].candidate.cpuMsPerSecond = 1.01;
  assert.throws(()=>check2kLoad(trace,'all'), /garden #3/);
});

test('2K plan preserves three alternating paired trials and independent FPS/P95 checks', async()=>{
  const {trials2k,misses2k}=await helpers();
  const plan=trials2k(GATE_MAPS);
  assert.equal(plan.length,6*GATE_MAPS.length);
  for(const map of GATE_MAPS)assert.deepEqual(plan.filter(p=>p.map===map).map(p=>[p.trial,p.reference]),
    [[1,true],[1,false],[2,false],[2,true],[3,true],[3,false]]);
  const frames=plan.map(p=>({...p,fps:p.reference?30:120,p95Ms:1000/120}));
  assert.deepEqual(misses2k(frames),[]);
  frames[1].fps=119.99;
  frames.at(-1).p95Ms+=.001;
  assert.deepEqual(misses2k(frames),[frames[1],frames.at(-1)]);
});

test('speed gate requires all segments, steady heading and no collisions',async()=>{
  const {speedPass}=await helpers();
  const player={speed:5.35,maxHeadingDeviationDeg:2};
  const ai={speedSegments:Array.from({length:3},()=>({differencePercent:5})),collisions:[]};
  assert.ok(speedPass(player,ai));
  assert.ok(!speedPass({...player,speed:5},ai));
  assert.ok(!speedPass({...player,maxHeadingDeviationDeg:2.01},ai));
  assert.ok(!speedPass(player,{...ai,collisions:[{}]}));
  ai.speedSegments[0].differencePercent=5.01;
  assert.ok(!speedPass(player,ai));
  ai.speedSegments.shift();
  assert.ok(!speedPass(player,ai));
});

test('existing placements and art targets are stable', async () => {
  const {lane,artSite,westWall} = await fixtures();
  assert.deepEqual(await lane('cyber'), {x:.9,z:22,enemyZ:17,pitch:-.12});
  assert.deepEqual(await lane('harbor'), {x:.1,z:25.5,enemyZ:21.5,pitch:-.10});
  assert.deepEqual((await artSite('harbor')).targets,[[-12.05,7.28],[-12.5,7.5],[-11.65,7.8]]);
  assert.deepEqual((await artSite('cyber')).targets,[[20.8,10.4],[20.28,10.75],[20.1,10.2]]);
  const wall = await westWall('harbor');
  assert.deepEqual([wall.x,wall.z],[-8.71,25.12]);
});

function visible(world, a, b) {
  const dx=b.x-a.x, dy=1.21-(a.y??1.626), dz=b.z-a.z, length=Math.hypot(dx,dy,dz);
  assert.equal(world.impact({...a,y:a.y??1.626},{x:dx/length,y:dy/length,z:dz/length},length),null);
}
for (const id of GATE_MAPS) test(id+' legal placements, camera rays and cylinder contact', async () => {
  const {lane,artSite,westWall,walkYaw,laneTarget} = await fixtures();
  const world = await loadLanWorld(id), {defaultSpawn,shots} = await loadDistrict(id);
  const p = await lane(id);
  const fit = (x,z) => assert.ok(playerFits(world,x,0,z) && !world.blocked(x,z,.32), JSON.stringify({id,x,z}));
  for (const d of [0,1.35,3.35,6.3,7,p.z-p.enemyZ]) {
    fit(p.x,p.z-d);
    visible(world,p,{x:p.x,z:p.z-d});
  }
  const yaw = walkYaw(world,defaultSpawn);
  for (let i=0;i<=36;i++) fit(defaultSpawn.x-Math.sin(yaw)*i/4,defaultSpawn.z-Math.cos(yaw)*i/4);
  const wall = await westWall(id);
  const state={x:wall.x,z:wall.z,y:0,vx:-5.35,vz:0,vy:0,crouch:0,grounded:true};
  assert.ok(playerFits(world,state.x,0,state.z));
  stepPlayer(world,state,.67,false);
  assert.ok(Math.abs(state.x-wall.contact)<.004 && wall.x-wall.contact>.5);
  if (id==='harbor'||id==='cyber') return;
  for (const angle of [0,-150*.00176]) for (let d=0;d<=6.25;d+=.25) fit(p.x-d*Math.sin(angle),p.z-d*Math.cos(angle));
  for (const [dx,d] of [[.18,2.9],[1.52,4.6]]) {
    fit(p.x+dx,p.z-d);
    visible(world,p,{x:p.x+dx,z:p.z-d});
  }
  const site=await artSite(id);
  assert.deepEqual(site.pose,shots[site.shot]);
  for(const [x,z] of [...site.targets,laneTarget(shots.lane)]) {
    fit(x,z);
    visible(world,shots.lane,{x,z});
  }
});

test('replay raster connects every spawn and keeps the authored Night Tide corridors',async()=>{
  const {paths}=await fixtures();
  for (const id of GATE_MAPS) {
    const world=await loadLanWorld(id);
    const layout={...world,spawns:world.spawnPoints};
    assert.equal(paths(layout,id),world.spawnPoints.length);
    assert.throws(()=>paths({...layout,spawns:layout.spawns.slice(0,7)},id));
  }
});

test('LAN scenarios have opposed, clear or occluded sightlines and enough samples per selection', async () => {
  const {lanCases} = await fixtures();
  for (const id of GATE_MAPS) {
    const cases=await lanCases([id]), world=await loadLanWorld(id);
    assert.ok(cases.every(c=>c.map===id));
    const open=cases.find(c=>c.winner!==undefined);
    assert.ok(open.pulses*2>=30);
    assert.ok(cases.some(c=>c.wall));
    for (const c of cases.filter(c=>c.spawns)) for (const [i,p] of c.spawns.entries()) {
      const other = c.spawns[1-i];
      assert.ok(playerFits(world,p.x,0,p.z));
      assert.equal(p.x,other.x);
      const dir = {x:0,y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)};
      const hit = world.impact({...p,y:1.626},dir,Math.abs(p.z-other.z)/Math.abs(dir.z));
      assert.equal(Boolean(hit),!!c.wall,c.label);
      if (c.wall) assert.ok(1.626+dir.y*hit.distance<1.6 && 1.626+dir.y*hit.distance>1);
      else for(let dz=-2;dz<=2;dz+=.125) assert.ok(playerFits(world,p.x,0,p.z+dz));
    }
  }
  const all=await lanCases(GATE_MAPS);
  assert.equal(new Set(all.map(c=>c.label)).size,all.length);
  for (const label of ['C1-cyber','C2-harbor','C3-wall','C4-results','C5-drop-in']) assert.ok(all.some(c=>c.label===label));
});

test('LAN activation waits for actual spawns on both peers and for protection to expire',async()=>{
  const {entered}=await helpers();
  const {createMatch}=await import('../server/match.mjs');
  const {BUTTONS}=await import('../src/lan-movement.js');
  for(const {map,spawns} of await (await fixtures()).lanCases(GATE_MAPS)){
    if(!spawns)continue;
    const players=['a','b'].map(id=>({id,name:id}));
    const match=createMatch(await loadLanWorld(map),{players,initialSpawns:spawns});
    const ready=()=>match.snapshot().players.every(entered);
    assert.ok(match.snapshot().players.every(p=>p.staged));
    assert.ok(!ready());
    for(const [i,p] of players.entries())assert.ok(match.input(p.id,{
      ...Object.fromEntries(BUTTONS.map(k=>[k,false])),seq:0,active:true,weapon:'rifle',...spawns[i]}));
    assert.ok(!ready());
    match.step(1.3);
    assert.ok(ready());
    assert.deepEqual(match.snapshot().players.map(p=>[p.x,p.z]),spawns.map(p=>[p.x,p.z]));
  }
});

test('sample minima, per-map latency and crouch coverage cannot pass on empty data',async()=>{
  const {latencySummary,crouchSummary}=await helpers();
  const samples=Array.from({length:32},()=>({networkMs:20,visibleRadarMs:149}));
  assert.equal(latencySummary(samples,150).pass,true);
  assert.equal(latencySummary(samples.slice(0,29),150).pass,false);
  samples[0].visibleRadarMs=samples[1].visibleRadarMs=151;
  assert.equal(latencySummary(samples,150).pass,false);
  const ok={status:'recorded',horizontalError:.12};
  assert.equal(crouchSummary([],[]).status,'blocked');
  assert.equal(crouchSummary([ok],[]).status,'recorded');
  assert.equal(crouchSummary([ok],['error']).status,'blocked');
  assert.equal(crouchSummary([ok,{id:2,status:'blocked'}],[]).status,'partial');
});
