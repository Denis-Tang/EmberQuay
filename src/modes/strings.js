import { isDistrict, localizedDistrict } from '../districts.js';
import { displayActorName, getLocale, isEnglish } from '../i18n.js';

export const MODE_STRINGS = Object.freeze({
  zh: Object.freeze({
    'mode.deathmatch.title': '死斗',
    'mode.deathmatch.goal': '目标',
    'hud.rank': '名次',
    'hud.player': '角色',
    'hud.score': '分数',
    'hud.ranksTitle': '排名',
    'hud.offer.perk': '选择强化',
    'hud.offer.route': '选择下一站',
    'hud.offer.default': '做出选择',
    'reward.core': '核心强化',
    'reward.marks': '印记补给',
    'hud.elite': '精英 {name}',
    'result.win': '胜利',
    'result.loss': '败北',
    'result.draw': '对局结束',
    'result.kills': '淘汰',
    'result.marks': '获得印记',
    'mode.loadMapFailed': '切换地图失败，已返回大厅。',
    'mode.loadModeFailed': '载入玩法失败，请稍后重试。',
  }),
  en: Object.freeze({
    'mode.deathmatch.title': 'Deathmatch',
    'mode.deathmatch.goal': 'Goal',
    'hud.rank': '#',
    'hud.player': 'Actor',
    'hud.score': 'Score',
    'hud.ranksTitle': 'Standings',
    'hud.offer.perk': 'Choose Upgrade',
    'hud.offer.route': 'Choose Next Stop',
    'hud.offer.default': 'Make a Choice',
    'reward.core': 'Core Upgrade',
    'reward.marks': 'Marks Bonus',
    'hud.elite': 'Elite {name}',
    'result.win': 'Victory',
    'result.loss': 'Defeat',
    'result.draw': 'Match Over',
    'result.kills': 'KOs',
    'result.marks': 'Marks Earned',
    'mode.loadMapFailed': 'Failed to load the next map. Returned to lobby.',
    'mode.loadModeFailed': 'Failed to load mode. Please try again.',
  }),
});

const extraStrings = { zh: Object.create(null), en: Object.create(null) };

export function registerModeStrings(entries) {
  if (!entries || typeof entries !== 'object') return;
  if (entries.zh && typeof entries.zh === 'object') Object.assign(extraStrings.zh, entries.zh);
  if (entries.en && typeof entries.en === 'object') Object.assign(extraStrings.en, entries.en);
}

export function clearRegisteredModeStrings() {
  for (const key of Object.keys(extraStrings.zh)) delete extraStrings.zh[key];
  for (const key of Object.keys(extraStrings.en)) delete extraStrings.en[key];
}

function lookup(key, locale) {
  const lang = isEnglish(locale) ? 'en' : 'zh';
  if (Object.hasOwn(extraStrings[lang], key)) return extraStrings[lang][key];
  if (Object.hasOwn(MODE_STRINGS[lang], key)) return MODE_STRINGS[lang][key];
  return null;
}

function formatTemplate(template, params) {
  if (!params || typeof params !== 'object') return template;
  return template.replace(/\{(\w+)\}/g, (_, k) => (params[k] == null ? '' : String(params[k])));
}

export function modeText(value, params = null, locale = getLocale()) {
  if (value == null) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    if ('zh' in value || 'en' in value) {
      const picked = isEnglish(locale) ? (value.en ?? value.zh ?? '') : (value.zh ?? value.en ?? '');
      return formatTemplate(String(picked), params ?? value.params);
    }
    if (typeof value.key === 'string') {
      return modeText(value.key, value.params ?? params, locale);
    }
    if ('text' in value) return modeText(value.text, params, locale);
    if ('title' in value) return modeText(value.title, params, locale);
    if ('label' in value) return modeText(value.label, params, locale);
    return '';
  }
  const raw = String(value);
  const found = lookup(raw, locale);
  return formatTemplate(found ?? raw, params);
}

export function modeActorName(name, locale = getLocale()) {
  return displayActorName(name, locale);
}

export function formatClock(seconds) {
  if (seconds == null || typeof seconds !== 'number' || !Number.isFinite(seconds)) return '';
  const total = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function resolveOfferTitle(slot, locale = getLocale()) {
  const key = slot === 'perk' ? 'hud.offer.perk' : slot === 'route' ? 'hud.offer.route' : 'hud.offer.default';
  return modeText(key, null, locale);
}

export function resolveRewardLabel(rewardKey, locale = getLocale()) {
  if (!rewardKey) return '';
  const raw = String(rewardKey);
  return lookup(`reward.${raw}`, locale)
    ?? lookup(`offer.reward.${raw}`, locale)
    ?? lookup(raw, locale)
    ?? raw;
}

export function resolveOfferCard(raw, index, slot, locale = getLocale(), rewards = null) {
  if (typeof raw === 'string') {
    if (slot === 'route') {
      const title = isDistrict(raw)
        ? localizedDistrict(raw, locale).name
        : (lookup(`route.${raw}.name`, locale)
          ?? lookup(`route.${raw}`, locale)
          ?? lookup(`offer.route.${raw}`, locale)
          ?? lookup(raw, locale)
          ?? raw);
      const rewardKey = rewards && typeof rewards === 'object' ? rewards[raw] : null;
      const rewardLabel = rewardKey ? resolveRewardLabel(rewardKey, locale) : '';
      const sub = lookup(`route.${raw}.effect`, locale)
        ?? lookup(`route.${raw}.sub`, locale)
        ?? lookup(`offer.route.${raw}.sub`, locale)
        ?? '';
      return {
        id: raw,
        key: String(index + 1),
        title,
        subtitle: sub || rewardLabel,
        tag: sub ? rewardLabel : '',
      };
    }

    const title = lookup(`perk.${raw}.name`, locale)
      ?? lookup(`perk.${raw}`, locale)
      ?? lookup(`offer.${slot}.${raw}`, locale)
      ?? lookup(`offer.${raw}`, locale)
      ?? lookup(raw, locale)
      ?? raw;
    const subtitle = lookup(`perk.${raw}.effect`, locale)
      ?? lookup(`perk.${raw}.desc`, locale)
      ?? lookup(`perk.${raw}.sub`, locale)
      ?? lookup(`offer.${slot}.${raw}.sub`, locale)
      ?? lookup(`offer.${raw}.sub`, locale)
      ?? '';
    const tag = lookup(`perk.${raw}.tag`, locale) ?? '';
    return { id: raw, key: String(index + 1), title, subtitle, tag };
  }
  if (raw && typeof raw === 'object') {
    const id = String(raw.id ?? index);
    const rewardKey = raw.reward ?? (rewards && typeof rewards === 'object' ? rewards[id] : null);
    const rewardLabel = rewardKey ? resolveRewardLabel(rewardKey, locale) : '';
    const title = raw.title ?? raw.name ?? raw.label
      ?? (slot === 'route' && isDistrict(id) ? localizedDistrict(id, locale).name : id);
    const subtitle = modeText(raw.subtitle ?? raw.effect ?? raw.detail ?? '', raw.params, locale);
    const tag = modeText(raw.tag ?? raw.badge ?? '', raw.params, locale);
    return {
      id,
      key: String(index + 1),
      title: modeText(title, raw.params, locale),
      subtitle: subtitle || (slot === 'route' ? rewardLabel : ''),
      tag: tag || (subtitle && slot === 'route' ? rewardLabel : ''),
    };
  }
  return { id: String(index), key: String(index + 1), title: String(raw ?? ''), subtitle: '', tag: '' };
}
