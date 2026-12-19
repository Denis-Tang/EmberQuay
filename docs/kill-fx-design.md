# EmberQuay（余烬港）武器皮肤专属击杀特效与音效设计方案

> **定位**：面向快节奏 3D WebGL2 + WebAudio 竞技 FPS 的武器皮肤专属击杀反馈体系（Kill / Death VFX + Concise Kill SFX）  
> **核心第一性原理**：**打击感（Impact）· 爽感（Catharsis）· 反馈感（Instant Clarity）**，在严格守护竞技视线卫生与零卡顿渲染预算的前提下，让每一次击杀都干脆、利落、极具辨识度。

---

## 1. 第一性原理：打击感 / 爽感 / 反馈感与毫秒级节拍规范

在快节奏 FPS 中，击杀特效不是「炫技过场」，而是战斗信息闭环的最后一环。玩家完成瞄准、压枪、命中之后，击杀瞬间必须同时满足三个感官诉求：

1. **打击感（Impact）—— 零延迟瞬态咬合 + 局部微顿挫**
   - **FPS 铁律：严禁全局卡帧（Global Hitstop）**。格斗/动作游戏常用的全局冻结在多人竞技 FPS 中会被大脑瞬间误判为掉帧或网络丢包，并破坏连续拉枪手感。
   - **正确解法**：在击杀瞬间（`t = 0ms`）对**目标实体自身**施加 **2 帧（`~33ms`）局部高光受击闪白 + 姿态定格**，同步叠加准星干脆收束与极轻的相机呼吸反馈（俯仰抖动 `≤ 0.3°`，`80ms` 内回正）以及 `0–28ms` 的紧凑中高频瞬态音效，即可在不干扰准星控制的情况下制造强烈「击穿重量感」。
2. **爽感（Catharsis）—— 剪影瞬时转化 + 音阶多巴胺递进**
   - 传统尸体缓慢倒地会拖泥带水；将目标在 `55–190ms` 内瞬间转化为「爆散灰烬」「升天圣羽」「崩碎冰晶」「解构矩阵」或「奇点坍缩」，能制造强烈的掌控感与情绪释放。
   - 连杀（`1x → 5x`）通过**音高与和声递进**而非单纯提高音量来放大爽感，避免连杀爆音和耳疲劳。
3. **反馈感（Instant Clarity）—— 零歧义确认 + 视线零干扰**
   - 敌人实体剪影快速消失 = 100% 明确「该目标已失去威胁」，玩家可在 `200ms` 内无缝转火下一名敌人。
   - 音效时长严格压缩在 **`≤ 550ms`**，频谱避开脚步声（`120–600Hz` 泥泞段）与刺耳嘶声，不拖长混响尾音。

### 1.1 三阶段毫秒级节拍表（`0–45ms / 45–380ms / 380–850ms`）

借鉴 Riot Games / Jason Keyser 的实时特效五大原则（*Gameplay, Shape, Value, Color, Timing*），由于 FPS 玩家的瞄准与开火本身已充当「蓄力前摇（Anticipation）」，击杀瞬间直接从 **峰值冲击** 起跳：

```mermaid
flowchart LR
    subgraph S1["Stage 1: 0-45ms 打击确认帧 (Impact Punch)"]
        V1["VFX: 核心闪光 + 爆头十字星芒 + 冲击环"]
        B1["目标: 局部~33ms受击闪白定格（不锁全局时钟）"]
        A1["SFX: 0-30ms 高频脆响 + 紧凑低频瞬态"]
    end
    subgraph S2["Stage 2: 45-380ms 皮肤母题演出 (Iconic Motif)"]
        V2["VFX: 爆散 / 展翼 / 电弧 / 碎晶 / 体素 / 奇点"]
        B2["目标: 55-190ms 触发 onCorpseHide 清除实体剪影"]
        A2["SFX: 15-260ms 皮肤材质纹理 + 调性确认音"]
    end
    subgraph S3["Stage 3: 380-850ms 干净退场 (Clean Dissipation)"]
        V3["VFX: 眼平线350ms≤10% / 480ms归零，余韵升至y>2m或落至y<0.4m"]
        A3["SFX: 指数衰减至-60dB（躯干≤420ms / 爆头≤480ms / Ace≤550ms）"]
    end
    S1 --> S2 --> S3
```

| 阶段 | 时间窗 | 视觉与手感职责 | 音效职责 |
| :--- | :--- | :--- | :--- |
| **Stage 1：打击确认帧（Impact Punch）** | `0–45ms` | 零前摇响应。目标局部 `~33ms` 闪白定格；命中点爆发紧凑高亮核心（`90–98%` 亮度）与锐利细冲击环；爆头附加 `45ms` 精准十字星芒。 | `0–30ms` 干脆瞬态（高频脆响 `2–4.5kHz` + 紧凑体腔低频 `110→50Hz`，正斜率线性起音 `≥ 2ms` 防爆音）。 |
| **Stage 2：皮肤母题演出（Iconic Skin Motif）** | `45–380ms` | 在 `corpseHideDelay`（`55–190ms`）处隐藏原目标实体，彻底清除敌方剪影；皮肤核心形态（灰烬爆开、双翼展开、锯齿电弧、棱晶爆碎、矩阵像素升腾、黑洞吸入弹爆）完成一眼可辨的标志动作。 | `15–260ms` 皮肤专属材质层（火星噼啪、圣羽气流、高压电弧、冰晶脆裂、比特滑音、真空抽吸）+ `25–360ms` 调性确认音。 |
| **Stage 3：干净退场（Clean Dissipation）** | `380–850ms` | **眼平线走廊（`y = 0.8–1.8m`）在 `350ms` 时最大不透明度必须 `≤ 10%`，`480ms` 前归零**。余韵粒子严格稀疏化，且**向上越过 `y > 2.0m`**（余烬、羽毛、矩阵块）或**急速坠落至 `y < 0.4m`**（冰晶碎屑）。常规击杀硬上限 `≤ 850ms`（5x Ace 高空王冠可延至 `1300ms`，但必须严格位于 `y > 2.0m`）。 | 干净指数衰减至 `-60dB`：躯干击杀 `≤ 420ms`，爆头 `≤ 480ms`，5x Ace 和弦 `≤ 550ms`；杜绝浑浊长混响拖尾。 |

