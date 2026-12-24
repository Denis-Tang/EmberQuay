// Deterministic unit & contract tests for scripts/gate-android.mjs:
// asset path sanitization, navigation origin allowlist, dist<->assets SHA-256 parity,
// pure-Node APK ZIP inspection, adversarial Android project checks, and live repo gate.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ANDROID_PACKAGE_ID,
  REQUIRED_HAPTIC_KINDS,
  checkAndroidProject,
  checkApkArtifact,
  checkSyncedAssets,
  isAllowedAndroidOrigin,
  parseZipCentralDirectory,
  sanitizeAndroidAssetPath,
} from './gate-android.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../..');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Build a minimal valid store-only (method 0) ZIP archive in pure Node Buffer.
 * Optional `signingBlockBytes` simulates an APK Signing Scheme v2/v3 block placed
 * between Local File entries and the Central Directory.
 */
function buildSyntheticZip(entries, { comment = '', signingBlockBytes = 0 } = {}) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const [name, rawData] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.isBuffer(rawData) ? rawData : Buffer.from(String(rawData ?? ''), 'utf8');
    const crc = crc32(dataBuf);

    // Local File Header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(0, 8); // method 0 (store)
    lfh.writeUInt16LE(0, 10); // mod time
    lfh.writeUInt16LE(0, 12); // mod date
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(dataBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra len
    localParts.push(lfh, nameBuf, dataBuf);

    // Central Directory File Header (46 bytes + name)
    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0);
    cdfh.writeUInt16LE(20, 4); // version made by
    cdfh.writeUInt16LE(20, 6); // version needed
    cdfh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdfh.writeUInt16LE(0, 10); // method 0
    cdfh.writeUInt16LE(0, 12);
    cdfh.writeUInt16LE(0, 14);
    cdfh.writeUInt32LE(crc, 16);
    cdfh.writeUInt32LE(dataBuf.length, 20);
    cdfh.writeUInt32LE(dataBuf.length, 24);
    cdfh.writeUInt16LE(nameBuf.length, 28);
    cdfh.writeUInt16LE(0, 30); // extra len
    cdfh.writeUInt16LE(0, 32); // comment len
    cdfh.writeUInt16LE(0, 34); // disk number start
    cdfh.writeUInt16LE(0, 36); // internal attrs
    cdfh.writeUInt32LE(0, 38); // external attrs
    cdfh.writeUInt32LE(offset, 42); // relative offset of local header
    cdParts.push(cdfh, nameBuf);

    offset += lfh.length + nameBuf.length + dataBuf.length;
  }

  const padding = signingBlockBytes > 0 ? Buffer.alloc(signingBlockBytes, 0x41) : Buffer.alloc(0);
  const cdOffset = offset + padding.length;
  const cdBuf = Buffer.concat(cdParts);
  const commentBuf = Buffer.from(comment, 'utf8');

  // End of Central Directory (22 bytes + comment)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(commentBuf.length, 20);

  return Buffer.concat([...localParts, padding, cdBuf, eocd, commentBuf]);
}

