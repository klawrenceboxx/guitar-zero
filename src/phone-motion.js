// Motion maths, no DOM. Works in device axes: x to the phone's right edge, y to its camera end, z out of
// the glass. These don't turn with the page. No orientation API is used anywhere.
const G = 9.81;

// iOS reports accelerationIncludingGravity with the opposite sign to Android (and the spec). Nothing in
// the event says which one it is, so this goes by the browser's name. UNTESTED on real phones.
export const isIOS = (nav) => /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

// devicemotion event -> { x, y, z, clean, spin }, or null without data. x/y/z point up, away from the ground.
// clean: the phone could take its own shaking out. spin: rotation speed in deg/s, null without a gyroscope.
export function readMotion({ accelerationIncludingGravity: g, acceleration: a, rotationRate: r }, ios) {
  if (typeof g?.x !== 'number' || typeof g.y !== 'number' || typeof g.z !== 'number') return null;
  const clean = typeof a?.x === 'number' && typeof a.y === 'number' && typeof a.z === 'number';
  const sign = ios ? -1 : 1;
  const up = (axis) => sign * (g[axis] - (clean ? a[axis] : 0));
  const spin = typeof r?.alpha === 'number' ? Math.hypot(r.alpha, r.beta ?? 0, r.gamma ?? 0) : null;
  return { x: up('x'), y: up('y'), z: up('z'), clean, spin };
}

// Finds a quick upward tilt of the neck (the phone's long axis). sample(motion, ms) returns
// { angle, rise, fired }: degrees above level, degrees gained in the last 300 ms, and the trigger.
export function createTiltDetector({ degrees = 35, within = 300, cooldown = 1000 } = {}) {
  let up = null, last = 0, turned = 0, firedAt = -Infinity;
  let recent = []; // { t, angle, turned }
  let state = { angle: 0, rise: 0, fired: false };
  return {
    sample(m, t) {
      state = { ...state, fired: false };
      const size = Math.hypot(m.x, m.y, m.z);
      if (size < G * 0.5 || (!m.clean && size > G * 1.6)) return state; // falling or shaken hard, the direction means nothing
      const dt = t - last;
      last = t;
      if (!up || dt > 250) { up = { x: m.x, y: m.y, z: m.z }; recent = []; }
      const k = 1 - Math.exp(-dt / (m.clean ? 15 : 50)); // light smoothing, more while shaking is still in the data
      for (const axis of ['x', 'y', 'z']) up[axis] += (m[axis] - up[axis]) * k;
      const angle = Math.atan2(up.y, Math.hypot(up.x, up.z)) * 180 / Math.PI;
      turned += (m.spin ?? 0) * Math.min(dt, 250) / 1000;
      recent = recent.filter((r) => t - r.t <= within);
      recent.push({ t, angle, turned });
      const low = recent.reduce((a, b) => (b.angle < a.angle ? b : a));
      const rise = angle - low.angle;
      // A shake can fake the angle but not the rotation: the gyroscope has to agree
      const real = m.spin === null || turned - low.turned >= rise * 0.6;
      const fired = rise > degrees && real && t - firedAt >= cooldown;
      if (fired) { firedAt = t; recent = []; }
      return state = { angle, rise, fired };
    },
  };
}

// For landscape pages: which side of the page is the camera end? On a page that turned with the phone,
// the long edge that points up tells. Flat phone or no data: keep the last answer, 'left' at first.
export function createEndFinder() {
  let end = 'left', known = false, up = null, against = null;
  const side = () => (up.x > 0 ? 'left' : 'right');
  return {
    get end() { return end; },
    // Call when the page turns to landscape.
    decide() {
      if (up && Math.abs(up.x) > 2.5) { end = side(); known = true; }
      against = null;
      return end;
    },
    // Every motion event. After the first answer it only changes its mind if the phone is clearly the
    // other way round for a while (a page can go from one landscape to the other without a resize).
    sample(m, t) {
      up = m;
      if (Math.abs(m.x) < 6) { against = null; return end; }
      if (side() === end) { known = true; against = null; return end; }
      against ??= t;
      if (!known || t - against > 600) { end = side(); known = true; against = null; }
      return end;
    },
  };
}
