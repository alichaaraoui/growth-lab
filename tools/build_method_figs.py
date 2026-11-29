"""Method-page figures: for each method, the ORIGINAL (simulator) pattern, the model's REDRAW of it,
and the model's NEW (invented) patterns. Every image is a real output; nothing is retrained.

run (from the repo root):
  uv run --python 3.12 --with torch --with numpy --with scipy --with pillow python tools/build_method_figs.py \
      <v6_4_runs.npz> <V5.3 kaggle_run dir> <V9 as_is_B_test.npy> <V8 methods_grid.png>

Sources
  originals      v6_4 test finals: the 8 test runs the V9 figure uses (np.linspace(0, 249, 8)),
                 and for V5 / masked the first test run of each start shape in v5_3_repair.png
  redraw         the V5.3 v4.2 CVAE (kaggle_run/v4_2_model/best.pt; the same checkpoint V9 uses):
                 encode the real final, decode its real code (mean). "Through tiles" = the same code with every
                 square of the local map replaced by its nearest of the 2,048 V5.3 tiles (tiles/tiles_2048.pt),
                 the code V5 and the masked prior write.
  new · v4.2/V9  the V9 run's own-prior test patterns (as_is_B_test.npy), raw and + nearest-neighbour bridge
  new · V5/mask  kaggle_run/next/v5_3_repair.png (rows: V5 prior, + repair, masked prior, + repair)
  V6.5           V8 methods_grid.png rows "real (simulator)" and "3 growth network V6.5 alone"
Writes assets/figs/<method>/<row>_<i>.png (black outline on white, 256 px) and data/figs.json.
"""
import json, os, sys
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

NPZ, V53, ASIS, GRID = sys.argv[1:5]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'figs'); os.makedirs(OUT, exist_ok=True)
_8 = np.ones((3, 3), bool)
KINDS = ['L-shape', 'T-shape', 'U-shape', 'circle', 'crescent', 'cross', 'ellipse', 'heptagon', 'hexagon', 'octagon', 'pentagon',
         'random blob', 'random points', 'random polygon', 'rectangle', 'square', 'star (5-point)', 'star (6-point)', 'star (8-point)',
         'triangle', 'zigzag']   # V5.3 one-hot order

# ---------------- Jay's CVAE v4.2 (unchanged, from V8 code/common.py) ----------------
def block(cin, cout, stride=1):
    return nn.Sequential(nn.Conv2d(cin, cout, 3, stride, 1), nn.GroupNorm(8, cout), nn.SiLU(),
                         nn.Conv2d(cout, cout, 3, 1, 1), nn.GroupNorm(8, cout), nn.SiLU())
class CVAE(nn.Module):
    def __init__(self, latent=32, n_cond=22, size=256, local_ch=4, widths=(32, 64, 128, 192, 256), dropout=0.2):
        super().__init__()
        self.latent, self.size, self.local_ch = latent, size, local_ch
        self.base, self.local_size = size // 32, size // 8
        w = widths
        self.enc_lo = nn.Sequential(block(1, w[0], 2), block(w[0], w[1], 2), block(w[1], w[2], 2))
        self.enc_hi = nn.Sequential(block(w[2], w[3], 2), block(w[3], w[4], 2))
        self.cond = nn.Sequential(nn.Linear(n_cond, 64), nn.SiLU())
        flat = w[4] * self.base ** 2
        self.to_global = nn.Sequential(nn.Dropout(dropout), nn.Linear(flat + 64, 2 * latent))
        self.from_z = nn.Sequential(nn.Linear(latent + 64, flat), nn.SiLU())
        self.dec_hi = nn.ModuleList([block(w[4], w[3]), block(w[3], w[2])])
        self.to_local = nn.Conv2d(w[2] * 2, 2 * local_ch, 3, 1, 1)
        self.local_prior = nn.Sequential(block(w[2], w[2]), block(w[2], w[2]), nn.Conv2d(w[2], 2 * local_ch, 3, 1, 1))
        self.dec_lo = nn.ModuleList([block(w[2] + local_ch, w[1]), block(w[1], w[0]), block(w[0], w[0])])
        self.out = nn.Conv2d(w[0], 1, 3, 1, 1)
        self.top = w[4]
    def _global_up(self, zg, c):
        h = self.from_z(torch.cat([zg, self.cond(c)], 1)).view(-1, self.top, self.base, self.base)
        for b in self.dec_hi: h = b(F.interpolate(h, scale_factor=2, mode='nearest'))
        return h
    def encode(self, x, c):
        lo = self.enc_lo(x)
        gm, gl = self.to_global(torch.cat([self.enc_hi(lo).flatten(1), self.cond(c)], 1)).chunk(2, 1)
        up = self._global_up(gm, c)
        lm, ll = self.to_local(torch.cat([lo, up], 1)).chunk(2, 1)
        return gm, lm
    def decode(self, zg, zl, c):
        h = torch.cat([self._global_up(zg, c), zl], 1)
        for b in self.dec_lo: h = b(F.interpolate(h, scale_factor=2, mode='nearest'))
        return self.out(h)

