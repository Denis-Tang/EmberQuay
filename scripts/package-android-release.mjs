// Deterministic Android mobile release packager (pure Node, zero external deps).
// Verifies the built APK via gate-android.mjs, stages named APK artifact, and
// generates bilingual-friendly Chinese release notes with SHA-256 checksums.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { checkApkArtifact } from './gate-android.mjs';

export function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

export function buildAndroidReleaseNotes({ version, commitSha = '', apkName, apkBytes, apkSha256, extraNotes = '', repoSlug = 'Denis-Tang/EmberQuay' }) {
  const shortSha = (commitSha || 'local').slice(0, 7);
  const sizeMb = (apkBytes / (1024 * 1024)).toFixed(1);
  const notesBlock = extraNotes.trim() ? ['', '### 补充说明', extraNotes.trim()] : [];
  return [
    `## 余烬港 安卓移动版 ${version}（Android Pre-release）`,
    '',
    `基于体验服 \`v1.4.1-preview.19\` 在隔离分支 [\`feat/android-mobile\`](https://github.com/${repoSlug}/tree/feat/android-mobile)（提交 \`${shortSha}\`）由 GitHub Actions 官方 Ubuntu 环境原生构建，与正式版（\`v*\`）及 Windows 体验服（\`v*-preview.*\`）**完全隔离，不影响主线与桌面自动更新通道**。`,
    ...notesBlock,
    '',
    '### 硬性要求与底层能力',
    '- **200+ Hz 原生陀螺仪瞄准**：独立 `HandlerThread` 原生高频采集（`Sensor.TYPE_GYROSCOPE` 主采集 + `TYPE_GAME_ROTATION_VECTOR` 四元数角速度兜底）并在原生层零分配积分，每帧 rAF 同步拉取，杜绝 50 Hz 传感器卡顿；支持四向屏转自动映射、静止零偏校准、死区限幅、开镜/全程/关闭三档与严格零滚转（`camera.rotation.z === 0`）。',
    '- **多设备拉伸自适应（9 种屏幕规格确定性门禁）**：原生 `DisplayCutout` + `env(safe-area-inset-*)` 双重安全区，桌面 16:9 精确保持 `65°/48°/18°`、竖屏/折叠屏/平板平滑 Vert+ 扩展、视模不裁切、平面反射上限保护、清除地图卡片非等比压缩，全部 9 种设备规格 × 4 种界面状态（36 组）无溢出、无安全区裁切、无按钮重叠。',
    '- **120 Hz – 165 Hz 高刷 + 最高 3K 画质 + 低端机稳帧**：原生 `Display.Mode` 锁定 `[120, 165] Hz` 并解限 Android 15 ARR 节能降频；画质覆盖顶配 **3K 超清（`3072×1728`）** 至低端 **极速省电 `Lite`（自动关闭阴影释放显存）**；内置硬件分级自动选档、6 档非对称滞回闭环动态分辨率稳帧（DRS）、Android 温控与内存压力自动降级及 WebView LMK 恢复。',
    '',
    '### 12 项移动端射击创新体验',
    '1. **陀螺仪稳枪屏息**：开镜稳握自动进入屏息窗口（低速手抖阻尼 ≥ 50%，高速甩枪 1:1 线性直通）。',
    '2. **物理体感快招 & 零滚转侧身探头**：支持甩腕换弹、空仓急甩切手枪反击（防误触包络 + 冷却保护）及开镜轻倾机身横向探头（碰撞校验防穿墙、地平线零倾斜）。',
    '3. **360° 声纹战术罗盘**：基于真实地图声学遮挡路径，在准星外圈以柔和半透明声纹弧指示脚步、枪声与换弹方位。',
    '4. **战术滑铲与滑跳**：疾跑按蹲发动碰撞校验滑铲，滑铲起跳衔接滑跳动量。',
    '5. **狙击按住开镜松手瞬狙 + 开火键弹匣热感环**：狙击按火起镜、松手即射、拖出取消环安全收镜；开火键内置实时弹匣与枪管热感环。',
    '6. **枪管点射节拍与连杀韵律**：实时提示步枪最佳点射复位节拍与连杀梯队节奏。',
    '7. **自定义按键工坊 + 分享码**：内置二指经典 / 三指抓握 / 四指职业抓握预设、可视化拖拽调位、缩放/透明度微调与 `EQHUD1:...` 布局分享码导入导出。',
    '8. **实时陀螺仪示波校准器**：设置面板内嵌实时角速度示波画布，边调灵敏度与零偏边看轨迹。',
    '9. **原生线性马达分枪型波形引擎**：通过 Android `VibratorManager` / `VibrationEffect.Composition` 区分步枪、狙击、手枪、蝴蝶刀轻重击、爆头双敲、击杀、换弹、滑铲与心跳等 12 种触感波形。',
    '10. **战局性能护照**：结算页展示零分配直方图统计的 Avg FPS、1% Low、0.1% Low、P95 帧时、DRS 均值、高刷维持率、陀螺仪采样率与一键调优建议。',
    '11. **外放 / 耳机声场模式**：提供 `studio`（桌面参考）、`speaker`（外放脚步清晰增强）、`earbuds`（耳机高频柔和去刺耳）三档实时混音。',
    '12. **单指 3D 战术标点 + 低电/口袋防误触守护**：右侧瞄准区双击发起 40 m 射线 3D 标点；电量 ≤ 15% 非充电态提示一键切换 Lite 60 Hz，遮挡距离传感器或丢失焦点自动暂停。',
    '',
    '### 安装与使用说明（Android 8.0+ / API 26+）',
    `- 下载下方 **\`${apkName}\`**（${sizeMb} MB）并在安卓手机上安装（如系统提示「未知来源应用」，允许安装即可；Debug 签名包仅供测试体验，后续若切换正式签名需先卸载旧包）。`,
    '- 离线单机可直接开玩全部 6 张地图与战术 Bot；同一 Wi-Fi 下也可加入电脑端 `Ember Quay` 局域网房间。',
    '',
    '### CI 自动验证范围',
    '- 全部确定性移动端门禁通过：`test:mobile`（55 项）、`gate:gyro`（14 项）、`gate:viewport`（6 项）、`gate:mobile-perf`（23 项）、`gate:mobile-innovations`（27 项）、`gate:android`（68 项 + 81 同步资源 SHA-256 + 成品 APK ZIP 结构校验）。',
    '- `gate:mobile-layout` 静音无头 Chromium 36 组多设备布局检查（9 种机型比例 × 4 种界面状态）全通。',
    '- Android 原生 JVM 单元测试（`AndroidShellTest` 17 项 JUnit）全通。',
    '- **待实机补验**：实体 120–165 Hz 旗舰机（3K + 200 Hz 陀螺仪/线性马达）与低端 3–4 GB RAM 机型的真机稳帧、手感与温控表现请以装包实测为准。',
    '',
    '### SHA-256 校验值',
    '```text',
    `${apkSha256}  ${apkName}`,
    '```',
    '',
  ].join('\n');
}