### 1.2 爆头（Headshot）与 1x–5x 连杀递进规则

- **躯干击杀（Bodyshot）vs 精准爆头（Headshot）**
  - **躯干**：爆发中心位于胸腹（`y ≈ 1.15m`），粒子与速度 `1.0x`，音频总长 `310–430ms`。
  - **爆头**：爆发中心精准锁定头部命中点（`y ≈ 1.65m`），瞬时触发 `45ms` 锐利**十字星芒（Precision Cross-Flare）**，粒子初速与核心规模提升 `1.3x`、高亮峰值 `+20%`；音频在 `t = 0–90ms` 叠加高频晶脆/金属 `"dink"` 瞬态（高 Q 值谐振 `2.6–3.8kHz`，`+2.5dB` 瞬态强调），总长 `380–490ms`。
- **1x–5x 连杀阶梯（滚动连杀窗 `4.5s`）**
  - 借鉴 Valorant 经验证的音乐情绪梯度：**整套 1x–5x 峰值响度保持在 `±1dB` 以内**（通过音高攀升与泛音丰富度而非粗暴叠加增益实现递进）：

| 连杀阶数 | 常规/暗影/战术/冰晶/电弧音阶（E 小调） | 圣羽星穹升天专属音阶（E 大调） | 视觉递进加码（严守眼平线零遮挡） |
| :---: | :--- | :--- | :--- |
| **1x** | `E5`（`659.25 Hz`）单音干脆确认 | `E5`（`659.25 Hz`）圣洁单音 | 标准 1.0x 皮肤演出 |
| **2x** | `F#5`（`739.99 Hz`）+ 瞬态略收紧 | `F#5`（`739.99 Hz`） | 标准演出，火花/尾迹微增亮度 |
| **3x** | `G5`（`783.99 Hz`）+ 轻八度泛音 | `G5`（`783.99 Hz`）+ 空灵五度泛音 | 新增第二道延迟扩展光环（`+45ms`） |
| **4x** | `A5`（`880.00 Hz`）+ `E5` 五度张力和音 | `A5`（`880.00 Hz`）+ `E5` 张力和音 | 高空纵向演出加高 `+20%`（严格在 `y > 2.0m`） |
| **5x Ace** | `E5–G5–B5`（`659.25 / 783.99 / 987.77 Hz`）小调终结和弦 + `75Hz` 干净低频托底 | `E5–G#5–B5`（`659.25 / 830.61 / 987.77 Hz`）大调圣光和弦 + 轻低频托底 | 触发**高空王冠 / 强化升腾**（`y > 2.2m`，最长延展至 `1.3s`），眼平线保持同样通透 |

> **与现有 `audio.kill(streak)` 的兼容说明**：`scripts/test-gameplay-audio.mjs` 已严格锁定 `src/audio.js` 中 `audio.kill(streak)` 的 3 声部结构（`[659.26, 739.99, 880, 987.77, 1108.73]` Hz、增益 `≤ 0.10`、时长 `< 0.3s`）。因此皮肤终结音效由独立模块 `src/kill-fx-audio.js` 实现，**绝不篡改 `src/audio.js` 的既有契约**。

### 1.3 视线卫生红线与双光照可读性（60-30-10 法则）

1. **眼平线走廊硬指标**：`y ∈ [0.8m, 1.8m]` 严禁生成持续超过 `180ms`、半径 `> 0.55m` 的实心或高不透明度烟雾片；`t = 350ms` 不透明度 `≤ 0.10`，`t = 480ms` 必须 `= 0`。优先采用**中空光环、窄光柱（Fresnel 空心边缘）、细长速度拉伸火花、快速沉降碎片**。
2. **近距防致盲 & 远距保辨识**：贴脸击杀（`< 2.2m`）通过 `smoothstep(0.8, 2.2, distToCamera)` 平滑衰减不透明度，防止喷子/近战贴脸白屏；远距狙击（`25–45m`）适度维持高发光核心（`toneMapped: false`）确保远距离击杀同样爽脆。
3. **白昼旧港 / 霓虹夜汐双场景 60-30-10 对比法则**：纯 `AdditiveBlending` 加法光效在明亮白昼日光下会发白发虚。每套皮肤特效必须同时包含：
   - **10% 高亮核心（Core）**：`90–98%` 亮度、极低饱和度近白暖/冷芯，承担第一时间视觉锚定；
   - **30% 主题高饱和中调（Primary / Secondary）**：精确锚定武器皮肤识别色；
   - **60% 负空间 + 暗色对比锚点（Dark Anchor）**：炭黑灰烬片（`#1c1715`）、羽毛背光暗紫（`#433863`）、深冰蓝切面（`#0e3a5d`）、黑洞奇点实心黑核（`#07040f`）等，确保在明亮石材天空下依然拥有剪纸般锐利的轮廓对比。
4. **竞技画质档位开关**：内置 `full`（完整演出）/ `clean`（仅保留 `~300ms` 轻核心闪光与少量轻量火花，零立体遮挡）/ `off`（关闭世界特效），一步解决竞技玩家对特效干扰的顾虑。

---

## 2. 竞品标杆拆解（CFM 为主，Valorant / CODM / OW / Apex 为辅）

