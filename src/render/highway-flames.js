// Fire on the rings: a short jet on a hit, a lower steady burn while a sustain is held.
// It burns in the lane's own colour with a white-hot heart, and is light only, so it never hides a note.
import * as THREE from 'three';
import { addMesh, createMaterial, instanced, laneAttribute } from './highway-shared.js';

export function createFlames(scene, uniforms) {
  addMesh(scene, instanced(new THREE.PlaneGeometry(1.7, 1).translate(0, 0.5, 0), 4, { aLane: laneAttribute() }), createMaterial(uniforms, /* glsl */ `
    attribute float aLane;
    varying vec2 vP; varying float vBurst; flat varying int vI;
    void main() {
      vI = int(aLane + 0.5);
      float hit = uHit[vI], burn = uBurn[vI];
      vBurst = max(min(1.0, hit * 2.4), burn * 0.8);
      vP = vec2(position.x / 0.85, position.y);
      float tall = max(mix(1.6, 0.8, hit * hit) * step(0.01, hit), burn * 1.15); // shoots up as the flash fades
      gl_Position = projectionMatrix * viewMatrix * vec4(aLane - 1.5 + position.x, 0.08 + position.y * tall, 0.1, 1.0);
    }
  `, /* glsl */ `
    varying vec2 vP; varying float vBurst; flat varying int vI;
    float cell(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(cell(i), cell(i + vec2(1, 0)), f.x), mix(cell(i + vec2(0, 1)), cell(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      float y = vP.y, seed = float(vI) * 17.0, rise = mod(uTime, 60.0);
      float n = noise(vec2(vP.x * 2.6 + seed, y * 2.4 - rise * 7.0)) * 0.62 + noise(vec2(vP.x * 6.0 - seed, y * 5.0 - rise * 12.0)) * 0.38;
      float x = abs(vP.x + (n - 0.5) * 0.7 * y);
      float body = 1.0 - x / mix(0.66, 0.22, y); // narrows towards the tip
      float heat = body * 1.15 + 0.1 + (n - 0.5) * 1.5 - y * 0.75;
      float flame = smoothstep(0.0, 0.1, y) * smoothstep(0.02, 0.45, heat) * smoothstep(1.0, 0.6, y) * smoothstep(1.0, 0.8, abs(vP.x));
      vec3 lane = mix(uLane[vI], vec3(0.35, 0.7, 1.0), uBoost * 0.85);
      vec3 c = mix(lane * 1.15, mix(lane, vec3(1.0, 0.97, 0.88), 0.85), smoothstep(0.35, 0.95, heat));
      gl_FragColor = vec4(c * flame * vBurst, 0.0);
    }
  `, { depthWrite: false, depthTest: false, side: THREE.DoubleSide }), 8);
}
