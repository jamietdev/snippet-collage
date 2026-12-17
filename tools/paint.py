"""Paints every watercolour texture the app uses: python3 tools/paint.py src/paint
Needs numpy, scipy and Pillow. Same seed, same paintings."""
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

out = sys.argv[1]
rng = np.random.default_rng(7)
PAPER = np.array([255, 255, 255.0])


def noise(h, w, s, stretch=1, wrap=True):
    n = gaussian_filter(rng.standard_normal((h, w)), (s, s * stretch), mode="wrap" if wrap else "reflect")
    return n / n.std()


def pigment(c):
    return -np.log(np.clip(np.array(c, float), 4, 254) / PAPER)


def wash(mask, colours, amp=0.2, low=70, edge=0.9, blooms=0):
    """Pigment settles unevenly, pools at the rim and blends between colours."""
    h, w = mask.shape
    d = distance_transform_edt(np.pad(mask, 1))[1:-1, 1:-1] if not mask.all() else np.full((h, w), 1e3)
    den = 1 + amp * noise(h, w, low) + amp * 0.45 * noise(h, w, low / 4) + 0.04 * noise(h, w, 0.9) + 0.04 * noise(h, w, 3)
    den += edge * np.exp(-d / 2.4) + edge * 0.22 * np.exp(-d / 14)
    yy, xx = np.mgrid[:h, :w]
    wob = noise(h, w, 26)
    for _ in range(blooms):
        r = rng.uniform(0.1, 0.22) * w
        q = np.hypot(xx - rng.uniform(0, w), yy - rng.uniform(0, h)) + 0.05 * w * wob - r
        den += np.where(q < 0, -0.22 * (1 - np.exp(q / (0.15 * r))), 0) + 0.12 * np.exp(-((q / 5) ** 2))
    K = np.zeros((h, w, 3))
    weights = np.stack([np.exp(1.5 * noise(h, w, low * 1.6)) for _ in colours])
    weights /= weights.sum(0)
    for part, c in zip(weights, colours):
        K += part[..., None] * pigment(c)
    return PAPER * np.exp(-np.clip(den, 0.2, 3)[..., None] * K)


def save(name, rgb, mask=None, quality=84):
    rgb = np.clip(rgb, 0, 255)
    if mask is None:
        im = Image.fromarray(rgb.astype("uint8"), "RGB")
    else:
        a = np.clip(gaussian_filter(mask.astype(float), 0.8), 0, 1) * 255
        im = Image.fromarray(np.dstack([rgb, a]).astype("uint8"), "RGBA")
    im.save(f"{out}/{name}.webp", quality=quality, method=6)
    return im


BLUE, GREEN = (205, 227, 241), (212, 234, 217)

# Dabs the photos sit on: one loaded brush pressed to paper.
for i, colours in enumerate([[BLUE], [GREEN], [BLUE, GREEN], [(214, 232, 238), GREEN]], 1):
    n = 340
    yy, xx = np.mgrid[:n, :n] / n * 2 - 1
    r = (np.abs(xx) ** 3.4 + np.abs(yy) ** 3.4) ** (1 / 3.4)
    m = r < 0.9 + 0.022 * noise(n, n, 26) + 0.012 * noise(n, n, 7)
    dab = wash(m, colours, low=40, blooms=1, edge=0.8)
    if i != 3:  # Painted but unused; skipping it would change every later picture.
        save(f"dab{i}", dab, m)

# A darker stroke, no longer used. Still painted, so the random sequence (and
# with it every picture below) stays the same.
h, w = 120, 360
yy, xx = np.mgrid[:h, :w]
e = 5 + 0.8 * noise(h, w, 12) + 1.3 * noise(h, w, 34)
m = (xx > e) & (xx < w - e) & (yy > e) & (yy < h - e)
wash(m, [(52, 104, 122), (58, 116, 108)], amp=0.1, low=30, edge=0.25)

# Full-page washes for collage backgrounds, each with a small copy for its swatch.
WASHES = {
    "river": [(176, 211, 233), (186, 221, 199)],
    "sky": [(172, 206, 234), (206, 226, 241)],
    "meadow": [(188, 218, 178), (214, 231, 190)],
    "apricot": [(250, 212, 180), (252, 228, 190)],
    "lavender": [(211, 204, 235), (198, 214, 238)],
    "lemon": [(252, 238, 176), (238, 238, 190)],
}
for name, colours in WASHES.items():
    n = 1500
    im = save(f"wash-{name}", wash(np.ones((n, n), bool), colours, amp=0.22, low=110, blooms=7), quality=80)
    im.resize((72, 72), Image.LANCZOS).save(f"{out}/wash-{name}-small.webp", quality=80)

# ---- leaves -----------------------------------------------------------------
W, H, S = 640, 820, 3


def lens(x, y, length, width, angle, sharp=1.25):
    """A leaf blade from its base at (x, y); 0 degrees points up."""
    t = np.linspace(0, 1, 40)
    half = width * np.sin(np.pi * t) ** sharp * (1.18 - 0.36 * t)
    px = np.r_[half, -half[::-1]]
    py = -np.r_[t, t[::-1]] * length
    a = np.radians(angle)
    return list(zip((x + px * np.cos(a) - py * np.sin(a)) * S, (y + px * np.sin(a) + py * np.cos(a)) * S))


