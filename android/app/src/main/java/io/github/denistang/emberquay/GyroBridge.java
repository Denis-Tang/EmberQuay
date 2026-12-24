package io.github.denistang.emberquay;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.view.Display;
import android.view.Surface;
import android.view.WindowManager;
import android.webkit.WebView;

import java.util.Locale;

/**
 * Native Android {@link SensorManager} gyroscope bridge feeding high-rate (up to 200 Hz)
 * angular velocity samples on a dedicated {@link HandlerThread}.
 * Prefers raw {@link Sensor#TYPE_GYROSCOPE} and falls back to differentiating
 * {@link Sensor#TYPE_GAME_ROTATION_VECTOR} when a dedicated gyroscope is absent.
 * Defaults to pull mode via {@link #drainGyroDeltas()} to avoid per-event
 * {@code evaluateJavascript} churn at 120–165 Hz, while retaining {@code __emberGyroPush}
 * fallback support when {@link #setPullMode(boolean)} is disabled.
 */
public class GyroBridge implements SensorEventListener {
    public static final int TARGET_SAMPLING_PERIOD_US = 5000; // 200 Hz
    public static final double MAX_SAMPLE_DT_SEC = 0.05;

    private static final String SENSOR_THREAD_NAME = "EmberGyroSensor";

    private final Context context;
    private final WebView webView;
    private final SensorManager sensorManager;
    private final Sensor primaryGyroSensor;
    private final Sensor fallbackRotationSensor;
    private final Sensor activeSensor;
    private final boolean usingFallback;

    private final GyroAccumulator accumulator = new GyroAccumulator();
    private final Object rotationLock = new Object();
    private final float[] prevRotationQuatBuf = new float[4];
    private final float[] currRotationQuatBuf = new float[4];
    private final double[] rotationOmegaOut = new double[3];

    private HandlerThread sensorThread;
    private Handler sensorHandler;

    private volatile boolean enabled = true;
    private volatile boolean resumed = false;
    private volatile boolean registered = false;
    private volatile boolean pullMode = true;
    private volatile int screenAngle = 90;
    private volatile int activeSamplingPeriodUs = TARGET_SAMPLING_PERIOD_US;

    private boolean hasPrevRotationQuat = false;
    private long prevRotationTimestampNs = 0L;

    /**
     * Immutable snapshot returned by {@link GyroAccumulator#drain()}.
     */
    public static final class DeltaSnapshot {
        public final double dx;
        public final double dy;
        public final double dz;
        public final double dtSec;
        public final int count;
        public final long lastTimestampNs;
        public final int screenAngle;

        public DeltaSnapshot(
                double dx,
                double dy,
                double dz,
                double dtSec,
                int count,
                long lastTimestampNs,
                int screenAngle) {
            this.dx = dx;
            this.dy = dy;
            this.dz = dz;
            this.dtSec = dtSec;
            this.count = count;
            this.lastTimestampNs = lastTimestampNs;
            this.screenAngle = screenAngle;
        }

        public boolean isEmpty() {
            return count <= 0;
        }

        public String toJson() {
            if (count <= 0) {
                return "";
            }
            StringBuilder sb = new StringBuilder(128);
            sb.append("{\"dx\":");
            sb.append(Double.toString(dx));
            sb.append(",\"dy\":");
            sb.append(Double.toString(dy));
            sb.append(",\"dz\":");
            sb.append(Double.toString(dz));
            sb.append(",\"dt\":");
            sb.append(Double.toString(dtSec));
            sb.append(",\"count\":");
            sb.append(count);
            sb.append(",\"ts\":");
            sb.append(lastTimestampNs);
            sb.append(",\"angle\":");
            sb.append(screenAngle);
            sb.append('}');
            return sb.toString();
        }
    }

    /**
     * Pure JVM thread-safe native gyroscope delta accumulator.
     * Integrates body-frame angular velocity over monotonic timestamps (clamping per-sample
     * dt to 0.05 s), rejects non-finite/non-monotonic samples, and preserves {@code lastTsNs}
     * across {@link #drain()} so inter-frame angular deltas are never lost at 120–165 Hz.
     */
    public static final class GyroAccumulator {
        private static final DeltaSnapshot EMPTY =
                new DeltaSnapshot(0.0, 0.0, 0.0, 0.0, 0, 0L, 90);

