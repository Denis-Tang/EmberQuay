// Art IDs are local to one authored root and deterministic for the same build order.
// They identify submissions, not meshes/draw calls, and are not cross-build asset keys.
const catalogs=new WeakMap();

export function artAuditEnabled(search=globalThis.location?.search){
  const dev=import.meta.env?.DEV??(typeof process!=='undefined'&&Boolean(process.versions?.node));
  if(!dev)return false;
  const query=new URLSearchParams(search);
  return query.has('verify')&&query.has('art');
}

export function artCatalogFor(root){
  if(!artAuditEnabled())return;
  for(let node=root;node;node=node.parent){
    const catalog=catalogs.get(node);
    if(catalog)return catalog;
  }
  let scope;
  const series=new Map(), submittedIds=new Set();
  const catalog={
    withArt(id,fn){
      const parent=scope;
      scope=id?{group:id,path:[...(parent?.path??[]),id],key:parent?`${parent.key}/${encodeURIComponent(id)}`:encodeURIComponent(id)}:undefined;
      try{return fn();}finally{scope=parent;}
    },
    record(kind,fields,{unscoped=false}={}){
      const active=unscoped?undefined:scope;
      const prefix=active?`${kind}:${active.key}`:kind;
      const ordinal=(series.get(prefix)??0)+1;
      series.set(prefix,ordinal);
      const id=`${prefix}:${ordinal}`;
      submittedIds.add(id);
      const row={id,group:active?.group??'',kind,...fields};
      if(active?.path.length>1)row.groupPath=active.path;
      return row;
    },
    submittedIds,
  };
  catalogs.set(root,catalog);
  return catalog;
}

// Ranges are [first, first+count) in geometry.index or non-indexed positions.
// material is the authored key; materialSlot resolves the actual material on the
// Mesh (including post-flush replacements). firstVertex/vertexCount identify the
// submitted vertex span. For instances, first=instanceId and count=1;
// geometryFirst/geometryCount cover the shared geometry. Read matrices/colors
// from the InstancedMesh using instanceId.
export function meshArtErrors(mesh){
  const {artAuditRanges:ranges,artAuditInstances:instances,artAuditDesigns:designs}=mesh.userData;
  const errors=[];
  const fail=message=>errors.push(`${mesh.name||mesh.type}: ${message}`);
  if(!mesh.isMesh||!mesh.geometry){fail('catalog records are not on a renderable mesh');return errors;}
  const geometry=mesh.geometry, index=geometry.index;
  const vertices=geometry.getAttribute('position')?.count??0, elements=index?.count??vertices;
  if(geometry.drawRange.start!==0||geometry.drawRange.count<elements)fail('cataloged geometry is clipped by drawRange');
  const slots=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  const validMaterial=r=>typeof r.material==='string'&&Number.isInteger(r.materialSlot)&&Boolean(slots[r.materialSlot]);
  if(mesh.isInstancedMesh){
    if(!Array.isArray(instances)||ranges!==undefined||designs!==undefined){fail('missing or conflicting instance records');return errors;}
    const seen=new Set();
    for(const r of instances){
      const i=r.instanceId;
      if(!Number.isInteger(i)||i<0||i>=mesh.count||seen.has(i))fail(`${r.id} has invalid/duplicate instanceId ${i}`);
      else seen.add(i);
      if(r.kind!=='instance'||r.first!==i||r.count!==1||r.geometryFirst!==0||r.geometryCount!==elements||!validMaterial(r))fail(`${r.id} does not match the instance/shared geometry/material`);
    }
    for(let i=0;i<mesh.count;i++)if(!seen.has(i))fail(`unregistered instance ${i}`);
    if(mesh.instanceMatrix.count<mesh.count||(mesh.instanceColor&&mesh.instanceColor.count<mesh.count))fail('instance attributes are shorter than the draw count');
    if(index)for(let i=0;i<elements;i++)if(index.getX(i)>=vertices||index.getX(i)<0){fail(`index ${i} is outside shared geometry`);break;}
    return errors;
  }
  if(!Array.isArray(ranges)||instances!==undefined){fail('missing or conflicting geometry ranges');return errors;}
  let next=0,nextVertex=0;
  for(const r of ranges){
    const {id,first,count,firstVertex,vertexCount}=r;
    const end=first+count, vertexEnd=firstVertex+vertexCount;
    const valid=Number.isInteger(first)&&Number.isInteger(count)&&first>=0&&count>0&&first%3===0&&count%3===0&&end<=elements;
    const validVertices=Number.isInteger(firstVertex)&&Number.isInteger(vertexCount)&&firstVertex>=0&&vertexCount>0&&vertexEnd<=vertices;
    if(!valid||!validVertices||first!==next||firstVertex!==nextVertex||!validMaterial(r))fail(`${id} does not partition geometry at index ${next}, vertex ${nextVertex}`);
    if(valid&&validVertices){
      for(let i=first;i<end;i++){
        const v=index?index.getX(i):i;
        if(v<firstVertex||v>=vertexEnd){fail(`${id} references vertex ${v} outside its submission`);break;}
      }
    }
    next=end;nextVertex=vertexEnd;
  }
  if(next!==elements||nextVertex!==vertices)fail(`ranges end at index ${next}/${elements}, vertex ${nextVertex}/${vertices}`);
  const signs=ranges.filter(r=>r.kind==='sign');
  if(signs.length||designs!==undefined){
    const image=mesh.material?.map?.image, uv=geometry.getAttribute('uv'), atlas=new Map();
    if(!Array.isArray(designs)||!image||!uv){fail('missing sign designs, texture or UVs');return errors;}
    for(const d of designs){
      const {x,y,width,height}=d.rect;
      if(d.kind!=='sign-design'||atlas.has(d.id)||x<0||y<0||width<=2||height<=2||x+width>image.width||y+height>image.height)fail(`${d.id} has an invalid atlas tile`);
      atlas.set(d.id,d);
    }
    const used=new Set();
    for(const r of signs){
      const design=atlas.get(r.designId);
      if(!design){fail(`${r.id} has no atlas tile ${r.designId}`);continue;}
      used.add(design.id);
      const {x,y,width,height}=design.rect;
      const left=(x+1)/image.width,right=(x+width-1)/image.width;
      const bottom=1-(y+height-1)/image.height,top=1-(y+1)/image.height;
      const i=r.firstVertex;
      if(r.vertexCount!==4||r.count!==6||[[left,bottom],[right,bottom],[right,top],[left,top]].some(([u,v],j)=>
        !(Math.abs(uv.getX(i+j)-u)<=1e-7&&Math.abs(uv.getY(i+j)-v)<=1e-7)))fail(`${r.id} UVs do not match ${design.id}`);
    }
    for(const id of atlas.keys())if(!used.has(id))fail(`${id} is not used by any sign face`);
  }
  return errors;
}

