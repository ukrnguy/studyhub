"""Screenshots of each tab in the preview harness (tools/premium-preview.html), no Firebase.

Serve the repo root first:  python3 -m http.server 8765 --bind 127.0.0.1
Then:  python3 tools/premium-shots.py OUT_DIR [tab,tab,...]
"""
import os
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = 'http://127.0.0.1:8765'
OUT = sys.argv[1]
TABS = sys.argv[2].split(',') if len(sys.argv) > 2 else ['home', 'week', 'grades', 'progress']
SIZES = [('phone', 390, 844, 2), ('wide', 1280, 800, 1)]
os.makedirs(OUT, exist_ok=True)


def route(r):
    u = urlparse(r.request.url)
    if u.netloc != '127.0.0.1:8765':
        return r.abort()
    if not u.path.startswith(('/tools/', '/public/', '/config/', '/scripts/')):
        return r.continue_(url=ROOT + '/public' + u.path)
    return r.continue_()


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for name, w, h, s in SIZES:
        for t in TABS:
            pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=s)
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.route('**/*', route)
            pg.goto(f'{ROOT}/tools/premium-preview.html?tab={t}')
            pg.wait_for_timeout(1500)
            pg.evaluate("() => { const i = document.getElementById('intro'); if (i) i.hidden = true; }")
            pg.wait_for_timeout(600)
            pg.screenshot(path=f'{OUT}/{name}-{t}.png')
            if name == 'phone':
                for y in (700, 1500):
                    pg.evaluate(f'window.scrollTo(0, {y})')
                    pg.wait_for_timeout(500)
                    pg.screenshot(path=f'{OUT}/{name}-{t}-y{y}.png')
            if errs:
                print(name, t, errs[:3])
            pg.close()
    b.close()
