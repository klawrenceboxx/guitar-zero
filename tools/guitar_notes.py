"""Find plucked notes in a guitar or bass stem: guitar_notes.py <audio file> [bass]
Prints JSON: { duration, level, notes: [{ time, midi, strength, end }] }, times in seconds.
end = when that note stops ringing or the next one starts.

A pluck has to leave the guitar sounding different or louder than before. Drum hits that leak into the stem
make a click too, but a held note goes on unchanged after them, so they are dropped. So are faint sounds under
a much louder drums or bass stem (read from the same folder, if there): that is the band leaking in.
"bass" listens an octave and more lower and checks against the drums and the guitar."""
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

BASS = sys.argv[2:] == ["bass"]
LOWEST, HIGHEST = (36, 400) if BASS else (75, 1000)  # Hz. Low E of a bass is 41, of a guitar 82.
OTHERS = ("drums.flac", "guitar.flac") if BASS else ("drums.flac", "bass.flac")

data, sr = sf.read(sys.argv[1], dtype="float32", always_2d=True)
x = data.mean(axis=1)
HOP, WIN = 256, 1024
level = float(np.sqrt((x**2).mean()))

# Onsets: how much louder each frequency band got since ~12 ms ago (spectral flux on a log scale)
padded = np.pad(x, (WIN // 2, WIN))
frames = np.lib.stride_tricks.sliding_window_view(padded, WIN)[::HOP]
spec = np.empty((len(frames), WIN // 2 + 1), dtype=np.float32)
window = np.hanning(WIN)
for i in range(0, len(frames), 2048):
    spec[i : i + 2048] = np.abs(np.fft.rfft(frames[i : i + 2048] * window, axis=1))
loud = np.log1p(spec * 100 / (np.percentile(spec, 99.5) + 1e-9))
flux = np.zeros(len(loud))
TOP = int(2500 * WIN / sr) if BASS else loud.shape[1]  # a bass has nothing above
flux[2:] = np.maximum(loud[2:] - loud[:-2], 0)[:, :TOP].mean(axis=1)

# Peaks that stand out from the surrounding half second and from the song as a whole
half = int(0.25 * sr / HOP)
around = np.lib.stride_tricks.sliding_window_view(np.pad(flux, half, mode="edge"), 2 * half + 1)
threshold = np.median(around, axis=1) * 1.5 + 0.05 * np.percentile(flux, 99)
gap = int(0.07 * sr / HOP)
peaks = []
for i in range(1, len(flux) - 1):
    if flux[i] < threshold[i] or flux[i] < flux[max(0, i - gap) : i + gap + 1].max():
        continue
    if not peaks or i - peaks[-1] > gap:
        peaks.append(i)


def pitch(start):
    """Pitch over 30 to 150 ms after the pluck, as a MIDI note, or None for silence."""
    seg = x[int(start + 0.03 * sr) : int(start + 0.15 * sr)]
    if len(seg) < 0.1 * sr:
        return None
    if not BASS:
        seg = np.diff(seg)  # tilt towards the harmonics, so leftover bass does not win
    if np.abs(seg).max() < 1e-4:
        return None
    size = 2 ** int(np.ceil(np.log2(4 * len(seg))))
    ac = np.fft.irfft(np.abs(np.fft.rfft(seg, size)) ** 2)[: len(seg)]
    ac = ac / (ac[0] + 1e-12)
    lo, hi = int(sr / HIGHEST), int(sr / LOWEST)
    ac = ac[: hi + 2] / (1 - np.arange(hi + 2) / len(seg))  # undo the shrinking overlap

    mags = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), size))

    def strength(hz):
        k = hz * size / sr
        return mags[int(k * 0.97) : int(k * 1.03) + 2].max() / (1 if BASS else hz)  # / hz undoes the tilt

    best = ac[lo:hi].max()
    if best >= 0.3:
        # First strong peak, so we don't land an octave low
        lag = next(l for l in range(lo, hi) if ac[l] >= 0.7 * best and ac[l] >= ac[l - 1] and ac[l] >= ac[l + 1] or l == hi - 1)
        hz = sr / lag
        # A power chord repeats an octave below its root. If nothing sounds down there, it is the root we want.
        if not BASS and hz * 2 < HIGHEST and strength(hz) < 0.12 * strength(hz * 2):
            hz *= 2
    else:
        # Distorted or several notes at once: take the lowest partial that is clearly there
        freqs = np.arange(LOWEST, HIGHEST, 2.0)
        levels = np.array([strength(h) for h in freqs])
        hz = freqs[np.argmax(levels >= 0.5 * levels.max())] * 1.03
    return float(69 + 12 * np.log2(hz / 440))


# The stem's tone, frame by frame: power in 64 pitch-spaced bands, summed up so any stretch is quick to average
TONE_WIN = 2048
edges = np.geomspace(50 if BASS else 150, 2500 if BASS else 6000, 65)
freqs = np.arange(TONE_WIN // 2 + 1) * sr / TONE_WIN
bands = np.array([(freqs >= lo) & (freqs < hi) for lo, hi in zip(edges, edges[1:])], dtype=np.float32)
for row, lo, hi in zip(bands, edges, edges[1:]):
    if not row.any():
        row[np.abs(freqs - (lo * hi) ** 0.5).argmin()] = 1  # narrower than one FFT bin
bands /= bands.sum(axis=1, keepdims=True)
frames = np.lib.stride_tricks.sliding_window_view(np.pad(x, (TONE_WIN // 2, TONE_WIN)), TONE_WIN)[::HOP]
window = np.hanning(TONE_WIN)
tone = np.concatenate([
    np.abs(np.fft.rfft(frames[i : i + 2048] * window, axis=1)) ** 2 @ bands.T for i in range(0, len(frames), 2048)
])
power = tone.mean(axis=1)
silence = np.percentile(power, 95) * 1e-4  # -40 dB: quieter than this counts as nothing
summed = np.vstack([np.zeros(64), np.cumsum(tone, axis=0, dtype=np.float64)])
at = lambda seconds: np.clip(np.round(np.asarray(seconds) * sr / HOP).astype(int), 0, len(tone))


def tone_db(start, end):
    """Average tone between two times (arrays), in dB per band."""
    a, b = at(start), at(end)
    b = np.maximum(b, a + 1).clip(max=len(tone))
    a = np.minimum(a, b - 1)
    return 10 * np.log10(np.maximum((summed[b] - summed[a]) / (b - a)[:, None], 0) + silence)


# dB, averaged over the bands: how different the tone is after each moment, and how much of that is louder
CHANGE, RISE = 3.9, 2.1  # a faint click needs a bit more change, see below
SLUR = 7.5   # a change this big without a pluck (a slide, a hammer-on) also ends a held note
FADE = 12    # dB below the note's own level = it has stopped ringing


def change_at(t):
    diff = tone_db(t + 0.045, t + 0.13) - tone_db(t - 0.10, t - 0.03)
    return np.abs(diff).mean(axis=1), np.maximum(diff, 0).mean(axis=1)


times = np.array(peaks) * HOP / sr
change, rise = change_at(times)
click = flux[peaks]
clear = (change >= np.where(click < 0.13, 4.5, CHANGE)) & (rise + 0.35 * (change - CHANGE) >= RISE)
repeated = (change >= 2.7) & (rise >= 1.3) & (click >= 0.2)  # the same pitch picked again: a hard click, little change
real = clear | repeated
if BASS:  # the same note again, with the string stopped for a moment in between
    before = np.array([power[max(0, i - 12) : i - 1].min() if i > 1 else 0 for i in peaks])
    after = np.array([power[i : i + 12].max() for i in peaks])
    real |= (after > before * 4) & (after > silence * 100)
peaks, times, rise = np.array(peaks)[real], times[real], rise[real]


def loudness(samples):
    """dB over 30 to 180 ms after each pluck."""
    total = np.concatenate([[0], np.cumsum(samples.astype(np.float64) ** 2)])
    a, b = (np.clip(((times + d) * sr).astype(int), 0, len(samples)) for d in (0.03, 0.18))
    return 10 * np.log10((total[b] - total[a]) / np.maximum(b - a, 1) + 1e-10)


own = loudness(x)
band = np.full(len(times), -100.0)
for other in OTHERS:
    path = Path(sys.argv[1]).with_name(other)
    if path.exists():
        band = np.maximum(band, loudness(sf.read(path, dtype="float32", always_2d=True)[0].mean(axis=1)))
leak = (own < np.median(own) - 7) & (band > own + 8)
peaks, times, rise = peaks[~leak], times[~leak], rise[~leak]

grid = np.arange(len(tone)) * HOP / sr
slurs = change_at(grid)[0]
smooth = np.convolve(power, np.ones(9) / 9, mode="same")  # about 50 ms


def note_end(k):
    """When the pluck stops ringing: the next pluck, a slur, or the level falling away."""
    start, limit = times[k], times[k + 1] if k + 1 < len(times) else len(x) / sr
    a, b = at(start + 0.2), at(limit)
    if b <= a:
        return limit
    level = smooth[at(start + 0.04) : at(start + 0.2)].max()
    over = (smooth[a:b] < level * 10 ** (-FADE / 10)) | (slurs[a:b] > SLUR) & (grid[a:b] < limit - 0.15)
    return grid[a + int(over.argmax())] if over.any() else limit


notes = [
    {"time": round(float(times[k]), 4), "midi": pitch(i * HOP), "strength": round(float(flux[i] * np.clip(rise[k], 0.5, 8)), 4), "end": round(float(note_end(k)), 4)}
    for k, i in enumerate(peaks)
]
print(json.dumps({"duration": len(x) / sr, "level": level, "notes": notes}))
