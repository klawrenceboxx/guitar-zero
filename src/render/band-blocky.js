// The band without any model files: blocky-rocker.js in the place of a character that has no .glb. Same shape as the
// members in band.js, and the same microphone, sticks and drumming.
import * as THREE from 'three';
import { createBlockyRocker } from './blocky-rocker.js';
import { boneFinder, reach } from './band-ik.js';

const INTENSITY = { idle: 0, play: 0.45, headbang: 1 };
const FAST = 130; // bpm above which they nod on every second beat

// Puts both hands on the guitar. Its neck points to their right, so the left hand strums.
function holdGuitar({ guitar, group, scale }, root) {
  const bone = boneFinder(group), hand = new THREE.Vector3(), pole = new THREE.Vector3(), turn = new THREE.Quaternion();
  const arms = ['Left', 'Right'].map((s) => [bone(`${s}Arm`), bone(`${s}ForeArm`), bone(`${s}Hand`)]);
  const put = (arm, x, y, z, px, py, pz) => reach(...arm, guitar.localToWorld(hand.set(x, y, z).multiplyScalar(scale)), pole.set(px, py, pz).applyQuaternion(root.getWorldQuaternion(turn)));
  return (beat, play, time) => {
    put(arms[0], 0.13, 0.07 + Math.sin(beat * Math.PI * 4) * 0.05 * play, 0.09, 1, -0.5, -0.5);
    put(arms[1], -0.5 + Math.sin(time * 1.3) * 0.07 * play, -0.07, 0.06, -0.8, -1, -0.2);
  };
}

export function createBlockyMember(config, stage) {
  const { scene } = stage, root = new THREE.Group();
  root.name = config.id;
  root.position.fromArray(config.position);
  root.rotation.y = config.facing;
  const rocker = createBlockyRocker(THREE, root, { height: config.height, ...config.blocky });
  scene.add(root);
  root.updateMatrixWorld(true);
  const drive = config.standIn?.drive?.(rocker.group, root) ?? null; // the drummer
  const props = config.props?.({ THREE, scene, root, stage, drive }) ?? null;
  const hold = rocker.guitar && holdGuitar(rocker, root);
  let current = 'idle', play = 0, intensity = 0, time = 0;

  return {
    id: config.id, root, hips: rocker.hips, blocky: true,
    get current() { return current; },
    update(dt, wanted, bpm, beat) {
      current = wanted; time += dt;
      const k = Math.min(1, dt * 4), b = bpm > FAST ? beat / 2 : beat;
      play += ((wanted === 'idle' ? 0 : 1) - play) * k;
      intensity += (INTENSITY[wanted] - intensity) * k;
      if (drive) drive.update(dt, wanted, beat, bpm);
      else rocker.update(dt, b - Math.floor(b), intensity, play);
      root.updateMatrixWorld(true);
      hold?.(b, play, time);
      props?.update(dt, wanted);
    },
  };
}
