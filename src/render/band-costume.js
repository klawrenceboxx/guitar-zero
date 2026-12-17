// Outfits for the stand-ins: the guitarist's mesh, painted and dressed until it is somebody else.
// Our own designs. Neither shows much face: a lit visor, and a cap with a printed bandana.
import { createHair, mohawk, longHair } from './band-hair.js';

const PART = /^(top|bottom|shoe|body)/i;

// Gives the model its own materials. colors: { top, bottom, shoe }. skin: { tint, sleeves, gloves: [from, to], legs }:
// the skin below the shorts and up the arms gets the colour of cloth, measured on the rest pose (metres).
function paint(model, THREE, { colors, skin }) {
  const done = new Map(), glsl = (hex) => { const k = new THREE.Color(hex); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; };
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (/hair/i.test(o.material.name)) { o.visible = false; return; }
    if (!done.has(o.material)) {
      const m = o.material.clone(), part = m.name.match(PART)?.[1].toLowerCase();
      if (colors[part] !== undefined) m.color.setHex(colors[part]);
      if (part === 'body') {
        m.color.setHex(skin.tint);
        m.onBeforeCompile = (s) => {
          s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
          s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <color_fragment>', `#include <color_fragment>
            { float arm = abs(vRest.x);
              if (vRest.y < 0.75) diffuseColor.rgb = ${glsl(skin.legs)} * (0.8 + 0.4 * diffuseColor.r);
              else if (arm > 0.15 && arm < ${skin.sleeves.toFixed(3)}) diffuseColor.rgb = ${glsl(colors.top)} * (0.2 + 0.3 * diffuseColor.r);
              else if (arm > ${skin.gloves[0].toFixed(3)} && arm < ${skin.gloves[1].toFixed(3)}) diffuseColor.rgb = vec3(0.012); }`);
        };
        m.customProgramCacheKey = () => `skin-${JSON.stringify(skin)}`;
      }
      done.set(o.material, m);
    }
    o.material = done.get(o.material);
  });
}
const headOf = (model) => { let b = null; model.traverse((o) => { if (!b && o.isBone && o.name.endsWith('Head')) b = o; }); return b; };

// Part of a round wall around the head: radii, height, the angle it covers (centred on the face), depth.
const band = (THREE, top, bottom, height, angle, depth = 1) => new THREE.CylinderGeometry(top, bottom, height, 28, 3, true, -angle / 2, angle).scale(1, 1, depth);

// Bleached crest, all black, a visor with a line of light across the eyes.
export function dressSinger(model, THREE) {
  paint(model, THREE, { colors: { top: 0x2a2a30, bottom: 0x18181d, shoe: 0x202024 }, skin: { tint: 0xd9b9a6, sleeves: 0.66, gloves: [9, 9], legs: 0x0c0c10 } });
  const head = headOf(model), hair = createHair(THREE, head, { color: 0xd8cfc0, strands: mohawk(), stiff: 0.75, roughness: 0.55 });
  const glass = new THREE.Mesh(band(THREE, 0.098, 0.096, 0.046, 2.9, 1.16), new THREE.MeshStandardMaterial({ color: 0x08080b, roughness: 0.15, metalness: 0.6, side: THREE.DoubleSide }));
  glass.position.set(0, 0.105, 0.006); glass.rotation.x = 0.04;
  const light = new THREE.Mesh(band(THREE, 0.0995, 0.0995, 0.007, 2.5, 1.16), new THREE.MeshBasicMaterial({ color: 0xff4d9d }));
  glass.add(light); head.add(glass);
  return { update: (dt) => hair.update(dt) };
}

// Knitted cap, long black hair, a bandana with a jagged bone-white grin over nose and mouth, dark gloves.
export function dressDrummer(model, THREE) {
  paint(model, THREE, { colors: { top: 0x5a1a22, bottom: 0x17171b, shoe: 0x202024 }, skin: { tint: 0xc79a80, sleeves: 0, gloves: [0.66, 0.8], legs: 0x0c0c10 } });
  const head = headOf(model), hair = createHair(THREE, head, { color: 0x16100e, strands: longHair(80, 0.3) });
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }).getContext('2d');
  c.fillStyle = '#0d0d10'; c.fillRect(0, 0, 256, 128);
  c.strokeStyle = '#e9e2d0'; c.lineWidth = 5; c.lineJoin = 'bevel'; c.beginPath();
  for (let i = 0; i <= 14; i++) c.lineTo(58 + i * 10, 62 + (i % 2 ? 11 : -11) - Math.abs(i - 7) ** 2 * 0.35);
  c.stroke();
  const print = new THREE.CanvasTexture(c.canvas); print.colorSpace = THREE.SRGBColorSpace;
  const mask = new THREE.Mesh(band(THREE, 0.092, 0.07, 0.11, 3.4, 1.28), new THREE.MeshStandardMaterial({ map: print, roughness: 0.9, side: THREE.DoubleSide }));
  mask.position.set(0, 0.018, 0.012);
  const wool = new THREE.MeshStandardMaterial({ color: 0x1b1b22, roughness: 1 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.113, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.93, 1.05, 1.1), wool);
  cap.position.set(0, 0.112, 0.002); cap.rotation.x = -0.14;
  cap.add(new THREE.Mesh(new THREE.TorusGeometry(0.107, 0.013, 8, 28).rotateX(Math.PI / 2).scale(0.95, 1.5, 1.1), wool));
  head.add(mask, cap);
  return { update: (dt) => hair.update(dt) };
}
