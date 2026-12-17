// The results screen: a gig poster pasted over the stage. The art is drawn once by results-poster.js; the parts
// that move (stars, score, strip) are HTML layers on top, so nothing is redrawn while the 3D stage runs.
// Two players get a poster each, side by side, with the verdict between the buttons.
import './results.css';
import { PART_NAMES, PLAYERS } from '../players.js';
import { drawPoster, H, moodOf, SCORE, STARS, W } from './results-poster.js';
import { STAR } from './results-star.js';

// Share of all notes hit that each star costs. The first one is for finishing.
const THRESHOLDS = [0, 0.5, 0.7, 0.85, 0.95];
const STRIP = { off: 'Cancelled', gold: 'Sold out' }; // pasted over the art
const FIRST_STAR = 450, STAR_GAP = 260, COUNT_UP = 1100; // ms

const digits = (n) => n.toLocaleString('en-US');

// Everything one player's results show, on the laptop and (sent as is) on the phone.
// Notes that were never reached count as not hit. A failed song has no stars.
export function summarize(game, song, failed) {
  const { perfect, good, miss } = game.counts;
  const hit = game.notes.filter((n) => n.state === 'perfect' || n.state === 'good').length;
  const share = game.notes.length ? hit / game.notes.length : 0;
  return {
    title: song?.title ?? '',
    credit: song?.credit ?? '',
    failed: !!failed,
    stars: failed ? 0 : THRESHOLDS.filter((t) => share >= t - 1e-9).length,
    percent: Math.floor(share * 100 + 1e-9), // rounded down: 100% is every note, 95% is the fifth star
    score: Math.round(game.score),
    maxCombo: game.maxCombo,
    perfect, good, miss,
  };
}

// { players: [a summary each], mode, verdict }. With two players each summary also has `duo`, what that player's
// phone adds: { part, verdict, won }. verdict: the band's score, or who won.
export function summarizeRun({ players, song, mode, failed }) {
  const list = players.map((p) => ({ ...summarize(p.game, song, failed), seat: p.seat }));
  if (list.length < 2) return { players: list, mode, verdict: '' };
  const [a, b] = list, gap = a.score - b.score, best = gap > 0 ? a : b;
  const verdict = mode === 'coop' ? `Band score ${digits(a.score + b.score)}` : gap ? `${PLAYERS[best.seat].name} wins by ${digits(Math.abs(gap))}` : 'Dead heat';
  for (const [i, s] of list.entries()) {
    const won = mode === 'faceoff' && (!gap || s === best);
    s.duo = { part: PART_NAMES[players[i].part], won, verdict: mode === 'coop' ? verdict : !gap ? 'Dead heat' : won ? 'Winner' : `Lost by ${digits(Math.abs(gap))}` };
  }
  return { players: list, mode, verdict };
}

const at = ({ x, y, w, h }) => `left:${x / W * 100}%;top:${y / H * 100}%;width:${w / W * 100}%;height:${h / H * 100}%`;
const SHEET = `
      <canvas role="img"></canvas>
      ${STARS.map(({ x, y, size }) => `<svg class="star" viewBox="0 0 100 100" aria-hidden="true" style="${at({ x: x - size / 2, y: y - size / 2, w: size, h: size })}"><path class="under" d="${STAR}"/><path class="over" d="${STAR}"/></svg>`).join('')}
      <p class="score" aria-hidden="true" style="${at(SCORE)}"><span>Score</span><b></b></p>
      <p class="strip" aria-hidden="true"></p>
      <i class="tape"></i><i class="tape"></i>
      <p class="who"></p>`;
const still = matchMedia('(prefers-reduced-motion: reduce)');

// One player's poster. The element has to be on the page and visible before paste().
function createSheet(root) {
  const el = root.appendChild(Object.assign(document.createElement('div'), { className: 'sheet', innerHTML: SHEET }));
  const $ = (s) => el.querySelector(s);
  const canvas = $('canvas'), score = $('.score b'), strip = $('.strip'), who = $('.who'), stars = [...el.querySelectorAll('.star')];
  let shown = null, frame = 0;

  // Drawn at its exact size on screen, so the halftone stays crisp
  function print() {
    if (!shown) return;
    canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
    canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
    if (canvas.width && canvas.height) drawPoster(canvas, shown);
  }

  function countUp(total) {
    const from = performance.now() + FIRST_STAR;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - from) / COUNT_UP));
      score.textContent = digits(Math.round(total * (1 - (1 - k) ** 3)));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    step(performance.now());
  }

  return {
    print,
    show(visible) { el.hidden = !visible; },
    paste(s) {
      cancelAnimationFrame(frame);
      shown = s;
      const mood = moodOf(s), { duo } = s, label = duo ? `${PLAYERS[s.seat].name} ${duo.part}` : '';
      el.dataset.mood = mood;
      el.classList.toggle('won', !!duo?.won);
      el.style.setProperty('--player', PLAYERS[s.seat].color);
      who.textContent = label;
      canvas.setAttribute('aria-label', `${label && `${label}${duo.won ? `, ${duo.verdict}` : ''}. `}${s.title}${s.credit && `, ${s.credit}`}. ${s.failed ? 'Song failed' : `${s.stars} of 5 stars`}. Score ${s.score}, ${s.percent}% of notes hit, best streak ${s.maxCombo}, ${s.perfect} perfect, ${s.good} good, ${s.miss} miss.`);
      stars.forEach((star, i) => { star.style.display = i < s.stars ? '' : 'none'; star.style.animationDelay = `${FIRST_STAR + i * STAR_GAP}ms`; });
      score.style.setProperty('--fit', Math.min(1, 8 / digits(s.score).length)); // a million still fits
      strip.textContent = duo?.won ? duo.verdict : STRIP[mood] ?? '';
      strip.style.animationDelay = `${FIRST_STAR + s.stars * STAR_GAP + 100}ms`;
      print(); // also measures, so the animations start from the top
      if (still.matches) score.textContent = digits(s.score); else countUp(s.score);
    },
    clear() {
      cancelAnimationFrame(frame);
      shown = null;
      canvas.width = canvas.height = 0; // gives the memory back during a song
    },
  };
}

// show(summarizeRun()), hide(). Both can be called twice in a row.
export function createResults({ onAgain, onMenu }) {
  const root = document.getElementById('poster');
  root.innerHTML = `
    <div class="sheets"></div>
    <div class="stubs">
      <button class="again"><b>Play again</b><span>Enter</span></button>
      <p class="verdict"></p>
      <button class="songs"><b>Songs</b><span>Esc</span></button>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const onClick = (s, fn) => $(s).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); }); // blur so Space strums
  onClick('.again', onAgain);
  onClick('.songs', onMenu);
  const sheets = PLAYERS.map(() => createSheet($('.sheets')));

  let resizing = 0;
  addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => sheets.forEach((s) => s.print()), 120); });

  return {
    show({ players, verdict }) {
      root.classList.remove('in');
      root.classList.toggle('duo', players.length > 1);
      $('.verdict').textContent = verdict;
      root.hidden = false;
      sheets.forEach((s, i) => s.show(i < players.length));
      players.forEach((p, i) => sheets[i].paste(p));
      root.classList.add('in');
    },
    hide() {
      root.hidden = true;
      root.classList.remove('in');
      sheets.forEach((s) => s.clear());
    },
  };
}
