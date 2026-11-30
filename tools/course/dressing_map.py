#!/usr/bin/env python3
"""A whole-course plan of a course with tournament dressing (Augusta): tees, fairways, bunkers, greens, grandstands, TV camera towers and
scoreboards, nothing else, each structure at its true size with a dimension line. Drawn from the installed game data (courses/<key>.js and
courses.json scene), with the sizes index.html builds them at (buildDressingANGC, buildLeaderBoard): change them there, change them here.

  ~/.venvs/galena/bin/python dressing_map.py augusta [--out "/mnt/k/- Share/hole_images/augusta/course_map.png"]
"""
import math
import sys
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw

from hole_images import dec_polys, font, load_course

S = 8.0            # pixels per metre
K = S / 4          # line widths and map offsets
U = 2.8            # lettering, and the title and key laid out round it
FT = 3.28084
# index.html's sizes, metres
TOWER_LEGS, TOWER_DECK, TOWER_ROOF = 3.2, 4.0, 4.6
STAND_ROW, STAND_ROWS = .85, 8
BOARD_BEAM, BOARD_FIELD, BOARD_MAIN, BOARD_SMALL_K = 16.3, 17.6, 10.4, .62

BG, FAIR, GREEN, TEE, SAND = (246, 244, 236), (150, 196, 120), (92, 168, 96), (128, 92, 190), (236, 205, 130)
STAND, TOWER, BOARD, INK = (214, 92, 48), (30, 80, 150), (190, 30, 40), (30, 34, 30)


def unit(e, n):
    d = math.hypot(e, n) or 1
    return e / d, n / d


def size(m):
    return f'{m * FT:.0f} ft'


def rgb(c):
    return 'none' if c is None else '#%02x%02x%02x' % tuple(c[:3])


class Both:
    """Draws on the picture and records the same shapes as SVG (the vector copy: sharp at any zoom)."""

    def __init__(self, img):
        self.d, self.svg = ImageDraw.Draw(img), []

    def textlength(self, s, font):
        return self.d.textlength(s, font=font)

    def _path(self, pts, fill, outline, width, closed):
        self.svg.append('<%s points="%s" fill="%s" stroke="%s" stroke-width="%.1f"/>' % (
            'polygon' if closed else 'polyline', ' '.join('%.1f,%.1f' % tuple(p) for p in pts), rgb(fill), rgb(outline), width))

    def line(self, pts, fill, width=1):
        self.d.line(pts, fill=fill, width=int(width))
        self._path(pts, None, fill, width, False)

    def polygon(self, pts, fill=None, outline=None):
        self.d.polygon(pts, fill=fill, outline=outline)
        self._path(pts, fill, outline, 1, True)

    def rectangle(self, box, fill=None, outline=None, width=1):
        self.d.rectangle(box, fill=fill, outline=outline, width=int(width))
        x0, y0, x1, y1 = box
        self._path([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], fill, outline, width, True)

    def ellipse(self, box, fill=None, outline=None, width=1):
        self.d.ellipse(box, fill=fill, outline=outline, width=int(width))
        x0, y0, x1, y1 = box
        self.svg.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" stroke="%s" stroke-width="%.1f"/>' % (
            (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, rgb(fill), rgb(outline), width))

    def text(self, xy, s, font, fill, anchor, stroke_width=0, stroke_fill=None):
        sw = int(stroke_width)
        self.d.text(xy, s, font=font, fill=fill, anchor=anchor, stroke_width=sw, stroke_fill=stroke_fill)
        halo = ' stroke="%s" stroke-width="%d" paint-order="stroke"' % (rgb(stroke_fill), 2 * sw) if sw else ''
        weight = 'bold' if 'Bold' in font.getname()[1] else 'normal'
        self.svg.append('<text x="%.1f" y="%.1f" font-size="%.1f" font-weight="%s" text-anchor="%s" dominant-baseline="central" textLength="%.1f" '
                        'lengthAdjust="spacingAndGlyphs" fill="%s"%s>%s</text>' % (
                            xy[0], xy[1], font.size, weight, 'middle' if anchor[0] == 'm' else 'start', self.d.textlength(s, font=font), rgb(fill), halo,
                            escape(s)))


