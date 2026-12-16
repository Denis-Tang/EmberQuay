import { isEnglish } from './i18n.js';

export const VIEW_RANGE = 37;
export const SHOT_RANGE = 44;
export const BOT_SPAWN_SHIELD = .88;
export const BOT_COUNT_MIN = 0;
export const BOT_COUNT_MAX = 10;
export const DEFAULT_BOT_COUNT = 6;
export const BOT_DIFFICULTY_IDS = Object.freeze(['easy', 'standard', 'hard']);
export const DEFAULT_BOT_DIFFICULTY = 'standard';

export const BOT_DIFFICULTY_META = Object.freeze({
  easy: Object.freeze({
    id: 'easy', label: '休闲', desc: '反应更慢、伤害与命中更温和，不易被秒杀',
    enLabel: 'Casual', enDesc: 'Slower reactions, gentler aim and damage — ideal for warming up',
  }),
  standard: Object.freeze({
    id: 'standard', label: '标准', desc: '默认强度，保持当前对局节奏与手感',
    enLabel: 'Standard', enDesc: 'Balanced default pace and tactical gunfight intensity',
  }),
  hard: Object.freeze({
    id: 'hard', label: '精英', desc: '索敌更快、点射更紧凑，更具对抗压迫感',
    enLabel: 'Elite', enDesc: 'Faster acquisition, tighter bursts, and high combat pressure',
  }),
});

// 'standard' preserves the exact historic constants and RNG draw order verified against f18772b.
const DIFFICULTY_PROFILES = Object.freeze({
  easy: Object.freeze({
    combatSpeedBase: 2.55, combatSpeedSpan: .60, rangeBase: 9.5, rangeSpan: 5.5,
    styleAccBase: .76, styleAccSpan: .14,
    firstShotBase: 1.05, firstShotSpan: .55,
    reactionBase: .62, reactionSpan: .48,
    initialThinkBase: .12, initialThinkSpan: .34,
    thinkBase: .26, thinkSpan: .20,
    accMin: .16, accMax: .56, accBase: .54, accDrop: .013, headChance: .02,
    preciseBase: .135, preciseSlope: .0035, missBase: .44, missSpan: .84, missSlope: .017,
    headDamage: 24, bodyDamage: 12, damageSpread: 5,
    burstMin: 2, burstSpan: 2, shotIntervalBase: .25, shotIntervalSpan: .12,
    burstPauseBase: .86, burstPauseSpan: .78,
  }),
  standard: Object.freeze({
    combatSpeedBase: 3.05, combatSpeedSpan: .75, rangeBase: 8.3, rangeSpan: 5,
    styleAccBase: .91, styleAccSpan: .15,
    firstShotBase: .68, firstShotSpan: .43,
    reactionBase: .28, reactionSpan: .32,
    initialThinkBase: .06, initialThinkSpan: .28,
    thinkBase: .16, thinkSpan: .15,
    accMin: .25, accMax: .83, accBase: .79, accDrop: .014, headChance: .09,
    preciseBase: .090, preciseSlope: .002, missBase: .36, missSpan: .72, missSlope: .014,
    headDamage: 41, bodyDamage: 19, damageSpread: 7,
    burstMin: 2, burstSpan: 3, shotIntervalBase: .16, shotIntervalSpan: .09,
    burstPauseBase: .46, burstPauseSpan: .63,
  }),
  hard: Object.freeze({
    combatSpeedBase: 3.35, combatSpeedSpan: .80, rangeBase: 7.8, rangeSpan: 4.6,
    styleAccBase: .98, styleAccSpan: .16,
    firstShotBase: .42, firstShotSpan: .28,
    reactionBase: .16, reactionSpan: .17,
    initialThinkBase: .04, initialThinkSpan: .18,
    thinkBase: .11, thinkSpan: .10,
    accMin: .36, accMax: .92, accBase: .88, accDrop: .011, headChance: .17,
    preciseBase: .070, preciseSlope: .0016, missBase: .28, missSpan: .56, missSlope: .011,
    headDamage: 49, bodyDamage: 23, damageSpread: 7,
    burstMin: 3, burstSpan: 3, shotIntervalBase: .12, shotIntervalSpan: .06,
    burstPauseBase: .28, burstPauseSpan: .36,
  }),
});

