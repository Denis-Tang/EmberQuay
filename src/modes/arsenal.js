import { isKnownEvent } from './contract.js';

export const ROUND_SECONDS = 300;
export const RESPAWN_SECONDS = 2;
const DEFAULT_HP = 100;
const DT_CAP = 0.25;
const EPS = 1e-9;
// With nine equally paced AI, someone always races through in about two minutes.
const AI_KILL_STEP = 0.5;

export const STAGES = Object.freeze([
  Object.freeze({ weapon: 'rifle', required: 3, headOnly: false, label: { zh: '步枪', en: 'Rifle' } }),
  Object.freeze({ weapon: 'sniper', required: 2, headOnly: false, label: { zh: '狙击枪', en: 'Sniper' } }),
  Object.freeze({ weapon: 'pistol', required: 3, headOnly: false, label: { zh: '手枪', en: 'Pistol' } }),
  Object.freeze({ weapon: 'rifle', required: 2, headOnly: true, label: { zh: '步枪（仅爆头）', en: 'Rifle (Headshot)' } }),
  Object.freeze({ weapon: 'knife', required: 1, headOnly: false, label: { zh: '近战刀', en: 'Knife' } }),
]);

const LAST_STAGE = STAGES.length - 1;
const STAGE_BASE_SCORE = Object.freeze(
  STAGES.reduce((acc, stage, index) => {
    acc.push(index === 0 ? 0 : acc[index - 1] + STAGES[index - 1].required);
    return acc;
  }, []),
);
const TOTAL_KILLS_TO_WIN = STAGE_BASE_SCORE[LAST_STAGE] + STAGES[LAST_STAGE].required;

function stageScore(stage, progress) {
  if (stage >= STAGES.length) return TOTAL_KILLS_TO_WIN;
  return STAGE_BASE_SCORE[stage] + Math.floor(progress);
}

function normalizeActors(actors) {
  if (!Array.isArray(actors) || actors.length === 0) {
    return [{
      id: 'player',
      name: '你',
      isPlayer: true,
      stage: 0,
      progress: 0,
      deaths: 0,
      alive: true,
      respawnIn: 0,
      kind: 'soldier',
      syncLoadout: false,
    }];
  }
  return actors.map((actor, index) => {
    const id = typeof actor?.id === 'string' && actor.id ? actor.id : `actor-${index}`;
    const name = typeof actor?.name === 'string' && actor.name ? actor.name : id;
    return {
      id,
      name,
      isPlayer: id === 'player',
      stage: 0,
      progress: 0,
      deaths: 0,
      alive: true,
      respawnIn: 0,
      kind: 'soldier',
      syncLoadout: false,
    };
  });
}

function sortRanks(actors) {
  return actors
    .map((actor, index) => ({ actor, index }))
    .sort((a, b) =>
      (b.actor.stage - a.actor.stage)
      || (b.actor.progress - a.actor.progress)
      || (a.actor.deaths - b.actor.deaths)
      || (a.index - b.index),
    )
    .map(({ actor }) => ({
      id: actor.id,
      name: actor.name,
      score: stageScore(actor.stage, actor.progress),
      stage: actor.stage,
      progress: actor.progress,
      deaths: actor.deaths,
    }));
}

function finishCommand(actors) {
  const ranks = sortRanks(actors);
  return {
    type: 'finish',
    result: {
      winner: ranks[0]?.id ?? null,
      ranks: ranks.map(({ id, score }) => ({ id, score })),
    },
  };
}

function matchesStageKill(actor, weapon, head) {
  const def = STAGES[actor.stage];
  if (!def) return false;
  if (actor.isPlayer) {
    if (weapon !== def.weapon) return false;
    return !def.headOnly || Boolean(head);
  }
  if (actor.stage === LAST_STAGE) {
    return weapon === 'knife';
  }
  if (weapon !== 'rifle') return false;
  return !def.headOnly || Boolean(head);
}

