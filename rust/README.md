# Ember Quay · Rust Ultra-Light 2K Engine (`rust/`)

本目录为完全隔离的 **Rust + `wgpu` 原生 & WebAssembly 双端超轻引擎**，不影响现有主线（`src/`、`server/`、`desktop/`）。

核心目标：**让普通轻薄办公本（集成显卡、8 GB 内存）在原生 2K（`2560×1440`）下也能流畅游玩 6 张完整地图，同时保留“极小原生绿色包”与“浏览器免安装加入”两种联机方式。**

## 为什么配置要求降了一个数量级？

| 指标 | 原版 JS + Three.js + Electron | Rust + `wgpu` 超轻版 |
|---|---|---|
| 渲染管线 | 4×MSAA RGBA16F + GTAO 2nd Pass + 平面反射 3rd Pass + 4K 阴影 4th Pass | **单 Pass 前向直出交换链**（离线烘焙软阴影 + 离线 AO + 解析水洼/天空反射） |
| 地图三角形（余烬港 / 温室） | 103 万 / 75 万静态（每帧多 Pass 绘制 ~253 万） | **≤ 10 万静态**（16m 分块视锥剔除后每帧仅 ~3–5 万可见） |
| 每像素片元采样 | 6~7× `textureGrad` (16×Aniso) + 9-tap PCF + 26-tap GTAO | **1 次 256×256 微纹理采样 + 零阴影采样** |
| 6 张地图磁盘总大小 | 启动期 JS 现算分配 ~0.96 GB 临时内存 | 离线烘焙 `.eqmap.gz` 共 **7.46 MB**，单图显存 2.2–3.9 MB，加载 < 50 ms |
| 运行时与包体 | Electron 45 (~120 MB 安装包，400–600 MB 内存基线) | 原生单文件（~10–15 MB 压缩包，零 GC 停顿），同源可编 WASM 网页版 |

## 目录结构

- `scripts/bake-rust-maps.mjs` — 从现有 `src/districts.js` 离线导出并烘焙全部 6 张地图（精确 AABB 碰撞、`layoutVersion`、出生点、视锥分块、软太阳阴影 + 接触/缝隙 AO）。
- `rust/crates/eq-assets` — `EQM1` 二进制地图加载器与嵌入式 6 图仓库。
- `rust/crates/eq-core` — 100% 纯 Rust 对局模拟：精确圆柱-AABB 碰撞、4 把武器（步枪/狙击/手枪/蝴蝶刀）、头/胸/下肢命中盒、3 档难度 0–10 Bot AI、厚墙隔声声学、60 Hz 权威对局与 `LAN_INPUT_PROTOCOL = 4` 协议。
- `rust/crates/eq-render` — 单 Pass 2K `wgpu` 前向渲染器（支持原生桌面、WASM WebGPU/WebGL2 与无头离屏 2K PNG 验收）。
- `rust/crates/eq-audio` — 44.1 kHz 空间隔墙低通混音器。
- `rust/crates/eq-server` — 单端口（默认 `4174`）原生 60 Hz 局域网服务器，同时提供 `/ws` WebSocket 联机与 `/` 静态托管 WASM 网页客户端。
- `rust/crates/eq-app` — 双目标入口：原生桌面客户端 `ember-quay-rs` + 浏览器 WASM 库 `ember_quay_web`。

## 常用命令

```bash
# 1. 如主线修改了 6 张地图，可重新离线烘焙 .eqmap.gz
node scripts/bake-rust-maps.mjs

# 2. 运行全部 Rust 单元测试与局域网回环 E2E 测试
cargo test --manifest-path rust/Cargo.toml --workspace

# 3. 启动原生桌面版（支持单机 + 按 H 键开房 + 按 J 键加入局域网）
cargo run --manifest-path rust/Cargo.toml --release -p eq-app --bin ember-quay-rs

# 4. 仅启动独立 60 Hz 局域网服务器（原生 + 浏览器双端同房）
cargo run --manifest-path rust/Cargo.toml --release -p eq-server --bin ember-quay-server -- --port=4174

# 5. 无窗口静音 2K (2560x1440) 六图自检（输出 6 张 2K 截图 + smoke-report.json）
cargo run --manifest-path rust/Cargo.toml --release -p eq-app --bin ember-quay-rs -- --smoke --out=.cache/rust-smoke --size=2560x1440

# 6. 编译浏览器 WASM 版本（WebGPU / WebGL2）
cargo build --manifest-path rust/Cargo.toml --profile wasm-release --target wasm32-unknown-unknown -p eq-app --lib --no-default-features
```

## 第二体验服（Rust 开发服发布通道）

仓库配置了完全独立的 `.github/workflows/rust-dev-release.yml`：
- 版本标签使用 `v<x.y.z>-dev.<n>`（如 `v1.5.0-dev.1`），与正式版（`v*`）和主体验服（`v*-preview.*`）彻底隔离。
- 默认 `dry_run: true`，仅演练测试、6 图 2K 自检与产物打包，不会对外发布；确认无误后再取消 `dry_run` 创建 Dev Pre-release。
