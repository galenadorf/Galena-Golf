"""Chalet Hills Golf Club: OpenStreetMap maps only the course's outline, so its holes are A BEST GUESS worked out on 2026-12-03 from the
2025 aerial and the segmentation's greens, tees and fairways (not from a course map).

Each hole is a tee box and a green the segmentation found (~/golfseg/runs/chalet_hills/ariad_fused.json), picked so that each of the 18
full-size greens is used once (the three small 'greens' left over are tee boxes), each green lies near the next hole's tee, every par
matches the card (golfpass.com) and every line is within about 13 % of the black yardage (17 within 1 %, 1, 3, 11, 13 within 4 %). The front
nine starts east of the clubhouse and loops the south-east and east, the back nine goes round the west and north and finishes down the
west side of the lake. The line runs from the back tee box, through `via` where given (the doglegs round the lake and the long 15th), else
bent through the middle of its fairway where the straight line leaves it, to the green's middle.

out/tee_holes.json (tee boxes and greens numbered on the review sheet, review_read.py) overrides a hole's tee and green.

Writes courses/chalet_hills/extra.json (read by osm.py's EXTRA_FILE).   Run:  python chalet_holes.py --course chalet_hills
"""
import json
import os

from shapely.geometry import LineString, Polygon
from shapely.ops import nearest_points, unary_union

from common import COURSE_DIR, OUT, course

FUSED = os.path.expanduser('~/golfseg/runs/chalet_hills/ariad_fused.json')
# hole: (back tee box's middle, [bends], green's middle), local metres (the segmentation's tee and green middles)
HOLES = [
    ((47, -474), [], (421, -416)),               # 1  par 4  east along the middle fairway, beside the clubhouse's practice green
    ((419, -477), [], (92, -528)),               # 2  par 4  back west
    ((91, -590), [], (554, -500)),               # 3  par 5  east along Rawson Bridge Road
    ((579, -456), [], (491, -334)),              # 4  par 3  north, by the pond
    ((499, -289), [(336.2, -291.4), (279.0, -287.1), (227.1, -271.9)], (145, -231)),  # 5  par 4  west along the marsh (bends: fairway middle, caddy book)
    ((164, -183), [], (268, -118)),              # 6  par 3  east over the marsh pond
    ((150, -130), [(127.9, 3.7), (122.4, 70.6), (140.6, 139.1), (169.0, 202.3)], (178, 314)),  # 7  par 5  north up the east edge, a double dogleg (caddy book)
    ((23, 479), [], (-81, 186)),                 # 8  par 4  south-west among the houses
    ((-63, 24), [(28, -140)], (-74.5, -274.3)),  # 9  par 4  down the east side of the lake to the shared kidney green's east lobe
    ((-91, -498), [], (-425, -396)),             # 10 par 4  west from the clubhouse
    ((-572, -583), [], (-562, -98)),             # 11 par 5  north up the west edge
    ((-584, 45), [(-566.5, 193.6), (-557.9, 243.1), (-556.6, 292.8)], (-577, 376)),  # 12 par 4  north again, between the ponds (caddy book)
    ((-511, 519), [], (-316, 550)),              # 13 par 3  east along the north edge
    ((-160, 576), [], (169, 538)),               # 14 par 4  east to the green in the pond
    ((58, 463), [(-150, 520)], (-462, 469)),     # 15 par 5  back west along the long north fairway
    ((-510, 428), [], (-247, 183)),              # 16 par 4  south-east
    ((-22, -13), [], (-149, -2)),                # 17 par 3  to the island green
    ((-177, 90), [(-224.1, -29.5), (-250.0, -88.3), (-245.3, -162.8), (-208.1, -215.3)], (-110.1, -274.2)),  # 18 par 5  over the lake's north-west arm, down the west side to the kidney's west lobe (back tee west of 17's: the scorecard's route map)
]


def main():
    fz = json.load(open(FUSED))
    fair = unary_union([Polygon(r[0], r[1:]).buffer(0) for r in fz['fair']])
    th = {}
    tp = os.path.join(OUT, 'tee_holes.json')   # tee boxes and greens numbered on the review sheet (review_read.py): they win over HOLES
    if os.path.exists(tp):
        th = {int(k): v for k, v in json.load(open(tp)).items()}
    out = []
    for i, (tee, via, g) in enumerate(HOLES):
        if i + 1 in th:
            h = th[i + 1]
            g2 = tuple(h['green']) if h.get('green') else g
            tee2 = max((tuple(t) for t in h['tees']), key=lambda t: (t[0] - g2[0]) ** 2 + (t[1] - g2[1]) ** 2) if h.get('tees') else tee
            if (tee2, g2) != (tee, g):   # a new tee or green: the old bends no longer apply, unless only the tee moved (under 60 m)
                near = g2 == g and ((tee2[0] - tee[0]) ** 2 + (tee2[1] - tee[1]) ** 2) ** .5 < 60
                tee, g, via = tee2, g2, (via if near else [])
                print(f'hole {i + 1}: tee {tee}, green {g} from the review sheet')
        line = [tee] + list(via)
        if course.PAR[i] > 3 and not via:   # bend through the fairway where the straight line leaves it
            st = LineString([tee, g])
            mid = st.interpolate(.55, normalized=True)
            f = [p for p in getattr(fair, 'geoms', [fair]) if p.distance(st) < 25]
            if f and not any(p.contains(mid) for p in f):
                q = nearest_points(unary_union(f), mid)[0]
                if q.distance(mid) > 8:
                    line.append((q.x, q.y))
        line.append(g)
        ln = LineString(line)
        out.append(dict(ref=i + 1, par=course.PAR[i], hcp=course.HCP[i], line=[[round(x, 1), round(y, 1)] for x, y in line]))
        print(f'hole {i + 1:2d} par {course.PAR[i]}: line {ln.length / .9144:4.0f} yd, card black {course.TEES["black"][2][i]} yd')
    p = os.path.join(COURSE_DIR, 'extra.json')
    json.dump(dict(hole=out), open(p, 'w'))
    print('wrote', p)


if __name__ == '__main__':
    main()
