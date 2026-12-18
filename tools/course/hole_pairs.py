#!/usr/bin/env python3
"""Paint pictures with two holes each, every hole turned upright (tee at the bottom, green at the top), and the reader for them.

  hole_pairs.py draw <course> [--share "/mnt/k/- Share/hole_images"] [--pairs 1,17]   (only the pairs holding those holes; the others are left as they are)
  hole_pairs.py read <course> [--share ...] [--write]

draw: for each pair of holes (1-2, 3-4, ... 17-18) renders both holes with hole_images.py (bare: no numbers), turns each map so its
hole runs up the page, puts them side by side with an upright title, north arrow and 50 m bar per hole, and THE paint key (paint_key.py: the same
colours on every picture and every course) in two columns. Writes <share>/<course>/pair_01_02.png ... and keeps exact copies plus each hole's
north-up render in the course's out/hole_pairs/ (the baseline the reader compares against: never edit those).

read: every pixel of a pair picture that differs from its baseline is paint. It is turned back to north-up, put on the whole-course picture's
grid and read by course_paint.read, the one reader for the whole key (see its docstring for what each colour does). Without --write it only reports.
Then build.py and install.py.
"""
import json
import math
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw
from rasterio import features
from shapely.geometry import shape
from shapely.ops import unary_union

import hole_images as HI
import paint_key as PK

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
M = 45            # metres round the hole line, tees and green
GAP = 24          # px between panels
TOP = 64          # px of the picture's title bar
PH = 44           # px of each panel's own title
KEY_W = 940       # px of the key columns (two columns of paint_key's key)
WATER_SMOOTH = 2.5   # m: painted pond edges are low-passed this much (area kept), as build.py does OSM's ponds


def out_dir(key):
    return os.path.join(HERE, 'courses', key, 'out', 'hole_pairs')


def hole_axes(h):
    """origin (the tee end of the line), forward and right unit vectors (tee to green, and 90 degrees clockwise of it)."""
    L = h['line']
    o = np.array(L[0], float); g = np.array(L[-1], float)
    f = (g - o) / np.linalg.norm(g - o)
    return o, f, np.array([f[1], -f[0]])


def panel_box(h, o, f, r):
    """the hole's corridor in (across u, along v) metres: line, tees and green with M round them."""
    pts = [np.array(p, float) for p in h['line']] + [np.array(h['tee'], float), np.array(h['green'], float)]
    for t in (h.get('mk') or {}).values():   # every tee set's marker spot, so all the hole's tee boxes are in the picture
        pts.append(np.array(t[:2], float))
    u = [float((p - o) @ r) for p in pts]; v = [float((p - o) @ f) for p in pts]
    return min(u) - M, max(u) + M, min(v) - M, max(v) + M