function writeTree(rootDir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(rootDir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
}

function makeValidAndroidRepoFiles() {
  return {
    'package.json': JSON.stringify({ name: 'ember-quay', version: '1.4.3' }),
    'desktop/preview-builder.json': JSON.stringify({
      extraMetadata: { version: '1.4.1-preview.19' },
    }),
    'android/settings.gradle': `rootProject.name = "EmberQuay"\ninclude ':app'\n`,
    'android/build.gradle': `plugins { id 'com.android.application' version '8.5.0' apply false }\n`,
    'android/gradle.properties': `org.gradle.jvmargs=-Xmx2048m\n`,
    'android/app/build.gradle': `
plugins {
  id 'com.android.application'
}
android {
  namespace "${ANDROID_PACKAGE_ID}"
  compileSdk 35
  defaultConfig {
    applicationId "${ANDROID_PACKAGE_ID}"
    minSdk 26
    targetSdk 35
    versionCode 1040119
    versionName "1.4.1-preview.19"
  }
}
`,
    'android/app/src/main/AndroidManifest.xml': `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
  <uses-permission android:name="android.permission.HIGH_SAMPLING_RATE_SENSORS" />
  <uses-permission android:name="android.permission.VIBRATE" />
  <uses-feature android:name="android.hardware.sensor.gyroscope" android:required="false" />
  <application
      android:networkSecurityConfig="@xml/network_security_config"
      android:resizeableActivity="true">
    <activity
        android:name=".MainActivity"
        android:exported="true"
        android:resizeableActivity="true"
        android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|uiMode|density">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
  </application>
</manifest>
`,
    'android/app/src/main/res/xml/network_security_config.xml': `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">localhost</domain>
  </domain-config>
</network-security-config>
`,
    'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java': `
package ${ANDROID_PACKAGE_ID};

import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.webkit.WebView;

public class GyroBridge {
  private static final int TARGET_SAMPLING_PERIOD_US = 5000;
  private SensorManager sensorManager;
  private WebView webView;
  private HandlerThread sensorThread;
  private Handler sensorHandler;
  private final Object accumLock = new Object();
  private final GyroAccumulator accumulator = new GyroAccumulator();
  private volatile boolean pullMode = true;

  public static final class GyroAccumulator {
    private double dx = 0.0;
    private double dy = 0.0;
    private double dz = 0.0;
    private double dtSec = 0.0;
    private int count = 0;
    private long lastTsNs = 0L;

    public void add(double wx, double wy, double wz, long tsNs, int angle) {
      if (lastTsNs > 0L && tsNs > lastTsNs) {
        double dt = Math.min((tsNs - lastTsNs) * 1e-9, 0.05);
        dx += wx * dt;
        dy += wy * dt;
        dz += wz * dt;
        dtSec += dt;
      }
      lastTsNs = tsNs;
      count += 1;
    }

    public String drain() {
      if (count == 0) return "";
      String out = "{\\"dx\\":" + dx + ",\\"dy\\":" + dy + ",\\"dz\\":" + dz + ",\\"dt\\":" + dtSec + ",\\"count\\":" + count + ",\\"ts\\":" + lastTsNs + "}";
      dx = 0.0;
      dy = 0.0;
      dz = 0.0;
      dtSec = 0.0;
      count = 0;
      return out;
    }

    public void reset() {
      dx = 0.0;
      dy = 0.0;
      dz = 0.0;
      dtSec = 0.0;
      count = 0;
      lastTsNs = 0L;
    }
  }

  public void start() {
    Sensor primary = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
    Sensor fallback = sensorManager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR);
    Sensor active = primary != null ? primary : fallback;
    sensorThread = new HandlerThread("EmberGyroSensor");
    sensorThread.start();
    sensorHandler = new Handler(sensorThread.getLooper());
    int minDelay = active != null ? active.getMinDelay() : 0;
    int periodUs = minDelay > 0 ? Math.max(minDelay, TARGET_SAMPLING_PERIOD_US) : TARGET_SAMPLING_PERIOD_US;
    try {
      sensorManager.registerListener(null, active, periodUs, 0, sensorHandler);
    } catch (SecurityException err) {
      sensorManager.registerListener(null, active, SensorManager.SENSOR_DELAY_GAME, sensorHandler);
    }
  }

  public void stop() {
    sensorManager.unregisterListener(null);
    if (sensorThread != null) {
      sensorThread.quitSafely();
      sensorThread = null;
    }
    synchronized (accumLock) {
      accumulator.reset();
    }
  }

  public String drainGyroDeltas() {
    synchronized (accumLock) {
      return accumulator.drain();
    }
  }

  public static double[] computeAngularVelocityFromQuaternion(float[] prev, float[] curr, double dtSec) {
    return new double[] { 0.0, 0.0, 0.0 };
  }

  public void onSensorChanged(SensorEvent event) {
    if (event == null || event.values == null) return;
    dispatchSample(event.values[0], event.values[1], event.values[2], event.timestamp);
  }

  private void dispatchSample(double wx, double wy, double wz, long ts) {
    synchronized (accumLock) {
      accumulator.add(wx, wy, wz, ts, 90);
    }
    if (pullMode) {
      return;
    }
    String js = "window.__emberGyroPush && window.__emberGyroPush(" + wx + "," + wy + "," + wz + "," + ts + ");";
    evaluateJs(js);
  }

  private void evaluateJs(String js) {
    if (webView != null) {
      webView.evaluateJavascript(js, null);
    }
  }
}
`,
    'android/app/src/main/java/io/github/denistang/emberquay/WebAssetHandler.java': `
package ${ANDROID_PACKAGE_ID};

import java.net.URLDecoder;

public class WebAssetHandler {
  public static final String APP_ORIGIN = "https://appassets.androidplatform.net/";
  private static final String ASSET_ROOT = "web/";

  public static String sanitizeAssetPath(String rawPath) {
    if (rawPath == null || !rawPath.startsWith("/")) return null;
    String lower = rawPath.toLowerCase();
    if (lower.contains("..") || lower.contains("%2e") || lower.contains("%5c") || lower.contains("%00") || rawPath.contains("\\\\") || rawPath.indexOf('\\0') >= 0 || rawPath.contains(":")) {
      return null;
    }
    if ("/".equals(rawPath)) return "index.html";
    return rawPath.substring(1);
  }

  public static String mimeTypeFor(String path) {
    if (path.endsWith(".html")) return "text/html";
    if (path.endsWith(".js")) return "application/javascript";
    if (path.endsWith(".mjs")) return "application/javascript";
    if (path.endsWith(".css")) return "text/css";
    if (path.endsWith(".json")) return "application/json";
    if (path.endsWith(".svg")) return "image/svg+xml";
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".jpg")) return "image/jpeg";
    if (path.endsWith(".webp")) return "image/webp";
    if (path.endsWith(".wav")) return "audio/wav";
    return "application/octet-stream";
  }

  public static boolean isAllowedOrigin(String url) {
    if (url.startsWith("https://appassets.androidplatform.net/")) return true;
    // RFC1918 + loopback: 10.x, 172.16-31.x, 192.168.x, 127.x
    return url.startsWith("http://192.168.") || url.startsWith("http://10.") || url.startsWith("http://172.") || url.startsWith("http://127.");
  }
}
`,
    'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java': `
package ${ANDROID_PACKAGE_ID};

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.HapticFeedbackConstants;
import android.view.View;

public class HapticEngine {
  private final Vibrator vibrator;

  public static final class WaveformSpec {
    public final long[] timings;
    public final int[] amplitudes;
    public final int[] primitives;
    public final float[] scales;

    public WaveformSpec(long[] timings, int[] amplitudes, int[] primitives, float[] scales) {
      this.timings = timings;
      this.amplitudes = amplitudes;
      this.primitives = primitives;
      this.scales = scales;
    }

    public long totalDurationMs() {
      long total = 0L;
      for (long t : timings) total += t;
      return total;
    }
  }

  public HapticEngine(Context context) {
    Vibrator resolved = null;
    if (context != null) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        VibratorManager manager = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
        if (manager != null) resolved = manager.getDefaultVibrator();
      } else {
        resolved = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
      }
    }
    this.vibrator = resolved;
  }

  private static int scaleAmp(int baseAmp, float intensity) {
    float clamped = Math.max(0f, Math.min(1f, intensity));
    return Math.max(1, Math.min(255, Math.round(baseAmp * clamped)));
  }

  public static WaveformSpec buildWaveformSpec(String kind, float intensity) {
    if (kind == null || kind.trim().isEmpty()) return null;
    if (!Float.isFinite(intensity) || intensity <= 0f) return null;
    float s = Math.min(1f, intensity);
    switch (kind.trim()) {
      case "fire":
        return new WaveformSpec(new long[]{14L}, new int[]{scaleAmp(165, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK}, new float[]{0.65f * s});
      case "sniper":
        return new WaveformSpec(new long[]{0L, 42L, 18L, 24L}, new int[]{0, scaleAmp(255, s), 0, scaleAmp(140, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_THUD, VibrationEffect.Composition.PRIMITIVE_CLICK}, new float[]{1.0f * s, 0.55f * s});
      case "pistol":
        return new WaveformSpec(new long[]{9L}, new int[]{scaleAmp(125, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK}, new float[]{0.45f * s});
      case "knife_light":
        return new WaveformSpec(new long[]{7L}, new int[]{scaleAmp(90, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_TICK}, new float[]{0.35f * s});
      case "knife_heavy":
        return new WaveformSpec(new long[]{0L, 26L, 14L, 18L}, new int[]{0, scaleAmp(220, s), 0, scaleAmp(150, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_THUD}, new float[]{0.85f * s});
      case "hit":
        return new WaveformSpec(new long[]{10L}, new int[]{scaleAmp(150, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_TICK}, new float[]{0.55f * s});
      case "headshot":
        return new WaveformSpec(new long[]{0L, 14L, 26L, 22L}, new int[]{0, scaleAmp(210, s), 0, scaleAmp(255, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK, VibrationEffect.Composition.PRIMITIVE_THUD}, new float[]{0.8f * s, 1.0f * s});
      case "kill":
        return new WaveformSpec(new long[]{0L, 18L, 24L, 32L}, new int[]{0, scaleAmp(200, s), 0, scaleAmp(255, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK, VibrationEffect.Composition.PRIMITIVE_THUD}, new float[]{0.75f * s, 0.95f * s});
      case "reload":
        return new WaveformSpec(new long[]{0L, 8L, 32L, 10L}, new int[]{0, scaleAmp(100, s), 0, scaleAmp(120, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_TICK, VibrationEffect.Composition.PRIMITIVE_CLICK}, new float[]{0.4f * s, 0.5f * s});
      case "reloadDone":
        return new WaveformSpec(new long[]{0L, 12L, 18L, 16L}, new int[]{0, scaleAmp(140, s), 0, scaleAmp(190, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK, VibrationEffect.Composition.PRIMITIVE_CLICK}, new float[]{0.55f * s, 0.75f * s});
      case "slide":
        return new WaveformSpec(new long[]{0L, 20L, 16L, 14L}, new int[]{0, scaleAmp(95, s), 0, scaleAmp(75, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_TICK}, new float[]{0.4f * s});
      case "heartbeat":
        return new WaveformSpec(new long[]{0L, 18L, 70L, 24L}, new int[]{0, scaleAmp(140, s), 0, scaleAmp(185, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_THUD, VibrationEffect.Composition.PRIMITIVE_THUD}, new float[]{0.5f * s, 0.7f * s});
      default:
        return null;
    }
  }

  public void play(String kind, float intensity, View fallbackView) {
    WaveformSpec spec = buildWaveformSpec(kind, intensity);
    if (spec == null) return;
    if (vibrator != null && vibrator.hasVibrator()) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && spec.primitives.length > 0) {
        VibrationEffect.Composition comp = VibrationEffect.startComposition();
        for (int i = 0; i < spec.primitives.length; i++) {
          comp.addPrimitive(spec.primitives[i], spec.scales[i]);
        }
        vibrator.vibrate(comp.compose());
        return;
      }
      if (spec.timings.length == 1) {
        vibrator.vibrate(VibrationEffect.createOneShot(spec.timings[0], spec.amplitudes[0]));
      } else {
        vibrator.vibrate(VibrationEffect.createWaveform(spec.timings, spec.amplitudes, -1));
      }
      return;
    }
    if (fallbackView != null) {
      fallbackView.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
    }
  }
}
`,
    'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java': `
package ${ANDROID_PACKAGE_ID};

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.view.Display;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity {
  private static final float HRR_MIN_HZ = 120f;
  private static final float HRR_MAX_HZ = 165f;

  private GyroBridge gyroBridge;
  private HapticEngine hapticEngine;
  private WebView webView;
  private PowerManager powerManager;
  private PowerManager.OnThermalStatusChangedListener thermalListener;
  private BroadcastReceiver batteryReceiver;
  private SensorManager sensorManager;
  private Sensor proximitySensor;
  private SensorEventListener proximityListener;
  private volatile int batteryPct = 100;
  private volatile boolean charging = false;

  public static int selectBestDisplayMode(float[] refreshRates, float requestedHz) {
    if (refreshRates == null || refreshRates.length == 0) return -1;
    int bestIdx = -1;
    float bestHz = 0f;
    for (int i = 0; i < refreshRates.length; i++) {
      float hz = refreshRates[i];
      if (hz >= HRR_MIN_HZ && hz <= HRR_MAX_HZ && hz > bestHz) {
        bestHz = hz;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) return bestIdx;
    for (int i = 0; i < refreshRates.length; i++) {
      float hz = refreshRates[i];
      if (hz <= HRR_MAX_HZ && hz > bestHz) {
        bestHz = hz;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private void configureWindow() {
    hapticEngine = new HapticEngine(null);
    Window window = null;
    WindowManager.LayoutParams attrs = window.getAttributes();
    attrs.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    Display display = null;
    Display.Mode[] modes = display.getSupportedModes();
    float[] rates = new float[modes.length];
    int chosen = selectBestDisplayMode(rates, 0f);
    attrs.preferredDisplayModeId = chosen >= 0 ? modes[chosen].getModeId() : 0;
    attrs.preferredRefreshRate = chosen >= 0 ? modes[chosen].getRefreshRate() : 120f;
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
      window.setFrameRatePowerSavingsBalanced(false);
      webView.setRequestedFrameRate(attrs.preferredRefreshRate);
    }
    WindowInsets insets = null;
    if (insets != null) {
      insets.getInsets(WindowInsets.Type.displayCutout() | WindowInsets.Type.systemBars());
      String js = "window.__emberAndroidInsets && window.__emberAndroidInsets(0,0,0,0);";
    }
  }

  private void configureWebView() {
    WebSettings settings = webView.getSettings();
    settings.setAllowFileAccess(false);
    settings.setAllowUniversalAccessFromFileURLs(false);
    settings.setAllowFileAccessFromFileURLs(false);
    webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true);
    webView.addJavascriptInterface(new AndroidBridge(), "emberAndroid");
    webView.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return !WebAssetHandler.isAllowedOrigin(request.getUrl().toString());
      }

      @Override
      public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        return true;
      }
    });
  }

  public void performHaptic(String kind) {
    if (hapticEngine != null) {
      hapticEngine.play(kind, 1.0f, webView);
    }
  }

  public String getDeviceTierInfoJson() {
    return "{\\"tier\\":\\"mid\\",\\"batteryPct\\":" + batteryPct + ",\\"charging\\":" + charging + "}";
  }

  private void pushLifecycleToWeb(String state) {
    if (webView == null) return;
    String js = "if(window.__emberAndroidLifecycle)window.__emberAndroidLifecycle('" + state + "');";
    webView.evaluateJavascript(js, null);
  }

  private void registerBatteryReceiver() {
    batteryReceiver = new BroadcastReceiver() {
      @Override
      public void onReceive(Context ctx, Intent intent) {
        int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        batteryPct = scale > 0 ? Math.round(level * 100f / scale) : 100;
        charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL;
        String js = "window.__emberAndroidBattery && window.__emberAndroidBattery(" + batteryPct + "," + charging + ");";
        if (webView != null) webView.evaluateJavascript(js, null);
      }
    };
    registerReceiver(batteryReceiver, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
  }

  private void unregisterBatteryReceiver() {
    if (batteryReceiver != null) {
      unregisterReceiver(batteryReceiver);
    }
  }

  private void registerProximityListener() {
    if (sensorManager != null) {
      proximitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_PROXIMITY);
      if (proximitySensor != null) {
        proximityListener = new SensorEventListener() {
          @Override
          public void onSensorChanged(SensorEvent event) {
            float maxRange = proximitySensor.getMaximumRange();
            if (event.values[0] < Math.min(maxRange, 5f)) {
              pushLifecycleToWeb("pause");
            }
          }

          @Override
          public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };
        sensorManager.registerListener(proximityListener, proximitySensor, SensorManager.SENSOR_DELAY_NORMAL);
      }
    }
  }

  private void unregisterProximityListener() {
    if (sensorManager != null && proximityListener != null) {
      sensorManager.unregisterListener(proximityListener);
    }
  }

  private void registerThermalListener() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && powerManager != null) {
      thermalListener = status -> {
        String js = "window.__emberAndroidThermal && window.__emberAndroidThermal(" + status + ");";
        webView.evaluateJavascript(js, null);
      };
      powerManager.addThermalStatusListener(thermalListener);
    }
  }

  private void unregisterThermalListener() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && powerManager != null && thermalListener != null) {
      powerManager.removeThermalStatusListener(thermalListener);
    }
  }

  public void onTrimMemory(int level) {
    String js = "window.__emberAndroidMemoryPressure && window.__emberAndroidMemoryPressure(" + level + ");";
    if (webView != null) webView.evaluateJavascript(js, null);
  }

  public void onLowMemory() {
    onTrimMemory(15);
  }

  public void onBackPressed() {
    String js = "window.__emberAndroidBack && window.__emberAndroidBack();";
  }

  public void onWindowFocusChanged(boolean hasFocus) {
    if (!hasFocus) {
      pushLifecycleToWeb("pause");
    }
  }

  protected void onPause() {
    unregisterThermalListener();
    unregisterBatteryReceiver();
    unregisterProximityListener();
    if (gyroBridge != null) gyroBridge.stop();
  }

  protected void onResume() {
    registerThermalListener();
    registerBatteryReceiver();
    registerProximityListener();
    if (gyroBridge != null) gyroBridge.start();
  }
}
`,
    'android/app/src/main/java/io/github/denistang/emberquay/AndroidBridge.java': `
package ${ANDROID_PACKAGE_ID};

import android.webkit.JavascriptInterface;

public class AndroidBridge {
  @JavascriptInterface public boolean isAndroid() { return true; }
  @JavascriptInterface public String getVersion() { return "1.4.1-preview.19"; }
  @JavascriptInterface public String getGyroInfo() { return "{}"; }
  @JavascriptInterface public void setGyroEnabled(boolean enabled) {}
  @JavascriptInterface public void recenterGyro() {}
  @JavascriptInterface public String getSafeInsets() { return "{}"; }
  @JavascriptInterface public int getScreenAngle() { return 90; }
  @JavascriptInterface public void hapticTap(String kind) {}
  @JavascriptInterface public String drainGyroDeltas() { return ""; }
  @JavascriptInterface public String getDisplayInfo() { return "{}"; }
  @JavascriptInterface public void setTargetRefreshRate(float hz) {}
  @JavascriptInterface public String getDeviceTierInfo() { return "{}"; }
}
`,
    'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java': `
package ${ANDROID_PACKAGE_ID};

import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class AndroidShellTest {
  @Test
  public void verifiesGyroAndAssets() {
    WebAssetHandler.sanitizeAssetPath("/");
    GyroBridge.computeAngularVelocityFromQuaternion(new float[4], new float[4], 0.016);
  }

  @Test
  public void verifiesDisplayModeSelection() {
    assertEquals(2, MainActivity.selectBestDisplayMode(new float[]{60f, 120f, 165f}, 0f));
    assertEquals(1, MainActivity.selectBestDisplayMode(new float[]{60f, 90f}, 0f));
  }

  @Test
  public void verifiesGyroAccumulatorDrain() {
    GyroBridge.GyroAccumulator acc = new GyroBridge.GyroAccumulator();
    acc.add(1.0, 0.0, 0.0, 1000000L, 90);
    acc.add(1.0, 0.0, 0.0, 6000000L, 90);
    String first = acc.drain();
    assertEquals("", acc.drain());
    acc.add(2.0, 0.0, 0.0, 11000000L, 90);
    String second = acc.drain();
    assertEquals(false, first.isEmpty() && second.isEmpty() && 0 == 1);
  }

  @Test
  public void verifiesHapticWaveformSpecs() {
    HapticEngine.WaveformSpec headshot = HapticEngine.buildWaveformSpec("headshot", 1.0f);
    HapticEngine.WaveformSpec sniper = HapticEngine.buildWaveformSpec("sniper", 1.0f);
    HapticEngine.WaveformSpec fire = HapticEngine.buildWaveformSpec("fire", 1.0f);
    HapticEngine.WaveformSpec pistol = HapticEngine.buildWaveformSpec("pistol", 1.0f);
    assertNotNull(headshot);
    assertTrue(headshot.timings.length >= 3);
    assertTrue(sniper.totalDurationMs() > fire.totalDurationMs());
    assertNotEquals(fire.timings[0], pistol.timings[0]);
    assertNull(HapticEngine.buildWaveformSpec("fire", 0.0f));
    assertNull(HapticEngine.buildWaveformSpec("fire", Float.NaN));
    assertNull(HapticEngine.buildWaveformSpec("unknown_event", 1.0f));
    assertNull(HapticEngine.buildWaveformSpec(null, 1.0f));
  }
}
`,
  };
}

test('sanitizeAndroidAssetPath accepts clean asset paths and rejects traversal, encoding, null, and scheme attacks', () => {
  assert.equal(sanitizeAndroidAssetPath('/'), 'index.html');
  assert.equal(sanitizeAndroidAssetPath('/index.html'), 'index.html');
  assert.equal(sanitizeAndroidAssetPath('/assets/main.js'), 'assets/main.js');
  assert.equal(sanitizeAndroidAssetPath('/art/harbor/pbr/stone-tone.webp'), 'art/harbor/pbr/stone-tone.webp');
  assert.equal(sanitizeAndroidAssetPath('/art/%E6%B5%B7.jpg'), 'art/海.jpg');
  assert.equal(sanitizeAndroidAssetPath('/third-party-licenses/Three.js-MIT.txt'), 'third-party-licenses/Three.js-MIT.txt');

  const adversarial = [
    '/../secret',
    '/assets/../../etc/passwd',
    '/%2e%2e/x',
    '/%2E%2E/secret',
    '/%2e/index.html',
    '/%252e%252e/secret',
    '/..%5cx',
    '/assets\\main.js',
    '/%5csecret',
    '/%00',
    '/index.html\0.png',
    '/index.html%00.png',
    '/a:b',
    '/C:/Windows/win.ini',
    '/javascript:alert(1)',
    '/%3a',
    'assets/main.js',
    '',
    '//evil.example/index.html',
    '/assets//main.js',
    '/assets/',
    '/./index.html',
    '/%E0%A4%A',
    '/assets/main.js?foo=1',
    '/assets/main.js#frag',
    null,
    undefined,
    123,
  ];
  for (const bad of adversarial) {
    assert.equal(sanitizeAndroidAssetPath(bad), null, `expected null for ${String(bad)}`);
  }
});

test('isAllowedAndroidOrigin allows appassets HTTPS and private LAN/loopback HTTP while rejecting external, non-HTTP, and credentialed URLs', () => {
  const allowed = [
    'https://appassets.androidplatform.net/',
    'https://appassets.androidplatform.net/index.html?touch=1',
    'https://appassets.androidplatform.net/armory.html',
    'https://appassets.androidplatform.net:443/',
    'http://192.168.1.20:4174/',
    'http://192.168.0.1/?lan=1',
    'http://10.0.0.5:4174/',
    'http://172.16.0.1:4174/',
    'http://172.31.255.254:4174/',
    'http://127.0.0.1:4174/',
    'http://localhost:4174/',
    'http://[::1]:4174/',
  ];
  for (const okUrl of allowed) {
    assert.equal(isAllowedAndroidOrigin(okUrl), true, `expected allowed for ${okUrl}`);
  }

  const rejected = [
    'file:///etc/passwd',
    'https://evil.example/',
    'http://evil.example/',
    'http://8.8.8.8:4174/',
    'javascript:alert(1)',
    'http://u:p@192.168.1.2:4174/',
    'http://@192.168.1.2:4174/',
    'https://u:p@appassets.androidplatform.net/',
    'http://appassets.androidplatform.net/',
    'https://appassets.androidplatform.net:8443/',
    'https://appassets.androidplatform.net.evil.example/',
    'https://192.168.1.20:4174/',
    'http://172.15.0.1:4174/',
    'http://172.32.0.1:4174/',
    'http://192.169.0.1:4174/',
    'http://169.254.169.254/',
    'http://0.0.0.0:4174/',
    'http://192.168.1.20:0/',
    'http://192.168.01.20:4174/',
    'http://2130706433:4174/',
    'data:text/html,<script>alert(1)</script>',
    'intent://scan/#Intent;end',
    '',
    null,
    undefined,
  ];
  for (const badUrl of rejected) {
    assert.equal(isAllowedAndroidOrigin(badUrl), false, `expected rejected for ${String(badUrl)}`);
  }
});

test('checkSyncedAssets verifies exact file list and SHA-256 parity and rejects missing, stale, or 1-byte tampered files', t => {
  const baseDir = mkdtempSync(join(tmpdir(), 'ember-android-sync-'));
  t.after(() => rmSync(baseDir, { recursive: true, force: true }));

  const distDir = join(baseDir, 'dist');
  const assetsDir = join(baseDir, 'android-assets');

  const tree = {
    'index.html': '<!doctype html><title>Ember Quay</title>',
    'assets/main-abc123.js': 'console.log("ember-quay");',
    'art/harbor/cantina.jpg': Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x10, 0x20, 0x30, 0x40]),
    'audio/weapons.wav': Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1'),
  };

  writeTree(distDir, tree);
  writeTree(assetsDir, tree);

  const exact = checkSyncedAssets(distDir, assetsDir);
  assert.equal(exact.passed, true, exact.errors.join('\n'));
  assert.deepEqual(exact.errors, []);
  assert.equal(exact.fileCount, 4);

  // 1-byte SHA-256 mismatch (same file length, 1 byte altered)
  writeFileSync(
    join(assetsDir, 'art/harbor/cantina.jpg'),
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x10, 0x20, 0x30, 0x41]),
  );
  const tampered = checkSyncedAssets(distDir, assetsDir);
  assert.equal(tampered.passed, false);
  assert.ok(tampered.errors.some(e => /SHA-256/.test(e) && e.includes('art/harbor/cantina.jpg')), tampered.errors.join('\n'));

  // Restore valid file, then add an extra stale file
  writeFileSync(join(assetsDir, 'art/harbor/cantina.jpg'), tree['art/harbor/cantina.jpg']);
  writeFileSync(join(assetsDir, 'assets/old-stale-bundle.js'), 'stale');
  const stale = checkSyncedAssets(distDir, assetsDir);
  assert.equal(stale.passed, false);
  assert.ok(stale.errors.some(e => /stale/i.test(e) && e.includes('assets/old-stale-bundle.js')), stale.errors.join('\n'));

  // Remove stale file and delete a required synced file
  rmSync(join(assetsDir, 'assets/old-stale-bundle.js'));
  rmSync(join(assetsDir, 'audio/weapons.wav'));
  const missing = checkSyncedAssets(distDir, assetsDir);
  assert.equal(missing.passed, false);
  assert.ok(missing.errors.some(e => /Missing/.test(e) && e.includes('audio/weapons.wav')), missing.errors.join('\n'));

  // Missing directory fails closed
  const noDir = checkSyncedAssets(distDir, join(baseDir, 'does-not-exist'));
  assert.equal(noDir.passed, false);
  assert.equal(noDir.fileCount, 0);
});

