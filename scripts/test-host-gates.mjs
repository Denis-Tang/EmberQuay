import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadLanLayout } from '../src/lan-layout.js';
import { playerFits } from '../src/player-collision.js';
import { createMatch } from '../server/match.mjs';
import { random } from '../src/world-kit.js';
import { GATE_MAPS } from './gate-maps.mjs';
import { benchLanOptions, entryGpuRatio, gpuRampGate, gpuSummary, runLanMaps } from './host-gates.mjs';

function gpuRun(opening) {
  const frames = [], samples = [{ phase: 'menu', frame: 20, name: 'world', ms: 200 }];
  for (let i = 0; i < 250; i++) {
    const phase = i < 6 ? 'warm' : 'play', frame = i + 30;
    frames.push({ phase, t: 8000 + i * 1000 / 144, gpuFrame: frame });
    const ms = opening[i] ?? (i <= 144 ? 6 : [4.8, 5, 5.2][i % 3]);
    for (const [name, cost] of [['world', ms - 2], ['ao', 1.5], ['viewmodel', .5]]) {
      samples.push({ phase, frame, name, ms: cost });
    }
  }
  return { frames, gpu: { samples } };
}

test('entry GPU gate sums passes across warm/play and compares the first ten with steady match frames', () => {
  const cold = gpuRun([19, 14, 11, 9, 8, 7, 6, 6, 5, 5]);
  const hot = gpuRun([5, 4, 5, 4, 5, 5, 4, 5, 5, 5]);
  const ratio = raw => ({ gpuRatio: entryGpuRatio(raw) });
  assert.equal(ratio(cold).gpuRatio, 1.8);
  assert.equal(ratio(hot).gpuRatio, .94);
  assert.equal(gpuRampGate({ cyber: [ratio(cold), ratio(hot)] }).passed, false);
  assert.equal(gpuRampGate({ cyber: [ratio(hot)] }).passed, true);
  assert.equal(gpuRampGate({ cyber: [ratio(cold)], harbor: [ratio(hot), ratio(hot)] }).passed, true);
  assert.equal(gpuRampGate({ cyber: [{ gpuRatio: 1.5 }, { gpuRatio: 1 }] }).passed, true);
  assert.equal(gpuRampGate({ cyber: [{ gpuRatio: 1.25001 }] }).passed, false);
});

test('missing GPU timings are n/a, never zero or replaced by later frames', () => {
  const raw = gpuRun([]);
  raw.gpu.samples = raw.gpu.samples.filter(s => s.frame !== 30);
  assert.equal(entryGpuRatio(raw), null);
  raw.gpu.samples = [];
  assert.equal(entryGpuRatio(raw), null);
  const missing = { gpuRatio: null };
  assert.equal(gpuRampGate({ cyber: [missing] }).mean, null);
  assert.equal(gpuRampGate({ cyber: [missing] }).passed, true);
  assert.equal(gpuRampGate({ cyber: [missing, { gpuRatio: 1.8 }] }).passed, false);
});

test('a baseline bench.json without GPU frame links can be compared from its ordered queries', () => {
  const raw = gpuRun(Array(10).fill(9));
  for (const frame of raw.frames) delete frame.gpuFrame;
  const baseline = gpuRampGate({ cyber: [{ raw }] });
  assert.equal(baseline.mean, 1.8);
  assert.equal(baseline.passed, false);
});

test('LAN load bench takes one registered map and keeps the two-room pairing', () => {
  assert.deepEqual(benchLanOptions([]), { maps: ['cyber'], seconds: 300, roomCount: 1, out: undefined });
  for (const id of GATE_MAPS) assert.deepEqual(benchLanOptions(['--map', id]).maps, [id]);
  assert.deepEqual(benchLanOptions(['--rooms', '2']).maps, ['cyber', 'harbor']);
  assert.deepEqual(benchLanOptions(['--rooms', '2', '--map', 'harbor']).maps, ['harbor', 'cyber']);
  assert.deepEqual(benchLanOptions(['--map', ' garden ', '--rooms', '2', '--seconds', '15', '--out', 'run']),
    { maps: ['garden', 'cyber'], seconds: 15, roomCount: 2, out: 'run' });
  assert.throws(() => benchLanOptions(['--rooms', '3']));
  assert.throws(() => benchLanOptions(['--seconds', '0']));
  for (const value of ['all', '', 'ridge,ruins', 'garden,garden', 'unknown']) {
    assert.throws(() => benchLanOptions(['--map', value]));
  }
});

