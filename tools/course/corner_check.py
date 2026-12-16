"""The smoothing check: every corner in a course's finished outlines (courses/<key>.js), layer by layer.

    python corner_check.py --course <key>

A corner is a turn of more than DEG degrees between the ARM m before a point and the ARM m after it. Tee boxes are square on purpose, dead ends of cart
paths are 2.4 m wide round ends, and the deep rough is cut off square along the out-of-bounds line (those are left out of its list)."""
import numpy as np
from shapely.geometry import LineString, Point

import hole_images as HI
from common import KEY

ARM, STEP, DEG = 1.5, .5, 50


def corners(ring):
    """[(degrees, (e, n))] of a closed ring, sharpest first, at least 2.5 m apart."""
    L = LineString(ring); n = int(L.length / STEP)
    if n < 8:
        return []
    P = np.array([L.interpolate(i * STEP).coords[0] for i in range(n)]); k = int(ARM / STEP)
    a, b = P - np.roll(P, k, 0), np.roll(P, -k, 0) - P
    t = np.degrees(np.abs((np.arctan2(b[:, 1], b[:, 0]) - np.arctan2(a[:, 1], a[:, 0]) + np.pi) % (2 * np.pi) - np.pi))
    out = []
    for i in np.argsort(-t):
        if t[i] < DEG:
            break
        if all(np.hypot(*(P[i] - q)) > 2.5 for _, q in out):
            out.append((float(t[i]), P[i]))
    return out


def main():
    rd = HI.load_course(KEY)[0]
    bound = HI.poly_geom(HI.dec_polys(rd['boundary'])[0]).exterior
    for k, src in [*rd['feat'].items(), ('phrag', rd.get('phrag'))]:
        if not src:
            continue
        found, n = [], 0
        for p in HI.dec_polys(src):
            g = HI.poly_geom(p)
            for q in getattr(g, 'geoms', [g]):
                n += 1
                for r in (q.exterior, *q.interiors):
                    found += [c for c in corners(r.coords) if bound.distance(Point(c[1])) > 2]
        found.sort(key=lambda c: -c[0])
        at = ', '.join(f'{a:.0f} at ({e:.0f}, {m:.0f})' for a, (e, m) in found[:5])
        print(f'{k:8}{n:4} outlines, corners over {DEG} deg: {len(found):4}, over 75: {sum(a > 75 for a, _ in found):4}   {at}')


if __name__ == '__main__':
    main()