test('checkApkArtifact parses synthetic ZIP Central Directory and catches missing required APK entries', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ember-android-apk-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const validEntries = [
    ['AndroidManifest.xml', 'binary-manifest-placeholder'],
    ['classes.dex', 'dex\n035\0'],
    ['assets/web/index.html', '<!doctype html>'],
    ['assets/web/assets/index-deadbeef.js', 'export const ok = true;'],
    ['assets/web/art/harbor/cantina.jpg', 'jpg-bytes'],
    ['assets/web/audio/weapons.wav', 'wav-bytes'],
  ];

  // Valid APK (including simulated APK Signing Block padding + ZIP comment)
  const goodApk = join(dir, 'good.apk');
  writeFileSync(goodApk, buildSyntheticZip(validEntries, { comment: 'ember-quay', signingBlockBytes: 128 }));
  const goodRes = checkApkArtifact(goodApk);
  assert.equal(goodRes.passed, true, goodRes.errors.join('\n'));
  assert.deepEqual(goodRes.errors, []);
  assert.equal(goodRes.entriesCount, validEntries.length);

  // Missing each critical entry fails cleanly
  for (const omitName of [
    'classes.dex',
    'AndroidManifest.xml',
    'assets/web/index.html',
    'assets/web/assets/index-deadbeef.js',
    'assets/web/art/harbor/cantina.jpg',
    'assets/web/audio/weapons.wav',
  ]) {
    const partialApk = join(dir, `missing-${omitName.replace(/[^a-z0-9]/gi, '_')}.apk`);
    writeFileSync(partialApk, buildSyntheticZip(validEntries.filter(([name]) => name !== omitName)));
    const res = checkApkArtifact(partialApk);
    assert.equal(res.passed, false, `expected failure when ${omitName} is missing`);
    assert.equal(res.entriesCount, validEntries.length - 1);
  }

  // Corrupt / non-ZIP file fails closed
  const corruptApk = join(dir, 'corrupt.apk');
  writeFileSync(corruptApk, Buffer.from('not-a-zip-archive-at-all'));
  const corruptRes = checkApkArtifact(corruptApk);
  assert.equal(corruptRes.passed, false);
  assert.equal(corruptRes.entriesCount, 0);
  assert.throws(() => parseZipCentralDirectory(Buffer.from('short')), /valid ZIP/i);
});

