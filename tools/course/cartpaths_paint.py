"""Paved cart paths painted by hand on a clean aerial (Lacoma Blue, 2026-12-15: OSM's paths there are paved and gravel alike, and the
aerial cannot tell them apart well enough, so the user paints only the paved ones).

  cartpaths_paint.py --course <key> draw
      writes <share>/<key>/<key>_paved_paths.png: the 2023 aerial at its full 0.25 m (4 px per metre), nothing drawn on it, covering the
      course outline and 30 m round it; and out/cartpaths_paint/frame.json (the picture's frame) plus the untouched copy aerial.png
  cartpaths_paint.py --course <key> read [--write]
      reads the red #FF0000 strokes (any brush width): each is thinned to its middle line, smoothed along its length and drawn PATH_W wide.
      The paint is the whole network: pieces stay apart as painted (only slips under SLIP m are closed) and none is dropped for being short.
      Kept off greens (and their fringe and collar), bunkers and water; a tee box over a
      path is moved by build.py instead (course.TEES_OFF_PATHS). Writes out/cartpaths_paint/check.png and, with --write,
      out/cartpaths.json (the old one kept as cartpaths_before_paint.json) for build.py
"""
import json
import os
import shutil
import sys

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from shapely.geometry import LineString, mapping, shape
from shapely.ops import unary_union
from skimage.morphology import skeletonize

from cartpaths_edit import PATH_W
from cartpaths_read import smooth_line, trace
from common import KEY, OUT, cache

SHARE = '/mnt/k/- Share/hole_images'
MARGIN = 30.0   # m round the course outline
SLIP = 1.0      # m: a gap in the paint up to this wide is a slip of the brush
JOIN = 2.5      # m: the radius the inside corners of a junction are rounded to
SPUR = 4.0      # m: a shorter dead end off a junction is a spur of the thinning, not a path


def draw():
    bound = shape(json.load(open(os.path.join(OUT, 'boundary_final.json'))))
    with rasterio.open(cache('naip2023_025.tif')) as s:
        win = rasterio.windows.from_bounds(*bound.buffer(MARGIN).bounds, s.transform).round_offsets().round_lengths()
        rgb = s.read([1, 2, 3], window=win).transpose(1, 2, 0).astype(np.float32); T = s.window_transform(win)
    lo, hi = np.percentile(rgb, .5), np.percentile(rgb, 99.8)
    im = Image.fromarray(np.clip((rgb - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8))
    od = os.path.join(OUT, 'cartpaths_paint'); os.makedirs(od, exist_ok=True)
    im.save(os.path.join(od, 'aerial.png'))
    json.dump(dict(e0=T.c, n1=T.f, res=T.a, w=im.width, h=im.height), open(os.path.join(od, 'frame.json'), 'w'))
    sd = os.path.join(SHARE, KEY); os.makedirs(sd, exist_ok=True)
    dst = os.path.join(sd, f'{KEY}_paved_paths.png')
    shutil.copy(os.path.join(od, 'aerial.png'), dst)
    print(dst, im.size, f'{1 / T.a:.0f} px per metre')


def read(write):
    import hole_images as HI
    od = os.path.join(OUT, 'cartpaths_paint'); fr = json.load(open(os.path.join(od, 'frame.json')))
    im = Image.open(os.path.join(SHARE, KEY, f'{KEY}_paved_paths.png')).convert('RGB')
    assert im.size == (fr['w'], fr['h']), f'the picture is {im.size}, it was made {fr["w"]} x {fr["h"]}'
    a = np.asarray(im).astype(int); res = fr['res']
    red = np.abs(a - np.array((255, 0, 0))).max(2) <= 40
    k = int(round(SLIP / 2 / res))
    red = ndi.binary_closing(np.pad(red, 9), iterations=k)[9:-9, 9:-9]
    soft = ndi.gaussian_filter(red.astype(np.float32), .5 / res) > .5   # brush wobble makes no spurs
    blobs = ndi.label(red, np.ones((3, 3)))[1]
    lines, npos, _ = trace(skeletonize(soft), fr)
    deg = {}
    for _, p, q in lines:
        for n in (p, q):
            if n is not None:
                deg[n] = deg.get(n, 0) + 1
    out = []
    for pts, p, q in lines:
        P = np.array(pts, float)
        if p is not None:
            P = np.vstack([npos[p], P])
        if q is not None:
            P = np.vstack([P, npos[q]])
        if len(P) < 2:
            continue
        g = LineString(P)
        dead = [deg.get(n, 0) <= 1 for n in (p, q)]
        if g.length < SPUR and any(dead) and not all(dead):
            continue
        out.append(LineString(smooth_line(P)))
    F = HI.load_course(KEY)[0]['feat']
    net = unary_union([g.buffer(PATH_W / 2, quad_segs=8) for g in out])
    net = net.buffer(JOIN, quad_segs=8).buffer(-JOIN, quad_segs=8)
    for name, off in (('green', 1.9), ('sand', .3), ('water', .3)):
        z = unary_union([HI.poly_geom(p) for p in HI.dec_polys(F.get(name, ''))])
        hit = net.intersection(z.buffer(off))
        if hit.area > .5:
            print(f'cut off {name}: {hit.area:.0f} m2 at',
                  ', '.join(f'E{g.centroid.x:.0f} N{g.centroid.y:.0f} ({g.area:.0f})' for g in getattr(hit, 'geoms', [hit]) if g.area > .5))
        net = net.difference(z.buffer(off))
    polys = [g for g in getattr(net.simplify(.05), 'geoms', [net.simplify(.05)]) if g.area > 2]
    print(f'{blobs} painted pieces -> {len(polys)} path pieces, {sum(g.length for g in out):.0f} m, {sum(g.area for g in polys):.0f} m2')
    cv = Image.open(os.path.join(od, 'aerial.png')).convert('RGB'); d = ImageDraw.Draw(cv)
    edge = np.argwhere(red & ~ndi.binary_erosion(red))
    for r, c in edge:
        cv.putpixel((int(c), int(r)), (255, 0, 0))
    px = lambda cs: [((x - fr['e0']) / res, (fr['n1'] - y) / res) for x, y in cs]
    for g in polys:
        for ring in [g.exterior, *g.interiors]:
            d.line(px(ring.coords), fill=(255, 255, 0), width=2)
    cv.save(os.path.join(od, 'check.png'))
    if write:
        dst = os.path.join(OUT, 'cartpaths.json'); bak = os.path.join(OUT, 'cartpaths_before_paint.json')
        if os.path.exists(dst) and not os.path.exists(bak):
            shutil.copy(dst, bak)
        json.dump([mapping(g) for g in polys], open(dst, 'w'))
        im.save(os.path.join(od, 'painted.png'))
        print('written out/cartpaths.json: now build.py and install.py')


if __name__ == '__main__':
    if sys.argv[1] == 'draw':
        draw()
    else:
        read('--write' in sys.argv)
