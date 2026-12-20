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


# Four distinct shots, in ms. Use only the unclipped right mic of the burst.
AK_BURST = [460.16, 647.17, 917.63, 1009.24]
AK_SINGLES = [611, 3257, 6020, 9156]


def ak_clip(take, start_ms, length_ms, ear=1):
    path = SOURCE / 'Prepared SFX Library/AK-47' / take
    x, hz = sf.read(path, start=round(start_ms*96), frames=length_ms*96)
    assert hz == 96000 and x.shape == (length_ms*96, 2)
    x = x[:,ear]
    assert np.abs(x).max() < .999, f'Clipped AK take: {take} at {start_ms} ms'
    return x


def ak_remote(front):
    def ms(n):
        return round(n*RATE/1000)

    # Keep the real double impact of one round at native pitch. Do not
    # flatten the decay in each band or include the next round of the burst.
    t = np.arange(ms(100))/RATE
    x = signal.resample_poly(ak_clip('C_27P.wav',front,36),1,4)
    x = np.pad(x,(0,len(t)-len(x))) * np.clip(t/.00025,0,1)
    dry = band(x,54,9900)
    top = signal.sosfiltfilt(signal.butter(3,1900,fs=RATE,btype='highpass',output='sos'),dry)
    edge = signal.sosfiltfilt(signal.butter(3,4500,fs=RATE,btype='highpass',output='sos'),dry)
    dry += top*np.interp(t,[.003,.009,.019,.028],[.45,-.23,-.42,-.52]) + .9*edge
    dry *= np.interp(t,[.001,.005,.020,.030,.036],[.68,1,1.6,1.6,0])
    dry /= level(dry[:ms(30)])

    # Both pressure layers are filtered from this same AK take. The slower
    # one carries the weight below the footstep band, not a steady synth note.
    push = band(x,68,184)
    push /= level(push[:ms(30)])
    thud = band(signal.resample_poly(x,2,1)[:len(t)],58,202)
    thud = np.pad(thud[:-ms(20)],(ms(20),0))
    thud /= level(thud[ms(20):ms(80)])
    # Align the dry mic's polarity with the remote mixer's pressure wave.
    return -finish(dry+.62*push+.28*thud,t,.163)


def ak_fronts():
    # Keep the original audition's two-stage conversion and shared PCM16
    # peak reference. No dependency on a previous export of either bank.
    x = np.stack([ak_clip('C_27P.wav', start, 78) for start in AK_BURST])
    x[:,:22] *= np.linspace(0,1,22)
    x[:,-960:] *= np.linspace(1,0,960)
    for _ in range(2):
        x = signal.resample_poly(x,1,2,axis=1)
    return np.floor(x*(.75/np.abs(x).max())*32768)/32768


def ak_shooter(i, front):
    # Work at 48 kHz through the nonlinear stages, then low-pass/decimate.
    hz = 48000
    ms = hz//1000
    n = 732*ms
    t = np.arange(n)/ms

    def unit(x):
        return x/level(x)

    def curve(times, db):
        return 10**(np.interp(t,times,db)/20)

    def room(j, ear):
        tail = ak_clip('C_28P.wav',AK_SINGLES[j%4]+143,732,ear)
        return np.fft.rfft(signal.resample_poly(tail,1,2)*curve([0,180,510,725],[0,11,23,28]))

    def diffuse(j, ear):
        # Disperse the return with the phase of a different shot. No repeated
        # delay tap or loop in the body. Suppress isolated tonal resonances.
        x = room(j,ear)
        phase = room(j+1,1-ear)
        x *= phase/np.maximum(1e-10,np.abs(phase))
        power = np.abs(x)**2
        x /= np.sqrt(.94*power+.06*ndimage.gaussian_filter1d(power,50))
        f = np.fft.rfftfreq(n,1/hz)
        points = [0,24,38,54,82,110,145,175,220,270,330,415,530,690,930,1250,1760,2500,3300,4700,6300,8400,9800,10600,11800,24000]
        tone = [-75,-20,4.3,5,3,1,-1,-1,-1.5,-3.4,-4.7,-5.3,-6.3,-8.5,-10,-12.8,-14.2,-15.5,-17.1,-20.6,-25.2,-29.5,-32,-42,-70,-80]
        x *= 10**(np.interp(f,points,tone)/20)
        # Complementary crossovers, one phase response. Bound short local
        # crests in each band before imposing the overall decay.
        low = 1/(1+(f/151)**6)
        bass = 1/(1+(f/390)**6)
        wood = 1/(1+(f/895)**8)
        air = 1/(1+(2450/np.maximum(f,1))**8)

        def soften(mask, width, power):
            w = unit(np.fft.irfft(x*mask,n=n))
            rms2 = ndimage.gaussian_filter1d(w*w,width*ms)
            return unit(w/np.maximum(rms2,.34)**power)

        mid = unit(soften(wood-bass,1.5,.31)+.76*soften(1-wood-air,1.6,.10))
        return soften(low,3,.23), soften(bass-low,1.8,.30), mid, soften(air,1.55,.28)

    # A single real muzzle transient at native pitch. Don't double it with
    # mechanical taps; the game schedules brass separately from the report.
    x = signal.resample_poly(front,2,1)
    x = np.pad(x,(0,n-len(x)))
    x = signal.sosfilt(signal.butter(2,[50,10300],btype='bandpass',fs=hz,output='sos'),x)
    x += .53*signal.sosfiltfilt(signal.butter(3,1850,btype='highpass',fs=hz,output='sos'),x)
    dry = np.tanh(.42*x/np.std(x[:ms*7]))
    dry /= np.std(dry[:ms*7])
    dry *= curve([0,7,15,28,42],[1,0,-5,-15,-78])
    lo, punch, mid, air = diffuse(i,1)
    pressure = curve([0,75,172,245,390,520],[0,-.6,-.7,-1.15,-3,-6])
    top = curve([0,8,28,86,138,175,245,380,540],[3.9,3.2,.7,0,-1.2,-4.1,-6,-9,-18])
    body = curve([0,6,17,42,86,137,188,225,275,315,372,460,570,668,717],
                 [.8,.7,.1,-.7,-1.5,-2.25,-3,-4,-6.8,-10.4,-15,-23,-36,-55,-75])
    center = (.58*lo*pressure+.53*punch+.538*mid+.26*air*top)*np.sqrt(np.clip(t/5.5,.07,1))
    center = np.tanh(.42*(center+1.40*dry))/.42
    _, _, room_mid, room_high = diffuse((i+2)%4,0)
    side = (room_mid+.38*room_high)*curve([0,11,45,125,245,440],[-70,-44,-25,-22,-20,-18])
    # Give the early stereo return room in the game mix without altering
    # the mono attack, pressure curve or decay.
    side *= np.interp(t,[0,80,125],[1.75,1.75,1])
    y = (center[:,None]+np.array([1,-1])*side[:,None])*body[:,None]
    y *= np.minimum(1,t/.22)[:,None]*np.clip((724-t)/18,0,1)[:,None]
    y = signal.resample_poly(y,1,2,axis=0)
    return np.pad(y*.19/level(y[:round(.14*RATE)]),((0,round(.75*RATE)-len(y)),(0,0)))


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


