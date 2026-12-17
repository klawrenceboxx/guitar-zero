// The 3D note highway. Its own scene and fixed camera with nothing behind it, drawn over the stage.
// Notes, tails, the board and the fret wires are placed from song time every frame, so they can't drift from the audio.
import * as THREE from 'three';
import { ALONE, aimCamera, riseCamera } from './highway-camera.js';
import { createUniforms } from './highway-shared.js';
import { createRoad } from './highway-road.js';
import { createRings } from './highway-rings.js';
import { createTails } from './highway-tails.js';
import { createNotes } from './highway-notes.js';
import { createFlames } from './highway-flames.js';
import { createSparks } from './highway-sparks.js';
import { createLightning } from './highway-lightning.js';

// How long each flash takes to fade, in ms
const FADE = { hit: 320, miss: 380, strum: 200, surge: 620 };
const TOUCHED = 4000; // ms the highway stays up in the menu after a fret or strum, to try the guitar
const LONG_AGO = -1e9;

// Draws one of everything and wipes it again before it can be seen: compiling alone leaves work for the
// first real draw, which would be a hitch as the highway rises.
function warmUp(gl, scene, camera) {
  scene.traverse(({ geometry }) => { if (geometry?.isInstancedBufferGeometry) geometry.instanceCount ||= 1; });
  gl.render(scene, camera);
  gl.clear();
}

// One road. rail: the player's colour. Two players have one each, see place().
export function createHighway(view, rail) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  let shown = 0; // 0 = below the screen, 1 = in place
  let where = ALONE, size = [1, 1];
  const aim = () => { aimCamera(camera, ...size, where); riseCamera(camera, shown); };
  view.onResize((w, h) => { size = [w, h]; aim(); });

  const u = createUniforms(rail);
  const road = createRoad(scene, u, view.gl);
  createRings(scene, u);
  const tails = createTails(scene, u);
  const notes = createNotes(scene, u);
  createFlames(scene, u);
  const sparks = createSparks(scene, u);
  const lightning = createLightning(scene, u);
  warmUp(view.gl, scene, camera);

  // When each thing last happened, per lane (performance.now ms)
  const at = { hit: new Float64Array(4), miss: new Float64Array(4), strum: new Float64Array(4) };
  const strength = new Float32Array(4); // a perfect flashes harder than a good
  let strayAt, boostAt, touchedAt = LONG_AGO, boosting = false;
  const reset = () => { for (const k in at) at[k].fill(LONG_AGO); strayAt = boostAt = LONG_AGO; };
  reset();

  const left = (since, now, length) => Math.max(0, 1 - Math.max(0, now - since) / length);
  const ease = (from, to, dt, rate) => from + (to - from) * (1 - Math.exp(-dt * rate));

  // In a song the intro decides. Outside one the stage has the screen to itself, until someone touches the guitar.
  function rise({ playing, state, intro, held, now, dt }) {
    if (held.size) touchedAt = now;
    const target = playing ? intro.highway : state === 'idle' && now - touchedAt < TOUCHED ? 1 : 0;
    let to = playing && target >= shown ? target : ease(shown, target, dt, 9);
    if (Math.abs(to - target) < 0.002) to = target;
    if (to === shown) return;
    shown = to;
    riseCamera(camera, shown);
  }

  return {
    scene,
    camera,

    // ALONE or one of SIDE_BY_SIDE
    place(next) { if (next !== where) { where = next; aim(); } },
    // Not playing: away at once
    hide() { shown = 0; scene.visible = false; },

    update(f) {
      const { now, dt, held, beat, playing, game } = f;
      rise(f);
      scene.visible = shown > 0;
      u.uTime.value = now / 1000;
      u.uPulse.value = (1 - beat.phase) ** 2;
      u.uPower.value = ease(u.uPower.value, playing ? 1 : 0.45, dt, 4);
      const boost = playing && !!game?.boost.active;
      if (boost && !boosting) boostAt = now;
      boosting = boost;
      u.uBoost.value = ease(u.uBoost.value, boost ? 1 : 0, dt, 9);
      u.uSurge.value = 1 - left(boostAt, now, FADE.surge);
      tails.update(f);
      for (let i = 0; i < 4; i++) {
        u.uHeld.value[i] = ease(u.uHeld.value[i], held.has(i) ? 1 : 0, dt, 40);
        u.uHit.value[i] = left(at.hit[i], now, FADE.hit) * strength[i];
        u.uMiss.value[i] = left(at.miss[i], now, FADE.miss);
        u.uStrum.value[i] = left(at.strum[i], now, FADE.strum) ** 2;
        u.uBurn.value[i] = ease(u.uBurn.value[i], tails.live[i], dt, tails.live[i] ? 30 : 14);
      }
      u.uStray.value = left(strayAt, now, FADE.miss);
      road.update(f);
      notes.update(f);
      sparks.burn(tails.live, now / 1000, dt);
      lightning.update();
    },

    // Lights the hit line on the held lanes, or all of it with no fret down.
    strum(held, now) {
      touchedAt = now;
      for (let i = 0; i < 4; i++) if (!held.size || held.has(i)) at.strum[i] = now;
    },

    results(results, now) {
      for (const { result, lane, echo } of results) {
        if (echo) continue; // its bad strum already flashed
        if (lane < 0) { strayAt = now; continue; }
        if (result === 'miss') { at.miss[lane] = now; at.hit[lane] = LONG_AGO; continue; }
        at.hit[lane] = now; at.miss[lane] = LONG_AGO;
        strength[lane] = result === 'perfect' ? 1 : 0.65;
        sparks.burst(lane, result, now / 1000);
      }
    },

    clear() { reset(); sparks.clear(); },
  };
}
