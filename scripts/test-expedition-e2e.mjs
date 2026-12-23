import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Object3D, Scene } from 'three';
import { createBots } from '../src/bots.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { createModeHost } from '../src/modes/host.js';
import expedition from '../src/modes/expedition.js';
import { loadProgress, loadRun, saveProgress } from '../src/run/progress.js';
import { buildRunMenuView } from '../src/run/run-menu.js';
import { PERK_IDS, STATION_IDS } from '../src/run/story.js';
import { collisionWorld } from '../src/world-kit.js';
import { loadLanWorld } from '../server/lan-world.mjs';

const DT = 1 / 60;

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
  };
}

function makeRigPool(count = 10) {
  const group = new Group();
  const rigs = [];
  function ensure(target) {
    while (rigs.length < target) {
      const root = new Group();
      const skull = new Object3D();
      const muzzle = new Object3D();
      skull.position.y = 1.61;
      muzzle.position.set(0, 1.42, 0.4);
      root.add(skull, muzzle);
      group.add(root);
      rigs.push({
        root,
        skull,
        muzzle,
        frame: 1,
        tall: 1,
        pose() {},
        collapse() {},
      });
    }
    return rigs;
  }
  ensure(count);
  return { group, rigs, ensure, dispose() {} };
}

function makeWeaponStore() {
  return {
    rifle: { ammo: LAN_WEAPONS.rifle.capacity, reserve: LAN_WEAPONS.rifle.spare },
    sniper: { ammo: LAN_WEAPONS.sniper.capacity, reserve: LAN_WEAPONS.sniper.spare },
    pistol: { ammo: LAN_WEAPONS.pistol.capacity, reserve: LAN_WEAPONS.pistol.spare },
  };
}

function createHarness({ seed = 77, difficulty = 'standard', primary = 'rifle', storage = makeMemoryStorage(), query = null } = {}) {
  const pool = makeRigPool(10);
  const scene = new Scene();
  const player = {
    id: 'player',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    crouch: 0,
    hp: 100,
    maxHp: 100,
    shield: 0,
    shieldHp: 50,
    baseShieldMax: 50,
    alive: true,
    team: 'player',
  };
  const weaponState = {
    weapon: primary,
    primary,
    stored: makeWeaponStore(),
    ammo: LAN_WEAPONS[primary].capacity,
    reserve: LAN_WEAPONS[primary].spare,
    reloadFor: 0,
    equipFor: 0,
    sniperCooldown: 0,
    burst: 0,
  };

  let bots = null;
  const loadedMaps = [];
  const notices = [];
  const telegraphs = [];
  const playerRespawns = [];
  let host = null;

  function buildBotsForMap(world) {
    bots?.dispose();
    bots = createBots({
      scene,
      map: world,
      pool,
      count: 8,
      seed: seed + loadedMaps.length * 97,
      onShot({ actor, target, hit, head, damage }) {
        if (!hit || !target) return;
        if (target === player) {
          host.applyPlayerDamage({
            amount: damage,
            attacker: actor,
            weapon: actor.weapon ?? 'rifle',
            head,
            distance: Math.hypot(actor.x - player.x, actor.z - player.z),
            playerSpeed: 0,
          });
        }
      },
      onMeleeHit({ attacker, victim, weapon, damage, distance }) {
        if (victim === player) {
          host.applyPlayerDamage({
            amount: damage,
            attacker,
            weapon,
            head: false,
            distance,
            playerSpeed: 0,
          });
        }
      },
      onKill({ victim, killer, head, weapon }) {
        host.reportDown({ victim, killer, weapon: weapon ?? 'rifle', head: Boolean(head) });
      },
      onTelegraph(ev) {
        telegraphs.push(ev);
      },
    });
    // Start with all pooled bots dormant until the mode spawns each wave.
    for (const a of bots.actors) {
      a.alive = false;
      a.model.root.visible = false;
    }
    host?.syncBotHooks();
    return bots;
  }

  host = createModeHost({
    mode: expedition,
    options: {
      seed,
      district: 'harbor',
      primary,
      difficulty,
      actors: [{ id: 'player', name: '你' }],
    },
    query,
    storage,
    getPlayer: () => player,
    getBots: () => bots,
    getDefaultSpawn: () => ({ x: player.x, z: player.z, yaw: 0 }),
    getWeaponState: () => weaponState,
    applyWeaponState(patch) {
      Object.assign(weaponState, patch);
    },
    onPlayerSpawn(pos, info) {
      player.x = pos.x;
      player.z = pos.z;
      player.yaw = pos.yaw ?? 0;
      playerRespawns.push({ pos: { ...pos }, info });
    },
    onNotice(text) {
      notices.push(text);
    },
    onTelegraph(ev) {
      telegraphs.push(ev);
    },
    async onLoadMap(district) {
      const world = await loadLanWorld(district);
      loadedMaps.push(district);
      const start = world.spawnPoints[0] ?? { x: 0, z: 0, yaw: 0 };
      player.x = start.x;
      player.z = start.z;
      player.yaw = start.yaw ?? 0;
      buildBotsForMap(world);
    },
  });

  async function flushAsyncLoads() {
    for (let i = 0; i < 6; i++) {
      await new Promise(resolve => setImmediate(resolve));
      if (!host.loadingMap) break;
    }
  }

  function dispose() {
    host.dispose();
    bots?.dispose();
  }

  return {
    get bots() { return bots; },
    host,
    player,
    weaponState,
    storage,
    loadedMaps,
    notices,
    telegraphs,
    playerRespawns,
    flushAsyncLoads,
    dispose,
  };
}

