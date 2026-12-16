"""Everything the game has on a course, drawn over its newest aerial (.cache/naip2023_025.tif, the newest NAIP whatever its name; trees_aerial.naip2023
fetches it): a picture to check by eye that houses are houses and trees are trees. Nothing is read back from it.

  course_objects.py <course> [--share "/mnt/k/- Share/hole_images"]    writes <share>/<course>/<course>_objects.png
"""
import json
import os
import sys

import numpy as np
import rasterio
from PIL import Image, ImageDraw

import hole_images as HI

HERE = os.path.dirname(os.path.abspath(__file__))
S, TOP, KEY_W = 3.0, 70, 560      # px per metre, title bar, key column
FILL = [('fescue', 'Deep rough', (255, 0, 255), 60), ('fair', 'Fairway', (90, 255, 90), 70), ('tee', 'Tee box', (150, 90, 255), 150), ('green', 'Green', (190, 255, 120), 130),
        ('sand', 'Bunker', (255, 235, 150), 170), ('water', 'Pond', (0, 130, 255), 130), ('creek', 'Creek', (0, 60, 255), 170), ('path', 'Cart path', (255, 40, 40), 190)]
ROAD, OB = (215, 215, 215), (0, 255, 255)
HOUSE, PLAIN = (255, 140, 0), (255, 225, 0)
TREES = {0: ('Broadleaf tree', (120, 255, 90)), 1: ('Shrub', (255, 130, 220)), 2: ('Conifer', (90, 200, 255))}


