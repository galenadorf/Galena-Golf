"""Trim the raw recordings in sounds_raw/*.m4a to just the sound and write the game's files into ../../sounds/ (mono MP3, 96 kbps,
peak-normalised to -3 dBFS; the game sets each one's level). Needs PyAV (pip install av). Start: 12 ms before the sound first rises
above -48 dB of its peak; end: where the 5 ms envelope has dropped 60 dB below the peak, plus a short fade.
  sounds_raw/Driver.m4a -> sounds/driver.mp3    3-wood.m4a -> wood.mp3    Irons.m4a -> iron.mp3 (Iron.m4a is a duplicate)
  Wedges.m4a -> wedge.mp3    Putter.m4a -> putter.mp3    Ball_in_hole.m4a -> cup.mp3
Music: sounds_raw/Hole_7_background_music.m4a -> sounds/hole7-q.mp3, mono at 80 kbps, the silence before and after cut (the last second
holds the song's closing hit), a short fade at the end, the playing level is baked into the file (MUSIC_PEAK_DB), so it is quiet even where the browser ignores the game's volume setting (HOLE_SONGS vol is 1).
sounds_raw/Augusta_hole_1_music.m4a -> sounds/augusta1.mp3: Augusta hole 1's song, made exactly as the hole-7 song (mono, 80 kbps, silence cut, same peak level).
Around_the_world.mp3 -> sounds/cartmusic.mp3: the radio on the moving golf cart (`cartMusic*` in index.html). Mono at 64 kbps, 44.1 kHz, peak
-12 dBFS (the game scales it by distance from the cart and by the Song volume setting), leading and trailing silence cut, a short fade at the end.
Fart_01..07.m4a, Penis.m4a, then Fart_08..18.m4a -> sounds/fart1..19.mp3: trimmed like the strikes, mono at 96 kbps, the playing level baked in (FART_RMS_DB: the same loudness as the
hole-7 song at its Med setting, measured as RMS over the trimmed clip), so the game plays them at gain 1 (a pool, one picked at random: `fartTick`).
Outhouse.caf -> sounds/outhouse.mp3: Woodbine hole 14's outhouse (`outhouseSwing`), mono 96 kbps, cut at 11.3 s (room tone after), the farts' baked loudness, played at gain 1 (`outhouse`).
Bird_sounds_01..05.m4a -> sounds/bird1..5.mp3: the ambient birdsong pool (`birdTick`). Each is a 7-11 s bed of birds, kept whole (the ends have no silence to cut),
with a 0.3 s fade at each end, downsampled to 32 kHz, mono at 64 kbps, the playing level baked in (BIRD_RMS_DB), so the game plays them at gain ~1.
Augusta_birds_01..04.m4a -> sounds/augbird1..4.mp3: Augusta's own birdsong pool (`AUG_BIRD_POOL`, played by `birdTick` in place of the generic birds; stereo recordings mixed down to
mono), each trimmed of its leading and trailing silence (clip 1 starts with a second of it), a 0.3 s fade at each end, 32 kHz mono at 64 kbps, level baked in (AUG_BIRD_RMS_DB,
the other birds' loudest moments; the game plays them at 0.7 of that, `scene.birds.gain` in courses.json). The recordings carry a heavy broadband hiss (their calls stand only 13-16 dB
above it, against 22 dB for the other birds, so they sounded like white noise), so each is cleaned first by `denoise`: a 900 Hz high-pass for the rumble and an adaptive spectral gate
(each frequency's floor from its quietest frames, over-subtracted 3x, at most 24 dB down, smoothed over 3 bins by 3 frames so it does not turn watery): the calls keep their level
(within 1 dB) and the contrast comes up to 21-22 dB.
Plane.m4a -> sounds/plane.mp3: the banner plane's flyby (`SFX.plane`), trimmed to the sound (-45 dB), 0.4 s fades, 32 kHz mono at 64 kbps, level baked in (PLANE_RMS_DB, about what the old
synthesised drone was), played at gain 1.
Truck_horn.m4a -> sounds/truckhorn.mp3, Truck_rumble.m4a -> sounds/truckrumble.mp3: trimmed like the strikes, mono at 96 kbps (the rumble at 64), peak -3 dBFS;
the truck on the road plays one of the two at random (`SFX.honk`, TRUCK_SND), each with its own level there.
Cow_01..03.m4a -> sounds/cow1..3.mp3: the cows in the woods at Eagle Ridge South hole 3 (`makeCow`), trimmed like the strikes, mono at 96 kbps, peak -3 dBFS; the game sets the level by distance (`COW_POOL`).
Ball_hitting_scoreboard.m4a -> sounds/clang.mp3: a ball striking a steel scoreboard (`SFX.clang`, every leader board and scoreboard prop). The 2 s of room noise before
the strike is cut so the file starts 2 ms before the hit (the game plays it the moment the ball meets the board); the ring is kept to where it falls 40 dB under the
peak, with a 0.6 s fade into it; stereo mixed to mono, 32 kHz, 80 kbps, peak -3 dBFS (the game scales the level and length by how hard the ball hits).
Confetti.m4a -> sounds/confetti.mp3: the confetti (a birdie or better, `SFX.confetti`): a party popper's pop, then the paper fluttering down for about 3 s. Trimmed like
the strikes, but it starts 1 ms before the pop (so it sounds the moment the confetti flies), stereo mixed to mono, 96 kbps, peak -3 dBFS (the game plays it at CONFETTI_VOL).
Splash.m4a -> sounds/splash.mp3: a ball landing in water (`SFX.splash`, every course), made the same way (it starts 1 ms before the splash), played at SPLASH_VOL.
Santa (`makeSanta`): Jingle_bells.m4a -> sounds/jinglebells.mp3 (as he appears, `SFX.santa`), Thud.m4a -> sounds/thud.mp3 and Ho_ho_ho.mp3 ->
sounds/hohoho.mp3 (a ball hitting the sleigh or the team, `SFX.santaHit`: the thud, then the laugh): silence cut, mono 96 kbps, peak -3 dBFS.
Rerun after replacing a recording; commit sounds/ (the game loads it, sw.js caches it)."""
import os
import sys

