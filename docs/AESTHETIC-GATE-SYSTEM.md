# 从抽象审美到工程门禁：EmberQuay 地图审美量化门禁体系规范

> **适用范围**：EmberQuay 全部正式注册地图（`src/districts.js` 的 `DISTRICT_IDS`，覆盖 `arena` 竞技场与 `grand` 开放世界大尺度两级地图）。
> **实现模块**：`scripts/gate-aesthetic.mjs`（确定性纯 Node 量化门禁）与 `scripts/test-aesthetic-gate.mjs`（正/反例证伪测试套件）。
> **关联文档**：[AGENTS.md](../AGENTS.md) · [地图环境设计方法](MAP-DESIGN.md) · [FFA 空间模型](FFA.md) · [公共材质系统](MATERIAL-SYSTEM.md) · [回归门禁](../verification/regression-gates.md) · [CS2 美术评审草案](../verification/cs2-art-audit.md) · [《暮钟潮闸城》设计圣经](VESPERA-LOCK-DESIGN.md)

---

## 一、核心工程哲学：为什么要把“抽象审美”翻译成门禁体系？

传统游戏研发中，地图美术与关卡审美评审长期依赖“主美口头拍板”或“挑几张宣传角度截图点赞”，导致三类高频工程灾难：

1. **不可复现**：换一名评审或换一个机位，结论完全翻转；改动后无法证明究竟是“真变好”还是“换了构图掩盖缺陷”。
2. **偏科抵扣**：靠界外雕像或局部华丽贴图掩盖街道同质化、眼高噪声淹没角色轮廓、或大地图迷路无锚点。
3. **线上回退**：后续性能优化、材质替换或节庆活动叠加时，悄悄破坏了原本的三阶明度分离、通视地标或视线碰撞一致性。

**本门禁体系的边界定义**（严格继承 [cs2-art-audit.md](../verification/cs2-art-audit.md) 与 [MAP-DESIGN.md](MAP-DESIGN.md)）：
- 量化门禁**不能替代**艺术总监的艺术灵性判断与真人玩家的沉浸试玩评测；
- 量化门禁的使命是**把“客观可证伪的结构性审美缺陷”100% 转化为确定性、无 GPU 依赖、可在秒级内自动阻断的工程硬红线**——包括尺度塌缩、盒子平顶天际线、地标失锚、眼高花屏遮人、色彩失控（过饱和/明度粘连）、渲染/碰撞背离，以及活动节点死角拥堵。

---

## 二、门禁层级金字塔与 P0 一票否决红线（Hard Veto Hierarchy）

严格遵守根目录 [AGENTS.md](../AGENTS.md) 第 3 节 **“视觉舒缓优先于美术”** 最高原则。审美门禁在项目质量体系中处于清晰的分层位置，**任何高阶审美分数都绝对不能覆盖低层 P0 门禁的失败**：

```text
                    ┌──────────────────────────────────────────┐
                    │  L3 人工审片与真人盲测放行（P2 终审）      │
                    │  灰度去天际线辨路 · map-art 对照 · 实机试玩 │
                    └────────────────────▲─────────────────────┘
                                         │ 仅当 L0/L1/L2 全绿才进入
                    ┌────────────────────┴─────────────────────┐
                    │  L2 地图审美量化门禁（P1 结构化硬阻断）    │
                    │  scripts/gate-aesthetic.mjs（7 维量化）   │
                    │  规则：单维硬底线一票否决 + 加权总分评级   │
                    └────────────────────▲─────────────────────┘
                                         │ 绝不可用审美高分抵扣 L1
                    ┌────────────────────┴─────────────────────┐
                    │  L1 视觉舒缓与防闪烁红线（P0 最高否决权）  │
                    │  gate:comfort + gate:surface + materials │
                    │  repeatedFlash≤1% · fineLine≤8% ·        │
                    │  unstableLuma≤2% · screenPulse≤10% ·     │
                    │  exposureJump≤0.18                       │
                    └────────────────────▲─────────────────────┘
                                         │ 绝不可为美术妥协玩法物理
                    ┌────────────────────┴─────────────────────┐
                    │  L0 物理、拓扑与对局底线（P0 硬阻断）      │
                    │  gate:ffa (arena/grand) · test:jump ·    │
                    │  test-lan-world · 碰撞/出生点一致        │
                    └──────────────────────────────────────────┘
```

### P0 不可妥协红线清单
1. **视觉舒缓绝对优先**：[comfort-metrics.mjs](../scripts/comfort-metrics.mjs) 的 5 项线性亮度指标（`repeatedFlashArea ≤ 1%`、`fineLineArea ≤ 8%`、`unstableLumaArea ≤ 2%`、`screenPulseArea ≤ 10%`、`exposureJump ≤ 0.18`）与 [sample-surface.mjs](../scripts/sample-surface.mjs) 的转向纹理稳定指标（`peak ≤ max(5, 0.6 × detail)`、`area ≤ 12%`、`back ≤ 2`）构成 **P0 硬否决**。任一机位超限即阻断放行，绝不以审美 S 级抵扣、绝不为单图放宽阈值或删减失败机位。
2. **审美内部防抵扣（Per-Dimension Hard Floor Veto）**：在 `gate-aesthetic.mjs` 内部，同样严禁“用超大面积的满分抵消眼高花屏或色彩违和”。每个维度均设独立的 **Hard Minimum 硬底线**；哪怕 6 个维度拿满 100 分，只要任意 1 个维度跌破硬底线，综合判定立刻熔断为 **`FAIL`** 且 CLI 返回非零退出码。
3. **宿主机 CPU 保护解耦**：`scripts/gate-aesthetic.mjs` 设计为**纯 Node 确定性三维几何/射线/材质采样引擎**（零浏览器、零 SwiftShader GPU 负担、固定随机种子），日常开发可在宿主机 1–3 秒内完成全图定量审计；而全量像素级舒缓与纹理稳定采样仍交由 PR CI（`.github/workflows/map-materials.yml`）分片执行。

