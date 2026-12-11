import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {artAuditEnabled,artCatalogErrors,artCatalogFor,artSceneCatalogChecks} from '../src/art-catalog.js';
import {coloredBoxes,signPainter} from '../src/cyber-props.js';
import {worldKit} from '../src/world-kit.js';

function mockGlobal(t,key,value){
  const original=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>original?Object.defineProperty(globalThis,key,original):Reflect.deleteProperty(globalThis,key));
}
const signAnchor={px:(u,v)=>u,pz:(u,v)=>v};
function mockCanvas(t){
  // Geometry and atlas coordinates are real; this test needs no rasterized text.
  const ctx=new Proxy({}, {get:(target,key)=>target[key]??(()=>{})});
  mockGlobal(t,'document',{createElement:()=>({getContext:()=>ctx})});
}
const box=(k,x=0)=>k.box(x,1,0,1,1,1,0xffffff,'metal');
const light=(lights,x)=>lights.add(x,1,0,1,1,1,0xffffff);
const sign=(signs,u,title='Docks')=>signs.put(signAnchor,u,2,0,2,1,title,'Tide','#ffffff');

test('both query flags are required; withArt still executes and returns synchronously in normal play',t=>{
  for(const search of ['', '?verify', '?art', '?map=cyber&verify'])assert.equal(artAuditEnabled(search),false);
  assert.equal(artAuditEnabled('?map=cyber&verify&art'),true);
  mockGlobal(t,'location',{search:'?art'});mockCanvas(t);
  const scene=new T.Scene(), k=worldKit(scene), lights=coloredBoxes(k.world,'lights'), signs=signPainter(k.world), result={};
  assert.equal(k.withArt('outer',()=>k.withArt('inner',()=>{
    box(k);light(lights,0);sign(signs,0);return result;
  })),result);
  k.flush();lights.flush();signs.flush();
  assert.equal(k.world.children.length,3);
  for(const mesh of k.world.children)assert.deepEqual(mesh.userData,{});
  assert.deepEqual(artSceneCatalogChecks(scene),[]);
});

test('pre-batch ranges partition indexed, non-indexed and direct paver submissions; scopes unwind after errors',t=>{
  mockGlobal(t,'location',{search:'?verify&art'});
  const k=worldKit(new T.Scene());
  const g=new T.PlaneGeometry().toNonIndexed();
  const distinctive=new Error('scope exit');
  assert.equal(k.withArt('wall',()=>{
    box(k);
    assert.throws(()=>k.withArt('window',()=>{
      k.mesh(g,2,1,0,1,1,1,0,0,0,0xffffff,'metal');
      throw distinctive;
    }),e=>e===distinctive);
    box(k,4);box(k,20);
    return 42;
  }),42);
  box(k,6);
  // This phase splits the authored flag into a body and a chipped corner.
  k.groundStone(.5,.5,[[0,0],[1,0],[1,1],[0,1]],0xffffff,.01,.02,Math.PI/2/13.7);
  assert.deepEqual(k.flush(),{batches:3,triangles:70});
  assert.deepEqual(artCatalogErrors(k.world),[]);
  const [batch,other,pavers]=k.world.children;
  const ranges=batch.userData.artAuditRanges;
  assert.deepEqual(ranges.map(({group,first,count,firstVertex,vertexCount})=>[group,first,count,firstVertex,vertexCount]),[
    ['wall',0,36,0,24],['window',36,6,24,6],['wall',42,36,30,24],['',78,36,54,24],
  ]);
  assert.deepEqual(ranges[1].groupPath,['wall','window']);
  assert.notEqual(other.userData.artAuditRanges[0].id,ranges[0].id);
  assert.deepEqual(pavers.userData.artAuditRanges.map(r=>r.primitive),['groundStone','groundStone']);
  // A globally valid index is still wrong if it refers to another submission's vertex.
  batch.geometry.index.setX(36,0);
  assert.ok(artCatalogErrors(k.world).some(e=>e.includes(`${ranges[1].id} references vertex 0 outside its submission`)));
});

