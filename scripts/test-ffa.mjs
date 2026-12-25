import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Scene, Vector3} from 'three';
import {arrivals, cell, gridStep, ground, motion, peak, search, topology, walk} from './ffa-space.mjs';
import {layers} from './ffa-layers.mjs';
import {eyeSlice,sceneBudget} from './ffa-vision.mjs';
import {inView, runRound, scenarios, visit} from './ffa-rounds.mjs';
import {loadLanLayout} from '../src/lan-layout.js';
import {collisionWorld} from '../src/world-kit.js';
import {gameplayFov} from '../src/sniper-scope.js';
import {SCOPE_STYLES_CSS} from '../src/scope-designs.js';
import {contrast,fitWeight,holdOut,validate} from './ffa-stats.mjs';

const bounds={minX:-10,maxX:10,minZ:-8,maxZ:8};
const step=(x,y)=>({minX:x,maxX:x+3,minZ:-2,maxZ:2,bottom:0,top:y});

test('first half-second includes acceleration and agrees with the discrete geometric series',()=>{
  for (const m of motion) {
    const a=Math.exp(-(m.height<motion[0].height ? 22 : 17)/60);
    const expected=m.speed/60*(30-a*(1-a**30)/(1-a));
    assert.equal(m.firstHalf,+expected.toFixed(3));
    assert.ok(m.firstHalf<m.speed/2);
  }
});

test('successive jumps access the third step but not an isolated tall roof',()=>{
  const world={bounds,blocks:[step(-5,.7),step(-2,1.4),step(1,2.1),step(6,3)]};
  const r=layers(world,ground(world,true),peak,gridStep);
  assert.deepEqual([r.patches,r.reached,r.multi,r.returnable,r.height],[4,3,2,3,2.1]);
});

test('diagonal movements sweep the player volume and cannot clip a corner',()=>{
  const world={bounds,blocks:[]};
  const distance=()=>{
    const g=ground(world,true,.5), i=g.findIndex(p=>p.x===0 && p.z===0);
    return search(g,i)[g.findIndex(p=>p.x===.5 && p.z===.5)];
  };
  assert.equal(distance(),Math.SQRT2);
  world.blocks.push({minX:.22,maxX:.28,minZ:.22,maxZ:.28,top:3,bottom:0});
  assert.ok(distance()>Math.SQRT2);
});

test('a traversable 0.88-wide gap can be invisible to a half-unit grid',()=>{
  const b={minX:-3,maxX:3,minZ:-3,maxZ:3};
  const block=(minX,maxX)=>({minX,maxX,minZ:-.6,maxZ:.6,bottom:0,top:3});
  const world={bounds:b,blocks:[block(-3,-.255),block(.625,3)]};
  function connected(nodes) {
    const index=z=>nodes.findIndex(p=>p.x===0 && p.z===z);
    return search(nodes,index(-2))[index(2)]>=0;
  }
  assert.equal(connected(ground(world,true,.5)),false);
  assert.equal(connected(ground(world,true)),true);
  world.blocks[1].minX=.35;
  assert.equal(connected(ground(world,true)),false);
});

test('mandatory shortest-path regions agree with removing each whole region',()=>{
  const world={bounds,blocks:[step(-2,2)]}, g=ground(world,true,.5);
  // Keep all sources, unequal occupancy, and a branch with equal shortest paths.
  const small=g.filter(p=>p.x>=-3 && p.x<=2 && p.z>=-3 && p.z<=0);
  const nodes=small.map(p=>({...p,edges:p.edges.map(i=>small.indexOf(g[i])).filter(i=>i>=0)}));
  assert.ok(nodes.length<=64);
  const [summary]=topology(nodes,42,true,.5);
  for (const region of summary.regions) {
    const banned=new Set(nodes.flatMap((p,i)=>cell(p.x,p.z)===region.key ? [i] : []));
    let lost=0,n=0;
    for (const [i] of nodes.entries()) if (!banned.has(i)) {
      const base=search(nodes,i),after=search(nodes,i,banned);
      for (const [j,d] of after.entries()) if (i!==j && !banned.has(j)) {
        n++;
        if (d<0 || d-base[j]>1e-6) lost++;
      }
    }
    assert.equal(region.required,+(lost*100/n).toFixed(3));
  }
});

