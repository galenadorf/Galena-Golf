"""Cart paths from OSM's path lines, matched to the aerial (Lacoma Blue, 2026-12-15: its cart paths are pale tan gravel tracks, mapped in OSM
as highway=path, roughly and in pieces). One connected network, no gaps:

  1. a path likelihood on the 0.5 m four-band aerial: red about equal to green, low NDVI, bright; only strips under ~5 m across (a white top-hat),
     never on a green, tee, bunker, pond or building
  2. every OSM highway=path / footway line inside the course is slid sideways onto the track the aerial shows (each metre of it looks up to SNAP m
     either side; the offsets are median-filtered and smoothed along the line; where the aerial shows nothing, under trees, the line keeps the
     offset of its visible stretches either side)
  3. clear tracks the aerial shows that OSM lacks (a line at least MIN_NEW m long, under 4.5 m wide, away from roads and parking) are added
  4. the pieces are joined into one network, the cheapest piece first, each by the least-cost route to the network over the aerial (cheap along a
     visible track, dear over grass, never over greens, tees, bunkers, ponds or buildings); then a dead end within GAP m of another path is joined to it
  5. each line is smoothed along its length and drawn PATH_W wide with round ends; the union is closed 0.8 m (junctions rounded)

  cartpaths_snap.py --course lacoma_blue [--write]
Writes out/cartpaths.json (build.py takes it in place of OSM's paths), out/cartpaths_lines.json (the centre lines, with where each came from) and
out/cartpaths_snap.png (the aerial with OSM's lines in red, the result in yellow, the joins in cyan) to check it on. Without --write only the picture.
"""
import json
import os
import sys

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from rasterio import features as rf
from scipy import ndimage as ndi
from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import unary_union
from skimage.graph import MCP_Geometric
from skimage.morphology import disk, skeletonize, white_tophat

from cartpaths_edit import PATH_W
from cartpaths_read import smooth_line, trace
from common import OUT, cache, to_local

SNAP = 8.0       # m either side of an OSM line searched for the track
THR = .12        # path likelihood that counts as a track
MIN_NEW = 30.0   # m: the shortest unmapped track added
GAP = 15.0       # m: a dead end this close to another path is joined to it
RG = 1.0         # m per cell of the routing grid


def likelihood():
    with rasterio.open(cache('naip.tif')) as s:
        a = s.read().astype(np.float32); T = s.transform
    R, G, B, N = a
    nd = (N - R) / (N + R + 1); br = (R + G + B) / 3
    p = np.clip(((R - G) + 10) / 12, 0, 1) * np.clip((.06 - nd) / .1, 0, 1) * np.clip((br - 110) / 30, 0, 1)
    p = ndi.gaussian_filter(p, .6)
    return ndi.gaussian_filter(white_tophat(p, disk(5)), 1.0), T, a


def to_px(T, x, y):
    return (np.asarray(x) - T.c) / T.a, (np.asarray(y) - T.f) / T.e


def snap(line, th, T):
    """The line slid sideways onto the track: [(e, n)], and the share of it the aerial saw."""
    L = line.length
    if L < 2:
        return list(line.coords), 0.0
    d = np.r_[np.arange(0, L, 1.0), L]
    P = np.array([line.interpolate(t).coords[0] for t in d])
    tg = np.gradient(ndi.gaussian_filter1d(P, 3, axis=0, mode='nearest'), axis=0)
    tg /= np.hypot(*tg.T)[:, None] + 1e-9
    nrm = np.c_[-tg[:, 1], tg[:, 0]]
    offs = np.arange(-SNAP, SNAP + .01, .5)
    Q = P[:, None, :] + offs[None, :, None] * nrm[:, None, :]
    cx, cy = to_px(T, Q[..., 0], Q[..., 1])
    v = ndi.map_coordinates(th, [cy.ravel(), cx.ravel()], order=1, mode='constant').reshape(Q.shape[:2])
    v = v - .004 * np.abs(offs)[None, :]   # of two tracks, the nearer
    best = offs[np.argmax(v, 1)]
    ok = v.max(1) > THR
    o = np.full(len(d), np.nan); o[ok] = best[ok]
    if ok.sum() < 3:
        return list(line.coords), ok.mean()
    med = np.array([np.nanmedian(o[max(0, i - 7):i + 8]) if np.isfinite(o[max(0, i - 7):i + 8]).any() else np.nan for i in range(len(o))])
    idx = np.arange(len(o)); f = np.isfinite(med)
    med = np.interp(idx, idx[f], med[f])
    med = ndi.gaussian_filter1d(med, 4, mode='nearest')
    return [tuple(p) for p in P + med[:, None] * nrm], ok.mean()


