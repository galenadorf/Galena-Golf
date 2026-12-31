"""Build the game's course data for the course picked (--course <key>, see common.py) from its cached sources.

  out/rd_<key>.js   `const RD_<KEY> = {...};` and `const GREEN_ALTI_<KEY> = {...};`, which install.py puts into the game

The shapes follow RD_GCCB (see the REAL COURSE section of index.html): east/north metres around `origin`, polygons and
lines delta-coded in decimetres as little-endian int16 base64, the terrain as a coarse grid (`dem`) plus a 2 m relief
layer (`relief`) holding what the coarse grid can't (the mounds), and each green's own 1.5 m elevation lattice.
"""
import base64
import json
import math
import random
import os

import numpy as np
import rasterio
from scipy import ndimage as ndi
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box, mapping, shape
from shapely.ops import linemerge, nearest_points, substring, unary_union
from shapely.prepared import prep

import osm
import practice_read
from common import ALTI_VAR, DETAIL, NAME, ORIGIN, OUT, RD_JS, RD_VAR, YD, cache, course, tee_rect, to_local

card = course   # the scorecard: PAR, HCP, TEES, MARKERS
DEM_RES, DEM_AREA = 15, course.DEM_AREA
Z_DEM = Z_ALTI = float(getattr(course, 'Z0', 200))   # metres the dem and the green lattices are stored above (course.Z0; the engine's z0 in courses.json must be the same)
RELIEF_RES = 2


def b64i16(a):
    a = np.asarray(a)
    assert a.min() >= -32768 and a.max() <= 32767, (a.min(), a.max())
    return base64.b64encode(a.astype('<i2').tobytes()).decode()