---

## 三、五步翻译方法论：如何将抽象审美标准转化为可执行门禁

将一句模糊的美术指导评语（例如 *“要像电影一样宏大、抬头有记忆点、交火时不乱眼睛、配色高级且适合办活动”*）转化为严谨工程门禁，必须完整走完以下五步：

| 步骤 | 方法论要求 | 示例演示（以“交火时不乱眼睛”为例） |
| --- | --- | --- |
| **Step 1. 语义拆解** | 将主观感受拆解为可观察的**第一人称视觉任务**与几何/光度因果关系 | “不乱眼睛” = 角色站姿（`1.76m`）/蹲姿（`1.16m`）所处高度的墙体背景不能有过多几何碎面、强自发光或过高局部明暗反差，同时不把整张图削成光秃秃的白盒 |
| **Step 2. 确定性采样源** | 绑定真实游戏场景构建函数 `createMap(new Scene(), ...)`，使用固定种子与标准坐标切分，杜绝读配置文件写死作弊 | 直接遍历场景内全部真实可见 `Mesh` 的世界空间三角面、顶点色/材质色、2m 高度场及 `collisionWorld` 射线，不依赖外部人工打分表 |
| **Step 3. 无量纲数学建模** | 构造尺度无关、可跨图比较的数学比值、香农熵、分位数或通视覆盖率 | 将所有非地面建筑三角面按高度重叠加权切入三带：基座带（`0.05..0.75m`）、眼高安静带（`0.90..1.90m`）、上层带（`>2.40m`），计算表面积三角面密度比 `eyeQuietRatio` 与感知均匀的 CIE 1976 $L^*$ 标准差 `eyeLightnessStd` |
| **Step 4. 双轨阈值冻结** | 在评估候选图前冻结评分曲线、权重与单维硬底线；对过高/过低均有害的指标设**双侧健康区间** | 眼高密度既不能高于上层/基座带（防花屏），上层细节占比也不能低于 `12%`（防纯灰盒刷分） |
| **Step 5. 反例证伪（Adversarial Testing）** | 编写专门的合成“丑图/坏图”单测，证明门禁**能真正抓出每一类失败**，而非永远放行的橡皮图章 | `scripts/test-aesthetic-gate.mjs` 构造 **14 组**正/反例测试：荧光霓虹污染、眼高发光墙、眼高高频噪点、平顶单色盒子、**粗糙低密大城反例（`sparse_box_citadel`）**、**缺失/残缺 Ultra PBR 材质包**、密闭封顶、小图冒充大图、虚假声明地标、NaN 顶点、视觉假墙挡视线、拥堵死角活动点，全部精准触发熔断 |

---

## 四、七大量化审美维度完整数学规范（与 `scripts/gate-aesthetic.mjs` `v1.1.0` 1:1 契约）

下表总览 `DIMENSION_WEIGHTS`（权重之和严格等于 `1.00`）与 `TIER_POLICY` 两级尺度下的**单维硬底线（`minDimensionScores`）**：

| # | 维度键名（Key） | 中文名称 | 权重 $w_i$ | `arena` 硬底线 | `grand` 硬底线 | 核心子指标与职责 |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 1 | `scale` | 尺度与开放世界纵深 | `0.14` | `45` | `70` | 占地倍率、建筑垂直跨度、可攀高差层数、界外远景视域延展 |
| 2 | `silhouette` | 天际线剪影节奏与天空呼吸感 | `0.15` | `50` | `60` | 5 广场 × 72 方位 360° 仰角剖面、峰谷比、香农熵、天空开阔度 |
| 3 | `landmarkAnchoring` | 多象限地标通视锚定率 | `0.16` | `50` | `65` | 64 确定性四象限街面采样、地标实景防伪验真、双锚与方位唯一性 |
| 4 | `layering` | 远中近细节分层与眼高安静带 | `0.16` | `55` | `65` | 基座/眼高/上层三带密度比、CIE $L^*$ 眼高亮度标准差、宏中微尺度熵 |
| 5 | `colorAndMaterial` | 色彩和谐、三阶明度与材质多样性 | `0.15` | `55` | `65` | 地-墙-焦点三阶 CIE $L^*$ 对比、饱和度与色度舒缓帽、60-30-10、材质种数 |
| 6 | `craft` | 几何精密度、装饰细部、Ultra PBR 与视线碰撞一致 | `0.14` | `60` | `65` | 批次/三角形预算、全图与可玩区密度、中微装饰比与细部密度、Ultra PBR 完备性、零 NaN/退化、视线-碰撞一致 |
| 7 | `eventReadiness` | 活动节点空间就绪与反拥堵冗余 | `0.10` | `50` | `65` | 节点 0.25m 连通可达、8 方向净空、8m 内多方向绕行通道、地标取景与间距 |
| — | **合计 / 总分底线** | — | **`1.00`** | **`minOverallScore = 58`** | **`minOverallScore = 70`** | **任一维度低于硬底线或任一硬检查失败直接熔断为 `FAIL`** |

---

