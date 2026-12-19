import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { availableParallelism, constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { planShards } from './gate-shards.mjs';

const elapsed = start => ((performance.now() - start) / 1000).toFixed(1) + 's';

// One SwiftShader shard alone keeps about 12 logical processors busy (measured
// on a 32-thread i9-13900HX: ~38% of the machine). Two shards per 16 processors
// keep the cap busy without starving each page past its load timeouts.
const PROCESSORS_PER_SHARD = 8;

async function runNode(args) {
  const child = spawn(process.execPath, args, {
    stdio: 'inherit', windowsHide: true,
    env: { ...process.env, GITHUB_RUN_ID: '' }, // Both capture and verification use local evidence.
  });
  const [code, signal] = await once(child, 'close');
  if (code !== 0) throw Error(signal || 'exit ' + code);
}

// Hold this process and everything it starts below a CPU ceiling. Chromium
// raises its GPU process (where SwiftShader renders) to above-normal priority and
// resets its affinity, so inherited priority or affinity does not hold. On Windows
// a job object enforces both the ceiling and a below-normal priority class for
// the whole tree; elsewhere only the Node process is lowered (nice).
export async function limitSelf(percent) {
  setPriority(process.pid, constants.priority.PRIORITY_BELOW_NORMAL);
  if (process.platform !== 'win32') return;
  const script = fileURLToPath(new URL('./win-cpu-cap.ps1', import.meta.url));
  const helper = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-ProcessId', String(process.pid), '-Percent', String(percent)],
  { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  await new Promise((resolve, reject) => {
    let out = '';
    // Fail closed: never wait forever, never run uncapped. Killing the helper after
    // it assigned the job also ends this process through kill-on-close.
    const timer = setTimeout(() => { helper.kill(); reject(Error('CPU cap helper did not confirm the limit within 60 s')); }, 60_000);
    const done = fn => value => { clearTimeout(timer); fn(value); };
    helper.stdout.on('data', chunk => { out += chunk; if (/^ready\s*$/m.test(out)) done(resolve)(); });
    helper.once('error', done(reject));
    helper.once('exit', code => done(reject)(Error('CPU cap helper exited with ' + code + ' before the limit was active')));
  });
  // The helper waits for this process to exit; do not wait for it in return.
  helper.removeAllListeners('exit');
  helper.stdout.destroy();
  helper.unref();
}

export function localPlan(args, total = availableParallelism()) {
  const { values } = parseArgs({ args, options: {
    jobs: { type: 'string' }, cpu: { type: 'string', default: '50' }, shard: { type: 'string' },
  } });
  const cpu = Number(values.cpu);
  if (!/^\d+$/.test(values.cpu) || cpu < 1 || cpu > 100) throw Error('--cpu requires a whole percentage from 1 to 100');
  const processors = Math.max(1, Math.min(total, Math.round(total * cpu / 100)));
  const jobs = values.jobs === undefined ? Math.max(1, Math.round(processors / PROCESSORS_PER_SHARD)) : Number(values.jobs);
  if (!Number.isSafeInteger(jobs) || jobs < 1) throw Error('--jobs requires a positive integer');

  const all = planShards();
  let shards = all;
  if (values.shard !== undefined) {
    const ids = values.shard.split(',').map(id => id.trim());
    const unknown = ids.filter(id => !all.some(s => s.id === id));
    if (!ids.length || unknown.length || new Set(ids).size !== ids.length)
      throw Error(`--shard takes planned ids without repeats (${all.map(s => s.id).join(', ')}); got ${values.shard}`);
    shards = all.filter(s => ids.includes(s.id));
  }
  return { cpu, processors, total, jobs, shards, partial: shards.length !== all.length };
}

export async function runLocal(args, capture = runNode, limit = limitSelf) {
  const plan = localPlan(args);
  const pending = [...plan.shards];
  const count = Math.min(plan.jobs, pending.length);
  await limit(plan.cpu, plan);

  const start = performance.now();
  const dir = join('.cache', 'gate-local-' + Date.now());
  mkdirSync('.cache', { recursive: true });
  mkdirSync(dir);
  console.log(`CPU cap ${plan.cpu}% of ${plan.total} logical processors (below-normal priority); ` +
    `${pending.length} shard(s), concurrency ${count}, evidence in ${dir}`);
  if (plan.partial) console.log('Partial run: judges only the selected shards. PR checks still run every map.');

  let failed = false;
  async function worker() {
    while (!failed && pending.length) {
      const { id } = pending.shift();
      const started = performance.now();
      try {
        // Use npm's JS entry point so Windows needs no extra shell to run npm.cmd.
        await capture([process.env.npm_execpath, 'run', 'shots', '--', '--shard', id, '--evidence', join(dir, id + '.json')]);
        console.log(`${id} recorded in ${elapsed(started)}`);
      } catch (error) {
        failed = true;
        console.error(`${id} failed after ${elapsed(started)}: ${error.message}`);
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: count }, worker));
    if (failed) throw Error('Shard collection failed');
    await runNode(['scripts/verify-shards.mjs', dir, ...(plan.partial ? ['--partial=' + plan.shards.map(s => s.id).join(',')] : [])]);
  } finally {
    console.log('Total time:', elapsed(start));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.env.npm_execpath) throw Error('Run through npm: npm run gate:local -- [--cpu 50] [--shard s4]');
    await runLocal(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
