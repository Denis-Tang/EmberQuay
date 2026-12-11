# CS2 美术审查：离线复算输入 v1

对应 [审查草案](cs2-art-audit.md)。本仓库未附 CS2 参考包、正式阈值或分数。下面是字段规格，不是已冻结基准。

```bash
# 仓库缺正式输入也会输出报告；退出码 2 为 blocked，不是工具崩溃。
node scripts/score-art-audit.mjs --out blocked-report.json
# 正式输入：两个 SHA 由清单维护人/采集保管人独立提供，不从待审目录自签。
node scripts/score-art-audit.mjs --root /path/to/bundle --freeze-sha256 "$FREEZE_SHA" --observations-sha256 "$CAPTURE_SHA" --out audit-report.json
node --test scripts/test-art-score.mjs
```

默认输入目录是 `verification/art-audit-input`；省略 `--out` 时写 stdout，提供时必须是尚不存在的文件。本版任何正式运行均以 `blocked`（退出码 2）结束，`releaseReady` 恒为 `false`；**自报 `full` 不解锁**。试算信息另存 `trialStatus` / `trialScore`，必要时查看逐样本的测量值和诊断分组；它们不属于验收成绩。`--synthetic` 下退出码 0/1/2 分别是试算通过/失败/阻断，64 表示参数或写出错误。测试在系统临时目录生成合成数据并清理。

## 目录内 JSON 规格

所有下面的文档与 take 使用 `schemaVersion: 1`。`Ref` = `{path, sha256}`，路径相对于 bundle，SHA-256 对文件原始字节（包括 JSON 格式）计算。文件必须存在且散列正确；不能用截图拼图、JPG 或散列替代数据。单文件上限 32 MiB，序列逐帧分文件。

| 文件 | `schemaVersion` 以外的根字段 |
|---|---|
| `freeze.json` | `engineVersion` = `eq-art-audit/1`，`engineSha256`（评分脚本字节散列），`purpose` = `audit`，`scope` = `pilot` 或 `full`，`documents` = `{rules,coverage,expected,reference,project}`，五个值均为 `Ref`。先定规则、分母与对照，再封存该文件散列，不能随候选结果重新冻结。 |
| `rules.json` | `engineVersion`、`minCalibration`（≥3）、`minHoldout`（≥2）、`minHoldoutRate`（0.01–1）、`replay:{pixelMax,metricMax}`（分别为 0–1 通道单位、0–0.01 指标单位），`metrics:[{id,dimension,method,acceptanceRate,hardLimit?}]`。`acceptanceRate` 对各组分别生效，`hardLimit` 按同一指标方向产生严重失败。上列是格式下限，不是正式样本量或通过门槛。 |
| `coverage.json` | `units:[{map,id,kind,region,group,label,metrics,asset?,sourceId?,action?,weapons?}]`。独立从库存/空间计划/动作表制订（不得从已拍画面反推），`map` 是 `harbor` 或 `cyber`。`id` 可命名姿态/视角/资产检查组合，`metrics` 为规则 ID 列表，`sourceId` 可保留原始库存 ID。`uniform` 需 `asset:uniform-0…5`，`weapon` 需 `asset:rifle/sniper/knife`，`weapon-action` 需 `action` 与非空 `weapons`；`action:switch` 的 `weapons` 是有序 `[from,to]`。`full` 还检查 `sourceId` 非空，以及每图六套制服、三武器、六个切换方向均入册；不等于 `sourceId` 已与独立账本对账。 |
| `expected.json` | `samples:[{map,unit,metric,pool,inlayMasks?}]`，与覆盖表中所有 `(map,id,metric)` 一一对应。每样本预先绑定同任务参考池；仅包含 `rifle`/`sniper` 的武器及武器动作必须有逐帧 `inlayMasks:Ref[]`。 |
| `reference.json` | `origin:{game,build,source,contract}`；正式 `game` 为 `CS2`，`build` 是固定构建，`source` 记录采集来源，`contract:Ref` 指向独立采集记录。`pools:[{id,metric,condition,viewport,fps,frameCount,subjectHeightPx,calibration,holdout,minEdges?,radius?,contactFrames?,events?}]`。`calibration` 与 `holdout` 分别为独立 take `Ref[]`。`condition` 绑定任务/背景/相机协定，`viewport:[width,height]` 与 `subjectHeightPx:[min,max]` 两侧同用。不要为了匹配重采样、变速或填造帧。 |
| `project.json` | `game:EmberQuay`、`revision`（40 位提交）、`contract:Ref`。项目和 CS2 各自的 contract 是独立封存的记录文件：构建/工作树散列、采集输入、硬件/驱动、渲染、DPR、视场、曝光、种子、版本与索引等。评分器验证文件存在且散列正确，不把文字当成实际渲染质量。 |
| `observations.json` | `freezeSha256`、`samples:[{map,unit,metric,capture,replay}]`，后两者为不同运行的 take `Ref`。没有观测写空数组或省略该样本行；不能传分数、`pass`、`coverage` 或 N/A。正式全量还要提供独立 `--observations-sha256`，封存首轮及预定独立复跑，不得事后挑重跑。 |
| 每个 take | `runId`（独立运行标识）、`sourceContractSha256`（所属项目或 CS2 contract 散列）、`condition`、`fps`、`events`、`frames:[{tick,image,mask,landmarks,normal?,variant?}]`。FPS 与条件和池一致；运动至少 3 帧，native tick 必须逐一连续；`events:[{frame,id}]` 与池相同、从第一帧到最后一帧（`frame` 从 0 起）；静态一帧且 `events:[]`，池不填 `events`。匹配的是共同原始观测窗口，不宣称测得了动作自然时长；保留窗口内全部帧，包括稳定段。 |

