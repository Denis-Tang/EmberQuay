import {createHash} from 'node:crypto';
import {readFile, realpath, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {GATE_MAPS as maps, gateMaps} from './gate-maps.mjs';
import {gateArgs} from './isolated-gates.mjs';
export const ENGINE = 'eq-art-audit/1';
const dimensions = ['map-detail', 'map-style', 'character-model', 'character-motion', 'weapon-animation', 'weapon-design'];
const kinds = {
  space: dimensions[1], design: dimensions[0], instance: dimensions[0], surface: dimensions[0],
  uniform: dimensions[2], 'body-action': dimensions[3], 'weapon-action': dimensions[4], weapon: dimensions[5],
};
// Each kind needs these checks; additional frozen checks of the same dimension are allowed.
const required = {
  'map-detail': ['gap'], 'map-style': ['contrast'], 'character-model': ['gap'],
  'character-motion': ['foot-slide', 'motion-range'], 'weapon-animation': ['pose-jump', 'motion-range'],
  'weapon-design': ['contrast'],
};
const methods = {
  gap: ['lower', 'visible-subject-height'], contrast: ['higher', 'linear-luminance'],
  'foot-slide': ['lower', 'boot-length'], 'motion-range': ['higher', 'visible-subject-height'],
  'pose-jump': ['lower', 'visible-subject-height'],
};
const temporal = new Set(['foot-slide', 'motion-range', 'pose-jump']);
const defaultRoot = 'verification/art-audit-input';
const missingProof = [
  {code: 'independent-coverage-ledger', reason: 'No verified full-scope reconciliation between each denominator entry, independently enumerated reachable views/render submissions, and its qualifying evidence.'},
  {code: 'independent-replay-provenance', reason: 'Run names, file names and identical rasters cannot prove independently recorded input and render replays.'},
  {code: 'native-landmark-input-binding', reason: 'No verified link from each visual landmark/contact event to native frames and independently recorded inputs; pixel change alone does not establish that link.'},
];
const scriptUrl = import.meta.url;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sha = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const text = x => typeof x === 'string' && x.trim().length > 0;
const id = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(x);
const num = (x, min, max = Infinity) => Number.isFinite(x) && x >= min && x <= max;
const int = (x, min, max) => Number.isSafeInteger(x) && num(x, min, max);
const pair = (x, fn) => Array.isArray(x) && x.length === 2 && x.every(fn);
const own = (x, k) => Object.hasOwn(x, k);
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const unique = a => [...new Set(a)];
const key = (...parts) => parts.join('/');
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * values.length) - 1)];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const average = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const score = rate => Math.round(10000 * rate) / 100;
class Blocked extends Error {}
const need = (ok, message) => { if (!ok) throw new Blocked(message); };
function fields(x, required, optional = []) {
  need(object(x), `expected object with ${required.join(', ')}`);
  need(required.every(k => own(x, k)) && Object.keys(x).every(k => required.includes(k) || optional.includes(k)),
    `missing/unknown fields: expected ${required.join(', ')}${optional.length ? `; optional ${optional.join(', ')}` : ''}`);
}
function schema(x, required) {
  fields(x, ['schemaVersion', ...required]);
  need(x.schemaVersion === 1, 'unsupported schemaVersion');
}
function list(x, label, min = 1) { need(Array.isArray(x) && x.length >= min, `${label}: expected at least ${min} entries`); }
function indexed(items, identity, label, min = 1) {
  list(items, label, min);
  const out = new Map();
  for (const item of items) {
    const k = identity(item);
    need(!out.has(k), `${label}: duplicate ${k}`);
    out.set(k, item);
  }
  return out;
}

// Resolve symlinks before reading. Files are always relative to the bundle, not the CWD.
function files(root) {
  const base = realpath(root).catch(() => null);
  const limit = 32 * 1024 * 1024;
  async function read(rel) {
    need(typeof rel === 'string' && rel.length <= 512 && rel.split('/').every(p => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(p) && !p.endsWith('.')),
      `invalid bundle path: ${String(rel)}`);
    try {
      const dir = await base;
      if (!dir) throw new Error('bundle not found');
      const full = await realpath(path.join(dir, rel));
      const inside = path.relative(dir, full);
      need(inside && !path.isAbsolute(inside) && inside !== '..' && !inside.startsWith(`..${path.sep}`), `${rel}: outside bundle`);
      const info = await stat(full);
      need(info.isFile() && info.size > 0 && info.size <= limit, `${rel}: expected nonempty regular file, at most 32 MiB`);
      return await readFile(full);
    } catch (error) {
      if (error instanceof Blocked) throw error;
      throw new Blocked(`${rel}: file missing or unreadable`);
    }
  }
  function ref(r) {
    fields(r, ['path', 'sha256']);
    need(sha(r.sha256), `${r.path}: invalid SHA-256`);
    return r;
  }
  async function bytes(r) {
    ref(r);
    const data = await read(r.path);
    need(hash(data) === r.sha256, `${r.path}: SHA-256 mismatch`);
    return data;
  }
  function parse(raw, label) {
    try { return JSON.parse(raw.toString('utf8')); }
    catch { throw new Blocked(`${label}: invalid JSON`); }
  }
  return {read, ref, bytes, parse, json: async r => parse(await bytes(r), r.path)};
}

