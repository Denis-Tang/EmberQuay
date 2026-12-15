export const STYLE_IDS = Object.freeze(['tactical', 'luminous', 'shadow']);

export const STYLE_CATALOG = Object.freeze({
  hand: [
    { id: 'tactical', index: 1, name: '写实战术手套', tag: 'CS 军工', desc: '哑光真皮拼接微孔网布，配拉丝钛合金护指壳与防撕裂战术袖口。' },
    { id: 'luminous', index: 2, name: '高能流光外骨骼', tag: '英雄级流光', desc: '珍珠白陶瓷分节装甲与机械关节，内置冰蓝导光脉络与左手全息腕屏。' },
    { id: 'shadow', index: 3, name: '暗影半指机能手', tag: '暗影战术', desc: '露指碳纤维背甲配绯红古铜滚边，指节修长灵活，转刀手势最清晰。' },
  ],
  knife: [
    { id: 'tactical', index: 1, name: '钛金碳纤战术刀', tag: 'CS 写实凌厉', desc: '拉丝 M390 钛钢弧刃配镜面锋口与炽金分节血槽，CNC 枪灰碳纤镂空双柄嵌古铜微光主轴。' },
    { id: 'luminous', index: 2, name: '冰蓝脉冲能量刀', tag: '英雄级光刃', desc: '镜面冰钛刃身嵌利落冰蓝血槽光脉与极细锋线，珍珠白陶瓷双柄配紧致镀铬光环主轴。' },
    { id: 'shadow', index: 3, name: '暗影绯红反曲刀', tag: '暗影爆发', desc: '蚀刻曜石大马士革钢刃嵌绯红血槽光脉与热锋刃线，斜纹碳纤双柄配阳极绯铜侧筋与背齿。' },
  ],
  rifle: [
    { id: 'tactical', index: 1, name: 'EQ-17 战术近未来步枪', tag: '军工科幻', desc: '暖白陶瓷与 CNC 枪灰机匣，配开放式铜芯散热笼、导气箍热缝、下机匣六段炽金凹槽与镀膜全息镜。' },
    { id: 'luminous', index: 2, name: 'EQ-17 等离子脉冲步枪', tag: '英雄级流光', desc: '珍珠白分体装甲嵌冰蓝折缝光槽与三段亮蓝进气百叶，配紧致双加速枪口环、蓝宝石双翼瞄具与晶透弹匣。' },
    { id: 'shadow', index: 3, name: 'EQ-17 暗影电磁无托枪', tag: '暗影电磁', desc: '折面碳纤维紧凑无托机身，配阳极绯铜电磁加速观察窗、侧筋内嵌炽红光脉、精雕激光器与绯红棱镜瞄具。' },
  ],
  sniper: [
    { id: 'tactical', index: 1, name: 'NT-90 双轨电磁狙击枪', tag: '军工电磁', desc: '暖白陶瓷与钨钢分裂双轨外露八组阳极铜感应线圈与冰蓝轨芯，配 CNC 悬臂多级战术镜与内嵌归零屏。' },
    { id: 'luminous', index: 2, name: 'NT-90 星穹能量狙击枪', tag: '英雄级悬浮', desc: '珍珠白分体陶瓷机身嵌冰蓝折缝光槽与进气百叶，开放磁轨内三道金属环稳定转动，配双翼支撑全息棱镜。' },
    { id: 'shadow', index: 3, name: 'NT-90 暗影反器材狙击枪', tag: '暗影重狙', desc: '斜纹碳纤隐身消音磁轨配阳极绯铜侧筋、炽红散热排气槽与外露脉冲电容，配 CNC 棱镜夜视瞄具与肩装遥测屏。' },
  ],
  character: [
    { id: 'tactical', index: 1, name: '铁壁军工 · 战术特勤', tag: 'CS 军工', desc: 'FAST 高切防弹头盔配战术护目镜与通信耳机，模块化 JPC 战术插板背心与哑光真皮钛金护指手套，硬核写实作战配置。' },
    { id: 'luminous', index: 2, name: '星穹流光 · 外骨骼先锋', tag: '英雄级流光', desc: '珍珠白陶瓷流线外骨骼战甲配冰蓝光脉与全景战术目镜，背部双联高能推进模块与左腕全息屏，未来重装先锋造型。' },
    { id: 'shadow', index: 3, name: '夜汐暗影 · 机能刺客', tag: '暗影战术', desc: '哑光碳纤战术兜帽配绯铜呼吸面甲与暗红光学目镜，斜挂机能胸甲与露指碳纤手套，轻盈凌厉的夜汐暗影特工。' },
  ],
});

export const STYLE_PRESETS = Object.freeze([
  { id: 'tactical', name: '写实近未来套装', styles: { hand: 'tactical', knife: 'tactical', rifle: 'tactical', sniper: 'tactical' } },
  { id: 'luminous', name: '高能流光套装', styles: { hand: 'luminous', knife: 'luminous', rifle: 'luminous', sniper: 'luminous' } },
  { id: 'shadow', name: '暗影机能套装', styles: { hand: 'shadow', knife: 'shadow', rifle: 'shadow', sniper: 'shadow' } },
]);

export const DEFAULT_STYLES = Object.freeze({
  hand: 'shadow',
  knife: 'luminous',
  rifle: 'luminous',
  sniper: 'luminous',
});

const STORAGE_KEY = 'ember-quay.viewmodel-styles';
const validStyle = (id, fallback) => (STYLE_IDS.includes(id) ? id : fallback);

export function normalizeStyles(input = {}) {
  return {
    hand: validStyle(input?.hand, DEFAULT_STYLES.hand),
    knife: validStyle(input?.knife, DEFAULT_STYLES.knife),
    rifle: validStyle(input?.rifle, DEFAULT_STYLES.rifle),
    sniper: validStyle(input?.sniper, DEFAULT_STYLES.sniper),
  };
}

export function loadStyles() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? 'null');
    return normalizeStyles(raw ?? DEFAULT_STYLES);
  } catch {
    return { ...DEFAULT_STYLES };
  }
}

export function saveStyles(styles) {
  const clean = normalizeStyles(styles);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch { /* Storage may be unavailable in private mode or Node tests. */ }
  return clean;
}

export function getStyleMeta(category, id) {
  const list = STYLE_CATALOG[category] ?? [];
  return list.find((item) => item.id === id) ?? list[0];
}