ID 字段如 `id/metric/region/group/runId` 使用字母、数字、点、下划线、连字符，且以字母或数字开始；`sourceId` 保留采集工具的原值。`Ref.path` 各段用同类 ASCII 字符（允许下划线作首字符），用 `/` 分隔，不允许越出 bundle。

### 颜色、遮罩、时序和豁免

- `image` / `normal` / `variant` 用全画幅 PPM P6，文件头精确为 `P6\n<W> <H>\n255\n`，后接逐行 sRGB 的 8-bit RGB，不裁切、不缩放、不添加边。`mask` / `inlayMasks` 用 PGM P5，相同文件头规则，单字节每像素。主体遮罩值为 `0=背景`、`1=可见主体`、`2=遮挡/不参与`。记录无损转码和原始文件散列。
- 地图/角色/CS2 不允许提供豁免帧。枪械的 `image` 必须只关 `tideline` 发光贡献，保留灯光、枪体、镶槽、材质与阴影；`normal` 和 `variant` 是同状态、仅流光设置不同的对照。不接受仅暂停时钟或 `emissiveOff:true`。冻结的额外遮罩是 0/1，只能落在可见枪械主体且不超过其 25%，不能覆盖参与计分的轮廓像素或运动标记。非豁免像素须逐通道完全相同，整个 take 内 neutral→normal 和 normal→variant 都须有实际像素变化。完全不可见流光且不能形成对照时，当前协议留作阻断。夜汐的整体题材不评分，但正常灯光、招牌影响的阅读性照测。
- `landmarks` 放在有散列的 take 中。坐标是左上起始的整数像素 `[x,y]`；它们是需复核的标注，不是提交者给出的指标值。限定屏幕尺度、可见遮罩、固定/已补偿相机和对照条件；重复使用同算法下完全相同的 RGB+主体遮罩序列会被拒绝，即使改文件名、tick 起点或运行名。独立复跑例外：同一预登记样本的两个 take 可以同像素，但 run ID 与原始颜色文件路径必须不同，且遮罩、标注必须一致，像素及指标差由评分器重测、分档翻转阻断。只改 take 名称并复用同一文件路径会阻断；把所有素材复制到另一套路径仍不能作为独立运行的证明。

## 六项的最小计算闭环

每个覆盖单元至少含下列指定方法。同算法可以服务不同维度的不同证据，但一个测量不能多处重复加分。

| 维度 / 分母 `kind` | `method` 和标注 |
|---|---|
| `map-detail` / `design,instance,surface` | `gap`：`landmarks:{a,b}`，匹配接缝或穿插诊断边界，计算端点距离/可见主体高。 |
| `map-style` / `space` | `contrast`：`landmarks:{}`，固定 `radius` 和 `minEdges`。在线性 sRGB 亮度下，沿可见轮廓四邻域取内/外样本，排除遮挡和不连续射线，求绝对亮度差的 P10。 |
| `character-model` / `uniform` | `gap`：衣物、装备或屈肢连接上的独立边界证据。 |
| `character-motion` / `body-action` | `foot-slide`：每帧 `{heel,toe}`，冻结含端点的 `contactFrames:[first,last]`，求支撑期间相对首接触帧的最大像素位移/该帧靴长；以及 `motion-range`：`{point}`，求最大首帧位移/首帧主体高。 |
| `weapon-animation` / `weapon-action` | `pose-jump`：每帧 `{point}`，求最大相邻帧位移/首帧主体高；再用单独的 `motion-range` 样本验证可观察变化。`point` 相对首帧移动时，两帧可见主体联合区域须有至少 4 个像素（大主体至少 0.1%）发生大于 1 通道值的 RGB 变化，单改坐标、遮罩或背景不能证明移动。静态标记的 `motion-range=0` 是试算硬失败；有局部颜色变化仍不能证明标记跟的是同一真实地标。 |
| `weapon-design` / `weapon` | `contrast`：用中和流光后的武器主体轮廓（刀保持原样），评背景中轮廓分离，不评是否仿真枪或某款 CS2 造型。 |

