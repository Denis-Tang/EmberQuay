# Android 与移动端确定性放行门禁

本规范定义 Ember Quay Android 移动端的六项确定性门禁、9 组标准设备配置、陀螺仪坐标与零横滚约束、零拉伸视口与 HUD 布局约束、多点触控状态机与 LAN v4 协议兼容约束、120–165 Hz 高刷与 3K–Lite 动态分辨率（DRS）性能契约、12 项移动端 FPS 创新特性确定性契约，以及 Android 原生壳与 APK 产物校验规则。

这些门禁叠加在现有桌面与画面门禁之上，不放宽 [回归与舒缓门禁](regression-gates.md#视觉舒缓门禁) 的任何阈值：桌面 `16:9` 下视场角（`65°` / `48°` / `18°`）、相机零横滚（`camera.rotation.z === 0`）、鼠标线性转向与 `ultra`/`high`/`balanced`/`fast` 既有四档画质预算均保持逐位不变。所有本地无窗口浏览器布局验收必须遵守 [宿主机隔离规则](../AGENTS.md)，一律经 [silent-browser.mjs](../scripts/silent-browser.mjs) 运行，禁止触发原生 Pointer Lock。

## 1. 六项确定性门禁总览

| 门禁 | 校验入口 | 单元测试 | 执行层 | 阻断范围 |
|---|---|---|---|---|
| 陀螺仪瞄准门禁 | [gate-gyro.mjs](../scripts/gate-gyro.mjs) | [test-gyro-aim.mjs](../scripts/test-gyro-aim.mjs) | 纯 Node | 轴向映射错乱、相机产生横滚、静止漂移未校准、开镜突跳、非有限数污染、原生 `GyroBridge.java` 缺失 |
| 自适应视口与多设备布局门禁 | [gate-adaptive-viewport.mjs](../scripts/gate-adaptive-viewport.mjs)、[gate-mobile-layout.mjs](../scripts/gate-mobile-layout.mjs) | [test-adaptive-viewport.mjs](../scripts/test-adaptive-viewport.mjs) | 纯 Node + 静音无窗口 Chromium | 竖屏/折叠屏隧道视野、桌面 16:9 FOV 漂移、非等比拉伸、视模裁切、反射目标爆内存、安全区外裁切或 HUD 重叠 |
| 多点触控操控门禁 | [test-touch-controls.mjs](../scripts/test-touch-controls.mjs) | [test-touch-controls.mjs](../scripts/test-touch-controls.mjs) | 纯 Node | 摇杆量化与 LAN v4 失配、多指 `pointerId` 串扰、手枪连点丢失、ADS/蹲姿卡死、桌面误入触控、锁鼠路径破坏 |
| 移动端高刷、3K–Lite 与 DRS 性能门禁 | [gate-mobile-perf.mjs](../scripts/gate-mobile-perf.mjs) | [test-mobile-perf.mjs](../scripts/test-mobile-perf.mjs) | 纯 Node | 120–165 Hz 刷新率越界或锁 60 Hz、`ultra3k`/`lite` 档位与 `shadow: 0` 破坏、DRS 震荡/卡顿误降/温控内存未钳制、200 Hz 原生陀螺仪拉取失配、开火拖瞄/多指隔离/零分配热循环回退、双语性能遥测缺失 |
| 移动端 12 项 FPS 创新特性门禁 | [gate-mobile-innovations.mjs](../scripts/gate-mobile-innovations.mjs) | [test-mobile-innovations.mjs](../scripts/test-mobile-innovations.mjs) | 纯 Node | 屏息稳瞄阻尼/甩枪透传失真、甩腕误触或绕过冷却、探头/滑铲破坏 `camera.rotation.z === 0` 或穿墙、声源罗盘方位错乱/超限、瞬镜取消区失效、枪管热度/连杀与快捷标记异常、HUD 布局编码损坏、性能护照非零分配或误计暂停卡顿、移动端音频混音档位失配、双语 UI/低电横幅接线缺失 |
| Android 原生壳与打包门禁 | [gate-android.mjs](../scripts/gate-android.mjs) | [test-android-packaging.mjs](../scripts/test-android-packaging.mjs) | 纯 Node | Manifest 传感器/高采/震动权限与旋转重建缺陷、120–165 Hz 显示模式/ARR/温控内存/WebView LMK 缺失、`HapticEngine.java` 波形与电池/口袋保护缺失、WebView 路径遍历或越权跳转、`dist/` 与 `assets/web/` 哈希漂移、APK 核心条目缺失 |

> **实机验证边界**：命令行与无窗口门禁用于阻断数学、状态机、布局几何、动态分辨率滞回与打包回归，不能替代实体 Android 手机/平板上的硬件 120–165 Hz 面板刷新、200 Hz 陀螺仪延迟、玻璃多点触控手感、异形屏/折叠屏真实切换与移动 GPU 持续温控实测。

## 2. 九组标准设备配置矩阵

`src/adaptive-viewport.js` 导出冻结数组 `DEVICE_PROFILES`，作为纯 Node 视口数学测试与静音 Chromium DOM 布局审计的共同基准：

| # | 配置 ID | 视口 (CSS px) | 宽高比 | DPR | 触控 | 安全区 (上/右/下/左 px) | 验证重点 |
|---:|---|---:|---:|---:|:---:|---|---|
| 1 | `desktop-16x9` | `1280×720` | `1.778` (16:9) | `1` | 否 | `0 / 0 / 0 / 0` | 桌面 `16:9` 逐位保真（`65°/48°/18°`、无触控覆盖） |
| 2 | `phone-21x9-notch` | `915×412` | `2.221` (21:9) | `2.625` | 是 | `0 / 16 / 20 / 44` | 左侧非对称挖孔/刘海 + 底部手势条 |
| 3 | `phone-20x9-cutout` | `844×390` | `2.164` (20:9) | `3` | 是 | `0 / 47 / 21 / 47` | 双侧深安全区 + 矮横屏 HUD 避让 |
| 4 | `phone-16x9-compact` | `640×360` | `1.778` (16:9) | `2` | 是 | `0 / 0 / 0 / 0` | 最矮横屏下雷达、击杀徽章与开镜提示不裁切 |
| 5 | `tablet-4x3` | `1024×768` | `1.333` (4:3) | `2` | 是 | `24 / 0 / 16 / 0` | 窄于 `16:9` 的横屏平滑 Vert+ 视场补偿 |
| 6 | `foldable-inner` | `717×841` | `0.853` (~6:7) | `2.5` | 是 | `28 / 0 / 20 / 0` | 折叠屏内屏近似方屏比例 |
| 7 | `phone-portrait` | `390×844` | `0.462` (9:19.5) | `3` | 是 | `47 / 0 / 34 / 0` | 极端竖屏水平 FOV 下限、视模防裁切与反射上限 |
| 8 | `split-screen-narrow` | `420×412` | `1.019` (~1:1) | `2.5` | 是 | `0 / 0 / 16 / 0` | Android 分屏/自由窗口动态尺寸 |
| 9 | `ultrawide-32x9` | `1280×360` | `3.556` (32:9) | `2` | 是 | `0 / 32 / 16 / 32` | 极端超宽屏视模与 HUD 横向安全布局 |

## 3. 陀螺仪瞄准不变量

由 `src/gyro-aim.js`、`scripts/gate-gyro.mjs` 与 `scripts/test-gyro-aim.mjs` 共同强制：

- **默认参数（`GYRO_DEFAULTS`）**：`mode: 'always'`（合法模式 `GYRO_MODES = ['off', 'ads', 'always']`）、`sensitivity: 1.0`、`invertY: false`、`deadzoneRadPerSec: 0.015`、`maxRadPerSec: 12.0`、`maxDtSec: 0.05`、`maxStepRad: 0.45`、`calibrationSamples: 25`。
- **屏幕方向规范化（`normalizeScreenAngle`）**：将输入归约至 `0 | 90 | 180 | 270`（`-90 -> 270`、`-180 -> 180`、`360 -> 0`、非有限数回退 `90`）。
- **右手系轴向重映射（`remapGyroAxes(wx, wy, wz, screenAngle)`）**：
  - `0°`（竖屏）：`{ yawRate: wy, pitchRate: wx, rollRate: wz }`
  - `90°`（标准横屏，逆时针 90°，机身顶部朝左）：`{ yawRate: wx, pitchRate: -wy, rollRate: wz }`
  - `180°`（倒置竖屏）：`{ yawRate: -wy, pitchRate: -wx, rollRate: wz }`
  - `270°`（反向横屏，顺时针 90° / `-90°`，机身顶部朝右）：`{ yawRate: -wx, pitchRate: wy, rollRate: wz }`
  - 四个方向上物理行为一致：向右转机身恒输出负 `yawRate`（匹配 Three.js `YXZ`），向上抬起恒输出正 `pitchRate`（`invertY: false`），纯横滚（仅 `wz` 非零）输出严格 `0` 的 `yawRate` 与 `pitchRate`。
- **零横滚硬约束（`rollDelta === 0`）**：`consume()` 无论模式、武器或方向均恒返回 `rollDelta: 0`，与 [test-comfort-camera.mjs](../scripts/test-comfort-camera.mjs) 的地平线零倾斜约束保持一致。
- **静止零偏校准与死区**：`startCalibration(25)` 采集 25 帧静止样本求取均值偏置 `(bx, by, bz)`，校准完成后相同恒定漂移输出严格归零；低于 `0.015 rad/s` 的微噪声被死区抑制；超出死区后按 `sensitivity × adsMultiplier` 线性缩放（腰射 `1.0`、步枪/手枪开镜 `0.72`、狙击开镜 `0.30`），`invertY` 仅反转 `pitchDelta`。
- **模式门控与双路径一致**：
  - `mode === 'off'` 或 `mode === 'ads' && !aiming` 时，`consume()` 必须丢弃期间累计增量并返回零值，防止切入开镜瞬间跳镜头。
  - 原生路径 `pushNativeSample(wx, wy, wz, timestampNs)` 与浏览器 `pushDeviceMotion({ alpha, beta, gamma }, dtSec)`（`wx = beta·DEG`、`wy = gamma·DEG`、`wz = alpha·DEG`）对同一物理旋转产出弧度增量误差 `<= 1e-9`。
- **失效关闭与接线契约**：`NaN`/`Infinity`、倒退或非单调时间戳、长帧卡顿（`dt` 钳制至 `0.05s`）与异常角速度尖峰（单步钳制至 `0.45 rad`）均失效关闭；暂停、失焦或 `inputsOff()` 调用 `flush()`/`reset()` 清零增量与时间戳锚点。`src/controls.js` 持久化并钳制 `gyroMode` / `gyroSensitivity` / `gyroInvertY`，`src/ui.js` 与 `src/i18n.js` 提供中英双语设置项与校准入口，`src/main.js` 接入主视角、`ui.addScopeSway` 及 `__emberGyroPush` / `devicemotion` 桥接。

## 4. 零拉伸相机、视模与 HUD/CSS 不变量

由 `src/adaptive-viewport.js`、`scripts/gate-adaptive-viewport.mjs`、`scripts/test-adaptive-viewport.mjs` 与 `scripts/gate-mobile-layout.mjs` 共同强制：

- **自适应视场（`computeAdaptiveFov` / [sniper-scope.js](../src/sniper-scope.js)）**：
  - 当 `aspect >= 16/9 - 1e-6` 时，严格返回原始垂直视场（`65°` / `48°` / `18°`），且两参调用 `gameplayFov(weapon, aiming)` 与桌面基线逐位一致。
  - 当 `aspect < 16/9` 时，随 `aspect` 减小单调不降地平滑执行 Vert+ 扩展，腰射垂直视场封顶 `MAX_HIP_FOV = 94°`（开镜与狙击按同比例 `tanScale` 缩放），保证极端竖屏 `390×844`（`0.462`）下水平视场仍 `>= 52°`。
- **零拉伸绘制缓冲与分辨率预算**：在全部 9 组设备与全画质档位下，`backingWidth / backingHeight` 与视口 `width / height` 在整数取整容差内一致，总像素不超过 `drawingScale` 预算上限的 `1.03×`。
- **第一人称视模防裁切（`computeViewmodelFraming`）**：在 `16:9` 下保持桌面默认参数（步枪/狙击 `fov=51`、手枪 `fov=52`、蝴蝶刀 `fov=64`、`zPullback=0`）；在 `0.462` 竖屏至 `3.556` 超宽屏全程，`hipXScale` 将武器锚点约束在 `0.72 × halfFrustumWidthAtAnchorZ` 内，接入 `src/viewmodel.js`、`src/knife-viewmodel.js` 与 `src/pistol-showcase.js`。
- **平面反射竖屏上限（`computeReflectionTargetSize`）**：横屏（`aspect >= 1`）保留既有公式；竖屏（`aspect < 1`）同时约束 `max(width, height) <= cap` 并维持 `width / height ≈ aspect`，接入 `src/cyber-reflections.js`。
- **HTML / CSS / Resize 静态契约**：
  - [index.html](../index.html) 与 [armory.html](../armory.html) 声明 `viewport-fit=cover`。
  - [style.css](../src/style.css) 定义由 `env(safe-area-inset-*)` 与 `--eq-native-safe-*` 驱动的 `--eq-safe-top/right/bottom/left`，使用 `100dvh`/`100dvw`，在 `.game-canvas` 上设置 `touch-action: none`，并移除 `.eq-mcard-art svg` 的非等比压扁规则（禁止 `scaleY(.834)` / `scaleY(.69)`）。
  - [main.js](../src/main.js) 监听 `ResizeObserver`、`visualViewport` 与 `orientationchange`，同步视口布局属性与 `gameplayFov(..., camera.aspect)`，并修复 `session?.single` 首次挂载未缩放问题。
- **9 设备静音 DOM 布局审计（`scripts/gate-mobile-layout.mjs`）**：
  - 通过 [silent-browser.mjs](../scripts/silent-browser.mjs) 依次注入 9 组视口与 `--eq-native-safe-*`，经 `window.__emberLayoutAudit.setState('lobby' | 'hud' | 'scoped' | 'settings')` 校验真实 `getBoundingClientRect()`：
    1. 零横向溢出（`document.documentElement.scrollWidth <= window.innerWidth + 1`）。
    2. 所有可见 HUD 与触控控件位于安全区内（`[safeLeft - 1, w - safeRight + 1] × [safeTop - 1, h - safeBottom + 1]`）。
    3. 非嵌套 HUD 部件（`radar`、`clock`、`feed`、`status`、`loadout`、`kill-badge`、`notice`）与触控控件（`stick`、`fire`、`aim`、`jump`、`crouch`、`reload`、`weapons`、`pause`）两两零重叠。
    4. `.eq-mcard-art svg` 与 `.game-canvas` 无非等比形变（`scaleX === scaleY`，画布宽高比误差 `<= 1%`）。
    5. 移动触控配置下战斗按钮点击热区宽、高均 `>= 40px`。
  - 纯几何判定函数 `evaluateLayoutSnapshot(profile, state, snapshot)` 同时在 `scripts/test-adaptive-viewport.mjs` 中以正/反例（溢出、重叠、压扁）做无浏览器单测。

## 5. 多点触控操控与 LAN v4 协议不变量

由 `src/touch-controls.js` 与 [test-touch-controls.mjs](../scripts/test-touch-controls.mjs) 共同强制：

- **摇杆量化与 LAN v4 无缝兼容**：`quantizeStickToButtons(nx, ny)` 输出严格布尔 `{ forward, back, left, right, sprint }`，直接满足 [lan-movement.js](../src/lan-movement.js) 的 `LAN_INPUT_PROTOCOL = 4` 与 `validInputButtons()`，无需提升协议版本即可与现有 PC 房主联机。默认死区 `0.14`；仅当 `-ny >= 0.78 && Math.abs(nx) < 0.65` 时触发自动疾跑（大斜向抑制疾跑）；`NaN`/`Infinity` 失效关闭为全 `false`。
- **多指 `pointerId` 隔离**：虚拟摇杆、右侧滑屏转向与动作按键（`fire`、`aim`、`jump`、`crouch`、`reload`、`heavy`、`primary`、`pistol`、`knife`、`pause`、`scores`、`backpack`、`inspect`）按独立 `pointerId` 追踪；同时按住摇杆、滑屏转向、开火、跳跃时，释放或误触任意其他 `pointerId` 均不得中断摇杆或转向指针。
- **转向缩放与零横滚**：右滑产生负 `yawDelta`、下滑产生负 `pitchDelta`（除非 `invertY: true`），随 `touchSensitivity` 线性缩放，开镜倍率 `0.72`（步枪/手枪）与 `0.30`（狙击），`consumeLook()` 恒返回 `rollDelta: 0` 并在消费后清零。
- **战斗人机工程与生命周期**：
  - `fire` 按下同步置位 `holds.fire` 与单发边沿 `fireTap`（半自动手枪每次点击稳定击发，按住不重复触发）。
  - `aim` 默认切换模式（`adsToggle: true`）且每次按下发送 `aimTap`（适配狙击开镜切换）；换弹、切枪请求、`onWeaponChanged()`、`onDeath()` 与 `reset()` 自动清除触控开镜状态。
  - `crouch` 默认切换模式（`crouchToggle: true`）；`onDeath()` 与 `reset()` 自动解除蹲姿与开火保持。
- **环境识别与锁鼠解耦**：`isMobileTouchEnvironment(env)` 仅在 Android 壳（`emberAndroid.isAndroid()`）、`?touch=1`、`pointer: coarse` 或 `maxTouchPoints > 0 && mobileUa` 时返回 `true`（普通桌面及 Windows 触控笔记本必须返回 `false`）。[main.js](../src/main.js) 在触控/Android 入口直接经 `beginEntry()` 进场而跳过 `requestPointerLock`，保留桌面原样 `requestPointerLock({ unadjustedMovement: true })`，并将触控输入接入单机与 LAN 主循环及 `inputsOff()` 全量重置。

## 6. Android 原生壳、SensorManager 与 APK 一致性不变量

由 `android/`、`scripts/sync-android-web.mjs`、[gate-android.mjs](../scripts/gate-android.mjs) 与 [test-android-packaging.mjs](../scripts/test-android-packaging.mjs) 共同强制：

- **包名与版本对齐**：应用包名固定为 `io.github.denistang.emberquay`；`android/app/build.gradle` 的 `versionName` 与 [preview-builder.json](../desktop/preview-builder.json)（`extraMetadata.version`）或 [package.json](../package.json)（`version`）保持一致，`versionCode` 为正整数。
- **清单与生命周期保护（`AndroidManifest.xml`）**：
  - 声明 `android.hardware.sensor.gyroscope`、`INTERNET`、`ACCESS_NETWORK_STATE`、`android.permission.HIGH_SAMPLING_RATE_SENSORS`（Android 12+ / `targetSdk 35` 下开启 `>= 200 Hz` 陀螺仪必需）、`android:resizeableActivity="true"` 与 `@xml/network_security_config`（全局禁明文 `cleartextTrafficPermitted="false"`，仅限局域网/回环调试约束）。
  - `android:configChanges` 必须包含 `orientation`、`screenSize`、`screenLayout`、`smallestScreenSize`、`uiMode`、`density`，确保旋转、折叠展开与分屏缩放不销毁 WebView。
- **原生 Java 壳安全与桥接（`io.github.denistang.emberquay`）**：
  - `GyroBridge.java`：主用 `Sensor.TYPE_GYROSCOPE`，辅以 `Sensor.TYPE_GAME_ROTATION_VECTOR` 降级；在独立非 UI 线程 `HandlerThread` 上以 `5000 µs`（`200 Hz` / `getMinDelay()`）优先注册并带 `SecurityException -> SENSOR_DELAY_FASTEST -> SENSOR_DELAY_GAME` 逐级回退，在 `stop()`/`onPause()` 注销；提供原生样本累积器（`GyroAccumulator`，`drain()` 清零增量并保留时间戳锚点），拉取模式下零逐事件 `evaluateJavascript` 刷屏，同时保留 `__emberGyroPush` 回退路径；纯静态数学由 `AndroidShellTest.java` 在 JVM JUnit 验收。
  - `WebAssetHandler.java`：在 `https://appassets.androidplatform.net/` 下托管 `assets/web/`，保证 `/art/`、`/audio/`、ES 模块与 `localStorage` 与桌面一致；纯静态 `sanitizeAssetPath` 拒绝 `..`、`%2e`、`\`、空字节与冒号协议注入，覆盖 `.html`/`.js`/`.mjs`/`.css`/`.json`/`.svg`/`.png`/`.jpg`/`.webp`/`.wav` MIME 映射。
  - `MainActivity.java`：启用全屏挖孔适配（`LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES` 或 `ALWAYS`），读取 `WindowInsets`（`displayCutout` + `systemBars`）推送 CSS 像素安全区至 `__emberAndroidInsets`；经纯静态 `selectBestDisplayMode`、`getSupportedModes`、`preferredDisplayModeId` 与 `preferredRefreshRate` 解锁 `120–165 Hz` 显示模式（Android 15 关闭 ARR 省电降频 `setFrameRatePowerSavingsBalanced(false)` / `setRequestedFrameRate`，非高刷屏平滑回退 `90/60 Hz`）；监听 `onTrimMemory` / `onLowMemory`（推送 `__emberAndroidMemoryPressure`）与 `addThermalStatusListener`（推送 `__emberAndroidThermal`）；配置 WebView LMK/OOM 保护（`setRendererPriorityPolicy` + `onRenderProcessGone`）；关闭文件域访问（`setAllowFileAccess(false)`、`setAllowUniversalAccessFromFileURLs(false)`、`setAllowFileAccessFromFileURLs(false)`）；返回键经 `__emberAndroidBack` 交由游戏暂停/关弹窗；`onPause()`/`onResume()` 同步启停 `GyroBridge`；严格限制导航白名单为 `https://appassets.androidplatform.net/` 与私有 RFC1918/回环 `http://` LAN 地址（拒绝公网域名/IP、`file://`、`javascript:` 与含凭据 URL）。
  - `AndroidBridge.java`：暴露 12 个 `@JavascriptInterface` 方法：`isAndroid`、`getVersion`、`getGyroInfo`、`setGyroEnabled`、`recenterGyro`、`getSafeInsets`、`getScreenAngle`、`hapticTap`、`drainGyroDeltas`、`getDisplayInfo`、`setTargetRefreshRate`、`getDeviceTierInfo`。
- **同步资产与 APK 产物校验（[gate-android.mjs](../scripts/gate-android.mjs)）**：
  - `checkSyncedAssets(distDir, androidAssetsDir)` 校验 `dist/` 与 `android/app/src/main/assets/web/` 文件集合完全一致且逐文件 SHA-256 相等（缺文件、残留旧文件或 1 字节篡改均失败）。
  - `checkApkArtifact(apkPath)` 以零外部依赖纯 Node `Buffer` 解析 ZIP Central Directory，强检 `AndroidManifest.xml`、`classes.dex`、`assets/web/index.html`、至少一个 `assets/web/assets/*.js`、`assets/web/art/...` 与 `assets/web/audio/...` 存在。

## 7. 120–165 Hz 高刷、3K–Lite 画质、DRS、200 Hz 陀螺仪与 Pro 触控不变量

由 [render-budget.js](../src/render-budget.js)、[controls.js](../src/controls.js)、[gyro-aim.js](../src/gyro-aim.js)、[touch-controls.js](../src/touch-controls.js)、[high-quality-composite.js](../src/high-quality-composite.js)、[main.js](../src/main.js)、[ui.js](../src/ui.js)、[i18n.js](../src/i18n.js) 以及 [gate-mobile-perf.mjs](../scripts/gate-mobile-perf.mjs) 与 [test-mobile-perf.mjs](../scripts/test-mobile-perf.mjs) 共同强制：

- **3K–Lite 画质预算矩阵（[render-budget.js](../src/render-budget.js)）**：
  - 既有四档 `ultra`、`high`、`balanced`、`fast` 所有字段与既有 `pickAutoQuality` 基线保持逐位不变。
  - 新增旗舰上限档 `ultra3k`：`pixelLimit = 3072 * 1728`（`5,308,416 px`）、`minDpr >= 1.5`、`maxDpr = 3`、`shadow = 4096`、`anisotropy = 16`、`composite = true`、定义 `ao` 与 `reflection`（`scale <= 0.75`、`cap <= 1920`、`samples <= 2`），提供中文 `label` 与无 CJK 的 `enLabel`。
  - 新增低端省电档 `lite`：`pixelLimit <= 960 * 540`（`518,400 px`）、`minDpr <= 0.55`、`maxDpr <= 0.85`、`shadow = 0`、`tick = 0`、`anisotropy >= 4`（满足 [gate-map-art.mjs](../scripts/gate-map-art.mjs) 最小各向异性约束）、`composite = false`、`ao = null`、`reflection = null`，提供中文 `label` 与无 CJK 的 `enLabel`。
  - 扫描材质策略（`SCANNED_MATERIAL_PRESETS` 或 `usesScannedMaterials(preset)`）：仅对 `'ultra'` 与 `'ultra3k'` 返回 `true`，对 `'high'`、`'balanced'`、`'fast'`、`'lite'` 返回 `false`。
  - `shadow: 0` 安全关闭：[main.js](../src/main.js) 的 `applyQuality()` 在 `config.shadow <= 0` 时关闭 `renderer.shadowMap.enabled = false` 与 `sun.castShadow = false` 并释放阴影贴图，绝不调用 `mapSize.set(0, 0)`；恢复正阴影档位时重新开启并重建阴影缓冲。
- **120–165 Hz 高刷节拍与零分配刷新率检测**：
  - 导出常量 `HRR_MIN_HZ = 120`、`HRR_MAX_HZ = 165` 与冻结数组 `FRAME_RATE_OPTIONS = ['full', '165', '144', '120', '90', '60', 'half']`。
  - `targetFpsForSetting(setting, displayRefreshHz)` 为全部 7 项设置返回有效正数值目标帧率，非法输入失效关闭。
  - `resolveRefreshRateTarget({ supportedHz, requestedHz, minHrrHz = 120, maxHrrHz = 165 })`：自动模式下选取 `[119.5, 165.5]` 内最高模式（如 `[60, 120, 240] -> 120`，永不超过 `165.5 Hz`），非高刷屏平滑回退 `90/60 Hz`；显式 `requestedHz` 钳制至 `[30, 165]` 并匹配最近支持模式。
  - `effectiveShadowTick(baseTick, refreshMs)`：`baseTick <= 0` 返回 `0`，否则按 `Math.max(baseTick, Math.round(baseTick * Math.max(1, (1000 / 60) / Math.max(4, refreshMs))))` 随刷新率缩放（`60 Hz` 保持 `baseTick`、`120 Hz` 翻倍、`165 Hz` 缩放约 `2.75×`）。
  - `renderDue({ mode, sinceLastMs, frameDivisor, refreshMs, targetFps })`：`targetFps == null` 时保持既有逻辑；对局内且 `targetFps > 0` 时，若显示器 `refreshMs >= 1000 / targetFps - 0.35` 直接渲染，否则按 `sinceLastMs >= 1000 / targetFps - 1` 控帧。
  - [main.js](../src/main.js) 使用 `Float64Array` 环形缓冲统计 rAF 帧间隔，禁止在 165 Hz 主循环中执行 `rafIntervals.shift()`。
- **硬件分级自动画质（`pickHardwareAutoQuality(deviceInfo)`）**：
  - 返回 `{ tier: 'low' | 'mid' | 'flagship', quality, maxQuality, targetHz, drsFloor }`：
    - 低端机（如 `3 GB` 低内存 / `Adreno 610` / `Mali-G52` / 省电模式 `powerSave: true`）→ `tier: 'low'`、`quality: 'lite'`、`drsFloor <= 0.60`。
    - 中端机（如 `6 GB` / `Adreno 650` / `120 Hz`）→ `tier: 'mid'`、`quality: 'balanced'`、`targetHz: 120`。
    - 旗舰机（如 `12 GB` / `Adreno 830` / `165 Hz`）→ `tier: 'flagship'`、`maxQuality: 'ultra3k'`、`targetHz` 处于 `[120, 165]`。
- **无卡顿动态分辨率缩放（DRS）与温控/内存联动**：
  - 冻结阶梯 `DRS_SCALE_LADDER = [1.0, 0.9, 0.8, 0.72, 0.65, 0.55]`。
  - `createDrsController(options)` 提供 `{ sample, setTargetFps, setEnabled, setMemoryPressure, setThermalStatus, reset, getState }`：
    - `120 Hz`（`8.0 ms`）与 `165 Hz`（`5.8 ms`）稳态达标帧恒锁定 `scale === 1.0`。
    - 持续 GPU 过载（`120 Hz` 下 `11.5 ms` 或 `165 Hz` 下 `8.5 ms`）按 `downHoldMs` / `downCooldownMs` 每次至多降 1 阶，绝不低于 `minScale`。
    - 非对称滞回恢复：短暂 `500 ms` 余量禁止反弹震荡；持续余量（`< 0.78 * targetMs` 且持续 `>= 3000 ms`）按 `upCooldownMs` 每冷却期平稳升 1 阶。
    - 尖峰与异常隔离：单帧 `400 ms` 暂停/恢复卡顿不得触发误降，`NaN`/负数 `frameMs` 失效关闭。
    - 温控与内存即时钳制：`setThermalStatus(>= 2)`（MODERATE）即时限制 `scale <= 0.80` 且 `recommendedMaxHz <= 120`；`>= 3`（SEVERE）即时限制 `scale <= 0.65`、`shedHeavyPasses: true`、`recommendedMaxHz <= 90`；`setMemoryPressure(>= 15)`（CRITICAL）即时限制 `scale <= 0.55` 且 `shedHeavyPasses: true`；压力均归 `0` 时完整清除。
  - [main.js](../src/main.js) 提供轻量 `applyRenderScale()` 与 `__emberAndroidThermal` / `__emberAndroidMemoryPressure` 桥接，[high-quality-composite.js](../src/high-quality-composite.js) 的 `setSize()` 对同尺寸调用提前返回（零 FBO 重建）。
- **200+ Hz 原生陀螺仪批量拉取（[gyro-aim.js](../src/gyro-aim.js)）**：
  - `pushNativeDelta(dx, dy, dz, dtSec, count, screenAngle)` 强制标记 `source: 'native'` 与 `available: true`，在 0°/90°/180°/270° 四个方向上与等量 `pushNativeSample` 产出误差 `< 1e-9 rad`，支持静止零偏校准、死区抑制、速率/步长/卡顿钳制，并严格保证 `Object.is(rollDelta, 0)`；[main.js](../src/main.js) 每帧经 `emberAndroid?.drainGyroDeltas?.()` 拉取接入。
- **Pro 级触控体验、游戏内触觉与双语遥测**：
  - [touch-controls.js](../src/touch-controls.js) 在不修改 `TOUCH_DEFAULTS` 的前提下导出冻结对象 `TOUCH_PRO_DEFAULTS`，新增 `onActionMove` 支持开火键按住拖动瞄准（`3 px` 初始防抖死区：`2 px` 点按微抖输出严格 `0`，`25 px` 拖动平滑追踪且不丢 `holds.fire`），并严格执行多指爪式隔离（不抢占已有 `lookZone` 指针，新落下的 `lookZone` 指针平稳接管视角且不中断 `holds.fire`）；导出零分配标量 `getHold(action)` 与 `getHolds()[action]` 逐项等价；叠加 `.eq-touch-move-zone` 左侧浮动摇杆热区。
  - [controls.js](../src/controls.js) 持久化 `frameRate`（全 7 档）与 `dynamicResolution`、`fireDragAim`、`floatingStick`、`haptics`；[main.js](../src/main.js) 将 `hapticTap` 接入开火/命中/爆头/击杀/换弹/切枪等对局事件；[ui.js](../src/ui.js) 与 [i18n.js](../src/i18n.js) 提供中英双语设置项及 `.eq-fps` 实时性能遥测胶囊（FPS / 目标 Hz / DRS % / 画质档位）。

## 8. 移动端 12 项 FPS 创新特性与确定性放行不变量

由 `src/mobile-innovations.js`、`src/acoustic-compass.js`、`src/hud-customizer.js`、`src/perf-passport.js`、[audio.js](../src/audio.js)、[controls.js](../src/controls.js)、[touch-controls.js](../src/touch-controls.js)、[ui.js](../src/ui.js)、[i18n.js](../src/i18n.js)、[style.css](../src/style.css)、[main.js](../src/main.js)、`HapticEngine.java` 以及 [gate-mobile-innovations.mjs](../scripts/gate-mobile-innovations.mjs)、[test-mobile-innovations.mjs](../scripts/test-mobile-innovations.mjs)、[gate-android.mjs](../scripts/gate-android.mjs) 与 [test-android-packaging.mjs](../scripts/test-android-packaging.mjs) 共同强制：

1. **#1 陀螺仪微抖稳瞄与狙击屏息锁稳（`createGyroStabilizer` / `src/mobile-innovations.js`）**：
   - 暴露 `{ process({ yawDelta, pitchDelta, dtSec, aiming, weapon, focusHeld, enabled }), getState(), reset() }`。
   - 开镜/ADS 下持续低速手抖（`|rate| < tremorThreshold` 持续 `>= 180 ms` 或 `focusHeld === true`）平滑激活 `breathFocus`（`0..1`），将微抖振幅衰减 `>= 50%`；快速甩枪（`|rate| > 0.45 rad/s`）必须按 `>= 95%` 1:1 线性透传，绝不拖尾延迟。
   - 全程强制返回精确 `+0` 的 `rollDelta`（`Object.is(rollDelta, 0)`），并对 `NaN`/`Infinity`/`dtSec <= 0` 失效关闭。
2. **#2 动能甩腕手势与零横滚陀螺仪侧身探头（`createKineticGestureRecognizer` & `createGyroPeekController` / `src/mobile-innovations.js`）**：
   - **#2a/2b 甩腕手势识别**：仅当 `alive && enabled` 且出现持续 `>= 45 ms` 的干脆急甩（`|rollRate| >= 3.2 rad/s`）时触发：非满非空弹匣输出 `{ gesture: 'reload' }`，空弹且非手枪（`magEmpty && weapon !== 'pistol'`）或双甩输出 `{ gesture: 'quickSidearm' }`。
   - **严格防误触**：温和瞄准倾斜（`|rollRate| <= 1.8 rad/s`）、单帧 `1 ms` 传感器毛刺、禁用/阵亡态、以及 `650 ms` 不应期冷却窗口内一律输出 `{ gesture: null }`。
   - **#2c 舒适零横滚探头**：开镜下持续温和滚转（`|rollRad| > 0.14 rad`）平滑产出水平偏移 `lateralOffset ∈ [-0.26, 0.26] m`，并经碰撞回调 `canOccupyOffset(offset)` 严密钳制（绝不穿墙）；切回腰射、禁用或阵亡时平滑归零；**全程严格保证 `cameraRoll === +0`**（不倾斜视平线，守住视觉舒缓红线）。
3. **#3 360° 声源方向罗盘（`createAcousticCompass` / `src/acoustic-compass.js`）**：
   - 暴露 `{ pushEvent({ sourceX, sourceZ, listenerX, listenerZ, listenerYaw, kind, occluded, distance, nowMs }), getArcs(nowMs), clear() }`。
   - 按 Three.js `player.yaw` 坐标约定（前向 `(-sin(yaw), -cos(yaw))`、右向 `(cos(yaw), -sin(yaw))`）计算精确相对方位角 `bearingRad ∈ (-π, π]`（正前 `0`、正右 `+π/2`、正左 `-π/2`、正后 `+π`）。
   - 支持 `'footstep' | 'gunshot' | 'reload'` 三类声源，随 `distance` 与 `occluded` 平滑衰减透明度与弧宽，在约 `900–1400 ms` TTL 内自然淡出并自动过期，并发弧段严格封顶 `<= 6`（拒绝频闪杂乱）并对非有限数失效关闭。
4. **#4 冲刺战术滑铲（`createTacticalSlideController` / `src/mobile-innovations.js`）**：
   - 暴露 `{ tryStart({ sprinting, speed, grounded, crouchPressed, alive, enabled, nowMs }), step({ dtSec, grounded, jumpPressed, alive, moveDirX, moveDirZ }), cancel(), reset(), getState() }`。
   - 仅当 `enabled && alive && grounded && sprinting && speed >= 5.2 && crouchPressed` 且满足 `>= 900 ms` 冷却时触发；滑铲持续约 `0.52 s`，速度由 `~8.4 m/s` 单调衰减至 `~3.4 m/s`，强制 `crouchWeight: 1` 与 `cameraRoll: 0`。
   - 滑铲中途按下跳跃（`jumpPressed`）干净结束滑铲并返还安全封顶的 `slideHopBoost ∈ (1.0, 1.18]`；到期、离地、阵亡、`cancel()` 或 `reset()` 均干净释放。
5. **#5 狙击松手即射瞬镜与开火环/取消环（`createQuickScopeController` / `src/mobile-innovations.js` & [touch-controls.js](../src/touch-controls.js)）**：
   - **#5a 状态机**：狙击枪启用且存活时，`onFireDown` 进入 `scoping: true`（`wantAim: true, fireTap: false`）；在常规区松手输出 `{ fireTap: true, cancelled: false }`；拖出 `cancelZoneRadius`（`>= 72 px`）进入取消区（`inCancelZone: true`）后松手输出 `{ fireTap: false, cancelled: true }` 安全取消不浪费子弹；非狙击武器或关闭该选项直接 `passthrough: true`。
   - **#5b 触控视觉环**：[touch-controls.js](../src/touch-controls.js) 在开火键内叠加弹药/枪管热度环与狙击取消区环，并由 [style.css](../src/style.css) 提供样式定义。
6. **#6 枪管热度与连杀超频遥测（`createBarrelHeatTracker` / `src/mobile-innovations.js`）**：
   - 暴露 `{ onShot({ weapon, nowMs }), onKill({ nowMs, headshot }), step(dtSec, nowMs), reset(), getState() }`。
   - 跟踪归一化枪管热度 `heat ∈ [0, 1]`、最佳点射复位节拍 `tapReady`、连杀计数 `streak` 与阶梯 `streakTier`（`none | double | triple | quad | unstoppable`），随 `step(dtSec, nowMs)` 平滑冷却且无突跳闪烁。
7. **#7 交互式自定义 HUD 布局工坊（`src/hud-customizer.js`、[touch-controls.js](../src/touch-controls.js)、[ui.js](../src/ui.js)）**：
   - 冻结导出 9 项控件清单 `HUD_CONTROL_IDS = ['stick', 'fire', 'aim', 'jump', 'crouch', 'reload', 'heavy', 'weapons', 'pause']` 与三套预设 `HUD_LAYOUT_PRESETS`（`'2-finger'`、`'3-finger-claw'`、`'4-finger-pro'`）。
   - `clampControlBox(box, viewport, safeInsets)` 严格将控件框钳制在 `[safeLeft, w - safeRight] × [safeTop, h - safeBottom]` 安全区内；`sanitizeHudLayout(raw)` 钳制每键 `dx/dy`、`scale ∈ [0.8, 1.4]`、`opacity ∈ [0.35, 1.0]` 并剔除未知/原型污染键。
   - `encodeHudLayoutCode(layout)` 生成 `'EQHUD1:'` 前缀分享码，`decodeHudLayoutCode(code)` 无损往返并对损坏、越权或超长编码一律返回 `null`；`loadHudLayout` / `saveHudLayout` 在 Node 与浏览器存储异常下均安全降级。
8. **#8 实时陀螺仪曲线校准器（[ui.js](../src/ui.js)、[style.css](../src/style.css)、[main.js](../src/main.js)）**：
   - 在设置面板中提供独立 `<canvas>` 实时陀螺仪轨迹与稳瞄/死区可视化，与雷达画布严格区分并接入中英双语标签。
9. **#9 线性马达波形触觉引擎（`HapticEngine.java`、[gate-android.mjs](../scripts/gate-android.mjs)、[main.js](../src/main.js)）**：
   - Android 清单声明 `android.permission.VIBRATE`；`HapticEngine.java` 基于 API 30+ `VibrationEffect.Composition`（`PRIMITIVE_CLICK` / `PRIMITIVE_THUD` / `PRIMITIVE_TICK`）与 API 31+ `VibratorManager`（平滑回退 API 26–30 `Vibrator` / `performHapticFeedback`），并通过纯静态 `buildWaveformSpec(kind, intensity)` 由 JVM JUnit 验收 12 种武器与战斗触觉签名（含爆头双击、狙击重击与非法/零强度失效关闭）。
10. **#10 对局性能护照（`createPerfPassport` / `src/perf-passport.js` & [ui.js](../src/ui.js)）**：
    - 使用固定长度 `Uint32Array` 零分配帧时直方图（严禁每帧向动态数组追加），拒绝 `NaN`/负数/`> 500 ms` 暂停跳帧。
    - `summarize({ quality, deviceTier, mapId })` 产出 `frames`、`avgFps`、`low1Fps`（1% Low）、`low01Fps`（0.1% Low）、`p95Ms`、`avgDrsPct`、`hzHoldPct`、`gyroHz`、`peakThermal`、评级 `grade`（`'S+' | 'S' | 'A' | 'B' | 'C'`）及可执行优化建议键 `adviceKey`（`low1Fps < targetHz * 0.85` 或 `peakThermal >= 2` 时建议降档/控温），展示于对局结算卡片。
11. **#11 移动端音频混音档位（[audio.js](../src/audio.js)）**：
    - 冻结导出 `AUDIO_PROFILES = ['studio', 'speaker', 'earbuds']`、纯函数 `getAudioProfileConfig(profile)`（返回 `{ presenceGainDb, lowCutHz, highShelfDb, compressorRatio, stereoWidth }`：`studio` 为 `0 dB` 中性基线、`speaker` 增强脚步临场感 `presenceGainDb > 0` 且低切 `lowCutHz >= 120`、`earbuds` 柔化高频 `highShelfDb < 0`）以及控制器方法 `audio.setProfile(profile)`。
12. **#12 战术快捷标记与低电/口袋自动保护（`createTacticalPingTracker` / `src/mobile-innovations.js`、[ui.js](../src/ui.js)、[main.js](../src/main.js) & Android `MainActivity.java`）**：
    - **#12a 战术快捷标记**：最多保留 3 枚活跃标记，记录取整距离（米）与 `6000 ms` 生命周期比 `lifeRatio`（`1 -> 0`），自动过期并拒绝非有限坐标。
    - **#12b 低电横幅与口袋自动暂停**：原生壳监听 `ACTION_BATTERY_CHANGED` / `BatteryManager` 推送 `window.__emberAndroidBattery` 并在 UI 呈现双语低电省电提示横幅；结合 `onWindowFocusChanged` 与 `Sensor.TYPE_PROXIMITY` 在装进口袋或失焦时自动触发安全暂停。
- **持久化、双语与零横滚总检（[gate-mobile-innovations.mjs](../scripts/gate-mobile-innovations.mjs)）**：
  - [controls.js](../src/controls.js) 完整持久化并校验 `gyroBreathFocus`、`kineticGestures`、`gyroPeekLean`、`tacticalSlide`、`sniperReleaseFire`、`acousticCompass`、`audioProfile`、`hudPreset` 八项配置；[i18n.js](../src/i18n.js) 保持全部创新项中英双语键 100% 对等且 `en` 字典零 CJK；[main.js](../src/main.js) 完整接入全部 12 项创新并静态强检所有 `camera.rotation.set(..., 0)` 与 `camera.rotation.z` 绝不引入非零横滚。

## 9. 本地命令与 CI 接线

日常在宿主机执行轻量确定性检查（不触发全量 SwiftShader 渲染）：

```bash
npm run test:mobile         # 运行全部移动端/Android 确定性单测与静态门禁
npm run gate:gyro           # 校验陀螺仪模块、设置持久化、双语 UI 与 GyroBridge.java 契约
npm run gate:viewport       # 校验 viewport-fit=cover、安全区 CSS、零压扁与视口/视模/反射接线
npm run gate:android        # 校验 Android 工程结构、清单、WebView 安全、HapticEngine/电池口袋保护与版本同步
npm run gate:mobile-layout  # 经 scripts/silent-browser.mjs 静音审计全部 9 组设备 DOM 布局
```

补充定向调试与产物核验命令：

```bash
node scripts/gate-mobile-perf.mjs                   # 校验 120-165 Hz / 3K-Lite / DRS / 200 Hz 陀螺仪 / Pro 触控源码契约
node --test scripts/test-mobile-perf.mjs            # 运行高刷、3K-Lite、DRS、200 Hz 陀螺仪与 Pro 触控确定性单测
node scripts/gate-mobile-innovations.mjs            # 校验 12 项移动端 FPS 创新特性源码契约与相机零横滚红线
node --test scripts/test-mobile-innovations.mjs     # 运行全部 12 项移动端 FPS 创新特性确定性单测与反例自测
node --test scripts/test-touch-controls.mjs         # 单独运行多点触控与 LAN v4 协议单测
node scripts/gate-android.mjs --synced              # 核对 dist/ 与 android/app/src/main/assets/web/ 的 SHA-256 一致性
node scripts/gate-android.mjs --apk <apk-path>      # 纯 Node 解析 APK ZIP Central Directory 核验必含条目
```

所有新增 `scripts/test-*.mjs` 须接入 `scripts/test-regression.mjs` 或 `package.json` 的 `test:gates`，以满足 [repo-guards.mjs](../scripts/repo-guards.mjs) 的 `checkTestWiring` 强检并在 PR CI 中自动运行。