### 维度 1：`scale`（权重 `0.14` · 硬底线 `45 / 70`）— 尺度与开放世界纵深
- **抽象审美诉求**：打破传统小竞技场“关在火柴盒里”的局促感，提供宏大可玩疆域、层次分明的垂直建筑高差以及向远方自然延展的开放世界地平线。
- **子权重公式**：`0.35 × areaScore + 0.25 × vertScore + 0.20 × tierScore + 0.20 × vistaScore`
- **精确指标与两级硬门槛**：
  1. `footprintAreaSqm`（`widthM × depthM`）与 `areaVsHarbor`（相对 `REFERENCE_ARENA_AREA_SQM = 3336` m² 的面积倍率）：
     - `arena`：`minAreaSqm = 1200`（`target = 3336`），`minAreaVsHarbor = 0.35`；
     - `grand`：**硬门槛 `minAreaSqm = 6672`（`minAreaVsHarbor >= 2.0×`）**，`targetAreaSqm = 9152`（`vespera` 实测 `9,152 m² = 2.74×`）。
  2. `verticalSpan`（`playableMaxY - min(0, playableMinY)`，排除天空穹顶）：`arena >= 6m`（目标 `22m`），`grand >= 20m`（目标 `38m`，`vespera` 实测 `39.88m`）。
  3. `climbableTiers`：扫描 `collisionWorld` 全部合法可站立顶面（`top ∈ (0.35, 12]m`，层间高差 `>= 0.65m` 且 `playerFits` 校验通过）计为离散高差层数（1 层 35 分、2 层 68 分、3 层 88 分、`>= 4` 层 100 分）。
  4. `vistaExtensionRatio`（`vistaMaxRadiusM / playableHalfDiag`，远景采样截断 `<= 550m` 过滤天空球）：`arena >= 1.0×`（目标 `2.2×`），`grand >= 1.8×`（目标 `3.0×`，`vespera` 实测 `480.8m / 68.1m = 7.06×`）。

### 维度 2：`silhouette`（权重 `0.15` · 硬底线 `50 / 60`）— 天际线剪影节奏与天空呼吸感
- **抽象审美诉求**：拒绝四周高度齐平的“围墙盒子”，要求抬头 360° 具有高塔、拱桥、吊架、穹顶与开阔天空缺口交替的韵律剪影。
- **采样方法与双模式防误判**：
  - 从 5 处开阔点（地图中心 + 4 个象限中心，经 `nearestOpenPoint` 落地、站姿眼高 `1.626m`）执行 **72 扇面（每 $5^\circ$ 一格）360° 仰角扫描**，分别记录 `archBins`（`r ∈ [7.5, 155]m`，剔除 `y > 8.5m` 水平屋顶板）与 `rawBins`（`r ∈ [5.0, 155]m`，含头顶封顶遮挡检测 `markOverheadCeiling`）。
  - `open-horizon` 模式（`grand` 强制开启 `requireUnfilteredOpenSky: true`，杜绝密闭封顶盒）；`arena` 当满足 `archSkyOpenness < minSkyOpenness || rawSkyOpenness < 0.08 || enclosedCeilingFraction >= 0.8` 时自动进入 `enclosed-interior` 模式（如 `cyber` 室内机厅与 `arcade` 深峡谷），改以内部 76% 区域 2m 高度场的 `interiorMaxHM >= 8m`、高度起伏比 `P95/median >= 1.18`、`P95/P25 >= 1.28` 与 `interiorEntropy >= 0.42` 检验室内巨构层次（空平顶室内盒仍会被拦截）。
- **子权重公式**：`0.20 × elevScore + 0.26 × contrastScore + 0.22 × entropyScore + 0.16 × rhythmScore + 0.16 × opennessScore`
- **精确指标与硬门槛**：
  - `maxElevationDeg`（`arena >= 12°` / `grand >= 18°`）、`medianElevationDeg`、`skylineContrastRatio`（`maxElev / max(medianElev, 4°)`，`arena >= 1.25` / `grand >= 1.40`）、`silhouetteEntropy`（10 桶归一化香农熵 $\div \ln 10$）、`rhythmModulationDeg`（相邻方位角仰角一阶差分 RMS）、`skyOpenness` / `rawSkyOpenness`（`arena >= 0.18` / `grand >= 0.35`）、`openHorizonPct`（仰角 `< 38°` 扇面占比）、`interiorMaxHM`、`interiorContrastRatio`。

### 维度 3：`landmarkAnchoring`（权重 `0.16` · 硬底线 `50 / 65`）— 多象限地标通视锚定率
- **抽象审美诉求**：地图再大也不能让玩家“迷失在走廊里”。无论身处东北、西北、东南还是西南，抬头扫视即可看见至少一座独一无二的地标建立方位锚点。
- **防作弊地标核验（Anti-Cheat）与采样**：
  - 若地图声明 `vesperaMeta.landmarks`，`verifyLandmarkGeometry` 会先核对 2m 实际几何高度场 `heightMap`（要求地标半径内实测高度 `>= max(4.0, 0.55 × peakY)`），**剔除无真实建筑支撑的虚假声明地标**；经典地图则由 `autoDetectLandmarks` 自动提取多达 6 处地形显著度 `>= 1.5m`、高度 `>= 5.5m` 的建筑峰值。
  - 使用固定种子 `random(707)` 在 NE / NW / SE / SW 四个象限各采样 16 个合法站位（共 **64 采样点**），从 `eyeY = 1.626m` 向每座地标 `0.72 × peakY` 与 `0.90 × peakY` 发射 3D 遮挡射线。
- **子权重公式**：`0.16 × countScore + 0.34 × covScore + 0.16 × dualScore + 0.18 × quadMinScore + 0.16 × uniqueScore`
- **精确指标与硬门槛**：
  - `landmarkCount`（`arena >= 2` / `grand >= 5`）、`authoredLandmarks`、`anchorCoveragePct`（`arena >= 50%` / **`grand >= 75%`**，目标 `80% / 90%`）、`dualAnchorPct`（同时见 ≥ 2 地标占比）、`quadrantMinCoveragePct`（最弱象限覆盖率，`arena >= 30%` / `grand >= 55%`）、`orientationUniqueness`（四象限方向指纹向量两两余弦距离均值）。

