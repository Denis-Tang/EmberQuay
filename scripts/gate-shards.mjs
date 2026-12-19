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

// Minutes on windows-latest, run 50340188672. Weights affect scheduling only.
// Keep each map/preset intact so the camera order and simulation ticks stay unchanged.
const surface = {arcade:7.5, cyber:7.7, harbor:2.3, ridge:.8, ruins:1.2, garden:1.1};
const comfort = {arcade:3, cyber:2.1, harbor:3.4, ridge:1, ruins:1.3, garden:1.3};
export function planShards(maps = GATE_MAPS) {
  const runs = surfaceRuns(maps);
  const tasks = [];
  function add(minutes, gate, entries) {
    tasks.push({minutes, runs:entries.map(entry => ({gate, size:sizes[gate], quality:'high', ...entry}))});
  }
  for (const run of runs) {
    const views = runs.filter(r => r.map === run.map).reduce((n,r) => n + r.views.length, 0);
    add((surface[run.map] ?? 1) * run.views.length / views, 'surface', [run]);
  }
  for (const map of maps) add(comfort[map] ?? 1, 'comfort', [{map}]);
  add(2, 'viewmodel', [{}]);
  add(1.5, 'cyber-art', Object.keys(cyberStages).map(map => ({map})));

  // Longest processing time first. Reserve three jobs for plan, logic and aggregation.
  const shards = Array.from({length:Math.min(11, tasks.length)}, (_, i) => ({id:'s'+(i+1), minutes:0, runs:[]}));
  for (const task of tasks.sort((a,b) => b.minutes - a.minutes)) {
    const target = shards.reduce((a,b) => a.minutes <= b.minutes ? a : b);
    target.minutes += task.minutes;
    target.runs.push(...task.runs);
  }
  return shards.map(s => ({...s, minutes:+s.minutes.toFixed(2)}));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify({shard:planShards().map(s => s.id)}));
}
