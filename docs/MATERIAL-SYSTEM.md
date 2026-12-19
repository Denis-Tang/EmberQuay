# 地图材质系统：一张地图一份配置

目标是让各图独立设计，**不复制**画质、资源回收、分屏或防闪烁代码。分支接入前先保存自己的进度，合入 `feat/map-material-core`（主线已有时只同步主线）。不要合入别人的地图分支来获取公共能力。新旧地图可并存，无配置的图不会加载扫描贴图。

## 最小接入

1. 在 `src/districts.js` 确认地图 ID。在该图的 `worldKit` 批次里找一种确实存在且使用一致的表面。先在 `/map-art.html?map=harbor` 选眼高样段；这里 `harbor` 仅作示例。不要把港口木板复制给雪山。
2. 准备授权清晰的可平铺扫描，记录在 `NOTICE` 和地图文档。只放该图的成品在 `public/art/harbor/pbr/`。添加 `src/material-packs/harbor.js`，导出纯数据，无副作用、无 DOM、无图片 import。这两个目录由运行时和检查脚本自动发现，无需改共享清单。

```js
// 演示结构，实际坐标必须在自己的地图上选取、复拍。
export const profiles = {
  wood: {span: 1.12, relief: 1.25, contrast: .98, verticalScale: .52},
};
export const probes = {
  wood: {x: -10.76, y: 1.4, z: 15.4, yaw: 0},
};
// 可省略。默认使用出生点与地图 shots。首个近景及后续机位各拍三种版本。
export const artLab = {
  views: [
    {name: '街口', detail: '检查近远层次', eye: [-11,1.62,19], target: [-11,1.6,14], fov: 65},
    {name: '木板', detail: '检查竖纹尺度', eye: [-11,1.4,15], target: [-11,1.4,14], fov: 50},
  ],
  firstMaterialView: 1, shortcuts: {KeyP: 1}, // 从 0 开始
};
```

3. `profiles` 的键对应原有 worldKit 表面，不是纹理素材 ID。可选 `stone / pave / plaster / wood / metal / roof / fabric`；`span` 是每次重复的米数，`verticalScale` 是立面纵向频率倍率（默认 1），`contrast` 是颜色混合强度，`relief` 是法线强度。投影复用世界坐标、导数、缝隙和掠射衰减，在高光抗锯齿前注入。**同一键影响该图所有同类批次**，先查是否会误贴别的物件。透明玻璃、发光、水、植被、独立铺地等自定义 shader 不在此接口范围内，不要仅改名强行接入。平面反射可由地图提供 `reflectionY`（世界高度，单平面），与扫描包独立。
4. 每种表面至少一个 `probes` 近景，视线中心须实际命中。单位米和弧度，`yaw:0` 看向 -Z，地面可设 `pitch:-.7`。门禁固定 FOV 65、七帧转头、Ultra 640×360 视口 ×1.5，读回 960×540。缺配置、缺帧、加载回落、失稳不能算通过。运行[验收单](MAP-ART-ACCEPTANCE.md)。

## 烘焙与体积

把 `[表面键, 素材ID, 边长K, 色差增益]` 列表保存到地图专属 JSON，例如 `[["wood","wood_table_worn",1,1.3]]`。本地输入 `<素材ID>_diff_<K>k.jpg`、`_nor_gl_<K>k.jpg`（OpenGL）、`_ao_1k.jpg`、`_rough_1k.jpg`。按实际来源核实许可、作者与分辨率；原片和缓存不入库。安装 NumPy、Pillow 后运行：

```sh
python scripts/pack-map-materials.py harbor .cache/source docs/harbor-materials.json
```

输出 `<键>-tone.webp`（原配色的倍率，128 为中性，含微遮蔽）和 `<键>-surface.webp`（RG 是去中心的 XY 法线，木材增益 2、其他 1.25；B 粗糙度）。两张按线性数据采样。WebP 节约传输，不压缩 GPU 常驻数据；RGBA8 带全 mip 估算每对 2K 约 42.7 MiB，1K 约 10.7 MiB。

## 运行边界

- 游戏：`src/match-scene.js` 在建图后注册，`src/main.js` 仅实际 `ultra` 调用 `load()`。完成且仍是当前请求才 `setEnabled(true)`；切低档或拆图先恢复原材质再释放，迟到贴图单独销毁。加载失败保留原版并记录警告。其他档位不下载扫描图。服务器碰撞构造不依赖浏览器材质。
- 实验室：`npm run dev` 后打开 `/map-art.html?map=harbor&quality=high`，选择六图与四档。为同机位比较，主动加载该图扫描包，画质选项影响分辨率、阴影、反射与过滤，不控制左右材质。没有包时仅显示原版。不是完整游戏后处理或 GPU 基准。此开发页面不加入发行版入口。
- 独立工作树的网页只展示**本工作树**已有的代码和资产，不自动读取其他分支。合入后在目标分支启动开发服务复拍。共享文件有冲突时保留新主线已有的检查和其他地图的独立配置。
