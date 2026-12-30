"""Reads the painted review pictures (review_edit.py: one per layer) back into the course's layer files.

    python review_read.py --course <key>                      # reads every picture painted since review_edit.py made it
    python review_read.py --course <key> --numbers 1=7,2=12   # the hole numbers, once read off out/review_numbers.png

A picture is read from out/review/<name>_mask.png if there is one, else from the share folder (hole_images/<key>_review/<name>.png, painted where it
is). Only painted pixels count: each picture is compared with the one review_edit.py made, and a changed pixel within TOL of a colour of its key is
that colour's paint. A picture changes only its own layer. Everything starts from out/review_base/ (the layers as the pictures show them), so reading
the same pictures again gives the same result.

  add (the layer's colour)   areas join their layer (touching areas merge; tee boxes stay apart); a cart path or road is a line along its middle;
                             a filled circle is a tree as wide as it, a big shapeless patch a grove (trees_paint.from_masks)
  deep rough                 magenta = regular (dark green), gold #C0A000 = golden fescue (golden.json, fescue.py)
  lasso (magenta loop)       a closed loop (gaps under 2 m closed) or a filled patch: trees whose trunk is inside it go; every other layer is cut back
                             to it (the pieces left under MIN_PIECE m2 go too); cart paths are then traced again (cartpaths_read.write_network), road
                             cuts go to out/roads_edit.json, which build.py applies
  X (magenta)                (white on the deep rough picture, where magenta paints deep rough) the whole object under its middle: the tee box, green, bunker, pond or fairway; the stretch of path or road under it;
                             trees: every trunk inside the X
  numbers (white)            tee box and green pictures: each group of digits belongs to the nearest box (or green) within 25 m. A machine cannot read
                             handwriting reliably, so the reader writes out/review_numbers.png (each group cut out and numbered) and
                             out/review_numbers.json; the numbers are read off the picture and given with --numbers (group=hole). They go into
                             out/tee_holes.json {hole: {tees: [[e, n]], green: [e, n]}} (holes numbered before are kept): osm.py then starts that hole's
                             line at its numbered box farthest from the green and ends it on its numbered green (chalet_holes.py also uses the file).
Then: build.py, install.py, review_edit.py (a fresh set; it will not overwrite a picture painted and not read).
"""
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from rasterio import features
from rasterio.transform import Affine
from scipy import ndimage as ndi
from shapely.geometry import LineString, MultiPoint, Point, mapping, shape
from shapely.ops import unary_union
from skimage.morphology import skeletonize

import build
import bunkers_paint
import cartpaths_read
import fairways
import fescue as fescue_paint
import osm
import paint_read
import trees_paint
from common import OUT
from review_edit import FILES, GOLD, LAYERS, MAGENTA, RDIR, REMOVE, WHITE, md5, share_dir

TOL = 40
NUM_REACH = 25.0   # m
AREAS = ('fescue', 'fairway', 'green', 'tee', 'bunker', 'pond')
MIN_PIECE = dict(fescue=fescue_paint.MIN_AREA, fairway=20.0, green=20.0, tee=4.0, bunker=3.0, pond=10.0)   # m2: a piece a lasso leaves smaller than this goes too
JOIN = 1.25   # m: magenta strokes this close are one mark (dilated this much each: 2.5 m apart; a stray dab beside a lasso is not an X of its own)
FILLED = .6   # a magenta patch filling this share of its hull (and over 4 m2) is a filled lasso, not an X


def polys(g):
    return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and not q.is_empty]


