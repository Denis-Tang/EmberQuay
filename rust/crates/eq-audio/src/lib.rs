//! Lightweight 44.1 kHz stereo spatial audio mixer with wall-thickness low-pass occlusion.
//! Uses `eq-core::acoustics` so thick walls muffle and seal footsteps & gunshots identically
//! to the original game, with zero heavy audio framework bloat.

use eq_assets::{CollisionBox, MapBounds};
use eq_core::acoustics::compute_acoustic_solution;
use eq_core::weapons::WeaponKind;
use glam::Vec3;
use std::sync::{Arc, Mutex};

pub const SAMPLE_RATE: f32 = 44_100.0;

#[derive(Clone, Copy, Debug)]
pub enum SoundCue {
    RifleShot,
    SniperShot,
    PistolShot,
    KnifeSlash { heavy: bool },
    Footstep { landing: bool },
    HitMarker { head: bool },
    KillChime { streak: u32 },
}

#[derive(Clone)]
struct Voice {
    samples: Arc<Vec<f32>>,
    cursor: usize,
    delay_samples: usize,
    gain_l: f32,
    gain_r: f32,
    lp_alpha: f32,
    lp_state: f32,
}

struct SoundBank {
    rifle: Arc<Vec<f32>>,
    sniper: Arc<Vec<f32>>,
    pistol: Arc<Vec<f32>>,
    knife_light: Arc<Vec<f32>>,
    knife_heavy: Arc<Vec<f32>>,
    footstep: Arc<Vec<f32>>,
    landing: Arc<Vec<f32>>,
    hit_body: Arc<Vec<f32>>,
    hit_head: Arc<Vec<f32>>,
    kill_chime: Arc<Vec<f32>>,
}

impl SoundBank {
    fn new() -> Self {
        // Synthesize crisp, zero-bloat PCM waveforms (16-bit quality, instant startup, < 200 KB RAM)
        Self {
            rifle: Arc::new(synth_gunshot(0.18, 160.0, 2600.0, 0.92)),
            sniper: Arc::new(synth_gunshot(0.42, 85.0, 1900.0, 1.0)),
            pistol: Arc::new(synth_gunshot(0.13, 240.0, 3200.0, 0.78)),
            knife_light: Arc::new(synth_whoosh(0.14, 700.0, 1800.0, 0.55)),
            knife_heavy: Arc::new(synth_whoosh(0.24, 420.0, 1200.0, 0.78)),
            footstep: Arc::new(synth_thud(0.08, 125.0, 0.42)),
            landing: Arc::new(synth_thud(0.14, 90.0, 0.72)),
            hit_body: Arc::new(synth_tone(0.045, 1650.0, 950.0, 0.55)),
            hit_head: Arc::new(synth_tone(0.085, 2500.0, 1900.0, 0.85)),
            kill_chime: Arc::new(synth_chord(0.26, &[587.33, 880.0, 1174.66], 0.65)),
        }
    }

    fn clip(&self, cue: SoundCue) -> Arc<Vec<f32>> {
        match cue {
            SoundCue::RifleShot => self.rifle.clone(),
            SoundCue::SniperShot => self.sniper.clone(),
            SoundCue::PistolShot => self.pistol.clone(),
            SoundCue::KnifeSlash { heavy } => {
                if heavy { self.knife_heavy.clone() } else { self.knife_light.clone() }
            }
            SoundCue::Footstep { landing } => {
                if landing { self.landing.clone() } else { self.footstep.clone() }
            }
            SoundCue::HitMarker { head } => {
                if head { self.hit_head.clone() } else { self.hit_body.clone() }
            }
            SoundCue::KillChime { .. } => self.kill_chime.clone(),
        }
    }
}

pub struct SpatialMixer {
    bank: SoundBank,
    voices: Vec<Voice>,
    pub master_volume: f32,
    pub muted: bool,
}

impl Default for SpatialMixer {
    fn default() -> Self {
        Self::new(false)
    }
}

impl SpatialMixer {
    pub fn new(muted: bool) -> Self {
        Self {
            bank: SoundBank::new(),
            voices: Vec::with_capacity(32),
            master_volume: 0.72,
            muted,
        }
    }

    pub fn play_local(&mut self, cue: SoundCue, gain: f32) {
        if self.muted {
            return;
        }
        let samples = self.bank.clip(cue);
        self.push_voice(Voice {
            samples,
            cursor: 0,
            delay_samples: 0,
            gain_l: gain * self.master_volume,
            gain_r: gain * self.master_volume,
            lp_alpha: 1.0,
            lp_state: 0.0,
        });
    }