BOLT = 'Tikka/W_29P.wav'
EDGE = 'Mosin Nagant/M_21P.wav'
SNIPER_MS = [(583,1037),(5670,5022)]


def sniper_reports():
    t = np.arange(RATE//5)/RATE
    for start,edge in SNIPER_MS:
        body = report(BOLT,start,t,.83)
        crack = report(EDGE,edge,t,1.17)
        yield finish(band(.82*body+.45*crack,170,8700),t,.116)


def sniper_shooter(i, actions):
    t = np.arange(round(RATE*.9))/RATE
    def env(*points):
        ms, db = zip(*points)
        return 10**(np.interp(t*1000, ms, db)/20)

    start, edge = SNIPER_MS[i]
    direct = report(BOLT,start,t,.88) + .68*report(EDGE,edge,t,1.08)
    body = env((0,1),(12,0),(35,0),(50,1.3),(80,1),(175,-2.5),
               (280,-5.5),(400,-10),(560,-16),(760,-23),(840,-32),(875,-66))
    # A second, brighter crack following the pressure front, then darken
    # the return well before the mechanical action.
    bite = env((0,6),(4,0),(25,-6),(43,-5),(51,5),(65,1),(113,0),(220,-5),(360,-10))
    weights = [.79,.44,.26,.17,.174,.177]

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
    hz=64*(1+.018*(i-1))
    pulse=np.sin(2*np.pi*(hz*t + .24*(1-np.exp(-t/.008))))
    push=env((0,-32),(13,-6),(22,2),(34,1),(56,-7),(85,-16),(146,-55))
    mid+=pulse*push*1.08
    stereo=[]
    for ch,delay in enumerate((.021,.036)):
        off=round(delay*RATE)
        room=colour(report(EDGE,(9159,14141)[ch],t,(.75,.86)[ch]+.023*i))
        room=band(room,170,4900)
        reflection=np.pad(room[:-off],(off,0))*np.clip((t-delay)/.009,0,1)
        stereo.append(mid+reflection*np.interp(t,[0,.06,.17,.4],[.23,.51,.73,.93]))
    x=np.array(stereo).T*body[:,None]
    # Close action at the shooter's right; never carried over to a remote muzzle.
    beats = [(.625,3,.20),(.759,1,.155)]
    for when,slot,gain in beats:
        p=round(when*RATE)
        click=actions[slot]
        x[p:p+len(click)]+=click[:,None]*gain/level(click)*np.array([.76,1.])
    x*=np.clip(np.minimum(t/.0006,(t[-1]-.012-t)/.016),0,1)[:,None]
    x=.96*np.tanh(x*.205/level(x[:round(.12*RATE)]))
    return x*.195/level(x[:round(.12*RATE)])


actions=list(mechanics())
rifle_dry = [ak_remote(start) for start in AK_BURST]
rifle_close = [ak_shooter(i,front) for i,front in enumerate(ak_fronts())]
bank=np.concatenate([*rifle_dry, *sniper_reports(), *actions])
assert len(bank)==round(RATE*1.6) and np.isfinite(bank).all() and np.abs(bank).max()<.99
output=Path(__file__).resolve().parents[1] / 'public/audio/weapons.wav'
output.parent.mkdir(parents=True,exist_ok=True)
sf.write(output,bank,RATE,subtype='PCM_16')

close = np.concatenate([*rifle_close, sniper_shooter(0,actions), sniper_shooter(1,actions)])
assert close.shape==(round(RATE*4.8),2) and np.isfinite(close).all() and np.abs(close).max()<.99
sf.write(output.with_name('reports.wav'),close,RATE,subtype='PCM_16')