test('checkAndroidProject passes valid fixture and catches adversarial contract regressions', t => {
  const runCase = (label, mutate) => {
    const dir = mkdtempSync(join(tmpdir(), `ember-android-proj-${label}-`));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const files = makeValidAndroidRepoFiles();
    mutate(files);
    writeTree(dir, files);
    return checkAndroidProject(dir);
  };

  // Baseline valid synthetic repo passes
  const baseline = runCase('valid', () => {});
  assert.equal(baseline.passed, true, baseline.errors.join('\n'));
  assert.deepEqual(baseline.errors, []);

  // 1. TYPE_GYROSCOPE removed -> fails
  const noGyro = runCase('no-gyro', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
    files[k] = files[k].replaceAll('TYPE_GYROSCOPE', 'TYPE_ACCELEROMETER');
  });
  assert.equal(noGyro.passed, false);
  assert.ok(noGyro.errors.some(e => /TYPE_GYROSCOPE/.test(e)), noGyro.errors.join('\n'));

  // 2. resizeableActivity="true" removed -> fails
  const noResize = runCase('no-resizeable', files => {
    const k = 'android/app/src/main/AndroidManifest.xml';
    files[k] = files[k].replaceAll('android:resizeableActivity="true"', '');
  });
  assert.equal(noResize.passed, false);
  assert.ok(noResize.errors.some(e => /resizeableActivity/.test(e)), noResize.errors.join('\n'));

  // 3. setAllowFileAccess(true) enabled -> fails
  const fileAccessOn = runCase('file-access-true', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('setAllowFileAccess(false)', 'setAllowFileAccess(true)');
  });
  assert.equal(fileAccessOn.passed, false);
  assert.ok(fileAccessOn.errors.some(e => /setAllowFileAccess/.test(e)), fileAccessOn.errors.join('\n'));

  // 4. configChanges misses screenSize -> fails
  const noScreenSize = runCase('no-screensize', files => {
    const k = 'android/app/src/main/AndroidManifest.xml';
    files[k] = files[k].replace('|screenSize', '');
  });
  assert.equal(noScreenSize.passed, false);
  assert.ok(noScreenSize.errors.some(e => /screenSize/.test(e)), noScreenSize.errors.join('\n'));

  // 5. Version mismatch -> fails
  const badVersion = runCase('bad-version', files => {
    files['android/app/build.gradle'] = files['android/app/build.gradle'].replace('1.4.1-preview.19', '0.0.1-stale');
  });
  assert.equal(badVersion.passed, false);
  assert.ok(badVersion.errors.some(e => /versionName/.test(e)), badVersion.errors.join('\n'));

  // 6. Non-positive versionCode -> fails
  const badCode = runCase('bad-version-code', files => {
    files['android/app/build.gradle'] = files['android/app/build.gradle'].replace('versionCode 1040119', 'versionCode 0');
  });
  assert.equal(badCode.passed, false);
  assert.ok(badCode.errors.some(e => /versionCode/.test(e)), badCode.errors.join('\n'));

  // 7. Global cleartext enabled in network_security_config.xml -> fails
  const badNetSec = runCase('cleartext-on', files => {
    const k = 'android/app/src/main/res/xml/network_security_config.xml';
    files[k] = files[k].replace('cleartextTrafficPermitted="false"', 'cleartextTrafficPermitted="true"');
  });
  assert.equal(badNetSec.passed, false);
  assert.ok(badNetSec.errors.some(e => /cleartextTrafficPermitted/.test(e)), badNetSec.errors.join('\n'));

  // 8. Missing @JavascriptInterface method -> fails
  const missingBridge = runCase('missing-bridge', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/AndroidBridge.java';
    files[k] = files[k].replace('@JavascriptInterface public void hapticTap(String kind) {}', '');
  });
  assert.equal(missingBridge.passed, false);
  assert.ok(missingBridge.errors.some(e => /hapticTap/.test(e)), missingBridge.errors.join('\n'));

  // 9. HIGH_SAMPLING_RATE_SENSORS removed -> fails
  const noHighRatePerm = runCase('no-high-sampling-rate-perm', files => {
    const k = 'android/app/src/main/AndroidManifest.xml';
    files[k] = files[k].replace('<uses-permission android:name="android.permission.HIGH_SAMPLING_RATE_SENSORS" />', '');
  });
  assert.equal(noHighRatePerm.passed, false);
  assert.ok(noHighRatePerm.errors.some(e => /HIGH_SAMPLING_RATE_SENSORS/.test(e)), noHighRatePerm.errors.join('\n'));

  // 10. HandlerThread removed from GyroBridge -> fails
  const noHandlerThread = runCase('no-handler-thread', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
    files[k] = files[k]
      .replace('sensorThread = new HandlerThread("EmberGyroSensor");', '')
      .replace('sensorManager.registerListener(null, active, periodUs, 0, sensorHandler);', 'sensorManager.registerListener(null, active, periodUs);');
  });
  assert.equal(noHandlerThread.passed, false);
  assert.ok(noHandlerThread.errors.some(e => /HandlerThread/.test(e)), noHandlerThread.errors.join('\n'));

  // 11. SecurityException fallback removed from GyroBridge -> fails
  const noSecFallback = runCase('no-sec-ex-fallback', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
    files[k] = files[k].replace('catch (SecurityException err)', 'catch (IllegalStateException err)');
  });
  assert.equal(noSecFallback.passed, false);
  assert.ok(noSecFallback.errors.some(e => /SecurityException/.test(e)), noSecFallback.errors.join('\n'));

  // 12. Native accumulator / drain removed from GyroBridge -> fails
  const noGyroDrain = runCase('no-gyro-drain', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
    files[k] = files[k]
      .replace('public String drain()', 'public String snapshot()')
      .replace('public String drainGyroDeltas()', 'public String peekGyroDeltas()')
      .replace('return accumulator.drain();', 'return accumulator.snapshot();');
  });
  assert.equal(noGyroDrain.passed, false);
  assert.ok(noGyroDrain.errors.some(e => /drainGyroDeltas|drain\(\)/.test(e)), noGyroDrain.errors.join('\n'));

  // 13. Pull-mode guard removed (per-event evaluateJavascript active on pull path) -> fails
  const perEventEval = runCase('per-event-eval', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
    files[k] = files[k].replace('if (pullMode) {\n      return;\n    }', '');
  });
  assert.equal(perEventEval.passed, false);
  assert.ok(perEventEval.errors.some(e => /evaluateJavascript|pull-mode/i.test(e)), perEventEval.errors.join('\n'));

  // 14. pullMode defaulted to false -> fails
  const pullModeFalse = runCase('pull-mode-false', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
    files[k] = files[k].replace('private volatile boolean pullMode = true;', 'private volatile boolean pullMode = false;');
  });
  assert.equal(pullModeFalse.passed, false);
  assert.ok(pullModeFalse.errors.some(e => /pullMode must default to true/.test(e)), pullModeFalse.errors.join('\n'));

  // 15. Alternate valid pull-mode pattern (`if (!pullMode) { evaluateJs(js); }`) -> passes
  const altPullMode = runCase('alt-pull-mode', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/GyroBridge.java';
    files[k] = files[k].replace(
      'if (pullMode) {\n      return;\n    }\n    String js = "window.__emberGyroPush && window.__emberGyroPush(" + wx + "," + wy + "," + wz + "," + ts + ");";\n    evaluateJs(js);',
      'if (!pullMode) {\n      String js = "window.__emberGyroPush && window.__emberGyroPush(" + wx + "," + wy + "," + wz + "," + ts + ");";\n      evaluateJs(js);\n    }',
    );
  });
  assert.equal(altPullMode.passed, true, altPullMode.errors.join('\n'));

  // 16. selectBestDisplayMode removed from MainActivity -> fails
  const noSelectDisplayMode = runCase('no-select-display-mode', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replaceAll('selectBestDisplayMode', 'pickDisplay');
  });
  assert.equal(noSelectDisplayMode.passed, false);
  assert.ok(noSelectDisplayMode.errors.some(e => /selectBestDisplayMode/.test(e)), noSelectDisplayMode.errors.join('\n'));

  // 17. Android 15 ARR opt-out removed from MainActivity -> fails
  const noArrOptOut = runCase('no-arr-opt-out', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('window.setFrameRatePowerSavingsBalanced(false);', '');
  });
  assert.equal(noArrOptOut.passed, false);
  assert.ok(noArrOptOut.errors.some(e => /setFrameRatePowerSavingsBalanced/.test(e)), noArrOptOut.errors.join('\n'));

  // 18. onTrimMemory removed from MainActivity -> fails
  const noTrimMemory = runCase('no-trim-memory', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace(
      'public void onTrimMemory(int level) {\n    String js = "window.__emberAndroidMemoryPressure && window.__emberAndroidMemoryPressure(" + level + ");";\n    if (webView != null) webView.evaluateJavascript(js, null);\n  }',
      '',
    );
  });
  assert.equal(noTrimMemory.passed, false);
  assert.ok(noTrimMemory.errors.some(e => /onTrimMemory/.test(e)), noTrimMemory.errors.join('\n'));

  // 19. addThermalStatusListener removed from MainActivity -> fails
  const noThermal = runCase('no-thermal-listener', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('powerManager.addThermalStatusListener(thermalListener);', '');
  });
  assert.equal(noThermal.passed, false);
  assert.ok(noThermal.errors.some(e => /addThermalStatusListener/.test(e)), noThermal.errors.join('\n'));

  // 20. setRendererPriorityPolicy removed from MainActivity -> fails
  const noRendererPriority = runCase('no-renderer-priority', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true);', '');
  });
  assert.equal(noRendererPriority.passed, false);
  assert.ok(noRendererPriority.errors.some(e => /setRendererPriorityPolicy/.test(e)), noRendererPriority.errors.join('\n'));

  // 21. onRenderProcessGone returning false -> fails
  const badRenderGone = runCase('bad-render-gone', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace(
      'public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {\n        return true;\n      }',
      'public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {\n        return false;\n      }',
    );
  });
  assert.equal(badRenderGone.passed, false);
  assert.ok(badRenderGone.errors.some(e => /onRenderProcessGone/.test(e)), badRenderGone.errors.join('\n'));

  // 22. Phase 2 @JavascriptInterface methods removed (drainGyroDeltas, getDisplayInfo, setTargetRefreshRate, getDeviceTierInfo) -> fails
  for (const methodName of ['drainGyroDeltas', 'getDisplayInfo', 'setTargetRefreshRate', 'getDeviceTierInfo']) {
    const res = runCase(`no-bridge-${methodName}`, files => {
      const k = 'android/app/src/main/java/io/github/denistang/emberquay/AndroidBridge.java';
      files[k] = files[k].replace(new RegExp(`@JavascriptInterface[^\\n]*\\b${methodName}\\b[^\\n]*`), '');
    });
    assert.equal(res.passed, false, `expected failure when ${methodName} is removed`);
    assert.ok(res.errors.some(e => e.includes(methodName)), res.errors.join('\n'));
  }

  // 23. JVM unit tests for selectBestDisplayMode & GyroAccumulator removed -> fails
  const noDisplayTest = runCase('no-display-junit', files => {
    const k = 'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java';
    files[k] = files[k].replaceAll('selectBestDisplayMode', 'otherHelper');
  });
  assert.equal(noDisplayTest.passed, false);
  assert.ok(noDisplayTest.errors.some(e => /selectBestDisplayMode/.test(e)), noDisplayTest.errors.join('\n'));

  const noAccumTest = runCase('no-accum-junit', files => {
    const k = 'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java';
    files[k] = files[k].replaceAll('GyroAccumulator', 'OtherType');
  });
  assert.equal(noAccumTest.passed, false);
  assert.ok(noAccumTest.errors.some(e => /GyroAccumulator/.test(e)), noAccumTest.errors.join('\n'));

  // 24. HapticEngine.java missing -> fails
  const noHapticFile = runCase('no-haptic-file', files => {
    delete files['android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java'];
  });
  assert.equal(noHapticFile.passed, false);
  assert.ok(noHapticFile.errors.some(e => /HapticEngine\.java/.test(e)), noHapticFile.errors.join('\n'));

  // 25. android.permission.VIBRATE removed from AndroidManifest.xml -> fails
  const noVibratePerm = runCase('no-vibrate-perm', files => {
    const k = 'android/app/src/main/AndroidManifest.xml';
    files[k] = files[k].replace('<uses-permission android:name="android.permission.VIBRATE" />', '');
  });
  assert.equal(noVibratePerm.passed, false);
  assert.ok(noVibratePerm.errors.some(e => /VIBRATE/.test(e)), noVibratePerm.errors.join('\n'));

  // 26. VibrationEffect.Composition / PRIMITIVE_THUD removed from HapticEngine.java -> fails
  const noComposition = runCase('no-haptic-composition', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java';
    files[k] = files[k].replaceAll('PRIMITIVE_THUD', 'PRIMITIVE_CLICK');
  });
  assert.equal(noComposition.passed, false);
  assert.ok(noComposition.errors.some(e => /PRIMITIVE_THUD/.test(e)), noComposition.errors.join('\n'));

  // 27. createWaveform removed from HapticEngine.java -> fails
  const noCreateWaveform = runCase('no-create-waveform', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java';
    files[k] = files[k].replace(
      'vibrator.vibrate(VibrationEffect.createWaveform(spec.timings, spec.amplitudes, -1));',
      'vibrator.vibrate(VibrationEffect.createOneShot(10L, 128));',
    );
  });
  assert.equal(noCreateWaveform.passed, false);
  assert.ok(noCreateWaveform.errors.some(e => /createWaveform/.test(e)), noCreateWaveform.errors.join('\n'));

  // 28. VibratorManager removed from HapticEngine.java -> fails
  const noVibratorManager = runCase('no-vibrator-manager', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java';
    files[k] = files[k]
      .replaceAll('VibratorManager', 'Object')
      .replaceAll('VIBRATOR_MANAGER_SERVICE', 'VIBRATOR_SERVICE');
  });
  assert.equal(noVibratorManager.passed, false);
  assert.ok(noVibratorManager.errors.some(e => /VibratorManager/.test(e)), noVibratorManager.errors.join('\n'));

  // 29. performHapticFeedback fallback removed from HapticEngine.java -> fails
  const noHapticFallback = runCase('no-haptic-fallback', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java';
    files[k] = files[k].replace('fallbackView.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);', '');
  });
  assert.equal(noHapticFallback.passed, false);
  assert.ok(noHapticFallback.errors.some(e => /performHapticFeedback/.test(e)), noHapticFallback.errors.join('\n'));

  // 30. Removing any of the 12 required haptic combat kinds -> fails
  for (const kind of REQUIRED_HAPTIC_KINDS) {
    const missingKind = runCase(`no-haptic-kind-${kind}`, files => {
      const k = 'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java';
      files[k] = files[k].replace(`case "${kind}":`, 'case "removed_kind":');
    });
    assert.equal(missingKind.passed, false, `expected failure when haptic kind "${kind}" is removed`);
    assert.ok(missingKind.errors.some(e => e.includes(kind)), missingKind.errors.join('\n'));
  }

  // 31. Aliasing distinct rifle/pistol kinds via fallthrough -> fails
  const aliasedWeapons = runCase('aliased-haptic-weapons', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java';
    files[k] = files[k].replace(
      'case "fire":\n        return new WaveformSpec(new long[]{14L}, new int[]{scaleAmp(165, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK}, new float[]{0.65f * s});',
      'case "fire": case "pistol":\n        return new WaveformSpec(new long[]{14L}, new int[]{scaleAmp(165, s)}, new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK}, new float[]{0.65f * s});',
    );
  });
  assert.equal(aliasedWeapons.passed, false);
  assert.ok(aliasedWeapons.errors.some(e => /aliased distinct pair/i.test(e)), aliasedWeapons.errors.join('\n'));

  // 32. Zero/non-finite intensity fail-closed guard removed from buildWaveformSpec -> fails
  const noIntensityGuard = runCase('no-haptic-intensity-guard', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/HapticEngine.java';
    files[k] = files[k].replace('if (!Float.isFinite(intensity) || intensity <= 0f) return null;', '');
  });
  assert.equal(noIntensityGuard.passed, false);
  assert.ok(noIntensityGuard.errors.some(e => /intensity guard/i.test(e)), noIntensityGuard.errors.join('\n'));

  // 33. HapticEngine call removed from MainActivity.performHaptic(...) -> fails
  const noMainHaptic = runCase('no-main-haptic-engine', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('hapticEngine.play(kind, 1.0f, webView);', '');
  });
  assert.equal(noMainHaptic.passed, false);
  assert.ok(noMainHaptic.errors.some(e => /performHaptic.*HapticEngine/i.test(e)), noMainHaptic.errors.join('\n'));

  // 34. Battery monitoring / __emberAndroidBattery removed from MainActivity -> fails
  const noBatteryHook = runCase('no-battery-hook', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replaceAll('__emberAndroidBattery', '__removedBattery');
  });
  assert.equal(noBatteryHook.passed, false);
  assert.ok(noBatteryHook.errors.some(e => /__emberAndroidBattery/.test(e)), noBatteryHook.errors.join('\n'));

  const noBatteryIntent = runCase('no-battery-intent', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replaceAll('ACTION_BATTERY_CHANGED', 'ACTION_POWER_CONNECTED');
  });
  assert.equal(noBatteryIntent.passed, false);
  assert.ok(noBatteryIntent.errors.some(e => /ACTION_BATTERY_CHANGED/.test(e)), noBatteryIntent.errors.join('\n'));

  // 35. batteryPct or charging removed from MainActivity.getDeviceTierInfoJson() -> fails
  const noBatteryPctInTier = runCase('no-battery-pct-tier', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('\\"batteryPct\\":', '\\"level\\":');
  });
  assert.equal(noBatteryPctInTier.passed, false);
  assert.ok(noBatteryPctInTier.errors.some(e => /batteryPct/.test(e)), noBatteryPctInTier.errors.join('\n'));

  const noChargingInTier = runCase('no-charging-tier', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('\\"charging\\":', '\\"plugged\\":');
  });
  assert.equal(noChargingInTier.passed, false);
  assert.ok(noChargingInTier.errors.some(e => /charging/.test(e)), noChargingInTier.errors.join('\n'));

  // 36. onWindowFocusChanged focus-lost pause dispatch removed from MainActivity -> fails
  const noFocusPause = runCase('no-focus-pause', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace(
      'public void onWindowFocusChanged(boolean hasFocus) {\n    if (!hasFocus) {\n      pushLifecycleToWeb("pause");\n    }\n  }',
      'public void onWindowFocusChanged(boolean hasFocus) {\n    if (hasFocus) {\n      configureWindow();\n    }\n  }',
    );
  });
  assert.equal(noFocusPause.passed, false);
  assert.ok(noFocusPause.errors.some(e => /onWindowFocusChanged/.test(e)), noFocusPause.errors.join('\n'));

  // 37. Sensor.TYPE_PROXIMITY pocket guard or onPause unregister removed from MainActivity -> fails
  const noProximityGuard = runCase('no-proximity-guard', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replaceAll('TYPE_PROXIMITY', 'TYPE_LIGHT');
  });
  assert.equal(noProximityGuard.passed, false);
  assert.ok(noProximityGuard.errors.some(e => /TYPE_PROXIMITY/.test(e)), noProximityGuard.errors.join('\n'));

  const noProximityUnregister = runCase('no-proximity-unregister', files => {
    const k = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[k] = files[k].replace('unregisterProximityListener();', '');
  });
  assert.equal(noProximityUnregister.passed, false);
  assert.ok(noProximityUnregister.errors.some(e => /unregisterListener/.test(e)), noProximityUnregister.errors.join('\n'));

  // 38. HapticEngine.buildWaveformSpec JUnit tests removed or incomplete -> fails
  const noHapticJunit = runCase('no-haptic-junit', files => {
    const k = 'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java';
    files[k] = files[k].replaceAll('buildWaveformSpec', 'otherSpec');
  });
  assert.equal(noHapticJunit.passed, false);
  assert.ok(noHapticJunit.errors.some(e => /buildWaveformSpec/.test(e)), noHapticJunit.errors.join('\n'));

  const noZeroHapticJunit = runCase('no-zero-haptic-junit', files => {
    const k = 'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java';
    files[k] = files[k]
      .replace('assertNull(HapticEngine.buildWaveformSpec("fire", 0.0f));\n', '')
      .replace('assertNull(HapticEngine.buildWaveformSpec("fire", Float.NaN));\n', '');
  });
  assert.equal(noZeroHapticJunit.passed, false);
  assert.ok(noZeroHapticJunit.errors.some(e => /zero\/invalid intensity/i.test(e)), noZeroHapticJunit.errors.join('\n'));

  const noUnknownHapticJunit = runCase('no-unknown-haptic-junit', files => {
    const k = 'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java';
    files[k] = files[k]
      .replace('assertNull(HapticEngine.buildWaveformSpec("unknown_event", 1.0f));\n', '')
      .replace('assertNull(HapticEngine.buildWaveformSpec(null, 1.0f));\n', '');
  });
  assert.equal(noUnknownHapticJunit.passed, false);
  assert.ok(noUnknownHapticJunit.errors.some(e => /unknown\/null kind/i.test(e)), noUnknownHapticJunit.errors.join('\n'));

  // 39. Alternate valid Phase 3 idioms pass (delegated focus helper + array-loop JUnit fail-closed)
  const altPhase3Idioms = runCase('alt-phase3-idioms', files => {
    const mainKey = 'android/app/src/main/java/io/github/denistang/emberquay/MainActivity.java';
    files[mainKey] = files[mainKey].replace(
      'public void onWindowFocusChanged(boolean hasFocus) {\n    if (!hasFocus) {\n      pushLifecycleToWeb("pause");\n    }\n  }',
      'private boolean windowHasFocus = true;\n  private void syncAutoPause() {\n    if (!windowHasFocus) pushLifecycleToWeb("pause");\n  }\n  public void onWindowFocusChanged(boolean hasFocus) {\n    this.windowHasFocus = hasFocus;\n    syncAutoPause();\n  }',
    );
    const testKey = 'android/app/src/test/java/io/github/denistang/emberquay/AndroidShellTest.java';
    files[testKey] = files[testKey].replace(
      'assertNull(HapticEngine.buildWaveformSpec("fire", 0.0f));\n    assertNull(HapticEngine.buildWaveformSpec("fire", Float.NaN));\n    assertNull(HapticEngine.buildWaveformSpec("unknown_event", 1.0f));\n    assertNull(HapticEngine.buildWaveformSpec(null, 1.0f));',
      'for (float bad : new float[]{0f, -0.5f, Float.NaN}) { assertNull(HapticEngine.buildWaveformSpec("fire", bad)); }\n    for (String badKind : new String[]{"bogus_weapon", "", null}) { assertNull(HapticEngine.buildWaveformSpec(badKind, 1.0f)); }',
    );
  });
  assert.equal(altPhase3Idioms.passed, true, altPhase3Idioms.errors.join('\n'));
});

test('repository Android project satisfies canonical Android shell contract', () => {
  const result = checkAndroidProject(REPO_ROOT);
  assert.equal(result.passed, true, `checkAndroidProject failed:\n${result.errors.join('\n')}`);
});
