// Where everything stands, in metres. x right, y up, z towards the audience; the deck is y = 0.
export const RISER = { y: 0.95, z: -1.62, width: 2.5, depth: 1.9 };
export const KIT = [0, RISER.y, -1.35];
export const MARKS = { // where each musician stands
  guitarist: [-1.95, 0, 0.75],
  singer: [1.95, 0, 0.75],
  drummer: [KIT[0] + 0.05, RISER.y, KIT[2] - 0.86], // on the kit's stool
};
export const TRUSS = { z: -1.6, lampY: 3.83, lampZ: -1.45, lamps: [-3, -1.8, -0.6, 0.6, 1.8, 3] };
export const WALL_Z = -3.6;
export const AMPS = [[-2.95, 0.14], [-2.05, 0.07], [2.05, -0.07], [2.95, -0.14]]; // x, turn
export const AMP_Z = -2.15;
export const SPEAKERS = [[-3.95, 0.24], [3.95, -0.24]];
export const HEADS = [[-3.45, 0, -1.1], [-1.55, 0, -2.9], [1.55, 0, -2.9], [3.45, 0, -1.1]]; // moving heads on the floor
export const MIC_STAND = [1.62, 0, 1.2];
