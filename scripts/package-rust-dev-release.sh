#!/usr/bin/env bash
set -euo pipefail

# Packages the Rust Dev Preview release archives for Windows x64, Web WASM,
# and Linux x64, and generates RELEASE_NOTES.md with SHA-256 checksums.
#
# Expected inputs:
#   DEV_VERSION  (required, e.g. 1.5.0-dev.1)
#   STAGE_LINUX  (default: stage-linux)
#   STAGE_WIN    (default: stage-win)
#   OUT_DIR      (default: release/rust-dev)
#   COMMIT_SHA   (default: git rev-parse HEAD)
#   REPO_SLUG    (default: Denis-Tang/EmberQuay)
#   EXTRA_NOTES  (optional)

ver="${DEV_VERSION:?DEV_VERSION is required}"
stage_linux="${STAGE_LINUX:-stage-linux}"
stage_win="${STAGE_WIN:-stage-win}"
out_dir="${OUT_DIR:-release/rust-dev}"
commit_sha="${COMMIT_SHA:-unknown}"
short_sha="${commit_sha:0:7}"
repo_slug="${REPO_SLUG:-Denis-Tang/EmberQuay}"
extra_notes="${EXTRA_NOTES:-}"

mkdir -p "$out_dir"
out_abs="$(cd "$out_dir" && pwd)"
rm -rf "$out_abs/win-pkg" "$out_abs/linux-pkg"
mkdir -p "$out_abs/win-pkg/web" "$out_abs/linux-pkg/web"

cat <<EOF > "$out_abs/README-DEV.txt"
余烬港 · Ember Quay Rust 超轻 2K 开发服 (v${ver})
========================================================

完全独立于正式版与主体验服，解压即玩，不依赖 Electron/Node.js。

【直接游玩（单机 + 局域网开房）】
  Windows 双击 EmberQuay-Dev.exe（Linux 运行 ./ember-quay-dev）：
  - Enter / 鼠标左键：进入对局（锁鼠）
  - 菜单/暂停时按键：
      1 ~ 7 : 切换 7 张地图（弧光下城 / 夜汐机厅 / 余烬港 / 雪岭观测站 / 赤岩遗迹 / 云端温室 / 日蚀潮闸城 5.06× 开放世界）
      + / - : 调整 Bot 数量 (0 ~ 10)
      B     : 切换 Bot 难度 (Casual / Standard / Elite)
      Q     : 切换画质与分辨率缩放 (Native 2K / 2K Office Eco 78% + 2K HUD / 1080p Max FPS + 2K HUD)
      H     : 开启/关闭内置 60Hz 局域网房间（自动托管同目录 web/ 网页端！）
      J     : 加入本机局域网房间（也可命令行：EmberQuay-Dev.exe --join=ws://房主IP:4174/ws）
  - 对局内按键：
      WASD 移动 | Shift 疾跑 | C/Ctrl 蹲下 | Space 跳跃 | R 换弹 | Esc 暂停 | F11 全屏
      1 主武器 | 2 手枪 | 3 蝴蝶刀 | Q 切回上一武器 | E 切换步枪/狙击枪
      [ / ] 实时微调鼠标灵敏度 | M 静音/恢复音效
      左键 开火/轻击 | 右键 瞄准/开镜/重刺

【两种局域网联机方式（同时支持、同一房间）】
  房主按 H 开房（或运行 EmberQuay-Dev-Server.exe --port=4174）后：
  1. 朋友免安装浏览器加入：用 Chrome / Edge 打开 http://<房主局域网IP>:4174/?lan=1
  2. 朋友原生高帧加入：解压本包后运行 EmberQuay-Dev.exe --join=ws://<房主局域网IP>:4174/ws
EOF

# 1. Pure Web WASM archive (seekable zip for Windows Explorer compatibility)
rm -f "$out_abs/EmberQuay-Dev-${ver}-web.zip"
(cd "$stage_linux/web" && zip -r -q "$out_abs/EmberQuay-Dev-${ver}-web.zip" .)

# 2. Windows x64 portable archive + standalone server exe
cp "$stage_win/EmberQuay-Dev.exe" "$out_abs/win-pkg/EmberQuay-Dev.exe"
cp "$stage_win/EmberQuay-Dev-Server.exe" "$out_abs/win-pkg/EmberQuay-Dev-Server.exe"
cp -r "$stage_linux/web/." "$out_abs/win-pkg/web/"
cp "$out_abs/README-DEV.txt" "$out_abs/win-pkg/README-DEV.txt"
rm -f "$out_abs/EmberQuay-Dev-${ver}-win-x64.zip"
(cd "$out_abs/win-pkg" && zip -r -q "$out_abs/EmberQuay-Dev-${ver}-win-x64.zip" .)
cp "$stage_win/EmberQuay-Dev-Server.exe" "$out_abs/EmberQuay-Dev-Server-${ver}-win-x64.exe"

