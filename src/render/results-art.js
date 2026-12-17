// The picture on the poster, our own: two necks crossed in an X, rising out of an open box, stage light behind.
// a and b are the two ink plates from results-ink.js. A cancelled show gets a snapped neck and no light.
import { halftone, poly } from './results-ink.js';

const FOCUS = [450, 325]; // the rays start here, inside the box
const BOX = { x: 450, top: 372, side: 128, tall: 112 };

export function drawArt(a, b, area, failed) {
  rays(a.ctx, area, failed);
  neck(a, b, 1, failed);
  neck(a, b, -1, false);
  box(a, b);
}

function rays(ctx, area, failed) {
  const [fx, fy] = FOCUS, count = 22;
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h);
  ctx.clip();
  ctx.beginPath();
  if (failed) {
    halftone(ctx, { ...area, pitch: 13 }, (x, y) => 0.95 - Math.hypot((x - fx) / 620, (y - fy) / 420));
    ctx.fill();
  } else {
    for (let i = 0; i < count; i++) {
      const [from, to] = [-0.27, 0.27].map((o) => (i + o) / count * Math.PI * 2);
      poly(ctx, [[fx, fy], [fx + Math.cos(from) * 900, fy + Math.sin(from) * 900], [fx + Math.cos(to) * 900, fy + Math.sin(to) * 900]]);
    }
    ctx.fill();
    ctx.beginPath();
    halftone(ctx, { ...area, pitch: 12 }, (x, y) => Math.hypot(x - fx, y - fy) / 560 - 0.16);
    ctx.fill();
  }
  ctx.restore();
}

// Drawn upright with its foot at 0,0 and then leaned over. side: 1 leans right, -1 left.
function neck(a, b, side, broken) {
  const place = (ctx, fn) => { ctx.save(); ctx.translate(BOX.x - side * 72, BOX.top + 8); ctx.rotate(side * 0.5); ctx.scale(0.94, 0.94); fn(ctx); ctx.restore(); };
  const snap = (ctx) => { if (broken) { ctx.translate(13, -176); ctx.rotate(1.32); ctx.translate(-13, 176); } }; // the part above the break
  const fill = (ctx, points) => { ctx.beginPath(); poly(ctx, points); ctx.fill(); };
  // g = grow, for the gap kept free around a shape
  const wood = (ctx, g = 0) => fill(ctx, broken
    ? [[-23 - g, 0], [-20 - g, -196], [-8, -172], [0, -204], [9, -178], [20 + g, -190], [23 + g, 0]]
    : [[-23 - g, 0], [-19 - g, -262], [19 + g, -262], [23 + g, 0]]);
  const head = (ctx, g = 0) => {
    if (broken) fill(ctx, [[-20 - g, -188], [-10, -206], [2, -184], [12, -208], [20 + g, -194], [19 + g, -262], [-19 - g, -262]]);
    fill(ctx, [[-19 - g, -258], [-38 - g, -286 - g / 2], [-38 - g, -372 - g], [0, -394 - g * 1.2], [38 + g, -350 - g], [38 + g, -286 - g / 2], [19 + g, -258]]);
    for (const [s, y] of [[-1, -300], [-1, -340], [1, -300], [1, -334]]) ctx.fillRect(s > 0 ? 36 : -62 - g, y - 10 - g, 26 + g, 20 + g * 2); // pegs
  };

  for (const plate of [a, b]) plate.cut((ctx) => place(ctx, () => { wood(ctx, 9); snap(ctx); head(ctx, 9); }));
  place(b.ctx, (ctx) => { wood(ctx); snap(ctx); head(ctx); });
  place(a.ctx, (ctx) => { snap(ctx); ctx.fillRect(-26, -356, 52, 60); });
  b.cut((ctx) => place(ctx, () => {
    ctx.lineWidth = 3.4; // frets
    for (let y = -30; y > (broken ? -165 : -255); y -= 27) { ctx.beginPath(); ctx.moveTo(-18, y); ctx.lineTo(18, y); ctx.stroke(); }
    snap(ctx);
    ctx.lineWidth = 8; // X on the headstock
    ctx.beginPath(); ctx.moveTo(-17, -346); ctx.lineTo(17, -306); ctx.moveTo(17, -346); ctx.lineTo(-17, -306); ctx.stroke();
  }));
  if (broken) place(b.ctx, (ctx) => { // loose strings
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-8, -180); ctx.bezierCurveTo(-60, -260, -10, -320, -70, -330);
    ctx.moveTo(0, -195); ctx.bezierCurveTo(20, -270, -40, -290, -16, -350);
    ctx.stroke();
  });
}

// An isometric cube with its front flaps folded out and an X on the dark side
function box(a, b) {
  const { x: cx, top, side, tall } = BOX, dx = side * 0.866, dy = side * 0.5;
  const left = [cx - dx, top], right = [cx + dx, top], front = [cx, top + dy];
  const down = ([x, y], d = tall) => [x, y + d];
  const flaps = [
    [left, front, [cx - 64, top + dy + 16], [cx - dx - 64, top + 16]],
    [front, right, [cx + dx + 64, top + 16], [cx + 64, top + dy + 16]],
  ];
  const fill = (ctx, points) => { ctx.beginPath(); poly(ctx, points); ctx.fill(); };
  const rightSide = [front, right, down(right), down(front)];

  // Room around the box, so it stands free of the rays
  const g = 10;
  for (const plate of [a, b]) plate.cut((ctx) => {
    fill(ctx, [[left[0] - g, left[1] - 2], front, [right[0] + g, right[1] - 2], down([right[0] + g, right[1]], tall + 4), down(front, tall + g), down([left[0] - g, left[1]], tall + 4)]);
    for (const f of flaps) fill(ctx, f.map(([x, y], i) => (i > 1 ? [x + Math.sign(x - cx) * g, y + g] : [x, y])));
  });

  // One side solid, the other in halftone over the bright ink
  fill(b.ctx, [left, front, down(front), down(left)]);
  fill(a.ctx, rightSide);
  b.ctx.save();
  b.ctx.beginPath(); poly(b.ctx, rightSide); b.ctx.clip();
  b.ctx.beginPath();
  halftone(b.ctx, { x: cx, y: top, w: dx, h: tall + dy, pitch: 9, angle: 0.8 }, (x) => 0.15 + (x - cx) / dx * 0.6);
  b.ctx.fill();
  b.ctx.restore();
  b.ctx.lineJoin = 'round';
  b.ctx.lineWidth = 9;
  b.ctx.beginPath(); poly(b.ctx, rightSide); b.ctx.stroke();

  b.cut((ctx) => { // drawn flat: slanted along with the side it stops looking like an X
    const x = left[0] + dx * 0.53, y = left[1] + dy * 0.53 + tall * 0.64;
    ctx.lineWidth = 16;
    ctx.beginPath(); ctx.moveTo(x - 23, y - 26); ctx.lineTo(x + 23, y + 26); ctx.moveTo(x + 23, y - 26); ctx.lineTo(x - 23, y + 26); ctx.stroke();
  });
  flaps.forEach((f, i) => {
    for (const plate of [a, b]) plate.cut((ctx) => fill(ctx, f));
    fill(i ? a.ctx : b.ctx, f);
    b.ctx.lineWidth = 6;
    b.ctx.beginPath(); poly(b.ctx, f); b.ctx.stroke();
  });
}
