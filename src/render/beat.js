// Where the song is in its beat, for anything that pulses: { index, phase (0-1), bpm }.
export function beatAt(song, beats, t) {
  if (!beats || beats.length < 2) {
    const bpm = song?.bpm ?? 120, b = (t - (song?.firstBeat ?? 0)) * bpm / 60;
    return { index: Math.floor(b), phase: b - Math.floor(b), bpm };
  }
  let lo = 0, hi = beats.length - 2; // last beat at or before t
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (beats[mid] <= t) lo = mid; else hi = mid - 1; }
  const length = beats[lo + 1] - beats[lo];
  return { index: lo, phase: Math.min(1, Math.max(0, (t - beats[lo]) / length)), bpm: 60 / length };
}
