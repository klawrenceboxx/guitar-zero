// Things the band holds. A prop: create({ THREE, scene, root, stage, drive }) -> { update(dt, clipName) }.
import { boneFinder, reach } from './band-ik.js';

// The microphone: on its stand between songs, in the right hand while singing. stage.mic comes from mic-stand.glb:
// its head points along +Y and it is held near its origin.
export function createMicProp({ THREE, root, stage }) {
  const mic = stage.mic;
  if (!mic) return null;
  const restPosition = new THREE.Vector3(), restTurn = new THREE.Quaternion();
  mic.userData.rest.decompose(restPosition, restTurn, new THREE.Vector3());
  mic.position.copy(restPosition); mic.quaternion.copy(restTurn);
  const bone = boneFinder(root), hand = bone('RightHand'), knuckle = bone('RightHandMiddle1') ?? hand, head = bone('Head'), arm = bone('RightArm'), fore = bone('RightForeArm');
  if (!hand || !head || !arm || !fore) return null; // another kind of skeleton: the mic stays on the stand
  const up = new THREE.Vector3(0, 1, 0), pole = new THREE.Vector3(), mouth = new THREE.Vector3(), face = new THREE.Vector3(), grip = new THREE.Vector3(), target = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), aim = new THREE.Quaternion();
  let held = 0; // 0 on the stand, 1 in the hand

  return {
    update(dt, clipName) {
      held += ((clipName === 'idle' ? 0 : 1) - held) * Math.min(1, dt * 5);
      const k = held * held * (3 - 2 * held);
      mic.position.copy(restPosition); mic.quaternion.copy(restTurn);
      if (k < 0.001) return;
      head.getWorldQuaternion(q);
      face.set(0, 0, 1).applyQuaternion(q);
      head.getWorldPosition(mouth).addScaledVector(v.set(0, 1, 0).applyQuaternion(q), 0.005).addScaledVector(face, 0.115);
      // the fist belongs this far from the lips, a little lower and to his right
      target.copy(mouth).addScaledVector(face, 0.1).addScaledVector(v.set(-1, 0, 0).applyQuaternion(q), 0.07); target.y -= 0.11;
      hand.getWorldPosition(grip); knuckle.getWorldPosition(v);
      target.add(grip).sub(v.lerp(grip, 0.15)); // aim the palm, not the wrist
      reach(arm, fore, hand, grip.lerp(target, k), pole.set(-0.5, -1, -0.1).applyQuaternion(root.quaternion));
      hand.getWorldPosition(grip).lerp(knuckle.getWorldPosition(v), 0.85);
      aim.setFromUnitVectors(up, v.subVectors(mouth, grip).normalize());
      mic.position.lerp(grip, k); mic.quaternion.slerp(aim, k);
    },
  };
}

// Two drumsticks. They follow the code that plays the drums, or just the hands when a clip does.
export function createSticksProp({ THREE, scene, root, drive }) {
  const sticks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.0095, 0.42, 8).translate(0, 0.12, 0), new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.6 }), 2);
  sticks.frustumCulled = false; sticks.name = 'sticks';
  scene.add(sticks);
  const bone = boneFinder(root), hands = ['Right', 'Left'].map((s) => ({ hand: bone(`${s}Hand`), middle: bone(`${s}HandMiddle1`) })).filter((h) => h.hand && h.middle);
  const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), wrist = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
  return {
    update() {
      hands.forEach(({ hand, middle }, i) => {
        hand.getWorldPosition(wrist); middle.getWorldPosition(p);
        if (drive) v.copy(drive.sticks[i].dir); else v.subVectors(p, wrist).normalize();
        p.lerp(wrist, 0.05); p.y -= 0.02; // inside the closed fingers
        sticks.setMatrixAt(i, m.compose(p, q.setFromUnitVectors(up, v), one));
      });
      sticks.instanceMatrix.needsUpdate = true;
    },
  };
}
