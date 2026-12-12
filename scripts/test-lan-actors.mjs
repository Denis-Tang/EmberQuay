import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Scene, Vector3 } from 'three';
import { createBotModelKit } from '../src/bot-model.js';
import { createLanActors } from '../src/lan-actors.js';
import { createSnapshotBuffer } from '../src/lan-interp.js';
import { advanceFootstep } from '../src/footsteps.js';
import { traceLanHitboxes } from '../src/lan-hitboxes.js';

const peer = (id, kind, appearance) => ({
  id, kind, appearance, connected: true, alive: true, deaths: 0,
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0,
});

test('LAN footsteps follow interpolated BOT and human travel, excluding self and discontinuities', t => {
  const steps = [], expected = [];
  const onStep = (p,speed) => steps.push([p.id,p.x,speed]);
  const kit = createBotModelKit(), remote = createLanActors(new Scene(), kit, onStep);
  t.after(() => kit.dispose());
  const buffer = createSnapshotBuffer({tickMs:100, delayMs:100});
  const peers = [peer('me','human',0), peer('bot','bot',0), peer('other','human',1)];
  for (let tick=0; tick<=10; tick++) {
    const players = peers.map(p => ({...p, grounded:true, x:tick*.45}));
    buffer.push({matchId:1,tick,players},tick*100);
  }
  let x = 0, travel = 0;
  for (let frame=0; frame<=40; frame++) {
    const {players} = buffer.sample(100+frame*25);
    const next = advanceFootstep(travel, players[1].x-x, .025, players[1]);
    x = players[1].x;
    travel = next.travel;
    if (next.speed) expected.push(['bot',x,next.speed],['other',x,next.speed]);
    remote.update(players,'me',.025);
  }
  assert.equal(steps.length, 6, 'three steps per moving remote');
  assert.deepEqual(steps, expected);
  const update = props => remote.update([{...peers[1],grounded:true,...props}],'me',.05);
  update({x:20});
  update({x:21.4});
  update({x:22,alive:false,deaths:1});
  update({x:24,deaths:1});
  update({x:24.5,deaths:1});
  update({x:26,deaths:1,grounded:false});
  update({x:28,deaths:1,crouch:1});
  assert.equal(steps.length, 6, 'no teleport, respawn, airborne or crouched steps');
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
