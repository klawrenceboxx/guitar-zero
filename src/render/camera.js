// The camera director: the dolly in the intro, then cuts and moves between the shots on bar lines.
import * as THREE from 'three';
import { SHOTS, buildBars, createEditor } from './camera-plan.js';
import { DUO_VIEWS, SHOT_VIEWS } from './camera-shots.js';
import { MARKS } from './stage-layout.js';

export { SHOTS };
const MIN_ASPECT = 1.72; // narrower windows widen the view, so nobody leaves the picture
const EASE = 2.2, DRIFT = 11; // seconds of a glide between shots, and how slowly a shot drifts
const DOLLY_END = -3; // song time the intro's dolly arrives, the highway is up by then
const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

// One camera state: position, aim, fov, shift. Plain numbers, reused.
const makePose = () => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 35, shift: new THREE.Vector2() });
function mix(out, a, b, k) {
  out.pos.lerpVectors(a.pos, b.pos, k); out.look.lerpVectors(a.look, b.look, k);
  out.fov = a.fov + (b.fov - a.fov) * k; out.shift.lerpVectors(a.shift, b.shift, k);
}

// where(id) → world position of that musician's hips, or null
export function createDirector(view, where = () => null) {
  const camera = new THREE.PerspectiveCamera(35, 1, 0.12, 60), pose = makePose(), other = makePose();
  let aspect = 16 / 9, views = SHOT_VIEWS;
  view.onResize((w, h) => { aspect = w / h; });

  let shot = 'idle', time = 0, previous = null, previousTime = 0, blend = 1; // blend: 0-1 of a glide from `previous`
  let bars = [], editor = null, next = 0, planned = null, forced = null, dolly = 0;

  function go(name, ease = false) {
    if (name === shot) return;
    previous = ease ? shot : null; previousTime = time; blend = ease ? 0 : 1;
    shot = name; time = 0;
  }

  const v3 = new THREE.Vector3(), mark = new THREE.Vector3();
  function read(out, name, t) {
    const v = views[name], u = name === 'intro' ? dolly : 1 - Math.exp(-t / DRIFT);
    out.pos.fromArray(v.from).lerp(v3.fromArray(v.to), u);
    if (v.sway) out.pos.x += Math.sin(t * 0.12) * v.sway;
    out.look.fromArray(v.look);
    if (v.lookTo) out.look.lerp(v3.fromArray(v.lookTo), u);
    if (v.follow) { out.look.x += drift[v.follow].x; out.look.z += drift[v.follow].z; out.pos.addScaledVector(drift[v.follow], 0.6); }
    out.fov = v.fov; out.shift.fromArray(v.shift);
  }

  function apply() {
    camera.position.copy(pose.pos);
    camera.lookAt(pose.look);
    camera.aspect = aspect;
    camera.fov = Math.atan(Math.tan(pose.fov * Math.PI / 360) * Math.max(1, MIN_ASPECT / aspect)) * 360 / Math.PI;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] = -pose.shift.x; // lens shift
    camera.projectionMatrix.elements[9] = -pose.shift.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  const drift = { guitarist: new THREE.Vector3(), singer: new THREE.Vector3() }; // how far they are from their mark, smoothed
  function track(dt) {
    for (const id in drift) {
      const p = where(id);
      if (p) drift[id].lerp(v3.copy(p).sub(mark.fromArray(MARKS[id])).setY(0), Math.min(1, dt * 1.2));
    }
  }

  // live: { boost, red }
  function update(f, live) {
    track(f.dt);
    views = f.playing && f.players?.length > 1 ? DUO_VIEWS : SHOT_VIEWS;
    time += f.dt; previousTime += f.dt; blend = Math.min(1, blend + f.dt / EASE);
    if (f.playing && f.game) {
      if (planned !== f.game) { // a new run: read its notes once
        planned = f.game; bars = buildBars({ notes: f.game.notes, song: f.song, beats: f.beats }); editor = createEditor(bars); next = 0;
        go(f.intro?.card ? 'intro' : 'wide');
      }
      if (shot === 'intro') { // ends where the wide shot starts, so there is no seam
        const length = f.intro.cardTime - f.t;
        dolly = smooth((f.t + length) / (length + DOLLY_END));
        if (f.t >= DOLLY_END) go('wide');
      }
      while (next < bars.length && bars[next].t <= f.t) {
        const cut = editor.bar(next++, live);
        if (cut) go(cut.shot, cut.ease);
      }
    } else {
      planned = null;
      go(f.state === 'done' ? 'wide' : 'idle', f.state !== 'done');
    }
    if (forced) read(pose, forced, time);
    else {
      read(pose, shot, time);
      if (blend < 1 && previous) { read(other, previous, previousTime); mix(pose, other, pose, smooth(blend)); }
    }
    apply();
  }

  return {
    camera, update, shots: SHOTS,
    get shot() { return forced ?? shot; },
    get bars() { return bars; },
    force(name) { forced = name && SHOT_VIEWS[name] ? name : null; time = 0; }, // hold one shot, for screenshots. null = back to normal
    pose(name) { read(pose, name, 0); apply(); }, // aim without changing anything else, to warm up every shot
    clear() { planned = null; },
  };
}
