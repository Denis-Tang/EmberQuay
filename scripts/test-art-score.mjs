import {GATE_MAPS} from './gate-maps.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ENGINE, scoreAudit} from './score-art-audit.mjs';

// Disposable synthetic negative controls. None of these files are a CS2 reference.
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const engine = new URL('./score-art-audit.mjs', import.meta.url);
const engineSha256 = sha(await readFile(engine));
const schema = data => ({schemaVersion: 1, ...data});
const W = 12, H = 12, pixel = (x, y) => y * W + x;
const fill = (buffer, x, y, color) => buffer.fill(color, pixel(x, y) * 3, pixel(x, y) * 3 + 3);
const pnm = (num, data) => Buffer.concat([Buffer.from(`P${num}\n${W} ${H}\n255\n`), data]);
const methods = [
  ['map-gap', 'map-detail', 'gap'], ['read', 'map-style', 'contrast'], ['kit-gap', 'character-model', 'gap'],
  ['slide', 'character-motion', 'foot-slide', .25], ['body-move', 'character-motion', 'motion-range'],
  ['jump', 'weapon-animation', 'pose-jump', .4], ['weapon-move', 'weapon-animation', 'motion-range'], ['silhouette', 'weapon-design', 'contrast'],
];
const isMotion = m => ['foot-slide', 'motion-range', 'pose-jump'].includes(m);
const events = [{frame: 0, id: 'start'}, {frame: 2, id: 'end'}];
const units = [
  ['space', 'lane', ['read']], ['design', 'arch', ['map-gap']], ['instance', 'sign-42', ['map-gap']],
  ['surface', 'sign-front', ['map-gap']], ['uniform', 'tailor', ['kit-gap'], {asset: 'uniform-0'}],
  ['body-action', 'start-walk', ['slide', 'body-move']], ['weapon-action', 'draw', ['jump', 'weapon-move'], {action: 'switch', weapons: ['rifle', 'knife']}],
  ['weapon', 'rifle-model', ['silhouette'], {asset: 'rifle'}],
];