def rings_of(p):
    for g in getattr(p, 'geoms', [p]):
        if g.is_empty:
            continue
        yield [list(g.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in g.interiors]


def enc_polys(polys):
    """count, then per polygon its rings (count), each ring: npoints, then dx, dy in decimetres."""
    out, items = [], []
    for p in polys:
        for rings in rings_of(p):
            items.append(rings)
    out.append(len(items))
    for rings in items:
        out.append(len(rings))
        for r in rings:
            out.append(len(r))
            x = y = 0
            for e, n in r:
                qe, qn = int(round(e * 10)), int(round(n * 10))
                out += [qe - x, qn - y]
                x, y = qe, qn
    return b64i16(out)


def enc_lines(lines):
    out = [len(lines)]
    for L in lines:
        c = list(L.coords)
        out.append(len(c))
        x = y = 0
        for e, n in c:
            qe, qn = int(round(e * 10)), int(round(n * 10))
            out += [qe - x, qn - y]
            x, y = qe, qn
    return b64i16(out)


# ---- terrain -------------------------------------------------------------------------------------------------------
def read(path):
    with rasterio.open(path) as s:
        return s.read(1), s.transform


def sample(arr, tr, e, n, order=1):
    """Bilinear sample of a north-up raster at local e, n (arrays)."""
    c, r = ~tr * (np.asarray(e), np.asarray(n))
    return ndi.map_coordinates(arr, [r - .5, c - .5], order=order, mode='nearest')


def catmull(Z, nx, ny, fx, fy):
    """The game's demZ (Catmull-Rom over the grid), vectorised; fx, fy in grid units, inside the grid."""
    fx = np.clip(fx, 0, nx - 1.0001)
    fy = np.clip(fy, 0, ny - 1.0001)
    ix, iy = fx.astype(int), fy.astype(int)
    tx, ty = fx - ix, fy - iy

    def w(t):
        t2, t3 = t * t, t * t * t
        return [(-t3 + 2 * t2 - t) * .5, (3 * t3 - 5 * t2 + 2) * .5, (-3 * t3 + 4 * t2 + t) * .5, (t3 - t2) * .5]
    wx, wy = w(tx), w(ty)
    z = 0
    for j in range(4):
        yy = np.clip(iy + j - 1, 0, ny - 1)
        row = 0
        for i in range(4):
            xx = np.clip(ix + i - 1, 0, nx - 1)
            row = row + wx[i] * Z[yy, xx]
        z = z + wy[j] * row
    return z


def build_dem():
    """The coarse grid: 15 m cells from the 10 m wide DEM (rows from south to north), plus a function evaluating it as the game does."""
    wide, trw = read(cache('dem_wide.tif'))
    e0, n0, e1, n1 = DEM_AREA
    nx, ny = int((e1 - e0) / DEM_RES) + 1, int((n1 - n0) / DEM_RES) + 1
    E, N = np.meshgrid(e0 + np.arange(nx) * DEM_RES, n0 + np.arange(ny) * DEM_RES)
    # a light pre-filter so the 15 m samples stand for their cell, not a single 10 m pixel
    Z = sample(ndi.gaussian_filter(wide, .6), trw, E, N)
    q = np.round((Z - Z_DEM) * 100).astype(int)
    Zq = Z_DEM + q / 100
    dem = dict(e0=float(e0), n0=float(n0), de=float(DEM_RES), dn=float(DEM_RES), nx=nx, ny=ny, zb=Z_DEM, data=b64i16(q.ravel()))
    demZ = lambda e, n: catmull(Zq, nx, ny, (np.asarray(e) - e0) / DEM_RES, (np.asarray(n) - n0) / DEM_RES)
    return dem, demZ


def build_relief(demZ, area, inside=None, water=None):
    """What the 1 m terrain holds beyond the coarse grid, on 2 m cells: one signed byte per cell in 5 cm steps, zero runs as (0, count).
    water (course.RELIEF_OFF_WATER: both Eagle Ridge courses): the ponds and creek pieces, where the relief is left off (faded in from 3 to 6 m
    out, the banks the game digs), so a nearly flat shore (a lake the DEM holds as one flat surface) is not edged in 2 m steps."""
    d1, tr1 = read(cache('dem1m.tif'))
    d1 = ndi.gaussian_filter(d1, .8)
    e0, n0, e1, n1 = [round(v / RELIEF_RES) * RELIEF_RES for v in area]
    w, h = int((e1 - e0) / RELIEF_RES), int((n1 - n0) / RELIEF_RES)
    E, N = np.meshgrid(e0 + (np.arange(w) + .5) * RELIEF_RES, n0 + (np.arange(h) + .5) * RELIEF_RES)
    r = sample(d1, tr1, E, N) - demZ(E, N)
    if water is not None and not water.is_empty:
        from rasterio import features as rfeat
        from rasterio.transform import from_origin
        wm = rfeat.rasterize([(water, 1)], out_shape=(h, w), transform=from_origin(e0, n1, RELIEF_RES, RELIEF_RES), dtype='uint8')[::-1]
        t = np.clip((ndi.distance_transform_edt(wm == 0) * RELIEF_RES - 3) / 3, 0, 1)
        r = r * t * t * (3 - 2 * t)
    q = np.clip(np.round(r * 20), -127, 127).astype(int).ravel()
    q[np.abs(q) <= 2] = 0  # within 10 cm of the coarse grid: nothing to add
    if inside is not None:  # only on and just around the course
        from rasterio import features as rfeat
        from rasterio.transform import from_origin
        m = rfeat.rasterize([(inside, 1)], out_shape=(h, w), transform=from_origin(e0, n1, RELIEF_RES, RELIEF_RES), dtype='uint8')[::-1]
        q[m.ravel() == 0] = 0
    out = bytearray()
    k = 0
    while k < len(q):
        if q[k] == 0:
            run = 0
            while k < len(q) and q[k] == 0 and run < 255:
                run += 1
                k += 1
            out += bytes([0, run])
        else:
            out.append(q[k] & 255)
            k += 1
    print(f'relief {w}x{h} cells, {np.mean(q != 0):.0%} non-zero, max |r| {np.abs(r).max():.1f} m, {len(out) / 1024:.0f} KB')
    return dict(e0=float(e0), n0=float(n0), res=RELIEF_RES, w=w, h=h, b8=1, d=base64.b64encode(bytes(out)).decode())


def green_alti(green_poly, s=1.5):
    d1, tr1 = read(cache('dem1m.tif'))
    e0, n0, e1, n1 = green_poly.buffer(6).bounds
    nx, ny = int(math.ceil((e1 - e0) / s)) + 1, int(math.ceil((n1 - n0) / s)) + 1
    E, N = np.meshgrid(e0 + np.arange(nx) * s, n0 + np.arange(ny) * s)
    z = sample(ndi.gaussian_filter(d1, .5), tr1, E, N)
    return dict(e0=round(e0, 1), n0=round(n0, 1), s=s, nx=nx, ny=ny, z=[int(v) for v in np.round((z.ravel() - Z_ALTI) * 100)])


# ---- holes ---------------------------------------------------------------------------------------------------------
def point_at_remaining(L, D):
    """The point on (or behind the start of) hole line L that leaves D metres to its end."""
    s = L.length - D
    if s >= 0:
        return L.interpolate(s)
    (x0, y0), (x1, y1) = L.coords[0], L.coords[1]
    l = math.hypot(x1 - x0, y1 - y0)
    return Point(x0 - (x1 - x0) / l * -s, y0 - (y1 - y0) / l * -s)


def hole_dir(L, reach=110.0):
    """The way a hole plays off its tee, a unit vector (east, north): from the start of the hole's line to the point `reach` m along it (down the fairway)."""
    a, b = L.interpolate(0), L.interpolate(min(L.length, reach))
    d = math.hypot(b.x - a.x, b.y - a.y) or 1
    return ((b.x - a.x) / d, (b.y - a.y) / d)


def tee_face(poly, u):
    """A tee box turned to face down its hole: a rectangle keeps its size, its edges now parallel and square to `u` (the side that was nearer
    the line of play stays the depth); any other shape is turned about its centre by the smallest turn that lines its long axis up with u or across it."""
    from shapely import affinity
    from shapely.geometry import Polygon
    c = poly.centroid
    P = list(poly.exterior.coords)
    if len(P) == 5:
        e0 = (P[1][0] - P[0][0], P[1][1] - P[0][1]); e1 = (P[2][0] - P[1][0], P[2][1] - P[1][1])
        l0, l1 = math.hypot(*e0), math.hypot(*e1)
        d0 = abs(e0[0] * u[0] + e0[1] * u[1]) / (l0 or 1)   # how much edge 0 runs along the hole
        along, across = (l0, l1) if d0 > .7071 else (l1, l0)
        n = (-u[1], u[0])
        a, b = along / 2, across / 2
        return Polygon([(c.x - u[0] * a - n[0] * b, c.y - u[1] * a - n[1] * b), (c.x + u[0] * a - n[0] * b, c.y + u[1] * a - n[1] * b),
                        (c.x + u[0] * a + n[0] * b, c.y + u[1] * a + n[1] * b), (c.x - u[0] * a + n[0] * b, c.y - u[1] * a + n[1] * b)])
    mr = poly.minimum_rotated_rectangle; Q = list(mr.exterior.coords)
    ang = math.atan2(Q[1][1] - Q[0][1], Q[1][0] - Q[0][0]); want = math.atan2(u[1], u[0])
    turn = (want - ang + math.pi / 4) % (math.pi / 2) - math.pi / 4
    return affinity.rotate(poly, math.degrees(turn), origin=(c.x, c.y))


def snap_to_tee(p, tees, L=None, hw=2.6, max_d=40, min_hw=.8, across=None):
    """Move a tee-set position into a tee box so that the two markers beside it (hw m either side, square to the line to the green)
    are inside the box too: the nearest box to p that is close to the hole line, and in it the nearest point whose markers sit at least
    .4 m inside. A box too narrow for the gap gets a smaller gap (down to min_hw). Returns the point and the marker half-gap used."""
    from shapely.ops import nearest_points
    cand = [t for t in tees if t.distance(p) <= max_d and (L is None or t.distance(L) < 25)] or tees
    best = min(cand, key=lambda t: t.distance(p))
    tgt = Point(L.coords[-1]) if L is not None else None
    core = best.buffer(-.4)

    def fits(q, w):
        if tgt is None:
            return core.contains(q)
        if across:   # (course.TEE_FACE: the markers stand along the tee box's own front edge)
            ox, oy = across[0] * w, across[1] * w
        else:
            dx, dy = tgt.x - q.x, tgt.y - q.y
            dl = math.hypot(dx, dy) or 1
            ox, oy = -dy / dl * w, dx / dl * w
        return core.contains(q) and core.contains(Point(q.x + ox, q.y + oy)) and core.contains(Point(q.x - ox, q.y - oy))
    x0, y0, x1, y1 = best.bounds
    grid = [Point(x, y) for x in np.arange(x0, x1, .25) for y in np.arange(y0, y1, .25)]
    w = hw
    while w >= min_hw - 1e-9:
        if fits(p, w):
            return p, w
        ok = [q for q in grid if fits(q, w)]
        if ok:
            return min(ok, key=lambda q: q.distance(p)), w
        w -= .2
    inner = best.buffer(-.5) if best.buffer(-.5).area > 1 else best
    return nearest_points(inner, p)[0], min_hw


def describe(h, demZ1, greens_near, F, fair):
    """A one-line note like GCCB's: elevation change, water, bunkers by the green and in the fairway."""
    tee, gr = h['tee'], h['green']
    dz = demZ1(*gr) - demZ1(*tee)
    bits = []
    ft = dz / .3048
    if abs(ft) >= 6:
        bits.append(f'Plays {abs(ft):.0f} ft {"uphill" if ft > 0 else "downhill"}')
    L = h['L']
    corridor = L.buffer(22)
    wat = [w['poly'] for w in F['water'] if w['poly'].intersects(corridor)]
    if wat:
        side = []
        for w in wat:
            c = w.centroid
            s = L.project(c)
            p = L.interpolate(s)
            q = L.interpolate(min(L.length, s + 1))
            cross = (q.x - p.x) * (c.y - p.y) - (q.y - p.y) * (c.x - p.x)
            side.append('left' if cross > 0 else 'right')
        bits.append('water ' + ('and '.join(sorted(set(side)))) if len(set(side)) == 1 else 'water both sides')
    g = Point(gr)
    gb = sum(1 for b in F['bunker'] if b['poly'].distance(g) < 30)
    fb = sum(1 for b in F['bunker'] if b['poly'].distance(g) >= 30 and b['poly'].intersects(corridor))
    if fb:
        bits.append(f'{fb} fairway bunker{"s" if fb > 1 else ""}' if fb > 1 else 'a fairway bunker')
    if gb:
        bits.append(f'{gb} bunkers by the green' if gb > 1 else 'a bunker by the green')
    if h['par'] > 3:
        bits.append('mounds line the fairway')
    return ' · '.join(bits) if bits else 'Native grass all round'


PIN_SHEETS = None
_pj = os.path.join(os.path.dirname(os.path.abspath(course.__file__)), 'pins.json')
if os.path.exists(_pj):
    PIN_SHEETS = json.load(open(_pj))   # courses/<key>/pins.json beside course.py: four hole-location sheets (Augusta)


GREEN_LOBES = getattr(course, 'GREEN_LOBES', {})   # {hole: (e, n)}: holes that share a green (Chalet Hills 9 and 18): each ends on, and pins round, its own lobe
LOBE_R = 11.0   # m: a lobe's reach (the game's pins go .42-.45 of it from the line's end)
OB_LINES = {}
if os.path.exists(os.path.join(OUT, 'ob_lines.json')):
    for _o in json.load(open(os.path.join(OUT, 'ob_lines.json'))):
        OB_LINES.setdefault(_o['hole'], []).append(_o['line'])


def build_holes(F, demZ1, shift=False):
    tees = [t['poly'] for t in F['tee']]
    sp = os.path.join(OUT, 'tee_starts.json')  # yellow dots painted on the tee map: where a hole's played tee should be
    starts = {}
    for e, n in json.load(open(sp)) if os.path.exists(sp) else []:
        q = Point(e, n)
        h = min(F['hole'], key=lambda hh: hh['line'].distance(q))
        if h['line'].distance(q) < 80:
            starts[h['ref'] - 1] = (e, n)
    tm = os.path.join(OUT, 'tee_marks.json')  # the red marker line painted on a hole close-up (hole_zoom_paint.py): the played tee and its marker gap
    marks = json.load(open(tm)) if os.path.exists(tm) else {}
    for r, m in marks.items():
        starts[int(r) - 1] = tuple(m['mid'])
    out = []
    for hh in F['hole']:
        i = hh['ref'] - 1
        L = hh['line']
        g = min(F['green'], key=lambda q: q['poly'].distance(Point(L.coords[-1])))['poly']
        gc = g.centroid
        lobe = GREEN_LOBES.get(hh['ref'])
        if lobe:   # a green two holes share (course.GREEN_LOBES): this hole ends on its own lobe
            gc = Point(lobe)
        # the line ends at the green centre
        c = list(L.coords)
        c[-1] = (gc.x, gc.y)
        L = LineString(c)
        pos, gap = {}, {}
        fu = hole_dir(hh['line']) if getattr(course, 'TEE_FACE', False) else None
        fn = (-fu[1], fu[0]) if fu else None   # across the tee boxes (the markers' line)
        sets = [card.MARKERS[m][0] for m in 'wybr']   # the set played, then the other three
        play = sets[0]
        for k in sets:
            yd = card.TEES[k][2][i]
            raw = point_at_remaining(L, yd * YD)
            p, gap[k] = snap_to_tee(raw, tees, L, across=fn)
            if p.distance(raw) > 8:
                print(f'  hole {hh["ref"]} {k}: {yd} yd is {p.distance(raw):.0f} m from the nearest tee box; placed in the box')
            pos[k] = (round(p.x, 2), round(p.y, 2))
        for k, xy in getattr(course, 'TEE_BOXES', {}).get(hh['ref'], {}).items():   # a tee set put in the box named by its centre (course.TEE_BOXES), where the nearest-box rule picks the wrong one
            raw = Point(xy)
            q, gap[k] = snap_to_tee(raw, [min(tees, key=lambda t: t.distance(raw))], L, across=fn)
            pos[k] = (round(q.x, 2), round(q.y, 2))
        for k, xy in KEEP_TEES.get(hh['ref'], {}).items():   # a tee set stays in the box it stood in before face_tees turned it
            raw = Point(xy)
            q, gap[k] = snap_to_tee(raw, [min(tees, key=lambda t: t.distance(raw))], L, across=fn)
            pos[k] = (round(q.x, 2), round(q.y, 2))
        for k, (left, fwd) in (getattr(course, 'TEE_SHIFT', {}).get(hh['ref'], {}) if shift else {}).items():
            # course.TEE_SHIFT = {hole: {tee set: (m left, m forward)}}: a tee set moved inside its finished box, left and forward as the player
            # faces down the box (its side nearest the hole's line of play)
            q = Point(pos[k]); bx = min(tees, key=lambda t: t.distance(q)); c = list(bx.minimum_rotated_rectangle.exterior.coords)
            a = L.interpolate(L.project(q) + 60); vx, vy = a.x - q.x, a.y - q.y
            sides = [((c[n + 1][0] - c[n][0]), (c[n + 1][1] - c[n][1])) for n in range(4)]
            ux, uy = max(((x / math.hypot(x, y), y / math.hypot(x, y)) for x, y in sides), key=lambda u: u[0] * vx + u[1] * vy)
            raw = Point(q.x - uy * left + ux * fwd, q.y + ux * left + uy * fwd)
            p, gap[k] = snap_to_tee(raw, [bx], L, across=fn)
            print(f'TEE_SHIFT hole {hh["ref"]} {k}: moved {p.distance(q):.2f} m, {p.distance(raw):.2f} m from where it was asked')
            pos[k] = (round(p.x, 2), round(p.y, 2))
        if i in starts:
            pos[play] = starts[i]
            q, gap[play] = snap_to_tee(Point(starts[i]), tees, L, marks[str(hh['ref'])]['half'] if str(hh['ref']) in marks else 2.6, across=fn)
            if q.distance(Point(starts[i])) > .05:
                print(f'  hole {hh["ref"]}: the painted start moved {q.distance(Point(starts[i])):.1f} m to keep its markers inside the tee box')
            pos[play] = (round(q.x, 2), round(q.y, 2))
        tee = pos[play]
        # the line of play starts at the played tee
        s = L.project(Point(tee))
        rest = [q for q in L.coords if L.project(Point(q)) > s + 15]
        line = [tee] + [(round(x, 2), round(y, 2)) for x, y in rest]
        h = dict(par=card.PAR[i], hcp=card.HCP[i], len=round(card.TEES[play][2][i] * YD, 1), yd=card.TEES[play][2][i],
                 lens=[round(card.TEES[k][2][i] * YD, 1) for k in sets],
                 tee=list(tee), green=[round(gc.x, 2), round(gc.y, 2)], line=[list(p) for p in line],
                 mk={m: list(pos[k]) for m, k in zip('wybr', sets)})
        h['mkh'] = {m: round(gap[k], 2) if k in gap else 2.6 for m, k in zip('wybr', sets)}   # the half-gap between a set's two markers: as wide as its box allows, up to 2.6 m
        if fn:
            h['mkd'] = [round(fn[0], 4), round(fn[1], 4)]   # the markers' line, a unit (east, north): the game stands each pair along it
        h['desc'] = describe(dict(tee=tee, green=(gc.x, gc.y), L=LineString(line), par=h['par']), demZ1, None, F, None)
        if getattr(card, 'NAMES', None):
            h['nm'] = card.NAMES[i]   # the hole's name (Augusta: Tea Olive, Pink Dogwood, ...): the game shows it on the hole card
        if PIN_SHEETS and str(hh['ref']) in PIN_SHEETS['pins']:   # the club's hole locations, round 1-4: [depth from the front as a share of the green's depth, place between the left and right edges] (masters_pins.py)
            h['pins'] = PIN_SHEETS['pins'][str(hh['ref'])]
        if OB_LINES.get(hh['ref']):   # out-of-bounds lines painted cyan on this hole's picture (hole_images_read.py): the side away from the hole line is OB while it is played
            h['obl'] = []
            for ln in OB_LINES[hh['ref']]:
                P = [tuple(q) for q in ln]
                mid = LineString(line).interpolate(.5, normalized=True)
                a_, b_ = min(zip(P, P[1:]), key=lambda ab: LineString(ab).distance(mid))
                side = 1 if (b_[0] - a_[0]) * (mid.y - a_[1]) - (b_[1] - a_[1]) * (mid.x - a_[0]) > 0 else -1   # +1: the hole lies left of the line
                h['obl'].append(dict(p=[[round(x, 2), round(y, 2)] for x, y in P], s=-side))   # s: the OB side (+1 left, -1 right, walking the line)
        if lobe:
            h['lobe'] = LOBE_R   # (the game sets this hole's pins round its line's end, this far across, instead of round the whole green)
        h['_green_poly'] = g
        out.append(h)
    return out


def tee_target(L, at, fu, green):
    """where a tee box at `at` should face: a par 4 or 5 straight down the start of its fairway (the fairway's middle 25 m past
    the point where the hole line first enters it, and at least 120 m out, so a fairway that starts just in front of the tee does
    not swing the line to one side), a par 3 (green given) or a hole whose line never meets a fairway at the green"""
    if green is None and fu is not None:
        s0 = L.project(at)
        sE = next((s for s in np.arange(s0 + 4, L.length, 2.0) if fu.contains(L.interpolate(s))), None)
        if sE is not None:
            s1 = min(L.length - 2, max(sE + 25, s0 + 120)); q = L.interpolate(s1); q2 = L.interpolate(s1 + 2)
            ux, uy = q2.x - q.x, q2.y - q.y; ul = math.hypot(ux, uy) or 1; nx, ny = -uy / ul, ux / ul
            cut = LineString([(q.x - nx * 80, q.y - ny * 80), (q.x + nx * 80, q.y + ny * 80)]).intersection(fu)
            parts = [g for g in getattr(cut, 'geoms', [cut]) if g.geom_type == 'LineString' and g.length > 0]
            if parts:
                m = min(parts, key=lambda g: g.distance(q)).interpolate(.5, normalized=True)
                return (m.x, m.y)
            return (q.x, q.y)
    g = green if green is not None else Point(L.coords[-1])
    return (g.x, g.y)


def oval_tees(F):
    """course.TEE_OVAL (Chalet Hills): every tee box made an oval, after face_tees has turned it: the ellipse along its smallest rotated
    rectangle, as long and wide in the same proportion and of the same area (each axis 2/sqrt(pi) of the rectangle's half side)."""
    for t in F['tee']:
        P = t['poly']
        r = P.minimum_rotated_rectangle
        if r.geom_type != 'Polygon':
            continue
        rc = list(r.exterior.coords)
        a = math.hypot(rc[1][0] - rc[0][0], rc[1][1] - rc[0][1]); b = math.hypot(rc[2][0] - rc[1][0], rc[2][1] - rc[1][1])
        ang = math.degrees(math.atan2(rc[1][1] - rc[0][1], rc[1][0] - rc[0][0]))
        k = math.sqrt(P.area / (math.pi * a * b / 4)) if a * b > 0 else 1   # (the ellipse in the rectangle holds pi/4 of it: grown to the box's own area)
        c = r.centroid
        e = affinity.scale(Point(0, 0).buffer(1, quad_segs=16), a / 2 * k, b / 2 * k)
        t['poly'] = affinity.translate(affinity.rotate(e, ang, origin=(0, 0)), c.x, c.y)
    print(f'{len(F["tee"])} tee boxes made ovals (course.TEE_OVAL)')


KEEP_TEES = {}   # hole ref -> {tee set: (e, n)}: face_tees keeps each tee set in the box it stood in, turned with it (build_holes snaps it there)


def face_tees(F, fair, holes0):
    """every tee box near the start of a hole turned about its centre so that its sides run straight down the start of the hole's
    fairway, or at the green on a par 3 (the tee boxes as mapped or painted often sit a few degrees, sometimes 20-40, off the line);
    course.TEE_FACE_OFF = True leaves a course's boxes as they are"""
    if getattr(course, 'TEE_FACE_OFF', False) or not F['tee'] or not F['hole']:
        return
    fu = unary_union(fair) if fair else None
    rep, dbg = [], []
    byref = {hh['ref']: hh for hh in F['hole']}
    for t in F['tee']:
        P = t['poly']; c = P.centroid
        # the box's hole: the one whose tee markers (a first build_holes pass) stand in it; a box no tee set uses, or one two holes share, is left alone
        own = {i + 1 for i, h0 in enumerate(holes0) for m in h0['mk'].values() if P.distance(Point(m)) < 1.5}
        if not own:   # a box no tee set stands in (a spare forward box): it belongs to the hole whose line starts nearest, if one starts within 60 m
            cand = [q for q in F['hole'] if q['line'].distance(c) < 45 and q['line'].project(c) < 90]   # (its line passes within 45 m, in the first 90 m: a tee box is at the start of its hole)
            if cand: own = {min(cand, key=lambda q: q['line'].distance(c))['ref']}
        if len(own) != 1 or next(iter(own)) not in byref:
            if own: print('  face_tees skip: box shared by holes', sorted(own))
            continue
        hh = byref[next(iter(own))]; L = hh['line']
        par = card.PAR[hh['ref'] - 1]
        green = min(F['green'], key=lambda q: q['poly'].distance(Point(L.coords[-1])))['poly'].centroid if par == 3 or fu is None else None
        tx, ty = tee_target(L, c, fu, green)
        r = P.minimum_rotated_rectangle
        if r.geom_type != 'Polygon' or P.area / max(r.area, 1e-6) < .85:   # not a rectangle (a kidney or other mapped shape): it keeps the way it was drawn
            print('  face_tees skip: irregular box, hole', hh['ref']); continue
        rc = list(r.exterior.coords); a = math.hypot(rc[1][0] - rc[0][0], rc[1][1] - rc[0][1]); b = math.hypot(rc[2][0] - rc[1][0], rc[2][1] - rc[1][1])
        k = 0 if a >= b else 1; e0 = math.atan2(rc[k + 1][1] - rc[k][1], rc[k + 1][0] - rc[k][0])   # the long side
        if max(a, b) > 80:   # a long strip of several tees: turning it would swing its ends far out
            continue
        tb = math.atan2(ty - c.y, tx - c.x)
        dl = (tb - e0 + math.pi / 2) % math.pi - math.pi / 2   # the turn that runs the long side down the line
        # a tee box is longer front to back than across, so its long side goes down the line; a squarish box (or one plainly built
        # wide, its long side over 60 degrees off the line) just takes the smallest turn that lines a side up
        dev = dl if max(a, b) > 1.3 * min(a, b) and abs(dl) <= math.radians(60) else (tb - e0 + math.pi / 4) % (math.pi / 2) - math.pi / 4
        if os.environ.get('TEE_DBG'): print(f"  TEE hole {hh['ref']} par {par} c=({c.x:.0f},{c.y:.0f}) area {P.area:.0f} a={a:.1f} b={b:.1f} turn {math.degrees(dev):+.1f}")
        if abs(dev) < math.radians(1.5):
            continue
        t['poly'] = affinity.rotate(P, dev, origin=c, use_radians=True)
        for i, h0 in enumerate(holes0):
            for m, xy in h0['mk'].items():
                if P.distance(Point(xy)) < 1.5:
                    q = affinity.rotate(Point(xy), dev, origin=c, use_radians=True)
                    KEEP_TEES.setdefault(i + 1, {})[h0['sets'][m]] = (q.x, q.y)
        dbg.append(dict(hole=hh['ref'], par=par, dev=round(math.degrees(dev), 1), c=[round(c.x, 1), round(c.y, 1)], t=[round(tx, 1), round(ty, 1)], before=mapping(P), after=mapping(t['poly']), line=list(L.coords)))
        rep.append(f"{hh['ref']}:{math.degrees(dev):+.0f}")
    print(f'tee boxes turned to face their holes (hole:degrees): {len(rep)}', ' '.join(rep))
    json.dump(dbg, open(os.path.join(OUT, 'tees_turned.json'), 'w'))   # (to check the turns by eye)


def tees_off_paths(F, paths, gap):
    """course.TEES_OFF_PATHS = m (Lacoma Blue .5): a tee box lying over a cart path is slid the shortest way that clears the path by `gap` m
    and keeps off greens, bunkers, water and the other boxes, its tee sets with it. The painted paths are where the real ones are."""
    net = unary_union(paths).buffer(gap)
    still = unary_union([f['poly'].buffer(1.0) for k in ('green', 'bunker', 'water') for f in F[k]])
    for t in F['tee']:
        P = t['poly']
        if P.intersection(net).area < .05:
            continue
        stop = unary_union([net, still.difference(P.buffer(.01))] + [o['poly'].buffer(.5).difference(P) for o in F['tee'] if o is not t])
        c = P.centroid
        for d in np.arange(.25, 12.01, .25):
            mv = [(d * math.cos(a), d * math.sin(a)) for a in np.radians(np.arange(0, 360, 7.5))]
            ok = [m for m in mv if affinity.translate(P, *m).intersection(stop).area < .02]
            if ok:
                dx, dy = ok[len(ok) // 2] if len(ok) < 24 else ok[0]
                break
        else:
            cut = P.difference(net)   # no room to slide: the strip under the path is cut off it
            t['poly'] = max(getattr(cut, 'geoms', [cut]), key=lambda g: g.area)
            print(f'TEES_OFF_PATHS: no room to move the tee box at E{c.x:.0f} N{c.y:.0f}: trimmed from {P.area:.0f} to {t["poly"].area:.0f} m2')
            continue
        t['poly'] = affinity.translate(P, dx, dy)
        for sets in KEEP_TEES.values():
            for k, xy in sets.items():
                if P.distance(Point(xy)) < .1:
                    sets[k] = (xy[0] + dx, xy[1] + dy)
        print(f'TEES_OFF_PATHS: tee box at E{c.x:.0f} N{c.y:.0f} ({P.area:.0f} m2) moved {d:.1f} m')


def trees_off_paths(trees, paths, gap):
    """course.TREES_OFF_PATHS = m (Lacoma Blue 1): a trunk on a cart path, or within m of its edge, goes to the nearest spot that far off it, so
    the crown still hangs over the path but no ball or cart meets a trunk on the asphalt."""
    net = unary_union(paths).buffer(gap)
    edge, n, out = net.boundary, 0, []
    for t in trees:
        q = Point(t['e'], t['n'])
        if net.contains(q):
            q = edge.interpolate(edge.project(q)); n += 1
            t = dict(t, e=round(q.x, 2), n=round(q.y, 2))
        out.append(t)
    print(f'{n} trees moved off the cart paths (course.TREES_OFF_PATHS)')
    return out


def link_fairways(fair, F, reach=18.0):
    """Make each hole's fairway run right into its green, with no pocket of rough or first cut between them: the last stretch
    of the fairway (the part within `reach` m of the green) and the green are joined by their convex hull, and that is added to
    the fairway. Bunkers, water and the green itself still take precedence in the game. Returns the new fairways and a report."""
    fair = [f for f in fair]
    report = []
    apron_w = getattr(course, 'FAIRWAY_APRON', 2.0)   # every course (2026-12-18): a 2 m apron of fairway round each green; course.FAIRWAY_APRON = 0 or another width m
    for hh in F['hole']:
        L = hh['line']
        g = min(F['green'], key=lambda q: q['poly'].distance(Point(L.coords[-1])))['poly']
        idx = [k for k, f in enumerate(fair) if f.distance(L) < 12 and f.distance(g) < 15]  # (a fairway further off is not this hole's approach)
        for k in idx:
            f = fair[k]
            gap = f.distance(g)
            near = f.intersection(g.buffer(gap + reach))
            if near.is_empty:
                near = f
            r = getattr(course, 'FAIRWAY_LINK_CLOSE', 12)   # every course (2026-12-18): a closing of 12 m (curved sides into the green); 0 = the old convex hull
            if r and gap < r:   # course.FAIRWAY_LINK_CLOSE = m (ER North): a closing by that radius instead of the hull, so the fairway keeps its curved sides into the green
                bridge = unary_union([near, g.buffer(.8)]).buffer(r, quad_segs=8).buffer(-r, quad_segs=8).difference(g.buffer(-1))
            else:
                bridge = unary_union([near, g.buffer(.8)]).convex_hull.difference(g.buffer(-1))  # runs 1 m into the green, not over it
            if apron_w:
                bridge = unary_union([bridge, g.buffer(apron_w)])
            fair[k] = unary_union([f, bridge]).buffer(.6).buffer(-.6)
            report.append((hh['ref'], round(gap, 1), round(fair[k].area - f.area)))
    merged = unary_union(fair)
    return [p for p in getattr(merged, 'geoms', [merged])], report


def round_off(g, r):
    """Every corner of an area rounded to a radius of about r m: an opening (points sticking out), then a closing (notches). Strips under 2r wide go."""
    g = g.buffer(0).buffer(-r, quad_segs=8).buffer(2 * r, quad_segs=8).buffer(-r, quad_segs=8).simplify(.04)
    return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > 2]


def creek_pieces(hw=2.0, step=14.0):
    """creek.py's centre line as short ribbons (the game sets each piece's water level from its own banks, so the creek steps down)."""
    if getattr(course, 'WATER_OFF', False):   # course.WATER_OFF: no water at all (to be painted afresh on the hole pictures)
        return []
    pp = os.path.join(OUT, 'creek_painted.json')  # the hand-corrected creek (creek_paint.py), already in pieces
    if os.path.exists(pp):
        return [shape(g) for g in json.load(open(pp))]
    p, pa = os.path.join(OUT, 'creek.json'), os.path.join(OUT, 'creek_added.json')   # creek_added.json: creek painted on the extras map (extras_edit.py read), centre lines
    if not os.path.exists(p) and not os.path.exists(pa):
        return []
    out = []
    lines = [LineString(round_line(shape(g).coords)) for g in json.load(open(p))] if os.path.exists(p) else []   # the centre line is rounded, so the ribbons bend smoothly
    if os.path.exists(pa):
        lines += [shape(g) for g in json.load(open(pa))]   # (already smoothed by the reader; never cut by CREEK_CUT below, which is for the mapped creek)
    lines_mapped = len(lines) - (len(json.load(open(pa))) if os.path.exists(pa) else 0)
    added, lines = lines[lines_mapped:], lines[:lines_mapped]
    for bx in getattr(course, 'CREEK_CUT', []):   # course.CREEK_CUT = [(e0, n0, e1, n1)]: the creek is taken out of these boxes (a branch the map has that the course does not)
        lines = [q for L in lines for q in getattr(L.difference(box(*bx)), 'geoms', [L.difference(box(*bx))]) if q.geom_type == 'LineString' and q.length > 3]
    lines += added
    cs = getattr(course, 'FINAL_SMOOTH', {}).get('creek', 0)   # sigma m: the centre line low-passed, the pieces half as long with round ends, as SMOOTH_MORE does
    fine = bool(cs) or getattr(course, 'SMOOTH_MORE', False)
    if cs:
        lines = [LineString(smooth_line(L.coords, cs)) for L in lines]
    for L in lines:
        n = max(1, int(round(L.length / (step / 2 if fine else step))))   # (half-length pieces: the water level steps down in finer steps)
        for i in range(n):
            a, b = L.length * i / n, min(L.length, L.length * (i + 1) / n + .3)
            r = substring(L, a, b).buffer(hw, cap_style=1 if fine else 2)
            out.append(r.simplify(.04) if cs else r)   # (round ends: the pieces blend on a bend instead of meeting in blocky corners)
    return out


def clip_lines(lines, area):
    """The pieces of each line inside the area (a line that runs far off the map would overflow the encoding)."""
    out = []
    for L in lines:
        c = L.intersection(area)
        out += [g for g in getattr(c, 'geoms', [c]) if g.geom_type == 'LineString' and g.length > 5]
    return out


def highway(area=course.ROAD_AREA):
    """The highway with traffic (course.HIGHWAY; at Woodbine US 20, past the north edge of the course), as one west-to-east line clipped to the game's 2 m class grid, and the
    distance along it where the 55 mph road becomes Woodbine Street (35 mph) at the edge of Stockton. Read from the raw OSM file (osm.load
    once kept the tag-less duplicate of a way that Overpass lists twice, which lost these two ways; it keeps the tagged copy now)."""
    els = json.load(open(cache('osm.json')))['elements']
    nodes = {e['id']: to_local(e['lon'], e['lat']) for e in els if e['type'] == 'node'}
    H = course.HIGHWAY
    if H.get('ids'):   # a road with no ref in OSM (Chalet Hills' Rawson Bridge Road): named by its way ids
        ways = {e['id']: e for e in els if e['type'] == 'way' and e['id'] in H['ids']}
        assert len(ways) == len(H['ids']), ways.keys()
    else:
        ways = {e['id']: e for e in els if e['type'] == 'way' and e.get('tags', {}).get('ref') == H['ref']}
        assert len(ways) == H['ways'], ways.keys()
    line = linemerge([LineString([nodes[i] for i in w['nodes']]) for w in ways.values()])
    assert line.geom_type == 'LineString'
    if line.coords[0][0] > line.coords[-1][0]:
        line = LineString(list(line.coords)[::-1])
    slow = None   # no slower stretch (Stonehenge: IL 22 is 50 mph all along)
    if H.get('fast'):
        fast = [w for w in ways.values() if w['tags'].get('maxspeed') == H['fast']][0]  # the stretch that meets the town street
        slow = line.project(Point(*[nodes[i] for i in fast['nodes']][-1]))
    clipped = line.intersection(box(*area))
    if clipped.geom_type != 'LineString':
        clipped = max(clipped.geoms, key=lambda g: g.length)
    cut = line.project(Point(*clipped.coords[0]))
    return clipped.simplify(.4), None if slow is None else round(slow - cut)


ROADS_NEAR = 230.0   # m: ALL_ROADS keeps the road pieces within this of a hole's line
SIDE_ROAD_HW = 3.6   # half width of a side road in the game (index.html SIDE_HW)


def osm_cartpaths(F, roads):
    """The cart paths of a course whose paths nobody painted (course.OSM_CARTPATHS): OSM's golf=cartpath lines, each 2.4 m wide, with the gap where a
    path meets a road closed (the two path ends either side of a road, up to 30 m apart, are joined straight across, so the path is one piece through
    the crossing). Creek crossings are left open: their bridges (course.CART_BRIDGES) carry the path. Returns the path polygons, and the pieces of
    path that lie on a road (the game draws those over the road: `pathRoad`)."""
    lines = [c['line'] for c in F['cartpath_line'] if not c['tags'].get('bridge')]   # OSM's own bridge ways are left out: the game's bridge (course.CART_BRIDGES) carries the path
    road = unary_union(roads) if roads else None
    streams = unary_union([f['line'] for f in F['stream']]) if F['stream'] else None
    ends = [(i, Point(c.coords[k])) for i, c in enumerate(lines) for k in (0, -1)]
    join = []
    if road is not None:
        for a in range(len(ends)):
            for b in range(a + 1, len(ends)):
                (i, p), (j, q) = ends[a], ends[b]
                if i == j or p.distance(q) > 30:
                    continue
                seg = LineString([p, q])
                if seg.intersects(road) and not (streams is not None and seg.intersects(streams)):
                    join.append(seg)
    join += [LineString(j) for j in getattr(course, 'PATH_JOINS', [])]   # gaps closed by hand (course.PATH_JOINS)
    parts = [LineString(round_line(g.coords)) if len(g.coords) > 2 else g for g in getattr(linemerge(lines + join), 'geoms', [linemerge(lines + join)])]
    polys = [g.buffer(1.2, cap_style=1 if getattr(course, 'ROUND_PATH_ENDS', False) else 2, join_style=1) for g in parts]   # ROUND_PATH_ENDS (Galena): a hand join (PATH_JOINS) that meets a path's end at an angle still overlaps it
    pc = getattr(course, 'PATH_CLOSE', 0)
    if pc:   # (ER South) fill the slivers between paths side by side and round the junctions' inside corners
        u = unary_union(polys).buffer(pc, quad_segs=8).buffer(-pc, quad_segs=8).simplify(.05)
        polys = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area > 2]
    decks = [LineString([(e - math.cos(math.radians(b)) * L / 2, n - math.sin(math.radians(b)) * L / 2), (e + math.cos(math.radians(b)) * L / 2, n + math.sin(math.radians(b)) * L / 2)]).buffer(1.5, cap_style=2)
             for e, n, b, L, _ in getattr(course, 'CART_BRIDGES', [])]
    if decks:   # no path polygon over a bridge's creek: the deck is the path there
        cut = unary_union(decks)
        polys = [q for g in polys for q in getattr(g.difference(cut), 'geoms', [g.difference(cut)]) if q.geom_type == 'Polygon' and not q.is_empty]
    on_road = []
    if road is not None:
        r = unary_union(parts).intersection(road.buffer(SIDE_ROAD_HW + .6))
        on_road = [g for g in getattr(r, 'geoms', [r]) if g.geom_type == 'LineString' and g.length > .5]
    return polys, on_road


