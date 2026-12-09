// Walk Torque through the preview harness (tools/torque-preview.html): opening, tab changes, scroll, drag, tap, mini timer.
// Serve the repo root first:  python3 -m http.server 8765 --bind 127.0.0.1
// Then:  node tools/torque-check.mjs OUT_DIR      (prints what it checked; screenshots go to OUT_DIR)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');   // the globally installed one
import { mkdirSync } from 'node:fs';

const ROOT = 'http://127.0.0.1:8765', OUT = process.argv[2] || '/tmp/tqshots';
mkdirSync(OUT, { recursive: true });
// Does his body box overlap any text line, button or picture? (same rules as roam.js, without the padding)
const OVERLAP = () => {
  const h = document.querySelector('.tq-roam'); if (!h || h.hidden) return { hidden: true };
  const r = h.getBoundingClientRect(), B = { l: r.left + r.width * 0.2, t: r.top + r.height * 0.05, r: r.right - r.width * 0.2, b: r.bottom - r.height * 0.03 };
  const hits = [], app = document.getElementById('app');
  const w = document.createTreeWalker(app, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.nodeValue.trim() ? 1 : 2 }), rg = document.createRange();
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (h.contains(n.parentElement) || n.parentElement.closest('.tq-bubble')) continue; rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width && B.l < q.right && B.r > q.left && B.t < q.bottom && B.b > q.top) hits.push('text: ' + n.nodeValue.trim().slice(0, 30)); }
  for (const e of app.querySelectorAll('button, a[href], input, svg, img')) { if (h.contains(e) || e.closest('.tq-bubble')) continue; const q = e.getBoundingClientRect(); if (q.width && B.l < q.right && B.r > q.left && B.t < q.bottom && B.b > q.top) hits.push(e.tagName + ': ' + (e.textContent || '').trim().slice(0, 30)); }
  return { box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], peek: h.classList.contains('peek'), hits };
};
const BUBBLE = () => { const b = document.querySelector('.tq-bubble.roam'); return b && !b.hidden ? b.textContent : null; };
const CENTER = () => { const r = document.querySelector('.tq-roam').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.55]; };
const errs = [];
const log = (...a) => console.log(...a);
async function page(b, w, h, q) {
  const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  pg.on('pageerror', (e) => errs.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.host !== '127.0.0.1:8765') return r.abort();
    if (!/^\/(tools|public|config|scripts)\//.test(u.pathname)) return r.continue({ url: ROOT + '/public' + u.pathname });
    return r.continue();
  });
  await pg.goto(`${ROOT}/tools/torque-preview.html?${q}`);
  return pg;
}
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let pg = await page(b, 390, 844, 'tab=home');
for (const [t, name] of [[900, 'open-1-asleep'], [1700, 'open-2-boot'], [2400, 'open-3-wave'], [1300, 'open-4-out'], [2500, 'open-5-perched']]) { await pg.waitForTimeout(t); await pg.screenshot({ path: `${OUT}/${name}.png` }); }
log('home after opening', JSON.stringify(await pg.evaluate(OVERLAP)), '| says:', await pg.evaluate(BUBBLE));
for (const tab of ['week', 'grades', 'progress', 'home']) {
  await pg.click(`nav button[data-tab="${tab}"]`);
  await pg.waitForTimeout(350); await pg.screenshot({ path: `${OUT}/tab-${tab}-rolling.png` });
  await pg.waitForTimeout(2300); await pg.screenshot({ path: `${OUT}/tab-${tab}.png` });
  const mode = await pg.evaluate(() => (document.querySelector('.tq-roam').hidden ? 'room' : 'page'));
  log(`${tab}:`, mode, JSON.stringify(await pg.evaluate(OVERLAP)), '| says:', await pg.evaluate(BUBBLE));
}
await pg.mouse.wheel(0, 700); await pg.waitForTimeout(2200); await pg.screenshot({ path: `${OUT}/home-scrolled.png` });
log('home scrolled', JSON.stringify(await pg.evaluate(OVERLAP)));
await pg.mouse.wheel(0, -700); await pg.waitForTimeout(2200);
let c = await pg.evaluate(CENTER);
await pg.mouse.move(c[0], c[1]); await pg.mouse.down(); await pg.mouse.move(c[0] - 60, c[1] - 30, { steps: 5 }); await pg.mouse.move(150, 420, { steps: 12 });
await pg.waitForTimeout(400); await pg.screenshot({ path: `${OUT}/drag-held.png` });
await pg.mouse.up(); await pg.waitForTimeout(1800); await pg.screenshot({ path: `${OUT}/drag-dropped.png` });
log('after drop', JSON.stringify(await pg.evaluate(OVERLAP)), 'pref saved:', await pg.evaluate(() => localStorage.getItem('tq-perch')));
await pg.waitForTimeout(500);
c = await pg.evaluate(CENTER); await pg.mouse.click(c[0], c[1]); await pg.waitForTimeout(900); await pg.screenshot({ path: `${OUT}/tap-suggest.png` });
log('tap says:', await pg.evaluate(BUBBLE));
await pg.evaluate(() => document.querySelector('[data-act="focus"]').click());
await pg.waitForTimeout(1500); await pg.screenshot({ path: `${OUT}/focus.png` });
await pg.click('#focus-min'); await pg.waitForTimeout(2500); await pg.screenshot({ path: `${OUT}/focus-mini.png` });
log('mini timer:', await pg.evaluate(() => { const t = document.querySelector('.tq-timer'); return t && !t.hidden ? t.textContent : null; }), JSON.stringify(await pg.evaluate(OVERLAP)));
await pg.evaluate(() => { const f = JSON.parse(localStorage.getItem('focus')); f.start -= 2 * 3600e3; localStorage.setItem('focus', JSON.stringify(f)); });
await pg.waitForTimeout(1600); await pg.screenshot({ path: `${OUT}/focus-nudge.png` });
log('nudge says:', await pg.evaluate(BUBBLE));
c = await pg.evaluate(CENTER); await pg.mouse.click(c[0], c[1]); await pg.waitForTimeout(800);
log('tap reopens focus screen:', await pg.evaluate(() => document.body.classList.contains('focus')));
await pg.close();
pg = await page(b, 390, 844, 'tab=home&hour=23');
await pg.waitForTimeout(5600); await pg.screenshot({ path: `${OUT}/night-yawn.png` });
await pg.waitForTimeout(3000); await pg.screenshot({ path: `${OUT}/night-perched.png` });
log('night', JSON.stringify(await pg.evaluate(OVERLAP)));
pg = await page(b, 1280, 800, 'tab=grades&open=0');
await pg.waitForTimeout(3000); await pg.screenshot({ path: `${OUT}/wide-grades.png` });
log('wide grades', JSON.stringify(await pg.evaluate(OVERLAP)));
await b.close();
log('errors:', errs.length ? errs : 'none');
