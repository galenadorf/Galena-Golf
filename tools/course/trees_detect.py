"""Trees found on the newest aerial alone, crown by crown (Chalet Hills, 2026-12-03): in place of the lidar trees (trees.py) and trees_aerial.py's corrections.

The canopy, at 0.5 m, is any of: leaf texture on the 0.25 m aerial (.cache/naip2023_025.tif, the newest NAIP year: crowns are rough and green,
lawn smooth); trees_aerial.py's classifier (taught by the lidar canopy model, .cache/chm.tif) where it is not shadow-dark; and dark ground where the lidar has
a tree LIDAR_TREE m tall (a crown's shaded side; a shadow on the grass has no height). Buildings, anything brighter than leaves ever are, greens, tee boxes,
bunkers and fairways more than 3 m in are taken off, and strips under 1.5 m wide. That canopy is
split into crowns: each crown's sunlit top is brighter than the gaps between crowns, so the peaks of the smoothed brightness (at least MIN_SEP m apart, a
little helped by the distance from the canopy's edge) seed a watershed over the canopy, and each basin is one tree. A crown's diameter is the circle
of its basin's area (D_MIN to D_MAX m); its height is the lidar's tallest point in it where the lidar saw a tree there, else the height a broadleaf
of that crown has (trees_paint.height). Every tree is a broadleaf (kind 0): the course's trees are deciduous (the user, 2026-12-03).

Writes out/trees.json [{e, n, d, h, kind}] (the lidar trees it replaces are kept as out/trees_lidar.json, and out/trees_aerial.json, which corrected
them, is set aside as out/trees_aerial_unused.json) and out/trees_detect.png (the aerial with every crown circled) to check it on.
Then build.py, install.py.   Run:  python trees_detect.py --course <key>
"""
import json
import os

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from rasterio import features as rfeat
from rasterio.transform import from_origin
from shapely.geometry import shape
from scipy import ndimage as ndi
from skimage.feature import peak_local_max
from skimage.segmentation import watershed

import osm
from common import DETAIL, OUT, cache, course
from trees_aerial import canopy_prob, naip2023
from trees_paint import height

E0, N0, E1, N1 = DETAIL
RES = .5        # m per pixel (trees_aerial.py's grid)
MIN_SEP = 4.0   # m between two crowns' tops
D_MIN, D_MAX = 2.0, 21.0   # m
MIN_AREA = 4.0  # m2: a smaller basin is not a tree
LIDAR_TREE = 3.0   # m
LAWN_BR = 125   # the aerial's brightness (raw 0-255) under which a lidar tree's spot is still canopy
SHADOW_BR = 95  # darker than this is shadow unless the lidar has a tree there
DARK_CONTRAST = 30.0   # TREES_CLASSIFIER 'mapped': a dark blob this much darker than the ground 15 m round is a small tree with its shadow
DARK_TEX = 5.5  # TREES_CLASSIFIER 'mapped': a dark patch this rough (local spread of the brightness) is a crown, not a shadow
NDVI_MIN, TEX_MIN = .19, 4.5   # leaf canopy: green and rough
SMOOTH_TEX = 4.0   # canopy_mapped: ground smoother than this (local spread of the brightness over 3.5 m), far from any lidar tree, is not a tree
BROWN_GR = 6.0   # canopy_mapped: green less than this above red is not leaves
BROWN_BR = 120.0   # canopy_mapped: and brighter than this (a dark crown has little green over red too)
MIN_BLOB = 10.0  # m2: a smaller patch of canopy is not a tree (mowing patterns on the fairways)


def not_tree(F, H, W, tr):
    """What is mapped as something other than a tree: fairways, greens, tee boxes, bunkers, ponds (1 m in from their edges), roads, cart paths, buildings."""
    import build
    geoms = []
    for f in ('fairways_painted.json', 'greens_painted.json', 'tees_painted.json', 'bunkers_painted.json', 'water_painted.json', 'cartpaths.json'):
        fp = os.path.join(OUT, f)
        if os.path.exists(fp):
            geoms += [shape(g).buffer(-1) for g in json.load(open(fp))]
    roads = build.side_roads(F, None)
    geoms += [g.buffer(3) for g in roads]
    if getattr(course, 'OSM_CARTPATHS', False):
        geoms += [g.buffer(-.3) for g in build.osm_cartpaths(F, roads)[0]]
    geoms += [f['poly'] for f in F['building']]
    geoms = [g for g in geoms if not g.is_empty]
    return rfeat.rasterize([(g, 1) for g in geoms], out_shape=(H, W), transform=tr, dtype='uint8').astype(bool)


