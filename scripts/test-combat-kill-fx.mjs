import assert from 'node:assert/strict';
import test from 'node:test';
import {Scene, Vector3} from 'three';
import {createBots} from '../src/bots.js';
import {createEffects} from '../src/effects.js';
import {createBotModelKit} from '../src/bot-model.js';
import {createLanActors} from '../src/lan-actors.js';
import {BUTTONS, LAN_INPUT_PROTOCOL} from '../src/lan-movement.js';
import {collisionWorld} from '../src/world-kit.js';
import {createLanRoom} from '../server/lan-room.mjs';
import {createMatch} from '../server/match.mjs';

const camera = new Vector3(0, 1.6, 8);

test('combat effects prewarm the finisher pool and apply full, clean and off without leaving active slots', () => {
  const scene = new Scene(), fx = createEffects(scene, {killFxQuality: 'off'});
  const pool = scene.getObjectByName('KillFinisherSystem');
  const warm = new Set(fx.warmupMeshes);
  pool.traverse(mesh => { if (mesh.isMesh) assert.ok(warm.has(mesh)); });
  const visible = () => pool.children.some(child => child.visible);
  const position = [1, 0, -3];
  let hidden = 0;
  function fire() {
    return fx.spawnKillFinisher({weapon: 'sniper', style: 'luminous', position, cameraPosition: camera,
      onCorpseHide: () => hidden++});
  }
  assert.equal(fire().duration, 0);
  fx.update(.2, camera);
  assert.equal(hidden, 0);
  assert.equal(visible(), false);

  fx.setKillFxQuality('full');
  const full = fire();
  assert.equal(full.archetypeId, 'seraph_ascension');
  assert.equal(visible(), true);
  assert.deepEqual(pool.getObjectByName('KillFxSlot_0').position.toArray(), position);
  fx.update(.05, camera);
  fx.setKillFxQuality('clean');
  assert.equal(visible(), false, 'changing quality clears slots prepared for the old mode');
  const clean = fire();
  assert.ok(clean.duration < full.duration);
  fx.update(clean.corpseHideDelay, camera);
  assert.equal(hidden, 1);
  fx.reset();
  assert.equal(visible(), false);
  fire();
  fx.reset();
  fx.update(1, camera);
  assert.equal(hidden, 1, 'round reset cancels pending corpse callbacks');
  fx.dispose();
  assert.equal(pool.parent, null);
});

test('solo finishers use the lethal contact, hide only the same life, and leave normal respawn intact', () => {
  const scene = new Scene(), fx = createEffects(scene);
  const bounds = {minX: -12, maxX: 12, minZ: -12, maxZ: 12};
  const map = {bounds, spawnPoints: [{x: 0, z: 0}], ...collisionWorld([], bounds)};
  let kill;
  const bots = createBots({scene, map, count: 1, onKill: event => {
    kill = event;
    const {victim, head, hitPoint} = event, life = victim.life;
    fx.spawnKillFinisher({weapon: 'rifle', style: 'tactical', head, hitPoint, position: victim,
      cameraPosition: camera, onCorpseHide: () => bots.hideCorpse(victim, life)});
  }});
  const [bot] = bots.actors;
  const contact = new Vector3(0, 1.62, .2);
  bot.shield = 0;
  assert.equal(bots.hurt(bot, 112, null, true, contact), true);
  assert.equal(kill.head, true);
  assert.equal(kill.hitPoint, contact);
  assert.equal(bot.model.root.visible, true);
  fx.update(.16, camera);
  assert.equal(bot.model.root.visible, false);
  const deathLife = bot.life;
  for (let elapsed = 0; elapsed < 2.8; elapsed += .05) bots.update(.05);
  assert.equal(bot.alive, true);
  assert.equal(bot.hp, 100);
  assert.equal(bot.model.root.visible, true);
  bot.shield = 0;
  assert.equal(bots.hurt(bot, 112, null, true, contact), true);
  bots.hideCorpse(bot, deathLife);
  assert.equal(bot.model.root.visible, true, 'a stale callback cannot hide a later corpse');
  bots.dispose();
  fx.dispose();
});

