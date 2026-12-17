// The room: brick back wall lit by the neon signs, the plank deck with faked reflections, light strips on the edges.
import * as THREE from 'three';
import { RISER, WALL_Z } from './stage-layout.js';
import { SIGNS } from './stage-neon.js';

function paintedTexture(w, h, draw) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const VERT = /* glsl */`varying vec3 vWorld; varying vec2 vUv;
  void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const UNIFORMS = 'uniform vec3 colorA, colorB, signs; uniform float kick, energy, boost, red, flicker; varying vec3 vWorld; varying vec2 vUv;';
const vec3 = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)})`; };
// Light of the signs at a point of the wall or floor. They turn red with everything else.
const NEON = `vec3 neon(vec3 p) {
  vec3 sum = vec3(0.0); vec2 d;
  ${SIGNS.map(({ x, y, h, color }, i) => `d = (p.xy - vec2(${x.toFixed(2)}, ${y.toFixed(2)})) * vec2(${i ? '1.0' : '0.5'}, 1.0); sum += mix(${vec3(color)}, vec3(1.0, 0.05, 0.03), red * 0.75) * signs[${i}] * exp(-dot(d, d) * ${(1.1 / h).toFixed(2)});`).join('\n  ')}
  return sum;
}`;

function backWall(shared) {
  const bricks = paintedTexture(512, 512, (c, w, h) => {
    c.fillStyle = '#2c2c30'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) {
      const l = 88 + Math.random() * 60;
      c.fillStyle = `rgb(${l},${l},${l + 4})`;
      c.fillRect(x * 64 + (y % 2) * 32 + 1.5, y * 32 + 1.5, 61, 29);
      c.fillStyle = `rgba(255,255,255,.13)`; c.fillRect(x * 64 + (y % 2) * 32 + 1.5, y * 32 + 1.5, 61, 3);
    }
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(44, 12), new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: bricks } }, vertexShader: VERT,
    fragmentShader: `${UNIFORMS} uniform sampler2D map;
      ${NEON}
      void main() {
        vec3 brick = texture2D(map, vWorld.xy * 0.5).rgb;
        // washes from the floor up the wall
        float wash = (exp(-abs(abs(vWorld.x) - 4.3) * 0.9) + 0.35 * exp(-abs(vWorld.x) * 0.6)) * exp(-max(vWorld.y, 0.0) * 0.5) * (0.3 + 0.5 * energy + 0.25 * kick) * flicker;
        vec3 light = mix(colorA, colorB, smoothstep(-1.5, 1.5, vWorld.x)) * wash * (0.3 - 0.12 * boost) + neon(vWorld) * 0.5 + vec3(0.004, 0.003, 0.009);
        gl_FragColor = vec4(brick * light, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  wall.position.set(0, 3.6, WALL_Z);
  return wall;
}

// planks: the deck material of stage-floor.glb, for its textures
function deck(shared, feet, planks) {
  const blank = new THREE.DataTexture(new Uint8Array([40, 40, 44, 255]), 1, 1); blank.needsUpdate = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: planks?.map ?? blank }, rough: { value: planks?.roughnessMap ?? blank }, feet: { value: feet } }, vertexShader: VERT,
    fragmentShader: `${UNIFORMS} uniform sampler2D map, rough; uniform vec3 feet[3];
      ${NEON}
      void main() {
        vec2 p = vWorld.xz * 0.4;
        vec3 wood = texture2D(map, p).rgb * 2.2 + 0.012;
        float gloss = 1.0 - texture2D(rough, p).g;
        vec3 wash = mix(colorA, colorB, smoothstep(-2.2, 2.2, vWorld.x));
        // light from the truss falls around the middle, the front edge stays darker
        float fall = exp(-dot(vWorld.xz * vec2(0.17, 0.3), vWorld.xz * vec2(0.17, 0.3)));
        // the signs mirrored in the varnish, smeared towards the audience
        vec3 to = normalize(vWorld - cameraPosition);
        float back = (${WALL_Z.toFixed(2)} - vWorld.z) / min(to.z, -0.05);
        vec3 hit = vWorld + vec3(to.x, -to.y, to.z) * back;
        hit.y = mix(hit.y, 2.6, 0.55);
        vec3 c = wood * wash * fall * (0.25 + 0.45 * energy + 0.25 * kick) * flicker + neon(hit) * (0.015 + 0.16 * gloss) + wash * gloss * 0.05 * energy;
        for (int i = 0; i < 3; i++) { vec2 d = (vWorld.xz - feet[i].xy) / vec2(0.55, 0.4); c *= 1.0 - feet[i].z * exp(-dot(d, d) * 1.6); } // contact shadows
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.position.y = 0.004;
  return mesh;
}

// Light strips along the front of the deck and of the drum riser, and the black skirt under the deck.
function strips(shared) {
  const line = (w, y, z) => new THREE.PlaneGeometry(w, 0.3).translate(0, y, z);
  const material = new THREE.ShaderMaterial({
    uniforms: shared, vertexShader: VERT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: `${UNIFORMS} void main() {
      float d = abs(vUv.y - 0.5) * 0.3;
      vec3 c = mix(colorA, colorB, smoothstep(-1.5, 1.5, vWorld.x)) * (smoothstep(0.011, 0.006, d) * 1.5 + exp(-d * 26.0) * 0.3 * smoothstep(0.5, 0.3, abs(vUv.y - 0.5)));
      gl_FragColor = vec4(c * (0.35 + 0.5 * energy + 0.5 * kick * energy) * flicker, 1.0);
      #include <colorspace_fragment>
    }`,
  });
  const riser = new THREE.Mesh(line(RISER.width - 0.1, RISER.y - 0.12, RISER.z + RISER.depth / 2 + 0.01), material), front = new THREE.Mesh(line(9.8, -0.18, 3.03), material);
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(26, 3).translate(0, -1.6, 2.98), new THREE.MeshBasicMaterial({ color: 0x020203 }));
  return [riser, front, skirt];
}

export function createVenue(scene, planks, signs) {
  const feet = Array.from({ length: 3 }, () => new THREE.Vector3(0, 9, 0)); // x, z, strength
  const shared = { colorA: { value: new THREE.Color() }, colorB: { value: new THREE.Color() }, signs: { value: signs } };
  const numbers = ['kick', 'energy', 'boost', 'red', 'flicker'];
  for (const key of numbers) shared[key] = { value: 0 };
  scene.add(backWall(shared), deck(shared, feet, planks), ...strips(shared));
  return {
    update(mood, members) {
      shared.colorA.value.copy(mood.a); shared.colorB.value.copy(mood.b);
      for (const key of numbers) shared[key].value = mood[key];
      for (let i = 0; i < 3; i++) {
        const m = members[i]?.hips?.matrixWorld.elements;
        if (m && m[13] < 1.15) feet[i].set(m[12], m[14], 0.75);
      }
    },
  };
}
