import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Object3D, Scene } from 'three';
import { createBots } from '../src/bots.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import arsenal, { ROUND_SECONDS } from '../src/modes/arsenal.js';
import { createModeHost } from '../src/modes/host.js';
import { collisionWorld } from '../src/world-kit.js';

const bounds = { minX: -12, maxX: 12, minZ: -12, maxZ: 12 };
const spawnPoints = [
  [-7, 0], [7, 0], [0, -7], [0, 7], [-5, 5], [5, -5], [-5, -5], [5, 5],
].map(([x, z]) => ({ x, z, yaw: 0 }));
const map = { bounds, spawnPoints, ...collisionWorld([], bounds) };
const DT = 1 / 30;

function makeRigPool(count) {
  const group = new Group();
  const rigs = Array.from({ length: count }, () => {
    const root = new Group();
    const skull = new Object3D();
    const muzzle = new Object3D();
    skull.position.y = 1.61;
    muzzle.position.set(0, 1.42, 0.4);
    root.add(skull, muzzle);
    group.add(root);
    return { root, skull, muzzle, frame: 1, tall: 1, pose() {}, collapse() {} };
  });
  return { group, rigs };
}

function createArsenalSession(t, { botCount = 5, seed = 42 } = {}) {
  const player = {
    id: 'player',
    name: '你',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    crouch: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    shield: 0,
    invulnerable: 0,
    spawnProtected: 0,
  };

  const stored = {
    rifle: { ammo: LAN_WEAPONS.rifle.capacity, reserve: LAN_WEAPONS.rifle.spare },
    sniper: { ammo: LAN_WEAPONS.sniper.capacity, reserve: LAN_WEAPONS.sniper.spare },
    pistol: { ammo: LAN_WEAPONS.pistol.capacity, reserve: LAN_WEAPONS.pistol.spare },
  };
  const weaponState = {
    weapon: 'sniper',
    primary: 'sniper',
    stored,
    ammo: LAN_WEAPONS.sniper.capacity,
    reserve: LAN_WEAPONS.sniper.spare,
  };

  const weaponHistory = [];
  let finishResult = null;
  let playerDeaths = 0;
  let playerRespawns = 0;
  let meleeConversions = 0;
  let host = null;

  const bots = createBots({
    scene: new Scene(),
    map,
    pool: makeRigPool(botCount),
    count: botCount,
    seed,
    onShot({ target, hit, head, damage, actor, from, to }) {
      if (!hit || target !== player || !host || host.finished) return;
      const dist = from && to ? from.distanceTo(to) : 0;
      const res = host.applyPlayerDamage({
        amount: damage,
        attacker: actor,
        weapon: 'rifle',
        head,
        distance: dist,
        playerSpeed: 0,
      });
      if (res.downed) {
        player.alive = false;
        playerDeaths++;
      }
    },
    onKill({ victim, killer, head, weapon }) {
      if (!host || host.finished) return;
      host.reportDown({ victim, killer, weapon: weapon ?? 'rifle', head: Boolean(head) });
    },
  });
  t.after(() => bots.dispose());

  bots.setMeleeHit((event) => {
    if (event.victim !== player || !host || host.finished) return;
    const res = host.applyPlayerDamage({
      amount: event.damage,
      attacker: event.attacker,
      weapon: 'knife',
      head: false,
      distance: event.distance ?? 0,
      playerSpeed: 0,
    });
    if (res.downed) {
      player.alive = false;
      playerDeaths++;
    }
  });

  const actors = [
    { id: 'player', name: '你' },
    ...bots.actors.map((b) => ({ id: b.id, name: b.name })),
  ];

  host = createModeHost({
    mode: arsenal,
    options: {
      seed,
      district: 'harbor',
      primary: 'sniper',
      difficulty: 'standard',
      actors,
    },
    getPlayer: () => player,
    getBots: () => bots,
    getDefaultSpawn: () => ({ x: 0, z: 0, yaw: 0 }),
    getWeaponState: () => weaponState,
    applyWeaponState(patch) {
      if (patch.weapon !== undefined) {
        weaponState.weapon = patch.weapon;
        weaponHistory.push(patch.weapon);
      }
      if (patch.primary !== undefined) weaponState.primary = patch.primary;
      if (patch.ammo !== undefined) weaponState.ammo = patch.ammo;
      if (patch.reserve !== undefined) weaponState.reserve = patch.reserve;
    },
    onPlayerSpawn(pos) {
      player.x = pos.x;
      player.z = pos.z;
      player.yaw = pos.yaw ?? 0;
      player.alive = true;
      playerRespawns++;
    },
    onActorVisual(bot, kind) {
      if (kind === 'melee') meleeConversions++;
    },
    onFinish(result) {
      finishResult = result;
    },
  });
  t.after(() => host.dispose());

  host.start();

  return {
    player,
    bots,
    host,
    weaponState,
    weaponHistory,
    get finishResult() { return finishResult; },
    get playerDeaths() { return playerDeaths; },
    get playerRespawns() { return playerRespawns; },
    get meleeConversions() { return meleeConversions; },
  };
}

