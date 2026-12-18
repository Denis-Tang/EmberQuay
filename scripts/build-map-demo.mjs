// Package only the map viewer, its district assets and matched screenshots.
// The application, player settings and LAN server are never served by this build.
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {gateMaps} from './gate-maps.mjs';
import {copyFile, lstat, mkdir, open, readFile, writeFile} from 'node:fs/promises';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {readCollection} from '../map-demo/collection.mjs';
import {packageOffline} from './package-map-demo.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const {values:{source,maps}}=parseArgs({options:{
  source:{type:'string',default:resolve(root,'.cache/map-art/hd')}, maps:{type:'string'},
}});
const outDir=resolve(root,'.cache/map-demo');
async function readIndex(dir) {
  const path=join(source,dir,'shots.json');
  try{
    return JSON.parse(await readFile(path,'utf8'));
  }catch(error){
    if(error.code==='ENOENT')throw new Error('Missing '+path+'. See the four capture commands in docs/DEVELOPMENT.md.');
    throw error;
  }
}
async function checkImage(path,width,height){
  if(!(await lstat(path)).isFile())throw new Error('Expected a local PNG at '+path);
  const file=await open(path,'r'),header=Buffer.alloc(24);
  try{
    await file.read(header,0,header.length,0);
    if(header.toString('hex',0,8)!=='89504e470d0a1a0a'||header.toString('ascii',12,16)!=='IHDR'||
       header.readUInt32BE(16)!==width||header.readUInt32BE(20)!==height)
      throw new Error('Invalid PNG or mismatched screenshot dimensions at '+path);
  }finally{await file.close();}
}
const collection=await readCollection(maps?gateMaps(maps):undefined);
const files=[];
for (const prefix of ['cover-','']) {
  const snapshots=await Promise.all(['before','after'].map(tag=>readIndex(prefix+tag)));
  const [before,after]=snapshots;
  if(before.width!==after.width||before.height!==after.height||before.quality!==after.quality)
    throw new Error('Different image settings for '+prefix+'before and '+prefix+'after');
  for(const {id,views} of collection)for(const {key,camera,street} of views){
    if(street!==Boolean(prefix))continue;
    const pair=snapshots.map(index=>index.shots.filter(s=>s.map===id&&s.name===key));
    for(const [i,entries] of pair.entries()){
      const [shot]=entries,tag=i?'after':'before',dir=prefix+tag;
      if(entries.length!==1||shot.file!==id+'-'+key+'.png'||
          ((street||shot.camera)&&!isDeepStrictEqual(shot.camera,camera))||
          !shot.quality||(before.quality!=='auto'&&shot.quality!==before.quality)||shot.quality!==pair[0][0].quality||
          !Array.isArray(shot.viewport)||shot.viewport.length!==2||!shot.viewport.every(n=>Number.isInteger(n)&&n>0)||
          !isDeepStrictEqual(shot.viewport,pair[0][0].viewport))
        throw new Error('Missing or mismatched shot '+id+'-'+key);
      await checkImage(join(source,dir,shot.file),before.width,before.height);
      files.push({file:shot.file,dir,tag});
    }
  }
}
await build({
  root:join(root,'map-demo'), publicDir:join(root,'public'), configFile:false, base:'./',
  define:{__COLLECTION__:JSON.stringify(collection)},
  build:{outDir,emptyOutDir:true,assetsDir:'modules',chunkSizeWarningLimit:850},
});
for(const file of ['LICENSE','NOTICE'])await copyFile(join(root,file),join(outDir,file));
for(const tag of ['before','after','thumb'])await mkdir(join(outDir,tag),{recursive:true});
for(const {file,dir,tag} of files){
  const input=join(source,dir,file),name=file.replace('.png','.webp');
  const image=await loadImage(input);
  async function encode(folder,width,height,quality){
    const canvas=createCanvas(width,height),ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,width,height);
    await writeFile(join(outDir,folder,name),await canvas.encode('webp',quality));
  }
  await encode(tag,image.width,image.height,91);
  if(tag==='after'){
    const scale=Math.min(384/image.width,216/image.height);
    await encode('thumb',Math.round(image.width*scale),Math.round(image.height*scale),84);
  }
}
await writeFile(join(outDir,'views.json'),JSON.stringify(collection,null,2)+'\n');
await packageOffline(root,outDir,collection);
console.log('Map demo — '+files.length/2+' matched views in '+outDir);
