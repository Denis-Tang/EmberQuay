import assert from 'node:assert/strict';
import test from 'node:test';
import { blindWav, checkAudioLevels, checkCombatMix } from './audio-levels.mjs';

test('blind tracks share a fixed boost without changing the mix or clipping', () => {
  const data = Float32Array.of(.08,-.02);
  const clip = blindWav(data,48000);
  assert.deepEqual(data,Float32Array.of(.08,-.02));
  for (const [i,x] of data.entries()) {
    const ratio = clip.readInt16LE(44+2*i)/32767/x;
    assert.ok(Math.abs(20*Math.log10(ratio)-16)<.01);
  }
  assert.throws(()=>blindWav(Float32Array.of(-.13),48000),/-2 dBFS/);
});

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

test('the combat gate checks both cold and warm guns, material variants, masking and silence', () => {
  const row = (rmsDbfs, rightMinusLeftDb = 0) =>
    ({rmsDbfs, bandDbfs:rmsDbfs-4, rightMinusLeftDb, peakDbfs:rmsDbfs+12});
  const levels = {
    walk:row(-42), crouch:row(-49), sprint:row(-40), land:row(-38),
    step5:row(-44), wall5:row(-48), rear5:row(-46), hurtLeft:row(-32,-5), hurtRight:row(-32,5),
    rifle:row(-31), sniper:row(-24),
    left8:row(-36,-11), right8:row(-36,11), right40:row(-46,10),
    sniper8:row(-34,10), sniper40:row(-43,11),
    liveWalk:row(-36), liveNear:row(-30), liveRifle:row(-27), liveSniper:row(-20), liveStep5:row(-38),
    liveStep18:row(-54), liveAim:row(-45),
  };
  const mix = {entryGunOverWalk:6, gunOverWalk44100:6.3, gunOverWalk96000:6.2,
    onShot:-10, betweenShots:-9, crossfire:-12, airPeak:-63, reloadPeak:-39, takes:36, maxSimilarity:.84,
    sniperOnset:-14, sniperTail:-10, minStepRetention:-2,
    rifleBodyDb:-1, rifleAttackDb:1, rifleMinT90Ms:190, rifleMaxT90Ms:275, rifleRippleDb:2.25,
    sniperBodyDb:-7, rifleSideDb:-15, sniperSideDb:-17,
    depthTakes:36, slow2OverFast5:1, slow3OverFast9:5, slow9OverFast16:4.5, tilt3Over16:2,
    quietest:-42, spread:1, attack:1, tail:-75, stepDecay:10, heelOverScuff:18, peak:-1, muted:-120};
  assert.deepEqual(checkCombatMix(levels,mix),[]);
  for (const [name,value] of Object.entries({
    liveNear:row(-30.01), liveStep5:undefined, rifle:{...levels.rifle,peakDbfs:0},
    sniper8:row(-34,-10), right40:row(-41), wall5:row(-44), rear5:row(-52), walk:row(NaN), hurtLeft:row(-32,2),
  })) assert.ok(checkCombatMix({...levels,[name]:value},mix).length, name);
  for (const [name,value] of Object.entries({
    entryGunOverWalk:5.9, gunOverWalk96000:5.84, onShot:-10.1, betweenShots:undefined, takes:35, maxSimilarity:1,
    sniperOnset:-14.01, sniperTail:undefined, minStepRetention:-2.01,
    rifleBodyDb:-13.95, rifleAttackDb:.99, rifleMinT90Ms:189, rifleMaxT90Ms:276, rifleRippleDb:2.26,
    sniperBodyDb:-28.43, rifleSideDb:-Infinity, sniperSideDb:-7.9,
    stepDecay:9.99, heelOverScuff:17.99,
    depthTakes:35, slow2OverFast5:-1.73, slow3OverFast9:4.99, slow9OverFast16:undefined, tilt3Over16:1.99,
    crossfire:-12.1, airPeak:-62.9, reloadPeak:-36, quietest:-150, spread:5, attack:-10, tail:-60, peak:-.6, muted:-119,
  })) assert.ok(checkCombatMix(levels,{...mix,[name]:value}).length, name);
  assert.ok(checkCombatMix(levels).length);
});
