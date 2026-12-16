"""One large picture of the whole course to paint deep rough on (Lacoma Blue, 2026-12-15), drawn from the course data as the game has it
(hole_images.py's renderer: aerial, fairways, greens, tees, bunkers, water, paths, trees, the out-of-bounds line), at 3 px per metre,
with each hole's number at its tee and green and the paint key on the right.

  course_paint.py draw <course> [--share "/mnt/k/- Share/hole_images"]
      writes <share>/<course>/<course>_course.png and the baseline the reader compares against, out/course_paint/course.png and
      course.json (never edit those)
  course_paint.py read <course> [--share ...] [--write]
      every pixel that differs from the baseline is paint:
        #FF00FF  a filled area = deep rough (joined to out/fescue.json)
        #FFFFFF  a filled area over deep rough = regular rough again (cut out of out/fescue.json)
      the areas are traced and smoothed as fescue.py does (fescue.from_mask). Without --write it only reports. Then build.py, install.py.
"""
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

import hole_images as HI

HERE = os.path.dirname(os.path.abspath(__file__))
SCALE = 3.0      # px per metre
PAD = 25         # m round the out-of-bounds line
TOP = 60         # px of the title bar
KEY_W = 520      # px of the key column
DEEP_C, CUT_C = (255, 0, 255), (255, 255, 255)
KEY = [('#FF00FF', 'deep rough', 'a filled area: deep rough (joined to what is on file)'),
       ('#FFFFFF', 'cut deep rough', 'a filled area over deep rough: it becomes regular rough')]


def out_dir(key):
    return os.path.join(HERE, 'courses', key, 'out', 'course_paint')


