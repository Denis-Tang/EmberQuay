# 赛博双图 · Ultra 近景与大厅插画

延续[双图取材和构图依据](DEVELOPMENT.md#两张赛博地图的设计依据)。[Riot 对角色与环境可读性的说明](https://technology.riotgames.com/news/valorant-shaders-and-gameplay-clarity)提醒我们把材质变化和高光分开控制。这里把近景的细节集中在接触水线、接缝和漆层，不改变交火区照明。沿用[赛博专属美术门禁](../verification/regression-gates.md#赛博地图的美术与角色辨识门禁)的地标像素、色彩、亮点、边缘密度和人物辨识阈值，High 与 Ultra 分别计分。没有海报、外部贴图或新增光源。

- `/map-art.html?map=arcade` 弧光下城：供电母线和天桥在高处；近处沥青露出冷色骨料、车轮碾压带、雨滴扰动，墙面排水与模板孔对齐，金属擦伤偏冷。
- `/map-art.html?map=cyber` 夜汐机厅：涡轮暖光和冷色泵组划分空间；近处薄水层沿机厅横向流动的纹理、接缝沉积物和承重墩水线，护板露出暖褐氧化底色。

两图都在 `src/material-packs/` 声明 `procedural: true`。游戏仅 Ultra 使用 `src/cyber-detail.js` 叠加近景层，复用已有数据纹理、反射矩阵、时间和雾光。无额外下载或纹理分配。用导数、视距与掠射角限制细节；雨环固定在世界空间，不增加动画时钟。历史字段 `scannedMaterials` 表示材质包启用，不代表一定使用扫描图。未接入时保留原材质。

实验室每图 6 个眼高地标、1 个综合街景、3 个特写，P 看地面，M 看金属。复拍：`npm run shots -- --lab --maps arcade,cyber --size 1152x720 --out .cache/night-review`。每图第 8–10 站分别看水、墙、金属；检测外部图片与切档需另跑游戏 `npm run shots -- --maps arcade,cyber --quality ultra --size 900x560 --out .cache/night-play`。完整门禁交 PR CI，截图不是放行依据。

## 大厅地图卡

`src/district-cards.js` 统一提供静态 SVG 动画背景插画，按地标分别在 `src/cards-cyber.js`、`src/cards-coast.js`、`src/cards-highland.js` 绘制。单机、房间、暂停和结算复用，不加载地图场景。`npm run shots -- --cards --size 1440x900 --out .cache/cards-review` 截取真实单机选图网格；也可在 960x540、390x820 复查裁切。按原图尺寸查看：

![大厅六张选图卡](images/lobby-cards.png)
