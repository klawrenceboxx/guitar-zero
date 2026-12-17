// Renders public/songs/demo.wav from scratch (original, no samples): drums, bass and a plucked lead
// that plays the demo chart's own notes. Run: node tools/make-demo-song.mjs
import fs from 'node:fs';

const dir = new URL('../public/songs/', import.meta.url);
const chart = JSON.parse(fs.readFileSync(new URL('demo.json', dir), 'utf8'));
const SR = 44100, BEAT = 0.5, END = 60, out = new Float32Array(SR * 63);
let seed = 1;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const put = (time, dur, f) => {
  const s = Math.round(time * SR);
  for (let i = 0; i < dur * SR && s + i < out.length; i++) out[s + i] += f(i / SR);
};

const kick = (t) => put(t, 0.3, (x) => 0.8 * Math.sin(2 * Math.PI * (45 * x + 6 * (1 - Math.exp(-x * 30)))) * Math.exp(-x * 12));
const snare = (t) => put(t, 0.2, (x) => (0.3 * noise() + 0.2 * Math.sin(2 * Math.PI * 190 * x)) * Math.exp(-x * 22));
const hat = (t) => put(t, 0.05, (x) => 0.09 * noise() * Math.exp(-x * 90));
const bass = (t, midi, dur) => put(t, dur, (x) => {
  const p = 2 * Math.PI * hz(midi) * x;
  return 0.22 * (Math.sin(p) + 0.4 * Math.sin(2 * p) + 0.2 * Math.sin(3 * p)) * Math.min(1, x * 200, (dur - x) * 60);
});
const pluck = (t, midi) => { // Karplus-Strong string
  const line = Float32Array.from({ length: Math.round(SR / hz(midi)) }, noise);
  let i = 0;
  put(t, 0.9, (x) => {
    const j = (i + 1) % line.length, v = line[i];
    line[i] = 0.498 * (v + line[j]); i = j;
    return 0.42 * Math.tanh(1.8 * v) * Math.min(1, (0.9 - x) * 20);
  });
};

const roots = [45, 41, 48, 43]; // A F C G, one chord per 4 beats
const scale = [[57, 60, 64, 69], [57, 60, 65, 69], [55, 60, 64, 67], [55, 59, 62, 67]]; // lead note per lane
const barOf = (t) => Math.floor(t / (BEAT * 4) + 1e-6) % 4;

for (let b = 0; b * BEAT < END; b++) {
  const t = b * BEAT;
  if (b % 2 === 0 || t >= 44) kick(t);
  if (b % 2 === 1 && t >= 2) snare(t);
  if (t >= 14) { hat(t); hat(t + BEAT / 2); }
  bass(t, roots[barOf(t)] - 12, t >= 28 ? 0.22 : 0.45);
  if (t >= 28) bass(t + BEAT / 2, roots[barOf(t)] - 12, 0.22);
}
kick(END); bass(END, 33, 2);
chart.forEach((n) => pluck(n.time, scale[barOf(n.time)][n.lane]));

const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const buf = Buffer.alloc(44 + out.length * 2);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + out.length * 2, 4); buf.write('WAVEfmt ', 8);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(out.length * 2, 40);
out.forEach((v, i) => buf.writeInt16LE(Math.round((v / peak) * 0.85 * 32767), 44 + i * 2));
fs.writeFileSync(new URL('demo.wav', dir), buf);
console.log(`demo.wav: ${(out.length / SR).toFixed(1)}s, ${(buf.length / 1e6).toFixed(1)} MB, raw peak ${peak.toFixed(2)}`);
