import { checkMode } from './contract.js';

const LOADERS = {
  deathmatch: () => import('./deathmatch.js'),
  expedition: () => import('./expedition.js'),
  infection: () => import('./infection.js'),
  arsenal: () => import('./arsenal.js'),
};

export const MODE_IDS = Object.freeze(Object.keys(LOADERS));
export const DEFAULT_MODE_ID = MODE_IDS[0];

const cache = new Map();
const pending = new Map();

export function hasMode(id) {
  return typeof id === 'string' && Object.hasOwn(LOADERS, id);
}

export function getLoadedMode(id) {
  return hasMode(id) ? (cache.get(id) ?? null) : null;
}

export async function loadMode(id) {
  if (!hasMode(id)) {
    throw new Error(`Unknown mode "${String(id)}"`);
  }
  if (cache.has(id)) return cache.get(id);
  if (pending.has(id)) return pending.get(id);
  const task = Promise.resolve()
    .then(() => LOADERS[id]())
    .then((mod) => {
      const mode = mod?.default ?? mod;
      checkMode(mode);
      if (mode.id !== id) {
        throw new Error(`Mode id mismatch: expected "${id}", got "${mode.id}"`);
      }
      cache.set(id, mode);
      return mode;
    })
    .finally(() => {
      pending.delete(id);
    });
  pending.set(id, task);
  return task;
}

export function preloadModes() {
  return Promise.all(MODE_IDS.map((id) => loadMode(id).catch(() => null)));
}
