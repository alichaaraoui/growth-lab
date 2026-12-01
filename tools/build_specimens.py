"""Trace every sample into vector paths the site can stain and zoom without pixelation.

For each sample, assets/specimens/NN.json holds, in a 512 x 512 space:
  frames: [{t, d}]   the body outline of every saved growth frame (t = 0 oldest .. 1 newest),
                     an SVG path string (outer edge + holes; fill with evenodd)
  line:   [{t, d}]   the final outline split into pieces by when that part grew (16 age buckets)
  aged:   true only for simulator runs with saved frames; model outputs and runs saved without
          frames get one colour, so the site never implies a growth history it doesn't have

Simulator frames come from export_final_iterations (iter_040 ... then the final). Outlines are traced
with marching squares on a lightly smoothed mask, then simplified.

run:  uv run --with numpy --with pillow --with scipy --with scikit-image python tools/build_specimens.py
"""
import json, os, glob
import numpy as np
from PIL import Image
from scipy.ndimage import binary_fill_holes, gaussian_filter, distance_transform_edt
from skimage.measure import find_contours, approximate_polygon

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
SRC = os.path.expanduser('~/Downloads/export_final_iterations')
OUT = os.path.join(ROOT, 'assets', 'specimens'); os.makedirs(OUT, exist_ok=True)
S, BUCKETS = 512, 16

def lum(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32).mean(2)

def contours(mask, sigma=0.8, tol=0.25):
    """mask (any size) -> list of closed polylines in 512 space"""
    k = S / mask.shape[0]
    out = []
    for c in find_contours(gaussian_filter(mask.astype(np.float32), sigma), 0.5):
        if len(c) < 6: continue
        c = approximate_polygon(c, tol)
        out.append(np.stack([c[:, 1], c[:, 0]], 1) * k)          # (row, col) -> (x, y), scaled to 512
    return out

def svg(polys, closed=True):
    # close a loop only if it really is one: outlines cut by the image edge stay open (no straight chord)
    # (the site draws smooth curves through these points; see js/ui/specimen.js)
    return ''.join('M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in p) + ('Z' if closed and np.hypot(*(p[0] - p[-1])) < 2 else '') for p in polys)

def age_line(polys, age):
    """split polylines into pieces by the age (0..1) of the body under each vertex"""
    parts = [[] for _ in range(BUCKETS)]
    for p in polys:
        run, cur = [], None
        for x, y in p:
            b = min(BUCKETS - 1, int(age[min(S - 1, int(y)), min(S - 1, int(x))] * BUCKETS))
            if cur is None or b == cur: run.append((x, y)); cur = b; continue
            run.append((x, y)); parts[cur].append(run); run, cur = [(x, y)], b
        if run and cur is not None:
            run.append(tuple(p[0])); parts[cur].append(run)
    return [{'t': round((b + 0.5) / BUCKETS, 3), 'd': svg(r, closed=False)} for b, r in enumerate(parts) if r]

data = json.load(open(os.path.join(ROOT, 'data', 'samples.json')))
for s in data['samples']:
    spec = {'aged': False, 'frames': [], 'line': []}
    iters = sorted(glob.glob(f"{SRC}/{s['run']}_iter_*.png")) if s['src'] == 'sim' else []
    if iters:
        files = iters + [f"{SRC}/{s['run']}_final.png"]
        K = len(files) - 1
        born = np.full((S, S), np.inf, np.float32)
        for i, f in enumerate(files):
            body = binary_fill_holes(lum(f) < 170)
            spec['frames'].append({'t': round(i / K, 4), 'd': svg(contours(body))})
            big = np.asarray(Image.fromarray(body.astype(np.uint8) * 255).resize((S, S), Image.NEAREST)) > 0
            born[big & np.isinf(born)] = i / K
        # outline points sit on the body edge: read the age of the nearest body pixel
        idx = distance_transform_edt(np.isinf(born), return_distances=False, return_indices=True)
        age = born[idx[0], idx[1]]
        spec['line'] = age_line(contours(body), age)
        spec['aged'] = True
        names = [os.path.basename(f) for f in files]
        s['stageAt'] = [round(names.index(f"{s['run']}_iter_{int(st['label'].split()[-1]):03d}.png") / K, 4) for st in s['stages']]
    else:
        if s['src'] == 'sim':    path = f"{SRC}/{s['run']}_final.png"          # run saved without frames
        elif s['src'] == 'kept': path = os.path.join(HERE, 'crops', s['run'] + '.png')
        else:                    path = os.path.join(ROOT, s['img'])
        dark = lum(path) < 170
        filled = s['src'] in ('v42', 'v5', 'mask', 'rep', 'v9')     # these models draw the filled inside
        body = dark if filled else binary_fill_holes(dark)
        polys = contours(body, sigma=1.2 if body.shape[0] < 400 else 0.8)
        spec['frames'] = [{'t': 1, 'd': svg(polys)}]
        spec['line'] = [{'t': 1, 'd': svg(polys)}]
        s.pop('stageAt', None)
    s['aged'] = spec['aged']
    name = f"{s['n']}.json"
    json.dump(spec, open(os.path.join(OUT, name), 'w'), separators=(',', ':'))
    s['spec'] = 'assets/specimens/' + name

for f in glob.glob(os.path.join(OUT, '*.png')): os.remove(f)          # the old raster maps
json.dump(data, open(os.path.join(ROOT, 'data', 'samples.json'), 'w'), indent=1)
print(len(data['samples']), 'specimens')
