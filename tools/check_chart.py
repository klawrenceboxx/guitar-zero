"""How well a chart sits on the guitar: check_chart.py <guitar stem> <chart.json> [shift in seconds]
Per 30 s section: the share of notes within 40 ms of a guitar onset. Compare it with the two controls, since
a busy guitar is hit by luck too: "random" = any moment in that section, "late" = the same notes 110 ms later.

The onsets here are found in another way than guitar_notes.py places notes: the loudness of seven wide
bands over time (zero-phase filters), where it rises fastest. So the chart isn't marking its own homework."""
import json
import sys

import numpy as np
import soundfile as sf

NEAR = 0.04
LATENCY = 0.008  # the rise is seen this much early: median on the demo song, whose note times are exact
SECTION = 30
RATE = 1000  # envelope samples a second
BANDS = [(90, 180), (180, 360), (360, 720), (720, 1400), (1400, 2800), (2800, 5600), (5600, 11000)]


def envelopes(x, sr):
    """Loudness of each band in dB, smoothed over about 12 ms either side."""
    length = len(x)
    size = 2 ** int(np.ceil(np.log2(length + sr)))  # a power of two is much faster
    spec, freqs = np.fft.rfft(x, size), np.fft.rfftfreq(size, 1 / sr)
    hop = sr / RATE
    t = np.arange(-0.03, 0.03, 1 / sr)
    soft = np.exp(-0.5 * (t / 0.006) ** 2)
    soft /= soft.sum()
    kernel = np.fft.rfft(soft, size) * np.exp(2j * np.pi * freqs * (len(soft) // 2) / sr)
    out = []
    for lo, hi in BANDS:
        band = np.fft.irfft(spec * ((freqs >= lo) & (freqs < hi)), size)
        power = np.fft.irfft(np.fft.rfft(band**2) * kernel, size)
        out.append(power[(np.arange(int(length / hop)) * hop).astype(int)])
    power = np.maximum(np.array(out), 0)
    floor = np.percentile(power.sum(axis=0), 95) * 1e-4
    return 10 * np.log10(power + floor / len(BANDS))


def find_onsets(path):
    data, sr = sf.read(path, dtype="float32", always_2d=True)
    env = envelopes(data.mean(axis=1), sr)
    # dB gained over 16 ms, per band, then averaged
    rise = np.zeros(env.shape[1])
    rise[8:-8] = np.maximum(env[:, 16:] - env[:, :-16], 0).mean(axis=0)
    onsets = []
    for i in np.flatnonzero((rise[1:-1] >= rise[:-2]) & (rise[1:-1] > rise[2:])) + 1:
        near = rise[max(0, i - 50) : i + 51]
        if rise[i] >= 1.5 and rise[i] >= near.max():
            onsets.append(i / RATE + LATENCY)
    return np.array(onsets), data.shape[0] / sr


def distance(times, onsets):
    """Signed seconds from each time to the nearest onset (positive = the onset is later)."""
    k = np.clip(np.searchsorted(onsets, times), 1, len(onsets) - 1)
    before, after = onsets[k - 1] - times, onsets[k] - times
    return np.where(-before < after, before, after)


def share(times, onsets):
    return float((np.abs(distance(times, onsets)) <= NEAR + 1e-9).mean() * 100) if len(times) else float("nan")


if __name__ == "__main__":
    onsets, length = find_onsets(sys.argv[1])
    chart = json.load(open(sys.argv[2]))
    notes = np.unique([n["time"] for n in chart]) + (float(sys.argv[3]) if len(sys.argv) > 3 else 0)
    print("section      notes  onsets  on onset  random  late  median offset")
    rows = [(s, min(s + SECTION, length)) for s in range(0, int(length), SECTION)] + [(0, length)]
    for lo, hi in rows:
        n, o = notes[(notes >= lo) & (notes < hi)], onsets[(onsets >= lo) & (onsets < hi)]
        d = distance(n, onsets)
        d = d[np.abs(d) < 0.08]
        mid = f"{np.median(d) * 1000:+.0f} ms" if len(d) else "-"
        label = "whole song" if hi - lo > SECTION else f"{int(lo) // 60}:{int(lo) % 60:02}-{int(hi) // 60}:{int(hi) % 60:02}"
        luck = share(np.arange(lo, hi, 0.001), onsets)
        print(f"{label:11} {len(n):6} {len(o):7} {share(n, onsets):8.0f}% {luck:6.0f}% {share(n + 0.11, onsets):4.0f}%  {mid:>8}")
    shifts = np.arange(-60, 61, 5)
    print("\nshift of all notes (ms) -> % on an onset")
    print("  ".join(f"{s:+d}:{share(notes + s / 1000, onsets):.0f}" for s in shifts))
