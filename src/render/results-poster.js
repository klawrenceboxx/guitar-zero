// The gig poster itself, drawn once per song on a canvas: paper, picture, type. Stars, score and the pasted
// strip are HTML on top of it (results.js), because they move. Everything is in poster units: 900 x 1200.
import { createPlate, poly, seeded } from './results-ink.js';
import { drawArt } from './results-art.js';
import { STAR } from './results-star.js';

export const W = 900, H = 1200;
const LOUD = "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif";
const PLAIN = "Bahnschrift, 'DIN Alternate', 'Avenir Next', system-ui, sans-serif";
const L = 38, R = W - 38; // printed area
const ART = { x: L, y: 38, w: R - L, h: 462 };

// stock = paper, a = the bright ink, b = the one that carries the text. Same values in results.css.
const MOODS = {
  show: { stock: '#efdfb8', a: '#f0435a', b: '#20307c', mode: 'multiply' },
  gold: { stock: '#17120f', a: '#e23a24', b: '#f5bd38', mode: 'source-over' },
  off: { stock: '#c4bfb0', a: '#8e8a80', b: '#24211f', mode: 'multiply' },
};
export const moodOf = ({ failed, stars }) => (failed ? 'off' : stars === 5 ? 'gold' : 'show');

// Where results.js puts the moving parts: centre of each star, and the score
export const STARS = [0, 1, 2, 3, 4].map((i) => ({ x: 450 + (i - 2) * 146, y: 848, size: 126 }));
export const SCORE = { x: L, y: 932, w: 566, h: 124 };
const STREAK = { x: L + 578, y: 932, w: R - L - 578, h: 124 };

export function drawPoster(canvas, summary) {
  const scale = canvas.width / W, mood = MOODS[moodOf(summary)], { failed } = summary;
  const paper = canvas.getContext('2d');
  const [a, b] = [mood.a, mood.b].map((ink) => createPlate(canvas.width, canvas.height, scale, ink));

  const credit = summary.credit.trim();
  title(a.ctx, b.ctx, summary.title, credit ? { bottom: 728, room: 206 } : { bottom: 766, room: 244 });
  drawArt(a, b, ART, failed); // after the title, the box stands in front of it
  if (credit) line(b.ctx, credit, 450, 770, { size: 38, width: R - L, font: PLAIN, weight: 600 });
  seal(a, b, summary.percent);
  emptyStars(b.ctx, STARS.slice(summary.stars));
  numbers(a.ctx, b.ctx, summary);

  paper.setTransform(scale, 0, 0, scale, 0, 0);
  paper.beginPath();
  poly(paper, outline(failed));
  paper.clip(); // everything pressed later stays on the paper
  paper.fillStyle = mood.stock;
  paper.fillRect(0, 0, W, H);
  a.press(paper, { dx: 4, dy: -3, turn: 0.0018, mode: mood.mode });
  b.press(paper, { dx: -1, dy: 1, mode: mood.mode });
  folds(paper, failed);
}

// ---------- Paper ----------
// Slightly rough edges. A cancelled show has lost a corner.
function outline(failed) {
  const random = seeded(failed ? 11 : 3), steps = 46, points = [];
  const corners = [[0, 0], [W, 0], [W, H], [0, H]];
  corners.forEach(([x, y], side) => {
    const [tx, ty] = corners[(side + 1) % 4], rough = side === 2 && failed ? 9 : 2.5;
    for (let i = 0; i < steps; i++) {
      const in_ = random() * rough, px = x + (tx - x) * i / steps, py = y + (ty - y) * i / steps;
      points.push([[px, py + in_], [px - in_, py], [px, py - in_], [px + in_, py]][side]);
    }
  });
  return failed ? points.filter(([x, y]) => x + (H - y) > 96) : points;
}

function folds(ctx, failed) {
  const strength = failed ? 1.6 : 1;
  const fold = (at, across) => {
    const g = across ? ctx.createLinearGradient(at - 24, 0, at + 24, 0) : ctx.createLinearGradient(0, at - 24, 0, at + 24);
    for (const [stop, shade, alpha] of [[0, 0, 0], [0.48, 0, 0.1], [0.5, 255, 0.24], [0.56, 255, 0.05], [1, 255, 0]]) g.addColorStop(stop, `rgba(${shade},${shade},${shade},${alpha * strength})`);
    ctx.fillStyle = g;
    if (across) ctx.fillRect(at - 24, 0, 48, H); else ctx.fillRect(0, at - 24, W, 48);
  };
  fold(W / 2, true);
  for (const y of failed ? [300, 600, 900] : [600]) fold(y, false);
}

// ---------- Type ----------
// One line of text. Too wide: squeezed to 62%, past that smaller.
function line(ctx, text, x, y, { size, width = Infinity, font = LOUD, weight = 400, align = 'center' }) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  const squeeze = Math.min(1, width / ctx.measureText(text).width), smaller = Math.min(1, squeeze / 0.62);
  ctx.translate(x, y);
  ctx.scale(squeeze, smaller);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// Best split into n lines of about the same length
