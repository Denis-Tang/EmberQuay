# 雪岭观测站 · 风蚀雪与暖色山居

集成基线 `art/frost-eclipse` 的 `4842ea5`。打开 `/map-art.html?map=ridge`，1–7 看射电阵列、红顶山居、连廊、子午环、北墙缆车和两处工作站；8 是换班角，9–12 为近景。M 到检修门，P 到雪面。高处木板和微距碎石是取材镜头，不表示玩家能站在那里。

![左原版，右 Ultra 扫描；从上往下为山居、木材、露岩、检修门、雪地](images/ridge-materials.webp)

- 雪地不是普通 `pave`。保留原始 2048² 彩绘图及灯光、车辙、路线、鞋印，按平面宽深投射扫描微表面，仅 Ultra 注入。屋顶、冰挂和堆雪不强套地面纹理。金属沿用原有 `ridgePlan` 窗灯与融雪氧化处理。碎石只用于地面的小块露岩，远山保留原着色。
- 来源为 [Poly Haven CC0](https://polyhaven.com/license)，逐项作者和链接见 `NOTICE`。按[公共接口](MATERIAL-SYSTEM.md)准备 `snow_02` 的 2K diff、nor_gl 和 1K ao、rough；`rough_wood`、`dark_rock_02`、`blue_metal_plate` 均取 1K。执行 `python scripts/prepare-ridge-snow.py .cache/ridge-input` 截取无脚印的半米雪面，镜像平铺并翻转法线分量，避免重复的假脚印。再运行 `python scripts/pack-map-materials.py ridge .cache/ridge-input docs/ridge-materials.json`。
- 8 张 1K WebP 共 3,231,364 字节。按 RGBA8 含 mip 估算约 42.7 MiB，非 GPU 实测。`npm run shots -- --lab --maps ridge --size 1280x800 --out .cache/ridge-review` 复拍，取 8–12 站同机位两版 (240,206) 起的 640×288 区域。游戏 Ultra 实测 8 请求，切回 high 恢复；其他三档独立启动各 0 请求。37 个碰撞体、16 个出生点，布局签名 `eq-layout-v1-e9d28590d281fd6d`。全量渲染门禁交 PR CI。
