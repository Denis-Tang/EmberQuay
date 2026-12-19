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

export function verifyShards(files, current) {
  const pending = new Map(planShards().map(s => [s.id, s.runs]));
  const chromium = files[0]?.chromium;
  const samples = {surface:[], comfort:[], viewmodel:[], 'cyber-art':[]};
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
          (gate === 'surface' && r.quality !== quality)))
        throw Error(id + ': empty or misplaced samples for ' + gate);
      samples[gate].push(...rows);
    }
  }
  if (pending.size) throw Error('Missing shards: ' + [...pending.keys()].join(', '));

  const failures = [...reportFailures(samples.comfort), ...checkCyberArt(samples['cyber-art'])];
  for (const run of surfaceRuns(GATE_MAPS)) {
    const rows = samples.surface.filter(r => r.map === run.map && r.quality === run.quality);
    failures.push(...surfaceFailures(rows, run));
  }
  checkViewmodels(samples.viewmodel);
  if (failures.length) throw Error(failures.join('\n'));
  return Object.fromEntries(Object.entries(samples).map(([gate, rows]) => [gate, rows.length]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Preserve per-artifact directories so duplicate files cannot overwrite one another.
  const dir = process.argv[2];
  const files = readdirSync(dir, {recursive:true, withFileTypes:true}).filter(f => f.isFile())
    .map(f => JSON.parse(readFileSync(join(f.parentPath, f.name), 'utf8')));
  console.log('Full render matrix PASS', verifyShards(files, revision()));
}
