import { isEnglish } from './i18n.js';

// Shared by the browser, the desktop lobby and the loopback server. Nothing
// here constructs a scene or loads geometry until a district has been chosen.
const districts = [
  {
    id: 'arcade', name: '弧光夜市', en: 'ARC MARKET', code: 'AM', number: '06',
    chapter: '夜市 / ARC MARKET', radar: '夜市图',
    description: '从双层货台跃入霓虹街市，绕过电台，穿梭于深夜商铺之间。',
    enName: 'Arc Market', enChapter: 'SECTOR 06 / ARC MARKET', enRadar: 'MARKET',
    enDescription: 'Drop from stacked cargo decks into the neon night market, flank the radio tower, and weave through late-night stalls.',
    load: () => import('./arcade-map.js'),
  },
  {
    id: 'cyber', name: '夜汐枢纽', en: 'NIGHT TIDE', code: 'NT', number: '02',
    chapter: '枢纽 / NIGHT TIDE', radar: '枢纽图',
    description: '穿行霓虹街巷，与 AI 对手争夺夜汐枢纽。',
    enName: 'Night Tide', enChapter: 'SECTOR 02 / NIGHT TIDE', enRadar: 'HUB',
    enDescription: 'Weave through rain-slick neon alleys and battle rivals across the Night Tide transit hub.',
    load: () => import('./cyber-map.js'),
  },
  {
    id: 'harbor', name: '余烬港', en: 'EMBER QUAY', code: 'EQ', number: '01',
    chapter: '港区 / HARBOR DISTRICT', radar: '港区图',
    description: '在旧港的街巷间与 AI 对手交锋。',
    enName: 'Ember Quay', enChapter: 'SECTOR 01 / HARBOR DISTRICT', enRadar: 'HARBOR',
    enDescription: 'Trade fire across sunlit stone arches and coastal alleys in the old harbor district.',
    load: () => import('./map.js'),
  },
  {
    id: 'ridge', name: '雪岭观测站', en: 'FROST PEAK', code: 'FP', number: '03',
    chapter: '雪岭 / FROST PEAK', radar: '雪岭图',
    description: '踏上雪线，穿过观测站的橙色舱群。',
    enName: 'Frost Peak', enChapter: 'SECTOR 03 / FROST PEAK', enRadar: 'PEAK',
    enDescription: 'Climb above the snowline and fight between orange observatory modules and radio dishes.',
    load: () => import('./ridge-map.js'),
  },
  {
    id: 'ruins', name: '赤岩遗迹', en: 'RED MESA', code: 'RM', number: '04',
    chapter: '遗迹 / RED MESA', radar: '遗迹图',
    description: '沿着红砂岩回廊，走进峡谷深处的神殿。',
    enName: 'Red Mesa', enChapter: 'SECTOR 04 / RED MESA', enRadar: 'MESA',
    enDescription: 'Follow red sandstone colonnades into the sundial plaza deep within the canyon.',
    load: () => import('./ruins-map.js'),
  },
  {
    id: 'garden', name: '云端温室', en: 'SKY BLOOM', code: 'SB', number: '05',
    chapter: '温室 / SKY BLOOM', radar: '温室图',
    description: '在云海之上，穿行于弧形穹顶与繁花之间。',
    enName: 'Sky Bloom', enChapter: 'SECTOR 05 / SKY BLOOM', enRadar: 'DOME',
    enDescription: 'Fight above the clouds through glass domes, curved walkways, and towering blooms.',
    load: () => import('./garden-map.js'),
  },
];

const byId = new Map(districts.map(info => [info.id, Object.freeze(info)]));
export const DISTRICT_IDS = Object.freeze([...byId.keys()]);
export const isDistrict = id => byId.has(id);
export const districtInfo = id => byId.get(id) ?? districts[0];
export function localizedDistrict(id, locale) {
  const info = districtInfo(id);
  if (!isEnglish(locale)) return info;
  return {
    ...info,
    name: info.enName,
    chapter: info.enChapter,
    radar: info.enRadar,
    description: info.enDescription,
  };
}
export async function loadDistrict(id) {
  if (!isDistrict(id)) throw new RangeError('Unknown district: ' + String(id));
  return byId.get(id).load();
}