### 维度 4：`layering`（权重 `0.16` · 硬底线 `55 / 65`）— 宏/中/微观细节分层与眼高人物轮廓安静带
- **抽象审美诉求**：将 Valve（Mirage/Train）与 [MAP-DESIGN.md](MAP-DESIGN.md) 的黄金法则数学化——**细节向墙脚和檐口/高空集中，人物轮廓所处的眼高区保持大面平静**。
- **采样方法**：遍历可玩区内所有非平坦地面（排除 `|n_y| > 0.85 && y < 0.25m`）、非水体、非透明特效的建筑三角面，按三角形垂直区间与三带的重叠比例加权计入：
  - **基座带（Plinth）**：`[0.05, 0.75)m`
  - **眼高安静带（Eye-Level Quiet Zone）**：`[0.90, 1.90]m`
  - **上层檐口与天际线带（Upper Frieze）**：`> 2.40m`
- **子权重公式**：`0.32 × quietScore + 0.24 × eyeCalmScore + 0.22 × upperScore + 0.14 × balanceScore + 0.08 × plinthPresenceScore`
- **精确指标与硬门槛**：
  1. `eyeQuietRatio`：以各带**单位表面积三角面密度**（`density = tris / area`）计算：
     $$\text{eyeQuietRatio} = \frac{\text{eyeTriDensity}}{\max(\text{plinthTriDensity},\ \text{upperTriDensity},\ 10^{-4})}$$
     联动 **P0 否决上限：`arena <= 1.15` / `grand <= 1.05`**（`vespera` 实测 `0.315`）。
  2. `eyeLightnessStd`：眼高带内表面积加权的 **CIE 1976 感知均匀明度 $L^* \in [0, 1]$** 标准差，联动 **P0 否决上限：`arena <= 0.24` / `grand <= 0.22`**（`vespera` 实测 `0.1383`）。
  3. `eyeEmissivePct`：眼高带自发光表面积占比，联动 **P0 否决上限：`arena <= 6%` / `grand <= 5%`**（`vespera` 实测 `0%`）。
  4. `upperDetailSharePct`：上层带承担的建筑三角面占比，硬检查 **`>= 12%`**（`vespera` 实测 `78.9%`）。
  5. `scaleHierarchyBalance`：按世界单三角面面积划分为 **Macro（`>= 1.0 m²`）/ Meso（`0.08..1.0 m²`）/ Micro（`< 0.08 m²`）** 三桶面积占比（`macroSharePct / mesoSharePct / microSharePct`）的归一化香农熵（$\div \ln 3$）。

### 维度 5：`colorAndMaterial`（权重 `0.15` · 硬底线 `55 / 65`）— 色彩和谐、三阶明度与材质多样性
- **抽象审美诉求**：高级电影感来自 **60-30-10 色板纪律**、清晰的**地-墙-焦点三阶感知明度分离**、严格的**视觉舒缓饱和度/色度上限**与多语义材质组合。
- **感知光度与三阶分类**：
  - 由三角面线性 RGB 计算相对亮度 $Y = 0.2126R + 0.7152G + 0.0722B$，再映射为感知均匀的 **CIE 1976 $L^* \in [0, 1]$**（`cieLightness`）；同步由 sRGB 计算 HSV 饱和度 $S$ 与绝对色度 `chroma = max(r,g,b) - min(r,g,b)`。
  - **三阶分类**：地面（`pave / water` 或平坦 `y < 0.25m`）、墙体（`stone / plaster / wood / dark`）、强调/结构（`roof / fabric / metal / leaf / glass` 或 `chroma > 0.32`）。
- **子权重公式**：`0.22 × valueSepScore + 0.15 × dynamicRangeScore + 0.23 × chromaDisciplineScore + 0.10 × accentDisciplineScore + 0.12 × harmonyScore + 0.18 × diversityScore`
- **精确指标与硬门槛**：
  - 三阶明度：`meanGroundLightness`、`meanWallLightness`、`meanAccentLightness`、`groundWallContrast`（$|L^*_{\text{wall}} - L^*_{\text{ground}}|$）、`tierValueSpread`、`lightnessDynamicRange`（$P_{90} - P_{10}$ 跨度，硬门槛 **`>= 0.12`**）。
  - 饱和度与色度自律：`meanSaturation`、`p95Saturation`、`meanChroma`、`p95Chroma`（四项全部纳入 **P0 舒缓否决 `p0_saturation_ceiling`**）。
  - 配色秩序与材质：`accentAreaPct`（高色度 `chroma > 0.36 && sat > 0.45` 占比）、`hueHarmony`（12 桶色度加权色相直方图前 3 主簇占比之和）、`materialCount`（有效面积 `>= 2.0 m²` 的独立材质槽数，硬门槛 **`>= 4`**）。

### 维度 6：`craft`（权重 `0.14` · 硬底线 `60 / 65`）— 几何精密度、装饰细部、Ultra PBR 与视线碰撞一致
- **抽象审美诉求**：电影级大地图绝不能是“占地巨大但全由粗糙大盒子拼成的空壳”，必须在严守实时批次/三角形预算与视线碰撞一致性的前提下，具备可经得起近身凝视的**高密度可玩区几何细部**、**中微观建筑雕饰（拱石/柱头/栏杆/船肋/街景道具）**与**完整落地的 Ultra PBR 材质体系**。
- **采样方法**：
  - 复用 `scripts/ffa-vision.mjs` 的 `sceneBudget(scene)` 与 `eyeSlice(scene, 1.626)`，以固定种子 `random(1508)` 采样 320 个合法站位并校验 **1,200 对水平视线**与 `collisionWorld.raycast` 的一致性；
  - 统计全部不透明建筑三角面中严格落入可玩边界内的 `playableOpaqueTris`，以及单面面积 `< 1.0 m²`（Meso `0.08..1.0 m²` + Micro `< 0.08 m²`）的细部雕饰三角数 `trimTris = mesoTris + microTris` 与对应表面积；
  - 调用 `inspectMaterialPack(id)` 核验 `src/material-packs/<id>.js` 的 `profiles` / `probes` 合法性以及 `public/art/<id>/pbr/<surface>-{tone,surface}.webp` 全部非空贴图文件在磁盘上真实存在。
