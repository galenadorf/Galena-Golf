"""Eagle Ridge North Course, Eagle Ridge Resort & Spa, 444 Eagle Ridge Drive, Galena IL: everything the pipeline needs to know about this one course.

Each course is a folder under courses/ holding this file, its git-ignored downloads (.cache/) and its painted masks and generated
files (out/). common.py loads the course picked by --course <key> (or GALENA_COURSE; woodbine when neither is given).
"""
NAME = 'Eagle Ridge North Course'
ORIGIN = (42.3980, -90.3340)  # lat, lon: the middle of the course
OSM_WAY = 295902642           # the leisure=golf_course way: its outline is the course (the resort's South, East and General share the area)

# areas, in local metres [e0, n0, e1, n1]. The outline runs about -1010..1010 east, -700..700 north (wider than it is tall).
DETAIL = (-1150, -850, 1150, 850)        # the course and its edges: 1 m terrain, aerial, lidar
WIDE = (-2800, -2400, 2800, 2400)        # the horizon: coarse terrain only
DEM_AREA = (-1350, -1200, 1350, 1200)    # the coarse terrain grid in the game's data
ROAD_AREA = (-1150, -850, 1150, 850)     # the side roads are clipped to this (the game's 2 m class grid: engine gr in courses.json)

# elevation sources (USGS): the 1 m DEM project name in TNM download URLs, and the lidar point cloud on s3://usgs-lidar-public
DEM_PROJECT = 'IL_8County_PlusChampaign_2019_B19'
LIDAR_EPT = 'IL_8County_PlusChampaign_B2_2019'

# roads drawn beside the course (None / [] for none). US 20 is south of the resort, off the map, so there is no highway with traffic.
# Side roads are for looks: OSM names, one tuple per road (the card: roadways left of #1, #2 and #18 are out of bounds). Eagle Ridge
# Drive runs beside 1, 2, 9, 10 and 18, Walnut Hill Road beside 1, 9, 10, 12, 14 and 15, Thunder Bay Road beside 2, 3, 6 and 7.
HIGHWAY = None
SIDE_ROADS = [('Eagle Ridge Drive',), ('Walnut Hill Road',), ('Thunder Bay Road',)]
ROUND_ROADS = True   # build.py rounds the side roads' corners
ALL_ROADS = True      # build.py draws every OSM road near a hole, not just the SIDE_ROADS names (the game draws only what is in view)
OSM_CARTPATHS = True  # no painted cart paths: build.py takes OSM's golf=cartpath lines, joined across the roads