const AIM_RATE = 12;
const FIRE_AIM = .65;
const FIRE_ANGLE = .195;
const TAU = Math.PI * 2;

export const isBotDifficulty = value => typeof value === 'string' && Object.hasOwn(DIFFICULTY_PROFILES, value);
export const normalizeBotDifficulty = value => isBotDifficulty(value) ? value : DEFAULT_BOT_DIFFICULTY;
export const botDifficultyLabel = (value, locale) => {
  const meta = BOT_DIFFICULTY_META[normalizeBotDifficulty(value)];
  return isEnglish(locale) ? meta.enLabel : meta.label;
};
export const botDifficultyDesc = (value, locale) => {
  const meta = BOT_DIFFICULTY_META[normalizeBotDifficulty(value)];
  return isEnglish(locale) ? meta.enDesc : meta.desc;
};
export const isBotCount = value => Number.isInteger(value) && value >= BOT_COUNT_MIN && value <= BOT_COUNT_MAX;
export const normalizeBotCount = value => Number.isFinite(value)
  ? Math.max(BOT_COUNT_MIN, Math.min(BOT_COUNT_MAX, Math.round(value))) : DEFAULT_BOT_COUNT;

function botDifficultyProfile(difficulty) {
  return DIFFICULTY_PROFILES[difficulty] ?? DIFFICULTY_PROFILES.standard;
}

export function botStyle(random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  return {
    combatSpeed: p.combatSpeedBase + random()*p.combatSpeedSpan,
    range: p.rangeBase + random()*p.rangeSpan,
    accuracy: p.styleAccBase + random()*p.styleAccSpan,
  };
}

export function botFirstShot(random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  return p.firstShotBase + random()*p.firstShotSpan;
}
export function botReaction(random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  return p.reactionBase + random()*p.reactionSpan;
}
export function botInitialThink(random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  return p.initialThinkBase + random()*p.initialThinkSpan;
}
export function botThink(random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  return p.thinkBase + random()*p.thinkSpan;
}

export function advanceBotAim(aim, hasTarget, dt) {
  return aim + ((hasTarget ? 1 : 0) - aim) * (1-Math.exp(-dt*AIM_RATE));
}

export function botReadyToFire({shotIn, aim}, shield) {
  return !(shotIn > 0 || shield > 0 || aim < FIRE_AIM);
}

export function botShotAligned(horizontal, angle) {
  return !(horizontal > VIEW_RANGE || Math.abs(angle) > FIRE_ANGLE);
}

// Lateral is scaled by horizontal muzzle-to-target distance when placing the aim point.
export function botShotError(horizontal, styleAccuracy, planar, headLift, random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  const accuracy = Math.max(p.accMin, Math.min(p.accMax, (p.accBase-horizontal*p.accDrop) * styleAccuracy));
  const precise = random() < accuracy;
  const tight = random() < p.headChance;
  const error = precise
    ? random() * (p.preciseBase + horizontal*p.preciseSlope)
    : p.missBase + random()*(p.missSpan+horizontal*p.missSlope);
  const scatter = random()*TAU;
  const lateral = Math.cos(scatter)*error/planar;
  const vertical = Math.sin(scatter)*error + (precise && tight ? headLift : 0);
  return {lateral, vertical};
}

export function botDamage(head, random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  return (head ? p.headDamage : p.bodyDamage) + Math.floor(random()*p.damageSpread);
}

export function advanceBotBurst(gun, random, difficulty = DEFAULT_BOT_DIFFICULTY) {
  const p = botDifficultyProfile(difficulty);
  if (gun.burst <= 0) gun.burst = p.burstMin + Math.floor(random()*p.burstSpan);
  gun.burst--;
  gun.shotIn = gun.burst
    ? p.shotIntervalBase + random()*p.shotIntervalSpan
    : p.burstPauseBase + random()*p.burstPauseSpan;
}
