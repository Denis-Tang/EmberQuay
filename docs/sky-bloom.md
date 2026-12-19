# 云端温室 · 实景与取材

![中央巨莲与穹顶](images/garden-lotus.webp)

![蕨类窗，眼高 1.626 米](images/garden-fern-bed.webp)

![四馆近景：左上食虫植物和嫩蕨，右上兰花与倒挂金钟，左下热带花序，右下柑橘](images/garden-specimens.webp)

`src/garden-specimens.js` 按展柜位置确定种植组合，铭牌标出中间的主景植物。兰花馆有蝴蝶兰、倒挂金钟和西番莲；蕨类馆有猪笼草、卷曲嫩蕨和捕蝇草；棕榈馆有鹤望兰、垂花蝎尾蕉和彩叶凤梨；柑橘馆种甜橙和柠檬。跑图时按 M 打开小地图可切换展馆。

![中央莲台向外看，左上北、右上南、左下西、右下东](images/garden-compass.webp)

中央是巨莲，向北看水母，向南看日轮花。东西两条高台从外轮廓区分：树海和连续拱桥。窗内花草、玻璃和展签不参与碰撞，背墙与实心角柱防止看到掩体另一面。玻璃用视线方向估算天空与中央穹顶的反射，不是实时镜面或光线追踪。

## 取材

- [长木花园兰花馆](https://longwoodgardens.org/gardens/orchid-house)、[园艺师的兰展导览](https://longwoodgardens.org/blog/2017-02-08/gardeners-tour-orchid-extravaganza)、[新加坡云雾林](https://www.gardensbythebay.com.sg/en/things-to-do/attractions/cloud-forest.html)：深色底层、侧向抽枝、聚簇开花，避免一扇窗一盆花。
- [天空之城](https://www.ghibli.jp/gallery/laputa036.jpg)、[风之谷](https://www.ghibli.jp/gallery/nausicaa002.jpg)、[幽灵公主](https://www.ghibli.jp/gallery/mononoke026.jpg)的静帧只作空间尺度、冷暖与明暗参考。凡尔纳《[海底两万里](https://www.gutenberg.org/ebooks/164)》海底森林的竖向生长启发了北侧的悬垂造型。未打包电影或园方照片。
- `public/art/garden/botany.webp`：左上 [Fern 02](https://polyhaven.com/a/fern_02)（Rico Cilliers、Rob Tuytel），右上 [Potted Plant 01](https://polyhaven.com/a/potted_plant_01)、左下 [Potted Plant 02](https://polyhaven.com/a/potted_plant_02)（Rico Cilliers），均为 Poly Haven [CC0](https://polyhaven.com/license)；裁切单叶并处理透明边缘和色调。右下为程序绘制的带斑花瓣。`src/garden-botany.js` 把每片叶、每片花瓣分别铺在弯曲网格上。

## 复查

`npm run shots -- --maps garden --garden-tour --size 1920x1080 --out .cache/garden-tour` 抓取上方四向实拍、蕨窗、巨莲、日轮花和水母，共 8 个机位。`scripts/cover-views.mjs` 的 `gardenTour()` 记录了坐标、俯仰和视野。改用 `--cover` 抓取四个常规展馆机位。输出目录须为新路径；两种选项均不替换门禁机位。

`node scripts/gate-ffa.mjs --maps garden` 检查走位与遮挡。基线 `895000b` 的温室画面分片为 `npm run gate:local -- --cpu 30 --jobs 1 --shard s6,s10`，全图检查仍以 PR 为准。
