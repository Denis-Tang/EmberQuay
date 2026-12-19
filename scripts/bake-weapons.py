"""Build the dry weapon layers and stereo shooter perspectives from the same CC0 recordings."""
from functools import lru_cache
from pathlib import Path
import sys

import numpy as np
import soundfile as sf
from scipy import ndimage, signal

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


RIFLE = 'AK-47/C_28P.wav'
BOLT = 'Tikka/W_29P.wav'
EDGE = 'Mosin Nagant/M_21P.wav'
RIFLE_MS = [614,3260,6023,9159]
SNIPER_MS = [(583,1037),(5670,5022)]


def reports():
    t = np.arange(RATE//10)/RATE
    for i,start in enumerate(RIFLE_MS):
        k = [.99,.96,1.02,1.04][i]
        body = report(RIFLE,start,t,k)
        air = np.random.default_rng(430+i).normal(size=len(t))
        snap = band(air,3400,9900)*np.exp(-t/.007)
        pressure = np.sin(2*np.pi*k*(216*t-940*t*t))*np.exp(-t/.019)
        x = .76*body + .49*snap/level(snap) + .91*pressure/level(pressure)
        # A short single reflection off the opposite quay, no long room bed.
        tap = round((.015+i*.0007)*RATE)
        x[tap:] += .25*x[:-tap]
        yield finish(x,t,.205)
    t = np.arange(RATE//5)/RATE
    for start,edge in SNIPER_MS:
        body = report(BOLT,start,t,.83)
        crack = report(EDGE,edge,t,1.17)
        yield finish(band(.82*body+.45*crack,170,8700),t,.116)


def shooter(i, sniper, actions):
    # Keep the sharp front centred. The gas pulse and the two different
    # reflections carry through the first 80 ms, even on mono speakers.
    t = np.arange(round(RATE*(.9 if sniper else .25)))/RATE
    def env(*points):
        ms, db = zip(*points)
        return 10**(np.interp(t*1000, ms, db)/20)

    if sniper:
        start, edge = SNIPER_MS[i]
        direct = report(BOLT,start,t,.88) + .68*report(EDGE,edge,t,1.08)
        body = env((0,1),(12,0),(35,0),(50,1.3),(80,1),(175,-2.5),
                   (280,-5.5),(400,-10),(560,-16),(760,-23),(840,-32),(875,-66))
        # A second, brighter crack following the pressure front, then darken
        # the return well before the mechanical action.
        bite = env((0,6),(4,0),(25,-6),(43,-5),(51,5),(65,1),(113,0),(220,-5),(360,-10))
        weights = [.79,.44,.26,.17,.174,.177]
    else:
        direct = report(RIFLE,RIFLE_MS[i],t,(.98,1.02,.96,1.04)[i])
        # At 680 rpm leave space for the next crack at 88 ms without
        # prematurely cutting off the body of a single shot.
        body = env((0,2),(7,0),(57,0),(80,-4),(105,-4),(135,-10),(190,-25),(232,-64))
        bite = env((0,6),(4,2),(16,0),(35,-3),(57,-1),(78,-6),(96,-5),(155,-16))
        weights = [.56,.49,.46,.233,.234,.117]

    # Shape decay in six bands, limiting gain on near-silent windows.
    # Give each side an independent recording instead of a delayed phase copy.
    def colour(x):
        parts=[]
        for j,(lo,hi) in enumerate([(42,110),(110,300),(300,950),(950,2500),(2500,6000),(6000,10400)]):
            y=signal.sosfiltfilt(signal.butter(3,[lo,hi],fs=RATE,btype='band',output='sos'),x)
            span=round(RATE*(.042 if j<2 else .018))
            power=ndimage.uniform_filter1d(y*y,span)
            parts.append(weights[j]*y/np.sqrt(np.maximum(power,1e-7))*(1 if j<3 else bite))
        return sum(parts)

    mid=colour(direct)
    # A compact pressure wave bridges the gap in the recorded low end. It
    # stays central, with a much slower release than the first sharp edge.
    hz=(64 if sniper else 81)*(1+.018*(i-1))
    pulse=np.sin(2*np.pi*(hz*t + .24*(1-np.exp(-t/.008))))
    push=env((0,-32),(13,-6),(22,2),(34,1),(56,-7),(85,-16),(146,-55))
    mid+=pulse*push*(1.08 if sniper else .93)
    stereo=[]
    for ch,delay in enumerate((.021,.036) if sniper else (.012,.021)):
        off=round(delay*RATE)
        room=colour(report(EDGE,(9159,14141)[ch],t,(.75,.86)[ch]+.023*i))
        room=band(room,170,4900)
        reflection=np.pad(room[:-off],(off,0))*np.clip((t-delay)/.009,0,1)
        stereo.append(mid+reflection*np.interp(t,[0,.06,.17,.4],[.23,.51,.73,.93]))
    x=np.array(stereo).T*body[:,None]
    # Close action at the shooter's right; never carried over to a remote muzzle.
    beats = [(.625,3,.20),(.759,1,.155)] if sniper else [(.032,3,.108)]
    for when,slot,gain in beats:
        p=round(when*RATE)
        click=actions[slot]
        x[p:p+len(click)]+=click[:,None]*gain/level(click)*np.array([.76,1.])
    x*=np.clip(np.minimum(t/.0006,(t[-1]-.012-t)/.016),0,1)[:,None]
    x=.96*np.tanh(x*.205/level(x[:round(.12*RATE)]))
    return x*.195/level(x[:round(.12*RATE)])


actions=list(mechanics())
bank=np.concatenate([*reports(), *actions])
assert len(bank)==round(RATE*1.6) and np.isfinite(bank).all() and np.abs(bank).max()<.99
output=Path(__file__).resolve().parents[1] / 'public/audio/weapons.wav'
output.parent.mkdir(parents=True,exist_ok=True)
sf.write(output,bank,RATE,subtype='PCM_16')

close = np.concatenate([shooter(i,sniper,actions) for sniper in (False,True) for i in range(2 if sniper else 4)])
assert close.shape==(round(RATE*2.8),2) and np.isfinite(close).all() and np.abs(close).max()<.99
sf.write(output.with_name('reports.wav'),close,RATE,subtype='PCM_16')
