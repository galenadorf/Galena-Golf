"""THE paint key: one set of colours for every picture made for painting (the whole-course picture, course_paint.py, and the paired upright hole
pictures, hole_pairs.py), the same on every course, with every one of them read by course_paint.read. Never make a colour up for one course or one
picture: add it here (and its reader in course_paint.read), then every picture shows it. Colours are at least 40 apart (sum over channels) so a
read never confuses two; none are tints the aerial gives. Where a colour has a rule (whole objects only, replace-what-is-under), it is in `how`.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))

# (name, (r, g, b), title, how)
SPEC = [
    ('deep', (255, 0, 255), 'deep rough: regular', 'a filled area: dark green deep rough (at Woodbine all deep rough is fescue)'),
    ('gold', (192, 160, 0), 'deep rough: fescue', 'a filled area: golden fescue; over the other kind it turns it into this kind'),
    ('cut', (255, 255, 255), 'cut deep rough', 'a filled area over deep rough: it becomes regular rough, never deep'),
    ('fair', (0, 255, 0), 'fairway', 'a filled area: fairway added (joined to the fairway shown)'),
    ('green', (128, 255, 128), 'green', 'a filled area over a green: its new outline replaces the old one'),
    ('tee', (128, 0, 255), 'tee box', 'a filled area; over an old tee box it replaces it, else a new box'),
    ('bunker', (255, 128, 0), 'bunker', 'a filled area; over an old bunker it replaces it, else a new bunker'),
    ('pond', (0, 128, 255), 'pond', 'a filled area: flat water; over a pond it replaces it'),
    ('creek', (0, 0, 255), 'creek', 'a filled area: creek water, as wide as painted'),
    ('reeds', (255, 255, 0), 'tall reeds', 'a filled area on a bank: a dense wall of 6 ft Phragmites'),
    ('path', (255, 128, 255), 'cart path', 'strokes of any width: a path along their middle, joined to the paths shown'),
    ('building', (128, 128, 255), 'building', 'a filled area: the roof outline'),
    ('fence', (128, 64, 0), 'fence', 'a line 2-3 px wide: split-rail fence, a hard out-of-bounds line'),
    ('clump', (255, 192, 0), 'grass clump', 'a dot is one clump; a bigger area is clumps 2 m apart'),
    ('drain', (255, 96, 96), 'drainage hazard', 'a filled area: rock-lined, deep rough under it'),
    ('lot', (128, 255, 0), 'parking lot', 'a filled area next to a building: stalls and 8 cars'),
    ('rocks', (128, 0, 128), 'white rock bed', 'a filled area: a dry pond or overflow lined with large white rocks, deep rough under it'),
    ('fountain', (190, 190, 190), 'fountain', 'a dot in a pond: a spray about 10 ft up'),
    ('wash', (255, 0, 128), 'washroom', 'a rectangle'),
    ('potty', (192, 128, 255), 'porta-potty', 'a dot about 1.5 m'),
    ('shed', (128, 64, 64), 'shed', 'a solid rectangle'),
    ('sign', (0, 255, 128), 'signpost', 'a dot about 2 m; its text is by the nearest hole (signs.txt)'),
    ('broad', (0, 128, 0), 'add broadleaf tree', 'a filled circle as wide as the crown; a big blob is a grove'),
    ('conifer', (0, 128, 128), 'add conifer', 'a filled circle as wide as the crown; a big blob is a stand'),
    ('shrub', (0, 0, 128), 'add shrub', 'a filled circle'),
    ('inside', (0, 255, 255), 'inside the boundary', 'filled areas: the painted ground REPLACES the boundary'),
    ('outside', (128, 0, 0), 'out of bounds', 'a filled area: this ground becomes out of bounds'),
    ('holeob', (0, 192, 255), 'OB line, one hole', 'a line: out of bounds for the hole it is nearest, on the side away from the hole'),
    ('remove', (255, 0, 0), 'REMOVE', 'a filled area over any object: whole objects only (bunker, pond, tree, building, clump, drain, fence, prop)'),
]
COLOR = {n: c for n, c, _, _ in SPEC}
KEY = [('#%02X%02X%02X' % c, t, h) for _, c, t, h in SPEC]
assert all(sum(abs(a - b) for a, b in zip(x[1], y[1])) >= 40 for i, x in enumerate(SPEC) for y in SPEC[i + 1:]), 'two paint colours too close'


def painted_deep(key):
    """courses.json engine.paintedDeep: the course's deep rough is only what is painted, so painting it is how it gets any."""
    L = json.load(open(os.path.join(HERE, '..', '..', 'courses', 'courses.json')))
    L = L if isinstance(L, list) else L.get('courses', L)
    L = L if isinstance(L, list) else [dict(key=k, **v) for k, v in L.items()]
    return any(c['key'] == key and (c.get('engine') or {}).get('paintedDeep') for c in L)


def key_height(font_px=15, cols=1, width=44):
    """rough pixel height of draw_key's block (to size a canvas)."""
    import textwrap
    per = sum(24 + 17 * len(textwrap.wrap(h, width)) + 8 for _, _, h in KEY)
    return int(per / cols * 1.12) + 70


def draw_key(d, x, y, font, cols=1, col_w=430, wrap=44, ink=(255, 255, 255), note=(170, 200, 255), hx=None):
    """the key on a PIL ImageDraw: a swatch, '#RRGGBB title' and the rule, in `cols` columns of col_w px. hx = hole_images.hx (hex to colour)."""
    import textwrap
    hx = hx or (lambda c: tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)))
    d.text((x, y + 10), 'PAINT WITH EXACTLY THESE COLOURS', font=font(17, True), fill=(255, 230, 120), anchor='lm')
    y0 = y + 38
    per = -(-len(KEY) // cols)
    for ci in range(cols):
        cx, cy = x + ci * col_w, y0
        for col, title, how in KEY[ci * per:(ci + 1) * per]:
            d.rectangle([cx, cy, cx + 22, cy + 22], fill=hx(col), outline=(255, 255, 255))
            d.text((cx + 32, cy + 11), f'{col}  {title}', font=font(15, True), fill=ink, anchor='lm')
            cy += 26
            for ln in textwrap.wrap(how, wrap):
                d.text((cx + 32, cy + 8), ln, font=font(13), fill=note, anchor='lm'); cy += 17
            cy += 9
    return y0 + max(sum(26 + 17 * len(textwrap.wrap(h, wrap)) + 9 for _, _, h in KEY[ci * per:(ci + 1) * per]) for ci in range(cols))