function rulesOf(doc) {
  schema(doc, ['engineVersion', 'minCalibration', 'minHoldout', 'minHoldoutRate', 'replay', 'metrics']);
  need(doc.engineVersion === ENGINE, 'rules engineVersion mismatch');
  need(int(doc.minCalibration, 3) && int(doc.minHoldout, 2) && num(doc.minHoldoutRate, 0.01, 1), 'invalid reference minima');
  fields(doc.replay, ['pixelMax', 'metricMax']);
  need(int(doc.replay.pixelMax, 0, 1) && num(doc.replay.metricMax, 0, .01), 'invalid replay tolerances');
  return indexed(doc.metrics, r => {
    fields(r, ['id', 'dimension', 'method', 'acceptanceRate'], ['hardLimit']);
    need(id(r.id) && dimensions.includes(r.dimension) && required[r.dimension].includes(r.method) && num(r.acceptanceRate, .01, 1), 'invalid metric rule');
    need(r.hardLimit === undefined || num(r.hardLimit, 0), `${r.id}: invalid hardLimit`);
    return r.id;
  }, 'rules.metrics');
}

function coverageOf(doc, rules) {
  schema(doc, ['units']);
  return indexed(doc.units, u => {
    fields(u, ['map', 'id', 'kind', 'region', 'group', 'label', 'metrics'], ['asset', 'sourceId', 'action', 'weapons']);
    need(maps.includes(u.map) && id(u.id) && own(kinds, u.kind) && id(u.region) && id(u.group) && text(u.label), 'invalid coverage unit');
    list(u.metrics, `coverage ${u.id}: metrics`);
    const dimension = kinds[u.kind];
    need(unique(u.metrics).length === u.metrics.length && u.metrics.every(m => rules.get(m)?.dimension === dimension), `${u.id}: wrong or duplicate coverage metrics`);
    need(required[dimension].every(method => u.metrics.some(m => rules.get(m).method === method)), `${u.id}: missing required ${dimension} metric`);
    const assets = u.kind === 'uniform' ? ['uniform-0', 'uniform-1', 'uniform-2', 'uniform-3', 'uniform-4', 'uniform-5']
      : u.kind === 'weapon' ? ['rifle', 'sniper', 'knife'] : null;
    need(assets ? assets.includes(u.asset) : u.asset === undefined, `${u.id}: invalid/missing asset`);
    need(u.sourceId === undefined || text(u.sourceId), `${u.id}: invalid sourceId`);
    if (u.kind === 'weapon-action') {
      list(u.weapons, `${u.id}: weapons`);
      need(id(u.action) && unique(u.weapons).length === u.weapons.length && u.weapons.every(w => ['rifle', 'sniper', 'knife'].includes(w)), `${u.id}: invalid action or weapons`);
      need(u.action !== 'switch' || u.weapons.length === 2, `${u.id}: switch must specify ordered from/to weapons`);
    } else need(u.action === undefined && u.weapons === undefined, `${u.id}: unexpected weapon-action field`);
    return key(u.map, u.id);
  }, 'coverage.units');
}

const wantsInlay = u => u.kind === 'weapon' ? u.asset !== 'knife'
  : u.kind === 'weapon-action' && u.weapons.some(w => w !== 'knife');
function expectedOf(doc, coverage, io) {
  schema(doc, ['samples']);
  const samples = indexed(doc.samples, e => {
    fields(e, ['map', 'unit', 'metric', 'pool'], ['inlayMasks']);
    const u = coverage.get(key(e.map, e.unit));
    need(maps.includes(e.map) && id(e.unit) && u && u.metrics.includes(e.metric) && id(e.pool), `unknown expected sample ${key(e.map, e.unit, e.metric)}`);
    if (wantsInlay(u)) {
      list(e.inlayMasks, `${u.id}: frozen tideline mask timeline`);
      e.inlayMasks.forEach(io.ref);
    } else need(e.inlayMasks === undefined, `${u.id}: untargeted exemption is not allowed`);
    return key(e.map, e.unit, e.metric);
  }, 'expected.samples', 0);
  for (const u of coverage.values()) for (const metric of u.metrics) {
    need(samples.has(key(u.map, u.id, metric)), `expected sample deleted/missing: ${key(u.map, u.id, metric)}`);
  }
  return samples;
}

