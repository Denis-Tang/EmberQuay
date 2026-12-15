import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import * as T from 'three';
import {applyAnisotropy} from '../src/render-budget.js';
import {wallArt} from '../src/wall-art.js';
import {checkDist} from './gate-map-art.mjs';
import {checkPaint, checkPixels, checkWall, checkWindows} from './map-art-checks.mjs';

function mustReject(check, object, changes) {
  for (const [key, bad] of Object.entries(changes)) {
    const original = object[key];
    object[key] = bad;
    try {
      assert.throws(check, new RegExp(key), `missed regression in ${key}`);
    } finally {
      object[key] = original;
    }
  }
}

// Exercise all three real material paths, including the optional backlit poster
// even when current districts only use standard posters and decals.
for (const variant of ['decal', 'poster', 'backlit']) {
  test(`${variant}: a single broken depth or filtering setting fails the wall gate`, async () => {
    const world = new T.Group();
    const art = wallArt({world, paintTexture: () => new T.Texture()});
    const backlit = variant === 'backlit', decal = variant === 'decal';
    const part = decal ? 'decal' : 'poster';
    art[part]('/example', 0, 1, 0, 0, 2, 1, {backlit});
    await art.flush().ready;
    const [mesh] = world.children, material = mesh.material;
    const check = () => checkWall(mesh, part, {defaults: true});
    check();
    mustReject(check, material, {
      polygonOffset: false, polygonOffsetFactor: 0, polygonOffsetUnits: 0,
      depthTest: false, depthWrite: decal, transparent: !decal, alphaTest: decal ? 0 : .01,
      opacity: 0, colorWrite: false, visible: false,
    });
    if (decal) mustReject(check, mesh, {renderOrder: 0});
    mustReject(check, material.map, {
      minFilter: T.LinearFilter, magFilter: T.NearestFilter, generateMipmaps: false,
      wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: 8, colorSpace: T.NoColorSpace,
    });
    check();
    if (decal) {
      material.alphaTest = .05;
      checkWall(mesh, part);
      mustReject(() => checkWall(mesh, part), material, {alphaTest: 0});
    }
  });
}

test('quality changes refresh shared and custom samplers once, respecting the GPU limit', () => {
  const shared = new T.Texture(), extra = new T.Texture();
  const material = new T.MeshStandardMaterial({map: shared, emissiveMap: shared});
  material.userData.anisoTextures = [extra];
  const scene = new T.Scene();
  scene.add(new T.Mesh(undefined, [material, material]), new T.Mesh(undefined, material));
  applyAnisotropy(scene, 16, 8);
  applyAnisotropy(scene, 16, 8);
  assert.deepEqual([shared.anisotropy, extra.anisotropy, shared.version, extra.version], [8, 8, 1, 1]);
  applyAnisotropy(scene, 4, 16);
  assert.deepEqual([shared.anisotropy, extra.anisotropy, shared.version, extra.version], [4, 4, 2, 2]);
});

test('allow creative tint and translucent artwork, catch switched-off paint and empty pixels', () => {
  const material = new T.MeshStandardMaterial({map: new T.Texture(), color: 0x006066, opacity: .45});
  material.map.colorSpace = T.SRGBColorSpace;
  material.map.anisotropy = 8;
  checkPaint('shop', material);
  material.color.setHex(0);
  assert.throws(() => checkPaint('shop', material), /black/);
  material.emissive.setHex(0x77ccaa);
  material.emissiveMap = material.map;
  checkPaint('shop', material);
  const pixels = (...values) => checkPixels('shop', {data: new Uint8ClampedArray(values)});
  assert.throws(() => pixels(200, 230, 80, 0), /transparent/);
  assert.throws(() => pixels(0, 0, 0, 255), /black/);
  pixels(0, 0, 0, 0, 50, 18, 40, 150);
});

test('shops can share motifs and change count without losing every distinguishing feature', () => {
  const windows = new Map([['a', [10, 20, 30]], ['b', [10, 20, 30]]]);
  checkWindows(windows);
  windows.set('c', [90, 20, 30]);
  checkWindows(windows);
  windows.set('c', [11, 20, 30]);
  assert.throws(() => checkWindows(windows), /same artwork/);
});

test('the build accepts new artwork but rejects omissions and damaged copies', t => {
  const root = mkdtempSync(join(tmpdir(), 'eq-art-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const src = join(root, 'public'), dist = join(root, 'dist');
  mkdirSync(src);
  mkdirSync(dist);
  for (const revision of ['first', 'redrawn']) {
    for (const dir of [src, dist]) writeFileSync(join(dir, 'new.jpg'), revision);
    assert.equal(checkDist(src, dist), 1);
  }
  writeFileSync(join(dist, 'new.jpg'), 'wrong');
  assert.throws(() => checkDist(src, dist), /new.jpg.*differs/);
  unlinkSync(join(dist, 'new.jpg'));
  assert.throws(() => checkDist(src, dist), /ENOENT.*new.jpg/);
});
