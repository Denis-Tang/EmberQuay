import assert from 'node:assert/strict';
import { rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { GATE_MAPS } from './gate-maps.mjs';
import { materialPacks, surfaceRuns } from './sample-surface.mjs';
import { cyberArtRuns, cyberStages } from './cyber-art.mjs';
import { LIMITS } from './comfort-metrics.mjs';
import { planShards, renderer, revision as currentRevision } from './gate-shards.mjs';
import { localPlan, runLocal } from './gate-local.mjs';
import { verifyShards } from './verify-shards.mjs';
import { viewmodelSamples } from './sample-viewmodels.mjs';

test('balanced plan covers each full run once, including a new district', () => {
  for (const maps of [GATE_MAPS, [...GATE_MAPS, 'new-map']]) {
    const plan = planShards(maps);
    assert.deepEqual(plan, planShards(maps));
    assert.ok(plan.length + 2 <= 15); // Only logic and FFA overlap render.
    assert.equal(new Set(plan.map(s => s.id)).size, plan.length);
    assert.ok(plan.every(s => s.minutes > 0 && s.runs.length));
    // Budget per shard, warm-up included. The largest single run (arcade high
    // surface, about 5.3 minutes) cannot be split without changing its sequence.
    if (maps === GATE_MAPS) assert.ok(plan.every(s => s.minutes <= 6));
    const runs = plan.flatMap(s => s.runs);
    const byGate = gate => runs.filter(r => r.gate === gate);
    assert.deepEqual(byGate('comfort').map(r => r.map).sort(), [...maps].sort());
    assert.deepEqual(byGate('cyber-art').map(({map,quality,size})=>({map,quality,size}))
      .sort((a,b)=>a.quality.localeCompare(b.quality) || a.map.localeCompare(b.map)),cyberArtRuns());
    assert.equal(byGate('viewmodel').length, 1);
    const key = r => [r.map, r.quality, ...r.views].join('/');
    assert.deepEqual(byGate('surface').map(key).sort(), surfaceRuns(maps).map(key).sort());
  }
});

test('four scan packs fit the same shard budget without dropping or splitting any run', () => {
  const original = new Map(materialPacks);
  const probes = Object.fromEntries(['wall','paving','trim','ground'].map(x => [x,{x:0,y:1,z:0,yaw:0}]));
  try {
    materialPacks.clear();
    for (const id of ['harbor','ridge','ruins']) materialPacks.set(id,{probes});
    const before = planShards();
    materialPacks.set('garden',{probes});
    const plan = planShards();
    assert.equal(plan.length, 11);
    assert.ok(plan.every(s => s.runs.length && s.minutes <= 6));
    assert.deepEqual(plan, planShards());
    const keys = runs => runs.map(run => JSON.stringify(run)).sort();
    const garden = {gate:'surface',size:'640x360',quality:'ultra',map:'garden',views:Object.keys(probes)};
    assert.deepEqual(keys(plan.flatMap(s => s.runs)), keys([...before.flatMap(s => s.runs), garden]));
  } finally {
    materialPacks.clear();
    for (const [id, pack] of original) materialPacks.set(id,pack);
  }
});

test('all Ultra packs require at most 12 render shards and both cyber art presets are mandatory', () => {
  const original = new Map(materialPacks);
  const probes = {pave:{},stone:{},metal:{}};
  try {
    materialPacks.clear();
    for (const id of GATE_MAPS) materialPacks.set(id,{probes,procedural:id==='arcade'||id==='cyber'});
    const plan = planShards();
    assert.ok(plan.length <= 12, `expected <= 12 shards, got ${plan.length}`);
    assert.ok(plan.every(s=>s.runs.length && s.minutes<=6));
    const expectedTenths = GATE_MAPS.includes('vespera') ? 685 : 627;
    assert.equal(Math.round(plan.reduce((sum,s)=>sum+s.minutes,0)*10),expectedTenths);
    for (const quality of ['high','ultra']) {
      const shards=plan.filter(s=>s.runs.some(r=>r.gate==='cyber-art' && r.quality===quality));
      assert.equal(shards.length,1);
      assert.deepEqual(shards[0].runs.filter(r=>r.gate==='cyber-art' && r.quality===quality).map(r=>r.map),['arcade','cyber']);
    }
    const files=evidence();
    assert.equal(verifyShards(files,revision)['cyber-art'],16);
    const shard=files.find(s=>s.runs.some(r=>r.gate==='cyber-art' && r.quality==='ultra'));
    assert.ok(verifyShards([shard],revision,{partial:[shard.id]})['cyber-art']>=8);
    const run=shard.runs.find(r=>r.gate==='cyber-art' && r.quality==='ultra');
    const gone=run.rows.pop();
    assert.throws(()=>verifyShards([shard],revision,{partial:[shard.id]}),new RegExp(`${run.map}/ultra/${gone.view} missing`));
    run.rows.push({...gone,quality:'high'});
    assert.throws(()=>verifyShards(files,revision),/misplaced samples for cyber-art/);
  } finally {
    materialPacks.clear();
    for (const [id,pack] of original) materialPacks.set(id,pack);
  }
});

// Tests never change this process's priority or processor affinity.
const noLimit = () => {};
const revision = {sha:'a'.repeat(40), tree:'b'.repeat(40), run:'42-1'};
const poses = viewmodelSamples();
function fixture({gate, map, quality, views}) {
  if (gate === 'surface') return views.map(view =>
    ({map, quality, view, frames:7, peak:1, area:0, back:0, detail:10, worst:0}));
  if (gate === 'comfort') return ['spawn','lane','facade', ...(map === 'cyber' ? ['turbine'] : [])].flatMap(view =>
    ['still','pan','turn'].map(motion => ({map, view, motion, metrics:{...LIMITS}})));
  if (gate === 'viewmodel') return poses.map(p => ({...p, spikes:0, samples:p.flat ? 1296 : 500, local:0, peak:1}));
  return [
    {map, quality, view:'arrival', metrics:{glare:.01, edges:.02, glow:.05, shadow:.4, pink:.1, blue:.1,
      amber:.1, teal:.1, magenta:0, ...cyberStages[map].landmarks}},
    ...['near','mid','far'].map(view => ({map, quality, view, metrics:{area:.6, headArea:.1, bodyContrast:.6, headContrast:.6}})),
  ];
}
function evidence() {
  return planShards().map(({id, runs}) => ({
    id, ...revision, chromium:'158.0.1.2', renderer:structuredClone(renderer),
    runs:runs.map(run => ({...run, rows:fixture(run)})),
  }));
}
const rows = (files, gate) => files.flatMap(f => f.runs).find(r => r.gate === gate).rows;

test('local workers collect each shard once and verify local evidence with the full CLI', async t => {
  const stamp = Date.now();
  t.mock.method(Date, 'now', () => stamp);
  const dir = join('.cache', 'gate-local-' + stamp);
  const current = {...currentRevision(), run:'local'};
  const files = evidence();
  const started = [];
  let active = 0, peak = 0;
  await runLocal(['--jobs', '2'], async args => {
    if (!started.length) t.after(() => rmSync(dir, {recursive:true}));
    const id = args[5], path = join(dir, id + '.json');
    assert.deepEqual(args.slice(1), ['run', 'shots', '--', '--shard', id, '--evidence', path]);
    started.push(id);
    peak = Math.max(peak, ++active);
    await setImmediate();
    writeFileSync(path, JSON.stringify({...files.find(f => f.id === id), ...current}), {flag:'wx'});
    active--;
  }, noLimit);
  assert.equal(peak, 2);
  assert.deepEqual(started, files.map(f => f.id));
  await assert.rejects(runLocal(['--jobs', '1'], assert.fail, noLimit), {code:'EEXIST'});
});

test('local failure reports the shard immediately, drains active work and starts no more', async t => {
  const events = [];
  t.mock.method(console, 'error', message => events.push(message));
  await assert.rejects(runLocal(['--jobs', '2'], async args => {
    const id = args[5];
    events.push(id);
    if (id === 's1') {
      t.after(() => rmdirSync(dirname(args[7])));
      throw Error('capture failed');
    }
    await setImmediate();
    events.push('finished ' + id);
  }, noLimit), /collection failed/);
  assert.match(events[2], /^s1 failed .*capture failed/);
  assert.deepEqual(events, ['s1', 's2', events[2], 'finished s2']);
});

test('local worker count must be a positive integer', async () => {
  for (const jobs of ['0', '-1', '1.5', 'NaN', 'Infinity']) {
    await assert.rejects(runLocal(['--jobs=' + jobs], assert.fail, noLimit), /positive integer/);
  }
});

test('local CPU cap sets processors and default concurrency; bad values fail', () => {
  const plan = args => { const {cpu, processors, jobs, partial} = localPlan(args, 32); return {cpu, processors, jobs, partial}; };
  assert.deepEqual(plan([]), {cpu:50, processors:16, jobs:2, partial:false});
  assert.deepEqual(plan(['--cpu', '25']), {cpu:25, processors:8, jobs:1, partial:false});
  assert.deepEqual(plan(['--cpu', '100']), {cpu:100, processors:32, jobs:4, partial:false});
  assert.deepEqual(plan(['--cpu', '1']), {cpu:1, processors:1, jobs:1, partial:false});
  assert.deepEqual(plan(['--cpu', '50', '--jobs', '3']), {cpu:50, processors:16, jobs:3, partial:false});
  for (const cpu of ['0', '101', '-5', 'abc', 'NaN', '', '1.6', '50.0', ' 50', '1e1']) assert.throws(() => localPlan(['--cpu=' + cpu], 32), /percentage/);
});

test('local shard selection keeps plan order and rejects unknown or repeated ids', () => {
  const ids = planShards().map(s => s.id);
  const pick = localPlan(['--shard', `${ids[3]},${ids[0]}`], 32);
  assert.deepEqual(pick.shards.map(s => s.id), [ids[0], ids[3]]);
  assert.equal(pick.partial, true);
  assert.equal(localPlan(['--shard', ids.join(',')], 32).partial, false);
  for (const bad of ['s99', `${ids[0]},${ids[0]}`, '', `${ids[0]},`]) assert.throws(() => localPlan(['--shard', bad], 32), /--shard/);
});

test('local run applies the cap before collecting and verifies a partial run as partial', async t => {
  const stamp = Date.now() + 1;
  t.mock.method(Date, 'now', () => stamp);
  const dir = join('.cache', 'gate-local-' + stamp);
  const current = {...currentRevision(), run:'local'};
  const id = planShards().find(s => s.runs.some(r => r.gate === 'comfort')).id;
  const file = evidence().find(f => f.id === id);
  const calls = [];
  const logs = [];
  t.mock.method(console, 'log', (...args) => logs.push(args.join(' ')));
  await runLocal(['--cpu', '25', '--shard', id], async args => {
    // Register cleanup only once runLocal has created this run's own directory.
    if (!calls.some(c => c.startsWith('capture'))) t.after(() => rmSync(dir, {recursive:true}));
    calls.push('capture ' + args[5]);
    writeFileSync(args[7], JSON.stringify({...file, ...current}), {flag:'wx'});
  }, async cpu => calls.push('limit ' + cpu));
  assert.equal(calls[0], 'limit 25');
  assert.deepEqual(calls.slice(1), ['capture ' + id]);
  assert.ok(logs.some(l => /Partial run/.test(l)));
});

test('partial evidence is judged with full per-map rules but never passes as the full matrix', () => {
  const pick = files => files.filter(f => f.runs.some(r => r.gate === 'comfort')).slice(0, 1);
  const [id] = pick(evidence()).map(f => f.id);
  const other = planShards().map(s => s.id).find(x => x !== id);
  assert.ok(verifyShards(pick(evidence()), revision, {partial:[id]}).comfort > 0);
  assert.throws(() => verifyShards(pick(evidence()), revision), /Missing shards/);
  // Every requested shard must be present: a capture that left no file cannot pass.
  assert.throws(() => verifyShards(pick(evidence()), revision, {partial:[id, other]}), /does not match/);
  assert.throws(() => verifyShards([], revision, {partial:[id]}), /does not match/);
  for (const bad of [[], [id, id], ['s99'], true]) assert.throws(() => verifyShards(pick(evidence()), revision, {partial:bad}), /planned shard ids/);
  for (const change of [
    f => rows(f, 'comfort')[0].metrics.exposureJump = .19,
    f => rows(f, 'comfort').pop(),
    f => { const r = rows(f, 'comfort'); r[1] = r[0]; },
    f => f[0].sha = 'c'.repeat(40),
    f => f.push(f[0]),
  ]) {
    const files = pick(evidence());
    change(files);
    assert.throws(() => verifyShards(files, revision, {partial:[id]}));
  }
});

test('complete JSON evidence passes in any shard order, including the extra turbine sequences', () => {
  const files = JSON.parse(JSON.stringify(evidence().reverse()));
  const counts = verifyShards(files, revision);
  assert.equal(counts.comfort, GATE_MAPS.length * 9 + 3);
  assert.equal(counts.surface, surfaceRuns(GATE_MAPS).flatMap(r => r.views).length);
});

for (const [reason, change] of Object.entries({
  'missing shard': files => files.pop(),
  'duplicate shard': files => files.push(files[0]),
  'unknown shard': files => files[0].id = 'extra',
  'missing run': files => files[0].runs.pop(),
  'wrong sha': files => files[0].sha = 'c'.repeat(40),
  'wrong tree': files => files[1].tree = 'd'.repeat(40),
  'old attempt': files => files.forEach(f => f.run = '42-0'),
  'mixed Chromium': files => files[1].chromium = '159.0.0.2',
  'renderer mismatch': files => files[0].renderer.deviceScaleFactor = 2,
  'wrong viewport': files => files[0].runs[0].size = '1x1',
  'swapped shards': files => [files[0].runs, files[1].runs] = [files[1].runs, files[0].runs],
  'surface threshold': files => rows(files,'surface')[0].area = .13,
  'comfort threshold': files => rows(files,'comfort')[0].metrics.exposureJump = .19,
  'cyber-art threshold': files => rows(files,'cyber-art')[0].metrics.glare = .1,
  'viewmodel threshold': files => rows(files,'viewmodel')[0].spikes = 9999,
  'invalid viewmodel metrics': files => rows(files,'viewmodel')[0].spikes = null,
  'repeated pose': files => {
    const poses = rows(files, 'viewmodel');
    poses[1] = poses[0];
  },
})) test('rejects ' + reason, () => {
  const files = evidence();
  change(files);
  assert.throws(() => verifyShards(files, revision));
});

test('first-person shard rejects a missing sidearm pose, a flaring flow insert and an unstable ADS shot', () => {
  const id = planShards().find(s => s.runs.some(r => r.gate === 'viewmodel')).id;
  const files = () => evidence().filter(f => f.id === id);
  const check = f => verifyShards(f, revision, {partial:[id]});
  assert.ok(check(files()).viewmodel > 0);
  const sidearm = row => row.label === 'pistol/luminous/shadow' && row.lighting === 'harbor';

  const missing = files();
  const samples = rows(missing, 'viewmodel');
  const index = samples.findIndex(row => sidearm(row) && row.name === 'smoke');
  assert.ok(index >= 0);
  samples.splice(index, 1);
  assert.throws(() => check(missing), /Missing viewmodel sample.*pistol\/luminous\/shadow.*smoke/);

  const flash = files();
  Object.assign(rows(flash, 'viewmodel').find(row => sidearm(row) && row.name === 'aim-fire'), {spikes:17, local:17, peak:70});
  assert.throws(() => check(flash), /Invalid or unstable viewmodel sample.*pistol\/luminous\/shadow.*aim-fire/);

  const flow = files();
  Object.assign(rows(flow, 'viewmodel').find(row => sidearm(row) && row.flat && row.name.startsWith('RingLip/')),
    {spikes:1, local:1, peak:65});
  assert.throws(() => check(flow), /Invalid or unstable viewmodel sample.*pistol\/luminous\/shadow.*RingLip/);
});

for (const gate of ['surface','comfort','cyber-art','viewmodel']) {
  test(gate + ' rejects a missing sample and a duplicate replacing another sample', () => {
    const files = evidence(), samples = rows(files, gate);
    samples.pop();
    assert.throws(() => verifyShards(files, revision));
    samples.push(samples[0]);
    assert.throws(() => verifyShards(files, revision));
  });
}