test('headless e2e: idle player is tracked down by real bots, revives once, then finishes without stalling', async (t) => {
  const h = createHarness({ seed: 101, difficulty: 'standard' });
  t.after(() => h.dispose());

  h.host.start();
  await h.flushAsyncLoads();
  assert.equal(h.loadedMaps.length, 1);
  assert.ok(h.bots.actors.some(a => a.alive), 'opening wave must spawn live bots');

  let steps = 0;
  let sawRevive = false;
  while (!h.host.finished && steps < 60 * 120) {
    h.bots.update(DT, h.player);
    h.host.tick(DT);
    if (h.playerRespawns.some(r => r.info?.respawnHere && r.info?.hp === 40)) {
      sawRevive = true;
    }
    steps += 1;
  }

  assert.equal(h.host.finished, true, `idle player did not finish within ${steps} frames`);
  assert.equal(sawRevive, true, 'standard difficulty should trigger one 40 HP in-place revive');
  assert.notEqual(h.host.result?.winner, 'player');
  assert.equal(loadRun(h.storage), null, 'active save must be cleared after settlement');
  assert.ok(h.notices.length >= 2, 'station and defeat story notices should be delivered');
});

test('headless e2e: strong player clears all 6 real maps, transitions boss phases in-place, and settles once', async (t) => {
  const storage = makeMemoryStorage();
  saveProgress(storage, { marks: 0, heat: 0, unlocked: [...PERK_IDS] });

  const h = createHarness({ seed: 2026, difficulty: 'standard', storage });
  t.after(() => h.dispose());

  h.host.start();
  await h.flushAsyncLoads();

  let steps = 0;
  let fireCooldown = 0;
  let offersChosen = 0;
  const bossEntities = new Map();
  const bossSnapshots = [];

  while (!h.host.finished && steps < 60 * 600) {
    if (h.host.loadingMap) {
      await h.flushAsyncLoads();
      continue;
    }
    if (h.host.offerPending) {
      const offer = h.host.offerPending;
      offersChosen += 1;
      h.host.choose({ type: 'choose', slot: offer.slot, id: offer.ids[0] });
      await h.flushAsyncLoads();
      continue;
    }

    h.bots.update(DT, h.player);
    h.host.tick(DT);

    // Record live boss entity identity for seamless in-place phase transition checks.
    const liveBoss = h.bots.actors.find(a => a.alive && a.kind === 'boss');
    if (liveBoss && !bossEntities.has(liveBoss.id)) {
      bossEntities.set(liveBoss.id, liveBoss);
      bossSnapshots.push({
        id: liveBoss.id,
        ref: liveBoss,
        x: liveBoss.x,
        z: liveBoss.z,
        alive: liveBoss.alive,
        deadFor: liveBoss.deadFor,
        phase: liveBoss.boss?.phase ?? 0,
      });
    }

    fireCooldown -= DT;
    if (fireCooldown <= 0) {
      // Kill non-boss enemies first so boss phases transition cleanly.
      const target = h.bots.actors.find(a => a.alive && a.kind !== 'boss')
        ?? h.bots.actors.find(a => a.alive);
      if (target) {
        fireCooldown = 0.08;
        // Clear spawn shield so a strong player test clears steadily without waiting out protection.
        if (target.shield > 0) target.shield = 0;
        const shotMeta = h.host.beginPlayerShot('rifle', h.weaponState.ammo, 1);
        const dmg = h.host.computeDamage({
          attacker: h.player,
          victim: target,
          weapon: 'rifle',
          head: false,
          distance: 8,
          baseDamage: 450,
          shotMeta,
        });
        h.bots.hurt(target, dmg, h.player, false, undefined, 'rifle');
        h.host.finishPlayerShot('rifle', true);
      }
    }
    steps += 1;
  }

  assert.equal(h.host.finished, true, 'strong player must finish the full 6-station run');
  assert.equal(h.host.result?.winner, 'player');
  assert.equal(h.loadedMaps.length, 6, 'must traverse all six districts');
  assert.equal(new Set(h.loadedMaps).size, 6, 'all six districts must be unique');
  for (const id of h.loadedMaps) assert.ok(STATION_IDS.includes(id));
  assert.equal(offersChosen, 10, '6 perk drafts + 4 route choices');
  assert.ok(h.host.result.marks >= 125);

  // Verify boss phases 1 -> 2 -> 3 reused the exact same actor entity in-place with zero death gap.
  assert.deepEqual(bossSnapshots.map(s => s.id), ['boss-1', 'boss-2', 'boss-3']);
  assert.equal(bossSnapshots[0].ref, bossSnapshots[1].ref, 'boss phase 2 must reuse phase 1 entity in place');
  assert.equal(bossSnapshots[1].ref, bossSnapshots[2].ref, 'boss phase 3 must reuse phase 2 entity in place');
  assert.equal(bossSnapshots[1].deadFor, 0);
  assert.equal(bossSnapshots[2].deadFor, 0);
  assert.deepEqual(bossSnapshots.map(s => s.phase), [1, 2, 3]);

  // Verify single-settlement guard: re-invoking settle must not award duplicate marks.
  assert.equal(loadRun(storage), null, 'completed run save must be cleared');
  const afterClear = loadProgress(storage);
  assert.equal(afterClear.marks, h.host.result.marks);
  assert.equal(afterClear.heat, 1, 'first standard victory unlocks heat 1');

  expedition.persist.settle(storage, h.host.state, h.host.result);
  assert.equal(loadProgress(storage).marks, afterClear.marks, 'repeat settlement must not double-pay marks');
});

