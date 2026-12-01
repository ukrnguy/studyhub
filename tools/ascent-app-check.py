"""End-to-end check of Ascent inside the app shell (Task 4), without Firebase.

Start a static server at the repo root first (this script starts nothing):
    python3 -m http.server 8765 &
    python3 tools/ascent-app-check.py [base_url]
The app asks for /media, /fonts, /icons and /vendor at the site root; those requests are mapped to public/.
PNGs go to /tmp/ascent-app-shots/. Exits 1 on console errors or a failed check.
"""
import os
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765').rstrip('/')
PAGE = ROOT + '/tools/ascent-app-preview.html'
OUT = '/tmp/ascent-app-shots'
SIZES = [('phone', 360, 740, 2), ('wide', 1280, 800, 1)]
HOST = urlparse(ROOT).netloc


def route(r):
    u = urlparse(r.request.url)
    if u.netloc != HOST:
        return r.abort()  # no outside network: weather, fonts, SDKs
    if not u.path.startswith(('/tools/', '/public/', '/config/', '/scripts/')):
        return r.continue_(url=ROOT + '/public' + u.path)
    return r.continue_()


CALLS = "name => __app.calls.filter(c => c[0] === name).map(c => c[1])"
# The question on screen and the right answer for it, from the deck the app was given.
ANSWER = """() => {
  const q = document.querySelector('.asc-q').textContent, set = document.querySelector('.asc-set').textContent;
  const c = __app.state.data.deck.cards.find(c => c.front === q && (c.set || '') === set);
  return c ? c.answer : null;
}"""
CARD_READY = """prev => { const c = document.querySelector('.asc-card'), b = [...document.querySelectorAll('.asc-opt')];
  return c && !c.classList.contains('off') && b.length === 4 && b.every(x => !x.disabled) && document.querySelector('.asc-q').textContent !== prev; }"""