function referenceOf(doc, io) {
  schema(doc, ['origin', 'pools']);
  fields(doc.origin, ['game', 'build', 'source', 'contract']);
  need(text(doc.origin.build) && text(doc.origin.source), 'reference origin needs build and source');
  io.ref(doc.origin.contract);
  return indexed(doc.pools, p => {
    fields(p, ['id', 'metric', 'condition', 'viewport', 'fps', 'frameCount', 'subjectHeightPx', 'calibration', 'holdout'], ['minEdges', 'radius', 'contactFrames', 'events']);
    need(id(p.id), 'invalid reference pool ID');
    return p.id;
  }, 'reference.pools', 0);
}
function checkPool(p, rule) {
  need(p && p.metric === rule.id && text(p.condition), 'comparable CS2 reference pool missing or wrong metric');
  need(pair(p.viewport, x => int(x, 1, 8192)) && int(p.fps, 1, 1000) && pair(p.subjectHeightPx, x => int(x, 2, p.viewport[1])) && p.subjectHeightPx[0] <= p.subjectHeightPx[1], `${p.id}: invalid capture/scale condition`);
  const moving = temporal.has(rule.method);
  need(moving ? int(p.frameCount, 3, 1000) : p.frameCount === 1, `${p.id}: invalid frame count`);
  if (moving) {
    list(p.events, `${p.id}: frozen input/scene event timeline`, 2);
    let previous = -1;
    for (const event of p.events) {
      fields(event, ['frame', 'id']);
      need(int(event.frame, previous + 1, p.frameCount - 1) && id(event.id), `${p.id}: invalid event`);
      previous = event.frame;
    }
    need(p.events[0].frame === 0 && previous === p.frameCount - 1, `${p.id}: missing start/end event`);
  } else need(p.events === undefined, `${p.id}: unexpected events for still frame`);
  if (rule.method === 'contrast') need(int(p.minEdges, 4) && int(p.radius, 1, 20), `${p.id}: invalid silhouette settings`);
  else need(p.minEdges === undefined && p.radius === undefined, `${p.id}: unexpected silhouette settings`);
  if (rule.method === 'foot-slide') need(pair(p.contactFrames, f => int(f, 0, p.frameCount - 1)) && p.contactFrames[0] < p.contactFrames[1], `${p.id}: invalid contact window`);
  else need(p.contactFrames === undefined, `${p.id}: unexpected contact window`);
}