def draw(key, share):
    C = HI.Course(key)
    od = out_dir(key); os.makedirs(od, exist_ok=True)
    bp = os.path.join(HERE, 'courses', key, 'out', 'boundary_final.json')
    e0, n0, e1, n1 = shape(json.load(open(bp))).bounds
    e0, n0, e1, n1 = e0 - PAD, n0 - PAD, e1 + PAD, n1 + PAD
    tmp = os.path.join(od, '_render')
    fr, _ = C.render(0, tmp, box=(e0, n0, e1, n1), scale=SCALE, bare=True)
    full = Image.open(os.path.join(tmp, fr['file'])).convert('RGB')
    W0, H0 = fr['map_size_px']; oy = fr['map_origin_px'][1]
    m = full.crop((0, oy, W0, oy + H0))
    shutil.rmtree(tmp, ignore_errors=True)
    img = Image.new('RGB', (W0 + KEY_W, H0 + TOP), (20, 26, 22))
    img.paste(m, (0, TOP))
    d = ImageDraw.Draw(img)
    d.text((16, TOP // 2), f'{C.meta["name"]}  -  whole course: paint deep rough', font=HI.font(30, True), fill=(255, 255, 255), anchor='lm')

    def px(e, n):
        return (e - e0) * SCALE, TOP + (n1 - n) * SCALE
    for i, h in enumerate(C.rd['holes']):   # hole numbers: a dark disc at the tee (T7) and at the green (7)
        for (e, n), txt in ((h['tee'], f'T{i + 1}'), (h['green'], f'{i + 1}')):
            x, y = px(e, n); r = 17
            d.ellipse([x - r, y - r, x + r, y + r], fill=(30, 30, 30), outline=(255, 255, 255), width=2)
            d.text((x, y), txt, font=HI.font(15, True), fill=(255, 255, 255), anchor='mm')
    sx, sy = 20, TOP + H0 - 30   # 100 m scale bar
    d.rectangle([sx - 6, sy - 22, sx + 100 * SCALE + 6, sy + 12], fill=(0, 0, 0))
    d.rectangle([sx, sy, sx + 100 * SCALE, sy + 6], fill=(255, 255, 255))
    d.text((sx + 50 * SCALE, sy - 10), '100 m', font=HI.font(14, True), fill=(255, 255, 255), anchor='mm')
    x, y = W0 + 24, TOP + 20
    d.text((x, y), 'PAINT WITH EXACTLY THESE COLOURS', font=HI.font(18, True), fill=(255, 230, 120), anchor='lm'); y += 36
    for col, title, how in KEY:
        d.rectangle([x, y, x + 26, y + 26], fill=HI.hx(col), outline=(255, 255, 255))
        d.text((x + 38, y + 13), f'{col}  {title}', font=HI.font(17, True), fill=(255, 255, 255), anchor='lm'); y += 32
        for ln in HI.textwrap.wrap(how, 50):
            d.text((x + 38, y + 8), ln, font=HI.font(15), fill=(170, 200, 255), anchor='lm'); y += 21
        y += 14
    for ln in ('Solid colours, hard edges. Never resize or crop.', 'Save over the same file.', 'North is up. T7 = hole 7 tee, 7 = its green.',
               f'Scale {SCALE:.1f} px per metre.', '', 'Everything else is drawn as the game has it now', '(trees as rings, bunkers, ponds, paths,',
               'the cyan out-of-bounds line).'):
        d.text((x, y), ln, font=HI.font(15), fill=(200, 210, 200)); y += 22
    name = f'{key}_course.png'
    img.save(os.path.join(od, 'course.png'))
    json.dump(dict(e0=e0, n1=n1, res=1 / SCALE, top=TOP, w=W0, h=H0), open(os.path.join(od, 'course.json'), 'w'))
    sd = os.path.join(share, key); os.makedirs(sd, exist_ok=True)
    shutil.copyfile(os.path.join(od, 'course.png'), os.path.join(sd, name))
    print(name, img.size, f'{SCALE} px/m')


def read(key, share, write):
    os.environ['GALENA_COURSE'] = key
    sys.argv = [sys.argv[0], '--course', key]
    import fescue
    from common import OUT
    od = out_dir(key)
    fr = json.load(open(os.path.join(od, 'course.json')))
    base = np.asarray(Image.open(os.path.join(od, 'course.png')).convert('RGB')).astype(int)
    im = np.asarray(Image.open(os.path.join(share, key, f'{key}_course.png')).convert('RGB')).astype(int)
    if im.shape != base.shape:
        sys.exit(f'picture size changed ({im.shape[1]}x{im.shape[0]}, drawn {base.shape[1]}x{base.shape[0]}): never resize or crop')
    t, h, w = fr['top'], fr['h'], fr['w']
    im, base = im[t:t + h, :w], base[t:t + h, :w]
    ch = np.abs(im - base).sum(2) > 0
    grid = dict(e0=fr['e0'], n1=fr['n1'], res=fr['res'], w=w, h=h)
    deep = fescue.from_mask(ch & (np.abs(im - DEEP_C).sum(2) <= 40), grid)
    cut = fescue.from_mask(ch & (np.abs(im - CUT_C).sum(2) <= 40), grid)
    other = ch & (np.abs(im - DEEP_C).sum(2) > 40) & (np.abs(im - CUT_C).sum(2) > 40)
    print(f'deep rough painted: {len(deep)} areas, {sum(p.area for p in deep) / 1e4:.2f} ha; cut out: {len(cut)} areas, {sum(p.area for p in cut):.0f} m2')
    if other.sum():
        print(f'{other.sum()} changed pixels in other colours: not read')
    fp = os.path.join(OUT, 'fescue.json')
    old = [shape(g) for g in json.load(open(fp))] if os.path.exists(fp) else []
    u = unary_union(old + deep)
    if cut:
        u = u.difference(unary_union(cut))
    res = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area >= fescue.MIN_AREA]
    print(f'deep rough on file: {len(old)} areas, {sum(p.area for p in old) / 1e4:.2f} ha -> {len(res)} areas, {sum(p.area for p in res) / 1e4:.2f} ha')
    if not write:
        print('(report only: nothing written; add --write)')
        return
    if os.path.exists(fp):
        shutil.copyfile(fp, fp.replace('.json', '_before_course_paint.json'))
    json.dump([mapping(p) for p in res], open(fp, 'w'))
    print('written', os.path.relpath(fp, HERE), '- now run build.py and install.py for', key)


def main():
    a = sys.argv[1:]
    share = '/mnt/k/- Share/hole_images'
    if '--share' in a:
        i = a.index('--share'); share = a[i + 1]; del a[i:i + 2]
    write = '--write' in a
    a = [x for x in a if x != '--write']
    if len(a) != 2 or a[0] not in ('draw', 'read'):
        sys.exit(__doc__)
    if a[0] == 'draw':
        draw(a[1], share)
    else:
        read(a[1], share, write)


if __name__ == '__main__':
    main()
