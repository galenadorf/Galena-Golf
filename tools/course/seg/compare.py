#!/usr/bin/env python3
"""Side-by-side hole pictures: the game's current features (left) against generated ones (right), drawn by hole_images.py.

  ~/.venvs/galena/bin/python compare.py <key> <fused.json> <out dir> [--label "what made it"]

Only fairway, green, tee, bunker and water (pond + creek) differ between the two sides; everything else is the game's.
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
import hole_images as HI  # noqa: E402
import truth as T  # noqa: E402

KEYS = ('fair', 'green', 'tee', 'sand')


def main():
    key, src, outdir = sys.argv[1:4]
    label = sys.argv[sys.argv.index('--label') + 1] if '--label' in sys.argv else 'generated'
    os.makedirs(outdir, exist_ok=True)
    gen = json.load(open(src))
    A = HI.Course(key)
    B = HI.Course(key)
    for k in KEYS:
        B.feat[k] = gen[k]
    B.feat['water'] = gen['water']; B.feat['creek'] = []
    lab_gen = np.load(src[:-5] + '.npy')
    fr = json.load(open(src[:-11] + '.json'))
    lab, inb, _ = T.game_classes(key, fr)
    rows = []
    with tempfile.TemporaryDirectory() as ta, tempfile.TemporaryDirectory() as tb:
        for hi in range(len(A.rd['holes'])):
            fa, _ = A.render(hi, ta)
            B.render(hi, tb)
            ia = Image.open(os.path.join(ta, fa['file'])); ib = Image.open(os.path.join(tb, fa['file']))
            x0, y0 = fa['map_origin_px']; w, h = fa['map_size_px']
            ma = ia.crop((x0, y0, x0 + w, y0 + h)); mb = ib.crop((x0, y0, x0 + w, y0 + h))
            # IoU in this hole's frame
            e0, n0, e1, n1 = fa['bbox_enu']
            c0 = int((e0 - fr['e0']) / fr['gsd']); c1 = int((e1 - fr['e0']) / fr['gsd'])
            r0 = int((fr['n1'] - n1) / fr['gsd']); r1 = int((fr['n1'] - n0) / fr['gsd'])
            sl = (slice(max(r0, 0), r1), slice(max(c0, 0), c1))
            sc = T.iou(lab_gen[sl], lab[sl], inb[sl])
            rows.append(dict(hole=hi + 1, **sc))
            HD, FT, GAP = 96, 70, 16
            W = w * 2 + GAP
            out = Image.new('RGB', (W, h + HD + FT), (24, 28, 26))
            out.paste(ma, (0, HD)); out.paste(mb, (w + GAP, HD))
            d = ImageDraw.Draw(out)
            d.text((14, 10), f"{A.meta['name']}  -  Hole {hi + 1}   (par {fa['par']}, {fa['yd']} yd)", font=HI.font(30, True), fill=(255, 255, 255))
            d.text((14, 56), 'Current (the game now: your painting + OSM)', font=HI.font(22, True), fill=(255, 220, 140))
            d.text((w + GAP + 14, 56), f'Generated ({label})', font=HI.font(22, True), fill=(140, 220, 255))
            sw = [('Fairway', HI.PAINT['fair']), ('Green', HI.PAINT['green']), ('Tee', HI.PAINT['tee']), ('Bunker', HI.PAINT['sand']), ('Water', HI.PAINT['water'])]
            x = 14; y = h + HD + 12
            for nm, col in sw:
                d.rectangle((x, y, x + 22, y + 22), fill=HI.hx(col)); d.text((x + 30, y + 11), nm, font=HI.font(18), fill=(230, 230, 230), anchor='lm'); x += 150
            txt = 'Match (IoU, 1 = identical):  ' + '   '.join(f"{n} {sc[k]:.2f}" if sc[k] is not None else f'{n} -'
                                                            for n, k in (('fairway', 'fairway'), ('green', 'green'), ('tee', 'tee'), ('bunker', 'bunker'), ('water', 'water')))
            d.text((14, y + 44), txt + '      unmarked ground = plain rough', font=HI.font(18), fill=(200, 210, 200), anchor='lm')
            out.save(os.path.join(outdir, f'hole_{hi + 1:02d}.png'), optimize=False, compress_level=3)
            print('hole', hi + 1, sc, flush=True)
    json.dump(rows, open(os.path.join(outdir, '_scores.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