- **分级子权重公式（`v1.1.0`）**：
  - **`grand` 档**：`0.15 × batchScore + 0.28 × densityScore + 0.18 × trimScore + 0.09 × pbrScore + 0.12 × integrityScore + 0.18 × parityScore`
    - 其中 `densityScore = 0.65 × lerp(trisPerSqm, 25..95) + 0.35 × lerp(playableTrisPerSqm, 18..76)`
    - `trimScore = 0.35 × lerp(microMesoTrimRatio, 0.55..0.96) + 0.35 × lerp(microMesoAreaRatio, 0.14..0.42) + 0.30 × lerp(trimTrisPerSqm, 15..80)`
  - **`arena` 档**：`0.20 × batchScore + 0.24 × densityScore + 0.12 × trimScore + 0.18 × integrityScore + 0.26 × parityScore`（保护既有 6 张经典竞技图零回归）
- **精确指标与 `arena` vs `grand` 硬门槛**：

| 工艺子指标（Key） | 数学定义 | `arena` 硬门槛 | `grand` 硬门槛（Phase 2 硬化） | 防作弊 / 审美职责 |
| --- | --- | ---: | ---: | --- |
| `batches` / `triangles` | 场景静态批次与三角形总数 | `1..220`（理想 `<=180`）<br>`1..2,000,000` | `1..220`（理想 `<=195`）<br>`1..2,000,000` | 锁死实时绘制与合批预算 |
| `trisPerSqm` | `triangles / footprintAreaSqm` | `>= 8`（目标 `38`） | **`>= 55`**（目标 **`95`**） | 拦截“大地图低密火柴盒”（如 `16 tris/m²` 粗糙初版） |
| `playableTrisPerSqm` | `playableTriangles / footprintAreaSqm` | `>= 6` | **`>= 40`** | **防刷分**：禁止只在界外远山堆面来掩盖可玩街道空洞 |
| `microMesoTrimRatio` | `(mesoTris + microTris) / totalArchTris` | `>= 0.50` | **`>= 0.85`** | 衡量建筑细部雕饰三角数相对粗糙大板面的占比 |
| `microMesoAreaRatio` | `(mesoArea + microArea) / totalArchArea` | `>= 0.06` | **`>= 0.24`** | 衡量雕饰构件实际覆盖的建筑表面积比例 |
| `trimTrisPerSqm` | `(mesoTris + microTris) / footprintAreaSqm` | `>= 5` | **`>= 38`** | 确保每平方米可玩疆域都有真实立体线脚/道具细部 |
| `ultraPbrComplete` | `inspectMaterialPack(id)` 完整校验 | 可选（`false`） | **强制 `true`**（`>= 5` profiles、`>= 5` probes、全部 WebP 齐备） | 强制大型电影地图自带完整世界坐标 PBR 法线/粗糙度表面体系 |
| `nanVertices` / `degenerateRatioPct` | 非法顶点 / 退化三角面占比 | `=== 0` / `<= 1.0%` | `=== 0` / `<= 1.0%` | P0 几何完整性熔断 |
| `visualOnlyPct` / `solidOnlyPct` | 1,200 对水平视线与碰撞背离率 | `<= 10%` / `<= 3%` | `<= 10%` / `<= 3%` | 保障精细装饰绝不产生“视觉假墙”破坏枪线公平 |

### 维度 7：`eventReadiness`（权重 `0.10` · 硬底线 `50 / 65`）— 活动节点空间就绪度与反拥堵冗余
- **抽象审美诉求**：确保大地图不是“不能办活动的静态雕塑”，每个活动互动点都能安全承接多人聚集、战术包抄与清晰撤离。
- **采样方法**：优先读取 `vesperaMeta.eventNodes`（解析地板高度 `baseY` 与悬浮晶柱 `position: [x, y, z]`），经典地图默认取 3 处开阔枢纽（`hub-center / hub-north / hub-south`）。对每个节点执行：
  1. 0.25m `planSpace` 连通性验证（从 `spawnPoints[0]` 出发）；
  2. 8 方位 8.0m 眼高水平射线净空探测（要求均值净空 `meanClearance >= 2.2m`）；
  3. 独立绕行通道计数（筛选射线距离 `>= 4.8m` 且方位间隔至少 2 格即 **`>= 90°`** 的独立方向，要求 **`flanks >= 2`**）；
  4. 地标取景 `canSeeLandmark` 校验与节点间两两最小水平间距 `minNodeSpacingM`。
- **子权重公式**：`0.26 × reachScore + 0.18 × clearScore + 0.24 × flankScore + 0.18 × frameScore + 0.14 × spaceScore`
- **精确指标与硬门槛**：
  - `authoredNodes`、`nodeCount`（`arena >= 3` / `grand >= 5`）、`reachablePct`（两级均为 **`100%`**）、`clearanceOkPct`（`arena >= 66%` / `grand >= 80%`）、`avgClearanceM`、`flankOkPct`（`arena >= 66%` / `grand >= 80%`）、`meanFlanks`、`landmarkFramedPct`（`arena >= 60%` / `grand >= 80%`）、`minNodeSpacingM`（`arena >= 10m` / `grand >= 18m`）。

---

## 五、综合评分、P0 硬熔断机制与 `grand` 大尺度 FFA 兼容规范

### 5.1 P0 舒缓硬否决清单（`arena` vs `grand` 精确常量）与评级阶梯