def draw(key, share, only=None):
    C = HI.Course(key)
    holes = C.rd['holes']
    od = out_dir(key); os.makedirs(od, exist_ok=True)
    sd = os.path.join(share, key); os.makedirs(sd, exist_ok=True)
    pj = os.path.join(od, 'pairs.json')
    info = json.load(open(pj)) if only and os.path.exists(pj) else {}
    for a in range(0, len(holes), 2):
        pair = [a, a + 1] if a + 1 < len(holes) else [a]
        if only and not any(h + 1 in only for h in pair):
            continue
        geo = []
        for hi in pair:
            o, f, r = hole_axes(holes[hi]); u0, u1, v0, v1 = panel_box(holes[hi], o, f, r)
            geo.append((hi, o, f, r, u0, u1, v0, v1))
        sc = min(3.5, 2200 / max(g[7] - g[6] for g in geo))   # both holes at one scale
        panels = []
        for hi, o, f, r, u0, u1, v0, v1 in geo:
            cs = [o + u * r + v * f for u in (u0, u1) for v in (v0, v1)]
            E0 = min(c[0] for c in cs) - 2; E1 = max(c[0] for c in cs) + 2; N0 = min(c[1] for c in cs) - 2; N1 = max(c[1] for c in cs) + 2
            tmp = os.path.join(od, '_render')
            fr, _ = C.render(hi, tmp, box=(E0, N0, E1, N1), scale=sc, bare=True)
            full = Image.open(os.path.join(tmp, fr['file'])).convert('RGB')
            W0, H0 = fr['map_size_px']; oy = fr['map_origin_px'][1]
            nu = full.crop((0, oy, W0, oy + H0))
            nu_name = f'north_{hi + 1:02d}.png'
            nu.save(os.path.join(od, nu_name))
            # panel pixel (x, y) -> north-up pixel (X, Y): see hole_pairs_affine
            W, H = int(math.ceil((u1 - u0) * sc)), int(math.ceil((v1 - v0) * sc))
            A = panel_to_north(o, f, r, u0, v1, sc, fr['top_left_enu'][0], fr['top_left_enu'][1])
            pan = nu.transform((W, H), Image.AFFINE, A, resample=Image.BICUBIC, fillcolor=(30, 34, 30))
            panels.append(dict(hole=hi + 1, img=pan, W=W, H=H, sc=sc, o=o.tolist(), f=f.tolist(), r=r.tolist(), u0=u0, v1=v1,
                               north=dict(file=nu_name, e0=fr['top_left_enu'][0], n1=fr['top_left_enu'][1], W=W0, H=H0)))
            shutil.rmtree(tmp, ignore_errors=True)
        # the picture
        HH = max(p['H'] for p in panels)
        WW = sum(p['W'] for p in panels) + GAP * (len(panels) + 1) + KEY_W
        pic = Image.new('RGB', (WW, max(TOP + PH + HH + GAP, PK.key_height(cols=2) + 330 + TOP + PH)), (24, 28, 24))
        d = ImageDraw.Draw(pic)
        name = C.meta.get('name')
        d.text((GAP, TOP / 2), f'{name}  -  Holes ' + ' & '.join(str(p['hole']) for p in panels), font=HI.font(28, True), fill=(255, 255, 255), anchor='lm')
        x = GAP
        for p in panels:
            h = holes[p['hole'] - 1]
            p['x0'], p['y0'] = x, TOP + PH
            pic.paste(p['img'], (x, TOP + PH))
            d.text((x, TOP + PH / 2), f'Hole {p["hole"]}   par {h["par"]}   {h["yd"]} yd', font=HI.font(20, True), fill=(255, 230, 120), anchor='lm')
            decorate(d, p)
            x += p['W'] + GAP
        legend(d, x, TOP + PH, sc)
        fn = 'pair_' + '_'.join(f'{p["hole"]:02d}' for p in panels) + '.png'
        pic.save(os.path.join(od, fn), compress_level=3)
        shutil.copyfile(os.path.join(od, fn), os.path.join(sd, fn))
        info[fn] = [{k: v for k, v in p.items() if k != 'img'} for p in panels]
        print(fn, pic.size, 'scale', round(sc, 2), 'px/m', flush=True)
    json.dump(dict(sorted(info.items())), open(pj, 'w'), indent=1)


def panel_to_north(o, f, r, u0, v1, sc, E0, N1):
    """PIL AFFINE coefficients: north-up pixel (X, Y) of panel pixel (x, y). Panel: u = u0 + x / sc across (right +), v = v1 - y / sc along;
    point = o + u r + v f; north-up X = (e - E0) sc, Y = (N1 - n) sc."""
    a, b = r[0], -f[0]
    c = sc * (o[0] + u0 * r[0] + v1 * f[0] - E0)
    dd, e = -r[1], f[1]
    ff = sc * (N1 - o[1] - u0 * r[1] - v1 * f[1])
    return (a, b, c, dd, e, ff)


