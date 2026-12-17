// When the camera may cut and what it shows next. Pure logic without three.js, so it can be tested in Node.
// buildBars() reads the song once, createEditor() makes the decisions. Live play and simulatePlan() use the same editor.
export const SHOTS = ['wide', 'guitarist', 'singer', 'drummer', 'crowd', 'hands', 'side'];

const BEATS_PER_BAR = 4, SHORTEST_BAR = 1.9; // a shorter bar (double-time tracking) counts as half of one
const DENSE = { notes: 4, around: 0.6 }; // this many notes within 0.6 s either side of a bar line: no cut there
const HOLD = { quiet: 11.5, intense: 6, boost: 3.3, red: 12 }; // seconds a shot lasts before the next allowed bar line takes over
const SHORTEST = 3; // seconds, no shot is ever shorter
const WIDE_EVERY = 4; // at least one wide shot in this many

const countBetween = (times, a, b) => { // times sorted
  const at = (x) => { let lo = 0, hi = times.length; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < x) lo = m + 1; else hi = m; } return lo; };
  return at(b) - at(a);
};

// → [{ t, open, level, gap }]: bar lines in seconds, whether a cut is allowed, how busy the song is around it (0-1),
// and how long it has no notes from there (seconds).
export function buildBars({ notes, song, beats }) {
  const times = [...new Set(notes.map((n) => n.time))].sort((a, b) => a - b), end = (times.at(-1) ?? 0) + 2, first = song.firstBeat ?? 0;
  const lines = [];
  if (beats?.length > BEATS_PER_BAR) {
    let i = 0;
    while (i < beats.length - 1 && Math.abs(beats[i + 1] - first) < Math.abs(beats[i] - first)) i++;
    i %= BEATS_PER_BAR;
    while (i < beats.length && beats[i] < end) {
      lines.push(beats[i]);
      i += (beats[i + BEATS_PER_BAR] ?? Infinity) - beats[i] < SHORTEST_BAR ? BEATS_PER_BAR * 2 : BEATS_PER_BAR;
    }
  } else {
    let bar = BEATS_PER_BAR * 60 / (song.bpm ?? 120);
    while (bar < SHORTEST_BAR) bar *= 2;
    for (let t = first; t < end; t += bar) lines.push(t);
  }
  const rate = lines.map((t) => countBetween(times, t - 3, t + 5) / 8);
  const top = [...rate].sort((a, b) => a - b)[Math.floor(rate.length * 0.9)] || 1;
  return lines.map((t, i) => {
    const next = times[times.length - countBetween(times, t - 0.05, Infinity)] ?? Infinity;
    return { t, open: countBetween(times, t - DENSE.around, t + DENSE.around + 1e-6) < DENSE.notes, level: Math.min(1, rate[i] / top), gap: Math.min(30, next - t) };
  });
}

const hash = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

// How much each shot fits the moment.
const FIT = {
  wide: () => 0.8,
  guitarist: (b) => 0.95 + b.level * 0.5,
  singer: (b) => 1.1 - b.level * 0.4 + Math.min(1, b.gap / 5),
  drummer: (b) => 0.85 + b.level * 0.35,
  crowd: (b, live) => 0.85 + (live.boost ? 0.9 : 0) - (live.red ? 0.4 : 0),
  hands: (b, live) => 0.4 + b.level * 0.6 - (live.red ? 0.5 : 0),
  side: (b) => 0.9 - b.level * 0.15,
};

// Feed it every bar line in turn: bar(index, { boost, red }) → null to stay, or { t, shot, ease }.
export function createEditor(bars) {
  const used = ['wide']; // the intro ends on the wide shot
  let since = -4; // when the current shot started: the highway rises over the wide shot
  return {
    get shot() { return used.at(-1); },
    bar(i, live = {}) {
      const b = bars[i], held = b.t - since;
      if (b.t < 0 || !b.open || held < SHORTEST || i > bars.length - 3) return null; // and none in the last two bars
      const want = live.boost ? HOLD.boost : live.red ? HOLD.red : HOLD.quiet + (HOLD.intense - HOLD.quiet) * b.level;
      // cut early if the next chance is far away, behind a busy stretch
      const next = bars.slice(i + 1).find((x) => x.open)?.t ?? b.t;
      if (held < want - 0.3 && !(held > want * 0.55 && next - since > want * 1.5)) return null;
      const needWide = !used.slice(-WIDE_EVERY + 1).includes('wide');
      let best = 'wide', score = -1;
      if (!needWide) for (const s of SHOTS) {
        const ago = used.length - 1 - used.lastIndexOf(s); // 0 = on screen now
        if (!ago && used.includes(s)) continue;
        const fresh = used.includes(s) ? Math.min(1, ago / 6) : 1.15;
        const v = FIT[s](b, live) * fresh + hash(used.length * 7 + SHOTS.indexOf(s)) * 0.25;
        if (v > score) { best = s; score = v; }
      }
      const from = used.at(-1);
      used.push(best); since = b.t;
      return { t: b.t, shot: best, ease: b.level < 0.45 && !live.boost && from !== best && EASY.has(from) && EASY.has(best) };
    },
  };
}
const EASY = new Set(['wide', 'side']); // the camera can glide between these without passing through anyone

// The whole plan without boosts or trouble: [{ t, shot, ease }], for tests and logs.
export function simulatePlan(song, live = () => ({})) {
  const bars = buildBars(song), editor = createEditor(bars);
  return bars.map((b, i) => editor.bar(i, live(b.t))).filter(Boolean);
}