| 维度 | 《穿越火线》手游（CFM，核心标杆） | Valorant（无畏契约） | CODM（使命召唤手游） | Overwatch / Apex Legends | 对 EmberQuay 的直接设计指导 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **双层架构** | 严格区分**常规消灭反馈**（瞬时消散/爆散 + 专属消灭图标多连杀状态 + 击杀音效卡 + `性能/平衡` 模式）与**最终消灭特效**（`AK47-奉先-无双` 赛博传送门落戟化灰、`SCAR-文远-过载` 地面法阵方块消散、`王者-冰霜奇迹` 冰晶爆碎、`HeartShot` 碎钻散射）。 | 常规击杀极度克制（仅 HUD Kill Banner + 专属音效），大型 3D 场景演出（`Sovereign` 圣剑、`Reaver` 暗影之手、`Singularity` 黑洞）仅限回合最后一杀。 | 传说/神话枪**每次击杀**均触发 3D 死亡特效（如 `Krig 6 Ice Drake` 冰碎、`Type 19 Celestial Ink` 墨散、`Switchblade X9` 全息解构、`M13 Morningstar` 火星爆裂）。 | 无夸张尸体替换，全靠极致音画瞬态建立手感巅峰。 | EmberQuay 为快节奏多复活 FPS，每次击杀都需给足 CFM/CODM 式瞬时爽感，但**视野纪律必须向 Valorant 常规击杀看齐**（眼平线快速清场，大纵深高光留给 5x Ace 高空演出）。 |
| **爽感核心** | **敌人剪影瞬间化掉/炸散**，配高辨识度击杀图标弹出与清脆消灭音效，形成极强的「一枪定音」确认闭环。 | **E 小调五连杀音阶**（`E→F#→G→A→Ace E-E-G`；奇幻皮肤 `Evori Dreamwings` 用 E 大调 `E-E-G#`）制造音乐成就感。 | 击杀材质变化直观（结冰/像素化/碎裂）让皮肤身份感从第一人称枪模延伸到对手身上。 | OW 倒放啤酒瓶盖 `"psst-dink"` 证明**短促有机高频瞬态 > 轰鸣低音**；Apex 碎甲脆响频谱极干净，绝不遮盖脚步。 | 将「CFM 瞬时形态爆散 + Valorant 音阶爬升 + OW/Apex 干净瞬态频谱」三者合一。 |
| **反面教训（避坑）** | 过度花哨的「油炸特效」与超大半透明烟云在排位混战中严重遮挡视野，迫使官方新增性能/精简选项。 | 测试期 `Reaver` 召唤切枪动画因影响「何时可开火」判断被玩家抵制；Sova 大招半透明圆柱因低配 GPU 过绘被改为细轮廓线。 | 排位玩家高频吐槽部分神话击杀烟雾遮挡后排敌人、且联名淘汰语音过响，强烈呼吁关闭开关。 | 声部无限制时团战音频拥堵导致脚步丢失。 | 强制设定眼平线清场时间红线、`Full/Clean/Off` 开关、`0` 动态 `PointLight`、单杀 SFX `≤ 550ms` 且经软限幅器控峰。 |

---

## 3. 专业调研方法与工具链矩阵（AAA 工业管线 → EmberQuay 映射）

> **回答核心问题**：*“专业的游戏美术、特效与音频团队究竟使用什么工具、采用什么调研与验收方法？我们如何在 Three.js + WebAudio 中原汁原味复现这套专业严谨度？”*

### 3.1 专业游戏团队的四阶段调研与生产流水线

| 阶段 | AAA 工业标准工具链 | 专业方法论（怎么调研、怎么定标） | EmberQuay（Three.js WebGL2 + WebAudio）1:1 专业落地映射 |
| :--- | :--- | :--- | :--- |
| **① 竞品拆解与参考建立** | **PureRef / Eagle**（情绪板与色阶表）<br>**SyncSketch / Keyframe Pro / Autodesk RV / mpv**（60fps 逐帧拆解工具）<br>**Miro / Figma**（特效节拍甘特图） | 不凭主观感受说「好看/够爽」，而是将 CFM/Valorant/CODM 录屏按 **60fps（`1f = 16.6ms`）逐帧计数**：精确记录受击闪白帧数、尸体消失帧、视觉峰值半径、眼平线完全通透帧，以及 60-30-10 明度占比。 | 将逐帧规律沉淀为**声明式毫秒节拍参数**（`0–45ms / 45–380ms / 380–850ms`）与本文 6 套原型规格；并在独立实验室内置 **`1.0x / 0.35x / 0.15x` 慢放 + 暂停 + `+16.6ms` 单帧步进**，配合无头浏览器多时间点自动截图胶片条（`16/50/150/300/550/850ms`），形成自动化版 SyncSketch 审片。 |
| **② 3D 特效与着色器制作** | **Unreal Niagara / Unity VFX Graph**（GPU 粒子与丝带）<br>**Houdini**（Voronoi 破碎 / VAT 顶点动画 / 矢量场）<br>**EmberGen**（实时烟火序列帧烘焙）<br>**Blender / Maya**（轻量特化网格）<br>**Substance Designer**（程序化噪点/溶解贴图） | 严控 Draw Calls 与 Overdraw：优先轻量网格（光环、羽翼、八面体碎晶、折线丝带）+ GPU 实例化粒子；拒绝高面积半透明层层叠画；所有特效在亮/暗两种极端灰盒场景下同时验收。 | **`src/kill-fx.js` 纯程序化 WebGL2 特效引擎**：使用预分配 `InstancedMesh` 对象池、低面数程序化几何（雕刻感低多边形天使双翼、光环、八面体冰晶、矩阵体素、空心 Fresnel 光柱、奇点黑球）、`AdditiveBlending` 高亮芯 + `NormalBlending` 暗色锚点双层组合；零运行时 `new THREE.*` 分配，零外部大图依赖。 |
| **③ 音频设计与响度验收** | **REAPER**（游戏音频首选 DAW，支持子工程与 HTML LUFS 统计）/ **Nuendo**<br>**Vital / Serum / Phase Plant**（合成器）<br>**Wwise / FMOD Studio**（连杀 RTPC、随机微调、总线闪避）<br>**iZotope RX / Voxengo SPAN**（频谱分析）+ **Youlean Loudness Meter**（400ms LUFS-M / True Peak） | 分层制作（打击瞬态 + 材质纹理 + 音乐确认音）；用频谱图检查是否与枪声、脚步频段打架；用 **400ms Momentary LUFS-M 与 True Peak `≤ -1.0 dBTP`** 验收连杀不爆音、不压垮总线压缩器。 | **`src/kill-fx-audio.js` 模块化 WebAudio 三层合成器**：每套皮肤均按 `L1 瞬态 + L2 材质纹理 + L3 音阶确认音` 精确编写，经 `DynamicsCompressor(-18dB, ratio 6)` + `WaveShaper(0.68 * tanh(x/0.68))` 软限幅，暴露 `AnalyserNode` 实时波形与峰值 dBFS 仪表，并由 Node 单测校验正斜率起音、总时长 `≤ 550ms` 与增益上限。 |
| **④ 性能与竞技可读性验收** | **RenderDoc / NVIDIA Nsight / PIX**（帧捕获、Draw Call、Overdraw 热图、着色器指令数）<br>**60fps 实战盲测**（目标身后放活靶测试连续转火速度） | 任何特效上线前必须过两道硬闸：① 性能闸（低配机首杀不卡顿、不触发新着色器编译、帧时间稳态）；② 竞技闸（击杀前排敌人瞬间，能否立刻看清并瞄准其正后方 4m 处的第二名敌人）。 | **三重闭环验收**：① `scripts/test-kill-fx.mjs` 自动化校验 0 `PointLight`、`warmupMeshes` 完整、眼平线不透明度数值清场；② 实验室内置**白昼旧港 / 霓虹夜汐切换**与**背后 `z = -4.2m` 横移视线活靶**，直观看穿特效验证遮挡；③ 复用 `AGENTS.md` 允许的无头 Chromium 截图与 GPU 帧时门禁验收。 |