def tiles(zl, centers):   # nearest tile per square (V5.3 to_tokens + from_tokens)
    flat = zl.permute(0, 2, 3, 1).reshape(-1, zl.shape[1])
    tok = torch.cdist(flat, centers, compute_mode='donot_use_mm_for_euclid_dist').argmin(1)
    return centers[tok].reshape(zl.shape[0], zl.shape[2], zl.shape[3], -1).permute(0, 3, 1, 2)

# ---------------- V9 nearest-neighbour bridge (nn_bridge.py) ----------------
def outline_pts(m): return np.argwhere(m & ~ndimage.binary_erosion(m, _8, border_value=0)).astype(np.float64)
def near(P, Q):
    d, idx = cKDTree(Q).query(P, k=1); i = int(d.argmin()); return float(d[i]), i, int(idx[i])
def bar(shape, a, b, width=2):
    r = width / 2.0
    lo = np.floor(np.minimum(a, b) - r - 1).astype(int).clip(0); hi = np.minimum(np.ceil(np.maximum(a, b) + r + 2).astype(int), shape)
    yy, xx = np.mgrid[lo[0]:hi[0], lo[1]:hi[1]]; p = np.stack([yy, xx], -1).astype(np.float64)
    ab = b - a; L2 = float(ab @ ab)
    t = np.zeros(yy.shape) if L2 == 0 else np.clip(((p - a) @ ab) / L2, 0, 1)
    m = np.zeros(shape, bool); m[lo[0]:hi[0], lo[1]:hi[1]] = np.linalg.norm(p - (a + t[..., None] * ab), axis=-1) <= max(r, 0.71); return m
def bridge(fill, min_area=8):
    lab, n = ndimage.label(fill, _8)
    if n <= 1: return fill.copy()
    sizes = np.bincount(lab.ravel())[1:]; mid = int(sizes.argmax()) + 1; out = lab == mid; pieces = {}
    for k in range(1, n + 1):
        if k != mid and sizes[k - 1] >= min_area: m = lab == k; pieces[k] = dict(mask=m, pts=outline_pts(m))
    M = outline_pts(out)
    for p in pieces.values(): d, i, j = near(p['pts'], M); p.update(d=d, a=p['pts'][i], b=M[j])
    while pieces:
        k = min(pieces, key=lambda q: pieces[q]['d']); p = pieces.pop(k)
        br = bar(fill.shape, p['a'], p['b']); out |= p['mask'] | br
        if not pieces: break
        npts = outline_pts(p['mask'] | br)
        for q in pieces.values():
            d, i, j = near(q['pts'], npts)
            if d < q['d']: q.update(d=d, a=q['pts'][i], b=npts[j])
    return out

