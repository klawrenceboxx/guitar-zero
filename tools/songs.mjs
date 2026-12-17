// Shared by the song tools: finding a song and its files.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const songsDir = fileURLToPath(new URL('../public/songs/', import.meta.url));
export const readSongs = () => JSON.parse(fs.readFileSync(songsDir + 'songs.json', 'utf8'));
export const stemsDir = (song) => `${songsDir}stems/${song.id}/`;

// True if stems exist and were made from the audio file that is there now.
export function stemsAreFresh(song) {
  const info = stemsDir(song) + 'stems.json', audio = songsDir + song.file;
  return fs.existsSync(info) && fs.existsSync(audio)
    && JSON.parse(fs.readFileSync(info, 'utf8')).sourceBytes === fs.statSync(audio).size;
}
