package io.github.denistang.emberquay;

import android.webkit.JavascriptInterface;

/**
 * JavaScript bridge exposed to the Ember Quay WebView as {@code window.emberAndroid}.
 */
public class AndroidBridge {
    private final MainActivity activity;
    private final GyroBridge gyroBridge;

    public AndroidBridge(MainActivity activity, GyroBridge gyroBridge) {
        this.activity = activity;
        this.gyroBridge = gyroBridge;
    }

    @JavascriptInterface
    public boolean isAndroid() {
        return true;
    }

    @JavascriptInterface
    public String getVersion() {
        return BuildConfig.VERSION_NAME;
    }

    @JavascriptInterface
    public String getGyroInfo() {
        if (gyroBridge == null) {
            return "{\"available\":false,\"sensor\":\"none\",\"fallback\":false,\"enabled\":false,\"active\":false,\"screenAngle\":90}";
        }
        return gyroBridge.getGyroInfoJson();
    }

    @JavascriptInterface
    public void setGyroEnabled(boolean enabled) {
        if (activity == null || gyroBridge == null) {
            return;
        }
        activity.runOnUiThread(() -> gyroBridge.setEnabled(enabled));
    }

    @JavascriptInterface
    public void recenterGyro() {
        if (activity == null || gyroBridge == null) {
            return;
        }
        activity.runOnUiThread(gyroBridge::recenter);
    }

    @JavascriptInterface
    public String getSafeInsets() {
        if (activity == null) {
            return "{\"top\":0,\"right\":0,\"bottom\":0,\"left\":0}";
        }
        return activity.getSafeInsetsJson();
    }

    @JavascriptInterface
    public int getScreenAngle() {
        if (gyroBridge == null) {
            return 90;
        }
        return gyroBridge.getScreenAngle();
    }

    @JavascriptInterface
    public void hapticTap(String kind) {
        if (activity == null) {
            return;
        }
        activity.performHaptic(kind);
    }

    @JavascriptInterface
    public String drainGyroDeltas() {
        if (gyroBridge == null) {
            return "";
        }
        return gyroBridge.drainGyroDeltas();
    }

    @JavascriptInterface
    public String getDisplayInfo() {
        if (activity == null) {
            return MainActivity.DEFAULT_DISPLAY_INFO_JSON;
        }
        return activity.getDisplayInfoJson();
    }

    @JavascriptInterface
    public void setTargetRefreshRate(float hz) {
        if (activity == null) {
            return;
        }
        activity.setTargetRefreshRate(hz);
    }

    @JavascriptInterface
    public String getDeviceTierInfo() {
        if (activity == null) {
            return MainActivity.DEFAULT_DEVICE_TIER_INFO_JSON;
        }
        return activity.getDeviceTierInfoJson();
    }
}