def main():
    a = sys.argv[1:]; share = '/mnt/k/- Share/hole_images'
    if '--share' in a:
        i = a.index('--share'); share = a[i + 1]; del a[i:i + 2]
    if len(a) != 1:
        sys.exit(__doc__)
    key = a[0]; cd = os.path.join(HERE, 'courses', key)
    rd, *_ = HI.load_course(key); F = rd['feat']
    meta = next(c for c in HI.course_list() if c['key'] == key)
    src = rasterio.open(os.path.join(cd, '.cache', 'naip2023_025.tif')); e0, n0, e1, n1 = src.bounds
    W, H = int((e1 - e0) * S), int((n1 - n0) * S)
    im = src.read([1, 2, 3], out_shape=(3, H, W), resampling=rasterio.enums.Resampling.bilinear).transpose(1, 2, 0).astype(float)
    base = Image.fromarray(np.clip(im * 1.12, 0, 255).astype(np.uint8)).convert('RGBA')
    px = lambda q: ((q[0] - e0) * S, (n1 - q[1]) * S)
    key_rows = []

    def lay(geoms, col, alpha, width=2):
        """filled areas with a solid outline, blended over the picture"""
        m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m); rings = []
        for g in geoms:
            for p in getattr(g, 'geoms', [g]):
                if p.is_empty or p.geom_type != 'Polygon':
                    continue
                d.polygon([px(c) for c in p.exterior.coords], fill=alpha); rings.append(p.exterior)
                for r in p.interiors:
                    d.polygon([px(c) for c in r.coords], fill=0); rings.append(r)
        base.paste(Image.new('RGBA', (W, H), col + (255,)), (0, 0), m)
        d = ImageDraw.Draw(base)
        for r in rings:
            d.line([px(c) for c in r.coords], fill=col + (255,), width=width)

    for k, name, col, al in FILL:
        g = [HI.poly_geom(p) for p in HI.dec_polys(F.get(k, ''))]
        if g:
            lay(g, col, al)
            key_rows.append((col, 'box', name, f'{sum(x.area for x in g) / 1e4:.1f} ha' if k in ('fescue', 'fair', 'water') else '' if k in ('creek', 'path') else str(len(g))))
    from shapely.geometry import LineString
    roads = [LineString(q) for s in rd.get('roads') or [] for q in HI.dec_lines(s) if len(q) > 1]
    if roads:
        lay([q.buffer(3.6, cap_style=2) for q in roads], ROAD, 130); key_rows.append((ROAD, 'box', 'Road', f'{len(roads)} stretches'))
    trees = json.load(open(os.path.join(cd, 'out', 'trees_final.json'))); d = ImageDraw.Draw(base); n = {}
    for t in sorted(trees, key=lambda t: -t['d']):
        kind = t['kind'] if t['kind'] in TREES else 0; n[kind] = n.get(kind, 0) + 1
        x, y = px((t['e'], t['n'])); r = t['d'] / 2 * S; d.ellipse([x - r, y - r, x + r, y + r], outline=TREES[kind][1] + (255,), width=2 if kind else 1)
    for k, (name, col) in TREES.items():
        if n.get(k):
            key_rows.append((col, 'ring', name, f'{n[k]:,}'))
    hs = (meta.get('scene') or {}).get('houses'); B = [HI.poly_geom(p) for p in HI.dec_polys(rd['buildings'])]; house, plain = [], []
    for b in B:
        c = list(b.exterior.coords)[:-1]; m = (sum(q[0] for q in c) / len(c), sum(q[1] for q in c) / len(c))
        isH = hs and b.minimum_rotated_rectangle.area >= hs.get('minArea', 100) and not any(np.hypot(k[0] - m[0], k[1] - m[1]) < 10 for k in hs.get('keep', []))
        (house if isH else plain).append(b)
    for g, col, name in ((house, HOUSE, 'House'), (plain, PLAIN, 'Resort, shed or garage')):
        if g:
            lay(g, col, 150, 3); key_rows.append((col, 'box', name, str(len(g))))
    d = ImageDraw.Draw(base)
    for p in HI.dec_polys(rd['boundary']):
        for r in p:
            r = list(HI.poly_geom([r]).exterior.coords); d.line([px(c) for c in r], fill=OB + (255,), width=4)
    key_rows.append((OB, 'line', 'Out-of-bounds line', ''))
    for i, h in enumerate(rd['holes']):
        d.line([px(q) for q in [h['tee']] + [q for q in h['line'][1:]]], fill=(255, 255, 255, 255), width=2)
        for (e, n_), txt in ((h['tee'], f'T{i + 1}'), (h['green'], f'{i + 1}')):
            x, y = px((e, n_)); r = 18
            d.ellipse([x - r, y - r, x + r, y + r], fill=(30, 30, 30, 255), outline=(255, 255, 255, 255), width=2)
            d.text((x, y), txt, font=HI.font(16, True), fill=(255, 255, 255, 255), anchor='mm')
    key_rows.append(((255, 255, 255), 'line', 'Hole line (T7 = tee, 7 = green)', ''))
    out = Image.new('RGB', (W + KEY_W, H + TOP), (20, 26, 22)); out.paste(base.convert('RGB'), (0, TOP)); d = ImageDraw.Draw(out)
    d.text((20, TOP // 2), f'{meta["name"]}  -  everything the game has, on the newest aerial', font=HI.font(34, True), fill=(255, 255, 255), anchor='lm')
    x, y = W + 28, TOP + 40
    for col, how, name, num in key_rows:
        if how == 'box':
            d.rectangle([x, y, x + 34, y + 26], fill=col)
        elif how == 'ring':
            d.ellipse([x + 3, y - 1, x + 31, y + 27], outline=col, width=4)
        else:
            d.line([(x, y + 13), (x + 34, y + 13)], fill=col, width=5)
        d.text((x + 50, y + 13), name, font=HI.font(20, True), fill=(255, 255, 255), anchor='lm')
        d.text((W + KEY_W - 24, y + 13), num, font=HI.font(20), fill=(190, 215, 255), anchor='rm'); y += 44
    d.text((x, y + 16), f'North is up, {S:.0f} px per metre. White bar = 100 m.', font=HI.font(18), fill=(200, 210, 200)); d.rectangle([x, y + 52, x + 100 * S, y + 60], fill=(255, 255, 255))
    os.makedirs(os.path.join(share, key), exist_ok=True); fn = os.path.join(share, key, f'{key}_objects.png'); out.save(fn)
    print(fn, out.size, [(r[2], r[3]) for r in key_rows])


if __name__ == '__main__':
    main()
