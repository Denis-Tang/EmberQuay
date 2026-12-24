package io.github.denistang.emberquay;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.Surface;

import org.junit.Test;

import java.util.HashSet;
import java.util.Set;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * Pure JVM unit tests for Android shell path sanitization, origin allowlist,
 * MIME type resolution, and gyroscope orientation / quaternion math.
 */
public class AndroidShellTest {
    private static final double EPS = 1e-6;

    @Test
    public void sanitizeAssetPath_acceptsCleanWebBundlePaths() {
        assertEquals("index.html", WebAssetHandler.sanitizeAssetPath("/"));
        assertEquals("index.html", WebAssetHandler.sanitizeAssetPath("/index.html"));
        assertEquals("armory.html", WebAssetHandler.sanitizeAssetPath("/armory.html"));
        assertEquals("assets/main.js", WebAssetHandler.sanitizeAssetPath("/assets/main.js"));
        assertEquals(
                "art/harbor/pbr/stone-tone.webp",
                WebAssetHandler.sanitizeAssetPath("/art/harbor/pbr/stone-tone.webp"));
        assertEquals("art/\u6d77.jpg", WebAssetHandler.sanitizeAssetPath("/art/%E6%B5%B7.jpg"));
        assertEquals(
                "third-party-licenses/Three.js-MIT.txt",
                WebAssetHandler.sanitizeAssetPath("/third-party-licenses/Three.js-MIT.txt"));
        assertEquals("assets/a+b.js", WebAssetHandler.sanitizeAssetPath("/assets/a+b.js"));
    }

    @Test
    public void sanitizeAssetPath_rejectsTraversalEncodingNullAndSchemeAttacks() {
        String[] adversarial = new String[]{
                "/../secret",
                "/assets/../../etc/passwd",
                "/%2e%2e/x",
                "/%2E%2E/secret",
                "/%2e/index.html",
                "/%252e%252e/secret",
                "/..%5cx",
                "/assets\\main.js",
                "/%5csecret",
                "/%00",
                "/index.html\0.png",
                "/index.html%00.png",
                "/a:b",
                "/C:/Windows/win.ini",
                "/javascript:alert(1)",
                "/%3a",
                "assets/main.js",
                "",
                "//evil.example/index.html",
                "/assets//main.js",
                "/assets/",
                "/./index.html",
                "/%E0%A4%A",
                "/assets/main.js?foo=1",
                "/assets/main.js#frag",
                "/assets/bad\nline.js",
                null,
        };
        for (String bad : adversarial) {
            assertNull("Expected null for " + bad, WebAssetHandler.sanitizeAssetPath(bad));
        }
    }

    @Test
    public void isAllowedOrigin_acceptsAppAssetsAndPrivateLanLoopback() {
        String[] allowed = new String[]{
                "https://appassets.androidplatform.net/",
                "https://appassets.androidplatform.net/index.html?touch=1",
                "https://appassets.androidplatform.net/armory.html",
                "https://appassets.androidplatform.net:443/",
                "http://192.168.1.20:4174/",
                "http://192.168.0.1/?lan=1",
                "http://10.0.0.5:4174/",
                "http://172.16.0.1:4174/",
                "http://172.31.255.254:4174/",
                "http://127.0.0.1:4174/",
                "http://localhost:4174/",
                "http://[::1]:4174/",
        };
        for (String url : allowed) {
            assertTrue("Expected allowed for " + url, WebAssetHandler.isAllowedOrigin(url));
        }
    }

    @Test
    public void isAllowedOrigin_rejectsExternalNonHttpCredentialsAndSpoofedIps() {
        String[] rejected = new String[]{
                "file:///etc/passwd",
                "https://evil.example/",
                "http://evil.example/",
                "http://8.8.8.8:4174/",
                "javascript:alert(1)",
                "http://u:p@192.168.1.2:4174/",
                "http://@192.168.1.2:4174/",
                "https://u:p@appassets.androidplatform.net/",
                "http://appassets.androidplatform.net/",
                "https://appassets.androidplatform.net:8443/",
                "https://appassets.androidplatform.net.evil.example/",
                "https://192.168.1.20:4174/",
                "http://172.15.0.1:4174/",
                "http://172.32.0.1:4174/",
                "http://192.169.0.1:4174/",
                "http://169.254.169.254/",
                "http://0.0.0.0:4174/",
                "http://192.168.1.20:0/",
                "http://192.168.01.20:4174/",
                "http://2130706433:4174/",
                "data:text/html,<script>alert(1)</script>",
                "intent://scan/#Intent;end",
                "",
                null,
        };
        for (String url : rejected) {
            assertFalse("Expected rejected for " + url, WebAssetHandler.isAllowedOrigin(url));
        }
    }

