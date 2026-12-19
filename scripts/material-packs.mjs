// Node-side discovery only. The browser sampler receives just the selected probe data.
import { readdirSync } from 'node:fs';

const entries = value => value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];

export async function discoverMaterialPacks(dir = new URL('../src/material-packs/', import.meta.url)) {
  let files;
  try {
    files = readdirSync(dir);
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }
  const packs = new Map();
  for (const file of files.sort()) {
    if (!file.endsWith('.js')) continue;
    const id = file.slice(0, -3);
    const {profiles, probes, procedural = false} = await import(new URL(encodeURIComponent(file), dir).href);
    if (typeof procedural !== 'boolean') throw Error(`${file}: procedural must be a boolean`);
    const materials = entries(profiles), cameras = entries(probes);
    if (!materials.length || materials.some(([key, profile]) => !key || !profile ||
        ![profile.span, profile.relief, profile.contrast].every(Number.isFinite) || profile.span <= 0))
      throw Error(`${file}: export nonempty profiles with numeric span (> 0), relief and contrast`);
    if (!cameras.length || cameras.some(([view, cam]) => !view || !cam ||
        ![cam.x, cam.y, cam.z, cam.yaw].every(Number.isFinite) ||
        (cam.pitch !== undefined && !Number.isFinite(cam.pitch))))
      throw Error(`${file}: export nonempty probes with numeric x, y, z, yaw and optional pitch`);
    packs.set(id, {profiles, probes, procedural});
  }
  return packs;
}

export function isMaterialRequest(map, pack, url, type, appOrigin) {
  const {pathname, protocol, origin, search} = new URL(url);
  if (pathname.startsWith(`/art/${map}/pbr/`)) return true;
  // Procedural packs may use generated textures, but cannot fetch image assets.
  // The host page's own favicon is not a scene asset.
  return pack.procedural === true && protocol !== 'data:' && protocol !== 'blob:' &&
    !(origin === appOrigin && pathname === '/icon.svg' && !search) &&
    (type === 'image' || /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp|ktx2?|dds)$/i.test(pathname));
}

export function checkMaterialCapture(map, quality, pack, active, requests) {
  const prefix = `/art/${map}/pbr/`;
  const ultra = quality === 'ultra';
  const expected = ultra && pack.procedural !== true ? Object.keys(pack.profiles).flatMap(key =>
    ['tone', 'surface'].map(part => `${prefix}${encodeURIComponent(key)}-${part}.webp`)).sort() : [];
  const actual = [...requests].sort();
  if (active !== ultra || expected.length !== actual.length || expected.some((path, i) => path !== actual[i]))
    throw Error(`${map}/${quality}: unexpected scanned materials state (${active}); ` +
      `requested [${actual.join(', ')}], expected [${expected.join(', ')}]`);
}