test('time budgets count usable alternatives on a ring with known arc lengths',()=>{
  const nodes=[];
  for (let i=0;i<60;i++) {
    const t=(i%15)*.5;
    const [x,z]=[[t,0],[7.5,t],[7.5-t,7.5],[0,7.5-t]][Math.floor(i/15)];
    nodes.push({x:x-.5,z:z-.5,edges:[(i+59)%60,(i+1)%60]});
  }
  const [r]=topology(nodes,42,true,.5);
  // Removing the most central tile cuts out one arc, leaving a chain.
  const n=nodes.filter(p=>cell(p.x,p.z)!==cell(r.minX,r.minZ)).length;
  assert.equal(r.pairs,n*(n-1));
  assert.equal(r.lost,0);
  const delays=[];
  for (let i=0;i<n;i++) for (let j=0;j<n;j++) if (i!==j) {
    const d=Math.abs(i-j);
    delays.push(.5*(d-Math.min(d,60-d))/walk);
  }
  assert.deepEqual([r.longer,r.over05,r.over1,r.over2],
    [0,.5,1,2].map(t=>+(100*delays.filter(d=>d>t).length/delays.length).toFixed(3)));
  assert.ok(r.over05>r.over1 && r.over1>r.over2 && r.over2>0);
});

test('horizontal slice matches full mesh under world transforms and ignores transparent art',()=>{
  const scene=new Scene();
  for (const [i,name] of ['glass','bed','arch'].entries()) {
    const m=new Mesh(new BoxGeometry(1,1,1),new MeshBasicMaterial({name,transparent:!i}));
    m.position.set(0,i===1 ? 1 : 1.8,2-i*2);
    m.rotation.y=.4;
    scene.add(m);
  }
  for (const y of [1.026,1.626,2.5]) {
    const hit=eyeSlice(scene,y);
    for (const x of [0,.6,1]) {
      const a=new Vector3(x,y,5),dir=new Vector3(0,0,-1);
      const ref=new Raycaster(a,dir,0,10).intersectObjects(scene.children.slice(1),false);
      assert.equal(hit(a,dir,10),ref[0]?.object.material.name??null);
    }
  }
  const hit=eyeSlice(scene,1.4);
  assert.equal(hit({x:0,z:5},{x:0,z:-1},10),'bed');
  assert.equal(hit({x:0,z:5},{x:0,z:-1},10,'bed'),'arch');
});

test('visibility and budgets include instanced decor and material groups with draw ranges',()=>{
  const scene=new Scene(), box=new BoxGeometry();
  const mats=box.groups.map((_,i)=>new MeshBasicMaterial({name:'side'+i}));
  const booth=new InstancedMesh(box,mats,2);
  booth.position.y=1;
  booth.setMatrixAt(0,new Matrix4().makeTranslation(-2,0,0));
  booth.setMatrixAt(1,new Matrix4().makeTranslation(2,0,0));
  scene.add(booth);
  assert.deepEqual(sceneBudget(scene),{batches:6,triangles:24});
  for(const x of [-2,2])assert.equal(eyeSlice(scene,1)({x,z:3},{x:0,z:-1},4),'side4');
  box.setDrawRange(0,24);
  assert.deepEqual(sceneBudget(scene),{batches:4,triangles:16});
  assert.equal(eyeSlice(scene,1)({x:2,z:3},{x:0,z:-1},4),null);
});