async function fixture(t, {full = false} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'eq-art-score-test-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(join(root, 'raw'));
  let next = 0;
  const save = async (path, data) => {
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data, null, 2) + '\n');
    await writeFile(join(root, path), bytes);
    return {path, sha256: sha(bytes)};
  };
  const open = async link => JSON.parse(await readFile(join(root, link.path), 'utf8'));
  const marker = () => ++next;
  const mask = Buffer.alloc(W * H), inlay = Buffer.alloc(W * H);
  for (let y = 3; y < 9; y++) for (let x = 3; x < 9; x++) mask[pixel(x, y)] = 1;
  inlay[pixel(6, 5)] = 1;
  const maskRef = await save('raw/subject.pgm', pnm(5, mask)), inlayRef = await save('raw/inlay.pgm', pnm(5, inlay));
  const projectContract = await save('project-contract.json', {synthetic: 'test source'});
  const referenceContract = await save('reference-contract.json', {synthetic: 'never CS2'});
  const project = schema({game: 'EmberQuay', revision: 'e'.repeat(40), contract: projectContract});
  const ruleDoc = schema({engineVersion: ENGINE, minCalibration: 3, minHoldout: 2, minHoldoutRate: 1,
    replay: {pixelMax: 1, metricMax: .01}, metrics: methods.map(([id, dimension, method, hardLimit]) => ({id, dimension, method, acceptanceRate: 1, ...(hardLimit === undefined ? {} : {hardLimit})}))});
  const entries = [...units];
  if (full) {
    for (let i = 1; i < 6; i++) entries.push(['uniform', `tailor-${i}`, ['kit-gap'], {asset: `uniform-${i}`}]);
    for (const asset of ['sniper', 'knife']) entries.push(['weapon', `${asset}-model`, ['silhouette'], {asset}]);
    for (const from of ['rifle', 'sniper', 'knife']) for (const to of ['rifle', 'sniper', 'knife']) {
      if (from !== to && (from !== 'rifle' || to !== 'knife')) entries.push(['weapon-action', `${from}-to-${to}`,
        ['jump', 'weapon-move'], {action: 'switch', weapons: [from, to]}]);
    }
  }
  const coverage = schema({units: GATE_MAPS.flatMap(map => entries.map(([kind, id, metrics, extra]) => ({
    map, id, kind, region: kind === 'space' ? 'lane' : 'plaza', group: kind, label: id, metrics, ...extra,
    ...(full ? {sourceId: `self-reported:${map}:${id}`} : {}),
  })))});
  const expected = schema({samples: []}), observations = schema({freezeSha256: '', samples: []});
  const pools = new Map(methods.map(([metric, , method]) => [metric, {id: `pool-${metric}`, metric,
    condition: `synthetic-fixed-camera-${metric}`, viewport: [W, H], fps: 60, frameCount: isMotion(method) ? 3 : 1, subjectHeightPx: [6, 6],
    calibration: [], holdout: [], ...(isMotion(method) ? {events} : {}), ...(method === 'foot-slide' ? {contactFrames: [0, 2]} : {}),
    ...(method === 'contrast' ? {radius: 1, minEdges: 8} : {}),
  }]));
  const reference = schema({origin: {game: 'SYNTHETIC', build: 'test-only', source: 'generated locally', contract: referenceContract}, pools: [...pools.values()]});
  const freeze = schema({engineVersion: ENGINE, engineSha256, purpose: 'synthetic', scope: full ? 'full' : 'pilot', documents: {}});

  async function makeTake(metric, {seed = marker(), provenance = projectContract, role = 'capture', exempt = false,
    dull = false, glow = [220, 235], unsafe = false, slide = 0, jump = false, staticMotion = false, staticRaster = false} = {}) {
    const p = pools.get(metric), method = methods.find(m => m[0] === metric)[2], alias = marker(), frames = [];
    for (let i = 0; i < p.frameCount; i++) {
      const rgb = Buffer.alloc(W * H * 3, 20);
      for (let y = 3; y < 9; y++) for (let x = 3; x < 9; x++) fill(rgb, x, y, dull ? 20 : 200);
      // Off-subject markers make independent synthetic samples distinguishable, without changing the measurement.
      fill(rgb, 0, 0, seed % 256); fill(rgb, 1, 0, Math.floor(seed / 256)); fill(rgb, 2, 0, i);
      const base = `raw/${alias}-${i}`;
      const px = staticMotion ? 4 : jump && i === 1 ? 8 : 4 + i;
      if (['motion-range', 'pose-jump'].includes(method)) {
        const x = staticRaster ? 4 : Math.min(px, 7);
        for (let y = 6; y < 8; y++) for (let dx = 0; dx < 2; dx++) fill(rgb, x + dx, y, 150);
      }
      const image = await save(`${base}.ppm`, pnm(6, rgb));
      const landmarks = method === 'gap' ? {a: [5, 4], b: [6, 4]} : method === 'foot-slide'
        ? {heel: [4 + (i > 0 ? slide : 0), 6], toe: [6 + (i > 0 ? slide : 0), 6]}
        : isMotion(method) ? {point: [px, 6]} : {};
      const frame = {tick: 30 + i, image, mask: maskRef, landmarks};
      if (exempt) {
        const a = Buffer.from(rgb), b = Buffer.from(rgb);
        fill(a, 6, 5, glow[0]); fill(b, 6, 5, glow[1]);
        if (unsafe) fill(b, 2, 2, 90);
        frame.normal = await save(`${base}-normal.ppm`, pnm(6, a));
        frame.variant = await save(`${base}-variant.ppm`, pnm(6, b));
      }
      frames.push(frame);
    }
    return save(`raw/${alias}.json`, schema({runId: `${role}-${alias}`, sourceContractSha256: provenance.sha256,
      condition: p.condition, fps: p.fps, events: p.events ?? [], frames}));
  }
  for (const p of pools.values()) for (const [list, n] of [['calibration', 3], ['holdout', 2]]) {
    for (let i = 0; i < n; i++) p[list].push(await makeTake(p.metric, {provenance: referenceContract, role: list}));
  }
  async function pair(o, settings = {}) {
    const seed = settings.seed ?? marker();
    o.capture = await makeTake(o.metric, {...settings, seed});
    o.replay = await makeTake(o.metric, {...settings, seed, role: 'replay'});
  }
  for (const u of coverage.units) for (const metric of u.metrics) {
    const {map, id: unit} = u, p = pools.get(metric), exempt = u.kind === 'weapon-action' || u.kind === 'weapon' && u.asset !== 'knife';
    expected.samples.push({map, unit, metric, pool: p.id, ...(exempt ? {inlayMasks: Array(p.frameCount).fill(inlayRef)} : {})});
    const o = {map, unit, metric};
    await pair(o, {exempt}); observations.samples.push(o);
  }
  async function refreeze({keep = []} = {}) {
    for (const [name, value] of Object.entries({rules: ruleDoc, coverage, expected, project, reference})) {
      if (!keep.includes(name)) freeze.documents[name] = await save(`${name}.json`, value);
    }
    observations.freezeSha256 = (await save('freeze.json', freeze)).sha256;
    return writeObservations();
  }
  async function writeObservations() { await save('observations.json', observations); }
  const run = () => scoreAudit({root, freezeSha256: observations.freezeSha256, synthetic: true});
  const obs = (map, unit, metric) => observations.samples.find(o => o.map === map && o.unit === unit && (metric === undefined || o.metric === metric));
  await refreeze();
  return {root, run, obs, pair, save, open, refreeze, writeObservations, freeze, coverage, expected, observations, reference, ruleDoc};
}
const row = (r, map, unit, metric) => r.samples.find(s => s.map === map && s.unit === unit && (metric === undefined || s.metric === metric));
const dim = (r, map, dimension) => r.scorecards.find(s => s.map === map).dimensions.find(d => d.dimension === dimension);

