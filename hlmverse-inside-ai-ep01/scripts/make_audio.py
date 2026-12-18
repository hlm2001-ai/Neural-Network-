#!/usr/bin/env python3
"""
Original score + sound design for "Inside AI - Episode 01".

Everything here is synthesised from scratch (sines, filtered noise, a
synthetic reverb) - no samples, no third-party audio - so the result is
fully original and free to use.

  python3 scripts/make_audio.py      ->  public/audio/score.wav

Musical frame: 90 BPM, D minor, one beat = 40 video frames at 60 fps.
Chord changes sit on the scene cuts; every SFX is placed on the frame where
the matching visual event happens (constants mirror src/three/*.tsx).
"""
import os
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
import soundfile as sf

SR = 48000
FPS = 60
DUR_F = 2700
N = int(DUR_F / FPS * SR)
rng = np.random.default_rng(7)


def fs(frame):  # video frame -> sample index
    return int(round(frame / FPS * SR))


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def t_(n):
    return np.arange(n) / SR


class Bus:
    def __init__(self):
        self.x = np.zeros((2, N + SR * 6))

    def add(self, sig, at, pan=0.0, gain=1.0):
        """sig: mono (n,) or stereo (2,n); at: sample index"""
        if sig.ndim == 1:
            l = np.cos((pan + 1) * np.pi / 4)
            r = np.sin((pan + 1) * np.pi / 4)
            sig = np.vstack([sig * l * 1.414, sig * r * 1.414])
        at = max(0, at)
        n = min(sig.shape[1], self.x.shape[1] - at)
        self.x[:, at:at + n] += sig[:, :n] * gain


dry = Bus()      # direct sound
verb = Bus()     # reverb send
delay = Bus()    # ping-pong delay send (also goes to reverb)


def env_adsr(n, a, r, curve=2.0):
    e = np.ones(n)
    na, nr = int(a * SR), int(r * SR)
    if na > 0:
        e[:na] = (np.arange(na) / na) ** curve
    if nr > 0:
        e[-nr:] *= (1 - np.arange(nr) / nr) ** curve
    return e


def lowpass(x, fc, order=2):
    sos = butter(order, fc, 'low', fs=SR, output='sos')
    return sosfilt(sos, x)


def highpass(x, fc, order=2):
    sos = butter(order, fc, 'high', fs=SR, output='sos')
    return sosfilt(sos, x)


def bandpass(x, lo, hi, order=2):
    sos = butter(order, [lo, hi], 'band', fs=SR, output='sos')
    return sosfilt(sos, x)


def sweep_filter(x, f0, f1, q=0.7, curve=1.0):
    """state-variable band-pass with a cutoff gliding f0 -> f1 (exponential)"""
    n = len(x)
    k = (np.arange(n) / max(1, n - 1)) ** curve
    fc = f0 * (f1 / f0) ** k
    g = np.tan(np.pi * np.clip(fc, 20, SR * 0.45) / SR)
    R = 1 / (2 * q)
    lp = bp = 0.0
    out = np.empty(n)
    for i in range(n):
        hp = (x[i] - (2 * R + g[i]) * bp - lp) / (1 + 2 * R * g[i] + g[i] * g[i])
        b = g[i] * hp + bp
        lp = g[i] * b + lp
        bp = g[i] * hp + b
        out[i] = b
    return out


# ---------------------------------------------------------------- harmony
CH = {
    'Dm9':    [50, 57, 60, 64, 65],
    'Bbmaj9': [46, 53, 57, 60, 62],
    'Fmaj9':  [53, 57, 60, 64, 67],
    'Gm9':    [43, 50, 53, 57, 58],
    'Am7':    [45, 52, 55, 60, 64],
    'C69':    [48, 55, 57, 62, 64],
    'Asus':   [45, 52, 57, 62, 64],
    'A':      [45, 52, 57, 61, 64],
    'Dmaj9':  [50, 57, 61, 64, 66],
}
# (start frame, chord) - changes land on scene cuts / beats
PROG = [
    (0, 'Dm9'), (240, 'Bbmaj9'), (420, 'Fmaj9'), (600, 'Gm9'), (780, 'Am7'),
    (960, 'Dm9'), (1200, 'Bbmaj9'), (1440, 'Fmaj9'), (1640, 'C69'),
    (1840, 'Bbmaj9'), (2040, 'Gm9'), (2200, 'Asus'), (2320, 'A'),
    (2400, 'Dmaj9'), (2700, None),
]


