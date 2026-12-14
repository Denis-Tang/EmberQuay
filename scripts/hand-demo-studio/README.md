# Ember Quay · 手部与腕部建模调优 Look-Dev Demo 审片台

本目录用于在 `手部调优` 分支上并行开发、对比与验收 **3 套手部皮肤 × 各 3 套精修 Demo（共 9 套）+ 3 套修复前原版对照**，重点彻底解决“持枪/换弹/切刀弯腕时手腕露空、单面空筒看穿、袖口硬件轴向压扁与极端折腕”问题。选定方案 **`T3`（战术） / `L1`（光辉） / `S3`（暗影）** 现已正式合入主模型 `src/viewmodel-hands.js`（审片台内该三套直连主模型，其余方案与修复前原版继续保留用于回溯与 A/B 对比）。

## 核心改动与冻结边界
- **拓扑水密连续腕桥**：以预分配零 GC 的动态三次 Bézier 扫掠腕桥（`WristBridge`，两端封闭、0 开放边界边）无缝连接前臂袖管与手掌基底（`PALM_SECTIONS[0..2]`），任意弯折角度 0 裂口、0 背面剔除露空；
- **双壁厚卷边袖口与 1:1 无畸变硬件**：以 `buildThickCuff` 双壁封闭卷边袖口替代单面空筒，并将所有腕部硬质件（战术表、D 环扣、瓷白鳞甲、液压连杆、红铜锁扣）挂载在各向同性 1:1 腕节点上，彻底消除 `scale.y = len` 导致的轴向压扁；
- **生理腕弯上限约束**：在保持 `sleeve(0,1,0) === Wrist`（误差 `< 0.1 mm`）的前提下，将极端换弹/无托 63°–105° 折腕平滑收敛至生理舒适范围（`≤ 55°`）；
- **冻结契约**：100% 锁定 `GOLDEN_LOCAL_PIVOTS`、手指节长、左右手手性、`LeftPalmContact < 2 mm`、`boxCount === 0`、无屏幕中心准星遮挡以及现有 Mesh/三角面预算。

## 入口与验收命令

```bash
# 1. 运行仓库永久手部工艺与全姿态 360° 手腕连续性门禁（已接入 test:poses / test:art / test:regression）
node --test scripts/test-hand-craft.mjs scripts/test-hand-art.mjs scripts/test-hand-motion.mjs

# 2. 运行全量 9 套 Demo + 历史空腔基准敏感性验证门禁
node --test scripts/hand-demo-studio/test-hand-demos.mjs

# 3. 构建单文件离线交互式 3D 手部审片台（支持同屏 A/B 对比、手腕特写、换弹拖帧与品红查漏通道）
node scripts/hand-demo-studio/build.mjs --out .cache/hand-demo-studio.html

# 4. 安全无头批量渲染与纯手部隔离品红像素孔洞门禁（遵循 AGENTS.md 三原则）
#    --mode=production 验收已合入主模型的 T3/L1/S3（18 组隔离像素门禁 + 9 张出图）
#    --mode=all        验收全部 9 套 Demo + 历史对比图
node scripts/hand-demo-studio/capture-hand-demos.mjs --out .cache/hand-prod-shots --mode production
```
