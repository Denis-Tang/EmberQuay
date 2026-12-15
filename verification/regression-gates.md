# 功能清单与放行门禁

本清单是性能改动前的保留范围。**编译、固定步进、无窗口测速、隔离浏览器和实体电脑是不同层级**。不能少画 Bot、少处理输入，也不能把旧的验收红灯改成通过。新验证应使用新取证目录。

**画质取舍规则（2026-12-11 起）：** 允许为降低 GPU 消耗调整画质参数，但要同时满足四条：① 「极清 2K 超采样」（`ultra`）保留改动前的画面，用户随时能切回；② 用 `npm run shots` 拍改前、改后的截图，用 `scripts/compare-shots.py` 比较，所有机位 SSIM ≥ 0.97；③ 把差异最大的区域放大，逐张亲眼看过；④ 在提交说明和本文件里写明看得出的代价。像素级逐位相等（`--render-ab`）只适用于不应改变画面的纯调度改动。

| 必须保留 | 自动验收入口 | 不能用命令行通过代替的实测 |
|---|---|---|
| 全部注册地图、出生点、地图选择、遮挡判伤、走跑蹲、跳跃落地、碰撞、准星对准目标 | `npm run test:regression` 检查布局指纹、射击夹具、固定步进、碰撞和个人竞技门禁 | `npm run verify:cyber`、`npm run verify:lan-world`，实际选图和地图/角色可见 |
| 单机六个 Bot、伤害 / 爆头 / 淘汰、血量和弹药、重生、暂停、结算重开；移动、按键设置、音量、命中及击杀音效 | 对局逻辑、姿态重放、`scripts/test-gameplay-audio.mjs` | `npm run verify`；戴耳机另验方向与音量，合成节点不是试听 |
| 步枪腰射准星、按住开镜只保留枪上瞄具；狙击右键切换；敌人被瞄到、确认命中与隔墙互不混淆 | 准星策略与真实地图射线纳入 `npm run test:regression` | `npm run verify:crosshair -- --out "$evidence/crosshair"`：真实 HUD 可见性、颜色、遮挡及命中，不只核查设置值 |
| 步枪、狙击及蝴蝶刀：换装、独立弹药、换弹、检视、刀动作、背包；军械库外观、自定义按键和设置持久化 | `test:poses`、`test:replay`（已纳入 `test:regression`） | `npm run verify:loadout -- --out "$evidence/loadout"`，另看军械库、枪上瞄具和三款狙击镜的截图 |
| `Start-LAN.cmd` 大厅两场同时运行、每场最多 4 真人 + 6 Bot；房主先打、好友中途加入不替换 Bot、保留计时/战绩、重连与角色标记 | `test:lan`（已纳入 `test:regression`） | 构建后 `npm run verify:lan -- --out "$evidence/lan"`；另一台设备打开真实邀请地址并加入、交火 |
| 联机本地开火、刀挥、弹匣、切枪和换弹预测，服务器确认命中 | `scripts/test-lan-weapon.mjs`（纳入 `test:regression`）逐子步比较真人武器状态与弹道，验证和解、曳光和重复确认 | 构建后 `npm run verify:lan-smooth -- --out "$evidence/lan-smooth" --seconds 30`。宿主机入口检查步枪按下当帧起枪、枪口落在右下区域，并检查两端平滑度与输入确认延迟 |
| 超采样档保留原 2K 画面；极清按原生分辨率渲染，同样包含抗锯齿、贴图、阴影、环境遮蔽、镜面反射、滤镜、视模和 HUD；自动、均衡、流畅可切换；菜单和暂停时降到 30 FPS | `test:regression` 里的 `test-render-budget.mjs`：每帧遍历场景的次数、AO 和倒影目标的大小、非超采样档不超过设备像素、空闲时的渲染节奏、自动选档规则 | 宿主机 `npm run bench:gpu` + `npm run bench:compare`（真实 GPU 分段计时），`npm run shots` + `compare-shots.py`；2K 实机时序见下文 |