def chord_at(frame):
    c = PROG[0][1]
    for f, name in PROG:
        if name and frame >= f:
            c = name
    return CH[c]


def pad_note(m, n, bright=0.35, detune=6.0):
    """warm detuned voice, stereo"""
    t = t_(n)
    L = np.zeros(n)
    R = np.zeros(n)
    harm = [1.0, bright, bright * 0.33, bright * 0.12]
    for dc, side in ((-detune, 'L'), (0, 'C'), (detune, 'R')):
        f = hz(m) * 2 ** (dc / 1200)
        ph = rng.uniform(0, 2 * np.pi)
        v = np.zeros(n)
        for h, a in enumerate(harm, 1):
            # slow "filter" breathing on the upper partials
            mod = 1 + 0.35 * np.sin(2 * np.pi * (0.07 + 0.03 * h) * t + h) if h > 1 else 1
            v += a * mod * np.sin(2 * np.pi * f * h * t + ph * h)
        if side == 'L':
            L += v
        elif side == 'R':
            R += v
        else:
            L += 0.7 * v
            R += 0.7 * v
    return np.vstack([L, R]) / 3.0


def build_pads():
    for i in range(len(PROG) - 1):
        f0, name = PROG[i]
        f1 = PROG[i + 1][0]
        if not name:
            continue
        notes = CH[name]
        rel = 2.6 if f1 < 2700 else 0.1
        dur = (f1 - f0) / FPS + rel
        n = int(dur * SR)
        att = 0.9 if f0 else 2.4
        if name == 'Dmaj9':
            att = 0.35
        e = env_adsr(n, att, rel + 0.4, 1.6)
        bright = 0.32
        if f0 >= 2040:
            bright = 0.42
        if name == 'Dmaj9':
            bright = 0.5
        s = np.zeros((2, n))
        for k, m in enumerate(notes):
            s += pad_note(m, n, bright) * (0.9 if k else 1.1)
        s *= e
        # slow amplitude swell inside each chord
        s *= 0.85 + 0.15 * np.sin(np.pi * np.clip(np.arange(n) / (n - rel * SR), 0, 1))
        g = 0.05
        if 1440 <= f0 < 2040:
            g = 0.044   # make room for the prediction sound design
        if f0 >= 2040:
            g = 0.056   # crescendo through the reveal
        if name == 'Dmaj9':
            g = 0.064
        dry.add(s, fs(f0), gain=g)
        verb.add(s, fs(f0), gain=g * 0.9)

        # sub: root an octave below the lowest voice, soft
        root = notes[0] - 12
        st = t_(n)
        sub = np.sin(2 * np.pi * hz(root) * st) + 0.15 * np.sin(4 * np.pi * hz(root) * st)
        sub *= env_adsr(n, max(att, 0.6), rel, 2.0)
        dry.add(sub, fs(f0), gain=0.032 if f0 >= 240 else 0.02)

    # shimmer layer (octave up, airy) rising through the reveal into the brand
    for f0, f1, name, g in ((2040, 2200, 'Gm9', 0.012), (2200, 2400, 'A', 0.018), (2400, 2700, 'Dmaj9', 0.022)):
        n = int(((f1 - f0) / FPS + 2.0) * SR)
        s = np.zeros((2, n))
        for m in CH[name][1:]:
            s += pad_note(m + 24, n, 0.1, 9)
        s *= env_adsr(n, 1.0, 2.4, 1.5)
        dry.add(s, fs(f0), gain=g * 0.5)
        verb.add(s, fs(f0), gain=g * 1.4)


