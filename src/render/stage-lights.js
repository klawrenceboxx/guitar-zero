// Lighting rig. Four real lights shape the band; beams, floor pools, lamp flares and haze are additive geometry.
// The six truss spots pulse on the beat, the four moving heads on the floor sweep to a new place on the beat.
import * as THREE from 'three';
import { HEADS, TRUSS } from './stage-layout.js';

const SPOTS = TRUSS.lamps.length, BEAMS = SPOTS + HEADS.length; // first the fixed spots on the truss, then the moving heads
const PINK = new THREE.Color(0xff2478), BLUE = new THREE.Color(0x1d7dff);

// Soft cloudy noise that tiles.
function noiseTexture(size = 256) {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), c = canvas.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = size * (0.08 + Math.random() * 0.2);
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
      const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, size, size);
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const additive = (vertexShader, body, uniforms = {}) => new THREE.ShaderMaterial({
  blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, uniforms, vertexShader,
  fragmentShader: `${body.replace(/\}\s*$/, '')}
    #include <colorspace_fragment>
  }`,
});

const BEAM_VERT = /* glsl */`attribute vec3 tint; varying vec3 vTint, vNormalV, vView, vWorld; varying float vAlong;
  void main() {
    vTint = tint; vAlong = -position.y;
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vWorld = w.xyz;
    mat3 m = mat3(instanceMatrix);
    vNormalV = normalMatrix * (m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))));
    vec4 v = viewMatrix * w; vView = -v.xyz;
    gl_Position = projectionMatrix * v;
  }`;
const BEAM_FRAG = /* glsl */`uniform sampler2D noise; uniform float time; varying vec3 vTint, vNormalV, vView, vWorld; varying float vAlong;
  void main() {
    float facing = abs(dot(normalize(vNormalV), normalize(vView))); // fades the cone's edges
    float smoke = 0.45 + 0.9 * texture2D(noise, vWorld.xy * 0.22 + vec2(time * 0.03, -time * 0.012)).r;
    gl_FragColor = vec4(vTint * pow(facing, 2.6) * smoke * (0.1 + 0.9 * pow(1.0 - vAlong, 1.6)) * smoothstep(1.0, 0.75, vAlong) * smoothstep(1.5, 5.5, length(vView)), 1.0);
  }`;
const POOL_VERT = /* glsl */`attribute vec3 tint; varying vec3 vTint; varying vec2 vP;
  void main() { vTint = tint; vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const POOL_FRAG = /* glsl */`varying vec3 vTint; varying vec2 vP;
  void main() { float r = length(vP); gl_FragColor = vec4(vTint * (smoothstep(1.0, 0.55, r) * 0.6 + exp(-r * r * 5.0) * 0.4), 1.0); }`;
// always faces the camera
const FLARE_VERT = /* glsl */`attribute vec3 tint; varying vec3 vTint; varying vec2 vP;
  void main() { vTint = tint; vP = uv * 2.0 - 1.0; vec4 v = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); v.xy += position.xy * 0.75; v.z += 0.3; gl_Position = projectionMatrix * v; }`;
const FLARE_FRAG = /* glsl */`varying vec3 vTint; varying vec2 vP;
  void main() {
    float r = length(vP), streak = exp(-abs(vP.y) * 34.0) * smoothstep(1.0, 0.0, abs(vP.x));
    gl_FragColor = vec4(vTint * (exp(-r * 9.0) * 1.4 + exp(-r * r * 260.0) * 3.0 + streak * 0.35) * smoothstep(1.0, 0.7, r), 1.0);
  }`;
const HAZE_VERT = /* glsl */`varying vec2 vUv; varying vec3 vWorld;
  void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const HAZE_FRAG = /* glsl */`uniform sampler2D noise; uniform float time, amount; uniform vec3 colorA, colorB; varying vec2 vUv; varying vec3 vWorld;
  void main() {
    float n = texture2D(noise, vWorld.xy * vec2(0.13, 0.2) + vec2(time * 0.02, time * 0.006)).r * texture2D(noise, vWorld.xy * vec2(0.21, 0.3) - vec2(time * 0.027, 0.0)).r;
    float edge = smoothstep(0.0, 0.9, vWorld.y) * smoothstep(16.0, 8.0, abs(vWorld.x)) * smoothstep(1.0, 0.5, vUv.y);
    gl_FragColor = vec4(mix(colorA, colorB, smoothstep(-3.0, 3.0, vWorld.x)) * max(n - 0.06, 0.0) * edge * amount * 2.2, 1.0);
  }`;

