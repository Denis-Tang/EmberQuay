import { GATE_MAPS } from './gate-maps.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CylinderGeometry,IcosahedronGeometry,RedFormat,Scene,Texture} from 'three';
import {worldKit} from '../src/world-kit.js';
import {createMesaMaterials} from '../src/mesa-materials.js';
import {artSceneCatalogChecks} from '../src/art-catalog.js';
import {loadDistrict} from '../src/districts.js';

test('ruins: scanned material pack is lazy, reversible and cleans up late arrivals',async()=>{
  const k=worldKit(new Scene(),{paintTexture:(width,height)=>new Texture({width,height})});
  for(const key of ['stone','pave','plaster','wood','metal'])k.box(0,1,0,2,2,2,0xffffff,key);
  k.flush();
  const original=k.world.children.map(o=>o.material);
  const pending=[];
  let released=0;
  const pilot=createMesaMaterials(k.world,{loadAsync:()=>new Promise((resolve,reject)=>{
    const image=new Texture();
    image.addEventListener('dispose',()=>released++);
    pending.push({finish:()=>resolve(image),reject});
  })});
  assert.equal(pending.length,0);
  const ready=pilot.load();
  assert.equal(pilot.load(),ready);
  assert.equal(pending.length,8);
  pending.splice(0).forEach(job=>job.finish());
  await ready;
  pilot.setEnabled(true);
  assert.equal(k.world.children.filter((o,i)=>o.material!==original[i]).length,4);
  pilot.dispose();
  assert.equal(released,8);
  k.world.children.forEach((o,i)=>assert.equal(o.material,original[i]));
  const late=pilot.load();
  pilot.dispose();
  pending.splice(0).forEach(job=>job.finish());
  await late;
  assert.equal(released,16);
  assert.equal(pilot.active,false);
  const failed=pilot.load();
  pending.pop().reject(new Error('missing scan'));
  pending.splice(0).forEach(job=>job.finish());
  await assert.rejects(failed,/missing scan/);
  assert.equal(released,23);
  assert.equal(pilot.active,false);
});

test('projected templates retain every face, split normal and linear color',()=>{
  const k=worldKit(new Scene());
  k.cyl(0,0,0,.5,1,1,0xffffff,'metal',8);
  k.sphere(0,0,0,1,1,1,0xffffff,'leaf',2);
  k.groundStone(.5,.5,[[0,0],[0,1],[1,1],[1,0]],0xffffff,.01,.02,0);
  k.flush();
  const [column,leaf,flag]=k.world.children.map(mesh=>mesh.geometry);
  for(const [g,source] of [[column,new CylinderGeometry(.5,1,1,8)],[leaf,new IcosahedronGeometry(1,2)]]){
    const {position,normal,color}=g.attributes;
    assert.ok(position.count<source.attributes.position.count);
    assert.equal(g.index.count,source.index?.count??source.attributes.position.count);
    for(let i=0;i<g.index.count;i++){
      const a=g.index.getX(i),b=source.index?.getX(i)??i;
      for(const getter of ['getX','getY','getZ']){
        assert.ok(Math.abs(position[getter](a)-source.attributes.position[getter](b))<1e-7);
        assert.ok(Math.abs(normal[getter](a)-source.attributes.normal[getter](b))<=.5/32767+1e-7);
        assert.equal(color[getter](a),1);
      }
    }
  }
  // Four crown vertices and four independent bevels, with dark mortar edges.
  assert.equal(flag.attributes.position.count,20);
  assert.equal(flag.index.count,30);
  assert.ok(flag.attributes.normal.getY(0)>.99);
  assert.ok(flag.attributes.color.getX(4)<flag.attributes.color.getX(6));
});

