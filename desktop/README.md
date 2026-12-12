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
- **局域网**：开房时，程序在所选网卡的 4174 端口运行和浏览器版相同的服务。朋友只需要浏览器。桌面版加入房间时，页面停留在 `app://`，直接连接房主的 `ws://地址:4174/ws`。服务端只额外放行 `app://ember-quay` 这一个来源，普通网页无法伪造这个来源。
- **更新**：启动 15 秒后检查一次，之后每 4 小时检查一次，有新版本就在后台下载。下载完成后，在主菜单或结算页提示；退出游戏时自动安装，也可以点「立即重启更新」。开房期间不安装。安装前会先把设置写入磁盘。
- **权限**：只允许鼠标锁定和全屏。页面不能导航到 `app://` 以外的地址，只允许打开军械库这一个新窗口。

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

自检使用一次性的配置目录，所以不会和正在运行的游戏冲突。它用离屏渲染，不创建屏幕窗口，并且拒绝一切鼠标锁定请求。自检遍历[地图清单](../src/districts.js)，核对五张地图的菜单选中项和实际画面，并检查联机大厅的地图名称及预选状态。其余检查覆盖真实显卡、局域网对话框、固定页面来源、局域网 `ws://` 连接、在程序内开房并连接大厅、`/healthz`、单实例锁、零次锁鼠、零页面错误。结果写入 `smoke.json` 和截图，全部通过时退出码为 0。

带值的参数请写成 `--key=value`。实测发现，把 `http://…` 作为一个单独的参数传入时，Electron 会立即退出（退出码 -1，没有任何输出）。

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
