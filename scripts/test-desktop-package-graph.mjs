// The desktop build packs node_modules with electron-builder, which silently drops each package's
// test/example directories. The dev build still finds those files, so only a packaged LAN host would
// fail. Walk every static and literal dynamic import reachable from the Node-side entries and require
// that any file in such a directory is copied by an explicit from/to entry in package.json build.files.
// Run: node --test scripts/test-desktop-package-graph.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const entries = ['server/index.mjs', 'server/lan-world.mjs', 'desktop/main.mjs'];
// electron-builder's default node_modules exclusions (directories at the top of a package).
const DROPPED = new Set(['test', '__tests__', 'tests', 'powered-test', 'example', 'examples']);
const IMPORT = /(?:^|[^\w.])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[^\w.])import\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:^|[^\w.])import\s+['"]([^'"]+)['"]/gm;

export function nodeImportGraph(files = entries) {
  const seen = new Set(), queue = files.map(file => pathToFileURL(resolve(root, file)).href);
  while (queue.length) {
    const url = queue.pop();
    if (seen.has(url) || !url.startsWith('file:') || !/\.(m?js)$/.test(url)) continue;
    seen.add(url);
    const source = readFileSync(fileURLToPath(url), 'utf8');
    for (const match of source.matchAll(IMPORT)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (specifier.startsWith('node:') || specifier === 'electron') continue;
      let target;
      // Relative paths resolve against the importer; bare names share the repository's node_modules.
      if (/^\.{0,2}\//.test(specifier)) target = new URL(specifier, url).href;
      else try { target = import.meta.resolve(specifier); } catch { continue; } // optional or platform-only
      if (target.startsWith('file:')) queue.push(target);
    }
  }
  return [...seen].map(url => relative(root, fileURLToPath(url)).split(sep).join('/'));
}

export function droppedByPackager(file) {
  const parts = file.split('/');
  const at = parts.lastIndexOf('node_modules');
  if (at < 0) return false;
  const name = parts[at + 1]?.startsWith('@') ? 2 : 1;
  return DROPPED.has(parts[at + 1 + name]);
}

function copiedExplicitly(file, files) {
  return files.some(entry => typeof entry === 'object' && entry.from === entry.to &&
    (entry.filter ?? ['**/*']).length > 0 && file.startsWith(`${entry.from}/`) &&
    (!entry.filter || entry.filter.some(pattern => pattern === '**/*' || file.endsWith(`/${pattern}`))));
}

test('every Node-side module the desktop app can import survives electron-builder packaging (stable and preview)', () => {
  const graph = nodeImportGraph();
  assert.ok(graph.includes('src/world-kit.js'), 'the LAN server loads real map builders');
  const stableFiles = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).build.files;
  const previewFiles = JSON.parse(readFileSync(resolve(root, 'desktop/preview-builder.json'), 'utf8')).files;
  // A worktree resolves packages from a parent checkout; the package path is what gets packed.
  const packed = file => file.slice(Math.max(0, file.lastIndexOf('node_modules/')));
  const dropped = graph.filter(droppedByPackager).map(packed);
  assert.deepEqual(
    dropped.filter(file => !copiedExplicitly(file, stableFiles)),
    [],
    'add a from/to entry with a filter for each file in package.json build.files',
  );
  assert.deepEqual(
    dropped.filter(file => !copiedExplicitly(file, previewFiles)),
    [],
    'add a from/to entry with a filter for each file in desktop/preview-builder.json files',
  );
});

test('the packager rule recognises dropped package directories', () => {
  assert.equal(droppedByPackager('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js'), true);
  assert.equal(droppedByPackager('node_modules/@scope/pkg/test/a.js'), true);
  assert.equal(droppedByPackager('node_modules/three/build/three.module.js'), false);
  assert.equal(droppedByPackager('src/examples/a.js'), false);
});
