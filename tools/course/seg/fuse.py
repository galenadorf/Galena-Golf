#!/usr/bin/env python3
"""Turn model probabilities into course features, combined with OSM and the aerial.

  ~/.venvs/galena/bin/python fuse.py --course <key> <probs.npy> [--raw-ariad] [--no-osm]

Rules (fixed in advance, not tuned on the course being tested):
  * the model's probabilities per class; --raw-ariad: Ariad's own channel 5 is really 'not golf', so it is moved to rough and
    water comes from the aerial and OSM only;
  * OSM's green, tee, fairway, bunker and water areas triple their class's odds where they lie (a prior, not an overwrite);
  * open water on the aerial (NDWI = (green - NIR)/(green + NIR) > .05, not where a bunker is seen, not under lidar canopy) also triples water's odds;
  * nothing golf more than 70 m from a hole line (OSM / game hole lines): other courses, lawns and fields stay rough;
    with --outline, nothing golf outside the course outline instead (a course with no hole lines yet: Champions);
  * pieces smaller than a real one are dropped (green 60 m2, tee 12, bunker 6, fairway 120, water 40) and small holes filled;
  * outlines traced from the blurred mask (common.smooth_polys) as the painted layers are; tee boxes squared (common.tee_rect).
Anything not green, tee, fairway, bunker or water is plain rough (never deep).
Writes <probs>_fused.npy (labels) and <probs>_fused.json (polygons per class, local metres).
"""
import json, os, sys
import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
import common  # noqa: E402  (course from --course)
import osm  # noqa: E402
import rasterio  # noqa: E402
from rasterio.enums import Resampling  # noqa: E402
import truth as T  # noqa: E402

MIN_M2 = {1: 60, 2: 12, 3: 120, 4: 6, 5: 40}
HOLE_GATE = 70
OSM_K = 3.0
NDWI_T = .05


def osm_rasters(fr):
    F = osm.load()
    def polys(k):
        out = []
        for f in F.get(k, []):
            g = f['poly']
            for p in getattr(g, 'geoms', [g]):
                out.append([list(p.exterior.coords)] + [list(r.coords) for r in p.interiors])
        return out
    R = {1: T.rast(polys('green'), fr), 2: T.rast(polys('tee'), fr), 3: T.rast(polys('fairway'), fr), 4: T.rast(polys('bunker'), fr),
         5: T.rast(polys('water') + polys('water_hazard') + polys('lateral_water_hazard'), fr)}
    return R, F


def ndwi(fr):
    p = None
    for f in ('naip2023_025.tif', 'naip.tif'):
        q = common.cache(f)
        if os.path.exists(q):
            p = q; break
    with rasterio.open(p) as s:
        a = s.read([2, 4], out_shape=(2, fr['H'], fr['W']), resampling=Resampling.average).astype(np.float32)
    return (a[0] - a[1]) / np.maximum(a[0] + a[1], 1)


def canopy(fr):
    p = common.cache('chm.tif')
    if not os.path.exists(p):
        return np.zeros((fr['H'], fr['W']), np.float32)
    from rasterio.warp import reproject
    out = np.zeros((fr['H'], fr['W']), np.float32)
    from rasterio.transform import from_origin
    with rasterio.open(p) as s:
        reproject(rasterio.band(s, 1), out, dst_transform=from_origin(fr['e0'], fr['n1'], fr['gsd'], fr['gsd']), dst_crs=s.crs, resampling=Resampling.max)
    return np.nan_to_num(out)


def hole_lines(fr):
    rd = common.load_rd()
    m = np.zeros((fr['H'], fr['W']), bool)
    from PIL import Image, ImageDraw
    im = Image.new('L', (fr['W'], fr['H']), 0); d = ImageDraw.Draw(im)
    for h in rd['holes']:
        d.line([((e - fr['e0']) / fr['gsd'], (fr['n1'] - n) / fr['gsd']) for e, n in h['line']], fill=255, width=2)
    m = np.asarray(im) > 0
    return ndi.distance_transform_edt(~m) * fr['gsd']


