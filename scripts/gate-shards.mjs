import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { GATE_MAPS } from './gate-maps.mjs';
import { surfaceRuns } from './sample-surface.mjs';
import { cyberArtRuns } from './cyber-art.mjs';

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
const surface = {arcade:{high:5.3, balanced:2.4, fast:2, ultra:2.2}, cyber:{high:4, balanced:2.1, fast:1.8, ultra:2},
  harbor:{high:3, ultra:2.2}, ridge:{high:1, ultra:1.4}, ruins:{high:1.4, ultra:1.6}, garden:{high:1.4, ultra:1.6},
  vespera:{high:1.8, ultra:2}};
const comfort = {arcade:4.3, cyber:4.9, harbor:4.8, ridge:1.6, ruins:2.2, garden:1.7, vespera:2};
const budget = 600; // Hundredths of a minute, for exact packing comparisons.
const maxShards = 13; // Only logic and FFA run alongside render (15 concurrent jobs).

function packTasks(tasks, count) {
  const shards = Array.from({length:count}, (_, i) => ({id:'s'+(i+1), load:0, runs:[]}));
  const failed = new Set();
  function place(index) {
    if (index === tasks.length) return shards.every(s => s.runs.length);
    const {load, runs} = tasks[index];
    const order = [...shards].sort((a,b) => b.load - a.load);
    const key = index + ':' + order.map(s => s.load).join(',');
    if (failed.has(key)) return false;
    let tried = -1;
    for (const shard of order) {
      const previous = shard.load;
      if (previous === tried || previous + load > budget) continue;
      tried = previous; // Bins of equal weight are interchangeable for packing.
      shard.load += load;
      shard.runs.push(...runs);
      if (place(index + 1)) return true;
      shard.load = previous;
      shard.runs.length -= runs.length;
    }
    failed.add(key);
    return false;
  }
  if (place(0)) return shards.map(({id, load, runs}) => ({id, minutes:load/100, runs}));
}

export function planShards(maps = GATE_MAPS) {
  const runs = surfaceRuns(maps);
  const tasks = [];
  function add(minutes, gate, entries) {
    tasks.push({minutes, runs:entries.map(entry => ({gate, size:sizes[gate], quality:'high', ...entry}))});
  }
  for (const run of runs) add(surface[run.map]?.[run.quality] ?? 3, 'surface', [run]);
  for (const map of maps) add(comfort[map] ?? 3, 'comfort', [{map}]);
  add(2.2, 'viewmodel', [{}]);
  // Keep both maps together per preset. Ultra has the same number of views and
  // pixels as High, so start with the same weight until CI timing is available.
  for (const quality of ['high','ultra']) add(2.8, 'cyber-art', cyberArtRuns(quality));

  // Preserve the usual 11-way longest-first plan if it is already on budget.
  tasks.sort((a,b) => b.minutes - a.minutes);
  const shards = Array.from({length:Math.min(11, tasks.length)}, (_, i) => ({id:'s'+(i+1), minutes:0, runs:[]}));
  for (const task of tasks) {
    const target = shards.reduce((a,b) => a.minutes <= b.minutes ? a : b);
    target.minutes += task.minutes;
    target.runs.push(...task.runs);
  }
  const rounded = shards.map(s => ({...s, minutes:+s.minutes.toFixed(2)}));
  if (rounded.every(s => s.minutes <= budget/100)) return rounded;

  const jobs = tasks.map(({minutes,runs}) => ({load:Math.round(minutes*100),runs}));
  const total = jobs.reduce((sum,job) => sum+job.load,0);
  for (let count=Math.max(shards.length,Math.ceil(total/budget)); count<=Math.min(maxShards,jobs.length); count++) {
    const packed = packTasks(jobs,count);
    if (packed) return packed;
  }
  throw Error(`Cannot fit ${total/100} estimated render minutes in ${maxShards} nonempty shards at ${budget/100} minutes each`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify({shard:planShards().map(s => s.id)}));
}
