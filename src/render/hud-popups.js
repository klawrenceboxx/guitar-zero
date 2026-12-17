// Short-lived words over a road: Perfect / Good / Miss at the rings, a banner for long streaks. And the 3-2-1 countdown.
import { LANES } from '../net.js';
import { ALONE, ringOnScreen } from './highway-camera.js';

const WORDS = { perfect: 'Perfect', good: 'Good', miss: 'Miss' };
const COUNTDOWN = 3;

const STREAK = 50; // a banner every so many notes in a row. The dial's dots show the steps to x2, x3 and x4.
const BANNER = `<svg viewBox="0 0 100 100"><path class="plate" d="M50 3 91 26.5V73.5L50 97 9 73.5V26.5Z"/><path class="edge" d="M50 10 85 30V70L50 90 15 70V30Z"/></svg><b></b><span>notes in a row</span>`;

const running = new Map();
function play(el, frames, duration) {
  running.get(el)?.cancel();
  running.set(el, el.animate(frames, { duration, easing: 'cubic-bezier(.2,.8,.3,1)' }));
}

export function createCountdown(count) {
  let shown = 0;
  return ({ playing, t, paused, resumeIn }) => {
    const n = paused ? Math.ceil(resumeIn) : playing && t < 0 ? Math.min(COUNTDOWN, Math.ceil(-t)) : 0;
    if (n === shown) return;
    shown = n;
    count.hidden = !n;
    count.textContent = n || '';
    if (n) play(count, [{ opacity: 0, transform: 'scale(1.7)' }, { opacity: 1, transform: 'scale(1)', offset: 0.2 }, { opacity: 1, transform: 'scale(.96)', offset: 0.75 }, { opacity: 0, transform: 'scale(.8)' }], 1000);
  };
}

// One player's. root: an empty element over the whole window.
export function createPopups(root) {
  // One word per lane, reused: a new result replaces the one still showing
  const words = LANES.map(() => root.appendChild(Object.assign(document.createElement('b'), { className: 'pop' })));
  const shout = root.appendChild(Object.assign(document.createElement('div'), { className: 'shout', innerHTML: BANNER }));
  let combo = 0, where = ALONE;

  // Just below the rings, so the words never cover a note that is still to come
  function place() {
    const middle = (1 + where.x) / 2 * innerWidth;
    words.forEach((el, lane) => {
      const { x, y } = ringOnScreen(lane, innerWidth, innerHeight, where);
      const out = (x - middle) * 0.1; // the road gets wider towards the player
      el.style.left = `${x + out}px`;
      el.style.top = `${y}px`;
    });
    shout.style.left = `${middle}px`;
  }
  addEventListener('resize', place);
  place();

  return {
    place(next) { if (next !== where) { where = next; place(); } }, // the road these belong to

    results(results) {
      for (const { result, lane } of results) {
        if (lane < 0) continue;
        const el = words[lane];
        el.textContent = WORDS[result];
        el.dataset.result = result;
        play(el, [
          { opacity: 1, transform: 'scale(1.3) skewX(-8deg)' },
          { opacity: 1, transform: 'scale(1) skewX(-8deg)', offset: 0.25 },
          { opacity: 1, transform: 'scale(1) skewX(-8deg)', offset: 0.65 },
          { opacity: 0, transform: 'translateY(35%) scale(.94) skewX(-8deg)' },
        ], 520);
      }
    },

    draw({ game }) {
      const now = game?.combo ?? 0;
      if (now > combo && Math.floor(now / STREAK) > Math.floor(combo / STREAK)) {
        shout.querySelector('b').textContent = Math.floor(now / STREAK) * STREAK;
        play(shout, [
          { opacity: 0, transform: 'scale(1.7)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.12 },
          { opacity: 1, transform: 'scale(1.03)', offset: 0.82 },
          { opacity: 0, transform: 'translateY(-25%) scale(.95)' },
        ], 1700);
      }
      combo = now;
    },

    clear() {
      for (const el of [...words, shout]) running.get(el)?.cancel();
      combo = 0;
    },
  };
}
