// Turns detected guitar or bass notes into a playable chart. Pure, so it can be tested without audio.
const ON_GRID = 0.3;   // how far from the grid still counts as on it, as a share of a grid step
// step: seconds between notes; closer than 0.19 is too fast to strum on a phone. tail: seconds a note has to ring to
// become a long one. nearby: lanes are shared out among the notes within this many seconds.
// The bass gets fewer and longer notes, and a pitch keeps its fret for longer: low is green, high is blue.
const STYLE = {
  lead: { step: 0.19, tail: 0.55, nearby: 8, follow: true },
  bass: { step: 0.58, tail: 0.42, nearby: 20, follow: false },
};
const TAIL_GAP = 0.16; // seconds between the end of a tail and the next note

// The generic pattern charts fast songs at half time.
export const chartBeat = (bpm) => 60 / (bpm > 140 ? bpm / 2 : bpm);

export function fixedBeats(bpm, firstBeat, length) {
  return Array.from({ length: Math.max(2, Math.ceil((length - firstBeat) * bpm / 60) + 2) }, (_, i) => firstBeat + i * 60 / bpm);
}

// Quarter, eighth or sixteenth notes between two beats, whichever is the finest that is still playable.
function gridFrom(beats, minStep) {
  const grid = [];
  for (let i = 0; i < beats.length - 1; i++) {
    const gap = beats[i + 1] - beats[i];
    // Judge by the tempo around here, so a beat tracked slightly short doesn't change the grid
    const near = beats.slice(Math.max(0, i - 4), i + 6);
    const usual = near.slice(1).map((b, j) => b - near[j]).sort((x, y) => x - y)[(near.length - 1) >> 1];
    const parts = [4, 2, 1].find((p) => usual / p >= minStep) ?? 1;
    for (let k = 0; k < parts; k++) grid.push({ time: beats[i] + gap * k / parts, step: gap / parts, level: k === 0 ? 2 : k * 2 === parts ? 1 : 0 });
  }
  return grid;
}

// Notes go exactly where the guitar was plucked: a band drifts around any grid, and up to 40 ms off is audible.
// The beat only helps to choose when there are more plucks than anyone can strum: of every possible set with
// at least minStep between notes, take the one with the most weight (strong plucks, plucks on the beat).
function pickPlayable(notes, grid, minStep) {
  const usual = [...notes].sort((a, b) => a.strength - b.strength)[notes.length >> 1]?.strength || 1;
  const best = [{ weight: 0 }]; // best[i] = the best choice among the first i notes
  let onGrid = 0, g = 0, j = 0;
  notes.forEach((n, i) => {
    while (g + 1 < grid.length && Math.abs(grid[g + 1].time - n.time) <= Math.abs(grid[g].time - n.time)) g++;
    const close = Math.abs(n.time - grid[g].time) <= ON_GRID * grid[g].step;
    if (close) onGrid++;
    while (notes[j].time <= n.time - minStep + 1e-6) j++; // notes before j are far enough away
    const weight = 1 + Math.min(1, n.strength / usual / 2) + (close ? 0.5 + grid[g].level * 0.25 : 0);
    const taken = best[j].weight + weight;
    best.push(taken > best[i].weight ? { weight: taken, note: n, from: j } : { ...best[i] });
  });
  const picked = [];
  for (let b = best.at(-1); b.note; b = best[b.from]) picked.unshift(b.note);
  return { picked, onGrid: notes.length ? onGrid / notes.length : 0 };
}

// A bass often repeats one note: one long note on the chart, held for as long as it goes on.
function joinRepeats(notes) {
  const same = (a, b) => a.midi !== null && b.midi !== null && Math.abs(a.midi - b.midi) < 0.7 && b.time - a.end < 0.2;
  for (let i = notes.length - 2; i >= 0; i--) if (same(notes[i], notes[i + 1])) notes[i].end = notes[i + 1].end;
}

// How long to hold a note, or undefined for a normal one. end = when the guitar stops sounding it.
function sustain(time, end, next, least) {
  const length = Math.min(end - 0.05, (next ?? Infinity) - TAIL_GAP) - time;
  return length >= least ? +length.toFixed(3) : undefined;
}

// notes: [{ time, midi | null, strength, end }], beats: beat times, evenly spaced or not.
// Returns { chart: [{ time, lane, length? }], onGrid: 0..1 }, length only on notes that are held. part: 'lead' | 'bass'.
export function chartFromNotes(notes, { beats, length, part = 'lead' }) {
  const { step: minStep, tail, nearby: NEARBY, follow } = STYLE[part];
  const grid = gridFrom(beats, minStep);
  const inSong = notes.filter((n) => n.time > grid[0].time - grid[0].step / 2 && n.time <= length).sort((a, b) => a.time - b.time);
  if (part === 'bass') joinRepeats(inSong);
  const { picked: chosen, onGrid } = pickPlayable(inSong, grid, minStep);

  // Low to high pitch = green to blue, judged against the notes around it, so a low riff and a
  // high solo both use all four frets. The lead then follows the melody: same pitch stays, up goes right, down goes left.
  const picked = chosen.map((n) => ({ time: n.time, end: n.end, pitch: n.midi === null ? null : Math.round(n.midi) }));
  let last = null; // last note with a pitch, and its lane
  const chart = picked.map(({ time, end, pitch }, i) => {
    if (pitch !== null) {
      const nearby = picked.filter((p) => p.pitch !== null && Math.abs(p.time - time) <= NEARBY).map((p) => p.pitch);
      let lane = laneSplits(nearby).filter((s) => pitch >= s).length;
      if (follow && last && time - last.time <= NEARBY) {
        if (pitch === last.pitch) lane = last.lane;
        if (pitch > last.pitch) lane = Math.min(3, Math.max(lane, last.lane + 1));
        if (pitch < last.pitch) lane = Math.max(0, Math.min(lane, last.lane - 1));
      }
      last = { time, pitch, lane };
    }
    const hold = sustain(time, end, picked[i + 1]?.time, tail);
    return { time: +time.toFixed(3), lane: last?.lane ?? 0, ...(hold && { length: hold }) };
  });
  return { chart, onGrid };
}

// The three pitches where the next lane starts, chosen so the four lanes get the most even share of notes.
function laneSplits(pitches) {
  const values = [...new Set(pitches)].sort((a, b) => a - b);
  if (values.length <= 4) return values.slice(1);
  const below = values.map((v) => pitches.filter((p) => p < v).length);
  let best = Infinity, splits = [];
  for (let a = 1; a < values.length - 2; a++) {
    for (let b = a + 1; b < values.length - 1; b++) {
      for (let c = b + 1; c < values.length; c++) {
        const sizes = [below[a], below[b] - below[a], below[c] - below[b], pitches.length - below[c]];
        const uneven = sizes.reduce((sum, n) => sum + n * n, 0);
        if (uneven < best) { best = uneven; splits = [values[a], values[b], values[c]]; }
      }
    }
  }
  return splits;
}
