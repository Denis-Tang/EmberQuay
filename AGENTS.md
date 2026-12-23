# EmberQuay 开发规则

## 1. 宿主机隔离（桌面与声音）

- **不接管用户桌面**：不控键鼠、不切窗、不用 OS 输入自动化或附着用户浏览器；不在宿主机启动会请求原生 Pointer Lock 的验收（Chromium `headless` 不算隔离；玩家自己点击开局的正常锁鼠不受限）。
- **浏览器入口二选一**（由 `scripts/test-repo-guards.mjs` 强检）：
  - 宿主机无窗口检查/测速/截图：一律经 `scripts/silent-browser.mjs` 启动（无窗口、无真实输入、拦截锁鼠、CDP 验证静音）；勿并跑多个 GPU 测速。
  - 需驱动真实 UI、锁鼠或出声的验收：一律经 `scripts/isolated-browser.mjs`，**仅在隔离 CI / 虚拟机**设 `EMBER_ISOLATED_BROWSER=1` 运行；无隔离环境时标明“未验收”，不得绕过。
- **桌面自检**：可在宿主机跑 `npm run desktop:smoke` 或 `EmberQuay.exe --smoke --out=<新目录>`（离屏、临时配置目录、拒锁鼠、`desktop/smoke-audio.mjs` 建页前静音）；无法验证静音即失败，禁对未带静音门禁的旧版自检。传给 Electron 的带值参数（尤其 URL）写 `--key=value`。

## 2. 本地验证与 CPU 保护

- **不在用户电脑主动跑全量画面渲染门禁**，交给 PR CI（`.github/workflows/map-materials.yml`）。会触发全量 SwiftShader 渲染的入口：`npm run build`、`npm run test:regression`、`npm run test:art`、`npm run demo:build`、`npm run gate:local`、`npm run gate:comfort`、`npm run gate:surface`、`npm run gate:visuals`、`npm run gate:cyber-art`、`npm run gate:map-art`。
- **本机日常改用轻量入口**：`npm run check:quick`（守卫与门禁单测 + Node 回归 + FFA）、`npm run test:desktop`、`npm run gate:notes`、`npm run gate:materials`、`npm run build:client`（不跑渲染的构建；校验产物图片另跑 `node scripts/gate-map-art.mjs --dist`）。
- 需本地画面结果须先征得同意，用 `npm run gate:local -- --cpu <上限>`；单图调试用 `--shard <编号>`（不等于全量放行）。

## 3. 质量与发布红线

- **视觉舒缓优先于美术**：新增或改图须通过全图视觉舒缓与防闪烁门禁（PR CI 自动全图跑）；任一机位超限或缺测均不放行，不以美术分抵扣、不为单图放宽或删失败机位。
- **对外操作先确认**：推发布标签、建 GitHub Release 或触发非 `dry_run` 发版须先获用户确认。体验服仅从 `main` 发布；改流程先跑 `dry_run`。
- **仓库内自洽**：规则、配置与验收入口入库，不依赖个人桌面设置或纯手工外部面板；可控不等于获得用户桌面、凭据或远端发布权限。

## 4. 按需查阅

| 场景 | 文档 |
|---|---|
| 目录结构、预检与联机调试 | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| 新建/重制地图（取材与样段） | [docs/MAP-DESIGN.md](docs/MAP-DESIGN.md) |
| Ultra 扫描材质与烘焙接口 | [docs/MATERIAL-SYSTEM.md](docs/MATERIAL-SYSTEM.md) |
| 地图复拍与分支交接单 | [docs/MAP-ART-ACCEPTANCE.md](docs/MAP-ART-ACCEPTANCE.md) |
| 视觉舒缓、防闪烁与性能门禁 | [verification/regression-gates.md](verification/regression-gates.md) |
| Windows 桌面版、房主渲染与发布 | [desktop/README.md](desktop/README.md) |
