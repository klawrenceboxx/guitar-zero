// Calibration maths, no DOM. The offset is how late a strum on the beat reaches the game, in seconds.
// It covers speaker lag + phone lag + the player's own timing. Negative = early.
// Every player has their own, because every phone has its own lag.
const KEYS = ['gh-offset', 'gh-offset-2'];
export const BEAT = 0.75;      // 80 BPM, so offsets up to ±375 ms are unambiguous
export const LISTEN = 4;       // clicks to listen to before taps count
export const TAPS = 8;
const MAX_SPREAD = 0.2;        // earliest to latest tap; more than this is not a usable average

export function loadOffset(seat) {
  const v = parseFloat(localStorage.getItem(KEYS[seat]));
  return Number.isFinite(v) ? v : null;
}
export const saveOffset = (seat, v) => localStorage.setItem(KEYS[seat], v.toFixed(4));

export class Calibration {
  constructor() { this.taps = new Map(); } // beat number -> offset

  // t: seconds since the first click. Ignores taps while listening and double taps on one beat.
  tap(t) {
    const beat = Math.round(t / BEAT);
    if (beat < LISTEN || this.taps.has(beat)) return;
    this.taps.set(beat, t - beat * BEAT);
  }

  get count() { return this.taps.size; }
  get done() { return this.count >= TAPS; }

  // Average offset, or null if the taps were too uneven.
  get result() {
    const v = [...this.taps.values()];
    if (Math.max(...v) - Math.min(...v) > MAX_SPREAD) return null;
    return v.reduce((a, b) => a + b, 0) / v.length;
  }
}
