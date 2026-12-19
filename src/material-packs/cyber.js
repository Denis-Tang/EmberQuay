// Tideworks: procedural materials only; emphasize the turbine, heavy structure and wet floor.
export const procedural = true;
export const profiles = {
  pave: { span: 2.04, relief: .71, contrast: .85 },
  stone: { span: 2.10, relief: .58, contrast: .62 },
  metal: { span: 1.66, relief: .61, contrast: .78 },
};

const streetViews = [
  { name: '南厅涡轮', detail: '从南侧出生点沿湿亮中路看涡轮与轮缘暖光，确认大厅轴线。', eye: [.9, 1.626, 22.8], target: [.9, 10.55, -.24], fov: 67 },
  { name: '西侧低管廊', detail: '从货运道看低悬管廊入口，区分旁边站立通道与下方蹲行捷径。', eye: [-22.15, 1.626, 17.45], target: [-23.7, 1.7, 9.8], fov: 65 },
  { name: '东岸回水泵', detail: '从东侧通道看青色灯下成排的回水泵与立管。', eye: [21.2, 1.626, 10.6], target: [24.2, 2, 12.5], fov: 65 },
  { name: '潮汐步桥桥底', detail: '从桥南口看低位桥梁和连续通道，确认桥下通行方向。', eye: [.9, 1.626, -5.05], target: [.9, 2.20, -6.8], fov: 65 },
  { name: '北厅反向叶轮', detail: '从北侧回望共轴叶轮，步桥低于轮盘，能分清上下两条路线。', eye: [.35, 1.626, -13.75], target: [.9, 9.7, -3.06], fov: 67 },
  { name: '东阶检修台', detail: '站上东侧两阶检修台，越过下方设备观察涡轮承重墩。', eye: [19.2, 3.106, -1.4], target: [5.78, 5.4, -.22], fov: 65 },
];

const turbineHall = { name: '潮湿中路与轮缘', detail: '从南厅近看轮缘、承重墩与湿地，把巨型机械、混凝土和青暖反光留在同一画面。', eye: [.9, 1.626, 12.25], target: [.9, 5.8, -.24], fov: 67 };
const materialViews = {
  pave: { name: '南厅水膜', detail: '低看中路预制铺地上的水膜，保留远处冷暖光的来向。', eye: [1.8, 1.62, 19.4], target: [1.1, 0, 15.8], fov: 56 },
  stone: { name: '西泵房混凝土', detail: '对准西泵房侧墙，观察预制板缝、墙脚积湿和上方金属管道。', eye: [-4.35, 1.58, 11.2], target: [-6, 1.35, 11.05], fov: 54 },
  metal: { name: '回水泵金属护板', detail: '近看东岸泵组的金属护板、管箍和青色轮廓灯。', eye: [22.65, 1.50, 12.50], target: [24.11, 1.4, 12.50], fov: 54 },
};

// Use the lab's center rays in the fixed-FOV gate (YXZ, yaw 0 = -Z).
export const probes = Object.fromEntries(Object.entries(materialViews).map(([key, { eye: [x, y, z], target }]) => {
  const dx = target[0] - x, dy = target[1] - y, dz = target[2] - z;
  return [key, { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }];
}));

const views = [...streetViews, turbineHall, ...Object.values(materialViews)];
export const artLab = {
  views,
  firstMaterialView: streetViews.length,
  shortcuts: { KeyP: views.indexOf(materialViews.pave), KeyM: views.indexOf(materialViews.metal) },
};
