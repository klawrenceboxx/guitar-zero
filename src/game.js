// Gameplay rules, no DOM: timing windows, swipes, sustains, score, combo. Times are in seconds on the song clock.
export const PERFECT = 0.05;
export const GOOD = 0.1;
const POINTS = { perfect: 100, good: 50 };
// Rock meter, 0 (song failed) to 1. Starts in the middle.
const ROCK = { start: 0.5, perfect: 0.02, good: 0.015, miss: -0.02, stray: -0.004 };
// Boost: every "boost note" hit fills its share of the meter, a whole phrase a quarter; from half full it can be
// spent, which doubles the multiplier until the meter is empty.
const BOOST = { phrase: 0.25, ready: 0.5, seconds: 8 }; // seconds: how long a full meter lasts
const PHRASE = { first: 8, every: 22, max: 8, min: 6, gap: 2 }; // seconds, seconds, notes, notes, seconds
// Sustains: points per tick while held, times the multiplier. Letting go this close to the end still counts as held.
const TAIL = { tick: 0.1, points: 5, release: 0.12 };
// One swipe over the phone's strum bar sends 1 to 5 strums, up to `gap` apart. It is judged as one.
const SWIPE = { gap: 0.08, length: 0.25 };
const EPS = 1e-6; // float slack so exactly ±50/±100 ms counts as inside

export const multiplierFor = (combo) => (combo >= 30 ? 4 : combo >= 20 ? 3 : combo >= 10 ? 2 : 1);

// Picks the boost phrases from the chart, so the same song always has the same ones: a run of up to 8
// notes (a chord counts as one) every 22 to 30 s, skipping the opening seconds and runs broken by a pause.
// Takes notes sorted by time, sets note.boost and returns the phrases as arrays of notes.
export function markPhrases(notes) {
  const steps = []; // notes grouped by time
  for (const n of notes) {
    n.boost = false;
    if (steps.at(-1)?.[0].time === n.time) steps.at(-1).push(n); else steps.push([n]);
  }
  const phrases = [];
  let from = (notes[0]?.time ?? 0) + PHRASE.first;
  for (let i = 0; i < steps.length; i++) {
    if (steps[i][0].time < from) continue;
    let end = i + 1;
    while (end < steps.length && end - i < PHRASE.max && steps[end][0].time - steps[end - 1][0].time <= PHRASE.gap) end++;
    if (end - i < PHRASE.min) { i = end - 1; continue; }
    const phrase = steps.slice(i, end).flat();
    phrase.forEach((n) => { n.boost = true; });
    phrases.push(phrase);
    from = steps[i][0].time + PHRASE.every;
    i = end - 1;
  }
  return phrases;
}

// share: how hard one player's notes move it
export const createMeter = (share = 1) => ({ rock: ROCK.start, share });

export class Game {
  // chart: [{ time, lane, length? }]. Notes sharing a time are a chord. A note with a length is a sustain: once hit
  // it gets tail ('live' | 'done' | 'broken') and tailEnd, the song time it was held until.
  // meter: { rock, share }, the rock meter. Two players in co-op get the same one, with a share of 0.5 each.
  constructor(chart, meter = createMeter()) {
    this.notes = chart.map((n) => ({ ...n, state: 'pending' })).sort((a, b) => a.time - b.time);
    this.endTime = this.notes.reduce((end, n) => Math.max(end, n.time + (n.length ?? 0)), 0) + 1.5;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.counts = { perfect: 0, good: 0, miss: 0 };
    this.meter = meter;
    this.boost = { meter: 0, active: false }; // meter 0-1; notes of a boost phrase have note.boost = true
    this.phrases = markPhrases(this.notes);
    this.tails = []; // sustains being held
    this.swipe = null; // the latest one: { start, last, settled, notes, chord }, settled = nothing more to judge
    this.graceUntil = -Infinity; // until then a bad strum is the rest of a swipe that was judged already
    this.boostTime = null; // song time the meter was last drained at
  }

  get rock() { return this.meter.rock; }
  set rock(value) { this.meter.rock = value; }
  get failed() { return this.rock <= 0; }

  // Once per judged batch: moves the rock meter. A strum with nothing to hit (lane -1) costs less than a miss.
  // An echo is the miss of a note whose bad strum was judged before: together they cost one miss.
  react(results) {
    for (const { result, lane, echo } of results) {
      const step = lane < 0 ? ROCK.stray : ROCK[result] - (echo ? ROCK.stray : 0);
      this.rock = Math.min(1, Math.max(0, this.rock + step * this.meter.share));
      if (this.rock < 1e-9) this.rock = 0;
    }
  }

  // Doubled while boost runs, so at most x8.
  get multiplier() { return multiplierFor(this.combo) * (this.boost.active ? 2 : 1); }

  // Spends the meter if it is at least half full. t = song time. Returns whether it started.
  startBoost(t) {
    if (this.boost.active || this.boost.meter < BOOST.ready - EPS) return false;
    this.boost.active = true;
    this.boostTime = t;
    return true;
  }

  // Once per frame: drains a running boost by the song time that passed.
  drainBoost(t) {
    if (!this.boost.active) return;
    this.boost.meter = Math.max(0, this.boost.meter - Math.max(0, t - this.boostTime) / BOOST.seconds);
    this.boostTime = t;
    if (this.boost.meter < EPS) { this.boost.meter = 0; this.boost.active = false; }
  }

