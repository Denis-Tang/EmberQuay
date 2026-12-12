import { parseArgs } from 'node:util';
import { loadLanLayout } from '../src/lan-layout.js';
import { playerFits } from '../src/player-collision.js';
import { gateMaps } from './gate-maps.mjs';
import { timingDistribution } from './lan-timing-metrics.mjs';

export function benchLanOptions(args) {
  const { values } = parseArgs({ args, options: {
    seconds: { type: 'string', default: '300' }, map: { type: 'string', default: 'cyber' },
    rooms: { type: 'string', default: '1' }, out: { type: 'string' },
  } });
  const seconds = Number(values.seconds), roomCount = Number(values.rooms);
  if (!Number.isInteger(seconds) || seconds < 1 || ![1, 2].includes(roomCount)) {
    throw Error('使用 --seconds <正整数> --map <单张地图 id> --rooms <1|2>');
  }
  const maps = gateMaps(values.map);
  if (maps.length !== 1) throw new Error('--map requires a single district');
  if (roomCount === 2) maps.push(maps[0] === 'cyber' ? 'harbor' : 'cyber');
  return { maps, seconds, roomCount, out: values.out };
}

export function gpuSummary(results, measured) {
  if (!measured) return 'SKIP entry and first shot (no warm/play phase)';
  const maps = Object.keys(results);
  const failed = maps.filter(id => results[id].some(({ entry, firstShot }) => !entry.passed || !firstShot.passed));
  return failed.length ? `FAIL ${failed.length}/${maps.length} maps: ${failed.join(', ')}` : `PASS ${maps.length}/${maps.length} maps`;
}

// Bench plays unscoped, so viewmodel closes each frame. Missing/disjoint
// queries must not shift the first-ten window into later, faster frames.
export function entryGpuRatio({ frames, gpu }) {
  const inMatch = row => row.phase === 'warm' || row.phase === 'play';
  const match = frames.filter(inMatch);
  const costs = new Map();
  for (const sample of gpu.samples) {
    if (!inMatch(sample)) continue;
    const cost = costs.get(sample.frame) ?? { ms: 0 };
    cost.ms += sample.ms;
    if (sample.name === 'world') cost.world = true;
    if (sample.name === 'viewmodel') cost.complete = true;
    costs.set(sample.frame, cost);
  }
  // Older bench.json files have sequential GPU ids only on the samples.
  const first = costs.keys().next().value;
  const opening = [], steady = [];
  for (const [i, frame] of match.entries()) {
    const cost = costs.get(frame.gpuFrame ?? first + i);
    if (!cost?.world || !cost.complete || !Number.isFinite(cost.ms)) continue;
    if (i < 10) opening.push(cost.ms);
    else if (frame.t - match[0].t > 1000) steady.push(cost.ms);
  }
  const median = timingDistribution(steady).p50;
  return opening.length === 10 && median > 0 ? opening.reduce((a, b) => a + b, 0) / (10 * median) : null;
}

export function gpuRampGate(results) {
  const ratios = Object.values(results).flat().map(run =>
    run.gpuRatio === undefined && run.raw ? entryGpuRatio(run.raw) : run.gpuRatio).filter(Number.isFinite);
  const mean = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null;
  const limit = 1.25;
  return { mean, limit, samples: ratios.length, passed: mean === null || mean <= limit };
}

function probeSpawns(map, world) {
  // Keep the original cyber pair. Elsewhere start at an authored spawn, B 2 m behind A,
  // with clearance for the first 1.5 s straight ahead (5.35 m/s) before the turn.
  const start = map === 'cyber' ? { x: 14, z: 24.8 } : world.spawnPoints.find(({ x, z }) => {
    for (let offset = -2; offset <= 9; offset += .25) {
      if (!playerFits(world, x + offset, 0, z)) return false;
    }
    return true;
  });
  if (!start) throw new Error(`No clear opening lane on ${map}`);
  return [0, -2].map(offset => ({ x: start.x + offset, z: start.z, yaw: -Math.PI / 2 }));
}

export async function runLanMaps(maps, measure, onResult) {
  const results = {};
  for (const map of maps) {
    const row = { map, passed: false, serverRooms: {}, errors: [], pointerLockAttempts: { A: 0, B: 0 } };
    try {
      const world = await loadLanLayout(map);
      row.expectedLayoutVersion = world.layoutVersion;
      row.initialSpawns = probeSpawns(map, world);
      Object.assign(row, await measure(row));
      for (const label of ['A', 'B']) {
        const room = row.serverRooms[label];
        if (room?.phase !== 'playing' || room.map !== map || room.layoutVersion !== world.layoutVersion) {
          row.errors.push(`${label}: expected playing ${map} ${world.layoutVersion}, got ${JSON.stringify(room)}`);
        }
      }
      const { fire, metrics, errors, pointerLockAttempts, timing } = row;
      row.passed = fire.passed && metrics.A.newPrograms === 0 && !errors.length && !pointerLockAttempts.A && !pointerLockAttempts.B &&
        metrics.A.passed && metrics.B.passed && timing.A.passed;
    } catch (error) {
      row.passed = false;
      row.errors.push(error.message);
    }
    results[map] = row;
    onResult?.(row);
  }
  return { passed: maps.every(map => results[map].passed), maps: results };
}
