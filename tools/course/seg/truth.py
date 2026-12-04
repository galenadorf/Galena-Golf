"""The game's surfaces for a course (courses/<key>.js) as class rasters on a prediction's grid, and IoU scoring."""
import os, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
import hole_images as HI  # noqa: E402

NAMES = ['background', 'green', 'tee', 'fairway', 'bunker', 'water']
FEAT = {1: ['green'], 2: ['tee'], 3: ['fair'], 4: ['sand'], 5: ['water', 'creek']}


def rast(polys, fr):
    M = Image.new('L', (fr['W'], fr['H']), 0)
    for rings in polys:
        t = Image.new('L', M.size, 0); d = ImageDraw.Draw(t)
        f = lambda r: [((e - fr['e0']) / fr['gsd'], (fr['n1'] - n) / fr['gsd']) for e, n in r]
        d.polygon(f(rings[0]), fill=255)
        for r in rings[1:]:
            d.polygon(f(r), fill=0)
        M = Image.fromarray(np.maximum(np.asarray(M), np.asarray(t)))
    return np.asarray(M) > 0


def game_classes(key, fr):
    C = HI.Course(key)
    lab = np.zeros((fr['H'], fr['W']), np.uint8)
    for c in (3, 2, 1, 4, 5):   # later wins: fairway < tee < green < bunker < water
        for k in FEAT[c]:
            lab[rast(C.feat.get(k, []), fr)] = c
    inb = rast([[C.bnd]], fr) if C.bnd else np.ones_like(lab, bool)
    return lab, inb, C


def iou(pred, lab, mask):
    out = {}
    for c in range(1, 6):
        a = (pred == c) & mask; b = (lab == c) & mask
        u = (a | b).sum()
        out[NAMES[c]] = round(float((a & b).sum() / u), 3) if u else None
    v = [x for x in out.values() if x is not None]
    out['mean'] = round(sum(v) / len(v), 3)
    return out