test('host effectiveSpread only narrows spread after the 10th burst shot', () => {
  const mockMode = {
    id: 'spread-probe',
    create: () => ({}),
    reduce: (state) => ({ state, commands: [] }),
    rules: () => ({ rivalry: 'teams', autoRespawn: false, maxShooters: 2, player: { spread: 0.75 } }),
    hud: () => ({ title: 'probe', clock: null, lines: [], ranks: [] }),
  };
  let burst = 1;
  const host = createModeHost({
    mode: mockMode,
    getPlayer: () => ({ id: 'player', alive: true }),
    getBots: () => null,
    getWeaponState: () => ({ weapon: 'rifle', primary: 'rifle', burst }),
  });

  for (let shot = 1; shot <= 10; shot++) {
    burst = shot;
    assert.equal(host.effectiveSpread(0.1), 0.1, `shot ${shot} must not shrink spread`);
  }
  burst = 11;
  assert.ok(Math.abs(host.effectiveSpread(0.1) - 0.075) < 1e-9, 'shot 11 must apply 0.75 spread multiplier');
  assert.equal(host.effectiveSpread(0.1, 10), 0.1, 'explicit burst 10 must not shrink');
  assert.ok(Math.abs(host.effectiveSpread(0.1, 12) - 0.075) < 1e-9, 'explicit burst 12 must shrink');
  host.dispose();
});