# ---------------------------------------------------------------- plucks
def pluck(m, dur=1.6, bright=1.0):
    n = int(dur * SR)
    t = t_(n)
    f = hz(m)
    e = np.exp(-t * 4.2)
    # gentle FM bell
    mod = np.sin(2 * np.pi * f * 2.0 * t) * 1.2 * np.exp(-t * 9) * bright
    s = np.sin(2 * np.pi * f * t + mod) + 0.18 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t * 12)
    s *= e
    a = int(0.003 * SR)
    s[:a] *= np.linspace(0, 1, a)
    return s


def build_arps():
    # eighth notes (20 frames). Density follows the story.
    sections = [
        (240, 600, 0.55, 0.9),
        (600, 960, 0.6, 0.9),
        (960, 1200, 0.5, 0.85),
        (1200, 1440, 0.7, 1.0),
        (1440, 1640, 0.35, 0.8),
        (1640, 2040, 0.45, 0.85),
        (2040, 2400, 0.85, 1.05),
        (2400, 2560, 0.25, 0.7),
    ]
    pattern = [0, 2, 4, 1, 3, 2, 4, 3]
    k = 0
    for a, b, dens, vel in sections:
        for f in range(a, b, 20):
            k += 1
            if rng.random() > dens:
                continue
            notes = chord_at(f)
            pool = sorted({x + 24 for x in notes} | {x + 12 for x in notes if x + 12 >= 62})
            pool = [x for x in pool if 64 <= x <= 88]
            m = pool[pattern[k % 8] % len(pool)]
            on_beat = (f % 40) == 0
            v = vel * (0.75 if on_beat else 0.5) * rng.uniform(0.75, 1.0)
            if f >= 2040:
                v *= 0.6 + 0.6 * (f - 2040) / 360
            s = pluck(m, 1.4, 0.8)
            pan = rng.uniform(-0.45, 0.45)
            dry.add(s, fs(f), pan, 0.03 * v)
            delay.add(s, fs(f), pan, 0.016 * v)
            verb.add(s, fs(f), pan, 0.026 * v)


def build_pulse():
    """very soft heartbeat on beats 1 & 3, then every beat in the reveal"""
    def thump():
        n = int(0.5 * SR)
        t = t_(n)
        f = 48 + 40 * np.exp(-t * 30)
        ph = 2 * np.pi * np.cumsum(f) / SR
        return np.sin(ph) * np.exp(-t * 9)
    for f in range(960, 2400, 40):
        step = (f - 960) // 40
        if f < 2040 and step % 2:
            continue
        g = 0.05 if f < 2040 else 0.05 + 0.04 * (f - 2040) / 360
        if 1440 <= f < 1640:
            g *= 0.6
        dry.add(thump(), fs(f), 0, g)


def build_air():
    """soft airy noise bed - the 'living' background of the sound"""
    x = rng.standard_normal(N)
    x = bandpass(x, 3000, 9000)
    t = t_(N)
    lfo = 0.6 + 0.4 * np.sin(2 * np.pi * 0.05 * t)
    fade = np.clip(t / 3, 0, 1) * np.clip((45 - t) / 3, 0, 1)
    s = x * lfo * fade
    L = s
    R = np.roll(s, 1200)
    dry.add(np.vstack([L, R]), 0, gain=0.0035)


# ---------------------------------------------------------------- SFX kit
def tick(freq=2400, dur=0.05, noise=0.6):
    n = int(dur * SR)
    t = t_(n)
    s = np.sin(2 * np.pi * freq * t) * np.exp(-t * 90)
    nz = bandpass(rng.standard_normal(n), 2500, 8000) * np.exp(-t * 160) * noise
    out = s + nz
    a = int(0.0015 * SR)
    out[:a] *= np.linspace(0, 1, a)
    return out