PATH_FILL, PATH_SIGMA = 2.5, 1.0   # m: the radius a junction's inner corners are filled to, and the low-pass of the edges after it


def smooth_paths(paths, F, creek):
    """The finished cart paths with no sharp corners (every course): the inner corners where paths meet filled to a curve, then every edge low-passed.
    Only the corners are filled: where two paths run side by side the grass strip between them stays, and nothing is filled over anything mown, a
    bunker, a building or water. The ends at a bridge deck keep their square edge, so path and deck still meet."""
    if not paths:
        return paths
    poly = lambda g: [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and not q.is_empty]
    u = unary_union([p.buffer(0) for p in paths])
    keep = unary_union([f['poly'] for k in ('green', 'tee', 'bunker', 'building', 'water') for f in F[k]] + list(creek)).buffer(.3)
    u = u.intersection(u.buffer(-.3).buffer(.7))   # hair-thin slivers (left where a bridge deck was cut out) go
    decks = []
    for e, n, b, L, _ in getattr(course, 'CART_BRIDGES', []):
        c, s = math.cos(math.radians(b)) * (L / 2 + 1), math.sin(math.radians(b)) * (L / 2 + 1)
        decks.append(LineString([(e - c, n - s), (e + c, n + s)]).buffer(1.8, cap_style=2))
    deck = unary_union(decks) if decks else None
    for r, most in ((PATH_FILL, 14.0), (PATH_FILL / 2, 8.0)):   # (a filled piece larger than `most` m2 is the strip between two paths, not a corner)
        fill = u.buffer(r, quad_segs=8).buffer(-r, quad_segs=8).difference(u).difference(keep)
        u = unary_union([u] + [q.buffer(.02) for q in poly(fill) if .01 < q.area < most and not (deck and q.intersects(deck))])
    u = u.simplify(.02)
    out = []
    for g in poly(u):
        s = smooth_poly(g, PATH_SIGMA, .5)
        out += poly(unary_union([s, g.intersection(deck)]) if deck else s)
    return out


def house_lots(bound, F, fair, holes):
    """Out of bounds at the property lines where houses line a hole (course.HOUSE_LOTS = the back-yard depth in m). A house's lot reaches that far past its
    walls; the lots along a street are joined (HOUSE_LOTS_JOIN m closing), so the new boundary runs straight along the row instead of scalloping round
    each house. Nothing mown, teed or green is ever cut off, and the clubhouse area (HOUSE_LOTS_EXEMPT = [(e, n, r)]) keeps its buildings in bounds.
    Returns the boundary (one polygon, holes allowed) and the stretches of it that run along a lot: the split-rail fence (`fence` in the data)."""
    depth, join = course.HOUSE_LOTS, getattr(course, 'HOUSE_LOTS_JOIN', 10)
    ex = [Point(e, n).buffer(r) for e, n, r in getattr(course, 'HOUSE_LOTS_EXEMPT', [])]
    houses = [b['poly'] for b in F['building'] if 90 <= b['poly'].area <= 1000 and not any(q.intersects(b['poly']) for q in ex)]
    lots = unary_union([h.buffer(depth, quad_segs=6) for h in houses]).buffer(join, quad_segs=6).buffer(-join, quad_segs=6)
    play = unary_union(list(fair) + [t['poly'] for t in F['tee']] + [g['poly'] for g in F['green']] + [b['poly'] for b in F['bunker']] + [Point(h['tee']).buffer(8) for h in holes] + [Point(h['green']).buffer(8) for h in holes]).buffer(7)
    lots = lots.difference(play)
    nb = bound.difference(lots)
    nb = max(getattr(nb, 'geoms', [nb]), key=lambda g: g.area)
    nb = nb.buffer(-1.5, quad_segs=6).buffer(1.5, quad_segs=6)
    nb = max(getattr(nb, 'geoms', [nb]), key=lambda g: g.area)
    for h in holes:
        for q in (Point(h['tee']), Point(h['green'])):
            assert nb.contains(q), f'house lots cut a tee or green off at {q.coords[0]}'
    edge = unary_union([nb.exterior] + list(nb.interiors)).intersection(lots.buffer(2.0))
    pieces = [g for g in getattr(edge, 'geoms', [edge]) if g.geom_type == 'LineString' and g.length >= 8]
    print(f'house lots: {len(houses)} houses, boundary {bound.area / 1e4:.1f} -> {nb.area / 1e4:.1f} ha, fence {sum(g.length for g in pieces):.0f} m in {len(pieces)} pieces')
    return nb, pieces


