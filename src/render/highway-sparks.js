// Spark bursts. A fixed pool flown by the GPU: the CPU only writes each spark once, when it is born.
import * as THREE from 'three';
import { addMesh, createMaterial, instanced } from './highway-shared.js';

const POOL = 480;
const COUNT = { perfect: 34, good: 18 };
const BURN_RATE = 55; // sparks per second from a held sustain

export function createSparks(scene, uniforms) {
  const g = instanced(new THREE.PlaneGeometry(1, 1), POOL, { aBirth: 4, aVelocity: 4 });
  const birth = g.getAttribute('aBirth'); // lane, born (s), life (s), width
  const velocity = g.getAttribute('aVelocity'); // x, y, z, whiteness
  for (let i = 0; i < POOL; i++) birth.array[i * 4 + 1] = -100;

  addMesh(scene, g, createMaterial(uniforms, /* glsl */ `
    attribute vec4 aBirth, aVelocity;
    varying vec2 vP; varying vec3 vC;
    void main() {
      float age = uTime - aBirth.y, k = clamp(age / aBirth.z, 0.0, 1.0);
      float alive = step(0.0, age) * step(age, aBirth.z);
      vec3 v = aVelocity.xyz, g = vec3(0.0, -11.0, 0.0);
      vec3 p = vec3(aBirth.x - 1.5, 0.2, 0.0) + v * age + 0.5 * g * age * age;
      vec4 a = viewMatrix * vec4(p, 1.0);
      vec2 dir = (viewMatrix * vec4(v + g * age, 0.0)).xy;
      float speed = length(dir);
      dir = speed > 0.001 ? dir / speed : vec2(0.0, 1.0);
      float width = aBirth.w * (1.0 - 0.6 * k) * alive;
      a.xy += dir * position.y * (width + speed * 0.045 * alive) + vec2(dir.y, -dir.x) * position.x * width;
      gl_Position = projectionMatrix * a;
      vP = position.xy * 2.0;
      vec3 lane = mix(uLane[int(aBirth.x + 0.5)], ICE, uBoost * 0.65);
      vC = mix(lane * 1.2, vec3(1.0), clamp(aVelocity.w + 0.5 - k * 1.2, 0.0, 1.0)) * (1.0 - k * k);
    }
  `, /* glsl */ `
    varying vec2 vP; varying vec3 vC;
    void main() { gl_FragColor = vec4(vC * sq(max(1.0 - dot(vP, vP), 0.0)) * 1.5, 0.0); }
  `, { depthWrite: false, depthTest: false }), 9);

  let next = 0;
  const rand = (a, b) => a + Math.random() * (b - a);

  function spawn(lane, time, power) {
    const o = next * 4, angle = rand(0, Math.PI * 2), out = rand(0.6, 3.2) * power;
    birth.array[o] = lane;
    birth.array[o + 1] = time;
    birth.array[o + 2] = rand(0.28, 0.6);
    birth.array[o + 3] = rand(0.05, 0.11);
    velocity.array[o] = Math.cos(angle) * out;
    velocity.array[o + 1] = rand(2, 6.2) * power;
    velocity.array[o + 2] = Math.sin(angle) * out;
    velocity.array[o + 3] = Math.random() * 0.7;
    next = (next + 1) % POOL;
  }
  const upload = () => { birth.needsUpdate = velocity.needsUpdate = true; };
  const owed = new Float32Array(4); // part of the next spark each burning lane has earned

  return {
    burst(lane, result, time) {
      for (let k = 0; k < COUNT[result]; k++) spawn(lane, time, 1);
      upload();
    },
    // A steady spray while a sustain burns. Call every frame.
    burn(lanes, time, dt) {
      let any = false;
      for (let i = 0; i < 4; i++) {
        owed[i] = lanes[i] ? owed[i] + dt * BURN_RATE : 0;
        for (; owed[i] >= 1; owed[i]--) { spawn(i, time, 0.72); any = true; }
      }
      if (any) upload();
    },
    clear() {
      for (let i = 0; i < POOL; i++) birth.array[i * 4 + 1] = -100;
      birth.needsUpdate = true;
    },
  };
}
