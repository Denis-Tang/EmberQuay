"""Rebuild the mono contact bank from unpacked CC0 recordings (see gameplay-feel-acceptance.md)."""
from functools import lru_cache
from pathlib import Path
import sys

import numpy as np
import soundfile as sf
from scipy import signal


SOURCE = Path(sys.argv[1])
RATE = 24000
T = np.arange(RATE // 5) / RATE
WINDOW = slice(0, int(.114 * RATE))  # the 120 ms gate includes compressor lookahead


def rms(x):
    return np.mean(x[WINDOW] ** 2) ** .5


def band(x, low, high):
    return signal.sosfilt(signal.butter(3, [low, high], fs=RATE, btype="band", output="sos"), x)


@lru_cache(None)
def raw(path):
    data, hz = sf.read(SOURCE / path, always_2d=True)
    return signal.resample_poly(data.mean(axis=1), RATE, hz)


def take(path, start_ms, speed, delay, high, decay):
    data = raw(path)
    t = T - delay
    x = np.interp((t * speed + start_ms / 1000) * RATE, np.arange(len(data)), data, left=0, right=0)
    x = band(x * np.clip(t * 1250, 0, 1), 90, high)
    x *= np.exp(-np.maximum(0, t - .009) / decay)
    return x / rms(x)


def ring(hz, decay, delay):
    t = np.maximum(0, T - delay)
    return np.sin(2 * np.pi * hz * t) * np.exp(-t / decay) * (1 - np.exp(-t * 2200))


def contact(material, i):
    foot = 'LR'[i % 2] + str(i // 2 + 1)
    src = 'Fantozzi-footsteps/flac/Fantozzi-'
    k = (1.02, .96, 1.06, .99, .93, 1.04)[i]
    gap = (.028, .032, .026, .031, .034, .025)[i]
    # The heel sets the timing. A padded second contact sets the boot down.
    heel = take('stone01.ogg', 45, .90*k, .002, 5750, .020)
    boot = take('footsteps/step_lth' + ['1', '2', '33', '4'][i % 4] + '.ogg', 1, k, .003, 1450, .032)
    tap = take(src+'Stone'+foot+'.flac', [2, 14, 48, 16, 77, 24][i], .83*k, gap, 3100, .012)
    toe = take('stone01.ogg', 46, .77*k, gap, 4200, .016)
    x = .86*boot + .57*heel + .40*tap + .37*toe
    x += 2.55*ring(169*k, .024, .004) + 1.86*ring(281*k, .018, gap)
    x += .72*take('footsteps/step_cloth'+str((i+2)%4+1)+'.ogg', 1, k, gap, 970, .025)

    if material == 'metal':
        x += 3.8*ring(428*k, .042, .003) + 2.3*ring(1160, .053, .005)
        x += 1.65*ring(2675, .026, gap) + 1.45*ring(713, .042, gap+.008)
    elif material == 'wood':
        j = i % 3
        x = .46*x + 1.18*take(f'wood0{j+1}.ogg', [14, 36, 23][j], k, .004, 4550, .038)
        x += 3.2*ring(288*k, .032, .005) + 1.85*ring(535*k, .022, gap)
    elif material == 'snow':
        j = i % 4
        x = .49*x + take(f'qubodup-snow_steps_dry/snow_step_dry-0{j+1}.flac',
                          [9, 61, 5, 7][j], k*1.22, .011, 3000, .035)
    elif material == 'grit':
        x += .59*take(src+'Sand'+foot+'.flac', [13, 21, 10, 12, 6, 14][i], k*1.17, .014, 3800, .023)
    elif material == 'wet':
        x += .56*take('mud02.ogg', 16, k*.91, gap, 3600, .021)
        rng = np.random.default_rng(80+i)
        for t in rng.uniform(.022, .072, 20):
            u = np.maximum(0, T-t)
            x += 1.03*np.sin(2*np.pi*u * rng.uniform(580, 2800) * (1 + 22*u)) * np.exp(-u/.004)

    # Limit rubbing after the strike without closing down the initial edge.
    lo = signal.sosfiltfilt(signal.butter(3, 760, fs=RATE, output='sos'), x)
    hi = x - lo
    hi *= np.exp(-np.maximum(T - .040, 0) / (.05 if material=='metal' else .026))
    x = 1.055 * lo / rms(lo) + hi / rms(hi)
    x = np.tanh(.225*x)
    x = band(x, 80, 5800)
    x *= np.clip(T*1400,0,1)*np.clip((.165-T)/.055,0,1)
    # Keep the contact clear on small speakers without turning a dull board
    # into the loudest surface or letting a hard heel hit full scale.
    return x * min(.089/rms(band(x, 1000, 5000)), .144/rms(x), .88/np.max(abs(x)))


bank = np.concatenate([contact(m, i) for m in ('stone', 'metal', 'wood', 'snow', 'grit', 'wet')
                       for i in range(6)])
assert len(bank) == RATE*36//5 and np.isfinite(bank).all() and np.abs(bank).max() < .99
output = Path(__file__).resolve().parents[1] / 'public/audio/footfalls.wav'
output.parent.mkdir(parents=True, exist_ok=True)
sf.write(output, bank, RATE, subtype='PCM_16')
