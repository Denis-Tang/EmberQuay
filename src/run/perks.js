// Expedition perk catalog, weapon eligibility, starter unlocks, prices, and draft selection.
import { PERK_IDS } from './story.js';
import { pickWeighted } from './rng.js';

export const MAX_PERK_LEVEL = 2;

export const PERK_DEFS = Object.freeze({
  // Precision (精准)
  weakpoint: Object.freeze({
    id: 'weakpoint', line: 'precision', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '弱点标定', en: 'Weakpoint' },
    effect: { zh: '爆头伤害 +20% / +35%', en: 'Headshot damage +20% / +35%' },
  }),
  'shell-return': Object.freeze({
    id: 'shell-return', line: 'precision', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '回收弹壳', en: 'Shell Return' },
    effect: { zh: '爆头击倒返还 4 / 7 发', en: 'Headshot kill refunds 4 / 7 rounds' },
  }),
  'steady-breath': Object.freeze({
    id: 'steady-breath', line: 'precision', core: false, weapon: 'sniper', starter: false, price: 60,
    name: { zh: '稳定呼吸', en: 'Steady Breath' },
    effect: { zh: '狙击连中每次 +15% / +25%，最多 3 层', en: 'Consecutive sniper hits +15% / +25% (max 3)' },
  }),
  'first-round': Object.freeze({
    id: 'first-round', line: 'precision', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '首发命中', en: 'First Round' },
    effect: { zh: '弹匣第 1 发伤害 +60% / +100%', en: 'First mag round +60% / +100% damage' },
  }),
  pierce: Object.freeze({
    id: 'pierce', line: 'precision', core: false, weapon: 'any', starter: false, price: 80,
    name: { zh: '穿透弹', en: 'Piercing Round' },
    effect: { zh: '穿透 1 / 2 名敌人，每次减伤 30%', en: 'Pierces 1 / 2 enemies (-30% each)' },
  }),
  'one-line': Object.freeze({
    id: 'one-line', line: 'precision', core: true, weapon: 'sniper', starter: false, price: 120,
    name: { zh: '一线', en: 'One Line' },
    effect: { zh: '狙击爆头击倒后 1.5 秒内下发免冷却', en: 'Sniper headshot kill removes bolt delay for 1.5s' },
  }),

  // Firepower (火力)
  'extended-mag': Object.freeze({
    id: 'extended-mag', line: 'firepower', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '扩容弹匣', en: 'Extended Mag' },
    effect: { zh: '弹匣容量 +25% / +50%', en: 'Magazine capacity +25% / +50%' },
  }),
  'quick-hands': Object.freeze({
    id: 'quick-hands', line: 'firepower', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '快手', en: 'Quick Hands' },
    effect: { zh: '换弹时间 -15% / -28%', en: 'Reload time -15% / -28%' },
  }),
  'spray-control': Object.freeze({
    id: 'spray-control', line: 'firepower', core: false, weapon: 'rifle', starter: false, price: 60,
    name: { zh: '越打越准', en: 'Spray Control' },
    effect: { zh: '连射 10 发后扩散 -25% / -45%', en: 'After 10 burst shots, spread -25% / -45%' },
  }),
  'last-rounds': Object.freeze({
    id: 'last-rounds', line: 'firepower', core: false, weapon: 'any', starter: false, price: 80,
    name: { zh: '尾弹', en: 'Last Rounds' },
    effect: { zh: '最后 5 发伤害 +40% / +70%', en: 'Final 5 rounds +40% / +70% damage' },
  }),
  'rapid-fire': Object.freeze({
    id: 'rapid-fire', line: 'firepower', core: false, weapon: 'rifle', starter: true, price: 0,
    name: { zh: '急速射击', en: 'Rapid Fire' },
    effect: { zh: '步枪射速 +8% / +15%', en: 'Rifle fire rate +8% / +15%' },
  }),
  'no-ceasefire': Object.freeze({
    id: 'no-ceasefire', line: 'firepower', core: true, weapon: 'any', starter: true, price: 0,
    name: { zh: '不停火', en: 'No Ceasefire' },
    effect: { zh: '击倒后 2 秒内射击不耗弹', en: 'Free ammo for 2s after any kill' },
  }),

  // Survival (生存)
  'thick-shield': Object.freeze({
    id: 'thick-shield', line: 'survival', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '厚护盾', en: 'Thick Shield' },
    effect: { zh: '护盾上限 +20 / +40', en: 'Max shield +20 / +40' },
  }),
  'fast-charge': Object.freeze({
    id: 'fast-charge', line: 'survival', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '快速充能', en: 'Fast Charge' },
    effect: { zh: '护盾恢复等待 -1 / -2 秒', en: 'Shield regen delay -1s / -2s' },
  }),
  'shield-break': Object.freeze({
    id: 'shield-break', line: 'survival', core: false, weapon: 'any', starter: false, price: 80,
    name: { zh: '破盾反击', en: 'Shield Break' },
    effect: { zh: '破盾后 3 秒内伤害 +25% / +40%', en: '+25% / +40% damage for 3s on shield break' },
  }),
  'first-aid': Object.freeze({
    id: 'first-aid', line: 'survival', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '急救', en: 'First Aid' },
    effect: { zh: '每击倒 5 人回 10 / 18 生命', en: 'Heal 10 / 18 HP every 5 kills' },
  }),
  'hold-ground': Object.freeze({
    id: 'hold-ground', line: 'survival', core: false, weapon: 'any', starter: false, price: 60,
    name: { zh: '坚守', en: 'Hold Ground' },
    effect: { zh: '蹲下静止时减伤 10% / 18%', en: 'Take 10% / 18% less damage crouched still' },
  }),
  'last-breath': Object.freeze({
    id: 'last-breath', line: 'survival', core: true, weapon: 'any', starter: true, price: 0,
    name: { zh: '最后一口气', en: 'Last Breath' },
    effect: { zh: '每站一次致命伤留 1 血回满护盾', en: 'Survive lethal hit at 1 HP + full shield (1/stop)' },
  }),

  // Mobility (机动)
  'light-step': Object.freeze({
    id: 'light-step', line: 'mobility', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '轻装', en: 'Light Step' },
    effect: { zh: '移速 +5% / +9%', en: 'Move speed +5% / +9%' },
  }),
  'quick-draw': Object.freeze({
    id: 'quick-draw', line: 'mobility', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '快拔', en: 'Quick Draw' },
    effect: { zh: '切枪时间 -25% / -40%', en: 'Weapon swap time -25% / -40%' },
  }),
  'sidearm-relay': Object.freeze({
    id: 'sidearm-relay', line: 'mobility', core: false, weapon: 'any', starter: false, price: 80,
    name: { zh: '副手接力', en: 'Sidearm Relay' },
    effect: { zh: '主枪打空切手枪前 4 / 8 发 +50%', en: 'Empty primary -> pistol first 4 / 8 shots +50%' },
  }),
  'close-quarters': Object.freeze({
    id: 'close-quarters', line: 'mobility', core: false, weapon: 'any', starter: true, price: 0,
    name: { zh: '贴身', en: 'Close Quarters' },
    effect: { zh: '5 米内伤害 +15% / +25%', en: '+15% / +25% damage within 5m' },
  }),
  'blade-guard': Object.freeze({
    id: 'blade-guard', line: 'mobility', core: false, weapon: 'any', starter: false, price: 80,
    name: { zh: '刀锋回盾', en: 'Blade Guard' },
    effect: { zh: '近战击倒回 20 / 35 护盾', en: 'Melee kill restores 20 / 35 shield' },
  }),
  'shadow-step': Object.freeze({
    id: 'shadow-step', line: 'mobility', core: true, weapon: 'any', starter: false, price: 120,
    name: { zh: '影步', en: 'Shadow Step' },
    effect: { zh: '近战击倒后 3 秒内敌方发现距离减半', en: 'Melee kill halves enemy detection range for 3s' },
  }),
});