# the official scorecard (eagleridge.com, pdf/doc-2016-north-scorecard), yards. Men's stroke index. Roger B. Packard, opened 1977.
# White is also rated for women (75.2/137), Jade 71.9/130 for women; Forward tees (64.8/116) not used.
# Women's stroke index 9 3 1 17 5 13 7 11 15 / 18 8 10 16 6 2 12 4 14.
PAR = [4, 5, 4, 3, 5, 4, 4, 3, 4, 4, 5, 4, 3, 4, 5, 3, 4, 4]
HCP = [15, 5, 1, 9, 11, 13, 7, 17, 3, 18, 8, 10, 16, 6, 4, 12, 2, 14]
TEES = {  # name: (rating, slope, yards per hole)
    'black': (73.6, 136, [369, 533, 446, 204, 508, 362, 402, 165, 397, 329, 533, 413, 185, 433, 566, 180, 439, 420]),
    'gold': (71.4, 131, [362, 501, 416, 182, 482, 349, 357, 147, 377, 325, 527, 390, 146, 383, 529, 159, 411, 385]),
    'white': (69.7, 127, [334, 486, 394, 151, 464, 336, 334, 135, 360, 275, 515, 376, 132, 344, 511, 140, 396, 369]),
    'jade': (67.0, 121, [313, 429, 383, 145, 457, 287, 318, 129, 247, 272, 418, 326, 114, 294, 483, 133, 372, 348]),
}
ALT = {}  # no alternate tee lengths
RELIEF_OFF_WATER = True   # build.py leaves the lidar relief off the ponds, creeks and their banks (Lake Galena's flat shore was edged in 2 m steps)
# the layers painted on all_edit.py's map (all_read.py reads only these): fairways, greens, tee boxes, bunkers and played-tee dots.
# The rough, deep rough (no fescue: the game makes it from the distance to play), trees, water, cart paths, boundary and props are
# left as OSM and the lidar give them.
PAINT = ('fairway', 'green', 'tee', 'bunker', 'tee_dot')
# fairways join their greens by a 6 m closing, not the convex hull: the hull ran straight lines past the greenside bunkers (2026-12-15);
# the real approaches are painted lime on the pair pictures (hole_pairs.py)
FAIRWAY_LINK_CLOSE = 6
# the game's four tee-marker slots: w is the set played, y/b/r the others (tee set, marker colour)
OVERTURE_REACH = 2000     # buildings_overture.py, buildings_lidar.py: every building of the mapped area, not only those along a hole
OVERTURE_MIN_M2 = 30
ROOF_TRAIN = (60, -10, 440, 400)   # buildings_detect.py: the houses round 15, where every roof has a footprint: what the roof finder learns from
# buildings_lidar.py: roofs Overture lacks, found on the 2025 aerial and the lidar and looked at one by one (2026-12-15)
ROOFS_PICKED = [(140, 845), (-287, 845), (913, 845), (-873, 836), (-366, 820), (212, 697), (812, 591), (-536, 395), (1140, 283), (375, 234), (-976, 149), (422, 16),
                (-1004, -20), (-57, -26), (1056, -73), (-1064, -78), (-383, -270), (834, -286), (-1146, -534), (-994, -539), (-894, -545), (-681, -603),
                (510, -784), (-183, -841)]
ROOFS_TRACED = [
    [(642.1, 485.9), (645.4, 486.8), (655.4, 486.8), (655.4, 478), (667.5, 478.4), (668.8, 476), (668.8, 470.5), (666.7, 468.8), (653.3, 469.3), (652, 475), (643.8, 476.3)],   # a house going up, east of 13
    [(1024.4, 466.6), (1019.8, 459.1), (1022.5, 457), (1021, 453.8), (1027.3, 452), (1036.5, 447), (1042.8, 453.7), (1034.8, 462)],   # new house by the main road
    [(449, 223.2), (458, 223.2), (458, 227), (468.6, 227.2), (468.6, 214.7), (465.7, 213.8), (449.4, 213.8)],   # above 15
    [(-988.2, -226.9), (-982.8, -225.3), (-978.6, -226.9), (-973.6, -230.7), (-973.2, -234), (-969.8, -234.4), (-969.8, -239.8), (-973.2, -243.2), (-977.3, -240.7), (-982.8, -233.2), (-988.2, -231)],   # west of 6
    [(-125.4, -404.2), (-122.5, -405), (-116.7, -397.9), (-111.3, -399.2), (-113.3, -405), (-104.6, -413.3), (-107.1, -417.1), (-113.3, -419.2), (-115.8, -421), (-118.3, -417.5), (-122.9, -413.8), (-126.3, -412.5)],   # south of 17
    [(161.7, -416.5), (165.8, -409), (174.2, -410.7), (175.8, -413.6), (188.8, -418.2), (188.8, -425.7), (186.3, -430.3), (181.7, -433.2), (177.9, -433.2), (170, -430.3), (163.3, -426.9), (157.9, -425.7)],   # new house south of 16
    [(-1019.8, -558.3), (-1016.8, -550.8), (-1012.3, -550), (-1009.3, -554.6), (-1005.2, -559.2), (-1013.1, -564.6)],   # house and garage south-west
    [(-1024.3, -559.2), (-1017.7, -563.8), (-1019.8, -566.7), (-1026.3, -562.9)],
    [(-1122.6, -192.7), (-1116.8, -198.1), (-1121.8, -203.9), (-1128, -198.9)],   # garage
    [(-340.8, -234), (-333.3, -241.8), (-340.8, -248.3), (-349.2, -240.4)],   # south of the road at 17
    [(610.5, -106.2), (613.8, -102), (621.8, -101.6), (625.5, -105.3), (623.8, -113.7), (618, -112.4)],   # in the south-east woods
    [(1047.5, 72.3), (1058.3, 68.5), (1052.1, 58.5), (1040.8, 63.1)],   # house and shed south-east of 14
    [(1048, 78.5), (1053.7, 78.5), (1053.7, 73.5), (1048, 73.5)],
    [(-913.6, -544.6), (-909.4, -538.8), (-901.9, -542.9), (-907.3, -549.2)],   # garage
    [(-377.4, -720.5), (-352.6, -726.9), (-355.5, -742.8), (-381.6, -737.4)],   # barn with solar panels
    [(-185.8, 654.2), (-172.8, 649.6), (-170.2, 649.6), (-165.2, 648.8), (-162.3, 646.3), (-148.1, 640.8), (-156, 630.8), (-160.6, 632), (-163.1, 635.8),
     (-175, 636.5), (-177, 640.4), (-193.3, 646.3)],   # the orange-roofed resort building beside 10
]
TREES_OFF_PONDS = True        # build.py: no tree stands in the lake or a pond
CREEK_TREES_BANK = True       # nor in the creek: those go onto its banks
TREES_OFF_BUILDINGS = True    # build.py: a tree or shrub the lidar saw where a building stands was its roof
TREES_OFF_TEES_GREENS = True   # build.py takes any tree out of a tee box or off a green (17th green, 18th tees, 11th white tee)