def outline_dist(fr):
    """Distance (m) outside the course's outline as osm.py gives it (0 inside): the gate for a course with no hole lines yet (--outline; Champions)."""
    from PIL import Image, ImageDraw
    im = Image.new('L', (fr['W'], fr['H']), 0); d = ImageDraw.Draw(im)
    for c in osm.load()['course']:
        d.polygon([((e - fr['e0']) / fr['gsd'], (fr['n1'] - n) / fr['gsd']) for e, n in c['poly'].exterior.coords], fill=255)
    return ndi.distance_transform_edt(np.asarray(im) == 0) * fr['gsd']


def fuse(p, fr, raw_ariad=False, use_osm=True, outline=False):
    p = p.astype(np.float32).copy()
    if raw_ariad:
        p[0] += p[5]; p[5] = 0
    R, _ = osm_rasters(fr) if use_osm else ({}, None)
    if use_osm:
        for c, m in R.items():
            p[c][m] *= OSM_K
            if raw_ariad and c == 5:
                p[5][m] = np.maximum(p[5][m], .5)
    w = (ndwi(fr) > NDWI_T) & (p[4] < .3) & (canopy(fr) < 1.5)   # sand reads near 0 too, and so does shade in the woods: no canopy on open water
    w = ndi.binary_opening(w, iterations=2)
    if not raw_ariad:
        p[5][w] *= OSM_K
    lab = p.argmax(0).astype(np.uint8)
    wat = w | (R[5] if use_osm else False)   # OSM's water and open water on the aerial are water whatever the model says (Ariad has no usable water class)
    lab[wat & (lab != 4)] = 5
    far = (outline_dist(fr) > 0) if outline else (hole_lines(fr) > HOLE_GATE)
    lab[far & (lab != 5)] = 0
    px = fr['gsd'] ** 2
    for c in (1, 2, 3, 4, 5):
        m = lab == c
        L, n = ndi.label(m)
        if n:
            sz = ndi.sum(m, L, range(1, n + 1))
            small = np.isin(L, np.nonzero(sz * px < MIN_M2[c])[0] + 1)
            lab[small] = 0
        m = lab == c
        filled = ndi.binary_fill_holes(m)
        holes = filled & ~m
        L, n = ndi.label(holes)
        if n:
            sz = ndi.sum(holes, L, range(1, n + 1))
            fill = np.isin(L, np.nonzero(sz * px < 25)[0] + 1) & (lab == 0)
            lab[fill] = c
    return lab


def polys(lab, fr):
    g = dict(e0=fr['e0'], n1=fr['n1'], res=fr['gsd'])
    out = {}
    for c, k in ((1, 'green'), (2, 'tee'), (3, 'fair'), (4, 'sand'), (5, 'water')):
        ps = common.smooth_polys(lab == c, g, 1.2, .5, MIN_M2[c], .25)
        rings = []
        for q in ps:
            for pp in getattr(q, 'geoms', [q]):
                if pp.is_empty or pp.area < MIN_M2[c]:
                    continue
                if k == 'tee':   # as build.py squares every tee box
                    pp = common.tee_rect(pp)
                rings.append([[list(map(float, xy)) for xy in pp.exterior.coords]] + [[list(map(float, xy)) for xy in r.coords] for r in pp.interiors])
        out[k] = rings
    return out


def main():
    a = sys.argv[1:]
    src = [x for x in a if x.endswith('.npy')][0]
    fr = json.load(open(src[:-4] + '.json'))
    p = np.load(src)
    lab = fuse(p, fr, '--raw-ariad' in a, '--no-osm' not in a, '--outline' in a)
    np.save(src[:-4] + '_fused.npy', lab)
    json.dump(polys(lab, fr), open(src[:-4] + '_fused.json', 'w'))
    print('wrote', src[:-4] + '_fused.*')


if __name__ == '__main__':
    main()