def main():
    write = '--write' in sys.argv
    dbg = '--debug' in sys.argv
    import hole_images as HI
    from common import KEY
    rd = HI.load_course(KEY)[0]; F = rd['feat']
    bound = shape(json.load(open(os.path.join(OUT, 'boundary_final.json'))))
    th, T, a = likelihood()
    H, W = th.shape
    els = json.load(open(cache('osm.json')))['elements']
    nodes = {e['id']: to_local(e['lon'], e['lat']) for e in els if e['type'] == 'node'}
    way = lambda e: [nodes[i] for i in e['nodes'] if i in nodes]
    osm_lines, roads, lots, bldg = [], [], [], []
    for e in els:
        t = e.get('tags', {})
        if e['type'] != 'way' or len(way(e)) < 2:
            continue
        c = way(e)
        if t.get('highway') in ('path', 'footway'):
            g = LineString(c).intersection(bound.buffer(10))
            osm_lines += [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'LineString' and q.length > 3]
        elif t.get('highway'):
            roads.append(LineString(c))
        elif t.get('amenity') == 'parking' and len(c) > 3:
            lots.append(shape(dict(type='Polygon', coordinates=[c])).buffer(0))
        elif 'building' in t and len(c) > 3:
            bldg.append(shape(dict(type='Polygon', coordinates=[c])).buffer(0))
    keep_off = [HI.poly_geom(p) for k in ('green', 'tee', 'sand', 'water') for p in HI.dec_polys(F.get(k, ''))] + bldg
    forbid = unary_union([g.buffer(.6) for g in keep_off])
    print(f'{len(osm_lines)} OSM path lines inside the course, {sum(g.length for g in osm_lines):.0f} m')

    # 2. OSM's lines onto the tracks
    lines, seen = [], []
    for g in osm_lines:
        pts, sh = snap(g, th, T)
        seen.append(sh)
        cut = LineString(pts).difference(forbid.buffer(1.2))   # across a tee, green, bunker, pond or building: cut, and the join step goes round
        lines += [dict(p=list(q.coords), src='osm') for q in getattr(cut, 'geoms', [cut]) if q.geom_type == 'LineString' and q.length > 3]
    print(f'OSM lines snapped: the aerial shows a track along {np.average(seen, weights=[g.length for g in osm_lines]) * 100:.0f} % of their length')

    # 3. tracks OSM lacks
    near = rf.rasterize([(LineString(q['p']).buffer(6), 1) for q in lines] + [(r.buffer(6), 1) for r in roads] + [(q.buffer(4), 1) for q in lots]
                        + [(forbid.buffer(1), 1)], out_shape=(H, W), transform=T).astype(bool)
    inside = rf.rasterize([(bound.buffer(-2), 1)], out_shape=(H, W), transform=T).astype(bool)
    m = ndi.binary_closing(th > .2, structure=disk(1)) & inside & ~near
    lab, n = ndi.label(m, structure=np.ones((3, 3)))
    area = ndi.sum(m, lab, range(1, n + 1))
    sk = skeletonize(m)
    slen = ndi.sum(sk, lab, range(1, n + 1))
    res = T.a
    good = [i + 1 for i in range(n) if slen[i] * res >= MIN_NEW and area[i] * res * res / max(slen[i] * res, 1) <= 4.5]
    sk &= np.isin(lab, good)
    fr = dict(e0=T.c, n1=T.f, res=res)
    added = 0
    for pts, _, _ in trace(sk, fr)[0]:
        if len(pts) > 1 and LineString(pts).length >= 10:
            lines.append(dict(p=[tuple(q) for q in smooth_line(pts)], src='aerial')); added += 1
    print(f'{added} tracks the aerial shows and OSM lacks added ({sum(LineString(q["p"]).length for q in lines if q["src"] == "aerial"):.0f} m)')

    # 4. one network: the routing grid (RG m), cheap on a visible track, dear on grass, closed over greens, tees, bunkers, ponds, buildings
    e0, n0, e1, n1 = bound.buffer(20).bounds
    gw, gh = int((e1 - e0) / RG), int((n1 - n0) / RG)
    from rasterio.transform import from_origin
    GT = from_origin(e0, n1, RG, RG)
    gx, gy = np.meshgrid(e0 + (np.arange(gw) + .5) * RG, n1 - (np.arange(gh) + .5) * RG)
    px, py = to_px(T, gx, gy)
    tv = ndi.map_coordinates(ndi.maximum_filter(th, 3), [py.ravel(), px.ravel()], order=1).reshape(gh, gw)
    cost = 4.0 - 3.6 * np.clip((tv - .1) / .2, 0, 1)   # a faint dry patch is grass: only a clear track is cheap
    fairs = unary_union([HI.poly_geom(p) for p in HI.dec_polys(F.get('fair', ''))])
    cost[rf.rasterize([(fairs, 1)], out_shape=(gh, gw), transform=GT).astype(bool)] *= 2.5   # across a fairway if it must, not along it
    with rasterio.open(cache('chm.tif')) as s:   # through the woods only where nothing else goes
        cz = s.read(1)
        cx, cy = (gx - s.transform.c) / s.transform.a, (gy - s.transform.f) / s.transform.e
        canopy = ndi.map_coordinates(np.nan_to_num(cz), [cy.ravel(), cx.ravel()], order=0).reshape(gh, gw) > 3
    cost[canopy & (tv < .2)] *= 2
    greens = unary_union([HI.poly_geom(p) for p in HI.dec_polys(F.get('green', ''))])
    cost[rf.rasterize([(forbid.buffer(1.5), 1), (greens.buffer(4), 1)], out_shape=(gh, gw), transform=GT).astype(bool)] = 400   # joins keep off greens' collars
    cost[~rf.rasterize([(bound, 1)], out_shape=(gh, gw), transform=GT).astype(bool)] = 40
    cell = lambda x, y: (int((n1 - y) / RG), int((x - e0) / RG))

    def pieces():
        geo = [LineString(q['p']) for q in lines]
        par = list(range(len(geo)))
        def f(i):
            while par[i] != i:
                par[i] = par[par[i]]; i = par[i]
            return i
        for i in range(len(geo)):
            for j in range(i + 1, len(geo)):
                if geo[i].distance(geo[j]) < 1.0:
                    par[f(i)] = f(j)
        g = {}
        for i in range(len(geo)):
            g.setdefault(f(i), []).append(i)
        return sorted(g.values(), key=lambda p: -sum(geo[i].length for i in p))

    def cells(idx):
        out = set()
        for i in idx:
            g = LineString(lines[i]['p'])
            for t in np.arange(0, g.length + .01, RG / 2):
                r, c = cell(*g.interpolate(t).coords[0])
                if 0 <= r < gh and 0 <= c < gw:
                    out.add((r, c))
        return list(out)

    def route(tb):
        pts = [(e0 + (c + .5) * RG, n1 - (r + .5) * RG) for r, c in tb]
        return [tuple(q) for q in smooth_line(pts, sigma=5)] if len(pts) > 2 else pts

    joins = 0
    while True:
        P = pieces()
        if len(P) < 2:
            break
        mcp = MCP_Geometric(cost)
        dist, _ = mcp.find_costs(cells(P[0]))
        best = None
        for p in P[1:]:
            cs = cells(p)
            k = min(cs, key=lambda q: dist[q])
            if best is None or dist[k] < best[0]:
                best = (dist[k], k)
        lines.append(dict(p=route(mcp.traceback(best[1])), src='join')); joins += 1
    # dead ends close to another path: joined (a gap, not an end)
    geo = [LineString(q['p']) for q in lines]
    gaps = 0
    for i, g in enumerate(list(geo)):
        for end in (Point(g.coords[0]), Point(g.coords[-1])):
            if any(o.distance(end) < 1.0 for j, o in enumerate(geo) if j != i):
                continue
            others = [(o.distance(end), j) for j, o in enumerate(geo) if j != i and o.distance(end) < GAP]
            if not others or g.length < 2 * min(others)[0]:
                continue
            o = geo[min(others)[1]]
            q = o.interpolate(o.project(end))
            seg = LineString([end, q])
            if seg.intersects(forbid):
                continue
            lines.append(dict(p=list(seg.coords), src='gap')); geo.append(seg); gaps += 1
    print(f'{joins} joins made the pieces one network; {gaps} gaps between a dead end and a path closed')

    # 5. drawn PATH_W wide
    polys = [LineString(q['p']).buffer(PATH_W / 2, cap_style=1, join_style=1) for q in lines if len(q['p']) > 1]
    u = unary_union(polys).buffer(.8, quad_segs=8).buffer(-.8, quad_segs=8).difference(forbid.buffer(-.3)).difference(greens.buffer(1.9)).simplify(.05)   # clear of fringe + collar
    out = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area > 2]
    if dbg:
        for q in sorted([q for q in lines if q['src'] in ('join', 'gap')], key=lambda q: -LineString(q['p']).length)[:12]:
            g = LineString(q['p']); c = g.centroid
            print(f"  {q['src']} {g.length:.0f} m at E{c.x:.0f} N{c.y:.0f}")
        for g in out:
            print(f'  piece E{g.centroid.x:.0f} N{g.centroid.y:.0f} {g.area:.0f} m2')
        for q in lines:
            x = LineString(q['p']).intersection(forbid.buffer(-.3))
            if not x.is_empty:
                print(f"  {q['src']} line crosses a green/tee/bunker/pond/building for {x.length:.1f} m near E{x.centroid.x:.0f} N{x.centroid.y:.0f}")
    tot = sum(LineString(q['p']).length for q in lines)
    print(f'network: {len(out)} piece(s), {tot:.0f} m of centre line, {sum(g.area for g in out):.0f} m2')

    # the picture to check it on
    bx0, by0 = to_px(T, *bound.buffer(30).bounds[:2]); bx1, by1 = to_px(T, *bound.buffer(30).bounds[2:])
    x0, x1, y0, y1 = int(bx0), int(bx1), int(by1), int(by0)
    rgb = a[:3].transpose(1, 2, 0)[y0:y1, x0:x1]
    lo, hi = np.percentile(rgb, 1), np.percentile(rgb, 99.5)
    im = Image.fromarray(np.clip((rgb - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8)).resize(((x1 - x0) * 2, (y1 - y0) * 2), Image.LANCZOS)
    d = ImageDraw.Draw(im, 'RGBA')
    pp = lambda q: [((x - T.c) / T.a * 2 - x0 * 2, (y - T.f) / T.e * 2 - y0 * 2) for x, y in q]
    for g in out:   # a loop's inside is not path: fill the outline, then put the aerial back in its holes
        d.polygon(pp(g.exterior.coords), fill=(255, 230, 0, 110), outline=(255, 230, 0, 255))
    base = Image.fromarray(np.clip((rgb - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8)).resize(im.size, Image.LANCZOS)
    for g in out:
        for r in g.interiors:
            mk = Image.new('L', im.size, 0); ImageDraw.Draw(mk).polygon(pp(r.coords), fill=255)
            im.paste(base, (0, 0), mk)
    d = ImageDraw.Draw(im, 'RGBA')
    for g in out:
        for r in g.interiors:
            d.line(pp(r.coords), fill=(255, 230, 0, 255), width=1)
    for g in osm_lines:
        d.line(pp(g.coords), fill=(255, 0, 0, 255), width=2)
    for q in lines:
        if q['src'] in ('join', 'gap'):
            d.line(pp(q['p']), fill=(0, 255, 255, 255), width=3)
    im.save(os.path.join(OUT, 'cartpaths_snap.png'))
    print('out/cartpaths_snap.png', im.size, '(red OSM, yellow the paths, cyan the joins)')
    if write:
        json.dump([mapping(g) for g in out], open(os.path.join(OUT, 'cartpaths.json'), 'w'))
        json.dump([dict(src=q['src'], line=[[round(x, 2), round(y, 2)] for x, y in q['p']]) for q in lines], open(os.path.join(OUT, 'cartpaths_lines.json'), 'w'))
        print('written out/cartpaths.json and out/cartpaths_lines.json - now run build.py and install.py')


if __name__ == '__main__':
    main()