---

## 4. EmberQuay 引擎硬性工程红线（源自代码库技术审计）

所有击杀特效与音效设计必须严格满足以下 6 条项目级硬约束（与现有渲染、物理及音频门禁完全兼容）：

1. **严格 0 动态 `PointLight`**：`src/effects.js` 世界特效体系严禁引入动态点光源，避免触发 PBR 着色器变体重新编译与片元带宽尖峰；局部高光感统一通过 `toneMapped: false` 自发光核心与地面/空间光环表达。
2. **严禁修改共享 Bot 材质**：`src/bot-geometry.js` 的 `createBotModelKit()` 让场上所有 Bot 共享**同一份 `MeshStandardMaterial`**，直接修改其透明度或全局 uniform 会污染全图存活角色。因此击杀转化采用「`0–45ms` 局部高亮/定格 → 在 `corpseHideDelay`（`55–190ms`）调用 `onCorpseHide()` 隐藏目标 `model.root.visible = false` → 同坐标播放池化 VFX 碎片/升天/坍缩」。
3. **强制注册 `warmupMeshes` 防止首杀卡顿**：所有池化网格与材质必须在 `createKillFinisherSystem()` 的 `warmupMeshes` 数组中暴露，供 `src/render-warmup.js` 的 `warmCombatRendering()` 在开局前预编译主通道、HDR `HalfFloatType` 与 GTAO 变体，确保局内 `newPrograms === 0`。
4. **GTAO 与混合管线合规**：所有透明/自发光 VFX 网格统一设置 `transparent: true, depthWrite: false, depthTest: true, castShadow: false, receiveShadow: false`，避免污染 `high`/`ultra` 档位的 `GTAOPass` 法线深度缓冲或造成穿墙透视；核心高亮使用 `toneMapped: false`。
5. **零运行时 GC 分配**：按 `maxConcurrent = 6` 预分配全部几何体、材质与临时 `Vector3 / Matrix4 / Quaternion / Color`，`trigger()` 与 `update()` 路径中零 `new THREE.*` 分配。
6. **音频完全解耦与零削波**：独立于 `src/audio.js`（避免触碰 `scripts/test-gameplay-audio.mjs` 锁定的 `audio.kill(streak)` 及 `scripts/verify-audio-levels.mjs` 的模块白名单），全部包络必须有正斜率线性起音（`≥ 2ms`）且峰值严格 `< 0 dBFS`。

---

## 5. 6 大皮肤专属击杀特效完整策划表

### 5.1 EmberQuay 真实 9 组 `weapon × style` 映射总表

对应 `src/viewmodel-styles.js` 的 3 大武器类别（`rifle` EQ-17、`sniper` NT-90、`knife` 蝴蝶刀）× 3 大涂装体系（`tactical`、`luminous`、`shadow`），统一经 `resolveKillFinisherId(weapon, style)` 映射至 6 套运动矢量、几何形态、色域与音色完全正交的击杀原型：

