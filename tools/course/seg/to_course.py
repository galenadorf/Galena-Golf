"""Write a fused segmentation (fuse.py's *_fused.json) into a course's out/ as the painted layers build.py reads in place of OSM's:
fairways_painted.json, greens_painted.json, tees_painted.json, bunkers_painted.json, water_painted.json (lists of GeoJSON polygons, local metres).

    python seg/to_course.py --course <key> <fused.json> [--keep-osm-tees] [--force]

A generated green over GREEN_REACH m from every OSM hole line's end becomes a tee box (the model takes some tees for greens), and a
generated tee box over TEE_REACH m from the first TEE_ALONG m of every hole line is dropped (dark patches in the rough).
--keep-osm-tees: an OSM tee box that no generated box overlaps is kept as well (the model misses many tees: Briar Leaf found none).
Water under MIN_WATER m2 is dropped (swimming pools among the houses: Chalet Hills), and so is any water area within 15 m of a point of
course.NOT_WATER = [(e, n)] (dark asphalt the aerial's water test takes for a pond: Chalet Hills' car park).
Refuses to overwrite a painted file already in out/ unless --force (a hand-painted layer is the source of truth; never lose one).
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from shapely.geometry import Point, Polygon, mapping  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

import osm  # noqa: E402
from common import OUT, course  # noqa: E402

FILES = dict(fair='fairways_painted.json', green='greens_painted.json', tee='tees_painted.json', sand='bunkers_painted.json', water='water_painted.json')

GREEN_REACH = 25   # m
TEE_ALONG, TEE_REACH = 150, 35   # m
MIN_WATER = 150   # m2


def main():
    a = sys.argv[1:]
    src = [x for x in a if x.endswith('.json')][0]
    fz = json.load(open(src))
    for k, name in FILES.items():
        p = os.path.join(OUT, name)
        if os.path.exists(p) and '--force' not in a:
            sys.exit(f'{p} exists: not overwritten (--force to replace it)')
    G = {k: [Polygon(r[0], r[1:]).buffer(0) for r in fz[k]] for k in FILES}
    ends = [Point(h['line'].coords[-1]) for h in osm.load()['hole']]   # a 'green' far from every hole's end is a tee box the model took for a green (Chalet Hills 7)
    fake = [g for g in G['green'] if min(g.distance(e) for e in ends) > GREEN_REACH]
    G['green'] = [g for g in G['green'] if g not in fake]
    G['tee'] += fake
    print(f'{len(fake)} greens more than {GREEN_REACH} m from every hole line\'s end made tee boxes', [tuple(round(c) for c in g.centroid.coords[0]) for g in fake])
    from shapely.ops import substring
    starts = unary_union([substring(h['line'], 0, TEE_ALONG) for h in osm.load()['hole']])   # every hole's first TEE_ALONG m
    off = [t for t in G['tee'] if t.distance(starts) > TEE_REACH]   # a 'tee box' nowhere near the start of a hole: a dark patch in the rough (Chalet Hills 6)
    G['tee'] = [t for t in G['tee'] if t not in off]
    print(f'{len(off)} tee boxes over {TEE_REACH} m from the first {TEE_ALONG} m of every hole line dropped', [tuple(round(c) for c in t.centroid.coords[0]) for t in off])
    nw = [Point(p) for p in getattr(course, 'NOT_WATER', [])]
    wet = [w for w in G['water'] if w.area >= MIN_WATER and not any(w.distance(p) < 15 for p in nw)]
    print(f'{len(G["water"]) - len(wet)} water areas under {MIN_WATER} m2 or on a NOT_WATER point dropped')
    G['water'] = wet
    if '--keep-osm-tees' in a:
        gu = unary_union(G['tee']) if G['tee'] else Polygon()
        osm_tees = [t['poly'] for t in osm.load()['tee']]
        extra = [t for t in osm_tees if not t.intersects(gu)]
        G['tee'] += extra
        print(f'{len(extra)} OSM tee boxes kept where no generated box is')
    for k, name in FILES.items():
        json.dump([mapping(g) for g in G[k] if not g.is_empty], open(os.path.join(OUT, name), 'w'))
        print(f'{name}: {len(G[k])} areas, {sum(g.area for g in G[k]) / 1e4:.2f} ha')


if __name__ == '__main__':
    main()
