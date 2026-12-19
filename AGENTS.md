# EmberQuay 开发规则

- 新建或重制地图时参考 [地图环境设计：从取材到第一人称样段](docs/MAP-DESIGN.md)，其中包含调研来源、取材方法、样段与复拍交接模板。扫描材质按 [公共材质接口](docs/MATERIAL-SYSTEM.md) 接入；交接使用 [地图美术验收单](docs/MAP-ART-ACCEPTANCE.md)。

- 宿主机自动验收必须隔离声音，不能依赖系统音量。浏览器统一用 `scripts/silent-browser.mjs`，桌面自检须在创建页面前启用 `desktop/smoke-audio.mjs`。无法验证静音即失败；未带门禁的旧版不得在宿主机运行自检。真实出声测试只在隔离环境运行。

- 视觉舒缓优先于美术效果。新增或修改地图须通过全图视觉舒缓门禁（`npm run gate:comfort` 的同一判定，PR 检查在 GitHub 上自动全图执行），任一机位超限或缺测均不放行；不以美术分数抵扣、不为单图放宽。规则与排查见 [视觉舒缓门禁](verification/regression-gates.md#视觉舒缓门禁)。
- 不在用户电脑上主动运行全量画面渲染门禁（`gate:local`、`gate:comfort`、`gate:map-art`、`test:regression` 等会占满 CPU），交给 PR 检查。用户要求本地结果时用 `npm run gate:local -- --cpu <上限>`，调单张图用 `--shard`，见 [提交 PR 前的预检](docs/DEVELOPMENT.md#提交-pr-前的预检)。

- 不控制用户桌面的鼠标或键盘，不切换其窗口，不在宿主机启动会请求 Pointer Lock 的开发验收。Chromium 的 `headless` 不算隔离；不要使用桌面自动化、操作系统输入 API 或附着到用户正在使用的浏览器。玩家自己点击开始对局时的正常鼠标锁定不受此规则影响。
- 本机用命令行构建、纯逻辑测试、静态检查和已有截图取证。浏览器验收及美术采集统一通过 `scripts/isolated-browser.mjs`，只可在与用户桌面隔离的 CI 或虚拟机中设 `EMBER_ISOLATED_BROWSER=1` 后运行。没有隔离环境时标注未验收，不绕开入口。
- 例外：GPU 测速、画质截图和联机平滑度可以在宿主机通过 `npm run bench:gpu`、`npm run shots`、`npm run verify:visual`、`npm run verify:lan-smooth` 运行。它们只启动无窗口 Chromium，不弹出窗口、不抢焦点，页面不会收到真实鼠标或键盘输入；页面加载前会替换 `requestPointerLock`，只要有一次锁鼠请求，本次运行就判为失败。新增的宿主机浏览器脚本必须满足这三条，并直接复用这几个入口的启动方式。运行期间不要同时跑其他 GPU 测速。
- 桌面版自检 `EmberQuay.exe --smoke --out=<目录>`（开发版用 `npm run desktop:smoke`）同样可以在宿主机运行：离屏渲染，不创建屏幕窗口，使用一次性配置目录，拒绝锁鼠，结束后不残留进程。带值的参数写成 `--key=value`。安装、升级测试和发布流程见 [desktop/README.md](desktop/README.md)。发布到 GitHub 属于对外操作，必须先得到用户确认。
- 开发操作和架构应能由 Agent 从仓库定位、修改、复现和验证：规则与配置保留在版本控制内，记录入口、参数和可观察证据，不依赖个人桌面设置或只能手动点击的外部面板。可控不等于获得用户桌面、凭据或远端发布权限。
