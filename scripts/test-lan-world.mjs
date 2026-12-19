import { GATE_MAPS } from './gate-maps.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Scene,Texture} from 'three';
import {loadDistrict} from '../src/districts.js';
import {loadLanWorld} from '../server/lan-world.mjs';
import {layoutVersion} from '../src/lan-world.js';
import {BODY_RADIUS,playerFits} from '../src/player-collision.js';
import {stepSurface} from '../src/footsteps.js';

const layout = ({bounds,blocks,spawnPoints,groundSurface}) => ({bounds,blocks,spawnPoints,groundSurface});

for(const id of GATE_MAPS) {
  test(`${id}: real map builder agrees with DOM-free LAN layout and wall collision`,async t=>{
    const globals=['window','document','OffscreenCanvas','Path2D'];
    for(const key of globals)assert.equal(globalThis[key],undefined,`test requires bare Node: ${key}`);
    const world=await loadLanWorld(id);
    for(const key of globals)assert.ok(!Object.hasOwn(globalThis,key),`loader added global ${key}`);

    const {createMap,testSites}=await loadDistrict(id);
    const scene=new Scene();
    let textures=0;
    // Keep real geometry batching enabled, but don't rasterize canvas artwork.
    const graphical=createMap(scene,{paintTexture:(width,height)=>{
      assert.ok(width>0&&height>0);
      textures++;
      return new Texture({width,height});
    }});
    // Every district submits illustrated signage or wall-art textures in graphical mode.
    assert.ok(textures>0);
    assert.ok(graphical.stat.triangles>0);
    assert.deepEqual(layout(world),layout(graphical));
    assert.equal(world.layoutVersion,layoutVersion(graphical));
    const ground = {cyber:'wet', ridge:'snow', ruins:'grit'}[id] ?? 'stone';
    assert.equal(stepSurface(world,{...world.spawnPoints[0],y:0}),ground);
    // Include only hulls low enough to jump onto from the floor.
    const raised = {harbor:'wood', ruins:'stone'}[id] ?? 'metal';
    assert.ok(world.blocks.some(b => {
      const x=(b.minX+b.maxX)/2, z=(b.minZ+b.maxZ)/2;
      return b.top<.888 && playerFits(world,x,b.top,z) && stepSurface(world,{x,z,y:b.top})===raised;
    }),id+' must keep a '+raised+' support');
    assert.ok(world.blocks.length>0&&world.spawnPoints.length>=4);
    assert.ok(world.spawnPoints.every(({x,z})=>!world.blocked(x,z,BODY_RADIUS)&&playerFits(world,x,0,z)));
    assert.ok(world.blocked(world.bounds.maxX,0));
    assert.ok(Object.isFrozen(world)&&Object.isFrozen(world.bounds)&&Object.isFrozen(world.blocks)&&Object.isFrozen(world.blocks[0]));
    assert.ok(Object.isFrozen(world.spawnPoints)&&Object.isFrozen(world.spawnPoints[0]));

    // Some districts have open boundaries. Derive the first +X wall independently
    // from box faces, retaining the original spawn and measured distances on both old maps.
    const expected={harbor:7.94,cyber:26.64}[id];
    const faces=({x,z})=>world.blocks.filter(b=>b.minX>x&&b.minZ<=z&&b.maxZ>=z&&b.bottom<=1.6&&b.top>=1.6);
    const spawn=expected ? world.spawnPoints[0] : world.spawnPoints.find(p=>faces(p).length);
    assert.ok(spawn,`${id}: no spawn faces a wall along +X`);
    const {x,z}=spawn,o={x,y:1.6,z},d={x:1,y:0,z:0};
    const wallDistance=expected??Math.min(...faces(spawn).map(b=>b.minX-x));
    const wall=world.raycast(o,d),impact=world.impact(o,d);
    assert.ok(Math.abs(wall-wallDistance)<1e-8);
    assert.equal(impact.distance,wall);
    assert.deepEqual(impact.normal.toArray(),[-1,0,0]);
    assert.equal(world.raycast(o,d,wall-.01),Infinity);
    assert.equal(world.impact(o,d,wall-.01),null);
    assert.ok(world.blocked(x+wall,z));
    if(id==='cyber') {
      const pipe=testSites.lowCeiling;
      assert.ok(world.blocked(pipe.x,pipe.z));
      assert.ok(!world.blocked(pipe.x,pipe.z,BODY_RADIUS,.02,1.2));
    }
    t.diagnostic(`${world.blocks.length} blocks, ${world.spawnPoints.length} spawn points, ${world.layoutVersion}`);
  });
}

test('layout version fingerprints ordered bounds, hulls and spawns, not render data or key order',()=>{
  const fixture={
    bounds:{minX:-2,maxX:2,minZ:-4,maxZ:4},
    blocks:[{minX:-2,maxX:-1,minZ:-1,maxZ:1,top:2,bottom:0},{minX:1,maxX:2,minZ:-1,maxZ:1,top:2,bottom:0}],
    spawnPoints:[{x:0,z:3,yaw:.25},{x:0,z:-3,yaw:0}],
  };
  const version=layoutVersion(fixture);
  assert.match(version,/^eq-layout-v1-[0-9a-f]{16}$/);
  const reordered=Object.fromEntries(Object.entries(fixture.bounds).reverse());
  assert.equal(layoutVersion({...fixture,bounds:reordered,stat:{triangles:200}}),version);
  assert.equal(layoutVersion({...fixture,groundSurface:'wet',blocks:fixture.blocks.map(b=>({...b,surface:'metal'}))}),version);
  const floatNoise=structuredClone(fixture);
  floatNoise.spawnPoints[0].yaw+=Number.EPSILON;
  assert.equal(layoutVersion(floatNoise),version);
  for(const select of [w=>w.bounds,w=>w.blocks[0],w=>w.spawnPoints[0]]) {
    for(const key of Object.keys(select(fixture))) {
      const changed=structuredClone(fixture);
      select(changed)[key]+=.01;
      assert.notEqual(layoutVersion(changed),version,`version ignored ${key}`);
    }
  }
  for(const key of ['blocks','spawnPoints']) {
    assert.notEqual(layoutVersion({...fixture,[key]:fixture[key].toReversed()}),version);
    assert.notEqual(layoutVersion({...fixture,[key]:fixture[key].slice(1)}),version);
  }
  assert.throws(()=>layoutVersion({...fixture,bounds:{...fixture.bounds,minX:Infinity}}),/Non-finite/);
});

test('loadLanWorld rejects unknown map IDs instead of falling back',async()=>{
  for(const id of [undefined,'Harbor','../map.js','constructor']) {
    await assert.rejects(loadLanWorld(id),/Unknown LAN map/);
  }
});
