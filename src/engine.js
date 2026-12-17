// The game's state machine, no DOM: pairing-independent flow, song clock, calibration, judging, for one or two players.
// Interface is documented in CLAUDE.md. Renderers read the public fields, never write them.
import { Game, createMeter } from './game.js';
import { PLAYERS, combineGames, partsOf } from './players.js';
import * as audio from './audio.js';
import { FULL, SHORT } from './render/intro.js';
import { Calibration, BEAT as CLICK, loadOffset, saveOffset } from './calibration.js';

const RESUME = 3000; // ms of 3-2-1 after a pause, to pick the phone up again
const NO_FAIL_KEY = 'gh-no-fail', MODE_KEY = 'gh-mode';
const STEMS = ['guitar', 'bass']; // what a miss turns down: the first player's, the second player's

// onChange(): state, notice or calibration progress changed. onSong(): a new run is starting.
// onResults(results, player): judged notes of one player, [{ result, lane, echo? }].
export function createEngine({ onChange, onSong, onResults }) {
  // One per slot. Who of them plays is engine.players. offset: seconds a strum arrives late, null = never calibrated.
  const everyone = PLAYERS.map((_, seat) => ({ seat, part: 'lead', held: new Set(), game: null, offset: loadOffset(seat) }));
  let seats = []; // slots with a phone in them
  let startAt = 0; // audio clock at song time 0 (or at the first calibration click)
  let sound = null; // what is playing: the song or the metronome, both { stop() }
  let calib = null; // player -> their Calibration, while it runs
  let calibThenPlay = false;
  let resumeAt = null; // performance.now() ms when the countdown after a pause ends
  let lastPlayed = null; // song id, a replay gets the short intro

  // The one song clock, in seconds, read from the audio clock. Notes scroll on songTime;
  // hits are judged on hitTime, which takes the player's calibrated lag back out.
  const songTime = () => audio.now() - startAt;
  const hitTime = (player) => songTime() - (player.offset ?? 0);
  // No seat = the keyboard, which plays for the first player. Undefined for a phone that joined during a song.
  const at = (seat) => (seat === undefined ? engine.players[0] : engine.players.find((p) => p.seat === seat));
  const idle = () => engine.state === 'idle' || engine.state === 'done';

  // Who plays, and what. Fixed while a song runs.
  function lineUp() {
    engine.players = seats.length ? everyone.filter((p) => seats.includes(p.seat)) : [everyone[0]];
    engine.mode = engine.players.length > 1 ? engine.duoMode : 'solo';
    engine.players.forEach((p, i) => { p.part = partsOf(engine.mode)[i]; });
    everyone.forEach((p) => { if (!engine.players.includes(p)) p.held.clear(); });
  }

  const engine = {
    state: 'idle', // idle | calibrating | loading | playing | done
    players: [everyone[0]], // the one or two playing: [{ seat, part: 'lead' | 'bass', held, game, offset }]
    mode: 'solo', // solo | coop | faceoff
    duoMode: localStorage.getItem(MODE_KEY) === 'faceoff' ? 'faceoff' : 'coop', // used as soon as there are two
    game: null, // the last run as the stage sees it: the one game, or both combined
    song: null,
    beats: null, // beat times of the song being played, null = fixed BPM (song.bpm, song.firstBeat)
    notice: { type: 'offset' }, // null | { type: 'offset' } | { type: 'error', text }
    calibration: [], // per player: { seat, taps, retry }
    intro: SHORT, // seconds before song time 0 in this run
    noFail: localStorage.getItem(NO_FAIL_KEY) !== 'off', // an empty rock meter doesn't stop the song
    failed: false, // the last run was stopped by the rock meter
    paused: false, // the song stands still, the countdown back in included
    resumeIn: 0, // seconds left of that countdown, 0 = none running

    setSeats(taken) { seats = taken; if (idle()) lineUp(); },
    setMode(mode) { engine.duoMode = mode; localStorage.setItem(MODE_KEY, mode); if (idle()) lineUp(); onChange(); },

    // Judged around the change, so a tail is held until exactly now.
    fret(lane, down, seat) {
      const player = at(seat);
      if (!player) return;
      judge(player);
      down ? player.held.add(lane) : player.held.delete(lane);
      judge(player);
    },
    releaseAll(seat) {
      const player = at(seat);
      if (!player) return;
      judge(player); player.held.clear(); judge(player);
    },
    setSong(song) { engine.song = song; },
    setNoFail(on) { engine.noFail = on; localStorage.setItem(NO_FAIL_KEY, on ? 'on' : 'off'); },
    // Spend the boost meter (at least half full). It drains on song time, so a paused tab doesn't eat it.
    boost(seat) { if (engine.state === 'playing' && !engine.paused && songTime() >= 0) at(seat)?.game.startBoost(songTime()); },

    // The first start runs calibration, then goes straight into the song.
    async start() {
      if (!idle()) return;
      lineUp();
      const fresh = engine.players.filter((p) => p.offset === null);
      if (fresh.length) return calibrate(fresh, true);
      await playSong();
    },

    calibrate() { if (idle()) { lineUp(); calibrate(engine.players); } },

    // Stops whatever runs, or leaves the results screen for the menu.
    cancel() {
      if (engine.state === 'idle') return;
      if (engine.state !== 'done') sound?.stop();
      unpause();
      toIdle({ type: 'offset' });
    },

    // Pausing again during the countdown stops it.
    pause() {
      if (engine.state !== 'playing' || (engine.paused && resumeAt === null)) return;
      engine.paused = true;
      endCountdown();
      audio.pause();
      onChange();
    },
    resume() {
      if (!engine.paused || resumeAt !== null) return;
      resumeAt = performance.now() + RESUME;
      engine.resumeIn = RESUME / 1000;
      onChange();
    },
    async restart() {
      engine.cancel();
      await engine.start();
    },

    strum(seat) {
      const player = at(seat);
      if (engine.paused || !player) return;
      if (engine.state === 'calibrating') calibrationTap(player);
      if (engine.state === 'playing' && songTime() >= 0) report(player, player.game.strum(hitTime(player), player.held));
    },

    // Call once per frame, before drawing. Returns what to draw: { playing, t } with t in seconds.
    update(now) {
      if (resumeAt !== null) {
        engine.resumeIn = Math.max(0, (resumeAt - now) / 1000);
        if (!engine.resumeIn) { unpause(); onChange(); }
      }
      const playing = engine.state === 'playing';
      const t = playing ? songTime() : now / 1000;
      if (playing) {
        const { players } = engine;
        for (const p of players) { p.game.drainBoost(t); judge(p); }
        engine.failed = !engine.noFail && players.every((p) => p.game.failed); // face-off: as long as one is standing
        if (engine.failed || players.every((p) => t > p.game.endTime)) {
          for (const p of players) p.game.finish(hitTime(p));
          sound.stop(1);
          engine.state = 'done';
          onChange(); // first the results of this run, then whoever came or left meanwhile
          lineUp();
          onChange();
        }
      }
      return { playing, t };
    },
  };

  function endCountdown() { resumeAt = null; engine.resumeIn = 0; }
  function unpause() {
    if (!engine.paused) return;
    engine.paused = false;
    endCountdown();
    audio.resume();
  }

  // Not while paused, so a held note survives letting go of the phone.
  function judge(player) {
    if (engine.state === 'playing' && !engine.paused) report(player, player.game.update(hitTime(player), player.held));
  }

  // A miss clunks and dips that player's stem, their next hit brings it back at once.
  function report(player, results) {
    if (!results.length) return;
    const stem = STEMS[engine.players.indexOf(player)];
    player.game.react(results);
    if (results.some((r) => r.result === 'miss' && !r.echo)) { audio.clunk(); sound.dip(stem); }
    if (results.some((r) => r.result !== 'miss')) sound.restore(stem);
    onResults(results, player);
  }

  function toIdle(notice) {
    engine.state = 'idle';
    engine.notice = notice;
    lineUp();
    onChange();
  }

  async function playSong() {
    engine.state = 'loading';
    engine.notice = null;
    onChange();
    try {
      await audio.unlock();
      const { players, song, mode } = engine;
      const { charts, beats, tracks } = await audio.loadSong(song, players.map((p) => p.part));
      if (engine.state !== 'loading') return; // cancelled meanwhile
      const band = mode === 'coop' ? createMeter(1 / players.length) : undefined; // one rock meter for both
      players.forEach((p, i) => { p.game = new Game(charts[i], band); });
      engine.game = combineGames(players.map((p) => p.game));
      engine.beats = beats;
      engine.failed = false;
      onSong();
      engine.intro = engine.song.id === lastPlayed ? SHORT : FULL;
      lastPlayed = engine.song.id;
      startAt = audio.now() + engine.intro;
      sound = audio.playSong(tracks, startAt);
      engine.state = 'playing';
    } catch (err) {
      console.error(err);
      return toIdle({ type: 'error', text: `Couldn't play ${engine.song?.file ?? 'the song'}: ${err.message}` });
    }
    onChange();
  }

  // Everyone in `who` taps along with the same clicks.
  async function calibrate(who, thenPlay = false) {
    engine.state = 'calibrating';
    engine.calibration = who.map(({ seat }) => ({ seat, taps: 0, retry: false }));
    calibThenPlay = thenPlay;
    calib = null;
    onChange();
    await audio.unlock();
    if (engine.state !== 'calibrating' || calib) return; // cancelled, or a second press got here first
    calib = new Map(who.map((p) => [p, new Calibration()]));
    startAt = audio.now() + 1;
    sound = audio.metronome(startAt, CLICK);
  }

  function calibrationTap(player) {
    const mine = calib?.get(player);
    if (!mine || mine.done) return;
    const shown = engine.calibration.find((c) => c.seat === player.seat);
    mine.tap(songTime());
    if (mine.done && mine.result === null) { // too uneven: this player goes again, the clicks run on
      calib.set(player, new Calibration());
      Object.assign(shown, { taps: 0, retry: true });
      return onChange();
    }
    Object.assign(shown, { taps: mine.count, retry: shown.retry && !mine.done });
    if (![...calib.values()].every((c) => c.done)) return onChange();
    sound.stop();
    for (const [p, c] of calib) { p.offset = c.result; saveOffset(p.seat, p.offset); }
    engine.state = 'idle';
    if (calibThenPlay) return playSong();
    toIdle({ type: 'offset' });
  }

  return engine;
}
