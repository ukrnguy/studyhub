"""Screenshots of the notifications panel in the preview harness. Serve the repo root on 8765 first."""
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = 'http://127.0.0.1:8765'
OUT = sys.argv[1]


def route(r):
    u = urlparse(r.request.url)
    if u.netloc != '127.0.0.1:8765':
        return r.abort()
    if not u.path.startswith(('/tools/', '/public/', '/config/', '/scripts/')):
        return r.continue_(url=ROOT + '/public' + u.path)
    return r.continue_()


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for name, w, h, s in [('phone', 390, 844, 2), ('wide', 1280, 800, 1)]:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=s)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route('**/*', route)
        pg.goto(f'{ROOT}/tools/premium-preview.html?tab=home')
        pg.wait_for_timeout(1500)
        pg.evaluate("() => { const i = document.getElementById('intro'); if (i) i.hidden = true; }")
        pg.click('#bell')
        pg.wait_for_timeout(900)
        pg.screenshot(path=f'{OUT}/{name}-closed.png')
        notes = pg.query_selector_all('#inbox .note summary')
        for n in notes[2:4]:
            n.click()
        pg.wait_for_timeout(500)
        pg.screenshot(path=f'{OUT}/{name}-open.png')
        if errs:
            print(name, errs[:3])
        pg.close()
    b.close()