export default {
  id: 'arsenal',

  create({ seed = 42, district = 'harbor', primary = 'rifle', difficulty = 'standard', actors = [] } = {}) {
    return {
      seed: Number.isFinite(seed) ? seed : 42,
      district: typeof district === 'string' && district ? district : 'harbor',
      primary: primary === 'sniper' ? 'sniper' : 'rifle',
      difficulty: typeof difficulty === 'string' && difficulty ? difficulty : 'standard',
      remaining: ROUND_SECONDS,
      started: false,
      finished: false,
      actors: normalizeActors(actors),
    };
  },

  reduce(state, event) {
    if (!event || typeof event !== 'object' || !isKnownEvent(event.type)) {
      return { state, commands: [] };
    }
    if (state.finished) {
      return { state, commands: [] };
    }

    switch (event.type) {
      case 'start': {
        if (state.started) return { state, commands: [] };
        const commands = [];
        const player = state.actors.find((actor) => actor.isPlayer);
        if (player) {
          commands.push({ type: 'loadout', id: player.id, weapon: STAGES[0].weapon, lock: true });
        }
        const rivals = state.actors.filter((actor) => !actor.isPlayer);
        if (rivals.length) {
          commands.push({
            type: 'spawn',
            list: rivals.map(({ id }) => ({ id, kind: 'soldier', team: null, hp: DEFAULT_HP, place: 'start' })),
          });
        }
        return { state: { ...state, started: true }, commands };
      }

      case 'tick': {
        const rawDt = event.dt;
        if (typeof rawDt !== 'number' || !Number.isFinite(rawDt) || rawDt <= 0) {
          return { state, commands: [] };
        }
        const dt = Math.min(DT_CAP, rawDt);
        const remaining = Math.max(0, state.remaining - dt);
        if (remaining <= EPS) {
          const nextState = { ...state, remaining: 0, finished: true };
          return { state: nextState, commands: [finishCommand(nextState.actors)] };
        }

        const commands = [];
        let actorsChanged = false;
        const nextActors = state.actors.map((actor) => {
          if (actor.alive) return actor;
          actorsChanged = true;
          const left = actor.respawnIn - dt;
          if (left > EPS) {
            return { ...actor, respawnIn: left };
          }
          let kind = actor.kind;
          let syncLoadout = actor.syncLoadout;
          if (!actor.isPlayer && kind === 'melee' && actor.stage < LAST_STAGE) {
            kind = 'soldier';
            commands.push({ type: 'convert', id: actor.id, team: null, kind: 'soldier', hp: DEFAULT_HP });
          }
          commands.push({ type: 'respawn', id: actor.id, hp: DEFAULT_HP, place: 'far' });
          if (actor.isPlayer && syncLoadout) {
            syncLoadout = false;
            commands.push({
              type: 'loadout',
              id: actor.id,
              weapon: STAGES[actor.stage].weapon,
              lock: true,
            });
          }
          return {
            ...actor,
            alive: true,
            respawnIn: 0,
            kind,
            syncLoadout,
          };
        });

        const nextState = actorsChanged
          ? { ...state, remaining, actors: nextActors }
          : { ...state, remaining };
        return { state: nextState, commands };
      }

      case 'down': {
        const victimId = event.victim;
        const killerId = event.killer;
        const weapon = event.weapon;
        const head = Boolean(event.head);
        const validEnemyKill = typeof killerId === 'string' && killerId.length > 0 && killerId !== victimId;
        const victimIndex = state.actors.findIndex((actor) => actor.id === victimId);
        const killerIndex = validEnemyKill ? state.actors.findIndex((actor) => actor.id === killerId) : -1;
        if (victimIndex === -1 && killerIndex === -1) {
          return { state, commands: [] };
        }

        const commands = [];
        let won = false;
        const nextActors = state.actors.map((actor, index) => {
          if (index === victimIndex) {
            const demote = validEnemyKill && killerIndex !== -1 && weapon === 'knife';
            const nextStage = demote ? Math.max(0, actor.stage - 1) : actor.stage;
            const nextProgress = demote ? 0 : actor.progress;
            const stageDropped = nextStage !== actor.stage;
            return {
              ...actor,
              stage: nextStage,
              progress: nextProgress,
              deaths: actor.deaths + 1,
              alive: false,
              respawnIn: RESPAWN_SECONDS,
              syncLoadout: actor.syncLoadout || (actor.isPlayer && stageDropped),
            };
          }
          if (index === killerIndex) {
            if (!matchesStageKill(actor, weapon, head)) return actor;
            const def = STAGES[actor.stage];
            const nextProgress = actor.progress + (actor.isPlayer ? 1 : AI_KILL_STEP);
            if (nextProgress < def.required) {
              return { ...actor, progress: nextProgress };
            }
            const nextStage = actor.stage + 1;
            if (nextStage >= STAGES.length) {
              won = true;
              return { ...actor, stage: nextStage, progress: 0 };
            }
            let nextKind = actor.kind;
            let nextSyncLoadout = actor.syncLoadout;
            if (actor.isPlayer) {
              nextSyncLoadout = false;
              commands.push({
                type: 'loadout',
                id: actor.id,
                weapon: STAGES[nextStage].weapon,
                lock: true,
              });
            } else if (nextStage === LAST_STAGE && nextKind !== 'melee') {
              nextKind = 'melee';
              commands.push({
                type: 'convert',
                id: actor.id,
                team: null,
                kind: 'melee',
                hp: DEFAULT_HP,
              });
            }
            return {
              ...actor,
              stage: nextStage,
              progress: 0,
              kind: nextKind,
              syncLoadout: nextSyncLoadout,
            };
          }
          return actor;
        });

        if (won) {
          const nextState = { ...state, actors: nextActors, finished: true };
          return { state: nextState, commands: [finishCommand(nextActors)] };
        }
        return { state: { ...state, actors: nextActors }, commands };
      }

      case 'hit':
      case 'choose':
      case 'mapReady':
        return { state, commands: [] };

      default:
        return { state, commands: [] };
    }
  },

  rules(state) {
    return {
      rivalry: 'ffa',
      autoRespawn: false,
      maxShooters: Math.max(10, state.actors.length),
    };
  },

  hud(state) {
    const ranks = sortRanks(state.actors);
    const player = state.actors.find((actor) => actor.isPlayer) ?? state.actors[0];
    const stageIdx = Math.min(player?.stage ?? 0, LAST_STAGE);
    const stageDef = STAGES[stageIdx];
    const progress = player && player.stage >= STAGES.length ? stageDef.required : (player?.progress ?? 0);
    return {
      title: { zh: '军备竞赛', en: 'Arms Race' },
      clock: state.remaining,
      respawn: player?.respawnIn ?? null,
      lines: [
        { label: { zh: '台阶', en: 'Stage' }, value: `${stageIdx + 1}/${STAGES.length}` },
        { label: { zh: '武器', en: 'Weapon' }, value: stageDef.label },
        { label: { zh: '进度', en: 'Progress' }, value: `${progress}/${stageDef.required}` },
      ],
      ranks,
    };
  },
};
