// Frost Peak: keep the existing door light, snow markings and warm lodge palette.
export const profiles = {
  wood: { span: .96, relief: .63, contrast: .72, verticalScale: .64 },
  stone: { span: .39, relief: .68, contrast: .79 },
  metal: { span: 2.50, relief: .44, contrast: .57 },
  powder: { span: 1.36, relief: .52, contrast: .66 },
};

const streetViews = [
  { name: '南路射电阵列', detail: '从南侧出生点沿车辙看向橙边反射盘，辨认穿过两座支墩的中央通道。', eye: [1.6, 1.626, 20.6], target: [0, 8.3, -1], fov: 67 },
  { name: '西侧红顶山居', detail: '从西南入口沿雪道看红色尖顶和暖窗，认出通往居住舱的支路。', eye: [-11.8, 1.626, 21.45], target: [-11.8, 6.8, 13.4], fov: 67 },
  { name: '西联廊下', detail: '从西侧装卸道斜看架空连廊，辨认连廊下贯通的路口。', eye: [-17.3, 1.626, 5.7], target: [-12, 4.35, -.6], fov: 66 },
  { name: '东侧子午环', detail: '从东侧装卸台南口抬头，看青色遥测穹顶上方的铜环。', eye: [19.1, 1.626, 6.5], target: [11.6, 12.21, -8.8], fov: 68 },
  { name: '北墙红缆车', detail: '从西北雪道望过矮墙，看红色吊厢和山口，记住北侧折返点。', eye: [-21.1, 1.626, -20.2], target: [-25, 9.65, -29.5], fov: 65 },
  { name: '极光采样箱', detail: '从北侧内场斜看极光图板与采样箱，辨认去后场或回阵列的岔口。', eye: [6.85, 1.626, -7.4], target: [4.8, 1.33, -10.3], fov: 64 },
  { name: '接力舱工作台', detail: '从东南外道看蓝绿接力舱和舱壁上的采样工作台。', eye: [21, 1.626, 6.9], target: [16.1, 1.15, 12.35], fov: 66 },
];

const shiftBench = { name: '山居换班角', detail: '从门前看木搁板、搪瓷杯、舱壁与积雪，把暖色生活区和冷色外场放在同一画面。', eye: [-11.4, 1.43, 15.51], target: [-10.85, .87, 13.4], fov: 65 };
const materialViews = {
  wood: { name: '山墙木板', detail: '看山居南面暖窗右侧的深红木板，避开窗框与金属檐口。', eye: [-9.48, 6.34, 13.98], target: [-9.48, 6.34, 13.2], fov: 48 },
  stone: { name: '风蚀碎石', detail: '贴近东壁雪线，看风吹开的深色碎石与苔丛边界。', eye: [25.582, .3, -7.681], target: [25.632, .035, -7.721], fov: 42 },
  metal: { name: '阵列检修门', detail: '正对南侧右支墩的金属检修门，观察板面、拼接和把手。', eye: [2.68, 1.95, 2.45], target: [2.68, 1.95, 1.4], fov: 49 },
  powder: { name: '车辙与风雪', detail: '压低视线看南路脚印与车辙之间的风蚀雪面，不取堆雪或屋顶积雪。', eye: [1.78, 1.57, 14.68], target: [1.78, 0, 14.02], fov: 54 },
};

// Use the lab's exact center rays in the fixed-FOV gate (YXZ, yaw 0 = -Z).
export const probes = Object.fromEntries(Object.entries(materialViews).map(([key, { eye: [x, y, z], target }]) => {
  const dx = target[0] - x, dy = target[1] - y, dz = target[2] - z;
  return [key, { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }];
}));

const views = [...streetViews, shiftBench, ...Object.values(materialViews)];
export const artLab = {
  views,
  firstMaterialView: streetViews.length,
  shortcuts: { KeyM: views.indexOf(materialViews.metal), KeyP: views.indexOf(materialViews.powder) },
};
