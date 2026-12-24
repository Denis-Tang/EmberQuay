package io.github.denistang.emberquay;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.View;

import java.util.Arrays;

/**
 * Linear-actuator haptic waveform and composition engine for Android combat feedback.
 * <p>
 * Pure JVM {@link #buildWaveformSpec(String, float)} synthesizes 12 distinct combat tactile
 * signatures (timings, amplitudes, and API 30+ {@link VibrationEffect.Composition} primitives)
 * with fail-closed validation on invalid kinds or non-positive/non-finite intensities.
 * Hardware execution prefers API 31+ {@link VibratorManager} and API 30+ primitive compositions
 * when supported by the actuator, gracefully degrading to {@link VibrationEffect#createWaveform},
 * {@link VibrationEffect#createOneShot}, and {@link View#performHapticFeedback(int)}.
 */
public class HapticEngine {
    private static final float MIN_PRIMITIVE_SCALE = 0.05f;

    private final Vibrator vibrator;

    /**
     * Pure JVM immutable descriptor of a tactile waveform and optional primitive composition.
     */
    public static final class WaveformSpec {
        public final String kind;
        public final long[] timings;
        public final int[] amplitudes;
        public final int[] primitives;
        public final float[] primitiveScales;
        public final int[] primitiveDelaysMs;

        public WaveformSpec(
                String kind,
                long[] timings,
                int[] amplitudes,
                int[] primitives,
                float[] primitiveScales,
                int[] primitiveDelaysMs) {
            this.kind = kind;
            this.timings = timings != null ? timings.clone() : new long[0];
            this.amplitudes = amplitudes != null ? amplitudes.clone() : new int[0];
            this.primitives = primitives != null ? primitives.clone() : new int[0];
            this.primitiveScales = primitiveScales != null ? primitiveScales.clone() : new float[0];
            this.primitiveDelaysMs = primitiveDelaysMs != null ? primitiveDelaysMs.clone() : new int[0];
        }

        public long totalDurationMs() {
            long total = 0L;
            for (long t : timings) {
                total += Math.max(0L, t);
            }
            return total;
        }

        public long activeDurationMs() {
            long active = 0L;
            int len = Math.min(timings.length, amplitudes.length);
            for (int i = 0; i < len; i++) {
                if (timings[i] > 0L && amplitudes[i] > 0) {
                    active += timings[i];
                }
            }
            return active;
        }

        public int pulseCount() {
            int pulses = 0;
            int len = Math.min(timings.length, amplitudes.length);
            for (int i = 0; i < len; i++) {
                if (timings[i] > 0L && amplitudes[i] > 0) {
                    pulses += 1;
                }
            }
            return pulses;
        }

        public int maxAmplitude() {
            int peak = 0;
            for (int amp : amplitudes) {
                if (amp > peak) {
                    peak = amp;
                }
            }
            return peak;
        }

        public double totalEnergy() {
            double energy = 0.0;
            int len = Math.min(timings.length, amplitudes.length);
            for (int i = 0; i < len; i++) {
                if (timings[i] > 0L && amplitudes[i] > 0) {
                    energy += (double) timings[i] * amplitudes[i];
                }
            }
            return energy;
        }

        public boolean hasSilenceGapBetweenPulses() {
            boolean seenPulse = false;
            boolean seenGapAfterPulse = false;
            int len = Math.min(timings.length, amplitudes.length);
            for (int i = 0; i < len; i++) {
                if (timings[i] <= 0L) {
                    continue;
                }
                if (amplitudes[i] > 0) {
                    if (seenGapAfterPulse) {
                        return true;
                    }
                    seenPulse = true;
                } else if (seenPulse) {
                    seenGapAfterPulse = true;
                }
            }
            return false;
        }

        public String signatureKey() {
            return Arrays.toString(timings)
                    + "|" + Arrays.toString(amplitudes)
                    + "|" + Arrays.toString(primitives)
                    + "|" + Arrays.toString(primitiveDelaysMs);
        }
    }

