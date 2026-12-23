// Station wave schedules, route drafting, and spawn list builders for Expedition.
import { STATION_IDS } from './story.js';
import { nextInt } from './rng.js';
import { BASE_ENEMIES, enemyHp, heatConfig } from './enemies.js';

export const WAVE_INTERVAL = 4;
export const MAX_ALIVE_ENEMIES = 6;
export const TOTAL_STATIONS = 6;

export function pickOpeningDistrict({ rng, first = false }) {
  if (first) {
    return {
      district: 'harbor',
      remainingMaps: STATION_IDS.filter(id => id !== 'harbor'),
      rng,
    };
  }
  const { value: idx, rng: nextRng } = nextInt(rng, 'route', STATION_IDS.length);
  const district = STATION_IDS[idx];
  return {
    district,
    remainingMaps: STATION_IDS.filter(id => id !== district),
    rng: nextRng,
  };
}

export function draftRouteOffer({ rng, remainingMaps }) {
  if (remainingMaps.length <= 1) {
    return { single: remainingMaps[0] ?? null, offer: null, rng };
  }
  let curRng = rng;
  const pool = [...remainingMaps];
  const r1 = nextInt(curRng, 'route', pool.length);
  curRng = r1.rng;
  const first = pool.splice(r1.value, 1)[0];

  const r2 = nextInt(curRng, 'route', pool.length);
  curRng = r2.rng;
  const second = pool.splice(r2.value, 1)[0];

  const flip = nextInt(curRng, 'route', 2);
  curRng = flip.rng;
  const rewards = flip.value === 0
    ? { [first]: 'core', [second]: 'marks' }
    : { [first]: 'marks', [second]: 'core' };

  return {
    single: null,
    offer: {
      type: 'offer',
      slot: 'route',
      ids: [first, second],
      rewards,
    },
    rng: curRng,
  };
}

export function stationWaves(station, heat = 0) {
  const h = heatConfig(heat);
  switch (station) {
    case 1:
      return [
        ['soldier', 'soldier', 'soldier'],
        ['soldier', 'soldier', 'soldier', 'soldier'],
      ];
    case 2:
      return [
        ['soldier', 'soldier', 'melee'],
        h.earlySniper
          ? ['soldier', 'sniper', 'melee', 'melee']
          : ['soldier', 'soldier', 'melee', 'melee'],
        ['soldier', 'soldier', 'soldier', 'melee', 'melee'],
      ];
    case 3:
      return [
        ['soldier', 'soldier', 'soldier', 'melee'],
        h.eliteCount >= 2
          ? ['elite', 'elite', 'soldier', 'soldier', 'melee']
          : ['elite', 'soldier', 'soldier', 'melee'],
      ];
    case 4:
      return [
        ['soldier', 'soldier', 'sniper', 'melee'],
        ['soldier', 'soldier', 'sniper', 'sniper', 'melee'],
        ['soldier', 'soldier', 'sniper', 'sniper', 'melee', 'melee'],
      ];
    case 5:
      return [
        ['soldier', 'soldier', 'heavy', 'sniper'],
        ['soldier', 'soldier', 'heavy', 'melee', 'sniper'],
        ['heavy', 'heavy', 'soldier', 'soldier', 'sniper', 'melee'],
      ];
    default:
      return [];
  }
}

export function buildWaveSpawnList({ station, wave, kinds, difficulty, heat, nextSeq }) {
  let seq = nextSeq;
  const list = [];
  for (const kind of kinds.slice(0, MAX_ALIVE_ENEMIES)) {
    seq += 1;
    const base = Object.hasOwn(BASE_ENEMIES, kind) ? BASE_ENEMIES[kind] : BASE_ENEMIES.soldier;
    list.push({
      id: `e-s${station}-w${wave}-${seq}`,
      kind,
      team: 'enemy',
      hp: enemyHp(kind, difficulty, heat),
      shield: 0,
      weapon: base.weapon,
      place: 'far',
    });
  }
  return { list, nextSeq: seq };
}
