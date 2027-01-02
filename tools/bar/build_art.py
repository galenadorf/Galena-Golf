#!/usr/bin/env python3
"""The bar's pictures (bar/img/) from the generated art in the share folder: everything is brought to one pixel grid (W x H for the room) and one palette.
Run with ~/.venvs/galena/bin/python tools/bar/build_art.py [check folder]"""
import io
import os
import sys
import zipfile

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.cluster.vq import kmeans2
from scipy.spatial import cKDTree
from skimage import color, feature, measure, transform

SRC = '/mnt/k/- Share/bar_demo/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../bar/img/')
W, H = 272, 589          # the room's own pixels: 9:19.5
CROP_Y = 320             # rows of spare ceiling cut off the tall panel
COLOURS = 96
BOX = Image.Resampling.BOX


def magenta(a):
    a = a.astype(int)
    return (a[..., 0] - a[..., 1] > 90) & (a[..., 2] - a[..., 1] > 90) & (np.abs(a[..., 0] - a[..., 2]) < 70)


def shrink(rgb, mask, w, h):
    """An area-averaged copy with a hard edge: colour from the masked pixels only."""
    m = mask.astype(float)
    lay = [np.array(Image.fromarray((rgb[..., i] * m).astype('float32')).resize((w, h), BOX)) for i in range(3)]
    k = np.array(Image.fromarray(m.astype('float32')).resize((w, h), BOX))
    return (np.dstack(lay) / np.maximum(k, 1e-6)[..., None]).clip(0, 255), k >= .5


def register(mov, ref):
    def orb(i):
        o = feature.ORB(n_keypoints=3000, fast_threshold=.03)
        o.detect_and_extract(color.rgb2gray(i))
        return o.keypoints[:, ::-1], o.descriptors
    (k1, d1), (k2, d2) = orb(mov), orb(ref)
    m = feature.match_descriptors(d1, d2, cross_check=True, max_ratio=.85)
    t, _ = measure.ransac((k1[m[:, 0]], k2[m[:, 1]]), transform.AffineTransform, 3, residual_threshold=3, max_trials=6000, rng=0)
    return (transform.warp(mov, t.inverse, output_shape=ref.shape[:2], mode='edge') * 255).astype('uint8')


def room_layers():
    a = np.array(Image.open(SRC + 'Split-Panel Pixel Art Bar_ Stools Removed.png').convert('RGB'))
    with_st, empty = a[11:1533, 11:500], a[11:1533, 518:1007]
    with_st = register(with_st, empty)
    h = round(489 * H / W)
    cut = slice(CROP_Y, CROP_Y + h)
    full = np.ones((h, 489), bool)
    bg, _ = shrink(empty[cut], full, W, H)
    st, _ = shrink(with_st[cut], full, W, H)
    d = np.abs(bg - st).sum(2)
    m = d > 62
    m[:212] = False
    m[316:] = False
    m[:, :6] &= np.arange(H)[:, None] > 225
    lab = measure.label(m, connectivity=2)
    keep = np.zeros_like(m)
    for r in measure.regionprops(lab):
        if r.area > 60:
            keep[lab == r.label] = True
    keep = nd.binary_closing(keep, iterations=1)
    lab = measure.label(~keep, connectivity=1)
    for r in measure.regionprops(lab):
        if r.area < 40:
            keep[lab == r.label] = True
    yy, xx = np.mgrid[:H, :W]
    rim = np.interp(np.arange(W), [0, 34, 35, 55, 100, 133, 170, 200, 238, 240, W], [0, 0, 222, 224, 228, 229, 227, 224, 216, 0, 0])
    keep &= yy > rim[None, :]                      # the counter's rim, a hair apart in the two pictures
    keep &= ~((xx > 265) & (yy < 235)) & (yy > 210)     # the far booth
    return straight_floor(bg, st, keep)


# the floor's tiles: both sets of grout lines run to a point on the horizon (x, in the room's pixels), a tile is this far apart along each
HORIZON, VANISH, TILE = 183.7, (324.3, -1666.7), (.181, .605)