def north_to_panel(p):
    """PIL AFFINE coefficients: panel pixel (x, y) of north-up pixel (X, Y) (the inverse of panel_to_north)."""
    o, f, r = np.array(p['o']), np.array(p['f']), np.array(p['r']); sc = p['sc']; E0, N1 = p['north']['e0'], p['north']['n1']
    # e = E0 + X / sc, n = N1 - Y / sc; u = (P - o).r, v = (P - o).f; x = sc (u - u0), y = sc (v1 - v)
    a = r[0]; b = -r[1]; c = sc * ((E0 - o[0]) * r[0] + (N1 - o[1]) * r[1] - p['u0'])
    dd = -f[0]; e = f[1]; ff = sc * (p['v1'] - (E0 - o[0]) * f[0] - (N1 - o[1]) * f[1])
    return (a, b, c, dd, e, ff)


def decorate(d, p):
    """upright north arrow and 50 m bar in a panel."""
    x0, y0, W, sc = p['x0'], p['y0'], p['W'], p['sc']
    nx, ny = p['r'][1], -p['f'][1]   # north (0, 1) in panel pixels: across = r.n, up = f.n
    cx, cy = x0 + W - 46, y0 + 50
    tip = (cx + nx * 26, cy + ny * 26); tail = (cx - nx * 18, cy - ny * 18)
    px_, py_ = -ny, nx
    d.polygon([tip, (tail[0] + px_ * 11, tail[1] + py_ * 11), (cx - nx * 8, cy - ny * 8), (tail[0] - px_ * 11, tail[1] - py_ * 11)], fill=(255, 255, 255), outline=(0, 0, 0))
    d.text((cx - nx * 34, cy - ny * 34), 'N', font=HI.font(18, True), fill=(255, 255, 255), anchor='mm', stroke_width=2, stroke_fill=(0, 0, 0))
    bx, by = x0 + 20, y0 + 40
    d.rectangle([bx - 6, by - 26, bx + 50 * sc + 6, by + 8], fill=(0, 0, 0))
    d.line([(bx, by), (bx + 50 * sc, by)], fill=(255, 255, 255), width=4)
    d.text((bx + 25 * sc, by - 12), '50 m', font=HI.font(14, True), fill=(255, 255, 255), anchor='mm')


def legend(d, x, y, sc):
    """paint_key's key (the same on every picture and course) in two columns, then the rules of the picture."""
    x += 6
    y = PK.draw_key(d, x, y, HI.font, cols=2, col_w=460, wrap=46) + 14
    for ln in ('Solid colours, hard edges. Never resize or crop.', 'Save over the same file.', 'Each hole is turned: tee at the bottom,',
               'green at the top; the arrow points north.', f'Scale {sc:.2f} px per metre.'):
        d.text((x, y), ln, font=HI.font(13), fill=(200, 210, 200)); y += 19


# ---- reading --------------------------------------------------------------------------------------------------------------------------------
def areas(mask, tr, close=.5, min_m2=4):
    if mask.sum() < 30:
        return []
    polys = [shape(g) for g, v in features.shapes(mask.astype(np.uint8), mask=mask, transform=tr) if v]
    u = unary_union(polys).buffer(close).buffer(-close).simplify(.2)
    return [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area >= min_m2]


BUNK_SMOOTH = 1.5   # m: painted bunker edges are low-passed this much (area kept) once the pieces are joined


def replace_in(old, new, what, notes, smooth=None):
    """new areas replace every old one they are painted over (overlap 25 % of the old one, or 6 m2); the rest of the old ones stay. Painted
    areas that overlap (the same bunker painted on both panels of a picture, or on two pictures) are one area first."""
    u = unary_union(new) if new else None
    new = [g for g in getattr(u, 'geoms', [u]) if u is not None and g.geom_type == 'Polygon']
    if smooth:
        new = [smooth(g) for g in new]
    gone = set()
    for p in new:
        hit = [i for i, q in enumerate(old) if q.intersection(p).area >= min(6, .25 * q.area)]
        gone.update(hit)
        notes.append(f'{what} painted at E{p.centroid.x:.0f} N{p.centroid.y:.0f} ({p.area:.0f} m2): ' + (f'replaces {len(hit)} old one(s)' if hit else 'new'))
    return [q for i, q in enumerate(old) if i not in gone] + new


