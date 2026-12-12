// Build an offline, side-by-side art review without shipping a second rig in the game.
import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';

const { values: { base, out } } = parseArgs({ options: { base: { type: 'string' }, out: { type: 'string' } } });
if (!base || !out || !out.endsWith('.html')) {
  throw Error('Use npm run art:compare-hands -- --base <earlier checkout> --out <new file.html>');
}
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const previous = resolve(base, 'src/viewmodel.js');
const read = path => readFile(path, 'utf8');
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const { output } = await build({
  configFile: false, root, publicDir: false, logLevel: 'error',
  resolve: { alias: { 'previous-rig': previous }, dedupe: ['three'] },
  build: {
    write: false, target: 'es2022',
    rollupOptions: { input: resolve(here, 'studio.js'), output: { format: 'iife', inlineDynamicImports: true } },
  },
  plugins: [{
    name: 'review-rewind',
    // Rewinding the slider must also rewind breathing and material animation.
    // Only the review bundle needs this. Leave gameplay's reset clocks alone.
    transform(src, id) {
      if (!id.endsWith('/viewmodel.js')) return;
      const entry = 'function reset() {';
      if (src.split(entry).length !== 2 || !src.includes('phase = 0') || !src.includes('clock.value')) {
        throw Error('Review replay clock reset for ' + id);
      }
      return src.replace(entry, entry + ' phase = clock.value = 0;');
    },
  }],
});
const [chunk] = output;
if (output.length !== 1 || chunk.type !== 'chunk' || chunk.moduleIds.filter(id => id.endsWith('/viewmodel.js')).length !== 2) {
  throw Error('Expected one offline script containing two distinct rigs.');
}
for (const path of chunk.moduleIds) {
  if (path.includes('/node_modules/') && !path.includes('/node_modules/three/')) throw Error('Check license: ' + path);
}
const licenses = await Promise.all(['NOTICE', 'LICENSE', 'node_modules/three/LICENSE'].map(f => read(resolve(root, f))));
const js = chunk.code.replace(/<\/script/gi, '<\\/script');
const css = await read(resolve(here, 'studio.css'));
const html = (await read(resolve(here, 'index.html')))
  .replace('<!--STYLE-->', () => css)
  .replace('<!--LICENSE-->', () => escape(licenses.join('\n\n')))
  .replace('<!--BUNDLE-->', () => js);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html, { flag: 'wx' });
console.log(out, Buffer.byteLength(html), 'bytes, SHA256', createHash('sha256').update(html).digest('hex'));
