// Bilingual UI labels for Expedition HUD, perk cards, route rewards, and setup menu.
import { registerModeStrings } from '../modes/strings.js';
import { PERK_DEFS } from './perks.js';
import { PERK_IDS } from './story.js';

export const EXPEDITION_STRINGS = (() => {
  const zh = {
    'mode.expedition.title': '远征',
    'mode.expedition.station': '站点',
    'mode.expedition.wave': '波次',
    'mode.expedition.enemies': '剩余敌人',
    'mode.expedition.boss': '首领阶段',
    'mode.expedition.heat': '挑战阶梯',
    'mode.expedition.marks': '本局印记',
    'mode.expedition.perks': '已获强化',
    'mode.expedition.difficulty.easy': '休闲',
    'mode.expedition.difficulty.standard': '标准',
    'mode.expedition.difficulty.hard': '精英',
    'mode.expedition.daily': '每日远征',
    'mode.expedition.continue': '继续上次远征',
    'mode.expedition.start': '开始远征',
    'mode.expedition.unlocks': '强化解锁',
    'mode.expedition.unlocked': '已解锁',
    'mode.expedition.locked': '未解锁',
    'mode.expedition.bank': '印记余额',
    'mode.expedition.heatLocked': '通关标准难度后逐级开放',
    'reward.core': '核心强化',
    'reward.marks': '额外 15 印记',
  };
  const en = {
    'mode.expedition.title': 'Expedition',
    'mode.expedition.station': 'Stop',
    'mode.expedition.wave': 'Wave',
    'mode.expedition.enemies': 'Hostiles',
    'mode.expedition.boss': 'Boss Phase',
    'mode.expedition.heat': 'Heat',
    'mode.expedition.marks': 'Marks',
    'mode.expedition.perks': 'Upgrades',
    'mode.expedition.difficulty.easy': 'Easy',
    'mode.expedition.difficulty.standard': 'Standard',
    'mode.expedition.difficulty.hard': 'Hard',
    'mode.expedition.daily': 'Daily Run',
    'mode.expedition.continue': 'Resume Run',
    'mode.expedition.start': 'Start Run',
    'mode.expedition.unlocks': 'Unlocks',
    'mode.expedition.unlocked': 'Unlocked',
    'mode.expedition.locked': 'Locked',
    'mode.expedition.bank': 'Marks',
    'mode.expedition.heatLocked': 'Clear Standard to unlock',
    'reward.core': 'Core Upgrade',
    'reward.marks': '+15 Marks',
  };

  for (const id of PERK_IDS) {
    const def = PERK_DEFS[id];
    zh[`perk.${id}.name`] = def.name.zh;
    zh[`perk.${id}.effect`] = def.effect.zh;
    en[`perk.${id}.name`] = def.name.en;
    en[`perk.${id}.effect`] = def.effect.en;
    if (def.core) {
      zh[`perk.${id}.tag`] = '核心';
      en[`perk.${id}.tag`] = 'CORE';
    }
  }

  return Object.freeze({ zh: Object.freeze(zh), en: Object.freeze(en) });
})();

export function registerExpeditionStrings() {
  registerModeStrings(EXPEDITION_STRINGS);
}
