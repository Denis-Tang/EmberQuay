// Expedition enemy stats, difficulty multipliers, and cumulative heat tiers.

export const DIFFICULTIES = Object.freeze({
  easy: Object.freeze({ hpScale: 0.85, damageScale: 0.7, maxShooters: 2, revives: 1, reviveHp: 100 }),
  standard: Object.freeze({ hpScale: 1, damageScale: 1, maxShooters: 2, revives: 1, reviveHp: 40 }),
  hard: Object.freeze({ hpScale: 1.15, damageScale: 1.25, maxShooters: 3, revives: 0, reviveHp: 0 }),
});

export const BASE_ENEMIES = Object.freeze({
  soldier: Object.freeze({
    hp: 80, damage: 9, weapon: 'rifle', speed: 5.0,
  }),
  melee: Object.freeze({
    hp: 60, damage: 25, weapon: 'knife', speed: 5.55, windup: 0.35, stepWeight: 1.35,
  }),
  sniper: Object.freeze({
    hp: 60, damage: 45, weapon: 'sniper', speed: 4.1, aimTime: 1.2,
  }),
  heavy: Object.freeze({
    hp: 300, damage: 7, weapon: 'rifle', speed: 3.45, suppressTime: 2.5, pauseTime: 1.5, scale: 1.15,
  }),
  elite: Object.freeze({
    hp: 900, damage: 12, weapon: 'rifle', speed: 5.0, repositionInterval: 8,
  }),
  boss: Object.freeze({
    hp: 2600, damage: 12, weapon: 'rifle', speed: 5.1,
    sweepInterval: 5.2, sweepTelegraph: 0.9, sweepDuration: 1.4,
    phase3Speed: 6.35, volleyDuration: 1.6, vulnerableDuration: 2.0,
  }),
});

export function normalizeDifficulty(difficulty) {
  if (difficulty === 'easy' || difficulty === 'hard') return difficulty;
  return 'standard';
}

export function normalizeHeat(heat) {
  if (typeof heat !== 'number' || !Number.isFinite(heat)) return 0;
  return Math.max(0, Math.min(8, Math.trunc(heat)));
}

export function heatConfig(heat) {
  const level = normalizeHeat(heat);
  return {
    heat: level,
    reactionTime: level >= 1 ? 0.9 : 1,
    shieldDelay: level >= 2 ? 2 : 0,
    minShooters: level >= 3 ? 3 : 2,
    hpScale: level >= 4 ? 1.15 : 1,
    stationHeal: level >= 5 ? 20 : 40,
    earlySniper: level >= 6,
    eliteCount: level >= 7 ? 2 : 1,
    damageScale: level >= 8 ? 1.15 : 1,
  };
}

function cleanNumber(value) {
  return Math.round(value * 10000) / 10000;
}

export function enemyHp(kind, difficulty = 'standard', heat = 0) {
  const base = Object.hasOwn(BASE_ENEMIES, kind) ? BASE_ENEMIES[kind] : BASE_ENEMIES.soldier;
  const diff = DIFFICULTIES[normalizeDifficulty(difficulty)];
  const h = heatConfig(heat);
  return cleanNumber(base.hp * diff.hpScale * h.hpScale);
}

export function maxShootersFor(difficulty = 'standard', heat = 0) {
  const diff = DIFFICULTIES[normalizeDifficulty(difficulty)];
  const h = heatConfig(heat);
  return Math.max(diff.maxShooters, h.minShooters);
}

export function buildEnemyProfiles(difficulty = 'standard', heat = 0) {
  const diff = DIFFICULTIES[normalizeDifficulty(difficulty)];
  const h = heatConfig(heat);
  const dmgScale = diff.damageScale * h.damageScale;
  const hpScale = diff.hpScale * h.hpScale;

  const profiles = {};
  for (const [kind, base] of Object.entries(BASE_ENEMIES)) {
    profiles[kind] = {
      ...base,
      hp: cleanNumber(base.hp * hpScale),
      damage: cleanNumber(base.damage * dmgScale),
    };
  }
  return profiles;
}
