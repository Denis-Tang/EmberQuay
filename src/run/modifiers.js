// Pure damage & player modifier calculations for Expedition perks and heat tiers.
// Formula: base * (1 + sum(additive)) * product(top 2 conditional multipliers), capped at 3x.

export const BASE_PLAYER_HP = 100;
export const BASE_PLAYER_SHIELD = 50;
export const MAX_DAMAGE_MULTIPLIER = 3;
export const MAX_FIRE_RATE_MULTIPLIER = 1.35;
export const MAX_SPEED_MULTIPLIER = 1.12;
export const BOSS_HEADSHOT_CAP = 1.5;

const WEAPON_DAMAGE = Object.freeze({
  rifle: Object.freeze({ body: 37, head: 112 }),
  sniper: Object.freeze({ body: 105, head: 180 }),
  pistol: Object.freeze({ body: 32, head: 96 }),
});

function tierOf(perks, id) {
  const value = perks && Object.hasOwn(perks, id) ? perks[id] : 0;
  return value >= 2 ? 2 : value >= 1 ? 1 : 0;
}

export function playerMoveSpeed(perks) {
  const tier = tierOf(perks, 'light-step');
  const scale = tier === 2 ? 1.09 : tier === 1 ? 1.05 : 1;
  return Math.min(MAX_SPEED_MULTIPLIER, scale);
}

export function playerMaxShield(perks) {
  const tier = tierOf(perks, 'thick-shield');
  const bonus = tier === 2 ? 40 : tier === 1 ? 20 : 0;
  return BASE_PLAYER_SHIELD + bonus;
}

export function computePlayerModifiers({ perks = {}, timers = {}, heat = 0 } = {}) {
  const mods = {};

  const extMag = tierOf(perks, 'extended-mag');
  if (extMag) mods.magazine = extMag === 2 ? 1.5 : 1.25;

  const quickHands = tierOf(perks, 'quick-hands');
  if (quickHands) mods.reload = quickHands === 2 ? 0.72 : 0.85;

  const spray = tierOf(perks, 'spray-control');
  if (spray) mods.spread = spray === 2 ? 0.55 : 0.75;

  const rapid = tierOf(perks, 'rapid-fire');
  if (rapid) mods.fireRate = Math.min(MAX_FIRE_RATE_MULTIPLIER, rapid === 2 ? 1.15 : 1.08);

  const thick = tierOf(perks, 'thick-shield');
  if (thick) mods.shieldMax = thick === 2 ? 40 : 20;

  const fastCharge = tierOf(perks, 'fast-charge');
  const heatDelay = heat >= 2 ? 2 : 0;
  const perkDelay = fastCharge === 2 ? -2 : fastCharge === 1 ? -1 : 0;
  const totalDelay = heatDelay + perkDelay;
  if (totalDelay !== 0) mods.shieldDelay = totalDelay;

  const quickDraw = tierOf(perks, 'quick-draw');
  if (quickDraw) mods.drawTime = quickDraw === 2 ? 0.6 : 0.75;

  const pierce = tierOf(perks, 'pierce');
  if (pierce) mods.pierce = pierce;

  if ((timers.freeAmmo ?? 0) > 0) mods.freeAmmo = true;
  if ((timers.shadowStep ?? 0) > 0) mods.detectRange = 0.5;
  if ((timers.oneLine ?? 0) > 0) mods.noCooldown = true;

  return mods;
}

export function bossHeadshotCorrection(weapon) {
  const table = Object.hasOwn(WEAPON_DAMAGE, weapon) ? WEAPON_DAMAGE[weapon] : null;
  if (!table || !(table.head > 0)) return 1;
  const maxHeadDamage = table.body * BOSS_HEADSHOT_CAP;
  return table.head > maxHeadDamage ? maxHeadDamage / table.head : 1;
}

export function computeDamageScale({ perks = {}, bossIds = [] }, shot) {
  if (!shot || typeof shot !== 'object') return 1;

  // Incoming damage to player: Hold Ground reduces damage when crouched & stationary.
  if (shot.victim === 'player' && shot.attacker !== 'player') {
    const hold = tierOf(perks, 'hold-ground');
    if (hold && shot.braced) return hold === 2 ? 0.82 : 0.9;
    return 1;
  }

  // Only scale player outgoing attacks.
  if (shot.attacker !== 'player') return 1;

  const weapon = shot.weapon;
  const isGun = weapon === 'rifle' || weapon === 'sniper' || weapon === 'pistol';

  // Additive bonuses: Weakpoint (headshot) + Steady Breath (consecutive sniper hits).
  let additive = 0;

  const weakpoint = tierOf(perks, 'weakpoint');
  if (weakpoint && shot.head) {
    additive += weakpoint === 2 ? 0.35 : 0.2;
  }

  const steady = tierOf(perks, 'steady-breath');
  if (steady && weapon === 'sniper' && Number.isFinite(shot.streak) && shot.streak > 0) {
    const stacks = Math.min(3, Math.floor(shot.streak));
    additive += stacks * (steady === 2 ? 0.25 : 0.15);
  }

  // Conditional multiplicative bonuses: keep at most the two strongest.
  const conditionals = [];

  const firstRound = tierOf(perks, 'first-round');
  if (firstRound && isGun && shot.round === 1) {
    conditionals.push(firstRound === 2 ? 2.0 : 1.6);
  }

  const lastRounds = tierOf(perks, 'last-rounds');
  if (lastRounds && isGun && Number.isFinite(shot.left) && shot.left >= 0 && shot.left < 5) {
    conditionals.push(lastRounds === 2 ? 1.7 : 1.4);
  }

  const shieldBreak = tierOf(perks, 'shield-break');
  if (shieldBreak && typeof shot.brokenFor === 'number' && Number.isFinite(shot.brokenFor)
    && shot.brokenFor >= 0 && shot.brokenFor <= 3) {
    conditionals.push(shieldBreak === 2 ? 1.4 : 1.25);
  }

  const closeQuarters = tierOf(perks, 'close-quarters');
  if (closeQuarters && typeof shot.distance === 'number' && Number.isFinite(shot.distance)
    && shot.distance <= 5) {
    conditionals.push(closeQuarters === 2 ? 1.25 : 1.15);
  }

  const sidearmRelay = tierOf(perks, 'sidearm-relay');
  if (sidearmRelay && weapon === 'pistol' && typeof shot.relay === 'number' && Number.isFinite(shot.relay)) {
    const limit = sidearmRelay === 2 ? 8 : 4;
    if (shot.relay >= 1 && shot.relay <= limit) {
      conditionals.push(1.5);
    }
  }

  conditionals.sort((a, b) => b - a);
  let scale = 1 + additive;
  if (conditionals.length >= 1) scale *= conditionals[0];
  if (conditionals.length >= 2) scale *= conditionals[1];

  // Enforce global 3x offensive damage cap before pierce attenuation & boss headshot cap.
  scale = Math.min(MAX_DAMAGE_MULTIPLIER, scale);

  if (typeof shot.pierced === 'number' && Number.isFinite(shot.pierced) && shot.pierced > 0) {
    scale *= Math.pow(0.7, Math.floor(shot.pierced));
  }

  if (shot.head && Array.isArray(bossIds) && bossIds.includes(shot.victim)) {
    scale *= bossHeadshotCorrection(weapon);
  }

  return scale;
}