# ---------------- drawing ----------------
pieces = lambda m: int(ndimage.label(m, _8)[1])
def save(mask, key, name):
    os.makedirs(os.path.join(OUT, key), exist_ok=True)
    line = mask & ~ndimage.binary_erosion(mask, _8, border_value=0)
    line = ndimage.binary_dilation(line, iterations=1)
    Image.fromarray(np.where(line, 0, 255).astype(np.uint8)).save(os.path.join(OUT, key, name + '.png'), optimize=True)
    return f'assets/figs/{key}/{name}.png'
def from_figure(img_rgb, box, coloured):
    """a cell of a saved figure -> filled mask at 256 px (coloured: green/red fills; else black outlines)"""
    a = np.asarray(img_rgb.crop(box).convert('RGB')).astype(int)
    if coloured: m = (np.abs(a[..., 0] - a[..., 1]) > 40) | (np.abs(a[..., 1] - a[..., 2]) > 25)
    else: m = a.mean(2) < 128
    m = np.asarray(Image.fromarray(m.astype(np.uint8) * 255).resize((256, 256), Image.NEAREST)) > 0
    return m if coloured else ndimage.binary_fill_holes(m)

z = np.load(NPZ, allow_pickle=True)
split, kind, nv, fills = z['split'], z['kind'], z['n_valid'], z['fills']
test = np.where(split == 'test')[0]
final = lambda r: np.unpackbits(fills[r, nv[r] - 1], axis=-1).astype(bool)
pick = np.linspace(0, len(test) - 1, 8).round().astype(int)
runs8 = [int(test[i]) for i in pick]

net = CVAE().eval()
sd = torch.load(os.path.join(V53, 'v4_2_model', 'best.pt'), map_location='cpu', weights_only=True)
net.load_state_dict({k.removeprefix('_orig_mod.'): v for k, v in sd.items()})
centers = torch.load(os.path.join(V53, 'tiles', 'tiles_2048.pt'), map_location='cpu').float()
def redraw(runs, through_tiles=False):
    x = torch.from_numpy(np.stack([final(r) for r in runs])[:, None].astype(np.float32))
    c = torch.zeros(len(runs), 22); c[range(len(runs)), [KINDS.index(str(kind[r])) for r in runs]] = 1; c[:, -1] = 1.0
    with torch.no_grad():
        zg, zl = net.encode(x, c)
        if through_tiles: zl = tiles(zl, centers)
        return (net.decode(zg, zl, c)[:, 0] > 0).numpy()

FIG = {}
def row(key, name, masks, label):
    return {'label': label, 'cells': [{'img': save(m, key, f'{name}_{i}'), 'pieces': pieces(m)} for i, m in enumerate(masks)]}

# v4.2 and V9: same checkpoint, same 8 test runs
orig8 = [final(r) for r in runs8]; shapes8 = [str(kind[r]) for r in runs8]
red8 = redraw(runs8); tile8 = redraw(runs8, True)
P = np.load(ASIS); P = np.unpackbits(P, axis=-1).astype(bool) if P.shape[-1] == 32 else P.astype(bool)
raw8 = [P[i] for i in pick]; br8 = [bridge(m) for m in raw8]
for key in ('v42', 'v9'):
    FIG[key] = {'shapes': shapes8, 'runs': [f'test run {i}' for i in pick],
        'redraw': [row(key, 'orig', orig8, 'Original · simulator'), row(key, 'redraw', red8, 'Redraw · from its real code')],
        'new': [row(key, 'real', orig8, 'Real run · same start (reference)'), row(key, 'new', raw8, 'New pattern · invented')]
               + ([row(key, 'bridge', br8, 'New pattern + nearest-neighbour bridge')] if key == 'v9' else [])}