def canopy_mapped(a2, ch, off, tr):
    """course.TREES_CLASSIFIER = 'mapped' (Countryside, 2007 lidar under a 2023 aerial): trees_aerial.canopy_prob's classifier, taught differently.
    canopy_prob learns 'not canopy' from wherever the lidar saw no tree, which teaches it that every tree planted or grown since the lidar is not
    canopy. Here 'not canopy' is what is mapped as something else (`off`: fairways, greens, tee boxes, bunkers, ponds, roads, paths, buildings) and
    smooth ground far from any lidar tree, and brownish ground (prairie grass) where the lidar saw no tree; 'canopy' is where the lidar saw a tree 4 m tall, less what is mapped as something else."""
    from sklearn.ensemble import HistGradientBoostingClassifier
    R, G, B, N = a2
    br = (R + G + B) / 3
    f = [R, G, B, N, (N - R) / (N + R + 1), G / (R + G + B + 1), N / (br + 1), G - R]
    for s in (3, 7, 15):
        m, mn = ndi.uniform_filter(br, s), ndi.uniform_filter(N, s)
        f += [m, np.sqrt(np.maximum(ndi.uniform_filter(br ** 2, s) - m ** 2, 0)), mn, np.sqrt(np.maximum(ndi.uniform_filter(N ** 2, s) - mn ** 2, 0))]
    f += [ndi.uniform_filter(br, 31) - br, ndi.minimum_filter(br, 9), ndi.maximum_filter(N, 9), ndi.gaussian_laplace(br, 2)]
    X = np.stack([x.ravel() for x in f], 1).astype(np.float32)
    m3 = ndi.uniform_filter(br, 7)
    smooth = np.sqrt(np.maximum(ndi.uniform_filter(br ** 2, 7) - m3 ** 2, 0)) < SMOOTH_TEX
    far = ndi.distance_transform_edt(ch < 3) * RES > 12
    brown = (ndi.gaussian_filter(G - R, 2) < BROWN_GR) & (ndi.gaussian_filter(br, 2) > BROWN_BR)   # native prairie grass, dry rough: bright, red as strong as green (sunlit leaves are greener, shaded ones darker)
    neg = (ndi.binary_erosion(off, iterations=1) | (smooth & far & (ch < .3)) | (brown & (ch < .3))).ravel()
    pos = (ndi.binary_erosion(ch >= 4, iterations=1) & ~off).ravel()
    rng = np.random.default_rng(0)
    ip, ineg = rng.choice(np.where(pos)[0], 80000), rng.choice(np.where(neg)[0], 300000)
    clf = HistGradientBoostingClassifier(max_iter=300, learning_rate=.1, max_leaf_nodes=63, random_state=0)
    clf.fit(np.concatenate([X[ip], X[ineg]]), np.r_[np.ones(len(ip)), np.zeros(len(ineg))])
    return clf.predict_proba(X)[:, 1].reshape(br.shape), br


