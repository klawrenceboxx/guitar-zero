// Boost: lightning crawling along both rails. The bolts are redrawn from new random numbers BOLT_RATE times a
// second in the vertex shader, so nothing is uploaded, and nothing is drawn at all without boost.
import * as THREE from 'three';
import { addMesh, createMaterial, instanced } from './highway-shared.js';

const BOLTS = 8; // half per rail
const STEPS = 56;

export function createLightning(scene, uniforms) {
  const id = new THREE.InstancedBufferAttribute(Float32Array.from({ length: BOLTS }, (_, i) => i), 1);
  const strip = new THREE.PlaneGeometry(1, 2, STEPS, 1); // x = along the bolt, y = which edge
  const mesh = addMesh(scene, instanced(strip, BOLTS, { aBolt: id }), createMaterial(uniforms, /* glsl */ `
    const float BOLT_RATE = 16.0, STEPS = ${STEPS.toFixed(1)};
    attribute float aBolt;
    varying float vY, vLight;
    float now, span, from;
    vec3 point(float k) {
      float i = floor(k * STEPS + 0.5), seed = aBolt * 31.7 + now * 7.13;
      float ends = smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.92, k); // it starts and ends on the tube
      float slow = floor(i / 4.0) + seed;
      float bend = mix(hash(slow), hash(slow + 1.0), fract(i / 4.0)) - 0.5;
      float jag = hash(i * 3.1 + seed + 50.0) - 0.5, lift = hash(i * 1.7 + seed + 90.0);
      float rough = 0.02 + 0.0125 * span; // steps of a short arc are closer together, so it needs smaller ones
      float reach = (mod(aBolt, 4.0) < 1.5 ? 0.34 : 0.62) * ends, side = mod(aBolt, 2.0) < 0.5 ? -1.0 : 1.0;
      return vec3(side * 2.14 + (bend * 0.62 + jag * rough) * reach, 0.2 + (abs(bend) * 0.9 + lift * rough) * reach, from - k * span);
    }
    vec3 seen(float k) { return (viewMatrix * vec4(point(clamp(k, 0.0, 1.0)), 1.0)).xyz; }
    void main() {
      now = mod(floor(uTime * BOLT_RATE + aBolt * 0.37), 997.0);
      float pick = hash(aBolt * 5.0 + now * 3.0);
      bool whole = mod(aBolt, 4.0) < 1.5; // one long bolt per rail, the others are short arcs jumping about
      span = whole ? 19.5 : 2.0 + 3.0 * pick;
      from = whole ? 3.0 : 2.5 - 14.0 * hash(aBolt * 9.0 + now * 1.7);
      float k = position.x + 0.5;
      vec3 a = seen(k), b = seen(k + 1.0 / STEPS), c = seen(k - 1.0 / STEPS);
      vec2 dir = normalize(b.xy / -b.z - c.xy / -c.z + 1e-5);
      a.xy += vec2(-dir.y, dir.x) * position.y * (0.085 - 0.004 * a.z);
      vY = position.y;
      vLight = uBoost * (whole ? 0.75 + 0.35 * pick : step(0.35, pick)) * fade(from - k * span);
      gl_Position = projectionMatrix * vec4(a, 1.0);
    }
  `, /* glsl */ `
    varying float vY, vLight;
    void main() {
      float core = exp(-sq(vY * 9.0)), glow = exp(-abs(vY) * 4.2) * (1.0 - vY * vY);
      gl_FragColor = vec4((vec3(0.85, 0.95, 1.0) * core + vec3(0.12, 0.42, 1.0) * glow * 0.8) * vLight, 0.0);
    }
  `, { depthWrite: false, depthTest: false, side: THREE.DoubleSide }), 10);

  return { update() { mesh.visible = uniforms.uBoost.value > 0.02; } };
}
