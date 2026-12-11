# 余烬港 · Ember Quay 1.0

浏览器第一人称死斗。默认进入「夜汐枢纽」，在主菜单或结算页的「选择地图」区可切换到「余烬港」。直达链接：`/?map=cyber`、`/?map=harbor`。单机是你与 6 名 AI 各自为战；局域网房间可容纳 1–4 名真人和 6 名 AI。一局 5 分钟，或任意一人先拿到 30 次淘汰。阵亡时画面变为灰白、镜头缓缓下落，约 2 秒后重生并重置弹药和生命值。

## 在这台电脑上玩

1. 双击 **`Start-Game.cmd`**，首次启动画面可能需要几秒。
2. 若浏览器没有自动打开，用桌面版 Chrome／Edge 访问 **http://127.0.0.1:4173/**，点击「开始对局」锁定鼠标。不要直接打开 `index.html`。
3. `Esc` 暂停／释放鼠标。退出时关闭网页即可；关闭启动窗口会停止本地服务器。

首次使用，请安装 Node.js 22 LTS（22.12 或更新的 22.x），在仓库根目录运行 `npm ci`。安装完成后，游戏运行不访问外网。命令行启动等价于 `npm run dev`；`npm run build` 生成 `dist/`，`npm run preview` 在本机预览该成品。

| 操作 | 按键 |
|---|---|
| 移动、观察 | `W A S D`、鼠标 |
| 开火／挥刀 | 左键（狙击开镜与否都一样） |
| 步枪瞄准、狙击开镜／关镜 | 步枪按住右键；狙击点击右键切换 |
| 打开背包 | `B`；在背包按 `1` 装备 EQ-17 步枪、`2` 装备 NT-90 狙击枪，也可点击选择 |
| 当前主武器、蝴蝶刀 | `1`、`3` |
| 检视武器、重刺 | `F` 检视；单机持刀时右键重刺 |
| 切回上一件武器 | `Q` 或滚轮 |
| 换弹 | `R` |
| 疾跑、跳跃、下蹲 | 左 `Shift`、`Space`、按住 `C`（低顶下保持下蹲直到走出） |
| 战绩、暂停 | 按住 `Tab`、`Esc` |

在主菜单或暂停菜单的「对局设置」里可以改键位、鼠标灵敏度、十字／点准星、画质、帧率和音量，设置会保存在当前浏览器。画质默认是「自动」：第一次打开时，游戏在开始界面用约半秒实测显卡速度，再选极清、均衡或流畅中的一档。「极清」按屏幕原生分辨率渲染；「极清 2K 超采样」是旧版的极清画面，在 1080p 屏幕上也按 2560×1440 渲染，最清晰，也最耗显卡。帧率选「半帧（省电）」后，对局按显示器刷新率的一半渲染。菜单、暂停和背包界面固定在 30 FPS 左右，减少挂机时的显卡负载。步枪按住右键时只显示枪上瞄具；腰射瞄准无遮挡的活敌时，HUD 准星变红。背包打开时暂停单机对局。步枪可连续开火；狙击枪每次点击发射一发，松开右键或开枪都不会自动退镜。两枪分别记录弹匣和备弹，切换武器会中断换弹；持刀比持枪移动快 12%。

背包内也可切换手套、步枪、狙击枪和蝴蝶刀的外观；外观不改变武器数值。双击 `Start-Armory.cmd` 或运行 `npm run dev:armory` 后访问 `http://127.0.0.1:4175/armory.html`，可独立查看军械库，无需进入对局。

## 局域网同局对战

1. 房主在 Windows 双击 **`Start-LAN.cmd`**（需要 Node.js 22 和项目依赖；新机器先运行一次 `npm ci`）。如果列出多个网卡，输入和朋友相连的 Wi-Fi／有线网卡编号，不选 VPN 或虚拟网卡。启动器每次从当前工作区重新构建，不覆盖 `dist/`，只监听所选 IPv4 的 **4174** 端口。
2. 构建完成后会打开普通联机大厅。把控制台上列出的邀请链接原样发给同一局域网的朋友；他们只需浏览器，不用安装项目。保持开房窗口运行，结算后回到大厅、换图、再开一局都用同一链接，不用重新发送。若房主换网或 IP 变了，需重新开房并分享新链接。
3. 同一大厅最多可同时进行两场对局。每个房间最先加入的人是房主，可先和 6 名 AI 开打；朋友能中途加入，同局最多 4 名真人加 6 名 AI。短时断线时，用原浏览器回到同一链接重连可保留对局身份和进度。每个人都需自己点击「进入对局」锁定鼠标。个人打开菜单或背包不会暂停其他人；`Start-Game.cmd` 启动的离线单机不会出现在大厅。
4. 用 `Ctrl+C` 停服并清理本次临时构建。若朋友连不上，检查是否在同一网段、来宾 Wi-Fi 是否隔离设备，以及房主的 Windows 私有网络防火墙是否允许入站。启动器不改防火墙或路由器；不要做公网转发，只在信任的局域网分享地址。端口已占用时先关闭占用它的服务，启动器不会自动换端口。