test('enemy archetype behaviors: sniper beam/interrupt, heavy 1.15x pause, melee heavy steps, boss phase 2 cover-blocked sweep & phase 3 vulnerable window', (t) => {
  const bounds = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
  const wallBlocks = [{ minX: -6, maxX: 6, minZ: -0.5, maxZ: 0.5, bottom: 0, top: 3.5 }];
  const openMap = {
    bounds,
    spawnPoints: [{ x: 0, z: -10, yaw: 0 }, { x: 0, z: 10, yaw: Math.PI }],
    ...collisionWorld([], bounds),
  };
  const walledMap = {
    bounds,
    spawnPoints: [{ x: 0, z: -10, yaw: 0 }, { x: 0, z: 10, yaw: Math.PI }],
    ...collisionWorld(wallBlocks, bounds),
  };

  const rules = {
    rivalry: 'teams',
    autoRespawn: false,
    maxShooters: 6,
    profiles: {
      soldier: { hp: 80, damage: 9, speed: 5.0 },
      sniper: { hp: 60, damage: 45, speed: 4.1, aimTime: 1.2 },
      heavy: { hp: 300, damage: 7, speed: 3.45, suppressTime: 2.5, pauseTime: 1.5, scale: 1.15 },
      melee: { hp: 60, damage: 25, speed: 5.55, windup: 0.35, stepWeight: 1.35 },
      boss: {
        hp: 2600, damage: 12, speed: 5.1,
        sweepInterval: 5.2, sweepTelegraph: 0.9, sweepDuration: 1.4,
        phase3Speed: 6.35, volleyDuration: 1.6, vulnerableDuration: 2.0,
      },
    },
  };

  // 1. Sniper beam + telegraph + interrupt reset + 45 dmg shot
  const shots = [];
  const telegraphs = [];
  const steps = [];
  const openBots = createBots({
    scene: new Scene(),
    map: openMap,
    pool: makeRigPool(6),
    count: 4,
    rules,
    onShot: ev => shots.push(ev),
    onTelegraph: ev => telegraphs.push(ev),
    onStep: (actor, speed) => steps.push({ kind: actor.kind, speed }),
  });
  t.after(() => openBots.dispose());
  for (const a of openBots.actors) a.alive = false;

  const player = { id: 'player', x: 0, y: 0, z: 8, yaw: Math.PI, crouch: 0, hp: 100, alive: true, team: 'player', shield: 0 };
  const [sniper, heavy, melee, boss3] = openBots.actors;
  openBots.spawnActor(sniper, { id: 's1', kind: 'sniper', team: 'enemy', hp: 60, weapon: 'sniper', place: 'here' }, player);
  sniper.x = 0; sniper.z = -6; sniper.yaw = 0; sniper.shield = 0; sniper.think = 0;

  for (let i = 0; i < 30; i++) openBots.update(DT, player);
  assert.equal(sniper.aimBeam?.active, true, 'sniper must display aim beam while locking on');
  assert.ok(telegraphs.some(ev => ev.kind === 'sniper'), 'sniper must trigger telegraph sound');
  assert.equal(shots.filter(s => s.actor === sniper).length, 0, 'sniper must not fire before 1.2s');

  // Interrupt by damaging sniper -> resets lock and hides beam.
  openBots.hurt(sniper, 10, player, false, undefined, 'rifle');
  assert.equal(sniper.sniper.aimFor, 0, 'damage must reset sniper aim timer');
  assert.equal(sniper.aimBeam?.active, false, 'damage must drop sniper aim beam');

  // Let full 1.2s lock complete uninterrupted.
  for (let i = 0; i < 85; i++) openBots.update(DT, player);
  const sniperShot = shots.find(s => s.actor === sniper);
  assert.ok(sniperShot, 'sniper must fire after uninterrupted 1.2s aim');
  assert.equal(sniperShot.damage, 45);
  sniper.alive = false;

  // 2. Heavy 1.15x scale + 2.5s fire / 1.5s pause cycle
  openBots.spawnActor(heavy, { id: 'h1', kind: 'heavy', team: 'enemy', hp: 300, weapon: 'rifle', place: 'here' }, player);
  heavy.x = 2; heavy.z = -4; heavy.yaw = 0; heavy.shield = 0;
  assert.equal(heavy.model.root.scale.x, 1.15, 'heavy model must be scaled to 1.15x');
  assert.equal(heavy.heavy.phase, 'fire');
  for (let i = 0; i < 156; i++) openBots.update(DT, player); // 2.6s
  assert.equal(heavy.heavy.phase, 'pause', 'heavy must enter 1.5s pause after 2.5s suppression');
  const shotsDuringPauseStart = shots.filter(s => s.actor === heavy).length;
  for (let i = 0; i < 60; i++) openBots.update(DT, player); // +1.0s inside pause
  assert.equal(shots.filter(s => s.actor === heavy).length, shotsDuringPauseStart, 'heavy must not fire during pause');
  for (let i = 0; i < 40; i++) openBots.update(DT, player); // total > 4.0s
  assert.equal(heavy.heavy.phase, 'fire', 'heavy must resume firing after 1.5s pause');
  heavy.alive = false;

  // 3. Melee 0.35s windup + heavier step weight (1.35x)
  openBots.spawnActor(melee, { id: 'm1', kind: 'melee', team: 'enemy', hp: 60, weapon: 'knife', place: 'here' }, player);
  melee.x = 0; melee.z = -5; melee.shield = 0;
  assert.equal(melee.melee.windupDuration, 0.35);
  assert.equal(melee.melee.stepWeight, 1.35);
  for (let i = 0; i < 45; i++) openBots.update(DT, player);
  assert.ok(steps.some(s => s.kind === 'melee' && s.speed > 6.0), 'melee runner should emit heavier footstep speed');
  melee.alive = false;

  // 4. Boss phase 3: volley followed by 2.0s vulnerable window with zero firing
  openBots.spawnActor(boss3, { id: 'boss-3', kind: 'boss', team: 'enemy', hp: 2600, weapon: 'rifle', place: 'here' }, player);
  boss3.x = 0; boss3.z = -5; boss3.yaw = 0; boss3.shield = 0;
  assert.equal(boss3.boss.phase, 3);
  assert.equal(boss3.boss.mode, 'volley');
  for (let i = 0; i < 105; i++) openBots.update(DT, player); // 1.75s -> enters 2s vulnerable window
  assert.equal(boss3.boss.mode, 'vulnerable', 'boss phase 3 must enter vulnerable window after volley');
  const bossShotsAtVuln = shots.filter(s => s.actor === boss3).length;
  for (let i = 0; i < 90; i++) openBots.update(DT, player); // 1.5s inside 2.0s window
  assert.equal(boss3.boss.mode, 'vulnerable');
  assert.equal(shots.filter(s => s.actor === boss3).length, bossShotsAtVuln, 'boss must not fire during vulnerable window');
  for (let i = 0; i < 45; i++) openBots.update(DT, player); // > 2.0s total
  assert.equal(boss3.boss.mode, 'volley', 'boss phase 3 returns to volley after vulnerable window');

  // 5. Boss phase 2: laser sweep is blocked by solid cover wall between boss and player
  const wallShots = [];
  const wallTelegraphs = [];
  const walledBots = createBots({
    scene: new Scene(),
    map: walledMap,
    pool: makeRigPool(2),
    count: 2,
    rules,
    onShot: ev => wallShots.push(ev),
    onTelegraph: ev => wallTelegraphs.push(ev),
  });
  t.after(() => walledBots.dispose());
  for (const a of walledBots.actors) a.alive = false;

  const boss2 = walledBots.actors[0];
  walledBots.spawnActor(boss2, { id: 'boss-2', kind: 'boss', team: 'enemy', hp: 2600, weapon: 'rifle', place: 'here' }, player);
  boss2.x = 0; boss2.z = -6; boss2.yaw = 0; boss2.shield = 0;
  boss2.focus = player;
  boss2.boss.timer = 0.05; // trigger telegraph -> sweep immediately

  let sawBlockedSweep = false;
  for (let i = 0; i < 160; i++) {
    boss2.focus = player;
    walledBots.update(DT, player);
    if (boss2.boss.mode === 'sweep' && boss2.aimBeam?.active) {
      assert.ok(boss2.aimBeam.to.z <= 0.6, `sweep beam must stop at cover wall, got z=${boss2.aimBeam.to.z}`);
      sawBlockedSweep = true;
    }
  }
  assert.equal(sawBlockedSweep, true, 'boss phase 2 must run sweeping laser');
  assert.ok(wallTelegraphs.some(ev => ev.kind === 'boss-sweep'), 'boss phase 2 sweep must emit telegraph');
  assert.equal(wallShots.filter(s => s.target === player && s.hit).length, 0, 'cover wall must completely block boss sweep');
});

test('run-menu pure view reflects marks, unlock prices, heat cap, daily seed, and saved state', () => {
  const storage = makeMemoryStorage();
  const initial = buildRunMenuView({ storage, dateStr: '2026-12-23', locale: 'zh' });
  assert.equal(initial.marks, 0);
  assert.equal(initial.maxHeat, 0);
  assert.equal(initial.hasSave, false);
  assert.equal(initial.unlockable.length, 10);
  assert.ok(initial.unlockable.every(item => !item.owned && !item.canBuy));
  assert.ok(Number.isSafeInteger(initial.dailySeed));

  saveProgress(storage, { marks: 100, heat: 3, unlocked: [...PERK_IDS.slice(0, 14)] });
  const rich = buildRunMenuView({ storage, dateStr: '2026-12-23', locale: 'en' });
  assert.equal(rich.marks, 100);
  assert.equal(rich.maxHeat, 3);
  assert.ok(rich.unlockable.some(item => item.price <= 100 && item.canBuy));
  assert.ok(rich.unlockable.some(item => item.price > 100 && !item.canBuy));
});
