export const distances = [2, 5, 10, 15, 18];
export const limits = {
  bandRelativeToPlayerDb: {
    2: { min: -1, max: 1 },
    5: { min: -3 },
    10: { min: -10, max: -6 },
    15: { min: -15, max: -10 },
    18: { min: -20, max: -13 },
  },
  minBandDrop2To15Db: 8, favoredEarDb: 6, clipDbfs: 0,
};

// Keyed by cue and distance. Only the two explicitly panned steps are off center.
export function checkAudioLevels(levels) {
  const failures = [];
  const steps = distances.map(d => [`step${d}`, d, 0]);
  steps.push(['left5', 5, -1], ['right5', 5, 1]);
  const names = ['player', ...steps.map(([name]) => name), ...distances.map(d => `shot${d}`)];
  for (const name of names) {
    const row = levels?.[name];
    if (!['rmsDbfs', 'bandDbfs', 'peakDbfs', 'rightMinusLeftDb'].every(k => Number.isFinite(row?.[k]))) {
      failures.push(`${name}: missing or invalid PCM metrics`);
    } else if (row.peakDbfs >= limits.clipDbfs) {
      failures.push(`${name}: clipping`);
    }
  }
  if (failures.length) return { pass: false, failures };

  const drop = levels.step2.bandDbfs - levels.step15.bandDbfs;
  if (drop < limits.minBandDrop2To15Db) {
    failures.push(`2→15 m: band drop ${drop.toFixed(2)} dB below ${limits.minBandDrop2To15Db} dB`);
  }

  let previous;
  for (const [name, d, pan] of steps) {
    const row = levels[name];
    if (d === 2 && row.rmsDbfs > levels.player.rmsDbfs) failures.push(`${name}: louder than player`);
    if (row.rmsDbfs >= levels[`shot${d}`].rmsDbfs) failures.push(`${name}: must be quieter than shot`);
    const { min, max } = limits.bandRelativeToPlayerDb[d];
    const band = row.bandDbfs - levels.player.bandDbfs;
    if (band < min || (max !== undefined && band > max)) {
      const expected = max === undefined ? `>= ${min}` : `${min} to ${max}`;
      failures.push(`${name}: band ${band.toFixed(2)} dB vs player, expected ${expected} dB`);
    }
    if (pan) {
      if (pan * row.rightMinusLeftDb < limits.favoredEarDb) failures.push(`${name}: wrong or weak pan`);
    } else {
      if (previous && (row.rmsDbfs >= previous.rmsDbfs || row.bandDbfs >= previous.bandDbfs)) {
        failures.push(`${name}: total and band RMS must both decrease`);
      }
      previous = row;
    }
  }
  return { pass: !failures.length, failures };
}
