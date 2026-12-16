"""Lacoma Golf Course (Blue), 8080 Timmerman Drive, East Dubuque IL (Jo Daviess County): everything the pipeline needs to know about this one course (an alpha build from OpenStreetMap).

Each course is a folder under courses/ holding this file, its git-ignored downloads (.cache/) and its generated files (out/).
common.py loads the course picked by --course <key> (or GALENA_COURSE; woodbine when neither is given).
"""
NAME = 'Lacoma Golf Course (Blue)'
ORIGIN = (42.4854, -90.62454)  # lat, lon: the middle of the course
OSM_WAY = 295902636

DETAIL = (-950, -900, 950, 900)          # the course and its edges: 1 m terrain, aerial, lidar
WIDE = (-2400, -2400, 2400, 2400)        # the horizon: coarse terrain only
DEM_AREA = (-1150, -1100, 1150, 1100)      # the coarse terrain grid in the game's data
ROAD_AREA = (-950, -900, 950, 900)       # the side roads are clipped to this (the game's 2 m class grid: engine gr in courses.json)

DEM_PROJECT = 'IL_8County_PlusChampaign_2019_B19'
LIDAR_EPT = 'IL_8County_PlusChampaign_B2_2019'

HIGHWAY = None
SIDE_ROADS = []
ROUND_ROADS = True
ALL_ROADS = True
OSM_CARTPATHS = True

# the scorecard (golfpass.com, 2026), yards. Men's stroke index. Par 71. The Blue course is the club's 18 untagged holes in OSM (the Gold, Red and Par 3 nines share the land).
# Ratings: blue 72.9/125, white 70.7/120 (the set the crew played in 2021), gold 68.3/115 (women 73.3/122), red (women) 70.0/115.
PAR = [5, 4, 4, 4, 4, 4, 3, 5, 3, 4, 4, 3, 4, 4, 5, 4, 3, 4]
HCP = [3, 13, 5, 11, 9, 7, 15, 1, 17, 6, 8, 18, 12, 14, 2, 10, 16, 4]
TEES = {  # name: (rating, slope, yards per hole)
    'blue': (72.9, 125, [518, 365, 440, 375, 418, 415, 217, 524, 190, 420, 414, 200, 373, 377, 517, 404, 209, 438]),
    'white': (70.7, 120, [495, 356, 398, 341, 399, 400, 175, 475, 170, 382, 370, 185, 342, 340, 495, 370, 185, 417]),
    'gold': (68.3, 115, [477, 332, 344, 295, 370, 350, 151, 433, 149, 365, 355, 165, 314, 280, 472, 358, 167, 386]),
    'red': (70.0, 115, [448, 286, 328, 276, 325, 311, 120, 390, 134, 319, 337, 142, 286, 265, 442, 291, 154, 312]),
}
HOLE_BOX = (-950, -900, 950, 900)   # osm.py: the course is the holes named in HOLE_WAYS
HOLE_WAYS = [492845359, 492845363, 492845367, 492845372, 492845377, 492845386, 492845393, 492845399, 492846577, 492846580, 492846585, 492846590, 496376816, 496376829, 496376830, 496376832, 496376833, 496376838]
KEEP_NEAR_HOLES = 45
OUTLINE_BUFFER = 70
ALT = {}
RELIEF_OFF_WATER = True
PAINT = ('fairway', 'green', 'tee', 'bunker', 'tee_dot')
TREES_OFF_TEES_GREENS = True
# tee sets put in the box named by its centre where the nearest-box rule picks the wrong one (checked against the card: a box's straight distance to the green, and the 2019 canopy over it)
TEE_BOXES = {
    # 3 (user, 2026-12-15): blue, white and gold share one box, back to front; the box south of it (E-24 N254) is the Gold Course's 2nd tee
    3: {'blue': (-34.0, 262.0), 'white': (-22.5, 264.5), 'gold': (-13.5, 267.0)},
    # 4 (user, 2026-12-15): blue behind white in one box, gold behind red in the other; the box at E462 N211 is the Gold Course's 5th tee, and the
    # one at E525 N200 points down the Gold Course's 3rd, with woods between it and this fairway
    4: {'blue': (533.0, 152.8), 'white': (527.0, 150.0), 'gold': (464.5, 136.0), 'red': (451.5, 128.5)},
    16: {'blue': (311.5, -392), 'white': (314.5, -392), 'gold': (317.5, -392), 'red': (320.5, -392)},   # the clear box at the card's 370 yd (the nearest-box rule picks the shaded one 28 m east)
}
# 13, 14 and 17: tees under canopy with no clear box at the card yardage, so a longer strip is cleared # every hole: no tree whose crown reaches the 70 m x 18 m
# corridor straight out of the tee along the hole line (OSM's tees and lines here are rough: several tees stood in the woods, 7, 11, 13, 14, 17, with the
# aerial's canopy right in front)
TREES_OFF_TEE_FRONT = {'all': (70, 9), 13: (150, 9), 14: (150, 9), 17: (110, 9)}
SMOOTH_MORE = True
FINAL_ROUND = dict(fair=(3, 3), water=(2.5, 0), fescue=(3, 1.5), bound=(3, 3))
SMOOTH_PAINTED = True
FINAL_SMOOTH = dict(fair=2.0, fescue=(2.5, 1.5), sand=1.0)   # build.py: the last area-keeping smoothing of the fairways, deep rough and bunkers, as at Woodbine
TREES_GONE = True   # trees_aerial.py: a 2019 lidar tree with no canopy on the 2023 aerial was felled since (several stood on bare grass by hole 1)
WATER_OFF = True   # build.py: no ponds, creek or streams (2026-12-01: OSM's and the DEM creek taken off, to be painted afresh on the hole pictures)
TEES_OFF_PATHS = .5   # m: tee boxes slid clear of the paved paths the user painted (cartpaths_paint.py, 2026-12-15)
TREES_OFF_PATHS = 1.0   # m: trunks moved this far off the paths' edges
# OSM bunkers the course does not have, by the number on the 2026-12-01 hole pictures (user, 2026-12-15); 12's 14 is 13's 20
BUNKERS_DROP = [(223.9, -39.5), (225.7, 76.9), (91.2, 63.5), (67.1, 43.2), (-41.2, 177.9),   # 18: 28, 29 (= 5's 18), 31, 32, 34
                (294.4, -236.7), (260.1, -215.2),                                              # 17: 11, 12
                (204.6, 86.2), (353.8, -62.8), (376.1, -62.0), (365.2, -81.4), (530.2, -17.1),  # 5: 17, 21, 22, 23, 24
                (219.5, -392.9), (-18.6, -399.9), (-46.0, -438.5), (-86.5, -460.2), (-99.6, -460.5)]   # 13: 20, 21, 22, 23, 24
MARKERS = {'w': ('white', 0xeeeeee), 'y': ('blue', 0x2f6fd0), 'b': ('gold', 0xd9b23a), 'r': ('red', 0xc0392b)}