import av
import numpy as np

from common import HERE, SOUNDS_RAW

SR = 48000
MUSIC_PEAK_DB = -15.5   # the song's loudest peak: -1.5 dBFS at full scale, 14 dB (a factor of .2) down
FART_RMS_DB = -44.8     # the song's RMS over the whole file is -35.7 dB; Med is x.35 (-9.1 dB)
BIRD_RMS_DB = -42.9     # a soft background: the raw beds sit near -35 dB RMS (was -42.0; 10 % quieter = -0.9 dB)
AUG_BIRD_ENV_DB = -38.9   # Augusta's four clips: their loudest moments (99th percentile of the 46 ms RMS envelope) as loud as the other birds' (-38.9 dB, the mean of bird1-5)
PLANE_RMS_DB = -36.0    # the raw recording is -24 dB RMS; the old synthesised drone was about -35
BIRDS = [f'Bird_sounds_{i:02d}' for i in range(1, 6)]   # bird1.mp3 ... in this order
FARTS = ['Fart_01', 'Fart_02', 'Fart_03', 'Fart_04', 'Fart_05', 'Fart_06', 'Fart_07', 'Penis'] + [f'Fart_{i:02d}' for i in range(8, 19)]   # fart1.mp3 ... in this order (fart9-19 are Fart_08-18)
MAP = {'Driver': 'driver', '3-wood': 'wood', 'Irons': 'iron', 'Wedges': 'wedge', 'Putter': 'putter', 'Ball_in_hole': 'cup'}
DEST = os.path.join(os.path.dirname(os.path.dirname(HERE)) if os.path.basename(HERE) == 'course' else HERE, 'sounds')


def load(path):
    c = av.open(path)
    r = av.AudioResampler(format='fltp', layout='mono', rate=SR)
    return np.concatenate([o.to_ndarray()[0] for fr in c.decode(audio=0) for o in r.resample(fr)])


