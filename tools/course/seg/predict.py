#!/usr/bin/env python3
"""Run a golf-feature segmentation model (Ariad U-Net, or a fine-tuned copy) over a course's 4-band NAIP.

  ~/.venvs/golfseg/bin/python predict.py <course> [--weights path.safetensors] [--out ~/golfseg/runs/<course>/<name>.npy]

Writes softmax probabilities, float16 [6, H, W], on a 0.6 m grid in the course's local metres (frame in <out>.json).
Classes: 0 background, 1 green, 2 tee, 3 fairway, 4 bunker, 5 water.
"""
import json, os, sys
import numpy as np
import rasterio
from rasterio.enums import Resampling
import torch
import segmentation_models_pytorch as smp
from safetensors.torch import load_file

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.expanduser('~/golfseg/ariad')
GSD = 0.6
T = 512
STRIDE = 320


def load_model(weights=None):
    cfg = json.load(open(os.path.join(MODEL, 'config.json')))
    cfg = {k: v for k, v in cfg.items() if not k.startswith('_')}
    m = smp.Unet(**cfg)
    sd = load_file(weights or os.path.join(MODEL, 'model.safetensors'))
    m.load_state_dict({k: v.float() for k, v in sd.items()})
    return m.float().eval()


def norm():
    p = json.load(open(os.path.join(MODEL, 'preprocessor_config.json')))
    return np.array(p['image_mean'], np.float32)[:, None, None], np.array(p['image_std'], np.float32)[:, None, None]


def naip_path(key):
    for f in ('naip2023_025.tif', 'naip.tif'):
        p = os.path.join(HERE, '..', 'courses', key, '.cache', f)
        if os.path.exists(p):
            return os.path.abspath(p)


def read_naip(path, gsd=GSD):
    with rasterio.open(path) as s:
        H = int(round((s.bounds.top - s.bounds.bottom) / gsd)); W = int(round((s.bounds.right - s.bounds.left) / gsd))
        a = s.read([1, 2, 3, 4], out_shape=(4, H, W), resampling=Resampling.average)
        fr = dict(e0=s.bounds.left, n1=s.bounds.top, gsd=gsd, W=W, H=H)
    return a, fr


def window(n):
    w = np.hanning(n + 2)[1:-1].astype(np.float32)
    return np.outer(w, w) + 1e-3


@torch.inference_mode()
def predict(model, a, tta=True):
    mean, std = norm()
    C, H, W = a.shape
    x = (a.astype(np.float32) - mean) / std
    ph, pw = max(0, T - H), max(0, T - W)
    x = np.pad(x, ((0, 0), (0, ph), (0, pw)), mode='reflect')
    Hp, Wp = x.shape[1:]
    acc = np.zeros((6, Hp, Wp), np.float32); wsum = np.zeros((Hp, Wp), np.float32)
    wn = window(T)
    ys = list(range(0, Hp - T + 1, STRIDE)); xs = list(range(0, Wp - T + 1, STRIDE))
    if ys[-1] != Hp - T: ys.append(Hp - T)
    if xs[-1] != Wp - T: xs.append(Wp - T)
    for y in ys:
        for x0 in xs:
            t = torch.from_numpy(x[None, :, y:y + T, x0:x0 + T].copy())
            p = model(t).softmax(1)
            if tta:
                p = p + model(t.flip(3)).softmax(1).flip(3) + model(t.flip(2)).softmax(1).flip(2)
                p = p / 3
            acc[:, y:y + T, x0:x0 + T] += p[0].numpy() * wn
            wsum[y:y + T, x0:x0 + T] += wn
        print('row', y, '/', Hp - T, flush=True)
    return (acc / wsum)[:, :H, :W]


def main():
    a = sys.argv[1:]
    key = a[0]
    weights = a[a.index('--weights') + 1] if '--weights' in a else None
    out = a[a.index('--out') + 1] if '--out' in a else os.path.expanduser(f'~/golfseg/runs/{key}/ariad.npy')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    torch.set_num_threads(os.cpu_count())
    img, fr = read_naip(naip_path(key))
    p = predict(load_model(weights), img)
    np.save(out, p.astype(np.float16))
    json.dump(fr, open(out[:-4] + '.json', 'w'))
    print('wrote', out, p.shape)


if __name__ == '__main__':
    main()
