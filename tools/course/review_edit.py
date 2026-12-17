"""The review set: one big picture of the whole course per layer (trees, fairways, greens, tee boxes, bunkers, water, cart paths, roads, deep rough), each
with that layer drawn HALF see-through (the deep rough picture also shows every other layer, each half see-through, to paint it among them) over the aerial, to correct by painting. Read back by review_read.py, which compares each painted picture with the
one made here pixel by pixel: only what was painted counts, and a picture only ever changes its own layer.

  out/review/<layer>.png      the pictures (course.PAINT_RES m a pixel, the colour key and rules in a panel on the right); copies go to the share folder,
                              hole_images/<key>_review/<layer>.png, to be painted where they are
  out/review_edit.json        the frame (all_edit.py's, plus key_w and each picture's hash, so a painted picture not read yet is never overwritten)
  out/review_base/            a copy of every layer file as the pictures show it: review_read.py always starts from these, so reading the same pictures
                              twice gives the same result

How to paint (hard edges, the exact colours; the key on each picture):
  add          the layer's colour: an area for fairway, green, tee box, bunker, water; a line for a cart path or road (only its middle counts);
               a filled circle for a tree as wide as its crown (a big shapeless patch is a grove)
  lasso        a magenta loop (closed; filled is fine too) round what to take away: on the trees picture every tree whose trunk is inside goes; on any
               other picture that layer is cut back to the loop (a piece of fairway, the end of a pond, a stretch of path)
  X            a magenta X takes the whole object under its middle (a tee box, a bunker, a pond; trees: every trunk inside the X)
  hole number  (tee box and green pictures) white digits within 25 m of a box or green: it belongs to that hole

Run:  python review_edit.py --course <key>     (after build.py: the roads are build.py's)
"""
import hashlib
import json
import os
import shutil

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import mapping, shape
from shapely.ops import substring

import build
import osm
from all_edit import frame
from common import COURSE_DIR, OUT, KEY, cache, course
from preview import E0, N1, load_rgb

MAGENTA, WHITE, GOLD = (255, 0, 255), (255, 255, 255), (192, 160, 0)
# layer: (picture's name, colour, what it is, how to add, what a lasso does, what an X does)
LAYERS = {
    'tree': ('trees', (0, 255, 255), 'trees (all broadleaf)', 'a filled circle as wide as the crown (a big shapeless patch: a grove)',
             'every tree whose trunk (the dark dot in its circle) is inside the loop goes', 'every tree whose trunk is inside the X goes'),
    'fairway': ('fairways', (0, 255, 0), 'fairways', 'paint the area (it joins the fairway it touches)',
                'the fairway inside the loop is cut away', 'the whole fairway under the X\'s middle goes'),
    'green': ('greens', (128, 255, 128), 'putting greens (the game adds the collar)', 'paint the area',
              'the green inside the loop is cut away', 'the whole green under the X\'s middle goes'),
    'tee': ('tee_boxes', (128, 0, 255), 'tee boxes', 'paint the box',
            'the box inside the loop is cut away', 'the whole tee box under the X\'s middle goes'),
    'bunker': ('bunkers', (255, 128, 0), 'bunkers', 'paint the area',
               'the sand inside the loop is cut away', 'the whole bunker under the X\'s middle goes'),
    'pond': ('water', (0, 128, 255), 'water (ponds, lakes)', 'paint the area',
             'the water inside the loop is cut away', 'the whole pond under the X\'s middle goes'),
    'path': ('cart_paths', (255, 0, 0), 'cart paths', 'a line along its middle (redrawn 2.4 m wide)',
             'the path inside the loop is cut away', 'the stretch of path under the X goes'),
    'road': ('roads', (255, 255, 128), 'roads and streets', 'a line along its middle',
             'the road inside the loop is cut away', 'the stretch of road under the X goes'),
    # the deep rough picture shows every other layer too (each half see-through), since where deep rough goes depends on all of them
    'fescue': ('deep_rough', MAGENTA, 'deep rough: regular (unpainted ground is normal rough)', 'paint the area (it joins the deep rough it touches); golden fescue: paint #C0A000 instead',
               'the deep rough inside the loop is cut away', 'the whole patch of deep rough under the X\'s middle goes'),
}
REMOVE = dict(fescue=WHITE)   # the lasso and X colour where it is not magenta (the deep rough is painted magenta)
FILES = dict(fescue='fescue.json', fairway='fairways_painted.json', green='greens_painted.json', tee='tees_painted.json', bunker='bunkers_painted.json', golden='golden.json', pond='water_painted.json',
             path='cartpaths.json', tree='trees.json', roads_edit='roads_edit.json')
