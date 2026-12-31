"""One large picture of the whole course to paint deep rough, the creek, tall reeds, cart paths and the boundary on, and to remove things from
(Lacoma Blue, 2026-12-15; creek and reeds 2026-12-16, Woodbine; cart paths, boundary, remove and caddie lines 2026-12-18, Maxwelton), drawn from the
course data as the game has it (hole_images.py's renderer: aerial, fairways, greens, tees, bunkers, water, paths, trees, the out-of-bounds line), at 3 px
per metre, with each hole's tee and green labelled (TEE 7, GREEN 7), the caddie's tee shot on every hole (a dashed line from the tee, the club and carry
at its end; made by tools/test/caddy_lines.js, run by draw) and the paint key on the right.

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
        #FF80FF  strokes of any width = cart paths: thinned to their middle lines, drawn PATH_W wide, joined to the paths there are (out/cartpaths.json)
        #00FF00  a filled area = fairway added (out/fairways_added.json, joined to the fairway shown and softened 2 m by build.py)
        #80FF80  a filled area = a green's new outline: it replaces the green it is painted over (a green painted over no green is ignored)
        #FF8000  a filled area = a bunker: it replaces every bunker it is painted over (25 % of the old one, or 6 m2), else it is a new bunker
                 (smoothed 1.5 m; the whole set goes to out/bunkers_painted.json)
        #8000FF  a filled area = a tee box: replaces the tee box it is painted over, else a new box (the whole set goes to out/tees_painted.json)
        #0080FF  a filled area = a pond (flat water): replaces the pond under it, else a new one (out/water_painted.json)
        #8080FF  a filled area = a building, the roof outline (joins the buildings; out/buildings_painted.json)
        #804000  a line, 2-3 px wide = a split-rail fence: a hard out-of-bounds line along a property line (out/fence_lines.json)
        #FFC000  a dot = one large grass clump, a bigger area = clumps about 2 m apart, on deep rough (out/clumps.json)
        #FF6060  a filled area = a rock-lined drainage hazard, deep rough under it (out/drains_painted.json)
        #80FF00  a filled area = a parking lot (stalls and 8 cars are laid out), #FF0080 a rectangle = a washroom, #C080FF a dot = a porta-potty,
                 #804040 a solid rectangle = a shed, #00FF80 a dot = a signpost (its text is by the nearest hole in out/signs.txt) (these join out/site_props.json)
        #00FFFF  filled areas = THE boundary: the painted ground replaces the old boundary (paint the whole course; out/boundary.json)
        #800000  a filled area = outside the boundary: out of bounds
        #008000  a filled circle = one broadleaf tree as wide as the circle; #008080 a conifer; #000080 a shrub (touching circles are one tree
                 each; a big blob of paint = a grove). Added to out/trees_x_added.json, which build.py reads. REMOVE over an added tree takes it out; any other tree
                 (mapped, or planted by build.py) goes to out/trees_gone.json, which build.py applies last
        #FF0000  REMOVE, whole objects only (a brush is never precise where things overlap): every bunker, pond and building the paint touches goes
                 whole, and every tree whose middle is under the paint or whose crown is under it by 30 % or more
                 (but a big tree clipped by paint that covers smaller trees under it stays). Also whole: a deep-rough
                 patch or a stand of tall reeds the paint touches, when it touches no bunker, pond, building or tree. Where a blob touches one
                 of those objects it removes only those (a bunker in a fairway or in deep rough leaves the ground alone). Creek and cart paths
                 are cut where painted, only by a blob that touches no object. Fairways, greens and tee boxes are never removed. A blob that
                 touches nothing removable is reported and ignored. Building removals go to out/removed_areas.json, which build.py reads
      the areas are traced and smoothed as fescue.py does (fescue.from_mask). Without --write it only reports. `--picture NAME` reads another file in the share folder (a painted copy). Then build.py, install.py.
"""
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point, box, mapping, shape
from shapely.ops import unary_union

import hole_images as HI

HERE = os.path.dirname(os.path.abspath(__file__))
SCALE = 3.0      # px per metre
PAD = 25         # m round the out-of-bounds line
TOP = 60         # px of the title bar
KEY_W = 520      # px of the key column
from paint_key import COLOR as PK, draw_key, painted_deep   # THE paint key: the same colours on every picture and course (paint_key.py)
DEEP_C, CUT_C, CREEK_C, REED_C, ERASE_C, GOLD_C = PK['deep'], PK['cut'], PK['creek'], PK['reeds'], PK['remove'], PK['gold']
PATH_C, IN_C, OUT_C, FAIR_C, GREEN_C, BUNK_C = PK['path'], PK['inside'], PK['outside'], PK['fair'], PK['green'], PK['bunker']
ROCKS_C, FOUNT_C = PK['rocks'], PK['fountain']
TEEB_C, POND_C, BLD_C, FENCE_C, CLUMP_C, DRAIN_C = PK['tee'], PK['pond'], PK['building'], PK['fence'], PK['clump'], PK['drain']
LOT_C, WASH_C, POTTY_C, SHED_C, SIGN_C, HOLEOB_C = PK['lot'], PK['wash'], PK['potty'], PK['shed'], PK['sign'], PK['holeob']
OBJ_C = (ROCKS_C, FOUNT_C, TEEB_C, POND_C, BLD_C, FENCE_C, CLUMP_C, DRAIN_C, LOT_C, WASH_C, POTTY_C, SHED_C, SIGN_C, HOLEOB_C)
TREE_C = {0: PK['broad'], 2: PK['conifer'], 1: PK['shrub']}   # tree kind -> paint colour: broadleaf, conifer, shrub


