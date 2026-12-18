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
| `src/arcade-map.js`、`src/arcade-market.js` | 弧光夜市的碰撞、出生与美术。两张原创广告位于 `public/arcade/`，由 Antigravity 按本图主题生成 |
| `src/ridge-map.js`、`src/ruins-map.js`、`src/garden-map.js` | 雪岭观测站、赤岩遗迹和云端温室。各自定义场景、镜头与碰撞布局 |
| `src/highland-sky.js` | 三张日景新图独立的光照、空气透视与程序云层 |
| `src/cyber-map.js`、`src/cyber-*.js` | 夜汐枢纽地图：布局、建筑、道具、霓虹、湿地倒影 |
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

**先舒缓、后美术。** `npm run gate:comfort` 使用 Node 和无窗口 Chromium 的 SwiftShader 做全图检查，不依赖独立显卡。使用已安装的 Chrome / Edge、`BROWSER_PATH` 指定的 Chromium，或用 `npx playwright-core install chromium --only-shell` 安装项目对应的无窗口浏览器。运行时不要并行测速。规则与失败定位见[视觉舒缓门禁](../verification/regression-gates.md#视觉舒缓门禁)。

换贴图、调墙贴或画新图集时运行 `npm run gate:map-art`，它先运行完整舒缓门禁，再用 Node Canvas 检查材质、图块和画质切换。`-- --maps arcade,cyber` 只缩小后半段的材质检查。新图随注册表自动纳入。具体规则见[地图材质门禁](../verification/regression-gates.md#地图材质门禁)。

主路和路口的掩体保留原占地和高度。远处靠轮廓、色带和大图案分区，近处看柜内陈列、窗框和浮雕。每处立面沿用原有墙角，玻璃陈列有不透明背板，避免把实墙看成通道。

| 地图 | 建议先看 | 路线上的区别 |
|---|---|---|
| 夜汐枢纽 | 南门双站 | 吊机、灯塔、灯笼对应 01 码头、02 换乘、03 夜市 |
| 弧光夜市 | 街角面摊和快递街口 | 八种摊位陈列。黄边标出台阶，货箱有不同的格栅和锁扣 |
| 余烬港 | 帆船瓷画 | 西岸章鱼、东岸帆船、市场鱼铺，波纹瓷砖沿墙脚延续 |
| 雪岭观测站 | 散热机组和北部设备区 | 单风扇、双风扇、气象表、采样柜和方位标牌 |
| 赤岩遗迹 | 翼日石墙 | 翼日、月相、绿洲纹、阶纹。矮台上嵌历法刻度 |
| 云端温室 | 兰花花房 | 兰花、蕨类、柑橘和棕榈使用不同的窗框和植物层次 |

用 `node scripts/compare-map-art.mjs --base 旧版源码目录` 复核。脚本使用相同采样方法检查两版，逐项比较边界、碰撞盒、出生点、原有镜头和布局版本，出现差异时退出码为 1。它还会列出站姿和蹲姿下的遮挡差异与静态网格开销。旧版目录需要能解析项目依赖。可用 `--maps arcade,cyber` 缩小复核范围。几何检查不衡量材质可读性或硬件帧率。

在改图前后各拍一次。普通模式保留每张图的四个原有视角，`--cover` 使用 `scripts/cover-views.mjs` 中的四个街边机位。前后使用相同的浏览器、分辨率和画质。采集命令会拒绝覆盖已有目录。本轮基线是 `4c599f6`，重现时只需在旧版副本里加入当前的 `scripts/capture-quality-shots.mjs` 和 `scripts/cover-views.mjs`，使用同一输出根目录。

```bash
npm run shots -- --out .cache/map-art/hd/before --quality high --size 1920x1080
npm run shots -- --cover --out .cache/map-art/hd/cover-before --quality high --size 1920x1080
# 修改场景后
npm run shots -- --out .cache/map-art/hd/after --quality high --size 1920x1080
npm run shots -- --cover --out .cache/map-art/hd/cover-after --quality high --size 1920x1080
node --test scripts/test-map-demo.mjs scripts/test-map-surfaces.mjs scripts/test-districts.mjs
npm run demo:build
```

`npm run demo:build` 读取上面四组截图，检查机位、画质和分辨率，使用 ImageMagick 转码为 WebP。可将 `.cache/map-demo/` 作为 HTTP 服务根目录，或直接打开单文件离线版 `.cache/EmberQuay-Maps.html`。用 `npm run demo:build -- --source 目录` 选择另一组截图。用 `python scripts/compare-shots.py .cache/map-art/hd/cover-before .cache/map-art/hd/cover-after --cover` 量化街景变化。大面积重绘会降低 SSIM，视线和通行性应另用 `npm run gate:ffa` 检验。

街景里点机位名或左右滑动切换视角。自动播放每轮走过六张图，再换下一组机位。前后对比支持拖动分隔线和按住空格查看原版。3D 漫游用拖动转头、WASD 或触摸摇杆移动、空格跳跃、C 蹲下、R 复位。按 M 打开小地图，可点数字前往四个街景机位。为便于观察墙角，所有机位进入漫游时都从地面站姿起步。网页支持直接定位，例如 `#cyber/gates/compare` 和 `#garden/orchids/walk`。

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