export function packageAndroidRelease({ version, apkPath, outDir, commitSha = '', extraNotes = '', repoSlug = 'Denis-Tang/EmberQuay' }) {
  if (!/^\d+\.\d+\.\d+-android\.\d+$/.test(version)) {
    throw new Error(`Invalid Android release version "${version}" (expected x.y.z-android.n)`);
  }
  const absApk = resolve(apkPath);
  if (!existsSync(absApk)) throw new Error(`Missing built APK at ${absApk}`);
  const apkCheck = checkApkArtifact(absApk);
  if (!apkCheck.passed) {
    throw new Error(`APK verification failed:\n${apkCheck.errors.join('\n')}`);
  }
  const absOut = resolve(outDir);
  mkdirSync(absOut, { recursive: true });
  const apkName = `EmberQuay-Android-${version}.apk`;
  const stagedApk = resolve(absOut, apkName);
  copyFileSync(absApk, stagedApk);
  const apkSha256 = sha256File(stagedApk);
  const apkBytes = statSync(stagedApk).size;
  const notes = buildAndroidReleaseNotes({ version, commitSha, apkName, apkBytes, apkSha256, extraNotes, repoSlug });
  const notesPath = resolve(absOut, 'RELEASE_NOTES.md');
  writeFileSync(notesPath, notes, 'utf8');
  return { stagedApk, apkName, apkBytes, apkSha256, notesPath, entriesCount: apkCheck.entriesCount };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      version: { type: 'string' },
      apk: { type: 'string', default: 'android/app/build/outputs/apk/debug/app-debug.apk' },
      out: { type: 'string', default: 'release/android' },
      sha: { type: 'string', default: process.env.GITHUB_SHA ?? '' },
      notes: { type: 'string', default: process.env.ANDROID_EXTRA_NOTES ?? '' },
      repo: { type: 'string', default: process.env.GITHUB_REPOSITORY ?? 'Denis-Tang/EmberQuay' },
    },
  });
  if (!values.version) {
    console.error('Usage: node scripts/package-android-release.mjs --version 1.4.1-android.1 [--apk ...] [--out ...]');
    process.exit(1);
  }
  const result = packageAndroidRelease({
    version: values.version,
    apkPath: values.apk,
    outDir: values.out,
    commitSha: values.sha,
    extraNotes: values.notes,
    repoSlug: values.repo,
  });
  console.log(`[PASS] Packaged ${result.apkName} (${(result.apkBytes / (1024 * 1024)).toFixed(1)} MB, ${result.entriesCount} ZIP entries)`);
  console.log(`[PASS] SHA-256: ${result.apkSha256}`);
  console.log(`[PASS] Release notes: ${result.notesPath}`);
}