test('no local input still writes a real blocked report, with null scores and gaps on every map', async t => {
  const root = await mkdtemp(join(tmpdir(), 'eq-art-score-empty-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const out = join(root, 'report.json');
  const {status, stderr} = spawnSync(process.execPath, [fileURLToPath(engine), '--root', root, '--out', out], {encoding: 'utf8'});
  assert.equal(status, 2, stderr);
  const report = JSON.parse(await readFile(out));
  assert.equal(report.releaseReady, false);
  assert.equal(report.status, 'blocked');
  const dims = report.scorecards.flatMap(c => c.dimensions);
  assert.deepEqual(report.scorecards.map(c => c.map), GATE_MAPS);
  assert.equal(dims.length, 6 * GATE_MAPS.length);
  for (const c of report.scorecards) {
    assert.equal(c.score, null);
    assert.ok(c.dimensions.every(d => d.coverage.some(k => k.gaps.includes(`${c.map}: 无基线，缺少覆盖清单`))));
  }
  assert.ok(dims.every(d => d.status === 'blocked' && d.score === null && d.coverage.every(c => c.expected === null && c.gaps.length)));
  assert.ok(report.issues.some(x => x.stage === 'reference'));
});

test('all six dimensions for every map recompute exactly, but synthetic can never release', async t => {
  const f = await fixture(t), a = await f.run(), b = await f.run();
  assert.deepEqual(a, b);
  assert.equal(a.status, 'pass', JSON.stringify(a.issues));
  assert.deepEqual(a.scorecards.map(c => c.map), GATE_MAPS);
  assert.ok(a.scorecards.every(c => c.score === 100 && c.dimensions.length === 6));
  assert.equal(a.releaseReady, false);
  assert.ok(a.reference.every(p => p.holdoutRate === 1));
  assert.equal((await scoreAudit({root: f.root, freezeSha256: f.observations.freezeSha256})).status, 'blocked');
  assert.equal((await scoreAudit({root: f.root, synthetic: true})).status, 'blocked');
});

test('a missing sign observation blocks its map and preserves independent scores', async t => {
  const f = await fixture(t), target = f.obs('harbor', 'sign-42');
  f.observations.samples = f.observations.samples.filter(o => o !== target); await f.writeObservations();
  const r = await f.run();
  assert.deepEqual(row(r, 'harbor', 'sign-42').reasons, ['expected observation missing']);
  assert.equal(dim(r, 'harbor', 'map-detail').score, null);
  for (const card of r.scorecards) assert.equal(card.score, card.map === target.map ? null : 100);
});

test('a missing take frame, manipulated digest, or erased expected ID is blocked', async t => {
  const f = await fixture(t), target = f.obs('harbor', 'sign-42'), doc = await f.open(target.capture);
  await rm(join(f.root, doc.frames[0].image.path));
  assert.match(row(await f.run(), 'harbor', 'sign-42').reasons.join(), /file missing/);
  await f.save(doc.frames[0].image.path, Buffer.from('not evidence'));
  assert.match(row(await f.run(), 'harbor', 'sign-42').reasons.join(), /SHA-256 mismatch/);
  f.expected.samples = f.expected.samples.filter(e => e.map !== target.map || e.unit !== target.unit);
  await f.save('expected.json', f.expected);
  assert.match((await f.run()).issues[0].reason, /SHA-256 mismatch/);
  await f.refreeze();
  assert.match((await f.run()).issues[0].reason, /expected sample deleted\/missing: harbor\/sign-42\/map-gap/);
});

test('removed raw CS2 reference frame blocks the affected metric and total', async t => {
  const f = await fixture(t);
  const target = await f.open(f.reference.pools.find(p => p.metric === 'read').calibration[0]);
  await rm(join(f.root, target.frames[0].image.path));
  const r = await f.run();
  for (const c of r.scorecards) {
    assert.equal(c.score, null);
    assert.equal(dim(r, c.map, 'map-style').status, 'blocked');
    assert.equal(dim(r, c.map, 'character-model').score, 100);
  }
  assert.match(r.reference.find(p => p.metric === 'read').reasons[0], /file missing/);
});

test('local luminance change is a measured failure, not a missing sample', async t => {
  const f = await fixture(t);
  await f.pair(f.obs('harbor', 'lane'), {dull: true}); await f.writeObservations();
  const r = await f.run(), s = row(r, 'harbor', 'lane');
  assert.equal(s.value, 0);
  assert.ok(s.referenceEvidence.value > 0);
  assert.equal(s.status, 'fail');
  assert.equal(r.scorecards.find(c => c.map === 'harbor').score, 83.33);
  assert.equal(r.scorecards.find(c => c.map === 'harbor').worstRegions[0].region, 'lane');
  assert.equal(r.releaseReady, false);
});

test('support-foot displacement, pose jump and no movement are hard failures', async t => {
  const f = await fixture(t);
  await f.pair(f.obs('harbor', 'start-walk', 'slide'), {slide: 2});
  await f.pair(f.obs('harbor', 'draw', 'jump'), {exempt: true, jump: true});
  await f.pair(f.obs('cyber', 'start-walk', 'body-move'), {staticMotion: true}); await f.writeObservations();
  const r = await f.run();
  assert.equal(row(r, 'harbor', 'start-walk', 'slide').value, 1);
  assert.equal(row(r, 'harbor', 'draw', 'jump').value, 4 / 6);
  assert.deepEqual(r.scorecards.find(c => c.map === 'harbor').severeFailures.map(s => s.metric), ['slide', 'jump']);
  assert.deepEqual(r.scorecards.find(c => c.map === 'cyber').severeFailures.map(s => s.metric), ['body-move']);
});

test('tideline-only change cannot change scores; a non-exempt pixel blocks the sample', async t => {
  const f = await fixture(t), baseline = await f.run(), target = f.obs('harbor', 'rifle-model');
  await f.pair(target, {exempt: true, glow: [155, 175]}); await f.writeObservations();
  const changed = await f.run();
  assert.deepEqual(changed.scorecards, baseline.scorecards);
  assert.equal(row(changed, 'harbor', 'rifle-model').value, row(baseline, 'harbor', 'rifle-model').value);
  await f.pair(target, {exempt: true, unsafe: true}); await f.writeObservations();
  const cheated = await f.run();
  assert.match(row(cheated, 'harbor', 'rifle-model').reasons.join(), /changed non-exempt pixels/);
  assert.equal(dim(cheated, 'harbor', 'weapon-design').score, null);
});

test('duplicate IDs, identical re-filed evidence and reference holdout leakage are refused', async t => {
  const f = await fixture(t), sample = f.obs('harbor', 'sign-42');
  f.observations.samples.push(sample); await f.writeObservations();
  assert.match((await f.run()).issues.find(x => x.stage === 'observations').reason, /duplicate harbor\/sign-42/);
  f.observations.samples.pop();
  const other = f.obs('harbor', 'arch'), original = await f.open(other.capture), replay = await f.open(other.replay);
  sample.capture = await f.save('raw/renamed.json', {...original, runId: 'renamed'});
  sample.replay = await f.save('raw/renamed-replay.json', {...replay, runId: 'renamed-replay'}); await f.writeObservations();
  const r = await f.run();
  assert.match(row(r, 'harbor', 'sign-42').reasons.join(), /reused evidence/);
  assert.match(row(r, 'harbor', 'arch').reasons.join(), /reused evidence/);
  const p = f.reference.pools.find(p => p.metric === 'read');
  p.holdout[0] = p.calibration[0]; await f.refreeze();
  assert.match((await f.run()).reference.find(p => p.metric === 'read').reasons.join(), /reused evidence/);
});

test('fixed tick and replay checks are computed and unenrolled scores are rejected', async t => {
  const f = await fixture(t), o = f.obs('harbor', 'draw', 'jump'), clip = await f.open(o.capture);
  clip.frames[1].tick++;
  o.capture = await f.save(o.capture.path, clip); await f.writeObservations();
  assert.match(row(await f.run(), 'harbor', 'draw', 'jump').reasons.join(), /missing\/duplicate\/reordered/);
  const lane = f.obs('harbor', 'lane'), replay = await f.open(lane.replay);
  const bytes = await readFile(join(f.root, replay.frames[0].image.path)); bytes[bytes.length - 1] ^= 128;
  replay.frames[0].image = await f.save(replay.frames[0].image.path, bytes); lane.replay = await f.save(lane.replay.path, replay);
  await f.writeObservations();
  assert.match(row(await f.run(), 'harbor', 'lane').reasons.join(), /exceeded frozen pixel tolerance/);
  lane.coverage = 1; await f.writeObservations();
  assert.match((await f.run()).issues.find(x => x.stage === 'observations').reason, /unknown fields/);
});

test('renamed replay manifest with identical source paths is not an independent take', async t => {
  const f = await fixture(t), target = f.obs('harbor', 'lane'), trace = await f.open(target.capture);
  target.replay = await f.save('raw/renamed-capture.json', {...trace, runId: 'not-really-another-run'});
  await f.writeObservations();
  assert.match(row(await f.run(), 'harbor', 'lane').reasons.join(), /reuses the capture’s original image path/);
  trace.frames[0].image = await f.save('raw/alias-color.ppm', await readFile(join(f.root, trace.frames[0].image.path)));
  target.replay = await f.save('raw/aliased-trace.json', {...trace, runId: 'copied-files'}); await f.writeObservations();
  const diagnostic = await f.run();
  assert.equal(diagnostic.releaseReady, false);
  assert.ok(diagnostic.missingProof.some(x => x.code === 'independent-replay-provenance'));
});

test('moving handwritten points on a static subject cannot earn motion-range credit', async t => {
  const f = await fixture(t), target = f.obs('harbor', 'start-walk', 'body-move');
  await f.pair(target, {staticRaster: true}); await f.writeObservations();
  const r = await f.run();
  assert.equal(row(r, 'harbor', 'start-walk', 'body-move').value, null);
  assert.match(row(r, 'harbor', 'start-walk', 'body-move').reasons.join(), /without sufficient visible-subject raster change/);
  assert.equal(dim(r, 'harbor', 'character-motion').score, null);
});

test('self-reported full and a forged origin label cannot enable formal status', async t => {
  const f = await fixture(t, {full: true});
  // Adversarial input, not a CS2 fixture. A superficially full trial can never authorize release.
  f.freeze.purpose = 'audit'; f.reference.origin.game = 'CS2';
  await f.refreeze();
  const opts = {root: f.root, freezeSha256: f.observations.freezeSha256};
  const unsealed = await scoreAudit(opts);
  assert.equal(unsealed.status, 'blocked');
  assert.match(unsealed.issues.find(x => x.stage === 'observations').reason, /capture seal/);
  const r = await scoreAudit({...opts, observationsSha256: sha(await readFile(join(f.root, 'observations.json')))});
  assert.equal(r.trialStatus, 'pass');
  assert.equal(r.status, 'blocked');
  assert.equal(r.releaseReady, false);
  assert.deepEqual(r.missingProof.map(x => x.code), ['independent-coverage-ledger', 'independent-replay-provenance', 'native-landmark-input-binding']);
  assert.ok(r.scorecards.every(c => c.score === null && c.trialScore === 100));
  assert.ok(r.samples.every(s => s.status === 'blocked'));
});

test('mismatched rule version, freeze digest and incomplete full scope are blocked', async t => {
  const f = await fixture(t);
  assert.match((await scoreAudit({root: f.root, synthetic: true, freezeSha256: '0'.repeat(64)})).issues[0].reason, /trust anchor/);
  f.freeze.scope = 'full'; await f.refreeze();
  const incomplete = await f.run();
  for (const card of incomplete.scorecards) assert.equal(card.score, null);
  assert.ok(dim(incomplete, 'harbor', 'character-model').coverage[0].gaps.includes('missing uniform uniform-5'));
  assert.ok(dim(incomplete, 'cyber', 'weapon-animation').coverage[0].gaps.includes('missing weapon switch knife -> sniper'));
  f.ruleDoc.engineVersion = 'unknown'; await f.refreeze();
  assert.match((await f.run()).issues[0].reason, /rules engineVersion mismatch/);
});
