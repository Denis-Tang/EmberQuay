# Windows 桌面版

Ember Quay 的 Windows 桌面版用 [Electron](https://www.electronjs.org/) 打包：游戏页面本身不变，外面套一层桌面程序，负责单实例、自动更新、局域网开房和桌面快捷方式。

## 结构

| 文件 | 作用 |
|---|---|
| `main.mjs` | 主进程：单实例锁、`app://ember-quay/` 协议、窗口、权限、进程间接口、退出清理 |
| `preload.cjs` | 页面能调用的全部接口（`window.emberDesktop`），页面本身没有 Node 权限 |
| `lan-host.mjs` | 在程序内运行 `server/index.mjs`，供朋友用浏览器加入 |
| `updater.mjs` | 从 GitHub Releases 检查和下载更新；退出时或在菜单里点击后静默安装 |
| `smoke.mjs` | 隐藏的自检（见下文） |
| `paths.mjs` | 纯函数：路径安全、命令行参数、局域网地址规则（`scripts/test-desktop.mjs` 测试） |
| `../src/desktop-bridge.js` | 游戏页面里只在桌面版生效的部分：开房／加入对话框、更新和房间状态提示 |

几项关键设计：

- **页面来源固定为 `app://ember-quay/`。** 设置存在 `localStorage` 里，来源和数据目录（`%APPDATA%\Ember Quay`）不随版本改变，所以升级后设置还在。已用 rc.3 升级到 rc.4 实测验证。
- **单实例**：同一 Windows 用户再次打开时，第二个进程直接退出，并把已经打开的窗口调到前台。
- **局域网。** 房主从桌面版的「局域网大厅」进入自己的房间，勾选「允许朋友加入」，选网卡后点「开启邀请」。房主通过私有回环连接控制房间，朋友用 Chrome 或 Edge 打开所选网卡的 4174 端口邀请链接。关掉邀请不会中断已在房间的玩家。
- **更新**：大厅 →「版本与更新」可查看当前版本的变化，桌面安装版还可随时点「检查更新」。默认启动 15 秒后检查一次，之后每 4 小时检查一次，发现新版自动下载，确认退出后安装。关闭「自动下载，退出游戏时安装」会取消进行中的自动下载，即使已下载也不会在退出时安装。仍可检查、单次下载和主动重启安装。偏好保存在用户数据目录的 `update-settings.json`，正式版和体验服互不影响。
- **权限**：只允许鼠标锁定和全屏。页面不能导航到 `app://` 以外的地址，只允许打开军械库这一个新窗口。

## 房主渲染

桌面版在本机运行对局模拟。朋友加入时通过房间 WebSocket 协商视频。只有房主可以发起连接，答复由服务器按当前对局、真实席位转发。每位朋友只收到自己的一路 WebRTC 视频，使用局域网直连，不配置外部 STUN 或 TURN，不采集桌面、摄像头或麦克风。

房主的主窗口运行 [多视角渲染](../src/lan-cameras.js)，共用场景、碰撞和现有角色，绘制朋友视角时隐藏对应角色，补上房主角色。朋友的 [视频接收器](../src/lan-video.js) 播放独立视频，保留输入、预测、HUD、雷达和声音。成功串流时不创建 WebGL 上下文。受限于房主显卡、视频编码、网络和朋友解码速度，各路帧率会波动。

转动鼠标时，浏览器会把新朝向先发给房主，间隔至少 8 毫秒。服务器按连接确定席位和上一条输入序号。预览只影响这位朋友的相机朝向，正式输入仍按 60 Hz 处理。下一条输入生效、玩家阵亡或预览超过 100 毫秒后，相机恢复使用对局状态。

桌面版启动时通过 Chromium 的 `WebRTC-ForceSendPlayoutDelay` 请求浏览器尽快显示视频帧。房主还通过 `WebRTC-Video-Pacing` 把发送队列的目标等待时间设为 50 毫秒，减少网络恢复后积压的画面。这两项依赖 Chromium 的实现，升级 Electron 后应复测。50 毫秒只用于调节发包速度，实际操作延迟还受编码、网络和接收端影响。缩短缓冲后，网络抖动更容易表现为掉帧。

房主自己的分辨率和画质独立设置。每位朋友使用单独的[画质调节逻辑](../src/lan-video-budget.js)，初始目标是 1080p、60 FPS。浏览器每秒报告前台播放帧率和窗口能否显示超过 1080p 的 16∶9 画面，计算时包含系统缩放。房主同时测量动画帧率、编码时间、发送排队时间和 WebRTC 带宽限制。持续吃紧两个采样周期就降一档，有余量五个周期才升一档。新相机编译和上传资源时暂缓判断。

| 画面 | 每路目标帧率 | 每路视频码率上限 |
| ---: | ---: | ---: |
| 2560 × 1440 | 60 FPS | 48 Mbit/s |
| 1920 × 1080 | 60 FPS | 32 Mbit/s |
| 1600 × 900 | 60 FPS | 21 Mbit/s |
| 1280 × 720 | 60 / 45 FPS | 14 / 9 Mbit/s |
| 960 × 540 | 30 FPS | 4 Mbit/s |

视频优先使用 H.264，也支持 VP8。房主收到应答后为 Chromium 提供局域网起始码率提示，保留 WebRTC 拥塞控制。上表是目标，实际流量随画面和网络波动，还会有协议、对局数据和重传开销。房主在大厅名单查看渲染方式。朋友画面右下角显示视频元素实际收到的高度和扣除丢帧后的播放帧率。在同一台机器上用浏览器打开邀请链接会同时占用房主的渲染、编码和解码资源。

来宾可以在画面质量里选「切换到本机流畅」，也能在邀请链接后加 `&render=local` 直接用本机渲染。视频连接失败、前台一直没有首帧或播放中断时，来宾会停止该路视频，在原房间和原席位加载本地场景，保留输入序号，不自动请求锁鼠。浏览器双房间入口 `Start-LAN.cmd` 和 `npm run lan` 没有桌面渲染进程，仍使用本地绘制。

## 本地运行

```bash
npm ci
npm run desktop          # 构建 dist/ 并用 Electron 打开（开发版，不检查更新）
```

## 自检（不弹窗口、不碰鼠标）

```bash
npm run desktop:smoke    # 开发版
"%LOCALAPPDATA%\Programs\ember-quay\EmberQuay.exe" --smoke --out=D:\smoke   # 已安装的正式版
```

自检使用一次性的配置目录，所以不会和正在运行的游戏冲突。它用离屏渲染，不创建屏幕窗口，并且拒绝一切鼠标锁定请求。自检遍历[地图清单](../src/districts.js)，核对地图菜单和实际画面，检查真实显卡、邀请、换图、重连、关闭邀请、单实例与页面错误。联机部分在回环地址启动房主和三位朋友，第一位明确禁用 WebGL。自检核对首帧到达后可以进入对局、各路视频有独立内容、来宾没有创建 WebGL、持续输入生效，另两位分别验证视频失败与手动切换都能回到本机。结果写入 `smoke.json` 和截图，全部通过时退出码为 0。离屏窗口共用显卡，帧率只反映这台机器上的压力测试。真实 Wi-Fi 延迟和不同电脑需分开复测。

双人阶段让朋友持续转向 4 秒，确认房主收到当前对局的朝向预览。自检用 `requestVideoFrameCallback` 统计朋友端收到视频帧到预计显示的中位数和 P95，要求中位数低于 60 Hz 的两帧时间。该值只覆盖接收和显示环节，不包含输入、房主绘制、编码和网络传输。

带值的参数请写成 `--key=value`。实测发现，把 `http://…` 作为一个单独的参数传入时，Electron 会立即退出（退出码 -1，没有任何输出）。

### 大厅更新说明门禁

发版前在 `src/release-notes.json` 按完整版本号新增 `zh` 和 `en`。写一个短标题、1–4 条玩家能感受到的变化，最后给一句感谢或祝福。`npm run gate:notes` 校验版本、字数、双语条目数量、重复内容、常见技术词和收尾；是否准确、自然仍须对照实际改动审阅。未通过不能构建，不会在玩家进大厅时强制弹窗。

正式版取 `package.json`，本地 `npm run dist:preview` 取 `desktop/preview-builder.json` 的 `extraMetadata.version`，云端体验服取 `PREVIEW_VERSION`。Vite 将对应说明嵌入游戏，离线也能看。云端体验服发布页复用同一份中文说明。运行 `npm run test:desktop` 检查更新策略，离屏自检查验大厅入口。

### 更新流程自检

```bash
npx electron-builder --win --publish never -c.extraMetadata.version=1.1.0-rc.1 -c.directories.output=release/rc.1
npx electron-builder --win --publish never -c.extraMetadata.version=1.1.0-rc.2 -c.directories.output=release/rc.2
release\rc.1\EmberQuay-Setup-1.1.0-rc.1.exe /S
python -m http.server 47811 --bind 127.0.0.1 --directory release/rc.2      # 本地更新源
"%LOCALAPPDATA%\Programs\ember-quay\EmberQuay.exe" --smoke-update --update-feed=http://127.0.0.1:47811/
```

`--smoke-update` 会下载新版并静默安装，安装后不会自动启动程序。之后到注册表或「应用」列表核对版本号。若要验证设置能跨版本保留，升级前后各运行一次 `--smoke --smoke-user-data=<同一个目录>`，第二次的 `smoke.json` 里 `previousRunVersion` 应该等于升级前的版本。

## 打包

```bash
npm run dist:win         # → release/EmberQuay-Setup-<版本>.exe、.blockmap、latest.yml
```

- 每用户一键安装到 `%LOCALAPPDATA%\Programs\ember-quay`，不需要管理员权限。安装时创建桌面和开始菜单快捷方式「余烬港 Ember Quay」；卸载时保留存档和设置。
- 打包直接使用 `node_modules/electron/dist`（`electronDist`），不需要再联网下载 Electron。
- 图标：`npm run icon` 由 `public/icon.svg` 生成 `build/icon.png` 和 `build/icon.ico`，两者都提交到仓库，打包时不再转换图标。
- 安装包没有代码签名。第一次运行时，Windows SmartScreen 可能提示「已保护你的电脑」，点「更多信息 → 仍要运行」即可。自动更新不校验签名（`verifyUpdateCodeSignature: false`），但会校验 `latest.yml` 中的 SHA-512。

## 发布

1. 修改 `package.json` 的 `version`，在 `RELEASE_NOTES.md` 写好说明。
2. `npm run test:regression`、`npm run dist:win`，然后对安装包跑一次 `--smoke`。
   打包会按 electron-builder 的默认规则丢掉依赖包里的 `test`、`examples` 等目录，开发版自检发现不了。`scripts/test-desktop-package-graph.mjs`（已纳入回归）从局域网服务器和桌面主进程入口走一遍全部 import；落在这类目录里的文件必须在 `build.files` 里用带 `filter` 的 `from`/`to` 条目逐个保留。打包版的 `--smoke` 仍是最终证据。
3. 打标签，并把三个文件上传到同名 Release（已安装的程序从「最新正式 Release」读取 `latest.yml`）：

```bash
git tag v1.1.0 && git push origin v1.1.0
gh release create v1.1.0 release/EmberQuay-Setup-1.1.0.exe release/EmberQuay-Setup-1.1.0.exe.blockmap release/latest.yml \
  --title "Ember Quay 1.1.0" --notes-file RELEASE_NOTES.md
```

## 体验服（`preview` 通道）

体验服使用独立打包配置 [`desktop/preview-builder.json`](preview-builder.json)（版本号形如 `1.4.0-preview.1`），与正式版完全并行共存：

- **独立安装与单实例**：安装到 `%LOCALAPPDATA%\Programs\ember-quay-preview`，数据目录与单实例锁位于 `%APPDATA%\Ember Quay Preview`，桌面快捷方式为「余烬港 体验服 Ember Quay Preview」，窗口标题带有 `[体验服 <版本>]` 前缀。重复打开体验服仍会触发单实例锁并切回已有体验服窗口，不会与正式版互相覆盖或争抢锁。
- **独立自动更新**：版本含 `-preview` 标识时，`updater.mjs` 启用自定义 `preview` 通道（`allowPrerelease = true`、`channel = 'preview'`、`allowDowngrade = false`），仅跟踪 GitHub Pre-release 中带 `-preview` 标签的版本与 `preview.yml`，绝不会拉取正式版 `latest.yml`；正式版客户端也只跟踪非 Pre-release 的最新正式版，双方互不串线。
- **本地打包**：`npm run dist:preview`（输出至 `release/preview/`，包含 `EmberQuay-Preview-Setup-<版本>.exe`、`.blockmap`、`preview.yml` 与免安装 `.zip`）。
- **云端自动发版**：通过 GitHub Actions 手动工作流 `.github/workflows/preview-release.yml` 在 `windows-latest` 上校验、打包并发布 `v<版本>` Pre-release（含 `preview.yml` 与 `.blockmap`，供已安装体验服自动检查更新）。

### 体验服怎样复用 PR 检查

先合并 PR，再从 `main` 手动触发 Preview Release。云端构建安装包，同时由 `scripts/preview-map-gate.mjs` 核对 PR。只有构建和地图检查都通过后，发布任务才会下载本次构建的产物并以写权限创建预发布。

- 仅复用本仓库面向 `main` 的 `map-materials.yml` 最新一次对应检查。PR 的目标提交须已包含在分支中，避免把合并测试里额外的改动算进来。合并提交还须与 PR 分支有完全相同的文件树，才可使用分支的结果。
- 检查已通过就沿用，正在跑就等它完成。失败或取消会停止发布。没有对应检查、代码不一致或无法查询时，直接对打包提交调用 `map-materials.yml`，并行运行完整矩阵。
- 勾选 `dry_run` 是演练：任何分支都可触发，构建、打包和地图检查照常执行，但发布任务一定跳过，不会推送给玩家。改发布流程后先用它验证。
- `test:poses` 已包含跳跃测试。预构建与常规构建共用 `build:client` 执行对局模拟、Vite 和打包图片校验。单独运行这一步不能作为发布依据。常规 `npm run build`、本地打包与正式版的全图检查保持不变。
- 本地体验包通过 `npm run build -- --mode local-preview` 选择大厅说明。`build` 末尾的 `--` 将参数转发给 Vite，图片校验由 `postbuild:client` 单独执行。

这条路径仍然生成 Windows 客户端，已安装的体验服可以按分块下载差异，退出后安装。验证复用逻辑可运行 `node --test scripts/test-preview-map-gate.mjs`，不需要触发发版。

