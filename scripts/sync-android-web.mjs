// Deterministic mirror sync from Vite `dist/` into `android/app/src/main/assets/web/`.
// Removes stale files via a clean staging directory swap and verifies SHA-256 parity.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkSyncedAssets } from './gate-android.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

function mirrorDirectorySorted(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  let count = 0;
  for (const entry of entries) {
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    if (entry.isDirectory()) {
      count += mirrorDirectorySorted(srcPath, dstPath);
    } else if (entry.isFile()) {
      copyFileSync(srcPath, dstPath);
      count += 1;
    }
  }
  return count;
}

/**
 * Cleanly mirrors `distDir` into `androidAssetsDir` and verifies SHA-256 parity.
 * Returns `{ passed, errors, fileCount, distDir, androidAssetsDir }`.
 */
export function syncAndroidWebAssets(
  distDir = join(REPO_ROOT, 'dist'),
  androidAssetsDir = join(REPO_ROOT, 'android/app/src/main/assets/web'),
) {
  const resolvedDist = resolve(distDir);
  const resolvedAssets = resolve(androidAssetsDir);

  if (!existsSync(resolvedDist) || !statSync(resolvedDist).isDirectory()) {
    return {
      passed: false,
      errors: [`dist directory not found: ${resolvedDist} (run "npm run build:client" first)`],
      fileCount: 0,
      distDir: resolvedDist,
      androidAssetsDir: resolvedAssets,
    };
  }

  const assetsParent = dirname(resolvedAssets);
  mkdirSync(assetsParent, { recursive: true });

  const stageDir = `${resolvedAssets}.staging-${process.pid}-${Date.now()}`;
  rmSync(stageDir, { recursive: true, force: true });

  try {
    const copied = mirrorDirectorySorted(resolvedDist, stageDir);
    if (copied === 0) {
      rmSync(stageDir, { recursive: true, force: true });
      return {
        passed: false,
        errors: [`dist directory is empty: ${resolvedDist} (run "npm run build:client" first)`],
        fileCount: 0,
        distDir: resolvedDist,
        androidAssetsDir: resolvedAssets,
      };
    }

    rmSync(resolvedAssets, { recursive: true, force: true });
    renameSync(stageDir, resolvedAssets);
  } catch (err) {
    rmSync(stageDir, { recursive: true, force: true });
    return {
      passed: false,
      errors: [`Failed to mirror web assets: ${err?.message ?? err}`],
      fileCount: 0,
      distDir: resolvedDist,
      androidAssetsDir: resolvedAssets,
    };
  }

  const verified = checkSyncedAssets(resolvedDist, resolvedAssets);
  return {
    passed: verified.passed,
    errors: verified.errors,
    fileCount: verified.fileCount,
    distDir: resolvedDist,
    androidAssetsDir: resolvedAssets,
  };
}

function parseCliArgs(argv) {
  const opts = {
    dist: join(REPO_ROOT, 'dist'),
    assets: join(REPO_ROOT, 'android/app/src/main/assets/web'),
    error: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = String(argv[i] ?? '');
    if (token.startsWith('--dist=')) {
      opts.dist = resolve(token.slice('--dist='.length));
    } else if (token === '--dist') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) opts.error = '--dist requires a directory path';
      else {
        opts.dist = resolve(next);
        i += 1;
      }
    } else if (token.startsWith('--assets=')) {
      opts.assets = resolve(token.slice('--assets='.length));
    } else if (token === '--assets') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) opts.error = '--assets requires a directory path';
      else {
        opts.assets = resolve(next);
        i += 1;
      }
    } else {
      opts.error = `Unknown argument: ${token}`;
    }
  }
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.error) {
    console.error(`[FAIL] sync-android-web: ${opts.error}`);
    process.exit(1);
  }
  const result = syncAndroidWebAssets(opts.dist, opts.assets);
  if (!result.passed) {
    console.error(`[FAIL] sync-android-web (${result.errors.length} error(s)):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(
    `[PASS] Synced ${result.fileCount} web asset(s) from ${result.distDir} -> ${result.androidAssetsDir} (SHA-256 verified)`,
  );
}
