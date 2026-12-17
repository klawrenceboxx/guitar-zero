// Turns the Mixamo .fbx files in public/models into one small public/models/glb/<id>.glb per character: mesh,
// 1024 px WebP textures and all clips, in metres with the feet at y = 0, facing +Z. The file names come from
// src/render/band-config.js. It also lists the character in glb/index.json, so the game stops using its stand-in.
// Usage: npm run models [character]      (needs Google Chrome, set CHROME_PATH if it isn't found)
// Without a name it converts everyone whose files are all there.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { BAND } from '../src/render/band-config.js';

const ROOT = resolve(import.meta.dirname, '..'), MODELS = join(ROOT, 'public/models');
const only = process.argv[2];
const fail = (text) => { console.error(text); process.exit(1); };

const missing = (c) => [...new Set([c.source.mesh, ...Object.values(c.source.clips)])].filter((f) => !existsSync(join(MODELS, f)));
if (only && !BAND.some((c) => c.id === only)) fail(`No character "${only}" in src/render/band-config.js. There are: ${BAND.map((c) => c.id).join(', ')}`);
const jobs = [];
for (const c of BAND) {
  if (only && c.id !== only) continue;
  const gone = missing(c);
  if (!gone.length) jobs.push({ id: c.id, height: c.height, ...c.source });
  else if (only) fail(`Missing in public/models: ${gone.join(', ')}`);
  else console.log(`${c.id}: skipped, missing ${gone.join(', ')}`);
}
if (!jobs.length) fail('Nothing to convert.');
const chrome = [
  process.env.CHROME_PATH,
  ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].map((d) => d && join(d, 'Google/Chrome/Application/chrome.exe')),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!chrome) fail('Google Chrome not found. Set CHROME_PATH to it.');

// The conversion needs a browser (image decoding, canvas), so a page does it and posts the result back here.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const body = async (req) => { const parts = []; for await (const p of req) parts.push(p); return Buffer.concat(parts); };
let finish;
const finished = new Promise((r) => { finish = r; });
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  if (path === '/jobs') return res.end(JSON.stringify(jobs));
  if (req.method === 'POST') {
    const data = await body(req);
    if (path === '/log') console.log(data.toString());
    const job = jobs.find((j) => path === `/save/${j.id}.glb`);
    if (job) {
      const index = join(MODELS, 'glb/index.json'), known = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : [];
      writeFileSync(join(MODELS, `glb/${job.id}.glb`), data);
      if (!known.includes(job.id)) writeFileSync(index, `${JSON.stringify([...known, job.id])}\n`);
    }
    res.end();
    if (path === '/done') finish(data.toString());
    return;
  }
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT + sep) || !existsSync(file)) { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const profile = mkdtempSync(join(tmpdir(), 'convert-models-'));
const browser = spawn(chrome, ['--headless=new', '--no-first-run', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/tools/convert-models.html`], { stdio: 'ignore' });
const exited = new Promise((r) => browser.once('exit', r));
const error = await Promise.race([finished, exited.then(() => 'Chrome closed early'), new Promise((r) => setTimeout(r, 300000, 'Timed out after 5 minutes').unref())]);
browser.kill();
await exited;
server.closeAllConnections(); server.close();
try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Chrome can hold a file a little longer, it is only a temp folder */ }
if (error) fail(error);