test('arsenal headless full match: idle player finishes cleanly without stalling', (t) => {
  const sim = createArsenalSession(t, { botCount: 5, seed: 42 });
  assert.equal(sim.weaponState.weapon, 'rifle', 'start overrides selected primary to rifle');
  assert.equal(sim.host.canEquip('rifle'), true);
  assert.equal(sim.host.canEquip('knife'), true);
  assert.equal(sim.host.canEquip('sniper'), false, 'manual primary switching must stay locked');

  const maxSteps = Math.ceil((ROUND_SECONDS + 5) / DT);
  let elapsed = 0;
  let steps = 0;
  for (; steps < maxSteps && !sim.host.finished; steps++) {
    sim.bots.update(DT, sim.player);
    sim.host.tick(DT);
    elapsed += DT;
  }

  assert.equal(sim.host.finished, true, `match did not finish within ${elapsed.toFixed(1)}s`);
  assert.ok(elapsed <= ROUND_SECONDS + DT * 2, `elapsed ${elapsed.toFixed(2)}s exceeded match cap`);
  assert.ok(sim.finishResult, 'onFinish callback must fire');
  assert.equal(sim.finishResult.ranks.length, 6);
  assert.equal(sim.finishResult.winner, sim.finishResult.ranks[0].id);
  assert.ok(sim.playerDeaths > 0, 'idle player should take fire and die at least once');
  assert.ok(sim.playerRespawns > 0, 'downed idle player must respawn');

  const hud = sim.host.hud();
  assert.ok(hud && Array.isArray(hud.lines) && Array.isArray(hud.ranks));
  assert.ok(Number.isFinite(hud.clock) && hud.clock >= 0);

  // Ticking after finish must stay silent and safe.
  const prevResult = sim.finishResult;
  sim.host.tick(DT);
  assert.equal(sim.finishResult, prevResult);
});

test('arsenal headless full match: strong player climbs all stages and wins early by knife', (t) => {
  const sim = createArsenalSession(t, { botCount: 5, seed: 99 });
  assert.equal(sim.weaponState.weapon, 'rifle');

  const maxSteps = Math.ceil((ROUND_SECONDS + 5) / DT);
  let elapsed = 0;
  let attackCooldown = 0.25;

  for (let steps = 0; steps < maxSteps && !sim.host.finished; steps++) {
    sim.bots.update(DT, sim.player);

    if (sim.player.alive) {
      attackCooldown -= DT;
      if (attackCooldown <= 0) {
        const target = sim.bots.actors.find((b) => b.alive && !(b.shield > 0));
        if (target) {
          const weapon = sim.weaponState.weapon;
          if (weapon === 'knife') {
            sim.player.x = target.x;
            sim.player.z = target.z;
          }
          // Strong player lands headshots reliably when using rifle.
          const head = weapon === 'rifle';
          sim.bots.hurt(target, 150, sim.player, head, undefined, weapon);
          attackCooldown = 0.25;
        }
      }
    }

    sim.host.tick(DT);
    elapsed += DT;
  }

  assert.equal(sim.host.finished, true, 'strong player match must finish');
  assert.ok(elapsed < ROUND_SECONDS, `strong player should win before timeout (took ${elapsed.toFixed(2)}s)`);
  assert.ok(sim.finishResult, 'onFinish callback must fire');
  assert.equal(sim.finishResult.winner, 'player');
  assert.equal(sim.finishResult.ranks[0].id, 'player');
  assert.deepEqual(
    sim.weaponHistory,
    ['rifle', 'sniper', 'pistol', 'rifle', 'knife'],
    'player must progress through all five arsenal weapons in order',
  );
  assert.equal(sim.host.canEquip('knife'), true);
  assert.equal(sim.host.canEquip('rifle'), false, 'final stage locks player to knife');
});
