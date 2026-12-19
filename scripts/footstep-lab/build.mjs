// node scripts/footstep-lab/build.mjs — local, self-contained file:// demo.
import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const folder=new URL('.',import.meta.url);
const template=await readFile(new URL('index.html',folder),'utf8');
const bank=await readFile(new URL('../../public/audio/footfalls.wav',folder));
const guns=await readFile(new URL('../../public/audio/weapons.wav',folder));
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('app.mjs',folder))],bundle:true,format:'iife',target:'es2022',write:false,
  define:{FOOTFALL_BYTES:JSON.stringify(bank.toString('base64')),GUN_BYTES:JSON.stringify(guns.toString('base64'))}});
const html=template.replace('/*APP*/',()=>outputFiles[0].text.replaceAll('</script','<\\/script'));
const out=new URL('../../.cache/footstep-lab/',folder);
await mkdir(out,{recursive:true});
await writeFile(new URL('脚步试音场.html',out),html);
console.log('脚步试音场.html',Buffer.byteLength(html),'bytes');
