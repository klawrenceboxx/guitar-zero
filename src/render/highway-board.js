// The fretboard's artwork, drawn in code: dark wood, an engraved open-box emblem with brass inlay, and
// B O X X cut one letter per lane. One tile, repeated along the road.
// Packed for the road shader: R = wood grain, G = brass inlay, B and A = which way the engraving slopes (x, z).
import * as THREE from 'three';

export const TILE = 12; // units of road one tile covers
const W = 1024, H = 2048;
const X = W / 4, Z = H / TILE; // pixels per unit, across and along

const canvas = () => {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  return c.getContext('2d', { willReadFrequently: true });
};
// The same board every time
function random(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

// Long grain with a slow drift, and short dark pores. Everything is drawn twice so the tile's ends meet.
function drawWood(g) {
  const rand = random(7);
  g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 520; i++) {
    const x = rand() * W, y = rand() * H, long = 300 + rand() * 1500, wide = 1 + rand() ** 3 * 16, bend = (rand() - 0.5) * 34;
    g.strokeStyle = rand() < 0.55 ? `rgba(0,0,0,${0.05 + rand() * 0.16})` : `rgba(255,255,255,${0.03 + rand() * 0.1})`;
    g.lineWidth = wide;
    for (const top of [y, y - H]) {
      g.beginPath(); g.moveTo(x, top); g.bezierCurveTo(x + bend, top + long * 0.3, x - bend, top + long * 0.7, x, top + long); g.stroke();
    }
  }
  g.lineWidth = 1.4;
  for (let i = 0; i < 3600; i++) {
    const x = rand() * W, y = rand() * H, long = 8 + rand() * 46;
    g.strokeStyle = `rgba(0,0,0,${0.12 + rand() * 0.3})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 2, y + long); g.stroke();
  }
}

// All the line work, as paths. `line(points, close)` draws in road units: x -2 to 2, z 0 to TILE (0 = far end).
// Shapes are stretched along the road, because the player sees it at a shallow angle.
function drawEmblem(line) {
  const at = (x, z) => [x, z];
  const cz = 3.4, rx = 1.5, rz = 2.5; // the big box: a hexagon round its middle
  const hex = (k) => [0, 1, 2, 3, 4, 5].map((i) => at(Math.sin(i * Math.PI / 3) * rx * k / 0.866, cz - Math.cos(i * Math.PI / 3) * rz * k));
  const outer = hex(1), box = hex(0.66);
  line(outer, true, 'bold');
  // the box itself: front corner, two front faces, and the open top with its flaps folded out
  const middle = at(0, cz);
  line([box[1], box[2], box[3], box[4], box[5]], false, 'bold');
  line([middle, box[3]], false, 'bold');
  line([box[5], middle, box[1]], false, 'bold');
  line([box[5], box[0], box[1]], false, 'bold');
  const flap = (a, b, dx, dz) => line([a, at(a[0] + dx, a[1] + dz), at(b[0] + dx, b[1] + dz), b], false, 'inlay');
  flap(box[5], box[0], -0.28, -0.42); flap(box[0], box[1], 0.28, -0.42);
  // an X on each front face, sheared with the face
  for (const s of [-1, 1]) {
    const face = (u, v) => at(s * rx * 0.66 / 0.866 * 0.866 * u, cz + rz * 0.66 * (-0.5 * u + v));
    line([face(0.2, 0.2), face(0.8, 0.8)], false, 'inlay');
    line([face(0.8, 0.2), face(0.2, 0.8)], false, 'inlay');
  }
  // wings: crossings running out to the rails
  for (const s of [-1, 1]) {
    line([at(s * 1.96, cz - 2.9), at(s * 1.05, cz - 2.1)], false, 'fine');
    line([at(s * 1.96, cz + 2.9), at(s * 1.05, cz + 2.1)], false, 'fine');
    line([at(s * 1.78, cz - 0.62), at(s * 1.96, cz), at(s * 1.78, cz + 0.62), at(s * 1.6, cz)], true, 'inlay');
  }
  // B O X X, one letter per lane, between two rules of crossings
  const z0 = 8, z1 = 10.1, zm = (z0 + z1) / 2, w = 0.27;
  const letter = (lane, strokes) => strokes.forEach(([pts, close]) => line(pts.map(([x, z]) => at(lane - 1.5 + x * w, zm + z * (z1 - z0) / 2)), close, 'inlay'));
  letter(0, [[[[-1, -1], [0.45, -1], [0.9, -0.72], [0.9, -0.28], [0.45, 0], [1, 0.3], [1, 0.72], [0.5, 1], [-1, 1]], true], [[[-1, 0], [0.45, 0]], false]]);
  letter(1, [[[[0, -1], [1, -0.55], [1, 0.55], [0, 1], [-1, 0.55], [-1, -0.55]], true]]);
  for (const lane of [2, 3]) letter(lane, [[[[-1, -1], [1, 1]], false], [[[1, -1], [-1, 1]], false]]);
  for (const z of [7.2, 10.9]) {
    line([at(-1.96, z), at(1.96, z)], false, 'fine');
    for (const x of [-1, 0, 1]) line([at(x, z - 0.3), at(x + 0.13, z), at(x, z + 0.3), at(x - 0.13, z)], true, 'inlay');
  }
}

const WIDTH = { bold: 13, fine: 8, inlay: 17 };

export function createBoardTexture(gl) {
  const wood = canvas(), cut = canvas(), inlay = canvas();
  drawWood(wood);
  for (const g of [cut, inlay]) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.lineJoin = 'miter'; g.lineCap = 'butt'; }
  const stroke = (g, points, close, width, colour) => {
    g.beginPath();
    points.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo']((x + 2) * X, z * Z));
    if (close) g.closePath();
    g.lineWidth = width; g.strokeStyle = colour; g.stroke();
  };
  cut.filter = 'blur(1.6px)'; // the blur is what gives the engraving its sloped sides
  drawEmblem((points, close, kind) => {
    const width = WIDTH[kind];
    stroke(cut, points, close, width + 5, '#fff');
    stroke(inlay, points, close, width, kind === 'inlay' ? '#fff' : kind === 'bold' ? '#a8a8a8' : '#707070');
  });

  const read = (g) => g.getImageData(0, 0, W, H).data;
  const grain = read(wood), depth = read(cut), brass = read(inlay), data = new Uint8Array(W * H * 4);
  const slope = (a, b) => Math.max(0, Math.min(255, 127.5 + (depth[a * 4] - depth[b * 4]) * 0.85));
  for (let y = 0, o = 0; y < H; y++) {
    const up = (y ? y - 1 : H - 1) * W, down = (y < H - 1 ? y + 1 : 0) * W;
    for (let x = 0; x < W; x++, o++) {
      data[o * 4] = grain[o * 4] * (1 - depth[o * 4] / 255 * 0.55);
      data[o * 4 + 1] = brass[o * 4];
      data[o * 4 + 2] = slope(y * W + Math.min(W - 1, x + 1), y * W + Math.max(0, x - 1));
      data[o * 4 + 3] = slope(down + x, up + x);
    }
  }
  const texture = new THREE.DataTexture(data, W, H);
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy()); // sharp at a shallow angle, no shimmer far away
  texture.needsUpdate = true;
  gl.initTexture(texture); // on the GPU now, not in the first frame of a song
  return texture;
}