test('GPU summary counts failures once per district across all runs and skips menu-only runs', () => {
  const good = { entry: { passed: true }, firstShot: { passed: true } };
  const results = { cyber: [good], ridge: [good, { ...good, entry: { passed: false } }],
    garden: [{ ...good, firstShot: { passed: false } }, good] };
  assert.equal(gpuSummary(results, true), 'FAIL 2/3 maps: ridge, garden');
  assert.equal(gpuSummary({ cyber: [good] }, true), 'PASS 1/1 maps');
  assert.match(gpuSummary(results, false), /SKIP/);
});

function reportRoom(row) {
  const room = { phase: 'playing', map: row.map, layoutVersion: row.expectedLayoutVersion };
  row.serverRooms.A = { ...room };
  row.serverRooms.B = { ...room };
  return {
    metrics: { A: { passed: true, newPrograms: 0 }, B: { passed: true } },
    timing: { A: { passed: true } }, fire: { passed: true },
  };
}

test('LAN runs one map at a time, uses legal opening lanes and keeps the cyber fixture', async () => {
  const order = [];
  const report = await runLanMaps(GATE_MAPS, async row => {
    order.push(row.map);
    const world = await loadLanLayout(row.map);
    assert.equal(row.expectedLayoutVersion, world.layoutVersion);
    const [a, b] = row.initialSpawns;
    const match = createMatch(world, { players: [{ id: 'A' }, { id: 'B' }], botCount: 6,
      random: random(42), initialSpawns: row.initialSpawns });
    assert.equal(match.snapshot().players.length, 8);
    assert.deepEqual(b, { x: a.x - 2, z: a.z, yaw: -Math.PI / 2 });
    if (row.map === 'cyber') assert.deepEqual(a, { x: 14, z: 24.8, yaw: -Math.PI / 2 });
    for (let x = b.x; x <= a.x + 9; x += .1) assert.ok(playerFits(world, x, 0, a.z), row.map);
    return reportRoom(row);
  }, row => order.push(row.map));
  assert.deepEqual(order, GATE_MAPS.flatMap(id => [id, id]));
  assert.deepEqual(Object.keys(report.maps), GATE_MAPS);
  assert.equal(report.passed, true, JSON.stringify(report.maps));
});

test('LAN rejects either client reporting a wrong map, wrong version, missing or lobby-only room', async () => {
  for (const bad of [{ map: 'cyber' }, { layoutVersion: 'old' }, { phase: 'lobby' }, null]) {
    for (const client of ['A', 'B']) {
      const report = await runLanMaps(['ridge'], async row => {
        const result = reportRoom(row);
        row.serverRooms[client] = bad && { ...row.serverRooms[client], ...bad };
        return result;
      });
      assert.equal(report.passed, false);
      assert.match(report.maps.ridge.errors.join(' '), new RegExp(client));
    }
  }
});

test('LAN still requires fire, both motion checks, input timing, zero programs, no errors and no lock', async () => {
  for (const fail of [
    r => { r.fire.passed = false; }, r => { r.metrics.A.passed = false; },
    r => { r.metrics.B.passed = false; }, r => { r.timing.A.passed = false; },
    r => { r.metrics.A.newPrograms = 1; }, r => { r.errors.push('page error'); },
    r => { r.pointerLockAttempts.A++; }, r => { r.pointerLockAttempts.B++; },
  ]) {
    const report = await runLanMaps(['cyber'], async row => {
      const result = reportRoom(row);
      fail({ ...row, ...result });
      return result;
    });
    assert.equal(report.passed, false, String(fail));
  }
});

test('LAN keeps measurement failures, records exceptions and continues through the last map', async () => {
  const report = await runLanMaps(['cyber', 'ridge', 'ruins'], async row => {
    if (row.map === 'ridge') throw new Error('timeout');
    const result = reportRoom(row);
    result.fire.passed = row.map === 'ruins';
    return result;
  });
  assert.deepEqual(Object.values(report.maps).map(r => r.passed), [false, false, true]);
  assert.match(report.maps.ridge.errors.join(' '), /timeout/);
  assert.equal(report.passed, false);
});

test('every scripts/test-*.mjs suite is wired into test-regression.mjs or package.json test:gates', () => {
  const repoRoot = resolve(fileURLToPath(import.meta.url), '../..');
  const testFiles = readdirSync(resolve(repoRoot, 'scripts'))
    .filter(name => /^test-.*\.mjs$/.test(name) && name !== 'test-regression.mjs')
    .sort()
    .map(name => `scripts/${name}`);
  const regressionSrc = readFileSync(resolve(repoRoot, 'scripts/test-regression.mjs'), 'utf8');
  const pkg = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8'));
  const gateScript = pkg.scripts?.['test:gates'] ?? '';
  const orphaned = testFiles.filter(file => !regressionSrc.includes(file) && !gateScript.includes(file));
  assert.deepEqual(orphaned, [], 'wire new test suites into scripts/test-regression.mjs or package.json test:gates');
});