def out_dir(key):
    return os.path.join(HERE, 'courses', key, 'out', 'course_paint')


def draw(key, share, lines=True):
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
    d.text((16, TOP // 2), f'{C.meta["name"]}  -  whole course: deep rough, creek, reeds, paths, boundary, remove', font=HI.font(30, True), fill=(255, 255, 255), anchor='lm')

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
    caddy = caddy_lines(key) if lines else []
    for c in caddy:   # the caddie's tee shot: a dashed line from the tee along the pure shot's flight and roll, the club and carry at its end
        pts = [px(*v) for v in [c['start']] + c['line']]
        L, dist = LineString(pts), 0.0
        while dist < L.length:
            a, b = L.interpolate(dist), L.interpolate(min(dist + 12, L.length))
            seg = [a.coords[0], b.coords[0]]
            d.line(seg, fill=(0, 0, 0), width=7); d.line(seg, fill=(255, 235, 120), width=3)
            dist += 20
        x, y = pts[-1]
        d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(255, 235, 120), outline=(0, 0, 0), width=2)
        d.text((x + 9, y - 14), f'{c["h"]}: {c["club"]} {c["carry"]} m', font=HI.font(15, True), fill=(255, 235, 120), anchor='lm', stroke_width=3, stroke_fill=(0, 0, 0))
    for i, h in enumerate(C.rd['holes']):   # a labelled tag at each tee box and each green
        for (e, n), txt, col in ((h['tee'], f'TEE {i + 1}', (30, 30, 30)), (h['green'], f'GREEN {i + 1}', (20, 70, 20))):
            x, y = px(e, n); f = HI.font(15, True); wd = d.textlength(txt, font=f) + 14
            d.rounded_rectangle([x - wd / 2, y - 12, x + wd / 2, y + 12], radius=7, fill=col, outline=(255, 255, 255), width=2)
            d.text((x, y), txt, font=f, fill=(255, 255, 255), anchor='mm')
    sx, sy = 20, TOP + H0 - 30   # 100 m scale bar
    d.rectangle([sx - 6, sy - 22, sx + 100 * SCALE + 6, sy + 12], fill=(0, 0, 0))
    d.rectangle([sx, sy, sx + 100 * SCALE, sy + 6], fill=(255, 255, 255))
    d.text((sx + 50 * SCALE, sy - 10), '100 m', font=HI.font(14, True), fill=(255, 255, 255), anchor='mm')
    x, y = W0 + 24, TOP + 20
    y = draw_key(d, x, y, HI.font, cols=1, wrap=50) + 12
    for ln in ('Solid colours, hard edges. Never resize or crop.', 'Save over the same file.', 'North is up. TEE 7 / GREEN 7 = hole 7.', 'Dashed yellow = the caddie\'s tee shot (club, carry).',
               f'Scale {SCALE:.1f} px per metre.', '', 'Everything else is drawn as the game has it now', '(trees as rings, bunkers, ponds, paths,',
               'the cyan out-of-bounds line).', 'Tags and the caddie lines are part of the picture:', 'painting over them is not read as paint.'):
        d.text((x, y), ln, font=HI.font(15), fill=(200, 210, 200)); y += 22
    name = f'{key}_course.png'
    img.save(os.path.join(od, 'course.png'))
    json.dump(dict(e0=e0, n1=n1, res=1 / SCALE, top=TOP, w=W0, h=H0), open(os.path.join(od, 'course.json'), 'w'))
    if share:
        sd = os.path.join(share, key); os.makedirs(sd, exist_ok=True)
        shutil.copyfile(os.path.join(od, 'course.png'), os.path.join(sd, name))
    print(name, img.size, f'{SCALE} px/m')


def caddy_lines(key):
    """The caddie's tee shot on every hole (tools/test/caddy_lines.js, run in headless Chromium), kept in out/course_paint/caddy.json; [] if it cannot run."""
    import subprocess
    root = os.path.abspath(os.path.join(HERE, '..', '..'))
    cj = os.path.join(out_dir(key), 'caddy.json')
    r = subprocess.run(['bash', os.path.join(root, 'tools', 'test', 'run.sh'), 'caddy_lines.js', cj, key], capture_output=True, text=True, cwd=root)
    if r.returncode or not os.path.exists(cj):
        print('caddie lines NOT drawn (caddy_lines.js failed):', (r.stdout + r.stderr)[-300:])
        return []
    return json.load(open(cj))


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


def read(key, share, write, pic=None, stamped=None):
    os.environ['GALENA_COURSE'] = key
    sys.argv = [sys.argv[0], '--course', key]
    import fescue
    from common import OUT, smooth_polys
    from scipy import ndimage as ndi
    od = out_dir(key)
    fr = json.load(open(os.path.join(od, 'course.json')))
    base = np.asarray(Image.open(os.path.join(od, 'course.png')).convert('RGB')).astype(int)
    im = stamped if stamped is not None else np.asarray(Image.open(os.path.join(share, key, pic or f'{key}_course.png')).convert('RGB')).astype(int)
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
    for c in (DEEP_C, GOLD_C, CUT_C, CREEK_C, REED_C, ERASE_C, PATH_C, IN_C, OUT_C, FAIR_C, GREEN_C, BUNK_C, *OBJ_C, *TREE_C.values()):
        other &= ~is_c(c)
    trace = lambda c: [p.buffer(0) for p in smooth_polys(ndi.binary_closing(is_c(c), iterations=2), grid, 1.5, .5, 3.0, .1)]
    creek, reeds, erase = trace(CREEK_C), trace(REED_C), trace(ERASE_C)
    b_in, b_out = trace(IN_C), trace(OUT_C)
    rd = HI.load_course(key)[0]
    dec = lambda name: [HI.poly_geom(p) for p in HI.dec_polys(rd['feat'].get(name, ''))]
    # REMOVE, whole objects: each blob (a painted piece) takes the discrete objects it touches; only a blob touching none cuts the ground layers
    bp, wp = os.path.join(OUT, 'bunkers_painted.json'), os.path.join(OUT, 'water_painted.json')
    wap = os.path.join(OUT, 'water_added.json')
    old_b = [shape(g) for g in json.load(open(bp))] if os.path.exists(bp) else dec('sand')
    old_w = [shape(g) for g in json.load(open(wp))] if os.path.exists(wp) else dec('water')
    bld = [HI.poly_geom(p) for p in HI.dec_polys(rd.get('buildings', ''))]
    tp, txp = os.path.join(OUT, 'trees_all.json'), os.path.join(OUT, 'trees_x_removed.json')
    # the trees the picture shows: the game's final list, planted ones (thicket, road woods) included; out/trees_gone.json, applied last by build.py, takes them out
    tfp, tgp = os.path.join(OUT, 'trees_final.json'), os.path.join(OUT, 'trees_gone.json')
    trees = json.load(open(tfp if os.path.exists(tfp) else tp)) if os.path.exists(tfp) or os.path.exists(tp) else []
    xold = json.load(open(txp)) if os.path.exists(txp) else []
    seen = {(round(t['e'], 2), round(t['n'], 2)) for t in xold}
    xap = os.path.join(OUT, 'trees_x_added.json')
    xadd = json.load(open(xap)) if os.path.exists(xap) else []
    cjp, djp, spp, fjp = (os.path.join(OUT, n) for n in ('clumps.json', 'drains_painted.json', 'site_props.json', 'fence_lines.json'))
    ld = lambda q: json.load(open(q)) if os.path.exists(q) else []
    old_cl, old_dr, old_sp, old_fe = ld(cjp), [shape(g) for g in ld(djp)], ld(spp), [shape(g) for g in ld(fjp)]
    rkp, ftp = os.path.join(OUT, 'rocks_painted.json'), os.path.join(OUT, 'fountains.json')
    old_rk, old_ft = [shape(g) for g in ld(rkp)], ld(ftp)
    grk, gft = [], []
    gb, gw, gt, gbld, ground, idle, ga, gcl, gdr, gsp, gfe = [], [], [], [], [], [], [], [], [], [], []
    for blob in [p for p in erase if p.area > 0]:
        hb = [g for g in old_b if g.intersection(blob).area > 1]
        hw = [g for g in old_w if g.intersection(blob).area > 1]
        hbl = [g for g in bld if g.intersection(blob).area > 1]
        ht = [t for t in trees if (round(t['e'], 2), round(t['n'], 2)) not in seen and (blob.contains(Point(t['e'], t['n']))
              or Point(t['e'], t['n']).buffer(max(t['d'], .5) / 2).intersection(blob).area >= .3 * np.pi * (max(t['d'], .5) / 2) ** 2)]
        ha = [t for t in xadd if blob.contains(Point(t['e'], t['n'])) or Point(t['e'], t['n']).buffer(max(t['d'], .5) / 2).intersection(blob).area >= .3 * np.pi * (max(t['d'], .5) / 2) ** 2]
        # paint over small trees that only clips the trunk of a big one standing over them means the small ones: a tree with under 30 % of its crown painted
        # stays when the same piece covers over half of another tree inside its crown
        share = lambda t: Point(t['e'], t['n']).buffer(max(t['d'], .5) / 2).intersection(blob).area / (np.pi * (max(t['d'], .5) / 2) ** 2)
        sp = [t for t in ht + ha if share(t) < .3 and any(u['d'] < .5 * t['d'] and share(u) > .5 and np.hypot(u['e'] - t['e'], u['n'] - t['n']) < t['d'] / 2 for u in ht + ha)]
        for t in {(t['e'], t['n']): t for t in sp}.values():
            print(f"  REMOVE: the {t['d']} m tree at E{t['e']:.0f} N{t['n']:.0f} stays ({share(t):.0%} of its crown painted; the paint is on smaller trees under it)")
        ht, ha = [t for t in ht if t not in sp], [t for t in ha if t not in sp]
        ga += [t for t in ha if t not in ga]
        gcl += [c for c in old_cl if blob.contains(Point(c[0], c[1])) and c not in gcl]
        gsp += [r for r in old_sp if blob.contains(Point(r[1], r[2])) and r[0] != 'car' and r not in gsp]
        gdr += [g for g in old_dr if g.intersection(blob).area > 1 and g not in gdr]
        gfe += [g for g in old_fe if g.intersects(blob) and g not in gfe]
        grk += [g for g in old_rk if g.intersection(blob).area > 1 and g not in grk]
        gft += [p for p in old_ft if blob.contains(Point(*p)) and p not in gft]
        gb += [g for g in hb if g not in gb]; gw += [g for g in hw if g not in gw]; gbld += hbl
        gt += [t for t in ht if t not in gt]
        if not (hb or hw or hbl or ht or ha or any(blob.contains(Point(c[0], c[1])) for c in old_cl) or any(blob.contains(Point(r[1], r[2])) for r in old_sp)
                or any(g.intersects(blob) for g in old_dr + old_fe + old_rk) or any(blob.contains(Point(*p)) for p in old_ft)):
            ground.append(blob)
    import hole_pairs as HP
    from build import smooth_poly
    from rasterio.transform import Affine
    tra = Affine(fr['res'], 0, fr['e0'], 0, -fr['res'], fr['n1'])
    def area_paint(col):   # an old outline of the same colour crossing the paint is unchanged there: count it where paint is on both sides
        m = is_c(col)
        if m.any():
            m = m | (ndi.binary_closing(m, iterations=3) & (np.abs(base - np.array(col)).sum(2) <= 120))
        return HP.areas(m, tra, .5, 4)
    new_fair, new_green, new_bunk = area_paint(FAIR_C), area_paint(GREEN_C), area_paint(BUNK_C)
    new_tee, new_pond, new_bld = area_paint(TEEB_C), area_paint(POND_C), area_paint(BLD_C)
    import trees_paint
    tmask = {k: is_c(c) for k, c in TREE_C.items()}
    new_t = trees_paint.from_masks(tmask, grid, [], one_round=True, min_m2=.3) if any(m.any() for m in tmask.values()) else []
    for kind, m in tmask.items():   # every painted tree blob, and what it became: a blob that gives no tree is said so
        lab, nb_ = ndi.label(ndi.binary_closing(m, iterations=1))
        for i in range(1, nb_ + 1):
            blob = lab == i
            ys, xs = np.nonzero(blob)
            e0_, e1_ = fr['e0'] + xs.min() * fr['res'], fr['e0'] + (xs.max() + 1) * fr['res']
            n1_, n0_ = fr['n1'] - ys.min() * fr['res'], fr['n1'] - (ys.max() + 1) * fr['res']
            got = [t for t in new_t if t['kind'] == kind and e0_ - .5 <= t['e'] <= e1_ + .5 and n0_ - .5 <= t['n'] <= n1_ + .5]
            if not got:
                print(f'  NOT ADDED: tree paint (kind {kind}) at E{(e0_ + e1_) / 2:.0f} N{(n0_ + n1_) / 2:.0f}, {blob.sum() * fr["res"] ** 2:.1f} m2: no tree came of it')
    print(f'trees painted: {sum(t["kind"] == 0 for t in new_t)} broadleaf, {sum(t["kind"] == 2 for t in new_t)} conifer, {sum(t["kind"] == 1 for t in new_t)} shrub')
    gone = unary_union(ground)   # the blobs that touch no bunker, pond, building or tree
    old_f = [shape(g) for g in json.load(open(os.path.join(OUT, 'fescue.json')))] if os.path.exists(os.path.join(OUT, 'fescue.json')) else []
    old_r = [shape(g) for g in json.load(open(os.path.join(OUT, 'phrag_painted.json')))] if os.path.exists(os.path.join(OUT, 'phrag_painted.json')) else []
    gf = [g for g in old_f if not gone.is_empty and g.intersection(gone).area > 0]   # whole deep-rough patches touched
    gr = [g for g in old_r if not gone.is_empty and g.intersection(gone).area > 0]
    for blob in ground:
        if not any(g.intersection(blob).area > 0 for g in old_f + old_r):
            idle.append(blob)
    print(f'REMOVE: {len(erase)} painted pieces -> {len(gb)} bunkers, {len(gw)} ponds, {len(gbld)} buildings, {len(gt)} trees ({len(ga)} added ones), {len(gcl)} clumps, {len(gdr)} drains, {len(gfe)} fences, {len(gsp)} site props,'
          f' {len(gf)} deep-rough patches, {len(gr)} reed stands whole;'
          f' {len(ground)} pieces touched no bunker, pond, building or tree' + (' (creek and cart paths are cut where painted there)' if ground else ''))
    for p in idle:
        print(f'  piece at E{p.centroid.x:.0f} N{p.centroid.y:.0f} ({p.area:.0f} m2): nothing removable under it (ground only: ignored)')
    if deep and not painted_deep(key) and not os.path.exists(os.path.join(OUT, 'fescue.json')):
        sys.exit('REFUSED: deep rough was painted, and this course has no painted deep rough: one painted area would make it the only deep rough on the course. '
                 'Nothing written. Take the magenta / #C0A000 areas off, or switch the course to painted deep rough (engine.paintedDeep).')
    print(f'deep rough painted: {len(deep)} areas, {sum(p.area for p in deep) / 1e4:.2f} ha ({len(gold)} of them golden fescue); cut out: {len(cut)} areas, {sum(p.area for p in cut):.0f} m2')
    if other.sum():
        print(f'{other.sum()} changed pixels in other colours: not read')
    fp = os.path.join(OUT, 'fescue.json')
    old = old_f
    u = unary_union([g for g in old if g not in gf] + deep)
    if cut:
        u = u.difference(unary_union(cut))
    res = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area >= 10]   # (a small patch already on file stays)
    print(f'deep rough on file: {len(old)} areas, {sum(p.area for p in old) / 1e4:.2f} ha -> {len(res)} areas, {sum(p.area for p in res) / 1e4:.2f} ha')
    cp, rp = os.path.join(OUT, 'creek_painted.json'), os.path.join(OUT, 'phrag_painted.json')
    old_c = [shape(g) for g in json.load(open(cp))] if os.path.exists(cp) else dec('creek')
    new_c = creek_join(old_c, creek, gone)
    new_r = flat(unary_union([g for g in old_r if g not in gr] + reeds), 3)
    print(f'creek painted: {len(creek)} areas, {sum(p.area for p in creek):.0f} m2; tall reeds painted: {len(reeds)} areas, {sum(p.area for p in reeds):.0f} m2; removed: {gone.area:.0f} m2')
    print(f'creek: {len(old_c)} pieces, {unary_union(old_c).area:.0f} m2 -> {len(new_c)}, {unary_union(new_c).area:.0f} m2; tall reeds on file: {len(new_r)} areas, {sum(p.area for p in new_r):.0f} m2')
    # cart paths: the strokes' middle lines, drawn PATH_W wide, joined to the paths there are; REMOVE takes paths away
    pp = os.path.join(OUT, 'cartpaths.json')
    old_p = [shape(g) for g in json.load(open(pp))] if os.path.exists(pp) else dec('path')
    pm = is_c(PATH_C)
    new_p = None
    if pm.any() or (not gone.is_empty and any(g.intersects(gone) for g in old_p)):   # (a blob over no object cuts the network where painted)
        net = unary_union(old_p + path_strokes(pm, fr, dec('green'), [p for n in ('sand', 'water') for p in dec(n)]))
        net = net.difference(gone)
        new_p = [g for g in getattr(net, 'geoms', [net]) if g.geom_type == 'Polygon' and g.area > 2]
        print(f'cart paths: {len(old_p)} pieces, {unary_union(old_p).area:.0f} m2 -> {len(new_p)}, {unary_union(new_p).area:.0f} m2')
    ra = os.path.join(OUT, 'removed_areas.json')   # building removals (whole), read by build.py
    rem = json.load(open(ra)) if os.path.exists(ra) else {}
    ob_new = []
    if is_c(HOLEOB_C).any():   # a line: out of bounds for the hole whose line it is nearest, on the side away from the hole (build.py: the hole's `obl`)
        import fence_read
        hl = [LineString([tuple(p) for p in h['line']]) for h in rd['holes']]
        for ln in fence_read.lines_from_mask(is_c(HOLEOB_C), grid):
            hi = min(range(len(hl)), key=lambda i: hl[i].distance(ln))
            ob_new.append(dict(hole=hi + 1, line=[[round(x, 2), round(y, 2)] for x, y in ln.simplify(.3).coords]))
        print('hole OB lines painted: ' + ', '.join(f'hole {o["hole"]}' for o in ob_new))
    notes = []
    bunk_out = HP.replace_in([g for g in old_b if g not in gb], new_bunk, 'bunker', notes, smooth=lambda g: smooth_poly(g, HP.BUNK_SMOOTH)) if new_bunk else None
    pond_out = HP.replace_in([g for g in old_w if g not in gw], new_pond, 'pond', notes, smooth=lambda g: smooth_poly(g, HP.WATER_SMOOTH)) if new_pond else None
    tp0 = os.path.join(OUT, 'tees_painted.json')
    old_t = [shape(g) for g in json.load(open(tp0))] if os.path.exists(tp0) else dec('tee')
    tee_out = HP.replace_in(old_t, new_tee, 'tee box', notes) if new_tee else None
    bp0 = os.path.join(OUT, 'buildings_painted.json')
    bld_out = None
    if new_bld:
        nb_ = []
        for p in new_bld:   # a near-rectangle is squared up, anything else keeps its painted outline, straightened (all_read.py's way)
            r = p.minimum_rotated_rectangle
            nb_.append(r if p.area > .85 * r.area else p.simplify(.6))
        bld_out = [shape(g) for g in ld(bp0)] + nb_
        notes.append(f'buildings painted: {len(nb_)}')
    new_cl = []
    if is_c(CLUMP_C).any():
        import all_read
        new_cl = all_read.clumps_from(is_c(CLUMP_C), grid, tra)
        notes.append(f'grass clumps painted: {len(new_cl)}')
    new_dr = HP.areas(ndi.binary_closing(is_c(DRAIN_C), iterations=2), tra, .5, 8)
    new_rk = HP.areas(ndi.binary_closing(is_c(ROCKS_C), iterations=2), tra, .5, 8)
    if new_rk:
        notes.append(f'white rock beds painted: {len(new_rk)}')
    new_ft = []
    lab_f, nf = ndi.label(ndi.binary_closing(is_c(FOUNT_C), iterations=1))
    for i in range(1, nf + 1):   # one fountain at the middle of each dot
        ys, xs = np.nonzero(lab_f == i)
        if len(ys) >= 9:
            new_ft.append([round(float(fr['e0'] + (xs.mean() + .5) * fr['res']), 1), round(float(fr['n1'] - (ys.mean() + .5) * fr['res']), 1)])
    if new_ft:
        notes.append(f'fountains painted: {len(new_ft)}')
    fence_new = []
    if is_c(FENCE_C).any():
        import fence_read
        fence_new = fence_read.lines_from_mask(is_c(FENCE_C), grid)
        notes.append(f'fence lines painted: {len(fence_new)}, {sum(g.length for g in fence_new):.0f} m')
    prop_rows = []
    pm_ = {k: is_c(c) for k, c in (('wash', WASH_C), ('potty', POTTY_C), ('sign', SIGN_C), ('lot', LOT_C), ('shed', SHED_C))}
    if any(m.any() for m in pm_.values()):
        import osm
        import paint_read
        import site_paint
        none = np.zeros_like(pm_['wash'])
        prop_rows = site_paint.rows_from({'wash': pm_['wash'], 'door': none, 'potty': pm_['potty'], 'sign': pm_['sign'], 'lot': pm_['lot']}, grid, osm.load())
        prop_rows += paint_read.sheds(ndi.binary_closing(pm_['shed'], iterations=2), dict(grid, ppm=1 / grid['res']))
        notes.append('site props painted: ' + ', '.join(f'{sum(1 for r in prop_rows if r[0] == x)} {x}' for x in sorted({r[0] for r in prop_rows})))
    if new_dr:
        notes.append(f'drainage hazards painted: {len(new_dr)}')
    gp, fap = os.path.join(OUT, 'greens_painted.json'), os.path.join(OUT, 'fairways_added.json')
    old_g = [shape(g) for g in json.load(open(gp))] if os.path.exists(gp) else dec('green')
    green_out = None
    if new_green:
        ok = [p for p in new_green if any(q.intersection(p).area >= min(6, .25 * q.area) for q in old_g)]
        for p in new_green:
            if p not in ok:
                notes.append(f'green painted at E{p.centroid.x:.0f} N{p.centroid.y:.0f} over no green: ignored')
        if ok:
            green_out = HP.replace_in(old_g, ok, 'green', notes)
    fair_out = None
    if new_fair:
        old_fa = [shape(g) for g in json.load(open(fap))] if os.path.exists(fap) else []
        u = unary_union(old_fa + new_fair)
        fair_out = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon']
        notes.append(f'fairway painted: {len(new_fair)} areas, {sum(p.area for p in new_fair):.0f} m2 (fairways_added.json: {len(old_fa)} -> {len(fair_out)} areas)')
    print('\n'.join(notes))
    # boundary: cyan paint REDEFINES it (the painted ground is the course; the old line is not kept), then the ground painted red is taken out of it;
    # with cyan unpainted, red alone cuts the old line back

    bj = os.path.join(OUT, 'boundary.json')
    bnd0 = shape(json.load(open(bj if os.path.exists(bj) else os.path.join(OUT, 'boundary_final.json'))))
    nb = None
    if b_in or b_out:
        nb = unary_union(b_in) if b_in else bnd0
        if b_out:
            nb = nb.difference(unary_union(b_out))
        nb = max(getattr(nb, 'geoms', [nb]), key=lambda q: q.area).buffer(0).simplify(.5)
        print(f'boundary: {bnd0.area / 1e4:.1f} ha -> {nb.area / 1e4:.1f} ha ({len(b_in)} areas in{" (redefined)" if b_in else ""}, {len(b_out)} out)')
    if not write:
        print('(report only: nothing written; add --write)')
        return
    bak = lambda f: shutil.copyfile(f, f.replace('.json', '_before_course_paint.json')) if os.path.exists(f) else None
    if deep or cut or gf:   # (nothing painted: its file is left as it is)
        if res or os.path.exists(fp):
            bak(fp)
            json.dump([mapping(p) for p in res], open(fp, 'w'))
        if deep or cut:
            fescue.gold_update(gold, plain)
    if creek or any(g.intersects(gone) for g in old_c):
        bak(cp)
        json.dump([mapping(p) for p in new_c], open(cp, 'w'))
    if deep or cut:   # the cuts, for build.py to make again after its last smoothing (a narrow strip would close up); deep rough painted later takes them back
        xp = os.path.join(OUT, 'fescue_cut.json')
        old_x = [shape(g) for g in json.load(open(xp))] if os.path.exists(xp) else []
        xs = flat(unary_union(flat(unary_union(old_x).difference(unary_union(deep)), 1) + cut), 1)
        json.dump([mapping(p) for p in xs], open(xp, 'w'))
    if reeds or gr or old_r:
        json.dump([mapping(p) for p in new_r], open(rp, 'w'))
    if new_p is not None:
        bak(pp)
        json.dump([mapping(g) for g in new_p], open(pp, 'w'))
    if gb or bunk_out is not None:
        bak(bp)
        json.dump([mapping(g) for g in (bunk_out if bunk_out is not None else [g for g in old_b if g not in gb])], open(bp, 'w'))
    if gw or pond_out is not None:
        out_w = pond_out if pond_out is not None else [g for g in old_w if g not in gw]
        bak(wp)
        json.dump([mapping(g) for g in out_w], open(wp, 'w'))
        if os.path.exists(wap):   # the ponds now on file already include the added ones
            os.replace(wap, wap.replace('.json', '_before_course_paint.json'))
    if tee_out is not None:
        bak(tp0)
        json.dump([mapping(g) for g in tee_out], open(tp0, 'w'))
    if bld_out is not None:
        bak(bp0)
        json.dump([mapping(g) for g in bld_out], open(bp0, 'w'))
    if new_cl or gcl:
        json.dump([c for c in old_cl if c not in gcl] + new_cl, open(cjp, 'w'))
    if new_dr or gdr:
        json.dump([mapping(g) for g in [g for g in old_dr if g not in gdr] + new_dr], open(djp, 'w'))
    if new_rk or grk:
        json.dump([mapping(g) for g in [g for g in old_rk if g not in grk] + new_rk], open(rkp, 'w'))
    if new_ft or gft:
        json.dump([p for p in old_ft if p not in gft and not any(np.hypot(p[0] - q[0], p[1] - q[1]) < 3 for q in new_ft)] + new_ft, open(ftp, 'w'))
    if fence_new or gfe:
        json.dump([mapping(g) for g in [g for g in old_fe if g not in gfe] + fence_new], open(fjp, 'w'))
    if prop_rows or gsp:
        bak(spp)
        json.dump([r for r in old_sp if r not in gsp] + prop_rows, open(spp, 'w'))
    if ob_new:
        obp = os.path.join(OUT, 'ob_lines.json')
        old_ob = ld(obp)
        for o in ob_new:   # the same line read twice is one line
            if not any(q['hole'] == o['hole'] and LineString(q['line']).hausdorff_distance(LineString(o['line'])) < 4 for q in old_ob):
                old_ob.append(o)
        json.dump(old_ob, open(obp, 'w'))
    if cut or deep:   # white = regular rough, never deep (feat.rough, read by the game on every course); deep rough painted later takes it back
        rp0 = os.path.join(OUT, 'rough_painted.json')
        old_rp = [shape(g) for g in ld(rp0)]
        keep_rp = unary_union(old_rp).difference(unary_union(deep)) if old_rp and deep else (unary_union(old_rp) if old_rp else None)
        u_rp = unary_union(([keep_rp] if keep_rp is not None else []) + cut) if (cut or keep_rp is not None) else None
        if u_rp is not None and (cut or old_rp):
            json.dump([mapping(g) for g in flat(u_rp, 1)], open(rp0, 'w'))
    if green_out is not None:
        bak(gp)
        json.dump([mapping(g) for g in green_out], open(gp, 'w'))
    if fair_out is not None:
        bak(fap)
        json.dump([mapping(g) for g in fair_out], open(fap, 'w'))
    if new_t or ga:   # trees painted in (one tree at one place: a circle painted again over one on file is not added twice) and added ones taken out
        keep = [t for t in xadd if t not in ga]
        dup = 0
        for t in new_t:
            if not any(np.hypot(t['e'] - u['e'], t['n'] - u['n']) < 1.5 for u in keep):
                keep.append(t)
            else:
                dup += 1
        print(f'trees added: {len(new_t) - dup} new, {dup} already on file (a tree within 1.5 m of one on file is not added twice); {len(keep)} added trees on file now')
        json.dump(keep, open(xap, 'w'))
    if gt:   # trees taken out: a painted one from the list it came from (and X'd), every other one at the end of the build (build.py trees_gone)
        added = {(round(t['e'], 2), round(t['n'], 2)) for t in ga}
        mine = [t for t in gt if (round(t['e'], 2), round(t['n'], 2)) in added]
        if mine:
            json.dump(xold + [dict(e=t['e'], n=t['n'], d=t['d']) for t in mine], open(txp, 'w'))
        json.dump(ld(tgp) + [dict(e=t['e'], n=t['n'], d=t['d'], kind=t['kind']) for t in gt if t not in mine], open(tgp, 'w'))
    if gbld:
        u2 = unary_union([shape(g) for g in rem.get('building', [])] + gbld)
        rem['building'] = [mapping(g) for g in getattr(u2, 'geoms', [u2])]
        json.dump(rem, open(ra, 'w'))
    if nb is not None:
        bak(bj)
        json.dump(mapping(nb), open(bj, 'w'))
    print('written to', os.path.relpath(OUT, HERE), '- now run build.py and install.py for', key)