def main():
    a = sys.argv[1:]
    out = None
    if '--out' in a:
        i = a.index('--out'); out = a[i + 1]; del a[i:i + 2]
    key = a[0] if a else 'augusta'
    out = out or f'/mnt/k/- Share/hole_images/{key}/course_map.png'
    rd, meta = load_course(key)
    scene = meta['scene']
    D = scene.get('dressing', {})
    holes = rd['holes']
    feat = {k: dec_polys(rd['feat'][k]) for k in ('fair', 'green', 'tee', 'sand')}

    stands = []   # (corners, front-left, front-right, away, label)
    for st in D.get('stands', []):
        L = holes[st['hole'] - 1]['line']
        end, prev = (L[0], L[1]) if st['at'] == 'tee' else (L[-1], L[-2])
        ue, un = unit(end[0] - prev[0], end[1] - prev[1])
        de, dn = ue, un
        # (the game's 'left' and 'right', buildDressingANGC, in east/north)
        if st['side'] == 'left':
            de, dn = un, -ue
        elif st['side'] == 'right':
            de, dn = -un, ue
        if st['at'] == 'tee' and st['side'] != 'behind':
            de, dn = -de, -dn
        w, depth = st.get('w', 28), st.get('rows', STAND_ROWS) * STAND_ROW
        ce, cn = end[0] + de * st['off'], end[1] + dn * st['off']
        se, sn = -dn, de   # along the front

        def p(u, v, ce=ce, cn=cn, de=de, dn=dn, se=se, sn=sn):
            return ce + se * u + de * v, cn + sn * u + dn * v
        corners = [p(-w / 2, -.4), p(w / 2, -.4), p(w / 2, depth), p(-w / 2, depth)]
        stands.append(dict(c=corners, w=w, depth=depth, d=(de, dn), mid=p(0, depth / 2), p=p, hole=st['hole']))

    boards = []   # (at, face bearing, scale, estimated, name)
    LB = scene.get('leaderboard')
    if LB:
        boards.append(dict(at=LB['at'], face=[LB['face']], k=1.0, est=False, field=bool(LB.get('field'))))
    for b in D.get('boards', []):
        boards.append(dict(at=b['at'], face=b['face'], k=b.get('k', BOARD_SMALL_K), est=bool(b.get('est'))))
    towers = D.get('towers', [])

    pts = [q for polys in feat.values() for rings in polys for q in rings[0]]
    pts += towers + [b['at'] for b in boards] + [q for s in stands for q in s['c']]
    pad = 55
    e0, e1 = min(q[0] for q in pts) - pad, max(q[0] for q in pts) + pad
    n0, n1 = min(q[1] for q in pts) - pad, max(q[1] for q in pts) + pad
    W, H = int((e1 - e0) * S), int((n1 - n0) * S)
    TOP, BOT = int(130 * U), int(330 * U)
    img = Image.new('RGB', (W, H + TOP + BOT), BG)
    d = Both(img)

    def px(e, n):
        return (e - e0) * S, TOP + (n1 - n) * S

    for g in range(int(math.ceil(e0 / 100)) * 100, int(e1), 100):
        d.line([px(g, n0), px(g, n1)], fill=(226, 224, 214), width=2 * K)
    for g in range(int(math.ceil(n0 / 100)) * 100, int(n1), 100):
        d.line([px(e0, g), px(e1, g)], fill=(226, 224, 214), width=2 * K)

    for cat, col in (('fair', FAIR), ('green', GREEN), ('tee', TEE), ('sand', SAND)):
        for rings in feat[cat]:
            d.polygon([px(*q) for q in rings[0]], fill=col, outline=tuple(int(c * .6) for c in col))
            for r in rings[1:]:
                d.polygon([px(*q) for q in r], fill=BG, outline=tuple(int(c * .6) for c in col))

    taken = []   # boxes (pixels) a label keeps clear of: the structures first, then every label placed

    def keep(ring):
        q = [px(*p_) for p_ in ring]
        taken.append((min(p_[0] for p_ in q), min(p_[1] for p_ in q), max(p_[0] for p_ in q), max(p_[1] for p_ in q)))

    def text(xy, s, sz=22, fill=INK):
        sz = int(sz * U)
        w, h = d.textlength(s, font=font(sz, True)) + 12, sz + 12
        for r, a_ in [(0, 0)] + [(r, a_) for r in range(28, 800, 20) for a_ in (-90, 90, 0, 180, -45, -135, 45, 135)]:
            x, y = xy[0] + r * math.cos(math.radians(a_)) * 1.6, xy[1] + r * math.sin(math.radians(a_))
            box = (x - w / 2, y - h / 2, x + w / 2, y + h / 2)
            if not any(box[0] < t[2] and t[0] < box[2] and box[1] < t[3] and t[1] < box[3] for t in taken):
                break
        taken.append(box)
        d.text((x, y), s, font=font(sz, True), fill=fill, anchor='mm', stroke_width=9, stroke_fill=BG)

    labels = []   # (position, text, size, colour): written after every structure is drawn

    def dim(a_, b_, off, label, col):
        """a dimension line off m to the side of a -> b (local metres), with end ticks and extension lines."""
        ue, un = unit(b_[0] - a_[0], b_[1] - a_[1])
        ne, nn = -un, ue
        A, B = (a_[0] + ne * off, a_[1] + nn * off), (b_[0] + ne * off, b_[1] + nn * off)
        for s_, t_ in ((a_, A), (b_, B)):
            d.line([px(*s_), px(t_[0] + ne * math.copysign(1, off), t_[1] + nn * math.copysign(1, off))], fill=col, width=K)
        d.line([px(*A), px(*B)], fill=col, width=2 * K)
        for q in (A, B):
            d.line([px(q[0] - ne * 1.6, q[1] - nn * 1.6), px(q[0] + ne * 1.6, q[1] + nn * 1.6)], fill=col, width=3 * K)
        m = ((A[0] + B[0]) / 2 + ne * math.copysign(7, off), (A[1] + B[1]) / 2 + nn * math.copysign(7, off))
        labels.append((px(*m), label, 20, col))

    for i, h in enumerate(holes):
        x, y = px(*h['line'][-1])
        d.ellipse([x - 21 * U, y - 21 * U, x + 21 * U, y + 21 * U], fill=(255, 255, 255), outline=INK, width=3 * K)
        d.text((x, y), str(i + 1), font=font(int(24 * U), True), fill=INK, anchor='mm')
        x, y = px(*h['tee'])
        labels.append(((x + 30 * U, y - 24 * U), f'{i + 1} tee', 20, TEE))
        gx, gy = px(*h['line'][-1])
        taken.append((gx - 22 * U, gy - 22 * U, gx + 22 * U, gy + 22 * U))

    for i, s in enumerate(stands):
        d.polygon([px(*q) for q in s['c']], fill=STAND, outline=INK)
        for k in range(1, STAND_ROWS):   # the rows of seats
            v = k * STAND_ROW
            d.line([px(*s['p'](-s['w'] / 2, v)), px(*s['p'](s['w'] / 2, v))], fill=(150, 56, 24), width=K)
        w2, dp = s['w'] / 2, s['depth']
        keep(s['c'])
        dim(s['p'](-w2, dp), s['p'](w2, dp), -6, size(s['w']), STAND)          # width, behind the stand
        dim(s['p'](w2, -.4), s['p'](w2, dp), 6, size(dp + .4), STAND)        # depth, at its side
        x, y = px(*s['p'](0, dp + 17))
        labels.insert(0, ((x, y), f'S{i + 1} grandstand', 22, STAND))

    for i, (e, n) in enumerate(towers):
        for side, fill, wd in ((TOWER_ROOF, (190, 208, 232), 2 * K), (TOWER_DECK, None, K), (TOWER_LEGS, TOWER, K)):
            h = side / 2
            d.rectangle([*px(e - h, n + h), *px(e + h, n - h)], fill=fill, outline=TOWER, width=wd)
        r = TOWER_ROOF / 2
        keep([(e - r, n - r), (e + r, n + r)])
        dim((e - r, n - r), (e + r, n - r), -3, size(TOWER_ROOF), TOWER)
        x, y = px(e, n + r)
        labels.insert(0, ((x, y - 18 * U), f'T{i + 1} camera', 22, TOWER))

    for i, b in enumerate(boards):
        e, n = b['at']
        k = b['k']
        f = math.radians(b['face'][0])
        fe, fn = math.sin(f), math.cos(f)   # compass bearing
        se, sn = -fn, fe
        beam = BOARD_FIELD if b.get('field') else BOARD_BEAM * k
        main_w = BOARD_FIELD - .3 if b.get('field') else BOARD_MAIN * k   # the whole-field board is one panel the width of its beam
        ends = [(e - se * beam / 2, n - sn * beam / 2), (e + se * beam / 2, n + sn * beam / 2)]
        d.line([px(*q) for q in ends], fill=BOARD, width=max(3 * K, int(.8 * k * S)))
        d.line([px(e - se * main_w / 2, n - sn * main_w / 2), px(e + se * main_w / 2, n + sn * main_w / 2)], fill=INK, width=max(2 * K, int(.35 * k * S)))
        keep(ends)
        for face in b['face']:   # an arrow for each way it faces
            g = math.radians(face)
            ge, gn = math.sin(g), math.cos(g)
            tip = (e + ge * 7, n + gn * 7)
            d.line([px(e, n), px(*tip)], fill=BOARD, width=3 * K)
            d.polygon([px(*tip), px(tip[0] - ge * 2.4 - gn * 1.4, tip[1] - gn * 2.4 + ge * 1.4), px(tip[0] - ge * 2.4 + gn * 1.4, tip[1] - gn * 2.4 - ge * 1.4)], fill=BOARD)
        # the dimension line goes behind the (first) face
        a_, b_ = ends
        ue, un = unit(b_[0] - a_[0], b_[1] - a_[1])
        side = -1 if (-un) * fe + ue * fn > 0 else 1
        dim(a_, b_, 5 * side, size(beam), BOARD)
        x, y = px(e - fe * 17, n - fn * 17)
        name = 'Main scoreboard' if b.get('field') else f'B{i} board' + (' (est.)' if b['est'] else '')
        labels.insert(0, ((x, y), name, 22, BOARD))

    for lb in labels:   # names first, then dimensions and tees
        text(*lb)

    # title, scale bar, north arrow, key
    def T(v):
        return v * U

    def F(v, bold=False):
        return font(int(v * U), bold)
    d.text((T(30), T(45)), f'{meta["name"]}: tournament week plan', font=F(48, True), fill=INK, anchor='lm')
    d.text((T(30), T(100)), 'Everything to true scale. Structure sizes are the ones the game builds. Grid 100 m (328 ft). North up.', font=F(26), fill=INK, anchor='lm')
    d.line([(W - T(60), T(105)), (W - T(60), T(40))], fill=INK, width=T(5))
    d.polygon([(W - T(60), T(22)), (W - T(72), T(52)), (W - T(48), T(52))], fill=INK)
    d.text((W - T(90), T(60)), 'N', font=F(36, True), fill=INK, anchor='mm')
    y = H + TOP + T(20)
    for i, (col, label) in enumerate(((TEE, 'Tee box'), (FAIR, 'Fairway'), (SAND, 'Bunker'), (GREEN, 'Green (hole number)'))):
        x = T(30 + i * 360)
        d.rectangle([x, y, x + T(40), y + T(30)], fill=col, outline=INK)
        d.text((x + T(52), y + T(15)), label, font=F(26), fill=INK, anchor='lm')
    rows = [
        (STAND, f'S1-S{len(stands)} grandstands: ' + ', '.join(f'S{i + 1} at {s["hole"]}' for i, s in enumerate(stands)) + '. 8 rows, seats rise to about 13 ft.'),
        (TOWER, f'T1-T{len(towers)} TV camera towers: roof {size(TOWER_ROOF)} square, deck {size(TOWER_DECK)}, legs {size(TOWER_LEGS)}; 37-48 ft tall. Drawn square to north (the game turns them).'),
        (BOARD, f'Scoreboards: red = the base beam (overall width), black = the main panel, arrows = the way each faces. Main {size(BOARD_FIELD)} wide, flags to about 59 ft;'),
        (BOARD, f'on-course boards {size(BOARD_BEAM * BOARD_SMALL_K)} wide, about 21 ft tall; the ones by 11 and 18 are full size, {size(BOARD_BEAM)}. (est.) = a position that is my estimate, not from OSM.'),
    ]
    for i, (col, s) in enumerate(rows):
        yy = y + T(62 + i * 40)
        d.rectangle([T(30), yy - T(12), T(54), yy + T(12)], fill=col)
        d.text((T(68), yy), s, font=F(26), fill=INK, anchor='lm')
    yy = y + T(250)
    for k in range(4):
        d.rectangle([T(30) + k * 50 * S, yy, T(30) + (k + 1) * 50 * S, yy + T(14)], fill=INK if k % 2 == 0 else (255, 255, 255), outline=INK)
    for k in range(5):
        d.text((T(30) + k * 50 * S, yy + T(36)), f'{k * 50} m / {k * 50 * FT:.0f} ft', font=F(16), fill=INK, anchor='mm' if k else 'lm')

    img.save(out)
    vec = out.rsplit('.', 1)[0] + '.svg'
    with open(vec, 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{img.width}" height="{img.height}" viewBox="0 0 {img.width} {img.height}" '
                f'font-family="DejaVu Sans, Arial, sans-serif">\n<rect width="100%" height="100%" fill="{rgb(BG)}"/>\n' + '\n'.join(d.svg) + '\n</svg>\n')
    print(out, vec, img.size, f'{len(stands)} grandstands, {len(towers)} towers, {len(boards)} scoreboards')


if __name__ == '__main__':
    main()