test('single-channel contact splats match the full texel scan, including overlap and map edges',()=>{
  const k=worldKit(new Scene());
  k.box(0,1,0,1,1,1,0x56789a);
  k.block(-44,-41,-42,-39,5);
  k.block(-2,0,0,5,3);
  k.block(-.3,1,1,2,1,.16);
  k.block(5,11,3,4,6,1);
  k.block(42,43,42,44,1);
  k.flush();
  const ao=k.world.children[0].material.userData.anisoTextures[1];
  assert.equal(ao.format,RedFormat);
  const size=384,step=86/size,reference=new Uint8Array(size*size);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const px=-43+(x+.5)*step,pz=-43+(z+.5)*step;
    let shadow=0;
    for(const b of k.blocks){
      if(b.bottom>.16)continue;
      const dx=Math.max(0,px-b.maxX,b.minX-px),dz=Math.max(0,pz-b.maxZ,b.minZ-pz);
      const v=Math.max(0,1-Math.hypot(dx,dz)*(1/(b.top>2.6?1.02:.62)));
      shadow=Math.max(shadow,v*v);
    }
    reference[z*size+x]=Math.round(255*shadow);
  }
  assert.deepEqual(ao.image.data,reference);
});

// Count the shared worldKit batches, excluding independent sign atlases and
// instanced lights. Buffer sizes are input data, not GPU timings or total VRAM.
for(const id of GATE_MAPS){
  test(`${id}: static geometry buffers and art submission ledger`, async t=>{
    const {createMap}=await loadDistrict(id);
    const original=Object.getOwnPropertyDescriptor(globalThis,'location');
    Object.defineProperty(globalThis,'location',{configurable:true,value:{search:'?verify&art'}});
    t.after(()=>original?Object.defineProperty(globalThis,'location',original):Reflect.deleteProperty(globalThis,'location'));
    const scene=new Scene();
    const {stat}=createMap(scene,{paintTexture:(width,height)=>new Texture({width,height})});
    const checks=artSceneCatalogChecks(scene);
    assert.ok(checks.length>0);
    for(const check of checks)assert.deepEqual(check.errors,[]);
    let inlays=0;
    let batches=0,vertices=0,triangles=0,bytes=0,extras=0,extraTriangles=0;
    scene.traverse(mesh=>{
      const name=mesh.material?.name;
      const panels=mesh.userData.artAuditRanges?.filter(r=>r.part==='inlay');
      if(panels?.length){
        inlays++;
        const {map,transparent}=mesh.material,{uv}=mesh.geometry.attributes;
        assert.equal(transparent,false);
        assert.ok(map.image.width<=2048&&map.image.height<=2048);
        for(const value of uv.array)assert.ok(value>0&&value<1);
      }
      if(!name?.startsWith('World / ')&&name!=='Night Tide / rain-polished station paving'&&name!=='Night Tide / precast panels'){
        if(mesh.isMesh){
          extras++;
          const g=mesh.geometry;
          extraTriangles+=(g.index?.count??g.attributes.position.count)/3*(mesh.isInstancedMesh?mesh.count:1);
        }
        return;
      }
      const {attributes,index}=mesh.geometry;
      batches++;
      vertices+=attributes.position.count;
      triangles+=index.count/3;
      bytes+=index.array.byteLength;
      for(const attribute of Object.values(attributes))bytes+=attribute.array.byteLength;
      assert.ok(attributes.position.array instanceof Float32Array);
      assert.ok(attributes.normal.normalized&&attributes.color.normalized);
    });
    assert.ok(inlays<=1,'painted wall details share a single batch per map');
    if(['harbor','ridge','garden'].includes(id))assert.equal(inlays,1);
    if(id==='arcade'||id==='cyber')assert.equal(inlays,0,'no pasted panels in the industrial districts');
    t.diagnostic(`${batches} batches, ${triangles} triangles, ${vertices} vertices, ${bytes} bytes including indices`);
    const budget={harbor:[159,992661,52_000_000],arcade:[68,103740,4_500_000],cyber:[48,88764,4_500_000]}[id];
    if(budget){
      assert.equal(batches,budget[0],'every static world batch must be accounted for');
      assert.equal(triangles,budget[1],'preserve the complete surface geometry');
      assert.ok(bytes<=budget[2],'static geometry budget exceeded');
    }else{
      t.diagnostic(`${id}: 无基线，静态批次、三角形和总字节预算未评定`);
      assert.ok(batches>0&&triangles>0);
    }
    if(id!=='harbor'){
      assert.equal(batches+extras,stat.batches);
      assert.equal(triangles+extraTriangles,stat.triangles);
    }
    // Keep room for extra UVs and 32-bit indices on the larger batches.
    assert.ok(bytes/vertices<32,`static buffers cost ${bytes/vertices} bytes per vertex`);
  });
}