function split(words, n) {
  if (n === 1) return [words.join(' ')];
  let best = null, shortest = Infinity;
  for (let i = 1; i <= words.length - n + 1; i++) {
    const lines = [words.slice(0, i).join(' '), ...split(words.slice(i), n - 1)];
    const longest = Math.max(...lines.map((l) => l.length));
    if (longest < shortest) { shortest = longest; best = lines; }
  }
  return best;
}

// Wood type: every line fills the width, so short lines come out bigger. All share one stretch in height.
// The number of lines that gives the biggest letters wins.
function title(a, b, text, { bottom, room }) {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean), width = R - L, gap = 14;
  if (!words.length) return;
  b.save();
  b.font = `100px ${LOUD}`;
  const cap = b.measureText('H').actualBoundingBoxAscent / 100;
  const layouts = [1, 2, 3].filter((n) => n <= words.length).map((n) => {
    const lines = split(words, n).map((s) => ({ s, per: b.measureText(s).width / 100 }));
    for (const l of lines) l.size = Math.min(width / l.per, 250);
    const tall = Math.min(2.2, (room - gap * (n - 1)) / lines.reduce((sum, l) => sum + l.size * cap, 0));
    const smaller = Math.min(1, tall / 0.8); // flatter than this is ugly
    for (const l of lines) { l.size *= smaller; l.wide = Math.min(1.25, width / (l.per * l.size)); l.h = l.size * cap * tall / smaller; }
    return { lines, tall: tall / smaller, least: Math.min(...lines.map((l) => l.h)), total: lines.reduce((sum, l) => sum + l.h, gap * (n - 1)) };
  });
  b.restore();
  const { lines, tall, total } = layouts.reduce((best, l) => (l.least > best.least * 1.12 ? l : best));
  let y = bottom - (room - total) / 2;
  for (const l of lines.reverse()) {
    for (const [ctx, off] of [[a, Math.min(9, l.h * 0.05)], [b, 0]]) { // the bright ink sits behind as a drop shade
      ctx.save();
      ctx.font = `${l.size}px ${LOUD}`;
      ctx.textAlign = 'center';
      ctx.translate(450 + off, y + off * 0.8);
      ctx.scale(l.wide, tall);
      ctx.fillText(l.s, 0, 0);
      ctx.restore();
    }
    y -= l.h + gap;
  }
}

// ---------- Numbers ----------
// Where other posters print the price: how much of the song you hit
function seal(a, b, percent) {
  const cx = 742, cy = 160, teeth = 26;
  const shape = (ctx, grow) => {
    ctx.beginPath();
    poly(ctx, Array.from({ length: teeth * 2 }, (_, i) => { const r = (i % 2 ? 94 : 108) + grow, t = i / teeth * Math.PI; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r]; }));
    ctx.fill();
  };
  for (const plate of [a, b]) plate.cut((ctx) => shape(ctx, 9));
  shape(b.ctx, 0);
  b.cut((ctx) => {
    line(ctx, `${percent}%`, cx, cy + 22, { size: 88, width: 164 });
    line(ctx, 'notes hit', cx, cy + 58, { size: 31, width: 150, font: PLAIN, weight: 700 });
  });
}

// A star you did not get stays an outline
function emptyStars(ctx, missed) {
  const star = new Path2D(STAR);
  for (const { x, y, size } of missed) {
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 100, size / 100);
    Object.assign(ctx, { lineWidth: 2.6, lineJoin: 'round', globalAlpha: 0.55 });
    ctx.stroke(star);
    ctx.restore();
  }
}

function numbers(a, b, { maxCombo, perfect, good, miss }) {
  b.fillRect(SCORE.x, SCORE.y, SCORE.w, SCORE.h); // the score itself counts up in HTML
  a.fillRect(STREAK.x, STREAK.y, STREAK.w, STREAK.h);
  const mid = STREAK.x + STREAK.w / 2;
  line(b, String(maxCombo), mid, STREAK.y + 78, { size: 80, width: STREAK.w - 30 });
  line(b, 'best streak', mid, STREAK.y + 110, { size: 31, width: STREAK.w - 24, font: PLAIN, weight: 700 });
  // The bottom of the bill
  const each = (R - L) / 3;
  [[perfect, 'Perfect'], [good, 'Good'], [miss, 'Miss']].forEach(([n, label], i) => {
    const x = L + each * i, big = { size: 74, width: 130, align: 'left' }, small = { size: 34, font: PLAIN, weight: 700, align: 'left' };
    b.font = `74px ${LOUD}`;
    const wide = Math.min(b.measureText(String(n)).width, big.width);
    b.font = `700 34px ${PLAIN}`;
    const from = x + (each - wide - 12 - b.measureText(label).width) / 2;
    line(b, String(n), from, 1146, big);
    line(b, label, from + wide + 12, 1146, small);
    if (i) b.fillRect(x - 2, 1082, 4, 66);
  });
}
