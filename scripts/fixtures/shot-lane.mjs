import assert from 'node:assert/strict';
import { eyeHeight, playerFits } from '../../src/player-collision.js';

// Use the same exposed lane for Node and the live audio gate. Move a distant
// bot so rivals already within a second's walk of the 18-unit window keep moving.
export function audioSite(id, world, actors) {
  const {x,z,exposed} = shotLane(id, world);
  const index = actors.findIndex(a => Math.hypot(a.x-x,a.z-z) > 18 + 5.35);
  return [x,z,Math.PI/2,exposed,z,Math.max(0,index)];
}

// Keep the recorded westward lanes for replay and nearby AI. New lanes use
// the same 6.4-unit torso distance, with a second target behind a real wall.
export function shotLane(id, world) {
  if (id === 'cyber') return { x: 1.50, z: 10.15, exposed: -4.90, covered: -17.20 };
  if (id === 'harbor') return { x: -1.75, z: 25.05, exposed: -8.05, covered: -20.10 };
  const y = eyeHeight(), slope = Math.tan(-.065);
  // Stand one unit ahead of the spawn (it may already hold a bot). Keep the
  // cone off grazing edges by allowing a body radius on either side.
  for (const spawn of world.spawnPoints) for (const offset of [0, -.5, .5]) {
    const x = spawn.x - 1, z = spawn.z + offset;
    const fits = px => playerFits(world, px, 0, z) && !world.blocked(px, z, .32);
    const exposed = x - 6.4;
    if (!fits(x) || !fits(exposed)) continue;
    const wall = world.impact({ x, y, z }, { x: -1, y: slope, z: 0 });
    // With dx = -1 the ray parameter is horizontal travel. Reject floor hits.
    if (!wall || wall.normal.x !== 1 || wall.distance <= 6.4 ||
        world.impact({ x, y, z }, { x: -1, y: 0, z: 0 }, 6.4)) continue;
    if (![-.32, .32].every(dz => world.blocked(x - wall.distance - .01, z + dz, 0))) continue;
    for (let covered = x - wall.distance - 1; covered > world.bounds.minX; covered -= .5) {
      if (fits(covered)) return { x, z, exposed, covered };
    }
  }
  assert.fail(`${id}: no legal spawn with both exposed and covered targets`);
}
