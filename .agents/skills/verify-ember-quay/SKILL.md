---
name: verify-ember-quay
description: 验收 Ember Quay 的联机房间和对局回归；在宿主机跑回环服务、木桶物理与射击夹具测试，在隔离 CI/VM 中复测单机手感和双端浏览器流程。
---

# Ember Quay 验收入口

先按改动选择路径。对局手感按 [木桶、准星、命中反馈与音频验收](../../../verification/gameplay-feel-acceptance.md) 运行。木桶物理已纳入 `npm run test:regression`，浏览器画面单独验收。联机路径是打开两席位大厅 → 房主先和 Bot 开打 → 好友中途加入（保留 Bot 和计分）或重连 → 对局判定与结算。宿主机走真实服务的 HTTP 与 `/ws` 公开接口，不启动游戏 UI；浏览器路径见 [功能索引](features/browser.md)。

## 宿主机：联机服务回归

在仓库根目录用 Git Bash 和 Node.js 22 运行。依赖未安装时先 `npm ci`。无需构建 `dist/`、启动 `npm run lan` 或准备真实账号；每个测试从新房间开始。

```bash
(
  set -o pipefail
  mkdir -p .cache && evidence=$(mktemp -d .cache/verify-ember-quay.XXXXXX) || exit 1
  printf '证据：%s/test-lan.tap\n' "$evidence"
  npm run test:lan 2>&1 | tee "$evidence/test-lan.tap"
)
```

- **启动和就绪：** `scripts/test-lan-room.mjs` 调用正式服务的 `startLanServer()`，等待它在 `127.0.0.1:0` 完成监听后使用系统分配的端口。HTTP 用例验证 `GET /healthz` 返回 `{ "ok": true }`、`HEAD /healthz` 返回 `200`，以及 `/?lan=1&map=harbor` 能取到测试 HTML。HTML、JS 都是临时夹具，不是生产构建。
- **驱动和判定：** 独立 WebSocket 客户端发送入房、选图、地图版本确认、开局、操作及退房消息。房间测试检查两场隔离、四名真人容量、房主权限、地图版本校验、中途入场和断线恢复；对局测试使用真实地图布局与固定站位，检查两端进入同一局、旧港隔墙不扣血、夜汐无遮挡淘汰只记一次、重生恢复满血以及结算后可回大厅。短时钟和站位只准备场景，不直接设置伤害、比分或重生结果。
- **通过与证据：** 命令退出 `0`，`test-lan.tap` 的 `# fail`、`# cancelled`、`# skipped` 均为 `0`；确认日志中 `four-player lifecycle`、`real Harbor and Cyber layouts` 和 HTTP 就绪用例均为 `ok`。每次生成新目录，改动前后保留各自的 TAP；失败时读 `not ok` 下的断言差异。
- **清理：** 测试用 `t.after()` 关闭本次创建的 HTTP/WS 服务并删除临时静态目录。HTTP 用例还断言关闭后访问原端口得到 `ECONNREFUSED`。正常退出无需另跑清理命令；需中断时只在运行该命令的终端按 `Ctrl+C`。保留 TAP，不停止已有服务。

可另外运行 `node scripts/bench-lan.mjs --rooms 2 --seconds 15`，通过回环 WebSocket 在两张地图同时驱动每局 4 真人席和 6 Bot，记录各局 tick、每步 P95 和事件循环采样。该路径不证明浏览器游戏画面、指针锁定或另一台设备可加入局域网。完整要求见 [联机验收契约](../../../verification/lan-acceptance.md)。
