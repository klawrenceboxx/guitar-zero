// Runs a Python tool inside the project's own .venv, creating it on first use. Nothing is installed system-wide.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// GH_VENV points a second worktree at the main folder's .venv
const venv = process.env.GH_VENV ?? `${root}.venv`;
const python = `${venv}/` + (process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', encoding: 'utf8', maxBuffer: 1 << 28, ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
  return r.stdout;
}

export function ensurePython() {
  if (existsSync(python) && spawnSync(python, ['-c', 'import demucs, soundfile, imageio_ffmpeg']).status === 0) return;
  console.log('First run: installing demucs into .venv (about 1 GB, several minutes)');
  if (!existsSync(python)) run(process.env.PYTHON ?? 'python', ['-m', 'venv', '.venv']); // needs Python 3.9 to 3.12
  run(python, ['-m', 'pip', 'install', '-q', '-r', 'tools/requirements.txt']);
}

// Model weights are cached inside .venv too.
const env = { ...process.env, TORCH_HOME: `${venv}/torch-cache`, PYTHONIOENCODING: 'utf-8' };
export const runPython = (args) => run(python, args, { env });
export const readPython = (args) => run(python, args, { env, stdio: ['ignore', 'pipe', 'inherit'] });
