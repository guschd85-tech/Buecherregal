"""Schneidet die gerenderten Bilder zu (72 x 110, dreifache Auflösung) und erzeugt die Holzmaserung. Aufruf: python fertig.py <roh> <ziel>"""
import sys, pathlib, numpy as np
from PIL import Image, ImageFilter
roh, ziel = map(pathlib.Path, sys.argv[1:]); ziel.mkdir(exist_ok=True)
for n in [p.stem for p in sorted(roh.glob('[A-Z]*.png'))]:
    if n in ('Krone', 'Knauf', 'Leiste'):   # Zierrat am Regal: 24 x 4.8, 2.4 x 4 und 1.6 x 1.2 Einheiten
        b = Image.open(roh / f'{n}.png'); b.resize({'Krone': (720, 144), 'Knauf': (72, 120), 'Leiste': (48, 36)}[n], Image.LANCZOS).save(ziel / f'{n}.webp', quality=88, method=6); continue
    if n in ('Efeu', 'Perlen', 'Ampel'):   # hängen herab: 72 x 160 mit Standfläche bei 110, die Ampel 72 x 136 ab Aufhängung
        b = Image.open(roh / f'{n}.png'); o = b.getbbox()[1] if n == 'Ampel' else 476 - 419; h = 136 if n == 'Ampel' else 160
        b.crop((103, o, 377, o + round(h * 274 / 72))).resize((216, h * 3), Image.LANCZOS).save(ziel / f'{n}.webp', quality=86, method=6); continue
    b = Image.open(roh / f'{n}.png'); l, o, r, u = b.getbbox(); u = min(u, 486); m = 240 if abs((l + r) / 2 - 240) < 9 else (l + r) // 2
    k = max(1, 2 * max(m - l, r - m) / 274, (u - o) / 419)   # Breites etwas verkleinern
    b = b.crop((round(m - 137 * k), round(u - 419 * k), round(m + 137 * k), u)).resize((216, 330), Image.LANCZOS)
    if n == 'Lampe':   # warmer Schein um den Schirm
        s = Image.new('L', b.size, 0); s.paste(150, (45, 45, 171, 165)); s = s.filter(ImageFilter.GaussianBlur(30)); y, x = np.mgrid[0:330, 0:216]
        rand = np.clip(np.minimum.reduce([x, 215 - x, y]) / 40, 0, 1); g = Image.new('RGBA', b.size, (255, 196, 110, 0)); g.putalpha(Image.fromarray((np.array(s) * .62 * rand).astype('uint8'))); b = Image.alpha_composite(g, b)
    b.save(ziel / f'{n}.webp', quality=86, method=6)
# Maserung: in x-Richtung nahtlos, 640 x 48
R = np.random.default_rng(3); W, H = 640, 48; y, x = np.mgrid[0:H, 0:W]; f = np.zeros((H, W))
for k in range(60):
    a = R.integers(0, 5); f += np.sin(2 * np.pi * a * x / W + R.uniform(0, 6.3) + y * R.uniform(.15, 2.6) + .9 * np.sin(2 * np.pi * x / W + R.uniform(0, 6.3))) / (1 + .25 * k)
f = (f - f.min()) / np.ptp(f); f = .75 * f + .25 * R.random((H, 1)); a, b = np.array([150, 100, 56]), np.array([214, 163, 108])
Image.fromarray((a + (b - a) * f[..., None]).astype('uint8')).filter(ImageFilter.GaussianBlur(.4)).save(ziel / 'Holz.webp', quality=80, method=6)
