// Loads the Blender props and bakes everything that stands still into one mesh, so a whole backline costs one draw.
// Colour, roughness, metalness and glow of each original material go into vertex attributes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AMPS, AMP_Z, HEADS, KIT, MIC_STAND, RISER, SPEAKERS, TRUSS } from './stage-layout.js';

export const createLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// One material for everything baked.
export function bakedMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x8a8a92 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surface; varying vec3 vSurface;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurface;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vSurface.z;');
  };
  m.customProgramCacheKey = () => 'baked';
  return m;
}

// geometry + material + matrix → plain float geometry with the material in its vertices
export function bake(geometry, material, matrix, { uv = false } = {}) {
  const out = new THREE.BufferGeometry(), n = geometry.attributes.position.count, v = new THREE.Vector3(), turn = new THREE.Matrix3().getNormalMatrix(matrix);
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { // the files are compressed, so go through the accessors
    v.fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(matrix).toArray(position, i * 3);
    v.fromBufferAttribute(geometry.attributes.normal, i).applyMatrix3(turn).normalize().toArray(normal, i * 3);
  }
  out.setAttribute('position', new THREE.BufferAttribute(position, 3)); out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setIndex(geometry.index ? Array.from(geometry.index.array) : Array.from({ length: n }, (_, i) => i));
  if (uv) {
    const t = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { t[i * 2] = geometry.attributes.uv.getX(i); t[i * 2 + 1] = geometry.attributes.uv.getY(i); }
    out.setAttribute('uv', new THREE.BufferAttribute(t, 2));
    return out;
  }
  const glow = material.emissive.getHex() ? Math.min(2, material.emissiveIntensity) : 0, c = glow ? material.emissive : material.color;
  const color = new Float32Array(n * 3), surface = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c.toArray(color, i * 3); surface.set([material.roughness, material.metalness * 0.85, glow], i * 3); }
  out.setAttribute('color', new THREE.BufferAttribute(color, 3)); out.setAttribute('surface', new THREE.BufferAttribute(surface, 3));
  return out;
}

const at = (x, y, z, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
const EYE = new THREE.Matrix4();

// Meshes under `root`, optionally only those a filter lets through.
const meshesOf = (root, keep = () => true) => { const list = []; root.traverse((o) => { if (o.isMesh && keep(o)) list.push(o); }); return list; };
const under = (o, name) => { for (let p = o; p; p = p.parent) if (p.name === name) return true; return false; };

// → { lamps: (colours) => void, heads: { yoke, head, lens }, mic, planks } and adds the baked meshes to the scene.
export async function loadProps(scene) {
  const loader = createLoader(), material = bakedMaterial();
  // A file that fails leaves a gap on stage, nothing more.
  const load = (name) => loader.loadAsync(`/props/${name}.glb`).then((g) => { g.scene.updateMatrixWorld(true); return g.scene; }, (err) => { console.error(`Could not load ${name}:`, err); return new THREE.Group(); });
  const [floor, truss, kit, amp, speaker, spot, stand] = await Promise.all(['stage-floor', 'light-truss', 'drum-kit', 'amp-stack', 'speaker-cabinet', 'spotlight', 'mic-stand'].map(load));

  const solid = [], grilles = [], lenses = [];
  let grille = null, planks = null;
  const place = (root, matrix, keep) => {
    for (const o of meshesOf(root, keep)) {
      const m = matrix.clone().multiply(o.matrixWorld);
      if (o.material.name === 'grille') { grille ??= Object.assign(o.material.clone(), { color: new THREE.Color(0x77777f) }); grilles.push(bake(o.geometry, o.material, m, { uv: true })); } else solid.push(bake(o.geometry, o.material, m));
    }
  };
  place(floor, EYE, (o) => o.material.name !== 'planks');
  planks = meshesOf(floor, (o) => o.material.name === 'planks')[0]?.material ?? null;
  place(truss, at(0, 0, TRUSS.z), (o) => !/^lens/.test(o.material.name));
  place(kit, at(...KIT));
  for (const [x, turn] of AMPS) place(amp, at(x, 0, AMP_Z, turn));
  for (const [x, turn] of SPEAKERS) place(speaker, at(x, 0, 0.1, turn));
  for (const p of HEADS) place(spot, at(...p), (o) => !under(o, 'yoke') && !under(o, 'head') && !under(o, 'lens'));
  place(stand, at(...MIC_STAND), (o) => !under(o, 'mic'));
  const black = new THREE.MeshStandardMaterial({ color: 0x0d0d11, roughness: 0.7 }), box = (w, h, d, x, y, z, m = black) => solid.push(bake(new THREE.BoxGeometry(w, h, d), m, at(x, y, z)));
  box(RISER.width, RISER.y, RISER.depth, 0, RISER.y / 2, RISER.z); // the drum riser
  box(RISER.width + 0.04, 0.04, RISER.depth + 0.04, 0, RISER.y - 0.02, RISER.z, new THREE.MeshStandardMaterial({ color: 0x8d8f96, roughness: 0.35, metalness: 1 }));

  if (solid.length) scene.add(new THREE.Mesh(mergeGeometries(solid), material));
  if (grilles.length) scene.add(new THREE.Mesh(mergeGeometries(grilles), grille));

  // The six lamps' glass, one draw. lamp = which one a vertex belongs to.
  const colors = Array.from({ length: 6 }, () => new THREE.Color());
  meshesOf(truss, (o) => /^lens_\d/.test(o.material.name)).forEach((o) => {
    const g = bake(o.geometry, o.material, at(0, 0, TRUSS.z).multiply(o.matrixWorld)), n = g.attributes.position.count;
    g.deleteAttribute('color'); g.deleteAttribute('surface');
    g.setAttribute('lamp', new THREE.BufferAttribute(new Float32Array(n).fill(Number(o.material.name.slice(5)) - 1), 1));
    lenses.push(g);
  });
  if (lenses.length) scene.add(new THREE.Mesh(mergeGeometries(lenses), new THREE.ShaderMaterial({
    uniforms: { colors: { value: colors } },
    vertexShader: 'attribute float lamp; uniform vec3 colors[6]; varying vec3 vColor; void main() { vColor = colors[int(lamp + 0.5)]; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vColor; void main() { gl_FragColor = vec4(vColor, 1.0);\n#include <colorspace_fragment>\n}',
  })));

  // Moving heads: the parts that turn, one instanced draw each. Their own origin is where they turn.
  const moving = (name) => {
    const node = spot.getObjectByName(name);
    if (!node) return null;
    const back = node.matrixWorld.clone().invert();
    const parts = meshesOf(spot, (o) => under(o, name)).map((o) => bake(o.geometry, o.material, back.clone().multiply(o.matrixWorld)));
    const mesh = new THREE.InstancedMesh(mergeGeometries(parts), material, HEADS.length);
    mesh.frustumCulled = false; scene.add(mesh);
    return { mesh, y: node.matrixWorld.elements[13] };
  };
  const micNode = stand.getObjectByName('mic');
  let mic = null;
  if (micNode) {
    const back = micNode.matrixWorld.clone().invert();
    mic = new THREE.Mesh(mergeGeometries(meshesOf(stand, (o) => under(o, 'mic')).map((o) => bake(o.geometry, o.material, back.clone().multiply(o.matrixWorld)))), material);
    mic.userData.rest = at(...MIC_STAND).multiply(micNode.matrixWorld); // where it sits on the stand
    scene.add(mic);
  }
  return { lamps: colors, yoke: moving('yoke'), head: moving('head'), mic, planks, material };
}
