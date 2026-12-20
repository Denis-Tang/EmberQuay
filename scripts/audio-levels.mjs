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
  minDepthDb: { slow2OverFast5: 1, slow3OverFast9: 5, slow9OverFast16: 4.5, tilt3Over16: 2 },
  minGunOverWalkDb: 6, minNearOverFarDb: 6, minGunEarDb: 4,
  minStepInBurstDb: -10, minCrossfireDb: -12, minRetentionDb: -2, maxMixPeakDbfs: -1,
};

function checkRows(levels, names) {
  const failures = [];
  for (const name of names) {
    const row = levels?.[name];
    if (!['rmsDbfs','bandDbfs','peakDbfs','rightMinusLeftDb'].every(k => Number.isFinite(row?.[k]))) {
      failures.push(`${name}: missing or invalid PCM metrics`);
    } else if (row.peakDbfs >= limits.clipDbfs) {
      failures.push(`${name}: clipping`);
    }
  }
  return failures;
}

export function checkCombatMix(levels, mix = {}) {
  const failures = checkRows(levels, [
    'walk','crouch','sprint','land','step5','wall5','rear5','hurtLeft','hurtRight','rifle','sniper',
    'left8','right8','right40','sniper8','sniper40','liveWalk','liveNear',
    'liveRifle','liveSniper','liveStep5','liveStep18','liveAim',
  ]);
  if (failures.length) return failures;
  const range = (key,value,min,max=Infinity) => {
    if (!Number.isFinite(value) || value<min || value>max) failures.push(`${key}: ${value} outside [${min}, ${max}]`);
  };
  const diff = (a,b,k='rmsDbfs') => levels[a][k]-levels[b][k];
  range('walk over crouch',diff('walk','crouch'),5);
  range('sprint over walk',diff('sprint','walk'),1,5);
  range('land over walk',diff('land','walk'),2,7);
  range('occlusion',diff('step5','wall5','bandDbfs'),2,8);
  range('rear',diff('step5','rear5','bandDbfs'),1,5);
  range('left hit direction',-levels.hurtLeft.rightMinusLeftDb,4,12);
  range('right hit direction',levels.hurtRight.rightMinusLeftDb,4,12);
  for (const [name,side] of [['left8',-1],['right8',1],['sniper8',1]]) {
    range(name+' pan',levels[name].rightMinusLeftDb*side,limits.minGunEarDb);
    range(name+' over walk',diff(name,'walk'),limits.minGunOverWalkDb,14);
  }
  range('near rifle',diff('right8','right40'),limits.minNearOverFarDb);
  range('near sniper',diff('sniper8','sniper40'),limits.minNearOverFarDb);
  range('local rifle over remote',diff('rifle','right8'),2,9);
  range('sniper over rifle',diff('sniper','rifle'),2,9);
  range('warm rifle over walk',diff('liveNear','liveWalk'),limits.minGunOverWalkDb,14);
  range('warm local rifle over remote',diff('liveRifle','liveNear'),2,9);
  range('warm sniper over rifle',diff('liveSniper','liveRifle'),2,9);
  range('rifle 40–80 ms body',mix.rifleBodyDb,-4,2);
  range('rifle shortest T90 (ms)',mix.rifleMinT90Ms,190,275);
  range('rifle longest T90 (ms)',mix.rifleMaxT90Ms,mix.rifleMinT90Ms,275);
  range('rifle 55–260 ms treble ripple',mix.rifleRippleDb,0,2.25);
  range('rifle burst attack over preceding 18 ms',mix.rifleAttackDb,1);
  range('sniper 260–400 ms body',mix.sniperBodyDb,-10,-3);
  for (const gun of ['rifle','sniper']) range(gun+' early side/mid',mix[gun+'SideDb'],-22,-8);
  range('warm step vs walk',diff('liveStep5','liveWalk','bandDbfs'),-3,1);
  range('5 m presence at default volume',levels.liveStep5.bandDbfs,-42.5,-38);
  range('18 m step over scenery',levels.liveStep18.bandDbfs-mix.airPeak,5,18);
  range('reload relative to 5 m footstep',mix.reloadPeak-levels.liveStep5.bandDbfs,-6,5);
  range('aim below walk',diff('liveWalk','liveAim'),3,13);
  range('60 ms onset rifle over walk',mix.entryGunOverWalk,limits.minGunOverWalkDb,14);
  for (const hz of [44100,96000]) range(hz+' Hz rifle over walk',mix['gunOverWalk'+hz],limits.minGunOverWalkDb,14);
  range('footstep during shot',mix.onShot,limits.minStepInBurstDb);
  range('footstep between shots',mix.betweenShots,limits.minStepInBurstDb);
  range('matched step in crossfire',mix.crossfire,limits.minCrossfireDb);
  range('step on sniper shot and own step',mix.sniperOnset,-14);
  range('step under sniper tail and own step',mix.sniperTail,-10);
  range('step retained vs isolated',mix.minStepRetention,limits.minRetentionDb);
  range('take count',mix.takes,36,36);
  range('duplicate contact',mix.maxSimilarity,0,.94);
  range('quietest contact',mix.quietest,-51);
  range('contact band spread',mix.spread,0,4);
  range('matched depth takes',mix.depthTakes,36,36);
  for (const [key,min] of Object.entries(limits.minDepthDb)) range(key,mix[key],min);
  range('early energy',mix.attack,-9);
  range('gap after release',mix.tail,-Infinity,-75);
  range('first 60 ms over trailing 100 ms',mix.stepDecay,10);
  range('heel body over trailing scuff',mix.heelOverScuff,18);
  range('full-volume peak',mix.peak,-25,limits.maxMixPeakDbfs);
  range('mute',mix.muted,-Infinity,-120);
  return failures;
}

// Keyed by cue and distance. Only the two explicitly panned steps are off center.
export function checkAudioLevels(levels) {
  const steps = distances.map(d => [`step${d}`, d, 0]);
  steps.push(['left5', 5, -1], ['right5', 5, 1]);
  const names = ['player', ...steps.map(([name]) => name), ...distances.map(d => `shot${d}`)];
  const failures = checkRows(levels,names);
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

// One fixed boost for the footstep-only page. Never normalise individual trials
// or change the PCM used for game-level checks and the full combat reel.
export function blindWav(data, rate) {
  const gain = 10 ** (16/20), limit = 10 ** (-2/20);
  const boosted = data.map(x => x * gain);
  if (!boosted.every(x => Math.abs(x) <= limit)) throw Error('Blind trial exceeds -2 dBFS');
  return wav(boosted,rate);
}

export function wav(data, rate) {
  const bytes = Buffer.alloc(44+data.length*2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length-8,4); bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20); bytes.writeUInt16LE(2,22);
  bytes.writeUInt32LE(rate,24); bytes.writeUInt32LE(rate*4,28); bytes.writeUInt16LE(4,32);
  bytes.writeUInt16LE(16,34); bytes.write('data',36); bytes.writeUInt32LE(bytes.length-44,40);
  for (let i=0;i<data.length;i++) bytes.writeInt16LE(Math.round(Math.max(-1,Math.min(1,data[i]))*32767),44+i*2);
  return bytes;
}