`scripts/gate-aesthetic.mjs` 计算总分 $S_{\text{total}} = \sum_{i=1}^{7} w_i S_i$，并在输出评级前强制执行 **4 项 P0 舒缓/完整性否决** 与 **全维度硬检查**：

| P0 否决 ID | 检查指标 | `arena` 硬上限 | `grand` 硬上限（更严） | 保护目标 |
| --- | --- | ---: | ---: | --- |
| `p0_saturation_ceiling` | `meanSaturation` / `p95Saturation`<br>`meanChroma` / `p95Chroma` | `<= 0.54` / `<= 0.85`<br>`<= 0.36` / `<= 0.78` | `<= 0.46` / `<= 0.78`<br>`<= 0.30` / `<= 0.65` | 杜绝高饱和荧光视觉疲劳，守住电影克制调性与视觉舒缓 |
| `p0_emissive_discipline` | `eyeEmissivePct`（眼高带自发光面积比） | `<= 6.0%` | `<= 5.0%` | 防止交火眼高出现刺眼发光体遮蔽准星与敌人轮廓 |
| `p0_eye_level_quietness` | `eyeLightnessStd` / `eyeQuietRatio` | `<= 0.24` / `<= 1.15` | `<= 0.22` / `<= 1.05` | 强制执行眼高人物轮廓安静带，抑制高频杂面与花墙跳色 |
| `p0_zero_degenerate_nan` | `nanVertices` / `degenerateRatioPct` | `=== 0` / `<= 1.0%` | `=== 0` / `<= 1.0%` | 拦截破面、非法坐标与退化三角形闪烁源 |

**最终熔断与评级规则**（`GRADE_CUTOFFS`）：
- 仅当 `p0Comfort.passed === true`、7 项维度均满足 `score >= minScore && checks.length === 0` 且 `totalScore >= minOverallScore`（`arena >= 58` / `grand >= 70`）时判定 `passed: true`；**否则强制 `grade = 'FAIL'` 并返回非零退出码**。
- 通过后的等级划分：**`S >= 88`** · **`A >= 78`** · **`B >= 68`** · **`C >= 58`**（`grand` 因总分硬底线 `70`，实际仅 `B / A / S` 可通过）。

### 5.2 大尺度地图（`scale: 'grand'`）在 `scripts/gate-ffa.mjs` 中的物理缩放契约

EmberQuay 原有 6 张地图（`2,496–3,336 m²`）均属紧凑竞技场（`arena`）。引入占地 **`9,152 m²`（2.74× `harbor`）** 的 `vespera` 后，[gate-ffa.mjs](../scripts/gate-ffa.mjs) 通过 `FFA_SCALE_PROFILES` 区分 `arena` 与 `grand`，并加入反作弊校验 `GRAND_MIN_FOOTPRINT_SQM = 6672`（仅实际占地严格 `>= 2× harbor` 才允许使用 `grand` 档）：

| FFA 门禁项 | 经典 `arena` 档（原 6 图 100% 保持原样） | 开放世界 `grand` 档（仅 `footprint >= 6,672 m²`） | 物理/工程推导说明 |
| --- | --- | --- | --- |
| 可行走面积（`walkable area`） | `1,200 .. 3,600 m²` | `4,500 .. 11,000 m²` | 匹配 `>2× harbor` 宏大占地（`vespera` 实测 `5,971.9 m²`） |
| 出生点数量（`spawns`） | `>= 12` | `>= 16`（`vespera` 设 24 点） | 更大面积需要更充分的多象限出生点防局部扎堆 |
| 站姿通视率（`standing sight %`） | `18% .. 45%` | `8% .. 42%` | 大尺度城邦区隔增加，自然降低全图任意两点直视率下界 |
| 均值步行等效时间（`meanWalk`） | `3.0 .. 8.5 s` | `6.0 .. 16.0 s` | 按特征线性尺度 $\sqrt{A_{\text{grand}}/A_{\text{arena}}} \approx 1.75\times$ 物理缩放 |
| 绕行系数（`detour`） | `1.00 .. 1.12` | `1.00 .. 1.18` | 跨运河与多地标街区适度容许自然绕桥路径 |
| `3AI` 节奏 / 3 秒无接触 | 淘汰 `3..20` / 无接触 `0..60%` | 淘汰 `1..18` / 无接触 `0..92%` | 仅 3 个 AI 漫游 9,152 m² 超大城邦的物理相遇概率下移 |
| `7R / 7S` 节奏 | `20 .. 55` 淘汰/分 | `8 .. 55` 淘汰/分 | 7 人对局在 2.74× 面积下的自然遭遇周期 |
| `10M` 节奏 | `40 .. 90` 淘汰/分 | `15 .. 90` 淘汰/分 | 10 人满房下的大地图交战节奏 |
| **所有不可缩放安全底线** | 地面连通 `100%` · 高台回程 `100%` · 出生前向净空 `>=85%` · 最暴露出生 `<=60%` · 最高介数断连 `0%` · 介数份额 `<=6%` · 站/蹲视觉-碰撞背离 `<=10% / <=3%` · 早死 `<=20% / 30%` · 折返 `<=35%` · 批次 `<=220` · 三角形 `<=2,000,000` | **与 `arena` 完全一致，零放宽！** | 连通性、防穿模、防出生即死、视野公平与性能硬预算与地图大小无关，绝不妥协 |

---

## 六、命令行接口、JSON 契约、反例验证与全 7 图实测基线

### 6.1 执行命令

