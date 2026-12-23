import { isKnownEvent } from './contract.js';
import { registerModeStrings } from './strings.js';
import { STORY } from '../run/story.js';

export const TOTAL_ROUNDS = 3;
export const ROUND_SECONDS = 150;
export const PREP_SECONDS = 12;
export const AMMO_INTERVAL = 30;
export const RESPAWN_SECONDS = 5;
export const SLOW_DURATION = 0.3;
export const SLOW_FACTOR = 0.75;
export const INFECTED_SPEED = 1.1;
export const INFECTED_SLOW_SPEED = INFECTED_SPEED * SLOW_FACTOR;
export const SURVIVOR_HP = 100;
export const MOTHER_HP = 800;
export const INFECTED_HP = 200;
// AI 幸存者的伤害按 AI 感染者调过，玩家当感染者时按这个比例承受，才有机会近身。
export const PLAYER_INFECTED_DAMAGE_TAKEN = 0.35;
export const AI_SURVIVOR_DAMAGE_SCALE = 2.5;
export const LAST_SURVIVOR_DAMAGE_SCALE = 1.3;
export const INFECTED_PROFILE_SPEED = 4.2;
export const INFECTED_PROFILE_COOLDOWN = 1.8;
export const SCORE_CONVERT = 2;
export const SCORE_DOWN = 1;
export const SCORE_SURVIVE = 3;

const TARGET_ACTORS = 10;
const INITIAL_MOTHERS = 2;
const DT_CAP = 0.25;
const EPS = 1e-9;
const TEAM_SURVIVORS = 'survivors';
const TEAM_INFECTED = 'infected';

const zhStrings = {
  'mode.infection.title': '生化感染',
  'mode.infection.round': '回合',
  'mode.infection.prep': '准备',
  'mode.infection.survivors': '幸存者',
  'mode.infection.infected': '感染者',
  'mode.infection.role': '身份',
  'mode.infection.role.survivor': '幸存者',
  'mode.infection.role.infected': '感染者',
  'mode.infection.role.mother': '母体',
};

const enStrings = {
  'mode.infection.title': 'Infection',
  'mode.infection.round': 'Round',
  'mode.infection.prep': 'Prep',
  'mode.infection.survivors': 'Survivors',
  'mode.infection.infected': 'Infected',
  'mode.infection.role': 'Role',
  'mode.infection.role.survivor': 'Survivor',
  'mode.infection.role.infected': 'Infected',
  'mode.infection.role.mother': 'Host',
};

for (const slot of ['start', 'firstTurn', 'lastSurvivor', 'dawn', 'overrun']) {
  const entry = STORY.infection?.[slot]?.[0];
  if (entry) {
    zhStrings[`infection.${slot}`] = entry.zh;
    enStrings[`infection.${slot}`] = entry.en;
  }
}

registerModeStrings({ zh: zhStrings, en: enStrings });

