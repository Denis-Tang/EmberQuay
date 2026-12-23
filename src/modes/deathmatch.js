import { isKnownEvent } from './contract.js';

export const ROUND_SECONDS = 300;
export const WIN_SCORE = 30;
const DT_CAP = 0.25;

function normalizeActors(actors) {
  if (!Array.isArray(actors) || actors.length === 0) {
    return [{ id: 'player', name: '你', kills: 0, deaths: 0 }];
  }
  return actors.map((actor, index) => ({
    id: typeof actor?.id === 'string' && actor.id ? actor.id : `actor-${index}`,
    name: typeof actor?.name === 'string' && actor.name ? actor.name : (actor?.id ?? `P${index}`),
    kills: 0,
    deaths: 0,
  }));
}

function sortRanks(actors) {
  return actors
    .map((actor, index) => ({ actor, index }))
    .sort((a, b) => (b.actor.kills - a.actor.kills) || (a.actor.deaths - b.actor.deaths) || (a.index - b.index))
    .map(({ actor }) => ({
      id: actor.id,
      name: actor.name,
      score: actor.kills,
      kills: actor.kills,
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

export default {
  id: 'deathmatch',
  useLegacyHud: true,

  create({ seed = 42, district = 'harbor', primary = 'rifle', difficulty = 'standard', actors = [] } = {}) {
    return {
      seed: Number.isFinite(seed) ? seed : 42,
      district: typeof district === 'string' && district ? district : 'harbor',
      primary: primary === 'sniper' ? 'sniper' : 'rifle',
      difficulty: typeof difficulty === 'string' && difficulty ? difficulty : 'standard',
      remaining: ROUND_SECONDS,
      winScore: WIN_SCORE,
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
      case 'start':
        if (state.started) return { state, commands: [] };
        return { state: { ...state, started: true }, commands: [] };

      case 'tick': {
        const rawDt = event.dt;
        if (typeof rawDt !== 'number' || !Number.isFinite(rawDt) || rawDt <= 0) {
          return { state, commands: [] };
        }
        const dt = Math.min(DT_CAP, rawDt);
        const remaining = Math.max(0, state.remaining - dt);
        if (remaining <= 0) {
          const nextState = { ...state, remaining: 0, finished: true };
          return { state: nextState, commands: [finishCommand(nextState.actors)] };
        }
        return { state: { ...state, remaining }, commands: [] };
      }

      case 'down': {
        const victimId = event.victim;
        const killerId = event.killer;
        let changed = false;
        let won = false;
        const nextActors = state.actors.map((actor) => {
          const isVictim = actor.id === victimId;
          const isKiller = killerId != null && killerId !== victimId && actor.id === killerId;
          if (!isVictim && !isKiller) return actor;
          changed = true;
          const kills = isKiller ? actor.kills + 1 : actor.kills;
          const deaths = isVictim ? actor.deaths + 1 : actor.deaths;
          if (kills >= state.winScore) won = true;
          return { ...actor, kills, deaths };
        });
        if (!changed) return { state, commands: [] };
        const nextState = { ...state, actors: nextActors, finished: won };
        return {
          state: nextState,
          commands: won ? [finishCommand(nextActors)] : [],
        };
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
      autoRespawn: true,
      maxShooters: Math.max(10, state.actors.length),
    };
  },

  hud(state) {
    const ranks = sortRanks(state.actors);
    const leaderScore = ranks[0]?.score ?? 0;
    return {
      title: 'mode.deathmatch.title',
      clock: state.remaining,
      lines: [
        { label: 'mode.deathmatch.goal', value: `${leaderScore}/${state.winScore}` },
      ],
      ranks,
    };
  },
};