```sh
# 审计全部注册地图（自动读取 src/districts.js 的 scale 字段判定 arena / grand）
npm run gate:aesthetic
node scripts/gate-aesthetic.mjs

# 仅审计指定地图并输出机器可读 JSON（或写入文件供 CI 与交互端消费）
node scripts/gate-aesthetic.mjs --maps vespera --json
node scripts/gate-aesthetic.mjs --maps vespera --tier grand --json --out .cache/vespera-aesthetic.json

# 运行审美门禁 14 项正/反例证伪单测（已接入 npm run test:gates 与 npm run check:quick）
node --test scripts/test-aesthetic-gate.mjs
```

### 6.2 机器可读 JSON 输出契约（`version: "1.1.0"`）

`node scripts/gate-aesthetic.mjs --json` 输出精确结构（供 CI 归档及 `vespera-showcase.html` / `vespera-lock-playable.html` 右侧实时「审美门禁检视抽屉」直接渲染）：
- **顶层字段**：`version` (`"1.1.0"`)、`referenceArenaAreaSqm` (`3336`)、`weights` (`DIMENSION_WEIGHTS`)、`gradeCutoffs` (`GRADE_CUTOFFS`)、`passed` (boolean)、`maps[]`
- **单图对象（`maps[i]`）**：`id`、`name`、`scaleClass` (`"arena" | "grand"`)、`passed`、`grade` (`"S" | "A" | "B" | "C" | "FAIL"`)、`totalScore`、`minOverallScore`、`p0Comfort: { passed, checks: [{ id, passed, detail }] }`、`vetoes: string[]`、`dimensions`
- **单维对象（`dimensions[key]`）**：`score`、`minScore`、`weight`、`passed`、`checks: string[]`、`metrics: { ... }`（`v1.1.0` 在 `craft.metrics` 中新增 `playableTriangles`、`playableTrisPerSqm`、`microMesoTrimRatio`、`microMesoAreaRatio`、`trimTrisPerSqm`、`ultraPbrComplete`、`ultraPbrProfiles`、`ultraPbrProbes`、`ultraPbrFilesPresent`、`ultraPbrFilesExpected`）。

### 6.3 门禁反例证伪测试矩阵（`scripts/test-aesthetic-gate.mjs`，共 14 项）

遵循 EmberQuay“未见过能被反例证伪的门禁，不签发通行证”的工程铁律，`scripts/test-aesthetic-gate.mjs` 完整验证以下 **14 项**正/反例契约：
1. **策略不变量**：权重和严格等于 `1.00`、`grand` 下限严格等于 `6,672 m²`、未知档位抛 `RangeError` 失败闭合；
2. **黄金样板确定性验证**：`104×88m` 高密度规范合成大地图（`>= 90 tris/m²`、`microMesoTrimRatio >= 0.85`、完整 PBR 包）两次独立运行深度逐字段相等，获 `A/S` 级且 0 否决；
3. **P0 荧光霓虹反例（`neonVomit`）**：高饱和刺眼配色精准触发 `p0_saturation_ceiling` 熔断为 `FAIL`；
4. **P0 眼高强发光墙反例（`eyeEmissiveSpam`）**：`y ∈ [0.95, 1.85]m` 发光墙精准触发 `p0_emissive_discipline` 熔断；
5. **P0 眼高高频噪点反例（`eyeNoiseSpam`）**：眼高黑白密集球阵精准触发 `p0_eye_level_quietness` 熔断；
6. **单色平顶火柴盒反例（`flatShoebox`）**：单调四方盒子同时触发 `silhouette / landmarkAnchoring / colorAndMaterial / craft` 失败；
7. **【`v1.1.0` 新增】粗糙低密大城反例（`sparse_box_citadel`）**：构造 `104×88m` 占地合规、地标完整、P0 舒缓全过、PBR 齐全但仅有 `~16 tris/m²` 粗糙体块的大城 → 精准触发 `trisPerSqm`、`playableTrisPerSqm`、`trimTrisPerSqm` 阻断为 `FAIL`；
8. **【`v1.1.0` 新增】Ultra PBR 材质包完备性反例（`missingPbrPack` / `incompletePbrFiles`）**：缺失 `material-packs/<id>.js` 或缺失 `.webp` 贴图在 `grand` 档精准失败；同步验证实机 `inspectMaterialPack('vespera')`（`7` profiles、`7` probes、`14/14` WebPs）通过；
9. **密闭封顶反例（`enclosedCeiling`）**：`grand` 档严格触发 `skyOpenness` 失败，空平顶室内盒在 `arena` 档同样失败；
10. **防作弊小图冒充大图（`fake-grand`）**：`60×55.6m`（1.0× `harbor`）强行以 `grand` 评测被 `areaVsHarbor / footprintAreaSqm` 精准拦截；
11. **防作弊虚假地标声明（`fakeLandmarks`）**：仅写元数据无真实高塔几何的地标被 `verifyLandmarkGeometry` 剥离至 `landmarkCount = 0` 并失败；
12. **P0 非法顶点与视觉假墙反例（`injectNaN` / `visualOnlyWalls`）**：NaN 顶点触发 `p0_zero_degenerate_nan`，无碰撞眼高假墙触发 `visualOnlyPct` 失败；
13. **死角/拥堵活动节点反例（`brokenEventNodes`）**：贴墙卡死且仅距 1–2m 的活动点触发 `eventReadiness` 失败；
14. **实机基准冒烟测试**：真实正式图 `harbor` 通过 `arena` 审美门禁（参考面积精确等于 `3,336 m²`、`areaVsHarbor = 1`）。

### 6.4 全 7 张正式地图 `v1.1.0` 实测基线对照表

以下数据均由当前工作树直接执行 `node scripts/gate-aesthetic.mjs --json`（`v1.1.0`）采集得到（纯 Node 确定性固定种子实测，零估值）：

