import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { createBots, createBotPool, buildNavigation } from '../src/bots.js';
import { createBotModelKit } from '../src/bot-model.js';
import { LAN_WEAPONS } from '../src/lan-movement.js';
import { createModeHost } from '../src/modes/host.js';
import infection from '../src/modes/infection.js';
import { createMeleeState, stepMelee } from '../src/modes/melee.js';
import { modeText } from '../src/modes/strings.js';
import { STORY } from '../src/run/story.js';
import { loadLanWorld } from '../server/lan-world.mjs';

function linearToSrgb(c) {
  const v = Math.max(0, c);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function measureModelVisuals(root) {
  root.updateMatrixWorld(true);
  let verts = 0;
  let emissiveVerts = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;
  root.traverseVisible((obj) => {
    if (!obj.isMesh) return;
    const col = obj.geometry?.attributes?.color;
    const fin = obj.geometry?.attributes?.botFinish;
    if (!col || !fin) return;
    for (let i = 0; i < col.count; i++) {
      verts++;
      const r = linearToSrgb(col.getX(i));
      const g = linearToSrgb(col.getY(i));
      const b = linearToSrgb(col.getZ(i));
      sumR += r;
      sumG += g;
      sumB += b;
      sumLuma += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (fin.getW(i) > 0.01) emissiveVerts++;
    }
  });
  const n = Math.max(1, verts);
  return {
    verts,
    emissiveVerts,
    meanR: sumR / n,
    meanG: sumG / n,
    meanB: sumB / n,
    meanLuma: sumLuma / n,
  };
}

function makeStored() {
  return {
    rifle: { ammo: LAN_WEAPONS.rifle.capacity, reserve: LAN_WEAPONS.rifle.spare },
    sniper: { ammo: LAN_WEAPONS.sniper.capacity, reserve: LAN_WEAPONS.sniper.spare },
    pistol: { ammo: LAN_WEAPONS.pistol.capacity, reserve: LAN_WEAPONS.pistol.spare },
  };
}

function runHeadlessMatch(world, { seed = 42, mode = 'idle', dt = 1 / 20 } = {}) {
  const scene = new Scene();
  const pool = createBotPool(9);
  const player = {
    id: 'player',
    name: '你',
    x: world.spawnPoints[0].x,
    y: 0,
    z: world.spawnPoints[0].z,
    yaw: world.spawnPoints[0].yaw ?? 0,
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
  const notices = [];
  let finishedResult = null;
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
      host?.reportDown({ victim, killer, weapon: weapon ?? (killer?.melee ? 'knife' : 'rifle'), head: Boolean(head) });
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

  host = createModeHost({
    mode: infection,
    options: {
      seed,
      district: 'harbor',
      primary: 'rifle',
      difficulty: 'standard',
      actors,
    },
    getPlayer: () => player,
    getBots: () => bots,
    getDefaultSpawn: () => ({ x: world.spawnPoints[0].x, z: world.spawnPoints[0].z, yaw: world.spawnPoints[0].yaw ?? 0 }),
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
    onActorVisual(actor, kind) {
      actor.model?.setInfected?.(kind === 'infected');
    },
    onNotice(text) {
      notices.push(text);
    },
    onFinish(result) {
      finishedResult = result;
    },
  });

  try {
    host.start();

    let playerConvertedTimes = 0;
    let playerInfectedRounds = 0;
    let prevRole = 'survivor';
    let prevRound = 1;
    let actionCooldown = 0;
    let simulatedSeconds = 0;
    let maxInfectedVisual = 0;
    const maxSeconds = 480;

    while (!host.finished && simulatedSeconds < maxSeconds) {
      const stateBefore = host.state;
      if (stateBefore.round !== prevRound) {
        prevRound = stateBefore.round;
        prevRole = 'survivor';
        assert.equal(player.meleeOnly, false, `round ${prevRound}: player meleeOnly must reset`);
        assert.equal(weaponState.weapon, 'rifle', `round ${prevRound}: player weapon must reset to rifle`);
        assert.equal(host.canEquip('rifle'), true, `round ${prevRound}: player must be able to equip rifle`);
        for (const a of bots.actors) {
          assert.equal(a.model.isInfected(), false, `round ${prevRound}: ${a.id} visual must reset`);
          assert.equal(a.melee, null, `round ${prevRound}: ${a.id} melee AI must reset`);
        }
      }

      if (mode === 'strong' && player.alive && stateBefore.phase === 'combat') {
        actionCooldown = Math.max(0, actionCooldown - dt);
        const enemies = bots.actors.filter((a) => a.alive && !host.isAlly(player, a));
        if (enemies.length > 0) {
          enemies.sort((u, v) => Math.hypot(u.x - player.x, u.z - player.z) - Math.hypot(v.x - player.x, v.z - player.z));
          const target = enemies[0];
          const dx = target.x - player.x;
          const dz = target.z - player.z;
          const dist = Math.hypot(dx, dz);

          if (player.meleeOnly) {
            // Chase closest survivor aggressively and slash when in reach.
            if (dist > 1.35) {
              const step = Math.min(dist - 1.2, 5.35 * (player.speedScale ?? 1.1) * dt);
              const nx = player.x + (dx / dist) * step;
              const nz = player.z + (dz / dist) * step;
              if (!world.blocked(nx, nz, 0.34)) {
                player.x = nx;
                player.z = nz;
              } else {
                // Follow navigation grid around obstacles.
                const path = bots.navigation.route(player.x, player.z, { x: target.x, z: target.z });
                const wp = path[1] ?? path[0];
                if (wp) {
                  const wx = wp.x - player.x;
                  const wz = wp.z - player.z;
                  const wd = Math.hypot(wx, wz) || 1;
                  const mx = player.x + (wx / wd) * step;
                  const mz = player.z + (wz / wd) * step;
                  if (!world.blocked(mx, mz, 0.34)) {
                    player.x = mx;
                    player.z = mz;
                  }
                }
              }
            }
            if (Math.hypot(target.x - player.x, target.z - player.z) <= 2.1 && actionCooldown <= 0) {
              actionCooldown = 0.45;
              bots.hurt(target, 45, player, false, undefined, 'knife');
            }
          } else {
            // Strong survivor: pursue line of sight and land accurate rifle headshots.
            const hasSight = bots.canSee(player.x, 1.55, player.z, target.x, 1.5, target.z);
            if (!hasSight && dist > 2.5) {
              const path = bots.navigation.route(player.x, player.z, { x: target.x, z: target.z });
              const wp = path[1] ?? path[0];
              if (wp) {
                const wx = wp.x - player.x;
                const wz = wp.z - player.z;
                const wd = Math.hypot(wx, wz) || 1;
                const step = 5.35 * dt;
                const mx = player.x + (wx / wd) * step;
                const mz = player.z + (wz / wd) * step;
                if (!world.blocked(mx, mz, 0.34)) {
                  player.x = mx;
                  player.z = mz;
                }
              }
            } else if (hasSight && actionCooldown <= 0) {
              actionCooldown = 0.14;
              const dmg = host.computeDamage({
                attacker: player,
                victim: target,
                weapon: 'rifle',
                head: true,
                distance: dist,
                baseDamage: 120,
              });
              bots.hurt(target, dmg, player, true, undefined, 'rifle');
            }
          }
        }
      }

      bots.update(dt, player);
      host.tick(dt);
      simulatedSeconds += dt;

      for (const a of bots.actors) {
        assert.ok(Number.isFinite(a.x) && Number.isFinite(a.z), `NaN position on ${a.id}`);
      }
      assert.ok(Number.isFinite(player.x) && Number.isFinite(player.z), 'NaN position on player');

      const infectedVisualCount = bots.actors.filter((a) => a.model?.isInfected?.()).length;
      if (infectedVisualCount > maxInfectedVisual) maxInfectedVisual = infectedVisualCount;

      const playerActor = host.state.actors.find((a) => a.id === 'player');
      if (playerActor && playerActor.role === 'infected' && prevRole === 'survivor') {
        playerInfectedRounds++;
        if (!playerActor.isMother) playerConvertedTimes++;
        assert.equal(player.meleeOnly, true, 'infected player must be melee-only');
        assert.equal(weaponState.weapon, 'knife', 'infected player must switch to knife');
        assert.equal(host.canEquip('rifle'), false, 'infected player cannot equip rifle');
        assert.equal(host.canEquip('knife'), true, 'infected player can equip knife');
      }
      if (playerActor) prevRole = playerActor.role;
    }

    return {
      finished: host.finished,
      simulatedSeconds,
      result: finishedResult,
      notices,
      playerConvertedTimes,
      playerInfectedRounds,
      maxInfectedVisual,
      finalState: host.state,
      finalPlayer: { ...player },
      finalWeaponState: { ...weaponState },
      hostCanEquipRifle: host.canEquip('rifle'),
    };
  } finally {
    host.dispose();
    bots.dispose();
    pool.dispose();
  }
}

test('infection story notices resolve from src/run/story.js and respect survivor-only visibility', () => {
  for (const slot of ['start', 'firstTurn', 'lastSurvivor', 'dawn', 'overrun']) {
    const key = `infection.${slot}`;
    const expected = STORY.infection[slot][0];
    assert.equal(modeText(key, null, 'zh'), expected.zh, `${key} zh`);
    assert.equal(modeText(key, null, 'en'), expected.en, `${key} en`);
  }

  const actors = ['player', ...Array.from({ length: 9 }, (_, i) => `bot-${i + 1}`)].map((id) => ({ id, name: id }));
  const dt = 1 / 16;

  // Find one seed where player is survivor and one where player is mother in round 1.
  let checkedSurvivor = false;
  let checkedMother = false;
  for (let seed = 1; seed <= 64 && (!checkedSurvivor || !checkedMother); seed++) {
    let state = infection.create({ seed, district: 'harbor', primary: 'rifle', difficulty: 'standard', actors });
    const startRes = infection.reduce(state, { type: 'start' });
    state = startRes.state;
    assert.ok(startRes.commands.some((c) => c.type === 'notice' && c.key === 'infection.start'));

    let turnCmds = [];
    for (let i = 0; i < 12 * 16; i++) {
      const res = infection.reduce(state, { type: 'tick', dt });
      state = res.state;
      turnCmds = res.commands;
    }
    const mothers = turnCmds.filter((c) => c.type === 'convert').map((c) => c.id);
    const hasFirstTurn = turnCmds.some((c) => c.type === 'notice' && c.key === 'infection.firstTurn');
    const playerIsMother = mothers.includes('player');
    assert.equal(hasFirstTurn, !playerIsMother, 'firstTurn must only show when player is still a survivor');

    const humans = actors.map((a) => a.id).filter((id) => !mothers.includes(id));
    if (!playerIsMother && !checkedSurvivor) {
      checkedSurvivor = true;
      const otherHumans = humans.filter((id) => id !== 'player');
      let lastCmds = [];
      for (const id of otherHumans) {
        const res = infection.reduce(state, { type: 'hit', attacker: mothers[0], victim: id, weapon: 'knife' });
        state = res.state;
        lastCmds = res.commands;
      }
      assert.ok(
        lastCmds.some((c) => c.type === 'notice' && c.key === 'infection.lastSurvivor'),
        'lastSurvivor must show when player is the sole remaining survivor',
      );
    } else if (playerIsMother && !checkedMother) {
      checkedMother = true;
      let sawLastSurvivor = false;
      for (const id of humans.slice(0, -1)) {
        const res = infection.reduce(state, { type: 'hit', attacker: mothers[0], victim: id, weapon: 'knife' });
        state = res.state;
        if (res.commands.some((c) => c.type === 'notice' && c.key === 'infection.lastSurvivor')) {
          sawLastSurvivor = true;
        }
      }
      assert.equal(sawLastSurvivor, false, 'lastSurvivor must not show when player is infected');
    }
  }
  assert.ok(checkedSurvivor && checkedMother, 'checked both survivor and mother openings');
});

test('infected bot model uses matte non-emissive body color, hides rifle, hunches posture, and restores cleanly', (t) => {
  const kit = createBotModelKit();
  t.after(() => kit.dispose());

  for (let i = 0; i < 3; i++) {
    const model = kit.create(i);
    model.pose({ gait: 0.7, stride: 0.5 });
    const baseStats = measureModelVisuals(model.root);
    const chest = model.root.getObjectByName('rib cage');
    const uprightChestX = chest.rotation.x;

    model.setInfected(true);
    model.pose({ gait: 0.7, stride: 0.5, weapon: 'knife', infected: true });
    const infectedStats = measureModelVisuals(model.root);
    const hunchedChestX = chest.rotation.x;

    assert.equal(model.isInfected(), true);
    assert.equal(infectedStats.emissiveVerts, 0, `${model.archetype}: infected model must not glow`);
    assert.ok(
      infectedStats.meanLuma >= 0.22 && infectedStats.meanLuma <= 0.52,
      `${model.archetype}: infected luma ${infectedStats.meanLuma.toFixed(3)} out of readable matte range`,
    );
    assert.ok(
      infectedStats.meanB > infectedStats.meanG * 1.25 && infectedStats.meanR > infectedStats.meanG * 1.15,
      `${model.archetype}: infected tint should be distinctly violet-plum (rgb=${infectedStats.meanR.toFixed(2)},${infectedStats.meanG.toFixed(2)},${infectedStats.meanB.toFixed(2)})`,
    );
    assert.ok(
      hunchedChestX > uprightChestX + 0.20,
      `${model.archetype}: infected torso must hunch forward (${hunchedChestX.toFixed(3)} vs ${uprightChestX.toFixed(3)})`,
    );

    const gun = model.root.getObjectByName('Original field carbine and articulated grip contacts');
    assert.equal(gun.visible, false, `${model.archetype}: rifle must hide when infected`);

    model.setInfected(false);
    model.pose({ gait: 0.7, stride: 0.5 });
    const restoredStats = measureModelVisuals(model.root);
    assert.equal(model.isInfected(), false);
    assert.equal(gun.visible, true, `${model.archetype}: rifle must return when restored`);
    assert.equal(restoredStats.emissiveVerts, baseStats.emissiveVerts, `${model.archetype}: emissive restored`);
    assert.ok(Math.abs(restoredStats.meanLuma - baseStats.meanLuma) < 1e-4, `${model.archetype}: luma restored`);
  }
});

test('solo bot model creates knife and offhand glove on demand for melee bots and restores rifle cleanly', (t) => {
  const kit = createBotModelKit();
  t.after(() => kit.dispose());

  for (let i = 0; i < 3; i++) {
    const model = kit.create(i, { remote: false });
    const gun = model.root.getObjectByName('Original field carbine and articulated grip contacts');
    assert.equal(gun.visible, true, `${model.archetype}: gun visible by default`);
    assert.equal(model.root.getObjectByName('Remote field knife and grip'), undefined, `${model.archetype}: knife lazy before use`);
    assert.equal(model.root.getObjectByName('Relaxed free glove'), undefined, `${model.archetype}: free glove lazy before use`);

    model.pose({ weapon: 'knife', gait: 0.6, stride: 0.4, slash: 0.5 });
    const knife = model.root.getObjectByName('Remote field knife and grip');
    const offhand = model.root.getObjectByName('Relaxed free glove');
    assert.ok(knife && offhand, `${model.archetype}: knife and offhand created on demand`);
    assert.equal(gun.visible, false, `${model.archetype}: gun hidden while wielding knife`);
    assert.equal(knife.visible, true, `${model.archetype}: knife visible while wielding knife`);
    assert.equal(offhand.visible, true, `${model.archetype}: offhand glove visible while wielding knife`);

    model.pose({ weapon: 'rifle', gait: 0.2, stride: 0 });
    assert.equal(gun.visible, true, `${model.archetype}: gun restored on rifle swap`);
    assert.equal(knife.visible, false, `${model.archetype}: knife hidden on rifle swap`);
    assert.equal(offhand.visible, false, `${model.archetype}: offhand glove hidden on rifle swap`);
  }
});

test('headless full match (idle player): real createModeHost + createBots finishes cleanly across 3 rounds', async (t) => {
  const world = await loadLanWorld('harbor');
  const run = runHeadlessMatch(world, { seed: 42, mode: 'idle', dt: 1 / 20 });
  assert.equal(run.finished, true, 'idle-player match must finish');
  assert.ok(run.simulatedSeconds <= 451, `match exceeded 3-round budget: ${run.simulatedSeconds.toFixed(1)}s`);
  assert.ok(run.result && Array.isArray(run.result.ranks) && run.result.ranks.length === 10, '10 ranked actors');
  for (let i = 1; i < run.result.ranks.length; i++) {
    assert.ok(run.result.ranks[i - 1].score >= run.result.ranks[i].score, 'descending rank scores');
  }
  assert.ok(run.maxInfectedVisual >= 2, 'infected visuals applied to real bot models');
  assert.ok(run.notices.length >= 4, 'story notices emitted across 3 rounds');
  for (const text of run.notices) {
    assert.ok(typeof text === 'string' && text.length > 0 && !text.startsWith('infection.'), `resolved story text: ${text}`);
  }
  t.diagnostic(`idle match: ${run.simulatedSeconds.toFixed(1)}s, winner=${run.result.winner}, topScore=${run.result.ranks[0].score}, playerConverted=${run.playerConvertedTimes}, notices=${run.notices.length}`);
});

test('headless full match (strong player): real createModeHost + createBots finishes quickly with player winning', async (t) => {
  const world = await loadLanWorld('harbor');
  const run = runHeadlessMatch(world, { seed: 108, mode: 'strong', dt: 1 / 20 });
  assert.equal(run.finished, true, 'strong-player match must finish');
  assert.ok(run.simulatedSeconds < 300, `strong player should end rounds early: ${run.simulatedSeconds.toFixed(1)}s`);
  assert.ok(run.result && run.result.ranks.length === 10, '10 ranked actors');
  assert.equal(run.result.winner, 'player', 'strong player should win overall');
  const playerRow = run.result.ranks.find((r) => r.id === 'player');
  assert.ok(playerRow.score >= 10, `expected high player score, got ${playerRow.score}`);
  t.diagnostic(`strong match: ${run.simulatedSeconds.toFixed(1)}s, winner=${run.result.winner}, playerScore=${playerRow.score}, notices=${run.notices.length}`);
});

test('infected melee AI climbs and hits players standing on elevated crates, terraces, balconies, and bridges across all 6 maps', async (t) => {
  const elevatedSpots = [
    ['arcade', 'power stack deck', { x: 14.6, y: 1.5, z: -7.2 }],
    ['arcade', 'upper transformer rail', { x: -16.0, y: 3.6, z: 13.3 }],
    ['cyber', 'central turbine bridge', { x: 4.5, y: 2.96, z: -5.9 }],
    ['cyber', 'east service deck', { x: 19.2, y: 1.48, z: -1.4 }],
    ['harbor', 'west stone terrace', { x: -23.9, y: 1.48, z: 1.6 }],
    ['harbor', 'interior counter behind wall', { x: 1.7, y: 1.05, z: -19.1 }],
    ['ridge', 'east loading deck', { x: 19.1, y: 1.48, z: 3.2 }],
    ['ruins', 'west sandstone terrace', { x: -17.2, y: 1.44, z: -1.9 }],
    ['garden', 'west upper balcony', { x: -21.0, y: 2.75, z: 6.4 }],
  ];
  const worlds = new Map();
  for (const [district, label, targetPt] of elevatedSpots) {
    let entry = worlds.get(district);
    if (!entry) {
      const world = await loadLanWorld(district);
      entry = { world, nav: buildNavigation(world) };
      worlds.set(district, entry);
    }
    const { world, nav } = entry;
    let startCell = nav.main[0];
    let bestD = Infinity;
    for (const c of nav.main) {
      const d = Math.hypot(c.x - targetPt.x, c.z - targetPt.z);
      if (d < bestD && d > 3.0) {
        bestD = d;
        startCell = c;
      }
    }
    const actor = {
      id: 'bot-1',
      kind: 'infected',
      team: 'infected',
      x: startCell.x,
      y: 0,
      z: startCell.z,
      yaw: 0,
      alive: true,
      speedScale: 1.1,
      melee: createMeleeState({ speed: 4.2, cooldown: 1.8 }),
    };
    const player = {
      id: 'player',
      kind: 'soldier',
      team: 'survivors',
      x: targetPt.x,
      y: targetPt.y,
      z: targetPt.z,
      crouch: 0,
      alive: true,
    };
    let hit = false;
    for (let step = 0; step < 12 * 20; step++) {
      stepMelee(actor, {
        dt: 1 / 20,
        map: world,
        navigation: nav,
        targets: [player],
        actors: [actor],
        rules: { rivalry: 'teams' },
        onHit() { hit = true; },
      });
      if (hit) break;
    }
    assert.equal(hit, true, `${district} (${label}): infected failed to reach/hit elevated player`);

    // Confirm infected returns cleanly to ground once the player drops back to y=0.
    player.x = startCell.x;
    player.y = 0;
    player.z = startCell.z;
    for (let step = 0; step < 6 * 20; step++) {
      stepMelee(actor, {
        dt: 1 / 20,
        map: world,
        navigation: nav,
        targets: [player],
        actors: [actor],
        rules: { rivalry: 'teams' },
      });
      if ((actor.y ?? 0) <= 0.05) break;
    }
    assert.ok((actor.y ?? 0) <= 0.05, `${district} (${label}): infected failed to descend to ground (y=${actor.y})`);
  }
  t.diagnostic(`verified ${elevatedSpots.length} high-ground spots across all 6 maps`);
});
