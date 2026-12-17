// Neon signs on the back wall, our own lettering: single-stroke letters bent like glass tube, drawn once into a texture.
import * as THREE from 'three';
import { WALL_Z } from './stage-layout.js';

// Letters on a 0-1 wide, 0-1 high grid, y down. Each stroke is a polyline, corners get rounded.
const GLYPHS = {
  B: [[[0.1, 0.5], [0.75, 0.5], [0.95, 0.62], [0.95, 0.88], [0.78, 1], [0.1, 1], [0.1, 0], [0.7, 0], [0.88, 0.1], [0.88, 0.36], [0.72, 0.47]]],
  O: [[[0.3, 0], [0.75, 0], [0.97, 0.18], [0.97, 0.82], [0.75, 1], [0.27, 1], [0.05, 0.82], [0.05, 0.18], [0.24, 0.02]]],
  X: [[[0.05, 0], [0.95, 1]], [[0.95, 0], [0.57, 0.42]], [[0.43, 0.58], [0.05, 1]]],
  V: [[[0.05, 0], [0.5, 1], [0.95, 0]]], I: [[[0.5, 0], [0.5, 1]]],
  E: [[[0.92, 0], [0.1, 0], [0.1, 1], [0.92, 1]], [[0.2, 0.5], [0.75, 0.5]]],
  C: [[[0.95, 0.2], [0.75, 0], [0.27, 0], [0.05, 0.18], [0.05, 0.82], [0.27, 1], [0.75, 1], [0.95, 0.8]]],
  D: [[[0.1, 0.05], [0.1, 1], [0.65, 1], [0.95, 0.78], [0.95, 0.22], [0.65, 0], [0.18, 0]]],
};
const W = 1024, H = 1024;

// text, area in the texture, letter width and gap, line width
const word = (text, x, y, w, h, gap) => [...text].flatMap((ch, i) => (GLYPHS[ch] ?? []).map((s) => ({ letter: i, points: s.map(([a, b]) => [x + i * (w + gap) + a * w, y + b * h]) })));
const ART = {
  boxx: { strokes: word('BOXX', 110, 70, 170, 270, 38), line: 15, round: 40 },
  vibe: { strokes: [...word('VIBE', 70, 470, 74, 130, 26), ...word('CODED', 50, 660, 74, 130, 22).map((s) => ({ ...s, letter: s.letter + 4 }))], line: 9, round: 18 },
  // an open box with a bolt jumping out of it
  box: { strokes: [
    [[640, 690], [760, 760], [880, 690], [880, 850], [760, 925], [640, 850], [640, 690]], [[760, 770], [760, 910]], [[640, 690], [590, 640], [700, 590]], [[880, 690], [930, 640], [820, 590]],
    [[790, 460], [725, 590], [790, 590], [740, 700]],
  ].map((points, letter) => ({ letter, points })), line: 10, round: 8 },
};

// Red = the glass, green = its halo, blue = which letter (for the flicker).
function paint() {
  const layer = () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true }); c.lineCap = c.lineJoin = 'round'; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); return c; };
  const draw = (c, width, style) => {
    for (const { strokes, line, round } of Object.values(ART)) for (const { points, letter } of strokes) {
      c.lineWidth = width(line); c.strokeStyle = style(letter); c.beginPath(); c.moveTo(...points[0]);
      for (let i = 1; i < points.length - 1; i++) c.arcTo(...points[i], ...points[i + 1], round);
      c.lineTo(...points.at(-1)); c.stroke();
    }
  };
  const tube = layer(), halo = layer(), ids = layer();
  draw(tube, (l) => l, () => '#888'); draw(tube, (l) => l * 0.45, () => '#fff');
  halo.globalCompositeOperation = 'lighter';
  for (const [blur, strength] of [[34, 0.75], [12, 0.6]]) { halo.filter = `blur(${blur}px)`; draw(halo, (l) => l * 2, () => `rgba(255,255,255,${strength})`); }
  draw(ids, (l) => l * 7, (letter) => `rgb(${20 + letter * 24},0,0)`);
  const [a, b, c] = [tube, halo, ids].map((x) => x.getImageData(0, 0, W, H));
  for (let i = 0; i < a.data.length; i += 4) { a.data[i + 1] = b.data[i]; a.data[i + 2] = c.data[i]; }
  tube.putImageData(a, 0, 0);
  const t = new THREE.CanvasTexture(tube.canvas);
  t.anisotropy = 8;
  return t;
}

// centre x, centre y, height in metres, texture area [x, y, w, h], colour
export const SIGNS = [
  { x: 0, y: 3.3, h: 1.3, area: [30, 0, 964, 410], color: 0xff2f86 },
  { x: 3.55, y: 2.85, h: 1.55, area: [0, 420, 560, 420], color: 0x2fb4ff },
  { x: -3.55, y: 2.85, h: 1.7, area: [540, 420, 440, 560], color: 0xffa63a },
];

export function createNeon(scene) {
  const parts = SIGNS.map(({ x, y, h, area: [ax, ay, aw, ah], color }, sign) => ({ x, y, h, w: h * aw / ah, uv: [ax / W, 1 - (ay + ah) / H, aw / W, ah / H], c: new THREE.Color(color), sign }));
  const position = [], uv = [], tint = [], index = [];
  for (const p of parts) {
    const n = position.length / 3;
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { position.push(p.x + (i - 0.5) * p.w, p.y + (j - 0.5) * p.h, WALL_Z + 0.06); uv.push(p.uv[0] + i * p.uv[2], p.uv[1] + j * p.uv[3]); tint.push(p.c.r, p.c.g, p.c.b, p.sign); }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4)); g.setIndex(index);
  const u = { map: { value: paint() }, level: { value: new THREE.Vector3() }, weak: { value: 1 }, white: { value: 0 }, red: { value: 0 } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec4 tint; varying vec4 vTint; varying vec2 vUv; void main() { vUv = uv; vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec3 level; uniform float weak, white, red; varying vec4 vTint; varying vec2 vUv;
      void main() {
        vec3 t = texture2D(map, vUv).rgb;
        float l = vTint.a < 0.5 ? level.x : vTint.a < 1.5 ? level.y : level.z, letter = (t.b * 255.0 - 20.0) / 24.0;
        if (vTint.a < 1.5 && vTint.a > 0.5 && abs(letter - 2.0) < 0.3) l *= weak; // one tired letter
        vec3 c = mix(mix(vTint.rgb, vec3(0.75, 0.9, 1.0), white), vec3(1.0, 0.06, 0.03), red);
        gl_FragColor = vec4(c * l * (t.r * 1.5 + t.g * t.g * 0.85) + vec3(smoothstep(0.6, 1.0, t.r)) * l * 0.75, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 1;
  scene.add(mesh);

  return {
    level: u.level.value, // how bright each sign is now, the wall picks up their light
    update(mood) {
      const t = mood.clock, buzz = 0.96 + 0.04 * Math.sin(t * 61) * Math.sin(t * 17);
      const drop = Math.sin(t * 0.73) * Math.sin(t * 1.31) > 0.82 && Math.sin(t * 47) > 0 ? 0.25 : 1; // now and then
      const base = (0.75 + 0.3 * mood.kick * mood.live + 0.1 * mood.boost + 0.15 * mood.cheer) * buzz * mood.flicker;
      u.level.value.set(base * 1.05, base * 0.9, base * 0.75 * (mood.red > 0.5 ? 0.5 : 1));
      u.weak.value = drop; u.white.value = mood.boost * 0.5; u.red.value = mood.red * 0.75;
    },
  };
}
