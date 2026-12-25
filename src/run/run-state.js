// Pure, JSON-serializable state machine for Expedition mode.
// No DOM, storage, clock, or Math.random access.
import { isKnownEvent } from '../modes/contract.js';
import { PERK_IDS, downBucket } from './story.js';
import { createRngState } from './rng.js';
import { STARTER_PERK_IDS, draftPerks } from './perks.js';
import {
  BASE_PLAYER_HP,
  BASE_PLAYER_SHIELD,
  computeDamageScale,
  computePlayerModifiers,
  playerMaxShield,
  playerMoveSpeed,
} from './modifiers.js';
import {
  DIFFICULTIES,
  buildEnemyProfiles,
  heatConfig,
  maxShootersFor,
  normalizeDifficulty,
  normalizeHeat,
} from './enemies.js';
import {
  TOTAL_STATIONS,
  WAVE_INTERVAL,
  buildWaveSpawnList,
  draftRouteOffer,
  pickOpeningDistrict,
  stationWaves,
} from './encounters.js';
import { BOSS_PHASES, bossIdForPhase, buildBossPhaseSpawn } from './boss.js';

const EPS = 1e-9;

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalizeUnlocked(list) {
  if (!Array.isArray(list)) return [...STARTER_PERK_IDS];
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (typeof id === 'string' && PERK_IDS.includes(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out.length ? out : [...STARTER_PERK_IDS];
}

function buildFinishCommand(state, winner) {
  return {
    type: 'finish',
    result: {
      winner,
      marks: state.marks,
      ranks: [{ id: 'player', score: state.kills }],
    },
  };
}

function decrementTimer(value, dt) {
  if (!(value > 0)) return 0;
  const next = value - dt;
  return next <= EPS ? 0 : next;
}

export function createRunState({
  seed = 42,
  primary = 'rifle',
  difficulty = 'standard',
  run = null,
} = {}) {
  if (run && run.saved && typeof run.saved === 'object') {
    const restored = cloneJson(run.saved);
    if (!restored.finished) restored.needsReplay = true;
    return restored;
  }

  const safeSeed = Number.isFinite(seed) ? Math.trunc(seed) : 42;
  const safePrimary = primary === 'sniper' ? 'sniper' : 'rifle';
  const safeDifficulty = normalizeDifficulty(difficulty);
  const safeHeat = normalizeHeat(run?.heat ?? 0);
  const first = Boolean(run?.first);
  const unlocked = normalizeUnlocked(run?.unlocked);

  const initialRng = createRngState(safeSeed);
  const opening = pickOpeningDistrict({ rng: initialRng, first });
  const diff = DIFFICULTIES[safeDifficulty];

  return {
    seed: safeSeed,
    runId: `${safeSeed}:${safePrimary}:${safeDifficulty}:${safeHeat}`,
    primary: safePrimary,
    difficulty: safeDifficulty,
    heat: safeHeat,
    first,
    unlocked,
    rng: opening.rng,
    started: false,
    finished: false,
    station: 1,
    district: opening.district,
    remainingMaps: opening.remainingMaps,
    stationReward: null,
    wave: 0,
    waveDelay: 0,
    bossPhase: 0,
    liveEnemies: [],
    bossIds: [],
    perks: {},
    timers: { freeAmmo: 0, shadowStep: 0, oneLine: 0 },
    firstAidKills: 0,
    lastBreathUsed: false,
    revivesLeft: diff.revives,
    marks: 0,
    kills: 0,
    deaths: 0,
    nextSeq: 0,
    pending: null,
    pendingPerksLeft: 0,
    elapsed: 0,
  };
}

function advanceAfterPerkDraft(state, commands) {
  let rng = state.rng;
  if (state.station < TOTAL_STATIONS - 1 && state.remainingMaps.length > 1) {
    const drafted = draftRouteOffer({ rng, remainingMaps: state.remainingMaps });
    rng = drafted.rng;
    const offer = drafted.offer;
    commands.push(offer);
    return {
      state: { ...state, rng, pending: offer, pendingPerksLeft: 0 },
      commands,
    };
  }
  const nextDistrict = state.remainingMaps[0];
  const loadCmd = { type: 'loadMap', district: nextDistrict };
  commands.push(loadCmd);
  return {
    state: {
      ...state,
      rng,
      station: state.station + 1,
      district: nextDistrict,
      remainingMaps: [],
      stationReward: null,
      wave: 0,
      waveDelay: 0,
      bossPhase: 0,
      liveEnemies: [],
      bossIds: [],
      pending: loadCmd,
      pendingPerksLeft: 0,
    },
    commands,
  };
}

function beginStationClear(state, commands) {
  const h = heatConfig(state.heat);
  commands.push({ type: 'heal', id: 'player', hp: h.stationHeal });

  let marks = state.marks + 10;
  if (state.station === 3) marks += 15;
  if (state.stationReward === 'marks') marks += 15;

  const totalDrafts = state.station === 3 ? 2 : 1;
  const guaranteeCore = state.stationReward === 'core';
  const drafted = draftPerks({
    rng: state.rng,
    unlocked: state.unlocked,
    perks: state.perks,
    primary: state.primary,
    guaranteeCore,
    count: 3,
  });

  const baseState = {
    ...state,
    marks,
    rng: drafted.rng,
    waveDelay: 0,
    liveEnemies: [],
  };

  if (drafted.ids.length > 0) {
    const offer = { type: 'offer', slot: 'perk', ids: drafted.ids };
    commands.push(offer);
    return {
      state: {
        ...baseState,
        pending: offer,
        pendingPerksLeft: totalDrafts - 1,
      },
      commands,
    };
  }

  return advanceAfterPerkDraft(baseState, commands);
}

function playerSpawn(state) {
  return {
    id: 'player',
    kind: 'soldier',
    team: 'player',
    hp: BASE_PLAYER_HP,
    shield: BASE_PLAYER_SHIELD,
    weapon: state.primary,
    place: 'start',
  };
}

export function reduceRunState(state, event) {
  if (!event || typeof event !== 'object' || !isKnownEvent(event.type)) {
    return { state, commands: [] };
  }
  if (state.finished) {
    return { state, commands: [] };
  }

  switch (event.type) {
    case 'start': {
      if (state.needsReplay) {
        const next = { ...state };
        delete next.needsReplay;
        // 第一站由 mapReady 安排玩家出场；其他进度续局时要先把人和护盾摆好。
        const opening = next.pending?.type === 'loadMap' && next.station === 1;
        const spawn = opening ? [] : [{ type: 'spawn', list: [playerSpawn(next)] }];
        return {
          state: next,
          commands: next.pending ? [...spawn, next.pending] : [],
        };
      }
      if (state.started) return { state, commands: [] };
      const loadCmd = { type: 'loadMap', district: state.district };
      return {
        state: { ...state, started: true, pending: loadCmd },
        commands: [loadCmd],
      };
    }

    case 'mapReady': {
      if (!state.started || state.pending?.type !== 'loadMap') {
        return { state, commands: [] };
      }

      const commands = [];
      if (state.station === 1) {
        if (state.first) commands.push({ type: 'notice', key: 'intro' });
        commands.push({
          type: 'spawn',
          list: [playerSpawn(state)],
        });
      }

      commands.push({ type: 'refill', id: 'player', what: 'all' });

      const moveSpeed = playerMoveSpeed(state.perks);
      if (state.station > 1 && moveSpeed > 1) {
        commands.push({ type: 'speed', id: 'player', scale: moveSpeed });
      }

      commands.push({ type: 'notice', key: `station.${state.district}` });

      const resetTimers = { freeAmmo: 0, shadowStep: 0, oneLine: 0 };

      if (state.station === TOTAL_STATIONS) {
        const built = buildBossPhaseSpawn({
          phase: 1,
          difficulty: state.difficulty,
          heat: state.heat,
          nextSeq: state.nextSeq,
        });
        commands.push({ type: 'notice', key: 'boss.1' });
        commands.push({ type: 'spawn', list: built.list });
        const bossId = bossIdForPhase(1);
        return {
          state: {
            ...state,
            pending: null,
            wave: 1,
            waveDelay: 0,
            bossPhase: 1,
            liveEnemies: built.list.map(({ id, kind }) => ({ id, kind })),
            bossIds: [bossId],
            timers: resetTimers,
            lastBreathUsed: false,
            nextSeq: built.nextSeq,
          },
          commands,
        };
      }

      const waves = stationWaves(state.station, state.heat);
      const built = buildWaveSpawnList({
        station: state.station,
        wave: 1,
        kinds: waves[0] ?? ['soldier'],
        difficulty: state.difficulty,
        heat: state.heat,
        nextSeq: state.nextSeq,
      });
      if (built.list.some(e => e.kind === 'elite')) {
        commands.push({ type: 'notice', key: 'elite' });
      }
      commands.push({ type: 'spawn', list: built.list });

      return {
        state: {
          ...state,
          pending: null,
          wave: 1,
          waveDelay: 0,
          bossPhase: 0,
          liveEnemies: built.list.map(({ id, kind }) => ({ id, kind })),
          bossIds: [],
          timers: resetTimers,
          lastBreathUsed: false,
          nextSeq: built.nextSeq,
        },
        commands,
      };
    }

    case 'tick': {
      const dt = event.dt;
      if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
        return { state, commands: [] };
      }
      if (!state.started || state.pending !== null) {
        return { state, commands: [] };
      }

      const timers = {
        freeAmmo: decrementTimer(state.timers.freeAmmo, dt),
        shadowStep: decrementTimer(state.timers.shadowStep, dt),
        oneLine: decrementTimer(state.timers.oneLine, dt),
      };

      const commands = [];
      let wave = state.wave;
      let waveDelay = state.waveDelay;
      let liveEnemies = state.liveEnemies;
      let nextSeq = state.nextSeq;

      if (waveDelay > 0 && liveEnemies.length === 0 && state.station < TOTAL_STATIONS) {
        const remaining = waveDelay - dt;
        if (remaining <= EPS) {
          waveDelay = 0;
          wave += 1;
          const waves = stationWaves(state.station, state.heat);
          const kinds = waves[wave - 1] ?? [];
          if (kinds.length > 0) {
            commands.push({ type: 'refill', id: 'player', what: 'mag' });
            const built = buildWaveSpawnList({
              station: state.station,
              wave,
              kinds,
              difficulty: state.difficulty,
              heat: state.heat,
              nextSeq,
            });
            nextSeq = built.nextSeq;
            if (built.list.some(e => e.kind === 'elite')) {
              commands.push({ type: 'notice', key: 'elite' });
            }
            commands.push({ type: 'spawn', list: built.list });
            liveEnemies = built.list.map(({ id, kind }) => ({ id, kind }));
          }
        } else {
          waveDelay = remaining;
        }
      }

      return {
        state: {
          ...state,
          elapsed: state.elapsed + dt,
          timers,
          wave,
          waveDelay,
          liveEnemies,
          nextSeq,
        },
        commands,
      };
    }

    case 'hit': {
      if (!state.started || state.pending !== null) {
        return { state, commands: [] };
      }
      if (event.attacker === 'player' && event.weapon === 'sniper' && state.timers.oneLine > 0) {
        return {
          state: {
            ...state,
            timers: { ...state.timers, oneLine: 0 },
          },
          commands: [],
        };
      }
      return { state, commands: [] };
    }

    case 'down': {
      if (!state.started || state.pending !== null) {
        return { state, commands: [] };
      }

      if (event.victim === 'player') {
        if ((state.perks['last-breath'] ?? 0) > 0 && !state.lastBreathUsed) {
          return {
            state: { ...state, lastBreathUsed: true },
            commands: [
              { type: 'respawn', id: 'player', hp: 1, place: 'here' },
              { type: 'heal', id: 'player', shield: playerMaxShield(state.perks) },
            ],
          };
        }

        if (state.revivesLeft > 0) {
          const reviveHp = DIFFICULTIES[state.difficulty].reviveHp;
          return {
            state: {
              ...state,
              revivesLeft: state.revivesLeft - 1,
              deaths: state.deaths + 1,
            },
            commands: [
              { type: 'respawn', id: 'player', hp: reviveHp, place: 'here' },
            ],
          };
        }

        const nextState = {
          ...state,
          deaths: state.deaths + 1,
          finished: true,
          pending: null,
        };
        return {
          state: nextState,
          commands: [
            { type: 'notice', key: `down.${downBucket(state.station)}` },
            buildFinishCommand(nextState, 'enemy'),
          ],
        };
      }

      const idx = state.liveEnemies.findIndex(e => e.id === event.victim);
      if (idx < 0) return { state, commands: [] };

      const victimEntry = state.liveEnemies[idx];
      let liveEnemies = state.liveEnemies.filter((_, i) => i !== idx);
      const commands = [];
      let kills = state.kills;
      let firstAidKills = state.firstAidKills;
      const timers = { ...state.timers };

      if (event.killer === 'player') {
        kills += 1;

        const shellReturn = state.perks['shell-return'] ?? 0;
        if (shellReturn > 0 && event.head) {
          commands.push({
            type: 'refill',
            id: 'player',
            what: 'mag',
            rounds: shellReturn >= 2 ? 7 : 4,
          });
        }

        const bladeGuard = state.perks['blade-guard'] ?? 0;
        if (bladeGuard > 0 && event.weapon === 'knife') {
          commands.push({
            type: 'heal',
            id: 'player',
            shield: bladeGuard >= 2 ? 35 : 20,
          });
        }

        const firstAid = state.perks['first-aid'] ?? 0;
        if (firstAid > 0) {
          firstAidKills += 1;
          if (firstAidKills >= 5) {
            firstAidKills = 0;
            commands.push({
              type: 'heal',
              id: 'player',
              hp: firstAid >= 2 ? 18 : 10,
            });
          }
        }

        if ((state.perks['no-ceasefire'] ?? 0) > 0) {
          timers.freeAmmo = 2.0;
        }
        if ((state.perks['shadow-step'] ?? 0) > 0 && event.weapon === 'knife') {
          timers.shadowStep = 3.0;
        }
        if ((state.perks['one-line'] ?? 0) > 0 && event.weapon === 'sniper' && event.head) {
          timers.oneLine = 1.5;
        }
      }

      // Station 6: three-phase boss flow.
      if (state.station === TOTAL_STATIONS) {
        let bossPhase = state.bossPhase;
        let bossIds = state.bossIds;
        let nextSeq = state.nextSeq;

        if (victimEntry.kind === 'boss' && bossPhase < BOSS_PHASES) {
          bossPhase += 1;
          const built = buildBossPhaseSpawn({
            phase: bossPhase,
            difficulty: state.difficulty,
            heat: state.heat,
            nextSeq,
          });
          nextSeq = built.nextSeq;
          commands.push({ type: 'refill', id: 'player', what: 'all' });
          commands.push({ type: 'notice', key: `boss.${bossPhase}` });
          commands.push({ type: 'spawn', list: built.list });
          liveEnemies = [
            ...liveEnemies,
            ...built.list.map(({ id, kind }) => ({ id, kind })),
          ];
          bossIds = [...bossIds, bossIdForPhase(bossPhase)];

          return {
            state: {
              ...state,
              kills,
              firstAidKills,
              timers,
              bossPhase,
              bossIds,
              liveEnemies,
              nextSeq,
            },
            commands,
          };
        }

        if (liveEnemies.length === 0 && bossPhase >= BOSS_PHASES) {
          const marks = state.marks + 10 + 50 + (state.stationReward === 'marks' ? 15 : 0);
          const nextState = {
            ...state,
            kills,
            firstAidKills,
            timers,
            liveEnemies: [],
            marks,
            finished: true,
            pending: null,
          };
          commands.push({ type: 'notice', key: state.first ? 'clear.first' : 'clear.repeat' });
          commands.push(buildFinishCommand(nextState, 'player'));
          return { state: nextState, commands };
        }

        return {
          state: {
            ...state,
            kills,
            firstAidKills,
            timers,
            liveEnemies,
          },
          commands,
        };
      }

      // Stations 1-5: wave clearing and station completion.
      const updated = {
        ...state,
        kills,
        firstAidKills,
        timers,
        liveEnemies,
      };

      if (liveEnemies.length > 0) {
        return { state: updated, commands };
      }

      const waves = stationWaves(state.station, state.heat);
      if (state.wave < waves.length) {
        return {
          state: { ...updated, waveDelay: WAVE_INTERVAL },
          commands,
        };
      }

      return beginStationClear(updated, commands);
    }

    case 'choose': {
      if (!state.started || state.pending?.type !== 'offer') {
        return { state, commands: [] };
      }
      if (event.slot !== state.pending.slot || !state.pending.ids.includes(event.id)) {
        return { state, commands: [] };
      }

      const commands = [];

      if (event.slot === 'perk') {
        const chosen = event.id;
        const nextLevel = (state.perks[chosen] ?? 0) + 1;
        const perks = { ...state.perks, [chosen]: nextLevel };
        const firstAidKills = chosen === 'first-aid' ? 0 : state.firstAidKills;

        if (chosen === 'light-step') {
          commands.push({ type: 'speed', id: 'player', scale: playerMoveSpeed(perks) });
        }

        const nextBase = {
          ...state,
          perks,
          firstAidKills,
          pending: null,
        };

        if (state.pendingPerksLeft > 0) {
          const drafted = draftPerks({
            rng: state.rng,
            unlocked: state.unlocked,
            perks,
            primary: state.primary,
            guaranteeCore: false,
            count: 3,
          });
          if (drafted.ids.length > 0) {
            const offer = { type: 'offer', slot: 'perk', ids: drafted.ids };
            commands.push(offer);
            return {
              state: {
                ...nextBase,
                rng: drafted.rng,
                pending: offer,
                pendingPerksLeft: state.pendingPerksLeft - 1,
              },
              commands,
            };
          }
          return advanceAfterPerkDraft({ ...nextBase, rng: drafted.rng }, commands);
        }

        return advanceAfterPerkDraft(nextBase, commands);
      }

      if (event.slot === 'route') {
        const nextDistrict = event.id;
        const reward = state.pending.rewards?.[nextDistrict] ?? null;
        const remainingMaps = state.remainingMaps.filter(id => id !== nextDistrict);
        const loadCmd = { type: 'loadMap', district: nextDistrict };
        commands.push(loadCmd);
        return {
          state: {
            ...state,
            station: state.station + 1,
            district: nextDistrict,
            remainingMaps,
            stationReward: reward,
            wave: 0,
            waveDelay: 0,
            bossPhase: 0,
            liveEnemies: [],
            bossIds: [],
            pending: loadCmd,
            pendingPerksLeft: 0,
          },
          commands,
        };
      }

      return { state, commands: [] };
    }

    default:
      return { state, commands: [] };
  }
}

export function runRules(state) {
  const h = heatConfig(state.heat);
  const player = computePlayerModifiers({
    perks: state.perks,
    timers: state.timers,
    heat: state.heat,
  });
  const rules = {
    rivalry: 'teams',
    autoRespawn: false,
    maxShooters: maxShootersFor(state.difficulty, state.heat),
    // 难度只由敌人的伤害和生命体现；枪法再叠加，标准难度就打不过。
    aim: 'easy',
    reveal: true,
    reactionTime: h.reactionTime,
    profiles: buildEnemyProfiles(state.difficulty, state.heat),
  };
  if (Object.keys(player).length > 0) {
    rules.player = player;
  }
  return rules;
}

export function runDamage(state, shot) {
  return computeDamageScale({
    perks: state.perks,
    bossIds: state.bossIds,
  }, shot);
}

export function runHud(state) {
  const lines = [
    { label: 'mode.expedition.station', value: `${state.station}/${TOTAL_STATIONS}` },
  ];
  if (state.station === TOTAL_STATIONS && state.bossPhase > 0) {
    lines.push({ label: 'mode.expedition.boss', value: `${state.bossPhase}/${BOSS_PHASES}` });
  } else if (state.wave > 0) {
    const total = stationWaves(state.station, state.heat).length;
    lines.push({ label: 'mode.expedition.wave', value: `${state.wave}/${total}` });
  }
  lines.push({ label: 'mode.expedition.enemies', value: String(state.liveEnemies.length) });
  if (state.heat > 0) {
    lines.push({ label: 'mode.expedition.heat', value: String(state.heat) });
  }
  lines.push({ label: 'mode.expedition.marks', value: String(state.marks) });

  return {
    title: 'mode.expedition.title',
    clock: null,
    lines,
    ranks: [{ id: 'player', name: '你', score: state.kills, deaths: state.deaths }],
  };
}
