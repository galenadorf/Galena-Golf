#!/usr/bin/env python3
"""The players' likenesses at the bar (bar/img/people.webp) from one generated sheet per player in the share folder: a flat magenta ground and four figures in a
row, A from behind, B turned 25 degrees to the right, C 50 degrees, D a portrait. One row a player, in the order of PEOPLE in bar/bar.js: three seated views and the
portrait, CW x CH each. To add somebody: the sheet in bar_demo/, a line in SHEETS here and the Player ID in PEOPLE there.
Run with ~/.venvs/galena/bin/python tools/bar/people.py"""
import os

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.cluster.vq import kmeans2
from scipy.spatial import cKDTree
from skimage import color

SRC = '/mnt/k/- Share/bar_demo/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../bar/img/people.webp')
SHEETS = [('P001', 'Calvin.webp'), ('P004', 'Smokey.webp'), ('P005', 'Wilson.webp'), ('P002', 'JJ.webp'), ('P006', 'Mustache.webp'),
          ('P003', 'Bigwig.webp'), ('P008', 'Batman.webp'), ('P007', 'Kevbo.webp')]
CW, CH = 48, 56          # a cell; a seated figure is CH tall, its middle on the cell's
FACE = 40                # the portrait, head and collar, this many pixels square
COLOURS = 64             # a player
# by hand, over the finished row: lines too thin to live through the shrinking (a smile, eyes).
# {sheet: (colours, [(x, y, rows of letters)])}, '.' as it is, '-' nothing there. Kevbo's sheet has glasses; at this size they never looked right: left out
TOUCH = {
    'Batman.webp': (dict(S=(253, 191, 120), N=(237, 141, 69), L=(128, 55, 19)), [
        (121, 20, ['.....NNNN']),
        (121, 22, ['SSSLSSSSSSL',
                   'SSSSLLLLLL']),
        (157, 23, ['SSLSSSSSSSSSLS',
                   'SSSLLLLLLLLLSS'])]),
    'Kevbo.webp': (dict(S=(250, 183, 118), B=(91, 58, 33), E=(35, 21, 10), W=(234, 232, 236)), [
        (33, 15, ['BS..-',
                  '.....',
                  '....-']),
        (72, 13, ['...SSSSSSSSS',
                  '...SSSSSSSS.',
                  'BBSSSSSSEESS',
                  '...SSSSSWESS',
                  '...SSSSSSSSS',
                  '...SSSSSSSSS']),
        (115, 12, ['.......BBB....BB.',
                   '....SSSSSSSSSSSS.',
                   '....SSSSSSSSSSSS.',
                   'BBSSSSSEEESSSSEE.',
                   '....SSSWEWSSSSWE.',
                   '....SSSSSSSSSSSSS',
                   '....SSSSSSSSSSSSS']),
        (155, 13, ['...BBBBSSSSBBBB...',
                   '..SSSSSSSSSSSSSS..',
                   'SSSEEESSSSSSEEESSS',
                   'SSSWEWSSSSSSWEWSSS',
                   'SSSSSSSSSSSSSSSSSS',
                   'SSSSSSSSSSSSSSSSSS'])]),
}


def figures(a):
    r, g, b = (a[..., i].astype(int) for i in range(3))
    ground = (r > 150) & (b > 150) & (g < 110) & (np.minimum(r, b) - g > 90)
    fig = nd.binary_opening(~nd.binary_dilation(ground, iterations=1), iterations=2)
    for _ in range(4):
        lab, _n = nd.label(fig)
        obs = [(i + 1, o) for i, o in enumerate(nd.find_objects(lab)) if (lab[o] == i + 1).sum() > 20000]
        if len(obs) >= 4:
            break
        n, o = max(obs, key=lambda q: q[1][1].stop - q[1][1].start)      # two whose elbows touch: cut where they are thinnest, near the middle
        x0, w = o[1].start, o[1].stop - o[1].start
        ink = (lab == n).sum(0)[x0 + w // 3:x0 + w * 2 // 3]
        fig[:, x0 + w // 3 + int(ink.argmin())] = False
    obs.sort(key=lambda q: q[1][1].start)
    assert len(obs) == 4, f'{len(obs)} figures on the sheet, 4 wanted'
    return [(a[o], lab[o] == i) for i, o in obs]


def shrink(rgb, mask, k):
    """One small pixel from each k x k block: the ink where the block is mostly ink, else the middle colour of the rest, so nothing goes muddy."""
    h, w = (max(1, round(n / k)) for n in mask.shape)
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        for x in range(w):
            s = (slice(int(y * k), int((y + 1) * k) or 1), slice(int(x * k), int((x + 1) * k) or 1))
            m = mask[s]
            if not m.size or m.mean() < .5:
                continue
            p = rgb[s][m].astype(float)
            ink = p.sum(1) < 110
            out[y, x] = [*np.median(p[ink] if ink.mean() > .42 else p[~ink], 0), 255]
    return out


def row(path):
    figs = figures(np.array(Image.open(path).convert('RGB')))
    cells = np.zeros((CH, CW * 4, 4), np.uint8)
    for n, (rgb, m) in enumerate(figs[:3]):
        im = shrink(rgb, m, m.shape[0] / CH)[:CH]
        mid = int(np.median(np.nonzero(im[..., 3])[1]))     # (where the body is, whatever the arms do)
        x0 = min(max(CW // 2 - mid, 0), CW - im.shape[1])
        assert x0 >= 0, f'figure {n} is {im.shape[1]} px wide, {CW} at most'
        cells[CH - im.shape[0]:, CW * n + x0:CW * n + x0 + im.shape[1]] = im
    rgb, m = figs[3]
    side = round(m.shape[0] * .68)
    top = np.nonzero(m[:side // 2])
    x = max(0, round((top[1].min() + top[1].max()) / 2 - side / 2))
    face = shrink(rgb[:side, x:x + side], m[:side, x:x + side], side / FACE)[:FACE, :FACE]
    cells[:face.shape[0], CW * 3:CW * 3 + face.shape[1]] = face
    # fewer colours, grouped by how alike they look and not by how many pixels have them: a big yellow jacket must not turn a white beard blond
    on = cells[..., 3] > 0
    lab = color.rgb2lab(cells[on][:, :3] / 255)
    kinds = np.unique(np.round(lab / 3), axis=0) * 3
    mids, _ = kmeans2(kinds, min(COLOURS, len(kinds)), iter=60, minit='++', seed=7)
    near = cKDTree(mids).query(lab)[1]
    for n in np.unique(near):
        lab[near == n] = lab[near == n].mean(0)
    cells[on, :3] = (color.lab2rgb(lab) * 255).round()
    inks, patches = TOUCH.get(os.path.basename(path), ({}, ()))
    for x, y, rows in patches:
        for dy, letters in enumerate(rows):
            for dx, c in enumerate(letters):
                if c != '.':
                    cells[y + dy, x + dx] = (*inks[c], 255) if c != '-' else 0
    return cells


if __name__ == '__main__':
    Image.fromarray(np.vstack([row(SRC + f) for _, f in SHEETS])).save(OUT, lossless=True, quality=100, method=6)
    print(OUT, os.path.getsize(OUT), 'bytes', [p for p, _ in SHEETS])
