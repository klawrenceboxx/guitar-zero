// Where the highway sits on screen. Units: one lane = 1 wide, the hit line is z = 0, notes come from -z.
// The HUD uses the same maths to put pop-ups under the right lane.
import * as THREE from 'three';

export const LEAD = 2; // seconds a note is visible before the hit line
export const LENGTH = 18; // how far the highway reaches
export const SPEED = LENGTH / LEAD; // units per second
export const RING_Y = 0.08; // height of the ring centres and the note centres
export const laneX = (lane) => lane - 1.5;

const ASPECT = 16 / 9; // narrower windows zoom out, so the sides always have room for the gauges
const TAN = 0.364; // tan of half the vertical field of view, at 16:9 and wider
const HEIGHT = 3.93, BACK = 8.4; // camera position
const HIT = 0.64; // the hit line is this far below the screen centre (1 = bottom edge)

// Where a road stands: x = its middle (-1 left edge of the screen, 1 right edge), scale 1 = alone on the screen.
export const ALONE = { x: 0, scale: 1 };
export const SIDE_BY_SIDE = [{ x: -0.385, scale: 0.68 }, { x: 0.385, scale: 0.68 }];

export function aimCamera(camera, w, h, place = ALONE) {
  camera.userData.place = place;
  const tan = TAN * Math.max(1, ASPECT / (w / h));
  camera.fov = THREE.MathUtils.radToDeg(Math.atan(tan) * 2);
  camera.aspect = w / h;
  camera.near = 0.5; camera.far = 60;
  camera.position.set(0, HEIGHT, BACK);
  camera.rotation.set(Math.atan(HIT * tan) - Math.atan(HEIGHT / BACK), 0, 0); // keeps the hit line at the same height
  riseCamera(camera, 1);
}

// The highway swings up into place: shown 0 = completely below the screen, 1 = where it is played.
// Part of it is a plain shift of the picture, so it is gone for certain at 0, at any window size.
export function riseCamera(camera, shown) {
  const away = 1 - shown;
  camera.position.y = HEIGHT + away * 3.2;
  camera.updateProjectionMatrix();
  const { x, scale } = camera.userData.place, e = camera.projectionMatrix.elements;
  e[0] *= scale; e[5] *= scale; // smaller round the hit line, so that stays at the same height
  e[8] = e[8] * scale - x;
  e[9] = e[9] * scale + HIT * (1 - scale) + away * 1.35;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
}

// Ring centre in CSS pixels.
export function ringOnScreen(lane, w, h, place) {
  const camera = new THREE.PerspectiveCamera();
  aimCamera(camera, w, h, place);
  const p = new THREE.Vector3(laneX(lane), RING_Y, 0).project(camera);
  return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h };
}
