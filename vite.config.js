import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { createReadStream, readdirSync, rmSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const SONGS = resolve(import.meta.dirname, 'public/songs');
const TYPES = { '.json': 'application/json', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.flac': 'audio/flac' };

// Reads /songs/ from disk on every request. Vite keeps a list of public files and can miss ones added
// while it is running, which is exactly when songs and stems get added.
const liveSongs = {
  name: 'live-songs',
  configureServer(server) {
    server.middlewares.use('/songs', (req, res, next) => {
      const file = join(SONGS, decodeURIComponent(req.url.split('?')[0]));
      const type = TYPES[extname(file).toLowerCase()];
      if (!type || !file.startsWith(SONGS + sep)) return next();
      const stat = statSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile()) { res.statusCode = 404; return res.end(); }
      res.setHeader('Content-Type', type);
      res.setHeader('Content-Length', stat.size);
      res.setHeader('Cache-Control', 'no-cache');
      if (req.method === 'HEAD') return res.end();
      createReadStream(file).pipe(res);
    });
  },
};

// Vite's live-reload script reloads the page whenever its socket drops, so every time the phone slept it
// would fall out of guitar mode. The phone page goes without: refresh it by hand after changing its code.
const steadyPhone = {
  name: 'steady-phone',
  apply: 'serve',
  transformIndexHtml: {
    order: 'post',
    handler: (html, { path }) => (path === '/controller.html' ? html.replace(/<script type="module" src="[^"]*\/@vite\/client"><\/script>/, '') : html),
  },
};

// Vite copies all of public/ into a build. The FBX sources are 100 MB and the game only loads the .glb files.
let outDir;
const noFbx = {
  name: 'no-fbx',
  apply: 'build',
  configResolved: (config) => { outDir = resolve(config.root, config.build.outDir); },
  closeBundle() {
    const models = join(outDir, 'models');
    for (const f of readdirSync(models)) if (f.endsWith('.fbx')) rmSync(join(models, f));
  },
};

export default defineConfig({
  // https with a self-signed certificate: phones only give motion data (tilt boost) to secure pages
  plugins: [basicSsl(), liveSongs, steadyPhone, noFbx],
  // strictPort: the QR code carries this port, so a silent fallback to another one would break pairing
  server: {
    host: true,
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    // The relay sits behind the page's own address, so one certificate warning covers both
    proxy: { '/ws': { target: `ws://localhost:${process.env.WS_PORT ?? 3001}`, ws: true } },
    allowedHosts: process.env.PUBLIC_HOST ? [process.env.PUBLIC_HOST] : [],
    watch: { ignored: ['**/.venv/**', '**/public/songs/**'] }, // running the song tools must not reload a game in progress
  },
  // a second copy needs its own cache, the two would keep rebuilding each other's
  cacheDir: process.env.WEB_PORT ? `node_modules/.vite-${process.env.WEB_PORT}` : undefined,
  build: {
    rollupOptions: {
      input: {
        screen: resolve(import.meta.dirname, 'index.html'),
        controller: resolve(import.meta.dirname, 'controller.html'),
      },
    },
  },
});
