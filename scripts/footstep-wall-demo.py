"""Audition wall propagation on matched in-game footsteps, without audio hardware."""
import argparse
import base64
import io
import json
import math
from pathlib import Path
import wave

import numpy as np
from scipy import signal

RATE = 48000
DISTANCE = 5.0
STRIDE = round(.27 * RATE)


def read_steps(folder, track, *choices):
    # The game track advances by three consecutive takes in each two-second
    # trial. Match both parities, not just the material or the average volume.
    line = next(t for t in (folder / '答案.txt').read_text(encoding='utf-8').splitlines()
                if t.startswith(track+' '))
    labels = [v.split('.')[1] for v in line.split()[1:]]
    with wave.open(str(folder / (track+'.wav'))) as f:
        assert (f.getframerate(), f.getnchannels(), f.getsampwidth()) == (RATE, 2, 2)
        slots = np.frombuffer(f.readframes(f.getnframes()), dtype='<i2').reshape(12, RATE*2, 2)
    assert np.array_equal(slots[:, :, 0], slots[:, :, 1]), 'Expected centred steps'
    def sequence(label):
        indices = [next(i for i in range(2+k, 12, 2) if labels[i] == label) for k in (0, 1)]
        # 80 ms pre-roll; next group has the same spacing as the original.
        start = round(.12*RATE)
        values = slots[indices, start:start+3*STRIDE, 0].reshape(-1) / 32768.
        return np.pad(values, (0, round(.18*RATE)))
    return [sequence(label) for label in choices]


def lowpass(x, hz):
    return signal.sosfilt(signal.butter(2, hz, fs=RATE, output='sos'), x)


def pan(x, position=0):
    angle = (position+1)*math.pi/4
    return x[:, None] * (math.sqrt(2)*np.array([math.cos(angle), math.sin(angle)]))


def delayed(x, length, distance=DISTANCE):
    # Direct arrival is already in the recording. Delay only the extra path.
    n = round((length-distance)/343*RATE)
    return np.pad(x, (n, 0))[:len(x)]


def reflections(transmitted, distance=DISTANCE):
    # Two side surfaces at x=-3.8/+5 m and a back wall 3.1 m behind the ear.
    # Each image path already passed through the partition. No bright dry echo.
    result = np.zeros((len(transmitted), 2))
    for dx, dz, reflectivity, cutoff in [(-7.6, distance, .62, 1750), (10, distance, .52, 1300), (0, distance+6.2, .43, 980)]:
        length = math.hypot(dx, dz)
        reflected = delayed(lowpass(transmitted, cutoff), length, distance)
        result += pan(reflected, .86*dx/length) * (reflectivity*distance/length)
    return result


def depth_comparison(source):
    # Actual 9 m recording, fixed frontal bearing. Horizontal collision depths
    # of Harbor fixtures, not estimates of the thickness of the masonry.
    def behind(depth):
        # Reject the whole sealed path, including any reflection send. No
        # minimum audibility boost. An exposed edge is a separate path test.
        loss = 2 + 5.5*depth
        if loss >= 24:
            return np.zeros((len(source), 2))
        transmitted = lowpass(source, 1250/(1+.85*depth)) * 10**(-loss/20)
        return pan(transmitted) + reflections(transmitted, 9)
    clear = pan(source)
    return np.stack([clear, behind(.44), behind(1.6), behind(5.4), clear])


def render(dry, old):
    # Game-scale audition presets, not measured transmission coefficients.
    def partition(hz, level):
        through = level*lowpass(dry, hz)
        return pan(through), reflections(through)
    body, bounce = partition(760, .64)
    thin, thin_bounce = partition(1260, .73)
    wall = body + bounce
    # One visible route via the right edge of the partition at half distance.
    x = 2.2
    bend = 2*math.atan2(x, DISTANCE/2)
    length = 2*math.hypot(x, DISTANCE/2)
    around = delayed(lowpass(dry, 4200/(1+1.3*bend)), length)
    edge = pan(around, math.sin(bend/2)) * (DISTANCE/length)*math.exp(-.32*bend)
    opened = pan(dry)
    # Harbor: listener (-1.6,15.15), facing -Z. Walk a 5 m arc across the
    # fixed cover at X=[-3.3,.1], Z=[11.4,13]. Only the actor moves.
    crossing = np.zeros((round(2.7*RATE), 2))
    for i in range(9):
        angle = (i-4)*1.45/DISTANCE
        covered = abs(math.tan(angle)*(15.15-13)) < 1.7
        src = wall if covered else opened
        start = i%6*STRIDE
        crossing[i*STRIDE:(i+1)*STRIDE] = src[start:start+STRIDE] * pan(np.ones(1), .84*math.sin(angle))
    return dict(open=opened, old=pan(old), wall=wall, wood=thin+thin_bounce, edge=wall+edge,
                through=body, bounce=bounce, crossing=crossing)


