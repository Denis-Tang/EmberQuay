// The one map list for gates. Any gate whose result depends on map content runs on every district
// by default, so a new district is covered without editing each gate. `--maps a,b` narrows a run;
// unknown or repeated ids fail instead of silently measuring nothing.
import { DISTRICT_IDS } from '../src/districts.js';

export const GATE_MAPS = Object.freeze([...DISTRICT_IDS]);

export function gateMaps(value) {
  if (value === undefined || value === '' || value === 'all') return [...GATE_MAPS];
  const maps = String(value).split(',').map(id => id.trim());
  const unknown = maps.filter(id => !GATE_MAPS.includes(id));
  if (unknown.length) throw new Error(`unknown map ${unknown.join(', ')}; expected ${GATE_MAPS.join(', ')} or all`);
  if (new Set(maps).size !== maps.length) throw new Error(`repeated map in ${value}`);
  return maps;
}
