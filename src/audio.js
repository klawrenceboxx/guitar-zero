// Web Audio: the master clock, song loading/playback (stems or full mix) and the calibration metronome.

// Playback volume per stem. Anything not listed plays at 100%.
const STEM_VOLUME = { vocals: 0.4, guitar: 1.2 };
// A miss turns that player's stem (guitar or bass) down to `level` for a moment. It stays audible and is back after about 0.4 s.
const DIP = { level: 0.35, hold: 0.12 };
const CLUNK = { volume: 0.4, gap: 0.12 }; // gap: seconds between two miss sounds at least

let ctx = null;
let master = null; // everything plays into this
let delta = null; // smoothed (ctx.currentTime - performance.now), in seconds

// Must be called from a click or key press, or the browser keeps audio blocked.
export async function unlock() {
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  master ??= createMaster(ctx);
  if (ctx.state !== 'running') await ctx.resume();
}

// A limiter, so boosted stems can't clip. Returns the node to connect to. The gain after it takes
// back the make-up gain browsers add and leaves room for the first milliseconds of a loud hit.
export function createMaster(ctx) {
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 0, ratio: 20, attack: 0.001, release: 0.1 });
  const trim = new GainNode(ctx, { gain: 0.8 });
  limiter.connect(trim).connect(ctx.destination);
  return limiter;
}

// ctx.currentTime, in seconds. It advances in ~10 ms steps on some machines, which makes
// scrolling stutter, so performance.now fills in between steps and is pulled back to it.
export function now() {
  const raw = ctx.currentTime, p = performance.now() / 1000;
  const err = delta === null ? Infinity : raw - (p + delta);
  if (ctx.state !== 'running' || Math.abs(err) > 0.05) { delta = raw - p; return raw; }
  delta += err * 0.05;
  return p + delta;
}

export const pause = () => ctx?.suspend();
export const resume = () => ctx?.resume();

// Vite answers missing files with index.html, so check the type as well as the status.
const isFile = (res, type) => res.ok && (res.headers.get('content-type') ?? '').includes(type);

export const songExists = async (song) => isFile(await fetch(`/songs/${song.file}`, { method: 'HEAD' }), 'audio');

// The six stems from `npm run stems`, or null to use the full mix: no stems, a broken file,
// or stems made from a different audio file than the one there now.
async function loadStems(song, sourceBytes) {
  const dir = `/songs/stems/${song.id}/`;
  try {
    const info = await fetch(`${dir}stems.json`, { cache: 'no-cache' });
    if (!isFile(info, 'json')) return null;
    const { stems, sourceBytes: madeFrom } = await info.json();
    if (madeFrom !== sourceBytes) {
      console.warn(`Stems for ${song.id} are from another audio file, playing the full mix. Run: npm run stems ${song.id}`);
      return null;
    }
    return await Promise.all(stems.map(async (name) => {
      const res = await fetch(`${dir}${name}.flac`);
      if (!isFile(res, 'audio')) throw new Error(`missing ${name}.flac`);
      return { name, buffer: await ctx.decodeAudioData(await res.arrayBuffer()) };
    }));
  } catch (err) {
    console.warn(`Couldn't load stems for ${song.id}, playing the full mix:`, err);
    return null;
  }
}

// Beat times for songs charted with beat tracking, continued 5 s past both ends for the countdown and outro.
async function loadBeats(song) {
  if (!song.tracked) return null;
  const res = await fetch(`/songs/${song.id}.beats.json`, { cache: 'no-cache' });
  if (!isFile(res, 'json')) return null;
  const beats = await res.json();
  const first = beats[1] - beats[0], last = beats.at(-1) - beats.at(-2);
  const before = [], after = [];
  for (let t = beats[0] - first; t > -5; t -= first) before.unshift(t);
  for (let t = beats.at(-1) + last, end = t + 5; t < end; t += last) after.push(t);
  return [...before, ...beats, ...after];
}

async function loadChart(song, part) {
  const name = part === 'bass' ? `${song.id}.bass.json` : `${song.id}.json`;
  const res = await fetch(`/songs/${name}`, { cache: 'no-cache' });
  if (!isFile(res, 'json')) throw new Error(`Missing public/songs/${name}${part === 'bass' ? `. Run: npm run chart ${song.id} bass` : ''}`);
  return res.json();
}