const clamp = (x) => Math.min(1, Math.max(0, x));

export function createLights(scene, props) {
  const fill = new THREE.HemisphereLight(0x8f9cff, 0x2a1d33, 0.3);
  const key = new THREE.DirectionalLight(0xffe6cf, 1.5); key.position.set(0.6, 3.2, 6);
  const rimA = new THREE.DirectionalLight(0xffffff, 3), rimB = new THREE.DirectionalLight(0xffffff, 3);
  rimA.position.set(-4, 2.4, -3.4); rimB.position.set(4, 2.4, -3.4);
  scene.add(fill, key, rimA, rimB);

  const noise = { value: noiseTexture() }, time = { value: 0 }, colorA = { value: new THREE.Color() }, colorB = { value: new THREE.Color() };
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(BEAMS * 3), 3).setUsage(THREE.DynamicDrawUsage); // light of each lamp
  const perLamp = (geometry, material, order) => {
    const mesh = new THREE.InstancedMesh(geometry.setAttribute('tint', tint), material, BEAMS);
    mesh.frustumCulled = false; mesh.renderOrder = order;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  };
  // the cone has its lamp at the origin and shines along -Y
  const beams = perLamp(new THREE.CylinderGeometry(0.1, 1, 1, 28, 1, true).translate(0, -0.5, 0), additive(BEAM_VERT, BEAM_FRAG, { noise, time }), 3);
  const pools = perLamp(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2).translate(0, 0.012, 0), additive(POOL_VERT, POOL_FRAG), 1);
  const flares = perLamp(new THREE.PlaneGeometry(1, 1), additive(FLARE_VERT, FLARE_FRAG), 4);

  // one sheet of haze behind the band and a low one in front of it: z, y, height, strength
  const haze = [[-2.5, 2.2, 5.4, 0.13], [1.9, 0.9, 1.8, 0.06]].map(([z, y, height, strength]) => {
    const amount = { value: 0 };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(32, height), additive(HAZE_VERT, HAZE_FRAG, { noise, time, colorA, colorB, amount }));
    mesh.position.set(0, y, z); mesh.renderOrder = 2;
    scene.add(mesh);
    return { amount, strength };
  });

  const from = new THREE.Vector3(), to = new THREE.Vector3(), dir = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion(), flat = new THREE.Quaternion(), scale = new THREE.Vector3(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const white = new THREE.Color(0.8, 0.92, 1), c = new THREE.Color();
  // Where head i points in step n of its dance (radians): pan left-right and tilt away from straight up.
  const panOf = (i, n) => Math.sin(n * 2.4 + i * 1.7) * 0.55 + (i < 2 ? -0.25 : 0.25) * Math.cos(n * 1.3), tiltOf = (i, n) => 0.12 + 0.3 * Math.sin(n * 1.9 + i);

  return {
    update(mood) {
      const { energy, kick, boost, red, live, beat, flicker, cheer } = mood;
      time.value = mood.time; colorA.value.copy(mood.a); colorB.value.copy(mood.b);

      for (let i = 0; i < SPOTS; i++) { // truss spots: pink and blue in turn, aimed like the lamps in the model
        const x = TRUSS.lamps[i];
        from.set(x, TRUSS.lampY, TRUSS.lampZ); to.set(x * 0.55, 0.02, 1.3);
        dir.subVectors(to, from); const length = dir.length(); dir.divideScalar(length);
        q.setFromUnitVectors(down, dir);
        beams.setMatrixAt(i, m.compose(from, q, scale.set(0.8, length, 0.8)));
        flares.setMatrixAt(i, m.compose(from.addScaledVector(dir, 0.1), flat, one));
        pools.setMatrixAt(i, m.compose(to, flat, scale.set(0.85, 1, 1)));
        // the two colours answer each other on the beat, all of them together in boost
        const mine = (i + Math.floor(beat)) % 2 === 0 ? 1 : 0.45;
        const pulse = 0.4 + energy * 0.3 + kick * 0.55 * live * Math.max(mine, boost) + cheer * 0.12;
        c.copy(i % 2 ? BLUE : PINK).lerp(i % 2 ? mood.b : mood.a, 0.25 + red * 0.75).lerp(white, boost * 0.8).multiplyScalar(pulse * flicker * (1 - red * 0.45));
        tint.setXYZ(i, c.r * 0.5, c.g * 0.5, c.b * 0.5);
        props.lamps[i].copy(c).multiplyScalar(1.3).lerp(white, clamp(pulse * 0.45) * flicker);
      }

      // moving heads: every second beat a new pose, every beat when it gets wild, reached in the first half of the step
      const pace = boost > 0.5 || energy > 0.75 ? 1 : 2, step = Math.floor(beat / pace), u = clamp((beat / pace - step) * 1.7), k = u * u * (3 - 2 * u);
      for (let j = 0; j < HEADS.length; j++) {
        const i = SPOTS + j, [x, , z] = HEADS[j], pan = THREE.MathUtils.lerp(panOf(j, step - 1), panOf(j, step), k), tilt = THREE.MathUtils.lerp(tiltOf(j, step - 1), tiltOf(j, step), k);
        dir.set(Math.sin(pan), Math.cos(pan) * Math.cos(tilt), Math.sin(tilt) * 0.6).normalize();
        if (props.head) {
          props.yoke.mesh.setMatrixAt(j, m.makeTranslation(x, props.yoke.y, z));
          props.head.mesh.setMatrixAt(j, m.compose(from.set(x, props.head.y, z), q.setFromUnitVectors(up, dir), one));
        }
        from.set(x, props.head?.y ?? 0.2, z).addScaledVector(dir, 0.17);
        beams.setMatrixAt(i, m.compose(from, q.setFromUnitVectors(down, dir), scale.set(0.42, 6.5, 0.42)));
        flares.setMatrixAt(i, m.compose(from, flat, one));
        pools.setMatrixAt(i, m.makeScale(0, 0, 0));
        const power = (0.25 + energy * 0.5 + kick * 0.25 * live + boost * 0.05 + cheer * 0.12) * (1 - red * 0.7) * flicker;
        c.copy(j % 2 ? mood.a : mood.b).lerp(white, boost * 0.4).multiplyScalar(power);
        tint.setXYZ(i, c.r, c.g, c.b);
      }
      for (const mesh of [beams, pools, flares]) mesh.instanceMatrix.needsUpdate = true;
      if (props.head) props.yoke.mesh.instanceMatrix.needsUpdate = props.head.mesh.instanceMatrix.needsUpdate = true;
      tint.needsUpdate = true;

      key.intensity = (1.2 + boost * 0.3 - (1 - live) * 0.15) * (1 - red * 0.5) * (0.6 + 0.4 * flicker);
      key.color.setRGB(1, 0.88 - red * 0.5, 0.78 - red * 0.5);
      fill.intensity = 0.3 - red * 0.12;
      rimA.color.copy(mood.a); rimB.color.copy(mood.b);
      rimA.intensity = rimB.intensity = (3 + energy * 2.5 + kick * 1.8) * (1 - red * 0.3) * flicker;
      for (const h of haze) h.amount.value = h.strength * (0.6 + energy * 0.7 + kick * 0.15 * live + boost * 0.3) * flicker;
    },
  };
}
