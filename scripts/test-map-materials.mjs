import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync} from 'node:fs';
import {Scene,Texture,ShaderLib} from 'three';
import {worldKit} from '../src/world-kit.js';
import {createMapMaterials} from '../src/map-materials.js';
import {loadDistrict} from '../src/districts.js';
import {GATE_MAPS} from './gate-maps.mjs';
import {discoverMaterialPacks} from './material-packs.mjs';

const paintTexture=(width,height)=>new Texture({width,height});
const packs=await discoverMaterialPacks();
test('material packs: every scan directory belongs to a registered map and matches its manifest',()=>{
  for(const id of packs.keys())assert.ok(GATE_MAPS.includes(id),`unknown map ${id}`);
  for(const id of GATE_MAPS){
    const dir=new URL(`../public/art/${id}/pbr/`,import.meta.url);
    const keys=packs.get(id)?.procedural?[]:Object.keys(packs.get(id)?.profiles??{});
    const files=keys.flatMap(k=>[`${k}-tone.webp`,`${k}-surface.webp`]);
    assert.deepEqual(existsSync(dir)?readdirSync(dir).filter(f=>f.endsWith('.webp')).sort():[],files.sort(),id);
  }
});

for(const [id,{profiles,probes,procedural}] of packs)test(`${id}: actual receivers bind every scanned surface`,async()=>{
  const scene=new Scene();
  const {createMap}=await loadDistrict(id);
  createMap(scene,{paintTexture});
  assert.ok(Object.keys(probes).length>=Object.keys(profiles).length,'Supply at least one close-up per surface');
  const painted=[];
  scene.traverse(mesh=>{
    if(mesh.material?.userData.scanPlane)painted.push([mesh,mesh.material]);
  });
  const industrial=id==='arcade'||id==='cyber';
  assert.equal(!!procedural,industrial);
  const originals=new Map();
  if(industrial)scene.traverse(mesh=>{
    if(mesh.material?.userData.worldSurface)originals.set(mesh,mesh.material);
  });
  const pilot=createMapMaterials(scene,id,profiles,{loadAsync:async()=>{
    assert.ok(!industrial,'no external images on industrial maps');
    return new Texture();
  }},procedural);
  await pilot.load();
  pilot.setEnabled(true);
  assert.equal(pilot.active,true);
  if(industrial){
    const checked=new Set();
    for(const [mesh,base] of originals){
      const key=base.userData.worldSurface;
      if(checked.has(key)||!Object.hasOwn(profiles,key))continue;
      checked.add(key);
      assert.notEqual(mesh.material,base);
      assert.equal(mesh.material.map,null);
      const shader={...ShaderLib.standard,uniforms:{}};
      mesh.material.onBeforeCompile(shader);
      assert.match(shader.fragmentShader,/industrialDetail/);
      assert.match(shader.fragmentShader,/smoothstep/);
      if(key==='pave'){
        assert.equal(shader.uniforms.ntReflection,base.userData.streetMirror.texture);
        assert.equal(mesh.material.userData.streetMirror,base.userData.streetMirror);
        assert.match(shader.fragmentShader,/mirrorWet/);
      }
    }
    assert.deepEqual([...checked].sort(),['metal','pave','stone']);
  }
  if(id==='ridge')assert.equal(painted.length,1);
  for(const [mesh,base] of painted){
    assert.ok(base.map);
    assert.equal(mesh.material.map,base.map,'keep the painted surface under the scan');
    assert.equal(mesh.material.vertexColors,false);
    const shader={...ShaderLib.standard,uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/vMapUv\*vec2[^]*textureGrad\(scanSurface/);
  }
  pilot.dispose();
  for(const [mesh,base] of [...painted,...originals])assert.equal(mesh.material,base);
});

test('material packs: lazy loading, original shader, atomic failure, disposal and replacement during an in-flight load',async()=>{
  const scene=new Scene(),k=worldKit(scene,{paintTexture});
  for(const key of ['stone','plaster','metal'])k.box(0,1,0,2,2,2,0xffffff,key);
  k.flush();
  const original=k.world.children.map(o=>o.material);
  const pending=[];
  let released=0;
  const profile={span:2,contrast:.8,relief:.75};
  const pilot=createMapMaterials(scene,'sample',{stone:profile,plaster:profile},{loadAsync:url=>new Promise((resolve,reject)=>{
    const image=new Texture();
    image.addEventListener('dispose',()=>released++);
    pending.push({url,finish:()=>resolve(image),reject});
  })});
  assert.equal(pending.length,0);
  const ready=pilot.load();
  assert.equal(pilot.load(),ready);
  assert.equal(pending.length,4);
  assert.equal(pending[0].url,'/art/sample/pbr/stone-tone.webp');
  pending.splice(0).forEach(job=>job.finish());
  await ready;
  assert.equal(pilot.active,false);
  pilot.setEnabled(true);
  assert.equal(pilot.active,true);
  assert.equal(k.world.children.filter((o,i)=>o.material!==original[i]).length,2);
  const shader={...ShaderLib.standard,uniforms:{}};
  k.world.children[1].material.onBeforeCompile(shader);
  for(const key of ['rainMap','quayAO','scanTone','scanSurface'])assert.ok(shader.uniforms[key],key);
  assert.match(shader.fragmentShader,/textureGrad\(scanSurface[^]*float qSpecAA/);
  pilot.setEnabled(false);
  assert.equal(released,0);
  pilot.setEnabled(true);
  pilot.dispose();
  assert.equal(released,4);
  k.world.children.forEach((o,i)=>assert.equal(o.material,original[i]));
  const late=pilot.load();
  pilot.dispose();
  const failed=pilot.load();
  pending.splice(0,4).forEach(job=>job.finish());
  await late;
  assert.equal(released,8);
  assert.equal(pilot.active,false);
  pending.pop().reject(new Error('missing scan'));
  pending.splice(0).forEach(job=>job.finish());
  await assert.rejects(failed,/missing scan/);
  assert.equal(released,11);
  assert.equal(pilot.active,false);
});
