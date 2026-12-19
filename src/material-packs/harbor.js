// Salt-worn limewash and faded timber. The port's citrus and ceramics also
// share wood batches, so keep both the peeling paint and relief restrained.
export const profiles = {
  plaster: { span: 2.8, relief: .73, contrast: .64 },
  wood: { span: 1.1, relief: .49, contrast: .52, verticalScale: .75 },
  stone: { span: 1.93, relief: .58, contrast: .64 },
  pave: { span: 2.08, relief: .67, contrast: .81 },
};

const streetViews = [
  { name: '渔具街彩旗', detail: '从南岸进入市集，抬头看彩旗、晒衣绳和蓝绿渔具铺。', eye: [1.45, 1.626, 20.65], target: [5.45, 4.97, 12.61], fov: 68 },
  { name: '太阳门', detail: '从南巷看日冠、桥楼花瀑与盐巷拱口。', eye: [-10.5, 1.626, 10.4], target: [-10.5, 4.9, 2.95], fov: 67 },
  { name: '鲸门', detail: '从东侧北巷回望鲸雕，门洞通向海边。', eye: [21.1, 1.626, -16.4], target: [23.2, 5.24, -7.2], fov: 68 },
  { name: '喷泉与钟楼', detail: '从广场南侧把喷泉、圣维罗钟楼和教堂纳入同一画面。', eye: [.55, 1.626, 7.8], target: [7.8, 3.5, -10.5], fov: 67 },
  { name: '柑橘合作社', detail: '走进西侧短巷，看柑橘、帆船与港口小镇的彩釉墙画。', eye: [-16.35, 1.626, 17.75], target: [-19, 1.85, 16.4], fov: 66 },
  { name: '南堤红帆', detail: '在石堤内侧向海回望，铁栏外是红白三角帆和海岸天际线。', eye: [-4.6, 1.626, 24.25], target: [-5.55, 3.95, 33.66], fov: 67 },
];

const materialViews = {
  plaster: { name: '灰泥近看', detail: '正对小酒馆南侧连续墙面，避开石墙脚和店招。', eye: [-11.3, 1.6, 21], target: [-11.3, 1.6, 19.7], fov: 50 },
  wood: { name: '木门近看', detail: '正对圣维罗教堂的木门，比较门板竖纹。', eye: [14.16, 1.38, -8.95], target: [14.16, 1.38, -10.25], fov: 50 },
  stone: { name: '砌石近看', detail: '对准教堂正面壁龛下方的砌石，保留石块边缘与接缝。', eye: [17.48, .77, -8.93], target: [17.48, .77, -10.2], fov: 50 },
  pave: { name: '石板俯视', detail: '向下看喷泉广场的石板顶面与接缝，画面上方朝北，便于同机位对齐。', eye: [6.3, 1.64, 8.1], target: [6.3, 0, 7.94], fov: 55 },
};

// Build the gate cameras from the lab's same center sightlines (YXZ, yaw 0 = -Z).
export const probes = Object.fromEntries(Object.entries(materialViews).map(([key, { eye: [x, y, z], target }]) => {
  const dx = target[0] - x, dy = target[1] - y, dz = target[2] - z;
  return [key, { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }];
}));

const flowerShop = { name: '西墙花铺', detail: '斜看花架后方的盐蚀墙面、石柱墙脚和铺地。', eye: [-24.7, 1.626, -9.5], target: [-28.75, 1.7, -12.5], fov: 68 };
const views = [...streetViews, flowerShop, ...Object.values(materialViews)];
export const artLab = { views, firstMaterialView: streetViews.length, shortcuts: { KeyP: views.indexOf(materialViews.pave) } };
