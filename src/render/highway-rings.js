// The four hit rings: press down with the fret, flash white on a hit, shake red on a miss.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addMesh, createMaterial, instanced, laneAttribute } from './highway-shared.js';

export function createRings(scene, uniforms) {
  // aPart: 0 steel collar, 1 coloured ring, 2 the button inside
  addMesh(scene, instanced(ringGeometry(), 4, { aLane: laneAttribute() }), createMaterial(uniforms, /* glsl */ `
    attribute float aLane, aPart;
    varying vec3 vP, vN; varying vec2 vL; varying float vPart; flat varying int vI;
    void main() {
      int i = int(aLane + 0.5);
      vec3 p = position;
      p.y += aPart > 1.5 ? mix(0.05, -0.05, uHeld[i]) : uStrum[i] * 0.05;
      p.x += sin(uTime * 95.0) * 0.07 * uMiss[i] * uMiss[i];
      vP = p + vec3(aLane - 1.5, 0.0, 0.0);
      vN = normal; vL = position.xz; vPart = aPart; vI = i;
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }
  `, /* glsl */ `
    varying vec3 vP, vN; varying vec2 vL; varying float vPart; flat varying int vI;
    // the open box from the board, cut into the button
    float emblem(vec2 p) {
      vec2 q = abs(p);
      float hex = max(q.x * 0.866 + q.y * 0.5, q.y);
      float arms = min(p.y > 0.0 ? q.x : 9.0, abs(p.y + q.x * 0.577) * 0.866);
      return min(abs(hex - 0.2), hex < 0.2 ? arms : 9.0);
    }
    void main() {
      vec3 lane = uLane[vI], n = normalize(vN), v = normalize(cameraPosition - vP);
      float held = uHeld[vI], hit = uHit[vI], miss = uMiss[vI], burn = uBurn[vI], r = length(vL);
      float steel = step(vPart, 0.5), button = step(1.5, vPart), ring = 1.0 - steel - button;
      float up = reflect(-v, n).y;
      vec3 metal = mix(vec3(0.07, 0.07, 0.09), vec3(0.74, 0.73, 0.78), smoothstep(0.05, 0.55, up) * smoothstep(1.0, 0.65, up));
      vec3 c = steel * metal + ring * gloss(lane * (0.8 + 0.3 * held), n, v);
      c += ring * lane * (0.22 + 0.22 * uPulse) * uPower;
      vec3 face = gloss(mix(vec3(0.035, 0.035, 0.045) + lane * 0.07, lane * 0.85, held), n, v) * mix(0.62, 1.0, held);
      float aa = fwidth(r) * 1.2, cut = 1.0 - smoothstep(0.012, 0.014 + aa, emblem(vL));
      face = mix(face, mix(lane * 0.55, vec3(1.0), held), cut * (0.55 + 0.35 * held));
      face += (1.0 - smoothstep(0.0, 0.3, r)) * (held * 0.3 + burn * 0.7);
      c += button * face;
      c = mix(c, ICE * (0.4 + 0.6 * metal), uBoost * 0.55 * steel);
      c = mix(c, vec3(1.0), max(hit * 0.9, burn * 0.45 * ring));
      c = mix(c, vec3(1.0, 0.05, 0.04) * (0.5 + 0.75 * (1.0 - button)), miss);
      gl_FragColor = vec4(c, 1.0);
    }
  `), 5);

  // Light lying on the road round each ring: a shock wave on a hit, a red glow on a miss
  addMesh(scene, instanced(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2), 4, { aLane: laneAttribute() }), createMaterial(uniforms, /* glsl */ `
    attribute float aLane;
    varying vec2 vP; flat varying int vI;
    void main() {
      vP = position.xz; vI = int(aLane + 0.5);
      float on = step(0.003, uHit[vI] + uMiss[vI] + uHeld[vI] + uBurn[vI]); // dark: draw nothing
      gl_Position = projectionMatrix * viewMatrix * vec4(position * on + vec3(aLane - 1.5, 0.16, 0.0), 1.0);
    }
  `, /* glsl */ `
    varying vec2 vP; flat varying int vI;
    void main() {
      float r = length(vP), hit = uHit[vI], miss = uMiss[vI];
      float inside = smoothstep(1.5, 0.9, r);
      vec3 hot = mix(mix(uLane[vI], vec3(1.0), 0.45), ICE, uBoost * 0.6);
      float wave = exp(-sq((r - 0.45 - 0.85 * (1.0 - hit)) * 9.0)) * hit;
      vec3 c = hot * (wave * 0.9 + exp(-r * 3.2) * hit * hit * 1.5);
      c += vec3(1.0, 0.05, 0.04) * exp(-sq((r - 0.42) * 4.2)) * miss * 1.4;
      c += uLane[vI] * exp(-sq((r - 0.42) * 6.0)) * uHeld[vI] * 0.35 * (1.0 - miss);
      c += hot * exp(-r * 2.6) * uBurn[vI] * (0.55 + 0.12 * sin(uTime * 41.0));
      gl_FragColor = vec4(c * inside, 0.0);
    }
  `, { depthWrite: false, depthTest: false }), 7);
}

function ringGeometry() {
  const lathe = (points) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 48);
  const parts = [
    lathe([[0.485, 0], [0.48, 0.07], [0.462, 0.1], [0.44, 0.105]]),
    lathe([[0.442, 0.09], [0.438, 0.125], [0.42, 0.15], [0.39, 0.152], [0.362, 0.125], [0.352, 0]]),
    lathe([[0.34, 0], [0.34, 0.05], [0.322, 0.075], [0.27, 0.074], [0.12, 0.062], [0, 0.06]]),
  ];
  parts.forEach((g, k) => g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)));
  return mergeGeometries(parts);
}
