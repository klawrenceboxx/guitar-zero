// Writes the charts for a song: npm run chart <song> [bpm] [first beat in seconds] [length in seconds]
// <song>.json is the lead (guitar), <song>.bass.json the bass for player 2 in co-op.
// npm run chart <song> bass writes only the bass, on the beat the song already has, and leaves the lead alone.
// With stems (npm run stems <song>) they follow the recording. Leave the BPM out and it tracks the beats itself,
// tempo changes included. Without stems it writes a generic pattern, which does need the BPM.
// Examples: npm run chart my-song      npm run chart my-song 128 0.35
import fs from 'node:fs';
import { ensurePython, readPython } from './python.mjs';
import { chartBeat, chartFromNotes, fixedBeats } from './chart-from-notes.mjs';
import { readSongs, songsDir, stemsAreFresh, stemsDir } from './songs.mjs';

const args = process.argv.slice(2), bassOnly = args[1] === 'bass';
const [id, bpmArg, firstArg, lengthArg] = bassOnly ? [args[0]] : args;
const songs = readSongs();
const song = songs.find((s) => s.id === id);
let bpm = Number(bpmArg ?? song?.bpm);
let trackedBeats = null;
const first = Number(firstArg ?? song?.firstBeat ?? 0);
if (!song || !(bpm > 0) || !(first >= 0) || (lengthArg !== undefined && !(Number(lengthArg) > 0))) {
  console.error(`Usage: npm run chart <song> [bpm] [first beat seconds] [length seconds]\n       npm run chart <song> bass\nSongs: ${songs.map((s) => s.id).join(', ')}`);
  process.exit(1);
}

if (!bassOnly) {
  save(`${id}.json`, guitarChart() ?? patternChart(Number(lengthArg ?? 60)));
  delete song.tracked;
  if (trackedBeats) {
    fs.writeFileSync(`${songsDir}${id}.beats.json`, JSON.stringify(trackedBeats) + '\n');
    Object.assign(song, { bpm, firstBeat: trackedBeats[0], tracked: true });
  } else {
    Object.assign(song, { bpm, firstBeat: first });
  }
  fs.writeFileSync(`${songsDir}songs.json`, `[\n${songs.map((s) => '  ' + JSON.stringify(s)).join(',\n')}\n]\n`);
}
save(`${id}.bass.json`, bassChart() ?? bassPattern());

function save(file, notes) {
  fs.writeFileSync(songsDir + file, `[\n${notes.map((n) => `  { "time": ${n.time}, "lane": ${n.lane}${n.length ? `, "length": ${n.length}` : ''} }`).join(',\n')}\n]\n`);
  const perLane = [0, 1, 2, 3].map((l) => notes.filter((n) => n.lane === l).length);
  console.log(`${file}: ${notes.length} notes (${notes.filter((n) => n.length).length} long), ${notes[0].time}s to ${notes.at(-1).time}s at ${song.tracked || trackedBeats ? 'about ' : ''}${bpm} BPM, per lane ${perLane.join('/')}`);
}

function bassChart() {
  if (!stemsAreFresh(song)) return null;
  ensurePython();
  const { duration, notes: found } = JSON.parse(readPython(['tools/guitar_notes.py', `${stemsDir(song)}bass.flac`, 'bass']));
  const length = Number(lengthArg ?? duration);
  const beats = song.tracked ? JSON.parse(fs.readFileSync(`${songsDir}${id}.beats.json`, 'utf8')) : fixedBeats(bpm, first, length);
  const { chart, onGrid } = chartFromNotes(found, { beats, length, part: 'bass' });
  if (chart.length < 10) {
    console.log(`Only ${chart.length} bass notes found, writing a generic bass pattern instead`);
    return null;
  }
  console.log(`Bass: ${found.length} notes found, ${Math.round(onGrid * 100)}% on the beat`);
  return chart;
}

