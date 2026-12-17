// Our printed star: blunt arms around a square hole, like a box seen from above. Used by the poster and the phone.
// Path in a 100 x 100 box, fill rule evenodd.
const point = (r, deg) => [50 + r * Math.sin(deg * Math.PI / 180), 53 - r * Math.cos(deg * Math.PI / 180)].map((v) => v.toFixed(1)).join(' ');
const arms = [0, 72, 144, 216, 288].flatMap((a) => [point(51, a - 5), point(51, a + 5), point(25, a + 36)]);
export const STAR = `M${arms.join('L')}ZM50 41L62 53L50 65L38 53Z`;
