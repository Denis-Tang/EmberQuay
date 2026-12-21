<p align="right"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

# 余烬港 · Ember Quay

**同一个 Wi-Fi，一条邀请链接，五分钟见分晓。**

《余烬港》是一款免费开源的第一人称射击游戏。**房主在 Windows 上装好游戏，局域网里的朋友点开链接就能玩。** 每局最多 4 名真人，另可设置 0–10 名 AI，人人都是对手。

**[下载 Windows 正式版 · v1.4.3](https://github.com/Denis-Tang/EmberQuay/releases/download/v1.4.3/EmberQuay-Setup-1.4.3.exe)**　·　[和朋友开一局](#和朋友开一局)　·　[六张地图](#六张地图)　·　[最新版本与更新说明](https://github.com/Denis-Tang/EmberQuay/releases/latest)

![弧光下城实机画面，高架下是供电塔，积水映着两侧的霓虹灯](docs/images/arc-undercity.webp)

## 1.4.3 有什么新变化？

步枪换上了 AK 实录，点射更干脆。连发时上一枪的余音会变轻，更容易听清附近的脚步。

### 1.4.2 主要变化

每局都带手枪，按 2 拔枪，按 Q 切回上一件武器。六张地图换了新地标，脚步远近更好分辨，厚墙也能挡住声音。联机前请和朋友一起更新。

### 1.4.1 主要变化

跑动时镜头更稳，游戏和桌面菜单支持中英文切换。大厅「版本与更新」里能看更新说明、手动检查更新，也能关闭自动下载和退出时安装。

### 1.4.0 主要变化

- **自己决定对手有多强。** 单机和联机都能选三档 AI 难度。把数量调到 0，可以独自跑图，也能和朋友单挑。
- **六张地图都有了新地标。** 在 3D 大厅里挑选角色外观，进场后还能看到新的第一人称手部动作、蝴蝶刀检视动画和随外观变化的击杀特效。
- **每局从满弹开始。** 换图或再来一局会重置弹匣和备弹，同局切枪、暂停或重连则保留余弹。连续击杀时也减少了无效的粒子绘制。

当前正式版包含 `1.4.1-preview.17` 的游戏内容。两个版本独立安装、分别更新；体验服玩家想切到正式版，请使用上方的正式版安装包。

## 和朋友开一局

**收到邀请了？** 用电脑上的 Chrome 或 Edge 打开链接，填好昵称，点击「加入对局」。你不用下载游戏。

想当房主？让大家先连上同一个局域网，用网线或 Wi-Fi 都行。

1. 在 Windows 版大厅选择「局域网联机」→「开房间」，点击「开启局域网邀请」。
2. 点击「复制链接」，发给朋友。如果电脑连着多个网络，朋友打不开链接时，点「连不上？」→「换一个局域网地址」，再发一次。
3. 选好地图、AI 数量和难度，点击「开始对局」。

不用等人到齐，有空位就能中途加入。房主可以设置房间密码，也可以直接换图，朋友不用重新打开链接。

**朋友用的是轻薄本？** 让配置更好的电脑当房主。在「房主渲染」模式下，房主电脑会为每个人单独绘制第一人称画面，再通过局域网传给各自的浏览器。这样一来，朋友的电脑就不用渲染整个 3D 场景。游戏不会共享桌面或麦克风。

## 最后一秒也能反超

每局最多 **5 分钟**，谁先拿到 **30 次击倒**，谁就提前获胜。时间到时按击倒数排名，同分时阵亡更少的人排在前面。阵亡后约 2 秒自动重生，不用坐等下一轮。

- **一个人也能玩。** 想先熟悉路线？在主菜单直接点「开始对局」，默认和 6 个 AI 较量。单机模式可以离线游玩。
- **换条路试试。** 在弧光下城，可以连跳两级抢占供电塔下的检修台，也可以穿过变电站底层，从侧巷绕到对手身后。
- **搭一套自己的外观。** 打开背包，在 3D 展示台里挑选手套、枪械和蝴蝶刀的外观。外观不改变对局数值，准星、灵敏度和键位都能自己调；[体验服](https://github.com/Denis-Tang/EmberQuay/releases)已支持中 / 英界面实时切换。

## 六张地图

| 弧光下城 · ARC UNDERCITY | 夜汐机厅 · TIDEWORKS |
| :--- | :--- |
| ![弧光下城，第一人称视角穿过积水的东巷](docs/images/undercity-lane.webp) | ![夜汐机厅，两座泵房之间是琥珀色涡轮](docs/images/tideworks.webp) |
| 从霓虹映亮的背街穿入变电站，绕到高架下。 | 从巨型涡轮下穿过，选择登上步桥或伏击桥下。 |
| **余烬港 · EMBER QUAY** | **云端温室 · SKY BLOOM** |
| ![余烬港，晾衣绳下的石板路通向钟楼广场](docs/images/ember-quay-square.jpg) | ![云端温室，玻璃穹顶下的巨型花朵和弧形廊道](docs/images/garden-vista.png) |
| 走出石拱门，眼前就是洒满阳光的钟楼广场。 | 沿着弧形花廊，绕过穹顶下盛开的巨花。 |
| **雪岭观测站 · FROST PEAK** | **赤岩遗迹 · RED MESA** |
| ![雪岭观测站，暮色中红屋与青铜星环之间的射电望远镜](docs/images/ridge-vista.png) | ![赤岩遗迹，日晷广场上的砂岩拱门和太阳纹饰](docs/images/ruins-vista.png) |
| 穿过橙色观测舱，抬头就能看见射电望远镜。 | 沿红砂岩回廊走进峡谷深处的日晷广场。 |

## 地图背后的数学模型也开源了

**为什么云端温室的草剪短了？**

早期的温室里，花台上的草能挡住玩家的视线，却挡不住子弹。我们让模型从站姿和蹲姿各看一遍，对照画面中的遮挡和游戏里的碰撞判定。最后，花台留在原地，挡住视线的绿植矮了一截。

这套工具也能帮你设计自己的地图。它能算出从一片区域走到另一片要多久，找出大家绕不开的路口，还能模拟不同人数的对局，统计玩家重生后多久会遇到对手。试着在地图里多开一条小巷，再生成一张热力图，看看原本拥挤的路口会发生什么变化。

**[阅读建模方法与地图对照](docs/FFA.md)**　·　[查看模拟源码](scripts/model-ffa.mjs)　·　[查看新地图的自动检查标准](scripts/gate-ffa.mjs)

## 玩家指南

<details>
<summary><strong>安装与电脑要求</strong></summary>

房主和单机玩家需要 Windows 10 或 11（64 位）及支持 WebGL 2 的显卡。从[官方发布页](https://github.com/Denis-Tang/EmberQuay/releases/latest)下载 `EmberQuay-Setup-版本号.exe`，双击安装，无需管理员权限。安装包暂未签名，Windows 可能显示安全提示，请先核对下载来源。

首次运行时游戏会自动选择画质。桌面版会在后台检查更新，下载完成后可在主菜单重启更新，也可以退出游戏时安装。

</details>

<details>
<summary><strong>默认键位与操作</strong></summary>

进入对局后，鼠标控制视角。按 `Esc` 打开菜单并释放鼠标。

| 操作 | 默认按键 |
| --- | --- |
| 移动、疾跑、跳跃、下蹲 | `W` `A` `S` `D`、左 `Shift`、`Space`、按住 `C` |
| 跳蹲上箱 | 站立向前跳，起跳同时或上升时按住 `C`，落稳后松开。提前蹲到底再跳没有额外抬脚高度。 |
| 开火或挥刀、瞄准 | 鼠标左键、鼠标右键 |
| 主武器、蝴蝶刀、切回上一件 | `1`、`3`、`Q`，也可用滚轮切换 |
| 换弹、检视 | `R`、`F` |
| 背包、查看战绩 | `B`、按住 `Tab` |

在「对局设置」里可以调整键位、鼠标灵敏度、准星、画质、帧率和音量；[体验服](https://github.com/Denis-Tang/EmberQuay/releases)还可在顶部栏的 `中文 / EN` 开关或设置里随时切换界面语言。设置会自动保存。

</details>

<details>
<summary><strong>连不上房间，或转动视角感觉有延迟？</strong></summary>

只在可信的局域网里分享邀请，别把房间端口开放到公网。若朋友打不开链接，请确认房主选对了网卡，Windows 防火墙允许游戏访问专用网络。访客 Wi-Fi 可能禁止设备互相连接。

房主渲染会根据网络和每台电脑的表现分别调整画质，最高支持 2560 × 1440。朋友可以在画面右下角查看实际分辨率和帧率。建议房主使用网线。

视频传输会增加操作延迟。如果朋友的电脑支持 WebGL 2，可以在「画面质量」里选「切换到本机流畅」。视频连接失败时，游戏也会尝试在原席位切回本机渲染。想重新尝试房主渲染，刷新邀请页即可。

</details>

<details>
<summary><strong>本地数据与问题反馈</strong></summary>

桌面版的数据保存在 `%APPDATA%\Ember Quay`，卸载时会保留。房主电脑上的 `friends.json` 保存朋友的昵称和战绩，`room-settings.json` 保存房间设置。

欢迎到 [Issues](https://github.com/Denis-Tang/EmberQuay/issues) 反馈问题。请勿上传这些文件或整个数据目录。如需提供日志，请从 `logs\main.log` 中摘取相关行，隐去昵称、地址和个人路径。

</details>

<details>
<summary><strong>从源码运行游戏或复现地图模型</strong></summary>

通过邀请链接加入的朋友无需安装开发工具。想自己运行源码，请先安装 [Git](https://git-scm.com/) 和 [Node.js](https://nodejs.org/) 22 或更新版本。

```bash
git clone https://github.com/Denis-Tang/EmberQuay.git
cd EmberQuay
npm ci
npm run dev
```

用 Chrome 或 Edge 打开 <http://127.0.0.1:4173/>。Windows 用户也可以在安装 Node.js 后双击 `Start-Game.cmd`。使用 `Start-LAN.cmd` 或 `npm run lan` 开房时，各台电脑自行渲染画面。

安装依赖后，在项目根目录运行 `npm run model:ffa`，打开生成目录中的 `index.html` 查看交互式热力图。运行 `npm run gate:ffa` 可检查全部正式地图。

[开发指南](docs/DEVELOPMENT.md) · [Windows 桌面版](desktop/README.md) · [版本记录](RELEASE_NOTES.md)

</details>

## 许可与致谢

原创代码、文档和美术采用 [Apache License 2.0](LICENSE)。游戏使用 [Three.js](https://threejs.org/)、[Vite](https://vite.dev/)、[ws](https://github.com/websockets/ws) 和 [Electron](https://www.electronjs.org/)，人物模型改编自 [MakeHuman](http://www.makehumancommunity.org/)（CC0 1.0）。第三方许可与署名见 [NOTICE](NOTICE)。
