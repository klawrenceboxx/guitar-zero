// The venue, the band and the camera director, drawn behind the highway. Only reads the frame view, see screen.js.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBand } from './band.js';
import { createVenue } from './stage-venue.js';
import { createNeon } from './stage-neon.js';
import { createLights } from './stage-lights.js';
import { createCrowd } from './stage-crowd.js';
import { loadProps } from './stage-props.js';
import { createDirector } from './camera.js';
import { SHOT_VIEWS } from './camera-shots.js';
import { createTitleCard } from './title-card.js';

// Colour pairs the rig moves through, one step every 16 beats. Pink and blue, always.
const PALETTE = [[0xff2d78, 0x22a7ff], [0x2a6bff, 0xff3fa4], [0xff2f9a, 0x6a4cff], [0x18b4ff, 0xff4470]].map((p) => p.map((c) => new THREE.Color(c)));
const BOOST = [new THREE.Color(0xa9d4ff), new THREE.Color(0x5aa2ff)], RED = [new THREE.Color(0xd01414), new THREE.Color(0x7a0f0a)];
const STREAK = 50, CHEER = 2.6; // a cheer every 50 notes, seconds it lasts
const REST = { state: 'idle', playing: false, t: 0, now: 0, dt: 0.016, beat: { index: 0, phase: 0, bpm: 120 }, song: null, beats: null, game: null, players: [], intro: null };

const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, rate * dt);

export function createStage(view) {
  const { gl } = view;
  let parts = null, band = null;
  const spot = new THREE.Vector3();
  const where = (id) => { const m = band?.members.find((x) => x.id === id); return m?.hips ? spot.setFromMatrixPosition(m.hips.matrixWorld) : null; };
  const scene = new THREE.Scene(), director = createDirector(view, where), card = createTitleCard();

  // What the stage feels. Venue, lights and crowd move on these and nothing else.
  const mood = {
    live: 0, boost: 0, red: 0, energy: 0.3, cheer: 0, // 0-1, smoothed
    kick: 0, // 1 on the beat, then falling to 0
    flicker: 1, // 1, dropping at random while the song goes badly
    beat: 0, // beats since the song started
    time: 0, clock: 0, // seconds. `time` runs faster with more energy
    a: PALETTE[0][0].clone(), b: PALETTE[0][1].clone(), // the two colours right now
  };
  const live = { boost: false, red: false }; // what the director wants to know
  let cheerUntil = -1, combo = 0;

  function update(f) {
    card.update(f);
    if (!parts) return;
    const { dt, game, beat } = f;
    const playing = f.playing, over = f.state === 'done' && !!game;
    band.update(f);
    const red = playing ? band.red : over && game.rock < 1 / 3, boosted = playing && !!game?.boost.active;
    const streak = playing && game ? Math.min(1, game.combo / 30) : 0;
    mood.clock += dt;
    if (playing && game) { // combo just passed a multiple of 50
      if (game.combo > combo && Math.floor(game.combo / STREAK) > Math.floor(combo / STREAK)) cheerUntil = mood.clock + CHEER;
      combo = game.combo;
    }
    mood.live = ease(mood.live, playing && f.t > -1 ? 1 : 0, 2.5, dt);
    mood.boost = ease(mood.boost, boosted && !red ? 1 : 0, 6, dt);
    mood.red = ease(mood.red, red ? 1 : 0, 2.5, dt);
    mood.cheer = ease(mood.cheer, !red && (boosted || over || mood.clock < cheerUntil) ? 1 : 0, 4, dt);
    mood.energy = ease(mood.energy, Math.max(0.05, 0.3 + mood.live * (0.28 + streak * 0.22 + mood.boost * 0.3) + (over && !red ? 0.4 : 0) - mood.red * 0.4), 3, dt);
    mood.beat = playing ? beat.index + beat.phase : mood.beat + dt * (over ? 2 : 1); // between songs the lights idle slowly
    mood.kick = playing ? Math.exp(-5 * beat.phase) * (beat.index % 2 ? 0.75 : 1) : 0.25 + 0.15 * Math.sin(mood.beat * 0.8);
    mood.time += dt * (0.4 + mood.energy);
    const c = mood.clock; // a lamp with a bad contact
    mood.flicker = 1 - mood.red * (0.22 + (Math.sin(c * 23) * Math.sin(c * 7.3) * Math.sin(c * 3.1) > 0.12 ? 0.5 : 0));

    const n = PALETTE.length, pair = red ? RED : boosted ? BOOST : PALETTE[playing ? ((Math.floor(mood.beat / 16) % n) + n) % n : 0];
    mood.a.lerp(pair[0], Math.min(1, dt * 4));
    mood.b.lerp(pair[1], Math.min(1, dt * 4));

    live.boost = boosted; live.red = red;
    director.update(f, live);
    band.cull(director.camera);
    parts.neon.update(mood);
    parts.venue.update(mood, band.members);
    parts.lights.update(mood);
    parts.crowd.update(mood, director.shot === 'crowd');
  }

  // Resolves once the models are in and every texture and shader is on the GPU, for every shot.
  async function load() {
    const props = await loadProps(scene);
    band = createBand(scene, props);
    await band.ready;
    const neon = createNeon(scene);
    parts = { neon, venue: createVenue(scene, props.planks, neon.level), lights: createLights(scene, props), crowd: createCrowd(scene) };

    const pmrem = new THREE.PMREMGenerator(gl), room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture; // something for the guitar and the metal to reflect
    scene.environmentIntensity = 0.2;
    room.dispose(); pmrem.dispose();
    const upload = (value) => { if (value?.isTexture && value.image) gl.initTexture(value); };
    scene.traverse((o) => {
      for (const m of o.material ? [].concat(o.material) : []) {
        Object.values(m).forEach(upload);
        Object.values(m.uniforms ?? {}).forEach((u) => upload(u.value));
      }
    });
    update(REST);
    await gl.compileAsync(scene, director.camera);
    const target = new THREE.WebGLRenderTarget(64, 36); // draw every shot once, so no cut has a first-time hitch
    gl.setRenderTarget(target);
    band.showAll();
    for (const name of Object.keys(SHOT_VIEWS)) { director.pose(name); gl.render(scene, director.camera); }
    gl.setRenderTarget(null); target.dispose();
    update(REST);
  }

  return {
    scene, camera: director.camera, ready: load(), update, director,
    results() {}, // streaks and boosts are read from the game every frame
    clear() { cheerUntil = -1; combo = 0; director.clear(); },
    get band() { return band; }, mood, // for tests
  };
}