// Uncompressed, 8-bit raw PNM with a canonical header. No browser or network at score time.
async function raster(io, ref, [w, h], channels) {
  const bytes = await io.bytes(ref);
  const header = Buffer.from(`P${channels === 3 ? 6 : 5}\n${w} ${h}\n255\n`);
  need(bytes.length === header.length + w * h * channels && bytes.subarray(0, header.length).equals(header),
    `${ref.path}: wrong raw raster header/size for ${w}x${h}`);
  return bytes.subarray(header.length);
}
const linear = Array.from({length: 256}, (_, i) => { const x = i / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
function localContrast(rgb, mask, [w, h], radius, minEdges, inlayArea) {
  const ds = [];
  const luma = i => .2126 * linear[rgb[3 * i]] + .7152 * linear[rgb[3 * i + 1]] + .0722 * linear[rgb[3 * i + 2]];
  for (let y = radius; y < h - radius; y++) for (let x = radius; x < w - radius; x++) {
    const i = y * w + x;
    if (mask[i] !== 1) continue;
    for (const d of [-1, 1, -w, w]) {
      if (mask[i + d] !== 0) continue;
      let pairOK = true;
      for (let n = 1; n <= radius; n++) if (mask[i + d * n] !== 0 || mask[i - d * n] !== 1) { pairOK = false; break; }
      if (pairOK) {
        const inner = i - d * radius, outer = i + d * radius;
        need(!inlayArea || !inlayArea[inner], 'tideline mask overlaps a scored silhouette sample');
        ds.push(Math.abs(luma(inner) - luma(outer)));
      }
    }
  }
  need(ds.length >= minEdges, `only ${ds.length} usable silhouette pairs; need ${minEdges}`);
  return percentile(ds, .10);
}
function subjectSize(mask, [w], [min, max]) {
  let ymin = Infinity, ymax = -1, count = 0;
  for (let i = 0; i < mask.length; i++) {
    need(mask[i] <= 2, 'subject mask must use 0 (background), 1 (visible), 2 (excluded)');
    if (mask[i] !== 1) continue;
    const y = Math.floor(i / w);
    if (y < ymin) ymin = y;
    ymax = y;
    count++;
  }
  const height = ymax - ymin + 1;
  need(num(height, min, max), 'visible subject absent or outside frozen pixel scale');
  return {height, count};
}
function inlayChanges(base, normal, variant, mask, subject, subjectCount) {
  let normalChanged = false, variantChanged = false, permitted = 0;
  for (let i = 0; i < mask.length; i++) {
    need(mask[i] === 0 || mask[i] === 1 && subject[i] === 1, 'tideline mask is not binary or leaves visible subject');
    permitted += mask[i];
    for (let c = 0; c < 3; c++) {
      const k = 3 * i + c;
      if (base[k] !== normal[k] || base[k] !== variant[k]) need(mask[i] === 1, 'tideline control changed non-exempt pixels');
      normalChanged ||= base[k] !== normal[k];
      variantChanged ||= normal[k] !== variant[k];
    }
  }
  need(permitted * 4 <= subjectCount, 'tideline mask covers more than 25% of visible subject');
  return {normalChanged, variantChanged};
}
function measure(method, pool, frames) {
  if (method === 'gap') return dist(frames[0].marks.a, frames[0].marks.b) / frames[0].height;
  if (method === 'foot-slide') {
    const slice = frames.slice(pool.contactFrames[0], pool.contactFrames[1] + 1);
    const {heel, toe} = slice[0].marks, boot = dist(heel, toe);
    need(boot >= 2, 'visible boot length below 2 px');
    return Math.max(...slice.map(f => Math.max(dist(heel, f.marks.heel), dist(toe, f.marks.toe)))) / boot;
  }
  if (method === 'motion-range') return Math.max(...frames.map(f => dist(frames[0].marks.point, f.marks.point))) / frames[0].height;
  return Math.max(...frames.slice(1).map((f, i) => dist(frames[i].marks.point, f.marks.point))) / frames[0].height;
}
function hasSubjectChange(a, b, maskA, maskB, min) {
  let changed = 0;
  for (let i = 0; i < maskA.length; i++) {
    if (maskA[i] !== 1 && maskB[i] !== 1) continue;
    const k = 3 * i;
    if (Math.abs(a[k] - b[k]) > 1 || Math.abs(a[k + 1] - b[k + 1]) > 1 || Math.abs(a[k + 2] - b[k + 2]) > 1) {
      if (++changed >= min) return true;
    }
  }
  return false;
}
function labels(landmarks, method, [w, h], mask) {
  const names = method === 'gap' ? ['a', 'b'] : method === 'foot-slide' ? ['heel', 'toe'] : method === 'contrast' ? [] : ['point'];
  fields(landmarks, names);
  for (const p of Object.values(landmarks)) {
    need(pair(p, x => int(x, 0)) && p[0] < w && p[1] < h, 'landmark out of viewport');
    need(method === 'gap' || mask[p[1] * w + p[0]] === 1, 'motion landmark is not on the visible subject');
  }
  return landmarks;
}

// Each take is a content-addressed trace with per-tick color, identity mask and annotations.
async function take(io, link, pool, rule, source, exempt) {
  const doc = await io.json(link);
  schema(doc, ['runId', 'sourceContractSha256', 'condition', 'fps', 'events', 'frames']);
  need(id(doc.runId) && doc.sourceContractSha256 === source.sha256 && doc.condition === pool.condition && doc.fps === pool.fps,
    'take identity/source contract/observation condition/fps mismatch');
  list(doc.events, 'events', 0);
  need(doc.events.length === (pool.events?.length ?? 0) && doc.events.every((e, i) => object(e) && Object.keys(e).length === 2 && e.frame === pool.events[i].frame && e.id === pool.events[i].id), 'event timeline differs from frozen condition');
  list(doc.frames, 'take frames');
  need(doc.frames.length === pool.frameCount && (!exempt || exempt.length === pool.frameCount), 'take or tideline timeline has wrong frame count');
  const frames = [], fingerprint = createHash('sha256');
  let nominal = false, changed = false, origin, contrast, firstRaster;
  for (const [i, f] of doc.frames.entries()) {
    fields(f, ['tick', 'image', 'mask', 'landmarks'], exempt ? ['normal', 'variant'] : []);
    if (i === 0) origin = f.tick;
    need(int(f.tick, 0) && f.tick === origin + i, 'take has missing/duplicate/reordered native ticks');
    const rgb = await raster(io, f.image, pool.viewport, 3), mask = await raster(io, f.mask, pool.viewport, 1);
    const {height, count} = subjectSize(mask, pool.viewport, pool.subjectHeightPx);
    let inlayArea;
    if (exempt) {
      const [normal, variant, area] = await Promise.all([raster(io, f.normal, pool.viewport, 3), raster(io, f.variant, pool.viewport, 3), raster(io, exempt[i], pool.viewport, 1)]);
      inlayArea = area;
      const change = inlayChanges(rgb, normal, variant, area, mask, count);
      nominal ||= change.normalChanged; changed ||= change.variantChanged;
    }
    const marks = labels(f.landmarks, rule.method, pool.viewport, mask);
    if (inlayArea) for (const [x, y] of Object.values(marks)) need(!inlayArea[y * pool.viewport[0] + x], 'motion landmark lies in the tideline exemption');
    if (rule.method === 'contrast') contrast = localContrast(rgb, mask, pool.viewport, pool.radius, pool.minEdges, inlayArea);
    if (rule.method === 'motion-range' || rule.method === 'pose-jump') {
      if (i === 0) firstRaster = {rgb, mask, count, marks};
      else if (dist(marks.point, firstRaster.marks.point) > 0) {
        const n = Math.max(4, Math.ceil(.001 * Math.max(count, firstRaster.count)));
        need(hasSubjectChange(firstRaster.rgb, rgb, firstRaster.mask, mask, n), 'moving landmark without sufficient visible-subject raster change');
      }
    }
    fingerprint.update(rgb).update(mask);
    // Do not retain full raw clips in memory. References can be reopened for small replay differences.
    frames.push({image: f.image, maskSha256: f.mask.sha256, height, marks});
  }
  need(!exempt || nominal && changed, 'tideline neutral/normal/variant negative control did not change pixels');
  return {runId: doc.runId, frames, fingerprint: fingerprint.digest('hex'), value: contrast ?? measure(rule.method, pool, frames)};
}

async function replay(io, a, b, limits, viewport) {
  need(a.runId !== b.runId, 'capture and replay use the same run ID');
  const capturePaths = new Set(a.frames.map(f => f.image.path));
  need(!b.frames.some(f => capturePaths.has(f.image.path)), 'replay reuses the capture’s original image path');
  let max = 0;
  for (let i = 0; i < a.frames.length; i++) {
    const p = a.frames[i], q = b.frames[i];
    need(p.maskSha256 === q.maskSha256, 'replay changed visible or excluded subject mask');
    need(Object.keys(p.marks).every(k => p.marks[k][0] === q.marks[k][0] && p.marks[k][1] === q.marks[k][1]), 'replay changed landmark annotations');
    if (p.image.sha256 === q.image.sha256) continue;
    const [x, y] = await Promise.all([raster(io, p.image, viewport, 3), raster(io, q.image, viewport, 3)]);
    for (let k = 0; k < x.length; k++) max = Math.max(max, Math.abs(x[k] - y[k]));
    need(max <= limits.pixelMax, 'replay exceeded frozen pixel tolerance');
  }
  need(max <= limits.pixelMax && Math.abs(a.value - b.value) <= limits.metricMax, 'replay exceeded frozen pixel or metric tolerance');
  return max;
}
const hardFail = (rule, value) => rule.method === 'motion-range' && value === 0 || rule.hardLimit !== undefined &&
  (methods[rule.method][0] === 'higher' ? value < rule.hardLimit : value > rule.hardLimit);
const passed = (rule, value, bound) => !hardFail(rule, value) && (methods[rule.method][0] === 'higher' ? value >= bound : value <= bound);

function observationsOf(doc, freezeSha256, expected) {
  schema(doc, ['freezeSha256', 'samples']);
  need(doc.freezeSha256 === freezeSha256, 'observations point at a different freeze');
  return indexed(doc.samples, o => {
    fields(o, ['map', 'unit', 'metric', 'capture', 'replay']);
    const k = key(o.map, o.unit, o.metric);
    need(maps.includes(o.map) && id(o.unit) && id(o.metric) && expected.has(k), `unknown observation ${k}`);
    return k;
  }, 'observations.samples', 0);
}

export async function scoreAudit({root = defaultRoot, freezeSha256, observationsSha256, synthetic = false, maps:selection} = {}) {
  const io = files(root), issues = [], rows = [], refReport = [], projectDuplicates = new Map(), refDuplicates = new Map();
  let coverage, expected, rules, ruleDoc, frozen, actualSha, observations, actualObservationsSha, reference, pools, project, referenceError, observationsError;
  const issue = (stage, error) => {
    if (!(error instanceof Blocked)) throw error;
    issues.push({stage, reason: error.message});
    return error.message;
  };
  try {
    const raw = await io.read('freeze.json');
    actualSha = hash(raw);
    need(sha(freezeSha256) && actualSha === freezeSha256, 'no matching independent --freeze-sha256 trust anchor');
    frozen = io.parse(raw, 'freeze.json');
    schema(frozen, ['engineVersion', 'engineSha256', 'purpose', 'scope', 'documents']);
    need(frozen.engineVersion === ENGINE && frozen.engineSha256 === hash(await readFile(new URL(scriptUrl))), 'frozen scorer version or file digest mismatch');
    need(frozen.purpose === (synthetic ? 'synthetic' : 'audit') && ['pilot', 'full'].includes(frozen.scope), 'wrong bundle purpose or scope');
    fields(frozen.documents, ['rules', 'coverage', 'expected', 'reference', 'project']);
    ruleDoc = await io.json(frozen.documents.rules); rules = rulesOf(ruleDoc);
    coverage = coverageOf(await io.json(frozen.documents.coverage), rules);
    expected = expectedOf(await io.json(frozen.documents.expected), coverage, io);
    project = await io.json(frozen.documents.project);
    schema(project, ['game', 'revision', 'contract']);
    need(project.game === 'EmberQuay' && /^[a-f0-9]{40}$/.test(project.revision), 'invalid project source revision');
    await io.bytes(project.contract);
  } catch (error) { issue('freeze/rules/coverage', error); }

  if (issues.length === 0) {
    try {
      reference = await io.json(frozen.documents.reference); pools = referenceOf(reference, io);
      need(reference.origin.game === (synthetic ? 'SYNTHETIC' : 'CS2'), 'reference origin is not the required source');
      await io.bytes(reference.origin.contract);
    } catch (error) { referenceError = issue('reference', error); }
    try {
      const raw = await io.read('observations.json');
      actualObservationsSha = hash(raw);
      if (observationsSha256 !== undefined || !synthetic && frozen.scope === 'full') {
        need(sha(observationsSha256) && observationsSha256 === actualObservationsSha, 'no matching independent --observations-sha256 capture seal');
      }
      observations = observationsOf(io.parse(raw, 'observations.json'), actualSha, expected);
    } catch (error) { observationsError = issue('observations', error); }
  }
  const frozenError = issues.find(x => x.stage === 'freeze/rules/coverage')?.reason;
  if (frozenError) issues.push({stage: 'reference', reason: 'no CS2 raw basis verified without a valid frozen input set'},
    {stage: 'observations', reason: 'no project observations verified without a valid frozen input set'});
  function claim(index, fingerprint, entry) {
    const previous = index.get(fingerprint);
    if (previous) {
      const reason = `reused evidence: ${previous.label} and ${entry.label}`;
      (previous.entry.duplicate ??= []).push(reason);
      (entry.entry.duplicate ??= []).push(reason);
    } else index.set(fingerprint, entry);
  }
  const calibrated = new Map();
  async function calibrate(e, rule) {
    const id = key(e.metric, e.pool);
    if (calibrated.has(id)) return calibrated.get(id);
    const result = {pool: e.pool, metric: e.metric, bound: null, calibration: [], holdout: [], reasons: []};
    calibrated.set(id, result); refReport.push(result);
    try {
      const p = pools.get(e.pool);
      checkPool(p, rule);
      for (const [links, name, min] of [[p.calibration, 'calibration', ruleDoc.minCalibration], [p.holdout, 'holdout', ruleDoc.minHoldout]]) {
        list(links, `${p.id}: ${name}`, min);
        for (const link of links) {
          const data = await take(io, link, p, rule, reference.origin.contract, undefined);
          need(!hardFail(rule, data.value), `${p.id}: reference ${name} contains a hard failure`);
          claim(refDuplicates, key(rule.method, data.fingerprint), {label: `${p.id}/${name}/${link.path}`, entry: result});
          result[name].push({evidence: link, value: data.value});
        }
      }
      const high = methods[rule.method][0] === 'higher';
      result.bound = {direction: methods[rule.method][0], value: percentile(result.calibration.map(s => s.value), high ? .10 : .90)};
      result.holdoutRate = average(result.holdout.map(s => +passed(rule, s.value, result.bound.value)));
      need(result.holdoutRate >= ruleDoc.minHoldoutRate, `${p.id}: CS2 held-out pass rate below frozen minimum`);
    } catch (error) {
      if (!(error instanceof Blocked)) throw error;
      result.reasons.push(error.message);
    }
    return result;
  }

  if (expected && coverage) for (const [sample, e] of expected) {
    const u = coverage.get(key(e.map, e.unit)), rule = rules.get(e.metric), obs = observations?.get(sample);
    const row = {map: u.map, unit: u.id, kind: u.kind, sourceId: u.sourceId ?? null, label: u.label, region: u.region, group: u.group,
      dimension: rule.dimension, metric: e.metric, method: rule.method, unitOfMeasure: methods[rule.method][1],
      pool: e.pool, scope: null, value: null, replayValue: null, status: 'blocked', severity: null, reasons: [],
      projectEvidence: obs ? {capture: obs.capture, replay: obs.replay} : null, referenceEvidence: null};
    rows.push(row);
    if (frozenError) { row.reasons.push(frozenError); continue; }
    if (referenceError) row.reasons.push(referenceError);
    else await calibrate(e, rule);
    if (observationsError) row.reasons.push(observationsError);
    else if (!obs) row.reasons.push('expected observation missing');
    if (referenceError || !obs) continue;
    try {
      const pool = pools.get(e.pool);
      checkPool(pool, rule);
      row.scope = {condition: pool.condition, frameCount: pool.frameCount, fps: pool.fps, events: pool.events ?? []};
      const a = await take(io, obs.capture, pool, rule, project.contract, e.inlayMasks);
      const b = await take(io, obs.replay, pool, rule, project.contract, e.inlayMasks);
      need(!refDuplicates.has(key(rule.method, a.fingerprint)) && !refDuplicates.has(key(rule.method, b.fingerprint)), 'project observation reuses a reference raster sequence');
      row.fingerprints = unique([key(rule.method, a.fingerprint), key(rule.method, b.fingerprint)]);
      for (const fingerprint of row.fingerprints) claim(projectDuplicates, fingerprint, {label: sample, entry: row});
      row.replayPixelMax = await replay(io, a, b, ruleDoc.replay, pool.viewport);
      row.value = a.value; row.replayValue = b.value;
    } catch (error) {
      if (!(error instanceof Blocked)) throw error;
      row.reasons.push(error.message);
    }
  }
  for (const result of refReport) {
    result.reasons.push(...(result.duplicate ?? [])); delete result.duplicate;
    if (result.reasons.length) result.bound = null;
  }
  for (const row of rows) {
    row.reasons.push(...(row.duplicate ?? [])); delete row.duplicate;
    if (row.fingerprints?.some(f => refDuplicates.has(f))) row.reasons.push('project observation reuses a reference raster sequence');
    delete row.fingerprints;
    const result = calibrated.get(key(row.metric, row.pool));
    if (result) {
      row.referenceEvidence = result.bound;
      row.reasons.push(...result.reasons);
    }
    if (row.reasons.length || row.value === null || !result?.bound) continue;
    const rule = rules.get(row.metric), bound = result.bound.value;
    if (passed(rule, row.value, bound) !== passed(rule, row.replayValue, bound) || hardFail(rule, row.value) !== hardFail(rule, row.replayValue)) {
      row.reasons.push('capture/replay straddle a frozen decision boundary'); continue;
    }
    row.status = passed(rule, row.value, bound) ? 'pass' : 'fail';
    if (hardFail(rule, row.value)) row.severity = 'hard-fail';
  }

  function counts(registry, samples) {
    const measured = samples.filter(s => s.status !== 'blocked').length;
    return {expected: registry, measured, blocked: registry === null ? null : registry - measured, passed: samples.filter(s => s.status === 'pass').length};
  }
  // Validate the whole bundle (including cross-map duplicate evidence) before selecting cards.
  // Library callers can still recompute historical bundles in their original ledger order.
  const registered = unique(Array.from(coverage?.values() ?? [], u=>u.map));
  const archived = registered.length===2 && registered.includes('cyber') && registered.includes('harbor');
  const requested = gateMaps(selection ?? (archived ? registered : undefined));
  const scorecards = requested.map(map => {
    const allUnits = coverage ? [...coverage.values()].filter(u => u.map === map) : [];
    const local = rows.filter(r => r.map === map);
    const missing = !allUnits.length || !local.length || local.some(r=>!r.referenceEvidence);
    const reason = missing ? '无基线：缺少已冻结的地图样本或有效参考池' : undefined;
    // Keep v1's twelve empty dimension placeholders on missing input. Other maps have
    // no registered denominators to report until their coverage ledger is supplied.
    if (!allUnits.length && map!=='cyber' && map!=='harbor')
      return {map, status:'blocked', reason, score:null, dimensions:[], worstRegions:[], blockedRegions:[], severeFailures:[]};
    const cards = dimensions.map(dimension => {
      const byKind = Object.entries(kinds).filter(([, d]) => d === dimension).map(([kind]) => {
        const units = allUnits.filter(u => u.kind === kind), applicable = local.filter(r => r.kind === kind);
        const gaps = [];
        if (!units.length) gaps.push(`missing ${kind} denominator`);
        const known = kind === 'uniform' ? Array.from({length: 6}, (_, i) => `uniform-${i}`) : kind === 'weapon' ? ['rifle', 'sniper', 'knife'] : [];
        if (frozen?.scope === 'full') {
          for (const unit of units) if (!unit.sourceId) gaps.push(`missing independent source ID for ${unit.id}`);
          for (const asset of known) if (!units.some(u => u.asset === asset)) gaps.push(`missing ${kind} ${asset}`);
          if (kind === 'weapon-action') for (const from of ['rifle', 'sniper', 'knife']) for (const to of ['rifle', 'sniper', 'knife']) {
            if (from !== to && !units.some(u => u.action === 'switch' && u.weapons[0] === from && u.weapons[1] === to)) gaps.push(`missing weapon switch ${from} -> ${to}`);
          }
        }
        return {kind, units: coverage ? units.length : null, ...counts(units.length ? units.reduce((n, u) => n + u.metrics.length, 0) : null, applicable), gaps};
      });
      const inDim = local.filter(r => r.dimension === dimension), groups = new Map();
      for (const row of inDim) {
        const k = key(row.metric, row.group);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(row);
      }
      const groupStats = [...groups.values()].map(samples => {
        const {metric, group} = samples[0], c = counts(samples.length, samples), rate = c.blocked ? null : c.passed / c.expected;
        return {metric, group, ...c, score: rate === null ? null : score(rate), rate, status: rate === null ? 'blocked' :
          rate < rules.get(metric).acceptanceRate || samples.some(r => r.severity) ? 'fail' : 'pass'};
      });
      const blocked = Boolean(frozenError) || byKind.some(k => k.gaps.length || k.blocked) || !groupStats.length || groupStats.some(g => g.status === 'blocked');
      const rate = blocked ? null : average(unique(groupStats.map(g => g.metric)).map(m => average(groupStats.filter(g => g.metric === m).map(g => g.rate))));
      return {dimension, status: blocked ? 'blocked' : groupStats.some(g => g.status === 'fail') ? 'fail' : 'pass',
        score: rate === null ? null : score(rate), rate, coverage: byKind, groups: groupStats};
    });
    const regionRows = new Map();
    for (const row of local) {
      if (!regionRows.has(row.region)) regionRows.set(row.region, []);
      regionRows.get(row.region).push(row);
    }
    const regions = [...regionRows].map(([region, samples]) => {
      const c = counts(samples.length, samples);
      return {region, ...c, score: c.blocked ? null : score(c.passed / c.expected)};
    });
    const status = cards.some(d => d.status === 'blocked') ? 'blocked' : cards.some(d => d.status === 'fail') ? 'fail' : 'pass';
    return {map, status, reason, score: status === 'blocked' ? null : score(average(cards.map(d => d.rate))), dimensions: cards,
      worstRegions: regions.filter(r => r.score !== null).sort((a, b) => a.score - b.score).slice(0, 5),
      blockedRegions: regions.filter(r => r.blocked), severeFailures: local.filter(r => r.severity).map(r => ({region: r.region, unit: r.unit, metric: r.metric, value: r.value}))};
  });
  const trialStatus = scorecards.some(c => c.status === 'blocked') ? 'blocked' : scorecards.some(c => c.status === 'fail') ? 'fail' : 'pass';
  // This version measures trials; there is no manifest field or CLI switch that authorizes formal release.
  if (!synthetic) {
    for (const card of scorecards) for (const entry of [card, ...card.dimensions]) {
      entry.trialStatus = entry.status; entry.trialScore = entry.score;
      entry.status = 'blocked'; entry.score = null;
    }
    for (const row of rows) { row.trialStatus = row.status; row.status = 'blocked'; }
  }
  return {schemaVersion: 1, engineVersion: ENGINE, freezeSha256: actualSha ?? null, observationsSha256: actualObservationsSha ?? null, purpose: frozen?.purpose ?? null,
    scope: frozen?.scope ?? null, projectRevision: project?.revision ?? null, referenceBuild: reference?.origin?.build ?? null,
    status: synthetic ? trialStatus : 'blocked', trialStatus, releaseReady: false,
    missingProof, issues, reference: refReport, scorecards, samples: rows.filter(row=>requested.includes(row.map))};
}

async function main(args) {
  const {values,maps} = gateArgs({args,options:{
    root:{type:'string'}, out:{type:'string'}, synthetic:{type:'boolean'},
    'freeze-sha256':{type:'string'}, 'observations-sha256':{type:'string'},
  }});
  const opts = {...values,maps,freezeSha256:values['freeze-sha256'],observationsSha256:values['observations-sha256']};
  const report = await scoreAudit(opts), json = JSON.stringify(report, null, 2) + '\n';
  if (opts.out) await writeFile(opts.out, json, {flag: 'wx'});
  else process.stdout.write(json);
  process.exitCode = report.status === 'blocked' ? 2 : report.status === 'fail' ? 1 : 0;
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === scriptUrl) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 64; });
}