    @Test
    public void mimeTypeForPath_coversAllRequiredBundleExtensions() {
        assertEquals("text/html", WebAssetHandler.mimeTypeForPath("index.html"));
        assertEquals("application/javascript", WebAssetHandler.mimeTypeForPath("assets/main.js"));
        assertEquals("application/javascript", WebAssetHandler.mimeTypeForPath("assets/chunk.mjs"));
        assertEquals("text/css", WebAssetHandler.mimeTypeForPath("assets/style.css"));
        assertEquals("application/json", WebAssetHandler.mimeTypeForPath("manifest.json"));
        assertEquals("image/svg+xml", WebAssetHandler.mimeTypeForPath("icon.svg"));
        assertEquals("image/png", WebAssetHandler.mimeTypeForPath("art/tex.PNG"));
        assertEquals("image/jpeg", WebAssetHandler.mimeTypeForPath("art/cantina.jpg"));
        assertEquals("image/jpeg", WebAssetHandler.mimeTypeForPath("art/cantina.jpeg"));
        assertEquals("image/webp", WebAssetHandler.mimeTypeForPath("art/stone.webp"));
        assertEquals("audio/wav", WebAssetHandler.mimeTypeForPath("audio/weapons.wav"));
        assertEquals("application/wasm", WebAssetHandler.mimeTypeForPath("assets/engine.wasm"));
        assertEquals("application/octet-stream", WebAssetHandler.mimeTypeForPath("assets/blob.bin"));
        assertEquals("application/octet-stream", WebAssetHandler.mimeTypeForPath(null));
    }

    @Test
    public void gyroBridge_rotationToScreenAngleMapsAllOrientationsAndFailsClosed() {
        assertEquals(0, GyroBridge.rotationToScreenAngle(Surface.ROTATION_0));
        assertEquals(90, GyroBridge.rotationToScreenAngle(Surface.ROTATION_90));
        assertEquals(180, GyroBridge.rotationToScreenAngle(Surface.ROTATION_180));
        assertEquals(270, GyroBridge.rotationToScreenAngle(Surface.ROTATION_270));
        assertEquals(90, GyroBridge.rotationToScreenAngle(-1));
        assertEquals(90, GyroBridge.rotationToScreenAngle(42));

        assertEquals(270, GyroBridge.normalizeScreenAngle(-90));
        assertEquals(0, GyroBridge.normalizeScreenAngle(360));
        assertEquals(90, GyroBridge.normalizeScreenAngle(450));
    }

    @Test
    public void gyroBridge_computeRotationVectorAngularVelocityRecoversBodyRates() {
        double dt = 0.016;
        double rate = 1.5;
        double half = (rate * dt) * 0.5;
        float s = (float) Math.sin(half);
        float c = (float) Math.cos(half);
        float[] identity = new float[]{0f, 0f, 0f, 1f};

        // Pure rotation about body +X, +Y, +Z from identity
        double[] wx = GyroBridge.computeRotationVectorAngularVelocity(identity, new float[]{s, 0f, 0f, c}, dt);
        assertArrayEquals(new double[]{rate, 0.0, 0.0}, wx, EPS);

        double[] wy = GyroBridge.computeRotationVectorAngularVelocity(identity, new float[]{0f, s, 0f, c}, dt);
        assertArrayEquals(new double[]{0.0, rate, 0.0}, wy, EPS);

        double[] wz = GyroBridge.computeRotationVectorAngularVelocity(identity, new float[]{0f, 0f, s, c}, dt);
        assertArrayEquals(new double[]{0.0, 0.0, rate}, wz, EPS);

        // Non-identity starting orientation (90 deg around Z) + body +X rotation
        float sq = (float) (Math.sqrt(2.0) * 0.5);
        float[] qStart = new float[]{0f, 0f, sq, sq};
        // qEnd = qStart * (s, 0, 0, c)
        float[] qEnd = new float[]{sq * s, sq * s, sq * c, sq * c};
        double[] bodyX = GyroBridge.computeRotationVectorAngularVelocity(qStart, qEnd, dt);
        assertArrayEquals(new double[]{rate, 0.0, 0.0}, bodyX, EPS);

        // Antipodal quaternion -qEnd represents the same orientation (shortest-arc check)
        float[] qEndNeg = new float[]{-qEnd[0], -qEnd[1], -qEnd[2], -qEnd[3]};
        double[] bodyXNeg = GyroBridge.computeRotationVectorAngularVelocity(qStart, qEndNeg, dt);
        assertArrayEquals(new double[]{rate, 0.0, 0.0}, bodyXNeg, EPS);

        // 3-element rotation vector (omitting w)
        double[] threeElem = GyroBridge.computeRotationVectorAngularVelocity(
                new float[]{0f, 0f, 0f},
                new float[]{s, 0f, 0f},
                dt);
        assertArrayEquals(new double[]{rate, 0.0, 0.0}, threeElem, EPS);

        // Fail-closed on invalid inputs
        double[] zero = new double[]{0.0, 0.0, 0.0};
        assertArrayEquals(zero, GyroBridge.computeRotationVectorAngularVelocity(null, identity, dt), 0.0);
        assertArrayEquals(zero, GyroBridge.computeRotationVectorAngularVelocity(identity, identity, 0.0), 0.0);
        assertArrayEquals(zero, GyroBridge.computeRotationVectorAngularVelocity(identity, identity, -0.016), 0.0);
        assertArrayEquals(zero, GyroBridge.computeRotationVectorAngularVelocity(
                identity, new float[]{Float.NaN, 0f, 0f, 1f}, dt), 0.0);
    }

