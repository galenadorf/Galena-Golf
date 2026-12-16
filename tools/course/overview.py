"""One picture of a whole course as the game has it now, to review: drawn from the installed game data (courses/<key>.js), over the aerial,
on all_edit.py's frame. Every layer half see-through: fairways, greens, tee boxes (as the game shapes them), bunkers, water, deep rough,
cart paths, roads, buildings and every tree (its crown and outline); the hole lines with their numbers at the tee and the green; a key on the right.

  out/overview.png, with a copy in the share folder as hole_images/<key>_review/overview.png

Run:  python overview.py --course <key>     (after install.py; an unlisted course through seg/unlisted.py is not needed: it reads the .js directly)
"""
import json
import os
import shutil

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from rasterio import features
from rasterio.transform import Affine
from shapely.geometry import LineString, Polygon

from all_edit import frame
from common import KEY, OUT, course
from hole_images import REPO, dec_lines, dec_polys, i16
from review_edit import FONT, FONT_R, SHARE, aerial

LAYERS = [   # (key in feat or own, name, colour)
    ('fescue', 'deep rough', (255, 0, 255)),
    ('road', 'roads', (255, 255, 128)),
    ('path', 'cart paths', (255, 0, 0)),
    ('water', 'water', (0, 128, 255)),
    ('creek', 'creek', (0, 0, 255)),
    ('fair', 'fairways', (0, 255, 0)),
    ('green', 'greens', (128, 255, 128)),
    ('tee', 'tee boxes', (128, 0, 255)),
    ('sand', 'bunkers', (255, 128, 0)),
    ('bldg', 'buildings', (128, 128, 255)),
]
TREE_COL = (0, 255, 255)
KEY_W = 1500
MK_COL = dict(w=(255, 255, 255), y=(255, 230, 0), b=(30, 90, 255), r=(255, 40, 40), k=(20, 20, 20), g=(255, 215, 0))   # tee marker colours


def polys(rings_list):
    out = []
    for rings in rings_list:
        if len(rings[0]) >= 3:
            p = Polygon(rings[0], [r for r in rings[1:] if len(r) >= 3]).buffer(0)
            if not p.is_empty:
                out.append(p)
    return out


def main():
    s = open(os.path.join(REPO, 'courses', KEY + '.js')).read()
    rd, _ = json.JSONDecoder().raw_decode(s[s.index('.rd = ') + 6:])
    fr = frame()
    W, H, res = fr['w'], fr['h'], fr['res']
    tr = Affine(res, 0, fr['e0'], 0, -res, fr['n1'])
    px = lambda e, n: ((e - fr['e0']) / res, (fr['n1'] - n) / res)
    img = aerial(fr).astype(np.float32)
    G = {k: polys(dec_polys(rd['feat'][k])) for k in ('fescue', 'path', 'water', 'fair', 'green', 'tee', 'sand')}
    G['bldg'] = polys(dec_polys(rd['buildings']))
    G['road'] = [LineString(ln).buffer(3.0) for r in rd['roads'] for ln in dec_lines(r) if len(ln) > 1]

    def blend(m, col, a=.5):
        img[m] = img[m] * (1 - a) + np.array(col, np.float32) * a

    ras = lambda gs: features.rasterize([(g, 1) for g in gs], out_shape=(H, W), transform=tr, dtype='uint8').astype(bool) if gs else np.zeros((H, W), bool)
    for k, _, col in LAYERS:
        blend(ras(G[k]), col)
    t = i16(rd['trees'])
    trees = [(t[i] / 10, t[i + 1] / 10, t[i + 2] / 10) for i in range(0, len(t) - 3, 4)]
    tm, te = Image.new('L', (W, H), 0), Image.new('L', (W, H), 0)
    dt, de = ImageDraw.Draw(tm), ImageDraw.Draw(te)
    for e, n, d in trees:
        x, y = px(e, n); r = d / 2 / res
        dt.ellipse([x - r, y - r, x + r, y + r], fill=255); de.ellipse([x - r, y - r, x + r, y + r], outline=255, width=2)
    blend(np.asarray(tm) > 0, TREE_COL, .35)
    blend(np.asarray(te) > 0, (0, 90, 90), .5)
    im = Image.fromarray(img.astype(np.uint8))
    d = ImageDraw.Draw(im)
    ft = ImageFont.truetype(FONT, 30)

    def tag(x, y, text, fill=(24, 24, 24), ink=(255, 255, 255)):
        w = d.textlength(text, font=ft)
        d.rounded_rectangle([x - w / 2 - 8, y - 20, x + w / 2 + 8, y + 20], 8, fill=fill)
        d.text((x, y), text, fill=ink, font=ft, anchor='mm')

    for i, h in enumerate(rd['holes']):
        line = [px(*p) for p in h['line']]
        d.line(line, fill=(255, 255, 255), width=4)
        tag(*line[0], f"{i + 1}  par {h['par']}", fill=(60, 20, 90))
        for m, (me, mn) in (h.get('mk') or {}).items():   # the tee markers: one dot per tee set, in its colour
            x, y = px(me, mn); r = 14
            d.ellipse([x - r, y - r, x + r, y + r], fill=MK_COL.get(m, (200, 200, 200)), outline=(0, 0, 0), width=3)
        tag(*line[-1], f'{i + 1}G')
    out = Image.new('RGB', (W + KEY_W, H), (34, 34, 34))
    out.paste(im, (0, 0))
    d = ImageDraw.Draw(out)
    f1, f2 = ImageFont.truetype(FONT, 50), ImageFont.truetype(FONT_R, 30)
    x0, y = W + 40, 40
    d.text((x0, y), course.NAME, fill=(255, 255, 255), font=f1); y += 80
    for text in ('The course as the game has it now (courses/%s.js), every layer half see-through over the aerial (%s m a pixel).' % (KEY, res),
                 'White lines: the hole lines; purple tags at the back tee, dark tags at the green; round dots: the tee markers (white, yellow, blue, red sets), where the game starts each tee set.'):
        line = ''
        for w in text.split():
            if line and d.textlength(line + ' ' + w, font=f2) > KEY_W - 80:
                d.text((x0, y), line, fill=(215, 215, 215), font=f2); y += 40; line = ''
            line = (line + ' ' + w).strip()
        d.text((x0, y), line, fill=(215, 215, 215), font=f2); y += 56
    for k, name, col in LAYERS + [('tree', f'trees ({len(trees):,})', TREE_COL)]:
        c = tuple(int(v * .5 + 60) for v in col)
        d.rectangle([x0, y, x0 + 80, y + 40], fill=c, outline=(120, 120, 120)); d.text((x0 + 100, y + 2), name, fill=(225, 225, 225), font=f2); y += 54
    p = os.path.join(OUT, 'overview.png')
    out.save(p)
    sd = os.path.join(SHARE, f'{KEY}_review')
    if os.path.isdir(SHARE):
        os.makedirs(sd, exist_ok=True); shutil.copy(p, os.path.join(sd, 'overview.png'))
    print('wrote', p, out.size, f'{len(trees)} trees, {len(G["bldg"])} buildings')


if __name__ == '__main__':
    main()
