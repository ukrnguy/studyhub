"""Screenshot check for the Ascent renderer (Task 3).

Start a static server at the repo root first (this script starts nothing):
    python3 -m http.server 8765 &
    python3 tools/ascent-shots.py [base_url]
PNGs go to /tmp/ascent-shots/. Exits 1 on console errors, text overflow or a failed check.
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765').rstrip('/') + '/tools/ascent-preview.html'
OUT = '/tmp/ascent-shots'
SIZES = [('phone', 360, 740, 2), ('wide', 1280, 800, 1)]
LONG = '(x cos x − sin x)/x²'

# Every element whose text must stay inside its box, plus the card panel inside the viewport.
OVERFLOW_JS = """() => {
  const bad = [];
  const vw = innerWidth, vh = innerHeight;
  for (const e of document.querySelectorAll('.asc-opt, .asc-q, .asc-why, .asc-toast.on, .asc-warn.on, .asc-best, .asc-hint, .asc-go, .asc-land')) {
    if (e.closest('[hidden]') || !e.offsetParent) continue;
    if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) bad.push('overflow: ' + e.className + ' "' + e.textContent + '"');
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.right > vw + 1 || r.bottom > vh + 1 || r.top < -1) bad.push('offscreen: ' + e.className);
  }
  const card = document.querySelector('.asc-card:not(.off)'), msgs = [...document.querySelectorAll('.asc-toast.on, .asc-warn.on')];
  if (card) for (const m of msgs) if (m.getBoundingClientRect().bottom > card.getBoundingClientRect().top + 1) bad.push('message overlaps card: ' + m.className);
  return bad;
}"""


def main():
    os.makedirs(OUT, exist_ok=True)
    problems = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for name, w, h, scale in SIZES:
            ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale)

            def open_page(query=''):
                page = ctx.new_page()
                errors = []
                page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.goto(BASE + query)
                page.wait_for_function('window.__ascent && window.__ascent.state')
                page.wait_for_timeout(900)
                return page, errors

            def shot(page, label):
                path = f'{OUT}/{name}-{label}.png'
                page.screenshot(path=path)
                for b in page.evaluate(OVERFLOW_JS):
                    problems.append(f'{name}-{label}: {b}')
                print('saved', path)

            def wait_card(page):
                page.wait_for_function('(() => { const s = __ascent.state(); return s.phase === "fly" && s.card && !s.locked; })()', timeout=8000)
                page.wait_for_timeout(350)

            page, errors = open_page('?best=4200')
            shot(page, '1-pad')
            page.get_by_role('button', name='Begin ascent').click()
            page.wait_for_timeout(1500)
            shot(page, '2-liftoff')
            wait_card(page)
            page.evaluate('__ascent.hold(true)')
            shot(page, '3-first-card')
            # visibility pause: card clock must not move while hidden
            before = page.evaluate('__ascent.state().remaining')
            page.evaluate("Object.defineProperty(document, 'hidden', {configurable: true, get: () => true}); document.dispatchEvent(new Event('visibilitychange'))")
            page.evaluate('__ascent.hold(false)')
            page.wait_for_timeout(1200)
            mid = page.evaluate('__ascent.state().remaining')
            page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
            page.evaluate('__ascent.hold(true)')
            if abs(mid - before) > 60:
                problems.append(f'{name}: card clock moved while hidden ({before} -> {mid})')
            print('pause check', before, mid)
            # combo x6 crossing the Karman line
            page.evaluate('__ascent.jumpTo(0.235); __ascent.setCombo(5)')
            page.wait_for_timeout(300)
            page.evaluate('__ascent.answer(true)')
            page.wait_for_timeout(330)
            shot(page, '4-combo6-karman')
            page.wait_for_timeout(700)
            shot(page, '5-karman-toast')
            wait_card(page)
            page.evaluate('__ascent.answer(false)')
            page.wait_for_timeout(450)
            shot(page, '6-stall-why')
            wait_card(page)
            page.evaluate('__ascent.answer(false)')
            page.wait_for_timeout(320)
            shot(page, '7-crash')
            wait_card(page)
            shot(page, '8-after-crash')
            page.evaluate('__ascent.jumpTo(0.5)')
            page.wait_for_timeout(500)
            shot(page, '9-iss-geo')
            page.evaluate('__ascent.jumpTo(0.775)')
            page.wait_for_timeout(500)
            shot(page, '10-moon-approach')
            page.evaluate(f'__ascent.showCard({json.dumps(LONG)})')
            page.wait_for_timeout(500)
            shot(page, '11-long-answer')
            page.evaluate("__ascent.showCard('1/(x ln a)')")
            page.wait_for_timeout(500)
            shot(page, '12-log-a')
            page.evaluate('__ascent.jumpTo(0.97)')
            page.wait_for_timeout(500)
            shot(page, '13-mars')
            page.get_by_role('button', name='Save best & land').click()
            page.wait_for_timeout(1300)
            shot(page, '14-landed-pad')
            saved = page.evaluate('__ascent.log')
            if not saved or saved[0][0] != 'save':
                problems.append(f'{name}: onSave not called ({saved})')
            page.get_by_role('button', name='Close').click()
            if page.evaluate('__ascent.log')[-1] != ['exit']:
                problems.append(f'{name}: onExit not called')
            page.evaluate('__ascent.stop()')
            if page.evaluate("document.querySelector('.asc')") is not None:
                problems.append(f'{name}: stop() left DOM behind')
            problems += [f'{name}: console: {e}' for e in errors]
            page.close()

            for label, query in [('15-chem-pad', '?course=CHEM%20103'), ('16-empty-pad', '?course=PHYS%20130')]:
                page, errors = open_page(query)
                shot(page, label)
                if label == '16-empty-pad' and not page.get_by_role('button', name='Begin ascent').is_disabled():
                    problems.append(f'{name}: empty mode did not disable Begin ascent')
                problems += [f'{name}-{label}: console: {e}' for e in errors]
                page.close()

            page, errors = open_page('?reduced')
            page.get_by_role('button', name='Begin ascent').click()
            wait_card(page)
            page.evaluate('__ascent.hold(true); __ascent.jumpTo(0.24); __ascent.setCombo(3); __ascent.answer(true)')
            page.wait_for_timeout(600)
            shot(page, '17-reduced')
            problems += [f'{name}-reduced: console: {e}' for e in errors]
            page.close()
            ctx.close()
        browser.close()
    if problems:
        print('\nPROBLEMS:\n' + '\n'.join(problems))
        sys.exit(1)
    print('\nOK: no console errors, no text overflow')


if __name__ == '__main__':
    main()
