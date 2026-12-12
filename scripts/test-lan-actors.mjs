import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Scene, Vector3 } from 'three';
import { createBotModelKit } from '../src/bot-model.js';
import { createLanActors } from '../src/lan-actors.js';
import { traceLanHitboxes } from '../src/lan-hitboxes.js';

const peer = (id, kind, appearance) => ({
  id, kind, appearance, connected: true, alive: true, deaths: 0,
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0,
});

test('LAN warmup hides real models, then reuses them for entry, late joins and seat turnover', t => {
  const scene = new Scene(), kit = createBotModelKit(), remote = createLanActors(scene, kit);
  t.after(() => kit.dispose());
  const create = t.mock.method(kit, 'create');
  const self = peer('me', 'human', 1), bot = peer('bot', 'bot', 0), human = peer('a', 'human', 0);
  const waiting = { ...peer('b', 'human', 2), staged: true };
  const peers = [self, bot, human, waiting];
  const pool = remote.prime(peers, self.id);
  const warmed = new Set(pool.children);
  assert.equal(pool.parent, scene);
  assert.equal(warmed.size, 4, 'one BOT and all three other human seats');
  assert.ok([...warmed].every(root => !root.visible && root.getObjectByProperty('isSkinnedMesh', true)));
  assert.deepEqual(remote.actors, []);
  assert.equal(remote.muzzle(bot.id, new Vector3()), undefined);
  const ray = new Raycaster(new Vector3(0, 1, 2), new Vector3(0, 0, -1));
  scene.updateMatrixWorld(true);
  assert.equal(ray.intersectObject(scene).length, 0);
  const trace = () => traceLanHitboxes(remote.actors, self.id, ray.ray.origin, ray.ray.direction, 5);
  assert.equal(trace(), null);
  pool.removeFromParent();

  // kit.create always builds a fresh root. Identity proves the actual warmed buffers are reused.
  function update(snapshot, ids) {
    remote.update(snapshot, self.id, 1/60);
    assert.equal(create.mock.callCount(), warmed.size);
    assert.deepEqual(remote.actors.map(a => a.id), ids);
    assert.equal(scene.children.length, ids.length);
    for (const { model: { root } } of remote.actors) {
      assert.ok(warmed.has(root) && root.visible && root.parent === scene);
    }
  }
  update(peers, ['bot', 'a']);
  assert.equal(trace().victim.id, bot.id);
  scene.updateMatrixWorld(true);
  assert.ok(ray.intersectObject(scene).length > 0);
  const first = remote.actors[1].model;
  const late = peer('c', 'human', 3);
  update([bot, human, { ...waiting, staged: false }, late], ['bot', 'a', 'b', 'c']);
  update([{ ...human, id: 'replacement' }, { ...bot, connected: false }, waiting], ['replacement']);
  assert.equal(remote.actors[0].model, first);
  assert.equal(remote.muzzle(human.id, new Vector3()), undefined);
  update([], []);
  assert.equal(trace(), null);
  update(peers, ['bot', 'a']);
  assert.equal(remote.actors[1].model, first);
});