def read(key, share, write):
    """Every changed pixel of every pair picture is turned back to north-up, put on the whole-course picture's grid (3 px per metre, course_paint.py's
    baseline, made here if missing) and the result read by course_paint.read: one reader for every colour of paint_key's key."""
    od = out_dir(key)
    info = json.load(open(os.path.join(od, 'pairs.json')))
    os.environ['GALENA_COURSE'] = key
    sys.argv = [sys.argv[0], '--course', key]
    import course_paint as CP
    cdir = CP.out_dir(key)
    if not os.path.exists(os.path.join(cdir, 'course.json')):
        CP.draw(key, None, lines=False)
    fr = json.load(open(os.path.join(cdir, 'course.json')))
    stamped = np.asarray(Image.open(os.path.join(cdir, 'course.png')).convert('RGB')).copy()
    res = 1 / CP.SCALE
    n_px = 0
    for fn, panels in info.items():
        sp = os.path.join(share, key, fn)
        im = np.asarray(Image.open(sp).convert('RGB')).astype(int); bm = np.asarray(Image.open(os.path.join(od, fn)).convert('RGB')).astype(int)
        if im.shape != bm.shape:
            print(f'{fn}: picture size changed ({im.shape[1]}x{im.shape[0]}, drawn {bm.shape[1]}x{bm.shape[0]}): skipped, never resize or crop')
            continue
        ch = np.abs(im - bm).sum(2) > 0
        for p in panels:
            sl = (slice(p['y0'], p['y0'] + p['H']), slice(p['x0'], p['x0'] + p['W']))
            if not ch[sl].any():
                continue
            # the paint, turned back to north-up (nearest: colours stay exact)
            rgba = np.zeros((p['H'], p['W'], 4), np.uint8); rgba[..., :3] = im[sl]; rgba[..., 3] = ch[sl] * 255
            nw = p['north']
            back = np.asarray(Image.fromarray(rgba, 'RGBA').transform((nw['W'], nw['H']), Image.AFFINE, north_to_panel(p), resample=Image.NEAREST))
            # each course-grid pixel the panel's north-up picture covers takes that picture's pixel under its centre (no gaps, whatever the scales)
            c0 = max(0, int(np.floor((nw['e0'] - fr['e0']) / res))); c1 = min(fr['w'], int(np.ceil((nw['e0'] + nw['W'] / p['sc'] - fr['e0']) / res)))
            r0 = max(fr['top'], int(np.floor(fr['top'] + (fr['n1'] - nw['n1']) / res))); r1 = min(fr['top'] + fr['h'], int(np.ceil(fr['top'] + (fr['n1'] - nw['n1'] + nw['H'] / p['sc']) / res)))
            cc, rr = np.meshgrid(np.arange(c0, c1), np.arange(r0, r1))
            e = fr['e0'] + (cc + .5) * res; n = fr['n1'] - (rr - fr['top'] + .5) * res
            X = np.floor((e - nw['e0']) * p['sc']).astype(int); Y = np.floor((nw['n1'] - n) * p['sc']).astype(int)
            ok = (X >= 0) & (X < nw['W']) & (Y >= 0) & (Y < nw['H'])
            ok[ok] = back[Y[ok], X[ok], 3] > 0
            stamped[rr[ok], cc[ok]] = back[Y[ok], X[ok], :3]
            n_px += int(ok.sum())
    print(f'{n_px} painted pixels from the pair pictures, put on the course grid')
    CP.read(key, share, write, stamped=stamped.astype(int))


def main():
    a = sys.argv[1:]
    share = '/mnt/k/- Share/hole_images'
    if '--share' in a:
        i = a.index('--share'); share = a[i + 1]; del a[i:i + 2]
    write = '--write' in a
    a = [x for x in a if x != '--write']
    only = None
    if '--pairs' in a:
        i = a.index('--pairs'); only = {int(x) for x in a[i + 1].split(',')}; del a[i:i + 2]
    if len(a) != 2 or a[0] not in ('draw', 'read'):
        sys.exit(__doc__)
    if a[0] == 'draw':
        draw(a[1], share, only)
    else:
        read(a[1], share, write)


if __name__ == '__main__':
    main()
