"""Roofs no footprint covers, found on the aerial and the lidar together (ER North, 2026-12-15): a roof has no leaves on the aerial (low NDVI) and
stands over 2.3 m on the lidar's height model, which leaves out ponds, sand, drives, cars and trees alike. Run after buildings_overture.py (the known
footprints) and buildings_detect.py (its colour classifier, out/buildings_prob.npy, finds the houses built since the lidar was flown, which have no
height there). Outlines follow the roof: the mask's own shape with its corners squared to the roof's long side.

  buildings_lidar.py --course <key>
Writes out/buildings_lidar_check_<n>.png, every candidate numbered with its place (drives in tree shade, ponds and cars come up too, so they are looked
at one by one). course.ROOFS_PICKED = [(e, n)] names the good ones by their middle; course.ROOFS_TRACED = [[(e, n), ...]] are roofs traced off the aerial
(a house the candidate joined to its drive, or put up since the lidar). Both go to out/buildings_detected.json, which build.py takes beside the others;
a footprint mostly inside one of them is taken out of buildings_painted.json. Then build.py, install.py.
"""
import json
import os

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from rasterio import features as rf
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from scipy import ndimage as ndi
from shapely import affinity
from shapely.geometry import Point, Polygon, mapping, shape
from shapely.ops import unary_union

import osm
from buildings_detect import E0, E1, N0, N1, RES, load, near_play
from common import OUT, cache, course

NDVI_ROOF, HIGH, MIN_M2 = .10, 2.3, 28.0   # leafless, m over the ground, smallest roof


def squared(p):
    """The outline with its edges run along and across the roof's long side (a raster mask at 1 m, smoothed open and shut), same area within a few %."""
    r = p.minimum_rotated_rectangle
    c = list(r.exterior.coords)
    k = max(range(2), key=lambda i: np.hypot(c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1]))
    ang = np.degrees(np.arctan2(c[k + 1][1] - c[k][1], c[k + 1][0] - c[k][0])); o = p.centroid
    if p.area > .8 * r.area:
        f = np.sqrt(p.area / r.area); return affinity.scale(r, f, f)
    q = affinity.rotate(p, -ang, origin=o); x0, y0, x1, y1 = q.bounds; s = 1.5
    w, h = int(np.ceil((x1 - x0) / s)), int(np.ceil((y1 - y0) / s))
    cells = []
    for i in range(w):
        for j in range(h):
            b = Polygon([(x0 + i * s, y0 + j * s), (x0 + (i + 1) * s, y0 + j * s), (x0 + (i + 1) * s, y0 + (j + 1) * s), (x0 + i * s, y0 + (j + 1) * s)])
            if b.intersection(q).area > .5 * s * s:
                cells.append(b)
    if not cells:
        return r
    u = unary_union(cells).buffer(1.6, join_style=2).buffer(-3.2, join_style=2).buffer(1.6, join_style=2)
    u = max(getattr(u, 'geoms', [u]), key=lambda g: g.area) if not u.is_empty else q
    return affinity.rotate(Polygon(u.exterior).simplify(.3), ang, origin=o)


def wings(p, full=.75):
    """A big building cut into wings that each nearly fill their rectangle: the game draws one box per footprint."""
    r = p.minimum_rotated_rectangle
    if p.area < 700 or p.area > full * r.area:
        return [p]
    c = list(r.exterior.coords); best = None
    for (a, b, d) in ((c[0], c[1], c[3]), (c[0], c[3], c[1])):      # cuts square to each side in turn
        for f in np.arange(.15, .86, .05):
            q = [a[i] + f * (b[i] - a[i]) for i in (0, 1)]; w = (d[0] - a[0], d[1] - a[1])
            one = Polygon([a, q, (q[0] + w[0], q[1] + w[1]), d])
            g = [max(getattr(x, 'geoms', [x]), key=lambda z: z.area) for x in (p.intersection(one), p.difference(one))]
            cost = sum(x.minimum_rotated_rectangle.area for x in g)
            if min(x.area for x in g) > 60 and (best is None or cost < best[0]):
                best = (cost, g)
    return [p] if best is None else [w for g in best[1] for w in wings(g, full)]


