// Build script for the Rust WASM browser client (rust/web/pkg/).
// Compiles eq-app for wasm32-unknown-unknown and runs wasm-bindgen if available.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const manifest = join(root, 'rust', 'Cargo.toml');
const wasmPath = join(root, 'rust', 'target', 'wasm32-unknown-unknown', 'wasm-release', 'ember_quay_web.wasm');
const outDir = join(root, 'rust', 'web', 'pkg');

console.log('[1/2] Building eq-app (wasm32-unknown-unknown, wasm-release)...');
execFileSync('cargo', [
  'build',
  '--manifest-path', manifest,
  '--profile', 'wasm-release',
  '--target', 'wasm32-unknown-unknown',
  '-p', 'eq-app',
  '--lib',
  '--no-default-features',
], { stdio: 'inherit' });

if (!existsSync(wasmPath)) {
  throw new Error(`Expected wasm output at ${wasmPath}`);
}

console.log('[2/2] Running wasm-bindgen -> rust/web/pkg/...');
execFileSync('wasm-bindgen', [
  '--target', 'web',
  '--no-typescript',
  '--out-dir', outDir,
  wasmPath,
], { stdio: 'inherit' });

console.log('Done! Start `ember-quay-server` to serve rust/web/ over LAN HTTP + WebSocket.');
