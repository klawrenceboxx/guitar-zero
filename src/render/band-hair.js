// Hair in one draw call: tapered strands on the head bone that hang down, lag behind and swing, all in the vertex shader.
// createHair(THREE, head, { color, strands, stiff }) → { mesh, update(dt) }, update after the mixer.
// strands: [{ root: [x, y, z], dir: [x, y, z], length, radius }] in metres, in the head's own axes (y up, z face).
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX_SWING = 0.9;

// Long hair from the back and sides, never over the face.
export function longHair(count = 90, length = 0.36) {
  return Array.from({ length: count }, (_, i) => {
    const a = Math.PI * (0.4 + i / (count - 1) * 1.2), layer = i % 3;
    return {
      root: [Math.sin(a) * (0.074 + layer * 0.007), 0.13 + Math.random() * 0.05 - layer * 0.012, Math.cos(a) * (0.072 + layer * 0.008) - 0.012],
      dir: [Math.sin(a) * 0.16 + (Math.random() - 0.5) * 0.1, -1, Math.min(0, Math.cos(a)) * 0.16 + (Math.random() - 0.5) * 0.08],
      length: length * (0.78 + Math.random() * 0.35), radius: 0.009 + Math.random() * 0.005,
    };
  });
}

// A crest over the middle of the skull, falling to one side.
export function mohawk(count = 110) {
  return Array.from({ length: count }, (_, i) => {
    const u = i / (count - 1), a = -0.75 + u * 2.6; // angle over the skull, from the forehead to the neck
    const side = (Math.random() - 0.5) * 2;
    return {
      root: [side * 0.022, 0.105 + Math.cos(a) * 0.088, 0.012 - Math.sin(a) * 0.1],
      dir: [side * 0.25 + 0.22, Math.cos(a) * 1.1 + 0.1, -Math.sin(a) * 0.9 - 0.25],
      length: (0.13 - Math.abs(u - 0.35) * 0.08) * (0.8 + Math.random() * 0.4), radius: 0.012 + Math.random() * 0.005,
    };
  });
}

export function createHair(THREE, head, { color = 0x0f0a07, strands = longHair(), stiff = 0, roughness = 0.7 } = {}) {
  const k = 1 / head.getWorldScale(new THREE.Vector3()).x; // metres → head units
  const v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const mesh = new THREE.Mesh(mergeGeometries(strands.map(({ root, dir, length, radius }) => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 5, 5, true).translate(0, 0.5, 0), p = g.attributes.position, n = p.count;
    const along = new Float32Array(n * 3), phase = Math.random() * 6.28;
    q.setFromUnitVectors(UP, v.fromArray(dir).normalize());
    for (let i = 0; i < n; i++) {
      const s = p.getY(i), r = radius * (1 - 0.8 * s * s) * (0.75 + 0.5 * Math.min(1, s * 4));
      v.set(p.getX(i) * r * 1.5, s * length, p.getZ(i) * r * 0.7).applyQuaternion(q);
      p.setXYZ(i, (v.x + root[0]) * k, (v.y + root[1]) * k, (v.z + root[2]) * k);
      along.set([s, length * k, phase], i * 3);
    }
    g.deleteAttribute('uv'); g.computeVertexNormals();
    g.setAttribute('along', new THREE.BufferAttribute(along, 3));
    return g;
  })), new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 }));
  const hang = { value: new THREE.Vector3() }, wind = { value: 0 }, time = { value: 0 };
  mesh.material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { hang, wind, time });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 along; uniform vec3 hang; uniform float wind, time;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float bend = along.x * along.x * along.y; // the tips move most
        transformed += (hang + vec3(sin(time * 7.0 + along.z), 0.0, cos(time * 6.0 + along.z * 1.7)) * wind) * bend;`);
  };
  mesh.material.customProgramCacheKey = () => 'hair';
  mesh.name = 'hair'; mesh.frustumCulled = false;
  head.add(mesh);

  // One pendulum for the whole head of hair, in the world.
  const now = new THREE.Vector3(), before = new THREE.Vector3(), tip = new THREE.Vector3(0, -1, 0), speed = new THREE.Vector3(), want = new THREE.Vector3();
  let t = 0, started = false;
  return {
    mesh,
    update(dt = 1 / 60) {
      if (dt <= 0) return;
      t += dt; time.value = t % 1000;
      head.getWorldPosition(now);
      now.addScaledVector(v.set(0, 1, 0).applyQuaternion(head.getWorldQuaternion(q)), 0.12); // the crown moves more than the neck
      if (!started) { before.copy(now); started = true; }
      const step = Math.min(dt, 1 / 30);
      want.subVectors(before, now).multiplyScalar(0.11 / dt); // pulled back by the movement
      if (want.length() > MAX_SWING) want.setLength(MAX_SWING);
      want.y -= 1; before.copy(now);
      speed.addScaledVector(v.subVectors(want, tip), 90 * step).multiplyScalar(Math.exp(-9 * step));
      tip.addScaledVector(speed, step);
      wind.value = Math.min(0.12, speed.length() * 0.02) * (1 - stiff);
      // where it hangs compared to straight down in the head's own axes
      hang.value.copy(tip).applyQuaternion(q.invert()); hang.value.y += 1;
      hang.value.multiplyScalar(0.8 * (1 - stiff));
      if (hang.value.z > 0.5) hang.value.z = 0.5; // not through the face
    },
  };
}
