// Notes: cut gems in a steel base with a white cap. Notes of a boost phrase carry an ice crystal instead of
// the cap and a ringing halo; while boost runs every gem turns blue-white and keeps its lane colour in the base.
// One buffer for everything on the road right now, read by three draw calls (glow, gem, crystal).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LEAD, SPEED } from './highway-camera.js';
import { addMesh, createMaterial, instanced } from './highway-shared.js';

const POOL = 160; // most notes on screen at once
const TAIL = 0.45; // seconds a missed note keeps rolling after the hit line

const PLACE = /* glsl */ `
  const float SIZE = 1.08;
  attribute vec4 aNote; // lane, z, missed, boost
  varying float vMiss, vStar, vFade; varying vec3 vLane;
  vec3 place() {
    vLane = uLane[int(aNote.x + 0.5)]; vMiss = aNote.z; vStar = aNote.w;
    vFade = fade(aNote.y);
    return vec3(aNote.x - 1.5, RING_Y, aNote.y);
  }
`;

export function createNotes(scene, uniforms) {
  const aNote = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const parts = [];
  const add = (geometry, vertex, fragment, options, order) => {
    const g = instanced(geometry, 0, { aNote });
    parts.push(g);
    addMesh(scene, g, createMaterial(uniforms, PLACE + vertex, fragment, options), order);
  };

  // Shadow and glow on the board
  add(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), /* glsl */ `
    varying vec2 vP;
    void main() {
      vec3 p = place();
      vP = position.xz;
      gl_Position = projectionMatrix * viewMatrix * vec4(p.x + position.x * 0.95, 0.02, p.z + position.z * 0.95, 1.0);
    }
  `, /* glsl */ `
    varying float vMiss, vStar, vFade; varying vec3 vLane; varying vec2 vP;
    void main() {
      float r = length(vP), ice = max(vStar, uBoost);
      float glow = sq(max(1.0 - r, 0.0)) * (1.0 + 0.35 * uPulse);
      vec3 c = mix(vLane * 0.75, ICE * 1.3, ice) * glow;
      // a hexagon of light running outwards, so a boost note stands out from far away
      vec2 q = abs(vP);
      float hex = max(q.y * 0.866 + q.x * 0.5, q.x), run = fract(uTime * 1.3);
      c += ICE * exp(-sq((hex - 0.45 - 0.45 * run) * 18.0)) * (1.0 - run) * vStar * 1.3;
      float shadow = smoothstep(0.64, 0.36, r) * 0.7;
      gl_FragColor = vec4(c * (1.0 - vMiss), shadow) * vFade;
    }
  `, { depthWrite: false }, 3);

  // aPart: 0 steel base, 1 coloured stone, 2 cap
  add(gemGeometry(), /* glsl */ `
    attribute float aPart;
    varying vec3 vP, vN; varying float vPart, vH;
    void main() {
      vec3 p = place();
      vec3 local = position * SIZE;
      local.y = mix(local.y, min(local.y, 0.16), step(1.5, aPart) * aNote.w); // the crystal sits here instead
      vP = p + local; vN = normal; vPart = aPart; vH = position.y;
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }
  `, /* glsl */ `
    varying float vMiss, vStar, vFade; varying vec3 vLane, vP, vN; varying float vPart, vH;
    void main() {
      float ice = max(vStar, uBoost);
      vec3 n = normalize(vN), v = normalize(cameraPosition - vP), r = reflect(-v, n);
      vec3 c;
      if (vPart < 0.5) {
        // steel, reflecting a dark room with two bright bands
        float band = smoothstep(0.1, 0.5, r.y) * smoothstep(0.95, 0.6, r.y) + 0.6 * smoothstep(-0.1, -0.5, r.y);
        c = mix(vec3(0.10, 0.10, 0.13), vec3(0.88, 0.87, 0.92), band * (0.65 + 0.35 * r.x));
        c = mix(c, vLane * (0.45 + band), mix(0.22, 0.85, ice));
      } else if (vPart < 1.5) {
        // stone: each facet is one flat tone, brighter low down where the light collects
        float key = max(dot(n, normalize(vec3(-0.45, 0.6, 0.65))), 0.0);
        float spark = pow(max(dot(r, normalize(vec3(-0.25, 0.75, 0.6))), 0.0), 10.0);
        float deep = 1.0 - smoothstep(0.02, 0.2, vH);
        vec3 stone = mix(vLane, mix(vec3(0.10, 0.42, 0.95), vec3(0.52, 0.82, 1.0), key), ice * 0.92);
        c = stone * (0.30 + 0.95 * key + 0.35 * deep) + (stone * 0.5 + 0.5) * spark * 0.75;
        c += stone * 0.12 * uPulse;
      } else {
        float lit = 0.80 + 0.24 * max(dot(n, normalize(vec3(-0.35, 0.8, 0.5))), 0.0);
        c = mix(vec3(lit, lit * 0.985, lit * 0.95), vec3(0.86, 0.96, 1.05) * lit, ice);
      }
      c = mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))) * 0.28 + vLane * 0.06, vMiss);
      float a = vFade * (1.0 - 0.45 * vMiss);
      gl_FragColor = vec4(c * a, a);
    }
  `, {}, 5);

  add(crystalGeometry(), /* glsl */ `
    varying vec3 vP, vN;
    void main() {
      vec3 p = place();
      float s = sin(uTime * 1.9), c = cos(uTime * 1.9);
      mat3 spin = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
      vP = p + spin * position * SIZE * aNote.w * (1.0 - 0.6 * aNote.z); // not a boost note: shrinks to nothing
      vN = spin * normal;
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
    }
  `, /* glsl */ `
    varying float vMiss, vStar, vFade; varying vec3 vLane, vP, vN;
    void main() {
      vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
      float key = max(dot(n, normalize(vec3(-0.5, 0.35, 0.8))), 0.0), edge = pow(1.0 - max(dot(n, v), 0.0), 2.0);
      vec3 c = mix(vec3(0.28, 0.62, 1.0), vec3(1.0), key * 0.95 + 0.12 * uPulse) + ICE * edge * 0.5;
      c = mix(c, vec3(0.2, 0.22, 0.25), vMiss);
      float a = vFade * (1.0 - 0.45 * vMiss);
      gl_FragColor = vec4(c * a, a);
    }
  `, {}, 6);

  let game = null, head = 0, lastT = 0;

  return {
    update(f) {
      let n = 0;
      if (f.playing && f.game) {
        const { notes } = f.game, { t } = f;
        if (f.game !== game || t < lastT - 0.1) { game = f.game; head = 0; } // new run
        lastT = t;
        while (head < notes.length && notes[head].time < t - TAIL) head++;
        for (let i = head; i < notes.length && n < POOL; i++) {
          const note = notes[i];
          if (note.time > t + LEAD) break;
          if (note.state === 'perfect' || note.state === 'good') continue;
          const o = n++ * 4;
          aNote.array[o] = note.lane;
          aNote.array[o + 1] = (t - note.time) * SPEED;
          aNote.array[o + 2] = note.state === 'miss' ? 1 : 0;
          aNote.array[o + 3] = note.boost ? 1 : 0;
        }
        aNote.needsUpdate = n > 0;
      }
      for (const g of parts) g.instanceCount = n;
    },
  };
}

