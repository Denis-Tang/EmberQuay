import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { GATE_MAPS } from './gate-maps.mjs';
import { loadLanWorld } from '../server/lan-world.mjs';
import { createMatch } from '../server/match.mjs';
import { createLanRoom } from '../server/lan-room.mjs';
import { createRoomCore } from '../server/room-core.mjs';
import { BOT_NAMES } from '../server/lan-bots.mjs';
import { createBotPool, createBots } from '../src/bots.js';
import { createLanActors } from '../src/lan-actors.js';
import {
  BOT_COUNT_MAX, BOT_COUNT_MIN, BOT_DIFFICULTY_IDS, DEFAULT_BOT_COUNT, DEFAULT_BOT_DIFFICULTY,
  advanceBotBurst, botDamage, botReaction, botShotError, isBotCount, isBotDifficulty,
  normalizeBotCount, normalizeBotDifficulty,
} from '../src/bot-gunner.js';
import { LAN_INPUT_PROTOCOL } from '../src/lan-movement.js';
import { loadSettings, saveSettings } from '../src/controls.js';
import { collisionWorld } from '../src/world-kit.js';

function makeSeeded(seed = 1234567) {
  let state = seed >>> 0;
  return () => {
    let n = state = (state + 0x6D2B79F5) >>> 0;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function openArena() {
  const bounds = { minX: -14, maxX: 14, minZ: -14, maxZ: 14 };
  const spawnPoints = [
    { x: -8, z: -8, yaw: 0 }, { x: 8, z: -8, yaw: 0 }, { x: -8, z: 8, yaw: 0 }, { x: 8, z: 8, yaw: 0 },
    { x: 0, z: -9, yaw: 0 }, { x: 0, z: 9, yaw: 0 }, { x: -9, z: 0, yaw: 0 }, { x: 9, z: 0, yaw: 0 },
    { x: -4, z: -4, yaw: 0 }, { x: 4, z: 4, yaw: 0 },
  ];
  return { bounds, spawnPoints, ...collisionWorld([], bounds) };
}

test('bot difficulty tiers and count bounds validate and order lethality easy < standard < hard', () => {
  assert.equal(BOT_COUNT_MIN, 0);
  assert.equal(BOT_COUNT_MAX, 10);
  assert.equal(DEFAULT_BOT_COUNT, 6);
  assert.equal(DEFAULT_BOT_DIFFICULTY, 'standard');
  assert.deepEqual(BOT_DIFFICULTY_IDS, ['easy', 'standard', 'hard']);
  assert.equal(BOT_NAMES.length, 10);

  for (const ok of [0, 1, 6, 10]) assert.equal(isBotCount(ok), true);
  for (const bad of [-1, 11, 2.5, NaN, '6', null]) assert.equal(isBotCount(bad), false);
  assert.equal(normalizeBotCount(-3), 0);
  assert.equal(normalizeBotCount(99), 10);
  assert.equal(normalizeBotCount(undefined), 6);

  for (const id of ['easy', 'standard', 'hard']) assert.equal(isBotDifficulty(id), true);
  for (const bad of ['medium', 'insane', '', null, 1]) assert.equal(isBotDifficulty(bad), false);
  assert.equal(normalizeBotDifficulty('invalid'), 'standard');

  const sampleMean = (fn, n = 400) => {
    const r = makeSeeded(99);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += fn(r);
    return sum / n;
  };
  const bodyEasy = sampleMean(r => botDamage(false, r, 'easy'));
  const bodyStd = sampleMean(r => botDamage(false, r, 'standard'));
  const bodyHard = sampleMean(r => botDamage(false, r, 'hard'));
  assert.ok(bodyEasy < bodyStd && bodyStd < bodyHard, `body damage ${bodyEasy} < ${bodyStd} < ${bodyHard}`);

  const headEasy = sampleMean(r => botDamage(true, r, 'easy'));
  const headStd = sampleMean(r => botDamage(true, r, 'standard'));
  const headHard = sampleMean(r => botDamage(true, r, 'hard'));
  assert.ok(headEasy < headStd && headStd < headHard, `head damage ${headEasy} < ${headStd} < ${headHard}`);

  const reactEasy = sampleMean(r => botReaction(r, 'easy'));
  const reactStd = sampleMean(r => botReaction(r, 'standard'));
  const reactHard = sampleMean(r => botReaction(r, 'hard'));
  assert.ok(reactEasy > reactStd && reactStd > reactHard, `reaction ${reactEasy} > ${reactStd} > ${reactHard}`);

  const burstPause = diff => {
    const r = makeSeeded(77);
    let total = 0, shots = 0;
    const gun = { burst: 0, shotIn: 0 };
    for (let i = 0; i < 300; i++) {
      advanceBotBurst(gun, r, diff);
      total += gun.shotIn;
      shots++;
    }
    return total / shots;
  };
  assert.ok(burstPause('easy') > burstPause('standard'));
  assert.ok(burstPause('standard') > burstPause('hard'));

  const tightShots = diff => {
    const r = makeSeeded(55);
    let close = 0;
    for (let i = 0; i < 500; i++) {
      const { lateral, vertical } = botShotError(12, 1.0, 12, 0.3, r, diff);
      if (Math.hypot(lateral * 12, vertical) < 0.22) close++;
    }
    return close;
  };
  assert.ok(tightShots('easy') < tightShots('standard'));
  assert.ok(tightShots('standard') < tightShots('hard'));
});

test('solo createBotPool and createBots support 0 to 10 bots and difficulty scaling', () => {
  const map = openArena();
  const pool = createBotPool(0);
  try {
    const zero = createBots({ scene: new Scene(), map, pool, count: 0, difficulty: 'easy', seed: 11 });
    assert.equal(zero.actors.length, 0);
    assert.equal(zero.count, 0);
    assert.equal(zero.difficulty, 'easy');
    const spawn = zero.findSpawn();
    assert.ok(Number.isFinite(spawn.x) && Number.isFinite(spawn.z));
    zero.update(1 / 60, { id: 'player', alive: true, x: 0, y: 0, z: 0, crouch: 0 });
    assert.equal(zero.trace({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 20), null);
    zero.dispose();

    const ten = createBots({ scene: new Scene(), map, pool, count: 10, difficulty: 'hard', seed: 11 });
    assert.equal(ten.actors.length, 10);
    assert.equal(new Set(ten.actors.map(a => a.name)).size, 10);
    assert.equal(pool.rigs.length, 10);
    assert.ok(pool.rigs.every(r => r.root.visible));
    ten.dispose();

    const three = createBots({ scene: new Scene(), map, pool, count: 3, difficulty: 'standard', seed: 11 });
    assert.equal(three.actors.length, 3);
    assert.equal(pool.rigs.filter(r => r.root.visible).length, 3);
    three.dispose();
  } finally {
    pool.dispose();
  }

  // Simulate damage dealt to a stationary target across easy / standard / hard.
  function soloDamage(difficulty) {
    let damage = 0;
    const bots = createBots({
      scene: new Scene(), map, count: 4, difficulty, seed: 42,
      onShot(e) { if (e.target?.id === 'player' && e.hit) damage += e.damage; },
    });
    const player = { id: 'player', alive: true, x: 0, y: 0, z: 0, crouch: 0 };
    bots.reset(player);
    for (let i = 0; i < 600; i++) bots.update(1 / 60, player);
    bots.dispose();
    return damage;
  }
  const dmgEasy = soloDamage('easy');
  const dmgStd = soloDamage('standard');
  const dmgHard = soloDamage('hard');
  assert.ok(dmgEasy < dmgStd, `solo easy (${dmgEasy}) should deal less damage than standard (${dmgStd})`);
  assert.ok(dmgStd < dmgHard, `solo standard (${dmgStd}) should deal less damage than hard (${dmgHard})`);
});

test('LAN createMatch supports 0 and 10 bots + 4 humans on every map and rejects out-of-range config', async () => {
  for (const id of GATE_MAPS) {
    const world = await loadLanWorld(id);
    const full = createMatch(world, {
      players: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }],
      botCount: 10,
      botDifficulty: 'easy',
      random: makeSeeded(2026),
    });
    const bots = full.snapshot().players.filter(p => p.kind === 'bot');
    assert.equal(bots.length, 10, `${id}: expected 10 bots`);
    assert.equal(new Set(bots.map(b => b.name)).size, 10, `${id}: expected 10 unique bot names`);
    assert.ok(bots.every(b => b.appearance >= 0 && b.appearance < 6), `${id}: bot appearance within 0..5`);
    full.step(0.25);

    const empty = createMatch(world, { players: [{ id: 'p1' }], botCount: 0, botDifficulty: 'hard' });
    assert.equal(empty.snapshot().players.filter(p => p.kind === 'bot').length, 0);
  }

  const cyber = await loadLanWorld('cyber');
  assert.throws(() => createMatch(cyber, { botCount: -1 }), RangeError);
  assert.throws(() => createMatch(cyber, { botCount: 11 }), RangeError);
  assert.throws(() => createMatch(cyber, { botCount: 6, botDifficulty: 'extreme' }), RangeError);
  await assert.rejects(() => createRoomCore({ botCount: 11 }), RangeError);
  await assert.rejects(() => createRoomCore({ botDifficulty: 'extreme' }), RangeError);
});

test('LAN room botConfig protocol validates host authority, syncs to guests, and passes into match', async () => {
  const world = await loadLanWorld('cyber');
  const worlds = new Map([['cyber', world]]);
  const receivedMatchOptions = [];
  const makeSocket = () => {
    const msgs = [];
    return {
      msgs,
      send(data) { msgs.push(typeof data === 'string' ? JSON.parse(data) : data); },
      close() {},
    };
  };
  const room = createLanRoom({
    id: '1', worlds, seconds: 60, winScore: 30, random: makeSeeded(7),
    botCount: 6, botDifficulty: 'standard', reconnectMs: 8000, desktop: false,
    unicast(socket, data) { socket.send(data); },
    send(socket, message) { socket.send(message); },
    changed() {},
    makeMatch(w, opts) {
      receivedMatchOptions.push({ botCount: opts.botCount, botDifficulty: opts.botDifficulty });
      return createMatch(w, opts);
    },
  });

  assert.equal(room.summary().botCount, 6);
  assert.equal(room.summary().botDifficulty, 'standard');

  const hostSock = makeSocket();
  const host = room.join(hostSock, { type: 'join', protocol: LAN_INPUT_PROTOCOL, name: '房主', botCount: 8, botDifficulty: 'easy' });
  assert.equal(room.summary().botCount, 8);
  assert.equal(room.summary().botDifficulty, 'easy');

  const guestSock = makeSocket();
  const guest = room.join(guestSock, { type: 'join', protocol: LAN_INPUT_PROTOCOL, name: '朋友' });
  const guestRoom = guestSock.msgs.findLast(m => m.type === 'room');
  assert.equal(guestRoom.botCount, 8);
  assert.equal(guestRoom.botDifficulty, 'easy');

  // Non-host cannot change botConfig.
  guestSock.msgs.length = 0;
  room.receive(guest, { type: 'botConfig', botCount: 2 });
  assert.match(guestSock.msgs.at(-1).message, /房主/);

  // Host invalid values are rejected.
  hostSock.msgs.length = 0;
  room.receive(host, { type: 'botConfig', botCount: 11 });
  assert.match(hostSock.msgs.at(-1).message, /0 到 10/);
  room.receive(host, { type: 'botConfig', botDifficulty: 'god' });
  assert.match(hostSock.msgs.at(-1).message, /难度/);

  // Host valid update broadcasts to both host and guest.
  hostSock.msgs.length = 0;
  guestSock.msgs.length = 0;
  room.receive(host, { type: 'botConfig', botCount: 10, botDifficulty: 'hard' });
  assert.equal(room.summary().botCount, 10);
  assert.equal(room.summary().botDifficulty, 'hard');
  assert.equal(guestSock.msgs.findLast(m => m.type === 'room').botCount, 10);
  assert.equal(guestSock.msgs.findLast(m => m.type === 'room').botDifficulty, 'hard');

  // Start match passes configured count & difficulty; mid-match update is rejected.
  room.receive(host, { type: 'layout', map: 'cyber', layoutVersion: world.layoutVersion });
  room.receive(guest, { type: 'layout', map: 'cyber', layoutVersion: world.layoutVersion });
  room.receive(host, { type: 'start' });
  assert.deepEqual(receivedMatchOptions.at(-1), { botCount: 10, botDifficulty: 'hard' });

  hostSock.msgs.length = 0;
  room.receive(host, { type: 'botConfig', botCount: 3 });
  assert.match(hostSock.msgs.at(-1).message, /大厅/);

  // Emptying a legacy room resets bot config back to defaults.
  room.disconnect(host, true);
  room.disconnect(guest, true);
  assert.equal(room.summary().botCount, 6);
  assert.equal(room.summary().botDifficulty, 'standard');
});

test('createLanActors primes and updates 10 bots sharing 6 uniforms alongside 4 humans', () => {
  const scene = new Scene();
  const remote = createLanActors(scene);
  const peers = [
    ...Array.from({ length: 4 }, (_, i) => ({
      id: `h${i}`, kind: 'human', appearance: i, connected: true, alive: true, grounded: true,
      x: i * 2, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, deaths: 0, aim: false, weapon: 'rifle',
    })),
    ...Array.from({ length: 10 }, (_, i) => ({
      id: `b${i}`, kind: 'bot', appearance: i % 6, connected: true, alive: true, grounded: true,
      x: i * 2, y: 0, z: 5, yaw: 0, pitch: 0, crouch: 0, deaths: 0, aim: false, weapon: 'rifle',
    })),
  ];
  remote.prime(peers, 'h0', scene);
  remote.update(peers, 'h0', 1 / 60);
  const active = remote.actors;
  assert.equal(active.length, 13);
  const botStyles = active.filter(a => a.kind === 'bot').map(a => a.style);
  assert.ok(botStyles.every(s => s >= 0 && s < 6));
  const humanStyles = active.filter(a => a.kind === 'human').map(a => a.style);
  assert.ok(humanStyles.every(s => s >= 6 && s < 10));
  remote.detach();
});

test('loadSettings and saveSettings persist and validate botCount and botDifficulty', () => {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => { store.set(k, String(v)); },
  };
  try {
    const defaults = loadSettings();
    assert.equal(defaults.botCount, 6);
    assert.equal(defaults.botDifficulty, 'standard');

    saveSettings({ ...defaults, botCount: 10, botDifficulty: 'easy' });
    const loaded = loadSettings();
    assert.equal(loaded.botCount, 10);
    assert.equal(loaded.botDifficulty, 'easy');

    saveSettings({ ...defaults, botCount: 99, botDifficulty: 'bogus' });
    const fallback = loadSettings();
    assert.equal(fallback.botCount, 6);
    assert.equal(fallback.botDifficulty, 'standard');
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
});
