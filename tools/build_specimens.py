"""Encode every sample as a 512 x 512 "specimen" map the site can stain in the browser.

  R = when each body pixel was first inside the curve (0 oldest .. 254 newest, 255 = outside)
  G = overlay: the outline of every saved frame, by frame (0 .. 254, newest on top, 255 = none)

Simulator samples are aged from their real saved frames (export_final_iterations: iter_040 ...
then the final). Model samples have no saved frames, so they are NOT aged: R is flat (180) and
G is their outline only; the site draws them in one colour and says so.

run:  uv run --with numpy --with pillow --with scipy python tools/build_specimens.py
"""
import json, os, glob
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes, binary_erosion

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
SRC = os.path.expanduser('~/Downloads/export_final_iterations')
OUT = os.path.join(ROOT, 'assets', 'specimens'); os.makedirs(OUT, exist_ok=True)
S = 512

def lum(path, size=None):
    im = Image.open(path).convert('RGB')
    if size and im.size != (size, size): im = im.resize((size, size), Image.NEAREST)
    return np.asarray(im).astype(np.float32).mean(2)

def to512(mask):
    if mask.shape[0] == S: return mask
    im = Image.fromarray((mask * 255).astype(np.uint8)).resize((S, S), Image.BILINEAR)
    return np.asarray(im) > 127

def outline(mask):
    return mask & ~binary_erosion(mask)

data = json.load(open(os.path.join(ROOT, 'data', 'samples.json')))
for s in data['samples']:
    R = np.full((S, S), 255, np.uint8); G = np.full((S, S), 255, np.uint8)
    if s['src'] == 'sim' and glob.glob(f"{SRC}/{s['run']}_iter_*.png"):
        frames = sorted(glob.glob(f"{SRC}/{s['run']}_iter_*.png")) + [f"{SRC}/{s['run']}_final.png"]
        K = max(1, len(frames) - 1)
        for i, f in enumerate(frames):
            line = lum(f, S) < 170
            body = binary_fill_holes(line)
            v = round(254 * i / K)
            R[body & (R == 255)] = v
            G[line] = v
        s['aged'] = True
        # the stage tiles on a sample page: the saved frame each one shows, as 0..1 of the run
        names = [os.path.basename(f) for f in frames]
        s['stageAt'] = [round(names.index(f"{s['run']}_iter_{int(st['label'].split()[-1]):03d}.png") / K, 4)
                        for st in s['stages']]
    else:
        if s['src'] == 'sim':                                    # a run saved without growth frames
            L = lum(f"{SRC}/{s['run']}_final.png", S)
        else:
            L = lum(os.path.join(ROOT, s['img']))
        dark = L < 170
        filled = s['src'] in ('v42', 'v5', 'mask', 'rep')       # these models draw the filled inside
        body = to512(dark if filled else binary_fill_holes(dark))
        R[body] = 180
        G[outline(body) if filled else to512(dark)] = 254
        s['aged'] = False
    name = f"{s['n']}.png"
    Image.fromarray(np.dstack([R, G, np.zeros_like(R)])).save(os.path.join(OUT, name), optimize=True)
    s['spec'] = 'assets/specimens/' + name

json.dump(data, open(os.path.join(ROOT, 'data', 'samples.json'), 'w'), indent=1)
print(len(data['samples']), 'specimens')
