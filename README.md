# 余烬港 · Ember Quay

**《余烬港》是一款免费的第一人称射击游戏，可以单人对战 6 个 AI，也能和朋友在局域网里同场对战。** 1.3.0 提供六张地图，默认进入弧光夜市。各版本的变化见[发布说明](RELEASE_NOTES.md)。

[![最新版本](https://img.shields.io/github/v/release/Denis-Tang/EmberQuay?label=%E4%B8%8B%E8%BD%BD)](https://github.com/Denis-Tang/EmberQuay/releases/latest)
[![许可](https://img.shields.io/github/license/Denis-Tang/EmberQuay?label=%E8%AE%B8%E5%8F%AF)](LICENSE)

![弧光夜市的中央电台、霓虹商铺和货台](docs/images/arc-market.png)

## 游戏内容

- **六张地图。** 弧光夜市的中央电台、夜汐枢纽的霓虹街巷、余烬港的石板街、雪岭观测站的射电望远镜、赤岩遗迹的日晷广场、云端温室的花穹与空中花园。可以在主菜单、结算页或联机大厅选图。
- **打开就能玩。** 单人模式下，你和 6 个 AI 对手各自为战。每局 5 分钟，谁先拿到 30 次击倒谁就赢。阵亡约 2 秒后自动重生。
- **和朋友局域网对战。** 一人开房，其他人用浏览器打开邀请链接即可加入，不用安装。每个房间最多 4 名玩家加 6 个 AI，可以中途加入，掉线后也能重连回原来的对局。
- **三件武器。** 突击步枪、狙击枪（三款瞄具）和蝴蝶刀。背包里可以给手套、枪和刀换外观；外观只改变样子，不影响数值。
- **本地运行。** 建筑、道具和特效由程序搭建，人物基于开源的 MakeHuman 模型。弧光夜市的原创广告随游戏提供。单机游玩无需联网。联机时房主保存朋友的本地档案和战绩，桌面版另会访问 GitHub 检查更新。

| | |
|---|---|
| ![余烬港：持枪穿过拱门](docs/images/ember-quay-arch.jpg) | ![余烬港：钟楼广场](docs/images/ember-quay-square.jpg) |
| ![夜汐枢纽：霓虹主街](docs/images/night-tide-street.jpg) | ![夜汐枢纽：持枪视角](docs/images/night-tide-alley.jpg) |

## 下载安装（Windows）

1. 打开 [最新版本页面](https://github.com/Denis-Tang/EmberQuay/releases/latest)，下载 `EmberQuay-Setup-版本号.exe`。
2. 双击运行，几秒钟就能装好，不需要管理员权限。桌面和开始菜单会出现「余烬港 Ember Quay」。
3. 有新版本时，游戏会在后台下载，并在主菜单提示；退出游戏时自动完成更新。

> 安装包没有数字签名。如果 Windows 提示「Windows 已保护你的电脑」，点「更多信息」→「仍要运行」。

**电脑要求：** Windows 10 或 11（64 位），以及一块支持 WebGL 2 的显卡（近几年的独立显卡或核显基本都支持）。画质默认「自动」：首次启动时游戏会测一下显卡速度，再自动选择合适的档位。

## 在浏览器里玩（任何系统）

需要先安装 [Node.js](https://nodejs.org/) 22 或更新版本。

```bash
git clone https://github.com/Denis-Tang/EmberQuay.git
cd EmberQuay
npm ci
npm run dev
```

然后用 Chrome 或 Edge 打开 <http://127.0.0.1:4173/>。Windows 用户也可以直接双击 `Start-Game.cmd`。

## 怎么玩

点击「开始对局」后鼠标会被锁定在游戏里，按 `Esc` 暂停并释放鼠标。

| 操作 | 按键 |
|---|---|
| 移动、转视角 | `W` `A` `S` `D`、鼠标 |
| 开火 / 挥刀 | 鼠标左键 |
| 瞄准（步枪按住，狙击枪点击开关镜） | 鼠标右键 |
| 主武器 / 蝴蝶刀 / 上一件武器 | `1` / `3` / `Q` 或滚轮 |
| 换弹、检视武器 | `R`、`F` |
| 疾跑、跳跃、下蹲 | 左 `Shift`、`Space`、按住 `C` |
| 背包（换主武器和外观） | `B` |
| 查看战绩 | 按住 `Tab` |

键位、鼠标灵敏度、准星样式、画质、帧率和音量都可以在主菜单的「对局设置」里调整，设置会自动保存。

狙击枪开镜射击后立即退镜，拉栓 0.94 秒后默认自动回镜。拉栓时点右键可取消这一次回镜。要一直手动开镜，可在「对局设置」里关闭「狙击枪开枪后自动回镜」。换弹、切枪或阵亡都会取消回镜。

## 和朋友一起玩

所有人需要连在**同一个局域网**（同一个 Wi-Fi 或路由器）。

1. 房主在这版 Windows 游戏里打开「局域网大厅」，勾选「允许朋友加入」，选择和朋友在同一网络的网卡，点「开启邀请」。
2. 把邀请链接发给朋友。朋友用电脑上的 Chrome 或 Edge 打开，输入昵称加入。房主选图并开始后，每个人点击「进入对局」。
3. 桌面版房主负责模拟对局，也会为每个朋友单独绘制第一人称画面。朋友看到「房主渲染」时只需解码视频、绘制界面、处理输入与声音，不需要本机运行 3D 渲染。房主在名单里可以看到每人的渲染方式。

朋友画面右下角的 **1080p · 60 FPS** 表示实际收到的清晰度和播放帧率。每路视频从 1080p、60 FPS 起步。朋友的浏览器窗口可显示更高分辨率时，运行稳定几秒后最高可升至 2560 × 1440。房主负载、网络和朋友电脑的播放速度会影响各路画质，条件改善后会自动恢复。可以把浏览器窗口最大化再看右下角。

视频走局域网 WebRTC，使用游戏相机，不会共享桌面或麦克风。建议房主使用网线。串流会增加操作延迟。需要本机画面时，在画面质量里选「切换到本机流畅」。如果视频连接失败，游戏也会在原席位尝试切回本机流畅档，加载完成后再次点击「进入对局」。本机渲染需要 WebGL 2。刷新邀请页可重新尝试房主渲染。

> 第一次开房时，Windows 可能会询问是否允许「Ember Quay」访问网络，请勾选「专用网络」。`Start-LAN.cmd` 和 `npm run lan` 保留双房间浏览器玩法，各台电脑自行绘制画面。

## 常见问题

**朋友连不上房间？** 确认大家在同一个网络里。酒店、商场或「访客 Wi-Fi」经常会禁止设备互相访问。再确认房主电脑的 Windows 防火墙允许 Ember Quay 在专用网络上通信。不要把房间暴露到公网，只在你信任的网络里分享链接。

**画面卡顿或电脑发热？** 在「对局设置」里把画质换成「均衡」或「流畅」，或把帧率改成「半帧（省电）」。

**设置和日志存在哪里？** 桌面版的数据在 `%APPDATA%\Ember Quay`，卸载时会保留。房主的 `friends.json` 保存朋友的昵称和战绩，`room-settings.json` 保存房间设置。反馈问题时请勿上传这两个文件或整个数据目录。需要提供日志时，请从 `logs\main.log` 中摘取相关行，并隐去昵称、地址和个人路径。

## 参与开发

代码结构、测试、性能测量和桌面版打包，见 [开发指南](docs/DEVELOPMENT.md)。改动前后请运行 `npm run test:regression`。欢迎在 [Issues](https://github.com/Denis-Tang/EmberQuay/issues) 反馈问题。

技术栈：[three.js](https://threejs.org/)（WebGL 渲染）、[Vite](https://vite.dev/)（构建）、[ws](https://github.com/websockets/ws)（局域网服务）、[Electron](https://www.electronjs.org/)（Windows 桌面版）。

## 许可与致谢

项目原创的代码、文档和美术采用 [Apache License 2.0](LICENSE)。第三方材料见 [NOTICE](NOTICE)：three.js 和 ws 使用 MIT 许可，人物模型改编自 [MakeHuman](http://www.makehumancommunity.org/)（CC0 1.0）。各版本的更新内容见 [发布说明](RELEASE_NOTES.md)。