// One long note every two beats, under whatever the lead has
function bassPattern() {
  const lead = JSON.parse(fs.readFileSync(`${songsDir}${id}.json`, 'utf8')), beat = chartBeat(bpm), notes = [];
  for (let b = 0; first + b * beat <= lead.at(-1).time; b += 2) {
    const time = first + b * beat;
    if (time >= lead[0].time - 0.01) notes.push({ time: +time.toFixed(3), lane: [0, 0, 2, 1, 0, 3, 2, 1][(b / 2) % 8], length: +(beat * 1.4).toFixed(3) });
  }
  return notes;
}

function guitarChart() {
  if (!stemsAreFresh(song)) {
    console.log(`No up-to-date stems for ${id}, writing a generic pattern. For a chart that follows the guitar: npm run stems ${id}`);
    return null;
  }
  ensurePython();
  const { duration, notes: found } = JSON.parse(readPython(['tools/guitar_notes.py', `${stemsDir(song)}guitar.flac`]));
  const length = Number(lengthArg ?? duration);
  let beats;
  if (bpmArg === undefined) {
    ({ beats } = JSON.parse(readPython(['tools/beats.py', stemsDir(song)])));
    const tempos = beats.slice(1).map((b, i) => 60 / (b - beats[i])).sort((a, b) => a - b);
    const at = (q) => Math.round(tempos[Math.floor(q * (tempos.length - 1))]);
    console.log(`Tracked ${beats.length} beats, mostly ${at(0.1)} to ${at(0.9)} BPM`);
  } else {
    beats = fixedBeats(bpm, first, length);
  }
  const { chart, onGrid } = chartFromNotes(found, { beats, length });
  if (chart.length < 10) {
    console.log(`Only ${chart.length} guitar notes found, writing a generic pattern instead`);
    return null;
  }
  if (bpmArg === undefined) {
    trackedBeats = beats;
    bpm = Math.round(60 / medianGap(beats));
  }
  console.log(`Guitar: ${found.length} notes found, ${Math.round(onGrid * 100)}% on the beat`);
  if (onGrid < 0.75 && !trackedBeats) console.log('That is low. The BPM or first beat is probably off: leave them out to track the beats.');
  return chart;
}

function medianGap(beats) {
  const gaps = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b);
  return gaps[gaps.length >> 1];
}

function patternChart(length) {
  const beat = chartBeat(bpm);
  const last = Math.floor((length - first) / beat);
  const notes = [];
  const add = (b, ...lanes) => b < last && lanes.forEach((lane) => notes.push({ time: +(first + b * beat).toFixed(3), lane }));

  // Easy: a note every 2 beats, then every beat
  [0, 0, 1, 1, 2, 2, 3, 3, 2, 1, 0, 1].forEach((l, i) => add(4 + i * 2, l));
  [0, 1, 2, 3, 3, 2, 1, 0, 0, 2, 1, 3, 0, 1, 2, 3, 2, 1, 0, 1, 2, 2, 3, 3, 1, 1, 0, 0].forEach((l, i) => add(28 + i, l));
  // Harder: 32 beats of riff, 32 beats of eighth-note runs with a chord on each downbeat, repeat
  const riff = [[0, 0], [1, 1], [1.5, 1], [2, 2], [3, 3], [4, 2], [5, 1], [5.5, 1], [6, 0], [7, 2]];
  const runs = [[0, 0, 1, 1, 2, 2, 3], [3, 3, 2, 2, 1, 1, 0], [0, 1, 2, 3, 2, 1, 0], [2, 2, 1, 1, 3, 3, 0]];
  for (let start = 56; start < last; start += 64) {
    for (let k = 0; k < 4; k++) riff.forEach(([o, l]) => add(start + k * 8 + o, (l + k) % 4));
    for (let k = 0; k < 8; k++) {
      const r = runs[k % 4], b = start + 32 + k * 4;
      add(b, r[0], (r[0] + 1 + k % 2) % 4);
      r.slice(1).forEach((l, i) => add(b + 0.5 + i * 0.5, l));
    }
  }
  notes.push({ time: +(first + last * beat).toFixed(3), lane: 0 }, { time: +(first + last * beat).toFixed(3), lane: 3 });
  return notes;
}