    pub fn play_weapon_local(&mut self, weapon: WeaponKind, heavy: bool) {
        let cue = match weapon {
            WeaponKind::Rifle => SoundCue::RifleShot,
            WeaponKind::Sniper => SoundCue::SniperShot,
            WeaponKind::Pistol => SoundCue::PistolShot,
            WeaponKind::Knife => SoundCue::KnifeSlash { heavy },
        };
        self.play_local(cue, 0.78);
    }

    /// Schedule a world-space sound filtered through `eq-core::acoustics` wall occlusion.
    #[allow(clippy::too_many_arguments)]
    pub fn play_spatial(
        &mut self,
        cue: SoundCue,
        ear: Vec3,
        listener_yaw: f32,
        source: Vec3,
        bounds: &MapBounds,
        blocks: &[CollisionBox],
        max_range: f32,
        base_gain: f32,
    ) -> usize {
        if self.muted {
            return 0;
        }
        let sol = compute_acoustic_solution(ear, source, listener_yaw, bounds, blocks, max_range);
        if sol.sealed {
            return 0;
        }
        let samples = self.bank.clip(cue);
        let mut scheduled = 0;
        for route in &sol.routes {
            let g = route.gain * base_gain * self.master_volume * (1.0 - route.rear * 0.22);
            if g < 0.004 {
                continue;
            }
            let pan_angle = (route.pan.clamp(-1.0, 1.0) + 1.0) * std::f32::consts::FRAC_PI_4;
            let gain_l = g * pan_angle.cos();
            let gain_r = g * pan_angle.sin();
            let rc = 1.0 / (2.0 * std::f32::consts::PI * route.cutoff_hz.clamp(180.0, 20_000.0));
            let dt = 1.0 / SAMPLE_RATE;
            let lp_alpha = (dt / (rc + dt)).clamp(0.01, 1.0);
            self.push_voice(Voice {
                samples: samples.clone(),
                cursor: 0,
                delay_samples: (route.delay_s * SAMPLE_RATE).round() as usize,
                gain_l,
                gain_r,
                lp_alpha,
                lp_state: 0.0,
            });
            scheduled += 1;
        }
        scheduled
    }

    fn push_voice(&mut self, voice: Voice) {
        if self.voices.len() >= 48 {
            self.voices.remove(0);
        }
        self.voices.push(voice);
    }

    /// Render interleaved stereo `f32` frames (`[L, R, L, R, ...]`).
    pub fn mix_interleaved(&mut self, out: &mut [f32]) {
        out.fill(0.0);
        if self.muted || self.voices.is_empty() {
            return;
        }
        let frames = out.len() / 2;
        for v in &mut self.voices {
            for f in 0..frames {
                if v.delay_samples > 0 {
                    v.delay_samples -= 1;
                    continue;
                }
                if v.cursor >= v.samples.len() {
                    break;
                }
                let raw = v.samples[v.cursor];
                v.cursor += 1;
                v.lp_state += v.lp_alpha * (raw - v.lp_state);
                out[f * 2] += v.lp_state * v.gain_l;
                out[f * 2 + 1] += v.lp_state * v.gain_r;
            }
        }
        self.voices.retain(|v| v.cursor < v.samples.len());
        // Soft clip master bus
        for s in out.iter_mut() {
            *s = (*s).tanh();
        }
    }
}

/// Optional live hardware audio output handle (silently degrades in headless / CI).
pub struct AudioEngine {
    pub mixer: Arc<Mutex<SpatialMixer>>,
    #[cfg(all(not(target_arch = "wasm32"), feature = "native-output"))]
    _stream: Option<cpal::Stream>,
}

impl AudioEngine {
    pub fn new(muted: bool) -> Self {
        let mixer = Arc::new(Mutex::new(SpatialMixer::new(muted)));
        #[cfg(all(not(target_arch = "wasm32"), feature = "native-output"))]
        let _stream = if muted {
            None
        } else {
            start_cpal_stream(mixer.clone())
        };
        Self {
            mixer,
            #[cfg(all(not(target_arch = "wasm32"), feature = "native-output"))]
            _stream,
        }
    }
}