| 序号 | Archetype ID | 中文 / 英文名称 | 绑定 EmberQuay 武器 × 涂装 | 核心运动矢量 | 色彩体系（Core / Primary / Secondary / Dark Anchor） | 尸体隐藏节点 | SFX 总长（躯干 / 爆头） |
| :-: | :--- | :--- | :--- | :--- | :--- | :-: | :-: |
| **1** | `ash_burst` | **灰烬粉尘爆散**<br>Ash & Ember Burst<br>*（化为粉尘爆开）* | `rifle:tactical`（EQ-17 战术近未来步枪）<br>`knife:tactical`（钛金碳纤战术刀） | 中心爆裂 → 浮力余烬盘旋升腾 | Core `#fff6d6`<br>Primary `#ff6e14` · Secondary `#ffc642`<br>Dark `#1c1715` | `155ms` | `350ms / 420ms` |
| **2** | `seraph_ascension` | **圣羽星穹升天**<br>Seraph Ascension<br>*（化为天使升天）* | `sniper:luminous`（NT-90 星穹能量狙击枪） | 笔直空心光柱 → 高空双翼对称展开 | Core `#ffffff`<br>Primary `#ffe27a` · Secondary `#4ae8ff`<br>Dark `#433863` | `165ms` | `430ms / 490ms` |
| **3** | `voltaic_arc` | **苍雷电磁击穿**<br>Voltaic Arc Shatter | `sniper:tactical`（NT-90 双轨电磁狙击枪） | 高频锯齿纵劈 → 超高速针状火花 | Core `#f2feff`<br>Primary `#10ceff` · Secondary `#d88440`<br>Dark `#0b1b3b` | `120ms` | `310ms / 380ms` |
| **4** | `cryo_shatter` | **棱晶脉冲爆碎**<br>Cryo Crystal Shatter | `rifle:luminous`（EQ-17 等离子脉冲步枪）<br>`knife:luminous`（冰蓝脉冲能量刀） | `55ms` 晶化定格 → 脆性崩碎极速坠落 | Core `#f2feff`<br>Primary `#10c8ff` · Secondary `#9970ff`<br>Dark `#0e3a5d` | `55ms` | `380ms / 450ms` |
| **5** | `cyber_derez` | **暗影矩阵解构**<br>Cyber Voxel De-Rez | `rifle:shadow`（EQ-17 暗影电磁无托枪） | 自底向上扫描切消 → 量化体素升缩 | Core `#fff6e2`<br>Primary `#ff1a34` · Secondary `#ff7034`<br>Dark `#181c26` | `165ms` | `320ms / 390ms` |
| **6** | `void_implosion` | **虚空奇点坍缩**<br>Void Singularity Implosion | `sniper:shadow`（NT-90 暗影反器材狙击枪）<br>`knife:shadow`（暗影绯红反曲刀） | `0–145ms` 向内强抽吸 → `145ms` 奇点弹爆 | Core `#ffdfb8`<br>Primary `#ff2866` · Secondary `#c238ff`<br>Dark `#07040f` | `135ms` | `420ms / 480ms` |

---

### 5.2 六大原型逐项详细规格（分镜 · 色彩 · GPU 预算 · WebAudio 合成配方）

#### 1. `ash_burst` — 灰烬粉尘爆散（Ash & Ember Burst · 余烬港招牌 / 粉尘爆开）
- **绑定皮肤**：`EQ-17 战术近未来步枪`（`rifle:tactical`）、`钛金碳纤战术刀`（`knife:tactical`）—— 完美呼应铜制散热笼、琥珀热能核心与「余烬港（EmberQuay）」世界观。
- **视觉三阶段分镜**：
  - `0–45ms`：命中点迸发白金炽热核心闪光（`#fff6d6`）与一道快速扩张的薄型热浪冲击环（`r: 0.15 → 1.35m`），目标轮廓高亮闪烁定格。
  - `45–380ms`：在 `155ms` 隐藏尸体，原地炸开 **68 枚速度拉伸火星余烬**（向四周弹射后受热气流卷曲抬升）+ **36 片翻滚炭黑灰烬薄片**（`#1c1715` 暗色对比锚点，日光下冲击力极强）+ 少量灼热剪影碎屑；仅附极淡短命热雾环（`opacity ≤ 0.24`，`260ms` 消散）。
  - `380–820ms`：眼平线在 `340ms` 前清场完毕，稀疏火星持续飘升至 `y > 2.2m` 熄灭。
- **色彩 60-30-10**：核心 `#fff6d6`（10%）· 中调 `#ff6e14` / `#ffc642`（30%）· 炭黑灰片 `#1c1715` + 负空间（60%）。
- **Three.js 渲染预算**：`≤ 4` Draw Calls（冲击环、拉伸余烬 `InstancedMesh`、炭灰片 `InstancedMesh`、爆头星芒），单杀上限 `104` 实例，**0 `PointLight`**，火星 `AdditiveBlending + toneMapped:false`，炭灰 `NormalBlending`。
- **简洁 WebAudio 合成配方（躯干 `350ms` / 爆头 `420ms`）**：
  - **L1 冲击瞬态（`0–28ms`）**：`Sine 135→52Hz` 紧实闷响（`-4dB`）+ 高通白噪脆裂（`HPF 2400Hz`，`2ms` 起音，`-6dB`）。
  - **L2 火星爆裂纹理（`15–220ms`）**：带通白噪扫频（`BP 900→3400Hz, Q=2.2`，指数衰减 `160ms`，`-8dB`）+ 4 枚随机错峰 `6ms` 微爆裂脉冲（`3.5–6kHz`）模拟余烬炸裂。
  - **L3 奖励音（`25–350ms`）**：温暖三角波 + 轻二倍泛音正弦，按 E 小调连杀阶梯定音（`5ms` 起音，`310ms` 衰减，`-7dB`）；爆头叠加 `3100Hz` 高 Q 金属叮响（`90ms`）。