        private double dx = 0.0;
        private double dy = 0.0;
        private double dz = 0.0;
        private double dtSec = 0.0;
        private int count = 0;
        private long lastTsNs = 0L;
        private boolean hasLastTs = false;
        private int lastScreenAngle = 90;

        public synchronized boolean record(
                double wx,
                double wy,
                double wz,
                long timestampNs,
                int screenAngle) {
            if (!Double.isFinite(wx)
                    || !Double.isFinite(wy)
                    || !Double.isFinite(wz)
                    || timestampNs < 0L) {
                return false;
            }
            if (hasLastTs && timestampNs <= lastTsNs) {
                return false;
            }
            int normalizedAngle = normalizeScreenAngle(screenAngle);
            if (hasLastTs) {
                double sampleDt = (timestampNs - lastTsNs) * 1e-9;
                if (!Double.isFinite(sampleDt) || sampleDt <= 0.0) {
                    return false;
                }
                if (sampleDt > MAX_SAMPLE_DT_SEC) {
                    sampleDt = MAX_SAMPLE_DT_SEC;
                }
                double addX = wx * sampleDt;
                double addY = wy * sampleDt;
                double addZ = wz * sampleDt;
                if (!Double.isFinite(addX) || !Double.isFinite(addY) || !Double.isFinite(addZ)) {
                    return false;
                }
                dx += addX;
                dy += addY;
                dz += addZ;
                dtSec += sampleDt;
            }
            lastTsNs = timestampNs;
            hasLastTs = true;
            lastScreenAngle = normalizedAngle;
            count += 1;
            return true;
        }

        public synchronized DeltaSnapshot drain() {
            if (count <= 0) {
                return EMPTY;
            }
            DeltaSnapshot snapshot = new DeltaSnapshot(
                    dx == 0.0 ? 0.0 : dx,
                    dy == 0.0 ? 0.0 : dy,
                    dz == 0.0 ? 0.0 : dz,
                    dtSec == 0.0 ? 0.0 : dtSec,
                    count,
                    lastTsNs,
                    lastScreenAngle);
            dx = 0.0;
            dy = 0.0;
            dz = 0.0;
            dtSec = 0.0;
            count = 0;
            // Preserve lastTsNs and hasLastTs across drain() so inter-frame deltas are never dropped.
            return snapshot;
        }

        public synchronized String drainJson() {
            if (count <= 0) {
                return "";
            }
            return drain().toJson();
        }

        public synchronized void reset() {
            dx = 0.0;
            dy = 0.0;
            dz = 0.0;
            dtSec = 0.0;
            count = 0;
            lastTsNs = 0L;
            hasLastTs = false;
        }

        public synchronized long getLastTimestampNs() {
            return lastTsNs;
        }

        public synchronized boolean hasTimestampAnchor() {
            return hasLastTs;
        }
    }

