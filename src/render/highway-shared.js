// What every highway part shares: uniforms, a few GLSL helpers and the material setup.
// Shaders work in plain sRGB values and output premultiplied alpha: alpha 0 with a colour = pure glow.
import * as THREE from 'three';
import { LANES } from '../net.js';
import { LENGTH, RING_Y } from './highway-camera.js';

const rgb = (hex) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
const perLane = () => ({ value: new Float32Array(4) });

// rail: the player's colour, for the light along both sides
export const createUniforms = (rail) => ({
  uRail: { value: rgb(rail) },
  uLane: { value: LANES.map((l) => rgb(l.color)) },
  uTime: { value: 0 }, // seconds, for shimmer and sparks only. Notes and lines never use it.
  uPulse: { value: 0 }, // 1 on the beat, falling to 0
  uPower: { value: 0 }, // 0.45 in the menus, 1 while playing
  uBoost: { value: 0 },
  uHeld: perLane(), // 0-1 per lane, the rest are 1 at the moment it happens and fall to 0
  uHit: perLane(),
  uMiss: perLane(),
  uStrum: perLane(),
  uBurn: perLane(), // 0-1, a held sustain is burning in this lane's ring
  uStray: { value: 0 },
  uSurge: { value: 1 }, // 0-1 while the shock wave of a starting boost runs up the road
  uScroll: { value: 0 }, // how far the board has moved, within one tile of its artwork
  uBoard: { value: null },
});

const COMMON = /* glsl */ `
  uniform vec3 uLane[4], uRail;
  uniform float uTime, uPulse, uPower, uBoost, uStray, uSurge, uScroll;
  uniform float uHeld[4], uHit[4], uMiss[4], uStrum[4], uBurn[4];
  const float LENGTH = ${LENGTH.toFixed(1)}, RING_Y = ${RING_Y.toFixed(3)};
  const vec3 ICE = vec3(0.72, 0.90, 1.0);
  float sq(float x) { return x * x; }
  float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
  // The road and everything on it dissolves into the horizon
  float fade(float z) { return smoothstep(-LENGTH, -LENGTH * 0.72, z); }
`;
// Lit by a fake studio: one soft key, one strip light and an edge light. No real lights needed.
const GLOSS = /* glsl */ `
  vec3 gloss(vec3 base, vec3 n, vec3 v) {
    vec3 r = reflect(-v, n);
    float key = max(dot(n, normalize(vec3(-0.35, 0.85, 0.4))), 0.0);
    float strip = smoothstep(0.26, 0.16, abs(r.x + 0.18)) * smoothstep(0.35, 0.6, r.y) * smoothstep(0.98, 0.86, r.y);
    float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    return base * (0.28 + 0.85 * key) + vec3(1.0) * (strip * 0.5 + edge * 0.22);
  }
`;

export const createMaterial = (uniforms, vertex, fragment, options) => new THREE.ShaderMaterial({
  uniforms,
  vertexShader: COMMON + vertex,
  fragmentShader: COMMON + GLOSS + fragment,
  transparent: true,
  premultipliedAlpha: true,
  ...options,
});

// `count` copies of a geometry, told apart by per-copy attributes: { name: itemSize or a ready attribute }.
export function instanced(geometry, count, attributes) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = geometry.index;
  for (const name in geometry.attributes) g.setAttribute(name, geometry.attributes[name]);
  for (const name in attributes) {
    const a = attributes[name];
    g.setAttribute(name, a.isBufferAttribute ? a : new THREE.InstancedBufferAttribute(new Float32Array(count * a), a).setUsage(THREE.DynamicDrawUsage));
  }
  g.instanceCount = count;
  return g;
}

export const laneAttribute = () => new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3]), 1);

export function addMesh(scene, geometry, material, order) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; // positions live in the shaders
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = order;
  scene.add(mesh);
  return mesh;
}