`npm run test:regression` 是宿主命令行门禁；退出非零不可放行。浏览器命令按 [隔离规则](../AGENTS.md) 执行，`verify:lan-smooth` 等列明的入口可在宿主机无窗口运行。其余浏览器入口在隔离 CI/VM 中运行，环境本身必须隔离。命令行和图形门禁分别记录实测结果。

公开版的验证范围见[发布说明](../RELEASE_NOTES.md)；历史原始材料不随包分发。正式 CS2 评分仍为 `blocked`。

港区平地跳桶已纳入 `npm run test:regression`，覆盖五处共十只桶的碰撞盒和起跳落稳。桶口与脚底贴合仍需在隔离环境看画面。动态击杀徽章和连杀见 `verify:feedback`，Bot 足音波形见[玩法专项](gameplay-feel-acceptance.md)。右键重刺单机与联机均可用，联机路径由 `scripts/test-lan-weapon.mjs` 覆盖。

**角色与场景更新**　参见[本轮美术验收表](art-and-feedback.md)。本轮未下调任一预设。所有画质共享新模型和材质。旧港铺石顶面使用按面积加权的连续法线，近处原有的三角分割高光减弱，石缝更深。夜汐路标的白漆有局部剥落，亮面不再整块连续。两图的标牌饰边、人物和手部也会产生有意的像素差异。超采样档保留原有分辨率和效果配置。

## 地图材质门禁

`npm run gate:map-art` 在 Node.js 22 中执行，可用 `-- --maps ridge,garden` 单独复查。向 `main` 提交 PR 时运行同一条命令。`npm run build` 在跳跃、竞技模拟和 Vite 之前检查全部地图，打包后再用 `node scripts/gate-map-art.mjs --dist` 核对本次 `public` 与 `dist` 的图片字节。正式版和体验服打包沿用这个构建入口。主回归和 `test:art` 也覆盖材质检查。

- **墙贴防闪烁**　用真实的 `wallArt` 创建透明贴花、普通海报和背光海报。开启深度测试及多边形偏移。贴花的系数和单位分别为 −2 和 −4，关闭深度写入，启用透明混合，默认透明度阈值为 0.01，绘制顺序为 1。单幅贴花允许提高阈值，须低于自身不透明度。两种海报的偏移系数均为 −1，偏移单位均为 −2，保留深度写入。墙贴采用 sRGB、边缘钳制、三线性缩小、线性放大和 mipmap，初始各向异性为 16。其他绘制贴图和登记的表面纹理初始至少 4 倍。换画质时按预设与硬件上限的较小值生效。
- **贴图可用性**　从地图实际请求的本地路径读取和解码图片。用开发依赖 `@napi-rs/canvas` 执行绘制，按实际 UV 范围读取墙面图块。引用缺图、解码失败、完全透明、近乎全黑、材质关闭显色和过滤失效都会报错。夜市允许部分摊位共用图案，仅在至少三家店的全部陈列画面都近乎相同时拦截。
- **改图空间**　素材名、分辨率、配色、装饰数量、浮雕几何和碰撞布局不设新快照。更换素材只要同步更新引用即可。原有几何回归和个人竞技门禁继续独立执行。

这些检查验证静态材质参数和绘制结果。实际运动中的闪烁、照明下的明暗、文字排版和远处辨识度还需在目标设备查看。

## 地图覆盖

