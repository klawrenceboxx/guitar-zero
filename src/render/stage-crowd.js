// The audience: two instanced draws of painted silhouettes, people and raised arms. They move in the vertex shader.
import * as THREE from 'three';

const ROWS = [ // back row first. y: middle of a drawing, shade: how much stage light it catches
  { z: 3.5, count: 24, half: 5.4, y: 0.02, shade: 1 },
  { z: 4.4, count: 20, half: 4.6, y: 0.02, shade: 0.75 },
  { z: 5.5, count: 15, half: 3.7, y: 0.02, shade: 0.5 },
];
// Raised hands right in front of the camera, only up in the crowd shot: x, y, z, size, drawing (1 = horns)
const FRONT = [[-1.42, 0.92, 5.9, 0.62, 1], [-1.02, 0.5, 6.1, 0.5, 2], [1.5, 0.95, 5.9, 0.62, 1], [1.12, 0.52, 6.1, 0.5, 1], [-1.95, 0.75, 5.7, 0.6, 0], [2.0, 0.72, 5.7, 0.6, 3]];
const DOWN = 4; // drawing of a thumb pointing down, for a song that goes badly
const CELL = 256, CELLS = 5; // texture: up to 5 drawings side by side

// --- drawings, origin at the top middle of a cell. g grows or shrinks the outline.
const body = (hair) => (c, g) => {
  c.beginPath(); // neck, shoulders, chest
  c.moveTo(-26, 110); c.lineTo(26, 110); c.lineTo(28, 148); c.quadraticCurveTo(86 + g, 156, 98 + g, 200); c.lineTo(104 + g, 270);
  c.lineTo(-104 - g, 270); c.lineTo(-98 - g, 200); c.quadraticCurveTo(-86 - g, 156, -28, 148); c.fill();
  blob(c, 0, 86, 37 + g, 47 + g);
  hair(c, g);
};
const blob = (c, x, y, rx, ry) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fill(); };
const line = (c, width, ...points) => { c.lineWidth = width; c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
const PEOPLE = [
  body((c, g) => { // messy short hair, ears
    blob(c, 0, 74, 40 + g, 42 + g); blob(c, -39, 92, 8 + g, 12 + g); blob(c, 39, 92, 8 + g, 12 + g);
    for (const [x, y] of [[-32, 46], [-17, 34], [2, 30], [20, 35], [33, 48]]) { c.beginPath(); c.moveTo(x - 13, y + 18); c.lineTo(x + 5, y - 9 - g); c.lineTo(x + 13, y + 18); c.fill(); }
  }),
  body((c, g) => { // long hair
    c.beginPath(); c.moveTo(-46 - g, 80); c.quadraticCurveTo(-46, 30, 0, 30); c.quadraticCurveTo(46, 30, 46 + g, 80); c.quadraticCurveTo(50 + g, 140, 62 + g, 178); c.lineTo(34, 190); c.lineTo(-30, 186); c.lineTo(-64 - g, 174); c.quadraticCurveTo(-48 - g, 140, -46 - g, 80); c.fill();
  }),
  body((c, g) => { blob(c, 0, 72, 41 + g, 40 + g); blob(c, 12, 30, 17 + g, 15 + g); blob(c, 39, 92, 7 + g, 11 + g); }), // bun
  body((c, g) => { blob(c, 0, 66, 43 + g, 36 + g); c.fillRect(-62, 66, 62, 9 + g); }), // cap
];
const forearm = (c, g) => { // sleeve, forearm, wrist
  c.beginPath(); c.moveTo(-15 - g, 100); c.lineTo(15 + g, 100); c.lineTo(24 + g, 190); c.lineTo(38 + g, 196); c.lineTo(44 + g, 270); c.lineTo(-30 - g, 270); c.lineTo(-26 - g, 196); c.lineTo(-18 - g, 190); c.fill();
};
const ARMS = [
  (c, g) => { forearm(c, g); line(c, 44 + g * 2, [-5, 82], [7, 82]); line(c, 30 + g * 2, [-8, 66], [10, 66]); }, // fist
  (c, g) => { forearm(c, g); line(c, 40 + g * 2, [-4, 88], [6, 88]); line(c, 14 + g, [-16, 84], [-21, 34]); line(c, 14 + g, [18, 84], [25, 40]); }, // horns
  (c, g) => { // open hand
    forearm(c, g); line(c, 40 + g * 2, [-4, 90], [6, 90]); line(c, 13 + g, [-16, 96], [-38, 72]);
    for (const [a, b, y] of [[-15, -23, 44], [-5, -8, 33], [7, 9, 32], [18, 24, 43]]) line(c, 13 + g, [a, 84], [b, y]);
  },
  (c, g) => { forearm(c, g); line(c, 42 + g * 2, [-3, 90], [6, 88]); line(c, 15 + g, [-10, 84], [-8, 32]); }, // one finger up
  (c, g) => { // thumb down, on a bent wrist
    forearm(c, g); line(c, 34 + g * 2, [0, 110], [-4, 84]); line(c, 40 + g * 2, [-8, 76], [-34, 78]); line(c, 17 + g, [-34, 84], [-40, 132]);
  },
];

// Alpha = the shape, green = its upper edge, which catches the stage light.
function paint(drawings) {
  const make = (w) => Object.assign(document.createElement('canvas'), { width: w, height: CELL }).getContext('2d');
  const sheet = make(CELL * CELLS), cell = make(CELL);
  drawings.forEach((draw, i) => {
    const stamp = (color, down, grow) => {
      cell.globalCompositeOperation = 'source-over'; cell.clearRect(0, 0, CELL, CELL);
      cell.save(); cell.translate(CELL / 2, down); cell.lineCap = cell.lineJoin = 'round'; draw(cell, grow); cell.restore();
      cell.globalCompositeOperation = 'source-in'; cell.fillStyle = color; cell.fillRect(0, 0, CELL, CELL);
      sheet.drawImage(cell.canvas, i * CELL, 0);
    };
    sheet.save(); sheet.beginPath(); sheet.rect(i * CELL, 0, CELL, CELL); sheet.clip();
    stamp('#ff0', 0, 0);
    sheet.globalCompositeOperation = 'source-atop'; sheet.filter = 'blur(3px)';
    stamp('#f00', 6, -0.5); // the same shape a little lower hides all but the top edge
    sheet.restore();
  });
  const t = new THREE.CanvasTexture(sheet.canvas);
  t.anisotropy = 4;
  return t;
}

const VERT = /* glsl */`
  attribute vec4 spot;   // x, y, z, size
  attribute vec4 person; // cell, phase, how keen (0-1), shade
  uniform float beat, energy, red, arm, cheer, front;
  varying vec2 vUv; varying float vShade, vX;
  void main() {
    float booing = arm * step(person.z, 0.3) * step(0.5, red); // the least keen show a thumb down
    vUv = vec2((uv.x * 0.98 + 0.01 + mix(person.x, DOWN, booing)) / ${CELLS}.0, max(0.02, position.y + 0.5)); vShade = person.w;
    float close = step(5.6, spot.z) * arm;
    float jump = abs(sin(3.14159 * (beat + person.y * 0.16)));
    float lean = sin(1.5708 * beat + person.y * 6.28) * 0.05 * energy + red * (person.y - 0.5) * 0.28 + arm * sin(3.14159 * beat + person.y * 6.28) * 0.12;
    // the keener people put their arms up first, nobody does when the song is going badly
    float up = mix(1.0, max(smoothstep(person.z * 0.8, person.z * 0.8 + 0.14, energy + cheer * 0.6 - red), booing * 0.8), arm);
    if (close > 0.5) up = front * (1.0 - red * 0.75);
    vec3 p = position * spot.w;
    p.x *= (person.y < 0.5 ? 1.0 : -1.0) * (0.92 + 0.16 * person.z); // some mirrored, some slimmer
    p.xy = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * p.xy;
    p += spot.xyz;
    p.y += jump * (0.02 + 0.1 * energy + 0.07 * cheer) * (0.6 + 0.6 * person.z) * (1.0 - red * 0.9) - red * 0.13 - (1.0 - up) * mix(0.6, 1.6, close);
    vX = p.x;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const FRAG = /* glsl */`
  uniform sampler2D map; uniform vec3 colorA, colorB; uniform float energy, kick, boost, red;
  varying vec2 vUv; varying float vShade, vX;
  void main() {
    vec4 t = texture2D(map, vUv);
    if (t.a < 0.4) discard;
    vec3 light = mix(colorA, colorB, smoothstep(-2.2, 2.2, vX));
    float edge = t.g * 0.8 * (0.3 + 0.45 * energy + 0.35 * kick * energy + 0.5 * boost) * (1.0 - red * 0.5);
    gl_FragColor = vec4(vec3(0.0025, 0.0025, 0.005) + light * (edge + 0.006 + 0.01 * boost) * vShade, 1.0);
    #include <colorspace_fragment>
  }`;

export function createCrowd(scene) {
  const shared = { colorA: { value: new THREE.Color() }, colorB: { value: new THREE.Color() } };
  const numbers = ['beat', 'energy', 'kick', 'boost', 'red', 'cheer', 'front'], r = Math.random;
  for (const key of numbers) shared[key] = { value: 0 };

  const people = ROWS.flatMap((row) => Array.from({ length: row.count }, (_, i) => ({
    x: ((i + 0.5) / row.count * 2 - 1) * row.half + (r() - 0.5) * 0.12, y: row.y + (r() - 0.5) * 0.12, z: row.z + (r() - 0.5) * 0.3,
    size: 0.55 + r() * 0.09, cell: Math.floor(r() * PEOPLE.length), phase: r(), keen: r(), shade: row.shade,
  }))).sort((a, b) => a.z - b.z);
  const arms = people.filter(() => r() < 0.75).map((p) => ({
    ...p, x: p.x + (p.phase < 0.5 ? -1 : 1) * 0.17, y: p.y + 0.21, z: p.z - 0.03, size: 0.62, cell: r() < 0.45 ? 1 : Math.floor(r() * DOWN), keen: r(), // devil horns win
  }));
  for (const [x, y, z, size, cell] of FRONT) arms.push({ x, y, z, size, cell, phase: r(), keen: 0.6, shade: 0.55 });

  for (const [list, drawings, arm] of [[people, PEOPLE, 0], [arms, ARMS, 1]]) {
    const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1.6, 1, 8).translate(0, -0.3, 0)); // a tail under the drawing, for windows that show more below
    geometry.instanceCount = list.length;
    geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [p.x, p.y, p.z, p.size])), 4));
    geometry.setAttribute('person', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [p.cell, p.phase, p.keen, p.shade])), 4));
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { ...shared, map: { value: paint(drawings) }, arm: { value: arm } }, vertexShader: VERT.replace('DOWN', `${DOWN}.0`), fragmentShader: FRAG, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  return {
    // inCrowd: the camera stands among them
    update(mood, inCrowd) {
      for (const key of numbers) shared[key].value = key === 'front' ? Number(inCrowd) : mood[key];
      shared.colorA.value.copy(mood.a); shared.colorB.value.copy(mood.b);
    },
  };
}
