import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Scene,Texture} from 'three';
import {createMap as createHarbor} from '../src/map.js';
import {createMap as createCyber,testSites} from '../src/cyber-map.js';
import {loadLanWorld} from '../server/lan-world.mjs';
import {layoutVersion} from '../src/lan-world.js';
import {BODY_RADIUS,playerFits} from '../src/player-collision.js';

const layout = ({bounds,blocks,spawnPoints}) => ({bounds,blocks,spawnPoints});

for(const [id,createMap,wallDistance] of [['harbor',createHarbor,7.94],['cyber',createCyber,26.64]]) {
  test(`${id}: real map builder agrees with DOM-free LAN layout and wall collision`,async t=>{
    const globals=['window','document','OffscreenCanvas','Path2D'];
    for(const key of globals)assert.equal(globalThis[key],undefined,`test requires bare Node: ${key}`);
    const world=await loadLanWorld(id);
    for(const key of globals)assert.ok(!Object.hasOwn(globalThis,key),`loader added global ${key}`);

    const scene=new Scene();
    let textures=0;
    // Keep real geometry batching enabled, but don't rasterize canvas artwork.
    const graphical=createMap(scene,{paintTexture:(width,height)=>{
      assert.ok(width>0&&height>0);
      textures++;
      return new Texture({width,height});
    }});
    assert.ok(textures>0&&graphical.stat.triangles>0);
    assert.deepEqual(layout(world),layout(graphical));
    assert.equal(world.layoutVersion,layoutVersion(graphical));
    assert.ok(world.blocks.length>0&&world.spawnPoints.length>=4);
    assert.ok(world.spawnPoints.every(({x,z})=>!world.blocked(x,z,BODY_RADIUS)&&playerFits(world,x,0,z)));
    assert.ok(world.blocked(world.bounds.maxX,0));
    assert.ok(Object.isFrozen(world)&&Object.isFrozen(world.bounds)&&Object.isFrozen(world.blocks)&&Object.isFrozen(world.blocks[0]));
    assert.ok(Object.isFrozen(world.spawnPoints)&&Object.isFrozen(world.spawnPoints[0]));

    const {x,z}=world.spawnPoints[0],o={x,y:1.6,z},d={x:1,y:0,z:0};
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
