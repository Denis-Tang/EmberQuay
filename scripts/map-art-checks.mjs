// Material contracts only. No map IDs, asset manifest, artwork counts or geometry snapshots.
import assert from 'node:assert/strict';
import * as T from 'three';

function expectFields(label, object, fields) {
  for (const [key, expected] of Object.entries(fields)) {
    assert.equal(object?.[key], expected, `${label}: ${key} = ${object?.[key]}, expected ${expected}`);
  }
}

export function checkTexture(label, texture) {
  expectFields(label, texture, {
    isTexture: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter,
  });
  assert.ok(Number.isFinite(texture.anisotropy) && texture.anisotropy >= 4,
    `${label}: anisotropy = ${texture.anisotropy}, expected at least 4 before the hardware cap`);
}

export function checkPaint(label, material) {
  expectFields(label, material, {visible: true, colorWrite: true});
  assert.ok(material.opacity > 0, `${label}: opacity = ${material.opacity}`);
  // A black tint can hide even a valid painting. Allow saturated tints and
  // backlighting when the painted map still contributes to the output.
  const lit = color => color && Math.max(color.r, color.g, color.b) > .005;
  assert.ok(lit(material.color) || (material.emissiveMap === material.map &&
    material.emissiveIntensity > 0 && lit(material.emissive)), `${label}: black diffuse and emissive paint`);
  expectFields(label, material.map, {colorSpace: T.SRGBColorSpace});
  checkTexture(label, material.map);
}

export function checkWall(mesh, part, {defaults = false} = {}) {
  const {material: mat, name} = mesh;
  const decal = part === 'decal';
  assert.ok(decal || part === 'poster', `${name}: unknown wall part ${part}`);
  checkPaint(name, mat);
  expectFields(name, mat.map, {anisotropy: 16, wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping});
  expectFields(name, mat, {
    polygonOffset: true, polygonOffsetFactor: decal ? -2 : -1, polygonOffsetUnits: decal ? -4 : -2,
    depthTest: true, depthWrite: !decal, transparent: decal,
  });
  if (defaults || !decal) expectFields(name, mat, {alphaTest: decal ? .01 : 0});
  if (decal) {
    // Artists can opt into a stronger alpha cutoff on an individual cutout.
    assert.ok(mat.alphaTest >= .01 && mat.alphaTest < mat.opacity, `${name}: unsafe alphaTest = ${mat.alphaTest}`);
    expectFields(name, mesh, {renderOrder: 1});
  }
}

// Ignore fully transparent pixels in cutouts. Keep dark palettes and single-color
// artwork legal. Only reject absent paint or an essentially black surface.
export function checkPixels(label, {data}) {
  let visible = 0, light = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i+3];
    visible += alpha;
    light += alpha * Math.max(data[i], data[i+1], data[i+2]);
  }
  assert.ok(visible > 0, `${label}: empty or transparent paint`);
  assert.ok(light / visible > 4, `${label}: black paint`);
}

// Derive the crop from the actual assigned UVs, including mirrored panels.
function crop({firstVertex, vertexCount, designKey}, uv, {width, height}) {
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let i = firstVertex; i < firstVertex + vertexCount; i++) {
    const x = Math.round(uv.getX(i) * width), y = Math.round((1 - uv.getY(i)) * height);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  assert.ok(x0 >= 0 && y0 >= 0 && x1 <= width && y1 <= height && x1 > x0 && y1 > y0,
    `${designKey}: invalid atlas UVs`);
  return [x0, y0, x1-x0, y1-y0];
}

// A small common resolution makes different tile sizes comparable. Allow
// repeated shops and shared motifs. Only flag an entire row of identical windows.
export function checkWindows(windows) {
  if (windows.size < 3) return;
  const [reference, ...others] = windows.values();
  const difference = pixels => pixels.reduce((sum, value, i) => sum + Math.abs(value - reference[i]), 0) / pixels.length;
  assert.ok(others.some(pixels => difference(pixels) > 3), 'all shop windows have the same artwork');
}

export function checkInlays(mesh, panels) {
  const image = mesh.material.map.image, ctx = image.getContext('2d');
  const thumb = document.createElement('canvas');
  thumb.width = 32; thumb.height = 16;
  const small = thumb.getContext('2d'), tiles = new Set(), windows = new Map();
  for (const panel of panels) {
    const {designKey, group} = panel;
    const box = crop(panel, mesh.geometry.attributes.uv, image);
    const key = box.join(',');
    if (!tiles.has(key)) {
      checkPixels(designKey, ctx.getImageData(...box));
      tiles.add(key);
    }
    if (group.startsWith('stand-') && !String(designKey).startsWith('board-')) {
      small.clearRect(0, 0, thumb.width, thumb.height);
      small.drawImage(image, ...box, 0, 0, thumb.width, thumb.height);
      windows.set(group, small.getImageData(0, 0, thumb.width, thumb.height).data);
    }
  }
  checkWindows(windows);
  return tiles.size;
}
