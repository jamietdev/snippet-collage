"""Makes the link preview image and the home screen icons in public/.

    python3 tools/make-share-images.py

Needs Pillow (python3 -m pip install --user pillow). Rerun it after changing
the example collages or public/favicon.svg; the outputs are committed, so the
normal build does not need Python.

- public/share.jpg: 1200 x 630 link preview (Open Graph / X card), two
  example collages on white.
- public/apple-touch-icon.png (180), icon-192.png, icon-512.png: the favicon
  drawn full-bleed.
- public/icon-maskable-512.png: the favicon on white with room for Android's
  round and squircle masks (everything inside the central 80% circle).

Pillow writes no EXIF or other metadata unless asked, so nothing from the
source photos is carried over.
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / "src" / "site" / "examples"
PUBLIC = ROOT / "public"


def share_image():
    w, h = 1200, 630
    gap, height = 28, 550
    names = ["couple.jpg", "family.jpg"]
    pics = []
    for name in names:
        im = Image.open(EXAMPLES / name).convert("RGB")
        pics.append(im.resize((round(im.width * height / im.height), height), Image.LANCZOS))
    total = sum(p.width for p in pics) + gap * (len(pics) - 1)
    canvas = Image.new("RGB", (w, h), "#ffffff")
    x, y = (w - total) // 2, (h - height) // 2
    for p in pics:
        canvas.paste(p, (x, y))
        x += p.width + gap
    canvas.save(PUBLIC / "share.jpg", "JPEG", quality=85, optimize=True, progressive=True)


def favicon(size):
    """public/favicon.svg (a 32 x 32 grid) drawn at `size`, 8x supersampled."""
    s = size * 8 / 32
    im = Image.new("RGB", (size * 8, size * 8), "#333333")
    d = ImageDraw.Draw(im)
    box = lambda x0, y0, x1, y1: [round(x0 * s), round(y0 * s), round(x1 * s) - 1, round(y1 * s) - 1]
    # <rect x="8" y="8" width="11" height="14" fill="#fff"/>
    d.rectangle(box(8, 8, 19, 22), fill="#ffffff")
    # <rect x="14" y="12" width="11" height="13" stroke="#fff" stroke-width="2"/>: a 2-wide
    # outline centred on the edges, so 13..26 x 11..26 outside, 15..24 x 13..24 inside.
    for r in [(13, 11, 26, 13), (13, 24, 26, 26), (13, 11, 15, 26), (24, 11, 26, 26)]:
        d.rectangle(box(*r), fill="#ffffff")
    return im.resize((size, size), Image.LANCZOS)


def icons():
    favicon(180).save(PUBLIC / "apple-touch-icon.png", optimize=True)
    favicon(192).save(PUBLIC / "icon-192.png", optimize=True)
    favicon(512).save(PUBLIC / "icon-512.png", optimize=True)
    # The safe zone is a circle of radius 0.4 x 512 = 205; a square of side 280
    # reaches 198 at its corners.
    maskable = Image.new("RGB", (512, 512), "#ffffff")
    maskable.paste(favicon(280), ((512 - 280) // 2, (512 - 280) // 2))
    maskable.save(PUBLIC / "icon-maskable-512.png", optimize=True)


if __name__ == "__main__":
    share_image()
    icons()