    public GyroBridge(Context context, WebView webView) {
        this.context = context;
        this.webView = webView;
        this.sensorManager = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        if (this.sensorManager != null) {
            this.primaryGyroSensor = this.sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
            this.fallbackRotationSensor = this.sensorManager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR);
        } else {
            this.primaryGyroSensor = null;
            this.fallbackRotationSensor = null;
        }
        if (this.primaryGyroSensor != null) {
            this.activeSensor = this.primaryGyroSensor;
            this.usingFallback = false;
        } else {
            this.activeSensor = this.fallbackRotationSensor;
            this.usingFallback = this.fallbackRotationSensor != null;
        }
        refreshScreenAngle();
    }

    /**
     * Converts Android {@link Display#getRotation()} {@code Surface.ROTATION_*} constants
     * to screen rotation degrees ({@code 0, 90, 180, 270}), failing closed to {@code 90}.
     */
    public static int rotationToScreenAngle(int surfaceRotation) {
        switch (surfaceRotation) {
            case Surface.ROTATION_0:
                return 0;
            case Surface.ROTATION_90:
                return 90;
            case Surface.ROTATION_180:
                return 180;
            case Surface.ROTATION_270:
                return 270;
            default:
                return 90;
        }
    }

    /**
     * Normalizes an arbitrary degree angle to {@code 0 | 90 | 180 | 270}.
     */
    public static int normalizeScreenAngle(int angle) {
        int wrapped = ((angle % 360) + 360) % 360;
        return ((int) Math.round(wrapped / 90.0) * 90) % 360;
    }

    /**
     * Computes right-handed device body-frame angular velocity {@code [wx, wy, wz]} (rad/s)
     * from two consecutive {@link Sensor#TYPE_GAME_ROTATION_VECTOR} quaternions
     * ({@code [x, y, z]} or {@code [x, y, z, w]}) separated by {@code dtSec} seconds.
     * Uses {@code q_delta = q_prev^-1 * q_curr} with shortest-arc hemisphere alignment.
     * Fails closed to {@code [0, 0, 0]} for any invalid or non-finite input.
     */
    public static double[] computeRotationVectorAngularVelocity(
            float[] prevQuat,
            float[] currQuat,
            double dtSec) {
        double[] out = new double[]{0.0, 0.0, 0.0};
        computeRotationVectorAngularVelocityInto(prevQuat, currQuat, dtSec, out);
        return out;
    }

    /**
     * Zero-allocation quaternion differentiation helper writing {@code [wx, wy, wz]} into {@code out}.
     */
    private static boolean computeRotationVectorAngularVelocityInto(
            float[] prevQuat,
            float[] currQuat,
            double dtSec,
            double[] out) {
        out[0] = 0.0;
        out[1] = 0.0;
        out[2] = 0.0;
        if (prevQuat == null || currQuat == null
                || prevQuat.length < 3 || currQuat.length < 3
                || !Double.isFinite(dtSec) || dtSec <= 1e-6) {
            return false;
        }

        double x1 = prevQuat[0];
        double y1 = prevQuat[1];
        double z1 = prevQuat[2];
        if (!Double.isFinite(x1) || !Double.isFinite(y1) || !Double.isFinite(z1)) {
            return false;
        }
        double w1;
        if (prevQuat.length >= 4 && Float.isFinite(prevQuat[3])) {
            w1 = prevQuat[3];
        } else {
            double rem1 = 1.0 - (x1 * x1 + y1 * y1 + z1 * z1);
            w1 = rem1 > 0.0 ? Math.sqrt(rem1) : 0.0;
        }
        double norm1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1 + w1 * w1);
        if (!Double.isFinite(norm1) || norm1 < 1e-9) {
            return false;
        }
        x1 /= norm1;
        y1 /= norm1;
        z1 /= norm1;
        w1 /= norm1;

        double x2 = currQuat[0];
        double y2 = currQuat[1];
        double z2 = currQuat[2];
        if (!Double.isFinite(x2) || !Double.isFinite(y2) || !Double.isFinite(z2)) {
            return false;
        }
        double w2;
        if (currQuat.length >= 4 && Float.isFinite(currQuat[3])) {
            w2 = currQuat[3];
        } else {
            double rem2 = 1.0 - (x2 * x2 + y2 * y2 + z2 * z2);
            w2 = rem2 > 0.0 ? Math.sqrt(rem2) : 0.0;
        }
        double norm2 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2 + w2 * w2);
        if (!Double.isFinite(norm2) || norm2 < 1e-9) {
            return false;
        }
        x2 /= norm2;
        y2 /= norm2;
        z2 /= norm2;
        w2 /= norm2;

        // Body-frame delta quaternion: q_delta = conj(q1) * q2.
        double dw = w1 * w2 + x1 * x2 + y1 * y2 + z1 * z2;
        double dx = w1 * x2 - x1 * w2 - y1 * z2 + z1 * y2;
        double dy = w1 * y2 + x1 * z2 - y1 * w2 - z1 * x2;
        double dz = w1 * z2 - x1 * y2 + y1 * x2 - z1 * w2;

        // Shortest-arc alignment so angle lies in [0, pi].
        if (dw < 0.0) {
            dw = -dw;
            dx = -dx;
            dy = -dy;
            dz = -dz;
        }

        double vNorm = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (!Double.isFinite(vNorm) || vNorm < 1e-12) {
            return true;
        }

        double angleRad = 2.0 * Math.atan2(vNorm, dw);
        double scale = angleRad / (dtSec * vNorm);
        if (!Double.isFinite(scale)) {
            return false;
        }

        double wx = dx * scale;
        double wy = dy * scale;
        double wz = dz * scale;
        if (!Double.isFinite(wx) || !Double.isFinite(wy) || !Double.isFinite(wz)) {
            return false;
        }
        out[0] = wx;
        out[1] = wy;
        out[2] = wz;
        return true;
    }

    /**
     * Formats the JS bridge call for {@code window.__emberGyroPush(wx, wy, wz, timestampNs, screenAngle)}.
     * Returns {@code null} if any angular velocity component is non-finite.
     */
    public static String formatGyroPushJs(
            double wx,
            double wy,
            double wz,
            long timestampNs,
            int screenAngle) {
        if (!Double.isFinite(wx) || !Double.isFinite(wy) || !Double.isFinite(wz)) {
            return null;
        }
        int angle = normalizeScreenAngle(screenAngle);
        return String.format(
                Locale.ROOT,
                "if(window.__emberGyroPush)window.__emberGyroPush(%.9f,%.9f,%.9f,%d,%d);",
                wx,
                wy,
                wz,
                timestampNs,
                angle);
    }

    public synchronized void start() {
        resumed = true;
        refreshScreenAngle();
        clearRotationAnchor();
        accumulator.reset();
        updateRegistrationLocked();
    }

    public synchronized void stop() {
        resumed = false;
        clearRotationAnchor();
        accumulator.reset();
        if (sensorManager != null && registered) {
            sensorManager.unregisterListener(this);
        }
        registered = false;
        stopSensorThreadLocked();
    }

    public synchronized void destroy() {
        stop();
    }

    public synchronized void setEnabled(boolean enabled) {
        this.enabled = enabled;
        clearRotationAnchor();
        accumulator.reset();
        updateRegistrationLocked();
    }

    public void setPullMode(boolean pullMode) {
        this.pullMode = pullMode;
    }

    public boolean isPullMode() {
        return pullMode;
    }

    /**
     * Drains accumulated native gyroscope deltas since the previous frame as a compact JSON string,
     * or returns {@code ""} if no new samples arrived. Safe to call from the WebView bridge thread.
     */
    public String drainGyroDeltas() {
        return accumulator.drainJson();
    }

    public synchronized void recenter() {
        clearRotationAnchor();
        accumulator.reset();
        evaluateJs("if(window.__emberGyroRecenter)window.__emberGyroRecenter();");
    }

    private void ensureSensorThreadLocked() {
        if (sensorThread == null || !sensorThread.isAlive()) {
            sensorThread = new HandlerThread(SENSOR_THREAD_NAME);
            sensorThread.start();
            sensorHandler = new Handler(sensorThread.getLooper());
        } else if (sensorHandler == null) {
            sensorHandler = new Handler(sensorThread.getLooper());
        }
    }

    private void stopSensorThreadLocked() {
        if (sensorThread != null) {
            sensorThread.quitSafely();
            sensorThread = null;
        }
        sensorHandler = null;
    }

    private void updateRegistrationLocked() {
        if (sensorManager == null || activeSensor == null) {
            registered = false;
            stopSensorThreadLocked();
            return;
        }
        boolean shouldRun = resumed && enabled;
        if (shouldRun && !registered) {
            ensureSensorThreadLocked();
            int minDelay = activeSensor.getMinDelay();
            int periodUs = minDelay > 0
                    ? Math.max(minDelay, TARGET_SAMPLING_PERIOD_US)
                    : TARGET_SAMPLING_PERIOD_US;
            boolean ok = false;
            int chosenPeriodUs = periodUs;
            try {
                ok = sensorManager.registerListener(this, activeSensor, periodUs, 0, sensorHandler);
                if (!ok) {
                    chosenPeriodUs = SensorManager.SENSOR_DELAY_FASTEST;
                    ok = sensorManager.registerListener(
                            this, activeSensor, SensorManager.SENSOR_DELAY_FASTEST, 0, sensorHandler);
                }
            } catch (SecurityException ignored) {
                ok = false;
            }
            if (!ok) {
                chosenPeriodUs = SensorManager.SENSOR_DELAY_GAME;
                try {
                    ok = sensorManager.registerListener(
                            this, activeSensor, SensorManager.SENSOR_DELAY_GAME, 0, sensorHandler);
                } catch (SecurityException ignored) {
                    ok = false;
                }
            }
            registered = ok;
            if (ok) {
                activeSamplingPeriodUs = chosenPeriodUs;
            } else {
                stopSensorThreadLocked();
            }
        } else if (!shouldRun && registered) {
            sensorManager.unregisterListener(this);
            registered = false;
            stopSensorThreadLocked();
        } else if (!shouldRun) {
            stopSensorThreadLocked();
        }
    }

    private void clearRotationAnchor() {
        synchronized (rotationLock) {
            hasPrevRotationQuat = false;
            prevRotationTimestampNs = 0L;
        }
    }

    @SuppressWarnings("deprecation")
    public int refreshScreenAngle() {
        int rotation = Surface.ROTATION_90;
        try {
            Display display = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                display = context.getDisplay();
            }
            if (display == null) {
                WindowManager wm = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
                if (wm != null) {
                    display = wm.getDefaultDisplay();
                }
            }
            if (display != null) {
                rotation = display.getRotation();
            }
        } catch (RuntimeException ignored) {
            rotation = Surface.ROTATION_90;
        }
        screenAngle = rotationToScreenAngle(rotation);
        return screenAngle;
    }

    public int getScreenAngle() {
        return screenAngle;
    }

    public boolean isAvailable() {
        return activeSensor != null;
    }

    public String getGyroInfoJson() {
        String sensorName;
        if (primaryGyroSensor != null) {
            sensorName = "gyroscope";
        } else if (fallbackRotationSensor != null) {
            sensorName = "game_rotation_vector";
        } else {
            sensorName = "none";
        }
        return String.format(
                Locale.ROOT,
                "{\"available\":%s,\"sensor\":\"%s\",\"fallback\":%s,\"enabled\":%s,\"active\":%s,\"screenAngle\":%d,\"pullMode\":%s,\"samplingPeriodUs\":%d}",
                activeSensor != null,
                sensorName,
                usingFallback,
                enabled,
                registered,
                screenAngle,
                pullMode,
                activeSamplingPeriodUs);
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values == null || !enabled || !resumed) {
            return;
        }
        int type = event.sensor != null ? event.sensor.getType() : -1;
        if (type == Sensor.TYPE_GYROSCOPE && event.values.length >= 3) {
            dispatchSample(event.values[0], event.values[1], event.values[2], event.timestamp);
            return;
        }
        if (type == Sensor.TYPE_GAME_ROTATION_VECTOR && event.values.length >= 3) {
            double wx = 0.0;
            double wy = 0.0;
            double wz = 0.0;
            boolean hasSample = false;
            synchronized (rotationLock) {
                float x = event.values[0];
                float y = event.values[1];
                float z = event.values[2];
                float w;
                if (event.values.length >= 4 && Float.isFinite(event.values[3])) {
                    w = event.values[3];
                } else {
                    double rem = 1.0 - ((double) x * x + (double) y * y + (double) z * z);
                    w = rem > 0.0 ? (float) Math.sqrt(rem) : 0f;
                }
                currRotationQuatBuf[0] = x;
                currRotationQuatBuf[1] = y;
                currRotationQuatBuf[2] = z;
                currRotationQuatBuf[3] = w;
                if (hasPrevRotationQuat && event.timestamp > prevRotationTimestampNs) {
                    double dtSec = (event.timestamp - prevRotationTimestampNs) * 1e-9;
                    if (computeRotationVectorAngularVelocityInto(
                            prevRotationQuatBuf, currRotationQuatBuf, dtSec, rotationOmegaOut)) {
                        wx = rotationOmegaOut[0];
                        wy = rotationOmegaOut[1];
                        wz = rotationOmegaOut[2];
                        hasSample = true;
                    }
                }
                prevRotationQuatBuf[0] = currRotationQuatBuf[0];
                prevRotationQuatBuf[1] = currRotationQuatBuf[1];
                prevRotationQuatBuf[2] = currRotationQuatBuf[2];
                prevRotationQuatBuf[3] = currRotationQuatBuf[3];
                hasPrevRotationQuat = true;
                prevRotationTimestampNs = event.timestamp;
            }
            if (hasSample) {
                dispatchSample(wx, wy, wz, event.timestamp);
            }
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // No-op: zero-bias calibration runs deterministically in JS.
    }

    private void dispatchSample(double wx, double wy, double wz, long timestampNs) {
        int angle = screenAngle;
        accumulator.record(wx, wy, wz, timestampNs, angle);
        if (!pullMode) {
            String js = formatGyroPushJs(wx, wy, wz, timestampNs, angle);
            if (js != null) {
                evaluateJs(js);
            }
        }
    }

    private void evaluateJs(String js) {
        if (webView == null || js == null) {
            return;
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            webView.evaluateJavascript(js, null);
        } else {
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }
}
