// Screen printing on a canvas: every ink is its own plate, cut with halftones and knock-outs, worn a little,
// then pressed onto the paper slightly out of line.
const TAU = Math.PI * 2;

// Repeatable random numbers, so a redraw after a resize gives the same print
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Where the ink did not take: fine pinholes everywhere, more of them in soft patches. Tiles seamlessly.
let worn = null;
function wear() {
  if (worn) return worn;
  const N = 384, CELLS = 8, random = seeded(7);
  worn = makeCanvas(N, N);
  const ctx = worn.getContext('2d'), image = ctx.createImageData(N, N);
  const grid = Array.from({ length: CELLS * CELLS }, random);
  const at = (x, y) => grid[(y % CELLS) * CELLS + (x % CELLS)];
  const ease = (v) => v * v * (3 - 2 * v);
  for (let y = 0, i = 3; y < N; y++) {
    const gy = y / N * CELLS, y0 = gy | 0, fy = ease(gy - y0);
    for (let x = 0; x < N; x++, i += 4) {
      const gx = x / N * CELLS, x0 = gx | 0, fx = ease(gx - x0);
      const patch = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      const hole = random() < 0.004 + Math.max(0, patch - 0.55) * 0.5;
      image.data[i] = hole ? 110 + random() * 145 : random() * 22;
    }
  }
  ctx.putImageData(image, 0, 0);
  return worn;
}

// A plate of one ink. Draw on ctx in poster units; cut(fn) removes ink instead of adding it.
export function createPlate(w, h, scale, ink) {
  const canvas = makeCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = ctx.strokeStyle = ink;
  return {
    ctx,
    cut(fn) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      fn(ctx);
      ctx.restore();
    },
    // dx, dy, turn: how far out of line this ink lands. mode: 'multiply' on paper, 'source-over' for opaque ink on dark stock.
    press(paper, { dx = 0, dy = 0, turn = 0, mode }) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = ctx.createPattern(wear(), 'repeat');
      ctx.fillRect(0, 0, w, h);
      paper.save();
      paper.setTransform(1, 0, 0, 1, w / 2 + dx * scale, h / 2 + dy * scale);
      paper.rotate(turn);
      paper.globalCompositeOperation = mode;
      paper.drawImage(canvas, -w / 2, -h / 2);
      paper.restore();
    },
  };
}

// Adds a turned grid of dots to the current path. tone(x, y) 0-1 = how much ink there.
export function halftone(ctx, { x, y, w, h, pitch = 11, angle = 0.42 }, tone) {
  const cos = Math.cos(angle), sin = Math.sin(angle), cx = x + w / 2, cy = y + h / 2, reach = Math.hypot(w, h) / 2;
  for (let v = -reach; v <= reach; v += pitch) {
    for (let u = -reach; u <= reach; u += pitch) {
      const px = cx + u * cos - v * sin, py = cy + u * sin + v * cos;
      if (px < x || px > x + w || py < y || py > y + h) continue;
      const r = Math.sqrt(Math.min(1, Math.max(0, tone(px, py)))) * pitch * 0.72;
      if (r < 0.7) continue;
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, TAU);
    }
  }
}

export function poly(ctx, points) {
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}
