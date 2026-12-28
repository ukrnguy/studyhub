// Walk Torque through the preview harness (tools/torque-preview.html): entry from the edge, room entry through the door, tab changes, scroll, drag, tap, mini timer.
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
  const r = h.getBoundingClientRect(), [l, t, rr, bb] = h.dataset.body.split(',').map(Number), B = { l: r.left + r.width * l, t: r.top + r.height * t, r: r.left + r.width * rr, b: r.top + r.height * bb - 4 };
  const hits = [], app = document.getElementById('app');
  const w = document.createTreeWalker(app, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.nodeValue.trim() ? 1 : 2 }), rg = document.createRange();
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (h.contains(n.parentElement) || n.parentElement.closest('.tq-bubble, .tq-say2, .tq-badge')) continue; rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width && B.l < q.right && B.r > q.left && B.t < q.bottom && B.b > q.top) hits.push('text: ' + n.nodeValue.trim().slice(0, 30)); }
  for (const e of app.querySelectorAll('button, a[href], input, svg, img')) { if (h.contains(e) || e.closest('.tq-bubble, .tq-say2, .tq-badge')) continue; const q = e.getBoundingClientRect(); if (q.width && B.l < q.right && B.r > q.left && B.t < q.bottom && B.b > q.top) hits.push(e.tagName + ': ' + (e.textContent || '').trim().slice(0, 30)); }
  return { box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], peek: h.classList.contains('peek'), hits };
};
const BUBBLE = () => { const b = document.querySelector('.tq-say2'), g = document.querySelector('.tq-badge'); if (b && !b.hidden) return 'balloon: ' + b.textContent.replace(/\s+/g, ' ').trim(); return g && !g.hidden && !g.classList.contains('off') ? 'badge ' + g.dataset.k + ' (' + g.textContent + ')' : null; };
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
for (const [t, name] of [[700, 'enter-1'], [500, 'enter-2'], [2300, 'enter-3-perched']]) { await pg.waitForTimeout(t); await pg.screenshot({ path: `${OUT}/${name}.png` }); }
log('home after entering', JSON.stringify(await pg.evaluate(OVERLAP)), '| shows:', await pg.evaluate(BUBBLE));
await pg.screenshot({ path: `${OUT}/badge.png` });
await pg.evaluate(() => document.querySelector('.tq-badge').click()); await pg.waitForTimeout(900); await pg.screenshot({ path: `${OUT}/badge-opened.png` });
log('after tapping the badge:', await pg.evaluate(BUBBLE));
for (const tab of ['week', 'grades', 'progress', 'home']) {
  await pg.click(`nav button[data-tab="${tab}"]`);
  if (tab === 'progress') { for (const ms of [300, 500, 500, 500, 500, 600]) { await pg.waitForTimeout(ms); await pg.screenshot({ path: `${OUT}/room-${String(ms).padStart(4, '0')}-${Date.now() % 100000}.png` }); } }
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
await pg.waitForTimeout(3000); await pg.screenshot({ path: `${OUT}/night-perched.png` });
log('night', JSON.stringify(await pg.evaluate(OVERLAP)));
pg = await page(b, 390, 844, 'tab=week&stay=1');
await pg.waitForTimeout(2500); log('stay home on Plan:', await pg.evaluate(() => document.querySelector('.tq-roam').hidden ? 'stayed home' : 'came out'));
// his workshop: he rolls in, and each thing says what it is when tapped (x, y as shares of the room)
pg = await page(b, 390, 844, 'tab=progress&on=2027-04-20&room=1&wear=1');
await pg.waitForTimeout(1500); log('workshop, before he is in: picture', await pg.evaluate(() => !!document.querySelector('.tq-still')));
await pg.evaluate(() => document.querySelector('[data-torque="room"]').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(5500);
await pg.screenshot({ path: `${OUT}/workshop.png` }); log('in the workshop:', await pg.evaluate(() => !!document.querySelector('[data-torque="room"] .tq-canvas')), await pg.getAttribute('[data-torque="room"]', 'aria-label'));
for (const [x, y] of [[0.2, 0.56], [0.47, 0.24], [0.2, 0.83], [0.25, 0.35], [0.7, 0.74], [0.7, 0.31], [0.85, 0.6], [0.925, 0.6], [0.63, 0.57], [0.9, 0.44]]) {
  const r = await pg.evaluate(() => { const q = document.querySelector('[data-torque="room"]').getBoundingClientRect(); return [q.left, q.top, q.width, q.height]; });
  await pg.evaluate(() => { document.querySelector('.tq-say2').style.pointerEvents = 'none'; }); await pg.mouse.click(r[0] + r[2] * x, r[1] + r[3] * y); await pg.waitForTimeout(250); log(`  tap ${x}, ${y}:`, await pg.evaluate(() => document.querySelector('.tq-say2').innerText));
}
await pg.close();
pg = await page(b, 1280, 800, 'tab=grades');
await pg.waitForTimeout(3000); await pg.screenshot({ path: `${OUT}/wide-grades.png` });
log('wide grades', JSON.stringify(await pg.evaluate(OVERLAP)));
pg = await page(b, 390, 844, 'tab=home&hour=10&neglect=1');
await pg.waitForSelector('#tq-close .go.in', { timeout: 30000 }); await pg.screenshot({ path: `${OUT}/close-warning.png` });
log('close-up warning:', await pg.evaluate(() => document.querySelector('#tq-close').innerText.replace(/\s+/g, ' ')));
await pg.click('#tq-close [data-tqn="add"]'); await pg.waitForTimeout(900); log('after booking:', await pg.evaluate(() => document.querySelector('#tq-close .words').innerText));
await pg.keyboard.press('Escape'); await pg.waitForTimeout(2500);
log('back on the page:', await pg.evaluate(() => !document.querySelector('#tq-close') && !document.body.classList.contains('tqclose') && !!document.querySelector('.tq-roam canvas')));
await b.close();
log('errors:', errs.length ? errs : 'none');
