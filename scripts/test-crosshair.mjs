import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Scene, Vector3} from 'three';
import {createMatch} from '../server/match.mjs';
import {createBots} from '../src/bots.js';
import {CROSSHAIR_HIT_SECONDS, crosshairMode, crosshairTone, hasVisibleEnemy} from '../src/crosshair.js';
import {traceLanHitboxes} from '../src/lan-hitboxes.js';
import {eyeHeight} from '../src/player-collision.js';
import {collisionWorld} from '../src/world-kit.js';

const bounds = {minX: -20, maxX: 20, minZ: -20, maxZ: 20};
const wall = {minX: -2, maxX: 2, minZ: -4.1, maxZ: -4, bottom: 0, top: 3};
const spawns = [{x: 0, z: 0, yaw: 0}, {x: 0, z: -8, yaw: Math.PI}];
const world = (blocks = []) => ({bounds, blocks, spawnPoints: spawns, ...collisionWorld(blocks, bounds)});
const origin = new Vector3(0, eyeHeight(), 0);
const forward = new Vector3(0, 0, -1);
const offTarget = new Vector3(1, 0, 0);

test('rifle and pistol ADS hide the reticle immediately, release shows it without waiting for FOV', () => {
  for (const weapon of ['rifle', 'pistol']) {
    assert.equal(crosshairMode(weapon, false, false, false), 'hip');
    assert.equal(crosshairMode(weapon, true, false, false), 'hidden');
    assert.equal(crosshairMode(weapon, false, false, false), 'hip');
  }
});

test('sniper, knife and interrupted gameplay keep their visibility rules', () => {
  assert.equal(crosshairMode('sniper', true, true, false), 'hidden');
  assert.equal(crosshairMode('sniper', true, false, false), 'sniper-transition');
  assert.equal(crosshairMode('sniper', false, false, false), 'hip');
  assert.equal(crosshairMode('knife', false, false, false), 'neutral');
  for (const weapon of ['rifle', 'pistol', 'sniper', 'knife']) {
    assert.equal(crosshairMode(weapon, false, false, true), 'hidden');
  }
});

test('aim red follows the ray; real confirmation is distinct, takes precedence and expires', () => {
  const now = 3;
  assert.equal(crosshairTone('hip', true, now, 0), 'target');
  assert.equal(crosshairTone('hip', false, now, 0), 'neutral');
  const until = now + CROSSHAIR_HIT_SECONDS;
  for (const onTarget of [true, false]) {
    assert.equal(crosshairTone('hip', onTarget, now, until), 'confirmed');
    assert.equal(crosshairTone('hip', onTarget, until, until), onTarget ? 'target' : 'neutral');
    for (const mode of ['hidden', 'neutral', 'sniper-transition']) {
      assert.equal(crosshairTone(mode, onTarget, now, until), 'neutral');
    }
  }
});

test('solo aiming uses the existing bot trace and cover, and drops dead targets', () => {
  const open = world(), covered = world([wall]);
  const bots = createBots({scene: new Scene(), map: open, count: 1});
  try {
    bots.reset({...spawns[0], alive: true});
    const [bot] = bots.actors;
    Object.assign(bot, spawns[1], {shield: 0});
    bot.model.root.position.set(bot.x, 0, bot.z);
    bot.model.skull.getWorldPosition(bot.skull);
    const torso = new Vector3(0, -.065, -1).normalize();
    assert.equal(hasVisibleEnemy(open, origin, torso, bots.trace), true);
    assert.equal(hasVisibleEnemy(covered, origin, torso, bots.trace), false);
    assert.equal(hasVisibleEnemy(open, origin, offTarget, bots.trace), false);
    assert.equal(bots.hurt(bot, 200, {id: 'tester'}), true);
    assert.equal(hasVisibleEnemy(open, origin, torso, bots.trace), false);
  } finally { bots.dispose(); }
});

test('LAN aim and real authoritative shot agree on unobstructed vs covered opponents', () => {
  const buttons = {active: true, forward: false, back: false, left: false, right: false, jump: false, crouch: false,
    sprint: false, fire: false, aim: false, reload: false};
  for (const blocks of [[], [wall]]) {
    const map = world(blocks);
    const match = createMatch(map, {players: [{id: 'self', name: 'You'}, {id: 'target', name: 'Rival'}], initialSpawns: spawns});
    for (const id of ['self', 'target']) {
      assert.equal(match.input(id, {seq: 0, weapon: 'rifle', yaw: 0, pitch: 0, ...buttons}), true);
    }
    match.step(1.25);
    let {players} = match.snapshot();
    const trace = (o, d, max) => traceLanHitboxes(players, 'self', o, d, max);
    assert.equal(hasVisibleEnemy(map, origin, offTarget, trace), false, 'never trace the local player');
    const expected = blocks.length === 0;
    assert.equal(hasVisibleEnemy(map, origin, forward, trace), expected);
    assert.equal(match.drainEvents().some(e => e.type === 'shot' || e.type === 'kill'), false, 'aim does not produce events');
    assert.equal(match.input('self', {seq: 1, weapon: 'rifle', yaw: 0, pitch: 0, ...buttons, fire: true}), true);
    match.step(1/60);
    const shot = match.drainEvents().find(e => e.type === 'shot');
    assert.equal(shot.hit, expected ? 'target' : null);
    assert.equal(shot.head, expected);
    ({players} = match.snapshot());
    assert.deepEqual([players[0].ammo, players[1].hp, players[1].alive], [29, expected ? 0 : 100, !expected]);
    assert.equal(hasVisibleEnemy(map, origin, forward, trace), false);
  }
});

test('LAN hitbox respects crouch and ignores disconnected snapshots', () => {
  const rival = {id: 'target', x: 0, y: 0, z: -8, crouch: 1, connected: true, alive: true};
  const peers = [rival];
  const trace = (o, d, max) => traceLanHitboxes(peers, 'self', o, d, max);
  const map = world();
  assert.equal(hasVisibleEnemy(map, origin, forward, trace), false);
  const crouchOrigin = new Vector3(0, eyeHeight(1), 0);
  assert.equal(hasVisibleEnemy(map, crouchOrigin, forward, trace), true);
  rival.connected = false;
  assert.equal(hasVisibleEnemy(map, crouchOrigin, forward, trace), false);
});
