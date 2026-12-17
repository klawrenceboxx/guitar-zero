// Where everything goes on the phone, no DOM. The guitar is drawn landscape (neck left, body right) in
// local pixels, `long` x `short`, then turned so the frets are at the phone's camera end:
//   portrait page: turned 90° clockwise, so its left edge is the top of the page
//   landscape page (the phone's own auto-rotate is on): as it is, or turned 180° if the camera end is on the right
const HEAD = 62;     // px kept free for the padlock between the phone's end and the first fret
const TAIL = 10;     // px after the strum slot
const STRETCH = 1.2; // short pages: how much taller than true the skin may be drawn

// safe = the notch/home bar insets of the page. cameraEnd = 'left' | 'right', landscape pages only.
export function computeLayout({ width, height, safe, cameraEnd, skin, imageWidth, imageHeight }) {
  const portrait = height >= width;
  const turn = portrait ? 90 : cameraEnd === 'right' ? 180 : 0;
  const long = portrait ? height : width, short = portrait ? width : height;
  const [start, end] = { 90: [safe.top, safe.bottom], 0: [safe.left, safe.right], 180: [safe.right, safe.left] }[turn];

  // Cover the page, but shrink if the first fret or the strum would not fit
  const first = skin.pockets[0][0] * imageWidth;
  const last = (skin.strum[0] + skin.strum[2]) * imageWidth;
  const room = long - start - HEAD - end - TAIL;
  const cover = Math.max(long / imageWidth, short / imageHeight);
  const sx = Math.max(long / imageWidth, Math.min(cover, room / (last - first)));
  const sy = Math.max(sx, Math.min(short / imageHeight, sx * STRETCH));

  const w = sx * imageWidth, h = sy * imageHeight;
  let x = (long - w) / 2;
  x = Math.max(x, start + HEAD - first * sx);
  x = Math.min(x, long - end - TAIL - last * sx);
  x = Math.min(0, Math.max(long - w, x));
  const y = (short - h) / 2;
  const place = ([px, py, pw, ph]) => ({ x: x + px * w, y: y + py * h, w: pw * w, h: ph * h });

  // Touch zones are strips over the whole height: headstock | 4 frets | bare neck (does nothing) | strum
  const frets = skin.pockets.map(place);
  const gap = frets[1].x - frets[0].x - frets[0].w;
  const edges = [...frets.map((f) => f.x - gap / 2), frets[3].x + frets[3].w + gap / 2];

  const strum = place(skin.strum);
  const strumFrom = (edges[4] + strum.x) / 2;

  const transform = {
    90: `translateX(${short}px) rotate(90deg)`,
    0: 'none',
    180: `translate(${long}px, ${short}px) rotate(180deg)`,
  }[turn];
  return { turn, long, short, start, end, image: { x, y, w, h }, frets, strum, edges, strumFrom, transform };
}

// Page point -> guitar point. x runs from the camera end to the charging port, y runs across the strings.
export function toLocal({ turn, long, short }, pageX, pageY) {
  if (turn === 90) return { x: pageY, y: short - pageX };
  return turn === 180 ? { x: long - pageX, y: short - pageY } : { x: pageX, y: pageY };
}

// 'head', a lane number (0-3), 'neck' (between the last fret and the strum) or 'strum'
export function zoneAt({ edges, strumFrom }, x) {
  if (x < edges[0]) return 'head';
  if (x >= edges[4]) return x < strumFrom ? 'neck' : 'strum';
  return edges.findLastIndex((e) => x >= e);
}