def sheet(draw):
    im = Image.new("L", (W * S, H * S), 0)
    draw(ImageDraw.Draw(im))
    m = np.array(im.resize((W, H), Image.LANCZOS)) / 255.0
    return m + 0.06 * gaussian_filter(rng.standard_normal((H, W)), 5) / 0.056 > 0.5


def stem(d, pts, width):
    d.line([(x * S, y * S) for x, y in pts], fill=255, width=int(width * S), joint="curve")


def curve(bend, y0, y1, n=60):
    t = np.linspace(0, 1, n)
    return [(W / 2 + bend * np.sin(np.pi * u * 0.9), y0 + (y1 - y0) * u) for u in t]


def leaf(d):
    d.polygon(lens(320, 690, 640, 165, 4), fill=255)
    stem(d, [(320, 690), (300, 800)], 11)
    d.line([(322 * S, 690 * S), (358 * S, 120 * S)], fill=0, width=4 * S)
    for i in range(6):
        y = 600 - i * 78
        x = 327 + (690 - y) * 0.063
        for s in (-1, 1):
            d.line([(x * S, y * S), ((x + s * (112 - 9 * i)) * S, (y - 84) * S)], fill=0, width=3 * S)


def sprig(d):
    p = curve(46, 800, 130)
    stem(d, p, 8)
    for i in range(6):
        x, y = p[12 + i * 8]
        for s in (-1, 1):
            d.polygon(lens(x + s * 6, y - (14 if s > 0 else 0), 215 - 16 * i, 50 - 4 * i, s * (56 - 4 * i) + 4), fill=255)
    d.polygon(lens(*p[-1], 120, 30, -8), fill=255)


def fern(d):
    p = curve(-60, 805, 70, 80)
    stem(d, p, 7)
    for i in range(21):
        x, y = p[14 + i * 3]
        L = 235 * np.sin(np.pi * (0.22 + 0.76 * i / 20)) ** 0.8 + 14
        for s in (-1, 1):
            d.polygon(lens(x, y, L, 13.5, s * 68 - 4, 0.8), fill=255)


def seaweed(d):
    t = np.linspace(0.02, 1, 260)
    lobe = np.abs(np.sin(5 * np.pi * t)) ** 0.7
    half = 250 * np.sin(np.pi * np.minimum(1, t * 0.94 + 0.04)) ** 0.5 * (0.15 + 0.85 * lobe)
    cx = 320 + 40 * np.sin(np.pi * t * 1.3)
    y = 800 - 720 * t
    right = list(zip((cx + half) * S, (y - 0.5 * half) * S))
    left = list(zip((cx - half) * S, (y - 0.5 * half) * S))
    d.polygon(right + left[::-1], fill=255)


def ginkgo(d):
    pts = []
    for a in np.linspace(-72, 72, 160):
        notch = 1 - 0.42 * np.exp(-((a - 3) / 7) ** 2)
        r = (455 + 14 * np.sin(a * 0.5) + 9 * np.sin(a * 1.3)) * notch
        pts.append(((320 + r * np.sin(np.radians(a)) * 0.72) * S, (600 - r * np.cos(np.radians(a)) * 1.05) * S))
    d.polygon([(320 * S, 606 * S)] + pts, fill=255)
    stem(d, [(320, 590), (326, 690), (350, 790)], 11)
    for a in range(-60, 61, 12):
        r = np.radians(a)
        d.line([((320 + 120 * np.sin(r) * 0.72) * S, (600 - 120 * np.cos(r)) * S),
                ((320 + 380 * np.sin(r) * 0.72) * S, (600 - 390 * np.cos(r)) * S)], fill=0, width=2 * S)


def flower(d):
    p = [(330, 340), (326, 560), (300, 800)]
    stem(d, p, 9)
    d.polygon(lens(318, 690, 200, 38, 58), fill=255)
    d.polygon(lens(322, 620, 170, 34, -56), fill=255)
    for k in range(7):
        a = k * 360 / 7
        x, y = 330 + 34 * np.sin(np.radians(a)), 270 - 34 * np.cos(np.radians(a))
        d.polygon(lens(x, y, 205, 62, a, 0.75), fill=255)
    d.ellipse([(312 * S, 252 * S), (348 * S, 288 * S)], fill=255)


LEAVES = {
    "leaf": (leaf, [(132, 180, 150), (160, 196, 150)]),
    "sprig": (sprig, [(112, 160, 190), (136, 184, 188)]),
    "fern": (fern, [(142, 178, 124), (112, 166, 146)]),
    "seaweed": (seaweed, [(104, 150, 198), (124, 178, 200)]),
    "ginkgo": (ginkgo, [(240, 206, 122), (222, 212, 142)]),
    "flower": (flower, [(168, 158, 212), (140, 170, 212)]),
}
for name, (draw, colours) in LEAVES.items():
    m = sheet(draw)
    im = save(f"leaf-{name}", wash(m, colours, amp=0.24, low=34, edge=0.5, blooms=2), m, 88)
    im.resize((W // 5, H // 5), Image.LANCZOS).save(f"{out}/leaf-{name}-small.webp", quality=84)
