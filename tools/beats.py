"""Track beats in a song whose tempo changes: beats.py <stems folder>
Prints JSON: { beats: [seconds, ...] }.

Finds the most likely beat sequence for the whole song (a hidden Markov model, Viterbi): every state is
a tempo plus a position inside the beat, and the tempo may only change when a beat lands."""
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

FPS = 100
SLOWEST, FASTEST = 55, 180  # BPM
STEADY = 60                 # higher = tempo changes are less likely
EARLY = 0.009               # onsets show up this much early, because the analysis window reaches ahead
WEIGHTS = {"drums": 1.0, "bass": 0.5, "guitar": 0.5}


def onset_curve(path):
    """Onset strength at FPS frames a second: how much each frequency band just got louder."""
    data, sr = sf.read(path, dtype="float32", always_2d=True)
    x = data.mean(axis=1)
    hop, win = sr // FPS, 2048
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(x, (win // 2, win)), win)[::hop]
    edges = np.unique(np.geomspace(2, win // 2, 40).astype(int))
    window = np.hanning(win)
    bands = np.concatenate([
        np.add.reduceat(np.abs(np.fft.rfft(frames[i : i + 2000] * window, axis=1)), edges, axis=1)
        for i in range(0, len(frames), 2000)
    ])
    loud = np.log1p(bands * 100 / (np.percentile(bands, 99.5) + 1e-9))
    curve = np.zeros(len(loud))
    curve[1:] = np.maximum(np.diff(loud, axis=0), 0).mean(axis=1)
    # Even out quiet and loud sections over 8 seconds, but don't blow up silence
    size = 8 * FPS
    local = np.sqrt(np.convolve(curve**2, np.ones(size) / size, mode="same"))
    return curve / (local + 0.1 * local.max() + 1e-9)


def track(curve):
    intervals = np.arange(round(60 * FPS / FASTEST), round(60 * FPS / SLOWEST) + 1)
    starts = np.concatenate([[0], np.cumsum(intervals)[:-1]])  # state index of "beat lands now" per tempo
    ends = starts + intervals - 1
    total = int(intervals.sum())

    strength = np.clip(curve / (np.percentile(curve, 98) + 1e-9), 0, 1)
    on_beat = np.log(0.02 + 0.98 * strength)
    off_beat = np.log(1 - 0.6 * strength)
    # The first twentieth of every beat counts as "on the beat"
    position = np.concatenate([np.arange(n) / n for n in intervals])
    is_beat = position < 0.05

    ratio = intervals[None, :] / intervals[:, None]
    change = -STEADY * np.abs(ratio - 1)
    change -= np.log(np.exp(change).sum(axis=1, keepdims=True))  # [from tempo, to tempo]

    score = np.full(total, -np.log(total))
    came_from = np.zeros((len(curve), len(intervals)), dtype=np.int16)
    for t in range(len(curve)):
        if t:
            arriving = score[ends][:, None] + change
            best = arriving.argmax(axis=0)
            came_from[t] = best
            landed = arriving[best, np.arange(len(intervals))]
            score[1:] = score[:-1].copy()
            score[starts] = landed
        score += np.where(is_beat, on_beat[t], off_beat[t])

    state = int(score.argmax())
    tempo = int(np.searchsorted(starts, state, side="right") - 1)
    offset = state - starts[tempo]
    beats, t = [], len(curve) - 1
    while t - offset >= 0:
        t -= offset
        beats.append(t)
        if t == 0:
            break
        tempo = int(came_from[t][tempo])
        offset = intervals[tempo]
    return beats[::-1]


folder = Path(sys.argv[1])
curves = {name: onset_curve(folder / f"{name}.flac") * weight for name, weight in WEIGHTS.items()}
size = min(len(c) for c in curves.values())
curve = sum(c[:size] for c in curves.values())
times = []
for b in track(curve):
    # Beats are found on a 10 ms grid; settle each on the onset peak next to it
    lo, hi = max(0, b - 3), min(size, b + 5)
    peak = lo + int(curve[lo:hi].argmax())
    if curve[peak] > 1 and 0 < peak < size - 1:
        a, m, c = curve[peak - 1 : peak + 2]
        b = peak + 0.5 * (a - c) / (a - 2 * m + c - 1e-9)
    times.append(round(b / FPS + EARLY, 3))
print(json.dumps({"beats": times}))
