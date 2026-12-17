// The road itself: the engraved wooden board, strings, fret wires on the beat, and the glowing rails.
import * as THREE from 'three';
import { TILE, createBoardTexture } from './highway-board.js';
import { LEAD, LENGTH, SPEED } from './highway-camera.js';
import { addMesh, createMaterial, instanced } from './highway-shared.js';

const NEAR = 4; // the road runs this far past the hit line, off the bottom of the screen
const TAIL = 0.45; // seconds a fret wire stays after crossing the hit line
const WIRES = 40;

let board = null; // the artwork, shared by both roads

const RAIL = /* glsl */ `
  vec3 railColour() { return mix(uRail, vec3(0.30, 0.66, 1.0), uBoost); }
`;

export function createRoad(scene, uniforms, gl) {
  board ??= createBoardTexture(gl);
  uniforms.uBoard.value = board;

  // The board, and the light the rails spill outside it
  const plane = new THREE.PlaneGeometry(7, LENGTH + NEAR).rotateX(-Math.PI / 2).translate(0, 0, (NEAR - LENGTH) / 2);
  addMesh(scene, plane, createMaterial(uniforms, /* glsl */ `
    varying vec2 vP;
    void main() { vP = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }
  `, RAIL + /* glsl */ `
    uniform sampler2D uBoard;
    varying vec2 vP;
    void main() {
      float x = vP.x, z = vP.y, aa = fwidth(x);
      vec3 rail = railColour();
      vec4 board = texture2D(uBoard, vec2(x * 0.25 + 0.5, (z - uScroll) / ${TILE.toFixed(1)})); // before the branch: it needs derivatives
      float out_ = max(abs(x) - 2.0, 0.0);
      if (abs(x) > 2.0) {
        vec3 spill = rail * exp(-out_ * 4.5) * smoothstep(1.4, 0.4, out_) * (0.2 + 0.14 * uPulse + 0.45 * uBoost);
        gl_FragColor = vec4(spill * fade(z) * uPower, 0.0);
        return;
      }

      int i = int(clamp(floor(x + 2.0), 0.0, 3.0));
      vec3 lane = uLane[i];
      float u = fract(x + 2.0) - 0.5; // across the lane
      float near = smoothstep(-LENGTH, 1.0, z);
      float wash = 1.0 - 2.4 * u * u;

      // wood, then the engraving: its sides catch a light standing at the far end
      vec3 n = normalize(vec3((board.b - 0.5) * 2.2, 1.0, (board.a - 0.5) * 2.2));
      vec3 v = normalize(cameraPosition - vec3(x, 0.0, z));
      float shine = pow(max(dot(reflect(-v, n), normalize(vec3(0.25, 0.5, -0.85))), 0.0), 14.0);
      float side = dot(n, normalize(vec3(-0.5, 0.45, -0.75)));
      vec3 c = mix(vec3(0.022, 0.011, 0.009), vec3(0.290, 0.150, 0.088), board.r) * (0.75 + 0.45 * side);
      vec3 brass = mix(vec3(0.50, 0.34, 0.14), vec3(0.30, 0.62, 0.95), uBoost);
      c = mix(c, brass * (0.34 + 0.5 * side), board.g * 0.72);
      c += mix(vec3(0.85, 0.66, 0.42), ICE, uBoost) * shine * (0.05 + 0.34 * board.g + 0.5 * length(n.xz));
      c += brass * board.g * (0.10 * uPulse * uPower + uBoost * (0.35 + 0.35 * uPulse));
      c *= 0.62 + 0.38 * near;

      // lane light
      c += lane * wash * (0.02 + 0.05 * near) * uPower * (1.0 - 0.6 * uBoost);
      c += vec3(0.05, 0.16, 0.36) * uBoost * (0.35 + 0.25 * wash);
      float held = uHeld[i] * exp(min(z, 0.0) * 0.16) * smoothstep(1.6, 0.1, z) * (1.0 - uMiss[i]);
      c += lane * held * (0.22 + 0.3 * wash);
      c += mix(lane, vec3(1.0), 0.4) * uHit[i] * exp(-abs(z) * 0.55) * 0.55 * wash;
      c += lane * uBurn[i] * exp(-abs(z) * 0.8) * 0.4 * wash;
      c = mix(c, vec3(0.5, 0.02, 0.03), uMiss[i] * 0.55 * exp(-abs(z) * 0.5));

      // strings and lane dividers
      float w = 0.013 + aa;
      c *= 1.0 - 0.45 * smoothstep(0.07, 0.01, abs(u - 0.03)); // the string's shadow
      c = mix(c, vec3(0.72, 0.70, 0.66), smoothstep(w, w * 0.3, abs(u)) * (0.34 + 0.5 * uStrum[i]));
      c = mix(c, mix(vec3(0.42, 0.33, 0.2), ICE, uBoost), smoothstep(w * 1.3, w * 0.4, 0.5 - abs(u)) * 0.55);
      float edge = 2.0 - abs(x);
      c *= 0.45 + 0.55 * smoothstep(0.0, 0.16, edge); // the board tucks under the rail
      c += rail * exp(-edge * 4.2) * (0.2 + 0.16 * uPulse + 0.45 * uBoost) * uPower;
      // energy running down the road while boosting, and the wave that starts it
      c += ICE * uBoost * 0.2 * pow(0.5 + 0.5 * sin(z * 1.3 - uTime * 14.0), 6.0) * smoothstep(1.2, 2.0, abs(x));
      float front = z + uSurge * (LENGTH + 2.0);
      c += ICE * (exp(-sq(front * 1.4)) + 0.35 * exp(-max(front, 0.0) * 0.6) * step(0.0, front)) * (1.0 - uSurge);

      // the hit line, and the strum running through it
      float line = exp(-abs(z) * 9.0);
      c += vec3(0.8, 0.72, 0.6) * line * 0.24;
      c += mix(vec3(1.0), lane, 0.35) * line * uStrum[i];
      c = mix(c, vec3(0.75, 0.12, 0.1), exp(-abs(z) * 5.0) * uStray * 0.7);

      float a = fade(z); // solid: anything may be behind it
      gl_FragColor = vec4(c * a, a);
    }
  `, { depthWrite: false }), 0);

  // Fret wires: x = position along the road, y = 1 on every fourth beat
  const wires = instanced(new THREE.PlaneGeometry(4, 1).rotateX(-Math.PI / 2), WIRES, { aWire: 2 });
  const aWire = wires.getAttribute('aWire');
  addMesh(scene, wires, createMaterial(uniforms, /* glsl */ `
    attribute vec2 aWire;
    varying vec3 vP; varying float vZ, vBar;
    void main() {
      vZ = aWire.x; vBar = aWire.y;
      float width = 0.3 + 0.12 * vBar - 0.02 * vZ;
      vP = position;
      gl_Position = projectionMatrix * viewMatrix * vec4(position.x, 0.01, vZ + position.z * width, 1.0);
    }
  `, /* glsl */ `
    varying vec3 vP; varying float vZ, vBar;
    void main() {
      float across = vP.z * 4.0; // -2 to 2: the wire is the middle half, its shadow falls towards the player
      float wire = smoothstep(1.0, 0.72, abs(across));
      float shade = 0.28 + 0.85 * exp(-sq(across + 0.3) * 3.5) + 0.25 * exp(-sq(across - 0.6) * 14.0);
      float glint = 0.75 + 0.45 * exp(-sq(vP.x + 0.7)) + 0.25 * exp(-sq((vP.x - 1.5) * 2.0));
      vec3 c = mix(vec3(0.66, 0.65, 0.66), vec3(1.0, 0.86, 0.60), vBar) * shade * glint;
      c = mix(c, ICE * shade * 1.15, uBoost * 0.7);
      float shadow = smoothstep(2.0, 0.8, across) * step(0.0, across) * 0.5;
      float k = fade(vZ) * (0.4 + 0.6 * uPower), solid = wire * (0.8 + 0.2 * vBar);
      gl_FragColor = vec4(c * solid, max(solid, shadow)) * k;
    }
  `, { depthWrite: false }), 1);

  // Rails: a machined channel with a light tube along its top
  const side = new THREE.InstancedBufferAttribute(new Float32Array([-1, 1]), 1);
  addMesh(scene, instanced(railGeometry(), 2, { aSide: side }), createMaterial(uniforms, /* glsl */ `
    attribute float aSide;
    varying vec3 vP, vN; varying float vX;
    void main() {
      vP = position + vec3(aSide * 2.14, 0.0, 0.0); vN = normal; vX = position.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }
  `, RAIL + /* glsl */ `
    varying vec3 vP, vN; varying float vX;
    void main() {
      vec3 n = normalize(vN);
      vec3 c = gloss(vec3(0.085, 0.08, 0.095), n, normalize(cameraPosition - vP)) * 0.8;
      float top = step(0.8, n.y), tube = exp(-sq(vX / 0.026)) * top, halo = exp(-sq(vX / 0.075)) * top;
      float flow = 0.8 + 0.2 * sin(vP.z * 2.6 - uTime * 18.0) * sin(vP.z * 0.9 - uTime * 7.0);
      float power = uPower * mix(0.72 + 0.28 * uPulse, 1.15 * flow, uBoost);
      vec3 rail = railColour();
      c += rail * (1.0 - top) * 0.16 * power; // light caught by the chamfers
      c += (rail * halo * 0.8 + mix(rail, vec3(1.0), 0.6) * tube * 0.8) * power;
      float a = fade(vP.z);
      gl_FragColor = vec4(c * a, a);
    }
  `), 2);

  return {
    update({ playing, t, beat, song, beats }) {
      uniforms.uScroll.value = playing ? (((t * SPEED) % TILE) + TILE) % TILE : 0;
      const tracked = playing && beats?.length > 1 ? beats : null;
      const step = 60 / (song?.bpm || 120), first = song?.firstBeat ?? 0;
      let i = tracked ? beat.index : Math.ceil((t - TAIL - first) / step);
      if (tracked) while (trackedTime(tracked, i - 1) > t - TAIL) i--; // also fills the countdown, before the first beat
      let n = 0;
      for (; n < WIRES; i++) {
        const time = tracked ? trackedTime(tracked, i) : first + i * step;
        if (time > t + LEAD) break;
        aWire.array[n * 2] = (t - time) * SPEED;
        aWire.array[n * 2 + 1] = i % 4 === 0 ? 1 : 0;
        n++;
      }
      wires.instanceCount = n;
      aWire.needsUpdate = true;
    },
  };
}

function railGeometry() {
  const profile = new THREE.Shape();
  [[-0.13, -0.12], [0.13, -0.12], [0.13, 0.11], [0.085, 0.17], [-0.085, 0.17], [-0.13, 0.11]].forEach(([x, y], i) => profile[i ? 'lineTo' : 'moveTo'](x, y));
  return new THREE.ExtrudeGeometry(profile, { depth: LENGTH + NEAR, bevelEnabled: false }).translate(0, 0, -LENGTH);
}

// Time of beat i. Outside the tracked beats it carries on at the nearest tempo.
function trackedTime(beats, i) {
  const end = beats.length - 1;
  if (i < 0) return beats[0] + i * (beats[1] - beats[0]);
  if (i > end) return beats[end] + (i - end) * (beats[end] - beats[end - 1]);
  return beats[i];
}
