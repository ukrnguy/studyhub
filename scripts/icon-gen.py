# StudyHub icon: an amber bike chainring (32 teeth) whose spider is a check mark. Flat, one colour.
# Writes public/icons: app-192/512 (transparent mark), app-maskable-512 (mark on white, inside Android's safe zone),
# apple-touch-icon-180 (mark on white; iOS fills transparency with black). Run: python3 scripts/icon-gen.py
import math, asyncio
from playwright.async_api import async_playwright
C, AMBER = 256, '#ec8a2c'
def mark(col=AMBER):
    R_IN, R_ROOT, TEETH = 128, 176, 32
    teeth = ''.join(f'<rect x="{C - 9.5}" y="{C - R_ROOT - 17}" width="19" height="30" rx="7" transform="rotate({i * 360 / TEETH + 5.6} {C} {C})"/>' for i in range(TEETH))
    V = (240, 300)
    def reach(d, r=152):
        dx, dy = d; n = math.hypot(dx, dy); dx, dy = dx / n, dy / n
        bx, by = V[0] - C, V[1] - C; b = bx * dx + by * dy; c = bx * bx + by * by - r * r
        L = -b + math.sqrt(b * b - c); return (V[0] + dx * L, V[1] + dy * L)
    a, z = reach((-1, -0.82)), reach((0.62, -1))
    return (f'<g fill="{col}"><circle cx="{C}" cy="{C}" r="{(R_ROOT + R_IN) / 2}" fill="none" stroke="{col}" stroke-width="{R_ROOT - R_IN}"/>{teeth}</g>'
            f'<path d="M{a[0]:.1f} {a[1]:.1f} L{V[0]} {V[1]} L{z[0]:.1f} {z[1]:.1f}" fill="none" stroke="{col}" stroke-width="46" stroke-linejoin="round"/>')
def svg(size, scale, bg=None):
    back = f'<rect width="512" height="512" fill="{bg}"/>' if bg else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}">{back}'
            f'<g transform="translate(256 256) scale({scale}) translate(-256 -256)">{mark()}</g></svg>')
OUT = [('app-512', 512, 1.18, None), ('app-192', 192, 1.18, None), ('app-maskable-512', 512, 0.92, '#ffffff'), ('apple-touch-icon-180', 180, 0.92, '#ffffff')]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for name, size, scale, bg in OUT:
            pg = await b.new_page(viewport={'width': size, 'height': size})
            await pg.set_content(f'<body style="margin:0;background:transparent">{svg(size, scale, bg)}</body>')
            await pg.screenshot(path=f'public/icons/{name}.png', omit_background=bg is None); await pg.close()
        await b.close()
asyncio.run(main())