ROAD_W = 6.0   # m: how wide a road is drawn
KEY_W = 1700
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FONT_R = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
SHARE = '/mnt/k/- Share/hole_images'
RDIR = os.path.join(OUT, 'review')


def share_dir():
    return os.path.join(SHARE, f'{KEY}_review')


def md5(p):
    h = hashlib.md5()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''):
            h.update(b)
    return h.hexdigest()


def layers():
    """What the course has now: each area layer's polygons, the cart paths, the trees and the roads (build.py's lines, with roads_edit.json)."""
    rd = lambda n: [shape(g) for g in json.load(open(os.path.join(OUT, n)))] if os.path.exists(os.path.join(OUT, n)) else []
    L = {k: rd(FILES[k]) for k in ('fescue', 'fairway', 'green', 'tee', 'bunker', 'pond', 'path')}
    tp = os.path.join(OUT, 'trees.json')
    L['tree'] = json.load(open(tp)) if os.path.exists(tp) else []
    F = osm.load()
    L['road'] = build.side_roads(F, None)
    if not os.path.exists(os.path.join(OUT, FILES['path'])) and getattr(course, 'OSM_CARTPATHS', False):   # no cart path file: OSM's, as build.py draws them
        L['path'] = build.osm_cartpaths(F, L['road'])[0]
    return L, F


