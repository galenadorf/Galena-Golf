#!/usr/bin/env python3
"""Paint pictures with two holes each, every hole turned upright (tee at the bottom, green at the top), and the reader for them.

  hole_pairs.py draw <course> [--share "/mnt/k/- Share/hole_images"] [--pairs 1,17]   (only the pairs holding those holes; the others are left as they are)
  hole_pairs.py read <course> [--share ...] [--write]

draw: for each pair of holes (1-2, 3-4, ... 17-18) renders both holes with hole_images.py (bare: no numbers), turns each map so its
hole runs up the page, puts them side by side with an upright title, north arrow and 50 m bar per hole, and a key of the paint colours.
Writes <share>/<course>/pair_01_02.png ... and keeps exact copies plus each hole's north-up render in the course's out/hole_pairs/
(the baseline the reader compares against: never edit those).

read: every pixel of a pair picture that differs from its baseline is paint. Each panel's paint is turned back to north-up and then:
  tee box  #8000FF  a filled area: a new tee box; one painted OVER an existing tee box replaces it (the old one is deleted)
  bunker   #FF8000  a filled area: a new bunker; one painted OVER an existing bunker replaces it (deleted and redrawn as painted)
                    -> tees_painted.json / bunkers_painted.json: the course's whole set (they replace OSM's in build.py)
  everything else (tree X's and circles, white = regular rough, lime fairway, cyan OB line) goes to hole_images_read.py unchanged.
Deep rough: on a course whose deep rough is painted only (courses.json engine.paintedDeep: Lacoma) the key offers a filled magenta area
= deep rough, joined to what is on file. Elsewhere deep rough paint (big magenta areas) is refused when the course has no painted fescue map:
one painted area would switch the course to painted deep rough everywhere. A #008000 area is always trees here, never deep rough. Without --write it only reports. Then build.py and install.py.
"""
import json
import math
import os
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import mapping, shape
from shapely.ops import unary_union
from scipy import ndimage as ndi

import hole_images as HI

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
M = 45            # metres round the hole line, tees and green
GAP = 24          # px between panels
TOP = 64          # px of the picture's title bar
PH = 44           # px of each panel's own title
KEY_W = 430       # px of the key column
TEE_C, BUNK_C, WATER_C = (128, 0, 255), (255, 128, 0), (0, 128, 255)
WATER_SMOOTH = 2.5   # m: painted pond edges are low-passed this much (area kept), as build.py does OSM's ponds
KEY = [   # (colour, title, how): what read takes
    ('#8000FF', 'tee box', 'a filled area; over an old tee box = it replaces it'),
    ('#FF8000', 'bunker', 'a filled area; over an old bunker = it replaces it'),
    ('#FF00FF', 'X = remove a tree', 'a thin X over the tree'),
    ('#008000', 'add broadleaf', 'a filled circle as wide as the crown'),
    ('#008080', 'add conifer', 'a filled circle'),
    ('#000080', 'add shrub', 'a filled circle'),
    ('#FFFFFF', 'cut deep rough', 'over deep rough: it becomes regular rough'),
    ('#00FF00', 'add fairway', 'a filled area'),
    ('#0080FF', 'pond / lake', 'a filled area: water, added to the ponds on file'),
    ('#00FFFF', 'OB line, this hole only', 'a line; out of bounds is the side away from the hole'),
]


DEEP_KEY = [('#FF00FF', 'area = deep rough: regular', 'a filled area (a thin X in the same colour is a tree out)'),
            ('#C0A000', 'area = deep rough: fescue', 'a filled area: golden fescue')]


def painted_deep(key):
    """courses.json engine.paintedDeep: the course's deep rough is only what is painted, so painting it is how it gets any."""
    L = json.load(open(os.path.join(HERE, '..', '..', 'courses', 'courses.json')))
    L = L if isinstance(L, list) else L.get('courses', L)
    L = L if isinstance(L, list) else [dict(key=k, **v) for k, v in L.items()]
    return any(c['key'] == key and (c.get('engine') or {}).get('paintedDeep') for c in L)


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
        pic = Image.new('RGB', (WW, TOP + PH + HH + GAP), (24, 28, 24))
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
        legend(d, x, TOP + PH, sc, KEY[:3] + DEEP_KEY + KEY[3:] if painted_deep(key) else KEY)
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


