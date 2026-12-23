#!/usr/bin/env python3
import sys
import tempfile

from PIL import Image
from playwright.sync_api import sync_playwright

from e2e_vozneli import APP, Run, serve
from make_icons import BG, mark

OUT = APP / 'store'
LANGS = {'vi': 'vi-VN', 'en': 'en-US'}


def lesson(run, page):
    f = run.go('/webapp/leccion?id=es-a1-cafe-001', 'leccion.html')
    f.evaluate('(x) => LessonView.open(x)', page)
    f.wait_for_timeout(700)
    return f


def role_play(run):
    f = lesson(run, 'speak')
    f.locator('#turn .vz-input').fill('Quiero una café, por favor')
    f.locator('#turn [data-a=check]').click()
    f.wait_for_timeout(400)
    f.evaluate("document.querySelector('#turn').scrollIntoView({ block: 'center' })")


SHOTS = [
    ('1-home', lambda run: run.page.evaluate("AppNav.show('home')")),
    ('2-dialogue', lambda run: lesson(run, 'dialogue')),
    ('3-role-play', role_play),
    ('4-grammar', lambda run: run.go('/webapp/grammar#/topic/es-a1-ser-intro', 'grammar.html')),
    ('5-words', lambda run: run.go('/webapp/palabras?word=' + run.word, 'palabras.html')),
    ('6-sounds', lambda run: run.go('/webapp/sonidos', 'sonidos.html')),
]


def art():
    mark(512, 0.92, 'square').save(OUT / 'icon-512.png')
    im = Image.new('RGB', (1024, 500), BG[:3])
    logo = mark(420, 1.0)
    im.paste(logo, (302, 40), logo)
    im.save(OUT / 'feature-1024x500.png')


def main():
    OUT.mkdir(exist_ok=True)
    art()
    srv, errors = serve(), []
    with sync_playwright() as pw:
        for lang, locale in LANGS.items():
            folder = OUT / 'shots' / lang
            folder.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory() as tmp:
                ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 360, 'height': 640}, device_scale_factor=3, locale=locale, color_scheme='light', service_workers='block')
                run = Run(ctx)
                run.open()
                run.ready()
                run.page.click('#oSkip')
                run.page.wait_for_timeout(1500)
                f = run.go('/webapp/palabras', 'palabras.html')
                run.word = f.evaluate("fetch('palabras_' + VOCAB.topics[0].id + '.json').then((r) => r.json()).then((rows) => rows.find((x) => x.noun && x.note).id)")
                run.close_app()
                for name, show in SHOTS:
                    show(run)
                    run.page.wait_for_timeout(900)
                    for frame in run.page.frames:
                        frame.evaluate('document.activeElement && document.activeElement.blur()')
                    run.page.screenshot(path=str(folder / f'{name}.png'))
                    if not run.page.evaluate("document.getElementById('webapp').hidden"):
                        run.close_app()
                errors += run.errors
                ctx.close()
    srv.shutdown()
    for p in sorted(OUT.rglob('*.png')):
        print(p.relative_to(APP), 'x'.join(map(str, Image.open(p).size)), f'{p.stat().st_size // 1024} KB')
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