#### 2. `seraph_ascension` — 圣羽星穹升天（Seraph Ascension · 化为天使升天）
- **绑定皮肤**：`NT-90 星穹能量狙击枪`（`sniper:luminous`）—— 精准呼应珠光白陶瓷、三环星穹陀螺与鎏金 `#dca854` / 星穹青 `#4ae8ff` 双翼棱镜。
- **视觉三阶段分镜**：
  - `0–45ms`：击杀点爆出纯净圣白星芒（`#ffffff`），一道**纤细中空 Fresnel 圣光柱**（`r = 0.30m`，中心完全透明仅边缘发光，确保正后方敌影 100% 穿透可见！）直冲 `3.6m` 高空。
  - `45–380ms`：在 `165ms` 隐藏尸体；**一对雕塑感低多边形天使双翼**在眼平线之上（`y = 1.75 → 2.75m`）对称优雅舒展（`scale 0.2 → 1.08 → 1.0` 弹性过冲于 `170ms`），顶部悬停旋转**鎏金天使光环**（`y = 2.45m`）；**32 片双面照明圣羽**绕螺旋气流向上升腾。
  - `380–850ms`：光柱与双翼在 `360–640ms` 干净羽化淡出，眼平线 `260ms` 即已彻底通透，高空稀疏羽毛飘升淡出至 `850ms`（5x Ace 双翼与光环在高空额外延展至 `1.3s`）。
- **色彩 60-30-10**：核心 `#ffffff`（10%）· 中调 `#ffe27a`（圣金）+ `#4ae8ff`（星穹青，30%）· 羽翼背光暗紫 `#433863` + 负空间（60%，白昼晴空下依然轮廓鲜明）。
- **Three.js 渲染预算**：`≤ 5` Draw Calls（空心光柱 ShaderMesh、对称双翼网格、金色光环、羽毛 `InstancedMesh`、闪光核心），`32–48` 羽毛实例，**0 `PointLight`**。
- **简洁 WebAudio 合成配方（躯干 `430ms` / 爆头 `490ms`）**：
  - **L1 圣光清击（`0–22ms`）**：干净高频轻钟击（`Sine 1760Hz, 18ms`）+ 柔和温润低频托底（`105→65Hz`，`-6dB`）。
  - **L2 羽翼扬风（`10–180ms`）**：柔滑带通粉红/滤白噪上扫（`BP 900→3600Hz, Q=1.4`，`35ms` 起音 / `145ms` 衰减，`-10dB`）。
  - **L3 天籁竖琴钟声（`20–430ms`）**：双微失谐正弦（`±5 cents` 合唱感，基音 + 上方纯五度 `B5` + 轻八度泛音），**5x Ace 专属 E 大调三和弦 `E5–G#5–B5`**（`8ms` 起音，`400ms` 指数衰减，`-6dB`）；爆头叠加高八度晶莹泛音叮响（`~3950Hz`）。

#### 3. `voltaic_arc` — 苍雷电磁击穿（Voltaic Arc Shatter）
- **绑定皮肤**：`NT-90 双轨电磁狙击枪`（`sniper:tactical`）—— 对应钨钢双导轨、8 组铜线圈（`#d88440`）与高压冰青电弧（`#10ceff`）。
- **视觉三阶段分镜**：
  - `0–45ms`：高能电白爆闪（`#f2feff`），目标瞬间出现 2 帧蓝白高频电击频闪。
  - `35–340ms`：在 `120ms` 隐藏尸体；**5 道程序化锯齿闪电链**（每 `33ms` 重采样抖动折点）沿目标纵轴击穿并劈落至地面，引爆一道锐利青铜电弧地环；同时喷射 **64 根超高速拉伸针状等离子火花**，极速散射、零烟雾遮挡，堪称职业竞技最清爽可读档位。
  - `340–620ms`：闪电链于 `240ms` 脆断收尾，少量高速火星飞离视区并瞬间熄灭。
- **色彩 60-30-10**：核心 `#f2feff`（10%）· 中调 `#10ceff`（电弧青）+ `#d88440`（铜线圈火星点缀，30%）· 深海藏青暗边 `#0b1b3b`（60% 对比衬托）。
- **Three.js 渲染预算**：`≤ 4` Draw Calls（动态电弧丝带、地面冲击环、拉伸电针 `InstancedMesh`、核心闪片），`64` 火花实例，**0 `PointLight`**。
- **简洁 WebAudio 合成配方（躯干 `310ms` / 爆头 `380ms`）**：
  - **L1 高压击穿瞬态（`0–30ms`）**：高速锯齿波下扫（`Sawtooth 2400→190Hz, 26ms`, `-5dB`）+ 高通火花爆裂（`HPF 4200Hz`）。
  - **L2 电弧滋啦（`20–160ms`）**：`40Hz` 调制抖动带通噪波（`BP 1800–5500Hz`, `-9dB`）。
  - **L3 确认音（`25–310ms`）**：低通滤波方波/三角波混合（`LPF 3200Hz`）紧脆收尾（`260ms`）；爆头叠加 `3600Hz` 锐利电火花高频响。

#### 4. `cryo_shatter` — 棱晶脉冲爆碎（Cryo Crystal Shatter）
- **绑定皮肤**：`EQ-17 等离子脉冲步枪`（`rifle:luminous`）、`冰蓝脉冲能量刀`（`knife:luminous`）—— 对应 7 格冰晶能量弹匣、珠光分裂护甲与冷冽冰蓝流光（`#10c8ff` / `#8efaff` / `#9970ff`）。
- **视觉三阶段分镜**：
  - `0–55ms`：**极具辨识度的「双拍顿挫」手感**！目标瞬间定格为尖锐冰棱剪影，脚下切出锐利**六边形冰霜法阵环**（`r = 0.85m`）。
  - `55–340ms`：精准在 `t = 55ms` 隐藏尸体并**脆裂爆开 48–56 枚翻滚八面体棱晶碎片**（`OctahedronGeometry(detail=0)`），表面叠加冰蓝镜面高光与 `#0e3a5d` 深冰暗面，在强重力下向外弹出并**在 `320ms` 内急速坠落至 `y < 0.4m` 以下**，彻底腾空眼平线；伴随极薄一圈冷气脉冲环（`opacity ≤ 0.20`）。
  - `340–680ms`：低空碎晶在地面弹跳微闪后迅速缩小归零。