def legend(d, x, y, sc, key=KEY):
    x += 6
    d.text((x, y + 10), 'PAINT WITH EXACTLY THESE COLOURS', font=HI.font(15, True), fill=(255, 230, 120), anchor='lm')
    y += 34
    for col, title, how in key:
        d.rectangle([x, y, x + 22, y + 22], fill=HI.hx(col), outline=(255, 255, 255))
        d.text((x + 32, y + 11), f'{col}  {title}', font=HI.font(15, True), fill=(255, 255, 255), anchor='lm')
        y += 26
        for ln in HI.textwrap.wrap(how, 44):
            d.text((x + 32, y + 8), ln, font=HI.font(13), fill=(170, 200, 255), anchor='lm'); y += 18
        y += 10
    y += 8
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
    od = out_dir(key)
    info = json.load(open(os.path.join(od, 'pairs.json')))
    os.environ['GALENA_COURSE'] = key
    sys.argv = [sys.argv[0], '--course', key]
    from build import smooth_poly
    from common import OUT
    rd = HI.load_course(key)[0]
    tees_old = [HI.poly_geom(p) for p in HI.dec_polys(rd['feat'].get('tee', ''))]
    bp = os.path.join(OUT, 'bunkers_painted.json')
    bunk_old = [shape(g) for g in json.load(open(bp))] if os.path.exists(bp) else [HI.poly_geom(p) for p in HI.dec_polys(rd['feat'].get('sand', ''))]
    tees_new, bunk_new, water_new, notes = [], [], [], []
    syn = os.path.join(od, '_read'); shutil.rmtree(syn, ignore_errors=True)
    os.makedirs(os.path.join(syn, 'share', key)); os.makedirs(os.path.join(syn, 'base', key))
    frames, other = {}, False
    for fn, panels in info.items():
        sp = os.path.join(share, key, fn)
        im = np.asarray(Image.open(sp).convert('RGB')).astype(int); bm = np.asarray(Image.open(os.path.join(od, fn)).convert('RGB')).astype(int)
        if im.shape != bm.shape:
            notes.append(f'{fn}: picture size changed ({im.shape[1]}x{im.shape[0]}, drawn {bm.shape[1]}x{bm.shape[0]}): skipped, never resize or crop')
            continue
        ch = np.abs(im - bm).sum(2) > 0
        for p in panels:
            sl = (slice(p['y0'], p['y0'] + p['H']), slice(p['x0'], p['x0'] + p['W']))
            pch = ch[sl]
            if not pch.any():
                continue
            # the paint, turned back to north-up (nearest: colours stay exact)
            rgba = np.zeros((p['H'], p['W'], 4), np.uint8); rgba[..., :3] = im[sl]; rgba[..., 3] = pch * 255
            nw = p['north']
            back = np.asarray(Image.fromarray(rgba, 'RGBA').transform((nw['W'], nw['H']), Image.AFFINE, north_to_panel(p), resample=Image.NEAREST))
            pm = back[..., 3] > 0; pc = back[..., :3].astype(int)
            tr = Affine(1 / p['sc'], 0, nw['e0'], 0, -1 / p['sc'], nw['n1'])
            tm = pm & (np.abs(pc - TEE_C).sum(2) <= 40); bmk = pm & (np.abs(pc - BUNK_C).sum(2) <= 40)
            if tm.any() or bmk.any():   # an old outline of the same colour crossing the paint is unchanged there: count it where paint is on both sides
                bn = np.asarray(Image.open(os.path.join(od, nw['file'])).convert('RGB')).astype(int)
                for m, col in ((tm, TEE_C), (bmk, BUNK_C)):
                    if m.any():
                        m |= ndi.binary_closing(m, iterations=3) & (np.abs(bn - col).sum(2) <= 120)
            t_ = areas(tm, tr, .3, 6); b_ = areas(bmk, tr, .5, 4)
            tees_new += t_; bunk_new += b_
            wm = pm & (np.abs(pc - WATER_C).sum(2) <= 40)
            w_ = areas(wm, tr, .5, 10)
            water_new += w_
            if w_:
                notes.append(f'hole {p["hole"]}: {len(w_)} pond(s) painted')
            if t_ or b_:
                notes.append(f'hole {p["hole"]}: {len(t_)} tee box(es), {len(b_)} bunker(s) painted')
            # the rest of the paint, stamped on the north-up baseline, for hole_images_read.py
            base = np.asarray(Image.open(os.path.join(od, nw['file'])).convert('RGB')).copy()
            rest = pm & ~tm & ~bmk & ~wm
            if rest.sum() >= 30:
                other = True
                stamped = base.copy(); stamped[rest] = pc[rest].astype(np.uint8)
                nm = f'hole_{p["hole"]:02d}.png'
                Image.fromarray(stamped).save(os.path.join(syn, 'share', key, nm)); Image.fromarray(base).save(os.path.join(syn, 'base', key, nm))
                frames[str(p['hole'])] = dict(frame=dict(file=nm, hole=p['hole'], px_per_m=p['sc'], map_origin_px=[0, 0], map_size_px=[nw['W'], nw['H']],
                                                         top_left_enu=[nw['e0'], nw['n1']]), objects=[])
    print('\n'.join(notes) if notes else 'no tee box or bunker paint')
    rep = []
    tees_out = replace_in(tees_old, tees_new, 'tee box', rep) if tees_new else None
    bunk_out = replace_in(bunk_old, bunk_new, 'bunker', rep, smooth=lambda g: smooth_poly(g, BUNK_SMOOTH)) if bunk_new else None
    if rep:
        print('\n'.join(rep))
    if tees_out is not None:
        print(f'tee boxes {len(tees_old)} -> {len(tees_out)}')
    if bunk_out is not None:
        print(f'bunkers {len(bunk_old)} -> {len(bunk_out)}')
    wp = os.path.join(OUT, 'water_added.json')
    water_out = None
    if water_new:   # a pond painted on both panels is one pond; joined to the ponds already added
        u = unary_union([shape(g) for g in json.load(open(wp))] + water_new if os.path.exists(wp) else water_new)
        water_out = [smooth_poly(g, WATER_SMOOTH) for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon']
        print(f'ponds: {len(water_out)} on file after this read (' + ', '.join(f'E{g.centroid.x:.0f} N{g.centroid.y:.0f} {g.area:.0f} m2' for g in water_out) + ')')
    ok = True
    if other:
        os.environ['GREEN_IS_TREE'] = '1'   # the key offers #008000 only as trees
        json.dump(frames, open(os.path.join(syn, 'share', key, '_frames_and_objects.json'), 'w'))
        cmd = [sys.executable, os.path.join(HERE, 'hole_images_read.py'), key, '--baseline', os.path.join(syn, 'base'), '--share', os.path.join(syn, 'share'),
               '--holes', ','.join(sorted(frames, key=int, reverse=True))]
        rep = subprocess.run(cmd, capture_output=True, text=True, cwd=HERE)
        print('--- other paint (hole_images_read.py):\n' + rep.stdout.strip() + ('\n' + rep.stderr.strip() if rep.returncode else ''))
        fesc = os.path.exists(os.path.join(OUT, 'fescue.json'))
        if 'deep rough painted' in rep.stdout and not fesc and not painted_deep(key):
            print('REFUSED: deep rough was painted, and this course has no painted deep rough map: one painted area would make it the only deep rough on the '
                  'course. Nothing written. Take the magenta / #C0A000 areas off (or say to switch the course to painted deep rough).')
            ok = False
        if rep.returncode:
            ok = False
    if not write or not ok:
        if ok and not other:
            print('(report only: nothing written; add --write)')
        return
    if tees_out is not None:
        json.dump([mapping(p) for p in tees_out], open(os.path.join(OUT, 'tees_painted.json'), 'w'))
    if bunk_out is not None:
        json.dump([mapping(p) for p in bunk_out], open(bp, 'w'))
    if water_out is not None:
        json.dump([mapping(p) for p in water_out], open(wp, 'w'))
    if other:
        r = subprocess.run(cmd + ['--write'], capture_output=True, text=True, cwd=HERE)
        print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else r.stderr)
    shutil.rmtree(syn, ignore_errors=True)
    print('written to', OUT, '- now run build.py and install.py for', key)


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