# V5 and masked: redraw through the tiles they write; new patterns from v5_3_repair.png
rep = Image.open(os.path.join(V53, 'next', 'v5_3_repair.png'))
W, H = rep.size
shapes6 = ['star (6-point)', 'random polygon', 'pentagon', 'cross', 'ellipse', 'L-shape']
runs6 = [int(next(r for r in test if str(kind[r]) == s)) for s in shapes6]
orig6 = [final(r) for r in runs6]; red6 = redraw(runs6); tile6 = redraw(runs6, True)
top, bot = int(H * 0.055), int(H * 0.985); rh = (bot - top) / 4; cw = W / 6
cell = lambda r, k: (int(k * cw + 8), int(top + r * rh + 14), int((k + 1) * cw - 8), int(top + (r + 1) * rh - 4))
for key, r0, nm in (('v5', 0, 'V5 prior'), ('mask', 2, 'masked prior')):
    FIG[key] = {'shapes': shapes6, 'runs': [f'test run {list(test).index(r)}' for r in runs6],
        'redraw': [row(key, 'orig', orig6, 'Original · simulator'), row(key, 'redraw', red6, 'Redraw · from its real code'),
                   row(key, 'tiles', tile6, 'Redraw · through the 2,048 tiles')],
        'new': [row(key, 'real', orig6, 'Real run · same start (reference)'),
                row(key, 'new', [from_figure(rep, cell(r0, k), True) for k in range(6)], f'New pattern · {nm}'),
                row(key, 'repair', [from_figure(rep, cell(r0 + 1, k), True) for k in range(6)], 'New pattern + repair passes')]}

# V6.5: V8 methods grid, framed cells; find the frames
g = Image.open(GRID).convert('RGB'); a = np.asarray(g).mean(2) < 100
xs = np.where(a.mean(0) > 0.35)[0]; ys = np.where(a.mean(1) > 0.35)[0]
def edges(v):
    groups = np.split(v, np.where(np.diff(v) > 3)[0] + 1); return [int(gp.mean()) for gp in groups]
ex, ey = edges(xs), edges(ys)
boxes_x = [(ex[i] + 4, ex[i + 1] - 4) for i in range(0, len(ex) - 1, 2)]
cs = np.median([x1 - x0 for x0, x1 in boxes_x]) + 8          # frames are square: pair horizontal edges one cell apart
boxes_y, used = [], set()
for i, y0 in enumerate(ey):
    j = next((j for j in range(i + 1, len(ey)) if abs(ey[j] - y0 - cs) <= 8), None)
    if i in used or j is None: continue
    used.update((i, j)); boxes_y.append((y0 + 4, ey[j] - 4))
assert len(boxes_x) == 8 and len(boxes_y) == 13, (len(boxes_x), len(boxes_y))
def grab_lines(r):   # the grid is drawn as outlines already: keep its lines as they are (filling them closes dense patterns)
    out = []
    for x0, x1 in boxes_x:
        a2 = np.asarray(g.crop((x0, boxes_y[r][0], x1, boxes_y[r][1]))).astype(int).mean(2) < 128
        out.append(np.asarray(Image.fromarray(a2.astype(np.uint8) * 255).resize((256, 256), Image.BILINEAR)) > 60)
    return out
def line_row(key, name, lines, label):
    cells = []
    for i, m in enumerate(lines):
        os.makedirs(os.path.join(OUT, key), exist_ok=True)
        Image.fromarray(np.where(m, 0, 255).astype(np.uint8)).save(os.path.join(OUT, key, f'{name}_{i}.png'), optimize=True)
        cells.append({'img': f'assets/figs/{key}/{name}_{i}.png', 'pieces': None})
    return {'label': label, 'cells': cells}
shapesG = ['star (5-point)', 'rectangle', 'star (6-point)', 'random points', 'circle', 'cross', 'star (8-point)', 'random polygon']
FIG['g65'] = {'shapes': shapesG, 'runs': ['V8 test'] * 8,
    'redraw': [line_row('g65', 'orig', grab_lines(0), 'Original · simulator'), line_row('g65', 'regrow', grab_lines(8), 'Regrown by V6.5 · from the real start')],
    'new': None}

json.dump(FIG, open(os.path.join(ROOT, 'data', 'figs.json'), 'w'), indent=1)
for k, f in FIG.items():
    print(k, '| redraw pieces', [[c['pieces'] for c in r['cells']] for r in f['redraw']])