def db(x):
    return float(10*np.log10(max(1e-15, np.mean(x**2))))


def band(x, lo, hi):
    sos = signal.butter(4, [lo, hi], btype='bandpass', fs=RATE, output='sos')
    return db(signal.sosfilt(sos, x, axis=0))


def wav(x):
    out = io.BytesIO()
    with wave.open(out, 'wb') as f:
        f.setparams((2, 2, RATE, 0, 'NONE', ''))
        f.writeframes(np.rint(x*32767).astype('<i2').tobytes())
    return out.getvalue()


def export(folder, out):
    clips = render(*read_steps(folder, '03-遮挡', '直达', '隔墙'))
    depth = depth_comparison(*read_steps(folder, '02-远近', '中'))
    clips['depth'] = np.concatenate(depth)
    # Both downloads and the page share one listening gain. Only the explicit
    # timbre comparison compensates energy, never the actual attenuation test.
    matched = {k: clips[k]*10**((db(clips['open'])-db(clips[k]))/20) for k in ('open','old','wall')}
    for key, parts in [('compare', ['open','old','wall']), ('tone', ['open','old','wall']),
                       ('paths', ['wood','wall','edge']), ('reflect', ['through','wall'])]:
        source = matched if key=='tone' else clips
        clips[key] = np.concatenate([source[p] for p in parts])
    stats = {}
    for key, x in clips.items():
        assert np.isfinite(x).all() and db(x)>-85, key
        stats[key] = dict(rms=db(x), body=band(x,120,650), presence=band(x,1000,5000),
                          balance=db(x[:,1])-db(x[:,0]), peak=20*math.log10(np.abs(x).max()))
    def drop(a,b,field):
        return stats[a][field]-stats[b][field]
    first, middle, last = np.split(clips['crossing'][:9*STRIDE], [2*STRIDE, 7*STRIDE])
    checks = {
        'solid cover loss': db(depth[0])-db(depth[2]) >= 12,
        'thick vs ordinary': db(depth[1])-db(depth[2]) >= 5,
        'building is digital silence': not np.any(depth[3]),
        'same reference after building': np.array_equal(depth[0],depth[4]),
        'crossing left to right': db(first[:,0])-db(first[:,1]) > 6 and db(last[:,1])-db(last[:,0]) > 6,
        'cover attenuates middle steps': min(band(x,1000,5000) for x in (first,last))-band(middle,1000,5000)>12,
        'wall attenuation': 5 < drop('open','wall','rms') < 10,
        'wall clarity loss': 12 < drop('open','wall','presence') < 21,
        'material order': stats['open']['presence'] > stats['wood']['presence'] > stats['wall']['presence'],
        'matched energy': all(abs(db(clips['open'])-db(x))<.01 for x in matched.values()),
        'matched timbre': band(matched['open'],1000,5000)-band(matched['wall'],1000,5000)>6,
        'low frequencies survive': drop('open','wall','body')<6,
        'right edge': stats['edge']['balance']>2.5,
        'reflections': 4 < drop('through','bounce','rms') < 14,
        'no late echo': db(clips['wall'][-round(.1*RATE):]) < -80,
        'headroom': max(v['peak'] for v in stats.values())+16 <= -2,
    }
    print(json.dumps({k:{m:round(v,2) for m,v in stats[k].items()} for k in ('open','old','wall','wood','edge','through','bounce')},indent=2))
    if not all(checks.values()):
        raise ValueError([key for key,passed in checks.items() if not passed])
    template = Path(__file__).with_name('footstep-wall-demo.html').read_text(encoding='utf-8')
    encoded = {k:base64.b64encode(wav(x*10**(16/20))).decode() for k,x in clips.items() if k!='paths'}
    html = template.replace('/*CLIPS*/{}', json.dumps(encoded))
    out.mkdir(parents=True, exist_ok=True)
    (out/'隔墙脚步试听.html').write_text(html, encoding='utf-8')
    reel = np.concatenate([clips[k] for k in ('compare','tone','paths','crossing')])
    (out/'隔墙脚步对照.wav').write_bytes(wav(reel*10**(12/20)))
    depth_wav = wav(clips['depth']*10**(12/20))
    data = np.frombuffer(depth_wav[44:], dtype='<i2').reshape(depth.shape)
    assert not np.any(data[3]) and np.array_equal(data[0],data[4])
    losses = [round(db(data[0].astype(float))-db(x.astype(float)),2) if np.any(x) else 'silent' for x in data]
    print('9 m loss in dB:', losses)
    (out/'厚墙与楼体.wav').write_bytes(depth_wav)
    (out/'wall-metrics.json').write_text(json.dumps(dict(checks=checks,levelsDb=stats,depthLossDb=losses), indent=2), encoding='utf-8')
    print(f'{len(checks)} checks passed; {len(reel)/RATE:.1f} seconds')


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('listening', type=Path)
    p.add_argument('out', type=Path)
    args = p.parse_args()
    export(args.listening, args.out)
