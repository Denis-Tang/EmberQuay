# 地图美术交接验收单

先读[环境取材与分区](MAP-DESIGN.md)、[公共材质接口](MATERIAL-SYSTEM.md)。每项填写证据、结果或“未验收”，不把截图当作舒缓、防闪烁或性能放行。以下命令以 `harbor` 举例，按实际 ID 替换，每轮换新输出目录。

## 1. 从可玩位置复拍

- 出生点、交叉口、两翼反向回望各选眼高画面。先不看小地图，判断能否仅凭近处用途、轮廓和中景地标区分方向；用 G 灰度复核。画面分析和新手真人试走分开记录。
- 同一机位、视场、照明、实际缓冲分辨率比较原版与扫描版。分别检查近处尺度、斜视接缝、远处闪点、暗处玩家轮廓与重复纹理。检查相同键在全图其他位置是否误贴。
- 换材质不得增加掩体、植物遮挡、改变碰撞、枪线、出生点或用画质改变可见性。记录批次、三角形、贴图字节、显存估算；CPU 提交时间不是 GPU 耗时。

## 2. 开发检查

```sh
node --test scripts/test-map-materials.mjs scripts/test-surface.mjs scripts/test-gate-shards.mjs
node --test --test-name-pattern=harbor scripts/test-map-surfaces.mjs scripts/test-lan-world.mjs
npm run shots -- --lab --maps harbor --size 1280x800 --out .cache/harbor-lab
npm run shots -- --maps harbor --quality ultra --size 960x540 --out .cache/harbor-ultra
```

- 已接入的图：游戏 Ultra 必须请求完整贴图并激活，切回 high 恢复原材质。另以 `high`、`balanced`、`fast` 独立运行最后一条并更换输出目录，要求零扫描请求。未接入的图只验原版，不以原版冒充材质对比。
- 宿主机只用项目授权的入口；截图必须通过静音、无锁鼠与页面错误检查。浏览器实战流程留给隔离环境。不要并跑 GPU 测速。
- PR CI 核对全图视觉舒缓、第一人称防闪烁、已注册的 Ultra 机位及既有专项门禁。不得放宽阈值、删除失败机位或用美术分数抵扣。不在宿主机主动跑全量渲染。

## 3. 随分支交接

记录地图 ID、基线与提交、改动区域和辨路依据、许可/作者/链接、烘焙 JSON、机位名、前后对照、资源与实测数据、失败项和未验收项。确认 `git status` 包含该图配置和成对 WebP，不含原片和 `.cache`。共享接口的修改单独交接，避免各图覆盖同一份清单。