  // Each note pays its share of the phrase, so a missed one only costs itself.
  #fillBoost(hit) {
    for (const p of this.phrases) {
      const share = hit.filter((n) => p.includes(n)).length / p.length;
      this.boost.meter = Math.min(1, this.boost.meter + share * BOOST.phrase);
    }
  }

  // Call every frame, and around every fret change. held = lanes held down at that moment.
  // Notes that left the window unhit become misses. Returns [{ result, lane, echo? }].
  update(t, held = new Set()) {
    this.#holdTails(t, held);
    const late = this.notes.filter((n) => n.state === 'pending' && t - n.time > GOOD + EPS);
    for (const n of late) {
      this.#miss(n);
      if (this.swipe?.notes.includes(n)) this.swipe.settled = true; // a bad strum at it: this is the penalty
      this.graceUntil = Math.max(this.graceUntil, n.time + 2 * GOOD); // a strum that came just too late
    }
    if (late.length) this.combo = 0;
    const results = late.map((n) => ({ result: 'miss', lane: n.lane, ...(n.strayed && { echo: true }) }));
    if (this.swipe && t - this.swipe.last > SWIPE.gap + EPS) results.push(...this.#settleSwipe());
    return results;
  }

  #miss(n) {
    n.state = 'miss';
    this.counts.miss++;
  }

  // Tails follow the held frets; extra frets don't matter. Letting go ends a tail, without a miss.
  #holdTails(t, held) {
    for (const n of this.tails) {
      const end = n.time + n.length;
      if (held.has(n.lane)) n.tailEnd = Math.min(end, Math.max(n.tailEnd, t));
      else n.tail = 'broken';
      if (n.tailEnd >= end - (n.tail === 'broken' ? TAIL.release : 0) - EPS) { n.tail = 'done'; n.tailEnd = end; }
      const ticks = Math.floor((n.tailEnd - n.time) / TAIL.tick + EPS);
      this.score += (ticks - n.ticks) * TAIL.points * this.multiplier;
      n.ticks = ticks;
    }
    this.tails = this.tails.filter((n) => n.tail === 'live');
  }

  // The song stopped: whatever is still held ends here.
  finish(t) { this.#holdTails(t, new Set()); }

  // A bad swipe costs the combo once. Right frets plus extra ones: that note is a miss. Otherwise
  // lane -1, and a nearby note stays hittable.
  #settleSwipe() {
    const { settled, notes, chord } = this.swipe;
    this.swipe.settled = true;
    if (settled) return [];
    this.combo = 0;
    const wrong = chord?.filter((n) => n.state === 'pending') ?? [];
    wrong.forEach((n) => this.#miss(n));
    if (wrong.length) return wrong.map((n) => ({ result: 'miss', lane: n.lane }));
    notes.forEach((n) => { n.strayed = true; });
    return [{ result: 'miss', lane: -1 }];
  }

  // A hit needs the held frets to be exactly the note's lane (or exactly the chord's lanes), apart from
  // the fret of a tail that is still going. A bad strum waits for the rest of its swipe (80 ms after the
  // last strum) if a note is near, because the next strum of the same swipe may hit it.
  strum(t, held) {
    const results = this.update(t, held);
    let { swipe } = this;
    if (!swipe || t - swipe.last > SWIPE.gap + EPS || t - swipe.start > SWIPE.length + EPS) {
      if (swipe) results.push(...this.#settleSwipe());
      swipe = this.swipe = { start: t, last: t, settled: false, notes: [], chord: null };
    }
    swipe.last = t;

    const chords = new Map(); // time -> in-window notes
    for (const n of this.notes) {
      if (n.state !== 'pending' || Math.abs(t - n.time) > GOOD + EPS) continue;
      chords.set(n.time, [...(chords.get(n.time) ?? []), n]);
    }
    const covered = [...chords.values()].filter((c) => c.every((n) => held.has(n.lane)));
    const exact = covered.find((c) => [...held].every((lane) => [...c, ...this.tails].some((n) => n.lane === lane)));
    if (!exact) {
      if (swipe.settled) return results;
      if (t <= this.graceUntil + EPS) { swipe.settled = true; return results; }
      swipe.notes = [...chords.values()].flat();
      swipe.chord = covered[0] ?? null;
      const near = this.notes.some((n) => n.state === 'pending' && n.time - t <= GOOD + SWIPE.length);
      return near ? results : [...results, ...this.#settleSwipe()];
    }

    swipe.settled = true;
    const result = Math.abs(t - exact[0].time) <= PERFECT + EPS ? 'perfect' : 'good';
    for (const n of exact) {
      n.state = result;
      this.counts[result]++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += POINTS[result] * this.multiplier;
      // The swipe meant for this note may still be coming, if an extra strum of the one before hit it early
      this.graceUntil = Math.max(this.graceUntil, n.time + GOOD + SWIPE.length);
      if (n.length) { Object.assign(n, { tail: 'live', tailEnd: n.time, ticks: 0 }); this.tails.push(n); }
      results.push({ result, lane: n.lane });
    }
    this.#fillBoost(exact);
    return results;
  }
}
