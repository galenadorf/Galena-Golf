"""Fescue areas: read the hand-painted out/fescue_mask.png (pure magenta over out/fescue_base.png, same pixels) and write
out/fescue.json (polygons in local metres). build.py encodes them as feat.fescue; the game makes them, and only them, the
deep rough (tall, clumpy, penal). Redraw the mask and rerun fescue.py, build.py, install.py to change them.

Deep rough has two looks and one lie (2026-12-17). out/fescue.json holds ALL of it; out/golden.json the part painted as golden fescue, which build.py
passes on as feat.golden. Two paint colours: GOLD #C0A000 = deep rough: fescue, MAGENTA #FF00FF = deep rough: regular (dark green). On Woodbine all
deep rough is golden fescue, whichever of the two it is painted with (engine.longRough is off there)."""
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

from common import OUT, drop_small, fill_small, smooth_polys

MIN_AREA = 40.0  # m2: smaller specks and holes are paint noise
SMOOTH = 2.0  # px of Gaussian blur before the outline is traced (1 px = 0.5 m)
LEVEL = 0.5
TOL = 0.3

GOLD, PLAIN = (192, 160, 0), (255, 0, 255)   # paint colours: deep rough: fescue, deep rough: regular


def gold_update(gold, plain, write=True):
    """out/golden.json after newly painted golden fescue and regular deep rough (polygons): gold joins it, regular taken out. Returns the areas."""
    p = os.path.join(OUT, 'golden.json')
    old = [shape(g).buffer(0) for g in json.load(open(p))] if os.path.exists(p) else []
    if not gold and not plain:
        return old
    u = unary_union(old).difference(unary_union(plain)).union(unary_union(gold))
    res = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area >= 2]
    if write and (res or old):
        json.dump([mapping(g) for g in res], open(p, 'w'))
    return res


def from_mask(m, fr):
    """The fescue polygons from a boolean mask on the grid `fr` (also used by all_read.py)."""
    px = fr['res'] ** 2
    m = ndi.binary_closing(m, iterations=2)
    m = fill_small(drop_small(m, px, MIN_AREA), px, MIN_AREA, keep_edge=True)  # (the holes are unpainted specks inside painted areas)
    return smooth_polys(m, fr, SMOOTH, LEVEL, MIN_AREA, TOL)


def main():
    fr = json.load(open(os.path.join(OUT, 'fescue_base.json')))
    a = np.array(Image.open(os.path.join(OUT, 'fescue_mask.png')).convert('RGB')).astype(int)
    assert a.shape[1] == fr['w'] and a.shape[0] == fr['h'], 'the mask must have the base map\'s size'
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    polys = from_mask((r > 170) & (b > 170) & (g < 120) & (r - g > 90) & (b - g > 90), fr)  # magenta, also its anti-aliased edge pixels
    json.dump([mapping(p) for p in polys], open(os.path.join(OUT, 'fescue.json'), 'w'))
    print(len(polys), 'areas,', round(sum(p.area for p in polys) / 10000, 1), 'ha,', sum(len(p.exterior.coords) for p in polys), 'vertices')


if __name__ == '__main__':
    main()
