import * as T from 'three';
import { artCatalogFor } from './art-catalog.js';
import { paintMapTexture } from './map-texture.js';

// Shared wall-mounted graphic poster and transparent spray-paint / mural decal
// system. Batches repeated placements of the same artwork into one draw call,
// adds zero collision blocks, and skips network loads during headless builds.
export function wallArt(k, prefix = 'Wall Art') {
  const art = artCatalogFor(k.world);
  const buckets = new Map();
  const pending = [];

  function bucketFor(kind, url, opts) {
    const key = `${kind}|${url}|${opts.backlit ? 1 : 0}|${opts.emissive ?? 0}`;
    let b = buckets.get(key);
    if (!b) {
      b = { kind, url, opts, p: [], n: [], uv: [], idx: [], ranges: [] };
      buckets.set(key, b);
    }
    return b;
  }

  function addQuad(kind, url, x, y, z, yaw, w, h, opts = {}) {
    const b = bucketFor(kind, url, opts);
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    // Outward normal is (sn, 0, cs); local +u axis is (cs, 0, -sn).
    const start = b.p.length / 3, first = b.idx.length;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const lu = (u - 0.5) * w, lv = (v - 0.5) * h;
      b.p.push(x + lu * cs, y + lv, z - lu * sn);
      b.n.push(sn, 0, cs);
      b.uv.push(u, v);
    }
    b.idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
    if (art) {
      const matName = `${prefix} / ${kind} (${url})`;
      b.ranges.push(art.record('geometry', {
        part: kind,
        designKey: url,
        first,
        count: 6,
        firstVertex: start,
        vertexCount: 4,
        material: matName,
        materialSlot: 0,
      }));
    }
  }

  function loadTexture(url) {
    let texture;
    if (k.paintTexture === paintMapTexture) {
      pending.push(new Promise((resolve, reject) => {
        texture = new T.TextureLoader().load(url, resolve, undefined, reject);
      }));
    } else {
      texture = k.paintTexture(512, 512);
    }
    if (texture) {
      texture.colorSpace = T.SRGBColorSpace;
      texture.minFilter = T.LinearMipmapLinearFilter;
      texture.magFilter = T.LinearFilter;
      texture.generateMipmaps = true;
      texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping;
      texture.anisotropy = 16;
    }
    return texture;
  }

  return {
    decal(url, x, y, z, yaw, w, h, opts = {}) {
      addQuad('decal', url, x, y, z, yaw, w, h, opts);
    },
    poster(url, x, y, z, yaw, w, h, opts = {}) {
      addQuad('poster', url, x, y, z, yaw, w, h, opts);
    },
    flush() {
      let batches = 0, triangles = 0;
      for (const b of buckets.values()) {
        if (!b.idx.length) continue;
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
        g.setIndex(b.idx);
        const map = loadTexture(b.url);
        const matName = `${prefix} / ${b.kind} (${b.url})`;
        let mat;
        if (b.kind === 'decal') {
          const em = b.opts.emissive ?? 0;
          mat = new T.MeshStandardMaterial({
            map,
            transparent: true,
            opacity: b.opts.opacity ?? 0.96,
            alphaTest: b.opts.alphaTest ?? 0.01,
            roughness: b.opts.roughness ?? 0.90,
            metalness: 0.02,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -4,
            ...(em > 0 ? { emissiveMap: map, emissive: new T.Color(0xffffff), emissiveIntensity: em } : {}),
          });
        } else if (b.opts.backlit) {
          mat = new T.MeshBasicMaterial({
            map,
            toneMapped: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -2,
          });
        } else {
          mat = new T.MeshStandardMaterial({
            map,
            roughness: b.opts.roughness ?? 0.72,
            metalness: b.opts.metalness ?? 0.06,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -2,
          });
        }
        mat.name = matName;
        const mesh = new T.Mesh(g, mat);
        mesh.name = matName;
        mesh.castShadow = false;
        mesh.receiveShadow = !b.opts.backlit;
        if (b.kind === 'decal') mesh.renderOrder = 1;
        if (art) mesh.userData.artAuditRanges = b.ranges;
        k.world.add(mesh);
        batches += 1;
        triangles += b.idx.length / 3;
      }
      return { batches, triangles, ready: Promise.all(pending) };
    },
  };
}
