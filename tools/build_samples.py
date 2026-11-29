import base64, json, glob, os
SRC = os.path.expanduser('~/Downloads/export_final_iterations')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'samples')
import shutil
os.makedirs(OUT, exist_ok=True)
THICK = os.path.join(HERE, '.thick')
import subprocess, hashlib
os.makedirs(THICK, exist_ok=True)
def thick(p, n=1):
    out = THICK + '/' + hashlib.md5(p.encode()).hexdigest()[:10] + '.png'
    if not os.path.exists(out):
        subprocess.run(['ffmpeg','-loglevel','error','-y','-i',p,'-vf','crop=iw*0.97:ih*0.97,' + ','.join(['erosion']*n),out], check=True)
    return out
_n = [0]
def b64(p):
    _n[0] += 1
    name = f'{_n[0]:03d}.png'
    shutil.copy(p, os.path.join(OUT, name))
    return 'assets/samples/' + name

M = {
 'sim':  {'name': 'Simulator', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'Final state of a differential growth simulator run started from a {s}. The line lengthens, pushes against itself and folds until it fills the dish.'},
 'v42':  {'name': 'v4.2 prior', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'Invented by the v4.2 CVAE from its own learned prior for a {s} start. The model draws the filled inside of the shape; broken-off pieces are counted.'},
 'v5':   {'name': 'V5 prior', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'The V5 prior writes the code grid square by square, then the v4.2 decoder draws a {s}.'},
 'mask': {'name': 'Masked prior', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'The masked prior fills the whole code grid in a few passes: much faster than V5 (0.23 s vs 3.27 s per pattern) but more broken. Start shape: {s}.'},
 'rep':  {'name': 'Masked + repair', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'Masked prior output after repair passes, which refill the squares under broken-off pieces. Start shape: {s}.'},
 'kept': {'name': 'V5 prior, kept', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'An invented V5 pattern that passed the generate-and-filter check: one clean closed line.'},
 'g65':  {'name': 'V6.5 growth net', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'Grown step by step by the V6.5 growth network, trained on images only, from a {s} start. No simulator involved.'},
 'v9':   {'name': 'V9 CVAE + bridge', 'by': 'Ali Chaaraoui & Jay Anupoju',
          'desc': 'Invented by the CVAE retrained on the v6_4 runs, from its own learned prior for a {s} start, then every broken-off piece joined to the main shape by the nearest-neighbour bridge (KD tree, 2 px bars). Nothing deleted.'},
}

S = []
def add(src, shape, img, run='', stages=None, pieces=None):
    S.append({'src': src, 'shape': shape, 'img': img, 'run': run, 'stages': stages or [], 'pieces': pieces})

picks = [l.split('\t') for l in open(os.path.join(HERE,'picks.txt')).read().strip().split('\n')]
picks += [['b031_d083_final.png','heptagon'],['b031_d084_final.png','octagon'],['b005_d015_final.png','rectangle'],
          ['b031_d090_final.png','square'],['b029_d041_final.png','star (6-point)'],['b031_d098_final.png','circle'],
          ['b031_d095_final.png','crescent'],['b031_d081_final.png','cross']]
for f, shape in picks:
    run = f.replace('_final.png', '')
    iters = sorted(glob.glob(f'{SRC}/{run}_iter_*.png'))
    stages = [{'img': b64(thick(p)), 'label': 'Iteration ' + str(int(p[-7:-4]))} for p in (iters[:1] + iters[len(iters)//2:len(iters)//2+1])] if iters else []
    add('sim', shape.strip(), b64(thick(f'{SRC}/{f}')), run, stages)

shapes6 = ['star (6-point)', 'random polygon', 'pentagon', 'cross', 'ellipse', 'L-shape']
pcs = {'v42': [10,2,10,7,6,14], 'v5': [1,7,7,12,2,1], 'mask': [2,9,16,32,20,2], 'rep': [1,3,1,15,20,1]}
for k in ['v42', 'v5', 'mask', 'rep']:
    for i, sh in enumerate(shapes6):
        add(k, sh, b64(f'{HERE}/crops/{k}_{i}.png'), pieces=pcs[k][i])
for n in ['051', '094', '109', '171']:
    add('kept', 'random code', b64(thick(f'{HERE}/crops/v5_{n}.png')), run='v5_' + n, pieces=1)
shapes8 = ['star (5-point)', 'rectangle', 'star (6-point)', 'random points', 'circle', 'cross', 'star (8-point)', 'random polygon']
for i, sh in enumerate(shapes8):
    add('g65', sh, b64(f'{HERE}/crops/g65_{i}.png'))
# V9: the 99 KEPT test patterns of the V9 run (as_is own prior + nearest-neighbour bridge), see crops/v9_picks.json
for p in json.load(open(f'{HERE}/crops/v9_picks.json')):
    add('v9', p['shape'], b64(f"{HERE}/crops/v9_{p['i']:03d}.png"), run=f"V9 test {p['i']}, kept", pieces=f"{p['pieces_before']} → {p['pieces_after']}")

for i, s in enumerate(S): s['n'] = f'{i+1:02d}'
json.dump({'samples': S, 'methods': M}, open(os.path.join(ROOT, 'data', 'samples.json'), 'w'), indent=1)
print(len(S), 'samples')