# tee sets put in the tee box the card yardage points to, where the nearest-box rule picked the wrong one: hole -> {tee set: centre of its box}
# (hole 11: black (533 yd), gold (527), white (515) and jade (418) are the four boxes 536, 526, 513 and 414 yd from the green along the line)
TEE_BOXES = {6: {'gold': (-689.0, -356.2), 'black': (-689.0, -356.2)},
             11: {'black': (-20.2, 662.5), 'gold': (-7.9, 670.8), 'white': (5.6, 675.5), 'jade': (92.6, 648.3)}}
TEE_SHIFT = {6: {'gold': (0, 1.7), 'black': (0, -1.7)}}   # the two tees share that box: gold in front, black behind
OB_TO_ROAD = [('Territory Drive', (-331, -45), (62, -385))]   # 17 plays to the road on its south side (user, 2026-12-15)
TEE_MOVED = [((-687.8, -352.4), [(-689.7, -361.6), (-694.5, -356.7), (-688.4, -350.8), (-683.6, -355.7)])]   # 6's back box, where the user painted it (objects picture, 2026-12-15)

# cart-path bridges over the creek, at OSM's bridge=yes cart-path ways (and one crossing OSM maps no bridge for): (east, north, deck bearing in degrees
# counter-clockwise from east, length m, hole). build.py writes them as `cartBridges`; the game builds a 2.6 m wide deck with rails (buildCartBridges).
CART_BRIDGES = [
    (78.5, 667.3, 169.8, 10, 11),     # hole 11: the long path crosses a stream with no bridge mapped
    (850.1, 210.4, 118.9, 10, 13),    # hole 13
    (798.5, 144.8, 33.2, 11, 14),     # hole 14
    (115.1, 0.9, 89.1, 10, 15),       # hole 15
    (161.4, -92.5, 0.6, 10, 15),      # hole 15, the second
    (253.6, -284.3, 49.1, 8, 16),     # hole 16
]

MARKERS = {'w': ('gold', 0xd9b23a), 'y': ('black', 0x26282b), 'b': ('white', 0xeeeeee), 'r': ('jade', 0x2f8f6f)}

FINAL_SMOOTH = dict(fescue=(2.5, 1.5))   # the painted deep rough's corners and wobbles (course_paint.py, 2026-12-15)
DEEP_ONLY_ROUGH = True   # deep rough only takes the place of regular rough: never over water, creeks, paths, roads, buildings or anything mown
SMOOTH_MORE = True   # build.py low-passes every mapped line and outline (creeks, roads, cart paths; bunkers, tees, fairways, greens, ponds), area kept
