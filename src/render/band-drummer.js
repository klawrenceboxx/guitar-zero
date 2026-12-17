// Plays the drums without an animation clip: the sticks follow a beat, arms and legs reach for them.
// Right hand on the hi-hat, left hand on the snare, right foot on the kick, a crash every eight beats.
import * as THREE from 'three';
import { boneFinder, reach, setWorldTurn } from './band-ik.js';
import { KIT } from './stage-layout.js';

const onKit = (x, y, z) => new THREE.Vector3(x + KIT[0], y + KIT[1], z + KIT[2]);
const HAT = onKit(-0.6, 0.965, -0.44), SNARE = onKit(-0.29, 0.705, -0.5), CRASH = onKit(-0.46, 1.27, -0.06), RIDE = onKit(0.52, 1.19, -0.12), TOM = onKit(0.17, 0.9, -0.12);
const SEAT = 0.645; // hips above the riser
const STICK = 0.33; // hand to tip
const FEET = { Right: onKit(0, 0.1, -0.36), Left: onKit(0.4, 0.1, -0.4) };
const KNEES = { Right: new THREE.Vector3(-0.35, 0.8, 1), Left: new THREE.Vector3(0.6, 0.8, 1) };
const FAST = 110; // bpm above which he plays every second beat of the song
const wrap = (x, n) => ((x % n) + n) % n;

// What a hand does around beat b: from one drum to the next (u 0-1 on the way), lifting the stick in between.
function rightHand(b, wild, out) { // eighths on the hats, crashes when it gets wild
  const step = wild ? 1 : 0.5, at = Math.floor(b / step) * step, drum = (x) => (wild || wrap(x, 8) === 0 ? CRASH : HAT);
  out.from = drum(at); out.to = drum(at + step); out.u = (b - at) / step; out.lift = wild ? 0.3 : 0.1;
}
function leftHand(b, wild, out) { // the snare on 2 and 4, a fill at the end of every fourth bar
  if (wrap(Math.floor(b / 4), 4) === 3 && wrap(b, 4) >= 3) {
    const n = Math.floor(wrap(b, 4) * 2) - 6; // 0, 1
    out.from = n ? TOM : SNARE; out.to = n ? RIDE : TOM; out.u = wrap(b * 2, 1); out.lift = 0.14;
    return;
  }
  const at = Math.floor((b - 1) / 2) * 2 + 1;
  out.from = wrap(b, 16) < 1 ? RIDE : SNARE; out.to = SNARE; out.u = (b - at) / 2; out.lift = wild ? 0.42 : 0.28;
}

