import asyncio
from playwright.async_api import async_playwright
def svg(mask):
    # mask=True: full-bleed square, art inside the safe circle. Otherwise a rounded tile.
    r = 0 if mask else 112
    k = 0.86 if mask else 1   # shrink key art for the maskable safe zone
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
 <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1f45"/><stop offset=".42" stop-color="#5a3f78"/><stop offset=".68" stop-color="#e2774f"/><stop offset=".86" stop-color="#f6c06c"/></linearGradient>
 <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff1c9" stop-opacity=".95"/><stop offset=".35" stop-color="#ffc878" stop-opacity=".55"/><stop offset="1" stop-color="#ffb060" stop-opacity="0"/></radialGradient>
 <linearGradient id="trail" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff7ea" stop-opacity="0"/><stop offset=".45" stop-color="#fff7ea" stop-opacity=".75"/><stop offset="1" stop-color="#fff7ea"/></linearGradient>
 <clipPath id="tile"><rect width="512" height="512" rx="{r}"/></clipPath>
</defs>
<g clip-path="url(#tile)">
 <rect width="512" height="512" fill="url(#sky)"/>
 <g transform="translate(256 256) scale({k}) translate(-256 -256)">
  <circle cx="256" cy="318" r="170" fill="url(#glow)"/>
  <circle cx="256" cy="318" r="54" fill="#fff0c4"/>
  <path d="M96,330 C190,318 300,250 372,112" fill="none" stroke="url(#trail)" stroke-width="13" stroke-linecap="round"/>
  <path d="M372,112 l-22,10 16,12 z" fill="#fff7ea"/>
  <circle cx="376" cy="104" r="15" fill="#fff7ea"/>
 </g>
 <path d="M0,512 V{392 if not mask else 404} a56,56 0 0 1 56,-56 H456 a56,56 0 0 1 56,56 V512 Z" fill="#f5eddf"/>
 <rect x="{112 if not mask else 132}" y="{420 if not mask else 424}" width="{170 if not mask else 140}" height="20" rx="10" fill="#2b241d"/>
 <circle cx="{384 if not mask else 366}" cy="{432 if not mask else 432}" r="{22 if not mask else 18}" fill="none" stroke="#e0a23c" stroke-width="9"/>
</g></svg>'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for name,mask,size in [('icon-512',False,512),('maskable-512',True,512)]:
            pg = await b.new_page(viewport={'width': size, 'height': size})
            await pg.set_content(f'<body style="margin:0;background:transparent">{svg(mask).replace(chr(34)+"512"+chr(34)+" height="+chr(34)+"512"+chr(34), chr(34)+str(size)+chr(34)+" height="+chr(34)+str(size)+chr(34))}</body>')
            await pg.screenshot(path=f'{name}.png', omit_background=True)
            await pg.close()
        await b.close()
asyncio.run(main())
