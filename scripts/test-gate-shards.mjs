import assert from 'node:assert/strict';
import { rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { GATE_MAPS } from './gate-maps.mjs';
import { surfaceRuns } from './sample-surface.mjs';
import { cyberStages } from './cyber-art.mjs';
import { LIMITS } from './comfort-metrics.mjs';
import { planShards, renderer, revision as currentRevision } from './gate-shards.mjs';
import { runLocal } from './gate-local.mjs';
import { verifyShards } from './verify-shards.mjs';
import { viewmodelSamples } from './sample-viewmodels.mjs';

test('balanced plan covers each full run once, including a new district', () => {
  for (const maps of [GATE_MAPS, [...GATE_MAPS, 'new-map']]) {
    const plan = planShards(maps);
    assert.deepEqual(plan, planShards(maps));
    assert.ok(plan.length + 4 <= 15);
    assert.equal(new Set(plan.map(s => s.id)).size, plan.length);
    assert.ok(plan.every(s => s.minutes > 0 && s.runs.length));
    // Budget per shard, warm-up included. The largest single run (arcade high
    // surface, about 5.3 minutes) cannot be split without changing its sequence.
    if (maps === GATE_MAPS) assert.ok(plan.every(s => s.minutes <= 6));
    const runs = plan.flatMap(s => s.runs);
    const byGate = gate => runs.filter(r => r.gate === gate);
    assert.deepEqual(byGate('comfort').map(r => r.map).sort(), [...maps].sort());
    assert.deepEqual(byGate('cyber-art').map(r => r.map).sort(), Object.keys(cyberStages).sort());
    assert.equal(byGate('viewmodel').length, 1);
    const key = r => [r.map, r.quality, ...r.views].join('/');
    assert.deepEqual(byGate('surface').map(key).sort(), surfaceRuns(maps).map(key).sort());
  }
});

const revision = {sha:'a'.repeat(40), tree:'b'.repeat(40), run:'42-1'};
const poses = viewmodelSamples();
function fixture({gate, map, quality, views}) {
  if (gate === 'surface') return views.map(view =>
    ({map, quality, view, frames:7, peak:1, area:0, back:0, detail:10, worst:0}));
  if (gate === 'comfort') return ['spawn','lane','facade', ...(map === 'cyber' ? ['turbine'] : [])].flatMap(view =>
    ['still','pan','turn'].map(motion => ({map, view, motion, metrics:{...LIMITS}})));
  if (gate === 'viewmodel') return poses.map(p => ({...p, spikes:0, samples:p.flat ? 1296 : 500, local:0, peak:1}));
  return [
    {map, view:'arrival', metrics:{glare:.01, edges:.02, glow:.05, shadow:.4, pink:.1, blue:.1,
      amber:.1, teal:.1, magenta:0, ...cyberStages[map].landmarks}},
    ...['near','mid','far'].map(view => ({map, view, metrics:{area:.6, headArea:.1, bodyContrast:.6, headContrast:.6}})),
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
  });
  assert.equal(peak, 2);
  assert.deepEqual(started, files.map(f => f.id));
  await assert.rejects(runLocal(['--jobs', '1'], assert.fail), {code:'EEXIST'});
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
  }), /collection failed/);
  assert.match(events[2], /^s1 failed .*capture failed/);
  assert.deepEqual(events, ['s1', 's2', events[2], 'finished s2']);
});

test('local worker count must be a positive integer', async () => {
  for (const jobs of ['0', '-1', '1.5', 'NaN', 'Infinity']) {
    await assert.rejects(runLocal(['--jobs=' + jobs], assert.fail), /positive integer/);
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

for (const gate of ['surface','comfort','cyber-art','viewmodel']) {
  test(gate + ' rejects a missing sample and a duplicate replacing another sample', () => {
    const files = evidence(), samples = rows(files, gate);
    samples.pop();
    assert.throws(() => verifyShards(files, revision));
    samples.push(samples[0]);
    assert.throws(() => verifyShards(files, revision));
  });
}
