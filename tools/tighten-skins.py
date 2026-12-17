"""Moves the fret pockets of each skin closer together and towards the camera end, and writes the webp files.

The originals (public/skins/*.png) are never changed. The new neck is put together from pieces of the old one:
wood is cut from the left end and from between the pockets, and the space that opens up between the last pocket
and the body is filled with two more frets.
Run:  .venv/Scripts/python tools/tighten-skins.py     Change CUT for other spacing.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

CUT = 70          # px removed between two pockets (they start about 390 px apart)
FADE = 10         # px of crossfade where two pieces meet
FRAME = 18        # px the painted frame sticks out around a pocket
WIRE = 14         # half the width of a fret wire
DOTS = 43         # half the width of the piece with the inlay dots
NECK = (-0.107, 0.12)  # neck edges, in string spreads above the first and below the last string

DIR = Path(__file__).parent.parent / "public/skins"
data = json.loads((DIR / "skins.json").read_text(encoding="utf8"))
W, H = data["width"], data["height"]

for skin in data["skins"]:
    src = np.asarray(Image.open(DIR / skin["original"]).convert("RGB")).astype(np.float32)
    was = skin.setdefault("originalPockets", skin["pockets"])
    left = [p[0] * W for p in was]
    right = [(p[0] + p[2]) * W for p in was]

    pitch = (left[3] - left[0]) / 6  # between two fret wires
    blue = (left[3] + right[3]) / 2
    seam = (right[3] + FRAME + blue + pitch - WIRE) / 2  # bare wood after the last pocket
    first = (left[0] + right[0]) / 2 - 2 * pitch         # the first fret wire
    fret = [(first - 15, first + 30), (first + pitch / 2 - DOTS, first + pitch / 2 + DOTS + 1)]  # wire, then wood

    # Cut half of CUT on each side of the fret wire in the middle of a gap
    keep, at = [], 0
    for i in range(3):
        a, b = right[i] + FRAME, left[i + 1] - FRAME
        wire = (a + b) / 2
        for mid in ((a + wire - WIRE) / 2, (b + wire + WIRE) / 2):
            keep.append((at, mid - CUT / 4))
            at = mid + CUT / 4
    keep.append((at, seam))
    # What is cut at the left end makes room for exactly two frets
    lead = 2 * sum(b - a for a, b in fret) - 3 * CUT
    keep[0] = (lead, keep[0][1])
    pieces = [(round(a), round(b)) for a, b in [*keep, *fret, *fret]]
    pieces[0] = (pieces[0][0] + sum(b - a for a, b in pieces) - round(seam), pieces[0][1])  # rounding

    ends = skin["strings"]["end"] * W
    line = lambda k, x: (skin["strings"]["y"][k][0] + (skin["strings"]["y"][k][1] - skin["strings"]["y"][k][0]) * x / ends) * H

    def column(out_x, col):
        """Source column `col`, stretched so the strings line up with the neck at out_x."""
        s0, s3, d0, d3 = line(0, col), line(3, col), line(0, out_x), line(3, out_x)
        y = np.clip(s0 + (np.arange(H) - d0) * (s3 - s0) / (d3 - d0), 0, H - 1.001)
        i = y.astype(int)
        f = (y - i)[:, None]
        c = int(round(col))
        return src[i, c] * (1 - f) + src[i + 1, c] * f

    out = src.copy()
    starts = np.cumsum([0] + [b - a for a, b in pieces])
    for x in range(round(seam) + FADE):
        n = min(int(np.searchsorted(starts, x, "right")) - 1, len(pieces))  # the last one is the untouched neck end
        source = lambda k: pieces[k][0] + x - starts[k] if k < len(pieces) else x
        col = column(x, source(n))
        if n and x - starts[n] < FADE:
            f = (x - starts[n]) / FADE
            col = col * f + column(x, source(n - 1)) * (1 - f)
        # Only the neck changes, with a soft edge
        spread = line(3, x) - line(0, x)
        top, bottom = line(0, x) + NECK[0] * spread, line(3, x) + NECK[1] * spread
        y = np.arange(H)
        mask = np.clip(np.minimum(y - top, bottom - y) / 4, 0, 1)[:, None]
        out[:, x] = src[:, x] * (1 - mask) + col * mask

    shift = pieces[0][0]
    skin["pockets"] = [[round(p[0] - (shift + i * CUT) / W, 4), *p[1:]] for i, p in enumerate(was)]
    image = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
    image.save(DIR / skin["file"], quality=82, method=6)
    image.resize((480, 216), Image.LANCZOS).save(DIR / skin["thumb"], quality=80, method=6)
    print(skin["id"], "pockets", [p[0] for p in skin["pockets"]])

# One line per list, so the file stays easy to edit
text = json.dumps({k: v for k, v in data.items() if k != "skins"}, indent=2)[:-2]
rows = [",\n".join(f"      {json.dumps(k)}: {json.dumps(v)}" for k, v in s.items()) for s in data["skins"]]
(DIR / "skins.json").write_text(text + ',\n  "skins": [\n' + ",\n".join("    {\n" + r + "\n    }" for r in rows) + "\n  ]\n}\n", encoding="utf8", newline="\n")
