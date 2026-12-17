"""One large picture of the whole course to paint deep rough, the creek and tall reeds on (Lacoma Blue, 2026-12-15; creek and reeds 2026-12-16, Woodbine), drawn from the course data as the game has it
(hole_images.py's renderer: aerial, fairways, greens, tees, bunkers, water, paths, trees, the out-of-bounds line), at 3 px per metre,
with each hole's number at its tee and green and the paint key on the right.

  course_paint.py draw <course> [--share "/mnt/k/- Share/hole_images"]
      writes <share>/<course>/<course>_course.png and the baseline the reader compares against, out/course_paint/course.png and
      course.json (never edit those)
  course_paint.py read <course> [--share ...] [--write]
      every pixel that differs from the baseline is paint:
        #FF00FF  a filled area = deep rough: regular, dark green (joined to out/fescue.json)
        #C0A000  a filled area = deep rough: golden fescue (joined to out/fescue.json and out/golden.json; fescue.py). On Woodbine both colours are fescue
        #FFFFFF  a filled area over deep rough = regular rough again (cut out of out/fescue.json)
        #0000FF  a filled area = creek water, as wide as painted (out/creek_painted.json, which then replaces creek.py's centre line; the mapped
                 creek stays where nothing was painted or erased)
        #FFFF00  a filled area = a dense stand of tall reeds (out/phrag_painted.json, data `phrag`; deep rough under it)
        #FF0000  a filled area = no creek and no tall reeds there
      the areas are traced and smoothed as fescue.py does (fescue.from_mask). Without --write it only reports. Then build.py, install.py.
"""
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, box, mapping, shape
from shapely.ops import unary_union

import hole_images as HI

