# EQ-17 步枪建模与点睛光效 Look-Dev Demo 审片台

本目录用于在 `枪械建模` 分支上以无侵入方式并行开发、对比和验收 **EQ-17 步枪 3 款皮肤 × 各 3 套精修 Demo（共 9 套）**，待选定最终方案后再正式合入 `src/viewmodel-weapons.js`。

## 设计冻结边界
- 保留原步枪骨架轮廓、比例、手部握姿与换弹接触点；
- 冻结原版 V3 锥形枪焰（`createConicalMuzzleFlash`）形态与节奏；
- 冻结枪管—枪焰共轴不弯折（`< 0.5°`）与开火枪焰指向屏幕中心（`< 1.0°`）；
- 取消大面积与环绕光效，将光效收敛为关键机械零件/结构的点睛焦点。

## 入口与验收命令

```bash
# 1. 运行全量 9 套 Demo + 3 套基线的自动化工艺与共轴门禁
node --test scripts/rifle-demo-studio/test-rifle-demos.mjs

# 2. 构建单文件离线交互式 3D 审片台（支持同屏 A/B 对比、360° 环视、开火/连射/换弹与白模/线框通道）
node scripts/rifle-demo-studio/build.mjs --out .cache/rifle-demo-studio.html
```