def side_roads(F, hw, area=course.ROAD_AREA):
    """The public roads beside the course (course.SIDE_ROADS), drawn for looks only (the ball does not touch them). At Woodbine: East Center Road along the south
    side and South Brown Road (with Chicago Street, its stretch through Stockton) along the east side. Each runs out past the map and
    stops at the middle of US 20, which both meet. Lines from OSM, ordered west to east / south to north. A road that is two carriageways
    for a stretch (Milwaukee Avenue at Adler Park) merges into several lines; each is drawn as its own road."""
    out = []
    if getattr(course, 'ALL_ROADS', False):   # Eagle Ridge: every public road, drive and service road near a hole (the game draws only what is in view)
        ok = ('residential', 'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'living_street')
        near = unary_union([h['line'] for h in F['hole']]).buffer(ROADS_NEAR).intersection(box(*area))
        hwids = (getattr(course, 'HIGHWAY', None) or {}).get('ids', [])   # the highway with traffic is drawn as the highway, not again as a side road
        merged = linemerge([r['line'] for r in F['road'] if r['tags'].get('highway') in ok and not r['tags'].get('golf') and r.get('id') not in hwids])
        for line in getattr(merged, 'geoms', [merged]):
            c = line.intersection(near)
            for g in getattr(c, 'geoms', [c]):
                if g.geom_type == 'LineString' and g.length >= 12:
                    pts = list((LineString(round_line(g.coords)) if getattr(course, 'ROUND_ROADS', False) else g).simplify(.4).coords)
                    out.append(LineString(pts[::-1] if pts[0][0] + pts[0][1] > pts[-1][0] + pts[-1][1] else pts))
        return road_edits(out)
    for names in course.SIDE_ROADS or []:
        merged = linemerge([r['line'] for r in F['road'] if r['tags'].get('name') in names])
        for line in getattr(merged, 'geoms', [merged]):
            out += side_road(line, hw, area)
    return road_edits(out)


def road_edits(lines):
    """out/roads_edit.json (review_read.py, Chalet Hills): {cut: [polygons], add: [lines]}: stretches X'd out on the review sheet are cut from the
    roads (a piece left under 12 m goes), and roads painted on it are added. No file: the roads as they are."""
    p = os.path.join(OUT, 'roads_edit.json')
    if not os.path.exists(p):
        return lines
    ed = json.load(open(p))
    cut = unary_union([shape(g) for g in ed.get('cut', [])]) if ed.get('cut') else None
    out = []
    for ln in lines:
        rest = ln.difference(cut) if cut is not None else ln
        out += [g for g in getattr(rest, 'geoms', [rest]) if g.geom_type == 'LineString' and g.length >= 12]
    return out + [LineString(round_line(shape(g).coords)) for g in ed.get('add', [])]


def side_road(line, hw, area):
    """One side road's line: cut where it meets the highway, clipped to the area, rounded; [] when it is outside the area."""
    if not line.intersects(box(*area)):
        return []
    x = line.intersection(hw) if hw is not None else None
    if x is not None and not x.is_empty:   # the road meets the highway: keep the long side of it, ending on the highway's centre line
        p = x if x.geom_type == 'Point' else list(x.geoms)[0]
        d = line.project(p)
        a, b = substring(line, 0, d), substring(line, d, line.length)
        line = a if a.length > b.length else b
    c = line.intersection(box(*area))
    if c.geom_type != 'LineString':
        c = max(c.geoms, key=lambda g: g.length)
    pts = list((LineString(round_line(c.coords)) if getattr(course, 'ROUND_ROADS', False) else c).simplify(.4).coords)   # Eagle Ridge: its winding resort road
    if pts[0][0] + pts[0][1] > pts[-1][0] + pts[-1][1]:
        pts = pts[::-1]
    return [LineString(pts)]


def round_green(p, iters=3):
    """A green's OSM outline has corners every 2-3 m; Chaikin corner cutting (each corner replaced by two points a quarter of the way along
    its edges) gives smooth curves that stay within the original outline and lose only a few percent of its area."""
    pts = list(p.exterior.coords)[:-1]
    for _ in range(iters):
        q = []
        for i, (x0, y0) in enumerate(pts):
            x1, y1 = pts[(i + 1) % len(pts)]
            q += [(.75 * x0 + .25 * x1, .75 * y0 + .25 * y1), (.25 * x0 + .75 * x1, .25 * y0 + .75 * y1)]
        pts = q
    return Polygon(pts).simplify(.04)


def round_osm(p, iters=3, step=None):
    """An outline straight from OSM, where nothing was painted over it (Eagle Ridge South's fairways, bunkers, tees and course outline):
    the same corner cutting as round_green on every ring, then grown back to the original area by an even offset (not scaled, so a long
    fairway's ends stay put). `step` m first adds points along long edges, so only the corners round and a long edge is not pulled in."""
    if p.geom_type == 'MultiPolygon':
        return unary_union([round_osm(g, iters, step) for g in p.geoms])

    def cut(ring):
        r = LineString(ring.coords)
        if step:
            r = LineString([r.interpolate(d) for d in np.linspace(0, r.length, max(4, int(math.ceil(r.length / step))) + 1)])
        return Polygon(list(r.coords)[:-1])
    q = Polygon(round_green(cut(p.exterior), iters).exterior, [round_green(cut(h), iters).exterior for h in p.interiors]).buffer(0)
    for _ in range(2):
        q = q.buffer((p.area - q.area) / q.length, join_style=1, quad_segs=4)
    return q.simplify(.04)


def round_pond(p, iters=3):
    """A pond's OSM outline has corners every 8-22 m; the same corner cutting as round_green, then scaled about its centre back to the original
    area (cutting corners alone shrinks a pond by a few percent, which would pull the shore in from the real one)."""
    if p.geom_type == 'MultiPolygon':   # Bear Slide: an OSM water body in several parts
        return unary_union([round_pond(g, iters) for g in p.geoms])
    q = round_green(p, iters)
    c = p.centroid
    return affinity.scale(q, math.sqrt(p.area / q.area), math.sqrt(p.area / q.area), origin=c)


def smooth_line(coords, sigma, step=1.0):
    """A low-pass over an open line: resampled every `step` m and smoothed with a Gaussian of `sigma` m, the two ends held where they are."""
    from scipy.ndimage import gaussian_filter1d
    L = LineString(coords)
    if L.length < 4 * sigma:
        return list(coords)
    n = max(8, int(L.length / step))
    P = np.array([L.interpolate(L.length * i / n).coords[0] for i in range(n + 1)])
    Q = np.stack([gaussian_filter1d(P[:, k], sigma / step, mode='nearest') for k in (0, 1)], 1)
    Q[0], Q[-1] = P[0], P[-1]
    return [tuple(q) for q in Q]


def smooth_poly(p, sigma, step=1.0):
    """The same low-pass round every ring of a polygon (course.SMOOTH_MORE): wobbles and corners go, then the area is given back by an even offset so a
    green, bunker or fairway keeps its size."""
    from scipy.ndimage import gaussian_filter1d
    if p.geom_type == 'MultiPolygon':
        return unary_union([smooth_poly(g, sigma, step) for g in p.geoms])
    if p.area < 25:
        return p

    def ring(r):
        r = LineString(r.coords)
        n = max(12, int(r.length / step))
        P = np.array([r.interpolate(r.length * i / n).coords[0] for i in range(n)])
        return [tuple(q) for q in np.stack([gaussian_filter1d(P[:, k], sigma / step, mode='wrap') for k in (0, 1)], 1)]
    q = Polygon(ring(p.exterior), [ring(h) for h in p.interiors if h.length > 6 * sigma]).buffer(0)
    if q.is_empty or q.geom_type != 'Polygon':
        return p
    for _ in range(2):
        q = q.buffer((p.area - q.area) / q.length, join_style=1, quad_segs=4)
    return q.simplify(.04)


def round_line(coords, iters=3):
    """Corner cutting on an open line (the creek's centre line); the two ends stay where they are."""
    pts = list(coords)
    for _ in range(iters):
        q = [pts[0]]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            q += [(.75 * x0 + .25 * x1, .75 * y0 + .25 * y1), (.25 * x0 + .75 * x1, .25 * y0 + .75 * y1)]
        pts = q + [pts[-1]]
    if getattr(course, 'SMOOTH_MORE', False):   # then a low-pass of 3 m on top: every mapped line (creeks, cart paths, roads) flows
        pts = smooth_line(pts, 3.0)
    return pts


def tree_quads(trees):
    """The trees as the game's data holds them: e, n, crown diameter (dm), kind * 1000 + height (dm), four ints a tree."""
    tq = []
    for t in trees:
        tq += [int(round(t['e'] * 10)), int(round(t['n'] * 10)), int(round(t['d'] * 10)), t['kind'] * 1000 + min(999, int(round(t['h'] * 10)))]
    return tq


def creek_wi(polys):
    """Which of these water outlines are the creek, not a pond: those holding a point of course.CREEK_WATER = [(e, n)] (Stonehenge: OSM maps its stream as long thin water areas)."""
    cw_pts = getattr(course, 'CREEK_WATER', [])
    return [i for i, p in enumerate(polys) if any(p.buffer(3).contains(Point(*q)) for q in cw_pts)]


def load_features():
    """OSM's features (osm.load), cleaned, and the painted layers that replace or join them: water, greens, bunkers, buildings, tee boxes (squared, turned)."""
    F = osm.load()
    det = box(*DETAIL)   # a water area that is not one simple polygon, or is over 5 km2 (Bear Slide: Morse Reservoir, kilometres wide; Maxwelton: Lake Michigan) is cut to the detail area and split
    F['water'] = [w for w in F['water'] if w['poly'].area < 1e9]   # a Great Lake's multipolygon (Maxwelton: Lake Michigan, miles away) is not built correctly by osm.py and would cover the whole course
    F['water'] = [dict(w, poly=g) for w in F['water'] for q in [w['poly'] if w['poly'].geom_type == 'Polygon' and w['poly'].area < 5e6 else w['poly'].intersection(det)]
                  for g in getattr(q, 'geoms', [q]) if g.geom_type == 'Polygon' and g.area > 20]
    for hh in F['hole']:   # a green OSM tags as a tee (Bear Slide 16): where a hole line ends on no green but on a large tee polygon, that polygon is the green
        e = Point(hh['line'].coords[-1])
        if min((g['poly'].distance(e) for g in F['green']), default=1e9) > 25:   # (Chalet Hills: OSM maps no greens)
            t = [t for t in F['tee'] if t['poly'].distance(e) < 10 and t['poly'].area > 150]
            if t:
                t = max(t, key=lambda t: t['poly'].area)
                F['tee'].remove(t); F['green'].append(t)
                print(f'hole {hh["ref"]}: the line ends on a {t["poly"].area:.0f} m2 tee polygon and no green: taken as the green')
    for w in F['water']:
        a0 = w['poly'].area
        w['poly'] = round_pond(w['poly'])
        assert abs(w['poly'].area / a0 - 1) < .01 and w['poly'].is_valid and w['poly'].geom_type == 'Polygon'
    for g in F['green']:
        a0 = g['poly'].area
        g['poly'] = round_green(g['poly'])
        assert abs(g['poly'].area / a0 - 1) < .06 and g['poly'].is_valid
    ba = os.path.join(OUT, 'bunkers_auto.json')  # bunkers the aerial shows but OSM lacks (bunkers_auto.py)
    if os.path.exists(ba):
        F['bunker'] += [dict(poly=shape(g), tags={'auto': 'yes'}) for g in json.load(open(ba))]
    if getattr(course, 'WATER_OFF', False):   # course.WATER_OFF: no ponds, creek or streams (Lacoma Blue, 2026-12-01: its water is to be painted afresh)
        F['water'], F['stream'] = [], []
    for k, name in (('green', 'greens_painted.json'), ('water', 'water_painted.json')):   # painted on the all-in-one map (all_read.py): replace OSM's
        pp = os.path.join(OUT, name)
        if os.path.exists(pp):
            F[k] = [dict(poly=shape(g), tags={'painted': 'yes'}) for g in json.load(open(pp))]
    wap = os.path.join(OUT, 'water_added.json')   # ponds painted on a review picture (Legends' overview, 2026-12-04): join the others, OSM's or painted
    if os.path.exists(wap):
        F['water'] += [dict(poly=shape(g), tags={'painted': 'yes'}) for g in json.load(open(wap))]
        print(len(json.load(open(wap))), 'ponds added by water_added.json')
    bdp = os.path.join(OUT, 'buildings_painted.json')   # buildings painted on the all-in-one map join OSM's (an OSM one mostly under a painted one gives way)
    bdd = os.path.join(OUT, 'buildings_detected.json')   # roofs found on the aerial that no footprint covers (buildings_detect.py)
    if os.path.exists(bdp) or os.path.exists(bdd):
        nb = [shape(g) for pth in (bdp, bdd) if os.path.exists(pth) for g in json.load(open(pth))]
        F['building'] = [b for b in F['building'] if not any(b['poly'].intersection(q).area > .5 * b['poly'].area for q in nb)] + [dict(poly=q, tags={'painted': 'yes'}) for q in nb]
    rap = os.path.join(OUT, 'removed_areas.json')   # buildings under ground painted REMOVE on the course picture (course_paint.py)
    if os.path.exists(rap) and json.load(open(rap)).get('building'):
        cut = unary_union([shape(g) for g in json.load(open(rap))['building']])
        F['building'] = [b for b in F['building'] if b['poly'].intersection(cut).area <= 1]
    for at in getattr(course, 'BUILDINGS_DROP', []):   # course.BUILDINGS_DROP = [(e, n)]: a building within 3 m of the spot is left out (a mapped building that is really a prop the game draws itself)
        gone = [b for b in F['building'] if b['poly'].distance(Point(*at)) < 3]
        F['building'] = [b for b in F['building'] if b not in gone]
        print(f'BUILDINGS_DROP {at}: {len(gone)} building(s) dropped')
    if F['water']:   # a 'roof' found on the aerial (or painted) that lies mostly on a pond is the pond's glint, not a building: Legends had two houses standing in a lake
        wu = unary_union([w['poly'] for w in F['water']])
        wet = [b for b in F['building'] if b['poly'].intersection(wu).area > .3 * b['poly'].area]
        F['building'] = [b for b in F['building'] if b not in wet]
        print(f'{len(wet)} buildings dropped for standing in water')
    for k in ('bunker', 'fairway'):   # OSM outlines (painted ones replace them below, already smoothed; tee boxes are squared below instead)
        for f in F[k]:
            f['poly'] = round_osm(f['poly'])
    if getattr(course, 'SMOOTH_MORE', False):   # every mapped outline gets the low-pass too (bunkers, tees, fairways, greens, ponds), area kept
        for k, sg in (('bunker', 1.6), ('tee', 2.0), ('fairway', 3.0), ('green', 1.6), ('water', 2.5)):
            if k == 'tee':   # tee boxes are squared below, never rounded
                continue
            for f in F[k]:
                f['poly'] = smooth_poly(f['poly'], sg)
    bpn = os.path.join(OUT, 'bunkers_painted.json')  # hand-refined bunkers (bunkers_paint.py) replace the OSM and automatic ones
    if os.path.exists(bpn):
        F['bunker'] = [dict(poly=shape(g), tags={'painted': 'yes'}) for g in json.load(open(bpn))]
    bad = os.path.join(OUT, 'bunkers_added.json')  # bunkers painted orange on the share-folder hole pictures (hole_images_read.py) join the others
    if os.path.exists(bad):
        F['bunker'] += [dict(poly=smooth_poly(shape(g), 1.6), tags={'painted': 'yes'}) for g in json.load(open(bad))]
        print(len(json.load(open(bad))), 'bunkers added by bunkers_added.json')
    for at in getattr(course, 'BUNKERS_DROP', []):   # course.BUNKERS_DROP = [(e, n)]: a mapped bunker within 2 m of the spot is left out (Lacoma: OSM bunkers the course does
        # not have); a painted one is never dropped (one painted later in the same place is the user's correction)
        gone = [f for f in F['bunker'] if not f['tags'].get('painted') and f['poly'].distance(Point(*at)) < 2]
        F['bunker'] = [f for f in F['bunker'] if f not in gone]
        if len(gone) > 1 or (not gone and not os.path.exists(bpn)):
            print(f'BUNKERS_DROP {at}: {len(gone)} bunkers dropped')
    for ring in getattr(course, 'BUNKER_CUTS', []):   # course.BUNKER_CUTS = [[(e, n), ...]]: sand is taken out of every bunker inside the polygon (Maxwelton: the sand painted up
        # the lidar's smoothed ramp past a retaining wall, which scene.tieWalls then stands on); a bunker that falls apart keeps its largest piece
        cut, hit = Polygon(ring), 0
        for f in F['bunker']:
            if f['poly'].intersects(cut):
                q = f['poly'].difference(cut); f['poly'] = max(getattr(q, 'geoms', [q]), key=lambda g: g.area); hit += 1
        print(f'BUNKER_CUTS: {hit} bunkers trimmed')
    tpn = os.path.join(OUT, 'tees_painted.json')  # hand-edited tee boxes (tee_boxes_paint.py) replace the OSM ones
    if os.path.exists(tpn):
        F['tee'] = [dict(poly=shape(g), tags={'painted': 'yes'}) for g in json.load(open(tpn))]
    for at, ring in getattr(course, 'TEE_MOVED', []):   # course.TEE_MOVED = [((e, n), [corners])]: the tee box at (e, n) taken away and put where the user painted it
        old = min(F['tee'], key=lambda f: f['poly'].distance(Point(*at)))
        assert old['poly'].distance(Point(*at)) < 2, f'TEE_MOVED {at}: no tee box there'
        old['poly'] = Polygon(ring)
    if getattr(course, 'SMOOTH_PAINTED', False):   # painted bunkers and tee boxes get the same low-pass as the OSM ones above (they replace OSM's after it), area kept
        for k, sg in (('bunker', 1.6), ('tee', 2.0)):
            if k == 'tee':
                continue
            for f in F[k]:
                if f['tags'].get('painted'):
                    f['poly'] = smooth_poly(f['poly'], sg)
    for f in F['tee']:   # every tee box, mapped or painted, on every course: straight edges and square corners (common.tee_rect)
        f['poly'] = tee_rect(f['poly'])
        if len(f['poly'].exterior.coords) > 5:   # a box that is not a rectangle (a kidney, an L): clean, smooth lines, no sharp points, its area kept
            f['poly'] = smooth_poly(f['poly'], 1.6)
    if getattr(course, 'TEE_FACE', False):   # every tee box faces down its hole: front and back edges square to the way the hole plays (hole_dir)
        for f in F['tee']:
            hl = min(F['hole'], key=lambda hh: hh['line'].distance(f['poly']))
            f['poly'] = tee_face(f['poly'], hole_dir(hl['line']))
    return F


def build_fairways(F):
    """The fairways: painted, OSM's or traced, the per-course cuts and drops, linked to their greens (link_fairways); writes out/fairways_final.json."""
    fp0 = os.path.join(OUT, 'fairways_painted.json')  # hand-corrected fairways (fairways.py) win over OSM's (Eagle Ridge), then trace.py's (Woodbine: OSM has none)
    if os.path.exists(fp0) or not F['fairway']:
        fair = [shape(g) for g in json.load(open(fp0 if os.path.exists(fp0) else os.path.join(OUT, 'fairways.json')))]
    else:
        fair = [f['poly'] for f in F['fairway']]
        ff = os.path.join(OUT, 'fairways_fill.json')   # holes OSM maps no fairway for (Thunderhawk 1-2, Stonehenge 10, 11, 13, 15, 16, 18): trace.py's aerial fairways, cut to those holes (fairways_fill.py)
        if os.path.exists(ff):
            fill = [shape(g) for g in json.load(open(ff))]
            if getattr(course, 'FILL_CLEAN', False):   # the aerial's fairways are ragged (Stonehenge): close the notches, open away thin necks and slivers, drop small pieces, then a strong low-pass with the area kept
                fill = [q.buffer(6, quad_segs=8).buffer(-6, quad_segs=8).buffer(-4, quad_segs=8).buffer(4, quad_segs=8) for q in fill]
                fill = [g for q in fill for g in getattr(q, 'geoms', [q]) if g.geom_type == 'Polygon' and g.area > 900]
                fill = [smooth_poly(q, 7.0) for q in fill]
            fair += fill
    drop = getattr(course, 'FAIRWAY_DROP', [])   # course.FAIRWAY_DROP = [hole]: that hole gets no fairway at all (a wrong one taken out, to be painted by hand)
    if drop:
        def owner(q):   # the hole whose line runs most through this piece
            return max(F['hole'], key=lambda hh: q.intersection(hh['line'].buffer(20)).area)['ref']
        n0 = len(fair)
        fair = [q for q in fair if owner(q) not in drop]
        print(f'FAIRWAY_DROP {drop}: {n0 - len(fair)} fairway piece(s) dropped')
    fap = os.path.join(OUT, 'fairways_added.json')   # fairway painted lime on the share-folder hole pictures (hole_images_read.py): added after the drop, softened
    if os.path.exists(fap):
        add = [smooth_poly(shape(g), 2.0) for g in json.load(open(fap))]
        fair += [g for q in add for g in getattr(q, 'geoms', [q]) if g.geom_type == 'Polygon']
        print(len(add), 'fairway area(s) added by fairways_added.json')
    fair, rep = link_fairways(fair, F)
    if not os.path.exists(fp0) and F['fairway']:   # OSM fairways: round the inside corners where the link to the green meets the fairway's edge
        fair = [q.buffer(5, quad_segs=8).buffer(-5, quad_segs=8).simplify(.04) for q in fair]
    if getattr(course, 'SMOOTH_MORE', False):
        fair = [smooth_poly(q, 3.0) for q in fair]
    if getattr(course, 'FAIRWAY_OFF_WATER', False):   # no fairway over a pond (a painted edge, the smoothing and the link can all reach into one)
        wat = unary_union([w['poly'] for w in F['water']]).buffer(.3)
        fair = [g for q in fair for g in getattr(q.difference(wat), 'geoms', [q.difference(wat)]) if g.geom_type == 'Polygon' and g.area > 4]
    for ref, back in getattr(course, 'FAIRWAY_SETBACK', {}).items():   # {hole: m}: that hole's fairway stays this far from the water (ponds and creek), 10 yd = 9.144 m
        hh = [h for h in F['hole'] if h['ref'] == ref][0]
        cut = unary_union([w['poly'] for w in F['water']] + creek_pieces()).buffer(back).intersection(hh['line'].buffer(45))
        n0 = sum(q.area for q in fair)
        fair = [g for q in fair for g in getattr(q.difference(cut), 'geoms', [q.difference(cut)]) if g.geom_type == 'Polygon' and g.area > 4]
        print(f'hole {ref}: fairway kept {back:.1f} m from the water ({n0 - sum(q.area for q in fair):.0f} m2 cut)')
    # FAIRWAY_END {hole: m}: the same on the tee side, the fairway ends on a straight line parallel to the creek
    for ref, off, side in [(r, o, 1) for r, o in getattr(course, 'FAIRWAY_START', {}).items()] + [(r, o, -1) for r, o in getattr(course, 'FAIRWAY_END', {}).items()]:
    # FAIRWAY_START {hole: m}: that hole's fairway starts on a straight line parallel to the creek it crosses, `off` m from the creek's centre (no point running down to the water), its corners rounded
        hl = [h for h in F['hole'] if h['ref'] == ref][0]['line']
        crk = unary_union(creek_pieces()); x = hl.intersection(crk)
        if x.is_empty:
            print(f'FAIRWAY_START: hole {ref} does not cross the creek'); continue
        c = np.array(x.centroid.coords[0])
        P = np.array([q for g in getattr(crk, 'geoms', [crk]) for q in g.exterior.coords if math.hypot(q[0] - c[0], q[1] - c[1]) < 40])
        w_, v_ = np.linalg.eigh(np.cov((P - P.mean(0)).T)); dv = v_[:, 1]; nv = np.array([-dv[1], dv[0]])   # the creek's direction there, and across it
        if np.dot(np.array(hl.coords[-1]) - c, nv) < 0:
            nv = -nv   # (across, toward the green)
        nv = nv * side   # (side -1: toward the tee)
        o = P.mean(0) + nv * off
        RN = 60.0   # the end is not a straight line: a gentle arc (a disc of this radius, wider than the fairway, touching the line at its middle), so it bulges toward the creek like a mown end
        oc = o + nv * RN
        keep = Polygon([tuple(oc - dv * 400), tuple(oc + dv * 400), tuple(oc + dv * 400 + nv * 800), tuple(oc - dv * 400 + nv * 800)]).union(Point(*oc).buffer(RN, quad_segs=16))   # the fairway's side of the new end
        area = hl.buffer(60).intersection(Point(*c).buffer(off + 40 + 2 * RN + 40))   # only round where this hole crosses the creek (a neighbouring hole's fairway on the tee side is left alone)
        out = []
        for q in fair:
            if not q.intersects(area) or q.distance(hl) > 3:   # (a neighbouring hole's fairway that the cut zone only reaches into is left alone)
                out.append(q); continue
            zone = area.difference(keep)
            if side < 0:   # an end: cut only the strip from the new line to the creek, not what lies beyond it
                fz = P.mean(0) - nv * 3
                zone = zone.intersection(Polygon([tuple(oc - dv * 400), tuple(oc + dv * 400), tuple(fz + dv * 400), tuple(fz - dv * 400)]))
            r = q.difference(zone)   # only near this hole: cut the start
            if r.area > q.area - .5:
                out.append(q); continue   # (this fairway does not reach the line: untouched)
            near = keep.boundary.buffer(8).intersection(area)   # and round the new corners (an opening of 3 m), nowhere else
            rr = r.buffer(-3, quad_segs=8).buffer(3, quad_segs=8)
            r = rr.intersection(near).union(r.difference(near.buffer(-.5))).buffer(0)   # (the two overlap by half a metre, so they join into one piece)
            out += [g for g in getattr(r, 'geoms', [r]) if g.geom_type == 'Polygon' and g.area > 4]
        print(f'hole {ref}: fairway {"starts" if side > 0 else "ends"} {off} m from the creek, parallel to it ({sum(q.area for q in fair) - sum(q.area for q in out):.0f} m2 cut)')
        fair = out
    json.dump([mapping(q) for q in fair], open(os.path.join(OUT, 'fairways_final.json'), 'w'))   # the fairways as the game gets them (to check an outline by eye)
    print('fairway -> green links (hole, gap m, area added m2):', rep)
    rap = os.path.join(OUT, 'removed_areas.json')   # fairway ground painted REMOVE on the course picture (course_paint.py): cut out last
    if os.path.exists(rap) and json.load(open(rap)).get('fairway'):
        cut = unary_union([shape(g) for g in json.load(open(rap))['fairway']])
        fair = [q for f in fair for g in [f.difference(cut)] for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > 2]
    return fair


def ground_and_holes(F, fair):
    """The cart paths on file, the terrain (dem, the lidar relief), the tee boxes turned to their holes (face_tees) and the holes themselves (build_holes)."""
    cp = os.path.join(OUT, 'cartpaths.json')   # the cart paths: found on the aerial and corrected by hand (cartpaths_edit.py, cartpaths_read.py); trace.py's paths.json was only fragments
    paths = [shape(g) for g in json.load(open(cp))] if os.path.exists(cp) else []
    gaps = getattr(course, 'PATH_GAPS', [])   # course.PATH_GAPS = [[(e, n), (e, n)], ...]: short centre lines that close a break in the painted or detected paths
    if gaps and paths:
        u = unary_union(paths + [LineString(g).buffer(1.2) for g in gaps])
        paths = list(getattr(u, 'geoms', [u]))
    course_poly = F['course'][0]['poly']
    dem, demZ = build_dem()
    d1, tr1 = read(cache('dem1m.tif'))
    demZ1 = lambda e, n: float(sample(d1, tr1, [e], [n])[0])
    water = unary_union([w['poly'] for w in F['water']] + creek_pieces()) if getattr(course, 'RELIEF_OFF_WATER', False) else None
    relief = build_relief(demZ, course_poly.buffer(40).bounds, course_poly.buffer(30), water)
    # (a first pass finds which box each hole's tees stand in; the real pass places them in the turned boxes)
    face_tees(F, fair, [{'mk': h['mk'], 'sets': dict(zip('wybr', [card.MARKERS[m][0] for m in 'wybr']))} for h in build_holes(F, demZ1)])
    if getattr(course, 'TEE_OVAL', False):
        oval_tees(F)
    if paths and getattr(course, 'TEES_OFF_PATHS', 0):
        tees_off_paths(F, paths, course.TEES_OFF_PATHS)
    holes = build_holes(F, demZ1, shift=True)
    alti = {i: green_alti(h.pop('_green_poly')) for i, h in enumerate(holes)}
    return paths, course_poly, dem, relief, holes, alti


def practice_scenes(F, alti):
    """The practice green and the driving range, each a scene of its own (practice.json, range.json); pr and rr are those files, or None."""
    pr = rr = None
    prac = None   # the practice green (practice_read.py): a scene of its own, not one of the 18 holes
    ppn = os.path.join(OUT, 'practice.json')
    if os.path.exists(ppn):
        pr = json.load(open(ppn))
        pg = shape(pr['green'])
        F['green'].append(dict(poly=pg, tags={'practice': 'yes'}))
        if pr['bunkers']:
            F['bunker'] += [dict(poly=shape(g), tags={'painted': 'yes'}) for g in pr['bunkers']]
        gc = pg.centroid
        tee = (round(gc.x, 2), round(gc.y - 25, 2))   # the scene's frame: from the south, 25 m from the middle of the green
        alti['prac'] = green_alti(pg, 1.0)
        prac = dict(tee=list(tee), green=[round(gc.x, 2), round(gc.y, 2)], line=[list(tee), [round(gc.x, 2), round(gc.y, 2)]],
                    mk={k: list(tee) for k in 'wybr'}, cups=[[round(float(e), 2), round(float(n), 2)] for e, n in pr['cups']])

    drv = None   # the driving range (range_read.py): a scene of its own, like the practice green; its features are drawn only there
    rpn = os.path.join(OUT, 'range.json')
    if os.path.exists(rpn):
        rr = json.load(open(rpn))
        spots, flags = rr['spots'], rr['flags']
        tee = (round(sum(p[0] for p in spots) / len(spots), 2), round(sum(p[1] for p in spots) / len(spots), 2))   # the scene's frame: from the middle of the hitting spots to the middle of the flags
        flags = sorted(flags, key=lambda p: math.hypot(p[0] - tee[0], p[1] - tee[1]))   # nearest first
        gc = (round(sum(p[0] for p in flags) / len(flags), 2), round(sum(p[1] for p in flags) / len(flags), 2))
        drv = dict(tee=list(tee), green=list(gc), line=[list(tee), list(gc)], mk={k: list(tee) for k in 'wybr'}, spots=spots, flags=flags, ext=spots + flags,
                   feat=dict(fair=enc_polys([shape(g) for g in rr['fair']]), green=enc_polys([shape(g) for g in rr['greens']]), sand=enc_polys([shape(g) for g in rr['bunkers']]),
                             fescue=enc_polys([shape(g) for g in rr['fescue']])),
                   boundary=enc_polys([shape(rr['boundary'])]), box=rr['box'])
    return prac, pr, drv, rr


def gather_trees(F, holes, pr, rr):
    """Every tree from the lidar and the painted and aerial layers, with the per-course clearings; writes out/trees_all.json. TEE_COR: the cleared corridors out of the tees."""
    trees_path = os.path.join(OUT, 'trees.json')
    trees = json.load(open(trees_path)) if os.path.exists(trees_path) else []
    trp = os.path.join(OUT, 'trees_removed.json')   # areas painted clear of lidar trees on the all-in-one map (all_read.py)
    if os.path.exists(trp):
        clear = unary_union([shape(g) for g in json.load(open(trp))])
        n0 = len(trees)
        trees = [t for t in trees if not clear.contains(Point(t['e'], t['n']))]
        print(n0 - len(trees), 'lidar trees cleared by trees_removed.json')
    tp = os.path.join(OUT, 'trees_painted.json')  # trees added by hand-painting (trees_paint.py) on top of the lidar ones
    if os.path.exists(tp):
        trees += as_painted(json.load(open(tp)))
    tap = os.path.join(OUT, 'trees_aerial.json')  # crowns grown to the 2023 aerial and canopy nobody had placed (trees_aerial.py)
    if os.path.exists(tap):
        ta = json.load(open(tap))
        dk = {(g['e'], g['n']) for g in ta.get('drop', [])}
        trees = [t for t in trees if (t['e'], t['n']) not in dk]
        gd = {(g['e'], g['n']): g for g in ta['grow']}
        trees = [dict(t, d=gd[(t['e'], t['n'])]['d'], h=gd[(t['e'], t['n'])]['h']) if (t['e'], t['n']) in gd else t for t in trees]
        trees += ta['add']
        print(len(dk), 'lidar trees dropped,', sum((t['e'], t['n']) in gd for t in trees), 'crowns grown,', len(ta['add']), 'trees added by trees_aerial.json')
    tfp = os.path.join(OUT, 'trees_fill.json')   # pines and the like the other steps missed, found on the aerial in course.TREES_FILL boxes (trees_fill.py)
    if os.path.exists(tfp):
        tf = json.load(open(tfp))['add']
        trees += tf
        print(len(tf), 'trees added by trees_fill.json')
    if pr is not None:   # the trees painted on the practice-green map stand in for any lidar tree under them
        trees = [t for t in trees if not any(math.hypot(t['e'] - q['e'], t['n'] - q['n']) < .5 * q['d'] for q in pr['trees'])] + as_painted(pr['trees'])
    if rr is not None:   # the trees painted on the range map stand in for any lidar tree under them
        trees = [t for t in trees if not any(math.hypot(t['e'] - q['e'], t['n'] - q['n']) < .5 * q['d'] for q in rr['trees'])] + as_painted(rr['trees'])
    if getattr(course, 'TREES_OFF_TEES_GREENS', False):   # no tree stands in a tee box or on a green (the lidar sees a crown hanging over one, or a shadow, as a tree)
        keep = unary_union([f['poly'].buffer(.5) for f in F['tee'] + F['green']])
        n0 = len(trees)
        trees = [t for t in trees if not keep.contains(Point(t['e'], t['n']))]
        print(n0 - len(trees), 'trees taken out of tee boxes and greens (course.TREES_OFF_TEES_GREENS)')
    TEE_COR = None
    # TREES_OFF_TEE_FRONT = (length m, half width m) for every hole, or {hole: (length m, half width m)} for the named holes (Augusta 11; an 'all' key is the
    # default for the rest, Lacoma): no tree whose crown reaches the corridor straight out of each tee along its hole line (a tee that faces a tree wall; the
    # guessed tees of Briar Leaf)
    if getattr(course, 'TREES_OFF_TEE_FRONT', None):
        TF = course.TREES_OFF_TEE_FRONT
        def corridor(h, L, W):   # the hole's own line (tee to green through its bends), the first L metres of it, W each side
            from shapely.ops import substring
            ln = LineString([tuple(h['tee'])] + [tuple(q) for q in h['line'] if math.hypot(q[0] - h['tee'][0], q[1] - h['tee'][1]) > 6])
            return substring(ln, 0, min(L, ln.length)).buffer(W)
        tf = lambda i: TF.get(i + 1, TF.get('all')) if isinstance(TF, dict) else TF   # a dict may carry 'all' for the holes it does not name
        cor = TEE_COR = unary_union([corridor(h, *tf(i)) for i, h in enumerate(holes) if tf(i)])
        n0 = len(trees)
        trees = [t for t in trees if not cor.intersects(Point(t['e'], t['n']).buffer(t['d'] / 2))]
        print(n0 - len(trees), 'trees taken out in front of the tees (course.TREES_OFF_TEE_FRONT)')
    xap = os.path.join(OUT, 'trees_x_added.json')   # trees added with coloured circles on the tree guide (trees_x.py read)
    if os.path.exists(xap):
        xa = json.load(open(xap))
        trees += as_painted(xa)
        print(len(xa), 'trees added by trees_x_added.json')
    fop = os.path.join(OUT, 'forest_painted.json')   # forest painted dark green on the share-folder hole pictures (hole_images_read.py --forest): planted with broadleaves as trees_paint.py fills a grove
    if os.path.exists(fop):
        from rasterio import features as rfeat
        from rasterio.transform import Affine as RAff
        import trees_paint
        fpo = [shape(g) for g in json.load(open(fop))]
        x0, y0, x1, y1 = unary_union(fpo).bounds
        fr = dict(res=1.0, e0=math.floor(x0) - 2, n1=math.ceil(y1) + 2)
        Wf, Hf = int(x1 - fr['e0']) + 4, int(fr['n1'] - y0) + 4
        m = rfeat.rasterize([(g, 1) for g in fpo], out_shape=(Hf, Wf), transform=RAff(1, 0, fr['e0'], 0, -1, fr['n1'])).astype(bool)
        fa = trees_paint.from_masks({0: m}, fr, trees)
        trees += fa
        print(len(fa), 'trees planted in forest_painted.json')
    cfp = os.path.join(OUT, 'forest_conifer_painted.json')   # dense conifer stands painted in the conifer key colour on the hole pictures (Augusta 7): planted with conifers
    if os.path.exists(cfp):
        from rasterio import features as rfeat
        from rasterio.transform import Affine as RAff
        import trees_paint
        fpo = [shape(g) for g in json.load(open(cfp))]
        x0, y0, x1, y1 = unary_union(fpo).bounds
        fr = dict(res=1.0, e0=math.floor(x0) - 2, n1=math.ceil(y1) + 2)
        Wf, Hf = int(x1 - fr['e0']) + 4, int(fr['n1'] - y0) + 4
        m = rfeat.rasterize([(g, 1) for g in fpo], out_shape=(Hf, Wf), transform=RAff(1, 0, fr['e0'], 0, -1, fr['n1'])).astype(bool)
        fa = trees_paint.from_masks({2: m}, fr, trees)
        trees += fa
        print(len(fa), 'conifers planted in forest_conifer_painted.json')
    json.dump(trees, open(os.path.join(OUT, 'trees_all.json'), 'w'))   # every tree before the hand-marked ones are taken out (trees_x.py works on this list)
    xp = os.path.join(OUT, 'trees_x_removed.json')   # trees marked with an X on the tree guide (trees_x.py read)
    if os.path.exists(xp):
        gone = {(round(g['e'], 2), round(g['n'], 2)) for g in json.load(open(xp))}
        n0 = len(trees)
        trees = [t for t in trees if (round(t['e'], 2), round(t['n'], 2)) not in gone]
        print(n0 - len(trees), 'trees removed by trees_x_removed.json')
    if getattr(course, 'TREES_OFF_BUILDINGS', False) and F['building']:   # a roof the lidar took for a tree or a row of shrubs (ER North: its houses were on no map)
        bu = unary_union([b['poly'].buffer(0) for b in F['building']])
        near, on = prep(bu.buffer(1.5)), prep(bu.buffer(12))
        roof = [near.contains(Point(t['e'], t['n'])) or (on.contains(Point(t['e'], t['n'])) and
                Point(t['e'], t['n']).buffer(t['d'] / 2).intersection(bu).area > .4 * math.pi * t['d'] ** 2 / 4) for t in trees]
        tap = os.path.join(OUT, 'trees_x_added.json')   # a tree painted in by hand stays, roof or not
        if os.path.exists(tap):
            own = [(a['e'], a['n']) for a in json.load(open(tap))]
            roof = [r and not any(math.hypot(t['e'] - e, t['n'] - n) < .5 for e, n in own) for t, r in zip(trees, roof)]
        print(sum(roof), 'trees and shrubs that were roofs taken out (course.TREES_OFF_BUILDINGS)')
        trees = [t for t, r in zip(trees, roof) if not r]
    for (e0, n0, e1, n1), de, dn in getattr(course, 'TREE_SHIFT', []):   # course.TREE_SHIFT = [((e0, n0, e1, n1), east m, north m)]: trees in the box moved (a painted one stands where it was painted)
        for t in trees:
            if 'p' not in t and e0 <= t['e'] <= e1 and n0 <= t['n'] <= n1:
                t['e'] = round(t['e'] + de, 2); t['n'] = round(t['n'] + dn, 2)
    for (e0, n0, e1, n1), kind, k in getattr(course, 'TREE_HEIGHT', []):   # course.TREE_HEIGHT = [((e0, n0, e1, n1), kind, factor)]: trees of that kind in the box made taller (crown unchanged)
        for t in trees:
            if e0 <= t['e'] <= e1 and n0 <= t['n'] <= n1 and t['kind'] == kind:
                t['h'] = round(t['h'] * k, 1)
    return trees, TEE_COR


def ob_to_road(bound, F):
    """course.OB_TO_ROAD = [(road name, (e, n) from, (e, n) to)]: along that stretch the out-of-bounds line is the road's near edge, not the mapped outline
    (ER North 17: Territory Drive). The line runs .6 m off the pavement, so the road itself is out."""
    from shapely.ops import linemerge, substring
    for name, a, b in getattr(course, 'OB_TO_ROAD', []):
        rd = linemerge([q['line'] for q in F['road'] if q['tags'].get('name') == name]); rd = min(getattr(rd, 'geoms', [rd]), key=lambda g: g.distance(Point(a)) + g.distance(Point(b)))
        rd = LineString(round_line(list(rd.coords))); s = substring(rd, *sorted(rd.project(Point(q)) for q in (a, b)))
        ring = bound.exterior; u, v = ring.project(Point(s.coords[0])), ring.project(Point(s.coords[-1]))
        old = substring(ring, min(u, v), max(u, v))
        if old.length > ring.length / 2:   # the short way round
            c = list(substring(ring, max(u, v), ring.length).coords) + list(substring(ring, 0, min(u, v)).coords); old = LineString(c)
        c = list(old.coords) if Point(old.coords[0]).distance(Point(s.coords[-1])) < Point(old.coords[-1]).distance(Point(s.coords[-1])) else list(old.coords)[::-1]
        strip = Polygon(list(s.coords) + c).buffer(0); a0 = bound.area
        bound = unary_union([bound, strip]).difference(s.buffer(SIDE_ROAD_HW + .6)).buffer(.5).buffer(-.5)
        bound = max(getattr(bound, 'geoms', [bound]), key=lambda g: g.area); bound = Polygon(bound.exterior, [h for h in bound.interiors if Polygon(h).area > 50])
        print(f'OB_TO_ROAD {name}: {s.length:.0f} m of the out-of-bounds line along the road, {(bound.area - a0) / 1e4:.2f} ha more in bounds')
    return bound


def boundary_and_fence(F, fair, holes, course_poly):
    """The out-of-bounds line (painted or OSM's), cut back to the fence lines or the house lots; writes out/boundary_final.json."""
    bp = os.path.join(OUT, 'boundary.json')  # the hand-painted boundary (boundary.py) replaces the OSM outline as the out-of-bounds line
    bound = shape(json.load(open(bp))) if os.path.exists(bp) else round_osm(Polygon(course_poly.exterior), step=12)
    bound = ob_to_road(bound, F)
    fence = []
    flp = os.path.join(OUT, 'fence_lines.json')   # painted fence lines (all_read.py): out of bounds is behind them, on the house side
    if os.path.exists(flp):
        import fence_read
        fl = [shape(g) for g in json.load(open(flp))]
        houses = unary_union([b['poly'] for b in F['building'] if 90 <= b['poly'].area <= 1000])
        play = unary_union(
            list(fair)
            + [t['poly'] for t in F['tee']]
            + [g['poly'] for g in F['green']]
            + [b['poly'] for b in F['bunker']]
            + [Point(h['tee']).buffer(8) for h in holes]
            + [Point(h['green']).buffer(8) for h in holes]
        ).buffer(3)
        a0 = bound.area
        if not getattr(course, 'FENCE_DRAW_ONLY', False):   # (else boundary.json already holds the line: the fences are only drawn)
            bound = fence_read.apply(bound, fl, houses, play)
        for h in holes:
            for q in (Point(h['tee']), Point(h['green'])):
                assert bound.contains(q), f'the fence lines cut a tee or green off at {q.coords[0]}'
        fence = [g for g in fl if g.length >= 8]
        print(f'fence lines: {len(fl)} lines, {sum(g.length for g in fl):.0f} m; boundary {a0 / 1e4:.1f} -> {bound.area / 1e4:.1f} ha')
    elif getattr(course, 'HOUSE_LOTS', 0):
        bound, fence = house_lots(bound, F, fair, holes)
    json.dump(mapping(bound), open(os.path.join(OUT, 'boundary_final.json'), 'w'))   # the out-of-bounds line as the game gets it (after fence lines / house lots)
    return bound, fence


def tree_spears(F, trees, bound, holes, fair, paths):
    """course.TREE_SPEARS (Legends): tall narrow trees on the course side of a road along the out-of-bounds line."""
    xp = os.path.join(OUT, 'trees_x_removed.json')
    # tall, skinny raised-crown trees (kind 6, or sp['kind']: Legends 7, crown from 5 ft) on the course side of a road, along the stretch within `reach` m of
    # the out-of-bounds line (course.TREE_SPEARS)
    sp = getattr(course, 'TREE_SPEARS', None)
    if sp:
        rls = [r['line'] for r in F['road'] if r['tags'].get('name') == sp['road']]
        if rls:
            road = unary_union(rls)
            from shapely.ops import substring
            near = []   # the stretches of road with the out-of-bounds line within `reach` m
            for ln in getattr(road, 'geoms', [road]):
                run = None
                for s0 in np.arange(0, ln.length + 5, 5.0):
                    ok = bound.exterior.distance(ln.interpolate(min(s0, ln.length))) <= sp['reach']
                    if ok and run is None:
                        run = s0
                    if (not ok or s0 >= ln.length) and run is not None:
                        if s0 - run > 10:
                            near.append(substring(ln, run, min(s0, ln.length)))
                        run = None
            hl = unary_union([LineString(h['line']) for h in holes])
            flip = [g.buffer(150, single_sided=True).intersection(hl).length > g.buffer(-150, single_sided=True).intersection(hl).length for g in near]   # (True: the course lies on the left of the stretch as drawn)
            band = lambda w: unary_union([g.buffer(w if f else -w, single_sided=True) for g, f in zip(near, flip)])
            mown = unary_union(list(fair) + [t['poly'] for t in F['tee'] + F['green'] + F['bunker']] + list(paths) + [w['poly'] for w in F['water']] + creek_pieces() + [b['poly'] for b in F['building']]).buffer(1.5)
            sh = sp.get('shoulder', 5.8)
            conv = band(sp['convert']).difference(road.buffer(sh * .5))   # every tree on the course side within `convert` m of the road becomes a spear
            strip = band(sh + sp['into']).difference(road.buffer(sh)).difference(mown)   # and the strip from the shoulder to `into` m (15 ft) further onto the course is packed with them
            print('spear strip: road stretches', round(sum(g.length for g in near)), 'm; strip', round(strip.area), 'm2')
            spear = lambda t, u: t.update(kind=sp.get('kind', 6), h=round(sp['h'][0] + u * (sp['h'][1] - sp['h'][0]), 1), d=round(sp['d'][0] + (1 - u) * (sp['d'][1] - sp['d'][0]), 1))
            hsh = lambda e, n: (math.sin(e * 12.9898 + n * 78.233) * 43758.5453) % 1.0
            k0 = 0
            for t in trees:
                if conv.contains(Point(t['e'], t['n'])):
                    spear(t, hsh(t['e'], t['n'])); k0 += 1
            # then packed in: a jittered grid `gap` m apart, a new tree only where no tree stands within .75 gap
            from scipy.spatial import cKDTree
            kd = cKDTree([(t['e'], t['n']) for t in trees]); g = sp['gap']; add = []
            gone = json.load(open(xp)) if os.path.exists(xp) else []   # trees X'd out by hand: no spear is packed where one stood (its crown, plus half a gap)
            kg = cKDTree([(t['e'], t['n']) for t in gone]) if gone else None
            gr_ = max([max(1.5, t.get('d', 3) / 2) for t in gone], default=0) + .5 * g
            cleared = lambda e, n: kg is not None and any(math.hypot(e - gone[i]['e'], n - gone[i]['n']) < max(1.5, gone[i].get('d', 3) / 2) + .5 * g for i in kg.query_ball_point((e, n), gr_))
            x0, y0, x1, y1 = strip.bounds
            for x in np.arange(x0, x1, g):
                for y in np.arange(y0, y1, g):
                    e, n = x + (hsh(x, y) - .5) * .6 * g, y + (hsh(y, x) - .5) * .6 * g
                    if strip.contains(Point(e, n)) and not kd.query_ball_point((e, n), .75 * g) and not cleared(e, n) and not any(math.hypot(e - a['e'], n - a['n']) < .75 * g for a in add[-60:]):
                        t = dict(e=round(e, 2), n=round(n, 2)); spear(t, hsh(e, n)); add.append(t)
            trees += add
            print(f"{sp['road']}: {k0} trees on the course side made spears, {len(add)} spears added ({strip.area / 1e4:.2f} ha strip)")
    return trees


def tree_edits(F, trees, fair):
    """The single-tree edits and the course-wide kind changes: TREE_DROP, TREE_EDIT, TREES_KIND, PINES_NEAR_GREENS, TREES_OFF_FAIRWAYS."""
    xap = os.path.join(OUT, 'trees_x_added.json')
    for at in getattr(course, 'TREE_DROP', []):   # course.TREE_DROP = [(e, n)]: the nearest tree within 3 m is taken out
        i = min(range(len(trees)), key=lambda j: math.hypot(trees[j]['e'] - at[0], trees[j]['n'] - at[1]))
        if math.hypot(trees[i]['e'] - at[0], trees[i]['n'] - at[1]) > 3:
            print('TREE_DROP: no tree within 3 m of', at); continue
        print('TREE_DROP: tree at', at, 'taken out (crown', trees[i]['d'], 'm, height', trees[i]['h'], 'm)')
        if getattr(course, 'TREE_DROP_KEEP_ORDER', False):   # the last tree takes its place in the list: the game styles a tree by its number, so every other tree keeps its look
            last = trees.pop()
            if i < len(trees):
                trees[i] = last
        else:
            del trees[i]
    for ed in getattr(course, 'TREE_EDIT', []):   # course.TREE_EDIT = [dict(at=(e, n), d=crown m, h=height m)]: one tree resized by hand (the nearest within 3 m); a broadleaf becomes kind 8, drawn at its own height
        i = min(range(len(trees)), key=lambda j: math.hypot(trees[j]['e'] - ed['at'][0], trees[j]['n'] - ed['at'][1]))
        t = trees[i]
        if math.hypot(t['e'] - ed['at'][0], t['n'] - ed['at'][1]) > 3:
            print('TREE_EDIT: no tree within 3 m of', ed['at']); continue
        t.update(d=ed.get('d', t['d']), h=ed.get('h', t['h']), kind=8 if t['kind'] == 0 else t['kind'])
        print('TREE_EDIT: tree at', ed['at'], 'now crown', t['d'], 'm, height', t['h'], 'm')
    for k0, k1 in getattr(course, 'TREES_KIND', {}).items():   # course.TREES_KIND = {from kind: to kind}: every tree of one kind made another (Stonehenge {2: 0}: all its trees are oaks), height from its crown as for that kind
        from trees_paint import height as tree_height
        nk = 0
        for t in trees:
            if t['kind'] == k0:
                t.update(kind=k1, h=tree_height(k1, t['d'])); nk += 1
        print(nk, f'trees of kind {k0} made kind {k1} (course.TREES_KIND)')
    # course.PINES_ALONG = [dict(hole, reach m, creek m)]: every tree (not a shrub, bush or road spear) within `reach` of that hole's line, and more than `creek` m from
    # the creek, is a common pine (kind 29: branches low down), its height and crown in a pine's range
    for pa in getattr(course, 'PINES_ALONG', []):
        hl = [h for h in F['hole'] if str(h['ref']) == str(pa['hole'])][0]['line']
        cr, nk = unary_union(creek_pieces() or [Point(0, 0).buffer(0)]), 0
        for t in trees:
            p = Point(t['e'], t['n'])
            if t['kind'] in (0, 2, 8) and hl.distance(p) < pa['reach'] and cr.distance(p) > pa.get('creek', 14):
                t.update(kind=29, d=round(min(9.0, max(5.0, t['d'])), 1), h=round(min(27.0, max(18.0, t['h'] * 1.3)), 1)); nk += 1
                if pa.get('wide') and wide_side(hl, cr, p):
                    t['d'] = round(t['d'] * pa['wide'], 1)
        print(nk, f"trees along hole {pa['hole']} made common pines (course.PINES_ALONG)")
    if getattr(course, 'PINES_NEAR_GREENS', None):   # course.PINES_NEAR_GREENS = m (Augusta 60): every lidar broadleaf whose trunk is within that many metres of a green is a pine
        # (the lidar's broadleaf / conifer split is wrong round Augusta's greens: the photographs show tall pines there). The crown is narrowed to a pine's (at
        # most 11 m) and the height kept at the lidar's, but at least 18 m. Trees painted in by hand (trees_x_added.json) stay as painted
        R = course.PINES_NEAR_GREENS; gz = unary_union([g['poly'] for g in F['green']]).buffer(R)
        mine = {(g['e'], g['n']) for g in json.load(open(xap))} if os.path.exists(xap) else set()
        nk = 0
        for t in trees:
            if t['kind'] == 0 and (t['e'], t['n']) not in mine and gz.contains(Point(t['e'], t['n'])) and not any(math.hypot(t['e'] - e, t['n'] - n) < r for e, n, r in getattr(course, 'PINES_KEEP', [])):
                d = min(t['d'], 11.0); t.update(kind=2, d=round(d, 1), h=round(min(34.0, max(18.0, t['h'])), 1)); nk += 1
        print(nk, f'broadleaf trees within {R} m of a green made pines (course.PINES_NEAR_GREENS)')
    if getattr(course, 'TREES_OFF_FAIRWAYS', False):   # no tree stands in a fairway (its trunk, the centre, inside one); trees painted in by hand (trees_x_added.json) stay
        fw = unary_union(list(fair)); mine = {(g['e'], g['n']) for g in json.load(open(xap))} if os.path.exists(xap) else set()
        n0 = len(trees)
        out_fw = [t for t in trees if (t['e'], t['n']) not in mine and fw.contains(Point(t['e'], t['n']))]
        trees = [t for t in trees if (t['e'], t['n']) in mine or not fw.contains(Point(t['e'], t['n']))]
        print(n0 - len(trees), 'trees taken out of the fairways (course.TREES_OFF_FAIRWAYS):', ', '.join(f"E{t['e']:.0f} N{t['n']:.0f} (kind {t['kind']}, {t['d']} m)" for t in out_fw))
    return trees


def as_painted(ts):
    """Trees the user painted as circles, each marked with what was painted (`p`): the circle is the canopy, at its painted width, on every course."""
    return [dict(t, p=dict(d=t['d'], h=t['h'], kind=t['kind'])) for t in ts]


def painted_widths(trees):
    """Every painted tree back at its painted width, whatever the rules in between did to it (PINES_ALONG, TREE_EDIT, the aerial's grown crowns); one a road
    rule made a spear (TREE_SPEARS) is the painted tree again. A kind changed on request (pines along a hole) stays."""
    n = 0
    for t in trees:
        p = t.get('p')
        if p:
            n += t['d'] != p['d']
            t['d'] = p['d']
            if t['kind'] in (6, 7):
                t.update(kind=p['kind'], h=p['h'])
    print(sum('p' in t for t in trees), 'painted trees,', n, 'put back to their painted width')


def final_tree_edits(trees):
    """course.TREE_FINAL = [dict(at=(e, n), k=crown factor, d=crown m, h=height m, kind)]: single trees set after every other tree rule (PINES_ALONG would
    undo a TREE_EDIT); the nearest tree within 3 m of `at`. Kind 8 is a broadleaf at its own height. A painted tree keeps its painted width."""
    for ed in getattr(course, 'TREE_FINAL', []):
        t = min(trees, key=lambda q: math.hypot(q['e'] - ed['at'][0], q['n'] - ed['at'][1]))
        if math.hypot(t['e'] - ed['at'][0], t['n'] - ed['at'][1]) > 3:
            print('TREE_FINAL: no tree within 3 m of', ed['at']); continue
        was = (t['kind'], t['d'], t['h'])
        t.update(kind=ed.get('kind', t['kind']), d=round(ed.get('d', t['d']) * ed.get('k', 1), 1), h=ed.get('h', t['h']))
        print('TREE_FINAL: tree at', ed['at'], 'kind, crown, height', was, '->', (t['kind'], t['d'], t['h']))


def road_woods(F, trees, creek, fair, paths):
    """course.ROAD_WOODS = dict(road, e=(from, to), clear, into, h=(low, high), pack, bush_gap): the trees lining the north side of a road (every one
    whose trunk is within `clear` m of its centre line, but painted ones, which stay as painted) are replaced by a mixed belt of deciduous trees `h` m tall, from the shoulder to
    `into` m from the centre line, each trunk at least `pack` x the two crown radii from the next (under 1: the crowns overlap), with tall bushes (kind 27,
    the creek thicket's sizes) `bush_gap` m apart under them. Kind 0, whose height the game takes from its crown (d * 1.05 + 3.2 m). Run after every other
    tree rule; the new trees take the old ones' places in the list, so every other tree keeps its number and so its look."""
    rw = getattr(course, 'ROAD_WOODS', None)
    if not rw:
        return
    from scipy.spatial import cKDTree
    road = unary_union([r['line'] for r in F['road'] if r['tags'].get('name') == rw['road']]).intersection(box(rw['e'][0], -1e5, rw['e'][1], 1e5))

    def off_road(e, n):   # metres north of the road's centre line (negative: south); a big number past its ends
        q = nearest_points(road, Point(e, n))[0]
        return (1 if n > q.y else -1) * q.distance(Point(e, n)) if rw['e'][0] <= e <= rw['e'][1] else 1e6
    inside = [i for i, t in enumerate(trees) if 0 < off_road(t['e'], t['n']) <= rw['clear']]
    old = [i for i in inside if 'p' not in trees[i]]
    mine = [(trees[i]['e'], trees[i]['n']) for i in inside if 'p' in trees[i]]
    gone = set(inside)   # (the painted ones too: they must not change where the belt's trees fall)
    rest = [t for i, t in enumerate(trees) if i not in gone]
    kd, far = cKDTree([(t['e'], t['n']) for t in rest]), 1.5
    flat = [t['poly'] for t in F['tee'] + F['green'] + F['bunker']] + list(fair)
    off = prep(unary_union([g.buffer(1.2) for g in flat] + [p.buffer(1.5) for p in paths] + [b['poly'].buffer(3.0) for b in F['building']]
                           + [w['poly'].buffer(1.0) for w in F['water']] + [c.buffer(2.2) for c in creek]))
    rnd, sh = random.Random(41), rw.get('shoulder', 5.8)
    x0, y0, x1, y1 = road.bounds
    spot = lambda: (rnd.uniform(*rw['e']), rnd.uniform(y0, y1 + rw['into']))
    ok = lambda e, n: sh <= off_road(e, n) <= rw['into'] and not off.contains(Point(e, n))
    # darts thrown at the belt, a tree kept where it is no nearer than `pack` allows to those standing: more of the tall ones first, more small ones
    # later, in the gaps, so all heights are met everywhere
    lo, hi = rw['h']
    new, cell = [], {}
    tries = int(rw.get('tries', 20) * (rw['e'][1] - rw['e'][0]))
    for k in range(tries):
        e, n = spot()
        if not ok(e, n) or kd.query((e, n))[0] < far:
            continue
        h = lo + (hi - lo) * rnd.random() ** (.45 + .75 * k / tries)
        d = (h - 3.2) / 1.05
        cx, cy = int(e // 5), int(n // 5)
        near = [t for i in range(cx - 2, cx + 3) for j in range(cy - 2, cy + 3) for t in cell.get((i, j), ())]
        if any(math.hypot(e - t['e'], n - t['n']) < rw['pack'] * (d + t['d']) / 2 for t in near):
            continue
        t = dict(e=round(e, 2), n=round(n, 2), d=round(d, 1), h=round(h, 1), kind=0)
        new.append(t); cell.setdefault((cx, cy), []).append(t)
    g, bushes = rw['bush_gap'], []
    for y in np.arange(y0, y1 + rw['into'] + g, g):
        for x in np.arange(rw['e'][0], rw['e'][1], g):
            e, n = x + (rnd.random() - .5) * g * .8, y + (rnd.random() - .5) * g * .8
            if ok(e, n):
                bushes.append(dict(e=round(e, 2), n=round(n, 2), d=round(2.8 + 1.6 * rnd.random(), 1), h=round(2.4 + 2.0 * rnd.random(), 1), kind=27))
    alone = 0
    for t in new:   # a tree left clear of its neighbours grows (to `h`'s top at most) until its crown reaches 30 % into the nearest one's
        gap, u = min(((math.hypot(t['e'] - u['e'], t['n'] - u['n']) - .7 * u['d'] / 2, u['d']) for u in new if u is not t), key=lambda q: q[0])
        if t['d'] / 2 < gap:
            t['d'] = round(min((hi - 3.2) / 1.05, 2 * gap), 1); t['h'] = round(t['d'] * 1.05 + 3.2, 1)
            alone += t['d'] / 2 + .3 * u / 2 < gap
    put = [t for t in new + bushes if not any(math.hypot(t['e'] - e, t['n'] - n) < 1.2 for e, n in mine)]   # none on a painted tree's own trunk
    for i, t in zip(old, put):
        trees[i] = t
    trees += put[len(old):]
    for i in reversed(old[len(put):]):
        del trees[i]
    print(f"{rw['road']}: {len(old)} trees on the north side taken out ({len(mine)} painted ones stay), {len(new)} deciduous trees {min(t['h'] for t in new)}-"
          f"{max(t['h'] for t in new)} m tall planted ({alone} touching no other crown), {len(bushes)} tall bushes under them (course.ROAD_WOODS)")


def trees_gone(trees):
    """out/trees_gone.json ([{e, n, d, kind}], course_paint.py's REMOVE): trees taken out after every rule that plants or moves one, each found by its place
    in the finished list; the last tree takes its place there, so the others keep their numbers and so their look."""
    p = os.path.join(OUT, 'trees_gone.json')
    if not os.path.exists(p):
        return
    want = json.load(open(p))
    at = {(round(t['e'], 2), round(t['n'], 2)) for t in want}
    hit = [i for i, t in enumerate(trees) if (round(t['e'], 2), round(t['n'], 2)) in at]
    miss = at - {(round(trees[i]['e'], 2), round(trees[i]['n'], 2)) for i in hit}
    for i in reversed(hit):
        last = trees.pop()
        if i < len(trees):
            trees[i] = last
    print(f'{len(hit)} trees taken out by trees_gone.json' + (f'; no tree stands at {sorted(miss)} any more' if miss else ''))


def drop_doubles(trees):
    """A broadleaf on a conifer's own trunk (within 1 m) is the same tree found twice (on the map and in the aerial): it goes, the conifer stays.
    Its round crown showed through the spruce's open boughs in the High graphics. With TREE_DROP_KEEP_ORDER the last tree takes its place."""
    con = [t for t in trees if t['kind'] in (2, 4, 29)]
    if not con:
        return trees
    from scipy.spatial import cKDTree
    kd = cKDTree([(t['e'], t['n']) for t in con])
    drop = sorted((i for i, t in enumerate(trees) if t['kind'] in (0, 8) and kd.query_ball_point((t['e'], t['n']), 1.0)), reverse=True)
    for i in drop:
        if getattr(course, 'TREE_DROP_KEEP_ORDER', False):
            last = trees.pop()
            if i < len(trees):
                trees[i] = last
        else:
            del trees[i]
    if drop:
        print(f'drop_doubles: {len(drop)} broadleaves on a conifer\'s trunk taken out')
    return trees


def creek_trees(F, trees, water, creek, fair, paths, bound):
    """Trees out of the creek onto its banks (CREEK_TREES_BANK) and the undergrowth in front of its tree line (CREEK_UNDERGROWTH); undergrowth: the deep rough under it."""
    if getattr(course, 'TREES_OFF_PONDS', False) and water:   # no trunk stands in a pond: out in the water it was a false lidar return, within 2 m of the shore it goes onto the bank
        wu = unary_union(water); deep, pw = prep(wu.buffer(-2.0)), prep(wu)
        shore = wu.buffer(1.0).boundary.difference(unary_union(list(fair) + [t['poly'] for t in F['tee'] + F['green'] + F['bunker']] + list(paths)).buffer(.5))
        n0 = len(trees); trees[:] = [t for t in trees if not deep.contains(Point(t['e'], t['n']))]; nb = 0
        for t in trees:
            if pw.contains(Point(t['e'], t['n'])):
                q = nearest_points(shore, Point(t['e'], t['n']))[0]; t['e'], t['n'] = round(q.x, 2), round(q.y, 2); nb += 1
        print(f'TREES_OFF_PONDS: {n0 - len(trees)} trees taken out of the ponds, {nb} at the edge moved onto the bank')
    undergrowth = []   # the deep rough under the creek undergrowth (course.CREEK_UNDERGROWTH), added to the fescue below
    if getattr(course, 'CREEK_TREES_BANK', False) or getattr(course, 'CREEK_UNDERGROWTH', None):
        cwat = unary_union([water[i] for i in creek_wi(water)] or [Point(0, 0).buffer(0)])
        crk = unary_union(creek or [Point(0, 0).buffer(0)])
        wet = unary_union([crk, cwat])   # the creek's water as the game draws it (ribbons and creek outlines)
        dug = unary_union([crk.buffer(2.0), cwat.buffer(3.0)])   # and its banks as the game digs them (2 m beside a ribbon, 3 m beside an outline)
        mown = unary_union(list(fair) + [t['poly'] for t in F['tee'] + F['green'] + F['bunker']] + list(paths))
    if getattr(course, 'CREEK_TREES_BANK', False):   # every tree standing in the creek or on its dug bank is moved to the nearest bank top (never onto anything mown)
        top = unary_union([crk.buffer(2.6), cwat.buffer(3.6)]).boundary.difference(mown.buffer(1.0))
        nm = 0
        for t in trees:
            p = Point(t['e'], t['n'])
            if dug.contains(p):
                q = nearest_points(top, p)[0]
                t['e'], t['n'] = round(q.x, 2), round(q.y, 2); nm += 1
        print(f'creek: {nm} trees moved out of the water onto the banks (course.CREEK_TREES_BANK)')
    ug = getattr(course, 'CREEK_UNDERGROWTH', None)   # dict(holes, width m, reach m, span m, gap m): dense undergrowth in front of the tree line along the creek on those holes
    if ug:
        w_, gap = ug['width'], ug.get('gap', 1.1)
        hsh = lambda e, n: (math.sin(e * 12.9898 + n * 78.233) * 43758.5453) % 1.0
        add = []
        for ref in ug['holes']:
            hl = [h for h in F['hole'] if str(h['ref']) == str(ref)][0]['line']
            near = hl.buffer(ug.get('reach', 70)).intersection(wet.buffer(ug.get('span', 35)))   # the creek's surroundings beside this hole
            crowns = unary_union([Point(t['e'], t['n']).buffer(max(1.0, t['d'] / 2), quad_segs=6) for t in trees if near.distance(Point(t['e'], t['n'])) < t['d'] / 2 + 1])
            crowns = crowns.buffer(2.0).buffer(-2.0)   # gaps under 4 m between crowns closed: one tree line
            line = [g for g in getattr(crowns, 'geoms', [crowns]) if g.distance(wet) < ug.get('near', 12)]   # the woods that line the creek (not a lone tree out on the course)
            if not line:
                print(f'creek undergrowth: hole {ref} has no tree line along the creek within {ug.get("reach", 70)} m'); continue
            TL = unary_union(line)
            tb = TL.buffer(w_ / 2, quad_segs=8)
            ring = [LineString(g.exterior.coords) for g in getattr(tb, 'geoms', [tb])]   # the middle of the band in front of the trees (the outer edge only: no bushes in the clearings inside the woods)
            n0 = len(add)
            for g in ring:
                for s0 in np.arange(0, g.length, gap):
                    p = g.interpolate(s0)
                    if not near.contains(p) or dug.contains(p) or mown.buffer(.6).contains(p) or not bound.contains(p):
                        continue
                    q = nearest_points(TL.boundary, p)[0]
                    if hl.distance(p) >= hl.distance(q):   # only the side facing the hole
                        continue
                    u = hsh(p.x, p.y)
                    add.append(dict(e=round(p.x, 2), n=round(p.y, 2), d=round(w_ + .3 + .5 * u, 1), h=round(1.3 + .5 * hsh(p.y, p.x), 1), kind=27))
            print(f'creek undergrowth: hole {ref}, {len(add) - n0} bushes along {(len(add) - n0) * gap:.0f} m of tree line')
        seen, keep = set(), []   # (two holes may share a stretch: one bush per spot)
        for t in add:
            k = (round(t['e'] / gap), round(t['n'] / gap))
            if k not in seen:
                seen.add(k); keep.append(t)
        trees += keep
        band = unary_union([Point(t['e'], t['n']).buffer(t['d'] / 2 + .3, quad_segs=6) for t in keep]).difference(mown).difference(dug)
        undergrowth = [g for g in getattr(band, 'geoms', [band]) if g.geom_type == 'Polygon' and g.area > 1]
    th = getattr(course, 'CREEK_THICKET', None)
    if th:
        undergrowth += creek_thicket(th, F, trees, water, creek, fair, paths)
    return trees, undergrowth


def wide_side(hl, cr, p):
    """PINES_ALONG wide: a tree right of the hole line (facing from the tee), or left of it before the line reaches the creek."""
    s = hl.project(p)
    a, b = hl.interpolate(max(0, s - 4)), hl.interpolate(min(hl.length, s + 4))
    if (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) < 0:
        return True
    x = hl.intersection(cr)
    return x.is_empty or s < min(hl.project(Point(c)) for g in getattr(x, 'geoms', [x]) for c in g.coords)


def creek_thicket(th, F, trees, water, creek, fair, paths):
    """course.CREEK_THICKET = dict(path=[(e, n), ...], width m): very thick forest on both banks of the creek along that path: tall bushes (kind 27)
    packed close under trees (kind 8, their own heights), off everything mown, the paths, buildings and ponds (out of bounds too). Returns the ground under it (deep rough)."""
    run = LineString(th['path']).buffer(th.get('reach', 18))
    wet = unary_union(list(creek) + [water[i] for i in creek_wi(water)]).intersection(run.buffer(10))
    band = wet.buffer(2.0 + th['width'], quad_segs=8).difference(wet.buffer(2.2)).intersection(run)
    off = [f.buffer(3.0) for f in fair] + [t['poly'].buffer(5.0) for t in F['tee'] + F['green']] + [b['poly'].buffer(2.0) for b in F['bunker']]
    off += [p.buffer(1.5) for p in paths] + [b['poly'].buffer(3.0) for b in F['building']] + [w.buffer(1.0) for w in water]
    band = band.difference(unary_union(off))
    inb, rnd = prep(band), random.Random(29)
    e0, n0, e1, n1 = band.bounds

    def grid(gap):   # spots on a jittered grid inside the band
        for y in np.arange(n0, n1, gap):
            for x in np.arange(e0, e1, gap):
                p = (x + (rnd.random() - .5) * gap * .8, y + (rnd.random() - .5) * gap * .8)
                if inb.contains(Point(p)):
                    yield round(p[0], 2), round(p[1], 2)
    bushes = [dict(e=e, n=n, d=round(2.8 + 1.6 * rnd.random(), 1), h=round(2.4 + 2.0 * rnd.random(), 1), kind=27) for e, n in grid(th.get('bush_gap', 2.7))]
    tall = [dict(e=e, n=n, d=round(5.5 + 3.5 * rnd.random(), 1), h=round(10 + 8 * rnd.random(), 1), kind=8) for e, n in grid(th.get('tree_gap', 5.0))]
    trees += bushes + tall
    print(f'creek thicket: {len(bushes)} tall bushes and {len(tall)} trees along the creek')
    return [g for g in getattr(band, 'geoms', [band]) if g.geom_type == 'Polygon' and g.area > 1]


def deep_rough(F, fescue, fair, trees, bound, undergrowth, pr, course_poly, paths):
    """The deep rough: painted or from the mown area, plus clumps, drains, the creek undergrowth and banks, road tree rows and the practice green's, cut to the boundary."""
    clumps, drains = [], []
    if getattr(course, 'MOWN_ROUGH', False) and not fescue:
        # OSM maps the mown rough (golf=rough) as well as the fairway: deep rough is only the native grass more than 8 m outside everything mown
        mown = unary_union([r['poly'] for r in F['rough']] + list(fair) + [t['poly'] for t in F['tee']] + [g['poly'] for g in F['green']] + [b['poly'] for b in F['bunker']]).buffer(8)
        deep = Polygon(course_poly.exterior).difference(mown).buffer(-2).buffer(2).simplify(.5)
        fescue = [g for g in getattr(deep, 'geoms', [deep]) if g.geom_type == 'Polygon' and g.area > 80]
        if getattr(course, 'SMOOTH_MORE', False):
            fescue = [smooth_poly(g, 3.0) for g in fescue]
        print('deep rough from the mown area:', len(fescue), 'pieces,', round(sum(g.area for g in fescue) / 1e4, 1), 'ha')
    cjp, djp = os.path.join(OUT, 'clumps.json'), os.path.join(OUT, 'drains_painted.json')   # painted grass clumps and rock-lined drainage hazards (all_read.py): both stand on deep rough
    if os.path.exists(cjp):
        clumps = json.load(open(cjp))
    cap = os.path.join(OUT, 'clumps_added.json')   # sawgrass painted on the extras map (extras_edit.py read), added to the all-in-one map's
    if os.path.exists(cap):
        clumps = clumps + json.load(open(cap))
    if clumps:
        fescue = list(fescue) + [Point(e, n).buffer(.9 * k, quad_segs=6) for e, n, k in clumps]
    if os.path.exists(djp):
        drains = [shape(g) for g in json.load(open(djp))]
        fescue = list(fescue) + drains
    rkp = os.path.join(OUT, 'rocks_painted.json')   # painted white rock beds (course_paint.py): deep rough under them
    if os.path.exists(rkp):
        fescue = list(fescue) + [shape(g) for g in json.load(open(rkp))]
    pgp = os.path.join(OUT, 'phrag_painted.json')   # dense stands of tall reeds painted on the course picture (course_paint.py): deep rough under them
    if os.path.exists(pgp):
        fescue = list(fescue) + [shape(g).buffer(.3) for g in json.load(open(pgp))]
    if undergrowth:   # deep rough under the creek undergrowth
        fescue = list(fescue) + undergrowth
        print(f'creek undergrowth: {sum(g.area for g in undergrowth):.0f} m2 of deep rough under it')
    if getattr(course, 'CREEK_DEEP', 0):   # deep rough along both banks of the creek: over the dug bank (the game cuts it 2 m out from the creek ribbon) and this many m past its top (course.CREEK_DEEP = 1.524, 5 ft)
        cr = unary_union(creek_pieces())
        # (+.9: the game feathers deep rough's edge inward by 0 to .9 m (makeRealCourse deepF); the band runs under the water, which wins, so its creek-side
        # edge is not feathered)
        band = cr.buffer(2.0 + course.CREEK_DEEP + .9, quad_segs=6).intersection(bound)
        add = [g for g in getattr(band, 'geoms', [band]) if g.geom_type == 'Polygon' and g.area > 2]
        fescue = list(fescue) + add
        print(f'creek banks: {sum(g.area for g in add) / 1e4:.2f} ha of deep rough (2 m bank + {course.CREEK_DEEP} m each side)')
    if getattr(course, 'ROAD_ROW_DEEP', 0):   # deep rough under the rows of trees that line a road, and this many m beyond their crowns (course.ROAD_ROW_DEEP = 1.5, i.e. 5 ft)
        from scipy.spatial import cKDTree
        ok = ('residential', 'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'living_street')
        rls = [r['line'] for r in F['road'] if r['tags'].get('highway') in ok and not r['tags'].get('golf') and r['line'].intersects(bound)]
        rnear = unary_union(rls).buffer(getattr(course, 'ROAD_ROW_REACH', 9.0)) if rls else None
        cand = [t for t in trees if rnear is not None and t['d'] >= 2.5 and rnear.contains(Point(t['e'], t['n']))]
        if cand:
            kd = cKDTree([(t['e'], t['n']) for t in cand])
            row = [t for i, t in enumerate(cand) if len(kd.query_ball_point((t['e'], t['n']), 12.0)) >= 3]   # itself and at least two more within 12 m: a row, not a lone tree
            blob = unary_union([Point(t['e'], t['n']).buffer(t['d'] / 2 + course.ROAD_ROW_DEEP, quad_segs=6) for t in row]).buffer(2.5, quad_segs=6).buffer(-2.5, quad_segs=6)
            mown = unary_union(list(fair) + [t['poly'] for t in F['tee'] + F['green'] + F['bunker']] + [q for q in paths]).buffer(1.0)
            blob = blob.difference(mown).difference(unary_union(rls).buffer(3.5)).intersection(bound)
            add = [g for g in getattr(blob, 'geoms', [blob]) if g.geom_type == 'Polygon' and g.area > 6]
            fescue = list(fescue) + add
            print(f'road tree rows: {len(row)} trees in rows, {sum(g.area for g in add) / 1e4:.2f} ha of deep rough under them (+{course.ROAD_ROW_DEEP} m)')
    if pr is not None:
        fescue = practice_read.merge_fescue(fescue, pr)
    fescue = [g for f in fescue for g in getattr(f.intersection(bound), 'geoms', [f.intersection(bound)]) if g.geom_type == 'Polygon' and not g.is_empty]
    return fescue, clumps, drains


def roads_and_traffic(F):
    """The highway, the side roads and which of them have steady traffic (course.TRAFFIC)."""
    hw, hw_slow = highway() if course.HIGHWAY else (None, None)
    roads = side_roads(F, hw)
    road_busy = []   # per road: [cars, mph] where the course says it has steady traffic (course.TRAFFIC = {'Frank Road': dict(cars=7, mph=40)}), else 0
    for rl in roads:
        hit = 0
        for nm, tv in getattr(course, 'TRAFFIC', {}).items():
            on = sum(r['line'].intersection(rl.buffer(3)).length for r in F['road'] if r['tags'].get('name') == nm)
            if on > .5 * rl.length:
                hit = [tv['cars'], tv['mph'], tv.get('colors', [])]
        road_busy.append(hit)
    return hw, hw_slow, roads, road_busy


def final_round(F, fair, water, fescue, bound):
    """course.FINAL_ROUND: a last closing and opening of the finished outlines."""
    # {layer: (close m, open m)}: a last pass over the finished outlines (the cuts, links and unions above leave cusps, thin slits and hard corners): closing
    # rounds the inside corners and fills slits narrower than twice `rc`, opening rounds the outside corners and drops slivers narrower than twice `ro`; the
    # area barely moves
    for key, (rc, ro) in getattr(course, 'FINAL_ROUND', {}).items():
        def fin(q, rc=rc, ro=ro):
            q = q.buffer(0)
            if rc: q = q.buffer(rc, quad_segs=8).buffer(-rc, quad_segs=8)
            if ro: q = q.buffer(-ro, quad_segs=8).buffer(ro, quad_segs=8)
            q = q.simplify(.05)
            return [g for g in getattr(q, 'geoms', [q]) if g.geom_type == 'Polygon' and g.area > 2]
        if key == 'fair':   # (a fairway that reaches a green is rounded together with it, so the narrow ring of fairway grass round the green is not opened away)
            gu = unary_union([g['poly'] for g in F['green']])
            fair = [g for q in fair for g in fin(q.union(gu) if q.intersects(gu) else q)]
            fair = [g for g in fair if not any(g.within(h) for h in fair if h is not g)]
        elif key == 'water': water = [g for q in water for g in fin(q)]
        elif key == 'fescue': fescue = [g for q in fescue for g in fin(q)]
        elif key == 'bound': bound = max(fin(bound), key=lambda g: g.area)
        print(f'FINAL_ROUND {key}: closed {rc} m, opened {ro} m')
    return fair, water, fescue, bound


def final_smooth(F, fair, fescue, bound):
    """course.FINAL_SMOOTH: a last area-keeping low-pass of the finished layers."""
    # {layer: sigma m}: the same area-keeping low-pass as SMOOTH_MORE, as a last pass on the finished layer (hand-painted deep rough, fairways and bunkers keep
    # corners and wobbles that freehand paint leaves)
    for key, sg in getattr(course, 'FINAL_SMOOTH', {}).items():
        sg, op = sg if isinstance(sg, (tuple, list)) else (sg, 0)   # (sigma, opening m): an opening takes off spikes and strips narrower than twice it
        def sm(q, sg=sg, op=op):
            q = q.buffer(0)
            if op:
                q = q.buffer(-op, quad_segs=8).buffer(op, quad_segs=8)
                if q.is_empty: return []
            r = smooth_poly(q, sg)
            return [g for g in getattr(r, 'geoms', [r]) if g.geom_type == 'Polygon' and g.area > 2]
        if key == 'fair':   # (the fairway ring round a green stays as it was)
            gb = unary_union([g['poly'] for g in F['green']]).buffer(3)
            fair = [g for q in fair for r in [unary_union(sm(q) + [q.intersection(gb)]).buffer(0)] for g in getattr(r, 'geoms', [r]) if g.geom_type == 'Polygon' and g.area > 2]
        elif key == 'fescue':
            fescue = [g.intersection(bound) for q in fescue for g in sm(q)]
            fescue = [g for q in fescue for g in getattr(q, 'geoms', [q]) if g.geom_type == 'Polygon' and not g.is_empty]
        elif key == 'sand':
            for f in F['bunker']:
                r = smooth_poly(f['poly'].buffer(0), sg)
                if op:   # (sigma, radius): the corners still left, a triangle's, rounded as well, the area given back
                    c = round_off(r, op)
                    if len(c) == 1 and c[0].area > .8 * r.area:
                        r = c[0].buffer((r.area - c[0].area) / c[0].length, quad_segs=4).simplify(.04)
                if r.geom_type == 'Polygon' and not r.is_empty: f['poly'] = r
        elif key == 'range':   # the mown range's outline: its corners rounded to this radius
            for f in F['driving_range']:
                f['poly'] = max(round_off(f['poly'], sg), key=lambda g: g.area)
        print(f'FINAL_SMOOTH {key}: sigma {sg} m, opened {op} m')
    return fair, fescue


DEEP_CLEAR = dict(fair=3.8, green=2.9, tee=.8, sand=.3, water=.3, creek=.3, path=.4, road=.8, building=.5)   # m; fair: past the 2.8 m first cut, green: past its fringe and collar


def golden_fescue(fescue):
    """The deep rough painted as golden fescue (out/golden.json, fescue.py), grown 4 m where the rest is not regular deep rough: the finished deep rough's
    smoothed edge may lie a little outside the paint, and the game only draws gold where there is deep rough."""
    p = os.path.join(OUT, 'golden.json')
    if not os.path.exists(p) or not fescue:
        return []
    gold = unary_union([shape(g).buffer(0) for g in json.load(open(p))])
    painted = unary_union([shape(g).buffer(0) for g in json.load(open(os.path.join(OUT, 'fescue.json')))])
    plain = painted.difference(gold).buffer(-.2).buffer(.2)   # (no slivers along the shared edge)
    deep = unary_union([g.buffer(0) for g in fescue])
    u = gold.buffer(4).difference(plain)
    out = [g for g in getattr(u, 'geoms', [u]) if g.geom_type == 'Polygon' and g.area > 2 and g.intersects(deep)]
    print('golden fescue:', len(out), 'areas,', round(deep.intersection(unary_union(out)).area / 1e4, 2), 'ha of', round(deep.area / 1e4, 2), 'ha deep rough')
    return out


def deep_only_rough(F, fair, fescue, water, creek, paths, roads):
    """course.DEEP_ONLY_ROUGH = True (ER North): deep rough only ever takes the place of regular rough. Painted straight over creeks, ponds, cart paths,
    roads, buildings or anything mown, it is cut back DEEP_CLEAR m from each; what is left of it narrower than 1.5 m is dropped."""
    keep = dict(fair=fair, green=[g['poly'] for g in F['green']], tee=[t['poly'] for t in F['tee']], sand=[b['poly'] for b in F['bunker']],
                water=water, creek=creek, path=paths, road=[g.buffer(SIDE_ROAD_HW, cap_style=2) for g in roads], building=[b['poly'] for b in F['building']])
    deep = unary_union([g.buffer(0) for g in fescue]); a0 = deep.area; said = []
    for k, ps in keep.items():
        z = unary_union([q.buffer(DEEP_CLEAR[k], quad_segs=8) for q in ps]) if ps else Polygon()
        said.append(f'{k} {deep.intersection(z).area:.0f}')
        deep = deep.difference(z)
    deep = deep.intersection(deep.buffer(-.75, quad_segs=6).buffer(.8, quad_segs=6))
    out = [g for g in getattr(deep, 'geoms', [deep]) if g.geom_type == 'Polygon' and g.area > 15]
    print(f'DEEP_ONLY_ROUGH: {a0 / 1e4:.2f} -> {sum(g.area for g in out) / 1e4:.2f} ha; m2 taken off', ', '.join(said))
    return out


def parkland(F, fair, trees, tq, water, creek, paths, bound, holes, TEE_COR):
    """A southern parkland course (Augusta, pines.py): stone bridges, the planting ground, tee rooms, azaleas, hand-placed specimens and the pine straw beds."""
    straw, flowers, sbridges = '', '', []
    if getattr(course, 'STRAW', False) or getattr(course, 'STONE_BRIDGES', False):   # a southern parkland course (Augusta): pine straw, azaleas, stone bridges (pines.py)
        import pines
        if getattr(course, 'STONE_BRIDGES', False):
            sbridges = pines.stone_bridges(water + list(creek), box(*DETAIL))
        if getattr(course, 'STRAW', False):
            mown = list(fair) + [f['poly'] for f in F['tee'] + F['green'] + F['bunker'] + F['rough']]
            gpath = os.path.join(OUT, 'planting_guide.json')   # the planting ground, kept once made: trees painted in later must not move the azaleas and hand-placed plants (delete the file to refit them)
            if os.path.exists(gpath):
                sa = shape(json.load(open(gpath)))   # (as saved, no union: a reordered ring would reseat every azalea)
            else:
                sa = pines.straw_area(trees, mown, list(water) + list(creek) + list(paths), bound)
                json.dump(mapping(sa), open(gpath, 'w'))
            # walled tee rooms (course.TEE_ROOMS: Augusta 13): straw beds packed with azaleas round a grass chute
            rooms = pines.tee_rooms([f['poly'] for f in F['tee']], holes, list(fair) + [f['poly'] for f in F['tee'] + F['green'] + F['bunker']], list(water) + list(creek))
            if rooms:
                rgrass = unary_union([rm['grass'] for rm in rooms])
                sa = sa.union(unary_union([rm['beds'] for rm in rooms])).difference(rgrass)
                rkeep = unary_union([rm['grass'].buffer(rm['spec'].get('bed', 4.5) - .5) for rm in rooms])   # no lidar tree stands in the chute or its beds
                n0 = len(trees); trees = [t for t in trees if not rkeep.contains(Point(t['e'], t['n'])) and rgrass.distance(Point(t['e'], t['n'])) > t['d'] * .4]
                print(f'tee rooms: {n0 - len(trees)} lidar trees taken out of the chutes and beds')
            fl = pines.flowers(sa, holes, [f['poly'] for f in F['green']], list(paths))
            if rooms:
                fl = [f for f in fl if rgrass.distance(Point(f[0], f[1])) > f[2] * .55 and not any(rm['beds'].buffer(1.5).contains(Point(f[0], f[1])) for rm in rooms)] + pines.room_azaleas(rooms, np.random.default_rng(1313))
            flowers = b64i16([int(round(v * 10)) if k < 3 else int(v) for c in fl for k, v in enumerate(c)]) if fl else ''
            json.dump(fl, open(os.path.join(OUT, 'flowers.json'), 'w'))
            if getattr(course, 'SPECIMENS', None):   # hand-placed plants of their own kinds (Magnolia Lane, the Big Oak, dogwoods, redbuds, hollies): they replace the lidar trees where they stand
                course._WET = list(water) + list(creek)   # (pines.specimens keeps plants out of the water)
                for z in course.SPECIMENS:
                    z['_greens'] = [f['poly'] for f in F['green']]
                sp, clr = pines.specimens(holes, sa, mown)
                if rooms:
                    rbed = unary_union([rm['grass'].buffer(rm['spec'].get('bed', 4.5), join_style=2) for rm in rooms])
                    sp = [t for t in sp if not rbed.intersects(Point(t['e'], t['n']).buffer(t['d'] * .3))]
                if TEE_COR is not None:   # the cleared corridor out of a tee (course.TREES_OFF_TEE_FRONT) is clear of hand-placed plants too (hole 11's white dogwoods)
                    n0 = len(sp); sp = [t for t in sp if not TEE_COR.intersects(Point(t['e'], t['n']).buffer(t['d'] / 2))]; print(n0 - len(sp), 'specimens taken out of the tee corridors')
                if rooms:   # (the tee room's own trees come after the corridor: they stand behind its beds, out of the chute)
                    sp += pines.room_trees(rooms, np.random.default_rng(1314))
                off = getattr(course, 'SPECIMENS_OFF', [])   # single hand-placed plants taken out by place (e, n in local metres, within 1 m)
                if off:
                    n0 = len(sp); sp = [t for t in sp if not any(math.hypot(t['e'] - e, t['n'] - n) < 1.0 for e, n in off)]; print(n0 - len(sp), 'specimens taken out by place')
                from scipy.spatial import cKDTree
                kd = cKDTree([(e, n) for e, n, _ in clr])
                gone = {i for i, t in enumerate(trees) if any(r >= math.hypot(t['e'] - clr[j][0], t['n'] - clr[j][1]) for j in kd.query_ball_point((t['e'], t['n']), 20) for r in [clr[j][2]])}
                trees = [t for i, t in enumerate(trees) if i not in gone] + sp
                tq = tree_quads(trees)
                json.dump(sp, open(os.path.join(OUT, 'specimens.json'), 'w'))
                print(f'specimens: {len(sp)} placed, {len(gone)} lidar trees under them taken out')
        # the straw itself, from the pines as they finally stand (sa above is only the planting ground)
        keep = [(list(fair), 3.0), ([f['poly'] for f in F['green']], 2.5), ([f['poly'] for f in F['tee'] + F['bunker']], 1.5),
                (list(water) + list(creek), 1.5), (list(paths), 1.0), ([rm['grass'] for rm in rooms], .5)]
        beds = pines.straw_beds(trees, keep, bound, [z['bed'] for z in getattr(course, 'PLANTINGS', []) if 'bed' in z])
        straw = b64i16(pines.straw_rle(beds))
        json.dump([mapping(g) for g in getattr(beds, 'geoms', [beds])], open(os.path.join(OUT, 'straw.json'), 'w'))
    return straw, flowers, sbridges, trees, tq


def main():
    if getattr(course, 'DISC', False):   # a disc golf course: tees and baskets, no greens (disc_build.py)
        import disc_build
        return disc_build.main()
    F = load_features()
    fair = build_fairways(F)
    paths, course_poly, dem, relief, holes, alti = ground_and_holes(F, fair)
    prac, pr, drv, rr = practice_scenes(F, alti)
    area = box(*DETAIL)
    clip = lambda ps: [p.intersection(area) for p in ps if p.intersects(area)]
    trees, TEE_COR = gather_trees(F, holes, pr, rr)
    water = [w['poly'] for w in F['water']]
    creek = creek_pieces()
    fp = os.path.join(OUT, 'fescue.json')
    fescue = [shape(g) for g in json.load(open(fp))] if os.path.exists(fp) else []
    bound, fence = boundary_and_fence(F, fair, holes, course_poly)
    trees = tree_spears(F, trees, bound, holes, fair, paths)
    trees = tree_edits(F, trees, fair)
    if paths and getattr(course, 'TREES_OFF_PATHS', 0):
        trees = trees_off_paths(trees, paths, course.TREES_OFF_PATHS)
    trees, undergrowth = creek_trees(F, trees, water, creek, fair, paths, bound)
    trees = drop_doubles(trees)
    if getattr(course, 'CONIFERS_COMMON', False):   # course.CONIFERS_COMMON: every spruce and pine (kinds 2, 4) is a common pine (kind 29), its size kept
        n29 = sum(t['kind'] in (2, 4) for t in trees)
        for t in trees:
            if t['kind'] in (2, 4):
                t['kind'] = 29
        print(n29, 'conifers made common pines (course.CONIFERS_COMMON)')
    final_tree_edits(trees)
    road_woods(F, trees, creek, fair, paths)
    trees_gone(trees)
    fescue, clumps, drains = deep_rough(F, fescue, fair, trees, bound, undergrowth, pr, course_poly, paths)
    painted_widths(trees)   # (after the deep rough under rows of trees, so a wider crown moves no ground)
    json.dump(trees, open(os.path.join(OUT, 'trees_final.json'), 'w'))   # every tree the game gets (to look one up by position)
    tq = tree_quads(trees)
    hw, hw_slow, roads, road_busy = roads_and_traffic(F)
    path_road = []
    if not paths and getattr(course, 'OSM_CARTPATHS', False):   # nobody painted the cart paths: OSM's, joined across the roads
        paths, path_road = osm_cartpaths(F, roads)
    fair, water, fescue, bound = final_round(F, fair, water, fescue, bound)
    fair, fescue = final_smooth(F, fair, fescue, bound)
    xp = os.path.join(OUT, 'fescue_cut.json')   # strips and areas painted white on the course picture (course_paint.py): cut again here, after the smoothing
    if os.path.exists(xp):
        cut = unary_union([shape(g) for g in json.load(open(xp))])
        fescue = [q for f in fescue for g in [f.buffer(0).difference(cut)] for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > 2]
        near = Polygon(bound.exterior).buffer(-3)   # every corner left is rounded, but not along the out-of-bounds line, where the edge is the line itself
        fescue = [q for f in fescue for q in ([f] if not f.intersects(near) else [
            h for g in [unary_union(round_off(f, 1.5) + [f.difference(near)]).difference(cut)] for h in getattr(g, 'geoms', [g]) if h.geom_type == 'Polygon' and h.area > 2])]
    if getattr(course, 'DEEP_ONLY_ROUGH', False) and fescue:
        fescue = deep_only_rough(F, fair, fescue, water, creek, paths, roads)
    straw, flowers, sbridges, trees, tq = parkland(F, fair, trees, tq, water, creek, paths, bound, holes, TEE_COR)
    golden = golden_fescue(fescue)
    rough_p = os.path.join(OUT, 'rough_painted.json')   # ground painted white on the hole pictures (hole_images_read.py): regular rough, never deep rough (GeoJSON polygons, local metres)
    rough_polys = [shape(g) for g in json.load(open(rough_p))] if os.path.exists(rough_p) else []
    rd = dict(
        name=NAME,
        origin=list(ORIGIN),
        dem=dem,
        holes=holes,
        feat=dict(
            fair=enc_polys(fair),
            green=enc_polys([f['poly'] for f in F['green']]),
            tee=enc_polys([f['poly'] for f in F['tee']]),
            sand=enc_polys([f['poly'] for f in F['bunker']]),
            water=enc_polys(water),
            path=enc_polys(smooth_paths(paths, F, creek)),
            creek=enc_polys(creek),
            fescue=enc_polys(fescue),
            range=enc_polys([f['poly'] for f in F['driving_range']]),
            **(dict(rough=enc_polys(rough_polys)) if rough_polys else {}),
            **(dict(golden=enc_polys(golden)) if golden else {}),
        ),
        trees=b64i16(tq) if tq else '',
        ntrees=len(trees),
        treesP=[i for i, t in enumerate(trees) if 'p' in t],   # the painted ones: drawn exactly as wide as painted
        forest=enc_polys(clip([f['poly'] for f in F['wood']])) if F['wood'] else enc_polys([]),
        orchard=enc_polys([]),
        boundary=enc_polys([bound]),
        clumps=b64i16([int(round(v * 10)) for c in clumps for v in c]) if clumps else '',
        drains=enc_polys(drains) if drains else '',  # grass clumps [e, n, scale] in decimetres / tenths, drainage hazards
        fence=[enc_lines([g]) for g in fence],  # split-rail fence along the lots (course.HOUSE_LOTS), one encoded line each
        # course.BUILDINGS_SKIP: tags of buildings left out (Augusta: the tournament's TV towers, man_made=tower)
        buildings=enc_polys(
            clip([f['poly'] for f in F['building'] if not any(f['tags'].get(k) == v for k, v in getattr(course, 'BUILDINGS_SKIP', {}).items())])
        ),
        # the lidar trees cover the whole detail area: OSM woods only count beyond it
        cover=enc_polys([area] if trees else []),
        streams=enc_lines(clip_lines([f['line'] for f in F['stream']], box(*DETAIL))),  # clipped: a stream may run on for km (Stonehenge's Flint Creek)
        highway=enc_lines([hw] if hw else []),
        hwSlow=hw_slow,  # the highway with traffic (Woodbine: US 20 past the north edge); hwSlow = metres from its west end where the limit drops from 55 to 35 mph
        relief=relief,
        prac=prac,
        drv=drv,
        roads=[enc_lines([r]) for r in roads],
        roadBusy=road_busy if any(road_busy) else [],
        pathRoad=[enc_lines([r]) for r in path_road],
        cartBridges=[
            [round(e, 1), round(n, 1), L, 2.6, brg] for e, n, brg, L, _ in getattr(course, 'CART_BRIDGES', [])
        ],  # cart-path bridges: [east, north, length, width, deck bearing]
        # washrooms, porta-potties and signposts painted on the aerial (site_paint.py)
        props=(json.load(open(os.path.join(OUT, 'site_props.json'))) if os.path.exists(os.path.join(OUT, 'site_props.json')) else [])
        + [list(p) for p in getattr(course, 'EXTRA_PROPS', [])]
        + ([rr['shed']] if drv and rr.get('shed') else []),
        # tee marker colours: w is the tee played, y/b/r the other sets (course.MARKERS)
        mkc={m: c for m, (_, c) in card.MARKERS.items()},
    )
    if getattr(course, 'CREEK_WATER', []):   # which water outlines are the creek (course.CREEK_WATER), by their place in feat.water: the game sets their level by engine.creekDrop, not waterDrop
        rd['creekW'] = creek_wi([g for p in water for g in getattr(p, 'geoms', [p]) if not g.is_empty])
        print('creek water outlines:', rd['creekW'])
    pgp = os.path.join(OUT, 'phrag_painted.json')   # the tall reeds (Phragmites), drawn by buildPhrag
    if os.path.exists(pgp) and json.load(open(pgp)):
        rd['phrag'] = enc_polys([q for g in json.load(open(pgp)) for q in round_off(shape(g), 1.2)])
    rkp, ftp = os.path.join(OUT, 'rocks_painted.json'), os.path.join(OUT, 'fountains.json')   # painted white rock beds and pond fountains
    if os.path.exists(rkp) and json.load(open(rkp)):
        rd['rockbeds'] = enc_polys([shape(g) for g in json.load(open(rkp))])
    if os.path.exists(ftp) and json.load(open(ftp)):
        rd['fountains'] = json.load(open(ftp))
    for k, v in (('straw', straw), ('flowers', flowers), ('bridges', sbridges)):   # only on a course that has them (pines.py)
        if v:
            rd[k] = v
    js = f'const {RD_VAR} = ' + json.dumps(rd, separators=(',', ':')) + ';\n'
    js += f'const {ALTI_VAR} = {{' + ','.join(f'{i}:' + json.dumps(a, separators=(',', ':')).replace('"', '') for i, a in alti.items()) + '};\n'
    open(RD_JS, 'w').write(js)
    print(f'{os.path.basename(RD_JS)} {len(js) / 1024:.0f} KB (relief {len(relief["d"]) / 1024:.0f} KB, dem {len(dem["data"]) / 1024:.0f} KB, trees {len(trees)})')
    for i, h in enumerate(holes):
        print(f"{i + 1:2d} par {h['par']} {h['yd']} yd  tee {h['tee']}  {h['desc']}")


if __name__ == '__main__':
    main()
