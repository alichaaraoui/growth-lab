"""run: uv run --with numpy --with scipy --with pillow python tools/build_v9_crops.py results/patterns/as_is_B_test.npy v6_4_runs.npz tools/crops results/reference.json
V9 samples: the as_is CVAE's own-prior test patterns (saved by the V9 run), joined by the V9
nearest-neighbour bridge (nn_bridge.py: kdtree, no gap limit, width 2, min_area 8), for the same
kept test of the run (<= 2 pieces, line 0.7-1.3x the mean real outline, copying <= the run's limit,
from results/reference.json). Writes the KEPT patterns as filled black-on-white PNGs + a picks json."""
import json, sys, os, glob, numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from PIL import Image
pat, npz, out, ref_json = sys.argv[1:5]
_8 = np.ones((3, 3), bool)
def outline(m): return np.argwhere(m & ~ndimage.binary_erosion(m, _8, border_value=0)).astype(np.float64)
def near(P, Q):
    d, idx = cKDTree(Q).query(P, k=1); i = int(d.argmin()); return float(d[i]), i, int(idx[i])
def bar(shape, a, b, width):
    r = width / 2.0
    lo = np.floor(np.minimum(a, b) - r - 1).astype(int).clip(0); hi = np.minimum(np.ceil(np.maximum(a, b) + r + 2).astype(int), shape)
    yy, xx = np.mgrid[lo[0]:hi[0], lo[1]:hi[1]]; p = np.stack([yy, xx], -1).astype(np.float64)
    ab = b - a; L2 = float(ab @ ab)
    t = np.zeros(yy.shape) if L2 == 0 else np.clip(((p - a) @ ab) / L2, 0, 1)
    d = np.linalg.norm(p - (a + t[..., None] * ab), axis=-1)
    m = np.zeros(shape, bool); m[lo[0]:hi[0], lo[1]:hi[1]] = d <= max(r, 0.71); return m
def bridge(fill, width=2, min_area=8):
    lab, n = ndimage.label(fill, _8)
    if n <= 1: return fill.copy(), n, 0
    sizes = np.bincount(lab.ravel())[1:]; mid = int(sizes.argmax()) + 1
    out = lab == mid; pieces = {}
    for k in range(1, n + 1):
        if k == mid or sizes[k - 1] < min_area: continue
        m = lab == k; pieces[k] = dict(mask=m, pts=outline(m))
    M = outline(out)
    for p in pieces.values(): d, i, j = near(p['pts'], M); p.update(d=d, a=p['pts'][i], b=M[j])
    nb = 0
    while pieces:
        k = min(pieces, key=lambda q: pieces[q]['d']); p = pieces.pop(k)
        br = bar(fill.shape, p['a'], p['b'], width); out |= p['mask'] | br; nb += 1
        if not pieces: break
        npts = outline(p['mask'] | br)
        for q in pieces.values():
            d, i, j = near(q['pts'], npts)
            if d < q['d']: q.update(d=d, a=q['pts'][i], b=npts[j])
    return out, n, nb
P = np.load(pat)                              # (250, 256, 32) packed bits
P = np.unpackbits(P, axis=-1).astype(bool) if P.dtype == np.uint8 and P.shape[-1] == 32 else P.astype(bool)
z = np.load(npz, allow_pickle=True)
split, kind, nv = z['split'], z['kind'], z['n_valid']
test, train = np.where(split == 'test')[0], np.where(split == 'train')[0]
assert len(test) == len(P), (len(test), P.shape)
fills = z['fills']
final = lambda r: np.unpackbits(fills[r, nv[r] - 1], axis=-1).astype(bool)
shrink = lambda f: f.reshape(64, 4, 64, 4).mean((1, 3)) > 0.5
train_small = np.stack([shrink(final(r)) for r in train])
def copying(f):        # highest IoU with any training final, at 1/4 size (V8's check)
    s = shrink(f); inter = (train_small & s).sum((1, 2)); union = (train_small | s).sum((1, 2))
    return float((inter / np.maximum(union, 1)).max())
def line_px(f): return int((f & ~ndimage.binary_erosion(f, _8, border_value=0)).sum())
ref = json.load(open(ref_json))
REF, CL = ref['ref_line_px_test'], ref['copy_limit_test']
rows = []
for i in range(len(P)):
    b, n, nb = bridge(P[i])
    pcs = int(ndimage.label(b, _8)[1]); L = line_px(b) / REF; c = copying(b)
    kept = pcs <= 2 and 0.7 <= L <= 1.3 and c <= CL
    rows.append(dict(i=i, shape=str(kind[test[i]]), pieces_before=int(n), bridges=nb, pieces_after=pcs, line=round(L, 3), copying=round(c, 3), kept=kept, b=b))
K = [r for r in rows if r['kept']]
print('kept', len(K), 'of', len(rows))
for f in glob.glob(f'{out}/v9_*.png'): os.remove(f)
for r in K: Image.fromarray(np.where(r['b'], 0, 255).astype(np.uint8)).save(f"{out}/v9_{r['i']:03d}.png")
json.dump([{k: v for k, v in r.items() if k != 'b'} for r in K], open(f'{out}/v9_picks.json', 'w'), indent=1)