| 地图 ID | 名称 | 档位 | 等级 | 总分 | `scale` | `silhouette` | `landmark` | `layering` | `colorMat` | `craft` | `event` | 密度（全图 / 可玩） | 细部比（三角 / 面积） | Ultra PBR | 批次 / 三角形 | 否决数 |
| --- | --- | --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | :---: | --- | ---: |
| `arcade` | 弧光下城 | `arena` | **S** | **91.3** | 88.5 | 95.5 | 94.4 | 89.3 | 86.2 | 96.0 | 87.9 | 46.2 / 36.3 `/m²` | 0.954 / 0.195 | 程序化 | 74 / 115,430 | 0 |
| `cyber` | 夜汐机厅 | `arena` | **S** | **89.0** | 87.9 | 81.9 | 91.6 | 85.2 | 91.3 | 90.9 | 96.7 | 32.6 / 31.3 `/m²` | 0.919 / 0.102 | 程序化 | 52 / 98,702 | 0 |
| `harbor` | 余烬港 | `arena` | **S** | **91.9** | 86.8 | 100.0 | 89.7 | 93.4 | 86.7 | 89.6 | 99.1 | 313.4 / 308.5 `/m²` | 0.998 / 0.508 | 8/8 | 186 / 1,045,439 | 0 |
| `ridge` | 雪岭观测站 | `arena` | **S** | **92.0** | 84.6 | 100.0 | 95.8 | 86.9 | 84.6 | 96.9 | 96.8 | 48.1 / 32.1 `/m²` | 0.982 / 0.334 | 8/8 | 69 / 119,968 | 0 |
| `ruins` | 赤岩遗迹 | `arena` | **S** | **90.8** | 82.5 | 96.8 | 94.1 | 95.3 | 76.8 | 94.6 | 96.8 | 73.7 / 58.1 `/m²` | 0.992 / 0.488 | 8/8 | 128 / 184,022 | 0 |
| `garden` | 云端温室 | `arena` | **A** | **87.7** | 84.9 | 99.5 | 76.7 | 84.0 | 92.2 | 89.5 | 88.5 | 280.0 / 111.8 `/m²` | 0.994 / 0.243 | 8/8 | 205 / 757,060 | 0 |
| **`vespera`** | **暮钟潮闸城** | **`grand`** | **S** | **97.1** | **100.0** | **100.0** | **97.5** | **93.1** | **99.9** | **93.3** | **95.3** | **93.6 / 84.8 `/m²`** | **0.990 / 0.273** | **14/14** | **202 / 856,352** | **0** |

---

## 七、实战闭环复盘：真人审片反馈如何驱动门禁从 `v1.0.0` 进化到 `v1.1.0`

本体系最核心的工程价值，在于其**绝非静态教条，而是一套能从真人审美批评中自我校准的活门禁系统**。在《暮钟潮闸城 · Vespera Lock》的实际研发中，我们完整跑通了一次经典“**真人审片捕获漏检（False Negative） → 门禁硬化证伪 → 美术工艺跃升**”的工业级闭环：

| 演进阶段 | 几何规模与渲染管线 | `v1.0.0` 判定 | `v1.1.0` 硬化门禁判定 | 关键诊断原值 |
| --- | --- | :---: | :---: | --- |
| **Phase 1 初版**<br>（真人审片批评：“太简陋、缺少细节”） | `153,404` 三角形（`16.8 tris/m²`，仅为 `harbor` `313.4/m²` 的 1/19）；试玩页未启用 PMREM 环境反射与 Ultra PBR 贴图 | `94.6 [S]`（漏检！） | **`FAIL [FAIL]`（精准拦截！）** | `craft = 60.9 < 65`；触发 4 项硬否决：`trisPerSqm 16.8 < 55`、`playableTrisPerSqm 12.0 < 40`、`microMesoAreaRatio 0.181 < 0.24`、`trimTrisPerSqm 10.8 < 38` |
| **Phase 2 电影级细节重构**<br>（全图精细建筑工艺 + PMREM + 14 张内联 Ultra PBR） | **`856,352` 三角形（`93.6 tris/m²`，5.6× 工艺跃升）**；新增 `src/vespera-props.js` 雕饰道具库、分层山体 GLSL 岩层、真实 PMREM 反射与离线内联 14 张 1K WebP | — | **`97.1 [S]`（0 否决，全项目第 1）** | `craft = 93.3`（`playableTrisPerSqm 84.8`、`microMesoTrimRatio 0.990`、`microMesoAreaRatio 0.273`、`trimTrisPerSqm 78.3`、`degenerate 0%`、`visualOnly 2.14%`、`14/14` PBR）；`layering` 同步由 `86.6` 跃升至 **`93.1`**（`scaleHierarchyBalance: 0.495 → 0.685`） |

**沉淀的三条长期门禁运营铁律**：
1. **每次真人审片指出“高分却不好看”，都是门禁的最高优先级 Bug**：立刻定位漏检维度，而不只是手工修一次图；
2. **用正交防刷分指标封死作弊路径**：只卡总三角形数会被“远山堆面”绕过，因此同步引入 `playableTrisPerSqm` + `microMesoTrimRatio` + `microMesoAreaRatio` + `trimTrisPerSqm` + `ultraPbrComplete` 五重正交约束，并严守 `batches <= 220` 与 `eyeQuietRatio <= 1.05`；
3. **先写反例测试证伪，再验收新图**：将“粗糙大盒子城（`sparse_box_citadel`）”永久固化进 `scripts/test-aesthetic-gate.mjs`（14 项测试接入 `npm run test:gates`），确保未来任何新地图或性能优化都不会回退到“空壳简陋”状态。

> **验收边界重申**：纯 Node 量化审美门禁（`v1.1.0`）是结构、密度、色彩与空间的前置硬关卡，**始终不替代** PR CI 的 SwiftShader 像素级 `gate:comfort`、`gate:surface` 与实机 GPU / 真人试玩评测。