def marks(mag, fr):
    """The magenta marks of one picture: [('lasso', polygon) or ('x', hull, middle)], one per group of strokes (strokes within JOIN m of each other are one mark)."""
    res = fr['res']
    k = int(round(JOIN / res))
    lab, n = ndi.label(ndi.binary_dilation(mag, iterations=k), structure=np.ones((3, 3)))
    out = []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        r0, c0 = max(sl[0].start - 2, 0), max(sl[1].start - 2, 0)
        g = lab[r0:sl[0].stop + 2, c0:sl[1].stop + 2] == i
        stroke = g & mag[r0:sl[0].stop + 2, c0:sl[1].stop + 2]
        area = stroke.sum() * res * res
        if area < .5:
            continue
        tr = Affine(res, 0, fr['e0'] + c0 * res, 0, -res, fr['n1'] - r0 * res)
        rr, cc = np.nonzero(stroke)
        sel = np.linspace(0, len(rr) - 1, min(len(rr), 4000)).astype(int)
        pts = [(fr['e0'] + (c0 + c + .5) * res, fr['n1'] - (r0 + r + .5) * res) for r, c in zip(rr[sel], cc[sel])]
        hull = MultiPoint(pts).convex_hull.buffer(.5)
        filled = ndi.binary_fill_holes(g)
        inside = (filled & ~g).sum() * res * res
        if inside > max(4.0, .5 * area):
            region = filled                     # a loop round something
        elif area > 4 and area > FILLED * hull.area:
            region = ndi.binary_fill_holes(stroke)   # a patch painted in
        else:
            out.append(('x', hull, Point(float(np.mean([p[0] for p in pts])), float(np.mean([p[1] for p in pts])))))
            continue
        shp = [shape(s) for s, v in features.shapes(region.astype(np.uint8), mask=region, transform=tr) if v]
        poly = unary_union(shp).buffer(.3).buffer(-.3).simplify(.1)
        out.append(('lasso', poly))
    return out