def straight_floor(bg, st, keep):
    """The drawn floor's grout lines are bent: the same tiles again with straight ones, the stools' shadows painted on."""
    def reddish(c, lo):
        return (c.mean(2) > lo) & (c[..., 0] - c[..., 2] > 20)
    ok = reddish(bg, 62)
    ok[:232] = False
    lab = measure.label(ok, connectivity=1)
    floor = nd.binary_closing(np.pad(lab == lab[450, W // 2], 2, mode='edge'), iterations=1)[2:-2, 2:-2]
    yy, xx = np.mgrid[:H, :W].astype(float)
    deep = np.maximum(yy - HORIZON, 1)
    rng = np.random.default_rng(7)
    f = floor.astype(float)
    shade = nd.gaussian_filter(bg.mean(2) * f, 22) / np.maximum(nd.gaussian_filter(f, 22), 1e-3)
    shade = .6 * shade + .4 * np.median(bg.mean(2)[floor])
    a, b = ((xx - VANISH[i]) / deep / TILE[i] for i in (0, 1))
    far = np.clip((deep * deep * TILE[1] / (xx - VANISH[1]) - 1.6) / 1.6, 0, 1)     # rows too close together to draw fade out
    tone = rng.normal(0, 1, (400, 400)).clip(-1.6, 1.6)
    lum = shade * (1 + .055 * far * tone[np.floor(a).astype(int) % 400, np.floor(b).astype(int) % 400])
    lum = lum * (1 + rng.normal(0, .028, (H, W)))
    hue = bg[floor].mean(0) / bg[floor].mean()
    new = lum[..., None] * hue
    # a line is one pixel wide: the pixel nearest to it along the row or the column, whichever it crosses more squarely
    da = np.abs(a - np.round(a)) * TILE[0] * deep / np.maximum(1, np.abs(xx - VANISH[0]) / deep)
    db = np.abs(b - np.round(b)) * TILE[1] * deep * deep / (xx - VANISH[1])
    for line in (da <= .5, db <= .5):
        new = np.where(line[..., None], new * (1 + .27 * far[..., None]), new)
    # the shadows: how much darker the picture with the stools is, where it still shows floor
    seen = (floor & reddish(st, 40)).astype(float)
    k = nd.gaussian_filter(st.mean(2) * seen, 2.2) / np.maximum(nd.gaussian_filter(bg.mean(2) * seen, 2.2), 1e-3)
    k = np.where(nd.gaussian_filter(seen, 2.2) > .04, k, 1).clip(.45, 1)
    k = np.where((yy > 232) & (yy < 322), np.where(k > .93, 1, k), 1)
    out = np.where(floor[..., None], new * k[..., None], bg).clip(0, 255)
    keep = keep & ~(floor & reddish(st, 40) & (yy > 250))
    keep &= st[..., 0] - st[..., 2] < 62              # the counter's wood round a stool: it is in the room already
    lab = measure.label(keep, connectivity=2)
    for q in measure.regionprops(lab):
        if q.area < 12:
            keep[lab == q.label] = False
    return out, st, keep


def counter_mask(bg):
    """What stands in front of a bartender: the counter and everything under it, and the bottles, shakers and taps on it."""
    edge = np.interp(np.arange(W), [0, 33, 44, 70, 100, 140, 170, 195, 215, 240, 246, 247, W], [209, 207, 210, 212, 213.5, 214, 212.5, 209, 205, 204, 207, 400, 400])
    yy, xx = np.mgrid[:H, :W]
    m = yy >= edge[None, :]
    lum = bg.mean(2)
    for x0, y0, x1, y1 in ((114, 197, 121, 215), (122, 203, 137, 215), (137, 200, 146, 215)):     # shaker, little bottles, jar
        it = (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1) & (lum > 62)
        m |= nd.binary_dilation(it, iterations=1)
    for x0, y0, x1, y1 in ((146, 184, 153, 199), (148, 199, 152, 214), (153, 184, 160, 199), (155, 199, 158, 214), (160, 184, 167, 199),
                           (161, 199, 166, 214), (167, 189, 176, 214), (197, 192, 210, 212)):      # the taps, the tall shaker, the card
        m |= (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)
    return m


POSES = ['idle', 'pour', 'serve', 'shake', 'wipe', 'reach', 'restock', 'chat']
PLANK = {0: 331, 1: 779}      # the foot of the strip of bar drawn into the poses, per row
# backdrop caught between hair, neck and arms (x, y on the sheet); everything else white inside a figure is hers
POCKETS = [(166, 129), (79, 143), (477, 62), (609, 120), (697, 116), (731, 146), (800, 153), (840, 177), (944, 65), (944, 90), (1117, 122),
           (1177, 162), (1368, 94), (620, 572), (804, 604), (848, 631), (1497, 575), (1706, 594)]
BK = .182                     # the bartenders' scale on the room's grid
BW, BH = 46, 62               # a frame of the bartender sheet; feet of the frame = the counter's edge


def bartenders():
    z = zipfile.ZipFile(SRC + 'clubhouse_phase_B1_deliverable.zip')
    a = np.array(Image.open(io.BytesIO(z.read('bar/img/bartenders/source-sheet.png'))).convert('RGB'))
    lo, hi = a.min(2).astype(int), a.max(2).astype(int)
    white = (lo > 224) & (hi - lo < 14)
    lab = measure.label(white, connectivity=1)
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bgm = np.isin(lab, list(edge))
    for x, y in POCKETS:
        near = lab[y - 4:y + 5, x - 4:x + 5]
        assert near.any(), (x, y)
        bgm |= lab == np.bincount(near[near > 0]).argmax()
    fig = ~nd.binary_dilation(bgm, iterations=1)
    lab = measure.label(fig, connectivity=2)
    regs = [r for r in measure.regionprops(lab) if r.area > 9000]
    frames = {}
    for row in (0, 1):
        rs = sorted([r for r in regs if (r.centroid[0] > 448) == bool(row)], key=lambda r: r.centroid[1])
        assert len(rs) == 8, [r.bbox for r in rs]
        for pose, r in zip(POSES, rs):
            one = lab == r.label
            # the body's middle: the feet
            fx = np.where(one[(425 if row == 0 else 868)])[0]
            cx, foot = (fx.min() + fx.max()) / 2, PLANK[row]
            w, h = round(BW / BK), round(BH / BK)
            x0, y0 = round(cx - w / 2), foot - h
            pad = np.pad(a, ((200, 200), (200, 200), (0, 0)))
            pm = np.pad(one, 200)
            s = (slice(y0 + 200, y0 + 200 + h), slice(x0 + 200, x0 + 200 + w))
            frames[row, pose] = shrink(pad[s], pm[s], BW, BH)
    return frames


SHEET = 'Clubhouse Bar Sprite Sheet.png'
FACES = [['happy', 'laugh', 'calm', 'shock', 'wink', 'think'], ['happy', 'laugh', 'grump', 'eyeroll', 'think', 'chat']]
ITEMS = ['hot_dog', 'beer', 'burger', 'whiskey', 'soda', 'pretzel']


def sheet_parts():
    a = np.array(Image.open(SRC + SHEET).convert('RGB'))
    fig = ~nd.binary_dilation(magenta(a), iterations=1)
    lab = measure.label(fig, connectivity=2)
    regs = [r for r in measure.regionprops(lab) if r.area > 3000 and r.bbox[0] > 610]
    rows = {k: sorted([r for r in regs if lo <= r.centroid[0] < hi], key=lambda r: r.centroid[1])
            for k, lo, hi in (('f0', 620, 840), ('f1', 850, 1090), ('items', 1100, 1280), ('dice', 1300, 1420))}
    assert all(len(v) == 6 for v in rows.values()), {k: [r.bbox for r in v] for k, v in rows.items()}

    def cell(r, w, h, k, foot=True):
        cw, ch = round(w / k), round(h / k)
        y1, xc = r.bbox[2], (r.bbox[1] + r.bbox[3]) / 2
        y0, x0 = (y1 - ch if foot else round((r.bbox[0] + y1 - ch) / 2)), round(xc - cw / 2)
        pad, pm = np.pad(a, ((250, 250), (250, 250), (0, 0))), np.pad(lab == r.label, 250)
        s = (slice(y0 + 250, y0 + 250 + ch), slice(x0 + 250, x0 + 250 + cw))
        return shrink(pad[s], pm[s], w, h)
    return dict(
        faces=[[cell(r, 56, 60, .27) for r in rows[k]] for k in ('f0', 'f1')],
        icons=[cell(r, 48, 40, .22, False) for r in rows['items']],
        small=[cell(r, 22, 18, k) for r, k in zip(rows['items'], (.085, .105, .085, .1, .1, .075))],
        dice=[cell(r, 28, 28, .26, False) for r in rows['dice']])


def guest():
    """A golfer seen from behind: whoever has no likeness yet."""
    im = Image.new('RGBA', (36, 56))
    d = ImageDraw.Draw(im)
    ink, dark, mid, lite = '#0b0a0c', '#2c3038', '#3f4651', '#596273'
    d.polygon([(8, 29), (27, 29), (33, 34), (35, 55), (0, 55), (2, 34)], fill=ink)
    d.polygon([(9, 30), (26, 30), (31, 35), (33, 55), (2, 55), (4, 35)], fill=dark)
    d.polygon([(10, 31), (25, 31), (28, 35), (28, 55), (7, 55), (7, 35)], fill=mid)
    d.rectangle((13, 24, 22, 31), fill=ink)
    d.rectangle((14, 24, 21, 30), fill=dark)
    d.ellipse((6, 2, 29, 27), fill=ink)
    d.ellipse((7, 3, 28, 26), fill=dark)
    d.pieslice((7, 3, 28, 27), 180, 360, fill=mid)
    d.rectangle((7, 15, 28, 16), fill=ink)
    d.arc((13, 11, 22, 19), 180, 360, fill=ink)
    d.line((11, 6, 15, 4), fill=lite)
    d.point((17, 2), fill=lite)
    d.line((9, 32, 12, 31), fill=lite)
    return im


def mend_stools(im):
    """By hand, on the finished stools (272 x 115): the counter's far edge came along with them as a thin dark line and crossed the people's backs; the last
    stool had a hole in its back and scraps beside it. Mending twice changes nothing."""
    a = np.array(im.convert('RGBA'))
    ink = (11, 10, 12, 255)
    for y, x in {14: 22, 15: 23, 16: 23, 17: 24, 18: 24, 19: 24, 20: 24, 21: 25, 22: 27}.items():
        a[y, x:112] = 0                                 # the line, right of the first stool's back
    a[23, 46:60] = 0
    a[18, 232:243] = a[19, 232:239] = a[20, 232:239] = 0        # and between the last two
    a[7:9, 250:256] = 0
    leather = (a[..., 3] > 0) & (a[..., :3].astype(int).sum(2) >= 130)
    for y in range(7, 18):                              # the last stool's back: its outline on both sides, nothing beyond
        x = np.nonzero(leather[y, 250:])[0] + 250
        a[y, 244:x[0]] = a[y, x[-1] + 1:] = 0
        a[y, x[0] - 1] = a[y, x[-1] + 1] = ink
    for y in range(23, 34):                             # its hole: light as on the left of it, dark toward the edge
        gap = [x for x in range(250, 261) if not a[y, x, 3]]
        for n, x in enumerate(gap):
            a[y, x] = a[y, gap[0] - 1] if n < len(gap) * .4 else a[20, 259]
    for y, x in ((25, 30), (26, 31), (26, 32), (28, 32), (33, 129), (33, 130)):
        if not a[y, x, 3]:
            a[y, x] = a[y, x - 1]
    return Image.fromarray(a)


def main():
    bg, st, stm = room_layers()
    front = counter_mask(bg)
    bars, parts = bartenders(), sheet_parts()
    flat = [(bg, np.ones((H, W), bool))] + [(st, stm)] * 3
    flat += list(bars.values()) * 2 + sum(parts['faces'], []) + parts['icons'] * 2 + parts['small'] + parts['dice']
    px = np.concatenate([c[m] for c, m in flat]).clip(0, 255).astype('uint8')
    lab = color.rgb2lab(px[None] / 255.)[0]
    rng = np.random.default_rng(1)
    cen = kmeans2(lab[rng.permutation(len(lab))[:30000]], COLOURS, minit='++', seed=1, iter=25)[0]
    tree, pal = cKDTree(cen), (color.lab2rgb(cen[None])[0] * 255).round().astype('uint8')

    def img(c, m):
        i = tree.query(color.rgb2lab(c / 255.))[1]
        return Image.fromarray(np.dstack([pal[i], np.where(m, 255, 0).astype('uint8')]), 'RGBA')

    def save(im, name):
        im.save(OUT + name, lossless=True, quality=100, method=6, exact=False)
        print(name, im.size, os.path.getsize(OUT + name))

    def strip(cells, w, h, cols):
        rows = -(-len(cells) // cols)
        s = Image.new('RGBA', (w * cols, h * rows))
        for i, c in enumerate(cells):
            s.paste(img(*c), (i % cols * w, i // cols * h))
        return s
    room = img(bg, np.ones((H, W), bool))
    save(room, 'room.webp')
    fr = np.array(room)
    fr[..., 3] = np.where(front, 255, 0)
    fr[300:, :, 3] = 0
    save(Image.fromarray(fr).crop((0, 180, W, 300)), 'front.webp')
    save(mend_stools(img(st, stm).crop((0, 205, W, 320))), 'stools.webp')
    save(strip([bars[r, p] for r in (0, 1) for p in POSES], BW, BH, 8), 'bartenders.webp')
    save(strip(parts['faces'][0] + parts['faces'][1], 56, 60, 6), 'faces.webp')
    save(strip(parts['icons'], 48, 40, 6), 'icons.webp')
    save(strip(parts['small'], 22, 18, 6), 'small.webp')
    save(strip(parts['dice'], 28, 28, 6), 'dice.webp')
    save(guest(), 'guest.webp')
    if len(sys.argv) > 1:                      # a picture of everything, to look at
        o = Image.new('RGBA', (W, H), (255, 0, 255, 255))
        sc = room.copy()
        for row, pose, x in ((0, 'serve', 131), (1, 'chat', 88)):
            sc.alpha_composite(img(*bars[row, pose]), (x - BW // 2, 215 - BH))
        sc.alpha_composite(Image.fromarray(fr))
        sc.alpha_composite(guest(), (119 - 18, 246 - 56))
        sc.alpha_composite(img(st, stm))
        o.paste(sc, (0, 0))
        o.resize((o.width * 3, o.height * 3), 0).convert('RGB').save(os.path.join(sys.argv[1], 'bar_art.png'))


if __name__ == '__main__':
    main()
