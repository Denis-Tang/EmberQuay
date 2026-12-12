import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {gateMaps} from './gate-maps.mjs';
import {gateArgs} from './isolated-gates.mjs';

// Samples come from one fixed-rate, real-hardware OS trace, not from rAF or draw-call estimates.
export function check2kLoad({ setup, maps }, selection) {
  for (const key of ['machine', 'gpu', 'driver', 'browser', 'sampler']) {
    assert.ok(typeof setup?.[key] === 'string' && setup[key].trim(), `missing measured setup.${key}`);
  }
  assert.equal(setup.preset, 'high');
  assert.deepEqual(setup.viewport, [2560, 1440]);
  assert.ok(Number.isFinite(setup.targetFps) && setup.targetFps > 0, 'missing common fixed-rate target');
  const report = {};
  // Direct callers can still validate archived two-map traces. CLI always supplies the requested scope.
  const archived = maps?.cyber && maps.harbor && Object.keys(maps).length === 2;
  const selected = selection ?? (archived ? Object.keys(maps) : undefined);
  for (const map of gateMaps(selected)) {
    const pairs = maps?.[map];
    assert.ok(Array.isArray(pairs) && pairs.length >= 3, `${map}: need at least three matched captures`);
    report[map] = pairs.map(({ reference, candidate }, i) => {
      const label = `${map} #${i + 1}`;
      for (const sample of [reference, candidate]) {
        assert.ok(sample && Number.isFinite(sample.seconds) && sample.seconds >= 12, `${label}: sample is too short`);
        assert.ok(Number.isFinite(sample.fps) && Math.abs(sample.fps - setup.targetFps) <= .5,
          `${label}: fixed cadence must match ${setup.targetFps} FPS (±0.5 FPS)`);
        for (const key of ['cpuMsPerSecond', 'gpuMsPerSecond']) {
          assert.ok(Number.isFinite(sample[key]) && sample[key] > 0, `${label}: missing real ${key}`);
        }
      }
      assert.ok(Math.abs(reference.fps - candidate.fps) <= .5, `${label}: compare matching actual frame rates`);
      const cpuRatio = candidate.cpuMsPerSecond / reference.cpuMsPerSecond;
      const gpuRatio = candidate.gpuMsPerSecond / reference.gpuMsPerSecond;
      assert.ok(cpuRatio <= .5 && gpuRatio <= .5, `${label}: CPU ${cpuRatio.toFixed(3)}×, GPU ${gpuRatio.toFixed(3)}× (must both be ≤0.5×)`);
      return { cpuRatio, gpuRatio };
    });
  }
  return report;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const {maps, positionals} = gateArgs({allowPositionals:true});
  const [file] = positionals;
  assert.ok(file && positionals.length === 1, 'Usage: npm run check:2k-load -- <same-machine trace summary JSON> [--maps a,b]');
  console.log(JSON.stringify(check2kLoad(JSON.parse(await readFile(file, 'utf8')), maps), null, 2));
}
