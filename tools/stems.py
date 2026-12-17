"""Separate one audio file with htdemucs_6s: stems.py <audio file> <output folder>"""
import ctypes
import json
import os
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg
import julius
import numpy as np
import soundfile as sf
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model

source, out = Path(sys.argv[1]), Path(sys.argv[2])

# Stay out of the way of a running game: low priority, half the cores.
if sys.platform == "win32":
    kernel = ctypes.windll.kernel32
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    kernel.SetPriorityClass(ctypes.c_void_p(kernel.GetCurrentProcess()), 0x4000)  # BELOW_NORMAL
torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2))
torch.manual_seed(0)  # demucs uses a random shift; fix it so reruns match


def read_audio(path):
    """Samples x channels, and the sample rate. ffmpeg (from pip, in .venv) covers what soundfile can't: m4a, aac..."""
    try:
        return sf.read(path, dtype="float32", always_2d=True)
    except sf.LibsndfileError:
        cmd = [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", "44100", "-"]
        raw = subprocess.run(cmd, stdout=subprocess.PIPE, check=True).stdout
        return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy(), 44100


data, rate = read_audio(source)
wav = torch.from_numpy(data.T)
wav = wav[:2] if wav.shape[0] >= 2 else wav.repeat(2, 1)

model = get_model("htdemucs_6s")
model.eval()
if rate != model.samplerate:
    wav = julius.resample_frac(wav, rate, model.samplerate)

# Same normalisation as the demucs command line
mono = wav.mean(0)
mean, std = mono.mean(), mono.std() + 1e-8
with torch.no_grad():
    stems = apply_model(model, ((wav - mean) / std)[None], device="cpu", shifts=1, split=True, overlap=0.25, progress=True)[0]
stems = stems * std + mean

out.mkdir(parents=True, exist_ok=True)
info = out / "stems.json"
info.unlink(missing_ok=True)  # written last, so a half-finished run never counts as done
total = float(np.sqrt((wav.numpy() ** 2).mean()))
for name, stem in zip(model.sources, stems):
    samples = stem.numpy().T
    # FLAC, not MP3: MP3 encoders add a delay that would put stems out of sync with the chart
    sf.write(out / f"{name}.flac", np.clip(samples, -1, 1), model.samplerate, subtype="PCM_16")
    print(f"  {name:7} level {float(np.sqrt((samples ** 2).mean())) / total:5.0%} of the mix")
info.write_text(json.dumps({"model": "htdemucs_6s", "sourceBytes": source.stat().st_size, "stems": list(model.sources)}))
print(f"Stems written to {out}")
