// Vespera Lock (暮钟潮闸城): golden-hour alpine limestone, harbor flagstones,
// sun-baked lime plaster, seasoned shipyard oak, riveted maritime bronze,
// standing-seam verdigris copper roofs, and woven bazaar canvas.
// Pure data module — no DOM, no Three.js import, no side effects.
export const profiles = {
  stone:   { span: 2.30, relief: .76, contrast: .78 },
  pave:    { span: 2.05, relief: .78, contrast: .82 },
  plaster: { span: 3.00, relief: .64, contrast: .68 },
  wood:    { span: 1.22, relief: .74, contrast: .72, verticalScale: .72 },
  metal:   { span: 1.80, relief: .68, contrast: .68 },
  roof:    { span: 2.05, relief: .68, contrast: .68 },
  fabric:  { span: 1.48, relief: .56, contrast: .62 },
};

const streetViews = [
  { name: '潮闸全景', detail: '从南岸青铜潮汐闸门北望，贯通中央水道、圣曜双层石拱高架桥与38米天文钟楼。', eye: [-2.6, 2.35, 38.6], target: [0, 9.2, -18], fov: 66 },
  { name: '天文钟楼', detail: '从高架桥北侧高台仰望38米潮汐天文钟楼、琥珀钟面与旋转铜星盘。', eye: [-15.5, 6.2, -5.2], target: [0, 17.5, -18], fov: 66 },
  { name: '圣曜高架桥', detail: '沿高架桥西段甲板望向东侧拱券群与金色斜射丁达尔光柱。', eye: [-18.0, 4.85, 0.2], target: [6.0, 5.6, -1.2], fov: 66 },
  { name: '干船坞龙门吊', detail: '从西南码头高台俯瞰木肋铁铆纵帆船体与26.7米朱红蒸汽龙门吊。', eye: [-21.5, 5.4, 36.5], target: [-33.0, 9.6, 16.5], fov: 66 },
  { name: '琥珀琉璃拱廊', detail: '从南侧步入东岸阶梯琥珀市集摊位与铁艺琉璃天穹拱廊。', eye: [32.0, 2.2, 28.2], target: [32.0, 4.4, 13.5], fov: 66 },
  { name: '青铜闸门与峡湾', detail: '沿中央水道南望巨型青铜闸门、港口纵帆船与远方海岸灯塔岛。', eye: [0.0, 2.15, 20.2], target: [0, 5.2, 42.0], fov: 66 },
  { name: '山崖观测穹顶', detail: '从北岸石阶回望红铜观测穹顶与后方山脊古渠。', eye: [19.2, 2.15, -23.2], target: [28.0, 11.4, -35.5], fov: 66 },
];

const craftOverview = {
  name: '船坞综合材质',
  detail: '近中距同时核对船坞石砌基座、铺地、橡木船体与铜铁构件的明度层次。',
  eye: [-22.5, 1.75, 21.5],
  target: [-31.0, 2.4, 15.0],
  fov: 64,
};

const materialViews = {
  stone:   { name: '砌石近看', detail: '正对西北城墙连续精凿灰岩砌石，核对块缝与微蚀纹理。', eye: [-17.84, 2.53, -9.82], target: [-17.84, 2.53, -11.72], fov: 50 },
  pave:    { name: '铺石俯视', detail: '向下俯瞰琥珀喷泉庭院石板铺地与接缝磨损层次。', eye: [22.0, 1.54, -13.45], target: [22.0, 0.0, -14.79], fov: 55 },
  plaster: { name: '灰泥近看', detail: '正对西岸阶梯屋南向暖石灰泥连续墙面，避开窗台与石檐。', eye: [-42.61, 3.2, -7.67], target: [-42.61, 3.2, -9.52], fov: 50 },
  wood:    { name: '船木近看', detail: '贴近干船坞橡木护板，核对纵向板缝、年轮与木栓尺度。', eye: [-40.81, 1.92, 15.03], target: [-39.01, 1.92, 15.03], fov: 50 },
  metal:   { name: '铆铜近看', detail: '正对青铜潮汐闸门侧翼铆接铜板，核对缝隙铜绿与铆钉立体感。', eye: [-13.73, 1.97, 30.51], target: [-13.73, 1.97, 32.36], fov: 50 },
  roof:    { name: '铜瓦屋顶', detail: '近看北崖缆车站斜坡立边铜瓦屋面的叠压阴影与雨痕。', eye: [-25.32, 13.28, -33.81], target: [-25.32, 11.87, -35.5], fov: 50 },
  fabric:  { name: '市集帆布', detail: '近看东岸琥珀市集摊位遮阳篷布的拼接缝与柔和褶皱。', eye: [48.49, 4.62, 10.57], target: [49.98, 3.9, 10.57], fov: 50 },
};

// Build fixed-FOV surface gate cameras from the lab's exact center sightlines (YXZ, yaw 0 = -Z).
export const probes = Object.fromEntries(Object.entries(materialViews).map(([key, { eye: [x, y, z], target }]) => {
  const dx = target[0] - x, dy = target[1] - y, dz = target[2] - z;
  return [key, { x, y, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }];
}));

const views = [...streetViews, craftOverview, ...Object.values(materialViews)];
export const artLab = {
  views,
  firstMaterialView: streetViews.length,
  shortcuts: {
    KeyS: views.indexOf(materialViews.stone),
    KeyP: views.indexOf(materialViews.pave),
    KeyM: views.indexOf(materialViews.metal),
  },
};