def main():
    fr = json.load(open(os.path.join(OUT, 'review_edit.json')))
    W, H, res = fr['w'], fr['h'], fr['res']
    Image.MAX_IMAGE_PIXELS = None
    tr = Affine(res, 0, fr['e0'], 0, -res, fr['n1'])
    xy = lambda r, c: (fr['e0'] + (c + .5) * res, fr['n1'] - (r + .5) * res)
    bd = os.path.join(OUT, 'review_base')
    rd = lambda n: json.load(open(os.path.join(bd, n))) if os.path.exists(os.path.join(bd, n)) else None
    L = {k: [shape(g).buffer(0) for g in (rd(FILES[k]) or [])] for k in AREAS + ('path',)}
    trees = rd(FILES['tree']) or []
    roads = rd(FILES['roads_edit']) or {'cut': [], 'add': []}
    road_now = None
    rep, path_cut, road_cut, path_add, road_add, tree_add, nums = {}, [], [], None, None, None, {}
    fr.setdefault('read', {})
    os.makedirs(os.path.join(RDIR, 'painted'), exist_ok=True)

    for k, (name, col, *_) in LAYERS.items():
        mp = os.path.join(RDIR, name + '_mask.png')
        if not os.path.exists(mp):
            mp = os.path.join(share_dir(), name + '.png')
        if not os.path.exists(mp):
            continue
        h = md5(mp)
        if h == fr['hash'].get(k):
            continue   # not painted
        base = np.asarray(Image.open(os.path.join(RDIR, name + '.png')).convert('RGB'))[:, :W].astype(np.int16)
        a = np.asarray(Image.open(mp).convert('RGB')).astype(np.int16)
        assert a.shape[0] == H and a.shape[1] in (W, W + fr['key_w']), f"{mp} must be {W + fr['key_w']} x {H} px (not resized or cropped)"
        a = a[:, :W]
        changed = (a != base).any(2)
        near = lambda c: changed & (np.abs(a - np.array(c, np.int16)).max(2) <= TOL)
        add, mag = near(col), near(REMOVE.get(k, MAGENTA))   # mag: the lasso and X colour (white on the deep rough picture)
        num = near(WHITE) if k in ('tee', 'green') else None
        del base
        got = {'add m2': round(float(add.sum() * res * res))}
        ms = marks(mag, fr) if mag.any() else []
        nl, nx = sum(m[0] == 'lasso' for m in ms), sum(m[0] == 'x' for m in ms)
        if nl or nx:
            got['lassos'], got['X'] = nl, nx
        # removals first, so paint inside a lasso puts back what it should be
        for m in ms:
            if k == 'tree':
                area = m[1]
                hit = [t for t in trees if area.contains(Point(t['e'], t['n']))]
                trees = [t for t in trees if not area.contains(Point(t['e'], t['n']))]
                got['trees removed'] = got.get('trees removed', 0) + len(hit)
            elif k in AREAS:
                if m[0] == 'lasso':
                    cut = m[1]
                    L[k] = [q for p in L[k] for q in (polys(p.difference(cut)) if p.intersects(cut) else [p]) if q.area >= MIN_PIECE[k]]
                else:
                    under = [p for p in L[k] if p.contains(m[2])] or [p for p in L[k] if p.distance(m[2]) < 2]
                    if under:
                        L[k] = [p for p in L[k] if p not in under[:1]]
                        got['removed'] = got.get('removed', 0) + 1
                    else:
                        print(f'  {name}: an X at E{m[2].x:.0f} N{m[2].y:.0f} is on no {k}: ignored')
            elif k == 'path':
                path_cut.append(m[1] if m[0] == 'lasso' else m[1].buffer(1.5))
            elif k == 'road':
                if road_now is None:
                    road_now = build.side_roads(osm.load(), None) + [shape(g) for g in roads.get('add', [])]
                if m[0] == 'lasso' or any(g.distance(m[2]) < 6 for g in road_now):
                    road_cut.append(m[1] if m[0] == 'lasso' else m[1].buffer(3))
        # additions
        if add.any():
            if k == 'tree':
                tree_add = add
            elif k == 'path':
                path_add = add
            elif k == 'road':
                road_add = add
            else:
                conv = dict(fescue=lambda m: fescue_paint.from_mask(m, fr), fairway=lambda m: fairways.from_mask(m, fr), green=lambda m: fairways.from_mask(m, fr, min_area=30.0, smooth=1.5, tol=.08),
                            pond=lambda m: fairways.from_mask(m, fr, min_area=20.0, smooth=1.5, tol=.1), bunker=lambda m: bunkers_paint.from_mask(m, fr),
                            tee=lambda m: paint_read.sharp_polys(ndi.binary_closing(m, iterations=2), fr, paint_read.MIN_TEE))
                new = conv[k](add)
                L[k] = polys(unary_union(L[k] + new)) if k != 'tee' else L[k] + new
                got['added'] = f'{len(new)} areas, {round(sum(p.area for p in new))} m2'
        if k == 'fescue':   # golden fescue (gold paint): deep rough too, and the part of it golden.json keeps; magenta paint makes it regular again
            gp = near(GOLD)
            gold_new = fescue_paint.from_mask(gp, fr) if gp.any() else []
            plain_new = fescue_paint.from_mask(add, fr) if add.any() else []
            L[k] = polys(unary_union(L[k] + gold_new))
            golden = polys(unary_union([shape(g).buffer(0) for g in (rd(FILES['golden']) or [])]).difference(unary_union(plain_new)).union(unary_union(gold_new)))
            if golden or os.path.exists(os.path.join(OUT, FILES['golden'])):
                json.dump([mapping(p) for p in golden], open(os.path.join(OUT, FILES['golden']), 'w'))
            if gold_new:
                got['golden fescue'] = f'{len(gold_new)} areas, {round(sum(p.area for p in gold_new))} m2'
        if num is not None and num.any():
            nums[k] = (num, a)
        rep[name] = got
        fr['read'][k] = h
        shutil.copy(mp, os.path.join(RDIR, 'painted', name + '.png'))

    if not rep:
        print('no painted pictures (each one is still as review_edit.py made it)')
        return
    for k in AREAS:
        json.dump([mapping(p) for p in L[k]], open(os.path.join(OUT, FILES[k]), 'w'))

    # cart paths: what is left of them, plus the painted lines, traced again
    if path_cut or path_add is not None:
        cutu = unary_union(path_cut) if path_cut else None
        left = [q for p in L['path'] for q in (polys(p.difference(cutu)) if cutu is not None else [p])]
        m = features.rasterize([(p, 1) for p in left], out_shape=(H, W), transform=tr, dtype='uint8').astype(bool) if left else np.zeros((H, W), bool)
        if path_add is not None:
            m |= ndi.binary_dilation(path_add, iterations=2)
        print('cart paths:')
        cartpaths_read.write_network(skeletonize(m), fr)
    elif fr.get('path_file', True):
        json.dump([mapping(p) for p in L['path']], open(os.path.join(OUT, FILES['path']), 'w'))

    # roads: cuts and painted lines into roads_edit.json (build.py applies it)
    lines = []
    if road_add is not None:
        for pts, _, _ in cartpaths_read.trace(skeletonize(ndi.binary_closing(road_add, iterations=2)), fr)[0]:
            if len(pts) > 4:
                ln = LineString(cartpaths_read.smooth_line(np.array(pts, float)))
                if ln.length >= 8:
                    lines.append(ln)
    if road_cut or lines:
        roads = dict(cut=roads.get('cut', []) + [mapping(p) for p in road_cut], add=roads.get('add', []) + [mapping(g) for g in lines])
        rep.setdefault('roads', {})['road edits'] = f'{len(road_cut)} cut, {len(lines)} lines added'
    json.dump(roads, open(os.path.join(OUT, FILES['roads_edit']), 'w'))

    # trees painted
    if tree_add is not None:
        added = trees_paint.from_masks({0: tree_add}, fr, trees, one_round=True)
        trees += [dict(t, p=dict(d=t['d'], h=t['h'], kind=t['kind'])) for t in added]   # (build.py as_painted: drawn at the painted width)
        rep['trees']['trees added'] = len(added)
    json.dump(trees, open(os.path.join(OUT, FILES['tree']), 'w'))
    json.dump(fr, open(os.path.join(OUT, 'review_edit.json'), 'w'))
    for name, got in rep.items():
        print(f'  {name:11s}', ', '.join(f'{a}: {b}' for a, b in got.items()))

    # hole numbers: groups of white digits, each to the nearest box (tee box picture) or green (green picture)
    groups = []
    for kind, (num, a) in nums.items():
        nl, nn = ndi.label(ndi.binary_dilation(num, iterations=int(round(1.5 / res))), structure=np.ones((3, 3)))
        for i in range(1, nn + 1):
            rr, cc = np.nonzero((nl == i) & num)
            if len(rr) < 15:
                continue
            e, n = xy(rr.mean(), cc.mean())
            p = Point(e, n)
            cand = [(j, q.distance(p)) for j, q in enumerate(L[kind])]
            j, dist = min(cand, key=lambda c: c[1]) if cand else (None, 1e9)
            if dist > NUM_REACH:
                print(f'  a number at E{e:.0f} N{n:.0f} is {dist:.0f} m from every {kind}: ignored'); continue
            q = L[kind][j].centroid
            r0, c0, r1, c1 = int(rr.min()), int(cc.min()), int(rr.max()), int(cc.max())
            crop = Image.fromarray(a[max(0, r0 - 12):r1 + 13, max(0, c0 - 12):c1 + 13].astype(np.uint8))
            groups.append(dict(i=len(groups) + 1, at=[round(e, 1), round(n, 1)], kind=kind, target=[round(q.x, 1), round(q.y, 1)], crop=crop))
    if groups:
        given = {}
        if '--numbers' in sys.argv:
            given = {int(k): int(v) for k, v in (x.split('=') for x in sys.argv[sys.argv.index('--numbers') + 1].split(','))}
        for g in groups:
            g['hole'] = given.get(g['i'])
        sheet(groups)
        json.dump([{k: v for k, v in g.items() if k != 'crop'} for g in groups], open(os.path.join(OUT, 'review_numbers.json'), 'w'), indent=1)
        if all(g['hole'] for g in groups):
            tp = os.path.join(OUT, 'tee_holes.json')
            th = json.load(open(tp)) if os.path.exists(tp) else {}
            for ref in {str(g['hole']) for g in groups}:   # a hole numbered now replaces what it had
                th[ref] = {'tees': [], 'green': None}
            for g in groups:
                h = th[str(g['hole'])]
                if g['kind'] == 'tee':
                    h['tees'].append(g['target'])
                else:
                    h['green'] = g['target']
            json.dump(th, open(tp, 'w'), indent=1)
            print(f'  numbers     {len(groups)} for holes {sorted({g["hole"] for g in groups})}: out/tee_holes.json')
        else:
            print(f'  numbers     {len(groups)} to read: out/review_numbers.png, then --numbers 1=<hole>,2=<hole>,...')
    print('next: build.py, install.py, review_edit.py (Chalet Hills: chalet_holes.py first, if numbers were given)')


def sheet(groups):
    """out/review_numbers.png: each group of digits cut out of its picture, 3x, with its group number."""
    cells = [g['crop'].resize((g['crop'].width * 3, g['crop'].height * 3), Image.NEAREST) for g in groups]
    cw, ch = max(c.width for c in cells) + 20, max(c.height for c in cells) + 70
    cols = min(6, len(cells))
    out = Image.new('RGB', (cw * cols, ch * ((len(cells) + cols - 1) // cols)), (40, 40, 40))
    d = ImageDraw.Draw(out)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
    for k, (g, c) in enumerate(zip(groups, cells)):
        x, y = (k % cols) * cw, (k // cols) * ch
        out.paste(c, (x + 10, y + 60))
        d.text((x + 10, y + 12), f"#{g['i']} {g['kind']}" + (f" = {g['hole']}" if g['hole'] else ''), fill=(255, 255, 0), font=f)
    out.save(os.path.join(OUT, 'review_numbers.png'))


if __name__ == '__main__':
    main()