def glass(m, dur=1.2, g=1.0):
    n = int(dur * SR)
    t = t_(n)
    f = hz(m)
    s = np.zeros(n)
    for ratio, a, d in ((1.0, 1.0, 5), (2.76, 0.4, 9), (5.4, 0.18, 16), (8.93, 0.08, 24)):
        s += a * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t * d)
    a = int(0.002 * SR)
    s[:a] *= np.linspace(0, 1, a)
    return s * g


def bell_chord(ms, dur=3.0, spread=0.008):
    n = int((dur + spread * len(ms)) * SR)
    out = np.zeros(n)
    for i, m in enumerate(ms):
        s = glass(m, dur)
        o = int(i * spread * SR)
        out[o:o + len(s)] += s
    return out


def whoosh(dur=1.4, f0=300, f1=4000, peak=0.6, curve=1.0, q=0.9):
    n = int(dur * SR)
    x = rng.standard_normal(n)
    y = sweep_filter(x, f0, f1, q, curve)
    k = np.arange(n) / n
    e = np.where(k < peak, (k / peak) ** 2.2, ((1 - k) / (1 - peak)) ** 1.6)
    return y * e


def stereo_whoosh(dur, f0, f1, peak=0.6, curve=1.0, q=0.9, width=0.6):
    a = whoosh(dur, f0, f1, peak, curve, q)
    b = whoosh(dur, f0, f1, peak, curve, q)
    return np.vstack([a + width * 0.3 * b, b + width * 0.3 * a])


def gliss(m0, m1, dur=0.8, d=3.0):
    n = int(dur * SR)
    t = t_(n)
    k = np.arange(n) / n
    f = hz(m0) * (hz(m1) / hz(m0)) ** (k ** 0.6)
    ph = 2 * np.pi * np.cumsum(f) / SR
    e = np.minimum(1, t / 0.04) * np.exp(-t * d)
    return (np.sin(ph) + 0.2 * np.sin(2 * ph)) * e


def sparkles(dur, density, lo=84, hi=100, scale=(0, 2, 4, 7, 9), level=1.0):
    n = int(dur * SR)
    out = np.zeros((2, n + SR))
    cnt = int(dur * density)
    for _ in range(cnt):
        pos = rng.random() ** 0.9
        at = int(pos * n)
        w = np.sin(np.pi * pos)  # bell-shaped density
        oc = rng.integers(lo // 12, hi // 12 + 1)
        m = 12 * oc + 2 + scale[rng.integers(len(scale))]  # D-based pentatonic
        m = int(np.clip(m, lo, hi))
        s = glass(m, 0.5, 1) * rng.uniform(0.3, 1) * w
        p = rng.uniform(-0.8, 0.8)
        l, r = np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)
        out[0, at:at + len(s)] += s * l
        out[1, at:at + len(s)] += s * r
    return out * level


def thum(m=38, dur=1.2):
    n = int(dur * SR)
    t = t_(n)
    s = np.sin(2 * np.pi * hz(m) * t) + 0.3 * np.sin(2 * np.pi * hz(m + 12) * t) * np.exp(-t * 6)
    return s * np.minimum(1, t / 0.01) * np.exp(-t * 3.2)


