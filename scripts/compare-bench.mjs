// Compare two bench-gpu.mjs reports: median of runs per map/phase, candidate vs baseline.
//   node scripts/compare-bench.mjs <baseline/bench.json> <candidate/bench.json> [--max-regress 0.10]
// Exits 1 if a play-phase GPU or CPU metric regresses beyond the tolerance, or if the two
// reports were taken on a different GPU or at a different viewport size.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { gpuRampGate } from './host-gates.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true,
  options: { 'max-regress': { type: 'string', default: '0.10' } } });
const [basePath, candPath] = positionals;
if (!basePath || !candPath) throw new Error('usage: compare-bench.mjs <baseline.json> <candidate.json>');
const tolerance = Number(values['max-regress']);
const [base, cand] = await Promise.all([basePath, candPath].map(async p => JSON.parse(await readFile(p, 'utf8'))));

const median = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const metrics = ['fps', 'gpuMsPerFrameMean', 'gpuMsPerFrameP95', 'gpuMsPerSecond', 'cpuMsP50', 'cpuMsPerSecond', 'drawCallsP50', 'trianglesP50'];
const gated = ['gpuMsPerFrameMean', 'cpuMsP50'];
const collapse = runs => {
  const out = {};
  for (const phase of Object.keys(runs[0].summary)) {
    out[phase] = Object.fromEntries(metrics.map(m => [m, median(runs.map(r => r.summary[phase]?.[m]))]));
    const sections = new Set(runs.flatMap(r => Object.keys(r.summary[phase]?.sections ?? {})));
    out[phase].sections = Object.fromEntries([...sections].map(k => [k, median(runs.map(r => r.summary[phase]?.sections?.[k] ?? 0))]));
  }
  return out;
};

if (base.gpuName !== cand.gpuName) throw new Error(`different GPUs: ${base.gpuName} vs ${cand.gpuName}`);
if (base.options.width !== cand.options.width || base.options.height !== cand.options.height) throw new Error('different window sizes');
let failed = false;
console.log(`GPU ${cand.gpuName}; window ${cand.options.width}x${cand.options.height}`);
const ramp = report => {
  const { mean, samples } = gpuRampGate(report.results);
  return `${mean?.toFixed(3) ?? 'n/a'} (n=${samples})`;
};
console.log(`Entry GPU first 10 / steady: ${ramp(base)} → ${ramp(cand)}`);
for (const map of Object.keys(base.results)) {
  if (!cand.results[map]) continue;
  const b = collapse(base.results[map]), c = collapse(cand.results[map]);
  const bq = base.results[map][0], cq = cand.results[map][0];
  console.log(`\n## ${map}  baseline ${bq.quality} ${bq.viewport.join('x')}  →  candidate ${cq.quality} ${cq.viewport.join('x')}`);
  for (const phase of Object.keys(b)) {
    if (!c[phase]) continue;
    console.log(`  [${phase}]`);
    for (const m of metrics) {
      const x = b[phase][m], y = c[phase][m];
      const change = x ? (y - x) / x : 0;
      const bad = phase === 'play' && gated.includes(m) && change > tolerance;
      failed ||= bad;
      console.log(`    ${m.padEnd(18)} ${String(x).padStart(10)} → ${String(y).padStart(10)}  ${(change * 100).toFixed(1).padStart(6)}%${bad ? '  REGRESSION' : ''}`);
    }
    const keys = new Set([...Object.keys(b[phase].sections), ...Object.keys(c[phase].sections)]);
    console.log('    sections (GPU ms/frame): ' + [...keys].map(k => `${k} ${b[phase].sections[k] ?? 0}→${c[phase].sections[k] ?? 0}`).join(', '));
  }
}
process.exit(failed ? 1 : 0);
