// Shared by the browser, the desktop lobby and the loopback server. Nothing
// here constructs a scene or loads geometry until a district has been chosen.
const districts = [
  {
    id: 'cyber', name: '夜汐枢纽', en: 'NIGHT TIDE', code: 'NT', number: '02',
    chapter: '枢纽 / NIGHT TIDE', radar: '枢纽图',
    description: '穿行霓虹街巷，与 AI 对手争夺夜汐枢纽。',
    load: () => import('./cyber-map.js'),
  },
  {
    id: 'harbor', name: '余烬港', en: 'EMBER QUAY', code: 'EQ', number: '01',
    chapter: '港区 / HARBOR DISTRICT', radar: '港区图',
    description: '在旧港的街巷间与 AI 对手交锋。',
    load: () => import('./map.js'),
  },
  {
    id: 'ridge', name: '雪岭观测站', en: 'FROST PEAK', code: 'FP', number: '03',
    chapter: '雪岭 / FROST PEAK', radar: '雪岭图',
    description: '踏上雪线，穿过观测站的橙色舱群。',
    load: () => import('./ridge-map.js'),
  },
  {
    id: 'ruins', name: '赤岩遗迹', en: 'RED MESA', code: 'RM', number: '04',
    chapter: '遗迹 / RED MESA', radar: '遗迹图',
    description: '沿着红砂岩回廊，走进峡谷深处的神殿。',
    load: () => import('./ruins-map.js'),
  },
  {
    id: 'garden', name: '云端温室', en: 'SKY BLOOM', code: 'SB', number: '05',
    chapter: '温室 / SKY BLOOM', radar: '温室图',
    description: '在云海之上，穿行于弧形穹顶与繁花之间。',
    load: () => import('./garden-map.js'),
  },
];

const byId = new Map(districts.map(info => [info.id, Object.freeze(info)]));
export const DISTRICT_IDS = Object.freeze([...byId.keys()]);
export const isDistrict = id => byId.has(id);
export const districtInfo = id => byId.get(id) ?? byId.get('cyber');
export async function loadDistrict(id) {
  if (!isDistrict(id)) throw new RangeError('Unknown district: ' + String(id));
  return byId.get(id).load();
}