export const CORE_PERK_IDS = Object.freeze(
  PERK_IDS.filter(id => PERK_DEFS[id].core),
);

export const STARTER_PERK_IDS = Object.freeze(
  PERK_IDS.filter(id => PERK_DEFS[id].starter),
);

export const PERK_PRICES = Object.freeze(
  Object.fromEntries(
    PERK_IDS.filter(id => !PERK_DEFS[id].starter).map(id => [id, PERK_DEFS[id].price]),
  ),
);

export function isPerkUsable(id, primary) {
  const def = Object.hasOwn(PERK_DEFS, id) ? PERK_DEFS[id] : null;
  if (!def) return false;
  if (def.weapon === 'rifle') return primary === 'rifle';
  if (def.weapon === 'sniper') return primary === 'sniper';
  return true;
}

export function isPrimarySpecific(id, primary) {
  const def = Object.hasOwn(PERK_DEFS, id) ? PERK_DEFS[id] : null;
  if (!def) return false;
  if (def.weapon === primary) return true;
  // General gun perks apply to both rifle and sniper.
  return def.weapon === 'any' && id !== 'sidearm-relay' && id !== 'blade-guard' && id !== 'shadow-step';
}

export function lineCounts(perks) {
  const counts = { precision: 0, firepower: 0, survival: 0, mobility: 0 };
  if (!perks || typeof perks !== 'object') return counts;
  for (const [id, level] of Object.entries(perks)) {
    if (!Object.hasOwn(PERK_DEFS, id) || !(level > 0)) continue;
    counts[PERK_DEFS[id].line] += level;
  }
  return counts;
}

export function draftPerks({ rng, unlocked, perks, primary, guaranteeCore = false, count = 3 }) {
  const counts = lineCounts(perks);
  const seen = new Set();
  const eligible = [];
  for (const id of unlocked) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (!isPerkUsable(id, primary)) continue;
    const level = perks[id] ?? 0;
    if (level >= MAX_PERK_LEVEL) continue;
    eligible.push(id);
  }

  let curRng = rng;
  const picked = [];
  const weightOf = (id) => (counts[PERK_DEFS[id].line] >= 2 ? 1.5 : 1);

  const drawFrom = (pool) => {
    const available = pool.filter(id => !picked.includes(id));
    if (!available.length) return null;
    const weighted = available.map(id => ({ item: id, weight: weightOf(id) }));
    const res = pickWeighted(curRng, 'perk', weighted);
    curRng = res.rng;
    if (res.item) picked.push(res.item);
    return res.item;
  };

  // Guarantee at least one core card when entering from a core route.
  if (guaranteeCore) {
    const corePool = eligible.filter(id => PERK_DEFS[id].core);
    if (corePool.length) drawFrom(corePool);
  }

  // Guarantee at least one card applicable to the current primary weapon.
  if (picked.length < count && !picked.some(id => isPrimarySpecific(id, primary))) {
    const primaryPool = eligible.filter(id => isPrimarySpecific(id, primary));
    if (primaryPool.length) drawFrom(primaryPool);
  }

  while (picked.length < count) {
    const next = drawFrom(eligible);
    if (!next) break;
  }

  return { ids: picked, rng: curRng };
}
