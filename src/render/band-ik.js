// Two-bone reach: turns upper and lower so the end bone lands on a point in the world. No allocations per call.
import * as THREE from 'three';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
const elbow = new THREE.Vector3(), goal = new THREE.Vector3(), start = new THREE.Vector3(), was = new THREE.Vector3(), will = new THREE.Vector3();
const turn = new THREE.Quaternion(), world = new THREE.Quaternion(), parent = new THREE.Quaternion();

// Sets a bone's rotation in world space.
export function setWorldTurn(bone, q) {
  bone.quaternion.copy(bone.parent.getWorldQuaternion(parent).invert().multiply(q));
  bone.updateWorldMatrix(false, true);
}
// Turns a bone so the direction from it to `tip` (a world point) becomes the direction to `to`.
function swing(bone, tip, to) {
  bone.getWorldPosition(start);
  was.subVectors(tip, start).normalize(); will.subVectors(to, start).normalize();
  turn.setFromUnitVectors(was, will);
  setWorldTurn(bone, turn.multiply(bone.getWorldQuaternion(world)));
}
// pole: world direction the elbow or knee points to
export function reach(upper, lower, end, target, pole) {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(a); lower.getWorldPosition(b); end.getWorldPosition(c);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  dir.subVectors(target, a);
  const d = Math.min(dir.length(), (l1 + l2) * 0.995); dir.normalize();
  goal.copy(a).addScaledVector(dir, d);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  side.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  elbow.copy(a).addScaledVector(dir, along).addScaledVector(side, out);
  swing(upper, b, elbow);
  swing(lower, end.getWorldPosition(c), goal);
}
export const boneFinder = (root) => {
  const all = [];
  root.traverse((o) => { if (o.isBone) all.push(o); });
  return (name) => all.find((x) => x.name.endsWith(name)) ?? null;
};
