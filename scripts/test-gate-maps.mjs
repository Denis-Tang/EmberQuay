// Gates default to every district and refuse map ids they would not measure.
// Run: node --test scripts/test-gate-maps.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { DISTRICT_IDS } from '../src/districts.js';
import { GATE_MAPS, gateMaps } from './gate-maps.mjs';

test('gates cover every district unless narrowed', () => {
  assert.deepEqual(GATE_MAPS, DISTRICT_IDS);
  for (const value of [undefined, '', 'all']) assert.deepEqual(gateMaps(value), DISTRICT_IDS);
  assert.deepEqual(gateMaps('ruins, cyber'), ['ruins', 'cyber']);
});

test('unknown or repeated maps fail the run', () => {
  assert.throws(() => gateMaps('cyber,moon'), /unknown map moon/);
  assert.throws(() => gateMaps('harbor,harbor'), /repeated map/);
});
