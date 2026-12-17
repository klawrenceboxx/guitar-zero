// The camera positions. Written for 16:9 with the highway in the middle and the gauges in the bottom corners.
// from / to: where the camera starts and where it has slowly drifted to. look: the point it aims at.
// shift: moves the picture without turning the camera (1 = half a screen), x right, y up.
import { MARKS } from './stage-layout.js';

const [gx, , gz] = MARKS.guitarist, [sx, , sz] = MARKS.singer, [dx, dy, dz] = MARKS.drummer;

// follow: who the aim drifts along with, so a musician who walks stays in the picture.
export const SHOT_VIEWS = {
  intro: { from: [0, 2.2, 13], to: [0, 1.5, 9], look: [0, 1.75, -1], lookTo: [0, 1.5, -1], fov: 33, shift: [0, 0.06] },
  wide: { from: [0, 1.5, 9], to: [0.2, 1.45, 8.6], look: [0, 1.5, -1], fov: 33, shift: [0, 0.06] },
  guitarist: { from: [gx + 0.85, 1.3, gz + 2.9], to: [gx + 0.6, 1.27, gz + 2.65], look: [gx, 1.25, gz], fov: 30, shift: [-0.5, 0.14], follow: 'guitarist' },
  hands: { from: [gx + 0.5, 1.3, gz + 1.8], to: [gx + 0.3, 1.25, gz + 1.7], look: [gx + 0.12, 1.12, gz], fov: 33, shift: [-0.48, 0.16], follow: 'guitarist' },
  singer: { from: [sx - 0.85, 1.35, sz + 2.8], to: [sx - 0.6, 1.3, sz + 2.55], look: [sx, 1.35, sz], fov: 30, shift: [0.52, 0.16], follow: 'singer' },
  drummer: { from: [dx + 0.25, dy + 1.65, dz + 3.3], to: [dx + 0.05, dy + 1.55, dz + 3.1], look: [dx, dy + 0.95, dz], fov: 32, shift: [0.46, 0.3] },
  crowd: { from: [-0.3, 0.4, 7.6], to: [0.15, 0.45, 7.4], look: [0, 1.5, 0], fov: 36, shift: [0, -0.02] },
  side: { from: [3.3, 1.5, 4.9], to: [2.9, 1.5, 5.1], look: [0, 1.5, -1], fov: 38, shift: [0.1, 0.1] },
  idle: { from: [0, 1.6, 9.2], to: [0, 1.6, 9.2], look: [0, 1.55, -1], fov: 34, shift: [0, 0.04], sway: 0.8 },
};

// Two players: a road left and right, so the subject moves to the middle, up above the horizon of the roads.
export const DUO_VIEWS = Object.fromEntries(Object.entries(SHOT_VIEWS).map(([name, view]) => [name, { ...view, ...{
  intro: { fov: 37, shift: [0, 0.3] },
  wide: { fov: 37, shift: [0, 0.3] },
  guitarist: { fov: 40, shift: [0, 0.38] },
  hands: { fov: 42, shift: [0, 0.34] },
  singer: { fov: 41, shift: [0, 0.31] },
  drummer: { fov: 40, shift: [0, 0.42] },
  crowd: { fov: 42, shift: [0, 0.24] },
  side: { fov: 43, shift: [0, 0.3] },
}[name] }]));
