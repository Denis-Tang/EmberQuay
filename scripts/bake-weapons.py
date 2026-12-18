"""Build the small dry weapon layers. CC0 sources and extraction paths are documented with the listening tests."""
from functools import lru_cache
from pathlib import Path
import sys

import numpy as np
import soundfile as sf
from scipy import signal

SOURCE = Path(sys.argv[1])
RATE = 24000


def band(x, low, high):
    return signal.sosfilt(signal.butter(3, [low, high], fs=RATE, btype="band", output="sos"), x)


def level(x):
    return np.mean(x*x)**.5


@lru_cache(None)
def raw(path):
    x, hz = sf.read(SOURCE / path, always_2d=True)
    return x.mean(axis=1), hz


def cut(path, t, start, speed=1, delay=0):
    x, hz = raw(path)
    pos = (start/1000 + (t-delay)*speed)*hz
    y = np.interp(pos, np.arange(len(x)), x, left=0, right=0)
    y *= np.clip((t-delay)*1800, 0, 1)
    y = band(y, 95, 9200)
    return y / level(y)


def finish(x, t, rms):
    # Taper to zero before the end of the slot, leaving room for resampling.
    x *= np.clip((t[-1]-.012-t)/.023, 0, 1)
    y = np.tanh(max(.16,1.58*rms)*x/level(x))
    return y * (rms/level(y))


def mechanics():
    # Two dry clicks and a short case resonance per action. The onset of
    # each contact is placed by the game, not by the original recording.
    t = np.arange(RATE//10)/RATE
    gear = 'equipment_clicks3.wav'
    mag = 'assaultriflereload1_0.wav'
    for src, start, speed, accent, gap, hz in [
        (mag, 249, 1.06, 420, .014, 485),    # lift
        (gear, 210, .81, 2184, .024, 1100),  # latch
        (mag, 1043, .87, 882, .015, 290),    # seat magazine
        (gear, 3731, .87, 210, .047, 715),   # bolt
        (gear, 420, .91, 5098, .019, 1360),  # optic
        (gear, 2184, 1.14, 2676, .037, 540), # rotate grip
        (gear, 5098, 1.33, 420, .026, 2915), # brass
        (gear, 882, .96, 2676, .034, 2120),  # blade
    ]:
        x = cut(src,t,start,speed)+.36*cut(gear,t,accent,.92,gap)
        x += 1.35*np.sin(2*np.pi*hz*t)*np.exp(-t/.017)
        # Let both clicks through. Between them keep the housing resonance
        # and damp the high-frequency drag of the original mechanism.
        x = band(x,150,8100)
        low = signal.sosfiltfilt(signal.butter(3, 2450, fs=RATE, output='sos'), x)
        distance = np.minimum(t, np.abs(t-gap))
        edge = .26 + .62*np.exp(-distance/.010)
        yield finish(low + edge*(x-low),t,.069)


def report(path, start, t, speed):
    # The first milliseconds of the original peaks clipped. Use only the
    # clean right-mic decay after that peak and design a new leading edge.
    path = SOURCE / 'Prepared SFX Library' / path
    with sf.SoundFile(path) as f:
        assert f.samplerate == 96000
        f.seek(start*96)
        x = f.read(int(len(t)*speed*4)+32)[:,1]
    assert np.max(abs(x)) < .999
    x = signal.resample_poly(x, 1, 4)
    y = np.interp(t*RATE*speed, np.arange(len(x)), x)
    y = band(y*np.clip(t*1100,0,1), 90, 9400)
    return y/level(y)


def reports():
    t = np.arange(RATE//10)/RATE
    for i,start in enumerate([614,3260,6023,9159]):
        k = [.99,.96,1.02,1.04][i]
        body = report('AK-47/C_28P.wav',start,t,k)
        air = np.random.default_rng(430+i).normal(size=len(t))
        snap = band(air,3400,9900)*np.exp(-t/.007)
        pressure = np.sin(2*np.pi*k*(216*t-940*t*t))*np.exp(-t/.019)
        x = .76*body + .49*snap/level(snap) + .91*pressure/level(pressure)
        # A short single reflection off the opposite quay, no long room bed.
        tap = round((.015+i*.0007)*RATE)
        x[tap:] += .25*x[:-tap]
        yield finish(x,t,.205)
    t = np.arange(RATE//5)/RATE
    for start,edge in [(583,1037),(5670,5022)]:
        body = report('Tikka/W_29P.wav',start,t,.83)
        crack = report('Mosin Nagant/M_21P.wav',edge,t,1.17)
        yield finish(band(.82*body+.45*crack,170,8700),t,.116)


bank=np.concatenate([*reports(), *mechanics()])
assert len(bank)==round(RATE*1.6) and np.isfinite(bank).all() and np.abs(bank).max()<.99
output=Path(__file__).resolve().parents[1] / 'public/audio/weapons.wav'
output.parent.mkdir(parents=True,exist_ok=True)
sf.write(output,bank,RATE,subtype='PCM_16')
