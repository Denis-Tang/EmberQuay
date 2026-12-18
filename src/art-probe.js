import * as T from 'three';
import {artSceneCatalogChecks} from './art-catalog.js';

const drawable = o => o.isMesh || o.isLine || o.isPoints || o.isSprite;
const readableId = s => typeof s==='string' && s.trim().length>0;
const cameraState = c => {
  c.updateMatrixWorld();
  return {position:c.getWorldPosition(new T.Vector3()).toArray(),quaternion:c.getWorldQuaternion(new T.Quaternion()).toArray(),
    viewMatrix:c.matrixWorldInverse.toArray(),projectionMatrix:c.projectionMatrix.toArray(),fovYDegrees:c.fov,aspect:c.aspect,near:c.near,far:c.far};
};

// Half-open offsets in index elements (or non-indexed vertices), not triangle numbers.
function parseUnits(o, key, issues) {
  const g=o.geometry, total=g?.index?.count??g?.getAttribute('position')?.count??0;
  const start=Math.min(total,g?.drawRange.start??0), end=Math.max(start,Math.min(total,start+(g?.drawRange.count??total)));
  const span=end-start;
  function parse(field, limit, firstOf, countOf, alignment) {
    const input=o.userData[field], occupied=[];
    if(input===undefined)return occupied;
    if(!Array.isArray(input)){
      issues.push({mesh:key,field,reason:'not-an-array'});return occupied;
    }
    const valid=[];
    for(const [index,data] of input.entries()){
      const first=firstOf(data,index),count=countOf(data),id=data?.id;
      if(!readableId(id)||!Number.isSafeInteger(first)||!Number.isSafeInteger(count)||first<0||count<=0||first+count>limit||first%alignment||count%alignment){
        issues.push({mesh:key,field,index,id:id??null,reason:'invalid-id-or-span'});continue;
      }
      const meta={...data};
      valid.push({id,first,count,group:meta.group??null,kind:meta.kind??null,metadata:meta});
      if(!(readableId(meta.group)||readableId(meta.group?.id))||!readableId(meta.kind))issues.push({mesh:key,field,id,reason:'missing-group-or-kind'});
    }
    valid.sort((a,b)=>a.first-b.first);
    let lastEnd=-1, overlap=false;
    for(const item of valid){if(item.first<lastEnd)overlap=true;lastEnd=Math.max(lastEnd,item.first+item.count);}
    if(overlap){issues.push({mesh:key,field,reason:'overlapping-spans-no-attribution'});return occupied;}
    return valid;
  }
  const ranges=parse('artAuditRanges',total,d=>d?.first,d=>d?.count,3);
  const maxInstances=o.isInstancedMesh?o.count:0;
  const instances=parse('artAuditInstances',maxInstances,(d,i)=>d?.instanceId??d?.instance??d?.index??d?.first??i,d=>d?.instanceId===undefined?(d?.count??1):1,1);
  if(o.isInstancedMesh&&ranges.length&&instances.length)issues.push({mesh:key,reason:'combined-instance-and-range-not-attributed'});
  const rangeElements=ranges.reduce((sum,r)=>sum+Math.max(0,Math.min(end,r.first+r.count)-Math.max(start,r.first)),0);
  return {draw:{first:start,count:span,total},ranges,instances,unregisteredRangeElements:span-rangeElements,
    unregisteredInstances:maxInstances-instances.reduce((sum,r)=>sum+r.count,0)};
}