手动指定网卡：`node scripts/start-lan.mjs --host HOST_IPV4 --port 4174`（自动构建，默认不开浏览器；Windows 可加 `--open`）。把 `HOST_IPV4` 换成房主的局域网 IPv4。如要使用已有的 `dist/`，运行 `npm run build` 后执行 `npm run lan -- --host HOST_IPV4 --port 4174`；原服务命令不带参数时仍只监听 `127.0.0.1:4173`。

Agent 的隔离命令行入口：`node scripts/start-lan.mjs --host 127.0.0.1 --port 0` 仅监听回环，由系统分配端口且不打开浏览器；`GET /healthz` 查看服务状态，`npm run test:lan` 运行规则和真实 WebSocket 回环测试。双浏览器试玩脚本和跨设备验收见 [联机验收契约](verification/lan-acceptance.md)。

## 继续修改

改动玩法或渲染前后跑 `npm run test:regression`。改渲染时，改前改后各跑一次 `npm run bench:gpu` 和 `npm run shots`。这两个命令在本机用无窗口浏览器运行，不会锁定鼠标；用法见[放行门禁](verification/regression-gates.md#宿主机-gpu-测速无窗口不锁鼠标)。画质、准星和双端实测另见[功能清单与放行门禁](verification/regression-gates.md)，不要把命令行测试当成 2K 性能或双人画面通过。

- `src/map.js` 为原港区；`src/cyber-map.js`、`src/cyber-architecture.js`、`src/cyber-props.js` 为夜汐新区布局、建筑和道具。
- `src/facades.js`、`src/props.js`、`src/world-kit.js`、`src/landscape.js`：建筑、独立道具、批处理、基础材质、天空和海湾。
- `src/main.js`：视角和操控、枪械数值、对局规则；`src/bots.js`：寻路、AI 交战和命中判定；`src/bot-model.js`：角色建模与动作。
- `src/viewmodel.js`、`src/knife-viewmodel.js`、`src/audio.js`、`src/effects.js`：第一人称枪／刀模型、合成音频和游戏内特效。
- `src/controls.js`、`src/ui.js`、`src/style.css`：按键设置、菜单、HUD、战绩和雷达。
- `server/index.mjs`、`server/match.mjs`：HTTP／WebSocket、房间和权威对局。`src/lan-client.js` 和 `src/lan-actors.js` 管理联机大厅、网络状态及远端角色表现；两种模式使用同源地图和碰撞。

`npm run verify` 使用 Chromium 实际运行游戏并验证对局流程；`npm run verify -- --1440p` 用 2560×1440 运行。浏览器验收及美术采集默认禁用，仅在与用户桌面隔离的 CI 或虚拟机中设置 `EMBER_ISOLATED_BROWSER=1` 后运行，可用 `BROWSER_PATH` 指定其 Chromium。宿主机可直接运行构建和纯逻辑测试；详见 [Agent 开发规则](AGENTS.md)。`verification/` 保留验收标准，不分发历史截图、录像或采集报告。固定步进复测：`npm run verify:cyber`；双图背包及枪械：`npm run verify:loadout`；碰撞和握姿：`npm run test:poses`。见[对局体验验收标准](verification/gameplay-acceptance.md)。

`npm run test:replay` 在 Node 用固定随机种子和 120 Hz 步进重放第一人称换装、射击、换弹和刀动作，以及港区和夜汐的联机权威判定；两次全新实例的状态与观测值必须完全一致。它不验证 GPU 像素、镜框叠层或实际音频输出。

## Agent 美术审查

[评审方案与来源](verification/cs2-art-audit.md) · [评分输入格式](verification/art-audit-input-format.md)。两图分别检查，赛博朋克题材、两枪斜向流光本身均不计分。

```bash
npm run test:art
npm run art:capture -- --out verification/my-site-a --shard site --quality high
npm run art:capture -- --out verification/my-site-b --shard site --quality high
python scripts/measure-art-readability.py verification/my-site-a verification/my-site-b --out verification/my-readability
npm run art:capture -- --out verification/my-switches --shard switch-all --map both --quality high
npm run art:score -- --out verification/my-score.json
```

每次使用新输出路径。美术采集需要 Git 检出，Python 读图工具需要 Pillow 和 NumPy。`art:score` 退出码 `2` 表示证据不足，正式分保持 `null`；实机采集成功、局部指标可复算，不等于通过 CS2 美术验收。

## 版本与许可

[1.0 发布说明](RELEASE_NOTES.md)。项目原创代码、文档及自制资产采用 [Apache License 2.0](LICENSE)。[NOTICE](NOTICE) 列出随包的第三方材料；MakeHuman 衍生素材仍是 [CC0 1.0](public/character-licenses/NOTICE.md)，Three.js 和 ws 各自仍使用 MIT 许可。
