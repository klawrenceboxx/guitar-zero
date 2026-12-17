// Game screen entry point: wires controllers -> engine -> renderers. No game logic here.
import * as audio from './audio.js';
import { createEngine } from './engine.js';
import { PLAYERS } from './players.js';
import { connectPhones } from './controller/phone.js';
import { listenKeyboard } from './controller/keyboard.js';
import { createRenderer } from './render/renderer.js';
import { beatAt } from './render/beat.js';
import { createStage } from './render/stage.js';
import { createHighway } from './render/highway.js';
import { ALONE, SIDE_BY_SIDE } from './render/highway-camera.js';
import { createHud } from './render/hud.js';
import { createResults, summarizeRun } from './render/results.js';
import { introAt } from './render/intro.js';

const LOAD_LIMIT = 30000; // ms. A broken model must not keep the game from starting.

let seats = []; // slots with a phone in them
let songs = [];
let resultsUp = false;
let ready = false; // stage models and textures are in

const view = createRenderer(document.getElementById('game'));
const stage = createStage(view);
const highways = PLAYERS.map((p) => createHighway(view, p.color)); // by seat
const placeOf = (i) => (engine.players.length > 1 ? SIDE_BY_SIDE[i] : ALONE);

function refresh() {
  const { players, state } = engine, duo = players.length > 1;
  highways.forEach((h, seat) => { if (!players.some((p) => p.seat === seat)) h.hide(); });
  players.forEach((p, i) => {
    highways[p.seat].place(placeOf(i));
    phones.sendRole(p.seat, duo ? { part: p.part } : {});
  });
  hud.update(engine, seats, ready);
  if ((state === 'done') === resultsUp) return;
  resultsUp = state === 'done';
  const run = resultsUp ? summarizeRun(engine) : null;
  if (run) results.show(run); else results.hide();
  PLAYERS.forEach((_, seat) => phones.sendSummary(seat, run?.players.find((p) => p.seat === seat) ?? null));
}

const engine = createEngine({
  onChange: refresh,
  onSong: () => { highways.forEach((h) => h.clear()); hud.clear(); stage.clear(); },
  onResults: (judged, { seat }) => {
    highways[seat].results(judged, performance.now());
    hud.results(judged, seat);
    phones.sendResults(seat, judged); // one message per batch
  },
});
const start = () => { if (engine.paused) engine.resume(); else if (ready) engine.start(); };
const togglePause = () => (engine.paused && !engine.resumeIn ? engine.resume() : engine.pause());
const hud = createHud({
  onStart: start,
  onCalibrate: engine.calibrate,
  onSong: (id) => engine.setSong(songs.find((s) => s.id === id)),
  onMode: engine.setMode,
  onNoFail: engine.setNoFail,
  onPause: engine.pause,
  onResume: engine.resume,
  onRestart: engine.restart,
  onQuit: engine.cancel,
});
const results = createResults({ onAgain: start, onMenu: engine.cancel });

// No seat = the keyboard, it plays for the first player
const strum = (seat = engine.players[0].seat) => {
  const player = engine.players.find((p) => p.seat === seat);
  if (player) highways[seat].strum(player.held, performance.now());
  engine.strum(seat);
};
const phones = connectPhones({
  onRoom: hud.room,
  onPhones: (taken, left) => {
    seats = taken;
    if (left !== null) engine.releaseAll(left); // its "fret up" will never arrive
    engine.setSeats(seats);
    refresh();
  },
  onFret: engine.fret,
  onStrum: strum,
  onBoost: engine.boost,
  onAgain: start,
});
listenKeyboard({ onFret: engine.fret, onStrum: () => strum(), onBoost: () => engine.boost(), onStart: start, onPause: togglePause, onCancel: engine.cancel, onRelease: () => engine.releaseAll() });

// Drawing stops in a hidden tab, so stop the clock and music too. A paused song stays paused.
document.addEventListener('visibilitychange', () => (document.hidden ? audio.pause() : engine.paused || audio.resume()));

async function loadSongs() {
  songs = await (await fetch('/songs/songs.json', { cache: 'no-cache' })).json();
  engine.setSong(songs[0]);
  for (const s of songs) hud.addSong(s, await audio.songExists(s));
}
loadSongs();
refresh();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const { playing, t } = engine.update(now);
  const { state, song, beats, game, players, paused, resumeIn } = engine;
  const beat = beatAt(song, playing ? beats : null, t);
  const intro = introAt(playing, t, engine.intro);
  const f = { state, playing, t, now, dt, beat, song, beats, game, players, intro, paused, resumeIn };
  stage.update(f);
  for (const { seat, game, held } of players) {
    highways[seat].update({ ...f, game, held });
    phones.sendBoost(seat, playing ? game.boost : null); // only sends when it changes
  }
  hud.draw(f);
  view.render([stage, ...players.map((p) => highways[p.seat])]);
  requestAnimationFrame(frame);
}
// No frame is drawn before the models and their textures are ready.
Promise.race([Promise.resolve(stage.ready).catch((err) => console.error('Stage failed to load:', err)), new Promise((r) => setTimeout(r, LOAD_LIMIT))])
  .then(() => { ready = true; refresh(); requestAnimationFrame(frame); });
