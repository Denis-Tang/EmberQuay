import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { disposeMapScene } from '../src/match-scene.js';
import { createBotPool, createBots } from '../src/bots.js';
import { collisionWorld } from '../src/world-kit.js';

test('a new map borrows the same rigs with fresh actors and spawn points', () => {
  const pool = createBotPool(1);
  const bounds = { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
  const spawn = (scene, x) => createBots({ scene, pool,
    map: { bounds, spawnPoints: [{ x, z: 0 }], ...collisionWorld([], bounds) } });
  const scene = new T.Scene();
  const first = spawn(scene, -6);
  first.actors[0].kills++;
  first.dispose();
  assert.equal(pool.group.parent, null);
  disposeMapScene(scene);
  const next = spawn(new T.Scene(), 6);
  assert.notEqual(first.actors[0], next.actors[0]);
  assert.equal(first.actors[0].model, next.actors[0].model);
  assert.deepEqual([first.actors[0].x, next.actors[0].x, next.actors[0].kills], [-6, 6, 0]);
  next.dispose();
  pool.dispose();
});

test('map teardown releases shared geometry, uniforms, custom maps and shadows exactly once', () => {
  const scene = new T.Scene(), geo = new T.BoxGeometry(), texture = new T.Texture();
  const noise = new T.Texture(), extra = new T.Texture();
  scene.background = scene.environment = texture;
  const material = new T.MeshBasicMaterial({ map: texture });
  material.userData.anisoTextures = [extra, texture];
  const shader = new T.ShaderMaterial({ uniforms: { cloud: { value: noise } } });
  const instances = new T.InstancedMesh(geo, material, 2);
  const sun = new T.DirectionalLight();
  sun.shadow.map = new T.WebGLRenderTarget(1, 1);
  scene.add(new T.Mesh(geo, [material, shader]), instances, sun);
  const resources = [geo, texture, noise, extra, material, shader, instances, sun.shadow.map];
  const counts = resources.map(() => 0);
  resources.forEach((item, i) => item.addEventListener('dispose', () => counts[i]++));
  disposeMapScene(scene);
  assert.deepEqual(counts, resources.map(() => 1));
  assert.equal(scene.children.length, 0);
  assert.equal(scene.background, null);
  assert.equal(scene.environment, null);
});
