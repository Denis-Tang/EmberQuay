// Build a self-contained offline 3D Hand & Wrist Look-Dev Demo Studio HTML bundle.
import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: { out } } = parseArgs({
  options: { out: { type: 'string', default: '.cache/hand-demo-studio.html' } },
});
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

const { output } = await build({
  configFile: false,
  root,
  publicDir: false,
  logLevel: 'error',
  build: {
    write: false,
    target: 'es2022',
    rollupOptions: {
      input: resolve(here, 'studio.js'),
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
});

const [chunk] = output;
const js = chunk.code.replace(/<\/script/gi, '<\\/script');
const css = await readFile(resolve(here, 'studio.css'), 'utf8');
const html = (await readFile(resolve(here, 'index.html'), 'utf8'))
  .replace('<!--STYLE-->', () => css)
  .replace('<!--BUNDLE-->', () => js);

const target = resolve(root, out);
await mkdir(dirname(target), { recursive: true });
await writeFile(target, html, 'utf8');
console.log(`Built ${target} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB)`);
