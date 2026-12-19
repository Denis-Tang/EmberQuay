# 蝴蝶刀动作审阅

安装依赖后，在仓库根目录运行以下命令。

```bash
node --test scripts/test-knife-pose.mjs scripts/test-equip-motion.mjs
npm run art:knife
```

用支持 WebGL 2 的浏览器打开 `.cache/knife/EmberQuay.html`。可单独复制这个文件，无需开发服务器。默认使用中性背景。审阅页和对局共用 `src/knife-viewmodel.js`，按每秒 120 步重放动作。背景可选旧港静帧，不模拟行走、场景碰撞或伤害。

| 审阅页快捷键 | 查看内容 |
| --- | --- |
| `1`、`F` | 常态握持、检视。检视最后停住，再按 `F` 收回 |
| `2`、`3` | 两段轻击、重击 |
| `4`、`5` | 切刀、检视接轻击 |
| 空格、`R`、左右方向键 | 播放或暂停、重播、前后逐帧 |

检视时可在任意一帧按 `2` 或 `3` 接攻击。时间轴会保留此前的检视过程，按 `R` 可重播整个衔接。暂停后切换「环视」，拖动观察手指和模型的接触。

姿态测试会检查三套手套与模型的接触、连续按 `F` 的过渡、屏幕构图、刃面朝向、袖口投影宽度、动作幅度、命中时点和不同帧率下的拖影。距离检查只覆盖采样位置，不能排除其他位置的穿插。

## 复现带旧港背景和视频的单文件

截图统一通过 `npm run verify:visual` 的无窗口入口执行。可用 `BROWSER_PATH` 指定 Chromium 路径。每次运行选用新的截图输出目录，避免覆盖已有取证。下列视频步骤另需带 libx264 的 FFmpeg。

```bash
npm run verify:visual -- --stage --size 1600x1000 --out .cache/knife/background
npm run art:knife -- --backdrop .cache/knife/background/lane.jpg --out .cache/knife/stage.html
npm run verify:visual -- --knife .cache/knife/stage.html --frames --size 1640x1000 --out .cache/knife/movie
ffmpeg -framerate 60 -i .cache/knife/movie/frames/%04d.jpg -pix_fmt yuv420p -c:v libx264 -crf 16 -movflags +faststart verification/EmberQuay.mp4
ffmpeg -framerate 60 -start_number 42 -i .cache/knife/movie/frames/%04d.jpg -frames:v 165 -pix_fmt yuv420p -c:v libx264 -threads 1 -preset veryfast -crf 16 -movflags +faststart verification/EmberQuay-attack.mp4
npm run art:knife -- --backdrop .cache/knife/background/lane.jpg --movie verification/EmberQuay.mp4 --poster .cache/knife/movie/frames/0054.jpg --out verification/EmberQuay-3D.html
npm run verify:visual -- --knife verification/EmberQuay-3D.html --size 1400x900 --out .cache/knife/review
```

完整视频前半段以原速播放，后半段换用深色外观，以半速展示检视接轻击和重击。`EmberQuay-attack.mp4` 选取同一批渲染帧中的 0042 至 0206，展示常态握持、轻击连段和重击，共 2.75 秒。网页内嵌完整视频，可以在「看视频」和「看 3D」之间切换，未启用 WebGL 2 时会直接显示本地视频。

最后一条命令在本地响应中原样载入 HTML，拦截其余网络请求。截图和 `report.json` 记录回放控件、视频解码、无 WebGL 兼容模式、外部请求和鼠标锁定检查。

要对照游戏军械库，用 `npm run verify:visual -- --mode base --maps arcade --out .cache/knife/armory`。查看 `armory-knife-*.png` 中的握持、检视、重击高位、重击落点和轻击前伸帧。
