// Offline material gate. Use the real map builders and painters, substituting
// only a local file loader and a Canvas implementation for the browser.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import * as T from 'three';
import {loadDistrict} from '../src/districts.js';
import {disposeMapScene} from '../src/match-scene.js';
import {applyAnisotropy, QUALITY_PRESETS} from '../src/render-budget.js';
import {gateMaps} from './gate-maps.mjs';
import {checkInlays, checkPaint, checkPixels, checkTexture, checkWall} from './map-art-checks.mjs';

// Compare the output with this checkout, never with a frozen list of files or hashes.
export function checkDist(source, output) {
  const files = readdirSync(source, {recursive: true}).filter(path => /\.(png|jpe?g|webp|avif)$/i.test(path));
  for (const path of files) {
    const original = readFileSync(join(source, path));
    assert.ok(original.equals(readFileSync(join(output, path))), `${path}: packaged image differs from source`);
  }
  return files.length;
}

function checkQuality(scene, textures) {
  for (const [preset, {anisotropy}] of Object.entries(QUALITY_PRESETS)) {
    assert.ok(anisotropy >= 4, `${preset}: anisotropy below 4`);
    for (const hardware of [2, 16]) {
      applyAnisotropy(scene, anisotropy, hardware);
      for (const [texture, label] of textures) {
        assert.equal(texture.anisotropy, Math.min(hardware, anisotropy), `${label}: ${preset} filtering`);
      }
    }
  }
}

function inspect(scene, sources, id) {
  const textures = new Map(), canvases = new Set();
  let walls = 0, tiles = 0;
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const {material: mat} = mesh;
    const ranges = mesh.userData.artAuditRanges ?? [];
    const wall = ranges.find(r => r.part === 'decal' || r.part === 'poster');
    const panels = ranges.filter(r => r.part === 'inlay');
    const sign = ranges.some(r => r.kind === 'sign' || r.part === 'backlit' ||
      r.part === 'framed-artwork' || r.primitive === 'painted-sign-face');
    const label = sources.get(mat.map) ?? (mesh.name || mat.name);
    if (id === 'arcade' || id === 'cyber') {
      assert.ok(!wall && !sign && !panels.length && !sources.has(mat.map),
        id+' must use architecture and physical fixtures, found a wall graphic or sign on '+label);
    }
    if (wall) {
      checkWall(mesh, wall.part);
      walls += ranges.length;
      textures.set(mat.map, label);
    } else if (sign || panels.length || sources.has(mat.map) || mat.map?.isCanvasTexture) {
      checkPaint(label, mat);
      textures.set(mat.map, label);
    }
    if (mat.map?.isCanvasTexture && !canvases.has(mat.map)) {
      const image = mat.map.image;
      checkPixels(label, image.getContext('2d').getImageData(0, 0, image.width, image.height));
      canvases.add(mat.map);
    }
    if (panels.length) tiles += checkInlays(mesh, panels);
    for (const sampler of mat.userData?.anisoTextures ?? []) {
      checkTexture(label, sampler);
      textures.set(sampler, label);
    }
  });
  checkQuality(scene, textures);
  return `${walls} wall graphics, ${canvases.size} canvases, ${tiles} painted tiles`;
}

async function run(maps) {
  // This is a dedicated CLI process. No system font dependency or GPU context.
  process.env.DISABLE_SYSTEM_FONTS_LOAD = '1';
  const {createCanvas, loadImage, Path2D} = await import('@napi-rs/canvas');
  globalThis.Path2D = Path2D;
  globalThis.location = {search: '?verify&art'};
  globalThis.document = {createElement(tag) {
    assert.equal(tag, 'canvas');
    return createCanvas(1, 1);
  }};
  const images = new Map();
  async function decode(url) {
    const local = new URL(url, 'https://game.invalid/');
    const path = resolve('public', '.' + decodeURIComponent(local.pathname));
    assert.ok(local.origin === 'https://game.invalid' && path.startsWith(resolve('public') + sep),
      `expected local texture: ${url}`);
    const bytes = readFileSync(path);
    const image = await loadImage(bytes).catch(error => {
      throw new Error(`${url}: image decode failed`, {cause: error});
    });
    const ctx = createCanvas(image.width, image.height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    checkPixels(url, ctx.getImageData(0, 0, image.width, image.height));
    return image;
  }
  for (const id of maps) {
    const sources = new Map(), scene = new T.Scene();
    T.TextureLoader.prototype.load = function(url, onLoad, onProgress, onError) {
      const texture = new T.Texture();
      sources.set(texture, url);
      if (!images.has(url)) images.set(url, decode(url));
      images.get(url).then(image => {
        texture.image = image;
        texture.needsUpdate = true;
        onLoad?.(texture);
      }, onError);
      return texture;
    };
    try {
      const {createMap} = await loadDistrict(id);
      const map = createMap(scene);
      await map.ready;
      for (const [texture, url] of sources) assert.ok(texture.image?.width > 0, `${url}: texture not ready`);
      console.log(`PASS ${id} — ${inspect(scene, sources, id)}`);
    } catch (error) {
      throw new Error(`Map material gate failed for ${id}: ${error.message}`, {cause: error});
    } finally {
      disposeMapScene(scene);
    }
  }
  console.log(`PASS ${images.size} distinct local images decoded`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {values} = parseArgs({options: {maps: {type: 'string'}, dist: {type: 'boolean'}}});
  if (values.dist) {
    assert.equal(values.maps, undefined, '--dist checks the complete build');
    console.log(`PASS ${checkDist('public', 'dist')} packaged images match this checkout`);
  } else {
    await run(gateMaps(values.maps));
  }
}
