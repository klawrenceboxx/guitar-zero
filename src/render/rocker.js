import { createHair } from './band-hair.js';

// Restyles a Mixamo character into a rock star: dark leather/denim colours, long hair on the head bone,
// and a code-built electric guitar whose neck tracks the left hand every frame.
// Usage: const rocker = restyleRocker(model, THREE, scene); then call rocker.update(dt) after mixer.update(dt).
export function restyleRocker(model, THREE, scene, opts = {}) {
  const o = { top: 0x1a1a1c, bottoms: 0x1c2230, shoes: 0x0e0e0e, hair: 0x0f0a07, guitar: 0xc0182a, ...opts };

  // 1. Recolour clothes (tint multiplies the existing texture, so folds and detail stay)
  model.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = true;
    for (const mat of [].concat(m.material)) {
      const n = (mat.name || '').toLowerCase();
      if (n.startsWith('top')) { mat.color.setHex(o.top); mat.shininess = 70; mat.specular?.setHex(0x555555); }
      else if (n.startsWith('bottom')) { mat.color.setHex(o.bottoms); mat.shininess = 10; }
      else if (n.startsWith('shoe')) { mat.color.setHex(o.shoes); mat.shininess = 50; }
      else if (n.startsWith('hair')) { mat.color.setHex(o.hair); }
    }
  });

  const bone = (name) => { let b = null; model.traverse((x) => { if (!b && x.isBone && x.name.endsWith(name)) b = x; }); return b; };
  const B = { hips: bone('Hips'), spine: bone('Spine1'), head: bone('Head'), lHand: bone('LeftHand'), rHand: bone('RightHand'), lMid: bone('LeftHandMiddle1') };

  model.updateMatrixWorld(true);

  // 2. Long hair: strands from the back and sides of the head, one mesh that sways in its shader (was 70 meshes)
  const hair = createHair(THREE, B.head, { color: o.hair });

  // 3. Electric guitar (built in metres, lives in the scene, follows the bones)
  const guitar = new THREE.Group();
  const gloss = new THREE.MeshStandardMaterial({ color: o.guitar, roughness: 0.25, metalness: 0.2 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.2, metalness: 1 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 0); shape.bezierCurveTo(-0.24, 0.16, -0.08, 0.2, 0.02, 0.12);
  shape.bezierCurveTo(0.08, 0.16, 0.14, 0.2, 0.16, 0.1); shape.bezierCurveTo(0.1, 0.06, 0.1, -0.06, 0.16, -0.1);
  shape.bezierCurveTo(0.12, -0.2, 0.0, -0.18, -0.04, -0.13); shape.bezierCurveTo(-0.12, -0.2, -0.26, -0.16, -0.22, 0);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3 }), gloss);
  body.position.z = -0.022; guitar.add(body);
  const guard = new THREE.Mesh(new THREE.ShapeGeometry(shape), black); guard.scale.set(0.55, 0.55, 1); guard.position.set(-0.02, -0.03, 0.032); guitar.add(guard);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.05, 0.025), wood); neck.position.set(0.47, 0, 0.022); guitar.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.02), black); head.position.set(0.86, 0.01, 0.022); head.rotation.z = 0.12; guitar.add(head);
  for (const x of [-0.12, -0.03]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.012), chrome); p.position.set(x, 0, 0.04); guitar.add(p); }
  for (let i = 0; i < 6; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.0015, 0.0015), chrome); st.position.set(0.32, -0.02 + i * 0.008, 0.038); guitar.add(st); }
  guitar.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  scene.add(guitar);

  const v = { body: new THREE.Vector3(), hips: new THREE.Vector3(), l: new THREE.Vector3(), r: new THREE.Vector3(), fwd: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() };
  const q = new THREE.Quaternion(), m4 = new THREE.Matrix4();

  function update(dt = 1 / 60) {
    model.updateMatrixWorld(true);
    // Guitar: body sits in front of the lower torso, neck points at the fretting (left) hand
    B.spine.getWorldPosition(v.body); B.hips.getWorldPosition(v.hips);
    (B.lMid || B.lHand).getWorldPosition(v.l); B.rHand.getWorldPosition(v.r);
    B.hips.getWorldQuaternion(q); v.fwd.set(0, 0, 1).applyQuaternion(q).setY(0).normalize();
    const anchor = v.hips.clone().lerp(v.body, 0.35).addScaledVector(v.fwd, 0.14);
    anchor.lerp(v.r, 0.25); // drift a little toward the strumming hand
    v.x.subVectors(v.l, anchor).normalize();
    v.z.copy(v.fwd).addScaledVector(v.x, -v.fwd.dot(v.x)).normalize();
    v.y.crossVectors(v.z, v.x).normalize();
    m4.makeBasis(v.x, v.y, v.z); guitar.quaternion.setFromRotationMatrix(m4);
    guitar.position.copy(anchor).addScaledVector(v.x, -0.05);

    hair.update(dt);
  }
  return { update, guitar, hair: hair.mesh };
}
