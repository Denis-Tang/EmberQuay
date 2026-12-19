# 余烬港 · 盐风与彩色街巷

地图基线 `art/quay-homecoming` 的 `69c4f66`。从 `/map-art.html?map=harbor` 进入，默认第 7 站西墙花铺；1–6 站从眼高看渔具街、太阳门、鲸门、广场、柑橘合作社和红帆。8–11 为材质近景，P 俯看石板。游戏仅 Ultra 启用，实验室为同机位对照主动加载。

![同机位左原版、右扫描；依次为花铺、酒馆灰泥、教堂木门、教堂砌石和广场铺地](images/harbor-materials.webp)

## 设计与来源

保留岛镇的彩墙、铺地原有的多边形接缝和门板分格。盐蚀重在露出底色，不把整条巷子涂灰。用磨蚀岩面而非有砖缝的贴图叠到广场。花盆、柑橘与部分门板共用 wood 批次，压低剥漆对比和凹凸，避免小物件抢眼。

- 小酒馆 `plaster`：[风化蓝灰泥](https://polyhaven.com/a/blue_plaster_weathered)，取相对色差，不覆盖原壁色。
- 教堂 `wood`：[剥漆木料](https://polyhaven.com/a/weathered_peeling_timber)，沿门板纵向铺设。
- 墙脚与砌石 `stone`：[大理石岩面](https://polyhaven.com/a/marble_rock_02)，保留浅色矿脉与暗裂纹。
- 广场 `pave`：[磨蚀天然石](https://polyhaven.com/a/worn_rock_natural_01)，保留脚下的浅色石面。

四套均来自 [Poly Haven CC0](https://polyhaven.com/license)，作者见 `NOTICE`。按[公共打包说明](MATERIAL-SYSTEM.md)准备原始 JPG，木材 1K，其余 2K，AO 与粗糙度统一 1K。运行 `python scripts/pack-map-materials.py harbor .cache/port-src docs/harbor-materials.json`。八张 WebP 共 9,021,470 字节，含 mip 的 RGBA8 显存估计约 139 MiB，不是 GPU 实测。

## 复拍与检查

`npm run shots -- --lab --maps harbor --size 1280x800 --out .cache/harbor-review`。对照图取 7–11 站原版和半写实各图相同的 (240,206) 起点、640×288 区域，排除 UI。四个防闪烁机位由近景视线直接生成。验收按[交接单](MAP-ART-ACCEPTANCE.md)执行。接入时游戏 Ultra 加载 8 张，切 high 恢复；其余三档独立启动零请求。134 个碰撞体，16 个出生点，布局签名 `eq-layout-v1-046095414885cb9f`。未以静态截图替代 PR 的舒缓、防闪烁或实机 GPU 验收。