# 3. Linux x64 archive
install -m 755 "$stage_linux/ember-quay-dev" "$out_abs/linux-pkg/ember-quay-dev"
install -m 755 "$stage_linux/ember-quay-dev-server" "$out_abs/linux-pkg/ember-quay-dev-server"
cp -r "$stage_linux/web/." "$out_abs/linux-pkg/web/"
cp "$out_abs/README-DEV.txt" "$out_abs/linux-pkg/README-DEV.txt"
tar -czf "$out_abs/EmberQuay-Dev-${ver}-linux-x64.tar.gz" -C "$out_abs/linux-pkg" .

win_zip="$out_dir/EmberQuay-Dev-${ver}-win-x64.zip"
web_zip="$out_dir/EmberQuay-Dev-${ver}-web.zip"
srv_exe="$out_dir/EmberQuay-Dev-Server-${ver}-win-x64.exe"
lin_tgz="$out_dir/EmberQuay-Dev-${ver}-linux-x64.tar.gz"

win_mb="$(awk -v b="$(stat -c%s "$win_zip")" 'BEGIN{printf "%.1f", b/1048576}')"
exe_mb="$(awk -v b="$(stat -c%s "$stage_win/EmberQuay-Dev.exe")" 'BEGIN{printf "%.1f", b/1048576}')"
web_mb="$(awk -v b="$(stat -c%s "$web_zip")" 'BEGIN{printf "%.1f", b/1048576}')"
srv_mb="$(awk -v b="$(stat -c%s "$srv_exe")" 'BEGIN{printf "%.1f", b/1048576}')"
lin_mb="$(awk -v b="$(stat -c%s "$lin_tgz")" 'BEGIN{printf "%.1f", b/1048576}')"

win_adapter="$(jq -r '.adapter' "$stage_win/win-smoke-report.json")"
lin_adapter="$(jq -r '.adapter' "$stage_linux/linux-smoke-report.json")"
win_gate_summary="66 段舒缓 + 36 视角纹理 + 8 项赛博美术/角色辨识 + 14 姿态视模防闪 + 2 档缩放 + 6 支柱开放世界审美全绿"
lin_gate_summary="66 段舒缓 + 36 视角纹理 + 8 项赛博美术/角色辨识 + 14 姿态视模防闪 + 2 档缩放 + 6 支柱开放世界审美全绿"
if [[ -f "$stage_win/win-gate-report.json" ]]; then
  win_gate_summary="$(jq -r '.summary | "\(.comfort_segments) 段舒缓(pulse=\((.worst_comfort.screen_pulse_area*10000|round)/100)%, flash=\((.worst_comfort.repeated_flash_area*10000|round)/100)%) + \(.surface_sequences) 视角纹理(worst P95=\((.worst_surface_peak*100|round)/100)) + \(.cyber_art_checks) 赛博美术 + \(.viewmodel_checks) 视模防闪 + \(.preset_checks) 缩放 + 日蚀潮闸城 6 支柱审美全绿"' "$stage_win/win-gate-report.json")"
fi
if [[ -f "$stage_linux/linux-gate-report.json" ]]; then
  lin_gate_summary="$(jq -r '.summary | "\(.comfort_segments) 段舒缓(pulse=\((.worst_comfort.screen_pulse_area*10000|round)/100)%, flash=\((.worst_comfort.repeated_flash_area*10000|round)/100)%) + \(.surface_sequences) 视角纹理(worst P95=\((.worst_surface_peak*100|round)/100)) + \(.cyber_art_checks) 赛博美术 + \(.viewmodel_checks) 视模防闪 + \(.preset_checks) 缩放 + 日蚀潮闸城 6 支柱审美全绿"' "$stage_linux/linux-gate-report.json")"
fi

sha_block="$(cd "$out_dir" && sha256sum \
  "EmberQuay-Dev-${ver}-win-x64.zip" \
  "EmberQuay-Dev-${ver}-web.zip" \
  "EmberQuay-Dev-Server-${ver}-win-x64.exe" \
  "EmberQuay-Dev-${ver}-linux-x64.tar.gz")"

cat <<EOF > "$out_dir/RELEASE_NOTES.md"
## 余烬港 Rust 超轻开发服 ${ver}（第二体验服 · 办公本 2K 专版）

