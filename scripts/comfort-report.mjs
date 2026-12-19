import {comfortFailures} from './comfort-metrics.mjs';
import {GATE_MAPS} from './gate-maps.mjs';

// Validate the complete matrix in Node, independently of the browser sampler.
// No averages, per-map allowances or previous run's evidence.
export function reportFailures(rows) {
  if (!GATE_MAPS.length) throw Error('empty map registry');
  const missing = new Set(GATE_MAPS.flatMap(map => (map === 'cyber' ? ['spawn', 'lane', 'facade', 'turbine'] : ['spawn', 'lane', 'facade']).flatMap(view =>
    ['still', 'pan', 'turn'].map(motion => `${map}/${view}/${motion}`))));
  const failures = [];
  for (const {map, view, motion, metrics} of rows) {
    const key = `${map}/${view}/${motion}`;
    if (!missing.delete(key)) failures.push(`${key}: unexpected or repeated sample`);
    for (const failure of comfortFailures(metrics)) failures.push(`${key}: ${failure}`);
  }
  for (const key of missing) failures.push(`${key}: missing sample`);
  return failures;
}