def main():
    a4, a2 = naip2023()
    with rasterio.open(cache('chm.tif')) as s:
        chm = s.read(1).astype(np.float32)
    k = int(round(1 / RES))
    ch = np.nan_to_num(np.kron(chm, np.ones((k, k), np.float32)), nan=0)
    H, W = ch.shape
    tr = from_origin(E0, N1, RES, RES)
    F = osm.load()
    bld = rfeat.rasterize([(f['poly'].buffer(1.5), 1) for f in F['building']], out_shape=(H, W), transform=tr, dtype='uint8').astype(bool) if F['building'] else np.zeros((H, W), bool)

    mapped = getattr(course, 'TREES_CLASSIFIER', None) == 'mapped'
    P, br = canopy_mapped(a2, ch, not_tree(F, H, W, tr), tr) if mapped else canopy_prob(a2, ch)   # (canopy_prob: as trees_aerial.py)
    Ps = ndi.gaussian_filter(P, 1.5)
    brs = ndi.gaussian_filter(br, 1.5)
    rgb = a2[:3].transpose(1, 2, 0)
    lo, hi = np.percentile(rgb, 1), np.percentile(rgb, 99.5)
    vis = np.clip((rgb - lo) / (hi - lo) * 255, 0, 255).mean(2)
    bare = ndi.binary_dilation(ndi.gaussian_filter(vis, 1) > 150, iterations=2)
    # leaf texture: crowns are rough on the aerial, lawn and fairway smooth (Chalet Hills: local spread of the brightness 6 on crowns, 0.9 on lawn),
    # and leaves are green (NDVI .26 on crowns, .14 on lawn): this finds the sunlit crowns the classifier misses
    R, N = a2[0], a2[3]
    ndvi = ndi.gaussian_filter((N - R) / (N + R + 1), 1)
    mb = ndi.uniform_filter(br, 5)
    tex = ndi.gaussian_filter(np.sqrt(np.maximum(ndi.uniform_filter(br * br, 5) - mb * mb, 0)), 1)
    leafy = (ndvi > NDVI_MIN) & (tex > TEX_MIN) & (brs < LAWN_BR + 25) & (not mapped)   # (tuned on Chalet Hills' 2025 aerial: on another the classifier does it)
    # the shaded side of a crown is as dark as a shadow on the grass: dark ground is canopy only where the lidar has a tree LIDAR_TREE m tall
    # (a shadow on the grass has no height), and the classifier's canopy only where it is not that dark
    lid = (ch >= LIDAR_TREE) & (brs < LAWN_BR)
    can = leafy | ((Ps > .6) & (brs >= SHADOW_BR)) | lid
    if mapped:   # (old lidar) a tree grown since has no height: its dark crown counts where it is rough (leaves), a smooth dark patch is its shadow
        can |= (Ps > .6) & (brs < SHADOW_BR) & (tex > DARK_TEX)
    # never on a green, tee box or bunker, nor in a fairway more than 3 m in (a crown may hang over its edge)
    play = [os.path.join(OUT, f) for f in ('greens_painted.json', 'tees_painted.json', 'bunkers_painted.json')]
    keep_off = [shape(g).buffer(-.5) for f in play if os.path.exists(f) for g in json.load(open(f))]
    fp = os.path.join(OUT, 'fairways_painted.json')
    keep_off += [shape(g).buffer(-3) for g in json.load(open(fp))] if os.path.exists(fp) else []
    keep_off = [g for g in keep_off if not g.is_empty]
    off = rfeat.rasterize([(g, 1) for g in keep_off], out_shape=(H, W), transform=tr, dtype='uint8').astype(bool) if keep_off else np.zeros((H, W), bool)
    can = ndi.binary_opening(can & ~bld & ~bare & ~off, iterations=3)   # (1.5 m: the strips along mowing edges and bunker lips go)
    small = []
    if mapped:   # small trees grown since the lidar: a dark blob on bright grass, clear of every crown already found (a crown's own shadow touches it)
        b1 = ndi.gaussian_filter(br, .7)
        dark = (b1 < LAWN_BR) & (ndi.uniform_filter(br, 31) - b1 > DARK_CONTRAST) & ~bld & ~off & ~ndi.binary_dilation(can, iterations=6)
        dl, nd = ndi.label(ndi.binary_opening(dark, iterations=1))
        if nd:
            sz = ndi.sum(np.ones_like(dl), dl, np.arange(1, nd + 1)) * RES * RES
            ok = np.r_[False, (sz >= 5) & (sz <= 120)]
            # one tree each, kept apart from the canopy (they are under its smallest blob): the blob is crown and shadow, the shadow to the
            # north-west, so the tree is half the blob's width, its middle moved a quarter of the width south-east
            ys, xs = np.array(ndi.center_of_mass(dark, dl, np.arange(1, nd + 1))).reshape(-1, 2).T
            paved = ndi.uniform_filter(bare.astype(np.float32), 25)   # (a car on a car park or a road: pale paving round the blob)
            for i in np.nonzero(ok[1:])[0]:
                if paved[int(ys[i]), int(xs[i])] > .25:
                    continue
                w = 2 * np.sqrt(sz[i] / np.pi)
                d = float(np.clip(w * .7, D_MIN, 8))
                small.append(dict(e=round(E0 + (xs[i] + .5) * RES + w * .18, 1), n=round(N1 - (ys[i] + .5) * RES - w * .18, 1), d=round(d, 1),
                                  h=round(height(0, d), 1), kind=0))
            print(f'small dark trees: {len(small)}')
    can = ndi.binary_fill_holes(can) & ~bld & ~bare & ~off
    lab0, n0 = ndi.label(can)
    big = ndi.sum(can, lab0, np.arange(1, n0 + 1)) * RES * RES >= MIN_BLOB
    can = big[lab0 - 1] & (lab0 > 0)
    print(f'canopy {can.sum() * RES * RES / 1e4:.1f} ha')

    # crown tops: the brightness smoothed to about a crown's top, nudged by the distance from the canopy's edge
    dt = ndi.distance_transform_edt(can) * RES
    sc = ndi.gaussian_filter(br, 1.6 / RES / 2)
    sc = (sc - sc[can].mean()) / (sc[can].std() + 1e-6) + .25 * np.minimum(dt, 6)
    sc[~can] = sc[can].min() - 1
    pk = peak_local_max(sc, min_distance=int(MIN_SEP / RES), labels=can.astype(int), exclude_border=False)
    mk = np.zeros((H, W), np.int32)
    mk[pk[:, 0], pk[:, 1]] = np.arange(1, len(pk) + 1)
    lab = watershed(-sc, mk, mask=can)
    n = lab.max()
    area = ndi.sum(np.ones_like(lab), lab, np.arange(1, n + 1)) * RES * RES
    cy, cx = np.array(ndi.center_of_mass(can, lab, np.arange(1, n + 1))).T
    hmax = ndi.maximum(ch, lab, np.arange(1, n + 1))
    out = []
    for i in range(n):
        if area[i] < MIN_AREA:
            continue
        d = float(np.clip(2 * np.sqrt(area[i] / np.pi), D_MIN, D_MAX))
        h = float(hmax[i]) if hmax[i] >= 3 else height(0, d)
        out.append(dict(e=round(E0 + (cx[i] + .5) * RES, 1), n=round(N1 - (cy[i] + .5) * RES, 1), d=round(d, 1), h=round(min(h, 30), 1), kind=0))
    out += small
    ds = np.array([t['d'] for t in out])
    print(f'{len(out)} trees, all broadleaf; crown diameter median {np.median(ds):.1f} m, 10-90 % {np.percentile(ds, 10):.1f}-{np.percentile(ds, 90):.1f} m')

    tp, lp = os.path.join(OUT, 'trees.json'), os.path.join(OUT, 'trees_lidar.json')
    if os.path.exists(tp) and not os.path.exists(lp):
        os.rename(tp, lp)
    ap = os.path.join(OUT, 'trees_aerial.json')
    if os.path.exists(ap):
        os.replace(ap, os.path.join(OUT, 'trees_aerial_unused.json'))
    json.dump(out, open(tp, 'w'))
    # the check picture: the aerial at 0.25 m with every crown circled
    rgb4 = a4[:3].transpose(1, 2, 0)
    im = Image.fromarray(np.clip((rgb4 - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    for t in out:
        x, y, r = (t['e'] - E0) / .25, (N1 - t['n']) / .25, t['d'] / 2 / .25
        d.ellipse([x - r, y - r, x + r, y + r], outline=(255, 255, 0), width=2)
    im.save(os.path.join(OUT, 'trees_detect.png'))
    print('wrote', tp, 'and trees_detect.png')


if __name__ == '__main__':
    main()
