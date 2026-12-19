import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { planShards, renderer, revision } from './gate-shards.mjs';
import { GATE_MAPS } from './gate-maps.mjs';
import { surfaceFailures, surfaceRuns } from './sample-surface.mjs';
import { reportFailures } from './comfort-report.mjs';
import { checkCyberArt } from './cyber-art.mjs';
import { unstable, viewmodelSamples } from './sample-viewmodels.mjs';

let expectedViewmodels;
function checkViewmodels(rows) {
  const key = ({label, lighting, flat, name, patch}) => JSON.stringify([label, lighting, flat, name, patch]);
  expectedViewmodels ??= viewmodelSamples().map(key);
  const missing = new Set(expectedViewmodels);
  if (missing.size !== expectedViewmodels.length) throw Error('Duplicate viewmodel sample definition');
  for (const row of rows) {
    if (!missing.delete(key(row))) throw Error('Unexpected or duplicate viewmodel sample ' + key(row));
    if (![row.samples, row.spikes, row.peak, row.local].every(v => Number.isInteger(v) && v >= 0) ||
        !row.samples || unstable(row)) throw Error('Invalid or unstable viewmodel sample ' + key(row));
  }
  if (missing.size) throw Error('Missing viewmodel sample ' + missing.values().next().value);
}

// Partial mode is for local development only. It judges the requested shards
// with the same rules, but never stands in for the full matrix that PR checks require.
export function verifyShards(files, current, {partial} = {}) {
  const pending = new Map(planShards().map(s => [s.id, s.runs]));
  const chromium = files[0]?.chromium;
  const samples = {surface:[], comfort:[], viewmodel:[], 'cyber-art':[]};
  const covered = [];
  // partial lists the exact shard ids that were requested; every one must be present.
  if (partial !== undefined) {
    if (!Array.isArray(partial) || !partial.length || partial.some(id => !pending.has(id)) || new Set(partial).size !== partial.length)
      throw Error('Partial check needs planned shard ids without repeats');
    const ids = files.map(f => f.id).sort();
    if (JSON.stringify(ids) !== JSON.stringify([...partial].sort()))
      throw Error(`Partial evidence ${ids.join(', ') || '(none)'} does not match requested ${partial.join(', ')}`);
  }
  for (const file of files) {
    const {id, runs, sha, tree, run} = file;
    const expected = pending.get(id);
    if (!pending.delete(id)) throw Error('Unknown or duplicate shard ' + id);
    if (!isDeepStrictEqual({sha, tree, run}, current) || !isDeepStrictEqual(file.renderer, renderer) ||
        typeof chromium !== 'string' || !chromium.trim() || chromium !== file.chromium)
      throw Error(id + ': wrong revision, attempt, Chromium or renderer');
    if (!Array.isArray(runs) || !isDeepStrictEqual(runs.map(({rows, ...params}) => params), expected))
      throw Error(id + ': missing or unexpected runs or settings');
    for (const {gate, map, quality, rows} of runs) {
      if (!Array.isArray(rows) || !rows.length || rows.some(r => r.map !== map ||
          ((gate === 'surface' || gate === 'cyber-art') && r.quality !== quality)))
        throw Error(id + ': empty or misplaced samples for ' + gate);
      samples[gate].push(...rows);
      covered.push({gate, map, quality});
    }
  }
  if (partial === undefined && pending.size) throw Error('Missing shards: ' + [...pending.keys()].join(', '));

  // Full mode judges every map. Partial mode keeps each present map's complete
  // rules (missing, repeated and over-limit samples still fail) and only drops
  // the maps that were not collected.
  const has = (gate, map) => partial === undefined || covered.some(c => c.gate === gate && c.map === map);
  const onMap = gate => failure => has(gate, failure.split('/')[0]);
  const failures = [
    ...(partial !== undefined && !samples.comfort.length ? [] : reportFailures(samples.comfort).filter(onMap('comfort'))),
    ...checkCyberArt(samples['cyber-art'], partial === undefined ? undefined : covered.filter(c=>c.gate==='cyber-art')),
  ];
  for (const run of surfaceRuns(GATE_MAPS)) {
    if (partial !== undefined && !covered.some(c => c.gate === 'surface' && c.map === run.map && c.quality === run.quality)) continue;
    const rows = samples.surface.filter(r => r.map === run.map && r.quality === run.quality);
    failures.push(...surfaceFailures(rows, run));
  }
  if (partial === undefined || covered.some(c => c.gate === 'viewmodel')) checkViewmodels(samples.viewmodel);
  if (failures.length) throw Error(failures.join('\n'));
  return Object.fromEntries(Object.entries(samples).map(([gate, rows]) => [gate, rows.length]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = process.argv.find(arg => arg.startsWith('--partial='));
  const partial = flag?.slice('--partial='.length).split(',');
  const dir = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  // Preserve per-artifact directories so duplicate files cannot overwrite one another.
  const files = readdirSync(dir, {recursive:true, withFileTypes:true}).filter(f => f.isFile())
    .map(f => JSON.parse(readFileSync(join(f.parentPath, f.name), 'utf8')));
  const result = verifyShards(files, revision(), {partial});
  if (partial) console.log(`Partial render check PASS (${files.map(f => f.id).join(', ')}) — local only, not a full matrix pass`, result);
  else console.log('Full render matrix PASS', result);
}