#[cfg(all(not(target_arch = "wasm32"), feature = "native-output"))]
fn start_cpal_stream(mixer: Arc<Mutex<SpatialMixer>>) -> Option<cpal::Stream> {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    let host = cpal::default_host();
    let device = host.default_output_device()?;
    let config = cpal::StreamConfig {
        channels: 2,
        sample_rate: cpal::SampleRate(SAMPLE_RATE as u32),
        buffer_size: cpal::BufferSize::Default,
    };
    let stream = device
        .build_output_stream(
            &config,
            move |data: &mut [f32], _| {
                if let Ok(mut m) = mixer.lock() {
                    m.mix_interleaved(data);
                } else {
                    data.fill(0.0);
                }
            },
            |_err| {},
            None,
        )
        .ok()?;
    stream.play().ok()?;
    Some(stream)
}

fn synth_gunshot(dur_s: f32, punch_hz: f32, crack_hz: f32, gain: f32) -> Vec<f32> {
    let n = (dur_s * SAMPLE_RATE) as usize;
    let mut out = Vec::with_capacity(n);
    let mut seed = 0x51a7_3c11u32;
    let mut lp = 0.0_f32;
    for i in 0..n {
        let t = i as f32 / SAMPLE_RATE;
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let noise = ((seed >> 8) as f32 / 8_388_608.0) - 1.0;
        let alpha = (crack_hz / SAMPLE_RATE).clamp(0.02, 0.9);
        lp += alpha * (noise - lp);
        let env = (-t * (14.0 / dur_s.max(0.1))).exp();
        let punch = (2.0 * std::f32::consts::PI * punch_hz * t * (-t * 8.0).exp()).sin() * (-t * 28.0).exp();
        out.push(((lp * 0.78 + punch * 0.55) * env * gain).clamp(-1.0, 1.0));
    }
    out
}

fn synth_whoosh(dur_s: f32, lo_hz: f32, hi_hz: f32, gain: f32) -> Vec<f32> {
    let n = (dur_s * SAMPLE_RATE) as usize;
    let mut out = Vec::with_capacity(n);
    let mut seed = 0x9123_4567u32;
    let mut lp = 0.0_f32;
    for i in 0..n {
        let u = i as f32 / n.max(1) as f32;
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let noise = ((seed >> 8) as f32 / 8_388_608.0) - 1.0;
        let freq = lo_hz + (hi_hz - lo_hz) * (u * std::f32::consts::PI).sin();
        let alpha = (freq / SAMPLE_RATE).clamp(0.02, 0.7);
        lp += alpha * (noise - lp);
        let env = (u * std::f32::consts::PI).sin() * gain;
        out.push((lp * env).clamp(-1.0, 1.0));
    }
    out
}

fn synth_thud(dur_s: f32, hz: f32, gain: f32) -> Vec<f32> {
    let n = (dur_s * SAMPLE_RATE) as usize;
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let t = i as f32 / SAMPLE_RATE;
        let env = (-t * (9.0 / dur_s)).exp();
        let body = (2.0 * std::f32::consts::PI * hz * t).sin();
        out.push((body * env * gain).clamp(-1.0, 1.0));
    }
    out
}

fn synth_tone(dur_s: f32, start_hz: f32, end_hz: f32, gain: f32) -> Vec<f32> {
    let n = (dur_s * SAMPLE_RATE) as usize;
    let mut out = Vec::with_capacity(n);
    let mut phase = 0.0_f32;
    for i in 0..n {
        let u = i as f32 / n.max(1) as f32;
        let hz = start_hz + (end_hz - start_hz) * u;
        phase += 2.0 * std::f32::consts::PI * hz / SAMPLE_RATE;
        let env = (1.0 - u).powf(1.5) * gain;
        out.push((phase.sin() * env).clamp(-1.0, 1.0));
    }
    out
}

