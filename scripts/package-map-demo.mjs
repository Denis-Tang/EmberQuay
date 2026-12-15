import {readFile,readdir,writeFile} from 'node:fs/promises';
import {join,sep,extname} from 'node:path';
import {build} from 'vite';

// Build a self-contained copy. No module requests, external fonts or file://
// texture fetches. The online build keeps the district and engine chunks lazy.
export async function packageOffline(root,outDir,collection) {
  const source=join(root,'map-demo');
  const [{output}]=await build({
    root:source,publicDir:false,configFile:false,
    define:{__COLLECTION__:JSON.stringify(collection)},
    build:{write:false,lib:{entry:join(source,'app.js'),name:'EmberQuayTour',formats:['iife']},
      rollupOptions:{output:{inlineDynamicImports:true}}},
  });
  if(output.length!==1||!output[0].code)throw new Error('Expected a single inline tour bundle');
  const files=await readdir(outDir,{recursive:true});
  const images={},notices=[];
  const mime={'.jpg':'jpeg','.png':'png','.webp':'webp','.svg':'svg+xml'};
  for(const path of files){
    const rel=path.split(sep).join('/');
    const format=mime[extname(path)];
    if(format){
      const key=/^(art|arcade)\//.test(rel)?'/'+rel:rel;
      images[key]='data:image/'+format+';base64,'+(await readFile(join(outDir,path))).toString('base64');
    }else if(/^(LICENSE|NOTICE|(?:third-party|character)-licenses\/.*)/.test(rel)){
      notices.push(rel+'\n'+await readFile(join(outDir,path),'utf8'));
    }
  }
  const styles=await readFile(join(source,'style.css'),'utf8');
  const escape=code=>code.replace(/<\/script/gi,'<\\/script');
  const html=(await readFile(join(source,'index.html'),'utf8'))
    .replace('/icon.svg',images['icon.svg'])
    .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+styles+'</style>')
    .replace('<script type="module" src="./app.js"></script>',()=>[
      '<script type="text/plain" id="notices">'+escape(notices.join('\n\n'))+'</script>',
      '<script id="offline-images" type="application/json">'+JSON.stringify(images)+'</script>',
      '<script>{const data=document.getElementById("offline-images");window.__EQ_IMAGES__=JSON.parse(data.textContent);data.remove();}</script>',
      '<script id="offline-code">'+escape(output[0].code)+'</script>',
    ].join('\n'));
  await writeFile(join(outDir,'..','EmberQuay-Maps.html'),html);
}
