# 浏览器功能索引（仅隔离 CI / 虚拟机）

遵守 [项目隔离规则](../../../../AGENTS.md)。`EMBER_ISOLATED_BROWSER=1` 只解锁脚本，不创建隔离环境；宿主机即使是 headless 也不运行。依赖已安装后，在仓库根目录用 Bash 执行。若没有脚本能自动找到的 Chrome/Edge，先将 `BROWSER_PATH` 指向隔离环境里已安装的 Chromium 可执行文件。

为本轮创建独立目录，再按需要挑选下表的命令（不必全跑）：

```bash
export EMBER_ISOLATED_BROWSER=1
mkdir -p .cache && evidence=$(mktemp -d .cache/verify-ember-quay-browser.XXXXXX) || exit 1
printf '证据目录：%s\n' "$evidence"
```

| 玩家入口 | 驱动命令 | 通过条件与证据 |
|---|---|---|
| 五图菜单 → 开局 → 移动 → 结算换图 | `npm run verify:districts -- --out "$evidence/districts"` | 五张地图都能实玩，确认单机与联机布局指纹一致，主菜单和结算可切换。保留各图菜单、对局截图和 `districts.json`。 |
| 余烬港菜单 → 开始对局 | `NODE_ENV=development npm run verify > "$evidence/single-player.log" 2>&1` | 日志中真实指针锁定、移动碰撞、交火换弹、阵亡重生、暂停与重开均 `PASS`，无浏览器错误或外部请求。`PERF` 只采样，不设帧率门槛。 |
| 双图直达链接、主菜单及结算页 → 选图 | `NODE_ENV=development npm run verify:cyber > "$evidence/maps.log" 2>&1` | 鼠标及键盘选图，当前图不重载；两次同种子 120 Hz 回放的状态/菜单轨迹相同，截图最大通道差 ≤ 1、平均差 ≤ 0.025。该命令只保留日志，不与历史截图作比较。 |
| 任一地图 → 开始对局 → `B` 背包 → 选步枪或狙击枪 | `NODE_ENV=development npm run verify:loadout -- "--out=$evidence/loadout" > "$evidence/loadout.log" 2>&1` | 两图均通过步枪按住瞄准、狙击右键开关镜、单发、换弹与独立弹药检查。证据为 `loadout/scope.json` 及同目录双图截图。 |
| 两图开始 → 步枪按住/松开开镜 → 十字与点准星、瞄到/命中/隔墙 | `npm run verify:crosshair -- --out "$evidence/crosshair"` | `feedback.json` 的双图准星检查全通过：开镜无 HUD 准星、松手首个模拟帧恢复、瞄到无遮挡活敌变红、真实命中有独立确认脉冲。该门禁不把木桶或击杀徽章算通过。 |
| 两图极清 2K：旧调度与优化调度 | `NODE_ENV=development npm run verify:2k -- --out "$evidence/2k"` 及 `NODE_ENV=development NT_DIAG="$evidence/pixel-diff" npm run verify:cyber -- --render-ab` | 使用真实 GPU 的隔离高刷新率环境。原始 `frames.json`、相同场景像素差、同机实际负载采样是三个独立门槛，见[放行标准](../../../../verification/regression-gates.md#2k-性能放行标准)。 |
| 默认外观 → 交接 → 复位 → 背包切换 | `npm run art:hands -- --out "$evidence/hands"` | 核对 10 张原帧和同帧 `poses.json`，检查接触、手部可见性及遮挡。追加 `--inspect` 复核检视和中断回位，共 14 帧。默认夜汐，另用 `--map harbor` 取旧港。 |
| 两图准星、命中、淘汰、连杀、重生和重开 | `npm run verify:feedback -- --out "$evidence/feedback"` | `feedback/feedback.json` 检查真实输入、血量、得分、命中首步和图标动画。另看[手感契约](../../../../verification/gameplay-feel-acceptance.md)。 |
| 上述反馈及港区跳桶 | `node scripts/verify-gameplay-feel.mjs --out "$evidence/feel"` | 保留港区木桶轨迹与全部反馈检查。任一项失败即退出非零，不能用反馈专项代替。 |
| 港区开局 → W 走停 → 近处 Bot 移动和开火 | `node scripts/verify-gameplay-audio.mjs --out "$evidence/audio"` | 看 `audio/audio.json` 的事件、实际位移、双声道 RMS 与通过状态；对照 `match.wav` 和定点合成 WAV。当前 Bot 脚步缺音应失败、枪声重叠需标注；不把录得波形等同用户试听通过。 |
| 双图菜单 → 实际地图加载 | `npm run verify:lan-world > "$evidence/lan-world.log" 2>&1` | 两图菜单已经渲染且未锁鼠标；浏览器与 Node 的边界、碰撞盒、出生点和布局版本一致；日志有两张图的 `PASS`。不进入对局。 |
| `/?lan=1` → 两端交火；房主单人带 Bot 开局 → 好友发现并加入 | `NODE_ENV=production npm run build > "$evidence/build.log" 2>&1 && npm run verify:lan -- --out "$evidence/lan" > "$evidence/lan.log" 2>&1` | `lan/C-report.json` 的 `exitCode` 为 `0`，五个场景均通过。`C5-drop-in` 核对大厅卡、重名后缀、同一局和原 6 个 Bot、点「进入对局」之前未锁鼠标以及计分板的身份标签。两端交火夹具至少采 30 个移动样本，远端雷达 P95 ≤ 150 ms；人工对照双端画面与帧序列确认 3D 动作和来弹。回环不代表跨设备局域网。 |

- **启动和就绪：** 不要另起常驻服务。脚本在回环随机端口启动自己的 Vite 或联机服务。单机等真实菜单/场景就绪；联机等两端进同一房间并确认好地图再开局。
- **退出和取证：** 所选命令须退出 `0`，并核对对应结果；只要有失败就保留日志和已生成的部分证据。脚本自行关闭所启动的浏览器与服务；不清除其他实例或 `dist/`。CI 归档整个证据目录。`$evidence/lan` 不可预建；不要用 `--capture` 覆盖历史目录。

跨设备、玩法专项和美术验收分别见 [联机契约](../../../../verification/lan-acceptance.md)、[玩法标准](../../../../verification/gameplay-acceptance.md) 和 [美术审查入口](../../../../docs/DEVELOPMENT.md#美术审查)。