HERE = os.path.dirname(os.path.abspath(__file__))
SCALE = 3.0      # px per metre
PAD = 25         # m round the out-of-bounds line
TOP = 60         # px of the title bar
KEY_W = 520      # px of the key column
DEEP_C, CUT_C, CREEK_C, REED_C, ERASE_C = (255, 0, 255), (255, 255, 255), (0, 0, 255), (255, 255, 0), (255, 0, 0)
GOLD_C = (192, 160, 0)
KEY = [('#FF00FF', 'deep rough: regular', 'a filled area: dark green deep rough (at Woodbine all deep rough is fescue)'),
       ('#C0A000', 'deep rough: fescue', 'a filled area: golden fescue; over regular deep rough it turns that into fescue, and the other way round'),
       ('#FFFFFF', 'cut deep rough', 'a filled area over deep rough: it becomes regular rough'),
       ('#0000FF', 'creek', 'a filled area: creek water, exactly as wide as you paint it (joined to the creek shown)'),
       ('#FFFF00', 'tall reeds', 'a filled area on the banks: a dense wall of 6 ft native Phragmites. The ground under it becomes deep rough by itself'),
       ('#FF0000', 'erase', 'a filled area over the creek or over tall reeds: takes them away there')]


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
    d.text((16, TOP // 2), f'{C.meta["name"]}  -  whole course: paint deep rough, creek and tall reeds', font=HI.font(30, True), fill=(255, 255, 255), anchor='lm')

    def px(e, n):
        return (e - e0) * SCALE, TOP + (n1 - n) * SCALE
    rp = os.path.join(HERE, 'courses', key, 'out', 'phrag_painted.json')
    for g in json.load(open(rp)) if os.path.exists(rp) else []:   # the tall reeds on file: hatched olive with an outline
        p = shape(g); x0, y0, x1, y1 = p.bounds; c = (150, 150, 20)
        for k in range(int((x0 + y0) / 2) - 1, int((x1 + y1) / 2) + 2):
            q = p.intersection(LineString([(x0 - 1, 2 * k - x0 + 1), (x1 + 1, 2 * k - x1 - 1)]))
            for s in getattr(q, 'geoms', [q]):
                if s.geom_type == 'LineString' and not s.is_empty:
                    d.line([px(*v) for v in s.coords], fill=c, width=2)
        d.line([px(*v) for v in p.exterior.coords], fill=c, width=3)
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


def flat(g, least):
    return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area >= least]


def creek_join(old, new, gone):
    """The creek's pieces with the painted water joined and the erased taken out. A piece no paint touches stays as it is; the rest is cut afresh into 14 m
    cells (creek_paint.py's: each cell gets its water level from its own banks, so the creek steps down)."""
    if not new and gone.is_empty:
        return old
    nu = unary_union(new)
    keep = [p for p in old if not p.intersects(nu) and not p.intersects(gone)]
    u = unary_union([p for p in old if p.intersects(nu) or p.intersects(gone)] + new).difference(gone)
    out, C = [], 14.0
    for p in flat(u, 6):
        x0, y0, x1, y1 = p.bounds
        for gx in np.arange(np.floor(x0 / C) * C, x1, C):
            for gy in np.arange(np.floor(y0 / C) * C, y1, C):
                out += flat(p.intersection(box(gx - .3, gy - .3, gx + C + .3, gy + C + .3)), 2)
    return keep + out


def read(key, share, write):
    os.environ['GALENA_COURSE'] = key
    sys.argv = [sys.argv[0], '--course', key]
    import fescue
    from common import OUT, smooth_polys
    from scipy import ndimage as ndi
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
    gold = fescue.from_mask(ch & (np.abs(im - GOLD_C).sum(2) <= 40), grid)
    plain, deep = deep, deep + gold   # (deep: all of it, as fescue.json holds it)
    cut = [p.buffer(0) for p in smooth_polys(ndi.binary_closing(ch & (np.abs(im - CUT_C).sum(2) <= 40), iterations=2), grid, 1.5, .5, 3.0, .1)]   # (narrow strips count)
    is_c = lambda c: ch & (np.abs(im - c).sum(2) <= 40)
    other = ch.copy()
    for c in (DEEP_C, GOLD_C, CUT_C, CREEK_C, REED_C, ERASE_C):
        other &= ~is_c(c)
    trace = lambda c: [p.buffer(0) for p in smooth_polys(ndi.binary_closing(is_c(c), iterations=2), grid, 1.5, .5, 3.0, .1)]
    creek, reeds, erase = trace(CREEK_C), trace(REED_C), trace(ERASE_C)
    print(f'deep rough painted: {len(deep)} areas, {sum(p.area for p in deep) / 1e4:.2f} ha ({len(gold)} of them golden fescue); cut out: {len(cut)} areas, {sum(p.area for p in cut):.0f} m2')
    if other.sum():
        print(f'{other.sum()} changed pixels in other colours: not read')
    fp = os.path.join(OUT, 'fescue.json')
    old = [shape(g) for g in json.load(open(fp))] if os.path.exists(fp) else []
    u = unary_union(old + deep)
    if cut:
        u = u.difference(unary_union(cut))
    res = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area >= 10]   # (a small patch already on file stays)
    print(f'deep rough on file: {len(old)} areas, {sum(p.area for p in old) / 1e4:.2f} ha -> {len(res)} areas, {sum(p.area for p in res) / 1e4:.2f} ha')
    cp, rp = os.path.join(OUT, 'creek_painted.json'), os.path.join(OUT, 'phrag_painted.json')
    gone = unary_union(erase)
    old_c = [shape(g) for g in json.load(open(cp))] if os.path.exists(cp) else [HI.poly_geom(p) for p in HI.dec_polys(HI.load_course(key)[0]['feat'].get('creek', ''))]
    new_c = creek_join(old_c, creek, gone)
    old_r = [shape(g) for g in json.load(open(rp))] if os.path.exists(rp) else []
    new_r = flat(unary_union(old_r + reeds).difference(gone), 3)
    print(f'creek painted: {len(creek)} areas, {sum(p.area for p in creek):.0f} m2; tall reeds painted: {len(reeds)} areas, {sum(p.area for p in reeds):.0f} m2; erased: {gone.area:.0f} m2')
    print(f'creek: {len(old_c)} pieces, {unary_union(old_c).area:.0f} m2 -> {len(new_c)}, {unary_union(new_c).area:.0f} m2; tall reeds on file: {len(new_r)} areas, {sum(p.area for p in new_r):.0f} m2')
    if not write:
        print('(report only: nothing written; add --write)')
        return
    if deep or cut:   # (no deep rough painted: its file is left as it is)
        if os.path.exists(fp):
            shutil.copyfile(fp, fp.replace('.json', '_before_course_paint.json'))
        json.dump([mapping(p) for p in res], open(fp, 'w'))
        fescue.gold_update(gold, plain)
    if creek or any(g.intersects(gone) for g in old_c):
        if os.path.exists(cp):
            shutil.copyfile(cp, cp.replace('.json', '_before_course_paint.json'))
        json.dump([mapping(p) for p in new_c], open(cp, 'w'))
    if deep or cut:   # the cuts, for build.py to make again after its last smoothing (a narrow strip would close up); deep rough painted later takes them back
        xp = os.path.join(OUT, 'fescue_cut.json')
        old_x = [shape(g) for g in json.load(open(xp))] if os.path.exists(xp) else []
        xs = flat(unary_union(flat(unary_union(old_x).difference(unary_union(deep)), 1) + cut), 1)
        json.dump([mapping(p) for p in xs], open(xp, 'w'))
    if reeds or old_r:
        json.dump([mapping(p) for p in new_r], open(rp, 'w'))
    print('written to', os.path.relpath(OUT, HERE), '- now run build.py and install.py for', key)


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
