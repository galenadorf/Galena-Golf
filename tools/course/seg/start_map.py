#!/usr/bin/env python3
"""An all-in-one start map (as all_edit.py makes it) with the generated fairways in place of the current ones.

  ~/.venvs/galena/bin/python start_map.py --course <key> <fused.json>

Writes out/all_start_generated.png on all_edit.py's frame (out/all_edit.json), so a corrected copy saved as out/all_mask.png reads
back with all_read.py as usual. Greens, tees, bunkers and every other layer are the course's current ones; nothing else is touched.
"""
import json, os, sys
import numpy as np
from PIL import Image
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import Polygon

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
import all_edit as AE  # noqa: E402  (course from --course)


def main():
    src = [x for x in sys.argv[1:] if x.endswith('.json')][0]
    gen = json.load(open(src))
    fr = json.load(open(os.path.join(AE.OUT, 'all_edit.json')))
    tr = Affine(AE.RES, 0, fr['e0'], 0, -AE.RES, fr['n1'])
    rgb, res = AE.load_rgb()
    lo, hi = np.percentile(rgb, 1), np.percentile(rgb, 99.5)
    c0, r0 = int(round((fr['e0'] - AE.E0) / res)), int(round((AE.N1 - fr['n1']) / res))
    a = np.clip((rgb - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8)
    base = np.zeros((fr['h'], fr['w'], 3), np.uint8)
    sub = a[max(r0, 0):r0 + fr['h'], max(c0, 0):c0 + fr['w']]
    base[max(-r0, 0):max(-r0, 0) + sub.shape[0], max(-c0, 0):max(-c0, 0) + sub.shape[1]] = sub
    L, _ = AE.current()
    L['fairway'] = [Polygon(r[0], r[1:]).buffer(0) for r in gen['fair']]
    start = base.copy()
    for k in ('fescue', 'fairway', 'pond', 'creek', 'green', 'tee', 'bunker', 'path', 'building'):   # as all_edit.main: later ones on top
        ps = [p for p in L[k] if not p.is_empty] if k in AE.LAYERS else []
        if ps:
            m = features.rasterize([(p, 1) for p in ps], out_shape=(fr['h'], fr['w']), transform=tr, dtype='uint8') > 0
            start[m] = AE.PALETTE[k][0]
    if 'boundary' in AE.LAYERS:
        ring = L['boundary'].exterior.buffer(.9)
        start[features.rasterize([(ring, 1)], out_shape=(fr['h'], fr['w']), transform=tr, dtype='uint8') > 0] = AE.PALETTE['boundary'][0]
    out = os.path.join(AE.OUT, 'all_start_generated.png')
    Image.fromarray(start).save(out)
    print('wrote', out, start.shape[1], 'x', start.shape[0], len(L['fairway']), 'fairways')


if __name__ == '__main__':
    main()
