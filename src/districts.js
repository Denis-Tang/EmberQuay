import { isEnglish } from './i18n.js';

// Shared by the browser, the desktop lobby and the loopback server. Nothing
// here constructs a scene or loads geometry until a district has been chosen.
const districts = [
  {
    id: 'arcade', name: '弧光下城', en: 'ARC UNDERCITY', code: 'AU', number: '06',
    chapter: '下城 / ARC UNDERCITY', radar: '下城图',
    description: '沿霓虹灯下的积水奔向供电塔，跳上检修台，或穿过变电站绕后。',
    enName: 'Arc Undercity', enChapter: 'SECTOR 06 / ARC UNDERCITY', enRadar: 'UNDERCITY',
    enDescription: 'Race down the flooded street to the power stack. Scale its service deck or flank through the substations.',
    load: () => import('./arcade-map.js'),
  },
  {
    id: 'cyber', name: '夜汐机厅', en: 'TIDEWORKS', code: 'TW', number: '02',
    chapter: '机厅 / TIDEWORKS', radar: '机厅图',
    description: '穿过巨型涡轮下的机厅，从两翼跃上步桥，或潜入桥底突袭。',
    enName: 'Tideworks', enChapter: 'SECTOR 02 / TIDEWORKS', enRadar: 'TURBINE',
    enDescription: 'Pass beneath the giant turbine. Climb the service bridge from either side or ambush your rivals from below.',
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
    description: '西看红屋与缆车，东看青色穹顶上的星环。穿过中央天线下方，绕到对手身后。',
    enName: 'Frost Peak', enChapter: 'SECTOR 03 / FROST PEAK', enRadar: 'PEAK',
    enDescription: 'Red lodges to the west, bronze sky rings to the east. Cut under the central dish to flank your rivals.',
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
    description: '北看水母，南望日轮。西边是树海，东边是拱桥，巨莲就在正中央。',
    enName: 'Sky Bloom', enChapter: 'SECTOR 05 / SKY BLOOM', enRadar: 'DOME',
    enDescription: 'Jellyfish north, sunwheels south. Forest to the west, aqueduct to the east. The giant lotus marks the center.',
    load: () => import('./garden-map.js'),
  },
  {
    id: 'solstice', name: '日蚀潮闸城', en: 'SOLSTICE CITADEL', code: 'SC', number: '07',
    chapter: '潮闸城 / SOLSTICE CITADEL', radar: '潮闸城图',
    description: '跨越船闸水道与双层罗马拱桥，在星晷大钟塔下穿行盐仓拱巷、干船台与海岬观星台。',
    enName: 'Solstice Citadel', enChapter: 'SECTOR 07 / SOLSTICE CITADEL', enRadar: 'CITADEL',
    enDescription: 'Cross the tidal lock canal and Roman double viaduct beneath the 52m Astrolabe Bell-Tower, linking ochre salt alleys, the caravel drydock, and the northern sea-cliff observatory.',
    load: () => import('./solstice-map.js'),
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