// parts: what each player plays, 'lead' or 'bass'. Returns { charts, beats, tracks: [{ name, buffer }] }: a chart per part,
// and the stems, or one track named "mix". beats is null for a song with a fixed BPM.
export async function loadSong(song, parts = ['lead']) {
  const [audio, ...charts] = await Promise.all([fetch(`/songs/${song.file}`), ...parts.map((part) => loadChart(song, part))]);
  if (!isFile(audio, 'audio')) throw new Error(`Missing public/songs/${song.file}`);
  const bytes = await audio.arrayBuffer();
  const tracks = await loadStems(song, bytes.byteLength) ?? [{ name: 'mix', buffer: await ctx.decodeAudioData(bytes) }];
  return { charts, beats: await loadBeats(song), tracks };
}

// Plays all tracks together from clock time `when`. Returns { stop(fadeSeconds), dip(stem), restore(stem) }.
// Dipping 'guitar' or 'bass' does nothing without that stem.
export function playSong(tracks, when) {
  const knobs = { guitar: createDip(ctx, master), bass: createDip(ctx, master) };
  const players = tracks.map(({ name, buffer }) => play(buffer, when, false, STEM_VOLUME[name] ?? 1, knobs[name]?.input ?? master));
  return {
    stop: (fade) => players.forEach((p) => p.stop(fade)),
    dip: (stem) => knobs[stem].dip(),
    restore: (stem) => knobs[stem].restore(),
  };
}

// A volume knob that eases from wherever it is, so dips on top of each other can't click.
export function createDip(ctx, output) {
  const input = new GainNode(ctx), { gain } = input;
  input.connect(output);
  return {
    input,
    dip(t = ctx.currentTime) {
      gain.cancelScheduledValues(t);
      gain.setTargetAtTime(DIP.level, t, 0.01);
      gain.setTargetAtTime(1, t + DIP.hold, 0.07);
    },
    restore(t = ctx.currentTime) {
      gain.cancelScheduledValues(t);
      gain.setTargetAtTime(1, t, 0.015);
    },
  };
}

let clunkBuffer = null, lastClunk = -Infinity;

// The miss sound: a muted string. A little different every time, and never two within 120 ms.
export function clunk() {
  if (ctx.currentTime - lastClunk < CLUNK.gap) return;
  lastClunk = ctx.currentTime;
  clunkBuffer ??= makeClunk(ctx);
  const src = new AudioBufferSourceNode(ctx, { buffer: clunkBuffer, playbackRate: 0.9 + Math.random() * 0.25 });
  src.connect(new GainNode(ctx, { gain: CLUNK.volume })).connect(master);
  src.start();
}

// Pick scrape (noise through a falling filter) over the thud of a damped low string. Original, synthesized.
export function makeClunk(ctx) {
  const rate = ctx.sampleRate, buffer = ctx.createBuffer(1, Math.round(rate * 0.14), rate), d = buffer.getChannelData(0);
  let low = 0, band = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate;
    const f = 2 * Math.sin(Math.PI * (700 + 2300 * Math.exp(-t * 45)) / rate); // state-variable band-pass
    low += f * band;
    band += f * ((Math.random() * 2 - 1) - low - 0.5 * band);
    const scratch = band * Math.exp(-t * 38) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 95 * t));
    const thud = (Math.sin(2 * Math.PI * 118 * t) + 0.5 * Math.sin(2 * Math.PI * 247 * t) + 0.25 * Math.sin(2 * Math.PI * 391 * t)) * Math.exp(-t * 42);
    d[i] = Math.min(1, t / 0.001) * Math.min(1, (0.14 - t) / 0.02) * Math.tanh(1.4 * scratch + 0.6 * thud);
  }
  return buffer;
}

// Plays one buffer. Stopping fades it out, so it doesn't click.
function play(buffer, when, loop, volume, output = master) {
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = buffer; src.loop = loop;
  gain.gain.value = volume;
  src.connect(gain).connect(output);
  src.start(when);
  return {
    stop(fade = 0.05) {
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
      src.stop(ctx.currentTime + fade);
    },
  };
}

// One click per `beat` seconds until stop() (a looped one-beat buffer, so it can't drift).
export function metronome(when, beat) {
  const buffer = ctx.createBuffer(1, Math.round(beat * ctx.sampleRate), ctx.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < ctx.sampleRate * 0.04; i++) {
    const t = i / ctx.sampleRate;
    d[i] = 0.7 * Math.sin(2 * Math.PI * 1200 * t) * Math.exp(-t * 120);
  }
  return play(buffer, when, true, 1);
}
