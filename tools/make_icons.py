from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
ASSETS = ROOT / 'src' / 'assets'
SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
BG = (196, 62, 42, 255)
WHITE = (255, 255, 255, 255)
ACCENT = (255, 196, 61, 255)
CLEAR = (0, 0, 0, 0)
SCALE = 4


def mark(size, zoom=1.0, plate=None):
    n = size * SCALE
    im = Image.new('RGBA', (n, n), CLEAR)
    d = ImageDraw.Draw(im)
    if plate == 'square':
        d.rounded_rectangle((0, 0, n - 1, n - 1), radius=n * 0.22, fill=BG)
    elif plate == 'round':
        d.ellipse((0, 0, n - 1, n - 1), fill=BG)

    def p(x, y):
        return (n / 2 + (x - 0.5) * n * zoom, n / 2 + (y - 0.5) * n * zoom)

    d.polygon([p(0.27, 0.70), p(0.25, 0.90), p(0.47, 0.76)], fill=WHITE)
    d.rounded_rectangle((*p(0.16, 0.24), *p(0.84, 0.79)), radius=n * zoom * 0.21, fill=WHITE)
    d.ellipse((*p(0.315, 0.365), *p(0.635, 0.685)), fill=BG)
    d.ellipse((*p(0.405, 0.455), *p(0.545, 0.595)), fill=WHITE)
    d.line([p(0.60, 0.335), p(0.735, 0.13)], fill=BG, width=int(n * zoom * 0.17))
    a, b, w = p(0.60, 0.335), p(0.735, 0.13), int(n * zoom * 0.10)
    d.line([a, b], fill=ACCENT, width=w)
    for q in (a, b):
        d.ellipse((q[0] - w / 2, q[1] - w / 2, q[0] + w / 2, q[1] + w / 2), fill=ACCENT)
    return im.resize((size, size), Image.Resampling.LANCZOS)


def save_webp(im, path):
    im.save(path, 'WEBP', lossless=True, quality=100, method=6, exact=True)


def main():
    for name, size in SIZES.items():
        out = RES / f'mipmap-{name}'
        save_webp(mark(size, 0.92, 'square'), out / 'ic_launcher.webp')
        save_webp(mark(size, 0.80, 'round'), out / 'ic_launcher_round.webp')
        save_webp(mark(round(size * 2.25), 0.62), out / 'ic_launcher_foreground.webp')
    ASSETS.mkdir(parents=True, exist_ok=True)
    mark(384, 0.92, 'square').save(ASSETS / 'app-logo.png')
    mark(96, 0.92, 'square').save(ASSETS / 'app-mark.png')
    print('icons generated')


if __name__ == '__main__':
    main()