fn synth_chord(dur_s: f32, freqs: &[f32], gain: f32) -> Vec<f32> {
    let n = (dur_s * SAMPLE_RATE) as usize;
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let t = i as f32 / SAMPLE_RATE;
        let u = i as f32 / n.max(1) as f32;
        let env = (1.0 - u).powf(1.8) * gain / (freqs.len().max(1) as f32);
        let sum: f32 = freqs
            .iter()
            .map(|&f| (2.0 * std::f32::consts::PI * f * t).sin())
            .sum();
        out.push((sum * env).clamp(-1.0, 1.0));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use eq_assets::load_embedded_map;

    #[test]
    fn spatial_mixer_muffles_behind_thick_wall() {
        let map = load_embedded_map("harbor").unwrap();
        let thick = map
            .blocks
            .iter()
            .find(|b| b.top > 3.5 && (b.max_x - b.min_x) > 4.0 && (b.max_z - b.min_z) > 4.0)
            .unwrap();
        let ear = Vec3::new(thick.min_x - 1.2, 1.5, 0.5 * (thick.min_z + thick.max_z));
        let open_src = ear + Vec3::new(-2.0, 0.0, 0.0);
        let blocked_src = Vec3::new(thick.max_x + 1.2, 1.5, ear.z);

        let mut m_open = SpatialMixer::new(false);
        let n_open = m_open.play_spatial(SoundCue::Footstep { landing: false }, ear, 0.0, open_src, &map.bounds, &map.blocks, 30.0, 1.0);
        assert!(n_open > 0);
        let mut pcm_open = vec![0.0_f32; 4096];
        m_open.mix_interleaved(&mut pcm_open);
        let rms_open = (pcm_open.iter().map(|s| s * s).sum::<f32>() / pcm_open.len() as f32).sqrt();

        let mut m_blocked = SpatialMixer::new(false);
        let _ = m_blocked.play_spatial(SoundCue::Footstep { landing: false }, ear, 0.0, blocked_src, &map.bounds, &map.blocks, 30.0, 1.0);
        let mut pcm_blocked = vec![0.0_f32; 4096];
        m_blocked.mix_interleaved(&mut pcm_blocked);
        let rms_blocked = (pcm_blocked.iter().map(|s| s * s).sum::<f32>() / pcm_blocked.len() as f32).sqrt();

        assert!(rms_open > 0.01, "open footstep audible");
        assert!(rms_blocked < rms_open * 0.15, "thick wall heavily seals/muffles footstep");
    }

    #[test]
    fn spatial_mixer_wall_thickness_db_drop_gate() {
        use eq_assets::{CollisionBox, MapBounds};
        let bounds = MapBounds { min_x: -30.0, max_x: 30.0, min_z: -30.0, max_z: 30.0 };
        let ear = Vec3::new(-4.5, 1.5, 0.0);
        let src = Vec3::new(4.5, 1.5, 0.0); // 9m separation matching regression-gates.md

        let measure_rms = |cue: SoundCue, blocks: &[CollisionBox]| -> f32 {
            let mut m = SpatialMixer::new(false);
            let _ = m.play_spatial(cue, ear, 0.0, src, &bounds, blocks, 35.0, 1.0);
            let mut pcm = vec![0.0_f32; 10_584]; // ~120ms stereo @ 44.1kHz
            m.mix_interleaved(&mut pcm);
            (pcm.iter().map(|s| s * s).sum::<f32>() / pcm.len() as f32).sqrt()
        };

        let thin_wall = [CollisionBox { min_x: -0.25, max_x: 0.25, min_z: -5.0, max_z: 5.0, bottom: 0.0, top: 3.4 }];
        let thick_wall = [CollisionBox { min_x: -2.2, max_x: 2.2, min_z: -9.0, max_z: 9.0, bottom: 0.0, top: 5.0 }];
        let sealed_building = [CollisionBox { min_x: -2.8, max_x: 2.8, min_z: -24.0, max_z: 24.0, bottom: 0.0, top: 8.0 }];

        for cue in [
            SoundCue::Footstep { landing: false },
            SoundCue::Footstep { landing: true },
            SoundCue::RifleShot,
            SoundCue::SniperShot,
            SoundCue::PistolShot,
        ] {
            let rms_open = measure_rms(cue, &[]);
            let rms_thin = measure_rms(cue, &thin_wall);
            let rms_thick = measure_rms(cue, &thick_wall);
            let rms_sealed = measure_rms(cue, &sealed_building);

            let db_open_to_thin = 20.0 * (rms_open / rms_thin.max(1e-7)).log10();
            let db_thin_to_thick = 20.0 * (rms_thin / rms_thick.max(1e-7)).log10();
            assert!(rms_open > 0.01, "{cue:?} open must be audible");
            assert!(db_open_to_thin >= 4.0, "{cue:?} open->thin drop {db_open_to_thin:.2} dB < 4 dB");
            assert!(db_thin_to_thick >= 5.0, "{cue:?} thin->thick drop {db_thin_to_thick:.2} dB < 5 dB");
            assert!(rms_sealed == 0.0, "{cue:?} behind sealed building must be silent, got {rms_sealed}");
        }
    }
}
