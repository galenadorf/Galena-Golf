"""Danish dataset -> label PNGs (0 bg, 1 green, 2 tee, 3 fairway, 4 bunker, 5 water) beside the images, plus green sizes."""
import base64, io, json, os, zlib
import numpy as np
from PIL import Image
D = os.path.expanduser('~/golfseg/danish/x/ds')
OUT = os.path.expanduser('~/golfseg/danish/lab'); os.makedirs(OUT, exist_ok=True)
CL = {'green': 1, 'tee': 2, 'fairway': 3, 'bunker': 4, 'water': 5}
ORDER = ['fairway', 'tee', 'green', 'bunker', 'water']
areas = []
for f in sorted(os.listdir(os.path.join(D, 'ann'))):
    a = json.load(open(os.path.join(D, 'ann', f)))
    H, W = a['size']['height'], a['size']['width']
    lab = np.zeros((H, W), np.uint8)
    objs = sorted(a['objects'], key=lambda o: ORDER.index(o['classTitle']))
    for o in objs:
        b = o['bitmap']
        m = np.asarray(Image.open(io.BytesIO(zlib.decompress(base64.b64decode(b['data'])))))
        m = (m[..., 3] if m.ndim == 3 and m.shape[2] == 4 else (m[..., 0] if m.ndim == 3 else m)) > 0
        x, y = b['origin']
        h, w = m.shape
        lab[y:y + h, x:x + w][m[:H - y, :W - x]] = CL[o['classTitle']]
        if o['classTitle'] == 'green':
            areas.append(int(m.sum()))
    Image.fromarray(lab).save(os.path.join(OUT, f.replace('.jpg.json', '.png')))
print(len(os.listdir(OUT)), 'labels; green px median', int(np.median(areas)), 'n', len(areas))
