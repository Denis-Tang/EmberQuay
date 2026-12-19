export const STYLE_IDS = Object.freeze(['tactical', 'luminous', 'shadow']);

export const STYLE_CATALOG = Object.freeze({
  hand: [
    { id: 'tactical', index: 1, name: '写实战术手套', tag: 'CS 军工', desc: '哑光真皮拼接微孔网布，配拉丝钛合金护指壳与防撕裂战术袖口。' },
    { id: 'luminous', index: 2, name: '高能流光外骨骼', tag: '英雄级流光', desc: '珍珠白陶瓷分节装甲与机械关节，内置冰蓝导光脉络与左手全息腕屏。' },
    { id: 'shadow', index: 3, name: '暗影半指机能手', tag: '暗影战术', desc: '露指碳纤维背甲配绯红古铜滚边，指节修长灵活，转刀手势最清晰。' },
  ],
  knife: [
    { id: 'tactical', index: 1, name: '钛金碳纤战术刀', tag: 'CS 写实凌厉', desc: '钛灰碳纤镂空双柄配古铜主轴螺丝，拉丝弧刃配血槽，甩刀清脆利落。' },
    { id: 'luminous', index: 2, name: '冰蓝脉冲能量刀', tag: '英雄级光刃', desc: '珍珠白镀铬双柄嵌发光主轴环，晶透冰蓝能量刃缘配高速炫彩光轨。' },
    { id: 'shadow', index: 3, name: '暗影绯红反曲刀', tag: '暗影爆发', desc: '黑曜碳纤柄内嵌绯红导光槽，大马士革反曲钩刃配炽热刃光，爆发感拉满。' },
  ],
  pistol: [
    { id: 'tactical', index: 1, name: 'T-03 游隼', tag: '紧凑战术', desc: '短切陶瓷套筒配沙钛握把，斜向防滑槽与铜质铭牌贯穿两侧。' },
    { id: 'luminous', index: 2, name: 'L-01 星环', tag: '高能流光', desc: '珍珠白装甲向前分开，三道冰蓝磁环环绕外露的能量芯。' },
    { id: 'shadow', index: 3, name: 'S-02 夜幕', tag: '暗影潜行', desc: '低矮的黑曜机匣通过古铜锁环衔接长消音器，暗红微光藏在散热孔里。' },
  ],
  rifle: [
    { id: 'tactical', index: 1, name: 'EQ-17 战术近未来步枪', tag: '军工科幻', desc: '陶瓷白与枪灰多层切削机匣，外露铜质散热线圈、无框青绿全息镜与尾部数字弹量屏。' },
    { id: 'luminous', index: 2, name: 'EQ-17 等离子脉冲步枪', tag: '英雄级流光', desc: '珍珠白分裂装甲包裹旋转冰蓝等离子核心、三道悬浮枪口能量环与悬浮全息瞄具。' },
    { id: 'shadow', index: 3, name: 'EQ-17 暗影电磁无托枪', tag: '暗影电磁', desc: '折面碳纤维紧凑无托机身，内嵌炽热红橙电磁加速光轨与绯红棱镜全息镜。' },
  ],
  sniper: [
    { id: 'tactical', index: 1, name: 'NT-90 双轨电磁狙击枪', tag: '军工电磁', desc: '分裂双轨磁力枪管嵌铜质线圈与冰蓝微光，配多级精密战术镜、测距仪与归零屏。' },
    { id: 'luminous', index: 2, name: 'NT-90 星穹能量狙击枪', tag: '英雄级悬浮', desc: '珍珠白与钴银分裂枪身，开放枪槽悬浮三道磁力光环与双翼悬浮全息光棱瞄具。' },
    { id: 'shadow', index: 3, name: 'NT-90 暗影反器材狙击枪', tag: '暗影重狙', desc: '超长碳纤隐身消音磁轨配紫红熔岩散热槽、外露脉冲电容与左侧全息数据窗。' },
  ],
});

export const STYLE_PRESETS = Object.freeze([
  { id: 'tactical', name: '写实近未来套装', styles: { hand: 'tactical', knife: 'tactical', rifle: 'tactical', pistol: 'tactical', sniper: 'tactical' } },
  { id: 'luminous', name: '高能流光套装', styles: { hand: 'luminous', knife: 'luminous', rifle: 'luminous', pistol: 'luminous', sniper: 'luminous' } },
  { id: 'shadow', name: '暗影机能套装', styles: { hand: 'shadow', knife: 'shadow', rifle: 'shadow', pistol: 'shadow', sniper: 'shadow' } },
]);

export const DEFAULT_STYLES = Object.freeze({
  hand: 'shadow',
  knife: 'luminous',
  pistol: 'tactical',
  rifle: 'luminous',
  sniper: 'luminous',
});

const STORAGE_KEY = 'ember-quay.viewmodel-styles';
const validStyle = (id, fallback) => (STYLE_IDS.includes(id) ? id : fallback);

export function normalizeStyles(input = {}) {
  return {
    hand: validStyle(input?.hand, DEFAULT_STYLES.hand),
    knife: validStyle(input?.knife, DEFAULT_STYLES.knife),
    pistol: validStyle(input?.pistol, DEFAULT_STYLES.pistol),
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