def trim(x):
    env = np.sqrt(np.convolve(x ** 2, np.ones(240) / 240, 'same'))
    pk = env.max(); ip = int(np.argmax(env))
    a = int(np.nonzero(env > pk * 10 ** (-48 / 20))[0][0])
    below = np.nonzero(env[ip:] < pk * 10 ** (-60 / 20))[0]
    # the cup recording rattles: the end is the LAST time it is above -60 dB
    above = np.nonzero(env > pk * 10 ** (-60 / 20))[0]
    b = int(above[-1]) if len(above) else ip + (int(below[0]) if len(below) else len(x))
    a = max(0, a - int(.012 * SR)); b = min(len(x), b + int(.03 * SR))
    y = x[a:b].copy(); f = int(.02 * SR); y[-f:] *= np.linspace(1, 0, f) ** 2; y[:int(.002 * SR)] *= np.linspace(0, 1, int(.002 * SR))
    return y / np.abs(y).max() * 10 ** (-3 / 20), a / SR, b / SR


def trim_music(x, lead=.05, tail=.4, db=-45):
    env = np.sqrt(np.convolve(x ** 2, np.ones(2205) / 2205, 'same'))   # 46 ms rms
    on = np.nonzero(env > env.max() * 10 ** (db / 20))[0]
    a = max(0, int(on[0]) - int(lead * SR)); b = min(len(x), int(on[-1]) + int(tail * SR))
    y = x[a:b].copy(); f = int(.3 * SR); y[-f:] *= np.linspace(1, 0, f) ** 2
    return y / np.abs(y).max() * 10 ** (MUSIC_PEAK_DB / 20), a / SR, b / SR


def write(y, path, kbps=96, sr=SR):
    c = av.open(path, 'w', format='mp3')
    s = c.add_stream('libmp3lame', rate=sr); s.layout = 'mono'; s.bit_rate = kbps * 1000
    fr = av.AudioFrame.from_ndarray(y.astype(np.float32)[None, :], format='fltp', layout='mono'); fr.sample_rate = sr
    for p in s.encode(fr): c.mux(p)
    for p in s.encode(None): c.mux(p)
    c.close()


def music():
    p = os.path.join(SOUNDS_RAW, 'Hole_7_background_music.m4a')
    if os.path.exists(p):
        y, a, b = trim_music(load(p))
        write(y, os.path.join(DEST, 'hole7-q.mp3'), 80)
        print(f'Hole_7_background_music -> sounds/hole7-q.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / SR:.1f} s, {os.path.getsize(os.path.join(DEST, "hole7-q.mp3")) / 1048576:.2f} MB)')
    p = os.path.join(SOUNDS_RAW, 'Augusta_hole_1_music.m4a')
    if os.path.exists(p):
        y, a, b = trim_music(load(p)); d = os.path.join(DEST, 'augusta1.mp3')
        write(y, d, 80)
        print(f'Augusta_hole_1_music -> sounds/augusta1.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / SR:.1f} s, {os.path.getsize(d) / 1048576:.2f} MB)')


def cartmusic():
    p = os.path.join(SOUNDS_RAW, 'Around_the_world.mp3')
    if not os.path.exists(p):
        print('missing', p); return
    c = av.open(p); r = av.AudioResampler(format='fltp', layout='mono', rate=44100)
    x = np.concatenate([o.to_ndarray()[0] for fr in c.decode(audio=0) for o in r.resample(fr)])
    env = np.sqrt(np.convolve(x ** 2, np.ones(2205) / 2205, 'same')); on = np.nonzero(env > env.max() * 10 ** (-45 / 20))[0]
    y = x[max(0, int(on[0]) - 2205):min(len(x), int(on[-1]) + 17640)].copy(); f = int(.3 * 44100); y[-f:] *= np.linspace(1, 0, f) ** 2
    y = y / np.abs(y).max() * 10 ** (-12 / 20)
    d = os.path.join(DEST, 'cartmusic.mp3'); write(y, d, 64, 44100)
    print(f'Around_the_world -> sounds/cartmusic.mp3  ({len(y) / 44100:.1f} s, {os.path.getsize(d) / 1048576:.2f} MB)')


