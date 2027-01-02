"""The clubhouse front shown at the turn (#club9 in index.html): bar/img/clubhouse.webp from the generated picture in the share folder (bar_demo/Clubhouse.webp).

The picture is wide and the phone is upright, so this keeps the gable, the sign, the doors and a little of the cart on either side (the user's wish), and makes it
tall: more sky above (with clouds of its own) and more blacktop below, where the buttons stand. The left cart is cut off at its wheel in the picture: finished here. Run with the course tools' python (~/.venvs/galena).
"""
import os
import numpy as np
from PIL import Image

SRC = '/mnt/k/- Share/bar_demo/Clubhouse.webp'
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'bar', 'img', 'clubhouse.webp')
X0, X1 = 150, 1400          # what is kept of its width
SKY, ROAD = 1020, 680        # added above and below
# clouds copied up into the new sky: (box in the picture, where its top left goes, mirrored)
CLOUDS = [((384, 4, 668, 78), (120, 800), True), ((984, 4, 1260, 94), (640, 640), False), ((0, 8, 360, 130), (-70, 520), False), ((1110, 90, 1536, 204), (900, 840), False),
          ((984, 4, 1260, 94), (330, 330), True), ((1110, 90, 1536, 204), (880, 300), False), ((384, 4, 668, 78), (60, 90), False), ((384, 4, 668, 78), (760, 110), True)]


def main():
    im = np.asarray(Image.open(SRC).convert('RGB')).astype(int)
    h = im.shape[0]
    sky = np.median(im[2:10, 690:820].reshape(-1, 3), axis=0).astype(int)
    out = np.zeros((SKY + h + ROAD, X1 - X0, 3), int)
    out[:SKY] = sky
    out[SKY:SKY + h] = im[:, X0:X1]
    for (a, b, c, d), (x, y), flip in CLOUDS:
        part = im[b:d, a:c]
        part = part[:, ::-1] if flip else part
        cloud = (np.abs(part - sky).sum(2) > 60) & (part[..., 2] > 190)   # (never a bit of the roof)
        yy, xx = np.nonzero(cloud)
        ok = (xx + x >= 0) & (xx + x < X1 - X0)
        out[yy[ok] + y, xx[ok] + x] = part[yy[ok], xx[ok]]
    # the blacktop: its lower part over and over, mirrored each time so no edge shows
    tile = im[940:h, 560:560 + 960]
    tile = np.concatenate([tile[:, ::-1], tile], axis=1)
    y, n = SKY + h, 0
    while y < len(out):
        t = tile[::-1] if n % 2 == 0 else tile
        k = min(len(t), len(out) - y)
        s = (n * 271) % 650
        out[y:y + k] = t[:k, s:s + X1 - X0]
        y, n = y + k, n + 1
    # the left cart: the rest of its fender, a shadow and the wheel, in blocks as big as the picture's
    B = 6
    for by in range((h - 24) // B, (h + 150) // B):
        for bx in range(X0 // B, 330 // B):
            x, y = bx * B + B / 2, by * B + B / 2
            r = np.hypot(x - 176, y - 1074)
            col = None
            if r < 22:
                col = (232, 226, 216) if y < 1074 else (190, 184, 180)
            elif r < 29 or 54 <= r < 62:
                col = (0, 0, 0)
            elif r < 54:
                col = (84, 92, 122) if y < 1052 else (50, 58, 86)
            elif y >= h and x < 281 - max(0, y - 1044) * .5 and y < 1062:
                col = (0, 0, 0) if y > 1053 or x > 269 - max(0, y - 1044) * .5 else (40, 108, 220) if x > 260 else (12, 66, 146)
            elif h <= y and ((x - 200) / 118) ** 2 + ((y - 1126) / 17) ** 2 < 1:
                col = (44, 50, 72)
            if col:
                out[SKY + by * B:SKY + by * B + B, max(0, bx * B - X0):bx * B - X0 + B] = col
    Image.fromarray(out.astype('uint8')).save(OUT, quality=88, method=6)
    print(out.shape, os.path.getsize(OUT))


if __name__ == '__main__':
    main()
