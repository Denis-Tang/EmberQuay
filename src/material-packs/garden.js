// Sky Bloom: keep the warm/cool wayfinding bands and glasshouse frames legible.
// The plant atlas and custom glazing keep their own shaders in both modes.
export const profiles = {
  wood: { span: 1.18, relief: .52, contrast: .60, verticalScale: .72 },
  stone: { span: 2.10, relief: .56, contrast: .57 },
  pave: { span: 1.92, relief: .52, contrast: .62 },
  metal: { span: 1.45, relief: .37, contrast: .46 },
};

const streetViews = [
  { name: '中央巨莲', detail: '从南路看巨莲与玻璃穹顶，用莲台辨认四条通道的交会处。', eye: [-2.6, 1.626, 13.2], target: [0, 5.85, 0], fov: 65 },
  { name: '北缘云海水母', detail: '从莲台西北侧顺着冷色铺地看北边云海，远处有垂丝水母。', eye: [-2.9, 1.626, -3.6], target: [7, 13.3, -36], fov: 65 },
  { name: '南缘云海日轮', detail: '从莲台东南侧顺着暖色铺地看南边云海，远处立着巨型日轮花。', eye: [2.9, 1.626, 3.6], target: [-6, 10.4, 36], fov: 65 },
  { name: '东侧连续拱桥', detail: '从莲台东口看跨过云海的石拱，辨认暖金色观景台这一侧。', eye: [5, 1.626, 2], target: [49, 12.4, 1.8], fov: 65 },
  { name: '西侧树海', detail: '从莲台西口望向层叠树冠，用树海区分东西两条高台。', eye: [-5, 1.626, -2], target: [-51, 17, 2], fov: 65 },
  { name: '蕨馆水母', detail: '沿西北玻璃花房抬头，看蕨馆屋顶水母的伞缘和垂丝。', eye: [-11.2, 1.626, .2], target: [-11.6, 8.84, -12.2], fov: 65 },
  { name: '柑橘馆日轮', detail: '沿东侧内道望向柑橘馆，屋顶金色日轮标记东南岔口。', eye: [10.7, 1.626, 2], target: [11.6, 7.87, 12.2], fov: 65 },
  { name: '棕榈馆侧窗', detail: '从东北外道看青色窗框与叶丛，辨认绕往北侧外廊的转角。', eye: [18.4, 1.626, -10.7], target: [16.3, 2.2, -11.6], fov: 65 },
];

const fernWindow = { name: '蕨窗与花道', detail: '近中距斜看玻璃后的蕨叶，让木格、石墙脚、金属窗框和脚边铺地同框。', eye: [-2.7, 1.626, -6.2], target: [-4.8, 1.70, -8.7], fov: 65 };
const materialViews = {
  wood: { name: '蕨窗木格', detail: '贴近蕨窗下沿的横木，保留上方叶丛与下方石墙脚作对照。', eye: [-5.65, .80, -7.95], target: [-5.65, .69, -8.7], fov: 62 },
  stone: { name: '兰房石墙脚', detail: '看兰花馆南面暖色石墙脚，把窗下沿与铺地接缝一并纳入画面。', eye: [-10.65, .85, 15.85], target: [-10.65, .46, 14.50], fov: 54 },
  pave: { name: '莲台铺地环', detail: '沿南路看嵌入铺石的环线，画面上沿保留通往莲台的方向。', eye: [1.15, 1.34, 11.10], target: [1.15, 0, 8.10], fov: 62 },
  metal: { name: '柑橘馆金属转角', detail: '斜看柑橘馆东南角的漆面立柱，旁边留出玻璃、枝叶和石基座。', eye: [14.75, 1.60, 17.12], target: [14.08, 1.42, 16.30], fov: 54 },
};

// Use the lab's exact center rays in the fixed-FOV gate (YXZ, yaw 0 = -Z).
export const probes = Object.fromEntries(Object.entries(materialViews).map(([key, { eye: [x, y, z], target }]) => {
  const dx = target[0] - x, dy = target[1] - y, dz = target[2] - z;
  return [key, { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }];
}));

// Match the four standing collection shots without moving the material probes.
const exhibits = [
  ['兰花馆展柜', '沿弧窗找蝴蝶兰、倒挂金钟与西番莲。', -.4, 24.8, -5.2, 20.2],
  ['柑橘馆展柜', '从莲台侧看两排果树，比较甜橙和柠檬的轮廓。', 1.35, 15.4, 4.8, 9.8],
  ['蕨类馆展柜', '看捕蝇草两侧的嫩蕨与猪笼草，窗下铭牌标出主景。', -10.7, -4.4, -13.6, -12.3],
  ['棕榈馆展柜', '沿木格和玻璃看热带花序，辨别上举与下垂的枝条。', 18.4, -10.7, 21.2, -5.6],
].map(([name,detail,x,z,tx,tz]) => ({name,detail,eye:[x,1.626,z],
  target:[tx,1.626+Math.hypot(tx-x,tz-z)*Math.tan(.015),tz],fov:65}));
const views = [...streetViews, fernWindow, ...Object.values(materialViews), ...exhibits];
export const artLab = {
  views,
  firstMaterialView: streetViews.length,
  shortcuts: { KeyP: views.indexOf(materialViews.pave), KeyM: views.indexOf(materialViews.metal) },
};
