#!/usr/bin/env python3
"""Fine-tune the Ariad U-Net on the hand-painted courses (game data as labels) plus the Danish orthophoto set.

  ~/.venvs/golfseg/bin/python train.py --courses woodbine,eagle_south,legends,augusta --minutes 45 --out ~/golfseg/ft.safetensors

Classes: 0 rough (anything unmarked), 1 green, 2 tee, 3 fairway, 4 bunker, 5 water. Outside a course's boundary is ignored.
The Danish images are RGB only: their NIR band is set to the training mean (0 after normalising), and US tiles drop NIR the same
way a quarter of the time, so the model learns from both.
"""
import os, random, sys, time
import numpy as np
import torch, torch.nn.functional as Fn
from PIL import Image
from safetensors.torch import save_file
import predict as P
import truth as T

DAN = os.path.expanduser('~/golfseg/danish')
DAN_GSD = 0.265     # 1:1000 screen captures; checked against green sizes (Danish median 8,679 px ~ 550-600 m2)
CROP = 384
IGN = 255


def us_course(key):
    img, fr = P.read_naip(P.naip_path(key))
    lab, inb, _ = T.game_classes(key, fr)
    lab = lab.copy(); lab[~inb] = IGN
    return img, lab


def danish():
    out = []
    names = sorted(os.listdir(os.path.join(DAN, 'lab')))
    for f in names:
        im = Image.open(os.path.join(DAN, 'x', 'ds', 'img', f[:-4] + '.jpg')).convert('RGB')
        lb = Image.open(os.path.join(DAN, 'lab', f))
        k = DAN_GSD / P.GSD
        sz = (max(1, round(im.width * k)), max(1, round(im.height * k)))
        im = np.asarray(im.resize(sz, Image.BILINEAR)).transpose(2, 0, 1)
        lb = np.asarray(lb.resize(sz, Image.NEAREST))
        out.append((f, im, lb))
    return out


def crop(img, lab, s=CROP):
    C, H, W = img.shape
    ph, pw = max(0, s - H), max(0, s - W)
    if ph or pw:
        img = np.pad(img, ((0, 0), (0, ph), (0, pw))); lab = np.pad(lab, ((0, ph), (0, pw)), constant_values=IGN)
        H, W = lab.shape
    for _ in range(20):
        y = random.randint(0, H - s); x = random.randint(0, W - s)
        l = lab[y:y + s, x:x + s]
        if (l != IGN).mean() > .3 and ((l > 0) & (l != IGN)).mean() > .02:
            break
    return img[:, y:y + s, x:x + s], l


def aug(x, y):
    k = random.randint(0, 3)
    x = np.rot90(x, k, (1, 2)); y = np.rot90(y, k)
    if random.random() < .5:
        x = x[:, :, ::-1]; y = y[:, ::-1]
    return np.ascontiguousarray(x), np.ascontiguousarray(y)


def main():
    a = sys.argv[1:]
    keys = a[a.index('--courses') + 1].split(',')
    minutes = float(a[a.index('--minutes') + 1]) if '--minutes' in a else 45
    out = os.path.expanduser(a[a.index('--out') + 1])
    use_dan = '--no-danish' not in a
    random.seed(1); torch.manual_seed(1)
    torch.set_num_threads(os.cpu_count())
    mean, std = P.norm()
    US = [us_course(k) for k in keys]
    DN = danish() if use_dan else []
    print('US', [u[0].shape for u in US], 'Danish', len(DN), flush=True)
    cnt = np.zeros(6)
    for _, l in US:
        cnt += np.bincount(l[l != IGN].ravel(), minlength=6)[:6]
    w = (cnt.sum() / np.maximum(cnt, 1)) ** .5; w = w / w.mean()
    print('class weights', np.round(w, 2), flush=True)
    W = torch.tensor(w, dtype=torch.float32)
    m = P.load_model(); m.train()
    opt = torch.optim.AdamW([{'params': m.encoder.parameters(), 'lr': 3e-5}, {'params': [p for n, p in m.named_parameters() if not n.startswith('encoder.')], 'lr': 1.5e-4}],
                            weight_decay=1e-4)
    B = 8; t0 = time.time(); step = 0
    while time.time() - t0 < minutes * 60:
        xs, ys = [], []
        for i in range(B):
            if DN and i % 2:
                _, im, lb = random.choice(DN)
                x, y = crop(im.astype(np.float32), lb)
                x = np.concatenate([x, np.broadcast_to(mean[3:], (1,) + x.shape[1:])], 0)   # no NIR: the mean
            else:
                im, lb = random.choice(US)
                x, y = crop(im, lb); x = x.astype(np.float32)
                if random.random() < .25:
                    x = x.copy(); x[3] = mean[3, 0, 0]
            x, y = aug(x, y)
            x = x * random.uniform(.9, 1.1) + random.uniform(-8, 8)   # brightness
            xs.append((x - mean) / std); ys.append(y.astype(np.int64))
        X = torch.from_numpy(np.stack(xs)).float(); Y = torch.from_numpy(np.stack(ys))
        lg = m(X)
        ce = Fn.cross_entropy(lg, Y, weight=W, ignore_index=IGN)
        pr = lg.softmax(1); valid = (Y != IGN)
        oh = Fn.one_hot(Y.clamp(max=5), 6).permute(0, 3, 1, 2).float() * valid[:, None]
        pr = pr * valid[:, None]
        dice = 1 - ((2 * (pr * oh).sum((0, 2, 3)) + 1) / (pr.sum((0, 2, 3)) + oh.sum((0, 2, 3)) + 1))[1:].mean()
        loss = ce + dice
        opt.zero_grad(); loss.backward(); opt.step(); step += 1
        if step % 10 == 0:
            print(f'step {step} {time.time() - t0:.0f}s ce {ce.item():.3f} dice {dice.item():.3f}', flush=True)
    m.eval()
    save_file({k: v.contiguous() for k, v in m.state_dict().items()}, out)
    print('saved', out, step, 'steps')


if __name__ == '__main__':
    main()
