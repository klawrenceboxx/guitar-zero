// Splits a song into six stems with demucs: npm run stems <song id>
import fs from 'node:fs';
import { ensurePython, runPython } from './python.mjs';
import { readSongs, songsDir, stemsDir } from './songs.mjs';

const songs = readSongs();
const song = songs.find((s) => s.id === process.argv[2]);
if (!song) {
  console.error(`Usage: npm run stems <song>\nSongs: ${songs.map((s) => s.id).join(', ')}`);
  process.exit(1);
}
if (!fs.existsSync(songsDir + song.file)) {
  console.error(`Missing public/songs/${song.file}`);
  process.exit(1);
}
ensurePython();
runPython(['tools/stems.py', songsDir + song.file, stemsDir(song)]);
