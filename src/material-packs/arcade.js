// Arc Undercity: procedural materials only; keep the overhead power network legible.
export const procedural = true;
export const profiles = {
  pave: { span: 1.68, relief: .74, contrast: .93 },
  stone: { span: 1.62, relief: .78, contrast: .88 },
  metal: { span: 1.17, relief: .58, contrast: .86 },
};

const streetViews = [
  { name: '南街供电塔', detail: '从南侧出生点看供电塔和高压母线，认出通往两侧穿堂的主街。', eye: [-.6, 1.626, 20.6], target: [-.6, 10.65, -2.5], fov: 67 },
  { name: '西街青色高架', detail: '从西街货箱旁看青色高架和悬吊管线，辨认西外侧通道。', eye: [-19.25, 1.626, 12.2], target: [-19.55, 10, 3.25], fov: 67 },
  { name: '东检修台', detail: '站在可跳上的东检修台，看绝缘子和连接供电塔的侧路。', eye: [15.75, 3.126, -4.38], target: [9.2, 3.75, .8], fov: 65 },
  { name: '东南变电穿堂', detail: '从中央巷口看变电站架空层，灯带下是通往东外街的穿堂。', eye: [4.6, 1.626, 10.25], target: [11.75, 3.4, 10], fov: 65 },
  { name: '西北变电穿堂', detail: '从北侧内巷看另一座变电站，沿混凝土顶板下的通道向西绕行。', eye: [-3.8, 1.626, -10.6], target: [-10.9, 3.1, -10.7], fov: 65 },
  { name: '北巷玫红天桥', detail: '从北支巷抬头看高处的玫红天桥，用跨街轮廓辨认北侧线路。', eye: [6.65, 1.626, -21.8], target: [.5, 15.55, -10.15], fov: 68 },
];

const switchyard = { name: '雨街与开关场', detail: '从近侧巷口同时看积水、检修台、供电塔底座与上方母线。', eye: [2.25, 1.626, 6.78], target: [-.6, 4.4, -.9], fov: 67 };
const materialViews = {
  pave: { name: '南街湿地', detail: '沿南街低看湿地和预制板接线，保留供电区方向的街道轮廓。', eye: [-.65, 1.60, 16.3], target: [-.65, 0, 12.75], fov: 56 },
  stone: { name: '西侧预制墩', detail: '贴近西街分电墩的预制混凝土面，读缝、墙脚与金属压边。', eye: [-20.55, 1.50, -2.65], target: [-20.71, 1.37, -4.25], fov: 54 },
  metal: { name: '运维柜金属板', detail: '对准东南巷设备柜的钣金面，旁边保留散热片、状态灯和湿地。', eye: [4.63, 1.72, 15.32], target: [4.26, 1.25, 13.49], fov: 54 },
};

// Use the lab's center rays in the fixed-FOV gate (YXZ, yaw 0 = -Z).
export const probes = Object.fromEntries(Object.entries(materialViews).map(([key, { eye: [x, y, z], target }]) => {
  const dx = target[0] - x, dy = target[1] - y, dz = target[2] - z;
  return [key, { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }];
}));

const views = [...streetViews, switchyard, ...Object.values(materialViews)];
export const artLab = {
  views,
  firstMaterialView: streetViews.length,
  shortcuts: { KeyP: views.indexOf(materialViews.pave), KeyM: views.indexOf(materialViews.metal) },
};
