"""Chalet Hills Golf Club, 943 Rawson Bridge Road, Cary IL (McHenry County; Killian & Benkusky, 1995): everything the pipeline needs to know about this one course.

Built on 2026-12-03 from scratch with the image-segmentation pass in tools/course/seg/ (the ariadgolf U-Net on the 2023 aerial, fused with
open water on the aerial; the generated greens, tees, fairways, bunkers and ponds are written as painted files). OpenStreetMap has only the course's outline
(relation 15353142, unnamed): no holes, greens, tees or fairways, so its hole routing is A BEST GUESS from the aerial and the card (extra.json, written by
chalet_holes.py), since checked against the club's scorecard route map and caddy book. Every layer was then corrected by hand on the per-layer review
pictures (review_edit.py, review_read.py), the deep rough painted there too, and on 2026-12-03 it became a full course in courses/courses.json.

(The first build under this key, earlier on 2026-12-03, was by mistake Foxford Hills Golf Course, the next course south; it was replaced entirely.
Its files are kept in ~/golfseg/foxford_hills_backup/.)

Each course is a folder under courses/ holding this file, its git-ignored downloads (.cache/) and its generated files (out/).
common.py loads the course picked by --course <key> (or GALENA_COURSE; woodbine when neither is given).
"""
NAME = 'Chalet Hills Golf Club'
ORIGIN = (42.24725, -88.23001)  # lat, lon: the middle of the course's OSM outline
OSM_WAY = 15353142              # the course outline (an unnamed multipolygon relation: OSM maps nothing else of the course)

DETAIL = (-900, -800, 900, 800)          # the course and its edges: 1 m terrain, aerial, lidar
WIDE = (-2400, -2400, 2400, 2400)        # the horizon: coarse terrain only
DEM_AREA = (-1100, -1000, 1100, 1000)    # the coarse terrain grid in the game's data
ROAD_AREA = (-900, -800, 900, 800)       # the side roads are clipped to this (the game's 2 m class grid: engine gr in courses.json)

DEM_PROJECT = 'IL_4_County_QL1_LiDAR_2016_B16'   # its McHenry block was flown in 2018
LIDAR_EPT = None
CHM_SOURCE = 'pc'   # no McHenry survey is on the public AWS point-cloud copy: lidar.py takes Planetary Computer's 2 m height above ground (the 2018 McHenry flight)

HIGHWAY = dict(ids=[21922934])   # Rawson Bridge Road along the south edge, with Stonehenge's traffic (no 'fast': no slower stretch)
SIDE_ROADS = []
ROUND_ROADS = True
ALL_ROADS = True
OSM_CARTPATHS = True

# The card: golfpass.com (course 458), par 73. Men's ratings; the Green set (5,520 yd) is left out (four marker slots).
PAR = [4, 4, 5, 3, 4, 3, 5, 4, 4, 4, 5, 4, 3, 4, 5, 4, 3, 5]
HCP = [9, 11, 5, 15, 1, 17, 3, 13, 7, 12, 4, 10, 16, 6, 2, 14, 18, 8]
TEES = {  # name: (rating, slope, yards per hole)
    'black': (73.8, 140, [414, 373, 524, 184, 425, 149, 516, 357, 388, 410, 544, 382, 225, 393, 550, 429, 141, 494]),
    'blue': (72.4, 137, [392, 358, 510, 170, 405, 139, 506, 338, 374, 386, 532, 362, 206, 367, 540, 409, 134, 474]),
    'white': (69.6, 130, [362, 322, 468, 151, 359, 119, 472, 298, 327, 359, 499, 337, 182, 316, 521, 363, 116, 430]),
    'gold': (64.7, 119, [289, 242, 424, 118, 318, 77, 407, 240, 268, 295, 413, 262, 148, 246, 421, 313, 86, 367]),
}
EXTRA_FILE = 'extra.json'   # the guessed hole lines (chalet_holes.py)
OSM_HOLES = False
WATER_OFF = True   # build.py: no OSM ponds or streams; the user paints the water (2026-12-03; the generated water is in ~/golfseg/chalet_bak/)
NOT_WATER = [(-141, -565)]   # seg/to_course.py: the clubhouse car park, taken for a pond
OUTLINE_FROM_OSM = True
GREEN_LOBES = {9: (-74.5, -274.3), 18: (-110.1, -274.2)}   # build.py: 9 and 18 share one kidney-shaped green; each hole ends on, and pins round, its own lobe
TEE_BOXES = {6: {'white': (170.74, -179.43)}}   # build.py: hole 6's white markers 3 yd back from the box's front edge, away from the pond (2026-12-04, for now)
TEE_OVAL = True   # build.py: every tee box an oval (the club's boxes are round or oval), after face_tees has turned it to its hole   # osm.py: the out-of-bounds outline is OSM_WAY's, not the hole lines buffered
ALT = {}
RELIEF_OFF_WATER = True
PAINT = ('fairway', 'green', 'tee', 'bunker', 'pond', 'tee_dot')
PAINT_RES = .25     # all_edit.py: the review map on the 0.25 m aerial (4 px per metre)
PAINT_SHEET = True  # all_edit.py: one sheet for the whole course, with its colour key and hole numbers (all_read.py crops the key off)
TREES_OFF_TEES_GREENS = True
TREES_OFF_FAIRWAYS = True
TREES_OFF_TEE_FRONT = {12: (60, 5)}   # build.py: hole 12's tee chute (open on the aerial, from the white tee up to the forward tee's clearing) was filled by lidar crowns
SMOOTH_MORE = True
FINAL_ROUND = dict(fair=(3, 3), water=(2.5, 0), fescue=(3, 1.5), bound=(3, 3))
SMOOTH_PAINTED = True
FINAL_SMOOTH = dict(fair=2.0, fescue=(2.5, 1.5), sand=1.0)   # build.py: a last area-keeping smoothing of the finished fairways, deep rough and bunkers (sigma m), as Woodbine, ER South and Stonehenge
# houses along the holes: Overture Maps footprints (buildings_overture.py), every one the holes can see (the game draws buildings up to 240 m round a hole)
OVERTURE_REACH = 300
OVERTURE_MIN_M2 = 40
ROOF_TRAIN = (-520, -400, 100, 470)   # buildings_detect.py: the subdivision inside the course, where Overture has every house: what the roof finder learns from
MARKERS = {'w': ('white', 0xeeeeee), 'y': ('blue', 0x2f6fd0), 'b': ('black', 0x26282b), 'r': ('gold', 0xd9b23a)}