地图清单来自 `src/districts.js` 的 `DISTRICT_IDS`。门禁通过 `scripts/gate-maps.mjs` 读取，**结果依赖地图内容的门禁默认覆盖全部地图**。`--maps a,b` 只用于缩小范围，未知或重复的地图 id 直接报错。新增地图时不需要逐个修改门禁。`npm run gate:ffa` 的确定性要求见[个人竞技门禁](../docs/FFA.md#确定性门禁)，全图检查已纳入生产构建和主回归。

| 类别 | 入口 | 覆盖 |
|---|---|---|
| 纯 Node 回归 | `npm run test:regression`：布局与碰撞、出生点连通、联机房间/对局/预测/端到端、Bot 移动、静态几何账目、视模回放、音频、射击夹具 | 全部地图 |
| 宿主机无窗口 | `bench:gpu`（进场帧、首枪帧、跨轮 GPU 比值 ≤1.25、对局中新增着色器为 0）、`verify:lan-smooth`（每图独立一轮，并核对服务器回报的地图与布局版本）、`bench-lan.mjs --map`、`shots`、`verify:visual` 角色摆位、`desktop:smoke` 单机加载 | 全部地图 |
| 隔离浏览器 | `verify`、`verify:cyber`、`verify:loadout`、`verify:lan`、`verify:lan-world`、`verify:districts`、`verify:2k`、`check:2k-load`、速度/死亡/音频、美术采集与评分、蹲姿采集 | 全部地图（未在隔离环境实跑前标为未验收） |
| 有意保留单图 | `art:hands`（只评第一人称手部，地图仅作背景）；`desktop:smoke` 联机段（验证桌面通信与大厅，连接一次即可）；`test-harbor-quay-barrel`（港区木桶资产专项） | 代表图 |

老两图（cyber、harbor）原有的镜头、站位、预算与阈值保持不变。其他地图的站位从各自的出生点和镜头数据推导，并在 Node 中校验能站立、不在几何体内、射线符合预期。**没有历史基线的对比项目一律报「无基线」且不计为通过**，包括 Bot 行为与旧版逐帧对比、截图和美术评分。个人竞技门禁的统一静态预算单独检查。

已知未覆盖：Bot 脚步声尚未实现（音频门禁会报 missing）；蹲姿采集只有夜汐有"仅蹲姿可进入"的点位，其余四图会报 blocked；`verify:visual` 中余烬港中景 Bot 的原有站位不合法，为保留截图基线暂未修改。

## 宿主机 GPU 测速（无窗口，不锁鼠标）

```bash
npm run bench:gpu -- --out .cache/bench-new              # 跟显示器刷新率同步：反映实际每秒负载
npm run bench:gpu -- --quality high --uncapped --out .cache/bench-new-unc   # GPU 满载、频率稳定：适合对比每帧耗时
npm run bench:compare -- <基线>/bench.json <候选>/bench.json   # 对局阶段的 GPU/CPU 每帧耗时变差超过 10% 时退出码为 1
npm run shots -- --out .cache/shots-new --quality high
python scripts/compare-shots.py <基线截图目录> <候选截图目录> --diff-out .cache/shots-diff
```

- 菜单 30 FPS 可能使显卡降频。点击后用对局渲染路径满速绘制 100 ms，再开始可操作的对局，详见[进场机制与对照数据](lan-acceptance.md)。这段静止预热在 `warm` 和 `play` 之前。后两段均驱动玩家移动、转身和开火，6 个固定随机种子的 Bot 正常交战。
- **进场 GPU 门禁**使用同步刷新、保留菜单停留时间的测试。合并 `warm` 和 `play`，把 `EXT_disjoint_timer_query_webgl2` 对同一帧的倒影、主世界（含阴影）、AO、合成、视模耗时相加。每轮 `gpuRatio` 为开始操作后前 10 帧 GPU 耗时的算术均值除以首秒之后各帧 GPU 耗时的中位数。全部地图的有效轮次等权，`bench.json` 的 `gpuRamp.mean` 必须 ≤1.25。无计时、前十帧有缺失或无有效稳态分母时输出 `n/a`，不拿后续帧补齐。全缺时只跳过这项。软件渲染器仍拒绝，进场与首枪仍各限稳态帧间隔的 2.5 倍（6.90 ms 时为 17.25 ms），整局新增着色器程序须为 0，任一门禁失败退出码为 1。
- 空闲机器上交替运行原版、候选版，各至少两轮全部共有地图。每次用新目录，例如 `npm run bench:gpu -- --maps all --runs 1 --out .cache/entry-1`。在候选版运行 `bench:compare` 可从旧版原始样本回算比值。测降频保留垂直同步，比较稳定满载时每帧成本才使用 `--uncapped`，后者至少两轮看中位数。
- 测速和截图证明的是这台机器上的 GPU 工作量和画面，不代表其他显卡，也不代表锁鼠后的真实操作手感；后两者仍按下文和隔离浏览器门禁执行。

### 跑动中快速转身

在同一设备上依次运行以下对照。替换成玩家反馈的地图、画质和分辨率。每次运行自动创建新的输出目录。Linux 上可将环境变量 `BROWSER_PATH` 设为 Chromium 的绝对路径。

```bash
node --test scripts/test-frame-hitch.mjs
npm run bench:gpu -- --maps arcade --quality high --turn-ms 80 --turn-motion still
npm run bench:gpu -- --maps arcade --quality high --turn-ms 80 --turn-motion walk
npm run bench:gpu -- --maps arcade --quality high --turn-ms 80 --turn-motion sprint
npm run bench:gpu -- --maps arcade --quality high --turn-ms 160 --turn-motion sprint
```

`--turn-ms` 表示转过 180° 的目标毫秒数，启用独立诊断，输出 `turn.json`。每轮从单机默认出生点出发，角色无敌，Bot 正常活动。前 700 ms 静止，之后按指定方式持续前进（默认疾跑），或保持原地。首轮转身前留 1.1 秒助跑。水平视角按半个余弦周期加速再减速，通过游戏的鼠标位移累积逻辑完成 8 次转身，每次转完保持朝向 1 秒。每两次同向转身后换边。脚本不会发送鼠标事件，不能检测 Windows 输入队列或鼠标驱动延迟。常规进场和首枪门禁仍需单独运行。

查看 `results[地图][轮次].turns` 和同级的 `raw`，先核对实际画质、分辨率、相机位置和朝向。判断时分开看三件事。

- **路线是否有效**。每次转身前速度需达到对应正常速度的 90%。直行对照段需有实际位移，速度至少为正常速度的 80%。若 `motionOk` 为假，检查碰撞、助跑和疾跑状态。过慢的转身在狭窄地图上可能撞墙。软件渲染结果不用于 GPU 验收。
- **是否有长帧**。`hold` 是朝向稳定的对照段，`turn` 是转身段，`after` 是转完后的 200 ms。按发起绘制的帧归属下一次 rAF 的间隔，查看 P95、P99、最大值和 `slowest` 的逻辑、渲染提交、GPU 分段、阴影更新、绘制调用和三角形数。GPU 查询缺失时对应耗时为 null。相对卡顿计数 `hitches` 使用对照段中位数的 2.5 倍，按各段样本量比较。对照段少于 60 个间隔、路线无效或出现新着色器程序时退出非零。长帧计数用于排查，不自动判定病因。
- **是否有反向位移**。`turns.perTurn` 按次列出转动期间的最低水平速度、沿视线方向的最低速度以及累计倒退距离 `backwardCm`。距离取每一帧实际水平位移在该帧朝向上的反向分量。转完后另计倒退距离 `afterBackwardCm` 和带符号的横移量 `afterSideCm`。这些量不等于丢帧，也不代表镜头角度反转。

## 2K 性能放行标准

- 同一台机器、同一供电/显卡、显示刷新率 **≥144Hz**、同一浏览器及版本；确保 WebGL 使用真实 GPU。参考版和候选版用相同 `2560×1440` 绘制缓冲、极清档、视角、路线、敌人数量及特效；两张图分别取样。不要用 SwiftShader、固定步进渲染时间或只在菜单里测得的 FPS 替代实际对局。
- **帧率门槛：** 预热后至少记录 12 秒移动和交火，平均 **≥120 FPS**、帧间隔 P95 **≤8.33 ms**；至少重复三次，保留原始观测及坏结果。检查持续交火、转身看到湿路、人物动态遮挡，而不只看最轻机位。
- **负载门槛（整轮优化的目标，不是每次改动的门禁）：** 另在相同的**实际提交帧率**下对照 CPU、GPU 活跃时间/秒；候选两项都必须 ≤ 参考的一半，不能把帧率下降当成负载下降。CPU 用浏览器相关进程树活跃时间，GPU 用系统/厂商采样的 GPU 引擎活跃时间，并记录驱动、采样工具、功耗/时钟模式、热状态。帧均渲染次数或 GPU 单帧计时可用来定位，不能替代这条。
- **质量门槛：** 在同姿态、同画质下核对两图的近/远高频细节、反射、环境遮蔽、闪光和阴影、开镜与 HUD；保留 `verify:loadout` 的镜框/武器信号及 `verify:lan` 真实双端证据。更快但少画内容不通过。
在已有新证据父目录 `$evidence` 的真实 GPU 隔离环境运行：

```bash
NODE_ENV=development npm run verify:2k -- --out "$evidence/2k"
NODE_ENV=development NT_DIAG="$evidence/pixel-diff" npm run verify:cyber -- --render-ab
npm run check:2k-load -- "$evidence/load-from-os-trace.json"
```

- `verify:2k` 的 `frames.json` 保留两图、两条渲染路径和每条路径三次的 rAF 间隔、实际动作和采样窗 UTC 起止。六段必须都证明实际移动、转向、开火，并全程存活且锁鼠；不计空闲或阵亡时凑出的帧。候选未达线则退出非零。`--render-ab` 固定种子和机位做两图像素对比，沿用全图最大通道差 ≤1、平均 ≤0.025 的阈值；必须能识别同一实际硬件 GPU。相同版本内的参考路径只退回本轮的渲染调度，保留相同功能，不充当更早版本的历史基线。
- **另采等帧率负载。** 在同一个隔离桌面把两版的显示刷新率限在共同可达的档位（如 60 Hz），保持分辨率、画质和输入路线不变，重新运行 `verify:2k` 写到另一个新目录；这个低刷新率运行不参与 120 FPS 放行，出现只因帧率门槛而非零退出属于预期，动作窗口验证失败的样本不可用。先启动 OS 采样，再跑游戏；分别用实际呈现事件算 `fps`，不要用设置里的刷新率或 rAF 代替。若实际呈现帧率无法匹配，保留失败样本，不填估值。
- **对齐 OS 记录。** 按两版各自有效动作窗的时间边界截取同机 CPU 调度、GPU 引擎及呈现记录（Windows 可用 WPR/WPA），只归集测试浏览器进程树。把 CPU 线程运行时间、所用物理 GPU 的引擎活跃时间分别求和（同一引擎重叠区间不重复计），各除以实际窗口秒数。归档原始 trace、采样器版本和导出区间，保存 `load-from-os-trace.json`：`setup` 包含 `machine/gpu/driver/browser/sampler`（字符串）、`preset: "high"`、`viewport: [2560,1440]` 和共同 `targetFps`；`maps.harbor` 和 `maps.cyber` 各至少三对 `{reference, candidate}`，每端填写 `{seconds, fps, cpuMsPerSecond, gpuMsPerSecond}`。`check:2k-load` 只校验这些实测输入，不采集系统负载。
- `check:2k-load` 只检查手填的 JSON，无法证明数字来自真实 trace；归档时必须附上原始 trace，复核时从 trace 重新算一遍。
- 历史截图附带的 FPS 不当作本轮数据。当前宿主不允许运行会锁鼠标的浏览器验收，**2K 像素、实机时序和半负载三项均待测**。
