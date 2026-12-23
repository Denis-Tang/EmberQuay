---
name: verify-ember-quay
description: 验收 Ember Quay 的联机房间和对局回归；在宿主机跑回环服务、木桶物理与射击夹具测试，在隔离 CI/VM 中复测单机手感和双端浏览器流程。
---

# Ember Quay 验收入口

先按改动选择路径。对局手感按 [木桶、准星、命中反馈与音频验收](../../../verification/gameplay-feel-acceptance.md) 运行；木桶物理已纳入 `npm run check:quick`（Node 逻辑回归，不触发全量画面渲染）。联机路径是两席位大厅 → 房主先和 Bot 开打 → 好友中途加入（保留 Bot 与计分）或重连 → 对局判定与结算。宿主机走真实服务的 HTTP 与 `/ws` 公开接口，不启动游戏 UI；浏览器路径见 [功能索引](features/browser.md)。

## 宿主机：联机服务回归

在仓库根目录用 Bash 和 Node.js 22 运行（未装依赖时先 `npm ci`）。无需构建 `dist/`、启动 `npm run lan` 或准备真实账号；每个测试从独立回环端口和新房间启动，并用 `t.after()` 自动关闭服务、清理临时目录。

```bash
(
  set -o pipefail
  mkdir -p .cache && evidence=$(mktemp -d .cache/verify-ember-quay.XXXXXX) || exit 1
  printf '证据：%s/test-lan.tap\n' "$evidence"
  npm run test:lan 2>&1 | tee "$evidence/test-lan.tap"
)
```

- **通过与证据：** 退出码为 `0`，`test-lan.tap` 的 `# fail`、`# cancelled`、`# skipped` 均为 `0`，确认 `four-player lifecycle`、真实地图布局及 HTTP `/healthz` 就绪用例均为 `ok`。改动前后各自保留独立目录的 TAP；失败时读 `not ok` 下的断言差异。
- **压测补充：** 可另跑 `node scripts/bench-lan.mjs --rooms 2 --seconds 15` 采样多房 tick、步进 P95 与事件循环。该路径不证明浏览器画面、指针锁定或跨设备局域网可达性，完整契约见 [联机验收契约](../../../verification/lan-acceptance.md)。