// Compare the submission ledger against the metadata still present in the scene.
// Uninstrumented renderables are outside this check; callers should list them as
// uncovered rather than treating a clean check as proof of whole-map coverage.
export function artCatalogErrors(root){
  const catalog=catalogs.get(root);
  if(!catalog)return ['No art submission catalog for this root'];
  const errors=[], seen=new Set();
  function visit(mesh){
    if(mesh!==root&&catalogs.has(mesh))return; // Independently reconciled subtree.
    const {artAuditRanges:ranges,artAuditInstances:instances,artAuditDesigns:designs}=mesh.userData;
    if(ranges!==undefined||instances!==undefined||designs!==undefined){
      errors.push(...meshArtErrors(mesh));
      for(const list of [ranges,instances,designs])if(Array.isArray(list))for(const r of list){
        if(!catalog.submittedIds.has(r.id))errors.push(`Unexpected art ID ${r.id}`);
        if(seen.has(r.id))errors.push(`Duplicate art ID ${r.id}`);
        if(typeof r.group!=='string')errors.push(`Invalid semantic group for ${r.id}`);
        seen.add(r.id);
      }
    }
    for(const child of mesh.children)visit(child);
  }
  visit(root);
  for(const id of catalog.submittedIds)if(!seen.has(id))errors.push(`Missing art ID ${id}`);
  return errors;
}

// Report only actual catalog roots. Paths follow scene child indices, like the
// render inventory ('0' is the scene). submissionCount also includes designs.
export function artSceneCatalogChecks(scene){
  const checks=[];
  function visit(node,path){
    const catalog=catalogs.get(node);
    if(catalog)checks.push({path,name:node.name||null,submissionCount:catalog.submittedIds.size,errors:artCatalogErrors(node)});
    node.children.forEach((child,i)=>visit(child,`${path}.${i}`));
  }
  visit(scene,'0');
  return checks;
}