def aerial(fr):
    """The aerial on the pictures' grid: the 0.25 m one where they are that fine (all_edit.py does the same)."""
    rgb, res = load_rgb()
    a0, b0 = E0, N1
    fine = cache('naip2023_025.tif')
    if fr['res'] < .5 and os.path.exists(fine):
        import rasterio
        with rasterio.open(fine) as src:
            rgb = src.read([1, 2, 3]).transpose(1, 2, 0).astype(np.float32); res = src.transform.a; a0, b0 = src.transform.c, src.transform.f
    lo, hi = np.percentile(rgb, 1), np.percentile(rgb, 99.5)
    c0, r0 = int(round((fr['e0'] - a0) / res)), int(round((b0 - fr['n1']) / res))
    a = np.clip((rgb - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8)
    base = np.zeros((fr['h'], fr['w'], 3), np.uint8)
    sub = a[max(r0, 0):r0 + fr['h'], max(c0, 0):c0 + fr['w']]
    base[max(-r0, 0):max(-r0, 0) + sub.shape[0], max(-c0, 0):max(-c0, 0) + sub.shape[1]] = sub
    return base


def hole_of_tee(t, holes):
    """The hole a tee box belongs to: the nearest hole whose first 150 m passes within 40 m of it (None: a spare box)."""
    best = None
    for h in holes:
        d = t.distance(substring(h['line'], 0, 150))
        if d < 40 and (best is None or d < best[0]):
            best = (d, h['ref'])
    return best[1] if best else None


def picture(k, base, L, F, fr):
    """One layer's picture: the aerial with that layer at 50 %, the hole tags, and the key panel."""
    W, H = fr['w'], fr['h']
    tr = Affine(fr['res'], 0, fr['e0'], 0, -fr['res'], fr['n1'])
    px = lambda e, n: ((e - fr['e0']) / fr['res'], (fr['n1'] - n) / fr['res'])
    name, col, what, add, lasso, xx = LAYERS[k]
    img = base.astype(np.float32)

    def blend(m, a=.5, c=None):
        img[m] = img[m] * (1 - a) + np.array(col if c is None else c, np.float32) * a

    def ras(geoms):
        geoms = [g for g in geoms if not g.is_empty]
        return features.rasterize([(g, 1) for g in geoms], out_shape=(H, W), transform=tr, dtype='uint8').astype(bool) if geoms else np.zeros((H, W), bool)

    if k == 'fescue':   # everything else under the deep rough, each half see-through: roads, paths, water, fairways, greens, tees, sand, trees
        blend(ras([g.buffer(ROAD_W / 2) for g in L['road']]), c=LAYERS['road'][1])
        for o in ('path', 'pond', 'fairway', 'green', 'tee', 'bunker'):
            blend(ras(L[o]), c=LAYERS[o][1])
        tm, te = Image.new('L', (W, H), 0), Image.new('L', (W, H), 0)
        dt, de = ImageDraw.Draw(tm), ImageDraw.Draw(te)
        for t in L['tree']:
            x, y = px(t['e'], t['n']); r = t['d'] / 2 / fr['res']
            dt.ellipse([x - r, y - r, x + r, y + r], fill=255)
            de.ellipse([x - r, y - r, x + r, y + r], outline=255, width=2)
        blend(np.asarray(tm) > 0, .5, LAYERS['tree'][1])
        blend(np.asarray(te) > 0, .5, (0, 90, 90))   # each crown's edge, so a wood still shows its trees
        blend(ras(L['fescue']))
        gp = os.path.join(OUT, FILES['golden'])
        blend(ras([shape(g) for g in json.load(open(gp))] if os.path.exists(gp) else []), c=GOLD)
    elif k == 'tree':
        tm, te, dot = Image.new('L', (W, H), 0), Image.new('L', (W, H), 0), Image.new('L', (W, H), 0)
        dt, de, dd = ImageDraw.Draw(tm), ImageDraw.Draw(te), ImageDraw.Draw(dot)
        for t in L['tree']:
            x, y = px(t['e'], t['n']); r = t['d'] / 2 / fr['res']
            dt.ellipse([x - r, y - r, x + r, y + r], fill=255)
            de.ellipse([x - r, y - r, x + r, y + r], outline=255, width=2)
            dd.ellipse([x - 3, y - 3, x + 3, y + 3], fill=255)   # the trunk: a lasso takes the trees whose dots it encloses
        blend(np.asarray(tm) > 0, .35)
        blend(np.asarray(te) > 0, .5)
        img[np.asarray(dot) > 0] = (10, 50, 50)
    elif k == 'road':
        blend(ras([g.buffer(ROAD_W / 2) for g in L['road']]))
    else:
        blend(ras(L[k]))
    im = Image.fromarray(img.astype(np.uint8))
    d = ImageDraw.Draw(im)
    ft = ImageFont.truetype(FONT, 26)

    def tag(e, n, text):
        x, y = px(e, n)
        w = d.textlength(text, font=ft)
        d.rectangle([x - w / 2 - 6, y - 17, x + w / 2 + 6, y + 17], fill=(24, 24, 24))
        d.text((x, y), text, fill=(230, 230, 230), font=ft, anchor='mm')

    if k == 'tee':   # every tee box: the hole it belongs to now, just east of it
        for t in L['tee']:
            ref = hole_of_tee(t, F['hole'])
            b = t.bounds
            tag(b[2] + 5, (b[1] + b[3]) / 2, str(ref) if ref else '-')
    for h in F['hole']:   # each green: its hole, beyond the green away from the tee (to find your way)
        (x1, y1), (x0, y0) = h['line'].coords[-1], h['line'].coords[-2]
        ln = max(1e-6, ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** .5)
        tag(x1 + (x1 - x0) / ln * 20, y1 + (y1 - y0) / ln * 20, f"{h['ref']}G")

    out = Image.new('RGB', (W + KEY_W, H), (34, 34, 34))
    out.paste(im, (0, 0))
    d = ImageDraw.Draw(out)
    f1, f2, f3 = ImageFont.truetype(FONT, 50), ImageFont.truetype(FONT_R, 28), ImageFont.truetype(FONT, 30)
    x0, y = W + 40, 40
    d.text((x0, y), course.NAME, fill=(255, 255, 255), font=f2); y += 44
    d.text((x0, y), what.split(' (')[0].upper() + ('' if k == 'fescue' else ' ONLY'), fill=col, font=f1); y += 80

    def para(text, x, fnt=f2, fill=(215, 215, 215)):
        nonlocal y
        line = ''
        for w in text.split():
            if line and d.textlength(line + ' ' + w, font=fnt) > W + KEY_W - 40 - x:
                d.text((x, y), line, fill=fill, font=fnt); y += 36; line = ''
            line = (line + ' ' + w).strip()
        d.text((x, y), line, fill=fill, font=fnt); y += 36

    para(f'{fr["res"]} m per pixel. The {what} the course has now are drawn HALF see-through. Only this layer changes from this picture: '
         'nothing else can be added or removed here.', x0, fill=(225, 225, 225))
    para('Paint with HARD edges (Pencil tool, no anti-aliasing) in the exact colours below, and save this file where it is: same name, same size, '
         'no resizing or cropping (this panel is ignored).', x0, fill=(225, 225, 225))
    y += 24
    rm = REMOVE.get(k, MAGENTA)
    keys = [(col, 'ADD', add), (rm, 'LASSO', 'draw a closed loop round what to take away (or fill it in): ' + lasso + '.'),
            (rm, 'X', xx + '.')]
    if k in ('tee', 'green'):
        keys.append((WHITE, 'NUMBER', 'the hole number in white within 25 m of the ' + ('box' if k == 'tee' else 'green') + ': it belongs to that hole.'))
    for c, head, text in keys:
        d.rectangle([x0, y, x0 + 80, y + 46], fill=c, outline=(120, 120, 120))
        d.text((x0 + 100, y + 4), '#%02X%02X%02X' % c + '   ' + head, fill=(255, 255, 255), font=f3); y += 56
        para(text, x0 + 100)
        y += 22
    notes = {'tree': 'The dark dot in each circle is its trunk: a lasso takes the trees whose dots are inside it, however their crowns overlap.',
             'tee': 'Dark tags: the hole each box belongs to now ("-": a spare box). A hole given numbered boxes starts at the one farthest from its green.',
             'green': 'A hole given a numbered green ends on it.',
             'fairway': 'To move an edge: lasso off what is too much, paint what is missing.',
             'path': 'Where a path crosses a road it stops at the road\'s edges (the game draws the crossing).',
             'fescue': 'Deep rough may run over the edge of a fairway, green, tee, bunker or pond: those still win where they are. The lasso and X '
                       'are WHITE on this picture, since magenta paints regular deep rough (and #C0A000 golden fescue).'}
    para('A loop must be closed (gaps under 2 m are closed for you) and bigger than a small X, or it is read as an X. ' + notes.get(k, ''), x0,
         fill=(195, 195, 195))
    if k == 'fescue':   # what the other colours are (shown only, not paintable here)
        y += 30
        d.text((x0, y), 'SHOWN, NOT PAINTED HERE (half see-through):', fill=(255, 255, 255), font=f3); y += 50
        for o in ('fairway', 'green', 'tee', 'bunker', 'pond', 'path', 'road', 'tree'):
            c = tuple(int(v * .5 + 60) for v in LAYERS[o][1])
            d.rectangle([x0, y, x0 + 80, y + 40], fill=c, outline=(120, 120, 120))
            d.text((x0 + 100, y + 2), LAYERS[o][2].split(' (')[0], fill=(225, 225, 225), font=f2); y += 52
    return out, name


def main():
    fr = frame()
    os.makedirs(RDIR, exist_ok=True)
    jp = os.path.join(OUT, 'review_edit.json')
    old = json.load(open(jp)) if os.path.exists(jp) else {}
    sd = share_dir()
    share_ok = os.path.isdir(SHARE)
    if share_ok:
        os.makedirs(sd, exist_ok=True)
    painted = []   # a picture in the share folder that was painted and not read yet is never overwritten
    for k, v in LAYERS.items():
        sp = os.path.join(sd, v[0] + '.png')
        if share_ok and os.path.exists(sp) and old.get('hash', {}).get(k) and md5(sp) not in (old['hash'][k], old.get('read', {}).get(k)):
            painted.append(sp)
    if painted:
        raise SystemExit('these pictures are painted and not read yet (run review_read.py first, or move them away):\n  ' + '\n  '.join(painted))
    base = aerial(fr)
    L, F = layers()
    fr['key_w'] = KEY_W
    fr['path_file'] = os.path.exists(os.path.join(OUT, FILES['path']))   # (review_read.py writes cartpaths.json only if one was there or a path was edited)
    fr['hash'] = {}
    for k in LAYERS:
        im, name = picture(k, base, L, F, fr)
        p = os.path.join(RDIR, name + '.png')
        im.save(p)
        fr['hash'][k] = md5(p)
        if share_ok:
            shutil.copy(p, os.path.join(sd, name + '.png'))
        print(' ', name + '.png', im.size)
    json.dump(fr, open(jp, 'w'))
    bd = os.path.join(OUT, 'review_base')
    os.makedirs(bd, exist_ok=True)
    for n in FILES.values():
        src = os.path.join(OUT, n)
        if os.path.exists(src):
            shutil.copy(src, os.path.join(bd, n))
        elif os.path.exists(os.path.join(bd, n)):
            os.remove(os.path.join(bd, n))
    if not fr['path_file']:   # the paths the pictures show (OSM's) are the base the reader edits
        json.dump([mapping(p) for p in L['path']], open(os.path.join(bd, FILES['path']), 'w'))
    if os.path.exists(os.path.join(COURSE_DIR, 'extra.json')):
        shutil.copy(os.path.join(COURSE_DIR, 'extra.json'), os.path.join(bd, 'extra.json'))
    print(f'{len(LAYERS)} pictures in out/review/' + (f', copied to {sd}' if share_ok else '') + f'; {len(L["tree"])} trees, {len(L["road"])} road lines')


if __name__ == '__main__':
    main()
