import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, Raycaster, Scene, Vector3 } from 'three';
import { createBotModelKit } from '../src/bot-model.js';
import { point, pivot } from '../src/characters/tailoring.js';
import { createLanActors } from '../src/lan-actors.js';
import { createSnapshotBuffer } from '../src/lan-interp.js';
import { advanceFootstep, createLanFootsteps } from '../src/footsteps.js';
import { traceLanHitboxes } from '../src/lan-hitboxes.js';

const peer = (id, kind, appearance) => ({
  id, kind, appearance, connected: true, alive: true, deaths: 0,
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0,
});

test('LAN footsteps follow interpolated BOT and human travel without meshes, excluding self and discontinuities', () => {
  const steps = [], expected = [];
  const onStep = (p,speed) => steps.push([p.id,p.x,speed]);
  const remote = createLanFootsteps(onStep);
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

test('land once after a real fall, never after a lifecycle cut or on a crouched peer', () => {
  const events=[];
  const feet=createLanFootsteps((p,speed,contact)=>events.push([p.id,contact]));
  const update=props=>feet.update([{...peer('guest','human',0),grounded:true,...props}],'me',1/60);
  const falling={grounded:false,vy:-4,y:.09};
  update(falling); update({}); update({});
  assert.deepEqual(events,[['guest','land']]);
  for(const interruption of [{staged:true},{connected:false},{alive:false}]) {
    update(falling); update(interruption); update({});
  }
  update(falling); update({crouch:1});
  update(falling); feet.reset(); update({});
  update(falling); update({deaths:1});
  assert.equal(events.length,1);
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
  assert.equal(warmed.size, 13, 'one BOT and all three archetypes per human dye');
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

test('LAN pistol uses a single compact prop with its own muzzle, hand pose and recoil', t => {
  const kit = createBotModelKit(), remote = createLanActors(new Scene(), kit);
  t.after(() => kit.dispose());
  const player = { ...peer('other', 'human', 0), grounded: true, weapon: 'rifle' };
  const dt = 1/60, update = (weapon, shots = [], elapsed = dt) =>
    remote.update([{...player, weapon}], 'me', elapsed, shots);
  const world = o => o.getWorldPosition(new Vector3());
  const active = root => {
    const meshes = [];
    root.traverseVisible(o => { if (o.isMesh) meshes.push(o); });
    return meshes;
  };

  update('rifle');
  const {model} = remote.actors[0], {root, visualMuzzle} = model;
  const carbine = visualMuzzle.parent, rifleMuzzle = world(visualMuzzle);
  const forearm = point(...pivot.elbow).distanceTo(point(...pivot.wrist));
  const handSpan = () => ['left', 'right'].map(side => root.getObjectByName(`${side} elbow`)
    .localToWorld(new Vector3(0, -forearm, 0))).reduce((a,b) => a.distanceTo(b));
  const rifleDraws = active(root).length, rifleSpan = handSpan();
  const rifleIndices = active(carbine)[0].geometry.index.count;
  update('pistol');
  const pistol = visualMuzzle.parent, pistolMuzzle = world(visualMuzzle);
  assert.notEqual(pistol, carbine);
  assert.ok(!carbine.visible && pistol.visible);
  assert.equal(active(pistol).length, 1, 'gloves and sidearm have one shared draw');
  assert.equal(active(root).length, rifleDraws);
  assert.ok(handSpan() < rifleSpan * .55, 'both wrists converge on the sidearm grip');
  const prop = active(pistol)[0];
  assert.ok(prop.geometry.index.count < rifleIndices, 'sidearm is lighter than the carbine it replaces');
  t.diagnostic(`weapon batch: ${prop.geometry.index.count/3} pistol vs ${rifleIndices/3} carbine triangles`);
  prop.geometry.computeBoundingBox();
  assert.ok(Math.abs(visualMuzzle.position.z - prop.geometry.boundingBox.max.z) < .01,
    'flash origin is at the front of the posed compact prop');
  assert.ok(Math.hypot(pistolMuzzle.x-rifleMuzzle.x, pistolMuzzle.z-rifleMuzzle.z) > .15);
  assert.ok(remote.muzzle(player.id, new Vector3()).distanceTo(pistolMuzzle) < 1e-8);

  // Discrete shot events can straddle a weapon switch in interpolated snapshots.
  const fire = {shooter: player.id, weapon: 'pistol'};
  update('rifle', [fire]);
  assert.ok(!carbine.visible && pistol.visible);
  const kick = world(visualMuzzle);
  assert.ok(kick.y > pistolMuzzle.y + .015, 'pistol muzzle kicks up on discharge');
  assert.ok(remote.muzzle(player.id, new Vector3()).distanceTo(kick) < 1e-8);
  assert.ok(visualMuzzle.children.every(mesh => mesh.visible));
  assert.equal(active(root).length, rifleDraws + visualMuzzle.children.length);
  update('pistol', [], .16);
  assert.ok(world(visualMuzzle).distanceTo(pistolMuzzle) < .012, 'returns to ready pose');
  assert.ok(visualMuzzle.children.every(mesh => !mesh.visible));
  update('knife', [{shooter: player.id, weapon: 'knife'}]);
  assert.ok(!carbine.visible && !pistol.visible);
  assert.equal(remote.muzzle(player.id, new Vector3()), undefined);
  update('rifle');
  assert.equal(visualMuzzle.parent, carbine);
  assert.ok(carbine.visible && !pistol.visible);
  assert.ok(visualMuzzle.children.every(mesh => !mesh.visible));
});

test('LAN models use the selected archetype, keep the seat dye and reuse warmed variants', t => {
  const scene = new Scene(), kit = createBotModelKit(), remote = createLanActors(scene, kit);
  t.after(() => kit.dispose());
  const cloth = root => root.getObjectByProperty('isSkinnedMesh', true).geometry.getAttribute('color');
  const undyed = cloth(kit.create(0,{remote:true,archetype:'luminous'}).root);
  const create = t.mock.method(kit, 'create');
  const self = peer('me','human',1), a = peer('a','human',0), b = peer('b','human',0);
  const pool = remote.prime([self,a,b],self.id);
  const warmed = new Set(pool.children);
  assert.equal(warmed.size,15,'two same-dye seats reserve two of each variant');
  pool.removeFromParent();
  const update = (peers, archetypes) => {
    remote.update(peers,self.id,1/60);
    const models = remote.actors.map(actor => actor.model);
    assert.deepEqual(models.map(model => model.archetype),archetypes);
    assert.equal(create.mock.callCount(),warmed.size);
    assert.ok(models.every(model => warmed.has(model.root)));
    return models;
  };
  const [legacy] = update([a],['tactical']);
  const [explicit] = update([{...a,handStyle:'tactical'}],['tactical']);
  assert.equal(explicit,legacy,'legacy and identical explicit archetypes use the same model');
  const picked = [a,b].map(p => ({...p,handStyle:'luminous',weapon:'pistol'}));
  const [first,second] = update(picked,['luminous','luminous']);
  assert.notEqual(first.root,second.root);
  assert.equal(first.visualMuzzle.parent.geometry,second.visualMuzzle.parent.geometry,
    'sidearms for matching archetype palettes share geometry');
  const dye = new Vector3(...new Color(0x3c8aa8).toArray());
  const weights = new Vector3(.2126,.7152,.0722);
  const base = new Vector3(undyed.getX(0),undyed.getY(0),undyed.getZ(0));
  const colors = cloth(first.root);
  const expected = base.clone().multiplyScalar(.2).addScaledVector(dye,.8*base.dot(weights)/dye.dot(weights));
  assert.ok(new Vector3(colors.getX(0),colors.getY(0),colors.getZ(0)).distanceTo(expected)<1e-6);
  const [otherDye] = update([{...picked[0],appearance:1}],['luminous']);
  assert.notDeepEqual(cloth(otherDye.root).array,colors.array);
  update([{...a,handStyle:'shadow'}],['shadow']);
  assert.equal(update([{...a,handStyle:'unknown'}],['tactical'])[0],legacy);
  remote.detach();
  const next = new Scene();
  assert.equal(remote.prime([self,a,b],self.id,next),pool);
  pool.removeFromParent();
  update(picked,['luminous','luminous']);
  remote.detach();
  remote.attach(next);
  update(picked,['luminous','luminous']);
  assert.ok(remote.actors.every(actor => actor.model.root.parent === next));
});

test('createLanActors.dispose() frees privately owned kit while preserving externally supplied kit', () => {
  const scene = new Scene();
  const extKit = createBotModelKit();
  let extDisposed = 0;
  const origExtDispose = extKit.dispose;
  extKit.dispose = () => { extDisposed++; origExtDispose(); };
  const borrowed = createLanActors(scene, extKit);
  borrowed.update([peer('a', 'bot', 0)], 'me', 1 / 60);
  borrowed.dispose();
  assert.equal(extDisposed, 0, 'dispose() must not dispose a caller-owned kit');
  assert.equal(borrowed.actors.length, 0);
  extKit.dispose();

  // Privately owned kit path (used by createGuestCameras) clears scene & disposes cleanly.
  const owned = createLanActors(scene);
  owned.update([peer('h', 'human', 0)], null, 1 / 60);
  assert.equal(owned.actors.length, 1);
  const root = owned.actors[0].model.root;
  assert.equal(root.parent, scene);
  owned.dispose();
  assert.equal(owned.actors.length, 0);
  assert.equal(root.parent, null);
});