def main():
    a = load(); r, g, b, n = a; h, w = r.shape; tr = from_origin(E0, N1, RES, RES)
    ndvi = ndi.gaussian_filter((n - r) / (n + r + 1), 1); lum = (r + g + b) / 3
    with rasterio.open(cache('chm.tif')) as s:
        win = rasterio.windows.from_bounds(E0, N0, E1, N1, s.transform)
        ht = s.read(1, window=win, out_shape=(h, w), resampling=Resampling.bilinear, boundless=True, fill_value=0)
    prob = ndi.gaussian_filter(np.load(os.path.join(OUT, 'buildings_prob.npy')), 1)
    F = osm.load()
    R = lambda gs: rf.rasterize([(q, 1) for q in gs], out_shape=(h, w), transform=tr, dtype='uint8').astype(bool) if gs else np.zeros((h, w), bool)
    known = [x['poly'] for x in F['building']] + [shape(q) for q in json.load(open(os.path.join(OUT, 'buildings_painted.json')))]
    kn = unary_union([q.buffer(0) for q in known])
    play = R([x['poly'].buffer(1) for k in ('green', 'tee', 'bunker', 'water') for x in F[k]])
    near = near_play(F, getattr(course, 'OVERTURE_REACH', 110))
    road = R([q['line'].buffer(3.5) for q in F['road']])
    roof = (ndvi < NDVI_ROOF) & (lum > 45) & (ht > HIGH) & (ht < 22)
    fresh = (ndvi < NDVI_ROOF) & (prob > .6) & (ht <= HIGH)      # no height in 2019: a house built since, or a car, a pond, a drive
    cand = []
    for src, m, lo in (('lidar', roof, MIN_M2), ('new', fresh, 70.0)):
        m = ndi.binary_opening(m & ~play & ~road & ~R([kn.buffer(1.0)]), structure=np.ones((3, 3)), iterations=2)
        m = ndi.binary_fill_holes(ndi.binary_closing(m, structure=np.ones((3, 3)), iterations=2))
        for q, _ in rf.shapes(m.astype(np.uint8), mask=m, transform=tr):
            p = shape(q).buffer(0)
            if p.area < lo or p.area > 6000 or not p.intersects(near):
                continue
            t = p.minimum_rotated_rectangle; e = list(t.exterior.coords)
            if min(np.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]), np.hypot(e[2][0] - e[1][0], e[2][1] - e[1][1])) < 4.5 or p.area < .4 * t.area:
                continue
            if src == 'new' and any(shape(c['g']).distance(p) < 2 for c in cand):
                continue
            cand.append(dict(src=src, g=mapping(squared(p))))
    json.dump(cand, open(os.path.join(OUT, 'buildings_lidar_candidates.json'), 'w'))
    print(len(cand), 'candidates:', sum(c['src'] == 'lidar' for c in cand), 'standing in the lidar,', sum(c['src'] == 'new' for c in cand), 'without height there')
    src = rasterio.open(cache('naip2023_025.tif')); tiles = []
    for i, c in enumerate(cand):
        p = shape(c['g']); o = p.centroid; H = max(22, max(p.bounds[2] - p.bounds[0], p.bounds[3] - p.bounds[1]) / 2 + 8)
        im = src.read([1, 2, 3], window=rasterio.windows.from_bounds(o.x - H, o.y - H, o.x + H, o.y + H, src.transform), boundless=True).transpose(1, 2, 0)
        im = Image.fromarray(np.clip(im * 1.15, 0, 255).astype(np.uint8)).resize((236, 236)); d = ImageDraw.Draw(im); k = 118 / H
        for q, col in [(q, (255, 255, 0)) for q in known if q.distance(o) < H * 1.5] + [(p, (0, 255, 255) if c['src'] == 'lidar' else (255, 0, 255))]:
            for z in getattr(q, 'geoms', [q]):
                d.line([((x - o.x + H) * k, (o.y + H - y) * k) for x, y in z.exterior.coords], fill=col, width=2)
        d.text((4, 4), f'{i} {c["src"]} {p.area:.0f} ({o.x:.0f}, {o.y:.0f})', fill=(255, 255, 255), stroke_width=2, stroke_fill=(0, 0, 0)); tiles.append(im)
    for n_, at in enumerate(range(0, len(tiles), 48)):
        t = tiles[at:at + 48]; sh = Image.new('RGB', (8 * 240, -(-len(t) // 8) * 240))
        for k, x in enumerate(t):
            sh.paste(x, ((k % 8) * 240, (k // 8) * 240))
        sh.save(os.path.join(OUT, f'buildings_lidar_check_{n_}.png'))
    keep = [Polygon(t).buffer(0) for t in getattr(course, 'ROOFS_TRACED', [])]
    for e, n_ in getattr(course, 'ROOFS_PICKED', []):
        c = min((shape(c['g']) for c in cand), key=lambda g: g.centroid.distance(Point(e, n_)), default=None)
        if c is None or c.centroid.distance(Point(e, n_)) > 3:
            print('ROOFS_PICKED: no candidate at', (e, n_))
        else:
            keep.append(c)
    if keep:
        json.dump([mapping(w) for g in keep for w in wings(g)], open(os.path.join(OUT, 'buildings_detected.json'), 'w'))
        pp = os.path.join(OUT, 'buildings_painted.json'); old = [shape(g) for g in json.load(open(pp))]
        stay = [g for g in old if not any(g.intersection(q).area > .5 * g.area for q in keep)]
        json.dump([mapping(g) for g in stay], open(pp, 'w'))
        print(len(keep), 'roofs written to buildings_detected.json;', len(old) - len(stay), 'footprints gave way')


if __name__ == '__main__':
    main()