def farts():
    for i, nm in enumerate(FARTS, 1):
        p = os.path.join(SOUNDS_RAW, nm + '.m4a')
        if not os.path.exists(p):
            print('missing', p); continue
        y, a, b = trim(load(p))
        # a recording with a long stretch of digital silence after the sound (Fart_08 has 15 s of it, with stray blips): keep up to the silence
        n = int(.1 * SR); blk = np.array([np.abs(y[i:i + n]).max() for i in range(0, len(y), n)]); on = np.nonzero(blk > 10 ** (-60 / 20))[0]
        for k in range(len(blk) - 7):
            if (blk[k:k + 7] < 1e-6).all() and k > on[0]:
                y = y[:k * n].copy(); f = int(.05 * SR); y[-f:] *= np.linspace(1, 0, f); break
        y = y / np.sqrt((y ** 2).mean()) * 10 ** (FART_RMS_DB / 20)
        assert np.abs(y).max() < 10 ** (-12 / 20), p
        d = os.path.join(DEST, f'fart{i}.mp3'); write(y, d)
        print(f'{nm} -> sounds/fart{i}.mp3  kept {a:.2f}-{b:.2f} s  (peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


OUTHOUSE_END = 11.3   # s: the recording runs to 18.7 s, but after the burst at 10-10.5 s only room tone (-52 dB, 15 dB under the sound) is left


def outhouse():
    """sounds_raw/Outhouse.caf (mono Opus, 18.7 s) -> sounds/outhouse.mp3: Woodbine hole 14's outhouse (`outhouseSwing`), played in place of a fart, so it
    is made like them: mono 96 kbps, the playing level baked in (the RMS of the kept clip is FART_RMS_DB, the farts' loudness), played at gain 1. It is cut
    at OUTHOUSE_END with a 0.4 s fade, a 0.05 s lead kept."""
    p = os.path.join(SOUNDS_RAW, 'Outhouse.caf')
    if not os.path.exists(p):
        print('missing', p); return
    x = load(p)[:int(OUTHOUSE_END * SR)].copy(); f = int(.4 * SR); x[-f:] *= np.linspace(1, 0, f) ** 2
    y = x / np.sqrt((x ** 2).mean()) * 10 ** (FART_RMS_DB / 20)
    d = os.path.join(DEST, 'outhouse.mp3'); write(y, d)
    print(f'Outhouse -> sounds/outhouse.mp3  ({len(y) / SR:.1f} s, peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


def birds():
    from scipy.signal import resample_poly
    for i, nm in enumerate(BIRDS, 1):
        p = os.path.join(SOUNDS_RAW, nm + '.m4a')
        if not os.path.exists(p):
            print('missing', p); continue
        y, a, b = trim_music(load(p), .02, .1)
        y = resample_poly(y, 2, 3).astype(np.float32); sr = 32000   # 48 kHz -> 32 kHz
        f = int(.3 * sr); y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
        y = y / np.sqrt((y ** 2).mean()) * 10 ** (BIRD_RMS_DB / 20)
        assert np.abs(y).max() < 10 ** (-6 / 20), p
        d = os.path.join(DEST, f'bird{i}.mp3'); write(y, d, 64, sr)
        print(f'{nm} -> sounds/bird{i}.mp3  {len(y) / sr:.1f} s  (peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


def denoise(x, sr=SR, hp=900, beta=3.0, gmin_db=-24, floor_pct=25, nper=2048):
    from scipy.ndimage import uniform_filter
    from scipy.signal import butter, istft, sosfiltfilt, stft
    x = sosfiltfilt(butter(4, hp, 'high', fs=sr, output='sos'), x)            # the rumble: birdsong sits above about 1.5 kHz
    f, t, Z = stft(x, sr, nperseg=nper, noverlap=nper * 3 // 4); mag = np.abs(Z)
    noise = np.percentile(mag, floor_pct, axis=1, keepdims=True)              # each frequency's floor: its quiet frames (the calls are intermittent)
    g = np.clip(1 - beta * noise ** 2 / (mag ** 2 + 1e-20), 10 ** (gmin_db / 20), 1)
    g = np.maximum(uniform_filter(g, size=(3, 3)), 10 ** (gmin_db / 20))      # smoothed over 3 bins x 3 frames: no musical noise
    _, y = istft(Z * g, sr, nperseg=nper, noverlap=nper * 3 // 4); return y[:len(x)]


def augusta_birds():
    from scipy.signal import resample_poly
    for i in range(1, 5):
        nm = f'Augusta_birds_{i:02d}'; p = os.path.join(SOUNDS_RAW, nm + '.m4a')
        if not os.path.exists(p):
            print('missing', p); continue
        y, a, b = trim_music(denoise(load(p)), .02, .1, -40)   # (load mixes the stereo down to mono; denoise cleans the hiss; -40 dB: clip 1 opens with 1.4 s of faint hiss that -45 dB keeps)
        y = resample_poly(y, 2, 3).astype(np.float32); sr = 32000
        f = int(.3 * sr); y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
        n = int(.046 * sr); env = np.sqrt(np.convolve(y ** 2, np.ones(n) / n, 'same'))
        y = y / np.percentile(env, 99) * 10 ** (AUG_BIRD_ENV_DB / 20)
        assert np.abs(y).max() < 10 ** (-6 / 20), p
        d = os.path.join(DEST, f'augbird{i}.mp3'); write(y, d, 64, sr)
        print(f'{nm} -> sounds/augbird{i}.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / sr:.1f} s, peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


CROWD_POLITE_DB = -38   # the median 0.5 s level of the cheer before the game's crowd bus (gain 2.5, +8 dB): about -30 dB out, what the synthesised polite applause peaked at


def crowd_polite():
    from scipy.signal import resample_poly
    for src, dst in (('Augusta_polite_cheer', 'crowdpolite1'), ('Augusta_soft_clapping', 'crowdpolite2')):
        p = os.path.join(SOUNDS_RAW, src + '.m4a')
        if not os.path.exists(p):
            print('missing', p); continue
        y, a, b = trim_music(load(p), .05, .1, -40)   # (the file has 1.9 s of near silence before the swell and 2.5 s after the fade)
        y = resample_poly(y, 2, 3).astype(np.float32); sr = 32000
        f = int(.25 * sr); y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
        h = sr // 2; w = [np.sqrt(np.mean(y[k:k + h] ** 2)) for k in range(0, len(y) - h, h)]
        y = y / np.median([v for v in w if v > np.max(w) * .1]) * 10 ** (CROWD_POLITE_DB / 20)
        assert np.abs(y).max() < 10 ** (-6 / 20), np.abs(y).max()
        d = os.path.join(DEST, dst + '.mp3'); write(y, d, 64, sr)
        print(f'{src} -> sounds/{dst}.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / sr:.1f} s, peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


def _lp(y, sr, f):
    from scipy.signal import butter, sosfilt
    return sosfilt(butter(4, f, 'low', fs=sr, output='sos'), y).astype(np.float32)


def _med_db(y, sr, db):
    h = sr // 2; w = [np.sqrt(np.mean(y[k:k + h] ** 2)) for k in range(0, len(y) - h, h)]
    return y / np.median([v for v in w if v > np.max(w) * .1]) * 10 ** (db / 20)


def crowd_more():
    from scipy.signal import resample_poly
    sr = 32000; rs = lambda y: resample_poly(y, 2, 3).astype(np.float32)
    # the roar: the user's crowd cheer, faded in over 1.5 s and out over 2.5 s; median level -30 dB before the crowd bus (about the synthesised roar's)
    p = os.path.join(SOUNDS_RAW, 'Augusta_crowd_cheer.m4a')
    if os.path.exists(p):
        y, a, b = trim_music(load(p), .05, .1, -40); y = rs(y)
        fi, fo = int(1.5 * sr), int(2.5 * sr); y[:fi] *= np.sin(np.linspace(0, np.pi / 2, fi)) ** 2; y[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
        y = _med_db(y, sr, -30); assert np.abs(y).max() < .5
        d = os.path.join(DEST, 'crowdroar.mp3'); write(y, d, 64, sr)
        print(f'cheer -> sounds/crowdroar.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / sr:.1f} s, peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')
    # the murmur: muffled (a 4th-order low-pass at 1 kHz), a seamless loop (the last 2 s cross-faded into the first 2 s), RMS -20 dB; the game plays it at a low gain
    p = os.path.join(SOUNDS_RAW, 'Augusta_crowd_murmur.m4a')
    if os.path.exists(p):
        y, a, b = trim_music(load(p), 0, 0, -40); y = _lp(rs(y), sr, 1000)
        c = int(2 * sr); t = np.linspace(0, np.pi / 2, c)
        # equal-power: the loop starts with the file's first 2 s fading in over the file's tail fading out
        loop = np.concatenate([y[:c] * np.sin(t) + y[-c:] * np.cos(t), y[c:-c]])
        loop = _med_db(loop, sr, -20); assert np.abs(loop).max() < .5
        d = os.path.join(DEST, 'crowdmurmur.mp3'); write(loop, d, 48, sr)
        print(f'murmur -> sounds/crowdmurmur.mp3  ({len(loop) / sr:.1f} s loop, peak {20 * np.log10(np.abs(loop).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')
    # the groan: trimmed, 80 ms in, 0.4 s out; the loudest 0.5 s at -32 dB before the bus
    p = os.path.join(SOUNDS_RAW, 'Augusta_groan.m4a')
    if os.path.exists(p):
        y, a, b = trim_music(load(p), .05, .15, -40); y = rs(y)
        fi, fo = int(.08 * sr), int(.4 * sr); y[:fi] *= np.linspace(0, 1, fi); y[-fo:] *= np.linspace(1, 0, fo)
        h = sr // 2; pk = max(np.sqrt(np.mean(y[k:k + h] ** 2)) for k in range(0, len(y) - h, h // 4)); y = y / pk * 10 ** (-32 / 20); assert np.abs(y).max() < .5
        d = os.path.join(DEST, 'crowdgroan.mp3'); write(y, d, 64, sr)
        print(f'groan -> sounds/crowdgroan.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / sr:.1f} s, peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


def plane():
    from scipy.signal import resample_poly
    p = os.path.join(SOUNDS_RAW, 'Plane.m4a')
    if not os.path.exists(p):
        print('missing', p); return
    y, a, b = trim_music(load(p), .05, .3)
    y = resample_poly(y, 2, 3).astype(np.float32); sr = 32000
    f = int(.4 * sr); y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
    y = y / np.sqrt((y ** 2).mean()) * 10 ** (PLANE_RMS_DB / 20)
    assert np.abs(y).max() < 10 ** (-6 / 20)
    d = os.path.join(DEST, 'plane.mp3'); write(y, d, 64, sr)
    print(f'Plane -> sounds/plane.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / sr:.1f} s, peak {20 * np.log10(np.abs(y).max()):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


def trucks():
    for nm, dst, kbps in (('Truck_horn', 'truckhorn', 96), ('Truck_rumble', 'truckrumble', 64)):
        p = os.path.join(SOUNDS_RAW, nm + '.m4a')
        if not os.path.exists(p):
            print('missing', p); continue
        y, a, b = trim(load(p)); d = os.path.join(DEST, dst + '.mp3'); write(y, d, kbps)
        print(f'{nm} -> sounds/{dst}.mp3  kept {a:.2f}-{b:.2f} s  (rms {20 * np.log10(np.sqrt((y ** 2).mean())):.1f} dB, {os.path.getsize(d) / 1024:.1f} KB)')


def cows():
    for i in (1, 2, 3):
        p = os.path.join(SOUNDS_RAW, f'Cow_{i:02d}.m4a')
        if not os.path.exists(p):
            print('missing', p); continue
        y, a, b = trim(load(p)); d = os.path.join(DEST, f'cow{i}.mp3'); write(y, d)
        print(f'Cow_{i:02d} -> sounds/cow{i}.mp3  kept {a:.2f}-{b:.2f} s  ({len(y) / SR:.1f} s, {os.path.getsize(d) / 1024:.1f} KB)')


def scoreboard():
    from scipy.signal import resample_poly
    p = os.path.join(SOUNDS_RAW, 'Ball_hitting_scoreboard.m4a')
    if not os.path.exists(p):
        print('missing', p); return
    x = load(p); pk = np.abs(x).max()
    a = max(0, int(np.nonzero(np.abs(x) > pk * .1)[0][0]) - int(.002 * SR))   # the strike: the first sample over -20 dB of the peak, less 2 ms
    env = np.sqrt(np.convolve(x ** 2, np.ones(2205) / 2205, 'same')); ep = env.max()
    b = a + int(np.nonzero(env[a:] < ep * 10 ** (-40 / 20))[0][0])
    y = x[a:b].copy(); f = int(.6 * SR); y[-f:] *= np.linspace(1, 0, f) ** 2; y[:int(.001 * SR)] *= np.linspace(0, 1, int(.001 * SR))
    y = resample_poly(y, 2, 3).astype(np.float32); sr = 32000
    y = y / np.abs(y).max() * 10 ** (-3 / 20)
    d = os.path.join(DEST, 'clang.mp3'); write(y, d, 80, sr)
    print(f'Ball_hitting_scoreboard -> sounds/clang.mp3  kept {a / SR:.3f}-{b / SR:.2f} s  ({len(y) / sr:.2f} s, {os.path.getsize(d) / 1024:.1f} KB)')


def onset(name, dst):
    """sounds_raw/<name>.m4a -> sounds/<dst>.mp3, played the moment its event happens: it starts 1 ms before the hit (the first sample over -40 dB of
    the peak, not trim's 12 ms) and ends as trim's does; mono, 96 kbps, peak -3 dBFS"""
    p = os.path.join(SOUNDS_RAW, name + '.m4a')
    if not os.path.exists(p):
        print('missing', p); return
    x = load(p); _, _, b = trim(x)
    a = max(0, int(np.nonzero(np.abs(x) > np.abs(x).max() * 10 ** (-40 / 20))[0][0]) - int(.001 * SR))
    y = x[a:int(b * SR)].copy(); f = int(.02 * SR); y[-f:] *= np.linspace(1, 0, f) ** 2; y[:int(.001 * SR)] *= np.linspace(0, 1, int(.001 * SR))
    y = y / np.abs(y).max() * 10 ** (-3 / 20)
    d = os.path.join(DEST, dst + '.mp3'); write(y, d)
    print(f'{name} -> sounds/{dst}.mp3  kept {a / SR:.2f}-{b:.2f} s  ({len(y) / SR:.1f} s, {os.path.getsize(d) / 1024:.1f} KB)')


def onset_sounds():
    onset('Confetti', 'confetti')
    onset('Splash', 'splash')

def santa():
    """Santa's three sounds (see the module docstring). The thud starts 1 ms before the hit; the others at the first sound within 30 dB of their loudest
    (the bells' recording has a click in its first half second and 3 s of room tone before the bells: skipped)."""
    for src, dst, skip in (('Thud.m4a', 'thud', 0), ('Jingle_bells.m4a', 'jinglebells', .5), ('Ho_ho_ho.mp3', 'hohoho', 0)):
        p = os.path.join(SOUNDS_RAW, src)
        if not os.path.exists(p):
            print('missing', p); continue
        lead = .001 if dst == 'thud' else .05
        y, a, b = trim_music(load(p)[int(skip * SR):], lead, .2, -30)
        f = int((.001 if dst == 'thud' else .02) * SR); y[:f] *= np.linspace(0, 1, f)
        y = y / np.abs(y).max() * 10 ** (-3 / 20)
        d = os.path.join(DEST, dst + '.mp3'); write(y, d)
        print(f'{src} -> sounds/{dst}.mp3  kept {a + skip:.2f}-{b + skip:.2f} s  ({len(y) / SR:.1f} s, {os.path.getsize(d) / 1024:.1f} KB)')


def main():
    santa()
    music()
    cartmusic()
    farts()
    outhouse()
    birds()
    augusta_birds()
    crowd_polite()
    crowd_more()
    plane()
    trucks()
    cows()
    scoreboard()
    onset_sounds()
    os.makedirs(DEST, exist_ok=True)
    for src, dst in MAP.items():
        p = os.path.join(SOUNDS_RAW, src + '.m4a')
        if not os.path.exists(p):
            print('missing', p); continue
        y, a, b = trim(load(p))
        write(y, os.path.join(DEST, dst + '.mp3'))
        print(f'{src:13s} -> sounds/{dst}.mp3  kept {a:.3f}-{b:.3f} s  ({len(y) / SR * 1000:.0f} ms, {os.path.getsize(os.path.join(DEST, dst + ".mp3")) / 1024:.1f} KB)')


if __name__ == '__main__':
    sys.exit(main())