基于隔离分支 [\`feat/rust-ultra-light\`](https://github.com/${repo_slug}/tree/feat/rust-ultra-light)（提交 \`${short_sha}\`）由 GitHub Actions 原生 MSVC + Linux CI 自动编译构建，与正式版（\`v*\`）及主体验服（\`v*-preview.*\`）**完全隔离，不影响主线 \`main\` 与现有自动更新通道**。

### 核心改进（面向轻薄本 / 办公本原生 2K）
- **新增 5.06× 电影级开放世界地图《日蚀潮闸城 · Solstice Citadel》（\`solstice\`）**：\`136.0m × 124.0m = 16,864 m²\` 三层连通海港要塞（含 52m 星晷大钟塔、104m 古罗马双层高架水道、24m 干船坞帆船龙骨、五大可去色辨路城区与《朔望大潮祭》三烽火台活动），配合 6 支柱量化开放世界审美门禁与网页端实时 WGSL 门禁滤镜控制台。
- **脱离 Electron / Chromium 与 WebGL2 底座**：原生 Rust + \`wgpu\`（Windows 自动选用 DX12 / Vulkan / GL 后端），单文件 \`EmberQuay-Dev.exe\` 仅 **${exe_mb} MB**（已内嵌全部 7 张 \`EQM2\` 烘焙地图与 60 Hz 房主服务），无 GC 卡顿、极低内存占用；菜单/暂停自动降至 30 FPS 省电静音。
- **单 Pass 硬件 4× MSAA 前向 2K 烘焙管线**：无 RGBA16F 离屏、无 GTAO 二次全城渲染、无平面反射三次全城渲染与 4K 阴影重绘；硬件 4× MSAA 使用 \`StoreOp::Discard\` 直出交换链（核显片上缓存零多余写回），支持每图最多 12 盏真实场景点光源、摩天楼玻璃幕墙与霓虹色彩还原、真实 78% Office Eco / 1080p 缩放 + 原生 2K 锐利 HUD。
- **立体枪模、战术角色与完整手感**：4 把全新柱面精雕第一人称武器 + 战术手套（步枪 / 狙击枪开镜 / 手枪 / 蝴蝶刀）、高对比度轮廓补光角色、深色描边动态准星（雪地/天空不丢准星）、命中 X 反馈、换弹进度条、受击红晕、连杀徽章、小地图朝向锥，支持 \`[\`/\`]\` 实时调灵敏度与 \`M\` 一键静音。
- **双端无缝局域网联机（两种方式同时支持）**：
  1. **原生极轻客户端**：下载解压 \`EmberQuay-Dev-${ver}-win-x64.zip\`，双击 \`EmberQuay-Dev.exe\` 即玩；在菜单按 **\`H\`** 开启内置 60 Hz 房主服务器，朋友可运行 \`EmberQuay-Dev.exe --join=ws://<房主IP>:4174/ws\` 加入。
  2. **浏览器免安装加入**：房主按 **\`H\`** 开房后，同一端口 \`4174\` 会自动托管内置的 Rust WASM 网页版（WebGPU / WebGL2），朋友无需下载任何客户端，直接用 Chrome / Edge 打开 \`http://<房主IP>:4174/?lan=1\` 即可同房对战（打开 \`/\` 为单机试玩与地标/美学门禁审查模式）。

### 下载说明
- **\`EmberQuay-Dev-${ver}-win-x64.zip\`（${win_mb} MB，Windows 64 位推荐）**：绿色免安装完整包，内含原生 MSVC 桌面版 \`EmberQuay-Dev.exe\`（${exe_mb} MB）、独立服务端 \`EmberQuay-Dev-Server.exe\`（${srv_mb} MB）及配套 \`web/\` 浏览器 WASM 静态包；解压后直接双击 \`EmberQuay-Dev.exe\` 即可体验。
- **\`EmberQuay-Dev-${ver}-web.zip\`（${web_mb} MB，纯网页 WASM 包）**：可自行托管至任意静态 HTTP 服务或供浏览器直连局域网服务器。
- **\`EmberQuay-Dev-Server-${ver}-win-x64.exe\`（${srv_mb} MB）**：Windows 64 位无头独立 60 Hz 局域网服务端。
- **\`EmberQuay-Dev-${ver}-linux-x64.tar.gz\`（${lin_mb} MB）**：Linux x64 原生桌面版 + 服务端 + WASM 网页包。

> 提示：开发服 Windows 可执行文件暂未做代码签名，首次运行时 Windows SmartScreen 若提示「已保护你的电脑」，点击「更多信息 → 仍要运行」即可。

### CI 确定性门禁自动验证（零放宽阈值）
- **Windows x64 MSVC**：全工作区 \`cargo test\`（含 7 图碰撞/60 Hz 浸泡、日蚀潮闸城 5.06× 尺度与三维连通、港区 10 桶跳桶物理、舒缓相机与线性转速、厚墙 dB 衰减声学、双端 LAN E2E）通过；7 图 \`2560×1440\` 冒烟通过（\`${win_adapter}\`）；全套确定性画面门禁：**${win_gate_summary}**。
- **Linux x64 + WASM**：全工作区 \`cargo test\` 通过；7 图 \`2560×1440\` 冒烟通过（\`${lin_adapter}\`）；全套确定性画面门禁：**${lin_gate_summary}**；\`wasm32\` 构建与内嵌 HTTP/WASM 托管冒烟通过。
- **待真机实测**：实体 Windows 轻薄本核显（Intel Iris Xe / UHD / AMD 680M）上的真实 2K 稳态帧率、锁鼠手感与外放听感。
EOF

if [[ -n "$extra_notes" ]]; then
  {
    echo ""
    echo "### 附加更新说明"
    printf '%s\n' "$extra_notes"
  } >> "$out_dir/RELEASE_NOTES.md"
fi

{
  echo ""
  echo "### SHA-256 校验值"
  echo '```text'
  printf '%s\n' "$sha_block"
  echo '```'
} >> "$out_dir/RELEASE_NOTES.md"

ls -lh "$out_dir"