// model: the character, on the stool. → { update(dt, clip, beat, bpm), sticks }
export function createDrumming(model, root) {
  const bone = boneFinder(model), B = {};
  for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']) B[n] = bone(n);
  const sides = ['Right', 'Left'].map((s) => ({
    s, arm: bone(`${s}Arm`), fore: bone(`${s}ForeArm`), hand: bone(`${s}Hand`), middle: bone(`${s}HandMiddle1`), thigh: bone(`${s}UpLeg`), shin: bone(`${s}Leg`), foot: bone(`${s}Foot`),
    rest: new THREE.Quaternion(), toe: new THREE.Quaternion(), along: new THREE.Vector3(), tip: new THREE.Vector3(), dir: new THREE.Vector3(),
    hit: { from: SNARE, to: SNARE, u: 0, lift: 0 }, elbow: new THREE.Vector3(s === 'Right' ? -0.9 : 0.9, -0.5, -0.55),
  }));
  root.updateMatrixWorld(true);
  const limbs = [];
  for (const h of sides) { // hands and feet as they are in the rest pose, to turn them later. Fingers close around the stick.
    h.hand.getWorldQuaternion(h.rest); h.foot.getWorldQuaternion(h.toe);
    h.along.subVectors(h.middle.getWorldPosition(new THREE.Vector3()), h.hand.getWorldPosition(new THREE.Vector3())).normalize();
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (const n of [1, 2, 3]) bone(`${h.s}Hand${f}${n}`)?.rotateX(n === 1 ? 1.1 : 1.45);
    bone(`${h.s}HandThumb2`)?.rotateX(0.4);
    for (const b of [h.arm, h.fore, h.thigh, h.shin]) limbs.push([b, b.quaternion.clone()]);
  }
  const base = {}; for (const n in B) base[n] = B[n].quaternion.clone();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), wrist = new THREE.Vector3(), lap = new THREE.Vector3();
  const lean = (n, x, y, z) => B[n].quaternion.copy(base[n]).multiply(q.setFromEuler(e.set(x, y, z)));
  let play = 0, wild = 0, time = 0, fold = 1;

  return {
    sticks: sides, // .dir = where each stick points, for createSticksProp
    update(dt, clip, beat, bpm) {
      time += dt;
      const ease = (a, b, rate) => a + (b - a) * Math.min(1, rate * dt), sin = Math.sin, PI = Math.PI;
      play = ease(play, clip === 'idle' ? 0 : 1, 4); wild = ease(wild, clip === 'headbang' ? 1 : 0, 3);
      if (bpm > FAST * 1.08) fold = 0.5; else if (bpm < FAST * 0.92) fold = 1;
      const b = beat * fold, big = clip === 'headbang', hit = Math.exp(-4.5 * wrap(b, 1)), breath = sin(time * 1.6) * 0.015;
      const nod = play * (hit * (0.14 + wild * 0.42) - wild * 0.12);
      B.Hips.parent.worldToLocal(root.localToWorld(B.Hips.position.set(0, SEAT - hit * 0.012 * play, 0))); // converted models hang lower or higher in their file
      lean('Hips', 0.02, sin(b * PI / 2) * 0.05 * play, 0);
      lean('Spine', 0.09 + breath + (1 - play) * 0.14, 0, 0);
      lean('Spine1', 0.06 + nod * 0.25, sin(b * PI / 2) * 0.08 * play, sin(b * PI) * 0.03 * play);
      lean('Spine2', 0.03 + nod * 0.2, 0, 0);
      lean('Neck', 0.04 + nod * 0.5, 0, 0);
      lean('Head', -0.12 + nod + (1 - play) * 0.3, (sin(b * PI / 4) * 0.22 - 0.1) * play * (1 - wild * 0.7), sin(b * PI / 2) * 0.06 * play);
      for (const [limb, rest] of limbs) limb.quaternion.copy(rest); // reach() starts from the same pose every frame
      B.Hips.updateWorldMatrix(true, true);

      for (const h of sides) {
        const right = h.s === 'Right';
        (right ? rightHand : leftHand)(b, big, h.hit);
        const { from, to, lift } = h.hit, u = Math.min(1, Math.max(0, h.hit.u)), arc = 1 - (2 * u ** 1.6 - 1) ** 2; // up slowly, down fast
        h.tip.lerpVectors(from, to, u * u * (3 - 2 * u)); h.tip.y += lift * arc; h.tip.z -= lift * arc * 0.35;
        // between songs the sticks rest over the legs
        lap.set(root.position.x + (right ? -0.16 : 0.16), root.position.y + 0.72 + breath, root.position.z + 0.6);
        h.tip.lerp(lap, 1 - play);
        h.arm.getWorldPosition(v);
        h.dir.subVectors(h.tip, v); h.dir.y = 0; h.dir.normalize(); // forward, pointing down at the hit and up in the swing
        h.dir.y = -0.28 + arc * lift * 3 * play; h.dir.normalize();
        wrist.copy(h.tip).addScaledVector(h.dir, -STICK - 0.07);
        reach(h.arm, h.fore, h.hand, wrist, h.elbow);
        setWorldTurn(h.hand, q.setFromUnitVectors(h.along, h.dir).multiply(h.rest)); // palm down, knuckles along the stick
        // feet on the pedals, the right one kicks on 1 and 3
        const up = right ? (1 - hit) * 0.045 * play * (wrap(Math.floor(b), 2) ? 1 : 0.4) : 0.02 * hit * play;
        v.copy(FEET[h.s]); v.y += up;
        reach(h.thigh, h.shin, h.foot, v, KNEES[h.s]);
        setWorldTurn(h.foot, q.setFromEuler(e.set(-0.12 + up * 3, right ? 0 : 0.3, 0)).multiply(h.toe));
      }
    },
  };
}
