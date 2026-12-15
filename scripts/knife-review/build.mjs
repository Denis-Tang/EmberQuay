// Bundle the same viewmodel as the match. No server, CDN, or adjacent files needed.
import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: '.cache/knife/EmberQuay.html' },
    backdrop: { type: 'string' },
    movie: { type: 'string' },
    poster: { type: 'string' },
  },
});
if (!values.out.endsWith('.html')) throw Error('Expected --out file.html');
if (values.poster && !values.movie) throw Error('--poster requires --movie');
const here = import.meta.dirname;
const root = resolve(here, '../..');
const read = file => readFile(file, 'utf8');
const inline = async (path, type) => `data:${type};base64,${(await readFile(path)).toString('base64')}`;
const { output } = await build({
  root, configFile: false, publicDir: false, logLevel: 'error',
  build: {
    write: false, target: 'es2022',
    rollupOptions: {
      input: resolve(here, 'review.js'),
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
});
if (output.length !== 1 || output[0].type !== 'chunk') throw Error('Review must fit in a single script');
const licenses = await Promise.all(['NOTICE', 'LICENSE', 'node_modules/three/LICENSE'].map(f => read(resolve(root, f))));
const css = await read(resolve(here, 'review.css'));
const background = values.backdrop ? `body{--harbor:url(${await inline(values.backdrop, 'image/jpeg')})}` : '';
const poster = values.poster ? ` poster="${await inline(values.poster, 'image/jpeg')}"` : '';
const movie = values.movie
  ? `<video controls playsinline preload="none" aria-label="蝴蝶刀动作视频"${poster} src="${await inline(values.movie, 'video/mp4')}"></video>`
  : '';
const html = (await read(resolve(here, 'index.html')))
  .replace('/*STYLE*/', () => css)
  .replace('/*BACKDROP*/', () => background)
  .replace('<!--MOVIE-->', () => movie)
  .replace('<!--LICENSE-->', () => licenses.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .replace('/*BUNDLE*/', () => output[0].code.replace(/<\/script/gi, '<\\/script'));
await mkdir(dirname(values.out), { recursive: true });
await writeFile(values.out, html);
console.log(values.out, Buffer.byteLength(html), 'bytes');