def path_strokes(mask, fr, greens, others):
    """The cart paths painted as strokes of any width: each thinned to its middle line, smoothed, drawn PATH_W wide (cartpaths_paint.py's way), kept off greens, bunkers
    and water. Returns polygons."""
    if not mask.any():
        return []
    from skimage.morphology import skeletonize
    from scipy import ndimage as ndi
    from cartpaths_edit import PATH_W
    from cartpaths_read import smooth_line, trace
    res = fr['res']
    red = ndi.binary_closing(np.pad(mask, 9), iterations=1)[9:-9, 9:-9]
    soft = ndi.gaussian_filter(red.astype(np.float32), .5 / res) > .5
    lines, npos, _ = trace(skeletonize(soft), fr)
    deg = {}
    for _, p, q in lines:
        for n in (p, q):
            if n is not None:
                deg[n] = deg.get(n, 0) + 1
    out = []
    for pts, p, q in lines:
        P = np.array(pts, float)
        if p is not None:
            P = np.vstack([npos[p], P])
        if q is not None:
            P = np.vstack([P, npos[q]])
        if len(P) < 2:
            continue
        dead = [deg.get(n, 0) <= 1 for n in (p, q)]
        if LineString(P).length < 4.0 and any(dead) and not all(dead):
            continue
        out.append(LineString(smooth_line(P)))
    net = unary_union([g.buffer(PATH_W / 2, quad_segs=8) for g in out]).buffer(2.5, quad_segs=8).buffer(-2.5, quad_segs=8)
    net = net.difference(unary_union(greens).buffer(1.9)).difference(unary_union(others).buffer(.3))
    print(f'cart paths painted: {len(out)} lines, {sum(g.length for g in out):.0f} m')
    return [g for g in getattr(net.simplify(.05), 'geoms', [net.simplify(.05)]) if g.geom_type == 'Polygon' and g.area > 2]


def main():
    a = sys.argv[1:]
    share = '/mnt/k/- Share/hole_images'
    if '--share' in a:
        i = a.index('--share'); share = a[i + 1]; del a[i:i + 2]
    write = '--write' in a
    a = [x for x in a if x != '--write']
    pic = None
    if '--picture' in a:
        i = a.index('--picture'); pic = a[i + 1]; del a[i:i + 2]
    if len(a) != 2 or a[0] not in ('draw', 'read'):
        sys.exit(__doc__)
    if a[0] == 'draw':
        draw(a[1], share)
    else:
        read(a[1], share, write, pic)


if __name__ == '__main__':
    main()
