import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planSpace} from './plan-art-space.mjs';
const bounds={minX:-3,maxX:3,minZ:-1,maxZ:1},spawns=[{x:-1.75,z:.1}];
const box=(minX,maxX,bottom,top)=>({minX,maxX,minZ:-1,maxZ:1,bottom,top});
test('a floor cell on the far side of a sealed wall is not marked connected; a top candidate is not a verified approach',()=>{
  const r=planSpace({bounds,spawns,blocks:[box(-.07,.06,0,2)]});
  assert(r.routes.standing.spawnLinks[0]);assert(r.routes.standing.connected>0&&r.routes.standing.connected<r.counts.standingFits);
  assert(r.topCandidates.some(t=>t.y===2&&t.state==='approach-unverified'));
  assert(r.rows.every(row=>row.reduce((n,[len])=>n+len,0)===r.grid.nx));
});
test('a low ceiling separates standing regions but is traversable crouched',()=>{
  const r=planSpace({bounds,spawns,blocks:[box(-.15,.15,1.4,1.65)]});
  assert(r.counts.crouchOnlyFits>0);assert(r.routes.standing.connected<r.counts.standingFits);
  assert.equal(r.routes.crouched.connected,r.counts.standingFits+r.counts.crouchOnlyFits);
});
