# 开发指南

这份文档写给想修改 Ember Quay 代码的人。只想玩游戏，请看 [README](../README.md)。

## 环境

- Node.js 22 或更新版本（`package.json` 的 `engines` 字段写的是 `>=22`）
- 桌面版 Chrome 或 Edge（用于在浏览器里运行游戏，以及跑无窗口测速）
- 可选：Python 3 + Pillow + NumPy，用于截图对比和美术审查脚本

```bash
npm ci            # 安装依赖（只需一次）
npm run dev       # 在 http://127.0.0.1:4173/ 运行游戏，改代码后刷新即可
npm run build     # 生成 dist/
npm run preview   # 在本机预览 dist/
```

不要直接双击打开 `index.html`：游戏需要通过本地服务器加载。

## 代码结构

| 位置 | 内容 |
|---|---|
| `src/main.js` | 入口：渲染循环、视角与操控、枪械数值、对局规则 |
| `src/match-scene.js` | 创建地图、碰撞、光照、反射、角色状态与后处理。卸载时先摘下复用的特效和角色模型，再释放地图资源 |
| `src/cover-art.js` | 按掩体原有的四个面定位装饰。每张图的同类画面共用图集，服务器只构建碰撞布局 |
| `map-demo/` | 六图街景、同机位对比和无锁鼠漫游。漫游通过 `createMapScene` 加载真实地图和光照，用 `stepPlayer` 处理移动 |
| `src/render-budget.js` | 画质档位、渲染分辨率、空闲降帧、自动选档（纯函数，可在 Node 中测试） |
| `src/map.js` | 余烬港地图 |
| `src/districts.js` | 浏览器、服务端与桌面自检共用的地图注册表，按需加载场景 |
| `src/arcade-map.js`、`src/arcade-undercity.js`、`src/cyber-transit.js` | 弧光下城的穿堂、检修台、供电塔、高架、灯下细雨和列车 |
| `src/ridge-map.js`、`src/ruins-map.js`、`src/garden-map.js` | 雪岭观测站、赤岩遗迹和云端温室。各自定义场景、镜头与碰撞布局 |
| `src/highland-sky.js` | 三张日景新图独立的光照、空气透视与程序云层 |
| `src/cyber-map.js`、`src/cyber-turbine.js` | 夜汐机厅的步桥、双向叶轮、泵房和回水管 |
| `src/cyber-architecture.js`、`src/cyber-pavement.js`、`src/cyber-sky.js` | 两图共享的碰撞体与结构外壳、混凝土浇筑纹、光束、湿地与环境光 |
| `src/world-kit.js`、`src/facades.js`、`src/props.js`、`src/landscape.js` | 程序建模工具、建筑立面、道具、天空与海湾 |
| `src/bots.js`、`src/bot-model.js`、`src/characters/` | AI 寻路与交战、角色模型与动作 |
| `src/viewmodel*.js`、`src/knife-viewmodel.js`、`src/scope-designs.js` | 第一人称枪、刀与瞄具 |
| `src/audio.js`、`src/footsteps.js`、`src/action-audio.js`、`public/audio/` | 移动接触、空间声、枪械、动作、界面和混音。见[素材重建、声效排查与听辨标准](../verification/gameplay-feel-acceptance.md#音频设计与验收) |
| `src/effects.js`、`src/weapon-fx.js` | 游戏内特效 |
| `src/controls.js`、`src/ui.js`、`src/style.css` | 设置、键位、菜单、HUD、战绩与雷达 |
| `src/lan-client.js`、`src/lan-actors.js` | 联机大厅、网络状态、远端玩家 |
| `src/lan-cameras.js`、`src/lan-video.js`、`src/lan-video-budget.js` | 房主多视角、局域网 WebRTC 协商、来宾解码与本机回退、逐路[画质调节](../desktop/README.md#房主渲染) |
| `server/` | 局域网服务：HTTP/WebSocket、房间、服务器权威的对局逻辑 |
| `desktop/` | Windows 桌面程序（Electron）：单实例、自动更新、内置开房 |
| `scripts/` | 测试、测速、截图、验收脚本 |
| `verification/` | 验收标准与放行门禁 |

单机和联机使用同一套地图与碰撞数据。联机时，伤害、比分和重生由服务器判定。

运行 `npm run model:ffa` 离线生成[个人竞技地图模型](FFA.md)的中文报告和逐局数据。只检查空间与移动时用 `node scripts/ffa-space.mjs`。灰盒仅用于分析，不出现在游戏选图列表中。

浏览器可通过 `?map=arcade`、`?map=cyber`、`?map=harbor`、`?map=ridge`、`?map=ruins`、`?map=garden` 直达。前五张地图的选单、出生点与连通性取证见[地图验收记录](../verification/art-and-feedback.md#新增地图)。

新图在 `src/districts.js` 注册后自动纳入 [个人竞技门禁](FFA.md#确定性门禁)。开发时可用 `npm run gate:ffa -- --maps arcade` 单独检查。`npm run build`、`npm run dist:win` 和 `npm run test:regression` 都要求全部注册地图通过。开发预览与离屏自检仍可单独运行。GPU 时序需要单独在目标机器测量。

## 测试

### 提交 PR 前的预检

- 核心较少的云端开发机和本地日常开发都可运行 `npm run check:quick`。它运行门禁单测和 `node scripts/test-regression.mjs` 的全部阶段（含 FFA），无需启动浏览器。手部和 Bot 回归需要完整 Git 历史。
- **画面渲染门禁默认交给 GitHub 的 PR 检查**（约 7 分钟，不占本机）。Agent 不在用户电脑上主动运行会触发全量 SwiftShader 渲染的脚本（`build`、`test:regression`、`test:art`、`demo:build`、`gate:local`、`gate:comfort`、`gate:surface`、`gate:visuals`、`gate:cyber-art`、`gate:map-art`）；仅需本地构建请用 `npm run build:client`。需要本地画面结果时先征得用户同意。
- 需要本地画面结果时用 `npm run gate:local`。它沿用 PR 的分片计划和 `verify-shards` 判定，调用静音、无窗口、禁止锁鼠的 `shots`。常用参数：
  - `--cpu <1–100>`：CPU 上限，默认 `50`。Windows 上由作业对象（Job Object）硬性限制整组进程的 CPU 总量，并把优先级锁定为“低于正常”；Chromium 会自行提高 GPU 进程优先级、重设亲和性，所以不靠继承的优先级或亲和性。非 Windows 只降低 Node 进程优先级。
  - `--shard s4` 或 `--shard s4,s8`：只跑指定分片（编号见 `node scripts/gate-shards.mjs`），用同样的规则只判定这些地图，输出“Partial render check PASS”，**不等于全量放行**。
  - `--jobs N`：并发数，默认按上限每 8 个逻辑处理器 1 个。
- 实测（i9-13900HX，32 线程，按当时 11 片基准估算；实际分片数由 `gate-shards.mjs` 动态规划）：单个分片不限速时约占整机 38%、80–90 秒；`--cpu 25` 时两个分片合计稳定在 24–26%，结果与不限速逐项相同。全量约需 180 核·分钟以上，`--cpu 50` 约 11+ 分钟，`--cpu 25` 约 22+ 分钟，通常不如直接看 PR 检查。
- 每次新建 `.cache/gate-local-<时间戳>/`，按分片保存证据，输出各片和总耗时。某片失败会马上报出编号，停止派发，等在跑的分片结束后失败退出。中途按 Ctrl+C 或进程被结束时，作业对象会关掉留下的浏览器。

本地结果仅用于提前发现问题，**放行一律以 GitHub 上的 PR 检查为准**。本机不会注册为 CI 运行机，本地证据不会上传或用于发布复用。体验服从 `main` 发布，无法复用 PR 检查时由 GitHub 执行同一套完整工作流。

### 主回归

```bash
npm run test:regression   # 主回归：碰撞、射击判定、联机规则、固定步进重放、渲染预算等
npm run verify:audio-levels -- --out .cache/audio-review  # 新目录，静音渲染 96 秒全套试听、基础对照、七组盲听题并检查混音
```

视觉舒缓先行，失败立即停止；通过后其余回归跑完再汇总。任何一项失败，退出码都不为 0。改动玩法或渲染前后都要跑。

单机在开始页或结算页选图后进入新图开始页。暂停时可返回当前图开始页。应用复用渲染器、输入、音频、界面和模型，每张图完成预热后才恢复 `data-ember-ready="1"`。联机仍沿用原房间流程。

`npm run verify:map-switch` 在宿主机无窗口运行，拦截外部请求和锁鼠，不发送真实输入。按 `GATE_MAPS` 连跑两轮，检查页面、监听、渲染循环和设置保持不变，对局中新增程序为 0，同图几何体和纹理计数完全相同，强制 GC 后第二轮 JS 堆增长不超过 2 MiB。最后从结算页换图再开一局。

### 渲染改动：测速与截图对比

这两个工具在本机用无窗口浏览器运行，不弹窗口，不锁定鼠标：

```bash
npm run bench:gpu -- --out .cache/bench-before        # 改动前
npm run bench:gpu -- --out .cache/bench-after         # 改动后
npm run bench:compare -- .cache/bench-before/bench.json .cache/bench-after/bench.json

npm run shots -- --out .cache/shots-before --quality high
npm run shots -- --out .cache/shots-after --quality high
python scripts/compare-shots.py .cache/shots-before .cache/shots-after --diff-out .cache/shots-diff
```

### 地图美术与漫游演示

#### 两张赛博地图的设计依据

先用游戏内眼高判断路线和角色，再看美术。在固定画质下留取改动前后的入口、近景、侧巷和持枪图。缩小画面看轮廓和光影分组，转成灰度看人物，原尺寸复核材质、接缝、管线和掩体。上线前的硬指标见[赛博地图门禁](../verification/regression-gates.md#赛博地图的美术与角色辨识门禁)。玩家能否一眼认路、愿不愿再回来，留给试玩评审。

| 参考资料 | 采用的方法 | 在游戏中的取舍 |
|---|---|---|
| [CGWORLD 采访 CDPR 开发团队](https://cgworld.jp/article/202306-cyberpunk2077.html) 和 [《赛博朋克 2077》夜之城图集](https://www.cyberpunk.net/us/en/cyberpunk-2077) | 按街区用途确定材料、线条形状和细节分布。对照屋顶近景、城市剪影和广告层级 | 下城用高架、垂直供电母线、成片的高层机房组织城市尺度。机厅用承重肋、嵌入式涡轮与水管划分空间 |
| [TRIGGER 的美术设定分类](https://www.st-trigger.co.jp/news/2080/)、[官方视觉图](https://www.cyberpunk.net/en/edgerunners) 与 [Netflix 分集画面](https://www.netflix.com/title/81054853) | 角色、场景和道具分别定色，用大色块、锐利切面和小面积高亮建立焦点 | 下城冷色高楼分层，玫红电缆串起跨街设备。小灯集中成组，低处给人物留出整面背景 |
| [Roger Deakins 谈《银翼杀手 2049》的采光与建筑](https://britishcinematographer.co.uk/roger-deakins-cbe-bsc-asc-blade-runner-2049/) | 先设计混凝土体块和开口，再让环境光、暖光和空气透视交代尺度 | 机厅用深窗、轮缘漏光与湿地反光标方向。雾主要拉开远景，避免在枪线上遮人 |
| [Riot 的地图制作流程](https://playvalorant.com/en-us/news/dev/the-art-of-valorant-map-environments/) 与 [角色着色和可读性](https://technology.riotgames.com/news/valorant-shaders-and-gameplay-clarity) | 先确保转角和人物背板可读，复杂细节尽量高于玩家 | 视点前的高光和碎边有限额，掩体按真实轮廓碰撞。用实机角色与空景配对测量 |

设计侧重按《2077》街区逻辑、《边缘行者》图形节奏、《2049》光与尺度排列。下城取 **50 / 30 / 20**，供电设施在头顶连成一座城市。机厅取 **20 / 5 / 75**，只用巨型机械和厚重结构塑造主体。取消两图的广告贴片、灯箱和商业摊位。比重用于取舍美术方案。

制作时可在 PureRef 按空间、光线、材质和人物整理参考，Blender 按米制预演剖面、曲面和透视，Substance 处理需要独立烘焙的材质。本项目直接在 Three.js 的 `worldKit` 和本地图集中制作，复用材质批处理和碰撞体。用 `shots` 的同机位实拍、`gate:ffa` 的射线和通路采样、`gate:cyber-art` 的像素检查复核，无需额外美术软件或联网取素材。

#### 采集与验收

**先舒缓、后美术。** `npm run gate:comfort` 使用 Node 和无窗口 Chromium 的 SwiftShader 做全图检查，不依赖独立显卡。使用已安装的 Chrome / Edge、`BROWSER_PATH` 指定的 Chromium，或用 `npx playwright-core install chromium --only-shell` 安装项目对应的无窗口浏览器。运行时不要并行测速。规则与失败定位见[视觉舒缓门禁](../verification/regression-gates.md#视觉舒缓门禁)。

换贴图、调墙贴或画新图集时运行 `npm run gate:map-art`，它先运行[转向纹理稳定性门禁](../verification/regression-gates.md#转向纹理稳定性门禁)（`npm run gate:surface`）、全图舒缓和赛博双图美术门禁，再用 Node Canvas 检查材质、图块和画质切换。`-- --maps arcade,cyber` 只缩小后半段的材质检查。新图随注册表自动纳入。具体规则见[地图材质门禁](../verification/regression-gates.md#地图材质门禁)。

下城与机厅调整了掩体和通路，其他地图的掩体保留原占地和高度。两张赛博图用建筑轮廓、设备和光色辨向。近看检查混凝土接缝、管箍、背光和通道净空。可站立的检修台与只能蹲下穿过的管廊都用实战碰撞复核。

| 地图 | 建议先看 | 路线上的区别 |
|---|---|---|
| 夜汐机厅 | 涡轮大厅 | 穿过机组下方可走桥底，也可以从两翼连续起跳上桥 |
| 弧光下城 | 高压母线 | 以供电塔为中心走两侧穿堂，跳上检修台观察侧路 |
| 余烬港 | 帆船瓷画 | 西岸章鱼、东岸帆船、市场鱼铺，波纹瓷砖沿墙脚延续 |
| 雪岭观测站 | 散热机组和北部设备区 | 单风扇、双风扇、气象表、采样柜和方位标牌 |
| 赤岩遗迹 | 翼日石墙 | 翼日、月相、绿洲纹、阶纹。矮台上嵌历法刻度 |
| 云端温室 | 兰花花房 | 兰花、蕨类、柑橘和棕榈使用不同的窗框和植物层次 |

用 `node scripts/compare-map-art.mjs --base 旧版源码目录` 复核。脚本使用相同采样方法检查两版，逐项比较边界、碰撞盒、出生点、原有镜头和布局版本，出现差异时退出码为 1。它还会列出站姿和蹲姿下的遮挡差异与静态网格开销。旧版目录需要能解析项目依赖。可用 `--maps arcade,cyber` 缩小复核范围。几何检查不衡量材质可读性或硬件帧率。

在改图前后各拍一次。普通模式保留每张图的四个原有视角，`--cover` 使用 `scripts/cover-views.mjs` 中的四个街边机位。前后使用相同的浏览器、分辨率和画质。采集命令会拒绝覆盖已有目录。双图演示在 `.cache/cyber-v2` 下保留了前一版和重制版的 1600×900 实机图。

```bash
npm run shots -- --out .cache/map-art/hd/before --quality high --size 1920x1080
npm run shots -- --cover --out .cache/map-art/hd/cover-before --quality high --size 1920x1080
# 修改场景后
npm run shots -- --out .cache/map-art/hd/after --quality high --size 1920x1080
npm run shots -- --cover --out .cache/map-art/hd/cover-after --quality high --size 1920x1080
node --test scripts/test-map-demo.mjs scripts/test-map-surfaces.mjs scripts/test-districts.mjs
npm run demo:build
```

`npm run demo:build` 读取上面四组截图，检查机位、画质和分辨率，使用项目已有的 `@napi-rs/canvas` 转码为 WebP。可将 `.cache/map-demo/` 作为 HTTP 服务根目录，或直接打开单文件离线版 `.cache/EmberQuay-Maps.html`。用 `npm run demo:build -- --source 目录` 选择另一组截图。本轮双图可运行 `npm run demo:build -- --source .cache/cyber-v2 --maps arcade,cyber`。不传 `--maps` 仍打包全图。用 `python scripts/compare-shots.py .cache/map-art/hd/cover-before .cache/map-art/hd/cover-after --cover` 量化街景变化。大面积重绘会降低 SSIM，视线和通行性应另用 `npm run gate:ffa` 检验。

离线包生成后，用 `npm run verify:visual -- --mode tour --maps arcade,cyber --out .cache/tour-review` 从离线文件抓取街景、对比和 3D 漫游截图。使用新的输出目录，复用静音、无窗口、禁止锁鼠的截图入口。检查页面是否加载到所选地图和模式、图片是否解码、漫游是否回退。该检查不操作键鼠。

街景里点机位名或左右滑动切换视角。自动播放每轮走过所选地图，再换下一组机位。前后对比支持拖动分隔线和按住空格查看原版。3D 漫游用拖动转头、WASD 或触摸摇杆移动、空格跳跃、C 蹲下、R 复位。按 M 打开小地图，可点数字前往四个街景机位。为便于观察墙角，所有机位进入漫游时都从地面站姿起步。网页支持直接定位，例如 `#cyber/gates/compare` 和 `#garden/orchids/walk`。

### 其他无窗口检查

美术和动作改动另有一组无窗口截图（军械库握持与重刺、狙击弹道、人物比例、击杀徽章），结果写在 `report.json`：

```bash
npm run verify:visual -- --out .cache/visual-check
npm run verify:lan-smooth -- --out .cache/lan-smooth --seconds 30  # 先 npm run build
```

联机平滑度检查默认测 8 秒，按 `--seconds` 指定的时长循环运行。报告包含本地相机和远端角色的逐帧位移、本地预测修正，以及 A 在每次房间步进前的输入队列深度、溢出和合并次数。截图在采样结束后生成。

测速会分段记录每帧 GPU 时间（倒影、主画面、AO、合成、第一人称模型）。比较两个版本的每帧耗时时加上 `--uncapped`，让显卡满载、频率稳定。完整规则见 [放行门禁](../verification/regression-gates.md)。

### 浏览器端验收

`npm run verify`、`verify:cyber`、`verify:loadout`、`verify:lan` 等脚本会真实操作游戏，包括锁定鼠标。所以它们只能在与日常桌面隔离的 CI 或虚拟机里运行，需要先设置 `EMBER_ISOLATED_BROWSER=1`。详见 [AGENTS.md](../AGENTS.md) 和 [功能索引](../.agents/skills/verify-ember-quay/features/browser.md)。

## 局域网服务

```bash
node scripts/start-lan.mjs --host 192.168.1.23 --port 4174   # 构建并在指定网卡开房
node scripts/start-lan.mjs --host 127.0.0.1 --port 0         # 只监听本机，端口由系统分配（适合自动化）
npm run test:lan                                             # 联机规则与真实 WebSocket 回环测试
```

这些命令启动双房间服务，朋友在本地绘制 3D。要让房主承担渲染，请从[桌面版](../desktop/README.md)开启邀请。服务提供 `GET /healthz` 健康检查。跨设备验收要求见 [联机验收契约](../verification/lan-acceptance.md)。

## 桌面程序

见 [desktop/README.md](../desktop/README.md)：本地运行、打包、冒烟测试和发布流程。

## 美术审查

[角色、手部、地图与打击感验收](../verification/art-and-feedback.md) · [评审方案](../verification/cs2-art-audit.md) · [评分输入格式](../verification/art-audit-input-format.md)

```bash
npm run test:art
npm run art:capture -- --out verification/my-site-a --shard site --quality high
npm run art:score -- --out verification/my-score.json
```

手部交互可独立运行 `node --test scripts/test-hand-motion.mjs`。如需对照两次修改的动作，使用 `npm run art:compare-hands -- --base <旧版源码目录> --out <新文件.html>` 构建离线双视口回放。隔离环境实景取证见[手部动作与接触](../verification/art-and-feedback.md#第二轮手部动作与接触)。

运行 `npm run art:knife` 可生成单文件的[蝴蝶刀动作审阅页](../verification/knife-animation.md)，支持慢放、逐帧、环视和外观切换。

每次使用新的输出目录。`art:score` 退出码为 `2`，表示证据不足。
