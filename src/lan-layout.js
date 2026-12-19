import { Scene } from 'three';
import { layoutVersion } from './lan-world.js';
import { collisionWorld } from './world-kit.js';
import { isDistrict, loadDistrict } from './districts.js';

const layouts = new Map();

async function buildLayout(id) {
  const { createMap } = await loadDistrict(id);
  // Use the real builder without any canvas painting or world geometry batching.
  const map = createMap(new Scene(), { paintTexture: () => null, batchGeometry: false });
  const bounds = Object.freeze({ ...map.bounds });
  const blocks = Object.freeze(map.blocks.map(Object.freeze));
  const spawnPoints = Object.freeze(map.spawnPoints.map(spawn => Object.freeze({ ...spawn })));
  const world = { bounds, blocks, spawnPoints, groundSurface: map.groundSurface, ...collisionWorld(blocks, bounds) };
  return Object.freeze({ ...world, layoutVersion: layoutVersion(world) });
}

export function loadLanLayout(id) {
  if (!isDistrict(id)) return Promise.reject(new RangeError(`Unknown LAN map: ${String(id)}`));
  if (!layouts.has(id)) layouts.set(id, buildLayout(id));
  return layouts.get(id);
}