test('real LAN room broadcasts the authoritative kill tick, weapon skin and corpse position', () => {
  const bounds = {minX: -20, maxX: 20, minZ: -20, maxZ: 20};
  const spawnPoints = [{x: 0, z: 0, yaw: 0}, {x: 0, z: -8, yaw: Math.PI}];
  const world = {layoutVersion: 'test', bounds, blocks: [], spawnPoints, ...collisionWorld([], bounds)};
  let now = 0;
  const a = [], b = [];
  const room = createLanRoom({id: 'kill', worlds: new Map([['cyber', world]]), botCount: 0, winScore: 1,
    now: () => now, changed() {}, send: (target, message) => target.push(message),
    unicast: (target, data) => target.push(JSON.parse(data)), makeMatch: createMatch,
    matchOptions: () => ({initialSpawns: spawnPoints})});
  const join = (socket, name) => room.join(socket, {protocol: LAN_INPUT_PROTOCOL, name});
  const attacker = join(a, 'Attacker'), victim = join(b, 'Victim');
  for (const player of [attacker, victim]) room.receive(player, {type: 'layout', map: 'cyber', layoutVersion: 'test'});
  room.receive(attacker, {type: 'start'});
  function input(player, seq, data = {}) {
    room.receive(player, {...Object.fromEntries(BUTTONS.map(key => [key, false])),
      type: 'input', seq, active: true, weapon: 'rifle', yaw: 0, pitch: 0, ...data});
  }
  input(attacker, 0, {weaponStyle: 'luminous', handStyle: 'shadow'});
  input(victim, 0, {yaw: Math.PI});
  while (now < 1400) room.step(now += 1000 / 60);
  input(attacker, 1, {fire: true, weaponStyle: 'invalid'});
  room.step(now += 1000 / 60);
  for (const messages of [a, b]) {
    assert.deepEqual(messages.filter(e => e.type === 'error'), []);
    const state = messages.find(e => e.type === 'state' && e.over);
    const dead = state.players.find(p => p.id === victim.id);
    const kill = state.events.find(e => e.type === 'kill');
    assert.ok(state.tick > 0);
    assert.deepEqual(kill, {type: 'kill', killer: attacker.id, victim: victim.id, weapon: 'rifle', head: true,
      style: 'luminous', pos: [dead.x, dead.y, dead.z], victimDeaths: dead.deaths, tick: state.tick});
    assert.equal(dead.alive, false);
  }
});

test('LAN corpse hide survives a uniform swap but not respawn, a newer death, or detaching', () => {
  const scene = new Scene(), kit = createBotModelKit(), remote = createLanActors(scene, kit);
  const peer = {id: 'other', kind: 'human', appearance: 0, x: 0, y: 0, z: -4, yaw: 0, deaths: 0, alive: true};
  const update = props => {
    remote.update([{...peer, ...props}], 'me', 1 / 60);
    return remote.actors[0].model.root.visible;
  };
  assert.equal(update(), true);
  assert.equal(remote.hideCorpse(peer.id, 0), false);
  assert.equal(update({alive: false, deaths: 1}), true);
  assert.equal(remote.hideCorpse(peer.id, 1), true);
  assert.equal(update({alive: false, deaths: 1, handStyle: 'luminous'}), false);
  assert.equal(update({deaths: 1}), true);
  assert.equal(update({alive: false, deaths: 2}), true);
  assert.equal(remote.hideCorpse(peer.id, 1), false);
  assert.equal(remote.hideCorpse(peer.id, 2), true);
  remote.detach();
  remote.prime([peer], 'me', scene);
  assert.equal(update({alive: false, deaths: 2}), true);
  kit.dispose();
});