// Restrict this diagnostic pass to the supported opaque depth-writing subset.
// Exclusions are not claimed invisible and can invalidate a nearby observation.
function unsupported(o,m) {
  if(!o.isMesh || o.isBatchedMesh || !o.geometry?.getAttribute('position'))return 'nonstandard-drawable';
  if(!m || !m.visible)return 'disabled-material';
  if(m.transparent || m.transmission>0 || !m.depthWrite || !m.depthTest || !m.colorWrite)return 'transparent-or-nonstandard-depth';
  if(m.isShaderMaterial)return 'custom-shader';
  if(m.alphaHash || m.alphaToCoverage || m.wireframe || m.stencilWrite || m.displacementMap || m.clippingPlanes?.length)return 'nonstandard-fragment-or-vertex-rule';
  if(o.onBeforeRender!==T.Object3D.prototype.onBeforeRender || o.onAfterRender!==T.Object3D.prototype.onAfterRender)return 'custom-render-hook';
  if(!m.isMeshBasicMaterial&&!m.isMeshStandardMaterial&&!m.isMeshLambertMaterial&&!m.isMeshPhongMaterial&&!m.isMeshPhysicalMaterial)return 'nonstandard-material';
  return null;
}
const materialList=o=>Array.isArray(o.material)?o.material:[o.material];
const partNames=new Set(['EQ-17','NT-90','Knife viewmodel','Right glove and grip','Left glove','RightHand','Blade','RightGripRail','FreeRailFlipAxis','Right sleeve','Left sleeve']);
function partFor(o) {
  for(let p=o;p;p=p.parent)if(partNames.has(p.name))return p.name;
  return 'viewmodel-other';
}
export function createArtProbe({scene,camera,renderer,map,getView,getActors}) {
  const ids=new Map(), entries=[], swappedMaterials=new Map(), savedGeometry=new Map();
  const hiddenMaterial=new T.MeshBasicMaterial({visible:false});
  let target;
  function assign(key, data) {
    if(!ids.has(key)){
      const code=entries.length+1;
      if(code>0xffffff)throw Error('Art audit diagnostic ID space exhausted');
      const entry={code,key,...data};ids.set(key,entry);entries.push(entry);
    }
    return ids.get(key);
  }
  function meshRows(root, pass, actors=new Map()) {
    const rows=[], issues=[];
    function walk(o,path,owner=null,visible=true) {
      owner=actors.get(o)??owner;visible=visible && o.visible;
      if(drawable(o)){
        const key=`${pass}/${path}`;
        const unit=parseUnits(o,key,issues);
        const materials=materialList(o).map((m,slot)=>({slot,type:m?.type??null,name:m?.name||null,maskExclusion:unsupported(o,m),
          customCompile:m!=null&&m.onBeforeCompile!==T.Material.prototype.onBeforeCompile}));
        rows.push({o,visible,row:{key,name:o.name||null,type:o.type,actor:owner,...unit,materials,
          designs:Array.isArray(o.userData.artAuditDesigns)?o.userData.artAuditDesigns:[]}});
      }
      o.children.forEach((child,i)=>walk(child,`${path}.${i}`,owner,visible));
    }
    walk(root,'0');return {rows,issues};
  }
  function actorRoots() {return new Map((getActors?.()??[]).map((a,i)=>[a.model.root,a.id??`actor-${i}`]));}
  function inventory() {
    const {rows,issues}=meshRows(scene,'world',actorRoots());
    const drawables=rows.map(p=>p.row), identity=new Map();
    const roots=artSceneCatalogChecks(scene);
    const catalogErrors=roots.length?roots.flatMap(r=>r.errors.map(message=>({path:r.path,message}))):[{path:null,message:'No bound art catalog roots'}];
    const catalog={roots,status:catalogErrors.length?'unreconciled':'reconciled',errors:catalogErrors,
      scope:'Only bound catalog submissions; unregistered drawables and ungrouped ranges are not validated as coverage.'};
    for(const r of drawables)for(const item of [...r.ranges,...r.instances]){
      const group=typeof item.group==='string'?item.group:item.group?.id;
      const groupKey=JSON.stringify([group,item.kind,item.id]);
      identity.set(groupKey,(identity.get(groupKey)??0)+1);
    }
    return {schema:'ember-art-render-inventory/v1',scope:'world scene graph (including actors, transient pools and off-map scenery); mesh entries and range rows are not reviewed designs or placements',
      bounds:map.bounds,spawns:map.spawnPoints,rangeUnits:'index elements or non-indexed vertices, first inclusive',
      instanceUnits:'instanceId (one instance; geometryFirst/geometryCount are shared geometry) or instance/index/first (count defaults to 1), otherwise array position',drawables,issues,catalog,
      totals:{drawables:drawables.length,registrationKeys:identity.size,rangeRows:drawables.reduce((n,r)=>n+r.ranges.length,0),
        instanceRows:drawables.reduce((n,r)=>n+r.instances.length,0),withoutRegistration:drawables.filter(r=>!r.ranges.length&&!r.instances.length).length,
        withUnregisteredGeometry:drawables.filter(r=>r.unregisteredInstances>0||(r.unregisteredRangeElements>0&&!r.instances.length)).length},
      actors:(getActors?.()??[]).map(a=>({id:a.id,name:a.name})),
      missing:['No complete semantic design/placement registry for the whole scene','No material subpart or atlas text-pixel observations, or fully hidden-face classification',
        'Mesh draw elements and instance counts are denominators only; missing/partial registration must not count as reviewed']};
  }
  function maskMaterial(source, code, attr) {
    const key=`${source.id}/${attr??code}`;
    if(swappedMaterials.has(key))return swappedMaterials.get(key);
    const m=new T.MeshBasicMaterial({side:source.side,map:source.alphaTest?source.map:null,alphaMap:source.alphaTest?source.alphaMap:null,
      alphaTest:source.alphaTest,opacity:source.opacity,depthFunc:source.depthFunc,polygonOffset:source.polygonOffset,
      polygonOffsetFactor:source.polygonOffsetFactor,polygonOffsetUnits:source.polygonOffsetUnits,toneMapped:false,blending:T.NoBlending});
    const rgb=new T.Vector3(code&255,code>>8&255,code>>16&255).multiplyScalar(1/255);
    m.onBeforeCompile=s=>{
      if(attr){
        s.vertexShader=`attribute vec3 ${attr}; varying vec3 vAuditId;\n${s.vertexShader}`.replace('#include <begin_vertex>',`#include <begin_vertex>\nvAuditId = ${attr};`);
        s.fragmentShader=`varying vec3 vAuditId;\n${s.fragmentShader}`;
      }else{
        s.uniforms.auditId={value:rgb};s.fragmentShader=`uniform vec3 auditId;\n${s.fragmentShader}`;
      }
      // Write bytes after Three's color-space processing, without fog / dithering.
      s.fragmentShader=s.fragmentShader.replace('#include <dithering_fragment>',`gl_FragColor = vec4(${attr?'vAuditId':'auditId'},1.0);`);
    };
    m.customProgramCacheKey=()=>`ember-art-mask/${attr??'uniform'}`;
    swappedMaterials.set(key,m);return m;
  }
  function replacementGeometry(o,row,base) {
    // Binding pixel codes to a geometry is only needed for separately registered ranges/instances.
    const ranges=o.isInstancedMesh?[]:row.ranges, instances=row.instances;
    if(!ranges.length&&!instances.length)return null;
    if(savedGeometry.has(row.key))return savedGeometry.get(row.key);
    const old=o.geometry, attr=instances.length?'auditInstanceId':'auditRangeId';
    let geo;
    if(ranges.length&&old.index){
      // Keep only attributes the diagnostic can use, not custom shading/grain attributes.
      geo=new T.BufferGeometry();geo.index=old.index;
      for(const name of ['position','uv','uv1','uv2','uv3','skinIndex','skinWeight']){
        const a=old.getAttribute(name);if(a)geo.setAttribute(name,a);
      }
      geo.morphAttributes=old.morphAttributes;geo.morphTargetsRelative=old.morphTargetsRelative;
      for(const {start,count,materialIndex} of old.groups)geo.addGroup(start,count,materialIndex);
      geo=geo.toNonIndexed();
    } else {
      geo=old.clone();
    }
    geo.setDrawRange(old.drawRange.start,old.drawRange.count);
    geo.boundingSphere=old.boundingSphere;
    const count=instances.length?o.count:geo.getAttribute('position').count;
    const colors=new Uint8Array(count*3);
    const fill=(start,count,code)=>{for(let i=start*3,end=i+count*3;i<end;i+=3){colors[i]=code&255;colors[i+1]=code>>8&255;colors[i+2]=code>>16&255;}};
    fill(0,count,base.code);
    for(const r of instances.length?instances:ranges){
      const category=instances.length?'instance':'range';
      const {code}=assign(`${row.key}/${category}/${r.first}`,{category,mesh:row.key,id:r.id,group:r.group,kind:r.kind,first:r.first,count:r.count});
      fill(r.first,r.count,code);
    }
    geo.setAttribute(attr,new (instances.length?T.InstancedBufferAttribute:T.BufferAttribute)(colors,3,true));
    const result={geo,attr};savedGeometry.set(row.key,result);return result;
  }
  function raster(root,cam,pass,width,height,viewKey) {
    const {rows}=meshRows(root,pass,pass==='world'?actorRoots():undefined), restorers=[], exclusions=[];
    if(!target)target=new T.WebGLRenderTarget(width,height,{depthBuffer:true});
    else target.setSize(width,height);
    const state={target:renderer.getRenderTarget(),viewport:renderer.getViewport(new T.Vector4()),scissor:renderer.getScissor(new T.Vector4()),
      scissorTest:renderer.getScissorTest(),color:renderer.getClearColor(new T.Color()),alpha:renderer.getClearAlpha(),
      auto:renderer.autoClear,shadow:renderer.shadowMap.enabled,info:renderer.info.autoReset,xr:renderer.xr.enabled,background:root.background};
    const pixels=new Uint8Array(width*height*4);
    try{
      for(const {o,visible,row} of rows){
        if(!visible||!o.layers.test(cam.layers))continue;
        const original={material:o.material,geometry:o.geometry,visible:o.visible};
        restorers.push(()=>Object.assign(o,original));
        const part=pass==='world'?null:partFor(o);
        const tag=row.actor?assign(`actor/${row.actor}`,{category:'actor',id:row.actor}):part ?
          assign(`view/${viewKey}/${part}`,{category:'viewmodel-part',id:part,weapon:viewKey}):
          assign(row.key,{category:'unregistered-renderable',mesh:row.key});
        const result=materialList(o).map((m,i)=>{
          const spec=row.materials[i];
          if(spec.maskExclusion&&spec.maskExclusion!=='disabled-material')exclusions.push({mesh:row.key,slot:i,reason:spec.maskExclusion});
          return spec.maskExclusion?null:m;
        });
        if(!result.some(Boolean)){o.material=hiddenMaterial;continue;}
        const replacement=pass==='world'?replacementGeometry(o,row,tag):null;
        if(replacement)o.geometry=replacement.geo;
        const diagnostic=result.map(m=>m?maskMaterial(m,tag.code,replacement?.attr):undefined);
        o.material=Array.isArray(original.material)?diagnostic:diagnostic[0];
      }
      root.background=null;renderer.shadowMap.enabled=false;renderer.xr.enabled=false;renderer.info.autoReset=false;
      renderer.autoClear=false;renderer.setClearColor(0,1);renderer.setRenderTarget(target);renderer.setScissorTest(false);
      renderer.clear(true,true,true);renderer.render(root,cam);
      renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    }finally{
      for(const restore of restorers.reverse())restore();
      root.background=state.background;renderer.shadowMap.enabled=state.shadow;renderer.xr.enabled=state.xr;renderer.info.autoReset=state.info;
      renderer.autoClear=state.auto;renderer.setClearColor(state.color,state.alpha);renderer.setRenderTarget(state.target);
      renderer.setViewport(state.viewport);renderer.setScissor(state.scissor);renderer.setScissorTest(state.scissorTest);
    }
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(width,height),visible=new Map();
    for(let y=0;y<height;y++){
      const line=pixels.subarray((height-1-y)*width*4,(height-y)*width*4);image.data.set(line,y*width*4);
      for(let x=0;x<width;x++){
        const i=x*4,id=line[i]+(line[i+1]<<8)+(line[i+2]<<16);
        if(!id)continue;
        const item=visible.get(id);
        if(!item){visible.set(id,{code:id,pixels:1,bounds:[x,y,x,y]});continue;}
        item.pixels++;item.bounds[0]=Math.min(x,item.bounds[0]);item.bounds[2]=Math.max(x,item.bounds[2]);item.bounds[3]=y;
      }
    }
    ctx.putImageData(image,0,0);
    return {png:canvas.toDataURL('image/png').split(',')[1],width,height,visible:[...visible.values()].sort((a,b)=>a.code-b.code),exclusions,pixels:image.data};
  }
  let previous;
  return {
    schema:'ember-art-probe/v1',inventory,idTable:()=>entries.slice(),
    // Keep the exact opaque depth mask in the stepped browser for pixel comparisons.
    worldPixels:()=>raster(scene,camera,'world',renderer.domElement.width,renderer.domElement.height).pixels,
    capture({world=false,viewKey=null,sequence=null}={}){
      // Read the game framebuffer in the SAME JS turn as __ember.step(); no rerender, UI, or JPEG.
      const c=renderer.domElement,view=getView?.();
      const result={png:c.toDataURL('image/png').split(',')[1],size:[c.width,c.height],camera:cameraState(camera),
        renderer:{toneMapping:renderer.toneMapping,exposure:renderer.toneMappingExposure,outputColorSpace:renderer.outputColorSpace}};
      if(world){
        const {pixels,...mask}=raster(scene,camera,'world',c.width,c.height);
        result.worldMask=mask;
      }
      if(viewKey&&view){
        result.viewCamera=cameraState(view.camera);
        view.scene.updateMatrixWorld(true);
        result.viewMarkers=[];
        view.scene.traverse(o=>{
          if(o.name)result.viewMarkers.push({name:o.name,matrixWorld:o.matrixWorld.toArray()});
        });
        const {pixels,...mask}=raster(view.scene,view.camera,`view-${viewKey}`,c.width,c.height,viewKey);
        result.viewMask=mask;
        if(sequence!==null){
          const current=new Uint8Array(c.width*c.height);
          for(let i=0,j=0;i<pixels.length;i+=4,j++)current[j]=Number(Boolean(pixels[i]|pixels[i+1]|pixels[i+2]));
          if(previous?.sequence===sequence&&previous.width===c.width&&previous.height===c.height){
            let changed=0,union=0;
            for(let i=0;i<current.length;i++){changed+=current[i]^previous.current[i];union+=current[i]|previous.current[i];}
            result.occupancyDelta={changedPixels:changed,unionPixels:union,ratio:union?changed/union:null};
          }
          previous={sequence,width:c.width,height:c.height,current};
        }
      }
      return result;
    },
  };
}
