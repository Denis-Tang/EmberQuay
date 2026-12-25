import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Object3D, Scene } from 'three';
import { createBots } from '../src/bots.js';
import { DISTRICT_IDS, loadDistrict } from '../src/districts.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { createModeHost } from '../src/modes/host.js';
import infection from '../src/modes/infection.js';
import { loadLanWorld } from '../server/lan-world.mjs';

const SEEDS = [11, 29, 42, 73, 108];
const DT = 1 / 20;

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
    return {
      root,
      skull,
      muzzle,
      frame: 1,
      tall: 1,
      pose() {},
      collapse() {},
      setInfected() {},
    };
  });
  return { group, rigs, ensure() { return rigs; }, flashMeshes: [], dispose() {} };
}

function makeStored() {
  return {
    rifle: { ammo: LAN_WEAPONS.rifle.capacity, reserve: LAN_WEAPONS.rifle.spare },
    sniper: { ammo: LAN_WEAPONS.sniper.capacity, reserve: LAN_WEAPONS.sniper.spare },
    pistol: { ammo: LAN_WEAPONS.pistol.capacity, reserve: LAN_WEAPONS.pistol.spare },
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function runIdleMatch(district, world, defaultSpawn, seed) {
  const scene = new Scene();
  const pool = makeRigPool(9);
  const player = {
    id: 'player',
    name: '你',
    x: defaultSpawn.x,
    y: 0,
    z: defaultSpawn.z,
    yaw: defaultSpawn.yaw ?? 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    team: null,
    kind: 'soldier',
    crouch: 0,
    invulnerable: false,
  };
  const weaponState = {
    weapon: 'rifle',
    primary: 'rifle',
    stored: makeStored(),
    ammo: LAN_WEAPONS.rifle.capacity,
    reserve: LAN_WEAPONS.rifle.spare,
    reloadFor: 0,
    equipFor: 0,
    sniperCooldown: 0,
  };

  const rounds = [];
  let roundTotal = 0;
  let roundCombat = 0;
  let bots = null;
  let host = null;

  bots = createBots({
    scene,
    map: world,
    pool,
    count: 9,
    difficulty: 'standard',
    seed: (seed ^ 0x51a7) >>> 0,
    onShot({ actor, target, hit, head, damage, from, to }) {
      if (hit && target === player && host) {
        const dist = from && to ? from.distanceTo(to) : 5;
        const res = host.applyPlayerDamage({
          amount: damage,
          attacker: actor,
          weapon: 'rifle',
          head: Boolean(head),
          distance: dist,
          playerSpeed: 0,
        });
        if (res.downed) player.alive = false;
      }
    },
    onKill({ victim, killer, head, weapon }) {
      host?.reportDown({
        victim,
        killer,
        weapon: weapon ?? (killer?.melee ? 'knife' : 'rifle'),
        head: Boolean(head),
      });
    },
    onMeleeHit({ attacker, victim, weapon = 'knife', damage = 25, distance = 0 }) {
      if (victim === player && host) {
        const res = host.applyPlayerDamage({
          amount: damage,
          attacker,
          weapon,
          head: false,
          distance,
          playerSpeed: 0,
        });
        if (res.downed) player.alive = false;
      }
    },
  });

  const actors = [
    { id: player.id, name: player.name },
    ...bots.actors.map((a) => ({ id: a.id, name: a.name })),
  ];

  // 按玩法发出的指令认回合结局；提示文案有多条，会随文案池变化。
  const tracked = {
    ...infection,
    reduce(state, event) {
      const step = infection.reduce(state, event);
      for (const { type, key } of step.commands) {
        if (type !== 'notice' || (key !== 'infection.dawn' && key !== 'infection.overrun')) continue;
        rounds.push({
          district,
          seed,
          outcome: key === 'infection.dawn' ? 'dawn' : 'overrun',
          totalSeconds: roundTotal,
          combatSeconds: roundCombat,
        });
        roundTotal = 0;
        roundCombat = 0;
      }
      return step;
    },
  };

  host = createModeHost({
    mode: tracked,
    options: {
      seed,
      district,
      primary: 'rifle',
      difficulty: 'standard',
      actors,
    },
    getPlayer: () => player,
    getBots: () => bots,
    getDefaultSpawn: () => ({ x: defaultSpawn.x, z: defaultSpawn.z, yaw: defaultSpawn.yaw ?? 0 }),
    getWeaponState: () => weaponState,
    applyWeaponState(patch) {
      if (patch.primary !== undefined) weaponState.primary = patch.primary;
      if (patch.weapon !== undefined) weaponState.weapon = patch.weapon;
      if (patch.ammo !== undefined) weaponState.ammo = patch.ammo;
      if (patch.reserve !== undefined) weaponState.reserve = patch.reserve;
      if (patch.reloadFor !== undefined) weaponState.reloadFor = patch.reloadFor;
      if (patch.equipFor !== undefined) weaponState.equipFor = patch.equipFor;
      if (patch.sniperCooldown !== undefined) weaponState.sniperCooldown = patch.sniperCooldown;
    },
    onPlayerSpawn(pos, { hp } = {}) {
      player.x = pos.x;
      player.y = 0;
      player.z = pos.z;
      player.yaw = pos.yaw ?? 0;
      player.alive = true;
      if (hp !== undefined) {
        player.maxHp = Math.max(player.maxHp ?? 100, hp);
        player.hp = hp;
      }
    },
  });

  try {
    host.start();
    let elapsed = 0;
    const maxSeconds = 480;
    while (!host.finished && elapsed < maxSeconds) {
      const wasCombat = host.state.phase === 'combat';
      roundTotal += DT;
      if (wasCombat) roundCombat += DT;
      bots.update(DT, player);
      host.tick(DT);
      elapsed += DT;
    }
    assert.equal(host.finished, true, `${district} seed=${seed}: match did not finish`);
    assert.equal(rounds.length, 3, `${district} seed=${seed}: expected 3 rounds`);
    return rounds;
  } finally {
    host.dispose();
    bots.dispose();
  }
}

test('infection pace across all real maps (5 seeds each, idle player, standard difficulty)', async (t) => {
  assert.ok(DISTRICT_IDS.length >= 6, 'expected at least 6 real districts');
  const allRounds = [];

  for (const id of DISTRICT_IDS) {
    const world = await loadLanWorld(id);
    const { defaultSpawn } = await loadDistrict(id);
    const spawn = defaultSpawn && !world.blocked(defaultSpawn.x, defaultSpawn.z, 0.31)
      ? defaultSpawn
      : world.spawnPoints[0];
    assert.ok(spawn && !world.blocked(spawn.x, spawn.z, 0.31), `${id}: invalid defaultSpawn`);

    const mapRounds = [];
    for (const seed of SEEDS) {
      const rounds = runIdleMatch(id, world, spawn, seed);
      mapRounds.push(...rounds);
      allRounds.push(...rounds);
    }
    const mapMedTotal = median(mapRounds.map((r) => r.totalSeconds));
    const mapMedCombat = median(mapRounds.map((r) => r.combatSeconds));
    const mapDawn = mapRounds.filter((r) => r.outcome === 'dawn').length;
    const mapShort = mapRounds.filter((r) => r.totalSeconds < 20).length;
    t.diagnostic(
      `${id}: rounds=${mapRounds.length}, medianTotal=${mapMedTotal.toFixed(1)}s, medianCombat=${mapMedCombat.toFixed(1)}s, ` +
      `survivorWin=${(100 * mapDawn / mapRounds.length).toFixed(1)}%, short(<20s)=${mapShort}`,
    );
  }

  const totalCount = allRounds.length;
  const expectedTotal = DISTRICT_IDS.length * SEEDS.length * 3;
  assert.equal(totalCount, expectedTotal, `${expectedTotal} total rounds`);

  const medTotal = median(allRounds.map((r) => r.totalSeconds));
  const medCombat = median(allRounds.map((r) => r.combatSeconds));
  const dawnCount = allRounds.filter((r) => r.outcome === 'dawn').length;
  const survivorWinRate = dawnCount / totalCount;
  const shortCount = allRounds.filter((r) => r.totalSeconds < 20).length;
  const shortRate = shortCount / totalCount;

  t.diagnostic(
    `ALL ${DISTRICT_IDS.length} MAPS (${totalCount} rounds): medianTotal=${medTotal.toFixed(1)}s, medianCombat=${medCombat.toFixed(1)}s, ` +
    `survivorWin=${(survivorWinRate * 100).toFixed(1)}% (${dawnCount}/${totalCount}), ` +
    `short(<20s)=${(shortRate * 100).toFixed(1)}% (${shortCount}/${totalCount})`,
  );

  assert.ok(
    medTotal >= 45 && medTotal <= 120,
    `median round duration ${medTotal.toFixed(1)}s out of [45, 120]s`,
  );
  assert.ok(
    survivorWinRate >= 0.30 && survivorWinRate <= 0.60,
    `survivor win rate ${(survivorWinRate * 100).toFixed(1)}% out of [30%, 60%]`,
  );
  assert.ok(
    shortRate <= 0.10,
    `short rounds (<20s) ${(shortRate * 100).toFixed(1)}% exceeds 10%`,
  );
});