- **色彩 60-30-10**：核心 `#f2feff`（10%）· 中调 `#10c8ff` + `#9970ff` 棱镜紫折射（30%）· 深冰暗面 `#0e3a5d`（60% 日光轮廓保障）。
- **Three.js 渲染预算**：`≤ 4` Draw Calls（六边形冰阵环、八面体碎晶 `InstancedMesh`、冷气薄环、爆头星芒），`56` 棱晶实例，**0 `PointLight`**。
- **简洁 WebAudio 合成配方（躯干 `380ms` / 爆头 `450ms`）**：
  - **L1 瞬冻卡榫（`0–45ms`）**：脆利冰裂（`HPF 3000Hz, 20ms`）+ 短促上扬晶振（`Sine 1600→2600Hz`, `-6dB`）。
  - **L2 碎晶连响（`45–250ms`）**：精准对齐视觉爆裂第 `45–55ms`，错峰触发 **6 枚高 Q 玻璃/冰晶叮响**（`2.5k / 3.1k / 3.9k / 4.7k / 5.4k / 6.3kHz`，衰减 `35–75ms`，`-8dB`），清脆解压度极高。
  - **L3 晶钟确认音（`50–380ms`）**：纯净玻璃正弦 + `2.76x` 钟琴非谐泛音按连杀音阶衰减（`310ms`）；爆头叠加 `5200Hz` 锐利冰棱闪音。

#### 5. `cyber_derez` — 暗影矩阵解构（Cyber Voxel De-Rez）
- **绑定皮肤**：`EQ-17 暗影电磁无托枪`（`rifle:shadow`）—— 呼应锻碳纤维无托机匣、暗影电磁导轨与赤红琥珀能量流（`#ff1a34` / `#ff7034` / `#181c26`）。
- **视觉三阶段分镜**：
  - `0–45ms`：赤红-暖金双色水平数字扫描环瞬间切过击杀点，脚下点亮极简**六边形线框矩阵环**（`y = 0.04m`）。
  - `45–360ms`：高亮扫描光带自下而上扫过目标身躯，`165ms` 隐藏尸体；同步沿人体包络生成 **68 枚精致 3D 矩阵立方体素**（红金高亮块与深碳黑 `#181c26` 实体块交错），呈数字阶梯状轻快上升并干脆缩放至 `0`。全程**零烟雾、零模糊**，竞技视野评分满分。
  - `360–680ms`：仅剩少量高空微体素闪烁归零，地环精准收缩熄灭。
- **色彩 60-30-10**：核心 `#fff6e2`（10%）· 中调 `#ff1a34`（暗影绯红）+ `#ff7034`（电磁橙，30%）· 锻碳黑体素 `#181c26`（60% 锐利几何对比）。
- **Three.js 渲染预算**：`≤ 3` Draw Calls（扫描光带环、地面线框六边形环、体素 `InstancedMesh`），`68` 立方体实例，**0 `PointLight`**。
- **简洁 WebAudio 合成配方（躯干 `320ms` / 爆头 `390ms`）**：
  - **L1 数字切断（`0–25ms`）**：紧凑方波下坠（`Square 980→140Hz, 22ms`, `-5dB`）+ 短促 glitch 白噪刻点。
  - **L2 三步量化微琶音（`20–140ms`）**：经 `LPF 3600Hz` 柔化的 3 阶快速方波音阶（`1.0x → 1.5x → 2.0x`，每步 `25ms`，`-9dB`），精准还原数字化解构听感。
  - **L3 FM 合成拨弦确认音（`30–320ms`）**：`2:1` 调制比 FM Pluck（调制深度 `60ms` 快收，振幅 `280ms` 干脆收敛，`-6dB`）；爆头叠加双比特高八度清脆 blip。

#### 6. `void_implosion` — 虚空奇点坍缩（Void Singularity Implosion）
- **绑定皮肤**：`NT-90 暗影反器材狙击枪`（`sniper:shadow`）、`暗影绯红反曲刀`（`knife:shadow`）—— 完美契合大马士革黑曜刃、反器材脉冲电容与绯红-虚空紫轨迹（`#ff2866` / `#c238ff` / `#07040f`）。
- **视觉三阶段分镜**：
  - `0–145ms`：**反向吸力对比美学**！目标迅速向胸口核心塌陷，同时原地凝结出一颗半径仅 `0.22m` 的**纯黑曜石奇点球（Unlit `#07040f`）**，外环绕高速旋转的绯红-紫罗兰吸积环（`r = 0.42m`），**36 道引力星光流丝**由外向内螺旋吸入；`135ms` 隐藏尸体。
  - `145–240ms`：奇点在 `t = 145ms` **骤然坍缩归零并反向弹爆**，释放一道极细的绯红-星紫引力冲击环（`r: 0.2 → 1.25m`，`260ms` 透明消散）。
  - `240–700ms`：**32 枚稀疏紫金微星火花**向外/向上轻散熄灭。纯黑奇点核在明亮白昼旧港中拥有无可匹敌的视觉抓眼力！
- **色彩 60-30-10**：暗黑主锚点 `#07040f`（吸睛黑核）· 热边 `#ffdfb8`（10%）· 中调 `#ff2866` + `#c238ff`（30%）。
- **Three.js 渲染预算**：`≤ 4` Draw Calls（纯黑奇点球、吸积环+弹爆环、吸入/弹散星流 `InstancedMesh`、核心闪片），`68` 实例，**0 `PointLight`**。
- **简洁 WebAudio 合成配方（躯干 `420ms` / 爆头 `480ms`）**：
  - **L1 反向抽吸（`0–140ms`）**：倒包络带通噪波上扫（`BP 280→2100Hz, Q=2.5`，增益爬升至 `-7dB`）+ 弯曲正弦（`220→110→320Hz`），制造强烈真空拉扯期待感。
  - **L2 奇点弹爆（`140–210ms`）**：精准锁在 `145ms` 坍缩节点，爆发紧凑真空低频拍击（`Sine 155→46Hz, 55ms`, `-3dB`）+ `3.2kHz` 脆断瞬态。
  - **L3 空灵回响确认音（`145–420ms`）**：空洞钟琴/三角波按连杀音阶收尾（`3ms` 起音，`270ms` 衰减，`-6dB`）；爆头在 `145ms` 弹爆瞬间叠入晶亮高次谐波。

