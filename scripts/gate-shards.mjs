import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { GATE_MAPS } from './gate-maps.mjs';
import { surfaceRuns } from './sample-surface.mjs';
import { cyberStages } from './cyber-art.mjs';

export const renderer = {
  args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  deviceScaleFactor:1, reducedMotion:'reduce', seed:0x7151de,
};
export const sizes = {surface:'960x540', comfort:'480x270', viewmodel:'384x216', 'cyber-art':'960x540'};

export function revision() {
  const [sha, tree] = execFileSync('git', ['rev-parse','HEAD','HEAD^{tree}'], {encoding:'utf8'}).trim().split(/\s+/);
  const {GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT} = process.env;
  return {sha, tree, run:GITHUB_RUN_ID ? GITHUB_RUN_ID + '-' + GITHUB_RUN_ATTEMPT : 'local'};
}

// Minutes per run on windows-latest, measured in sharded run 50440123908 (first
// item of a shard includes about a minute of browser and shader warm-up).
// Weights affect scheduling only. Keep each map/preset intact so the camera
// order and simulation ticks stay unchanged. Unknown maps get a cautious guess.
const surface = {arcade:{high:5.3, balanced:2.4, fast:2}, cyber:{high:4, balanced:2.1, fast:1.8},
  harbor:{high:3}, ridge:{high:1}, ruins:{high:1.4}, garden:{high:1.4}};
const comfort = {arcade:4.3, cyber:4.9, harbor:4.8, ridge:1.6, ruins:2.2, garden:1.7};
export function planShards(maps = GATE_MAPS) {
  const runs = surfaceRuns(maps);
  const tasks = [];
  function add(minutes, gate, entries) {
    tasks.push({minutes, runs:entries.map(entry => ({gate, size:sizes[gate], quality:'high', ...entry}))});
  }
  for (const run of runs) add(surface[run.map]?.[run.quality] ?? 3, 'surface', [run]);
  for (const map of maps) add(comfort[map] ?? 3, 'comfort', [{map}]);
  add(2.2, 'viewmodel', [{}]);
  add(2.8, 'cyber-art', Object.keys(cyberStages).map(map => ({map})));

  // Longest processing time first. Reserve four jobs for plan, logic, FFA and aggregation.
  tasks.sort((a,b) => b.minutes - a.minutes);
  function schedule(pick) {
    const shards = Array.from({length:Math.min(11, tasks.length)}, (_, i) => ({id:'s'+(i+1), minutes:0, runs:[]}));
    for (const task of tasks) {
      const target = pick(shards, task.minutes);
      if (!target) return;
      target.minutes += task.minutes;
      target.runs.push(...task.runs);
    }
    return shards;
  }
  const round = minutes => +minutes.toFixed(2);
  const fits = minutes => round(minutes) <= 6;
  let shards = schedule(all => all.reduce((a,b) => a.minutes <= b.minutes ? a : b));
  if (shards.some(s => !fits(s.minutes))) {
    // Retry with the fullest shard that still fits, keeping every run intact.
    const retry = schedule((all, minutes) => all.filter(s => fits(s.minutes + minutes))
      .reduce((a,b) => !a || b.minutes > a.minutes ? b : a, null));
    if (retry?.every(s => s.runs.length)) shards = retry;
  }
  return shards.map(s => ({...s, minutes:round(s.minutes)}));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify({shard:planShards().map(s => s.id)}));
}