    @SuppressWarnings("deprecation")
    public HapticEngine(Context context) {
        Vibrator resolved = null;
        if (context != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    VibratorManager manager =
                            (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                    if (manager != null) {
                        resolved = manager.getDefaultVibrator();
                    }
                } else {
                    resolved = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
                }
            } catch (RuntimeException ignored) {
                resolved = null;
            }
        }
        this.vibrator = resolved;
    }

    private static int scaleAmp(int baseAmp, float clampedIntensity) {
        int scaled = Math.round(baseAmp * clampedIntensity);
        return Math.max(1, Math.min(255, scaled));
    }

    private static float scalePrimitive(float baseScale, float clampedIntensity) {
        float scaled = baseScale * clampedIntensity;
        return Math.max(MIN_PRIMITIVE_SCALE, Math.min(1.0f, scaled));
    }

    private static int[] toDefaultAmplitudes(int[] amplitudes) {
        int[] out = new int[amplitudes.length];
        for (int i = 0; i < amplitudes.length; i++) {
            out[i] = amplitudes[i] > 0 ? VibrationEffect.DEFAULT_AMPLITUDE : 0;
        }
        return out;
    }

    /**
     * Pure JVM waveform synthesizer mapping combat haptic kinds to distinct timing, amplitude,
     * and primitive composition signatures.
     * <p>
     * Fails closed (returns {@code null}) when {@code kind} is {@code null}, blank, or unknown,
     * or when {@code intensity} is non-finite or {@code <= 0f}.
     */
    public static WaveformSpec buildWaveformSpec(String kind, float intensity) {
        if (kind == null) {
            return null;
        }
        String normalized = kind.trim();
        if (normalized.isEmpty()) {
            return null;
        }
        if (!Float.isFinite(intensity) || intensity <= 0f) {
            return null;
        }
        float s = Math.min(1.0f, intensity);

        switch (normalized) {
            case "fire":
                // Tight 14 ms rifle punch
                return new WaveformSpec(
                        "fire",
                        new long[]{14L},
                        new int[]{scaleAmp(175, s)},
                        new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK},
                        new float[]{scalePrimitive(0.68f, s)},
                        new int[]{0});

            case "sniper":
                // Heavy 2-stage bolt kick: primary recoil impulse + mechanical follow-through
                return new WaveformSpec(
                        "sniper",
                        new long[]{0L, 22L, 18L, 36L},
                        new int[]{0, scaleAmp(255, s), 0, scaleAmp(195, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                                VibrationEffect.Composition.PRIMITIVE_CLICK,
                        },
                        new float[]{scalePrimitive(1.0f, s), scalePrimitive(0.72f, s)},
                        new int[]{0, 24});

            case "pistol":
                // Snappy 9 ms sear click
                return new WaveformSpec(
                        "pistol",
                        new long[]{9L},
                        new int[]{scaleAmp(135, s)},
                        new int[]{VibrationEffect.Composition.PRIMITIVE_CLICK},
                        new float[]{scalePrimitive(0.46f, s)},
                        new int[]{0});

            case "knife_light":
                // Quick 8 ms slash sweep
                return new WaveformSpec(
                        "knife_light",
                        new long[]{8L},
                        new int[]{scaleAmp(98, s)},
                        new int[]{VibrationEffect.Composition.PRIMITIVE_TICK},
                        new float[]{scalePrimitive(0.38f, s)},
                        new int[]{0});

            case "knife_heavy":
                // Deep impact lunge thud
                return new WaveformSpec(
                        "knife_heavy",
                        new long[]{0L, 28L, 12L, 20L},
                        new int[]{0, scaleAmp(235, s), 0, scaleAmp(155, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                                VibrationEffect.Composition.PRIMITIVE_TICK,
                        },
                        new float[]{scalePrimitive(0.90f, s), scalePrimitive(0.50f, s)},
                        new int[]{0, 18});

            case "hit":
                // Crisp 11 ms body-hit confirmation marker
                return new WaveformSpec(
                        "hit",
                        new long[]{11L},
                        new int[]{scaleAmp(155, s)},
                        new int[]{VibrationEffect.Composition.PRIMITIVE_TICK},
                        new float[]{scalePrimitive(0.58f, s)},
                        new int[]{0});

            case "headshot":
                // Crisp high-peak double-tap confirmation
                return new WaveformSpec(
                        "headshot",
                        new long[]{0L, 10L, 24L, 18L},
                        new int[]{0, scaleAmp(220, s), 0, scaleAmp(255, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_CLICK,
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                        },
                        new float[]{scalePrimitive(0.85f, s), scalePrimitive(1.0f, s)},
                        new int[]{0, 24});

            case "kill":
                // Rising harmonic 3-pulse elimination cadence
                return new WaveformSpec(
                        "kill",
                        new long[]{0L, 12L, 16L, 16L, 20L, 26L},
                        new int[]{0, scaleAmp(165, s), 0, scaleAmp(215, s), 0, scaleAmp(255, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_TICK,
                                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                        },
                        new float[]{
                                scalePrimitive(0.60f, s),
                                scalePrimitive(0.85f, s),
                                scalePrimitive(1.0f, s),
                        },
                        new int[]{0, 14, 18});

            case "reload":
                // Mechanical mag release & seat double-beat
                return new WaveformSpec(
                        "reload",
                        new long[]{0L, 9L, 34L, 12L},
                        new int[]{0, scaleAmp(108, s), 0, scaleAmp(128, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_TICK,
                                VibrationEffect.Composition.PRIMITIVE_CLICK,
                        },
                        new float[]{scalePrimitive(0.40f, s), scalePrimitive(0.52f, s)},
                        new int[]{0, 34});

            case "reloadDone":
                // Crisp bolt-rack ready lock-in
                return new WaveformSpec(
                        "reloadDone",
                        new long[]{0L, 13L, 19L, 17L},
                        new int[]{0, scaleAmp(148, s), 0, scaleAmp(205, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_QUICK_RISE,
                                VibrationEffect.Composition.PRIMITIVE_CLICK,
                        },
                        new float[]{scalePrimitive(0.62f, s), scalePrimitive(0.82f, s)},
                        new int[]{0, 16});

            case "slide":
                // Low-amplitude decaying ground-friction cadence
                return new WaveformSpec(
                        "slide",
                        new long[]{0L, 18L, 14L, 14L, 14L, 10L},
                        new int[]{0, scaleAmp(92, s), 0, scaleAmp(76, s), 0, scaleAmp(58, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_TICK,
                                VibrationEffect.Composition.PRIMITIVE_TICK,
                        },
                        new float[]{scalePrimitive(0.36f, s), scalePrimitive(0.28f, s)},
                        new int[]{0, 22});

            case "heartbeat":
                // Muted low-health lub-dub double-thump
                return new WaveformSpec(
                        "heartbeat",
                        new long[]{0L, 16L, 74L, 22L},
                        new int[]{0, scaleAmp(118, s), 0, scaleAmp(162, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                        },
                        new float[]{scalePrimitive(0.45f, s), scalePrimitive(0.65f, s)},
                        new int[]{0, 74});

            case "hurt":
                // Blunt incoming-damage impact double-pulse
                return new WaveformSpec(
                        "hurt",
                        new long[]{0L, 24L, 28L, 18L},
                        new int[]{0, scaleAmp(230, s), 0, scaleAmp(180, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                                VibrationEffect.Composition.PRIMITIVE_THUD,
                        },
                        new float[]{scalePrimitive(0.88f, s), scalePrimitive(0.68f, s)},
                        new int[]{0, 28});

            case "swap":
                // Light weapon-holster tactile double-click
                return new WaveformSpec(
                        "swap",
                        new long[]{0L, 7L, 22L, 9L},
                        new int[]{0, scaleAmp(110, s), 0, scaleAmp(130, s)},
                        new int[]{
                                VibrationEffect.Composition.PRIMITIVE_TICK,
                                VibrationEffect.Composition.PRIMITIVE_CLICK,
                        },
                        new float[]{scalePrimitive(0.38f, s), scalePrimitive(0.48f, s)},
                        new int[]{0, 22});

            case "tick":
                // Subtle UI / cooldown tick
                return new WaveformSpec(
                        "tick",
                        new long[]{6L},
                        new int[]{scaleAmp(80, s)},
                        new int[]{VibrationEffect.Composition.PRIMITIVE_TICK},
                        new float[]{scalePrimitive(0.30f, s)},
                        new int[]{0});

            default:
                return null;
        }
    }

    /**
     * Plays the resolved haptic signature through the linear-actuator vibrator when available,
     * falling back to {@link View#performHapticFeedback(int)} if vibrator hardware is unavailable
     * or fails at runtime.
     */
    @SuppressWarnings("deprecation")
    public void play(View fallbackView, String kind, float intensity) {
        WaveformSpec spec = buildWaveformSpec(kind, intensity);
        if (spec == null) {
            return;
        }

        if (vibrator != null) {
            try {
                if (vibrator.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                            && spec.primitives.length > 0
                            && vibrator.areAllPrimitivesSupported(spec.primitives)) {
                        VibrationEffect.Composition composition = VibrationEffect.startComposition();
                        for (int i = 0; i < spec.primitives.length; i++) {
                            int delayMs = i < spec.primitiveDelaysMs.length
                                    ? Math.max(0, spec.primitiveDelaysMs[i])
                                    : 0;
                            composition.addPrimitive(spec.primitives[i], spec.primitiveScales[i], delayMs);
                        }
                        vibrator.vibrate(composition.compose());
                        return;
                    }

                    boolean amplitudeControl = vibrator.hasAmplitudeControl();
                    if (spec.timings.length == 1) {
                        int amp = amplitudeControl ? spec.amplitudes[0] : VibrationEffect.DEFAULT_AMPLITUDE;
                        vibrator.vibrate(VibrationEffect.createOneShot(spec.timings[0], amp));
                    } else {
                        int[] amps = amplitudeControl
                                ? spec.amplitudes
                                : toDefaultAmplitudes(spec.amplitudes);
                        vibrator.vibrate(VibrationEffect.createWaveform(spec.timings, amps, -1));
                    }
                    return;
                }
            } catch (RuntimeException ignored) {
                // Fall through to View haptic feedback when vibrator permission/HAL fails.
            }
        }

        if (fallbackView != null) {
            try {
                int feedbackConstant = MainActivity.resolveHapticConstant(spec.kind, Build.VERSION.SDK_INT);
                fallbackView.performHapticFeedback(feedbackConstant);
            } catch (RuntimeException ignored) {
                // Ignore best-effort fallback errors.
            }
        }
    }
}