校准用升序 nearest-rank：越高越好取 CS2 P10 下界，越低越好取 P90 上界；通过率从留出数据重算。组内 0/1，指标内各组等权，维度内各指标等权，每图六项等权。报告包括两张成绩单、维度和分母分组、最差可判定区域（区域内原始通过率）、阻断区域、严重缺陷和逐样本档案，CS2 原文件链接按 `metric,pool` 查 `reference`。试算中，证据 `blocked` 维度和受影响地图的 `trialScore` 为 `null`；已测 `fail` 不等于缺证，仍计入通过率。本版所有正式地图/单项的 `score` 均为 `null`。`missingProof` 列出放行前非输入字段能解锁的三项缺口：独立空间/渲染库存逐项对账、具有独立来源的实机回放、原始输入/帧/地标可验证绑定。

## 对接采集器与边界

`capture-art-audit.mjs` 的 `inventory.json`、布局/空间计划和完整动作表用于独立编制 `coverage.json`；保留原对象/姿态 ID 到 `sourceId`，数据归属用 `(map,unit,metric)` 联结。`capture-index.json` 的原始颜色/ID 文件、代码表、时序和输入记录用于构造 take：无损解码 RGB；ID 按每地图/运行的 codebook 映射成主体/背景/遮挡 PGM；记录原 PNG 路径和散列；用实际连续 tick，不补帧。原始试点的透明/反射盲区、未见部件、未覆盖路线、缺少独立 replay 或只有 flow-off、没有变体对照，都不能接成已测样本。已有报告和历史分数不作为导入输入。

**边界：**散列证明封存后字节一致，不证明自称 CS2 的文件真来自 CS2，也不证明取样/标注诚实、一个 UI 输入真的达成了宣称的状态，或所有物件已登记。应由独立维护人审查来源、原始轨迹、标注、库存→分母差分和材质/流光贡献，再发布信任锚；切勿把评分器提供的报告当作采集鉴证。轮廓指标只评局部阅读性，接缝和动作指标依赖人工/诊断标注，不能代表完整自然度、材质观感或构图；无法量化的子项应保留缺口，不能仅凭此最小试点升格为完整验收。

### 从两次实机 site 采集计算轮廓 P10

需本机 Python、Pillow、NumPy。用同一工作树和环境独立采集两次，保留不同 `run.captureId`；不要复制目录后改 ID。以下三个输出目录必须尚不存在：

```bash
node scripts/capture-art-audit.mjs --shard site --out capture-site-a
node scripts/capture-art-audit.mjs --shard site --out capture-site-b
python scripts/measure-art-readability.py capture-site-a capture-site-b --out site-readability
```

`readability-report.json` 对每图分别给出 A/B 的线性亮度差 P10、有效边缘对数、`bot-1` 可见像素数及高度、RGB 通道差、遮罩异或像素数和 P10 重放差。固定采样半径 2、至少 32 个有效边缘对；目标缺失、样本不足、散列或采集条件不一致列为 `blocked`（退出码 2），不替换主体或调门槛。两图均能测量时退出码 0，只表示诊断成功。

可测的地图附 `project.json`、`capture-contract.json`、两次的 canonical PPM/PGM、take `Ref` 及原始索引和 PNG 副本。未来可按原相对目录导入这些**候选项目侧**证据，使用报告内的 `condition` 与 `projectTakes` 经审核联结正式样本；不生成 `reference.json`、`coverage.json` 或 `observations.json`。PGM 只使用 `1=ID pass 实际看到的 bot-1`、`0=其它/未归属`，不冒充完整的遮挡真值，不生成 `2`。透明材质、反射、自定义着色和不支持的遮挡可能令 ID pass 与游戏颜色帧不同。不同 `run.captureId` 也不能独立证明来源或使用许可。此命令不出 CS2 分，不解正式 `releaseReady` 锁。