test('FOV transition and default circular overlay constrain only the corresponding observation',()=>{
  assert.equal(gameplayFov('rifle',0),65);
  assert.equal(gameplayFov('rifle',1),48);
  assert.equal(gameplayFov('sniper',1),18);
  assert.equal(gameplayFov('sniper',.5),41.5);
  const p={x:0,y:0,z:0,yaw:0,pitch:0,weapon:'sniper',aim:true,arms:{ads:1}};
  const q={x:1.5,y:0,z:-10};
  assert.ok(inView(p,q,true) && !inView(p,q));
  assert.ok(inView(p,{...q,x:0}));
  assert.ok(!inView(p,{...q,z:10},true));
  // The default luminous style overrides the generic 88% shell.
  assert.match(SCOPE_STYLES_CSS,/\.eq-scope-luminous-shell\s*\{\s*width: min\(90vh, 90vw\)/);
  const half=10*Math.tan(9*Math.PI/180);
  assert.ok(inView(p,{...q,x:.89*half}));
  assert.ok(!inView(p,{...q,x:.91*half}));
});

test('a one-sample tile crossing is not a return',()=>{
  const track={triples:0,returns:0};
  for (const key of 'AABAACCAADD') visit(track,key);
  assert.deepEqual([track.returns,track.triples],[1,2]);
});

test('bootstrap pairs games by seed and excludes missing observations in pairs',()=>{
  const left=[{seed:1,x:3},{seed:2,x:100},{seed:3,x:null}];
  const right=[{seed:2,x:98},{seed:1,x:1},{seed:3,x:8}];
  assert.deepEqual(contrast(left,right,'x'),{n:2,delta:-2,low:-2,high:-2});
  assert.throws(()=>contrast(left,right.slice(1),'x'));
});

test('total variation fit uses only other registered layouts and never learns from the candidate',()=>{
  const tiles=(id,w)=>[1,-1].map(sign=>({id,scenario:'7R',area:.5,flow:.5+sign*.25,
    arrival:.5+sign*.25,short:.5,long:.5,dwell:.5+sign*.25*w}));
  const regions=[...tiles('a',.25),...tiles('b',.75),...tiles('draft',0)];
  const stats=['a','b','draft'].map(id=>({id,scenario:'7R'}));
  holdOut(stats,regions,new Set(['a','b']));
  assert.deepEqual(stats.map(r=>r.arrivalWeight),[.75,.25,.25]);
  assert.equal(stats[0].arrivalHeldTV,.125);
  assert.equal(stats[0].shortHeldTV,null);
  assert.equal(fitWeight(tiles('x',1.5)),1);
  assert.equal(fitWeight([]),null);
});

test('spawn-time priors conserve probability and single-round error includes ungridded slivers',()=>{
  const w={bounds,blocks:[step(-1,2)],spawnPoints:[{x:-7.12,z:0},{x:8,z:-3}]};
  const weights=[...arrivals(w,ground(w,true)).values()];
  for (const field of ['short','arrival','long']) {
    assert.ok(Math.abs(weights.reduce((a,r)=>a+r[field],0)-1)<1e-10);
  }
  const row={id:'map',scenario:'7R'};
  const [result]=validate([{row,observed:new Map([['0,0',.75],['1,0',.25]])}],
    [{...row,column:0,line:0,area:1,predicted:null}]);
  assert.equal(result.areaTV,.25);
  assert.equal(result.predictedTV,null);
});

test('scripted seats leave staging and can interact with each other in a full lobby',async()=>{
  const world=await loadLanLayout('garden');
  const {row}=runRound(world,scenarios.find(s=>s.name==='10M'),101);
  assert.ok(row.seatPairs>0 && row.seatShots>0 && row.windows>0);
});

test('a full round with no respawns contributes zero pace but no invented respawn rates',()=>{
  // Three isolated stalls keep this fixture independent of AI and level tuning.
  const bounds={minX:-2.32,maxX:2.32,minZ:-.32,maxZ:.32};
  const blocks=[-2,0].map(x=>({minX:x+.32,maxX:x+1.68,minZ:-1,maxZ:1,top:3,bottom:0}));
  const spawnPoints=[-2,0,2].map(x=>({x,z:0,yaw:0}));
  const world={bounds,blocks,spawnPoints,...collisionWorld(blocks,bounds)};
  const {row}=runRound(world,scenarios.find(s=>s.name==='3AI'),113);
  assert.equal(row.windows,0);
  assert.equal(row.tempo,0);
  assert.equal(row.dead3,null);
  assert.equal(row.quiet3,null);
  assert.ok(row.still>0);
});

test('FFA gate rejects occluding decor, a severed alternate path and missing or unhealthy rounds',async()=>{
  const {checkFFA}=await import('./gate-ffa.mjs');
  const space={ground:30000,connected:30000,area:1875,turn:97,spawns:16,linked:16,botClear:16,front4:16,
    spawnMax:36,reached:4,returnable:4,stand:30,far:14,multi7:33,batches:60,triangles:100000};
  const routes=[42,73].flatMap(seed=>[0,3].map(offset=>({seed,offset,minX:0,minZ:0,meanWalk:6,
    detour:1.04,share:3,lost:0,over1:1})));
  const vision=[0,1].map(crouch=>({crouch,open:1000,closed:5000,visualOnly:10,solidOnly:20,
    checkOpen:2000,checkVisual:10,material:'planter'}));
  const rounds=['3AI','7R','7S','10M'].flatMap(scenario=>[101,102,103,104].map(seed=>({
    scenario,seed,tempo:scenario==='3AI'?9:45,returns:16,quiet3:10,dead3:8})));
  const verify=()=>checkFFA({space,routes,vision,rounds});
  assert.deepEqual(verify(),[]);
  vision[0].visualOnly=420;
  vision[1].checkOpen=0;
  routes[3].lost=.5;
  space.returnable--;
  space.turn=NaN;
  rounds.pop();
  for(const r of rounds)if(r.scenario==='7S')r.dead3=32;
  const issues=verify().join('\n');
  for(const key of ['planter','continuous','disconnected','returnable','turn','10M','7S'])assert.ok(issues.includes(key),key);
});

test('FFA gate grand tier supports >2x maps while blocking small maps from gaming relaxed travel/tempo',async()=>{
  const {checkFFA,GRAND_MIN_FOOTPRINT_SQM}=await import('./gate-ffa.mjs');
  const bounds={minX:-52,maxX:52,minZ:-44,maxZ:44};
  assert.ok((bounds.maxX-bounds.minX)*(bounds.maxZ-bounds.minZ)>=GRAND_MIN_FOOTPRINT_SQM);
  const space={ground:104000,connected:104000,area:6500,turn:96,spawns:24,linked:24,botClear:24,front4:23,
    spawnMax:28,reached:8,returnable:8,stand:16,far:12,multi7:22,batches:168,triangles:260000};
  const routes=[42,73].flatMap(seed=>[0,3].map(offset=>({seed,offset,minX:0,minZ:0,meanWalk:11.2,
    detour:1.09,share:3.1,lost:0,over1:2.4})));
  const vision=[0,1].map(crouch=>({crouch,open:1000,closed:5000,visualOnly:12,solidOnly:15,
    checkOpen:2000,checkVisual:18,material:'World / stone'}));
  const rounds=['3AI','7R','7S','10M'].flatMap(scenario=>[101,102,103,104].map(seed=>({
    scenario,seed,tempo:scenario==='3AI'?3.5:scenario==='10M'?26:16,returns:18,quiet3:72,dead3:6})));
  assert.deepEqual(checkFFA({space,routes,vision,rounds,bounds},'grand'),[]);
  // Arena tier must still reject grand-scale area and walk times.
  assert.ok(checkFFA({space,routes,vision,rounds,bounds},'arena').some(e=>e.includes('walkable area')));
  // Unknown tier fails closed.
  assert.ok(checkFFA({space,routes,vision,rounds,bounds},'mega').some(e=>e.includes('unknown FFA scale')));
  // Small arena cannot claim grand tier to bypass arena thresholds.
  const smallBounds={minX:-30,maxX:30,minZ:-27.8,maxZ:27.8};
  const smallErrors=checkFFA({space:{...space,area:2400,spawns:12,linked:12,botClear:12,front4:12},routes,vision,rounds,bounds:smallBounds},'grand').join('\n');
  for(const key of ['grand footprint area','walkable area','spawns'])assert.ok(smallErrors.includes(key),key);
  // Universal invariants stay unrelaxed on grand tier.
  const brokenVision=[{...vision[0],visualOnly:250},vision[1]];
  const brokenRounds=rounds.map(r=>r.scenario==='7R'?{...r,dead3:25}:r);
  const strictErrors=checkFFA({space:{...space,batches:240},routes,vision:brokenVision,rounds:brokenRounds,bounds},'grand').join('\n');
  for(const key of ['map batches','visual-only','dead within 3s'])assert.ok(strictErrors.includes(key),key);
});