    @Test
    public void gyroBridge_formatGyroPushJsFormatsCleanlyAndRejectsNonFinite() {
        String js = GyroBridge.formatGyroPushJs(-0.5, 0.25, 1.0, 1234567890L, 90);
        assertNotNull(js);
        assertTrue(js.contains("window.__emberGyroPush("));
        assertTrue(js.contains("1234567890,90)"));
        assertTrue(js.contains("-0.500000000,0.250000000,1.000000000"));

        assertNull(GyroBridge.formatGyroPushJs(Double.NaN, 0.0, 0.0, 100L, 90));
        assertNull(GyroBridge.formatGyroPushJs(0.0, Double.POSITIVE_INFINITY, 0.0, 100L, 90));
        assertNull(GyroBridge.formatGyroPushJs(0.0, 0.0, Double.NEGATIVE_INFINITY, 100L, 90));
    }

    @Test
    public void selectBestDisplayMode_picksHighRefreshIn120To165AndCaps240Hz() {
        MainActivity.DisplayModeCandidate[] gamingPanel = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, 60f),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, 90f),
                new MainActivity.DisplayModeCandidate(3, 1080, 2400, 120f),
                new MainActivity.DisplayModeCandidate(4, 1080, 2400, 144f),
                new MainActivity.DisplayModeCandidate(5, 1080, 2400, 165f),
        };
        MainActivity.DisplayModeChoice auto165 = MainActivity.selectBestDisplayMode(
                gamingPanel, 1080, 2400, 0f, MainActivity.MIN_HRR_HZ, MainActivity.MAX_HRR_HZ);
        assertNotNull(auto165);
        assertEquals(5, auto165.modeId);
        assertEquals(165f, auto165.refreshRate, 0.01f);

        MainActivity.DisplayModeCandidate[] panel144 = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, 60f),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, 120f),
                new MainActivity.DisplayModeCandidate(3, 1080, 2400, 144f),
        };
        MainActivity.DisplayModeChoice auto144 = MainActivity.selectBestDisplayMode(
                panel144, 1080, 2400, 0f, 120f, 165f);
        assertNotNull(auto144);
        assertEquals(3, auto144.modeId);
        assertEquals(144f, auto144.refreshRate, 0.01f);

        // 240 Hz panel must cap at <= 165 Hz in auto mode.
        MainActivity.DisplayModeCandidate[] panel240With120 = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, 60f),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, 120f),
                new MainActivity.DisplayModeCandidate(3, 1080, 2400, 240f),
        };
        MainActivity.DisplayModeChoice capped120 = MainActivity.selectBestDisplayMode(
                panel240With120, 1080, 2400, 0f, 120f, 165f);
        assertNotNull(capped120);
        assertEquals(2, capped120.modeId);
        assertEquals(120f, capped120.refreshRate, 0.01f);

        MainActivity.DisplayModeCandidate[] panel240With165 = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, 60f),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, 144f),
                new MainActivity.DisplayModeCandidate(3, 1080, 2400, 165f),
                new MainActivity.DisplayModeCandidate(4, 1080, 2400, 240f),
        };
        MainActivity.DisplayModeChoice capped165 = MainActivity.selectBestDisplayMode(
                panel240With165, 1080, 2400, -1f, 120f, 165f);
        assertNotNull(capped165);
        assertEquals(3, capped165.modeId);
        assertEquals(165f, capped165.refreshRate, 0.01f);

        // 119.88 Hz panel within [119.5, 165.5] tolerance.
        MainActivity.DisplayModeCandidate[] fractional120 = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, 59.94f),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, 119.88f),
        };
        MainActivity.DisplayModeChoice fracChoice = MainActivity.selectBestDisplayMode(
                fractional120, 1080, 2400, 0f, 120f, 165f);
        assertNotNull(fracChoice);
        assertEquals(2, fracChoice.modeId);
        assertEquals(119.88f, fracChoice.refreshRate, 0.01f);
    }

    @Test
    public void selectBestDisplayMode_handles60And90FallbackExplicitClampResolutionAndInvalidInputs() {
        // 60 Hz & 90 Hz graceful fallback when panel has no >=120 Hz mode.
        MainActivity.DisplayModeCandidate[] panel60 = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2340, 60f),
        };
        MainActivity.DisplayModeChoice choice60 = MainActivity.selectBestDisplayMode(
                panel60, 1080, 2340, 0f, 120f, 165f);
        assertNotNull(choice60);
        assertEquals(60f, choice60.refreshRate, 0.01f);

        MainActivity.DisplayModeCandidate[] panel90 = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, 60f),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, 90f),
        };
        MainActivity.DisplayModeChoice choice90 = MainActivity.selectBestDisplayMode(
                panel90, 1080, 2400, 0f, 120f, 165f);
        assertNotNull(choice90);
        assertEquals(2, choice90.modeId);
        assertEquals(90f, choice90.refreshRate, 0.01f);

        // Explicit requestedHz clamping [30, 165] & nearest match.
        MainActivity.DisplayModeCandidate[] multiHz = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, 30f),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, 60f),
                new MainActivity.DisplayModeCandidate(3, 1080, 2400, 90f),
                new MainActivity.DisplayModeCandidate(4, 1080, 2400, 120f),
                new MainActivity.DisplayModeCandidate(5, 1080, 2400, 144f),
                new MainActivity.DisplayModeCandidate(6, 1080, 2400, 165f),
                new MainActivity.DisplayModeCandidate(7, 1080, 2400, 240f),
        };
        assertEquals(120f, MainActivity.selectBestDisplayMode(multiHz, 1080, 2400, 120f, 120f, 165f).refreshRate, 0.01f);
        assertEquals(144f, MainActivity.selectBestDisplayMode(multiHz, 1080, 2400, 135f, 120f, 165f).refreshRate, 0.01f);
        assertEquals(120f, MainActivity.selectBestDisplayMode(multiHz, 1080, 2400, 130f, 120f, 165f).refreshRate, 0.01f);
        assertEquals(165f, MainActivity.selectBestDisplayMode(multiHz, 1080, 2400, 240f, 120f, 165f).refreshRate, 0.01f);
        assertEquals(30f, MainActivity.selectBestDisplayMode(multiHz, 1080, 2400, 10f, 120f, 165f).refreshRate, 0.01f);

        // Same physical resolution preference (and fallback to all modes only when none match).
        MainActivity.DisplayModeCandidate[] mixedRes = new MainActivity.DisplayModeCandidate[]{
                new MainActivity.DisplayModeCandidate(10, 1080, 2400, 60f),
                new MainActivity.DisplayModeCandidate(11, 1080, 2400, 120f),
                new MainActivity.DisplayModeCandidate(20, 1440, 3200, 165f),
        };
        MainActivity.DisplayModeChoice sameResChoice = MainActivity.selectBestDisplayMode(
                mixedRes, 1080, 2400, 0f, 120f, 165f);
        assertNotNull(sameResChoice);
        assertEquals(11, sameResChoice.modeId);
        assertEquals(1080, sameResChoice.physicalWidth);
        assertEquals(120f, sameResChoice.refreshRate, 0.01f);

        MainActivity.DisplayModeChoice noMatchFallback = MainActivity.selectBestDisplayMode(
                mixedRes, 720, 1600, 0f, 120f, 165f);
        assertNotNull(noMatchFallback);
        assertEquals(20, noMatchFallback.modeId);
        assertEquals(165f, noMatchFallback.refreshRate, 0.01f);

        // Fail-closed on null, empty, and non-finite inputs.
        assertNull(MainActivity.selectBestDisplayMode(null, 1080, 2400, 0f, 120f, 165f));
        assertNull(MainActivity.selectBestDisplayMode(new MainActivity.DisplayModeCandidate[0], 1080, 2400, 0f, 120f, 165f));
        assertNull(MainActivity.selectBestDisplayMode(panel90, 1080, 2400, Float.NaN, 120f, 165f));
        assertNull(MainActivity.selectBestDisplayMode(panel90, 1080, 2400, Float.POSITIVE_INFINITY, 120f, 165f));
        assertNull(MainActivity.selectBestDisplayMode(panel90, 1080, 2400, 0f, Float.NaN, 165f));
        MainActivity.DisplayModeCandidate[] allInvalid = new MainActivity.DisplayModeCandidate[]{
                null,
                new MainActivity.DisplayModeCandidate(1, 1080, 2400, Float.NaN),
                new MainActivity.DisplayModeCandidate(2, 1080, 2400, -60f),
                new MainActivity.DisplayModeCandidate(3, 1080, 2400, Float.POSITIVE_INFINITY),
        };
        assertNull(MainActivity.selectBestDisplayMode(allInvalid, 1080, 2400, 0f, 120f, 165f));
    }

    @Test
    public void gyroAccumulator_drainZeroesDeltasPreservesAnchorClampsDtAndFormatsJson() {
        GyroBridge.GyroAccumulator acc = new GyroBridge.GyroAccumulator();
        assertEquals("", acc.drainJson());
        assertTrue(acc.drain().isEmpty());
        assertFalse(acc.hasTimestampAnchor());

        // First sample anchors timestamp with count=1 and zero delta.
        long t0 = 1_000_000_000L;
        assertTrue(acc.record(1.0, -0.5, 0.25, t0, 90));
        assertTrue(acc.hasTimestampAnchor());
        assertEquals(t0, acc.getLastTimestampNs());

        // Two 200 Hz (5 ms) samples before first drain.
        long t1 = t0 + 5_000_000L;
        long t2 = t1 + 5_000_000L;
        assertTrue(acc.record(2.0, -1.0, 0.5, t1, 90));
        assertTrue(acc.record(4.0, -2.0, 1.0, t2, 90));

        GyroBridge.DeltaSnapshot snap1 = acc.drain();
        assertFalse(snap1.isEmpty());
        assertEquals(3, snap1.count);
        assertEquals(0.010, snap1.dtSec, EPS);
        assertEquals(2.0 * 0.005 + 4.0 * 0.005, snap1.dx, EPS);
        assertEquals(-1.0 * 0.005 + -2.0 * 0.005, snap1.dy, EPS);
        assertEquals(0.5 * 0.005 + 1.0 * 0.005, snap1.dz, EPS);
        assertEquals(t2, snap1.lastTimestampNs);
        assertEquals(90, snap1.screenAngle);

        // JSON format check (pure Java StringBuilder, no org.json dependency).
        String json1 = snap1.toJson();
        assertTrue(json1.startsWith("{\"dx\":"));
        assertTrue(json1.contains("\"dy\":"));
        assertTrue(json1.contains("\"dz\":"));
        assertTrue(json1.contains("\"dt\":"));
        assertTrue(json1.contains("\"count\":3"));
        assertTrue(json1.contains("\"ts\":" + t2));
        assertTrue(json1.contains("\"angle\":90}"));

        // Immediate second drain with no new samples returns empty & zeroes deltas,
        // while preserving lastTsNs anchor.
        GyroBridge.DeltaSnapshot emptySnap = acc.drain();
        assertTrue(emptySnap.isEmpty());
        assertEquals(0, emptySnap.count);
        assertEquals(0.0, emptySnap.dx, 0.0);
        assertEquals(0.0, emptySnap.dy, 0.0);
        assertEquals(0.0, emptySnap.dz, 0.0);
        assertEquals(0.0, emptySnap.dtSec, 0.0);
        assertEquals("", emptySnap.toJson());
        assertEquals("", acc.drainJson());
        assertTrue(acc.hasTimestampAnchor());
        assertEquals(t2, acc.getLastTimestampNs());

        // Next sample after drain integrates from preserved t2 anchor (zero lost inter-frame delta!).
        long t3 = t2 + 5_000_000L;
        assertTrue(acc.record(3.0, 1.5, -0.5, t3, 270));
        GyroBridge.DeltaSnapshot snap2 = acc.drain();
        assertEquals(1, snap2.count);
        assertEquals(0.005, snap2.dtSec, EPS);
        assertEquals(3.0 * 0.005, snap2.dx, EPS);
        assertEquals(1.5 * 0.005, snap2.dy, EPS);
        assertEquals(-0.5 * 0.005, snap2.dz, EPS);
        assertEquals(t3, snap2.lastTimestampNs);
        assertEquals(270, snap2.screenAngle);

        // Non-monotonic, negative timestamp, and non-finite inputs are rejected cleanly.
        assertFalse(acc.record(1.0, 0.0, 0.0, t3, 90));
        assertFalse(acc.record(1.0, 0.0, 0.0, t3 - 1000L, 90));
        assertFalse(acc.record(1.0, 0.0, 0.0, -1L, 90));
        assertFalse(acc.record(Double.NaN, 0.0, 0.0, t3 + 5_000_000L, 90));
        assertFalse(acc.record(0.0, Double.POSITIVE_INFINITY, 0.0, t3 + 5_000_000L, 90));
        assertFalse(acc.record(0.0, 0.0, Double.NEGATIVE_INFINITY, t3 + 5_000_000L, 90));
        assertEquals("", acc.drainJson());
        assertEquals(t3, acc.getLastTimestampNs());

        // Per-sample dt hitch clamp at 0.05 s (500 ms gap clamps to 0.05 s).
        long t4 = t3 + 500_000_000L;
        assertTrue(acc.record(2.0, -4.0, 1.0, t4, 0));
        GyroBridge.DeltaSnapshot clampedSnap = acc.drain();
        assertEquals(0.05, clampedSnap.dtSec, EPS);
        assertEquals(0.10, clampedSnap.dx, EPS);
        assertEquals(-0.20, clampedSnap.dy, EPS);
        assertEquals(0.05, clampedSnap.dz, EPS);
        assertEquals(0, clampedSnap.screenAngle);

        // reset() zeroes BOTH deltas AND lastTsNs anchor.
        assertTrue(acc.record(1.0, 1.0, 1.0, t4 + 5_000_000L, 90));
        acc.reset();
        assertFalse(acc.hasTimestampAnchor());
        assertEquals(0L, acc.getLastTimestampNs());
        assertTrue(acc.drain().isEmpty());
        assertEquals("", acc.drainJson());

        // First sample after reset() re-anchors cleanly with zero integrated delta.
        long t5 = t4 + 20_000_000L;
        assertTrue(acc.record(5.0, 5.0, 5.0, t5, 90));
        GyroBridge.DeltaSnapshot postReset = acc.drain();
        assertEquals(1, postReset.count);
        assertEquals(0.0, postReset.dtSec, 0.0);
        assertEquals(0.0, postReset.dx, 0.0);
        assertEquals(0.0, postReset.dy, 0.0);
        assertEquals(0.0, postReset.dz, 0.0);
        assertEquals(t5, postReset.lastTimestampNs);
    }

    @Test
    public void classifyDeviceTier_separatesLowMidAndFlagshipCleanly() {
        // Low-end devices, power-save mode, and severe thermal throttling -> low.
        assertEquals("low", MainActivity.classifyDeviceTier(3072, true, 4, 60f, false, 0, ""));
        assertEquals("low", MainActivity.classifyDeviceTier(4096, false, 8, 60f, false, 0, "SM6225"));
        assertEquals("low", MainActivity.classifyDeviceTier(8192, false, 8, 120f, true, 0, "SM8550"));
        assertEquals("low", MainActivity.classifyDeviceTier(12288, false, 8, 165f, false, 3, "SM8750"));

        // Mid-range devices and moderate thermal throttling -> mid.
        assertEquals("mid", MainActivity.classifyDeviceTier(6144, false, 8, 120f, false, 0, "SM8250"));
        assertEquals("mid", MainActivity.classifyDeviceTier(8192, false, 8, 120f, false, 0, "SM7475"));
        assertEquals("mid", MainActivity.classifyDeviceTier(12288, false, 8, 165f, false, 2, "SM8750"));
        assertEquals("mid", MainActivity.classifyDeviceTier(0, false, 0, Float.NaN, false, 0, null));

        // Flagship devices -> flagship.
        assertEquals("flagship", MainActivity.classifyDeviceTier(12288, false, 8, 165f, false, 0, "SM8750"));
        assertEquals("flagship", MainActivity.classifyDeviceTier(12288, false, 8, 144f, false, 0, ""));
        assertEquals("flagship", MainActivity.classifyDeviceTier(8192, false, 8, 120f, false, 0, "SM8650"));
    }

    @Test
    public void resolveHapticConstant_mapsCombatPrioritiesWithApiFallbacks() {
        assertEquals(HapticFeedbackConstants.CONFIRM, MainActivity.resolveHapticConstant("kill", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.CONFIRM, MainActivity.resolveHapticConstant("headshot", Build.VERSION_CODES.VANILLA_ICE_CREAM));
        assertEquals(HapticFeedbackConstants.LONG_PRESS, MainActivity.resolveHapticConstant("kill", Build.VERSION_CODES.Q));

        assertEquals(HapticFeedbackConstants.REJECT, MainActivity.resolveHapticConstant("hurt", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.REJECT, MainActivity.resolveHapticConstant("empty", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.LONG_PRESS, MainActivity.resolveHapticConstant("hurt", Build.VERSION_CODES.Q));

        assertEquals(HapticFeedbackConstants.TEXT_HANDLE_MOVE, MainActivity.resolveHapticConstant("fire", Build.VERSION_CODES.O_MR1));
        assertEquals(HapticFeedbackConstants.TEXT_HANDLE_MOVE, MainActivity.resolveHapticConstant("tick", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.CLOCK_TICK, MainActivity.resolveHapticConstant("fire", Build.VERSION_CODES.O));

        assertEquals(HapticFeedbackConstants.CLOCK_TICK, MainActivity.resolveHapticConstant("hit", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.CLOCK_TICK, MainActivity.resolveHapticConstant("sniper", Build.VERSION_CODES.R));

        assertEquals(HapticFeedbackConstants.KEYBOARD_TAP, MainActivity.resolveHapticConstant("reload", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.KEYBOARD_TAP, MainActivity.resolveHapticConstant("reloadDone", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.KEYBOARD_TAP, MainActivity.resolveHapticConstant("swap", Build.VERSION_CODES.R));
        assertEquals(HapticFeedbackConstants.KEYBOARD_TAP, MainActivity.resolveHapticConstant(null, Build.VERSION_CODES.R));
    }

    @Test
    public void hapticEngine_headshotProducesCrispDoubleTapWaveform() {
        HapticEngine.WaveformSpec headshot = HapticEngine.buildWaveformSpec("headshot", 1.0f);
        assertNotNull(headshot);
        assertEquals(headshot.timings.length, headshot.amplitudes.length);
        assertTrue("Headshot waveform must encode double-tap timing slots", headshot.timings.length >= 4);
        assertEquals(2, headshot.pulseCount());
        assertTrue("Headshot pulses must be separated by an explicit silence gap", headshot.hasSilenceGapBetweenPulses());
        assertEquals(255, headshot.maxAmplitude());
        assertTrue("Headshot second tap amplitude must reach peak impact", headshot.amplitudes[3] >= headshot.amplitudes[1]);
        assertTrue("Headshot must expose API 30+ composition primitives", headshot.primitives.length >= 2);
    }

    @Test
    public void hapticEngine_sniperOutweighsRifleAndPistolWithDistinctSignatures() {
        HapticEngine.WaveformSpec sniper = HapticEngine.buildWaveformSpec("sniper", 1.0f);
        HapticEngine.WaveformSpec fire = HapticEngine.buildWaveformSpec("fire", 1.0f);
        HapticEngine.WaveformSpec pistol = HapticEngine.buildWaveformSpec("pistol", 1.0f);
        HapticEngine.WaveformSpec knifeLight = HapticEngine.buildWaveformSpec("knife_light", 1.0f);
        HapticEngine.WaveformSpec knifeHeavy = HapticEngine.buildWaveformSpec("knife_heavy", 1.0f);
        HapticEngine.WaveformSpec hit = HapticEngine.buildWaveformSpec("hit", 1.0f);
        HapticEngine.WaveformSpec headshot = HapticEngine.buildWaveformSpec("headshot", 1.0f);
        HapticEngine.WaveformSpec reload = HapticEngine.buildWaveformSpec("reload", 1.0f);
        HapticEngine.WaveformSpec reloadDone = HapticEngine.buildWaveformSpec("reloadDone", 1.0f);

        assertNotNull(sniper);
        assertNotNull(fire);
        assertNotNull(pistol);
        assertNotNull(knifeLight);
        assertNotNull(knifeHeavy);
        assertNotNull(hit);
        assertNotNull(headshot);
        assertNotNull(reload);
        assertNotNull(reloadDone);

        // Sniper 2-stage bolt kick has strictly greater duration and tactile energy than rifle & pistol.
        assertEquals(2, sniper.pulseCount());
        assertTrue(sniper.hasSilenceGapBetweenPulses());
        assertTrue(sniper.totalDurationMs() > fire.totalDurationMs());
        assertTrue(sniper.totalDurationMs() > pistol.totalDurationMs());
        assertTrue(sniper.totalEnergy() > fire.totalEnergy());
        assertTrue(fire.totalEnergy() > pistol.totalEnergy());

        // Rifle vs pistol must have distinct one-shot timings and amplitudes.
        assertNotEquals(fire.timings[0], pistol.timings[0]);
        assertNotEquals(fire.amplitudes[0], pistol.amplitudes[0]);
        assertTrue(fire.timings[0] > pistol.timings[0]);

        // Heavy melee vs light melee, headshot vs body hit, reload vs reloadDone must all differ.
        assertTrue(knifeHeavy.totalDurationMs() > knifeLight.totalDurationMs());
        assertTrue(knifeHeavy.totalEnergy() > knifeLight.totalEnergy());
        assertNotEquals(hit.signatureKey(), headshot.signatureKey());
        assertNotEquals(reload.signatureKey(), reloadDone.signatureKey());
    }

    @Test
    public void hapticEngine_allTwelveCombatKindsArePairwiseDistinctAndScaleWithIntensity() {
        String[] requiredKinds = new String[]{
                "fire",
                "sniper",
                "pistol",
                "knife_light",
                "knife_heavy",
                "hit",
                "headshot",
                "kill",
                "reload",
                "reloadDone",
                "slide",
                "heartbeat",
        };
        Set<String> signatures = new HashSet<>();
        for (String kind : requiredKinds) {
            HapticEngine.WaveformSpec spec = HapticEngine.buildWaveformSpec(kind, 1.0f);
            assertNotNull("Expected non-null spec for " + kind, spec);
            assertTrue("Expected non-empty timings for " + kind, spec.timings.length > 0);
            assertEquals("Timings and amplitudes length mismatch for " + kind, spec.timings.length, spec.amplitudes.length);
            assertTrue("Expected at least one active pulse for " + kind, spec.pulseCount() >= 1);
            assertTrue("Expected positive duration for " + kind, spec.totalDurationMs() > 0L);
            assertTrue("Expected composition primitives for " + kind, spec.primitives.length > 0);
            assertEquals(spec.primitives.length, spec.primitiveScales.length);
            assertEquals(spec.primitives.length, spec.primitiveDelaysMs.length);
            for (int amp : spec.amplitudes) {
                assertTrue("Amplitude out of [0,255] for " + kind, amp >= 0 && amp <= 255);
            }
            for (float scale : spec.primitiveScales) {
                assertTrue("Primitive scale out of (0,1] for " + kind, scale > 0f && scale <= 1.0f);
            }
            assertTrue("Duplicate haptic waveform signature detected for " + kind, signatures.add(spec.signatureKey()));
        }
        assertEquals(requiredKinds.length, signatures.size());

        // Specific tactile profile sanity checks: kill 3-pulse climb, muted slide & heartbeat.
        HapticEngine.WaveformSpec kill = HapticEngine.buildWaveformSpec("kill", 1.0f);
        HapticEngine.WaveformSpec slide = HapticEngine.buildWaveformSpec("slide", 1.0f);
        HapticEngine.WaveformSpec heartbeat = HapticEngine.buildWaveformSpec("heartbeat", 1.0f);
        assertEquals(3, kill.pulseCount());
        assertTrue(slide.maxAmplitude() <= 100);
        assertEquals(2, heartbeat.pulseCount());
        assertTrue(heartbeat.hasSilenceGapBetweenPulses());

        // Intensity scaling reduces amplitude proportionally and clamps >1.0f safely to <=255.
        HapticEngine.WaveformSpec sniperFull = HapticEngine.buildWaveformSpec("sniper", 1.0f);
        HapticEngine.WaveformSpec sniperHalf = HapticEngine.buildWaveformSpec("sniper", 0.5f);
        HapticEngine.WaveformSpec sniperOver = HapticEngine.buildWaveformSpec("sniper", 2.5f);
        assertNotNull(sniperFull);
        assertNotNull(sniperHalf);
        assertNotNull(sniperOver);
        assertTrue(sniperHalf.maxAmplitude() < sniperFull.maxAmplitude());
        assertTrue(sniperHalf.totalEnergy() < sniperFull.totalEnergy());
        assertEquals(sniperFull.signatureKey(), sniperOver.signatureKey());
    }

    @Test
    public void hapticEngine_buildWaveformSpecFailsClosedOnInvalidIntensityOrUnknownKind() {
        assertNull(HapticEngine.buildWaveformSpec("fire", 0.0f));
        assertNull(HapticEngine.buildWaveformSpec("fire", -0.25f));
        assertNull(HapticEngine.buildWaveformSpec("fire", Float.NaN));
        assertNull(HapticEngine.buildWaveformSpec("fire", Float.POSITIVE_INFINITY));
        assertNull(HapticEngine.buildWaveformSpec("fire", Float.NEGATIVE_INFINITY));

        assertNull(HapticEngine.buildWaveformSpec(null, 1.0f));
        assertNull(HapticEngine.buildWaveformSpec("", 1.0f));
        assertNull(HapticEngine.buildWaveformSpec("   ", 1.0f));
        assertNull(HapticEngine.buildWaveformSpec("bogus", 1.0f));
        assertNull(HapticEngine.buildWaveformSpec("unknown_event", 1.0f));
    }
}