function initRng(seed) {
  const base = Number.isFinite(seed) ? (Math.trunc(seed) >>> 0) : 42;
  return (Math.imul(base ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35) >>> 0;
}

function nextUint32(rng) {
  const next = (rng + 0x6d2b79f5) >>> 0;
  let z = next;
  z = Math.imul(z ^ (z >>> 15), z | 1);
  z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
  return [next, (z ^ (z >>> 14)) >>> 0];
}

function normalizeActors(actors) {
  const list = [];
  const seen = new Set();
  if (Array.isArray(actors)) {
    for (let i = 0; i < actors.length; i++) {
      const raw = actors[i];
      const id = typeof raw?.id === 'string' && raw.id ? raw.id : `bot-${i}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const name = typeof raw?.name === 'string' && raw.name ? raw.name : (id === 'player' ? '你' : id);
      list.push({
        id,
        name,
        score: 0,
        conversions: 0,
        downs: 0,
        role: 'survivor',
        isMother: false,
        alive: true,
        canRespawn: false,
        respawnTimer: 0,
        slowTimer: 0,
      });
    }
  }
  if (!seen.has('player')) {
    seen.add('player');
    list.unshift({
      id: 'player',
      name: '你',
      score: 0,
      conversions: 0,
      downs: 0,
      role: 'survivor',
      isMother: false,
      alive: true,
      canRespawn: false,
      respawnTimer: 0,
      slowTimer: 0,
    });
  }
  let botNum = 1;
  while (list.length < TARGET_ACTORS) {
    const id = `bot-${botNum++}`;
    if (seen.has(id)) continue;
    seen.add(id);
    list.push({
      id,
      name: id,
      score: 0,
      conversions: 0,
      downs: 0,
      role: 'survivor',
      isMother: false,
      alive: true,
      canRespawn: false,
      respawnTimer: 0,
      slowTimer: 0,
    });
  }
  return list;
}

function sortRanks(actors) {
  return actors
    .map((actor, index) => ({ actor, index }))
    .sort((a, b) => (b.actor.score - a.actor.score)
      || ((b.actor.conversions + b.actor.downs) - (a.actor.conversions + a.actor.downs))
      || (a.index - b.index))
    .map(({ actor }) => ({
      id: actor.id,
      name: actor.name,
      score: actor.score,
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

function survivorDamageScale(id, isLast = false) {
  const base = id === 'player' ? 1 : AI_SURVIVOR_DAMAGE_SCALE;
  return isLast ? base * LAST_SURVIVOR_DAMAGE_SCALE : base;
}

function beginRound(state, nextRound, actors, commands, { resetActors = false } = {}) {
  const resetIds = resetActors
    ? actors.filter((a) => a.role === 'infected').map((a) => a.id)
    : [];
  const freshActors = actors.map((actor) => ({
    ...actor,
    role: 'survivor',
    isMother: false,
    alive: true,
    canRespawn: false,
    respawnTimer: 0,
    slowTimer: 0,
  }));

  commands.push({
    type: 'spawn',
    list: freshActors.map((actor) => ({
      id: actor.id,
      kind: 'soldier',
      team: TEAM_SURVIVORS,
      hp: SURVIVOR_HP,
      shield: 0,
      weapon: actor.id === 'player' ? state.primary : 'rifle',
      place: 'start',
    })),
  });

  if (resetActors) {
    commands.push({
      type: 'loadout',
      id: 'player',
      weapon: state.primary,
      lock: false,
    });
    commands.push({ type: 'damageScale', id: 'player', scale: 1 });
    for (const id of resetIds) {
      commands.push({ type: 'speed', id, scale: 1 });
    }
  }

  for (const actor of freshActors) {
    if (actor.id !== 'player') {
      commands.push({ type: 'damageScale', id: actor.id, scale: AI_SURVIVOR_DAMAGE_SCALE });
    }
  }

  commands.push({ type: 'notice', key: 'infection.start' });

  return {
    ...state,
    started: true,
    round: nextRound,
    phase: 'prep',
    prepRemaining: PREP_SECONDS,
    roundRemaining: ROUND_SECONDS,
    ammoTimer: AMMO_INTERVAL,
    lastSurvivorId: null,
    actors: freshActors,
  };
}

function resolveRound(state, outcomeKey, actors, commands) {
  let nextActors = actors;
  if (outcomeKey === 'infection.dawn') {
    nextActors = actors.map((actor) => (
      actor.role === 'survivor' && actor.alive
        ? { ...actor, score: actor.score + SCORE_SURVIVE }
        : actor
    ));
  }

  if (state.lastSurvivorId) {
    commands.push({ type: 'damageScale', id: state.lastSurvivorId, scale: 1 });
  }

  commands.push({ type: 'notice', key: outcomeKey });

  if (state.round >= TOTAL_ROUNDS) {
    const nextState = {
      ...state,
      phase: 'finished',
      roundRemaining: 0,
      prepRemaining: 0,
      lastSurvivorId: null,
      finished: true,
      actors: nextActors,
    };
    commands.push(finishCommand(nextActors));
    return { state: nextState, commands };
  }

  const nextState = beginRound(
    { ...state, lastSurvivorId: null },
    state.round + 1,
    nextActors,
    commands,
    { resetActors: true },
  );
  return { state: nextState, commands };
}

function startCombat(state, dt, commands) {
  let rng = state.rng;
  const candidates = state.playerWasMother
    ? state.actors.filter((a) => a.id !== 'player')
    : state.actors;

  const picked = [];
  let pool = candidates;
  const count = Math.min(INITIAL_MOTHERS, pool.length);
  for (let i = 0; i < count; i++) {
    let roll;
    [rng, roll] = nextUint32(rng);
    const index = roll % pool.length;
    picked.push(pool[index].id);
    pool = pool.filter((_, idx) => idx !== index);
  }
  const motherSet = new Set(picked);
  const playerWasMother = state.playerWasMother || motherSet.has('player');

  const nextActors = state.actors.map((actor) => {
    if (!motherSet.has(actor.id)) return actor;
    return {
      ...actor,
      role: 'infected',
      isMother: true,
      alive: true,
      canRespawn: true,
      respawnTimer: 0,
      slowTimer: 0,
    };
  });

  for (const id of picked) {
    commands.push({ type: 'convert', id, team: TEAM_INFECTED, kind: 'infected', hp: MOTHER_HP });
    commands.push({ type: 'speed', id, scale: INFECTED_SPEED });
    commands.push({ type: 'loadout', id, weapon: 'knife', lock: true });
    if (id !== 'player') {
      commands.push({ type: 'damageScale', id, scale: 1 });
    }
  }

  if (!motherSet.has('player')) {
    commands.push({ type: 'notice', key: 'infection.firstTurn' });
  }

  const overshoot = Math.max(0, dt - state.prepRemaining);
  const roundRemaining = Math.max(0, state.roundRemaining - dt);
  const ammoTimer = Math.max(EPS, AMMO_INTERVAL - overshoot);

  let nextState = {
    ...state,
    rng,
    playerWasMother,
    phase: 'combat',
    prepRemaining: 0,
    roundRemaining,
    ammoTimer,
    lastSurvivorId: null,
    actors: nextActors,
  };

  const survivors = nextActors.filter((a) => a.role === 'survivor' && a.alive);
  if (survivors.length === 1) {
    const sole = survivors[0].id;
    nextState = { ...nextState, lastSurvivorId: sole };
    commands.push({ type: 'damageScale', id: sole, scale: survivorDamageScale(sole, true) });
    if (sole === 'player') {
      commands.push({ type: 'notice', key: 'infection.lastSurvivor' });
    }
  } else if (survivors.length === 0) {
    return resolveRound(nextState, 'infection.overrun', nextActors, commands);
  }

  return { state: nextState, commands };
}

function handleTick(state, rawDt) {
  if (typeof rawDt !== 'number' || !Number.isFinite(rawDt) || rawDt <= 0) {
    return { state, commands: [] };
  }
  const dt = Math.min(DT_CAP, rawDt);
  const commands = [];

  if (state.phase === 'prep') {
    const nextPrep = state.prepRemaining - dt;
    if (nextPrep > EPS) {
      return {
        state: {
          ...state,
          prepRemaining: nextPrep,
          roundRemaining: Math.max(0, state.roundRemaining - dt),
        },
        commands: [],
      };
    }
    return startCombat(state, dt, commands);
  }

  const nextRoundRemaining = state.roundRemaining - dt;
  if (nextRoundRemaining <= EPS) {
    return resolveRound(state, 'infection.dawn', state.actors, commands);
  }

  let actorsChanged = false;
  const nextActors = state.actors.map((actor) => {
    if (actor.role !== 'infected') return actor;

    if (actor.alive && actor.slowTimer > 0) {
      actorsChanged = true;
      const nextSlow = actor.slowTimer - dt;
      if (nextSlow <= EPS) {
        commands.push({ type: 'speed', id: actor.id, scale: INFECTED_SPEED });
        return { ...actor, slowTimer: 0 };
      }
      return { ...actor, slowTimer: nextSlow };
    }

    if (!actor.alive && actor.canRespawn && actor.respawnTimer > 0) {
      actorsChanged = true;
      const nextRespawn = actor.respawnTimer - dt;
      if (nextRespawn <= EPS) {
        const hp = actor.isMother ? MOTHER_HP : INFECTED_HP;
        commands.push({ type: 'respawn', id: actor.id, hp, place: 'far' });
        commands.push({ type: 'speed', id: actor.id, scale: INFECTED_SPEED });
        return { ...actor, alive: true, respawnTimer: 0, slowTimer: 0 };
      }
      return { ...actor, respawnTimer: nextRespawn };
    }

    return actor;
  });

  let nextAmmo = state.ammoTimer - dt;
  if (nextAmmo <= EPS) {
    nextAmmo = nextAmmo + AMMO_INTERVAL;
    if (nextAmmo <= EPS) nextAmmo = AMMO_INTERVAL;
    for (const actor of nextActors) {
      if (actor.role === 'survivor' && actor.alive) {
        commands.push({ type: 'refill', id: actor.id, what: 'reserve' });
      }
    }
  }

  return {
    state: {
      ...state,
      roundRemaining: nextRoundRemaining,
      ammoTimer: nextAmmo,
      actors: actorsChanged ? nextActors : state.actors,
    },
    commands,
  };
}

function handleHit(state, event) {
  if (state.phase !== 'combat') return { state, commands: [] };
  const attackerId = event.attacker;
  const victimId = event.victim;
  const weapon = event.weapon;
  if (!attackerId || !victimId || attackerId === victimId) return { state, commands: [] };

  const attacker = state.actors.find((a) => a.id === attackerId);
  const victim = state.actors.find((a) => a.id === victimId);
  if (!attacker || !victim || !attacker.alive || !victim.alive) {
    return { state, commands: [] };
  }

  // Infected melee hit converts survivor immediately.
  if (attacker.role === 'infected' && victim.role === 'survivor' && weapon === 'knife') {
    const commands = [];
    const nextActors = state.actors.map((actor) => {
      if (actor.id === attackerId) {
        return {
          ...actor,
          score: actor.score + SCORE_CONVERT,
          conversions: actor.conversions + 1,
        };
      }
      if (actor.id === victimId) {
        return {
          ...actor,
          role: 'infected',
          isMother: false,
          alive: true,
          canRespawn: true,
          respawnTimer: 0,
          slowTimer: 0,
        };
      }
      return actor;
    });

    commands.push({ type: 'convert', id: victimId, team: TEAM_INFECTED, kind: 'infected', hp: INFECTED_HP });
    commands.push({ type: 'speed', id: victimId, scale: INFECTED_SPEED });
    commands.push({ type: 'loadout', id: victimId, weapon: 'knife', lock: true });

    let lastSurvivorId = state.lastSurvivorId;
    const wasLast = lastSurvivorId === victimId;
    if (wasLast) {
      lastSurvivorId = null;
    }
    if (wasLast || victimId !== 'player') {
      commands.push({ type: 'damageScale', id: victimId, scale: 1 });
    }

    const survivors = nextActors.filter((a) => a.role === 'survivor' && a.alive);
    if (survivors.length === 0) {
      return resolveRound({ ...state, lastSurvivorId }, 'infection.overrun', nextActors, commands);
    }

    if (survivors.length === 1 && lastSurvivorId !== survivors[0].id) {
      lastSurvivorId = survivors[0].id;
      commands.push({ type: 'damageScale', id: lastSurvivorId, scale: survivorDamageScale(lastSurvivorId, true) });
      if (lastSurvivorId === 'player') {
        commands.push({ type: 'notice', key: 'infection.lastSurvivor' });
      }
    }

    return {
      state: {
        ...state,
        lastSurvivorId,
        actors: nextActors,
      },
      commands,
    };
  }

  // Survivor bullet hit slows infected by 25% for 0.3s without stacking.
  if (attacker.role === 'survivor' && victim.role === 'infected' && weapon && weapon !== 'knife') {
    const nextActors = state.actors.map((actor) => (
      actor.id === victimId
        ? { ...actor, slowTimer: SLOW_DURATION }
        : actor
    ));
    return {
      state: { ...state, actors: nextActors },
      commands: [{ type: 'speed', id: victimId, scale: INFECTED_SLOW_SPEED, seconds: SLOW_DURATION }],
    };
  }

  return { state, commands: [] };
}

function handleDown(state, event) {
  if (state.phase !== 'combat') return { state, commands: [] };
  const victimId = event.victim;
  const killerId = event.killer;
  const weapon = event.weapon;
  const permanent = Boolean(event.head) || weapon === 'knife';
  if (!victimId) return { state, commands: [] };

  const victim = state.actors.find((a) => a.id === victimId);
  if (!victim || !victim.alive || victim.role !== 'infected') {
    return { state, commands: [] };
  }

  const killer = killerId && killerId !== victimId
    ? state.actors.find((a) => a.id === killerId)
    : null;
  const awardKiller = Boolean(killer && killer.role === 'survivor');

  const nextActors = state.actors.map((actor) => {
    if (actor.id === victimId) {
      return {
        ...actor,
        alive: false,
        canRespawn: !permanent,
        respawnTimer: permanent ? 0 : RESPAWN_SECONDS,
        slowTimer: 0,
      };
    }
    if (awardKiller && actor.id === killerId) {
      return {
        ...actor,
        score: actor.score + SCORE_DOWN,
        downs: actor.downs + 1,
      };
    }
    return actor;
  });

  const anyInfectedActive = nextActors.some(
    (actor) => actor.role === 'infected' && (actor.alive || actor.canRespawn),
  );
  if (!anyInfectedActive) {
    return resolveRound(state, 'infection.dawn', nextActors, []);
  }

  return {
    state: { ...state, actors: nextActors },
    commands: [],
  };
}

export default {
  id: 'infection',
  cast: TARGET_ACTORS,

  create({ seed = 42, district = 'harbor', primary = 'rifle', difficulty = 'standard', actors = [] } = {}) {
    const safeSeed = Number.isFinite(seed) ? Math.trunc(seed) : 42;
    return {
      seed: safeSeed,
      rng: initRng(safeSeed),
      district: typeof district === 'string' && district ? district : 'harbor',
      primary: primary === 'sniper' ? 'sniper' : 'rifle',
      difficulty: typeof difficulty === 'string' && difficulty ? difficulty : 'standard',
      round: 1,
      phase: 'prep',
      prepRemaining: PREP_SECONDS,
      roundRemaining: ROUND_SECONDS,
      ammoTimer: AMMO_INTERVAL,
      playerWasMother: false,
      lastSurvivorId: null,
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
        const nextState = beginRound(state, 1, state.actors, commands, { resetActors: false });
        return { state: nextState, commands };
      }

      case 'tick':
        return handleTick(state, event.dt);

      case 'hit':
        return handleHit(state, event);

      case 'down':
        return handleDown(state, event);

      case 'choose':
      case 'mapReady':
        return { state, commands: [] };

      default:
        return { state, commands: [] };
    }
  },

  rules(state) {
    const playerIsLast = state.phase === 'combat' && state.lastSurvivorId === 'player';
    const base = {
      rivalry: 'teams',
      autoRespawn: false,
      maxShooters: Math.max(TARGET_ACTORS, state.actors.length),
      profiles: {
        infected: {
          speed: INFECTED_PROFILE_SPEED,
          cooldown: INFECTED_PROFILE_COOLDOWN,
        },
      },
    };
    if (playerIsLast) {
      base.player = { infiniteReserve: true };
    } else if (state.actors.some((actor) => actor.id === 'player' && actor.role === 'infected')) {
      base.player = { damageTaken: PLAYER_INFECTED_DAMAGE_TAKEN };
    }
    return base;
  },

  hud(state) {
    const ranks = sortRanks(state.actors);
    let survivors = 0;
    let infected = 0;
    let playerActor = null;
    for (const actor of state.actors) {
      if (actor.id === 'player') playerActor = actor;
      if (actor.role === 'infected') infected++;
      else if (actor.alive) survivors++;
    }
    const roleKey = playerActor?.role === 'infected'
      ? (playerActor.isMother ? 'mode.infection.role.mother' : 'mode.infection.role.infected')
      : 'mode.infection.role.survivor';
    const lines = [
      { label: 'mode.infection.round', value: `${state.round}/${TOTAL_ROUNDS}` },
      ...(state.phase === 'prep'
        ? [{ label: 'mode.infection.prep', value: `${Math.max(0, Math.ceil(state.prepRemaining))}s` }]
        : [
            { label: 'mode.infection.survivors', value: String(survivors) },
            { label: 'mode.infection.infected', value: String(infected) },
          ]),
      { label: 'mode.infection.role', value: roleKey },
    ];
    return {
      title: 'mode.infection.title',
      clock: state.roundRemaining,
      lines,
      ranks,
      respawn: playerActor?.canRespawn ? playerActor.respawnTimer : null,
    };
  },
};
