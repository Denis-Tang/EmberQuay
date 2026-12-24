package io.github.denistang.emberquay;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.BroadcastReceiver;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.display.DisplayManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.view.AttachedSurfaceControl;
import android.view.Display;
import android.view.DisplayCutout;
import android.view.HapticFeedbackConstants;
import android.view.Surface;
import android.view.SurfaceControl;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Fullscreen edge-to-edge Android WebView host for Ember Quay.
 * Serves offline game assets under {@code https://appassets.androidplatform.net/},
 * unlocks 120–165 Hz high-refresh-rate display modes (including Android 15 ARR opt-out
 * and API 31+ SurfaceControl frame-rate voting), bridges {@link GyroBridge},
 * {@link HapticEngine}, and {@link AndroidBridge}, forwards display cutout / system bar
 * safe-area insets, thermal status, battery status, pocket/focus pause guards, and memory
 * pressure to JS, hardens WebView against LMK renderer termination, and routes Android back
 * navigation into the game UI.
 */
public class MainActivity extends Activity {
    public static final float MIN_HRR_HZ = 120f;
    public static final float MAX_HRR_HZ = 165f;
    private static final float MIN_EXPLICIT_HZ = 30f;
    private static final float HRR_TOLERANCE_HZ = 0.5f;
    private static final float POCKET_PROXIMITY_MAX_CM = 3.0f;

    public static final String DEFAULT_DISPLAY_INFO_JSON =
            "{\"currentHz\":60.0,\"preferredHz\":60.0,\"requestedHz\":0.0,\"maxHz\":60.0,"
                    + "\"supportedHz\":[60.0],\"modeId\":0,\"physicalWidth\":0,\"physicalHeight\":0,\"arrOptOut\":false}";

    public static final String DEFAULT_DEVICE_TIER_INFO_JSON =
            "{\"tier\":\"mid\",\"totalRamMb\":0,\"availRamMb\":0,\"isLowRam\":false,"
                    + "\"cpuCores\":0,\"maxRefreshHz\":60.0,\"powerSave\":false,"
                    + "\"thermalStatus\":0,\"socModel\":\"\",\"sdkInt\":0,"
                    + "\"batteryPct\":100,\"charging\":false}";

    private static final int BACKGROUND_COLOR = Color.rgb(11, 16, 24); // #0b1018

    private WebView webView;
    private WebAssetHandler webAssetHandler;
    private GyroBridge gyroBridge;
    private HapticEngine hapticEngine;
    private AndroidBridge androidBridge;
    private OnBackInvokedCallback backInvokedCallback;
    private Handler mainHandler;
    private DisplayManager displayManager;
    private DisplayManager.DisplayListener displayListener;
    private boolean displayListenerRegistered = false;
    private PowerManager powerManager;
    private PowerManager.OnThermalStatusChangedListener thermalListener;
    private boolean thermalListenerRegistered = false;
    private BroadcastReceiver batteryReceiver;
    private boolean batteryReceiverRegistered = false;
    private SensorManager sensorManager;
    private Sensor proximitySensor;
    private SensorEventListener proximityListener;
    private boolean proximityListenerRegistered = false;
    private boolean proximityCovered = false;
    private SurfaceControl frameRateVoteLayer;
    private float lastVotedRefreshHz = 0f;
    private boolean resumed = false;

    private volatile int safeTopCss = 0;
    private volatile int safeRightCss = 0;
    private volatile int safeBottomCss = 0;
    private volatile int safeLeftCss = 0;
    private volatile float requestedRefreshHz = 0f;
    private volatile float appliedRefreshHz = 60f;
    private volatile float cachedMaxRefreshHz = 60f;
    private volatile int lastThermalStatus = 0;
    private volatile int batteryPct = 100;
    private volatile boolean charging = false;
    private volatile String displayInfoJson = DEFAULT_DISPLAY_INFO_JSON;

    /**
     * Pure JVM descriptor for an Android {@link Display.Mode}.
     */
    public static final class DisplayModeCandidate {
        public final int modeId;
        public final int physicalWidth;
        public final int physicalHeight;
        public final float refreshRate;

        public DisplayModeCandidate(
                int modeId,
                int physicalWidth,
                int physicalHeight,
                float refreshRate) {
            this.modeId = modeId;
            this.physicalWidth = physicalWidth;
            this.physicalHeight = physicalHeight;
            this.refreshRate = refreshRate;
        }
    }

    /**
     * Pure JVM result returned by {@link #selectBestDisplayMode}.
     */
    public static final class DisplayModeChoice {
        public final int modeId;
        public final float refreshRate;
        public final int physicalWidth;
        public final int physicalHeight;

        public DisplayModeChoice(
                int modeId,
                float refreshRate,
                int physicalWidth,
                int physicalHeight) {
            this.modeId = modeId;
            this.refreshRate = refreshRate;
            this.physicalWidth = physicalWidth;
            this.physicalHeight = physicalHeight;
        }
    }

    /**
     * Selects the optimal display mode for high-refresh gameplay (default 120–165 Hz).
     * <ul>
     *   <li>Filters to modes matching {@code (curW, curH)} when any valid match exists,
     *       falling back to all valid modes only if none match.</li>
     *   <li>Auto mode ({@code requestedHz <= 0}): picks the highest mode inside
     *       {@code [minHrrHz - 0.5, maxHrrHz + 0.5]}, gracefully falling back to the highest
     *       mode {@code <= maxHrrHz + 0.5} on 60/90 Hz panels.</li>
     *   <li>Explicit mode ({@code requestedHz > 0}): clamps target to {@code [30, maxHrrHz]}
     *       and selects the nearest supported mode (preferring modes {@code <= maxHrrHz + 0.5}).</li>
     *   <li>Fails closed (returns {@code null}) on null, empty, or all-non-finite inputs.</li>
     * </ul>
     */
    public static DisplayModeChoice selectBestDisplayMode(
            DisplayModeCandidate[] modes,
            int curW,
            int curH,
            float requestedHz,
            float minHrrHz,
            float maxHrrHz) {
        if (modes == null || modes.length == 0) {
            return null;
        }
        if (!Float.isFinite(requestedHz)
                || !Float.isFinite(minHrrHz)
                || !Float.isFinite(maxHrrHz)
                || minHrrHz <= 0f
                || maxHrrHz <= 0f) {
            return null;
        }
        float effectiveMin = Math.min(minHrrHz, maxHrrHz);
        float effectiveMax = Math.max(minHrrHz, maxHrrHz);

        List<DisplayModeCandidate> allValid = new ArrayList<>(modes.length);
        List<DisplayModeCandidate> sameRes = new ArrayList<>(modes.length);
        for (DisplayModeCandidate c : modes) {
            if (c == null || !Float.isFinite(c.refreshRate) || c.refreshRate <= 0f) {
                continue;
            }
            allValid.add(c);
            if (curW > 0 && curH > 0 && c.physicalWidth == curW && c.physicalHeight == curH) {
                sameRes.add(c);
            }
        }
        if (allValid.isEmpty()) {
            return null;
        }
        List<DisplayModeCandidate> pool = sameRes.isEmpty() ? allValid : sameRes;

        float minBound = effectiveMin - HRR_TOLERANCE_HZ;
        float maxBound = effectiveMax + HRR_TOLERANCE_HZ;
        DisplayModeCandidate chosen = null;

        if (requestedHz <= 0f) {
            // Auto mode: highest refresh rate inside [minHrrHz - 0.5, maxHrrHz + 0.5].
            for (DisplayModeCandidate c : pool) {
                if (c.refreshRate >= minBound && c.refreshRate <= maxBound) {
                    if (chosen == null || c.refreshRate > chosen.refreshRate) {
                        chosen = c;
                    }
                }
            }
            // Graceful fallback for 60/90 Hz panels: highest rate <= maxHrrHz + 0.5.
            if (chosen == null) {
                for (DisplayModeCandidate c : pool) {
                    if (c.refreshRate <= maxBound) {
                        if (chosen == null || c.refreshRate > chosen.refreshRate) {
                            chosen = c;
                        }
                    }
                }
            }
            // Extreme fallback if panel only exposes modes above maxBound: pick lowest valid mode.
            if (chosen == null) {
                for (DisplayModeCandidate c : pool) {
                    if (chosen == null || c.refreshRate < chosen.refreshRate) {
                        chosen = c;
                    }
                }
            }
        } else {
            float clampedTarget = Math.max(MIN_EXPLICIT_HZ, Math.min(effectiveMax, requestedHz));
            List<DisplayModeCandidate> cappedPool = new ArrayList<>(pool.size());
            for (DisplayModeCandidate c : pool) {
                if (c.refreshRate <= maxBound) {
                    cappedPool.add(c);
                }
            }
            List<DisplayModeCandidate> searchPool = cappedPool.isEmpty() ? pool : cappedPool;
            float bestDiff = Float.POSITIVE_INFINITY;
            for (DisplayModeCandidate c : searchPool) {
                float diff = Math.abs(c.refreshRate - clampedTarget);
                if (chosen == null
                        || diff < bestDiff - 1e-4f
                        || (Math.abs(diff - bestDiff) <= 1e-4f && c.refreshRate > chosen.refreshRate)) {
                    bestDiff = diff;
                    chosen = c;
                }
            }
        }

        if (chosen == null) {
            return null;
        }
        return new DisplayModeChoice(
                chosen.modeId,
                chosen.refreshRate,
                chosen.physicalWidth,
                chosen.physicalHeight);
    }

    /**
     * Pure JVM hardware tier classifier returning {@code "low"}, {@code "mid"}, or {@code "flagship"}.
     */
    public static String classifyDeviceTier(
            int totalRamMb,
            boolean isLowRam,
            int cpuCores,
            float maxRefreshHz,
            boolean powerSave,
            int thermalStatus,
            String socModel) {
        if (isLowRam || powerSave || thermalStatus >= 3) {
            return "low";
        }
        if ((totalRamMb > 0 && totalRamMb <= 4096) || (cpuCores > 0 && cpuCores <= 4)) {
            return "low";
        }

        String soc = socModel != null ? socModel.trim().toUpperCase(Locale.ROOT) : "";
        if (isLowEndSoc(soc)) {
            return "low";
        }

        boolean flagshipSoc = isFlagshipSoc(soc);
        float effectiveMaxHz = (Float.isFinite(maxRefreshHz) && maxRefreshHz > 0f) ? maxRefreshHz : 60f;
        if (thermalStatus < 2) {
            if (totalRamMb >= 10240 && cpuCores >= 8 && (effectiveMaxHz >= MIN_HRR_HZ - HRR_TOLERANCE_HZ || flagshipSoc)) {
                return "flagship";
            }
            if (flagshipSoc && totalRamMb >= 7500 && cpuCores >= 8) {
                return "flagship";
            }
        }
        return "mid";
    }

    private static boolean isLowEndSoc(String socUpper) {
        if (socUpper.isEmpty()) {
            return false;
        }
        return socUpper.startsWith("SM4")
                || socUpper.contains("SM6115")
                || socUpper.contains("SM6225")
                || socUpper.contains("MT676")
                || socUpper.contains("HELIO G25")
                || socUpper.contains("HELIO G35")
                || socUpper.contains("HELIO G37")
                || socUpper.contains("HELIO G80")
                || socUpper.contains("HELIO G85")
                || socUpper.contains("SC9863")
                || socUpper.contains("EXYNOS850");
    }

    private static boolean isFlagshipSoc(String socUpper) {
        if (socUpper.isEmpty()) {
            return false;
        }
        return socUpper.contains("SM8450")
                || socUpper.contains("SM8475")
                || socUpper.contains("SM8550")
                || socUpper.contains("SM8650")
                || socUpper.contains("SM8750")
                || socUpper.contains("SM8850")
                || socUpper.contains("8 GEN")
                || socUpper.contains("8 ELITE")
                || socUpper.contains("MT6983")
                || socUpper.contains("MT6985")
                || socUpper.contains("MT6989")
                || socUpper.contains("MT6991")
                || socUpper.contains("DIMENSITY 9")
                || socUpper.contains("EXYNOS2400")
                || socUpper.contains("EXYNOS2500")
                || socUpper.contains("S5E9945")
                || socUpper.contains("TENSOR G4")
                || socUpper.contains("TENSOR G5");
    }

    /**
     * Maps gameplay haptic kinds to priority {@link HapticFeedbackConstants} with API-level fallbacks.
     */
    public static int resolveHapticConstant(String kind, int sdkInt) {
        if ("kill".equals(kind) || "headshot".equals(kind) || "heavy".equals(kind)) {
            return sdkInt >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.CONFIRM
                    : HapticFeedbackConstants.LONG_PRESS;
        }
        if ("hurt".equals(kind) || "empty".equals(kind)) {
            return sdkInt >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.REJECT
                    : HapticFeedbackConstants.LONG_PRESS;
        }
        if ("fire".equals(kind) || "tick".equals(kind)) {
            return sdkInt >= Build.VERSION_CODES.O_MR1
                    ? HapticFeedbackConstants.TEXT_HANDLE_MOVE
                    : HapticFeedbackConstants.CLOCK_TICK;
        }
        if ("hit".equals(kind) || "sniper".equals(kind)) {
            return HapticFeedbackConstants.CLOCK_TICK;
        }
        return HapticFeedbackConstants.KEYBOARD_TAP;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        mainHandler = new Handler(Looper.getMainLooper());
        displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            proximitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_PROXIMITY);
        }
        hapticEngine = new HapticEngine(this);

        configureWindow();

        webAssetHandler = new WebAssetHandler(getAssets());
        webView = createConfiguredWebView();
        setContentView(webView);

        gyroBridge = new GyroBridge(this, webView);
        androidBridge = new AndroidBridge(this, gyroBridge);
        webView.addJavascriptInterface(androidBridge, "emberAndroid");

        attachWindowInsetsListener(webView);
        attachFrameRateVoteOnAttach(webView);
        applyDisplayRefreshRate(requestedRefreshHz);
        registerBackHandler();
        applyImmersiveMode();

        webView.loadUrl(WebAssetHandler.APP_ENTRY_URL);
    }

    private void configureWindow() {
        Window window = getWindow();
        if (window == null) {
            return;
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        WindowManager.LayoutParams attrs = window.getAttributes();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            attrs.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            window.setDecorFitsSystemWindows(false);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            attrs.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setFrameRatePowerSavingsBalanced(false);
        }
        window.setAttributes(attrs);
    }

    private void attachFrameRateVoteOnAttach(View targetView) {
        if (targetView == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return;
        }
        targetView.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener() {
            @Override
            public void onViewAttachedToWindow(View v) {
                updateSurfaceFrameRateVote(appliedRefreshHz);
            }

            @Override
            public void onViewDetachedFromWindow(View v) {
                releaseFrameRateVoteLayer();
            }
        });
    }

    @SuppressWarnings("deprecation")
    private Display getActiveDisplay() {
        Display display = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                display = getDisplay();
            } catch (RuntimeException ignored) {
                display = null;
            }
        }
        if (display == null) {
            WindowManager wm = getWindowManager();
            if (wm != null) {
                display = wm.getDefaultDisplay();
            }
        }
        return display;
    }

    private void applyDisplayRefreshRate(float requestedHz) {
        Window window = getWindow();
        Display display = getActiveDisplay();
        if (window == null || display == null) {
            return;
        }

        Display.Mode currentMode = display.getMode();
        int curW = currentMode != null ? currentMode.getPhysicalWidth() : 0;
        int curH = currentMode != null ? currentMode.getPhysicalHeight() : 0;
        float currentHz = currentMode != null ? currentMode.getRefreshRate() : display.getRefreshRate();
        if (!Float.isFinite(currentHz) || currentHz <= 0f) {
            currentHz = 60f;
        }

        Display.Mode[] modes = display.getSupportedModes();
        DisplayModeCandidate[] candidates = new DisplayModeCandidate[modes != null ? modes.length : 0];
        if (modes != null) {
            for (int i = 0; i < modes.length; i++) {
                Display.Mode m = modes[i];
                if (m != null) {
                    candidates[i] = new DisplayModeCandidate(
                            m.getModeId(),
                            m.getPhysicalWidth(),
                            m.getPhysicalHeight(),
                            m.getRefreshRate());
                }
            }
        }

        float sanitizedRequested = (Float.isFinite(requestedHz) && requestedHz > 0f) ? requestedHz : 0f;
        DisplayModeChoice choice = selectBestDisplayMode(
                candidates,
                curW,
                curH,
                sanitizedRequested,
                MIN_HRR_HZ,
                MAX_HRR_HZ);

        int chosenModeId = choice != null ? choice.modeId : (currentMode != null ? currentMode.getModeId() : 0);
        float chosenHz = choice != null ? choice.refreshRate : currentHz;

        WindowManager.LayoutParams attrs = window.getAttributes();
        boolean needsAttrUpdate = attrs.preferredDisplayModeId != chosenModeId
                || Math.abs(attrs.preferredRefreshRate - chosenHz) > 0.01f;
        if (needsAttrUpdate) {
            attrs.preferredDisplayModeId = chosenModeId;
            attrs.preferredRefreshRate = chosenHz;
            window.setAttributes(attrs);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            updateSurfaceFrameRateVote(chosenHz);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setFrameRatePowerSavingsBalanced(false);
            if (webView != null) {
                webView.setRequestedFrameRate(
                        chosenHz > 0f ? chosenHz : View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
            }
        }

        appliedRefreshHz = chosenHz;
        float[] supportedRates = collectSupportedRefreshRates(candidates, curW, curH, currentHz);
        float maxHz = supportedRates.length > 0 ? supportedRates[supportedRates.length - 1] : currentHz;
        cachedMaxRefreshHz = maxHz;
        displayInfoJson = buildDisplayInfoJson(
                currentHz,
                chosenHz,
                sanitizedRequested,
                maxHz,
                supportedRates,
                chosenModeId,
                curW,
                curH,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM);
    }

    private static float[] collectSupportedRefreshRates(
            DisplayModeCandidate[] candidates,
            int curW,
            int curH,
            float fallbackHz) {
        List<Float> sameResRates = new ArrayList<>();
        List<Float> allRates = new ArrayList<>();
        if (candidates != null) {
            for (DisplayModeCandidate c : candidates) {
                if (c == null || !Float.isFinite(c.refreshRate) || c.refreshRate <= 0f) {
                    continue;
                }
                allRates.add(c.refreshRate);
                if (curW > 0 && curH > 0 && c.physicalWidth == curW && c.physicalHeight == curH) {
                    sameResRates.add(c.refreshRate);
                }
            }
        }
        List<Float> source = sameResRates.isEmpty() ? allRates : sameResRates;
        if (source.isEmpty()) {
            return new float[]{fallbackHz > 0f ? fallbackHz : 60f};
        }
        float[] raw = new float[source.size()];
        for (int i = 0; i < source.size(); i++) {
            raw[i] = source.get(i);
        }
        Arrays.sort(raw);
        float[] dedup = new float[raw.length];
        int count = 0;
        for (float rate : raw) {
            if (count == 0 || Math.abs(rate - dedup[count - 1]) > 0.1f) {
                dedup[count++] = rate;
            }
        }
        return Arrays.copyOf(dedup, count);
    }

    private static String buildDisplayInfoJson(
            float currentHz,
            float preferredHz,
            float requestedHz,
            float maxHz,
            float[] supportedHz,
            int modeId,
            int physicalWidth,
            int physicalHeight,
            boolean arrOptOut) {
        StringBuilder sb = new StringBuilder(192);
        sb.append("{\"currentHz\":");
        sb.append(formatRate(currentHz));
        sb.append(",\"preferredHz\":");
        sb.append(formatRate(preferredHz));
        sb.append(",\"requestedHz\":");
        sb.append(formatRate(requestedHz));
        sb.append(",\"maxHz\":");
        sb.append(formatRate(maxHz));
        sb.append(",\"supportedHz\":[");
        if (supportedHz != null) {
            for (int i = 0; i < supportedHz.length; i++) {
                if (i > 0) {
                    sb.append(',');
                }
                sb.append(formatRate(supportedHz[i]));
            }
        }
        sb.append("],\"modeId\":");
        sb.append(modeId);
        sb.append(",\"physicalWidth\":");
        sb.append(physicalWidth);
        sb.append(",\"physicalHeight\":");
        sb.append(physicalHeight);
        sb.append(",\"arrOptOut\":");
        sb.append(arrOptOut);
        sb.append('}');
        return sb.toString();
    }

    private static String formatRate(float hz) {
        if (!Float.isFinite(hz)) {
            return "0";
        }
        double rounded = Math.round(hz * 100.0) / 100.0;
        return Double.toString(rounded == 0.0 ? 0.0 : rounded);
    }

    private void updateSurfaceFrameRateVote(float chosenHz) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return;
        }
        if (!Float.isFinite(chosenHz) || chosenHz <= 0f) {
            return;
        }
        if (frameRateVoteLayer != null
                && frameRateVoteLayer.isValid()
                && Math.abs(lastVotedRefreshHz - chosenHz) <= 0.01f) {
            return;
        }
        View hostView = webView != null
                ? webView
                : (getWindow() != null ? getWindow().getDecorView() : null);
        if (hostView == null) {
            return;
        }
        try {
            AttachedSurfaceControl rootSc = hostView.getRootSurfaceControl();
            if (rootSc == null) {
                return;
            }
            if (frameRateVoteLayer == null || !frameRateVoteLayer.isValid()) {
                releaseFrameRateVoteLayer();
                SurfaceControl voteSc = new SurfaceControl.Builder()
                        .setName("EmberQuayFrameRateVote")
                        .setHidden(false)
                        .build();
                SurfaceControl.Transaction reparentTx = rootSc.buildReparentTransaction(voteSc);
                if (reparentTx == null) {
                    voteSc.release();
                    return;
                }
                try {
                    reparentTx.setFrameRate(
                            voteSc,
                            chosenHz,
                            Surface.FRAME_RATE_COMPATIBILITY_DEFAULT,
                            Surface.CHANGE_FRAME_RATE_ONLY_IF_SEAMLESS);
                    reparentTx.apply();
                } finally {
                    reparentTx.close();
                }
                frameRateVoteLayer = voteSc;
                lastVotedRefreshHz = chosenHz;
            } else {
                try (SurfaceControl.Transaction tx = new SurfaceControl.Transaction()) {
                    tx.setFrameRate(
                            frameRateVoteLayer,
                            chosenHz,
                            Surface.FRAME_RATE_COMPATIBILITY_DEFAULT,
                            Surface.CHANGE_FRAME_RATE_ONLY_IF_SEAMLESS);
                    tx.apply();
                }
                lastVotedRefreshHz = chosenHz;
            }
        } catch (RuntimeException ignored) {
            // Best-effort SurfaceFlinger frame-rate vote.
        }
    }

    private void releaseFrameRateVoteLayer() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && frameRateVoteLayer != null) {
            try {
                if (frameRateVoteLayer.isValid()) {
                    try (SurfaceControl.Transaction tx = new SurfaceControl.Transaction()) {
                        tx.reparent(frameRateVoteLayer, null);
                        tx.apply();
                    }
                }
            } catch (RuntimeException ignored) {
                // Ignore SurfaceControl teardown exceptions.
            }
            try {
                frameRateVoteLayer.release();
            } catch (RuntimeException ignored) {
                // Ignore SurfaceControl release exceptions.
            }
            frameRateVoteLayer = null;
            lastVotedRefreshHz = 0f;
        }
    }

    public String getDisplayInfoJson() {
        return displayInfoJson;
    }

    public void setTargetRefreshRate(float hz) {
        float sanitized = (!Float.isFinite(hz) || hz <= 0f)
                ? 0f
                : Math.max(MIN_EXPLICIT_HZ, Math.min(MAX_HRR_HZ, hz));
        requestedRefreshHz = sanitized;
        runOnUiThread(() -> applyDisplayRefreshRate(sanitized));
    }

    public String getDeviceTierInfoJson() {
        int totalRamMb = 0;
        int availRamMb = 0;
        boolean isLowRam = false;
        try {
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo memInfo = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(memInfo);
                totalRamMb = (int) Math.max(0L, memInfo.totalMem / (1024L * 1024L));
                availRamMb = (int) Math.max(0L, memInfo.availMem / (1024L * 1024L));
                isLowRam = am.isLowRamDevice();
            }
        } catch (RuntimeException ignored) {
            // Keep safe defaults.
        }

        int cpuCores = Math.max(1, Runtime.getRuntime().availableProcessors());
        boolean powerSave = false;
        int thermalStatus = lastThermalStatus;
        if (powerManager != null) {
            try {
                powerSave = powerManager.isPowerSaveMode();
            } catch (RuntimeException ignored) {
                powerSave = false;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    thermalStatus = powerManager.getCurrentThermalStatus();
                    lastThermalStatus = thermalStatus;
                } catch (RuntimeException ignored) {
                    // Keep last known thermal status.
                }
            }
        }

        String socModel = "";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            socModel = Build.SOC_MODEL != null ? Build.SOC_MODEL : "";
        }

        float maxHz = cachedMaxRefreshHz;
        String tier = classifyDeviceTier(
                totalRamMb,
                isLowRam,
                cpuCores,
                maxHz,
                powerSave,
                thermalStatus,
                socModel);

        StringBuilder sb = new StringBuilder(224);
        sb.append("{\"tier\":\"");
        sb.append(tier);
        sb.append("\",\"totalRamMb\":");
        sb.append(totalRamMb);
        sb.append(",\"availRamMb\":");
        sb.append(availRamMb);
        sb.append(",\"isLowRam\":");
        sb.append(isLowRam);
        sb.append(",\"cpuCores\":");
        sb.append(cpuCores);
        sb.append(",\"maxRefreshHz\":");
        sb.append(formatRate(maxHz));
        sb.append(",\"powerSave\":");
        sb.append(powerSave);
        sb.append(",\"thermalStatus\":");
        sb.append(thermalStatus);
        sb.append(",\"socModel\":");
        appendJsonString(sb, socModel);
        sb.append(",\"sdkInt\":");
        sb.append(Build.VERSION.SDK_INT);
        sb.append(",\"batteryPct\":");
        sb.append(batteryPct);
        sb.append(",\"charging\":");
        sb.append(charging);
        sb.append('}');
        return sb.toString();
    }

    private static void appendJsonString(StringBuilder sb, String value) {
        sb.append('"');
        if (value != null) {
            for (int i = 0; i < value.length(); i++) {
                char ch = value.charAt(i);
                switch (ch) {
                    case '"':
                        sb.append("\\\"");
                        break;
                    case '\\':
                        sb.append("\\\\");
                        break;
                    case '\b':
                        sb.append("\\b");
                        break;
                    case '\f':
                        sb.append("\\f");
                        break;
                    case '\n':
                        sb.append("\\n");
                        break;
                    case '\r':
                        sb.append("\\r");
                        break;
                    case '\t':
                        sb.append("\\t");
                        break;
                    default:
                        if (ch < 0x20) {
                            sb.append(String.format(Locale.ROOT, "\\u%04x", (int) ch));
                        } else {
                            sb.append(ch);
                        }
                        break;
                }
            }
        }
        sb.append('"');
    }

    private void registerDisplayListener() {
        if (displayManager == null || displayListenerRegistered) {
            return;
        }
        if (displayListener == null) {
            displayListener = new DisplayManager.DisplayListener() {
                @Override
                public void onDisplayAdded(int displayId) {
                    // No-op.
                }

                @Override
                public void onDisplayRemoved(int displayId) {
                    // No-op.
                }

                @Override
                public void onDisplayChanged(int displayId) {
                    applyDisplayRefreshRate(requestedRefreshHz);
                    pushScreenAngleToWeb();
                }
            };
        }
        try {
            displayManager.registerDisplayListener(displayListener, mainHandler);
            displayListenerRegistered = true;
        } catch (RuntimeException ignored) {
            displayListenerRegistered = false;
        }
    }

    private void unregisterDisplayListener() {
        if (displayManager == null || displayListener == null || !displayListenerRegistered) {
            return;
        }
        try {
            displayManager.unregisterDisplayListener(displayListener);
        } catch (RuntimeException ignored) {
            // Ignore unregister errors during teardown.
        }
        displayListenerRegistered = false;
    }

    private void registerThermalListener() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || powerManager == null
                || thermalListenerRegistered) {
            return;
        }
        if (thermalListener == null) {
            thermalListener = status -> {
                lastThermalStatus = status;
                pushThermalStatusToWeb(status);
            };
        }
        try {
            powerManager.addThermalStatusListener(thermalListener);
            thermalListenerRegistered = true;
            int current = powerManager.getCurrentThermalStatus();
            lastThermalStatus = current;
            if (current > 0) {
                pushThermalStatusToWeb(current);
            }
        } catch (RuntimeException ignored) {
            thermalListenerRegistered = false;
        }
    }

    private void unregisterThermalListener() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || powerManager == null
                || thermalListener == null
                || !thermalListenerRegistered) {
            return;
        }
        try {
            powerManager.removeThermalStatusListener(thermalListener);
        } catch (RuntimeException ignored) {
            // Ignore unregister errors on OEM devices.
        }
        thermalListenerRegistered = false;
    }

    private void pushThermalStatusToWeb(int status) {
        if (webView == null) {
            return;
        }
        String js = "if(window.__emberAndroidThermal)window.__emberAndroidThermal(" + status + ");";
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void pushMemoryPressureToWeb(int level) {
        if (webView == null) {
            return;
        }
        String js = "if(window.__emberAndroidMemoryPressure)window.__emberAndroidMemoryPressure(" + level + ");";
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        pushMemoryPressureToWeb(level);
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        pushMemoryPressureToWeb(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL);
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveMode() {
        Window window = getWindow();
        if (window == null) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            View decor = window.getDecorView();
            if (decor != null) {
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    private WebView createConfiguredWebView() {
        WebView view = new WebView(this);
        view.setBackgroundColor(BACKGROUND_COLOR);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setHapticFeedbackEnabled(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            view.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true);
        }

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);

        // Lock down all file-scheme and content-provider access.
        settings.setAllowFileAccess(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowContentAccess(false);

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (request != null) {
                    request.deny();
                }
            }
        });

        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView web,
                    WebResourceRequest request) {
                return webAssetHandler.shouldInterceptRequest(request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                    WebView web,
                    WebResourceRequest request) {
                String targetUrl = request != null && request.getUrl() != null
                        ? request.getUrl().toString()
                        : null;
                return !WebAssetHandler.isAllowedOrigin(targetUrl);
            }

            @Override
            public void onPageFinished(WebView web, String url) {
                super.onPageFinished(web, url);
                pushSafeInsetsToWeb();
                pushScreenAngleToWeb();
                pushBatteryStateToWeb(batteryPct, charging);
                if (lastThermalStatus > 0) {
                    pushThermalStatusToWeb(lastThermalStatus);
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView web, RenderProcessGoneDetail detail) {
                recoverWebViewAfterRendererCrash(web);
                return true;
            }
        });

        return view;
    }

    private void recoverWebViewAfterRendererCrash(WebView crashedView) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            if (crashedView != null && crashedView != webView) {
                return;
            }
            if (gyroBridge != null) {
                gyroBridge.destroy();
            }
            releaseFrameRateVoteLayer();
            if (webView != null) {
                try {
                    webView.removeJavascriptInterface("emberAndroid");
                    webView.stopLoading();
                    webView.destroy();
                } catch (RuntimeException ignored) {
                    // Dead renderer teardown may throw on some WebView builds.
                }
                webView = null;
            }

            webView = createConfiguredWebView();
            setContentView(webView);
            gyroBridge = new GyroBridge(this, webView);
            androidBridge = new AndroidBridge(this, gyroBridge);
            webView.addJavascriptInterface(androidBridge, "emberAndroid");
            attachWindowInsetsListener(webView);
            attachFrameRateVoteOnAttach(webView);
            applyDisplayRefreshRate(requestedRefreshHz);
            applyImmersiveMode();
            if (resumed) {
                gyroBridge.refreshScreenAngle();
                gyroBridge.start();
            }
            webView.loadUrl(WebAssetHandler.APP_ENTRY_URL);
        });
    }

    @SuppressWarnings("deprecation")
    private void attachWindowInsetsListener(View targetView) {
        targetView.setOnApplyWindowInsetsListener((view, insets) -> {
            if (insets != null) {
                int topPx = 0;
                int rightPx = 0;
                int bottomPx = 0;
                int leftPx = 0;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets combined = insets.getInsets(
                            WindowInsets.Type.displayCutout() | WindowInsets.Type.systemBars());
                    topPx = combined.top;
                    rightPx = combined.right;
                    bottomPx = combined.bottom;
                    leftPx = combined.left;
                } else {
                    topPx = insets.getSystemWindowInsetTop();
                    rightPx = insets.getSystemWindowInsetRight();
                    bottomPx = insets.getSystemWindowInsetBottom();
                    leftPx = insets.getSystemWindowInsetLeft();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        DisplayCutout cutout = insets.getDisplayCutout();
                        if (cutout != null) {
                            topPx = Math.max(topPx, cutout.getSafeInsetTop());
                            rightPx = Math.max(rightPx, cutout.getSafeInsetRight());
                            bottomPx = Math.max(bottomPx, cutout.getSafeInsetBottom());
                            leftPx = Math.max(leftPx, cutout.getSafeInsetLeft());
                        }
                    }
                }

                float density = Math.max(1.0f, getResources().getDisplayMetrics().density);
                safeTopCss = Math.max(0, (int) Math.ceil(topPx / density));
                safeRightCss = Math.max(0, (int) Math.ceil(rightPx / density));
                safeBottomCss = Math.max(0, (int) Math.ceil(bottomPx / density));
                safeLeftCss = Math.max(0, (int) Math.ceil(leftPx / density));
                pushSafeInsetsToWeb();
            }
            return insets;
        });
        targetView.requestApplyInsets();
    }

    private void registerBackHandler() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback = this::dispatchBackToWeb;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    backInvokedCallback);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        dispatchBackToWeb();
    }

    private void dispatchBackToWeb() {
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }
        String js = "(function(){return !!(window.__emberAndroidBack&&window.__emberAndroidBack());})();";
        webView.evaluateJavascript(js, value -> {
            if ("true".equals(value)) {
                return;
            }
            if (webView != null && webView.canGoBack()) {
                webView.goBack();
            } else {
                moveTaskToBack(true);
            }
        });
    }

    public String getSafeInsetsJson() {
        return String.format(
                Locale.ROOT,
                "{\"top\":%d,\"right\":%d,\"bottom\":%d,\"left\":%d}",
                safeTopCss,
                safeRightCss,
                safeBottomCss,
                safeLeftCss);
    }

    private void pushSafeInsetsToWeb() {
        if (webView == null) {
            return;
        }
        String js = String.format(
                Locale.ROOT,
                "(function(t,r,b,l){var s=document.documentElement&&document.documentElement.style;"
                        + "if(s){s.setProperty('--eq-native-safe-top',t+'px');"
                        + "s.setProperty('--eq-native-safe-right',r+'px');"
                        + "s.setProperty('--eq-native-safe-bottom',b+'px');"
                        + "s.setProperty('--eq-native-safe-left',l+'px');}"
                        + "if(window.__emberAndroidInsets)window.__emberAndroidInsets(t,r,b,l);})(%d,%d,%d,%d);",
                safeTopCss,
                safeRightCss,
                safeBottomCss,
                safeLeftCss);
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void pushScreenAngleToWeb() {
        if (webView == null || gyroBridge == null) {
            return;
        }
        int angle = gyroBridge.refreshScreenAngle();
        String js = String.format(
                Locale.ROOT,
                "if(window.__emberAndroidScreenAngle)window.__emberAndroidScreenAngle(%d);",
                angle);
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void registerBatteryReceiver() {
        if (batteryReceiverRegistered) {
            return;
        }
        if (batteryReceiver == null) {
            batteryReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context ctx, Intent intent) {
                    updateBatteryStateFromIntent(intent, true);
                }
            };
        }
        try {
            IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            Intent sticky;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                sticky = registerReceiver(batteryReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                sticky = registerReceiver(batteryReceiver, filter);
            }
            batteryReceiverRegistered = true;
            if (sticky != null) {
                updateBatteryStateFromIntent(sticky, false);
                pushBatteryStateToWeb(batteryPct, charging);
            }
        } catch (RuntimeException ignored) {
            batteryReceiverRegistered = false;
        }
    }

    private void unregisterBatteryReceiver() {
        if (!batteryReceiverRegistered || batteryReceiver == null) {
            return;
        }
        try {
            unregisterReceiver(batteryReceiver);
        } catch (RuntimeException ignored) {
            // Ignore unregister errors if receiver was already torn down.
        }
        batteryReceiverRegistered = false;
    }

    private void updateBatteryStateFromIntent(Intent intent, boolean pushToWeb) {
        if (intent == null) {
            return;
        }
        int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
        int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        int nextPct = batteryPct;
        if (level >= 0 && scale > 0) {
            nextPct = Math.max(0, Math.min(100, Math.round((level * 100f) / scale)));
        }
        boolean nextCharging = status == BatteryManager.BATTERY_STATUS_CHARGING
                || status == BatteryManager.BATTERY_STATUS_FULL;
        boolean changed = nextPct != batteryPct || nextCharging != charging;
        batteryPct = nextPct;
        charging = nextCharging;
        if (pushToWeb && changed) {
            pushBatteryStateToWeb(nextPct, nextCharging);
        }
    }

    private void pushBatteryStateToWeb(int pct, boolean isCharging) {
        if (webView == null) {
            return;
        }
        String js = "if(window.__emberAndroidBattery)window.__emberAndroidBattery("
                + pct + "," + isCharging + ");";
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void registerProximityListener() {
        if (sensorManager == null || proximitySensor == null || proximityListenerRegistered) {
            return;
        }
        proximityCovered = false;
        if (proximityListener == null) {
            proximityListener = new SensorEventListener() {
                @Override
                public void onSensorChanged(SensorEvent event) {
                    if (event == null
                            || event.values == null
                            || event.values.length == 0
                            || proximitySensor == null) {
                        return;
                    }
                    float distance = event.values[0];
                    if (!Float.isFinite(distance)) {
                        return;
                    }
                    float maxRange = proximitySensor.getMaximumRange();
                    float threshold = (Float.isFinite(maxRange) && maxRange > 0f)
                            ? Math.min(maxRange, POCKET_PROXIMITY_MAX_CM)
                            : POCKET_PROXIMITY_MAX_CM;
                    boolean near = distance < threshold;
                    if (near && !proximityCovered) {
                        proximityCovered = true;
                        pushLifecycleToWeb("pause");
                    } else if (!near) {
                        proximityCovered = false;
                    }
                }

                @Override
                public void onAccuracyChanged(Sensor sensor, int accuracy) {
                    // No-op.
                }
            };
        }
        try {
            proximityListenerRegistered = sensorManager.registerListener(
                    proximityListener,
                    proximitySensor,
                    SensorManager.SENSOR_DELAY_NORMAL);
        } catch (RuntimeException ignored) {
            proximityListenerRegistered = false;
        }
    }

    private void unregisterProximityListener() {
        if (sensorManager == null || proximityListener == null || !proximityListenerRegistered) {
            return;
        }
        try {
            sensorManager.unregisterListener(proximityListener);
        } catch (RuntimeException ignored) {
            // Ignore unregister errors during teardown.
        }
        proximityListenerRegistered = false;
        proximityCovered = false;
    }

    private void pushLifecycleToWeb(String state) {
        if (webView == null) {
            return;
        }
        String js = "if(window.__emberAndroidLifecycle)window.__emberAndroidLifecycle('" + state + "');";
        if (Looper.myLooper() == Looper.getMainLooper()) {
            webView.evaluateJavascript(js, null);
        } else {
            webView.post(() -> {
                if (webView != null) {
                    webView.evaluateJavascript(js, null);
                }
            });
        }
    }

    public void performHaptic(String kind) {
        runOnUiThread(() -> {
            if (hapticEngine != null) {
                hapticEngine.play(webView, kind, 1.0f);
                return;
            }
            if (webView == null) {
                return;
            }
            int feedbackConstant = resolveHapticConstant(kind, Build.VERSION.SDK_INT);
            webView.performHapticFeedback(feedbackConstant);
        });
    }

    public void performHapticTap(String kind) {
        performHaptic(kind);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        applyImmersiveMode();
        applyDisplayRefreshRate(requestedRefreshHz);
        registerDisplayListener();
        registerThermalListener();
        registerBatteryReceiver();
        registerProximityListener();
        if (webView != null) {
            webView.onResume();
        }
        if (gyroBridge != null) {
            gyroBridge.refreshScreenAngle();
            gyroBridge.start();
        }
        pushLifecycleToWeb("resume");
        pushSafeInsetsToWeb();
        pushScreenAngleToWeb();
    }

    @Override
    protected void onPause() {
        resumed = false;
        unregisterDisplayListener();
        unregisterThermalListener();
        unregisterBatteryReceiver();
        unregisterProximityListener();
        if (gyroBridge != null) {
            gyroBridge.stop();
        }
        pushLifecycleToWeb("pause");
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyImmersiveMode();
        applyDisplayRefreshRate(requestedRefreshHz);
        if (webView != null) {
            webView.requestApplyInsets();
        }
        pushSafeInsetsToWeb();
        pushScreenAngleToWeb();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode();
            applyDisplayRefreshRate(requestedRefreshHz);
        } else {
            pushLifecycleToWeb("pause");
        }
    }

    @Override
    protected void onDestroy() {
        resumed = false;
        unregisterDisplayListener();
        unregisterThermalListener();
        unregisterBatteryReceiver();
        unregisterProximityListener();
        releaseFrameRateVoteLayer();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && backInvokedCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            backInvokedCallback = null;
        }
        if (gyroBridge != null) {
            gyroBridge.destroy();
        }
        if (webView != null) {
            webView.removeJavascriptInterface("emberAndroid");
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
