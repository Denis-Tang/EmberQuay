import { checkMode } from './contract.js';

const LOADERS = {
  deathmatch: () => import('./deathmatch.js'),
  expedition: () => import('./expedition.js'),
};

export const MODE_IDS = Object.freeze(Object.keys(LOADERS));
export const DEFAULT_MODE_ID = MODE_IDS[0];

export function hasMode(id) {
  return typeof id === 'string' && Object.hasOwn(LOADERS, id);
}

export async function loadMode(id) {
  if (!hasMode(id)) {
    throw new Error(`Unknown mode "${String(id)}"`);
  }
  const mod = await LOADERS[id]();
  const mode = mod?.default ?? mod;
  checkMode(mode);
  if (mode.id !== id) {
    throw new Error(`Mode id mismatch: expected "${id}", got "${mode.id}"`);
  }
  return mode;
}
