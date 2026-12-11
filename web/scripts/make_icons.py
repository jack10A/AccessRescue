"""Draw the AccessRescue app icons from the same shield-and-braille mark as public/favicon.svg.

    python web/scripts/make_icons.py

Standard library plus Pillow only. The output is committed, so a build never needs Python.
The mark (see Logo in src/components/ui.jsx): a shield carrying braille "a" (amber beacon dot) and "r".
"""
from pathlib import Path

from PIL import Image, ImageDraw

BG = (8, 15, 32)          # --bg: app icons sit on the dark background, like the installed app
SHIELD = (101, 230, 198)  # --accent
INK = (6, 36, 29)         # --accent-ink
BEACON = (255, 181, 71)
OUT = Path(__file__).resolve().parent.parent / 'public'

BOX_W, BOX_H = 32.0, 36.0
DOTS = [(18.6, 10.0), (18.6, 16.0), (18.6, 22.0), (24.0, 16.0)]
BEACON_DOT = (8.0, 10.0)
RADIUS = 2.35
GROW = 0.8   # the SVG strokes the shield 1.6 wide, so the filled shape is 0.8 larger all round


def cubic(p0, p1, p2, p3, n=24):
    out = []
    for i in range(1, n + 1):
        t = i / n
        u = 1 - t
        out.append((u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
                    u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]))
    return out


def shield_points():
    # M16 1.6 28.6 6.2 V16.4 C28.6 25 23.4 30.9 16 34.4 C8.6 30.9 3.4 25 3.4 16.4 V6.2 Z
    pts = [(16, 1.6 - GROW), (28.6 + GROW, 6.2), (28.6 + GROW, 16.4)]
    pts += cubic((28.6 + GROW, 16.4), (28.6 + GROW, 25), (23.4, 30.9 + GROW), (16, 34.4 + GROW))
    pts += cubic((16, 34.4 + GROW), (8.6, 30.9 + GROW), (3.4 - GROW, 25), (3.4 - GROW, 16.4))
    pts += [(3.4 - GROW, 6.2)]
    return pts


def draw(size: int) -> Image.Image:
    # Four times the target, then downsample: cheap anti-aliasing without extra dependencies.
    s = 4
    big = size * s
    canvas = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((0, 0, big - 1, big - 1), radius=big * 0.22, fill=BG + (255,))
    # the shield fills the middle 64% in height, leaving room for maskable crops
    unit = big * 0.64 / BOX_H
    ox = (big - BOX_W * unit) / 2
    oy = (big - BOX_H * unit) / 2
    tr = lambda p: (ox + p[0] * unit, oy + p[1] * unit)
    d.polygon([tr(p) for p in shield_points()], fill=SHIELD + (255,))
    for (x, y), colour in [(BEACON_DOT, BEACON)] + [(p, INK) for p in DOTS]:
        cx, cy = tr((x, y))
        r = RADIUS * unit
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=colour + (255,))
    return canvas.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, size in [('icon-192.png', 192), ('icon-512.png', 512), ('apple-touch-icon.png', 180)]:
        draw(size).save(OUT / name)
        print(f'wrote {OUT / name}')


if __name__ == '__main__':
    main()