def build_sfx():
    # S1 - typing "The cat sat on the" (18 chars, frames 46..128)
    for i in range(18):
        f = 46 + (i + 1) * 82 / 18
        if 'The cat sat on the'[i] == ' ':
            continue
        dry.add(tick(rng.uniform(2600, 3400), 0.04, 0.5), fs(f), rng.uniform(-0.2, 0.2), 0.035)
    # send
    s = gliss(74, 86, 0.6, 5)
    dry.add(s, fs(150), 0.1, 0.05)
    verb.add(s, fs(150), 0.1, 0.05)
    dry.add(glass(86, 1.6), fs(152), 0.15, 0.03)
    verb.add(glass(86, 1.6), fs(152), 0.15, 0.05)
    # text dissolves into particles
    sp = sparkles(1.4, 36, 86, 100, level=0.012)
    dry.add(sp, fs(162))
    verb.add(sp, fs(162), gain=1.4)
    w = stereo_whoosh(1.6, 500, 6000, 0.55, 1.0, 1.4)
    dry.add(w, fs(150), gain=0.025)
    verb.add(w, fs(150), gain=0.03)

    # scene transitions: soft air swells peaking on the cut
    for cut, f0, f1, g in ((240, 250, 3200, 0.05), (600, 300, 2600, 0.045), (960, 260, 3000, 0.05),
                           (1200, 200, 2200, 0.045), (1440, 300, 4200, 0.06)):
        d = 1.3
        w = stereo_whoosh(d, f0, f1, 0.62, 1.0, 1.0)
        dry.add(w, fs(cut) - int(0.62 * d * SR), gain=g)
        verb.add(w, fs(cut) - int(0.62 * d * SR), gain=g * 0.8)

    # S2 - token blocks assemble (214 + i*7): glass taps rising
    for i, m in enumerate((74, 76, 79, 81, 86)):
        s = glass(m + 12, 1.0, 1)
        dry.add(s, fs(214 + i * 7), -0.4 + i * 0.2, 0.012)
        verb.add(s, fs(214 + i * 7), -0.4 + i * 0.2, 0.02)
    # the sentence splits apart (gap opens 318..372, flash ~345)
    w = stereo_whoosh(0.7, 2000, 600, 0.3, 1.0, 1.5)
    dry.add(w, fs(330), gain=0.04)
    for i in range(4):
        s = tick(1800 + 300 * i, 0.06, 0.5)
        dry.add(s, fs(334 + i * 4), -0.45 + 0.3 * i, 0.028)
        verb.add(s, fs(334 + i * 4), -0.45 + 0.3 * i, 0.04)
    sp = sparkles(0.6, 30, 88, 100, level=0.012)
    dry.add(sp, fs(340))
    verb.add(sp, fs(340), gain=1.2)
    # token IDs appear (372 + i*6): digital blips
    for i in range(5):
        s = tick(1300 + 180 * i, 0.03, 0.2)
        dry.add(s, fs(374 + i * 6), -0.4 + i * 0.2, 0.03)
    # sub-word scan 452..494 then split
    n = int((494 - 452) / FPS * SR)
    t = t_(n)
    scan = np.sin(2 * np.pi * (1200 + 900 * t / t[-1]) * t) * (0.5 + 0.5 * np.sin(2 * np.pi * 22 * t)) * np.minimum(1, t / 0.1)
    dry.add(scan, fs(452), 0.2, 0.006)
    verb.add(scan, fs(452), 0.2, 0.008)
    s = glass(93, 1.2)
    dry.add(s, fs(494), 0.25, 0.02)
    verb.add(s, fs(494), 0.25, 0.03)
    dry.add(tick(3200, 0.05, 0.6), fs(494), 0.25, 0.025)
    # descend + flip to vector strips (598 + i*6)
    for i in range(5):
        s = tick(900 + 120 * i, 0.05, 0.4)
        dry.add(s, fs(600 + i * 6), -0.4 + i * 0.2, 0.025)
    # strips collapse and fly into space (748 + i*8)
    w = stereo_whoosh(1.0, 3000, 500, 0.4, 1.0, 1.2)
    dry.add(w, fs(745), gain=0.03)
    # S3 - tokens arrive in the space (812 + i*8): pentatonic bells
    for i, m in enumerate((81, 84, 86, 88, 91)):
        s = glass(m, 1.6)
        dry.add(s, fs(812 + i * 8 + 12), -0.5 + 0.25 * i, 0.016)
        verb.add(s, fs(812 + i * 8 + 12), -0.5 + 0.25 * i, 0.03)
    sp = sparkles(0.8, 20, 88, 100, level=0.01)
    dry.add(sp, fs(858))
    verb.add(sp, fs(858), gain=1.3)
    # orbs fly to the attention row
    w = stereo_whoosh(1.0, 400, 2400, 0.5, 1.0, 1.0)
    dry.add(w, fs(940), gain=0.025)

    # S4 - attention arcs, one per head (1010 + h*34)
    for h, (m0, m1) in enumerate(((62, 74), (65, 77), (69, 81))):
        for c in range(4):
            g = gliss(m0 + c * 2, m1 + c * 2, 0.7, 4)
            at = fs(1010 + h * 34 + c * 6)
            dry.add(g, at, -0.3 + 0.3 * h, 0.008)
            verb.add(g, at, -0.3 + 0.3 * h, 0.014)
    # context mixing swell
    w = stereo_whoosh(1.4, 200, 1200, 0.5, 1.0, 0.8)
    dry.add(w, fs(1110), gain=0.02)
    # transformer layers light up as the energy front passes
    y0, y1 = -32.0, -39.5 - 5 * 2.6 - 1.5
    for k in range(6):
        y = -39.5 - k * 2.6
        p = (y - y0) / (y1 - y0)
        tt = np.arccos(1 - 2 * p) / np.pi
        f = 1212 + tt * (1410 - 1212)
        s = thum(38 + (0, 3, 5, 7, 10, 12)[k], 1.3)
        dry.add(s, fs(f), 0, 0.05)
        g = glass((74, 77, 79, 81, 84, 86)[k], 1.0)
        dry.add(g, fs(f), 0.3 - 0.12 * k, 0.008)
        verb.add(g, fs(f), 0.3 - 0.12 * k, 0.016)

    # S5 - beam to the prediction hub
    w = stereo_whoosh(1.2, 300, 5000, 0.7, 1.2, 1.2)
    dry.add(w, fs(1446) - int(0.5 * SR), gain=0.03)
    # probability bars rise (1500 + b*16)
    for b, m in enumerate((69, 72, 74, 76)):
        g = gliss(m - 5, m, 0.9, 2.6)
        dry.add(g, fs(1500 + b * 16), -0.3 + 0.2 * b, 0.012)
        verb.add(g, fs(1500 + b * 16), -0.3 + 0.2 * b, 0.016)
    # sampling marker hops between candidates
    HOPS = [(1652, 1), (1663, 3), (1675, 0), (1688, 2), (1703, 1), (1720, 0), (1740, 2), (1764, 0)]
    HOPS2 = [(1924, 2), (1934, 1), (1946, 0)]
    for f, b in HOPS[:-1] + HOPS2[:-1]:
        s = tick(1500 + 260 * (3 - b), 0.05, 0.25)
        dry.add(s, fs(f), -0.3 + 0.2 * b, 0.03)
        verb.add(s, fs(f), -0.3 + 0.2 * b, 0.015)
    # pick: "mat" chosen / "." chosen
    for f, notes in ((1764, (74, 81, 86, 90)), (1946, (76, 81, 85, 88))):
        bc = bell_chord(notes, 2.6, 0.012)
        dry.add(bc, fs(f), 0.1, 0.012)
        verb.add(bc, fs(f), 0.1, 0.028)
    # the chosen chip flies into the sentence and lands
    w = stereo_whoosh(0.95, 600, 3200, 0.55, 1.0, 1.1)
    dry.add(w, fs(1784), gain=0.03)
    w = stereo_whoosh(0.7, 700, 3000, 0.55, 1.0, 1.1)
    dry.add(w, fs(1952), gain=0.025)
    for f in (1838, 1990):
        dry.add(thum(50, 0.9), fs(f), 0, 0.035)
        g = glass(86 if f == 1838 else 88, 1.4)
        dry.add(g, fs(f), 0.1, 0.014)
        verb.add(g, fs(f), 0.1, 0.03)
    # distribution reshuffles for the next step (1880)
    w = stereo_whoosh(0.8, 1500, 500, 0.4, 1.0, 1.0)
    dry.add(w, fs(1880), gain=0.02)

    # S6 - reveal: long riser into the architecture, then bloom on 2400
    d = (2400 - 2040) / FPS
    r = stereo_whoosh(d, 120, 5200, 0.97, 1.8, 0.8)
    dry.add(r, fs(2040), gain=0.035)
    verb.add(r, fs(2040), gain=0.03)
    sp = sparkles(d, 14, 86, 104, level=0.008)
    dry.add(sp, fs(2040))
    verb.add(sp, fs(2040), gain=1.5)
    w = stereo_whoosh(1.6, 200, 2600, 0.5, 1.0, 1.0)
    dry.add(w, fs(2040) - int(0.8 * SR), gain=0.04)

    # S7 - brand: soft boom + bell chord in D major
    n = int(4 * SR)
    t = t_(n)
    f = 36 + 24 * np.exp(-t * 6)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.4) * np.minimum(1, t / 0.01)
    dry.add(boom, fs(2400), 0, 0.09)
    verb.add(boom, fs(2400), 0, 0.03)
    bc = bell_chord((62, 69, 74, 78, 81, 86), 4.0, 0.03)
    dry.add(bc, fs(2400), 0, 0.012)
    verb.add(bc, fs(2400), 0, 0.03)
    # wordmark resolves (2486)
    sp = sparkles(1.6, 22, 90, 104, level=0.008)
    dry.add(sp, fs(2486))
    verb.add(sp, fs(2486), gain=1.4)
    bc = bell_chord((81, 86, 90, 93), 3.5, 0.05)
    dry.add(bc, fs(2490), 0, 0.007)
    verb.add(bc, fs(2490), 0, 0.022)