test('shared atlas designs and every instance reconcile; intentional deletions fail with their missing IDs',t=>{
  mockGlobal(t,'location',{search:'?verify&art'});mockCanvas(t);
  const k=worldKit(new T.Scene());
  const lights=coloredBoxes(k.world,'cores',1,new T.PlaneGeometry().toNonIndexed());
  const signs=signPainter(k.world);
  k.withArt('dock',()=>{light(lights,0);sign(signs,0);});
  k.withArt('link',()=>{light(lights,5);sign(signs,5);});
  sign(signs,8,'Exit');
  assert.deepEqual(lights.flush(),{batches:1,triangles:4});
  assert.deepEqual(signs.flush(),{batches:1,triangles:6});
  const [instanceMesh,signMesh]=k.world.children;
  const {artAuditRanges:ranges,artAuditDesigns:designs}=signMesh.userData;
  const {artAuditInstances:instances}=instanceMesh.userData;
  assert.deepEqual(instances.map(r=>[r.group,r.instanceId,r.first,r.count,r.geometryCount]),[['dock',0,0,1,6],['link',1,1,1,6]]);
  assert.deepEqual(ranges.map(r=>[r.group,r.first,r.designId]),[['dock',0,designs[0].id],['link',6,designs[0].id],['',12,designs[1].id]]);
  assert.deepEqual(designs.map(d=>[d.group,d.title,d.rect.x]),[['','Docks',0],['','Exit',512]]);
  assert.deepEqual(artCatalogErrors(k.world),[]);

  const removedSign=ranges.splice(1,1)[0];
  let errors=artCatalogErrors(k.world);
  assert.ok(errors.includes(`Missing art ID ${removedSign.id}`));
  assert.ok(errors.some(e=>e.includes('does not partition geometry')));
  ranges.splice(1,0,removedSign);

  const removedInstance=instances.shift();
  errors=artCatalogErrors(k.world);
  assert.ok(errors.includes(`Missing art ID ${removedInstance.id}`));
  assert.ok(errors.some(e=>e.includes('unregistered instance 0')));
  instances.unshift(removedInstance);

  // An intact range still fails if its UVs drift into another design.
  signMesh.geometry.getAttribute('uv').setX(0,.5);
  assert.ok(artCatalogErrors(k.world).some(e=>e.includes('UVs do not match')));
});

test('scene reconciliation locates true roots and isolates independent nested catalogs',t=>{
  mockGlobal(t,'location',{search:'?verify&art'});
  const scene=new T.Scene(), district=new T.Group(), transit=new T.Group(), landscape=new T.Group();
  district.name='District';transit.name='Transit';landscape.name='Landscape';
  const dad=artCatalogFor(district), rail=artCatalogFor(transit), land=artCatalogFor(landscape);
  function submit(root,catalog){
    const mesh=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial());
    mesh.userData.artAuditRanges=[catalog.record('geometry',{
      first:0,count:6,firstVertex:0,vertexCount:4,material:'test',materialSlot:0,
    })];
    root.add(mesh);
    return mesh;
  }
  const outside=new T.Mesh();
  outside.userData.artAuditRanges=[]; // Would fail reconciliation if scanned.
  scene.add(outside,district,landscape);
  const hall=submit(district,dad);
  district.add(transit);
  const platform=submit(transit,rail);
  const rails=submit(transit,rail);
  submit(landscape,land);
  assert.equal(artCatalogFor(hall),dad);
  assert.equal(artCatalogFor(platform),rail);
  assert.equal(hall.userData.artAuditRanges[0].id,platform.userData.artAuditRanges[0].id);
  const expected=[
    {path:'0.1',name:'District',submissionCount:1,errors:[]},
    {path:'0.1.1',name:'Transit',submissionCount:2,errors:[]},
    {path:'0.2',name:'Landscape',submissionCount:1,errors:[]},
  ];
  assert.deepEqual(artSceneCatalogChecks(scene),expected);
  transit.remove(rails);
  expected[1].errors=[`Missing art ID ${rails.userData.artAuditRanges[0].id}`];
  assert.deepEqual(artSceneCatalogChecks(scene),expected);
  assert.deepEqual(artCatalogErrors(district),[]);
});
