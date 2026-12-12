import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAudioLevels } from './audio-levels.mjs';

function fixture() {
  const row = (rmsDbfs, bandDbfs, rightMinusLeftDb = 0) =>
    ({ rmsDbfs, bandDbfs, rightMinusLeftDb, peakDbfs: -.001 });
  return {
    player: row(-40, -44), step2: row(-40, -45), step5: row(-42, -47),
    step10: row(-48, -54), step15: row(-54, -59), step18: row(-55, -64),
    left5: row(-42, -47, -6), right5: row(-42, -47, 6),
    shot2: row(-30, -34), shot5: row(-33, -37), shot10: row(-36, -40),
    shot15: row(-40, -44), shot18: row(-44, -48),
  };
}

test('band minima, player ceiling and 6 dB ear advantage are inclusive even at low levels', () => {
  assert.deepEqual(checkAudioLevels(fixture()), { pass: true, failures: [] });
});

test('band maxima are inclusive', () => {
  const levels = fixture();
  levels.step2.bandDbfs = -43;
  levels.step10.bandDbfs = -50;
  levels.step15.bandDbfs = -54;
  levels.step18.bandDbfs = -57;
  assert.deepEqual(checkAudioLevels(levels), { pass: true, failures: [] });
});

test('a decreasing but flat band curve fails the 2→15 m drop independently of point checks', () => {
  const levels = fixture();
  levels.step5.bandDbfs = -45.25;
  levels.step10.bandDbfs = -45.75;
  levels.step15.bandDbfs = -46;
  const result = checkAudioLevels(levels);
  assert.equal(result.pass, false);
  assert.ok(result.failures.some(message => message.includes('band drop 1.00 dB')));

  // Both miss the 15 m range. Only the exact 8 dB drop passes the drop check.
  levels.step10.bandDbfs = -51;
  levels.step15.bandDbfs = -52.999;
  assert.ok(checkAudioLevels(levels).failures.some(message => message.includes('band drop')));
  levels.step15.bandDbfs = -53;
  assert.ok(!checkAudioLevels(levels).failures.some(message => message.includes('band drop')));
});

for (const [cue, key, value, reason] of [
  ['step2', 'bandDbfs', -45.001, 'band'],
  ['step2', 'bandDbfs', -42.999, 'band'],
  ['step5', 'bandDbfs', -47.001, 'band'],
  ['left5', 'bandDbfs', -47.001, 'band'],
  ['right5', 'bandDbfs', -47.001, 'band'],
  ['step10', 'bandDbfs', -54.001, 'band'],
  ['step10', 'bandDbfs', -49.999, 'band'],
  ['step15', 'bandDbfs', -59.001, 'band'],
  ['step15', 'bandDbfs', -53.999, 'band'],
  ['step18', 'bandDbfs', -64.001, 'band'],
  ['step18', 'bandDbfs', -56.999, 'band'],
  ['step10', 'rmsDbfs', -42, 'decrease'],
  ['step15', 'bandDbfs', -54, 'decrease'],
  ['left5', 'rightMinusLeftDb', 12, 'pan'],
  ['right5', 'rightMinusLeftDb', 5.999, 'pan'],
  ['step2', 'rmsDbfs', -39.999, 'player'],
  ['shot15', 'rmsDbfs', -54, 'shot'],
  ['shot18', 'peakDbfs', 0, 'clipping'],
  ['right5', 'peakDbfs', .1, 'clipping'],
  ['player', 'rmsDbfs', null, 'invalid'],
  ['step5', 'bandDbfs', -Infinity, 'invalid'],
]) test(`reject ${cue} ${key} = ${value}`, () => {
  const levels = fixture();
  levels[cue][key] = value;
  const result = checkAudioLevels(levels);
  assert.equal(result.pass, false);
  const expected = reason === 'band' ? `${cue}: band` : reason;
  assert.ok(result.failures.some(message => message.includes(expected)), result.failures.join(', '));
});

test('missing distances or references cannot silently skip comparisons', () => {
  const levels = fixture();
  delete levels.step10;
  delete levels.shot2;
  const result = checkAudioLevels(levels);
  assert.equal(result.pass, false);
  assert.equal(result.failures.length, 2);
});