# ---------------------------------------------------------------- FX + master
def make_ir(sec=3.8):
    n = int(sec * SR)
    t = t_(n)
    irs = []
    for ch in range(2):
        x = rng.standard_normal(n)
        lo = lowpass(x, 1800) * np.exp(-t * 1.6)
        hi = highpass(x, 1800) * np.exp(-t * 3.4)
        ir = lo + 0.6 * hi
        pre = int(0.022 * SR)
        ir = np.concatenate([np.zeros(pre + ch * 37), ir])[:n]
        irs.append(ir / np.sqrt(np.sum(ir ** 2)))
    return irs


def ping_pong(x, dt=0.5, fb=0.38, taps=7):
    out = np.zeros_like(x)
    d = int(dt * SR)
    src = lowpass(x[0] + x[1], 5000) * 0.5
    for k in range(1, taps + 1):
        g = fb ** (k - 1)
        ch = k % 2
        out[ch, d * k:] += src[:-d * k] * g
    return out


def main():
    build_pads()
    build_arps()
    build_pulse()
    build_air()
    build_sfx()

    dl = ping_pong(delay.x)
    dry.x += dl * 0.8
    verb.x += dl * 0.6

    irs = make_ir()
    wet = np.vstack([fftconvolve(verb.x[c], irs[c])[:verb.x.shape[1]] for c in range(2)])
    wet = highpass(wet, 120)
    mix = dry.x + wet * 0.9
    mix = mix[:, :N]
    mix = highpass(mix, 28, 2)

    # gentle bus glue: soft-knee saturation
    pk = np.max(np.abs(mix))
    mix = mix / pk
    mix = np.tanh(mix * 1.3) / np.tanh(1.3)

    # global fades (in over 0.4 s; out with the picture, frames 2600..2700)
    t = t_(N)
    fade_in = np.clip(t / 0.4, 0, 1)
    fo0, fo1 = 2600 / FPS, DUR_F / FPS
    fade_out = np.clip((fo1 - t) / (fo1 - fo0), 0, 1) ** 1.5
    mix *= fade_in * fade_out

    peak = 10 ** (-1.0 / 20)
    mix = mix / np.max(np.abs(mix)) * peak
    rms = np.sqrt(np.mean(mix ** 2))
    os.makedirs('public/audio', exist_ok=True)
    sf.write('public/audio/score.wav', mix.T.astype(np.float32), SR, subtype='PCM_24')
    print(f'wrote public/audio/score.wav  {N / SR:.2f}s  peak -1.0 dBFS  rms {20 * np.log10(rms):.1f} dBFS')


if __name__ == '__main__':
    main()
