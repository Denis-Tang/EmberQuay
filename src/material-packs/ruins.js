// Red Mesa: retain the authored palette, geometry and visible grain scale.
export const profiles={
  stone:   {span:2.65, relief:.74, contrast:.88},
  plaster: {span:3.75, relief:.72, contrast:.78},
  pave:    {span:2.10, relief:.78, contrast:.87},
  wood:    {span:1.12, relief:1.25, contrast:.98, verticalScale:.52},
};

export const probes={
  sandstone:{x:-15.85,y:.63,z:15.15,yaw:0},
  plaster:{x:-15.75,y:1.82,z:15,yaw:0},
  wood:{x:-10.76,y:1.4,z:15.4,yaw:0},
  sand:{x:-13.55,y:1.5,z:17.15,yaw:0,pitch:-.7},
};

const views = [
  { name: '日门市集', detail: '从南侧出生点沿市集走向日门。', eye: [-1.4, 1.62, 20.8], target: [0, 4.15, -2], fov: 69 },
  { name: '穹顶水院', detail: '从西侧水道看蓄水院。', eye: [-7.7, 1.62, .7], target: [-13, 3.95, -9], fov: 70 },
  { name: '断崖王陵', detail: '从北路斜望岩壁。', eye: [18.6, 1.62, -21.7], target: [12.65, 3.65, -12.6], fov: 68 },
  { name: '发掘营地', detail: '从南巷看东侧发掘工地。', eye: [6.25, 1.62, 18.7], target: [13.1, 3.2, 11.6], fov: 69 },
  { name: '北庭星仪', detail: '沿北墙回看星仪与日门背面的月牙。', eye: [-3.8, 1.62, -22.4], target: [.3, 3.7, -14.2], fov: 70 },
  { name: '染坊街角', detail: '从西南巷口看晾布阳台和转角。', eye: [-19.7, 1.62, 17.9], target: [-13.4, 2.65, 11.6], fov: 68 },
  { name: '西岸水道', detail: '从巷口望向绿洲和水渠。', eye: [-19.6, 1.62, 5.1], target: [-27, 3.5, -.4], fov: 69 },
  { name: '猎隼与石王', detail: '从东廊外沿看石隼和远处倒下的王冠。', eye: [21.3, 1.62, 5.15], target: [27.5, 2.35, 3.2], fov: 66 },
  { name: '花与陶罐', detail: '沿水院墙根近看花丛和陶器。', eye: [-14.17, 1.62, -4.36], target: [-12.17, .38, -6.29], fov: 62 },
  { name: '遗迹鸟瞰', detail: '从正南上空辨认中央大道和两侧地标。', eye: [0, 54, 27], target: [0, 0, 0], fov: 58 },
  { name: '睡莲池', detail: '站在南侧石阶，沿池边移动看水中倒影。', eye: [-17.99, 2.34, 2.48], target: [-17.16, 1.44, -.55], fov: 65 },
  { name: '染坊总览', detail: '从街对面同时看砂岩墙脚、木门、铺地与灰泥。', eye: [-16.85, 1.78, 19.45], target: [-13.25, 2.25, 13.55], fov: 65 },
  { name: '砂岩近看', detail: '贴近染坊墙脚，看露出的砌石和砂岩表面。', eye: [-15.85, 1.1, 15.15], target: [-15.56, .59, 13.53], fov: 52 },
  { name: '木材近看', detail: '对准染坊正面的蓝绿木门，看竖向门板和横档。', eye: [-10.4, 1.57, 15.4], target: [-10.76, 1.4, 13.72], fov: 50 },
  { name: '地面近看', detail: '压低视线，看染坊门前石板的纹理和接缝。', eye: [-13.55, 1.50, 17.15], target: [-13.45, .01, 15.35], fov: 56 },
  { name: '灰泥近看', detail: '靠近转角的剥蚀处，对比浅色石灰灰泥与露出的底层。', eye: [-15.8, 1.9, 15.0], target: [-15.74, 1.82, 13.58], fov: 52 },
];

export const artLab={views,firstMaterialView:11,shortcuts:{KeyP:10}};
