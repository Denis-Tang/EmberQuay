# EmberQuay 开发规则

- 不控制用户桌面的鼠标或键盘，不切换其窗口，不在宿主机启动会请求 Pointer Lock 的开发验收。Chromium 的 `headless` 不算隔离；不要使用桌面自动化、操作系统输入 API 或附着到用户正在使用的浏览器。玩家自己点击开始对局时的正常鼠标锁定不受此规则影响。
- 本机用命令行构建、纯逻辑测试、静态检查和已有截图取证。浏览器验收及美术采集统一通过 `scripts/isolated-browser.mjs`，只可在与用户桌面隔离的 CI 或虚拟机中设 `EMBER_ISOLATED_BROWSER=1` 后运行。没有隔离环境时标注未验收，不绕开入口。
- 例外：GPU 测速和画质截图可以在宿主机运行，只用 `npm run bench:gpu`、`npm run shots`、`npm run verify:visual` 这三个入口（`scripts/bench-gpu.mjs`、`scripts/capture-quality-shots.mjs`、`scripts/verify-visual.mjs`）。它们只启动无窗口 Chromium，不弹出窗口、不抢焦点，页面不会收到真实鼠标或键盘输入；页面加载前会替换 `requestPointerLock`，只要有一次锁鼠请求，本次运行就判为失败。新增的宿主机浏览器脚本必须满足这三条，并直接复用这几个入口的启动方式。运行期间 GPU 会满载，不要和其他测速同时跑。
- 桌面版自检 `EmberQuay.exe --smoke --out=<目录>`（开发版用 `npm run desktop:smoke`）同样可以在宿主机运行：离屏渲染，不创建屏幕窗口，使用一次性配置目录，拒绝锁鼠，结束后不残留进程。带值的参数写成 `--key=value`。安装、升级测试和发布流程见 [desktop/README.md](desktop/README.md)。发布到 GitHub 属于对外操作，必须先得到用户确认。
- 开发操作和架构应能由 Agent 从仓库定位、修改、复现和验证：规则与配置保留在版本控制内，记录入口、参数和可观察证据，不依赖个人桌面设置或只能手动点击的外部面板。可控不等于获得用户桌面、凭据或远端发布权限。
