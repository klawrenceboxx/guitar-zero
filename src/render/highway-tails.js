// Sustain tails: a ribbon from the note's head to the moment it may be let go, placed from song time only.
// Pending = lane colour, live = burning into the ring and eaten up at the hit line, broken or missed = grey.
import * as THREE from 'three';
import { LEAD, LENGTH, SPEED } from './highway-camera.js';
import { addMesh, createMaterial, instanced } from './highway-shared.js';

const POOL = 48;
const NEAR = 4; // units past the hit line where a dead tail has left the screen
const LIVE = 1, DEAD = 2;

export function createTails(scene, uniforms) {
  const g = instanced(new THREE.PlaneGeometry(2, 1, 8, 72).rotateX(-Math.PI / 2).translate(0, 0, -0.5), POOL, { aTail: 4, aLook: 2 });
  const aTail = g.getAttribute('aTail'); // lane, near z, far z (both cut to the road), true end z
  const aLook = g.getAttribute('aLook'); // 0 pending, 1 live, 2 dead; boost note

  addMesh(scene, g, createMaterial(uniforms, /* glsl */ `
    attribute vec4 aTail; attribute vec2 aLook;
    varying vec3 vP, vLane; varying vec2 vX, vLook; varying float vEnd, vWide;
    void main() {
      float live = step(0.5, aLook.x) * step(aLook.x, 1.5);
      float z = mix(aTail.y, aTail.z, -position.z);
      vWide = 0.125 + live * 0.035;
      float calm = smoothstep(0.0, 1.5, -z); // the end in the ring stays put
      float wave = live * calm * (0.035 * sin(z * 2.3 + uTime * 17.0) + 0.02 * sin(z * 5.1 + uTime * 29.0));
      vP = vec3(aTail.x - 1.5 + position.x * vWide + wave, 0.03 + 0.075 * (1.0 - position.x * position.x), z);
      vX = vec2(position.x, position.x * vWide);
      vEnd = z - aTail.w; vLane = uLane[int(aTail.x + 0.5)]; vLook = aLook;
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }
  `, /* glsl */ `
    varying vec3 vP, vLane; varying vec2 vX, vLook; varying float vEnd, vWide;
    void main() {
      float live = step(0.5, vLook.x) * step(vLook.x, 1.5), dead = step(1.5, vLook.x), ice = max(uBoost, vLook.y * 0.85) * (1.0 - dead);
      float x = abs(vX.x), aa = fwidth(vX.x);
      float tip = vWide - length(vec2(vX.y, max(vWide - vEnd, 0.0))); // rounded far end
      float a = smoothstep(-0.01, 0.01, tip) * smoothstep(1.0, 1.0 - aa * 1.5, x) * fade(vP.z);
      vec3 base = mix(vLane, vec3(0.42, 0.74, 1.0), ice);
      float tube = 1.0 - x * x, core = exp(-sq(vX.x * 3.2)), glint = exp(-sq((vX.x + 0.42) * 7.0));
      vec3 c = base * (0.22 + 0.72 * tube) + mix(base, vec3(1.0), 0.6) * core * 0.28 + vec3(1.0) * glint * 0.25;
      c *= mix(1.0, 0.45, smoothstep(0.72, 0.86, x)); // dark edge, reads on any board
      // live: energy racing into the ring
      float run = 0.5 + 0.5 * sin(vP.z * 5.0 - uTime * 30.0), hot = exp(min(vP.z, 0.0) * 0.55);
      vec3 fire = base * (0.75 + 0.5 * run) + vec3(1.0) * core * (0.65 + 0.35 * run) + mix(base, vec3(1.0), 0.6) * hot * 0.5;
      c = mix(c, fire, live);
      c = mix(c, vec3(0.27, 0.27, 0.30) * (0.4 + 0.7 * tube), dead);
      a *= 1.0 - 0.3 * dead;
      gl_FragColor = vec4(c * a, a);
    }
  `, { depthWrite: false, side: THREE.DoubleSide }), 4);

  let game = null, head = 0, lastT = 0;
  const live = new Uint8Array(4); // lanes with a burning tail

  return {
    live,
    update(f) {
      let n = 0;
      live.fill(0);
      if (f.playing && f.game) {
        const { notes } = f.game, { t } = f;
        if (f.game !== game || t < lastT - 0.1) { game = f.game; head = 0; } // new run
        lastT = t;
        // A long tail outlives the notes after it, so only skip what has scrolled off completely.
        while (head < notes.length && notes[head].time + (notes[head].length ?? 0) < t - NEAR / SPEED) head++;
        for (let i = head; i < notes.length && n < POOL; i++) {
          const note = notes[i];
          if (note.time > t + LEAD) break;
          if (!note.length) continue;
          const hit = note.state === 'perfect' || note.state === 'good', burning = hit && note.tail === 'live';
          if (hit && !burning && note.tail !== 'broken') continue; // held to the end
          const from = burning ? t : hit ? note.tailEnd ?? note.time : note.time; // song time of the near end
          const end = (t - note.time - note.length) * SPEED;
          const near = Math.min((t - from) * SPEED, NEAR), far = Math.max(end, -LENGTH);
          if (far >= near) continue;
          if (burning) live[note.lane] = 1;
          const o = n * 4;
          aTail.array[o] = note.lane; aTail.array[o + 1] = near; aTail.array[o + 2] = far; aTail.array[o + 3] = end;
          aLook.array[n * 2] = burning ? LIVE : hit || note.state === 'miss' ? DEAD : 0;
          aLook.array[n * 2 + 1] = note.boost ? 1 : 0;
          n++;
        }
        aTail.needsUpdate = aLook.needsUpdate = n > 0;
      }
      g.instanceCount = n;
    },
  };
}
