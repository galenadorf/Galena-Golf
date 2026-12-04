"""Propose a course's hole routing from a fused segmentation, for a course whose holes no map gives (Champions at Memphis National).

    python seg/route.py --course <key> <fused.json> --start E,N [--finish E,N] [--write]

Each hole is a group of generated tee boxes and a generated green. A beam search picks the 18 (tee group, green) pairs, in order, that best fit:
  * the card: each line, from its group's back box, within 6 % of the back set's yardage (course.TEES), cost by how far outside;
  * the fairway: on a par 4 or 5 the middle of the line (30-90 % of the way) should lie on generated fairway;
  * the walk: each green near the next hole's tees (cost per metre over 60 m, none allowed over 300 m); hole 1's tees near --start, 18's green near
    --finish (default: --start);
  * no hole line crossing another or running along it (CROSS each);
  * every green used at most once (a practice green may be left over).
A hole whose tees the model missed has no option: the search then stops at that hole and says so.

Writes out/route_proposal.json (the best routes and their costs) and out/route_proposal.png (the best one drawn on the aerial). With --write, the best
route goes into the course's EXTRA_FILE as its holes (the outline kept), for osm.py and build.py. A PROPOSAL: show it to the user before trusting it.
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from shapely.geometry import LineString, Point, Polygon  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

import osm  # noqa: E402
from common import COURSE_DIR, OUT, course  # noqa: E402

YD = .9144
BEAM = 4000
MAX_WALK, FREE_WALK = 300, 60
CROSS = 4   # cost of a hole line crossing, or running along, an earlier one


def arg(name, default=None):
    a = sys.argv
    return a[a.index(name) + 1] if name in a else default


def clusters(polys, r=30):
    groups = []
    for p in polys:
        hit = [g for g in groups if any(p.distance(q) < r for q in g)]
        for g in hit:
            groups.remove(g)
        groups.append(sum(hit, []) + [p])
    return groups


def draw(holes, G, greens, tees, fair):
    """out/route_proposal.png: the aerial, the generated features, and the proposed hole lines numbered."""
    import numpy as np
    import rasterio
    from PIL import Image, ImageDraw, ImageFont
    from common import cache
    src = rasterio.open(cache('naip.tif')); tr = src.transform
    xs = [x for h in holes for x, _ in h['line']]; ys = [y for h in holes for _, y in h['line']]
    e0, e1, n0, n1 = min(xs) - 80, max(xs) + 80, min(ys) - 80, max(ys) + 80
    c0, r0 = ~tr * (e0, n1); c1, r1 = ~tr * (e1, n0)
    a = src.read([1, 2, 3], window=((int(r0), int(r1)), (int(c0), int(c1))))
    im = Image.fromarray(np.moveaxis(a, 0, -1).astype(np.uint8)).convert('RGB')
    px = im.width / (e1 - e0)
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', max(14, int(9 * px)))
    X = lambda x, y: ((x - e0) * px, (n1 - y) * px)
    for q in getattr(fair, 'geoms', [fair]):
        d.polygon([X(*c) for c in q.exterior.coords], outline=(0, 255, 0))
    for q in tees:
        d.polygon([X(*c) for c in q.exterior.coords], outline=(170, 0, 255), width=2)
    for q in greens:
        d.polygon([X(*c) for c in q.exterior.coords], outline=(160, 255, 160), width=2)
    for h in holes:
        (tx, ty), (gx, gy) = h['line']
        d.line([X(tx, ty), X(gx, gy)], fill=(255, 255, 255), width=3)
        d.ellipse([X(tx, ty)[0] - 6, X(tx, ty)[1] - 6, X(tx, ty)[0] + 6, X(tx, ty)[1] + 6], fill=(255, 255, 0))
        mx, my = X((tx + gx) / 2, (ty + gy) / 2)
        d.text((mx + 4, my - 10), str(h['ref']), fill=(255, 255, 0), font=f, stroke_width=3, stroke_fill=(0, 0, 0))
    im.save(os.path.join(OUT, 'route_proposal.png'))


def main():
    src = [x for x in sys.argv[1:] if x.endswith('.json')][0]
    fz = json.load(open(src))
    start = tuple(map(float, arg('--start').split(',')))
    finish = tuple(map(float, arg('--finish', arg('--start')).split(',')))
    outline = unary_union([c['poly'] for c in osm.load()['course']]).buffer(20)
    poly = lambda k: [q for q in (Polygon(r[0], r[1:]).buffer(0) for r in fz[k]) if outline.contains(q.centroid)]
    greens = [g for g in poly('green') if g.area > 250]
    tees = poly('tee')
    fair = unary_union(poly('fair'))
    TG = clusters(tees)
    print(f'{len(greens)} greens, {len(tees)} tee boxes in {len(TG)} groups, fairway {fair.area / 1e4:.1f} ha')
    sets = sorted(course.TEES.values(), key=lambda t: sum(t[2]))
    lo_card, hi_card = sets[0][2], sets[-1][2]
    G = [g.centroid for g in greens]

    def hole_options(i):
        """Every (tee point, green, cost) for hole i: the back tee of a group, or a virtual tee."""
        lo, hi = lo_card[i] * YD * .9, hi_card[i] * YD * 1.08
        par = course.PAR[i]
        out = []
        for gi, gc in enumerate(G):
            for grp in TG:
                back = max((t.centroid for t in grp), key=lambda c: c.distance(gc))
                d = back.distance(gc)
                if d < lo * .8 or d > hi * 1.2:
                    continue
                hb = hi_card[i] * YD   # the line runs from the group's back box: it should be the back set's length
                c = max(0, abs(d - hb) - .06 * hb) / 15   # within 6 % is free, then a metre costs 1/15
                if par > 3:
                    ln = LineString([back, gc])
                    mid = LineString([ln.interpolate(.3, normalized=True), ln.interpolate(.9, normalized=True)])
                    on = mid.intersection(fair.buffer(6)).length / mid.length
                    c += 5 * (1 - on)
                out.append((back, gi, c, False))
        return out

    OPT = [hole_options(i) for i in range(18)]
    print('options per hole:', [len(o) for o in OPT])
    beams = [(0.0, (), (), Point(start), ())]   # cost, greens used (in order), tee points, where we stand, the lines so far
    for i in range(18):
        nxt = []
        for cost, used, tps, at, lines in beams:
            for tp, gi, c, _ in OPT[i]:
                if gi in used:
                    continue
                w = at.distance(tp)
                if w > MAX_WALK * (1.5 if i == 0 else 1):
                    continue
                cc = cost + c + max(0, w - FREE_WALK) / 60
                ln = LineString([tp, G[gi]])
                core = LineString([ln.interpolate(.1, normalized=True), ln.interpolate(.9, normalized=True)])
                for prev in lines:   # holes do not cross, nor share a corridor
                    if core.crosses(prev):
                        cc += CROSS
                    elif core.distance(prev) < 20 and core.buffer(20).intersection(prev).length > .3 * core.length:
                        cc += CROSS
                if i == 17:
                    cc += max(0, G[gi].distance(Point(finish)) - 250) / 60
                nxt.append((cc, used + (gi,), tps + (tp,), G[gi], lines + (core,)))
        nxt.sort(key=lambda b: b[0])
        beams = nxt[:BEAM]
        if not beams:
            sys.exit(f'no route reaches hole {i + 1}: the model may have missed its tees or green')
    best = beams[:20]
    rows = []
    for cost, used, tps, _, _ in best:
        rows.append(dict(cost=round(cost, 2), holes=[dict(ref=i + 1, par=course.PAR[i], hcp=course.HCP[i],
                                                            line=[[round(tps[i].x, 1), round(tps[i].y, 1)], [round(G[g].x, 1), round(G[g].y, 1)]],
                                                            yd=round(tps[i].distance(G[g]) / YD)) for i, g in enumerate(used)]))
    json.dump(dict(greens=[[round(c.x, 1), round(c.y, 1)] for c in G], routes=rows), open(os.path.join(OUT, 'route_proposal.json'), 'w'))
    b = rows[0]
    print('best cost', b['cost'], '; next', [r['cost'] for r in rows[1:6]])
    # how settled each hole is: in how many of the 20 best routes it is the same
    same = [sum(r['holes'][i]['line'] == b['holes'][i]['line'] for r in rows) for i in range(18)]
    for h, s in zip(b['holes'], same):
        print(f"hole {h['ref']:2d} par {h['par']}: {h['yd']:4d} yd (card {lo_card[h['ref'] - 1]}-{hi_card[h['ref'] - 1]}), same in {s}/20 best routes")
    draw(b['holes'], G, greens, tees, fair)
    if '--write' in sys.argv:
        p = os.path.join(COURSE_DIR, course.EXTRA_FILE)
        ex = json.load(open(p)) if os.path.exists(p) else {}
        ex['hole'] = [dict(ref=h['ref'], par=h['par'], hcp=h['hcp'], line=h['line']) for h in b['holes']]
        json.dump(ex, open(p, 'w'))
        print('wrote the best route into', p)


if __name__ == '__main__':
    main()
