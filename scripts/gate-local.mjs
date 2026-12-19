import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { planShards } from './gate-shards.mjs';

const elapsed = start => ((performance.now() - start) / 1000).toFixed(1) + 's';

async function runNode(args) {
  const child = spawn(process.execPath, args, {
    stdio: 'inherit', windowsHide: true,
    env: { ...process.env, GITHUB_RUN_ID: '' }, // Both capture and verification use local evidence.
  });
  const [code, signal] = await once(child, 'close');
  if (code !== 0) throw Error(signal || 'exit ' + code);
}

export async function runLocal(args, capture = runNode) {
  const { values } = parseArgs({ args, options: { jobs: { type: 'string' } } });
  const jobs = values.jobs === undefined ? Math.max(1, Math.floor(availableParallelism() / 3)) : Number(values.jobs);
  if (!Number.isSafeInteger(jobs) || jobs < 1) throw Error('--jobs requires a positive integer');

  const start = performance.now();
  const pending = planShards();
  const count = Math.min(jobs, pending.length);
  const dir = join('.cache', 'gate-local-' + Date.now());
  mkdirSync('.cache', { recursive: true });
  mkdirSync(dir);
  console.log(`${pending.length} shards, concurrency ${count}, evidence in ${dir}`);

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
    await runNode(['scripts/verify-shards.mjs', dir]);
  } finally {
    console.log('Total time:', elapsed(start));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await runLocal(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
