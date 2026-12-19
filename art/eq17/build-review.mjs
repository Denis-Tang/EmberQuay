import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Box3 } from 'three';

const cache = new URL('../../.cache/eq17-review/', import.meta.url);
const files = ['Tactical-Sealed', 'Luminous-Clear', 'Shadow-Wedge'];
const data = [];
for (const file of files) {
  const bytes = await readFile(new URL(file + '.glb', cache));
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
  const bounds = new Box3().setFromObject(scene);
  const width = bounds.max.x - bounds.min.x;
  if (!(width > 1.4 && width < 1.7)) throw Error('Unexpected model size: ' + file);
  let lights = 0;
  scene.traverse(o => { if (o.material?.emissive?.getHex()) lights++; });
  if (!lights) throw Error('Missing light inserts: ' + file);
  console.log(file, width.toFixed(3), 'emissive meshes:', lights);
  data.push(bytes.toString('base64'));
}
const { outputFiles } = await build({ entryPoints: ['review.js'], bundle: true, minify: true, write: false, format: 'iife' });
const html = (await readFile('review.html', 'utf8')).replace('<!--bundle-->', () =>
  `<script id="models" type="application/json">${JSON.stringify(data)}</script><script>${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
await writeFile(new URL('EQ17.html', cache), html);
