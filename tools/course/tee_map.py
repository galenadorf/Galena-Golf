"""A whole-course picture to check the tees on: the aerial, every tee box and green with its hole number, the four tee sets as colour dots and
each hole's line from the played tee to the green. A box no tee set stands in is drawn grey ("unused").

  tee_map.py --course <key>      writes <share>/<key>/<key>_tees.png (needs the aerial of cartpaths_paint.py draw)
"""
import json
import os

from PIL import Image, ImageDraw
from shapely.geometry import Point

import hole_images as HI
from common import KEY, OUT, course

SHARE = '/mnt/k/- Share/hole_images'


def main():
    od = os.path.join(OUT, 'cartpaths_paint'); fr = json.load(open(os.path.join(od, 'frame.json')))
    im = Image.open(os.path.join(od, 'aerial.png')).convert('RGB')
    d = ImageDraw.Draw(im, 'RGBA')
    px = lambda q: ((q[0] - fr['e0']) / fr['res'], (fr['n1'] - q[1]) / fr['res'])
    rd = HI.load_course(KEY)[0]
    polys = lambda k: [HI.poly_geom(p) for p in HI.dec_polys(rd['feat'].get(k, ''))]
    tees, greens = polys('tee'), polys('green')
    big, mid, small = HI.font(34, True), HI.font(24, True), HI.font(15, True)
    owner, green_of = {}, {}
    for i, h in enumerate(rd['holes']):
        for m in h['mk'].values():
            q = Point(m); k = min(range(len(tees)), key=lambda j: tees[j].distance(q))
            owner.setdefault(k, set()).add(i + 1)
        q = Point(h['green']); green_of.setdefault(min(range(len(greens)), key=lambda j: greens[j].distance(q)), set()).add(i + 1)
    for k, g in enumerate(greens):
        c = (90, 255, 120) if k in green_of else (190, 190, 190)
        d.polygon([px(q) for q in g.exterior.coords], fill=(*c, 70)); d.line([px(q) for q in g.exterior.coords], fill=c, width=4)
    for k, t in enumerate(tees):
        c = (255, 255, 0) if k in owner else (170, 170, 170)
        d.polygon([px(q) for q in t.exterior.coords], fill=(*c, 45)); d.line([px(q) for q in t.exterior.coords], fill=c, width=3)
    for h in rd['holes']:
        P = [px(q) for q in h['line']]
        d.line(P, fill=(0, 0, 0, 150), width=7, joint='curve'); d.line(P, fill=(255, 255, 255), width=3, joint='curve')
    for i, h in enumerate(rd['holes']):
        for n, m in enumerate('rbyw'):
            # sets on (nearly) the same spot: each one under another is drawn wider, so it shows as a ring
            on = [o for o in 'rbyw'[n + 1:] if Point(h['mk'][o]).distance(Point(h['mk'][m])) < 2]
            if on:
                print(f'hole {i + 1}: {course.MARKERS[m][0]} stands with', ', '.join(course.MARKERS[o][0] for o in on))
            x, y = px(h['mk'][m]); c = course.MARKERS[m][1]; r = 9 + 6 * len(on)
            d.ellipse([x - r, y - r, x + r, y + r], fill=(c >> 16, c >> 8 & 255, c & 255), outline=(0, 0, 0), width=2)
    txt = lambda p, s, f, c: d.text(p, s, font=f, fill=c, anchor='mm', stroke_width=4, stroke_fill=(0, 0, 0))
    for k, t in enumerate(tees):   # the number beside the box, clear of the dots
        x0, y0, x1, y1 = t.bounds; cx, top = px(((x0 + x1) / 2, y1))
        if k in owner:
            txt((cx, top - 20), ' / '.join(map(str, sorted(owner[k]))), big, (255, 255, 0))
        else:
            txt((cx, px((x0, y0))[1] + 12), 'unused', small, (215, 215, 215))
    for k, g in enumerate(greens):
        if k in green_of:
            txt(px((g.centroid.x, g.centroid.y)), ' / '.join(map(str, sorted(green_of[k]))), HI.font(44, True), (255, 255, 255))
    rows = [((255, 255, 0), 'tee box, with its hole number'), ((170, 170, 170), 'tee box no tee set uses'), ((90, 255, 120), 'green, with its hole number'),
            ((255, 255, 255), 'target line, played tee to green')]
    rows += [((course.MARKERS[m][1] >> 16, course.MARKERS[m][1] >> 8 & 255, course.MARKERS[m][1] & 255),
              f'{course.MARKERS[m][0]} tees' + (' (played)' if m == 'w' else '')) for m in 'wybr']
    rows.append(((230, 230, 230), 'rings: sets on the same spot'))
    x, y = im.width - 520, im.height - 60 - 40 * len(rows)
    d.rectangle([x - 20, y - 24, im.width - 20, im.height - 40], fill=(15, 22, 18, 225))
    for n, (c, s) in enumerate(rows):
        yy = y + 40 * n + 8
        if n >= 4:
            d.ellipse([x + 8, yy - 9, x + 26, yy + 9], fill=c, outline=(0, 0, 0))
        else:
            d.line([x, yy, x + 34, yy], fill=c, width=7)
        d.text((x + 50, yy), s, font=mid, fill=(255, 255, 255), anchor='lm')
    dst = os.path.join(SHARE, KEY, f'{KEY}_tees.png'); im.save(dst)
    print(dst, im.size, f'{len(owner)} tee boxes used, {len(tees) - len(owner)} unused; holes sharing a box:', [sorted(v) for v in owner.values() if len(v) > 1])


if __name__ == '__main__':
    main()