---

## 6. 交互实验室验收清单与主战局最小侵入接入路径

### 6.1 独立模块与 Demo 验收清单

本次交付将通用运行时核心与交互实验室解耦，所有模块均可直接复用于正式对局：
- **核心渲染模块**：`src/kill-fx.js`（导出 `KILL_FX_ARCHETYPES`、`resolveKillFinisherId(weapon, style)`、`createKillFinisherSystem(root, opts)`，纯 Three.js 无 DOM 依赖）
- **核心音频模块**：`src/kill-fx-audio.js`（导出 `KILL_FX_AUDIO_RECIPES`、`STREAK_FREQUENCIES_MINOR`、`STREAK_FREQUENCIES_MAJOR_ACE`、`scheduleKillFinisherOnContext`、`createKillFinisherAudio`）
- **自动化逻辑与音频单测**：`scripts/test-kill-fx.mjs`（`node --test scripts/test-kill-fx.mjs`）
- **仓内 Three.js 交互实验室**：`kill-demo.html` + `src/kill-demo.js`（已接入 `vite.config.js` 的 `killDemo` 入口，复用真实 `createBotModelKit()` 靶标与 `window.__KILL_DEMO__` 句柄，严格遵守 `AGENTS.md` 零锁鼠规范）

**硬性验收门槛**：
- [ ] **映射完备**：9 组 `(rifle|sniper|knife) × (tactical|luminous|shadow)` 均精确映射至 6 套皮肤原型，异常值安全回退 `ash_burst`。
- [ ] **打击与节奏**：点击/空格开火零延迟出弹道与冲击帧，`0–45ms / 45–380ms / 380–850ms` 三段节奏在 `0.15x` 慢放与 `+16.6ms` 单帧步进下层次清晰。
- [ ] **视线卫生**：开启背后 `z = -4.2m` 横移视线活靶，在「白昼旧港」与「霓虹夜汐」双光场下，6 套特效均满足 `t = 350ms` 眼平线不透明度 `≤ 10%`、`t = 480ms` 归零，活靶持续清晰可瞄。
- [ ] **渲染合规**：场景中 `PointLight` 数量为 `0`；`warmupMeshes` 覆盖全部池化网格；`full / clean / off` 三档切换即时生效；`clear()` / `dispose()` 无残留泄漏。
- [ ] **音频合规**：6 套音效 × 躯干/爆头 × 1x–5x 连杀均满足正斜率起音、总长 `≤ 550ms`、软限幅后峰值 `< 0 dBFS`、静音零声部输出；既有 `scripts/test-gameplay-audio.mjs` 回归 100% 通过。

### 6.2 后续接入主战局（Solo & LAN）的最小侵入路线

为控制风险并保持既有战斗手感与回归门禁零破坏，建议按以下 3 个轻量步骤合入正式对局：

1. **挂载渲染池与预热（`src/effects.js`）**
   - 在 `createEffects(effectsRoot)` 内实例化 `killFinishers = createKillFinisherSystem(effectsRoot, { maxConcurrent: 6, quality })`，将其 `killFinishers.warmupMeshes` 合并进 `fx.warmupMeshes`（确保 `warmCombatRendering()` 一次性完成主通道 + HDR + GTAO 着色器预编译），并在 `fx.update(dt, cameraPos)` 中驱动更新。
2. **单机击杀钩子与尸体隐藏协同（`src/bots.js` + `src/main.js` + `src/ui.js`）**
   - 扩展 `bots.hurt()` 向 `onKill` 传递 `{ victim, killer, head, hitPoint }`；在 `main.js` 的 `onKill()` 中根据 `lastHitWeapon` 与 `ui.styles[lastHitWeapon]` 调用 `fx.spawnKillFinisher(...)`，通过 `onCorpseHide` 回调将 `victim.model.root.visible = false`（仅隐藏展示网格，不改动 `respawnIn = 2.1..2.75s` 复活逻辑，也不修改共享 Bot 材质）。
   - 在 `celebrateKill()` 中调用 `killFinisherAudio.play({ weapon, style, head, streak })`（可与现有 `audio.kill(streak)` 二选一或以极低音量叠层，确保不破坏 `audio.js` 既有单测）。
   - 在 `src/ui.js` 战斗设置中新增 `击杀特效：完整 / 简洁 / 关闭`（`full / clean / off`），存入 `localStorage`。
3. **LAN 联机最小同步（`server/match.mjs` + `src/lan-actors.js` + `src/main.js`）**
   - `server/match.mjs` 的 `{ type:'kill', killer, victim, head, weapon }` 仅需追加 `style`（当前武器涂装 ID）与 `pos`（击杀世界坐标）两个标量字段，几乎零带宽开销。
   - 客户端 `lanEvents()` 解析对应 `lan-actors.js` 远端角色实例，在相同位置播放终结特效并通过 `onCorpseHide` 提前隐藏远端倒地模型（天然兼容现有 `0.85s` 隐藏与 `2.18s` 复活机制）。
   - 如需从 Electron 桌面端弹出实验室页面，可在 `desktop/main.mjs` 的 `window.open` 白名单中按需放行 `${APP_ORIGIN}/kill-demo.html`。