// Heights are measured from the note's centre.
const ringPoint = (r, y, turn) => [Math.sin(turn * Math.PI * 2) * r, y, Math.cos(turn * Math.PI * 2) * r];
// Triangles with one normal each, so every facet stays flat
function facets(triangles) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(2), 3));
  g.computeVertexNormals();
  return g;
}

function gemGeometry() {
  const profile = [[0.425, -0.08], [0.435, -0.02], [0.425, 0.02], [0.4, 0.035], [0.365, 0.035], [0.355, 0.01]];
  const base = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 36).toNonIndexed();
  base.deleteAttribute('uv');

  // Crown: twelve points round the waist rise to a six-sided table
  const stone = [], cap = [];
  const waist = (i) => ringPoint(0.372, 0.015, i / 12), shoulder = (i) => ringPoint(0.3, 0.125, (i + 0.5) / 12), table = (i) => ringPoint(0.215, 0.185, i / 6);
  for (let i = 0; i < 12; i++) {
    stone.push([waist(i), waist(i + 1), shoulder(i)], [waist(i + 1), shoulder(i + 1), shoulder(i)]);
  }
  const low = (i) => ringPoint(0.2, 0.18, i / 6), mid = (i) => ringPoint(0.2, 0.215, i / 6), top = (i) => ringPoint(0.165, 0.24, i / 6);
  for (let k = 0; k < 6; k++) {
    stone.push([shoulder(2 * k - 1), shoulder(2 * k), table(k)], [shoulder(2 * k), table(k + 1), table(k)]);
    cap.push([low(k), low(k + 1), mid(k + 1)], [low(k), mid(k + 1), mid(k)], [mid(k), mid(k + 1), top(k + 1)], [mid(k), top(k + 1), top(k)], [top(k), top(k + 1), [0, 0.245, 0]]);
    stone.push([shoulder(2 * k), shoulder(2 * k + 1), table(k + 1)]);
  }
  const all = [base, facets(stone), facets(cap)];
  all.forEach((g, k) => g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)));
  return mergeGeometries(all);
}

// A six-sided shard standing on the stone
function crystalGeometry() {
  const t = [], foot = (i) => ringPoint(0.1, 0.15, i / 6), waist = (i) => ringPoint(0.17, 0.3, i / 6);
  for (let k = 0; k < 6; k++) t.push([foot(k), foot(k + 1), waist(k + 1)], [foot(k), waist(k + 1), waist(k)], [waist(k), waist(k + 1), [0, 0.7, 0]]);
  const shard = facets(t);
  // and three splinters leaning away from it
  const splinters = [0, 1, 2].map((k) => shard.clone().translate(0, -0.15, 0).scale(0.5, 0.55, 0.5).rotateX(0.6).translate(0, 0.14, 0.08).rotateY(k * Math.PI * 2 / 3));
  return mergeGeometries([shard, ...splinters]);
}