def main():
    os.makedirs(OUT, exist_ok=True)
    problems = []

    def check(ok, msg):
        print(('ok   ' if ok else 'FAIL ') + msg)
        if not ok:
            problems.append(msg)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for name, w, h, scale in SIZES:
            ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale)
            ctx.route('**/*', route)
            page = ctx.new_page()
            errors = []
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: errors.append(str(e)))

            def shot(label):
                path = f'{OUT}/{name}-{label}.png'
                page.screenshot(path=path)
                print('saved', path)

            def film():
                return page.evaluate("(() => { const f = document.getElementById('film'); return { src: f.getAttribute('src'), paused: f.paused }; })()")

            def open_picker():
                page.locator('[data-act="ascent"]').click()
                page.wait_for_selector('#asc-pick.on')
                page.wait_for_timeout(500)

            def close_game():
                page.get_by_role('button', name='Close').click()
                page.wait_for_timeout(1100)

            page.goto(PAGE)
            page.wait_for_function('window.__app && document.querySelector(".ascent-card")')
            page.wait_for_timeout(1500)
            check(page.evaluate('__app.state.gotControls === true'), f'{name}: controls snapshot loaded (gotControls true)')
            shot('1-today')
            card = page.locator('.ascent-card').inner_text()
            check('Ascent' in card and 'Best 4,200 km' in card, f'{name}: Today card shows Ascent and "Best 4,200 km" ({card!r})')
            f0 = film()
            check(bool(f0['src']) and not f0['paused'], f'{name}: footage plays on Today ({f0})')

            # Back from the picker leaves everything as it was
            open_picker()
            page.locator('.ap-back').click()
            page.wait_for_timeout(450)
            check(page.evaluate("!document.body.classList.contains('ascent') && document.getElementById('asc-pick').hidden"), f'{name}: Back closes the picker')

            # Picker: Math preselected, Chem note shown
            open_picker()
            shot('2-picker')
            pre = page.evaluate("[document.querySelector('.ap-mode.on')?.dataset.mode, document.activeElement?.dataset.mode]")
            check(pre == ['math100', 'math100'], f'{name}: last mode (Math) preselected and focused ({pre})')
            check('Chem scene coming' in page.locator('[data-mode="chem103"]').inner_text(), f'{name}: Chem shows "Chem scene coming"')
            check(page.evaluate("document.body.classList.contains('ascent')"), f'{name}: body.ascent while picking')

            # Math: the dissolve, then the pad
            page.locator('[data-mode="math100"]').click()
            page.wait_for_selector('#ascent .asc')
            page.wait_for_timeout(350)
            shot('3-dissolve-mid')
            page.wait_for_timeout(700)
            shot('4-pad')
            dis = page.evaluate("""(() => { const r = document.getElementById('ascent'), s = getComputedStyle(document.getElementById('stage'));
              return { dur: getComputedStyle(r).transitionDuration, op: getComputedStyle(r).opacity, tf: s.transform, filt: s.filter, on: document.body.classList.contains('ascent-on') }; })()""")
            check(dis['dur'] == '0.8s' and dis['op'] == '1' and dis['on'], f'{name}: game root faded in over 0.8 s ({dis})')
            check(dis['tf'].startswith('matrix(1.08') and 'brightness(0)' in dis['filt'], f'{name}: footage scaled up and black ({dis["tf"]}, {dis["filt"]})')
            check(page.locator('.asc-best').inner_text() == 'Best 4,200 km', f'{name}: pad shows "Best 4,200 km"')
            check('math' in page.locator('.asc-kicker').text_content().lower(), f'{name}: pad kicker says Math')
            check(film()['paused'], f'{name}: footage paused while the game is open')

            # A lecture ends while he plays: roll call must wait (if it is late enough in the day to fake one)
            lec = page.evaluate("""(() => { const now = Date.now(), loc = new Date(now - 6 * 3600e3), m = loc.getUTCHours() * 60 + loc.getUTCMinutes();
              if (m < 100) return false;
              const t = (x) => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
              __app.state.data.week.days[0].items.unshift({ kind: 'event', title: 'MATH 100 LEC A1', time: t(m - 80) + '–' + t(m - 30) });
              __app.ui.render(); return true; })()""")
            if lec:
                page.wait_for_timeout(1300)
                check(page.evaluate("document.getElementById('attend').hidden"), f'{name}: roll call held back during the game')

            # Fly: answer cards with the right option, read from the deck
            page.get_by_role('button', name='Begin ascent').click()
            prev, seen = '', set()
            for i in range(6):
                page.wait_for_function(CARD_READY, arg=prev, timeout=10000)
                prev = page.locator('.asc-q').inner_text()
                seen.add(prev)
                if i == 2 and name == 'phone':
                    # leave the app for 7 s mid-card: the 6 s card clock must not run out, and the footage must stay paused
                    page.evaluate("Object.defineProperty(document, 'hidden', {configurable: true, get: () => true}); document.dispatchEvent(new Event('visibilitychange'))")
                    page.wait_for_timeout(7000)
                    page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
                    page.wait_for_timeout(200)
                    alive = page.evaluate("[...document.querySelectorAll('.asc-opt')].every(b => !b.disabled) && !document.querySelector('.asc-opt.no')")
                    check(alive, f'{name}: card still open after 7 s in the background')
                    check(film()['paused'], f'{name}: footage stays paused on return to the app')
                ans = page.evaluate(ANSWER)
                check(ans is not None, f'{name}: card {i + 1} "{prev}" found in the deck')
                idx = page.evaluate("a => [...document.querySelectorAll('.asc-opt')].findIndex(b => b.textContent === a)", ans)
                check(idx >= 0, f'{name}: card {i + 1} right answer is on screen')
                page.locator('.asc-opt').nth(max(idx, 0)).click()
                page.wait_for_timeout(150)
                right = page.evaluate("!!document.querySelector('.asc-opt.ok') && !document.querySelector('.asc-opt.no')")
                check(right, f'{name}: card {i + 1} answered right')
            page.wait_for_timeout(900)
            shot('5-flight')
            page.get_by_role('button', name='Save best & land').click()
            page.wait_for_timeout(1300)
            saves = page.evaluate(CALLS, 'saveRecall')
            last = saves[-1] if saves else None
            check(bool(last) and last[0] == 'math100' and isinstance(last[1], (int, float)) and last[1] >= 4200 and len(last[2]) == len(seen) > 0,
                  f'{name}: Save best & land -> saveRecall(math100, {last and last[1]}, {last and len(last[2])} boxes for {len(seen)} cards seen)')
            shot('6-landed')

            # × leaves: boxes + last written, best untouched; game gone; footage back
            n = len(saves)
            close_game()
            saves = page.evaluate(CALLS, 'saveRecall')
            ex = saves[n] if len(saves) > n else None
            check(bool(ex) and ex[0] == 'math100' and ex[1] is None and len(ex[2]) == len(seen), f'{name}: × -> saveRecall(math100, None, boxes) ({ex and ex[:2]})')
            gone = page.evaluate("!document.getElementById('ascent') && !document.querySelector('.asc') && !document.body.classList.contains('ascent') && !document.body.classList.contains('ascent-on')")
            check(gone, f'{name}: game removed after ×')
            f1 = film()
            check(bool(f1['src']) and not f1['paused'], f'{name}: footage resumed after × ({f1})')
            if lec:
                page.wait_for_timeout(1200)
                check(not page.evaluate("document.getElementById('attend').hidden"), f'{name}: roll call comes up once the game is closed')
                shot('7-rollcall-after')
                page.locator('#att-later').click()
                page.wait_for_timeout(500)

            # Chem: plays on the rocket pack, kicker says Chem; the Today card then follows the last mode
            open_picker()
            page.locator('[data-mode="chem103"]').click()
            page.wait_for_selector('#ascent .asc')
            page.wait_for_timeout(1100)
            shot('8-chem-pad')
            check('chem' in page.locator('.asc-kicker').text_content().lower() and page.get_by_role('button', name='Begin ascent').is_enabled(), f'{name}: Chem pad ready')
            close_game()
            ex = page.evaluate(CALLS, 'saveRecall')[-1]
            check(ex[0] == 'chem103' and ex[1] is None, f'{name}: Chem × -> saveRecall(chem103, None, ...)')
            page.wait_for_timeout(300)
            card = page.locator('.ascent-card').inner_text()
            check('Memorize while you play' in card, f'{name}: Today card follows the last mode (Chem, no best yet): {card!r}')
            shot('9-today-after')
            check(not page.evaluate("document.querySelector('.banner:not([hidden])')"), f'{name}: no banner')

            check(not errors, f'{name}: no console errors {errors}')
            ctx.close()

        # Cold start: controls not loaded yet -> Play explains and does not open the game (no best or boxes from empty state)
        ctx = browser.new_context(viewport={'width': 360, 'height': 740}, device_scale_factor=2)
        ctx.route('**/*', route)
        page = ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(PAGE + '?nocontrols')
        page.wait_for_function('window.__app && document.querySelector(".ascent-card")')
        page.wait_for_timeout(800)
        check(not page.evaluate('__app.state.gotControls'), 'cold start: harness has gotControls false')
        page.locator('[data-act="ascent"]').click()
        page.wait_for_timeout(1200)
        page.screenshot(path=f'{OUT}/cold-start.png')
        state = page.evaluate("""(() => ({ banner: document.getElementById('banner').hidden ? '' : document.getElementById('banner').textContent,
          picker: !!document.querySelector('#asc-pick.on'), game: !!document.getElementById('ascent'), cls: document.body.classList.contains('ascent'),
          saves: __app.calls.filter(c => c[0] === 'saveRecall').length }))()""")
        check(state['banner'] == 'Still loading. Try again in a moment.' and not state['picker'] and not state['game'] and not state['cls'] and state['saves'] == 0,
              f'cold start: Play shows "Still loading" and opens nothing ({state})')
        page.evaluate("__app.state.controls = { recall: { best: { math100: 4200 }, last: 'math100' } }; __app.state.gotControls = true; __app.ui.render()")
        page.locator('[data-act="ascent"]').click()
        page.wait_for_selector('#asc-pick.on')
        check(True, 'cold start: Play opens the picker once the controls snapshot has arrived')
        check(not errors, f'cold start: no console errors {errors}')
        ctx.close()

        # Reduced motion: plain 0.3 s fade, no scale, no footage to pause
        ctx = browser.new_context(viewport={'width': 360, 'height': 740}, device_scale_factor=2, reduced_motion='reduce')
        ctx.route('**/*', route)
        page = ctx.new_page()
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(PAGE)
        page.wait_for_function('window.__app && document.querySelector(".ascent-card")')
        page.wait_for_timeout(800)
        page.locator('[data-act="ascent"]').click()
        page.wait_for_selector('#asc-pick.on')
        page.locator('.ap-mode.on').click()
        page.wait_for_selector('#ascent .asc')
        page.wait_for_timeout(500)
        red = page.evaluate("""(() => { const r = document.getElementById('ascent'), s = getComputedStyle(document.getElementById('stage'));
          return { dur: getComputedStyle(r).transitionDuration, op: getComputedStyle(r).opacity, tf: s.transform, reduced: !!document.querySelector('.asc.asc-reduced') }; })()""")
        page.screenshot(path=f'{OUT}/reduced-pad.png')
        check(red['dur'] == '0.3s' and red['op'] == '1' and red['tf'] == 'none' and red['reduced'], f'reduced: plain 0.3 s fade, no scale, game in reduced mode ({red})')
        page.get_by_role('button', name='Close').click()
        page.wait_for_timeout(500)
        check(page.evaluate("!document.getElementById('ascent')"), 'reduced: game removed after × (0.3 s)')
        check(not errors, f'reduced: no console errors {errors}')
        ctx.close()
        browser.close()

    if problems:
        print('\nPROBLEMS:\n' + '\n'.join(problems))
        sys.exit(1)
    print('\nOK: all checks passed, no console errors')


if __name__ == '__main__':
    main()
